/**
 * A4 — the headline arithmetic, asserted against independently hand-calculated values.
 *
 * These tests never snapshot the engine against itself. Every expectation is a number worked
 * out by hand in `fixtures/expected/handcalc.ts` or `fixtures/independence/cases.ts`, and the
 * arithmetic in those comments is the tiebreaker if the engine disagrees.
 */
import { describe, expect, it } from 'vitest';

import {
  BREAK_EVEN_NO_FEE, BREAK_EVEN_WITH_FEE, MEDICARE_90837_LMFT_CENTS,
} from '../../fixtures/expected/handcalc';
import {
  CAPACITY_PER_MONTH, CROSSOVER_CASES, RAMP_CASES, WEEK_CONVERSION_CASES,
} from '../../fixtures/independence/cases';
import {
  BREAKEVEN_ROUNDING, breakEven, crossoverOf, fullTimeCapacityPerMonth,
  lagMonthsOf, medicareDerivedOwnRate90837, monthlyNet, ramp, rankScenarios,
  resolveOwnRate90837, sensitivitySentence, sessionsPerWeekDisplay, sessionsPerWeekTenths,
  WEEKS_PER_MONTH_DISPLAY,
} from '../../engine/independence';
import { ceilDiv } from '../../engine/money';
import { initial, world } from '../../engine/step';
import { DEFAULT_SCENARIO_ID, scenario } from '../../fixtures/worlds/index';
import { money } from '../../engine/format';
import { ownContractRate90837 } from '../../engine/revenue';
import { feeScheduleView } from '../../view/revenue';
import { breakEvenView, ownRateAgreesWithLedger } from '../../view/independence';

const CAPACITY = fullTimeCapacityPerMonth();

function baseWorld() {
  const s = scenario(DEFAULT_SCENARIO_ID);
  return s === null ? initial(1, DEFAULT_SCENARIO_ID) : world(s.seed, s.events, s.scenarioId);
}

describe('break-even — the two hand-calculated headline cases', () => {
  it('rounds up to 39 sessions a month with no platform fee (handcalc 12)', () => {
    const c = breakEven({
      ownRateCents: BREAK_EVEN_NO_FEE.ownRateCents,
      platformRateCents: BREAK_EVEN_NO_FEE.platformRateCents,
      ownFixedCostCents: BREAK_EVEN_NO_FEE.ownFixedCostCents,
      platformMonthlyFeeCents: BREAK_EVEN_NO_FEE.platformMonthlyFeeCents,
      capacityPerMonth: CAPACITY,
    });
    expect(c.k).toBe('crossover');
    if (c.k !== 'crossover') return;
    expect(c.sessionsPerMonth).toBe(BREAK_EVEN_NO_FEE.sessionsPerMonth);
    expect(c.sessionsPerMonth).toBe(39);
  });

  it('rounds up to 9 sessions a month with a 75.00 monthly fee (handcalc 13)', () => {
    const c = breakEven({
      ownRateCents: BREAK_EVEN_WITH_FEE.ownRateCents,
      platformRateCents: BREAK_EVEN_WITH_FEE.platformRateCents,
      ownFixedCostCents: BREAK_EVEN_WITH_FEE.ownFixedCostCents,
      platformMonthlyFeeCents: BREAK_EVEN_WITH_FEE.platformMonthlyFeeCents,
      capacityPerMonth: CAPACITY,
    });
    expect(c.k).toBe('crossover');
    if (c.k !== 'crossover') return;
    expect(c.sessionsPerMonth).toBe(BREAK_EVEN_WITH_FEE.sessionsPerMonth);
    expect(c.sessionsPerMonth).toBe(9);
  });

  /**
   * I18. The direction is load-bearing, not cosmetic: one fewer session must NOT clear the
   * fixed cost. `round` would say 8 in the second case, and 8 sessions loses money.
   */
  it('I18 · rounds up, and one fewer session does not clear the fixed cost', () => {
    expect(BREAKEVEN_ROUNDING).toBe('ceil');
    for (const k of [BREAK_EVEN_NO_FEE, BREAK_EVEN_WITH_FEE]) {
      const perSession = k.ownRateCents - k.platformRateCents;
      const fixed = k.ownFixedCostCents - k.platformMonthlyFeeCents;
      expect(k.sessionsPerMonth).toBe(ceilDiv(fixed, perSession));
      expect((k.sessionsPerMonth - 1) * perSession).toBeLessThan(fixed);
      expect(k.sessionsPerMonth * perSession).toBeGreaterThanOrEqual(fixed);
    }
  });
});

