CREATE TYPE "AppointmentNominationStatus" AS ENUM ('RECOMMENDED','GA_APPROVED','GA_REJECTED','APPOINTED','OATH_COMPLETED','WITHDRAWN');

CREATE TABLE "AppointmentNomination" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "positionId" TEXT NOT NULL,
  "termId" TEXT NOT NULL,
  "status" "AppointmentNominationStatus" NOT NULL DEFAULT 'RECOMMENDED',
  "executiveBoardResolutionReference" TEXT NOT NULL,
  "competenceEvidenceReference" TEXT,
  "diversityConsiderationNote" TEXT,
  "recommendedByUserId" TEXT NOT NULL,
  "recommendedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "gaResolutionReference" TEXT,
  "gaResolutionDate" TIMESTAMP(3),
  "gaApprovedByUserId" TEXT,
  "gaDecisionAt" TIMESTAMP(3),
  "rejectionReason" TEXT,
  "constitutionalAuthorityReference" TEXT,
  "appointmentLetterReference" TEXT,
  "appointedByUserId" TEXT,
  "appointedAt" TIMESTAMP(3),
  "oathEvidenceReference" TEXT,
  "declarationEvidenceReference" TEXT,
  "oathRecordedByUserId" TEXT,
  "oathCompletedAt" TIMESTAMP(3),
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AppointmentNomination_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "PositionAssignment" ADD COLUMN "appointmentNominationId" TEXT;
CREATE UNIQUE INDEX "PositionAssignment_appointmentNominationId_key" ON "PositionAssignment"("appointmentNominationId");
CREATE INDEX "AppointmentNomination_organizationId_idx" ON "AppointmentNomination"("organizationId");
CREATE INDEX "AppointmentNomination_memberId_idx" ON "AppointmentNomination"("memberId");
CREATE INDEX "AppointmentNomination_positionId_idx" ON "AppointmentNomination"("positionId");
CREATE INDEX "AppointmentNomination_termId_idx" ON "AppointmentNomination"("termId");
CREATE INDEX "AppointmentNomination_status_idx" ON "AppointmentNomination"("status");
CREATE INDEX "AppointmentNomination_recommendedAt_idx" ON "AppointmentNomination"("recommendedAt");
CREATE UNIQUE INDEX "AppointmentNomination_one_live_position_per_term_key" ON "AppointmentNomination"("organizationId", "positionId", "termId") WHERE "status" IN ('RECOMMENDED', 'GA_APPROVED', 'APPOINTED', 'OATH_COMPLETED');

ALTER TABLE "AppointmentNomination" ADD CONSTRAINT "AppointmentNomination_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AppointmentNomination" ADD CONSTRAINT "AppointmentNomination_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AppointmentNomination" ADD CONSTRAINT "AppointmentNomination_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "Position"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AppointmentNomination" ADD CONSTRAINT "AppointmentNomination_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PositionAssignment" ADD CONSTRAINT "PositionAssignment_appointmentNominationId_fkey" FOREIGN KEY ("appointmentNominationId") REFERENCES "AppointmentNomination"("id") ON DELETE SET NULL ON UPDATE CASCADE;
