/**
 * THE FOUR SHIPPED SCENARIOS MUST NOT BE EMPTY.
 *
 * Three separate agents reported the same symptom during the build — "the shipped scenarios
 * read empty because another agent's handlers were still stubs" — and every one of their own
 * suites was green while it was true. That is not a coincidence, it is the shape of the bug:
 * `step` is TOTAL by contract, so an event whose payload no longer matches a now-real handler
 * is not an error. It is silently appended to `state.rejected` and the screen simply has
 * nothing on it.
 *
 * `state.rejected.length === 0` on every shipped scenario is therefore the single highest-value
 * assertion in this repository, and it is the one nobody owned. `/demo/cold-start` was
 * dropping four of its six events when this file was written.
 *
 * These are ALIVENESS assertions, deliberately loose on exact values — goldens and
 * `fixtures/expected/handcalc.ts` pin the numbers. What this file pins is that there ARE
 * numbers.
 */
import { describe, expect, it } from 'vitest';
import type { PanelistEvent } from '../../core/events';
import type { EventId } from '../../core/ids';
import type { ObservedClaim, WorldState } from '../../core/world';
import { world } from '../../engine/step';
import { SCENARIOS, scenario } from '../../fixtures/worlds/index';
import {
  denialDetailView, investigationsView, triageView, workQueueView,
} from '../../view/enrollment';
import { coldStartView } from '../../view/simworld';
import { credentialingReportFor } from '../../view/credentialing';

function advance(days: number, afterCount: number): PanelistEvent {
  const id: EventId = `ev_${String(afterCount + 1)}`;
  return { id, k: 'AdvanceClock', days } as PanelistEvent;
}

function fold(scenarioId: string, extraDays: number): WorldState {
  const s = scenario(scenarioId);
  if (s === null) throw new Error(`no scenario ${scenarioId}`);
  const events = extraDays === 0
    ? s.events
    : [...s.events, advance(extraDays, s.events.length)];
  return world(s.seed, events, s.scenarioId);
}

/** Denied means: a line the payer paid nothing on, for a reason that is not PR-* or CO-45. */
function deniedClaimIds(state: WorldState): readonly string[] {
  const out: string[] = [];
  for (const c of Object.values(state.observed.claims)) {
    const adj = c.adjudication;
    if (adj === null) continue;
    let denied = false;
    for (const l of adj.lines) {
      if (l.paidCents !== 0) continue;
      for (const carc of l.carcs) {
        if (carc.startsWith('PR-')) continue;
        if (carc === 'CO-45') continue;
        denied = true;
      }
    }
    if (denied) out.push(c.id);
  }
  return out.slice().sort();
}

function carcsIn(claim: ObservedClaim): readonly string[] {
  const adj = claim.adjudication;
  if (adj === null) return [];
  const out: string[] = [...adj.claimLevelCarcs];
  for (const l of adj.lines) out.push(...l.carcs);
  return out;
}

describe('every shipped scenario is alive', () => {
  for (const s of SCENARIOS) {
    describe(s.scenarioId, () => {
      // THE ASSERTION THIS FILE EXISTS FOR. A rejected event is a legal outcome of a total
      // reducer and an illegal outcome of a shipped fixture.
      it('drops no event into state.rejected, at day zero or after the clock moves', () => {
        for (const extra of [0, 30, 90, 180]) {
          const state = fold(s.scenarioId, extra);
          expect(
            state.rejected.map((r) => `${r.k}: ${r.code} ${r.detail}`),
            `${s.scenarioId} +${String(extra)}d rejected ${String(state.rejected.length)} event(s)`
          ).toEqual([]);
        }
      });

      it('reduces every compiled action', () => {
        const state = fold(s.scenarioId, 0);
        expect(state.meta.eventCount).toBe(s.events.length);
      });

      it('has a practice in it', () => {
        const state = fold(s.scenarioId, 0);
        expect(Object.keys(state.observed.providers).length).toBeGreaterThan(0);
        for (const p of Object.values(state.observed.providers)) {
          expect(p.legalName.length).toBeGreaterThan(0);
          expect(p.licenseType).not.toBeNull();
        }
      });

      it('has something for the operator to do, and more of it once time passes', () => {
        const now = fold(s.scenarioId, 0);
        const later = fold(s.scenarioId, 90);
        const observedNow = now.observed.evidence.length
          + Object.keys(now.observed.applications).length
          + Object.keys(now.observed.claims).length
          + Object.keys(now.observed.rosterSubmissions).length;
        expect(observedNow).toBeGreaterThan(0);
        // The clock is the product. Ninety days must not leave the world exactly where it was.
        expect(later.meta.today).toBeGreaterThan(now.meta.today);
        expect(later.observed.evidence.length).toBeGreaterThanOrEqual(now.observed.evidence.length);
      });
    });
  }
});

