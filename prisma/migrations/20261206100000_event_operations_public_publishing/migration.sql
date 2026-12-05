ALTER TABLE "Event"
  ADD COLUMN "publicSlug" TEXT,
  ADD COLUMN "publicSummary" TEXT,
  ADD COLUMN "category" TEXT,
  ADD COLUMN "coverImageUrl" TEXT,
  ADD COLUMN "isFeatured" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX "Event_organizationId_publicSlug_key"
  ON "Event"("organizationId", "publicSlug");

CREATE TYPE "EventTaskStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'BLOCKED', 'COMPLETED', 'CANCELLED');
CREATE TYPE "EventDocumentVisibility" AS ENUM ('INTERNAL', 'PARTICIPANTS', 'PUBLIC');

CREATE TABLE "EventTask" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "assignedTo" TEXT,
  "dueAt" TIMESTAMP(3),
  "status" "EventTaskStatus" NOT NULL DEFAULT 'TODO',
  "createdBy" TEXT NOT NULL,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EventTask_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EventTask_organizationId_eventId_status_idx" ON "EventTask"("organizationId", "eventId", "status");
CREATE INDEX "EventTask_assignedTo_status_idx" ON "EventTask"("assignedTo", "status");
CREATE INDEX "EventTask_dueAt_idx" ON "EventTask"("dueAt");
ALTER TABLE "EventTask" ADD CONSTRAINT "EventTask_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EventTask" ADD CONSTRAINT "EventTask_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "EventLogisticsItem" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "quantity" INTEGER,
  "owner" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EventLogisticsItem_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EventLogisticsItem_organizationId_eventId_category_idx" ON "EventLogisticsItem"("organizationId", "eventId", "category");
ALTER TABLE "EventLogisticsItem" ADD CONSTRAINT "EventLogisticsItem_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EventLogisticsItem" ADD CONSTRAINT "EventLogisticsItem_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "EventDocument" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "storageKey" TEXT NOT NULL,
  "storageProvider" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "visibility" "EventDocumentVisibility" NOT NULL DEFAULT 'INTERNAL',
  "uploadedBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EventDocument_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EventDocument_organizationId_eventId_visibility_idx" ON "EventDocument"("organizationId", "eventId", "visibility");
ALTER TABLE "EventDocument" ADD CONSTRAINT "EventDocument_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EventDocument" ADD CONSTRAINT "EventDocument_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "EventCertificate" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "certificateCode" TEXT NOT NULL,
  "recipientName" TEXT NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  "revokedReason" TEXT,
  "issuedBy" TEXT NOT NULL,
  CONSTRAINT "EventCertificate_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EventCertificate_certificateCode_key" ON "EventCertificate"("certificateCode");
CREATE UNIQUE INDEX "EventCertificate_eventId_memberId_key" ON "EventCertificate"("eventId", "memberId");
CREATE INDEX "EventCertificate_organizationId_eventId_idx" ON "EventCertificate"("organizationId", "eventId");
CREATE INDEX "EventCertificate_certificateCode_revokedAt_idx" ON "EventCertificate"("certificateCode", "revokedAt");
ALTER TABLE "EventCertificate" ADD CONSTRAINT "EventCertificate_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EventCertificate" ADD CONSTRAINT "EventCertificate_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EventCertificate" ADD CONSTRAINT "EventCertificate_memberId_fkey"
  FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
