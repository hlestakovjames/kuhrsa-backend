ALTER TABLE "ElectionCycle" ADD COLUMN "finalResultsResolutionReference" TEXT;
ALTER TABLE "PositionAssignment" ADD COLUMN "sourceElectionApplicationId" TEXT;
ALTER TABLE "PositionAssignment"
  ADD CONSTRAINT "PositionAssignment_sourceElectionApplicationId_fkey"
  FOREIGN KEY ("sourceElectionApplicationId") REFERENCES "ElectionApplication"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "PositionAssignment_sourceElectionApplicationId_idx"
  ON "PositionAssignment"("sourceElectionApplicationId");
