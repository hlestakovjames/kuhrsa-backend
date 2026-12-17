ALTER TABLE "CmsMediaAsset"
  ADD COLUMN "licenseName" TEXT,
  ADD COLUMN "rightsHolder" TEXT,
  ADD COLUMN "licenseExpiresAt" TIMESTAMP(3);
