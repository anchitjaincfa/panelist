/**
 * Reasoning + ALL arithmetic for the `revenue` domain.
 * A3 — claims ledger, AR vs BH benchmarks, fee schedule, revenue projection, retro/hold exposure
 *
 * Rules that apply here and are not negotiable:
 *  - `sim/internal/**` is unreachable from this file (Boundary 1, CI-enforced).
 *  - Money is `Cents`; ONLY `engine/money.ts` brands it. Rates are integer `Bp`.
 *  - `Math.round` is banned here; use `divRound` / `ceilDiv` / `roundDiv` from `engine/money.ts`.
 *  - No `Date`, no `Math.random`, no `Intl`. Dates come from `engine/dates.ts`.
 *  - Display strings are produced here via `engine/format.ts`, because `view/` has no arithmetic.
 *  - Unknown inputs stay unknown. Never coerce an unknown to 0.
 *
 * THE ONE RULE WORTH REPEATING: the plan payment is the RESIDUAL of the allowed amount minus
 * patient responsibility. Computing it independently as `rate(allowed, 8000)` leaks a penny on
 * roughly half of all lines and breaks invariant I1. `patientShare()` in `engine/money.ts` is
 * the only place that split happens.
 */
import type { Bp, Cents, EpochDay } from '../core/brand';
import { bp } from '../core/brand';
import type { AssumptionValue, LicenseType, PlaceOfService } from '../core/events';
import type { EnrollmentKey } from '../core/grain';
import { claimGrain, grainCompare, grainKey, knowableOn } from '../core/grain';
import type { Cpt, PayerId } from '../core/ids';
import type {
  Adjudication, AdjudicatedLine, ObservedClaim, ObservedClaimLine, ObservedProvider, WorldState,
} from '../core/world';
import type { ProvenanceKind } from '../data/rulebook/cited';
import { VERIFIED } from '../data/rulebook/cited';
import {
  DAYS_IN_AR_BH, DENIAL_RATE_BH_BP, FIRST_PASS_RESOLUTION_TARGET_BP,
  NET_COLLECTION_RATE_BH_BP, DAYS_IN_AR_GENERAL_MEDICAL,
} from '../data/rulebook/benchmarks';
import { CRISIS_LADDER, cptDefinition, TIME_BASED_INDIVIDUAL_LADDER } from '../data/rulebook/cpt';
import {
  MEDICARE_NONFACILITY_ALLOWED_CENTS, MEDICARE_RETRO_DAYS, medicareAllowedCents,
  medicareDifferentialBp, MEDICARE_LICENSE_DIFFERENTIAL_BP,
} from '../data/rulebook/medicare';
import { carcDefinition } from '../data/rulebook/carc';
import { payer } from '../data/rulebook/payers';
import {
  APPEAL_WINDOW_ASSUMPTION_PREFIX, AR_AGING_BUCKETS, ASSUMED_LICENSE_TYPE,
  COINSURANCE_ASSUMPTION_PREFIX,
  COMMERCIAL_RATE_DEFAULT_BP, commercialRateDefaultBp, COPAY_ASSUMPTION_PREFIX,
  DAYS_IN_AR_WINDOW_DAYS, DEDUCTIBLE_ASSUMPTION_PREFIX, MEDICARE_PART_B_COINSURANCE_BP,
  OWN_RATE_90837_ASSUMPTION_KEY, TIMELY_FILING_ASSUMPTION_PREFIX,
} from '../data/rulebook/revenue';
import { APPEAL_WINDOW_DEFAULT_DAYS, TIMELY_FILING_DEFAULT_DAYS } from '../data/rulebook/timelyFiling';
import { firstDollarDay } from './credentialing';
import { addDays } from './dates';
import { integer, money, moneyOrUnknown, percent } from './format';
import {
  addCents, cents, ceilDiv, divRound, maxCents, minCents, patientShare, pctBp, rate, rate2,
  roundDiv, subCents, sumCents, timesUnits, ZERO,
} from './money';

/* ══════════════════════════════ 1. CODING ══════════════════════════════ */

/**
 * The AMA midpoint rule for time-based individual psychotherapy.
 * 90832 covers 16-37 minutes, 90834 covers 38-52, 90837 covers 53 and up.
 * Below 16 minutes there is no billable individual psychotherapy code, and that is `null`.
 *
 * The pairs 37/38 and 52/53 are the whole point. An off-by-one here silently downcodes or
 * upcodes every long session in the world, and the money looks plausible either way.
 */
export function minutesToCpt(sessionMinutes: number): Cpt | null {
  for (const rung of TIME_BASED_INDIVIDUAL_LADDER.value) {
    if (sessionMinutes < rung.minMinutes) continue;
    if (rung.maxMinutes === null) return rung.cpt;
    if (sessionMinutes <= rung.maxMinutes) return rung.cpt;
  }
  return null;
}

export type CodedLine = { readonly cpt: Cpt; readonly units: number };

/**
 * The crisis ladder. 90839 covers the first sixty minutes and is used for 30-74 minutes.
 * 90840 is each additional thirty minutes and only appears once combined time reaches 75.
 * It NEVER stands alone.
 *   74 min  -> 90839 x1
 *   75 min  -> 90839 x1 + 90840 x1
 *  105 min  -> 90839 x1 + 90840 x2
 */
export function crisisLines(sessionMinutes: number): readonly CodedLine[] {
  const ladder = CRISIS_LADDER.value;
  if (sessionMinutes < ladder.baseMinMinutes) return [];
  const base: CodedLine = { cpt: ladder.baseCpt, units: 1 };
  if (sessionMinutes < ladder.addOnFirstAtMinutes) return [base];
  const beyond = sessionMinutes - ladder.addOnFirstAtMinutes;
  const addOnUnits = 1 + Math.floor(beyond / ladder.addOnEveryMinutes);
  return [base, { cpt: ladder.addOnCpt, units: addOnUnits }];
}

/** `90853` is not time based: a 45-minute group and a 90-minute group are the same claim. */
export function isTimeBased(cpt: Cpt): boolean {
  const d = cptDefinition(cpt);
  return d === null ? false : d.timeBased;
}

export function cptLabel(cpt: Cpt): string {
  const d = cptDefinition(cpt);
  return d === null ? cpt : d.label;
}

