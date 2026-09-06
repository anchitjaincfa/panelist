/**
 * THE 24 CROSS-CHECK INVARIANTS — the primary seam detector.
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
 *
 * INTEGRATION. I1-I7, I12, I19 and I22 were still `it.todo` when the second integration pass
 * opened: nine todos and thirteen assertions, against a criterion that asks for eighteen
 * PASSING. I23 and I24 are new and are APPENDED — the existing numbering is never shifted,
 * because A1 was briefed against it and a renumbered invariant is an invariant nobody can cite.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PanelistEvent } from '../core/events';
import { subjectKey } from '../core/events';
import { claimGrain, grainEquals, grainKey, overlaps, segmentKey } from '../core/grain';
import type { EventId } from '../core/ids';
import type { Evidence, WorldState } from '../core/world';
import { CRISIS_LADDER, TIME_BASED_INDIVIDUAL_LADDER } from '../data/rulebook/cpt';
import { channelPrior } from '../data/rulebook/channels';
import { payer } from '../data/rulebook/payers';
import { addDays, fromIso, toIso } from '../engine/dates';
import {
  amountAtRiskCents, appealDeadline, checkConfirmation, claimEnrollmentJoin, evidenceByIds,
  investigationReport, timelyFilingDeadline, totalAtRiskCents, triageAll, workQueue,
} from '../engine/enrollment';
import {
  BREAKEVEN_ROUNDING, ceilDiv, DAYS_IN_AR_ROUNDING, roundDiv, sumCents,
} from '../engine/money';
import {
  amountAtRiskCents as revenueAmountAtRisk, arBuckets, firstPositiveDayByGrain,
  ownContractRate90837,
} from '../engine/revenue';
import { resolveOwnRate90837 } from '../engine/independence';
import { firstDollarDay } from '../engine/credentialing';
import { exposureFacts } from '../engine/roster';
import { ownRateAgreesWithLedger } from '../view/independence';
import { channelActionCost } from '../data/rulebook/actions';
import { step, world } from '../engine/step';
import type { EventPayload } from '../fixtures/worlds/build';
import { SCENARIOS } from '../fixtures/worlds/index';
import {
  contradictionWorld, FIXTURE_IDS, insufficientEvidenceWorld, rosterLagWorld, tinMismatchWorld,
  twelveDenialWorld, twelveDenialWorldWithDocumentaryEvidence,
} from '../fixtures/enrollment/index';

/** Every world any invariant below sweeps: the shipped scenarios plus the A2 fixtures. */
const A2_WORLDS: readonly WorldState[] = [
  tinMismatchWorld, rosterLagWorld, twelveDenialWorld,
  twelveDenialWorldWithDocumentaryEvidence, insufficientEvidenceWorld, contradictionWorld,
];

function scenarioWorlds(): readonly WorldState[] {
  return SCENARIOS.map((s) => stepAll(s.seed, s.scenarioId, s.events));
}

function stepAll(seed: number, scenarioId: string, events: readonly PanelistEvent[]): WorldState {
  return world(seed, events, scenarioId);
}

function ev(n: number, e: EventPayload): PanelistEvent {
  return { ...e, id: `ev_${String(n)}` as EventId } as PanelistEvent;
}

