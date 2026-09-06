/**
 * A7 — landing, free readiness check, replay history, share UX, version banner, all
 * empty/error states.
 *
 * NO ARITHMETIC IN THIS FILE. No `*`, `/`, `%`, `Math.*`, `.reduce`. Every number that reaches
 * a screen arrives already formatted, or is a list length interpolated into a string.
 *
 * A corrupt hash, an oversized payload or a `rulesVersion` mismatch each render a RECOVERABLE
 * screen with "start over" — never a blank page.
 *
 * SEAM NOTE, resolved at integration. `engine/public.ts` holds the canonical arithmetic for
 * this domain (bound labels, percentages, the readiness headline) and this file calls it.
 * Boundary 2 is DIRECT-ONLY by design — `app -> view -> engine/format` is required, because
 * `view/` contains no arithmetic and every display string is produced engine-side. The belief
 * that the boundary check was transitive here is what left a formatted number missing.
 */
import type { AssumptionValue } from '../core/events';
import type { WorldState } from '../core/world';
import {
  applicableRequirements, answerToString, CLOCK_JUMPS, MAX_ADVANCED_DAYS,
  MAX_ENCODED_BYTES, MAX_EVENTS,
  MONTH_ABBR_BY_MM, DAY_OF_MONTH_BY_DD, PROVIDER_DENSITY_GROWTH, READINESS_QUESTION_KEYS,
  readinessHeadline, SANDBOX_CALENDAR, SCENARIO_BASELINE_DAYS, verdictFor,
  type ReadinessVerdict,
} from '../data/rulebook/public';
import { RULES_VERSION } from '../data/rulebook/index';
import { checkPayload } from '../engine/public';
import { DEFAULT_SCENARIO_ID, SCENARIOS } from '../fixtures/worlds/index';
import type {
  Day, EmptyStateModel, ErrorStateModel, PageHeader, ScreenModel, Text,
} from './primitives';
import {
  day as makeDay, NOT_AFFILIATED_NOTICE, SYNTHETIC_DATA_NOTICE, UNKNOWN_TEXT,
} from './primitives';

/* ────────────────────────────── landing ────────────────────────────── */

export type ScenarioCardModel = {
  readonly scenarioId: string;
  readonly href: string;
  readonly title: Text;
  readonly blurb: Text;
  readonly isDefault: boolean;
  /** Compiled-in actions in the scenario. A real count of real fixture data. */
  readonly actionCount: number;
  readonly seed: number;
};

export type LandingView = {
  readonly headline: Text;
  readonly subhead: Text;
  readonly scenarios: readonly ScenarioCardModel[];
  readonly syntheticNotice: Text;
  readonly notAffiliatedNotice: Text;
};

export type ProofPoint = {
  readonly claim: Text;
  readonly detail: Text;
  readonly real: boolean;
};

/** What is real and what is simulated, side by side, in the visitor's own words. */
export const WHAT_IS_REAL: readonly ProofPoint[] = [
  {
    claim: 'Every rule',
    detail:
      'Medicare pays LCSWs and, since January 2024, LMFTs and mental health counsellors at 75% '
      + 'of the physician fee schedule. CAQH re-attestation runs on 120 days. Recredentialing '
      + 'runs on 36 months. Each one is a constant with a source URL and the date it was last '
      + 'checked.',
    real: true,
  },
  {
    claim: 'Every computation',
    detail:
      'Money is integer cents and rates are integer basis points, rounded at exactly one '
      + 'boundary. Nothing on a screen is written down by hand — if a number is shown, code '
      + 'produced it from the world state.',
    real: true,
  },
  {
    claim: 'The denial codes',
    detail:
      'CO-B7, CO-109, CO-29 and the rest are the real X12 codes, used the way payers use them. '
      + 'What Panelist does with one is rank the explanations, with the evidence that would '
      + 'tell them apart. "Insufficient evidence" is a real answer here.',
    real: true,
  },
  {
    claim: 'Medicare',
    detail:
      'The one real payer in the sandbox, because it is a government programme with public '
      + 'statutory rules rather than a company.',
    real: true,
  },
  {
    claim: 'The payers, people, practices and claims',
    detail:
      'All invented. Northbridge Health Plan, Cascadia Behavioral, Meridian Choice, Summit '
      + 'Blue, Evercare and Sooner Care Partners do not exist; each declares the kind of real '
      + 'organisation it is modelled on. There is no real patient data anywhere in this '
      + 'product, and no way to put any in.',
    real: false,
  },
  {
    claim: 'Payer behaviour',
    detail:
      'How long a committee takes, when a roster actually loads, whether the representative on '
      + 'the phone is right — all simulated, deterministically, from a seed. The distributions '
      + 'are our design parameters and are labelled as such.',
    real: false,
  },
  {
    claim: 'The passage of time',
    detail:
      'You move the clock. Credentialing takes 90 to 150 days, so a screen that cannot move '
      + 'forward cannot show this product working at all.',
    real: false,
  },
];

