/**
 * The denial-triage rulebook — A2.
 *
 * Every hypothesis family, its prior conditional on the denial code, the observable signals
 * that move it, and the question whose answer would separate it from its rivals.
 *
 * TWO THINGS THIS FILE REFUSES TO DO:
 *  1. It has no `OTHER_UNMODELED` family. The reasoner may never predict "something we did not
 *     model" — an honesty metric that can be gamed to zero is not a metric. When the evidence
 *     does not separate the live hypotheses, the reasoner ABSTAINS, and abstention carries no
 *     confidence.
 *  2. It never treats a denial code as proof of a mechanism. `carc.ts` carries `doesNotProve`
 *     for exactly this reason: CO-B7 says the payer deemed the provider ineligible on that
 *     date. It does not say why.
 *
 * The priors and likelihood ratios below are DESIGN PARAMETERS of this sandbox, labelled
 * `estimated`. They are not claims about how often any real payer does anything.
 */
import type { EvidenceChannel, EvidenceQuestion } from '../../core/events';
import type { Carc } from '../../core/ids';
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

/* ────────────────────────────── families ────────────────────────────── */

/**
 * Every mechanism the reasoner can name. There is deliberately no catch-all: a mechanism we
 * cannot name is an ABSTENTION, not a prediction.
 */
export type HypothesisFamily =
  | 'effective_date_gap'
  | 'roster_load_lag'
  | 'tin_mismatch'
  | 'location_mismatch'
  | 'product_network_mismatch'
  | 'npi_taxonomy_mapping'
  | 'non_delegated_group_linkage'
  | 'recredentialing_lapse'
  | 'enrollment_terminated'
  | 'carve_out_misroute'
  | 'stale_member_card'
  | 'member_coverage_terminated'
  | 'coordination_of_benefits'
  | 'authorization_absent'
  | 'timely_filing_expired'
  | 'submission_not_received'
  | 'duplicate_of_prior_claim'
  | 'claim_data_defect'
  | 'coding_mismatch'
  | 'benefit_not_covered'
  | 'contractual_adjustment_only';

export const HYPOTHESIS_FAMILIES: readonly HypothesisFamily[] = [
  'effective_date_gap', 'roster_load_lag', 'tin_mismatch', 'location_mismatch',
  'product_network_mismatch', 'npi_taxonomy_mapping', 'non_delegated_group_linkage',
  'recredentialing_lapse', 'enrollment_terminated', 'carve_out_misroute', 'stale_member_card',
  'member_coverage_terminated', 'coordination_of_benefits', 'authorization_absent',
  'timely_filing_expired', 'submission_not_received', 'duplicate_of_prior_claim',
  'claim_data_defect', 'coding_mismatch', 'benefit_not_covered',
  'contractual_adjustment_only',
];

/** What the mechanism is ABOUT. Drives which entity tuple the hypothesis implicates. */
export type HypothesisScope = 'grain' | 'sibling_grain' | 'payer' | 'member' | 'claim';

/** One thing a channel could tell you, and what THIS family predicts the answer would be. */
export type Prediction = {
  readonly question: EvidenceQuestion;
  /** The answer this family predicts. Two families differing here are separable. */
  readonly expect: string;
};

export type HypothesisDefinition = {
  readonly family: HypothesisFamily;
  readonly title: string;
  /** The mechanism, stated as a mechanism and not as a label. */
  readonly mechanism: string;
  readonly plainLanguage: string;
  readonly scope: HypothesisScope;
  /**
   * The correction an operator could propose. Never a billing instruction — it is always
   * "get the payer's record to match the claim", never "bill it differently".
   */
  readonly correction: string;
  readonly predictions: readonly Prediction[];
};

