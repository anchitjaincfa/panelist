/**
 * Reasoning + ALL arithmetic for the `credentialing` domain.
 * A1 — pipeline, stall detection, readiness, days-to-first-dollar, recredential calendar,
 * panel-closure packet.
 *
 * The three facts this module refuses to conflate:
 *   CREDENTIALED  — a committee approved you.
 *   CONTRACTED    — a contract is executed by both sides.
 *   EFFECTIVE     — the LATER of those two.
 * and then the ROSTER LOAD, a further lag AFTER the effective date, during which a clean claim
 * still comes back denied. That last window is invisible from outside and is where CO-B7 is
 * born even when everything was approved on time.
 *
 * Rules that apply here and are not negotiable:
 *  - `sim/internal/**` is unreachable from this file (Boundary 1, CI-enforced).
 *  - Money is `Cents`; only `engine/money.ts` may brand it. Rates are integer `Bp`.
 *  - `Math.round` is banned here; use `divRound` / `ceilDiv` / `roundDiv` from `engine/money.ts`.
 *  - No `Date`, no `Math.random`, no `Intl`. Dates come from `engine/dates.ts`.
 *  - Display strings are produced here via `engine/format.ts`, because `view/` has no arithmetic.
 *  - Unknown inputs stay unknown. Never coerce an unknown to 0.
 */
import type { Cents, EpochDay } from '../core/brand';
import type { DocumentKind, EvidenceChannel, LicenseType } from '../core/events';
import { PRESCRIBER_LICENSE_TYPES } from '../core/events';
import type { EnrollmentKey } from '../core/grain';
import { grainEquals, grainKey } from '../core/grain';
import { PAYER_IDS } from '../core/ids';
import type { PayerId, ProviderId } from '../core/ids';
import type {
  Evidence, ObservedApplication, ObservedDocument, ObservedProvider, WorldState,
} from '../core/world';
import { channelActionCost } from '../data/rulebook/actions';
import { channelPrior } from '../data/rulebook/channels';
import type { CredentialingPosition, CredentialingStage } from '../data/rulebook/credentialing';
import {
  BLOCKER_EFFORT_LABEL, CAQH_AUTHORIZATION_IS_THE_COMMON_SILENT_STALL,
  CLEAN_CLAIM_PAYMENT_LAG_DAYS, CONTRACT_EXECUTION_LAG_DAYS, CONTRACT_SENT_LAG_DAYS,
  CREDENTIALING_STAGE_HINT, CREDENTIALING_STAGE_LABEL, CREDENTIALING_STAGES,
  DEA_IS_PRESCRIBERS_ONLY, DOCUMENT_KIND_LABEL, EFFECTIVE_DATE_RULE_TEXT,
  FIRST_BILLABLE_SESSION_LAG_DAYS, FOLLOW_UP_CADENCE, FOLLOW_UP_IS_DRAFTED_NOT_SENT,
  IN_REVIEW_STAGE_SHARE_BP, PANEL_CLOSURE_IS_A_SUSPICION_TEXT, REQUIRED_CAQH_SECTIONS,
  REQUIRED_DOCUMENTS_BY_ROUTE, STALL_MULTIPLE_TENTHS, SUBSTAGE_IS_INFERRED_TEXT,
} from '../data/rulebook/credentialing';
import { payer, payerLabel } from '../data/rulebook/payers';
import {
  CAQH_ATTESTATION_DAYS, RECREDENTIAL_MONTHS, ROSTER_LOAD_LAG_DAYS, WORK_HISTORY_GAP_DAYS,
} from '../data/rulebook/process';
import type {
  ApplicationReport, BlockerReport, CredentialingReport, FirstDollarLegReport,
  FirstDollarReport, FollowUpLogEntryReport, FollowUpPlanReport, FollowUpStepReport,
  PanelClosurePacketReport, PayerReadinessReport, PipelineStageReport, RecredentialEntryReport,
  ReportDay, ReportPipelineState, ReportStat, ReportTone, StallReport,
} from '../fixtures/credentialing/report';
import { UNKNOWN_REPORT_DAY } from '../fixtures/credentialing/report';
import { addDays, addMonths, diffDays, maxDay, toIso, tryFromIso } from './dates';
import {
  dateDisplay, dayCount, humanizeEnum, integer, money, oneDecimal, pluralize, relativeDays,
} from './format';
import { cents, divRound, roundDiv, subCents, sumCents } from './money';

/* ══════════════════════════════ rounding declarations ══════════════════════════════ */

/** "How many days were there" — round half away from zero on an integer ratio (CONTRACT §4e). */
export const STAGE_BUDGET_ROUNDING = 'round' as const;
export const MEDIAN_AGE_ROUNDING = 'round' as const;
export const STALL_MULTIPLE_ROUNDING = 'round' as const;

/* ══════════════════════════════ small helpers ══════════════════════════════ */

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function toneForOffset(fromToday: number | null): ReportTone {
  if (fromToday === null) return 'none';
  if (fromToday < 0) return 'late';
  if (fromToday <= 7) return 'warn';
  return 'ok';
}

function reportDay(day: EpochDay | null, today: EpochDay, projected: boolean): ReportDay {
  if (day === null) return UNKNOWN_REPORT_DAY;
  const fromToday = diffDays(today, day);
  return {
    known: true,
    iso: toIso(day),
    display: dateDisplay(day),
    relative: relativeDays(fromToday),
    fromToday,
    tone: toneForOffset(fromToday),
    projected,
  };
}

/**
 * A day count that has already gone by is not "-9 days"; it is nine days past a projection
 * that did not happen. Say which.
 */
function daysAheadLabel(n: number | null): string {
  if (n === null) return 'unknown';
  if (n < 0) return `${dayCount(0 - n)} past the projection`;
  return dayCount(n);
}

function dayFromIso(iso: string | null): EpochDay | null {
  if (iso === null) return null;
  return tryFromIso(iso);
}

function channelLabel(channel: EvidenceChannel): string {
  const p = channelPrior(channel);
  return p === null ? humanizeEnum(channel) : p.label;
}

function providerOf(state: WorldState, id: ProviderId): ObservedProvider | null {
  const p = state.observed.providers[id];
  return p === undefined ? null : p;
}

function providerLabelOf(state: WorldState, id: ProviderId): string {
  const p = providerOf(state, id);
  if (p === null) return id;
  return p.legalName.length === 0 ? id : p.legalName;
}

function documentsFor(state: WorldState, providerId: ProviderId): readonly ObservedDocument[] {
  const out: ObservedDocument[] = [];
  for (const d of Object.values(state.observed.documents)) {
    if (d.removedOn !== null) continue;
    if (d.replacedByDocumentId !== null) continue;
    if (d.subject.s === 'provider' && d.subject.providerId === providerId) out.push(d);
  }
  return out.slice().sort((a, b) => cmpStr(a.id, b.id));
}

function applicationsInOrder(state: WorldState): readonly ObservedApplication[] {
  return Object.values(state.observed.applications).slice().sort((a, b) => cmpStr(a.id, b.id));
}

function grainLabelFor(state: WorldState, key: EnrollmentKey): string {
  return `${providerLabelOf(state, key.providerId)} · ${payerLabel(key.payerId)} `
    + `${key.productId} · ${key.tin} · ${key.locationId}`;
}

/* ══════════════════════════════ stage budgets ══════════════════════════════ */

export type StageBudget = {
  readonly stage: CredentialingStage;
  /** Days spent IN this state at the median. */
  readonly p50Days: number;
  readonly p90Days: number;
};

/**
 * How long each state takes for one payer. The four "in review" states divide that payer's
 * published submission-to-approval window by the rulebook share table; everything after
 * approval comes from its own cited lag, because contracting is not credentialing.
 */
export function stageBudgets(payerId: PayerId): readonly StageBudget[] {
  const p = payer(payerId);
  const p50 = p === null ? 0 : p.p50Days;
  const p90 = p === null ? 0 : p.p90Days;
  const share = IN_REVIEW_STAGE_SHARE_BP.value;
  const roster = ROSTER_LOAD_LAG_DAYS.value;
  const sent = CONTRACT_SENT_LAG_DAYS.value;
  const exec = CONTRACT_EXECUTION_LAG_DAYS.value;
  return [
    { stage: 'draft', p50Days: 0, p90Days: 0 },
    { stage: 'submitted', p50Days: divRound(p50 * share.submitted, 10_000), p90Days: divRound(p90 * share.submitted, 10_000) },
    { stage: 'received', p50Days: divRound(p50 * share.received, 10_000), p90Days: divRound(p90 * share.received, 10_000) },
    { stage: 'psv', p50Days: divRound(p50 * share.psv, 10_000), p90Days: divRound(p90 * share.psv, 10_000) },
    { stage: 'committee', p50Days: divRound(p50 * share.committee, 10_000), p90Days: divRound(p90 * share.committee, 10_000) },
    { stage: 'approved', p50Days: sent.p50, p90Days: sent.p90 },
    { stage: 'contracting', p50Days: exec.p50, p90Days: exec.p90 },
    { stage: 'executed', p50Days: 0, p90Days: 0 },
    { stage: 'effective', p50Days: roster.p50, p90Days: roster.p90 },
    { stage: 'roster_loaded', p50Days: 0, p90Days: 0 },
  ];
}

