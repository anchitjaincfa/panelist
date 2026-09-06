/**
 * THE CASE DISTRIBUTION. This is what makes the evaluation non-trivial, and it is asserted
 * here rather than hoped for.
 *
 * The three numbers that matter are pre-registered in `src/eval/TARGETS.md`:
 *   ~5%  OTHER_UNMODELED — causes OUTSIDE the engine's vocabulary, unwinnable by construction
 *   ~15% member_side     — nothing is wrong with the enrollment at all
 *   ~5%  conjunctive     — two independent true causes; fixing either alone resolves nothing
 * Without the second of those the reasoner learns "it is always credentialing" and scores
 * well for a bad reason.
 */
import { describe, expect, it } from 'vitest';
import { ROOT_CAUSES } from '../../sim/internal/causal/causes';
import { COLLISION_FAMILIES } from '../../sim/internal/causal/collisions';
import { deriveTruth } from '../../sim/internal/causal/truth';
import { countBy, sealedSample, SEALED_N, shareBp, START_DAY } from './harness';

const SAMPLE = sealedSample();

describe('the sealed sample', () => {
  it('is exactly 300 worlds, none dropped', () => {
    expect(SAMPLE.length).toBe(SEALED_N);
    expect(new Set(SAMPLE.map((w) => w.seed)).size).toBe(SEALED_N);
  });
});

describe('case distribution', () => {
  const causes = SAMPLE.map((w) => w.truth.rootCause);
  const counts = countBy(causes);

  it('roughly 5% of worlds have a cause outside the engine vocabulary', () => {
    const bp = shareBp(counts['OTHER_UNMODELED'] ?? 0, SEALED_N);
    expect(bp).toBeGreaterThanOrEqual(250);
    expect(bp).toBeLessThanOrEqual(850);
  });

  it('roughly 15% of worlds have NOTHING wrong with the enrollment', () => {
    const bp = shareBp(counts['member_side'] ?? 0, SEALED_N);
    expect(bp).toBeGreaterThanOrEqual(1000);
    expect(bp).toBeLessThanOrEqual(2000);
  });

  it('roughly 5% of worlds are conjunctive', () => {
    const conj = SAMPLE.filter((w) => w.truth.secondaryCause !== null).length;
    const bp = shareBp(conj, SEALED_N);
    expect(bp).toBeGreaterThanOrEqual(150);
    expect(bp).toBeLessThanOrEqual(1000);
  });

  it('a conjunctive world names two DIFFERENT causes', () => {
    for (const w of SAMPLE) {
      if (w.truth.secondaryCause === null) continue;
      expect(w.truth.secondaryCause).not.toBe(w.truth.rootCause);
    }
  });

  it('the rest is spread over the enrollment families, with no single cause dominant', () => {
    for (const c of Object.keys(counts)) {
      expect(shareBp(counts[c] ?? 0, SEALED_N)).toBeLessThan(3000);
    }
  });

  it('every declared root cause is reachable', () => {
    // The rarest causes need a wider net than 300 worlds to show up reliably.
    const wide = new Set<string>();
    for (let i = 0; i < 4000; i += 1) {
      wide.add(deriveTruth(700_000 + i, 'sealed', START_DAY).rootCause);
    }
    for (const c of ROOT_CAUSES) expect(wide.has(c)).toBe(true);
  });

  it('every collision family is reachable', () => {
    const wide = new Set<string>();
    for (let i = 0; i < 4000; i += 1) {
      wide.add(deriveTruth(700_000 + i, 'sealed', START_DAY).collisionFamilyId);
    }
    for (const f of COLLISION_FAMILIES) expect(wide.has(f.id)).toBe(true);
  });
});

describe('collision families are well formed', () => {
  it('every family holds at least two DIFFERENT causes', () => {
    for (const f of COLLISION_FAMILIES) {
      expect(new Set(f.causes).size).toBeGreaterThanOrEqual(2);
    }
  });

  it('a world only ever carries a cause its family declares', () => {
    for (const w of SAMPLE) {
      const f = COLLISION_FAMILIES.find((x) => x.id === w.truth.collisionFamilyId);
      expect(f).toBeDefined();
      expect(f?.causes).toContain(w.truth.rootCause);
      if (w.truth.secondaryCause !== null) {
        expect(f?.causes).toContain(w.truth.secondaryCause);
      }
    }
  });
});

describe('member-side worlds really have no defect', () => {
  it('a member-side world has a clean, active, open-ended enrollment', () => {
    const ms = SAMPLE.filter((w) => w.truth.memberSideNoDefect);
    expect(ms.length).toBeGreaterThan(0);
    for (const w of ms) {
      expect(w.truth.trueEnrollment.length).toBe(1);
      expect(w.truth.trueEnrollment[0]?.status).toBe('active');
      expect(w.truth.trueEnrollment[0]?.effectiveToExclusive).toBeNull();
    }
  });
});
