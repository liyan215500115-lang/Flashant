import "server-only";

import { randomUUID } from "crypto";
import { Creem } from "creem";
import { billingProviderFromEnv } from "@/lib/billing/provider";
import { creemSdkServerForBaseUrl } from "@/lib/creem/credits";
import { creemApiBaseUrl } from "@/lib/creem/moderation";
import {
  CreemCheckoutDisabledError,
  CreemConfigError,
  creemProductIdForPlan,
  type PaidPlanTier,
} from "@/lib/creem/products";

type Env = NodeJS.ProcessEnv;

export interface CreemCheckoutClient {
  checkouts: {
    create(request: {
      productId: string;
      successUrl?: string;
      requestId?: string;
      metadata?: Record<string, string>;
      customer?: { email: string };
    }): Promise<{ id: string; checkoutUrl?: string }>;
  };
}

export interface CreemCheckoutSession {
  url: string;
  sessionId: string;
}

/**
 * Open a Creem checkout for a plan tier.
 * The product id is read from the environment for that tier.
 * This function does not accept a product id argument.
 */
export async function createCreemCheckoutSession(
  input: {
    userId: string;
    email?: string | null;
    planTier: PaidPlanTier;
    successUrl: string;
    env?: Env;
  },
  client?: CreemCheckoutClient,
): Promise<CreemCheckoutSession> {
  const env = input.env ?? process.env;
  if (billingProviderFromEnv(env) !== "creem") {
    throw new CreemCheckoutDisabledError();
  }

  const apiKey = env.CREEM_API_KEY?.trim() ?? "";
  if (!apiKey) throw new CreemConfigError("CREEM_API_KEY");

  const productId = creemProductIdForPlan(input.planTier, env);
  const creem =
    client ??
    new Creem({
      apiKey,
      server: creemSdkServerForBaseUrl(creemApiBaseUrl(env)),
    });

  const email = input.email?.trim() ?? "";
  const checkout = await creem.checkouts.create({
    productId,
    successUrl: input.successUrl,
    requestId: `${input.userId}:${randomUUID()}`,
    metadata: {
      userId: input.userId,
      referenceId: input.userId,
    },
    customer: email.includes("@") ? { email } : undefined,
  });

  if (!checkout.checkoutUrl || !checkout.id) {
    throw new Error("Creem checkout response missing url");
  }

  return { url: checkout.checkoutUrl, sessionId: checkout.id };
}
