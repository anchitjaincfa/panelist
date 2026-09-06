/**
 * The Event union. FROZEN — CONTRACT.md §1. Additions only, never edits, never deletions.
 *
 * Design decisions, stated so no agent re-litigates them:
 * - Events are OPERATOR ACTIONS ONLY. Payer behaviour, adjudication, roster loads and evidence
 *   arrival are produced deterministically by the reducer on `AdvanceClock`. There is NO
 *   "payer did X" event.
 * - Events carry `id` only, never an issue date. Issue day is `state.today` at reduce time.
 * - Approve/reject is ONE generic proposal family (`ProposeAction`/`DecideProposal`/
 *   `SubmitApprovedProposal`), never per-domain approval events.
 * - `k` is the discriminant. Never reuse a `k` string.
 *
 * MONEY IN PAYLOADS: event payloads carry PLAIN `number` for cents and basis points
 * (`amountCents`, `allowedCents`, `weightBp`). Only `src/engine/money.ts` may brand them.
 */
import type { EpochDay, IsoDate, Minutes } from './brand';
import type { EnrollmentKey } from './grain';
import type {
  ApplicationId, AssertionId, Carc, ClaimId, ClaimLineId, ContradictionId, Cpt, DocumentId,
  EventId, EvidenceId, EvidenceRequestId, FixtureId, GroupId, HypothesisId, ImportMappingId,
  InvestigationId, LocationId, PayerId, ProductId, ProposalId, ProviderId, RosterSubmissionId,
  Tin, WorkItemId,
} from './ids';

/* ────────────────────────────── supporting types ────────────────────────────── */

/** 12 variants, including `{s:'world'}`. */
export type SubjectRef =
  | { readonly s: 'world' }
  | { readonly s: 'provider'; readonly providerId: ProviderId }
  | { readonly s: 'group'; readonly groupId: GroupId }
  | { readonly s: 'location'; readonly locationId: LocationId }
  | { readonly s: 'payer'; readonly payerId: PayerId }
  | { readonly s: 'enrollment'; readonly key: EnrollmentKey }
  | { readonly s: 'application'; readonly applicationId: ApplicationId }
  | { readonly s: 'claim'; readonly claimId: ClaimId }
  | { readonly s: 'claimLine'; readonly claimId: ClaimId; readonly claimLineId: ClaimLineId }
  | { readonly s: 'document'; readonly documentId: DocumentId }
  | { readonly s: 'rosterSubmission'; readonly rosterSubmissionId: RosterSubmissionId }
  | { readonly s: 'investigation'; readonly investigationId: InvestigationId };

/** ALL 13 channels. Priors for every one live in `data/rulebook/evidence.ts`. */
export type EvidenceChannel =
  | 'payer_portal' | 'rep_call' | 'welcome_letter' | 'roster_file' | 'era_835'
  | 'status_277' | 'eligibility_271' | 'fax' | 'email' | 'caqh' | 'nppes'
  | 'clearinghouse' | 'operator_manual';

export const EVIDENCE_CHANNELS: readonly EvidenceChannel[] = [
  'payer_portal', 'rep_call', 'welcome_letter', 'roster_file', 'era_835',
  'status_277', 'eligibility_271', 'fax', 'email', 'caqh', 'nppes',
  'clearinghouse', 'operator_manual',
];

/** 9 questions an operator can ask a channel. */
export type EvidenceQuestion =
  | 'enrollment_status' | 'effective_date' | 'term_date' | 'application_status'
  | 'panel_status' | 'claim_status' | 'fee_schedule' | 'delegation_status'
  | 'roster_load_status';

export const EVIDENCE_QUESTIONS: readonly EvidenceQuestion[] = [
  'enrollment_status', 'effective_date', 'term_date', 'application_status',
  'panel_status', 'claim_status', 'fee_schedule', 'delegation_status',
  'roster_load_status',
];

