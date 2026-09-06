/**
 * GENERATOR PARAMETERS for the simulated payers' money. These are DESIGN CHOICES of the
 * simulation, not claims about any real company — which is why they live inside `sim/internal`
 * and not in `data/rulebook/**`, where every entry is a cited fact.
 *
 * The one real number here is Medicare's: a statutory 20% coinsurance and the statutory
 * licence differential, both taken from the rulebook rather than restated.
 */
import type { Bp, Cents } from '../../../core/brand';
import type { Cpt, PayerId } from '../../../core/ids';
import type { LicenseType } from '../../../core/events';
import { bpOf, cents, rate2 } from '../../../engine/money';
import { medicareAllowedCents, medicareDifferentialBp } from '../../../data/rulebook/medicare';

/** Medicare Part B coinsurance after the deductible. Statutory 20%. */
export const MEDICARE_COINSURANCE_BP: Bp = bpOf(2000);

/**
 * A fictional plan's contracted allowed amount, expressed as a percentage of the Medicare
 * non-facility amount for the same code. Commercial rates are genuinely unknowable, so the
 * simulation states its own number rather than pretending to know one.
 */
const FICTIONAL_PLAN_OF_MEDICARE_BP: Readonly<Record<PayerId, number>> = {
  mcr: 10_000,
  nbh: 9200,
  cbh: 8600,
  mrd: 9000,
  smb: 8800,
  evc: 8400,
  okm: 7800,
};

export const FICTIONAL_COINSURANCE_BP: Bp = bpOf(2000);

/**
 * The allowed amount for one line. `rate()` is applied ONCE per line, which is the rounding
 * boundary CONTRACT §4 defines. Composed rates compose in basis points BEFORE any division.
 */
export function allowedCentsFor(
  payerId: PayerId, cpt: Cpt, licenseType: LicenseType,
): number | null {
  const base = medicareAllowedCents(cpt);
  if (base === null) return null;
  const differential = medicareDifferentialBp(licenseType);
  const planBp = FICTIONAL_PLAN_OF_MEDICARE_BP[payerId];
  // ONE rounding, not two: `rate2` composes the two rates in basis points before the single
  // division (`divRound(base * bpA * bpB, 100_000_000)`).
  const allowed: Cents = rate2(cents(base), bpOf(differential), bpOf(planBp));
  return allowed;
}
