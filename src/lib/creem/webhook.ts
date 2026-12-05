import "server-only";

import crypto from "crypto";
import {
  planTierForCreemProduct,
  type PaidPlanTier,
} from "@/lib/creem/products";

type Env = NodeJS.ProcessEnv;

const USER_METADATA_KEYS = ["userId", "user_id", "referenceId", "reference_id"] as const;

const EVENT_ALIASES: Record<string, string> = {
  paid: "subscription.paid",
  canceled: "subscription.canceled",
  cancelled: "subscription.canceled",
  "subscription.cancelled": "subscription.canceled",
  scheduled_cancel: "subscription.scheduled_cancel",
  expired: "subscription.expired",
  past_due: "subscription.past_due",
  unpaid: "subscription.unpaid",
};

const PAID_EVENTS = new Set(["checkout.completed", "subscription.paid"]);
const ENDED_EVENTS = new Set(["subscription.canceled", "subscription.expired"]);

export interface CreemUserIdentity {
  userId: string | null;
  email: string | null;
}

export type CreemSubscriptionWrite =
  | {
      kind: "paid";
      userId: string;
      planTier: PaidPlanTier;
      billingSubscriptionId: string | null;
      billingCustomerId: string | null;
      billingPriceId: string;
      currentPeriodStart: Date | null;
      currentPeriodEnd: Date | null;
    }
  | {
      kind: "ended";
      userId: string | null;
      billingSubscriptionId: string | null;
      planTier: "FREE";
      status: "CANCELED" | "UNPAID";
    }
  | {
      kind: "scheduled_cancel";
      userId: string | null;
      billingSubscriptionId: string | null;
    }
  | {
      kind: "past_due";
      userId: string | null;
      billingSubscriptionId: string | null;
    };

export interface CreemWebhookTx {
  findUserId(identity: CreemUserIdentity): Promise<string | null>;
  writeSubscription(write: CreemSubscriptionWrite): Promise<void>;
}

export interface CreemWebhookStore {
  /**
   * Persist the event id, then run mutate. A stored event id returns
   * "duplicate" and does not run mutate.
   */
  commit(
    event: { eventId: string; eventType: string },
    mutate: (tx: CreemWebhookTx) => Promise<void>,
  ): Promise<"committed" | "duplicate">;
}

export type CreemWebhookOutcome =
  | { ok: false; status: 400 | 503; error: string }
  | {
      ok: true;
      result: "handled" | "skipped";
      reason?: string;
      planTier?: "PRO" | "BUSINESS" | "ENTERPRISE" | "FREE";
    };

function headerValue(
  headers: Headers | Record<string, string | string[] | undefined>,
  name: string,
): string {
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name) ?? "";
  }
  const record = headers as Record<string, string | string[] | undefined>;
  const raw = record[name] ?? record[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0] ?? "";
  return raw ?? "";
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function verifyStandardSignature(rawBody: string, headers: Headers | Record<string, string | string[] | undefined>, secret: string): boolean {
  const id = headerValue(headers, "webhook-id");
  const timestampHeader = headerValue(headers, "webhook-timestamp");
  const signatureHeader = headerValue(headers, "webhook-signature");
  if (!id || !timestampHeader || !signatureHeader) return false;

  const timestamp = Number.parseInt(timestampHeader, 10);
  if (!Number.isFinite(timestamp)) return false;
  const now = Math.floor(Date.now() / 1000);
  const tolerance = 5 * 60;
  if (Math.abs(now - timestamp) > tolerance) return false;

  const secretValue = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret;
  let key: Buffer;
  try {
    key = Buffer.from(secretValue, "base64");
  } catch {
    return false;
  }
  if (key.length === 0) return false;
  const expected = crypto.createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest("base64");
  return signatureHeader.split(" ").some((part) => {
    const [version, signature] = part.split(",");
    return version === "v1" && !!signature && safeEqual(signature, expected);
  });
}

function verifyLegacySignature(rawBody: string, headers: Headers | Record<string, string | string[] | undefined>, secret: string): boolean {
  const signature = headerValue(headers, "creem-signature") || headerValue(headers, "x-creem-signature");
  if (!signature) return false;
  const normalized = signature.trim().toLowerCase().replace(/^sha256=/, "");
  if (!/^[0-9a-f]{64}$/.test(normalized)) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqual(expected, normalized);
}

/**
 * Fail closed when the secret or signature is missing or wrong.
 * Development does not skip this check.
 * `creem-signature` is the hex HMAC-SHA256 of the raw body.
 * The standard `webhook-signature` header is also accepted.
 */
