import { describe, expect, it } from "vitest";
import {
  DEFAULT_OUTPUT_EDGE,
  fitOutputSize,
  parseOutputEdge,
  resolveOutputSize,
  SELLING_POINTS_FRAME,
} from "@/lib/generate/output-size";

describe("output size", () => {
  it("defaults to 1024 and accepts only 2048 as the other tier", () => {
    expect(DEFAULT_OUTPUT_EDGE).toBe(1024);
    expect(parseOutputEdge(undefined)).toBe(1024);
    expect(parseOutputEdge("1024")).toBe(1024);
    expect(parseOutputEdge("1k")).toBe(1024);
    expect(parseOutputEdge("2048")).toBe(2048);
    expect(parseOutputEdge(2048)).toBe(2048);
    expect(parseOutputEdge("2k")).toBe(2048);
    expect(parseOutputEdge("4k")).toBe(1024);
    expect(parseOutputEdge("4K")).toBe(1024);
    expect(parseOutputEdge(4096)).toBe(1024);
    expect(parseOutputEdge("4096")).toBe(1024);
  });

  it("keeps square frames on the selected edge", () => {
    expect(fitOutputSize(1024, 1024, 1024)).toEqual({ width: 1024, height: 1024 });
    expect(fitOutputSize(2048, 1024, 1024)).toEqual({ width: 2048, height: 2048 });
    expect(resolveOutputSize("2048", "detail")).toMatchObject({ width: 2048, height: 2048, edge: 2048 });
    expect(resolveOutputSize("4k", "lifestyle")).toMatchObject({ width: 1024, height: 1024, edge: 1024 });
  });

  it("scales a vertical selling-points frame so the long edge is the selected tier", () => {
    expect(SELLING_POINTS_FRAME).toEqual({ width: 1024, height: 2886 });
    const small = resolveOutputSize("1024", "selling_points");
    const large = resolveOutputSize("2k", "selling_points");

    expect(Math.max(small.width, small.height)).toBe(1024);
    expect(Math.max(small.width, small.height)).not.toBe(2886);
    expect(small.width).toBeLessThanOrEqual(1024);
    expect(small.height).toBeLessThanOrEqual(1024);
    expect(small.height).toBeGreaterThan(small.width);

    expect(Math.max(large.width, large.height)).toBe(2048);
    expect(large.width).toBeLessThanOrEqual(2048);
    expect(large.height).toBeLessThanOrEqual(2048);
    expect(large.height).not.toBe(2886);

    const sourceRatio = SELLING_POINTS_FRAME.width / SELLING_POINTS_FRAME.height;
    expect(small.width / small.height).toBeCloseTo(sourceRatio, 2);
    expect(large.width / large.height).toBeCloseTo(sourceRatio, 2);
  });
});