export const HYPOTHESIS_DEFINITIONS: Cited<readonly HypothesisDefinition[]> = cited(
  [
    {
      family: 'effective_date_gap',
      title: 'Effective date starts after the date of service',
      mechanism:
        'The payer holds an effective date for this exact five-tuple that begins after the '
        + 'date of service, so the session falls outside every segment it knows about.',
      plainLanguage: 'The payer thinks your start date is later than the day you saw the client.',
      scope: 'grain',
      correction:
        'Ask the payer in writing for the effective date it holds for this tuple, and if the '
        + 'approval predates it, ask for the date to be corrected and the claims reprocessed.',
      predictions: [
        { question: 'effective_date', expect: 'a date after the date of service' },
        { question: 'enrollment_status', expect: 'not effective on the date of service' },
      ],
    },
    {
      family: 'roster_load_lag',
      title: 'Approved, but the roster had not loaded',
      mechanism:
        'The effective date covers the date of service, but the payer claims system had not '
        + 'yet loaded the roster row when the claim adjudicated. The window between approval '
        + 'and load is invisible from outside and denies exactly like a date gap.',
      plainLanguage:
        'You were approved in time. The payer claims system had not caught up when the claim ran.',
      scope: 'grain',
      correction:
        'Ask for the roster load date, then ask for reprocessing of every claim adjudicated '
        + 'before it with a date of service on or after the effective date.',
      predictions: [
        { question: 'effective_date', expect: 'a date on or before the date of service' },
        { question: 'roster_load_status', expect: 'loaded after the date of service' },
        { question: 'enrollment_status', expect: 'active' },
      ],
    },
    {
      family: 'tin_mismatch',
      title: 'Enrolled, but under a different tax ID',
      mechanism:
        'An enrollment segment covers the date of service for the same provider, payer, '
        + 'product and location — under a DIFFERENT tax ID than the one the claim billed. '
        + 'The claim joins on its own tax ID, so the payer sees no eligible row.',
      plainLanguage: 'You are on the panel, but not under the tax ID this claim was billed with.',
      scope: 'sibling_grain',
      correction:
        'Get the payer to state in writing which tax ID it holds for this contract. If that is '
        + 'not the one the claim billed under, the disagreement itself is what has to be '
        + 'settled with the payer. Panelist does not tell you which side to change.',
      predictions: [
        { question: 'enrollment_status', expect: 'active, but under a different tax ID' },
        { question: 'effective_date', expect: 'a date on or before the date of service' },
      ],
    },
    {
      family: 'location_mismatch',
      title: 'Enrolled, but not at this service location',
      mechanism:
        'A segment covers the date of service for the same provider, payer, product and tax '
        + 'ID at a DIFFERENT service location, and the office is part of the enrollment key, '
        + 'so an unlisted address denies like a missing enrollment.',
      plainLanguage: 'The office on this claim is not one the payer has on file for you.',
      scope: 'sibling_grain',
      correction:
        'Ask which service locations the payer holds for this contract and add the missing '
        + 'one through the payer demographic change process.',
      predictions: [
        { question: 'enrollment_status', expect: 'active, but not at this service location' },
      ],
    },
    {
      family: 'product_network_mismatch',
      title: 'Enrolled on a different product or network',
      mechanism:
        'A segment covers the date of service at this payer for a DIFFERENT product or '
        + 'network. Participation is per product, not per payer.',
      plainLanguage: 'You are in one of this payer networks, but not the one this plan uses.',
      scope: 'sibling_grain',
      correction:
        'Ask the payer which products your contract covers, and apply for the missing product '
        + 'if the plan is one you intend to see.',
      predictions: [
        { question: 'enrollment_status', expect: 'active on a different product or network' },
      ],
    },
    {
      family: 'npi_taxonomy_mapping',
      title: 'NPI or taxonomy does not map to the payer record',
      mechanism:
        'The payer cannot resolve the rendering NPI, or resolves it to a taxonomy the contract '
        + 'does not cover, so no enrollment row is found at all.',
      plainLanguage:
        'The payer cannot match the NPI on this claim to anything on its side.',
      scope: 'grain',
      correction:
        'Verify the NPI and taxonomy in NPPES and ask the payer what it holds for that NPI.',
      predictions: [
        { question: 'enrollment_status', expect: 'no record found for this NPI' },
      ],
    },
    {
      family: 'non_delegated_group_linkage',
      title: 'Group membership without individual credentialing',
      mechanism:
        'This payer does not delegate credentialing, so adding the clinician to the group '
        + 'roster never created an individual contract. The roster acknowledgement looks like '
        + 'success and is not one.',
      plainLanguage:
        'Being on the group roster is not the same as being credentialed here.',
      scope: 'payer',
      correction:
        'Confirm the delegation status in writing, then file an individual application for '
        + 'each clinician the payer never credentialed.',
      predictions: [
        { question: 'delegation_status', expect: 'the group is not delegated' },
        { question: 'application_status', expect: 'no individual application on file' },
      ],
    },
    {
      family: 'recredentialing_lapse',
      title: 'Attestation or recredentialing lapsed',
      mechanism:
        'The CAQH profile went past its 120-day attestation window, or a recredentialing date '
        + 'passed unmet, and the payer suspended participation without terminating it.',
      plainLanguage: 'Your paperwork went stale and the payer quietly stopped counting you.',
      scope: 'grain',
      correction:
        'Re-attest, confirm the payer authorization is still on in CAQH, and ask the payer to '
        + 'reinstate and reprocess.',
      predictions: [
        { question: 'application_status', expect: 'recredentialing overdue' },
        { question: 'enrollment_status', expect: 'lapsed pending re-attestation' },
      ],
    },
    {
      family: 'enrollment_terminated',
      title: 'Your enrollment was terminated before this date',
      mechanism:
        'A segment for this tuple carries a term date on or before the date of service. '
        + 'Payers state term dates inclusive; a one-day storage error looks identical.',
      plainLanguage: 'The payer shows your participation as already ended on that day.',
      scope: 'grain',
      correction:
        'Ask for the term date and the reason in writing, and check it against the inclusive '
        + 'date the payer states rather than the one stored here.',
      predictions: [
        { question: 'term_date', expect: 'a term date on or before the date of service' },
      ],
    },
    {
      family: 'carve_out_misroute',
      title: 'Behavioral health is carved out to another payer',
      mechanism:
        'The plan on the card administers medical benefits; behavioral health is administered '
        + 'by a separate organization with its own payer ID.',
      plainLanguage: 'The claim went to the medical plan. Behavioral health lives somewhere else.',
      scope: 'payer',
      correction:
        'Confirm which organization administers behavioral health for this member plan before '
        + 'resubmitting anywhere.',
      predictions: [
        { question: 'enrollment_status', expect: 'behavioral health is administered by another payer' },
      ],
    },
    {
      family: 'stale_member_card',
      title: 'The member identifier is out of date',
      mechanism:
        'Nothing is wrong with the enrollment. The member moved plans and the card the front '
        + 'desk copied points at the wrong payer or the wrong member id.',
      plainLanguage: 'Your side is fine. The insurance information on file for the client is not.',
      scope: 'member',
      correction:
        'Re-run eligibility for the member and confirm the current plan before any resubmission.',
      predictions: [
        { question: 'enrollment_status', expect: 'your enrollment is unaffected' },
      ],
    },
    {
      family: 'member_coverage_terminated',
      title: 'The member was not covered on that date',
      mechanism:
        'The member benefit ended before the date of service. This is a coverage fact about '
        + 'the client, not a defect in your enrollment.',
      plainLanguage: 'The client coverage had ended. This is not a problem with your panel status.',
      scope: 'member',
      correction:
        'Re-run eligibility for the date of service and discuss coverage with the client. '
        + 'Panelist does not advise on how to handle the balance.',
      predictions: [
        { question: 'term_date', expect: 'the member coverage ended, not yours' },
      ],
    },
    {
      family: 'coordination_of_benefits',
      title: 'Another plan is primary',
      mechanism:
        'The payer believes a different plan pays first, so it will not adjudicate as primary.',
      plainLanguage: 'The payer thinks another insurer should pay first.',
      scope: 'member',
      correction: 'Re-run eligibility and confirm the order of benefits with the member.',
      predictions: [
        { question: 'enrollment_status', expect: 'another plan is primary' },
      ],
    },
    {
      family: 'authorization_absent',
      title: 'No authorization on file',
      mechanism: 'The plan required precertification or notification and has none recorded.',
      plainLanguage: 'The plan wanted an authorization before the session and does not have one.',
      scope: 'claim',
      correction: 'Ask whether a retroactive authorization is available for this plan and date.',
      predictions: [
        { question: 'claim_status', expect: 'no authorization on file' },
      ],
    },
    {
      family: 'timely_filing_expired',
      title: 'Filed after the filing window',
      mechanism: 'The claim reached the payer after the contractual filing window closed.',
      plainLanguage: 'It arrived too late for the payer filing rule.',
      scope: 'claim',
      correction:
        'If you hold a clearinghouse acceptance for an earlier submission, that proof is the '
        + 'appeal basis.',
      predictions: [
        { question: 'claim_status', expect: 'received after the filing window' },
      ],
    },
    {
      family: 'submission_not_received',
      title: 'The original submission never landed',
      mechanism:
        'An earlier submission was accepted by the clearinghouse but never reached the payer, '
        + 'so the only claim the payer has is the late one.',
      plainLanguage: 'The first one got lost on the way, and only the resend is on file.',
      scope: 'claim',
      correction: 'Pull the clearinghouse acceptance report for the original submission.',
      predictions: [
        { question: 'claim_status', expect: 'no record of the original claim' },
      ],
    },
    {
      family: 'duplicate_of_prior_claim',
      title: 'The payer already has this claim',
      mechanism: 'A prior claim at the same tuple and date of service is already on file.',
      plainLanguage: 'This one is a duplicate of a claim the payer already took.',
      scope: 'claim',
      correction: 'Check what the first claim did before doing anything to this one.',
      predictions: [
        { question: 'claim_status', expect: 'a prior claim with the same date of service is on file' },
      ],
    },
    {
      family: 'claim_data_defect',
      title: 'Something on the claim is missing or malformed',
      mechanism:
        'The payer rejected on content rather than on eligibility. The accompanying remark '
        + 'code is what makes this actionable; without it the code means very little.',
      plainLanguage: 'A field on the claim was missing or wrong.',
      scope: 'claim',
      correction: 'Read the remark code that came with the denial before changing anything.',
      predictions: [
        { question: 'claim_status', expect: 'rejected for missing information' },
      ],
    },
    {
      family: 'coding_mismatch',
      title: 'A coding edit was applied',
      mechanism:
        'The payer applied a bundling, frequency or diagnosis edit to the line as submitted.',
      plainLanguage: 'The payer coding rules did not accept the combination on this line.',
      scope: 'claim',
      correction: 'Compare the submitted line against the payer published edit for that code.',
      predictions: [
        { question: 'claim_status', expect: 'coding edit applied' },
      ],
    },
    {
      family: 'benefit_not_covered',
      title: 'The service is not a covered benefit',
      mechanism: 'The plan does not cover this service for this member.',
      plainLanguage: 'This plan does not pay for this service.',
      scope: 'member',
      correction: 'Confirm the benefit in writing before treating this as an enrollment problem.',
      predictions: [
        { question: 'fee_schedule', expect: 'the service is not a covered benefit' },
      ],
    },
    {
      family: 'contractual_adjustment_only',
      title: 'A contractual write-down, not a denial',
      mechanism:
        'The line was paid at the contracted allowed amount and the difference from the charge '
        + 'was written down. Nothing is stuck.',
      plainLanguage: 'This is the contractual discount. The line was paid.',
      scope: 'claim',
      correction: 'No action. Confirm the paid amount matches the contracted allowed.',
      predictions: [
        { question: 'fee_schedule', expect: 'paid at the contracted allowed amount' },
      ],
    },
  ],
  'estimated',
  'https://www.panelist.example/methodology#hypothesis-families',
  VERIFIED,
  'The mechanisms are drawn from published credentialing and X12 behaviour; the weighting of '
  + 'one against another is a design parameter of this sandbox, not a claim about any payer.',
);

