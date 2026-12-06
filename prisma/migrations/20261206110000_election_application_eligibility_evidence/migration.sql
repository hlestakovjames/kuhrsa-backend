ALTER TABLE "ElectionApplication"
  ADD COLUMN "eligibilityPolicyVersion" TEXT,
  ADD COLUMN "eligibilityEvaluatedAt" TIMESTAMP(3),
  ADD COLUMN "eligibilityReasonCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "runningMateEligibilityPolicyVersion" TEXT,
  ADD COLUMN "runningMateEligibilityEvaluatedAt" TIMESTAMP(3),
  ADD COLUMN "runningMateEligibilityReasonCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