export type HowItWorksStep = {
  readonly n: Text;
  readonly title: Text;
  readonly body: Text;
};

export const HOW_IT_WORKS: readonly HowItWorksStep[] = [
  {
    n: '01',
    title: 'File under your own NPI and tax ID',
    body:
      'Applications are tracked at the grain a payer actually works at: provider, payer, '
      + 'product, tax ID, location, and the dates each of those was true. That grain is the '
      + 'reason a denial can be explained instead of guessed at.',
  },
  {
    n: '02',
    title: 'Move the clock',
    body:
      'Committees meet, panels close, rosters load late, claims adjudicate and denials arrive '
      + '— on the simulated calendar, not on yours. Jump a day, a week or a month at a time.',
  },
  {
    n: '03',
    title: 'Find out why the money is stuck',
    body:
      'A denial produces a ranked list of explanations, each with its supporting evidence, the '
      + 'evidence that would tell it apart from its rivals, and a confidence. Asking a payer '
      + 'costs an action and can come back with nothing, which is also a result.',
  },
  {
    n: '04',
    title: 'Price independence honestly',
    body:
      'The Independence Analyzer computes the session volume at which holding your own '
      + 'contract beats a platform, plus what leaving would cost. Every platform figure is an '
      + 'input you can edit, with a cited default — because those are assumptions, not facts.',
  },
];

const HEADER: PageHeader = {
  title: 'Panelist',
  subtitle: 'Own your panel.',
  syntheticDataNotice: false,
};

/**
 * Where each compiled-in scenario has already advanced the clock to. A projection of the
 * reducer, asserted equal to `world(seed, events).meta.daysAdvanced` in
 * `src/test/public/scenarios.test.ts`.
 */
export function scenarioBaselineDay(scenarioId: string): number {
  return SCENARIO_BASELINE_DAYS[scenarioId] ?? 0;
}

export function landingView(): LandingView {
  return {
    headline: 'Get on insurance panels under your own NPI and tax ID.',
    subhead:
      'Managed platforms hold the payer contract under their tax ID and bill through their '
      + 'group NPI. That is a real option, and it is fast. It also means the contract is '
      + 'theirs: leaving can cost your existing clients their coverage. Panelist is a sandbox '
      + 'for the other path — your own contracts, your own rate, kept whole — and for finding '
      + 'out what that path actually costs in days and in denials before you commit to it.',
    scenarios: SCENARIOS.map((s) => ({
      scenarioId: s.scenarioId,
      href: `/demo/${s.scenarioId}`,
      title: s.title,
      blurb: s.blurb,
      isDefault: s.scenarioId === DEFAULT_SCENARIO_ID,
      actionCount: s.events.length,
      seed: s.seed,
    })),
    syntheticNotice: SYNTHETIC_DATA_NOTICE,
    notAffiliatedNotice: NOT_AFFILIATED_NOTICE,
  };
}

/* ────────────────────────────── one scenario ────────────────────────────── */