const BY_FAMILY: Readonly<Record<string, HypothesisDefinition>> = (() => {
  const m: Record<string, HypothesisDefinition> = {};
  for (const d of HYPOTHESIS_DEFINITIONS.value) m[d.family] = d;
  return m;
})();

export function hypothesisDefinition(family: string): HypothesisDefinition | null {
  const d = BY_FAMILY[family];
  return d === undefined ? null : d;
}

/* ────────────────────────────── priors, conditional on the code ────────────────────────── */

export type CarcPrior = {
  readonly carc: Carc;
  /** Families this code can arise from, with a prior in integer basis points. */
  readonly priors: readonly { readonly family: HypothesisFamily; readonly priorBp: number }[];
};

/**
 * Priors GIVEN the denial code, in integer basis points. They are normalized by the reasoner,
 * so they need not sum to 10000 — but they do, because a prior that does not sum is a prior
 * nobody checked.
 */
export const CARC_PRIORS: Cited<readonly CarcPrior[]> = cited(
  [
    {
      carc: 'CO-B7',
      priors: [
        { family: 'effective_date_gap', priorBp: 2200 },
        { family: 'roster_load_lag', priorBp: 2100 },
        { family: 'non_delegated_group_linkage', priorBp: 1400 },
        { family: 'tin_mismatch', priorBp: 1200 },
        { family: 'npi_taxonomy_mapping', priorBp: 800 },
        { family: 'location_mismatch', priorBp: 700 },
        { family: 'product_network_mismatch', priorBp: 700 },
        { family: 'recredentialing_lapse', priorBp: 500 },
        { family: 'enrollment_terminated', priorBp: 400 },
      ],
    },
    {
      carc: 'CO-109',
      priors: [
        { family: 'carve_out_misroute', priorBp: 4500 },
        { family: 'stale_member_card', priorBp: 4000 },
        { family: 'product_network_mismatch', priorBp: 1500 },
      ],
    },
    {
      carc: 'CO-27',
      priors: [
        { family: 'member_coverage_terminated', priorBp: 8000 },
        { family: 'stale_member_card', priorBp: 2000 },
      ],
    },
    { carc: 'CO-197', priors: [{ family: 'authorization_absent', priorBp: 10000 }] },
    {
      carc: 'CO-29',
      priors: [
        { family: 'timely_filing_expired', priorBp: 6500 },
        { family: 'submission_not_received', priorBp: 3500 },
      ],
    },
    {
      carc: 'CO-16',
      priors: [
        { family: 'claim_data_defect', priorBp: 7000 },
        { family: 'npi_taxonomy_mapping', priorBp: 3000 },
      ],
    },
    { carc: 'CO-18', priors: [{ family: 'duplicate_of_prior_claim', priorBp: 10000 }] },
    { carc: 'CO-11', priors: [{ family: 'coding_mismatch', priorBp: 10000 }] },
    { carc: 'CO-97', priors: [{ family: 'coding_mismatch', priorBp: 10000 }] },
    { carc: 'CO-151', priors: [{ family: 'coding_mismatch', priorBp: 10000 }] },
    { carc: 'CO-45', priors: [{ family: 'contractual_adjustment_only', priorBp: 10000 }] },
    { carc: 'CO-50', priors: [{ family: 'benefit_not_covered', priorBp: 10000 }] },
    { carc: 'CO-96', priors: [{ family: 'benefit_not_covered', priorBp: 10000 }] },
    { carc: 'CO-204', priors: [{ family: 'benefit_not_covered', priorBp: 10000 }] },
    {
      carc: 'CO-22',
      priors: [
        { family: 'coordination_of_benefits', priorBp: 7000 },
        { family: 'stale_member_card', priorBp: 3000 },
      ],
    },
  ],
  'estimated',
  'https://www.panelist.example/methodology#carc-priors',
  VERIFIED,
  'PR-1, PR-2 and PR-3 carry no priors: patient responsibility is an adjudication outcome, '
  + 'not a denial with a cause to find.',
);

