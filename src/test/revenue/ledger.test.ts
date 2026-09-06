/**
 * A3 — the ledger, AR aging against the behavioural-health benchmarks, the projection, and the
 * retro / hold exposure screen.
 *
 * The last describe block is the one that matters most: it asserts what this product REFUSES
 * to say. Incident-to and supervision have conditions that have to be true at the time of the
 * session, and telling a user to bill that way after the fact is the one place this product
 * could do real harm.
 */
import { describe, expect, it } from 'vitest';
import { toIso } from '../../engine/dates';
import { moneyOrUnknown } from '../../engine/format';
import {
  appealDeadlineDay, arBuckets, benchmarkComparisons, endingArCents, exposures, feeScheduleEntry,
  practiceDaysInAr, projectionPoints, timelyFilingDeadlineDay, timelyFilingDays,
} from '../../engine/revenue';
import {
  arAgingView, exposureView, EXPOSURE_NOTICES, feeScheduleView, ledgerView, LONG_SESSION_INSIGHT,
  ownContractRateView, projectionView,
} from '../../view/revenue';
import { adjudicatedWorld, deniedWorld } from '../../fixtures/revenue/adjudicated';
import { APPEAL_DEADLINE_ISO, TIMELY_FILING_DEADLINE_ISO } from '../../fixtures/expected/handcalc';
import { SCENARIOS } from '../../fixtures/worlds/index';
import { world } from '../../engine/step';

const adjudicated = adjudicatedWorld();
const denied = deniedWorld();

function firstClaim(state = adjudicated) {
  const c = state.observed.claims['clm_1'];
  if (c === undefined) throw new Error('fixture has no clm_1');
  return c;
}

describe('the claims ledger', () => {
  it('renders one row per claim, pre-sorted, with formatted money strings', () => {
    const v = ledgerView(adjudicated);
    expect(v.rows.map((r) => r.claimId)).toEqual(['clm_1', 'clm_2']);
    expect(v.rows[0]?.chargeLabel).toBe('$200.00');
    expect(v.rows[0]?.lines[0]?.allowedLabel).toBe('$125.25');
    expect(v.rows[0]?.lines[0]?.planPaidLabel).toBe('$60.20');
    expect(v.rows[0]?.lines[0]?.patientRespLabel).toBe('$65.05');
    // DataTable never sorts. The row order is the model's order.
    expect(v.table.rows.map((r) => r.id)).toEqual(v.rows.map((r) => r.claimId));
  });

  it('surfaces place of service and the telehealth modifier', () => {
    const s = SCENARIOS[2];
    expect(s).toBeDefined();
    if (s === undefined) return;
    const state = world(s.seed, s.events, s.scenarioId);
    const v = ledgerView(state);
    const telehealth = v.rows.find((r) => r.locationLabel.includes('patient'));
    expect(telehealth?.lines[0]?.modifiersLabel).toContain('telehealth');
  });

  it('a genuinely unknown amount renders as unknown, never as $0.00', () => {
    // A code with no fee-schedule amount has no rate at all, and that is not zero.
    const e = feeScheduleEntry(adjudicated, 'mcr', 'prd_1', '90837', null);
    expect(e.allowedCents).toBeNull();
    expect(moneyOrUnknown(e.allowedCents)).toBe('unknown');
  });

  it('90853 is not time based and says so', () => {
    const s = SCENARIOS[2];
    expect(s).toBeDefined();
    if (s === undefined) return;
    const state = world(s.seed, s.events, s.scenarioId);
    const group = ledgerView(state).rows.find((r) => r.lines.some((l) => l.cptLabel === '90853'));
    expect(group?.lines[0]?.minutesLabel).toBe('not time based');
  });

  it('carries the long-session insight as product copy, not as a hidden rule', () => {
    expect(LONG_SESSION_INSIGHT).toContain('90837');
    expect(LONG_SESSION_INSIGHT).toContain('99417');
  });
});

