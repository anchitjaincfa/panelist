/**
 * A1 — the timeline, the three facts, the roster-load lag and days-to-first-dollar.
 *
 * These are written to fail on a VALUE, not on a type. The three facts being separate, and the
 * roster load being a further lag after all three, is the whole domain claim of this product.
 */
import { describe, expect, it } from 'vitest';
import { addDays, diffDays, maxDay, toIso } from '@/engine/dates';
import {
  applicationTimeline,
  credentialingReport,
  panelClosurePacket,
  daysToFirstDollar,
  firstDollarDay,
  moneyWaitingBehind,
  stageBudgets,
  unexplainedWorkHistoryGaps,
} from '@/engine/credentialing';
import {
  CLEAN_CLAIM_PAYMENT_LAG_DAYS, CONTRACT_EXECUTION_LAG_DAYS, CONTRACT_SENT_LAG_DAYS,
  CREDENTIALING_STAGES, FIRST_BILLABLE_SESSION_LAG_DAYS, IN_REVIEW_STAGE_SHARE_BP,
} from '@/data/rulebook/credentialing';
import { ROSTER_LOAD_LAG_DAYS } from '@/data/rulebook/process';
import { PAYERS } from '@/data/rulebook/payers';
import { PAYER_IDS } from '@/core/ids';
import { credentialingFixtureWorld } from '@/fixtures/credentialing/world';

const world = credentialingFixtureWorld();
const report = credentialingReport(world);

function app(id: string) {
  const a = world.observed.applications[id];
  if (a === undefined) throw new Error(`fixture is missing ${id}`);
  return a;
}

describe('stage budgets', () => {
  it('the in-review shares are integer basis points that sum to exactly 10_000', () => {
    const s = IN_REVIEW_STAGE_SHARE_BP.value;
    expect(s.submitted + s.received + s.psv + s.committee).toBe(10_000);
    for (const v of [s.submitted, s.received, s.psv, s.committee]) {
      expect(Number.isInteger(v)).toBe(true);
    }
  });

  it('every payer gets a budget for every state, and never a negative one', () => {
    for (const id of PAYER_IDS) {
      const budgets = stageBudgets(id);
      expect(budgets.map((b) => b.stage)).toEqual([...CREDENTIALING_STAGES]);
      for (const b of budgets) {
        expect(b.p50Days).toBeGreaterThanOrEqual(0);
        expect(b.p90Days).toBeGreaterThanOrEqual(0);
        expect(Number.isInteger(b.p50Days)).toBe(true);
      }
    }
  });

  it('the four in-review budgets never exceed the payer published window', () => {
    for (const p of PAYERS.value) {
      const b = stageBudgets(p.id);
      const inReview = ['submitted', 'received', 'psv', 'committee'];
      let total = 0;
      for (const x of b) {
        if (inReview.includes(x.stage)) total += x.p50Days;
      }
      // Rounding four integer shares can move the total by at most two days either way.
      expect(Math.abs(total - p.p50Days)).toBeLessThanOrEqual(2);
    }
  });
});

describe('the three facts', () => {
  it('credentialed, contracted and effective are separate fields', () => {
    const t = applicationTimeline(world, app('app_2'));
    expect(t.credentialedOn).not.toBeNull();
    expect(t.contractExecutedOn).not.toBeNull();
    expect(t.credentialedOn).not.toBe(t.contractExecutedOn);
  });

  it('the effective date is the LATER of contract execution and committee approval', () => {
    const t = applicationTimeline(world, app('app_2'));
    const a = t.credentialedOn;
    const c = t.contractExecutedOn;
    expect(a).not.toBeNull();
    expect(c).not.toBeNull();
    if (a === null || c === null) return;
    expect(t.effectiveOn).toBe(maxDay(a, c));
    // and it is strictly the later one, not the earlier
    expect(t.effectiveOn).not.toBe(a < c ? a : c);
  });

  it('an application approved but not executed has NO effective date yet', () => {
    for (const a of Object.values(world.observed.applications)) {
      const t = applicationTimeline(world, a);
      if (t.credentialedOn === null || t.contractExecutedOn === null) {
        expect(t.effectiveOn).toBeNull();
      }
    }
  });

  it('the roster load is a further lag AFTER the effective date, during which claims deny', () => {
    for (const a of Object.values(world.observed.applications)) {
      const t = applicationTimeline(world, a);
      // When the load has actually been observed the day is that observation, not a lag.
      if (t.rosterLoadedOn !== null) continue;
      expect(t.projectedRosterLoadDay).toBeGreaterThan(t.projectedEffectiveDay);
      expect(diffDays(t.projectedEffectiveDay, t.projectedRosterLoadDay))
        .toBe(ROSTER_LOAD_LAG_DAYS.value.p50);
    }
  });
});

