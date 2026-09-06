/**
 * INDEPENDENTLY HAND-CALCULATED EXPECTED VALUES.
 *
 * A golden snapshot captured from stubs certifies placeholders. These do not: every number
 * below was worked out by hand, with the arithmetic written out in the comment above it, and
 * is asserted against the engine. These are the SEAM PINS — two prior builds went green with
 * every agent's own tests passing and still produced wrong numbers, because seam bugs are
 * value-level, not type-level.
 *
 * DO NOT "fix" a number here to make a test pass. If the engine disagrees, one of the two is
 * wrong and the arithmetic in the comment is the tiebreaker.
 */

/* ══════════════════════════ 1-3. Contracted rate = % of fee schedule ══════════════════════════
 * `rate(base, rateBp) = divRound(base * rateBp, 10_000)`, half away from zero.
 * Medicare LCSW/LMFT/LPC/LMHC = 7500 bp (75%). PsyD/PhD = 10000 bp (100%).
 */

/**
 * Medicare 90837 for an LMFT.
 *   16700 * 7500 = 125,250,000
 *   125,250,000 / 10,000 = 12,525.0 exactly — no rounding needed
 */
export const MEDICARE_90837_LMFT_CENTS = 12525;

/**
 * Medicare 90834 for an LMFT. THE HALF-AWAY-FROM-ZERO CASE.
 *   11390 * 7500 = 85,425,000
 *   85,425,000 / 10,000 = 8,542.5  <- exactly .5
 *   half AWAY FROM ZERO  => 8543
 * (`Math.round(8542.5)` also gives 8543, but `Math.round(-8542.5)` gives -8542, which is why
 *  `divRound` exists. This constant pins the positive leg; write-offs pin the negative one.)
 */
export const MEDICARE_90834_LMFT_CENTS = 8543;

/**
 * Medicare 90834 for a PsyD — 100%, so the fee schedule passes through unchanged.
 *   11390 * 10000 = 113,900,000
 *   113,900,000 / 10,000 = 11,390 exactly
 */
export const MEDICARE_90834_PSYD_CENTS = 11390;

/* ══════════════════════════ 4-6. Patient responsibility ══════════════════════════
 * FIXED ORDER, plan payment is the RESIDUAL:
 *   deductibleApplied = min(allowed, remainingDeductible)
 *   copayApplied      = min(allowed - deductibleApplied, copay)
 *   coinsBase         = allowed - deductibleApplied - copayApplied
 *   coinsuranceCents  = rate(coinsBase, coinsuranceBp)      <- the ONLY rounding
 *   patientRespCents  = deductibleApplied + copayApplied + coinsuranceCents
 *   planPaidCents     = allowed - patientRespCents          <- RESIDUAL
 */

/**
 * Coinsurance 20% on an allowed of 12525, deductible already met, no copay.
 *   deductibleApplied = min(12525, 0) = 0
 *   copayApplied      = min(12525, 0) = 0
 *   coinsBase         = 12525
 *   coinsurance       = 12525 * 2000 = 25,050,000 ; / 10,000 = 2,505 exactly
 */
export const COINSURANCE_20PCT_ON_12525_CENTS = 2505;

/**
 * Plan paid for the same line, as the RESIDUAL — NOT `rate(12525, 8000)` computed
 * independently, which is the penny leak this constant exists to catch.
 *   12525 - 2505 = 10,020
 * (`rate(12525, 8000)` = 100,200,000 / 10,000 = 10,020 here too; they agree on this line.
 *  They do not always agree, and the residual is the one that is always right.)
 */
export const PLAN_PAID_RESIDUAL_ON_12525_CENTS = 10020;

/**
 * Allowed 12525, remaining deductible 5000, coinsurance 20%, no copay.
 *   deductibleApplied = min(12525, 5000)        = 5,000
 *   copayApplied      = min(12525 - 5000, 0)    = 0
 *   coinsBase         = 12525 - 5000 - 0        = 7,525
 *   coinsurance       = 7525 * 2000 = 15,050,000 ; / 10,000 = 1,505 exactly
 *   patientResp       = 5000 + 0 + 1505         = 6,505
 *   planPaid          = 12525 - 6505            = 6,020   (residual)
 *   check: 6,020 + 6,505 = 12,525 = allowed  ✓
 */
export const DEDUCTIBLE_CASE = {
  allowedCents: 12525,
  remainingDeductibleCents: 5000,
  coinsuranceBp: 2000,
  copayCents: 0,
  deductibleAppliedCents: 5000,
  copayAppliedCents: 0,
  coinsBaseCents: 7525,
  coinsuranceCents: 1505,
  patientRespCents: 6505,
  planPaidCents: 6020,
} as const;

/* ══════════════════════════ 7-8, 14-15, 17. Integer date arithmetic ══════════════════════════
 * All of these are pure day counts on the proleptic Gregorian calendar. No `Date` object is
 * involved anywhere, so none of them can drift by a timezone.
 */

