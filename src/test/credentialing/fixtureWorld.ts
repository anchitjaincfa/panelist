/**
 * A1 — the credentialing demonstration world. TEST-ONLY.
 *
 * INTEGRATION. This lived at `src/fixtures/credentialing/world.ts` and A1 flagged it for
 * deletion once the other slices landed. It is not deleted, and the reason is worth stating
 * rather than hiding: `src/test/credentialing/timeline.test.ts` and `handlers.test.ts` assert
 * against a CAQH attestation dated forty days BEFORE the world starts, and no event in the
 * frozen union can express a state that predates day zero. Deleting the fixture would delete
 * that coverage, not just the crutch.
 *
 * What was actually wrong with it was its LOCATION. Under `src/fixtures/**` it looked like a
 * shared fixture a screen could legitimately fold, which is exactly the mistake this build
 * made nine times over. It now lives under `src/test/**`, where nothing shipped can reach it,
 * and `ci/boundaries.mjs` will say so if anyone tries.
 *
 * WHY IT SEEDS `observed` DIRECTLY. Every credentialing EVENT below goes through `engine/step.ts`, so the
 * handlers in `engine/handlers/credentialing.ts` are exercised for real. What is placed
 * DIRECTLY into `observed` is the material other agents own and have not landed yet:
 *   - the provider record and its documents (A5's `SetProviderField` and friends are stubs),
 *   - two filed claims (A3's `CreateClaim` is a stub),
 *   - nothing else. Every payer-produced date (approval, contract sent, evidence arrival) comes
 *     from the simulator on `AdvanceClock`, exactly as it does in production.
 *
 * None of that is authored *output*: every number this world is used to produce is computed
 * from it by `engine/credentialing.ts`. When the other slices land, this fixture is deleted
 * and the same report is computed from the shared scenario fixtures instead.
 *
 * Everyone and everything here is invented. Medicare is the one real payer.
 */
import { epochDay, isoDate } from '../../core/brand';
import type { EpochDay } from '../../core/brand';
import type { EventPayload } from '../../fixtures/worlds/build';
import { withEventIds } from '../../fixtures/worlds/build';
import type { EnrollmentKey } from '../../core/grain';
import type {
  ClaimId, DocumentId, LocationId, PayerId, ProductId, ProviderId, Tin,
} from '../../core/ids';
import type {
  ObservedClaim, ObservedDocument, ObservedLocation, ObservedProvider, WorldState,
} from '../../core/world';
import { initial, step } from '../../engine/step';
import { fullName } from '../../fixtures/names';

export const A1_SCENARIO_ID = 'credentialing-solo-lmft';
export const A1_SEED = 101;

const PRV: ProviderId = 'prv_1';
const TIN: Tin = 'tin_1';
const LOC: LocationId = 'loc_1';

const PRD: Readonly<Record<string, ProductId>> = {
  mcr: 'prd_1', nbh: 'prd_2', cbh: 'prd_3', mrd: 'prd_4', smb: 'prd_5', evc: 'prd_6',
};

function grainOf(payerId: PayerId, productId: ProductId): EnrollmentKey {
  return { providerId: PRV, payerId, productId, tin: TIN, locationId: LOC };
}

const OFFICE: ObservedLocation = {
  id: LOC,
  label: 'Red Fork office',
  line1: '2214 South Elwood Avenue, Suite 3',
  city: 'Tulsa',
  stateCode: 'OK',
  postalCode: '74107',
  placeOfService: '11',
};

function doc(
  id: DocumentId,
  kind: ObservedDocument['kind'],
  label: string,
  addedOn: EpochDay,
  issuedIso: string | null,
  expiresIso: string | null,
): ObservedDocument {
  return {
    id,
    subject: { s: 'provider', providerId: PRV },
    kind,
    label,
    addedOn,
    issuedIso: issuedIso === null ? null : isoDate(issuedIso),
    expiresIso: expiresIso === null ? null : isoDate(expiresIso),
    replacedByDocumentId: null,
    removedOn: null,
    removalReason: null,
  };
}

function claim(
  id: ClaimId,
  payerId: PayerId,
  productId: ProductId,
  dosIso: string,
  dosDay: EpochDay,
  createdOn: EpochDay,
  cpt: '90837' | '90834',
  chargeCents: number,
  lineId: string,
): ObservedClaim {
  return {
    id,
    renderingProviderId: PRV,
    payerId,
    productId,
    billingTin: TIN,
    serviceLocationId: LOC,
    dosIso: isoDate(dosIso),
    dosDay,
    createdOn,
    submittedOn: createdOn,
    lifecycle: 'submitted',
    frequencyCode: '1',
    lines: [{
      id: `cln_${lineId}`,
      cpt,
      units: 1,
      minutes: cpt === '90837' ? 55 : 45,
      chargeCents,
      modifiers: [],
      placeOfService: '11',
      diagnosisCodes: ['F41.1'],
    }],
    adjudication: null,
    appeals: [],
    writeOffs: [],
    patientPayments: [],
    heldUntilDay: null,
    holdReason: null,
    voidedOn: null,
    replacesClaimId: null,
    replacedByClaimId: null,
  };
}

