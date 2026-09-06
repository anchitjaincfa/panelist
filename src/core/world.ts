/**
 * WorldState. FROZEN — CONTRACT.md §2.
 *
 * `observed` is everything an operator could see on a screen or a piece of paper. NO
 * conclusions. `assertions` are operator claims that MAY BE WRONG and are never merged into
 * `observed`.
 *
 * GROUND TRUTH IS NOT IN WorldState. `sim/internal/causal/truth.ts` owns rootCause,
 * secondaryCause, collisionFamilyId, trueEnrollment, trueDelegation, truePanelClosed,
 * trueCarveOut, trueRosterLoadDay, repErrorDraws, scheduledArrivals and memberSideNoDefect.
 * No type in this file may reference any of them.
 *
 * DERIVED-NOTHING RULE (mechanical): no field matching
 * /(total|sum|count|days|age|score|rate|rank|status|risk|projected|estimated|breakEven|net|balance)/i
 * unless it is a raw observed value that literally appeared on a document.
 * ENUMERATED EXCEPTIONS (the complete list): `meta.today`, `meta.daysAdvanced`,
 * `meta.eventCount`, `budget.*`, `ObservedClaim.adjudication` (a payer-produced document, not
 * a derivation), `EnrollmentSegment.status` (printed on payer artifacts), and
 * `EvidenceCost.latencyDays` / `EvidenceRequest.cost.latencyDays` (specified verbatim by
 * CONTRACT §2's Evidence shape; it is a property of the artifact, not a derivation).
 */
import type { EpochDay, IsoDate } from './brand';
import type { EnrollmentKey, EnrollmentSegment } from './grain';
import type {
  ApplicationId, ApplicationRoute, AssertionId, Carc, ClaimId, ClaimLineId, ContradictionId,
  Cpt, DocumentId, EventId, EvidenceId, EvidenceRequestId, GroupId, HypothesisId,
  ImportMappingId, InvestigationId, LocationId, PayerId, ProductId, ProposalId, ProviderId,
  RosterSubmissionId, Tin, WorkItemId,
} from './ids';
import type {
  AppealBasis, AssumptionValue, BannerKey, CaqhSection, DocumentKind, EventKind,
  EvidenceChannel, EvidenceQuestion, FrequencyCode, InvestigationResolution, LicenseType,
  Modifier, OperatorAssertion, PlaceOfService, ProposalDecision,
  ProposalOrigin, ProposedAction, ScenarioRankingDimension, SubjectRef, WriteOffReason,
} from './events';

/* ────────────────────────────── rejection contract ────────────────────────────── */

export type RejectCode =
  | 'UNKNOWN_ENTITY' | 'ILLEGAL_TRANSITION' | 'OUT_OF_BUDGET' | 'DUPLICATE_ID'
  | 'BAD_PAYLOAD' | 'PAST_DEADLINE' | 'NOT_APPROVED' | 'CLOCK_BOUND'
  | 'UNKNOWN_EVENT_KIND';

export const REJECT_CODES: readonly RejectCode[] = [
  'UNKNOWN_ENTITY', 'ILLEGAL_TRANSITION', 'OUT_OF_BUDGET', 'DUPLICATE_ID',
  'BAD_PAYLOAD', 'PAST_DEADLINE', 'NOT_APPROVED', 'CLOCK_BOUND', 'UNKNOWN_EVENT_KIND',
];

export type RejectedEvent = {
  readonly eventId: EventId;
  readonly k: EventKind | string;
  readonly code: RejectCode;
  readonly detail: string;
  readonly atDay: EpochDay;
};

/** Every handler returns exactly this. `step` NEVER throws. */
export type StepResult =
  | { readonly ok: true; readonly state: WorldState }
  | { readonly ok: false; readonly code: RejectCode; readonly detail: string };

/* ────────────────────────────── evidence ────────────────────────────── */

/**
 * `rep_call` is `never_confirming`: it can suggest, never confirm alone.
 * `panel_status` evidence is never authoritative on its own (CONTRACT §5.19).
 */
export type ConfirmationCriterion =
  | 'documentary_alone' | 'two_independent_channels' | 'never_confirming'
  | 'payer_written_only';

export type NoInformationReason =
  | 'rep_could_not_find' | 'portal_error' | 'no_response' | 'timed_out';

export type ObservedEnrollmentState =
  | 'not_started' | 'in_process' | 'approved_not_loaded' | 'active'
  | 'terminated' | 'denied' | 'unknown';

