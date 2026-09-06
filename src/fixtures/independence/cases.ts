/**
 * Hand-worked crossover cases for the Independence Analyzer.
 *
 * Every expectation below was worked out by hand, with the arithmetic written out above it.
 * These are SEAM PINS, not snapshots: a golden captured from the engine would certify whatever
 * the engine happens to do, which is exactly the failure mode this build is designed against.
 *
 * The two headline cases duplicate `fixtures/expected/handcalc.ts` cases 12 and 13 on purpose:
 * the test asserts the engine against BOTH, so a change to either file is caught.
 */

export type CrossoverCase = {
  readonly name: string;
  readonly ownRateCents: number | null;
  readonly platformRateCents: number | null;
  readonly ownFixedCostCents: number | null;
  readonly platformMonthlyFeeCents: number | null;
  /** The discriminant the engine must return. */
  readonly expectKind:
    | 'crossover' | 'direct_always' | 'platform_always' | 'identical' | 'reversed' | 'unknown';
  /** For `crossover`, sessions per month. For `reversed`, the last month direct still wins. */
  readonly expectSessions: number | null;
  readonly expectBeyondCapacity: boolean;
  readonly why: string;
};

/** A full clinical week is 25 sessions; at 4.33 weeks that is ceil(2500/100) = 109 a month. */
export const CAPACITY_PER_MONTH = 109;

export const CROSSOVER_CASES: readonly CrossoverCase[] = [
  {
    // numerator   20000 - 0     = 20,000
    // denominator 12525 - 12000 =    525
    // 20000 / 525 = 38.0952...  => ceil = 39
    // and 38 x 525 = 19,950 < 20,000, so 38 sessions does NOT clear the fixed cost.
    name: 'handcalc 12 — own 125.25, platform 120.00, fixed 200.00, no fee',
    ownRateCents: 12525, platformRateCents: 12000,
    ownFixedCostCents: 20000, platformMonthlyFeeCents: 0,
    expectKind: 'crossover', expectSessions: 39, expectBeyondCapacity: false,
    why: 'The headline case. 39 a month is 9.0 a week at 4.33 weeks a month.',
  },
  {
    // numerator   20000 - 7500  = 12,500
    // denominator 12525 - 11000 =  1,525
    // 12500 / 1525 = 8.1967...  => ceil = 9
    // 8 x 1525 = 12,200 < 12,500 — `round` would have said 8, and 8 loses money.
    name: 'handcalc 13 — own 125.25, platform 110.00 with a 75.00 monthly fee',
    ownRateCents: 12525, platformRateCents: 11000,
    ownFixedCostCents: 20000, platformMonthlyFeeCents: 7500,
    expectKind: 'crossover', expectSessions: 9, expectBeyondCapacity: false,
    why: 'The ceil is load-bearing: 8 sessions still loses money.',
  },
  {
    // perSessionDelta = 12525 - 8000 = 4,525 > 0
    // fixedDelta      = 20000 - 20000 = 0  -> direct is ahead at every positive volume
    name: 'direct always wins — same fixed cost, higher own rate',
    ownRateCents: 12525, platformRateCents: 8000,
    ownFixedCostCents: 20000, platformMonthlyFeeCents: 20000,
    expectKind: 'direct_always', expectSessions: null, expectBeyondCapacity: false,
    why: 'No fixed-cost penalty and a better rate. There is no crossover to find.',
  },
  {
    // perSessionDelta = 8000 - 12000 = -4,000 < 0
    // fixedDelta      = 20000 - 0    = 20,000 >= 0 -> platform is ahead everywhere
    name: 'platform always wins — worse rate and a worse fixed cost',
    ownRateCents: 8000, platformRateCents: 12000,
    ownFixedCostCents: 20000, platformMonthlyFeeCents: 0,
    expectKind: 'platform_always', expectSessions: null, expectBeyondCapacity: false,
    why: 'Nothing to divide. Saying "break-even is 0" here would be a lie in both directions.',
  },
  {
    // perSessionDelta = 0 and fixedDelta = 0 -> the same line
    name: 'identical — same rate, same fixed cost',
    ownRateCents: 12000, platformRateCents: 12000,
    ownFixedCostCents: 5000, platformMonthlyFeeCents: 5000,
    expectKind: 'identical', expectSessions: null, expectBeyondCapacity: false,
    why: 'Zero denominator AND zero numerator. No division is attempted.',
  },
  {
    // perSessionDelta = 0, fixedDelta = 20000 > 0 -> the zero-denominator case
    name: 'zero denominator — identical rates, higher own fixed cost',
    ownRateCents: 12000, platformRateCents: 12000,
    ownFixedCostCents: 20000, platformMonthlyFeeCents: 0,
    expectKind: 'platform_always', expectSessions: null, expectBeyondCapacity: false,
    why: 'Volume cannot close a gap that volume does not affect. Never divide by zero here.',
  },
  {
    // perSessionDelta = 10000 - 12000 = -2,000 < 0
    // fixedDelta      = 0 - 15000     = -15,000 < 0
    // direct wins while s x 2000 < 15000  ->  s < 7.5  ->  largest s is 7
    // ceilDiv(15000, 2000) - 1 = 8 - 1 = 7
    name: 'reversed — lower fixed cost but a lower rate',
    ownRateCents: 10000, platformRateCents: 12000,
    ownFixedCostCents: 0, platformMonthlyFeeCents: 15000,
    expectKind: 'reversed', expectSessions: 7, expectBeyondCapacity: false,
    why: 'The inequality flips. Direct wins BELOW the crossover and the platform above it.',
  },
  {
    // perSessionDelta = 12100 - 12000 = 100
    // fixedDelta      = 90000 - 0     = 90,000
    // 90000 / 100 = 900 sessions a month, far past any caseload anyone could work.
    name: 'crossover beyond a realistic caseload',
    ownRateCents: 12100, platformRateCents: 12000,
    ownFixedCostCents: 90000, platformMonthlyFeeCents: 0,
    expectKind: 'crossover', expectSessions: 900, expectBeyondCapacity: true,
    why: 'The number is real and it is useless. The sentence has to say so.',
  },
  {
    name: 'unknown own rate — stays unknown, never becomes zero',
    ownRateCents: null, platformRateCents: 12000,
    ownFixedCostCents: 20000, platformMonthlyFeeCents: 0,
    expectKind: 'unknown', expectSessions: null, expectBeyondCapacity: false,
    why: 'A missing rate is not a rate of zero, and a rate of zero would invert the answer.',
  },
  {
    name: 'unknown platform fee — stays unknown',
    ownRateCents: 12525, platformRateCents: 12000,
    ownFixedCostCents: 20000, platformMonthlyFeeCents: null,
    expectKind: 'unknown', expectSessions: null, expectBeyondCapacity: false,
    why: 'The fee moves the numerator, so an unknown fee is an unknown break-even.',
  },
];

