/**
 * Branded primitive types. FROZEN — CONTRACT.md §0.
 *
 * NOTE: `number & { __cents: unique symbol }` is a TypeScript ERROR (TS1332 — `unique symbol`
 * is only permitted on `const` declarations and `readonly static` properties). The
 * `declare const X: unique symbol` idiom below is the correct form. This was caught in
 * review; do not "fix" it back.
 *
 * The brand does LESS than it appears. It prevents assigning a plain `number` to `Cents`, and
 * `a + b` on two `Cents` widens to `number` so re-assignment needs a cast. It does NOT prevent
 * passing `Cents` where `number` is expected, multiplying `Cents` by `Bp`, or a fractional
 * value entering via `as Cents`. The real guarantees are:
 *   (i) `src/engine/money.ts` is the ONLY module allowed to write `as Cents` (lint-enforced)
 *   (ii) a runtime `Number.isInteger` assertion at every serialization boundary.
 */

declare const CENTS: unique symbol;
declare const EPOCH_DAY: unique symbol;
declare const ISO_DATE: unique symbol;
declare const BP: unique symbol;
declare const MIN: unique symbol;

/** Integer cents. NEVER fractional at runtime. */
export type Cents = number & { readonly [CENTS]: true };
/** Days since 1970-01-01 UTC, integer. THE ONLY CLOCK. */
export type EpochDay = number & { readonly [EPOCH_DAY]: true };
/** "YYYY-MM-DD". Display/serialization only, never arithmetic. */
export type IsoDate = string & { readonly [ISO_DATE]: true };
/** Basis points. 10_000 bp = 100%. ALL rates are integer bp. Never a float percent. */
export type Bp = number & { readonly [BP]: true };
/** Whole minutes. */
export type Minutes = number & { readonly [MIN]: true };

/** 10_000 bp === 100%. */
export const BP_SCALE = 10_000;

/**
 * Runtime integrality assertion for the serialization boundary.
 * Returns true when `v` is a finite integer and not -0.
 */
export function isIntegral(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && !Object.is(v, -0);
}

/**
 * Brand constructors for the non-money brands. `Cents` deliberately has NO constructor here:
 * `src/engine/money.ts` is the only module allowed to write `as Cents`.
 */
export function epochDay(n: number): EpochDay {
  return n as EpochDay;
}

export function isoDate(s: string): IsoDate {
  return s as IsoDate;
}

export function bp(n: number): Bp {
  return n as Bp;
}

export function minutes(n: number): Minutes {
  return n as Minutes;
}