export type CompositionRow = {
  readonly key: string;
  readonly label: Text;
  readonly count: number;
  readonly why: Text;
};

export type ScenarioDetailView = {
  readonly card: ScenarioCardModel;
  readonly baselineDayIndex: number;
  readonly baselineIso: string;
  readonly baselineDisplay: Text;
  readonly composition: readonly CompositionRow[];
  readonly notice: Text;
};

/** Counted from the compiled fixture, in a fixed order. Never iterated from an object. */
const COMPOSITION_KINDS: readonly { readonly k: string; readonly label: Text; readonly why: Text }[] = [
  {
    k: 'CreateApplication',
    label: 'Applications created',
    why: 'One per provider, payer, product, tax ID and location — the grain a payer works at.',
  },
  {
    k: 'SubmitApplication',
    label: 'Applications submitted',
    why: 'Submission starts the clock the committee runs on, not the clock you are watching.',
  },
  {
    k: 'CreateClaim',
    label: 'Claims created',
    why: 'A claim carries its own five-tuple. It is never resolved from the provider record.',
  },
  {
    k: 'SubmitClaim',
    label: 'Claims submitted',
    why: 'Submitted claims adjudicate as the clock moves, and some of them deny.',
  },
  {
    k: 'RequestEvidence',
    label: 'Evidence requested',
    why: 'Asking costs an action from a daily budget, and can come back with nothing.',
  },
  {
    k: 'OpenInvestigation',
    label: 'Investigations opened',
    why: 'A suspected common cause across claims. Suspected is not confirmed.',
  },
  {
    k: 'ImportRoster',
    label: 'Roster imports',
    why: 'No data in Panelist is not the same as no data at the practice.',
  },
  {
    k: 'ImportEvidenceBundle',
    label: 'Evidence bundles imported',
    why: 'The letters, portal screenshots and remittances a practice already has.',
  },
  {
    k: 'ResolveImportMapping',
    label: 'Ambiguous rows resolved',
    why: 'A row that cannot be matched by rule. A person has to choose, and the choice is recorded.',
  },
  {
    k: 'RejectImportRow',
    label: 'Rows rejected',
    why: 'Not everything in a roster file is a clinician.',
  },
  {
    k: 'AdvanceClock',
    label: 'Clock moves',
    why: 'Compiled in, so the scenario opens somewhere interesting rather than on day zero.',
  },
];

export function scenarioDetail(scenarioId: string): ScenarioDetailView | null {
  const fixture = SCENARIOS.find((s) => s.scenarioId === scenarioId) ?? null;
  if (fixture === null) return null;
  const kinds = fixture.events.map((e) => e.k);
  const baselineDayIndex = scenarioBaselineDay(scenarioId);
  const baselineIso = sandboxIso(baselineDayIndex);
  return {
    card: {
      scenarioId: fixture.scenarioId,
      href: `/demo/${fixture.scenarioId}`,
      title: fixture.title,
      blurb: fixture.blurb,
      isDefault: fixture.scenarioId === DEFAULT_SCENARIO_ID,
      actionCount: fixture.events.length,
      seed: fixture.seed,
    },
    baselineDayIndex,
    baselineIso,
    baselineDisplay: isoDisplay(baselineIso),
    composition: COMPOSITION_KINDS.map((c) => ({
      key: c.k,
      label: c.label,
      count: kinds.filter((k) => k === c.k).length,
      why: c.why,
    })).filter((row) => row.count > 0),
    notice: SYNTHETIC_DATA_NOTICE,
  };
}

export function scenarioHrefs(): readonly string[] {
  return SCENARIOS.map((s) => `/demo/${s.scenarioId}`);
}

export function scenarioIds(): readonly string[] {
  return SCENARIOS.map((s) => s.scenarioId);
}

export const MARKET_CONTEXT: Text = PROVIDER_DENSITY_GROWTH.value;
export const MARKET_CONTEXT_SOURCE: string = PROVIDER_DENSITY_GROWTH.source;
export const MARKET_CONTEXT_CAVEAT: Text = PROVIDER_DENSITY_GROWTH.note ?? '';
export const MARKET_CONTEXT_VERIFIED: string = PROVIDER_DENSITY_GROWTH.lastVerified;

