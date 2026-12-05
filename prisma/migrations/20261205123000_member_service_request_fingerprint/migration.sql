-- Preserve existing request rows. Legacy rows are compared against their
-- canonical stored fields on first replay, then the fingerprint is backfilled.
ALTER TABLE "MemberServiceRequest"
ADD COLUMN "requestFingerprint" TEXT;