/** 6 things an operator may assert. These MAY BE WRONG and are never merged into `observed`. */
export type OperatorAssertion =
  | { readonly a: 'enrollment_active'; readonly key: EnrollmentKey }
  | { readonly a: 'effective_date_is'; readonly key: EnrollmentKey; readonly dateIso: IsoDate }
  | { readonly a: 'terminated_on'; readonly key: EnrollmentKey; readonly inclusiveTermDateIso: IsoDate }
  | { readonly a: 'carve_out_routes_to'; readonly fromPayerId: PayerId; readonly toPayerId: PayerId }
  | { readonly a: 'panel_closed'; readonly payerId: PayerId; readonly productId: ProductId }
  | { readonly a: 'delegation_active'; readonly groupId: GroupId; readonly payerId: PayerId };

/** 7 proposable actions. `SubmitApprovedProposal` is the ONLY executing step. */
export type ProposedAction =
  | { readonly p: 'resubmit_claim'; readonly claimId: ClaimId; readonly newClaimId: ClaimId; readonly frequencyCode: FrequencyCode; readonly changes: readonly ClaimChange[] }
  | { readonly p: 'appeal_claim'; readonly claimId: ClaimId; readonly level: AppealLevel; readonly basis: AppealBasis; readonly attachedEvidenceIds: readonly EvidenceId[] }
  | { readonly p: 'submit_application'; readonly applicationId: ApplicationId }
  | { readonly p: 'follow_up_application'; readonly applicationId: ApplicationId; readonly channel: EvidenceChannel }
  | { readonly p: 'submit_roster'; readonly rosterSubmissionId: RosterSubmissionId; readonly payerId: PayerId }
  | { readonly p: 'write_off_claim'; readonly claimId: ClaimId; readonly amountCents: number; readonly reason: WriteOffReason }
  | { readonly p: 'request_evidence'; readonly requestId: EvidenceRequestId; readonly channel: EvidenceChannel; readonly subject: SubjectRef; readonly question: EvidenceQuestion };

export type ProposalOrigin = 'operator' | 'engine_suggestion' | 'work_queue';

export type Modifier = '95' | 'GT' | 'HO' | 'HN' | 'AH' | 'AJ' | 'AF' | '59' | '25';
/** 02 = telehealth NOT at the patient's home. 10 = patient's home. */
export type PlaceOfService = '02' | '10' | '11' | '12' | '49' | '53' | '99';

export type ClaimLineInput = {
  readonly claimLineId: ClaimLineId;
  readonly cpt: Cpt;
  readonly units: number;
  /** Session minutes, where the code is time-based. `null` for 90853 and add-ons. */
  readonly minutes: Minutes | null;
  readonly chargeCents: number;
  readonly modifiers: readonly Modifier[];
  readonly placeOfService: PlaceOfService;
  readonly diagnosisCodes: readonly string[];
};

export type FrequencyCode = '1' | '7' | '8';
export type AppealLevel = 1 | 2;

export type ClaimChange =
  | { readonly c: 'tin'; readonly tin: Tin }
  | { readonly c: 'location'; readonly locationId: LocationId }
  | { readonly c: 'payer'; readonly payerId: PayerId }
  | { readonly c: 'product'; readonly productId: ProductId }
  | { readonly c: 'renderingProvider'; readonly providerId: ProviderId }
  | { readonly c: 'dos'; readonly dosIso: IsoDate }
  | { readonly c: 'cpt'; readonly claimLineId: ClaimLineId; readonly cpt: Cpt }
  | { readonly c: 'modifiers'; readonly claimLineId: ClaimLineId; readonly modifiers: readonly Modifier[] }
  | { readonly c: 'units'; readonly claimLineId: ClaimLineId; readonly units: number }
  | { readonly c: 'charge'; readonly claimLineId: ClaimLineId; readonly chargeCents: number }
  | { readonly c: 'placeOfService'; readonly claimLineId: ClaimLineId; readonly placeOfService: PlaceOfService }
  | { readonly c: 'diagnosis'; readonly claimLineId: ClaimLineId; readonly diagnosisCodes: readonly string[] };

export type AppealBasis =
  | 'enrollment_effective_date' | 'roster_load_lag' | 'incorrect_payer_routing'
  | 'timely_filing_proof_of_submission' | 'authorization_on_file'
  | 'coordination_of_benefits' | 'medical_necessity' | 'coding_correction' | 'other';

export type WriteOffReason =
  | 'timely_filing_expired' | 'contractual_adjustment' | 'uncollectible'
  | 'appeal_exhausted' | 'duplicate' | 'administrative_error' | 'other';

