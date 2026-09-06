/**
 * Reasoning + ALL arithmetic for the `independence` domain.
 * A4 — Independence Analyzer, break-even, exit cost, scenario ranking, assumptions drawer.
 *
 * The whole surface answers one question: does holding your own contract beat joining a
 * platform, and above what session volume. The answer is a break-even volume, a sensitivity
 * sentence, and an exit-cost panel that says plainly what is NOT knowable.
 *
 * Rules that apply here and are not negotiable:
 *  - `sim/internal/**` is unreachable from this file (Boundary 1, CI-enforced).
 *  - Money is `Cents`; only `engine/money.ts` may brand it. Rates are integer `Bp`.
 *  - `Math.round` is banned here; `divRound` / `ceilDiv` / `roundDiv` come from `money.ts`.
 *  - No `Date`, no `Math.random`, no `Intl`.
 *  - Unknown inputs stay unknown. An unknown NEVER silently becomes 0.
 *
 * CONSUME, DO NOT RE-DERIVE. The own-contract rate is resolved by `resolveOwnRate90837`, from
 * ONE assumption key (`INDEPENDENCE_KEYS.ownRate90837`) with a Medicare-derived default. That
 * function is the single source of truth for the number the ledger calls the contracted
 * allowed at the same grain — invariant I22. The days-to-first-dollar figure is NOT computed
 * here: it arrives as an explicit `startLagDays` argument, read off A1's credentialing view.
 */
import type { Bp, Cents } from '../core/brand';
import type { AssumptionValue, LicenseType, ScenarioRankingDimension } from '../core/events';
import type { PayerId } from '../core/ids';
import { PAYER_IDS } from '../core/ids';
import type { WorldState } from '../core/world';
import type { ProvenanceKind } from '../data/rulebook/cited';
import { WEEKS_PER_MONTH_HUNDREDTHS } from '../data/rulebook/benchmarks';
import { medicareAllowedCents, medicareDifferentialBp, MEDICARE_RETRO_DAYS } from '../data/rulebook/medicare';
import { PAYERS, payer } from '../data/rulebook/payers';
import {
  DEFAULT_PLATFORM_KEY, EXIT_ACTIVE_CLIENTS_PREFIX, FULL_TIME_SESSIONS_PER_WEEK,
  INDEPENDENCE_KEYS, OWN_CONTRACT_DEFAULTS, PLATFORM_DEFAULTS, PLATFORM_KEY_ORDER,
  RAMP_DEFAULTS, RANKING_CRITERIA, ROUTE_EFFORT, platformDefault, platformDisplayName,
  routeEffort,
} from '../data/rulebook/platforms';
import { integer, money, moneyOrUnknown, oneDecimal, percent, twoDecimal } from './format';
import { bpOf, ceilDiv, cents, divRound, rate, timesUnits } from './money';

/** "How many do I need" rounds UP. Declared as a named export per CONTRACT §4e. */
export { BREAKEVEN_ROUNDING } from './money';

/** 52 weeks / 12 months, in hundredths. Stated wherever a per-week figure appears. */
export const WEEKS_PER_MONTH_100 = WEEKS_PER_MONTH_HUNDREDTHS.value;

/* ══════════════════════════════════════ inputs ══════════════════════════════════════ */

export type EditorKind = 'cents' | 'bp' | 'int' | 'days' | 'bool' | 'text' | 'date';

/**
 * One resolved input. `value === null` means UNKNOWN and is carried as unknown all the way to
 * the screen. There is no path in this module that turns a `null` into a `0`.
 */
export type ResolvedInput = {
  readonly key: string;
  readonly label: string;
  readonly value: number | null;
  readonly textValue: string | null;
  readonly editorKind: EditorKind;
  readonly isUnknown: boolean;
  readonly isUserSet: boolean;
  readonly provenance: ProvenanceKind;
  readonly source: string;
  readonly lastVerified: string;
  readonly note: string | null;
};

/**
 * Resolution order, once, for every input on the analyzer:
 *   1. `state.independence.inputs[key]`  — set on this screen
 *   2. `state.assumptions[key]`          — the world-wide assumption other domains read
 *   3. the cited default
 * A `{t:'unknown'}` at step 1 or 2 wins: choosing "I do not know" is a real answer.
 */
function storedValue(state: WorldState, key: string): AssumptionValue | null {
  const own = state.independence.inputs[key];
  if (own !== undefined) return own;
  const shared = state.assumptions[key];
  if (shared !== undefined) return shared;
  return null;
}

function numberOf(v: AssumptionValue): number | null {
  switch (v.t) {
    case 'cents': return v.cents;
    case 'bp': return v.bp;
    case 'int': return v.n;
    case 'days': return v.days;
    case 'bool': return v.b ? 1 : 0;
    default: return null;
  }
}

