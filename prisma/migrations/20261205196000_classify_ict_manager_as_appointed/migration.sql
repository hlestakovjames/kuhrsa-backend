-- Project Owner confirmation: ICT Manager is an appointed office.
-- Keep the existing position row and historical assignments intact.
UPDATE "Position"
SET "selectionMethod" = 'APPOINTED',
    "isExecutive" = TRUE
WHERE "code" = 'ICT_MANAGER';