/**
 * The seeded observations: who the clinician is, what is in the document vault, what has
 * already been billed, and the two payer-produced dates on the Northbridge file.
 */
function seed(state: WorldState): WorldState {
  const start = state.meta.startDay;
  const d = (n: number): EpochDay => epochDay(start + n);

  const provider: ObservedProvider = {
    id: PRV,
    legalName: fullName(0),
    // 1417309625 was NOT a valid NPI: the check digit is computed over the 9-digit base
    // PREFIXED WITH 80840, and that string fails it. Textbook Luhn over the bare nine digits
    // is the known-wrong version, and this is what it produces.
    npi: '1417309626',
    licenseType: 'LMFT',
    taxonomyCode: '106H00000X',
    email: 'office@redforkcounseling.example',
    phone: '918-555-0142',
    dobIso: isoDate('1986-04-22'),
    ssnLast4: '0000',
    mailingAddress: '2214 South Elwood Avenue, Suite 3, Tulsa, OK 74107',
    primaryPracticeLocationId: LOC,
    primaryTin: TIN,
    medicareIdPtan: null,
    medicaidId: null,
    gender: 'F',
    languages: ['English', 'Spanish'],
    licenses: [{
      documentId: 'doc_1',
      state: 'OK',
      licenseNumber: 'LMFT-OK-20418',
      expiresIso: isoDate('2027-06-30'),
    }],
    // One employment segment ending before the practice opened. The trailing gap is longer
    // than thirty days and carries no written explanation, which is a real blocker.
    workHistory: [{
      employer: 'Cross Timbers Psychology',
      fromIso: isoDate('2021-08-16'),
      toIso: isoDate('2025-12-31'),
      gapExplanation: null,
    }],
    caqh: {
      caqhProviderId: '14882031',
      // Attested before the world starts, so the 120-day cycle has lapsed by the time the
      // clock reaches day 95.
      lastAttestedOn: epochDay(start - 40),
      completedSections: [
        'personal', 'education', 'work_history', 'malpractice_insurance', 'practice_locations',
      ],
      // Northbridge and Meridian are authorized. Cascadia, Summit Blue and Medicare are not,
      // and nothing anywhere will tell you that.
      authorizedPayerIds: ['nbh', 'mrd'],
    },
  };

  const documents: ObservedDocument[] = [
    doc('doc_1', 'license', 'Oklahoma LMFT licence', d(0), '2023-07-01', '2027-06-30'),
    // The original certificate lapsed mid-review. The renewal below replaces it.
    {
      ...doc('doc_2', 'malpractice_coi', 'Malpractice certificate, $1M / $3M', d(0), '2025-04-25', '2026-04-25'),
      replacedByDocumentId: 'doc_5',
    },
    doc('doc_3', 'w9', 'W-9 under own tax id', d(0), '2025-12-18', null),
    doc('doc_4', 'npi_confirmation', 'NPPES confirmation letter', d(0), '2025-12-02', null),
    // Renewed late and only for a short term, so it expires again inside the Evercare review.
    doc('doc_5', 'malpractice_coi', 'Malpractice certificate, $1M / $3M (renewed)', d(100), '2026-04-20', '2026-07-15'),
  ];

  const claims: ObservedClaim[] = [
    claim('clm_1', 'mcr', PRD.mcr ?? 'prd_1', '2026-02-09', d(35), d(37), '90837', 20000, '1'),
    claim('clm_2', 'mcr', PRD.mcr ?? 'prd_1', '2026-02-23', d(49), d(51), '90834', 16000, '2'),
  ];

  const documentsById: Record<string, ObservedDocument> = {};
  for (const x of documents) documentsById[x.id] = x;
  const claimsById: Record<string, ObservedClaim> = {};
  for (const c of claims) claimsById[c.id] = c;

  return {
    ...state,
    observed: {
      ...state.observed,
      providers: { [PRV]: provider },
      locations: { [LOC]: OFFICE },
      documents: documentsById,
      claims: claimsById,
    },
    assumptions: {
      ...state.assumptions,
      'practice.eveningHours': { t: 'bool', b: true },
    },
  };
}

