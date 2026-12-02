import { auth } from "@/lib/auth";
import { billingProviderFromEnv } from "@/lib/billing/provider";
import { createCreemCheckoutSession } from "@/lib/creem/checkout";
import {
  CreemCheckoutDisabledError,
  CreemConfigError,
  CreemPlanError,
  selectCreemProduct,
} from "@/lib/creem/products";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (billingProviderFromEnv() !== "creem") {
    return NextResponse.json({ error: "creem_checkout_disabled" }, { status: 409 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};

  try {
    // The requested tier selects the env product. A client product id is ignored.
    const selected = selectCreemProduct({
      planTier: record.planTier,
      productId: record.productId,
    });
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    const result = await createCreemCheckoutSession({
      userId: session.user.id,
      email: session.user.email,
      planTier: selected.planTier,
      successUrl: `${baseUrl}/settings/billing?success=true`,
    });
    return NextResponse.json({ url: result.url, sessionId: result.sessionId });
  } catch (error) {
    if (error instanceof CreemPlanError) {
      return NextResponse.json({ error: "invalid_plan" }, { status: 400 });
    }
    if (error instanceof CreemCheckoutDisabledError) {
      return NextResponse.json({ error: "creem_checkout_disabled" }, { status: 409 });
    }
    if (error instanceof CreemConfigError) {
      return NextResponse.json({ error: "checkout_not_configured" }, { status: 503 });
    }
    return NextResponse.json({ error: "checkout_error" }, { status: 500 });
  }
}
