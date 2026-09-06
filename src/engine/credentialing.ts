/**
 * Reasoning + ALL arithmetic for the `credentialing` domain.
 * A1 — pipeline, stall detection, readiness, days-to-first-dollar, recredential calendar, panel-closure packet
 *
 * FOUNDATION STUB — the domain owner writes this file. Rules that apply here and are not
 * negotiable:
 *  - `sim/internal/**` is unreachable from this file (Boundary 1, CI-enforced).
 *  - Money is `Cents`; only `engine/money.ts` may brand it. Rates are integer `Bp`.
 *  - `Math.round` is banned here; use `divRound` / `ceilDiv` / `roundDiv` from `engine/money.ts`.
 *  - No `Date`, no `Math.random`, no `Intl`. Dates come from `engine/dates.ts`.
 *  - Display strings (money, percent, date) are produced here via `engine/format.ts`,
 *    because `view/` has no arithmetic.
 *  - Unknown inputs stay unknown. Never coerce an unknown to 0.
 */
export {};
