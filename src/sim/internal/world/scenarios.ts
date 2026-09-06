/**
 * What the four compiled-in scenarios ACTUALLY contain, from the world's side of the glass.
 *
 * `SimIntent` deliberately carries an id and a day and nothing else — the simulator is not
 * handed the operator's view of a claim. So the world keeps its own model of the entities the
 * fixtures create, and that model is what adjudications and application decisions are computed
 * against. The fixtures in `src/fixtures/worlds/**` are READ-ONLY to this agent; this table
 * mirrors them, it does not modify them.
 */
import type { LicenseType } from '../../../core/events';
import type {
  ApplicationId, Carc, ClaimId, ClaimLineId, Cpt, PayerId, ProviderId, RosterSubmissionId,
} from '../../../core/ids';

export type ScenarioApplication = {
  readonly id: ApplicationId;
  readonly payerId: PayerId;
  /** Days from submission to committee approval. */
  readonly approvalDays: number;
  /**
   * `true` when the application never moves and nothing tells the operator why. In
   * `solo-lmft-tulsa` that is Cascadia Behavioral, which was never authorized inside CAQH —
   * the single most common cause of a silently stalled application.
   */
  readonly stalls: boolean;
};

export type ScenarioClaimLine = {
  readonly id: ClaimLineId;
  readonly cpt: Cpt;
  readonly chargeCents: number;
};

export type ScenarioClaim = {
  readonly id: ClaimId;
  readonly payerId: PayerId;
  readonly licenseType: LicenseType;
  readonly lines: readonly ScenarioClaimLine[];
  /** Empty means the claim pays. */
  readonly denyCarcs: readonly Carc[];
  readonly adjudicationDays: number;
};

export type ScenarioRoster = {
  readonly id: RosterSubmissionId;
  readonly loadDays: number;
  /** Non-delegated payers reject everyone who was never individually credentialed. */
  readonly rejectedProviderIds: readonly ProviderId[];
};

export type ScenarioModel = {
  readonly applications: readonly ScenarioApplication[];
  readonly claims: readonly ScenarioClaim[];
  readonly rosters: readonly ScenarioRoster[];
};

const EMPTY: ScenarioModel = { applications: [], claims: [], rosters: [] };

const MODELS: Readonly<Record<string, ScenarioModel>> = {
  'solo-lmft-tulsa': {
    applications: [
      { id: 'app_1', payerId: 'mcr', approvalDays: 15, stalls: false },
      { id: 'app_2', payerId: 'nbh', approvalDays: 75, stalls: false },
      // Never authorized inside CAQH. It simply never moves, and nothing says so.
      { id: 'app_3', payerId: 'cbh', approvalDays: 72, stalls: true },
    ],
    claims: [
      {
        id: 'clm_1', payerId: 'mcr', licenseType: 'LMFT', adjudicationDays: 18,
        lines: [{ id: 'cln_1', cpt: '90837', chargeCents: 20000 }],
        denyCarcs: [],
      },
      {
        // Behavioural health at Meridian Choice is carved out to Cascadia Behavioral.
        id: 'clm_2', payerId: 'mrd', licenseType: 'LMFT', adjudicationDays: 21,
        lines: [{ id: 'cln_2', cpt: '90834', chargeCents: 16000 }],
        denyCarcs: ['CO-109'],
      },
    ],
    rosters: [],
  },
  'psyd-sacramento': {
    applications: [
      { id: 'app_1', payerId: 'mcr', approvalDays: 15, stalls: false },
      { id: 'app_2', payerId: 'nbh', approvalDays: 75, stalls: false },
      { id: 'app_3', payerId: 'smb', approvalDays: 65, stalls: false },
    ],
    claims: [
      {
        id: 'clm_1', payerId: 'mcr', licenseType: 'PsyD', adjudicationDays: 17,
        lines: [{ id: 'cln_1', cpt: '90834', chargeCents: 18000 }],
        denyCarcs: [],
      },
      {
        // Approved under the OLD tax id and the OLD location; this claim carries the new pair.
        id: 'clm_2', payerId: 'mcr', licenseType: 'PsyD', adjudicationDays: 19,
        lines: [{ id: 'cln_2', cpt: '90837', chargeCents: 22500 }],
        denyCarcs: ['CO-B7'],
      },
    ],
    rosters: [],
  },
  'denial-heavy-group': {
    applications: [
      { id: 'app_1', payerId: 'evc', approvalDays: 80, stalls: false },
    ],
    claims: [
      {
        id: 'clm_1', payerId: 'evc', licenseType: 'LPC', adjudicationDays: 22,
        lines: [{ id: 'cln_1', cpt: '90837', chargeCents: 20000 }], denyCarcs: ['CO-B7'],
      },
      {
        id: 'clm_2', payerId: 'evc', licenseType: 'LPC', adjudicationDays: 22,
        lines: [{ id: 'cln_2', cpt: '90834', chargeCents: 16000 }], denyCarcs: ['CO-B7'],
      },
      {
        id: 'clm_3', payerId: 'evc', licenseType: 'LMFT', adjudicationDays: 24,
        lines: [{ id: 'cln_3', cpt: '90837', chargeCents: 20000 }], denyCarcs: ['CO-B7'],
      },
      {
        // The owner WAS individually credentialed, so hers pays. That is what makes the two
        // associates' denials look like something other than delegation.
        id: 'clm_4', payerId: 'evc', licenseType: 'LCSW', adjudicationDays: 20,
        lines: [{ id: 'cln_4', cpt: '90853', chargeCents: 6000 }], denyCarcs: [],
      },
    ],
    rosters: [
      // Evercare Behavioral is NON-DELEGATED: the roster loads, and the two clinicians who
      // were never individually credentialed come straight back off it.
      { id: 'ros_1', loadDays: 12, rejectedProviderIds: ['prv_2', 'prv_3'] },
      { id: 'ros_2', loadDays: 16, rejectedProviderIds: [] },
    ],
  },
  // COLD START. The practice's own paperwork, already in flight when Panelist was opened.
  // Non-empty on purpose: a scenario whose whole point is "an empty Panelist is not an empty
  // practice" cannot be modelled as an empty world.
  'cold-start': {
    applications: [
      { id: 'app_1', payerId: 'nbh', approvalDays: 70, stalls: false },
    ],
    claims: [],
    rosters: [
      // The plan takes the owner and hands the associate straight back: she has no individual
      // application anywhere, and the roster file is not a credentialing application.
      { id: 'ros_1', loadDays: 14, rejectedProviderIds: ['prv_2'] },
    ],
  },
};

export function scenarioModel(scenarioId: string): ScenarioModel {
  const m = MODELS[scenarioId];
  return m === undefined ? EMPTY : m;
}

export function scenarioApplication(scenarioId: string, id: string): ScenarioApplication | null {
  for (const a of scenarioModel(scenarioId).applications) if (a.id === id) return a;
  return null;
}

export function scenarioClaim(scenarioId: string, id: string): ScenarioClaim | null {
  for (const c of scenarioModel(scenarioId).claims) if (c.id === id) return c;
  return null;
}

export function scenarioRoster(scenarioId: string, id: string): ScenarioRoster | null {
  for (const r of scenarioModel(scenarioId).rosters) if (r.id === id) return r;
  return null;
}
