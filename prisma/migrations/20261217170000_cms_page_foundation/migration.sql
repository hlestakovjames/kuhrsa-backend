CREATE TYPE "CmsPageStatus" AS ENUM ('DRAFT', 'ARCHIVED');

CREATE TABLE "CmsPage" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "introduction" TEXT,
  "sections" JSONB NOT NULL,
  "seoTitle" TEXT,
  "seoDescription" TEXT,
  "status" "CmsPageStatus" NOT NULL DEFAULT 'DRAFT',
  "createdByUserId" TEXT NOT NULL,
  "updatedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CmsPage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CmsPageRevision" (
  "id" TEXT NOT NULL,
  "pageId" TEXT NOT NULL,
  "revisionNumber" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "introduction" TEXT,
  "sections" JSONB NOT NULL,
  "seoTitle" TEXT,
  "seoDescription" TEXT,
  "changeNote" TEXT,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CmsPageRevision_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CmsPage_organizationId_slug_key"
  ON "CmsPage"("organizationId", "slug");
CREATE INDEX "CmsPage_organizationId_status_updatedAt_idx"
  ON "CmsPage"("organizationId", "status", "updatedAt");
CREATE UNIQUE INDEX "CmsPageRevision_pageId_revisionNumber_key"
  ON "CmsPageRevision"("pageId", "revisionNumber");
CREATE INDEX "CmsPageRevision_pageId_createdAt_idx"
  ON "CmsPageRevision"("pageId", "createdAt");

ALTER TABLE "CmsPage"
  ADD CONSTRAINT "CmsPage_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CmsPage"
  ADD CONSTRAINT "CmsPage_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsPage"
  ADD CONSTRAINT "CmsPage_updatedByUserId_fkey"
  FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CmsPageRevision"
  ADD CONSTRAINT "CmsPageRevision_pageId_fkey"
  FOREIGN KEY ("pageId") REFERENCES "CmsPage"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CmsPageRevision"
  ADD CONSTRAINT "CmsPageRevision_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