/**
 * Does the coded CPT match the documented minutes? Returns `null` when the code is not time
 * based (there is nothing to check) or the minutes were not recorded.
 */
export function codingMismatch(cpt: Cpt, sessionMinutes: number | null): Cpt | null {
  if (sessionMinutes === null) return null;
  if (!isTimeBased(cpt)) return null;
  if (cpt === '90839' || cpt === '90840') return null;
  const expected = minutesToCpt(sessionMinutes);
  if (expected === null || expected === cpt) return null;
  return expected;
}

/* ══════════════════════════════ 2. FEE SCHEDULE ══════════════════════════════ */

export type FeeBasis =
  | 'medicare_statutory' | 'medicare_derived_default' | 'user_override' | 'unknown';

export type FeeScheduleEntry = {
  readonly payerId: PayerId;
  readonly productId: string;
  readonly cpt: Cpt;
  readonly licenseType: LicenseType | null;
  /** `null` means genuinely unknown. It is never rendered as `$0.00`. */
  readonly allowedCents: Cents | null;
  readonly basis: FeeBasis;
  readonly provenance: ProvenanceKind;
  readonly source: string;
  readonly lastVerified: string;
  readonly note: string | null;
  readonly isOverride: boolean;
  /** True when the number is a modelling assumption rather than a published or statutory one. */
  readonly isAssumption: boolean;
};

export function feeScheduleOverrideKey(payerId: string, productId: string, cpt: string): string {
  return `${payerId}|${productId}|${cpt}`;
}

export function licenseTypeOf(state: WorldState, providerId: string): LicenseType | null {
  const p: ObservedProvider | undefined = state.observed.providers[providerId];
  return p === undefined ? null : p.licenseType;
}

/**
 * The license level the practice is billing at.
 *
 * The Medicare differential is 7500 bp for LCSW / LMFT / LPC / LMHC and 10000 bp for a
 * psychologist, so no rate exists at all without one. Where the provider record carries a
 * license type, that is the answer. Where nothing does, the master's-level differential is
 * ASSUMED, from `ASSUMED_LICENSE_TYPE`, and every number derived from it is marked as an
 * assumption. The Independence Analyzer assumes the same thing from the same place, which is
 * what stops invariant I22 from comparing two different guesses.
 */
export type ResolvedLicenseType = {
  readonly licenseType: LicenseType;
  readonly isAssumed: boolean;
};

export function resolveLicenseType(
  state: WorldState,
  providerId: string | null,
): ResolvedLicenseType {
  if (providerId !== null) {
    const own = licenseTypeOf(state, providerId);
    if (own !== null) return { licenseType: own, isAssumed: false };
  }
  for (const id of Object.keys(state.observed.providers).slice().sort()) {
    const p: ObservedProvider | undefined = state.observed.providers[id];
    if (p !== undefined && p.licenseType !== null) return { licenseType: p.licenseType, isAssumed: false };
  }
  return { licenseType: ASSUMED_LICENSE_TYPE.value, isAssumed: true };
}

/**
 * The contracted allowed for one unit of one code, at one payer, for one license level.
 *
 * Medicare is statutory and public: LCSW / LMFT / LPC / LMHC at 7500 bp of the physician fee
 * schedule, psychologists at 10000 bp. LMFT and LPC only became billable to Medicare on
 * 1 January 2024, which is why the differential table has an entry for them at all.
 *
 * Every other plan is a modelling assumption. Commercial contracted rates are not published,
 * so the default here is derived from Medicare and marked `estimated`. It is never presented
 * as a fact about a plan.
 *
 * Composed rates compose IN BASIS POINTS BEFORE ANY DIVISION — one rounding, not two.
 */
export function feeScheduleEntry(
  state: WorldState,
  payerId: PayerId,
  productId: string,
  cpt: Cpt,
  licenseType: LicenseType | null,
): FeeScheduleEntry {
  const overrideValue = state.overrides.feeSchedule[feeScheduleOverrideKey(payerId, productId, cpt)];
  if (overrideValue !== undefined) {
    return {
      payerId,
      productId,
      cpt,
      licenseType,
      allowedCents: cents(overrideValue),
      basis: 'user_override',
      provenance: 'user',
      source: '',
      lastVerified: '',
      note: 'You set this rate. Overrides change projections only; they never rewrite what a '
        + 'payer already paid.',
      isOverride: true,
      isAssumption: true,
    };
  }

  const baseNumber = medicareAllowedCents(cpt);
  if (baseNumber === null || licenseType === null) {
    return {
      payerId,
      productId,
      cpt,
      licenseType,
      allowedCents: null,
      basis: 'unknown',
      provenance: 'unknown',
      source: '',
      lastVerified: '',
      note: licenseType === null
        ? 'The rendering clinician has no license type on file, and the Medicare differential '
          + 'depends on it.'
        : 'No fee-schedule amount is on file for this code.',
      isOverride: false,
      isAssumption: false,
    };
  }

  const base = cents(baseNumber);
  const licenseBp = bp(medicareDifferentialBp(licenseType));

  if (payerId === 'mcr') {
    return {
      payerId,
      productId,
      cpt,
      licenseType,
      allowedCents: rate(base, licenseBp),
      basis: 'medicare_statutory',
      provenance: 'statutory',
      source: MEDICARE_LICENSE_DIFFERENTIAL_BP.source,
      lastVerified: MEDICARE_LICENSE_DIFFERENTIAL_BP.lastVerified,
      note: MEDICARE_LICENSE_DIFFERENTIAL_BP.note,
      isOverride: false,
      isAssumption: false,
    };
  }

  const payerBpNumber = commercialRateDefaultBp(payerId);
  if (payerBpNumber === null) {
    return {
      payerId,
      productId,
      cpt,
      licenseType,
      allowedCents: null,
      basis: 'unknown',
      provenance: 'unknown',
      source: '',
      lastVerified: '',
      note: 'No default is modelled for this plan.',
      isOverride: false,
      isAssumption: false,
    };
  }

  return {
    payerId,
    productId,
    cpt,
    licenseType,
    // ONE rounding: the two rates compose in bp before any division.
    allowedCents: rate2(base, licenseBp, bp(payerBpNumber)),
    basis: 'medicare_derived_default',
    provenance: 'estimated',
    source: COMMERCIAL_RATE_DEFAULT_BP.source,
    lastVerified: COMMERCIAL_RATE_DEFAULT_BP.lastVerified,
    note: COMMERCIAL_RATE_DEFAULT_BP.note,
    isOverride: false,
    isAssumption: true,
  };
}