/**
 * Tagged assumption value. `{t:'unknown'}` is a first-class member.
 * NEVER coerce `unknown` to 0 — an unknown input renders as unknown.
 */
export type AssumptionValue =
  | { readonly t: 'unknown' }
  | { readonly t: 'cents'; readonly cents: number }
  | { readonly t: 'bp'; readonly bp: number }
  | { readonly t: 'int'; readonly n: number }
  | { readonly t: 'days'; readonly days: number }
  | { readonly t: 'bool'; readonly b: boolean }
  | { readonly t: 'text'; readonly s: string }
  | { readonly t: 'date'; readonly iso: IsoDate };

export type LicenseType =
  | 'LCSW' | 'LMFT' | 'LPC' | 'LMHC' | 'PsyD' | 'PhD' | 'PMHNP' | 'MD';

export const LICENSE_TYPES: readonly LicenseType[] = [
  'LCSW', 'LMFT', 'LPC', 'LMHC', 'PsyD', 'PhD', 'PMHNP', 'MD',
];

/** DEA/CDS applies ONLY to prescribers. Never ask an LCSW for a DEA number. */
export const PRESCRIBER_LICENSE_TYPES: readonly LicenseType[] = ['PMHNP', 'MD'];

export type DocumentKind =
  | 'license' | 'malpractice_coi' | 'dea_registration' | 'cds_registration' | 'w9'
  | 'caqh_attestation' | 'board_certification' | 'diploma' | 'cv' | 'npi_confirmation'
  | 'medicare_approval_letter' | 'contract' | 'roster_file' | 'eob' | 'era_835'
  | 'welcome_letter' | 'other';

export type ApplicationRoute =
  | 'pecos_855i' | 'caqh_linked' | 'caqh_plus_supplement' | 'payer_portal'
  | 'portal_plus_pdf' | 'state_portal_plus_mco' | 'delegated_roster';

export type CaqhSection =
  | 'personal' | 'education' | 'training' | 'specialties' | 'practice_locations'
  | 'hospital_affiliations' | 'malpractice_insurance' | 'work_history'
  | 'disclosure' | 'authorization' | 'attestation';

export type ProviderField =
  | 'legalName' | 'npi' | 'ssnLast4' | 'dob' | 'email' | 'phone' | 'mailingAddress'
  | 'primaryPracticeLocationId' | 'primaryTin' | 'medicareIdPtan' | 'medicaidId'
  | 'caqhProviderId' | 'gender' | 'languages';

export type BannerKey = 'rulesVersion' | 'syntheticData' | 'coldStart';

export type IndependenceDimension =
  | 'net_income' | 'time_to_first_dollar' | 'admin_burden'
  | 'client_continuity_risk' | 'rate_control';

export type ScenarioRankingDimension = IndependenceDimension;

export type ProposalDecision = 'approve' | 'reject';

export type InvestigationResolution =
  | 'corrected' | 'no_defect_found' | 'insufficient_evidence' | 'abandoned';

/* ────────────────────────────── the event envelope ────────────────────────────── */

type Ev<K extends string, P> = { readonly id: EventId; readonly k: K } & Readonly<P>;

/* ── SYSTEM / CLOCK (10) ── */
export type AdvanceClock = Ev<'AdvanceClock', { days: number }>;
export type Note = Ev<'Note', { subject: SubjectRef; text: string }>;
export type Tag = Ev<'Tag', { subject: SubjectRef; tag: string }>;
export type Untag = Ev<'Untag', { subject: SubjectRef; tag: string }>;
export type DismissWorkItem = Ev<'DismissWorkItem', { workItemId: WorkItemId; reason: string }>;
export type UndismissWorkItem = Ev<'UndismissWorkItem', { workItemId: WorkItemId }>;
export type SnoozeWorkItem = Ev<'SnoozeWorkItem', { workItemId: WorkItemId; untilDay: EpochDay }>;
export type AcknowledgeBanner = Ev<'AcknowledgeBanner', { banner: BannerKey }>;
export type SetAssumption = Ev<'SetAssumption', { key: string; value: AssumptionValue }>;
export type ResetAssumption = Ev<'ResetAssumption', { key: string }>;

