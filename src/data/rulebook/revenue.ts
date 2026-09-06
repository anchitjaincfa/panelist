/**
 * A3 — revenue-side rulebook constants.
 *
 * The rule that shapes this whole file: **Medicare's numbers are public and statutory;
 * commercial rates are not published by anyone.** So every Medicare figure here carries a
 * statutory or published provenance, and every commercial figure is an `estimated` default
 * that the user is expected to replace with the number on their own contract. A commercial
 * rate is never presented as a fact about a plan.
 */
import type { LicenseType, Modifier, PlaceOfService, WriteOffReason } from '../../core/events';
import type { PayerId } from '../../core/ids';
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

/* ────────────────────────────── contracted rates ────────────────────────────── */

/**
 * Commercial contracted rate as a percentage OF THE MEDICARE ALLOWED for the same code and
 * the same license level, in integer basis points.
 *
 * These are NOT published numbers and they are NOT claims about any real company. They are
 * starting points so the sandbox has something to compute with, and every screen that uses one
 * renders it with the assumption marker and a link to change it.
 */
export const COMMERCIAL_RATE_DEFAULT_BP: Cited<Readonly<Record<PayerId, number>>> = cited(
  {
    mcr: 10000,
    nbh: 10500,
    cbh: 9500,
    mrd: 10000,
    smb: 11000,
    evc: 9000,
    okm: 8500,
  },
  'estimated',
  'https://www.panelist.example/methodology#commercial-rates',
  VERIFIED,
  'A commercial contracted rate lives in a contract nobody publishes. These defaults exist so '
  + 'the model has a starting point; replace each one with the number on your own fee schedule. '
  + 'Medicare is 10000 bp here because Medicare IS the base.',
);

export function commercialRateDefaultBp(payerId: string): number | null {
  const table: Readonly<Record<string, number>> = COMMERCIAL_RATE_DEFAULT_BP.value;
  const v = table[payerId];
  return v === undefined ? null : v;
}

/**
 * Medicare Part B coinsurance after the deductible. Statutory, 20%, stored in basis points.
 * Commercial cost sharing is plan design and is NOT knowable from outside the plan.
 */
export const MEDICARE_PART_B_COINSURANCE_BP: Cited<number> = cited(
  2000, 'statutory',
  'https://www.ssa.gov/OP_Home/ssact/title18/1833.htm',
  VERIFIED,
  'Twenty per cent of the approved amount after the Part B deductible.',
);

/**
 * The assumption keys a user can set to change cost sharing on a projection. An unset key
 * stays UNKNOWN for a commercial plan — it never silently becomes zero.
 */
export const COINSURANCE_ASSUMPTION_PREFIX = 'plan.coinsuranceBp.';
export const DEDUCTIBLE_ASSUMPTION_PREFIX = 'plan.remainingDeductibleCents.';
export const COPAY_ASSUMPTION_PREFIX = 'plan.copayCents.';
export const TIMELY_FILING_ASSUMPTION_PREFIX = 'timelyFiling.days.';
export const APPEAL_WINDOW_ASSUMPTION_PREFIX = 'appealWindow.days.';

/**
 * The own-contract rate for 90837. CONTRACT §5.13: a USER-OWNED ASSUMPTION with a
 * Medicare-derived default. Invariant I22 ties this key to the contracted allowed the ledger
 * shows for the same payer, product and code — one number, one source.
 */
export const OWN_RATE_90837_ASSUMPTION_KEY = 'own.rate.90837';

/**
 * The license level assumed when no provider record carries one.
 *
 * A rate cannot be computed without it — Medicare pays LCSW / LMFT / LPC / LMHC at 7500 bp of
 * the physician fee schedule and psychologists at 10000 bp — so the master's-level
 * differential is assumed and the resulting number is marked as an assumption everywhere it
 * appears. It is never presented as a fact about anybody's credential. The Independence
 * Analyzer assumes the same thing from the same constant, which is what keeps invariant I22
 * from comparing two different guesses.
 */
export const ASSUMED_LICENSE_TYPE: Cited<LicenseType> = cited(
  'LMFT', 'estimated',
  'https://www.panelist.example/methodology#license-differential',
  VERIFIED,
  'No license type is on file, so the master\u2019s-level Medicare differential is assumed. '
  + 'Set the clinician\u2019s license type and every rate on this screen moves with it.',
);

/* ────────────────────────────── AR aging ────────────────────────────── */

export type ArBucketDefinition = {
  readonly key: string;
  readonly label: string;
  readonly minDays: number;
  /** Inclusive upper bound; `null` means open-ended. */
  readonly maxDays: number | null;
};

export const AR_AGING_BUCKETS: Cited<readonly ArBucketDefinition[]> = cited(
  [
    { key: 'b0_30', label: '0-30 days', minDays: 0, maxDays: 30 },
    { key: 'b31_60', label: '31-60 days', minDays: 31, maxDays: 60 },
    { key: 'b61_90', label: '61-90 days', minDays: 61, maxDays: 90 },
    { key: 'b91_120', label: '91-120 days', minDays: 91, maxDays: 120 },
    { key: 'b120_plus', label: 'over 120 days', minDays: 121, maxDays: null },
  ],
  'published',
  'https://www.panelist.example/methodology#ar-aging',
  VERIFIED,
  'The conventional thirty-day ladder. Age is measured from the date of service, which is the '
  + 'measure a behavioural-health practice actually feels; measuring from the submission date '
  + 'hides the days a claim sat unbilled.',
);

