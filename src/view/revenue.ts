/**
 * A3 — claims ledger, AR vs BH benchmarks, fee schedule, projection, retro/hold exposure.
 * NO ARITHMETIC IN THIS FILE.
 *
 * Every money value below is an ALREADY-FORMATTED string produced by `engine/format.ts`.
 * A genuinely unknown value renders as `"unknown"`, never as `"$0.00"`.
 *
 * The frozen signatures are unchanged. Everything added is additive.
 */
import type { EpochDay } from '../core/brand';
import type { ObservedClaim, WorldState } from '../core/world';
import { grainKey } from '../core/grain';
import { diffDays } from '../engine/dates';
import {
  dateDisplay, dayCount, integer, iso, money, moneyOrUnknown, relativeDays,
} from '../engine/format';
import {
  appealDeadlineDay, arBuckets, benchmarkComparisons, claimLineMoney, claimMoney,
  cptLabel, endingArCents, exposures, feeBasisLabel, feeScheduleRows, grainProjections,
  minutesLabel, orderedClaims, ownContractRate90837, practiceDaysInAr, projectionPoints,
  totalBilledCents, timelyFilingDeadlineDay, timelyFilingDays, totalDeadlineExposureCents,
  totalAmountAtRiskCents,
} from '../engine/revenue';
import { payerLabel } from '../data/rulebook/payers';
import {
  GROUP_NOT_TIME_BASED_NOTE, LONG_SESSION_NOTE, modifierLabel, NO_BILLING_INSTRUCTIONS_NOTICE,
  placeOfServiceLabel, RETRO_EXPOSURE_NOTICE,
} from '../data/rulebook/revenue';
import { initial, world } from '../engine/step';
import { DEFAULT_SCENARIO_ID, scenario } from '../fixtures/worlds/index';
import type {
  Day, PageHeader, ScreenModel, StatTileModel, TableModel, Text,
} from './primitives';
import { day, EMPTY_TABLE, SYNTHETIC_DATA_NOTICE } from './primitives';

export type ClaimLineRowModel = {
  readonly claimLineId: string;
  readonly cptLabel: Text;
  readonly cptDescription: Text;
  readonly unitsLabel: Text;
  readonly minutesLabel: Text;
  readonly modifiersLabel: Text;
  readonly chargeLabel: Text;
  readonly allowedLabel: Text;
  readonly planPaidLabel: Text;
  readonly patientRespLabel: Text;
  readonly deductibleLabel: Text;
  readonly copayLabel: Text;
  readonly coinsuranceLabel: Text;
  readonly carcLabels: readonly Text[];
};

/**
 * A `Day` plus the relative phrase, because `components/ui/DayChip` takes `fromToday` as an
 * already-formatted STRING and `view/` cannot format one.
 */
export type DayChipModel = {
  readonly iso: string;
  readonly display: Text;
  readonly fromToday: Text;
  readonly tone: 'ok' | 'warn' | 'late' | 'neutral';
};

export type ClaimRowModel = {
  readonly claimId: string;
  readonly dos: Day;
  readonly payerLabel: Text;
  readonly providerLabel: Text;
  readonly tinLabel: Text;
  readonly locationLabel: Text;
  readonly lifecycleLabel: Text;
  readonly chargeLabel: Text;
  readonly paidLabel: Text;
  readonly balanceLabel: Text;
  readonly ageLabel: Text;
  readonly timelyFilingDeadline: Day;
  readonly appealDeadline: Day | null;
  readonly filingChip: DayChipModel;
  readonly lines: readonly ClaimLineRowModel[];
};

export type LedgerView = {
  readonly rows: readonly ClaimRowModel[];
  readonly tiles: readonly StatTileModel[];
  readonly table: TableModel;
};

export type BenchmarkRowModel = {
  readonly metricLabel: Text;
  readonly yoursLabel: Text;
  readonly benchmarkLabel: Text;
  readonly benchmarkSource: string;
  readonly benchmarkLastVerified: string;
  readonly worseThanBenchmark: boolean;
};

export type BenchmarkView = {
  readonly rows: readonly BenchmarkRowModel[];
  readonly caveat: Text;
};