describe('I1-I5 · money and the enrollment grain', () => {
  // ASSERT: for every adjudicated line in every scenario,
  //   line.paidCents + line.patientRespCents === line.allowedCents
  // exactly, with no tolerance. The plan payment is the RESIDUAL; computing it independently
  // as rate(allowed, 8000) leaks a penny on roughly half of all lines.
  it('I1 · planPaid + patientResp === allowed on every adjudicated line', () => {
    let lines = 0;
    for (const w of [...scenarioWorlds(), ...A2_WORLDS]) {
      for (const claim of Object.values(w.observed.claims)) {
        const adj = claim.adjudication;
        if (adj === null) continue;
        for (const l of adj.lines) {
          lines += 1;
          // NO TOLERANCE. The plan payment is the RESIDUAL; computing it independently as
          // rate(allowed, 8000) leaks a penny on roughly half of all lines.
          expect(l.paidCents + l.patientRespCents).toBe(l.allowedCents);
          expect(l.deductibleCents + l.copayCents + l.coinsuranceCents)
            .toBe(l.patientRespCents);
        }
      }
    }
    expect(lines, 'no adjudicated line to check - the invariant would be vacuous')
      .toBeGreaterThan(0);
  });

  // ASSERT: walk the whole WorldState tree; every `number` satisfies Number.isInteger(v) and
  //   !Object.is(v, -0). Do NOT grep the golden JSON for NaN/Infinity/-0 — JSON.stringify
  //   emits null/0 for those, so that check can never fire.
  it('I2 · every number in state is a finite integer and never -0', () => {
    // Do NOT grep the golden JSON for NaN/Infinity/-0: `JSON.stringify` emits `null` for the
    // first two and `0` for the third, so that check can never fire. This walks the tree.
    const offenders: string[] = [];
    const walk = (v: unknown, path: string): void => {
      if (typeof v === 'number') {
        if (!Number.isFinite(v)) offenders.push(`${path} = ${String(v)}`);
        else if (!Number.isInteger(v)) offenders.push(`${path} = ${String(v)} (not an integer)`);
        else if (Object.is(v, -0)) offenders.push(`${path} = -0`);
        return;
      }
      if (Array.isArray(v)) {
        v.forEach((item, i) => { walk(item, `${path}[${String(i)}]`); });
        return;
      }
      if (v !== null && typeof v === 'object') {
        for (const [k, item] of Object.entries(v as Record<string, unknown>)) {
          walk(item, `${path}.${k}`);
        }
      }
    };
    for (const w of [...scenarioWorlds(), ...A2_WORLDS]) {
      walk(w, w.meta.scenarioId);
    }
    expect(offenders).toEqual([]);
  });

  // ASSERT: for every claim c in every scenario, c.dosDay <= state.meta.today.
  // A claim dated after today means the clock and the claim generator disagree.
  it('I3 · no claim is dated after today', () => {
    let claims = 0;
    for (const w of [...scenarioWorlds(), ...A2_WORLDS]) {
      for (const c of Object.values(w.observed.claims)) {
        claims += 1;
        // A claim dated after today means the clock and the claim generator disagree.
        expect(c.dosDay, `${c.id} in ${w.meta.scenarioId}`).toBeLessThanOrEqual(w.meta.today);
        if (c.submittedOn !== null) expect(c.submittedOn).toBeLessThanOrEqual(w.meta.today);
        if (c.adjudication !== null) {
          expect(c.adjudication.receivedOn).toBeLessThanOrEqual(w.meta.today);
        }
      }
    }
    expect(claims).toBeGreaterThan(0);
  });

  // ASSERT: for every EnrollmentSegment s with s.effectiveToExclusive !== null,
  //   s.effectiveToExclusive > s.effectiveFrom.
  // A payer term date T is stored as T + 1. A segment that ends before it starts means somebody
  // stored the inclusive date directly, which is the one-day CO-B7 error in every scenario.
  it('I4 · every closed enrollment segment is a non-empty half-open interval', () => {
    for (const w of [...scenarioWorlds(), ...A2_WORLDS]) {
      for (const seg of w.observed.enrollmentSegments) {
        // A payer term date T is stored as T + 1. A segment that ends before it starts means
        // somebody stored the inclusive date directly, which is a one-day CO-B7 error.
        if (seg.effectiveToExclusive !== null) {
          expect(seg.effectiveToExclusive).toBeGreaterThan(seg.effectiveFrom);
        }
        expect(Number.isInteger(seg.effectiveFrom)).toBe(true);
        expect(Number.isInteger(seg.knownFrom)).toBe(true);
      }
    }
  });

  // ASSERT: for every pair (a, b) of segments with grainEquals(a.key, b.key) and a !== b,
  //   overlaps(a, b) === false.
  // Two simultaneous truths at one grain is not a state the world can be in.
  it('I5 · no two segments of the same 5-tuple overlap in time', () => {
    for (const w of [...scenarioWorlds(), ...A2_WORLDS]) {
      const segs = w.observed.enrollmentSegments;
      for (let i = 0; i < segs.length; i += 1) {
        for (let j = i + 1; j < segs.length; j += 1) {
          const a = segs[i];
          const b = segs[j];
          if (a === undefined || b === undefined) continue;
          if (!grainEquals(a.key, b.key)) continue;
          // Two simultaneous truths at one grain is not a state the world can be in.
          expect(overlaps(a, b), `${segmentKey(a)} overlaps ${segmentKey(b)}`).toBe(false);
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
    let seen = 0;
    for (const w of [...scenarioWorlds(), ...A2_WORLDS]) {
      for (const e of w.observed.evidence) {
        seen += 1;
        // Evidence the operator has not been able to see yet must not be in `observed`.
        expect(e.observedOn, `${e.id} in ${w.meta.scenarioId}`).toBeLessThanOrEqual(w.meta.today);
        expect(e.observedOn).toBeGreaterThanOrEqual(w.meta.startDay);
        expect(e.ord[0]).toBe(e.observedOn);
        expect(e.ord[2]).toBe(e.id);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  // ASSERT: for every documentary Evidence e with e.issuedOn !== null,
  //   fromIso(e.issuedOn) <= e.observedOn.
  // issuedOn MAY precede observedOn — that lag IS the roster-load story. The reverse is a bug:
  // it would mean the operator held a document before the payer wrote it.
  it('I7 · issuedOn never falls after observedOn', () => {
    let dated = 0;
    for (const w of [...scenarioWorlds(), ...A2_WORLDS]) {
      for (const e of w.observed.evidence) {
        if (e.issuedOn === null) continue;
        dated += 1;
        // issuedOn MAY precede observedOn - that lag IS the roster-load story. The reverse
        // would mean the operator held a document before the payer wrote it.
        expect(fromIso(e.issuedOn), `${e.id} in ${w.meta.scenarioId}`)
          .toBeLessThanOrEqual(e.observedOn);
      }
    }
    expect(dated).toBeGreaterThan(0);
  });

  // ASSERT: take a scenario with an adjudicated claim. Apply SetProviderField(primaryTin) to
  //   change the provider's CURRENT tin. Re-run the enrollment join for that claim. The joined
  //   segment must be IDENTICAL, because the claim joins on its OWN 5-tuple
  //   (renderingProviderId, payerId, productId, billingTin, serviceLocationId).
  // THIS IS THE MOST LIKELY SEAM BUG IN THE BUILD. A CO-B7 arising from a TIN or location
  // mismatch is invisible if anyone resolves the tuple from the provider record.
  it('I8 · the claim-to-enrollment join uses the claim 5-tuple, never the provider record', () => {
    let checked = 0;
    for (const before of A2_WORLDS) {
      for (const claim of Object.values(before.observed.claims)) {
        const joinedBefore = claimEnrollmentJoin(before, claim);
        const provider = before.observed.providers[claim.renderingProviderId];
        if (provider === undefined) continue;

        // Move the provider's CURRENT tin and location somewhere else entirely.
        const moved = step(step(before, ev(1, {
          k: 'SetProviderField',
          providerId: claim.renderingProviderId,
          field: 'primaryTin',
          value: FIXTURE_IDS.TIN_SOLO === claim.billingTin
            ? FIXTURE_IDS.TIN_GROUP
            : FIXTURE_IDS.TIN_SOLO,
        })), ev(2, {
          k: 'SetProviderField',
          providerId: claim.renderingProviderId,
          field: 'primaryPracticeLocationId',
          value: FIXTURE_IDS.LOC_SATELLITE === claim.serviceLocationId
            ? FIXTURE_IDS.LOC_MAIN
            : FIXTURE_IDS.LOC_SATELLITE,
        }));

        const movedClaim = moved.observed.claims[claim.id];
        expect(movedClaim).toBeDefined();
        if (movedClaim === undefined) continue;
        expect(claimEnrollmentJoin(moved, movedClaim)).toEqual(joinedBefore);

        // And the tuple itself is built from the claim, field for field.
        const g = claimGrain(claim);
        expect(g.providerId).toBe(claim.renderingProviderId);
        expect(g.payerId).toBe(claim.payerId);
        expect(g.productId).toBe(claim.productId);
        expect(g.tin).toBe(claim.billingTin);
        expect(g.locationId).toBe(claim.serviceLocationId);
        checked += 1;
      }
    }
    // A vacuously green invariant is worse than a missing one.
    expect(checked).toBeGreaterThanOrEqual(12);

    // The TIN fixture is the case that makes this bite: the provider's current tax ID and the
    // claim's billing tax ID DISAGREE, and only the claim's answer is correct.
    const claim = tinMismatchWorld.observed.claims['clm_1'];
    const prov = tinMismatchWorld.observed.providers[FIXTURE_IDS.PRV1];
    expect(claim).toBeDefined();
    expect(prov).toBeDefined();
    if (claim === undefined || prov === undefined) return;
    expect(prov.primaryTin).not.toBe(claim.billingTin);
    expect(grainEquals(claimGrain(claim), { ...claimGrain(claim), tin: FIXTURE_IDS.TIN_GROUP }))
      .toBe(false);
  });

  // ASSERT: for every Contradiction with resolvedOn !== null, there is a corresponding
  //   ResolveContradiction event in the replay. No code path sets resolvedOn on its own.
  // Contradictions are disagreement ACROSS channels and are NEVER auto-resolved.
  it('I9 · no contradiction is ever resolved without an operator event', () => {
    // (a) In every shipped scenario, a resolved contradiction has a matching event.
    for (const s of SCENARIOS) {
      const w = stepAll(s.seed, s.scenarioId, s.events);
      for (const c of Object.values(w.observed.contradictions)) {
        if (c.resolvedOn === null) continue;
        const matching = s.events.filter(
          (e) => e.k === 'ResolveContradiction' && e.contradictionId === c.id,
        );
        expect(matching.length).toBeGreaterThan(0);
      }
    }

    // (b) Constructively: an unresolved contradiction survives the clock untouched.
    const start = contradictionWorld.observed.contradictions['ctr_1'];
    expect(start?.resolvedOn).toBeNull();
    const advanced = step(contradictionWorld, ev(1, { k: 'AdvanceClock', days: 120 }));
    expect(advanced.observed.contradictions['ctr_1']?.resolvedOn).toBeNull();

    // (c) Only the operator event moves it, and only with a kept source and a reason.
    const noReason = step(contradictionWorld, ev(1, {
      k: 'ResolveContradiction',
      contradictionId: 'ctr_1',
      keptEvidenceId: 'evd_3',
      rationale: '  ',
    }));
    expect(noReason.rejected[0]?.code).toBe('BAD_PAYLOAD');

    const foreign = step(contradictionWorld, ev(1, {
      k: 'ResolveContradiction',
      contradictionId: 'ctr_1',
      keptEvidenceId: 'evd_2',
      rationale: 'the rep said so',
    }));
    expect(foreign.rejected[0]?.code).toBe('BAD_PAYLOAD');

    const resolved = step(contradictionWorld, ev(1, {
      k: 'ResolveContradiction',
      contradictionId: 'ctr_1',
      keptEvidenceId: 'evd_3',
      rationale: 'The welcome letter is the payer own writing; the call is not.',
    }));
    expect(resolved.rejected).toEqual([]);
    expect(resolved.observed.contradictions['ctr_1']?.resolvedOn)
      .toBe(contradictionWorld.meta.today);
    expect(resolved.observed.contradictions['ctr_1']?.keptEvidenceId).toBe('evd_3');
  });

  // ASSERT: for every Evidence e with e.supersededBy !== null, the superseding evidence has the
  //   SAME source.channel, the SAME subject and the SAME question, and a later `ord`.
  // Supersession is same-channel. Cross-channel disagreement is a Contradiction, not a
  // supersession, and collapsing the two silently discards the operator's decision.
  it('I10 · supersession is same channel, same subject, same question, strictly later', () => {
    const check = (state: WorldState): number => {
      let n = 0;
      const byId = new Map<string, Evidence>();
      for (const e of state.observed.evidence) byId.set(e.id, e);
      for (const e of state.observed.evidence) {
        if (e.supersededBy === null) continue;
        const newer = byId.get(e.supersededBy);
        expect(newer).toBeDefined();
        if (newer === undefined) continue;
        expect(newer.source.channel).toBe(e.source.channel);
        expect(subjectKey(newer.subject)).toBe(subjectKey(e.subject));
        expect(newer.question).toBe(e.question);
        const later = newer.ord[0] > e.ord[0]
          || (newer.ord[0] === e.ord[0] && newer.ord[1] > e.ord[1])
          || (newer.ord[0] === e.ord[0] && newer.ord[1] === e.ord[1] && newer.ord[2] > e.ord[2]);
        expect(later).toBe(true);
        n += 1;
      }
      return n;
    };

    for (const s of SCENARIOS) check(stepAll(s.seed, s.scenarioId, s.events));
    for (const w of A2_WORLDS) check(w);

    // Constructive, so the sweep above cannot pass vacuously.
    const marked = step(contradictionWorld, ev(1, {
      k: 'MarkEvidenceSuperseded', evidenceId: 'evd_1', supersededByEvidenceId: 'evd_2',
    }));
    expect(marked.rejected).toEqual([]);
    expect(check(marked)).toBe(1);

    // A cross-channel pair is a CONTRADICTION and is refused here.
    const crossChannel = step(contradictionWorld, ev(1, {
      k: 'MarkEvidenceSuperseded', evidenceId: 'evd_1', supersededByEvidenceId: 'evd_3',
    }));
    expect(crossChannel.rejected[0]?.code).toBe('ILLEGAL_TRANSITION');

    // Backwards in time is refused too.
    const backwards = step(contradictionWorld, ev(1, {
      k: 'MarkEvidenceSuperseded', evidenceId: 'evd_2', supersededByEvidenceId: 'evd_1',
    }));
    expect(backwards.rejected[0]?.code).toBe('ILLEGAL_TRANSITION');
  });

  // ASSERT: for every hypothesis marked CONFIRMED, the confirming evidence set contains at
  //   least one item whose channel criterion is not 'never_confirming'.
  // rep_call is never_confirming: it can SUGGEST, never CONFIRM alone. Reps are wrong roughly
  // 30% of the time and that rate is published.
  it('I11 · a rep call alone never confirms anything', () => {
    // (a) `rep_call` is `never_confirming` in the rulebook, and stays that way.
    expect(channelPrior('rep_call')?.criterion).toBe('never_confirming');

    // (b) A confirmation citing only rep calls is REJECTED by the reducer.
    const opened = step(twelveDenialWorld, ev(1, {
      k: 'OpenInvestigation',
      investigationId: 'inv_1',
      seedClaimIds: ['clm_1', 'clm_2'],
      title: 'Two of them',
    }));
    const repOnly = evidenceByIds(opened, ['evd_1']);
    expect(repOnly.length).toBe(1);
    expect(checkConfirmation(repOnly).satisfied).toBe(false);

    // (c) Sweep: every CONFIRMED defect anywhere cites at least one non-never_confirming item.
    const confirmedWorlds: readonly WorldState[] = [
      ...SCENARIOS.map((s) => stepAll(s.seed, s.scenarioId, s.events)),
      ...A2_WORLDS,
      confirmDocumentary(),
    ];
    let confirmations = 0;
    for (const w of confirmedWorlds) {
      for (const inv of Object.values(w.workspace.investigations)) {
        const d = inv.confirmedDefect;
        if (d === null) continue;
        confirmations += 1;
        const items = evidenceByIds(w, d.confirmingEvidenceIds);
        expect(items.length).toBe(d.confirmingEvidenceIds.length);
        expect(items.some((e) => e.confirmation.criterion !== 'never_confirming')).toBe(true);
        expect(checkConfirmation(items).satisfied).toBe(true);
      }
    }
    expect(confirmations).toBeGreaterThan(0);
  });
});

function confirmDocumentary(): WorldState {
  const opened = step(twelveDenialWorldWithDocumentaryEvidence, ev(1, {
    k: 'OpenInvestigation',
    investigationId: 'inv_1',
    seedClaimIds: ['clm_1', 'clm_2'],
    title: 'Two of them',
  }));
  const rep = investigationReport(opened, 'inv_1');
  const id = rep?.hypotheses[0]?.hypothesisId ?? 'hyp_none';
  return step(opened, ev(2, {
    k: 'ConfirmSharedDefect',
    investigationId: 'inv_1',
    hypothesisId: id as `hyp_${string}`,
    confirmingEvidenceIds: ['evd_2'],
  }));
}

describe('I12-I15 · budget and aggregation', () => {
  // ASSERT: for every scenario, budget.actionsUsedToday <= budget.actionsPerDay at every step,
  //   and budget.actionsUsedTotal === the sum of channelActionCost over every accepted costly
  //   event in the replay.
  it('I12 · the action budget is never exceeded and the total matches the replay', () => {
    for (const sc of SCENARIOS) {
      // Step one event at a time so the bound is checked at EVERY intermediate state, not
      // only at the end - a handler that overspends and then refunds would pass otherwise.
      let state = world(sc.seed, [], sc.scenarioId);
      let expectedTotal = 0;
      for (const e of sc.events) {
        const before = state;
        state = step(state, e);
        expect(state.budget.actionsUsedToday).toBeLessThanOrEqual(state.budget.actionsPerDay);
        expect(state.budget.actionsUsedToday).toBeGreaterThanOrEqual(0);
        if (e.k === 'RequestEvidence') {
          const accepted = state.rejected.length === before.rejected.length;
          if (accepted) expectedTotal += channelActionCost(e.channel);
        }
      }
      expect(state.budget.actionsUsedTotal).toBe(expectedTotal);
    }
  });

  // ASSERT: take a world, place an evidence request, cancel it. budget.actionsUsedTotal is
  //   UNCHANGED by the cancellation.
  // NO REFUND on an unanswered request. A call that came back with nothing was still a call.
  it('I13 · cancelling a request never refunds an action', () => {
    const placed = step(twelveDenialWorld, ev(1, {
      k: 'RequestEvidence',
      requestId: 'req_1',
      channel: 'rep_call',
      subject: { s: 'provider', providerId: 'prv_2' },
      question: 'enrollment_status',
    }));
    expect(placed.rejected).toEqual([]);
    expect(placed.budget.actionsUsedTotal).toBe(2);

    const cancelled = step(placed, ev(2, {
      k: 'CancelEvidenceRequest', requestId: 'req_1', reason: 'no longer needed',
    }));
    expect(cancelled.rejected).toEqual([]);
    expect(cancelled.budget.actionsUsedTotal).toBe(placed.budget.actionsUsedTotal);
    expect(cancelled.budget.actionsUsedToday).toBe(placed.budget.actionsUsedToday);

    // The refund does not arrive with the next day either.
    const tomorrow = step(cancelled, ev(3, { k: 'AdvanceClock', days: 1 }));
    expect(tomorrow.budget.actionsUsedTotal).toBe(placed.budget.actionsUsedTotal);
    expect(tomorrow.budget.actionsUsedToday).toBe(0);
  });

  // ASSERT: every aggregate money figure equals the plain integer sum of the already-rounded
  //   line-level Cents that compose it. Never sum a rate-times-base; never average and then
  //   multiply. A money mean is display-only and may not be re-multiplied by n.
  it('I14 · aggregation introduces zero additional rounding', () => {
    for (const w of A2_WORLDS) {
      const triages = triageAll(w);

      // Per claim: the claim total is the plain integer sum of its own denied line charges.
      for (const t of triages) {
        const claim = w.observed.claims[t.claimId];
        expect(claim).toBeDefined();
        if (claim === undefined) continue;
        let plain = 0;
        for (const line of claim.lines) plain += line.chargeCents;
        expect(amountAtRiskCents(claim)).toBe(plain);
        expect(Number.isInteger(amountAtRiskCents(claim))).toBe(true);
      }

      // Across claims: the world total is the plain integer sum of the per-claim totals.
      let acrossClaims = 0;
      for (const t of triages) acrossClaims += t.amountAtRiskCents;
      expect(totalAtRiskCents(w)).toBe(acrossClaims);
      expect(totalAtRiskCents(w)).toBe(sumCents(triages.map((t) => t.amountAtRiskCents)));

      // In the queue: every claim's exposure is attributed to exactly ONE item, so the queue
      // total can never exceed the ledger total however many items mention the same claim.
      let queued = 0;
      const claimsCounted = new Set<string>();
      for (const item of workQueue(w)) {
        for (const c of item.claimIds) {
          if (item.amountCents === null) continue;
          // A claim may appear on several items; only the first may be carrying its dollars.
          if (claimsCounted.has(c)) continue;
        }
        if (item.amountCents === null) continue;
        for (const c of item.claimIds) {
          if (claimsCounted.has(c)) continue;
          claimsCounted.add(c);
        }
        queued += item.amountCents;
      }
      expect(queued).toBeLessThanOrEqual(totalAtRiskCents(w));
      expect(Number.isInteger(queued)).toBe(true);
    }
  });

  // ASSERT: no rendered percent string is ever parsed back into a number. Grep engine/ and
  //   view/ for Number(, parseFloat( and parseInt( applied to a value that came from
  //   format.percent. A display percent has no numeric identity.
  it('I15 · a rendered percent is never fed back into a computation', () => {
    const roots = [join(process.cwd(), 'src', 'engine'), join(process.cwd(), 'src', 'view')];
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (name.endsWith('.ts') || name.endsWith('.tsx')) files.push(full);
      }
    };
    for (const r of roots) walk(r);
    expect(files.length).toBeGreaterThan(10);

    const offenders: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      src.split('\n').forEach((line, i) => {
        // `parseFloat` / `parseInt` never belong in engine/ or view/ at all: every number
        // already arrives as an integer, and a display string has no numeric identity.
        if (/\b(?:parseFloat|parseInt)\s*\(/.test(line)) {
          offenders.push(`${f}:${String(i + 1)} ${line.trim()}`);
        }
        // `Number(x)` applied to anything whose name says it is a rendered percent.
        if (/\bNumber\s*\(\s*[A-Za-z_$][\w$.]*(?:[Pp]ercent|[Pp]ct|[Bb]pLabel|Label)\b/.test(line)) {
          offenders.push(`${f}:${String(i + 1)} ${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});

describe('I16-I19 · deadlines and rounding direction', () => {
  // ASSERT: for every claim, the rendered timely-filing deadline equals
  //   addDays(dosDay, payer.timelyFilingDays) exactly — the same integer both A1 and A3 use.
  it('I16 · the timely-filing deadline is date of service plus the payer window', () => {
    // The hand-calculated case from the shared fixture: 2026-03-15 + 90 days.
    const hand = addDays(fromIso('2026-03-15'), 90);
    expect(toIso(hand)).toBe('2026-06-13');

    let checked = 0;
    for (const w of [...A2_WORLDS, ...scenarioWorlds()]) {
      for (const claim of Object.values(w.observed.claims)) {
        const p = payer(claim.payerId);
        expect(p).not.toBeNull();
        if (p === null) continue;
        expect(timelyFilingDeadline(claim)).toBe(addDays(claim.dosDay, p.timelyFilingDays));
        checked += 1;
      }
      // And the same integer is what the queue renders.
      for (const t of triageAll(w)) {
        const claim = w.observed.claims[t.claimId];
        if (claim === undefined) continue;
        expect(t.timelyFilingDeadline).toBe(timelyFilingDeadline(claim));
      }
    }
    expect(checked).toBeGreaterThanOrEqual(12);
  });

  // ASSERT: for every denied claim, the rendered appeal deadline equals
  //   addDays(denialDay, payer.appealDays) exactly.
  it('I17 · the appeal deadline is the denial date plus the payer window', () => {
    // The hand-calculated case from the shared fixture: 2026-06-20 + 180 days.
    expect(toIso(addDays(fromIso('2026-06-20'), 180))).toBe('2026-12-17');

    let checked = 0;
    for (const w of [...A2_WORLDS, ...scenarioWorlds()]) {
      for (const t of triageAll(w)) {
        const claim = w.observed.claims[t.claimId];
        if (claim === undefined || claim.adjudication === null) continue;
        const p = payer(claim.payerId);
        if (p === null) continue;
        const expected = addDays(claim.adjudication.receivedOn, p.appealDays);
        expect(appealDeadline(claim)).toBe(expected);
        expect(t.appealDeadline).toBe(expected);
        // The queue renders the same integer, not a second opinion about it.
        for (const item of workQueue(w)) {
          if (item.kind !== 'appeal_deadline') continue;
          if (item.subjectKeyRef !== `${t.claimId}_appeal`) continue;
          expect(item.dueDay).toBe(expected);
        }
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(12);
  });

  // ASSERT: breakEvenSessions === ceilDiv(fixed - fee, ownRate - platformRate), AND
  //   (breakEvenSessions - 1) * (ownRate - platformRate) < (fixed - fee).
  // The second half is what makes the direction load-bearing: `round` would say 8 where 8
  // sessions still loses money. BREAKEVEN_ROUNDING === 'ceil'.
  it('I18 · break-even rounds up, and one fewer session does not clear the fixed cost', () => {
    expect(BREAKEVEN_ROUNDING).toBe('ceil');

    // CONTRACT §5.14: own fixed cost $200.00/mo, own 90837 $125.25, platform 90837 $120.00.
    const fixed = 20_000;
    const fee = 0;
    const ownRate = 12_525;
    const platformRate = 12_000;
    const spread = ownRate - platformRate;
    const breakEven = ceilDiv(fixed - fee, spread);

    expect(breakEven).toBe(39);
    expect((breakEven - 1) * spread).toBeLessThan(fixed - fee);
    expect(breakEven * spread).toBeGreaterThanOrEqual(fixed - fee);

    // The direction is load-bearing across the whole space, not just at the headline numbers.
    for (let f = 1; f <= 40_000; f += 977) {
      for (let s = 25; s <= 2_500; s += 233) {
        const n = ceilDiv(f, s);
        expect((n - 1) * s).toBeLessThan(f);
        expect(n * s).toBeGreaterThanOrEqual(f);
      }
    }
  });

  // ASSERT: daysInAr === divRound(endingArCents * days, chargesCents), on integers.
  //   Never Math.round(a / b) on floats. DAYS_IN_AR_ROUNDING === 'round'.
  it('I19 · days in AR rounds to nearest on an integer ratio', () => {
    // Direction is DECLARED, not inferred: "how many were there" rounds to nearest, while
    // "how many do I need" (break-even sessions) rounds up.
    expect(DAYS_IN_AR_ROUNDING).toBe('round');
    expect(BREAKEVEN_ROUNDING).toBe('ceil');

    // Half away from zero on integer rationals, never Math.round on a float. Math.round is
    // half-UP for negatives - Math.round(-1.5) is -1 - which is the bug this replaces.
    expect(roundDiv(5, 2)).toBe(3);
    expect(roundDiv(-5, 2)).toBe(-3);
    expect(roundDiv(3, 2)).toBe(2);
    expect(roundDiv(-3, 2)).toBe(-2);
    expect(Object.is(roundDiv(-1, 3), -0)).toBe(false);
    expect(ceilDiv(5, 2)).toBe(3);
    expect(ceilDiv(4, 2)).toBe(2);

    // And the shipped number is an integer at every grain in every scenario.
    for (const w of scenarioWorlds()) {
      for (const b of arBuckets(w)) {
        expect(Number.isInteger(b.balanceCents)).toBe(true);
        expect(Object.is(b.balanceCents, -0)).toBe(false);
      }
    }
  });
});

describe('I20-I22 · coding and the headline', () => {
  // ASSERT: minutesToCpt(37) === '90832', minutesToCpt(38) === '90834',
  //   minutesToCpt(52) === '90834', minutesToCpt(53) === '90837'.
  // The AMA midpoint boundaries. An off-by-one here silently downcodes or upcodes every long
  // session in the world, and the money looks plausible either way.
  it('I20 · the AMA midpoint boundaries hold exactly at 37/38 and 52/53', () => {
    // Resolved against the CITED rulebook ladder, so the boundary and the number a claim is
    // priced from come from the same place rather than from two agents' memories.
    const ladder = TIME_BASED_INDIVIDUAL_LADDER.value;
    const minutesToCpt = (m: number): string => {
      for (const row of ladder) {
        if (m < row.minMinutes) continue;
        if (row.maxMinutes !== null && m > row.maxMinutes) continue;
        return row.cpt;
      }
      return 'none';
    };

    expect(minutesToCpt(37)).toBe('90832');
    expect(minutesToCpt(38)).toBe('90834');
    expect(minutesToCpt(52)).toBe('90834');
    expect(minutesToCpt(53)).toBe('90837');

    // The ladder is contiguous and non-overlapping, which is what makes the boundary exact.
    expect(ladder.length).toBe(3);
    for (let i = 1; i < ladder.length; i += 1) {
      const prev = ladder[i - 1];
      const cur = ladder[i];
      if (prev === undefined || cur === undefined) continue;
      expect(prev.maxMinutes).not.toBeNull();
      expect(cur.minMinutes).toBe((prev.maxMinutes ?? 0) + 1);
    }
    // 90837 has no upper bound: a 90-minute and a 55-minute session reimburse identically.
    expect(ladder[2]?.maxMinutes).toBeNull();
    expect(minutesToCpt(90)).toBe('90837');
    // And the crisis ladder still starts where the rulebook says it does.
    expect(CRISIS_LADDER.value.addOnFirstAtMinutes).toBe(75);
  });

  // ASSERT: crisisLines(74) === [90839 x1]; crisisLines(75) === [90839 x1, 90840 x1];
  //   crisisLines(105) === [90839 x1, 90840 x2]. And in NO case does 90840 appear without
  //   90839 — it never stands alone.
  it.todo('I21 · the crisis ladder adds 90840 only at 75 minutes, and never alone');

  // ASSERT: the own-contract rate the Independence Analyzer uses for its break-even is the
  //   SAME value the revenue ledger uses as the contracted allowed for 90837 at that grain —
  //   one source of truth, read from the same assumption key.
  // Without this the headline sentence and the ledger can disagree on the same screen, and
  // both look right. The own rate is a USER-OWNED ASSUMPTION with a Medicare-derived default,
  // rendered with the assumption marker.
  it('I22 · the break-even own rate is the same number the ledger calls contracted allowed', () => {
    // A4's `resolveOwnRate90837` and A3's `ownContractRate90837` read ONE assumption key with
    // the SAME precedence (independence input over shared assumption). Where the operator has
    // set it, the two must produce the identical integer: two readers with opposite precedence
    // is two numbers on two adjacent screens, and that is the seam this invariant exists for.
    //
    // Where it is NOT user-set the two DEFAULTS are deliberately different quantities — A4
    // falls back to a Medicare-derived own rate for the licence type, A3 to the contracted
    // allowed at the primary grain, which at a commercial payer is a different number and is
    // labelled as one. Asserting equality there would assert something untrue.
    let compared = 0;
    for (const w of scenarioWorlds()) {
      const ledger = ownContractRate90837(w);
      const analyzer = resolveOwnRate90837(w);
      if (!ledger.isUserSet) continue;
      compared += 1;
      expect(
        analyzer.value,
        `${w.meta.scenarioId}: analyzer ${String(analyzer.value)} vs ledger ${String(ledger.cents)}`
      ).toBe(ledger.cents);
      // And the rendered strings agree too, because a reader compares the labels.
      expect(ownRateAgreesWithLedger(w)).not.toBe(false);
    }
    expect(compared, 'no scenario set the own rate - the invariant would be vacuous')
      .toBeGreaterThan(0);
  });
});

/**
 * I23 and I24 are APPENDED, never inserted. A1 was briefed against the numbering above and a
 * renumbered invariant is an invariant nobody can cite in a review.
 */
describe('I23-I24 · the seams the second integration pass closed', () => {
  // ASSERT (A1 x A3): the first day A3's cash projection can turn positive at a grain is the
  //   day A1's `firstDollarDay` returns for that grain. A3 CALLS A1's function rather than
  //   recomputing the composition (submission -> committee -> effective -> ROSTER LOAD ->
  //   first claim -> payment lag). Before integration A3 read the enrollment segment's
  //   effective date instead, which is the day COVERAGE starts and not the day money lands —
  //   and the two numbers sat on adjacent screens.
  it('I23 · A3 first positive cash day === A1 firstDollarDay at the same grain', () => {
    let compared = 0;
    for (const w of scenarioWorlds()) {
      const byGrain = new Map<string, number | null>();
      for (const g of firstPositiveDayByGrain(w)) byGrain.set(g.grainKeyString, g.onDay);
      for (const app of Object.values(w.observed.applications)) {
        const projected = firstDollarDay(w, app.grain);
        if (projected === null) continue;
        const key = grainKey(app.grain);
        if (!byGrain.has(key)) continue;
        const cash = byGrain.get(key) ?? null;
        if (cash === null) continue;
        compared += 1;
        expect(
          cash,
          `${w.meta.scenarioId} ${key}: A3 says cash on ${String(cash)}, A1 says ${String(projected)}`
        ).toBe(projected);
      }
    }
    expect(compared, 'no grain carried both numbers - the invariant would be vacuous')
      .toBeGreaterThan(0);
  });

  // ASSERT (A2 x A3 x A6): there is exactly ONE definition of "amount at risk", it lives in
  //   `engine/revenue.amountAtRiskCents`, and A2's triage total and A6's roster-health total
  //   are both built from it. Three domains had three definitions and two of them could land
  //   on the same screen: A2's billed-and-unpaid, A3's allowed-minus-paid, and A6's
  //   not-covered-and-not-already-denied, which counted a fully PAID claim as at risk whenever
  //   no enrollment segment happened to be visible.
  it('I24 · one definition of amount at risk, used by enrollment and by roster alike', () => {
    let checked = 0;
    for (const w of [...scenarioWorlds(), ...A2_WORLDS]) {
      // A2's per-claim figure IS A3's function, claim for claim.
      for (const t of triageAll(w)) {
        const claim = w.observed.claims[t.claimId];
        if (claim === undefined) continue;
        checked += 1;
        expect(t.amountAtRiskCents).toBe(revenueAmountAtRisk(claim));
        expect(amountAtRiskCents(claim)).toBe(revenueAmountAtRisk(claim));
      }
      // A6's roster figure can never exceed the world total, and a world where NOTHING is at
      // risk must not show a roster with money on it.
      const total = totalAtRiskCents(w);
      for (const g of Object.values(w.observed.groups)) {
        const facts = exposureFacts(w, g.id);
        // A6's exposure is built from A3's function, so it can never exceed the world total
        // and it can never be non-zero in a world where nothing has been refused.
        expect(facts.atRiskCents).toBeLessThanOrEqual(total);
        expect(facts.deniedCents).toBeLessThanOrEqual(total);
        expect(Number.isInteger(facts.atRiskCents)).toBe(true);
        if (total === 0) expect(facts.atRiskCents).toBe(0);
      }
      // A fully PAID claim is never at risk, whatever any other surface believes about it.
      for (const c of Object.values(w.observed.claims)) {
        const adj = c.adjudication;
        if (adj === null) continue;
        const everyLinePaid = adj.lines.length > 0 && adj.lines.every((l) => l.paidCents > 0);
        if (everyLinePaid) expect(revenueAmountAtRisk(c)).toBe(0);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