const payloads: readonly EventPayload[] = [
  { k: 'AcknowledgeBanner', banner: 'syntheticData' },

  // Medicare, day 0. Web application, no site visit: CMS says 95% inside fifteen days.
  { k: 'CreateApplication', applicationId: 'app_1', grain: grainOf('mcr', PRD.mcr ?? 'prd_1'), route: 'pecos_855i' },
  { k: 'AttachDocumentToApplication', applicationId: 'app_1', documentId: 'doc_1' },
  { k: 'AttachDocumentToApplication', applicationId: 'app_1', documentId: 'doc_3' },
  { k: 'AttachDocumentToApplication', applicationId: 'app_1', documentId: 'doc_4' },
  { k: 'SubmitApplication', applicationId: 'app_1' },

  // Northbridge, day 0.
  { k: 'CreateApplication', applicationId: 'app_2', grain: grainOf('nbh', PRD.nbh ?? 'prd_2'), route: 'caqh_plus_supplement' },
  { k: 'AttachDocumentToApplication', applicationId: 'app_2', documentId: 'doc_1' },
  { k: 'AttachDocumentToApplication', applicationId: 'app_2', documentId: 'doc_2' },
  { k: 'AttachDocumentToApplication', applicationId: 'app_2', documentId: 'doc_3' },
  { k: 'SubmitApplication', applicationId: 'app_2' },

  // Cascadia Behavioral, day 0 — and never authorized inside CAQH. That omission is the point.
  { k: 'CreateApplication', applicationId: 'app_3', grain: grainOf('cbh', PRD.cbh ?? 'prd_3'), route: 'payer_portal' },
  { k: 'AttachDocumentToApplication', applicationId: 'app_3', documentId: 'doc_1' },
  { k: 'AttachDocumentToApplication', applicationId: 'app_3', documentId: 'doc_2' },
  { k: 'SubmitApplication', applicationId: 'app_3' },

  // Meridian Choice, day 0 — a modelled mistake. Its behavioural health is carved out to
  // Cascadia, so this file has nowhere useful to go and we watch what happens to it.
  {
    k: 'CreateApplication', applicationId: 'app_6', grain: grainOf('mrd', PRD.mrd ?? 'prd_4'), route: 'caqh_linked',
  },
  { k: 'AttachDocumentToApplication', applicationId: 'app_6', documentId: 'doc_1' },
  { k: 'SubmitApplication', applicationId: 'app_6' },

  { k: 'AdvanceClock', days: 14 },
  { k: 'FollowUpOnApplication', applicationId: 'app_1', channel: 'payer_portal' },
  { k: 'AdvanceClock', days: 14 },
  { k: 'FollowUpOnApplication', applicationId: 'app_1', channel: 'rep_call' },
  { k: 'FollowUpOnApplication', applicationId: 'app_3', channel: 'payer_portal' },
  { k: 'AdvanceClock', days: 14 },
  { k: 'FollowUpOnApplication', applicationId: 'app_1', channel: 'email' },

  // Summit Blue goes out on day 60, so at least one committee date is still ahead of us.
  { k: 'AdvanceClock', days: 18 },
  { k: 'CreateApplication', applicationId: 'app_4', grain: grainOf('smb', PRD.smb ?? 'prd_5'), route: 'portal_plus_pdf' },
  { k: 'AttachDocumentToApplication', applicationId: 'app_4', documentId: 'doc_1' },
  { k: 'AttachDocumentToApplication', applicationId: 'app_4', documentId: 'doc_2' },
  { k: 'AttachDocumentToApplication', applicationId: 'app_4', documentId: 'doc_3' },
  { k: 'SubmitApplication', applicationId: 'app_4' },

  { k: 'AdvanceClock', days: 30 },

  // The Northbridge contract has arrived, so we sign it. Signing is CONTRACTING: it does not
  // make anything effective on its own, and the roster still has to load afterwards.
  { k: 'CountersignContract', applicationId: 'app_2', documentId: 'doc_3' },

  // Evercare goes out late, and it is the plan that does not delegate credentialing.
  { k: 'AdvanceClock', days: 40 },
  { k: 'CreateApplication', applicationId: 'app_5', grain: grainOf('evc', PRD.evc ?? 'prd_6'), route: 'payer_portal' },
  { k: 'AttachDocumentToApplication', applicationId: 'app_5', documentId: 'doc_1' },
  { k: 'AttachDocumentToApplication', applicationId: 'app_5', documentId: 'doc_5' },
  { k: 'SubmitApplication', applicationId: 'app_5' },

  { k: 'AdvanceClock', days: 10 },
];

/** The A1 demonstration world at day 140. */
export function credentialingFixtureWorld(): WorldState {
  let s = seed(initial(A1_SEED, A1_SCENARIO_ID));
  for (const ev of withEventIds(payloads)) s = step(s, ev);
  return s;
}
