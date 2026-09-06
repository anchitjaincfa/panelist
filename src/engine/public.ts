/**
 * Reasoning + ALL arithmetic for the `public` domain.
 * A7 — landing, free readiness check, replay history, share UX, version banner, empty/error
 * states.
 *
 *  - `sim/internal/**` is unreachable from this file (Boundary 1, CI-enforced).
 *  - No `Date`, no `Math.random`, no `Intl`. Dates come from `engine/dates.ts`.
 *  - Display strings are produced here via `engine/format.ts`, because `view/` has no
 *    arithmetic.
 *  - Unknown inputs stay unknown. An unanswered readiness question is never a pass and never
 *    a fail.
 *
 * The rule PREDICATES live in `data/rulebook/public.ts` next to their citations, because they
 * contain no arithmetic. Everything countable, comparable-against-a-bound or formattable is
 * here, and there is exactly one implementation of each.
 */
import type { EpochDay } from '../core/brand';
import { epochDay } from '../core/brand';
import type { AssumptionValue } from '../core/events';
import type { RejectedEvent, WorldState } from '../core/world';
import {
  answerToString, applicableRequirements, CLOCK_JUMPS, MAX_ADVANCED_DAYS,
  MAX_DECOMPRESSED_BYTES, MAX_ENCODED_BYTES, MAX_EVENTS, MONTH_ABBR_BY_MM,
  DAY_OF_MONTH_BY_DD, READINESS_REQUIREMENTS, readinessHeadline, SANDBOX_CALENDAR,
  SANDBOX_START_ISO, verdictFor,
  type ReadinessRequirement, type ReadinessVerdict,
} from '../data/rulebook/public';
import { addDays, fromIso, toIso } from './dates';
import { dateDisplay, humanizeEnum, integer, percent } from './format';
import { divRound } from './money';

/* ────────────────────────────── the sandbox clock ────────────────────────────── */

export const SANDBOX_START_DAY: EpochDay = fromIso(SANDBOX_START_ISO);

/** Day index (0-based, from the sandbox start) for an epoch day. */
export function dayIndexOf(day: EpochDay): number {
  return day - SANDBOX_START_DAY;
}

export function sandboxDayIso(dayIndex: number): string {
  const clamped = clampDayIndex(dayIndex);
  return toIso(addDays(SANDBOX_START_DAY, clamped));
}

export function clampDayIndex(dayIndex: number): number {
  const n = Math.trunc(dayIndex);
  if (n < 0) return 0;
  if (n > MAX_ADVANCED_DAYS) return MAX_ADVANCED_DAYS;
  return n;
}

/** `'2026-03-15'` -> `'Mar 15, 2026'`, from lookups only. Verified against `format.dateDisplay`. */
export function isoToDisplay(iso: string): string {
  if (iso.length !== 10) return 'unknown';
  const mon = MONTH_ABBR_BY_MM[iso.slice(5, 7)];
  const dom = DAY_OF_MONTH_BY_DD[iso.slice(8, 10)];
  if (mon === undefined || dom === undefined) return 'unknown';
  return `${mon} ${dom}, ${iso.slice(0, 4)}`;
}

export function sandboxDayDisplay(dayIndex: number): string {
  return dateDisplay(addDays(SANDBOX_START_DAY, clampDayIndex(dayIndex)));
}

export type ClockJump = {
  readonly days: number;
  readonly label: string;
  /** False when the jump would cross the 730-day bound. */
  readonly available: boolean;
  /** The jump actually applied, clamped to the bound. Zero when unavailable. */
  readonly effectiveDays: number;
};

/**
 * The offered jumps, against the 730-day bound. A disabled control that explains itself beats
 * a control that silently does nothing.
 */
export function clockJumps(daysAdvanced: number): readonly ClockJump[] {
  const used = Math.trunc(daysAdvanced);
  const remaining = MAX_ADVANCED_DAYS - used;
  return CLOCK_JUMPS.map((days) => {
    const effectiveDays = days <= remaining ? days : (remaining > 0 ? remaining : 0);
    return {
      days,
      label: `+${integer(days)}d`,
      available: effectiveDays > 0,
      effectiveDays,
    };
  });
}

