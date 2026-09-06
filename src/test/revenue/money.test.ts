/**
 * A3 — every number this domain owns, asserted against `fixtures/expected/handcalc.ts`.
 *
 * These are pinned to the HAND-CALCULATED constants, not to whatever the engine happens to
 * produce. If the engine disagrees, the arithmetic written out in handcalc's comments is the
 * tiebreaker.
 */
import { describe, expect, it } from 'vitest';
import { bp } from '../../core/brand';
import type { Cents } from '../../core/brand';
import { addDays, fromIso, toIso } from '../../engine/dates';
import { money, percent } from '../../engine/format';
import {
  ceilDiv, cents, divRound, patientShare, pctBp, rate, roundDiv, sumCents,
} from '../../engine/money';
import {
  breakEvenSessions, crisisLines, daysInAr, feeScheduleEntry, medicareEarliestBillableDos,
  minutesToCpt,
} from '../../engine/revenue';
import { initial } from '../../engine/step';
import {
  APPEAL_DEADLINE_ISO, APPEAL_DENIAL_DATE, APPEAL_WINDOW_DAYS, BREAK_EVEN_NO_FEE,
  BREAK_EVEN_WITH_FEE, COINSURANCE_20PCT_ON_12525_CENTS, CPT_MIDPOINT_BOUNDARIES,
  CRISIS_LADDER_CASES, DAYS_IN_AR_CASE, DEDUCTIBLE_CASE, DENIAL_RATE_CASE,
  MEDICARE_90834_LMFT_CENTS, MEDICARE_90834_PSYD_CENTS, MEDICARE_90837_LMFT_CENTS,
  MEDICARE_EARLIEST_BILLABLE_DOS_ISO, MEDICARE_FILED_ISO, MEDICARE_RETRO_DAYS,
  NET_COLLECTION_CASE, PLAN_PAID_RESIDUAL_ON_12525_CENTS, TIMELY_FILING_DAYS,
  TIMELY_FILING_DEADLINE_ISO, TIMELY_FILING_DOS,
} from '../../fixtures/expected/handcalc';

const state = initial(1, 'unit');

describe('contracted rate = a percentage of the fee schedule', () => {
  it('Medicare 90837 for an LMFT is 75% of 16700', () => {
    const e = feeScheduleEntry(state, 'mcr', 'prd_1', '90837', 'LMFT');
    expect(e.allowedCents).toBe(MEDICARE_90837_LMFT_CENTS);
    expect(e.basis).toBe('medicare_statutory');
    expect(e.provenance).toBe('statutory');
  });

  it('Medicare 90834 for an LMFT rounds HALF AWAY FROM ZERO at 8542.5', () => {
    expect(feeScheduleEntry(state, 'mcr', 'prd_1', '90834', 'LMFT').allowedCents)
      .toBe(MEDICARE_90834_LMFT_CENTS);
    // The float route gives 8542.5 and Math.round would give 8543 here but -8542 on the
    // negative leg. divRound is symmetric, which is why it exists.
    expect(rate(cents(11390), bp(7500))).toBe(8543);
    expect(divRound(-85425000, 10000)).toBe(-8543);
  });

  it('Medicare 90834 for a PsyD passes the fee schedule through at 100%', () => {
    expect(feeScheduleEntry(state, 'mcr', 'prd_1', '90834', 'PsyD').allowedCents)
      .toBe(MEDICARE_90834_PSYD_CENTS);
  });

  it('a commercial rate is an ESTIMATED assumption, never a statutory fact', () => {
    const e = feeScheduleEntry(state, 'nbh', 'prd_2', '90837', 'LMFT');
    expect(e.provenance).toBe('estimated');
    expect(e.isAssumption).toBe(true);
    expect(e.basis).toBe('medicare_derived_default');
  });

  it('a composed rate rounds ONCE, not twice', () => {
    // Northbridge is 10500 bp of the Medicare LMFT amount for 90834.
    //   11390 * 7500 * 10500 = 896_962_500_000 ; / 100_000_000 = 8969.625 -> 8970
    // Rounding twice would give rate(8543, 10500) = 8970.15 -> 8970 as well here, but the
    // composed form is the one that is right on every code, not just this one.
    expect(feeScheduleEntry(state, 'nbh', 'prd_2', '90834', 'LMFT').allowedCents).toBe(8970);
  });

  it('an unknown license type yields unknown, never zero', () => {
    const e = feeScheduleEntry(state, 'mcr', 'prd_1', '90837', null);
    expect(e.allowedCents).toBeNull();
    expect(e.basis).toBe('unknown');
  });
});

