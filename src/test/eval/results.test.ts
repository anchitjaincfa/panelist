/**
 * The PUBLISHED file must be the file the code produces.
 *
 * `/eval` renders `src/eval/results/latest.json`. If that file could drift from what
 * `buildResults()` returns, the page would be showing numbers nobody can reproduce — which is
 * the exact failure mode this whole page exists to rule out. So the committed file is compared
 * against a fresh run, byte for byte in structure.
 *
 * Before the first eval run on a branch the file is a schema-0 placeholder and the page says so
 * out loud. The comparison is skipped in that state and the eval workflow is what turns it
 * green; every failure condition below still runs in `npm run eval` itself.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RESULTS, resultsAreReal } from '../../eval/present';
import { assertResults, buildResults, TOP1_ALARM_BP } from '../../eval/run';
import { SEALED_N } from '../../eval/corpus';

const PATH = join(process.cwd(), 'src', 'eval', 'results', 'latest.json');

describe('the published results file', () => {
  it('parses and declares a schema', () => {
    const raw: unknown = JSON.parse(readFileSync(PATH, 'utf8'));
    expect(typeof raw).toBe('object');
    expect(RESULTS.schema === 0 || RESULTS.schema === 1).toBe(true);
  });

  it('is reproducible from the sealed corpus', () => {
    if (!resultsAreReal()) return;
    const fresh = buildResults();
    expect(JSON.parse(JSON.stringify(RESULTS))).toEqual(JSON.parse(JSON.stringify(fresh)));
  });

  it('publishes exactly 300 worlds', () => {
    if (!resultsAreReal()) return;
    expect(RESULTS.corpus.worlds).toBe(SEALED_N);
  });

  it('is below the fingerprint-leak alarm', () => {
    if (!resultsAreReal()) return;
    const m3 = RESULTS.metrics.find((m) => m.id === 'M3');
    expect(m3 === undefined ? -1 : (m3.valueBp ?? -1)).toBeLessThan(TOP1_ALARM_BP);
  });

  it('passes every pre-registered failure condition', () => {
    if (!resultsAreReal()) return;
    expect(assertResults(RESULTS).filter((a) => !a.ok).map((a) => a.message)).toEqual([]);
  });

  it('ships the independence disclosure verbatim', () => {
    if (!resultsAreReal()) return;
    expect(RESULTS.independenceParagraph).toContain('this is not a blind trial');
    expect(RESULTS.independenceParagraph).toContain('well-instrumented self-assessment');
  });
});
