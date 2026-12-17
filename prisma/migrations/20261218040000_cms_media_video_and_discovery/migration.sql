CREATE TYPE "CmsMediaKind" AS ENUM ('IMAGE', 'VIDEO');

ALTER TABLE "CmsMediaAsset"
  ADD COLUMN "kind" "CmsMediaKind" NOT NULL DEFAULT 'IMAGE',
  ADD COLUMN "durationSeconds" INTEGER,
  ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX "CmsMediaAsset_organizationId_kind_status_createdAt_idx"
  ON "CmsMediaAsset"("organizationId", "kind", "status", "createdAt");
