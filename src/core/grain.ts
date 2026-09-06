/**
 * Enrollment grain. FROZEN — CONTRACT.md §3.
 *
 * MOST LIKELY SEAM BUG IN THE BUILD: claims join to enrollment on the CLAIM's 5-tuple
 * (renderingProviderId, payerId, productId, billingTin, serviceLocationId) — NOT the
 * provider's "current" TIN or location. A CO-B7 arising from a TIN or location mismatch is
 * invisible if anyone resolves the tuple from the provider record. Invariant I8 asserts this.
 *
 * Nobody re-implements `coversDay`.
 */
import type { EpochDay } from './brand';
import type { LocationId, PayerId, ProductId, ProviderId, Tin } from './ids';

/** The KEY is 5-dimensional. dateRange is the VALUE, not part of identity. */
export type EnrollmentKey = {
  readonly providerId: ProviderId;
  readonly payerId: PayerId;
  readonly productId: ProductId;
  readonly tin: Tin;
  readonly locationId: LocationId;
};

export type EnrollmentStatus =
  | 'not_started' | 'in_process' | 'approved_not_loaded' | 'active'
  | 'terminated' | 'denied' | 'unknown';

export const ENROLLMENT_STATUSES: readonly EnrollmentStatus[] = [
  'not_started', 'in_process', 'approved_not_loaded', 'active',
  'terminated', 'denied', 'unknown',
];

export type EnrollmentSegment = {
  readonly key: EnrollmentKey;
  /** EXCEPTION to the derived-nothing rule: status is printed on payer artifacts. */
  readonly status: EnrollmentStatus;
  readonly effectiveFrom: EpochDay;                 // INCLUSIVE
  readonly effectiveToExclusive: EpochDay | null;   // EXCLUSIVE; null = open-ended
  readonly knownFrom: EpochDay;                     // when the operator could first know
};

/**
 * Payers state term dates INCLUSIVE; we store half-open. If a payer says term date T, store
 * `effectiveToExclusive = T + 1`. There is EXACTLY ONE representation. (Without this rule
 * expect a one-day CO-B7 error in every scenario.)
 */
export function termDateToExclusive(inclusiveTermDay: EpochDay): EpochDay {
  return (inclusiveTermDay + 1) as EpochDay;
}

/** Inverse of `termDateToExclusive`, for rendering a payer-shaped inclusive term date. */
export function exclusiveToTermDate(effectiveToExclusive: EpochDay): EpochDay {
  return (effectiveToExclusive - 1) as EpochDay;
}

/** Stable string identity of a 5-dimensional key. Field order is frozen. */
export function grainKey(k: EnrollmentKey): string {
  return `${k.providerId}|${k.payerId}|${k.productId}|${k.tin}|${k.locationId}`;
}

export function grainEquals(a: EnrollmentKey, b: EnrollmentKey): boolean {
  return a.providerId === b.providerId
    && a.payerId === b.payerId
    && a.productId === b.productId
    && a.tin === b.tin
    && a.locationId === b.locationId;
}

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Total order over keys. Deterministic, locale-independent (no localeCompare). */
export function grainCompare(a: EnrollmentKey, b: EnrollmentKey): number {
  return cmpStr(a.providerId, b.providerId)
    || cmpStr(a.payerId, b.payerId)
    || cmpStr(a.productId, b.productId)
    || cmpStr(a.tin, b.tin)
    || cmpStr(a.locationId, b.locationId);
}

/** `grainKey@effectiveFrom` — identity of one segment of one key. */
export function segmentKey(s: EnrollmentSegment): string {
  return `${grainKey(s.key)}@${s.effectiveFrom}`;
}

export function segmentEquals(a: EnrollmentSegment, b: EnrollmentSegment): boolean {
  return grainEquals(a.key, b.key)
    && a.effectiveFrom === b.effectiveFrom
    && a.effectiveToExclusive === b.effectiveToExclusive
    && a.status === b.status
    && a.knownFrom === b.knownFrom;
}

/** Total order over segments: key, then effectiveFrom. */
export function segmentCompare(a: EnrollmentSegment, b: EnrollmentSegment): number {
  return grainCompare(a.key, b.key) || (a.effectiveFrom - b.effectiveFrom);
}

/**
 * HALF-OPEN containment: `effectiveFrom <= day < effectiveToExclusive`.
 * THE single implementation. Nobody re-implements this.
 */
export function coversDay(s: EnrollmentSegment, day: EpochDay): boolean {
  if (day < s.effectiveFrom) return false;
  if (s.effectiveToExclusive === null) return true;
  return day < s.effectiveToExclusive;
}

/**
 * Could the operator know this segment as of `day`? The roster-load lag lives here:
 * a segment may cover a DOS long before the operator could have known it existed.
 */
export function knowableOn(s: EnrollmentSegment, day: EpochDay): boolean {
  return s.knownFrom <= day;
}

/** Do two segments of the SAME key overlap in time? Half-open on both sides. */
export function overlaps(a: EnrollmentSegment, b: EnrollmentSegment): boolean {
  if (!grainEquals(a.key, b.key)) return false;
  const aEnd = a.effectiveToExclusive;
  const bEnd = b.effectiveToExclusive;
  if (aEnd !== null && aEnd <= b.effectiveFrom) return false;
  if (bEnd !== null && bEnd <= a.effectiveFrom) return false;
  return true;
}

/**
 * The claim-side 5-tuple. Constructed from the CLAIM's own fields — never resolved from the
 * provider record. See the seam-bug note at the top of this file.
 */
export function claimGrain(claim: {
  readonly renderingProviderId: ProviderId;
  readonly payerId: PayerId;
  readonly productId: ProductId;
  readonly billingTin: Tin;
  readonly serviceLocationId: LocationId;
}): EnrollmentKey {
  return {
    providerId: claim.renderingProviderId,
    payerId: claim.payerId,
    productId: claim.productId,
    tin: claim.billingTin,
    locationId: claim.serviceLocationId,
  };
}

/**
 * The segment (if any) that both covers `day` and was knowable on `asOf`.
 * Returns null rather than throwing. Ties broken by latest `effectiveFrom`, then segmentKey.
 */
export function segmentCoveringDay(
  segments: readonly EnrollmentSegment[],
  key: EnrollmentKey,
  day: EpochDay,
  asOf: EpochDay,
): EnrollmentSegment | null {
  let best: EnrollmentSegment | null = null;
  for (const s of segments) {
    if (!grainEquals(s.key, key)) continue;
    if (!coversDay(s, day)) continue;
    if (!knowableOn(s, asOf)) continue;
    if (best === null) { best = s; continue; }
    if (s.effectiveFrom > best.effectiveFrom) { best = s; continue; }
    if (s.effectiveFrom === best.effectiveFrom && segmentKey(s) > segmentKey(best)) best = s;
  }
  return best;
}
