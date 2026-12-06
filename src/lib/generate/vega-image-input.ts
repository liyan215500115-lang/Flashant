import { ownedStorageKeyFromReference } from "@/lib/generated-image-display";

/**
 * TokenHub accepts an image entry only when it is an http(s) URL or base64.
 * A same-origin file route, a bare storage key, or a signed URL's query
 * string is not a second image the pack can send as-is.
 */

const DATA_IMAGE = /^data:image\/[a-z0-9.+-]+;base64,([a-z0-9+/=\s]+)$/i;
const RAW_BASE64 = /^[a-z0-9+/]+={0,2}$/i;

export function normalizedImageUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    let path = url.pathname;
    try {
      path = decodeURIComponent(url.pathname);
    } catch {
      path = url.pathname;
    }
    path = path.replace(/\/+$/, "") || "/";
    return `${url.protocol}//${url.hostname.toLowerCase()}${path}`;
  } catch {
    return null;
  }
}

/** Base64 image bytes, without a data-URL prefix. Null when the value is not image base64. */
export function base64ImagePayload(value: string): string | null {
  const trimmed = value.trim();
  const data = trimmed.match(DATA_IMAGE);
  if (data) {
    const payload = data[1].replace(/\s+/g, "");
    return payload.length >= 16 ? payload : null;
  }
  if (trimmed.length >= 128 && RAW_BASE64.test(trimmed) && !trimmed.includes("/")) return trimmed;
  return null;
}

export function isVegaImageEntry(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (normalizedImageUrl(trimmed)) return true;
  return base64ImagePayload(trimmed) !== null;
}

/**
 * Identity of a stored object. Public R2 URLs and signed URLs of the same
 * key differ as strings and still name one asset. Query strings are ignored.
 */
export function storageKeyFromReference(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const withoutQuery = trimmed.split("?")[0]?.split("#")[0] ?? trimmed;
  const bare = withoutQuery.replace(/^\/+/, "");
  if (
    (bare.startsWith("generated/") || bare.startsWith("products/"))
    && !bare.includes("..")
    && !/^https?:\/\//i.test(withoutQuery)
  ) {
    return bare;
  }
  return ownedStorageKeyFromReference(trimmed);
}

/**
 * Same asset when the normalized URL matches, the stored object key matches,
 * or the base64 payload is the same bytes.
 */
export function sameVegaAsset(left: string, right: string): boolean {
  const a = left.trim();
  const b = right.trim();
  if (!a || !b) return false;
  if (a === b) return true;
  const aUrl = normalizedImageUrl(a);
  const bUrl = normalizedImageUrl(b);
  if (aUrl && bUrl && aUrl === bUrl) return true;
  const aKey = storageKeyFromReference(a);
  const bKey = storageKeyFromReference(b);
  if (aKey && bKey && aKey === bKey) return true;
  const a64 = base64ImagePayload(a);
  const b64 = base64ImagePayload(b);
  if (a64 && b64 && a64 === b64) return true;
  return false;
}

/** A log locator. Signed query strings and base64 bodies are never included. */
export function redactImageLocator(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "empty";
  const data = trimmed.match(/^data:image\/([a-z0-9.+-]+);base64,/i);
  if (data) return `data:image/${data[1].toLowerCase()};base64,[redacted]`;
  if (base64ImagePayload(trimmed) && !normalizedImageUrl(trimmed)) return "base64,[redacted]";
  const http = normalizedImageUrl(trimmed);
  if (http) return http;
  const path = trimmed.split("?")[0]?.split("#")[0] ?? trimmed;
  if (path.startsWith("/")) return path.slice(0, 180);
  const key = storageKeyFromReference(trimmed);
  if (key) return key;
  return `unrecognized:${trimmed.length}`;
}

export function generatedFileId(value: string): string | null {
  const path = value.trim().split("?")[0]?.split("#")[0] ?? "";
  const match = path.match(/^\/api\/generated-images\/([^/]+)\/file\/?$/);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}
