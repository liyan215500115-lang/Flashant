import "server-only";

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { createSocksFetch } from "@/lib/ai/socks-fetch";
import { imageDataUrl, loadEnhanceImageBytes } from "@/lib/ai/enhance-image";
import { STYLE_PROMPTS } from "@/lib/ai/style-prompts";

/** Vision model. deepseek-v4-pro has no vision; deepseek-chat is retired. */
export const ENHANCE_MODEL = "deepseek-flash";

export const STYLE_GUIDANCE = {
  white: {
    en: "Seamless white field, even soft studio light, quiet ground shadow, centered product with calm negative space. No props, no clutter.",
    zh: "纯白无缝场地、均匀柔棚灯、轻着地影；产品居中留白克制，不堆道具，只做干净可读的商业白底气质。",
  },
  scene: {
    en: "Bright lived-in space or fitting real setting, soft window daylight, warm neutrals; product leads, background stays quiet and believable.",
    zh: "明亮有生活语境的室内或相称环境；自然窗光、暖中性；产品主导，背景克制虚化，不写死单一房间或固定道具。",
  },
  in_use: {
    en: "Real person, natural interaction suited to the item; soft daylight; product first, face secondary and soft if needed.",
    zh: "真人自然互动，方式随品类（佩戴、涂抹、摆放或使用）；柔和日光；产品第一焦点，面部可柔，环境松弛真实。",
  },
  angles: {
    en: "One alternate clear angle on seamless white, same even studio light as the hero packshot; single frame, no multi-view grid.",
    zh: "同一件货的另一清楚角度，白底、同套棚灯；只出单帧，不拼正面侧面俯视宫格，也不加任何角度标签。",
  },
  marble: {
    en: "Refined stone or dark timber surface mood, one soft directional light, ample negative space, warm desaturated neutrals.",
    zh: "高级石材或暗木纹台面气质；单一定向柔光、大留白、低饱和暖中性；点缀极弱，不点名任何奢侈品牌。",
  },
  natural: {
    en: "Golden-hour outdoors, warm sun and soft long shadows; natural materials around, product sharp, backdrop airy and open.",
    zh: "黄金时段户外、暖阳与柔长影；石木土植一类自然材质环境，不锁单一道具；产品清晰，背景透气开放。",
  },
  cosy: {
    en: "Warm domestic interior, sheer-curtain window light, linen–wood–ceramic material mood; lived corner, product leads quietly.",
    zh: "家居温热、纱帘窗光、棉麻木陶触感；生活角落里产品作主，不堆蜡烛干花等固定道具清单，氛围亲切。",
  },
  dark_moody: {
    en: "Near-black field, one sculpting key light, deep controlled shadows; product stays fully readable, no flare washout.",
    zh: "近黑场地、一盏塑形主光、深而可控的阴影对比；产品始终清晰可读，避免炫光或过曝把主体形体吞掉。",
  },
  cyberpunk: {
    en: "Wet dark reflective ground, neon cyan–magenta ambient rim only; product stays real, sharp, and not neon-washed.",
    zh: "湿暗反光地面、青品红霓虹仅作氛围轮廓光；产品真实清晰，不被霓虹改色或吞没，也不点名任何电影。",
  },
  canvas: {
    en: "Photoreal product unchanged; only surface and backdrop become canvas or watercolor wash; soft window-like light.",
    zh: "产品完全实拍不变；只换画布或水彩纸台面与柔和颜料背景氛围；北窗感柔光，禁止把产品画成插画。",
  },
  kawaii: {
    en: "Photoreal product unchanged; soft pastel field, diffused light, restrained cute mood; never cartoonize the item.",
    zh: "产品完全实拍不变；粉彩色场、漫射柔光、节制可爱氛围；装饰极弱，禁止卡通化、公仔化或插画化产品。",
  },
  infographic: {
    en: "White or light plate, product sharp; reserve empty side or lower band for later overlay — never bake text into the image.",
    zh: "干净白底或浅底、产品清晰；一侧或下方预留叠字空白；禁止模型自绘卖点文字、图标字或功能列表。",
  },
} as const;