function budgetFor(budgets: readonly StageBudget[], stage: CredentialingStage): StageBudget {
  for (const b of budgets) {
    if (b.stage === stage) return b;
  }
  return { stage, p50Days: 0, p90Days: 0 };
}

/* ══════════════════════════════ the timeline ══════════════════════════════ */

export type ApplicationTimeline = {
  readonly applicationId: string;
  readonly key: EnrollmentKey;
  readonly payerId: PayerId;
  readonly position: CredentialingPosition;
  readonly positionIsInferred: boolean;
  readonly terminal: boolean;
  readonly blocked: boolean;
  readonly createdOn: EpochDay;
  readonly submittedOn: EpochDay | null;
  /** Observed committee approval. CREDENTIALED. */
  readonly credentialedOn: EpochDay | null;
  readonly contractSentOn: EpochDay | null;
  /** Observed contract execution. CONTRACTED. */
  readonly contractExecutedOn: EpochDay | null;
  /** Observed effective date: the LATER of the two above, and null until BOTH are known. */
  readonly effectiveOn: EpochDay | null;
  readonly rosterLoadedOn: EpochDay | null;
  /* projections — every one of these is a projection, never a promise */
  readonly projectedApprovalDay: EpochDay;
  readonly projectedContractSentDay: EpochDay;
  readonly projectedExecutionDay: EpochDay;
  readonly projectedEffectiveDay: EpochDay;
  readonly projectedRosterLoadDay: EpochDay;
  readonly projectedFirstClaimDay: EpochDay;
  readonly projectedFirstDollarDay: EpochDay;
  readonly expectedByP50: EpochDay;
  readonly expectedByP90: EpochDay;
  /** Projected entry day of each inferred in-review substage. Null before submission. */
  readonly substageEntry: {
    readonly received: EpochDay | null;
    readonly psv: EpochDay | null;
    readonly committee: EpochDay | null;
  };
  /** Day the application entered the state it is in now. */
  readonly stageEnteredOn: EpochDay;
  readonly ageInStageDays: number;
  readonly stageP50Days: number;
  readonly stageP90Days: number;
  readonly stalled: boolean;
  readonly severelyStalled: boolean;
  readonly multipleOfMedianTenths: number | null;
};

/** Anchor for every projection: the submission date, or today for a file not yet sent. */
function anchorDay(app: ObservedApplication, today: EpochDay): EpochDay {
  return app.submittedOn === null ? today : app.submittedOn;
}

/**
 * The roster-load day for one grain, as far as the OPERATOR can see it: the first enrollment
 * segment at that grain the operator could know about, or a roster submission that has loaded.
 */
function observedRosterLoadDay(state: WorldState, key: EnrollmentKey): EpochDay | null {
  let best: EpochDay | null = null;
  for (const s of state.observed.enrollmentSegments) {
    if (!grainEquals(s.key, key)) continue;
    if (s.status !== 'active') continue;
    if (s.knownFrom > state.meta.today) continue;
    if (best === null || s.knownFrom < best) best = s.knownFrom;
  }
  if (best !== null) return best;
  for (const sub of Object.values(state.observed.rosterSubmissions)) {
    if (sub.loadedOn === null) continue;
    if (sub.payerId !== key.payerId) continue;
    if (sub.productId !== key.productId) continue;
    if (!sub.providerIds.includes(key.providerId)) continue;
    if (sub.rejectedProviderIds.includes(key.providerId)) continue;
    if (best === null || sub.loadedOn < best) best = sub.loadedOn;
  }
  return best;
}

function inferredSubstage(
  budgets: readonly StageBudget[],
  elapsed: number,
): { readonly stage: CredentialingStage; readonly enteredAfter: number } {
  const sub = budgetFor(budgets, 'submitted').p50Days;
  const rec = budgetFor(budgets, 'received').p50Days;
  const psv = budgetFor(budgets, 'psv').p50Days;
  if (elapsed < sub) return { stage: 'submitted', enteredAfter: 0 };
  if (elapsed < sub + rec) return { stage: 'received', enteredAfter: sub };
  if (elapsed < sub + rec + psv) return { stage: 'psv', enteredAfter: sub + rec };
  return { stage: 'committee', enteredAfter: sub + rec + psv };
}

/**
 * THE timeline for one application. Everything downstream — the board, the stall detector,
 * days-to-first-dollar and the recredential collision check — reads this one function, so the
 * four screens can never disagree about a date.
 */
export function applicationTimeline(
  state: WorldState,
  app: ObservedApplication,
): ApplicationTimeline {
  const today = state.meta.today;
  const payerId = app.grain.payerId;
  const budgets = stageBudgets(payerId);
  const p = payer(payerId);
  const anchor = anchorDay(app, today);

  const credentialedOn = app.approvedOn;
  const contractExecutedOn = app.countersignedOn;
  const effectiveOn = credentialedOn !== null && contractExecutedOn !== null
    ? maxDay(credentialedOn, contractExecutedOn)
    : null;
  const rosterLoadedOn = observedRosterLoadDay(state, app.grain);

  const projectedApprovalDay = credentialedOn ?? addDays(anchor, p === null ? 0 : p.p50Days);
  const projectedContractSentDay = app.contractSentOn
    ?? addDays(projectedApprovalDay, CONTRACT_SENT_LAG_DAYS.value.p50);
  const projectedExecutionDay = contractExecutedOn
    ?? addDays(projectedContractSentDay, CONTRACT_EXECUTION_LAG_DAYS.value.p50);
  // THE RULE: the later of contract execution and committee approval.
  const projectedEffectiveDay = maxDay(projectedApprovalDay, projectedExecutionDay);
  const projectedRosterLoadDay = rosterLoadedOn
    ?? addDays(projectedEffectiveDay, ROSTER_LOAD_LAG_DAYS.value.p50);
  const projectedFirstClaimDay =
    addDays(projectedRosterLoadDay, FIRST_BILLABLE_SESSION_LAG_DAYS.value);
  const projectedFirstDollarDay =
    addDays(projectedFirstClaimDay, CLEAN_CLAIM_PAYMENT_LAG_DAYS.value.p50);

  const terminal = app.withdrawnOn !== null || app.deniedOn !== null;
  const blocked = app.stage === 'info_requested';

  let position: CredentialingPosition;
  let positionIsInferred = false;
  let stageEnteredOn: EpochDay;

  if (app.withdrawnOn !== null) {
    position = 'withdrawn';
    stageEnteredOn = app.withdrawnOn;
  } else if (app.deniedOn !== null) {
    position = 'denied';
    stageEnteredOn = app.deniedOn;
  } else if (rosterLoadedOn !== null && rosterLoadedOn <= today) {
    position = 'roster_loaded';
    stageEnteredOn = rosterLoadedOn;
  } else if (effectiveOn !== null && effectiveOn <= today) {
    position = 'effective';
    stageEnteredOn = effectiveOn;
  } else if (contractExecutedOn !== null) {
    position = 'executed';
    stageEnteredOn = contractExecutedOn;
  } else if (app.contractSentOn !== null) {
    position = 'contracting';
    stageEnteredOn = app.contractSentOn;
  } else if (credentialedOn !== null) {
    position = 'approved';
    stageEnteredOn = credentialedOn;
  } else if (app.submittedOn === null) {
    position = 'draft';
    stageEnteredOn = app.createdOn;
  } else {
    const sub = inferredSubstage(budgets, diffDays(app.submittedOn, today));
    position = sub.stage;
    positionIsInferred = true;
    stageEnteredOn = addDays(app.submittedOn, sub.enteredAfter);
  }

  const budget = position === 'denied' || position === 'withdrawn'
    ? { stage: 'draft' as CredentialingStage, p50Days: 0, p90Days: 0 }
    : budgetFor(budgets, position);
  const ageInStageDays = diffDays(stageEnteredOn, today);
  const multipleOfMedianTenths = budget.p50Days === 0
    ? null
    : roundDiv(ageInStageDays * 10, budget.p50Days);
  const stalled = !terminal && budget.p90Days > 0 && ageInStageDays > budget.p90Days;
  const severelyStalled = !terminal && multipleOfMedianTenths !== null
    && multipleOfMedianTenths >= STALL_MULTIPLE_TENTHS.value;

  const subB = budgetFor(budgets, 'submitted').p50Days;
  const recB = budgetFor(budgets, 'received').p50Days;
  const psvB = budgetFor(budgets, 'psv').p50Days;
  const sent0 = app.submittedOn;
  const substageEntry = {
    received: sent0 === null ? null : addDays(sent0, subB),
    psv: sent0 === null ? null : addDays(sent0, subB + recB),
    committee: sent0 === null ? null : addDays(sent0, subB + recB + psvB),
  };

  return {
    applicationId: app.id,
    key: app.grain,
    payerId,
    position,
    positionIsInferred,
    terminal,
    blocked,
    createdOn: app.createdOn,
    submittedOn: app.submittedOn,
    credentialedOn,
    contractSentOn: app.contractSentOn,
    contractExecutedOn,
    effectiveOn,
    rosterLoadedOn,
    projectedApprovalDay,
    projectedContractSentDay,
    projectedExecutionDay,
    projectedEffectiveDay,
    projectedRosterLoadDay,
    projectedFirstClaimDay,
    projectedFirstDollarDay,
    expectedByP50: addDays(anchor, p === null ? 0 : p.p50Days),
    expectedByP90: addDays(anchor, p === null ? 0 : p.p90Days),
    substageEntry,
    stageEnteredOn,
    ageInStageDays,
    stageP50Days: budget.p50Days,
    stageP90Days: budget.p90Days,
    stalled,
    severelyStalled,
    multipleOfMedianTenths,
  };
}

