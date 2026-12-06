-- Campaign dispatch lifecycle and notification delivery association.
ALTER TYPE "NotificationStatus" ADD VALUE 'SENDING';
ALTER TYPE "CommunicationCampaignStatus" ADD VALUE 'DISPATCHING';
ALTER TYPE "CommunicationCampaignStatus" ADD VALUE 'PAUSED';
ALTER TYPE "CommunicationCampaignStatus" ADD VALUE 'PARTIALLY_FAILED';
ALTER TYPE "CommunicationCampaignStatus" ADD VALUE 'COMPLETED';

ALTER TABLE "Notification" ADD COLUMN "campaignId" TEXT;
ALTER TABLE "CommunicationCampaign"
  ADD COLUMN "dispatchStartedAt" TIMESTAMP(3),
  ADD COLUMN "dispatchCompletedAt" TIMESTAMP(3),
  ADD COLUMN "pausedAt" TIMESTAMP(3),
  ADD COLUMN "cancelledAt" TIMESTAMP(3),
  ADD COLUMN "dispatchedByUserId" TEXT;

CREATE INDEX "Notification_campaignId_status_createdAt_idx"
  ON "Notification"("campaignId", "status", "createdAt");
ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_campaignId_fkey"
  FOREIGN KEY ("campaignId") REFERENCES "CommunicationCampaign"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
