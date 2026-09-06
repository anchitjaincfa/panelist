/**
 * The simulator's ONLY public entry point. FROZEN — CONTRACT.md §5.1.
 *
 * `engine/step.ts` is the reducer and calls this module's public API only; it NEVER imports
 * `sim/internal/**`. Engine is the read-side reasoner over observations.
 *
 * NOTE FOR AGENT AS: the hidden-cause driver is wired in below at the marked extension point.
 * The exported SIGNATURES are frozen — bodies may be filled, signatures may not change.
 */
import type { EpochDay } from '../core/brand';
import type { AdvanceResult, HiddenWorld, SimIntent, SimInit, SimObservation } from './types';
import type { DriveInput } from './internal/world/driver';
import { driveDay, driveThrough } from './internal/world/driver';

export type {
  AdvanceResult, HiddenWorld, SimIntent, SimInit, SimObservation, SimObservationKind,
} from './types';

/* eslint-disable @typescript-eslint/consistent-type-assertions */

type HiddenCarrier = {
  readonly seed: number;
  readonly scenarioId: string;
  readonly startDay: EpochDay;
  readonly day: EpochDay;
  readonly pending: readonly SimIntent[];
};

function carrier(h: HiddenWorld): HiddenCarrier {
  return h as unknown as HiddenCarrier;
}

function seal(c: HiddenCarrier): HiddenWorld {
  return c as unknown as HiddenWorld;
}

/** Create the hidden world for a scenario. Deterministic in `(seed, scenarioId, startDay)`. */
export function createHidden(init: SimInit): HiddenWorld {
  return seal({
    seed: init.seed,
    scenarioId: init.scenarioId,
    startDay: init.startDay,
    day: init.startDay,
    pending: [],
  });
}

/** Queue an operator intent so the world can answer it with the correct latency. */
export function intend(hidden: HiddenWorld, intent: SimIntent): HiddenWorld {
  const c = carrier(hidden);
  return seal({ ...c, pending: [...c.pending, intent] });
}

/**
 * Move the hidden world forward EXACTLY ONE DAY and emit what the operator can now see.
 * Pure: same `(hidden, day, seed)` always yields the same result.
 *
 * ── EXTENSION POINT (agent AS) ──────────────────────────────────────────────────────────
 * AS wires `sim/internal/causal/**` + `sim/internal/world/**` here. Until then this is a
 * deterministic no-op world that emits nothing, which keeps the build green and keeps
 * `engine/` honest: an engine that "works" against an empty world is telling you something.
 * ────────────────────────────────────────────────────────────────────────────────────────
 */
export function advance(hidden: HiddenWorld, day: EpochDay, seed: number): AdvanceResult {
  const c = carrier(hidden);
  // ── EXTENSION POINT (agent AS) — the ONLY call site wired into `sim/internal/**`.
  // The driver is a pure function of (seed, scenarioId, startDay, pending, day): nothing is
  // memoized and nothing mutates, so this is stable under replay and under any interleaving
  // of `AdvanceClock`. `internal/**` is imported, never re-exported: no cause token, no truth
  // type and no internal symbol crosses this module's public surface.
  const input: DriveInput = {
    seed,
    scenarioId: c.scenarioId,
    startDay: c.startDay,
    pending: c.pending,
  };
  return {
    hidden: seal({ ...c, day }),
    observations: driveDay(input, day),
  };
}

/**
 * Everything observable as of `day` that has not already been handed over.
 * `observe` NEVER reveals a cause — only artifacts an operator could hold.
 */
export function observe(hidden: HiddenWorld, day: EpochDay): readonly SimObservation[] {
  const c = carrier(hidden);
  return driveThrough(
    { seed: c.seed, scenarioId: c.scenarioId, startDay: c.startDay, pending: c.pending },
    day,
  );
}

/** The day the hidden world currently stands on. */
export function currentDay(hidden: HiddenWorld): EpochDay {
  return carrier(hidden).day;
}