/* ══════════════════════════════ days to first dollar ══════════════════════════════ */

/**
 * The live application at one 5-dimensional grain: the newest non-superseded one, ties broken
 * on id so the answer is a total order.
 */
export function applicationAtGrain(
  state: WorldState,
  key: EnrollmentKey,
): ObservedApplication | null {
  let best: ObservedApplication | null = null;
  for (const app of applicationsInOrder(state)) {
    if (!grainEquals(app.grain, key)) continue;
    if (app.supersededByApplicationId !== null) continue;
    if (best === null) { best = app; continue; }
    if (app.createdOn > best.createdOn) { best = app; continue; }
    if (app.createdOn === best.createdOn && app.id > best.id) best = app;
  }
  return best;
}

/**
 * THE day a first dollar arrives at this grain: submission → committee → effective →
 * ROSTER LOAD → first claim → payment lag.
 *
 * This is the honest, computable ranking metric. A contracted-rate NPV was deliberately
 * rejected: nobody publishes commercial rates, so an NPV would be fake precision dressed as
 * an answer.
 *
 * INVARIANT (A1 x A3): the day returned here is the first day a cash projection for this grain
 * can turn positive. A3 reads THIS function rather than recomputing the composition.
 */
export function firstDollarDay(state: WorldState, key: EnrollmentKey): EpochDay | null {
  const app = applicationAtGrain(state, key);
  if (app === null) return null;
  const t = applicationTimeline(state, app);
  if (t.terminal) return null;
  return t.projectedFirstDollarDay;
}

/** Days from today until the first dollar at this grain. Negative once the day has passed. */
export function daysToFirstDollar(state: WorldState, key: EnrollmentKey): number | null {
  const d = firstDollarDay(state, key);
  return d === null ? null : diffDays(state.meta.today, d);
}

type FirstDollarLeg = {
  readonly legKey: string;
  readonly label: string;
  readonly endsOn: EpochDay;
  readonly observed: boolean;
};

function firstDollarLegs(t: ApplicationTimeline): readonly FirstDollarLeg[] {
  return [
    { legKey: 'committee', label: 'Submission to committee approval', endsOn: t.projectedApprovalDay, observed: t.credentialedOn !== null },
    { legKey: 'contract_sent', label: 'Approval to contract in hand', endsOn: t.projectedContractSentDay, observed: t.contractSentOn !== null },
    { legKey: 'executed', label: 'Contract in hand to fully executed', endsOn: t.projectedExecutionDay, observed: t.contractExecutedOn !== null },
    { legKey: 'effective', label: 'Effective date, the later of execution and approval', endsOn: t.projectedEffectiveDay, observed: t.effectiveOn !== null },
    { legKey: 'roster_load', label: 'Roster load — claims still deny in this window', endsOn: t.projectedRosterLoadDay, observed: t.rosterLoadedOn !== null },
    { legKey: 'first_claim', label: 'Roster load to the first billable session', endsOn: t.projectedFirstClaimDay, observed: false },
    { legKey: 'payment', label: 'Clean claim to money in the account', endsOn: t.projectedFirstDollarDay, observed: false },
  ];
}

/* ══════════════════════════════ money waiting behind a stall ══════════════════════════════ */

function claimChargeCents(lines: readonly { readonly chargeCents: number }[]): Cents {
  return sumCents(lines.map((l) => cents(l.chargeCents)));
}

export type MoneyWaiting = {
  readonly amountCents: Cents;
  readonly claimCount: number;
};

/**
 * What is stuck behind one application: the unpaid balance on claims already filed at that
 * exact 5-tuple. It is an integer sum of already-integer cents and introduces zero rounding.
 *
 * Claims join on the CLAIM's own 5-tuple, never on the provider's current TIN or location.
 */
export function moneyWaitingBehind(state: WorldState, key: EnrollmentKey): MoneyWaiting {
  const amounts: Cents[] = [];
  let claimCount = 0;
  const claims = Object.values(state.observed.claims).slice().sort((a, b) => cmpStr(a.id, b.id));
  for (const c of claims) {
    if (c.voidedOn !== null) continue;
    if (c.lifecycle === 'draft' || c.lifecycle === 'voided') continue;
    const claimKey: EnrollmentKey = {
      providerId: c.renderingProviderId,
      payerId: c.payerId,
      productId: c.productId,
      tin: c.billingTin,
      locationId: c.serviceLocationId,
    };
    if (!grainEquals(claimKey, key)) continue;
    const charge = claimChargeCents(c.lines);
    const paid = c.adjudication === null
      ? cents(0)
      : sumCents(c.adjudication.lines.map((l) => cents(l.paidCents)));
    const outstanding = subCents(charge, paid);
    if (outstanding <= 0) continue;
    amounts.push(outstanding);
    claimCount += 1;
  }
  return { amountCents: sumCents(amounts), claimCount };
}

/* ══════════════════════════════ readiness blockers ══════════════════════════════ */

type Blocker = {
  readonly blockerKey: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly why: string;
  readonly whatToDo: string;
  readonly effortRank: number;
  readonly blocking: boolean;
};

function blockerCompare(a: Blocker, b: Blocker): number {
  if (a.effortRank !== b.effortRank) return a.effortRank - b.effortRank;
  if (a.blocking !== b.blocking) return a.blocking ? -1 : 1;
  return cmpStr(a.blockerKey, b.blockerKey);
}

/**
 * Every route but PECOS reads the CAQH profile, and every one of those plans has to be
 * authorized INDIVIDUALLY inside CAQH. A plan using its own portal still pulls the profile.
 */
function routeUsesCaqh(route: string): boolean {
  return route !== 'pecos_855i';
}

function isPrescriber(licenseType: LicenseType | null): boolean {
  return licenseType !== null && PRESCRIBER_LICENSE_TYPES.includes(licenseType);
}

/** Work-history gaps longer than the rulebook threshold that carry no written explanation. */
export function unexplainedWorkHistoryGaps(p: ObservedProvider, today: EpochDay): number {
  const segs = p.workHistory
    .map((s) => ({
      from: tryFromIso(s.fromIso),
      to: s.toIso === null ? today : tryFromIso(s.toIso),
      explained: s.gapExplanation !== null,
    }))
    .filter((s): s is { from: EpochDay; to: EpochDay; explained: boolean } =>
      s.from !== null && s.to !== null)
    .slice()
    .sort((a, b) => a.from - b.from);
  let gaps = 0;
  let cursor: EpochDay | null = null;
  for (const s of segs) {
    if (cursor !== null && diffDays(cursor, s.from) > WORK_HISTORY_GAP_DAYS.value && !s.explained) {
      gaps += 1;
    }
    if (cursor === null || s.to > cursor) cursor = s.to;
  }
  if (cursor !== null && diffDays(cursor, today) > WORK_HISTORY_GAP_DAYS.value) {
    const trailingExplained = segs.some((s) => s.explained && s.to >= cursor);
    if (!trailingExplained) gaps += 1;
  }
  return gaps;
}

function documentOfKind(
  docs: readonly ObservedDocument[],
  kind: DocumentKind,
): ObservedDocument | null {
  for (const d of docs) {
    if (d.kind === kind) return d;
  }
  return null;
}

type ReadinessInput = {
  readonly state: WorldState;
  readonly provider: ObservedProvider;
  readonly payerId: PayerId;
  readonly timeline: ApplicationTimeline | null;
};

