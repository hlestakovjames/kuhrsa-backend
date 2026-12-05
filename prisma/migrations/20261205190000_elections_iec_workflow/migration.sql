CREATE TYPE "ElectionCycleStatus" AS ENUM ('DRAFT','ANNOUNCED','NOMINATIONS_OPEN','VETTING','CAMPAIGN','VOTING','TALLY_PENDING','PETITIONS','FINAL_RESULTS','OATH_PENDING','ASSUMED','CLOSED','CANCELLED');
CREATE TYPE "ElectoralCommissionStatus" AS ENUM ('SETUP','AWAITING_GA_APPROVAL','ACTIVE','CLOSURE_PENDING','CLOSED');
CREATE TYPE "ElectoralCommissionerStatus" AS ENUM ('PROPOSED','APPROVED','WITHDRAWN','REMOVED');
CREATE TYPE "ElectoralCommissionerOffice" AS ENUM ('CHAIRPERSON','VICE_CHAIRPERSON','SECRETARY');
CREATE TYPE "ElectionApplicationStatus" AS ENUM ('DRAFT','SUBMITTED','UNDER_REVIEW','CLARIFICATION_REQUIRED','APPROVED','REJECTED','WITHDRAWN');
CREATE TYPE "ElectionBallotMethod" AS ENUM ('NOT_CONFIGURED','PHYSICAL','ELECTRONIC');

CREATE TABLE "ElectionCycle" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "status" "ElectionCycleStatus" NOT NULL DEFAULT 'DRAFT',
  "nominationsOpenAt" TIMESTAMP(3),
  "nominationsCloseAt" TIMESTAMP(3),
  "campaignStartsAt" TIMESTAMP(3),
  "campaignEndsAt" TIMESTAMP(3),
  "votingStartsAt" TIMESTAMP(3),
  "votingEndsAt" TIMESTAMP(3),
  "ballotMethod" "ElectionBallotMethod" NOT NULL DEFAULT 'NOT_CONFIGURED',
  "universityApprovalReference" TEXT,
  "universityApprovalAt" TIMESTAMP(3),
  "finalResultsAt" TIMESTAMP(3),
  "petitionsClosedAt" TIMESTAMP(3),
  "oathCompletedAt" TIMESTAMP(3),
  "assumedAt" TIMESTAMP(3),
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ElectionCycle_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ElectionCycle_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ElectionCycle_organizationId_code_key" ON "ElectionCycle"("organizationId","code");
CREATE INDEX "ElectionCycle_organizationId_status_idx" ON "ElectionCycle"("organizationId","status");
CREATE INDEX "ElectionCycle_nominationsOpenAt_nominationsCloseAt_idx" ON "ElectionCycle"("nominationsOpenAt","nominationsCloseAt");

CREATE TABLE "ElectoralCommission" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "electionCycleId" TEXT NOT NULL,
  "status" "ElectoralCommissionStatus" NOT NULL DEFAULT 'SETUP',
  "invitationReference" TEXT,
  "invitationDate" TIMESTAMP(3),
  "gaApprovalReference" TEXT,
  "gaApprovalDate" TIMESTAMP(3),
  "approvedAt" TIMESTAMP(3),
  "closureReportReference" TEXT,
  "closedAt" TIMESTAMP(3),
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ElectoralCommission_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ElectoralCommission_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ElectoralCommission_electionCycleId_fkey" FOREIGN KEY ("electionCycleId") REFERENCES "ElectionCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ElectoralCommission_electionCycleId_key" ON "ElectoralCommission"("electionCycleId");
CREATE INDEX "ElectoralCommission_organizationId_status_idx" ON "ElectoralCommission"("organizationId","status");

CREATE TABLE "ElectoralCommissioner" (
  "id" TEXT NOT NULL,
  "commissionId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "memberId" TEXT,
  "fullName" TEXT NOT NULL,
  "email" TEXT,
  "status" "ElectoralCommissionerStatus" NOT NULL DEFAULT 'PROPOSED',
  "office" "ElectoralCommissionerOffice",
  "officeElectedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ElectoralCommissioner_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ElectoralCommissioner_commissionId_fkey" FOREIGN KEY ("commissionId") REFERENCES "ElectoralCommission"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ElectoralCommissioner_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ElectoralCommissioner_commissionId_office_key" ON "ElectoralCommissioner"("commissionId","office");
CREATE INDEX "ElectoralCommissioner_commissionId_status_idx" ON "ElectoralCommissioner"("commissionId","status");
CREATE INDEX "ElectoralCommissioner_organizationId_idx" ON "ElectoralCommissioner"("organizationId");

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
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ElectionApplication_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ElectionApplication_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ElectionApplication_electionCycleId_fkey" FOREIGN KEY ("electionCycleId") REFERENCES "ElectionCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ElectionApplication_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ElectionApplication_runningMateMemberId_fkey" FOREIGN KEY ("runningMateMemberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ElectionApplication_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "Position"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ElectionApplication_electionCycleId_memberId_positionId_key" ON "ElectionApplication"("electionCycleId","memberId","positionId");
CREATE INDEX "ElectionApplication_organizationId_electionCycleId_status_idx" ON "ElectionApplication"("organizationId","electionCycleId","status");
CREATE INDEX "ElectionApplication_memberId_idx" ON "ElectionApplication"("memberId");
CREATE INDEX "ElectionApplication_positionId_idx" ON "ElectionApplication"("positionId");

CREATE TYPE "StudentEntitlementStatus" AS ENUM ('UNVERIFIED','VERIFIED','LIMIT_REACHED');
CREATE TYPE "PositionSelectionMethod" AS ENUM ('ELECTIVE','NON_ELECTIVE','UNCLASSIFIED');
ALTER TABLE "Member" ADD COLUMN "studentEntitlementStatus" "StudentEntitlementStatus" NOT NULL DEFAULT 'UNVERIFIED';
ALTER TABLE "Position" ADD COLUMN "selectionMethod" "PositionSelectionMethod" NOT NULL DEFAULT 'UNCLASSIFIED';

ALTER TABLE "Member" ADD COLUMN "studentEntitlementEvidenceReference" TEXT;
ALTER TABLE "Member" ADD COLUMN "studentEntitlementVerifiedAt" TIMESTAMP(3);
ALTER TABLE "Member" ADD COLUMN "studentEntitlementVerifiedBy" TEXT;

-- Retire legacy deputy position definitions without deleting historical assignments.
UPDATE "Position"
SET "status" = 'INACTIVE', "selectionMethod" = 'UNCLASSIFIED', "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" IN (
  'DEPUTY_SECRETARY_GENERAL',
  'DEPUTY_TREASURER',
  'DEPUTY_PUBLICITY_SECRETARY',
  'DEPUTY_ORGANIZING_SECRETARY'
);

ALTER TABLE "ElectoralCommissioner" ADD COLUMN "officeElectionReference" TEXT;
