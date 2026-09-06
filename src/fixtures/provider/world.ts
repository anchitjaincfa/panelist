/**
 * The provider-domain demo world: two invented clinicians, one prescribing and one not.
 *
 * This is INPUT, not output — observed facts an operator could have read off a document.
 * Every number the UI shows is computed from it by `engine/provider.ts`.
 *
 * Why a WorldState literal rather than an event list: the application records below belong to
 * the credentialing domain, and the expirables radar is only worth anything when it can be
 * projected against a real application timeline. Building this state directly keeps the
 * provider screens computable and independent of another agent's handler landing first.
 * Handler behaviour is exercised separately, through `step`, in `src/test/provider`.
 *
 * This module is NOT reachable from `app/**` — the UI reads the generated screen models in
 * `./screens.ts`. That is what lets it import `engine/dates` here.
 */
import { isoDate } from '../../core/brand';
import type { EpochDay, IsoDate } from '../../core/brand';
import type { EnrollmentKey } from '../../core/grain';
import type {
  ApplicationId, LocationId, PayerId, ProductId, ProviderId, Tin,
} from '../../core/ids';
import type {
  AssumptionValue, ApplicationRoute, DocumentKind, LicenseType,
} from '../../core/events';
import type {
  ApplicationStage, ObservedApplication, ObservedDocument, ObservedLocation, ObservedProvider,
  WorldState,
} from '../../core/world';
import { providerInputKey } from '../../data/rulebook/caqh';
import { fromIso } from '../../engine/dates';
import { initial } from '../../engine/step';
import { FIXTURE_NPIS, fixtureLocation, fullName } from '../names';

export const PROVIDER_SCENARIO_ID = 'provider-demo';
export const PROVIDER_SEED = 5107;
/** The day the demo is frozen on. Chosen so the attestation clock is a week from lapsing. */
export const PROVIDER_TODAY_ISO = '2026-08-01';

const PRV1: ProviderId = 'prv_1';
const PRV2: ProviderId = 'prv_2';
const TIN1: Tin = 'tin_1';
const TIN2: Tin = 'tin_2';
const LOC1: LocationId = 'loc_1';
const LOC2: LocationId = 'loc_2';
const LOC3: LocationId = 'loc_3';

const d = (s: string): EpochDay => fromIso(isoDate(s));
const iso = (s: string): IsoDate => isoDate(s);

/* ────────────────────────────── locations ────────────────────────────── */

function location(id: LocationId, index: number, pos: '11' | '02'): ObservedLocation {
  const l = fixtureLocation(index);
  return {
    id,
    label: l.label,
    line1: l.line1,
    city: l.city,
    stateCode: l.stateCode,
    postalCode: l.postalCode,
    placeOfService: pos,
  };
}

/* ────────────────────────────── documents ────────────────────────────── */

function doc(
  id: string,
  providerId: ProviderId,
  kind: DocumentKind,
  label: string,
  issued: string | null,
  expires: string | null,
  addedOn: string,
): ObservedDocument {
  return {
    id: `doc_${id}`,
    subject: { s: 'provider', providerId },
    kind,
    label,
    addedOn: d(addedOn),
    issuedIso: issued === null ? null : iso(issued),
    expiresIso: expires === null ? null : iso(expires),
    replacedByDocumentId: null,
    removedOn: null,
    removalReason: null,
  };
}

