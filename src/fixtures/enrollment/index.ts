/**
 * Hand-built worlds for the enrollment reasoner — A2.
 *
 * These are NOT scenarios. A scenario is a list of operator EVENTS replayed through `step`.
 * These are `WorldState` values assembled directly, because the reasoner has to be provable
 * against observations that the simulator does not yet emit — and because a reasoner tested
 * only through the generator that produced its inputs is tested against itself.
 *
 * Everything here is invented. No real payer, person, practice or claim appears.
 */
import { epochDay, isoDate, minutes } from '../../core/brand';
import type { EpochDay, IsoDate } from '../../core/brand';
import type { EvidenceChannel, EvidenceQuestion } from '../../core/events';
import type { EnrollmentKey, EnrollmentSegment, EnrollmentStatus } from '../../core/grain';
import { termDateToExclusive } from '../../core/grain';
import type {
  ApplicationId, Carc, ClaimId, EvidenceId, LocationId, PayerId, ProductId, ProviderId,
  RosterSubmissionId, Tin,
} from '../../core/ids';
import type {
  Adjudication, AdjudicatedLine, Evidence, EvidenceContent, ObservedApplication, ObservedClaim,
  ObservedClaimLine, ObservedProvider, ObservedRosterSubmission, WorldState,
} from '../../core/world';
import { channelPrior } from '../../data/rulebook/channels';
import { fromIso } from '../../engine/dates';
import { initial } from '../../engine/step';

const PRV1: ProviderId = 'prv_1';
const PRV2: ProviderId = 'prv_2';
const PRV3: ProviderId = 'prv_3';
const TIN_GROUP: Tin = 'tin_1';
const TIN_SOLO: Tin = 'tin_2';
const LOC_MAIN: LocationId = 'loc_1';
const LOC_SATELLITE: LocationId = 'loc_2';
const PRD_EVC: ProductId = 'prd_6';
const PRD_NBH: ProductId = 'prd_2';

export const FIXTURE_IDS = {
  PRV1, PRV2, PRV3, TIN_GROUP, TIN_SOLO, LOC_MAIN, LOC_SATELLITE, PRD_EVC, PRD_NBH,
};

export function key(
  providerId: ProviderId,
  payerId: PayerId,
  productId: ProductId,
  tin: Tin,
  locationId: LocationId,
): EnrollmentKey {
  return { providerId, payerId, productId, tin, locationId };
}

function provider(id: ProviderId, name: string, npi: string | null): ObservedProvider {
  return {
    id,
    legalName: name,
    npi,
    licenseType: 'LCSW',
    taxonomyCode: '1041C0700X',
    email: null,
    phone: null,
    dobIso: null,
    ssnLast4: null,
    mailingAddress: null,
    primaryPracticeLocationId: LOC_MAIN,
    primaryTin: TIN_GROUP,
    medicareIdPtan: null,
    medicaidId: null,
    gender: null,
    languages: [],
    licenses: [],
    workHistory: [],
    caqh: {
      caqhProviderId: '10000001',
      lastAttestedOn: fromIso('2026-01-05'),
      completedSections: [],
      authorizedPayerIds: ['evc', 'nbh'],
    },
  };
}

export type ClaimSpec = {
  readonly id: ClaimId;
  readonly providerId: ProviderId;
  readonly payerId: PayerId;
  readonly productId: ProductId;
  readonly tin: Tin;
  readonly locationId: LocationId;
  readonly dosIso: string;
  readonly submittedIso: string;
  readonly remittanceIso: string;
  readonly chargeCents: number;
  readonly carcs: readonly Carc[];
};

