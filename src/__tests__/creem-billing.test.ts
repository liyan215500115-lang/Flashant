import crypto from "crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { effectivePlanTier } from "@/lib/creem/credits";

const PRO_ID = "prod_pro_unit";
const BUSINESS_ID = "prod_business_unit";
const SECRET = "unit_webhook_secret";

const auth = vi.hoisted(() => vi.fn());
const checkoutCreate = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => {
  const state = {
    events: [] as Array<{ eventId: string; eventType: string; provider: string }>,
  };
  const client = {
    state,
    billingWebhookEvent: {
      create: vi.fn(async ({ data }: { data: { eventId: string; eventType: string; provider: string } }) => {
        if (state.events.some((event) => event.eventId === data.eventId && event.provider === data.provider)) {
          const err = new Error("unique") as Error & { code: string; meta: { target: string[] } };
          err.code = "P2002";
          err.meta = { target: ["provider", "eventId"] };
          throw err;
        }
        state.events.push(data);
        return data;
      }),
    },
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id?: string; email?: string } }) => {
        if (where.id === "user_1" || where.email === "ada@example.com") return { id: "user_1" };
        return null;
      }),
    },
    subscription: {
      upsert: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<void>) => fn(client)),
  };
  return client;
});

vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("creem", () => ({
  Creem: class {
    checkouts = { create: checkoutCreate };
  },
}));

import { billingProviderFromEnv } from "@/lib/billing/provider";
import { POST as checkoutPost } from "@/app/api/creem/checkout/route";
import { POST as webhookPost } from "@/app/api/webhooks/creem/route";
import { selectCreemProduct } from "@/lib/creem/products";
import { verifyCreemWebhookSignature } from "@/lib/creem/webhook";
import { proxy } from "@/proxy";

function creemEnv() {
  process.env.BILLING_PROVIDER = "lemon";
  process.env.CREEM_API_KEY = "creem_test_unit";
  process.env.CREEM_WEBHOOK_SECRET = SECRET;
  process.env.CREEM_PRO_PRODUCT_ID = PRO_ID;
  process.env.CREEM_BUSINESS_PRODUCT_ID = BUSINESS_ID;
}

function signed(payload: unknown, secret = SECRET) {
  const body = JSON.stringify(payload);
  const signature = crypto.createHmac("sha256", secret).update(body).digest("hex");
  return new Request("https://flashant.cn/api/webhooks/creem", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "creem-signature": signature,
    },
    body,
  });
}

function paidPayload(input: { id?: string; eventType?: string; productId: string; metadataPlan?: string }) {
  return {
    id: input.id ?? "evt_paid_1",
    eventType: input.eventType ?? "subscription.paid",
    object: {
      id: "sub_1",
      object: "subscription",
      product: { id: input.productId, name: "Plan" },
      customer: { id: "cust_1", email: "ada@example.com" },
      status: "active",
      current_period_start_date: "2026-11-01T00:00:00.000Z",
      current_period_end_date: "2026-12-01T00:00:00.000Z",
      metadata: {
        userId: "user_1",
        planTier: input.metadataPlan ?? "PRO",
      },
    },
  };
}

function checkoutPayload(productId: string) {
  return {
    id: "evt_checkout_1",
    eventType: "checkout.completed",
    object: {
      id: "ch_1",
      object: "checkout",
      product: { id: productId, name: "Plan" },
      customer: { id: "cust_1", email: "ada@example.com" },
      subscription: {
        id: "sub_1",
        product: productId,
        customer: "cust_1",
        status: "active",
        current_period_start_date: "2026-11-01T00:00:00.000Z",
        current_period_end_date: "2026-12-01T00:00:00.000Z",
      },
      metadata: { userId: "user_1", planTier: "PRO" },
      status: "completed",
    },
  };
}

afterAll(() => {
  delete process.env.BILLING_PROVIDER;
  delete process.env.CREEM_API_KEY;
  delete process.env.CREEM_WEBHOOK_SECRET;
  delete process.env.CREEM_PRO_PRODUCT_ID;
  delete process.env.CREEM_BUSINESS_PRODUCT_ID;
});

beforeEach(() => {
  vi.clearAllMocks();
  db.state.events.length = 0;
  creemEnv();
  auth.mockResolvedValue(null);
  checkoutCreate.mockResolvedValue({ id: "ch_1", checkoutUrl: "https://creem.io/checkout/ch_1" });
});

