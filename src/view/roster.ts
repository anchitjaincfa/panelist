/**
 * A6 — group/roster, delegation, bulk add, and the PROPOSE-ONLY APPROVAL GATE.
 * NO ARITHMETIC IN THIS FILE. Every number arrives already computed and already formatted by
 * `engine/roster.ts`; this module shapes it.
 *
 * Group membership is NOT automatic linkage. For a non-delegated payer, adding a clinician to
 * the group still requires individual credentialing. Delegation is a first-class field.
 *
 * NOTE ON WHERE THE WORLD COMES FROM. `app/**` may not import `engine/**` (Boundary 2), and
 * `app/(app)/WorldProvider.tsx` is still a Foundation stub whose `useWorld()` returns a
 * `WorldSpec` rather than a `WorldState` (its own `TODO(f2)`). So the screen entry point below
 * takes a scenario id and folds the world through `fixtures/roster/world.ts`. When
 * WorldProvider starts handing out a real `WorldState`, `rosterWorkspaceFor(state)` is already
 * the function to call and the scenario wrapper can be deleted.
 */
import type { WorldState } from '../core/world';
import type {
  Day, PageHeader, ProposalCardModel, ScreenModel, StatTileModel, TableModel, Text,
} from './primitives';
import { EMPTY_TABLE, SYNTHETIC_DATA_NOTICE, day } from './primitives';
import type {
  DayParts, PathComparison, PathModel, Suggestion,
} from '../engine/roster';
import {
  GATE_EXPLANATION, GROUP_NOT_LINKAGE_NOTE, NPPES_EXPLANATION, allPathComparisons,
  delegationFacts, exposureFacts, groupFacts, memberFacts, payerProductsInPlay, primaryGroupId,
  proposalFacts, rosterSuggestions, rosterTiles, submissionFacts,
} from '../engine/roster';
import { firstScenarioWithGroup, rosterScenarioIds, rosterWorld } from '../fixtures/roster/world';

/* ══════════════════════════════ frozen model shapes ══════════════════════════════ */

export type RosterMemberRowModel = {
  readonly providerId: string;
  readonly nameLabel: Text;
  readonly licenseTypeLabel: Text;
  readonly npiLabel: Text;
  readonly individuallyCredentialedPayerLabels: readonly Text[];
  readonly coveredByDelegationPayerLabels: readonly Text[];
  readonly stillNeedsIndividualPayerLabels: readonly Text[];
  /** Additions below this line; the shape above is the frozen stub signature. */
  readonly delegationUnknownPayerLabels: readonly Text[];
  readonly summaryLabel: Text;
  readonly deniesTodayLabel: Text;
  readonly linkages: readonly MemberLinkageRowModel[];
};

export type MemberLinkageRowModel = {
  readonly key: string;
  readonly payerLabel: Text;
  readonly productLabel: Text;
  readonly stateLabel: Text;
  readonly delegatedLabel: Text;
  readonly claimsDenyToday: boolean;
  readonly effectiveFrom: Day | null;
  readonly rosterSubmittedOn: Day | null;
  readonly rosterLoadedOn: Day | null;
  readonly note: Text;
};

export type GroupView = {
  readonly groupId: string;
  readonly nameLabel: Text;
  readonly tinLabel: Text;
  readonly locationLabels: readonly Text[];
  readonly members: readonly RosterMemberRowModel[];
  readonly tiles: readonly StatTileModel[];
  /** Additions below this line. */
  readonly memberCountLabel: Text;
  readonly hasTin: boolean;
  readonly membersTable: TableModel;
  readonly nppesNote: Text;
  readonly notLinkageNote: Text;
};

export type DelegationRowModel = {
  readonly payerLabel: Text;
  readonly productLabel: Text;
  readonly delegatedLabel: Text;
  readonly isKnown: boolean;
  readonly whatItMeans: Text;
  readonly sourceEvidenceIds: readonly string[];
  /** Additions below this line. */
  readonly key: string;
  readonly basisLabel: Text;
  readonly delegated: boolean | null;
};