export type ApplicationStage =
  | 'draft' | 'submitted' | 'in_review' | 'info_requested' | 'approved'
  | 'contract_sent' | 'countersigned' | 'denied' | 'withdrawn' | 'unknown';

export type ClaimLifecycle =
  | 'draft' | 'held' | 'submitted' | 'accepted' | 'rejected_clearinghouse'
  | 'adjudicated' | 'appealed' | 'voided' | 'unknown';

/**
 * A 10-variant discriminated union, never a free-text blob. Every variant admits 'unknown'.
 * `no_information` is a PAID action that returned nothing.
 */
export type EvidenceContent =
  | { readonly c: 'enrollment_state'; readonly state: ObservedEnrollmentState }
  | { readonly c: 'effective_date'; readonly dateIso: IsoDate | 'unknown' }
  | { readonly c: 'term_date'; readonly inclusiveDateIso: IsoDate | 'unknown' }
  | { readonly c: 'application_stage'; readonly stage: ApplicationStage }
  | { readonly c: 'panel_state'; readonly panel: 'open' | 'closed' | 'unknown' }
  | { readonly c: 'claim_state'; readonly lifecycle: ClaimLifecycle; readonly carcs: readonly Carc[] }
  | { readonly c: 'fee_schedule'; readonly cpt: Cpt; readonly allowedCents: number | 'unknown' }
  | { readonly c: 'delegation'; readonly delegated: boolean | 'unknown' }
  | { readonly c: 'roster_load'; readonly loadedOnIso: IsoDate | 'unknown' }
  | { readonly c: 'no_information'; readonly reason: NoInformationReason };

export type EvidenceCost = {
  readonly actions: number;
  /** EXCEPTION to the derived-nothing rule; see the header. */
  readonly latencyDays: number;
  readonly moneyCents: number;
};

export type EvidenceSource = {
  readonly channel: EvidenceChannel;
  /** Where it lives: a portal URL fragment, a call reference, a file name. Fictional. */
  readonly locator: string;
  readonly requestId: EvidenceRequestId | null;
  /**
   * Copied in AT OBSERVATION TIME so replay is stable across rulesVersion changes.
   * Never re-read from the rulebook when rendering historical evidence.
   */
  readonly priorCorrectBp: number;
  readonly isDocumentary: boolean;
};

export type EvidenceConfirmation = {
  readonly criterion: ConfirmationCriterion;
  readonly requiresCorroborationFrom: readonly EvidenceChannel[];
  readonly minimumCorroboratingSources: number;
};

export type SupersessionBasis =
  | 'same_channel_newer' | 'operator_marked' | 'none';

export type Evidence = {
  readonly id: EvidenceId;
  readonly subject: SubjectRef;
  readonly question: EvidenceQuestion;
  readonly source: EvidenceSource;
  /** The day the OPERATOR could first see it, NOT when the payer generated it. */
  readonly observedOn: EpochDay;
  /** May PRECEDE `observedOn`. That lag IS the roster-load story. */
  readonly issuedOn: IsoDate | null;
  /** A claim BY THE SOURCE, never a fact. */
  readonly assertedEffectiveDate: IsoDate | null;
  /** A claim BY THE SOURCE, never a fact. Payer-shaped INCLUSIVE term date. */
  readonly assertedTermDate: IsoDate | null;
  readonly content: EvidenceContent;
  readonly supersedes: EvidenceId | null;
  readonly supersededBy: EvidenceId | null;
  readonly supersessionBasis: SupersessionBasis;
  readonly contradictionIds: readonly ContradictionId[];
  readonly cost: EvidenceCost;
  readonly confirmation: EvidenceConfirmation;
  /** Total order: [observedOn, channelRank, id]. */
  readonly ord: readonly [number, number, string];
};

export type EvidenceRequest = {
  readonly id: EvidenceRequestId;
  readonly channel: EvidenceChannel;
  readonly subject: SubjectRef;
  readonly question: EvidenceQuestion;
  readonly requestedOn: EpochDay;
  readonly expectedOn: EpochDay;
  readonly cost: EvidenceCost;
  readonly cancelledOn: EpochDay | null;
  readonly fulfilledByEvidenceId: EvidenceId | null;
};

/**
 * Disagreement across DIFFERENT channels. NEVER auto-resolved.
 * (Supersession — newer evidence from the SAME channel about the SAME subject+question —
 * is a different thing and lives on `Evidence.supersededBy`.)
 */
