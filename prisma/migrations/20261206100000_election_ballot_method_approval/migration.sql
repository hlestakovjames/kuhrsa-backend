ALTER TABLE "ElectionCycle"
  ADD COLUMN "ballotMethodIecResolutionReference" TEXT,
  ADD COLUMN "ballotMethodUniversityApprovalReference" TEXT,
  ADD COLUMN "ballotMethodUniversityApprovedAt" TIMESTAMP(3),
  ADD COLUMN "ballotMethodConfiguredAt" TIMESTAMP(3),
  ADD COLUMN "ballotMethodConfiguredBy" TEXT;
