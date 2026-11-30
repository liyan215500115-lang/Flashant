import { handleCreemWebhookEvent, verifyCreemWebhookSignature } from "@/lib/creem/webhook";
import { createPrismaCreemWebhookStore } from "@/lib/creem/webhook-store";
import { NextResponse } from "next/server";

/**
 * Public Creem webhook. Production URL: https://flashant.cn/api/webhooks/creem
 * The /api/webhooks prefix is already public in the proxy. Signature is required.
 */
export async function POST(req: Request) {
  const rawBody = await req.text();
  const valid = await verifyCreemWebhookSignature(rawBody, req.headers);
  if (!valid) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const outcome = await handleCreemWebhookEvent(payload, createPrismaCreemWebhookStore());
    if (!outcome.ok) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }
    return NextResponse.json({
      received: true,
      result: outcome.result,
      reason: outcome.reason,
      planTier: outcome.planTier,
    });
  } catch {
    return NextResponse.json({ error: "webhook_error" }, { status: 500 });
  }
}