function textOf(v: AssumptionValue): string | null {
  if (v.t === 'text') return v.s;
  if (v.t === 'date') return v.iso;
  return null;
}

type DefaultSpec = {
  readonly label: string;
  readonly editorKind: EditorKind;
  readonly value: number | null;
  readonly textValue: string | null;
  readonly provenance: ProvenanceKind;
  readonly source: string;
  readonly lastVerified: string;
  readonly note: string | null;
};

function resolve(state: WorldState, key: string, spec: DefaultSpec): ResolvedInput {
  const stored = storedValue(state, key);
  if (stored === null) {
    return {
      key,
      label: spec.label,
      value: spec.value,
      textValue: spec.textValue,
      editorKind: spec.editorKind,
      isUnknown: spec.value === null && spec.textValue === null,
      isUserSet: false,
      provenance: spec.provenance,
      source: spec.source,
      lastVerified: spec.lastVerified,
      note: spec.note,
    };
  }
  const n = numberOf(stored);
  const t = textOf(stored);
  return {
    key,
    label: spec.label,
    value: n,
    textValue: t,
    editorKind: spec.editorKind,
    isUnknown: stored.t === 'unknown',
    isUserSet: true,
    provenance: 'user',
    source: '',
    lastVerified: '',
    note: 'You set this. It replaces the cited default everywhere it is used.',
  };
}

/** The provider whose license type sets the Medicare differential. Deterministic by id. */
function primaryLicenseType(state: WorldState): LicenseType | null {
  const ids = Object.keys(state.observed.providers).slice().sort();
  for (const id of ids) {
    const p = state.observed.providers[id];
    if (p !== undefined && p.licenseType !== null) return p.licenseType;
  }
  return null;
}

/**
 * The Medicare-derived default for the own-contract 90837 rate.
 *   90837 national non-facility allowed x the license differential, ONE rounding.
 * For an LMFT: rate(16700, 7500) = 12525. That is handcalc case 1.
 */
export function medicareDerivedOwnRate90837(licenseType: LicenseType | null): Cents | null {
  const base = medicareAllowedCents('90837');
  if (base === null) return null;
  const lt: LicenseType = licenseType ?? 'LMFT';
  const differential: Bp = bpOf(medicareDifferentialBp(lt));
  return rate(cents(base), differential);
}

/**
 * INVARIANT I22 — THE ONE SOURCE OF TRUTH for the own-contract rate.
 *
 * The Independence Analyzer's break-even and the revenue ledger's contracted allowed for
 * 90837 at the same grain are the SAME number because they are the SAME call. It is a
 * user-owned assumption (`own.rate.90837`) with a Medicare-derived default, and it is
 * rendered with the assumption marker wherever it appears. This is how break-even can be the
 * headline while the analyzer still says, correctly, that commercial rates are unknowable.
 */
export function resolveOwnRate90837(state: WorldState): ResolvedInput {
  const derived = medicareDerivedOwnRate90837(primaryLicenseType(state));
  return resolve(state, INDEPENDENCE_KEYS.ownRate90837, {
    label: 'Your contracted rate, 90837',
    editorKind: 'cents',
    value: derived,
    textValue: null,
    provenance: 'user',
    source: '',
    lastVerified: OWN_CONTRACT_DEFAULTS.lastVerified,
    note: 'Your contracted commercial rate is not published anywhere. The default shown is '
      + 'derived from the Medicare fee schedule at your license differential; it is a starting '
      + 'point you own, not a figure anyone discovered. The revenue ledger reads this same '
      + 'value as the contracted allowed for 90837.',
  });
}

export function resolveOwnFixedCost(state: WorldState): ResolvedInput {
  return resolve(state, INDEPENDENCE_KEYS.ownFixedCostPerMonth, {
    label: 'Your fixed cost per month',
    editorKind: 'cents',
    value: OWN_CONTRACT_DEFAULTS.value.ownFixedCostCentsPerMonth,
    textValue: null,
    provenance: OWN_CONTRACT_DEFAULTS.provenance,
    source: OWN_CONTRACT_DEFAULTS.source,
    lastVerified: OWN_CONTRACT_DEFAULTS.lastVerified,
    note: 'Billing service, clearinghouse, credentialing help and the share of malpractice and '
      + 'software you would not pay on a platform. It accrues from the first month, including '
      + 'the months before your first payment arrives.',
  });
}

export function resolvePlatformKey(state: WorldState): string {
  const stored = storedValue(state, INDEPENDENCE_KEYS.platformKey);
  if (stored !== null) {
    const t = textOf(stored);
    if (t !== null && platformDefault(t) !== null) return t;
  }
  return DEFAULT_PLATFORM_KEY;
}

