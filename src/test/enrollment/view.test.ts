/**
 * The view layer must be TOTAL. A screen that throws on a world some other agent produced is
 * a blank page in a deadline product, so every shipped scenario is swept here.
 */
import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../../fixtures/worlds/index';
import {
  contradictionsView, denialDetailView, enrollmentScreen, evidenceInbox, grainScreen,
  investigationsScreen, nextEvidenceArrival, scenarioWorld, workQueueScreen,
} from '../../view/enrollment';
import { twelveDenialWorld } from '../../fixtures/enrollment/index';
import { step } from '../../engine/step';
import type { PanelistEvent } from '../../core/events';
import type { EventId } from '../../core/ids';
import type { EventPayload } from '../../fixtures/worlds/build';

function ev(n: number, e: EventPayload): PanelistEvent {
  return { ...e, id: `ev_${String(n)}` as EventId } as PanelistEvent;
}

describe('every screen is total over every shipped scenario', () => {
  for (const s of SCENARIOS) {
    it(`${s.scenarioId} renders without throwing`, () => {
      const w = scenarioWorld(s.scenarioId);
      const triage = enrollmentScreen(w);
      expect(triage.body?.tiles.length).toBe(4);
      expect(grainScreen(w).body?.tiles.length).toBe(4);
      expect(workQueueScreen(w).body?.budgetLabel.length).toBeGreaterThan(0);
      expect(investigationsScreen(w).body).toBeDefined();
      expect(contradictionsView(w)).toBeDefined();
      expect(evidenceInbox(w)).toBeDefined();
      expect(nextEvidenceArrival(w).display.length).toBeGreaterThan(0);
    });
  }

  it('falls back to the default scenario for an unknown id rather than throwing', () => {
    expect(() => scenarioWorld('not-a-scenario')).not.toThrow();
  });
});

describe('the triage screen renders a ranking and an abstention differently', () => {
  it('shows a confidence for a ranked denial and none for an abstention', () => {
    const view = enrollmentScreen(twelveDenialWorld).body;
    expect(view).not.toBeNull();
    if (view === null) return;
    expect(view.rows.length).toBe(12);
    for (const r of view.rows) {
      if (r.abstained) expect(r.confidenceLabel).toBe('');
      else expect(r.confidenceLabel.endsWith('%')).toBe(true);
    }
    expect(view.linkage.length).toBeGreaterThan(0);
  });

  it('carries the entity tuple and the discriminating question onto every card', () => {
    const detail = denialDetailView(twelveDenialWorld, 'clm_1');
    expect(detail).not.toBeNull();
    if (detail === null) return;
    expect(detail.hypotheses.length).toBeGreaterThan(1);
    for (const h of detail.hypotheses) {
      expect(h.implicatesLabel.length).toBeGreaterThan(0);
      expect(h.implicatesRangeLabel.length).toBeGreaterThan(0);
      expect(h.correction.length).toBeGreaterThan(0);
      expect(h.confidencePercent).toBeGreaterThanOrEqual(0);
      expect(h.confidencePercent).toBeLessThanOrEqual(100);
    }
    expect(detail.discriminating.length).toBeGreaterThan(0);
    expect(detail.whatThatDoesNotProve.length).toBeGreaterThan(0);
  });

  it('never renders a suspected common cause as confirmed', () => {
    const opened = step(twelveDenialWorld, ev(1, {
      k: 'OpenInvestigation',
      investigationId: 'inv_1',
      seedClaimIds: ['clm_1', 'clm_2'],
      title: 'Two of them',
    }));
    const views = investigationsScreen(opened).body ?? [];
    expect(views.length).toBe(1);
    const v = views[0];
    if (v === undefined) return;
    expect(v.isConfirmed).toBe(false);
    expect(v.defectLabel).toBe('Suspected common cause');
    expect(v.confirmationRequirement.toLowerCase()).toContain('never confirming');
  });
});
