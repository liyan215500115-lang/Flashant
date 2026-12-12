import { describe, expect, it, vi } from "vitest";
import { preparePackReferenceImage, resolveReferenceSource } from "@/lib/generate/pack-reference";
import {
  isVegaImageEntry,
  redactImageLocator,
  sameVegaAsset,
} from "@/lib/generate/vega-image-input";

const SIGNED = "https://acct.example/bucket/products/sku.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=redact-me";
const PUBLIC_PRODUCT = "https://pub.example.r2.dev/products/sku.png";
const STYLE = "https://cdn.example/style-lock.jpg";
const PAYLOAD = "A".repeat(160);

describe("Vega image entries", () => {
  it("accepts http(s) and base64 and rejects a same-origin file route", () => {
    expect(isVegaImageEntry("https://cdn.example/product.jpg")).toBe(true);
    expect(isVegaImageEntry("http://cdn.example/product.jpg")).toBe(true);
    expect(isVegaImageEntry(`data:image/png;base64,${PAYLOAD}`)).toBe(true);
    expect(isVegaImageEntry(PAYLOAD)).toBe(true);
    expect(isVegaImageEntry("blob:http://localhost/8c1a")).toBe(false);
    expect(isVegaImageEntry("/api/generated-images/shot_1/file")).toBe(false);
    expect(isVegaImageEntry("/products/sku.png")).toBe(false);
    expect(isVegaImageEntry("pub.example.r2.dev/products/sku.png")).toBe(false);
    expect(isVegaImageEntry("")).toBe(false);
  });

  it("treats a signed URL and the public URL of the same object as one asset", () => {
    expect(sameVegaAsset(SIGNED, PUBLIC_PRODUCT)).toBe(true);
    expect(sameVegaAsset(
      "https://cdn.example/product.jpg?X-Amz-Signature=redact-me",
      "https://cdn.example/product.jpg",
    )).toBe(true);
    expect(sameVegaAsset(`/products/sku.png`, SIGNED)).toBe(true);
    expect(sameVegaAsset(`data:image/png;base64,${PAYLOAD}`, `data:image/jpeg;base64,${PAYLOAD}`)).toBe(true);
    expect(sameVegaAsset(PAYLOAD, `data:image/png;base64,${PAYLOAD}`)).toBe(true);
    expect(sameVegaAsset(STYLE, PUBLIC_PRODUCT)).toBe(false);
    expect(sameVegaAsset(STYLE, SIGNED)).toBe(false);
  });

  it("redacts signed query strings and base64 bodies", () => {
    expect(redactImageLocator(SIGNED)).toBe("https://acct.example/bucket/products/sku.png");
    expect(redactImageLocator(SIGNED)).not.toContain("redact-me");
    expect(redactImageLocator(SIGNED)).not.toContain("X-Amz-");
    const data = redactImageLocator(`data:image/png;base64,${PAYLOAD}`);
    expect(data).toBe("data:image/png;base64,[redacted]");
    expect(data).not.toContain(PAYLOAD);
    expect(redactImageLocator("/api/generated-images/shot_1/file?X-Amz-Signature=redact-me")).toBe(
      "/api/generated-images/shot_1/file",
    );
  });
});