function computeBlockers(i: ReadinessInput): {
  readonly blockers: readonly Blocker[];
  readonly satisfied: readonly Blocker[];
} {
  const { state, provider, payerId, timeline } = i;
  const today = state.meta.today;
  const p = payer(payerId);
  const route = p === null ? 'payer_portal' : p.route;
  const name = p === null ? payerId : p.displayName;
  const docs = documentsFor(state, provider.id);
  const blockers: Blocker[] = [];
  const satisfied: Blocker[] = [];

  /* 1 · CAQH payer authorization — opt-in per plan, and the classic silent stall. */
  if (routeUsesCaqh(route)) {
    const authorized = provider.caqh.authorizedPayerIds.includes(payerId);
    const b: Blocker = {
      blockerKey: 'caqh_payer_not_authorized',
      label: `${name} is not authorized to see this CAQH profile`,
      shortLabel: 'payer not authorized in CAQH',
      why: CAQH_AUTHORIZATION_IS_THE_COMMON_SILENT_STALL,
      whatToDo: `Open CAQH ProView, go to Authorize, and tick ${name}. Nothing else changes and `
        + 'nothing anywhere will tell you it was missing.',
      effortRank: 1,
      blocking: true,
    };
    if (authorized) satisfied.push(b); else blockers.push(b);
  }

  /* 2 · CAQH attestation freshness — 120 days. */
  {
    const last = provider.caqh.lastAttestedOn;
    const stale = last === null || diffDays(last, today) > CAQH_ATTESTATION_DAYS.value;
    const b: Blocker = {
      blockerKey: 'caqh_attestation_stale',
      label: last === null
        ? 'CAQH profile has never been attested'
        : `CAQH attestation is ${dayCount(diffDays(last, today))} old`,
      shortLabel: 'CAQH attestation lapsed',
      why: `The CAQH profile must be re-attested every ${integer(CAQH_ATTESTATION_DAYS.value)} `
        + 'days. A lapse blocks new applications and can trigger denials at payers you are '
        + 'already on.',
      whatToDo: 'Re-attest in CAQH ProView. It is one screen and it takes minutes.',
      effortRank: 1,
      blocking: true,
    };
    if (stale) blockers.push(b); else satisfied.push(b);
  }

  /* 3 · CAQH sections. */
  {
    const missing = REQUIRED_CAQH_SECTIONS.value.filter(
      (s) => !provider.caqh.completedSections.some((c) => c === s),
    );
    const b: Blocker = {
      blockerKey: 'caqh_sections_incomplete',
      label: missing.length === 0
        ? 'CAQH sections are complete'
        : `${pluralize(missing.length, 'CAQH section is', 'CAQH sections are')} incomplete`,
      shortLabel: `${integer(missing.length)} incomplete CAQH sections`,
      why: 'A profile missing a required section is not "in progress" to a payer, it is unusable.',
      whatToDo: missing.length === 0
        ? 'Nothing to do.'
        : `Complete: ${missing.map((s) => humanizeEnum(s)).join(', ')}.`,
      effortRank: 2,
      blocking: true,
    };
    if (missing.length === 0) satisfied.push(b); else blockers.push(b);
  }

  /* 4 · NPI. */
  {
    const b: Blocker = {
      blockerKey: 'npi_missing',
      label: 'No NPI on file',
      shortLabel: 'no NPI on file',
      why: 'Every application and every claim is keyed to the individual NPI.',
      whatToDo: 'Add the individual NPI from the NPPES registry.',
      effortRank: 2,
      blocking: true,
    };
    if (provider.npi === null || provider.npi.length === 0) blockers.push(b);
    else satisfied.push(b);
  }

  /* 5 · Taxonomy. */
  {
    const b: Blocker = {
      blockerKey: 'taxonomy_missing',
      label: 'No taxonomy code on file',
      shortLabel: 'no taxonomy code',
      why: 'The taxonomy code is how a plan decides which network you belong in.',
      whatToDo: 'Add the taxonomy code that matches the licence type.',
      effortRank: 2,
      blocking: true,
    };
    if (provider.taxonomyCode === null) blockers.push(b); else satisfied.push(b);
  }

  /* 6 · Work-history gaps. */
  {
    const gaps = unexplainedWorkHistoryGaps(provider, today);
    const b: Blocker = {
      blockerKey: 'work_history_gaps',
      label: gaps === 0
        ? 'Work history is continuous, or every gap is explained'
        : `${pluralize(gaps, 'unexplained work-history gap', 'unexplained work-history gaps')}`,
      shortLabel: pluralize(gaps, 'unexplained work-history gap', 'unexplained work-history gaps'),
      why: `Work history must be continuous since professional school, and any gap longer than `
        + `${integer(WORK_HISTORY_GAP_DAYS.value)} days needs a written explanation.`,
      whatToDo: 'Write one sentence per gap. A gap with a sentence beside it stops being a '
        + 'question the committee has to ask you.',
      effortRank: 2,
      blocking: true,
    };
    if (gaps === 0) satisfied.push(b); else blockers.push(b);
  }

  /* 7 · Required documents for this route. */
  {
    const required: readonly DocumentKind[] = REQUIRED_DOCUMENTS_BY_ROUTE.value[route] ?? [];
    const missing = required.filter((k) => documentOfKind(docs, k) === null);
    const b: Blocker = {
      blockerKey: 'documents_missing',
      label: missing.length === 0
        ? 'Every document this route asks for is on file'
        : `${pluralize(missing.length, 'required document is', 'required documents are')} missing`,
      shortLabel: missing.length === 1
        ? `missing ${DOCUMENT_KIND_LABEL[missing[0] ?? 'other']}`
        : `${integer(missing.length)} missing documents`,
      why: `This route (${p === null ? route : p.routeLabel}) will not move without them.`,
      whatToDo: missing.length === 0
        ? 'Nothing to do.'
        : `Add: ${missing.map((k) => DOCUMENT_KIND_LABEL[k]).join(', ')}.`,
      effortRank: 3,
      blocking: true,
    };
    if (missing.length === 0) satisfied.push(b); else blockers.push(b);
  }

  /* 8 · A certificate of insurance that expires before the committee is projected to meet. */
  {
    const coi = documentOfKind(docs, 'malpractice_coi');
    const expiry = coi === null ? null : dayFromIso(coi.expiresIso);
    const committeeDay = timeline === null ? null : timeline.projectedApprovalDay;
    const collides = expiry !== null && committeeDay !== null && expiry < committeeDay;
    const b: Blocker = {
      blockerKey: 'coi_expires_before_committee',
      label: collides && expiry !== null && committeeDay !== null
        ? `Malpractice certificate expires ${dateDisplay(expiry)}, before the committee is `
          + `projected to meet on ${dateDisplay(committeeDay)}`
        : 'Malpractice certificate outlasts the projected committee date',
      shortLabel: 'COI expires before the committee meets',
      why: 'A certificate that expires mid-review sends the file back to the start of the queue, '
        + 'and nothing warns you on the day it happens.',
      whatToDo: 'Renew the certificate now and replace the copy on the application, rather than '
        + 'on the expiry date.',
      effortRank: 3,
      blocking: true,
    };
    if (collides) blockers.push(b); else satisfied.push(b);
  }

  /* 9 · A licence that expires before the projected effective date. */
  {
    const effectiveDay = timeline === null ? null : timeline.projectedEffectiveDay;
    let earliest: EpochDay | null = null;
    for (const l of provider.licenses) {
      const d = dayFromIso(l.expiresIso);
      if (d === null) continue;
      if (earliest === null || d < earliest) earliest = d;
    }
    const collides = earliest !== null && effectiveDay !== null && earliest < effectiveDay;
    const b: Blocker = {
      blockerKey: 'license_expires_before_effective',
      label: collides && earliest !== null
        ? `A state licence expires ${dateDisplay(earliest)}, before the projected effective date`
        : 'Every state licence outlasts the projected effective date',
      shortLabel: 'licence expires before the effective date',
      why: 'A lapsed licence at any point in the review is a denial, not a delay.',
      whatToDo: 'Renew with the licensing board and replace the document on the application.',
      effortRank: 4,
      blocking: true,
    };
    if (collides) blockers.push(b); else satisfied.push(b);
  }

  /* 10 · DEA / CDS — PRESCRIBERS ONLY. Never rendered for an LCSW, LMFT, LPC or LMHC. */
  if (isPrescriber(provider.licenseType)) {
    const dea = documentOfKind(docs, 'dea_registration');
    const b: Blocker = {
      blockerKey: 'dea_missing',
      label: 'No DEA registration on file',
      shortLabel: 'no DEA registration',
      why: 'This provider prescribes, so the plan will ask for the DEA registration.',
      whatToDo: 'Add the current DEA registration certificate.',
      effortRank: 3,
      blocking: true,
    };
    if (dea === null) blockers.push(b); else satisfied.push(b);
  } else {
    satisfied.push({
      blockerKey: 'dea_not_applicable',
      label: 'No DEA or CDS registration is required',
      shortLabel: 'DEA not applicable',
      why: DEA_IS_PRESCRIBERS_ONLY,
      whatToDo: 'Nothing. If a form asks for one, the form is wrong for this licence type.',
      effortRank: 1,
      blocking: false,
    });
  }

  /* 11 · Behavioural health carved out to another plan. */
  if (p !== null && p.carveOutToPayerId !== null) {
    blockers.push({
      blockerKey: 'behavioral_health_carved_out',
      label: `${name} does not administer its own behavioural health`,
      shortLabel: 'behavioural health is carved out',
      why: `${name} routes behavioural health to ${payerLabel(p.carveOutToPayerId)}. Being `
        + 'credentialed here does not make a therapy claim payable here.',
      whatToDo: `Apply to ${payerLabel(p.carveOutToPayerId)} instead, and check the member card `
        + 'for the behavioural-health payer id before filing.',
      effortRank: 4,
      blocking: true,
    });
  }

  /* 12 · Non-delegated group: roster membership is not credentialing. */
  if (p !== null && !p.delegationAvailable) {
    const inAGroup = Object.values(state.observed.groups)
      .some((g) => g.memberProviderIds.includes(provider.id));
    const b: Blocker = {
      blockerKey: 'individual_credentialing_required',
      label: `${name} does not delegate credentialing`,
      shortLabel: 'group membership is not linkage here',
      why: 'Adding this clinician to the group roster still requires individual credentialing. '
        + 'Group membership is not automatic linkage.',
      whatToDo: 'File an individual application as well as the roster addition, and expect the '
        + 'individual clock, not the roster clock.',
      effortRank: 5,
      blocking: true,
    };
    if (inAGroup) blockers.push(b); else satisfied.push(b);
  }

  /* 13 · Medicaid: state enrollment comes before the MCO. */
  if (p !== null && p.route === 'state_portal_plus_mco') {
    const b: Blocker = {
      blockerKey: 'state_medicaid_id_missing',
      label: 'No state Medicaid id on file',
      shortLabel: 'no state Medicaid id',
      why: 'State enrollment comes first and the managed-care enrollment second. Missing the '
        + 'first makes the second silently useless.',
      whatToDo: 'Enroll with the state Medicaid programme and record the id before filing here.',
      effortRank: 5,
      blocking: true,
    };
    if (provider.medicaidId === null) blockers.push(b); else satisfied.push(b);
  }

  return {
    blockers: blockers.slice().sort(blockerCompare),
    satisfied: satisfied.slice().sort(blockerCompare),
  };
}

