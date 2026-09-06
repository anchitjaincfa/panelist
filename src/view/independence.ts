/**
 * A4 — the Independence Analyzer (headline surface).
 * NO ARITHMETIC IN THIS FILE. Every number arrives already formatted from `engine/`.
 *
 * Output is a BREAK-EVEN SESSION VOLUME plus a SENSITIVITY STATEMENT plus an EXIT-COST PANEL.
 * Every named-platform figure is a user-editable input with a cited default: a factual
 * assertion becomes a modeling assumption the user owns.
 *
 * Provenance goes on INPUTS, not outputs. Output numbers carry at most one subtle marker
 * meaning "depends on an assumption you can edit".
 *
 * SEAMS. Two numbers on this screen belong to other domains and are CONSUMED, never
 * re-derived:
 *   - the own-contract 90837 rate comes from `engine/independence.resolveOwnRate90837`, the
 *     one function the revenue ledger also reads (invariant I22). `ownRateAgreesWithLedger`
 *     compares it byte-for-byte with A3's fee-schedule row when A3 publishes one.
 *   - days-to-first-dollar comes from A1: the minimum `expectedByP50.fromToday` across the
 *     credentialing pipeline. That is a comparison, not a calculation.
 */
import type { WorldState } from '../core/world';
import {
  breakEvenMonthLabel, breakEvenWeekLabel, breakEven, exitCostRows, exitCostSummary,
  fullTimeCapacityPerMonth, inputDisplay, monthsDisplay, ramp, rankScenarios,
  resolveDiscountBp, resolveHorizonMonths, resolveOwnFixedCost, resolveOwnRate90837,
  resolvePlatformFee, resolvePlatformKey, resolvePlatformRate, resolveSessionsPerMonth,
  resolveStartLagDays, sensitivitySentence, whyNotComputable,
  EXCLUDED_DIMENSION_NOTE, RANKING_CAUTION, WEEKS_PER_MONTH_DISPLAY,
  type Crossover, type ResolvedInput,
} from '../engine/independence';
import { money } from '../engine/format';
import { initial, world } from '../engine/step';
import { DEFAULT_SCENARIO_ID, scenario } from '../fixtures/worlds/index';
import {
  CORRECTIONS_ADDRESS, CORRECTIONS_NOTICE, CREDENTIALING_VENDORS, EXIT_UNKNOWNS_NOTICE,
  INDEPENDENCE_KEYS, PLATFORM_DEFAULTS, PLATFORM_KEY_ORDER, PROVENANCE_ON_INPUTS_NOTICE,
  SOURCING_TIERS, TIER_A_QUOTES, TIER_B_REPORTS, TIER_C_NOTICE, TIER_C_THEMES,
  platformDefault, platformDisplayName, tierAQuoteFor,
} from '../data/rulebook/platforms';
import { PROVIDERS_PER_100K_GROWTH } from '../data/rulebook/benchmarks';
import { FABRICATED_STAT_NOTE } from '../data/rulebook/index';
import { pipelineView } from './credentialing';
import { feeScheduleView } from './revenue';
import type {
  CitationModel, PageHeader, ScreenModel, Sourced, StatTileModel, TableModel, Text,
} from './primitives';
import { NOT_AFFILIATED_NOTICE, sourced } from './primitives';

export type AssumptionRowModel = {
  readonly key: string;
  readonly label: Text;
  /** Already formatted. `"unknown"` when the user has not supplied a knowable value. */
  readonly displayValue: Text;
  readonly editorKind: 'cents' | 'bp' | 'int' | 'days' | 'bool' | 'text' | 'date';
  readonly isUnknown: boolean;
  readonly isUserSet: boolean;
  readonly citation: CitationModel | null;
};

export type AssumptionsDrawerView = {
  readonly rows: readonly AssumptionRowModel[];
  readonly unknownNotice: Text;
};

