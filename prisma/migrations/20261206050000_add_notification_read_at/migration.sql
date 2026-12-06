-- Add member inbox read tracking and the composite index required by the notification queries.
ALTER TABLE "Notification" ADD COLUMN "readAt" TIMESTAMP(3);

CREATE INDEX "Notification_organizationId_channel_readAt_createdAt_idx"
ON "Notification"("organizationId", "channel", "readAt", "createdAt");
