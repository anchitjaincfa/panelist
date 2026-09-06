/**
 * Canonical stringification + FNV-1a digest. FROZEN — CONTRACT.md §5.18.
 *
 * Rules: recursive key sort, `undefined` dropped (object properties AND array holes become
 * `null` only where JSON demands a slot), numbers emitted via `String(n)` with `-0` -> `0`,
 * arrays preserve order. No `JSON.stringify` — its key order is insertion order.
 *
 * Used for goldens, `prefixDigest`, and twin-world hashing.
 */

function numToString(n: number): string {
  if (Object.is(n, -0)) return '0';
  if (!Number.isFinite(n)) {
    // Canonical form refuses to silently emit `null` the way JSON.stringify does.
    return n > 0 ? '"__Infinity"' : Number.isNaN(n) ? '"__NaN"' : '"__-Infinity"';
  }
  return String(n);
}

function quote(s: string): string {
  let out = '"';
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    const ch = s.charAt(i);
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (c === 0x08) out += '\\b';
    else if (c === 0x0c) out += '\\f';
    else if (c === 0x0a) out += '\\n';
    else if (c === 0x0d) out += '\\r';
    else if (c === 0x09) out += '\\t';
    else if (c < 0x20) out += `\\u${c.toString(16).padStart(4, '0')}`;
    else out += ch;
  }
  return `${out}"`;
}

export function canonicalStringify(value: unknown): string {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'string') return quote(value as string);
  if (t === 'number') return numToString(value as number);
  if (t === 'boolean') return (value as boolean) ? 'true' : 'false';
  if (t === 'bigint') return quote((value as bigint).toString());
  if (t === 'undefined' || t === 'function' || t === 'symbol') return 'null';
  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (const item of value) {
      parts.push(item === undefined ? 'null' : canonicalStringify(item));
    }
    return `[${parts.join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const parts: string[] = [];
  for (const k of keys) {
    const v = obj[k];
    if (v === undefined) continue; // undefined properties are DROPPED
    parts.push(`${quote(k)}:${canonicalStringify(v)}`);
  }
  return `{${parts.join(',')}}`;
}

/** FNV-1a 32-bit over a UTF-16 code-unit stream, returned as 8 lowercase hex chars. */
export function fnv1a(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i) & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
    const hi = (input.charCodeAt(i) >>> 8) & 0xff;
    if (hi !== 0) {
      h ^= hi;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Canonical digest of any value. */
export function digest(value: unknown): string {
  return fnv1a(canonicalStringify(value));
}

/**
 * Cache identity for a memoized world fold. Prefix LENGTH is not an identity;
 * the digest of the actual event prefix is.
 */
export function prefixDigest(seed: number, rulesVersion: string, events: readonly unknown[]): string {
  return fnv1a(`${seed}|${rulesVersion}|${canonicalStringify(events)}`);
}

/**
 * Walk an in-memory tree asserting every number is finite and not -0.
 * (Greping golden JSON for `NaN|Infinity|-0` can NEVER fire: JSON.stringify emits
 * `null`/`0` for those. This is the check that actually works.)
 */
export function findNonFiniteNumbers(value: unknown, path = '$'): readonly string[] {
  const bad: string[] = [];
  const walk = (v: unknown, p: string): void => {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) bad.push(`${p}: ${String(v)}`);
      else if (Object.is(v, -0)) bad.push(`${p}: -0`);
      return;
    }
    if (v === null || typeof v !== 'object') return;
    if (Array.isArray(v)) {
      v.forEach((item, i) => { walk(item, `${p}[${i}]`); });
      return;
    }
    for (const [k, item] of Object.entries(v as Record<string, unknown>)) {
      walk(item, `${p}.${k}`);
    }
  };
  walk(value, path);
  return bad;
}
