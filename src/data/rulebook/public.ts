/**
 * A7 — `public` domain rulebook: the free readiness check, the shared-link bounds, and the
 * sandbox calendar.
 *
 * Every requirement below is a REAL rule with a citation. The readiness check is not a quiz
 * with an authored score: each requirement is a predicate over the answers the visitor gave,
 * and an unanswered requirement stays UNKNOWN rather than becoming a pass or a fail.
 *
 * This module imports `core/` types and `./cited` only, so it is reachable from every layer.
 */
import type { AssumptionValue, LicenseType } from '../../core/events';
import { PRESCRIBER_LICENSE_TYPES } from '../../core/events';
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

/* ────────────────────────────── shared-link bounds ──────────────────────────────
 * SPEC 3. A shared link must never brick the app: over any of these, the reader shows a
 * bounded, explained, recoverable screen.
 * ───────────────────────────────────────────────────────────────────────────────── */

export const MAX_ENCODED_BYTES = 65536;
export const MAX_DECOMPRESSED_BYTES = 262144;
export const MAX_EVENTS = 500;
export const MAX_ADVANCED_DAYS = 730;

/** The clock jumps offered in the demo. Credentialing takes 90–150 days; +1 alone is useless. */
export const CLOCK_JUMPS: readonly number[] = [1, 7, 30];

/* ────────────────────────────── readiness requirements ────────────────────────────── */

export type ReadinessAnswerKind = 'bool' | 'choice';

export type ReadinessChoice = { readonly value: string; readonly label: string };

/**
 * `blocker`  — a payer will not process the application without it.
 * `caution`  — it will process, and this is where it silently stalls or is later clawed back.
 * `context`  — it changes what the rest of the check means; never pass/fail on its own.
 */
export type ReadinessWeight = 'blocker' | 'caution' | 'context';

export type ReadinessRequirement = {
  readonly key: string;
  readonly prompt: string;
  readonly kind: ReadinessAnswerKind;
  readonly choices: readonly ReadinessChoice[];
  readonly weight: ReadinessWeight;
  /** The answer that satisfies the requirement. For `choice`, any value in this list. */
  readonly satisfiedBy: readonly string[];
  /** Shown when the requirement is NOT satisfied. Says what to do, never what to bill. */
  readonly ifUnmet: string;
  /** Shown when it is satisfied. One line, factual. */
  readonly ifMet: string;
  readonly citation: Cited<string>;
  /**
   * Only asked when this predicate holds. DEA/CDS applies to PRESCRIBERS ONLY — asking an
   * LCSW for a DEA number is instantly wrong to a domain reader.
   */
  readonly appliesWhen: 'always' | 'prescriber_only';
};

const NPPES = 'https://nppes.cms.hhs.gov/';
const CAQH = 'https://proview.caqh.org/';
const NCQA = 'https://www.ncqa.org/programs/health-plans/credentialing/';
const CMS_MFT = 'https://www.cms.gov/medicare/enrollment-renewal/providers-suppliers';
const DEA = 'https://www.deadiversion.usdoj.gov/';

