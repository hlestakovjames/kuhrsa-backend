CREATE TYPE "ElectoralCommissionStatus" AS ENUM ('SETUP', 'AWAITING_GA_APPROVAL', 'ACTIVE', 'CLOSURE_PENDING', 'CLOSED');
CREATE TYPE "ElectoralCommissionerStatus" AS ENUM ('PROPOSED', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'REMOVED');

CREATE TABLE "ElectoralCommission" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "electionCycleId" TEXT NOT NULL,
  "status" "ElectoralCommissionStatus" NOT NULL DEFAULT 'SETUP',
  "invitationReference" TEXT NOT NULL,
  "invitationDate" TIMESTAMP(3) NOT NULL,
  "gaApprovalReference" TEXT,
  "gaApprovalDate" TIMESTAMP(3),
  "approvedAt" TIMESTAMP(3),
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ElectoralCommission_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ElectoralCommission_electionCycleId_key"
  ON "ElectoralCommission"("electionCycleId");
CREATE INDEX "ElectoralCommission_organizationId_status_idx"
  ON "ElectoralCommission"("organizationId", "status");

ALTER TABLE "ElectoralCommission"
  ADD CONSTRAINT "ElectoralCommission_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ElectoralCommission"
  ADD CONSTRAINT "ElectoralCommission_electionCycleId_fkey"
  FOREIGN KEY ("electionCycleId") REFERENCES "ElectionCycle"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ElectoralCommissioner" (
  "id" TEXT NOT NULL,
  "commissionId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "fullName" TEXT NOT NULL,
  "memberNumber" TEXT NOT NULL,
  "status" "ElectoralCommissionerStatus" NOT NULL DEFAULT 'PROPOSED',
  "gaDecisionReference" TEXT,
  "gaDecisionDate" TIMESTAMP(3),
  "gaDecisionReason" TEXT,
  "gaDecidedAt" TIMESTAMP(3),
  "gaDecidedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ElectoralCommissioner_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ElectoralCommissioner_commissionId_memberId_key"
  ON "ElectoralCommissioner"("commissionId", "memberId");
CREATE INDEX "ElectoralCommissioner_organizationId_status_idx"
  ON "ElectoralCommissioner"("organizationId", "status");
CREATE INDEX "ElectoralCommissioner_commissionId_status_idx"
  ON "ElectoralCommissioner"("commissionId", "status");
CREATE INDEX "ElectoralCommissioner_memberId_idx"
  ON "ElectoralCommissioner"("memberId");

ALTER TABLE "ElectoralCommissioner"
  ADD CONSTRAINT "ElectoralCommissioner_commissionId_fkey"
  FOREIGN KEY ("commissionId") REFERENCES "ElectoralCommission"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ElectoralCommissioner"
  ADD CONSTRAINT "ElectoralCommissioner_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ElectoralCommissioner"
  ADD CONSTRAINT "ElectoralCommissioner_memberId_fkey"
  FOREIGN KEY ("memberId") REFERENCES "Member"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Dedicated constitutional decision permissions.
