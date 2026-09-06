/**
 * A1 — the credentialing REPORT: the plain-data contract between `engine/credentialing.ts`,
 * which computes and formats everything, and anything that renders it.
 *
 * This module declares TYPES ONLY and imports nothing. Every number here has already been
 * turned into a string by `engine/format.ts`; a genuinely unknown value is the string
 * `"unknown"` and never `"$0.00"` or `"0"`.
 *
 * It imports nothing, so `engine/`, `view/` and `app/` can all name the same shapes without
 * anyone importing across a boundary to do it.
 */

export type ReportTone = 'ok' | 'warn' | 'late' | 'none';

/** A date the way it is rendered. `known === false` means there is no such date yet. */
export type ReportDay = {
  readonly known: boolean;
  readonly iso: string;
  /** e.g. `"Mar 15, 2026"`, or `"unknown"`. */
  readonly display: string;
  /** e.g. `"in 42 days"`, `"today"`, `"12 days ago"`, or `"unknown"`. */
  readonly relative: string;
  /** today = 0, tomorrow = +1, yesterday = -1. Zero when unknown. */
  readonly fromToday: number;
  readonly tone: ReportTone;
  /** True when the date is a projection rather than something a payer has told us. */
  readonly projected: boolean;
};

export const UNKNOWN_REPORT_DAY: ReportDay = {
  known: false, iso: '', display: 'unknown', relative: 'unknown',
  fromToday: 0, tone: 'none', projected: false,
};

export type ReportStat = {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly detail: string | null;
  readonly tone: ReportTone;
  readonly hint: string | null;
  readonly engineValue: string;
};

/* ────────────────────────────── pipeline board ────────────────────────────── */

export type ReportPipelineState =
  | 'done' | 'current' | 'stalled' | 'blocked' | 'todo' | 'skipped';

export type PipelineStageReport = {
  readonly stageKey: string;
  readonly label: string;
  readonly hint: string;
  readonly count: number;
  readonly countLabel: string;
  readonly applicationIds: readonly string[];
  /** Median age IN THIS STATE across the files sitting in it, or `"unknown"`. */
  readonly medianAgeLabel: string;
  readonly state: ReportPipelineState;
};

export type ApplicationReport = {
  readonly applicationId: string;
  readonly providerId: string;
  readonly providerLabel: string;
  readonly payerId: string;
  readonly payerLabel: string;
  readonly payerIsReal: boolean;
  readonly productId: string;
  readonly grainLabel: string;
  readonly routeLabel: string;
  readonly stageKey: string;
  readonly stageLabel: string;
  readonly stageHint: string;
  readonly stageIsInferred: boolean;
  readonly stageState: ReportPipelineState;
  /** One `PipelineStep` per state, ready to hand to `ProgressPipeline`. */
  readonly steps: readonly {
    readonly id: string;
    readonly label: string;
    readonly state: ReportPipelineState;
    readonly meta: string;
    readonly hint: string;
  }[];
  readonly createdOn: ReportDay;
  readonly submittedOn: ReportDay;
  readonly ageLabel: string;
  readonly ageInStageLabel: string;
  readonly expectedByP50: ReportDay;
  readonly expectedByP90: ReportDay;
  /** The three facts, kept separate on purpose. */
  readonly credentialedOn: ReportDay;
  readonly contractExecutedOn: ReportDay;
  readonly effectiveOn: ReportDay;
  readonly rosterLoadedOn: ReportDay;
  readonly effectiveDateBasis: string;
  readonly rosterLagLabel: string;
  readonly claimsStillDenyUntil: ReportDay;
  readonly stalled: boolean;
  readonly severelyStalled: boolean;
  readonly stallReason: string | null;
  readonly blocked: boolean;
  readonly blockedReason: string | null;
  readonly openPayerRequests: readonly {
    readonly requestRef: string;
    readonly prompt: string;
    readonly receivedOn: ReportDay;
  }[];
  readonly missingDocumentLabels: readonly string[];
  readonly followUpCountLabel: string;
  readonly daysToFirstDollarLabel: string;
  readonly terminal: boolean;
};

/* ────────────────────────────── stalls ────────────────────────────── */

export type StallReport = {
  readonly applicationId: string;
  readonly payerLabel: string;
  readonly stageKey: string;
  readonly stageLabel: string;
  readonly ageInStageLabel: string;
  readonly stageP50Label: string;
  readonly stageP90Label: string;
  /** e.g. `"3.4x"` the median for this state, or `"unknown"`. */
  readonly multipleOfMedianLabel: string;
  readonly moneyWaitingLabel: string;
  readonly moneyWaitingEngineValue: string;
  readonly claimsWaitingLabel: string;
  readonly severity: 'severe' | 'late' | 'watch';
  readonly whatToDo: string;
  readonly nextFollowUpOn: ReportDay;
};

/* ────────────────────────────── readiness ────────────────────────────── */

export type BlockerReport = {
  readonly blockerKey: string;
  readonly label: string;
  /** The short clause used inside the one-sentence summary. */
  readonly shortLabel: string;
  readonly why: string;
  readonly whatToDo: string;
  readonly effortRank: number;
  readonly effortLabel: string;
  readonly blocking: boolean;
  readonly tone: ReportTone;
};

