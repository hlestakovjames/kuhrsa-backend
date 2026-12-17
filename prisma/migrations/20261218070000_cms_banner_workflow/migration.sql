ALTER TYPE "CmsPreviewContentType" ADD VALUE IF NOT EXISTS 'BANNER';

CREATE TYPE "CmsBannerStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "CmsBannerReviewDecision" AS ENUM ('APPROVED', 'CHANGES_REQUESTED');
CREATE TYPE "CmsBannerPlacement" AS ENUM ('HOMEPAGE_HERO', 'PAGE_SECTION', 'NEWS_HIGHLIGHT');

CREATE TABLE "CmsBanner" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "eyebrow" TEXT,
  "message" TEXT NOT NULL,
  "mediaAssetId" TEXT NOT NULL,
  "placement" "CmsBannerPlacement" NOT NULL DEFAULT 'HOMEPAGE_HERO',
  "ctaLabel" TEXT,
  "ctaUrl" TEXT,
  "priority" INTEGER NOT NULL DEFAULT 0,
  "startAt" TIMESTAMP(3),
  "endAt" TIMESTAMP(3),
  "status" "CmsBannerStatus" NOT NULL DEFAULT 'DRAFT',
  "approvedRevisionNumber" INTEGER,
  "publishedRevisionNumber" INTEGER,
  "publishedAt" TIMESTAMP(3),
  "publishedByUserId" TEXT,
  "createdByUserId" TEXT NOT NULL,
  "updatedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CmsBanner_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CmsBannerRevision" (
  "id" TEXT NOT NULL,
  "bannerId" TEXT NOT NULL,
  "revisionNumber" INTEGER NOT NULL,
  "snapshot" JSONB NOT NULL,
  "changeNote" TEXT,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CmsBannerRevision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CmsBannerReview" (
  "id" TEXT NOT NULL,
  "bannerId" TEXT NOT NULL,
  "revisionNumber" INTEGER NOT NULL,
  "decision" "CmsBannerReviewDecision" NOT NULL,
  "notes" TEXT,
  "reviewerUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CmsBannerReview_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CmsBanner_organizationId_id_key" ON "CmsBanner"("organizationId", "id");
CREATE INDEX "CmsBanner_organizationId_status_placement_priority_idx" ON "CmsBanner"("organizationId", "status", "placement", "priority");
CREATE INDEX "CmsBanner_organizationId_publishedRevisionNumber_publishedAt_idx" ON "CmsBanner"("organizationId", "publishedRevisionNumber", "publishedAt");
CREATE INDEX "CmsBanner_mediaAssetId_idx" ON "CmsBanner"("mediaAssetId");
CREATE UNIQUE INDEX "CmsBannerRevision_bannerId_revisionNumber_key" ON "CmsBannerRevision"("bannerId", "revisionNumber");
CREATE INDEX "CmsBannerRevision_bannerId_createdAt_idx" ON "CmsBannerRevision"("bannerId", "createdAt");
CREATE INDEX "CmsBannerReview_bannerId_revisionNumber_createdAt_idx" ON "CmsBannerReview"("bannerId", "revisionNumber", "createdAt");
CREATE INDEX "CmsBannerReview_reviewerUserId_createdAt_idx" ON "CmsBannerReview"("reviewerUserId", "createdAt");

ALTER TABLE "CmsBanner" ADD CONSTRAINT "CmsBanner_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CmsBanner" ADD CONSTRAINT "CmsBanner_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "CmsMediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsBanner" ADD CONSTRAINT "CmsBanner_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsBanner" ADD CONSTRAINT "CmsBanner_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsBanner" ADD CONSTRAINT "CmsBanner_publishedByUserId_fkey" FOREIGN KEY ("publishedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CmsBannerRevision" ADD CONSTRAINT "CmsBannerRevision_bannerId_fkey" FOREIGN KEY ("bannerId") REFERENCES "CmsBanner"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CmsBannerRevision" ADD CONSTRAINT "CmsBannerRevision_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsBannerReview" ADD CONSTRAINT "CmsBannerReview_bannerId_fkey" FOREIGN KEY ("bannerId") REFERENCES "CmsBanner"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CmsBannerReview" ADD CONSTRAINT "CmsBannerReview_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
