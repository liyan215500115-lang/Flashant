import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { BLANKET_TEXT_BAN, PRESERVE_PRODUCT_LETTERING, shotPreservesProductLettering } from "@/lib/generate/product-lettering";
import { packFailureReasonLabel } from "@/lib/generate/pack-summary";

const { getProviderMock, openaiCreate, fluxCreate, uploadBuffer, fetchImageBuffer, storage } = vi.hoisted(() => {
  const openaiCreate = vi.fn();
  const fluxCreate = vi.fn();
  return {
    openaiCreate,
    fluxCreate,
    uploadBuffer: vi.fn(),
    fetchImageBuffer: vi.fn(),
    storage: { enabled: false },
    getProviderMock: vi.fn((name?: string) => {
      if (name === "vega") return { createPrediction: fluxCreate, getPrediction: vi.fn() };
      if (name === "openai") return { createPrediction: openaiCreate, getPrediction: vi.fn() };
      throw new Error(`${name ?? "default"} must not run a pack shot`);
    }),
  };
});

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "user_1" } })) }));
vi.mock("@/lib/db", () => ({
  db: {
    imageProject: {
      findUnique: vi.fn(async () => ({ id: "proj_1", userId: "user_1" })),
      update: vi.fn(async () => ({})),
    },
    task: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async () => ({ id: "task_1" })),
      update: vi.fn(async () => ({})),
      count: vi.fn(async () => 0),
    },
    productImage: {
      findUnique: vi.fn(async () => ({
        id: "img_1",
        s3Key: null,
        originalUrl: "https://cdn.example/product.jpg",
      })),
    },
    generatedImage: {
      create: vi.fn(async () => ({ id: "gen_caption" })),
      update: vi.fn(async () => ({})),
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
    },
    brandPreset: { findUnique: vi.fn() },
    promptTemplate: { findUnique: vi.fn(async () => null) },
  },
}));
vi.mock("@/lib/creem/credits-runtime", () => ({
  chargeScreenedGeneration: vi.fn(async () => ({
    ok: true,
    tier: "PRO",
    balance: 79,
    allotmentConfigured: true,
    hold: {
      accountId: "cca_unit",
      transactionId: "cct_unit",
      amount: 1,
      moderationId: "mod_unit",
      reference: "gen:unit",
      idempotencyKey: "debit:unit",
    },
  })),
  refundGenerationDebit: vi.fn(async () => ({ reversed: true })),
  localPlanTier: vi.fn(async () => "FREE"),
}));
vi.mock("@/lib/ai/registry", () => ({ getProvider: getProviderMock }));
vi.mock("@/lib/s3", () => ({
  getSignedGetUrl: vi.fn(async () => "https://cdn.example/signed.jpg"),
  uploadBuffer,
  hasS3Config: () => storage.enabled,
}));
vi.mock("@/lib/reference-image", () => ({
  prepareReferenceImage: vi.fn(async (url: string) => url),
}));
vi.mock("@/lib/overlay-logo", () => ({
  overlayLogo: vi.fn(),
  fetchImageBuffer,
}));
vi.mock("@/lib/server-t", () => ({ serverT: vi.fn(async (key: string) => key) }));

import { generateDetailPack } from "@/app/api/generate/route";
import { db } from "@/lib/db";
import { refundGenerationDebit } from "@/lib/creem/credits-runtime";

const PROVIDER_URL = "https://provider.example/vega-or-flux.png";
const STORED_URL = "https://cdn.example/stored/unit.png";
const SPEC = "温和保湿";
const SELLING_LAYOUT = {
  enabled: true,
  market: "zh",
  copy: {
    series: "HOME",
    title: "柔软鞋面 室内好走",
    dek: "轻便不累脚",
    tags: [
      { en: "柔软鞋面", cn: "贴脚" },
      { en: "保暖内里", cn: "室内" },
      { en: "轻便鞋底", cn: "好走" },
    ],
  },
};