/* ══════════════════════════════ follow-up agent ══════════════════════════════ */

export type FollowUpDraft = {
  readonly subject: string;
  readonly body: string;
};

/**
 * A DETERMINISTIC TEMPLATE. No model, no network, no randomness: the same world and the same
 * step always produce the same characters. Panelist drafts it; a person sends it.
 */
export function followUpDraft(
  state: WorldState,
  app: ObservedApplication,
  dayAfterSubmission: number,
  channel: EvidenceChannel,
  purpose: string,
): FollowUpDraft {
  const p = payer(app.grain.payerId);
  const name = p === null ? app.grain.payerId : p.displayName;
  const provider = providerOf(state, app.grain.providerId);
  const providerName = provider === null ? app.grain.providerId : provider.legalName;
  const npi = provider === null || provider.npi === null ? 'unknown' : provider.npi;
  const submitted = app.submittedOn === null ? 'unknown' : dateDisplay(app.submittedOn);
  const window = p === null
    ? 'unknown'
    : `${integer(p.p50Days)} days at the median and ${integer(p.p90Days)} days at the 90th percentile`;
  const refs = [
    `Application reference: ${app.id}`,
    `Provider: ${providerName}`,
    `NPI: ${npi}`,
    `Tax id on the application: ${app.grain.tin}`,
    `Service location: ${app.grain.locationId}`,
    `Product: ${app.grain.productId}`,
    `Submitted: ${submitted}`,
    `Day ${integer(dayAfterSubmission)} follow-up`,
  ].join('\n');

  if (channel === 'rep_call') {
    const body = [
      `Call script — ${name} provider services.`,
      '',
      refs,
      '',
      'Ask, in this order, and write the answer next to each:',
      `1. Is the application for ${providerName}, NPI ${npi}, showing as received?`,
      '2. Which state is the file in right now: intake, primary source verification, or committee?',
      '3. Is anything outstanding from us? Ask for the specific document name.',
      '4. What is the next committee date for this specialty and state?',
      '5. What is the reference number for this call, and your name?',
      '',
      purpose,
      '',
      'Note for the file: what a representative says is not confirmation on its own. Ask for it '
      + 'in writing, and record the call reference either way.',
    ].join('\n');
    return { subject: `Call ${name} — application ${app.id}`, body };
  }

  const body = [
    `To: ${name} provider network services`,
    `Subject: Application status — ${providerName}, NPI ${npi}`,
    '',
    'Hello,',
    '',
    `I am following up on a participation application submitted on ${submitted}.`,
    '',
    refs,
    '',
    purpose,
    '',
    `Your published processing window for this application type is ${window}. Please confirm `
    + 'the current state of the file, anything outstanding from us, and the next committee date.',
    '',
    'A written reply is what I need for the file.',
    '',
    'Thank you,',
    providerName,
  ].join('\n');
  return { subject: `Application status — ${providerName} — ${app.id}`, body };
}

/* ══════════════════════════════ panel-closure packet ══════════════════════════════ */

function evidenceAbout(
  state: WorldState,
  payerId: PayerId,
  question: string,
): readonly Evidence[] {
  const out: Evidence[] = [];
  for (const e of state.observed.evidence) {
    if (e.question !== question) continue;
    if (e.subject.s === 'payer' && e.subject.payerId === payerId) { out.push(e); continue; }
    if (e.subject.s === 'enrollment' && e.subject.key.payerId === payerId) out.push(e);
  }
  return out.slice().sort((a, b) => cmpStr(a.id, b.id));
}

/**
 * Generated on SUSPICION, and it says so in its first line. Panel closure is not knowable from
 * outside, and a representative's word is `never_confirming`.
 */
export function panelClosurePacket(
  state: WorldState,
  payerId: PayerId,
  productId: string,
  providerId: ProviderId,
): PanelClosurePacketReport {
  const p = payer(payerId);
  const name = p === null ? payerId : p.displayName;
  const provider = providerOf(state, providerId);
  const panelEvidence = evidenceAbout(state, payerId, 'panel_status');
  const stated = panelEvidence.filter(
    (e) => e.content.c === 'panel_state' && e.content.panel === 'closed',
  );
  const app = (() => {
    for (const a of applicationsInOrder(state)) {
      if (a.grain.payerId === payerId && a.grain.providerId === providerId) return a;
    }
    return null;
  })();
  const t = app === null ? null : applicationTimeline(state, app);

  const observedLines: string[] = [];
  if (app !== null && t !== null) {
    observedLines.push(
      `Application ${app.id} was submitted `
      + `${app.submittedOn === null ? 'not yet' : dateDisplay(app.submittedOn)}.`,
    );
    if (app.submittedOn !== null) {
      observedLines.push(
        `That is ${dayCount(diffDays(app.submittedOn, state.meta.today))} ago, against a `
        + `published window of ${integer(p === null ? 0 : p.p50Days)} days at the median and `
        + `${integer(p === null ? 0 : p.p90Days)} at the 90th percentile.`,
      );
    }
    observedLines.push(
      `${integer(app.followUps.length)} follow-up contacts are logged against this file.`,
    );
    observedLines.push(
      `The file is in ${CREDENTIALING_STAGE_LABEL[t.position]}`
      + `${t.positionIsInferred ? ', estimated from elapsed time' : ''}.`,
    );
  } else {
    observedLines.push('No application to this plan is on file in this world.');
  }

  const reason = stated.length === 0
    ? 'No stated reason has been received. Nothing has been said in writing about panel status.'
    : stated.map((e) => `${channelLabel(e.source.channel)} on ${dateDisplay(e.observedOn)}: `
      + 'the panel was described as closed. That channel is '
      + `${humanizeEnum(e.confirmation.criterion)}.`).join(' ');

  const languages = provider === null || provider.languages.length === 0
    ? 'unknown'
    : provider.languages.join(', ');
  const licenceLine = provider === null || provider.licenseType === null
    ? 'unknown'
    : provider.licenseType;
  const taxonomyLine = provider === null || provider.taxonomyCode === null
    ? 'unknown'
    : provider.taxonomyCode;
  const locationId = app === null ? 'unknown' : app.grain.locationId;
  const place = state.observed.locations[locationId];
  const geography = place === undefined
    ? 'unknown'
    : `${place.city}, ${place.stateCode} ${place.postalCode}`;
  const eveningHours = state.assumptions['practice.eveningHours'];
  const eveningLine = eveningHours === undefined || eveningHours.t === 'unknown'
    ? 'unknown — set it in the assumptions drawer and it appears here'
    : eveningHours.t === 'bool' && eveningHours.b
      ? 'yes, evening appointments are offered'
      : 'no evening appointments are offered';

  return {
    packetKey: `${payerId}|${productId}|${providerId}`,
    payerId,
    payerLabel: name,
    productId,
    suspicionNotice: PANEL_CLOSURE_IS_A_SUSPICION_TEXT,
    confidenceLabel: stated.length === 0
      ? 'Suspected, on elapsed time alone'
      : 'Suspected, and one source has said so — which is not confirmation',
    sections: [
      {
        heading: 'What this packet is',
        body: PANEL_CLOSURE_IS_A_SUSPICION_TEXT,
      },
      {
        heading: 'What we observed',
        body: observedLines.join(' '),
      },
      {
        heading: 'What the plan has stated',
        body: reason,
      },
      {
        heading: 'What this clinician brings to the network',
        body: [
          `Licence type: ${licenceLine}.`,
          `Taxonomy: ${taxonomyLine}.`,
          `Languages: ${languages}.`,
          `Geography: ${geography}.`,
          `Evening availability: ${eveningLine}.`,
          'Every item above is drawn from the profile on file, not asserted on the clinician\'s '
          + 'behalf.',
        ].join(' '),
      },
      {
        heading: 'What we are asking for',
        body: `A written statement of panel status for this specialty in this county, and if the `
          + `panel is closed, consideration under ${name}'s network-exception process on the `
          + 'grounds above. A written answer either way closes the question; a phone call does '
          + 'not.',
      },
    ],
    citedEvidenceIds: panelEvidence.map((e) => e.id),
    generatedFor: provider === null ? providerId : provider.legalName,
  };
}

