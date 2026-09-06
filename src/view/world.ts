/**
 * THE WORLD SEAM — the spec codec, the memoized fold and the id minter.
 *
 * INTEGRATION. `app/(app)/WorldProvider.tsx` is the only file allowed to touch `window`,
 * `location` or `localStorage`, and `app/**` may not import `engine/**` (Boundary 2). Every
 * screen therefore needs ONE place that turns a `WorldSpec` into a `WorldState`, and this is
 * it. Nine agents each shipped their own version of this seam — a compiled-in fixture folded
 * on module load — so nine screens rendered nine private worlds and the clock changed nothing.
 *
 * NO ARITHMETIC IN THIS FILE. Lengths and comparisons only; the FNV-1a digest lives in
 * `core/canonical.ts` and every derived number comes from `engine/`.
 */
import type { PanelistEvent } from '../core/events';
import { prefixDigest } from '../core/canonical';
import type { EntityCounters, EventId } from '../core/ids';
import { ZERO_COUNTERS } from '../core/ids';
import type { WorldState } from '../core/world';
import { world } from '../engine/step';
import { RULES_VERSION } from '../data/rulebook/index';
import {
  MAX_ADVANCED_DAYS, MAX_DECOMPRESSED_BYTES, MAX_ENCODED_BYTES, MAX_EVENTS,
} from '../data/rulebook/public';
import { DEFAULT_SCENARIO_ID, scenario } from '../fixtures/worlds/index';

/* ────────────────────────────── the spec ────────────────────────────── */

/**
 * What travels in the URL. `scenarioId` is part of it: the hidden world is rebuilt from
 * `(seed, scenarioId, startDay)` inside `engine/step`, so a link without it replays a
 * different world than the one that produced it.
 */
export type WorldSpec = {
  readonly v: number;
  readonly seed: number;
  readonly rulesVersion: string;
  readonly scenarioId: string;
  readonly events: readonly PanelistEvent[];
};

export const CURRENT_SPEC_VERSION = 1;

export {
  MAX_ADVANCED_DAYS, MAX_DECOMPRESSED_BYTES, MAX_ENCODED_BYTES, MAX_EVENTS,
};

/** The compiled-in scenario a route opens on, as a spec. */
export function scenarioSpec(scenarioId: string): WorldSpec {
  const s = scenario(scenarioId);
  if (s === null) {
    return {
      v: CURRENT_SPEC_VERSION,
      seed: 1,
      rulesVersion: RULES_VERSION,
      scenarioId,
      events: [],
    };
  }
  return {
    v: CURRENT_SPEC_VERSION,
    seed: s.seed,
    rulesVersion: RULES_VERSION,
    scenarioId: s.scenarioId,
    events: s.events,
  };
}

export function defaultSpec(): WorldSpec {
  return scenarioSpec(DEFAULT_SCENARIO_ID);
}

/* ────────────────────────────── codec ────────────────────────────── */

export type DecodeResult =
  | { readonly ok: true; readonly spec: WorldSpec }
  | { readonly ok: false; readonly reason: string };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** An event is anything with a string `id` and a string `k`. `step` rejects the rest. */
function asEvents(v: unknown): readonly PanelistEvent[] | null {
  if (!Array.isArray(v)) return null;
  const out: PanelistEvent[] = [];
  for (const item of v) {
    if (!isRecord(item)) return null;
    if (typeof item['id'] !== 'string') return null;
    if (typeof item['k'] !== 'string') return null;
    out.push(item as unknown as PanelistEvent);
  }
  return out;
}

/**
 * TOTAL. Never throws; a corrupt, oversized or unreadable link becomes a reason string and a
 * recoverable screen, never a blank page (SPEC §3).
 */
