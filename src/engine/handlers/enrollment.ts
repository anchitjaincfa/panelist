/**
 * Handler slice — A2 — evidence + triage + investigations.
 *
 * The keys, the module name and the exported symbol are FROZEN: `engine/step.ts` builds its
 * dispatch table from them.
 *
 * THREE RULES THAT ARE LOAD-BEARING HERE, not stylistic:
 *  1. **Opening an investigation changes NO payer-side state.** Nothing in this file writes to
 *     `state.observed` except `evidenceRequests` (the operator's own outbox) and the operator's
 *     own supersession / contradiction decisions. There is no path from an investigation to a
 *     claim, an application or an enrollment segment.
 *  2. **`confirmedDefect` is a stored operator act, never a threshold.** `ConfirmSharedDefect`
 *     is REJECTED unless the cited evidence satisfies the confirmation rule of every cited
 *     item — and `rep_call` is `never_confirming`, so a phone call can suggest and can never
 *     settle it.
 *  3. **Splitting preserves membership exactly.** Every claim in the parent ends up in exactly
 *     one of the two investigations: none lost, none duplicated.
 */
import type { EpochDay } from '../../core/brand';
import { subjectKey } from '../../core/events';
import type { ClaimId, EvidenceId, HypothesisId, InvestigationId } from '../../core/ids';
import type {
  Contradiction, Evidence, EvidenceRequest, Investigation, StoredAssertion, WorldState,
} from '../../core/world';
import { channelActionCost, channelLatencyDays } from '../../data/rulebook/actions';
import { channelPrior } from '../../data/rulebook/channels';
import { addDays } from '../dates';
import { checkConfirmation, evidenceByIds, investigationReport } from '../enrollment';
import type { Handler, HandlerSlice } from './kit';
import { accept, chargeActions, reject } from './kit';

/* ────────────────────────────── helpers ────────────────────────────── */

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function dedupeClaimIds(xs: readonly ClaimId[]): readonly ClaimId[] {
  const seen = new Set<string>();
  const out: ClaimId[] = [];
  for (const x of xs) {
    if (seen.has(x)) continue;
    seen.add(x);
    out.push(x);
  }
  return out.slice().sort(cmpStr);
}

function withInvestigation(state: WorldState, inv: Investigation): WorldState {
  return {
    ...state,
    workspace: {
      ...state.workspace,
      investigations: { ...state.workspace.investigations, [inv.id]: inv },
    },
  };
}

function findEvidence(state: WorldState, id: EvidenceId): Evidence | null {
  for (const e of state.observed.evidence) if (e.id === id) return e;
  return null;
}

function replaceEvidence(state: WorldState, next: readonly Evidence[]): WorldState {
  return { ...state, observed: { ...state.observed, evidence: next } };
}

/** Every hypothesis id the reasoner currently produces for this investigation. */
function liveHypothesisIds(
  state: WorldState,
  investigationId: InvestigationId,
): readonly HypothesisId[] {
  const rep = investigationReport(state, investigationId);
  if (rep === null) return [];
  return rep.hypotheses.map((h) => h.hypothesisId);
}

/* ────────────────────────────── evidence ────────────────────────────── */

const handleRequestEvidence: Handler<'RequestEvidence'> = (state, ev) => {
  if (state.observed.evidenceRequests[ev.requestId] !== undefined) {
    return reject('DUPLICATE_ID', `evidence request ${ev.requestId} already exists`);
  }
  if (channelPrior(ev.channel) === null) {
    return reject('BAD_PAYLOAD', `unknown evidence channel: ${ev.channel}`);
  }
  const charged = chargeActions(state, ev.channel);
  if (!charged.ok) return charged;

  const actions = channelActionCost(ev.channel);
  const latency = channelLatencyDays(ev.channel);
  const request: EvidenceRequest = {
    id: ev.requestId,
    channel: ev.channel,
    subject: ev.subject,
    question: ev.question,
    requestedOn: charged.state.meta.today,
    expectedOn: addDays(charged.state.meta.today, latency),
    cost: { actions, latencyDays: latency, moneyCents: 0 },
    cancelledOn: null,
    fulfilledByEvidenceId: null,
  };
  return accept({
    ...charged.state,
    observed: {
      ...charged.state.observed,
      evidenceRequests: {
        ...charged.state.observed.evidenceRequests,
        [ev.requestId]: request,
      },
    },
  });
};