/* ══════════════════════════════ the report ══════════════════════════════ */

function pipelineStateFor(t: ApplicationTimeline): ReportPipelineState {
  if (t.terminal) return 'skipped';
  if (t.blocked) return 'blocked';
  if (t.stalled || t.severelyStalled) return 'stalled';
  return 'current';
}

function stepDay(t: ApplicationTimeline, stage: CredentialingStage): EpochDay | null {
  switch (stage) {
    case 'draft': return t.createdOn;
    case 'submitted': return t.submittedOn;
    case 'received': return t.substageEntry.received;
    case 'psv': return t.substageEntry.psv;
    case 'committee': return t.substageEntry.committee;
    case 'approved': return t.credentialedOn ?? t.projectedApprovalDay;
    case 'contracting': return t.contractSentOn ?? t.projectedContractSentDay;
    case 'executed': return t.contractExecutedOn ?? t.projectedExecutionDay;
    case 'effective': return t.effectiveOn ?? t.projectedEffectiveDay;
    case 'roster_loaded': return t.rosterLoadedOn ?? t.projectedRosterLoadDay;
    default: return null;
  }
}

function stageIndex(position: CredentialingPosition): number {
  for (let i = 0; i < CREDENTIALING_STAGES.length; i += 1) {
    if (CREDENTIALING_STAGES[i] === position) return i;
  }
  return -1;
}

function applicationSteps(t: ApplicationTimeline): ApplicationReport['steps'] {
  const currentIndex = stageIndex(t.position);
  const out: {
    id: string; label: string; state: ReportPipelineState; meta: string; hint: string;
  }[] = [];
  for (let i = 0; i < CREDENTIALING_STAGES.length; i += 1) {
    const stage = CREDENTIALING_STAGES[i] ?? 'draft';
    const d = stepDay(t, stage);
    let s: ReportPipelineState;
    if (currentIndex === -1) s = i === 0 ? 'done' : 'skipped';
    else if (i < currentIndex) s = 'done';
    else if (i === currentIndex) s = pipelineStateFor(t);
    else s = 'todo';
    out.push({
      id: `${t.applicationId}:${stage}`,
      label: CREDENTIALING_STAGE_LABEL[stage],
      state: s,
      meta: d === null ? 'unknown' : dateDisplay(d),
      hint: CREDENTIALING_STAGE_HINT[stage],
    });
  }
  return out;
}

function medianOf(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const xs = values.slice().sort((a, b) => a - b);
  const mid = xs.length >> 1;
  if (xs.length % 2 === 1) return xs[mid] ?? null;
  const lo = xs[mid - 1];
  const hi = xs[mid];
  if (lo === undefined || hi === undefined) return null;
  return roundDiv(lo + hi, 2);
}

function missingDocumentLabels(
  state: WorldState,
  app: ObservedApplication,
): readonly string[] {
  const required: readonly DocumentKind[] = REQUIRED_DOCUMENTS_BY_ROUTE.value[app.route] ?? [];
  const attached: DocumentKind[] = [];
  for (const id of app.attachedDocumentIds) {
    const d = state.observed.documents[id];
    if (d !== undefined && d.removedOn === null) attached.push(d.kind);
  }
  return required.filter((k) => !attached.includes(k)).map((k) => DOCUMENT_KIND_LABEL[k]);
}

function followUpPlanFor(
  state: WorldState,
  app: ObservedApplication,
): FollowUpPlanReport {
  const today = state.meta.today;
  const p = payer(app.grain.payerId);
  const name = p === null ? app.grain.payerId : p.displayName;
  const cadence = FOLLOW_UP_CADENCE.value;
  const steps: FollowUpStepReport[] = [];
  let nextDue: EpochDay | null = null;

  for (let i = 0; i < cadence.length; i += 1) {
    const c = cadence[i];
    if (c === undefined) continue;
    const dueDay = app.submittedOn === null ? null : addDays(app.submittedOn, c.dayAfterSubmission);
    const nextC = cadence[i + 1];
    const nextDueDay = app.submittedOn === null || nextC === undefined
      ? null
      : addDays(app.submittedOn, nextC.dayAfterSubmission);
    const done = dueDay !== null && app.followUps.some(
      (f) => f.onDay >= dueDay && (nextDueDay === null || f.onDay < nextDueDay),
    );
    let status: FollowUpStepReport['status'];
    if (done) status = 'done';
    else if (dueDay === null || today < dueDay) status = 'upcoming';
    else if (nextDueDay !== null && today >= nextDueDay) status = 'missed';
    else status = 'due';
    if (status === 'due' || status === 'missed') {
      if (nextDue === null && dueDay !== null) nextDue = dueDay;
    }
    if (status === 'upcoming' && nextDue === null && dueDay !== null) nextDue = dueDay;
    const draft = followUpDraft(state, app, c.dayAfterSubmission, c.channel, c.purpose);
    steps.push({
      stepKey: `${app.id}:d${integer(c.dayAfterSubmission)}`,
      dueOn: reportDay(dueDay, today, app.submittedOn === null),
      dayLabel: `Day ${integer(c.dayAfterSubmission)}`,
      channelLabel: channelLabel(c.channel),
      purpose: c.purpose,
      status,
      statusLabel: humanizeEnum(status),
      actionCostLabel: `${integer(channelActionCost(c.channel))} of today's actions`,
      draftSubject: draft.subject,
      draftBody: draft.body,
    });
  }

  const log: FollowUpLogEntryReport[] = app.followUps
    .slice()
    .sort((a, b) => a.onDay - b.onDay || cmpStr(a.channel, b.channel))
    .map((f, idx) => ({
      entryKey: `${app.id}:log${integer(idx + 1)}`,
      onDay: reportDay(f.onDay, today, false),
      dayLabel: app.submittedOn === null
        ? 'unknown'
        : `Day ${integer(diffDays(app.submittedOn, f.onDay))}`,
      channelLabel: channelLabel(f.channel),
      note: `Contacted ${name} through ${channelLabel(f.channel).toLowerCase()}.`,
    }));

  return {
    applicationId: app.id,
    payerLabel: name,
    referenceLabel: `${app.id} · ${app.grain.tin} · ${app.grain.locationId}`,
    steps,
    log,
    nextDueOn: reportDay(nextDue, today, true),
    whoDoesTheWork: FOLLOW_UP_IS_DRAFTED_NOT_SENT,
  };
}

