/**
 * A8 — the `/eval` scoreboard read model. VIEW STUB with FINAL SIGNATURES.
 * NO ARITHMETIC IN THIS FILE. (`evalx` avoids clashing with the `eval/` directory.)
 *
 * LOSSES ARE THE DEFAULT TAB. Wins second.
 */
import type { PageHeader, ScreenModel, Text } from './primitives';

export type MetricModel = {
  readonly key: 'harm_rate' | 'confident_on_unmodeled' | 'top1_accuracy' | 'abstention_rate';
  readonly label: Text;
  readonly pointLabel: Text;
  readonly ciLowLabel: Text;
  readonly ciHighLabel: Text;
  readonly targetBandLabel: Text | null;
  readonly withinBand: boolean | null;
  readonly explanation: Text;
};

export type BaselineModel = {
  readonly key: 'B0' | 'B1';
  readonly label: Text;
  readonly description: Text;
  readonly accuracyLabel: Text;
};

export type CaseModel = {
  readonly seedLabel: Text;
  readonly claimId: string;
  readonly predictedLabel: Text;
  readonly truthLabel: Text;
  readonly confidenceLabel: Text;
  readonly abstained: boolean;
  readonly harmful: boolean;
  readonly citedEvidenceIds: readonly string[];
  readonly whyItWentWrong: Text;
};

export type EvalScoreboardView = {
  readonly nLabel: Text;
  readonly metrics: readonly MetricModel[];
  readonly baselines: readonly BaselineModel[];
  readonly losses: readonly CaseModel[];
  readonly wins: readonly CaseModel[];
  readonly defaultTab: 'losses';
  readonly scopeSentence: Text;
  /** Ships VERBATIM on `/eval`. */
  readonly honestyParagraph: Text;
  readonly targetsCommitLabel: Text;
  readonly generatedOnLabel: Text;
};

const HEADER: PageHeader = {
  title: 'Evaluation',
  subtitle: 'Pre-registered, sealed seeds, losses first.',
  syntheticDataNotice: false,
};

export const HONESTY_PARAGRAPH: Text =
  'How independent is this, really? One person specified both the simulator and the reasoning '
  + 'engine, so this is not a blind trial and we do not claim it is. What we can prove is '
  + 'narrower and mechanical. engine/ has no import path to the ground-truth generator — '
  + 'checked in CI against a deliberately planted violation that must fail the build. The '
  + 'engine produces identical output across worlds that produce identical observations, so '
  + 'its answers cannot depend on anything an operator could not see. The targets on this page '
  + 'were committed before the first line of engine/ was written. And roughly 5% of the '
  + 'simulator’s causes are outside the engine’s vocabulary entirely. Treat this as a '
  + 'well-instrumented self-assessment, not an external benchmark.';

export function evalScoreboardView(): EvalScoreboardView {
  return {
    nLabel: 'unknown',
    metrics: [],
    baselines: [],
    losses: [],
    wins: [],
    defaultTab: 'losses',
    scopeSentence: 'Denial-cause attribution only, on sealed simulated worlds.',
    honestyParagraph: HONESTY_PARAGRAPH,
    targetsCommitLabel: 'unknown',
    generatedOnLabel: 'unknown',
  };
}

export function evalScreen(): ScreenModel<EvalScoreboardView> {
  return { header: HEADER, body: evalScoreboardView(), empty: null, error: null };
}
