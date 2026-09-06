/**
 * Hand-rolled integer -> string formatting. `Intl` IS BANNED (ICU differs between Node and
 * Chrome; a formatted string is part of the golden). `view/` has no arithmetic, so every
 * display string is produced HERE and passed through.
 *
 * Everything in this module returns a string and performs no rounding that isn't already
 * expressed as an integer input.
 */
import type { Bp, Cents, EpochDay, IsoDate } from '../core/brand';
import { civilFromDays, toIso, WEEKDAY_ABBR } from './dates';
import { divRound } from './money';

const MONTH_ABBR: readonly string[] = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const MONTH_FULL: readonly string[] = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function groupThousands(digits: string): string {
  let out = '';
  let n = 0;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    out = `${digits.charAt(i)}${out}`;
    n += 1;
    if (n % 3 === 0 && i > 0) out = `,${out}`;
  }
  return out;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** `12525` -> `"$125.25"`. `-12525` -> `"-$125.25"`. `0` -> `"$0.00"`. */
export function money(c: Cents | number): string {
  const v = Math.trunc(c);
  const neg = v < 0;
  const abs = Math.abs(v);
  const dollars = Math.floor(abs / 100);
  const cents = abs - dollars * 100;
  const body = `$${groupThousands(String(dollars))}.${pad2(cents)}`;
  return neg ? `-${body}` : body;
}

/** Always shows a sign. `12525` -> `"+$125.25"`. Used for adjustments and deltas. */
export function moneySigned(c: Cents | number): string {
  const v = Math.trunc(c);
  if (v === 0) return money(0);
  return v > 0 ? `+${money(v)}` : money(v);
}

/** Whole dollars, no cents. `12525` -> `"$125"` (truncates, never rounds up a price). */
export function moneyWholeDollars(c: Cents | number): string {
  const v = Math.trunc(c);
  const neg = v < 0;
  const dollars = Math.floor(Math.abs(v) / 100);
  const body = `$${groupThousands(String(dollars))}`;
  return neg ? `-${body}` : body;
}

/** `null` money renders as the unknown marker, NEVER as `$0.00`. */
export const UNKNOWN = 'unknown';

export function moneyOrUnknown(c: Cents | number | null): string {
  return c === null ? UNKNOWN : money(c);
}

/**
 * Basis points -> ONE decimal percent. `1176` -> `"11.8%"`. `9100` -> `"91.0%"`.
 * `null` (a zero denominator) -> `"unknown"`. The result is a STRING with no numeric identity:
 * it is NEVER fed back into any computation.
 */
export function percent(bp: Bp | number | null): string {
  if (bp === null) return UNKNOWN;
  const tenths = divRound(Math.trunc(bp), 10);
  return `${oneDecimal(tenths)}%`;
}

/** Basis points -> whole percent. `7500` -> `"75%"`. */
export function percentWhole(bp: Bp | number | null): string {
  if (bp === null) return UNKNOWN;
  return `${String(divRound(Math.trunc(bp), 100))}%`;
}

/** Integer TENTHS -> a one-decimal string. `90` -> `"9.0"`. `-15` -> `"-1.5"`. */
export function oneDecimal(tenths: number): string {
  const v = Math.trunc(tenths);
  const neg = v < 0;
  const abs = Math.abs(v);
  const whole = Math.floor(abs / 10);
  const frac = abs - whole * 10;
  const body = `${groupThousands(String(whole))}.${String(frac)}`;
  return neg ? `-${body}` : body;
}

/** Integer HUNDREDTHS -> a two-decimal string. `433` -> `"4.33"`. */
export function twoDecimal(hundredths: number): string {
  const v = Math.trunc(hundredths);
  const neg = v < 0;
  const abs = Math.abs(v);
  const whole = Math.floor(abs / 100);
  const frac = abs - whole * 100;
  const body = `${groupThousands(String(whole))}.${pad2(frac)}`;
  return neg ? `-${body}` : body;
}

export function integer(n: number): string {
  const v = Math.trunc(n);
  const neg = v < 0;
  const body = groupThousands(String(Math.abs(v)));
  return neg ? `-${body}` : body;
}

export function integerOrUnknown(n: number | null): string {
  return n === null ? UNKNOWN : integer(n);
}

/** `2026-03-15` -> `"Mar 15, 2026"`. */
export function dateDisplay(day: EpochDay): string {
  const c = civilFromDays(day);
  const mon = MONTH_ABBR[c.m - 1] ?? '???';
  return `${mon} ${String(c.d)}, ${String(c.y)}`;
}

/** `2026-03-15` -> `"March 15, 2026"`. */
export function dateDisplayLong(day: EpochDay): string {
  const c = civilFromDays(day);
  const mon = MONTH_FULL[c.m - 1] ?? '???';
  return `${mon} ${String(c.d)}, ${String(c.y)}`;
}

/** `2026-03-15` -> `"Sun, Mar 15"`. */
export function dateDisplayWithWeekday(day: EpochDay, weekdayIndex: number): string {
  const c = civilFromDays(day);
  const mon = MONTH_ABBR[c.m - 1] ?? '???';
  const wd = WEEKDAY_ABBR[weekdayIndex] ?? '???';
  return `${wd}, ${mon} ${String(c.d)}`;
}

export function iso(day: EpochDay): IsoDate {
  return toIso(day);
}

export function dateOrUnknown(day: EpochDay | null): string {
  return day === null ? UNKNOWN : dateDisplay(day);
}

/** `0` -> `"today"`, `1` -> `"tomorrow"`, `-1` -> `"yesterday"`, `5` -> `"in 5 days"`. */
export function relativeDays(fromToday: number): string {
  const n = Math.trunc(fromToday);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (n > 0) return `in ${String(n)} days`;
  return `${String(-n)} days ago`;
}

/** `1` -> `"1 day"`, `30` -> `"30 days"`. */
export function dayCount(n: number): string {
  const v = Math.trunc(n);
  return `${integer(v)} ${Math.abs(v) === 1 ? 'day' : 'days'}`;
}

export function pluralize(n: number, one: string, many: string): string {
  return `${integer(n)} ${Math.abs(Math.trunc(n)) === 1 ? one : many}`;
}

/** Sentence-case a snake_case enum for display. `no_defect_found` -> `"No defect found"`. */
export function humanizeEnum(s: string): string {
  const spaced = s.split('_').join(' ');
  return spaced.length === 0 ? spaced : spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Range like `"Mar 15, 2026 – Jun 13, 2026"`; open-ended renders as `"– present"`. */
export function dateRange(fromDay: EpochDay, toInclusiveDay: EpochDay | null): string {
  const a = dateDisplay(fromDay);
  return toInclusiveDay === null ? `${a} – present` : `${a} – ${dateDisplay(toInclusiveDay)}`;
}