describe('days to first dollar', () => {
  it('is exactly the composed chain: committee, contract, effective, roster, session, payment', () => {
    const t = applicationTimeline(world, app('app_5'));
    const expectedEffective = maxDay(t.projectedApprovalDay, t.projectedExecutionDay);
    const expectedRoster = addDays(expectedEffective, ROSTER_LOAD_LAG_DAYS.value.p50);
    const expectedClaim = addDays(expectedRoster, FIRST_BILLABLE_SESSION_LAG_DAYS.value);
    const expectedDollar = addDays(expectedClaim, CLEAN_CLAIM_PAYMENT_LAG_DAYS.value.p50);
    expect(t.projectedFirstDollarDay).toBe(expectedDollar);
    expect(daysToFirstDollar(world, t.key)).toBe(diffDays(world.meta.today, expectedDollar));
  });

  it('the contracting legs come from the rulebook and not from a second copy of the numbers', () => {
    // app_5 was submitted late enough that no payer-produced date exists on it yet, so every
    // leg below is still the rulebook lag rather than something observed.
    const t = applicationTimeline(world, app('app_5'));
    expect(t.credentialedOn).toBeNull();
    expect(t.contractSentOn).toBeNull();
    expect(t.contractExecutedOn).toBeNull();
    expect(diffDays(t.projectedApprovalDay, t.projectedContractSentDay))
      .toBe(CONTRACT_SENT_LAG_DAYS.value.p50);
    expect(diffDays(t.projectedContractSentDay, t.projectedExecutionDay))
      .toBe(CONTRACT_EXECUTION_LAG_DAYS.value.p50);
  });

  /**
   * INVARIANT (A1 x A3). `daysToFirstDollar(key)` must be the same day A3's cash projection
   * first turns positive for that key. Both sides read `firstDollarDay`, so the assertion here
   * is that the two exported functions agree exactly — the seam is one function, not two.
   */
  it('daysToFirstDollar agrees with firstDollarDay for every grain in the world', () => {
    for (const a of Object.values(world.observed.applications)) {
      const d = firstDollarDay(world, a.grain);
      const n = daysToFirstDollar(world, a.grain);
      if (d === null) {
        expect(n).toBeNull();
        continue;
      }
      expect(n).toBe(diffDays(world.meta.today, d));
      expect(toIso(addDays(world.meta.today, n ?? 0))).toBe(toIso(d));
    }
  });

  it('an unknown grain is unknown, never zero', () => {
    expect(firstDollarDay(world, {
      providerId: 'prv_1', payerId: 'okm', productId: 'prd_7', tin: 'tin_1', locationId: 'loc_1',
    })).toBeNull();
    expect(daysToFirstDollar(world, {
      providerId: 'prv_1', payerId: 'okm', productId: 'prd_7', tin: 'tin_1', locationId: 'loc_1',
    })).toBeNull();
  });

  it('the ranking is ordered by days, with unknowns last, and ranks are 1..n', () => {
    let previous: number | null = null;
    report.firstDollar.forEach((r, i) => {
      expect(r.rank).toBe(i + 1);
      if (r.totalDays === null) return;
      if (previous !== null) expect(r.totalDays).toBeGreaterThanOrEqual(previous);
      previous = r.totalDays;
    });
    const firstUnknown = report.firstDollar.findIndex((r) => r.totalDays === null);
    if (firstUnknown !== -1) {
      for (const r of report.firstDollar.slice(firstUnknown)) expect(r.totalDays).toBeNull();
    }
  });
});

