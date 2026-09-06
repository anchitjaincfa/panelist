/**
 * Result type. FROZEN — CONTRACT.md §1.
 *
 * `step` NEVER throws. Because `noUncheckedIndexedAccess` is on and `!` is lint-banned,
 * every record read on the step path goes through `lookup`.
 */

export type Ok<T> = { readonly ok: true; readonly value: T };
export type Err<E> = { readonly ok: false; readonly error: E };
export type Result<T, E> = Ok<T> | Err<E>;

export function ok<T>(value: T): Ok<T> {
  return { ok: true, value };
}

export function err<E>(error: E): Err<E> {
  return { ok: false, error };
}

export function isOk<T, E>(r: Result<T, E>): r is Ok<T> {
  return r.ok;
}

export function isErr<T, E>(r: Result<T, E>): r is Err<E> {
  return !r.ok;
}

/** Safe record read under `noUncheckedIndexedAccess`. Never throws. */
export function lookup<T>(
  rec: Readonly<Record<string, T>>,
  id: string,
): Result<T, 'UNKNOWN_ENTITY'> {
  const v: T | undefined = rec[id];
  if (v === undefined) return err('UNKNOWN_ENTITY');
  return ok(v);
}

/** Safe array read under `noUncheckedIndexedAccess`. Never throws. */
export function at<T>(xs: readonly T[], i: number): Result<T, 'UNKNOWN_ENTITY'> {
  const v: T | undefined = xs[i];
  if (v === undefined) return err('UNKNOWN_ENTITY');
  return ok(v);
}

/** Unwrap with an explicit fallback. Never throws. */
export function orElse<T, E>(r: Result<T, E>, fallback: T): T {
  return r.ok ? r.value : fallback;
}

/** Unwrap to null. Never throws. */
export function orNull<T, E>(r: Result<T, E>): T | null {
  return r.ok ? r.value : null;
}

export function mapResult<T, U, E>(r: Result<T, E>, f: (t: T) => U): Result<U, E> {
  return r.ok ? ok(f(r.value)) : r;
}
