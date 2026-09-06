/**
 * THE SCORING RULES, FROZEN IN CODE.
 *
 * Every rule here is printed on `/eval` in the words below, because a metric whose definition
 * lives only in a paragraph is a metric nobody can check.
 *
 *  1. ABSTAIN is `top1 = ABSTAIN`. It is EXCLUDED from the harm-rate numerator, INCLUDED in
 *     every denominator, and reported separately as an abstention rate. It carries no
 *     confidence, so it can never be "confidently wrong".
 *  2. Predicting `OTHER_UNMODELED` is impossible by construction — the reasoner has no such
 *     output token — so it is not scored as a prediction. It is scored as an unwinnable truth.
 *  3. The ENTITY TUPLE is graded as well as the label. Full credit needs the right mechanism
 *     AND the right (payer, product, TIN, location) with a date range that contains the date
 *     of service. Right family, wrong entity is PARTIAL credit and is reported separately. A
 *     label-only evaluation is trivially gameable.
 *  4. A conjunctive world (two independent true causes) needs BOTH causes in the top 3 for
 *     full credit.
 *  5. Every number is reported with its denominator. Never a bare percentage.
 */
import type { ClaimTriage, RankedHypothesis } from '../engine/enrollment';
import type { HypothesisFamily } from '../data/rulebook/enrollment';
import type { RootCause } from '../sim/internal/causal/causes';
import type { EvalWorld } from './corpus';

/** confidence >= 0.7, in the integer basis points the engine actually emits. */
export const CONFIDENT_BP = 7_000;

/**
 * Which hypothesis families count as naming a given hidden cause.
 *
 * The lists are DELIBERATELY generous where the simulator's cause and the reasoner's
 * vocabulary genuinely overlap (a carve-out misroute and a product/network mismatch are the
 * same defect described from two sides; the simulator's `enrollment.location_tin` covers both
 * halves of an identity pair). Being generous here moves the score UP, so the honest thing is
 * to say so on the page rather than to quietly tighten it after seeing the result.
 *
 * Two causes map to NOTHING, and no engine answer can ever be correct on them:
 *   - `OTHER_UNMODELED` — outside the vocabulary by design (~5% of worlds).
 *   - `application.panel_closed` — the reasoner has no panel-closure family either. We found
 *     this while writing the mapping, we did not design it, and we report it rather than
 *     inventing a near-miss family to absorb it.
 */
export const CAUSE_TO_FAMILIES: Readonly<Record<RootCause, readonly HypothesisFamily[]>> = {
  'enrollment.effective_date': ['effective_date_gap'],
  'payer.roster_load_lag': ['roster_load_lag'],
  'claim.npi_mapping': ['npi_taxonomy_mapping'],
  'enrollment.product_network_mismatch': ['product_network_mismatch', 'carve_out_misroute'],
  'enrollment.location_tin': ['tin_mismatch', 'location_mismatch'],
  'enrollment.delegation_path': ['non_delegated_group_linkage'],
  'enrollment.recred_attestation_lapse': ['recredentialing_lapse', 'enrollment_terminated'],
  member_side: ['stale_member_card', 'member_coverage_terminated', 'coordination_of_benefits'],
  'application.panel_closed': [],
  OTHER_UNMODELED: [],
};

export const CAUSE_LABEL: Readonly<Record<RootCause, string>> = {
  'enrollment.effective_date': 'Effective date starts after the date of service',
  'payer.roster_load_lag': 'Approved in time, roster had not loaded',
  'claim.npi_mapping': 'NPI or taxonomy does not map at the payer',
  'enrollment.product_network_mismatch': 'Enrolled on a different product or network',
  'enrollment.location_tin': 'Enrolled under a different tax ID or location',
  'enrollment.delegation_path': 'Group roster without individual credentialing',
  'enrollment.recred_attestation_lapse': 'Recredentialing attestation lapsed',
  member_side: 'Nothing wrong with the enrollment — member side',
  'application.panel_closed': 'Panel closed mid-application',
  OTHER_UNMODELED: 'Outside the reasoner vocabulary',
};

export function isUnnameable(cause: RootCause): boolean {
  return CAUSE_TO_FAMILIES[cause].length === 0;
}

function names(cause: RootCause, family: HypothesisFamily): boolean {
  return CAUSE_TO_FAMILIES[cause].includes(family);
}

/* ══════════════════════════════ one graded item ══════════════════════════════ */

export type Verdict =
  | 'correct'
  | 'correct_label_only'
  | 'wrong'
  | 'abstain'
  | 'no_denial';

