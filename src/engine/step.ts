/**
 * THE REDUCER. FROZEN — CONTRACT.md §1 (rejection contract) and §5.1 (mutation lives here).
 *
 * `step` NEVER THROWS. Every handler returns
 *   `{ok:true; state} | {ok:false; code:RejectCode; detail:string}`
 * and the reducer appends `{eventId,k,code,detail,atDay}` to `state.rejected`.
 * A shared URL must never brick.
 *
 * This module calls the simulator's PUBLIC api only (`sim/index.ts`). It has no import path
 * to `sim/internal/**` — Boundary 1, checked in CI against a planted violation.
 */
import type { EpochDay } from '../core/brand';
import { epochDay } from '../core/brand';
import type {
  AssumptionValue, BannerKey, EventKind, EventOf, PanelistEvent,
} from '../core/events';
import { clampAdvanceDays, isEventKind, subjectKey } from '../core/events';
import type { EventId } from '../core/ids';
import type {
  Adjudication, ObservedApplication, ObservedClaim, ObservedRosterSubmission, RejectCode,
  RejectedEvent, StepResult, WorldState,
} from '../core/world';
import { ACTIONS_PER_DAY, channelActionCost } from '../data/rulebook/actions';
import { RULES_VERSION } from '../data/rulebook/index';
import type { AdvanceResult, HiddenWorld, SimIntent, SimObservation } from '../sim/index';
import { advance as simAdvance, createHidden, intend } from '../sim/index';
import { fromIso } from './dates';

import { credentialingHandlers } from './handlers/credentialing';
import { enrollmentHandlers } from './handlers/enrollment';
import { evalxHandlers } from './handlers/evalx';
import { independenceHandlers } from './handlers/independence';
import { providerHandlers } from './handlers/provider';
import { publicHandlers } from './handlers/public';
import { revenueHandlers } from './handlers/revenue';
import { rosterHandlers } from './handlers/roster';
import { simworldHandlers } from './handlers/simworld';

/* ────────────────────────────── handler contract ────────────────────────────── */

export type StepCtx = {
  readonly seed: number;
  readonly today: EpochDay;
  readonly eventId: EventId;
};

export type Handler<K extends EventKind> = (
  state: WorldState,
  ev: EventOf<K>,
  ctx: StepCtx,
) => StepResult;

/** A domain module's slice of the dispatch table. */
export type HandlerSlice<K extends EventKind> = { readonly [P in K]: Handler<P> };

type GenericHandler = (state: WorldState, ev: PanelistEvent, ctx: StepCtx) => StepResult;

export function accept(state: WorldState): StepResult {
  return { ok: true, state };
}

export function reject(code: RejectCode, detail: string): StepResult {
  return { ok: false, code, detail };
}

/** The stub every unimplemented handler returns. */
export const NOT_IMPLEMENTED: StepResult = {
  ok: false,
  code: 'ILLEGAL_TRANSITION',
  detail: 'not implemented',
};

/**
 * Charge the action budget for a costly event. Shared so nine agents do not write nine
 * budget rules. NO REFUND on an unanswered request (CONTRACT §5.12).
 */
export function chargeActions(state: WorldState, channel: string): StepResult {
  const cost = channelActionCost(channel);
  if (cost === 0) return accept(state);
  const used = state.budget.actionsUsedToday + cost;
  if (used > state.budget.actionsPerDay) {
    return reject('OUT_OF_BUDGET', `${channel} costs ${String(cost)} action(s); today's budget is spent`);
  }
  return accept({
    ...state,
    budget: {
      ...state.budget,
      actionsUsedToday: used,
      actionsUsedTotal: state.budget.actionsUsedTotal + cost,
    },
  });
}

/* ────────────────────────────── SYSTEM / CLOCK handlers ──────────────────────────────
 * Implemented HERE rather than in a domain module: they are Foundation-owned and frozen,
 * so no breadth agent can accidentally redefine the clock.
 * ────────────────────────────────────────────────────────────────────────────────────── */