export function resolvePlatformRate(state: WorldState, platformKey: string): ResolvedInput {
  const d = platformDefault(platformKey);
  return resolve(state, INDEPENDENCE_KEYS.platformRate90837, {
    label: platformDisplayName(platformKey) + ' rate, 90837',
    editorKind: 'cents',
    value: d === null ? null : d.rate90837Cents,
    textValue: null,
    provenance: PLATFORM_DEFAULTS.provenance,
    source: PLATFORM_DEFAULTS.source,
    lastVerified: PLATFORM_DEFAULTS.lastVerified,
    note: d === null ? null : d.note,
  });
}

export function resolvePlatformFee(state: WorldState, platformKey: string): ResolvedInput {
  const d = platformDefault(platformKey);
  return resolve(state, INDEPENDENCE_KEYS.platformMonthlyFee, {
    label: platformDisplayName(platformKey) + ' fee per month',
    editorKind: 'cents',
    value: d === null ? null : d.monthlyFeeCents ?? 0,
    textValue: null,
    provenance: PLATFORM_DEFAULTS.provenance,
    source: PLATFORM_DEFAULTS.source,
    lastVerified: PLATFORM_DEFAULTS.lastVerified,
    note: d === null || d.monthlyFeeHighCents === null
      ? 'Zero where the platform charges no membership. Edit it if yours does.'
      : 'Commonly quoted between ' + money(cents(d.monthlyFeeCents ?? 0)) + ' and '
        + money(cents(d.monthlyFeeHighCents)) + ' a month. Edit it to what you pay.',
  });
}

export function resolveHorizonMonths(state: WorldState): ResolvedInput {
  const stored = storedValue(state, INDEPENDENCE_KEYS.horizonMonths);
  if (stored === null) {
    return {
      key: INDEPENDENCE_KEYS.horizonMonths,
      label: 'Horizon',
      value: state.independence.horizonMonths,
      textValue: null,
      editorKind: 'int',
      isUnknown: false,
      isUserSet: state.independence.horizonMonths !== RAMP_DEFAULTS.value.horizonMonths,
      provenance: 'user',
      source: RAMP_DEFAULTS.source,
      lastVerified: RAMP_DEFAULTS.lastVerified,
      note: 'How far ahead the ramp comparison looks. Shown, never hidden: a short horizon can '
        + 'reverse the answer, because your own contract earns nothing until it is effective.',
    };
  }
  return resolve(state, INDEPENDENCE_KEYS.horizonMonths, {
    label: 'Horizon',
    editorKind: 'int',
    value: RAMP_DEFAULTS.value.horizonMonths,
    textValue: null,
    provenance: 'user',
    source: RAMP_DEFAULTS.source,
    lastVerified: RAMP_DEFAULTS.lastVerified,
    note: null,
  });
}

export function resolveDiscountBp(state: WorldState): ResolvedInput {
  return resolve(state, INDEPENDENCE_KEYS.discountBpPerMonth, {
    label: 'Discount per month',
    editorKind: 'bp',
    value: RAMP_DEFAULTS.value.discountBpPerMonth,
    textValue: null,
    provenance: RAMP_DEFAULTS.provenance,
    source: RAMP_DEFAULTS.source,
    lastVerified: RAMP_DEFAULTS.lastVerified,
    note: RAMP_DEFAULTS.note,
  });
}

/**
 * The wait before your own contract pays anything. It is NOT computed here: A1 owns
 * days-to-first-dollar, and this analyzer consumes it. `observedLagDays` is that number, read
 * off the credentialing view; a user value overrides it, and a `null` stays unknown.
 */
export function resolveStartLagDays(
  state: WorldState,
  observedLagDays: number | null,
): ResolvedInput {
  return resolve(state, INDEPENDENCE_KEYS.startLagDays, {
    label: 'Days until your own contract pays',
    editorKind: 'days',
    value: observedLagDays,
    textValue: null,
    provenance: observedLagDays === null ? 'unknown' : 'estimated',
    source: 'https://www.panelist.example/methodology#first-dollar',
    lastVerified: PAYERS.lastVerified,
    note: observedLagDays === null
      ? 'No application has a projected decision date yet, so the wait is unknown. It is not '
        + 'zero — an unknown wait is not the same as no wait.'
      : 'Taken from the credentialing pipeline’s projected decision date. It is a payer '
        + 'processing target, not a promise.',
  });
}

export function resolveSessionsPerMonth(state: WorldState): ResolvedInput {
  return resolve(state, INDEPENDENCE_KEYS.sessionsPerMonth, {
    label: 'Sessions per month you expect',
    editorKind: 'int',
    value: null,
    textValue: null,
    provenance: 'unknown',
    source: '',
    lastVerified: '',
    note: 'Left unknown on purpose. The break-even answers "above how many", so it does not '
      + 'need this. Set it and the ramp comparison becomes a dollar figure as well.',
  });
}

/* ══════════════════════════════════ unit conversion ══════════════════════════════════ */

