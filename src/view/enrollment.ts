/**
 * A2 — enrollment grain, denial triage, investigations, work queue.
 * NO ARITHMETIC IN THIS FILE. Every number arrives already formatted by `engine/enrollment.ts`.
 *
 * Reasoning produces RANKED HYPOTHESES, never a single asserted causal chain. "Insufficient
 * evidence" is a first-class output and must be renderable: `TriageRowModel.abstained` and
 * `DenialDetailView.insufficientEvidence` exist for exactly that, and an abstention carries no
 * confidence label at all.
 */
import type { EpochDay } from '../core/brand';
import type { WorldState } from '../core/world';
import * as E from '../engine/enrollment';
import type {
  Day, EvidenceCardModel, HypothesisCardModel, PageHeader, ScreenModel, StatTileModel,
  TableModel, Text, WorkItemModel,
} from './primitives';
import { day, EMPTY_TABLE, NO_DAY, SYNTHETIC_DATA_NOTICE, toneFor } from './primitives';
import { world } from '../engine/step';
import { DEFAULT_SCENARIO_ID, scenario } from '../fixtures/worlds/index';

/**
 * A `Day` plus the relative phrase, which `DayChip` wants as a STRING and which `view/` may
 * not compute. `DayModel` is assignable everywhere a `Day` is expected.
 */
export type DayModel = Day & { readonly relative: Text };

/** `EvidenceCardModel` whose days carry the relative phrase `DayChip` needs. */
export type EnrollmentEvidenceCard = EvidenceCardModel & {
  readonly observedOn: DayModel;
  readonly issuedOn: DayModel | null;
};

/**
 * TEMPORARY SEAM. `WorldProvider` does not yet carry a decoded `WorldState`
 * (CONTRACT §5.17 says `useWorld()` will return `{state, dispatch, today}`). Until it does,
 * the screens replay a compiled-in scenario so that every route renders REAL computed values
 * rather than a placeholder. Replace the call site with `useWorld().state` when it lands.
 */
export function scenarioWorld(scenarioId: string): WorldState {
  const s = scenario(scenarioId) ?? scenario(DEFAULT_SCENARIO_ID);
  if (s === null) return world(1, [], scenarioId);
  return world(s.seed, s.events, s.scenarioId);
}

export const DEFAULT_SCENARIO: string = DEFAULT_SCENARIO_ID;

/* ────────────────────────────── models ────────────────────────────── */

export type GrainRowModel = {
  readonly grainKey: string;
  readonly providerLabel: Text;
  readonly payerLabel: Text;
  readonly productLabel: Text;
  readonly tinLabel: Text;
  readonly locationLabel: Text;
  readonly stateLabel: Text;
  readonly effectiveFrom: DayModel;
  /** Rendered as the payer states it: INCLUSIVE. Stored half-open. */
  readonly termDateInclusive: DayModel | null;
  readonly knownFrom: DayModel;
  readonly knownLagLabel: Text;
  readonly sourceEvidenceIds: readonly string[];
};

export type GrainView = {
  readonly rows: readonly GrainRowModel[];
  readonly tiles: readonly StatTileModel[];
  readonly grainExplanation: Text;
};

export type TriageRowModel = {
  readonly claimId: string;
  readonly dos: DayModel;
  readonly payerLabel: Text;
  readonly carcLabels: readonly Text[];
  readonly amountAtRisk: Text;
  readonly topHypothesisLabel: Text;
  readonly confidenceLabel: Text;
  readonly abstained: boolean;
  readonly investigationId: string | null;
  readonly appealDeadline: DayModel | null;
  readonly timelyFilingDeadline: DayModel;
};

export type TriageView = {
  readonly rows: readonly TriageRowModel[];
  readonly tiles: readonly StatTileModel[];
  readonly linkage: readonly LinkageCandidateModel[];
};

export type LinkageCandidateModel = {
  readonly candidateId: string;
  readonly label: Text;
  readonly claimIds: readonly string[];
  readonly claimCountLabel: Text;
  readonly amountAtRisk: Text;
};