async function productPng(): Promise<Buffer> {
  const swatch = await sharp({
    create: { width: 80, height: 50, channels: 3, background: { r: 220, g: 30, b: 40 } },
  }).png().toBuffer();
  return sharp({
    create: { width: 220, height: 220, channels: 3, background: { r: 255, g: 255, b: 255 } },
  }).composite([{ input: swatch, top: 24, left: 70 }]).png().toBuffer();
}

function allowModeration() {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
    decision: "allow",
    id: "mod_unit",
    object: "moderation_result",
  }), { status: 200, headers: { "content-type": "application/json" } })));
}

function sellingShot(extra?: { prompt?: string; specText?: string; baseStyle?: string; poster?: unknown }) {
  return {
    userId: "user_1",
    imageProjectId: "proj_1",
    productImageId: "img_1",
    baseStyle: extra?.baseStyle ?? "soft studio light",
    poster: extra?.poster,
    detailTypes: [{
      key: "selling_points",
      prompt: extra?.prompt ?? "核心卖点 — 请写成大字",
      specText: extra && "specText" in extra ? extra.specText : SPEC,
    }],
  };
}

async function quietPlate(): Promise<Buffer> {
  return sharp({
    create: { width: 640, height: 640, channels: 3, background: { r: 22, g: 18, b: 16 } },
  }).png().toBuffer();
}

beforeEach(() => {
  vi.clearAllMocks();
  storage.enabled = false;
  vi.stubEnv("CREEM_MODERATION", "enforce");
  vi.stubEnv("CREEM_API_KEY", "creem_test_unit");
  allowModeration();
  openaiCreate.mockResolvedValue({
    predictionId: "oa_1",
    status: "succeeded",
    outputs: [{ url: PROVIDER_URL }],
  });
  fluxCreate.mockResolvedValue({
    predictionId: "flux_1",
    status: "succeeded",
    outputs: [{ url: PROVIDER_URL }],
  });
  uploadBuffer.mockResolvedValue({ s3Key: "generated/unit.png", publicUrl: STORED_URL });
  fetchImageBuffer.mockImplementation(async () => productPng());
});

describe("product-showing pack shots", () => {
  it("keeps original lettering and leaves spec text out of the model prompt", { timeout: 20_000 }, async () => {
    for (const key of ["lifestyle", "multi_angle", "detail", "in_use", "scene_atmosphere"] as const) {
      expect(shotPreservesProductLettering(key)).toBe(true);
    }
    expect(shotPreservesProductLettering("selling_points")).toBe(false);

    const res = await generateDetailPack({
      userId: "user_1",
      imageProjectId: "proj_1",
      productImageId: "img_1",
      detailTypes: ["lifestyle", "multi_angle", "detail", "in_use"].map((key) => ({
        key,
        prompt: `浴室晨光 ${SPEC}`,
        specText: SPEC,
      })),
    });
    expect(res.status).toBe(200);
    const prompts = fluxCreate.mock.calls.map((call) => String(call[0].prompt));
    expect(prompts).toHaveLength(4);
    for (const prompt of prompts) {
      expect(prompt).not.toContain(BLANKET_TEXT_BAN);
      expect(prompt).toContain(PRESERVE_PRODUCT_LETTERING);
      expect(prompt).not.toContain(SPEC);
      expect(prompt).toContain("浴室晨光");
      expect(prompt.toLowerCase()).not.toContain("selling point");
    }
    expect(prompts.some((prompt) => prompt.includes("Macro photograph"))).toBe(true);
    expect(prompts.some((prompt) => prompt.includes("near-90°"))).toBe(true);
    expect(prompts.some((prompt) => prompt.includes("Single frame only"))).toBe(true);
    expect(prompts.some((prompt) => prompt.includes("Every panel"))).toBe(false);
  });
});

