import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  HERO_NO_OUTPUT_REASON,
  HERO_POLL_INTERVAL_MS,
  HERO_TIMEOUT_REASON,
  HERO_WAIT_BUDGET_MS,
  heroMissReason,
  heroStoredOutput,
  heroWaitDeadline,
  heroWaitFitsFunctionLimit,
  pollHeroPrediction,
  usesLongHeroWait,
} from "@/lib/generate/hero-wait";
import { HOBBY_MAX_DURATION_SECONDS, PACK_BUDGET_MS, PACK_CLOSE_MARGIN_MS } from "@/lib/generate/pack-timing";
import { packFailureReasonLabel } from "@/lib/generate/pack-summary";
import { LOCALE_OPTIONS, type AppLocale } from "@/lib/locales";

const TIMEOUT_COPY: Record<AppLocale, string> = {
  zh: "生成超时，请重试",
  en: "Generation timed out. Please try again.",
  ja: "生成がタイムアウトしました。もう一度お試しください。",
  ko: "생성 시간이 초과되었습니다. 다시 시도해 주세요.",
  es: "La generación agotó el tiempo. Inténtalo de nuevo.",
  fr: "La génération a expiré. Réessayez.",
  de: "Die Generierung hat das Zeitlimit überschritten. Bitte erneut versuchen.",
  "pt-BR": "A geração expirou. Tente de novo.",
  it: "La generazione è scaduta. Riprova.",
  ar: "انتهت مهلة التوليد. أعد المحاولة.",
};

const NO_OUTPUT_COPY: Record<AppLocale, string> = {
  zh: "模型没有返回图片。",
  en: "The model did not return an image.",
  ja: "モデルから画像が返りませんでした。",
  ko: "모델이 이미지를 반환하지 않았습니다.",
  es: "El modelo no devolvió ninguna imagen.",
  fr: "Le modèle n'a renvoyé aucune image.",
  de: "Das Modell hat kein Bild zurückgegeben.",
  "pt-BR": "O modelo não devolveu nenhuma imagem.",
  it: "Il modello non ha restituito alcuna immagine.",
  ar: "لم يُرجع النموذج أي صورة.",
};

const OVERLAY_COPY: Record<AppLocale, string> = {
  zh: "闪象正在为你重构画面，大约需要半分钟到两分钟…",
  en: "Flashant is composing your scene. This usually takes 30 seconds to 2 minutes.",
  ja: "Flashantが画面を再構成しています。通常は30秒から2分ほどかかります。",
  ko: "Flashant가 화면을 다시 구성하고 있습니다. 보통 30초에서 2분 정도 걸립니다.",
  es: "Flashant está recomponiendo tu escena. Suele tardar entre 30 segundos y 2 minutos.",
  fr: "Flashant recompose votre scène. Cela prend en général de 30 secondes à 2 minutes.",
  de: "Flashant setzt deine Szene neu zusammen. Das dauert meist 30 Sekunden bis 2 Minuten.",
  "pt-BR": "A Flashant está recompondo a sua cena. Isso costuma levar de 30 segundos a 2 minutos.",
  it: "Flashant sta ricomponendo la scena. Di solito servono da 30 secondi a 2 minuti.",
  ar: "تعيد Flashant تكوين المشهد. يستغرق ذلك عادةً من 30 ثانية إلى دقيقتين.",
};

