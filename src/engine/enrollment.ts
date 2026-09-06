/**
 * Reasoning + ALL arithmetic for the `enrollment` domain.
 * A2 — enrollment grain, denial triage, ranked hypotheses, discriminating evidence,
 * investigations, work queue.
 *
 * THE ONE RULE THIS FILE EXISTS TO ENFORCE: a denial produces a RANKED LIST of mechanisms,
 * each carrying the entity tuple it implicates, the evidence that supports it, the question
 * that would separate it from its rivals, and what that question costs. When the observed
 * evidence does not separate them, the answer is ABSTAIN — which carries no confidence and is
 * not a prediction of an unmodelled cause.
 *
 * This module cannot see `sim/internal/**`. Everything below is derived from `state.observed`,
 * the rulebook, and nothing else.
 */
import type { Cents, EpochDay } from '../core/brand';
import type { EvidenceChannel, EvidenceQuestion, SubjectRef } from '../core/events';
import { subjectKey } from '../core/events';
import type { EnrollmentKey, EnrollmentSegment } from '../core/grain';
import {
  claimGrain, coversDay, exclusiveToTermDate, grainCompare, grainEquals, grainKey,
  knowableOn, segmentCoveringDay,
} from '../core/grain';
import type {
  Carc, ClaimId, ContradictionId, EvidenceId, HypothesisId, InvestigationId,
  LocationId, PayerId, ProductId, ProviderId, Tin, WorkItemId,
} from '../core/ids';
import { CARC_CODES } from '../core/ids';
import type { Evidence, Investigation, ObservedClaim, WorldState } from '../core/world';
import {
  ACTIONS_PER_DAY, channelActionCost, channelLatencyDays,
} from '../data/rulebook/actions';
import { carcDefinition } from '../data/rulebook/carc';
import { channelPrior, channelRank } from '../data/rulebook/channels';
import { payer, payerLabel } from '../data/rulebook/payers';
import { CAQH_ATTESTATION_DAYS } from '../data/rulebook/process';
import type {
  HypothesisDefinition, HypothesisFamily, SignalKind,
} from '../data/rulebook/enrollment';
import {
  ABSTAIN_MIN_SEPARATION_BP, ABSTAIN_MIN_TOP_BP, carcPriors, HYPOTHESIS_FAMILIES,
  hypothesisDefinition, QUESTION_CHANNELS, QUESTION_LABEL, signalDefinition,
} from '../data/rulebook/enrollment';
import { addDays, fromIso, toIso, tryFromIso } from './dates';
import {
  dateDisplay, dayCount, integer, money, percent, relativeDays,
} from './format';
import { cents, divRound, sumCents, ZERO } from './money';

/* ══════════════════════════════ shared shapes ══════════════════════════════ */

export const UNKNOWN_TEXT = 'unknown';

/** The tuple a hypothesis points at. Never just a label. */
export type ImplicatedEntity = {
  readonly key: EnrollmentKey | null;
  readonly payerId: PayerId;
  readonly productId: ProductId | null;
  readonly tin: Tin | null;
  readonly locationId: LocationId | null;
  readonly fromDay: EpochDay | null;
  /** Payer-shaped INCLUSIVE, because that is how a payer states it. */
  readonly toInclusiveDay: EpochDay | null;
  readonly label: string;
  readonly rangeLabel: string;
};

export type FiredSignal = {
  readonly kind: SignalKind;
  readonly label: string;
  readonly observableFrom: string;
  readonly evidenceIds: readonly EvidenceId[];
};

export type RankedHypothesis = {
  readonly hypothesisId: HypothesisId;
  readonly family: HypothesisFamily;
  readonly rank: number;
  readonly title: string;
  readonly mechanism: string;
  readonly plainLanguage: string;
  readonly correction: string;
  readonly implicates: ImplicatedEntity;
  readonly confidenceBp: number;
  readonly confidenceLabel: string;
  /** Integer 0..100, for `ConfidenceBar`. */
  readonly confidencePercent: number;
  readonly supportingEvidenceIds: readonly EvidenceId[];
  readonly supportingSignals: readonly FiredSignal[];
  /** The single best question that would separate this one from its rivals. */
  readonly discriminatingQuestion: string | null;
  readonly dismissed: boolean;
  readonly pinned: boolean;
};

export type DiscriminatingProbe = {
  readonly probeId: string;
  readonly question: EvidenceQuestion;
  readonly questionLabel: string;
  readonly channel: EvidenceChannel;
  readonly channelLabel: string;
  readonly actionCost: number;
  readonly latencyDays: number;
  readonly costLabel: string;
  readonly confirmationNote: string;
  /** Hypothesis ids this answer would tell apart. */
  readonly separates: readonly HypothesisId[];
  readonly pairsSeparated: number;
  readonly expectationLines: readonly string[];
};

/** ABSTAIN is a first-class output and carries NO confidence. */
export type TriageOutcome =
  | { readonly t: 'ranked'; readonly top: RankedHypothesis }
  | { readonly t: 'abstain'; readonly reason: string };

export type ClaimTriage = {
  readonly claimId: ClaimId;
  readonly grain: EnrollmentKey;
  readonly dosDay: EpochDay;
  readonly payerId: PayerId;
  readonly carcs: readonly Carc[];
  readonly whatThePayerSaid: string;
  readonly whatThatDoesNotProve: string;
  readonly amountAtRiskCents: Cents;
  readonly hypotheses: readonly RankedHypothesis[];
  readonly outcome: TriageOutcome;
  readonly probes: readonly DiscriminatingProbe[];
  readonly evidenceIds: readonly EvidenceId[];
  readonly signals: readonly FiredSignal[];
  readonly timelyFilingDeadline: EpochDay;
  readonly appealDeadline: EpochDay | null;
  readonly investigationId: InvestigationId | null;
};

/* ══════════════════════════════ small helpers ══════════════════════════════ */

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function familyIndex(f: HypothesisFamily): number {
  for (let i = 0; i < HYPOTHESIS_FAMILIES.length; i += 1) {
    if (HYPOTHESIS_FAMILIES[i] === f) return i;
  }
  return HYPOTHESIS_FAMILIES.length;
}

function uniqueSorted<T extends string>(xs: readonly T[]): readonly T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const x of xs) {
    if (seen.has(x)) continue;
    seen.add(x);
    out.push(x);
  }
  return out.slice().sort(cmpStr);
}

/** Claim-level and line-level CARCs, deduplicated, in the frozen code order. */
export function claimCarcs(claim: ObservedClaim): readonly Carc[] {
  const adj = claim.adjudication;
  if (adj === null) return [];
  const seen = new Set<string>();
  const out: Carc[] = [];
  const push = (c: Carc): void => {
    if (seen.has(c)) return;
    seen.add(c);
    out.push(c);
  };
  for (const c of adj.claimLevelCarcs) push(c);
  for (const l of adj.lines) {
    for (const c of l.carcs) push(c);
  }
  return out;
}

/** PR-* is patient responsibility, not a denial. CO-45 alone is a write-down, not a denial. */
export function isDenied(claim: ObservedClaim): boolean {
  const adj = claim.adjudication;
  if (adj === null) return false;
  for (const c of claimCarcs(claim)) {
    const d = carcDefinition(c);
    if (d === null) continue;
    if (d.group === 'PR') continue;
    if (d.family === 'patient_share') continue;
    if (c === 'CO-45') continue;
    return true;
  }
  return false;
}

/**
 * Billed and unpaid. ZERO additional rounding: an integer sum of already-integer line charges
 * for lines the payer paid nothing on. (CONTRACT §4c)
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

/** THE timely-filing deadline. Date of service plus the payer window. Invariant I16. */
export function timelyFilingDeadline(claim: ObservedClaim): EpochDay {
  const p = payer(claim.payerId);
  const days = p === null ? 90 : p.timelyFilingDays;
  return addDays(claim.dosDay, days);
}

/** THE appeal deadline. Denial date plus the payer window. Invariant I17. */
export function appealDeadline(claim: ObservedClaim): EpochDay | null {
  const adj = claim.adjudication;
  if (adj === null) return null;
  if (!isDenied(claim)) return null;
  const p = payer(claim.payerId);
  const days = p === null ? 180 : p.appealDays;
  return addDays(adj.receivedOn, days);
}

/* ══════════════════════════════ the enrollment grain ══════════════════════════════ */

export type GrainRow = {
  readonly grainKey: string;
  readonly key: EnrollmentKey;
  readonly providerLabel: string;
  readonly payerLabel: string;
  readonly productLabel: string;
  readonly tinLabel: string;
  readonly locationLabel: string;
  readonly statusLabel: string;
  readonly effectiveFrom: EpochDay;
  /** Rendered as the payer states it: INCLUSIVE. Stored half-open. */
  readonly termDateInclusive: EpochDay | null;
  readonly knownFrom: EpochDay;
  readonly knownLagDays: number;
  readonly sourceEvidenceIds: readonly EvidenceId[];
};