/**
 * Sessions per month -> sessions per week, in TENTHS, at 4.33 weeks per month.
 *   tenths = divRound(sessionsPerMonth * 1000, 433)
 * 39 per month -> divRound(39000, 433) = 90 tenths = "9.0" per week. The conversion is stated
 * on screen every time; units are never mixed silently.
 */
export function sessionsPerWeekTenths(sessionsPerMonth: number): number {
  return divRound(sessionsPerMonth * 1000, WEEKS_PER_MONTH_100);
}

/** Sessions per week -> sessions per month, rounding UP (you cannot half-attend a session). */
export function sessionsPerWeekToMonth(sessionsPerWeek: number): number {
  return ceilDiv(sessionsPerWeek * WEEKS_PER_MONTH_100, 100);
}

/* ═══════════════════════════════════ the crossover ═══════════════════════════════════
 * ONE function handles every case, so the monthly comparison and the ramp comparison cannot
 * disagree about what "the platform always wins" means.
 *
 *   monthlyDirect     = sessions x ownRate     - ownFixedCost
 *   monthlyPlatform   = sessions x platformRate - platformMonthlyFee
 *   direct - platform = sessions x perSessionDelta - fixedDelta
 * where perSessionDelta = ownRate - platformRate and fixedDelta = ownFixedCost - platformFee.
 * Direct wins when sessions x perSessionDelta > fixedDelta.
 * ══════════════════════════════════════════════════════════════════════════════════════ */

export type Crossover =
  /** Direct wins at and above `sessionsPerMonth`. */
  | { readonly k: 'crossover'; readonly sessionsPerMonth: number; readonly beyondCapacity: boolean }
  /** Direct wins at every volume, including zero. */
  | { readonly k: 'direct_always' }
  /** The platform wins at every volume; there is no crossover to find. */
  | { readonly k: 'platform_always' }
  /** The two are identical at every volume — no denominator, and no decision to make. */
  | { readonly k: 'identical' }
  /** Reversed: direct wins BELOW `maxSessionsPerMonth` and the platform overtakes above it. */
  | { readonly k: 'reversed'; readonly maxSessionsPerMonth: number }
  /** At least one input is unknown. It is NOT assumed to be zero. */
  | { readonly k: 'unknown'; readonly missingKeys: readonly string[] };

/**
 * Every crossover case, each with a sensible answer rather than a number.
 * The zero denominator never reaches a division: it is decided before any division happens.
 */
export function crossoverOf(
  fixedDelta: number,
  perSessionDelta: number,
  capacityPerMonth: number,
): Crossover {
  if (perSessionDelta === 0) {
    if (fixedDelta === 0) return { k: 'identical' };
    return fixedDelta < 0 ? { k: 'direct_always' } : { k: 'platform_always' };
  }
  if (perSessionDelta > 0) {
    if (fixedDelta <= 0) return { k: 'direct_always' };
    const n = ceilDiv(fixedDelta, perSessionDelta);
    return { k: 'crossover', sessionsPerMonth: n, beyondCapacity: n > capacityPerMonth };
  }
  if (fixedDelta >= 0) return { k: 'platform_always' };
  const maxN = ceilDiv(0 - fixedDelta, 0 - perSessionDelta) - 1;
  return { k: 'reversed', maxSessionsPerMonth: maxN };
}

export type BreakEvenInput = {
  readonly ownRateCents: number | null;
  readonly platformRateCents: number | null;
  readonly ownFixedCostCents: number | null;
  readonly platformMonthlyFeeCents: number | null;
  readonly capacityPerMonth: number;
};

export function breakEven(i: BreakEvenInput): Crossover {
  const missing: string[] = [];
  if (i.ownRateCents === null) missing.push(INDEPENDENCE_KEYS.ownRate90837);
  if (i.platformRateCents === null) missing.push(INDEPENDENCE_KEYS.platformRate90837);
  if (i.ownFixedCostCents === null) missing.push(INDEPENDENCE_KEYS.ownFixedCostPerMonth);
  if (i.platformMonthlyFeeCents === null) missing.push(INDEPENDENCE_KEYS.platformMonthlyFee);
  if (missing.length > 0) return { k: 'unknown', missingKeys: missing };

  const ownRate = i.ownRateCents ?? 0;
  const platformRate = i.platformRateCents ?? 0;
  const ownFixed = i.ownFixedCostCents ?? 0;
  const fee = i.platformMonthlyFeeCents ?? 0;
  return crossoverOf(ownFixed - fee, ownRate - platformRate, i.capacityPerMonth);
}

/** Monthly net at a given volume. Null in, null out — never zero in. */
export function monthlyNet(
  sessions: number | null,
  rateCents: number | null,
  fixedCents: number | null,
): Cents | null {
  if (sessions === null || rateCents === null || fixedCents === null) return null;
  const gross = timesUnits(cents(rateCents), sessions);
  return cents(gross - fixedCents);
}