/**
 * Ramp cases. Over a finite horizon the monthly answer can invert, because direct earns
 * nothing until the effective date while its fixed cost runs from month one.
 */
export type RampCase = {
  readonly name: string;
  readonly horizonMonths: number;
  readonly startLagDays: number | null;
  readonly expectLagMonths: number | null;
  readonly expectKind: 'crossover' | 'platform_always' | 'unknown';
  readonly expectSessions: number | null;
  readonly why: string;
};

export const RAMP_CASES: readonly RampCase[] = [
  {
    // 120 days / 30 = 4 months of wait exactly.
    // horizon 24, so earning months = 20, all months = 24, no discount (weight 10000 each).
    //   perSessionDelta = 12525 x 20 - 12000 x 24 = 250,500 - 288,000 = -37,500  (< 0)
    //   fixedDelta      = (20000 - 0) x 24        = 480,000            (>= 0)
    // -> the platform wins at every volume ONCE THE WAIT IS COUNTED, even though the
    //    steady-state monthly answer says 39 sessions.
    name: 'the ramp inverts the monthly answer over two years',
    horizonMonths: 24, startLagDays: 120, expectLagMonths: 4,
    expectKind: 'platform_always', expectSessions: null,
    why: 'Four months of no revenue against a 5.25-per-session edge does not come back inside '
      + 'two years. This is the case that makes the ramp worth building.',
  },
  {
    // 120 days -> 4 months of wait, horizon 120 months.
    //   perSessionDelta = 12525 x 116 - 12000 x 120 = 1,452,900 - 1,440,000 = 12,900
    //   fixedDelta      = 20000 x 120 = 2,400,000
    //   2,400,000 / 12,900 = 186.04... -> ceil = 187 sessions a month
    name: 'a ten-year horizon restores a crossover, and it is a large one',
    horizonMonths: 120, startLagDays: 120, expectLagMonths: 4,
    expectKind: 'crossover', expectSessions: 187,
    why: 'The wait is amortised, but the fixed cost is not: the crossover is far past a '
      + 'full caseload, and the sentence says so.',
  },
  {
    // No wait at all: earning months = all months, so the ramp reduces to the monthly answer.
    //   perSessionDelta = (12525 - 12000) x 24 x 10000-weight -> same sign and same ratio
    //   fixedDelta      = 20000 x 24
    //   480,000 / (12525 x 24 - 12000 x 24) = 480,000 / 12,600 = 38.09... -> 39
    name: 'no wait — the ramp collapses onto the monthly break-even',
    horizonMonths: 24, startLagDays: 0, expectLagMonths: 0,
    expectKind: 'crossover', expectSessions: 39,
    why: 'A zero lag must reproduce handcalc case 12 exactly, or the two surfaces disagree.',
  },
  {
    name: 'unknown wait — the ramp refuses to answer',
    horizonMonths: 24, startLagDays: null, expectLagMonths: null,
    expectKind: 'unknown', expectSessions: null,
    why: 'An unknown wait is not a zero wait, and treating it as zero is the single most '
      + 'flattering error this analyzer could make.',
  },
];

/** Unit conversion. Stated, never implied. */
export const WEEK_CONVERSION_CASES: readonly {
  readonly sessionsPerMonth: number; readonly tenths: number; readonly display: string;
}[] = [
  // divRound(39 x 1000, 433): 433 x 90 = 38,970, remainder 30, 30/433 < 0.5 -> 90 tenths
  { sessionsPerMonth: 39, tenths: 90, display: '9.0' },
  // divRound(9 x 1000, 433): 433 x 20 = 8,660, remainder 340, 340/433 > 0.5 -> 21 tenths
  { sessionsPerMonth: 9, tenths: 21, display: '2.1' },
  // divRound(0, 433) = 0
  { sessionsPerMonth: 0, tenths: 0, display: '0.0' },
  // divRound(109 x 1000, 433): 433 x 251 = 108,683, remainder 1,317; 1317/433 > 0.5 -> 252
  { sessionsPerMonth: 109, tenths: 252, display: '25.2' },
];