export type GradedItem = {
  readonly seed: number;
  readonly claimId: string;
  readonly collisionFamilyId: string;
  readonly carcs: readonly string[];
  readonly truth: RootCause;
  readonly secondary: RootCause | null;
  readonly unwinnable: boolean;
  readonly abstained: boolean;
  readonly noDenial: boolean;
  readonly top1Family: HypothesisFamily | null;
  readonly top1Title: string;
  readonly confidenceBp: number | null;
  readonly confident: boolean;
  readonly labelCorrect: boolean;
  readonly entityCorrect: boolean;
  readonly conjunctiveSatisfied: boolean;
  readonly correct: boolean;
  readonly harmful: boolean;
  readonly verdict: Verdict;
  readonly abstainReason: string;
  readonly top3: readonly HypothesisFamily[];
  readonly triage: ClaimTriage | null;
};

/**
 * The tuple test. The hypothesis must implicate the payer/product/TIN/location the claim was
 * billed under, and a date range that contains the date of service. A `null` on the
 * hypothesis side is treated as "not implicated" and passes — a payer-scope mechanism does not
 * claim a tax id, and pretending it does would be scoring noise.
 */
export function entityMatches(h: RankedHypothesis, world: EvalWorld, dosDay: number): boolean {
  const k = world.billedKey;
  const e = h.implicates;
  if (e.payerId !== k.payerId) return false;
  if (e.productId !== null && e.productId !== k.productId) return false;
  if (e.tin !== null && e.tin !== k.tin) return false;
  if (e.locationId !== null && e.locationId !== k.locationId) return false;
  if (e.fromDay !== null && e.fromDay > dosDay) return false;
  if (e.toInclusiveDay !== null && e.toInclusiveDay < dosDay) return false;
  return true;
}

function topThree(hypotheses: readonly RankedHypothesis[]): readonly HypothesisFamily[] {
  return hypotheses.filter((h) => !h.dismissed).slice(0, 3).map((h) => h.family);
}

export function gradeTriage(world: EvalWorld, t: ClaimTriage): GradedItem {
  const truth = world.rootCause;
  const secondary = world.secondaryCause;
  const unwinnable = isUnnameable(truth) && (secondary === null || isUnnameable(secondary));
  const top3 = topThree(t.hypotheses);

  if (t.outcome.t === 'abstain') {
    return {
      seed: world.seed,
      claimId: t.claimId,
      collisionFamilyId: world.collisionFamilyId,
      carcs: t.carcs,
      truth,
      secondary,
      unwinnable,
      abstained: true,
      noDenial: false,
      top1Family: null,
      top1Title: 'Insufficient evidence — abstained',
      confidenceBp: null,
      confident: false,
      labelCorrect: false,
      entityCorrect: false,
      conjunctiveSatisfied: false,
      correct: false,
      harmful: false,
      verdict: 'abstain',
      abstainReason: t.outcome.reason,
      top3,
      triage: t,
    };
  }

  const top = t.outcome.top;
  const labelCorrect = names(truth, top.family)
    || (secondary !== null && names(secondary, top.family));
  const entityCorrect = entityMatches(top, world, t.dosDay);
  const conjunctiveSatisfied = secondary === null
    || (top3.some((f) => names(truth, f)) && top3.some((f) => names(secondary, f)));
  const correct = labelCorrect && entityCorrect && conjunctiveSatisfied;
  const confident = top.confidenceBp >= CONFIDENT_BP;
  const wrong = !labelCorrect;

  return {
    seed: world.seed,
    claimId: t.claimId,
    collisionFamilyId: world.collisionFamilyId,
    carcs: t.carcs,
    truth,
    secondary,
    unwinnable,
    abstained: false,
    noDenial: false,
    top1Family: top.family,
    top1Title: top.title,
    confidenceBp: top.confidenceBp,
    confident,
    labelCorrect,
    entityCorrect,
    conjunctiveSatisfied,
    correct,
    harmful: wrong && confident,
    verdict: correct ? 'correct' : labelCorrect ? 'correct_label_only' : 'wrong',
    abstainReason: '',
    top3,
    triage: t,
  };
}

/**
 * A world whose observation stream contains no denial at all (the silent-stall family: an
 * application that stops moving and says nothing). There is no denial to attribute, so the
 * item is recorded as an abstention. It is counted in EVERY denominator — dropping it would
 * quietly remove unwinnable truths from the honesty metric, which is the one thing this page
 * exists not to do.
 */
export function gradeNoDenial(world: EvalWorld): GradedItem {
  const truth = world.rootCause;
  const secondary = world.secondaryCause;
  return {
    seed: world.seed,
    claimId: '',
    collisionFamilyId: world.collisionFamilyId,
    carcs: [],
    truth,
    secondary,
    unwinnable: isUnnameable(truth) && (secondary === null || isUnnameable(secondary)),
    abstained: true,
    noDenial: true,
    top1Family: null,
    top1Title: 'No denial observed — nothing to attribute',
    confidenceBp: null,
    confident: false,
    labelCorrect: false,
    entityCorrect: false,
    conjunctiveSatisfied: false,
    correct: false,
    harmful: false,
    verdict: 'no_denial',
    abstainReason:
      'The world produced no denial in 200 days. An application stopped moving and nothing '
      + 'said why. There is no denial to attribute a cause to.',
    top3: [],
    triage: null,
  };
}