/** NO REFUND. A call that came back with nothing was still a call. */
const handleCancelEvidenceRequest: Handler<'CancelEvidenceRequest'> = (state, ev) => {
  const r = state.observed.evidenceRequests[ev.requestId];
  if (r === undefined) return reject('UNKNOWN_ENTITY', `no evidence request ${ev.requestId}`);
  if (r.cancelledOn !== null) {
    return reject('ILLEGAL_TRANSITION', `${ev.requestId} is already cancelled`);
  }
  if (r.fulfilledByEvidenceId !== null) {
    return reject('ILLEGAL_TRANSITION', `${ev.requestId} has already been answered`);
  }
  const next: EvidenceRequest = { ...r, cancelledOn: state.meta.today };
  return accept({
    ...state,
    observed: {
      ...state.observed,
      evidenceRequests: { ...state.observed.evidenceRequests, [ev.requestId]: next },
    },
  });
};

const handleMarkEvidenceRead: Handler<'MarkEvidenceRead'> = (state, ev) => {
  if (findEvidence(state, ev.evidenceId) === null) {
    return reject('UNKNOWN_ENTITY', `no evidence ${ev.evidenceId}`);
  }
  if (state.workspace.readEvidence.includes(ev.evidenceId)) return accept(state);
  const next: readonly EvidenceId[] = [...state.workspace.readEvidence, ev.evidenceId]
    .slice()
    .sort(cmpStr);
  return accept({ ...state, workspace: { ...state.workspace, readEvidence: next } });
};

/**
 * Supersession is SAME CHANNEL, same subject, same question, strictly later. Cross-channel
 * disagreement is a Contradiction, and collapsing the two silently discards the operator's
 * decision. Invariant I10 asserts exactly this shape.
 */
const handleMarkEvidenceSuperseded: Handler<'MarkEvidenceSuperseded'> = (state, ev) => {
  const older = findEvidence(state, ev.evidenceId);
  const newer = findEvidence(state, ev.supersededByEvidenceId);
  if (older === null) return reject('UNKNOWN_ENTITY', `no evidence ${ev.evidenceId}`);
  if (newer === null) {
    return reject('UNKNOWN_ENTITY', `no evidence ${ev.supersededByEvidenceId}`);
  }
  if (older.id === newer.id) {
    return reject('BAD_PAYLOAD', 'a piece of evidence cannot supersede itself');
  }
  if (older.supersededBy !== null) {
    return reject('ILLEGAL_TRANSITION', `${older.id} is already superseded`);
  }
  if (older.source.channel !== newer.source.channel) {
    return reject(
      'ILLEGAL_TRANSITION',
      'supersession is same-channel only. Two different channels disagreeing is a '
      + 'contradiction, and contradictions are never resolved automatically.',
    );
  }
  if (subjectKey(older.subject) !== subjectKey(newer.subject)) {
    return reject('ILLEGAL_TRANSITION', 'supersession requires the same subject');
  }
  if (older.question !== newer.question) {
    return reject('ILLEGAL_TRANSITION', 'supersession requires the same question');
  }
  const laterOrd = newer.ord[0] > older.ord[0]
    || (newer.ord[0] === older.ord[0] && newer.ord[1] > older.ord[1])
    || (newer.ord[0] === older.ord[0] && newer.ord[1] === older.ord[1]
      && newer.ord[2] > older.ord[2]);
  if (!laterOrd) {
    return reject('ILLEGAL_TRANSITION', 'the superseding evidence must be strictly later');
  }
  const next = state.observed.evidence.map((e) => {
    if (e.id === older.id) {
      return { ...e, supersededBy: newer.id, supersessionBasis: 'operator_marked' as const };
    }
    if (e.id === newer.id) return { ...e, supersedes: older.id };
    return e;
  });
  return accept(replaceEvidence(state, next));
};