const DOCUMENTS: readonly ObservedDocument[] = [
  doc('1', PRV1, 'license', 'OK licence LMFT-OK-20418', null, '2027-06-30', '2026-01-06'),
  doc('2', PRV1, 'malpractice_coi', 'Malpractice COI, $1M per occurrence / $3M aggregate',
    '2025-08-18', '2026-08-18', '2026-01-06'),
  doc('3', PRV1, 'w9', 'W-9 under own tax ID', '2025-12-18', null, '2026-01-06'),
  doc('4', PRV1, 'cv', 'Curriculum vitae, current through March 2026', '2026-03-05', null,
    '2026-03-06'),
  doc('5', PRV1, 'diploma', 'MS Marriage and Family Therapy diploma', '2018-05-12', null,
    '2026-01-06'),
  doc('6', PRV1, 'license', 'AR licence LMFT-AR-4471', null, '2026-09-30', '2026-04-02'),

  doc('10', PRV2, 'license', 'CA licence PMHNP-CA-98311', null, '2027-02-28', '2026-02-02'),
  doc('11', PRV2, 'malpractice_coi', 'Malpractice COI, $1M per occurrence / $1M aggregate',
    '2026-02-01', '2027-02-01', '2026-02-02'),
  doc('12', PRV2, 'w9', 'W-9 under the group tax ID', '2026-01-20', null, '2026-02-02'),
  doc('13', PRV2, 'cv', 'Curriculum vitae, current through June 2026', '2026-06-30', null,
    '2026-07-01'),
  doc('14', PRV2, 'diploma', 'DNP Psychiatric Mental Health diploma', '2019-05-10', null,
    '2026-02-02'),
  doc('15', PRV2, 'dea_registration', 'DEA registration MH4471902', '2024-04-01', '2027-03-31',
    '2026-02-02'),
  doc('16', PRV2, 'cds_registration', 'California CDS registration', '2023-12-01', '2026-11-30',
    '2026-02-02'),
  doc('17', PRV2, 'board_certification', 'PMHNP-BC board certification', '2019-08-15',
    '2029-06-30', '2026-02-02'),
];

/* ────────────────────────────── providers ────────────────────────────── */

const PRV1_NAME = fullName(0);
const PRV2_NAME = fullName(1);
const NPI1 = FIXTURE_NPIS[0] ?? '';
const NPI2 = FIXTURE_NPIS[1] ?? '';

const providerOne: ObservedProvider = {
  id: PRV1,
  legalName: PRV1_NAME,
  npi: NPI1,
  licenseType: 'LMFT',
  taxonomyCode: '106H00000X',
  email: 'doreen@redforkcounseling.example',
  phone: '(918) 555-0142',
  dobIso: iso('1986-11-04'),
  ssnLast4: '4417',
  mailingAddress: '1418 S Peoria Ave, Ste 210, Tulsa, OK 74120',
  primaryPracticeLocationId: LOC1,
  primaryTin: TIN1,
  medicareIdPtan: 'OK4419927',
  medicaidId: null,
  gender: 'F',
  languages: ['English', 'Spanish'],
  licenses: [
    { documentId: 'doc_6', state: 'AR', licenseNumber: 'LMFT-AR-4471', expiresIso: iso('2026-09-30') },
    { documentId: 'doc_1', state: 'OK', licenseNumber: 'LMFT-OK-20418', expiresIso: iso('2027-06-30') },
  ],
  workHistory: [
    {
      employer: 'Wheatland Family Counseling',
      fromIso: iso('2018-09-04'),
      toIso: iso('2021-04-30'),
      gapExplanation: 'Completed 3,000 supervised hours toward licensure while working '
        + 'part-time; not independently licensed until August 2018.',
    },
    {
      employer: 'Cross Timbers Psychology',
      fromIso: iso('2021-08-16'),
      toIso: iso('2025-12-31'),
      gapExplanation: 'Relocated from Fayetteville to Tulsa and waited on Oklahoma licensure '
        + 'by reciprocity.',
    },
    {
      employer: 'Red Fork Counseling (own practice)',
      fromIso: iso('2026-03-02'),
      toIso: null,
      gapExplanation: null,
    },
  ],
  caqh: {
    caqhProviderId: '16482093',
    lastAttestedOn: d('2026-04-10'),
    completedSections: [
      'personal', 'education', 'specialties', 'practice_locations',
      'malpractice_insurance', 'work_history',
    ],
    authorizedPayerIds: ['nbh'],
  },
};

