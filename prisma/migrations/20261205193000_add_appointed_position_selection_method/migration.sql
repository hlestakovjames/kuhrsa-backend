-- Distinguish constitutionally appointed offices from other non-elective or unclassified positions.
-- Additive enum change; existing assignments and historical position records are preserved.
ALTER TYPE "PositionSelectionMethod" ADD VALUE IF NOT EXISTS 'APPOINTED';
