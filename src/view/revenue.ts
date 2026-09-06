/**
 * A3 — claims ledger, AR vs BH benchmarks, fee schedule, projection, retro/hold exposure.
 * VIEW STUB with FINAL SIGNATURES. NO ARITHMETIC IN THIS FILE.
 *
 * Every money value below is an ALREADY-FORMATTED string produced by `engine/format.ts`.
 * A genuinely unknown value renders as `"unknown"`, never as `"$0.00"`.
 */
import type { WorldState } from '../core/world';
import type {
  Day, PageHeader, ScreenModel, StatTileModel, TableModel, Text,
} from './primitives';
import { EMPTY_TABLE, SYNTHETIC_DATA_NOTICE } from './primitives';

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
  readonly cptLabel: Text;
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
  readonly whatHappensIfMissed: Text;
};

export type ExposureView = {
  readonly rows: readonly ExposureRowModel[];
  readonly totalAtRiskLabel: Text;
};

const HEADER: PageHeader = {
  title: 'Revenue',
  subtitle: 'Claims, what came back, and what is about to expire.',
  syntheticDataNotice: true,
};

export function ledgerView(state: WorldState): LedgerView {
  void state;
  return { rows: [], tiles: [], table: EMPTY_TABLE };
}

export function benchmarkView(state: WorldState): BenchmarkView {
  void state;
  return {
    rows: [],
    caveat:
      'Behavioral-health benchmarks differ from general medical ones. Comparing a BH practice '
      + 'to an MGMA all-specialty figure will make a healthy practice look broken.',
  };
}

export function feeScheduleView(state: WorldState): FeeScheduleView {
  void state;
  return {
    rows: [],
    overrideNotice:
      'Fee-schedule overrides change projections only. They never rewrite what a payer '
      + 'already paid.',
  };
}

export function projectionView(state: WorldState, horizonDays: number): ProjectionView {
  void state;
  void horizonDays;
  return { points: [], headline: 'unknown', assumptionKeys: [] };
}

export function exposureView(state: WorldState): ExposureView {
  void state;
  return { rows: [], totalAtRiskLabel: 'unknown' };
}

export function claimDetailView(state: WorldState, claimId: string): ClaimRowModel | null {
  void state;
  void claimId;
  return null;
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
