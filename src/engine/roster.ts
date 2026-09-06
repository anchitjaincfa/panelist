/**
 * Reasoning + ALL arithmetic for the `roster` domain.
 * A6 — group/roster, delegation, bulk roster-add, propose-only approval gate
 *
 * THE ONE IDEA THIS MODULE EXISTS TO MAKE VISIBLE
 * ----------------------------------------------
 * A group holds a Type-2 NPI bound to an EIN, and the payer contracts sit under that umbrella.
 * Individual clinicians hold Type-1 NPIs. A claim carries both: Type-1 as rendering, Type-2 as
 * billing. It is tempting to conclude from that shape that adding a clinician to a group that
 * already holds a contract is mere linkage. **For a non-delegated payer that is false.** The
 * clinician still has to be credentialed individually, per payer, and until that completes
 * their claims under the group's billing NPI will deny.
 *
 * Delegation is therefore modelled per (group x payer x product), and it selects between two
 * genuinely different paths with different day counts, computed from the payer catalog and
 * ROSTER_LOAD_LAG_DAYS rather than authored.
 *
 * And NPPES holds no roster. It registers the Type-2 NPI and stops there. Individual-to-group
 * linkage is re-established at every single payer with no central system, which is why a single
 * new hire produces one piece of work per payer and why nobody can answer "am I linked?"
 * from one place.
 *
 * Rules that apply here and are not negotiable:
 *  - `sim/internal/**` is unreachable from this file (Boundary 1, CI-enforced).
 *  - Money is `Cents`; only `engine/money.ts` may brand it. Rates are integer `Bp`.
 *  - `Math.round` is banned here; use `divRound` / `ceilDiv` / `roundDiv` from `engine/money.ts`.
 *  - No `Date`, no `Math.random`, no `Intl`. Dates come from `engine/dates.ts`.
 *  - Display strings (money, percent, date) are produced here via `engine/format.ts`,
 *    because `view/` has no arithmetic.
 *  - Unknown inputs stay unknown. Never coerce an unknown to 0.
 *  - `coversDay` is NEVER re-implemented. Every day-containment question goes through
 *    `core/grain.ts`.
 */
import type { Cents, EpochDay } from '../core/brand';
import type { EnrollmentKey, EnrollmentSegment } from '../core/grain';
import { grainKey, segmentCoveringDay } from '../core/grain';
import type {
  GroupId, LocationId, PayerId, ProductId, ProviderId, Tin,
} from '../core/ids';
import type { ProposedAction, SubjectRef } from '../core/events';
import type {
  Evidence, ObservedClaim, ObservedGroup, ObservedProvider, ObservedRosterSubmission,
  Proposal, WorldState,
} from '../core/world';
import { PAYERS, payer, payerLabel } from '../data/rulebook/payers';
import { GROUP_IS_NOT_AUTOMATIC_LINKAGE, ROSTER_LOAD_LAG_DAYS } from '../data/rulebook/process';
import { dateDisplay, dayCount, humanizeEnum, integer, iso, money, pluralize } from './format';
import { cents, sumCents } from './money';
import { amountAtRiskCents } from './revenue';

/* ══════════════════════════════ small shared shapes ══════════════════════════════ */

/**
 * A day, decomposed for `view/primitives.day(iso, display, fromToday)`. `fromToday` is the
 * subtraction the UI is not allowed to do (CONTRACT §5.15: today = 0, tomorrow = +1).
 */
export type DayParts = {
  readonly iso: string;
  readonly display: string;
  readonly fromToday: number;
};

export function dayParts(d: EpochDay, today: EpochDay): DayParts {
  return { iso: iso(d), display: dateDisplay(d), fromToday: d - today };
}

