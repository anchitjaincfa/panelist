/**
 * The hidden world must be the SAME hidden world twice, and the same whether the clock moved
 * thirty days at once or one day thirty times. A shared URL that renders different evidence in
 * a clean browser is the failure mode this file exists to prevent.
 */
import { describe, expect, it } from 'vitest';
import { epochDay } from '../../core/brand';
import { canonicalStringify, findNonFiniteNumbers } from '../../core/canonical';
import { subjectKey } from '../../core/events';
import { advance, createHidden, intend, observe } from '../../sim/index';
import type { SimIntent, SimObservation } from '../../sim/types';
import { driveDay, driveThrough } from '../../sim/internal/world/driver';
import { deriveTruth } from '../../sim/internal/causal/truth';
import { forbidAmbient } from '../harness/noAmbient';
import { START_DAY } from './harness';

const HORIZON = 200;

const INTENTS: readonly SimIntent[] = [
  {
    i: 'evidence_request', requestId: 'req_1', channel: 'rep_call',
    subjectKey: subjectKey({ s: 'payer', payerId: 'nbh' }), question: 'effective_date',
    placedOn: epochDay(START_DAY + 12),
  },
  {
    i: 'evidence_request', requestId: 'req_2', channel: 'payer_portal',
    subjectKey: subjectKey({ s: 'payer', payerId: 'nbh' }), question: 'enrollment_status',
    placedOn: epochDay(START_DAY + 30),
  },
  { i: 'application_submitted', applicationId: 'app_1', onDay: epochDay(START_DAY + 1) },
  { i: 'claim_submitted', claimId: 'clm_1', onDay: epochDay(START_DAY + 20) },
  { i: 'roster_submitted', rosterSubmissionId: 'ros_1', onDay: epochDay(START_DAY + 5) },
];

function input(seed: number, scenarioId: string, pending: readonly SimIntent[]) {
  return { seed, scenarioId, startDay: START_DAY, pending };
}

describe('the hidden world is deterministic', () => {
  it('the same world twice is byte-identical', () => {
    const a = driveThrough(input(900_001, 'sealed', INTENTS), epochDay(START_DAY + HORIZON));
    const b = driveThrough(input(900_001, 'sealed', INTENTS), epochDay(START_DAY + HORIZON));
    expect(canonicalStringify(a)).toBe(canonicalStringify(b));
  });

  it('one day at a time equals the whole horizon at once', () => {
    const whole = driveThrough(input(900_002, 'sealed', INTENTS), epochDay(START_DAY + HORIZON));
    const daily: SimObservation[] = [];
    for (let d = 1; d <= HORIZON; d += 1) {
      daily.push(...driveDay(input(900_002, 'sealed', INTENTS), epochDay(START_DAY + d)));
    }
    // `driveThrough` includes the start day itself; nothing is scheduled there, so the two
    // streams must be identical.
    expect(canonicalStringify(daily)).toBe(canonicalStringify(whole));
  });

  it('the order intents are queued in does not change the output', () => {
    const forward = driveThrough(input(900_003, 'sealed', INTENTS), epochDay(START_DAY + HORIZON));
    const reversed = driveThrough(
      input(900_003, 'sealed', INTENTS.slice().reverse()), epochDay(START_DAY + HORIZON),
    );
    expect(canonicalStringify(reversed)).toBe(canonicalStringify(forward));
  });

  it('advance() thirty times equals observe() over the same thirty days', () => {
    let h = createHidden({ seed: 900_004, scenarioId: 'sealed', startDay: START_DAY });
    for (const x of INTENTS) h = intend(h, x);
    const stepped: SimObservation[] = [];
    for (let d = 1; d <= HORIZON; d += 1) {
      const r = advance(h, epochDay(START_DAY + d), 900_004);
      h = r.hidden;
      stepped.push(...r.observations);
    }
    expect(canonicalStringify(stepped))
      .toBe(canonicalStringify(observe(h, epochDay(START_DAY + HORIZON))));
  });

  it('runs with Date, Math.random and Intl trapped', () => {
    const restore = forbidAmbient();
    try {
      const t = deriveTruth(900_005, 'sealed', START_DAY);
      expect(t.scheduledArrivals.length).toBeGreaterThan(0);
      expect(driveThrough(input(900_005, 'sealed', INTENTS), epochDay(START_DAY + HORIZON)).length)
        .toBeGreaterThan(0);
    } finally {
      restore();
    }
  });

  it('never emits NaN, Infinity or -0', () => {
    for (let s = 0; s < 60; s += 1) {
      const obs = driveThrough(
        input(900_000 + s, 'sealed', INTENTS), epochDay(START_DAY + HORIZON),
      );
      expect(findNonFiniteNumbers(obs)).toEqual([]);
    }
  });

  it('a truth is a pure function of (seed, scenarioId, startDay)', () => {
    expect(canonicalStringify(deriveTruth(900_006, 'sealed', START_DAY)))
      .toBe(canonicalStringify(deriveTruth(900_006, 'sealed', START_DAY)));
    expect(canonicalStringify(deriveTruth(900_006, 'sealed', START_DAY)))
      .not.toBe(canonicalStringify(deriveTruth(900_007, 'sealed', START_DAY)));
  });

  it('an answer placed today never arrives today — it would land in the replayed past', () => {
    const placed = epochDay(START_DAY + 40);
    const obs = driveThrough(input(900_008, 'sealed', [{
      i: 'evidence_request', requestId: 'req_9', channel: 'rep_call',
      subjectKey: 'world', question: 'enrollment_status', placedOn: placed,
    }]), epochDay(START_DAY + HORIZON));
    for (const o of obs) {
      if (o.o !== 'evidence') continue;
      if (o.evidence.source.requestId === null) continue;
      expect(o.evidence.observedOn).toBeGreaterThan(placed);
    }
  });
});