export type DiscriminatingQuestionModel = {
  readonly question: Text;
  readonly channelLabel: Text;
  readonly costLabel: Text;
  readonly wouldSeparate: readonly string[];
  readonly confirmationNote: Text;
  readonly expectationLines: readonly Text[];
};

/**
 * `HypothesisCardModel` plus the things a hypothesis is not allowed to leave out: the entity
 * tuple it implicates, and what would have to change.
 */
export type EnrollmentHypothesisCard = HypothesisCardModel & {
  readonly mechanism: Text;
  readonly implicatesLabel: Text;
  readonly implicatesRangeLabel: Text;
  readonly correction: Text;
  /** Integer 0-100 for `ConfidenceBar`. */
  readonly confidencePercent: number;
  readonly signalLabels: readonly Text[];
};

export type DenialDetailView = {
  readonly claimId: string;
  readonly whatThePayerSaid: Text;
  readonly whatThatDoesNotProve: Text;
  readonly hypotheses: readonly EnrollmentHypothesisCard[];
  readonly insufficientEvidence: boolean;
  readonly insufficientEvidenceReason: Text | null;
  readonly evidence: readonly EnrollmentEvidenceCard[];
  readonly discriminating: readonly DiscriminatingQuestionModel[];
  readonly deadlines: TableModel;
  readonly amountAtRisk: Text;
  readonly grainLabel: Text;
};

export type InvestigationView = {
  readonly investigationId: string;
  readonly title: Text;
  readonly openedOn: DayModel;
  readonly claimIds: readonly string[];
  readonly claims: TableModel;
  /** SUSPECTED common cause vs CONFIRMED shared defect. A stored operator act, not a threshold. */
  readonly defectLabel: Text;
  readonly isConfirmed: boolean;
  readonly confirmationRequirement: Text;
  readonly hypotheses: readonly EnrollmentHypothesisCard[];
  readonly evidence: readonly EnrollmentEvidenceCard[];
  readonly discriminating: readonly DiscriminatingQuestionModel[];
  readonly resolutionLabel: Text | null;
  readonly insufficientEvidence: boolean;
  readonly insufficientEvidenceReason: Text | null;
  readonly sharedTupleLabel: Text;
  readonly claimCountLabel: Text;
  readonly amountAtRisk: Text;
};

export type ContradictionView = {
  readonly contradictionId: string;
  readonly subjectLabel: Text;
  readonly questionLabel: Text;
  readonly sides: readonly EnrollmentEvidenceCard[];
  readonly resolvedLabel: Text | null;
  readonly neverAutoResolvedNotice: Text;
};

export type WorkQueueView = {
  readonly items: readonly WorkItemModel[];
  readonly dismissedItems: readonly WorkItemModel[];
  readonly snoozedItems: readonly WorkItemModel[];
  readonly budgetLabel: Text;
  readonly rows: readonly WorkQueueRowModel[];
  readonly moneyLabel: Text;
};

export type WorkQueueRowModel = {
  readonly workItemId: string;
  readonly title: Text;
  readonly why: Text;
  readonly channelLabel: Text;
  readonly costLabel: Text;
  readonly due: DayModel | null;
  readonly provesDone: Text;
  readonly amountLabel: Text;
  readonly countsDollars: boolean;
  readonly href: string;
  readonly dismissed: boolean;
  readonly snoozed: boolean;
};

const HEADER: PageHeader = {
  title: 'Enrollment & denials',
  subtitle: 'Where the money is stuck, and what would actually tell you why.',
  syntheticDataNotice: true,
};

export const GRAIN_HEADER: PageHeader = {
  title: 'Enrollment at full grain',
  subtitle: 'Provider, payer, product, tax ID, location — and the date range on each.',
  syntheticDataNotice: true,
};

export const INVESTIGATION_HEADER: PageHeader = {
  title: 'Investigations',
  subtitle: 'One investigation over many denials, with the rival explanations kept alive.',
  syntheticDataNotice: true,
};

export const QUEUE_HEADER: PageHeader = {
  title: 'Work queue',
  subtitle: 'What to do next, through which channel, before when, and what proves it is done.',
  syntheticDataNotice: true,
};