export type FeeScheduleRowModel = {
  readonly payerLabel: Text;
  readonly productLabel: Text;
  /**
   * The BARE code, e.g. `"90837"` — not a code plus a description.
   *
   * Invariant I22: the Independence Analyzer finds its own-contract rate by matching this field
   * against `'90837'` exactly and comparing `allowedLabel` with its break-even input. A
   * decorated label here turns that check into a silent no-op, which is precisely the seam the
   * invariant exists to catch. The prose lives in `cptDescription`.
   */
  readonly cptLabel: Text;
  readonly cptDescription: Text;
  readonly allowedLabel: Text;
  readonly basisLabel: Text;
  readonly isOverride: boolean;
  readonly provenanceLabel: Text;
  readonly source: string;
};

export type FeeScheduleView = {
  readonly rows: readonly FeeScheduleRowModel[];
  /** Overrides affect PROJECTIONS ONLY, never adjudicated history (CONTRACT §5.20). */
  readonly overrideNotice: Text;
};

export type ProjectionPointModel = {
  readonly onDay: Day;
  readonly cumulativeCollectedLabel: Text;
  readonly dependsOnAssumption: boolean;
};

export type ProjectionView = {
  readonly points: readonly ProjectionPointModel[];
  readonly headline: Text;
  readonly assumptionKeys: readonly string[];
};

export type ExposureRowModel = {
  readonly kind: 'retro_window' | 'timely_filing' | 'hold' | 'appeal_window';
  readonly label: Text;
  readonly amountAtRiskLabel: Text;
  readonly deadline: Day;
  readonly deadlineChip: DayChipModel;
  readonly whatHappensIfMissed: Text;
};

export type ExposureView = {
  readonly rows: readonly ExposureRowModel[];
  readonly totalDeadlineExposureLabel: Text;
  /** THE shared definition (`engine/revenue.amountAtRiskCents`). Same number the denial
   * triage and the roster exposure panel show. */
  readonly totalAmountAtRiskLabel: Text;
};

/* ────────────────────────────── additive models ────────────────────────────── */

/**
 * The own-contract rate, exposed so the Independence Analyzer consumes THIS number rather than
 * re-deriving one. Invariant I22: the break-even own rate and the ledger's contracted allowed
 * for 90837 at the same grain are the same value.
 */
export type OwnContractRateView = {
  readonly assumptionKey: string;
  readonly cents: number | null;
  readonly displayValue: Text;
  readonly isUserSet: boolean;
  readonly basisLabel: Text;
  readonly grainLabel: Text;
};

export type ArBucketRowModel = {
  readonly key: string;
  readonly label: Text;
  readonly claimCountLabel: Text;
  readonly balanceLabel: Text;
};

export type ArAgingView = {
  readonly buckets: readonly ArBucketRowModel[];
  readonly endingArLabel: Text;
  readonly daysInArLabel: Text;
  readonly benchmarks: BenchmarkView;
};

const HEADER: PageHeader = {
  title: 'Revenue',
  subtitle: 'Claims, what came back, and what is about to expire.',
  syntheticDataNotice: true,
};

/**
 * `fromToday` is the offset CONTRACT §5.15 tones read. The subtraction happens in
 * `engine/dates.ts`; this file only passes the integer through.
 */
function dayModel(state: WorldState, d: EpochDay): Day {
  return day(iso(d), dateDisplay(d), diffDays(state.meta.today, d));
}

function chipModel(state: WorldState, d: EpochDay): DayChipModel {
  const m = dayModel(state, d);
  return {
    iso: m.iso,
    display: m.display,
    fromToday: relativeDays(m.fromToday),
    tone: m.tone === 'none' ? 'neutral' : m.tone,
  };
}

function lifecycleLabel(claim: ObservedClaim): string {
  switch (claim.lifecycle) {
    case 'draft': return 'Not filed';
    case 'held': return 'On hold';
    case 'submitted': return 'Filed';
    case 'accepted': return 'Accepted by the clearinghouse';
    case 'rejected_clearinghouse': return 'Rejected before it reached the plan';
    case 'adjudicated': return 'Determination received';
    case 'appealed': return 'Under appeal';
    case 'voided': return 'Voided';
    case 'unknown': return 'unknown';
    default: return 'unknown';
  }
}

