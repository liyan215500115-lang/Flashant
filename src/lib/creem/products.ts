/**
 * Server-side Creem product selection.
 * Product ids come from the environment. Live ids are not constants here.
 * A client-supplied product id is never the source of truth for the charge.
 */

type Env = NodeJS.ProcessEnv;

export const CREEM_PRO_PRODUCT_ENV = "CREEM_PRO_PRODUCT_ID";
export const CREEM_BUSINESS_PRODUCT_ENV = "CREEM_BUSINESS_PRODUCT_ID";
export const CREEM_ENTERPRISE_PRODUCT_ENV = "CREEM_ENTERPRISE_PRODUCT_ID";

export type PaidPlanTier = "PRO" | "BUSINESS" | "ENTERPRISE";

export class CreemConfigError extends Error {
  readonly missing: string;

  constructor(missing: string) {
    super(`${missing} is not set`);
    this.name = "CreemConfigError";
    this.missing = missing;
  }
}

export class CreemPlanError extends Error {
  constructor() {
    super("invalid_plan");
    this.name = "CreemPlanError";
  }
}

export class CreemCheckoutDisabledError extends Error {
  constructor() {
    super("creem_checkout_disabled");
    this.name = "CreemCheckoutDisabledError";
  }
}

/** Accept the paid tiers the server knows how to charge. */
export function parseRequestedPlanTier(value: unknown): PaidPlanTier | null {
  return value === "PRO" || value === "BUSINESS" || value === "ENTERPRISE" ? value : null;
}

export function creemProductEnvForPlan(tier: PaidPlanTier): string {
  if (tier === "PRO") return CREEM_PRO_PRODUCT_ENV;
  if (tier === "BUSINESS") return CREEM_BUSINESS_PRODUCT_ENV;
  return CREEM_ENTERPRISE_PRODUCT_ENV;
}

export function creemProductIdForPlan(tier: PaidPlanTier, env: Env = process.env): string {
  const name = creemProductEnvForPlan(tier);
  const id = env[name]?.trim() ?? "";
  if (!id) throw new CreemConfigError(name);
  return id;
}

/**
 * Map a checkout request onto an env product id.
 * `productId` is accepted only so callers can prove it is ignored.
 */
export function selectCreemProduct(
  input: { planTier: unknown; productId?: unknown },
  env: Env = process.env,
): { planTier: PaidPlanTier; productId: string } {
  const planTier = parseRequestedPlanTier(input.planTier);
  if (!planTier) throw new CreemPlanError();
  return { planTier, productId: creemProductIdForPlan(planTier, env) };
}

/**
 * Map a signed webhook product id back to a plan.
 * Unknown products are not stored as PRO. Missing ids fail closed.
 */
export function planTierForCreemProduct(
  productId: string,
  env: Env = process.env,
): PaidPlanTier | "unconfigured" | null {
  const pro = env[CREEM_PRO_PRODUCT_ENV]?.trim() ?? "";
  const business = env[CREEM_BUSINESS_PRODUCT_ENV]?.trim() ?? "";
  const enterprise = env[CREEM_ENTERPRISE_PRODUCT_ENV]?.trim() ?? "";
  const configured = [pro, business, enterprise].filter(Boolean);
  if (configured.length === 0) return "unconfigured";
  if (new Set(configured).size !== configured.length) return "unconfigured";
  if (pro && productId === pro) return "PRO";
  if (business && productId === business) return "BUSINESS";
  if (enterprise && productId === enterprise) return "ENTERPRISE";
  return null;
}