export const READINESS_REQUIREMENTS: readonly ReadinessRequirement[] = [
  {
    key: 'individualNpi',
    prompt: 'Do you have an individual (Type 1) NPI in your own name?',
    kind: 'bool',
    choices: [],
    weight: 'blocker',
    satisfiedBy: ['true'],
    ifUnmet:
      'Every application asks for a Type 1 NPI before anything else. Registering one in NPPES '
      + 'is free and is the first step that is entirely within your control.',
    ifMet: 'A Type 1 NPI is the identity every application is filed under.',
    citation: cited(
      'NPPES issues the individual (Type 1) NPI. It is free, permanent and portable.',
      'statutory', NPPES, VERIFIED,
      'A Type 2 NPI is the organisation NPI and is a separate registration.',
    ),
    appliesWhen: 'always',
  },
  {
    key: 'contractingTin',
    prompt: 'Whose tax ID will the contract be written under?',
    kind: 'choice',
    choices: [
      { value: 'own_ein', label: 'My own EIN' },
      { value: 'own_ssn', label: 'My own SSN' },
      { value: 'platform_tin', label: "A platform's tax ID" },
      { value: 'undecided', label: 'Not decided yet' },
    ],
    weight: 'context',
    satisfiedBy: ['own_ein', 'own_ssn'],
    ifUnmet:
      'A contract written under someone else’s tax ID is their contract. That is a real option '
      + 'with real advantages, but it is the thing this sandbox exists to price — including '
      + 'what happens to your existing clients’ coverage if you later leave.',
    ifMet: 'The contract, the rate and the client relationship stay with you.',
    citation: cited(
      'Enrollment under a group contract adds the clinician to the group’s contracts, not to '
      + 'their own.',
      'published', 'https://growtherapy.com/', VERIFIED,
      'Tier A. The platform’s own published description of its enrollment model.',
    ),
    appliesWhen: 'always',
  },
  {
    key: 'licenseType',
    prompt: 'What licence do you hold?',
    kind: 'choice',
    choices: [
      { value: 'LCSW', label: 'LCSW' },
      { value: 'LMFT', label: 'LMFT' },
      { value: 'LPC', label: 'LPC' },
      { value: 'LMHC', label: 'LMHC' },
      { value: 'PsyD', label: 'PsyD' },
      { value: 'PhD', label: 'PhD' },
      { value: 'PMHNP', label: 'PMHNP' },
      { value: 'MD', label: 'MD or DO' },
    ],
    weight: 'context',
    satisfiedBy: ['LCSW', 'LMFT', 'LPC', 'LMHC', 'PsyD', 'PhD', 'PMHNP', 'MD'],
    ifUnmet: 'The licence decides the Medicare rate and which documents a payer will ask for.',
    ifMet: 'The licence decides the Medicare rate and which documents a payer will ask for.',
    citation: cited(
      'LCSWs and, since 1 January 2024, LMFTs and mental health counsellors are paid at 75% of '
      + 'the physician fee schedule; psychologists at 100%.',
      'statutory', CMS_MFT, VERIFIED,
      'Social Security Act §1833(a)(1)(F).',
    ),
    appliesWhen: 'always',
  },
  {
    key: 'licenseCurrent',
    prompt: 'Is that licence current, in the state you practise in, and unrestricted?',
    kind: 'bool',
    choices: [],
    weight: 'blocker',
    satisfiedBy: ['true'],
    ifUnmet:
      'A licence that is lapsed, out of state or restricted stops the application at intake. '
      + 'Nothing downstream matters until it is resolved.',
    ifMet: 'Intake will clear on licensure.',
    citation: cited(
      'Primary source verification of an active, unrestricted licence is a credentialing '
      + 'requirement, not a formality.',
      'published', NCQA, VERIFIED, null,
    ),
    appliesWhen: 'always',
  },
  {
    key: 'caqhProfile',
    prompt: 'Do you have a CAQH ProView profile?',
    kind: 'bool',
    choices: [],
    weight: 'blocker',
    satisfiedBy: ['true'],
    ifUnmet:
      'Most commercial applications are a CAQH lookup with a supplement attached. Without the '
      + 'profile there is nothing for the payer to pull.',
    ifMet: 'The CAQH Provider ID is permanent and portable — it follows you between practices.',
    citation: cited(
      'CAQH ProView is the shared credentialing profile most commercial payers read from.',
      'published', CAQH, VERIFIED, null,
    ),
    appliesWhen: 'always',
  },
  {
    key: 'caqhAttestation',
    prompt: 'Have you re-attested that profile within the last 120 days?',
    kind: 'bool',
    choices: [],
    weight: 'caution',
    satisfiedBy: ['true'],
    ifUnmet:
      'A lapsed attestation blocks new applications and can trigger denials at payers you are '
      + 'already contracted with. Nothing warns you at the moment it lapses.',
    ifMet: 'The attestation clock runs for 120 days from the last attestation, not from renewal.',
    citation: cited(
      'The CAQH profile must be re-attested every 120 days.',
      'published', CAQH, VERIFIED, null,
    ),
    appliesWhen: 'always',
  },
  {
    key: 'caqhAuthorization',
    prompt: 'Have you authorised each payer, individually, to see that profile?',
    kind: 'bool',
    choices: [],
    weight: 'caution',
    satisfiedBy: ['true'],
    ifUnmet:
      'Authorisation inside CAQH is opt-in per plan. An application can sit untouched for '
      + 'months because one payer was never authorised, and nothing tells you that is why.',
    ifMet: 'Every payer you apply to can read the profile.',
    citation: cited(
      'Authorising a payer to view your CAQH profile is opt-in, per plan.',
      'published', CAQH, VERIFIED,
      'The single most common cause of a silently stalled application.',
    ),
    appliesWhen: 'always',
  },
  {
    key: 'malpractice',
    prompt: 'Does your malpractice certificate show at least $1M per occurrence and $3M aggregate?',
    kind: 'bool',
    choices: [],
    weight: 'blocker',
    satisfiedBy: ['true'],
    ifUnmet:
      'Below the market-standard minimum the packet is returned rather than reviewed. Your '
      + 'carrier can usually raise the limits and reissue the certificate the same week.',
    ifMet: 'The certificate meets the market-standard behavioural-health minimum.',
    citation: cited(
      'Market-standard minimum for behavioural health is $1M per occurrence / $3M aggregate.',
      'published', NCQA, VERIFIED, null,
    ),
    appliesWhen: 'always',
  },
  {
    key: 'workHistory',
    prompt:
      'Is your work history continuous since professional school, with a written explanation '
      + 'for every gap longer than 30 days?',
    kind: 'bool',
    choices: [],
    weight: 'caution',
    satisfiedBy: ['true'],
    ifUnmet:
      'An unexplained gap is the most common reason a packet comes back as "lacks information" '
      + 'weeks after you thought it was in review. Write the explanations before you file.',
    ifMet: 'The history will not generate an information request on its own.',
    citation: cited(
      'Work history must be continuous since professional school; any gap longer than 30 days '
      + 'needs a written explanation.',
      'published', NCQA, VERIFIED, null,
    ),
    appliesWhen: 'always',
  },
  {
    key: 'deaRegistration',
    prompt: 'Is your DEA registration current in the state you practise in?',
    kind: 'bool',
    choices: [],
    weight: 'blocker',
    satisfiedBy: ['true'],
    ifUnmet:
      'A prescriber packet is not complete without a current DEA registration for the practice '
      + 'state, and some states add a separate controlled-substance registration.',
    ifMet: 'The prescriber packet is complete on registration.',
    citation: cited(
      'DEA and state controlled-substance registration apply to prescribers only.',
      'statutory', DEA, VERIFIED,
      'Never asked of an LCSW, LMFT, LPC, LMHC or a non-prescribing psychologist.',
    ),
    appliesWhen: 'prescriber_only',
  },
];

