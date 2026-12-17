ALTER TYPE "CmsPreviewContentType" ADD VALUE IF NOT EXISTS 'GALLERY';

CREATE TYPE "CmsGalleryStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "CmsGalleryReviewDecision" AS ENUM ('APPROVED', 'CHANGES_REQUESTED');

CREATE TABLE "CmsGalleryCollection" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "category" TEXT,
  "coverMediaAssetId" TEXT,
  "featured" BOOLEAN NOT NULL DEFAULT false,
  "status" "CmsGalleryStatus" NOT NULL DEFAULT 'DRAFT',
  "approvedRevisionNumber" INTEGER,
  "publishedRevisionNumber" INTEGER,
  "publishedAt" TIMESTAMP(3),
  "publishedByUserId" TEXT,
  "createdByUserId" TEXT NOT NULL,
  "updatedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CmsGalleryCollection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CmsGalleryItem" (
  "id" TEXT NOT NULL,
  "galleryId" TEXT NOT NULL,
  "mediaAssetId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "caption" TEXT,
  "altText" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CmsGalleryItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CmsGalleryRevision" (
  "id" TEXT NOT NULL,
  "galleryId" TEXT NOT NULL,
  "revisionNumber" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "category" TEXT,
  "coverMediaAssetId" TEXT,
  "featured" BOOLEAN NOT NULL DEFAULT false,
  "items" JSONB NOT NULL,
  "changeNote" TEXT,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CmsGalleryRevision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CmsGalleryReview" (
  "id" TEXT NOT NULL,
  "galleryId" TEXT NOT NULL,
  "revisionNumber" INTEGER NOT NULL,
  "decision" "CmsGalleryReviewDecision" NOT NULL,
  "notes" TEXT,
  "reviewerUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CmsGalleryReview_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CmsGalleryCollection_organizationId_slug_key" ON "CmsGalleryCollection"("organizationId", "slug");
CREATE INDEX "CmsGalleryCollection_organizationId_status_updatedAt_idx" ON "CmsGalleryCollection"("organizationId", "status", "updatedAt");
CREATE INDEX "CmsGalleryCollection_organizationId_featured_publishedAt_idx" ON "CmsGalleryCollection"("organizationId", "featured", "publishedAt");
CREATE INDEX "CmsGalleryCollection_coverMediaAssetId_idx" ON "CmsGalleryCollection"("coverMediaAssetId");
CREATE UNIQUE INDEX "CmsGalleryItem_galleryId_position_key" ON "CmsGalleryItem"("galleryId", "position");
CREATE UNIQUE INDEX "CmsGalleryItem_galleryId_mediaAssetId_key" ON "CmsGalleryItem"("galleryId", "mediaAssetId");
CREATE INDEX "CmsGalleryItem_mediaAssetId_idx" ON "CmsGalleryItem"("mediaAssetId");
CREATE UNIQUE INDEX "CmsGalleryRevision_galleryId_revisionNumber_key" ON "CmsGalleryRevision"("galleryId", "revisionNumber");
CREATE INDEX "CmsGalleryRevision_galleryId_createdAt_idx" ON "CmsGalleryRevision"("galleryId", "createdAt");
CREATE INDEX "CmsGalleryReview_galleryId_revisionNumber_createdAt_idx" ON "CmsGalleryReview"("galleryId", "revisionNumber", "createdAt");
CREATE INDEX "CmsGalleryReview_reviewerUserId_createdAt_idx" ON "CmsGalleryReview"("reviewerUserId", "createdAt");

ALTER TABLE "CmsGalleryCollection" ADD CONSTRAINT "CmsGalleryCollection_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CmsGalleryCollection" ADD CONSTRAINT "CmsGalleryCollection_coverMediaAssetId_fkey" FOREIGN KEY ("coverMediaAssetId") REFERENCES "CmsMediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CmsGalleryCollection" ADD CONSTRAINT "CmsGalleryCollection_publishedByUserId_fkey" FOREIGN KEY ("publishedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsGalleryCollection" ADD CONSTRAINT "CmsGalleryCollection_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsGalleryCollection" ADD CONSTRAINT "CmsGalleryCollection_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsGalleryItem" ADD CONSTRAINT "CmsGalleryItem_galleryId_fkey" FOREIGN KEY ("galleryId") REFERENCES "CmsGalleryCollection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CmsGalleryItem" ADD CONSTRAINT "CmsGalleryItem_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "CmsMediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsGalleryRevision" ADD CONSTRAINT "CmsGalleryRevision_galleryId_fkey" FOREIGN KEY ("galleryId") REFERENCES "CmsGalleryCollection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CmsGalleryRevision" ADD CONSTRAINT "CmsGalleryRevision_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsGalleryReview" ADD CONSTRAINT "CmsGalleryReview_galleryId_fkey" FOREIGN KEY ("galleryId") REFERENCES "CmsGalleryCollection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CmsGalleryReview" ADD CONSTRAINT "CmsGalleryReview_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;