export type StyleGuidanceKey = keyof typeof STYLE_GUIDANCE;

const DETAIL_TYPE_DIRECTION: Record<string, string> = {
  lifestyle: "The product shown naturally in a beautiful real-world interior or outdoor environment. Describe the setting, the mood, and how the product integrates into the scene. The product is the visual focus.",
  scene_atmosphere: "Dramatic atmospheric product photography. The product as a lone hero in a cinematic setting. Strong directional lighting, rich shadows. Describe the mood, lighting drama, and emotional impact.",
  in_use: "The product being actively used or worn by a person. Candid natural moment. Focus on the interaction — how the product is held, worn, or applied. The person is softly in frame, product is the hero.",
  detail: "Extreme close-up macro shot focusing on product texture, materials, and fine details. 100mm macro lens perspective. Reveal quality and craftsmanship. Do NOT render text or labels.",
  multi_angle: "One alternate clear angle of the same product, such as a three-quarter view or a side that shows structure, on a seamless white background with the same even studio light as a hero packshot. Single frame only. Do not collage front, side, and top views into one grid. No angle labels or text.",
  flatlay: "Overhead flat lay from directly above. Product surrounded by complementary accessories on a clean surface. Even soft lighting, editorial catalog style.",
  color_variants: "Product color variants in a clean grid on white background. Consistent angle and lighting. Professional catalog presentation.",
  selling_points: "Product centered on pure white background. Clean minimal e-commerce packshot with generous empty space. Text will be overlaid separately — generate a clean visual canvas. Do NOT render text.",
  material: "Extreme macro close-up of product materials and textures. Focus on surface quality, weave, grain, or finish. Clean visual canvas for text overlay. Do NOT render text.",
  size: "Product on white background with a common reference object for scale. Professional size reference photography. Clean canvas for text overlay. Do NOT render text.",
  craft: "Product on clean surface showing fine workmanship details. Soft directional light raking to reveal texture. Clean canvas for text overlay. Do NOT render text.",
  compare: "Split-screen comparison on white background. Two views side by side, identical lighting and scale. Clean canvas for text overlay. Do NOT render text.",
  brand_story: "Premium unboxing scene. Packaging, tissue paper, product, and accessories arranged beautifully. Warm window light, overhead angle, editorial quality.",
  gift_accessory: "Main product with all included accessories neatly arranged on a clean surface. Soft even studio lighting, all items equally sharp. Professional visual inventory.",
  infographic: "Clean e-commerce plate on a pure white or very light ground. Leave a clear empty region on one side or below for later text overlay. Do not draw marketing text, icon labels, feature lists, or captions in the image.",
};

function isZh(lang: string): boolean {
  return lang === "zh" || lang.startsWith("zh-");
}

/** Matching-language short template. Unknown styles do not borrow the scene line. */
export function enhanceTemplateFallback(styleKey: string | null | undefined, lang: string): string {
  const style = styleKey ? STYLE_PROMPTS.find((item) => item.key === styleKey) : undefined;
  if (!style) {
    return isZh(lang)
      ? "真实商业产品摄影。保持产品与参考图完全一致，仅调整环境、光线和构图。"
      : "Photoreal commercial product photo. Keep the product identical to the reference image, only change the setting, light, and composition.";
  }
  return isZh(lang) ? style.promptFluxZh : style.promptFlux;
}

function guidanceText(styleKey: string | null, lang: string): string | null {
  if (!styleKey || !(styleKey in STYLE_GUIDANCE)) return null;
  const entry = STYLE_GUIDANCE[styleKey as StyleGuidanceKey];
  return isZh(lang) ? entry.zh : entry.en;
}

