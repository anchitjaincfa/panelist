/**
 * The shape every rulebook constant carries. Nothing on screen is authored: it is a constant
 * here with a citation URL and a `lastVerified` date, or it is computed from one.
 */
export type ProvenanceKind = 'statutory' | 'published' | 'estimated' | 'user' | 'unknown';

export type Cited<T> = {
  readonly value: T;
  readonly provenance: ProvenanceKind;
  /** Citation URL. Empty string only for `user` / `unknown`. */
  readonly source: string;
  /** ISO date this citation was last checked. */
  readonly lastVerified: string;
  readonly note: string | null;
};

export function cited<T>(
  value: T,
  provenance: ProvenanceKind,
  source: string,
  lastVerified: string,
  note: string | null = null,
): Cited<T> {
  return { value, provenance, source, lastVerified, note };
}

/** A value that is genuinely not knowable. It NEVER silently becomes 0. */
export function unknowable<T>(note: string): Cited<T | null> {
  return { value: null, provenance: 'unknown', source: '', lastVerified: '', note };
}

export const VERIFIED = '2026-09-05';
