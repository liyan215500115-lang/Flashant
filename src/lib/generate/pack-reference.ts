import {
  generatedFileId,
  isVegaImageEntry,
  redactImageLocator,
  sameVegaAsset,
  storageKeyFromReference,
} from "@/lib/generate/vega-image-input";

export type ReferenceDropReason = "illegal_entry" | "same_asset";

export interface PreparedPackReference {
  referenceImageUrl?: string;
  dropped?: ReferenceDropReason;
  /** Safe to log. No query string and no image bytes. */
  locator: string;
}

/**
 * The style-lock image travels the same prepare path as the product photo.
 * An illegal entry is omitted so the pack continues with the product image.
 * The same stored object is omitted so Vega does not get a meaningless images[1].
 */
export async function preparePackReferenceImage(input: {
  productSourceUrl: string;
  productImageUrl: string;
  referenceImageUrl?: string | null;
  prepare: (url: string) => Promise<string>;
  resolveSource?: (url: string) => Promise<string>;
}): Promise<PreparedPackReference> {
  const raw = input.referenceImageUrl?.trim() || "";
  if (!raw) return { locator: "empty" };

  const productSource = input.productSourceUrl.trim();
  const productPrepared = input.productImageUrl.trim();
  const drop = (reason: ReferenceDropReason, locator: string): PreparedPackReference => ({
    dropped: reason,
    locator,
  });

  if (sameVegaAsset(raw, productSource) || sameVegaAsset(raw, productPrepared)) {
    return drop("same_asset", redactImageLocator(raw));
  }

  let source = raw;
  if (input.resolveSource) {
    try {
      const resolved = (await input.resolveSource(raw)).trim();
      if (resolved) source = resolved;
    } catch {
      source = raw;
    }
  }
  if (source !== raw && (sameVegaAsset(source, productSource) || sameVegaAsset(source, productPrepared))) {
    return drop("same_asset", redactImageLocator(source));
  }

  let prepared = source;
  try {
    const next = (await input.prepare(source)).trim();
    if (next) prepared = next;
  } catch {
    prepared = source;
  }
  if (sameVegaAsset(prepared, productPrepared) || sameVegaAsset(prepared, productSource)) {
    return drop("same_asset", redactImageLocator(prepared));
  }
  if (!isVegaImageEntry(prepared)) {
    return drop("illegal_entry", redactImageLocator(prepared));
  }
  return { referenceImageUrl: prepared, locator: redactImageLocator(prepared) };
}

/**
 * Turn a same-origin file route or a bare storage key into a URL we can prepare.
 * A lookup miss leaves the original value so the caller can drop it as illegal.
 */
export async function resolveReferenceSource(input: {
  referenceUrl: string;
  lookupGeneratedFile?: (id: string) => Promise<{ s3Key?: string | null; url?: string | null } | null>;
  signKey?: (s3Key: string) => Promise<string>;
}): Promise<string> {
  const raw = input.referenceUrl.trim();
  const fileId = generatedFileId(raw);
  if (fileId && input.lookupGeneratedFile) {
    const image = await input.lookupGeneratedFile(fileId);
    const key = image?.s3Key?.trim() || "";
    if ((key.startsWith("generated/") || key.startsWith("products/")) && input.signKey) {
      const signed = (await input.signKey(key)).trim();
      if (signed) return signed;
    }
    const url = image?.url?.trim() || "";
    if (isVegaImageEntry(url)) return url;
    return raw;
  }

  const key = storageKeyFromReference(raw);
  if (key && !isVegaImageEntry(raw) && input.signKey) {
    const signed = (await input.signKey(key)).trim();
    if (signed) return signed;
  }
  return raw;
}