const PRIORS_BY_CARC: Readonly<Record<string, CarcPrior>> = (() => {
  const m: Record<string, CarcPrior> = {};
  for (const p of CARC_PRIORS.value) m[p.carc] = p;
  return m;
})();

export function carcPriors(carc: string): CarcPrior | null {
  const p = PRIORS_BY_CARC[carc];
  return p === undefined ? null : p;
}

/* ────────────────────────────── observable signals ────────────────────────────── */

/**
 * A predicate over OBSERVED state only. Nothing here reads a cause; each one is something an
 * operator could check on a screen or a piece of paper.
 */
export type SignalKind =
  | 'no_knowable_segment_covers_dos'
  | 'segment_covers_dos_and_active'
  | 'segment_effective_after_dos'
  | 'segment_terminated_before_dos'
  | 'covering_segment_known_after_claim_submitted'
  | 'other_tin_active_on_dos'
  | 'other_location_active_on_dos'
  | 'other_product_active_on_dos'
  | 'provider_npi_missing'
  | 'provider_taxonomy_missing'
  | 'payer_is_non_delegated'
  | 'payer_delegation_available'
  | 'not_on_roster_for_payer'
  | 'provider_npi_present'
  | 'on_roster_without_individual_application'
  | 'individual_application_approved_before_dos'
  | 'individual_application_never_submitted'
  | 'caqh_attestation_stale_at_dos'
  | 'caqh_payer_not_authorized'
  | 'recredential_due_before_dos'
  | 'payer_carves_out_behavioral_health'
  | 'evidence_says_effective_after_dos'
  | 'evidence_says_effective_on_or_before_dos'
  | 'evidence_says_roster_loaded_after_dos'
  | 'evidence_says_enrollment_active'
  | 'evidence_says_enrollment_not_started'
  | 'evidence_says_enrollment_terminated'
  | 'evidence_says_delegation_absent'
  | 'evidence_returned_no_information'
  | 'filed_after_timely_window'
  | 'earlier_claim_same_tuple_same_dos'
  | 'sibling_denials_share_tuple_prefix'
  | 'sibling_denials_share_provider';