export type Contradiction = {
  readonly id: ContradictionId;
  readonly subject: SubjectRef;
  readonly question: EvidenceQuestion;
  readonly evidenceIds: readonly EvidenceId[];
  readonly detectedOn: EpochDay;
  readonly resolvedOn: EpochDay | null;
  readonly keptEvidenceId: EvidenceId | null;
  readonly rationale: string | null;
  readonly reopenedOn: EpochDay | null;
};

/* ────────────────────────────── observed entities ────────────────────────────── */

export type WorkHistorySegment = {
  readonly employer: string;
  readonly fromIso: IsoDate;
  readonly toIso: IsoDate | null;
  readonly gapExplanation: string | null;
};

export type LicenseRecord = {
  readonly documentId: DocumentId;
  readonly state: string;
  readonly licenseNumber: string;
  readonly expiresIso: IsoDate;
};

export type CaqhProfile = {
  readonly caqhProviderId: string | null;
  readonly lastAttestedOn: EpochDay | null;
  readonly completedSections: readonly CaqhSection[];
  readonly authorizedPayerIds: readonly PayerId[];
};

export type ObservedProvider = {
  readonly id: ProviderId;
  readonly legalName: string;
  readonly npi: string | null;
  readonly licenseType: LicenseType | null;
  readonly taxonomyCode: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly dobIso: IsoDate | null;
  readonly ssnLast4: string | null;
  readonly mailingAddress: string | null;
  readonly primaryPracticeLocationId: LocationId | null;
  readonly primaryTin: Tin | null;
  readonly medicareIdPtan: string | null;
  readonly medicaidId: string | null;
  readonly gender: string | null;
  readonly languages: readonly string[];
  readonly licenses: readonly LicenseRecord[];
  readonly workHistory: readonly WorkHistorySegment[];
  readonly caqh: CaqhProfile;
};

export type ObservedLocation = {
  readonly id: LocationId;
  readonly label: string;
  readonly line1: string;
  readonly city: string;
  readonly stateCode: string;
  readonly postalCode: string;
  readonly placeOfService: PlaceOfService;
};

export type ObservedGroup = {
  readonly id: GroupId;
  readonly name: string;
  readonly tin: Tin | null;
  readonly memberProviderIds: readonly ProviderId[];
  readonly locationIds: readonly LocationId[];
  /** `${payerId}|${productId}` -> delegated, as the payer told us. Absent = not told. */
  readonly delegatedByPayer: Readonly<Record<string, boolean>>;
};

export type ObservedDocument = {
  readonly id: DocumentId;
  readonly subject: SubjectRef;
  readonly kind: DocumentKind;
  readonly label: string;
  readonly addedOn: EpochDay;
  readonly issuedIso: IsoDate | null;
  readonly expiresIso: IsoDate | null;
  readonly replacedByDocumentId: DocumentId | null;
  readonly removedOn: EpochDay | null;
  readonly removalReason: string | null;
};

export type PayerInformationRequest = {
  readonly requestRef: string;
  readonly receivedOn: EpochDay;
  readonly prompt: string;
  readonly respondedOn: EpochDay | null;
  readonly responseText: string | null;
  readonly attachedDocumentIds: readonly DocumentId[];
};

export type ObservedApplication = {
  readonly id: ApplicationId;
  readonly grain: EnrollmentKey;
  readonly route: ApplicationRoute;
  readonly createdOn: EpochDay;
  readonly submittedOn: EpochDay | null;
  readonly stage: ApplicationStage;
  readonly attachedDocumentIds: readonly DocumentId[];
  readonly payerRequests: readonly PayerInformationRequest[];
  readonly followUps: readonly { readonly onDay: EpochDay; readonly channel: EvidenceChannel }[];
  readonly approvedOn: EpochDay | null;
  readonly contractSentOn: EpochDay | null;
  readonly countersignedOn: EpochDay | null;
  readonly deniedOn: EpochDay | null;
  readonly withdrawnOn: EpochDay | null;
  readonly withdrawalReason: string | null;
  readonly supersededByApplicationId: ApplicationId | null;
  readonly recredentialDueIso: IsoDate | null;
};

export type ObservedClaimLine = {
  readonly id: ClaimLineId;
  readonly cpt: Cpt;
  readonly units: number;
  readonly minutes: number | null;
  readonly chargeCents: number;
  readonly modifiers: readonly Modifier[];
  readonly placeOfService: PlaceOfService;
  readonly diagnosisCodes: readonly string[];
};

/** A payer-produced document. EXCEPTION to the derived-nothing rule. */
export type AdjudicatedLine = {
  readonly claimLineId: ClaimLineId;
  readonly allowedCents: number;
  readonly paidCents: number;
  readonly patientRespCents: number;
  readonly deductibleCents: number;
  readonly copayCents: number;
  readonly coinsuranceCents: number;
  readonly contractualAdjCents: number;
  readonly carcs: readonly Carc[];
  readonly rarcs: readonly string[];
};

