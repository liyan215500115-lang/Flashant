/**
 * The style upload has to leave the browser as image data.
 * A blob: URL exists only in this tab, and the model accepts http(s) or a data URL.
 */

/** Long edge of a style upload before it is put in the generate request. */
export const STYLE_REFERENCE_MAX_EDGE = 1024;

const DATA_IMAGE = /^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=\s]+$/i;

export function fittedEdge(
  width: number,
  height: number,
  maxEdge = STYLE_REFERENCE_MAX_EDGE,
): { width: number; height: number } {
  const longest = Math.max(width, height, 1);
  const scale = Math.min(1, maxEdge / longest);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function styleReferenceDataUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!DATA_IMAGE.test(trimmed)) return null;
  const payload = trimmed.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "").replace(/\s+/g, "");
  if (payload.length < 16) return null;
  return trimmed.replace(/\s+/g, "");
}

function readFileAsDataUrl(file: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      resolve(styleReferenceDataUrl(typeof reader.result === "string" ? reader.result : null));
    };
    reader.readAsDataURL(file);
  });
}

/** Draw the upload down to 1024 on the long edge so a phone photo can be posted. */
async function shrinkStyleReferenceFile(file: Blob): Promise<string | null> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
  try {
    const bitmap = await createImageBitmap(file);
    const size = fittedEdge(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return null;
    }
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    return styleReferenceDataUrl(canvas.toDataURL("image/jpeg", 0.82));
  } catch {
    return null;
  }
}

export function readStyleReferenceFile(file: Blob): Promise<string | null> {
  const type = file.type ?? "";
  if (type && !type.startsWith("image/")) return Promise.resolve(null);
  return shrinkStyleReferenceFile(file).then((shrunk) => shrunk ?? readFileAsDataUrl(file));
}