function providerLabelOf(state: WorldState, id: ProviderId): string {
  const p = state.observed.providers[id];
  if (p === undefined) return id;
  return p.legalName.length === 0 ? id : p.legalName;
}

function locationLabelOf(state: WorldState, id: LocationId): string {
  const l = state.observed.locations[id];
  if (l === undefined) return id;
  return l.label.length === 0 ? id : l.label;
}

function productLabelOf(id: ProductId): string {
  return id;
}

function tinLabelOf(id: Tin): string {
  return id;
}

/** Segments the operator could know about today, in total order. */
export function knowableSegments(state: WorldState): readonly EnrollmentSegment[] {
  const today = state.meta.today;
  const rows = state.observed.enrollmentSegments.filter((s) => knowableOn(s, today));
  return rows.slice().sort((a, b) => grainCompare(a.key, b.key)
    || (a.effectiveFrom - b.effectiveFrom)
    || cmpStr(grainKey(a.key), grainKey(b.key)));
}

function segmentEvidenceIds(state: WorldState, s: EnrollmentSegment): readonly EvidenceId[] {
  const wanted = grainKey(s.key);
  const out: EvidenceId[] = [];
  for (const e of observableEvidence(state)) {
    if (e.subject.s !== 'enrollment') continue;
    if (grainKey(e.subject.key) !== wanted) continue;
    out.push(e.id);
  }
  return uniqueSorted(out);
}

export function enrollmentGrainRows(state: WorldState): readonly GrainRow[] {
  const out: GrainRow[] = [];
  for (const s of knowableSegments(state)) {
    const term = s.effectiveToExclusive === null ? null : exclusiveToTermDate(s.effectiveToExclusive);
    out.push({
      grainKey: grainKey(s.key),
      key: s.key,
      providerLabel: providerLabelOf(state, s.key.providerId),
      payerLabel: payerLabel(s.key.payerId),
      productLabel: productLabelOf(s.key.productId),
      tinLabel: tinLabelOf(s.key.tin),
      locationLabel: locationLabelOf(state, s.key.locationId),
      statusLabel: humanStatus(s.status),
      effectiveFrom: s.effectiveFrom,
      termDateInclusive: term,
      knownFrom: s.knownFrom,
      knownLagDays: s.knownFrom - s.effectiveFrom,
      sourceEvidenceIds: segmentEvidenceIds(state, s),
    });
  }
  return out;
}

function humanStatus(s: string): string {
  switch (s) {
    case 'not_started': return 'Not started';
    case 'in_process': return 'In process';
    case 'approved_not_loaded': return 'Approved, not loaded';
    case 'active': return 'Active';
    case 'terminated': return 'Terminated';
    case 'denied': return 'Denied';
    default: return UNKNOWN_TEXT;
  }
}

/**
 * THE JOIN. A claim joins to enrollment on ITS OWN five-tuple
 * `(renderingProviderId, payerId, productId, billingTin, serviceLocationId)` — never on the
 * provider record's current TIN or location. Invariant I8 asserts exactly this, because a
 * CO-B7 caused by a TIN or location mismatch is invisible the moment anyone resolves the
 * tuple from the provider.
 */
export function claimEnrollmentJoin(
  state: WorldState,
  claim: ObservedClaim,
): EnrollmentSegment | null {
  const key = claimGrain(claim);
  return segmentCoveringDay(
    state.observed.enrollmentSegments, key, claim.dosDay, state.meta.today,
  );
}

/** Every segment for this exact tuple, knowable today, in effective-date order. */
export function segmentsForKey(
  state: WorldState,
  key: EnrollmentKey,
): readonly EnrollmentSegment[] {
  return knowableSegments(state).filter((s) => grainEquals(s.key, key));
}

/* ══════════════════════════════ evidence selection ══════════════════════════════ */

/** Everything observable today that has not been superseded, in the frozen `ord` order. */
export function observableEvidence(state: WorldState): readonly Evidence[] {
  const today = state.meta.today;
  const rows = state.observed.evidence.filter(
    (e) => e.observedOn <= today && e.supersededBy === null,
  );
  return rows.slice().sort((a, b) => (a.ord[0] - b.ord[0])
    || (a.ord[1] - b.ord[1])
    || cmpStr(a.ord[2], b.ord[2]));
}

function subjectMatchesClaim(state: WorldState, s: SubjectRef, claim: ObservedClaim): boolean {
  const key = claimGrain(claim);
  switch (s.s) {
    case 'claim': return s.claimId === claim.id;
    case 'claimLine': return s.claimId === claim.id;
    case 'enrollment': return grainEquals(s.key, key);
    case 'provider': return s.providerId === claim.renderingProviderId;
    case 'payer': return s.payerId === claim.payerId;
    case 'application': {
      const app = state.observed.applications[s.applicationId];
      return app !== undefined && grainEquals(app.grain, key);
    }
    case 'rosterSubmission': {
      const sub = state.observed.rosterSubmissions[s.rosterSubmissionId];
      if (sub === undefined) return false;
      return sub.payerId === claim.payerId
        && sub.productId === claim.productId
        && sub.providerIds.includes(claim.renderingProviderId);
    }
    default: return false;
  }
}

export function evidenceForClaim(state: WorldState, claim: ObservedClaim): readonly Evidence[] {
  return observableEvidence(state).filter((e) => subjectMatchesClaim(state, e.subject, claim));
}

/* ══════════════════════════════ signal detection ══════════════════════════════ */

type SignalHit = { readonly kind: SignalKind; readonly evidenceIds: readonly EvidenceId[] };

function pushHit(
  acc: Map<SignalKind, EvidenceId[]>,
  kind: SignalKind,
  evidenceId: EvidenceId | null,
): void {
  const cur = acc.get(kind);
  const list = cur === undefined ? [] : cur;
  if (evidenceId !== null && !list.includes(evidenceId)) list.push(evidenceId);
  acc.set(kind, list);
}

function isoDayOrNull(iso: string | null): EpochDay | null {
  if (iso === null) return null;
  if (iso === 'unknown') return null;
  return tryFromIso(iso);
}

/**
 * Every predicate that fires for this claim, with the evidence ids that made it fire.
 * OBSERVED STATE ONLY. Nothing here reads a cause.
 */
