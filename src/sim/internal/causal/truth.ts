/**
 * GROUND TRUTH. The most important correctness boundary in the product.
 *
 * NOTHING outside `src/sim/**` may import this file: `src/engine/**` has no import path to it,
 * enforced transitively in CI. The reasoning engine is written from the public spec alone.
 * No type in `WorldState` may reference anything declared here (CONTRACT §2).
 *
 * Everything is derived from `(seed, scenarioId, startDay)` through `engine/rng.ts`. There is
 * no module-level mutable state, no `Date` and no `Math.random`, so a `Truth` is identical on
 * replay and identical whether the clock advanced thirty days at once or one day thirty times.
 */
import type { EpochDay } from '../../../core/brand';
import { epochDay } from '../../../core/brand';
import type { EnrollmentKey, EnrollmentSegment } from '../../../core/grain';
import type { PayerId, ProductId, ProviderId } from '../../../core/ids';
import { bernoulli, pickWeighted } from '../../../engine/rng';
import { addDays } from '../../../engine/dates';
import { REP_ERROR_RATE_BP } from '../../../data/rulebook/channels';
import type { ScheduledArrival } from './arrivals';
import type { RootCause } from './causes';
import { CAUSE_DRAW_TABLE, CONJUNCTIVE_BP } from './causes';
import type { CollisionFamilyId } from './collisions';
import { collisionFamily, FAMILY_CHOICE_BP, familyMates } from './collisions';
import { buildScript } from './script';

/** How many rep-call outcomes are pre-drawn. A call indexes this table by its request id. */
export const REP_ERROR_DRAW_COUNT = 32;

export type CarveOut = { readonly fromPayerId: PayerId; readonly toPayerId: PayerId };

export type Truth = {
  readonly seed: number;
  readonly scenarioId: string;
  readonly startDay: EpochDay;
  readonly rootCause: RootCause;
  /** Non-null ONLY in a conjunctive world: fixing either cause alone resolves nothing. */
  readonly secondaryCause: RootCause | null;
  readonly collisionFamilyId: CollisionFamilyId;
  /** What is ACTUALLY on the payer's file. Never observable; never in `WorldState`. */
  readonly trueEnrollment: readonly EnrollmentSegment[];
  readonly trueDelegation: boolean;
  readonly truePanelClosed: boolean;
  readonly trueCarveOut: CarveOut | null;
  /** The day the roster actually loaded at the payer. INVISIBLE to the operator. */
  readonly trueRosterLoadDay: EpochDay | null;
  /** Pre-drawn: `true` means the representative gives a WRONG answer on that draw. */
  readonly repErrorDraws: readonly boolean[];
  readonly scheduledArrivals: readonly ScheduledArrival[];
  /** `true` when NOTHING is wrong with the enrollment — stale card, employer change. */
  readonly memberSideNoDefect: boolean;
};

const PRV: ProviderId = 'prv_1';
const PRODUCT_OF: Readonly<Record<PayerId, ProductId>> = {
  mcr: 'prd_1', nbh: 'prd_2', cbh: 'prd_3', mrd: 'prd_4',
  smb: 'prd_5', evc: 'prd_6', okm: 'prd_7',
};

/** The payer each family's script talks about. Family-keyed, never cause-keyed. */
const FAMILY_PAYER: Readonly<Record<CollisionFamilyId, PayerId>> = {
  cf_letter_vs_load: 'nbh',
  cf_identity_pair: 'nbh',
  cf_routing_109: 'mrd',
  cf_absence_pair: 'evc',
  cf_recred_vs_load: 'smb',
  cf_silent_stall: 'cbh',
  cf_npi_vs_delegation: 'evc',
  cf_109_thin: 'mrd',
  cf_underdetermined: 'nbh',
  cf_date_vs_panel: 'smb',
};

/**
 * The four compiled-in scenarios get a FIXED truth so the demo tells the story it advertises.
 * Everything else is drawn.
 */
const SCENARIO_TRUTH: Readonly<Record<string, {
  readonly rootCause: RootCause; readonly collisionFamilyId: CollisionFamilyId;
}>> = {
  'solo-lmft-tulsa': {
    rootCause: 'enrollment.product_network_mismatch',
    collisionFamilyId: 'cf_routing_109',
  },
  'psyd-sacramento': {
    rootCause: 'enrollment.location_tin',
    collisionFamilyId: 'cf_identity_pair',
  },
  'denial-heavy-group': {
    rootCause: 'enrollment.delegation_path',
    collisionFamilyId: 'cf_absence_pair',
  },
  'cold-start': {
    rootCause: 'enrollment.effective_date',
    collisionFamilyId: 'cf_underdetermined',
  },
};

function drawCause(seed: number, scenarioId: string, startDay: EpochDay): RootCause {
  const c = pickWeighted(seed, scenarioId, startDay, 'truth.rootCause', CAUSE_DRAW_TABLE);
  return c === null ? 'enrollment.effective_date' : c;
}

function drawFamily(
  seed: number, scenarioId: string, startDay: EpochDay, cause: RootCause,
): CollisionFamilyId {
  const table = FAMILY_CHOICE_BP[cause];
  const f = pickWeighted(seed, scenarioId, startDay, 'truth.collisionFamily', table);
  return f === null ? 'cf_underdetermined' : f;
}

function drawSecondary(
  seed: number, scenarioId: string, startDay: EpochDay,
  familyId: CollisionFamilyId, primary: RootCause,
): RootCause | null {
  if (!bernoulli(seed, scenarioId, startDay, 'truth.conjunctive', CONJUNCTIVE_BP)) return null;
  const mates = familyMates(familyId, primary);
  const table = mates.map((m) => ({ item: m, weight: 1 }));
  return pickWeighted(seed, scenarioId, startDay, 'truth.secondaryCause', table);
}

