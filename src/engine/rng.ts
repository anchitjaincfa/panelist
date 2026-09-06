/**
 * STATELESS, hash-based RNG. NO module-level mutable state — every value is derived fresh
 * from its key, so calls are order-independent and replay-stable.
 *
 * `rand(seed, entityId, simDay, purpose)` is keyed by STABLE IDENTITY, not event index.
 * Indexing by event position would mean adding a `Note` shifts every later draw and
 * `AdvanceClock(30) !== 30 x AdvanceClock(1)`.
 *
 * `Math.random` is banned everywhere in the build; engine tests monkeypatch it to throw.
 */

/** xmur3 string hash — derived fresh each call, never retained. */
function xmur3(str: string): number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i += 1) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  h = h ^ (h >>> 16);
  return h >>> 0;
}

/** mulberry32, applied ONCE to a freshly derived state. Stateless by construction. */
function mulberry32Once(state: number): number {
  let t = (state + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t = t ^ (t + Math.imul(t ^ (t >>> 7), t | 61));
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * The ONLY randomness source in the build. Returns a float in [0, 1).
 * Deterministic in (seed, entityId, simDay, purpose) and nothing else.
 */
export function rand(seed: number, entityId: string, simDay: number, purpose: string): number {
  const key = `${String(Math.trunc(seed))} ${entityId} ${String(Math.trunc(simDay))} ${purpose}`;
  return mulberry32Once(xmur3(key));
}

/** Integer in [loInclusive, hiInclusive]. Returns `lo` when the range is empty or inverted. */
export function randInt(
  seed: number, entityId: string, simDay: number, purpose: string,
  loInclusive: number, hiInclusive: number,
): number {
  const lo = Math.trunc(loInclusive);
  const hi = Math.trunc(hiInclusive);
  if (hi <= lo) return lo;
  const span = hi - lo + 1;
  const r = rand(seed, entityId, simDay, purpose);
  const off = Math.floor(r * span);
  return lo + (off >= span ? span - 1 : off);
}

/** Uniform choice. Returns `null` for an empty list rather than throwing. */
export function pick<T>(
  seed: number, entityId: string, simDay: number, purpose: string,
  xs: readonly T[],
): T | null {
  if (xs.length === 0) return null;
  const i = randInt(seed, entityId, simDay, purpose, 0, xs.length - 1);
  const v = xs[i];
  return v === undefined ? null : v;
}

/** True with probability `pBp / 10_000`. Integer basis points, never a float probability. */
export function bernoulli(
  seed: number, entityId: string, simDay: number, purpose: string,
  pBp: number,
): boolean {
  const p = Math.trunc(pBp);
  if (p <= 0) return false;
  if (p >= 10_000) return true;
  return rand(seed, entityId, simDay, purpose) * 10_000 < p;
}

/**
 * Weighted choice over integer weights. Deterministic; returns `null` when every weight is
 * non-positive or the list is empty.
 */
export function pickWeighted<T>(
  seed: number, entityId: string, simDay: number, purpose: string,
  xs: readonly { readonly item: T; readonly weight: number }[],
): T | null {
  let total = 0;
  for (const x of xs) {
    const w = Math.trunc(x.weight);
    if (w > 0) total += w;
  }
  if (total <= 0) return null;
  const target = Math.floor(rand(seed, entityId, simDay, purpose) * total);
  let acc = 0;
  for (const x of xs) {
    const w = Math.trunc(x.weight);
    if (w <= 0) continue;
    acc += w;
    if (target < acc) return x.item;
  }
  const last = xs[xs.length - 1];
  return last === undefined ? null : last.item;
}

/**
 * A deterministic shuffle keyed the same way. Returns a NEW array; does not mutate.
 * Fisher-Yates driven by per-index draws, so it is stable under insertion elsewhere.
 */
export function shuffle<T>(
  seed: number, entityId: string, simDay: number, purpose: string,
  xs: readonly T[],
): readonly T[] {
  const out = xs.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = randInt(seed, entityId, simDay, `${purpose}#${String(i)}`, 0, i);
    const a = out[i];
    const b = out[j];
    if (a === undefined || b === undefined) continue;
    out[i] = b;
    out[j] = a;
  }
  return out;
}
