ALTER TABLE "CmsPage"
  ADD COLUMN "heroImageUrl" TEXT,
  ADD COLUMN "heroImageAlt" TEXT;

ALTER TABLE "CmsPageRevision"
  ADD COLUMN "heroImageUrl" TEXT,
  ADD COLUMN "heroImageAlt" TEXT;
