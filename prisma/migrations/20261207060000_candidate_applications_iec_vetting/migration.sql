CREATE TYPE "PositionSelectionMethod" AS ENUM ('UNCLASSIFIED', 'ELECTIVE', 'APPOINTED');

ALTER TABLE "Position"
  ADD COLUMN "selectionMethod" "PositionSelectionMethod" NOT NULL DEFAULT 'UNCLASSIFIED',
  ADD COLUMN "operationallyEnabled" BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX "Position_selectionMethod_operationallyEnabled_idx"
  ON "Position"("selectionMethod", "operationallyEnabled");

UPDATE "Position"
SET
  "selectionMethod" = 'ELECTIVE',
  "operationallyEnabled" = TRUE,
  "isExecutive" = TRUE,
  "name" = CASE "code"
    WHEN 'TREASURER' THEN 'Finance Director'
    WHEN 'PUBLICITY_SECRETARY' THEN 'Public Relations Officer'
    WHEN 'LEGAL_AFFAIRS_OFFICER' THEN 'Legal Affairs Secretary'
    ELSE "name"
  END
WHERE "code" IN (
  'CHAIRPERSON',
  'VICE_CHAIRPERSON',
  'SECRETARY_GENERAL',
  'TREASURER',
  'PUBLICITY_SECRETARY',
  'LEGAL_AFFAIRS_OFFICER'
);

UPDATE "Position"
SET "selectionMethod" = 'ELECTIVE', "operationallyEnabled" = TRUE, "isExecutive" = TRUE
WHERE "code" = 'MEMBERSHIP_WELFARE_DIRECTOR';

UPDATE "Position"
SET "selectionMethod" = 'APPOINTED', "operationallyEnabled" = TRUE, "isExecutive" = TRUE
WHERE "code" IN (
  'LEGAL_REPRESENTATIVE_YEAR_1',
  'LEGAL_REPRESENTATIVE_YEAR_2',
  'LEGAL_REPRESENTATIVE_YEAR_3',
  'LEGAL_REPRESENTATIVE_YEAR_4',
  'ICT_MANAGER'
);

INSERT INTO "Position" (
  "id", "organizationId", "name", "code", "description", "status",
  "isExecutive", "selectionMethod", "operationallyEnabled", "createdAt", "updatedAt"
)
SELECT
  md5(random()::text || clock_timestamp()::text),
  o."id",
  'Membership and Welfare Director',
  'MEMBERSHIP_WELFARE_DIRECTOR',
  'Leads member welfare, engagement, and membership support.',
  'ACTIVE',
  TRUE,
  'ELECTIVE',
  TRUE,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Organization" o
WHERE o."code" = 'KUHRSA'
ON CONFLICT ("organizationId", "code") DO UPDATE
SET
  "name" = EXCLUDED."name",
  "description" = EXCLUDED."description",
  "status" = 'ACTIVE',
  "isExecutive" = TRUE,
  "selectionMethod" = 'ELECTIVE',
  "operationallyEnabled" = TRUE,
  "updatedAt" = CURRENT_TIMESTAMP;

CREATE TYPE "ElectionApplicationStatus" AS ENUM (
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'CLARIFICATION_REQUIRED',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN'
);

CREATE TABLE "ElectionApplication" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "electionCycleId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "positionId" TEXT NOT NULL,
  "runningMateMemberId" TEXT,
  "statement" TEXT,
  "status" "ElectionApplicationStatus" NOT NULL DEFAULT 'DRAFT',
  "submittedAt" TIMESTAMP(3),
  "reviewedAt" TIMESTAMP(3),
  "reviewedBy" TEXT,
  "reviewReason" TEXT,
  "eligibilityPolicyVersion" TEXT,
  "eligibilityEvaluatedAt" TIMESTAMP(3),
  "eligibilityReasonCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "runningMateEligibilityPolicyVersion" TEXT,
  "runningMateEligibilityEvaluatedAt" TIMESTAMP(3),
  "runningMateEligibilityReasonCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ElectionApplication_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ElectionApplication_member_not_running_mate_check"
    CHECK ("runningMateMemberId" IS NULL OR "runningMateMemberId" <> "memberId")
);

CREATE UNIQUE INDEX "ElectionApplication_electionCycleId_memberId_positionId_key"
  ON "ElectionApplication"("electionCycleId", "memberId", "positionId");
CREATE UNIQUE INDEX "ElectionApplication_electionCycleId_runningMateMemberId_key"
  ON "ElectionApplication"("electionCycleId", "runningMateMemberId")
  WHERE "runningMateMemberId" IS NOT NULL;
CREATE INDEX "ElectionApplication_organizationId_electionCycleId_status_idx"
  ON "ElectionApplication"("organizationId", "electionCycleId", "status");
CREATE INDEX "ElectionApplication_memberId_idx"
  ON "ElectionApplication"("memberId");
CREATE INDEX "ElectionApplication_positionId_idx"
  ON "ElectionApplication"("positionId");
CREATE INDEX "ElectionApplication_runningMateMemberId_idx"
  ON "ElectionApplication"("runningMateMemberId");

ALTER TABLE "ElectionApplication"
  ADD CONSTRAINT "ElectionApplication_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ElectionApplication_electionCycleId_fkey"
  FOREIGN KEY ("electionCycleId") REFERENCES "ElectionCycle"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ElectionApplication_memberId_fkey"
  FOREIGN KEY ("memberId") REFERENCES "Member"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ElectionApplication_runningMateMemberId_fkey"
  FOREIGN KEY ("runningMateMemberId") REFERENCES "Member"("id")
  ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "ElectionApplication_positionId_fkey"
  FOREIGN KEY ("positionId") REFERENCES "Position"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