describe("billing provider switch", () => {
  it("defaults to lemon unless the value is exactly creem", () => {
    expect(billingProviderFromEnv({})).toBe("lemon");
    expect(billingProviderFromEnv({ BILLING_PROVIDER: "" })).toBe("lemon");
    expect(billingProviderFromEnv({ BILLING_PROVIDER: "lemon" })).toBe("lemon");
    expect(billingProviderFromEnv({ BILLING_PROVIDER: "stripe" })).toBe("lemon");
    expect(billingProviderFromEnv({ BILLING_PROVIDER: "CREEM" })).toBe("creem");
  });
});

describe("Creem product selection", () => {
  const env = { CREEM_PRO_PRODUCT_ID: PRO_ID, CREEM_BUSINESS_PRODUCT_ID: BUSINESS_ID };

  it("chooses the env product for the requested tier and ignores a client product id", () => {
    expect(selectCreemProduct({ planTier: "PRO", productId: BUSINESS_ID }, env)).toEqual({
      planTier: "PRO",
      productId: PRO_ID,
    });
    expect(selectCreemProduct({ planTier: "BUSINESS", productId: PRO_ID }, env)).toEqual({
      planTier: "BUSINESS",
      productId: BUSINESS_ID,
    });
  });

  it("fails closed for an unknown tier or a missing product id", () => {
    expect(() => selectCreemProduct({ planTier: "ENTERPRISE", productId: PRO_ID }, env)).toThrow(/CREEM_ENTERPRISE_PRODUCT_ID/);
    expect(selectCreemProduct({ planTier: "ENTERPRISE", productId: PRO_ID }, { ...env, CREEM_ENTERPRISE_PRODUCT_ID: "prod_enterprise_test" })).toEqual({
      planTier: "ENTERPRISE",
      productId: "prod_enterprise_test",
    });
    expect(() => selectCreemProduct({ planTier: "PRO" }, {})).toThrow(/CREEM_PRO_PRODUCT_ID/);
    expect(() => selectCreemProduct({ productId: BUSINESS_ID }, env)).toThrow(/invalid_plan/);
  });

  it("does not hard-code the live product ids", () => {
    const files = [
      "src/lib/creem/products.ts",
      "src/lib/creem/checkout.ts",
      "src/lib/creem/webhook.ts",
      "src/app/api/creem/checkout/route.ts",
      "src/app/api/webhooks/creem/route.ts",
    ];
    for (const file of files) {
      const source = readFileSync(path.join(process.cwd(), file), "utf8");
      expect(source, file).not.toContain("prod_3LbL4aDY9LY2GJ43dWJSON");
      expect(source, file).not.toContain("prod_4Gx2ZxSsxCIWshyeUZDlF1");
      expect(source, file).not.toMatch(/creditAccount|ensureMonthlyGrant|customerCredits/);
    }
  });
});

describe("Creem webhook signature", () => {
  const body = JSON.stringify({ id: "evt_1", eventType: "checkout.completed" });

  it("accepts the standard webhook-signature header", async () => {
    const body = JSON.stringify({ id: "evt_std" });
    const id = "msg_1";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const rawKey = Buffer.from("unit-secret-bytes");
    const secret = `whsec_${rawKey.toString("base64")}`;
    const signature = crypto.createHmac("sha256", rawKey).update(`${id}.${timestamp}.${body}`).digest("base64");
    const headers = new Headers({
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": `v1,${signature}`,
    });
    expect(await verifyCreemWebhookSignature(body, headers, { CREEM_WEBHOOK_SECRET: secret })).toBe(true);
    headers.set("webhook-signature", "v1,not-the-signature");
    expect(await verifyCreemWebhookSignature(body, headers, { CREEM_WEBHOOK_SECRET: secret })).toBe(false);
  });

  it("accepts the hex HMAC and rejects a bad or missing signature", async () => {
    const signature = crypto.createHmac("sha256", SECRET).update(body).digest("hex");
    const headers = new Headers({ "creem-signature": signature });
    expect(await verifyCreemWebhookSignature(body, headers, { CREEM_WEBHOOK_SECRET: SECRET })).toBe(true);
    expect(await verifyCreemWebhookSignature(`${body} `, headers, { CREEM_WEBHOOK_SECRET: SECRET })).toBe(false);
    expect(await verifyCreemWebhookSignature(body, new Headers(), { CREEM_WEBHOOK_SECRET: SECRET })).toBe(false);
    expect(await verifyCreemWebhookSignature(body, headers, { CREEM_WEBHOOK_SECRET: "other" })).toBe(false);
  });

  it("fails closed when the secret is missing, including outside production", async () => {
    const signature = crypto.createHmac("sha256", SECRET).update(body).digest("hex");
    const headers = new Headers({ "creem-signature": signature });
    expect(await verifyCreemWebhookSignature(body, headers, { NODE_ENV: "development" })).toBe(false);
    expect(await verifyCreemWebhookSignature(body, headers, { CREEM_WEBHOOK_SECRET: "  ", NODE_ENV: "production" })).toBe(false);
  });
});

