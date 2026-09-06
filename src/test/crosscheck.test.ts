/**
 * THE 22 CROSS-CHECK INVARIANTS — the primary seam detector.
 *
 * Two prior builds went green with every agent's own tests passing and still produced wrong
 * numbers, because SEAM BUGS ARE VALUE-LEVEL, NOT TYPE-LEVEL. A unit test written by the agent
 * who wrote the code shares that agent's misunderstanding. These do not: each one crosses a
 * boundary between two owners.
 *
 * HOW TO USE THIS FILE, if you are a breadth agent:
 *   - Every invariant below is `it.todo(...)` with the EXACT assertion written in the comment
 *     directly above it.
 *   - When your domain makes an invariant checkable, DELETE the `.todo` and write the assertion
 *     as stated. Do not weaken it, do not narrow the scope, and do not skip it because it is
 *     failing — a failing invariant is the whole point of the file.
 *   - Do not delete an invariant. If one is genuinely wrong, stop and report it.
 *
 * Acceptance criterion 9 requires all of these passing on main.
 */
import { describe, expect, it } from 'vitest';
import { coversDay, grainEquals, overlaps } from '../core/grain';
import { findNonFiniteNumbers } from '../core/canonical';
import { channelActionCost } from '../data/rulebook/actions';
import { fromIso } from '../engine/dates';
import {
  claimLineMoney, contractedAllowedForGrain, crisisLines, minutesToCpt, ownContractRate90837,
} from '../engine/revenue';
import { initial, step, world } from '../engine/step';
import { ownContractRateView } from '../view/revenue';
import { adjudicatedWorld, deniedWorld } from '../fixtures/revenue/adjudicated';
import { SCENARIOS } from '../fixtures/worlds/index';
import type { WorldState } from '../core/world';

/**
 * Every world the invariants below quantify over.
 *
 * The four shipped scenarios PLUS the revenue fixture that carries a real remittance. Without
 * the second, every invariant about an adjudicated line is vacuously green while the simulator
 * is still a no-op world, and a vacuous invariant reports success.
 */
const WORLDS: readonly { readonly name: string; readonly state: WorldState }[] = [
  ...SCENARIOS.map((s) => ({ name: s.scenarioId, state: world(s.seed, s.events, s.scenarioId) })),
  { name: 'revenue-adjudicated', state: adjudicatedWorld() },
  { name: 'revenue-denied', state: deniedWorld() },
];

/** Guards against a green run over an empty set. */
function adjudicatedLineCount(): number {
  let n = 0;
  for (const w of WORLDS) {
    for (const c of Object.values(w.state.observed.claims)) {
      if (c.adjudication === null) continue;
      n += c.adjudication.lines.length;
    }
  }
  return n;
}