export type DelegationView = {
  readonly rows: readonly DelegationRowModel[];
  readonly nonDelegatedWarning: Text;
  /** Additions below this line. */
  readonly table: TableModel;
  readonly paths: readonly PathComparisonModel[];
};

export type PathStepModel = {
  readonly id: string;
  readonly label: Text;
  readonly detail: Text;
  readonly ownerLabel: Text;
  readonly daysLabel: Text;
  readonly isWait: boolean;
};

export type PathSideModel = {
  readonly title: Text;
  readonly headline: Text;
  readonly steps: readonly PathStepModel[];
  readonly p50Label: Text;
  readonly p90Label: Text;
  readonly engineValue: string;
};

export type PathComparisonModel = {
  readonly payerId: string;
  readonly payerLabel: Text;
  readonly archetypeLabel: Text;
  readonly isReal: boolean;
  readonly delegationAvailable: boolean;
  readonly delegated: PathSideModel;
  readonly nonDelegated: PathSideModel;
  readonly extraP50Label: Text;
  readonly extraP90Label: Text;
  readonly extraP50EngineValue: string;
  readonly verdict: Text;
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
  /** Additions below this line. */
  readonly stateLabel: Text;
  readonly loadLagLabel: Text;
  readonly daysWaitingLabel: Text;
};

export type RosterSubmissionsView = {
  readonly rows: readonly RosterSubmissionRowModel[];
  readonly table: TableModel;
  readonly lagExplanation: Text;
};

export type SuggestionCardModel = {
  readonly key: string;
  readonly ruleTitle: Text;
  readonly ruleStatement: Text;
  readonly inputs: readonly Text[];
  readonly output: Text;
  readonly actionLabel: Text;
  readonly alreadyProposed: boolean;
};

export type ApprovalGateView = {
  readonly pending: readonly ProposalCardModel[];
  readonly decided: readonly ProposalCardModel[];
  readonly submitted: readonly ProposalCardModel[];
  readonly gateExplanation: Text;
  /** Additions below this line. */
  readonly suggestions: readonly SuggestionCardModel[];
  readonly detail: readonly ProposalDetailModel[];
};

export type ProposalDetailModel = {
  readonly proposalId: string;
  readonly ruleTitle: Text;
  readonly inputsLabel: Text;
  readonly outputLabel: Text;
  readonly originLabel: Text;
  readonly decisionNote: Text;
};

/* ══════════════════════════════ helpers (no arithmetic) ══════════════════════════════ */

const HEADER: PageHeader = {
  title: 'Group & roster',
  subtitle: 'Who is on the roster, and who is actually covered.',
  syntheticDataNotice: true,
};

function toDay(p: DayParts | null): Day | null {
  return p === null ? null : day(p.iso, p.display, p.fromToday);
}

function requireDay(p: DayParts): Day {
  return day(p.iso, p.display, p.fromToday);
}

function pathSide(p: PathModel): PathSideModel {
  return {
    title: p.title,
    headline: p.headline,
    steps: p.legs.map((leg) => ({
      id: leg.id,
      label: leg.label,
      detail: leg.detail,
      ownerLabel: leg.owner === 'you' ? 'You' : leg.owner === 'payer' ? 'The payer' : 'Nobody',
      daysLabel: leg.daysLabel,
      isWait: leg.owner === 'payer',
    })),
    p50Label: p.p50Label,
    p90Label: p.p90Label,
    engineValue: String(p.p50Days),
  };
}

function pathModel(c: PathComparison): PathComparisonModel {
  return {
    payerId: c.payerId,
    payerLabel: c.payerLabel,
    archetypeLabel: c.archetype,
    isReal: c.isReal,
    delegationAvailable: c.delegationAvailable,
    delegated: pathSide(c.delegated),
    nonDelegated: pathSide(c.nonDelegated),
    extraP50Label: c.extraP50Label,
    extraP90Label: c.extraP90Label,
    extraP50EngineValue: String(c.extraP50Days),
    verdict: c.verdict,
  };
}