export function signalsForClaim(state: WorldState, claim: ObservedClaim): readonly FiredSignal[] {
  const acc = new Map<SignalKind, EvidenceId[]>();
  const key = claimGrain(claim);
  const dos = claim.dosDay;
  const today = state.meta.today;

  /* ---- enrollment grid ---- */
  const covering = claimEnrollmentJoin(state, claim);
  if (covering === null) {
    pushHit(acc, 'no_knowable_segment_covers_dos', null);
  } else {
    if (covering.status === 'active') pushHit(acc, 'segment_covers_dos_and_active', null);
    if (claim.submittedOn !== null && covering.knownFrom > claim.submittedOn) {
      pushHit(acc, 'covering_segment_known_after_claim_submitted', null);
    }
  }
  for (const s of segmentsForKey(state, key)) {
    if (s.effectiveFrom > dos) pushHit(acc, 'segment_effective_after_dos', null);
    const end = s.effectiveToExclusive;
    if (end !== null && end <= dos) pushHit(acc, 'segment_terminated_before_dos', null);
  }

  /* ---- sibling tuples: the TIN / location / product traps ---- */
  for (const s of knowableSegments(state)) {
    if (s.key.providerId !== key.providerId) continue;
    if (s.key.payerId !== key.payerId) continue;
    if (grainEquals(s.key, key)) continue;
    if (!coversDay(s, dos)) continue;
    if (s.status !== 'active' && s.status !== 'approved_not_loaded') continue;
    if (s.key.tin !== key.tin && s.key.productId === key.productId
      && s.key.locationId === key.locationId) {
      pushHit(acc, 'other_tin_active_on_dos', null);
    }
    if (s.key.locationId !== key.locationId && s.key.productId === key.productId
      && s.key.tin === key.tin) {
      pushHit(acc, 'other_location_active_on_dos', null);
    }
    if (s.key.productId !== key.productId) {
      pushHit(acc, 'other_product_active_on_dos', null);
    }
  }

  /* ---- provider record ---- */
  const prov = state.observed.providers[key.providerId];
  if (prov !== undefined) {
    if (prov.npi === null || prov.npi.length === 0) pushHit(acc, 'provider_npi_missing', null);
    else pushHit(acc, 'provider_npi_present', null);
    if (prov.taxonomyCode === null || prov.taxonomyCode.length === 0) {
      pushHit(acc, 'provider_taxonomy_missing', null);
    }
    const attested = prov.caqh.lastAttestedOn;
    if (attested !== null && dos - attested > CAQH_ATTESTATION_DAYS.value) {
      pushHit(acc, 'caqh_attestation_stale_at_dos', null);
    }
    if (!prov.caqh.authorizedPayerIds.includes(key.payerId)) {
      pushHit(acc, 'caqh_payer_not_authorized', null);
    }
  }

  /* ---- payer rulebook ---- */
  const p = payer(key.payerId);
  if (p !== null) {
    if (p.delegationAvailable) pushHit(acc, 'payer_delegation_available', null);
    else pushHit(acc, 'payer_is_non_delegated', null);
    if (p.carveOutToPayerId !== null) pushHit(acc, 'payer_carves_out_behavioral_health', null);
    if (claim.submittedOn !== null && claim.submittedOn - dos > p.timelyFilingDays) {
      pushHit(acc, 'filed_after_timely_window', null);
    }
  }

  /* ---- applications ---- */
  let anyApp = false;
  let approvedBeforeDos = false;
  let anySubmitted = false;
  for (const app of Object.values(state.observed.applications)) {
    if (!grainEquals(app.grain, key)) continue;
    anyApp = true;
    if (app.submittedOn !== null) anySubmitted = true;
    if (app.approvedOn !== null && app.approvedOn <= dos) approvedBeforeDos = true;
    const due = isoDayOrNull(app.recredentialDueIso);
    if (due !== null && due < dos) pushHit(acc, 'recredential_due_before_dos', null);
  }
  if (approvedBeforeDos) pushHit(acc, 'individual_application_approved_before_dos', null);
  if (!anyApp || !anySubmitted) pushHit(acc, 'individual_application_never_submitted', null);

  /* ---- rosters ---- */
  let onRoster = false;
  for (const sub of Object.values(state.observed.rosterSubmissions)) {
    if (sub.payerId !== key.payerId) continue;
    if (sub.productId !== key.productId) continue;
    if (!sub.providerIds.includes(key.providerId)) continue;
    onRoster = true;
    if (!anySubmitted) pushHit(acc, 'on_roster_without_individual_application', null);
  }
  if (!onRoster) pushHit(acc, 'not_on_roster_for_payer', null);

  /* ---- sibling denials ---- */
  const siblings = deniedClaims(state).filter((c) => c.id !== claim.id);
  for (const c of siblings) {
    const sameCarc = claimCarcs(c).some((x) => claimCarcs(claim).includes(x));
    if (!sameCarc) continue;
    if (c.payerId === claim.payerId && c.productId === claim.productId
      && c.billingTin === claim.billingTin && c.serviceLocationId === claim.serviceLocationId
      && c.renderingProviderId !== claim.renderingProviderId) {
      pushHit(acc, 'sibling_denials_share_tuple_prefix', null);
    }
    if (c.renderingProviderId === claim.renderingProviderId && c.payerId === claim.payerId) {
      pushHit(acc, 'sibling_denials_share_provider', null);
    }
  }

  /* ---- duplicates ---- */
  for (const c of Object.values(state.observed.claims)) {
    if (c.id === claim.id) continue;
    if (c.dosDay !== dos) continue;
    if (!grainEquals(claimGrain(c), key)) continue;
    if (c.createdOn <= claim.createdOn) pushHit(acc, 'earlier_claim_same_tuple_same_dos', null);
  }

  /* ---- evidence ---- */
  for (const e of evidenceForClaim(state, claim)) {
    if (e.observedOn > today) continue;
    const c = e.content;
    switch (c.c) {
      case 'effective_date': {
        const d = isoDayOrNull(c.dateIso);
        if (d === null) break;
        if (d > dos) pushHit(acc, 'evidence_says_effective_after_dos', e.id);
        else pushHit(acc, 'evidence_says_effective_on_or_before_dos', e.id);
        break;
      }
      case 'roster_load': {
        const d = isoDayOrNull(c.loadedOnIso);
        if (d !== null && d > dos) pushHit(acc, 'evidence_says_roster_loaded_after_dos', e.id);
        break;
      }
      case 'enrollment_state': {
        if (c.state === 'active') pushHit(acc, 'evidence_says_enrollment_active', e.id);
        if (c.state === 'not_started') pushHit(acc, 'evidence_says_enrollment_not_started', e.id);
        if (c.state === 'terminated') pushHit(acc, 'evidence_says_enrollment_terminated', e.id);
        break;
      }
      case 'term_date': {
        const d = isoDayOrNull(c.inclusiveDateIso);
        if (d !== null && d < dos) pushHit(acc, 'evidence_says_enrollment_terminated', e.id);
        break;
      }
      case 'delegation': {
        if (c.delegated === false) pushHit(acc, 'evidence_says_delegation_absent', e.id);
        break;
      }
      case 'no_information': {
        pushHit(acc, 'evidence_returned_no_information', e.id);
        break;
      }
      default: break;
    }
  }

  const hits: SignalHit[] = [];
  for (const [kind, ids] of acc) hits.push({ kind, evidenceIds: uniqueSorted(ids) });
  hits.sort((a, b) => cmpStr(a.kind, b.kind));

  const out: FiredSignal[] = [];
  for (const h of hits) {
    const def = signalDefinition(h.kind);
    if (def === null) continue;
    out.push({
      kind: h.kind,
      label: def.label,
      observableFrom: def.observableFrom,
      evidenceIds: h.evidenceIds,
    });
  }
  return out;
}

export function deniedClaims(state: WorldState): readonly ObservedClaim[] {
  const rows = Object.values(state.observed.claims).filter(isDenied);
  return rows.slice().sort((a, b) => (a.dosDay - b.dosDay) || cmpStr(a.id, b.id));
}

/* ══════════════════════════════ scoring ══════════════════════════════ */

type Scored = { readonly family: HypothesisFamily; readonly score: number };

/**
 * Prior times likelihood ratios, all in integer basis points, one `divRound` per factor.
 * No floats anywhere, so replay is byte-stable.
 */
function scoreFamilies(
  carcs: readonly Carc[],
  signals: readonly FiredSignal[],
): readonly Scored[] {
  const base = new Map<HypothesisFamily, number>();
  for (const carc of carcs) {
    const cp = carcPriors(carc);
    if (cp === null) continue;
    for (const row of cp.priors) {
      const cur = base.get(row.family);
      base.set(row.family, (cur === undefined ? 0 : cur) + row.priorBp);
    }
  }
  const out: Scored[] = [];
  for (const [family, prior] of base) {
    let score = prior;
    for (const s of signals) {
      const def = signalDefinition(s.kind);
      if (def === null) continue;
      const lr = def.effects[family];
      if (lr === undefined) continue;
      score = divRound(score * lr, 10_000);
    }
    out.push({ family, score });
  }
  out.sort((a, b) => (b.score - a.score) || (familyIndex(a.family) - familyIndex(b.family)));
  return out;
}

/**
 * Largest-remainder apportionment to exactly 10000 bp. Deterministic: remainders tie-break on
 * the frozen family order, so the same inputs always produce the same split.
 */
function apportionBp(scored: readonly Scored[]): readonly { readonly family: HypothesisFamily; readonly bp: number }[] {
  let total = 0;
  for (const s of scored) total += s.score;
  if (total <= 0) return scored.map((s) => ({ family: s.family, bp: 0 }));
  const floors: { family: HypothesisFamily; bp: number; rem: number; idx: number }[] = [];
  let assigned = 0;
  for (const s of scored) {
    const exact = s.score * 10_000;
    const bp = Math.floor(exact / total);
    floors.push({ family: s.family, bp, rem: exact - bp * total, idx: familyIndex(s.family) });
    assigned += bp;
  }
  let left = 10_000 - assigned;
  const order = floors.slice().sort((a, b) => (b.rem - a.rem) || (a.idx - b.idx));
  for (const row of order) {
    if (left <= 0) break;
    row.bp += 1;
    left -= 1;
  }
  const byFamily = new Map<HypothesisFamily, number>();
  for (const row of floors) byFamily.set(row.family, row.bp);
  return scored.map((s) => ({ family: s.family, bp: byFamily.get(s.family) ?? 0 }));
}

/* ══════════════════════════════ implicated entities ══════════════════════════════ */

function rangeLabelFor(fromDay: EpochDay | null, toInclusive: EpochDay | null): string {
  if (fromDay === null && toInclusive === null) return 'no date range implicated';
  const a = fromDay === null ? UNKNOWN_TEXT : dateDisplay(fromDay);
  const b = toInclusive === null ? 'open-ended' : dateDisplay(toInclusive);
  return `${a} to ${b}`;
}