/** Contradictions are NEVER auto-resolved. Only this handler writes `resolvedOn`. */
const handleResolveContradiction: Handler<'ResolveContradiction'> = (state, ev) => {
  const c = state.observed.contradictions[ev.contradictionId];
  if (c === undefined) return reject('UNKNOWN_ENTITY', `no contradiction ${ev.contradictionId}`);
  if (c.resolvedOn !== null) {
    return reject('ILLEGAL_TRANSITION', `${ev.contradictionId} is already resolved`);
  }
  if (!c.evidenceIds.includes(ev.keptEvidenceId)) {
    return reject('BAD_PAYLOAD', 'the kept evidence is not part of this contradiction');
  }
  if (ev.rationale.trim().length === 0) {
    return reject('BAD_PAYLOAD', 'keeping one source over another needs a reason on the record');
  }
  const next: Contradiction = {
    ...c,
    resolvedOn: state.meta.today,
    keptEvidenceId: ev.keptEvidenceId,
    rationale: ev.rationale,
  };
  return accept({
    ...state,
    observed: {
      ...state.observed,
      contradictions: { ...state.observed.contradictions, [c.id]: next },
    },
  });
};

const handleReopenContradiction: Handler<'ReopenContradiction'> = (state, ev) => {
  const c = state.observed.contradictions[ev.contradictionId];
  if (c === undefined) return reject('UNKNOWN_ENTITY', `no contradiction ${ev.contradictionId}`);
  if (c.resolvedOn === null) {
    return reject('ILLEGAL_TRANSITION', `${ev.contradictionId} is not resolved`);
  }
  const next: Contradiction = {
    ...c,
    resolvedOn: null,
    keptEvidenceId: null,
    rationale: ev.reason,
    reopenedOn: state.meta.today,
  };
  return accept({
    ...state,
    observed: {
      ...state.observed,
      contradictions: { ...state.observed.contradictions, [c.id]: next },
    },
  });
};

/** Operator claims that MAY BE WRONG. They never enter `observed`. */
const handleAssertFact: Handler<'AssertFact'> = (state, ev) => {
  if (state.assertions[ev.assertionId] !== undefined) {
    return reject('DUPLICATE_ID', `assertion ${ev.assertionId} already exists`);
  }
  for (const id of ev.basisEvidenceIds) {
    if (findEvidence(state, id) === null) {
      return reject('UNKNOWN_ENTITY', `assertion cites unknown evidence ${id}`);
    }
  }
  const a: StoredAssertion = {
    id: ev.assertionId,
    subject: ev.subject,
    assertion: ev.assertion,
    basisEvidenceIds: ev.basisEvidenceIds,
    assertedOn: state.meta.today,
    retractedOn: null,
    retractionReason: null,
  };
  return accept({ ...state, assertions: { ...state.assertions, [ev.assertionId]: a } });
};

const handleRetractAssertion: Handler<'RetractAssertion'> = (state, ev) => {
  const a = state.assertions[ev.assertionId];
  if (a === undefined) return reject('UNKNOWN_ENTITY', `no assertion ${ev.assertionId}`);
  if (a.retractedOn !== null) {
    return reject('ILLEGAL_TRANSITION', `${ev.assertionId} is already retracted`);
  }
  const next: StoredAssertion = {
    ...a, retractedOn: state.meta.today, retractionReason: ev.reason,
  };
  return accept({ ...state, assertions: { ...state.assertions, [a.id]: next } });
};

/* ────────────────────────────── investigations ────────────────────────────── */