export function claim(spec: ClaimSpec, lineOrdinal: number): ObservedClaim {
  const line: ObservedClaimLine = {
    id: `cln_${String(lineOrdinal)}`,
    cpt: '90837',
    units: 1,
    minutes: minutes(55),
    chargeCents: spec.chargeCents,
    modifiers: [],
    placeOfService: '11',
    diagnosisCodes: ['F41.1'],
  };
  const adjLine: AdjudicatedLine = {
    claimLineId: line.id,
    allowedCents: 0,
    paidCents: 0,
    patientRespCents: 0,
    deductibleCents: 0,
    copayCents: 0,
    coinsuranceCents: 0,
    contractualAdjCents: 0,
    carcs: spec.carcs,
    rarcs: [],
  };
  const adjudication: Adjudication = {
    receivedOn: fromIso(spec.remittanceIso),
    remittanceIso: isoDate(spec.remittanceIso),
    checkNumber: `EFT-${spec.id}`,
    lines: [adjLine],
    claimLevelCarcs: [],
  };
  return {
    id: spec.id,
    renderingProviderId: spec.providerId,
    payerId: spec.payerId,
    productId: spec.productId,
    billingTin: spec.tin,
    serviceLocationId: spec.locationId,
    dosIso: isoDate(spec.dosIso),
    dosDay: fromIso(spec.dosIso),
    createdOn: fromIso(spec.submittedIso),
    submittedOn: fromIso(spec.submittedIso),
    lifecycle: 'adjudicated',
    frequencyCode: '1',
    lines: [line],
    adjudication,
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

export function segment(
  k: EnrollmentKey,
  status: EnrollmentStatus,
  effectiveFromIso: string,
  termInclusiveIso: string | null,
  knownFromIso: string,
): EnrollmentSegment {
  return {
    key: k,
    status,
    effectiveFrom: fromIso(effectiveFromIso),
    effectiveToExclusive: termInclusiveIso === null
      ? null
      : termDateToExclusive(fromIso(termInclusiveIso)),
    knownFrom: fromIso(knownFromIso),
  };
}

export type EvidenceSpec = {
  readonly id: EvidenceId;
  readonly channel: EvidenceChannel;
  readonly question: EvidenceQuestion;
  readonly subjectKind: 'enrollment' | 'provider' | 'payer';
  readonly key: EnrollmentKey;
  readonly observedOnIso: string;
  readonly issuedOnIso: string | null;
  readonly content: EvidenceContent;
};

export function evidence(spec: EvidenceSpec): Evidence {
  const prior = channelPrior(spec.channel);
  const rank = prior === null ? 99 : prior.channelRank;
  const observedOn: EpochDay = fromIso(spec.observedOnIso);
  const issued: IsoDate | null = spec.issuedOnIso === null ? null : isoDate(spec.issuedOnIso);
  return {
    id: spec.id,
    subject: spec.subjectKind === 'enrollment'
      ? { s: 'enrollment', key: spec.key }
      : spec.subjectKind === 'provider'
        ? { s: 'provider', providerId: spec.key.providerId }
        : { s: 'payer', payerId: spec.key.payerId },
    question: spec.question,
    source: {
      channel: spec.channel,
      locator: `fixture/${spec.id}`,
      requestId: null,
      priorCorrectBp: prior === null ? 5000 : prior.priorCorrectBp,
      isDocumentary: prior === null ? false : prior.isDocumentary,
    },
    observedOn,
    issuedOn: issued,
    assertedEffectiveDate: null,
    assertedTermDate: null,
    content: spec.content,
    supersedes: null,
    supersededBy: null,
    supersessionBasis: 'none',
    contradictionIds: [],
    cost: { actions: 0, latencyDays: 0, moneyCents: 0 },
    confirmation: {
      criterion: prior === null ? 'never_confirming' : prior.criterion,
      requiresCorroborationFrom: prior === null ? [] : prior.requiresCorroborationFrom,
      minimumCorroboratingSources: prior === null ? 1 : prior.minimumCorroboratingSources,
    },
    ord: [observedOn, rank, spec.id],
  };
}

export function application(
  id: ApplicationId,
  k: EnrollmentKey,
  submittedIso: string,
  approvedIso: string | null,
): ObservedApplication {
  return {
    id,
    grain: k,
    route: 'payer_portal',
    createdOn: fromIso(submittedIso),
    submittedOn: fromIso(submittedIso),
    stage: approvedIso === null ? 'in_review' : 'approved',
    attachedDocumentIds: [],
    payerRequests: [],
    followUps: [],
    approvedOn: approvedIso === null ? null : fromIso(approvedIso),
    contractSentOn: null,
    countersignedOn: null,
    deniedOn: null,
    withdrawnOn: null,
    withdrawalReason: null,
    supersededByApplicationId: null,
    recredentialDueIso: null,
  };
}

export function rosterSubmission(
  id: RosterSubmissionId,
  payerId: PayerId,
  productId: ProductId,
  providerIds: readonly ProviderId[],
  submittedIso: string,
): ObservedRosterSubmission {
  return {
    id,
    groupId: 'grp_1',
    payerId,
    productId,
    providerIds,
    submittedOn: fromIso(submittedIso),
    acknowledgedOn: fromIso(submittedIso),
    loadedOn: null,
    rejectedProviderIds: [],
  };
}

export type FixtureWorldInput = {
  readonly scenarioId: string;
  readonly seed: number;
  readonly todayIso: string;
  readonly providers: readonly ObservedProvider[];
  readonly claims: readonly ObservedClaim[];
  readonly segments: readonly EnrollmentSegment[];
  readonly evidence: readonly Evidence[];
  readonly applications?: readonly ObservedApplication[] | undefined;
  readonly rosterSubmissions?: readonly ObservedRosterSubmission[] | undefined;
};

export function buildWorld(input: FixtureWorldInput): WorldState {
  const base = initial(input.seed, input.scenarioId);
  const today: EpochDay = fromIso(input.todayIso);
  const providers: Record<string, ObservedProvider> = {};
  for (const p of input.providers) providers[p.id] = p;
  const claims: Record<string, ObservedClaim> = {};
  for (const c of input.claims) claims[c.id] = c;
  const applications: Record<string, ObservedApplication> = {};
  for (const a of input.applications ?? []) applications[a.id] = a;
  const rosterSubmissions: Record<string, ObservedRosterSubmission> = {};
  for (const r of input.rosterSubmissions ?? []) rosterSubmissions[r.id] = r;
  return {
    ...base,
    meta: {
      ...base.meta,
      today,
      daysAdvanced: today - base.meta.startDay,
    },
    observed: {
      ...base.observed,
      providers,
      claims,
      applications,
      rosterSubmissions,
      enrollmentSegments: input.segments,
      evidence: input.evidence,
      locations: {
        [LOC_MAIN]: {
          id: LOC_MAIN, label: 'Main office', line1: '1 Example Way', city: 'Tulsa',
          stateCode: 'OK', postalCode: '74103', placeOfService: '11',
        },
        [LOC_SATELLITE]: {
          id: LOC_SATELLITE, label: 'Satellite office', line1: '2 Example Way', city: 'Tulsa',
          stateCode: 'OK', postalCode: '74104', placeOfService: '11',
        },
      },
    },
  };
}

/* ══════════════════════════ world 1 — the TIN trap ══════════════════════════ */

const TIN_TRAP_CLAIM: ClaimSpec = {
  id: 'clm_1',
  providerId: PRV1,
  payerId: 'nbh',
  productId: PRD_NBH,
  tin: TIN_SOLO,
  locationId: LOC_MAIN,
  dosIso: '2026-03-02',
  submittedIso: '2026-03-04',
  remittanceIso: '2026-03-30',
  chargeCents: 20000,
  carcs: ['CO-B7'],
};

/**
 * A CO-B7 that is NOT a date gap: the clinician is active with this payer on that day under a
 * different tax ID. Invisible to anyone who resolves the tuple from the provider record.
 */
export const tinMismatchWorld: WorldState = buildWorld({
  scenarioId: 'fixture-tin-mismatch',
  seed: 901,
  todayIso: '2026-04-15',
  providers: [provider(PRV1, 'Fixture Clinician One', '1234567893')],
  claims: [claim(TIN_TRAP_CLAIM, 1)],
  segments: [
    segment(
      key(PRV1, 'nbh', PRD_NBH, TIN_GROUP, LOC_MAIN),
      'active', '2026-01-15', null, '2026-02-01',
    ),
  ],
  evidence: [
    evidence({
      id: 'evd_1',
      channel: 'welcome_letter',
      question: 'effective_date',
      subjectKind: 'enrollment',
      key: key(PRV1, 'nbh', PRD_NBH, TIN_GROUP, LOC_MAIN),
      observedOnIso: '2026-02-01',
      issuedOnIso: '2026-01-15',
      content: { c: 'effective_date', dateIso: isoDate('2026-01-15') },
    }),
  ],
});

/* ══════════════════════ world 2 — twelve denials, one group ══════════════════════ */

const TWELVE: readonly ClaimSpec[] = ((): readonly ClaimSpec[] => {
  const out: ClaimSpec[] = [];
  const providers: readonly ProviderId[] = [PRV2, PRV3];
  const days = ['02', '04', '05', '06', '09', '11'];
  let n = 0;
  for (const p of providers) {
    for (const d of days) {
      n += 1;
      out.push({
        id: `clm_${String(n)}`,
        providerId: p,
        payerId: 'evc',
        productId: PRD_EVC,
        tin: TIN_GROUP,
        locationId: LOC_MAIN,
        dosIso: `2026-03-${d}`,
        submittedIso: `2026-03-${d}`,
        remittanceIso: '2026-04-06',
        chargeCents: 20000,
        carcs: ['CO-B7'],
      });
    }
  }
  return out;
})();

/**
 * The payoff case. Twelve CO-B7 denials across two associates at one non-delegated payer,
 * one tax ID, one location. There is more than one explanation and the point of the product
 * is telling them apart, not writing twelve letters.
 */
export const twelveDenialWorld: WorldState = buildWorld({
  scenarioId: 'fixture-twelve-denials',
  seed: 902,
  todayIso: '2026-04-20',
  providers: [
    provider(PRV1, 'Fixture Owner', '1234567893'),
    provider(PRV2, 'Fixture Associate One', '1245319599'),
    provider(PRV3, 'Fixture Associate Two', '1417918293'),
  ],
  claims: TWELVE.map((s, i) => claim(s, i + 1)),
  segments: [
    segment(
      key(PRV1, 'evc', PRD_EVC, TIN_GROUP, LOC_MAIN),
      'active', '2026-01-10', null, '2026-01-20',
    ),
  ],
  applications: [
    application('app_1', key(PRV1, 'evc', PRD_EVC, TIN_GROUP, LOC_MAIN), '2025-10-01', '2026-01-10'),
  ],
  rosterSubmissions: [
    rosterSubmission('ros_1', 'evc', PRD_EVC, [PRV1, PRV2, PRV3], '2026-01-05'),
  ],
  evidence: [
    evidence({
      id: 'evd_1',
      channel: 'rep_call',
      question: 'enrollment_status',
      subjectKind: 'provider',
      key: key(PRV2, 'evc', PRD_EVC, TIN_GROUP, LOC_MAIN),
      observedOnIso: '2026-04-10',
      issuedOnIso: null,
      content: { c: 'enrollment_state', state: 'not_started' },
    }),
  ],
});

/** The same twelve denials, plus a documentary answer that the group is not delegated. */
export const twelveDenialWorldWithDocumentaryEvidence: WorldState = buildWorld({
  scenarioId: 'fixture-twelve-denials-doc',
  seed: 903,
  todayIso: '2026-04-20',
  providers: [
    provider(PRV1, 'Fixture Owner', '1234567893'),
    provider(PRV2, 'Fixture Associate One', '1245319599'),
    provider(PRV3, 'Fixture Associate Two', '1417918293'),
  ],
  claims: TWELVE.map((s, i) => claim(s, i + 1)),
  segments: [
    segment(
      key(PRV1, 'evc', PRD_EVC, TIN_GROUP, LOC_MAIN),
      'active', '2026-01-10', null, '2026-01-20',
    ),
  ],
  applications: [
    application('app_1', key(PRV1, 'evc', PRD_EVC, TIN_GROUP, LOC_MAIN), '2025-10-01', '2026-01-10'),
  ],
  rosterSubmissions: [
    rosterSubmission('ros_1', 'evc', PRD_EVC, [PRV1, PRV2, PRV3], '2026-01-05'),
  ],
  evidence: [
    evidence({
      id: 'evd_1',
      channel: 'rep_call',
      question: 'enrollment_status',
      subjectKind: 'provider',
      key: key(PRV2, 'evc', PRD_EVC, TIN_GROUP, LOC_MAIN),
      observedOnIso: '2026-04-10',
      issuedOnIso: null,
      content: { c: 'enrollment_state', state: 'not_started' },
    }),
    evidence({
      id: 'evd_2',
      channel: 'email',
      question: 'delegation_status',
      subjectKind: 'payer',
      key: key(PRV2, 'evc', PRD_EVC, TIN_GROUP, LOC_MAIN),
      observedOnIso: '2026-04-14',
      issuedOnIso: '2026-04-14',
      content: { c: 'delegation', delegated: false },
    }),
    evidence({
      id: 'evd_3',
      channel: 'era_835',
      question: 'claim_status',
      subjectKind: 'provider',
      key: key(PRV2, 'evc', PRD_EVC, TIN_GROUP, LOC_MAIN),
      observedOnIso: '2026-04-06',
      issuedOnIso: '2026-04-06',
      content: { c: 'claim_state', lifecycle: 'adjudicated', carcs: ['CO-B7'] },
    }),
  ],
});

/* ══════════════════ world 3 — approved in time, roster loaded late ══════════════════ */

const LAG_CLAIM: ClaimSpec = {
  id: 'clm_1',
  providerId: PRV1,
  payerId: 'nbh',
  productId: PRD_NBH,
  tin: TIN_GROUP,
  locationId: LOC_MAIN,
  dosIso: '2026-03-02',
  submittedIso: '2026-03-03',
  remittanceIso: '2026-03-28',
  chargeCents: 20000,
  carcs: ['CO-B7'],
};

/**
 * The effective date covers the date of service; the operator could not have known the segment
 * existed until well after the claim was submitted. That window is where CO-B7 is born even
 * when nothing went wrong.
 */
export const rosterLagWorld: WorldState = buildWorld({
  scenarioId: 'fixture-roster-lag',
  seed: 904,
  todayIso: '2026-04-15',
  providers: [provider(PRV1, 'Fixture Clinician One', '1234567893')],
  claims: [claim(LAG_CLAIM, 1)],
  segments: [
    segment(
      key(PRV1, 'nbh', PRD_NBH, TIN_GROUP, LOC_MAIN),
      'active', '2026-02-01', null, '2026-04-01',
    ),
  ],
  evidence: [
    evidence({
      id: 'evd_1',
      channel: 'welcome_letter',
      question: 'effective_date',
      subjectKind: 'enrollment',
      key: key(PRV1, 'nbh', PRD_NBH, TIN_GROUP, LOC_MAIN),
      observedOnIso: '2026-04-01',
      issuedOnIso: '2026-02-01',
      content: { c: 'effective_date', dateIso: isoDate('2026-02-01') },
    }),
    evidence({
      id: 'evd_2',
      channel: 'roster_file',
      question: 'roster_load_status',
      subjectKind: 'enrollment',
      key: key(PRV1, 'nbh', PRD_NBH, TIN_GROUP, LOC_MAIN),
      observedOnIso: '2026-04-02',
      issuedOnIso: '2026-04-01',
      content: { c: 'roster_load', loadedOnIso: isoDate('2026-04-01') },
    }),
  ],
});

/* ══════════════════════ world 4 — genuinely insufficient evidence ══════════════════════ */

const BARE_CLAIM: ClaimSpec = {
  id: 'clm_1',
  providerId: PRV1,
  payerId: 'nbh',
  productId: PRD_NBH,
  tin: TIN_GROUP,
  locationId: LOC_MAIN,
  dosIso: '2026-03-02',
  submittedIso: '2026-03-03',
  remittanceIso: '2026-03-28',
  chargeCents: 20000,
  carcs: ['CO-B7'],
};

/**
 * A CO-B7 and nothing else. No segment, no evidence, no roster, no application. Several
 * mechanisms fit equally, so the honest output is an abstention — not a guess and not
 * "something we did not model".
 */
export const insufficientEvidenceWorld: WorldState = buildWorld({
  scenarioId: 'fixture-insufficient',
  seed: 905,
  todayIso: '2026-04-15',
  providers: [provider(PRV1, 'Fixture Clinician One', '1234567893')],
  claims: [claim(BARE_CLAIM, 1)],
  segments: [],
  applications: [
    application('app_1', key(PRV1, 'nbh', PRD_NBH, TIN_GROUP, LOC_MAIN), '2026-01-02', null),
  ],
  evidence: [],
});


/* ══════════════════ world 5 — a contradiction and a supersession ══════════════════ */

const CONTRADICTION_CLAIM: ClaimSpec = {
  id: 'clm_1',
  providerId: PRV1,
  payerId: 'nbh',
  productId: PRD_NBH,
  tin: TIN_GROUP,
  locationId: LOC_MAIN,
  dosIso: '2026-03-02',
  submittedIso: '2026-03-03',
  remittanceIso: '2026-03-28',
  chargeCents: 20000,
  carcs: ['CO-B7'],
};

/**
 * Two REP CALLS about the same subject and question on different days — a supersession
 * candidate — and one cross-channel disagreement, which is a CONTRADICTION and is never
 * resolved for you.
 */
export const contradictionWorld: WorldState = ((): WorldState => {
  const k = key(PRV1, 'nbh', PRD_NBH, TIN_GROUP, LOC_MAIN);
  const older = evidence({
    id: 'evd_1',
    channel: 'rep_call',
    question: 'effective_date',
    subjectKind: 'enrollment',
    key: k,
    observedOnIso: '2026-03-20',
    issuedOnIso: null,
    content: { c: 'effective_date', dateIso: isoDate('2026-05-01') },
  });
  const newer = evidence({
    id: 'evd_2',
    channel: 'rep_call',
    question: 'effective_date',
    subjectKind: 'enrollment',
    key: k,
    observedOnIso: '2026-03-25',
    issuedOnIso: null,
    content: { c: 'effective_date', dateIso: isoDate('2026-01-15') },
  });
  const letter = evidence({
    id: 'evd_3',
    channel: 'welcome_letter',
    question: 'effective_date',
    subjectKind: 'enrollment',
    key: k,
    observedOnIso: '2026-03-26',
    issuedOnIso: '2026-01-15',
    content: { c: 'effective_date', dateIso: isoDate('2026-01-15') },
  });
  const base = buildWorld({
    scenarioId: 'fixture-contradiction',
    seed: 906,
    todayIso: '2026-04-15',
    providers: [provider(PRV1, 'Fixture Clinician One', '1234567893')],
    claims: [claim(CONTRADICTION_CLAIM, 1)],
    segments: [],
    evidence: [
      { ...older, contradictionIds: ['ctr_1'] },
      newer,
      { ...letter, contradictionIds: ['ctr_1'] },
    ],
  });
  return {
    ...base,
    observed: {
      ...base.observed,
      contradictions: {
        ctr_1: {
          id: 'ctr_1',
          subject: { s: 'enrollment', key: k },
          question: 'effective_date',
          evidenceIds: ['evd_1', 'evd_3'],
          detectedOn: fromIso('2026-03-26'),
          resolvedOn: null,
          keptEvidenceId: null,
          rationale: null,
          reopenedOn: null,
        },
      },
    },
  };
})();

/** Today, as an epoch day, for tests that need it without recomputing a date. */
export const FIXTURE_TODAY: EpochDay = epochDay(fromIso('2026-04-15'));
