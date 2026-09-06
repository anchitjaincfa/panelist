/**
 * A4 — the five independence events.
 *
 * `step` NEVER throws. Every illegal payload becomes a RECORDED NO-OP, and the world that
 * comes out the other side is still renderable — a shared link must never brick.
 */
import { describe, expect, it } from 'vitest';

import type { PanelistEvent } from '../../core/events';
import type { EventId } from '../../core/ids';
import type { DistributiveOmit } from '../../fixtures/worlds/build';
import { initial, step, world } from '../../engine/step';
import {
  contractHeldKey, exitCostRows, resolveHorizonMonths, resolveOwnRate90837, rankScenarios,
} from '../../engine/independence';

let n = 0;
function ev(e: DistributiveOmit<PanelistEvent, 'id'>): PanelistEvent {
  n += 1;
  const id: EventId = `ev_${String(n)}`;
  return { ...e, id } as unknown as PanelistEvent;
}

function base() {
  return initial(1, 'test');
}

describe('SetIndependenceInput / ResetIndependenceInput', () => {
  it('stores an input and hands it back through the resolver', () => {
    const s = step(base(), ev({
      k: 'SetIndependenceInput',
      key: 'own.rate.90837',
      value: { t: 'cents', cents: 13000 },
    }));
    expect(s.rejected.length).toBe(0);
    expect(resolveOwnRate90837(s).value).toBe(13000);
    expect(resolveOwnRate90837(s).isUserSet).toBe(true);
  });

  it('stores an explicit unknown, and unknown is NOT zero', () => {
    const s = step(base(), ev({
      k: 'SetIndependenceInput', key: 'own.rate.90837', value: { t: 'unknown' },
    }));
    const r = resolveOwnRate90837(s);
    expect(r.isUnknown).toBe(true);
    expect(r.value).toBe(null);
  });

  it('rejects an empty key and a non-integer amount without throwing', () => {
    let s = step(base(), ev({
      k: 'SetIndependenceInput', key: '', value: { t: 'cents', cents: 100 },
    }));
    s = step(s, ev({
      k: 'SetIndependenceInput', key: 'own.rate.90837', value: { t: 'cents', cents: 1.5 },
    }));
    expect(s.rejected.length).toBe(2);
    expect(s.rejected[0]?.code).toBe('BAD_PAYLOAD');
    expect(s.rejected[1]?.code).toBe('BAD_PAYLOAD');
    // and the world still renders
    expect(resolveOwnRate90837(s).value).toBe(12525);
  });

  it('reset removes only that input, and resetting an absent key is a silent no-op', () => {
    let s = step(base(), ev({
      k: 'SetIndependenceInput', key: 'own.rate.90837', value: { t: 'cents', cents: 13000 },
    }));
    s = step(s, ev({
      k: 'SetIndependenceInput', key: 'own.fixedCostPerMonth', value: { t: 'cents', cents: 500 },
    }));
    s = step(s, ev({ k: 'ResetIndependenceInput', key: 'own.rate.90837' }));
    expect(resolveOwnRate90837(s).value).toBe(12525);
    expect(s.independence.inputs['own.fixedCostPerMonth']).toBeDefined();
    const before = s.rejected.length;
    s = step(s, ev({ k: 'ResetIndependenceInput', key: 'nothing.here' }));
    expect(s.rejected.length).toBe(before);
  });
});

describe('SetIndependenceHorizon', () => {
  it('accepts a horizon inside the bounds', () => {
    const s = step(base(), ev({ k: 'SetIndependenceHorizon', months: 36 }));
    expect(s.independence.horizonMonths).toBe(36);
    expect(resolveHorizonMonths(s).value).toBe(36);
  });

  it('rejects zero, a negative, a fraction and an absurd horizon', () => {
    let s = base();
    for (const months of [0, -1, 12.5, 100000]) {
      s = step(s, ev({ k: 'SetIndependenceHorizon', months }));
    }
    expect(s.rejected.length).toBe(4);
    expect(s.independence.horizonMonths).toBe(24);
  });
});