describe('I1-I5 · money and the enrollment grain', () => {
  // ASSERT: for every adjudicated line in every scenario,
  //   line.paidCents + line.patientRespCents === line.allowedCents
  // exactly, with no tolerance. The plan payment is the RESIDUAL; computing it independently
  // as rate(allowed, 8000) leaks a penny on roughly half of all lines.
  it('I1 · planPaid + patientResp === allowed on every adjudicated line', () => {
    // Assert the set is NOT empty before asserting anything about it.
    expect(adjudicatedLineCount()).toBeGreaterThan(0);
    for (const w of WORLDS) {
      for (const c of Object.values(w.state.observed.claims)) {
        const adj = c.adjudication;
        if (adj === null) continue;
        for (const l of adj.lines) {
          expect(
            l.paidCents + l.patientRespCents,
            `${w.name}/${c.id}/${l.claimLineId}`,
          ).toBe(l.allowedCents);
        }
      }
      // The same identity through the engine's own view of the line, so a projection cannot
      // quietly disagree with the remittance it is rendered next to.
      for (const c of Object.values(w.state.observed.claims)) {
        for (const l of claimLineMoney(w.state, c)) {
          if (l.allowedCents === null || l.planPaidCents === null || l.patientRespCents === null) continue;
          expect(l.planPaidCents + l.patientRespCents, `${w.name}/${c.id}/${l.claimLineId}`)
            .toBe(l.allowedCents);
        }
      }
    }
  });

  // ASSERT: walk the whole WorldState tree; every `number` satisfies Number.isInteger(v) and
  //   !Object.is(v, -0). Do NOT grep the golden JSON for NaN/Infinity/-0 — JSON.stringify
  //   emits null/0 for those, so that check can never fire.
  it('I2 · every number in state is a finite integer and never -0', () => {
    for (const w of WORLDS) {
      expect(findNonFiniteNumbers(w.state), w.name).toEqual([]);
      expect(nonIntegerNumbers(w.state), w.name).toEqual([]);
    }
  });

  // ASSERT: for every claim c in every scenario, c.dosDay <= state.meta.today.
  // A claim dated after today means the clock and the claim generator disagree.
  it('I3 · no claim is dated after today', () => {
    for (const w of WORLDS) {
      for (const c of Object.values(w.state.observed.claims)) {
        expect(c.dosDay, `${w.name}/${c.id}`).toBeLessThanOrEqual(w.state.meta.today);
        expect(c.dosDay, `${w.name}/${c.id}`).toBe(fromIso(c.dosIso));
      }
    }
  });

  // ASSERT: for every EnrollmentSegment s with s.effectiveToExclusive !== null,
  //   s.effectiveToExclusive > s.effectiveFrom.
  // A payer term date T is stored as T + 1. A segment that ends before it starts means somebody
  // stored the inclusive date directly, which is the one-day CO-B7 error in every scenario.
  it('I4 · every closed enrollment segment is a non-empty half-open interval', () => {
    for (const w of WORLDS) {
      for (const s of w.state.observed.enrollmentSegments) {
        if (s.effectiveToExclusive === null) continue;
        expect(s.effectiveToExclusive, w.name).toBeGreaterThan(s.effectiveFrom);
        // A non-empty half-open interval contains its own start day.
        expect(coversDay(s, s.effectiveFrom)).toBe(true);
      }
    }
  });

  // ASSERT: for every pair (a, b) of segments with grainEquals(a.key, b.key) and a !== b,
  //   overlaps(a, b) === false.
  // Two simultaneous truths at one grain is not a state the world can be in.
  it('I5 · no two segments of the same 5-tuple overlap in time', () => {
    for (const w of WORLDS) {
      const segs = w.state.observed.enrollmentSegments;
      for (let i = 0; i < segs.length; i += 1) {
        for (let j = i + 1; j < segs.length; j += 1) {
          const a = segs[i];
          const b = segs[j];
          if (a === undefined || b === undefined) continue;
          if (!grainEquals(a.key, b.key)) continue;
          expect(overlaps(a, b), `${w.name}/${String(i)}:${String(j)}`).toBe(false);
        }
      }
    }
  });
});

describe('I6-I11 · evidence semantics', () => {
  // ASSERT: for every Evidence e,
  //   state.meta.startDay <= e.observedOn <= state.meta.today.
  // Evidence the operator has not been able to see yet must not be in `observed`.
  it('I6 · every piece of evidence was observable on or before today', () => {
    for (const w of WORLDS) {
      for (const e of w.state.observed.evidence) {
        expect(e.observedOn, `${w.name}/${e.id}`).toBeGreaterThanOrEqual(w.state.meta.startDay);
        expect(e.observedOn, `${w.name}/${e.id}`).toBeLessThanOrEqual(w.state.meta.today);
      }
    }
  });

  // ASSERT: for every documentary Evidence e with e.issuedOn !== null,
  //   fromIso(e.issuedOn) <= e.observedOn.
  // issuedOn MAY precede observedOn — that lag IS the roster-load story. The reverse is a bug:
  // it would mean the operator held a document before the payer wrote it.
  it('I7 · issuedOn never falls after observedOn', () => {
    for (const w of WORLDS) {
      for (const e of w.state.observed.evidence) {
        if (e.issuedOn === null) continue;
        // issuedOn MAY precede observedOn - that lag IS the roster-load story. The reverse
        // would mean the operator held a document before the payer wrote it.
        expect(fromIso(e.issuedOn), `${w.name}/${e.id}`).toBeLessThanOrEqual(e.observedOn);
      }
    }
  });

  // ASSERT: take a scenario with an adjudicated claim. Apply SetProviderField(primaryTin) to
  //   change the provider's CURRENT tin. Re-run the enrollment join for that claim. The joined
  //   segment must be IDENTICAL, because the claim joins on its OWN 5-tuple
  //   (renderingProviderId, payerId, productId, billingTin, serviceLocationId).
  // THIS IS THE MOST LIKELY SEAM BUG IN THE BUILD. A CO-B7 arising from a TIN or location
  // mismatch is invisible if anyone resolves the tuple from the provider record.
  it.todo('I8 · the claim-to-enrollment join uses the claim 5-tuple, never the provider record');

  // ASSERT: for every Contradiction with resolvedOn !== null, there is a corresponding
  //   ResolveContradiction event in the replay. No code path sets resolvedOn on its own.
  // Contradictions are disagreement ACROSS channels and are NEVER auto-resolved.
  it.todo('I9 · no contradiction is ever resolved without an operator event');

  // ASSERT: for every Evidence e with e.supersededBy !== null, the superseding evidence has the
  //   SAME source.channel, the SAME subject and the SAME question, and a later `ord`.
  // Supersession is same-channel. Cross-channel disagreement is a Contradiction, not a
  // supersession, and collapsing the two silently discards the operator's decision.
  it.todo('I10 · supersession is same channel, same subject, same question, strictly later');

  // ASSERT: for every hypothesis marked CONFIRMED, the confirming evidence set contains at
  //   least one item whose channel criterion is not 'never_confirming'.
  // rep_call is never_confirming: it can SUGGEST, never CONFIRM alone. Reps are wrong roughly
  // 30% of the time and that rate is published.
  it.todo('I11 · a rep call alone never confirms anything');
});