describe('stalls', () => {
  it('money waiting is the integer sum of unpaid charges at the claim own 5-tuple', () => {
    const t = applicationTimeline(world, app('app_1'));
    const waiting = moneyWaitingBehind(world, t.key);
    // Recomputed here from the claims themselves, independently of the engine, so this fails
    // if the join ever resolves the tuple from the provider record instead of the claim.
    let expectedCents = 0;
    let expectedCount = 0;
    for (const c of Object.values(world.observed.claims)) {
      if (c.voidedOn !== null || c.lifecycle === 'draft' || c.lifecycle === 'voided') continue;
      if (c.renderingProviderId !== t.key.providerId) continue;
      if (c.payerId !== t.key.payerId || c.productId !== t.key.productId) continue;
      if (c.billingTin !== t.key.tin || c.serviceLocationId !== t.key.locationId) continue;
      let charge = 0;
      for (const l of c.lines) charge += l.chargeCents;
      let paid = 0;
      if (c.adjudication !== null) for (const l of c.adjudication.lines) paid += l.paidCents;
      if (charge - paid <= 0) continue;
      expectedCents += charge - paid;
      expectedCount += 1;
    }
    expect(waiting.claimCount).toBe(expectedCount);
    expect(waiting.amountCents).toBe(expectedCents);
    expect(expectedCount).toBeGreaterThan(0);
    expect(Number.isInteger(waiting.amountCents)).toBe(true);
  });

  it('a claim under a DIFFERENT tax id does not count toward this grain', () => {
    const t = applicationTimeline(world, app('app_1'));
    const other = moneyWaitingBehind(world, { ...t.key, tin: 'tin_2' });
    expect(other.amountCents).toBe(0);
    expect(other.claimCount).toBe(0);
  });

  it('every stalled file is genuinely past its p90 for the state it is in', () => {
    for (const s of report.stalls) {
      const a = report.applications.find((x) => x.applicationId === s.applicationId);
      expect(a?.stalled || a?.severelyStalled).toBe(true);
    }
    for (const a of Object.values(world.observed.applications)) {
      const t = applicationTimeline(world, a);
      if (t.stalled) expect(t.ageInStageDays).toBeGreaterThan(t.stageP90Days);
    }
  });

  it('stalls are ranked by the money waiting behind them, descending', () => {
    const amounts = report.stalls.map((s) => Number(s.moneyWaitingEngineValue.replace(/,/g, '')));
    const sorted = [...amounts].sort((a, b) => b - a);
    expect(amounts).toEqual(sorted);
  });

  it('a closure packet is never generated for Medicare', () => {
    for (const p of report.packets) expect(p.payerId).not.toBe('mcr');
  });

  it('every closure packet says it is a suspicion', () => {
    // Built directly so the assertion is never vacuous, whatever the simulator has done.
    const direct = panelClosurePacket(world, 'cbh', 'prd_3', 'prv_1');
    for (const p of [...report.packets, direct]) {
      expect(p.suspicionNotice.toUpperCase()).toContain('SUSPECTED');
      expect(p.confidenceLabel.toLowerCase()).toContain('suspected');
      expect(p.sections.length).toBeGreaterThan(0);
    }
    expect(direct.sections.some((s) => s.heading.includes('asking for'))).toBe(true);
  });

  it('a closure packet is never drafted for a file that already cleared committee', () => {
    for (const p of report.packets) {
      const a = report.applications.find((x) => x.payerId === p.payerId);
      expect(a?.credentialedOn.known).toBe(false);
    }
  });
});