export function decodeSpec(encoded: string, fallbackScenarioId: string): DecodeResult {
  if (encoded.length > MAX_ENCODED_BYTES) {
    return { ok: false, reason: 'That link is larger than the 64 KiB a shared world may carry.' };
  }
  let json: string;
  try {
    json = decodeURIComponent(encoded);
  } catch {
    return { ok: false, reason: 'That link is not valid percent-encoded text.' };
  }
  if (json.length > MAX_DECOMPRESSED_BYTES) {
    return { ok: false, reason: 'That link decodes to more than the 256 KiB limit.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, reason: 'That link does not contain a readable world.' };
  }
  if (!isRecord(parsed)) {
    return { ok: false, reason: 'That link does not contain a readable world.' };
  }
  const seed = parsed['seed'];
  if (typeof seed !== 'number' || !Number.isInteger(seed)) {
    return { ok: false, reason: 'That link carries no world seed, so nothing can be replayed.' };
  }
  const events = asEvents(parsed['events'] ?? []);
  if (events === null) {
    return { ok: false, reason: 'That link carries an action list this build cannot read.' };
  }
  if (events.length > MAX_EVENTS) {
    return { ok: false, reason: 'That link carries more than 500 actions, which is the replay limit.' };
  }
  const rulesVersion = parsed['rulesVersion'];
  const scenarioId = parsed['scenarioId'];
  const v = parsed['v'];
  return {
    ok: true,
    spec: {
      v: typeof v === 'number' ? v : CURRENT_SPEC_VERSION,
      seed,
      rulesVersion: typeof rulesVersion === 'string' ? rulesVersion : RULES_VERSION,
      scenarioId: typeof scenarioId === 'string' ? scenarioId : fallbackScenarioId,
      events,
    },
  };
}

export function encodeSpec(spec: WorldSpec): string {
  return encodeURIComponent(JSON.stringify({
    v: spec.v,
    seed: spec.seed,
    rulesVersion: spec.rulesVersion,
    scenarioId: spec.scenarioId,
    events: spec.events,
  }));
}

/* ────────────────────────────── the memoized fold ────────────────────────────── */

/**
 * Cache identity is `(seed, rulesVersion, scenarioId, prefixDigest)`. Prefix LENGTH is not an
 * identity — two different worlds of the same length would share a cache entry — so the digest
 * is over the actual canonicalised event prefix (CONTRACT §5.18).
 */
export function specCacheKey(spec: WorldSpec): string {
  return `${String(spec.seed)}|${spec.rulesVersion}|${spec.scenarioId}|${String(spec.events.length)}|`
    + prefixDigest(spec.seed, spec.rulesVersion, spec.events);
}

let cachedKey: string | null = null;
let cachedState: WorldState | null = null;

/** Fold a spec into a world. Memoized on the cache identity above. */
export function worldFor(spec: WorldSpec): WorldState {
  const key = specCacheKey(spec);
  if (cachedKey === key && cachedState !== null) return cachedState;
  const next = world(spec.seed, spec.events, spec.scenarioId);
  cachedKey = key;
  cachedState = next;
  return next;
}

/* ────────────────────────────── ids ────────────────────────────── */

function countLines(state: WorldState): number {
  let n = 0;
  for (const c of Object.values(state.observed.claims)) n += c.lines.length;
  return n;
}

/**
 * The entity counters a dispatch factory receives, so a new id is
 * `${prefix}_${1 + count of that kind}` taken from the CURRENT state (CONTRACT §0).
 *
 * Kinds with no stored population (`product`, `tin`, `hypothesis`, `workItem`) stay at zero:
 * hypotheses and work items are derived on read and never stored, and products and tax IDs
 * arrive as literals on an event payload rather than being minted here.
 */
export function countersOf(state: WorldState, eventCount: number): EntityCounters {
  return {
    ...ZERO_COUNTERS,
    provider: Object.keys(state.observed.providers).length,
    location: Object.keys(state.observed.locations).length,
    group: Object.keys(state.observed.groups).length,
    document: Object.keys(state.observed.documents).length,
    application: Object.keys(state.observed.applications).length,
    claim: Object.keys(state.observed.claims).length,
    claimLine: countLines(state),
    rosterSubmission: Object.keys(state.observed.rosterSubmissions).length,
    evidence: state.observed.evidence.length,
    evidenceRequest: Object.keys(state.observed.evidenceRequests).length,
    contradiction: Object.keys(state.observed.contradictions).length,
    investigation: Object.keys(state.workspace.investigations).length,
    proposal: Object.keys(state.proposals).length,
    assertion: Object.keys(state.assertions).length,
    event: eventCount,
  };
}

/** `ev_${1 + count}`. An event is not an entity, so it counts events, not world objects. */
export function nextEventIdFor(eventCount: number): EventId {
  return `ev_${String(eventCount + 1)}`;
}

/* ────────────────────────────── bounds ────────────────────────────── */

export type BoundCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string };

/** Every bound a dispatch could cross, checked BEFORE the event is appended. */
export function checkAppend(spec: WorldSpec, state: WorldState, advanceDays: number): BoundCheck {
  if (spec.events.length >= MAX_EVENTS) {
    return {
      ok: false,
      reason: 'This world is at the 500-action replay limit. A shared link carries at most that '
        + 'many, so the clock stops here rather than producing a world nobody can open.',
    };
  }
  if (advanceDays > 0 && state.meta.daysAdvanced + advanceDays > MAX_ADVANCED_DAYS) {
    return {
      ok: false,
      reason: 'This world is at the 730-day horizon. Credentialing is a 90-to-150-day process; '
        + 'two years is as far as a sandbox can honestly project.',
    };
  }
  return { ok: true };
}