/**
 * Timely filing: date of service 2026-03-15 plus 90 days.
 *   Mar 15 -> Mar 31 is  16 days  (31 - 15)         running total 16
 *   Mar 31 -> Apr 30 is  30 days                    running total 46
 *   Apr 30 -> May 31 is  31 days                    running total 77
 *   May 31 -> Jun 13 is  13 days                    running total 90  ✓
 */
export const TIMELY_FILING_DOS = '2026-03-15';
export const TIMELY_FILING_DAYS = 90;
export const TIMELY_FILING_DEADLINE_ISO = '2026-06-13';

/**
 * Appeal window: denial 2026-06-20 plus 180 days.
 *   Jun 20 -> Jun 30 is  10 days                    running total  10
 *   Jun 30 -> Jul 31 is  31 days                    running total  41
 *   Jul 31 -> Aug 31 is  31 days                    running total  72
 *   Aug 31 -> Sep 30 is  30 days                    running total 102
 *   Sep 30 -> Oct 31 is  31 days                    running total 133
 *   Oct 31 -> Nov 30 is  30 days                    running total 163
 *   Nov 30 -> Dec 17 is  17 days                    running total 180  ✓
 */
export const APPEAL_DENIAL_DATE = '2026-06-20';
export const APPEAL_WINDOW_DAYS = 180;
export const APPEAL_DEADLINE_ISO = '2026-12-17';

/**
 * Recredentialing: approval 2026-05-01 plus 36 months (NCQA).
 *   36 months = 3 calendar years, and the day of month (1) exists in every month,
 *   so no clamping is needed:  2026-05-01 + 3 years = 2029-05-01
 */
export const RECREDENTIAL_APPROVAL_ISO = '2026-05-01';
export const RECREDENTIAL_MONTHS = 36;
export const RECREDENTIAL_DUE_ISO = '2029-05-01';

/**
 * CAQH re-attestation: attested 2026-04-10 plus 120 days.
 *   Apr 10 -> Apr 30 is  20 days                    running total  20
 *   Apr 30 -> May 31 is  31 days                    running total  51
 *   May 31 -> Jun 30 is  30 days                    running total  81
 *   Jun 30 -> Jul 31 is  31 days                    running total 112
 *   Jul 31 -> Aug  8 is   8 days                    running total 120  ✓
 */
export const CAQH_ATTESTED_ISO = '2026-04-10';
export const CAQH_ATTESTATION_DAYS = 120;
export const CAQH_ATTESTATION_DUE_ISO = '2026-08-08';

/**
 * Medicare retroactive billing: application filed 2026-04-20, 30-day retro window.
 *   Apr 20 minus 20 days = Mar 31                   running total 20
 *   Mar 31 minus 10 days = Mar 21                   running total 30  ✓
 * Earliest billable date of service is 2026-03-21.
 */
export const MEDICARE_FILED_ISO = '2026-04-20';
export const MEDICARE_RETRO_DAYS = 30;
export const MEDICARE_EARLIEST_BILLABLE_DOS_ISO = '2026-03-21';

/* ══════════════════════════ 9-11. Ratios rendered as strings ══════════════════════════
 * `bp = divRound(num * 10_000, den)`, `den === 0` => unknown. Rendered to ONE decimal.
 * The rendered percent is a STRING and is NEVER fed back into any computation.
 */

/**
 * Days in AR = ending AR / (charges / days). Kept on integers, never `Math.round(a/b)`:
 *   divRound(450000 * 30, 225000) = divRound(13,500,000, 225,000) = 60 exactly
 * Direction is `round` — "how many were there".
 */
export const DAYS_IN_AR_CASE = {
  endingArCents: 450000,
  chargesCents: 225000,
  overDays: 30,
  daysInAr: 60,
} as const;

/**
 * Denial rate 4 of 34.
 *   divRound(4 * 10,000, 34) = divRound(40,000, 34)
 *   34 * 1176 = 39,984 ; remainder 16 ; 16/34 < 0.5  => 1176 bp
 *   1176 bp = 11.76% ; to one decimal: divRound(1176, 10) = 118 tenths => "11.8%"
 */
export const DENIAL_RATE_CASE = {
  denied: 4,
  total: 34,
  bp: 1176,
  display: '11.8%',
} as const;

/**
 * Net collection rate 409500 of 450000.
 *   divRound(409,500 * 10,000, 450,000) = divRound(4,095,000,000, 450,000) = 9,100 exactly
 *   9100 bp = 91.00% ; to one decimal: divRound(9100, 10) = 910 tenths => "91.0%"
 */
export const NET_COLLECTION_CASE = {
  collectedCents: 409500,
  chargesCents: 450000,
  bp: 9100,
  display: '91.0%',
} as const;

/* ══════════════════════════ 12-13. Break-even ══════════════════════════
 * breakEvenSessions = ceil((ownFixedCost - platformMonthlyFee) / (ownRate - platformRate))
 * Direction is `ceil` — "how many do I need". `BREAKEVEN_ROUNDING === 'ceil'`.
 */