describe('SetScenarioRankingWeight', () => {
  it('changes the ranking when the weights change', () => {
    const before = rankScenarios(base()).map((r) => r.scoreBp);
    let s = base();
    s = step(s, ev({
      k: 'SetScenarioRankingWeight', dimension: 'time_to_first_dollar', weightBp: 0,
    }));
    s = step(s, ev({
      k: 'SetScenarioRankingWeight', dimension: 'admin_burden', weightBp: 10000,
    }));
    expect(s.rejected.length).toBe(0);
    const after = rankScenarios(s).map((r) => r.scoreBp);
    expect(after.length).toBe(before.length);
    // The score is a function of the weights, so a total re-weighting must move it. If this
    // ever stops being true the weights on screen are decorative.
    expect(after).not.toEqual(before);
  });

  it('rejects a weight outside 0..10000', () => {
    let s = base();
    s = step(s, ev({ k: 'SetScenarioRankingWeight', dimension: 'net_income', weightBp: -1 }));
    s = step(s, ev({ k: 'SetScenarioRankingWeight', dimension: 'net_income', weightBp: 10001 }));
    expect(s.rejected.length).toBe(2);
  });
});

describe('MarkContractHeldByPlatform', () => {
  it('marks a contract and surfaces it in the exit-cost panel', () => {
    const s = step(base(), ev({
      k: 'MarkContractHeldByPlatform', payerId: 'nbh', platformKey: 'headway',
      heldByPlatform: true,
    }));
    expect(s.independence.contractsHeldByPlatform[contractHeldKey('nbh', 'headway')]).toBe(true);
    const rows = exitCostRows(s, 'headway');
    const nbh = rows.find((r) => r.payerId === 'nbh');
    expect(nbh?.heldByPlatform).toBe(true);
    // The active client count is NOT invented. It stays unknown until someone supplies it.
    expect(nbh?.activeClientsAreUnknown).toBe(true);
    expect(nbh?.activeClientsLabel).toBe('unknown');
  });

  it('takes a supplied client count without inventing one for the others', () => {
    let s = step(base(), ev({
      k: 'MarkContractHeldByPlatform', payerId: 'nbh', platformKey: 'headway',
      heldByPlatform: true,
    }));
    s = step(s, ev({
      k: 'SetIndependenceInput', key: 'exit.activeClients.nbh', value: { t: 'int', n: 14 },
    }));
    const rows = exitCostRows(s, 'headway');
    expect(rows.find((r) => r.payerId === 'nbh')?.activeClientsLabel).toBe('14');
    expect(rows.find((r) => r.payerId === 'cbh')?.activeClientsLabel).toBe('unknown');
  });

  it('rejects an unknown platform without throwing', () => {
    const s = step(base(), ev({
      k: 'MarkContractHeldByPlatform', payerId: 'nbh', platformKey: 'not-a-platform',
      heldByPlatform: true,
    }));
    expect(s.rejected.length).toBe(1);
    expect(s.rejected[0]?.code).toBe('UNKNOWN_ENTITY');
  });
});

describe('replay', () => {
  it('folding the same events twice produces the same independence inputs', () => {
    const events: readonly PanelistEvent[] = [
      ev({ k: 'SetIndependenceInput', key: 'own.rate.90837', value: { t: 'cents', cents: 13111 } }),
      ev({ k: 'SetIndependenceHorizon', months: 18 }),
      ev({
        k: 'MarkContractHeldByPlatform', payerId: 'cbh', platformKey: 'alma',
        heldByPlatform: true,
      }),
    ];
    const a = world(7, events, 'test');
    const b = world(7, events, 'test');
    expect(a.independence).toEqual(b.independence);
    expect(a.independence.horizonMonths).toBe(18);
  });
});