export const READINESS_QUESTION_KEYS: readonly string[] =
  READINESS_REQUIREMENTS.map((r) => r.key);

export function isReadinessQuestionKey(key: string): boolean {
  return READINESS_QUESTION_KEYS.includes(key);
}

export function readinessRequirement(key: string): ReadinessRequirement | null {
  for (const r of READINESS_REQUIREMENTS) {
    if (r.key === key) return r;
  }
  return null;
}

/** A licence answer is a prescriber licence only if it is one of the two prescribing types. */
export function isPrescriberAnswer(licenseAnswer: string | null): boolean {
  if (licenseAnswer === null) return false;
  for (const t of PRESCRIBER_LICENSE_TYPES) {
    const s: string = t;
    if (s === licenseAnswer) return true;
  }
  return false;
}

export function isLicenseType(s: string): s is LicenseType {
  return (
    s === 'LCSW' || s === 'LMFT' || s === 'LPC' || s === 'LMHC'
    || s === 'PsyD' || s === 'PhD' || s === 'PMHNP' || s === 'MD'
  );
}

/**
 * The verified market claim. The unverified therapist-count figure that circulates alongside
 * it has no primary source and does not appear in this product.
 */
export const PROVIDER_DENSITY_GROWTH: Cited<string> = cited(
  'Mental-health providers per 100,000 people rose from 230.5 to 362.6 — 57% — between '
  + 'September 2018 and September 2025.',
  'published', 'https://www.americashealthrankings.org/', VERIFIED,
  'NPI-registration based. It counts registrations, not active practice or panel '
  + 'participation.',
);

/* ────────────────────────────── the sandbox calendar ──────────────────────────────
 * Day 0 is 2026-01-05, a Monday, so business-day arithmetic reads sensibly. This table is a
 * COMPILED PROJECTION of `engine/dates.ts`, not a second implementation: `src/test/public/
 * calendar.test.ts` regenerates every entry from `addDays`/`toIso` and asserts equality, so a
 * drift between the two is a failing test rather than a wrong date on screen.
 *
 * It exists because the shared-link bound is 730 advanced days and the clock readout must be
 * correct without any layer above `engine/` performing date arithmetic.
 * ─────────────────────────────────────────────────────────────────────────────────── */

