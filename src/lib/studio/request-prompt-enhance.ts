export interface PromptEnhanceRequest {
  imageUrl: string;
  productImageId?: string;
  productName?: string;
  sellingPoints?: string;
  styleName?: string;
  targetLanguage: string;
}

export interface PromptEnhanceResult {
  source: "model" | "template";
  enhanced: string;
}

/**
 * Shared enhance call for style selection and the AI button.
 * A 200 without source "model" is a template fallback, not a vision write.
 */
export async function requestPromptEnhance(
  body: PromptEnhanceRequest,
  signal?: AbortSignal,
): Promise<PromptEnhanceResult> {
  const res = await fetch("/api/prompts/enhance", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      imageUrl: body.imageUrl,
      productImageId: body.productImageId,
      productName: body.productName || undefined,
      sellingPoints: body.sellingPoints || undefined,
      styleName: body.styleName || undefined,
      targetLanguage: body.targetLanguage,
    }),
    signal,
  });
  if (!res.ok) return { source: "template", enhanced: "" };
  const data = (await res.json()) as { enhanced?: unknown; source?: unknown };
  const enhanced = typeof data.enhanced === "string" ? data.enhanced.trim() : "";
  if (data.source === "model" && enhanced) return { source: "model", enhanced };
  return { source: "template", enhanced };
}