/**
 * Opening an investigation records what you believe you are looking at. It contacts nobody and
 * changes nothing at the payer: this handler writes to `workspace` only.
 */
const handleOpenInvestigation: Handler<'OpenInvestigation'> = (state, ev) => {
  if (state.workspace.investigations[ev.investigationId] !== undefined) {
    return reject('DUPLICATE_ID', `investigation ${ev.investigationId} already exists`);
  }
  if (ev.seedClaimIds.length === 0) {
    return reject('BAD_PAYLOAD', 'an investigation needs at least one claim');
  }
  if (ev.title.trim().length === 0) {
    return reject('BAD_PAYLOAD', 'an investigation needs a title');
  }
  for (const id of ev.seedClaimIds) {
    if (state.observed.claims[id] === undefined) {
      return reject('UNKNOWN_ENTITY', `no claim ${id}`);
    }
  }
  const inv: Investigation = {
    id: ev.investigationId,
    title: ev.title,
    claimIds: dedupeClaimIds(ev.seedClaimIds),
    openedOn: state.meta.today,
    pinnedHypothesisId: null,
    dismissedHypothesisIds: [],
    confirmedDefect: null,
    resolution: null,
    closedOn: null,
    reopenedOn: null,
    mergedIntoInvestigationId: null,
    splitFromInvestigationId: null,
  };
  return accept(withInvestigation(state, inv));
};

const handleAttachClaims: Handler<'AttachClaimsToInvestigation'> = (state, ev) => {
  const inv = state.workspace.investigations[ev.investigationId];
  if (inv === undefined) {
    return reject('UNKNOWN_ENTITY', `no investigation ${ev.investigationId}`);
  }
  if (inv.closedOn !== null) {
    return reject('ILLEGAL_TRANSITION', 'reopen the investigation before attaching claims');
  }
  for (const id of ev.claimIds) {
    if (state.observed.claims[id] === undefined) {
      return reject('UNKNOWN_ENTITY', `no claim ${id}`);
    }
  }
  return accept(withInvestigation(state, {
    ...inv,
    claimIds: dedupeClaimIds([...inv.claimIds, ...ev.claimIds]),
  }));
};

const handleDetachClaims: Handler<'DetachClaimsFromInvestigation'> = (state, ev) => {
  const inv = state.workspace.investigations[ev.investigationId];
  if (inv === undefined) {
    return reject('UNKNOWN_ENTITY', `no investigation ${ev.investigationId}`);
  }
  if (inv.closedOn !== null) {
    return reject('ILLEGAL_TRANSITION', 'reopen the investigation before detaching claims');
  }
  for (const id of ev.claimIds) {
    if (!inv.claimIds.includes(id)) {
      return reject('UNKNOWN_ENTITY', `claim ${id} is not on this investigation`);
    }
  }
  const kept = inv.claimIds.filter((id) => !ev.claimIds.includes(id));
  if (kept.length === 0) {
    return reject(
      'ILLEGAL_TRANSITION',
      'detaching every claim would leave an investigation about nothing. Close it instead.',
    );
  }
  return accept(withInvestigation(state, { ...inv, claimIds: dedupeClaimIds(kept) }));
};

/**
 * SPLIT PRESERVES MEMBERSHIP EXACTLY. The moved claims must be a non-empty PROPER subset, so
 * the union of the two investigations is the original set and their intersection is empty.
 */