describe("preparePackReferenceImage", () => {
  it("prepares a legal style reference and leaves the product image untouched", async () => {
    const prepared = "https://cdn.example/style-prepared.png";
    const prepare = vi.fn(async () => prepared);
    const result = await preparePackReferenceImage({
      productSourceUrl: PUBLIC_PRODUCT,
      productImageUrl: SIGNED,
      referenceImageUrl: STYLE,
      prepare,
    });
    expect(prepare).toHaveBeenCalledWith(STYLE);
    expect(result.referenceImageUrl).toBe(prepared);
    expect(result.dropped).toBeUndefined();
    expect(result.locator).toBe(prepared);
    expect(result.locator).not.toContain("redact-me");
  });

  it("drops a reference that is the same product without preparing it", async () => {
    const prepare = vi.fn(async (url: string) => url);
    const result = await preparePackReferenceImage({
      productSourceUrl: SIGNED,
      productImageUrl: "https://cdn.example/prepared-product.png",
      referenceImageUrl: `${PUBLIC_PRODUCT}?X-Amz-Signature=redact-me`,
      prepare,
    });
    expect(prepare).not.toHaveBeenCalled();
    expect(result.referenceImageUrl).toBeUndefined();
    expect(result.dropped).toBe("same_asset");
    expect(result.locator).toBe(PUBLIC_PRODUCT);
    expect(result.locator).not.toContain("redact-me");
  });

  it("drops an illegal reference after prepare fails to make it http(s) or base64", async () => {
    const prepare = vi.fn(async (url: string) => url);
    const raw = "/api/generated-images/shot_1/file?X-Amz-Signature=redact-me";
    const result = await preparePackReferenceImage({
      productSourceUrl: SIGNED,
      productImageUrl: "https://cdn.example/prepared-product.png",
      referenceImageUrl: raw,
      prepare,
      resolveSource: async () => raw,
    });
    expect(result.referenceImageUrl).toBeUndefined();
    expect(result.dropped).toBe("illegal_entry");
    expect(result.locator).toBe("/api/generated-images/shot_1/file");
    expect(JSON.stringify(result)).not.toContain("redact-me");
  });

  it("resolves a stored file route to a signed URL and then prepares it", async () => {
    const prepared = "https://cdn.example/style-prepared.png";
    const prepare = vi.fn(async () => prepared);
    const signKey = vi.fn(async (key: string) => `https://cdn.example/${key}?X-Amz-Signature=redact-me`);
    const resolved = await resolveReferenceSource({
      referenceUrl: "/api/generated-images/shot_1/file",
      lookupGeneratedFile: async () => ({ s3Key: "generated/face.png", url: "" }),
      signKey,
    });
    expect(signKey).toHaveBeenCalledWith("generated/face.png");
    expect(resolved).toContain("generated/face.png");
    expect(resolved).toContain("X-Amz-Signature");
    const result = await preparePackReferenceImage({
      productSourceUrl: SIGNED,
      productImageUrl: "https://cdn.example/prepared-product.png",
      referenceImageUrl: "/api/generated-images/shot_1/file",
      prepare,
      resolveSource: async () => resolved,
    });
    expect(prepare).toHaveBeenCalledWith(resolved);
    expect(result.referenceImageUrl).toBe(prepared);
    expect(result.locator).toBe(prepared);
    expect(result.locator).not.toContain("redact-me");
    expect(result.dropped).toBeUndefined();
  });

  it("keeps image data and drops a browser blob URL", async () => {
    const prepare = vi.fn(async (url: string) => url);
    const dataUrl = `data:image/png;base64,${PAYLOAD}`;
    const kept = await preparePackReferenceImage({
      productSourceUrl: PUBLIC_PRODUCT,
      productImageUrl: SIGNED,
      referenceImageUrl: dataUrl,
      prepare,
    });
    expect(kept.referenceImageUrl).toBe(dataUrl);
    expect(kept.dropped).toBeUndefined();
    expect(kept.locator).toBe("data:image/png;base64,[redacted]");
    expect(kept.locator).not.toContain(PAYLOAD);
    const blob = await preparePackReferenceImage({
      productSourceUrl: PUBLIC_PRODUCT,
      productImageUrl: SIGNED,
      referenceImageUrl: "blob:http://localhost/8c1a",
      prepare,
    });
    expect(blob.referenceImageUrl).toBeUndefined();
    expect(blob.dropped).toBe("illegal_entry");
  });

  it("returns nothing when style lock is off", async () => {
    const prepare = vi.fn(async (url: string) => url);
    const result = await preparePackReferenceImage({
      productSourceUrl: PUBLIC_PRODUCT,
      productImageUrl: SIGNED,
      referenceImageUrl: undefined,
      prepare,
    });
    expect(result.referenceImageUrl).toBeUndefined();
    expect(result.dropped).toBeUndefined();
    expect(prepare).not.toHaveBeenCalled();
  });
});
