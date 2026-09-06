/**
 * The four compiled-in scenarios, and the adversarial situations the generator is required to
 * be able to produce. These ARE the reliable demo — they cannot cold-start or expire — so each
 * one has to be a live world with something worth looking at in it.
 *
 * The fixtures in `src/fixtures/worlds/**` are READ-ONLY here. This file drives the simulator
 * with the intents those fixtures produce and asserts the world answers them.
 */
import { describe, expect, it } from 'vitest';
import { epochDay } from '../../core/brand';
import { SCENARIOS } from '../../fixtures/worlds/index';
import type { SimIntent, SimObservation } from '../../sim/types';
import { driveThrough } from '../../sim/internal/world/driver';
import { deriveTruth } from '../../sim/internal/causal/truth';
import { COLLISION_FAMILIES } from '../../sim/internal/causal/collisions';
import { buildScript } from '../../sim/internal/causal/script';
import { scenarioModel } from '../../sim/internal/world/scenarios';
import { START_DAY } from './harness';

const HORIZON = 260;

/** The intents each fixture's own events imply, in the shape `engine/step.ts` derives. */
function intentsFor(scenarioId: string): readonly SimIntent[] {
  const m = scenarioModel(scenarioId);
  const out: SimIntent[] = [];
  for (const a of m.applications) {
    out.push({ i: 'application_submitted', applicationId: a.id, onDay: epochDay(START_DAY + 1) });
  }
  for (const r of m.rosters) {
    out.push({ i: 'roster_submitted', rosterSubmissionId: r.id, onDay: epochDay(START_DAY + 3) });
  }
  for (const c of m.claims) {
    out.push({ i: 'claim_submitted', claimId: c.id, onDay: epochDay(START_DAY + 30) });
  }
  return out;
}

function run(scenarioId: string, seed: number): readonly SimObservation[] {
  return driveThrough(
    { seed, scenarioId, startDay: START_DAY, pending: intentsFor(scenarioId) },
    epochDay(START_DAY + HORIZON),
  );
}

describe('every compiled-in scenario is a live world', () => {
  for (const s of SCENARIOS) {
    it(`${s.scenarioId} produces observations`, () => {
      const obs = run(s.scenarioId, s.seed);
      expect(obs.length).toBeGreaterThan(0);
      expect(obs.some((o) => o.o === 'evidence')).toBe(true);
    });
  }

  it('each scenario carries a fixed, stated ground truth', () => {
    const expected: Readonly<Record<string, string>> = {
      'solo-lmft-tulsa': 'enrollment.product_network_mismatch',
      'psyd-sacramento': 'enrollment.location_tin',
      'denial-heavy-group': 'enrollment.delegation_path',
      'cold-start': 'enrollment.effective_date',
    };
    for (const s of SCENARIOS) {
      expect(deriveTruth(s.seed, s.scenarioId, START_DAY).rootCause)
        .toBe(expected[s.scenarioId]);
    }
  });
});

describe('solo LMFT, Tulsa', () => {
  const obs = run('solo-lmft-tulsa', 101);

  it('Medicare pays the LMFT 75% of the physician fee schedule', () => {
    const adj = obs.find((o) => o.o === 'adjudication' && o.claimId === 'clm_1');
    expect(adj?.o).toBe('adjudication');
    if (adj?.o !== 'adjudication') return;
    // 90837 national non-facility 16700 cents at the statutory 75% differential.
    expect(adj.adjudication.lines[0]?.allowedCents).toBe(12_525);
    expect(adj.adjudication.claimLevelCarcs).toEqual([]);
  });

  it('behavioural health sent to the medical plan comes back CO-109', () => {
    const adj = obs.find((o) => o.o === 'adjudication' && o.claimId === 'clm_2');
    if (adj?.o !== 'adjudication') throw new Error('no adjudication for clm_2');
    expect(adj.adjudication.claimLevelCarcs).toEqual(['CO-109']);
  });

  it('the application nobody authorized in CAQH simply stops, and nothing says why', () => {
    const stages = obs
      .filter((o) => o.o === 'application_stage')
      .filter((o) => o.o === 'application_stage' && o.applicationId === 'app_3');
    expect(stages.length).toBe(1);
    expect(stages[0]?.o === 'application_stage' ? stages[0].stage : null).toBe('in_review');
    const others = obs.filter((o) => o.o === 'application_stage' && o.applicationId === 'app_1');
    expect(others.length).toBeGreaterThan(1);
  });
});

describe('PsyD, Sacramento', () => {
  const obs = run('psyd-sacramento', 202);

  it('a psychologist is paid the full fee schedule for the same code', () => {
    const adj = obs.find((o) => o.o === 'adjudication' && o.claimId === 'clm_1');
    if (adj?.o !== 'adjudication') throw new Error('no adjudication for clm_1');
    expect(adj.adjudication.lines[0]?.allowedCents).toBe(11_390);
  });

  it('the claim carrying the new tax id and location denies CO-B7', () => {
    const adj = obs.find((o) => o.o === 'adjudication' && o.claimId === 'clm_2');
    if (adj?.o !== 'adjudication') throw new Error('no adjudication for clm_2');
    expect(adj.adjudication.claimLevelCarcs).toEqual(['CO-B7']);
    expect(adj.adjudication.lines[0]?.paidCents).toBe(0);
  });
});

