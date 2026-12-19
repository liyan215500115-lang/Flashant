import { imageDataUrl } from "@/lib/ai/enhance-image";
import { createSocksFetch } from "@/lib/ai/socks-fetch";
import {
  qualifySellingPointLayers,
  sellingPointInstruction,
  SELLING_POINT_LANGUAGE_NAME,
  type SellingPointLayers,
  type SellingPointWriteRequest,
} from "@/lib/generate/selling-point-copy";

/**
 * One vision read of the product photo into the four selling-point layers.
 * Tests pass their own writer. A missing key or an unqualified answer is null.
 * The caller retries once. A second miss does not become a one-line caption.
 */
export async function writeSellingPointLayersFromImage(
  input: SellingPointWriteRequest,
): Promise<SellingPointLayers | null> {
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) return null;
  const dataUrl = imageDataUrl({ buffer: input.image, contentType: "image/png" });
  if (!dataUrl) return null;
  const title = input.productTitle?.trim() ?? "";
  const instruction = sellingPointInstruction(input);
  try {
    const OpenAI = (await import("openai")).default;
    const isProd = process.env.NODE_ENV === "production";
    const client = new OpenAI({
      apiKey,
      baseURL: "https://api.deepseek.com",
      fetch: isProd ? undefined : createSocksFetch(),
    });
    const response = await client.chat.completions.create({
      model: "deepseek-flash",
      temperature: 0.2,
      max_tokens: 400,
      messages: [
        {
          role: "system",
          content: `You write four selling-point layers from a product photo, in ${SELLING_POINT_LANGUAGE_NAME[input.language]} only. Only visible material, structure, or use.`,
        },
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: dataUrl } },
            { type: "text", text: instruction },
          ],
        },
      ],
      thinking: { type: "disabled" },
    } as never);
    const text = response.choices[0]?.message?.content?.trim() ?? "";
    return qualifySellingPointLayers(text, title, input.language);
  } catch {
    return null;
  }
}
