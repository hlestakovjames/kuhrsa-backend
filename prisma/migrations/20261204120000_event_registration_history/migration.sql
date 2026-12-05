-- Preserve each registration attempt as its own durable record.
-- Existing attendance rows are attached to the registration that currently represents them.
ALTER TABLE "EventAttendance"
  DROP CONSTRAINT "EventAttendance_eventId_memberId_fkey";

DROP INDEX "EventRegistration_eventId_memberId_key";
DROP INDEX "EventAttendance_eventId_memberId_key";

ALTER TABLE "EventAttendance"
  ADD COLUMN "registrationId" TEXT;

UPDATE "EventAttendance" AS attendance
SET "registrationId" = registration."id"
FROM "EventRegistration" AS registration
WHERE registration."eventId" = attendance."eventId"
  AND registration."memberId" = attendance."memberId";

-- Existing rows must resolve to their original registration before enforcing the relation.
ALTER TABLE "EventAttendance"
  ALTER COLUMN "registrationId" SET NOT NULL;

CREATE UNIQUE INDEX "EventRegistration_id_eventId_memberId_key"
  ON "EventRegistration"("id", "eventId", "memberId");

CREATE UNIQUE INDEX "EventAttendance_registrationId_key"
  ON "EventAttendance"("registrationId");

CREATE UNIQUE INDEX "EventAttendance_registrationId_eventId_memberId_key"
  ON "EventAttendance"("registrationId", "eventId", "memberId");

CREATE INDEX "EventRegistration_eventId_memberId_status_registeredAt_idx"
  ON "EventRegistration"("eventId", "memberId", "status", "registeredAt");

CREATE INDEX "EventRegistration_memberId_status_registeredAt_idx"
  ON "EventRegistration"("memberId", "status", "registeredAt");

CREATE INDEX "EventAttendance_eventId_memberId_idx"
  ON "EventAttendance"("eventId", "memberId");

ALTER TABLE "EventAttendance"
  ADD CONSTRAINT "EventAttendance_registrationId_fkey"
  FOREIGN KEY ("registrationId", "eventId", "memberId")
  REFERENCES "EventRegistration"("id", "eventId", "memberId")
  ON DELETE CASCADE ON UPDATE CASCADE;
