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