/* ── COLD START (4) ── */
export type ImportRoster = Ev<'ImportRoster', { fixtureId: FixtureId; providerIds: readonly ProviderId[] }>;
export type ImportEvidenceBundle = Ev<'ImportEvidenceBundle', { fixtureId: FixtureId }>;
export type ResolveImportMapping = Ev<'ResolveImportMapping', { mappingId: ImportMappingId; chosen: string }>;
export type RejectImportRow = Ev<'RejectImportRow', { mappingId: ImportMappingId; reason: string }>;

/* ── PROVIDER / CAQH / DOCS — A5 (14) ── */
export type SetProviderField = Ev<'SetProviderField', { providerId: ProviderId; field: ProviderField; value: string | null }>;
export type SetProviderLicenseType = Ev<'SetProviderLicenseType', { providerId: ProviderId; licenseType: LicenseType }>;
export type SetProviderTaxonomy = Ev<'SetProviderTaxonomy', { providerId: ProviderId; taxonomyCode: string }>;
export type AddLicense = Ev<'AddLicense', { providerId: ProviderId; documentId: DocumentId; state: string; licenseNumber: string; expiresIso: IsoDate }>;
export type AddDocument = Ev<'AddDocument', { documentId: DocumentId; subject: SubjectRef; kind: DocumentKind; label: string; issuedIso: IsoDate | null; expiresIso: IsoDate | null }>;
export type ReplaceDocument = Ev<'ReplaceDocument', { documentId: DocumentId; newDocumentId: DocumentId; label: string; issuedIso: IsoDate | null; expiresIso: IsoDate | null }>;
export type RemoveDocument = Ev<'RemoveDocument', { documentId: DocumentId; reason: string }>;
export type AddWorkHistorySegment = Ev<'AddWorkHistorySegment', { providerId: ProviderId; segmentIndexHint: number; employer: string; fromIso: IsoDate; toIso: IsoDate | null }>;
export type RemoveWorkHistorySegment = Ev<'RemoveWorkHistorySegment', { providerId: ProviderId; fromIso: IsoDate; toIso: IsoDate | null }>;
export type ExplainWorkHistoryGap = Ev<'ExplainWorkHistoryGap', { providerId: ProviderId; gapFromIso: IsoDate; gapToIso: IsoDate; explanation: string }>;
export type AttestCaqh = Ev<'AttestCaqh', { providerId: ProviderId }>;
export type AuthorizePayerInCaqh = Ev<'AuthorizePayerInCaqh', { providerId: ProviderId; payerId: PayerId }>;
export type RevokePayerAuthorizationInCaqh = Ev<'RevokePayerAuthorizationInCaqh', { providerId: ProviderId; payerId: PayerId }>;
export type CompleteCaqhSection = Ev<'CompleteCaqhSection', { providerId: ProviderId; section: CaqhSection }>;

/* ── CREDENTIALING — A1 (11) ── */
export type CreateApplication = Ev<'CreateApplication', { applicationId: ApplicationId; grain: EnrollmentKey; route: ApplicationRoute }>;
export type AttachDocumentToApplication = Ev<'AttachDocumentToApplication', { applicationId: ApplicationId; documentId: DocumentId }>;
export type DetachDocumentFromApplication = Ev<'DetachDocumentFromApplication', { applicationId: ApplicationId; documentId: DocumentId }>;
export type SubmitApplication = Ev<'SubmitApplication', { applicationId: ApplicationId }>;
/** COSTLY: consumes action budget per the channel cost table. */
export type FollowUpOnApplication = Ev<'FollowUpOnApplication', { applicationId: ApplicationId; channel: EvidenceChannel }>;
export type RespondToPayerRequest = Ev<'RespondToPayerRequest', { applicationId: ApplicationId; requestRef: string; responseText: string; attachedDocumentIds: readonly DocumentId[] }>;
export type WithdrawApplication = Ev<'WithdrawApplication', { applicationId: ApplicationId; reason: string }>;
export type ReapplyApplication = Ev<'ReapplyApplication', { applicationId: ApplicationId; newApplicationId: ApplicationId }>;
export type CountersignContract = Ev<'CountersignContract', { applicationId: ApplicationId; documentId: DocumentId }>;
export type ScheduleRecredential = Ev<'ScheduleRecredential', { applicationId: ApplicationId; dueIso: IsoDate }>;
export type GeneratePanelClosurePacket = Ev<'GeneratePanelClosurePacket', { payerId: PayerId; productId: ProductId; documentId: DocumentId }>;

