export interface BillingPlanLabels {
  free: string;
  pro: string;
  business: string;
  enterprise?: string;
  fallback: string;
}

/**
 * Usage caption and plan badge for the billing card.
 *
 * A missing currentPeriodStart used to fall back to the free-plan string
 * while the badge still showed the real tier, so a Pro account read as
 * "免费版" plus the used/limit figures plus "Pro". The caption uses the
 * free label only when the tier itself is free.
 */
export function billingUsageCopy(input: {
  periodStart: Date | null | undefined;
  tier: string;
  cycleLabel: string;
  periodText: string;
  labels: BillingPlanLabels;
}): { caption: string; badge: string } {
  const badge =
    input.tier === "PRO"
      ? input.labels.pro
      : input.tier === "BUSINESS"
        ? input.labels.business
        : input.tier === "ENTERPRISE"
          ? input.labels.enterprise || input.labels.fallback || input.tier
          : input.tier === "FREE"
            ? input.labels.free
            : input.labels.fallback || input.tier;
  const caption = input.periodStart ? `${input.cycleLabel}: ${input.periodText}` : badge;
  return { caption, badge };
}