export type Adjudication = {
  readonly receivedOn: EpochDay;
  readonly remittanceIso: IsoDate;
  readonly checkNumber: string;
  readonly lines: readonly AdjudicatedLine[];
  readonly claimLevelCarcs: readonly Carc[];
};

export type ClaimAppeal = {
  readonly level: 1 | 2;
  readonly filedOn: EpochDay;
  readonly basis: AppealBasis;
  readonly attachedEvidenceIds: readonly EvidenceId[];
  readonly outcomeOn: EpochDay | null;
  readonly outcome: 'upheld' | 'overturned' | 'partial' | 'unknown' | null;
};

export type ClaimWriteOff = {
  readonly onDay: EpochDay;
  readonly amountCents: number;
  readonly reason: WriteOffReason;
  readonly reversedOn: EpochDay | null;
};

export type PatientPayment = {
  readonly onDay: EpochDay;
  readonly amountCents: number;
  readonly method: 'card' | 'cash' | 'check' | 'ach' | 'other';
};

export type ObservedClaim = {
  readonly id: ClaimId;
  /**
   * The claim's OWN 5-tuple. NEVER resolve this from the provider record — see the
   * seam-bug note in `core/grain.ts` and invariant I8.
   */
  readonly renderingProviderId: ProviderId;
  readonly payerId: PayerId;
  readonly productId: ProductId;
  readonly billingTin: Tin;
  readonly serviceLocationId: LocationId;
  readonly dosIso: IsoDate;
  readonly dosDay: EpochDay;
  readonly createdOn: EpochDay;
  readonly submittedOn: EpochDay | null;
  readonly lifecycle: ClaimLifecycle;
  readonly frequencyCode: FrequencyCode;
  readonly lines: readonly ObservedClaimLine[];
  /** EXCEPTION: a payer-produced document, not a derivation. */
  readonly adjudication: Adjudication | null;
  readonly appeals: readonly ClaimAppeal[];
  readonly writeOffs: readonly ClaimWriteOff[];
  readonly patientPayments: readonly PatientPayment[];
  readonly heldUntilDay: EpochDay | null;
  readonly holdReason: string | null;
  readonly voidedOn: EpochDay | null;
  readonly replacesClaimId: ClaimId | null;
  readonly replacedByClaimId: ClaimId | null;
};

export type ObservedRosterSubmission = {
  readonly id: RosterSubmissionId;
  readonly groupId: GroupId;
  readonly payerId: PayerId;
  readonly productId: ProductId;
  readonly providerIds: readonly ProviderId[];
  readonly submittedOn: EpochDay;
  readonly acknowledgedOn: EpochDay | null;
  readonly loadedOn: EpochDay | null;
  readonly rejectedProviderIds: readonly ProviderId[];
};

export type ObservedWorld = {
  readonly providers: Readonly<Record<string, ObservedProvider>>;
  readonly groups: Readonly<Record<string, ObservedGroup>>;
  readonly locations: Readonly<Record<string, ObservedLocation>>;
  readonly documents: Readonly<Record<string, ObservedDocument>>;
  readonly applications: Readonly<Record<string, ObservedApplication>>;
  readonly claims: Readonly<Record<string, ObservedClaim>>;
  readonly rosterSubmissions: Readonly<Record<string, ObservedRosterSubmission>>;
  readonly evidence: readonly Evidence[];
  readonly evidenceRequests: Readonly<Record<string, EvidenceRequest>>;
  readonly contradictions: Readonly<Record<string, Contradiction>>;
  /** Printed on payer artifacts; `status` here is an enumerated exception. */
  readonly enrollmentSegments: readonly EnrollmentSegment[];
};

/* ────────────────────────────── assertions & proposals ────────────────────────────── */

export type StoredAssertion = {
  readonly id: AssertionId;
  readonly subject: SubjectRef;
  readonly assertion: OperatorAssertion;
  readonly basisEvidenceIds: readonly EvidenceId[];
  readonly assertedOn: EpochDay;
  readonly retractedOn: EpochDay | null;
  readonly retractionReason: string | null;
};

export type Proposal = {
  readonly id: ProposalId;
  readonly origin: ProposalOrigin;
  readonly action: ProposedAction;
  readonly rationale: string;
  readonly proposedOn: EpochDay;
  readonly decision: ProposalDecision | null;
  readonly decidedOn: EpochDay | null;
  readonly decisionNote: string | null;
  readonly submittedOn: EpochDay | null;
  readonly withdrawnOn: EpochDay | null;
  readonly withdrawalReason: string | null;
};

