/**
 * DEFAULT DEMO. A solo LMFT in Tulsa going out on her own under her own NPI and tax ID.
 *
 * The story this scenario tells: Medicare moves quickly, the commercial plans do not, and the
 * behavioural-health carve-out at Meridian Choice is the trap. Everything here is invented.
 */
import { isoDate, minutes } from '../../core/brand';
import type { EventPayload, ScenarioFixture } from './build';
import { grain, LOC1, PRD_CBH, PRD_MCR, PRD_MRD, PRD_NBH, PRV1, TIN1, withEventIds } from './build';
import { FIXTURE_NPIS, fixtureLocation, fullName } from '../names';

const NPI = FIXTURE_NPIS[0] ?? '';
const NAME = fullName(0);
const OFFICE = fixtureLocation(0);

const payloads: readonly EventPayload[] = [
  { k: 'AcknowledgeBanner', banner: 'syntheticData' },

  // ── the practice ────────────────────────────────────────────────────────────────────────
  { k: 'SetProviderField', providerId: PRV1, field: 'legalName', value: NAME },
  { k: 'SetProviderField', providerId: PRV1, field: 'npi', value: NPI },
  { k: 'SetProviderLicenseType', providerId: PRV1, licenseType: 'LMFT' },
  { k: 'SetProviderTaxonomy', providerId: PRV1, taxonomyCode: '106H00000X' },
  { k: 'SetProviderField', providerId: PRV1, field: 'primaryTin', value: TIN1 },
  { k: 'SetProviderField', providerId: PRV1, field: 'primaryPracticeLocationId', value: LOC1 },
  {
    k: 'Note',
    subject: { s: 'provider', providerId: PRV1 },
    text: `${NAME}, LMFT — ${OFFICE.line1}, ${OFFICE.city}, ${OFFICE.stateCode}.`,
  },

  // ── credentials on file ─────────────────────────────────────────────────────────────────
  {
    k: 'AddLicense', providerId: PRV1, documentId: 'doc_1', state: 'OK',
    licenseNumber: 'LMFT-OK-20418', expiresIso: isoDate('2027-06-30'),
  },
  {
    k: 'AddDocument', documentId: 'doc_2', subject: { s: 'provider', providerId: PRV1 },
    kind: 'malpractice_coi', label: 'Malpractice COI, $1M/$3M',
    issuedIso: isoDate('2026-01-01'), expiresIso: isoDate('2027-01-01'),
  },
  {
    k: 'AddDocument', documentId: 'doc_3', subject: { s: 'provider', providerId: PRV1 },
    kind: 'w9', label: 'W-9 under own TIN', issuedIso: isoDate('2025-12-18'), expiresIso: null,
  },
  {
    k: 'AddWorkHistorySegment', providerId: PRV1, segmentIndexHint: 0,
    employer: 'Cross Timbers Psychology', fromIso: isoDate('2021-08-16'),
    toIso: isoDate('2025-12-31'),
  },
  { k: 'CompleteCaqhSection', providerId: PRV1, section: 'personal' },
  { k: 'CompleteCaqhSection', providerId: PRV1, section: 'education' },
  { k: 'CompleteCaqhSection', providerId: PRV1, section: 'work_history' },
  { k: 'CompleteCaqhSection', providerId: PRV1, section: 'malpractice_insurance' },
  { k: 'AttestCaqh', providerId: PRV1 },
  // NOTE the omission: Cascadia Behavioral is never authorized inside CAQH. That is the
  // single most common cause of a silently stalled application, and it is the point here.
  { k: 'AuthorizePayerInCaqh', providerId: PRV1, payerId: 'nbh' },
  { k: 'AuthorizePayerInCaqh', providerId: PRV1, payerId: 'mrd' },

  // ── applications ────────────────────────────────────────────────────────────────────────
  {
    k: 'CreateApplication', applicationId: 'app_1',
    grain: grain(PRV1, 'mcr', PRD_MCR, TIN1, LOC1), route: 'pecos_855i',
  },
  { k: 'AttachDocumentToApplication', applicationId: 'app_1', documentId: 'doc_1' },
  { k: 'AttachDocumentToApplication', applicationId: 'app_1', documentId: 'doc_3' },
  { k: 'SubmitApplication', applicationId: 'app_1' },
  {
    k: 'CreateApplication', applicationId: 'app_2',
    grain: grain(PRV1, 'nbh', PRD_NBH, TIN1, LOC1), route: 'caqh_plus_supplement',
  },
  { k: 'SubmitApplication', applicationId: 'app_2' },
  {
    k: 'CreateApplication', applicationId: 'app_3',
    grain: grain(PRV1, 'cbh', PRD_CBH, TIN1, LOC1), route: 'payer_portal',
  },
  { k: 'SubmitApplication', applicationId: 'app_3' },

  { k: 'AdvanceClock', days: 30 },

  // ── first claims ────────────────────────────────────────────────────────────────────────
  // The clock stands on 2026-02-04 here, so both dates of service are in the PAST. They used
  // to be 2026-02-09 and 2026-02-11 — five and seven days in the FUTURE — which is a claim
  // billed for a session that had not happened yet. Invariant I3 only checked the date of
  // service against `today` at the END of the fixture, by which point it was true again.
  {
    k: 'CreateClaim', claimId: 'clm_1',
    grain: grain(PRV1, 'mcr', PRD_MCR, TIN1, LOC1), dosIso: isoDate('2026-02-02'),
    lines: [{
      claimLineId: 'cln_1', cpt: '90837', units: 1, minutes: minutes(55),
      chargeCents: 20000, modifiers: [], placeOfService: '11', diagnosisCodes: ['F41.1'],
    }],
  },
  { k: 'SubmitClaim', claimId: 'clm_1' },
  // Sent to the medical plan. Behavioural health at Meridian Choice is carved out to
  // Cascadia Behavioral, so this one is going to come back CO-109.
  {
    k: 'CreateClaim', claimId: 'clm_2',
    grain: grain(PRV1, 'mrd', PRD_MRD, TIN1, LOC1), dosIso: isoDate('2026-02-03'),
    lines: [{
      claimLineId: 'cln_2', cpt: '90834', units: 1, minutes: minutes(45),
      chargeCents: 16000, modifiers: [], placeOfService: '11', diagnosisCodes: ['F33.1'],
    }],
  },
  { k: 'SubmitClaim', claimId: 'clm_2' },

  { k: 'AdvanceClock', days: 30 },

  // ── the independence question ───────────────────────────────────────────────────────────
  // SPEC §5.14: own fixed cost $200.00/mo, own 90837 $125.25, platform 90837 $120.00, so the
  // headline reads 39 sessions/month = 9.0/week at 4.33 weeks to the month. The KEYS are the
  // ones `engine/independence.ts` actually reads (`INDEPENDENCE_KEYS`); the shipped fixtures
  // used to invent their own spelling, and every value here was ignored.
  { k: 'SetIndependenceInput', key: 'own.fixedCostPerMonth', value: { t: 'cents', cents: 20000 } },
  { k: 'SetIndependenceInput', key: 'own.rate.90837', value: { t: 'cents', cents: 12525 } },
  { k: 'SetIndependenceInput', key: 'platform.key', value: { t: 'text', s: 'headway' } },
  { k: 'SetIndependenceInput', key: 'platform.rate.90837', value: { t: 'cents', cents: 12000 } },
  { k: 'SetIndependenceInput', key: 'platform.monthlyFee', value: { t: 'cents', cents: 0 } },
  // Two clients still on the platform's contract at Northbridge. What happens to their
  // coverage if she leaves is NOT knowable from here and the exit panel says so.
  { k: 'SetIndependenceInput', key: 'exit.activeClients.nbh', value: { t: 'int', n: 2 } },
  { k: 'MarkContractHeldByPlatform', payerId: 'nbh', platformKey: 'headway', heldByPlatform: true },
  { k: 'SetIndependenceHorizon', months: 24 },
];

export const soloLmftTulsa: ScenarioFixture = {
  scenarioId: 'solo-lmft-tulsa',
  seed: 101,
  title: 'Solo LMFT, Tulsa',
  blurb:
    'One clinician, her own NPI and tax ID, three applications in flight and two claims already '
    + 'out the door. Medicare moves; the commercial plans do not.',
  events: withEventIds(payloads),
};
