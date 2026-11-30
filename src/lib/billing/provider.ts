import "server-only";

type Env = NodeJS.ProcessEnv;

/**
 * Checkout switch. Unset, empty, or any value other than `creem` stays on Lemon
 * so deploying this code does not move production checkout.
 */
export function billingProviderFromEnv(env: Env = process.env): "lemon" | "creem" {
  return env.BILLING_PROVIDER?.trim().toLowerCase() === "creem" ? "creem" : "lemon";
}