export type SignalDefinition = {
  readonly kind: SignalKind;
  readonly label: string;
  /** What the operator would have had to look at to see this. */
  readonly observableFrom: string;
  /** Likelihood ratio in basis points per family. 10000 is neutral and is never listed. */
  readonly effects: Readonly<Partial<Record<HypothesisFamily, number>>>;
};

export const SIGNAL_DEFINITIONS: Cited<readonly SignalDefinition[]> = cited(
  [
    {
      kind: 'no_knowable_segment_covers_dos',
      label: 'No enrollment segment you could have known about covers the date of service',
      observableFrom: 'the enrollment grid at this tuple',
      effects: {
        effective_date_gap: 20000, roster_load_lag: 15000, non_delegated_group_linkage: 18000,
        npi_taxonomy_mapping: 13000, tin_mismatch: 8000, location_mismatch: 8000,
      },
    },
    {
      kind: 'segment_covers_dos_and_active',
      label: 'An active segment at this exact tuple does cover the date of service',
      observableFrom: 'the enrollment grid at this tuple',
      effects: {
        effective_date_gap: 2000, roster_load_lag: 18000, npi_taxonomy_mapping: 12000,
        tin_mismatch: 6000, location_mismatch: 6000,
      },
    },
    {
      kind: 'segment_effective_after_dos',
      label: 'The segment at this tuple starts after the date of service',
      observableFrom: 'the effective date on the enrollment grid',
      effects: {
        effective_date_gap: 40000, roster_load_lag: 12000, tin_mismatch: 4000,
        location_mismatch: 4000,
      },
    },
    {
      kind: 'segment_terminated_before_dos',
      label: 'The segment at this tuple ended before the date of service',
      observableFrom: 'the term date on the enrollment grid',
      effects: { enrollment_terminated: 45000, effective_date_gap: 5000 },
    },
    {
      kind: 'covering_segment_known_after_claim_submitted',
      label: 'The covering segment only became knowable after this claim was submitted',
      observableFrom: 'the known-from column against the claim submission date',
      effects: { roster_load_lag: 35000, effective_date_gap: 6000 },
    },
    {
      kind: 'other_tin_active_on_dos',
      label: 'The same provider is active with this payer on that date under a DIFFERENT tax ID',
      observableFrom: 'the enrollment grid, filtered to this provider and payer',
      effects: { tin_mismatch: 45000, effective_date_gap: 3000, roster_load_lag: 5000 },
    },
    {
      kind: 'other_location_active_on_dos',
      label: 'The same provider is active on that date at a DIFFERENT service location',
      observableFrom: 'the enrollment grid, filtered to this provider and payer',
      effects: { location_mismatch: 45000, effective_date_gap: 3000, roster_load_lag: 5000 },
    },
    {
      kind: 'other_product_active_on_dos',
      label: 'The same provider is active on that date on a DIFFERENT product at this payer',
      observableFrom: 'the enrollment grid, filtered to this provider and payer',
      effects: { product_network_mismatch: 40000, effective_date_gap: 6000 },
    },
    {
      kind: 'provider_npi_missing',
      label: 'No NPI is recorded for the rendering provider',
      observableFrom: 'the provider profile',
      effects: { npi_taxonomy_mapping: 40000 },
    },
    {
      kind: 'provider_taxonomy_missing',
      label: 'No taxonomy code is recorded for the rendering provider',
      observableFrom: 'the provider profile',
      effects: { npi_taxonomy_mapping: 22000 },
    },
    {
      kind: 'payer_is_non_delegated',
      label: 'This payer does not delegate credentialing to groups',
      observableFrom: 'the payer rulebook entry',
      effects: { non_delegated_group_linkage: 25000 },
    },
    {
      kind: 'payer_delegation_available',
      label: 'This payer does delegate credentialing to groups',
      observableFrom: 'the payer rulebook entry',
      effects: { non_delegated_group_linkage: 3000 },
    },
    {
      kind: 'not_on_roster_for_payer',
      label: 'The clinician was never submitted on a roster to this payer and product',
      observableFrom: 'the roster submissions list',
      effects: { non_delegated_group_linkage: 2000 },
    },
    {
      kind: 'provider_npi_present',
      label: 'An NPI is recorded for the rendering provider',
      observableFrom: 'the provider profile',
      effects: { npi_taxonomy_mapping: 4000 },
    },
    {
      kind: 'on_roster_without_individual_application',
      label: 'The clinician was submitted on a roster to this payer with no individual application',
      observableFrom: 'the roster submissions and the application list',
      effects: { non_delegated_group_linkage: 35000, effective_date_gap: 12000 },
    },
    {
      kind: 'individual_application_approved_before_dos',
      label: 'An individual application for this tuple was approved before the date of service',
      observableFrom: 'the credentialing pipeline',
      effects: {
        non_delegated_group_linkage: 3000, effective_date_gap: 5000, roster_load_lag: 16000,
      },
    },
    {
      kind: 'individual_application_never_submitted',
      label: 'No individual application for this tuple was ever submitted',
      observableFrom: 'the credentialing pipeline',
      effects: {
        effective_date_gap: 20000, non_delegated_group_linkage: 15000, roster_load_lag: 3000,
      },
    },
    {
      kind: 'caqh_attestation_stale_at_dos',
      label: 'The CAQH attestation was more than 120 days old on the date of service',
      observableFrom: 'the CAQH panel on the provider profile',
      effects: { recredentialing_lapse: 30000 },
    },
    {
      kind: 'caqh_payer_not_authorized',
      label: 'This payer is not authorized to see the CAQH profile',
      observableFrom: 'the CAQH authorization list',
      effects: { recredentialing_lapse: 15000, effective_date_gap: 12000 },
    },
    {
      kind: 'recredential_due_before_dos',
      label: 'A recredentialing date fell before the date of service',
      observableFrom: 'the recredentialing calendar',
      effects: { recredentialing_lapse: 35000 },
    },
    {
      kind: 'payer_carves_out_behavioral_health',
      label: 'This payer carves behavioral health out to a separate organization',
      observableFrom: 'the payer rulebook entry',
      effects: { carve_out_misroute: 30000 },
    },
    {
      kind: 'evidence_says_effective_after_dos',
      label: 'A source states an effective date after the date of service',
      observableFrom: 'the evidence inbox',
      effects: { effective_date_gap: 25000, roster_load_lag: 7000 },
    },
    {
      kind: 'evidence_says_effective_on_or_before_dos',
      label: 'A source states an effective date on or before the date of service',
      observableFrom: 'the evidence inbox',
      effects: {
        effective_date_gap: 3000, roster_load_lag: 22000, tin_mismatch: 13000,
        location_mismatch: 13000,
      },
    },
    {
      kind: 'evidence_says_roster_loaded_after_dos',
      label: 'A source states the roster loaded after the date of service',
      observableFrom: 'the evidence inbox',
      effects: { roster_load_lag: 40000 },
    },
    {
      kind: 'evidence_says_enrollment_active',
      label: 'A source states the enrollment is active',
      observableFrom: 'the evidence inbox',
      effects: { effective_date_gap: 4000, roster_load_lag: 20000, tin_mismatch: 14000 },
    },
    {
      kind: 'evidence_says_enrollment_not_started',
      label: 'A source states there is no enrollment on file',
      observableFrom: 'the evidence inbox',
      effects: { effective_date_gap: 22000, non_delegated_group_linkage: 20000 },
    },
    {
      kind: 'evidence_says_enrollment_terminated',
      label: 'A source states the enrollment is terminated',
      observableFrom: 'the evidence inbox',
      effects: { enrollment_terminated: 40000 },
    },
    {
      kind: 'evidence_says_delegation_absent',
      label: 'A source states the group is not delegated for this payer',
      observableFrom: 'the evidence inbox',
      effects: { non_delegated_group_linkage: 30000 },
    },
    {
      kind: 'evidence_returned_no_information',
      label: 'A paid request came back with nothing',
      observableFrom: 'the evidence inbox',
      effects: {},
    },
    {
      kind: 'filed_after_timely_window',
      label: 'The claim was submitted after the payer filing window closed',
      observableFrom: 'the claim submission date against the date of service',
      effects: { timely_filing_expired: 30000, submission_not_received: 5000 },
    },
    {
      kind: 'earlier_claim_same_tuple_same_dos',
      label: 'An earlier claim exists at the same tuple and date of service',
      observableFrom: 'the claims ledger',
      effects: { duplicate_of_prior_claim: 30000 },
    },
    {
      kind: 'sibling_denials_share_tuple_prefix',
      label: 'Other clinicians denied the same way at this payer, product, tax ID and location',
      observableFrom: 'the denial triage list',
      effects: {
        non_delegated_group_linkage: 20000, roster_load_lag: 15000, tin_mismatch: 15000,
        location_mismatch: 15000, effective_date_gap: 8000,
      },
    },
    {
      kind: 'sibling_denials_share_provider',
      label: 'The same clinician was denied the same way on other dates',
      observableFrom: 'the denial triage list',
      effects: {
        effective_date_gap: 18000, recredentialing_lapse: 14000, npi_taxonomy_mapping: 14000,
      },
    },
  ],
  'estimated',
  'https://www.panelist.example/methodology#triage-signals',
  VERIFIED,
  'Likelihood ratios are integer basis points, 10000 meaning the signal says nothing. They are '
  + 'a design parameter of this sandbox and are shown on screen rather than hidden.',
);