describe("Vega hero wait budget", () => {
  it("gives Lite and Pro the pack budget and keeps 30s of function headroom", () => {
    expect(usesLongHeroWait("vega")).toBe(true);
    expect(usesLongHeroWait("vega-lite")).toBe(true);
    expect(usesLongHeroWait(" vega-lite ")).toBe(true);
    expect(usesLongHeroWait("flux")).toBe(false);
    expect(usesLongHeroWait("bria")).toBe(false);
    expect(HERO_WAIT_BUDGET_MS).toBe(PACK_BUDGET_MS);
    expect(HERO_WAIT_BUDGET_MS).toBe(270_000);
    expect(HERO_POLL_INTERVAL_MS).toBe(2_000);
    expect(heroWaitDeadline(1_000_000)).toBe(1_000_000 + 270_000);
    expect(HERO_WAIT_BUDGET_MS + PACK_CLOSE_MARGIN_MS).toBe(HOBBY_MAX_DURATION_SECONDS * 1000);
    expect(heroWaitFitsFunctionLimit(300)).toBe(true);
    expect(HERO_WAIT_BUDGET_MS).toBeGreaterThan(30 * 1_000);
  });

  it("polls until the budget and does not stop at 30 reads", async () => {
    let clock = 5_000;
    const deadline = heroWaitDeadline(clock);
    const sleeps: number[] = [];
    let reads = 0;
    const result = await pollHeroPrediction(
      async () => {
        reads += 1;
        return { status: "processing" as const, outputs: [] };
      },
      deadline,
      {
        now: () => clock,
        sleep: async (ms) => {
          sleeps.push(ms);
          clock += ms;
        },
      },
    );
    expect(result.status).toBe("processing");
    expect(heroMissReason(result)).toBe(HERO_TIMEOUT_REASON);
    expect(heroMissReason(result)).not.toBe(HERO_NO_OUTPUT_REASON);
    expect(clock).toBe(deadline);
    expect(reads).toBe(HERO_WAIT_BUDGET_MS / HERO_POLL_INTERVAL_MS + 1);
    expect(reads).toBeGreaterThan(31);
    expect(sleeps.reduce((sum, ms) => sum + ms, 0)).toBe(HERO_WAIT_BUDGET_MS);
    expect(Math.max(...sleeps)).toBeLessThanOrEqual(HERO_POLL_INTERVAL_MS);
  });

  it("keeps an image that arrives after the old 30s window and on the last read", async () => {
    let clock = 0;
    const deadline = heroWaitDeadline(clock);
    let reads = 0;
    const late = await pollHeroPrediction(
      async () => {
        reads += 1;
        if (clock < 80_000) return { status: "processing" as const, outputs: [] };
        return { status: "succeeded" as const, outputs: [{ url: "https://cdn.example/pro.png" }] };
      },
      deadline,
      {
        now: () => clock,
        sleep: async (ms) => {
          clock += ms;
        },
      },
    );
    expect(late.status).toBe("succeeded");
    expect(late.outputs[0]?.url).toBe("https://cdn.example/pro.png");
    expect(reads).toBeGreaterThan(31);
    expect(clock).toBeGreaterThan(30_000);
    expect(clock).toBeLessThan(deadline);

    clock = 0;
    const atDeadline = await pollHeroPrediction(
      async () => {
        if (clock >= deadline) {
          return { status: "succeeded" as const, outputs: [{ url: "https://cdn.example/last.png" }] };
        }
        return { status: "processing" as const, outputs: [] };
      },
      deadline,
      {
        now: () => clock,
        sleep: async (ms) => {
          clock += ms;
        },
      },
    );
    expect(atDeadline.outputs[0]?.url).toBe("https://cdn.example/last.png");
    expect(clock).toBe(deadline);

    let earlyReads = 0;
    const present = await pollHeroPrediction(
      async () => {
        earlyReads += 1;
        return { status: "processing" as const, outputs: [{ url: "https://cdn.example/already.png" }] };
      },
      deadline,
      {
        now: () => 0,
        sleep: async () => {
          throw new Error("must not keep waiting after an image exists");
        },
        settled: (result) => Boolean(heroStoredOutput(result, true)),
      },
    );
    expect(earlyReads).toBe(1);
    expect(present.outputs[0]?.url).toBe("https://cdn.example/already.png");
  });

  it("stores a URL that is already present and separates timeout from no output", () => {
    const image = { url: "https://cdn.example/lite.png", fileSize: 4 };
    expect(heroStoredOutput({ status: "processing", outputs: [image] }, true)?.url).toBe(image.url);
    expect(heroStoredOutput({ status: "processing", outputs: [image] }, false)).toBeUndefined();
    expect(heroStoredOutput({ status: "failed", outputs: [image] }, true)?.url).toBe(image.url);
    expect(heroMissReason({ status: "processing", outputs: [] })).toBe(HERO_TIMEOUT_REASON);
    expect(heroMissReason({ status: "failed", outputs: [], error: "no_output" })).toBe(HERO_NO_OUTPUT_REASON);
    expect(heroMissReason({ status: "succeeded", outputs: [] })).toBe(HERO_NO_OUTPUT_REASON);
    expect(heroMissReason({ status: "failed", outputs: [], error: "No outputs from Replicate" })).toBe(HERO_NO_OUTPUT_REASON);
    expect(heroMissReason({ status: "failed", outputs: [], error: "vega_failed" })).toBe("vega_failed");
  });
});

describe("hero failure copy", () => {
  it("uses the timeout sentence in every locale and keeps no-output for a finished empty result", () => {
    for (const { code } of LOCALE_OPTIONS) {
      const timeout = packFailureReasonLabel(HERO_TIMEOUT_REASON, code);
      const missing = packFailureReasonLabel(HERO_NO_OUTPUT_REASON, code);
      const alias = packFailureReasonLabel("no_output", code);
      expect(timeout, code).toBe(TIMEOUT_COPY[code]);
      expect(missing, code).toBe(NO_OUTPUT_COPY[code]);
      expect(alias, code).toBe(missing);
      expect(timeout, code).not.toBe(missing);
      expect(timeout, code).not.toContain("prediction_timeout");
      expect(timeout, code).not.toContain("No output from provider");
      expect(missing, code).not.toContain("5-8");
      expect(missing, code).not.toContain("5–8");
    }
  });
});

describe("generating overlay copy", () => {
  const root = path.resolve(__dirname, "../../messages");

  it("drops the 5–8 second promise in every locale file", () => {
    const files = readdirSync(root).filter((name) => name.endsWith(".json")).sort();
    expect(files).toEqual(LOCALE_OPTIONS.map((locale) => `${locale.code}.json`).sort());
    for (const file of files) {
      const code = file.replace(/\.json$/, "") as AppLocale;
      const messages = JSON.parse(readFileSync(path.join(root, file), "utf8")) as {
        generate: { generatingOverlay: string };
      };
      const overlay = messages.generate.generatingOverlay;
      expect(overlay, code).toBe(OVERLAY_COPY[code]);
      expect(overlay, code).not.toMatch(/5\s*[-–]\s*8/);
      expect(overlay.toLowerCase(), code).not.toContain("seconds...");
    }
  });
});
