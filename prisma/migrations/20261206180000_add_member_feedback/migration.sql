-- CreateEnum
CREATE TYPE "MemberFeedbackCategory" AS ENUM ('GENERAL', 'MEMBERSHIP', 'EVENTS', 'FINANCE', 'COMMUNICATION', 'TECHNICAL', 'OTHER');

-- CreateEnum
CREATE TYPE "MemberFeedbackStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'RESPONDED', 'RESOLVED', 'CLOSED');

-- CreateTable
CREATE TABLE "MemberFeedback" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "category" "MemberFeedbackCategory" NOT NULL,
    "status" "MemberFeedbackStatus" NOT NULL DEFAULT 'SUBMITTED',
    "staffResponse" TEXT,
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MemberFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MemberFeedback_reference_key" ON "MemberFeedback"("reference");
CREATE INDEX "MemberFeedback_organizationId_status_createdAt_idx" ON "MemberFeedback"("organizationId", "status", "createdAt");
CREATE INDEX "MemberFeedback_organizationId_category_createdAt_idx" ON "MemberFeedback"("organizationId", "category", "createdAt");
CREATE INDEX "MemberFeedback_memberId_createdAt_idx" ON "MemberFeedback"("memberId", "createdAt");

-- AddForeignKey
ALTER TABLE "MemberFeedback" ADD CONSTRAINT "MemberFeedback_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MemberFeedback" ADD CONSTRAINT "MemberFeedback_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
