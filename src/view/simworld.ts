/**
 * Mechanical world surfaces — the clock, the day the operator stands on, the action budget,
 * and what the cold-start import still needs a person to decide.
 *
 * NO ARITHMETIC IN THIS FILE. Every number and every string comes from `engine/simworld.ts`.
 */
import type { WorldState } from '../core/world';
import { NO_REFUND_NOTICE } from '../data/rulebook/actions';
import { MAX_ADVANCED_DAYS } from '../data/rulebook/public';
import {
  actionsLeftToday, budgetLabels, daysAdvancedLabel, importSummary, startFromToday,
  startIso, todayIso,
} from '../engine/simworld';
import { dateDisplay, integer } from '../engine/format';
import type { Day, PageHeader, ScreenModel, StatTileModel, Text } from './primitives';
import { day } from './primitives';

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
  readonly importedLabel: Text;
  readonly progressLabel: Text;
};

const HEADER: PageHeader = {
  title: 'The world',
  subtitle: 'Time passes; information arrives late.',
  syntheticDataNotice: true,
};

/** The presets the clock offers. Declared, never computed in a component. */
export const CLOCK_PRESETS: readonly { readonly days: number; readonly label: Text }[] = [
  { days: 1, label: '1 day' },
  { days: 7, label: '1 week' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
];

export function clockView(state: WorldState): ClockView {
  const today = state.meta.today;
  const start = state.meta.startDay;
  return {
    today: day(todayIso(state), dateDisplay(today), 0),
    startDay: day(startIso(state), dateDisplay(start), startFromToday(state)),
    daysAdvancedLabel: daysAdvancedLabel(state),
    canAdvance: state.meta.daysAdvanced < MAX_ADVANCED_DAYS,
    maxAdvanceLabel: `${integer(MAX_ADVANCED_DAYS)} days`,
    presets: CLOCK_PRESETS,
  };
}

export function budgetView(state: WorldState): BudgetView {
  const b = budgetLabels(state);
  return {
    usedTodayLabel: b.usedToday,
    perDayLabel: b.perDay,
    usedTotalLabel: b.usedTotal,
    exhausted: actionsLeftToday(state) === 0,
    noRefundNotice: NO_REFUND_NOTICE,
  };
}

/**
 * The imported rows a person still has to decide. A row is never decided by rule here: the
 * whole point of the cold start is that one row genuinely cannot be.
 */
export function coldStartView(state: WorldState): ColdStartView {
  const summary = importSummary(state);
  const rows: ImportMappingRowModel[] = [];
  const ordered = Object.values(state.workspace.importMappings)
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const r of ordered) {
    const provider = r.chosen === null ? null : state.observed.providers[r.chosen];
    rows.push({
      mappingId: r.id,
      label: r.label,
      candidates: r.candidates.map((value) => ({
        value,
        label: state.observed.providers[value]?.legalName ?? value,
      })),
      chosenLabel: r.chosen === null ? null : provider?.legalName ?? r.chosen,
      rejected: r.rejectedReason !== null,
      blocking: r.decidedOn === null,
    });
  }
  return {
    mappings: rows,
    firstTaskLabel: firstTask(state),
    explanation:
      'No data in Panelist is not the same as no data at your practice. Resolve the ambiguous '
      + 'row and you have a real first task.',
    importedLabel: `${summary.importedFixtureCountLabel} file(s) imported`,
    progressLabel: summary.progressLabel,
  };
}

/**
 * The first thing worth doing, stated as an observation rather than an instruction. A clinician
 * on a group roster with no individual application is the single most common way a group's
 * claims deny at a non-delegated plan — but this says what is MISSING, never what to bill.
 */
function firstTask(state: WorldState): Text | null {
  const onRoster = new Set<string>();
  for (const g of Object.values(state.observed.groups)) {
    for (const p of g.memberProviderIds) onRoster.add(p);
  }
  const withApplication = new Set<string>();
  for (const a of Object.values(state.observed.applications)) {
    withApplication.add(a.grain.providerId);
  }
  const names: string[] = [];
  for (const p of Object.values(state.observed.providers)) {
    if (!onRoster.has(p.id)) continue;
    if (withApplication.has(p.id)) continue;
    names.push(p.legalName);
  }
  if (names.length === 0) return null;
  names.sort();
  return `${names.join(', ')} appear(s) on a group roster with no individual application at any `
    + 'payer. A roster file is not a credentialing application, and a plan that does not '
    + 'delegate will say so only by denying the claims.';
}

export function worldTiles(state: WorldState): readonly StatTileModel[] {
  const clock = clockView(state);
  const budget = budgetLabels(state);
  const summary = importSummary(state);
  return [
    {
      label: 'Simulated date',
      value: clock.today.display,
      caption: clock.daysAdvancedLabel,
      tone: 'neutral',
      dependsOnAssumption: false,
      assumptionKey: null,
    },
    {
      label: 'Actions used today',
      value: `${budget.usedToday} of ${budget.perDay}`,
      caption: NO_REFUND_NOTICE,
      tone: 'neutral',
      dependsOnAssumption: false,
      assumptionKey: null,
    },
    {
      label: 'Imported rows still open',
      value: integer(summary.blockingCount),
      caption: summary.progressLabel,
      tone: summary.blockingCount === 0 ? 'ok' : 'warn',
      dependsOnAssumption: false,
      assumptionKey: null,
    },
  ];
}

export function simworldScreen(state: WorldState): ScreenModel<ClockView> {
  return { header: HEADER, body: clockView(state), empty: null, error: null };
}