function repDraws(seed: number, scenarioId: string, startDay: EpochDay): readonly boolean[] {
  const out: boolean[] = [];
  for (let i = 0; i < REP_ERROR_DRAW_COUNT; i += 1) {
    out.push(bernoulli(
      seed, scenarioId, startDay, `truth.repError#${String(i)}`, REP_ERROR_RATE_BP.value,
    ));
  }
  return out;
}

function keyFor(payerId: PayerId): EnrollmentKey {
  return {
    providerId: PRV, payerId, productId: PRODUCT_OF[payerId], tin: 'tin_1', locationId: 'loc_1',
  };
}

/**
 * What is ACTUALLY on the payer's file, as opposed to what any document says. The operator
 * never sees this; it is what a paid, discriminating question is answered AGAINST.
 */
function trueSegments(
  cause: RootCause, secondary: RootCause | null, payerId: PayerId, startDay: EpochDay,
): readonly EnrollmentSegment[] {
  const k = keyFor(payerId);
  const both = (c: RootCause): boolean => cause === c || secondary === c;

  // Nothing is wrong with the enrollment at all.
  if (cause === 'member_side' && secondary === null) {
    return [{
      key: k,
      status: 'active',
      effectiveFrom: addDays(startDay, -90),
      effectiveToExclusive: null,
      knownFrom: addDays(startDay, -90),
    }];
  }

  if (both('enrollment.effective_date')) {
    // Approved, but effective well AFTER the dates of service that are denying.
    return [{
      key: k, status: 'approved_not_loaded',
      effectiveFrom: addDays(startDay, 60),
      effectiveToExclusive: null,
      knownFrom: addDays(startDay, 60),
    }];
  }
  if (both('payer.roster_load_lag')) {
    // Effective on time; the roster simply had not loaded when the claims adjudicated.
    return [{
      key: k, status: 'approved_not_loaded',
      effectiveFrom: startDay,
      effectiveToExclusive: null,
      knownFrom: addDays(startDay, 38),
    }];
  }
  if (both('enrollment.recred_attestation_lapse')) {
    return [{
      key: k, status: 'terminated',
      effectiveFrom: addDays(startDay, -1080),
      effectiveToExclusive: addDays(startDay, 17),
      knownFrom: addDays(startDay, -1080),
    }];
  }
  if (both('enrollment.delegation_path')) {
    // Individual credentialing was never started. There is no segment at all, and the answer
    // has to be inferred from that absence.
    return [];
  }
  if (both('application.panel_closed')) {
    return [];
  }
  if (both('claim.npi_mapping') || both('enrollment.location_tin')) {
    // The enrollment is PERFECT. The claim carries the wrong identity.
    return [{
      key: k, status: 'active',
      effectiveFrom: addDays(startDay, -30),
      effectiveToExclusive: null,
      knownFrom: addDays(startDay, -30),
    }];
  }
  if (both('enrollment.product_network_mismatch')) {
    // In network for the commercial product, out for the carved-out behavioural product.
    return [{
      key: k, status: 'active',
      effectiveFrom: addDays(startDay, -60),
      effectiveToExclusive: null,
      knownFrom: addDays(startDay, -60),
    }];
  }
  return [];
}

/** The hidden truth for one world. Deterministic in `(seed, scenarioId, startDay)`. */
export function deriveTruth(seed: number, scenarioId: string, startDay: EpochDay): Truth {
  const forced = SCENARIO_TRUTH[scenarioId];
  const rootCause = forced === undefined
    ? drawCause(seed, scenarioId, startDay)
    : forced.rootCause;
  const collisionFamilyId = forced === undefined
    ? drawFamily(seed, scenarioId, startDay, rootCause)
    : forced.collisionFamilyId;
  const secondaryCause = drawSecondary(seed, scenarioId, startDay, collisionFamilyId, rootCause);
  const family = collisionFamily(collisionFamilyId);
  const payerId = FAMILY_PAYER[collisionFamilyId];

  const memberSideNoDefect = rootCause === 'member_side' && secondaryCause === null;

  const truePanelClosed =
    rootCause === 'application.panel_closed' || secondaryCause === 'application.panel_closed';

  const trueDelegation = !(
    rootCause === 'enrollment.delegation_path' || secondaryCause === 'enrollment.delegation_path'
  );

  const trueCarveOut: CarveOut | null =
    rootCause === 'enrollment.product_network_mismatch'
      || secondaryCause === 'enrollment.product_network_mismatch'
      ? { fromPayerId: 'mrd', toPayerId: 'cbh' }
      : null;

  const lagged =
    rootCause === 'payer.roster_load_lag' || secondaryCause === 'payer.roster_load_lag';
  const trueRosterLoadDay: EpochDay | null = lagged
    ? addDays(startDay, 38)
    : memberSideNoDefect
      ? addDays(startDay, -90)
      : null;

  return {
    seed,
    scenarioId,
    startDay: epochDay(startDay),
    rootCause,
    secondaryCause,
    collisionFamilyId,
    trueEnrollment: trueSegments(rootCause, secondaryCause, payerId, startDay),
    trueDelegation,
    truePanelClosed,
    trueCarveOut,
    trueRosterLoadDay,
    repErrorDraws: repDraws(seed, scenarioId, startDay),
    scheduledArrivals: buildScript(family.shape, startDay),
    memberSideNoDefect,
  };
}

/** The payer a world's script talks about. Family-keyed, so it is never a cause fingerprint. */
export function truthPayerId(t: Truth): PayerId {
  return FAMILY_PAYER[t.collisionFamilyId];
}

export function truthEnrollmentKey(t: Truth): EnrollmentKey {
  return keyFor(truthPayerId(t));
}
