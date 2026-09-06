/**
 * THE SEALED CORPUS.
 *
 * N = 300 worlds, seeds 900000-900299 inclusive, fixed in `src/eval/TARGETS.md` before any
 * reasoning code existed. No seed is dropped, re-rolled or excluded — here or anywhere.
 *
 * `src/eval/**` is one of the two zones (the other is `src/test/**`) that may read ground
 * truth: an evaluation that cannot see the answer cannot grade one. `src/engine/**`,
 * `src/view/**` and `src/app/**` have no import path to this file's imports — Boundary 1,
 * checked transitively in CI against a planted violation.
 *
 * WHAT THIS FILE ADDS TO THE SIMULATOR, AND WHY IT IS NOT A LEAK
 * -------------------------------------------------------------
 * The simulator's passive stream hands the operator remittances (`era_835` evidence). It does
 * not hand over the operator's own records, because those were never the world's to give: an
 * operator knows their own NPI, their own tax id, which payer they billed, and which claims
 * they sent. So the eval materialises exactly that operator-side context, and every piece of
 * it is either
 *   (a) IDENTICAL IN ALL 300 WORLDS (the provider record, the location, the single submitted
 *       application, the charge amount, the CPT), or
 *   (b) DERIVED FROM THE OBSERVED STREAM ITSELF (the claim ids, their remittance days, their
 *       CARCs, and — where the stream names it — the payer and product).
 * Neither can separate two worlds that emit identical observations, which is the property
 * `src/test/eval/twin.test.ts` asserts against the reasoner's own output.
 *
 * The one judgement call is the payer for a family whose stream never names one (a single
 * remittance and nothing else). There, the eval takes the world's family-level payer constant.
 * That constant is FAMILY-keyed, never cause-keyed: every world in a collision family shares
 * it whatever its cause, so it is invisible to the twin-world test and cannot be a fingerprint.
 */
import { epochDay, type EpochDay } from '../core/brand';
import { digest } from '../core/canonical';
import type { SubjectRef } from '../core/events';
import type { EnrollmentKey } from '../core/grain';
import type {
  ApplicationId, Carc, ClaimId, ClaimLineId, LocationId, PayerId, ProductId, ProviderId, Tin,
} from '../core/ids';
import type {
  Adjudication, Evidence, ObservedApplication, ObservedClaim, ObservedLocation,
  ObservedProvider, WorldState,
} from '../core/world';
import { fromIso, toIso } from '../engine/dates';
import { applyObservation, initial, SIM_START_ISO } from '../engine/step';
import type { SimObservation } from '../sim/types';
import type { RootCause } from '../sim/internal/causal/causes';
import type { CollisionFamilyId } from '../sim/internal/causal/collisions';
import type { Truth } from '../sim/internal/causal/truth';
import { deriveTruth, truthPayerId } from '../sim/internal/causal/truth';
import { driveThrough } from '../sim/internal/world/driver';

/* ══════════════════════════════ the seal ══════════════════════════════ */

/** First sealed seed. Registered in TARGETS.md before the engine existed. */
export const SEALED_FIRST = 900_000;
/** Sealed sample size. TARGETS.md failure condition 3: a published N other than this fails CI. */
export const SEALED_N = 300;
/** Every sealed world runs under one scenario id, so families are comparable across seeds. */
export const SEALED_SCENARIO = 'sealed';
/** Day 0 of every sealed world — the same integer epoch day the reducer uses. */
export const EVAL_START_DAY: EpochDay = fromIso(SIM_START_ISO);
/** How far each world is driven forward before the reasoner is asked. */
export const EVAL_HORIZON_DAYS = 200;

export function sealedSeeds(): readonly number[] {
  const out: number[] = [];
  for (let i = 0; i < SEALED_N; i += 1) out.push(SEALED_FIRST + i);
  return out;
}

/* ══════════════════════════════ operator-side constants ══════════════════════════════ */

const PRV: ProviderId = 'prv_1';
const TIN: Tin = 'tin_1';
const LOC: LocationId = 'loc_1';
const APP: ApplicationId = 'app_1';

/** Mirrors the product the simulator's own scripts write into their enrollment keys. */
const PRODUCT_OF: Readonly<Record<PayerId, ProductId>> = {
  mcr: 'prd_1', nbh: 'prd_2', cbh: 'prd_3', mrd: 'prd_4',
  smb: 'prd_5', evc: 'prd_6', okm: 'prd_7',
};

/** One charge, one code, in every world. A varying amount would be an observable difference. */
const CHARGE_CENTS = 20_000;
const PAID_ALLOWED_CENTS = 12_000;