describe('break-even — every crossover case has an answer, not a number', () => {
  it('agrees with the fixture capacity', () => {
    expect(CAPACITY).toBe(CAPACITY_PER_MONTH);
  });

  for (const c of CROSSOVER_CASES) {
    it(c.name, () => {
      const got = breakEven({
        ownRateCents: c.ownRateCents,
        platformRateCents: c.platformRateCents,
        ownFixedCostCents: c.ownFixedCostCents,
        platformMonthlyFeeCents: c.platformMonthlyFeeCents,
        capacityPerMonth: CAPACITY,
      });
      expect(got.k).toBe(c.expectKind);
      if (got.k === 'crossover') {
        expect(got.sessionsPerMonth).toBe(c.expectSessions);
        expect(got.beyondCapacity).toBe(c.expectBeyondCapacity);
      }
      if (got.k === 'reversed') {
        expect(got.maxSessionsPerMonth).toBe(c.expectSessions);
      }
      if (got.k === 'unknown') {
        expect(got.missingKeys.length).toBeGreaterThan(0);
      }
      // Every case produces a sentence, and no sentence is empty or the string "NaN".
      const sentence = sensitivitySentence(got, 'Headway');
      expect(sentence.length).toBeGreaterThan(20);
      expect(sentence).not.toContain('NaN');
      expect(sentence).not.toContain('Infinity');
      expect(sentence).not.toContain('undefined');
    });
  }

  it('never divides by zero, at any pair of equal rates', () => {
    for (let fixed = -3; fixed <= 3; fixed += 1) {
      const c = crossoverOf(fixed, 0, CAPACITY);
      expect(['identical', 'direct_always', 'platform_always']).toContain(c.k);
    }
  });

  it('a reversed crossover is exact at the boundary', () => {
    // fixedDelta -15000, perSessionDelta -2000: direct wins while s x 2000 < 15000, so 7 wins
    // and 8 does not. 7 x 2000 = 14,000 < 15,000 ; 8 x 2000 = 16,000 > 15,000.
    const c = crossoverOf(-15000, -2000, CAPACITY);
    expect(c.k).toBe('reversed');
    if (c.k !== 'reversed') return;
    expect(c.maxSessionsPerMonth).toBe(7);
    expect(7 * 2000).toBeLessThan(15000);
    expect(8 * 2000).toBeGreaterThan(15000);
  });
});

describe('unit conversion — stated, never implied', () => {
  it('renders 4.33 weeks per month', () => {
    expect(WEEKS_PER_MONTH_DISPLAY).toBe('4.33');
  });

  for (const c of WEEK_CONVERSION_CASES) {
    it(`${String(c.sessionsPerMonth)} a month is ${c.display} a week`, () => {
      expect(sessionsPerWeekTenths(c.sessionsPerMonth)).toBe(c.tenths);
      expect(sessionsPerWeekDisplay(c.sessionsPerMonth)).toBe(c.display);
    });
  }

  it('the headline sentence states the conversion rather than implying it', () => {
    const c = breakEven({
      ownRateCents: 12525, platformRateCents: 12000,
      ownFixedCostCents: 20000, platformMonthlyFeeCents: 0,
      capacityPerMonth: CAPACITY,
    });
    const s = sensitivitySentence(c, 'Headway');
    expect(s).toContain('9.0 sessions a week');
    expect(s).toContain('39 a month');
    expect(s).toContain('4.33 weeks per month');
  });
});