export const NEVER_AUTO_RESOLVED =
  'Two channels disagreeing is a contradiction, and a contradiction is never resolved for you. '
  + 'You decide which source you are keeping, and the reason goes on the record.';

/* ────────────────────────────── small shaping helpers ────────────────────────────── */

function toDay(d: E.DayText): DayModel {
  return { ...day(d.iso, d.display, d.fromToday), relative: d.relative };
}

function toDayOrNull(d: E.DayText | null): DayModel | null {
  return d === null ? null : toDay(d);
}

const NO_DAY_MODEL: DayModel = { ...NO_DAY, relative: 'unknown' };

function tile(
  label: Text,
  value: Text,
  caption: Text | null,
  tone: StatTileModel['tone'],
): StatTileModel {
  return { label, value, caption, tone, dependsOnAssumption: false, assumptionKey: null };
}

function evidenceCard(s: E.EvidenceSummary, today: EpochDay): EnrollmentEvidenceCard {
  return {
    evidenceId: s.evidenceId,
    channelLabel: s.channelLabel,
    questionLabel: s.questionLabel,
    summary: s.summary,
    observedOn: toDay(E.dayText(s.observedOn, today)),
    issuedOn: s.issuedOnDay === null ? null : toDay(E.dayText(s.issuedOnDay, today)),
    reliability: s.reliabilityLabel,
    confirming: s.confirmingLabel,
    superseded: s.superseded,
    contradicted: s.contradicted,
    costLabel: s.costLabel,
  };
}

function hypothesisCard(h: E.RankedHypothesis): EnrollmentHypothesisCard {
  return {
    hypothesisId: h.hypothesisId,
    title: h.title,
    plainLanguage: h.plainLanguage,
    confidenceLabel: h.confidenceLabel,
    rank: h.rank,
    supportingEvidenceIds: h.supportingEvidenceIds,
    discriminatingQuestion: h.discriminatingQuestion,
    dismissed: h.dismissed,
    pinned: h.pinned,
    mechanism: h.mechanism,
    implicatesLabel: h.implicates.label,
    implicatesRangeLabel: h.implicates.rangeLabel,
    correction: h.correction,
    confidencePercent: h.confidencePercent,
    signalLabels: h.supportingSignals.map((s) => s.label),
  };
}

function probeModel(p: E.DiscriminatingProbe): DiscriminatingQuestionModel {
  return {
    question: p.questionLabel,
    channelLabel: p.channelLabel,
    costLabel: p.costLabel,
    wouldSeparate: p.separates,
    confirmationNote: p.confirmationNote,
    expectationLines: p.expectationLines,
  };
}

/* ────────────────────────────── views ────────────────────────────── */

export function grainView(state: WorldState): GrainView {
  const today = state.meta.today;
  const rows = E.enrollmentGrainRows(state).map((r) => ({
    grainKey: r.grainKey,
    providerLabel: r.providerLabel,
    payerLabel: r.payerLabel,
    productLabel: r.productLabel,
    tinLabel: r.tinLabel,
    locationLabel: r.locationLabel,
    stateLabel: r.statusLabel,
    effectiveFrom: toDay(E.dayText(r.effectiveFrom, today)),
    termDateInclusive: toDayOrNull(E.nullableDayText(r.termDateInclusive, today)),
    knownFrom: toDay(E.dayText(r.knownFrom, today)),
    knownLagLabel: E.countText(r.knownLagDays),
    sourceEvidenceIds: r.sourceEvidenceIds,
  }));

  const distinctPayers = new Set(rows.map((r) => r.payerLabel)).size;
  const distinctTins = new Set(rows.map((r) => r.tinLabel)).size;
  return {
    rows,
    tiles: [
      tile('Enrollment rows', E.countText(rows.length), 'one per five-part key', 'neutral'),
      tile('Payers', E.countText(distinctPayers), 'across every product', 'neutral'),
      tile('Tax IDs', E.countText(distinctTins), 'a claim joins on its own, not your current one', 'info'),
      tile('Denials awaiting an answer', E.countText(E.triageAll(state).length), null, 'warn'),
    ],
    grainExplanation: E.GRAIN_EXPLANATION,
  };
}

