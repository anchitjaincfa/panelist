/**
 * DETERMINISM SUITE. These do not test a feature; they test that the product is the same
 * product twice. A shared URL that renders different numbers in a clean browser is the failure
 * mode this suite exists to prevent.
 */
import { describe, expect, it } from 'vitest';
import { canonicalStringify } from '../core/canonical';
import { addDays, addMonths, dayOfWeek, diffDays, fromIso, toIso } from '../engine/dates';
import { bpOf, cents, ceilDiv, divRound, patientShare, pctBp, rate } from '../engine/money';
import { money, oneDecimal, percent } from '../engine/format';
import { bernoulli, rand, randInt } from '../engine/rng';
import { initial, step, world } from '../engine/step';
import { SCENARIOS } from '../fixtures/worlds/index';
import * as HC from '../fixtures/expected/handcalc';
import { forbidAmbient } from './harness/noAmbient';
import { assertAllNumbersFinite, projectionForClockEquivalence } from './harness/canonical';
import type { PanelistEvent } from '../core/events';
import type { EventId } from '../core/ids';

// `cents()` and `bpOf()` are the sanctioned constructors; only `engine/money.ts` brands.
const c = cents;
const b = bpOf;

function advance(days: number, n: number): readonly PanelistEvent[] {
  const out: PanelistEvent[] = [];
  for (let i = 0; i < n; i += 1) {
    const id: EventId = `ev_${String(i + 1)}`;
    out.push({ id, k: 'AdvanceClock', days });
  }
  return out;
}

describe('replay is stable', () => {
  it('the same events twice produce byte-identical state', () => {
    for (const s of SCENARIOS) {
      const a = world(s.seed, s.events, s.scenarioId);
      const bb = world(s.seed, s.events, s.scenarioId);
      expect(canonicalStringify(a)).toBe(canonicalStringify(bb));
    }
  });

  it('the full fold equals the incremental fold', () => {
    for (const s of SCENARIOS) {
      const full = world(s.seed, s.events, s.scenarioId);
      let inc = initial(s.seed, s.scenarioId);
      for (const ev of s.events) inc = step(inc, ev);
      expect(canonicalStringify(inc)).toBe(canonicalStringify(full));
    }
  });

  it('AdvanceClock(30) equals 30 x AdvanceClock(1) on the projection', () => {
    const big = world(101, advance(30, 1), 'solo-lmft-tulsa');
    const small = world(101, advance(1, 30), 'solo-lmft-tulsa');
    expect(canonicalStringify(projectionForClockEquivalence(big)))
      .toBe(canonicalStringify(projectionForClockEquivalence(small)));
  });

  it('never emits NaN, Infinity or -0 anywhere in state', () => {
    for (const s of SCENARIOS) {
      expect(assertAllNumbersFinite(world(s.seed, s.events, s.scenarioId))).toEqual([]);
    }
  });

  it('step never throws, and an unknown kind becomes a recorded no-op', () => {
    const bogus = { id: 'ev_1' as EventId, k: 'NotAnEventKind' } as unknown as PanelistEvent;
    const s = step(initial(1, 'x'), bogus);
    expect(s.rejected.length).toBe(1);
    expect(s.rejected[0]?.code).toBe('UNKNOWN_EVENT_KIND');
  });
});

describe('no ambient non-determinism', () => {
  it('the engine computes without Date, Math.random or Intl', () => {
    const restore = forbidAmbient();
    try {
      expect(toIso(fromIso('2026-03-15'))).toBe('2026-03-15');
      expect(rate(c(16700), b(7500))).toBe(12525);
      expect(money(c(12525))).toBe('$125.25');
      for (const s of SCENARIOS) {
        expect(() => world(s.seed, s.events, s.scenarioId)).not.toThrow();
      }
    } finally {
      restore();
    }
  });
});