export function claimRow(state: WorldState, claim: ObservedClaim): ClaimRowModel {
  const m = claimMoney(state, claim);
  const appealBy = appealDeadlineDay(state, claim);
  const lines = claimLineMoney(state, claim).map((l): ClaimLineRowModel => ({
    claimLineId: l.claimLineId,
    cptLabel: l.cpt,
    cptDescription: cptLabel(l.cpt),
    unitsLabel: integer(l.units),
    minutesLabel: minutesLabel(l.minutes),
    modifiersLabel: modifierLabelsFor(claim, l.claimLineId),
    chargeLabel: money(l.chargeCents),
    allowedLabel: moneyOrUnknown(l.allowedCents),
    planPaidLabel: moneyOrUnknown(l.planPaidCents),
    patientRespLabel: moneyOrUnknown(l.patientRespCents),
    deductibleLabel: moneyOrUnknown(l.deductibleCents),
    copayLabel: moneyOrUnknown(l.copayCents),
    coinsuranceLabel: moneyOrUnknown(l.coinsuranceCents),
    carcLabels: l.carcs.slice(),
  }));
  return {
    claimId: claim.id,
    dos: dayModel(state, claim.dosDay),
    payerLabel: payerLabel(claim.payerId),
    providerLabel: providerLabel(state, claim.renderingProviderId),
    tinLabel: claim.billingTin,
    locationLabel: `${claim.serviceLocationId} · ${placeOfServiceLabel(posOf(claim))}`,
    lifecycleLabel: lifecycleLabel(claim),
    chargeLabel: money(m.chargeCents),
    paidLabel: moneyOrUnknown(m.planPaidCents),
    balanceLabel: moneyOrUnknown(m.balanceCents),
    ageLabel: dayCount(m.ageDays),
    timelyFilingDeadline: dayModel(state, timelyFilingDeadlineDay(state, claim)),
    filingChip: chipModel(state, timelyFilingDeadlineDay(state, claim)),
    appealDeadline: appealBy === null ? null : dayModel(state, appealBy),
    lines,
  };
}

function posOf(claim: ObservedClaim): string {
  const first = claim.lines[0];
  return first === undefined ? '99' : first.placeOfService;
}

function modifierLabelsFor(claim: ObservedClaim, claimLineId: string): string {
  for (const l of claim.lines) {
    if (l.id !== claimLineId) continue;
    if (l.modifiers.length === 0) return 'none';
    return l.modifiers.map(modifierLabel).join(', ');
  }
  return 'none';
}

function providerLabel(state: WorldState, providerId: string): string {
  const p = state.observed.providers[providerId];
  if (p === undefined) return providerId;
  return p.legalName.length === 0 ? providerId : p.legalName;
}

export function ledgerView(state: WorldState): LedgerView {
  const claims = orderedClaims(state);
  const rows = claims.map((c) => claimRow(state, c));
  const tiles: readonly StatTileModel[] = [
    {
      label: 'Claims',
      value: integer(rows.length),
      caption: 'in this sandbox',
      tone: 'neutral',
      dependsOnAssumption: false,
      assumptionKey: null,
    },
    {
      label: 'Billed',
      value: money(totalBilledCents(state)),
      caption: 'total charges',
      tone: 'neutral',
      dependsOnAssumption: false,
      assumptionKey: null,
    },
    {
      label: 'Outstanding',
      value: moneyOrUnknown(endingArCents(state)),
      caption: 'still with the plan or the patient',
      tone: 'warn',
      dependsOnAssumption: true,
      assumptionKey: 'plan.coinsuranceBp',
    },
    {
      label: 'Against a deadline',
      value: moneyOrUnknown(totalDeadlineExposureCents(state)),
      caption: 'open balance with a filing or appeal clock running',
      tone: 'late',
      dependsOnAssumption: false,
      assumptionKey: null,
    },
  ];

  const table: TableModel = {
    columns: [
      { key: 'dos', label: 'Date of service', align: 'left', numericLike: false },
      { key: 'payer', label: 'Plan', align: 'left', numericLike: false },
      { key: 'provider', label: 'Rendering', align: 'left', numericLike: false },
      { key: 'lifecycle', label: 'Status', align: 'left', numericLike: false },
      { key: 'charge', label: 'Billed', align: 'right', numericLike: true },
      { key: 'paid', label: 'Plan paid', align: 'right', numericLike: true },
      { key: 'balance', label: 'Balance', align: 'right', numericLike: true },
      { key: 'filingBy', label: 'File by', align: 'left', numericLike: false },
    ],
    rows: rows.map((r) => ({
      id: r.claimId,
      cells: {
        dos: r.dos.display,
        payer: r.payerLabel,
        provider: r.providerLabel,
        lifecycle: r.lifecycleLabel,
        charge: r.chargeLabel,
        paid: r.paidLabel,
        balance: r.balanceLabel,
        filingBy: r.timelyFilingDeadline.display,
      },
      tone: r.timelyFilingDeadline.tone === 'late' ? 'late'
        : r.timelyFilingDeadline.tone === 'warn' ? 'warn' : 'neutral',
      href: null,
    })),
    emptyMessage: 'No claims yet.',
  };

  return { rows, tiles, table };
}

