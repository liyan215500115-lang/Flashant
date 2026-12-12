import { beforeEach, describe, expect, it, vi } from "vitest";

const { create, ctor } = vi.hoisted(() => ({
  create: vi.fn(),
  ctor: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/s3", () => ({
  readObjectBuffer: vi.fn(),
  getSignedGetUrl: vi.fn(),
  hasS3Config: () => false,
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

import { ENHANCE_MODEL } from "@/lib/ai/enhance-model";
import { describeSellingPointFromImage } from "@/lib/generate/selling-point-vision";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DEEPSEEK_API_KEY", "");
});

describe("selling point vision", () => {
  it("does not call the model when no key is configured", async () => {
    const text = await describeSellingPointFromImage({
      image: png,
      script: "zh",
      productTitle: "棉拖鞋",
    });
    expect(text).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it("asks the existing vision model for a visible selling point and drops a name or a color", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "unit-test-key");
    create.mockResolvedValueOnce({ choices: [{ message: { content: "软棉鞋面，室内好走" } }] });
    const accepted = await describeSellingPointFromImage({
      image: png,
      script: "zh",
      productTitle: "棉拖鞋",
    });
    expect(accepted).toBe("软棉鞋面，室内好走");
    expect(create).toHaveBeenCalledTimes(1);
    const request = create.mock.calls[0][0] as {
      model: string;
      messages: Array<{ content: string | Array<{ type: string; text?: string; image_url?: { url: string } }> }>;
    };
    expect(request.model).toBe(ENHANCE_MODEL);
    const parts = request.messages[1].content as Array<{ type: string; text?: string; image_url?: { url: string } }>;
    const image = parts.find((part) => part.type === "image_url")?.image_url?.url ?? "";
    const instruction = parts.find((part) => part.type === "text")?.text ?? "";
    expect(image.startsWith("data:image/png;base64,")).toBe(true);
    expect(instruction).toContain("材质、结构或用法");
    expect(instruction).toContain("不要只回答商品名「棉拖鞋」");
    expect(instruction).toContain("浅色外观");
    expect(instruction).toContain("红色外观");
    expect(instruction).toContain("不要编造参数、认证、功效或任何数字");
    expect(instruction).toContain("Product in clean style");

    create.mockResolvedValueOnce({ choices: [{ message: { content: "棉拖鞋" } }] });
    expect(await describeSellingPointFromImage({
      image: png,
      script: "zh",
      productTitle: "棉拖鞋",
    })).toBeNull();

    create.mockResolvedValueOnce({ choices: [{ message: { content: "浅色外观" } }] });
    expect(await describeSellingPointFromImage({
      image: png,
      script: "zh",
      productTitle: "蓝牙耳机",
    })).toBeNull();

    create.mockResolvedValueOnce({ choices: [{ message: { content: "Red look" } }] });
    expect(await describeSellingPointFromImage({
      image: png,
      script: "en",
      productTitle: "slipper",
    })).toBeNull();
  });
});