function providerRecord(): ObservedProvider {
  return {
    id: PRV,
    legalName: 'Sealed corpus operator',
    npi: '1710982369',
    licenseType: 'LCSW',
    taxonomyCode: '1041C0700X',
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
      caqhProviderId: '10000001',
      lastAttestedOn: EVAL_START_DAY,
      completedSections: [
        'personal', 'education', 'training', 'specialties', 'practice_locations',
        'hospital_affiliations', 'malpractice_insurance', 'work_history', 'disclosure',
        'authorization', 'attestation',
      ],
      authorizedPayerIds: ['mcr', 'nbh', 'cbh', 'mrd', 'smb', 'evc', 'okm'],
    },
  };
}

function locationRecord(): ObservedLocation {
  return {
    id: LOC,
    label: 'Main office',
    line1: '1 Sealed Way',
    city: 'Springfield',
    stateCode: 'OK',
    postalCode: '73000',
    placeOfService: '11',
  };
}

function applicationRecord(key: EnrollmentKey): ObservedApplication {
  return {
    id: APP,
    grain: key,
    route: 'caqh_linked',
    createdOn: EVAL_START_DAY,
    submittedOn: EVAL_START_DAY,
    stage: 'submitted',
    attachedDocumentIds: [],
    payerRequests: [],
    followUps: [],
    approvedOn: null,
    contractSentOn: null,
    countersignedOn: null,
    deniedOn: null,
    withdrawnOn: null,
    withdrawalReason: null,
    supersededByApplicationId: null,
    recredentialDueIso: null,
  };
}

/* ══════════════════════════════ deriving the billed tuple ══════════════════════════════ */

function keyFromSubject(s: SubjectRef): EnrollmentKey | null {
  return s.s === 'enrollment' ? s.key : null;
}

function payerFromSubject(s: SubjectRef): PayerId | null {
  if (s.s === 'enrollment') return s.key.payerId;
  if (s.s === 'payer') return s.payerId;
  return null;
}

/**
 * The five-tuple the operator billed under. Read from the observation stream wherever the
 * stream names it; otherwise from the world's family-level payer constant, which is identical
 * for every cause inside a family.
 */
function billedKey(observations: readonly SimObservation[], truth: Truth): EnrollmentKey {
  for (const o of observations) {
    if (o.o === 'enrollment_segment') return o.segment.key;
  }
  for (const o of observations) {
    if (o.o !== 'evidence') continue;
    const k = keyFromSubject(o.evidence.subject);
    if (k !== null) return k;
  }
  for (const o of observations) {
    if (o.o !== 'evidence') continue;
    const p = payerFromSubject(o.evidence.subject);
    if (p !== null) {
      return { providerId: PRV, payerId: p, productId: PRODUCT_OF[p], tin: TIN, locationId: LOC };
    }
  }
  const fallback = truthPayerId(truth);
  return {
    providerId: PRV,
    payerId: fallback,
    productId: PRODUCT_OF[fallback],
    tin: TIN,
    locationId: LOC,
  };
}

/* ══════════════════════════════ remittance -> claim ══════════════════════════════ */

type RemittanceRow = {
  readonly claimId: ClaimId;
  readonly day: EpochDay;
  readonly carcs: readonly Carc[];
};

/**
 * Every 835 in the stream becomes the claim it adjudicates. This is the ordinary ingest an
 * operator's own system performs: a remittance IS the payer's adjudication record, and the
 * eval reads nothing from it that the operator could not read.
 *
 * Date of service is taken to be the remittance day. The passive stream carries no service
 * date, so the eval fixes ONE cause-independent convention rather than inventing a per-world
 * submission lag. It shifts timely-filing and appeal deadlines and nothing else.
 */
function remittances(evidence: readonly Evidence[]): readonly RemittanceRow[] {
  const seen = new Set<string>();
  const out: RemittanceRow[] = [];
  for (const e of evidence) {
    if (e.source.channel !== 'era_835') continue;
    if (e.content.c !== 'claim_state') continue;
    if (e.subject.s !== 'claim') continue;
    if (seen.has(e.subject.claimId)) continue;
    seen.add(e.subject.claimId);
    out.push({ claimId: e.subject.claimId, day: e.observedOn, carcs: e.content.carcs });
  }
  return out.slice().sort((a, b) => (a.day - b.day) || (a.claimId < b.claimId ? -1 : 1));
}

