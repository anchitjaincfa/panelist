/** TEMPORARY diagnostic. Prints scenario liveness so the integrator can see it in CI logs. */
import { describe, it } from 'vitest';
import type { PanelistEvent } from '../../core/events';
import { world } from '../../engine/step';
import type { WorldState } from '../../core/world';
import { SCENARIOS } from '../../fixtures/worlds/index';
import { denialDetailView, triageView, grainView, investigationsView, workQueueView } from '../../view/enrollment';

function adv(days: number, n: number): PanelistEvent {
  return { id: `ev_${String(n)}`, k: 'AdvanceClock', days } as unknown as PanelistEvent;
}

function census(s: WorldState): Record<string, number> {
  let denied = 0; let adjud = 0; let paidLines = 0;
  for (const c of Object.values(s.observed.claims)) {
    if (c.adjudication !== null) adjud += 1;
    if (c.adjudication !== null) {
      for (const l of c.adjudication.lines) {
        if (l.carcs.length > 0) denied += 1; else paidLines += 1;
      }
    }
  }
  return {
    providers: Object.keys(s.observed.providers).length,
    groups: Object.keys(s.observed.groups).length,
    locations: Object.keys(s.observed.locations).length,
    documents: Object.keys(s.observed.documents).length,
    applications: Object.keys(s.observed.applications).length,
    claims: Object.keys(s.observed.claims).length,
    rosterSubmissions: Object.keys(s.observed.rosterSubmissions).length,
    evidence: s.observed.evidence.length,
    evidenceRequests: Object.keys(s.observed.evidenceRequests).length,
    contradictions: Object.keys(s.observed.contradictions).length,
    segments: s.observed.enrollmentSegments.length,
    investigations: Object.keys(s.workspace.investigations).length,
    adjudicated: adjud,
    deniedLines: denied,
    paidLines,
    rejected: s.rejected.length,
    today: s.meta.today,
    daysAdvanced: s.meta.daysAdvanced,
  };
}

describe('DIAG', () => {
  it('dumps every scenario', () => {
    for (const sc of SCENARIOS) {
      const base = world(sc.seed, sc.events, sc.scenarioId);
      const n = sc.events.length;
      const plus = world(sc.seed, [...sc.events, adv(90, n + 1)], sc.scenarioId);
      console.log(`\n@@@ ${sc.scenarioId} events=${String(n)}`);
      console.log('@@@ day0   ' + JSON.stringify(census(base)));
      console.log('@@@ day+90 ' + JSON.stringify(census(plus)));
      console.log('@@@ rejected0 ' + JSON.stringify(base.rejected));
      console.log('@@@ rejected90 ' + JSON.stringify(plus.rejected.slice(0, 12)));
      try {
        const t = triageView(plus);
        console.log('@@@ triage rows=' + String(t.rows.length) + ' linkage=' + String(t.linkage.length));
        console.log('@@@ triageRows ' + JSON.stringify(t.rows.slice(0, 6)));
        const g = grainView(plus);
        console.log('@@@ grain rows=' + String(g.rows.length));
        console.log('@@@ inv ' + JSON.stringify(investigationsView(plus).map((i) => ({
          id: i.investigationId, claims: i.claimIds.length, hyp: i.hypotheses.length,
          disc: i.discriminating.length, amt: i.amountAtRisk, conf: i.isConfirmed,
          insuf: i.insufficientEvidence,
        }))));
        console.log('@@@ queue rows=' + String(workQueueView(plus).rows.length));
        for (const r of t.rows.slice(0, 4)) {
          const d = denialDetailView(plus, r.claimId);
          console.log('@@@ detail ' + r.claimId + ' ' + JSON.stringify(d === null ? null : {
            hyp: d.hypotheses.map((h) => `${h.title}:${String(h.confidencePercent)}`),
            disc: d.discriminating.map((q) => q.question),
            insuf: d.insufficientEvidence, amt: d.amountAtRisk,
          }));
        }
      } catch (e) {
        console.log('@@@ VIEW THREW ' + String(e));
      }
    }
  });
});
