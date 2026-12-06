CREATE TYPE "ElectionBallotMethod" AS ENUM ('NOT_CONFIGURED', 'PHYSICAL', 'ELECTRONIC');

ALTER TABLE "ElectionCycle"
  ADD COLUMN "ballotMethod" "ElectionBallotMethod" NOT NULL DEFAULT 'NOT_CONFIGURED',
  ADD COLUMN "ballotMethodIecResolutionReference" TEXT,
  ADD COLUMN "ballotMethodUniversityApprovalReference" TEXT,
  ADD COLUMN "ballotMethodUniversityApprovedAt" TIMESTAMP(3),
  ADD COLUMN "ballotMethodConfiguredAt" TIMESTAMP(3),
  ADD COLUMN "ballotMethodConfiguredBy" TEXT;

ALTER TABLE "ElectionCycle"
  ADD COLUMN "finalResultsResolutionReference" TEXT,
  ADD COLUMN "finalResultsAt" TIMESTAMP(3),
  ADD COLUMN "petitionsClosedAt" TIMESTAMP(3);

CREATE TABLE "ElectionTally" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "electionCycleId" TEXT NOT NULL,
  "results" JSONB NOT NULL,
  "eligibleVoterCount" INTEGER NOT NULL,
  "evidenceReference" TEXT NOT NULL,
  "iecResolutionReference" TEXT NOT NULL,
  "declaredAt" TIMESTAMP(3) NOT NULL,
  "declaredBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ElectionTally_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ElectionTally_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ElectionTally_electionCycleId_fkey" FOREIGN KEY ("electionCycleId") REFERENCES "ElectionCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ElectionTally_electionCycleId_key" ON "ElectionTally"("electionCycleId");
CREATE INDEX "ElectionTally_organizationId_declaredAt_idx" ON "ElectionTally"("organizationId","declaredAt");

CREATE TABLE "ElectionPetition" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "electionCycleId" TEXT NOT NULL,
  "filerMemberId" TEXT NOT NULL,
  "filerRole" TEXT NOT NULL,
  "grounds" TEXT NOT NULL,
  "evidenceReference" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'FILED',
  "decisionText" TEXT,
  "decisionResolutionReference" TEXT,
  "decidedAt" TIMESTAMP(3),
  "recordedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ElectionPetition_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ElectionPetition_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ElectionPetition_electionCycleId_fkey" FOREIGN KEY ("electionCycleId") REFERENCES "ElectionCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ElectionPetition_filerMemberId_fkey" FOREIGN KEY ("filerMemberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ElectionPetition_organizationId_electionCycleId_status_idx" ON "ElectionPetition"("organizationId","electionCycleId","status");
CREATE INDEX "ElectionPetition_filerMemberId_createdAt_idx" ON "ElectionPetition"("filerMemberId","createdAt");

CREATE TABLE "ElectionPetitionConflict" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "petitionId" TEXT NOT NULL,
  "commissionerId" TEXT NOT NULL,
  "declaration" TEXT NOT NULL,
  "reason" TEXT,
  "declaredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "declaredBy" TEXT NOT NULL,
  CONSTRAINT "ElectionPetitionConflict_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ElectionPetitionConflict_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ElectionPetitionConflict_petitionId_fkey" FOREIGN KEY ("petitionId") REFERENCES "ElectionPetition"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ElectionPetitionConflict_commissionerId_fkey" FOREIGN KEY ("commissionerId") REFERENCES "ElectoralCommissioner"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ElectionPetitionConflict_petitionId_commissionerId_key" ON "ElectionPetitionConflict"("petitionId","commissionerId");
CREATE INDEX "ElectionPetitionConflict_organizationId_petitionId_idx" ON "ElectionPetitionConflict"("organizationId","petitionId");
