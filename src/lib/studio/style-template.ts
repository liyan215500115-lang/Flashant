import { STYLE_PROMPTS, type StylePrompt } from "@/lib/ai/style-prompts";

/** Merchant engines fill the short flux template. Other engines keep the long form. */
export function usesShortStyleTemplate(engineType?: string | null): boolean {
  return (
    !engineType ||
    engineType === "vega" ||
    engineType === "vega-lite" ||
    engineType === "flux" ||
    engineType === "bria"
  );
}

export function styleByKey(styleKey: string | null | undefined): StylePrompt | null {
  const key = styleKey?.trim();
  if (!key) return null;
  return STYLE_PROMPTS.find((style) => style.key === key) ?? null;
}

/** The text a style click writes before any vision rewrite. Chinese uses the zh template. */
export function pickerStyleTemplate(
  style: StylePrompt,
  locale: string,
  engineType?: string | null,
): string {
  const zh = locale === "zh";
  let prompt: string;
  if (usesShortStyleTemplate(engineType)) {
    prompt = zh ? style.promptFluxZh : style.promptFlux;
    if (engineType === "bria") {
      prompt = prompt
        .replace(/Keep the product identical to the reference image,?\s*/i, "")
        .replace(/保持产品与参考图完全一致[，,]?\s*/g, "");
    }
  } else {
    prompt = zh ? style.promptZh : style.prompt;
  }
  return prompt;
}

export function templateForStyleKey(
  styleKey: string | null | undefined,
  locale: string,
  engineType?: string | null,
): string {
  const style = styleByKey(styleKey);
  if (!style) return "";
  return pickerStyleTemplate(style, locale, engineType);
}

/** True when the box still holds that style's template and has not been edited. */
export function isUneditedStyleTemplate(
  text: string,
  styleKey: string | null | undefined,
  locale: string,
  engineType?: string | null,
): boolean {
  const expected = templateForStyleKey(styleKey, locale, engineType).trim();
  return expected.length > 0 && text.trim() === expected;
}
