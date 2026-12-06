import { describe, expect, it, vi } from "vitest";
import { createT, getMessages } from "@/lib/messages";
import { LOCALE_OPTIONS } from "@/lib/locales";
import {
  presentStudioSettlement,
  recoverStudioGeneration,
  settleStudioGeneration,
  studioFailureCopy,
  type StudioProjectSnapshot,
} from "@/lib/studio-generate-client";

const startedAt = Date.parse("2026-12-05T15:53:37.000Z");

function tFor(locale: string) {
  return createT(getMessages(locale));
}

function succeededProject(): StudioProjectSnapshot {
  const createdAt = new Date(startedAt + 30_000).toISOString();
  return {
    status: "GENERATED",
    errorMessage: "No output from provider",
    tasks: [{
      id: "task_vega",
      status: "SUCCEEDED",
      errorMessage: "No output from provider",
      resultUrl: "https://cdn.example/slipper.png",
      createdAt,
    }],
    generatedImages: [{
      id: "gen_slipper",
      status: "SUCCEEDED",
      url: "https://cdn.example/slipper.png",
      promptUsed: "棉拖鞋",
      errorMessage: "No output from provider",
      createdAt,
    }],
  };
}

describe("studio failure copy follows creditsRefunded", () => {
  it("uses one Chinese sentence for the banner and the toast, and never both polarities", () => {
    const t = tFor("zh");
    const response = {
      error: "generation_failed",
      message: "No output from provider Generation credits were refunded.",
      creditsRefunded: true,
    };
    const refunded = presentStudioSettlement({
      settled: { outcome: "failed", reason: "No output from provider" },
      response,
      t,
      locale: "zh",
    });
    expect(refunded.banner).toBe(refunded.toast);
    expect(refunded.banner).toBe("模型没有返回图片。已退还积分。");
    expect(refunded.banner).not.toContain("未退还积分");
    expect(refunded.banner.includes("已退款") && refunded.banner.includes("未退款")).toBe(false);

    const kept = presentStudioSettlement({
      settled: { outcome: "failed", reason: "No output from provider" },
      response: { ...response, creditsRefunded: false },
      t,
      locale: "zh",
    });
    expect(kept.banner).toBe(kept.toast);
    expect(kept.banner).toBe("模型没有返回图片。未退还积分。");
    expect(kept.banner).not.toContain("已退还积分");
    expect(kept.banner.includes("已退款") && kept.banner.includes("未退款")).toBe(false);
  });

  it("calls an exhausted wait a timeout and still says the credits were refunded", () => {
    const zh = presentStudioSettlement({
      settled: { outcome: "failed", reason: "prediction_timeout" },
      response: { error: "generation_failed", message: "prediction_timeout", creditsRefunded: true },
      t: tFor("zh"),
      locale: "zh",
    });
    expect(zh.banner).toBe("生成超时，请重试 已退还积分。");
    expect(zh.banner).not.toContain("模型没有返回图片");

    const en = presentStudioSettlement({
      settled: { outcome: "failed", reason: "prediction_timeout" },
      response: { error: "generation_failed", message: "prediction_timeout", creditsRefunded: true },
      t: tFor("en"),
      locale: "en",
    });
    expect(en.banner).toBe("Generation timed out. Please try again. Credits were refunded.");
    expect(en.banner).not.toContain("did not return an image");
  });

  it("chooses the refund sentence from the flag in every locale", () => {
    const glued = "No output from provider Generation credits were refunded.";
    for (const { code } of LOCALE_OPTIONS) {
      const t = tFor(code);
      const refunded = studioFailureCopy({ reason: glued, creditsRefunded: true, t, locale: code });
      const kept = studioFailureCopy({ reason: glued, creditsRefunded: false, t, locale: code });
      expect(refunded, code).toContain(t("error.creditsRefunded"));
      expect(refunded, code).not.toContain(t("error.creditsNotRefunded"));
      expect(kept, code).toContain(t("error.creditsNotRefunded"));
      expect(kept, code).not.toContain(t("error.creditsRefunded"));
      expect(refunded, code).not.toContain("Generation credits were refunded");
      expect(kept, code).not.toContain("Generation credits were refunded");
      expect(refunded, code).not.toBe(kept);
    }
  });
});

describe("a timed-out generate request reconciles to the saved image", () => {
  it("shows the succeeded image and does not ask the user to generate again", async () => {
    const resubmit = vi.fn(async () => {
      throw new Error("second charge");
    });
    let reads = 0;
    const settled = await recoverStudioGeneration({
      startedAt,
      untilDeadline: true,
      intervalMs: 1,
      timeoutMs: 5_000,
      sleep: async () => {},
      now: () => startedAt,
      resubmit,
      fetchProject: async () => {
        reads += 1;
        if (reads === 1) throw new TypeError("Failed to fetch");
        return succeededProject();
      },
    });

    expect(resubmit).not.toHaveBeenCalled();
    expect(settled.outcome).toBe("success");
    if (settled.outcome !== "success") return;
    expect(settled.image).toMatchObject({ id: "gen_slipper", url: "https://cdn.example/slipper.png" });

    const presented = presentStudioSettlement({
      settled,
      response: {
        error: "generation_failed",
        message: "No output from provider Generation credits were refunded.",
        creditsRefunded: true,
      },
      t: tFor("zh"),
      locale: "zh",
    });
    expect(presented.banner).toBe("");
    expect(presented.toast).toBe("图片已成功生成");
    expect(presented.banner).toBe("");
    expect(`${presented.banner} ${presented.toast}`).not.toMatch(/请重试|再次点击生成|try again|generate again/i);
    expect(presented.toast).not.toContain("已退款");
    expect(presented.toast).not.toContain("未退款");
  });

  it("does not treat an older failure as this click when the new image already succeeded", () => {
    const settled = settleStudioGeneration(succeededProject(), startedAt);
    expect(settled.outcome).toBe("success");
  });

  it("does not claim a previous image when this click has not succeeded", () => {
    const older = new Date(startedAt - 10 * 60_000).toISOString();
    const settled = settleStudioGeneration({
      status: "FAILED",
      errorMessage: "No output from provider",
      tasks: [{ id: "old", status: "FAILED", errorMessage: "No output from provider", createdAt: older }],
      generatedImages: [{
        id: "old_image",
        status: "SUCCEEDED",
        url: "https://cdn.example/old.png",
        createdAt: older,
      }],
    }, startedAt);
    expect(settled.outcome).not.toBe("success");
  });
});
