/**
 * A1 — credentialing rulebook. The cited inputs behind the pipeline, the stall detector, the
 * readiness blockers, days-to-first-dollar, the follow-up cadence and the recredential calendar.
 *
 * Nothing here is a claim about a real company. The payer-published p50/p90 windows live in
 * `payers.ts`; what this file adds is (a) how that one window is split across the states an
 * application actually passes through, and (b) the lags that come AFTER approval, which is
 * where the product's best insight lives.
 *
 * `data/rulebook/index.ts` is Foundation-owned and frozen, so this module is imported directly
 * rather than re-exported from the barrel.
 */
import type { ApplicationRoute, DocumentKind, EvidenceChannel } from '../../core/events';
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

/* ────────────────────────────── the state machine ────────────────────────────── */

/**
 * The ten states an application passes through. Credentialed, contracted and effective are
 * THREE DIFFERENT FACTS: finishing one finishes neither of the others, and the roster load is
 * a further lag after all three during which claims still deny.
 */
export type CredentialingStage =
  | 'draft' | 'submitted' | 'received' | 'psv' | 'committee' | 'approved'
  | 'contracting' | 'executed' | 'effective' | 'roster_loaded';

export const CREDENTIALING_STAGES: readonly CredentialingStage[] = [
  'draft', 'submitted', 'received', 'psv', 'committee', 'approved',
  'contracting', 'executed', 'effective', 'roster_loaded',
];

/** Terminal outcomes. They are not stages on the happy path and never appear on the board. */
export type CredentialingOutcome = 'denied' | 'withdrawn';

export type CredentialingPosition = CredentialingStage | CredentialingOutcome;

export const CREDENTIALING_STAGE_LABEL: Readonly<Record<CredentialingPosition, string>> = {
  draft: 'Draft',
  submitted: 'Submitted',
  received: 'Received',
  psv: 'Primary source verification',
  committee: 'Committee',
  approved: 'Approved',
  contracting: 'Contracting',
  executed: 'Executed',
  effective: 'Effective',
  roster_loaded: 'Roster loaded',
  denied: 'Denied',
  withdrawn: 'Withdrawn',
};

export const CREDENTIALING_STAGE_HINT: Readonly<Record<CredentialingPosition, string>> = {
  draft: 'Not sent. Nothing is running yet, and no clock has started.',
  submitted: 'Sent, with no acknowledgement back yet.',
  received: 'Acknowledged as received. Nothing has been verified.',
  psv: 'Primary source verification: licence, education, work history, malpractice.',
  committee: 'Waiting on a credentialing committee that meets on its own calendar.',
  approved: 'Credentialed. This is not the same as contracted, and not the same as effective.',
  contracting: 'A contract has been sent. It is not executed until both sides sign.',
  executed: 'Contract executed. Still not effective until the later of execution and approval.',
  effective: 'Effective. Claims on or after this date are inside the enrollment period — but '
    + 'the payer system may not know that yet.',
  roster_loaded: 'Loaded into the claims system. This is the first day a clean claim can pay.',
  denied: 'Denied. A denial is not a closed panel and not a permanent state.',
  withdrawn: 'Withdrawn by you.',
};

/* ────────────────────────────── stage budgets ────────────────────────────── */

/**
 * How one payer's published submission-to-approval window divides across the four states an
 * application sits in while it is "in review". No payer tells you where your file is, so this
 * split is how Panelist ESTIMATES a substage from elapsed time. It is a design parameter,
 * labelled as one, and the UI says the substage is inferred.
 *
 * Shares are integer basis points and sum to 10_000.
 */
export const IN_REVIEW_STAGE_SHARE_BP: Cited<{
  readonly submitted: number;
  readonly received: number;
  readonly psv: number;
  readonly committee: number;
}> = cited(
  { submitted: 500, received: 1500, psv: 5000, committee: 3000 },
  'estimated',
  'https://www.panelist.example/methodology#stage-budgets',
  VERIFIED,
  'Primary source verification is the long pole and the committee is the lumpy one, because a '
  + 'committee meets on a calendar rather than on demand. The split is ours; the total window '
  + 'is the payer-published p50/p90.',
);