export type BreakEvenView = {
  /** e.g. "39 sessions/month" — a ceil quantity, computed in engine. */
  readonly sessionsPerMonthLabel: Text;
  /** e.g. "9.0" — one decimal, 4.33 weeks/month, conversion stated never implied. */
  readonly sessionsPerWeekLabel: Text;
  readonly weeksPerMonthLabel: Text;
  /** The headline sentence, templated deterministically in engine. */
  readonly sensitivityStatement: Text;
  readonly ownRateLabel: Text;
  readonly platformRateLabel: Text;
  readonly ownFixedCostLabel: Text;
  readonly platformFeeLabel: Text;
  readonly isComputable: boolean;
  readonly whyNotComputable: Text | null;
  readonly dependsOnAssumptionKeys: readonly string[];
};

export type RampView = {
  /** Direct earns $0 until the projected effective date; the lag is explicit, never hidden. */
  readonly startLagLabel: Text;
  readonly horizonLabel: Text;
  readonly discountRateLabel: Text;
  /** Which session volume the cumulative columns are evaluated at, stated never implied. */
  readonly volumeAssumptionLabel: Text;
  readonly table: TableModel;
};

export type ExitCostRowModel = {
  readonly payerLabel: Text;
  readonly platformLabel: Text;
  readonly heldByPlatform: boolean;
  readonly activeClientsLabel: Text;
  readonly whatIsUnknown: Text;
};

export type ExitCostView = {
  readonly rows: readonly ExitCostRowModel[];
  readonly summary: Text;
  readonly unknownsNotice: Text;
};

export type PlatformCardModel = {
  readonly platformKey: string;
  readonly displayName: Text;
  readonly rate90837: Sourced<Text>;
  readonly monthlyFee: Sourced<Text>;
  readonly tier: 'A' | 'B' | 'C';
  readonly quote: Text | null;
  readonly quoteSource: string | null;
  readonly retrievedOn: string | null;
};

export type ScenarioRankRowModel = {
  readonly scenarioKey: string;
  readonly label: Text;
  readonly rank: number;
  readonly scoreLabel: Text;
  readonly perDimension: Readonly<Record<string, Text>>;
  readonly dependsOnAssumptionKeys: readonly string[];
};

export type ScenarioRankingView = {
  readonly rows: readonly ScenarioRankRowModel[];
  readonly weights: TableModel;
  readonly caution: Text;
};

export type MethodologyView = {
  readonly sections: readonly { readonly heading: Text; readonly body: Text }[];
  readonly citations: readonly CitationModel[];
  readonly correctionsAddress: Text;
  readonly notAffiliatedNotice: Text;
};

const HEADER: PageHeader = {
  title: 'Independence Analyzer',
  subtitle: 'Hold your own contract, or join a platform.',
  syntheticDataNotice: true,
};

const UNKNOWN: Text = 'unknown';

/* ───────────────────────────── shared, arithmetic-free helpers ───────────────────────────── */

function citationOf(i: ResolvedInput): CitationModel | null {
  if (i.source.length === 0 && i.note === null) return null;
  return {
    label: i.label,
    source: i.source,
    lastVerified: i.lastVerified,
    provenance: i.provenance,
    note: i.note,
  };
}

function assumptionRow(i: ResolvedInput): AssumptionRowModel {
  return {
    key: i.key,
    label: i.label,
    displayValue: inputDisplay(i),
    editorKind: i.editorKind,
    isUnknown: i.isUnknown || i.value === null,
    isUserSet: i.isUserSet,
    citation: citationOf(i),
  };
}

/**
 * Days to first dollar, CONSUMED from A1. `Day.fromToday` is already an integer computed by
 * the credentialing engine; picking the smallest of them is a comparison, not arithmetic.
 * `null` when A1 has nothing to project — and `null` stays unknown, it never becomes zero.
 */
export function observedStartLagDays(state: WorldState): number | null {
  let best: number | null = null;
  for (const app of pipelineView(state).applications) {
    const d = app.expectedByP50.fromToday;
    if (best === null || d < best) best = d;
  }
  return best;
}

/**
 * SEAM CHECK for invariant I22, expressed as a string comparison so `view/` stays free of
 * arithmetic. Returns `null` when A3's fee schedule has no 90837 row yet.
 */
