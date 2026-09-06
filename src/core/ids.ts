/**
 * Entity id types and the id-generation rule. FROZEN — CONTRACT.md §0.
 *
 * ID GENERATION RULE (load-bearing for the RNG contract): every entity-creating event carries
 * the new entity's id EXPLICITLY in its payload. The id is `${prefix}_${kindCounter}` where
 * kindCounter = 1 + count of existing entities of that kind at issue time. Ids are NEVER
 * derived from event index or event id. Inserting a `Note` therefore shifts nothing — which is
 * what makes `rand(seed, entityId, simDay, purpose)` stable under insertion.
 */

export type ProviderId = `prv_${string}`;
export type ProductId = `prd_${string}`;
export type Tin = `tin_${string}`;
export type LocationId = `loc_${string}`;
export type GroupId = `grp_${string}`;
export type ClaimId = `clm_${string}`;
export type ClaimLineId = `cln_${string}`;
export type ApplicationId = `app_${string}`;
export type InvestigationId = `inv_${string}`;
export type HypothesisId = `hyp_${string}`;
export type EvidenceId = `evd_${string}`;
export type EvidenceRequestId = `req_${string}`;
export type AssertionId = `asr_${string}`;
export type ProposalId = `pro_${string}`;
export type DocumentId = `doc_${string}`;
export type RosterSubmissionId = `ros_${string}`;
export type WorkItemId = `wrk_${string}`;
export type EventId = `ev_${string}`;
export type ContradictionId = `ctr_${string}`;

export type PayerId = 'mcr' | 'nbh' | 'cbh' | 'mrd' | 'smb' | 'evc' | 'okm';

export const PAYER_IDS: readonly PayerId[] = ['mcr', 'nbh', 'cbh', 'mrd', 'smb', 'evc', 'okm'];

export type Cpt =
  | '90791' | '90792' | '90832' | '90834' | '90837' | '90846' | '90847'
  | '90853' | '90785' | '90839' | '90840' | '96156' | '96158' | '96159';

export const CPT_CODES: readonly Cpt[] = [
  '90791', '90792', '90832', '90834', '90837', '90846', '90847',
  '90853', '90785', '90839', '90840', '96156', '96158', '96159',
];

export type Carc =
  | 'CO-B7' | 'CO-109' | 'CO-197' | 'CO-29' | 'CO-16' | 'CO-18' | 'CO-27'
  | 'CO-96' | 'CO-97' | 'CO-11' | 'CO-45' | 'CO-50' | 'CO-151' | 'CO-204'
  | 'CO-22' | 'PR-1' | 'PR-2' | 'PR-3';

export const CARC_CODES: readonly Carc[] = [
  'CO-B7', 'CO-109', 'CO-197', 'CO-29', 'CO-16', 'CO-18', 'CO-27',
  'CO-96', 'CO-97', 'CO-11', 'CO-45', 'CO-50', 'CO-151', 'CO-204',
  'CO-22', 'PR-1', 'PR-2', 'PR-3',
];

/** Every entity kind that participates in the `${prefix}_${counter}` id rule. */
export type EntityKind =
  | 'provider' | 'product' | 'tin' | 'location' | 'group' | 'claim' | 'claimLine'
  | 'application' | 'investigation' | 'hypothesis' | 'evidence' | 'evidenceRequest'
  | 'assertion' | 'proposal' | 'document' | 'rosterSubmission' | 'workItem'
  | 'event' | 'contradiction';

export const ID_PREFIX: Readonly<Record<EntityKind, string>> = {
  provider: 'prv',
  product: 'prd',
  tin: 'tin',
  location: 'loc',
  group: 'grp',
  claim: 'clm',
  claimLine: 'cln',
  application: 'app',
  investigation: 'inv',
  hypothesis: 'hyp',
  evidence: 'evd',
  evidenceRequest: 'req',
  assertion: 'asr',
  proposal: 'pro',
  document: 'doc',
  rosterSubmission: 'ros',
  workItem: 'wrk',
  event: 'ev',
  contradiction: 'ctr',
};

/** Live counters handed to a dispatch factory so ids follow the §0 rule. */
export type EntityCounters = Readonly<Record<EntityKind, number>>;

export const ZERO_COUNTERS: EntityCounters = {
  provider: 0, product: 0, tin: 0, location: 0, group: 0, claim: 0, claimLine: 0,
  application: 0, investigation: 0, hypothesis: 0, evidence: 0, evidenceRequest: 0,
  assertion: 0, proposal: 0, document: 0, rosterSubmission: 0, workItem: 0,
  event: 0, contradiction: 0,
};

/**
 * `${prefix}_${1 + existingCount}`. The ONLY sanctioned way to mint an id.
 * Callers pass the count of EXISTING entities of that kind at issue time.
 */
export function mintId(kind: EntityKind, existingCount: number): string {
  return `${ID_PREFIX[kind]}_${existingCount + 1}`;
}

export function nextProviderId(n: number): ProviderId { return `prv_${n + 1}`; }
export function nextProductId(n: number): ProductId { return `prd_${n + 1}`; }
export function nextTin(n: number): Tin { return `tin_${n + 1}`; }
export function nextLocationId(n: number): LocationId { return `loc_${n + 1}`; }
export function nextGroupId(n: number): GroupId { return `grp_${n + 1}`; }
export function nextClaimId(n: number): ClaimId { return `clm_${n + 1}`; }
export function nextClaimLineId(n: number): ClaimLineId { return `cln_${n + 1}`; }
export function nextApplicationId(n: number): ApplicationId { return `app_${n + 1}`; }
export function nextInvestigationId(n: number): InvestigationId { return `inv_${n + 1}`; }
export function nextHypothesisId(n: number): HypothesisId { return `hyp_${n + 1}`; }
export function nextEvidenceId(n: number): EvidenceId { return `evd_${n + 1}`; }
export function nextEvidenceRequestId(n: number): EvidenceRequestId { return `req_${n + 1}`; }
export function nextAssertionId(n: number): AssertionId { return `asr_${n + 1}`; }
export function nextProposalId(n: number): ProposalId { return `pro_${n + 1}`; }
export function nextDocumentId(n: number): DocumentId { return `doc_${n + 1}`; }
export function nextRosterSubmissionId(n: number): RosterSubmissionId { return `ros_${n + 1}`; }
export function nextWorkItemId(n: number): WorkItemId { return `wrk_${n + 1}`; }
export function nextEventId(n: number): EventId { return `ev_${n + 1}`; }
export function nextContradictionId(n: number): ContradictionId { return `ctr_${n + 1}`; }

/** Cold-start import mapping row (see `ResolveImportMapping` / `RejectImportRow`). */
export type ImportMappingId = `map_${string}`;
/** Compiled-in fixture bundle identifier (roster / evidence import). */
export type FixtureId = string;