export function dayPartsOrNull(d: EpochDay | null, today: EpochDay): DayParts | null {
  return d === null ? null : dayParts(d, today);
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/* ══════════════════════════════ groups ══════════════════════════════ */

export type GroupFacts = {
  readonly groupId: string;
  readonly nameLabel: string;
  /** The EIN the Type-2 NPI is bound to, or null. A roster cannot be submitted without it. */
  readonly tin: Tin | null;
  readonly tinLabel: string;
  readonly hasTin: boolean;
  readonly locationIds: readonly LocationId[];
  readonly locationLabels: readonly string[];
  readonly memberProviderIds: readonly ProviderId[];
  readonly memberCountLabel: string;
};

/** Groups in a stable total order: name, then id. */
export function groupList(state: WorldState): readonly ObservedGroup[] {
  const gs: ObservedGroup[] = [];
  for (const g of Object.values(state.observed.groups)) gs.push(g);
  return gs.slice().sort((a, b) => cmp(a.name, b.name) || cmp(a.id, b.id));
}

export function groupIds(state: WorldState): readonly string[] {
  return groupList(state).map((g) => g.id);
}

export function primaryGroupId(state: WorldState): string | null {
  const gs = groupList(state);
  const first = gs[0];
  return first === undefined ? null : first.id;
}

function locationLabel(state: WorldState, id: LocationId): string {
  const loc = state.observed.locations[id];
  if (loc === undefined) return id;
  return `${loc.label} — ${loc.line1}, ${loc.city}, ${loc.stateCode}`;
}

export function groupFacts(state: WorldState, groupId: string): GroupFacts | null {
  const g = state.observed.groups[groupId];
  if (g === undefined) return null;
  const locationIds = g.locationIds.slice().sort(cmp);
  return {
    groupId: g.id,
    nameLabel: g.name,
    tin: g.tin,
    tinLabel: g.tin === null ? 'not set' : g.tin,
    hasTin: g.tin !== null,
    locationIds,
    locationLabels: locationIds.map((id) => locationLabel(state, id)),
    memberProviderIds: g.memberProviderIds.slice().sort(cmp),
    memberCountLabel: pluralize(g.memberProviderIds.length, 'clinician', 'clinicians'),
  };
}

function providerName(state: WorldState, id: ProviderId): string {
  const p: ObservedProvider | undefined = state.observed.providers[id];
  if (p === undefined) return id;
  return p.legalName.length === 0 ? id : p.legalName;
}

function providerLicense(state: WorldState, id: ProviderId): string {
  const p: ObservedProvider | undefined = state.observed.providers[id];
  if (p === undefined || p.licenseType === null) return 'unknown';
  return p.licenseType;
}

/** The clinician's own Type-1 NPI. Never the group's. */
function providerNpi(state: WorldState, id: ProviderId): string {
  const p: ObservedProvider | undefined = state.observed.providers[id];
  if (p === undefined || p.npi === null || p.npi.length === 0) return 'unknown';
  return p.npi;
}

/* ══════════════════════════════ delegation ══════════════════════════════ */

/**
 * Why we believe what we believe about delegation. Availability at the plan is NOT the same
 * thing as this group having been delegated: a plan that delegates has still not delegated to
 * you until it says so.
 */
export type DelegationBasis =
  | 'payer_told_us_in_writing'
  | 'payer_told_us'
  | 'plan_does_not_delegate'
  | 'not_established';

export type DelegationFacts = {
  readonly payerId: PayerId;
  readonly productId: ProductId | null;
  readonly payerLabel: string;
  readonly productLabel: string;
  /** `null` is a first-class answer and never becomes `false`. */
  readonly delegated: boolean | null;
  readonly basis: DelegationBasis;
  readonly basisLabel: string;
  readonly delegatedLabel: string;
  readonly isKnown: boolean;
  readonly whatItMeans: string;
  readonly sourceEvidenceIds: readonly string[];
};

function productLabelFor(productId: ProductId | null): string {
  return productId === null ? 'all products' : productId;
}

function delegationEvidence(
  state: WorldState,
  groupId: string,
): readonly Evidence[] {
  const out: Evidence[] = [];
  for (const e of state.observed.evidence) {
    if (e.content.c !== 'delegation') continue;
    if (e.supersededBy !== null) continue;
    const s: SubjectRef = e.subject;
    if (s.s !== 'group' || s.groupId !== groupId) continue;
    out.push(e);
  }
  return out.slice().sort((a, b) => (a.ord[0] - b.ord[0]) || (a.ord[1] - b.ord[1]) || cmp(a.id, b.id));
}

const DELEGATED_MEANS =
  'Delegated. The group holds the credentialing decision under its own Type-2 NPI and tax ID, '
  + 'so a roster add is linkage: the clinician inherits the group\'s negotiated terms once the '
  + 'roster file loads.';

const NOT_DELEGATED_MEANS =
  'Not delegated. Adding a clinician to this group\'s existing contract does NOT credential '
  + 'them. Each clinician needs a full individual application at this payer, and until it '
  + 'completes their claims under the group billing NPI will deny.';

const UNKNOWN_DELEGATION_MEANS =
  'Not established. Nobody has told us whether this group is delegated at this payer, and no '
  + 'central system holds the answer — NPPES registers the Type-2 NPI and keeps no roster. '
  + 'Until you ask, treat the slow path as the one you are on.';

const BASIS_LABEL: Readonly<Record<DelegationBasis, string>> = {
  payer_told_us_in_writing: 'The payer put it in writing',
  payer_told_us: 'The payer told us',
  plan_does_not_delegate: 'This plan does not delegate to groups',
  not_established: 'Nobody has told us',
};

/**
 * Delegation for one (group x payer x product).
 *
 * Precedence: what the payer recorded against the group, then observed delegation evidence
 * (documentary beats a phone call), then the plan-level catalog fact that the plan does not
 * delegate at all. A plan that CAN delegate but has not said it delegated to you leaves this
 * `null`, and `null` stays `null`.
 */
export function delegationFacts(
  state: WorldState,
  groupId: string,
  payerId: PayerId,
  productId: ProductId | null,
): DelegationFacts {
  const g = state.observed.groups[groupId];
  const label = payerLabel(payerId);
  const productLabel = productLabelFor(productId);

  const told = g === undefined || productId === null
    ? undefined
    : g.delegatedByPayer[`${payerId}|${productId}`];
  if (told !== undefined) {
    return {
      payerId,
      productId,
      payerLabel: label,
      productLabel,
      delegated: told,
      basis: 'payer_told_us',
      basisLabel: BASIS_LABEL.payer_told_us,
      delegatedLabel: told ? 'Delegated' : 'Not delegated',
      isKnown: true,
      whatItMeans: told ? DELEGATED_MEANS : NOT_DELEGATED_MEANS,
      sourceEvidenceIds: [],
    };
  }

  const evidence = delegationEvidence(state, groupId);
  let chosen: Evidence | null = null;
  for (const e of evidence) {
    if (e.content.c !== 'delegation') continue;
    if (e.content.delegated === 'unknown') continue;
    if (chosen === null) { chosen = e; continue; }
    // Documentary evidence outranks a call; otherwise the later observation wins.
    if (e.source.isDocumentary && !chosen.source.isDocumentary) { chosen = e; continue; }
    if (e.source.isDocumentary === chosen.source.isDocumentary && e.ord[0] >= chosen.ord[0]) {
      chosen = e;
    }
  }
  if (chosen !== null && chosen.content.c === 'delegation' && chosen.content.delegated !== 'unknown') {
    const d: boolean = chosen.content.delegated;
    const basis: DelegationBasis = chosen.source.isDocumentary
      ? 'payer_told_us_in_writing' : 'payer_told_us';
    return {
      payerId,
      productId,
      payerLabel: label,
      productLabel,
      delegated: d,
      basis,
      basisLabel: BASIS_LABEL[basis],
      delegatedLabel: d ? 'Delegated' : 'Not delegated',
      isKnown: true,
      whatItMeans: d ? DELEGATED_MEANS : NOT_DELEGATED_MEANS,
      sourceEvidenceIds: [chosen.id],
    };
  }

  const def = payer(payerId);
  if (def !== null && !def.delegationAvailable) {
    return {
      payerId,
      productId,
      payerLabel: label,
      productLabel,
      delegated: false,
      basis: 'plan_does_not_delegate',
      basisLabel: BASIS_LABEL.plan_does_not_delegate,
      delegatedLabel: 'Not delegated',
      isKnown: true,
      whatItMeans: NOT_DELEGATED_MEANS,
      sourceEvidenceIds: [],
    };
  }

  return {
    payerId,
    productId,
    payerLabel: label,
    productLabel,
    delegated: null,
    basis: 'not_established',
    basisLabel: BASIS_LABEL.not_established,
    delegatedLabel: 'unknown',
    isKnown: false,
    whatItMeans: UNKNOWN_DELEGATION_MEANS,
    sourceEvidenceIds: [],
  };
}

/* ══════════════════════════════ payer x product pairs in play ══════════════════════════════ */

export type PayerProduct = {
  readonly payerId: PayerId;
  readonly productId: ProductId;
};

/**
 * Every (payer, product) this group actually touches, taken from OBSERVED artifacts only —
 * roster submissions, applications at the group's tax ID, enrollment segments and claims.
 * There is no product catalog to enumerate from, and inventing one would be authoring.
 */
export function payerProductsInPlay(state: WorldState, groupId: string): readonly PayerProduct[] {
  const g = state.observed.groups[groupId];
  if (g === undefined) return [];
  const seen = new Set<string>();
  const out: PayerProduct[] = [];
  const add = (payerId: PayerId, productId: ProductId): void => {
    const k = `${payerId}|${productId}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ payerId, productId });
  };
  for (const r of Object.values(state.observed.rosterSubmissions)) {
    if (r.groupId === groupId) add(r.payerId, r.productId);
  }
  if (g.tin !== null) {
    const tin: Tin = g.tin;
    for (const a of Object.values(state.observed.applications)) {
      if (a.grain.tin === tin) add(a.grain.payerId, a.grain.productId);
    }
    for (const s of state.observed.enrollmentSegments) {
      if (s.key.tin === tin) add(s.key.payerId, s.key.productId);
    }
    for (const c of Object.values(state.observed.claims)) {
      if (c.billingTin === tin) add(c.payerId, c.productId);
    }
  }
  return out.slice().sort((a, b) => cmp(a.payerId, b.payerId) || cmp(a.productId, b.productId));
}

/* ══════════════════════════════ the two paths ══════════════════════════════ */

export type PathLegOwner = 'you' | 'payer' | 'nobody';

export type PathLeg = {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly owner: PathLegOwner;
  /** `null` where the leg costs no calendar time. */
  readonly p50Days: number | null;
  readonly p90Days: number | null;
  readonly daysLabel: string;
};

export type PathModel = {
  readonly kind: 'delegated' | 'non_delegated';
  readonly title: string;
  readonly headline: string;
  readonly legs: readonly PathLeg[];
  readonly p50Days: number;
  readonly p90Days: number;
  readonly p50Label: string;
  readonly p90Label: string;
};

export type PathComparison = {
  readonly payerId: PayerId;
  readonly payerLabel: string;
  readonly isReal: boolean;
  readonly archetype: string;
  readonly delegationAvailable: boolean;
  readonly delegated: PathModel;
  readonly nonDelegated: PathModel;
  /** Non-delegated p50 minus delegated p50. The whole point, in one integer. */
  readonly extraP50Days: number;
  readonly extraP50Label: string;
  readonly extraP90Days: number;
  readonly extraP90Label: string;
  readonly verdict: string;
};

const LOAD_LEG_DETAIL =
  'The payer loads the roster file into the claims system. This happens after the effective '
  + 'date, it is invisible from outside, and claims submitted inside this window can still deny.';

/**
 * Both paths for one payer, in days, from the payer catalog and ROSTER_LOAD_LAG_DAYS.
 * Nothing here is authored: the credentialing leg is the catalog's p50/p90 and the load leg is
 * the rulebook's lag distribution.
 */
export function pathComparison(payerId: PayerId): PathComparison | null {
  const def = payer(payerId);
  if (def === null) return null;
  const lag = ROSTER_LOAD_LAG_DAYS.value;

  const delegatedLegs: readonly PathLeg[] = [
    {
      id: 'roster_add',
      label: 'Add to the group roster',
      detail: 'A local record. Nothing has reached the payer yet.',
      owner: 'you',
      p50Days: 0,
      p90Days: 0,
      daysLabel: 'same day',
    },
    {
      id: 'roster_file',
      label: 'Submit the roster file to the payer',
      detail: 'The group\'s Type-2 NPI and tax ID are the umbrella; the clinician is a line on '
        + 'the file, carrying their own Type-1 NPI.',
      owner: 'you',
      p50Days: 0,
      p90Days: 0,
      daysLabel: 'same day',
    },
    {
      id: 'terms',
      label: 'The group\'s negotiated terms apply',
      detail: 'No committee, no separate contract. The delegation agreement already decided this.',
      owner: 'nobody',
      p50Days: 0,
      p90Days: 0,
      daysLabel: 'no wait',
    },
    {
      id: 'roster_load',
      label: 'Roster loads at the payer',
      detail: LOAD_LEG_DETAIL,
      owner: 'payer',
      p50Days: lag.p50,
      p90Days: lag.p90,
      daysLabel: `${dayCount(lag.p50)} typical, ${dayCount(lag.p90)} at the 90th percentile`,
    },
  ];

  const nonDelegatedLegs: readonly PathLeg[] = [
    {
      id: 'roster_add',
      label: 'Add to the group roster',
      detail: 'A local record. It does not credential anybody.',
      owner: 'you',
      p50Days: 0,
      p90Days: 0,
      daysLabel: 'same day',
    },
    {
      id: 'individual_application',
      label: 'File a full individual application',
      detail: `One per clinician, per payer, via ${def.routeLabel}. The group contract does not `
        + 'stand in for it.',
      owner: 'you',
      p50Days: 0,
      p90Days: 0,
      daysLabel: 'same day',
    },
    {
      id: 'credentialing',
      label: 'Primary source verification and committee',
      detail: 'The payer verifies licence, education, work history and malpractice, then a '
        + 'committee meets. This is the leg that takes months.',
      owner: 'payer',
      p50Days: def.p50Days,
      p90Days: def.p90Days,
      daysLabel: `${dayCount(def.p50Days)} typical, ${dayCount(def.p90Days)} at the 90th percentile`,
    },
    {
      id: 'contract',
      label: 'Effective date set',
      detail: 'The later of contract execution and committee approval.',
      owner: 'payer',
      p50Days: 0,
      p90Days: 0,
      daysLabel: 'no additional wait',
    },
    {
      id: 'roster_load',
      label: 'Roster loads at the payer',
      detail: LOAD_LEG_DETAIL,
      owner: 'payer',
      p50Days: lag.p50,
      p90Days: lag.p90,
      daysLabel: `${dayCount(lag.p50)} typical, ${dayCount(lag.p90)} at the 90th percentile`,
    },
  ];

  const delegatedP50 = lag.p50;
  const delegatedP90 = lag.p90;
  const nonDelegatedP50 = def.p50Days + lag.p50;
  const nonDelegatedP90 = def.p90Days + lag.p90;
  const extraP50 = nonDelegatedP50 - delegatedP50;
  const extraP90 = nonDelegatedP90 - delegatedP90;

  const delegated: PathModel = {
    kind: 'delegated',
    title: 'Delegated',
    headline: 'Roster add, then linkage. The clinician inherits terms the group already '
      + 'negotiated, and the only wait is the roster load.',
    legs: delegatedLegs,
    p50Days: delegatedP50,
    p90Days: delegatedP90,
    p50Label: dayCount(delegatedP50),
    p90Label: dayCount(delegatedP90),
  };

  const nonDelegated: PathModel = {
    kind: 'non_delegated',
    title: 'Not delegated',
    headline: 'Roster add credentials nobody. Every clinician files a full individual '
      + 'application, and claims deny until it lands.',
    legs: nonDelegatedLegs,
    p50Days: nonDelegatedP50,
    p90Days: nonDelegatedP90,
    p50Label: dayCount(nonDelegatedP50),
    p90Label: dayCount(nonDelegatedP90),
  };

  const verdict = def.delegationAvailable
    ? `${def.displayName} can delegate to a group. Whether it has delegated to YOUR group is a `
      + 'separate question, and this product will not assume it.'
    : `${def.displayName} does not delegate to groups. Adding a clinician to the group contract `
      + 'still requires full individual credentialing.';

  return {
    payerId,
    payerLabel: def.displayName,
    isReal: def.isReal,
    archetype: def.archetype,
    delegationAvailable: def.delegationAvailable,
    delegated,
    nonDelegated,
    extraP50Days: extraP50,
    extraP50Label: dayCount(extraP50),
    extraP90Days: extraP90,
    extraP90Label: dayCount(extraP90),
    verdict,
  };
}

/** Every payer's path comparison, in catalog order. */
export function allPathComparisons(): readonly PathComparison[] {
  const out: PathComparison[] = [];
  for (const p of PAYERS.value) {
    const c = pathComparison(p.id);
    if (c !== null) out.push(c);
  }
  return out;
}

/* ══════════════════════════════ per-payer linkage state ══════════════════════════════ */

export type LinkageState =
  | 'active'
  | 'approved_not_loaded'
  | 'individual_credentialing'
  | 'roster_submitted'
  | 'roster_only'
  | 'terminated'
  | 'denied'
  | 'not_started'
  | 'unknown';

export const LINKAGE_LABEL: Readonly<Record<LinkageState, string>> = {
  active: 'Linked and active',
  approved_not_loaded: 'Approved, not loaded',
  individual_credentialing: 'Individual credentialing in flight',
  roster_submitted: 'On a submitted roster file',
  roster_only: 'On the roster, nothing filed',
  terminated: 'Terminated',
  denied: 'Denied',
  not_started: 'Not started',
  unknown: 'unknown',
};

/** Worst-first for triage; also the tie-break order when a clinician has several locations. */
const LINKAGE_RANK: Readonly<Record<LinkageState, number>> = {
  active: 0,
  approved_not_loaded: 1,
  roster_submitted: 2,
  individual_credentialing: 3,
  roster_only: 4,
  not_started: 5,
  denied: 6,
  terminated: 7,
  unknown: 8,
};

export type MemberPayerLinkage = {
  readonly providerId: ProviderId;
  readonly payerId: PayerId;
  readonly productId: ProductId;
  readonly payerLabel: string;
  readonly state: LinkageState;
  readonly stateLabel: string;
  readonly delegated: boolean | null;
  readonly delegatedLabel: string;
  readonly delegationBasis: DelegationBasis;
  /** TRUE means a claim for this payer with today's date of service will deny. */
  readonly claimsDenyToday: boolean;
  readonly effectiveFrom: DayParts | null;
  readonly rosterSubmittedOn: DayParts | null;
  readonly rosterLoadedOn: DayParts | null;
  /** Observed submit-to-load lag in days, once both dates are known. */
  readonly observedLoadLagDays: number | null;
  readonly observedLoadLagLabel: string;
  readonly needsIndividualApplication: boolean;
  readonly note: string;
};

function locationsFor(state: WorldState, g: ObservedGroup): readonly LocationId[] {
  if (g.locationIds.length > 0) return g.locationIds.slice().sort(cmp);
  // A group with no recorded service location still bills from somewhere; fall back to the
  // locations that actually appear on its claims rather than inventing one.
  const seen = new Set<string>();
  const out: LocationId[] = [];
  for (const c of Object.values(state.observed.claims)) {
    if (g.tin !== null && c.billingTin !== g.tin) continue;
    if (seen.has(c.serviceLocationId)) continue;
    seen.add(c.serviceLocationId);
    out.push(c.serviceLocationId);
  }
  return out.slice().sort(cmp);
}

function bestSegment(
  state: WorldState,
  keys: readonly EnrollmentKey[],
  day: EpochDay,
  asOf: EpochDay,
): EnrollmentSegment | null {
  let best: EnrollmentSegment | null = null;
  for (const k of keys) {
    // coversDay lives in core/grain and is never re-implemented here.
    const s = segmentCoveringDay(state.observed.enrollmentSegments, k, day, asOf);
    if (s === null) continue;
    if (best === null) { best = s; continue; }
    if (statusRank(s.status) < statusRank(best.status)) { best = s; continue; }
    if (statusRank(s.status) === statusRank(best.status) && cmp(grainKey(s.key), grainKey(best.key)) < 0) {
      best = s;
    }
  }
  return best;
}

function statusRank(s: EnrollmentSegment['status']): number {
  switch (s) {
    case 'active': return 0;
    case 'approved_not_loaded': return 1;
    case 'in_process': return 2;
    case 'not_started': return 3;
    case 'denied': return 4;
    case 'terminated': return 5;
    default: return 6;
  }
}

function latestSubmissionFor(
  state: WorldState,
  groupId: string,
  providerId: ProviderId,
  payerId: PayerId,
  productId: ProductId,
): ObservedRosterSubmission | null {
  let best: ObservedRosterSubmission | null = null;
  for (const r of Object.values(state.observed.rosterSubmissions)) {
    if (r.groupId !== groupId) continue;
    if (r.payerId !== payerId || r.productId !== productId) continue;
    if (!r.providerIds.includes(providerId)) continue;
    if (best === null) { best = r; continue; }
    if (r.submittedOn > best.submittedOn) { best = r; continue; }
    if (r.submittedOn === best.submittedOn && cmp(r.id, best.id) > 0) best = r;
  }
  return best;
}

function applicationStageFor(
  state: WorldState,
  providerId: ProviderId,
  payerId: PayerId,
  productId: ProductId,
  tin: Tin | null,
): { readonly stage: string; readonly exists: boolean } {
  let stage = 'draft';
  let exists = false;
  for (const a of Object.values(state.observed.applications)) {
    if (a.grain.providerId !== providerId) continue;
    if (a.grain.payerId !== payerId || a.grain.productId !== productId) continue;
    if (tin !== null && a.grain.tin !== tin) continue;
    exists = true;
    stage = a.stage;
  }
  return { stage, exists };
}

/**
 * Linkage for one clinician at one (payer, product), under this group's tax ID.
 *
 * The join is on the FULL 5-tuple (provider, payer, product, tin, location) — the group's tax
 * ID and the group's locations, not the provider record's "current" ones. Resolving the tuple
 * from the provider record is the seam bug that makes a TIN or location mismatch invisible.
 */
export function memberPayerLinkage(
  state: WorldState,
  groupId: string,
  providerId: ProviderId,
  payerId: PayerId,
  productId: ProductId,
): MemberPayerLinkage | null {
  const g = state.observed.groups[groupId];
  if (g === undefined) return null;
  const today = state.meta.today;
  const del = delegationFacts(state, groupId, payerId, productId);

  const tin = g.tin;
  const keys: EnrollmentKey[] = [];
  if (tin !== null) {
    for (const locationId of locationsFor(state, g)) {
      keys.push({ providerId, payerId, productId, tin, locationId });
    }
  }
  const seg = bestSegment(state, keys, today, today);
  const sub = latestSubmissionFor(state, groupId, providerId, payerId, productId);
  const app = applicationStageFor(state, providerId, payerId, productId, tin);

  let linkage: LinkageState;
  if (seg !== null && seg.status === 'active') linkage = 'active';
  else if (seg !== null && seg.status === 'approved_not_loaded') linkage = 'approved_not_loaded';
  else if (seg !== null && seg.status === 'terminated') linkage = 'terminated';
  else if (seg !== null && seg.status === 'denied') linkage = 'denied';
  else if (app.exists && (app.stage === 'submitted' || app.stage === 'in_review'
    || app.stage === 'info_requested' || app.stage === 'approved'
    || app.stage === 'contract_sent' || app.stage === 'countersigned')) {
    linkage = 'individual_credentialing';
  } else if (app.exists && app.stage === 'denied') linkage = 'denied';
  else if (sub !== null && sub.loadedOn === null) linkage = 'roster_submitted';
  else if (sub !== null) linkage = 'approved_not_loaded';
  else if (g.memberProviderIds.includes(providerId)) linkage = 'roster_only';
  else linkage = 'not_started';

  const loadedOn = sub === null ? null : sub.loadedOn;
  const submittedOn = sub === null ? null : sub.submittedOn;
  const lagDays = (loadedOn === null || submittedOn === null) ? null : loadedOn - submittedOn;

  const needsIndividual = del.delegated !== true && linkage !== 'active';

  const note = linkage === 'active'
    ? 'Claims for this payer, at this tax ID and location, will adjudicate on the contract.'
    : del.delegated === true
      ? 'Delegated, so no individual application is required — but the roster still has to '
        + 'load before claims will pay.'
      : del.delegated === false
        ? 'Not delegated. This clinician needs their own application at this payer. Claims '
          + 'dated before it completes will deny under the group billing NPI.'
        : 'Delegation is not established here, and no central system holds the answer. Ask the '
          + 'payer before assuming a roster add did anything.';

  return {
    providerId,
    payerId,
    productId,
    payerLabel: del.payerLabel,
    state: linkage,
    stateLabel: LINKAGE_LABEL[linkage],
    delegated: del.delegated,
    delegatedLabel: del.delegatedLabel,
    delegationBasis: del.basis,
    claimsDenyToday: linkage !== 'active',
    effectiveFrom: seg === null ? null : dayParts(seg.effectiveFrom, today),
    rosterSubmittedOn: dayPartsOrNull(submittedOn, today),
    rosterLoadedOn: dayPartsOrNull(loadedOn, today),
    observedLoadLagDays: lagDays,
    observedLoadLagLabel: lagDays === null ? 'unknown' : dayCount(lagDays),
    needsIndividualApplication: needsIndividual,
    note,
  };
}

export type MemberFacts = {
  readonly providerId: ProviderId;
  readonly nameLabel: string;
  readonly licenseTypeLabel: string;
  /** The clinician's Type-1 NPI. The group's Type-2 NPI is a different number entirely. */
  readonly npiLabel: string;
  readonly linkages: readonly MemberPayerLinkage[];
  readonly activePayerLabels: readonly string[];
  readonly delegatedPayerLabels: readonly string[];
  readonly needsIndividualPayerLabels: readonly string[];
  readonly unknownPayerLabels: readonly string[];
  readonly denyingPayerCount: number;
  readonly denyingPayerCountLabel: string;
  readonly summaryLabel: string;
};

export function memberFacts(state: WorldState, groupId: string): readonly MemberFacts[] {
  const g = state.observed.groups[groupId];
  if (g === undefined) return [];
  const pairs = payerProductsInPlay(state, groupId);
  const out: MemberFacts[] = [];
  for (const providerId of g.memberProviderIds.slice().sort(cmp)) {
    const linkages: MemberPayerLinkage[] = [];
    for (const pp of pairs) {
      const l = memberPayerLinkage(state, groupId, providerId, pp.payerId, pp.productId);
      if (l !== null) linkages.push(l);
    }
    linkages.sort((a, b) => (LINKAGE_RANK[b.state] - LINKAGE_RANK[a.state])
      || cmp(a.payerId, b.payerId) || cmp(a.productId, b.productId));
    const active: string[] = [];
    const delegated: string[] = [];
    const needs: string[] = [];
    const unknown: string[] = [];
    let denying = 0;
    for (const l of linkages) {
      if (l.state === 'active') active.push(l.payerLabel);
      else denying += 1;
      if (l.delegated === true) delegated.push(l.payerLabel);
      if (l.delegated === false && l.state !== 'active') needs.push(l.payerLabel);
      if (l.delegated === null) unknown.push(l.payerLabel);
    }
    out.push({
      providerId,
      nameLabel: providerName(state, providerId),
      licenseTypeLabel: providerLicense(state, providerId),
      npiLabel: providerNpi(state, providerId),
      linkages,
      activePayerLabels: active,
      delegatedPayerLabels: delegated,
      needsIndividualPayerLabels: needs,
      unknownPayerLabels: unknown,
      denyingPayerCount: denying,
      denyingPayerCountLabel: integer(denying),
      summaryLabel: linkages.length === 0
        ? 'No payer relationships recorded yet.'
        : `${integer(active.length)} of ${integer(linkages.length)} payers linked`,
    });
  }
  return out.sort((a, b) => cmp(a.nameLabel, b.nameLabel) || cmp(a.providerId, b.providerId));
}

/* ══════════════════════════════ roster submissions ══════════════════════════════ */

export type SubmissionFacts = {
  readonly rosterSubmissionId: string;
  readonly groupId: GroupId;
  readonly payerId: PayerId;
  readonly payerLabel: string;
  readonly productId: ProductId;
  readonly productLabel: string;
  readonly providerCount: number;
  readonly providerCountLabel: string;
  readonly providerNameLabels: readonly string[];
  readonly submittedOn: DayParts;
  readonly acknowledgedOn: DayParts | null;
  readonly loadedOn: DayParts | null;
  readonly rejectedProviderLabels: readonly string[];
  readonly stateLabel: string;
  readonly loadLagDays: number | null;
  readonly loadLagLabel: string;
  readonly daysWaitingLabel: string;
  readonly delegated: boolean | null;
  readonly loadLagNote: string;
};

export function submissionFacts(
  state: WorldState,
  groupId: string | null,
): readonly SubmissionFacts[] {
  const today = state.meta.today;
  const lag = ROSTER_LOAD_LAG_DAYS.value;
  const out: SubmissionFacts[] = [];
  for (const r of Object.values(state.observed.rosterSubmissions)) {
    if (groupId !== null && r.groupId !== groupId) continue;
    const del = delegationFacts(state, r.groupId, r.payerId, r.productId);
    const loadLag = r.loadedOn === null ? null : r.loadedOn - r.submittedOn;
    const waiting = today - r.submittedOn;
    const stateLabel = r.loadedOn !== null
      ? 'Loaded'
      : r.acknowledgedOn !== null ? 'Acknowledged, not loaded' : 'Submitted, no acknowledgement';
    const loadLagNote = r.loadedOn !== null
      ? `Submitted to loaded took ${dayCount(loadLag ?? 0)}. The rulebook's design parameter is `
        + `${dayCount(lag.p50)} typical, ${dayCount(lag.p90)} at the 90th percentile.`
      : `Waiting ${dayCount(waiting)}. Claims dated inside this window can still deny even when `
        + 'the effective date is already in the past — the load is invisible from outside.';
    out.push({
      rosterSubmissionId: r.id,
      groupId: r.groupId,
      payerId: r.payerId,
      payerLabel: del.payerLabel,
      productId: r.productId,
      productLabel: r.productId,
      providerCount: r.providerIds.length,
      providerCountLabel: pluralize(r.providerIds.length, 'clinician', 'clinicians'),
      providerNameLabels: r.providerIds.slice().sort(cmp).map((p) => providerName(state, p)),
      submittedOn: dayParts(r.submittedOn, today),
      acknowledgedOn: dayPartsOrNull(r.acknowledgedOn, today),
      loadedOn: dayPartsOrNull(r.loadedOn, today),
      rejectedProviderLabels: r.rejectedProviderIds.slice().sort(cmp)
        .map((p) => providerName(state, p)),
      stateLabel,
      loadLagDays: loadLag,
      loadLagLabel: loadLag === null ? 'unknown' : dayCount(loadLag),
      daysWaitingLabel: dayCount(waiting),
      delegated: del.delegated,
      loadLagNote,
    });
  }
  return out.sort((a, b) => (b.submittedOn.fromToday - a.submittedOn.fromToday)
    || cmp(a.rosterSubmissionId, b.rosterSubmissionId));
}

/* ══════════════════════════════ the money consequence ══════════════════════════════ */

export type ExposureFacts = {
  /** Charges on claims that were denied CO-B7 under this group's billing tax ID. */
  readonly deniedCents: Cents;
  readonly deniedLabel: string;
  readonly deniedClaimCount: number;
  readonly deniedClaimCountLabel: string;
  /**
   * Billed-and-unpaid charges (the shared definition) on claims whose date of service is not
   * covered by a knowable active segment and that have NOT already come back CO-B7.
   */
  readonly atRiskCents: Cents;
  readonly atRiskLabel: string;
  readonly atRiskClaimCount: number;
  readonly atRiskClaimCountLabel: string;
  /**
   * How many claims sit outside a knowable active segment, whether or not the payer has
   * refused any of them yet. A COUNT, deliberately not a money figure: an unadjudicated claim
   * at an uncovered grain is a risk you can still act on, not a loss you have taken.
   */
  readonly uncoveredClaimCount: number;
  readonly uncoveredClaimCountLabel: string;
  readonly explanation: string;
};


/**
 * The consequence of an unlinked clinician, in money. A claim's grain comes from the CLAIM's
 * own five fields — never from the provider record.
 */
export function exposureFacts(state: WorldState, groupId: string): ExposureFacts {
  const g = state.observed.groups[groupId];
  const today = state.meta.today;
  const denied: Cents[] = [];
  const atRisk: Cents[] = [];
  let deniedCount = 0;
  let atRiskCount = 0;
  let uncoveredCount = 0;
  if (g !== undefined && g.tin !== null) {
    const tin: Tin = g.tin;
    for (const c of Object.values(state.observed.claims)) {
      if (c.billingTin !== tin) continue;
      if (!g.memberProviderIds.includes(c.renderingProviderId)) continue;
      const key: EnrollmentKey = {
        providerId: c.renderingProviderId,
        payerId: c.payerId,
        productId: c.productId,
        tin: c.billingTin,
        locationId: c.serviceLocationId,
      };
      const seg = segmentCoveringDay(state.observed.enrollmentSegments, key, c.dosDay, today);
      const covered = seg !== null && seg.status === 'active';
      const adj = c.adjudication;
      const hasB7 = adj !== null
        && (adj.claimLevelCarcs.includes('CO-B7')
          || adj.lines.some((l) => l.carcs.includes('CO-B7')));
      // INTEGRATION: both buckets are measured with THE shared definition
      // (`engine/revenue.amountAtRiskCents`) rather than with total billed charges. Billing a
      // claim in full does not put it at risk; the payer refusing to pay any of it does. The
      // previous rule counted a fully PAID claim as at risk whenever no enrollment segment was
      // visible, which is how this screen and the denial triage disagreed.
      const unpaid = amountAtRiskCents(c);
      if (hasB7) {
        denied.push(unpaid);
        if (unpaid > 0) deniedCount += 1;
      } else if (!covered && c.lifecycle !== 'voided') {
        atRisk.push(unpaid);
        if (unpaid > 0) atRiskCount += 1;
      }
      if (!covered && c.lifecycle !== 'voided' && !hasB7) uncoveredCount += 1;
    }
  }
  const deniedCents = sumCents(denied);
  const atRiskCents = sumCents(atRisk);
  return {
    deniedCents,
    deniedLabel: money(deniedCents),
    deniedClaimCount: deniedCount,
    deniedClaimCountLabel: integer(deniedCount),
    atRiskCents,
    atRiskLabel: money(atRiskCents),
    atRiskClaimCount: atRiskCount,
    atRiskClaimCountLabel: integer(atRiskCount),
    uncoveredClaimCount: uncoveredCount,
    uncoveredClaimCountLabel: integer(uncoveredCount),
    explanation:
      'A CO-B7 says the payer considered the provider ineligible on that date of service. It '
      + 'does not by itself prove an effective-date gap, a roster-load lag or a tax-ID '
      + 'mismatch — those are competing explanations, ranked on the denials screen. What is '
      + 'shown here is exposure at this group\'s billing tax ID, not a cause.',
  };
}

/* ══════════════════════════════ tiles ══════════════════════════════ */

export type TileFacts = {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly detail: string;
  readonly tone: 'neutral' | 'ok' | 'warn' | 'late' | 'info';
  readonly engineValue: string;
};

export function rosterTiles(state: WorldState, groupId: string): readonly TileFacts[] {
  const facts = groupFacts(state, groupId);
  const members = memberFacts(state, groupId);
  const subs = submissionFacts(state, groupId);
  const exposure = exposureFacts(state, groupId);

  let linkedPairs = 0;
  let totalPairs = 0;
  let needIndividual = 0;
  for (const m of members) {
    for (const l of m.linkages) {
      totalPairs += 1;
      if (l.state === 'active') linkedPairs += 1;
      else if (l.delegated === false) needIndividual += 1;
    }
  }
  let unloaded = 0;
  for (const s of subs) if (s.loadedOn === null) unloaded += 1;

  const memberCount = facts === null ? 0 : facts.memberProviderIds.length;

  return [
    {
      key: 'members',
      label: 'On the roster',
      value: integer(memberCount),
      detail: 'clinicians under the group Type-2 NPI',
      tone: 'neutral',
      engineValue: integer(memberCount),
    },
    {
      key: 'linked',
      label: 'Linked and active',
      value: `${integer(linkedPairs)} of ${integer(totalPairs)}`,
      detail: 'clinician x payer pairs that will adjudicate today',
      tone: linkedPairs === totalPairs && totalPairs > 0 ? 'ok' : 'warn',
      engineValue: integer(linkedPairs),
    },
    {
      key: 'individual',
      label: 'Still need individual credentialing',
      value: integer(needIndividual),
      detail: 'pairs where a roster add did not credential anybody',
      tone: needIndividual === 0 ? 'ok' : 'late',
      engineValue: integer(needIndividual),
    },
    {
      key: 'exposure',
      label: 'Charges denied CO-B7',
      value: exposure.deniedLabel,
      detail: `${exposure.deniedClaimCountLabel} claims at this tax ID; `
        + `${integer(unloaded)} roster files not yet loaded`,
      tone: exposure.deniedClaimCount === 0 ? 'neutral' : 'late',
      engineValue: String(exposure.deniedCents),
    },
  ];
}

/* ══════════════════════════════ the propose-only gate ══════════════════════════════ */

/**
 * A suggestion is a RULE FIRING, not an action. It records the inputs it read, the rule that
 * fired, and the output it produced, and it goes nowhere until a human approves it and then
 * submits it. In a regulated domain an agent that acts on its own is unsellable.
 *
 * The frozen `Proposal` shape has one free-text field (`rationale`), so the rule id, the
 * inputs and the output are encoded into it in a stable, parseable form rather than smuggled
 * into a second approval family. `SubmitApprovedProposal` remains the only executing step.
 */
export type RosterRuleId =
  | 'non_delegated_roster_add'
  | 'delegation_unknown'
  | 'roster_load_overdue';

export type RuleDefinition = {
  readonly id: RosterRuleId;
  readonly title: string;
  readonly statement: string;
  readonly source: string;
};

export const ROSTER_RULES: readonly RuleDefinition[] = [
  {
    id: 'non_delegated_roster_add',
    title: 'A roster add at a non-delegated payer credentials nobody',
    statement: 'If a clinician is on the group roster at a payer that does not delegate, and no '
      + 'individual application exists for that (clinician, payer, product, tax ID), then an '
      + 'individual application is required and claims will deny until it completes.',
    source: 'https://www.ncqa.org/programs/health-plans/credentialing/',
  },
  {
    id: 'delegation_unknown',
    title: 'Delegation has not been established',
    statement: 'If the payer can delegate but has never told us whether this group is '
      + 'delegated, the answer is unknown — no central system holds it — and asking is a paid '
      + 'action worth taking before assuming linkage.',
    source: 'https://www.panelist.example/methodology#delegation',
  },
  {
    id: 'roster_load_overdue',
    title: 'A submitted roster file has not loaded',
    statement: 'If a roster file was submitted more than the 90th-percentile load lag ago and '
      + 'has not loaded, the wait is no longer ordinary and the payer is worth asking.',
    source: 'https://www.panelist.example/methodology#roster-load',
  },
];

export function ruleDefinition(id: RosterRuleId): RuleDefinition | null {
  for (const r of ROSTER_RULES) if (r.id === id) return r;
  return null;
}

export type Suggestion = {
  readonly key: string;
  readonly ruleId: RosterRuleId;
  readonly ruleTitle: string;
  readonly ruleStatement: string;
  /** Exactly what the rule read, so a reviewer can check it without trusting us. */
  readonly inputs: readonly string[];
  readonly output: string;
  readonly action: ProposedAction;
  readonly actionLabel: string;
  /** The full rationale string that `ProposeAction` should carry. */
  readonly rationale: string;
  readonly alreadyProposed: boolean;
};

const RATIONALE_PREFIX = 'rule:';

/** `rule:<id> | inputs: a; b | output: ... | ...` — stable, greppable, parseable. */
export function composeRationale(
  ruleId: RosterRuleId,
  inputs: readonly string[],
  output: string,
): string {
  return `${RATIONALE_PREFIX}${ruleId} | inputs: ${inputs.join('; ')} | output: ${output}`;
}

export function parseRuleId(rationale: string): RosterRuleId | null {
  if (!rationale.startsWith(RATIONALE_PREFIX)) return null;
  const rest = rationale.slice(RATIONALE_PREFIX.length);
  const bar = rest.indexOf(' |');
  const id = (bar === -1 ? rest : rest.slice(0, bar)).trim();
  for (const r of ROSTER_RULES) if (r.id === id) return r.id;
  return null;
}

export function proposedActionLabel(a: ProposedAction): string {
  switch (a.p) {
    case 'resubmit_claim': return `Resubmit claim ${a.claimId} as ${a.newClaimId}`;
    case 'appeal_claim': return `Appeal claim ${a.claimId} at level ${integer(a.level)}`;
    case 'submit_application': return `Submit application ${a.applicationId}`;
    case 'follow_up_application':
      return `Follow up on application ${a.applicationId} by ${humanizeEnum(a.channel)}`;
    case 'submit_roster': return `Submit roster ${a.rosterSubmissionId} to ${payerLabel(a.payerId)}`;
    case 'write_off_claim': return `Write off ${money(cents(a.amountCents))} on claim ${a.claimId}`;
    case 'request_evidence':
      return `Ask ${humanizeEnum(a.channel)} about ${humanizeEnum(a.question)}`;
    default: {
      const never: never = a;
      return String(never);
    }
  }
}

function existingRationales(state: WorldState): ReadonlySet<string> {
  const s = new Set<string>();
  for (const p of Object.values(state.proposals)) {
    if (p.withdrawnOn !== null) continue;
    s.add(p.rationale);
  }
  return s;
}

/**
 * Every roster rule that fires on the current world, as suggestions. NOTHING here has acted:
 * a suggestion becomes a `ProposeAction`, which becomes a decision, which becomes a submission.
 * Three separate human-visible steps.
 *
 * `evidenceRequestIdSeed` is the count of existing evidence requests, so proposed ids follow
 * CONTRACT §0's `${prefix}_${1 + existing}` rule and are carried explicitly.
 */
export function rosterSuggestions(state: WorldState, groupId: string): readonly Suggestion[] {
  const g = state.observed.groups[groupId];
  if (g === undefined) return [];
  const today = state.meta.today;
  const lag = ROSTER_LOAD_LAG_DAYS.value;
  const seen = existingRationales(state);
  const out: Suggestion[] = [];
  let requestSeed = Object.keys(state.observed.evidenceRequests).length;

  const members = memberFacts(state, groupId);

  for (const m of members) {
    for (const l of m.linkages) {
      if (l.state === 'active') continue;
      if (l.delegated === false && l.state !== 'individual_credentialing') {
        const inputs = [
          `group ${g.name} (${g.id}) tax ID ${g.tin ?? 'not set'}`,
          `clinician ${m.nameLabel} (${m.providerId}), Type-1 NPI ${m.npiLabel}`,
          `payer ${l.payerLabel} (${l.payerId}), product ${l.productId}`,
          `delegation ${l.delegatedLabel}`,
          `linkage today ${l.stateLabel}`,
        ];
        const output = `${m.nameLabel} needs a full individual application at ${l.payerLabel}; `
          + 'a roster add did not credential them.';
        const rationale = composeRationale('non_delegated_roster_add', inputs, output);
        requestSeed += 1;
        const action: ProposedAction = {
          p: 'request_evidence',
          requestId: `req_${String(requestSeed)}`,
          channel: 'payer_portal',
          subject: { s: 'provider', providerId: m.providerId },
          question: 'enrollment_status',
        };
        out.push({
          key: `non_delegated|${m.providerId}|${l.payerId}|${l.productId}`,
          ruleId: 'non_delegated_roster_add',
          ruleTitle: ROSTER_RULES[0]?.title ?? '',
          ruleStatement: ROSTER_RULES[0]?.statement ?? '',
          inputs,
          output,
          action,
          actionLabel: proposedActionLabel(action),
          rationale,
          alreadyProposed: seen.has(rationale),
        });
      } else if (l.delegated === null) {
        const inputs = [
          `group ${g.name} (${g.id})`,
          `clinician ${m.nameLabel} (${m.providerId})`,
          `payer ${l.payerLabel} (${l.payerId}), product ${l.productId}`,
          'delegation: never stated by the payer',
        ];
        const output = `Delegation at ${l.payerLabel} is unknown, so whether the roster add did `
          + 'anything is unknown.';
        const rationale = composeRationale('delegation_unknown', inputs, output);
        requestSeed += 1;
        const action: ProposedAction = {
          p: 'request_evidence',
          requestId: `req_${String(requestSeed)}`,
          channel: 'payer_portal',
          subject: { s: 'group', groupId: g.id },
          question: 'delegation_status',
        };
        out.push({
          key: `delegation_unknown|${m.providerId}|${l.payerId}|${l.productId}`,
          ruleId: 'delegation_unknown',
          ruleTitle: ROSTER_RULES[1]?.title ?? '',
          ruleStatement: ROSTER_RULES[1]?.statement ?? '',
          inputs,
          output,
          action,
          actionLabel: proposedActionLabel(action),
          rationale,
          alreadyProposed: seen.has(rationale),
        });
      }
    }
  }

  for (const r of Object.values(state.observed.rosterSubmissions)) {
    if (r.groupId !== groupId) continue;
    if (r.loadedOn !== null) continue;
    const waited = today - r.submittedOn;
    if (waited <= lag.p90) continue;
    const inputs = [
      `roster submission ${r.id} to ${payerLabel(r.payerId)}, product ${r.productId}`,
      `submitted ${dateDisplay(r.submittedOn)}, ${dayCount(waited)} ago`,
      `90th-percentile load lag ${dayCount(lag.p90)}`,
    ];
    const output = `The load is ${dayCount(waited - lag.p90)} past the 90th percentile.`;
    const rationale = composeRationale('roster_load_overdue', inputs, output);
    requestSeed += 1;
    const action: ProposedAction = {
      p: 'request_evidence',
      requestId: `req_${String(requestSeed)}`,
      channel: 'payer_portal',
      subject: { s: 'rosterSubmission', rosterSubmissionId: r.id },
      question: 'roster_load_status',
    };
    out.push({
      key: `roster_load_overdue|${r.id}`,
      ruleId: 'roster_load_overdue',
      ruleTitle: ROSTER_RULES[2]?.title ?? '',
      ruleStatement: ROSTER_RULES[2]?.statement ?? '',
      inputs,
      output,
      action,
      actionLabel: proposedActionLabel(action),
      rationale,
      alreadyProposed: seen.has(rationale),
    });
  }

  return out.sort((a, b) => cmp(a.ruleId, b.ruleId) || cmp(a.key, b.key));
}

export type ProposalPhase = 'pending' | 'approved' | 'rejected' | 'submitted' | 'withdrawn';

export type ProposalFacts = {
  readonly proposalId: string;
  readonly phase: ProposalPhase;
  readonly title: string;
  readonly originLabel: string;
  readonly ruleId: RosterRuleId | null;
  readonly ruleTitle: string;
  readonly rationale: string;
  readonly inputsLabel: string;
  readonly outputLabel: string;
  readonly proposedOn: DayParts;
  readonly decidedOn: DayParts | null;
  readonly submittedOn: DayParts | null;
  readonly decisionLabel: string;
  readonly decisionNote: string;
  readonly canApprove: boolean;
  readonly canSubmit: boolean;
};

function phaseOf(p: Proposal): ProposalPhase {
  if (p.withdrawnOn !== null) return 'withdrawn';
  if (p.submittedOn !== null) return 'submitted';
  if (p.decision === 'approve') return 'approved';
  if (p.decision === 'reject') return 'rejected';
  return 'pending';
}

function sliceRationale(rationale: string, marker: string): string {
  const i = rationale.indexOf(marker);
  if (i === -1) return '';
  const rest = rationale.slice(i + marker.length);
  const bar = rest.indexOf(' | ');
  return (bar === -1 ? rest : rest.slice(0, bar)).trim();
}

export function proposalFacts(state: WorldState): readonly ProposalFacts[] {
  const today = state.meta.today;
  const out: ProposalFacts[] = [];
  for (const p of Object.values(state.proposals)) {
    const phase = phaseOf(p);
    const ruleId = parseRuleId(p.rationale);
    const def = ruleId === null ? null : ruleDefinition(ruleId);
    out.push({
      proposalId: p.id,
      phase,
      title: proposedActionLabel(p.action),
      originLabel: humanizeEnum(p.origin),
      ruleId,
      ruleTitle: def === null ? 'Operator-authored' : def.title,
      rationale: p.rationale,
      inputsLabel: sliceRationale(p.rationale, 'inputs: '),
      outputLabel: sliceRationale(p.rationale, 'output: '),
      proposedOn: dayParts(p.proposedOn, today),
      decidedOn: dayPartsOrNull(p.decidedOn, today),
      submittedOn: dayPartsOrNull(p.submittedOn, today),
      decisionLabel: phase === 'pending' ? 'Awaiting your decision' : humanizeEnum(phase),
      decisionNote: p.decisionNote ?? '',
      canApprove: phase === 'pending',
      canSubmit: phase === 'approved',
    });
  }
  return out.sort((a, b) => (b.proposedOn.fromToday - a.proposedOn.fromToday)
    || cmp(a.proposalId, b.proposalId));
}

export const GATE_EXPLANATION =
  'Nothing on this screen has been sent. A rule fires, a proposal records what it read and what '
  + 'it concluded, you approve or reject it, and only then can it be submitted. Approving is not '
  + 'sending: submission is a separate, deliberate step, and it is the only step that changes '
  + 'anything outside this sandbox\'s record of your decisions.';

export const NPPES_EXPLANATION =
  'NPPES does not maintain a roster. It registers the group\'s Type-2 NPI against the tax ID and '
  + 'stops there. Individual-to-group linkage is established separately at every payer, with no '
  + 'central system and no shared identifier for the relationship — which is why one new hire '
  + 'produces one piece of work per payer, and why "are we linked?" has no single place to look.';

export const GROUP_NOT_LINKAGE_NOTE = GROUP_IS_NOT_AUTOMATIC_LINKAGE.note
  ?? 'Group membership is not automatic linkage.';

