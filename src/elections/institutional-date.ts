/**
 * Parse dates supplied by the institutional portal.
 *
 * Date-only and unzoned local date-times are interpreted in Africa/Nairobi
 * (UTC+03:00). Explicit ISO-8601 offsets are preserved as supplied.
 */
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/;
const OFFSET_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/i;

function validDateParts(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

function validTimeParts(hour: number, minute: number, second: number): boolean {
  return hour >= 0 && hour <= 23 &&
    minute >= 0 && minute <= 59 &&
    second >= 0 && second <= 59;
}

function invalidDate(): Date {
  return new Date(Number.NaN);
}

export function parseInstitutionalDate(value: string): Date {
  if (typeof value !== 'string' || !value.trim()) return invalidDate();
  const trimmed = value.trim();

  const dateOnly = DATE_ONLY.exec(trimmed);
  if (dateOnly) {
    const [, y, m, d] = dateOnly;
    const year = Number(y), month = Number(m), day = Number(d);
    if (!validDateParts(year, month, day)) return invalidDate();
    return new Date(Date.UTC(year, month - 1, day, -3));
  }

  const local = LOCAL_DATE_TIME.exec(trimmed);
  if (local) {
    const [, y, m, d, hh, mm, ss = '0', fraction = '0'] = local;
    const year = Number(y), month = Number(m), day = Number(d);
    const hour = Number(hh), minute = Number(mm), second = Number(ss);
    if (!validDateParts(year, month, day) || !validTimeParts(hour, minute, second)) {
      return invalidDate();
    }
    const milliseconds = Number(fraction.padEnd(3, '0'));
    return new Date(Date.UTC(year, month - 1, day, hour - 3, minute, second, milliseconds));
  }

  const explicit = OFFSET_DATE_TIME.exec(trimmed);
  if (!explicit) return invalidDate();
  const [, y, m, d, hh, mm, ss = '0', , zone] = explicit;
  const year = Number(y), month = Number(m), day = Number(d);
  const hour = Number(hh), minute = Number(mm), second = Number(ss);
  if (!validDateParts(year, month, day) || !validTimeParts(hour, minute, second)) {
    return invalidDate();
  }
  if (zone.toUpperCase() !== 'Z') {
    const offset = /([+-])(\d{2}):(\d{2})/.exec(zone);
    if (!offset) return invalidDate();
    const offsetHours = Number(offset[2]), offsetMinutes = Number(offset[3]);
    if (offsetHours > 14 || offsetMinutes > 59 || (offsetHours === 14 && offsetMinutes !== 0)) {
      return invalidDate();
    }
  }
  const parsed = new Date(trimmed);
  return Number.isFinite(parsed.getTime()) ? parsed : invalidDate();
}
