/**
 * Integer epoch-day date math. NO `Date` OBJECT ANYWHERE.
 *
 * Vercel runs UTC, the browser runs local: a `Date` in a component is a hydration bug AND a
 * wrong deadline. Everything here is pure integer arithmetic over Howard Hinnant's
 * days_from_civil / civil_from_days, which are exact for all proleptic Gregorian dates.
 */
import type { EpochDay, IsoDate } from '../core/brand';
import { epochDay, isoDate } from '../core/brand';

export type Civil = { readonly y: number; readonly m: number; readonly d: number };

const DAYS_IN_MONTH_COMMON: readonly number[] = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  if (m === 2) return isLeapYear(y) ? 29 : 28;
  const v = DAYS_IN_MONTH_COMMON[m - 1];
  return v === undefined ? 30 : v;
}

/** Hinnant days_from_civil. Exact, integer, no Date. Returns days since 1970-01-01. */
export function daysFromCivil(y0: number, m: number, d: number): number {
  const y = y0 - (m <= 2 ? 1 : 0);
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;                                       // [0, 399]
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;  // [0, 365]
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** Hinnant civil_from_days. Exact, integer, no Date. */
export function civilFromDays(z0: number): Civil {
  const z = z0 + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;                                    // [0, 146096]
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );                                                               // [0, 399]
  const y0 = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);                      // [0, 11]
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;              // [1, 31]
  const m = mp + (mp < 10 ? 3 : -9);                               // [1, 12]
  return { y: y0 + (m <= 2 ? 1 : 0), m, d };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function pad4(n: number): string {
  if (n < 0) return `-${pad4(-n)}`;
  if (n >= 1000) return String(n);
  if (n >= 100) return `0${n}`;
  if (n >= 10) return `00${n}`;
  return `000${n}`;
}

export function toIso(day: EpochDay): IsoDate {
  const c = civilFromDays(day);
  return isoDate(`${pad4(c.y)}-${pad2(c.m)}-${pad2(c.d)}`);
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parse "YYYY-MM-DD". Invalid input returns day 0 — callers on the step path use `tryFromIso`. */
export function fromIso(s: IsoDate | string): EpochDay {
  const r = tryFromIso(s);
  return r === null ? epochDay(0) : r;
}

/** Strict parse. Returns null for anything that is not a real calendar date. */
export function tryFromIso(s: string): EpochDay | null {
  const m = ISO_RE.exec(s);
  if (m === null) return null;
  const ys = m[1]; const ms = m[2]; const ds = m[3];
  if (ys === undefined || ms === undefined || ds === undefined) return null;
  const y = Number(ys); const mo = Number(ms); const d = Number(ds);
  if (!Number.isInteger(y) || !Number.isInteger(mo) || !Number.isInteger(d)) return null;
  if (mo < 1 || mo > 12) return null;
  if (d < 1 || d > daysInMonth(y, mo)) return null;
  return epochDay(daysFromCivil(y, mo, d));
}

export function isValidIso(s: string): boolean {
  return tryFromIso(s) !== null;
}

export function addDays(day: EpochDay, n: number): EpochDay {
  return epochDay(day + Math.trunc(n));
}

/** `b - a`, in whole days. Signed. */
export function diffDays(a: EpochDay, b: EpochDay): number {
  return b - a;
}

/**
 * Calendar-correct month arithmetic, needed for the 36-month NCQA recredential.
 * Day-of-month is CLAMPED to the target month's length (Jan 31 + 1 month = Feb 28/29).
 * 2026-05-01 + 36 months === 2029-05-01.
 */
export function addMonths(day: EpochDay, months: number): EpochDay {
  const c = civilFromDays(day);
  const n = Math.trunc(months);
  const totalMonths = (c.y * 12 + (c.m - 1)) + n;
  const y = Math.floor(totalMonths / 12);
  const m = totalMonths - y * 12 + 1;
  const dim = daysInMonth(y, m);
  const d = c.d > dim ? dim : c.d;
  return epochDay(daysFromCivil(y, m, d));
}

export function addYears(day: EpochDay, years: number): EpochDay {
  return addMonths(day, Math.trunc(years) * 12);
}

/** 0 = Sunday … 6 = Saturday. Hinnant weekday_from_days. */
export function dayOfWeek(day: EpochDay): number {
  return day >= -4 ? (day + 4) % 7 : ((day + 5) % 7) + 6;
}

export const WEEKDAY_NAMES: readonly string[] = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
];

export const WEEKDAY_ABBR: readonly string[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function isWeekend(day: EpochDay): boolean {
  const w = dayOfWeek(day);
  return w === 0 || w === 6;
}

/** Next weekday on or after `day`. Payers do not load rosters on a Sunday. */
export function nextBusinessDay(day: EpochDay): EpochDay {
  let d = day;
  while (isWeekend(d)) d = addDays(d, 1);
  return d;
}

export function minDay(a: EpochDay, b: EpochDay): EpochDay {
  return a <= b ? a : b;
}

export function maxDay(a: EpochDay, b: EpochDay): EpochDay {
  return a >= b ? a : b;
}

export function clampDay(day: EpochDay, lo: EpochDay, hi: EpochDay): EpochDay {
  return day < lo ? lo : day > hi ? hi : day;
}

/**
 * Payer term dates are stated INCLUSIVE; enrollment segments store half-open.
 * See `core/grain.ts` — there is EXACTLY ONE representation.
 */
export function inclusiveTermToExclusiveDay(inclusiveIso: IsoDate | string): EpochDay | null {
  const d = tryFromIso(inclusiveIso);
  return d === null ? null : addDays(d, 1);
}

/** Named rounding direction declarations (CONTRACT §4e). */
export const DAY_DIFF_ROUNDING = 'exact_integer' as const;