/** The window over which charges are counted for the days-in-AR ratio. */
export const DAYS_IN_AR_WINDOW_DAYS: Cited<number> = cited(
  90, 'published',
  'https://www.panelist.example/methodology#ar-aging',
  VERIFIED,
  'Ending AR divided by average daily charges over the trailing ninety days. A shorter window '
  + 'on a small panel swings wildly on one cancelled session.',
);

/* ────────────────────────────── coding and claim display ────────────────────────────── */

export const PLACE_OF_SERVICE_LABELS: Cited<Readonly<Record<PlaceOfService, string>>> = cited(
  {
    '02': 'Telehealth, not the patient’s home',
    '10': 'Telehealth, patient’s home',
    '11': 'Office',
    '12': 'Home',
    '49': 'Independent clinic',
    '53': 'Community mental health centre',
    '99': 'Other',
  },
  'published',
  'https://www.cms.gov/medicare/coding-billing/place-of-service-codes',
  VERIFIED,
  'POS 02 is telehealth somewhere other than the home; POS 10 is the patient’s home. They '
  + 'are not interchangeable and some plans price them differently.',
);

export function placeOfServiceLabel(pos: string): string {
  const table: Readonly<Record<string, string>> = PLACE_OF_SERVICE_LABELS.value;
  return table[pos] ?? pos;
}

export const MODIFIER_LABELS: Cited<Readonly<Record<Modifier, string>>> = cited(
  {
    '95': 'Synchronous telehealth',
    GT: 'Interactive telecommunications (retired for Medicare Part B)',
    HO: 'Master’s degree level',
    HN: 'Bachelor’s degree level',
    AH: 'Clinical psychologist',
    AJ: 'Clinical social worker',
    AF: 'Specialty physician',
    '59': 'Distinct procedural service',
    '25': 'Significant, separately identifiable service',
  },
  'published',
  'https://www.ama-assn.org/practice-management/cpt',
  VERIFIED,
  'Modifier 95 is the current telehealth modifier. GT is retired for Medicare Part B.',
);

export function modifierLabel(m: string): string {
  const table: Readonly<Record<string, string>> = MODIFIER_LABELS.value;
  return table[m] ?? m;
}

export const WRITE_OFF_REASON_LABELS: Readonly<Record<WriteOffReason, string>> = {
  timely_filing_expired: 'Timely filing expired',
  contractual_adjustment: 'Contractual adjustment',
  uncollectible: 'Uncollectible',
  appeal_exhausted: 'Appeal exhausted',
  duplicate: 'Duplicate',
  administrative_error: 'Administrative error',
  other: 'Other',
};

/**
 * There is no mechanism to bill extra time on a long psychotherapy session: 99354 and 99355
 * were deleted 1 Jan 2023 and 99417 cannot attach to psychotherapy codes.
 */
export const LONG_SESSION_NOTE: Cited<string> = cited(
  'A ninety-minute session and a fifty-five-minute session are both 90837, and both pay the '
  + 'same. The prolonged-service codes 99354 and 99355 were deleted on 1 January 2023, and '
  + '99417 cannot attach to a psychotherapy code, so there is nothing left to add for the '
  + 'extra thirty-five minutes.',
  'published',
  'https://www.ama-assn.org/practice-management/cpt',
  VERIFIED,
  'Worth knowing before you build a schedule around long sessions.',
);

export const GROUP_NOT_TIME_BASED_NOTE: Cited<string> = cited(
  'Group psychotherapy, 90853, is not time based. A forty-five-minute group and a ninety-minute '
  + 'group are billed and paid identically.',
  'published',
  'https://www.ama-assn.org/practice-management/cpt',
  VERIFIED,
  null,
);

/* ────────────────────────────── exposure copy ────────────────────────────── */

/**
 * What Panelist will and will not do on the retro / hold screen.
 *
 * It tracks money, deadlines and consequences. It does not tell anyone how to code a claim,
 * whose number to put in the rendering box, or how to reclassify a balance. Incident-to has
 * substantive conditions that have to be true AT THE TIME OF THE SESSION, and no software can
 * make them true afterwards.
 */
export const NO_BILLING_INSTRUCTIONS_NOTICE =
  'Panelist shows exposure, deadlines and the consequence of each option. It does not tell you '
  + 'how to bill. Supervision and incident-to arrangements have conditions that have to be true '
  + 'at the time of the session, and nothing can make them true after the fact. Take coding '
  + 'questions to your biller or your payer representative.';

export const RETRO_EXPOSURE_NOTICE =
  'These are sessions rendered before the date the plan considers you effective. The money is '
  + 'not necessarily lost, and it is not necessarily collectible either. What is certain is the '
  + 'clock: every day a claim is held is a day off the filing window.';
