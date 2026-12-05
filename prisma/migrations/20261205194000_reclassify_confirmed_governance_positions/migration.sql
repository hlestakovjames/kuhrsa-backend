-- Reclassify the confirmed KUHRSA offices in place.
-- Existing position rows and their historical assignments are deliberately retained.
UPDATE "Position"
SET "selectionMethod" = 'UNCLASSIFIED'
WHERE "code" IN (
  'ACADEMIC_RESEARCH_DIRECTOR',
  'SPORTS_CULTURE_TALENT_DIRECTOR',
  'ORGANIZING_SECRETARY'
);

-- ICT Manager remains non-elective; it is not among the seven confirmed elective offices.
UPDATE "Position"
SET "selectionMethod" = 'NON_ELECTIVE'
WHERE "code" = 'ICT_MANAGER';

-- Legal Representatives are appointed offices, not election vacancies.
UPDATE "Position"
SET "selectionMethod" = 'APPOINTED',
    "isExecutive" = TRUE
WHERE "code" IN (
  'LEGAL_REPRESENTATIVE_YEAR_1',
  'LEGAL_REPRESENTATIVE_YEAR_2',
  'LEGAL_REPRESENTATIVE_YEAR_3',
  'LEGAL_REPRESENTATIVE_YEAR_4'
);