const handleSplitInvestigation: Handler<'SplitInvestigation'> = (state, ev) => {
  const inv = state.workspace.investigations[ev.investigationId];
  if (inv === undefined) {
    return reject('UNKNOWN_ENTITY', `no investigation ${ev.investigationId}`);
  }
  if (state.workspace.investigations[ev.newInvestigationId] !== undefined) {
    return reject('DUPLICATE_ID', `investigation ${ev.newInvestigationId} already exists`);
  }
  if (inv.closedOn !== null) {
    return reject('ILLEGAL_TRANSITION', 'reopen the investigation before splitting it');
  }
  const moved = dedupeClaimIds(ev.claimIds);
  if (moved.length === 0) return reject('BAD_PAYLOAD', 'a split needs at least one claim');
  for (const id of moved) {
    if (!inv.claimIds.includes(id)) {
      return reject('UNKNOWN_ENTITY', `claim ${id} is not on this investigation`);
    }
  }
  const kept = inv.claimIds.filter((id) => !moved.includes(id));
  if (kept.length === 0) {
    return reject(
      'BAD_PAYLOAD',
      'moving every claim is a rename, not a split. Leave at least one behind.',
    );
  }
  if (ev.title.trim().length === 0) {
    return reject('BAD_PAYLOAD', 'the new investigation needs a title');
  }
  const child: Investigation = {
    id: ev.newInvestigationId,
    title: ev.title,
    claimIds: moved,
    openedOn: state.meta.today,
    pinnedHypothesisId: null,
    dismissedHypothesisIds: [],
    confirmedDefect: null,
    resolution: null,
    closedOn: null,
    reopenedOn: null,
    mergedIntoInvestigationId: null,
    splitFromInvestigationId: inv.id,
  };
  const parent: Investigation = { ...inv, claimIds: dedupeClaimIds(kept) };
  return accept(withInvestigation(withInvestigation(state, parent), child));
};

const handleMergeInvestigations: Handler<'MergeInvestigations'> = (state, ev) => {
  const target = state.workspace.investigations[ev.investigationId];
  const source = state.workspace.investigations[ev.mergedInvestigationId];
  if (target === undefined) {
    return reject('UNKNOWN_ENTITY', `no investigation ${ev.investigationId}`);
  }
  if (source === undefined) {
    return reject('UNKNOWN_ENTITY', `no investigation ${ev.mergedInvestigationId}`);
  }
  if (target.id === source.id) {
    return reject('BAD_PAYLOAD', 'an investigation cannot be merged into itself');
  }
  if (source.mergedIntoInvestigationId !== null) {
    return reject('ILLEGAL_TRANSITION', `${source.id} has already been merged`);
  }
  if (target.closedOn !== null) {
    return reject('ILLEGAL_TRANSITION', 'reopen the target investigation before merging into it');
  }
  const merged: Investigation = {
    ...target,
    claimIds: dedupeClaimIds([...target.claimIds, ...source.claimIds]),
  };
  const emptied: Investigation = {
    ...source,
    mergedIntoInvestigationId: target.id,
    closedOn: state.meta.today,
  };
  return accept(withInvestigation(withInvestigation(state, merged), emptied));
};

const handleDismissHypothesis: Handler<'DismissHypothesis'> = (state, ev) => {
  const inv = state.workspace.investigations[ev.investigationId];
  if (inv === undefined) {
    return reject('UNKNOWN_ENTITY', `no investigation ${ev.investigationId}`);
  }
  if (!liveHypothesisIds(state, inv.id).includes(ev.hypothesisId)) {
    return reject('UNKNOWN_ENTITY', `${ev.hypothesisId} is not a live hypothesis here`);
  }
  if (ev.reason.trim().length === 0) {
    return reject('BAD_PAYLOAD', 'ruling an explanation out needs a reason on the record');
  }
  if (inv.dismissedHypothesisIds.includes(ev.hypothesisId)) return accept(state);
  const next: readonly HypothesisId[] = [...inv.dismissedHypothesisIds, ev.hypothesisId]
    .slice()
    .sort(cmpStr);
  const pinned = inv.pinnedHypothesisId === ev.hypothesisId ? null : inv.pinnedHypothesisId;
  return accept(withInvestigation(state, {
    ...inv, dismissedHypothesisIds: next, pinnedHypothesisId: pinned,
  }));
};

