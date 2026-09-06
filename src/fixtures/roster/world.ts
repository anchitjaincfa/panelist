/**
 * A6 roster fixtures.
 *
 * Two things live here:
 *
 *  1. `rosterWorld(scenarioId)` — a compiled-in scenario, folded through `engine/step.ts`.
 *     `view/` needs a `WorldState` and `app/` may not import `engine/**` (Boundary 2), so the
 *     fold happens here and `view/roster.ts` consumes the result. See the note in
 *     `view/roster.ts` about `WorldProvider` still being a Foundation stub.
 *
 *  2. `northgateWorld()` — a hand-built world for the roster tests, carrying enrollment
 *     segments and claims that no operator event can create (the simulator emits those, and
 *     the simulator is a deliberate no-op until agent AS lands). Every number the tests assert
 *     against this world is hand-calculated in `expected.ts`.
 *
 * Shared fixtures under `fixtures/worlds/**` are READ-ONLY here.
 */
import { epochDay } from '../../core/brand';
import type { EpochDay } from '../../core/brand';
import type { EnrollmentSegment } from '../../core/grain';
import type { LocationId, PayerId, ProductId, ProviderId, Tin } from '../../core/ids';
import type { ObservedClaim, ObservedProvider, WorldState } from '../../core/world';
import type { PanelistEvent } from '../../core/events';
import { SIM_START_ISO, world } from '../../engine/step';
import { fromIso, toIso } from '../../engine/dates';
import { SCENARIOS } from '../worlds/index';
import { FIXTURE_NPIS, fullName, practiceName } from '../names';

/** Fold a compiled-in scenario into a world. */
export function rosterWorld(scenarioId: string): WorldState | null {
  for (const s of SCENARIOS) {
    if (s.scenarioId === scenarioId) return world(s.seed, s.events, s.scenarioId);
  }
  return null;
}

export function rosterScenarioIds(): readonly string[] {
  return SCENARIOS.map((s) => s.scenarioId);
}

/** The first compiled-in scenario that actually has a group on it. */
export function firstScenarioWithGroup(): string | null {
  for (const s of SCENARIOS) {
    const w = world(s.seed, s.events, s.scenarioId);
    if (Object.keys(w.observed.groups).length > 0) return s.scenarioId;
  }
  return null;
}

/* ══════════════════════════════ the hand-built test world ══════════════════════════════ */

export const GRP = 'grp_1';
export const TIN: Tin = 'tin_1';
export const LOC: LocationId = 'loc_1';
export const OWNER: ProviderId = 'prv_1';
export const HIRE_A: ProviderId = 'prv_2';
export const HIRE_B: ProviderId = 'prv_3';
export const EVC: PayerId = 'evc';
export const NBH: PayerId = 'nbh';
export const PRD_EVC: ProductId = 'prd_6';
export const PRD_NBH: ProductId = 'prd_2';

const START: EpochDay = fromIso(SIM_START_ISO);

function day(offset: number): EpochDay {
  return epochDay(START + offset);
}

/** Day 0 + 90. The world is inspected here, so every "days ago" number is stable. */
export const TODAY: EpochDay = day(90);

type FixtureLicense = 'LCSW' | 'LPC' | 'LMFT';

