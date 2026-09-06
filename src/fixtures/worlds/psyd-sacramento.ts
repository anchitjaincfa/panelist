/**
 * A licensed psychologist in Sacramento. Same mechanics, different money: a PsyD is paid at
 * 100% of the Medicare physician fee schedule where an LMFT is paid at 75%, so the identical
 * 90834 is $113.90 here and $85.43 in the Tulsa scenario.
 *
 * This scenario also carries a TIN change mid-stream — the seam where a CO-B7 is born and is
 * invisible to anyone who resolves the enrollment tuple from the provider record.
 */
import { isoDate, minutes } from '../../core/brand';
import type { EventPayload, ScenarioFixture } from './build';
import {
  grain, LOC1, LOC2, PRD_MCR, PRD_NBH, PRD_SMB, PRV1, TIN1, TIN2, withEventIds,
} from './build';
import { FIXTURE_NPIS, fixtureLocation, fullName } from '../names';

const NPI = FIXTURE_NPIS[1] ?? '';
const NAME = fullName(3);
const OFFICE = fixtureLocation(2);

const payloads: readonly EventPayload[] = [
  { k: 'AcknowledgeBanner', banner: 'syntheticData' },

  { k: 'SetProviderField', providerId: PRV1, field: 'legalName', value: NAME },
  { k: 'SetProviderField', providerId: PRV1, field: 'npi', value: NPI },
  { k: 'SetProviderLicenseType', providerId: PRV1, licenseType: 'PsyD' },
  { k: 'SetProviderTaxonomy', providerId: PRV1, taxonomyCode: '103TC0700X' },
  { k: 'SetProviderField', providerId: PRV1, field: 'primaryTin', value: TIN1 },
  { k: 'SetProviderField', providerId: PRV1, field: 'primaryPracticeLocationId', value: LOC1 },
  {
    k: 'Note', subject: { s: 'provider', providerId: PRV1 },
    text: `${NAME}, PsyD — ${OFFICE.line1}, ${OFFICE.city}, ${OFFICE.stateCode}.`,
  },
  // A psychologist does not prescribe, so there is no DEA registration on file and no screen
  // should ever ask for one.
  {
    k: 'AddLicense', providerId: PRV1, documentId: 'doc_1', state: 'CA',
    licenseNumber: 'PSY-CA-31877', expiresIso: isoDate('2027-11-30'),
  },
  {
    k: 'AddDocument', documentId: 'doc_2', subject: { s: 'provider', providerId: PRV1 },
    kind: 'malpractice_coi', label: 'Malpractice COI, $1M/$3M',
    issuedIso: isoDate('2026-01-01'), expiresIso: isoDate('2027-01-01'),
  },
  { k: 'AttestCaqh', providerId: PRV1 },
  { k: 'AuthorizePayerInCaqh', providerId: PRV1, payerId: 'nbh' },
  { k: 'AuthorizePayerInCaqh', providerId: PRV1, payerId: 'smb' },

  {
    k: 'CreateApplication', applicationId: 'app_1',
    grain: grain(PRV1, 'mcr', PRD_MCR, TIN1, LOC1), route: 'pecos_855i',
  },
  { k: 'SubmitApplication', applicationId: 'app_1' },
  {
    k: 'CreateApplication', applicationId: 'app_2',
    grain: grain(PRV1, 'nbh', PRD_NBH, TIN1, LOC1), route: 'caqh_plus_supplement',
  },
  { k: 'SubmitApplication', applicationId: 'app_2' },
  {
    k: 'CreateApplication', applicationId: 'app_3',
    grain: grain(PRV1, 'smb', PRD_SMB, TIN1, LOC1), route: 'portal_plus_pdf',
  },
  { k: 'SubmitApplication', applicationId: 'app_3' },

  { k: 'AdvanceClock', days: 45 },

  {
    k: 'CreateClaim', claimId: 'clm_1',
    grain: grain(PRV1, 'mcr', PRD_MCR, TIN1, LOC1), dosIso: isoDate('2026-02-13'),
    lines: [{
      claimLineId: 'cln_1', cpt: '90834', units: 1, minutes: minutes(45),
      chargeCents: 18000, modifiers: [], placeOfService: '11', diagnosisCodes: ['F43.23'],
    }],
  },
  { k: 'SubmitClaim', claimId: 'clm_1' },

  // Both dates of service sit BEHIND the clock, which stands on 2026-02-19 here. A claim
  // dated after the day it was billed is the kind of thing a biller spots instantly.
  // The practice incorporates and opens a second office. The enrollment was approved at the
  // OLD tin and the OLD location; the new claim carries the new pair. Nothing about the
  // provider record changed in a way that would make this visible.
  { k: 'SetProviderField', providerId: PRV1, field: 'primaryTin', value: TIN2 },
  { k: 'SetProviderField', providerId: PRV1, field: 'primaryPracticeLocationId', value: LOC2 },
  {
    k: 'CreateClaim', claimId: 'clm_2',
    grain: grain(PRV1, 'mcr', PRD_MCR, TIN2, LOC2), dosIso: isoDate('2026-02-17'),
    lines: [{
      claimLineId: 'cln_2', cpt: '90837', units: 1, minutes: minutes(60),
      chargeCents: 22500, modifiers: [], placeOfService: '11', diagnosisCodes: ['F43.23'],
    }],
  },
  { k: 'SubmitClaim', claimId: 'clm_2' },

  { k: 'AdvanceClock', days: 45 },

  { k: 'SetIndependenceInput', key: 'own.fixedCostPerMonth', value: { t: 'cents', cents: 42000 } },
  { k: 'SetIndependenceInput', key: 'own.rate.90837', value: { t: 'cents', cents: 16700 } },
  { k: 'SetIndependenceInput', key: 'platform.key', value: { t: 'text', s: 'alma' } },
  { k: 'SetIndependenceInput', key: 'platform.rate.90837', value: { t: 'cents', cents: 11000 } },
  { k: 'SetIndependenceInput', key: 'platform.monthlyFee', value: { t: 'cents', cents: 7500 } },
  { k: 'SetIndependenceHorizon', months: 24 },
];

export const psydSacramento: ScenarioFixture = {
  scenarioId: 'psyd-sacramento',
  seed: 202,
  title: 'PsyD, Sacramento',
  blurb:
    'A psychologist billing at the full fee schedule, with a tax ID change mid-stream. The same '
    + 'session code, a different number — and one claim that no longer matches the enrollment '
    + 'it was approved under.',
  events: withEventIds(payloads),
};