const providerTwo: ObservedProvider = {
  id: PRV2,
  legalName: PRV2_NAME,
  npi: NPI2,
  licenseType: 'PMHNP',
  taxonomyCode: '363LP0808X',
  email: 'curtis@tworiversbh.example',
  phone: '(916) 555-0188',
  dobIso: iso('1982-03-19'),
  ssnLast4: '9022',
  mailingAddress: '2311 J St, Ste 4, Sacramento, CA 95816',
  primaryPracticeLocationId: LOC3,
  primaryTin: TIN2,
  medicareIdPtan: null,
  medicaidId: 'CA-8830142',
  gender: 'M',
  languages: ['English'],
  licenses: [
    { documentId: 'doc_10', state: 'CA', licenseNumber: 'PMHNP-CA-98311', expiresIso: iso('2027-02-28') },
  ],
  workHistory: [
    {
      employer: 'Delta Ridge Behavioral',
      fromIso: iso('2019-07-01'),
      toIso: iso('2024-06-30'),
      gapExplanation: 'Sat for the PMHNP-BC certification examination and completed onboarding '
        + 'credentialing before the first clinical day.',
    },
    {
      employer: 'Two Rivers Behavioral Associates',
      fromIso: iso('2024-07-01'),
      toIso: null,
      gapExplanation: null,
    },
  ],
  caqh: {
    caqhProviderId: '20941773',
    lastAttestedOn: d('2026-06-15'),
    completedSections: [
      'personal', 'education', 'training', 'specialties', 'practice_locations',
      'hospital_affiliations', 'malpractice_insurance', 'work_history', 'disclosure',
    ],
    authorizedPayerIds: ['mrd', 'nbh'],
  },
};

/* ────────────────────────────── applications ────────────────────────────── */

function grain(
  providerId: ProviderId,
  payerId: PayerId,
  productId: ProductId,
  tin: Tin,
  locationId: LocationId,
): EnrollmentKey {
  return { providerId, payerId, productId, tin, locationId };
}

function application(
  id: string,
  key: EnrollmentKey,
  route: ApplicationRoute,
  createdOn: string,
  submittedOn: string | null,
  stage: ApplicationStage,
  attached: readonly string[],
  approvedOn: string | null,
): ObservedApplication {
  return {
    id: `app_${id}` as ApplicationId,
    grain: key,
    route,
    createdOn: d(createdOn),
    submittedOn: submittedOn === null ? null : d(submittedOn),
    stage,
    attachedDocumentIds: attached.map((x) => `doc_${x}` as const),
    payerRequests: [],
    followUps: [],
    approvedOn: approvedOn === null ? null : d(approvedOn),
    contractSentOn: null,
    countersignedOn: null,
    deniedOn: null,
    withdrawnOn: null,
    withdrawalReason: null,
    supersededByApplicationId: null,
    recredentialDueIso: null,
  };
}

const APPLICATIONS: readonly ObservedApplication[] = [
  application('1', grain(PRV1, 'mcr', 'prd_1', TIN1, LOC1), 'pecos_855i',
    '2026-06-29', '2026-07-06', 'approved', ['1', '3'], '2026-07-24'),
  application('2', grain(PRV1, 'nbh', 'prd_2', TIN1, LOC1), 'caqh_plus_supplement',
    '2026-06-10', '2026-06-15', 'in_review', ['1', '2', '4'], null),
  application('3', grain(PRV1, 'cbh', 'prd_3', TIN1, LOC2), 'payer_portal',
    '2026-06-18', '2026-06-20', 'submitted', ['1', '2'], null),
  // Meridian Choice reads CAQH and was never authorized on the profile. It is also the
  // application that has run past its median. That is not a coincidence, and it is the single
  // most common cause of an application that sits with nothing telling you why.
  application('4', grain(PRV1, 'mrd', 'prd_4', TIN1, LOC1), 'caqh_linked',
    '2026-05-15', '2026-05-20', 'submitted', ['1', '2'], null),

  application('5', grain(PRV2, 'nbh', 'prd_2', TIN2, LOC3), 'caqh_plus_supplement',
    '2026-06-25', '2026-07-01', 'in_review', ['10', '11', '13'], null),
];

/* ────────────────────────────── user-owned inputs ────────────────────────────── */