function suggestionCard(s: Suggestion): SuggestionCardModel {
  return {
    key: s.key,
    ruleTitle: s.ruleTitle,
    ruleStatement: s.ruleStatement,
    inputs: s.inputs,
    output: s.output,
    actionLabel: s.actionLabel,
    alreadyProposed: s.alreadyProposed,
  };
}

/* ══════════════════════════════ views ══════════════════════════════ */

export function groupView(state: WorldState, groupId: string): GroupView | null {
  const facts = groupFacts(state, groupId);
  if (facts === null) return null;
  const members = memberFacts(state, groupId);

  const rows: readonly RosterMemberRowModel[] = members.map((m) => ({
    providerId: m.providerId,
    nameLabel: m.nameLabel,
    licenseTypeLabel: m.licenseTypeLabel,
    npiLabel: m.npiLabel,
    individuallyCredentialedPayerLabels: m.activePayerLabels,
    coveredByDelegationPayerLabels: m.delegatedPayerLabels,
    stillNeedsIndividualPayerLabels: m.needsIndividualPayerLabels,
    delegationUnknownPayerLabels: m.unknownPayerLabels,
    summaryLabel: m.summaryLabel,
    deniesTodayLabel: m.denyingPayerCountLabel,
    linkages: m.linkages.map((l) => ({
      key: `${l.payerId}|${l.productId}`,
      payerLabel: l.payerLabel,
      productLabel: l.productId,
      stateLabel: l.stateLabel,
      delegatedLabel: l.delegatedLabel,
      claimsDenyToday: l.claimsDenyToday,
      effectiveFrom: toDay(l.effectiveFrom),
      rosterSubmittedOn: toDay(l.rosterSubmittedOn),
      rosterLoadedOn: toDay(l.rosterLoadedOn),
      note: l.note,
    })),
  }));

  const tiles: readonly StatTileModel[] = rosterTiles(state, groupId).map((t) => ({
    label: t.label,
    value: t.value,
    caption: t.detail,
    tone: t.tone,
    dependsOnAssumption: false,
    assumptionKey: null,
  }));

  const membersTable: TableModel = {
    columns: [
      { key: 'name', label: 'Clinician', align: 'left', numericLike: false },
      { key: 'license', label: 'Licence', align: 'left', numericLike: false },
      { key: 'npi', label: 'Type-1 NPI', align: 'left', numericLike: true },
      { key: 'linked', label: 'Linked', align: 'left', numericLike: false },
      { key: 'needs', label: 'Needs individual credentialing', align: 'left', numericLike: false },
    ],
    rows: rows.map((r) => ({
      id: r.providerId,
      cells: {
        name: r.nameLabel,
        license: r.licenseTypeLabel,
        npi: r.npiLabel,
        linked: r.summaryLabel,
        needs: r.stillNeedsIndividualPayerLabels.length === 0
          ? 'none' : r.stillNeedsIndividualPayerLabels.join(', '),
      },
      tone: r.stillNeedsIndividualPayerLabels.length === 0 ? 'ok' : 'late',
      href: null,
    })),
    emptyMessage: 'Nobody is on this roster yet.',
  };

  return {
    groupId: facts.groupId,
    nameLabel: facts.nameLabel,
    tinLabel: facts.tinLabel,
    locationLabels: facts.locationLabels,
    members: rows,
    tiles,
    memberCountLabel: facts.memberCountLabel,
    hasTin: facts.hasTin,
    membersTable,
    nppesNote: NPPES_EXPLANATION,
    notLinkageNote: GROUP_NOT_LINKAGE_NOTE,
  };
}

