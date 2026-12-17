ALTER TYPE "CmsPageStatus" ADD VALUE 'IN_REVIEW';
ALTER TYPE "CmsPageStatus" ADD VALUE 'CHANGES_REQUESTED';
ALTER TYPE "CmsPageStatus" ADD VALUE 'APPROVED';
ALTER TYPE "CmsPageStatus" ADD VALUE 'PUBLISHED';

CREATE TYPE "CmsPageReviewDecision" AS ENUM ('APPROVED', 'CHANGES_REQUESTED');

ALTER TABLE "CmsPage"
  ADD COLUMN "approvedRevisionNumber" INTEGER,
  ADD COLUMN "publishedRevisionNumber" INTEGER,
  ADD COLUMN "publishedSlug" TEXT,
  ADD COLUMN "publishedAt" TIMESTAMP(3),
  ADD COLUMN "publishedByUserId" TEXT;

ALTER TABLE "CmsPage"
  ADD CONSTRAINT "CmsPage_publishedByUserId_fkey"
  FOREIGN KEY ("publishedByUserId") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "CmsPageReview" (
  "id" TEXT NOT NULL,
  "pageId" TEXT NOT NULL,
  "revisionNumber" INTEGER NOT NULL,
  "decision" "CmsPageReviewDecision" NOT NULL,
  "notes" TEXT,
  "reviewerUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CmsPageReview_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CmsPreviewGrant" (
  "id" TEXT NOT NULL,
  "pageId" TEXT NOT NULL,
  "revisionNumber" INTEGER NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CmsPreviewGrant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CmsPage_organizationId_publishedSlug_key" ON "CmsPage"("organizationId", "publishedSlug");
CREATE UNIQUE INDEX "CmsPreviewGrant_tokenHash_key" ON "CmsPreviewGrant"("tokenHash");
CREATE INDEX "CmsPageReview_pageId_revisionNumber_createdAt_idx" ON "CmsPageReview"("pageId", "revisionNumber", "createdAt");
CREATE INDEX "CmsPageReview_reviewerUserId_createdAt_idx" ON "CmsPageReview"("reviewerUserId", "createdAt");
CREATE INDEX "CmsPreviewGrant_pageId_revisionNumber_idx" ON "CmsPreviewGrant"("pageId", "revisionNumber");
CREATE INDEX "CmsPreviewGrant_expiresAt_revokedAt_idx" ON "CmsPreviewGrant"("expiresAt", "revokedAt");

ALTER TABLE "CmsPageReview"
  ADD CONSTRAINT "CmsPageReview_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "CmsPage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "CmsPageReview_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CmsPreviewGrant"
  ADD CONSTRAINT "CmsPreviewGrant_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "CmsPage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "CmsPreviewGrant_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
