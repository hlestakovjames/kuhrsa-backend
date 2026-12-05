-- Distinguish appointed executive offices from other non-elective positions.
ALTER TYPE "PositionSelectionMethod" ADD VALUE IF NOT EXISTS 'APPOINTED';

-- Preserve historical assignment/election foreign keys by retaining the existing
-- Position rows and normalizing their canonical office codes in place. If a
-- canonical row already exists, retain the legacy row as inactive history.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Position" WHERE "code" = 'TREASURER')
     AND NOT EXISTS (SELECT 1 FROM "Position" WHERE "code" = 'FINANCE_DIRECTOR') THEN
    UPDATE "Position"
      SET "code" = 'FINANCE_DIRECTOR', "name" = 'Finance Director',
          "description" = 'Leads KUHRSA financial administration and reporting.',
          "selectionMethod" = 'ELECTIVE'
      WHERE "code" = 'TREASURER';
  ELSIF EXISTS (SELECT 1 FROM "Position" WHERE "code" = 'TREASURER') THEN
    UPDATE "Position" SET "status" = 'INACTIVE', "selectionMethod" = 'UNCLASSIFIED'
      WHERE "code" = 'TREASURER';
  END IF;

  IF EXISTS (SELECT 1 FROM "Position" WHERE "code" = 'PUBLICITY_SECRETARY')
     AND NOT EXISTS (SELECT 1 FROM "Position" WHERE "code" = 'PUBLIC_RELATIONS_OFFICER') THEN
    UPDATE "Position"
      SET "code" = 'PUBLIC_RELATIONS_OFFICER', "name" = 'Public Relations Officer',
          "description" = 'Leads KUHRSA publicity, communication and public information.',
          "selectionMethod" = 'ELECTIVE'
      WHERE "code" = 'PUBLICITY_SECRETARY';
  ELSIF EXISTS (SELECT 1 FROM "Position" WHERE "code" = 'PUBLICITY_SECRETARY') THEN
    UPDATE "Position" SET "status" = 'INACTIVE', "selectionMethod" = 'UNCLASSIFIED'
      WHERE "code" = 'PUBLICITY_SECRETARY';
  END IF;

  IF EXISTS (SELECT 1 FROM "Position" WHERE "code" = 'LEGAL_AFFAIRS_OFFICER')
     AND NOT EXISTS (SELECT 1 FROM "Position" WHERE "code" = 'LEGAL_AFFAIRS_SECRETARY') THEN
    UPDATE "Position"
      SET "code" = 'LEGAL_AFFAIRS_SECRETARY', "name" = 'Legal Affairs Secretary',
          "description" = 'Oversees KUHRSA legal affairs and provides organizational legal guidance.',
          "selectionMethod" = 'ELECTIVE'
      WHERE "code" = 'LEGAL_AFFAIRS_OFFICER';
  ELSIF EXISTS (SELECT 1 FROM "Position" WHERE "code" = 'LEGAL_AFFAIRS_OFFICER') THEN
    UPDATE "Position" SET "status" = 'INACTIVE', "selectionMethod" = 'UNCLASSIFIED'
      WHERE "code" = 'LEGAL_AFFAIRS_OFFICER';
  END IF;
END $$;

UPDATE "Position"
SET "name" = 'Membership and Welfare Director',
    "description" = 'Leads member welfare and membership support.',
    "selectionMethod" = 'ELECTIVE'
WHERE "code" = 'MEMBERSHIP_WELFARE_DIRECTOR';

-- These legacy seeded offices are not part of the confirmed executive register.
-- Retain their rows and assignment history, but remove them from active election
-- eligibility and the active executive office register.
UPDATE "Position"
SET "status" = 'INACTIVE', "selectionMethod" = 'UNCLASSIFIED'
WHERE "code" IN (
  'ACADEMIC_RESEARCH_DIRECTOR',
  'SPORTS_CULTURE_TALENT_DIRECTOR',
  'ORGANIZING_SECRETARY',
  'ICT_MANAGER'
);

UPDATE "Position"
SET "name" = 'Chairperson', "selectionMethod" = 'ELECTIVE'
WHERE "code" = 'CHAIRPERSON';
UPDATE "Position"
SET "name" = 'Vice Chairperson', "selectionMethod" = 'ELECTIVE'
WHERE "code" = 'VICE_CHAIRPERSON';
UPDATE "Position"
SET "name" = 'Secretary General', "selectionMethod" = 'ELECTIVE'
WHERE "code" = 'SECRETARY_GENERAL';