const handleUndismissHypothesis: Handler<'UndismissHypothesis'> = (state, ev) => {
  const inv = state.workspace.investigations[ev.investigationId];
  if (inv === undefined) {
    return reject('UNKNOWN_ENTITY', `no investigation ${ev.investigationId}`);
  }
  if (!inv.dismissedHypothesisIds.includes(ev.hypothesisId)) {
    return reject('ILLEGAL_TRANSITION', `${ev.hypothesisId} is not dismissed`);
  }
  return accept(withInvestigation(state, {
    ...inv,
    dismissedHypothesisIds: inv.dismissedHypothesisIds.filter((h) => h !== ev.hypothesisId),
  }));
};

const handlePinHypothesis: Handler<'PinHypothesis'> = (state, ev) => {
  const inv = state.workspace.investigations[ev.investigationId];
  if (inv === undefined) {
    return reject('UNKNOWN_ENTITY', `no investigation ${ev.investigationId}`);
  }
  if (!liveHypothesisIds(state, inv.id).includes(ev.hypothesisId)) {
    return reject('UNKNOWN_ENTITY', `${ev.hypothesisId} is not a live hypothesis here`);
  }
  if (inv.dismissedHypothesisIds.includes(ev.hypothesisId)) {
    return reject('ILLEGAL_TRANSITION', 'undismiss it before pinning it');
  }
  return accept(withInvestigation(state, { ...inv, pinnedHypothesisId: ev.hypothesisId }));
};

/**
 * SUSPECTED becomes CONFIRMED only here, and only when the cited evidence satisfies the
 * confirmation rule of every cited item. `rep_call` is `never_confirming`: reps are wrong
 * roughly 30% of the time in this generator and that rate is published.
 */
const handleConfirmSharedDefect: Handler<'ConfirmSharedDefect'> = (state, ev) => {
  const inv = state.workspace.investigations[ev.investigationId];
  if (inv === undefined) {
    return reject('UNKNOWN_ENTITY', `no investigation ${ev.investigationId}`);
  }
  if (inv.confirmedDefect !== null) {
    return reject('ILLEGAL_TRANSITION', 'a shared defect is already confirmed here');
  }
  if (!liveHypothesisIds(state, inv.id).includes(ev.hypothesisId)) {
    return reject('UNKNOWN_ENTITY', `${ev.hypothesisId} is not a live hypothesis here`);
  }
  if (inv.dismissedHypothesisIds.includes(ev.hypothesisId)) {
    return reject('ILLEGAL_TRANSITION', 'that explanation has been ruled out');
  }
  if (ev.confirmingEvidenceIds.length === 0) {
    return reject('BAD_PAYLOAD', 'confirmation needs cited evidence');
  }
  for (const id of ev.confirmingEvidenceIds) {
    const e = findEvidence(state, id);
    if (e === null) return reject('UNKNOWN_ENTITY', `no evidence ${id}`);
    if (e.observedOn > state.meta.today) {
      return reject('BAD_PAYLOAD', `${id} is not observable yet`);
    }
  }
  const items = evidenceByIds(state, ev.confirmingEvidenceIds);
  const check = checkConfirmation(items);
  if (!check.satisfied) {
    return reject('ILLEGAL_TRANSITION', check.reasons.join(' '));
  }
  const confirmedOn: EpochDay = state.meta.today;
  return accept(withInvestigation(state, {
    ...inv,
    confirmedDefect: {
      hypothesisId: ev.hypothesisId,
      confirmingEvidenceIds: [...ev.confirmingEvidenceIds].slice().sort(cmpStr),
      confirmedOn,
    },
  }));
};

const handleRevokeSharedDefect: Handler<'RevokeSharedDefect'> = (state, ev) => {
  const inv = state.workspace.investigations[ev.investigationId];
  if (inv === undefined) {
    return reject('UNKNOWN_ENTITY', `no investigation ${ev.investigationId}`);
  }
  if (inv.confirmedDefect === null) {
    return reject('ILLEGAL_TRANSITION', 'nothing is confirmed here');
  }
  if (ev.reason.trim().length === 0) {
    return reject('BAD_PAYLOAD', 'withdrawing a confirmation needs a reason on the record');
  }
  return accept(withInvestigation(state, { ...inv, confirmedDefect: null }));
};

