-- Give event lifecycle notifications a durable deduplication key so retries do not create duplicate messages.
ALTER TABLE "Notification" ADD COLUMN "deduplicationKey" TEXT;
CREATE UNIQUE INDEX "Notification_deduplicationKey_key" ON "Notification"("deduplicationKey");
