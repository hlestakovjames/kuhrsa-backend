CREATE TYPE "SecretariatDraftStatus" AS ENUM ('DRAFT', 'READY_FOR_REVIEW', 'RETURNED', 'ARCHIVED');

CREATE TABLE "SecretariatLetterDraft" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "recipient" TEXT,
  "body" TEXT NOT NULL,
  "status" "SecretariatDraftStatus" NOT NULL DEFAULT 'DRAFT',
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SecretariatLetterDraft_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SecretariatNoticeDraft" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "intendedAudience" TEXT,
  "status" "SecretariatDraftStatus" NOT NULL DEFAULT 'DRAFT',
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SecretariatNoticeDraft_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SecretariatDraftActivity" (
  "id" TEXT NOT NULL,
  "letterDraftId" TEXT,
  "noticeDraftId" TEXT,
  "actorUserId" TEXT,
  "action" TEXT NOT NULL,
  "note" TEXT,
  "fromStatus" "SecretariatDraftStatus",
  "toStatus" "SecretariatDraftStatus",
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SecretariatDraftActivity_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SecretariatLetterDraft_organizationId_reference_key" ON "SecretariatLetterDraft"("organizationId", "reference");
CREATE INDEX "SecretariatLetterDraft_organizationId_status_updatedAt_idx" ON "SecretariatLetterDraft"("organizationId", "status", "updatedAt");
CREATE UNIQUE INDEX "SecretariatNoticeDraft_organizationId_reference_key" ON "SecretariatNoticeDraft"("organizationId", "reference");
CREATE INDEX "SecretariatNoticeDraft_organizationId_status_updatedAt_idx" ON "SecretariatNoticeDraft"("organizationId", "status", "updatedAt");
CREATE INDEX "SecretariatDraftActivity_letterDraftId_createdAt_idx" ON "SecretariatDraftActivity"("letterDraftId", "createdAt");
CREATE INDEX "SecretariatDraftActivity_noticeDraftId_createdAt_idx" ON "SecretariatDraftActivity"("noticeDraftId", "createdAt");
CREATE INDEX "SecretariatDraftActivity_actorUserId_idx" ON "SecretariatDraftActivity"("actorUserId");
ALTER TABLE "SecretariatLetterDraft" ADD CONSTRAINT "SecretariatLetterDraft_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SecretariatNoticeDraft" ADD CONSTRAINT "SecretariatNoticeDraft_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SecretariatDraftActivity" ADD CONSTRAINT "SecretariatDraftActivity_letterDraftId_fkey" FOREIGN KEY ("letterDraftId") REFERENCES "SecretariatLetterDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SecretariatDraftActivity" ADD CONSTRAINT "SecretariatDraftActivity_noticeDraftId_fkey" FOREIGN KEY ("noticeDraftId") REFERENCES "SecretariatNoticeDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE;