describe('the ramp — direct earns nothing until the effective date', () => {
  it('converts the wait to whole months, rounding up', () => {
    expect(lagMonthsOf(null)).toBe(null);
    expect(lagMonthsOf(0)).toBe(0);
    expect(lagMonthsOf(1)).toBe(1);
    expect(lagMonthsOf(30)).toBe(1);
    expect(lagMonthsOf(31)).toBe(2);
    expect(lagMonthsOf(120)).toBe(4);
  });

  for (const c of RAMP_CASES) {
    it(c.name, () => {
      const r = ramp({
        sessionsPerMonth: 40,
        ownRateCents: 12525,
        platformRateCents: 12000,
        ownFixedCostCents: 20000,
        platformMonthlyFeeCents: 0,
        horizonMonths: c.horizonMonths,
        startLagDays: c.startLagDays,
        discountBpPerMonth: 0,
        capacityPerMonth: CAPACITY,
      });
      expect(r.lagMonths).toBe(c.expectLagMonths);
      expect(r.months.length).toBe(c.horizonMonths);
      expect(r.crossover.k).toBe(c.expectKind);
      if (r.crossover.k === 'crossover') {
        expect(r.crossover.sessionsPerMonth).toBe(c.expectSessions);
      }
    });
  }

  it('an unknown wait leaves every cumulative figure unknown — it never becomes zero', () => {
    const r = ramp({
      sessionsPerMonth: 40, ownRateCents: 12525, platformRateCents: 12000,
      ownFixedCostCents: 20000, platformMonthlyFeeCents: 0,
      horizonMonths: 12, startLagDays: null, discountBpPerMonth: 0,
      capacityPerMonth: CAPACITY,
    });
    expect(r.totalDirectCents).toBe(null);
    for (const m of r.months) expect(m.directCents).toBe(null);
  });

  it('the months before the effective date earn nothing but still cost the fixed amount', () => {
    const r = ramp({
      sessionsPerMonth: 40, ownRateCents: 12525, platformRateCents: 12000,
      ownFixedCostCents: 20000, platformMonthlyFeeCents: 0,
      horizonMonths: 6, startLagDays: 60, discountBpPerMonth: 0,
      capacityPerMonth: CAPACITY,
    });
    const first = r.months[0];
    expect(first?.earning).toBe(false);
    // sessions x rate is not earned, so the month is exactly minus the fixed cost.
    expect(first?.directCents).toBe(-20000);
    const third = r.months[2];
    expect(third?.earning).toBe(true);
    // 40 x 12525 - 20000 = 501,000 - 20,000 = 481,000
    expect(third?.directCents).toBe(481000);
  });

  it('a discount is applied simply, is shown, and does nothing at zero', () => {
    const noDiscount = ramp({
      sessionsPerMonth: 40, ownRateCents: 12525, platformRateCents: 12000,
      ownFixedCostCents: 20000, platformMonthlyFeeCents: 0,
      horizonMonths: 12, startLagDays: 0, discountBpPerMonth: 0,
      capacityPerMonth: CAPACITY,
    });
    expect(noDiscount.totalWeightBpMonths).toBe(120000);
    const discounted = ramp({
      sessionsPerMonth: 40, ownRateCents: 12525, platformRateCents: 12000,
      ownFixedCostCents: 20000, platformMonthlyFeeCents: 0,
      horizonMonths: 12, startLagDays: 0, discountBpPerMonth: 100,
      capacityPerMonth: CAPACITY,
    });
    // weights 10000, 9900, ..., 8900 -> 12 terms, mean 9450 -> 113,400
    expect(discounted.totalWeightBpMonths).toBe(113400);
  });
});

describe('monthly net', () => {
  it('is null in, null out — an unknown input never becomes a zero', () => {
    expect(monthlyNet(null, 12525, 20000)).toBe(null);
    expect(monthlyNet(10, null, 20000)).toBe(null);
    expect(monthlyNet(10, 12525, null)).toBe(null);
    // 10 x 12525 - 20000 = 125,250 - 20,000 = 105,250
    expect(monthlyNet(10, 12525, 20000)).toBe(105250);
  });
});

