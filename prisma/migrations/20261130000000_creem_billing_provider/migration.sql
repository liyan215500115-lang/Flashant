-- Distinguish Lemon subscriptions (local paid monthly grant) from Creem
-- subscriptions (Creem Delivery already credits the generation wallet).
-- Existing rows stay NULL and continue to receive the Lemon paid-tier grant.
CREATE TYPE "BillingProvider" AS ENUM ('LEMON', 'CREEM');

ALTER TABLE "Subscription" ADD COLUMN "billingProvider" "BillingProvider";

-- Webhook idempotency. The event id is stored here, not in process memory.
CREATE TABLE "BillingWebhookEvent" (
    "id" TEXT NOT NULL,
    "provider" "BillingProvider" NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingWebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BillingWebhookEvent_provider_eventId_key" ON "BillingWebhookEvent"("provider", "eventId");
