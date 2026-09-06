/**
 * CAQH — the 13 sections, the fields each one holds, which plans read which field, and the
 * phrasing each plan wants a work-history gap written in.
 *
 * Everything here is a cited constant or a declared design parameter. Nothing is authored
 * output. The frozen `CaqhSection` union in `core/events.ts` carries ELEVEN codes; the CAQH
 * profile a human actually fills in has thirteen sections. The three with no code —
 * professional identifiers, credentialing contacts and references — are still modelled here
 * and their completeness is DERIVED from the record rather than marked by an operator event.
 * `storedSection` is the mapping; `null` means "no `CompleteCaqhSection` code exists".
 *
 * Two rules in this file are the ones a domain reader checks first:
 *  - DEA and CDS are PRESCRIBER-ONLY. `prescriberOnly: true` fields must never be rendered,
 *    requested or counted as missing for an LCSW, LMFT, LPC, LMHC or a non-prescribing
 *    psychologist.
 *  - The gap templates below format a reason the USER SUPPLIED. Panelist never infers why
 *    somebody was out of practice.
 */
import type { CaqhSection, DocumentKind, LicenseType } from '../../core/events';
import { PRESCRIBER_LICENSE_TYPES } from '../../core/events';
import type { PayerId } from '../../core/ids';
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

/* ────────────────────────────── sections ────────────────────────────── */

export type CaqhSectionKey =
  | 'personal' | 'professional_ids' | 'education' | 'training' | 'specialties'
  | 'practice_locations' | 'hospital_affiliations' | 'credentialing_contacts'
  | 'malpractice_insurance' | 'work_history' | 'references' | 'disclosure' | 'authorization';

export const CAQH_SECTION_KEYS: readonly CaqhSectionKey[] = [
  'personal', 'professional_ids', 'education', 'training', 'specialties',
  'practice_locations', 'hospital_affiliations', 'credentialing_contacts',
  'malpractice_insurance', 'work_history', 'references', 'disclosure', 'authorization',
];

/** Where a field's value comes from. Decides how completeness is computed, never guessed. */
export type CaqhFieldSource =
  /** A column on the observed provider record. */
  | 'provider_record'
  /** Satisfied by a document of a given kind being on file and unexpired. */
  | 'document'
  /** A user-owned input stored in `state.assumptions` under `provider.<id>.<field>`. */
  | 'operator_input'
  /** Satisfied by structure: licences, work-history segments, practice locations. */
  | 'derived_record';

export type CaqhFieldDef = {
  readonly key: string;
  readonly label: string;
  readonly section: CaqhSectionKey;
  readonly source: CaqhFieldSource;
  /** For `provider_record`: the property read. For `operator_input`: the assumption suffix. */
  readonly recordKey: string | null;
  /** For `document`: the kind that satisfies this field. */
  readonly documentKind: DocumentKind | null;
  /** Plans that will not move an application without it. */
  readonly requiredBy: readonly PayerId[];
  /** NEVER shown for a non-prescriber. */
  readonly prescriberOnly: boolean;
};

export type CaqhSectionDef = {
  readonly key: CaqhSectionKey;
  readonly label: string;
  readonly order: number;
  /** The frozen `CompleteCaqhSection` code, or `null` where the union has none. */
  readonly storedSection: CaqhSection | null;
  readonly blurb: string;
};

const ALL: readonly PayerId[] = ['mcr', 'nbh', 'cbh', 'mrd', 'smb', 'evc', 'okm'];
const COMMERCIAL: readonly PayerId[] = ['nbh', 'cbh', 'mrd', 'smb', 'evc', 'okm'];
const HEALTH_PLANS: readonly PayerId[] = ['nbh', 'mrd', 'smb', 'okm'];

