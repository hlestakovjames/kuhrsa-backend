UPDATE "Position"
SET "status" = 'ACTIVE',
    "operationallyEnabled" = true,
    "constitutionalBasis" = 'NOT_EXPRESSLY_LISTED',
    "constitutionalReference" = NULL,
    "establishmentResolutionReference" = NULL,
    "establishmentResolutionDate" = NULL
WHERE "code" IN (
  'LEGAL_REPRESENTATIVE_YEAR_1',
  'LEGAL_REPRESENTATIVE_YEAR_2',
  'LEGAL_REPRESENTATIVE_YEAR_3',
  'LEGAL_REPRESENTATIVE_YEAR_4',
  'ICT_MANAGER'
);