export function ownRateAgreesWithLedger(state: WorldState): boolean | null {
  const own = resolveOwnRate90837(state);
  if (own.value === null) return null;
  const mine = money(own.value);
  for (const row of feeScheduleView(state).rows) {
    if (row.cptLabel === '90837') return row.allowedLabel === mine;
  }
  return null;
}

function crossoverOfState(state: WorldState): Crossover {
  const platformKey = resolvePlatformKey(state);
  return breakEven({
    ownRateCents: resolveOwnRate90837(state).value,
    platformRateCents: resolvePlatformRate(state, platformKey).value,
    ownFixedCostCents: resolveOwnFixedCost(state).value,
    platformMonthlyFeeCents: resolvePlatformFee(state, platformKey).value,
    capacityPerMonth: fullTimeCapacityPerMonth(),
  });
}

/* ────────────────────────────────────── the views ────────────────────────────────────── */

export function breakEvenView(state: WorldState): BreakEvenView {
  const platformKey = resolvePlatformKey(state);
  const own = resolveOwnRate90837(state);
  const platformRate = resolvePlatformRate(state, platformKey);
  const ownFixed = resolveOwnFixedCost(state);
  const fee = resolvePlatformFee(state, platformKey);
  const c = crossoverOfState(state);
  return {
    sessionsPerMonthLabel: breakEvenMonthLabel(c),
    sessionsPerWeekLabel: breakEvenWeekLabel(c),
    weeksPerMonthLabel: WEEKS_PER_MONTH_DISPLAY,
    sensitivityStatement: sensitivitySentence(c, platformDisplayName(platformKey)),
    ownRateLabel: inputDisplay(own),
    platformRateLabel: inputDisplay(platformRate),
    ownFixedCostLabel: inputDisplay(ownFixed),
    platformFeeLabel: inputDisplay(fee),
    isComputable: c.k === 'crossover' || c.k === 'reversed',
    whyNotComputable: whyNotComputable(c),
    dependsOnAssumptionKeys: [
      own.key, platformRate.key, ownFixed.key, fee.key,
    ],
  };
}

export function rampView(state: WorldState): RampView {
  const platformKey = resolvePlatformKey(state);
  const horizon = resolveHorizonMonths(state);
  const discount = resolveDiscountBp(state);
  const lag = resolveStartLagDays(state, observedStartLagDays(state));
  const sessions = resolveSessionsPerMonth(state);
  // When you have not said how busy you expect to be, the ramp is evaluated AT the monthly
  // break-even volume and says so. That is a stated assumption, not a hidden default.
  const c = crossoverOfState(state);
  const assumedVolume = sessions.value ?? (c.k === 'crossover' ? c.sessionsPerMonth : null);
  const r = ramp({
    sessionsPerMonth: assumedVolume,
    ownRateCents: resolveOwnRate90837(state).value,
    platformRateCents: resolvePlatformRate(state, platformKey).value,
    ownFixedCostCents: resolveOwnFixedCost(state).value,
    platformMonthlyFeeCents: resolvePlatformFee(state, platformKey).value,
    horizonMonths: horizon.value ?? 24,
    startLagDays: lag.value,
    discountBpPerMonth: discount.value ?? 0,
    capacityPerMonth: fullTimeCapacityPerMonth(),
  });

  const table: TableModel = {
    columns: [
      { key: 'month', label: 'Month', align: 'left', numericLike: true },
      { key: 'earning', label: 'Own contract', align: 'left', numericLike: false },
      { key: 'direct', label: 'Yours, cumulative', align: 'right', numericLike: true },
      { key: 'platform', label: platformDisplayName(platformKey) + ', cumulative', align: 'right', numericLike: true },
    ],
    rows: r.months.map((m) => ({
      id: 'm' + String(m.month),
      cells: {
        month: String(m.month),
        earning: m.earning ? 'earning' : 'not yet effective',
        direct: m.cumulativeDirectCents === null ? UNKNOWN : money(m.cumulativeDirectCents),
        platform: m.cumulativePlatformCents === null ? UNKNOWN : money(m.cumulativePlatformCents),
      },
      tone: m.earning ? 'ok' : 'warn',
      href: null,
    })),
    emptyMessage: 'Set a horizon to see the ramp.',
  };

  return {
    startLagLabel: lag.value === null
      ? UNKNOWN
      : inputDisplay(lag) + ' (' + monthsDisplay(r.lagMonths) + ' of the horizon)',
    horizonLabel: monthsDisplay(horizon.value),
    discountRateLabel: inputDisplay(discount) + ' per month, simple — not compound',
    volumeAssumptionLabel: assumedVolume === null
      ? 'No session volume to evaluate at, so the cumulative columns stay unknown.'
      : (sessions.value === null
        ? 'Evaluated at the monthly break-even volume of ' + String(assumedVolume)
          + ' sessions a month, because you have not set your own. Set it in the drawer.'
        : 'Evaluated at the ' + String(assumedVolume) + ' sessions a month you set.'),
    table,
  };
}

