CREATE TABLE "VoterRollSnapshot" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "electionCycleId" TEXT NOT NULL,
  "cutoffAt" TIMESTAMP(3) NOT NULL,
  "frozenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "approvedAt" TIMESTAMP(3) NOT NULL,
  "approvalReference" VARCHAR(180) NOT NULL,
  "approvedBy" TEXT NOT NULL,
  "policyVersion" VARCHAR(100) NOT NULL,
  "eligibleCount" INTEGER NOT NULL,
  "ineligibleCount" INTEGER NOT NULL,
  "snapshotHash" VARCHAR(64) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VoterRollSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VoterRollSnapshot_electionCycleId_key"
  ON "VoterRollSnapshot"("electionCycleId");
CREATE INDEX "VoterRollSnapshot_organizationId_approvedAt_idx"
  ON "VoterRollSnapshot"("organizationId", "approvedAt");

ALTER TABLE "VoterRollSnapshot"
  ADD CONSTRAINT "VoterRollSnapshot_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "VoterRollSnapshot_electionCycleId_fkey"
  FOREIGN KEY ("electionCycleId") REFERENCES "ElectionCycle"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "VoterRollEntry" (
  "id" TEXT NOT NULL,
  "snapshotId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "memberNumber" TEXT NOT NULL,
  "eligible" BOOLEAN NOT NULL,
  "reasonCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "evaluatedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VoterRollEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VoterRollEntry_snapshotId_memberId_key"
  ON "VoterRollEntry"("snapshotId", "memberId");
CREATE INDEX "VoterRollEntry_organizationId_memberNumber_idx"
  ON "VoterRollEntry"("organizationId", "memberNumber");
CREATE INDEX "VoterRollEntry_snapshotId_eligible_idx"
  ON "VoterRollEntry"("snapshotId", "eligible");

ALTER TABLE "VoterRollEntry"
  ADD CONSTRAINT "VoterRollEntry_snapshotId_fkey"
  FOREIGN KEY ("snapshotId") REFERENCES "VoterRollSnapshot"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "VoterRollEntry_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "VoterRollEntry_memberId_fkey"
  FOREIGN KEY ("memberId") REFERENCES "Member"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