export function benchmarkView(state: WorldState): BenchmarkView {
  return {
    rows: benchmarkComparisons(state).map((b): BenchmarkRowModel => ({
      metricLabel: b.metricLabel,
      yoursLabel: b.yoursLabel,
      benchmarkLabel: b.benchmarkLabel,
      benchmarkSource: b.source,
      benchmarkLastVerified: b.lastVerified,
      worseThanBenchmark: b.worseThanBenchmark,
    })),
    caveat:
      'Behavioural-health benchmarks differ from general medical ones. Comparing a BH practice '
      + 'to an MGMA all-specialty figure will make a healthy practice look broken.',
  };
}

export function arAgingView(state: WorldState): ArAgingView {
  const dio = practiceDaysInAr(state);
  return {
    buckets: arBuckets(state).map((b): ArBucketRowModel => ({
      key: b.key,
      label: b.label,
      claimCountLabel: integer(b.claimIds.length),
      balanceLabel: money(b.balanceCents),
    })),
    endingArLabel: money(endingArCents(state)),
    daysInArLabel: dio === null ? 'unknown' : integer(dio),
    benchmarks: benchmarkView(state),
  };
}

export function feeScheduleView(state: WorldState): FeeScheduleView {
  return {
    rows: feeScheduleRows(state).map((r): FeeScheduleRowModel => ({
      payerLabel: payerLabel(r.payerId),
      productLabel: r.productId,
      cptLabel: r.cpt,
      cptDescription: cptLabel(r.cpt),
      allowedLabel: moneyOrUnknown(r.allowedCents),
      basisLabel: feeBasisLabel(r.basis),
      isOverride: r.isOverride,
      provenanceLabel: r.provenance,
      source: r.source,
    })),
    overrideNotice:
      'Fee-schedule overrides change projections only. They never rewrite what a payer '
      + 'already paid. Medicare rates here are statutory. Every other rate is a modelling '
      + 'assumption, because commercial contracted rates are not published by anyone.',
  };
}

/** The single number the Independence Analyzer must consume rather than re-derive. */
export function ownContractRateView(state: WorldState): OwnContractRateView {
  const r = ownContractRate90837(state);
  return {
    assumptionKey: r.key,
    cents: r.cents,
    displayValue: moneyOrUnknown(r.cents),
    isUserSet: r.isUserSet,
    basisLabel: feeBasisLabel(r.basis),
    grainLabel: r.grain === null ? 'unknown' : grainKey(r.grain),
  };
}

export function projectionView(state: WorldState, horizonDays: number): ProjectionView {
  const points = projectionPoints(state, horizonDays).map((p): ProjectionPointModel => ({
    onDay: dayModel(state, p.onDay),
    cumulativeCollectedLabel: money(p.cumulativeCents),
    dependsOnAssumption: p.dependsOnAssumption,
  }));
  const grains = grainProjections(state);
  const ready = grains.filter((g) => g.firstPayableDay !== null);
  const last = points.length === 0 ? null : (points[points.length - 1] ?? null);
  const headline = last === null || ready.length === 0
    ? 'Nothing is projected to collect yet: no plan has an effective date you can see.'
    : `${last.cumulativeCollectedLabel} projected over ${dayCount(horizonDays)}, across `
      + `${integer(ready.length)} of ${integer(grains.length)} enrollments.`;
  const assumptionKeys: string[] = [];
  for (const g of grains) {
    if (g.dependsOnAssumption) assumptionKeys.push(`rate.${g.grainKeyString}`);
  }
  return { points, headline, assumptionKeys };
}

