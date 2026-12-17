CREATE TYPE "PlatformFileStatus" AS ENUM ('PENDING_UPLOAD', 'READY', 'ARCHIVED', 'REJECTED');
CREATE TYPE "PlatformFileAccess" AS ENUM ('ORGANIZATION', 'RESTRICTED');

CREATE TABLE "PlatformFileAsset" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "uploadedByUserId" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "checksumSha256" TEXT,
  "objectKey" TEXT NOT NULL,
  "access" "PlatformFileAccess" NOT NULL DEFAULT 'RESTRICTED',
  "purpose" TEXT,
  "status" "PlatformFileStatus" NOT NULL DEFAULT 'PENDING_UPLOAD',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "verifiedAt" TIMESTAMP(3),
  "archivedAt" TIMESTAMP(3),
  CONSTRAINT "PlatformFileAsset_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlatformFileAsset_objectKey_key" ON "PlatformFileAsset"("objectKey");
CREATE INDEX "PlatformFileAsset_organizationId_status_createdAt_idx" ON "PlatformFileAsset"("organizationId", "status", "createdAt");
CREATE INDEX "PlatformFileAsset_organizationId_access_createdAt_idx" ON "PlatformFileAsset"("organizationId", "access", "createdAt");
CREATE INDEX "PlatformFileAsset_uploadedByUserId_createdAt_idx" ON "PlatformFileAsset"("uploadedByUserId", "createdAt");

ALTER TABLE "PlatformFileAsset"
  ADD CONSTRAINT "PlatformFileAsset_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PlatformFileAsset_uploadedByUserId_fkey"
  FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
