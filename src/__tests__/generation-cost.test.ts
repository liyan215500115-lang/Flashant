import { describe, expect, it } from "vitest";
import { creditsForImages, creditsPerSuccessfulImage } from "@/lib/generate/generation-cost";

describe("generation credit cost", () => {
  it("prices Vega Lite at 1 credit for both sizes", () => {
    expect(creditsPerSuccessfulImage("vega-lite", "1024")).toBe(1);
    expect(creditsPerSuccessfulImage("vega-lite", "2048")).toBe(1);
    expect(creditsPerSuccessfulImage("vega-lite", "2k")).toBe(1);
  });

  it("prices Vega 1.5 Pro at 3 credits for 1024 and 6 for 2048", () => {
    expect(creditsPerSuccessfulImage("vega", undefined)).toBe(3);
    expect(creditsPerSuccessfulImage("vega", "1024")).toBe(3);
    expect(creditsPerSuccessfulImage("vega", "2048")).toBe(6);
    expect(creditsPerSuccessfulImage("vega", "4k")).toBe(3);
    expect(creditsPerSuccessfulImage("vega", "768x1024")).toBe(3);
    expect(creditsPerSuccessfulImage("vega", "1024x768")).toBe(3);
    expect(creditsPerSuccessfulImage("vega", "576x1024")).toBe(3);
    expect(creditsPerSuccessfulImage("vega", "1536x2048")).toBe(6);
    expect(creditsPerSuccessfulImage("vega", "2048x1536")).toBe(6);
    expect(creditsPerSuccessfulImage("vega", "1152x2048")).toBe(6);
    expect(creditsPerSuccessfulImage("vega-lite", "1536x2048")).toBe(1);
    expect(creditsPerSuccessfulImage("vega-lite", "576x1024")).toBe(1);
  });

  it("prices a pack as successful images times the Pro rate for the selected size", () => {
    expect(creditsForImages("vega", "1024", 6)).toBe(18);
    expect(creditsForImages("vega", "2048", 6)).toBe(36);
    expect(creditsForImages("vega-lite", "2048", 6)).toBe(6);
  });
});