/* ═══════════════════════════════════════ the ramp ═══════════════════════════════════════
 * Your own contract earns NOTHING until it is effective, while its fixed cost runs from month
 * one. Over a finite horizon that can invert the monthly answer entirely, which is the whole
 * reason this section exists.
 *
 * Discounting is SIMPLE, not compound, and is zero by default: month m carries the weight
 * `max(0, 10000 - discountBp * (m - 1))` in basis points. Working in bp-months keeps the
 * arithmetic integral, so the ramp crossover is exact rather than a float comparison.
 * ═════════════════════════════════════════════════════════════════════════════════════════ */

export type RampMonth = {
  readonly month: number;
  readonly earning: boolean;
  readonly weightBp: number;
  readonly directCents: Cents | null;
  readonly platformCents: Cents | null;
  readonly cumulativeDirectCents: Cents | null;
  readonly cumulativePlatformCents: Cents | null;
};

export type RampInput = {
  readonly sessionsPerMonth: number | null;
  readonly ownRateCents: number | null;
  readonly platformRateCents: number | null;
  readonly ownFixedCostCents: number | null;
  readonly platformMonthlyFeeCents: number | null;
  readonly horizonMonths: number;
  readonly startLagDays: number | null;
  readonly discountBpPerMonth: number;
  readonly capacityPerMonth: number;
};

/** The wait converted to whole months, ROUNDING UP, at 30 days per ramp month. */
export function lagMonthsOf(startLagDays: number | null): number | null {
  if (startLagDays === null) return null;
  if (startLagDays <= 0) return 0;
  return ceilDiv(startLagDays, RAMP_DEFAULTS.value.daysPerRampMonth);
}

function weightBpFor(month: number, discountBpPerMonth: number): number {
  const w = 10_000 - discountBpPerMonth * (month - 1);
  return w < 0 ? 0 : w;
}

export type RampResult = {
  readonly months: readonly RampMonth[];
  /** Basis-point-months in which your own contract is earning. */
  readonly earningWeightBpMonths: number;
  /** Basis-point-months across the whole horizon. */
  readonly totalWeightBpMonths: number;
  readonly lagMonths: number | null;
  readonly crossover: Crossover;
  readonly totalDirectCents: Cents | null;
  readonly totalPlatformCents: Cents | null;
};

export function ramp(i: RampInput): RampResult {
  const lagMonths = lagMonthsOf(i.startLagDays);
  const horizon = i.horizonMonths < 1 ? 1 : i.horizonMonths;

  let earningWeight = 0;
  let totalWeight = 0;
  const months: RampMonth[] = [];
  let cumDirect = 0;
  let cumPlatform = 0;
  let cumKnown = true;

  for (let m = 1; m <= horizon; m += 1) {
    const weightBp = weightBpFor(m, i.discountBpPerMonth);
    const earning = lagMonths !== null && m > lagMonths;
    totalWeight += weightBp;
    if (earning) earningWeight += weightBp;

    const grossDirect = earning
      ? monthlyNet(i.sessionsPerMonth, i.ownRateCents, i.ownFixedCostCents)
      : monthlyNet(0, i.ownRateCents, i.ownFixedCostCents);
    const grossPlatform = monthlyNet(
      i.sessionsPerMonth, i.platformRateCents, i.platformMonthlyFeeCents,
    );
    const directKnown = lagMonths !== null && grossDirect !== null;
    const directCents = directKnown && grossDirect !== null
      ? cents(divRound(grossDirect * weightBp, 10_000))
      : null;
    const platformCents = grossPlatform === null
      ? null
      : cents(divRound(grossPlatform * weightBp, 10_000));

    if (directCents === null || platformCents === null) cumKnown = false;
    if (cumKnown && directCents !== null && platformCents !== null) {
      cumDirect += directCents;
      cumPlatform += platformCents;
    }

    months.push({
      month: m,
      earning,
      weightBp,
      directCents,
      platformCents,
      cumulativeDirectCents: cumKnown ? cents(cumDirect) : null,
      cumulativePlatformCents: cumKnown ? cents(cumPlatform) : null,
    });
  }

  const missing: string[] = [];
  if (i.ownRateCents === null) missing.push(INDEPENDENCE_KEYS.ownRate90837);
  if (i.platformRateCents === null) missing.push(INDEPENDENCE_KEYS.platformRate90837);
  if (i.ownFixedCostCents === null) missing.push(INDEPENDENCE_KEYS.ownFixedCostPerMonth);
  if (i.platformMonthlyFeeCents === null) missing.push(INDEPENDENCE_KEYS.platformMonthlyFee);
  if (lagMonths === null) missing.push(INDEPENDENCE_KEYS.startLagDays);

  const crossover: Crossover = missing.length > 0
    ? { k: 'unknown', missingKeys: missing }
    : crossoverOf(
      ((i.ownFixedCostCents ?? 0) - (i.platformMonthlyFeeCents ?? 0)) * totalWeight,
      (i.ownRateCents ?? 0) * earningWeight - (i.platformRateCents ?? 0) * totalWeight,
      i.capacityPerMonth,
    );

  const last = months[months.length - 1];
  return {
    months,
    earningWeightBpMonths: earningWeight,
    totalWeightBpMonths: totalWeight,
    lagMonths,
    crossover,
    totalDirectCents: last === undefined ? null : last.cumulativeDirectCents,
    totalPlatformCents: last === undefined ? null : last.cumulativePlatformCents,
  };
}

