UPDATE "Position"
SET "selectionMethod" = 'ELECTIVE',
    "operationallyEnabled" = TRUE,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "organizationId" IN (
  SELECT "id" FROM "Organization" WHERE "code" = 'KUHRSA'
)
AND "code" = 'ORGANIZING_SECRETARY';
