CREATE TYPE "SecretariatCorrespondenceDirection" AS ENUM ('INCOMING', 'OUTGOING');
CREATE TYPE "SecretariatCorrespondenceStatus" AS ENUM ('REGISTERED', 'UNDER_REVIEW', 'ACTION_REQUIRED', 'CLOSED', 'ARCHIVED');

CREATE TABLE "SecretariatCorrespondence" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "direction" "SecretariatCorrespondenceDirection" NOT NULL,
  "subject" TEXT NOT NULL,
  "sender" TEXT,
  "recipient" TEXT,
  "receivedAt" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "summary" TEXT,
  "status" "SecretariatCorrespondenceStatus" NOT NULL DEFAULT 'REGISTERED',
  "recordedBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SecretariatCorrespondence_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SecretariatCorrespondenceActivity" (
  "id" TEXT NOT NULL,
  "correspondenceId" TEXT NOT NULL,
  "actorUserId" TEXT,
  "action" TEXT NOT NULL,
  "note" TEXT,
  "fromStatus" "SecretariatCorrespondenceStatus",
  "toStatus" "SecretariatCorrespondenceStatus",
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SecretariatCorrespondenceActivity_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SecretariatCorrespondence_organizationId_reference_key" ON "SecretariatCorrespondence"("organizationId", "reference");
CREATE INDEX "SecretariatCorrespondence_organizationId_direction_createdAt_idx" ON "SecretariatCorrespondence"("organizationId", "direction", "createdAt");
CREATE INDEX "SecretariatCorrespondence_organizationId_status_createdAt_idx" ON "SecretariatCorrespondence"("organizationId", "status", "createdAt");
CREATE INDEX "SecretariatCorrespondenceActivity_correspondenceId_createdAt_idx" ON "SecretariatCorrespondenceActivity"("correspondenceId", "createdAt");
CREATE INDEX "SecretariatCorrespondenceActivity_actorUserId_idx" ON "SecretariatCorrespondenceActivity"("actorUserId");
ALTER TABLE "SecretariatCorrespondence" ADD CONSTRAINT "SecretariatCorrespondence_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SecretariatCorrespondenceActivity" ADD CONSTRAINT "SecretariatCorrespondenceActivity_correspondenceId_fkey" FOREIGN KEY ("correspondenceId") REFERENCES "SecretariatCorrespondence"("id") ON DELETE CASCADE ON UPDATE CASCADE;