function implicatedFor(
  state: WorldState,
  claim: ObservedClaim,
  def: HypothesisDefinition,
): ImplicatedEntity {
  const key = claimGrain(claim);
  const covering = claimEnrollmentJoin(state, claim);

  const claimSide = (fromDay: EpochDay | null, toInclusive: EpochDay | null): ImplicatedEntity => ({
    key,
    payerId: key.payerId,
    productId: key.productId,
    tin: key.tin,
    locationId: key.locationId,
    fromDay,
    toInclusiveDay: toInclusive,
    label: tupleLabel(state, key),
    rangeLabel: rangeLabelFor(fromDay, toInclusive),
  });

  switch (def.scope) {
    case 'payer':
      return {
        key: null,
        payerId: key.payerId,
        productId: key.productId,
        tin: null,
        locationId: null,
        fromDay: null,
        toInclusiveDay: null,
        label: `${payerLabel(key.payerId)} · ${key.productId}`,
        rangeLabel: 'applies to the whole contract, not one date range',
      };
    case 'member':
      return {
        key: null,
        payerId: key.payerId,
        productId: key.productId,
        tin: null,
        locationId: null,
        fromDay: claim.dosDay,
        toInclusiveDay: claim.dosDay,
        label: `${payerLabel(key.payerId)} member benefit on ${dateDisplay(claim.dosDay)}`,
        rangeLabel: rangeLabelFor(claim.dosDay, claim.dosDay),
      };
    case 'claim':
      return {
        key,
        payerId: key.payerId,
        productId: key.productId,
        tin: key.tin,
        locationId: key.locationId,
        fromDay: claim.dosDay,
        toInclusiveDay: claim.dosDay,
        label: `claim ${claim.id} · ${tupleLabel(state, key)}`,
        rangeLabel: rangeLabelFor(claim.dosDay, claim.dosDay),
      };
    case 'sibling_grain': {
      const sib = siblingSegmentFor(state, claim, def.family);
      if (sib === null) return claimSide(claim.dosDay, claim.dosDay);
      const term = sib.effectiveToExclusive === null
        ? null
        : exclusiveToTermDate(sib.effectiveToExclusive);
      return {
        key: sib.key,
        payerId: sib.key.payerId,
        productId: sib.key.productId,
        tin: sib.key.tin,
        locationId: sib.key.locationId,
        fromDay: sib.effectiveFrom,
        toInclusiveDay: term,
        label: tupleLabel(state, sib.key),
        rangeLabel: rangeLabelFor(sib.effectiveFrom, term),
      };
    }
    default: {
      if (def.family === 'effective_date_gap') {
        const later = earliestSegmentStartAfter(state, key, claim.dosDay);
        if (later !== null) {
          return claimSide(claim.dosDay, addDays(later, -1));
        }
        return claimSide(claim.dosDay, null);
      }
      if (def.family === 'enrollment_terminated') {
        const ended = latestSegmentEndBefore(state, key, claim.dosDay);
        return claimSide(ended, claim.dosDay);
      }
      if (def.family === 'roster_load_lag' && covering !== null) {
        return claimSide(covering.effectiveFrom, addDays(covering.knownFrom, -1));
      }
      return claimSide(claim.dosDay, claim.dosDay);
    }
  }
}

function tupleLabel(state: WorldState, key: EnrollmentKey): string {
  return `${providerLabelOf(state, key.providerId)} · ${payerLabel(key.payerId)} · `
    + `${key.productId} · ${key.tin} · ${locationLabelOf(state, key.locationId)}`;
}

function siblingSegmentFor(
  state: WorldState,
  claim: ObservedClaim,
  family: HypothesisFamily,
): EnrollmentSegment | null {
  const key = claimGrain(claim);
  let best: EnrollmentSegment | null = null;
  for (const s of knowableSegments(state)) {
    if (s.key.providerId !== key.providerId) continue;
    if (s.key.payerId !== key.payerId) continue;
    if (grainEquals(s.key, key)) continue;
    if (!coversDay(s, claim.dosDay)) continue;
    let match = false;
    if (family === 'tin_mismatch') {
      match = s.key.tin !== key.tin && s.key.productId === key.productId
        && s.key.locationId === key.locationId;
    } else if (family === 'location_mismatch') {
      match = s.key.locationId !== key.locationId && s.key.productId === key.productId
        && s.key.tin === key.tin;
    } else if (family === 'product_network_mismatch') {
      match = s.key.productId !== key.productId;
    }
    if (!match) continue;
    if (best === null || grainCompare(s.key, best.key) < 0) best = s;
  }
  return best;
}

function earliestSegmentStartAfter(
  state: WorldState,
  key: EnrollmentKey,
  day: EpochDay,
): EpochDay | null {
  let best: EpochDay | null = null;
  for (const s of segmentsForKey(state, key)) {
    if (s.effectiveFrom <= day) continue;
    if (best === null || s.effectiveFrom < best) best = s.effectiveFrom;
  }
  return best;
}

function latestSegmentEndBefore(
  state: WorldState,
  key: EnrollmentKey,
  day: EpochDay,
): EpochDay | null {
  let best: EpochDay | null = null;
  for (const s of segmentsForKey(state, key)) {
    const end = s.effectiveToExclusive;
    if (end === null || end > day) continue;
    const inclusive = exclusiveToTermDate(end);
    if (best === null || inclusive > best) best = inclusive;
  }
  return best;
}

/* ══════════════════════════════ discriminating evidence ══════════════════════════════ */

/**
 * A question SEPARATES two hypotheses when both predict an answer to it and the answers
 * differ. Ranked by how many rival pairs it would tell apart, then by what it costs.
 */
export function discriminatingProbes(
  hypotheses: readonly RankedHypothesis[],
): readonly DiscriminatingProbe[] {
  const live = hypotheses.filter((h) => !h.dismissed);
  const byQuestion = new Map<EvidenceQuestion, { id: HypothesisId; expect: string }[]>();
  for (const h of live) {
    const def = hypothesisDefinition(h.family);
    if (def === null) continue;
    for (const p of def.predictions) {
      const cur = byQuestion.get(p.question);
      const list = cur === undefined ? [] : cur;
      list.push({ id: h.hypothesisId, expect: p.expect });
      byQuestion.set(p.question, list);
    }
  }

  const probes: DiscriminatingProbe[] = [];
  for (const [question, rows] of byQuestion) {
    let pairs = 0;
    for (let i = 0; i < rows.length; i += 1) {
      for (let j = i + 1; j < rows.length; j += 1) {
        const a = rows[i];
        const b = rows[j];
        if (a === undefined || b === undefined) continue;
        if (a.expect !== b.expect) pairs += 1;
      }
    }
    if (pairs === 0) continue;
    const channels = QUESTION_CHANNELS[question];
    const channel: EvidenceChannel = channels[0] ?? 'payer_portal';
    const prior = channelPrior(channel);
    const actions = channelActionCost(channel);
    const latency = channelLatencyDays(channel);
    const lines = rows.slice()
      .sort((a, b) => cmpStr(a.id, b.id))
      .map((r) => `${r.id}: expects ${r.expect}`);
    probes.push({
      probeId: `${question}|${channel}`,
      question,
      questionLabel: QUESTION_LABEL[question],
      channel,
      channelLabel: prior === null ? channel : prior.label,
      actionCost: actions,
      latencyDays: latency,
      costLabel: costLabelFor(actions, latency),
      confirmationNote: confirmationNoteFor(channel),
      separates: rows.slice().map((r) => r.id).sort(cmpStr),
      pairsSeparated: pairs,
      expectationLines: lines,
    });
  }

  probes.sort((a, b) => (b.pairsSeparated - a.pairsSeparated)
    || (a.actionCost - b.actionCost)
    || (channelRank(a.channel) - channelRank(b.channel))
    || cmpStr(a.probeId, b.probeId));
  return probes;
}

/** What an action costs you, with no latency claim attached. */
export function actionCostLabel(actions: number): string {
  return actions === 0
    ? 'costs no action budget'
    : `costs ${integer(actions)} of your ${integer(ACTIONS_PER_DAY)} daily actions`;
}

export function costLabelFor(actions: number, latencyDays: number): string {
  const a = actions === 0
    ? 'no action budget'
    : `${integer(actions)} of your ${integer(ACTIONS_PER_DAY)} daily actions`;
  const l = latencyDays === 0 ? 'answer the same day' : `answer in ${dayCount(latencyDays)}`;
  return `${a}, ${l}`;
}

