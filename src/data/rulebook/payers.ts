/**
 * The payer catalog. SEVEN payers.
 *
 * `mcr` (Medicare) is the ONE REAL payer: a federal program with public statutory rules, not a
 * company. Every other plan here is FICTIONAL and declares the real archetype it is modeled on;
 * that archetype's cited rules are what the fictional plan uses. Real company names appear only
 * in `source` citations and in the Independence Analyzer.
 */
import type { PayerId } from '../../core/ids';
import type { ApplicationRoute } from '../../core/events';
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

export type PayerDefinition = {
  readonly id: PayerId;
  readonly displayName: string;
  readonly isReal: boolean;
  readonly archetype: string;
  readonly route: ApplicationRoute;
  readonly routeLabel: string;
  /** Processing days: median and 90th percentile. */
  readonly p50Days: number;
  readonly p90Days: number;
  readonly timelyFilingDays: number;
  readonly appealDays: number;
  /** Behavioural health is carved out to this payer, or `null`. */
  readonly carveOutToPayerId: PayerId | null;
  /** `false` means adding a clinician to a group STILL requires individual credentialing. */
  readonly delegationAvailable: boolean;
  readonly productIdSuffixes: readonly string[];
  readonly note: string;
};

export const PAYERS: Cited<readonly PayerDefinition[]> = cited(
  [
    {
      id: 'mcr', displayName: 'Medicare', isReal: true,
      archetype: 'Federal program; statutory and public. Not a company.',
      route: 'pecos_855i', routeLabel: 'PECOS / CMS-855I',
      p50Days: 15, p90Days: 50, timelyFilingDays: 365, appealDays: 120,
      carveOutToPayerId: null, delegationAvailable: false,
      productIdSuffixes: ['partb'],
      note: 'The only real payer in this sandbox. Web application with no site visit: CMS '
        + 'standards are 95% within 15 days, 100% within 50.',
    },
    {
      id: 'nbh', displayName: 'Northbridge Health Plan', isReal: false,
      archetype: 'Large national commercial carrier.',
      route: 'caqh_plus_supplement', routeLabel: 'CAQH-linked plus a supplemental packet',
      p50Days: 75, p90Days: 120, timelyFilingDays: 90, appealDays: 180,
      carveOutToPayerId: null, delegationAvailable: true,
      productIdSuffixes: ['ppo', 'hmo', 'epo'],
      note: 'Fictional. Behavioural health is in-house, not carved out.',
    },
    {
      id: 'cbh', displayName: 'Cascadia Behavioral', isReal: false,
      archetype: 'Managed behavioral health organization operating as a carve-out.',
      route: 'payer_portal', routeLabel: 'Own portal, separate payer ID',
      p50Days: 72, p90Days: 110, timelyFilingDays: 90, appealDays: 180,
      carveOutToPayerId: null, delegationAvailable: true,
      productIdSuffixes: ['bh'],
      note: 'Fictional. This is where Meridian Choice behavioural health actually routes — '
        + 'the CO-109 trap. Its payer ID is not the medical plan payer ID.',
    },
    {
      id: 'mrd', displayName: 'Meridian Choice', isReal: false,
      archetype: 'National commercial carrier whose behavioural health is carved out.',
      route: 'caqh_linked', routeLabel: 'CAQH-linked',
      p50Days: 60, p90Days: 100, timelyFilingDays: 90, appealDays: 180,
      carveOutToPayerId: 'cbh', delegationAvailable: true,
      productIdSuffixes: ['ppo', 'hmo'],
      note: 'Fictional. Medical only. Behavioural health claims sent here draw CO-109 and must '
        + 'go to Cascadia Behavioral instead.',
    },
    {
      id: 'smb', displayName: 'Summit Blue of Oklahoma', isReal: false,
      archetype: 'One independent Blues licensee.',
      route: 'portal_plus_pdf', routeLabel: 'Portal plus a PDF packet',
      p50Days: 65, p90Days: 130, timelyFilingDays: 365, appealDays: 180,
      carveOutToPayerId: null, delegationAvailable: true,
      productIdSuffixes: ['ppo', 'blue'],
      note: 'Fictional, and modeled PER LICENSEE — never nationally. Blues rules differ by state.',
    },
    {
      id: 'evc', displayName: 'Evercare Behavioral', isReal: false,
      archetype: 'Second managed behavioral health organization, non-delegated groups.',
      route: 'payer_portal', routeLabel: 'Own portal',
      p50Days: 80, p90Days: 140, timelyFilingDays: 90, appealDays: 180,
      carveOutToPayerId: null, delegationAvailable: false,
      productIdSuffixes: ['bh'],
      note: 'Fictional. NON-DELEGATED: adding a clinician to a group roster still requires '
        + 'individual credentialing. Group membership is not automatic linkage.',
    },
    {
      id: 'okm', displayName: 'Sooner Care Partners', isReal: false,
      archetype: 'State Medicaid managed care organization.',
      route: 'state_portal_plus_mco', routeLabel: 'State portal plus MCO enrollment',
      p50Days: 70, p90Days: 120, timelyFilingDays: 365, appealDays: 180,
      carveOutToPayerId: null, delegationAvailable: true,
      productIdSuffixes: ['medicaid'],
      note: 'Fictional. Two steps: state enrollment first, then MCO delegation. Missing the '
        + 'first makes the second silently useless.',
    },
  ],
  'estimated',
  'https://www.panelist.example/methodology#payers',
  VERIFIED,
  'Processing windows are design parameters modeled on published archetype behaviour, not '
  + 'claims about any real company. Medicare figures are the CMS published standards.',
);

/**
 * Panel-closure risk is a per-(plan x state x specialty) property and is NOT KNOWABLE.
 * It is only inferable from application outcomes, never asserted.
 */
export const PANEL_CLOSURE_IS_UNKNOWABLE: Cited<null> = {
  value: null,
  provenance: 'unknown',
  source: '',
  lastVerified: '',
  note: 'Whether a panel is closed for a given plan, state and specialty is not published by '
    + 'anyone. Panelist can raise a suspicion from application outcomes; it never asserts a '
    + 'panel is closed.',
};

const BY_ID: Readonly<Record<string, PayerDefinition>> = (() => {
  const m: Record<string, PayerDefinition> = {};
  for (const p of PAYERS.value) m[p.id] = p;
  return m;
})();

export function payer(id: string): PayerDefinition | null {
  const p = BY_ID[id];
  return p === undefined ? null : p;
}

export function payerLabel(id: string): string {
  const p = BY_ID[id];
  return p === undefined ? id : p.displayName;
}