export function delegationView(state: WorldState, groupId: string): DelegationView {
  const pairs = payerProductsInPlay(state, groupId);
  const rows: readonly DelegationRowModel[] = pairs.map((pp) => {
    const d = delegationFacts(state, groupId, pp.payerId, pp.productId);
    return {
      key: `${pp.payerId}|${pp.productId}`,
      payerLabel: d.payerLabel,
      productLabel: d.productLabel,
      delegatedLabel: d.delegatedLabel,
      isKnown: d.isKnown,
      basisLabel: d.basisLabel,
      delegated: d.delegated,
      whatItMeans: d.whatItMeans,
      sourceEvidenceIds: d.sourceEvidenceIds,
    };
  });

  const table: TableModel = {
    columns: [
      { key: 'payer', label: 'Payer', align: 'left', numericLike: false },
      { key: 'product', label: 'Product', align: 'left', numericLike: false },
      { key: 'delegated', label: 'Delegated', align: 'left', numericLike: false },
      { key: 'basis', label: 'How we know', align: 'left', numericLike: false },
    ],
    rows: rows.map((r) => ({
      id: r.key,
      cells: {
        payer: r.payerLabel,
        product: r.productLabel,
        delegated: r.delegatedLabel,
        basis: r.basisLabel,
      },
      tone: r.delegated === true ? 'ok' : r.delegated === false ? 'warn' : 'neutral',
      href: null,
    })),
    emptyMessage: 'No payer has been touched under this group yet.',
  };

  return {
    rows,
    table,
    paths: allPathComparisons().map(pathModel),
    nonDelegatedWarning:
      'For a non-delegated payer, adding a clinician to the group roster does not credential '
      + 'them. Each clinician still needs an individual application.',
  };
}

export function rosterSubmissionsView(state: WorldState): RosterSubmissionsView {
  const groupId = primaryGroupId(state);
  const facts = submissionFacts(state, groupId);
  const rows: readonly RosterSubmissionRowModel[] = facts.map((f) => ({
    rosterSubmissionId: f.rosterSubmissionId,
    payerLabel: f.payerLabel,
    productLabel: f.productLabel,
    submittedOn: requireDay(f.submittedOn),
    acknowledgedOn: toDay(f.acknowledgedOn),
    loadedOn: toDay(f.loadedOn),
    providerCountLabel: f.providerCountLabel,
    rejectedProviderLabels: f.rejectedProviderLabels,
    loadLagNote: f.loadLagNote,
    stateLabel: f.stateLabel,
    loadLagLabel: f.loadLagLabel,
    daysWaitingLabel: f.daysWaitingLabel,
  }));

  const table: TableModel = rows.length === 0 ? EMPTY_TABLE : {
    columns: [
      { key: 'payer', label: 'Payer', align: 'left', numericLike: false },
      { key: 'clinicians', label: 'On the file', align: 'left', numericLike: true },
      { key: 'submitted', label: 'Submitted', align: 'left', numericLike: false },
      { key: 'loaded', label: 'Loaded', align: 'left', numericLike: false },
      { key: 'lag', label: 'Submit to load', align: 'right', numericLike: true },
      { key: 'rejected', label: 'Bounced', align: 'left', numericLike: false },
    ],
    rows: rows.map((r) => ({
      id: r.rosterSubmissionId,
      cells: {
        payer: r.payerLabel,
        clinicians: r.providerCountLabel,
        submitted: r.submittedOn.display,
        loaded: r.loadedOn === null ? 'not loaded' : r.loadedOn.display,
        lag: r.loadedOn === null ? r.daysWaitingLabel : r.loadLagLabel,
        rejected: r.rejectedProviderLabels.length === 0
          ? 'none' : r.rejectedProviderLabels.join(', '),
      },
      tone: r.loadedOn === null ? 'warn' : r.rejectedProviderLabels.length === 0 ? 'ok' : 'late',
      href: null,
    })),
    emptyMessage: 'No roster file has been sent to a payer yet.',
  };

  return {
    rows,
    table,
    lagExplanation:
      'A roster load happens days after the effective date and is invisible from outside. '
      + 'Claims can deny during that window even when everything was approved on time.',
  };
}