export function daysRemainingLabel(daysAdvanced: number): string {
  const remaining = MAX_ADVANCED_DAYS - Math.trunc(daysAdvanced);
  const clamped = remaining < 0 ? 0 : remaining;
  return `${integer(clamped)} of ${integer(MAX_ADVANCED_DAYS)} simulated days left`;
}

export function elapsedLabel(daysAdvanced: number): string {
  const n = Math.trunc(daysAdvanced);
  if (n === 0) return 'day 0 — nothing has happened yet';
  return n === 1 ? 'day 1 — 1 day elapsed' : `day ${integer(n)} — ${integer(n)} days elapsed`;
}

/* ────────────────────────────── shared-link bounds ────────────────────────────── */

export type BoundKey = 'encoded' | 'decompressed' | 'events' | 'days';

export type BoundBreach = {
  readonly bound: BoundKey;
  readonly actualLabel: string;
  readonly limitLabel: string;
  readonly explanation: string;
};

export type PayloadReport = {
  readonly withinLimits: boolean;
  readonly breaches: readonly BoundBreach[];
  readonly encodedLabel: string;
  readonly encodedFillPercent: string;
  readonly eventsLabel: string;
  readonly daysLabel: string;
};

/** `1536` -> `"1.5 KiB"`. Integer arithmetic only; `toFixed` is banned in engine. */
export function bytesLabel(bytes: number): string {
  const n = Math.trunc(bytes);
  if (n < 1024) return `${integer(n)} B`;
  const tenthsOfKib = divRound(n * 10, 1024);
  const whole = Math.floor(tenthsOfKib / 10);
  const frac = tenthsOfKib - whole * 10;
  return `${integer(whole)}.${String(frac)} KiB`;
}

/** Share of the encoded budget used, as a one-decimal percent string. */
export function encodedFillPercent(encodedBytes: number): string {
  const n = Math.trunc(encodedBytes);
  if (n < 0) return percent(0);
  return percent(divRound(n * 10000, MAX_ENCODED_BYTES));
}

export function checkPayload(input: {
  readonly encodedBytes: number;
  readonly decompressedBytes: number;
  readonly eventCount: number;
  readonly daysAdvanced: number;
}): PayloadReport {
  const breaches: BoundBreach[] = [];

  if (Math.trunc(input.encodedBytes) > MAX_ENCODED_BYTES) {
    breaches.push({
      bound: 'encoded',
      actualLabel: bytesLabel(input.encodedBytes),
      limitLabel: bytesLabel(MAX_ENCODED_BYTES),
      explanation:
        'The whole world travels inside the link, so the link has a size limit. This one is '
        + 'past it and cannot be read back.',
    });
  }
  if (Math.trunc(input.decompressedBytes) > MAX_DECOMPRESSED_BYTES) {
    breaches.push({
      bound: 'decompressed',
      actualLabel: bytesLabel(input.decompressedBytes),
      limitLabel: bytesLabel(MAX_DECOMPRESSED_BYTES),
      explanation:
        'The link expands to more than the reader will accept. A link that expands without '
        + 'bound is how a shared link becomes a hung tab.',
    });
  }
  if (Math.trunc(input.eventCount) > MAX_EVENTS) {
    breaches.push({
      bound: 'events',
      actualLabel: integer(input.eventCount),
      limitLabel: integer(MAX_EVENTS),
      explanation:
        'A world replays from its actions, and the reader replays at most 500 of them.',
    });
  }
  if (Math.trunc(input.daysAdvanced) > MAX_ADVANCED_DAYS) {
    breaches.push({
      bound: 'days',
      actualLabel: integer(input.daysAdvanced),
      limitLabel: integer(MAX_ADVANCED_DAYS),
      explanation:
        'The sandbox covers two years of simulated time. Past that the payer behaviour it '
        + 'models stops being something we are willing to show.',
    });
  }

  return {
    withinLimits: breaches.length === 0,
    breaches,
    encodedLabel: `${bytesLabel(input.encodedBytes)} of ${bytesLabel(MAX_ENCODED_BYTES)}`,
    encodedFillPercent: encodedFillPercent(input.encodedBytes),
    eventsLabel: `${integer(input.eventCount)} of ${integer(MAX_EVENTS)} actions`,
    daysLabel: `${integer(input.daysAdvanced)} of ${integer(MAX_ADVANCED_DAYS)} days`,
  };
}

