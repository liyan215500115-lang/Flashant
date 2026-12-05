import { describe, expect, it } from "vitest";
import zh from "../../messages/zh.json";
import en from "../../messages/en.json";
import { translate } from "@/lib/translate";
import { billingUsageCopy } from "@/lib/billing-plan-label";

const zhLabels = {
  free: translate(zh, "landing.pricing.freePlan"),
  pro: translate(zh, "landing.pricing.plans.pro.name"),
  business: translate(zh, "landing.pricing.plans.business.name"),
  fallback: "ENTERPRISE",
};

describe("billing usage plan label", () => {
  it("does not prefix a Pro used/limit line with the free-plan name", () => {
    const copy = billingUsageCopy({
      periodStart: null,
      tier: "PRO",
      cycleLabel: translate(zh, "billing.billingCycle"),
      periodText: "",
      labels: zhLabels,
    });
    const line = `${copy.caption} 62 / 100 ${copy.badge}`;
    expect(copy.caption).toBe("专业版");
    expect(copy.badge).toBe("专业版");
    expect(line).toBe("专业版 62 / 100 专业版");
    expect(line).not.toContain("免费");
    expect(line).not.toContain("Free");
    expect(zhLabels.free).toBe("免费");
  });

  it("keeps the free label for a free tier and keeps a dated cycle separate from the badge", () => {
    const free = billingUsageCopy({
      periodStart: null,
      tier: "FREE",
      cycleLabel: "计费周期",
      periodText: "",
      labels: zhLabels,
    });
    expect(free.caption).toBe("免费");
    expect(free.badge).toBe("免费");

    const dated = billingUsageCopy({
      periodStart: new Date("2026-11-01T00:00:00.000Z"),
      tier: "PRO",
      cycleLabel: translate(zh, "billing.billingCycle"),
      periodText: "2026/11/1",
      labels: zhLabels,
    });
    expect(dated.caption).toBe("计费周期: 2026/11/1");
    expect(dated.badge).toBe("专业版");
  });

  it("uses the English plan names without calling the Pro plan Free", () => {
    const labels = {
      free: translate(en, "landing.pricing.freePlan"),
      pro: translate(en, "landing.pricing.plans.pro.name"),
      business: translate(en, "landing.pricing.plans.business.name"),
      fallback: "ENTERPRISE",
    };
    const copy = billingUsageCopy({
      periodStart: null,
      tier: "BUSINESS",
      cycleLabel: "Billing cycle",
      periodText: "",
      labels,
    });
    expect(copy.badge).toBe("Business");
    expect(copy.caption).toBe("Business");
    expect(labels.free).toBe("Free");
    expect(copy.caption).not.toBe(labels.free);
  });
});
