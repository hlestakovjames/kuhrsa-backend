CREATE TYPE "ServiceAccessClassification" AS ENUM ('PUBLIC', 'ACCOUNT_SUPPORT', 'LIMITED_FORMER_MEMBER', 'CURRENT_MEMBER', 'STAFF_ONLY');
CREATE TYPE "MemberServiceRequestStatus" AS ENUM ('SUBMITTED', 'RECEIVED', 'IN_REVIEW', 'IN_PROGRESS', 'WAITING_FOR_MEMBER', 'WAITING_FOR_EXTERNAL_PARTY', 'RESOLVED', 'REJECTED', 'WITHDRAWN', 'CLOSED');

CREATE TABLE "MemberServiceDefinition" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "accessClassification" "ServiceAccessClassification" NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MemberServiceDefinition_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MemberServiceRequest" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "serviceDefinitionId" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "status" "MemberServiceRequestStatus" NOT NULL DEFAULT 'SUBMITTED',
  "latestMemberVisibleResponse" TEXT,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MemberServiceRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MemberServiceRequestActivity" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "actorUserId" TEXT,
  "message" TEXT NOT NULL,
  "isMemberVisible" BOOLEAN NOT NULL DEFAULT false,
  "fromStatus" "MemberServiceRequestStatus",
  "toStatus" "MemberServiceRequestStatus",
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MemberServiceRequestActivity_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MemberServiceDefinition_organizationId_code_key" ON "MemberServiceDefinition"("organizationId", "code");
CREATE INDEX "MemberServiceDefinition_organizationId_enabled_sortOrder_idx" ON "MemberServiceDefinition"("organizationId", "enabled", "sortOrder");
CREATE INDEX "MemberServiceDefinition_accessClassification_idx" ON "MemberServiceDefinition"("accessClassification");
CREATE UNIQUE INDEX "MemberServiceRequest_organizationId_reference_key" ON "MemberServiceRequest"("organizationId", "reference");
CREATE UNIQUE INDEX "MemberServiceRequest_memberId_idempotencyKey_key" ON "MemberServiceRequest"("memberId", "idempotencyKey");
CREATE INDEX "MemberServiceRequest_organizationId_status_submittedAt_idx" ON "MemberServiceRequest"("organizationId", "status", "submittedAt");
CREATE INDEX "MemberServiceRequest_memberId_submittedAt_idx" ON "MemberServiceRequest"("memberId", "submittedAt");
CREATE INDEX "MemberServiceRequest_serviceDefinitionId_idx" ON "MemberServiceRequest"("serviceDefinitionId");
CREATE INDEX "MemberServiceRequestActivity_requestId_createdAt_idx" ON "MemberServiceRequestActivity"("requestId", "createdAt");
CREATE INDEX "MemberServiceRequestActivity_actorUserId_idx" ON "MemberServiceRequestActivity"("actorUserId");

ALTER TABLE "MemberServiceDefinition" ADD CONSTRAINT "MemberServiceDefinition_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MemberServiceRequest" ADD CONSTRAINT "MemberServiceRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MemberServiceRequest" ADD CONSTRAINT "MemberServiceRequest_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MemberServiceRequest" ADD CONSTRAINT "MemberServiceRequest_serviceDefinitionId_fkey" FOREIGN KEY ("serviceDefinitionId") REFERENCES "MemberServiceDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberServiceRequestActivity" ADD CONSTRAINT "MemberServiceRequestActivity_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "MemberServiceRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
