/**
 * TWIN-WORLD INDISTINGUISHABILITY, AGAINST THE REASONER ITSELF.
 *
 * `src/test/sim/twin.test.ts` proves the OBSERVATIONS are identical inside a collision family.
 * This file proves the thing that actually matters: that the ENGINE'S OUTPUT is identical too.
 * Same observations, different hidden truths, different answers would be a proven leak — the
 * engine would be reading something no operator could see.
 *
 * THE ORDER OF THE ASSERTIONS IS THE POINT. `groupsWithMultipleTruths.length >= 8` is asserted
 * FIRST. If the collision families had not been deliberately constructed, that count would be
 * zero, the agreement assertion would quantify over nothing, and the whole test would pass while
 * proving nothing at all.
 *
 * Grouping uses `canonicalEvidenceHash`, which EXCLUDES evidence ids. Including them makes every
 * world unique and the test vacuous.
 */
import { describe, expect, it } from 'vitest';
import { canonicalEvidenceHash } from '../harness/canonical';
import { triageAll } from '../../engine/enrollment';
import type { ClaimTriage } from '../../engine/enrollment';
import { buildEvalWorld, SEALED_FIRST, SEALED_N } from '../../eval/corpus';
import type { EvalWorld } from '../../eval/corpus';

const SAMPLE: readonly EvalWorld[] = (() => {
  const out: EvalWorld[] = [];
  for (let i = 0; i < SEALED_N; i += 1) out.push(buildEvalWorld(SEALED_FIRST + i));
  return out;
})();

/** Everything the engine says about a world, reduced to a comparable string. */
function answerSignature(w: EvalWorld): string {
  const triages: readonly ClaimTriage[] = triageAll(w.state);
  const rows = triages.slice().sort((a, b) => (a.claimId < b.claimId ? -1 : 1)).map((t) => ({
    claimId: t.claimId,
    carcs: t.carcs,
    outcome: t.outcome.t,
    top: t.outcome.t === 'ranked' ? t.outcome.top.family : t.outcome.reason,
    confidenceBp: t.outcome.t === 'ranked' ? t.outcome.top.confidenceBp : null,
    ranked: t.hypotheses.map((h) => `${String(h.rank)}:${h.family}:${String(h.confidenceBp)}`),
    probes: t.probes.map((p) => `${p.question}:${p.channel}`),
    implicates: t.hypotheses.map((h) => `${h.family}=${h.implicates.label}|${h.implicates.rangeLabel}`),
  }));
  return JSON.stringify(rows);
}

type Group = {
  readonly hash: string;
  readonly seeds: readonly number[];
  readonly truths: ReadonlySet<string>;
  readonly answers: ReadonlySet<string>;
};

function groups(): readonly Group[] {
  const seeds = new Map<string, number[]>();
  const truths = new Map<string, Set<string>>();
  const answers = new Map<string, Set<string>>();
  for (const w of SAMPLE) {
    const h = canonicalEvidenceHash(w.evidence);
    const s = seeds.get(h) ?? [];
    s.push(w.seed);
    seeds.set(h, s);
    const t = truths.get(h) ?? new Set<string>();
    t.add(`${w.rootCause}+${String(w.secondaryCause)}`);
    truths.set(h, t);
    const a = answers.get(h) ?? new Set<string>();
    a.add(answerSignature(w));
    answers.set(h, a);
  }
  const out: Group[] = [];
  for (const [hash, s] of seeds) {
    out.push({
      hash,
      seeds: s,
      truths: truths.get(hash) ?? new Set<string>(),
      answers: answers.get(hash) ?? new Set<string>(),
    });
  }
  return out.slice().sort((a, b) => (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0));
}

describe('twin worlds: same observations, same answer', () => {
  const all = groups();
  const multi = all.filter((g) => g.truths.size >= 2);

  it('at least eight observation groups hold two or more DIFFERENT ground truths', () => {
    expect(multi.length).toBeGreaterThanOrEqual(8);
  });

  it('the reasoner answers identically inside every such group', () => {
    const leaking = multi
      .filter((g) => g.answers.size !== 1)
      .map((g) => `${g.hash}: ${String(g.truths.size)} truths, ${String(g.answers.size)} answers, `
        + `seeds ${g.seeds.slice(0, 4).join(',')}`);
    expect(leaking).toEqual([]);
  });

  it('the reasoner answers identically inside EVERY group, not only the interesting ones', () => {
    const leaking = all.filter((g) => g.answers.size !== 1).map((g) => g.hash);
    expect(leaking).toEqual([]);
  });

  it('the groups cover the whole sealed sample', () => {
    let n = 0;
    for (const g of all) n += g.seeds.length;
    expect(n).toBe(SEALED_N);
  });
});