export const SANDBOX_START_ISO = '2026-01-05';

export const SANDBOX_CALENDAR: readonly string[] = [
  '2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-10', '2026-01-11', '2026-01-12',
  '2026-01-13', '2026-01-14', '2026-01-15', '2026-01-16', '2026-01-17', '2026-01-18', '2026-01-19', '2026-01-20',
  '2026-01-21', '2026-01-22', '2026-01-23', '2026-01-24', '2026-01-25', '2026-01-26', '2026-01-27', '2026-01-28',
  '2026-01-29', '2026-01-30', '2026-01-31', '2026-02-01', '2026-02-02', '2026-02-03', '2026-02-04', '2026-02-05',
  '2026-02-06', '2026-02-07', '2026-02-08', '2026-02-09', '2026-02-10', '2026-02-11', '2026-02-12', '2026-02-13',
  '2026-02-14', '2026-02-15', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-21',
  '2026-02-22', '2026-02-23', '2026-02-24', '2026-02-25', '2026-02-26', '2026-02-27', '2026-02-28', '2026-03-01',
  '2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09',
  '2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13', '2026-03-14', '2026-03-15', '2026-03-16', '2026-03-17',
  '2026-03-18', '2026-03-19', '2026-03-20', '2026-03-21', '2026-03-22', '2026-03-23', '2026-03-24', '2026-03-25',
  '2026-03-26', '2026-03-27', '2026-03-28', '2026-03-29', '2026-03-30', '2026-03-31', '2026-04-01', '2026-04-02',
  '2026-04-03', '2026-04-04', '2026-04-05', '2026-04-06', '2026-04-07', '2026-04-08', '2026-04-09', '2026-04-10',
  '2026-04-11', '2026-04-12', '2026-04-13', '2026-04-14', '2026-04-15', '2026-04-16', '2026-04-17', '2026-04-18',
  '2026-04-19', '2026-04-20', '2026-04-21', '2026-04-22', '2026-04-23', '2026-04-24', '2026-04-25', '2026-04-26',
  '2026-04-27', '2026-04-28', '2026-04-29', '2026-04-30', '2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04',
  '2026-05-05', '2026-05-06', '2026-05-07', '2026-05-08', '2026-05-09', '2026-05-10', '2026-05-11', '2026-05-12',
  '2026-05-13', '2026-05-14', '2026-05-15', '2026-05-16', '2026-05-17', '2026-05-18', '2026-05-19', '2026-05-20',
  '2026-05-21', '2026-05-22', '2026-05-23', '2026-05-24', '2026-05-25', '2026-05-26', '2026-05-27', '2026-05-28',
  '2026-05-29', '2026-05-30', '2026-05-31', '2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05',
  '2026-06-06', '2026-06-07', '2026-06-08', '2026-06-09', '2026-06-10', '2026-06-11', '2026-06-12', '2026-06-13',
  '2026-06-14', '2026-06-15', '2026-06-16', '2026-06-17', '2026-06-18', '2026-06-19', '2026-06-20', '2026-06-21',
  '2026-06-22', '2026-06-23', '2026-06-24', '2026-06-25', '2026-06-26', '2026-06-27', '2026-06-28', '2026-06-29',
  '2026-06-30', '2026-07-01', '2026-07-02', '2026-07-03', '2026-07-04', '2026-07-05', '2026-07-06', '2026-07-07',
  '2026-07-08', '2026-07-09', '2026-07-10', '2026-07-11', '2026-07-12', '2026-07-13', '2026-07-14', '2026-07-15',
  '2026-07-16', '2026-07-17', '2026-07-18', '2026-07-19', '2026-07-20', '2026-07-21', '2026-07-22', '2026-07-23',
  '2026-07-24', '2026-07-25', '2026-07-26', '2026-07-27', '2026-07-28', '2026-07-29', '2026-07-30', '2026-07-31',
  '2026-08-01', '2026-08-02', '2026-08-03', '2026-08-04', '2026-08-05', '2026-08-06', '2026-08-07', '2026-08-08',
  '2026-08-09', '2026-08-10', '2026-08-11', '2026-08-12', '2026-08-13', '2026-08-14', '2026-08-15', '2026-08-16',
  '2026-08-17', '2026-08-18', '2026-08-19', '2026-08-20', '2026-08-21', '2026-08-22', '2026-08-23', '2026-08-24',
  '2026-08-25', '2026-08-26', '2026-08-27', '2026-08-28', '2026-08-29', '2026-08-30', '2026-08-31', '2026-09-01',
  '2026-09-02', '2026-09-03', '2026-09-04', '2026-09-05', '2026-09-06', '2026-09-07', '2026-09-08', '2026-09-09',
  '2026-09-10', '2026-09-11', '2026-09-12', '2026-09-13', '2026-09-14', '2026-09-15', '2026-09-16', '2026-09-17',
  '2026-09-18', '2026-09-19', '2026-09-20', '2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24', '2026-09-25',
  '2026-09-26', '2026-09-27', '2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03',
  '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11',
  '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18', '2026-10-19',
  '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27',
  '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04',
  '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12',
  '2026-11-13', '2026-11-14', '2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20',
  '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28',
  '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06',
  '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14',
  '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22',
  '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30',
  '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07',
  '2027-01-08', '2027-01-09', '2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15',
  '2027-01-16', '2027-01-17', '2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23',
  '2027-01-24', '2027-01-25', '2027-01-26', '2027-01-27', '2027-01-28', '2027-01-29', '2027-01-30', '2027-01-31',
  '2027-02-01', '2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-08',
  '2027-02-09', '2027-02-10', '2027-02-11', '2027-02-12', '2027-02-13', '2027-02-14', '2027-02-15', '2027-02-16',
  '2027-02-17', '2027-02-18', '2027-02-19', '2027-02-20', '2027-02-21', '2027-02-22', '2027-02-23', '2027-02-24',
  '2027-02-25', '2027-02-26', '2027-02-27', '2027-02-28', '2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04',
  '2027-03-05', '2027-03-06', '2027-03-07', '2027-03-08', '2027-03-09', '2027-03-10', '2027-03-11', '2027-03-12',
  '2027-03-13', '2027-03-14', '2027-03-15', '2027-03-16', '2027-03-17', '2027-03-18', '2027-03-19', '2027-03-20',
  '2027-03-21', '2027-03-22', '2027-03-23', '2027-03-24', '2027-03-25', '2027-03-26', '2027-03-27', '2027-03-28',
  '2027-03-29', '2027-03-30', '2027-03-31', '2027-04-01', '2027-04-02', '2027-04-03', '2027-04-04', '2027-04-05',
  '2027-04-06', '2027-04-07', '2027-04-08', '2027-04-09', '2027-04-10', '2027-04-11', '2027-04-12', '2027-04-13',
  '2027-04-14', '2027-04-15', '2027-04-16', '2027-04-17', '2027-04-18', '2027-04-19', '2027-04-20', '2027-04-21',
  '2027-04-22', '2027-04-23', '2027-04-24', '2027-04-25', '2027-04-26', '2027-04-27', '2027-04-28', '2027-04-29',
  '2027-04-30', '2027-05-01', '2027-05-02', '2027-05-03', '2027-05-04', '2027-05-05', '2027-05-06', '2027-05-07',
  '2027-05-08', '2027-05-09', '2027-05-10', '2027-05-11', '2027-05-12', '2027-05-13', '2027-05-14', '2027-05-15',
  '2027-05-16', '2027-05-17', '2027-05-18', '2027-05-19', '2027-05-20', '2027-05-21', '2027-05-22', '2027-05-23',
  '2027-05-24', '2027-05-25', '2027-05-26', '2027-05-27', '2027-05-28', '2027-05-29', '2027-05-30', '2027-05-31',
  '2027-06-01', '2027-06-02', '2027-06-03', '2027-06-04', '2027-06-05', '2027-06-06', '2027-06-07', '2027-06-08',
  '2027-06-09', '2027-06-10', '2027-06-11', '2027-06-12', '2027-06-13', '2027-06-14', '2027-06-15', '2027-06-16',
  '2027-06-17', '2027-06-18', '2027-06-19', '2027-06-20', '2027-06-21', '2027-06-22', '2027-06-23', '2027-06-24',
  '2027-06-25', '2027-06-26', '2027-06-27', '2027-06-28', '2027-06-29', '2027-06-30', '2027-07-01', '2027-07-02',
  '2027-07-03', '2027-07-04', '2027-07-05', '2027-07-06', '2027-07-07', '2027-07-08', '2027-07-09', '2027-07-10',
  '2027-07-11', '2027-07-12', '2027-07-13', '2027-07-14', '2027-07-15', '2027-07-16', '2027-07-17', '2027-07-18',
  '2027-07-19', '2027-07-20', '2027-07-21', '2027-07-22', '2027-07-23', '2027-07-24', '2027-07-25', '2027-07-26',
  '2027-07-27', '2027-07-28', '2027-07-29', '2027-07-30', '2027-07-31', '2027-08-01', '2027-08-02', '2027-08-03',
  '2027-08-04', '2027-08-05', '2027-08-06', '2027-08-07', '2027-08-08', '2027-08-09', '2027-08-10', '2027-08-11',
  '2027-08-12', '2027-08-13', '2027-08-14', '2027-08-15', '2027-08-16', '2027-08-17', '2027-08-18', '2027-08-19',
  '2027-08-20', '2027-08-21', '2027-08-22', '2027-08-23', '2027-08-24', '2027-08-25', '2027-08-26', '2027-08-27',
  '2027-08-28', '2027-08-29', '2027-08-30', '2027-08-31', '2027-09-01', '2027-09-02', '2027-09-03', '2027-09-04',
  '2027-09-05', '2027-09-06', '2027-09-07', '2027-09-08', '2027-09-09', '2027-09-10', '2027-09-11', '2027-09-12',
  '2027-09-13', '2027-09-14', '2027-09-15', '2027-09-16', '2027-09-17', '2027-09-18', '2027-09-19', '2027-09-20',
  '2027-09-21', '2027-09-22', '2027-09-23', '2027-09-24', '2027-09-25', '2027-09-26', '2027-09-27', '2027-09-28',
  '2027-09-29', '2027-09-30', '2027-10-01', '2027-10-02', '2027-10-03', '2027-10-04', '2027-10-05', '2027-10-06',
  '2027-10-07', '2027-10-08', '2027-10-09', '2027-10-10', '2027-10-11', '2027-10-12', '2027-10-13', '2027-10-14',
  '2027-10-15', '2027-10-16', '2027-10-17', '2027-10-18', '2027-10-19', '2027-10-20', '2027-10-21', '2027-10-22',
  '2027-10-23', '2027-10-24', '2027-10-25', '2027-10-26', '2027-10-27', '2027-10-28', '2027-10-29', '2027-10-30',
  '2027-10-31', '2027-11-01', '2027-11-02', '2027-11-03', '2027-11-04', '2027-11-05', '2027-11-06', '2027-11-07',
  '2027-11-08', '2027-11-09', '2027-11-10', '2027-11-11', '2027-11-12', '2027-11-13', '2027-11-14', '2027-11-15',
  '2027-11-16', '2027-11-17', '2027-11-18', '2027-11-19', '2027-11-20', '2027-11-21', '2027-11-22', '2027-11-23',
  '2027-11-24', '2027-11-25', '2027-11-26', '2027-11-27', '2027-11-28', '2027-11-29', '2027-11-30', '2027-12-01',
  '2027-12-02', '2027-12-03', '2027-12-04', '2027-12-05', '2027-12-06', '2027-12-07', '2027-12-08', '2027-12-09',
  '2027-12-10', '2027-12-11', '2027-12-12', '2027-12-13', '2027-12-14', '2027-12-15', '2027-12-16', '2027-12-17',
  '2027-12-18', '2027-12-19', '2027-12-20', '2027-12-21', '2027-12-22', '2027-12-23', '2027-12-24', '2027-12-25',
  '2027-12-26', '2027-12-27', '2027-12-28', '2027-12-29', '2027-12-30', '2027-12-31', '2028-01-01', '2028-01-02',
  '2028-01-03', '2028-01-04', '2028-01-05',];

