/**
 * The shape of `src/eval/results/latest.json`.
 *
 * DELIBERATELY PLAIN. Every field is a string, a number, a boolean, `null`, an array or an
 * object of those — no literal unions anywhere. A JSON module import widens `"ok"` to
 * `string`, so a union here would force a type assertion at the one place in the product where
 * an assertion is least defensible: the file that carries the published numbers.
 *
 * Every displayed string is produced by the eval run, not by the screen. `/eval` renders what
 * is in this file and computes nothing.
 */

export type MetricJson = {
  readonly id: string;
  readonly label: string;
  /** The definition, in the words printed next to the number. */
  readonly definition: string;
  readonly valueBp: number | null;
  readonly valueText: string;
  /** Integer 0..100 for ConfidenceBar. The screen never divides. */
  readonly valuePercent: number;
  readonly lowBp: number | null;
  readonly highBp: number | null;
  readonly intervalText: string;
  readonly numerator: number;
  readonly denominator: number;
  readonly denominatorUnit: string;
  readonly denominatorText: string;
  readonly clusters: number;
  readonly resamples: number;
};

export type BaselineJson = {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly top1: MetricJson;
  readonly harm: MetricJson;
};

export type TargetJson = {
  readonly id: string;
  readonly quantity: string;
  readonly band: string;
  readonly observed: string;
  /** "met" | "missed" | "reported" — a plain string so the JSON stays assignable. */
  readonly status: string;
  readonly note: string;
};

export type EvidenceLineJson = {
  readonly day: number;
  readonly dayText: string;
  readonly channel: string;
  readonly question: string;
  readonly summary: string;
};

export type HypothesisLineJson = {
  readonly rank: number;
  readonly family: string;
  readonly title: string;
  readonly confidenceText: string;
  readonly confidencePercent: number;
  readonly implicates: string;
  readonly range: string;
};

export type CaseJson = {
  readonly id: string;
  readonly seed: number;
  readonly permalink: string;
  readonly claimId: string;
  readonly collisionFamilyId: string;
  readonly familyLabel: string;
  readonly carcs: readonly string[];
  readonly truthCause: string;
  readonly truthLabel: string;
  readonly secondaryCause: string | null;
  readonly secondaryLabel: string | null;
  readonly unwinnable: boolean;
  readonly harmful: boolean;
  readonly verdict: string;
  readonly verdictLabel: string;
  readonly top1Family: string | null;
  readonly top1Title: string;
  readonly confidenceText: string;
  readonly confidencePercent: number;
  readonly abstainReason: string;
  readonly whatWentWrong: string;
  readonly evidence: readonly EvidenceLineJson[];
  readonly hypotheses: readonly HypothesisLineJson[];
};

/** One line per loss. Every loss in the corpus appears here, not only the ones with cards. */
export type LossIndexJson = {
  readonly seed: number;
  readonly claimId: string;
  readonly permalink: string;
  readonly truthLabel: string;
  readonly top1Title: string;
  readonly confidenceText: string;
  readonly verdictLabel: string;
  readonly harmful: boolean;
  readonly hasCard: boolean;
};

export type ByCauseJson = {
  readonly cause: string;
  readonly label: string;
  readonly nameable: boolean;
  readonly items: number;
  readonly worlds: number;
  readonly correct: number;
  readonly labelOnly: number;
  readonly abstained: number;
  readonly wrong: number;
  readonly harmful: number;
  readonly accuracyText: string;
};

export type CorpusJson = {
  readonly seedFirst: number;
  readonly seedLast: number;
  readonly worlds: number;
  readonly items: number;
  readonly scenarioId: string;
  readonly startDayText: string;
  readonly horizonDays: number;
  readonly noDenialWorlds: number;
  readonly conjunctiveWorlds: number;
  readonly unwinnableItems: number;
  /** Observation groups: worlds whose evidence hashes identically, ids excluded. */
  readonly twinGroups: number;
  readonly twinGroupsWithMultipleTruths: number;
  readonly bootstrapSeed: number;
  readonly bootstrapResamples: number;
};

export type HistoryJson = {
  readonly targetsSha: string;
  readonly targetsUrl: string;
  readonly targetsCommittedText: string;
  readonly firstEngineSha: string;
  readonly firstEngineUrl: string;
  readonly firstEngineCommittedText: string;
  readonly firstReasonerSha: string;
  readonly firstReasonerUrl: string;
  readonly firstReasonerCommittedText: string;
  readonly claim: string;
};

export type EvalResults = {
  readonly schema: number;
  readonly title: string;
  readonly corpus: CorpusJson;
  readonly scoringRules: readonly string[];
  readonly metrics: readonly MetricJson[];
  readonly baselines: readonly BaselineJson[];
  readonly targets: readonly TargetJson[];
  readonly targetsNote: string;
  readonly byCause: readonly ByCauseJson[];
  readonly losses: readonly CaseJson[];
  readonly lossIndex: readonly LossIndexJson[];
  readonly abstentions: readonly CaseJson[];
  readonly wins: readonly CaseJson[];
  readonly lossesShown: number;
  readonly abstentionsShown: number;
  readonly winsShown: number;
  readonly independenceParagraph: string;
  readonly whatThisDoesNotMeasure: readonly string[];
  readonly history: HistoryJson;
  readonly ciAssertions: readonly string[];
};