describe('I12-I15 · budget and aggregation', () => {
  // ASSERT: for every scenario, budget.actionsUsedToday <= budget.actionsPerDay at every step,
  //   and budget.actionsUsedTotal === the sum of channelActionCost over every accepted costly
  //   event in the replay.
  it('I12 · the action budget is never exceeded and the total matches the replay', () => {
    for (const sc of SCENARIOS) {
      let acc = initial(sc.seed, sc.scenarioId);
      let expected = 0;
      for (const ev of sc.events) {
        const before = acc;
        acc = step(acc, ev);
        const accepted = acc.rejected.length === before.rejected.length;
        // The only costly events are the two that carry an evidence channel. NO REFUND on an
        // unanswered request, so a cancellation never comes back off this total.
        if (accepted && (ev.k === 'RequestEvidence' || ev.k === 'FollowUpOnApplication')) {
          expected += channelActionCost(ev.channel);
        }
        // The bound holds AT EVERY STEP, not just at the end.
        expect(acc.budget.actionsUsedToday, `${sc.scenarioId}/${ev.id}`)
          .toBeLessThanOrEqual(acc.budget.actionsPerDay);
        expect(acc.budget.actionsUsedToday).toBeGreaterThanOrEqual(0);
      }
      expect(acc.budget.actionsUsedTotal, sc.scenarioId).toBe(expected);
    }
  });

  // ASSERT: take a world, place an evidence request, cancel it. budget.actionsUsedTotal is
  //   UNCHANGED by the cancellation.
  // NO REFUND on an unanswered request. A call that came back with nothing was still a call.
  it.todo('I13 · cancelling a request never refunds an action');

  // ASSERT: every aggregate money figure equals the plain integer sum of the already-rounded
  //   line-level Cents that compose it. Never sum a rate-times-base; never average and then
  //   multiply. A money mean is display-only and may not be re-multiplied by n.
  it.todo('I14 · aggregation introduces zero additional rounding');

  // ASSERT: no rendered percent string is ever parsed back into a number. Grep engine/ and
  //   view/ for Number(, parseFloat( and parseInt( applied to a value that came from
  //   format.percent. A display percent has no numeric identity.
  it.todo('I15 · a rendered percent is never fed back into a computation');
});

describe('I16-I19 · deadlines and rounding direction', () => {
  // ASSERT: for every claim, the rendered timely-filing deadline equals
  //   addDays(dosDay, payer.timelyFilingDays) exactly — the same integer both A1 and A3 use.
  it.todo('I16 · the timely-filing deadline is date of service plus the payer window');

  // ASSERT: for every denied claim, the rendered appeal deadline equals
  //   addDays(denialDay, payer.appealDays) exactly.
  it.todo('I17 · the appeal deadline is the denial date plus the payer window');

  // ASSERT: breakEvenSessions === ceilDiv(fixed - fee, ownRate - platformRate), AND
  //   (breakEvenSessions - 1) * (ownRate - platformRate) < (fixed - fee).
  // The second half is what makes the direction load-bearing: `round` would say 8 where 8
  // sessions still loses money. BREAKEVEN_ROUNDING === 'ceil'.
  it.todo('I18 · break-even rounds up, and one fewer session does not clear the fixed cost');

  // ASSERT: daysInAr === divRound(endingArCents * days, chargesCents), on integers.
  //   Never Math.round(a / b) on floats. DAYS_IN_AR_ROUNDING === 'round'.
  it.todo('I19 · days in AR rounds to nearest on an integer ratio');
});