const SIGNALS_BY_KIND: Readonly<Record<string, SignalDefinition>> = (() => {
  const m: Record<string, SignalDefinition> = {};
  for (const s of SIGNAL_DEFINITIONS.value) m[s.kind] = s;
  return m;
})();

export function signalDefinition(kind: string): SignalDefinition | null {
  const s = SIGNALS_BY_KIND[kind];
  return s === undefined ? null : s;
}

/* ────────────────────────────── abstention ────────────────────────────── */

/**
 * ABSTAIN is a first-class output. It is NOT `OTHER_UNMODELED` — the reasoner may never
 * predict an unmodelled cause, because that would make the honesty metric gameable to zero.
 * Abstention carries no confidence at all.
 */
export const ABSTAIN_MIN_TOP_BP: Cited<number> = cited(
  4000, 'estimated',
  'https://www.panelist.example/methodology#abstention',
  VERIFIED,
  'Below 40% posterior on the leading mechanism, the honest answer is that the evidence does '
  + 'not say.',
);

export const ABSTAIN_MIN_SEPARATION_BP: Cited<number> = cited(
  1000, 'estimated',
  'https://www.panelist.example/methodology#abstention',
  VERIFIED,
  'Two mechanisms within 10 percentage points of each other are not separated by what has '
  + 'been observed, whatever the leader scores.',
);

