import "server-only";

import { imageDataUrl } from "@/lib/ai/enhance-image";
import { createSocksFetch } from "@/lib/ai/socks-fetch";
import { ENHANCE_MODEL } from "@/lib/ai/enhance-model";
import { qualifySellingIntroduction } from "@/lib/generate/selling-point-caption";

/**
 * Same vision model the studio uses to read a product photo into copy.
 * This call asks for one selling-point sentence, not a photography prompt.
 * Tests mock this function. A missing key or a rejected line returns null
 * and does not fall back to the product name or a color phrase.
 */
export async function describeSellingPointFromImage(input: {
  image: Buffer;
  script: "zh" | "en";
  productTitle?: string | null;
}): Promise<string | null> {
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) return null;
  const dataUrl = imageDataUrl({ buffer: input.image, contentType: "image/png" });
  if (!dataUrl) return null;

  const title = input.productTitle?.trim() ?? "";
  const zh = input.script === "zh";
  const instruction = zh
    ? [
      "你能看到这张商品照片。写一句简短的卖点介绍，只根据画面里能看出的材质、结构或用法。",
      title ? `不要只回答商品名「${title}」。` : "不要只回答商品名。",
      "不要只写颜色，不要写「浅色外观」「红色外观」或「Red look」这类颜色短语。",
      "不要编造参数、认证、功效或任何数字。",
      "不要写风格名、镜头名，也不要写 Product in clean style。",
      "只输出这一句话。",
    ].join("\n")
    : [
      "You can see this product photo. Write one short selling-point sentence about material, structure, or use that is visible.",
      title ? `Do not answer with only the product name "${title}".` : "Do not answer with only the product name.",
      "Do not answer with only a color, and do not write phrases such as \"浅色外观\", \"红色外观\", or \"Red look\".",
      "Do not invent parameters, certifications, efficacy, or any numbers.",
      "Do not write a style name, a shot name, or \"Product in clean style\".",
      "Output only that one sentence.",
    ].join("\n");

  try {
    const OpenAI = (await import("openai")).default;
    const isProd = process.env.NODE_ENV === "production";
    const client = new OpenAI({
      apiKey,
      baseURL: "https://api.deepseek.com",
      fetch: isProd ? undefined : createSocksFetch(),
    });
    const response = await client.chat.completions.create({
      model: ENHANCE_MODEL,
      temperature: 0.2,
      max_tokens: 80,
      messages: [
        {
          role: "system",
          content: zh
            ? "你根据商品照片写一句卖点介绍。只写能看见的材质、结构或用法。"
            : "You write one selling-point sentence from a product photo. Only material, structure, or use you can see.",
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
    const qualified = qualifySellingIntroduction(text, { productTitle: title });
    return qualified || null;
  } catch {
    return null;
  }
}
