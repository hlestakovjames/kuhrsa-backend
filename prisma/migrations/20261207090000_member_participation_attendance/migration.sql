CREATE TYPE "AttendanceSourceType" AS ENUM ('EVENT', 'ACTIVITY');
CREATE TYPE "AttendanceSessionStatus" AS ENUM ('DRAFT', 'OPEN', 'CLOSED', 'CANCELLED');
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT');
CREATE TYPE "AttendanceExcuseStatus" AS ENUM ('NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "AttendanceSession" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "sourceType" "AttendanceSourceType" NOT NULL,
  "sourceId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "status" "AttendanceSessionStatus" NOT NULL DEFAULT 'DRAFT',
  "requiredForCandidacy" BOOLEAN NOT NULL DEFAULT true,
  "createdBy" TEXT NOT NULL,
  "closedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AttendanceSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AttendanceRecord" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "status" "AttendanceStatus" NOT NULL,
  "excuseStatus" "AttendanceExcuseStatus" NOT NULL DEFAULT 'NOT_REQUIRED',
  "excuseReason" TEXT,
  "excuseEvidenceReference" TEXT,
  "excuseReviewedBy" TEXT,
  "excuseReviewedAt" TIMESTAMP(3),
  "recordedBy" TEXT NOT NULL,
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AttendanceRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AttendanceSession_organizationId_sourceType_sourceId_key"
  ON "AttendanceSession"("organizationId", "sourceType", "sourceId");
CREATE INDEX "AttendanceSession_organizationId_status_startsAt_idx"
  ON "AttendanceSession"("organizationId", "status", "startsAt");
CREATE INDEX "AttendanceSession_organizationId_requiredForCandidacy_startsAt_idx"
  ON "AttendanceSession"("organizationId", "requiredForCandidacy", "startsAt");
CREATE UNIQUE INDEX "AttendanceRecord_sessionId_memberId_key"
  ON "AttendanceRecord"("sessionId", "memberId");
CREATE INDEX "AttendanceRecord_organizationId_memberId_recordedAt_idx"
  ON "AttendanceRecord"("organizationId", "memberId", "recordedAt");
CREATE INDEX "AttendanceRecord_sessionId_status_excuseStatus_idx"
  ON "AttendanceRecord"("sessionId", "status", "excuseStatus");

ALTER TABLE "AttendanceSession"
  ADD CONSTRAINT "AttendanceSession_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AttendanceRecord"
  ADD CONSTRAINT "AttendanceRecord_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "AttendanceRecord_sessionId_fkey"
  FOREIGN KEY ("sessionId") REFERENCES "AttendanceSession"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "AttendanceRecord_memberId_fkey"
  FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
