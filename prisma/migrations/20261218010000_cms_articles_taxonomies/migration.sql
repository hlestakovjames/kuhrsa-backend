CREATE TYPE "CmsArticleStatus" AS ENUM ('DRAFT','IN_REVIEW','CHANGES_REQUESTED','APPROVED','PUBLISHED','ARCHIVED');
CREATE TYPE "CmsArticleReviewDecision" AS ENUM ('APPROVED','CHANGES_REQUESTED');
CREATE TYPE "CmsTaxonomyType" AS ENUM ('CATEGORY','TOPIC','SERIES','CONTRIBUTOR','TAG');

CREATE TABLE "CmsArticle" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "subtitle" TEXT,
  "excerpt" TEXT,
  "introduction" TEXT,
  "body" JSONB NOT NULL,
  "coverImageUrl" TEXT,
  "coverImageAlt" TEXT,
  "authorName" TEXT NOT NULL,
  "readingTime" TEXT,
  "featured" BOOLEAN NOT NULL DEFAULT false,
  "editorPick" BOOLEAN NOT NULL DEFAULT false,
  "seoTitle" TEXT,
  "seoDescription" TEXT,
  "status" "CmsArticleStatus" NOT NULL DEFAULT 'DRAFT',
  "approvedRevisionNumber" INTEGER,
  "publishedRevisionNumber" INTEGER,
  "publishedSlug" TEXT,
  "publishedAt" TIMESTAMP(3),
  "scheduledAt" TIMESTAMP(3),
  "publishedByUserId" TEXT,
  "createdByUserId" TEXT NOT NULL,
  "updatedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CmsArticle_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CmsArticleRevision" (
  "id" TEXT NOT NULL,
  "articleId" TEXT NOT NULL,
  "revisionNumber" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "subtitle" TEXT,
  "excerpt" TEXT,
  "introduction" TEXT,
  "body" JSONB NOT NULL,
  "coverImageUrl" TEXT,
  "coverImageAlt" TEXT,
  "authorName" TEXT NOT NULL,
  "readingTime" TEXT,
  "featured" BOOLEAN NOT NULL,
  "editorPick" BOOLEAN NOT NULL,
  "seoTitle" TEXT,
  "seoDescription" TEXT,
  "changeNote" TEXT,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CmsArticleRevision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CmsArticleReview" (
  "id" TEXT NOT NULL,
  "articleId" TEXT NOT NULL,
  "revisionNumber" INTEGER NOT NULL,
  "decision" "CmsArticleReviewDecision" NOT NULL,
  "notes" TEXT,
  "reviewerUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CmsArticleReview_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CmsTaxonomy" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "type" "CmsTaxonomyType" NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CmsTaxonomy_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CmsArticleTaxonomy" (
  "articleId" TEXT NOT NULL,
  "taxonomyId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CmsArticleTaxonomy_pkey" PRIMARY KEY ("articleId","taxonomyId")
);

CREATE UNIQUE INDEX "CmsArticle_organizationId_slug_key" ON "CmsArticle"("organizationId","slug");
CREATE UNIQUE INDEX "CmsArticle_organizationId_publishedSlug_key" ON "CmsArticle"("organizationId","publishedSlug");
CREATE INDEX "CmsArticle_organizationId_status_updatedAt_idx" ON "CmsArticle"("organizationId","status","updatedAt");
CREATE INDEX "CmsArticle_organizationId_publishedAt_idx" ON "CmsArticle"("organizationId","publishedAt");
CREATE UNIQUE INDEX "CmsArticleRevision_articleId_revisionNumber_key" ON "CmsArticleRevision"("articleId","revisionNumber");
CREATE INDEX "CmsArticleRevision_articleId_createdAt_idx" ON "CmsArticleRevision"("articleId","createdAt");
CREATE INDEX "CmsArticleReview_articleId_revisionNumber_createdAt_idx" ON "CmsArticleReview"("articleId","revisionNumber","createdAt");
CREATE INDEX "CmsArticleReview_reviewerUserId_createdAt_idx" ON "CmsArticleReview"("reviewerUserId","createdAt");
CREATE UNIQUE INDEX "CmsTaxonomy_organizationId_type_slug_key" ON "CmsTaxonomy"("organizationId","type","slug");
CREATE INDEX "CmsTaxonomy_organizationId_type_name_idx" ON "CmsTaxonomy"("organizationId","type","name");
CREATE INDEX "CmsArticleTaxonomy_taxonomyId_articleId_idx" ON "CmsArticleTaxonomy"("taxonomyId","articleId");

ALTER TABLE "CmsArticle" ADD CONSTRAINT "CmsArticle_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CmsArticle" ADD CONSTRAINT "CmsArticle_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsArticle" ADD CONSTRAINT "CmsArticle_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsArticle" ADD CONSTRAINT "CmsArticle_publishedByUserId_fkey" FOREIGN KEY ("publishedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsArticleRevision" ADD CONSTRAINT "CmsArticleRevision_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "CmsArticle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CmsArticleRevision" ADD CONSTRAINT "CmsArticleRevision_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsArticleReview" ADD CONSTRAINT "CmsArticleReview_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "CmsArticle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CmsArticleReview" ADD CONSTRAINT "CmsArticleReview_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsTaxonomy" ADD CONSTRAINT "CmsTaxonomy_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CmsArticleTaxonomy" ADD CONSTRAINT "CmsArticleTaxonomy_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "CmsArticle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CmsArticleTaxonomy" ADD CONSTRAINT "CmsArticleTaxonomy_taxonomyId_fkey" FOREIGN KEY ("taxonomyId") REFERENCES "CmsTaxonomy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
