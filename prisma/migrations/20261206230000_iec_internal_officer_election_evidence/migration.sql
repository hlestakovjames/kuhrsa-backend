CREATE TABLE "IecOfficerElection" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "commissionId" TEXT NOT NULL,
  "office" "ElectoralCommissionerOffice" NOT NULL,
  "selectedCommissionerId" TEXT NOT NULL,
  "electionDate" TIMESTAMP(3) NOT NULL,
  "resolutionReference" TEXT NOT NULL,
  "votersPresent" INTEGER NOT NULL,
  "votesFor" INTEGER NOT NULL,
  "votesAgainst" INTEGER NOT NULL,
  "abstentions" INTEGER NOT NULL,
  "recordedBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IecOfficerElection_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "IecOfficerElection_commissionId_fkey" FOREIGN KEY ("commissionId") REFERENCES "ElectoralCommission"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "IecOfficerElection_selectedCommissionerId_fkey" FOREIGN KEY ("selectedCommissionerId") REFERENCES "ElectoralCommissioner"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "IecOfficerElection_commissionId_office_key" ON "IecOfficerElection"("commissionId","office");
CREATE UNIQUE INDEX "IecOfficerElection_commissionId_selectedCommissionerId_key" ON "IecOfficerElection"("commissionId","selectedCommissionerId");
CREATE INDEX "IecOfficerElection_organizationId_electionDate_idx" ON "IecOfficerElection"("organizationId","electionDate");
