/**
 * A world with a REAL remittance on it.
 *
 * The simulator is still a deterministic no-op world, so no scenario has an adjudicated claim
 * yet, and every invariant quantified over adjudicated lines would be VACUOUSLY GREEN. A
 * vacuous invariant is worse than no invariant: it reports success.
 *
 * So this fixture attaches a remittance whose numbers were worked out BY HAND in
 * `fixtures/expected/handcalc.ts` — allowed 12525, deductible 5000, coinsurance 1505, patient
 * responsibility 6505, plan payment 6020 as the residual — and the crosscheck runs over it.
 * Nothing here is produced by the code it is used to check.
 */
import { epochDay, isoDate, minutes } from '../../core/brand';
import type { PanelistEvent } from '../../core/events';
import type { ClaimId } from '../../core/ids';
import type { Adjudication, ObservedClaim, ObservedProvider, WorldState } from '../../core/world';
import { world } from '../../engine/step';
import { DEDUCTIBLE_CASE } from '../expected/handcalc';
import { grain, LOC1, PRD_MCR, PRV1, TIN1, withEventIds } from '../worlds/build';
import type { EventPayload } from '../worlds/build';

export const ADJUDICATED_SCENARIO_ID = 'revenue-adjudicated';
export const ADJUDICATED_SEED = 404;

/** DOS 2026-03-15 — the date `handcalc.TIMELY_FILING_DOS` pins the filing deadline on. */
export const FIXTURE_DOS_ISO = '2026-03-15';
/** Denial received 2026-06-20 — the date `handcalc.APPEAL_DENIAL_DATE` pins the appeal on. */
export const FIXTURE_DENIAL_ISO = '2026-06-20';

const payloads: readonly EventPayload[] = [
  { k: 'AdvanceClock', days: 80 },
  {
    k: 'CreateClaim',
    claimId: 'clm_1',
    grain: grain(PRV1, 'mcr', PRD_MCR, TIN1, LOC1),
    dosIso: isoDate(FIXTURE_DOS_ISO),
    lines: [{
      claimLineId: 'cln_1',
      cpt: '90837',
      units: 1,
      minutes: minutes(55),
      chargeCents: 20000,
      modifiers: [],
      placeOfService: '11',
      diagnosisCodes: ['F41.1'],
    }],
  },
  { k: 'SubmitClaim', claimId: 'clm_1' },
  // A second session, held rather than filed, so the hold exposure has something to say.
  {
    k: 'CreateClaim',
    claimId: 'clm_2',
    grain: grain(PRV1, 'mcr', PRD_MCR, TIN1, LOC1),
    dosIso: isoDate('2026-03-16'),
    lines: [{
      claimLineId: 'cln_2',
      cpt: '90834',
      units: 1,
      minutes: minutes(45),
      chargeCents: 16000,
      modifiers: [],
      placeOfService: '11',
      diagnosisCodes: ['F33.1'],
    }],
  },
  { k: 'AdvanceClock', days: 60 },
];

export const adjudicatedEvents: readonly PanelistEvent[] = withEventIds(payloads);

/**
 * The remittance. Every number is transcribed from `handcalc.DEDUCTIBLE_CASE`, not computed:
 *   allowed 12525, deductible 5000, copay 0, coinsurance 1505
 *   patient responsibility = 5000 + 0 + 1505 = 6505
 *   plan payment          = 12525 - 6505     = 6020   (the residual)
 *   contractual adjustment = 20000 - 12525   = 7475
 */
const REMITTANCE: Adjudication = {
  receivedOn: epochDay(0),
  remittanceIso: isoDate('2026-05-04'),
  checkNumber: 'RA-000119',
  claimLevelCarcs: [],
  lines: [{
    claimLineId: 'cln_1',
    allowedCents: DEDUCTIBLE_CASE.allowedCents,
    paidCents: DEDUCTIBLE_CASE.planPaidCents,
    patientRespCents: DEDUCTIBLE_CASE.patientRespCents,
    deductibleCents: DEDUCTIBLE_CASE.deductibleApplied,
    copayCents: DEDUCTIBLE_CASE.copayAppliedCents,
    coinsuranceCents: DEDUCTIBLE_CASE.coinsuranceCents,
    contractualAdjCents: 7475,
    carcs: ['PR-1', 'PR-2'],
    rarcs: [],
  }],
};

/**
 * The rendering clinician. `SetProviderLicenseType` belongs to A5 and is still a stub, so the
 * provider record is placed here directly rather than through the reducer. Without a license
 * type the Medicare differential is unknown and every projected amount would be unknown too,
 * which would make this fixture useless for the thing it exists to pin.
 */
const FIXTURE_PROVIDER: ObservedProvider = {
  id: PRV1,
  legalName: 'Fixture Clinician',
  npi: null,
  licenseType: 'LMFT',
  taxonomyCode: null,
  email: null,
  phone: null,
  dobIso: null,
  ssnLast4: null,
  mailingAddress: null,
  primaryPracticeLocationId: LOC1,
  primaryTin: TIN1,
  medicareIdPtan: null,
  medicaidId: null,
  gender: null,
  languages: [],
  licenses: [],
  workHistory: [],
  caqh: {
    caqhProviderId: null,
    lastAttestedOn: null,
    completedSections: [],
    authorizedPayerIds: [],
  },
};

/** A world where `clm_1` has a remittance and `clm_2` has not. */
export function adjudicatedWorld(): WorldState {
  const built = world(ADJUDICATED_SEED, adjudicatedEvents, ADJUDICATED_SCENARIO_ID);
  const base: WorldState = {
    ...built,
    observed: {
      ...built.observed,
      providers: { ...built.observed.providers, [PRV1]: FIXTURE_PROVIDER },
    },
  };
  const claimId: ClaimId = 'clm_1';
  const claim: ObservedClaim | undefined = base.observed.claims[claimId];
  if (claim === undefined) return base;
  const received = epochDay(claim.dosDay + 50);
  const next: ObservedClaim = {
    ...claim,
    lifecycle: 'adjudicated',
    adjudication: { ...REMITTANCE, receivedOn: received },
  };
  return {
    ...base,
    observed: { ...base.observed, claims: { ...base.observed.claims, [claimId]: next } },
  };
}

/** The same world, with the remittance carrying a denial so the appeal clock is real. */
export function deniedWorld(): WorldState {
  const base = adjudicatedWorld();
  const claimId: ClaimId = 'clm_1';
  const claim: ObservedClaim | undefined = base.observed.claims[claimId];
  if (claim === undefined || claim.adjudication === null) return base;
  const line = claim.adjudication.lines[0];
  if (line === undefined) return base;
  const denied: Adjudication = {
    ...claim.adjudication,
    claimLevelCarcs: ['CO-B7'],
    lines: [{
      ...line,
      allowedCents: 0,
      paidCents: 0,
      patientRespCents: 0,
      deductibleCents: 0,
      copayCents: 0,
      coinsuranceCents: 0,
      contractualAdjCents: 0,
      carcs: ['CO-B7'],
    }],
  };
  const next: ObservedClaim = { ...claim, adjudication: denied };
  return {
    ...base,
    observed: { ...base.observed, claims: { ...base.observed.claims, [claimId]: next } },
  };
}