export function triageView(state: WorldState): TriageView {
  const today = state.meta.today;
  const triages = E.triageAll(state);
  const rows: TriageRowModel[] = triages.map((t) => {
    const abstained = t.outcome.t === 'abstain';
    return {
      claimId: t.claimId,
      dos: toDay(E.dayText(t.dosDay, today)),
      payerLabel: t.payerId,
      carcLabels: t.carcs,
      amountAtRisk: E.moneyText(t.amountAtRiskCents),
      topHypothesisLabel: t.outcome.t === 'ranked'
        ? t.outcome.top.title
        : 'Insufficient evidence',
      confidenceLabel: t.outcome.t === 'ranked' ? t.outcome.top.confidenceLabel : '',
      abstained,
      investigationId: t.investigationId,
      appealDeadline: toDayOrNull(E.nullableDayText(t.appealDeadline, today)),
      timelyFilingDeadline: toDay(E.dayText(t.timelyFilingDeadline, today)),
    };
  });

  const abstainCount = E.abstentionCount(state);

  return {
    rows,
    tiles: [
      tile('Denials in triage', E.countText(rows.length), null, 'warn'),
      tile('Billed and unpaid', E.moneyText(E.totalAtRiskCents(state)), 'counted once per claim', 'late'),
      tile(
        'Abstentions',
        E.countText(abstainCount),
        'the evidence does not separate the explanations',
        'info',
      ),
      tile('Action budget', E.budgetLabel(state), null, 'neutral'),
    ],
    linkage: E.linkageCandidates(state).map((c) => ({
      candidateId: c.candidateId,
      label: c.label,
      claimIds: c.claimIds,
      claimCountLabel: E.countText(c.claimIds.length),
      amountAtRisk: E.moneyText(c.amountAtRiskCents),
    })),
  };
}

export function denialDetailView(state: WorldState, claimId: string): DenialDetailView | null {
  const t = E.triageClaim(state, claimId);
  if (t === null) return null;
  const today = state.meta.today;
  const evidence = E.evidenceSummaries(state, E.evidenceByIds(state, t.evidenceIds));

  const deadlines: TableModel = {
    columns: [
      { key: 'what', label: 'Deadline', align: 'left', numericLike: false },
      { key: 'when', label: 'Date', align: 'left', numericLike: true },
      { key: 'basis', label: 'Basis', align: 'left', numericLike: false },
    ],
    rows: [
      {
        id: 'timely',
        cells: {
          what: 'Timely filing',
          when: E.dayText(t.timelyFilingDeadline, today).display,
          basis: 'date of service plus the payer filing window',
        },
        tone: toneBadge(E.dayText(t.timelyFilingDeadline, today).fromToday),
        href: null,
      },
      ...(t.appealDeadline === null ? [] : [{
        id: 'appeal',
        cells: {
          what: 'Appeal',
          when: E.dayText(t.appealDeadline, today).display,
          basis: 'remittance date plus the payer appeal window',
        },
        tone: toneBadge(E.dayText(t.appealDeadline, today).fromToday),
        href: null,
      }]),
    ],
    emptyMessage: 'No deadline applies to this claim yet.',
  };

  return {
    claimId: t.claimId,
    whatThePayerSaid: t.whatThePayerSaid,
    whatThatDoesNotProve: t.whatThatDoesNotProve,
    hypotheses: t.hypotheses.map(hypothesisCard),
    insufficientEvidence: t.outcome.t === 'abstain',
    insufficientEvidenceReason: t.outcome.t === 'abstain' ? t.outcome.reason : null,
    evidence: evidence.map((e) => evidenceCard(e, today)),
    discriminating: t.probes.map(probeModel),
    deadlines,
    amountAtRisk: E.moneyText(t.amountAtRiskCents),
    grainLabel: t.hypotheses[0]?.implicates.label ?? '',
  };
}

function toneBadge(fromToday: number): 'neutral' | 'ok' | 'warn' | 'late' | 'info' {
  const t = toneFor(fromToday);
  return t === 'none' ? 'neutral' : t;
}

