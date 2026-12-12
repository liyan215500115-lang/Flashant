/**
 * The style upload has to leave the browser as image data.
 * A blob: URL exists only in this tab, and the model accepts http(s) or a data URL.
 */

const DATA_IMAGE = /^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=\s]+$/i;

export function styleReferenceDataUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!DATA_IMAGE.test(trimmed)) return null;
  const payload = trimmed.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "").replace(/\s+/g, "");
  if (payload.length < 16) return null;
  return trimmed.replace(/\s+/g, "");
}

export function readStyleReferenceFile(file: Blob): Promise<string | null> {
  const type = file.type ?? "";
  if (type && !type.startsWith("image/")) return Promise.resolve(null);
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      resolve(styleReferenceDataUrl(typeof reader.result === "string" ? reader.result : null));
    };
    reader.readAsDataURL(file);
  });
}
