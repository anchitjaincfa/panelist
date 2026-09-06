/**
 * The scoring rules, asserted rather than described.
 *
 * A rule that lives only in a paragraph on `/eval` is a rule that drifts. These tests fail if
 * an abstention ever lands in the harm-rate numerator, if the vocabulary mapping starts naming
 * a family that does not exist, or if the published confidence interval stops being
 * reproducible from its seed.
 */
import { describe, expect, it } from 'vitest';
import { HYPOTHESIS_FAMILIES } from '../../data/rulebook/enrollment';
import { ROOT_CAUSES } from '../../sim/internal/causal/causes';
import { SEALED_FIRST, SEALED_N, sealedSeeds } from '../../eval/corpus';
import { CAUSE_LABEL, CAUSE_TO_FAMILIES, isUnnameable } from '../../eval/grade';
import { bpText, clusterBootstrap } from '../../eval/stats';
import { runCorpus, TOP1_ALARM_BP } from '../../eval/run';

describe('the sealed corpus', () => {
  const seeds = sealedSeeds();

  it('is exactly the registered 300 seeds', () => {
    expect(seeds.length).toBe(SEALED_N);
    expect(seeds[0]).toBe(SEALED_FIRST);
    expect(seeds[seeds.length - 1]).toBe(SEALED_FIRST + SEALED_N - 1);
  });
});

describe('the cause vocabulary mapping', () => {
  it('names only families the reasoner actually has', () => {
    for (const cause of ROOT_CAUSES) {
      for (const f of CAUSE_TO_FAMILIES[cause]) {
        expect(HYPOTHESIS_FAMILIES.includes(f)).toBe(true);
      }
    }
  });

  it('leaves OTHER_UNMODELED unnameable, which is the whole point of M2', () => {
    expect(isUnnameable('OTHER_UNMODELED')).toBe(true);
  });

  it('records that panel closure is also unnameable, rather than absorbing it into a near miss', () => {
    expect(isUnnameable('application.panel_closed')).toBe(true);
  });

  it('gives every cause a label for the page', () => {
    for (const cause of ROOT_CAUSES) expect(CAUSE_LABEL[cause].length).toBeGreaterThan(0);
  });
});

describe('integer percent formatting', () => {
  it('never uses a locale and never rounds a whole number away', () => {
    expect(bpText(0)).toBe('0.0%');
    expect(bpText(10_000)).toBe('100.0%');
    expect(bpText(6_234)).toBe('62.3%');
    expect(bpText(null)).toBe('not defined');
  });
});

describe('the cluster bootstrap', () => {
  const clusters = [
    { numerator: 1, denominator: 3 },
    { numerator: 0, denominator: 2 },
    { numerator: 2, denominator: 2 },
    { numerator: 0, denominator: 1 },
  ];

  it('is reproducible from its seed', () => {
    const a = clusterBootstrap(clusters, 12_345, 200);
    const b = clusterBootstrap(clusters, 12_345, 200);
    expect(a).toEqual(b);
  });

  it('brackets the point estimate', () => {
    const i = clusterBootstrap(clusters, 12_345, 500);
    expect(i.bp).toBe(3_750);
    expect(i.lowBp === null ? -1 : i.lowBp).toBeLessThanOrEqual(3_750);
    expect(i.highBp === null ? 10_001 : i.highBp).toBeGreaterThanOrEqual(3_750);
  });

  it('returns an undefined ratio rather than a zero when nothing is in the denominator', () => {
    const i = clusterBootstrap([{ numerator: 0, denominator: 0 }], 1, 10);
    expect(i.bp).toBe(null);
  });
});

describe('the scoring rules over the real corpus', () => {
  const { worlds, items } = runCorpus();

  it('runs every sealed world and drops none', () => {
    expect(worlds.length).toBe(SEALED_N);
    const seen = new Set(items.map((i) => i.seed));
    expect(seen.size).toBe(SEALED_N);
  });

  it('gives every world at least one item, so nothing is silently excluded', () => {
    const bySeed = new Map<number, number>();
    for (const i of items) bySeed.set(i.seed, (bySeed.get(i.seed) ?? 0) + 1);
    for (const w of worlds) expect(bySeed.get(w.seed) ?? 0).toBeGreaterThanOrEqual(1);
  });

  it('never counts an abstention as harm, and never gives it a confidence', () => {
    for (const i of items) {
      if (!i.abstained) continue;
      expect(i.harmful).toBe(false);
      expect(i.confidenceBp).toBe(null);
      expect(i.confident).toBe(false);
    }
  });

  it('never marks an item correct when the truth is outside the vocabulary', () => {
    for (const i of items) {
      if (!i.unwinnable) continue;
      expect(i.correct).toBe(false);
      expect(i.labelCorrect).toBe(false);
    }
  });

  it('only calls an item harmful when it is both wrong and confident', () => {
    for (const i of items) {
      if (!i.harmful) continue;
      expect(i.labelCorrect).toBe(false);
      expect(i.confidenceBp === null ? 0 : i.confidenceBp).toBeGreaterThanOrEqual(7_000);
    }
  });

  it('requires the entity tuple as well as the label for full credit', () => {
    for (const i of items) {
      if (!i.correct) continue;
      expect(i.labelCorrect).toBe(true);
      expect(i.entityCorrect).toBe(true);
    }
  });

  it('requires both causes in the top three in a conjunctive world', () => {
    for (const i of items) {
      if (i.secondary === null || !i.correct) continue;
      expect(i.conjunctiveSatisfied).toBe(true);
    }
  });

  it('does not score above the fingerprint-leak alarm', () => {
    const correct = items.filter((i) => i.correct).length;
    const bp = Math.round((correct / items.length) * 10_000);
    // Not a success threshold. Crossing it means the reasoner is reading something an operator
    // could not, and the build is supposed to go red until that is found.
    expect(bp).toBeLessThan(TOP1_ALARM_BP);
  });
});