export function confirmationNoteFor(channel: EvidenceChannel): string {
  const p = channelPrior(channel);
  if (p === null) return UNKNOWN_TEXT;
  const reliability = percent(p.priorCorrectBp);
  switch (p.criterion) {
    case 'never_confirming':
      return `This channel is right about ${reliability} of the time and can never confirm on `
        + 'its own. It can move a ranking; it cannot settle one.';
    case 'documentary_alone':
      return `Documentary. On its own this is enough to confirm. Right about ${reliability} of `
        + 'the time.';
    case 'payer_written_only':
      return `Confirming only when it is the payer own writing. Right about ${reliability} of `
        + 'the time.';
    default:
      return `Needs ${integer(p.minimumCorroboratingSources)} corroborating source from a `
        + `different channel. Right about ${reliability} of the time.`;
  }
}

/* ══════════════════════════════ triage ══════════════════════════════ */

export function hypothesisIdFor(scope: string, family: HypothesisFamily): HypothesisId {
  return `hyp_${scope}_${family}`;
}

function investigationForClaim(state: WorldState, claimId: ClaimId): Investigation | null {
  const rows = Object.values(state.workspace.investigations)
    .filter((i) => i.claimIds.includes(claimId) && i.mergedIntoInvestigationId === null);
  rows.sort((a, b) => cmpStr(a.id, b.id));
  return rows[0] ?? null;
}

function buildHypotheses(
  state: WorldState,
  claim: ObservedClaim,
  scoreRows: readonly Scored[],
  signals: readonly FiredSignal[],
  scope: string,
  dismissedIds: readonly HypothesisId[],
  pinnedId: HypothesisId | null,
): readonly RankedHypothesis[] {
  const shares = apportionBp(scoreRows);
  const out: RankedHypothesis[] = [];
  let rank = 0;
  for (const row of shares) {
    const def = hypothesisDefinition(row.family);
    if (def === null) continue;
    const supporting = signals.filter((s) => {
      const sd = signalDefinition(s.kind);
      return sd !== null && sd.effects[row.family] !== undefined;
    });
    const evidenceIds: EvidenceId[] = [];
    for (const s of supporting) {
      for (const id of s.evidenceIds) if (!evidenceIds.includes(id)) evidenceIds.push(id);
    }
    const id = hypothesisIdFor(scope, row.family);
    rank += 1;
    out.push({
      hypothesisId: id,
      family: row.family,
      rank,
      title: def.title,
      mechanism: def.mechanism,
      plainLanguage: def.plainLanguage,
      correction: def.correction,
      implicates: implicatedFor(state, claim, def),
      confidenceBp: row.bp,
      confidenceLabel: percent(row.bp),
      confidencePercent: divRound(row.bp, 100),
      supportingEvidenceIds: uniqueSorted(evidenceIds),
      supportingSignals: supporting,
      discriminatingQuestion: null,
      dismissed: dismissedIds.includes(id),
      pinned: pinnedId === id,
    });
  }
  return out;
}

function attachDiscriminators(
  hypotheses: readonly RankedHypothesis[],
  probes: readonly DiscriminatingProbe[],
): readonly RankedHypothesis[] {
  return hypotheses.map((h) => {
    for (const p of probes) {
      if (p.separates.includes(h.hypothesisId)) {
        return { ...h, discriminatingQuestion: `${p.questionLabel} (${p.channelLabel})` };
      }
    }
    return h;
  });
}

function decideOutcome(hypotheses: readonly RankedHypothesis[]): TriageOutcome {
  const live = hypotheses.filter((h) => !h.dismissed);
  const pinned = live.find((h) => h.pinned);
  if (pinned !== undefined) return { t: 'ranked', top: pinned };
  const top = live[0];
  if (top === undefined) {
    return {
      t: 'abstain',
      reason: 'No modelled mechanism produces this code. Panelist will not name a cause it '
        + 'cannot describe.',
    };
  }
  if (top.confidenceBp < ABSTAIN_MIN_TOP_BP.value) {
    return {
      t: 'abstain',
      reason: `The leading mechanism only reaches ${percent(top.confidenceBp)}. What has been `
        + 'observed does not single one out. Ask the discriminating question below.',
    };
  }
  const second = live[1];
  if (second !== undefined
    && top.confidenceBp - second.confidenceBp < ABSTAIN_MIN_SEPARATION_BP.value) {
    return {
      t: 'abstain',
      reason: `${percent(top.confidenceBp)} against ${percent(second.confidenceBp)} is not a `
        + 'separation. Two mechanisms fit what has been observed equally well.',
    };
  }
  return { t: 'ranked', top };
}

function whatThePayerSaidFor(carcs: readonly Carc[]): string {
  const parts: string[] = [];
  for (const c of carcs) {
    const d = carcDefinition(c);
    if (d === null) continue;
    parts.push(`${c}: ${d.meaning}`);
  }
  return parts.length === 0 ? 'The payer returned no adjustment reason.' : parts.join(' ');
}

function whatThatDoesNotProveFor(carcs: readonly Carc[]): string {
  const parts: string[] = [];
  for (const c of carcs) {
    const d = carcDefinition(c);
    if (d === null || d.doesNotProve === null) continue;
    parts.push(`${c}: ${d.doesNotProve}`);
  }
  return parts.length === 0
    ? 'This code carries no standard caveat, which is not the same as carrying none.'
    : parts.join(' ');
}

export function triageClaim(state: WorldState, claimId: string): ClaimTriage | null {
  const claim = state.observed.claims[claimId];
  if (claim === undefined) return null;
  if (!isDenied(claim)) return null;

  const carcs = claimCarcs(claim);
  const signals = signalsForClaim(state, claim);
  const scored = scoreFamilies(carcs, signals);
  const inv = investigationForClaim(state, claim.id);
  const dismissed = inv === null ? [] : inv.dismissedHypothesisIds;
  const pinned = inv === null ? null : inv.pinnedHypothesisId;
  const scope = inv === null ? claim.id : inv.id;

  const base = buildHypotheses(state, claim, scored, signals, scope, dismissed, pinned);
  const probes = discriminatingProbes(base);
  const hypotheses = attachDiscriminators(base, probes);

  const evidence = evidenceForClaim(state, claim);
  return {
    claimId: claim.id,
    grain: claimGrain(claim),
    dosDay: claim.dosDay,
    payerId: claim.payerId,
    carcs,
    whatThePayerSaid: whatThePayerSaidFor(carcs),
    whatThatDoesNotProve: whatThatDoesNotProveFor(carcs),
    amountAtRiskCents: amountAtRiskCents(claim),
    hypotheses,
    outcome: decideOutcome(hypotheses),
    probes,
    evidenceIds: evidence.map((e) => e.id),
    signals,
    timelyFilingDeadline: timelyFilingDeadline(claim),
    appealDeadline: appealDeadline(claim),
    investigationId: inv === null ? null : inv.id,
  };
}

export function triageAll(state: WorldState): readonly ClaimTriage[] {
  const out: ClaimTriage[] = [];
  for (const c of deniedClaims(state)) {
    const t = triageClaim(state, c.id);
    if (t !== null) out.push(t);
  }
  out.sort((a, b) => (b.amountAtRiskCents - a.amountAtRiskCents)
    || (a.dosDay - b.dosDay)
    || cmpStr(a.claimId, b.claimId));
  return out;
}

/** Total exposure across every denial. Integer sum of already-integer per-claim amounts. */
export function totalAtRiskCents(state: WorldState): Cents {
  return sumCents(triageAll(state).map((t) => t.amountAtRiskCents));
}

export function abstentionCount(state: WorldState): number {
  let n = 0;
  for (const t of triageAll(state)) if (t.outcome.t === 'abstain') n += 1;
  return n;
}

/* ══════════════════════════════ confirmation ══════════════════════════════ */

export type ConfirmationCheck = {
  readonly satisfied: boolean;
  readonly reasons: readonly string[];
};

/**
 * Confirmation requires evidence satisfying the `ConfirmationCriterion` of EVERY cited item,
 * and at least one cited item that is not `never_confirming`. `rep_call` is never_confirming:
 * a phone call can suggest and can never confirm.
 */
