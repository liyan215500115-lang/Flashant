import { describe, expect, it } from "vitest";
import {
  DEFAULT_OUTPUT_EDGE,
  OUTPUT_SIZE_OPTIONS,
  parseOutputEdge,
  resolveOutputSize,
} from "@/lib/generate/output-size";

function reducedRatio(width: number, height: number): string {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const divisor = gcd(width, height);
  return `${width / divisor}:${height / divisor}`;
}

describe("output size", () => {
  it("defaults to 1024 and accepts only 2048 as the other square tier", () => {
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
    expect(resolveOutputSize("1024")).toEqual({ width: 1024, height: 1024, edge: 1024 });
    expect(resolveOutputSize(2048)).toEqual({ width: 2048, height: 2048, edge: 2048 });
    expect(resolveOutputSize("2k")).toEqual({ width: 2048, height: 2048, edge: 2048 });
    expect(resolveOutputSize("4k", "lifestyle")).toEqual({ width: 1024, height: 1024, edge: 1024 });
  });

  it("offers exact ratios at both tiers and bills by the long side", () => {
    expect(OUTPUT_SIZE_OPTIONS.map((option) => option.id)).toEqual([
      "1024",
      "768x1024",
      "1024x768",
      "576x1024",
      "2048",
      "1536x2048",
      "2048x1536",
      "1152x2048",
    ]);
    for (const option of OUTPUT_SIZE_OPTIONS) {
      expect(reducedRatio(option.width, option.height)).toBe(option.ratio);
      expect(Math.max(option.width, option.height)).toBe(option.edge);
      expect(resolveOutputSize(option.id)).toEqual({
        width: option.width,
        height: option.height,
        edge: option.edge,
      });
      expect(resolveOutputSize(`${option.width}x${option.height}`)).toEqual({
        width: option.width,
        height: option.height,
        edge: option.edge,
      });
      expect(parseOutputEdge(option.id)).toBe(option.edge);
    }
    expect(resolveOutputSize("768 × 1024")).toEqual({ width: 768, height: 1024, edge: 1024 });
    expect(resolveOutputSize("2048x2048")).toEqual({ width: 2048, height: 2048, edge: 2048 });
    expect(resolveOutputSize("1080x1440")).toEqual({ width: 1024, height: 1024, edge: 1024 });
  });

  it("uses the selected frame for selling_points and every other shot", () => {
    expect(resolveOutputSize("1024", "selling_points")).toEqual({ width: 1024, height: 1024, edge: 1024 });
    expect(resolveOutputSize("2048", "selling_points")).toEqual({ width: 2048, height: 2048, edge: 2048 });
    expect(resolveOutputSize("768x1024", "selling_points")).toEqual({ width: 768, height: 1024, edge: 1024 });
    expect(resolveOutputSize("768x1024", "detail")).toEqual(resolveOutputSize("768x1024", "selling_points"));
    expect(resolveOutputSize("1152x2048", "lifestyle")).toEqual({ width: 1152, height: 2048, edge: 2048 });
    expect(resolveOutputSize(undefined, "selling_points")).toEqual({ width: 1024, height: 1024, edge: 1024 });
  });
});