/** The ramp can invert the monthly answer over a finite horizon. That sentence is computed. */
export function rampSensitivity(state: WorldState): Text {
  const platformKey = resolvePlatformKey(state);
  const horizon = resolveHorizonMonths(state);
  const lag = resolveStartLagDays(state, observedStartLagDays(state));
  const cx = crossoverOfState(state);
  const r = ramp({
    sessionsPerMonth: resolveSessionsPerMonth(state).value
      ?? (cx.k === 'crossover' ? cx.sessionsPerMonth : null),
    ownRateCents: resolveOwnRate90837(state).value,
    platformRateCents: resolvePlatformRate(state, platformKey).value,
    ownFixedCostCents: resolveOwnFixedCost(state).value,
    platformMonthlyFeeCents: resolvePlatformFee(state, platformKey).value,
    horizonMonths: horizon.value ?? 24,
    startLagDays: lag.value,
    discountBpPerMonth: resolveDiscountBp(state).value ?? 0,
    capacityPerMonth: fullTimeCapacityPerMonth(),
  });
  return 'Over ' + monthsDisplay(horizon.value) + ', counting the wait: '
    + sensitivitySentence(r.crossover, platformDisplayName(platformKey));
}

export function exitCostView(state: WorldState): ExitCostView {
  const platformKey = resolvePlatformKey(state);
  const rows = exitCostRows(state, platformKey);
  return {
    rows: rows.map((r) => ({
      payerLabel: r.payerLabel,
      platformLabel: r.platformLabel,
      heldByPlatform: r.heldByPlatform,
      activeClientsLabel: r.activeClientsLabel,
      whatIsUnknown: r.whatIsUnknown,
    })),
    summary: exitCostSummary(rows, platformDisplayName(platformKey)),
    unknownsNotice: EXIT_UNKNOWNS_NOTICE,
  };
}

export function exitCostTable(state: WorldState): TableModel {
  const platformKey = resolvePlatformKey(state);
  const rows = exitCostRows(state, platformKey);
  return {
    columns: [
      { key: 'payer', label: 'Contract', align: 'left', numericLike: false },
      { key: 'tin', label: 'Held under', align: 'left', numericLike: false },
      { key: 'clients', label: 'Active clients', align: 'right', numericLike: true },
      { key: 'claims', label: 'Claims observed', align: 'right', numericLike: true },
    ],
    rows: rows.map((r) => ({
      id: r.payerId,
      cells: {
        payer: r.payerLabel,
        tin: r.heldByPlatform ? r.platformLabel + '’s tax ID' : 'your tax ID',
        clients: r.activeClientsLabel,
        claims: r.observedClaimsLabel,
      },
      tone: r.heldByPlatform ? 'warn' : 'neutral',
      href: null,
    })),
    emptyMessage: 'No contracts to compare yet.',
  };
}

export function assumptionsDrawerView(state: WorldState): AssumptionsDrawerView {
  const platformKey = resolvePlatformKey(state);
  return {
    rows: [
      assumptionRow(resolveOwnRate90837(state)),
      assumptionRow(resolveOwnFixedCost(state)),
      assumptionRow(resolvePlatformRate(state, platformKey)),
      assumptionRow(resolvePlatformFee(state, platformKey)),
      assumptionRow(resolveStartLagDays(state, observedStartLagDays(state))),
      assumptionRow(resolveHorizonMonths(state)),
      assumptionRow(resolveDiscountBp(state)),
      assumptionRow(resolveSessionsPerMonth(state)),
    ],
    unknownNotice: 'An input you have not set stays unknown. It never silently becomes zero. '
      + PROVENANCE_ON_INPUTS_NOTICE,
  };
}

