/**
 * Credentialing process rules — the ones that decide whether an application moves.
 */
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

/** A lapse blocks new applications and can trigger denials at existing payers. */
export const CAQH_ATTESTATION_DAYS: Cited<number> = cited(
  120, 'published',
  'https://proview.caqh.org/',
  VERIFIED,
  'The CAQH profile must be re-attested every 120 days. The CAQH Provider ID itself is '
  + 'permanent and portable.',
);

/** The single most common cause of a SILENTLY stalled application. */
export const CAQH_PAYER_AUTHORIZATION_IS_OPT_IN: Cited<boolean> = cited(
  true, 'published',
  'https://proview.caqh.org/',
  VERIFIED,
  'Authorizing a payer to see your CAQH profile is opt-in PER PLAN. An application can sit '
  + 'untouched for months because the payer was never authorized, and nothing tells you.',
);

export const WORK_HISTORY_GAP_DAYS: Cited<number> = cited(
  30, 'published',
  'https://www.ncqa.org/',
  VERIFIED,
  'Work history must be continuous since professional school. Any gap longer than 30 days '
  + 'needs a written explanation.',
);

export const RECREDENTIAL_MONTHS: Cited<number> = cited(
  36, 'published',
  'https://www.ncqa.org/programs/health-plans/credentialing/',
  VERIFIED,
  'NCQA recredentialing every 36 months, measured from the approval date.',
);

export const MALPRACTICE_MINIMUM_CENTS: Cited<{
  readonly perOccurrence: number; readonly aggregate: number;
}> = cited(
  { perOccurrence: 100000000, aggregate: 300000000 }, 'published',
  'https://www.ncqa.org/',
  VERIFIED,
  'Market-standard minimum for behavioural health: $1M per occurrence / $3M aggregate.',
);

/**
 * DEA/CDS applies ONLY to prescribers (PMHNP, psychiatrists) — never to LCSW/LMFT/LPC or
 * non-prescribing psychologists. A product that asks an LCSW for a DEA number is instantly
 * wrong to a domain reader.
 */
export const DEA_APPLIES_TO_PRESCRIBERS_ONLY: Cited<boolean> = cited(
  true, 'statutory',
  'https://www.deadiversion.usdoj.gov/',
  VERIFIED,
  'Never render a DEA or CDS field for a non-prescribing licence type.',
);

/**
 * Effective date is THE LATER OF contract execution or committee approval. A separate ROSTER
 * LOAD lag follows, during which claims can still deny.
 */
export const EFFECTIVE_DATE_IS_LATER_OF: Cited<readonly string[]> = cited(
  ['contract_execution', 'committee_approval'], 'published',
  'https://www.ncqa.org/',
  VERIFIED,
  'And then the roster still has to load. That window is invisible from outside and is where '
  + 'CO-B7 is born even when everything was approved on time.',
);

export const ROSTER_LOAD_LAG_DAYS: Cited<{ readonly p50: number; readonly p90: number }> = cited(
  { p50: 12, p90: 45 }, 'estimated',
  'https://www.panelist.example/methodology#roster-load',
  VERIFIED,
  'A design parameter. The lag is real; the specific distribution is ours.',
);

/**
 * Group membership is NOT automatic linkage. For a non-delegated payer, adding a clinician to
 * the group still requires individual credentialing. Delegation status is a first-class field.
 */
export const GROUP_IS_NOT_AUTOMATIC_LINKAGE: Cited<boolean> = cited(
  true, 'published',
  'https://www.ncqa.org/programs/health-plans/credentialing/',
  VERIFIED,
  null,
);
