/**
 * Shared harness for the hidden-world suite.
 *
 * `src/test/**` is the ONE place outside `src/sim/**` that may read ground truth: the tests
 * have to know the answer in order to assert that the observations do not give it away.
 * `src/engine/**`, `src/view/**` and `src/app/**` have no import path here — Boundary 1.
 */
import type { EpochDay } from '../../core/brand';
import { epochDay } from '../../core/brand';
import type { Evidence } from '../../core/world';
import { divRound } from '../../engine/money';
import type { SimObservation } from '../../sim/types';
import type { RootCause } from '../../sim/internal/causal/causes';
import type { CollisionFamilyId } from '../../sim/internal/causal/collisions';
import type { Truth } from '../../sim/internal/causal/truth';
import { deriveTruth } from '../../sim/internal/causal/truth';
import { driveThrough } from '../../sim/internal/world/driver';

/**
 * The SEALED evaluation sample, registered in `src/eval/TARGETS.md` before any engine
 * reasoning code existed: N = 300, seeds 900000-900299 inclusive. No seed is dropped,
 * re-rolled or excluded, here or anywhere.
 */
export const SEALED_FIRST = 900_000;
export const SEALED_N = 300;

/** 2026-01-01. A fixed integer epoch day: there is no wall clock anywhere in this build. */
export const START_DAY: EpochDay = epochDay(20_454);

/** Sealed worlds share a scenario id so the collision families are comparable across seeds. */
export const SEALED_SCENARIO = 'sealed';

export type SampleWorld = {
  readonly seed: number;
  readonly truth: Truth;
  readonly observations: readonly SimObservation[];
  readonly evidence: readonly Evidence[];
};

export function buildWorld(seed: number, scenarioId = SEALED_SCENARIO, horizonDays = 200): SampleWorld {
  const truth = deriveTruth(seed, scenarioId, START_DAY);
  const observations = driveThrough(
    { seed, scenarioId, startDay: START_DAY, pending: [] },
    epochDay(START_DAY + horizonDays),
  );
  const evidence: Evidence[] = [];
  for (const o of observations) if (o.o === 'evidence') evidence.push(o.evidence);
  return { seed, truth, observations, evidence };
}

export function sealedSample(): readonly SampleWorld[] {
  const out: SampleWorld[] = [];
  for (let i = 0; i < SEALED_N; i += 1) out.push(buildWorld(SEALED_FIRST + i));
  return out;
}

export function countBy<T extends string>(xs: readonly T[]): Readonly<Record<string, number>> {
  const m: Record<string, number> = {};
  for (const x of xs) m[x] = (m[x] ?? 0) + 1;
  return m;
}

export function shareBp(n: number, total: number): number {
  return total === 0 ? 0 : divRound(n * 10_000, total);
}

export type { RootCause, CollisionFamilyId, Truth };