describe("Creem webhook events", () => {
  it("stores Pro and Business from the product id, not a metadata plan tier", async () => {
    const business = await webhookPost(signed(paidPayload({
      productId: BUSINESS_ID,
      metadataPlan: "PRO",
    })));
    expect(business.status).toBe(200);
    expect(await business.json()).toMatchObject({ result: "handled", planTier: "BUSINESS" });
    expect(db.subscription.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: "user_1" },
      create: expect.objectContaining({
        planTier: "BUSINESS",
        billingProvider: "CREEM",
        billingPriceId: BUSINESS_ID,
        status: "ACTIVE",
      }),
      update: expect.objectContaining({ planTier: "BUSINESS", billingProvider: "CREEM" }),
    }));

    db.state.events.length = 0;
    const pro = await webhookPost(signed(checkoutPayload(PRO_ID)));
    expect(await pro.json()).toMatchObject({ result: "handled", planTier: "PRO" });
    expect(db.subscription.upsert).toHaveBeenLastCalledWith(expect.objectContaining({
      create: expect.objectContaining({ planTier: "PRO", billingPriceId: PRO_ID, billingProvider: "CREEM" }),
    }));
    expect(db.billingWebhookEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ provider: "CREEM", eventId: "evt_checkout_1" }),
    }));
  });

  it("ignores a duplicate event id and does not write the subscription again", async () => {
    const payload = paidPayload({ id: "evt_same", productId: PRO_ID });
    const first = await webhookPost(signed(payload));
    const second = await webhookPost(signed(payload));
    expect(first.status).toBe(200);
    expect(await second.json()).toMatchObject({ result: "skipped", reason: "duplicate" });
    expect(db.subscription.upsert).toHaveBeenCalledTimes(1);
    expect(db.state.events).toHaveLength(1);
  });

  it("does not write a subscription when the signature or secret is missing", async () => {
    delete process.env.CREEM_WEBHOOK_SECRET;
    const missing = await webhookPost(signed(paidPayload({ productId: PRO_ID })));
    expect(missing.status).toBe(401);
    expect(db.subscription.upsert).not.toHaveBeenCalled();
    expect(db.billingWebhookEvent.create).not.toHaveBeenCalled();

    process.env.CREEM_WEBHOOK_SECRET = SECRET;
    const bad = await webhookPost(signed(paidPayload({ productId: BUSINESS_ID }), "wrong-secret"));
    expect(bad.status).toBe(401);
    expect(db.subscription.upsert).not.toHaveBeenCalled();
  });

  it("fails closed when product ids are not configured and does not default to PRO", async () => {
    delete process.env.CREEM_PRO_PRODUCT_ID;
    delete process.env.CREEM_BUSINESS_PRODUCT_ID;
    const res = await webhookPost(signed(paidPayload({ productId: BUSINESS_ID, metadataPlan: "PRO" })));
    expect(res.status).toBe(503);
    expect(db.subscription.upsert).not.toHaveBeenCalled();
    expect(db.state.events).toHaveLength(0);
  });

  it("sets the effective tier to FREE after cancel and expiry", async () => {
    await webhookPost(signed(paidPayload({ id: "evt_paid", productId: BUSINESS_ID })));
    const canceled = await webhookPost(signed({
      id: "evt_cancel",
      eventType: "subscription.canceled",
      object: {
        id: "sub_1",
        product: { id: BUSINESS_ID },
        customer: { id: "cust_1", email: "ada@example.com" },
        metadata: { userId: "user_1", planTier: "BUSINESS" },
        status: "canceled",
      },
    }));
    expect(await canceled.json()).toMatchObject({ result: "handled", planTier: "FREE" });
    expect(db.subscription.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "CANCELED", planTier: "FREE", billingProvider: "CREEM" }),
    }));
    expect(effectivePlanTier({ planTier: "FREE", status: "CANCELED" })).toBe("FREE");
    expect(effectivePlanTier({ planTier: "BUSINESS", status: "CANCELED" })).toBe("FREE");

    const expired = await webhookPost(signed({
      id: "evt_expired",
      eventType: "expired",
      object: {
        id: "sub_1",
        metadata: { userId: "user_1" },
        status: "expired",
      },
    }));
    expect(await expired.json()).toMatchObject({ planTier: "FREE" });
    expect(effectivePlanTier({ planTier: "FREE", status: "CANCELED" })).toBe("FREE");
  });

  it("keeps access on scheduled_cancel, marks past_due, and ends unpaid as FREE", async () => {
    const scheduled = await webhookPost(signed({
      id: "evt_schedule",
      eventType: "scheduled_cancel",
      object: { id: "sub_1", metadata: { userId: "user_1" }, status: "scheduled_cancel" },
    }));
    expect(scheduled.status).toBe(200);
    const scheduledData = db.subscription.updateMany.mock.calls[0][0].data;
    expect(scheduledData).toMatchObject({ cancelAtPeriodEnd: true, status: "ACTIVE" });
    expect(scheduledData.planTier).toBeUndefined();

    const pastDue = await webhookPost(signed({
      id: "evt_past_due",
      eventType: "subscription.past_due",
      object: { id: "sub_1", metadata: { userId: "user_1" }, status: "past_due" },
    }));
    expect(await pastDue.json()).toMatchObject({ reason: "past_due" });

    const unpaid = await webhookPost(signed({
      id: "evt_unpaid",
      eventType: "unpaid",
      object: { id: "sub_1", metadata: { userId: "user_1" }, status: "unpaid" },
    }));
    expect(await unpaid.json()).toMatchObject({ planTier: "FREE" });
    expect(db.subscription.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "UNPAID", planTier: "FREE" }),
    }));
    expect(effectivePlanTier({ planTier: "FREE", status: "UNPAID" })).toBe("FREE");
  });
});

