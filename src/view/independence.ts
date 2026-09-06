/**
 * A4 — the Independence Analyzer (headline surface).
 * VIEW STUB with FINAL SIGNATURES. NO ARITHMETIC IN THIS FILE.
 *
 * Output is a BREAK-EVEN SESSION VOLUME plus a SENSITIVITY STATEMENT plus an EXIT-COST PANEL.
 * Every named-platform figure is a user-editable input with a cited default: a factual
 * assertion becomes a modeling assumption the user owns.
 *
 * Provenance goes on INPUTS, not outputs. Output numbers carry at most one subtle marker
 * meaning "depends on an assumption you can edit".
 */
import type { WorldState } from '../core/world';
import type {
  CitationModel, PageHeader, ScreenModel, Sourced, StatTileModel, TableModel, Text,
} from './primitives';
import { EMPTY_TABLE, NOT_AFFILIATED_NOTICE } from './primitives';

export type AssumptionRowModel = {
  readonly key: string;
  readonly label: Text;
  /** Already formatted. `"unknown"` when the user has not supplied a knowable value. */
  readonly displayValue: Text;
  readonly editorKind: 'cents' | 'bp' | 'int' | 'days' | 'bool' | 'text' | 'date';
  readonly isUnknown: boolean;
  readonly isUserSet: boolean;
  readonly citation: CitationModel | null;
};

export type AssumptionsDrawerView = {
  readonly rows: readonly AssumptionRowModel[];
  readonly unknownNotice: Text;
};

export type BreakEvenView = {
  /** e.g. "39 sessions/month" — a ceil quantity, computed in engine. */
  readonly sessionsPerMonthLabel: Text;
  /** e.g. "9.0" — one decimal, 4.33 weeks/month, conversion stated never implied. */
  readonly sessionsPerWeekLabel: Text;
  readonly weeksPerMonthLabel: Text;
  /** The headline sentence, templated deterministically in engine. */
  readonly sensitivityStatement: Text;
  readonly ownRateLabel: Text;
  readonly platformRateLabel: Text;
  readonly ownFixedCostLabel: Text;
  readonly platformFeeLabel: Text;
  readonly isComputable: boolean;
  readonly whyNotComputable: Text | null;
  readonly dependsOnAssumptionKeys: readonly string[];
};

export type RampView = {
  /** Direct earns $0 until the projected effective date; the lag is explicit, never hidden. */
  readonly startLagLabel: Text;
  readonly horizonLabel: Text;
  readonly discountRateLabel: Text;
  readonly table: TableModel;
};

export type ExitCostRowModel = {
  readonly payerLabel: Text;
  readonly platformLabel: Text;
  readonly heldByPlatform: boolean;
  readonly activeClientsLabel: Text;
  readonly whatIsUnknown: Text;
};

export type ExitCostView = {
  readonly rows: readonly ExitCostRowModel[];
  readonly summary: Text;
  readonly unknownsNotice: Text;
};

export type PlatformCardModel = {
  readonly platformKey: string;
  readonly displayName: Text;
  readonly rate90837: Sourced<Text>;
  readonly monthlyFee: Sourced<Text>;
  readonly tier: 'A' | 'B' | 'C';
  readonly quote: Text | null;
  readonly quoteSource: string | null;
  readonly retrievedOn: string | null;
};

export type ScenarioRankRowModel = {
  readonly scenarioKey: string;
  readonly label: Text;
  readonly rank: number;
  readonly scoreLabel: Text;
  readonly perDimension: Readonly<Record<string, Text>>;
  readonly dependsOnAssumptionKeys: readonly string[];
};

export type ScenarioRankingView = {
  readonly rows: readonly ScenarioRankRowModel[];
  readonly weights: TableModel;
  readonly caution: Text;
};

export type MethodologyView = {
  readonly sections: readonly { readonly heading: Text; readonly body: Text }[];
  readonly citations: readonly CitationModel[];
  readonly correctionsAddress: Text;
  readonly notAffiliatedNotice: Text;
};

const HEADER: PageHeader = {
  title: 'Independence Analyzer',
  subtitle: 'Hold your own contract, or join a platform.',
  syntheticDataNotice: true,
};

export function breakEvenView(state: WorldState): BreakEvenView {
  void state;
  return {
    sessionsPerMonthLabel: 'unknown',
    sessionsPerWeekLabel: 'unknown',
    weeksPerMonthLabel: '4.33',
    sensitivityStatement: 'unknown',
    ownRateLabel: 'unknown',
    platformRateLabel: 'unknown',
    ownFixedCostLabel: 'unknown',
    platformFeeLabel: 'unknown',
    isComputable: false,
    whyNotComputable: 'Not enough inputs have been set.',
    dependsOnAssumptionKeys: [],
  };
}

export function rampView(state: WorldState): RampView {
  void state;
  return {
    startLagLabel: 'unknown',
    horizonLabel: 'unknown',
    discountRateLabel: 'unknown',
    table: EMPTY_TABLE,
  };
}

export function exitCostView(state: WorldState): ExitCostView {
  void state;
  return {
    rows: [],
    summary: 'unknown',
    unknownsNotice:
      'Whether a specific client keeps coverage after you leave a platform is not knowable '
      + 'from here. It depends on the plan, the contract and the client.',
  };
}

export function assumptionsDrawerView(state: WorldState): AssumptionsDrawerView {
  void state;
  return {
    rows: [],
    unknownNotice: 'An input you have not set stays unknown. It never silently becomes zero.',
  };
}

export function platformCards(state: WorldState): readonly PlatformCardModel[] {
  void state;
  return [];
}

export function scenarioRankingView(state: WorldState): ScenarioRankingView {
  void state;
  return {
    rows: [],
    weights: EMPTY_TABLE,
    caution:
      'Ranking is a secondary surface. Several inputs are genuinely unknowable, so treat the '
      + 'order as a way to see your own weights, not as a forecast.',
  };
}

export function methodologyView(state: WorldState): MethodologyView {
  void state;
  return {
    sections: [],
    citations: [],
    correctionsAddress: 'corrections@panelist.example',
    notAffiliatedNotice: NOT_AFFILIATED_NOTICE,
  };
}

export function independenceTiles(state: WorldState): readonly StatTileModel[] {
  void state;
  return [];
}

export function independenceScreen(state: WorldState): ScreenModel<BreakEvenView> {
  return { header: HEADER, body: breakEvenView(state), empty: null, error: null };
}
