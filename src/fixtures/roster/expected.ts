/**
 * Hand-calculated expectations for the roster domain.
 *
 * These are worked out ON PAPER from the cited rulebook, never captured from a run. A golden
 * captured from a stub certifies the stub; a number written down first catches the stub.
 *
 * SOURCES
 *  - `data/rulebook/payers.ts`      Evercare p50 80 / p90 140 · Medicare p50 15 / p90 50
 *                                   Evercare `delegationAvailable: false`
 *                                   Northbridge `delegationAvailable: true`
 *  - `data/rulebook/process.ts`     ROSTER_LOAD_LAG_DAYS { p50: 12, p90: 45 }
 *  - `fixtures/roster/world.ts`     Northgate: 3 clinicians, 3 claims at $200.00 charge each
 */

/* ── Evercare Behavioral: the non-delegated archetype ────────────────────────────────── */

/** Delegated path = roster load lag only. 12 days. */
export const EVC_DELEGATED_P50_DAYS = 12;
/** 45 days at the 90th percentile. */
export const EVC_DELEGATED_P90_DAYS = 45;
/** Non-delegated = individual credentialing (80) + roster load (12) = 92. */
export const EVC_NON_DELEGATED_P50_DAYS = 92;
/** 140 + 45 = 185. */
export const EVC_NON_DELEGATED_P90_DAYS = 185;
/** 92 - 12 = 80 days of extra wait, per clinician, purely because the payer does not delegate. */
export const EVC_EXTRA_P50_DAYS = 80;
/** 185 - 45 = 140. */
export const EVC_EXTRA_P90_DAYS = 140;

/* ── Medicare: also non-delegating, but fast ─────────────────────────────────────────── */

/** 15 + 12 = 27. */
export const MCR_NON_DELEGATED_P50_DAYS = 27;
/** 27 - 12 = 15. */
export const MCR_EXTRA_P50_DAYS = 15;

/* ── Northgate Behavioral Associates ─────────────────────────────────────────────────── */

export const NORTHGATE_MEMBER_COUNT = 3;

/**
 * Two payers appear on this group's artifacts (Evercare and Northbridge), so 3 clinicians x
 * 2 payer-products = 6 linkage pairs.
 */
export const NORTHGATE_LINKAGE_PAIRS = 6;

/** Only the owner at Evercare has an active segment covering today. */
export const NORTHGATE_ACTIVE_PAIRS = 1;

/**
 * Evercare does not delegate, so all three clinicians there need individual credentialing —
 * minus the owner, who already has an active segment. That is 2 pairs. Northbridge delegation
 * is UNKNOWN, so its 3 pairs are not counted here: unknown never becomes `false`.
 */
export const NORTHGATE_NEEDS_INDIVIDUAL_PAIRS = 2;

/** clm_1 was denied CO-B7 at a charge of $200.00. */
export const NORTHGATE_DENIED_CENTS = 20_000;
export const NORTHGATE_DENIED_LABEL = '$200.00';
export const NORTHGATE_DENIED_CLAIM_COUNT = 1;

/**
 * clm_2 (hire B, no segment at all) sits outside any knowable active segment. clm_3 is the
 * owner's and IS covered by the active segment from day 20, so it is not exposed.
 *
 * INTEGRATION: "at risk" is now the ONE definition in `engine/revenue.amountAtRiskCents` —
 * billed charges the payer paid NOTHING on. clm_2 has not been adjudicated at all, so the
 * payer has refused nothing and the money at risk is $0.00. The claim is still uncovered, and
 * that is now reported as a COUNT (`uncoveredClaimCount`) rather than as a dollar figure that
 * disagreed with the denial triage on the next screen over.
 */
export const NORTHGATE_AT_RISK_CENTS = 0;
export const NORTHGATE_AT_RISK_CLAIM_COUNT = 0;
export const NORTHGATE_UNCOVERED_CLAIM_COUNT = 1;

/** ros_1: submitted day 0, loaded day 14. Observed submit-to-load lag = 14 days. */
export const ROS1_LOAD_LAG_DAYS = 14;

/** ros_2: submitted day 0, today is day 90, never loaded. 90 days waiting. */
export const ROS2_DAYS_WAITING = 90;

/**
 * ros_2 is 90 - 45 = 45 days past the 90th-percentile load lag, so the overdue rule fires.
 */
export const ROS2_DAYS_PAST_P90 = 45;
