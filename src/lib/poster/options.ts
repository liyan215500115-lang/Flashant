/** Languages the workbench can select. Copy text does not choose this. */
export const POSTER_LANGUAGES = ["zh", "en", "ja", "ko"] as const;

export type PosterLanguage = (typeof POSTER_LANGUAGES)[number];

export function posterLanguage(value: unknown): PosterLanguage {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (raw === "en" || raw.startsWith("en-")) return "en";
  if (raw === "ja" || raw === "jp" || raw.startsWith("ja-")) return "ja";
  if (raw === "ko" || raw === "kr" || raw.startsWith("ko-")) return "ko";
  return "zh";
}

/**
 * Font script for type drawn on a detail image.
 * 目标语种 chooses this. Chinese, Japanese, and Korean keep their faces.
 * Other target languages use the Latin face. There is no separate poster language.
 */
export function posterMarketFromLanguage(language: string): PosterLanguage {
  const raw = language.trim().toLowerCase();
  if (raw === "zh" || raw.startsWith("zh-")) return "zh";
  if (raw === "ja" || raw === "jp" || raw.startsWith("ja-")) return "ja";
  if (raw === "ko" || raw === "kr" || raw.startsWith("ko-")) return "ko";
  return "en";
}

export function isPosterLanguage(value: string): value is PosterLanguage {
  return (POSTER_LANGUAGES as readonly string[]).includes(value);
}