/* ═════════════════════════════════ sentence templating ═════════════════════════════════
 * Deterministic templates. No LLM anywhere in this product.
 * ══════════════════════════════════════════════════════════════════════════════════════ */

export function sessionsPerWeekDisplay(sessionsPerMonth: number): string {
  return oneDecimal(sessionsPerWeekTenths(sessionsPerMonth));
}

export const WEEKS_PER_MONTH_DISPLAY = twoDecimal(WEEKS_PER_MONTH_100);

const CONVERSION_CLAUSE =
  ' (at ' + WEEKS_PER_MONTH_DISPLAY + ' weeks per month)';

export function sensitivitySentence(c: Crossover, platformName: string): string {
  switch (c.k) {
    case 'crossover': {
      const perWeek = sessionsPerWeekDisplay(c.sessionsPerMonth);
      const head = 'Holding your own contract beats ' + platformName + ' above '
        + perWeek + ' sessions a week — ' + integer(c.sessionsPerMonth) + ' a month'
        + CONVERSION_CLAUSE + '. Below that, ' + platformName + ' wins.';
      if (!c.beyondCapacity) return head;
      return head + ' That crossover is past a full clinical week, so on these inputs the '
        + 'platform wins at any volume you could actually work.';
    }
    case 'direct_always':
      return 'On these inputs, holding your own contract wins at every session volume — your '
        + 'own rate is at least as high and your fixed cost is no greater. There is no '
        + 'crossover to find.';
    case 'platform_always':
      return 'On these inputs, ' + platformName + ' wins at every session volume. Your own '
        + 'contract never catches up, so there is no break-even volume — only a decision about '
        + 'whether the inputs are right.';
    case 'identical':
      return 'On these inputs the two are identical at every volume: same rate, same fixed '
        + 'cost. There is nothing here to divide, and nothing to decide on money alone.';
    case 'reversed':
      return 'These inputs run the other way: your own contract costs less to run but pays '
        + 'less per session, so it wins up to ' + integer(c.maxSessionsPerMonth)
        + ' sessions a month — ' + sessionsPerWeekDisplay(c.maxSessionsPerMonth)
        + ' a week' + CONVERSION_CLAUSE + ' — and ' + platformName + ' overtakes it above that.';
    case 'unknown':
      return 'One of the four inputs is unknown, so there is no break-even to state. An '
        + 'unknown input is not zero, and Panelist will not treat it as zero. Open the '
        + 'assumptions drawer and set it.';
    default: {
      const never: never = c;
      return String(never);
    }
  }
}

export function breakEvenMonthLabel(c: Crossover): string {
  if (c.k === 'crossover') return integer(c.sessionsPerMonth) + ' sessions/month';
  if (c.k === 'reversed') return 'up to ' + integer(c.maxSessionsPerMonth) + ' sessions/month';
  return 'unknown';
}

export function breakEvenWeekLabel(c: Crossover): string {
  if (c.k === 'crossover') return sessionsPerWeekDisplay(c.sessionsPerMonth);
  if (c.k === 'reversed') return sessionsPerWeekDisplay(c.maxSessionsPerMonth);
  return 'unknown';
}

export function whyNotComputable(c: Crossover): string | null {
  switch (c.k) {
    case 'crossover': return null;
    case 'reversed': return null;
    case 'unknown':
      return 'Unknown inputs: ' + c.missingKeys.join(', ')
        + '. An unknown stays unknown; it never becomes zero.';
    case 'direct_always':
      return 'There is no crossover: your own contract is ahead at every volume.';
    case 'platform_always':
      return 'There is no crossover: the platform is ahead at every volume.';
    case 'identical':
      return 'There is no crossover: the two lines are the same line.';
    default: {
      const never: never = c;
      return String(never);
    }
  }
}

/* ═══════════════════════════════════════ exit cost ═══════════════════════════════════════ */

export type ExitCostRow = {
  readonly payerId: PayerId;
  readonly payerLabel: string;
  readonly platformKey: string;
  readonly platformLabel: string;
  readonly heldByPlatform: boolean;
  readonly activeClientsLabel: string;
  readonly activeClientsAreUnknown: boolean;
  readonly observedClaimsLabel: string;
  readonly whatIsUnknown: string;
};