export const CAQH_SECTIONS: Cited<readonly CaqhSectionDef[]> = cited(
  [
    {
      key: 'personal', label: 'Personal information', order: 1, storedSection: 'personal',
      blurb: 'Legal name, date of birth, contact details and the mailing address a plan will '
        + 'send a contract to.',
    },
    {
      key: 'professional_ids', label: 'Professional identifiers', order: 2, storedSection: null,
      blurb: 'NPI, taxonomy, licence type and the plan-side identifiers. There is no '
        + 'CompleteCaqhSection code for this section, so completeness is read off the record.',
    },
    {
      key: 'education', label: 'Education', order: 3, storedSection: 'education',
      blurb: 'Professional school, degree and completion date. The completion date is also '
        + 'where the continuous work-history timeline starts.',
    },
    {
      key: 'training', label: 'Training', order: 4, storedSection: 'training',
      blurb: 'Internship, residency, fellowship and supervised hours toward licensure.',
    },
    {
      key: 'specialties', label: 'Specialties', order: 5, storedSection: 'specialties',
      blurb: 'Clinical specialties, populations served, languages and telehealth capability — '
        + 'the fields a plan uses to decide whether it needs you at all.',
    },
    {
      key: 'practice_locations', label: 'Practice locations', order: 6,
      storedSection: 'practice_locations',
      blurb: 'Every service location, its place-of-service code, and the billing tax ID each '
        + 'one bills under. A location missing here is a denial later.',
    },
    {
      key: 'hospital_affiliations', label: 'Hospital affiliations', order: 7,
      storedSection: 'hospital_affiliations',
      blurb: 'Admitting privileges, or the admitting arrangement used instead. Outpatient '
        + 'behavioural health usually answers "none, admits through the emergency department".',
    },
    {
      key: 'credentialing_contacts', label: 'Credentialing contacts', order: 8,
      storedSection: null,
      blurb: 'Who the plan writes to. No CompleteCaqhSection code exists for it, so it is '
        + 'derived from the contact you recorded.',
    },
    {
      key: 'malpractice_insurance', label: 'Malpractice insurance', order: 9,
      storedSection: 'malpractice_insurance',
      blurb: 'Carrier, policy number, limits and expiry. Behavioural-health market standard is '
        + '$1M per occurrence and $3M aggregate.',
    },
    {
      key: 'work_history', label: 'Work history', order: 10, storedSection: 'work_history',
      blurb: 'Month and year, continuous since professional school. Every gap longer than 30 '
        + 'days needs a written explanation.',
    },
    {
      key: 'references', label: 'Professional references', order: 11, storedSection: null,
      blurb: 'Peer references who can speak to current clinical competence. No '
        + 'CompleteCaqhSection code exists for it.',
    },
    {
      key: 'disclosure', label: 'Disclosure questions', order: 12, storedSection: 'disclosure',
      blurb: 'Licence actions, malpractice history, sanctions. Answered by the applicant only.',
    },
    {
      key: 'authorization', label: 'Authorization', order: 13, storedSection: 'authorization',
      blurb: 'Which plans may read this profile. Opt-in per plan, and the single most common '
        + 'cause of an application that sits untouched with nothing telling you why.',
    },
  ],
  'published',
  'https://proview.caqh.org/',
  VERIFIED,
  'Section list follows the CAQH ProView profile. Which individual field each fictional plan '
  + 'insists on is a design parameter modelled on the archetype packet, not a claim about any '
  + 'real company.',
);