/** Fold ONE simulator observation into observed state. The ONLY way information enters. */
export function applyObservation(state: WorldState, o: SimObservation): WorldState {
  switch (o.o) {
    case 'evidence': {
      return {
        ...state,
        observed: { ...state.observed, evidence: [...state.observed.evidence, o.evidence] },
      };
    }
    case 'adjudication': {
      const claim: ObservedClaim | undefined = state.observed.claims[o.claimId];
      if (claim === undefined) return state;
      const adjudication: Adjudication = o.adjudication;
      const next: ObservedClaim = { ...claim, adjudication, lifecycle: 'adjudicated' };
      return {
        ...state,
        observed: {
          ...state.observed,
          claims: { ...state.observed.claims, [o.claimId]: next },
        },
      };
    }
    case 'application_stage': {
      const app: ObservedApplication | undefined = state.observed.applications[o.applicationId];
      if (app === undefined) return state;
      const next: ObservedApplication = {
        ...app,
        stage: o.stage,
        approvedOn: o.stage === 'approved' ? o.onDay : app.approvedOn,
        contractSentOn: o.stage === 'contract_sent' ? o.onDay : app.contractSentOn,
        deniedOn: o.stage === 'denied' ? o.onDay : app.deniedOn,
      };
      return {
        ...state,
        observed: {
          ...state.observed,
          applications: { ...state.observed.applications, [o.applicationId]: next },
        },
      };
    }
    case 'payer_request': {
      const app: ObservedApplication | undefined = state.observed.applications[o.applicationId];
      if (app === undefined) return state;
      const next: ObservedApplication = {
        ...app,
        stage: 'info_requested',
        payerRequests: [...app.payerRequests, o.request],
      };
      return {
        ...state,
        observed: {
          ...state.observed,
          applications: { ...state.observed.applications, [o.applicationId]: next },
        },
      };
    }
    case 'enrollment_segment': {
      return {
        ...state,
        observed: {
          ...state.observed,
          enrollmentSegments: [...state.observed.enrollmentSegments, o.segment],
        },
      };
    }
    case 'roster_loaded': {
      const sub: ObservedRosterSubmission | undefined =
        state.observed.rosterSubmissions[o.rosterSubmissionId];
      if (sub === undefined) return state;
      const next: ObservedRosterSubmission = {
        ...sub,
        loadedOn: o.loadedOn,
        rejectedProviderIds: o.rejectedProviderIds,
      };
      return {
        ...state,
        observed: {
          ...state.observed,
          rosterSubmissions: { ...state.observed.rosterSubmissions, [o.rosterSubmissionId]: next },
        },
      };
    }
    case 'contradiction': {
      return {
        ...state,
        observed: {
          ...state.observed,
          contradictions: {
            ...state.observed.contradictions,
            [o.contradiction.id]: o.contradiction,
          },
        },
      };
    }
    default: {
      const never: never = o;
      void never;
      return state;
    }
  }
}

/**
 * ONE simulated day. Kept separate so `AdvanceClock(30)` is literally 30 applications of the
 * same function — that identity is what invariant "AdvanceClock(30) === 30 x AdvanceClock(1)"
 * asserts on the projection omitting `meta.eventCount` and `rejected`.
 */
function advanceOneDay(state: WorldState, hidden: HiddenWorld, seed: number): {
  readonly state: WorldState;
  readonly hidden: HiddenWorld;
} {
  const nextDay = epochDay(state.meta.today + 1);
  const res: AdvanceResult = simAdvance(hidden, nextDay, seed);
  let s: WorldState = {
    ...state,
    meta: { ...state.meta, today: nextDay, daysAdvanced: state.meta.daysAdvanced + 1 },
    // The daily action budget refreshes with the day.
    budget: { ...state.budget, actionsUsedToday: 0 },
  };
  for (const o of res.observations) s = applyObservation(s, o);
  return { state: s, hidden: res.hidden };
}

/**
 * The hidden world is reconstructed from `(seed, scenarioId, startDay)` and replayed forward,
 * so it is never stored in `WorldState` and never reaches a URL.
 */
function hiddenFor(state: WorldState): HiddenWorld {
  return createHidden({
    seed: state.meta.seed,
    scenarioId: state.meta.scenarioId,
    startDay: state.meta.startDay,
  });
}