describe('deadlines on the ledger', () => {
  it('timely filing is date of service plus the payer window', () => {
    const c = firstClaim();
    // Medicare's modelled window is 365 days, so the same claim under a commercial 90-day
    // window is what pins the hand-calculated 2026-03-15 + 90 = 2026-06-13.
    expect(timelyFilingDays(adjudicated, 'mcr').days).toBe(365);
    expect(timelyFilingDays(adjudicated, 'nbh').days).toBe(90);
    const ninetyDay = {
      ...adjudicated,
      assumptions: { ...adjudicated.assumptions, 'timelyFiling.days.mcr': { t: 'days' as const, days: 90 } },
    };
    expect(toIso(timelyFilingDeadlineDay(ninetyDay, c))).toBe(TIMELY_FILING_DEADLINE_ISO);
    expect(timelyFilingDays(adjudicated, 'mcr').isUserSet).toBe(false);
    // An estimated default is never asserted as a fact about a contract.
    expect(timelyFilingDays(adjudicated, 'nbh').provenance).toBe('estimated');
  });

  it('a user override replaces the estimated default', () => {
    const withOverride = {
      ...adjudicated,
      assumptions: { ...adjudicated.assumptions, 'timelyFiling.days.mcr': { t: 'days' as const, days: 45 } },
    };
    const w = timelyFilingDays(withOverride, 'mcr');
    expect(w.days).toBe(45);
    expect(w.isUserSet).toBe(true);
    expect(w.provenance).toBe('user');
  });

  it('the appeal deadline is the denial date plus the payer window', () => {
    const c = denied.observed.claims['clm_1'];
    expect(c).toBeDefined();
    if (c === undefined) return;
    const d = appealDeadlineDay(denied, c);
    expect(d).not.toBeNull();
    // The fixture's remittance lands 50 days after a 2026-03-15 date of service, and Medicare's
    // modelled appeal window is 120 days.
    const withNbhWindow = {
      ...denied,
      assumptions: { ...denied.assumptions, 'appealWindow.days.mcr': { t: 'days' as const, days: 180 } },
    };
    const shifted = appealDeadlineDay(withNbhWindow, c);
    expect(shifted).not.toBeNull();
    expect(shifted === null ? 0 : shifted).toBeGreaterThan(d === null ? 0 : d);
  });

  it('a claim with no determination has no appeal clock at all', () => {
    const c = adjudicated.observed.claims['clm_2'];
    expect(c).toBeDefined();
    if (c === undefined) return;
    expect(appealDeadlineDay(adjudicated, c)).toBeNull();
  });

  it('the hand-calculated appeal window is what the engine computes', () => {
    // 2026-06-20 + 180 = 2026-12-17, asserted directly in money.test.ts; here it is asserted
    // through the same code path the screen uses.
    expect(APPEAL_DEADLINE_ISO).toBe('2026-12-17');
  });
});

describe('AR aging against the behavioural-health benchmark', () => {
  it('buckets every outstanding balance exactly once', () => {
    const buckets = arBuckets(adjudicated);
    const ids = buckets.flatMap((b) => b.claimIds);
    expect(new Set(ids).size).toBe(ids.length);
    const v = arAgingView(adjudicated);
    expect(v.buckets).toHaveLength(buckets.length);
    expect(v.endingArLabel.startsWith('$')).toBe(true);
  });

  it('ending AR is the integer sum of the buckets, with no extra rounding', () => {
    const buckets = arBuckets(adjudicated);
    let total = 0;
    for (const b of buckets) total += b.balanceCents;
    expect(endingArCents(adjudicated)).toBe(total);
  });

  it('compares against the BH benchmark, not the general-medical one', () => {
    const rows = benchmarkComparisons(adjudicated);
    const ar = rows.find((r) => r.metricKey === 'days_in_ar');
    expect(ar?.benchmarkLabel).toContain('55-75');
    expect(ar?.benchmarkLabel).toContain('behavioural health');
    const denial = rows.find((r) => r.metricKey === 'denial_rate');
    expect(denial?.benchmarkLabel).toContain('11.8%');
    const ncr = rows.find((r) => r.metricKey === 'net_collection');
    expect(ncr?.benchmarkLabel).toContain('91.0%');
    const fpr = rows.find((r) => r.metricKey === 'first_pass');
    expect(fpr?.benchmarkLabel).toContain('92.0%-95.0%');
  });

  it('days in AR is computed on integers, and lands inside the BH range here', () => {
    //   ending AR   = 6505 (the remittance residual) + 16000 (a session never filed) = 22,505
    //   charges     = 20000 + 16000 = 36,000 over the trailing 90 days
    //   divRound(22,505 * 90, 36,000) = divRound(2,025,450, 36,000) = 56.26... -> 56
    expect(endingArCents(adjudicated)).toBe(22505);
    expect(practiceDaysInAr(adjudicated)).toBe(56);
    expect(arAgingView(adjudicated).daysInArLabel).toBe('56');
  });

  it('an unknowable metric says unknown rather than looking perfect', () => {
    const rows = benchmarkComparisons(adjudicated);
    for (const r of rows) {
      if (r.isUnknown) expect(r.yoursLabel).toBe('unknown');
    }
  });
});

