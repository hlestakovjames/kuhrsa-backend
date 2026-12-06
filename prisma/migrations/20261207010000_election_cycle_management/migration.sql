CREATE TYPE "ElectionCycleStatus" AS ENUM (
  'DRAFT',
  'ANNOUNCED',
  'NOMINATIONS_OPEN',
  'VETTING',
  'CAMPAIGN',
  'VOTING',
  'TALLY_PENDING',
  'PETITIONS',
  'FINAL_RESULTS',
  'OATH_PENDING',
  'ASSUMED',
  'CLOSED',
  'CANCELLED'
);

CREATE TABLE "ElectionCycle" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "status" "ElectionCycleStatus" NOT NULL DEFAULT 'DRAFT',
  "nominationsOpenAt" TIMESTAMP(3) NOT NULL,
  "nominationsCloseAt" TIMESTAMP(3) NOT NULL,
  "campaignStartsAt" TIMESTAMP(3) NOT NULL,
  "campaignEndsAt" TIMESTAMP(3) NOT NULL,
  "votingStartsAt" TIMESTAMP(3) NOT NULL,
  "votingEndsAt" TIMESTAMP(3) NOT NULL,
  "organisationalApprovalReference" TEXT NOT NULL,
  "organisationalDecisionAt" TIMESTAMP(3) NOT NULL,
  "universityApprovalReference" TEXT NOT NULL,
  "universityApprovalAt" TIMESTAMP(3) NOT NULL,
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ElectionCycle_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ElectionCycle_organizationId_code_key"
  ON "ElectionCycle"("organizationId", "code");
CREATE INDEX "ElectionCycle_organizationId_status_idx"
  ON "ElectionCycle"("organizationId", "status");
CREATE INDEX "ElectionCycle_nominationsOpenAt_nominationsCloseAt_idx"
  ON "ElectionCycle"("nominationsOpenAt", "nominationsCloseAt");

ALTER TABLE "ElectionCycle"
  ADD CONSTRAINT "ElectionCycle_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
