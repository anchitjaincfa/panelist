/**
 * Independence Analyzer inputs. THREE-TIER SOURCING (SPEC §7):
 *
 * Tier A — Documented: the company's own published words, verbatim, at most one sentence, with
 *   URL and retrieval date. WORD MARKS ONLY — no logos, no brand colours, no trade dress.
 * Tier B — Reported: named publication, attributed inline, reporting-the-report. Never adopted
 *   as our own assertion.
 * Tier C — Practitioner reports: anonymized, aggregated, LINKED NOT QUOTED, and feeding ZERO
 *   calculations, with an explicit "unverified, not a representative sample".
 *
 * Every rate below is `estimated`, USER-EDITABLE, and sourced to crowd-sourced medians with an
 * n and a retrieval date. A factual assertion becomes a modeling assumption the user owns.
 */
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

export type SourcingTier = 'A' | 'B' | 'C';

export type PlatformDefault = {
  readonly platformKey: string;
  readonly displayName: string;
  /** 90837 net rate to the clinician, in cents. */
  readonly rate90837Cents: number;
  /** Monthly membership or platform fee, in cents. `null` when there is none. */
  readonly monthlyFeeCents: number | null;
  readonly monthlyFeeHighCents: number | null;
  readonly sampleSize: number | null;
  readonly note: string;
};

export const PLATFORM_DEFAULTS: Cited<readonly PlatformDefault[]> = cited(
  [
    { platformKey: 'headway', displayName: 'Headway', rate90837Cents: 12000, monthlyFeeCents: null, monthlyFeeHighCents: null, sampleSize: null, note: 'Crowd-sourced median. Edit it.' },
    { platformKey: 'alma', displayName: 'Alma', rate90837Cents: 11000, monthlyFeeCents: 5000, monthlyFeeHighCents: 12500, sampleSize: null, note: 'Membership commonly quoted in a $50-125/month range. Edit it.' },
    { platformKey: 'grow', displayName: 'Grow Therapy', rate90837Cents: 8800, monthlyFeeCents: null, monthlyFeeHighCents: null, sampleSize: null, note: 'Crowd-sourced median. Edit it.' },
    { platformKey: 'rula', displayName: 'Rula', rate90837Cents: 8000, monthlyFeeCents: null, monthlyFeeHighCents: null, sampleSize: null, note: 'Commonly reported as a flat rate. Edit it.' },
    { platformKey: 'sondermind', displayName: 'SonderMind', rate90837Cents: 8700, monthlyFeeCents: null, monthlyFeeHighCents: null, sampleSize: null, note: 'Commonly reported as a flat rate. Edit it.' },
  ],
  'estimated',
  'https://therapistrates.org/',
  VERIFIED,
  'Crowd-sourced medians. These are DEFAULTS for a model you control, not assertions about what '
  + 'any platform pays. Change them and every number on the page changes with them.',
);

export type TierAQuote = {
  readonly platformKey: string;
  readonly quote: string;
  readonly source: string;
  readonly retrievedOn: string;
};

export const TIER_A_QUOTES: Cited<readonly TierAQuote[]> = cited(
  [
    {
      platformKey: 'grow',
      quote: 'The enrollment process adds you to Grow’s group contracts.',
      source: 'https://growtherapy.com/provider-faq',
      retrievedOn: VERIFIED,
    },
    {
      platformKey: 'alma',
      quote: 'Clinicians are credentialed under Alma’s Tax ID regardless of individual status.',
      source: 'https://helloalma.com/',
      retrievedOn: VERIFIED,
    },
  ],
  'published',
  'https://www.panelist.example/methodology#tier-a',
  VERIFIED,
  'Tier A: the company’s own published words, at most one sentence, word marks only.',
);

export type TierBReport = {
  readonly publication: string;
  readonly publishedOn: string;
  readonly reported: string;
  readonly source: string;
};

export const TIER_B_REPORTS: Cited<readonly TierBReport[]> = cited(
  [
    {
      publication: 'ClearHealthCosts',
      publishedOn: '2025-11',
      reported: 'reported that clinicians leaving these platforms may find insurance clients are '
        + 'no longer covered',
      source: 'https://clearhealthcosts.com/',
    },
    {
      publication: 'ClearHealthCosts',
      publishedOn: '2024-11',
      reported: 'reported that Optum cut platform rates by up to $43 per visit effective '
        + 'Jan 1 2025',
      source: 'https://clearhealthcosts.com/',
    },
  ],
  'published',
  'https://www.panelist.example/methodology#tier-b',
  VERIFIED,
  'Tier B: attributed inline, reporting-the-report. Panelist does not adopt these as its own '
  + 'assertions.',
);

