/**
 * Mechanical world surfaces — the clock, the day the operator stands on, the action budget.
 * VIEW STUB with FINAL SIGNATURES. NO ARITHMETIC IN THIS FILE.
 */
import type { WorldState } from '../core/world';
import type { Day, PageHeader, ScreenModel, StatTileModel, Text } from './primitives';
import { NO_DAY } from './primitives';

export type ClockView = {
  readonly today: Day;
  readonly startDay: Day;
  readonly daysAdvancedLabel: Text;
  readonly canAdvance: boolean;
  readonly maxAdvanceLabel: Text;
  readonly presets: readonly { readonly days: number; readonly label: Text }[];
};

export type BudgetView = {
  readonly usedTodayLabel: Text;
  readonly perDayLabel: Text;
  readonly usedTotalLabel: Text;
  readonly exhausted: boolean;
  readonly noRefundNotice: Text;
};

export type ImportMappingRowModel = {
  readonly mappingId: string;
  readonly label: Text;
  readonly candidates: readonly { readonly value: string; readonly label: Text }[];
  readonly chosenLabel: Text | null;
  readonly rejected: boolean;
  readonly blocking: boolean;
};

export type ColdStartView = {
  readonly mappings: readonly ImportMappingRowModel[];
  readonly firstTaskLabel: Text | null;
  readonly explanation: Text;
};

const HEADER: PageHeader = {
  title: 'The world',
  subtitle: 'Time passes; information arrives late.',
  syntheticDataNotice: true,
};

export function clockView(state: WorldState): ClockView {
  void state;
  return {
    today: NO_DAY,
    startDay: NO_DAY,
    daysAdvancedLabel: 'unknown',
    canAdvance: true,
    maxAdvanceLabel: '730 days',
    presets: [
      { days: 1, label: '1 day' },
      { days: 7, label: '1 week' },
      { days: 30, label: '30 days' },
      { days: 90, label: '90 days' },
    ],
  };
}

export function budgetView(state: WorldState): BudgetView {
  void state;
  return {
    usedTodayLabel: 'unknown',
    perDayLabel: 'unknown',
    usedTotalLabel: 'unknown',
    exhausted: false,
    noRefundNotice:
      'A call or portal check costs an action whether or not it comes back with anything.',
  };
}

export function coldStartView(state: WorldState): ColdStartView {
  void state;
  return {
    mappings: [],
    firstTaskLabel: null,
    explanation:
      'No data in Panelist is not the same as no data at your practice. Resolve the ambiguous '
      + 'row and you have a real first task.',
  };
}

export function worldTiles(state: WorldState): readonly StatTileModel[] {
  void state;
  return [];
}

export function simworldScreen(state: WorldState): ScreenModel<ClockView> {
  return { header: HEADER, body: clockView(state), empty: null, error: null };
}