/* ── ROSTER / GROUP — A6 (8) ── */
export type CreateGroup = Ev<'CreateGroup', { groupId: GroupId; name: string }>;
export type SetGroupTin = Ev<'SetGroupTin', { groupId: GroupId; tin: Tin }>;
export type AddProviderToRoster = Ev<'AddProviderToRoster', { groupId: GroupId; providerId: ProviderId }>;
export type RemoveProviderFromRoster = Ev<'RemoveProviderFromRoster', { groupId: GroupId; providerId: ProviderId; reason: string }>;
export type BulkAddProvidersToRoster = Ev<'BulkAddProvidersToRoster', { groupId: GroupId; providerIds: readonly ProviderId[] }>;
export type SubmitRosterToPayer = Ev<'SubmitRosterToPayer', { rosterSubmissionId: RosterSubmissionId; groupId: GroupId; payerId: PayerId; productId: ProductId; providerIds: readonly ProviderId[] }>;
export type AddLocationToGroup = Ev<'AddLocationToGroup', { groupId: GroupId; locationId: LocationId }>;
export type RemoveLocationFromGroup = Ev<'RemoveLocationFromGroup', { groupId: GroupId; locationId: LocationId }>;

/* ── EVIDENCE — shared, A2 semantics (8) ── */
/** COSTLY. NO REFUND on an unanswered request. */
export type RequestEvidence = Ev<'RequestEvidence', { requestId: EvidenceRequestId; channel: EvidenceChannel; subject: SubjectRef; question: EvidenceQuestion }>;
export type CancelEvidenceRequest = Ev<'CancelEvidenceRequest', { requestId: EvidenceRequestId; reason: string }>;
export type MarkEvidenceRead = Ev<'MarkEvidenceRead', { evidenceId: EvidenceId }>;
export type MarkEvidenceSuperseded = Ev<'MarkEvidenceSuperseded', { evidenceId: EvidenceId; supersededByEvidenceId: EvidenceId }>;
export type ResolveContradiction = Ev<'ResolveContradiction', { contradictionId: ContradictionId; keptEvidenceId: EvidenceId; rationale: string }>;
export type ReopenContradiction = Ev<'ReopenContradiction', { contradictionId: ContradictionId; reason: string }>;
export type AssertFact = Ev<'AssertFact', { assertionId: AssertionId; subject: SubjectRef; assertion: OperatorAssertion; basisEvidenceIds: readonly EvidenceId[] }>;
export type RetractAssertion = Ev<'RetractAssertion', { assertionId: AssertionId; reason: string }>;

/* ── ENROLLMENT / TRIAGE / INVESTIGATION — A2 (12) ── */
export type OpenInvestigation = Ev<'OpenInvestigation', { investigationId: InvestigationId; seedClaimIds: readonly ClaimId[]; title: string }>;
export type AttachClaimsToInvestigation = Ev<'AttachClaimsToInvestigation', { investigationId: InvestigationId; claimIds: readonly ClaimId[] }>;
export type DetachClaimsFromInvestigation = Ev<'DetachClaimsFromInvestigation', { investigationId: InvestigationId; claimIds: readonly ClaimId[] }>;
export type SplitInvestigation = Ev<'SplitInvestigation', { investigationId: InvestigationId; newInvestigationId: InvestigationId; claimIds: readonly ClaimId[]; title: string }>;
export type MergeInvestigations = Ev<'MergeInvestigations', { investigationId: InvestigationId; mergedInvestigationId: InvestigationId }>;
export type DismissHypothesis = Ev<'DismissHypothesis', { investigationId: InvestigationId; hypothesisId: HypothesisId; reason: string }>;
export type UndismissHypothesis = Ev<'UndismissHypothesis', { investigationId: InvestigationId; hypothesisId: HypothesisId }>;
export type PinHypothesis = Ev<'PinHypothesis', { investigationId: InvestigationId; hypothesisId: HypothesisId }>;
/** Turns a SUSPECTED common cause into a CONFIRMED shared defect. A stored operator act. */
export type ConfirmSharedDefect = Ev<'ConfirmSharedDefect', { investigationId: InvestigationId; hypothesisId: HypothesisId; confirmingEvidenceIds: readonly EvidenceId[] }>;
export type RevokeSharedDefect = Ev<'RevokeSharedDefect', { investigationId: InvestigationId; reason: string }>;
export type CloseInvestigation = Ev<'CloseInvestigation', { investigationId: InvestigationId; resolution: InvestigationResolution; note: string }>;
export type ReopenInvestigation = Ev<'ReopenInvestigation', { investigationId: InvestigationId; reason: string }>;

