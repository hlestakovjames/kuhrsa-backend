ALTER TABLE "MemberActivation" ADD COLUMN "revokedAt" TIMESTAMP(3);

CREATE INDEX "MemberActivation_revokedAt_expiresAt_idx"
ON "MemberActivation"("revokedAt", "expiresAt");
