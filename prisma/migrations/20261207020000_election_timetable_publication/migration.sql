CREATE TYPE "ElectionPublicationStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'WITHDRAWN');

CREATE TABLE "ElectionPublication" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "electionCycleId" TEXT NOT NULL,
  "status" "ElectionPublicationStatus" NOT NULL DEFAULT 'DRAFT',
  "headline" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "details" TEXT NOT NULL,
  "timetable" TEXT NOT NULL,
  "nominationGuidance" TEXT NOT NULL,
  "candidateInformation" TEXT NOT NULL,
  "helpContact" TEXT NOT NULL,
  "visibleFrom" TIMESTAMP(3) NOT NULL,
  "publicationApprovalReference" TEXT,
  "publicationApprovedAt" TIMESTAMP(3),
  "createdBy" TEXT NOT NULL,
  "publishedBy" TEXT,
  "publishedAt" TIMESTAMP(3),
  "withdrawnAt" TIMESTAMP(3),
  "withdrawalReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ElectionPublication_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ElectionPublication_electionCycleId_key"
  ON "ElectionPublication"("electionCycleId");
CREATE INDEX "ElectionPublication_organizationId_status_visibleFrom_idx"
  ON "ElectionPublication"("organizationId", "status", "visibleFrom");
CREATE INDEX "ElectionPublication_electionCycleId_status_idx"
  ON "ElectionPublication"("electionCycleId", "status");

ALTER TABLE "ElectionPublication"
  ADD CONSTRAINT "ElectionPublication_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ElectionPublication"
  ADD CONSTRAINT "ElectionPublication_electionCycleId_fkey"
  FOREIGN KEY ("electionCycleId") REFERENCES "ElectionCycle"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;


-- Make the publication permissions available immediately after migration.
-- The canonical seed also contains these definitions; this migration keeps
-- existing production installations from requiring a full database reseed.
INSERT INTO "Permission" ("id", "name", "code", "description", "createdAt", "updatedAt")
VALUES
  (md5(random()::text || clock_timestamp()::text), 'Elections Publications View', 'elections.publications.view', 'View election notice publication records.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Publications Create', 'elections.publications.create', 'Prepare election notices for publication.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Publications Update', 'elections.publications.update', 'Update unpublished election notice drafts.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Publications Publish', 'elections.publications.publish', 'Publish approved election notices to members.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Publications Withdraw', 'elections.publications.withdraw', 'Withdraw a published election notice with a recorded reason.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO UPDATE
SET "description" = EXCLUDED."description",
    "updatedAt" = CURRENT_TIMESTAMP;

INSERT INTO "RolePermission" ("id", "roleId", "permissionId", "grantedAt")
SELECT
  md5(random()::text || clock_timestamp()::text),
  role_record."id",
  permission_record."id",
  CURRENT_TIMESTAMP
FROM "Role" AS role_record
CROSS JOIN "Permission" AS permission_record
WHERE role_record."code" IN ('SUPER_ADMINISTRATOR', 'ADMINISTRATOR')
  AND role_record."isSystemRole" = TRUE
  AND permission_record."code" IN (
    'elections.publications.view',
    'elections.publications.create',
    'elections.publications.update',
    'elections.publications.publish',
    'elections.publications.withdraw'
  )
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
