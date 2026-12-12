import { describe, expect, it } from "vitest";
import {
  readSellingPointLayout,
  sellingPointLayoutMissingReason,
  sellingPointPosterJob,
} from "@/lib/generate/selling-point-layout";

const complete = {
  enabled: false,
  copy: {
    series: "HOME",
    title: "柔软鞋面 室内好走",
    dek: "轻便不累脚",
    tags: [
      { en: "SOFT", cn: "柔软" },
      { en: "WARM", cn: "保暖" },
      { en: "LIGHT", cn: "轻便" },
    ],
  },
};

describe("selling-point layout", () => {
  it("does not invent the accepted layout from one spec string", () => {
    const layout = readSellingPointLayout(undefined);
    expect(layout.missing).toEqual([
      "series",
      "two-line title",
      "line under the title",
      "three selling points",
    ]);
    expect(sellingPointPosterJob({ copy: { title: "温和保湿" } })).toBeNull();
    const reason = sellingPointLayoutMissingReason(layout.missing);
    expect(reason).toContain("selling_point_layout_missing");
    expect(reason).toContain("series");
    expect(reason).toContain("two-line title");
    expect(reason).toContain("line under the title");
    expect(reason).toContain("three selling points");
    expect(reason).toContain("A single line under the product is not drawn");
  });

  it("builds the poster job from a full layout without the poster switch", () => {
    const job = sellingPointPosterJob(complete);
    expect(job?.shotKey).toBe("selling_points");
    expect(job?.copy.series).toBe("HOME");
    expect(job?.copy.tags).toHaveLength(3);
    const partial = readSellingPointLayout({
      copy: { series: "HOME", title: "柔软鞋面", dek: "", tags: [{ en: "SOFT", cn: "" }] },
    });
    expect(partial.missing).toEqual(["line under the title", "three selling points"]);
    expect(sellingPointLayoutMissingReason(partial.missing)).not.toContain("series,");
  });
});
