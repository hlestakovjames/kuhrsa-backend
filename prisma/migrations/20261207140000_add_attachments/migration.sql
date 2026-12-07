CREATE TYPE "AttachmentStatus" AS ENUM ('PENDING_UPLOAD', 'PENDING_SCAN', 'SCANNING', 'AVAILABLE', 'REJECTED', 'DELETED');
CREATE TYPE "AttachmentContextType" AS ENUM ('CAMPAIGN', 'MESSAGE', 'SUPPORT_CASE', 'FEEDBACK', 'GENERAL');
CREATE TABLE "Attachment" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "uploadedByUserId" TEXT NOT NULL,
  "contextType" "AttachmentContextType" NOT NULL,
  "contextId" TEXT,
  "objectKey" TEXT NOT NULL,
  "originalName" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "checksumSha256" TEXT,
  "status" "AttachmentStatus" NOT NULL DEFAULT 'PENDING_UPLOAD',
  "scanStatus" TEXT NOT NULL DEFAULT 'NOT_CONFIGURED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "uploadedAt" TIMESTAMP(3),
  "verifiedAt" TIMESTAMP(3),
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Attachment_objectKey_key" ON "Attachment"("objectKey");
CREATE INDEX "Attachment_organizationId_contextType_contextId_createdAt_idx" ON "Attachment"("organizationId", "contextType", "contextId", "createdAt");
CREATE INDEX "Attachment_organizationId_status_createdAt_idx" ON "Attachment"("organizationId", "status", "createdAt");
CREATE INDEX "Attachment_uploadedByUserId_createdAt_idx" ON "Attachment"("uploadedByUserId", "createdAt");
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
