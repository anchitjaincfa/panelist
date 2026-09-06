/**
 * The four demo routes are the reliable demo, so what is asserted here is exactly the things
 * that would make them unreliable: a scenario id that does not resolve, a route the landing
 * page links to that no scenario serves, and a compiled-in "opens on day N" that disagrees with
 * what the reducer actually produces.
 */
import { describe, expect, it } from 'vitest';
import { world } from '@/engine/step';
import { SCENARIOS, DEFAULT_SCENARIO_ID } from '@/fixtures/worlds/index';
import { SCENARIO_BASELINE_DAYS } from '@/data/rulebook/public';
import {
  landingView, scenarioBaselineDay, scenarioDetail, scenarioHrefs, scenarioIds,
  unknownScenarioError,
} from '@/view/public';

describe('the four compiled-in scenarios', () => {
  it('there are exactly four, and the default is one of them', () => {
    expect(SCENARIOS.length).toBe(4);
    expect(scenarioIds()).toContain(DEFAULT_SCENARIO_ID);
    expect(landingView().scenarios.filter((s) => s.isDefault).length).toBe(1);
  });

  it('every landing card points at a route a scenario actually serves', () => {
    for (const card of landingView().scenarios) {
      expect(scenarioHrefs()).toContain(card.href);
      expect(scenarioDetail(card.scenarioId)).not.toBeNull();
    }
  });

  it('the compiled baseline day equals what the reducer produces', () => {
    for (const s of SCENARIOS) {
      const state = world(s.seed, s.events, s.scenarioId);
      expect(SCENARIO_BASELINE_DAYS[s.scenarioId]).toBe(state.meta.daysAdvanced);
      expect(scenarioBaselineDay(s.scenarioId)).toBe(state.meta.daysAdvanced);
    }
  });

  it('every scenario detail reads its counts from the fixture, not from a constant', () => {
    for (const s of SCENARIOS) {
      const detail = scenarioDetail(s.scenarioId);
      expect(detail?.card.actionCount).toBe(s.events.length);
      expect(detail?.card.seed).toBe(s.seed);
      for (const row of detail?.composition ?? []) {
        expect(row.count).toBe(s.events.filter((e) => e.k === row.key).length);
        expect(row.count).toBeGreaterThan(0);
      }
    }
  });

  it('an unknown scenario id is recoverable, never a throw and never a blank', () => {
    expect(scenarioDetail('no-such-scenario')).toBeNull();
    expect(scenarioBaselineDay('no-such-scenario')).toBe(0);
    const err = unknownScenarioError('no-such-scenario');
    expect(err.recoverable).toBe(true);
    expect(scenarioHrefs()).toContain(err.startOverHref);
  });

  it('the cold-start scenario is designed, not empty', () => {
    const detail = scenarioDetail('cold-start');
    expect(detail).not.toBeNull();
    expect(detail?.card.actionCount).toBeGreaterThan(0);
    expect(detail?.composition.length).toBeGreaterThan(0);
  });
});
