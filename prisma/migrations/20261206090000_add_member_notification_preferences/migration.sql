CREATE TABLE "MemberNotificationPreference" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "portalEnabled" BOOLEAN NOT NULL DEFAULT true,
    "emailEnabled" BOOLEAN NOT NULL DEFAULT true,
    "membershipReminders" BOOLEAN NOT NULL DEFAULT true,
    "eventReminders" BOOLEAN NOT NULL DEFAULT true,
    "financeNotifications" BOOLEAN NOT NULL DEFAULT true,
    "announcements" BOOLEAN NOT NULL DEFAULT true,
    "activityNotifications" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MemberNotificationPreference_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MemberNotificationPreference_memberId_key"
ON "MemberNotificationPreference"("memberId");

CREATE INDEX "MemberNotificationPreference_organizationId_idx"
ON "MemberNotificationPreference"("organizationId");

ALTER TABLE "MemberNotificationPreference"
ADD CONSTRAINT "MemberNotificationPreference_organizationId_fkey"
FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MemberNotificationPreference"
ADD CONSTRAINT "MemberNotificationPreference_memberId_fkey"
FOREIGN KEY ("memberId") REFERENCES "Member"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
