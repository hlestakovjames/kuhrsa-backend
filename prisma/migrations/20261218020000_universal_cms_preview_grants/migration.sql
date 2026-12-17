CREATE TYPE "CmsPreviewContentType" AS ENUM ('PAGE', 'ARTICLE');

CREATE TABLE "CmsUniversalPreviewGrant" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contentType" "CmsPreviewContentType" NOT NULL,
    "contentId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "revisionNumber" INTEGER NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CmsUniversalPreviewGrant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CmsUniversalPreviewGrant_tokenHash_key"
ON "CmsUniversalPreviewGrant"("tokenHash");

CREATE INDEX "CmsUniversalPreviewGrant_organizationId_contentType_contentId_revisionId_idx"
ON "CmsUniversalPreviewGrant"("organizationId", "contentType", "contentId", "revisionId");

CREATE INDEX "CmsUniversalPreviewGrant_expiresAt_revokedAt_idx"
ON "CmsUniversalPreviewGrant"("expiresAt", "revokedAt");

ALTER TABLE "CmsUniversalPreviewGrant"
ADD CONSTRAINT "CmsUniversalPreviewGrant_organizationId_fkey"
FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CmsUniversalPreviewGrant"
ADD CONSTRAINT "CmsUniversalPreviewGrant_createdByUserId_fkey"
FOREIGN KEY ("createdByUserId") REFERENCES "User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