export function platformCards(state: WorldState): readonly PlatformCardModel[] {
  const out: PlatformCardModel[] = [];
  for (const key of PLATFORM_KEY_ORDER) {
    const d = platformDefault(key);
    if (d === null) continue;
    const rateInput = resolvePlatformRate(state, key);
    const feeInput = resolvePlatformFee(state, key);
    const quote = tierAQuoteFor(key);
    const provenance = {
      kind: PLATFORM_DEFAULTS.provenance,
      source: PLATFORM_DEFAULTS.source,
      lastVerified: PLATFORM_DEFAULTS.lastVerified,
      note: d.note,
    } as const;
    out.push({
      platformKey: key,
      displayName: d.displayName,
      rate90837: sourced(inputDisplay(rateInput), provenance),
      monthlyFee: sourced(inputDisplay(feeInput), provenance),
      tier: quote === null ? 'B' : 'A',
      quote: quote === null ? null : quote.quote,
      quoteSource: quote === null ? null : quote.source,
      retrievedOn: quote === null ? null : quote.retrievedOn,
    });
  }
  return out;
}

export function scenarioRankingView(state: WorldState): ScenarioRankingView {
  const ranked = rankScenarios(state);
  const rows: ScenarioRankRowModel[] = ranked.map((r) => {
    const per: Record<string, Text> = {};
    for (const d of r.dimensions) {
      per[d.dimension] = d.scored ? d.rawLabel : d.rawLabel + ' — not scored';
    }
    return {
      scenarioKey: r.scenarioKey,
      label: r.label,
      rank: r.rank,
      scoreLabel: r.scoreLabel,
      perDimension: per,
      dependsOnAssumptionKeys: [INDEPENDENCE_KEYS.platformKey],
    };
  });

  const first = ranked[0];
  const weights: TableModel = {
    columns: [
      { key: 'dimension', label: 'Criterion', align: 'left', numericLike: false },
      { key: 'weight', label: 'Weight', align: 'right', numericLike: true },
      { key: 'basis', label: 'Basis', align: 'left', numericLike: false },
    ],
    rows: (first === undefined ? [] : first.dimensions).map((d) => ({
      id: d.dimension,
      cells: {
        dimension: d.label,
        weight: d.scored ? String(d.weightBp) + ' bp' : 'excluded',
        basis: d.rawLabel,
      },
      tone: d.scored ? 'neutral' : 'warn',
      href: null,
    })),
    emptyMessage: 'No criteria configured.',
  };

  return { rows, weights, caution: RANKING_CAUTION + ' ' + EXCLUDED_DIMENSION_NOTE };
}