describe('I22 · the break-even own rate and the ledger read the same number', () => {
  /**
   * The default is Medicare-derived: 90837 at 167.00, LMFT differential 7500 bp.
   *   16700 x 7500 = 125,250,000 ; / 10,000 = 12,525.0 exactly
   * That is handcalc case 1, and it is what the revenue ledger must call the contracted
   * allowed for the same (payer, product, CPT). Two agents computing it two ways is the exact
   * failure this invariant exists to prevent.
   */
  it('derives the LMFT default from the fee schedule exactly once', () => {
    expect(medicareDerivedOwnRate90837('LMFT')).toBe(MEDICARE_90837_LMFT_CENTS);
    expect(medicareDerivedOwnRate90837('LMFT')).toBe(12525);
    // A psychologist is paid at 100%, so the schedule passes through unchanged.
    expect(medicareDerivedOwnRate90837('PsyD')).toBe(16700);
  });

  it('the analyzer and the drawer show the same own rate', () => {
    const w = baseWorld();
    const resolved = resolveOwnRate90837(w);
    expect(resolved.value).not.toBe(null);
    expect(breakEvenView(w).ownRateLabel).toBe(money(resolved.value ?? 0));
  });

  it('agrees with the revenue ledger wherever the ledger has published a 90837 row', () => {
    const w = baseWorld();
    const rows = feeScheduleView(w).rows;
    const row = rows.find((r) => r.cptLabel === '90837');
    if (row === undefined) {
      // A3's fee schedule has not landed yet. Record what the check WILL compare, so this
      // never becomes a silently vacuous assertion: the moment a 90837 row exists, the
      // agreement below is enforced.
      expect(ownRateAgreesWithLedger(w)).toBe(null);
      expect(rows.some((r) => r.cptLabel === '90837')).toBe(false);
      return;
    }
    expect(ownRateAgreesWithLedger(w)).toBe(true);
    expect(row.allowedLabel).toBe(money(resolveOwnRate90837(w).value ?? 0));
  });

  it('a user override moves BOTH surfaces, because there is only one key', () => {
    const w = baseWorld();
    const overridden = {
      ...w,
      independence: {
        ...w.independence,
        inputs: { ...w.independence.inputs, 'own.rate.90837': { t: 'cents', cents: 14000 } as const },
      },
    };
    expect(resolveOwnRate90837(overridden).value).toBe(14000);
    expect(resolveOwnRate90837(overridden).isUserSet).toBe(true);
    expect(breakEvenView(overridden).ownRateLabel).toBe('$140.00');
    // ...and the ledger, which reads the same key through `ownContractRate90837`.
    expect(ownContractRate90837(overridden).cents).toBe(14000);
  });

  it('reads the two stores in ONE order: the analyzer input beats the shared assumption', () => {
    // INTEGRATION. `SetIndependenceInput` writes `independence.inputs`; `SetAssumption` writes
    // `assumptions`. A4 read inputs first and A3 read assumptions first, so a world carrying
    // both showed two different own-contract rates on two adjacent screens. One order now.
    const w = baseWorld();
    const both = {
      ...w,
      assumptions: { ...w.assumptions, 'own.rate.90837': { t: 'cents', cents: 9900 } as const },
      independence: {
        ...w.independence,
        inputs: { ...w.independence.inputs, 'own.rate.90837': { t: 'cents', cents: 14000 } as const },
      },
    };
    expect(resolveOwnRate90837(both).value).toBe(14000);
    expect(ownContractRate90837(both).cents).toBe(14000);
  });
});

describe('scenario ranking — a secondary surface, and never an optimizer', () => {
  it('ranks every payer with a total order broken on id', () => {
    const w = baseWorld();
    const ranked = rankScenarios(w);
    expect(ranked.length).toBe(7);
    for (let i = 1; i < ranked.length; i += 1) {
      const prev = ranked[i - 1];
      const cur = ranked[i];
      if (prev === undefined || cur === undefined) continue;
      expect(prev.scoreBp).toBeGreaterThanOrEqual(cur.scoreBp);
      if (prev.scoreBp === cur.scoreBp) {
        expect(prev.scenarioKey < cur.scenarioKey).toBe(true);
      }
      expect(cur.rank).toBe(i + 1);
    }
  });

  it('is deterministic across repeated evaluation', () => {
    const w = baseWorld();
    expect(rankScenarios(w).map((r) => r.scenarioKey))
      .toEqual(rankScenarios(w).map((r) => r.scenarioKey));
  });

  it('shows the unknowable dimension and refuses to score it', () => {
    const w = baseWorld();
    const first = rankScenarios(w)[0];
    expect(first).toBeDefined();
    const netIncome = first?.dimensions.find((d) => d.dimension === 'net_income');
    expect(netIncome).toBeDefined();
    expect(netIncome?.scored).toBe(false);
    expect(netIncome?.normalizedBp).toBe(null);
  });
});