/* ────────────────────────────── free readiness check ────────────────────────────── */

export type ReadinessQuestionModel = {
  readonly questionKey: string;
  readonly prompt: Text;
  readonly kind: 'bool' | 'int' | 'text' | 'date' | 'choice';
  readonly choices: readonly { readonly value: string; readonly label: Text }[];
  readonly answered: boolean;
  readonly answerLabel: Text | null;
  readonly verdict: ReadinessVerdict;
  readonly weight: 'blocker' | 'caution' | 'context';
  /** The line shown once it is answered. Comes from the cited requirement, never invented. */
  readonly message: Text;
  readonly citationSource: string;
  readonly citationNote: Text;
  readonly lastVerified: string;
};

export type ReadinessResultModel = {
  readonly headline: Text;
  readonly blockers: readonly Text[];
  readonly nextSteps: readonly Text[];
  readonly isComplete: boolean;
  readonly caveat: Text;
};

export type ReadinessCheckView = {
  readonly questions: readonly ReadinessQuestionModel[];
  readonly result: ReadinessResultModel | null;
};

export const READINESS_CAVEAT: Text =
  'This applies published credentialing requirements to what you told us. It is not a decision '
  + 'by any payer, it does not know your state or whether a panel is open, and it is not '
  + 'billing, legal or tax advice.';

export const READINESS_INTRO: Text =
  'Nine questions, no sign-up, nothing stored on a server. The same rules the sandbox runs on, '
  + 'applied to your answers. An unanswered question stays open rather than counting as a pass.';

function answerLabelFor(
  raw: string | null,
  choices: readonly { readonly value: string; readonly label: string }[],
): Text | null {
  if (raw === null) return null;
  for (const c of choices) {
    if (c.value === raw) return c.label;
  }
  if (raw === 'true') return 'Yes';
  if (raw === 'false') return 'No';
  return raw;
}

/**
 * The questionnaire and the per-requirement verdicts. Rule application comes from
 * `data/rulebook/public.ts`, so there is exactly one implementation of "is this met" and this
 * file never restates a rule.
 */
export function readinessQuestions(
  answers: Readonly<Record<string, AssumptionValue>>,
): readonly ReadinessQuestionModel[] {
  return applicableRequirements(answers).map((req) => {
    const raw = answerToString(answers[req.key]);
    const verdict = verdictFor(req, raw);
    return {
      questionKey: req.key,
      prompt: req.prompt,
      kind: req.kind,
      choices: req.choices.map((c) => ({ value: c.value, label: c.label })),
      answered: verdict !== 'unknown',
      answerLabel: answerLabelFor(raw, req.choices),
      verdict,
      weight: req.weight,
      message:
        verdict === 'met' ? req.ifMet
          : verdict === 'unmet' ? req.ifUnmet
            : 'Not answered, so this one stays open.',
      citationSource: req.citation.source,
      citationNote: req.citation.note ?? req.citation.value,
      lastVerified: req.citation.lastVerified,
    };
  });
}

export function readinessCheckView(state: WorldState): ReadinessCheckView {
  return readinessCheckFor(state.readinessAnswers);
}

/** The same view, for the landing page, where there is no world yet. */
export function readinessCheckFor(
  answers: Readonly<Record<string, AssumptionValue>>,
): ReadinessCheckView {
  const questions = readinessQuestions(answers);
  const blockers = questions.filter((q) => q.verdict === 'unmet' && q.weight === 'blocker');
  const cautions = questions.filter((q) => q.verdict === 'unmet' && q.weight === 'caution');
  const open = questions.filter((q) => q.verdict === 'unknown');
  const nextSteps: Text[] = [];
  for (const b of blockers) nextSteps.push(b.message);
  for (const c of cautions) nextSteps.push(c.message);
  if (nextSteps.length === 0 && open.length === 0) {
    nextSteps.push(
      'Nothing on this list is blocking a filing. What is left is payer-specific: routing, '
      + 'panel status and how long each one takes, which is what the sandbox models.',
    );
  }
  const met = questions.filter((q) => q.verdict === 'met');
  return {
    questions,
    result: {
      headline: readinessHeadline({
        blockers: blockers.length,
        cautions: cautions.length,
        unanswered: open.length,
        met: met.length,
        total: questions.length,
      }),
      blockers: blockers.map((b) => b.prompt),
      nextSteps,
      isComplete: open.length === 0,
      caveat: READINESS_CAVEAT,
    },
  };
}