export function investigationView(
  state: WorldState,
  investigationId: string,
): InvestigationView | null {
  const rep = E.investigationReport(state, investigationId);
  if (rep === null) return null;
  const today = state.meta.today;

  const claimRows = rep.claimIds.map((id) => {
    const t = E.triageClaim(state, id);
    return {
      id,
      cells: {
        claim: id,
        dos: t === null ? '' : E.dayText(t.dosDay, today).display,
        carcs: t === null ? '' : t.carcs.join(', '),
        risk: t === null ? '' : E.moneyText(t.amountAtRiskCents),
      },
      tone: 'neutral' as const,
      href: null,
    };
  });

  return {
    investigationId: rep.investigationId,
    title: rep.title,
    openedOn: toDay(E.dayText(rep.openedOn, today)),
    claimIds: rep.claimIds,
    claims: {
      columns: [
        { key: 'claim', label: 'Claim', align: 'left', numericLike: false },
        { key: 'dos', label: 'Date of service', align: 'left', numericLike: true },
        { key: 'carcs', label: 'Codes', align: 'left', numericLike: false },
        { key: 'risk', label: 'Billed and unpaid', align: 'right', numericLike: true },
      ],
      rows: claimRows,
      emptyMessage: 'No claims are attached to this investigation.',
    },
    defectLabel: rep.defectLabel,
    isConfirmed: rep.isConfirmed,
    confirmationRequirement: rep.confirmationRequirement,
    hypotheses: rep.hypotheses.map(hypothesisCard),
    evidence: E.evidenceSummaries(state, E.evidenceByIds(state, rep.evidenceIds))
      .map((e) => evidenceCard(e, today)),
    discriminating: rep.probes.map(probeModel),
    resolutionLabel: rep.resolutionLabel,
    insufficientEvidence: rep.outcome.t === 'abstain',
    insufficientEvidenceReason: rep.outcome.t === 'abstain' ? rep.outcome.reason : null,
    sharedTupleLabel: rep.sharedTupleLabel,
    claimCountLabel: E.countText(rep.claimCount),
    amountAtRisk: E.moneyText(rep.amountAtRiskCents),
  };
}

export function investigationsView(state: WorldState): readonly InvestigationView[] {
  const out: InvestigationView[] = [];
  for (const rep of E.openInvestigations(state)) {
    const v = investigationView(state, rep.investigationId);
    if (v !== null) out.push(v);
  }
  return out;
}

export function contradictionsView(state: WorldState): readonly ContradictionView[] {
  const today = state.meta.today;
  return E.contradictionSummaries(state).map((c) => ({
    contradictionId: c.contradictionId,
    subjectLabel: c.subjectLabel,
    questionLabel: c.questionLabel,
    sides: c.sides.map((e) => evidenceCard(e, today)),
    resolvedLabel: c.resolvedLabel,
    neverAutoResolvedNotice: NEVER_AUTO_RESOLVED,
  }));
}

export function workQueueView(state: WorldState): WorkQueueView {
  const today = state.meta.today;
  const all = E.workQueue(state);

  const toModel = (w: E.WorkItem): WorkItemModel => ({
    workItemId: w.workItemId,
    title: w.title,
    why: w.why,
    due: w.dueDay === null ? NO_DAY_MODEL : toDay(E.dayText(w.dueDay, today)),
    dismissed: w.dismissed,
    snoozed: w.snoozed,
    href: w.href,
  });

  const rows: WorkQueueRowModel[] = all
    .filter((w) => !w.dismissed && !w.snoozed)
    .map((w) => ({
      workItemId: w.workItemId,
      title: w.title,
      why: w.why,
      channelLabel: w.channelLabel,
      costLabel: w.costLabel,
      due: w.dueDay === null ? null : toDay(E.dayText(w.dueDay, today)),
      provesDone: w.provesDone,
      amountLabel: w.amountLabel,
      countsDollars: w.amountCents !== null,
      href: w.href,
      dismissed: w.dismissed,
      snoozed: w.snoozed,
    }));

  return {
    items: all.filter((w) => !w.dismissed && !w.snoozed).map(toModel),
    dismissedItems: all.filter((w) => w.dismissed).map(toModel),
    snoozedItems: all.filter((w) => w.snoozed).map(toModel),
    budgetLabel: E.budgetLabel(state),
    rows,
    moneyLabel: E.moneyText(E.workQueueMoneyCents(state)),
  };
}

