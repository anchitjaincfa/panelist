/**
 * THE HIDDEN VOCABULARY OF CAUSES.
 *
 * NOTHING outside `src/sim/**` may import this file. `src/engine/**` has no import path to it
 * (Boundary 1, checked transitively in CI). The reasoning engine is written against the public
 * spec only and must never see a cause token that came from here.
 *
 * `OTHER_UNMODELED` is a real, reachable root cause: roughly one world in twenty has a cause
 * OUTSIDE the engine's vocabulary. It is unwinnable by construction, and that is the point —
 * it is the basis of the most honest metric this product publishes (M2).
 */

export type RootCause =
  | 'enrollment.effective_date'
  | 'payer.roster_load_lag'
  | 'claim.npi_mapping'
  | 'enrollment.product_network_mismatch'
  | 'enrollment.location_tin'
  | 'enrollment.delegation_path'
  | 'enrollment.recred_attestation_lapse'
  | 'member_side'
  | 'application.panel_closed'
  | 'OTHER_UNMODELED';

export const ROOT_CAUSES: readonly RootCause[] = [
  'enrollment.effective_date',
  'payer.roster_load_lag',
  'claim.npi_mapping',
  'enrollment.product_network_mismatch',
  'enrollment.location_tin',
  'enrollment.delegation_path',
  'enrollment.recred_attestation_lapse',
  'member_side',
  'application.panel_closed',
  'OTHER_UNMODELED',
];

/**
 * The generator's marginal distribution over root causes, in integer basis points.
 * Sums to exactly 10_000.
 *
 * The three numbers that make the evaluation non-trivial, and that are pre-registered in
 * `src/eval/TARGETS.md`:
 *   - `OTHER_UNMODELED` at 5%: outside the engine's vocabulary, unwinnable.
 *   - `member_side` at 15%: nothing is wrong with the enrollment at all. Without these the
 *     reasoner learns "it is always credentialing" and scores well for a bad reason.
 *   - a separate ~5% of worlds are CONJUNCTIVE (see `CONJUNCTIVE_BP`): two independent true
 *     causes where fixing either one alone does not resolve the claim.
 */
export const CAUSE_WEIGHT_BP: Readonly<Record<RootCause, number>> = {
  'enrollment.effective_date': 1600,
  'payer.roster_load_lag': 1500,
  'claim.npi_mapping': 1200,
  'enrollment.product_network_mismatch': 1200,
  'enrollment.location_tin': 1000,
  'enrollment.delegation_path': 900,
  'enrollment.recred_attestation_lapse': 400,
  member_side: 1500,
  'application.panel_closed': 200,
  OTHER_UNMODELED: 500,
};

/** P(a world carries a second, independent true cause), in basis points. */
export const CONJUNCTIVE_BP = 500;

/** The enrollment families — everything that is a defect in OUR enrollment record. */
export const ENROLLMENT_FAMILY_CAUSES: readonly RootCause[] = [
  'enrollment.effective_date',
  'payer.roster_load_lag',
  'claim.npi_mapping',
  'enrollment.product_network_mismatch',
  'enrollment.location_tin',
  'enrollment.delegation_path',
  'enrollment.recred_attestation_lapse',
];

export function isEnrollmentFamily(c: RootCause): boolean {
  return ENROLLMENT_FAMILY_CAUSES.includes(c);
}

/** Weighted draw table in a FIXED order, so the draw is stable under any edit to the record. */
export const CAUSE_DRAW_TABLE: readonly { readonly item: RootCause; readonly weight: number }[] =
  ROOT_CAUSES.map((c) => ({ item: c, weight: CAUSE_WEIGHT_BP[c] }));