/* ── PROPOSE-ONLY GATE — shared (4) ── */
export type ProposeAction = Ev<'ProposeAction', { proposalId: ProposalId; origin: ProposalOrigin; action: ProposedAction; rationale: string }>;
export type DecideProposal = Ev<'DecideProposal', { proposalId: ProposalId; decision: ProposalDecision; note: string }>;
/** THE ONLY EXECUTING STEP. */
export type SubmitApprovedProposal = Ev<'SubmitApprovedProposal', { proposalId: ProposalId }>;
export type WithdrawProposal = Ev<'WithdrawProposal', { proposalId: ProposalId; reason: string }>;

/* ── REVENUE — A3 (11) ── */
export type CreateClaim = Ev<'CreateClaim', { claimId: ClaimId; grain: EnrollmentKey; dosIso: IsoDate; lines: readonly ClaimLineInput[] }>;
export type SubmitClaim = Ev<'SubmitClaim', { claimId: ClaimId }>;
export type ResubmitClaim = Ev<'ResubmitClaim', { claimId: ClaimId; newClaimId: ClaimId; frequencyCode: FrequencyCode; changes: readonly ClaimChange[] }>;
export type AppealClaim = Ev<'AppealClaim', { claimId: ClaimId; level: AppealLevel; basis: AppealBasis; attachedEvidenceIds: readonly EvidenceId[] }>;
export type VoidClaim = Ev<'VoidClaim', { claimId: ClaimId; reason: string }>;
export type WriteOffClaim = Ev<'WriteOffClaim', { claimId: ClaimId; amountCents: number; reason: WriteOffReason }>;
export type ReverseWriteOff = Ev<'ReverseWriteOff', { claimId: ClaimId; reason: string }>;
export type RecordPatientPayment = Ev<'RecordPatientPayment', { claimId: ClaimId; amountCents: number; method: 'card' | 'cash' | 'check' | 'ach' | 'other' }>;
export type HoldClaim = Ev<'HoldClaim', { claimId: ClaimId; untilDay: EpochDay; reason: string }>;
export type ReleaseClaimHold = Ev<'ReleaseClaimHold', { claimId: ClaimId }>;
/** PROJECTIONS ONLY — never rewrites adjudicated history. CONTRACT §5.20. */
export type SetFeeScheduleOverride = Ev<'SetFeeScheduleOverride', { payerId: PayerId; productId: ProductId; cpt: Cpt; allowedCents: number }>;

/* ── INDEPENDENCE — A4 (5) ── */
export type SetIndependenceInput = Ev<'SetIndependenceInput', { key: string; value: AssumptionValue }>;
export type ResetIndependenceInput = Ev<'ResetIndependenceInput', { key: string }>;
export type SetIndependenceHorizon = Ev<'SetIndependenceHorizon', { months: number }>;
export type SetScenarioRankingWeight = Ev<'SetScenarioRankingWeight', { dimension: ScenarioRankingDimension; weightBp: number }>;
export type MarkContractHeldByPlatform = Ev<'MarkContractHeldByPlatform', { payerId: PayerId; platformKey: string; heldByPlatform: boolean }>;

/* ── PUBLIC — A7 (3) ── */
export type SetReadinessAnswer = Ev<'SetReadinessAnswer', { questionKey: string; answer: AssumptionValue }>;
/** No payload. `Record<never, never>` rather than `Record<string, never>`: the latter carries
 *  an index signature that makes the envelope's own `id` property unassignable. */
export type ClearReadinessAnswers = Ev<'ClearReadinessAnswers', Record<never, never>>;
export type AdoptReadinessResultIntoWorld = Ev<'AdoptReadinessResultIntoWorld', { providerId: ProviderId }>;