/** Approval to contract-in-hand. Separate from credentialing, because it is a separate fact. */
export const CONTRACT_SENT_LAG_DAYS: Cited<{ readonly p50: number; readonly p90: number }> = cited(
  { p50: 10, p90: 30 }, 'estimated',
  'https://www.panelist.example/methodology#contracting',
  VERIFIED,
  'Being credentialed does not put a contract in your hands. This is the wait for the packet.',
);

/** Contract in hand to fully executed (both signatures). */
export const CONTRACT_EXECUTION_LAG_DAYS: Cited<{ readonly p50: number; readonly p90: number }> =
  cited(
    { p50: 21, p90: 45 }, 'estimated',
    'https://www.panelist.example/methodology#contracting',
    VERIFIED,
    'You countersign in an afternoon. The payer countersignature is the part you wait on.',
  );

/**
 * Roster load to the first date of service you can actually bill. Not a payer property — it is
 * how long it takes a practice to schedule and hold the first covered session.
 */
export const FIRST_BILLABLE_SESSION_LAG_DAYS: Cited<number> = cited(
  7, 'estimated',
  'https://www.panelist.example/methodology#first-dollar',
  VERIFIED,
  'One scheduling cycle between "you are loaded" and "a covered session has happened".',
);

/** Clean-claim submission to money in the account. */
export const CLEAN_CLAIM_PAYMENT_LAG_DAYS: Cited<{ readonly p50: number; readonly p90: number }> =
  cited(
    { p50: 21, p90: 45 }, 'estimated',
    'https://www.panelist.example/methodology#first-dollar',
    VERIFIED,
    'A clean electronic claim on a loaded roster. Every denial resets this clock.',
  );

/**
 * A file sitting in one state this many multiples of its p50 is the one worth a phone call
 * today. Stored in TENTHS so the comparison stays integer: 30 tenths = 3.0x.
 */
export const STALL_MULTIPLE_TENTHS: Cited<number> = cited(
  30, 'estimated',
  'https://www.panelist.example/methodology#stalls',
  VERIFIED,
  'Three times the median for that state. Past p90 is late; three times p50 is stuck.',
);

/* ────────────────────────────── follow-up cadence ────────────────────────────── */

export type FollowUpStep = {
  readonly dayAfterSubmission: number;
  readonly channel: EvidenceChannel;
  readonly purpose: string;
};

/**
 * The cadence. It is deliberately unglamorous: this IS the labour being sold, and the log of
 * having done it on day 14, 28 and 42 is what an escalation rests on.
 */
export const FOLLOW_UP_CADENCE: Cited<readonly FollowUpStep[]> = cited(
  [
    { dayAfterSubmission: 14, channel: 'payer_portal', purpose: 'Confirm the application was received and ask for a reference number.' },
    { dayAfterSubmission: 28, channel: 'rep_call', purpose: 'Ask which state the file is in and what is outstanding.' },
    { dayAfterSubmission: 42, channel: 'email', purpose: 'Ask in writing for the committee date and the name of the analyst.' },
    { dayAfterSubmission: 56, channel: 'rep_call', purpose: 'Escalate to a supervisor, citing the two prior contacts.' },
    { dayAfterSubmission: 70, channel: 'email', purpose: 'Written escalation citing the payer published processing window.' },
  ],
  'estimated',
  'https://www.panelist.example/methodology#follow-up',
  VERIFIED,
  'A two-week first touch, then a fortnightly cadence. Earlier than fourteen days and there is '
  + 'nothing to tell you; later and a missing-document request has already been sitting.',
);

export const FOLLOW_UP_IS_DRAFTED_NOT_SENT =
  'Panelist drafts the message and records the contact. A person sends it, and a person writes '
  + 'down what came back.';

/* ────────────────────────────── required documents ────────────────────────────── */

/**
 * What each application route asks for. DEA and CDS are deliberately ABSENT from every entry:
 * they apply only to prescribers, and are added per provider, never per route.
 */
export const REQUIRED_DOCUMENTS_BY_ROUTE: Cited<
  Readonly<Record<ApplicationRoute, readonly DocumentKind[]>>