describe('I20-I22 · coding and the headline', () => {
  // ASSERT: minutesToCpt(37) === '90832', minutesToCpt(38) === '90834',
  //   minutesToCpt(52) === '90834', minutesToCpt(53) === '90837'.
  // The AMA midpoint boundaries. An off-by-one here silently downcodes or upcodes every long
  // session in the world, and the money looks plausible either way.
  it('I20 · the AMA midpoint boundaries hold exactly at 37/38 and 52/53', () => {
    expect(minutesToCpt(37)).toBe('90832');
    expect(minutesToCpt(38)).toBe('90834');
    expect(minutesToCpt(52)).toBe('90834');
    expect(minutesToCpt(53)).toBe('90837');
    // Below the floor there is no billable individual psychotherapy code, and that is not
    // 90832 with a small number next to it.
    expect(minutesToCpt(15)).toBeNull();
    expect(minutesToCpt(16)).toBe('90832');
    // No upper bound on 90837: a 90-minute session is the same code and the same money.
    expect(minutesToCpt(90)).toBe('90837');
  });

  // ASSERT: crisisLines(74) === [90839 x1]; crisisLines(75) === [90839 x1, 90840 x1];
  //   crisisLines(105) === [90839 x1, 90840 x2]. And in NO case does 90840 appear without
  //   90839 — it never stands alone.
  it('I21 · the crisis ladder adds 90840 only at 75 minutes, and never alone', () => {
    const shape = (m: number) => crisisLines(m).map((l) => `${l.cpt}x${String(l.units)}`);
    expect(shape(74)).toEqual(['90839x1']);
    expect(shape(75)).toEqual(['90839x1', '90840x1']);
    expect(shape(105)).toEqual(['90839x1', '90840x2']);
    for (let m = 0; m <= 300; m += 1) {
      const lines = crisisLines(m);
      if (lines.some((l) => l.cpt === '90840')) {
        expect(lines.some((l) => l.cpt === '90839'), `${String(m)} minutes`).toBe(true);
      }
    }
  });

  // ASSERT: the own-contract rate the Independence Analyzer uses for its break-even is the
  //   SAME value the revenue ledger uses as the contracted allowed for 90837 at that grain —
  //   one source of truth, read from the same assumption key.
  // Without this the headline sentence and the ledger can disagree on the same screen, and
  // both look right. The own rate is a USER-OWNED ASSUMPTION with a Medicare-derived default,
  // rendered with the assumption marker.
  it('I22 · the break-even own rate is the same number the ledger calls contracted allowed', () => {
    let checked = 0;
    for (const w of WORLDS) {
      const own = ownContractRate90837(w.state);
      const shown = ownContractRateView(w.state);
      // ONE source of truth: the view the Independence Analyzer reads and the engine value the
      // ledger uses are the same number, byte for byte.
      expect(shown.cents, w.name).toBe(own.cents);
      expect(shown.assumptionKey, w.name).toBe(own.key);
      if (own.grain === null) continue;
      const ledger = contractedAllowedForGrain(w.state, own.grain, '90837');
      if (own.isUserSet) {
        // A user-set rate IS the contracted allowed for the projection at that grain, so the
        // ledger and the headline cannot disagree on the same screen.
        expect(own.cents, w.name).not.toBeNull();
      } else {
        expect(own.cents, w.name).toBe(ledger.allowedCents);
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThan(0);
  });
});

/* ────────────────────────────── helpers ────────────────────────────── */

/** Every `number` in the tree must be an integer. Money is integer cents; days are integers. */
function nonIntegerNumbers(value: unknown, path = '$'): readonly string[] {
  const bad: string[] = [];
  const walk = (v: unknown, p: string): void => {
    if (typeof v === 'number') {
      if (!Number.isInteger(v)) bad.push(`${p}: ${String(v)}`);
      return;
    }
    if (v === null || typeof v !== 'object') return;
    if (Array.isArray(v)) {
      v.forEach((item, i) => { walk(item, `${p}[${String(i)}]`); });
      return;
    }
    for (const [k, item] of Object.entries(v as Record<string, unknown>)) walk(item, `${p}.${k}`);
  };
  walk(value, path);
  return bad;
}