function templateResponse(styleKey: string | null, lang: string) {
  return NextResponse.json({
    enhanced: enhanceTemplateFallback(styleKey, lang),
    source: "template" as const,
  });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: {
    imageUrl?: unknown;
    productImageId?: unknown;
    productName?: unknown;
    sellingPoints?: unknown;
    styleName?: unknown;
    detailType?: unknown;
    targetLanguage?: unknown;
  };
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const imageUrl = typeof payload.imageUrl === "string" ? payload.imageUrl : "";
  const productImageId = typeof payload.productImageId === "string" ? payload.productImageId : "";
  const name = typeof payload.productName === "string" && payload.productName.trim()
    ? payload.productName.trim()
    : "product";
  const points = typeof payload.sellingPoints === "string" ? payload.sellingPoints.trim() : "";
  const styleKey = typeof payload.styleName === "string" ? payload.styleName.trim() : "";
  const detailType = typeof payload.detailType === "string" ? payload.detailType.trim() : "";
  const lang = typeof payload.targetLanguage === "string" && payload.targetLanguage.trim()
    ? payload.targetLanguage.trim()
    : "en";
  const zh = isZh(lang);

  const guidance = guidanceText(styleKey || null, lang);
  const typeDirection = detailType ? DETAIL_TYPE_DIRECTION[detailType] : undefined;
  const deepseekKey = process.env.DEEPSEEK_API_KEY;

  if (deepseekKey && (imageUrl || productImageId)) {
    try {
      const bytes = await loadEnhanceImageBytes({
        userId: session.user.id,
        imageUrl,
        productImageId,
      });
      const dataUrl = bytes ? imageDataUrl(bytes) : null;
      if (dataUrl) {
        const OpenAI = (await import("openai")).default;
        const isProd = process.env.NODE_ENV === "production";
        const client = new OpenAI({
          apiKey: deepseekKey,
          baseURL: "https://api.deepseek.com",
          fetch: isProd ? undefined : createSocksFetch(),
        });

        const langInstruction = zh
          ? "用中文写出一条完整的产品摄影提示词。"
          : "Write one complete product photography prompt in English.";
        const lines = [
          `Product name: ${name}`,
          points ? `User notes already in the box: ${points}` : "",
          styleKey ? `Selected style: ${styleKey}` : "No preset style was selected.",
          guidance ? `Style direction: ${guidance}` : "Do not assume a lifestyle interior.",
          typeDirection ? `Image type: ${detailType}. ${typeDirection}` : "",
          "",
          "Describe THIS product from the reference image, then place it in the selected style.",
          "Keep the product identical: same shape, color, material, and markings.",
          "You may change only the setting, light, camera angle, and composition.",
          "Do not name brands, magazines, or films.",
          "Do not specify pixel sizes, 8K, 4K, or aspect ratios.",
          "Do not draw marketing words, icons, captions, or feature lists in the picture.",
          "60-120 words. Output only the prompt. No title, no quotes, no explanation.",
        ];
        const userText = lines.filter((line) => line !== "").join("\n");

        const response = await client.chat.completions.create({
          model: ENHANCE_MODEL,
          temperature: 0.7,
          max_tokens: 500,
          messages: [
            {
              role: "system",
              content: `You are an e-commerce product photography director. You can see the reference image. ${langInstruction} Follow the style direction exactly. ${guidance ?? ""} ${typeDirection ?? ""}`.trim(),
            },
            {
              role: "user",
              content: [
                { type: "image_url", image_url: { url: dataUrl } },
                { type: "text", text: userText },
              ],
            },
          ],
          thinking: { type: "disabled" },
        } as never);

        const genPrompt = response.choices[0]?.message?.content?.trim();
        if (genPrompt && genPrompt.length > 20) {
          return NextResponse.json({ enhanced: genPrompt, source: "model" as const });
        }
      }
    } catch {
      // Model, storage, or image read failed. Fall through to the style template.
      // Do not return the error text: it can echo request details.
    }
  }

  return templateResponse(styleKey || null, lang);
}
