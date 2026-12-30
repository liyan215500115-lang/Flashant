import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const { openaiCreate, fluxCreate, uploadBuffer, fetchImageBuffer, storage } = vi.hoisted(() => ({
  openaiCreate: vi.fn(),
  fluxCreate: vi.fn(),
  uploadBuffer: vi.fn(),
  fetchImageBuffer: vi.fn(),
  storage: { enabled: false },
}));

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
      findUnique: vi.fn(async () => ({ id: "img_1", s3Key: null, originalUrl: "https://cdn.example/product.jpg" })),
    },
    generatedImage: {
      create: vi.fn(),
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
    hold: { accountId: "cca_unit", transactionId: "cct_unit", amount: 1, moderationId: "mod_unit", reference: "gen:unit", idempotencyKey: "debit:unit" },
  })),
  refundGenerationDebit: vi.fn(async () => ({ reversed: true })),
  localPlanTier: vi.fn(async () => "FREE"),
}));
vi.mock("@/lib/ai/registry", () => ({
  getProvider: (name?: string) => {
    if (name === "vega") return { createPrediction: fluxCreate, getPrediction: vi.fn() };
    if (name === "openai") return { createPrediction: openaiCreate, getPrediction: vi.fn() };
    throw new Error(`${name ?? "default"} must not run a pack shot`);
  },
}));
vi.mock("@/lib/s3", () => ({
  getSignedGetUrl: vi.fn(async () => "https://cdn.example/signed.jpg"),
  uploadBuffer,
  hasS3Config: () => storage.enabled,
}));
vi.mock("@/lib/reference-image", () => ({ prepareReferenceImage: vi.fn(async (url: string) => url) }));
vi.mock("@/lib/overlay-logo", () => ({ overlayLogo: vi.fn(), fetchImageBuffer }));
vi.mock("@/lib/server-t", () => ({ serverT: vi.fn(async (key: string) => key) }));

import { generateDetailPack } from "@/app/api/generate/route";
import { db } from "@/lib/db";

const PROVIDER_URL = "https://provider.example/unlettered.png";
const LETTERED_URL = "https://cdn.example/lettered.png";
const CLEAN_URL = "https://cdn.example/clean.png";
const TITLE = "磨砂圆柱瓶身";
const GENERATED_LAYERS = {
  series: "开口拖鞋",
  title1: "宽条纹鞋面",
  title2: "开口直接套入",
  dek: "细织鞋床",
  points: [
    { main: "宽幅鞋面", sub: "竖向织纹" },
    { main: "编织鞋床", sub: "细密纹理" },
    { main: "绳纹包边", sub: "绕过鞋沿" },
  ],
};

async function productPng(): Promise<Buffer> {
  const swatch = await sharp({
    create: { width: 80, height: 50, channels: 3, background: { r: 180, g: 40, b: 40 } },
  }).png().toBuffer();
  return sharp({
    create: { width: 240, height: 320, channels: 3, background: { r: 250, g: 248, b: 244 } },
  }).composite([{ input: swatch, top: 120, left: 80 }]).png().toBuffer();
}

function allowModeration() {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
    decision: "allow",
    id: "mod_unit",
    object: "moderation_result",
  }), { status: 200, headers: { "content-type": "application/json" } })));
}

beforeEach(() => {
  vi.clearAllMocks();
  storage.enabled = true;
  vi.stubEnv("CREEM_MODERATION", "enforce");
  vi.stubEnv("CREEM_API_KEY", "creem_test_unit");
  allowModeration();
  let created = 0;
  vi.mocked(db.generatedImage.create).mockImplementation(async () => ({ id: `gen_${++created}` }));
  openaiCreate.mockResolvedValue({ predictionId: "oa_1", status: "succeeded", outputs: [{ url: PROVIDER_URL }] });
  fluxCreate.mockResolvedValue({ predictionId: "flux_1", status: "succeeded", outputs: [{ url: PROVIDER_URL }] });
  uploadBuffer.mockReset();
  uploadBuffer
    .mockResolvedValueOnce({ s3Key: "generated/lettered.png", publicUrl: LETTERED_URL })
    .mockResolvedValueOnce({ s3Key: "generated/clean.png", publicUrl: CLEAN_URL });
  fetchImageBuffer.mockImplementation(async () => productPng());
});