export function methodologyView(state: WorldState): MethodologyView {
  void state;
  const sections: { readonly heading: Text; readonly body: Text }[] = SOURCING_TIERS.map((t) => ({
    heading: 'Tier ' + t.tier + ' — ' + t.name,
    body: t.rule + (t.feedsCalculations ? '' : ' Nothing in this tier feeds a calculation.'),
  }));

  sections.push({
    heading: 'Every named-platform figure is an input, not an assertion',
    body: 'The rates and fees on the comparison are crowd-sourced defaults for a model you '
      + 'control. Change one and every number on the page changes with it. That is what turns '
      + 'a factual claim about a company into a modeling assumption you own, and it is why the '
      + 'analyzer can be useful without asserting anything about anyone.',
  });
  sections.push({
    heading: 'What the analyzer refuses to compute',
    body: 'A commercial contracted rate, a county behavioural-health member share, and whether '
      + 'a panel is closed are not published by anyone. The analyzer does not wrap them in a '
      + 'net-present-value model; it shows them as unknown, and an unknown never becomes zero.',
  });
  sections.push({
    heading: 'Behavioural-health credentialing vendors',
    body: CREDENTIALING_VENDORS.value
      .map((v) => v.displayName + ' describes its buyers as ' + v.sellsTo + '.')
      .join(' ') + ' Each description is that company’s own, and Panelist draws no conclusion '
      + 'about whether any of them would serve an individual clinician.',
  });
  sections.push({
    heading: 'The provider-supply figure',
    body: 'Mental-health providers per 100,000 people rose 57 percent between September 2018 '
      + 'and September 2025, from 230.5 to 362.6 (America’s Health Rankings). That figure is '
      + 'NPI-registration based: it counts registrations, not active practice and not insurance '
      + 'participation. ' + FABRICATED_STAT_NOTE,
  });
  sections.push({
    heading: 'Units',
    body: 'A per-month figure becomes a per-week figure at ' + WEEKS_PER_MONTH_DISPLAY
      + ' weeks per month, and the conversion is printed wherever it happens. Break-even '
      + 'rounds up, because a fractional session does not clear a fixed cost.',
  });
  sections.push({ heading: 'Corrections', body: CORRECTIONS_NOTICE });

  const citations: CitationModel[] = [
    {
      label: 'Platform rate and fee defaults',
      source: PLATFORM_DEFAULTS.source,
      lastVerified: PLATFORM_DEFAULTS.lastVerified,
      provenance: PLATFORM_DEFAULTS.provenance,
      note: PLATFORM_DEFAULTS.note,
    },
    {
      label: 'Tier A — documented',
      source: TIER_A_QUOTES.source,
      lastVerified: TIER_A_QUOTES.lastVerified,
      provenance: TIER_A_QUOTES.provenance,
      note: TIER_A_QUOTES.note,
    },
    {
      label: 'Tier B — reported',
      source: TIER_B_REPORTS.source,
      lastVerified: TIER_B_REPORTS.lastVerified,
      provenance: TIER_B_REPORTS.provenance,
      note: TIER_B_REPORTS.note,
    },
    {
      label: 'Tier C — practitioner reports',
      source: TIER_C_THEMES.source,
      lastVerified: TIER_C_THEMES.lastVerified,
      provenance: TIER_C_THEMES.provenance,
      note: TIER_C_NOTICE.value,
    },
    {
      label: 'Providers per 100,000',
      source: PROVIDERS_PER_100K_GROWTH.source,
      lastVerified: PROVIDERS_PER_100K_GROWTH.lastVerified,
      provenance: PROVIDERS_PER_100K_GROWTH.provenance,
      note: PROVIDERS_PER_100K_GROWTH.note,
    },
    {
      label: 'Credentialing vendors',
      source: CREDENTIALING_VENDORS.source,
      lastVerified: CREDENTIALING_VENDORS.lastVerified,
      provenance: CREDENTIALING_VENDORS.provenance,
      note: CREDENTIALING_VENDORS.note,
    },
  ];

  return {
    sections,
    citations,
    correctionsAddress: CORRECTIONS_ADDRESS,
    notAffiliatedNotice: NOT_AFFILIATED_NOTICE,
  };
}

/** Tier B is attributed inline and never adopted. These are rendered as sentences, not facts. */
export function reportedLines(): readonly Text[] {
  return TIER_B_REPORTS.value.map(
    (r) => r.publication + ' (' + r.publishedOn + ') ' + r.reported + '.',
  );
}

/** Tier C: LINKED, never quoted, feeding zero calculations. */
export function practitionerThemes(): readonly Text[] {
  return TIER_C_THEMES.value.map((t) => t.label + ' — ' + String(t.mentions) + ' accounts');
}

export const TIER_C_LABEL: Text = TIER_C_NOTICE.value;

