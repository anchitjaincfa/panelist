/**
 * The ONLY thing `/eval` imports.
 *
 * It reads the published results file and hands back typed rows. It computes nothing, imports
 * nothing from `engine/` or `sim/`, and therefore has no import path to the ground-truth
 * generator — which is what keeps Boundary 1 true for the eval route as well as for the rest
 * of the app.
 */
import latest from './results/latest.json';
import type { CaseJson, EvalResults, MetricJson } from './types';

/**
 * A JSON module's inferred type widens every literal to `string`, so a structural assignment
 * would fail on nothing useful and cost a deep structural check over several hundred rows on
 * every typecheck. The type is enforced where it matters instead: `buildResults()` in `run.ts`
 * returns `EvalResults`, and this file reads exactly what that function wrote.
 */
const RAW: unknown = latest;
export const RESULTS: EvalResults = RAW as EvalResults;

/** Schema 1 is a real run. Anything else means the results have not been generated yet. */
export function resultsAreReal(): boolean {
  return RESULTS.schema === 1 && RESULTS.corpus.worlds > 0;
}

export function metricById(id: string): MetricJson | null {
  return RESULTS.metrics.find((m) => m.id === id) ?? null;
}

export type CaseTabId = 'losses' | 'abstentions' | 'wins';

/** Losses first. Wins second. That order is the argument, not a layout preference. */
export const CASE_TABS: readonly { readonly id: CaseTabId; readonly label: string }[] = [
  { id: 'losses', label: 'Losses' },
  { id: 'wins', label: 'Wins' },
  { id: 'abstentions', label: 'Abstentions' },
];

export function casesFor(tab: CaseTabId): readonly CaseJson[] {
  if (tab === 'wins') return RESULTS.wins;
  if (tab === 'abstentions') return RESULTS.abstentions;
  return RESULTS.losses;
}

export function shownCountFor(tab: CaseTabId): number {
  if (tab === 'wins') return RESULTS.winsShown;
  if (tab === 'abstentions') return RESULTS.abstentionsShown;
  return RESULTS.lossesShown;
}

/** Tone names only — the component kit decides what a tone looks like. */
export function targetTone(status: string): 'ok' | 'late' | 'neutral' {
  if (status === 'met') return 'ok';
  if (status === 'missed') return 'late';
  return 'neutral';
}

export function verdictTone(verdict: string): 'ok' | 'warn' | 'late' | 'neutral' {
  if (verdict === 'correct') return 'ok';
  if (verdict === 'correct_label_only') return 'warn';
  if (verdict === 'wrong') return 'late';
  return 'neutral';
}