/* ────────────────────────────── the union ────────────────────────────── */

export type PanelistEvent =
  // SYSTEM/CLOCK (10)
  | AdvanceClock | Note | Tag | Untag | DismissWorkItem | UndismissWorkItem
  | SnoozeWorkItem | AcknowledgeBanner | SetAssumption | ResetAssumption
  // COLD START (4)
  | ImportRoster | ImportEvidenceBundle | ResolveImportMapping | RejectImportRow
  // PROVIDER/CAQH/DOCS (14)
  | SetProviderField | SetProviderLicenseType | SetProviderTaxonomy | AddLicense
  | AddDocument | ReplaceDocument | RemoveDocument | AddWorkHistorySegment
  | RemoveWorkHistorySegment | ExplainWorkHistoryGap | AttestCaqh | AuthorizePayerInCaqh
  | RevokePayerAuthorizationInCaqh | CompleteCaqhSection
  // CREDENTIALING (11)
  | CreateApplication | AttachDocumentToApplication | DetachDocumentFromApplication
  | SubmitApplication | FollowUpOnApplication | RespondToPayerRequest | WithdrawApplication
  | ReapplyApplication | CountersignContract | ScheduleRecredential | GeneratePanelClosurePacket
  // ROSTER/GROUP (8)
  | CreateGroup | SetGroupTin | AddProviderToRoster | RemoveProviderFromRoster
  | BulkAddProvidersToRoster | SubmitRosterToPayer | AddLocationToGroup | RemoveLocationFromGroup
  // EVIDENCE (8)
  | RequestEvidence | CancelEvidenceRequest | MarkEvidenceRead | MarkEvidenceSuperseded
  | ResolveContradiction | ReopenContradiction | AssertFact | RetractAssertion
  // ENROLLMENT/TRIAGE/INVESTIGATION (12)
  | OpenInvestigation | AttachClaimsToInvestigation | DetachClaimsFromInvestigation
  | SplitInvestigation | MergeInvestigations | DismissHypothesis | UndismissHypothesis
  | PinHypothesis | ConfirmSharedDefect | RevokeSharedDefect | CloseInvestigation
  | ReopenInvestigation
  // PROPOSE-ONLY GATE (4)
  | ProposeAction | DecideProposal | SubmitApprovedProposal | WithdrawProposal
  // REVENUE (11)
  | CreateClaim | SubmitClaim | ResubmitClaim | AppealClaim | VoidClaim | WriteOffClaim
  | ReverseWriteOff | RecordPatientPayment | HoldClaim | ReleaseClaimHold
  | SetFeeScheduleOverride
  // INDEPENDENCE (5)
  | SetIndependenceInput | ResetIndependenceInput | SetIndependenceHorizon
  | SetScenarioRankingWeight | MarkContractHeldByPlatform
  // PUBLIC (3)
  | SetReadinessAnswer | ClearReadinessAnswers | AdoptReadinessResultIntoWorld;

export type EventKind = PanelistEvent['k'];

/** Narrow the union by `k`. */
export type EventOf<K extends EventKind> = Extract<PanelistEvent, { k: K }>;