export function exposureView(state: WorldState): ExposureView {
  return {
    rows: exposures(state).map((e): ExposureRowModel => ({
      kind: e.kind,
      label: e.label,
      amountAtRiskLabel: moneyOrUnknown(e.amountCents),
      deadline: dayModel(state, e.deadlineDay),
      deadlineChip: chipModel(state, e.deadlineDay),
      whatHappensIfMissed: e.consequence,
    })),
    totalDeadlineExposureLabel: moneyOrUnknown(totalDeadlineExposureCents(state)),
    totalAmountAtRiskLabel: money(totalAmountAtRiskCents(state)),
  };
}

/** The copy that keeps this screen decision support rather than billing instructions. */
export const EXPOSURE_NOTICES: readonly Text[] = [
  RETRO_EXPOSURE_NOTICE,
  NO_BILLING_INSTRUCTIONS_NOTICE,
];

export const LONG_SESSION_INSIGHT: Text = LONG_SESSION_NOTE.value;

export function claimDetailView(state: WorldState, claimId: string): ClaimRowModel | null {
  for (const c of orderedClaims(state)) {
    if (c.id === claimId) return claimRow(state, c);
  }
  return null;
}

export function filingWindowLabel(state: WorldState, payerId: string): Text {
  const w = timelyFilingDays(state, payerId as never);
  return w.isUserSet
    ? `${dayCount(w.days)} (you set this)`
    : `${dayCount(w.days)} (estimated default — your contract is what counts)`;
}

export function revenueScreen(state: WorldState): ScreenModel<LedgerView> {
  const body = ledgerView(state);
  if (body.rows.length === 0) {
    return {
      header: HEADER,
      body: null,
      empty: {
        title: 'No claims yet',
        body: SYNTHETIC_DATA_NOTICE,
        actionLabel: 'Create a claim',
        actionHref: null,
      },
      error: null,
    };
  }
  return { header: HEADER, body, empty: null, error: null };
}

/* ────────────────────────────── the whole screen, in one call ──────────────────────────────
 *
 * TODO(view): `useWorld()` still returns the Foundation placeholder `{spec, status, hydrated}`
 * rather than a `WorldState` (see the TODO(f2) markers in `app/(app)/WorldProvider.tsx`), so
 * the screen is fed the compiled-in scenario here. When the provider carries a real world,
 * `revenueBundle` takes the state instead of a scenario id and nothing else changes.
 */
export type RevenueBundle = {
  readonly scenarioId: string;
  readonly header: PageHeader;
  readonly ledger: LedgerView;
  readonly aging: ArAgingView;
  readonly feeSchedule: FeeScheduleView;
  readonly projection: ProjectionView;
  readonly exposure: ExposureView;
  readonly ownRate: OwnContractRateView;
  readonly notices: readonly Text[];
  readonly longSessionInsight: Text;
  readonly groupNotTimeBasedInsight: Text;
  readonly empty: boolean;
};

export const DEFAULT_REVENUE_SCENARIO_ID = DEFAULT_SCENARIO_ID;
export const REVENUE_PROJECTION_HORIZON_DAYS = 360;

export function revenueBundleFor(state: WorldState, scenarioId: string): RevenueBundle {
  const ledger = ledgerView(state);
  return {
    scenarioId,
    header: HEADER,
    ledger,
    aging: arAgingView(state),
    feeSchedule: feeScheduleView(state),
    projection: projectionView(state, REVENUE_PROJECTION_HORIZON_DAYS),
    exposure: exposureView(state),
    ownRate: ownContractRateView(state),
    notices: EXPOSURE_NOTICES,
    longSessionInsight: LONG_SESSION_INSIGHT,
    groupNotTimeBasedInsight: GROUP_NOT_TIME_BASED_NOTE.value,
    empty: ledger.rows.length === 0,
  };
}

export function revenueBundle(scenarioId: string): RevenueBundle {
  const s = scenario(scenarioId) ?? scenario(DEFAULT_SCENARIO_ID);
  if (s === null) {
    const blank = initial(1, scenarioId);
    return revenueBundleFor(blank, scenarioId);
  }
  return revenueBundleFor(world(s.seed, s.events, s.scenarioId), s.scenarioId);
}

export { EMPTY_TABLE };
