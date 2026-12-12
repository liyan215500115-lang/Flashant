import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { shrinkReferenceDataUrl } from "@/lib/reference-shrink";

describe("style reference shrink", () => {
  it("reduces a multi-megapixel upload to a 1024 long edge before it is sent", async () => {
    const noise = Buffer.alloc(2400 * 1800 * 3);
    for (let i = 0; i < noise.length; i += 1) noise[i] = (i * 17) % 256;
    const source = await sharp(noise, { raw: { width: 2400, height: 1800, channels: 3 } }).jpeg({ quality: 90 }).toBuffer();
    const dataUrl = `data:image/jpeg;base64,${source.toString("base64")}`;
    const shrunkUrl = await shrinkReferenceDataUrl(dataUrl);
    expect(shrunkUrl.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(shrunkUrl.length).toBeLessThan(dataUrl.length / 2);
    const payload = shrunkUrl.replace(/^data:image\/jpeg;base64,/, "");
    const meta = await sharp(Buffer.from(payload, "base64")).metadata();
    expect(meta.width).toBeLessThanOrEqual(1024);
    expect(meta.height).toBeLessThanOrEqual(1024);
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBe(1024);
  });
});
