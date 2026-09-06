/**
 * Reasoning + ALL arithmetic for the mechanical world: the clock, the action budget, and the
 * cold-start import.
 *
 * INTEGRATION. This domain had no breadth owner, so its four handlers were still
 * `NOT_IMPLEMENTED` after every other agent landed. The effect was invisible in nine green
 * test suites and total on screen: every event in `/demo/cold-start` fell into `state.rejected`
 * and the scenario rendered as a blank product. `state.rejected.length === 0` on all four
 * scenarios is now asserted in `src/test/integration/scenarios.test.ts`.
 *
 * Rules that apply here:
 *  - `sim/internal/**` is unreachable from this file (Boundary 1, CI-enforced). The evidence
 *    factory below therefore duplicates the SHAPE of `sim/internal/world/evidence.ts`'s and
 *    reads the same rulebook priors — it may not import it.
 *  - No `Date`, no `Math.random`, no `Intl`. Dates come from `engine/dates.ts`.
 *  - Display strings are produced here, because `view/` has no arithmetic.
 */
import type { EpochDay } from '../core/brand';
import type { EvidenceChannel, EvidenceQuestion, SubjectRef } from '../core/events';
import type { ContradictionId, EvidenceId } from '../core/ids';
import type { Contradiction, Evidence, WorldState } from '../core/world';
import { channelActionCost, channelLatencyDays } from '../data/rulebook/actions';
import { channelPrior, channelRank } from '../data/rulebook/channels';
import type { ImportedArtifact } from '../fixtures/coldstart';
import { diffDays, toIso } from './dates';
import { integer } from './format';

/* ────────────────────────────── the clock ────────────────────────────── */

/** How far the world has moved from the day it opened on. Never read from a wall clock. */
export function daysAdvanced(state: WorldState): number {
  return state.meta.daysAdvanced;
}

/** Simulated days between the world's start and today, computed rather than trusted. */
export function elapsedDays(state: WorldState): number {
  return diffDays(state.meta.startDay, state.meta.today);
}

export function todayIso(state: WorldState): string {
  return toIso(state.meta.today);
}

export function startIso(state: WorldState): string {
  return toIso(state.meta.startDay);
}

/** `Day.fromToday` for the day the world opened on: today is 0, so this is never positive. */
export function startFromToday(state: WorldState): number {
  return diffDays(state.meta.today, state.meta.startDay);
}

export function daysAdvancedLabel(state: WorldState): string {
  const n = daysAdvanced(state);
  return n === 1 ? '1 day advanced' : `${integer(n)} days advanced`;
}

/* ────────────────────────────── the action budget ────────────────────────────── */

export function actionsLeftToday(state: WorldState): number {
  const left = state.budget.actionsPerDay - state.budget.actionsUsedToday;
  return left < 0 ? 0 : left;
}

export function budgetLabels(state: WorldState): {
  readonly usedToday: string;
  readonly perDay: string;
  readonly usedTotal: string;
  readonly leftToday: string;
} {
  return {
    usedToday: integer(state.budget.actionsUsedToday),
    perDay: integer(state.budget.actionsPerDay),
    usedTotal: integer(state.budget.actionsUsedTotal),
    leftToday: integer(actionsLeftToday(state)),
  };
}

/* ────────────────────────────── the cold-start import ────────────────────────────── */

/**
 * Imported artifacts occupy `evd_100_000 +`. Passive arrivals from the simulator take
 * `evd_1..evd_499` and answers to paid requests `evd_500+`, so an import can never collide
 * with either, and the id carries no information about what the artifact says.
 */
export const IMPORTED_EVIDENCE_ID_BASE = 100_000;

export function importedEvidenceId(ordinal: number): EvidenceId {
  // `String`, not `integer`: `integer` groups thousands for DISPLAY and an id is not display.
  return `evd_${String(IMPORTED_EVIDENCE_ID_BASE + ordinal)}`;
}

export function importedContradictionId(ordinal: number): ContradictionId {
  return `ctr_${String(IMPORTED_EVIDENCE_ID_BASE + ordinal)}`;
}

/**
 * Build one `Evidence` from an imported artifact.
 *
 * `observedOn` is the day the OPERATOR could first see it — which for an import is the day the
 * folder was loaded, NOT the day the payer wrote the document. `issuedOn` keeps the real
 * issue date and therefore precedes it, and that gap is exactly the lag the product is about.
 */
export function importedEvidence(a: ImportedArtifact, observedOn: EpochDay): Evidence {
  const prior = channelPrior(a.channel);
  const id = importedEvidenceId(a.ordinal);
  return {
    id,
    subject: a.subject,
    question: a.question,
    source: {
      channel: a.channel,
      locator: a.locator,
      requestId: null,
      // Copied in AT OBSERVATION TIME so a replay is stable across rulebook versions.
      priorCorrectBp: prior === null ? 5000 : prior.priorCorrectBp,
      isDocumentary: prior !== null && prior.isDocumentary,
    },
    observedOn,
    issuedOn: a.issuedIso,
    assertedEffectiveDate: a.assertedEffectiveIso,
    assertedTermDate: a.assertedTermIso,
    content: a.content,
    supersedes: null,
    supersededBy: null,
    supersessionBasis: 'none',
    contradictionIds: [],
    cost: {
      // An import costs nothing: the paper was already in the drawer.
      actions: 0,
      latencyDays: channelLatencyDays(a.channel),
      moneyCents: 0,
    },
    confirmation: {
      criterion: prior === null ? 'never_confirming' : prior.criterion,
      requiresCorroborationFrom: prior === null ? [] : prior.requiresCorroborationFrom,
      minimumCorroboratingSources: prior === null ? 1 : prior.minimumCorroboratingSources,
    },
    ord: [observedOn, channelRank(a.channel), id],
  };
}

export function importedContradiction(input: {
  readonly ordinal: number;
  readonly subject: SubjectRef;
  readonly question: EvidenceQuestion;
  readonly evidenceIds: readonly EvidenceId[];
  readonly detectedOn: EpochDay;
}): Contradiction {
  return {
    id: importedContradictionId(input.ordinal),
    subject: input.subject,
    question: input.question,
    evidenceIds: input.evidenceIds,
    detectedOn: input.detectedOn,
    // NEVER auto-resolved. Only `ResolveContradiction`, an operator act, closes one.
    resolvedOn: null,
    keptEvidenceId: null,
    rationale: null,
    reopenedOn: null,
  };
}

/** Action cost of a channel, re-exported so handlers never invent a second budget rule. */
export function channelCost(channel: EvidenceChannel): number {
  return channelActionCost(channel);
}

/* ────────────────────────────── cold-start readout ────────────────────────────── */

export type ImportSummary = {
  readonly importedFixtureCount: number;
  readonly importedFixtureCountLabel: string;
  readonly mappingCount: number;
  readonly decidedCount: number;
  readonly blockingCount: number;
  readonly progressLabel: string;
};

/** What the operator still has to decide before anything downstream can be trusted. */
export function importSummary(state: WorldState): ImportSummary {
  const rows = Object.values(state.workspace.importMappings);
  let decided = 0;
  for (const r of rows) {
    if (r.decidedOn !== null) decided += 1;
  }
  const blocking = rows.length - decided;
  return {
    importedFixtureCount: state.workspace.importedFixtureIds.length,
    importedFixtureCountLabel: integer(state.workspace.importedFixtureIds.length),
    mappingCount: rows.length,
    decidedCount: decided,
    blockingCount: blocking < 0 ? 0 : blocking,
    progressLabel: `${integer(decided)} of ${integer(rows.length)} rows decided`,
  };
}
