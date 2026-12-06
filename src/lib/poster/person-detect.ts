import { readFileSync } from "fs";
import path from "path";
import type { PixelSource } from "@/lib/poster/quiet-zone";

/**
 * Production person / limb gate for in_use shots (§6.3).
 * SSDLite MobileNet v2 (COCO) returns a person box when a person or limb is in
 * frame. Only the person class is read. Skin color is not a signal: beige
 * products are not people. If the weights cannot be loaded, the result is
 * `unavailable` and the caller skips lettering instead of guessing from color.
 */

export interface PersonBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
  part: "body";
}

export interface PersonHit {
  present: boolean;
  boxes: PersonBox[];
  detector: "ssdlite" | "unavailable";
}

export interface PersonDetectConfig {
  /** Person-class score that counts as a detection. */
  scoreMin: number;
  /** Longest side of the tensor sent to the detector. */
  inferenceMaxSide: number;
}

export const PERSON_DETECT_CONFIG: PersonDetectConfig = {
  scoreMin: 0.5,
  inferenceMaxSide: 320,
};

export type PersonDetector = (source: PixelSource, config?: PersonDetectConfig) => Promise<PersonHit>;

interface LoadedDetector {
  detect(rgb: Uint8Array, width: number, height: number, scoreMin: number): Promise<Array<{ x: number; y: number; w: number; h: number; score: number }>>;
}

let detectorPromise: Promise<LoadedDetector | null> | null = null;

function modelDir(): string {
  return path.join(process.cwd(), "assets", "models", "ssdlite-mobilenet-v2");
}

async function loadDetector(): Promise<LoadedDetector | null> {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      try {
        const tf = await import("@tensorflow/tfjs");
        await import("@tensorflow/tfjs-backend-cpu");
        if (tf.getBackend() !== "cpu") {
          await tf.setBackend("cpu");
          await tf.ready();
        }
        const dir = modelDir();
        const modelJson = JSON.parse(readFileSync(path.join(dir, "model.json"), "utf8")) as {
          modelTopology: unknown;
          weightsManifest: Array<{ paths: string[]; weights: unknown[] }>;
        };
        const weightSpecs: unknown[] = [];
        const chunks: Buffer[] = [];
        for (const group of modelJson.weightsManifest) {
          weightSpecs.push(...group.weights);
          for (const file of group.paths) chunks.push(readFileSync(path.join(dir, file)));
        }
        const weightData = new ArrayBuffer(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
        const bytes = new Uint8Array(weightData);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
        const model = await tf.loadGraphModel(tf.io.fromMemory({
          modelTopology: modelJson.modelTopology,
          weightSpecs,
          weightData,
        }));
        return {
          async detect(rgb, width, height, scoreMin) {
            const input = tf.tensor(Int32Array.from(rgb), [height, width, 3], "int32").expandDims(0);
            const outputs = await model.executeAsync(input) as Array<{
              shape: number[];
              dataSync: () => Float32Array;
              dispose: () => void;
            }>;
            const scores = outputs[0].dataSync();
            const boxes = outputs[1].dataSync();
            const numBoxes = outputs[0].shape[1];
            const numClasses = outputs[0].shape[2];
            const maxScores = new Float32Array(numBoxes);
            const classes = new Int32Array(numBoxes);
            for (let i = 0; i < numBoxes; i += 1) {
              let max = -Infinity;
              let index = -1;
              for (let klass = 0; klass < numClasses; klass += 1) {
                const value = scores[i * numClasses + klass];
                if (value > max) {
                  max = value;
                  index = klass;
                }
              }
              maxScores[i] = max;
              classes[i] = index;
            }
            const boxTensor = tf.tensor2d(boxes, [outputs[1].shape[1], outputs[1].shape[3]]);
            const picked = tf.image.nonMaxSuppression(boxTensor, maxScores, 8, 0.5, scoreMin);
            const indexes = await picked.data();
            const found: Array<{ x: number; y: number; w: number; h: number; score: number }> = [];
            for (const index of indexes) {
              if (classes[index] !== 0) continue;
              const base = index * 4;
              const minY = boxes[base] * height;
              const minX = boxes[base + 1] * width;
              const maxY = boxes[base + 2] * height;
              const maxX = boxes[base + 3] * width;
              found.push({ x: minX, y: minY, w: maxX - minX, h: maxY - minY, score: maxScores[index] });
            }
            picked.dispose();
            boxTensor.dispose();
            input.dispose();
            for (const output of outputs) output.dispose();
            return found;
          },
        };
      } catch (error) {
        console.error(`Poster person detector unavailable: ${error instanceof Error ? error.message : "load_failed"}`);
        return null;
      }
    })();
  }
  return detectorPromise;
}

function downscale(source: PixelSource, maxSide: number): { rgb: Uint8Array; width: number; height: number; scaleX: number; scaleY: number } {
  const longSide = Math.max(source.width, source.height);
  const scale = longSide > maxSide ? maxSide / longSide : 1;
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(source.height - 1, Math.floor((y * source.height) / height));
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(source.width - 1, Math.floor((x * source.width) / width));
      const from = (sy * source.width + sx) * source.channels;
      const to = (y * width + x) * 3;
      rgb[to] = source.data[from];
      rgb[to + 1] = source.data[from + 1];
      rgb[to + 2] = source.data[from + 2];
    }
  }
  return { rgb, width, height, scaleX: source.width / width, scaleY: source.height / height };
}

/**
 * in_use skip reasons from §6.3. A missing detector skips. It must not fall
 * through to a skin-color heuristic. No person means the normal quiet-zone tree.
 */
export function inUseSkipReason(input: {
  hit: PersonHit;
  productFill: number;
  quietCount: number;
  everyQuietCandidateHitPerson: boolean;
}): "detector_unavailable" | "person_collision" | "person_fill" | null {
  if (input.hit.detector === "unavailable") return "detector_unavailable";
  if (!input.hit.present) return null;
  if (input.quietCount > 0 && input.everyQuietCandidateHitPerson) return "person_collision";
  if (input.quietCount === 0 && input.productFill >= 0.45) return "person_fill";
  return null;
}

export function intersectsPerson(
  box: { left: number; top: number; right: number; bottom: number },
  people: readonly PersonBox[],
): boolean {
  return people.some((person) => box.left < person.right && box.right > person.left && box.top < person.bottom && box.bottom > person.top);
}

export async function detectPeople(source: PixelSource, config: PersonDetectConfig = PERSON_DETECT_CONFIG): Promise<PersonHit> {
  const loaded = await loadDetector();
  if (!loaded) return { present: false, boxes: [], detector: "unavailable" };
  const view = downscale(source, config.inferenceMaxSide);
  try {
    const hits = await loaded.detect(view.rgb, view.width, view.height, config.scoreMin);
    const boxes: PersonBox[] = hits.map((hit) => ({
      left: hit.x * view.scaleX,
      top: hit.y * view.scaleY,
      right: (hit.x + hit.w) * view.scaleX,
      bottom: (hit.y + hit.h) * view.scaleY,
      part: "body" as const,
    }));
    return { present: boxes.length > 0, boxes, detector: "ssdlite" };
  } catch (error) {
    console.error(`Poster person detector failed: ${error instanceof Error ? error.message : "estimate_failed"}`);
    return { present: false, boxes: [], detector: "unavailable" };
  }
}