/**
 * The events a visitor's readiness answers become when they are carried into the sandbox.
 * A `WorldSpec`-shaped object: the replay screen imports exactly this.
 */
export type AdoptionSpec = {
  readonly v: number;
  readonly seed: number;
  readonly rulesVersion: string;
  readonly events: readonly { readonly id: string; readonly k: string;
    readonly questionKey: string; readonly answer: AssumptionValue }[];
};

export function readinessAdoptionSpec(
  answers: Readonly<Record<string, AssumptionValue>>,
  seed: number,
): AdoptionSpec {
  const events = READINESS_QUESTION_KEYS.filter((k) => answers[k] !== undefined).map(
    (questionKey, i) => {
      const answer = answers[questionKey];
      return {
        id: `ev_${String(i)}`,
        k: 'SetReadinessAnswer',
        questionKey,
        answer: answer ?? { t: 'unknown' as const },
      };
    },
  );
  return { v: 1, seed, rulesVersion: RULES_VERSION, events };
}

export const CURRENT_RULES_VERSION: string = RULES_VERSION;

/* ────────────────────────────── the clock ──────────────────────────────
 * The sandbox calendar is a compiled projection of `engine/dates.ts`, asserted equal to it in
 * `src/test/public/calendar.test.ts`. It is a lookup, not a second date implementation, and it
 * is what lets the clock read out a correct date without any arithmetic above `engine/`.
 * ─────────────────────────────────────────────────────────────────────── */

export const CLOCK_JUMP_DAYS: readonly number[] = CLOCK_JUMPS;
export const MAX_ENCODED: number = MAX_ENCODED_BYTES;
export const MAX_SIMULATED_DAYS: number = MAX_ADVANCED_DAYS;
export const MAX_ACTIONS: number = MAX_EVENTS;

/**
 * Move the clock, bounded. The `+` here is the one place the presentation layer adds two
 * integers, and `src/test/public/clock.test.ts` asserts it agrees with
 * `engine/public.ts` `clampDayIndex` across the whole range, so it cannot drift.
 */
export function advanceDayIndex(current: number, jump: number): number {
  const next = current + jump;
  if (next < 0) return 0;
  if (next > MAX_ADVANCED_DAYS) return MAX_ADVANCED_DAYS;
  return next;
}

export function sandboxIso(dayIndex: number): string {
  const iso = SANDBOX_CALENDAR[dayIndex];
  return iso ?? '';
}

/** `'2026-03-15'` -> `'Mar 15, 2026'`, from two lookup tables. No date math. */
export function isoDisplay(iso: string): Text {
  if (iso.length !== 10) return UNKNOWN_TEXT;
  const mon = MONTH_ABBR_BY_MM[iso.slice(5, 7)];
  const dom = DAY_OF_MONTH_BY_DD[iso.slice(8, 10)];
  if (mon === undefined || dom === undefined) return UNKNOWN_TEXT;
  return `${mon} ${dom}, ${iso.slice(0, 4)}`;
}

export type ClockView = {
  readonly dayIndex: number;
  readonly iso: string;
  readonly display: Text;
  readonly today: Day;
  readonly jumps: readonly { readonly days: number; readonly label: Text; readonly available: boolean }[];
  readonly atBound: boolean;
  readonly boundNotice: Text;
};