> = cited(
  {
    pecos_855i: ['license', 'w9', 'npi_confirmation'],
    caqh_linked: ['license', 'malpractice_coi', 'w9', 'caqh_attestation'],
    caqh_plus_supplement: ['license', 'malpractice_coi', 'w9', 'caqh_attestation', 'cv'],
    payer_portal: ['license', 'malpractice_coi', 'w9', 'cv'],
    portal_plus_pdf: ['license', 'malpractice_coi', 'w9', 'cv', 'diploma'],
    state_portal_plus_mco: ['license', 'malpractice_coi', 'w9', 'cv'],
    delegated_roster: ['license', 'malpractice_coi'],
  },
  'estimated',
  'https://www.panelist.example/methodology#required-documents',
  VERIFIED,
  'Modelled on the archetype packets. DEA and CDS appear on no route: they apply to '
  + 'prescribers only and are asked for per provider.',
);

export const DOCUMENT_KIND_LABEL: Readonly<Record<DocumentKind, string>> = {
  license: 'State licence',
  malpractice_coi: 'Malpractice certificate of insurance',
  dea_registration: 'DEA registration',
  cds_registration: 'State controlled dangerous substances registration',
  w9: 'W-9',
  caqh_attestation: 'CAQH attestation',
  board_certification: 'Board certification',
  diploma: 'Diploma',
  cv: 'Curriculum vitae',
  npi_confirmation: 'NPI confirmation',
  medicare_approval_letter: 'Medicare approval letter',
  contract: 'Contract',
  roster_file: 'Roster file',
  eob: 'Explanation of benefits',
  era_835: 'Electronic remittance (835)',
  welcome_letter: 'Welcome letter',
  other: 'Other document',
};

/** The CAQH sections a payer will not proceed without. */
export const REQUIRED_CAQH_SECTIONS: Cited<readonly string[]> = cited(
  [
    'personal', 'education', 'work_history', 'malpractice_insurance',
    'practice_locations', 'disclosure', 'authorization', 'attestation',
  ],
  'published',
  'https://proview.caqh.org/',
  VERIFIED,
  'A profile missing any of these is not "in progress" to a payer; it is unusable.',
);

/* ────────────────────────────── blocker effort ranking ────────────────────────────── */

/**
 * Cheapest unblock first. A readiness screen that reports a percentage tells you nothing you
 * can act on this afternoon; an ordered list whose first entry is a checkbox does.
 * Rank 1 is minutes, rank 5 is weeks and may not be in your control at all.
 */
export const BLOCKER_EFFORT_LABEL: Readonly<Record<number, string>> = {
  1: 'Minutes, on your own',
  2: 'An hour, on your own',
  3: 'A day, needs a third party',
  4: 'A week, needs the payer',
  5: 'Weeks, and may not be yours to fix',
};

export const CAQH_AUTHORIZATION_IS_THE_COMMON_SILENT_STALL =
  'Authorizing a plan to see your CAQH profile is opt-in for that plan specifically. It is the '
  + 'single most common cause of an application that sits untouched for months, because nothing '
  + 'anywhere tells you it happened.';

export const DEA_IS_PRESCRIBERS_ONLY =
  'DEA and state CDS registrations apply to prescribers only. An LCSW, LMFT, LPC, LMHC or a '
  + 'non-prescribing psychologist is never asked for one, and Panelist never renders the field.';

export const EFFECTIVE_DATE_RULE_TEXT =
  'The effective date is the LATER of contract execution and committee approval. Then the '
  + 'roster still has to load, and until it does a clean claim can still come back denied.';

export const SUBSTAGE_IS_INFERRED_TEXT =
  'No payer publishes where inside its review your file is sitting. The state shown here is '
  + 'estimated from elapsed time against that payer published median, and is labelled as an '
  + 'estimate wherever it appears.';

export const PANEL_CLOSURE_IS_A_SUSPICION_TEXT =
  'This packet documents a SUSPECTED closed panel. Whether a panel is closed for a given plan, '
  + 'state and specialty is published by nobody, and a representative saying so on the phone is '
  + 'never confirming on its own. Nothing here asserts the panel is closed.';
