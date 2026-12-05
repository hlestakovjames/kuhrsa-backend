/**
 * Pure membership-cycle calendar calculation.
 *
 * The caller must supply the authoritative organization IANA timezone.
 * This helper deliberately does not read server-local timezone or configuration.
 * Membership years run from September 1 (inclusive) to the following September 1
 * (exclusive), represented as a half-open interval [startsAt, endsAt).
 */

export interface MembershipCycle {
  membershipYear: string;
  startsAt: Date;
  endsAt: Date;
}

interface ZonedCalendarDate {
  year: number;
  month: number;
  day: number;
}

function getZonedCalendarDate(date: Date, timeZone: string): ZonedCalendarDate {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const parts = formatter.formatToParts(date);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  const year = Number(values.get('year'));
  const month = Number(values.get('month'));
  const day = Number(values.get('day'));

  if (![year, month, day].every(Number.isInteger)) {
    throw new RangeError('Unable to determine the local calendar date.');
  }

  return { year, month, day };
}

/**
 * Converts a local midnight in an IANA timezone into a UTC Date.
 * Iterative offset resolution avoids relying on the machine's local timezone.
 */
function localMidnightToUtc(
  year: number,
  month: number,
  day: number,
  timeZone: string,
): Date {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const targetAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  let guess = targetAsUtc;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = formatter.formatToParts(new Date(guess));
    const values = new Map(parts.map((part) => [part.type, part.value]));
    const localAsUtc = Date.UTC(
      Number(values.get('year')),
      Number(values.get('month')) - 1,
      Number(values.get('day')),
      Number(values.get('hour')),
      Number(values.get('minute')),
      Number(values.get('second')),
      0,
    );
    const nextGuess = targetAsUtc - (localAsUtc - guess);

    if (nextGuess === guess) {
      return new Date(guess);
    }

    guess = nextGuess;
  }

  // Validate the resolved instant. This also fails safely for unusual timezone
  // transitions that make the requested local midnight ambiguous/nonexistent.
  const resolved = formatter.formatToParts(new Date(guess));
  const resolvedValues = new Map(
    resolved.map((part) => [part.type, part.value]),
  );
  const matches =
    Number(resolvedValues.get('year')) === year &&
    Number(resolvedValues.get('month')) === month &&
    Number(resolvedValues.get('day')) === day &&
    Number(resolvedValues.get('hour')) === 0 &&
    Number(resolvedValues.get('minute')) === 0 &&
    Number(resolvedValues.get('second')) === 0;

  if (!matches) {
    throw new RangeError(
      'The membership-cycle boundary cannot be resolved in the supplied timezone.',
    );
  }

  return new Date(guess);
}

export function getMembershipCycle(
  asOf: Date,
  organizationTimeZone: string,
): MembershipCycle {
  if (!(asOf instanceof Date) || !Number.isFinite(asOf.getTime())) {
    throw new RangeError('A valid evaluation date is required.');
  }

  if (
    typeof organizationTimeZone !== 'string' ||
    organizationTimeZone.trim().length === 0
  ) {
    throw new RangeError('A valid IANA organization timezone is required.');
  }

  let localDate: ZonedCalendarDate;

  try {
    localDate = getZonedCalendarDate(asOf, organizationTimeZone);
  } catch {
    throw new RangeError('A valid IANA organization timezone is required.');
  }

  const startYear =
    localDate.month >= 9 ? localDate.year : localDate.year - 1;

  return {
    membershipYear: `${startYear}/${startYear + 1}`,
    startsAt: localMidnightToUtc(
      startYear,
      9,
      1,
      organizationTimeZone,
    ),
    endsAt: localMidnightToUtc(
      startYear + 1,
      9,
      1,
      organizationTimeZone,
    ),
  };
}
