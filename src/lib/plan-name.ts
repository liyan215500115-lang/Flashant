/** Message key for a plan tier name. Missing tiers stay as the raw code. */
export function planNameMessageKey(tier: string): string | null {
  if (tier === "FREE") return "landing.pricing.plans.free.name";
  if (tier === "PRO") return "landing.pricing.plans.pro.name";
  if (tier === "BUSINESS") return "landing.pricing.plans.business.name";
  if (tier === "ENTERPRISE") return "landing.pricing.plans.enterprise.name";
  return null;
}
