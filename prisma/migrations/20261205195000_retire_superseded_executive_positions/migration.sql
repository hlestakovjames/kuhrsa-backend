-- Remove superseded offices from the active KUHRSA position catalogue.
-- Preserve Position rows and all historical assignments/application relations.
UPDATE "Position"
SET "status" = 'INACTIVE'
WHERE "code" IN (
  'ACADEMIC_RESEARCH_DIRECTOR',
  'SPORTS_CULTURE_TALENT_DIRECTOR',
  'ORGANIZING_SECRETARY'
);