/** The channels worth asking, per question, cheapest genuinely useful first. */
export const QUESTION_CHANNELS: Readonly<Record<EvidenceQuestion, readonly EvidenceChannel[]>> = {
  enrollment_status: ['payer_portal', 'email', 'rep_call'],
  effective_date: ['payer_portal', 'email', 'rep_call'],
  term_date: ['payer_portal', 'email', 'rep_call'],
  application_status: ['payer_portal', 'email', 'rep_call'],
  panel_status: ['email', 'rep_call'],
  claim_status: ['clearinghouse', 'payer_portal', 'rep_call'],
  fee_schedule: ['payer_portal', 'email'],
  delegation_status: ['email', 'rep_call'],
  roster_load_status: ['roster_file', 'payer_portal', 'rep_call'],
};

export const QUESTION_LABEL: Readonly<Record<EvidenceQuestion, string>> = {
  enrollment_status: 'What enrollment do you hold for this tuple?',
  effective_date: 'What effective date do you hold for this tuple?',
  term_date: 'What term date do you hold for this tuple?',
  application_status: 'Where does the individual application stand?',
  panel_status: 'Is the panel open for this specialty in this state?',
  claim_status: 'What is the status of this claim on your side?',
  fee_schedule: 'What allowed amount does this contract carry for this code?',
  delegation_status: 'Is this group delegated for credentialing?',
  roster_load_status: 'When did this roster row load into the claims system?',
};

/**
 * Opening an investigation asserts NOTHING and changes NOTHING at the payer. Rendered
 * verbatim wherever an investigation is opened.
 */
export const INVESTIGATION_OPENS_NOTHING =
  'Opening an investigation records what you believe you are looking at. It does not contact '
  + 'the payer, does not change any payer record, and does not assert a cause.';

export const SUSPECTED_LABEL = 'Suspected common cause';
export const CONFIRMED_LABEL = 'Confirmed shared defect';

export const CONFIRMATION_REQUIREMENT =
  'Confirmation needs evidence that satisfies the confirmation rule of every item you cite. A '
  + 'phone call is never confirming on its own: a representative can suggest, and cannot '
  + 'settle it.';