describe('the RNG is stateless and keyed by identity', () => {
  it('returns the same value for the same key, in any call order', () => {
    const a1 = rand(7, 'prv_1', 40, 'roster_load');
    const other = rand(7, 'prv_2', 40, 'roster_load');
    const a2 = rand(7, 'prv_1', 40, 'roster_load');
    expect(a1).toBe(a2);
    expect(a1).not.toBe(other);
  });

  it('produces values inside [0, 1)', () => {
    for (let i = 0; i < 200; i += 1) {
      const v = rand(1, `prv_${String(i)}`, i, 'p');
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('randInt stays inside its bounds and bernoulli respects 0 and 10000 bp', () => {
    for (let i = 0; i < 200; i += 1) {
      const v = randInt(3, `x${String(i)}`, i, 'p', 5, 9);
      expect(v).toBeGreaterThanOrEqual(5);
      expect(v).toBeLessThanOrEqual(9);
    }
    expect(bernoulli(1, 'a', 1, 'p', 0)).toBe(false);
    expect(bernoulli(1, 'a', 1, 'p', 10_000)).toBe(true);
  });
});

describe('rounding is half away from zero, both directions', () => {
  it('rounds .5 away from zero and never returns -0', () => {
    expect(divRound(85_425_000, 10_000)).toBe(8543);
    expect(divRound(-85_425_000, 10_000)).toBe(-8543);   // Math.round would give -8542
    expect(divRound(-15, 10)).toBe(-2);                  // Math.round(-1.5) === -1
    expect(Object.is(divRound(0, 10), -0)).toBe(false);
    expect(Object.is(divRound(-4, 10), -0)).toBe(false);
  });
});

describe('hand-calculated numbers', () => {
  it('1-3: contracted rate as a percentage of the fee schedule', () => {
    expect(rate(c(16700), b(7500))).toBe(HC.MEDICARE_90837_LMFT_CENTS);
    expect(rate(c(11390), b(7500))).toBe(HC.MEDICARE_90834_LMFT_CENTS);
    expect(rate(c(11390), b(10000))).toBe(HC.MEDICARE_90834_PSYD_CENTS);
  });

  it('4-5: coinsurance, with the plan payment as the residual', () => {
    const r = patientShare({
      allowed: c(12525), remainingDeductible: c(0), copay: c(0), coinsuranceBp: b(2000),
    });
    expect(r.coinsuranceCents).toBe(HC.COINSURANCE_20PCT_ON_12525_CENTS);
    expect(r.planPaidCents).toBe(HC.PLAN_PAID_RESIDUAL_ON_12525_CENTS);
    expect(r.planPaidCents + r.patientRespCents).toBe(12525);
  });

  it('6: deductible, then coinsurance, then the residual', () => {
    const e = HC.DEDUCTIBLE_CASE;
    const r = patientShare({
      allowed: c(e.allowedCents),
      remainingDeductible: c(e.remainingDeductibleCents),
      copay: c(e.copayCents),
      coinsuranceBp: b(e.coinsuranceBp),
    });
    expect(r.deductibleAppliedCents).toBe(e.deductibleAppliedCents);
    expect(r.coinsBase).toBe(e.coinsBaseCents);
    expect(r.coinsuranceCents).toBe(e.coinsuranceCents);
    expect(r.patientRespCents).toBe(e.patientRespCents);
    expect(r.planPaidCents).toBe(e.planPaidCents);
    expect(r.planPaidCents + r.patientRespCents).toBe(e.allowedCents);
  });

  it('7-8: filing and appeal deadlines', () => {
    expect(toIso(addDays(fromIso(HC.TIMELY_FILING_DOS), HC.TIMELY_FILING_DAYS)))
      .toBe(HC.TIMELY_FILING_DEADLINE_ISO);
    expect(toIso(addDays(fromIso(HC.APPEAL_DENIAL_DATE), HC.APPEAL_WINDOW_DAYS)))
      .toBe(HC.APPEAL_DEADLINE_ISO);
  });

  it('9-11: ratios, rendered to one decimal as strings', () => {
    const ar = HC.DAYS_IN_AR_CASE;
    expect(divRound(ar.endingArCents * ar.overDays, ar.chargesCents)).toBe(ar.daysInAr);

    const dr = HC.DENIAL_RATE_CASE;
    expect(pctBp(dr.denied, dr.total)).toBe(dr.bp);
    expect(percent(dr.bp)).toBe(dr.display);

    const nc = HC.NET_COLLECTION_CASE;
    expect(pctBp(nc.collectedCents, nc.chargesCents)).toBe(nc.bp);
    expect(percent(nc.bp)).toBe(nc.display);
  });

  it('12-13: break-even uses ceil, and the ceil matters', () => {
    const a = HC.BREAK_EVEN_NO_FEE;
    expect(ceilDiv(
      a.ownFixedCostCents - a.platformMonthlyFeeCents,
      a.ownRateCents - a.platformRateCents,
    )).toBe(a.sessionsPerMonth);
    expect(divRound(a.sessionsPerMonth * 1000, a.weeksPerMonthHundredths))
      .toBe(a.sessionsPerWeekTenths);
    expect(oneDecimal(a.sessionsPerWeekTenths)).toBe(a.sessionsPerWeekDisplay);

    const w = HC.BREAK_EVEN_WITH_FEE;
    expect(ceilDiv(
      w.ownFixedCostCents - w.platformMonthlyFeeCents,
      w.ownRateCents - w.platformRateCents,
    )).toBe(w.sessionsPerMonth);
    // One fewer session does NOT clear the fixed cost — this is why the direction is ceil.
    const shortfall = (w.sessionsPerMonth - 1) * (w.ownRateCents - w.platformRateCents);
    expect(shortfall).toBeLessThan(w.ownFixedCostCents - w.platformMonthlyFeeCents);
  });

  it('14-15, 17: calendar month arithmetic and the retro window', () => {
    expect(toIso(addMonths(fromIso(HC.RECREDENTIAL_APPROVAL_ISO), HC.RECREDENTIAL_MONTHS)))
      .toBe(HC.RECREDENTIAL_DUE_ISO);
    expect(toIso(addDays(fromIso(HC.CAQH_ATTESTED_ISO), HC.CAQH_ATTESTATION_DAYS)))
      .toBe(HC.CAQH_ATTESTATION_DUE_ISO);
    expect(toIso(addDays(fromIso(HC.MEDICARE_FILED_ISO), -HC.MEDICARE_RETRO_DAYS)))
      .toBe(HC.MEDICARE_EARLIEST_BILLABLE_DOS_ISO);
  });

  it('carries at least fifteen independently hand-calculated numbers', () => {
    expect(HC.HANDCALC_COUNT).toBeGreaterThanOrEqual(15);
  });
});

describe('the integer calendar', () => {
  it('round-trips every day across a four-year span', () => {
    const start = fromIso('2024-01-01');
    for (let i = 0; i < 1500; i += 1) {
      const d = addDays(start, i);
      expect(fromIso(toIso(d))).toBe(d);
    }
  });

  it('handles leap day and end-of-month clamping', () => {
    expect(toIso(addDays(fromIso('2028-02-28'), 1))).toBe('2028-02-29');
    expect(toIso(addMonths(fromIso('2026-01-31'), 1))).toBe('2026-02-28');
    expect(toIso(addMonths(fromIso('2028-01-31'), 1))).toBe('2028-02-29');
    expect(diffDays(fromIso('2026-01-01'), fromIso('2026-12-31'))).toBe(364);
  });

  it('knows 2026-01-05 is a Monday', () => {
    expect(dayOfWeek(fromIso('2026-01-05'))).toBe(1);
  });

  it('is unaffected by the process timezone', () => {
    // The suite also runs under TZ=Pacific/Kiritimati in CI. No `Date` is involved, so this
    // assertion is the same in both legs by construction.
    expect(toIso(fromIso('2026-03-15'))).toBe('2026-03-15');
  });
});

describe('money formatting is hand-rolled and stable', () => {
  it('formats without Intl', () => {
    expect(money(c(0))).toBe('$0.00');
    expect(money(c(5))).toBe('$0.05');
    expect(money(c(12525))).toBe('$125.25');
    expect(money(c(123456789))).toBe('$1,234,567.89');
    expect(money(c(-12525))).toBe('-$125.25');
    expect(percent(null)).toBe('unknown');
  });
});