export function independenceTiles(state: WorldState): readonly StatTileModel[] {
  const platformKey = resolvePlatformKey(state);
  const c = crossoverOfState(state);
  const own = resolveOwnRate90837(state);
  const platformRate = resolvePlatformRate(state, platformKey);
  const lag = resolveStartLagDays(state, observedStartLagDays(state));
  const computable = c.k === 'crossover' || c.k === 'reversed';
  return [
    {
      label: 'Break-even, per week',
      value: breakEvenWeekLabel(c),
      caption: 'at ' + WEEKS_PER_MONTH_DISPLAY + ' weeks per month',
      tone: computable ? 'info' : 'neutral',
      dependsOnAssumption: true,
      assumptionKey: own.key,
    },
    {
      label: 'Break-even, per month',
      value: breakEvenMonthLabel(c),
      caption: 'rounded up — a fraction of a session clears nothing',
      tone: computable ? 'info' : 'neutral',
      dependsOnAssumption: true,
      assumptionKey: own.key,
    },
    {
      label: 'Your rate, 90837',
      value: inputDisplay(own),
      caption: 'the same number the ledger calls the contracted allowed',
      tone: 'neutral',
      dependsOnAssumption: true,
      assumptionKey: own.key,
    },
    {
      label: platformDisplayName(platformKey) + ' rate, 90837',
      value: inputDisplay(platformRate),
      caption: 'a cited default you can edit',
      tone: 'neutral',
      dependsOnAssumption: true,
      assumptionKey: platformRate.key,
    },
    {
      label: 'Wait before your contract pays',
      value: inputDisplay(lag),
      caption: lag.value === null
        ? 'unknown is not zero'
        : 'from the credentialing pipeline',
      tone: lag.value === null ? 'neutral' : 'warn',
      dependsOnAssumption: true,
      assumptionKey: lag.key,
    },
  ];
}

export function independenceScreen(state: WorldState): ScreenModel<BreakEvenView> {
  return { header: HEADER, body: breakEvenView(state), empty: null, error: null };
}

/* ══════════════════════════════ the composed screen model ══════════════════════════════
 * `app/**` may import `view/**` only, and `WorldProvider` does not yet hand a `WorldState`
 * down (Foundation's TODO(f2)). So the screen model is assembled here, from the compiled-in
 * default scenario, and the page stays a shell. When the provider starts carrying a world,
 * `independenceModel(state)` is the entry point and the zero-argument form goes away.
 * ═══════════════════════════════════════════════════════════════════════════════════════ */

export type IndependenceModel = {
  readonly header: PageHeader;
  readonly tiles: readonly StatTileModel[];
  readonly breakEven: BreakEvenView;
  readonly ramp: RampView;
  readonly rampSensitivity: Text;
  readonly exitCost: ExitCostView;
  readonly exitCostTable: TableModel;
  readonly assumptions: AssumptionsDrawerView;
  readonly platforms: readonly PlatformCardModel[];
  readonly ranking: ScenarioRankingView;
  readonly reported: readonly Text[];
  readonly practitionerThemes: readonly Text[];
  readonly practitionerNotice: Text;
  readonly notAffiliatedNotice: Text;
  readonly ledgerAgreement: boolean | null;
};

export function independenceModel(state: WorldState): IndependenceModel {
  return {
    header: HEADER,
    tiles: independenceTiles(state),
    breakEven: breakEvenView(state),
    ramp: rampView(state),
    rampSensitivity: rampSensitivity(state),
    exitCost: exitCostView(state),
    exitCostTable: exitCostTable(state),
    assumptions: assumptionsDrawerView(state),
    platforms: platformCards(state),
    ranking: scenarioRankingView(state),
    reported: reportedLines(),
    practitionerThemes: practitionerThemes(),
    practitionerNotice: TIER_C_LABEL,
    notAffiliatedNotice: NOT_AFFILIATED_NOTICE,
    ledgerAgreement: ownRateAgreesWithLedger(state),
  };
}

/** The default demo world, folded once. Deterministic; no clock, no network, no randomness. */
export function defaultWorld(): WorldState {
  const s = scenario(DEFAULT_SCENARIO_ID);
  if (s === null) return initial(1, DEFAULT_SCENARIO_ID);
  return world(s.seed, s.events, s.scenarioId);
}

export function defaultIndependenceModel(): IndependenceModel {
  return independenceModel(defaultWorld());
}

export function defaultMethodologyView(): MethodologyView {
  return methodologyView(defaultWorld());
}