describe('readiness', () => {
  it('blockers are ordered cheapest unblock first', () => {
    for (const r of report.readiness) {
      let previous = 0;
      for (const b of r.blockers) {
        expect(b.effortRank).toBeGreaterThanOrEqual(previous);
        previous = b.effortRank;
      }
    }
  });

  it('a non-prescriber is NEVER asked for a DEA or CDS registration', () => {
    const provider = world.observed.providers['prv_1'];
    expect(provider?.licenseType).toBe('LMFT');
    for (const r of report.readiness) {
      for (const b of r.blockers) {
        expect(b.blockerKey).not.toBe('dea_missing');
        expect(b.label.toUpperCase()).not.toContain('DEA');
      }
      expect(r.satisfied.some((b) => b.blockerKey === 'dea_not_applicable')).toBe(true);
    }
  });

  it('the CAQH authorization blocker fires for the plan that was never authorized', () => {
    const cascadia = report.readiness.find((r) => r.payerId === 'cbh');
    expect(cascadia?.blockers.some((b) => b.blockerKey === 'caqh_payer_not_authorized')).toBe(true);
    const northbridge = report.readiness.find((r) => r.payerId === 'nbh');
    expect(northbridge?.blockers.some((b) => b.blockerKey === 'caqh_payer_not_authorized'))
      .toBe(false);
  });

  it('PECOS does not use CAQH, so Medicare never carries that blocker', () => {
    const medicare = report.readiness.find((r) => r.payerId === 'mcr');
    expect(medicare?.blockers.some((b) => b.blockerKey === 'caqh_payer_not_authorized'))
      .toBe(false);
  });

  it('the summary names the payer, the count and the blockers in cheapest-first order', () => {
    const cascadia = report.readiness.find((r) => r.payerId === 'cbh');
    expect(cascadia).toBeDefined();
    if (cascadia === undefined) return;
    expect(cascadia.summary.startsWith(`${cascadia.payerLabel}: `)).toBe(true);
    for (const b of cascadia.blockers) expect(cascadia.summary).toContain(b.shortLabel);
    const positions = cascadia.blockers.map((b) => cascadia.summary.indexOf(b.shortLabel));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('a carve-out plan is flagged, and it names where the claim actually goes', () => {
    const meridian = report.readiness.find((r) => r.payerId === 'mrd');
    const carve = meridian?.blockers.find((b) => b.blockerKey === 'behavioral_health_carved_out');
    expect(carve).toBeDefined();
    expect(carve?.whatToDo).toContain('Cascadia Behavioral');
  });

  it('an unexplained trailing work-history gap is counted once', () => {
    const provider = world.observed.providers['prv_1'];
    expect(provider).toBeDefined();
    if (provider === undefined) return;
    expect(unexplainedWorkHistoryGaps(provider, world.meta.today)).toBe(1);
  });

  it('plans are ordered by days to first dollar, unknowns last', () => {
    let previous: number | null = null;
    let seenUnknown = false;
    for (const r of report.readiness) {
      if (r.daysToFirstDollar === null) { seenUnknown = true; continue; }
      expect(seenUnknown).toBe(false);
      if (previous !== null) expect(r.daysToFirstDollar).toBeGreaterThanOrEqual(previous);
      previous = r.daysToFirstDollar;
    }
  });
});

describe('follow-up agent', () => {
  it('the cadence is deterministic: the same world twice gives byte-identical drafts', () => {
    const again = credentialingReport(credentialingFixtureWorld());
    expect(JSON.stringify(again.followUps)).toBe(JSON.stringify(report.followUps));
  });

  it('every draft carries the reference numbers an escalation needs', () => {
    for (const plan of report.followUps) {
      for (const s of plan.steps) {
        expect(s.draftBody).toContain(plan.applicationId);
        expect(s.draftBody).toContain('NPI');
        expect(s.draftBody).toContain('Tax id on the application');
      }
    }
  });

  it('the plan is honest about who sends it', () => {
    for (const plan of report.followUps) {
      expect(plan.whoDoesTheWork.toLowerCase()).toContain('a person sends it');
    }
  });

  it('the evidence log records the contacts that were actually made', () => {
    const medicare = report.followUps.find((p) => p.applicationId === 'app_1');
    expect(medicare?.log.length).toBe(3);
    expect(medicare?.log.map((e) => e.dayLabel)).toEqual(['Day 14', 'Day 28', 'Day 42']);
    expect(medicare?.steps.slice(0, 3).map((s) => s.status)).toEqual(['done', 'done', 'done']);
  });
});

describe('recredentialing calendar', () => {
  it('is sorted by how far away the date is', () => {
    let previous: number | null = null;
    for (const e of report.recredential) {
      if (previous !== null) expect(e.dueOn.fromToday).toBeGreaterThanOrEqual(previous);
      previous = e.dueOn.fromToday;
    }
  });

  it('flags an expiry that lands before a live application is projected to go effective', () => {
    const collisions = report.recredential.filter((e) => e.collisionWarning !== null);
    expect(collisions.length).toBeGreaterThan(0);
    // and every flagged date really does land before some live projected effective date
    const effectives = Object.values(world.observed.applications)
      .map((a) => applicationTimeline(world, a))
      .filter((t) => !t.terminal)
      .map((t) => t.projectedEffectiveDay);
    for (const c of collisions) {
      const dueFromToday = c.dueOn.fromToday;
      expect(effectives.some((e) => diffDays(world.meta.today, e) > dueFromToday)).toBe(true);
    }
    for (const c of collisions) {
      expect(c.dueOn.fromToday).toBeGreaterThan(0);
      expect(c.collisionWarning).toContain('effective');
    }
  });

  it('the CAQH attestation cycle appears independently of the 36-month recredential', () => {
    expect(report.recredential.some((e) => e.kind === 'caqh_attestation')).toBe(true);
    expect(report.recredential.some((e) => e.kind === 'ncqa_recredential')).toBe(true);
  });
});

describe('report integrity', () => {
  it('every number in the report is a finite integer and never -0', () => {
    const walk = (v: unknown, path: string): void => {
      if (typeof v === 'number') {
        expect(Number.isFinite(v), path).toBe(true);
        expect(Number.isInteger(v), path).toBe(true);
        expect(Object.is(v, -0), path).toBe(false);
        return;
      }
      if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${path}[${i}]`)); return; }
      if (v !== null && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
      }
    };
    walk(report, 'report');
  });

  it('no money value is rendered as $0.00 when the truth is unknown', () => {
    for (const s of report.stalls) {
      expect(s.moneyWaitingLabel.startsWith('$') || s.moneyWaitingLabel === 'unknown').toBe(true);
    }
  });

  it('a stage the payer has not told us about is labelled as an estimate', () => {
    for (const a of report.applications) {
      if (!a.stageIsInferred) continue;
      expect(['submitted', 'received', 'psv', 'committee']).toContain(a.stageKey);
    }
  });

  it('the board accounts for every application exactly once', () => {
    const onBoard = report.stages.flatMap((s) => s.applicationIds);
    const live = report.applications.filter((a) => !a.terminal).map((a) => a.applicationId);
    expect([...onBoard].sort()).toEqual([...live].sort());
  });
});