export function checkConfirmation(items: readonly Evidence[]): ConfirmationCheck {
  const reasons: string[] = [];
  if (items.length === 0) {
    return { satisfied: false, reasons: ['No evidence was cited.'] };
  }
  const channels = new Set<EvidenceChannel>();
  for (const e of items) channels.add(e.source.channel);

  let anyConfirming = false;
  for (const e of items) {
    const crit = e.confirmation.criterion;
    if (crit !== 'never_confirming') anyConfirming = true;
    if (crit === 'documentary_alone' || crit === 'payer_written_only') {
      if (!e.source.isDocumentary) {
        reasons.push(`${e.id} is cited as documentary but is not a document.`);
      }
      continue;
    }
    let corroborators = 0;
    for (const ch of e.confirmation.requiresCorroborationFrom) {
      if (ch === e.source.channel) continue;
      if (channels.has(ch)) corroborators += 1;
    }
    const needed = crit === 'never_confirming'
      ? (e.confirmation.minimumCorroboratingSources > 1
        ? e.confirmation.minimumCorroboratingSources
        : 1)
      : e.confirmation.minimumCorroboratingSources;
    if (corroborators < needed) {
      reasons.push(
        `${e.id} (${e.source.channel}) needs ${integer(needed)} corroborating source from a `
        + `different channel and has ${integer(corroborators)}.`,
      );
    }
  }
  if (!anyConfirming) {
    reasons.push(
      'Every cited item is from a channel that can never confirm on its own. A representative '
      + 'can suggest; a representative cannot settle it.',
    );
  }
  return { satisfied: reasons.length === 0, reasons: reasons.slice().sort(cmpStr) };
}

export function evidenceByIds(
  state: WorldState,
  ids: readonly EvidenceId[],
): readonly Evidence[] {
  const out: Evidence[] = [];
  for (const id of ids) {
    for (const e of state.observed.evidence) if (e.id === id) out.push(e);
  }
  return out;
}

/* ══════════════════════════════ investigations ══════════════════════════════ */

export type InvestigationReport = {
  readonly investigationId: InvestigationId;
  readonly title: string;
  readonly openedOn: EpochDay;
  readonly claimIds: readonly ClaimId[];
  readonly claimCount: number;
  readonly amountAtRiskCents: Cents;
  readonly hypotheses: readonly RankedHypothesis[];
  readonly probes: readonly DiscriminatingProbe[];
  readonly outcome: TriageOutcome;
  /** `confirmedDefect === null` means SUSPECTED. It must never render as confirmed. */
  readonly isConfirmed: boolean;
  readonly defectLabel: string;
  readonly confirmedHypothesisId: HypothesisId | null;
  readonly confirmingEvidenceIds: readonly EvidenceId[];
  readonly confirmationRequirement: string;
  readonly evidenceIds: readonly EvidenceId[];
  readonly sharedTupleLabel: string;
  readonly resolutionLabel: string | null;
  readonly closedOn: EpochDay | null;
};

function sharedTupleLabelFor(state: WorldState, claims: readonly ObservedClaim[]): string {
  const first = claims[0];
  if (first === undefined) return 'no claims attached';
  let samePayer = true; let sameProduct = true; let sameTin = true;
  let sameLocation = true; let sameProvider = true;
  for (const c of claims) {
    if (c.payerId !== first.payerId) samePayer = false;
    if (c.productId !== first.productId) sameProduct = false;
    if (c.billingTin !== first.billingTin) sameTin = false;
    if (c.serviceLocationId !== first.serviceLocationId) sameLocation = false;
    if (c.renderingProviderId !== first.renderingProviderId) sameProvider = false;
  }
  const parts: string[] = [];
  parts.push(samePayer ? payerLabel(first.payerId) : 'multiple payers');
  parts.push(sameProduct ? first.productId : 'multiple products');
  parts.push(sameTin ? first.billingTin : 'multiple tax IDs');
  parts.push(sameLocation ? locationLabelOf(state, first.serviceLocationId) : 'multiple locations');
  parts.push(sameProvider
    ? providerLabelOf(state, first.renderingProviderId)
    : `${integer(new Set(claims.map((c) => c.renderingProviderId)).size)} clinicians`);
  return parts.join(' · ');
}

export function investigationReport(
  state: WorldState,
  investigationId: string,
): InvestigationReport | null {
  const inv = state.workspace.investigations[investigationId];
  if (inv === undefined) return null;

  const claims: ObservedClaim[] = [];
  for (const id of inv.claimIds) {
    const c = state.observed.claims[id];
    if (c !== undefined) claims.push(c);
  }
  claims.sort((a, b) => (a.dosDay - b.dosDay) || cmpStr(a.id, b.id));

  /* Aggregate: each claim votes with its own normalized posterior. */
  const votes = new Map<HypothesisFamily, number>();
  const allSignals: FiredSignal[] = [];
  const evidenceIds: EvidenceId[] = [];
  for (const c of claims) {
    const signals = signalsForClaim(state, c);
    for (const s of signals) {
      if (!allSignals.some((x) => x.kind === s.kind)) allSignals.push(s);
      for (const id of s.evidenceIds) if (!evidenceIds.includes(id)) evidenceIds.push(id);
    }
    const shares = apportionBp(scoreFamilies(claimCarcs(c), signals));
    for (const row of shares) {
      const cur = votes.get(row.family);
      votes.set(row.family, (cur === undefined ? 0 : cur) + row.bp);
    }
  }
  allSignals.sort((a, b) => cmpStr(a.kind, b.kind));

  const scored: Scored[] = [];
  for (const [family, score] of votes) scored.push({ family, score });
  scored.sort((a, b) => (b.score - a.score) || (familyIndex(a.family) - familyIndex(b.family)));

  const anchor = claims[0];
  const base = anchor === undefined
    ? []
    : buildHypotheses(
      state, anchor, scored, allSignals, inv.id, inv.dismissedHypothesisIds,
      inv.pinnedHypothesisId,
    );
  const probes = discriminatingProbes(base);
  const hypotheses = attachDiscriminators(base, probes);

  const confirmed = inv.confirmedDefect;
  return {
    investigationId: inv.id,
    title: inv.title,
    openedOn: inv.openedOn,
    claimIds: inv.claimIds,
    claimCount: inv.claimIds.length,
    amountAtRiskCents: sumCents(claims.map(amountAtRiskCents)),
    hypotheses,
    probes,
    outcome: decideOutcome(hypotheses),
    isConfirmed: confirmed !== null,
    defectLabel: confirmed !== null ? 'Confirmed shared defect' : 'Suspected common cause',
    confirmedHypothesisId: confirmed === null ? null : confirmed.hypothesisId,
    confirmingEvidenceIds: confirmed === null ? [] : confirmed.confirmingEvidenceIds,
    confirmationRequirement:
      'Confirmation needs evidence satisfying the confirmation rule of every item you cite. A '
      + 'phone call is never confirming on its own.',
    evidenceIds: uniqueSorted(evidenceIds),
    sharedTupleLabel: sharedTupleLabelFor(state, claims),
    resolutionLabel: inv.resolution === null ? null : humanResolution(inv.resolution),
    closedOn: inv.closedOn,
  };
}

function humanResolution(r: string): string {
  switch (r) {
    case 'corrected': return 'Corrected';
    case 'no_defect_found': return 'No defect found';
    case 'insufficient_evidence': return 'Closed for insufficient evidence';
    case 'abandoned': return 'Abandoned';
    default: return UNKNOWN_TEXT;
  }
}

export function openInvestigations(state: WorldState): readonly InvestigationReport[] {
  const rows = Object.values(state.workspace.investigations)
    .filter((i) => i.mergedIntoInvestigationId === null)
    .slice()
    .sort((a, b) => (a.openedOn - b.openedOn) || cmpStr(a.id, b.id));
  const out: InvestigationReport[] = [];
  for (const i of rows) {
    const r = investigationReport(state, i.id);
    if (r !== null) out.push(r);
  }
  return out;
}

/**
 * The candidate the twelve-denial case is about: denials that share a tuple prefix and a
 * denial code but are not yet in one investigation.
 */
export type LinkageCandidate = {
  readonly candidateId: string;
  readonly label: string;
  readonly claimIds: readonly ClaimId[];
  readonly amountAtRiskCents: Cents;
  readonly carc: Carc;
};

export function linkageCandidates(state: WorldState): readonly LinkageCandidate[] {
  const groups = new Map<string, ObservedClaim[]>();
  for (const c of deniedClaims(state)) {
    if (investigationForClaim(state, c.id) !== null) continue;
    for (const carc of claimCarcs(c)) {
      const d = carcDefinition(carc);
      if (d === null || d.group === 'PR' || carc === 'CO-45') continue;
      const k = `${carc}|${c.payerId}|${c.productId}|${c.billingTin}|${c.serviceLocationId}`;
      const cur = groups.get(k);
      const list = cur === undefined ? [] : cur;
      if (!list.some((x) => x.id === c.id)) list.push(c);
      groups.set(k, list);
    }
  }
  const out: LinkageCandidate[] = [];
  for (const [k, claims] of groups) {
    if (claims.length < 2) continue;
    const carcPart = k.split('|')[0];
    if (carcPart === undefined) continue;
    const carc = CARC_CODES.find((x) => x === carcPart);
    if (carc === undefined) continue;
    const sorted = claims.slice().sort((a, b) => (a.dosDay - b.dosDay) || cmpStr(a.id, b.id));
    out.push({
      candidateId: k,
      label: `${integer(sorted.length)} ${carcPart} denials sharing `
        + `${sharedTupleLabelFor(state, sorted)}`,
      claimIds: sorted.map((c) => c.id),
      amountAtRiskCents: sumCents(sorted.map(amountAtRiskCents)),
      carc,
    });
  }
  out.sort((a, b) => (b.claimIds.length - a.claimIds.length)
    || (b.amountAtRiskCents - a.amountAtRiskCents)
    || cmpStr(a.candidateId, b.candidateId));
  return out;
}