/* ────────────────────────────── the free readiness check ────────────────────────────── */

export type ReadinessLine = {
  readonly key: string;
  readonly prompt: string;
  readonly verdict: ReadinessVerdict;
  readonly weight: ReadinessRequirement['weight'];
  readonly message: string;
  readonly citationSource: string;
  readonly citationNote: string;
  readonly lastVerified: string;
};

export type ReadinessOutcome = {
  readonly lines: readonly ReadinessLine[];
  readonly headline: string;
  readonly progressLabel: string;
  readonly answeredPercent: string;
  /** Unmet blockers, in requirement order. A payer will not process the packet without these. */
  readonly blockers: readonly ReadinessLine[];
  /** Unmet cautions: the packet moves, and then stalls or is clawed back. */
  readonly cautions: readonly ReadinessLine[];
  readonly unanswered: readonly ReadinessLine[];
  readonly nextSteps: readonly string[];
  readonly complete: boolean;
  readonly caveat: string;
};

const READINESS_CAVEAT =
  'This is a checklist of published credentialing requirements applied to what you told us. '
  + 'It is not a decision by any payer, it does not know your state or your panel, and it is '
  + 'not billing, legal or tax advice.';

export function readinessLines(
  answers: Readonly<Record<string, AssumptionValue>>,
): readonly ReadinessLine[] {
  return applicableRequirements(answers).map((req) => {
    const answer = answerToString(answers[req.key]);
    const verdict = verdictFor(req, answer);
    return {
      key: req.key,
      prompt: req.prompt,
      verdict,
      weight: req.weight,
      message:
        verdict === 'met' ? req.ifMet
          : verdict === 'unmet' ? req.ifUnmet
            : 'Not answered, so this one stays open. An unanswered question is not a pass.',
      citationSource: req.citation.source,
      citationNote: req.citation.note ?? req.citation.value,
      lastVerified: req.citation.lastVerified,
    };
  });
}

export function evaluateReadiness(
  answers: Readonly<Record<string, AssumptionValue>>,
): ReadinessOutcome {
  const lines = readinessLines(answers);
  const answered = lines.filter((l) => l.verdict !== 'unknown');
  const met = lines.filter((l) => l.verdict === 'met');
  const blockers = lines.filter((l) => l.verdict === 'unmet' && l.weight === 'blocker');
  const cautions = lines.filter((l) => l.verdict === 'unmet' && l.weight === 'caution');
  const unanswered = lines.filter((l) => l.verdict === 'unknown');
  const complete = unanswered.length === 0;

  const answeredPercent = lines.length === 0
    ? percent(null)
    : percent(divRound(answered.length * 10000, lines.length));

  const headline = readinessHeadline({
    blockers: blockers.length,
    cautions: cautions.length,
    unanswered: unanswered.length,
    met: met.length,
    total: lines.length,
  });

  const nextSteps: string[] = [];
  for (const b of blockers) nextSteps.push(b.message);
  for (const c of cautions) nextSteps.push(c.message);
  if (!complete) {
    nextSteps.push(
      `${integer(unanswered.length)} question${unanswered.length === 1 ? '' : 's'} `
      + 'still open. Answer them and the same rules run again.',
    );
  }
  if (nextSteps.length === 0) {
    nextSteps.push(
      'Nothing on this list is blocking a filing. What is left is payer-specific: routing, '
      + 'panel status and how long each one takes — which is what the sandbox models.',
    );
  }

  return {
    lines,
    headline,
    progressLabel: `${integer(met.length)} of ${integer(lines.length)} requirements met`,
    answeredPercent,
    blockers,
    cautions,
    unanswered,
    nextSteps,
    complete,
    caveat: READINESS_CAVEAT,
  };
}