describe("Creem checkout route", () => {
  function post(body: unknown) {
    return checkoutPost(new Request("https://flashant.cn/api/creem/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }));
  }

  it("requires a session and stays disabled while the switch is lemon", async () => {
    const loggedOut = await post({ planTier: "PRO" });
    expect(loggedOut.status).toBe(401);

    auth.mockResolvedValue({ user: { id: "user_1", email: "ada@example.com" } });
    process.env.BILLING_PROVIDER = "lemon";
    const lemon = await post({ planTier: "BUSINESS", productId: PRO_ID });
    expect(lemon.status).toBe(409);
    expect(checkoutCreate).not.toHaveBeenCalled();

    delete process.env.BILLING_PROVIDER;
    const unset = await post({ planTier: "PRO" });
    expect(unset.status).toBe(409);
    expect(checkoutCreate).not.toHaveBeenCalled();
  });

  it("charges the env product for the tier and ignores a client product id", async () => {
    auth.mockResolvedValue({ user: { id: "user_1", email: "ada@example.com" } });
    process.env.BILLING_PROVIDER = "creem";
    const res = await post({ planTier: "BUSINESS", productId: PRO_ID, plan: "PRO" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ url: "https://creem.io/checkout/ch_1", sessionId: "ch_1" });
    expect(checkoutCreate).toHaveBeenCalledTimes(1);
    const request = checkoutCreate.mock.calls[0][0];
    expect(request.productId).toBe(BUSINESS_ID);
    expect(request.productId).not.toBe(PRO_ID);
    expect(request.metadata).toEqual({ userId: "user_1", referenceId: "user_1" });
    expect(request.metadata.planTier).toBeUndefined();
  });

  it("fails closed when the API key or product id is missing", async () => {
    auth.mockResolvedValue({ user: { id: "user_1", email: "ada@example.com" } });
    process.env.BILLING_PROVIDER = "creem";
    delete process.env.CREEM_API_KEY;
    const missingKey = await post({ planTier: "PRO" });
    expect(missingKey.status).toBe(503);
    expect(checkoutCreate).not.toHaveBeenCalled();

    process.env.CREEM_API_KEY = "creem_test_unit";
    delete process.env.CREEM_BUSINESS_PRODUCT_ID;
    const missingProduct = await post({ planTier: "BUSINESS", productId: "prod_from_client" });
    expect(missingProduct.status).toBe(503);
    expect(checkoutCreate).not.toHaveBeenCalled();
  });
});

describe("Creem routes in the proxy", () => {
  it("keeps checkout authenticated and the webhook public", async () => {
    const checkout = await proxy(new NextRequest("https://flashant.cn/api/creem/checkout"));
    expect(checkout.status).toBe(401);

    const lemon = await proxy(new NextRequest("https://flashant.cn/api/lemonsqueezy/checkout"));
    expect(lemon.status).toBe(401);

    const webhook = await proxy(new NextRequest("https://flashant.cn/api/webhooks/creem"));
    expect(webhook.status).not.toBe(401);
    expect(webhook.status).not.toBe(307);
  });
});
