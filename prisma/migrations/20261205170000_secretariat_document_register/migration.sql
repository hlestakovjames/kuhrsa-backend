CREATE TABLE "SecretariatDocument" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "documentType" TEXT NOT NULL,
  "description" TEXT,
  "registeredBy" TEXT NOT NULL,
  "storageStatus" TEXT NOT NULL DEFAULT 'PENDING_STORAGE_LINK',
  "storageObjectId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SecretariatDocument_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SecretariatDocument_organizationId_reference_key"
  ON "SecretariatDocument"("organizationId", "reference");
CREATE INDEX "SecretariatDocument_organizationId_documentType_createdAt_idx"
  ON "SecretariatDocument"("organizationId", "documentType", "createdAt");
CREATE INDEX "SecretariatDocument_organizationId_storageStatus_idx"
  ON "SecretariatDocument"("organizationId", "storageStatus");

ALTER TABLE "SecretariatDocument"
  ADD CONSTRAINT "SecretariatDocument_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
