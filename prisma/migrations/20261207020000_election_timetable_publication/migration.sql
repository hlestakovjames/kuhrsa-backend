CREATE TYPE "ElectionPublicationStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'WITHDRAWN');

CREATE TABLE "ElectionPublication" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "electionCycleId" TEXT NOT NULL,
  "status" "ElectionPublicationStatus" NOT NULL DEFAULT 'DRAFT',
  "headline" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "details" TEXT NOT NULL,
  "timetable" TEXT NOT NULL,
  "nominationGuidance" TEXT NOT NULL,
  "candidateInformation" TEXT NOT NULL,
  "helpContact" TEXT NOT NULL,
  "visibleFrom" TIMESTAMP(3) NOT NULL,
  "publicationApprovalReference" TEXT,
  "publicationApprovedAt" TIMESTAMP(3),
  "createdBy" TEXT NOT NULL,
  "publishedBy" TEXT,
  "publishedAt" TIMESTAMP(3),
  "withdrawnAt" TIMESTAMP(3),
  "withdrawalReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ElectionPublication_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ElectionPublication_electionCycleId_key"
  ON "ElectionPublication"("electionCycleId");
CREATE INDEX "ElectionPublication_organizationId_status_visibleFrom_idx"
  ON "ElectionPublication"("organizationId", "status", "visibleFrom");
CREATE INDEX "ElectionPublication_electionCycleId_status_idx"
  ON "ElectionPublication"("electionCycleId", "status");

ALTER TABLE "ElectionPublication"
  ADD CONSTRAINT "ElectionPublication_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ElectionPublication"
  ADD CONSTRAINT "ElectionPublication_electionCycleId_fkey"
  FOREIGN KEY ("electionCycleId") REFERENCES "ElectionCycle"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