export function approvalGateView(state: WorldState): ApprovalGateView {
  const groupId = primaryGroupId(state);
  const facts = proposalFacts(state);
  const card = (id: string): ProposalCardModel | null => {
    for (const p of facts) {
      if (p.proposalId !== id) continue;
      return {
        proposalId: p.proposalId,
        title: p.title,
        rationale: p.ruleTitle,
        proposedOn: requireDay(p.proposedOn),
        decisionLabel: p.decisionLabel,
        canApprove: p.canApprove,
        canSubmit: p.canSubmit,
      };
    }
    return null;
  };
  const pick = (want: readonly string[]): readonly ProposalCardModel[] => {
    const out: ProposalCardModel[] = [];
    for (const p of facts) {
      if (!want.includes(p.phase)) continue;
      const c = card(p.proposalId);
      if (c !== null) out.push(c);
    }
    return out;
  };

  return {
    pending: pick(['pending']),
    decided: pick(['approved', 'rejected', 'withdrawn']),
    submitted: pick(['submitted']),
    gateExplanation: GATE_EXPLANATION,
    suggestions: groupId === null ? [] : rosterSuggestions(state, groupId).map(suggestionCard),
    detail: facts.map((p) => ({
      proposalId: p.proposalId,
      ruleTitle: p.ruleTitle,
      inputsLabel: p.inputsLabel,
      outputLabel: p.outputLabel,
      originLabel: p.originLabel,
      decisionNote: p.decisionNote,
    })),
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

/* ══════════════════════════════ the whole screen ══════════════════════════════ */

export type RosterWorkspace = {
  readonly header: PageHeader;
  readonly scenarioId: string;
  readonly scenarioIds: readonly string[];
  readonly group: GroupView | null;
  readonly delegation: DelegationView;
  readonly submissions: RosterSubmissionsView;
  readonly gate: ApprovalGateView;
  readonly exposureNote: Text;
  readonly deniedLabel: Text;
  readonly deniedEngineValue: string;
  readonly atRiskLabel: Text;
  readonly atRiskEngineValue: string;
  readonly emptyMessage: Text | null;
};

/** The screen model from a real `WorldState`. This is the function to keep. */
export function rosterWorkspaceFor(state: WorldState, scenarioId: string): RosterWorkspace {
  const groupId = primaryGroupId(state);
  const exposure = groupId === null ? null : exposureFacts(state, groupId);
  return {
    header: HEADER,
    scenarioId,
    scenarioIds: rosterScenarioIds(),
    group: groupId === null ? null : groupView(state, groupId),
    delegation: groupId === null
      ? { rows: [], table: EMPTY_TABLE, paths: allPathComparisons().map(pathModel),
        nonDelegatedWarning:
          'For a non-delegated payer, adding a clinician to the group roster does not '
          + 'credential them. Each clinician still needs an individual application.' }
      : delegationView(state, groupId),
    submissions: rosterSubmissionsView(state),
    gate: approvalGateView(state),
    exposureNote: exposure === null
      ? 'No group, so no group-level exposure to show.'
      : exposure.explanation,
    deniedLabel: exposure === null ? '$0.00' : exposure.deniedLabel,
    deniedEngineValue: exposure === null ? '0' : String(exposure.deniedCents),
    atRiskLabel: exposure === null ? '$0.00' : exposure.atRiskLabel,
    atRiskEngineValue: exposure === null ? '0' : String(exposure.atRiskCents),
    emptyMessage: groupId === null
      ? 'This scenario is a solo practice: one clinician, one tax ID, no group Type-2 NPI. The '
        + 'delegated-versus-not comparison below is still the thing to read before hiring '
        + 'anybody.'
      : null,
  };
}

/** Scenario entry point. See the note at the top of this file. */
export function rosterWorkspaceForScenario(scenarioId: string): RosterWorkspace | null {
  const state = rosterWorld(scenarioId);
  if (state === null) return null;
  return rosterWorkspaceFor(state, scenarioId);
}

/** The scenario the `/roster` route opens on: the first one that actually has a group. */
export function defaultRosterScenarioId(): string {
  const withGroup = firstScenarioWithGroup();
  if (withGroup !== null) return withGroup;
  const first = rosterScenarioIds()[0];
  return first === undefined ? 'solo-lmft-tulsa' : first;
}

export function rosterScenarioIdList(): readonly string[] {
  return rosterScenarioIds();
}