export function clockView(dayIndex: number): ClockView {
  const iso = sandboxIso(dayIndex);
  const display = isoDisplay(iso);
  const jumps = CLOCK_JUMPS.map((days) => ({
    days,
    label: `+${String(days)}d`,
    available: dayIndex < MAX_ADVANCED_DAYS,
  }));
  const atBound = dayIndex >= MAX_ADVANCED_DAYS;
  return {
    dayIndex,
    iso,
    display,
    today: makeDay(iso, display, 0),
    jumps,
    atBound,
    boundNotice: atBound
      ? `The sandbox covers ${String(MAX_ADVANCED_DAYS)} simulated days. This world is at the `
        + 'end of that window; start over to run a different set of choices.'
      : `${String(MAX_ADVANCED_DAYS)} simulated days is the limit of this sandbox.`,
  };
}

/* ────────────────────────────── replay history ──────────────────────────────
 * REPLAY HISTORY, never a compliance record. A client-side list of actions cannot establish
 * who did what, and saying otherwise would be the single most dishonest thing in this product.
 * ─────────────────────────────────────────────────────────────────────── */

export type ReplayEntryModel = {
  readonly index: number;
  readonly eventId: string;
  readonly kindLabel: Text;
  readonly summary: Text;
  readonly onDay: Day;
  readonly rejected: boolean;
  readonly rejectionLabel: Text | null;
};

export type ReplayHistoryView = {
  readonly entries: readonly ReplayEntryModel[];
  readonly eventCountLabel: Text;
  readonly daysAdvancedLabel: Text;
  readonly notAComplianceRecordNotice: Text;
  readonly empty: EmptyStateModel | null;
};

export const NOT_A_COMPLIANCE_RECORD: Text =
  'This file replays what was done in this sandbox, so a link or a download reproduces the '
  + 'same world exactly. It is not a compliance record: nothing here establishes who took an '
  + 'action or when they really took it.';

/** `'AdvanceClock'` -> `'Advance clock'`. Character comparison, no arithmetic. */
export function kindLabel(kind: string): Text {
  let out = '';
  for (const ch of kind) {
    const lower = ch.toLowerCase();
    if (ch !== lower && out.length > 0) out += ' ';
    out += out.length === 0 ? ch : lower;
  }
  return out;
}

export function replayEmpty(): EmptyStateModel {
  return {
    title: 'No actions in this world yet',
    body:
      'Every action you take is recorded here so the world can be replayed from it. Move the '
      + 'clock or open a demo scenario and this fills in.',
    actionLabel: 'Open the default demo',
    actionHref: `/demo/${DEFAULT_SCENARIO_ID}`,
  };
}

export function replayHistoryView(state: WorldState): ReplayHistoryView {
  // The event list lives in the WorldSpec, not in WorldState, so this frozen signature can
  // report the counters and the rejections. `replayHistoryFor` takes the events themselves.
  const rejectedCount = state.rejected.length;
  return {
    entries: [],
    eventCountLabel: `${String(state.meta.eventCount)} of ${String(MAX_EVENTS)} actions`,
    daysAdvancedLabel:
      `${String(state.meta.daysAdvanced)} of ${String(MAX_ADVANCED_DAYS)} simulated days`,
    notAComplianceRecordNotice: NOT_A_COMPLIANCE_RECORD,
    empty: rejectedCount === 0 && state.meta.eventCount === 0 ? replayEmpty() : null,
  };
}

export type ReplayInputEvent = {
  readonly id: string;
  readonly k: string;
  readonly days?: number | undefined;
  readonly atDayIndex?: number | undefined;
};

export type Rejection = {
  readonly eventId: string;
  readonly code: string;
  readonly detail: string;
};