describe('solo-lmft-tulsa · the default demo', () => {
  const state = fold('solo-lmft-tulsa', 0);

  it('has three applications, two claims and a carve-out denial', () => {
    expect(Object.keys(state.observed.applications).length).toBe(3);
    expect(Object.keys(state.observed.claims).length).toBe(2);
    expect(deniedClaimIds(state)).toEqual(['clm_2']);
    const denied = state.observed.claims['clm_2'];
    expect(denied).toBeDefined();
    if (denied !== undefined) expect(carcsIn(denied)).toContain('CO-109');
  });

  it('ranks that denial rather than asserting a cause', () => {
    const detail = denialDetailView(state, 'clm_2');
    expect(detail).not.toBeNull();
    if (detail === null) return;
    expect(detail.hypotheses.length).toBeGreaterThan(1);
    expect(detail.whatThatDoesNotProve.length).toBeGreaterThan(0);
    expect(detail.amountAtRisk).toMatch(/^\$[\d,]+\.\d\d$/);
  });

  it('shows a credentialing pipeline with real days on it', () => {
    const report = credentialingReportFor(state);
    expect(report.applications.length).toBeGreaterThan(0);
    expect(report.tiles.length).toBeGreaterThan(0);
  });
});

describe('psyd-sacramento · the identity seam', () => {
  const state = fold('psyd-sacramento', 0);

  it('denies the claim that carries the new tax id and location', () => {
    expect(deniedClaimIds(state)).toEqual(['clm_2']);
    const denied = state.observed.claims['clm_2'];
    expect(denied).toBeDefined();
    if (denied !== undefined) {
      expect(carcsIn(denied)).toContain('CO-B7');
      // The seam: the claim's own 5-tuple, not the provider's current record.
      expect(denied.billingTin).toBe('tin_2');
      expect(denied.serviceLocationId).toBe('loc_2');
      const provider = state.observed.providers['prv_1'];
      expect(provider?.primaryTin).toBe('tin_2');
    }
  });

  it('never asks a psychologist for a DEA registration', () => {
    const p = state.observed.providers['prv_1'];
    expect(p).toBeDefined();
    if (p === undefined) return;
    expect(p.licenseType).toBe('PsyD');
    for (const d of Object.values(state.observed.documents)) {
      expect(d.kind).not.toBe('dea_registration');
    }
  });
});

describe('cold-start · designed, not empty', () => {
  const state = fold('cold-start', 0);

  it('imports a roster and a folder of artifacts', () => {
    expect(Object.keys(state.observed.providers).length).toBe(2);
    expect(Object.keys(state.observed.groups).length).toBe(1);
    expect(Object.keys(state.observed.locations).length).toBe(1);
    expect(state.observed.evidence.length).toBeGreaterThanOrEqual(8);
    expect(state.workspace.importedFixtureIds.length).toBe(2);
  });

  it('carries a contradiction it refuses to resolve for you', () => {
    const contradictions = Object.values(state.observed.contradictions);
    expect(contradictions.length).toBeGreaterThan(0);
    for (const c of contradictions) {
      expect(c.resolvedOn).toBeNull();
      expect(c.keptEvidenceId).toBeNull();
      expect(c.evidenceIds.length).toBeGreaterThan(1);
    }
  });

  it('requires one row to be decided by a person, and yields a first task', () => {
    const view = coldStartView(state);
    expect(view.mappings.length).toBe(2);
    expect(view.mappings.every((m) => !m.blocking)).toBe(true);
    expect(view.firstTaskLabel).not.toBeNull();
  });

  it('moves when the clock moves', () => {
    const later = fold('cold-start', 60);
    const submission = later.observed.rosterSubmissions['ros_1'];
    expect(submission).toBeDefined();
    if (submission === undefined) return;
    expect(submission.loadedOn).not.toBeNull();
    // The associate has no individual application, so a plan that does not delegate hands her
    // straight back off the roster. That is the scenario's whole point.
    expect(submission.rejectedProviderIds).toContain('prv_2');
  });
});

/**
 * THE FLAGSHIP PATH, end to end, in one test:
 * advance the clock -> CO-B7 denials arrive -> ranked hypotheses appear -> a discriminating
 * question is offered -> ONE investigation covers the affected claims.
 */
