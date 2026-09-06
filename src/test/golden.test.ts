/**
 * Golden snapshots, one per scenario.
 *
 * A golden captured from stubs certifies placeholders — so these are deliberately paired with
 * `fixtures/expected/handcalc.ts`, which does not. Goldens catch UNINTENDED change; hand-calcs
 * catch WRONG values. Neither substitutes for the other.
 *
 * Rewrite with `UPDATE_GOLDENS=1 npm test`. CI never sets it.
 */
import { describe, expect, it } from 'vitest';
import { world } from '../engine/step';
import { SCENARIOS } from '../fixtures/worlds/index';
import { assertAllNumbersFinite, checkGolden, normalizeIds } from './harness/canonical';

describe('scenario goldens', () => {
  for (const s of SCENARIOS) {
    // SKIPPED UNTIL THE ENGINE IS REAL. Capturing a golden now would freeze STUB output and
    // certify placeholders — exactly the failure this file is paired with handcalc.ts to avoid.
    // The domain owner who makes a scenario produce real state removes `.skip` and runs
    // `UPDATE_GOLDENS=1` ONCE, reviewing the captured file before committing it.
    it.skip(`${s.scenarioId} matches its golden`, () => {
      const state = world(s.seed, s.events, s.scenarioId);
      const r = checkGolden(s.scenarioId, normalizeIds(state));
      if (!r.ok) {
        expect(r.actual, `${r.reason} (run with UPDATE_GOLDENS=1 to accept)`).toBe(r.expected);
      }
      expect(r.ok).toBe(true);
    });

    it(`${s.scenarioId} contains no NaN, Infinity or -0`, () => {
      expect(assertAllNumbersFinite(world(s.seed, s.events, s.scenarioId))).toEqual([]);
    });

    it(`${s.scenarioId} has no claim dated after today`, () => {
      const state = world(s.seed, s.events, s.scenarioId);
      for (const c of Object.values(state.observed.claims)) {
        expect(c.dosDay).toBeLessThanOrEqual(state.meta.today);
      }
    });
  }
});

describe('twin-world indistinguishability (A8 enables)', () => {
  // ASSERT: group the eval worlds by canonicalEvidenceHash(state.observed.evidence) — which
  //   EXCLUDES evidence ids, or every world is unique and this test is vacuous. Keep the groups
  //   whose members have >= 2 DIFFERENT ground truths. Assert
  //   groupsWithMultipleTruths.length >= 8 BEFORE asserting agreement, or the test passes on an
  //   empty set. Then assert the engine's output is IDENTICAL within each group.
  // Same observations plus different answers is a proven leak. This survives total eval
  // collapse, which is why it lives in the Vitest suite and not in the eval.
  it.todo('worlds with identical observations produce identical engine output');

  // ASSERT: every evidence id the engine CITES exists in state.observed.evidence.
  // Named `citations_are_real`, not `evidence subset of observed`: it checks the citation set,
  // not the decision function, and is vacuously satisfiable by citing nothing. Keep it anyway,
  // and do not mistake it for the twin-world test.
  it.todo('citations_are_real · every cited evidence id exists in observed');
});
