CREATE TYPE "CmsMediaStatus" AS ENUM ('PENDING_UPLOAD', 'DRAFT', 'PUBLISHED', 'ARCHIVED', 'REJECTED');

CREATE TABLE "CmsMediaAsset" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "uploadedByUserId" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "altText" TEXT,
  "caption" TEXT,
  "credit" TEXT,
  "width" INTEGER,
  "height" INTEGER,
  "checksumSha256" TEXT,
  "stagingObjectKey" TEXT NOT NULL,
  "publicObjectKey" TEXT,
  "publicUrl" TEXT,
  "status" "CmsMediaStatus" NOT NULL DEFAULT 'PENDING_UPLOAD',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "verifiedAt" TIMESTAMP(3),
  "publishedAt" TIMESTAMP(3),
  "archivedAt" TIMESTAMP(3),
  CONSTRAINT "CmsMediaAsset_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CmsMediaAsset_stagingObjectKey_key" ON "CmsMediaAsset"("stagingObjectKey");
CREATE UNIQUE INDEX "CmsMediaAsset_publicObjectKey_key" ON "CmsMediaAsset"("publicObjectKey");
CREATE INDEX "CmsMediaAsset_organizationId_status_createdAt_idx" ON "CmsMediaAsset"("organizationId", "status", "createdAt");
CREATE INDEX "CmsMediaAsset_uploadedByUserId_createdAt_idx" ON "CmsMediaAsset"("uploadedByUserId", "createdAt");

ALTER TABLE "CmsMediaAsset"
  ADD CONSTRAINT "CmsMediaAsset_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "CmsMediaAsset_uploadedByUserId_fkey"
  FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
