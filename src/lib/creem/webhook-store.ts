import "server-only";

import { Prisma, PrismaClient } from "@prisma/client";
import { db } from "@/lib/db";
import type { CreemSubscriptionWrite, CreemWebhookStore, CreemWebhookTx } from "@/lib/creem/webhook";

type Tx = Prisma.TransactionClient;

export function isCreemEventConflict(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  if ((err as { code?: string }).code !== "P2002") return false;
  const target = (err as { meta?: { target?: unknown } }).meta?.target;
  const text = Array.isArray(target) ? target.map(String).join(",") : String(target ?? "");
  return text.includes("eventId");
}

async function findUserId(tx: Tx, identity: { userId: string | null; email: string | null }): Promise<string | null> {
  if (identity.userId) {
    const byId = await tx.user.findUnique({ where: { id: identity.userId }, select: { id: true } });
    if (byId) return byId.id;
  }
  if (identity.email) {
    const byEmail = await tx.user.findUnique({ where: { email: identity.email }, select: { id: true } });
    if (byEmail) return byEmail.id;
  }
  return null;
}

function whereFor(write: { userId: string | null; billingSubscriptionId: string | null }) {
  const or: Prisma.SubscriptionWhereInput[] = [];
  if (write.billingSubscriptionId) or.push({ billingSubscriptionId: write.billingSubscriptionId });
  if (write.userId) or.push({ userId: write.userId });
  return or.length > 0 ? { OR: or } : null;
}

async function writeSubscription(tx: Tx, write: CreemSubscriptionWrite): Promise<void> {
  if (write.kind === "paid") {
    await tx.subscription.upsert({
      where: { userId: write.userId },
      create: {
        userId: write.userId,
        billingSubscriptionId: write.billingSubscriptionId,
        billingCustomerId: write.billingCustomerId,
        billingPriceId: write.billingPriceId,
        planTier: write.planTier,
        status: "ACTIVE",
        currentPeriodStart: write.currentPeriodStart ?? undefined,
        currentPeriodEnd: write.currentPeriodEnd ?? undefined,
        cancelAtPeriodEnd: false,
        billingProvider: "CREEM",
      },
      update: {
        billingSubscriptionId: write.billingSubscriptionId,
        billingCustomerId: write.billingCustomerId,
        billingPriceId: write.billingPriceId,
        planTier: write.planTier,
        status: "ACTIVE",
        currentPeriodStart: write.currentPeriodStart ?? undefined,
        currentPeriodEnd: write.currentPeriodEnd ?? undefined,
        cancelAtPeriodEnd: false,
        billingProvider: "CREEM",
      },
    });
    return;
  }

  const where = whereFor(write);
  if (!where) return;

  if (write.kind === "ended") {
    await tx.subscription.updateMany({
      where,
      data: {
        status: write.status,
        planTier: "FREE",
        cancelAtPeriodEnd: false,
        billingProvider: "CREEM",
      },
    });
    return;
  }

  if (write.kind === "scheduled_cancel") {
    await tx.subscription.updateMany({
      where,
      data: {
        status: "ACTIVE",
        cancelAtPeriodEnd: true,
        billingProvider: "CREEM",
      },
    });
    return;
  }

  await tx.subscription.updateMany({
    where,
    data: {
      status: "PAST_DUE",
      billingProvider: "CREEM",
    },
  });
}

export function createPrismaCreemWebhookStore(client: PrismaClient = db): CreemWebhookStore {
  return {
    async commit(event, mutate) {
      try {
        await client.$transaction(async (tx) => {
          await tx.billingWebhookEvent.create({
            data: {
              provider: "CREEM",
              eventId: event.eventId,
              eventType: event.eventType,
            },
          });
          const adapter: CreemWebhookTx = {
            findUserId: (identity) => findUserId(tx, identity),
            writeSubscription: (write) => writeSubscription(tx, write),
          };
          await mutate(adapter);
        });
        return "committed";
      } catch (err) {
        if (isCreemEventConflict(err)) return "duplicate";
        throw err;
      }
    },
  };
}