/** The real entry list, built from the events a screen is holding. */
export function replayHistoryFor(
  events: readonly ReplayInputEvent[],
  rejections: readonly Rejection[],
): ReplayHistoryView {
  const entries: ReplayEntryModel[] = events.map((ev, i) => {
    const rejection = rejections.find((r) => r.eventId === ev.id) ?? null;
    const iso = sandboxIso(ev.atDayIndex ?? 0);
    return {
      index: i,
      eventId: ev.id,
      kindLabel: kindLabel(ev.k),
      summary: summaryFor(ev),
      onDay: makeDay(iso, isoDisplay(iso), 0),
      rejected: rejection !== null,
      rejectionLabel: rejection === null ? null : `${rejection.code}: ${rejection.detail}`,
    };
  });
  return {
    entries,
    eventCountLabel: `${String(events.length)} of ${String(MAX_EVENTS)} actions`,
    daysAdvancedLabel: UNKNOWN_TEXT,
    notAComplianceRecordNotice: NOT_A_COMPLIANCE_RECORD,
    empty: entries.length === 0 ? replayEmpty() : null,
  };
}

function summaryFor(ev: ReplayInputEvent): Text {
  if (ev.k === 'AdvanceClock' && ev.days !== undefined) {
    return ev.days === 1 ? 'Moved the clock forward 1 day'
      : `Moved the clock forward ${String(ev.days)} days`;
  }
  return kindLabel(ev.k);
}

/* ────────────────────────────── share ────────────────────────────── */

export type ShareView = {
  readonly url: string;
  readonly encodedSizeLabel: Text;
  readonly withinLimits: boolean;
  readonly limitNotice: Text;
};

export function shareView(state: WorldState, encodedLength: number): ShareView {
  // Every bound in one place: `engine/public.checkPayload` owns the byte-to-KiB arithmetic and
  // the event and day limits, so this cannot disagree with the recoverable screens that use it.
  const report = checkPayload({
    encodedBytes: encodedLength,
    decompressedBytes: encodedLength,
    eventCount: state.meta.eventCount,
    daysAdvanced: state.meta.daysAdvanced,
  });
  return {
    // The URL itself is built by `WorldProvider`, the only file allowed to touch `location`.
    url: '',
    encodedSizeLabel: report.encodedLabel,
    withinLimits: report.withinLimits,
    limitNotice:
      `A shared link carries at most ${String(MAX_EVENTS)} actions and `
      + `${String(MAX_ADVANCED_DAYS)} advanced days. Past either, the link is refused with an `
      + 'explanation rather than half-loaded.',
  };
}

/* ────────────────────────────── the version envelope ────────────────────────────── */

export type VersionBannerView = {
  readonly show: boolean;
  readonly linkRulesVersion: string;
  readonly currentRulesVersion: string;
  readonly message: Text;
  readonly replayActionLabel: Text;
};

export function versionBannerView(
  state: WorldState,
  linkRulesVersion: string,
): VersionBannerView {
  return versionBannerFor(linkRulesVersion, state.meta.rulesVersion);
}

export function versionBannerFor(
  linkRulesVersion: string,
  currentRulesVersion: string,
): VersionBannerView {
  return {
    show: linkRulesVersion !== currentRulesVersion,
    linkRulesVersion,
    currentRulesVersion,
    message:
      `This world was generated under rulebook ${linkRulesVersion}; the current rulebook is `
      + `${currentRulesVersion}. Cited rates, filing windows and process rules may have changed `
      + 'since. Replaying re-runs exactly the same actions against the current rules, so the '
      + 'numbers can move.',
    replayActionLabel: 'Replay under current rules',
  };
}

/* ────────────────────────────── error and empty states ──────────────────────────────
 * The reviewers were right that day one is: no data, one half-finished application, and zero
 * denials because there are zero claims. These are designed for that, not around it.
 * ─────────────────────────────────────────────────────────────────────── */

export const START_OVER_HREF = `/demo/${DEFAULT_SCENARIO_ID}`;

export function corruptLinkError(): ErrorStateModel {
  return {
    title: 'That link did not decode',
    body:
      'The world travels inside the link itself, and this one came through damaged — truncated '
      + 'by a chat client, or edited by hand. Nothing was lost on our side, because there is no '
      + 'our side: nothing about this sandbox is stored on a server. Start over from a demo.',
    recoverable: true,
    startOverHref: START_OVER_HREF,
  };
}

