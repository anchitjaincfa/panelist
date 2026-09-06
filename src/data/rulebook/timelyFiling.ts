/**
 * Timely filing and appeal windows.
 *
 * Both Aetna and UHC decline to publish one national number, so these are `estimated`
 * defaults, user-overridable, NEVER asserted as facts.
 */
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

export const TIMELY_FILING_DEFAULT_DAYS: Cited<number> = cited(
  90, 'estimated',
  'https://www.panelist.example/methodology#timely-filing',
  VERIFIED,
  'Commonly 90 days for commercial initial filing. Several Blues and Humana Medicaid plans use '
  + '365. This is a default you can change, not a fact about your contract.',
);

export const TIMELY_FILING_LONG_DAYS: Cited<number> = cited(
  365, 'estimated',
  'https://www.panelist.example/methodology#timely-filing',
  VERIFIED,
  'Several Blues licensees and Humana Medicaid.',
);

export const APPEAL_WINDOW_DEFAULT_DAYS: Cited<number> = cited(
  180, 'estimated',
  'https://www.panelist.example/methodology#timely-filing',
  VERIFIED,
  'Commonly 180 days. UHC commercial is commonly 65; Medicare Advantage is 60. Check your '
  + 'contract — this is a default.',
);

export const APPEAL_WINDOW_SHORT_DAYS: Cited<number> = cited(
  65, 'estimated',
  'https://www.panelist.example/methodology#timely-filing',
  VERIFIED,
  'UHC commercial archetype.',
);

export const APPEAL_WINDOW_MEDICARE_ADVANTAGE_DAYS: Cited<number> = cited(
  60, 'estimated',
  'https://www.panelist.example/methodology#timely-filing',
  VERIFIED,
  'Medicare Advantage archetype.',
);
