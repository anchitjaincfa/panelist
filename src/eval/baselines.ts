/**
 * THE TWO BASELINES, computed on exactly the same items as the engine.
 *
 * B1 is the strawman this product exists to argue against: the denial code as a lookup key.
 * "CO-B7 means effective-date gap." It is what a spreadsheet macro does, what most denial
 * "explainers" do, and it is wrong in a way that is invisible until someone appeals the wrong
 * thing for ninety days.
 *
 * BOTH BASELINES ARE GRADED ON THE LABEL ALONE. Neither implicates an entity tuple, so
 * requiring one would be scoring them against a question they were never asked. That handicaps
 * the engine, not the baselines, and it is the right direction for the handicap to run.
 *
 * B0 additionally gets the corpus's marginal distribution for free — it is told which cause is
 * most common. That is not information the engine has. Stated here because a baseline that is
 * quietly weakened is not a baseline.
 */
import type { HypothesisFamily } from '../data/rulebook/enrollment';
import type { RootCause } from '../sim/internal/causal/causes';
import { CAUSE_TO_FAMILIES } from './grade';
import type { GradedItem } from './grade';

export type BaselinePrediction = {
  readonly family: HypothesisFamily | null;
  readonly asserted: boolean;
};

/** The most frequent truth in the corpus, mapped to the family that names it. */
export function majorityFamily(items: readonly GradedItem[]): {
  readonly cause: RootCause | null;
  readonly family: HypothesisFamily | null;
} {
  const counts = new Map<RootCause, number>();
  for (const it of items) counts.set(it.truth, (counts.get(it.truth) ?? 0) + 1);
  const ordered = [...counts.entries()].sort((a, b) => (b[1] - a[1])
    || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const first = ordered[0];
  if (first === undefined) return { cause: null, family: null };
  return { cause: first[0], family: CAUSE_TO_FAMILIES[first[0]][0] ?? null };
}

/** B0 — one constant answer, forever, at full confidence. */
export function predictB0(
  item: GradedItem,
  majority: HypothesisFamily | null,
): BaselinePrediction {
  if (item.noDenial) return { family: null, asserted: false };
  return { family: majority, asserted: majority !== null };
}

/**
 * B1 — the denial-code lookup table. CO-B7 becomes an effective-date gap; CO-109 becomes a
 * carve-out misroute; anything else falls back to the majority class. It never abstains,
 * because a lookup table has nothing to abstain with.
 */
export function predictB1(
  item: GradedItem,
  majority: HypothesisFamily | null,
): BaselinePrediction {
  if (item.noDenial) return { family: null, asserted: false };
  if (item.carcs.includes('CO-B7')) return { family: 'effective_date_gap', asserted: true };
  if (item.carcs.includes('CO-109')) return { family: 'carve_out_misroute', asserted: true };
  return { family: majority, asserted: majority !== null };
}

/** Label-only correctness for a baseline prediction. */
export function baselineCorrect(item: GradedItem, p: BaselinePrediction): boolean {
  if (p.family === null) return false;
  const f = p.family;
  if (CAUSE_TO_FAMILIES[item.truth].includes(f)) return true;
  return item.secondary !== null && CAUSE_TO_FAMILIES[item.secondary].includes(f);
}

/** A baseline is "harmful" on every item it asserts and gets wrong: it is always confident. */
export function baselineHarmful(item: GradedItem, p: BaselinePrediction): boolean {
  return p.asserted && !baselineCorrect(item, p);
}