export function evidenceInbox(state: WorldState): readonly EnrollmentEvidenceCard[] {
  const today = state.meta.today;
  return E.evidenceInboxItems(state).map((e) => evidenceCard(e, today));
}

export function claimsTable(state: WorldState): TableModel {
  const today = state.meta.today;
  const rows = E.triageAll(state);
  if (rows.length === 0) return EMPTY_TABLE;
  return {
    columns: [
      { key: 'claim', label: 'Claim', align: 'left', numericLike: false },
      { key: 'dos', label: 'Date of service', align: 'left', numericLike: true },
      { key: 'payer', label: 'Payer', align: 'left', numericLike: false },
      { key: 'carcs', label: 'Codes', align: 'left', numericLike: false },
      { key: 'risk', label: 'Billed and unpaid', align: 'right', numericLike: true },
      { key: 'top', label: 'Leading explanation', align: 'left', numericLike: false },
    ],
    rows: rows.map((t) => ({
      id: t.claimId,
      cells: {
        claim: t.claimId,
        dos: E.dayText(t.dosDay, today).display,
        payer: t.payerId,
        carcs: t.carcs.join(', '),
        risk: E.moneyText(t.amountAtRiskCents),
        top: t.outcome.t === 'ranked'
          ? `${t.outcome.top.title} (${t.outcome.top.confidenceLabel})`
          : 'Insufficient evidence',
      },
      tone: t.outcome.t === 'ranked' ? 'neutral' : 'info',
      href: null,
    })),
    emptyMessage: 'Nothing has been denied yet.',
  };
}

export function nextEvidenceArrival(state: WorldState): DayModel {
  const d = E.nextEvidenceArrivalDay(state);
  if (d === null) return NO_DAY_MODEL;
  return toDay(E.dayText(d, state.meta.today));
}

export function enrollmentScreen(state: WorldState): ScreenModel<TriageView> {
  const body = triageView(state);
  if (body.rows.length === 0) {
    return {
      header: HEADER,
      body,
      empty: {
        title: 'Nothing denied yet',
        body: SYNTHETIC_DATA_NOTICE,
        actionLabel: 'Advance the clock',
        actionHref: null,
      },
      error: null,
    };
  }
  return { header: HEADER, body, empty: null, error: null };
}

export function grainScreen(state: WorldState): ScreenModel<GrainView> {
  const body = grainView(state);
  if (body.rows.length === 0) {
    return {
      header: GRAIN_HEADER,
      body,
      empty: {
        title: 'No enrollment on file yet',
        body: 'Nothing in Panelist is not the same as nothing at your practice. Enrollment '
          + 'rows appear as payers tell you about them.',
        actionLabel: null,
        actionHref: null,
      },
      error: null,
    };
  }
  return { header: GRAIN_HEADER, body, empty: null, error: null };
}

export function investigationsScreen(
  state: WorldState,
): ScreenModel<readonly InvestigationView[]> {
  const body = investigationsView(state);
  if (body.length === 0) {
    return {
      header: INVESTIGATION_HEADER,
      body,
      empty: {
        title: 'No investigation open',
        body: 'An investigation is how one explanation covers many denials instead of twelve '
          + 'separate letters. Opening one contacts nobody and changes nothing at the payer.',
        actionLabel: null,
        actionHref: null,
      },
      error: null,
    };
  }
  return { header: INVESTIGATION_HEADER, body, empty: null, error: null };
}

export function workQueueScreen(state: WorldState): ScreenModel<WorkQueueView> {
  const body = workQueueView(state);
  if (body.rows.length === 0) {
    return {
      header: QUEUE_HEADER,
      body,
      empty: {
        title: 'Nothing is waiting on you',
        body: 'Move the clock and the queue fills as applications age, evidence arrives late '
          + 'and remittances land.',
        actionLabel: null,
        actionHref: null,
      },
      error: null,
    };
  }
  return { header: QUEUE_HEADER, body, empty: null, error: null };
}