export function contractHeldKey(payerId: PayerId, platformKey: string): string {
  return payerId + '|' + platformKey;
}

function claimsAtPayer(state: WorldState, payerId: PayerId): number {
  let n = 0;
  for (const id of Object.keys(state.observed.claims).slice().sort()) {
    const c = state.observed.claims[id];
    if (c !== undefined && c.payerId === payerId) n += 1;
  }
  return n;
}

export function exitCostRows(state: WorldState, platformKey: string): readonly ExitCostRow[] {
  const label = platformDisplayName(platformKey);
  const rows: ExitCostRow[] = [];
  for (const payerId of PAYER_IDS) {
    const held = state.independence.contractsHeldByPlatform[contractHeldKey(payerId, platformKey)]
      ?? false;
    const clients = storedValue(state, EXIT_ACTIVE_CLIENTS_PREFIX + payerId);
    const n = clients === null ? null : numberOf(clients);
    const def = payer(payerId);
    rows.push({
      payerId,
      payerLabel: def === null ? payerId : def.displayName,
      platformKey,
      platformLabel: label,
      heldByPlatform: held,
      activeClientsLabel: n === null ? 'unknown' : integer(n),
      activeClientsAreUnknown: n === null,
      observedClaimsLabel: integer(claimsAtPayer(state, payerId)),
      whatIsUnknown: held
        ? 'This contract sits under ' + label + '’s tax ID, not yours. Whether these clients '
          + 'keep in-network coverage after you leave depends on the plan and the contract, and '
          + 'nothing visible here answers it.'
        : 'Not marked as held under ' + label + '’s tax ID. If it is, mark it — the exit '
          + 'question only applies to contracts you do not hold.',
    });
  }
  return rows;
}

export function exitCostSummary(rows: readonly ExitCostRow[], platformLabel: string): string {
  let held = 0;
  let unknownClients = 0;
  for (const r of rows) {
    if (r.heldByPlatform) {
      held += 1;
      if (r.activeClientsAreUnknown) unknownClients += 1;
    }
  }
  if (held === 0) {
    return 'No contract here is marked as held under ' + platformLabel + '’s tax ID, so there '
      + 'is no exit exposure to show yet. Mark the ones that are.';
  }
  const head = integer(held) + (held === 1 ? ' contract sits' : ' contracts sit')
    + ' under ' + platformLabel + '’s tax ID rather than yours.';
  if (unknownClients === 0) return head;
  return head + ' For ' + integer(unknownClients) + ' of them the number of active clients is '
    + 'unknown, and it is left unknown rather than filled in with a zero.';
}