/** `'01'` -> `'Jan'`. A lookup, so no layer above engine needs month arithmetic. */
export const MONTH_ABBR_BY_MM: Readonly<Record<string, string>> = {
  '01': 'Jan', '02': 'Feb', '03': 'Mar', '04': 'Apr', '05': 'May', '06': 'Jun',
  '07': 'Jul', '08': 'Aug', '09': 'Sep', '10': 'Oct', '11': 'Nov', '12': 'Dec',
};

/** `'05'` -> `'5'`. A lookup, for the same reason. */
export const DAY_OF_MONTH_BY_DD: Readonly<Record<string, string>> = {
  '01': '1', '02': '2', '03': '3', '04': '4', '05': '5', '06': '6', '07': '7', '08': '8',
  '09': '9', '10': '10', '11': '11', '12': '12', '13': '13', '14': '14', '15': '15',
  '16': '16', '17': '17', '18': '18', '19': '19', '20': '20', '21': '21', '22': '22',
  '23': '23', '24': '24', '25': '25', '26': '26', '27': '27', '28': '28', '29': '29',
  '30': '30', '31': '31',
};

/* ────────────────────────────── verdicts ──────────────────────────────
 * Rule APPLICATION lives here, next to the rules and their citations, because it contains no
 * arithmetic at all — it is a predicate over a stored answer. `engine/public.ts` owns
 * everything countable or formattable that is built on top of it, and `view/public.ts` shapes
 * the same verdicts for the screen. There is exactly one implementation of "is this met".
 * ─────────────────────────────────────────────────────────────────────── */