describe("info-shot spec captions", () => {
  it("does not send spec text to the model and does not draw one line under the product", async () => {
    storage.enabled = true;
    const res = await generateDetailPack(sellingShot());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBeUndefined();
    expect(json.failed ?? []).toEqual([]);
    const prompt = String(fluxCreate.mock.calls[0][0].prompt);
    expect(prompt).not.toContain(SPEC);
    expect(prompt).not.toContain("请写成大字");
    expect(prompt).not.toContain("soft studio light");
    expect(prompt).not.toContain(BLANKET_TEXT_BAN);
    expect(prompt).toContain(PRESERVE_PRODUCT_LETTERING);
    expect(prompt).not.toContain("85%");
    expect(prompt).toContain("Do not paint a bottom bar");
    expect(prompt).toContain("Do not paint a headline, caption, selling-point label");
    expect(openaiCreate).not.toHaveBeenCalled();

    const storedPrompt = String(vi.mocked(db.generatedImage.create).mock.calls[0][0].data.promptUsed);
    expect(storedPrompt).not.toContain(SPEC);
    expect(storedPrompt).toContain("existing brand name");
  });

  it("keeps original lettering allowed when the user entered no spec text", async () => {
    const res = await generateDetailPack(sellingShot({ prompt: "核心卖点", specText: "" }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBeUndefined();
    const prompt = String(fluxCreate.mock.calls[0][0].prompt);
    expect(prompt).not.toContain(BLANKET_TEXT_BAN);
    expect(prompt).toContain("existing brand name");
    expect(prompt).not.toContain("核心卖点");
  });

  it("does not overlay style boilerplate and still returns a clean product shot", async () => {
    const res = await generateDetailPack(sellingShot({
      prompt: "",
      specText: "Product in clean style",
      baseStyle: "Product in clean style",
    }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBeUndefined();
    expect(JSON.stringify(json)).not.toMatch(/叠加海报/);
    const prompt = String(fluxCreate.mock.calls[0][0].prompt);
    const cleanStyleBan = 'Never render prompt instructions such as "Product in clean style" as visible text.';
    expect(prompt).toContain(cleanStyleBan);
    expect(prompt.split(cleanStyleBan).join("")).not.toContain("Product in clean style");
    expect(prompt).toContain("Style lock");
    expect(prompt).toContain("Do not paint a bottom bar");
    expect(prompt.toLowerCase()).toContain("white");
    const storedPrompt = String(vi.mocked(db.generatedImage.create).mock.calls[0][0].data.promptUsed);
    expect(storedPrompt).toContain(cleanStyleBan);
    expect(storedPrompt.split(cleanStyleBan).join("")).not.toContain("Product in clean style");
  });

  const VISION_LAYERS = {
    series: "开口拖鞋 · 绳纹包边",
    title1: "宽条纹鞋面，",
    title2: "开口直接套入。",
    dek: "细织鞋床，绳纹包边。",
    points: [
      { main: "宽幅鞋面", sub: "竖向织纹" },
      { main: "编织鞋床", sub: "细密纹理" },
      { main: "绳纹包边", sub: "绕过鞋沿" },
    ],
  };

  it("leaves 核心卖点 unlettered when the switch is off", async () => {
    storage.enabled = true;
    fetchImageBuffer.mockImplementation(async () => quietPlate());
    const writer = vi.fn(async () => VISION_LAYERS);
    const res = await generateDetailPack({
      ...sellingShot({ prompt: "", specText: "" }),
      poster: { enabled: false },
      sellingPointWriter: writer,
    });
    expect(res.status).toBe(200);
    expect(writer).not.toHaveBeenCalled();
    const json = await res.json();
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBeUndefined();
    expect(json.posters ?? []).toEqual([]);
    const meta = vi.mocked(db.generatedImage.create).mock.calls[0][0].data.generationMeta as {
      lettered?: boolean;
      copy?: { title?: string };
    };
    expect(meta.lettered).not.toBe(true);
    expect(meta.copy).toBeUndefined();
    const prompt = String(fluxCreate.mock.calls[0][0].prompt);
    expect(prompt).toContain("Do not paint a headline, caption, selling-point label");
    expect(prompt).toContain("Do not draw any marketing words");
    expect(prompt).toContain("two-line title");
  });

  it("letters 核心卖点 from vision when the switch is on and the fields are empty", async () => {
    storage.enabled = true;
    fetchImageBuffer.mockImplementation(async () => quietPlate());
    const writer = vi.fn(async () => VISION_LAYERS);
    const res = await generateDetailPack({
      ...sellingShot({ prompt: "", specText: "" }),
      poster: { enabled: true },
      targetLanguage: "zh",
      sellingPointWriter: writer,
    });
    expect(res.status).toBe(200);
    expect(writer).toHaveBeenCalledTimes(1);
    const json = await res.json();
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBe(true);
    expect(json.posters ?? []).toEqual([]);
    const meta = vi.mocked(db.generatedImage.create).mock.calls[0][0].data.generationMeta as {
      copy: { series?: string; title: string; dek: string; tags: unknown[] };
    };
    expect(meta.copy.series ?? "").toBe("");
    expect(meta.copy.title).toBe("宽条纹鞋面，\n开口直接套入。");
    expect(meta.copy.dek).toContain("细织鞋床");
    expect(meta.copy.tags).toHaveLength(3);
    const uploaded = uploadBuffer.mock.calls[0][0] as Buffer;
    const metaImage = await sharp(uploaded).metadata();
    expect(metaImage.width).toBe(640);
    expect(metaImage.height).toBe(640);
    const { data, info } = await sharp(uploaded).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let lightTop = 0;
    let lightBottom = 0;
    let bottomMinX = info.width;
    let bottomMaxX = 0;
    for (let y = 0; y < info.height; y += 2) {
      for (let x = 0; x < info.width; x += 2) {
        const i = (y * info.width + x) * info.channels;
        const inked = Math.abs(data[i] - 22) > 12 || Math.abs(data[i + 1] - 18) > 12 || Math.abs(data[i + 2] - 16) > 12;
        if (!inked) continue;
        if (y < info.height * 0.3 && x < info.width * 0.5) lightTop += 1;
        if (y > info.height * 0.7) {
          lightBottom += 1;
          bottomMinX = Math.min(bottomMinX, x);
          bottomMaxX = Math.max(bottomMaxX, x);
        }
      }
    }
    expect(lightTop).toBeGreaterThan(10);
    expect(lightBottom).toBeGreaterThan(10);
    expect(bottomMaxX - bottomMinX).toBeGreaterThan(info.width * 0.4);
    const prompt = String(fluxCreate.mock.calls[0][0].prompt);
    expect(prompt).not.toContain("宽条纹鞋面");
    expect(prompt).not.toContain("开口直接套入");
  });

  const ENGLISH_LAYERS = {
    series: "Open slide",
    title1: "Wide knit strap,",
    title2: "Step straight in.",
    dek: "Woven footbed, cord edge.",
    points: [
      { main: "Wide strap", sub: "Vertical knit" },
      { main: "Woven bed", sub: "Fine texture" },
      { main: "Cord edge", sub: "Around the sole" },
    ],
  };

  it("does not draw 核心卖点 copy that is not the English target language", async () => {
    storage.enabled = true;
    fetchImageBuffer.mockImplementation(async () => quietPlate());
    const writer = vi.fn(async () => VISION_LAYERS);
    const res = await generateDetailPack({
      ...sellingShot({ prompt: "", specText: "", baseStyle: "棉拖鞋" }),
      projectTitle: "棉拖鞋",
      poster: { enabled: true },
      targetLanguage: "en",
      sellingPointWriter: writer,
    });
    const json = await res.json();
    expect(writer).toHaveBeenCalledTimes(2);
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBeUndefined();
    expect(json.posterFailed?.[0]?.reason).toBe("selling_point_copy_unqualified");
    const meta = vi.mocked(db.generatedImage.create).mock.calls[0][0].data.generationMeta as {
      copy?: { title?: string };
    };
    expect(meta.copy).toBeUndefined();
    expect(JSON.stringify(meta)).not.toContain("宽条纹鞋面");
  });

  it("letters a default studio request in the chosen English target language", async () => {
    storage.enabled = true;
    fetchImageBuffer.mockImplementation(async () => quietPlate());
    const writer = vi.fn(async (request: { language?: string; productTitle?: string }) => {
      expect(request.language).toBe("en");
      expect(request.productTitle).toBe("棉拖鞋");
      return ENGLISH_LAYERS;
    });
    const res = await generateDetailPack({
      ...sellingShot({ prompt: "", specText: "细织鞋床", baseStyle: "棉拖鞋" }),
      projectTitle: "棉拖鞋",
      poster: { enabled: true },
      targetLanguage: "en",
      sellingPointWriter: writer,
    });
    expect(res.status).toBe(200);
    expect(writer).toHaveBeenCalledTimes(1);
    const meta = vi.mocked(db.generatedImage.create).mock.calls[0][0].data.generationMeta as {
      copy: { title: string; dek: string; series?: string };
    };
    expect(meta.copy.title).toBe("Wide knit strap,\nStep straight in.");
    expect(meta.copy.dek).toBe(ENGLISH_LAYERS.dek);
    expect(meta.copy.series ?? "").toBe("");
    const uploaded = uploadBuffer.mock.calls[0][0] as Buffer;
    const { data, info } = await sharp(uploaded).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let light = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      if (data[i] > 200 && data[i + 1] > 190 && data[i + 2] > 180) light += 1;
    }
    expect(light).toBeGreaterThan(30);
    expect(String(fluxCreate.mock.calls[0][0].prompt)).not.toContain("Wide knit strap");
  });

  it("follows German, French, Spanish, Japanese, Korean, and Arabic", async () => {
    storage.enabled = true;
    fetchImageBuffer.mockImplementation(async () => quietPlate());
    const copies = {
      de: { series: "Offen", title1: "Breites Band,", title2: "Direkt hinein.", dek: "Gewebtes Bett.", main: "Band", sub: "Gewebe" },
      fr: { series: "Ouvert", title1: "Bride large,", title2: "Entrée directe.", dek: "Lit tissé.", main: "Bride", sub: "Tissu" },
      es: { series: "Abierta", title1: "Tira ancha,", title2: "Entrada directa.", dek: "Lecho tejido.", main: "Tira", sub: "Tejido" },
      ja: { series: "開口", title1: "幅広の紐、", title2: "そのまま入る。", dek: "織りの床。", main: "幅広", sub: "織り" },
      ko: { series: "개방", title1: "넓은 끈,", title2: "바로 신는다.", dek: "짠 깔창.", main: "끈", sub: "짜임" },
      ar: { series: "نعل", title1: "شريط عريض", title2: "دخول مباشر", dek: "نسيج ناعم", main: "شريط", sub: "نسيج" },
    } as const;
    for (const language of ["de", "fr", "es", "ja", "ko", "ar"] as const) {
      uploadBuffer.mockClear();
      vi.mocked(db.generatedImage.create).mockClear();
      const copy = copies[language];
      const layers = {
        series: copy.series,
        title1: copy.title1,
        title2: copy.title2,
        dek: copy.dek,
        points: [
          { main: copy.main, sub: copy.sub },
          { main: copy.series, sub: copy.dek },
          { main: copy.title2, sub: copy.main },
        ],
      };
      const writer = vi.fn(async (request: { language?: string }) => {
        expect(request.language).toBe(language);
        return layers;
      });
      const res = await generateDetailPack({
        ...sellingShot({ prompt: "", specText: "", baseStyle: "棉拖鞋" }),
        projectTitle: "棉拖鞋",
        poster: { enabled: true },
        targetLanguage: language,
        interfaceLanguage: "zh",
        sellingPointWriter: writer,
      });
      expect(res.status, language).toBe(200);
      const meta = vi.mocked(db.generatedImage.create).mock.calls.at(-1)?.[0].data.generationMeta as {
        copy: { title: string };
      };
      expect(meta.copy.title, language).toContain(copy.title1);
      expect(uploadBuffer, language).toHaveBeenCalled();
    }
  });

  it("defaults to English when no target language and no interface language are selected", async () => {
    storage.enabled = true;
    fetchImageBuffer.mockImplementation(async () => quietPlate());
    const writer = vi.fn(async (request: { language?: string }) => {
      expect(request.language).toBe("en");
      return ENGLISH_LAYERS;
    });
    const res = await generateDetailPack({
      ...sellingShot({ prompt: "核心卖点", specText: "细织鞋床", baseStyle: "棉拖鞋" }),
      projectTitle: "棉拖鞋",
      poster: { enabled: true },
      targetLanguage: "en",
      sellingPointWriter: writer,
    });
    expect(res.status).toBe(200);
    expect(writer).toHaveBeenCalledTimes(1);
    const meta = vi.mocked(db.generatedImage.create).mock.calls[0][0].data.generationMeta as {
      copy: { title: string };
    };
    expect(meta.copy.title).toContain("Step straight in.");
  });

  it("uses the interface language when the customer did not choose a target language", async () => {
    fetchImageBuffer.mockImplementation(async () => quietPlate());
    const writer = vi.fn(async (request: { language?: string }) => {
      expect(request.language).toBe("ja");
      return null;
    });
    const res = await generateDetailPack({
      ...sellingShot({ specText: "" }),
      poster: { enabled: true },
      interfaceLanguage: "ja",
      sellingPointWriter: writer,
    });
    expect(writer).toHaveBeenCalledTimes(2);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBeUndefined();
    expect(json.posterFailed?.[0]?.reason).toBe("selling_point_copy_unqualified");
  });

  it("keeps poster text the customer already wrote and does not translate it", async () => {
    storage.enabled = true;
    fetchImageBuffer.mockImplementation(async () => quietPlate());
    const writer = vi.fn(async () => ENGLISH_LAYERS);
    const res = await generateDetailPack({
      ...sellingShot({ specText: "", poster: SELLING_LAYOUT }),
      targetLanguage: "zh",
      sellingPointWriter: writer,
    });
    expect(res.status).toBe(200);
    expect(writer).not.toHaveBeenCalled();
    const meta = vi.mocked(db.generatedImage.create).mock.calls[0][0].data.generationMeta as {
      copy: { title: string; series?: string };
    };
    expect(meta.copy.title).toContain("柔软鞋面");
    expect(meta.copy.series ?? "").toBe("");
  });

  it("does not deliver a plate when a glyph is missing", async () => {
    storage.enabled = true;
    fetchImageBuffer.mockImplementation(async () => quietPlate());
    const writer = vi.fn(async () => ({
      ...ENGLISH_LAYERS,
      title1: "Missing \uE000",
    }));
    const res = await generateDetailPack({
      ...sellingShot({ specText: "" }),
      targetLanguage: "en",
      poster: { enabled: true },
      sellingPointWriter: writer,
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBeUndefined();
    expect(json.posterFailed?.[0]?.reason).toBe("caption_glyphs_missing");
  });

  it("gives spec text to vision as a basis instead of drawing that one line", async () => {
    storage.enabled = true;
    fetchImageBuffer.mockImplementation(async () => quietPlate());
    const writer = vi.fn(async (request: { basis?: string }) => {
      expect(request.basis).toContain("细织鞋床");
      return VISION_LAYERS;
    });
    const res = await generateDetailPack({
      ...sellingShot({ specText: "细织鞋床" }),
      poster: { enabled: true },
      targetLanguage: "zh",
      sellingPointWriter: writer,
    });
    expect(res.status).toBe(200);
    expect(writer).toHaveBeenCalledTimes(1);
    expect(String(fluxCreate.mock.calls[0][0].prompt)).not.toContain("细织鞋床");
  });

  it("retries vision once and does not keep an unlettered plate", async () => {
    storage.enabled = true;
    fetchImageBuffer.mockImplementation(async () => quietPlate());
    const writer = vi.fn(async () => null);
    const res = await generateDetailPack({
      ...sellingShot({ specText: "" }),
      poster: { enabled: true },
      sellingPointWriter: writer,
    });
    expect(writer).toHaveBeenCalledTimes(2);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBeUndefined();
    expect(json.posterFailed?.[0]?.reason).toBe("selling_point_copy_unqualified");
    expect(JSON.stringify(json)).not.toMatch(/叠加海报|poster switch|layout_missing/);
  });

  it("draws the accepted selling-point layout when the switch is on and keeps the frame", async () => {
    storage.enabled = true;
    fetchImageBuffer.mockImplementation(async () => quietPlate());
    const res = await generateDetailPack({
      ...sellingShot({ specText: "", poster: SELLING_LAYOUT }),
      targetLanguage: "zh",
    });
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.generated[0].url).toBe(STORED_URL);
    expect(json.failed ?? []).toEqual([]);
    expect(json.posters ?? []).toEqual([]);
    const uploaded = uploadBuffer.mock.calls[0][0] as Buffer;
    const before = await sharp(await quietPlate()).metadata();
    const after = await sharp(uploaded).metadata();
    expect(after.width).toBe(before.width);
    expect(after.height).toBe(before.height);
    const { data, info } = await sharp(uploaded).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let light = 0;
    let lightTopLeft = 0;
    for (let y = 0; y < info.height; y += 1) {
      for (let x = 0; x < info.width; x += 2) {
        const i = (y * info.width + x) * info.channels;
        const ink = data[i] > 200 && data[i + 1] > 190 && data[i + 2] > 180;
        if (!ink) continue;
        light += 1;
        if (x < info.width * 0.45 && y < info.height * 0.45) lightTopLeft += 1;
      }
    }
    expect(light).toBeGreaterThan(40);
    expect(lightTopLeft).toBeGreaterThan(10);
    const prompt = String(fluxCreate.mock.calls[0][0].prompt);
    expect(prompt).not.toContain("HOME");
    expect(prompt).not.toContain("柔软鞋面");
    expect(prompt).not.toContain("SOFT");
    const updates = vi.mocked(db.generatedImage.update).mock.calls.map((call) => call[0].data);
    expect(updates.some((row) => row.url === STORED_URL && row.s3Key === "generated/unit.png")).toBe(true);
    expect(updates.some((row) => row.status === "SUCCEEDED" && row.url === STORED_URL)).toBe(true);
  });

  it("retries a failed transfer and then stores our URL", async () => {
    storage.enabled = true;
    fetchImageBuffer.mockImplementation(async () => quietPlate());
    uploadBuffer
      .mockRejectedValueOnce(new Error("COS timeout"))
      .mockRejectedValueOnce(new Error("COS timeout"))
      .mockResolvedValueOnce({ s3Key: "generated/unit.png", publicUrl: STORED_URL })
      .mockResolvedValueOnce({ s3Key: "generated/clean.png", publicUrl: "https://cdn.example/clean.png" });
    const res = await generateDetailPack({
      ...sellingShot({ specText: "", poster: SELLING_LAYOUT }),
      targetLanguage: "zh",
    });
    const json = await res.json();
    expect(uploadBuffer.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(json.generated[0].url).toBe(STORED_URL);
    expect(json.failed ?? []).toEqual([]);
  });

  it("does not treat an overlay failure as a successful uncaptioned image", async () => {
    storage.enabled = true;
    fetchImageBuffer.mockRejectedValue(new Error("COS timeout"));
    const res = await generateDetailPack(sellingShot({ specText: "", poster: SELLING_LAYOUT }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBeUndefined();
    expect(json.posterFailed?.[0]?.reason).toBe("poster_source_unavailable");
    expect(JSON.stringify(json.generated)).toContain(PROVIDER_URL);
  });

  it("does not keep a success when the caption cannot be stored", async () => {
    storage.enabled = true;
    fetchImageBuffer.mockImplementation(async () => quietPlate());
    uploadBuffer.mockRejectedValue(new Error("storage down"));
    const res = await generateDetailPack(sellingShot({ specText: "", poster: SELLING_LAYOUT }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain(STORED_URL);
  });

  it("keeps the provider URL only after persistence retries fail on a shot with no spec text", async () => {
    storage.enabled = true;
    uploadBuffer.mockRejectedValue(new Error("COS timeout"));
    const res = await generateDetailPack({
      userId: "user_1",
      imageProjectId: "proj_1",
      productImageId: "img_1",
      detailTypes: [{ key: "lifestyle", prompt: "bathroom morning light" }],
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(uploadBuffer).toHaveBeenCalledTimes(3);
    expect(json.generated[0].url).toBe(PROVIDER_URL);
    expect(json.completed).toBe(1);
    const created = vi.mocked(db.generatedImage.create).mock.calls.map((call) => call[0].data);
    expect(created).toHaveLength(1);
    expect(created[0].status).toBe("SUCCEEDED");
    expect(created[0].url).toBe(PROVIDER_URL);
  });
});
