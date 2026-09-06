/**
 * Medicare — the ONE real payer in the simulation. It is a federal program with public
 * statutory rules, not a company, and it is labeled as such everywhere it appears.
 */
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';
import type { LicenseType } from '../../core/events';

export const MEDICARE_IS_REAL: Cited<boolean> = cited(
  true, 'statutory',
  'https://www.ssa.gov/OP_Home/ssact/title18/1833.htm',
  VERIFIED,
  'Medicare is the only real payer modeled. Every other plan in this sandbox is invented.',
);

/**
 * LCSW, and LMFT/MHC (LPC) since Jan 1 2024, are paid at 75% of the physician fee schedule.
 * Psychologists are paid at 100%. STORED IN BASIS POINTS — never `0.75`.
 */
export const MEDICARE_LICENSE_DIFFERENTIAL_BP: Cited<Readonly<Record<LicenseType, number>>> = cited(
  {
    LCSW: 7500,
    LMFT: 7500,
    LPC: 7500,
    LMHC: 7500,
    PsyD: 10000,
    PhD: 10000,
    PMHNP: 8500,
    MD: 10000,
  },
  'statutory',
  'https://www.ssa.gov/OP_Home/ssact/title18/1833.htm',
  VERIFIED,
  'Social Security Act §1833(a)(1)(F); CMS MFT/MHC FAQ. MFT and MHC became billable Jan 1 2024.',
);

export const MEDICARE_NONFACILITY_ALLOWED_CENTS: Cited<Readonly<Record<string, number>>> = cited(
  {
    '90837': 16700,
    '90834': 11390,
    '90832': 7500,
    '90791': 17400,
    '90792': 19500,
    '90846': 11000,
    '90847': 13300,
    '90853': 3200,
    '90785': 1500,
    '90839': 14200,
    '90840': 6800,
    '96156': 9500,
    '96158': 4400,
    '96159': 1900,
  },
  'published',
  'https://www.cms.gov/medicare/physician-fee-schedule/search',
  VERIFIED,
  '2026 national non-facility approximations (2025 actuals for 90837/90834 were 154.29 / 104.16). '
  + 'The PFS varies by locality by roughly plus or minus 20%; locality adjustment is `estimated`.',
);

export const MEDICARE_LOCALITY_VARIANCE_BP: Cited<number> = cited(
  2000, 'estimated',
  'https://www.cms.gov/medicare/physician-fee-schedule/search',
  VERIFIED,
  'Roughly plus or minus 20% around the national number, depending on locality.',
);

/** Retroactive billing is limited to 30 days before the application FILING date. */
export const MEDICARE_RETRO_DAYS: Cited<number> = cited(
  30, 'statutory',
  'https://www.cms.gov/files/document/cms-855i.pdf',
  VERIFIED,
  'Earliest billable date of service = filing date minus 30 days.',
);

export const MEDICARE_PECOS_STANDARDS: Cited<{
  readonly webNoSiteVisit: { readonly p95Days: number; readonly p100Days: number };
  readonly withSiteVisit: { readonly p95Days: number; readonly p100Days: number };
  readonly paperMultiplier: number;
}> = cited(
  {
    webNoSiteVisit: { p95Days: 15, p100Days: 50 },
    withSiteVisit: { p95Days: 50, p100Days: 85 },
    paperMultiplier: 2,
  },
  'published',
  'https://www.cms.gov/medicare/provider-enrollment-and-certification',
  VERIFIED,
  'MAC-posted CMS processing standards. Targets, not promises.',
);

export const MEDICARE_OPT_OUT_YEARS: Cited<number> = cited(
  2, 'statutory',
  'https://www.cms.gov/medicare/enrollment-renewal/providers-suppliers/opt-out-affidavits',
  VERIFIED,
  'The opt-out affidavit period auto-renews every two years.',
);

export function medicareAllowedCents(cpt: string): number | null {
  const v = MEDICARE_NONFACILITY_ALLOWED_CENTS.value[cpt];
  return v === undefined ? null : v;
}

export function medicareDifferentialBp(licenseType: LicenseType): number {
  return MEDICARE_LICENSE_DIFFERENTIAL_BP.value[licenseType];
}