function provider(
  id: ProviderId,
  nameIndex: number,
  npiIndex: number,
  license: FixtureLicense,
): ObservedProvider {
  return {
    id,
    legalName: fullName(nameIndex),
    npi: FIXTURE_NPIS[npiIndex] ?? null,
    licenseType: license,
    taxonomyCode: null,
    email: null,
    phone: null,
    dobIso: null,
    ssnLast4: null,
    mailingAddress: null,
    primaryPracticeLocationId: LOC,
    primaryTin: TIN,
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
}

function claim(
  id: `clm_${string}`,
  renderingProviderId: ProviderId,
  dosOffset: number,
  chargeCents: number,
  denied: boolean,
): ObservedClaim {
  const dosDay = day(dosOffset);
  const lineId: `cln_${string}` = `cln_${id}`;
  return {
    id,
    renderingProviderId,
    payerId: EVC,
    productId: PRD_EVC,
    billingTin: TIN,
    serviceLocationId: LOC,
    dosIso: toIso(dosDay),
    dosDay,
    createdOn: dosDay,
    submittedOn: dosDay,
    lifecycle: denied ? 'adjudicated' : 'submitted',
    frequencyCode: '1',
    lines: [{
      id: lineId,
      cpt: '90837',
      units: 1,
      minutes: 55,
      chargeCents,
      modifiers: [],
      placeOfService: '11',
      diagnosisCodes: ['F41.1'],
    }],
    adjudication: denied
      ? {
        receivedOn: day(dosOffset + 21),
        remittanceIso: toIso(day(dosOffset + 21)),
        checkNumber: 'EFT-0000001',
        lines: [{
          claimLineId: lineId,
          allowedCents: 0,
          paidCents: 0,
          patientRespCents: 0,
          deductibleCents: 0,
          copayCents: 0,
          coinsuranceCents: 0,
          contractualAdjCents: 0,
          carcs: ['CO-B7'],
          rarcs: [],
        }],
        claimLevelCarcs: ['CO-B7'],
      }
      : null,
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

/** The owner is credentialed at Evercare. The two new hires are not. */
const OWNER_SEGMENT: EnrollmentSegment = {
  key: { providerId: OWNER, payerId: EVC, productId: PRD_EVC, tin: TIN, locationId: LOC },
  status: 'active',
  effectiveFrom: day(20),
  effectiveToExclusive: null,
  knownFrom: day(25),
};

/**
 * Northgate Behavioral Associates. Three clinicians under one Type-2 NPI and one EIN.
 *
 * Evercare Behavioral does not delegate, so the two associates bulk-added to the roster are
 * NOT credentialed there and their claims deny. Northbridge CAN delegate but has never told
 * this group whether it did — that stays unknown and never becomes `false`.
 */
export const NORTHGATE_EVENTS: readonly PanelistEvent[] = [
  { id: 'ev_1', k: 'CreateGroup', groupId: 'grp_1', name: practiceName(2) },
  { id: 'ev_2', k: 'SetGroupTin', groupId: 'grp_1', tin: TIN },
  { id: 'ev_3', k: 'AddLocationToGroup', groupId: 'grp_1', locationId: LOC },
  { id: 'ev_4', k: 'AddProviderToRoster', groupId: 'grp_1', providerId: OWNER },
  { id: 'ev_5', k: 'BulkAddProvidersToRoster', groupId: 'grp_1', providerIds: [HIRE_A, HIRE_B] },
  {
    id: 'ev_6', k: 'SubmitRosterToPayer', rosterSubmissionId: 'ros_1', groupId: 'grp_1',
    payerId: EVC, productId: PRD_EVC, providerIds: [OWNER, HIRE_A, HIRE_B],
  },
  {
    id: 'ev_7', k: 'SubmitRosterToPayer', rosterSubmissionId: 'ros_2', groupId: 'grp_1',
    payerId: NBH, productId: PRD_NBH, providerIds: [OWNER, HIRE_A, HIRE_B],
  },
];

/**
 * The events fold FIRST, so the handlers under test really ran; then the observations the
 * simulator would have produced are spliced in. Nothing here routes around a handler.
 */
export function northgateWorld(): WorldState {
  const folded = world(7, NORTHGATE_EVENTS, 'a6-northgate');
  return {
    ...folded,
    meta: { ...folded.meta, today: TODAY, daysAdvanced: 90 },
    observed: {
      ...folded.observed,
      providers: {
        prv_1: provider(OWNER, 6, 2, 'LCSW'),
        prv_2: provider(HIRE_A, 11, 3, 'LPC'),
        prv_3: provider(HIRE_B, 17, 4, 'LMFT'),
      },
      locations: {
        loc_1: {
          id: LOC,
          label: 'Northgate office',
          line1: '1140 East Latimer Place',
          city: 'Tulsa',
          stateCode: 'OK',
          postalCode: '74106',
          placeOfService: '11',
        },
      },
      enrollmentSegments: [OWNER_SEGMENT],
      claims: {
        clm_1: claim('clm_1', HIRE_A, 40, 20_000, true),
        clm_2: claim('clm_2', HIRE_B, 45, 20_000, false),
        clm_3: claim('clm_3', OWNER, 50, 20_000, false),
      },
      rosterSubmissions: {
        ...folded.observed.rosterSubmissions,
        // Evercare acknowledged on day 3 and loaded on day 14, bouncing the two hires who were
        // never individually credentialed. Northbridge has done neither in 90 days.
        ros_1: {
          id: 'ros_1',
          groupId: 'grp_1',
          payerId: EVC,
          productId: PRD_EVC,
          providerIds: [OWNER, HIRE_A, HIRE_B],
          submittedOn: START,
          acknowledgedOn: day(3),
          loadedOn: day(14),
          rejectedProviderIds: [HIRE_A, HIRE_B],
        },
      },
    },
  };
}