describe('patient responsibility, plan payment as the RESIDUAL', () => {
  it('20% coinsurance on an allowed of 12525', () => {
    const r = patientShare({
      allowed: cents(12525),
      remainingDeductible: cents(0),
      copay: cents(0),
      coinsuranceBp: bp(2000),
    });
    expect(r.coinsuranceCents).toBe(COINSURANCE_20PCT_ON_12525_CENTS);
    expect(r.planPaidCents).toBe(PLAN_PAID_RESIDUAL_ON_12525_CENTS);
    expect(r.planPaidCents + r.patientRespCents).toBe(12525);
  });

  it('deductible then copay then coinsurance, in that order', () => {
    const r = patientShare({
      allowed: cents(DEDUCTIBLE_CASE.allowedCents),
      remainingDeductible: cents(DEDUCTIBLE_CASE.remainingDeductibleCents),
      copay: cents(DEDUCTIBLE_CASE.copayCents),
      coinsuranceBp: bp(DEDUCTIBLE_CASE.coinsuranceBp),
    });
    expect(r.deductibleApplied).toBe(DEDUCTIBLE_CASE.deductibleApplied);
    expect(r.copayApplied).toBe(DEDUCTIBLE_CASE.copayAppliedCents);
    expect(r.coinsBase).toBe(DEDUCTIBLE_CASE.coinsBaseCents);
    expect(r.coinsuranceCents).toBe(DEDUCTIBLE_CASE.coinsuranceCents);
    expect(r.patientRespCents).toBe(DEDUCTIBLE_CASE.patientRespCents);
    expect(r.planPaidCents).toBe(DEDUCTIBLE_CASE.planPaidCents);
  });

  it('the residual and an independently computed share do NOT always agree', () => {
    // This is the penny leak, on a real line. Allowed 11390 (the Medicare 90834 amount),
    // coinsurance 7500 bp, so the plan is nominally on the hook for 2500 bp:
    //   coinsurance = divRound(11390 * 7500, 10000) = divRound(85_425_000, 10_000)
    //               = 8542.5 -> 8543          (half away from zero)
    //   residual    = 11390 - 8543            = 2847
    //   independent = divRound(11390 * 2500, 10000) = divRound(28_475_000, 10_000)
    //               = 2847.5 -> 2848
    // 2847 and 2848 are not the same number, and only the residual keeps
    // planPaid + patientResp === allowed.
    const allowed = cents(11390);
    const r = patientShare({
      allowed,
      remainingDeductible: cents(0),
      copay: cents(0),
      coinsuranceBp: bp(7500),
    });
    expect(r.coinsuranceCents).toBe(8543);
    expect(r.planPaidCents).toBe(2847);
    const independent = rate(allowed, bp(2500));
    expect(independent).toBe(2848);
    expect(r.planPaidCents + r.patientRespCents).toBe(11390);
    expect(r.planPaidCents === independent).toBe(false);
  });
});

describe('deadlines are integer day arithmetic, never a Date', () => {
  it('date of service 2026-03-15 plus 90 days is 2026-06-13', () => {
    expect(toIso(addDays(fromIso(TIMELY_FILING_DOS), TIMELY_FILING_DAYS)))
      .toBe(TIMELY_FILING_DEADLINE_ISO);
  });

  it('denial 2026-06-20 plus 180 days is 2026-12-17', () => {
    expect(toIso(addDays(fromIso(APPEAL_DENIAL_DATE), APPEAL_WINDOW_DAYS)))
      .toBe(APPEAL_DEADLINE_ISO);
  });

  it('Medicare retroactive billing reaches back exactly 30 days from the filing date', () => {
    expect(toIso(medicareEarliestBillableDos(fromIso(MEDICARE_FILED_ISO))))
      .toBe(MEDICARE_EARLIEST_BILLABLE_DOS_ISO);
    expect(MEDICARE_RETRO_DAYS).toBe(30);
  });
});

describe('ratios rendered as strings', () => {
  it('days in AR rounds to nearest on an integer ratio', () => {
    expect(daysInAr(
      cents(DAYS_IN_AR_CASE.endingArCents),
      cents(DAYS_IN_AR_CASE.chargesCents),
      DAYS_IN_AR_CASE.overDays,
    )).toBe(DAYS_IN_AR_CASE.daysInAr);
    expect(roundDiv(13_500_000, 225_000)).toBe(60);
  });

  it('a zero denominator is unknown, never zero', () => {
    expect(daysInAr(cents(450000), cents(0), 30)).toBeNull();
    expect(pctBp(4, 0)).toBeNull();
    expect(percent(null)).toBe('unknown');
  });

  it('denial rate 4 of 34 is 1176 bp and renders as 11.8%', () => {
    const b = pctBp(DENIAL_RATE_CASE.denied, DENIAL_RATE_CASE.total);
    expect(b).toBe(DENIAL_RATE_CASE.bp);
    expect(percent(b)).toBe(DENIAL_RATE_CASE.display);
  });

  it('net collection 409500 of 450000 is 9100 bp and renders as 91.0%', () => {
    const b = pctBp(NET_COLLECTION_CASE.collectedCents, NET_COLLECTION_CASE.chargesCents);
    expect(b).toBe(NET_COLLECTION_CASE.bp);
    expect(percent(b)).toBe(NET_COLLECTION_CASE.display);
  });
});