export const CAQH_FIELDS: Cited<readonly CaqhFieldDef[]> = cited(
  [
    /* ── personal ── */
    f('personal.legal_name', 'Legal name', 'personal', 'provider_record', 'legalName', ALL),
    f('personal.dob', 'Date of birth', 'personal', 'provider_record', 'dobIso', ALL),
    f('personal.email', 'Email', 'personal', 'provider_record', 'email', ALL),
    f('personal.phone', 'Phone', 'personal', 'provider_record', 'phone', ALL),
    f('personal.mailing_address', 'Mailing address', 'personal', 'provider_record',
      'mailingAddress', ALL),
    f('personal.ssn_last4', 'SSN (last four)', 'personal', 'provider_record', 'ssnLast4', ALL),

    /* ── professional identifiers ── */
    f('professional_ids.npi', 'NPI-1 (individual)', 'professional_ids', 'provider_record',
      'npi', ALL),
    f('professional_ids.license_type', 'Licence type', 'professional_ids', 'provider_record',
      'licenseType', ALL),
    f('professional_ids.taxonomy', 'Taxonomy code', 'professional_ids', 'provider_record',
      'taxonomyCode', ALL),
    f('professional_ids.state_licenses', 'State licence(s)', 'professional_ids',
      'derived_record', 'licenses', ALL),
    f('professional_ids.caqh_id', 'CAQH Provider ID', 'professional_ids', 'provider_record',
      'caqhProviderId', COMMERCIAL),
    f('professional_ids.medicare_ptan', 'Medicare PTAN', 'professional_ids', 'provider_record',
      'medicareIdPtan', ['mcr']),
    f('professional_ids.medicaid_id', 'Medicaid ID', 'professional_ids', 'provider_record',
      'medicaidId', ['okm']),
    fDoc('professional_ids.dea', 'DEA registration', 'professional_ids', 'dea_registration',
      ALL, true),
    fDoc('professional_ids.cds', 'State CDS registration', 'professional_ids',
      'cds_registration', ALL, true),

    /* ── education ── */
    f('education.professional_school', 'Professional school and degree', 'education',
      'operator_input', 'education', ALL),
    f('education.completed_on', 'Degree completion date', 'education', 'operator_input',
      'professionalSchoolEndIso', ALL),
    fDoc('education.diploma', 'Diploma on file', 'education', 'diploma', COMMERCIAL, false),

    /* ── training ── */
    f('training.postgraduate', 'Internship, residency or supervised hours', 'training',
      'operator_input', 'training', COMMERCIAL),
    fDoc('training.board_certification', 'Board certification', 'training',
      'board_certification', ALL, true),

    /* ── specialties ── */
    f('specialties.primary', 'Clinical specialties', 'specialties', 'operator_input',
      'specialties', ALL),
    f('specialties.populations', 'Populations served', 'specialties', 'operator_input',
      'populations', COMMERCIAL),
    f('specialties.languages', 'Languages', 'specialties', 'provider_record', 'languages',
      COMMERCIAL),
    f('specialties.telehealth', 'Telehealth capability', 'specialties', 'operator_input',
      'telehealth', COMMERCIAL),
    f('specialties.audio_only', 'Audio-only capability', 'specialties', 'operator_input',
      'audioOnly', ['mcr', 'okm']),

    /* ── practice locations ── */
    f('practice_locations.primary', 'Primary practice location', 'practice_locations',
      'provider_record', 'primaryPracticeLocationId', ALL),
    f('practice_locations.all', 'Every service location', 'practice_locations',
      'derived_record', 'locations', ALL),
    f('practice_locations.billing_tin', 'Billing tax ID', 'practice_locations',
      'provider_record', 'primaryTin', ALL),
    fDoc('practice_locations.w9', 'W-9 under the billing tax ID', 'practice_locations', 'w9',
      ALL, false),

    /* ── hospital affiliations ── */
    f('hospital_affiliations.arrangement', 'Admitting privileges or the arrangement used '
      + 'instead', 'hospital_affiliations', 'operator_input', 'hospitalAffiliations',
      HEALTH_PLANS),

    /* ── credentialing contacts ── */
    f('credentialing_contacts.primary', 'Credentialing contact', 'credentialing_contacts',
      'operator_input', 'credentialingContact', COMMERCIAL),

    /* ── malpractice ── */
    fDoc('malpractice_insurance.coi', 'Certificate of insurance', 'malpractice_insurance',
      'malpractice_coi', ALL, false),
    f('malpractice_insurance.limits', 'Limits meet the market minimum',
      'malpractice_insurance', 'derived_record', 'malpracticeLimits', ALL),

    /* ── work history ── */
    f('work_history.timeline', 'Continuous month-and-year timeline', 'work_history',
      'derived_record', 'workHistory', ALL),
    f('work_history.gaps_explained', 'Every gap over 30 days explained in writing',
      'work_history', 'derived_record', 'workHistoryGaps', ALL),
    fDoc('work_history.cv', 'Current CV', 'work_history', 'cv', COMMERCIAL, false),

    /* ── references ── */
    f('references.peers', 'Peer references', 'references', 'operator_input', 'references',
      COMMERCIAL),

    /* ── disclosure ── */
    f('disclosure.answered', 'Disclosure questions answered', 'disclosure', 'operator_input',
      'disclosureAnswered', ALL),

    /* ── authorization ── */
    f('authorization.payers', 'Plans authorized to read this profile', 'authorization',
      'derived_record', 'authorizedPayerIds', COMMERCIAL),
  ],
  'estimated',
  'https://www.panelist.example/methodology#caqh',
  VERIFIED,
  'Field list follows the CAQH ProView profile. The per-plan requirement flags are design '
  + 'parameters for the fictional plans in this sandbox; Medicare requirements follow the '
  + 'CMS-855I.',
);

function f(
  key: string,
  label: string,
  section: CaqhSectionKey,
  source: CaqhFieldSource,
  recordKey: string | null,
  requiredBy: readonly PayerId[],
): CaqhFieldDef {
  return {
    key, label, section, source, recordKey, documentKind: null, requiredBy,
    prescriberOnly: false,
  };
}

function fDoc(
  key: string,
  label: string,
  section: CaqhSectionKey,
  documentKind: DocumentKind,
  requiredBy: readonly PayerId[],
  prescriberOnly: boolean,
): CaqhFieldDef {
  return {
    key, label, section, source: 'document', recordKey: null, documentKind, requiredBy,
    prescriberOnly,
  };
}