describe('denial-heavy group', () => {
  const obs = run('denial-heavy-group', 303);

  it('a NON-DELEGATED payer loads the roster and rejects the two who were never credentialed', () => {
    const loaded = obs.filter((o) => o.o === 'roster_loaded');
    expect(loaded.length).toBe(2);
    const evc = loaded.find((o) => o.o === 'roster_loaded' && o.rosterSubmissionId === 'ros_1');
    if (evc?.o !== 'roster_loaded') throw new Error('ros_1 never loaded');
    expect(evc.rejectedProviderIds).toEqual(['prv_2', 'prv_3']);
  });

  it('an acknowledgement is not a load: they arrive on different days and say different things', () => {
    const ack = obs.find(
      (o) => o.o === 'evidence' && o.evidence.source.channel === 'roster_file',
    );
    if (ack?.o !== 'evidence') throw new Error('no roster acknowledgement');
    expect(ack.evidence.content).toEqual({ c: 'roster_load', loadedOnIso: 'unknown' });
  });

  it('three associates deny and the credentialed owner pays — which is what makes it hard', () => {
    const denied = obs.filter(
      (o) => o.o === 'adjudication' && o.adjudication.claimLevelCarcs.includes('CO-B7'),
    );
    expect(denied.length).toBe(3);
    const paid = obs.find((o) => o.o === 'adjudication' && o.claimId === 'clm_4');
    if (paid?.o !== 'adjudication') throw new Error('no adjudication for clm_4');
    expect(paid.adjudication.claimLevelCarcs).toEqual([]);
    expect(paid.adjudication.lines[0]?.paidCents).toBeGreaterThan(0);
  });
});

describe('cold start', () => {
  it('has no scenario entities of its own and still produces a world to look at', () => {
    const m = scenarioModel('cold-start');
    expect(m.claims.length).toBe(0);
    expect(run('cold-start', 404).length).toBeGreaterThan(0);
  });
});

describe('the adversarial situations are reachable worlds', () => {
  const script = (shape: Parameters<typeof buildScript>[0]) => buildScript(shape, START_DAY);

  it('roster-load lag WITH a clean welcome letter in hand', () => {
    const s = script('b7_letter_and_portal');
    expect(s.some((a) => a.kind === 'evidence' && a.channel === 'welcome_letter')).toBe(true);
    expect(s.some((a) => a.kind === 'evidence'
      && a.content.c === 'claim_state' && a.content.carcs.includes('CO-B7'))).toBe(true);
  });

  it('a reversed NPI: the enrollment reads as perfect and the denial is identical', () => {
    const s = script('b7_identity');
    expect(s.some((a) => a.kind === 'evidence'
      && a.content.c === 'enrollment_state' && a.content.state === 'active')).toBe(true);
    expect(s.some((a) => a.kind === 'evidence' && a.channel === 'welcome_letter')).toBe(false);
  });

  it('a product-grain mismatch behind one brand', () => {
    const s = script('c109_routing');
    expect(s.some((a) => a.kind === 'evidence'
      && a.content.c === 'claim_state' && a.content.carcs.includes('CO-109'))).toBe(true);
  });

  it('delegation misunderstanding: the answer is an ABSENCE', () => {
    const s = script('b7_absence');
    // Nothing in the stream states a cause. There is no enrollment segment at all, and the
    // portal says the individual credentialing was never started.
    expect(s.some((a) => a.kind === 'segment')).toBe(false);
    expect(s.some((a) => a.kind === 'evidence'
      && a.content.c === 'enrollment_state' && a.content.state === 'not_started')).toBe(true);
  });

  it('the payer contradicts itself: the letter and the fax name different effective dates', () => {
    const s = script('b7_letter_and_portal');
    const dates = s
      .filter((a) => a.kind === 'evidence' && a.content.c === 'effective_date')
      .map((a) => (a.kind === 'evidence' && a.content.c === 'effective_date' ? a.content.dateIso : ''));
    expect(new Set(dates).size).toBe(2);
  });

  it('genuinely insufficient: one denial, no portal, no letter', () => {
    const s = script('single_denial_only');
    expect(s.length).toBe(1);
    expect(s[0]?.kind).toBe('evidence');
  });

  it('recred lapse after three years of clean payment — the paid history is the tell', () => {
    const s = script('b7_after_clean_history');
    const claims = s.filter((a) => a.kind === 'evidence' && a.content.c === 'claim_state');
    const clean = claims.filter(
      (a) => a.kind === 'evidence' && a.content.c === 'claim_state' && a.content.carcs.length === 0,
    );
    expect(clean.length).toBeGreaterThanOrEqual(2);
    expect(claims.length).toBeGreaterThan(clean.length);
    // A payer-stated INCLUSIVE term date is stored as the exclusive day after it. There is
    // exactly one representation.
    const seg = s.find((a) => a.kind === 'segment');
    expect(seg?.kind === 'segment' ? seg.effectiveToExclusiveOffset : null).toBe(17);
  });

  it('panel closed mid-application with no notification, readable at three clock points', () => {
    const s = script('silent_stall');
    const stages = s.filter((a) => a.kind === 'evidence' && a.content.c === 'application_stage');
    expect(stages.length).toBe(3);
    const days = stages.map((a) => a.dayOffset).slice().sort((x, y) => x - y);
    expect(days).toEqual([14, 45, 90]);
    // Nothing anywhere says "closed". That word never appears without being paid for.
    expect(s.some((a) => a.kind === 'evidence'
      && a.content.c === 'panel_state' && a.content.panel === 'closed')).toBe(false);
  });

  it('every family in the registry has a non-empty script', () => {
    for (const f of COLLISION_FAMILIES) {
      expect(`${f.id}:${String(script(f.shape).length > 0)}`).toBe(`${f.id}:true`);
    }
  });
});
