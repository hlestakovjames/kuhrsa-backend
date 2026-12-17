ALTER TABLE "CmsMediaAsset"
  ADD COLUMN "rightsHolder" TEXT,
  ADD COLUMN "license" TEXT,
  ADD COLUMN "sourceUrl" TEXT,
  ADD COLUMN "usageRestrictions" TEXT,
  ADD COLUMN "rightsExpiresAt" TIMESTAMP(3);

CREATE INDEX "CmsMediaAsset_organizationId_rightsExpiresAt_idx"
  ON "CmsMediaAsset"("organizationId", "rightsExpiresAt");