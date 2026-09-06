/**
 * THE rounding boundary. CONTRACT.md §4.
 *
 * `rate()` is applied ONCE PER CLAIM LINE, where a contractual rate produces the line's
 * `allowedCents`. Nothing before it is `Cents`; nothing after it is fractional.
 *
 * THIS IS THE ONLY MODULE ALLOWED TO WRITE `as Cents` (lint-enforced), and the only module
 * allowed to use `Math.round` — which it does not, because `Math.round` is half-UP toward +INF
 * for ALL negatives (`Math.round(-1.5) === -1`), which is wrong for write-offs.
 */
/* eslint-disable @typescript-eslint/consistent-type-assertions */
import type { Bp, Cents } from '../core/brand';

/** Half away from zero, on integer rationals. No floats, no Math.round, no -0. */
export function divRound(num: number, den: number): number {
  if (den === 0) throw new Error('divRound: zero denominator'); // engine-internal, never on step path
  const sign = (num < 0) !== (den < 0) ? -1 : 1;
  const n = Math.abs(num), d = Math.abs(den);
  const q = Math.floor((2 * n + d) / (2 * d));  // half away from zero
  const r = sign * q;
  return r === 0 ? 0 : r;                        // normalize -0
}

/**
 * Contracted rate as a percentage of a fee schedule, in integer basis points.
 * 7500 bp = 75% (Medicare LCSW/LMFT/LPC). NEVER `0.75`.
 */
export function rate(base: Cents, rateBp: Bp): Cents {
  return divRound(base * rateBp, 10_000) as Cents;
}

/**
 * Two rates composed. They compose IN BP BEFORE ANY DIVISION so there is ONE rounding,
 * not two: `divRound(base * bpA * bpB, 100_000_000)`.
 */
export function rate2(base: Cents, bpA: Bp, bpB: Bp): Cents {
  return divRound(base * bpA * bpB, 100_000_000) as Cents;
}

/** The single sanctioned entry point from a plain integer number into `Cents`. */
export function cents(n: number): Cents {
  if (!Number.isFinite(n)) return 0 as Cents;
  const t = Math.trunc(n);
  return (t === 0 ? 0 : t) as Cents;
}

export const ZERO: Cents = 0 as Cents;

export function addCents(a: Cents, b: Cents): Cents {
  return (a + b) as Cents;
}

export function subCents(a: Cents, b: Cents): Cents {
  const v = a - b;
  return (v === 0 ? 0 : v) as Cents;
}

export function negCents(a: Cents): Cents {
  const v = -a;
  return (v === 0 ? 0 : v) as Cents;
}

/** ZERO rounding. Integer sum of already-rounded line-level Cents. (CONTRACT §4c) */
export function sumCents(xs: readonly Cents[]): Cents {
  let acc = 0;
  for (const x of xs) acc += x;
  return (acc === 0 ? 0 : acc) as Cents;
}

export function minCents(a: Cents, b: Cents): Cents {
  return a <= b ? a : b;
}

export function maxCents(a: Cents, b: Cents): Cents {
  return a >= b ? a : b;
}

/** Multiply by an integer unit count. No rounding — units are integers. */
export function timesUnits(a: Cents, units: number): Cents {
  const v = a * Math.trunc(units);
  return (v === 0 ? 0 : v) as Cents;
}

/**
 * DISPLAY-ONLY money mean. It may NEVER be re-multiplied by n. (CONTRACT §4c)
 * `n === 0` yields null, never 0.
 */
export function meanCentsDisplayOnly(xs: readonly Cents[]): Cents | null {
  if (xs.length === 0) return null;
  return divRound(sumCents(xs), xs.length) as Cents;
}

/**
 * Percentage as integer basis points. `den === 0` => `null` (UNKNOWN), never 0.
 * The rounded percent is rendered to ONE decimal by `format.ts` and is NEVER fed back into
 * any computation — a display percent has no numeric identity. (CONTRACT §4d)
 */
export function pctBp(num: number, den: number): Bp | null {
  if (den === 0) return null;
  return divRound(num * 10_000, den) as Bp;
}

export function bpOf(n: number): Bp {
  return Math.trunc(n) as Bp;
}

/**
 * Coinsurance / patient responsibility. FIXED ORDER; plan payment is the RESIDUAL.
 * Guarantees `planPaid + patientResp === allowed` exactly, every line, always.
 * BANNED BY NAME: computing `planPaid = rate(allowed, 8000)` independently (penny leak).
 */
export type PatientShareInput = {
  readonly allowed: Cents;
  readonly remainingDeductible: Cents;
  readonly copay: Cents;
  readonly coinsuranceBp: Bp;
};

export type PatientShareResult = {
  readonly deductibleApplied: Cents;
  readonly copayApplied: Cents;
  readonly coinsBase: Cents;
  readonly coinsuranceCents: Cents;
  readonly patientRespCents: Cents;
  readonly planPaidCents: Cents;
};

export function patientShare(i: PatientShareInput): PatientShareResult {
  const deductibleApplied = minCents(i.allowed, i.remainingDeductible);        // no rounding
  const afterDeductible = subCents(i.allowed, deductibleApplied);
  const copayApplied = minCents(afterDeductible, i.copay);                     // no rounding
  const coinsBase = subCents(afterDeductible, copayApplied);
  const coinsuranceCents = rate(coinsBase, i.coinsuranceBp);                   // THE ONLY rounding
  const patientRespCents = addCents(addCents(deductibleApplied, copayApplied), coinsuranceCents);
  const planPaidCents = subCents(i.allowed, patientRespCents);                 // RESIDUAL
  return {
    deductibleApplied, copayApplied, coinsBase, coinsuranceCents,
    patientRespCents, planPaidCents,
  };
}

/* ── §4e: integer non-money results. Each declares its direction as a named export. ── */

/** "How many do I need" — ceil, on integer num/den. Never Math.round(a/b) on floats. */
export function ceilDiv(num: number, den: number): number {
  if (den === 0) throw new Error('ceilDiv: zero denominator');
  const sign = (num < 0) !== (den < 0) ? -1 : 1;
  const n = Math.abs(num), d = Math.abs(den);
  const q = sign < 0 ? Math.floor(n / d) : Math.ceil(n / d);
  const r = sign * q;
  return r === 0 ? 0 : r;
}

/** "How many were there" — round half away from zero, on integer num/den. */
export function roundDiv(num: number, den: number): number {
  return divRound(num, den);
}

export const BREAKEVEN_ROUNDING = 'ceil' as const;
export const DAYS_IN_AR_ROUNDING = 'round' as const;
export const SESSIONS_PER_WEEK_ROUNDING = 'display_one_decimal' as const;

/** Runtime integrality assertion for the serialization boundary. */
export function assertIntegerCents(v: number, where: string): void {
  if (!Number.isInteger(v) || Object.is(v, -0)) {
    throw new Error(`non-integer cents at ${where}: ${String(v)}`);
  }
}