/** The contracted allowed at a claim's own 5-tuple, for one code. */
export function contractedAllowedForGrain(
  state: WorldState,
  key: EnrollmentKey,
  cpt: Cpt,
): FeeScheduleEntry {
  const lt = resolveLicenseType(state, key.providerId);
  const entry = feeScheduleEntry(state, key.payerId, key.productId, cpt, lt.licenseType);
  if (!lt.isAssumed || entry.isOverride) return entry;
  return {
    ...entry,
    provenance: entry.provenance === 'unknown' ? 'unknown' : 'estimated',
    isAssumption: true,
    note: ASSUMED_LICENSE_TYPE.note,
  };
}

/**
 * The own-contract rate for 90837. CONTRACT §5.13 — a USER-OWNED ASSUMPTION with a
 * Medicare-derived default. Invariant I22 ties this to the ledger's contracted allowed.
 */
export type OwnContractRate = {
  readonly key: string;
  readonly cents: Cents | null;
  readonly isUserSet: boolean;
  readonly basis: FeeBasis;
  readonly grain: EnrollmentKey | null;
};

export function ownContractRate90837(state: WorldState): OwnContractRate {
  const key = OWN_RATE_90837_ASSUMPTION_KEY;
  const grain = primaryOwnGrain(state);
  // ONE key, read from both places an operator can set it, IN THE SAME ORDER the analyzer
  // reads them (`engine/independence.ts` `storedValue`): the independence input wins over the
  // shared assumption. Two readers with opposite precedence is two numbers on two screens.
  const fromInput = state.independence.inputs[key] ?? state.assumptions[key];
  if (fromInput !== undefined && fromInput.t === 'cents') {
    return { key, cents: cents(fromInput.cents), isUserSet: true, basis: 'user_override', grain };
  }
  if (grain === null) {
    return { key, cents: null, isUserSet: false, basis: 'unknown', grain: null };
  }
  const entry = contractedAllowedForGrain(state, grain, '90837');
  return { key, cents: entry.allowedCents, isUserSet: false, basis: entry.basis, grain };
}

/**
 * The grain the "own contract" question is asked about: the Medicare grain if there is one,
 * otherwise the lowest-ordered grain in the world. Deterministic, total order, id tie-break.
 */
export function primaryOwnGrain(state: WorldState): EnrollmentKey | null {
  const keys: EnrollmentKey[] = [];
  for (const c of orderedClaims(state)) keys.push(claimGrain(c));
  for (const a of Object.values(state.observed.applications)) keys.push(a.grain);
  for (const s of state.observed.enrollmentSegments) keys.push(s.key);
  if (keys.length === 0) return null;
  const sorted = keys.slice().sort(grainCompare);
  for (const k of sorted) {
    if (k.payerId === 'mcr') return k;
  }
  return sorted[0] ?? null;
}

/**
 * Every (payer, product, cpt) row the world has a reason to show, in total order.
 *
 * THE PRIMARY OWN GRAIN COMES FIRST, and that ordering is load-bearing: the Independence
 * Analyzer reads the first 90837 row on this list as "the rate on your own contract" and
 * compares it byte-for-byte with its own break-even input (invariant I22). Putting a
 * carve-out plan first would silently hand the headline someone else's number.
 */
export function feeScheduleRows(state: WorldState): readonly FeeScheduleEntry[] {
  const seen = new Set<string>();
  const grains: EnrollmentKey[] = [];
  const push = (key: EnrollmentKey): void => {
    const k = `${key.payerId}|${key.productId}|${key.providerId}`;
    if (seen.has(k)) return;
    seen.add(k);
    grains.push(key);
  };
  const primary = primaryOwnGrain(state);
  if (primary !== null) push(primary);
  for (const c of orderedClaims(state)) push(claimGrain(c));
  for (const a of Object.values(state.observed.applications)) push(a.grain);
  for (const s of state.observed.enrollmentSegments) push(s.key);

  const codes: readonly Cpt[] = Object.keys(MEDICARE_NONFACILITY_ALLOWED_CENTS.value)
    .slice()
    .sort()
    .filter((c): c is Cpt => cptDefinition(c) !== null);

  // Grains keep insertion order (primary first); everything after it is sorted, and the codes
  // within each grain are sorted. A total order with no object-key iteration anywhere.
  const rest = grains.slice(primary === null ? 0 : 1).sort(grainCompare);
  const ordered = primary === null ? rest : [primary, ...rest];

  const rows: FeeScheduleEntry[] = [];
  for (const key of ordered) {
    for (const cpt of codes) rows.push(contractedAllowedForGrain(state, key, cpt));
  }
  return rows;
}

/* ══════════════════════════════ 3. CLAIM MONEY ══════════════════════════════ */

