CREATE TABLE "ElectionVoterRollSnapshot" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "electionCycleId" TEXT NOT NULL,
  "cutoffAt" TIMESTAMP(3) NOT NULL,
  "frozenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "approvedAt" TIMESTAMP(3) NOT NULL,
  "approvedBy" TEXT NOT NULL,
  "approvalReference" TEXT NOT NULL,
  "policyVersion" TEXT NOT NULL,
  "eligibleCount" INTEGER NOT NULL,
  "ineligibleCount" INTEGER NOT NULL,
  "snapshotHash" TEXT NOT NULL,
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ElectionVoterRollSnapshot_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ElectionVoterRollSnapshot_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ElectionVoterRollSnapshot_electionCycleId_fkey" FOREIGN KEY ("electionCycleId") REFERENCES "ElectionCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ElectionVoterRollSnapshot_electionCycleId_key" ON "ElectionVoterRollSnapshot"("electionCycleId");
CREATE INDEX "ElectionVoterRollSnapshot_organizationId_approvedAt_idx" ON "ElectionVoterRollSnapshot"("organizationId","approvedAt");

CREATE TABLE "ElectionEligibleVoter" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "snapshotId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "memberNumberSnapshot" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ElectionEligibleVoter_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ElectionEligibleVoter_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ElectionEligibleVoter_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "ElectionVoterRollSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ElectionEligibleVoter_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ElectionEligibleVoter_snapshotId_memberId_key" ON "ElectionEligibleVoter"("snapshotId","memberId");
CREATE INDEX "ElectionEligibleVoter_organizationId_memberId_idx" ON "ElectionEligibleVoter"("organizationId","memberId");