export const TIER_C_NOTICE: Cited<string> = cited(
  'Unverified individual accounts, not a representative sample, and not used in any '
  + 'calculation on this page.',
  'unknown', '', '',
  'Tier C is linked, never quoted, and feeds ZERO calculations.',
);

/** Scenario defaults that make the headline sentence reproducible. CONTRACT §5.14. */
export const OWN_CONTRACT_DEFAULTS: Cited<{
  readonly ownFixedCostCentsPerMonth: number;
  readonly own90837Cents: number;
  readonly platform90837Cents: number;
  readonly platformMonthlyFeeCents: number;
}> = cited(
  {
    ownFixedCostCentsPerMonth: 20000,
    own90837Cents: 12525,
    platform90837Cents: 12000,
    platformMonthlyFeeCents: 0,
  },
  'user',
  '',
  VERIFIED,
  'Own fixed cost $200.00/month; own 90837 $125.25 (Medicare-derived: $167.00 at the 75% '
  + 'LMFT differential); platform 90837 $120.00. Yields 39 sessions/month = 9.0/week at '
  + '4.33 weeks/month.',
);

/**
 * The own-contract rate is a USER-OWNED ASSUMPTION with a Medicare-derived default, rendered
 * with the assumption marker. This is how break-even can be the headline while the analyzer
 * still correctly calls commercial rates unknowable. CONTRACT §5.13.
 */
export const OWN_RATE_IS_AN_ASSUMPTION: Cited<boolean> = cited(
  true, 'user', '', VERIFIED,
  'Your contracted commercial rate is not published anywhere. The default here is derived from '
  + 'the Medicare fee schedule; it is a starting point you own, not a figure we discovered.',
);

export const BREAK_EVEN_FORMULA_NOTE =
  'monthlyDirect = sessions x ownRate - ownFixedCost. '
  + 'monthlyPlatform = sessions x platformRate - platformMonthlyFee. '
  + 'breakEvenSessions = ceil((ownFixedCost - platformMonthlyFee) / (ownRate - platformRate)). '
  + 'Direct earns nothing until the projected effective date, so the comparison carries an '
  + 'explicit start lag over a stated horizon.';

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * A4 additions. Everything below is either (a) a cited default for a USER-EDITABLE input, or
 * (b) sourcing metadata. Nothing below is asserted as Panelist's own factual claim about a
 * named company except the Tier A verbatim quotes, which are that company's own words.
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Stable display order. Never iterate an object for ordered output. */
export const PLATFORM_KEY_ORDER: readonly string[] = [
  'headway', 'alma', 'grow', 'rula', 'sondermind',
];

export function platformDefault(platformKey: string): PlatformDefault | null {
  for (const p of PLATFORM_DEFAULTS.value) {
    if (p.platformKey === platformKey) return p;
  }
  return null;
}

export function platformDisplayName(platformKey: string): string {
  const p = platformDefault(platformKey);
  return p === null ? platformKey : p.displayName;
}

export function tierAQuoteFor(platformKey: string): TierAQuote | null {
  for (const q of TIER_A_QUOTES.value) {
    if (q.platformKey === platformKey) return q;
  }
  return null;
}

/** The default platform the comparison opens on. User-editable like everything else. */
export const DEFAULT_PLATFORM_KEY = 'headway';

/**
 * Tier C is LINKED, NEVER QUOTED, and feeds ZERO calculations. These are theme labels and
 * counts of how many accounts mentioned a theme — no rate, no fee, no duration, nothing that
 * could enter a computation. The count is displayed and is never multiplied by anything.
 */
export type TierCTheme = {
  readonly themeKey: string;
  readonly label: string;
  readonly mentions: number;
};

export const TIER_C_THEMES: Cited<readonly TierCTheme[]> = cited(
  [
    { themeKey: 'rate_changed', label: 'Rate changed after joining', mentions: 0 },
    { themeKey: 'coverage_after_leaving', label: 'Client coverage after leaving', mentions: 0 },
    { themeKey: 'own_contract_wait', label: 'Length of the wait for an own contract', mentions: 0 },
  ],
  'unknown', '', '',
  'Theme labels only. Panelist ships no scraped practitioner corpus, so every count here is '
  + 'zero until a moderated one exists. Even when non-zero these counts feed no calculation.',
);

/**
 * The whitespace claim, stated as what each company's own site says it sells to, with no
 * characterisation of quality. Tier A: word marks only, at most one sentence, URL and date.
 */
export type CredentialingVendor = {
  readonly vendorKey: string;
  readonly displayName: string;
  readonly sellsTo: string;
  readonly source: string;
  readonly retrievedOn: string;
};