const handleCloseInvestigation: Handler<'CloseInvestigation'> = (state, ev) => {
  const inv = state.workspace.investigations[ev.investigationId];
  if (inv === undefined) {
    return reject('UNKNOWN_ENTITY', `no investigation ${ev.investigationId}`);
  }
  if (inv.closedOn !== null) return reject('ILLEGAL_TRANSITION', 'already closed');
  if (ev.resolution === 'corrected' && inv.confirmedDefect === null) {
    return reject(
      'ILLEGAL_TRANSITION',
      'closing as corrected asserts a defect was found and fixed. Confirm the shared defect '
      + 'first, or close as insufficient evidence.',
    );
  }
  return accept(withInvestigation(state, {
    ...inv, resolution: ev.resolution, closedOn: state.meta.today,
  }));
};

const handleReopenInvestigation: Handler<'ReopenInvestigation'> = (state, ev) => {
  const inv = state.workspace.investigations[ev.investigationId];
  if (inv === undefined) {
    return reject('UNKNOWN_ENTITY', `no investigation ${ev.investigationId}`);
  }
  if (inv.closedOn === null) return reject('ILLEGAL_TRANSITION', 'it is not closed');
  if (inv.mergedIntoInvestigationId !== null) {
    return reject('ILLEGAL_TRANSITION', 'this investigation was merged into another one');
  }
  if (ev.reason.trim().length === 0) {
    return reject('BAD_PAYLOAD', 'reopening needs a reason on the record');
  }
  return accept(withInvestigation(state, {
    ...inv, closedOn: null, resolution: null, reopenedOn: state.meta.today,
  }));
};

export const enrollmentHandlers = {
  RequestEvidence: handleRequestEvidence,
  CancelEvidenceRequest: handleCancelEvidenceRequest,
  MarkEvidenceRead: handleMarkEvidenceRead,
  MarkEvidenceSuperseded: handleMarkEvidenceSuperseded,
  ResolveContradiction: handleResolveContradiction,
  ReopenContradiction: handleReopenContradiction,
  AssertFact: handleAssertFact,
  RetractAssertion: handleRetractAssertion,
  OpenInvestigation: handleOpenInvestigation,
  AttachClaimsToInvestigation: handleAttachClaims,
  DetachClaimsFromInvestigation: handleDetachClaims,
  SplitInvestigation: handleSplitInvestigation,
  MergeInvestigations: handleMergeInvestigations,
  DismissHypothesis: handleDismissHypothesis,
  UndismissHypothesis: handleUndismissHypothesis,
  PinHypothesis: handlePinHypothesis,
  ConfirmSharedDefect: handleConfirmSharedDefect,
  RevokeSharedDefect: handleRevokeSharedDefect,
  CloseInvestigation: handleCloseInvestigation,
  ReopenInvestigation: handleReopenInvestigation,
} satisfies HandlerSlice<
  | 'RequestEvidence'
  | 'CancelEvidenceRequest'
  | 'MarkEvidenceRead'
  | 'MarkEvidenceSuperseded'
  | 'ResolveContradiction'
  | 'ReopenContradiction'
  | 'AssertFact'
  | 'RetractAssertion'
  | 'OpenInvestigation'
  | 'AttachClaimsToInvestigation'
  | 'DetachClaimsFromInvestigation'
  | 'SplitInvestigation'
  | 'MergeInvestigations'
  | 'DismissHypothesis'
  | 'UndismissHypothesis'
  | 'PinHypothesis'
  | 'ConfirmSharedDefect'
  | 'RevokeSharedDefect'
  | 'CloseInvestigation'
  | 'ReopenInvestigation'
>;