/** `unknown` is a first-class verdict. An unanswered requirement is never a pass or a fail. */
export type ReadinessVerdict = 'met' | 'unmet' | 'unknown';

/** Normalise a stored answer to the string form the requirement table compares against. */
export function answerToString(v: AssumptionValue | undefined): string | null {
  if (v === undefined) return null;
  switch (v.t) {
    case 'bool': return v.b ? 'true' : 'false';
    case 'text': return v.s.length === 0 ? null : v.s;
    case 'unknown': return null;
    default: return null;
  }
}

export function verdictFor(
  req: ReadinessRequirement,
  answer: string | null,
): ReadinessVerdict {
  if (answer === null) return 'unknown';
  return req.satisfiedBy.includes(answer) ? 'met' : 'unmet';
}

/**
 * The requirements actually asked of THIS visitor. A DEA question is never rendered for a
 * non-prescribing licence, and never counted against one either.
 */
export function applicableRequirements(
  answers: Readonly<Record<string, AssumptionValue>>,
): readonly ReadinessRequirement[] {
  const licence = answerToString(answers['licenseType']);
  const prescriber = isPrescriberAnswer(licence);
  return READINESS_REQUIREMENTS.filter(
    (r) => r.appliesWhen === 'always' || prescriber,
  );
}

/**
 * The one-line summary of a readiness result.
 *
 * It lives here, beside the requirements, for the same reason `verdictFor` does: it is a
 * selection over list lengths with no arithmetic in it, and both `engine/public.ts` and
 * `view/public.ts` must say the same sentence. Two implementations of this sentence is exactly
 * the value-level seam bug that type checking does not catch.
 */
