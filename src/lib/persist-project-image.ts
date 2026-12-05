import { PRODUCT_UPLOAD_KIND } from "@/lib/upload-kind";

export async function uploadImageBlob(
  blob: Blob,
  fileName: string
): Promise<{ s3Key: string; publicUrl: string }> {
  const mimeType = blob.type || "image/png";
  const file = blob instanceof File ? blob : new File([blob], fileName, { type: mimeType });
  const formData = new FormData();
  formData.append("file", file);
  // Server stores this under the products/ prefix, including avatars.
  formData.append("kind", PRODUCT_UPLOAD_KIND);
  const res = await fetch("/api/upload-url", { method: "POST", body: formData });
  if (!res.ok) throw new Error("Upload failed");
  const data = (await res.json()) as { s3Key?: unknown; publicUrl?: unknown };
  if (typeof data.publicUrl !== "string" || data.publicUrl.length === 0) {
    throw new Error("Upload failed");
  }
  if (typeof data.s3Key !== "string" || data.s3Key.length === 0) {
    throw new Error("Upload failed");
  }
  return { s3Key: data.s3Key, publicUrl: data.publicUrl };
}

export async function saveGeneratedImage(
  projectId: string,
  blob: Blob,
  options: { fileName: string; productImageId?: string | null; promptUsed?: string }
) {
  const uploaded = await uploadImageBlob(blob, options.fileName);
  const res = await fetch(`/api/products/${projectId}/generated`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      s3Key: uploaded.s3Key,
      url: uploaded.publicUrl,
      fileName: options.fileName,
      fileSize: blob.size,
      mimeType: blob.type || "image/png",
      productImageId: options.productImageId || null,
      promptUsed: options.promptUsed ?? "manual-edit",
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || "Failed to save image");
  }
  return res.json();
}