describe('denial-heavy-group · the flagship path', () => {
  const s = scenario('denial-heavy-group');
  if (s === null) throw new Error('denial-heavy-group is missing');

  // The index of the SECOND AdvanceClock — the one that carries the claims through
  // adjudication. Found rather than hard-coded, so reordering the fixture cannot make this
  // test quietly assert nothing.
  const clockIndices: number[] = [];
  s.events.forEach((e, i) => {
    if (e.k === 'AdvanceClock') clockIndices.push(i);
  });
  const denialClock = clockIndices[1];
  if (denialClock === undefined) throw new Error('expected at least two AdvanceClock events');

  const before = world(s.seed, s.events.slice(0, denialClock), s.scenarioId);
  const after = world(s.seed, s.events.slice(0, denialClock + 1), s.scenarioId);
  const full = world(s.seed, s.events, s.scenarioId);

  it('1 · before the clock moves, nothing has denied', () => {
    expect(Object.keys(before.observed.claims).length).toBeGreaterThan(0);
    expect(deniedClaimIds(before)).toEqual([]);
  });

  it('2 · advancing the clock brings CO-B7 denials', () => {
    const denied = deniedClaimIds(after);
    expect(denied.length).toBeGreaterThanOrEqual(3);
    for (const id of denied) {
      const c = after.observed.claims[id];
      expect(c).toBeDefined();
      if (c !== undefined) expect(carcsIn(c)).toContain('CO-B7');
    }
  });

  it('3 · every denial produces RANKED hypotheses, never a single cause', () => {
    for (const id of deniedClaimIds(after)) {
      const detail = denialDetailView(after, id);
      expect(detail, `no denial detail for ${id}`).not.toBeNull();
      if (detail === null) continue;
      expect(detail.hypotheses.length).toBeGreaterThan(1);
      // Ranked: rank ascending, confidence non-increasing, and never a claim of certainty.
      let previous = 101;
      let previousRank = 0;
      for (const h of detail.hypotheses) {
        expect(h.rank).toBeGreaterThan(previousRank);
        previousRank = h.rank;
        expect(h.confidencePercent).toBeLessThanOrEqual(previous);
        expect(h.confidencePercent).toBeLessThan(100);
        expect(h.mechanism.length).toBeGreaterThan(0);
        previous = h.confidencePercent;
      }
      expect(detail.whatThatDoesNotProve.length).toBeGreaterThan(0);
    }
  });

  it('4 · a DISCRIMINATING question is offered, with what it would separate and what it costs', () => {
    const first = deniedClaimIds(after)[0];
    expect(first).toBeDefined();
    if (first === undefined) return;
    const detail = denialDetailView(after, first);
    expect(detail).not.toBeNull();
    if (detail === null) return;
    expect(detail.discriminating.length).toBeGreaterThan(0);
    for (const q of detail.discriminating) {
      expect(q.question.length).toBeGreaterThan(0);
      expect(q.channelLabel.length).toBeGreaterThan(0);
      expect(q.costLabel.length).toBeGreaterThan(0);
      expect(q.wouldSeparate.length).toBeGreaterThan(0);
      expect(q.confirmationNote.length).toBeGreaterThan(0);
    }
  });

  it('5 · ONE investigation covers every affected claim, and it is SUSPECTED not confirmed', () => {
    const investigations = investigationsView(full);
    expect(investigations.length).toBe(1);
    const inv = investigations[0];
    expect(inv).toBeDefined();
    if (inv === undefined) return;
    expect(inv.claimIds.slice().sort()).toEqual(deniedClaimIds(full));
    // `confirmedDefect === null` means SUSPECTED. Nothing derives its way to "confirmed".
    expect(inv.isConfirmed).toBe(false);
    expect(inv.defectLabel.toLowerCase()).not.toContain('confirmed shared defect');
    expect(inv.hypotheses.length).toBeGreaterThan(1);
    expect(inv.discriminating.length).toBeGreaterThan(0);
    expect(inv.amountAtRisk).toMatch(/^\$[\d,]+\.\d\d$/);
  });

  it('6 · the work queue and the triage board agree the money is stuck', () => {
    const triage = triageView(full);
    expect(triage.rows.length).toBe(deniedClaimIds(full).length);
    for (const row of triage.rows) {
      expect(row.carcLabels.length).toBeGreaterThan(0);
      expect(row.topHypothesisLabel.length).toBeGreaterThan(0);
      expect(row.amountAtRisk).toMatch(/^\$[\d,]+\.\d\d$/);
    }
    expect(workQueueView(full).rows.length).toBeGreaterThan(0);
  });
});
