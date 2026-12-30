import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const { uploadBuffer, readObjectBuffer, getProvider } = vi.hoisted(() => ({
  uploadBuffer: vi.fn(),
  readObjectBuffer: vi.fn(),
  getProvider: vi.fn(() => {
    throw new Error("model_should_not_run");
  }),
}));

vi.mock("@/lib/ai/registry", () => ({ getProvider }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "user_1" } })) }));
vi.mock("@/lib/s3", () => ({
  hasS3Config: () => true,
  readObjectBuffer,
  uploadBuffer,
}));
vi.mock("@/lib/db", () => ({
  db: {
    generatedImage: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(async () => ({ id: "poster_en" })),
      update: vi.fn(async () => ({})),
    },
  },
}));

import { POST } from "@/app/api/generated-images/[id]/poster/route";
import { db } from "@/lib/db";

async function sourcePng(): Promise<Buffer> {
  return sharp({
    create: { width: 240, height: 240, channels: 3, background: { r: 255, g: 255, b: 255 } },
  }).png().toBuffer();
}

beforeEach(() => {
  vi.clearAllMocks();
  readObjectBuffer.mockImplementation(async () => ({ buffer: await sourcePng(), contentType: "image/png" }));
  uploadBuffer.mockResolvedValue({ s3Key: "generated/poster-en.png", publicUrl: "https://cdn.example/poster-en.png" });
  vi.mocked(db.generatedImage.findUnique).mockResolvedValue({
    id: "gen_original",
    imageProjectId: "proj_1",
    productImageId: "img_1",
    s3Key: "generated/original.png",
    url: "https://cdn.example/original.png",
    promptUsed: "unlettered",
    aiProvider: "openai",
    generationMeta: { sourceType: "detail", detailKey: "lifestyle", unlettered: true, cleanKey: "" },
    project: { userId: "user_1", title: "Amber bottle" },
  } as never);
  vi.mocked(db.generatedImage.findMany).mockResolvedValue([] as never);
});

describe("poster re-overlay", () => {
  it("redraws text on the same detail image and does not create a poster", async () => {
    const first = await POST(new Request("http://localhost/api/generated-images/gen_original/poster", {
      method: "POST",
      body: JSON.stringify({
        template: "B",
        targetLanguage: "zh",
        market: "en",
        copy: { title: "中文标题", series: "AMBER" },
      }),
    }), { params: Promise.resolve({ id: "gen_original" }) });
    expect(first.status).toBe(200);
    const firstJson = await first.json();
    expect(firstJson.image.id).toBe("gen_original");
    expect(firstJson.image.lettered).toBe(true);
    expect(firstJson.image.market).toBe("zh");
    expect(firstJson.poster).toBeUndefined();
    expect(getProvider).not.toHaveBeenCalled();

    const second = await POST(new Request("http://localhost/api/generated-images/gen_original/poster", {
      method: "POST",
      body: JSON.stringify({
        template: "B",
        targetLanguage: "en",
        market: "zh",
        copy: { title: "English title", series: "AMBER" },
      }),
    }), { params: Promise.resolve({ id: "gen_original" }) });
    const secondJson = await second.json();
    expect(second.status).toBe(200);
    expect(secondJson.image.id).toBe("gen_original");
    expect(secondJson.image.market).toBe("en");
    expect(getProvider).not.toHaveBeenCalled();
    expect(db.generatedImage.create).not.toHaveBeenCalled();

    const updates = vi.mocked(db.generatedImage.update).mock.calls.map((call) => call[0]);
    expect(updates.every((call) => call.where.id === "gen_original")).toBe(true);
    expect(updates.some((call) => call.data.generationMeta?.market === "en" && call.data.generationMeta?.copy?.title === "English title")).toBe(true);
    expect(updates.some((call) => call.data.generationMeta?.posterRole === "poster")).toBe(false);
  });

  it("redraws 核心卖点 on the same image with the four-layer plate", async () => {
    vi.mocked(db.generatedImage.findUnique).mockResolvedValue({
      id: "gen_original",
      imageProjectId: "proj_1",
      productImageId: "img_1",
      s3Key: "generated/original.png",
      url: "https://cdn.example/original.png",
      promptUsed: "unlettered",
      aiProvider: "openai",
      generationMeta: { sourceType: "detail", detailKey: "selling_points", unlettered: true },
      project: { userId: "user_1", title: "拖鞋" },
    } as never);
    const res = await POST(new Request("http://localhost/api/generated-images/gen_original/poster", {
      method: "POST",
      body: JSON.stringify({
        template: "B",
        targetLanguage: "zh",
        copy: {
          series: "HOME",
          title: "柔软鞋面，室内好走",
          dek: "轻便不累脚",
          tags: [
            { en: "柔软鞋面", cn: "贴脚" },
            { en: "保暖内里", cn: "室内" },
            { en: "轻便鞋底", cn: "好走" },
          ],
        },
      }),
    }), { params: Promise.resolve({ id: "gen_original" }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.image.id).toBe("gen_original");
    expect(json.poster).toBeUndefined();
    expect(db.generatedImage.create).not.toHaveBeenCalled();
    const update = vi.mocked(db.generatedImage.update).mock.calls.at(-1)?.[0];
    expect(update?.where.id).toBe("gen_original");
    expect(update?.data.generationMeta?.posterRole).toBeUndefined();
    expect(String(update?.data.generationMeta?.copy?.title ?? "")).toContain("柔软鞋面");
    expect(String(update?.data.generationMeta?.copy?.title ?? "")).toContain("室内好走");
    expect(update?.data.generationMeta?.copy?.series ?? "").toBe("");
    expect(getProvider).not.toHaveBeenCalled();
  });

  it("does not draw or translate user copy that is not the target language", async () => {
    const res = await POST(new Request("http://localhost/api/generated-images/gen_original/poster", {
      method: "POST",
      body: JSON.stringify({
        template: "B",
        targetLanguage: "en",
        copy: {
          title: "金色细圈耳饰\n光面弧线清楚",
          dek: "贴耳佩戴，轮廓干净",
          tags: [{ en: "金色圈面", cn: "光面反光" }],
        },
      }),
    }), { params: Promise.resolve({ id: "gen_original" }) });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: "poster_copy_language_mismatch" });
    expect(uploadBuffer).not.toHaveBeenCalled();
    expect(db.generatedImage.update).not.toHaveBeenCalled();
    expect(db.generatedImage.create).not.toHaveBeenCalled();
    expect(getProvider).not.toHaveBeenCalled();
  });

  it("fails closed on a missing glyph and leaves the original untouched", async () => {
    const res = await POST(new Request("http://localhost/api/generated-images/gen_original/poster", {
      method: "POST",
      body: JSON.stringify({ targetLanguage: "en", template: "B", copy: { title: "Bottle \uE000" } }),
    }), { params: Promise.resolve({ id: "gen_original" }) });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: "caption_glyphs_missing" });
    expect(uploadBuffer).not.toHaveBeenCalled();
    expect(db.generatedImage.update).not.toHaveBeenCalled();
    expect(db.generatedImage.create).not.toHaveBeenCalled();
    expect(getProvider).not.toHaveBeenCalled();
  });
});