/**
 * Re-queue every operator intent that is DERIVABLE FROM OBSERVED STATE. The hidden world is
 * never stored (it must never reach a URL), so it is rebuilt from `(seed, scenarioId,
 * startDay)` and re-fed the intents implied by what the operator has already done.
 *
 * Order is fully determined by `(onDay, discriminant, id)` — never by object key order.
 */
export function deriveIntents(state: WorldState): readonly SimIntent[] {
  const out: SimIntent[] = [];
  for (const r of Object.values(state.observed.evidenceRequests)) {
    if (r.cancelledOn !== null) continue;
    out.push({
      i: 'evidence_request',
      requestId: r.id,
      channel: r.channel,
      subjectKey: subjectKey(r.subject),
      question: r.question,
      placedOn: r.requestedOn,
    });
  }
  for (const a of Object.values(state.observed.applications)) {
    if (a.submittedOn !== null) {
      out.push({ i: 'application_submitted', applicationId: a.id, onDay: a.submittedOn });
    }
    for (const f of a.followUps) {
      out.push({
        i: 'application_followup', applicationId: a.id, channel: f.channel, onDay: f.onDay,
      });
    }
  }
  for (const c of Object.values(state.observed.claims)) {
    if (c.submittedOn !== null) {
      out.push({ i: 'claim_submitted', claimId: c.id, onDay: c.submittedOn });
    }
    for (const ap of c.appeals) {
      out.push({ i: 'claim_appealed', claimId: c.id, level: ap.level, onDay: ap.filedOn });
    }
  }
  for (const r of Object.values(state.observed.rosterSubmissions)) {
    out.push({ i: 'roster_submitted', rosterSubmissionId: r.id, onDay: r.submittedOn });
  }
  return out.slice().sort((a, b) => {
    const d = intentDay(a) - intentDay(b);
    if (d !== 0) return d;
    const ka = intentSortKey(a); const kb = intentSortKey(b);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

function intentDay(x: SimIntent): number {
  return x.i === 'evidence_request' ? x.placedOn : x.onDay;
}

function intentSortKey(x: SimIntent): string {
  switch (x.i) {
    case 'evidence_request': return `1|${x.requestId}`;
    case 'application_submitted': return `2|${x.applicationId}`;
    case 'application_followup': return `3|${x.applicationId}|${x.channel}`;
    case 'claim_submitted': return `4|${x.claimId}`;
    case 'claim_appealed': return `5|${x.claimId}|${String(x.level)}`;
    case 'roster_submitted': return `6|${x.rosterSubmissionId}`;
    default: {
      const never: never = x;
      return String(never);
    }
  }
}

function seedIntents(hidden: HiddenWorld, state: WorldState): HiddenWorld {
  let h = hidden;
  for (const x of deriveIntents(state)) h = intend(h, x);
  return h;
}

const handleAdvanceClock: Handler<'AdvanceClock'> = (state, ev) => {
  const days = clampAdvanceDays(ev.days);
  let s = state;
  let h = seedIntents(hiddenFor(state), state);
  // Replay the hidden world up to the current day before advancing further.
  // `d` is a PLAIN number here: `EpochDay` is branded, so `d += 1` would not type-check.
  const from: number = state.meta.startDay;
  const to: number = state.meta.today;
  for (let d = from; d < to; d += 1) {
    h = simAdvance(h, epochDay(d + 1), state.meta.seed).hidden;
  }
  for (let i = 0; i < days; i += 1) {
    const r = advanceOneDay(s, h, state.meta.seed);
    s = r.state;
    h = r.hidden;
  }
  return accept(s);
};

const handleNote: Handler<'Note'> = (state, ev) => accept({
  ...state,
  workspace: {
    ...state.workspace,
    notes: [
      ...state.workspace.notes,
      { subjectKey: subjectKey(ev.subject), text: ev.text, onDay: state.meta.today },
    ],
  },
});

const handleTag: Handler<'Tag'> = (state, ev) => {
  const key = subjectKey(ev.subject);
  const existing: readonly string[] = state.workspace.tags[key] ?? [];
  if (existing.includes(ev.tag)) return accept(state);
  const next = [...existing, ev.tag].slice().sort();
  return accept({
    ...state,
    workspace: { ...state.workspace, tags: { ...state.workspace.tags, [key]: next } },
  });
};

const handleUntag: Handler<'Untag'> = (state, ev) => {
  const key = subjectKey(ev.subject);
  const existing: readonly string[] = state.workspace.tags[key] ?? [];
  if (!existing.includes(ev.tag)) return accept(state);
  const next = existing.filter((t) => t !== ev.tag);
  return accept({
    ...state,
    workspace: { ...state.workspace, tags: { ...state.workspace.tags, [key]: next } },
  });
};

const handleDismissWorkItem: Handler<'DismissWorkItem'> = (state, ev) => accept({
  ...state,
  workspace: {
    ...state.workspace,
    dismissed: {
      ...state.workspace.dismissed,
      [ev.workItemId]: { reason: ev.reason, onDay: state.meta.today },
    },
  },
});

const handleUndismissWorkItem: Handler<'UndismissWorkItem'> = (state, ev) => {
  if (state.workspace.dismissed[ev.workItemId] === undefined) {
    return reject('UNKNOWN_ENTITY', `work item ${ev.workItemId} is not dismissed`);
  }
  const next: Record<string, { readonly reason: string; readonly onDay: EpochDay }> = {};
  for (const [k, v] of Object.entries(state.workspace.dismissed)) {
    if (k !== ev.workItemId) next[k] = v;
  }
  return accept({ ...state, workspace: { ...state.workspace, dismissed: next } });
};

const handleSnoozeWorkItem: Handler<'SnoozeWorkItem'> = (state, ev) => {
  if (ev.untilDay <= state.meta.today) {
    return reject('PAST_DEADLINE', 'snooze target is not in the future');
  }
  return accept({
    ...state,
    workspace: {
      ...state.workspace,
      snoozed: { ...state.workspace.snoozed, [ev.workItemId]: ev.untilDay },
    },
  });
};

const handleAcknowledgeBanner: Handler<'AcknowledgeBanner'> = (state, ev) => {
  if (state.workspace.acknowledgedBanners.includes(ev.banner)) return accept(state);
  const next: readonly BannerKey[] = [...state.workspace.acknowledgedBanners, ev.banner];
  return accept({ ...state, workspace: { ...state.workspace, acknowledgedBanners: next } });
};

const handleSetAssumption: Handler<'SetAssumption'> = (state, ev) => {
  if (ev.key.length === 0) return reject('BAD_PAYLOAD', 'assumption key is empty');
  return accept({ ...state, assumptions: { ...state.assumptions, [ev.key]: ev.value } });
};

const handleResetAssumption: Handler<'ResetAssumption'> = (state, ev) => {
  if (state.assumptions[ev.key] === undefined) return accept(state);
  const next: Record<string, AssumptionValue> = {};
  for (const [k, v] of Object.entries(state.assumptions)) {
    if (k !== ev.key) next[k] = v;
  }
  return accept({ ...state, assumptions: next });
};

const systemHandlers = {
  AdvanceClock: handleAdvanceClock,
  Note: handleNote,
  Tag: handleTag,
  Untag: handleUntag,
  DismissWorkItem: handleDismissWorkItem,
  UndismissWorkItem: handleUndismissWorkItem,
  SnoozeWorkItem: handleSnoozeWorkItem,
  AcknowledgeBanner: handleAcknowledgeBanner,
  SetAssumption: handleSetAssumption,
  ResetAssumption: handleResetAssumption,
} satisfies HandlerSlice<
  | 'AdvanceClock' | 'Note' | 'Tag' | 'Untag' | 'DismissWorkItem' | 'UndismissWorkItem'
  | 'SnoozeWorkItem' | 'AcknowledgeBanner' | 'SetAssumption' | 'ResetAssumption'
>;

/* ────────────────────────────── the dispatch table ──────────────────────────────
 * COMPLETE over every event `k`. The `satisfies` clause is the compile-time proof:
 * a new variant added to the union without a handler is a type error here.
 * ───────────────────────────────────────────────────────────────────────────────── */

const DISPATCH = {
  ...systemHandlers,
  ...simworldHandlers,
  ...providerHandlers,
  ...credentialingHandlers,
  ...rosterHandlers,
  ...enrollmentHandlers,
  ...revenueHandlers,
  ...independenceHandlers,
  ...publicHandlers,
  ...evalxHandlers,
} satisfies { readonly [K in EventKind]: Handler<K> };

const GENERIC: Readonly<Record<string, GenericHandler>> =
  DISPATCH as unknown as Readonly<Record<string, GenericHandler>>;

/* ────────────────────────────── step / fold ────────────────────────────── */

function recordRejection(
  state: WorldState,
  ev: { readonly id: EventId; readonly k: string },
  code: RejectCode,
  detail: string,
): WorldState {
  const entry: RejectedEvent = {
    eventId: ev.id,
    k: ev.k,
    code,
    detail,
    atDay: state.meta.today,
  };
  return { ...state, rejected: [...state.rejected, entry] };
}

/**
 * Apply one event. NEVER THROWS — an unknown kind, a bad payload or a handler that itself
 * throws all become recorded no-ops.
 */
export function step(state: WorldState, ev: PanelistEvent): WorldState {
  const counted: WorldState = {
    ...state,
    meta: { ...state.meta, eventCount: state.meta.eventCount + 1 },
  };
  const kind: string = ev.k;
  if (!isEventKind(kind)) {
    return recordRejection(counted, ev, 'UNKNOWN_EVENT_KIND', `unknown event kind: ${kind}`);
  }
  const handler: GenericHandler | undefined = GENERIC[kind];
  if (handler === undefined) {
    return recordRejection(counted, ev, 'UNKNOWN_EVENT_KIND', `no handler for kind: ${kind}`);
  }
  const ctx: StepCtx = { seed: state.meta.seed, today: state.meta.today, eventId: ev.id };
  let res: StepResult;
  try {
    res = handler(counted, ev, ctx);
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return recordRejection(counted, ev, 'ILLEGAL_TRANSITION', `handler threw: ${detail}`);
  }
  if (res.ok) return res.state;
  return recordRejection(counted, ev, res.code, res.detail);
}

/** Day 0 of every scenario. A Monday, so business-day math reads sensibly. */
export const SIM_START_ISO = '2026-01-05';

export function initial(seed: number, scenarioId: string): WorldState {
  const startDay = fromIso(SIM_START_ISO);
  return {
    meta: {
      v: 1,
      seed,
      rulesVersion: RULES_VERSION,
      scenarioId,
      startDay,
      today: startDay,
      daysAdvanced: 0,
      eventCount: 0,
    },
    observed: {
      providers: {},
      groups: {},
      locations: {},
      documents: {},
      applications: {},
      claims: {},
      rosterSubmissions: {},
      evidence: [],
      evidenceRequests: {},
      contradictions: {},
      enrollmentSegments: [],
    },
    assertions: {},
    proposals: {},
    workspace: {
      investigations: {},
      notes: [],
      tags: {},
      dismissed: {},
      snoozed: {},
      readEvidence: [],
      acknowledgedBanners: [],
      importMappings: {},
      importedFixtureIds: [],
    },
    assumptions: {},
    independence: {
      inputs: {},
      horizonMonths: 24,
      weightsBp: {
        net_income: 4000,
        time_to_first_dollar: 2000,
        admin_burden: 1500,
        client_continuity_risk: 1500,
        rate_control: 1000,
      },
      contractsHeldByPlatform: {},
    },
    readinessAnswers: {},
    overrides: { feeSchedule: {} },
    budget: { actionsUsedToday: 0, actionsPerDay: ACTIONS_PER_DAY, actionsUsedTotal: 0 },
    rejected: [],
  };
}

/** `world = events.reduce(step, initial(seed, scenarioId))`. */
export function world(
  seed: number,
  events: readonly PanelistEvent[],
  scenarioId = 'default',
): WorldState {
  let s = initial(seed, scenarioId);
  for (const ev of events) s = step(s, ev);
  return s;
}