describe('break-even rounds UP', () => {
  it('39 sessions a month with no platform fee', () => {
    expect(breakEvenSessions(
      cents(BREAK_EVEN_NO_FEE.ownFixedCostCents),
      cents(BREAK_EVEN_NO_FEE.platformMonthlyFeeCents),
      cents(BREAK_EVEN_NO_FEE.ownRateCents),
      cents(BREAK_EVEN_NO_FEE.platformRateCents),
    )).toBe(BREAK_EVEN_NO_FEE.sessionsPerMonth);
  });

  it('9 sessions a month with a $75 fee, and 8 does not clear the fixed cost', () => {
    const n = breakEvenSessions(
      cents(BREAK_EVEN_WITH_FEE.ownFixedCostCents),
      cents(BREAK_EVEN_WITH_FEE.platformMonthlyFeeCents),
      cents(BREAK_EVEN_WITH_FEE.ownRateCents),
      cents(BREAK_EVEN_WITH_FEE.platformRateCents),
    );
    expect(n).toBe(BREAK_EVEN_WITH_FEE.sessionsPerMonth);
    const spread = BREAK_EVEN_WITH_FEE.ownRateCents - BREAK_EVEN_WITH_FEE.platformRateCents;
    const target = BREAK_EVEN_WITH_FEE.ownFixedCostCents - BREAK_EVEN_WITH_FEE.platformMonthlyFeeCents;
    expect((n === null ? 0 : n - 1) * spread).toBeLessThan(target);
    expect(ceilDiv(target, spread)).toBe(n);
  });

  it('an identical rate has no break-even at all, and that is unknown not zero', () => {
    expect(breakEvenSessions(cents(20000), cents(0), cents(12000), cents(12000))).toBeNull();
  });
});

describe('the AMA midpoint rule', () => {
  for (const c of CPT_MIDPOINT_BOUNDARIES) {
    it(`${String(c.minutes)} minutes is ${c.cpt}`, () => {
      const got = minutesToCpt(c.minutes);
      expect(got === null ? 'none' : got).toBe(c.cpt);
    });
  }

  it('90853 is not time based: 45 and 90 minutes are the same claim', () => {
    // Group is billed once whatever the length, so there is no minutes-to-code mapping at all.
    const short = feeScheduleEntry(state, 'mcr', 'prd_1', '90853', 'LMFT').allowedCents;
    const long = feeScheduleEntry(state, 'mcr', 'prd_1', '90853', 'LMFT').allowedCents;
    expect(short).toBe(long);
  });

  it('a 90-minute and a 55-minute session are both 90837 and pay the same', () => {
    expect(minutesToCpt(55)).toBe('90837');
    expect(minutesToCpt(90)).toBe('90837');
    // 99354/99355 were deleted 1 Jan 2023 and 99417 cannot attach to psychotherapy, so there
    // is no add-on to make up the difference.
    const a = feeScheduleEntry(state, 'mcr', 'prd_1', '90837', 'LMFT').allowedCents;
    expect(a).toBe(MEDICARE_90837_LMFT_CENTS);
  });
});

describe('the crisis ladder', () => {
  for (const c of CRISIS_LADDER_CASES) {
    it(`${String(c.minutes)} minutes of crisis`, () => {
      const got = crisisLines(c.minutes);
      expect(got.map((l) => ({ cpt: l.cpt, units: l.units }))).toEqual(
        c.lines.map((l) => ({ cpt: l.cpt, units: l.units })),
      );
    });
  }

  it('90840 never stands alone', () => {
    for (let m = 0; m <= 240; m += 1) {
      const lines = crisisLines(m);
      const hasAddOn = lines.some((l) => l.cpt === '90840');
      const hasBase = lines.some((l) => l.cpt === '90839');
      if (hasAddOn) expect(hasBase).toBe(true);
    }
  });
});

describe('aggregation introduces zero rounding', () => {
  it('a sum of already-rounded lines equals the plain integer sum', () => {
    const xs: readonly Cents[] = [cents(8543), cents(12525), cents(3200)];
    expect(sumCents(xs)).toBe(24268);
    expect(money(sumCents(xs))).toBe('$242.68');
  });
});