export type PayerReadinessReport = {
  readonly providerId: string;
  readonly providerLabel: string;
  readonly payerId: string;
  readonly payerLabel: string;
  readonly routeLabel: string;
  /** Cheapest unblock FIRST. */
  readonly blockers: readonly BlockerReport[];
  readonly satisfied: readonly BlockerReport[];
  readonly blockerCountLabel: string;
  /** e.g. `"Cascadia Behavioral: 3 blockers - ...; ...; ..."`. */
  readonly summary: string;
  readonly applicationId: string | null;
  readonly daysToFirstDollarLabel: string;
  readonly daysToFirstDollar: number | null;
};

/* ────────────────────────────── days to first dollar ────────────────────────────── */

export type FirstDollarLegReport = {
  readonly legKey: string;
  readonly label: string;
  readonly daysLabel: string;
  readonly days: number;
  readonly endsOn: ReportDay;
  readonly observed: boolean;
};

export type FirstDollarReport = {
  readonly key: string;
  readonly applicationId: string | null;
  readonly payerId: string;
  readonly payerLabel: string;
  readonly grainLabel: string;
  readonly legs: readonly FirstDollarLegReport[];
  readonly totalDaysLabel: string;
  readonly totalDays: number | null;
  readonly firstDollarOn: ReportDay;
  readonly rank: number;
  readonly note: string;
};

/* ────────────────────────────── follow-up agent ────────────────────────────── */

export type FollowUpStepReport = {
  readonly stepKey: string;
  readonly dueOn: ReportDay;
  readonly dayLabel: string;
  readonly channelLabel: string;
  readonly purpose: string;
  readonly status: 'done' | 'due' | 'upcoming' | 'missed';
  readonly statusLabel: string;
  readonly actionCostLabel: string;
  /** The deterministic draft. No model wrote this. */
  readonly draftSubject: string;
  readonly draftBody: string;
};

export type FollowUpLogEntryReport = {
  readonly entryKey: string;
  readonly onDay: ReportDay;
  readonly dayLabel: string;
  readonly channelLabel: string;
  readonly note: string;
};

export type FollowUpPlanReport = {
  readonly applicationId: string;
  readonly payerLabel: string;
  readonly referenceLabel: string;
  readonly steps: readonly FollowUpStepReport[];
  readonly log: readonly FollowUpLogEntryReport[];
  readonly nextDueOn: ReportDay;
  readonly whoDoesTheWork: string;
};

/* ────────────────────────────── recredentialing ────────────────────────────── */

export type RecredentialEntryReport = {
  readonly entryKey: string;
  readonly kind: 'ncqa_recredential' | 'caqh_attestation' | 'document_expiry' | 'license_expiry';
  readonly kindLabel: string;
  readonly subjectLabel: string;
  readonly dueOn: ReportDay;
  readonly basisLabel: string;
  readonly source: string;
  /** Set when this expiry lands before an in-flight application is projected to clear. */
  readonly collisionWarning: string | null;
  readonly tone: ReportTone;
};

/* ────────────────────────────── panel-closure packet ────────────────────────────── */

export type PanelClosurePacketReport = {
  readonly packetKey: string;
  readonly payerId: string;
  readonly payerLabel: string;
  readonly productId: string;
  readonly suspicionNotice: string;
  readonly confidenceLabel: string;
  readonly sections: readonly { readonly heading: string; readonly body: string }[];
  readonly citedEvidenceIds: readonly string[];
  readonly generatedFor: string;
};

/* ────────────────────────────── the report ────────────────────────────── */

export type CredentialingReport = {
  readonly scenarioId: string;
  readonly rulesVersion: string;
  readonly today: ReportDay;
  readonly tiles: readonly ReportStat[];
  readonly stages: readonly PipelineStageReport[];
  readonly applications: readonly ApplicationReport[];
  readonly stalls: readonly StallReport[];
  readonly readiness: readonly PayerReadinessReport[];
  readonly firstDollar: readonly FirstDollarReport[];
  readonly followUps: readonly FollowUpPlanReport[];
  readonly recredential: readonly RecredentialEntryReport[];
  readonly packets: readonly PanelClosurePacketReport[];
  readonly notes: {
    readonly effectiveDateRule: string;
    readonly substageIsInferred: string;
    readonly caqhAuthorization: string;
    readonly deaPrescribersOnly: string;
    readonly followUpOwnership: string;
    readonly panelClosureSuspicion: string;
    readonly syntheticData: string;
  };
};

export const EMPTY_CREDENTIALING_REPORT: CredentialingReport = {
  scenarioId: '',
  rulesVersion: '',
  today: UNKNOWN_REPORT_DAY,
  tiles: [],
  stages: [],
  applications: [],
  stalls: [],
  readiness: [],
  firstDollar: [],
  followUps: [],
  recredential: [],
  packets: [],
  notes: {
    effectiveDateRule: '',
    substageIsInferred: '',
    caqhAuthorization: '',
    deaPrescribersOnly: '',
    followUpOwnership: '',
    panelClosureSuspicion: '',
    syntheticData: '',
  },
};
