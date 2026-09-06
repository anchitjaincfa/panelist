/**
 * Behavioural-health benchmarks. Comparing a BH practice to an MGMA all-specialty figure will
 * make a healthy practice look broken, so the BH number is the one we show.
 */
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

export const DAYS_IN_AR_BH: Cited<{ readonly low: number; readonly high: number }> = cited(
  { low: 55, high: 75 }, 'published',
  'https://www.panelist.example/methodology#benchmarks',
  VERIFIED,
  'Behavioural health runs 55-75 days in AR. The MGMA general benchmark of under 40 days is '
  + 'not the right comparison for a BH practice.',
);

export const DAYS_IN_AR_GENERAL_MEDICAL: Cited<number> = cited(
  40, 'published',
  'https://www.mgma.com/',
  VERIFIED,
  'Shown only so the BH figure has context. Do not judge a BH practice against it.',
);

export const DENIAL_RATE_BH_BP: Cited<number> = cited(
  1180, 'published',
  'https://www.panelist.example/methodology#benchmarks',
  VERIFIED,
  'Roughly 11.8% of behavioural-health claims are denied on first pass.',
);

export const NET_COLLECTION_RATE_BH_BP: Cited<number> = cited(
  9100, 'published',
  'https://www.panelist.example/methodology#benchmarks',
  VERIFIED,
  'Roughly 91%. General medical runs 95-97%.',
);

export const NET_COLLECTION_RATE_GENERAL_BP: Cited<{ readonly low: number; readonly high: number }> =
  cited(
    { low: 9500, high: 9700 }, 'published',
    'https://www.mgma.com/',
    VERIFIED,
    null,
  );

export const FIRST_PASS_RESOLUTION_TARGET_BP: Cited<{ readonly low: number; readonly high: number }> =
  cited(
    { low: 9200, high: 9500 }, 'published',
    'https://www.panelist.example/methodology#benchmarks',
    VERIFIED,
    '92-95% is the target, not the average.',
  );

/**
 * Mental-health providers per 100,000 rose 57% (230.5 -> 362.6) between Sept 2018 and
 * Sept 2025. Verified essentially exactly.
 *
 * The IdeaBrowser therapist-count figure is UNVERIFIED, has no primary
 * source and is likely fabricated. It must not appear anywhere in this product.
 */
export const PROVIDERS_PER_100K_GROWTH: Cited<{
  readonly fromValue: number; readonly toValue: number; readonly growthBp: number;
  readonly fromPeriod: string; readonly toPeriod: string;
}> = cited(
  { fromValue: 2305, toValue: 3626, growthBp: 5700, fromPeriod: '2018-09', toPeriod: '2025-09' },
  'published',
  'https://www.americashealthrankings.org/',
  VERIFIED,
  'Values are stored in TENTHS (230.5 and 362.6 per 100,000). NPI-registration based: it is '
  + 'not proof of active practice or of insurance participation.',
);

/** 4.33 weeks per month, stored in HUNDREDTHS. State the conversion; never mix units silently. */
export const WEEKS_PER_MONTH_HUNDREDTHS: Cited<number> = cited(
  433, 'estimated',
  'https://www.panelist.example/methodology#units',
  VERIFIED,
  '52 weeks / 12 months = 4.333. Rounded to 4.33 and stated wherever a per-week figure appears.',
);