export function readinessHeadline(counts: {
  readonly blockers: number;
  readonly cautions: number;
  readonly unanswered: number;
  readonly met: number;
  readonly total: number;
}): string {
  if (counts.total === 0) return 'Nothing to check yet.';
  if (counts.met === 0 && counts.unanswered === counts.total) {
    return 'Answer the questions below and these published rules run against your answers.';
  }
  if (counts.blockers > 0) {
    return counts.blockers === 1
      ? 'One requirement will stop the packet at intake.'
      : `${String(counts.blockers)} requirements will stop the packet at intake.`;
  }
  if (counts.cautions > 0) {
    return counts.cautions === 1
      ? 'Nothing blocks a filing, but one thing is where applications stall silently.'
      : `Nothing blocks a filing, but ${String(counts.cautions)} things are where applications `
        + 'stall silently.';
  }
  if (counts.unanswered > 0) {
    return 'Nothing answered so far is blocking. Some questions are still open.';
  }
  return 'Everything on this list is in place. The remaining variable is the payer.';
}

/**
 * Where each compiled-in scenario has already advanced the clock to, in simulated days.
 *
 * A COMPILED PROJECTION of the reducer, exactly like `SANDBOX_CALENDAR`:
 * `src/test/public/scenarios.test.ts` reduces every fixture and asserts
 * `world(seed, events).meta.daysAdvanced` equals the value here. A drift is a failing test,
 * not a wrong day on screen.
 */
export const SCENARIO_BASELINE_DAYS: Readonly<Record<string, number>> = {
  'solo-lmft-tulsa': 60,
  'psyd-sacramento': 90,
  'denial-heavy-group': 107,
  'cold-start': 0,
};
