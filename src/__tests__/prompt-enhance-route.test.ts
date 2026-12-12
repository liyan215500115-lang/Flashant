import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STYLE_PROMPTS } from "@/lib/ai/style-prompts";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);

const { auth, findFirst, readObjectBuffer, getSignedGetUrl, hasS3, create, ctor } = vi.hoisted(() => ({
  auth: vi.fn(),
  findFirst: vi.fn(),
  readObjectBuffer: vi.fn(),
  getSignedGetUrl: vi.fn(),
  hasS3: { value: false },
  create: vi.fn(),
  ctor: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/db", () => ({ db: { productImage: { findFirst } } }));
vi.mock("@/lib/s3", () => ({
  readObjectBuffer,
  getSignedGetUrl,
  hasS3Config: () => hasS3.value,
}));
vi.mock("@/lib/ai/socks-fetch", () => ({ createSocksFetch: () => globalThis.fetch }));
vi.mock("openai", () => ({
  default: class OpenAI {
    chat = { completions: { create } };
    constructor(opts: unknown) {
      ctor(opts);
    }
  },
}));

import { ENHANCE_MODEL, POST, STYLE_GUIDANCE, enhanceTemplateFallback } from "@/app/api/prompts/enhance/route";

const PRIVATE_URL = "https://private.example/products/sku.png?X-Amz-Signature=secret";

function post(body: Record<string, unknown>) {
  return POST(new Request("http://localhost/api/prompts/enhance", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));
}

function modelText(product: string) {
  return `Photoreal packshot of this exact ${product}, same shape and color as the reference, placed in the requested setting with soft light.`;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DEEPSEEK_API_KEY", "");
  hasS3.value = false;
  auth.mockResolvedValue({ user: { id: "user_1" } });
  findFirst.mockResolvedValue({
    s3Key: "products/sku.png",
    originalUrl: PRIVATE_URL,
    mimeType: "image/png",
  });
  readObjectBuffer.mockResolvedValue({ buffer: png, contentType: "image/png" });
  getSignedGetUrl.mockResolvedValue("https://signed.example/products/sku.png?X-Amz-Signature=abc");
  create.mockImplementation(async (body: { messages?: Array<{ content?: unknown }> }) => {
    const text = JSON.stringify(body.messages ?? []);
    const name = text.includes("ceramic mug") ? "ceramic mug" : "product";
    return { choices: [{ message: { content: modelText(name) } }] };
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("prompt enhance route", () => {
  it("keeps an angles direction that is not the scene interior", () => {
    expect(ENHANCE_MODEL).toBe("deepseek-flash");
    expect(Object.keys(STYLE_GUIDANCE)).toEqual([
      "white", "scene", "in_use", "angles", "marble", "natural",
      "cosy", "dark_moody", "cyberpunk", "canvas", "kawaii", "infographic",
    ]);
    expect(STYLE_GUIDANCE.angles.en).toContain("no multi-view grid");
    expect(STYLE_GUIDANCE.angles.zh).toContain("不拼正面侧面俯视宫格");
    expect(STYLE_GUIDANCE.angles.en).not.toBe(STYLE_GUIDANCE.scene.en);
    expect(STYLE_GUIDANCE.infographic.en.toLowerCase()).toContain("never bake text");
  });

  it("rejects a signed-out request", async () => {
    auth.mockResolvedValue(null);
    const res = await post({ imageUrl: PRIVATE_URL, styleName: "angles" });
    expect(res.status).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });

  it("sends deepseek-flash a base64 image and the angles direction", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "unit-test-key");
    const res = await post({
      imageUrl: PRIVATE_URL,
      productImageId: "img_1",
      productName: "ceramic mug",
      styleName: "angles",
      detailType: "multi_angle",
      targetLanguage: "en",
    });
    const raw = await res.text();
    expect(raw.includes("unit-test-key")).toBe(false);
    expect(raw.includes(PRIVATE_URL)).toBe(false);
    const json = JSON.parse(raw) as { enhanced: string; source: string };
    expect(res.status).toBe(200);
    expect(json.source).toBe("model");
    expect(json.enhanced).toContain("ceramic mug");
    expect(create).toHaveBeenCalledTimes(1);
    const request = create.mock.calls[0][0] as {
      model: string;
      thinking?: { type: string };
      messages: Array<{ content: string | Array<{ type: string; image_url?: { url: string }; text?: string }> }>;
    };
    expect(request.model).toBe("deepseek-flash");
    expect(request.model).not.toBe("deepseek-v4-pro");
    expect(request.model).not.toBe("deepseek-chat");
    expect(request.thinking).toEqual({ type: "disabled" });
    const system = request.messages[0].content as string;
    const parts = request.messages[1].content as Array<{ type: string; image_url?: { url: string }; text?: string }>;
    const image = parts.find((part) => part.type === "image_url")?.image_url?.url ?? "";
    const user = parts.find((part) => part.type === "text")?.text ?? "";
    expect(image.startsWith("data:image/png;base64,")).toBe(true);
    expect(image).not.toContain("private.example");
    expect(Buffer.from(image.slice(image.indexOf(",") + 1), "base64").equals(png)).toBe(true);
    expect(system).toContain("Single-frame alternate angle");
    expect(system).toContain("no collage/grid");
    expect(system).not.toContain(STYLE_GUIDANCE.scene.en);
    expect(system).not.toContain(STYLE_GUIDANCE.cyberpunk.en);
    expect(user).toContain("Single-frame alternate angle");
    expect(user).toContain("no collage/grid");
    expect(user).toContain("then place it in the selected style");
    expect(user).toContain(STYLE_GUIDANCE.angles.en);
    expect(user).not.toContain(STYLE_GUIDANCE.scene.en);
    expect(readObjectBuffer).toHaveBeenCalledWith("products/sku.png");
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "img_1", project: { userId: "user_1" } },
    }));
  });

  it("uses the Chinese angles direction and does not crawl the private URL", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "unit-test-key");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const res = await post({
      imageUrl: PRIVATE_URL,
      productImageId: "img_1",
      styleName: "angles",
      targetLanguage: "zh",
    });
    expect((await res.json()).source).toBe("model");
    const request = create.mock.calls[0][0] as { messages: Array<{ content: string }> };
    expect(request.messages[0].content).toContain(STYLE_GUIDANCE.angles.zh);
    expect(request.messages[0].content).not.toContain(STYLE_GUIDANCE.scene.zh);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(JSON.stringify(request)).not.toContain(PRIVATE_URL);
  });

  it("tells infographic prompts to leave overlay space and not draw lettering", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "unit-test-key");
    await post({
      imageUrl: PRIVATE_URL,
      productImageId: "img_1",
      styleName: "infographic",
      detailType: "infographic",
      targetLanguage: "en",
    });
    const request = create.mock.calls[0][0] as {
      messages: Array<{ content: string | Array<{ text?: string }> }>;
    };
    const user = (request.messages[1].content as Array<{ text?: string }>).map((part) => part.text ?? "").join("\n");
    expect(request.messages[0].content).toContain(STYLE_GUIDANCE.infographic.en);
    expect(user).toContain("Do not draw marketing words");
    expect(user).not.toContain("Amazon A+");
  });

  it("downloads a signed URL itself when the object read fails", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "unit-test-key");
    hasS3.value = true;
    readObjectBuffer.mockRejectedValue(new Error("read failed"));
    const fetchSpy = vi.fn(async () => new Response(png, {
      status: 200,
      headers: { "content-type": "image/png" },
    }));
    vi.stubGlobal("fetch", fetchSpy);
    const res = await post({
      imageUrl: PRIVATE_URL,
      productImageId: "img_1",
      styleName: "white",
      targetLanguage: "en",
    });
    expect((await res.json()).source).toBe("model");
    expect(getSignedGetUrl).toHaveBeenCalledWith("products/sku.png", 120);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://signed.example/products/sku.png?X-Amz-Signature=abc",
      expect.any(Object),
    );
    const request = create.mock.calls[0][0] as {
      messages: Array<{ content: Array<{ image_url?: { url: string } }> }>;
    };
    const image = request.messages[1].content.find((part) => part.image_url)?.image_url?.url ?? "";
    expect(image.startsWith("data:image/png;base64,")).toBe(true);
    expect(image).not.toContain("signed.example");
    expect(image).not.toContain(PRIVATE_URL);
  });

  it("falls back to the short template when the key, the read, or the model fails", async () => {
    const natural = STYLE_PROMPTS.find((style) => style.key === "natural")!;
    const missingKey = await post({
      imageUrl: PRIVATE_URL,
      productImageId: "img_1",
      styleName: "natural",
      targetLanguage: "zh",
    });
    expect(missingKey.status).toBe(200);
    expect(await missingKey.json()).toEqual({
      enhanced: natural.promptFluxZh,
      source: "template",
    });
    expect(create).not.toHaveBeenCalled();

    vi.stubEnv("DEEPSEEK_API_KEY", "unit-test-key");
    readObjectBuffer.mockRejectedValue(new Error("missing"));
    const unread = await post({
      imageUrl: PRIVATE_URL,
      productImageId: "img_1",
      styleName: "natural",
      targetLanguage: "en",
    });
    const unreadJson = await unread.json();
    expect(unreadJson).toEqual({ enhanced: natural.promptFlux, source: "template" });
    expect(unreadJson.enhanced).not.toContain("Kinfolk");
    expect(unreadJson.enhanced).not.toContain("8K, photorealistic, professional product photography");
    expect(create).not.toHaveBeenCalled();

    readObjectBuffer.mockResolvedValue({ buffer: png, contentType: "image/png" });
    create.mockRejectedValue(new Error("upstream unit-test-key"));
    const failed = await post({
      imageUrl: PRIVATE_URL,
      productImageId: "img_1",
      styleName: "angles",
      targetLanguage: "en",
    });
    const failedRaw = await failed.text();
    expect(failedRaw.includes("unit-test-key")).toBe(false);
    expect(JSON.parse(failedRaw)).toEqual({
      enhanced: enhanceTemplateFallback("angles", "en"),
      source: "template",
    });
  });

  it("does not read another tenant's object or send that URL to the model", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "unit-test-key");
    findFirst.mockResolvedValue(null);
    const res = await post({
      imageUrl: "https://private.example/not-ours.jpg",
      styleName: "scene",
      targetLanguage: "en",
    });
    const json = await res.json();
    expect(json.source).toBe("template");
    expect(json.enhanced).toBe(enhanceTemplateFallback("scene", "en"));
    expect(json.enhanced).not.toContain("Kinfolk");
    expect(json.enhanced).not.toContain("8K, photorealistic, professional product photography");
    expect(readObjectBuffer).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
});