export async function verifyCreemWebhookSignature(
  rawBody: string,
  headers: Headers | Record<string, string | string[] | undefined>,
  env: Env = process.env,
): Promise<boolean> {
  const secret = env.CREEM_WEBHOOK_SECRET?.trim() ?? "";
  if (!secret) return false;
  if (
    headerValue(headers, "webhook-id") &&
    headerValue(headers, "webhook-timestamp") &&
    headerValue(headers, "webhook-signature")
  ) {
    return verifyStandardSignature(rawBody, headers, secret);
  }
  return verifyLegacySignature(rawBody, headers, secret);
}

export function canonicalCreemEvent(eventType: string): string {
  const trimmed = eventType.trim();
  return EVENT_ALIASES[trimmed] ?? trimmed;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function readMetadataString(source: unknown, keys: readonly string[]): string | null {
  const record = asRecord(source);
  const metadata = asRecord(record?.metadata);
  if (!metadata) return null;
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function readEmail(source: unknown): string | null {
  const record = asRecord(source);
  const email = record?.email;
  if (typeof email === "string" && email.includes("@")) return email.trim();
  return null;
}

export function readCreemIdentity(object: Record<string, unknown>): CreemUserIdentity {
  const userId =
    readMetadataString(object, USER_METADATA_KEYS) ??
    readMetadataString(object.subscription, USER_METADATA_KEYS) ??
    readMetadataString(object.customer, USER_METADATA_KEYS);
  const email = readEmail(object.customer) ?? readEmail(object.subscription) ?? readEmail(object);
  return { userId, email };
}

function readId(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  const record = asRecord(value);
  if (typeof record?.id === "string" && record.id.trim()) return record.id.trim();
  return null;
}

export function readCreemProductId(object: Record<string, unknown>): string | null {
  const direct = readId(object.product);
  if (direct) return direct;
  if (typeof object.product_id === "string" && object.product_id.trim()) return object.product_id.trim();

  const items = object.items;
  if (Array.isArray(items)) {
    for (const item of items) {
      const record = asRecord(item);
      if (typeof record?.product_id === "string" && record.product_id.trim()) return record.product_id.trim();
      const nested = record ? readId(record.product) : null;
      if (nested) return nested;
    }
  }

  const order = asRecord(object.order);
  if (order) {
    const fromOrder = readId(order.product);
    if (fromOrder) return fromOrder;
  }

  const subscription = asRecord(object.subscription);
  if (subscription) return readCreemProductId(subscription);
  return null;
}

function readSubscriptionId(object: Record<string, unknown>, eventType: string): string | null {
  if (eventType.startsWith("subscription.")) return readId(object.id);
  return readId(object.subscription);
}

function readCustomerId(object: Record<string, unknown>): string | null {
  const direct = readId(object.customer);
  if (direct) return direct;
  const subscription = asRecord(object.subscription);
  if (subscription) return readId(subscription.customer);
  return null;
}

function readDate(value: unknown): Date | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function readPeriod(object: Record<string, unknown>): { start: Date | null; end: Date | null } {
  const nested = asRecord(object.subscription);
  const source =
    object.current_period_start_date != null || object.current_period_end_date != null
      ? object
      : nested ?? object;
  return {
    start: readDate(source.current_period_start_date ?? source.currentPeriodStartDate),
    end: readDate(source.current_period_end_date ?? source.currentPeriodEndDate),
  };
}

async function acknowledge(
  store: CreemWebhookStore,
  eventId: string,
  eventType: string,
  reason: string,
  mutate: (tx: CreemWebhookTx) => Promise<void> = async () => {},
): Promise<CreemWebhookOutcome> {
  const claim = await store.commit({ eventId, eventType }, mutate);
  if (claim === "duplicate") return { ok: true, result: "skipped", reason: "duplicate" };
  return { ok: true, result: reason === "handled" ? "handled" : "skipped", reason };
}

/**
 * Apply a verified Creem webhook.
 * Plan tier comes from the product id on the event, compared with env ids.
 * Metadata plan tiers are ignored. This does not grant generation credits:
 * Pro and Business already have Creem Delivery automatic crediting.
 */
export async function handleCreemWebhookEvent(
  payload: unknown,
  store: CreemWebhookStore,
  env: Env = process.env,
): Promise<CreemWebhookOutcome> {
  const record = asRecord(payload);
  if (!record) return { ok: false, status: 400, error: "invalid_payload" };

  const eventId = typeof record.id === "string" ? record.id.trim() : "";
  const rawType = typeof record.eventType === "string"
    ? record.eventType
    : typeof record.type === "string"
      ? record.type
      : "";
  if (!eventId) return { ok: false, status: 400, error: "missing_event_id" };
  if (!rawType.trim()) return { ok: false, status: 400, error: "missing_event_type" };

  const eventType = canonicalCreemEvent(rawType);
  const object = asRecord(record.object) ?? {};
  const identity = readCreemIdentity(object);
  const subscriptionId = readSubscriptionId(object, eventType);

  if (PAID_EVENTS.has(eventType)) {
    const productId = readCreemProductId(object);
    if (!productId) {
      return acknowledge(store, eventId, eventType, "missing_product");
    }
    const tier = planTierForCreemProduct(productId, env);
    if (tier === "unconfigured") {
      return { ok: false, status: 503, error: "checkout_not_configured" };
    }
    if (!tier) {
      return acknowledge(store, eventId, eventType, "unknown_product");
    }

    const period = readPeriod(object);
    let stored: PaidPlanTier | undefined;
    const claim = await store.commit({ eventId, eventType }, async (tx) => {
      const userId = await tx.findUserId(identity);
      if (!userId) return;
      stored = tier;
      await tx.writeSubscription({
        kind: "paid",
        userId,
        planTier: tier,
        billingSubscriptionId: subscriptionId,
        billingCustomerId: readCustomerId(object),
        billingPriceId: productId,
        currentPeriodStart: period.start,
        currentPeriodEnd: period.end,
      });
    });
    if (claim === "duplicate") return { ok: true, result: "skipped", reason: "duplicate" };
    if (!stored) return { ok: true, result: "skipped", reason: "unknown_user" };
    return { ok: true, result: "handled", planTier: stored };
  }

  if (ENDED_EVENTS.has(eventType)) {
    let wrote = false;
    const claim = await store.commit({ eventId, eventType }, async (tx) => {
      const userId = (await tx.findUserId(identity)) ?? identity.userId;
      if (!userId && !subscriptionId) return;
      wrote = true;
      await tx.writeSubscription({
        kind: "ended",
        userId,
        billingSubscriptionId: subscriptionId,
        planTier: "FREE",
        status: "CANCELED",
      });
    });
    if (claim === "duplicate") return { ok: true, result: "skipped", reason: "duplicate" };
    if (!wrote) return { ok: true, result: "skipped", reason: "unknown_user" };
    return { ok: true, result: "handled", planTier: "FREE" };
  }

  if (eventType === "subscription.unpaid") {
    let wrote = false;
    const claim = await store.commit({ eventId, eventType }, async (tx) => {
      const userId = (await tx.findUserId(identity)) ?? identity.userId;
      if (!userId && !subscriptionId) return;
      wrote = true;
      await tx.writeSubscription({
        kind: "ended",
        userId,
        billingSubscriptionId: subscriptionId,
        planTier: "FREE",
        status: "UNPAID",
      });
    });
    if (claim === "duplicate") return { ok: true, result: "skipped", reason: "duplicate" };
    if (!wrote) return { ok: true, result: "skipped", reason: "unknown_user" };
    return { ok: true, result: "handled", planTier: "FREE" };
  }

  if (eventType === "subscription.scheduled_cancel") {
    const claim = await store.commit({ eventId, eventType }, async (tx) => {
      const userId = (await tx.findUserId(identity)) ?? identity.userId;
      if (!userId && !subscriptionId) return;
      await tx.writeSubscription({
        kind: "scheduled_cancel",
        userId,
        billingSubscriptionId: subscriptionId,
      });
    });
    if (claim === "duplicate") return { ok: true, result: "skipped", reason: "duplicate" };
    return { ok: true, result: "handled", reason: "scheduled_cancel" };
  }

  if (eventType === "subscription.past_due") {
    const claim = await store.commit({ eventId, eventType }, async (tx) => {
      const userId = (await tx.findUserId(identity)) ?? identity.userId;
      if (!userId && !subscriptionId) return;
      await tx.writeSubscription({
        kind: "past_due",
        userId,
        billingSubscriptionId: subscriptionId,
      });
    });
    if (claim === "duplicate") return { ok: true, result: "skipped", reason: "duplicate" };
    return { ok: true, result: "handled", reason: "past_due" };
  }

  return acknowledge(store, eventId, eventType, "unhandled");
}
