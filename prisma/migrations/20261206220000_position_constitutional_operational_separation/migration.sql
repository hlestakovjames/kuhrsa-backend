CREATE TYPE "PositionConstitutionalBasis" AS ENUM (
  'CONSTITUTIONALLY_LISTED',
  'GA_ESTABLISHMENT_REQUIRED',
  'UNVERIFIED'
);

ALTER TABLE "Position"
  ADD COLUMN "constitutionalBasis" "PositionConstitutionalBasis" NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN "constitutionalReference" TEXT,
  ADD COLUMN "establishmentResolutionReference" TEXT,
  ADD COLUMN "establishmentResolutionDate" TIMESTAMP(3),
  ADD COLUMN "operationallyEnabled" BOOLEAN NOT NULL DEFAULT false;

-- Backfill only offices whose constitutional classification is grounded in the
-- currently reviewed Constitution and approved operational catalogue.
UPDATE "Position"
SET "constitutionalBasis" = 'CONSTITUTIONALLY_LISTED',
    "constitutionalReference" = 'KUHRSA Constitution, Article VII 7.2 and Article VIII 8.1',
    "operationallyEnabled" = ("status" = 'ACTIVE')
WHERE "code" IN (
  'CHAIRPERSON','VICE_CHAIRPERSON','SECRETARY_GENERAL','TREASURER',
  'PUBLICITY_SECRETARY','LEGAL_AFFAIRS_OFFICER','MEMBERSHIP_WELFARE_DIRECTOR',
  'ACADEMIC_RESEARCH_DIRECTOR','SPORTS_CULTURE_TALENT_DIRECTOR'
);

-- The five appointed offices are not represented as constitutionally listed
-- posts by this migration. Their GA establishment evidence remains outstanding.
UPDATE "Position"
SET "constitutionalBasis" = 'GA_ESTABLISHMENT_REQUIRED',
    "operationallyEnabled" = ("status" = 'ACTIVE')
WHERE "code" IN (
  'LEGAL_REPRESENTATIVE_YEAR_1','LEGAL_REPRESENTATIVE_YEAR_2',
  'LEGAL_REPRESENTATIVE_YEAR_3','LEGAL_REPRESENTATIVE_YEAR_4','ICT_MANAGER'
);

-- These two constitutional elective offices are recognised but are not
-- currently enabled in the operational catalogue.
UPDATE "Position"
SET "status" = 'INACTIVE',
    "operationallyEnabled" = false
WHERE "code" IN ('ACADEMIC_RESEARCH_DIRECTOR','SPORTS_CULTURE_TALENT_DIRECTOR');

CREATE INDEX "Position_constitutionalBasis_idx" ON "Position"("constitutionalBasis");
CREATE INDEX "Position_operationallyEnabled_idx" ON "Position"("operationallyEnabled");