/* ═════════════════════════════════════ scenario ranking ═════════════════════════════════════
 * A SECONDARY surface, and deliberately not an NPV optimizer over unknowable inputs. Every
 * criterion below is computable from the payer catalog. `net_income` is shown and EXCLUDED,
 * because a commercial contracted rate is not published by anyone.
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

export type RankedDimension = {
  readonly dimension: ScenarioRankingDimension;
  readonly label: string;
  readonly rawLabel: string;
  readonly normalizedBp: number | null;
  readonly weightBp: number;
  readonly scored: boolean;
};

export type RankedScenario = {
  readonly scenarioKey: string;
  readonly label: string;
  readonly rank: number;
  readonly scoreBp: number;
  readonly scoreLabel: string;
  readonly dimensions: readonly RankedDimension[];
};

type RawRow = {
  readonly payerId: PayerId;
  readonly label: string;
  readonly raw: Readonly<Record<string, number | null>>;
  readonly rawLabels: Readonly<Record<string, string>>;
};

function rawRows(): readonly RawRow[] {
  const out: RawRow[] = [];
  for (const p of PAYERS.value) {
    const effort = routeEffort(p.route);
    const spread = p.p90Days - p.p50Days;
    const effortScore = effort === null ? null : effort * 10 + spread;
    const retro = p.id === 'mcr' ? MEDICARE_RETRO_DAYS.value : 0;
    out.push({
      payerId: p.id,
      label: p.displayName,
      raw: {
        time_to_first_dollar: p.p50Days,
        admin_burden: effortScore,
        client_continuity_risk: p.timelyFilingDays,
        rate_control: retro,
        net_income: null,
      },
      rawLabels: {
        time_to_first_dollar: integer(p.p50Days) + ' days (median)',
        admin_burden: effort === null
          ? 'unknown'
          : integer(effort) + ' route effort, ' + integer(spread) + '-day spread',
        client_continuity_risk: integer(p.timelyFilingDays) + ' days to file',
        rate_control: integer(retro) + ' retro days',
        net_income: p.id === 'mcr'
          ? moneyOrUnknown(medicareDerivedOwnRate90837('LMFT')) + ' (statutory)'
          : 'unknown — not published',
      },
    });
  }
  return out;
}

function normalize(
  values: readonly (number | null)[],
  lowerIsBetter: boolean,
): readonly (number | null)[] {
  let lo: number | null = null;
  let hi: number | null = null;
  for (const v of values) {
    if (v === null) continue;
    if (lo === null || v < lo) lo = v;
    if (hi === null || v > hi) hi = v;
  }
  if (lo === null || hi === null) return values.map(() => null);
  const span = hi - lo;
  return values.map((v) => {
    if (v === null) return null;
    // Nothing to discriminate on: everyone gets the neutral midpoint, never free points.
    if (span === 0) return 5_000;
    const positionBp = divRound((v - lo) * 10_000, span);
    return lowerIsBetter ? 10_000 - positionBp : positionBp;
  });
}

export function rankScenarios(state: WorldState): readonly RankedScenario[] {
  const rows = rawRows();
  const normalized: Record<string, readonly (number | null)[]> = {};
  for (const c of RANKING_CRITERIA) {
    normalized[c.dimension] = c.scored
      ? normalize(rows.map((r) => r.raw[c.dimension] ?? null), c.lowerIsBetter)
      : rows.map(() => null);
  }

  const scored: { readonly row: RawRow; readonly dims: readonly RankedDimension[]; readonly scoreBp: number }[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (row === undefined) continue;
    const dims: RankedDimension[] = [];
    let weighted = 0;
    let weightSum = 0;
    for (const c of RANKING_CRITERIA) {
      const weightBp = state.independence.weightsBp[c.dimension];
      const col = normalized[c.dimension] ?? [];
      const norm = col[i] ?? null;
      if (c.scored && norm !== null) {
        weighted += norm * weightBp;
        weightSum += weightBp;
      }
      dims.push({
        dimension: c.dimension,
        label: c.label,
        rawLabel: row.rawLabels[c.dimension] ?? 'unknown',
        normalizedBp: norm,
        weightBp,
        scored: c.scored && norm !== null,
      });
    }
    const scoreBp = weightSum === 0 ? 0 : divRound(weighted, weightSum);
    scored.push({ row, dims, scoreBp });
  }

  // Total order, ties broken on id. Never iterate an object for ordered output.
  const ordered = scored.slice().sort((a, b) => {
    const d = b.scoreBp - a.scoreBp;
    if (d !== 0) return d;
    return a.row.payerId < b.row.payerId ? -1 : a.row.payerId > b.row.payerId ? 1 : 0;
  });

  return ordered.map((s, idx) => ({
    scenarioKey: s.row.payerId,
    label: s.row.label,
    rank: idx + 1,
    scoreBp: s.scoreBp,
    scoreLabel: percent(s.scoreBp),
    dimensions: s.dims,
  }));
}

export const RANKING_CAUTION =
  'This ranking is a secondary surface, and it is a way to see your own weights rather than a '
  + 'forecast. Every criterion it scores is computable; the one criterion that would matter '
  + 'most — what each plan would actually pay you — is not published by anyone, so it is shown '
  + 'and excluded rather than guessed at.';

export const EXCLUDED_DIMENSION_NOTE = (() => {
  for (const c of RANKING_CRITERIA) {
    if (!c.scored && c.notScoredBecause !== null) return c.label + ': ' + c.notScoredBecause;
  }
  return '';
})();

/* ═══════════════════════════════════════ capacity ═══════════════════════════════════════ */

/** Full-time sessions per month, rounding UP from the weekly figure. */
export function fullTimeCapacityPerMonth(): number {
  return sessionsPerWeekToMonth(FULL_TIME_SESSIONS_PER_WEEK.value);
}

/* ═════════════════════════════════ formatted pass-throughs ═════════════════════════════════
 * `view/` has no arithmetic, so every display string is produced here.
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

export function inputDisplay(i: ResolvedInput): string {
  if (i.isUnknown) return 'unknown';
  if (i.textValue !== null) return i.textValue;
  if (i.value === null) return 'unknown';
  switch (i.editorKind) {
    case 'cents': return money(cents(i.value));
    case 'bp': return percent(bpOf(i.value));
    case 'days': return integer(i.value) + (i.value === 1 ? ' day' : ' days');
    case 'int': return integer(i.value);
    case 'bool': return i.value === 0 ? 'no' : 'yes';
    default: return integer(i.value);
  }
}

export function monthsDisplay(n: number | null): string {
  if (n === null) return 'unknown';
  return integer(n) + (n === 1 ? ' month' : ' months');
}

export function platformKeysInOrder(): readonly string[] {
  return PLATFORM_KEY_ORDER;
}

export function routeEffortTableSource(): string {
  return ROUTE_EFFORT.source;
}