/** Every `k`, in declaration order. Frozen: 90 kinds. Additions append only. */
export const EVENT_KINDS = [
  'AdvanceClock', 'Note', 'Tag', 'Untag', 'DismissWorkItem', 'UndismissWorkItem',
  'SnoozeWorkItem', 'AcknowledgeBanner', 'SetAssumption', 'ResetAssumption',
  'ImportRoster', 'ImportEvidenceBundle', 'ResolveImportMapping', 'RejectImportRow',
  'SetProviderField', 'SetProviderLicenseType', 'SetProviderTaxonomy', 'AddLicense',
  'AddDocument', 'ReplaceDocument', 'RemoveDocument', 'AddWorkHistorySegment',
  'RemoveWorkHistorySegment', 'ExplainWorkHistoryGap', 'AttestCaqh', 'AuthorizePayerInCaqh',
  'RevokePayerAuthorizationInCaqh', 'CompleteCaqhSection',
  'CreateApplication', 'AttachDocumentToApplication', 'DetachDocumentFromApplication',
  'SubmitApplication', 'FollowUpOnApplication', 'RespondToPayerRequest', 'WithdrawApplication',
  'ReapplyApplication', 'CountersignContract', 'ScheduleRecredential',
  'GeneratePanelClosurePacket',
  'CreateGroup', 'SetGroupTin', 'AddProviderToRoster', 'RemoveProviderFromRoster',
  'BulkAddProvidersToRoster', 'SubmitRosterToPayer', 'AddLocationToGroup',
  'RemoveLocationFromGroup',
  'RequestEvidence', 'CancelEvidenceRequest', 'MarkEvidenceRead', 'MarkEvidenceSuperseded',
  'ResolveContradiction', 'ReopenContradiction', 'AssertFact', 'RetractAssertion',
  'OpenInvestigation', 'AttachClaimsToInvestigation', 'DetachClaimsFromInvestigation',
  'SplitInvestigation', 'MergeInvestigations', 'DismissHypothesis', 'UndismissHypothesis',
  'PinHypothesis', 'ConfirmSharedDefect', 'RevokeSharedDefect', 'CloseInvestigation',
  'ReopenInvestigation',
  'ProposeAction', 'DecideProposal', 'SubmitApprovedProposal', 'WithdrawProposal',
  'CreateClaim', 'SubmitClaim', 'ResubmitClaim', 'AppealClaim', 'VoidClaim', 'WriteOffClaim',
  'ReverseWriteOff', 'RecordPatientPayment', 'HoldClaim', 'ReleaseClaimHold',
  'SetFeeScheduleOverride',
  'SetIndependenceInput', 'ResetIndependenceInput', 'SetIndependenceHorizon',
  'SetScenarioRankingWeight', 'MarkContractHeldByPlatform',
  'SetReadinessAnswer', 'ClearReadinessAnswers', 'AdoptReadinessResultIntoWorld',
] as const satisfies readonly EventKind[];

/** Any `k` declared in the union but missing from EVENT_KINDS. Must be `never`. */
export type MissingEventKinds = Exclude<EventKind, (typeof EVENT_KINDS)[number]>;

/**
 * Compile-time completeness proof. If a variant is added to the union without being appended
 * to EVENT_KINDS, this line stops compiling — which is exactly when you want to find out,
 * because a missing `k` breaks every previously saved URL.
 */
export const EVENT_KINDS_ARE_COMPLETE: MissingEventKinds extends never ? true : never = true;

export const EVENT_KIND_SET: ReadonlySet<string> = new Set<string>(EVENT_KINDS);

export function isEventKind(k: string): k is EventKind {
  return EVENT_KIND_SET.has(k);
}

/** Clock bound from SPEC §3 (persistence): 1..730, clamped, never rejected for range. */
export const ADVANCE_CLOCK_MIN_DAYS = 1;
export const ADVANCE_CLOCK_MAX_DAYS = 730;

export function clampAdvanceDays(days: number): number {
  if (!Number.isFinite(days)) return ADVANCE_CLOCK_MIN_DAYS;
  const n = Math.trunc(days);
  if (n < ADVANCE_CLOCK_MIN_DAYS) return ADVANCE_CLOCK_MIN_DAYS;
  if (n > ADVANCE_CLOCK_MAX_DAYS) return ADVANCE_CLOCK_MAX_DAYS;
  return n;
}

/** Stable string identity for a subject, used as a map key for notes/tags/evidence. */
export function subjectKey(s: SubjectRef): string {
  switch (s.s) {
    case 'world': return 'world';
    case 'provider': return `provider:${s.providerId}`;
    case 'group': return `group:${s.groupId}`;
    case 'location': return `location:${s.locationId}`;
    case 'payer': return `payer:${s.payerId}`;
    case 'enrollment':
      return `enrollment:${s.key.providerId}|${s.key.payerId}|${s.key.productId}|${s.key.tin}|${s.key.locationId}`;
    case 'application': return `application:${s.applicationId}`;
    case 'claim': return `claim:${s.claimId}`;
    case 'claimLine': return `claimLine:${s.claimId}:${s.claimLineId}`;
    case 'document': return `document:${s.documentId}`;
    case 'rosterSubmission': return `rosterSubmission:${s.rosterSubmissionId}`;
    case 'investigation': return `investigation:${s.investigationId}`;
    default: {
      const never: never = s;
      return String(never);
    }
  }
}