/* ══════════════════════════════ the work queue ══════════════════════════════ */

export type WorkItemKind =
  | 'triage_denial'
  | 'open_linked_investigation'
  | 'ask_discriminating_question'
  | 'appeal_deadline'
  | 'timely_filing_deadline'
  | 'resolve_contradiction'
  | 'chase_evidence_request'
  | 'follow_up_application';

export type WorkItem = {
  readonly workItemId: WorkItemId;
  readonly kind: WorkItemKind;
  readonly title: string;
  readonly why: string;
  readonly channelLabel: string;
  readonly actionCost: number;
  readonly costLabel: string;
  readonly dueDay: EpochDay | null;
  readonly dueFromToday: number | null;
  readonly provesDone: string;
  /** Every claim whose dollars this item is about. Attribution is per CLAIM, not per item. */
  readonly claimIds: readonly ClaimId[];
  /**
   * Dollars are attributed to the FIRST item in final order that covers a given claim. Every
   * later item covering the same claim carries `null`, so the same money is never counted
   * twice down the list — which is the whole reason one investigation beats twelve letters.
   */
  readonly moneyGroupKey: string;
  readonly amountCents: Cents | null;
  readonly amountLabel: string;
  readonly href: string;
  readonly subjectKeyRef: string;
  readonly dismissed: boolean;
  readonly snoozed: boolean;
};

function workItemId(kind: WorkItemKind, subject: string): WorkItemId {
  return `wrk_${kind}_${subject}`;
}

export function workQueue(state: WorldState): readonly WorkItem[] {
  const today = state.meta.today;
  const raw: {
    kind: WorkItemKind; title: string; why: string; channelLabel: string; actionCost: number;
    dueDay: EpochDay | null; provesDone: string; group: string;
    claimIds: readonly ClaimId[]; href: string; subject: string;
  }[] = [];

  const riskOf = (claimId: ClaimId): Cents => {
    const c = state.observed.claims[claimId];
    return c === undefined ? ZERO : amountAtRiskCents(c);
  };
  const riskOfAll = (ids: readonly ClaimId[]): Cents => sumCents(ids.map(riskOf));

  /* One investigation over many denials, before twelve separate appeals. */
  for (const cand of linkageCandidates(state)) {
    raw.push({
      kind: 'open_linked_investigation',
      title: `Open one investigation over ${integer(cand.claimIds.length)} related denials`,
      why: cand.label,
      channelLabel: 'Nothing leaves your desk',
      actionCost: 0,
      dueDay: null,
      provesDone: 'An investigation exists whose claim list is exactly these claims.',
      group: `cand:${cand.candidateId}`,
      claimIds: cand.claimIds,
      href: '/enrollment',
      subject: cand.candidateId,
    });
  }

  for (const t of triageAll(state)) {
    const group = t.investigationId === null ? `clm:${t.claimId}` : `inv:${t.investigationId}`;
    if (t.investigationId === null) {
      raw.push({
        kind: 'triage_denial',
        title: `Work out why ${t.claimId} denied`,
        why: t.whatThatDoesNotProve,
        channelLabel: 'Nothing leaves your desk',
        actionCost: 0,
        dueDay: t.appealDeadline,
        provesDone: 'The denial carries a ranked explanation, or an explicit abstention.',
        group,
        claimIds: [t.claimId],
        href: '/enrollment',
        subject: t.claimId,
      });
    }
    const appeal = t.appealDeadline;
    if (appeal !== null) {
      raw.push({
        kind: 'appeal_deadline',
        title: `Appeal window closes on ${dateDisplay(appeal)} for ${t.claimId}`,
        why: `The payer window is ${dayCount(payerAppealDays(t.payerId))} from the remittance `
          + 'date. This is a contract default you can change, not a fact about your contract.',
        channelLabel: 'Payer appeal',
        actionCost: 0,
        dueDay: appeal,
        provesDone: 'An appeal is on file with an outcome date.',
        group,
        claimIds: [t.claimId],
        href: '/enrollment',
        subject: `${t.claimId}_appeal`,
      });
    }
  }

  for (const rep of openInvestigations(state)) {
    if (rep.closedOn !== null) continue;
    const probe = rep.probes[0];
    if (probe === undefined) continue;
    raw.push({
      kind: 'ask_discriminating_question',
      title: probe.questionLabel,
      why: `It is the one answer that would tell ${integer(probe.separates.length)} of the `
        + `live explanations apart for ${rep.title}.`,
      channelLabel: probe.channelLabel,
      actionCost: probe.actionCost,
      dueDay: null,
      provesDone: 'Evidence arrives on that question and the ranking moves or the rivals fall away.',
      group: `inv:${rep.investigationId}`,
      claimIds: rep.claimIds,
      href: '/enrollment/investigations',
      subject: `${rep.investigationId}_${probe.probeId}`,
    });
  }

  for (const c of Object.values(state.observed.contradictions)) {
    if (c.resolvedOn !== null) continue;
    raw.push({
      kind: 'resolve_contradiction',
      title: `Two sources disagree about ${c.question.split('_').join(' ')}`,
      why: 'Disagreement across channels is never resolved automatically. You decide which one '
        + 'you are keeping, and why.',
      channelLabel: 'Nothing leaves your desk',
      actionCost: 0,
      dueDay: null,
      provesDone: 'The contradiction records a kept source and a rationale.',
      group: `ctr:${c.id}`,
      claimIds: [],
      href: '/enrollment',
      subject: c.id,
    });
  }

  for (const r of Object.values(state.observed.evidenceRequests)) {
    if (r.cancelledOn !== null) continue;
    if (r.fulfilledByEvidenceId !== null) continue;
    if (r.expectedOn >= today) continue;
    raw.push({
      kind: 'chase_evidence_request',
      title: `${r.id} is past its expected answer date`,
      why: 'A paid action is spent when you take it. Chasing it costs again.',
      channelLabel: r.channel,
      actionCost: channelActionCost(r.channel),
      dueDay: r.expectedOn,
      provesDone: 'The request is fulfilled by a piece of evidence, or you cancel it.',
      group: `req:${r.id}`,
      claimIds: [],
      href: '/enrollment',
      subject: r.id,
    });
  }

  for (const app of Object.values(state.observed.applications)) {
    if (app.submittedOn === null) continue;
    if (app.stage === 'approved' || app.stage === 'countersigned' || app.stage === 'denied') continue;
    if (app.withdrawnOn !== null) continue;
    const p = payer(app.grain.payerId);
    const p90 = p === null ? 120 : p.p90Days;
    const due = addDays(app.submittedOn, p90);
    if (today < due) continue;
    raw.push({
      kind: 'follow_up_application',
      title: `${app.id} has been open longer than this payer usually takes`,
      why: `${payerLabel(app.grain.payerId)} clears ninety percent of applications within `
        + `${dayCount(p90)}. This one is past that.`,
      channelLabel: 'Payer portal',
      actionCost: channelActionCost('payer_portal'),
      dueDay: due,
      provesDone: 'The application stage moves, or the payer states what it is waiting on.',
      group: `app:${app.id}`,
      claimIds: [],
      href: '/credentialing',
      subject: app.id,
    });
  }

  /* Deadlines first, then dollars, then a stable id. Ordering decides who carries the money. */
  raw.sort((a, b) => {
    const ad = a.dueDay === null ? 1 : 0;
    const bd = b.dueDay === null ? 1 : 0;
    if (ad !== bd) return ad - bd;
    if (a.dueDay !== null && b.dueDay !== null && a.dueDay !== b.dueDay) return a.dueDay - b.dueDay;
    const ar = riskOfAll(a.claimIds);
    const br = riskOfAll(b.claimIds);
    if (ar !== br) return br - ar;
    return cmpStr(`${a.kind}|${a.subject}`, `${b.kind}|${b.subject}`);
  });

  /*
   * ATTRIBUTION IS PER CLAIM, not per item. A claim's exposure belongs to the first item that
   * covers it; every later item covering the same claim shows nothing. Grouping by item would
   * count the twelve denials once inside the investigation item and again in each claim's own
   * row, which is exactly the inflation this queue exists to avoid.
   */
  const countedClaims = new Set<string>();
  const out: WorkItem[] = [];
  for (const r of raw) {
    const id = workItemId(r.kind, r.subject);
    const fresh: ClaimId[] = [];
    for (const c of r.claimIds) {
      if (countedClaims.has(c)) continue;
      countedClaims.add(c);
      fresh.push(c);
    }
    const attributed = riskOfAll(fresh);
    const amount: Cents | null = attributed === 0 ? null : attributed;
    const carriesNothing = r.claimIds.length === 0 || riskOfAll(r.claimIds) === 0;
    const dismissedEntry = state.workspace.dismissed[id];
    const snoozeUntil = state.workspace.snoozed[id];
    out.push({
      workItemId: id,
      kind: r.kind,
      title: r.title,
      why: r.why,
      channelLabel: r.channelLabel,
      actionCost: r.actionCost,
      costLabel: actionCostLabel(r.actionCost),
      dueDay: r.dueDay,
      dueFromToday: r.dueDay === null ? null : r.dueDay - today,
      provesDone: r.provesDone,
      claimIds: r.claimIds,
      moneyGroupKey: r.group,
      amountCents: amount,
      amountLabel: amount === null
        ? (carriesNothing ? 'no dollars attached' : 'counted once, above')
        : money(amount),
      href: r.href,
      subjectKeyRef: r.subject,
      dismissed: dismissedEntry !== undefined,
      snoozed: snoozeUntil !== undefined && snoozeUntil > today,
    });
  }
  return out;
}

