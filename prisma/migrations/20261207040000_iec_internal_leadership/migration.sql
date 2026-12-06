CREATE TYPE "IecInternalOffice" AS ENUM ('CHAIRPERSON', 'VICE_CHAIRPERSON', 'SECRETARY');

ALTER TABLE "ElectoralCommissioner"
  ADD COLUMN "office" "IecInternalOffice",
  ADD COLUMN "officeElectedAt" TIMESTAMP(3),
  ADD COLUMN "officeElectionReference" VARCHAR(160),
  ADD COLUMN "officeVotersPresent" INTEGER,
  ADD COLUMN "officeVotesFor" INTEGER,
  ADD COLUMN "officeVotesAgainst" INTEGER,
  ADD COLUMN "officeAbstentions" INTEGER;

-- One Commissioner may hold only one internal office, and each office may be filled once per IEC.
CREATE UNIQUE INDEX "ElectoralCommissioner_commissionId_office_key"
  ON "ElectoralCommissioner" ("commissionId", "office")
  WHERE "office" IS NOT NULL;

ALTER TABLE "ElectoralCommissioner"
  ADD CONSTRAINT "ElectoralCommissioner_internal_vote_totals_check"
  CHECK (
    ("office" IS NULL AND "officeElectedAt" IS NULL AND "officeElectionReference" IS NULL
      AND "officeVotersPresent" IS NULL AND "officeVotesFor" IS NULL
      AND "officeVotesAgainst" IS NULL AND "officeAbstentions" IS NULL)
    OR
    ("office" IS NOT NULL AND "officeElectedAt" IS NOT NULL AND "officeElectionReference" IS NOT NULL
      AND "officeVotersPresent" IS NOT NULL AND "officeVotersPresent" BETWEEN 1 AND 7
      AND "officeVotesFor" IS NOT NULL AND "officeVotesFor" >= 1
      AND "officeVotesAgainst" IS NOT NULL AND "officeVotesAgainst" >= 0
      AND "officeAbstentions" IS NOT NULL AND "officeAbstentions" >= 0
      AND "officeVotesFor" + "officeVotesAgainst" + "officeAbstentions" = "officeVotersPresent")
  );
