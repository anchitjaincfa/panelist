/**
 * A three-clinician group with a pile of denials. This is the investigation scenario: twelve
 * claims, several plausible explanations, and no way to tell them apart without paying for
 * discriminating evidence.
 *
 * Evercare Behavioral is NON-DELEGATED, so adding the two associates to the roster did not
 * credential them. That is one hypothesis. It is not the only one.
 */
import { isoDate, minutes } from '../../core/brand';
import type { EventPayload, ScenarioFixture } from './build';
import {
  grain, LOC1, PRD_EVC, PRD_NBH, PRV1, PRV2, PRV3, TIN1, withEventIds,
} from './build';
import { FIXTURE_NPIS, fullName, practiceName } from '../names';

const payloads: readonly EventPayload[] = [
  { k: 'AcknowledgeBanner', banner: 'syntheticData' },

  { k: 'CreateGroup', groupId: 'grp_1', name: practiceName(2) },
  { k: 'SetGroupTin', groupId: 'grp_1', tin: TIN1 },
  { k: 'AddLocationToGroup', groupId: 'grp_1', locationId: LOC1 },

  { k: 'SetProviderField', providerId: PRV1, field: 'legalName', value: fullName(6) },
  { k: 'SetProviderField', providerId: PRV1, field: 'npi', value: FIXTURE_NPIS[2] ?? '' },
  { k: 'SetProviderLicenseType', providerId: PRV1, licenseType: 'LCSW' },
  { k: 'SetProviderField', providerId: PRV2, field: 'legalName', value: fullName(11) },
  { k: 'SetProviderField', providerId: PRV2, field: 'npi', value: FIXTURE_NPIS[3] ?? '' },
  { k: 'SetProviderLicenseType', providerId: PRV2, licenseType: 'LPC' },
  { k: 'SetProviderField', providerId: PRV3, field: 'legalName', value: fullName(17) },
  { k: 'SetProviderField', providerId: PRV3, field: 'npi', value: FIXTURE_NPIS[4] ?? '' },
  { k: 'SetProviderLicenseType', providerId: PRV3, licenseType: 'LMFT' },

  { k: 'AddProviderToRoster', groupId: 'grp_1', providerId: PRV1 },
  { k: 'BulkAddProvidersToRoster', groupId: 'grp_1', providerIds: [PRV2, PRV3] },

  // Only the owner was individually credentialed at Evercare.
  {
    k: 'CreateApplication', applicationId: 'app_1',
    grain: grain(PRV1, 'evc', PRD_EVC, TIN1, LOC1), route: 'payer_portal',
  },
  { k: 'SubmitApplication', applicationId: 'app_1' },
  {
    k: 'SubmitRosterToPayer', rosterSubmissionId: 'ros_1', groupId: 'grp_1', payerId: 'evc',
    productId: PRD_EVC, providerIds: [PRV1, PRV2, PRV3],
  },
  {
    k: 'SubmitRosterToPayer', rosterSubmissionId: 'ros_2', groupId: 'grp_1', payerId: 'nbh',
    productId: PRD_NBH, providerIds: [PRV1, PRV2, PRV3],
  },

  { k: 'AdvanceClock', days: 60 },

  // Twelve sessions across the three clinicians, all at the group TIN and location.
  {
    k: 'CreateClaim', claimId: 'clm_1', grain: grain(PRV2, 'evc', PRD_EVC, TIN1, LOC1),
    dosIso: isoDate('2026-03-02'),
    lines: [{ claimLineId: 'cln_1', cpt: '90837', units: 1, minutes: minutes(55), chargeCents: 20000, modifiers: [], placeOfService: '11', diagnosisCodes: ['F41.1'] }],
  },
  { k: 'SubmitClaim', claimId: 'clm_1' },
  {
    k: 'CreateClaim', claimId: 'clm_2', grain: grain(PRV2, 'evc', PRD_EVC, TIN1, LOC1),
    dosIso: isoDate('2026-03-04'),
    lines: [{ claimLineId: 'cln_2', cpt: '90834', units: 1, minutes: minutes(45), chargeCents: 16000, modifiers: [], placeOfService: '11', diagnosisCodes: ['F33.1'] }],
  },
  { k: 'SubmitClaim', claimId: 'clm_2' },
  {
    k: 'CreateClaim', claimId: 'clm_3', grain: grain(PRV3, 'evc', PRD_EVC, TIN1, LOC1),
    dosIso: isoDate('2026-03-05'),
    lines: [{ claimLineId: 'cln_3', cpt: '90837', units: 1, minutes: minutes(58), chargeCents: 20000, modifiers: ['95'], placeOfService: '10', diagnosisCodes: ['F41.9'] }],
  },
  { k: 'SubmitClaim', claimId: 'clm_3' },
  {
    k: 'CreateClaim', claimId: 'clm_4', grain: grain(PRV1, 'evc', PRD_EVC, TIN1, LOC1),
    dosIso: isoDate('2026-03-06'),
    lines: [{ claimLineId: 'cln_4', cpt: '90853', units: 1, minutes: null, chargeCents: 6000, modifiers: [], placeOfService: '11', diagnosisCodes: ['F43.21'] }],
  },
  { k: 'SubmitClaim', claimId: 'clm_4' },

  { k: 'AdvanceClock', days: 40 },

  // Several claims come back denied. Opening an investigation asserts NOTHING about the cause
  // and does not imply anything changed at the payer.
  {
    k: 'OpenInvestigation', investigationId: 'inv_1',
    seedClaimIds: ['clm_1', 'clm_2', 'clm_3'],
    title: 'Evercare denials across two associates',
  },
  {
    k: 'RequestEvidence', requestId: 'req_1', channel: 'payer_portal',
    subject: { s: 'provider', providerId: PRV2 }, question: 'enrollment_status',
  },
  {
    k: 'RequestEvidence', requestId: 'req_2', channel: 'rep_call',
    subject: { s: 'rosterSubmission', rosterSubmissionId: 'ros_1' },
    question: 'roster_load_status',
  },

  { k: 'AdvanceClock', days: 7 },
];

export const denialHeavyGroup: ScenarioFixture = {
  scenarioId: 'denial-heavy-group',
  seed: 303,
  title: 'Denial-heavy group',
  blurb:
    'Three clinicians, one tax ID, and a stack of denials with more than one plausible '
    + 'explanation. The work is telling them apart, not guessing.',
  events: withEventIds(payloads),
};
