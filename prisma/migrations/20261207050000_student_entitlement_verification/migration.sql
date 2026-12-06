CREATE TYPE "StudentEntitlementStatus" AS ENUM ('UNVERIFIED', 'VERIFIED', 'LIMIT_REACHED', 'NOT_APPLICABLE');

ALTER TABLE "Member"
  ADD COLUMN "studentEntitlementStatus" "StudentEntitlementStatus" NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN "studentEntitlementEvidenceReference" TEXT,
  ADD COLUMN "studentEntitlementVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "studentEntitlementVerifiedBy" TEXT,
  ADD COLUMN "studentEntitlementVerificationNotes" TEXT;

ALTER TABLE "Member"
  ADD CONSTRAINT "Member_student_entitlement_verification_check"
  CHECK (
    "studentEntitlementStatus" <> 'VERIFIED'
    OR (
      "category" = 'STUDENT'
      AND "studentEntitlementEvidenceReference" IS NOT NULL
      AND length(trim("studentEntitlementEvidenceReference")) > 0
      AND "studentEntitlementVerifiedAt" IS NOT NULL
      AND "studentEntitlementVerifiedBy" IS NOT NULL
      AND length(trim("studentEntitlementVerifiedBy")) > 0
    )
  );

CREATE INDEX "Member_studentEntitlementStatus_idx"
  ON "Member" ("studentEntitlementStatus");