/* ────────────────────────────── workspace ────────────────────────────── */

export type ConfirmedDefect = {
  readonly hypothesisId: HypothesisId;
  readonly confirmingEvidenceIds: readonly EvidenceId[];
  readonly confirmedOn: EpochDay;
};

/**
 * `confirmedDefect: null` means SUSPECTED common cause.
 * Non-null means CONFIRMED shared defect.
 * This distinction is a stored operator act, NEVER a derived threshold. Without it, one
 * investigation over twelve claims is just a way to propagate one wrong assumption twelve times.
 */
export type Investigation = {
  readonly id: InvestigationId;
  readonly title: string;
  readonly claimIds: readonly ClaimId[];
  readonly openedOn: EpochDay;
  readonly pinnedHypothesisId: HypothesisId | null;
  readonly dismissedHypothesisIds: readonly HypothesisId[];
  readonly confirmedDefect: ConfirmedDefect | null;
  readonly resolution: InvestigationResolution | null;
  readonly closedOn: EpochDay | null;
  readonly reopenedOn: EpochDay | null;
  readonly mergedIntoInvestigationId: InvestigationId | null;
  readonly splitFromInvestigationId: InvestigationId | null;
};

export type WorkspaceNote = {
  readonly subjectKey: string;
  readonly text: string;
  readonly onDay: EpochDay;
};

export type ImportMappingRow = {
  readonly id: ImportMappingId;
  readonly label: string;
  readonly candidates: readonly string[];
  readonly chosen: string | null;
  readonly rejectedReason: string | null;
  readonly decidedOn: EpochDay | null;
};

export type Workspace = {
  readonly investigations: Readonly<Record<string, Investigation>>;
  readonly notes: readonly WorkspaceNote[];
  readonly tags: Readonly<Record<string, readonly string[]>>;
  readonly dismissed: Readonly<Record<string, { readonly reason: string; readonly onDay: EpochDay }>>;
  readonly snoozed: Readonly<Record<string, EpochDay>>;
  readonly readEvidence: readonly EvidenceId[];
  readonly acknowledgedBanners: readonly BannerKey[];
  readonly importMappings: Readonly<Record<string, ImportMappingRow>>;
  readonly importedFixtureIds: readonly string[];
};

/* ────────────────────────────── user-owned inputs ────────────────────────────── */

export type IndependenceInputs = {
  readonly inputs: Readonly<Record<string, AssumptionValue>>;
  readonly horizonMonths: number;
  readonly weightsBp: Readonly<Record<ScenarioRankingDimension, number>>;
  /** `${payerId}|${platformKey}` -> heldByPlatform */
  readonly contractsHeldByPlatform: Readonly<Record<string, boolean>>;
};

/**
 * PROJECTION-ONLY overrides. Never rewrite adjudicated history (CONTRACT §5.20).
 * Keyed `${payerId}|${productId}|${cpt}`.
 */
export type Overrides = {
  readonly feeSchedule: Readonly<Record<string, number>>;
};

export type Budget = {
  readonly actionsUsedToday: number;
  readonly actionsPerDay: number;
  readonly actionsUsedTotal: number;
};

export type WorldMeta = {
  readonly v: 1;
  readonly seed: number;
  readonly rulesVersion: string;
  readonly scenarioId: string;
  readonly startDay: EpochDay;
  readonly today: EpochDay;
  readonly daysAdvanced: number;
  readonly eventCount: number;
};

/* ────────────────────────────── the state ────────────────────────────── */

export type WorldState = {
  readonly meta: WorldMeta;
  readonly observed: ObservedWorld;
  /** Operator claims that MAY BE WRONG. Never merged into `observed`. */
  readonly assertions: Readonly<Record<string, StoredAssertion>>;
  readonly proposals: Readonly<Record<string, Proposal>>;
  readonly workspace: Workspace;
  readonly assumptions: Readonly<Record<string, AssumptionValue>>;
  readonly independence: IndependenceInputs;
  readonly readinessAnswers: Readonly<Record<string, AssumptionValue>>;
  readonly overrides: Overrides;
  readonly budget: Budget;
  /** The no-op log. A shared URL must never brick. */
  readonly rejected: readonly RejectedEvent[];
};

/** Work items are DERIVED by engine, never stored. This is their identity shape only. */
export type WorkItemRef = { readonly workItemId: WorkItemId };