/** Assumption key namespace for the CAQH fields WorldState has no column for. */
export function providerInputKey(providerId: string, suffix: string): string {
  return `provider.${providerId}.${suffix}`;
}

/* ────────────────────────────── documents ────────────────────────────── */

export type DocumentKindDef = {
  readonly kind: DocumentKind;
  readonly label: string;
  readonly expires: boolean;
  readonly prescriberOnly: boolean;
  /** CAQH field keys this document satisfies when it is on file and unexpired. */
  readonly satisfies: readonly string[];
  readonly consequenceIfLapsed: string;
};

export const DOCUMENT_KINDS: Cited<readonly DocumentKindDef[]> = cited(
  [
    {
      kind: 'license', label: 'State licence', expires: true, prescriberOnly: false,
      satisfies: ['professional_ids.state_licenses'],
      consequenceIfLapsed: 'An expired licence ends participation at every plan in that state '
        + 'and stops new applications in it.',
    },
    {
      kind: 'malpractice_coi', label: 'Malpractice certificate of insurance', expires: true,
      prescriberOnly: false,
      satisfies: ['malpractice_insurance.coi', 'malpractice_insurance.limits'],
      consequenceIfLapsed: 'A committee will not approve a file whose certificate expires '
        + 'before it meets, and an existing plan can suspend participation.',
    },
    {
      kind: 'dea_registration', label: 'DEA registration', expires: true, prescriberOnly: true,
      satisfies: ['professional_ids.dea'],
      consequenceIfLapsed: 'Prescribing authority lapses. Applies to prescribers only.',
    },
    {
      kind: 'cds_registration', label: 'State CDS registration', expires: true,
      prescriberOnly: true,
      satisfies: ['professional_ids.cds'],
      consequenceIfLapsed: 'State controlled-substance registration lapses. Prescribers only.',
    },
    {
      kind: 'w9', label: 'W-9', expires: false, prescriberOnly: false,
      satisfies: ['practice_locations.w9', 'practice_locations.billing_tin'],
      consequenceIfLapsed: 'A W-9 under the wrong tax ID sends payment to the wrong entity.',
    },
    {
      kind: 'cv', label: 'Curriculum vitae', expires: false, prescriberOnly: false,
      satisfies: ['work_history.cv'],
      consequenceIfLapsed: 'A CV that stops before the current role reopens the work-history '
        + 'questions the timeline was meant to close.',
    },
    {
      kind: 'diploma', label: 'Diploma', expires: false, prescriberOnly: false,
      satisfies: ['education.diploma'],
      consequenceIfLapsed: 'Primary-source verification of the degree cannot complete.',
    },
    {
      kind: 'board_certification', label: 'Board certification', expires: true,
      prescriberOnly: true,
      satisfies: ['training.board_certification'],
      consequenceIfLapsed: 'Certification lapses. Requested of prescribers.',
    },
    {
      kind: 'caqh_attestation', label: 'CAQH attestation record', expires: false,
      prescriberOnly: false, satisfies: [],
      consequenceIfLapsed: 'The attestation clock is what expires here, not the record.',
    },
  ],
  'published',
  'https://www.ncqa.org/programs/health-plans/credentialing/',
  VERIFIED,
  'Which document satisfies which field follows the standard credentialing packet. DEA and '
  + 'CDS are prescriber-only and are never requested of an LCSW, LMFT, LPC, LMHC or a '
  + 'non-prescribing psychologist.',
);

/** Document kinds every applicant of this licence type must have on file. */
export function requiredDocumentKinds(licenseType: LicenseType | null): readonly DocumentKind[] {
  const base: readonly DocumentKind[] = ['license', 'malpractice_coi', 'w9', 'cv', 'diploma'];
  if (licenseType === null) return base;
  if (!PRESCRIBER_LICENSE_TYPES.includes(licenseType)) return base;
  return [...base, 'dea_registration', 'cds_registration', 'board_certification'];
}

export function isPrescriber(licenseType: LicenseType | null): boolean {
  return licenseType !== null && PRESCRIBER_LICENSE_TYPES.includes(licenseType);
}

/* ────────────────────────────── payer authorization ────────────────────────────── */

/**
 * The application routes that read the CAQH profile. On any other route, authorizing the plan
 * inside CAQH changes nothing — and saying so is the difference between a useful warning and
 * a nag on every row.
 */