INSERT INTO "Permission" ("id", "name", "code", "description", "createdAt", "updatedAt")
VALUES
  (md5(random()::text || clock_timestamp()::text), 'Elections Iec Setup', 'elections.iec.setup', 'Create and prepare a non-operational IEC workspace.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Iec Approval Record', 'elections.iec.approval.record', 'Record individual General Assembly approval decisions for IEC nominees.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Iec Commissioner', 'elections.iec.commissioner', 'Access Commissioner-only internal IEC decisions after GA approval.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Iec Close', 'elections.iec.close', 'Close the IEC after constitutional completion and final report.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Voters Roll Freeze', 'elections.voters.roll.freeze', 'Freeze the approved election voter roll as an IEC Commissioner.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Elections View', 'elections.elections.view', 'View election cycles and records.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Candidates Review', 'elections.candidates.review', 'Review candidate applications as an approved IEC Commissioner.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Candidates Approve', 'elections.candidates.approve', 'Approve candidate applications as an approved IEC Commissioner.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Eligibility Manage', 'elections.eligibility.manage', 'Manage election eligibility decisions as an approved IEC Commissioner.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Voters Manage', 'elections.voters.manage', 'Manage the election voter register as an approved IEC Commissioner.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Voting Manage', 'elections.voting.manage', 'Manage election voting controls as an approved IEC Commissioner.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (md5(random()::text || clock_timestamp()::text), 'Elections Results Finalize', 'elections.results.finalize', 'Finalize election results as an approved IEC Commissioner.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO UPDATE
SET "description" = EXCLUDED."description",
    "updatedAt" = CURRENT_TIMESTAMP;

-- System roles for individually authorised GA decision-makers and approved IEC Commissioners.
INSERT INTO "Role" ("id", "organizationId", "name", "code", "description", "isSystemRole", "createdAt", "updatedAt")
SELECT md5(random()::text || clock_timestamp()::text), o."id",
       'General Assembly Decision Authority', 'GENERAL_ASSEMBLY_DECISION_AUTHORITY',
       'Narrow authority to record General Assembly decisions; assigned only to explicitly authorised decision-makers.',
       TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Organization" o
ON CONFLICT ("organizationId", "code") DO UPDATE
SET "name" = EXCLUDED."name",
    "description" = EXCLUDED."description",
    "isSystemRole" = TRUE,
    "updatedAt" = CURRENT_TIMESTAMP;

INSERT INTO "Role" ("id", "organizationId", "name", "code", "description", "isSystemRole", "createdAt", "updatedAt")
SELECT md5(random()::text || clock_timestamp()::text), o."id",
       'IEC Commissioner', 'IEC_COMMISSIONER',
       'Automatically assigned only to verified members after all seven IEC nominees receive individual GA approval.',
       TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Organization" o
ON CONFLICT ("organizationId", "code") DO UPDATE
SET "name" = EXCLUDED."name",
    "description" = EXCLUDED."description",
    "isSystemRole" = TRUE,
    "updatedAt" = CURRENT_TIMESTAMP;

-- Remove constitutional decision grants from platform Administrator and Super Administrator roles.
DELETE FROM "RolePermission" rp
USING "Role" r, "Permission" p
WHERE rp."roleId" = r."id"
  AND rp."permissionId" = p."id"
  AND r."code" IN ('ADMINISTRATOR', 'SUPER_ADMINISTRATOR')
  AND p."code" IN (
    'elections.iec.approval.record',
    'elections.iec.commissioner',
    'elections.iec.close',
    'elections.candidates.review',
    'elections.candidates.approve',
    'elections.eligibility.manage',
    'elections.voters.manage',
    'elections.voters.roll.freeze',
    'elections.voting.manage',
    'elections.results.finalize'
  );

-- Both platform administration tiers may prepare the technical workspace.
INSERT INTO "RolePermission" ("id", "roleId", "permissionId", "grantedAt")
SELECT md5(random()::text || clock_timestamp()::text), r."id", p."id", CURRENT_TIMESTAMP
FROM "Role" r
JOIN "Permission" p ON p."code" = 'elections.iec.setup'
WHERE r."code" IN ('ADMINISTRATOR', 'SUPER_ADMINISTRATOR')
  AND r."isSystemRole" = TRUE
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

-- GA approval authority is isolated to the dedicated GA decision role.
INSERT INTO "RolePermission" ("id", "roleId", "permissionId", "grantedAt")
SELECT md5(random()::text || clock_timestamp()::text), r."id", p."id", CURRENT_TIMESTAMP
FROM "Role" r
JOIN "Permission" p ON p."code" IN ('elections.elections.view', 'elections.iec.approval.record')
WHERE r."code" = 'GENERAL_ASSEMBLY_DECISION_AUTHORITY'
  AND r."isSystemRole" = TRUE
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

-- Commissioner authority is isolated to the role assigned by the approval transaction.
INSERT INTO "RolePermission" ("id", "roleId", "permissionId", "grantedAt")
SELECT md5(random()::text || clock_timestamp()::text), r."id", p."id", CURRENT_TIMESTAMP
FROM "Role" r
JOIN "Permission" p ON p."code" = 'elections.iec.commissioner'
WHERE r."code" = 'IEC_COMMISSIONER'
  AND r."isSystemRole" = TRUE
ON CONFLICT ("roleId", "permissionId") DO NOTHING;


-- Election decision powers belong to the duly approved IEC, not platform administrators.
INSERT INTO "RolePermission" ("id", "roleId", "permissionId", "grantedAt")
SELECT md5(random()::text || clock_timestamp()::text), r."id", p."id", CURRENT_TIMESTAMP
FROM "Role" r
JOIN "Permission" p ON p."code" IN (
  'elections.elections.view',
  'elections.iec.commissioner',
  'elections.iec.close',
  'elections.candidates.review',
  'elections.candidates.approve',
  'elections.eligibility.manage',
  'elections.voters.manage',
  'elections.voters.roll.freeze',
  'elections.voting.manage',
  'elections.results.finalize'
)
WHERE r."code" = 'IEC_COMMISSIONER'
  AND r."isSystemRole" = TRUE
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
