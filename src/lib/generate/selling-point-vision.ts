import { imageDataUrl } from "@/lib/ai/enhance-image";
import { createSocksFetch } from "@/lib/ai/socks-fetch";
import {
  qualifySellingPointLayers,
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
  const basis = input.basis?.trim() ?? "";
  const zh = input.script === "zh";
  const instruction = zh
    ? [
      "你能看到这张商品照片。写出核心卖点的四层文案，只根据画面里能看出的材质、结构或用法。",
      "四层是：series 小系列名；title1 和 title2 两行标题，两行都要保留，不要在逗号处丢掉后半句；dek 标题下一行；points 三个卖点，每个有 main 粗词和 sub 一行小字。",
      basis ? `商家写过这些说明，只能当作依据之一，不要只输出这一句：${basis}` : "没有商家说明。不要只写商品名。",
      title ? `不要只回答商品名「${title}」。` : "不要只回答商品名。",
      "不要只写颜色。不要编造参数、认证、功效或任何数字。",
      "只输出 JSON：{\"series\":\"\",\"title1\":\"\",\"title2\":\"\",\"dek\":\"\",\"points\":[{\"main\":\"\",\"sub\":\"\"},{\"main\":\"\",\"sub\":\"\"},{\"main\":\"\",\"sub\":\"\"}]}",
    ].join("\n")
    : [
      "You can see this product photo. Write four selling-point layers about material, structure, or use that is visible.",
      "series is a small series name. title1 and title2 are both kept; do not drop the text after a comma. dek is one line under the title. points has three items, each with a bold main word and one smaller sub line.",
      basis ? `The merchant wrote this note. Use it as one basis, and do not output only that one line: ${basis}` : "There is no merchant note. Do not answer with only the product name.",
      title ? `Do not answer with only the product name "${title}".` : "Do not answer with only the product name.",
      "Do not answer with only a color. Do not invent parameters, certifications, efficacy, or any numbers.",
      "Output only JSON: {\"series\":\"\",\"title1\":\"\",\"title2\":\"\",\"dek\":\"\",\"points\":[{\"main\":\"\",\"sub\":\"\"},{\"main\":\"\",\"sub\":\"\"},{\"main\":\"\",\"sub\":\"\"}]}",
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
      model: "deepseek-flash",
      temperature: 0.2,
      max_tokens: 400,
      messages: [
        {
          role: "system",
          content: zh
            ? "你根据商品照片写四层卖点。只写能看见的材质、结构或用法。"
            : "You write four selling-point layers from a product photo. Only visible material, structure, or use.",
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
    return qualifySellingPointLayers(text, title);
  } catch {
    return null;
  }
}
