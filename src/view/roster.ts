/**
 * A6 — group/roster, delegation, bulk add, and the PROPOSE-ONLY APPROVAL GATE.
 * VIEW STUB with FINAL SIGNATURES. NO ARITHMETIC IN THIS FILE.
 *
 * Group membership is NOT automatic linkage. For a non-delegated payer, adding a clinician to
 * the group still requires individual credentialing. Delegation is a first-class field.
 */
import type { WorldState } from '../core/world';
import type {
  Day, PageHeader, ProposalCardModel, ScreenModel, StatTileModel, TableModel, Text,
} from './primitives';
import { EMPTY_TABLE, SYNTHETIC_DATA_NOTICE } from './primitives';

export type RosterMemberRowModel = {
  readonly providerId: string;
  readonly nameLabel: Text;
  readonly licenseTypeLabel: Text;
  readonly npiLabel: Text;
  readonly individuallyCredentialedPayerLabels: readonly Text[];
  readonly coveredByDelegationPayerLabels: readonly Text[];
  readonly stillNeedsIndividualPayerLabels: readonly Text[];
};

export type GroupView = {
  readonly groupId: string;
  readonly nameLabel: Text;
  readonly tinLabel: Text;
  readonly locationLabels: readonly Text[];
  readonly members: readonly RosterMemberRowModel[];
  readonly tiles: readonly StatTileModel[];
};

export type DelegationRowModel = {
  readonly payerLabel: Text;
  readonly productLabel: Text;
  readonly delegatedLabel: Text;
  readonly isKnown: boolean;
  readonly whatItMeans: Text;
  readonly sourceEvidenceIds: readonly string[];
};

export type DelegationView = {
  readonly rows: readonly DelegationRowModel[];
  readonly nonDelegatedWarning: Text;
};

export type RosterSubmissionRowModel = {
  readonly rosterSubmissionId: string;
  readonly payerLabel: Text;
  readonly productLabel: Text;
  readonly submittedOn: Day;
  readonly acknowledgedOn: Day | null;
  readonly loadedOn: Day | null;
  readonly providerCountLabel: Text;
  readonly rejectedProviderLabels: readonly Text[];
  readonly loadLagNote: Text | null;
};

export type RosterSubmissionsView = {
  readonly rows: readonly RosterSubmissionRowModel[];
  readonly table: TableModel;
  readonly lagExplanation: Text;
};

export type ApprovalGateView = {
  readonly pending: readonly ProposalCardModel[];
  readonly decided: readonly ProposalCardModel[];
  readonly submitted: readonly ProposalCardModel[];
  readonly gateExplanation: Text;
};

const HEADER: PageHeader = {
  title: 'Group & roster',
  subtitle: 'Who is on the roster, and who is actually covered.',
  syntheticDataNotice: true,
};

export function groupView(state: WorldState, groupId: string): GroupView | null {
  void state;
  void groupId;
  return null;
}

export function delegationView(state: WorldState, groupId: string): DelegationView {
  void state;
  void groupId;
  return {
    rows: [],
    nonDelegatedWarning:
      'For a non-delegated payer, adding a clinician to the group roster does not credential '
      + 'them. Each clinician still needs an individual application.',
  };
}

export function rosterSubmissionsView(state: WorldState): RosterSubmissionsView {
  void state;
  return {
    rows: [],
    table: EMPTY_TABLE,
    lagExplanation:
      'A roster load happens days after the effective date and is invisible from outside. '
      + 'Claims can deny during that window even when everything was approved on time.',
  };
}

export function approvalGateView(state: WorldState): ApprovalGateView {
  void state;
  return {
    pending: [],
    decided: [],
    submitted: [],
    gateExplanation:
      'Nothing here is sent until you approve it and then submit it. Approving is not sending.',
  };
}

export function rosterScreen(state: WorldState): ScreenModel<RosterSubmissionsView> {
  const body = rosterSubmissionsView(state);
  if (body.rows.length === 0) {
    return {
      header: HEADER,
      body: null,
      empty: {
        title: 'No roster submissions yet',
        body: SYNTHETIC_DATA_NOTICE,
        actionLabel: 'Create a group',
        actionHref: null,
      },
      error: null,
    };
  }
  return { header: HEADER, body, empty: null, error: null };
}