/** Total order over claims: date of service, then id. Never object key order. */
export function orderedClaims(state: WorldState): readonly ObservedClaim[] {
  return Object.values(state.observed.claims).slice().sort((a, b) => {
    const d = a.dosDay - b.dosDay;
    if (d !== 0) return d;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function lineChargeCents(line: ObservedClaimLine): Cents {
  return timesUnits(cents(line.chargeCents), line.units);
}

/** ZERO additional rounding: an integer sum of already-rounded line values. */
export function claimChargeCents(claim: ObservedClaim): Cents {
  return sumCents(claim.lines.map(lineChargeCents));
}

function adjudicatedLineFor(adj: Adjudication, claimLineId: string): AdjudicatedLine | null {
  for (const l of adj.lines) {
    if (l.claimLineId === claimLineId) return l;
  }
  return null;
}

export type LineMoney = {
  readonly claimLineId: string;
  readonly cpt: Cpt;
  readonly units: number;
  readonly minutes: number | null;
  readonly placeOfService: PlaceOfService;
  readonly chargeCents: Cents;
  /** `null` when the claim has not been adjudicated and no rate can be derived. */
  readonly allowedCents: Cents | null;
  readonly planPaidCents: Cents | null;
  readonly patientRespCents: Cents | null;
  readonly deductibleCents: Cents | null;
  readonly copayCents: Cents | null;
  readonly coinsuranceCents: Cents | null;
  readonly contractualAdjCents: Cents | null;
  readonly carcs: readonly string[];
  /** True when these numbers are a projection rather than something a payer actually paid. */
  readonly isProjected: boolean;
  readonly rateBasis: FeeBasis;
};

/**
 * Cost sharing for a projection. Medicare Part B coinsurance is statutory at 2000 bp. For a
 * commercial plan it is plan design and NOT knowable from outside, so it stays unknown unless
 * the user sets it — it never silently becomes zero.
 */
function projectedCoinsuranceBp(state: WorldState, payerId: PayerId): Bp | null {
  const set = readBp(state.assumptions[`${COINSURANCE_ASSUMPTION_PREFIX}${payerId}`]);
  if (set !== null) return set;
  if (payerId === 'mcr') return bp(MEDICARE_PART_B_COINSURANCE_BP.value);
  return null;
}

function readBp(v: AssumptionValue | undefined): Bp | null {
  if (v === undefined) return null;
  return v.t === 'bp' ? bp(v.bp) : null;
}

function readCents(v: AssumptionValue | undefined): Cents | null {
  if (v === undefined) return null;
  return v.t === 'cents' ? cents(v.cents) : null;
}

function readDays(v: AssumptionValue | undefined): number | null {
  if (v === undefined) return null;
  return v.t === 'days' ? Math.trunc(v.days) : v.t === 'int' ? Math.trunc(v.n) : null;
}

/**
 * The money on one claim line.
 *
 * When the payer has adjudicated the line, the payer's own numbers are used verbatim — an
 * adjudication is a document, not a derivation. When it has not, the line is PROJECTED from
 * the contracted allowed, and the plan payment is the RESIDUAL of allowed minus patient
 * responsibility. It is never computed independently.
 */
export function lineMoney(
  state: WorldState,
  claim: ObservedClaim,
  line: ObservedClaimLine,
): LineMoney {
  const charge = lineChargeCents(line);
  const adj = claim.adjudication;
  if (adj !== null) {
    const al = adjudicatedLineFor(adj, line.id);
    if (al !== null) {
      const allowed = cents(al.allowedCents);
      return {
        claimLineId: line.id,
        cpt: line.cpt,
        units: line.units,
        minutes: line.minutes,
        placeOfService: line.placeOfService,
        chargeCents: charge,
        allowedCents: allowed,
        planPaidCents: cents(al.paidCents),
        patientRespCents: cents(al.patientRespCents),
        deductibleCents: cents(al.deductibleCents),
        copayCents: cents(al.copayCents),
        coinsuranceCents: cents(al.coinsuranceCents),
        contractualAdjCents: cents(al.contractualAdjCents),
        carcs: al.carcs.slice(),
        isProjected: false,
        rateBasis: 'unknown',
      };
    }
  }

  const entry = contractedAllowedForGrain(state, claimGrain(claim), line.cpt);
  const unitAllowed = entry.allowedCents;
  if (unitAllowed === null) {
    return {
      claimLineId: line.id,
      cpt: line.cpt,
      units: line.units,
      minutes: line.minutes,
      placeOfService: line.placeOfService,
      chargeCents: charge,
      allowedCents: null,
      planPaidCents: null,
      patientRespCents: null,
      deductibleCents: null,
      copayCents: null,
      coinsuranceCents: null,
      contractualAdjCents: null,
      carcs: [],
      isProjected: true,
      rateBasis: entry.basis,
    };
  }

  const allowed = minCents(timesUnits(unitAllowed, line.units), charge);
  const coinsBp = projectedCoinsuranceBp(state, claim.payerId);
  if (coinsBp === null) {
    return {
      claimLineId: line.id,
      cpt: line.cpt,
      units: line.units,
      minutes: line.minutes,
      placeOfService: line.placeOfService,
      chargeCents: charge,
      allowedCents: allowed,
      planPaidCents: null,
      patientRespCents: null,
      deductibleCents: null,
      copayCents: null,
      coinsuranceCents: null,
      contractualAdjCents: subCents(charge, allowed),
      carcs: [],
      isProjected: true,
      rateBasis: entry.basis,
    };
  }

  const share = patientShare({
    allowed,
    remainingDeductible: readCents(state.assumptions[`${DEDUCTIBLE_ASSUMPTION_PREFIX}${claim.payerId}`]) ?? ZERO,
    copay: readCents(state.assumptions[`${COPAY_ASSUMPTION_PREFIX}${claim.payerId}`]) ?? ZERO,
    coinsuranceBp: coinsBp,
  });
  return {
    claimLineId: line.id,
    cpt: line.cpt,
    units: line.units,
    minutes: line.minutes,
    placeOfService: line.placeOfService,
    chargeCents: charge,
    allowedCents: allowed,
    planPaidCents: share.planPaidCents,
    patientRespCents: share.patientRespCents,
    deductibleCents: share.deductibleApplied,
    copayCents: share.copayApplied,
    coinsuranceCents: share.coinsuranceCents,
    contractualAdjCents: subCents(charge, allowed),
    carcs: [],
    isProjected: true,
    rateBasis: entry.basis,
  };
}

export function claimLineMoney(state: WorldState, claim: ObservedClaim): readonly LineMoney[] {
  return claim.lines.map((l) => lineMoney(state, claim, l));
}

function sumOrNull(xs: readonly (Cents | null)[]): Cents | null {
  const known: Cents[] = [];
  for (const x of xs) {
    if (x === null) return null;
    known.push(x);
  }
  return sumCents(known);
}

export type ClaimMoney = {
  readonly claimId: string;
  readonly chargeCents: Cents;
  readonly allowedCents: Cents | null;
  readonly planPaidCents: Cents | null;
  readonly patientRespCents: Cents | null;
  readonly patientPaidCents: Cents;
  readonly writeOffCents: Cents;
  /** What is still outstanding. AR sits on the allowed amount once a payer has spoken. */
  readonly balanceCents: Cents | null;
  readonly isAdjudicated: boolean;
  readonly isDenied: boolean;
  readonly ageDays: number;
};

export function claimWriteOffCents(claim: ObservedClaim): Cents {
  const live: Cents[] = [];
  for (const w of claim.writeOffs) {
    if (w.reversedOn !== null) continue;
    live.push(cents(w.amountCents));
  }
  return sumCents(live);
}

export function claimPatientPaidCents(claim: ObservedClaim): Cents {
  return sumCents(claim.patientPayments.map((p) => cents(p.amountCents)));
}

/**
 * THE ONE DEFINITION of "amount at risk" in Panelist.
 *
 * Billed charges on adjudicated lines the payer paid NOTHING on, where the reason is a real
 * denial — PR-* is patient responsibility and CO-45 alone is a contractual write-down, so
 * neither counts. ZERO additional rounding: an integer sum of already-integer line charges
 * (CONTRACT §4c).
 *
 * INTEGRATION NOTE. Three domains had three different definitions of this quantity and two of
 * them could land on the same screen: A2's billed-and-unpaid, A3's allowed-minus-paid, and
 * A6's not-covered-and-not-already-denied (which counted a fully PAID claim as at risk
 * whenever no enrollment segment was visible). This is now the only one. `engine/enrollment.ts`
 * and `engine/roster.ts` both call it; invariant I24 asserts they cannot drift apart again.
 * A3's deadline exposure keeps its own name — `totalDeadlineExposureCents` — because it is a
 * different quantity (an open balance against a filing or appeal clock), not a second opinion
 * about this one.
 */
export function amountAtRiskCents(claim: ObservedClaim): Cents {
  const adj = claim.adjudication;
  if (adj === null) return ZERO;
  const parts: Cents[] = [];
  for (const line of claim.lines) {
    let adjudicated = false;
    let paid = 0;
    let denied = false;
    for (const al of adj.lines) {
      if (al.claimLineId !== line.id) continue;
      adjudicated = true;
      paid = al.paidCents;
      for (const c of al.carcs) {
        const d = carcDefinition(c);
        if (d === null) continue;
        if (d.group === 'PR' || c === 'CO-45') continue;
        denied = true;
      }
    }
    if (!adjudicated) continue;
    if (!denied) continue;
    if (paid !== 0) continue;
    parts.push(cents(line.chargeCents));
  }
  return sumCents(parts);
}

/** The same definition, summed over every claim in the world. Counted once per claim. */
export function totalAmountAtRiskCents(state: WorldState): Cents {
  return sumCents(orderedClaims(state).map(amountAtRiskCents));
}

export function claimIsDenied(claim: ObservedClaim): boolean {
  const adj = claim.adjudication;
  if (adj === null) return false;
  if (adj.claimLevelCarcs.length > 0) return true;
  for (const l of adj.lines) {
    if (l.carcs.length > 0 && l.paidCents === 0) return true;
  }
  return false;
}

export function claimMoney(state: WorldState, claim: ObservedClaim): ClaimMoney {
  const lines = claimLineMoney(state, claim);
  const charge = sumCents(lines.map((l) => l.chargeCents));
  const allowed = sumOrNull(lines.map((l) => l.allowedCents));
  const paid = claim.adjudication === null ? null : sumOrNull(lines.map((l) => l.planPaidCents));
  const patientResp = claim.adjudication === null ? null : sumOrNull(lines.map((l) => l.patientRespCents));
  const patientPaid = claimPatientPaidCents(claim);
  const writeOff = claimWriteOffCents(claim);
  const base = claim.adjudication === null ? charge : allowed;
  const balance = base === null
    ? null
    : maxCents(ZERO, subCents(subCents(subCents(base, paid ?? ZERO), patientPaid), writeOff));
  return {
    claimId: claim.id,
    chargeCents: charge,
    allowedCents: allowed,
    planPaidCents: paid,
    patientRespCents: patientResp,
    patientPaidCents: patientPaid,
    writeOffCents: writeOff,
    balanceCents: claim.voidedOn === null ? balance : ZERO,
    isAdjudicated: claim.adjudication !== null,
    isDenied: claimIsDenied(claim),
    ageDays: state.meta.today - claim.dosDay,
  };
}

export function allClaimMoney(state: WorldState): readonly ClaimMoney[] {
  return orderedClaims(state).map((c) => claimMoney(state, c));
}

/** ZERO additional rounding: an integer sum of already-rounded claim totals (CONTRACT §4c). */
export function totalBilledCents(state: WorldState): Cents {
  return sumCents(orderedClaims(state).map(claimChargeCents));
}

/* ══════════════════════════════ 4. DEADLINES ══════════════════════════════ */

export type WindowDays = {
  readonly days: number;
  readonly provenance: ProvenanceKind;
  readonly source: string;
  readonly isUserSet: boolean;
};

/**
 * Timely filing. Both of the large national carriers decline to publish one number, so this
 * is an ESTIMATED, user-overridable default and never an asserted fact. The real limit is in
 * the contract.
 */
export function timelyFilingDays(state: WorldState, payerId: PayerId): WindowDays {
  const set = readDays(state.assumptions[`${TIMELY_FILING_ASSUMPTION_PREFIX}${payerId}`]);
  if (set !== null) {
    return { days: set, provenance: 'user', source: '', isUserSet: true };
  }
  const p = payer(payerId);
  return {
    days: p === null ? TIMELY_FILING_DEFAULT_DAYS.value : p.timelyFilingDays,
    provenance: 'estimated',
    source: TIMELY_FILING_DEFAULT_DAYS.source,
    isUserSet: false,
  };
}

export function appealWindowDays(state: WorldState, payerId: PayerId): WindowDays {
  const set = readDays(state.assumptions[`${APPEAL_WINDOW_ASSUMPTION_PREFIX}${payerId}`]);
  if (set !== null) {
    return { days: set, provenance: 'user', source: '', isUserSet: true };
  }
  const p = payer(payerId);
  return {
    days: p === null ? APPEAL_WINDOW_DEFAULT_DAYS.value : p.appealDays,
    provenance: 'estimated',
    source: APPEAL_WINDOW_DEFAULT_DAYS.source,
    isUserSet: false,
  };
}

/** Date of service plus the payer window. The same integer A1 uses. */
export function timelyFilingDeadlineDay(state: WorldState, claim: ObservedClaim): EpochDay {
  return addDays(claim.dosDay, timelyFilingDays(state, claim.payerId).days);
}

/** The denial date plus the payer window. `null` when nothing has been denied. */
export function appealDeadlineDay(state: WorldState, claim: ObservedClaim): EpochDay | null {
  const adj = claim.adjudication;
  if (adj === null) return null;
  if (!claimIsDenied(claim)) return null;
  return addDays(adj.receivedOn, appealWindowDays(state, claim.payerId).days);
}

/** Medicare retroactive billing: the earliest billable date of service, filing day minus 30. */
export function medicareEarliestBillableDos(filingDay: EpochDay): EpochDay {
  return addDays(filingDay, -MEDICARE_RETRO_DAYS.value);
}

/* ══════════════════════════════ 5. AR AGING ══════════════════════════════ */

export type ArBucket = {
  readonly key: string;
  readonly label: string;
  readonly claimIds: readonly string[];
  readonly balanceCents: Cents;
};

export function arBuckets(state: WorldState): readonly ArBucket[] {
  const out: ArBucket[] = [];
  for (const def of AR_AGING_BUCKETS.value) {
    const ids: string[] = [];
    const amounts: Cents[] = [];
    for (const c of orderedClaims(state)) {
      const m = claimMoney(state, c);
      const bal = m.balanceCents;
      if (bal === null || bal === 0) continue;
      if (m.ageDays < def.minDays) continue;
      if (def.maxDays !== null && m.ageDays > def.maxDays) continue;
      ids.push(c.id);
      amounts.push(bal);
    }
    out.push({ key: def.key, label: def.label, claimIds: ids, balanceCents: sumCents(amounts) });
  }
  return out;
}

export function endingArCents(state: WorldState): Cents {
  return sumCents(arBuckets(state).map((b) => b.balanceCents));
}

/**
 * Days in AR = ending AR / (charges / days), kept on integers throughout.
 * `roundDiv(endingAr * overDays, charges)` — "how many were there", so the direction is
 * `round`. `DAYS_IN_AR_ROUNDING === 'round'`. A zero denominator is UNKNOWN, never zero.
 */
export function daysInAr(
  endingAr: Cents,
  chargesCents: Cents,
  overDays: number,
): number | null {
  if (chargesCents === 0) return null;
  return roundDiv(endingAr * overDays, chargesCents);
}

export function chargesInWindow(state: WorldState, windowDays: number): Cents {
  const from = state.meta.today - windowDays;
  const amounts: Cents[] = [];
  for (const c of orderedClaims(state)) {
    if (c.dosDay <= from) continue;
    if (c.dosDay > state.meta.today) continue;
    amounts.push(claimChargeCents(c));
  }
  return sumCents(amounts);
}

export function practiceDaysInAr(state: WorldState): number | null {
  const w = DAYS_IN_AR_WINDOW_DAYS.value;
  return daysInAr(endingArCents(state), chargesInWindow(state, w), w);
}

/** Denied of adjudicated. A zero denominator is UNKNOWN. */
export function denialRateBp(state: WorldState): Bp | null {
  let denied = 0;
  let adjudicated = 0;
  for (const m of allClaimMoney(state)) {
    if (!m.isAdjudicated) continue;
    adjudicated += 1;
    if (m.isDenied) denied += 1;
  }
  return pctBp(denied, adjudicated);
}

/** Payments over the allowed amount. Contractual adjustment is already out of the denominator. */
export function netCollectionRateBp(state: WorldState): Bp | null {
  const paid: Cents[] = [];
  const allowed: Cents[] = [];
  for (const c of orderedClaims(state)) {
    const m = claimMoney(state, c);
    if (!m.isAdjudicated) continue;
    if (m.planPaidCents !== null) paid.push(m.planPaidCents);
    paid.push(m.patientPaidCents);
    if (m.allowedCents !== null) allowed.push(m.allowedCents);
  }
  return pctBp(sumCents(paid), sumCents(allowed));
}

export function firstPassResolutionBp(state: WorldState): Bp | null {
  let clean = 0;
  let adjudicated = 0;
  for (const m of allClaimMoney(state)) {
    if (!m.isAdjudicated) continue;
    adjudicated += 1;
    if (!m.isDenied) clean += 1;
  }
  return pctBp(clean, adjudicated);
}

export type BenchmarkComparison = {
  readonly metricKey: string;
  readonly metricLabel: string;
  readonly yoursLabel: string;
  readonly benchmarkLabel: string;
  readonly source: string;
  readonly lastVerified: string;
  readonly worseThanBenchmark: boolean;
  readonly isUnknown: boolean;
};

/**
 * The practice against the BEHAVIOURAL-HEALTH benchmark, not against a general-medical one.
 * Comparing a BH practice to an MGMA all-specialty figure makes a healthy practice look broken.
 */
export function benchmarkComparisons(state: WorldState): readonly BenchmarkComparison[] {
  const ar = practiceDaysInAr(state);
  const bhAr = DAYS_IN_AR_BH.value;
  const denial = denialRateBp(state);
  const ncr = netCollectionRateBp(state);
  const fpr = firstPassResolutionBp(state);
  const fprTarget = FIRST_PASS_RESOLUTION_TARGET_BP.value;
  return [
    {
      metricKey: 'days_in_ar',
      metricLabel: 'Days in accounts receivable',
      yoursLabel: ar === null ? 'unknown' : integer(ar),
      benchmarkLabel: `${integer(bhAr.low)}-${integer(bhAr.high)} for behavioural health `
        + `(under ${integer(DAYS_IN_AR_GENERAL_MEDICAL.value)} is the general-medical figure, `
        + 'and it is the wrong comparison)',
      source: DAYS_IN_AR_BH.source,
      lastVerified: DAYS_IN_AR_BH.lastVerified,
      worseThanBenchmark: ar !== null && ar > bhAr.high,
      isUnknown: ar === null,
    },
    {
      metricKey: 'denial_rate',
      metricLabel: 'First-pass denial rate',
      yoursLabel: percent(denial),
      benchmarkLabel: `${percent(DENIAL_RATE_BH_BP.value)} for behavioural health`,
      source: DENIAL_RATE_BH_BP.source,
      lastVerified: DENIAL_RATE_BH_BP.lastVerified,
      worseThanBenchmark: denial !== null && denial > DENIAL_RATE_BH_BP.value,
      isUnknown: denial === null,
    },
    {
      metricKey: 'net_collection',
      metricLabel: 'Net collection rate',
      yoursLabel: percent(ncr),
      benchmarkLabel: `${percent(NET_COLLECTION_RATE_BH_BP.value)} for behavioural health`,
      source: NET_COLLECTION_RATE_BH_BP.source,
      lastVerified: NET_COLLECTION_RATE_BH_BP.lastVerified,
      worseThanBenchmark: ncr !== null && ncr < NET_COLLECTION_RATE_BH_BP.value,
      isUnknown: ncr === null,
    },
    {
      metricKey: 'first_pass',
      metricLabel: 'First-pass resolution',
      yoursLabel: percent(fpr),
      benchmarkLabel: `${percent(fprTarget.low)}-${percent(fprTarget.high)} target`,
      source: FIRST_PASS_RESOLUTION_TARGET_BP.source,
      lastVerified: FIRST_PASS_RESOLUTION_TARGET_BP.lastVerified,
      worseThanBenchmark: fpr !== null && fpr < fprTarget.low,
      isUnknown: fpr === null,
    },
  ];
}

/* ══════════════════════════════ 6. PROJECTION ══════════════════════════════ */

/** How many sessions a month this grain has been running, from observed claim lines. */
export const CASELOAD_ROUNDING = 'round' as const;
export const PROJECTION_MONTH_DAYS = 30;

export type GrainProjection = {
  readonly grainKeyString: string;
  readonly key: EnrollmentKey;
  readonly sessionsPerMonth: number;
  readonly perSessionAllowedCents: Cents | null;
  readonly monthlyCents: Cents | null;
  /** The first day money can start accruing at this grain. `null` when not knowable yet. */
  readonly firstPayableDay: EpochDay | null;
  readonly dependsOnAssumption: boolean;
};

function modalCptForGrain(state: WorldState, key: EnrollmentKey): Cpt | null {
  const counts = new Map<string, number>();
  for (const c of orderedClaims(state)) {
    if (grainKey(claimGrain(c)) !== grainKey(key)) continue;
    for (const l of c.lines) counts.set(l.cpt, (counts.get(l.cpt) ?? 0) + l.units);
  }
  let best: Cpt | null = null;
  let bestCount = 0;
  for (const cpt of [...counts.keys()].slice().sort()) {
    const n = counts.get(cpt) ?? 0;
    if (n > bestCount) {
      bestCount = n;
      best = cpt as Cpt;
    }
  }
  return best;
}

/**
 * The first day a claim at this grain could be paid: the start of the earliest enrollment
 * segment the operator can actually know about today. No segment the operator can see means
 * the answer is genuinely unknown, and it stays unknown.
 */
export function firstPayableDayForGrain(state: WorldState, key: EnrollmentKey): EpochDay | null {
  let best: EpochDay | null = null;
  for (const s of state.observed.enrollmentSegments) {
    if (grainKey(s.key) !== grainKey(key)) continue;
    if (!knowableOn(s, state.meta.today)) continue;
    if (s.status !== 'active' && s.status !== 'approved_not_loaded') continue;
    if (best === null || s.effectiveFrom < best) best = s.effectiveFrom;
  }
  return best;
}

export function grainProjections(state: WorldState): readonly GrainProjection[] {
  const byKey = new Map<string, EnrollmentKey>();
  for (const c of orderedClaims(state)) byKey.set(grainKey(claimGrain(c)), claimGrain(c));
  for (const a of Object.values(state.observed.applications)) byKey.set(grainKey(a.grain), a.grain);

  const elapsed = Math.max(1, state.meta.today - state.meta.startDay);
  const out: GrainProjection[] = [];
  for (const k of [...byKey.keys()].slice().sort()) {
    const key = byKey.get(k);
    if (key === undefined) continue;
    let units = 0;
    for (const c of orderedClaims(state)) {
      if (grainKey(claimGrain(c)) !== k) continue;
      for (const l of c.lines) units += l.units;
    }
    // "How many were there" -> round, on an integer ratio. Never Math.round(a / b).
    const sessionsPerMonth = roundDiv(units * PROJECTION_MONTH_DAYS, elapsed);
    const cpt = modalCptForGrain(state, key);
    const entry = cpt === null ? null : contractedAllowedForGrain(state, key, cpt);
    const perSession = entry === null ? null : entry.allowedCents;
    out.push({
      grainKeyString: k,
      key,
      sessionsPerMonth,
      perSessionAllowedCents: perSession,
      // Integer count times an already-rounded per-line amount. No mean is re-multiplied.
      monthlyCents: perSession === null ? null : timesUnits(perSession, sessionsPerMonth),
      firstPayableDay: firstCashDayForGrain(state, key),
      dependsOnAssumption: entry === null ? true : entry.isAssumption,
    });
  }
  return out;
}

export type ProjectionPoint = {
  readonly onDay: EpochDay;
  readonly cumulativeCents: Cents;
  readonly dependsOnAssumption: boolean;
};

/**
 * Monthly cumulative collections over a horizon. A grain contributes nothing until the first
 * day it is payable, which is why the ramp is explicit and never hidden.
 */
export function projectionPoints(
  state: WorldState,
  horizonDays: number,
): readonly ProjectionPoint[] {
  const grains = grainProjections(state);
  const months = Math.max(0, Math.floor(horizonDays / PROJECTION_MONTH_DAYS));
  const dependsOnAssumption = grains.some((g) => g.dependsOnAssumption);
  const out: ProjectionPoint[] = [];
  let running: Cents = ZERO;
  for (let m = 1; m <= months; m += 1) {
    const onDay = addDays(state.meta.today, m * PROJECTION_MONTH_DAYS);
    const additions: Cents[] = [];
    for (const g of grains) {
      if (g.monthlyCents === null) continue;
      if (g.firstPayableDay === null) continue;
      if (g.firstPayableDay > onDay) continue;
      additions.push(g.monthlyCents);
    }
    running = addCents(running, sumCents(additions));
    out.push({ onDay, cumulativeCents: running, dependsOnAssumption });
  }
  return out;
}

/**
 * THE day cash first arrives at a grain.
 *
 * A1 owns the composition (submission -> committee -> effective -> ROSTER LOAD -> first claim
 * -> payment lag) in `credentialing.firstDollarDay`. A3 calls it rather than recomputing it:
 * before integration this read the enrollment segment's effective date instead, which is the
 * day COVERAGE starts, not the day money lands, and the two numbers sat on adjacent screens.
 * Where there is no application at the grain there is no timeline to project, so the observed
 * effective date is the honest floor. Invariant I23 pins the two together.
 */
export function firstCashDayForGrain(state: WorldState, key: EnrollmentKey): EpochDay | null {
  const projected = firstDollarDay(state, key);
  if (projected !== null) return projected;
  return firstPayableDayForGrain(state, key);
}

/** The first day the projection turns positive for a grain. */
export function firstPositiveDayByGrain(
  state: WorldState,
): readonly { readonly grainKeyString: string; readonly onDay: EpochDay | null }[] {
  return grainProjections(state).map((g) => ({
    grainKeyString: g.grainKeyString,
    onDay: g.monthlyCents === null || g.monthlyCents === 0 ? null : g.firstPayableDay,
  }));
}

/* ══════════════════════════════ 7. RETRO / HOLD EXPOSURE ══════════════════════════════ */

export type ExposureKind = 'retro_window' | 'timely_filing' | 'hold' | 'appeal_window';

export type Exposure = {
  readonly kind: ExposureKind;
  readonly claimId: string;
  readonly label: string;
  readonly amountCents: Cents | null;
  readonly deadlineDay: EpochDay;
  readonly daysLeft: number;
  readonly consequence: string;
};

/**
 * Exposure, deadlines, and what happens if a deadline passes.
 *
 * DELIBERATELY ABSENT: any instruction about who to bill under or how to reclassify a balance.
 * Panelist tracks the clock and the money. It does not give billing instructions.
 */
export function exposures(state: WorldState): readonly Exposure[] {
  const out: Exposure[] = [];
  for (const c of orderedClaims(state)) {
    const m = claimMoney(state, c);
    const tfDeadline = timelyFilingDeadlineDay(state, c);
    const tfWindow = timelyFilingDays(state, c.payerId);
    const payable = firstPayableDayForGrain(state, claimGrain(c));

    if (c.lifecycle !== 'voided' && payable !== null && c.dosDay < payable) {
      out.push({
        kind: 'retro_window',
        claimId: c.id,
        label: `Session rendered before the effective date this plan recognises`,
        amountCents: m.balanceCents,
        deadlineDay: tfDeadline,
        daysLeft: tfDeadline - state.meta.today,
        consequence:
          'The plan considers the clinician ineligible on this date of service, so a claim filed '
          + 'now is likely to come back CO-B7. Filing it anyway fixes a filing date and starts '
          + 'the appeal clock; holding it preserves nothing except the option, and spends the '
          + `filing window at a day a day. The window is ${integer(tfWindow.days)} days from the `
          + 'date of service and it is an estimate, not a fact about your contract.',
      });
    }

    if (c.heldUntilDay !== null) {
      out.push({
        kind: 'hold',
        claimId: c.id,
        label: 'Claim on hold',
        amountCents: m.balanceCents,
        deadlineDay: tfDeadline,
        daysLeft: tfDeadline - state.meta.today,
        consequence:
          'A hold does not pause the filing clock. Every day this claim sits is a day off the '
          + 'deadline below, and when that day passes the balance stops being collectible from '
          + 'the plan.',
      });
    }

    if (c.submittedOn === null && c.lifecycle !== 'voided' && c.heldUntilDay === null) {
      out.push({
        kind: 'timely_filing',
        claimId: c.id,
        label: 'Created but never submitted',
        amountCents: m.balanceCents,
        deadlineDay: tfDeadline,
        daysLeft: tfDeadline - state.meta.today,
        consequence:
          'Nothing has been filed for this session. After the deadline below the plan is not '
          + 'obliged to consider it at all.',
      });
    }

    const appealBy = appealDeadlineDay(state, c);
    if (appealBy !== null) {
      out.push({
        kind: 'appeal_window',
        claimId: c.id,
        label: 'Denied, appeal window open',
        amountCents: m.balanceCents,
        deadlineDay: appealBy,
        daysLeft: appealBy - state.meta.today,
        consequence:
          'An appeal has to rest on evidence you can produce. After this date the denial stands '
          + 'whatever the evidence says.',
      });
    }
  }
  return out.slice().sort((a, b) => {
    const d = a.deadlineDay - b.deadlineDay;
    if (d !== 0) return d;
    if (a.claimId !== b.claimId) return a.claimId < b.claimId ? -1 : 1;
    return a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0;
  });
}

/**
 * A3's DEADLINE EXPOSURE — the open balance on claims with a filing, retro, hold or appeal
 * clock still running. This is NOT `totalAmountAtRiskCents`: an unpaid balance the plan has
 * not refused yet is exposure to a deadline, not money already at risk. Renamed during
 * integration because it shared a name with A2's quantity and shipped beside it.
 */
export function totalDeadlineExposureCents(state: WorldState): Cents | null {
  const seen = new Set<string>();
  const amounts: Cents[] = [];
  for (const e of exposures(state)) {
    if (seen.has(e.claimId)) continue;
    seen.add(e.claimId);
    if (e.amountCents === null) return null;
    amounts.push(e.amountCents);
  }
  return sumCents(amounts);
}

/* ══════════════════════════════ 8. DISPLAY STRINGS ══════════════════════════════ */

export function moneyLabel(c: Cents | null): string {
  return moneyOrUnknown(c);
}

export function unitsLabel(units: number): string {
  return integer(units);
}

export function minutesLabel(m: number | null): string {
  return m === null ? 'not time based' : `${integer(m)} min`;
}

export function feeBasisLabel(basis: FeeBasis): string {
  switch (basis) {
    case 'medicare_statutory':
      return 'Medicare physician fee schedule at the statutory license differential';
    case 'medicare_derived_default':
      return 'Modelled from Medicare — replace it with the rate on your contract';
    case 'user_override':
      return 'Your override';
    case 'unknown':
      return 'unknown';
    default: {
      const never: never = basis;
      return String(never);
    }
  }
}

export const REVENUE_LAST_VERIFIED = VERIFIED;

/** Break-even direction is declared by `engine/money.ts`; re-exported so callers see it once. */
export function breakEvenSessions(
  ownFixedCostCents: Cents,
  platformMonthlyFeeCents: Cents,
  ownRateCents: Cents,
  platformRateCents: Cents,
): number | null {
  const den = ownRateCents - platformRateCents;
  if (den === 0) return null;
  return ceilDiv(ownFixedCostCents - platformMonthlyFeeCents, den);
}

/** Kept so the ratio helpers used by the crosscheck are all reachable from one module. */
export { divRound, pctBp, rate, rate2, roundDiv, ceilDiv, sumCents, money, percent };
