/**
 * CLUSTER BOOTSTRAP. CONTRACT §5.8: the cluster unit and the resampling unit are BOTH the
 * world; items inside a world are the correlated cluster.
 *
 * Resampling items independently would treat three denials from one world as three
 * independent observations and produce a confidence interval roughly sqrt(3) too narrow. So
 * we resample WORLDS with replacement, keep every item the drawn world carries, and recompute
 * the ratio on the resampled pool.
 *
 * The generator is a seeded mulberry32, not `Math.random` — which is banned in this build and
 * would also make the published interval unreproducible.
 */

/** Fixed, published, and never re-rolled. Changing it changes every interval on the page. */
export const BOOTSTRAP_SEED = 20_260_906;
export const BOOTSTRAP_RESAMPLES = 2_000;

/** A world's contribution to one metric: how many items counted, how many fired. */
export type Cluster = {
  readonly numerator: number;
  readonly denominator: number;
};

export type Interval = {
  /** Point estimate in integer basis points (0..10000), or null when the denominator is 0. */
  readonly bp: number | null;
  readonly lowBp: number | null;
  readonly highBp: number | null;
  readonly numerator: number;
  readonly denominator: number;
  readonly clusters: number;
  readonly resamples: number;
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t = t ^ (t + Math.imul(t ^ (t >>> 7), t | 61));
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ratioBp(num: number, den: number): number | null {
  if (den <= 0) return null;
  return Math.round((num / den) * 10_000);
}

/**
 * Percentile of a SORTED array, nearest-rank. Deterministic and free of interpolation
 * arguments; with 2000 resamples the difference from a linear-interpolated percentile is
 * smaller than the last digit we print.
 */
function percentileBp(sorted: readonly number[], q: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[idx] ?? null;
}

export function clusterBootstrap(
  clusters: readonly Cluster[],
  seed: number = BOOTSTRAP_SEED,
  resamples: number = BOOTSTRAP_RESAMPLES,
): Interval {
  let num = 0;
  let den = 0;
  for (const c of clusters) {
    num += c.numerator;
    den += c.denominator;
  }
  const point = ratioBp(num, den);
  const n = clusters.length;
  if (point === null || n === 0) {
    return {
      bp: point,
      lowBp: null,
      highBp: null,
      numerator: num,
      denominator: den,
      clusters: n,
      resamples: 0,
    };
  }
  const rnd = mulberry32(seed);
  const draws: number[] = [];
  for (let b = 0; b < resamples; b += 1) {
    let bn = 0;
    let bd = 0;
    for (let i = 0; i < n; i += 1) {
      const pick = clusters[Math.floor(rnd() * n)];
      if (pick === undefined) continue;
      bn += pick.numerator;
      bd += pick.denominator;
    }
    const r = ratioBp(bn, bd);
    if (r !== null) draws.push(r);
  }
  draws.sort((a, b) => a - b);
  return {
    bp: point,
    lowBp: percentileBp(draws, 0.025),
    highBp: percentileBp(draws, 0.975),
    numerator: num,
    denominator: den,
    clusters: n,
    resamples: draws.length,
  };
}

/* ══════════════════════════════ formatting (integers only) ══════════════════════════════ */

/** `6234` -> `"62.3%"`. Integer arithmetic; no `toFixed`, no locale. */
export function bpText(bp: number | null): string {
  if (bp === null) return 'not defined';
  const tenths = Math.round(bp / 10);
  const whole = Math.trunc(tenths / 10);
  const frac = Math.abs(tenths % 10);
  return `${String(whole)}.${String(frac)}%`;
}

export function intervalText(i: Interval): string {
  if (i.bp === null) return 'not defined (denominator 0)';
  return `${bpText(i.bp)} (95% CI ${bpText(i.lowBp)} to ${bpText(i.highBp)})`;
}

export function denominatorText(i: Interval, unit: string): string {
  return `${String(i.numerator)} of ${String(i.denominator)} ${unit}, `
    + `${String(i.clusters)} worlds`;
}