function payerAppealDays(payerId: PayerId): number {
  const p = payer(payerId);
  return p === null ? 180 : p.appealDays;
}

/** Dollars in the queue, counted once. */
export function workQueueMoneyCents(state: WorldState): Cents {
  const parts: Cents[] = [];
  for (const w of workQueue(state)) {
    if (w.dismissed) continue;
    if (w.amountCents !== null) parts.push(w.amountCents);
  }
  return sumCents(parts);
}

export function budgetLabel(state: WorldState): string {
  const left = state.budget.actionsPerDay - state.budget.actionsUsedToday;
  return `${integer(left)} of ${integer(state.budget.actionsPerDay)} actions left today`;
}

/* ══════════════════════════════ evidence cards ══════════════════════════════ */

export type EvidenceSummary = {
  readonly evidenceId: EvidenceId;
  readonly channel: EvidenceChannel;
  readonly channelLabel: string;
  readonly question: EvidenceQuestion;
  readonly questionLabel: string;
  readonly summary: string;
  readonly observedOn: EpochDay;
  readonly issuedOnDay: EpochDay | null;
  readonly reliabilityLabel: string;
  readonly confirmingLabel: string;
  readonly superseded: boolean;
  readonly contradicted: boolean;
  readonly costLabel: string;
  readonly read: boolean;
  readonly subjectKeyRef: string;
};

export function summarizeContent(e: Evidence): string {
  const c = e.content;
  switch (c.c) {
    case 'enrollment_state': return `Enrollment state: ${humanStatus(c.state)}.`;
    case 'effective_date':
      return c.dateIso === 'unknown'
        ? 'Effective date: the source would not say.'
        : `States an effective date of ${dateDisplay(fromIso(c.dateIso))}.`;
    case 'term_date':
      return c.inclusiveDateIso === 'unknown'
        ? 'Term date: the source would not say.'
        : `States a term date of ${dateDisplay(fromIso(c.inclusiveDateIso))}, stated inclusive.`;
    case 'application_stage': return `Application stage: ${c.stage.split('_').join(' ')}.`;
    case 'panel_state':
      return `Panel: ${c.panel}. Panel status is never authoritative on its own.`;
    case 'claim_state':
      return `Claim ${c.lifecycle.split('_').join(' ')}`
        + (c.carcs.length === 0 ? '.' : ` with ${c.carcs.join(', ')}.`);
    case 'fee_schedule':
      return c.allowedCents === 'unknown'
        ? `Allowed amount for ${c.cpt}: the source would not say.`
        : `Allowed amount for ${c.cpt}: ${money(cents(c.allowedCents))}.`;
    case 'delegation':
      return c.delegated === 'unknown'
        ? 'Delegation: the source would not say.'
        : `Delegation: ${c.delegated ? 'delegated' : 'NOT delegated'}.`;
    case 'roster_load':
      return c.loadedOnIso === 'unknown'
        ? 'Roster load date: the source would not say.'
        : `Roster loaded on ${dateDisplay(fromIso(c.loadedOnIso))}.`;
    case 'no_information':
      return `Came back with nothing: ${c.reason.split('_').join(' ')}. The action was still spent.`;
    default: return UNKNOWN_TEXT;
  }
}

export function evidenceSummaries(
  state: WorldState,
  items: readonly Evidence[],
): readonly EvidenceSummary[] {
  return items.map((e) => {
    const prior = channelPrior(e.source.channel);
    return {
      evidenceId: e.id,
      channel: e.source.channel,
      channelLabel: prior === null ? e.source.channel : prior.label,
      question: e.question,
      questionLabel: QUESTION_LABEL[e.question],
      summary: summarizeContent(e),
      observedOn: e.observedOn,
      issuedOnDay: e.issuedOn === null ? null : fromIso(e.issuedOn),
      reliabilityLabel: `Right about ${percent(e.source.priorCorrectBp)} of the time`,
      confirmingLabel: confirmationNoteFor(e.source.channel),
      superseded: e.supersededBy !== null,
      contradicted: e.contradictionIds.length > 0,
      costLabel: costLabelFor(e.cost.actions, e.cost.latencyDays),
      read: state.workspace.readEvidence.includes(e.id),
      subjectKeyRef: subjectKey(e.subject),
    };
  });
}

export function evidenceInboxItems(state: WorldState): readonly EvidenceSummary[] {
  return evidenceSummaries(state, observableEvidence(state));
}

/** The next day an outstanding request is expected to answer. */
export function nextEvidenceArrivalDay(state: WorldState): EpochDay | null {
  let best: EpochDay | null = null;
  for (const r of Object.values(state.observed.evidenceRequests)) {
    if (r.cancelledOn !== null) continue;
    if (r.fulfilledByEvidenceId !== null) continue;
    if (r.expectedOn < state.meta.today) continue;
    if (best === null || r.expectedOn < best) best = r.expectedOn;
  }
  return best;
}

/* ══════════════════════════════ contradictions ══════════════════════════════ */

export type ContradictionSummary = {
  readonly contradictionId: ContradictionId;
  readonly subjectLabel: string;
  readonly questionLabel: string;
  readonly sides: readonly EvidenceSummary[];
  readonly resolvedLabel: string | null;
  readonly detectedOn: EpochDay;
};

export function contradictionSummaries(state: WorldState): readonly ContradictionSummary[] {
  const rows = Object.values(state.observed.contradictions)
    .slice()
    .sort((a, b) => (a.detectedOn - b.detectedOn) || cmpStr(a.id, b.id));
  return rows.map((c) => ({
    contradictionId: c.id,
    subjectLabel: subjectKey(c.subject),
    questionLabel: QUESTION_LABEL[c.question],
    sides: evidenceSummaries(state, evidenceByIds(state, c.evidenceIds)),
    resolvedLabel: c.resolvedOn === null
      ? null
      : `Kept ${c.keptEvidenceId ?? UNKNOWN_TEXT} on ${dateDisplay(c.resolvedOn)}`,
    detectedOn: c.detectedOn,
  }));
}

/* ══════════════════════════════ formatting for view/ ══════════════════════════════ */

export type DayText = {
  readonly iso: string;
  readonly display: string;
  readonly fromToday: number;
  /** "in 8 days" / "42 days ago". Produced here because `view/` has no arithmetic. */
  readonly relative: string;
};

export function dayText(day: EpochDay, today: EpochDay): DayText {
  const delta = day - today;
  return {
    iso: toIso(day),
    display: dateDisplay(day),
    fromToday: delta,
    relative: relativeDays(delta),
  };
}

export function nullableDayText(day: EpochDay | null, today: EpochDay): DayText | null {
  return day === null ? null : dayText(day, today);
}

export function moneyText(c: Cents | null): string {
  return c === null ? UNKNOWN_TEXT : money(c);
}

export function countText(n: number): string {
  return integer(n);
}

export const NO_DAY_TEXT: DayText = {
  iso: '', display: UNKNOWN_TEXT, fromToday: 0, relative: UNKNOWN_TEXT,
};

/** The one-line explanation of the grain, rendered wherever the grid is. */
export const GRAIN_EXPLANATION =
  'Enrollment is a fact about a five-part key — provider, payer, product or network, tax ID '
  + 'and service location — with a date range attached. A claim joins on ITS OWN five values, '
  + 'not on your current tax ID or your main office.';