function recredentialEntries(
  state: WorldState,
  timelines: readonly ApplicationTimeline[],
): readonly RecredentialEntryReport[] {
  const today = state.meta.today;
  const out: RecredentialEntryReport[] = [];

  const collisionFor = (dueDay: EpochDay): string | null => {
    for (const t of timelines) {
      if (t.terminal) continue;
      if (dueDay <= today) continue;
      if (dueDay < t.projectedEffectiveDay) {
        return `Falls before ${payerLabel(t.payerId)} is projected to become effective on `
          + `${dateDisplay(t.projectedEffectiveDay)} — an expiry inside a live review sends the `
          + 'file back to the queue.';
      }
    }
    return null;
  };

  for (const app of applicationsInOrder(state)) {
    const basis = app.approvedOn;
    const scheduled = dayFromIso(app.recredentialDueIso);
    const due = scheduled ?? (basis === null ? null : addMonths(basis, RECREDENTIAL_MONTHS.value));
    if (due === null) continue;
    out.push({
      entryKey: `recred:${app.id}`,
      kind: 'ncqa_recredential',
      kindLabel: 'Recredentialing',
      subjectLabel: `${payerLabel(app.grain.payerId)} · ${app.id}`,
      dueOn: reportDay(due, today, scheduled === null),
      basisLabel: scheduled === null
        ? `${integer(RECREDENTIAL_MONTHS.value)} months from committee approval`
        : 'Scheduled by you',
      source: RECREDENTIAL_MONTHS.source,
      collisionWarning: null,
      tone: toneForOffset(diffDays(today, due)),
    });
  }

  for (const p of Object.values(state.observed.providers)) {
    const last = p.caqh.lastAttestedOn;
    if (last !== null) {
      const due = addDays(last, CAQH_ATTESTATION_DAYS.value);
      out.push({
        entryKey: `caqh:${p.id}`,
        kind: 'caqh_attestation',
        kindLabel: 'CAQH attestation',
        subjectLabel: p.legalName.length === 0 ? p.id : p.legalName,
        dueOn: reportDay(due, today, true),
        basisLabel: `${integer(CAQH_ATTESTATION_DAYS.value)} days from the last attestation`,
        source: CAQH_ATTESTATION_DAYS.source,
        collisionWarning: collisionFor(due),
        tone: toneForOffset(diffDays(today, due)),
      });
    }
    for (const l of p.licenses) {
      const due = dayFromIso(l.expiresIso);
      if (due === null) continue;
      out.push({
        entryKey: `lic:${p.id}:${l.documentId}`,
        kind: 'license_expiry',
        kindLabel: 'Licence expiry',
        subjectLabel: `${l.state} ${l.licenseNumber}`,
        dueOn: reportDay(due, today, false),
        basisLabel: 'Printed on the licence',
        source: '',
        collisionWarning: collisionFor(due),
        tone: toneForOffset(diffDays(today, due)),
      });
    }
    for (const d of documentsFor(state, p.id)) {
      const due = dayFromIso(d.expiresIso);
      if (due === null) continue;
      out.push({
        entryKey: `doc:${d.id}`,
        kind: 'document_expiry',
        kindLabel: `${DOCUMENT_KIND_LABEL[d.kind]} expiry`,
        subjectLabel: d.label,
        dueOn: reportDay(due, today, false),
        basisLabel: 'Printed on the document',
        source: '',
        collisionWarning: collisionFor(due),
        tone: toneForOffset(diffDays(today, due)),
      });
    }
  }

  return out.slice().sort((a, b) => a.dueOn.fromToday - b.dueOn.fromToday
    || cmpStr(a.entryKey, b.entryKey));
}

/**
 * EVERYTHING the credentialing surfaces render, computed once and formatted here, because
 * `view/` has no arithmetic and no formatter.
 */