function adjudicationFor(row: RemittanceRow, lineId: ClaimLineId): Adjudication {
  const denied = row.carcs.length > 0;
  return {
    receivedOn: row.day,
    remittanceIso: toIso(row.day),
    checkNumber: `RA-${row.claimId.slice(4)}-${String(row.day)}`,
    lines: [{
      claimLineId: lineId,
      allowedCents: denied ? 0 : PAID_ALLOWED_CENTS,
      paidCents: denied ? 0 : PAID_ALLOWED_CENTS,
      patientRespCents: 0,
      deductibleCents: 0,
      copayCents: 0,
      coinsuranceCents: 0,
      contractualAdjCents: denied ? CHARGE_CENTS : CHARGE_CENTS - PAID_ALLOWED_CENTS,
      carcs: row.carcs,
      rarcs: [],
    }],
    claimLevelCarcs: row.carcs,
  };
}

function claimFrom(row: RemittanceRow, key: EnrollmentKey): ObservedClaim {
  const lineId: ClaimLineId = `cln_${row.claimId.slice(4)}`;
  return {
    id: row.claimId,
    renderingProviderId: key.providerId,
    payerId: key.payerId,
    productId: key.productId,
    billingTin: key.tin,
    serviceLocationId: key.locationId,
    dosIso: toIso(row.day),
    dosDay: row.day,
    createdOn: row.day,
    submittedOn: row.day,
    lifecycle: 'adjudicated',
    frequencyCode: '1',
    lines: [{
      id: lineId,
      cpt: '90837',
      units: 1,
      minutes: 60,
      chargeCents: CHARGE_CENTS,
      modifiers: [],
      placeOfService: '11',
      diagnosisCodes: ['F41.1'],
    }],
    adjudication: adjudicationFor(row, lineId),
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

/* ══════════════════════════════ the world ══════════════════════════════ */

export type EvalWorld = {
  readonly seed: number;
  readonly truth: Truth;
  readonly rootCause: RootCause;
  readonly secondaryCause: RootCause | null;
  readonly collisionFamilyId: CollisionFamilyId;
  readonly billedKey: EnrollmentKey;
  readonly state: WorldState;
  readonly observations: readonly SimObservation[];
  readonly evidence: readonly Evidence[];
};

export function buildEvalWorld(seed: number): EvalWorld {
  const truth = deriveTruth(seed, SEALED_SCENARIO, EVAL_START_DAY);
  const through = epochDay(EVAL_START_DAY + EVAL_HORIZON_DAYS);
  const observations = driveThrough(
    { seed, scenarioId: SEALED_SCENARIO, startDay: EVAL_START_DAY, pending: [] },
    through,
  );
  const evidence: Evidence[] = [];
  for (const o of observations) if (o.o === 'evidence') evidence.push(o.evidence);

  const key = billedKey(observations, truth);

  const base = initial(seed, SEALED_SCENARIO);
  const claims: Record<string, ObservedClaim> = {};
  for (const row of remittances(evidence)) claims[row.claimId] = claimFrom(row, key);

  let state: WorldState = {
    ...base,
    meta: { ...base.meta, startDay: EVAL_START_DAY, today: through, daysAdvanced: EVAL_HORIZON_DAYS },
    observed: {
      ...base.observed,
      providers: { [PRV]: providerRecord() },
      locations: { [LOC]: locationRecord() },
      applications: { [APP]: applicationRecord(key) },
      claims,
    },
  };
  for (const o of observations) state = applyObservation(state, o);

  return {
    seed,
    truth,
    rootCause: truth.rootCause,
    secondaryCause: truth.secondaryCause,
    collisionFamilyId: truth.collisionFamilyId,
    billedKey: key,
    state,
    observations,
    evidence,
  };
}

export function sealedCorpus(): readonly EvalWorld[] {
  return sealedSeeds().map(buildEvalWorld);
}

/**
 * `canonicalHash(observedEvidence)`, EXCLUDING evidence ids — including them makes every world
 * unique and every twin-world argument vacuous. The projection is exactly the one
 * `src/test/harness/canonical.ts` uses: subject, question, channel, observedOn, issuedOn,
 * assertedEffectiveDate, assertedTermDate, content.
 *
 * Two worlds sharing this hash gave the operator the same artifacts. Anything a reasoner does
 * differently between them, it did on information no operator had.
 */
export function observationHash(evidence: readonly Evidence[]): string {
  return digest(evidence.map((e) => ({
    subject: e.subject,
    question: e.question,
    channel: e.source.channel,
    observedOn: e.observedOn,
    issuedOn: e.issuedOn,
    assertedEffectiveDate: e.assertedEffectiveDate,
    assertedTermDate: e.assertedTermDate,
    content: e.content,
  })));
}