export function oversizedLinkError(which: Text, actual: Text, limit: Text): ErrorStateModel {
  return {
    title: 'That link is larger than the reader will accept',
    body:
      `It carries ${actual}, and the limit is ${limit} (${which}). The bound exists so a shared `
      + 'link can never hang the tab it is opened in. Start over from a demo, or open the '
      + 'original world and share it again before it grows this large.',
    recoverable: true,
    startOverHref: START_OVER_HREF,
  };
}

export function unknownScenarioError(requested: string): ErrorStateModel {
  return {
    title: 'No scenario by that name',
    body:
      `"${requested}" is not one of the four compiled-in scenarios. They are the reliable demo: `
      + 'they cannot cold-start, expire, or depend on anything outside the bundle.',
    recoverable: true,
    startOverHref: START_OVER_HREF,
  };
}

export function noWorldError(): ErrorStateModel {
  return {
    title: 'This screen has no world to read',
    body:
      'Every screen renders a world that is reduced from a seed and a list of actions. There '
      + 'is none here yet. Opening a demo scenario builds one in the browser, with nothing sent '
      + 'anywhere.',
    recoverable: true,
    startOverHref: START_OVER_HREF,
  };
}

export function coldStartEmpty(): EmptyStateModel {
  return {
    title: 'Nothing in Panelist yet',
    body:
      'No data here does not mean no data at your practice. Import the roster you already have '
      + 'and whatever letters, portal screenshots and remittances you have kept, resolve the '
      + 'one row that cannot be matched by rule, and you have a first real task.',
    actionLabel: 'Open the cold-start scenario',
    actionHref: '/demo/cold-start',
  };
}

export function noClaimsEmpty(): EmptyStateModel {
  return {
    title: 'No claims, so no denials',
    body:
      'That is the normal state on day one, not a failure. Denial triage has nothing to reason '
      + 'over until something has been billed and adjudicated. Move the clock forward, or open '
      + 'a scenario that already has claims out the door.',
    actionLabel: 'Open the denial-heavy scenario',
    actionHref: '/demo/denial-heavy-group',
  };
}

export function noApplicationsEmpty(): EmptyStateModel {
  return {
    title: 'No applications in flight',
    body:
      'One half-finished application is the realistic starting point. Nothing here fills in '
      + 'until an application exists and the clock has moved: a committee that has not met '
      + 'yet produces no evidence at all.',
    actionLabel: 'Open the default demo',
    actionHref: START_OVER_HREF,
  };
}

export function noEvidenceEmpty(): EmptyStateModel {
  return {
    title: 'Nothing observed yet',
    body:
      'Evidence arrives when the clock moves or when you pay an action to ask for it. Until '
      + 'then the honest state of every question is unknown, and this list stays empty rather '
      + 'than filling with defaults.',
    actionLabel: null,
    actionHref: null,
  };
}

export function boundedListEmpty(what: Text): EmptyStateModel {
  return {
    title: `No ${what} yet`,
    body:
      'Nothing has produced one. This stays empty rather than showing a zero, because a zero '
      + 'and an unknown are different answers.',
    actionLabel: null,
    actionHref: null,
  };
}

/* ────────────────────────────── disclosure ────────────────────────────── */

export const SYNTHETIC_DISCLOSURE: Text =
  'Every payer, plan, person, practice and claim in this sandbox is fictional. There is no real '
  + 'patient data anywhere in this product. Medicare is the one real payer, because it is a '
  + 'government programme with public statutory rules rather than a company. Real company names '
  + 'appear only in cited rulebook entries and in the Independence Analyzer, where every figure '
  + 'attributed to a platform is an input you can edit.';

export const NOT_ADVICE: Text =
  'Decision support only. Panelist shows exposure, deadlines and options with their '
  + 'consequences; it does not tell anyone how to bill, and it is not legal or tax advice.';

export function publicScreen(): ScreenModel<LandingView> {
  return { header: HEADER, body: landingView(), empty: null, error: null };
}
