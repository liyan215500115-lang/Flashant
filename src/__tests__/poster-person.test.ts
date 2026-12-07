/**
 * @vitest-environment node
 */
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { readFileSync } from "fs";
import { detectPeople } from "@/lib/poster/person-detect";

describe("production in_use detector", () => {
  it("does not treat a beige field as a person", async () => {
    const image = await sharp({
      create: { width: 320, height: 420, channels: 3, background: { r: 214, g: 186, b: 156 } },
    }).png().toBuffer();
    const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const hit = await detectPeople({ data, width: info.width, height: info.height, channels: info.channels });
    expect(hit.detector).toBe("ssdlite");
    expect(hit.present).toBe(false);
    expect(hit.boxes).toEqual([]);
  }, 30_000);

  it("does not use a skin-color fraction as the gate", () => {
    const source = readFileSync(new URL("../lib/poster/person-detect.ts", import.meta.url), "utf8");
    expect(source).not.toContain("skin_frac");
    expect(source).toContain("ssdlite");
  });
});