function posterInput(shotKey: string, copy?: Record<string, unknown>) {
  return {
    userId: "user_1",
    imageProjectId: "proj_1",
    productImageId: "img_1",
    detailTypes: [{ key: shotKey, prompt: "核心卖点", specText: "不要写进海报" }],
    targetLanguage: "zh",
    poster: {
      enabled: true,
      template: "B",
      market: "en",
      copy: copy ?? { series: "AMBER", title: TITLE, dek: "开盖可用", tags: [{ en: "玻璃瓶身", cn: "厚壁" }] },
    },
  };
}

describe("poster text is drawn on the detail image", () => {
  it("does nothing when the template is off", async () => {
    const res = await generateDetailPack({
      userId: "user_1",
      imageProjectId: "proj_1",
      productImageId: "img_1",
      detailTypes: [{ key: "lifestyle", prompt: "bathroom morning light" }],
    });
    const json = await res.json();
    expect(json.generated).toHaveLength(1);
    expect(json.posters).toBeUndefined();
    expect(json.generated[0].lettered).toBeUndefined();
    expect(openaiCreate).not.toHaveBeenCalled();
    expect(fluxCreate).toHaveBeenCalledTimes(1);
  });

  it("letters the detail image itself and does not store a second poster", async () => {
    const source = await productPng();
    const before = await sharp(source).metadata();
    const res = await generateDetailPack(posterInput("lifestyle"));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(fluxCreate).toHaveBeenCalledTimes(1);
    expect(openaiCreate).not.toHaveBeenCalled();
    const prompt = String(fluxCreate.mock.calls[0][0].prompt);
    expect(prompt).not.toContain(TITLE);
    expect(prompt).not.toContain("AMBER");
    expect(prompt).not.toContain("开盖可用");
    expect(prompt).not.toContain("玻璃瓶身");
    expect(prompt).not.toContain("厚壁");
    expect(prompt).not.toContain("不要写进海报");

    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].url).toBe(LETTERED_URL);
    expect(json.generated[0].lettered).toBe(true);
    expect(json.generated[0].unlettered).toBeUndefined();
    expect(json.posters).toBeUndefined();
    expect(json.posterFailed ?? []).toEqual([]);

    const letteredUpload = uploadBuffer.mock.calls[0][0] as Buffer;
    const cleanUpload = uploadBuffer.mock.calls[1][0] as Buffer;
    const letteredMeta = await sharp(letteredUpload).metadata();
    const cleanMeta = await sharp(cleanUpload).metadata();
    expect(letteredMeta.width).toBe(before.width);
    expect(letteredMeta.height).toBe(before.height);
    expect(cleanMeta.width).toBe(before.width);
    expect(cleanMeta.height).toBe(before.height);
    expect(letteredUpload.equals(cleanUpload)).toBe(false);
    expect(cleanUpload.equals(source)).toBe(true);

    const created = vi.mocked(db.generatedImage.create).mock.calls.map((call) => call[0].data);
    expect(created).toHaveLength(1);
    expect(created[0].status).toBe("SUCCEEDED");
    expect(created[0].generationMeta?.posterRole).toBeUndefined();
    expect(created.some((row) => row.generationMeta?.posterRole === "poster")).toBe(false);
    const bodies = vi.mocked(fetch).mock.calls.map((call) => JSON.stringify(call[1] ?? ""));
    expect(bodies.some((body) => body.includes(TITLE))).toBe(true);
  });

  it("keeps one unlettered detail image when the overlay glyphs are missing", async () => {
    uploadBuffer.mockReset();
    uploadBuffer.mockResolvedValue({ s3Key: "generated/clean.png", publicUrl: CLEAN_URL });
    const res = await generateDetailPack(posterInput("material", { title: "瓶\uE000" }));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].url).toBe(CLEAN_URL);
    expect(json.generated[0].unlettered).toBe(true);
    expect(json.generated[0].lettered).toBeUndefined();
    expect(json.posters).toBeUndefined();
    expect(json.posterFailed[0].reason).toBe("caption_glyphs_missing");
    expect(uploadBuffer).toHaveBeenCalledTimes(1);
    const created = vi.mocked(db.generatedImage.create).mock.calls.map((call) => call[0].data);
    expect(created).toHaveLength(1);
    expect(created[0].status).toBe("SUCCEEDED");
    expect(created.some((row) => row.status === "FAILED")).toBe(false);
    expect(created.some((row) => row.generationMeta?.posterRole === "poster")).toBe(false);
  });

  it("letters lifestyle, atmosphere, and in-use frames, and still skips brand shots", async () => {
    for (const key of ["lifestyle", "scene_atmosphere", "in_use"]) {
      uploadBuffer.mockReset();
      uploadBuffer
        .mockResolvedValueOnce({ s3Key: "generated/lettered.png", publicUrl: LETTERED_URL })
        .mockResolvedValueOnce({ s3Key: "generated/clean.png", publicUrl: CLEAN_URL });
      const res = await generateDetailPack(posterInput(key));
      const json = await res.json();
      expect(json.generated, key).toHaveLength(1);
      expect(json.generated[0].lettered, key).toBe(true);
      expect(json.posters, key).toBeUndefined();
      expect(json.posterFailed, key).toEqual([]);
      expect(String(fluxCreate.mock.calls.at(-1)?.[0].prompt)).not.toContain(TITLE);
    }

    uploadBuffer.mockReset();
    uploadBuffer.mockResolvedValue({ s3Key: "generated/clean.png", publicUrl: CLEAN_URL });
    const brand = await generateDetailPack(posterInput("brand_story"));
    const brandJson = await brand.json();
    expect(brandJson.generated).toHaveLength(1);
    expect(brandJson.generated[0].lettered).toBeUndefined();
    expect(brandJson.posters).toBeUndefined();
    expect(brandJson.posterFailed).toEqual([]);

    uploadBuffer.mockReset();
    uploadBuffer.mockResolvedValue({ s3Key: "generated/clean.png", publicUrl: CLEAN_URL });
    const empty = await generateDetailPack({
      ...posterInput("selling_points", { title: "  ", series: "" }),
      detailTypes: [{ key: "selling_points", prompt: "", specText: "" }],
    });
    const emptyJson = await empty.json();
    expect(emptyJson.generated).toHaveLength(1);
    expect(emptyJson.generated[0].lettered).toBeUndefined();
    expect(emptyJson.posterFailed?.[0]?.reason).toBe("selling_point_copy_unqualified");
    expect(emptyJson.posters).toBeUndefined();
    expect(openaiCreate).not.toHaveBeenCalled();
    expect(String(fluxCreate.mock.calls.at(-1)?.[0].prompt)).not.toContain(TITLE);
  }, 30_000);

  it("writes selling-point text in the target language when the title and series are empty", async () => {
    const japanese = {
      series: "",
      title1: "幅広の甲",
      title2: "そのまま履ける",
      dek: "織りの中敷き",
      points: [
        { main: "幅広", sub: "縦の織り" },
        { main: "中敷き", sub: "細かい織り" },
        { main: "縁取り", sub: "底を囲む" },
      ],
    };
    const writer = vi.fn(async () => japanese);
    const res = await generateDetailPack({
      ...posterInput("lifestyle", { title: " ", series: "", dek: "", tags: [] }),
      targetLanguage: "ja",
      poster: {
        enabled: true,
        template: "B",
        market: "zh",
        copy: { title: " ", series: "", dek: "", tags: [] },
      },
      sellingPointWriter: writer,
    });
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(writer).toHaveBeenCalledTimes(1);
    expect(writer.mock.calls[0][0].language).toBe("ja");
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBe(true);
    expect(json.posters).toBeUndefined();
    expect(json.posterFailed ?? []).toEqual([]);
    const created = vi.mocked(db.generatedImage.create).mock.calls.map((call) => call[0].data);
    expect(created).toHaveLength(1);
    expect(created[0].generationMeta?.market).toBe("ja");
    expect(created[0].generationMeta?.generatedCopy).toBe(true);
    expect(created[0].generationMeta?.copy?.title).toBe("幅広の甲\nそのまま履ける");
    expect(created[0].generationMeta?.copy?.series ?? "").toBe("");
    expect(created.some((row) => row.generationMeta?.posterRole === "poster")).toBe(false);
  });

  it("does not draw generated copy that is not the target language", async () => {
    const writer = vi.fn(async () => GENERATED_LAYERS);
    const res = await generateDetailPack({
      ...posterInput("lifestyle", { title: " ", series: "", dek: "", tags: [] }),
      targetLanguage: "en",
      poster: {
        enabled: true,
        template: "B",
        market: "zh",
        copy: { title: " ", series: "", dek: "", tags: [] },
      },
      sellingPointWriter: writer,
    });
    const json = await res.json();
    expect(writer).toHaveBeenCalledTimes(2);
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBeUndefined();
    expect(json.generated[0].unlettered).toBe(true);
    expect(json.posterFailed?.[0]?.reason).toBe("selling_point_copy_unqualified");
    const created = vi.mocked(db.generatedImage.create).mock.calls[0][0].data;
    expect(created.generationMeta?.copy).toBeUndefined();
  });

  it("does not draw or translate user copy that is not the target language", async () => {
    const writer = vi.fn(async () => GENERATED_LAYERS);
    const copy = { title: "金色细圈耳饰\n光面弧线清楚", dek: "贴耳佩戴，轮廓干净", tags: [{ en: "金色圈面", cn: "光面反光" }] };
    const res = await generateDetailPack({
      ...posterInput("scene_atmosphere", copy),
      targetLanguage: "en",
      poster: { enabled: true, template: "B", market: "zh", copy },
      sellingPointWriter: writer,
    });
    const json = await res.json();
    expect(writer).not.toHaveBeenCalled();
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBeUndefined();
    expect(json.generated[0].unlettered).toBe(true);
    const created = vi.mocked(db.generatedImage.create).mock.calls[0][0].data;
    expect(created.generationMeta?.copy).toBeUndefined();
    expect(JSON.stringify(created.generationMeta ?? {})).not.toContain("金色细圈耳饰");
    expect(JSON.stringify(created.generationMeta ?? {})).not.toContain("Gold");
  });

  it("uses the merchant copy when the title is filled, and the font follows the target language", async () => {
    const writer = vi.fn(async () => GENERATED_LAYERS);
    const copy = { series: "AMBER", title: "Frosted bottle", dek: "Ready to use", tags: [{ en: "GLASS", cn: "clear" }] };
    const res = await generateDetailPack({
      ...posterInput("scene_atmosphere", copy),
      targetLanguage: "en",
      poster: { enabled: true, template: "B", market: "zh", copy },
      sellingPointWriter: writer,
    });
    const json = await res.json();
    expect(writer).not.toHaveBeenCalled();
    expect(json.generated).toHaveLength(1);
    expect(json.generated[0].lettered).toBe(true);
    const created = vi.mocked(db.generatedImage.create).mock.calls[0][0].data;
    expect(created.generationMeta?.market).toBe("en");
    expect(created.generationMeta?.copy?.title).toBe("Frosted bottle");
    expect(json.posters).toBeUndefined();
  });
});