export const CAQH_READING_ROUTES: Cited<readonly string[]> = cited(
  ['caqh_linked', 'caqh_plus_supplement'],
  'published',
  'https://proview.caqh.org/',
  VERIFIED,
  'A plan on its own portal or on PECOS never reads the CAQH profile, so a missing '
  + 'authorization there is not the reason that application is stuck.',
);

/* ────────────────────────────── work-history gaps ────────────────────────────── */

/**
 * How each plan wants a gap written up.
 *
 * `{reason}` is REPLACED WITH TEXT THE USER TYPED. Panelist asks for the reason and formats
 * the answer; it never infers why somebody was out of practice, and there is no default
 * reason anywhere in this file.
 */
export type GapTemplateDef = {
  readonly payerId: PayerId;
  readonly template: string;
  readonly maxChars: number;
  readonly requiresSignature: boolean;
};

export const GAP_EXPLANATION_TEMPLATES: Cited<readonly GapTemplateDef[]> = cited(
  [
    {
      payerId: 'mcr',
      template: 'Section 4 continuation — {from} to {to} ({days}): {reason}',
      maxChars: 500, requiresSignature: true,
    },
    {
      payerId: 'nbh',
      template: 'Gap in practice {from} through {to} ({days}). Applicant statement: {reason}',
      maxChars: 1000, requiresSignature: true,
    },
    {
      payerId: 'cbh',
      template: 'From {from} until {to} the applicant was not in clinical practice ({days}). '
        + 'Reason given by the applicant: {reason}',
      maxChars: 2000, requiresSignature: false,
    },
    {
      payerId: 'mrd',
      template: '{from}–{to} ({days}) — {reason}',
      maxChars: 250, requiresSignature: false,
    },
    {
      payerId: 'smb',
      template: 'Employment gap: {from} to {to}. Duration: {days}. Explanation provided by '
        + 'the applicant: {reason}',
      maxChars: 1000, requiresSignature: true,
    },
    {
      payerId: 'evc',
      template: 'Practice interruption {from} – {to} ({days}). Applicant explanation: {reason}',
      maxChars: 750, requiresSignature: false,
    },
    {
      payerId: 'okm',
      template: 'Attachment C, work-history gap {from} to {to} ({days}): {reason}',
      maxChars: 500, requiresSignature: true,
    },
  ],
  'estimated',
  'https://www.panelist.example/methodology#gap-templates',
  VERIFIED,
  'Phrasing for the six fictional plans is a design parameter modelled on the archetype '
  + 'packet. The Medicare line follows the CMS-855I continuation-sheet convention. In every '
  + 'case the {reason} token is filled with words the applicant wrote.',
);

export const GAP_REASON_IS_USER_SUPPLIED: Cited<boolean> = cited(
  true, 'statutory',
  'https://www.ncqa.org/',
  VERIFIED,
  'The explanation is the applicant’s statement about their own history. Panelist asks '
  + 'for it and formats the answer into each plan’s wording. It does not generate a '
  + 'reason, suggest one, or fill one in.',
);

/* ────────────────────────────── lookups ────────────────────────────── */

const SECTION_BY_KEY: Readonly<Record<string, CaqhSectionDef>> = (() => {
  const m: Record<string, CaqhSectionDef> = {};
  for (const s of CAQH_SECTIONS.value) m[s.key] = s;
  return m;
})();

const DOC_BY_KIND: Readonly<Record<string, DocumentKindDef>> = (() => {
  const m: Record<string, DocumentKindDef> = {};
  for (const d of DOCUMENT_KINDS.value) m[d.kind] = d;
  return m;
})();

const TEMPLATE_BY_PAYER: Readonly<Record<string, GapTemplateDef>> = (() => {
  const m: Record<string, GapTemplateDef> = {};
  for (const t of GAP_EXPLANATION_TEMPLATES.value) m[t.payerId] = t;
  return m;
})();

export function caqhSection(key: string): CaqhSectionDef | null {
  return SECTION_BY_KEY[key] ?? null;
}

export function documentKindDef(kind: string): DocumentKindDef | null {
  return DOC_BY_KIND[kind] ?? null;
}

export function documentKindLabel(kind: string): string {
  return DOC_BY_KIND[kind]?.label ?? kind;
}

export function gapTemplate(payerId: string): GapTemplateDef | null {
  return TEMPLATE_BY_PAYER[payerId] ?? null;
}

export function fieldsForSection(key: CaqhSectionKey): readonly CaqhFieldDef[] {
  return CAQH_FIELDS.value.filter((x) => x.section === key);
}
