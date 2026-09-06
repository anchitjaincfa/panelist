/**
 * Golden snapshot writer / checker.
 *
 * Goldens are written with `canonicalStringify` (recursive key sort, `undefined` dropped,
 * `-0` normalized to `0`) so a golden diff is a real diff and not a key-order diff.
 *
 * A golden captured from stubs certifies placeholders — which is why the goldens are only half
 * the story and `fixtures/expected/handcalc.ts` is the other half.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { canonicalStringify, digest, findNonFiniteNumbers } from '../../core/canonical';

export const GOLDEN_DIR = join(process.cwd(), 'src', 'test', 'golden');

/** Set `UPDATE_GOLDENS=1` to rewrite. CI never sets it. */
export function goldensAreWritable(): boolean {
  return process.env['UPDATE_GOLDENS'] === '1';
}

export function goldenPath(name: string): string {
  return join(GOLDEN_DIR, `${name}.json`);
}

export type GoldenCheck =
  | { readonly ok: true; readonly wrote: boolean }
  | { readonly ok: false; readonly reason: string; readonly expected: string; readonly actual: string };

/**
 * Compare `value` against the stored golden. Writes it when `UPDATE_GOLDENS=1`, otherwise
 * fails with both strings so the diff is readable.
 */
export function checkGolden(name: string, value: unknown): GoldenCheck {
  const actual = canonicalStringify(value);
  const path = goldenPath(name);
  if (!existsSync(path)) {
    if (!goldensAreWritable()) {
      return { ok: false, reason: `golden ${name} does not exist`, expected: '', actual };
    }
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${actual}\n`, 'utf8');
    return { ok: true, wrote: true };
  }
  const expected = readFileSync(path, 'utf8').trim();
  if (expected === actual) return { ok: true, wrote: false };
  if (goldensAreWritable()) {
    writeFileSync(path, `${actual}\n`, 'utf8');
    return { ok: true, wrote: true };
  }
  return { ok: false, reason: `golden ${name} differs`, expected, actual };
}

/**
 * Walk the IN-MEMORY tree for `NaN`, `Infinity` and `-0`.
 *
 * Greping the golden JSON for those tokens can NEVER fire: `JSON.stringify` emits `null` for
 * NaN/Infinity and `0` for `-0`, so the check would be green forever. This is the version that
 * actually works.
 */
export function assertAllNumbersFinite(value: unknown): readonly string[] {
  return findNonFiniteNumbers(value);
}

/** Ids are noise in a structural comparison. Replace them with stable ordinals. */
export function normalizeIds(value: unknown): unknown {
  const seen = new Map<string, string>();
  const idLike = /^(prv|prd|tin|loc|grp|clm|cln|app|inv|hyp|evd|req|asr|pro|doc|ros|wrk|ev|ctr|map)_/;
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') {
      if (!idLike.test(v)) return v;
      const hit = seen.get(v);
      if (hit !== undefined) return hit;
      const next = `${v.split('_')[0] ?? 'id'}_#${String(seen.size + 1)}`;
      seen.set(v, next);
      return next;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v !== null && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, item] of Object.entries(v as Record<string, unknown>)) out[k] = walk(item);
      return out;
    }
    return v;
  };
  return walk(value);
}

/** Drop the fields that `AdvanceClock(30) === 30 x AdvanceClock(1)` is exempt from. */
export function projectionForClockEquivalence(state: unknown): unknown {
  if (state === null || typeof state !== 'object') return state;
  const s = state as Record<string, unknown>;
  const meta = s['meta'];
  const metaOut: Record<string, unknown> = {};
  if (meta !== null && typeof meta === 'object') {
    for (const [k, v] of Object.entries(meta as Record<string, unknown>)) {
      if (k === 'eventCount') continue;
      metaOut[k] = v;
    }
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'rejected') continue;
    out[k] = k === 'meta' ? metaOut : v;
  }
  return normalizeIds(out);
}

export function stateDigest(state: unknown): string {
  return digest(state);
}

/**
 * `canonicalHash(observedEvidence)` for twin-world grouping. EXCLUDES evidence ids — otherwise
 * every world is unique and the twin-world test is vacuous — and covers exactly
 * `{subject, question, source.channel, observedOn, issuedOn, assertedEffectiveDate,
 * assertedTermDate, content}`.
 */
export function canonicalEvidenceHash(evidence: readonly unknown[]): string {
  const projected = evidence.map((e) => {
    const ev = e as Record<string, unknown>;
    const src = ev['source'];
    const channel = src !== null && typeof src === 'object'
      ? (src as Record<string, unknown>)['channel']
      : null;
    return {
      subject: ev['subject'],
      question: ev['question'],
      channel,
      observedOn: ev['observedOn'],
      issuedOn: ev['issuedOn'],
      assertedEffectiveDate: ev['assertedEffectiveDate'],
      assertedTermDate: ev['assertedTermDate'],
      content: ev['content'],
    };
  });
  return digest(projected);
}