export function credentialingReport(state: WorldState): CredentialingReport {
  const today = state.meta.today;
  const apps = applicationsInOrder(state);
  const timelines = apps.map((a) => applicationTimeline(state, a));

  /* ── applications ── */
  const applications: ApplicationReport[] = apps.flatMap((app, i): ApplicationReport[] => {
    const t = timelines[i];
    if (t === undefined) return [];
    const p = payer(app.grain.payerId);
    const rosterLagDays = diffDays(t.projectedEffectiveDay, t.projectedRosterLoadDay);
    const dtfd = t.terminal ? null : diffDays(today, t.projectedFirstDollarDay);
    return [{
      applicationId: app.id,
      providerId: app.grain.providerId,
      providerLabel: providerLabelOf(state, app.grain.providerId),
      payerId: app.grain.payerId,
      payerLabel: p === null ? app.grain.payerId : p.displayName,
      payerIsReal: p !== null && p.isReal,
      productId: app.grain.productId,
      grainLabel: grainLabelFor(state, app.grain),
      routeLabel: p === null ? humanizeEnum(app.route) : p.routeLabel,
      stageKey: t.position,
      stageLabel: CREDENTIALING_STAGE_LABEL[t.position],
      stageHint: CREDENTIALING_STAGE_HINT[t.position],
      stageIsInferred: t.positionIsInferred,
      stageState: pipelineStateFor(t),
      steps: applicationSteps(t),
      createdOn: reportDay(app.createdOn, today, false),
      submittedOn: reportDay(app.submittedOn, today, false),
      ageLabel: app.submittedOn === null
        ? 'not submitted'
        : dayCount(diffDays(app.submittedOn, today)),
      ageInStageLabel: dayCount(t.ageInStageDays),
      expectedByP50: reportDay(t.expectedByP50, today, true),
      expectedByP90: reportDay(t.expectedByP90, today, true),
      credentialedOn: reportDay(t.credentialedOn, today, false),
      contractExecutedOn: reportDay(t.contractExecutedOn, today, false),
      effectiveOn: t.effectiveOn === null
        ? reportDay(t.projectedEffectiveDay, today, true)
        : reportDay(t.effectiveOn, today, false),
      rosterLoadedOn: t.rosterLoadedOn === null
        ? reportDay(t.projectedRosterLoadDay, today, true)
        : reportDay(t.rosterLoadedOn, today, false),
      effectiveDateBasis: EFFECTIVE_DATE_RULE_TEXT,
      rosterLagLabel: dayCount(rosterLagDays),
      claimsStillDenyUntil: reportDay(t.projectedRosterLoadDay, today, t.rosterLoadedOn === null),
      stalled: t.stalled,
      severelyStalled: t.severelyStalled,
      stallReason: t.stalled || t.severelyStalled
        ? `${dayCount(t.ageInStageDays)} in ${CREDENTIALING_STAGE_LABEL[t.position].toLowerCase()}, `
          + `against a median of ${dayCount(t.stageP50Days)} and a 90th percentile of `
          + `${dayCount(t.stageP90Days)}.`
        : null,
      blocked: t.blocked,
      blockedReason: t.blocked
        ? 'The plan has asked you for something. Nothing moves until you answer.'
        : null,
      openPayerRequests: app.payerRequests
        .filter((r) => r.respondedOn === null)
        .map((r) => ({
          requestRef: r.requestRef,
          prompt: r.prompt,
          receivedOn: reportDay(r.receivedOn, today, false),
        })),
      missingDocumentLabels: missingDocumentLabels(state, app),
      followUpCountLabel: integer(app.followUps.length),
      daysToFirstDollarLabel: daysAheadLabel(dtfd),
      terminal: t.terminal,
    }];
  });

  /* ── the board ── */
  const stages: PipelineStageReport[] = CREDENTIALING_STAGES.map((stage) => {
    const here = timelines.filter((t) => t.position === stage);
    const ages = here.map((t) => t.ageInStageDays);
    const med = medianOf(ages);
    const anyStalled = here.some((t) => t.stalled || t.severelyStalled);
    const anyBlocked = here.some((t) => t.blocked);
    const state_: ReportPipelineState = here.length === 0
      ? 'todo'
      : anyBlocked ? 'blocked' : anyStalled ? 'stalled' : 'current';
    return {
      stageKey: stage,
      label: CREDENTIALING_STAGE_LABEL[stage],
      hint: CREDENTIALING_STAGE_HINT[stage],
      count: here.length,
      countLabel: integer(here.length),
      applicationIds: here.map((t) => t.applicationId).slice().sort(cmpStr),
      medianAgeLabel: med === null ? 'unknown' : dayCount(med),
      state: state_,
    };
  });

  /* ── stalls, ranked by the money waiting behind them ── */
  const stalledTimelines = timelines.filter((t) => (t.stalled || t.severelyStalled) && !t.terminal);
  const stallRows = stalledTimelines.map((t) => {
    const waiting = moneyWaitingBehind(state, t.key);
    let plan: FollowUpPlanReport | null = null;
    for (const a of apps) {
      if (a.id === t.applicationId && a.submittedOn !== null) plan = followUpPlanFor(state, a);
    }
    const row: StallReport = {
      applicationId: t.applicationId,
      payerLabel: payerLabel(t.payerId),
      stageKey: t.position,
      stageLabel: CREDENTIALING_STAGE_LABEL[t.position],
      ageInStageLabel: dayCount(t.ageInStageDays),
      stageP50Label: dayCount(t.stageP50Days),
      stageP90Label: dayCount(t.stageP90Days),
      multipleOfMedianLabel: t.multipleOfMedianTenths === null
        ? 'unknown'
        : `${oneDecimal(t.multipleOfMedianTenths)}x`,
      moneyWaitingLabel: money(waiting.amountCents),
      moneyWaitingEngineValue: integer(waiting.amountCents),
      claimsWaitingLabel: integer(waiting.claimCount),
      severity: t.severelyStalled ? 'severe' : 'late',
      whatToDo: t.position === 'effective'
        ? 'You are effective and the roster has not loaded. Every claim with a date of service '
          + 'on or after '
          + `${t.effectiveOn === null ? 'the effective date' : dateDisplay(t.effectiveOn)} will `
          + 'keep denying until it does, and the timely-filing clock is running the whole time. '
          + 'Ask the plan in writing for the roster load date, and hold nothing back on the '
          + 'strength of a verbal answer.'
        : t.position === 'contracting'
          ? 'The contract is out and not executed. Half of that wait is yours: countersign, then '
            + 'chase the plan countersignature in writing.'
          : t.severelyStalled
            ? 'Call today. Three times the median in one state is not a queue, it is a file that '
              + 'nobody is holding.'
            : 'Past the 90th percentile. Send the written follow-up and log the reference number.',
      nextFollowUpOn: plan === null ? UNKNOWN_REPORT_DAY : plan.nextDueOn,
    };
    return { row, amountCents: waiting.amountCents };
  }).slice().sort((a, b) => {
    if (a.amountCents !== b.amountCents) return b.amountCents - a.amountCents;
    if (a.row.severity !== b.row.severity) return a.row.severity === 'severe' ? -1 : 1;
    return cmpStr(a.row.applicationId, b.row.applicationId);
  });
  const stalls: readonly StallReport[] = stallRows.map((r) => r.row);
  const stalledMoney = sumCents(stallRows.map((r) => r.amountCents));

  /* ── readiness, per provider per payer, cheapest unblock first ── */
  const providers = Object.values(state.observed.providers)
    .slice()
    .sort((a, b) => cmpStr(a.id, b.id));
  const readiness: PayerReadinessReport[] = [];
  for (const provider of providers) {
    for (const payerId of PAYER_IDS) {
      const key = (() => {
        for (let i = 0; i < apps.length; i += 1) {
          const a = apps[i];
          if (a === undefined) continue;
          if (a.grain.providerId === provider.id && a.grain.payerId === payerId) {
            return { app: a, timeline: timelines[i] ?? null };
          }
        }
        return { app: null, timeline: null };
      })();
      const p = payer(payerId);
      const { blockers, satisfied } = computeBlockers({
        state, provider, payerId, timeline: key.timeline,
      });
      const dtfd = key.app === null || key.timeline === null || key.timeline.terminal
        ? null
        : diffDays(today, key.timeline.projectedFirstDollarDay);
      const name = p === null ? payerId : p.displayName;
      readiness.push({
        providerId: provider.id,
        providerLabel: provider.legalName.length === 0 ? provider.id : provider.legalName,
        payerId,
        payerLabel: name,
        routeLabel: p === null ? 'unknown' : p.routeLabel,
        blockers: blockers.map(toBlockerReport),
        satisfied: satisfied.map(toBlockerReport),
        blockerCountLabel: integer(blockers.length),
        summary: blockers.length === 0
          ? `${name}: nothing is blocking this application today.`
          : `${name}: ${integer(blockers.length)} `
            + `${blockers.length === 1 ? 'blocker' : 'blockers'} — `
            + `${blockers.map((b) => b.shortLabel).join('; ')}.`,
        applicationId: key.app === null ? null : key.app.id,
        daysToFirstDollarLabel: daysAheadLabel(dtfd),
        daysToFirstDollar: dtfd,
      });
    }
  }
  readiness.sort((a, b) => {
    const ad = a.daysToFirstDollar;
    const bd = b.daysToFirstDollar;
    if (ad !== bd) {
      if (ad === null) return 1;
      if (bd === null) return -1;
      return ad - bd;
    }
    return cmpStr(a.providerId, b.providerId) || cmpStr(a.payerId, b.payerId);
  });

  /* ── days to first dollar ── */
  const firstDollarRows: FirstDollarReport[] = timelines.map((t) => {
    const legs: FirstDollarLegReport[] = [];
    let cursor: EpochDay = t.submittedOn ?? today;
    for (const leg of firstDollarLegs(t)) {
      const days = diffDays(cursor, leg.endsOn);
      legs.push({
        legKey: leg.legKey,
        label: leg.label,
        daysLabel: dayCount(days),
        days,
        endsOn: reportDay(leg.endsOn, today, !leg.observed),
        observed: leg.observed,
      });
      cursor = leg.endsOn;
    }
    const total = t.terminal ? null : diffDays(today, t.projectedFirstDollarDay);
    return {
      key: grainKey(t.key),
      applicationId: t.applicationId,
      payerId: t.payerId,
      payerLabel: payerLabel(t.payerId),
      grainLabel: grainLabelFor(state, t.key),
      legs,
      totalDaysLabel: daysAheadLabel(total),
      totalDays: total,
      firstDollarOn: t.terminal
        ? UNKNOWN_REPORT_DAY
        : reportDay(t.projectedFirstDollarDay, today, true),
      rank: 0,
      note: 'Ranked on days to first dollar rather than on a projected contracted rate. Nobody '
        + 'publishes commercial rates, so a rate-based ranking would be precision we do not have.',
    };
  }).slice().sort((a, b) => {
    if (a.totalDays !== b.totalDays) {
      if (a.totalDays === null) return 1;
      if (b.totalDays === null) return -1;
      return a.totalDays - b.totalDays;
    }
    return cmpStr(a.key, b.key);
  }).map((r, idx) => ({ ...r, rank: idx + 1 }));

  /* ── follow-ups ── */
  const followUps = apps
    .filter((a) => a.submittedOn !== null && a.withdrawnOn === null)
    .map((a) => followUpPlanFor(state, a));

  /* ── panel-closure packets, for the files that are past p90 ── */
  // Two things a closure packet is NOT for. Medicare is a public programme with statutory
  // participation rules, not a network with a panel that can close. And a file that has
  // already been approved cannot be sitting behind a closed panel — whatever is wrong there,
  // it is contracting or a roster load, not admission to the network.
  const preDecision: readonly CredentialingPosition[] =
    ['draft', 'submitted', 'received', 'psv', 'committee'];
  const packets: PanelClosurePacketReport[] = timelines
    .filter((t) => {
      const p = payer(t.payerId);
      if (p === null || p.isReal) return false;
      if (!preDecision.includes(t.position)) return false;
      return !t.terminal && (t.stalled || t.severelyStalled);
    })
    .map((t) => panelClosurePacket(state, t.payerId, t.key.productId, t.key.providerId));

  /* ── headline tiles ── */
  const inFlight = timelines.filter((t) => !t.terminal && t.position !== 'roster_loaded');
  const soonest = firstDollarRows.find((r) => r.totalDays !== null && r.totalDays >= 0) ?? null;
  const overdue = firstDollarRows.filter((r) => r.totalDays !== null && r.totalDays < 0);
  const tiles: ReportStat[] = [
    {
      key: 'in_flight',
      label: 'Applications in flight',
      value: integer(inFlight.length),
      detail: `${integer(apps.length)} on file`,
      tone: 'none',
      hint: null,
      engineValue: integer(inFlight.length),
    },
    {
      key: 'stalled',
      label: 'Stalled files',
      value: integer(stalls.length),
      detail: stalls.length === 0 ? 'none past the 90th percentile' : 'past the 90th percentile',
      tone: stalls.length === 0 ? 'ok' : 'late',
      hint: null,
      engineValue: integer(stalls.length),
    },
    {
      key: 'money_waiting',
      label: 'Money waiting behind a stall',
      value: money(stalledMoney),
      detail: 'unpaid balance on claims already filed at those exact grains',
      tone: stalledMoney === 0 ? 'none' : 'late',
      hint: null,
      engineValue: integer(stalledMoney),
    },
    {
      key: 'first_dollar',
      label: 'Soonest first dollar',
      value: soonest === null ? 'unknown' : soonest.totalDaysLabel,
      detail: soonest === null
        ? 'no application is projected to pay'
        : overdue.length === 0
          ? soonest.payerLabel
          : `${soonest.payerLabel} — and ${integer(overdue.length)} already past projection`,
      tone: 'none',
      hint: 'Submission to committee to effective to roster load to first claim to payment.',
      engineValue: soonest === null || soonest.totalDays === null
        ? 'unknown'
        : integer(soonest.totalDays),
    },
  ];

  return {
    scenarioId: state.meta.scenarioId,
    rulesVersion: state.meta.rulesVersion,
    today: reportDay(today, today, false),
    tiles,
    stages,
    applications,
    stalls,
    readiness,
    firstDollar: firstDollarRows,
    followUps,
    recredential: recredentialEntries(state, timelines),
    packets,
    notes: {
      effectiveDateRule: EFFECTIVE_DATE_RULE_TEXT,
      substageIsInferred: SUBSTAGE_IS_INFERRED_TEXT,
      caqhAuthorization: CAQH_AUTHORIZATION_IS_THE_COMMON_SILENT_STALL,
      deaPrescribersOnly: DEA_IS_PRESCRIBERS_ONLY,
      followUpOwnership: FOLLOW_UP_IS_DRAFTED_NOT_SENT,
      panelClosureSuspicion: PANEL_CLOSURE_IS_A_SUSPICION_TEXT,
      syntheticData: 'Every payer, plan, person, practice and claim in this sandbox is invented. '
        + 'Medicare is the one real payer, because it is a public programme rather than a company.',
    },
  };
}

function toBlockerReport(b: Blocker): BlockerReport {
  return {
    blockerKey: b.blockerKey,
    label: b.label,
    shortLabel: b.shortLabel,
    why: b.why,
    whatToDo: b.whatToDo,
    effortRank: b.effortRank,
    effortLabel: BLOCKER_EFFORT_LABEL[b.effortRank] ?? 'unknown',
    blocking: b.blocking,
    tone: b.blocking ? 'late' : 'ok',
  };
}
