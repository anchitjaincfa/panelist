/**
 * `npm run eval`.
 *
 * Runs the sealed corpus, writes `src/eval/results/latest.json`, and FAILS on the
 * pre-registered failure conditions in `src/eval/TARGETS.md` — including the one that fails the
 * build for scoring too well.
 *
 * It is driven by Vitest (`vitest run --config vitest.eval.config.ts`) rather than by a bare
 * `node` entry point for one reason: this build has no TypeScript loader other than the one
 * Vitest already ships, and adding a dependency to run an evaluation is how evaluations stop
 * being run. The main `npm test` include pattern is `*.{test,spec}.ts`, which this file
 * deliberately does not match, so the suite never rewrites the published results as a side
 * effect of running the tests.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertResults, buildResults } from './run';

const OUT = join(process.cwd(), 'src', 'eval', 'results', 'latest.json');

describe('sealed evaluation', () => {
  const results = buildResults();
  const failures = assertResults(results).filter((a) => !a.ok);

  it('writes the results file', () => {
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, `${JSON.stringify(results, null, 2)}\n`, 'utf8');
    expect(results.corpus.worlds).toBe(300);
  });

  it('passes every pre-registered failure condition', () => {
    // The file is written FIRST, on purpose: a run that trips the alarm must still leave the
    // numbers on disk to be read, or the alarm cannot be investigated.
    expect(failures.map((f) => f.message)).toEqual([]);
  });

  it('prints the headline numbers', () => {
    const line = (id: string): string => {
      const m = results.metrics.find((x) => x.id === id);
      return m === undefined ? `${id}: missing` : `${id} ${m.label}: ${m.intervalText} — ${m.denominatorText}`;
    };
    const lines = [
      `worlds ${String(results.corpus.worlds)}, items ${String(results.corpus.items)}`,
      line('M1'), line('M2'), line('M3'), line('M3L'), line('M4'), line('M5'), line('M6'), line('M7'),
      ...results.baselines.map((b) => `${b.id}: ${b.top1.intervalText} top-1, ${b.harm.intervalText} harm`),
      ...results.targets.map((t) => `${t.id} ${t.quantity} band ${t.band}: ${t.status} — ${t.observed}`),
    ];
    for (const l of lines) console.log(l);
    expect(lines.length).toBeGreaterThan(0);
  });
});