/**
 * The Note text written when a visitor adopts a readiness result into the sandbox. A
 * deterministic template — there is no model anywhere in this product.
 */
export function readinessAdoptionNote(
  answers: Readonly<Record<string, AssumptionValue>>,
): string {
  const outcome = evaluateReadiness(answers);
  const parts: string[] = [
    `Readiness check adopted: ${outcome.progressLabel}.`,
  ];
  if (outcome.blockers.length > 0) {
    parts.push(`Blocking: ${outcome.blockers.map((b) => b.key).join(', ')}.`);
  }
  if (outcome.cautions.length > 0) {
    parts.push(`Watch: ${outcome.cautions.map((c) => c.key).join(', ')}.`);
  }
  if (outcome.unanswered.length > 0) {
    parts.push(`Unanswered: ${outcome.unanswered.map((u) => u.key).join(', ')}.`);
  }
  parts.push('Answers are the visitor’s own statements, not verified facts.');
  return parts.join(' ');
}

export const READINESS_TOTAL_QUESTIONS = READINESS_REQUIREMENTS.length;

/* ────────────────────────────── replay history ──────────────────────────────
 * The download replays what was done in this sandbox. It is not a compliance record: a
 * client-side event list cannot establish who did what.
 * ─────────────────────────────────────────────────────────────────────────── */

export function eventKindLabel(kind: string): string {
  return humanizeEnum(splitCamel(kind));
}

function splitCamel(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const ch = s.charAt(i);
    const lower = ch.toLowerCase();
    if (ch !== lower && i > 0) out += '_';
    out += lower;
  }
  return out;
}

export type RejectionLine = {
  readonly eventId: string;
  readonly kindLabel: string;
  readonly code: string;
  readonly detail: string;
  readonly dayLabel: string;
};

export function rejectionLines(rejected: readonly RejectedEvent[]): readonly RejectionLine[] {
  return rejected.map((r) => ({
    eventId: r.eventId,
    kindLabel: eventKindLabel(String(r.k)),
    code: r.code,
    detail: r.detail,
    dayLabel: dateDisplay(r.atDay),
  }));
}

export type ReplaySummary = {
  readonly eventCountLabel: string;
  readonly daysAdvancedLabel: string;
  readonly todayLabel: string;
  readonly rejectedLabel: string;
  readonly seedLabel: string;
};

export function replaySummary(state: WorldState): ReplaySummary {
  return {
    eventCountLabel: `${integer(state.meta.eventCount)} of ${integer(MAX_EVENTS)} actions`,
    daysAdvancedLabel:
      `${integer(state.meta.daysAdvanced)} of ${integer(MAX_ADVANCED_DAYS)} simulated days`,
    todayLabel: dateDisplay(state.meta.today),
    rejectedLabel: state.rejected.length === 0
      ? 'no rejected actions'
      : `${integer(state.rejected.length)} rejected action`
        + `${state.rejected.length === 1 ? '' : 's'}, recorded as no-ops`,
    seedLabel: integer(state.meta.seed),
  };
}

/* ────────────────────────────── the version envelope ────────────────────────────── */

export function rulesVersionMessage(linkVersion: string, currentVersion: string): string {
  return `This world was generated under rulebook ${linkVersion}. The current rulebook is `
    + `${currentVersion}. Cited rates, timely-filing windows and process rules may have `
    + 'changed since, so the numbers below are the old ones. Replaying re-runs exactly the '
    + 'same actions against the current rulebook.';
}

/** Re-exported so the app layer never re-derives a bound. */
export {
  MAX_ADVANCED_DAYS, MAX_DECOMPRESSED_BYTES, MAX_ENCODED_BYTES, MAX_EVENTS,
} from '../data/rulebook/public';

/** Day 0 as an `EpochDay`, for callers that need to build a day from an index. */
export function dayFromIndex(dayIndex: number): EpochDay {
  return epochDay(SANDBOX_START_DAY + clampDayIndex(dayIndex));
}

/** The compiled calendar length, asserted against `engine/dates.ts` in the public tests. */
export const SANDBOX_CALENDAR_LENGTH = SANDBOX_CALENDAR.length;