/**
 * Own contract $125.25 (12525), platform $120.00 (12000), own fixed cost $200.00/mo (20000),
 * platform fee $0.
 *   numerator   = 20000 - 0      = 20,000
 *   denominator = 12525 - 12000  =    525
 *   20,000 / 525 = 38.0952...    => ceil = 39 sessions per month
 * Converted to a weekly figure at 4.33 weeks per month (52/12 = 4.333, stated not implied):
 *   tenths = divRound(39 * 1000, 433) = divRound(39,000, 433)
 *            433 * 90 = 38,970 ; remainder 30 ; 30/433 < 0.5  => 90 tenths
 *   90 tenths => "9.0" sessions per week
 */
export const BREAK_EVEN_NO_FEE = {
  ownRateCents: 12525,
  platformRateCents: 12000,
  ownFixedCostCents: 20000,
  platformMonthlyFeeCents: 0,
  sessionsPerMonth: 39,
  weeksPerMonthHundredths: 433,
  sessionsPerWeekTenths: 90,
  sessionsPerWeekDisplay: '9.0',
} as const;

/**
 * Own contract $125.25 (12525), platform $110.00 (11000) with a $75.00/mo fee (7500).
 *   numerator   = 20000 - 7500   = 12,500
 *   denominator = 12525 - 11000  =  1,525
 *   12,500 / 1,525 = 8.1967...   => ceil = 9 sessions per month
 * (The ceil matters: 8 sessions loses money, 9 clears it. `round` would have said 8.)
 */
export const BREAK_EVEN_WITH_FEE = {
  ownRateCents: 12525,
  platformRateCents: 11000,
  ownFixedCostCents: 20000,
  platformMonthlyFeeCents: 7500,
  sessionsPerMonth: 9,
} as const;

/* ══════════════════════════ 16. AMA midpoint boundaries ══════════════════════════
 * 90832 covers 16-37 minutes · 90834 covers 38-52 · 90837 covers 53 and up.
 * The pairs 37/38 and 52/53 are the whole point: an off-by-one here silently downcodes or
 * upcodes every long session in the world.
 */
export const CPT_MIDPOINT_BOUNDARIES: readonly {
  readonly minutes: number; readonly cpt: string;
}[] = [
  { minutes: 15, cpt: 'none' },
  { minutes: 16, cpt: '90832' },
  { minutes: 37, cpt: '90832' },
  { minutes: 38, cpt: '90834' },
  { minutes: 52, cpt: '90834' },
  { minutes: 53, cpt: '90837' },
  { minutes: 90, cpt: '90837' },
];

/* ══════════════════════════ 18. Crisis code ladder ══════════════════════════
 * 90839 covers the first 60 minutes and is used for 30-74 minutes of crisis time.
 * 90840 is each additional 30 minutes, and is only added once combined time reaches 75.
 * It never stands alone.
 *    74 min  -> still inside the 30-74 window            -> 90839 x1
 *    75 min  -> crosses the 75-minute threshold          -> 90839 x1 + 90840 x1
 *   105 min  -> 75 opens the first add-on unit, and the
 *               next 30 minutes (75 -> 105) opens a second -> 90839 x1 + 90840 x2
 */
export type CrisisExpectation = {
  readonly minutes: number;
  readonly lines: readonly { readonly cpt: string; readonly units: number }[];
};

export const CRISIS_LADDER_CASES: readonly CrisisExpectation[] = [
  { minutes: 29, lines: [] },
  { minutes: 30, lines: [{ cpt: '90839', units: 1 }] },
  { minutes: 74, lines: [{ cpt: '90839', units: 1 }] },
  { minutes: 75, lines: [{ cpt: '90839', units: 1 }, { cpt: '90840', units: 1 }] },
  { minutes: 104, lines: [{ cpt: '90839', units: 1 }, { cpt: '90840', units: 1 }] },
  { minutes: 105, lines: [{ cpt: '90839', units: 1 }, { cpt: '90840', units: 2 }] },
];

/* ══════════════════════════ inventory ══════════════════════════ */

/**
 * Acceptance criterion 8 requires at least 15 independently hand-calculated numbers.
 * This list is what the count test reads, so adding a constant above without listing it here
 * does not inflate the count by accident.
 */
export const HANDCALC_KEYS: readonly string[] = [
  'MEDICARE_90837_LMFT_CENTS',
  'MEDICARE_90834_LMFT_CENTS',
  'MEDICARE_90834_PSYD_CENTS',
  'COINSURANCE_20PCT_ON_12525_CENTS',
  'PLAN_PAID_RESIDUAL_ON_12525_CENTS',
  'DEDUCTIBLE_CASE',
  'TIMELY_FILING_DEADLINE_ISO',
  'APPEAL_DEADLINE_ISO',
  'DAYS_IN_AR_CASE',
  'DENIAL_RATE_CASE',
  'NET_COLLECTION_CASE',
  'BREAK_EVEN_NO_FEE',
  'BREAK_EVEN_WITH_FEE',
  'RECREDENTIAL_DUE_ISO',
  'CAQH_ATTESTATION_DUE_ISO',
  'CPT_MIDPOINT_BOUNDARIES',
  'MEDICARE_EARLIEST_BILLABLE_DOS_ISO',
  'CRISIS_LADDER_CASES',
];

export const HANDCALC_COUNT = HANDCALC_KEYS.length;