export const CREDENTIALING_VENDORS: Cited<readonly CredentialingVendor[]> = cited(
  [
    {
      vendorKey: 'medallion', displayName: 'Medallion',
      sellsTo: 'health systems, health plans and digital health companies',
      source: 'https://www.medallion.co/', retrievedOn: VERIFIED,
    },
    {
      vendorKey: 'certifyos', displayName: 'CertifyOS',
      sellsTo: 'health plans and provider networks',
      source: 'https://www.certifyos.com/', retrievedOn: VERIFIED,
    },
    {
      vendorKey: 'verifiable', displayName: 'Verifiable',
      sellsTo: 'health systems, health plans and digital health organisations',
      source: 'https://www.verifiable.com/', retrievedOn: VERIFIED,
    },
  ],
  'published',
  'https://www.panelist.example/methodology#tier-a',
  VERIFIED,
  'Each entry describes the buyer that company names on its own site. Panelist draws no '
  + 'conclusion about whether any of them would serve an individual clinician.',
);

/**
 * Sourcing tiers, described once so `/methodology` and the analyzer cannot drift apart.
 */
export type SourcingTierDescription = {
  readonly tier: SourcingTier;
  readonly name: string;
  readonly rule: string;
  readonly feedsCalculations: boolean;
};

export const SOURCING_TIERS: readonly SourcingTierDescription[] = [
  {
    tier: 'A', name: 'Documented',
    rule: 'The company’s own published words, verbatim, at most one sentence, with a URL and a '
      + 'retrieval date. Word marks only — no logos, no brand colours, no trade dress.',
    feedsCalculations: false,
  },
  {
    tier: 'B', name: 'Reported',
    rule: 'A named publication, attributed inline, reporting the report. Panelist never adopts '
      + 'a Tier B statement as its own assertion.',
    feedsCalculations: false,
  },
  {
    tier: 'C', name: 'Practitioner reports',
    rule: 'Anonymised and aggregated, linked rather than quoted, and feeding zero calculations. '
      + 'Unverified individual accounts, not a representative sample.',
    feedsCalculations: false,
  },
];

export const CORRECTIONS_ADDRESS = 'corrections@panelist.example';

export const CORRECTIONS_NOTICE =
  'If a figure or a quotation on this page is wrong or out of date, write to '
  + CORRECTIONS_ADDRESS + ' with the source and we will correct it or remove it.';

export const NOT_AFFILIATED =
  'Panelist is not affiliated with, endorsed by, or sponsored by any platform named. '
  + 'All marks belong to their owners.';

/**
 * A full-time behavioural-health caseload, used ONLY to say "this crossover is past a
 * full-time caseload" — never to cap a computation.
 */
export const FULL_TIME_SESSIONS_PER_WEEK: Cited<number> = cited(
  25, 'estimated',
  'https://www.panelist.example/methodology#capacity',
  VERIFIED,
  'A commonly described full clinical week for an individual therapist. It is a readability '
  + 'threshold for the sensitivity sentence, not a limit on any calculation.',
);

/** Ramp defaults. Horizon and any discount are SHOWN, never hidden. */
export const RAMP_DEFAULTS: Cited<{
  readonly horizonMonths: number;
  readonly discountBpPerMonth: number;
  readonly daysPerRampMonth: number;
}> = cited(
  { horizonMonths: 24, discountBpPerMonth: 0, daysPerRampMonth: 30 },
  'user', '', VERIFIED,
  'The default discount is zero, so by default the ramp discounts nothing. When it is not '
  + 'zero the discount is SIMPLE, not compound: month m is weighted by (1 − rate × (m − 1)), '
  + 'floored at zero. The wait is converted to whole months at 30 days per month, rounded up.',
);

/**
 * The five ranking criteria, and which frozen weight key each one carries. Everything here is
 * computable from the payer catalog. `net_income` is deliberately NOT scored: a commercial
 * contracted rate is not published by anyone, and the analyzer refuses to rank on a number it
 * cannot observe.
 */
export type RankingCriterion = {
  readonly dimension:
    | 'net_income' | 'time_to_first_dollar' | 'admin_burden'
    | 'client_continuity_risk' | 'rate_control';
  readonly label: string;
  readonly basis: string;
  /** `true` means lower raw values score better. */
  readonly lowerIsBetter: boolean;
  readonly scored: boolean;
  readonly notScoredBecause: string | null;
};

