/**
 * TWIN WORLDS. CONTRACT §5.9, and failure condition 4 in `src/eval/TARGETS.md`.
 *
 * The order of the assertions in the first test is the whole point. If the families were not
 * deliberately constructed, `groupsWithMultipleTruths` would be empty, the agreement assertion
 * would quantify over nothing, and the test would pass while proving nothing at all. So the
 * count is asserted FIRST.
 */
import { describe, expect, it } from 'vitest';
import { canonicalEvidenceHash } from '../harness/canonical';
import { COLLISION_FAMILIES } from '../../sim/internal/causal/collisions';
import { buildWorld, sealedSample } from './harness';

const SAMPLE = sealedSample();

type Group = {
  readonly hash: string;
  readonly truths: ReadonlySet<string>;
  readonly familyIds: ReadonlySet<string>;
  readonly size: number;
};

function group(): readonly Group[] {
  const truths = new Map<string, Set<string>>();
  const families = new Map<string, Set<string>>();
  const sizes = new Map<string, number>();
  for (const w of SAMPLE) {
    const h = canonicalEvidenceHash(w.evidence);
    (truths.get(h) ?? truths.set(h, new Set()).get(h))?.add(w.truth.rootCause);
    (families.get(h) ?? families.set(h, new Set()).get(h))?.add(w.truth.collisionFamilyId);
    sizes.set(h, (sizes.get(h) ?? 0) + 1);
  }
  const out: Group[] = [];
  for (const [hash, t] of truths) {
    out.push({
      hash,
      truths: t,
      familyIds: families.get(hash) ?? new Set<string>(),
      size: sizes.get(hash) ?? 0,
    });
  }
  return out.slice().sort((a, b) => (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0));
}

describe('twin worlds are CONSTRUCTED, not found', () => {
  const groups = group();
  const multi = groups.filter((g) => g.truths.size >= 2);

  it('at least eight observation groups contain two or more DIFFERENT ground truths', () => {
    // Asserted BEFORE anything about agreement. Without this the blindness claim is worthless.
    expect(multi.length).toBeGreaterThanOrEqual(8);
  });

  it('every declared collision family produces exactly one observation hash', () => {
    const byFamily = new Map<string, Set<string>>();
    for (const w of SAMPLE) {
      const h = canonicalEvidenceHash(w.evidence);
      const id = w.truth.collisionFamilyId;
      (byFamily.get(id) ?? byFamily.set(id, new Set()).get(id))?.add(h);
    }
    for (const [id, hashes] of byFamily) {
      expect(`${id}:${String(hashes.size)}`).toBe(`${id}:1`);
    }
  });

  it('an observation hash never mixes two families', () => {
    for (const g of groups) expect(g.familyIds.size).toBe(1);
  });

  it('the passive stream is BYTE-identical inside a family, field by field', () => {
    const byFamily = new Map<string, string[]>();
    for (const w of SAMPLE) {
      const id = w.truth.collisionFamilyId;
      const serialized = JSON.stringify(w.evidence.map((e) => ({
        subject: e.subject,
        question: e.question,
        channel: e.source.channel,
        priorCorrectBp: e.source.priorCorrectBp,
        locator: e.source.locator,
        observedOn: e.observedOn,
        issuedOn: e.issuedOn,
        assertedEffectiveDate: e.assertedEffectiveDate,
        assertedTermDate: e.assertedTermDate,
        content: e.content,
        cost: e.cost,
        confirmation: e.confirmation,
        ord: e.ord,
        id: e.id,
      })));
      const list = byFamily.get(id) ?? [];
      list.push(serialized);
      byFamily.set(id, list);
    }
    for (const [id, list] of byFamily) {
      const first = list[0] ?? '';
      for (const s of list) expect(`${id}:${String(s === first)}`).toBe(`${id}:true`);
    }
  });

  it('the number of observations never varies with the cause', () => {
    const byFamily = new Map<string, Set<number>>();
    for (const w of SAMPLE) {
      const id = w.truth.collisionFamilyId;
      (byFamily.get(id) ?? byFamily.set(id, new Set()).get(id))?.add(w.observations.length);
    }
    for (const [id, sizes] of byFamily) expect(`${id}:${String(sizes.size)}`).toBe(`${id}:1`);
  });

  it('a conjunctive world is indistinguishable from a single-cause world in its family', () => {
    const conj = SAMPLE.filter((w) => w.truth.secondaryCause !== null);
    expect(conj.length).toBeGreaterThan(0);
    for (const w of conj) {
      const mate = SAMPLE.find(
        (x) => x.truth.collisionFamilyId === w.truth.collisionFamilyId
          && x.truth.secondaryCause === null,
      );
      if (mate === undefined) continue;
      expect(canonicalEvidenceHash(w.evidence)).toBe(canonicalEvidenceHash(mate.evidence));
    }
  });

  it('every family in the registry is represented in the sealed sample', () => {
    const seen = new Set(SAMPLE.map((w) => w.truth.collisionFamilyId));
    for (const f of COLLISION_FAMILIES) expect(seen.has(f.id)).toBe(true);
  });

  it('two seeds landing in the same family agree observation for observation', () => {
    const a = buildWorld(910_001);
    const same = SAMPLE.filter((w) => w.truth.collisionFamilyId === a.truth.collisionFamilyId);
    expect(same.length).toBeGreaterThan(0);
    for (const w of same) {
      expect(canonicalEvidenceHash(w.evidence)).toBe(canonicalEvidenceHash(a.evidence));
    }
  });
});