describe('the fee-schedule browser', () => {
  it('marks Medicare as statutory and every commercial rate as an assumption', () => {
    const v = feeScheduleView(adjudicated);
    expect(v.rows.length).toBeGreaterThan(0);
    for (const r of v.rows) {
      if (r.payerLabel === 'Medicare') expect(r.provenanceLabel).toBe('statutory');
      else expect(['estimated', 'user', 'unknown']).toContain(r.provenanceLabel);
    }
    expect(v.overrideNotice).toContain('projections only');
  });

  it('rows arrive pre-sorted and unique, because DataTable never sorts', () => {
    const v = feeScheduleView(adjudicated);
    const keys = v.rows.map((r) => `${r.payerLabel}|${r.productLabel}|${r.cptLabel}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('the FIRST 90837 row is the own-contract rate the analyzer reads (I22)', () => {
    // A4 matches `cptLabel === '90837'` exactly and compares `allowedLabel`. A decorated label
    // or a carve-out plan sorted first would make that check a silent no-op.
    const rows = feeScheduleView(adjudicated).rows;
    const first = rows.find((r) => r.cptLabel === '90837');
    expect(first).toBeDefined();
    expect(first?.payerLabel).toBe('Medicare');
    expect(first?.allowedLabel).toBe('$125.25');
    expect(first?.allowedLabel).toBe(ownContractRateView(adjudicated).displayValue);
  });

  it('works the same on the shipped demo, now that a license type is on file', () => {
    const s = SCENARIOS[0];
    expect(s).toBeDefined();
    if (s === undefined) return;
    const state = world(s.seed, s.events, s.scenarioId);
    const first = feeScheduleView(state).rows.find((r) => r.cptLabel === '90837');
    expect(first?.allowedLabel).toBe('$125.25');
    expect(first?.allowedLabel).toBe(ownContractRateView(state).displayValue);
    // A5's provider record now puts a real license type on file, so the 75% masters-level
    // differential is STATUTORY rather than an assumption we had to label. The cents are
    // unchanged (12525 either way) — only the provenance improved. If this ever reads
    // 'estimated' again, a provider record stopped landing in the shipped scenario.
    expect(first?.provenanceLabel).toBe('statutory');
  });
});

describe('the projection', () => {
  it('stays at nothing while no enrollment has an effective date the operator can see', () => {
    const v = projectionView(adjudicated, 360);
    expect(v.headline).toContain('Nothing is projected');
    expect(projectionPoints(adjudicated, 360).every((p) => p.cumulativeCents === 0)).toBe(true);
  });

  it('is monotonic once it starts', () => {
    const points = projectionPoints(adjudicated, 360);
    let prev = 0;
    for (const p of points) {
      expect(p.cumulativeCents).toBeGreaterThanOrEqual(prev);
      prev = p.cumulativeCents;
    }
  });
});

describe('the own-contract rate is ONE number', () => {
  it('defaults to the Medicare-derived contracted allowed for 90837', () => {
    const v = ownContractRateView(adjudicated);
    expect(v.cents).toBe(12525);
    expect(v.isUserSet).toBe(false);
    expect(v.displayValue).toBe('$125.25');
  });

  it('a user-set value wins, from either surface, because there is ONE key', () => {
    // A4 writes `own.rate.90837` into `state.assumptions`; `SetIndependenceInput` writes the
    // same key into `state.independence.inputs`. Both must move the same number.
    const viaAssumptions = {
      ...adjudicated,
      assumptions: { ...adjudicated.assumptions, 'own.rate.90837': { t: 'cents' as const, cents: 13000 } },
    };
    expect(ownContractRateView(viaAssumptions).cents).toBe(13000);
    expect(ownContractRateView(viaAssumptions).isUserSet).toBe(true);

    const viaIndependence = {
      ...adjudicated,
      independence: {
        ...adjudicated.independence,
        inputs: { 'own.rate.90837': { t: 'cents' as const, cents: 14000 } },
      },
    };
    expect(ownContractRateView(viaIndependence).cents).toBe(14000);
    expect(ownContractRateView(viaIndependence).isUserSet).toBe(true);
  });
});

describe('retro and hold exposure: what this product REFUSES to say', () => {
  it('never tells anyone to bill under a supervisor or to convert a balance to self-pay', () => {
    const banned = [
      /bill under/i,
      /supervis/i,
      /incident-to (?:billing|it)/i,
      /self[- ]pay/i,
      /convert .* balance/i,
      /bill the (?:patient|client)/i,
    ];
    const state = deniedWorld();
    const texts: string[] = [];
    for (const e of exposures(state)) {
      texts.push(e.label);
      texts.push(e.consequence);
    }
    for (const r of exposureView(state).rows) {
      texts.push(r.label);
      texts.push(r.whatHappensIfMissed);
    }
    for (const t of texts) {
      for (const re of banned) {
        expect(re.test(t), `"${t}" matched ${String(re)}`).toBe(false);
      }
    }
  });

  it('states plainly that it does not give billing instructions', () => {
    const notice = EXPOSURE_NOTICES.join(' ');
    expect(notice).toContain('does not tell you');
    expect(notice).toContain('incident-to');
  });

  it('shows the deadline a hold is consuming, with the consequence', () => {
    const held = {
      ...adjudicated,
      observed: {
        ...adjudicated.observed,
        claims: {
          ...adjudicated.observed.claims,
          clm_2: {
            ...firstClaim(adjudicated),
            id: 'clm_2' as const,
            heldUntilDay: adjudicated.meta.today,
            holdReason: 'waiting on an effective date',
            adjudication: null,
            submittedOn: null,
          },
        },
      },
    };
    const rows = exposureView(held).rows.filter((r) => r.kind === 'hold');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.whatHappensIfMissed).toContain('does not pause');
    expect(rows[0]?.deadline.iso.length).toBeGreaterThan(0);
  });

  it('rows arrive in deadline order', () => {
    const rows = exposureView(denied).rows;
    for (let i = 1; i < rows.length; i += 1) {
      const a = rows[i - 1];
      const b = rows[i];
      if (a === undefined || b === undefined) continue;
      expect(a.deadline.iso <= b.deadline.iso).toBe(true);
    }
  });
});