export const RANKING_CRITERIA: readonly RankingCriterion[] = [
  {
    dimension: 'time_to_first_dollar', label: 'Days to a decision',
    basis: 'Median processing days published or modeled for the payer.',
    lowerIsBetter: true, scored: true, notScoredBecause: null,
  },
  {
    dimension: 'admin_burden', label: 'Application effort',
    basis: 'Effort weight of the application route, plus the spread between the median and the '
      + '90th percentile — a wide spread is its own administrative cost.',
    lowerIsBetter: true, scored: true, notScoredBecause: null,
  },
  {
    dimension: 'client_continuity_risk', label: 'Filing deadline',
    basis: 'The initial timely-filing window, in days; a short one turns a slow month into '
      + 'written-off revenue.',
    lowerIsBetter: false, scored: true, notScoredBecause: null,
  },
  {
    dimension: 'rate_control', label: 'Retroactive billing',
    basis: 'Days of service before the filing date that can still be billed once the '
      + 'application is approved.',
    lowerIsBetter: false, scored: true, notScoredBecause: null,
  },
  {
    dimension: 'net_income', label: 'Statutory rate',
    basis: 'Only Medicare publishes a rate. Every commercial rate here would be a guess.',
    lowerIsBetter: false, scored: false,
    notScoredBecause: 'A commercial contracted rate is not published by anyone. Ranking on a '
      + 'number nobody can observe would manufacture precision, so this dimension is shown and '
      + 'excluded rather than filled in with a default.',
  },
];

/** Effort weight per application route. Higher is more work. */
export const ROUTE_EFFORT: Cited<Readonly<Record<string, number>>> = cited(
  {
    pecos_855i: 3,
    caqh_linked: 2,
    caqh_plus_supplement: 4,
    payer_portal: 4,
    portal_plus_pdf: 5,
    state_portal_plus_mco: 6,
    delegated_roster: 1,
  },
  'estimated',
  'https://www.panelist.example/methodology#effort',
  VERIFIED,
  'A relative ordering of how much operator work each route takes, derived from the number of '
  + 'distinct systems and artifacts the route requires. It is a modeling weight, not a measured '
  + 'quantity, and it only ever affects the ordering of a secondary surface.',
);

export function routeEffort(route: string): number | null {
  const v = ROUTE_EFFORT.value[route];
  return v === undefined ? null : v;
}

/** Assumption keys. ONE key per quantity, so no two surfaces can read different numbers. */
export const INDEPENDENCE_KEYS = {
  /** CONTRACT §5.13 / invariant I22: the SAME key the revenue ledger reads. */
  ownRate90837: 'own.rate.90837',
  ownFixedCostPerMonth: 'own.fixedCostPerMonth',
  platformKey: 'platform.key',
  platformRate90837: 'platform.rate.90837',
  platformMonthlyFee: 'platform.monthlyFee',
  sessionsPerMonth: 'own.sessionsPerMonth',
  horizonMonths: 'ramp.horizonMonths',
  discountBpPerMonth: 'ramp.discountBpPerMonth',
  startLagDays: 'ramp.startLagDays',
} as const;

/** `exit.activeClients.<payerId>` — how many active clients sit under that contract. */
export const EXIT_ACTIVE_CLIENTS_PREFIX = 'exit.activeClients.';

/**
 * Is `key` a key the analyzer actually reads?
 *
 * INTEGRATION: `SetIndependenceInput` used to accept ANY string. The four shipped scenarios
 * therefore set `own.rate90837Cents`, `own.fixedCostCentsPerMonth` and
 * `platform.<name>.rate90837Cents`, none of which any reader looks at — every independence
 * input in every demo was silently ignored, and it only looked right because the
 * Medicare-derived default happened to equal the value the fixture meant to set. A key nobody
 * reads is now a recorded rejection instead of a no-op that reads as a success.
 */
export function isIndependenceInputKey(key: string): boolean {
  for (const k of Object.values(INDEPENDENCE_KEYS)) {
    if (k === key) return true;
  }
  return key.startsWith(EXIT_ACTIVE_CLIENTS_PREFIX)
    && key.length > EXIT_ACTIVE_CLIENTS_PREFIX.length;
}

export const EXIT_UNKNOWNS_NOTICE =
  'Whether a specific client keeps coverage after you leave a platform is not knowable from '
  + 'here. It depends on the plan, the contract and the client, and none of those are visible '
  + 'to this sandbox. Panelist shows which contracts sit under someone else’s tax ID and leaves '
  + 'the replacement question marked unknown rather than answering it.';

export const PROVENANCE_ON_INPUTS_NOTICE =
  'Provenance is shown on inputs, not on outputs. Every figure in this drawer carries where it '
  + 'came from and when it was last checked. A number on the page carries at most a single '
  + 'marker meaning it depends on an input you can edit.';