function text(s: string): AssumptionValue { return { t: 'text', s }; }
function dateInput(s: string): AssumptionValue { return { t: 'date', iso: iso(s) }; }

function key(providerId: ProviderId, suffix: string): string {
  return providerInputKey(providerId, suffix);
}

/**
 * The CAQH fields WorldState has no column for live here, in the user-owned assumptions map,
 * under `provider.<id>.<field>`. They are the applicant's own statements — which is exactly
 * what CAQH is asking for.
 *
 * Deliberately absent for the LMFT: hospital affiliations, credentialing contact and peer
 * references. Those three sections stay incomplete, and the screen says which plans care.
 */
const ASSUMPTIONS: Readonly<Record<string, AssumptionValue>> = {
  [key(PRV1, 'education')]: text('MS, Marriage and Family Therapy, University of Oklahoma'),
  [key(PRV1, 'professionalSchoolEndIso')]: dateInput('2018-05-12'),
  [key(PRV1, 'specialties')]: text(
    'Anxiety disorders; couples and family therapy; perinatal mood disorders'),
  [key(PRV1, 'populations')]: text('Adults; couples; families with adolescents'),
  [key(PRV1, 'telehealth')]: text(
    'Yes — modifier 95, place of service 10 when the client is at home'),
  [key(PRV1, 'audioOnly')]: text('Yes — permanent for behavioural health under Medicare'),
  [key(PRV1, 'training')]: text(
    '3,000 supervised hours, Wheatland Family Counseling, 2016–2018'),
  [key(PRV1, 'disclosureAnswered')]: text('Answered and signed 2026-04-10'),

  [key(PRV2, 'education')]: text('DNP, Psychiatric Mental Health, UC Davis'),
  [key(PRV2, 'professionalSchoolEndIso')]: dateInput('2019-05-10'),
  [key(PRV2, 'training')]: text(
    'Psychiatric mental health residency, Sacramento County Behavioral Health'),
  [key(PRV2, 'specialties')]: text(
    'Medication management; adult ADHD; treatment-resistant depression'),
  [key(PRV2, 'populations')]: text('Adults; older adults'),
  [key(PRV2, 'telehealth')]: text('Yes — modifier 95, place of service 02 and 10'),
  [key(PRV2, 'audioOnly')]: text('Yes'),
  [key(PRV2, 'hospitalAffiliations')]: text(
    'None. Admits through the emergency department at the nearest receiving facility.'),
  [key(PRV2, 'credentialingContact')]: text(
    'Practice administrator, Two Rivers Behavioral Associates'),
  [key(PRV2, 'references')]: text('Three peer references on file, all outside the practice'),
  [key(PRV2, 'disclosureAnswered')]: text('Answered and signed 2026-06-15'),
};

/* ────────────────────────────── the world ────────────────────────────── */

export function providerDemoWorld(): WorldState {
  const base = initial(PROVIDER_SEED, PROVIDER_SCENARIO_ID);
  const today = d(PROVIDER_TODAY_ISO);

  const documents: Record<string, ObservedDocument> = {};
  for (const x of DOCUMENTS) documents[x.id] = x;

  const applications: Record<string, ObservedApplication> = {};
  for (const x of APPLICATIONS) applications[x.id] = x;

  const locations: Record<string, ObservedLocation> = {};
  for (const x of [location(LOC1, 0, '11'), location(LOC2, 1, '11'), location(LOC3, 2, '11')]) {
    locations[x.id] = x;
  }

  return {
    ...base,
    meta: {
      ...base.meta,
      today,
      daysAdvanced: today - base.meta.startDay,
    },
    observed: {
      ...base.observed,
      providers: { [PRV1]: providerOne, [PRV2]: providerTwo },
      locations,
      documents,
      applications,
    },
    assumptions: ASSUMPTIONS,
  };
}

/** Licence types present in the demo, so a test can assert both branches are exercised. */
export const DEMO_LICENSE_TYPES: readonly LicenseType[] = ['LMFT', 'PMHNP'];
