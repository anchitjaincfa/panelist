/**
 * Handler slice — A6 — group / roster + the propose-only gate.
 *
 * The keys, the module name and the exported symbol are FROZEN: `engine/step.ts` builds its
 * dispatch table from them, and a missing key is a compile error there.
 *
 * Every handler has signature `(state, ev, ctx) => StepResult` and MUST NOT THROW. Return
 * `reject(code, detail)` for anything illegal; the reducer records it in `state.rejected`.
 * Use `chargeActions(state, channel)` for COSTLY events — do not invent a second budget rule.
 *
 * THE PROPOSE-ONLY GATE lives here because CONTRACT §1 makes it ONE generic family shared by
 * every domain, not a per-domain approval. Three separate steps, three separate human acts:
 *
 *   ProposeAction        records inputs, the rule that fired and the output. Changes nothing.
 *   DecideProposal       a human approves or rejects. Approving is NOT sending.
 *   SubmitApprovedProposal   the ONLY executing step in the whole product.
 *
 * Execution dispatches into the OWNING domain's handler with a synthesized event, so there is
 * exactly one implementation of "appeal a claim" and the gate cannot drift from it.
 */
import type { PanelistEvent, ProposedAction } from '../../core/events';
import type {
  GroupId, LocationId, ProviderId, Tin,
} from '../../core/ids';
import type {
  ObservedGroup, ObservedRosterSubmission, Proposal, StepResult, WorldState,
} from '../../core/world';
import { payer } from '../../data/rulebook/payers';
import type { Handler, HandlerSlice, StepCtx } from './kit';
import { accept, reject } from './kit';
import { credentialingHandlers } from './credentialing';
import { enrollmentHandlers } from './enrollment';
import { revenueHandlers } from './revenue';

/*
 * The owning slices, re-typed through `HandlerSlice` so the gate can call them with the full
 * `(state, ev, ctx)` signature. Foundation's stubs are declared as zero-argument thunks; a
 * zero-argument function is assignable to a three-argument function type, so this annotation
 * works against the stubs today and against the real handlers the moment they land, with no
 * edit here. The gate NEVER re-implements another domain's semantics.
 */
const CREDENTIALING: HandlerSlice<'SubmitApplication' | 'FollowUpOnApplication'> =
  credentialingHandlers;
const ENROLLMENT: HandlerSlice<'RequestEvidence'> = enrollmentHandlers;
const REVENUE: HandlerSlice<'ResubmitClaim' | 'AppealClaim' | 'WriteOffClaim'> = revenueHandlers;

/* ══════════════════════════════ shared guards ══════════════════════════════ */

function group(state: WorldState, groupId: GroupId): ObservedGroup | null {
  const g = state.observed.groups[groupId];
  return g === undefined ? null : g;
}

function hasPrefix(id: string, prefix: string): boolean {
  return id.startsWith(prefix) && id.length > prefix.length;
}

function putGroup(state: WorldState, g: ObservedGroup): WorldState {
  return {
    ...state,
    observed: { ...state.observed, groups: { ...state.observed.groups, [g.id]: g } },
  };
}

/* ══════════════════════════════ groups ══════════════════════════════ */

/**
 * A group is the Type-2 NPI's home. It is created empty: no tax ID, no locations, no members.
 * The tax ID is set separately because binding an EIN to the Type-2 NPI is its own act with
 * its own consequences — every payer contract hangs off it.
 */
const handleCreateGroup: Handler<'CreateGroup'> = (state, ev) => {
  if (!hasPrefix(ev.groupId, 'grp_')) {
    return reject('BAD_PAYLOAD', `group id must be grp_-prefixed: ${ev.groupId}`);
  }
  if (ev.name.trim().length === 0) return reject('BAD_PAYLOAD', 'group name is empty');
  if (state.observed.groups[ev.groupId] !== undefined) {
    return reject('DUPLICATE_ID', `group ${ev.groupId} already exists`);
  }
  const g: ObservedGroup = {
    id: ev.groupId,
    name: ev.name,
    tin: null,
    memberProviderIds: [],
    locationIds: [],
    delegatedByPayer: {},
  };
  return accept(putGroup(state, g));
};

/** The EIN the group's Type-2 NPI bills under. Changing it re-grains every enrollment. */
const handleSetGroupTin: Handler<'SetGroupTin'> = (state, ev) => {
  const g = group(state, ev.groupId);
  if (g === null) return reject('UNKNOWN_ENTITY', `no group ${ev.groupId}`);
  if (!hasPrefix(ev.tin, 'tin_')) {
    return reject('BAD_PAYLOAD', `tax id must be tin_-prefixed: ${ev.tin}`);
  }
  if (g.tin === ev.tin) return accept(state);
  const tin: Tin = ev.tin;
  return accept(putGroup(state, { ...g, tin }));
};

/**
 * Roster membership is a LOCAL list. It is not credentialing, it is not linkage, and it is
 * not visible to any payer until a roster file is submitted — NPPES keeps no roster at all.
 *
 * The provider record is deliberately NOT required to exist: a roster file routinely carries a
 * clinician the practice management system has never heard of, and rejecting that here would
 * hide the exact mess this screen exists to show. An unrecognised id renders as the id.
 */
const handleAddProviderToRoster: Handler<'AddProviderToRoster'> = (state, ev) => {
  const g = group(state, ev.groupId);
  if (g === null) return reject('UNKNOWN_ENTITY', `no group ${ev.groupId}`);
  if (!hasPrefix(ev.providerId, 'prv_')) {
    return reject('BAD_PAYLOAD', `provider id must be prv_-prefixed: ${ev.providerId}`);
  }
  if (g.memberProviderIds.includes(ev.providerId)) {
    return reject('ILLEGAL_TRANSITION', `${ev.providerId} is already on the ${g.name} roster`);
  }
  const memberProviderIds: readonly ProviderId[] = [...g.memberProviderIds, ev.providerId];
  return accept(putGroup(state, { ...g, memberProviderIds }));
};

const handleRemoveProviderFromRoster: Handler<'RemoveProviderFromRoster'> = (state, ev) => {
  const g = group(state, ev.groupId);
  if (g === null) return reject('UNKNOWN_ENTITY', `no group ${ev.groupId}`);
  if (!g.memberProviderIds.includes(ev.providerId)) {
    return reject('ILLEGAL_TRANSITION', `${ev.providerId} is not on the ${g.name} roster`);
  }
  if (ev.reason.trim().length === 0) {
    return reject('BAD_PAYLOAD', 'a roster removal needs a reason');
  }
  const memberProviderIds = g.memberProviderIds.filter((p) => p !== ev.providerId);
  return accept(putGroup(state, { ...g, memberProviderIds }));
};

/**
 * ALL OR NOTHING. A bulk add that silently drops three of five rows is how a practice ends up
 * believing it rostered people it did not. Duplicates inside the batch are a bad payload, not
 * a shrug.
 */
const handleBulkAddProvidersToRoster: Handler<'BulkAddProvidersToRoster'> = (state, ev) => {
  const g = group(state, ev.groupId);
  if (g === null) return reject('UNKNOWN_ENTITY', `no group ${ev.groupId}`);
  if (ev.providerIds.length === 0) {
    return reject('BAD_PAYLOAD', 'bulk add carried no clinicians');
  }
  const seen = new Set<string>();
  for (const p of ev.providerIds) {
    if (!hasPrefix(p, 'prv_')) {
      return reject('BAD_PAYLOAD', `provider id must be prv_-prefixed: ${p}`);
    }
    if (seen.has(p)) return reject('BAD_PAYLOAD', `${p} appears twice in the same bulk add`);
    seen.add(p);
    if (g.memberProviderIds.includes(p)) {
      return reject('ILLEGAL_TRANSITION', `${p} is already on the ${g.name} roster`);
    }
  }
  const memberProviderIds: readonly ProviderId[] = [...g.memberProviderIds, ...ev.providerIds];
  return accept(putGroup(state, { ...g, memberProviderIds }));
};

const handleAddLocationToGroup: Handler<'AddLocationToGroup'> = (state, ev) => {
  const g = group(state, ev.groupId);
  if (g === null) return reject('UNKNOWN_ENTITY', `no group ${ev.groupId}`);
  if (!hasPrefix(ev.locationId, 'loc_')) {
    return reject('BAD_PAYLOAD', `location id must be loc_-prefixed: ${ev.locationId}`);
  }
  if (g.locationIds.includes(ev.locationId)) return accept(state);
  const locationIds: readonly LocationId[] = [...g.locationIds, ev.locationId];
  return accept(putGroup(state, { ...g, locationIds }));
};

/**
 * A service location is part of the enrollment KEY, so dropping one can un-cover a date of
 * service that was covered yesterday. Removing the last location is refused: a group with no
 * place of service cannot be enrolled anywhere.
 */
const handleRemoveLocationFromGroup: Handler<'RemoveLocationFromGroup'> = (state, ev) => {
  const g = group(state, ev.groupId);
  if (g === null) return reject('UNKNOWN_ENTITY', `no group ${ev.groupId}`);
  if (!g.locationIds.includes(ev.locationId)) {
    return reject('ILLEGAL_TRANSITION', `${ev.locationId} is not a ${g.name} location`);
  }
  if (g.locationIds.length === 1) {
    return reject('ILLEGAL_TRANSITION',
      'this is the group\'s only service location; enrollment is keyed on it');
  }
  const locationIds = g.locationIds.filter((l) => l !== ev.locationId);
  return accept(putGroup(state, { ...g, locationIds }));
};

/* ══════════════════════════════ roster submission ══════════════════════════════ */

/**
 * The moment the local list becomes something a payer has seen. Everything about it can still
 * go wrong afterwards — acknowledgement, load lag, per-clinician rejections — so the record
 * carries those as separate observable fields rather than one "status".
 */
const handleSubmitRosterToPayer: Handler<'SubmitRosterToPayer'> = (state, ev) => {
  if (!hasPrefix(ev.rosterSubmissionId, 'ros_')) {
    return reject('BAD_PAYLOAD', `roster submission id must be ros_-prefixed: ${ev.rosterSubmissionId}`);
  }
  if (state.observed.rosterSubmissions[ev.rosterSubmissionId] !== undefined) {
    return reject('DUPLICATE_ID', `roster submission ${ev.rosterSubmissionId} already exists`);
  }
  const g = group(state, ev.groupId);
  if (g === null) return reject('UNKNOWN_ENTITY', `no group ${ev.groupId}`);
  if (g.tin === null) {
    return reject('ILLEGAL_TRANSITION',
      'the group has no tax ID, and a roster file is filed under the group Type-2 NPI and EIN');
  }
  if (payer(ev.payerId) === null) return reject('UNKNOWN_ENTITY', `no payer ${ev.payerId}`);
  if (!hasPrefix(ev.productId, 'prd_')) {
    return reject('BAD_PAYLOAD', `product id must be prd_-prefixed: ${ev.productId}`);
  }
  if (ev.providerIds.length === 0) {
    return reject('BAD_PAYLOAD', 'a roster file with no clinicians on it is not a submission');
  }
  const seen = new Set<string>();
  for (const p of ev.providerIds) {
    if (seen.has(p)) return reject('BAD_PAYLOAD', `${p} appears twice on the same roster file`);
    seen.add(p);
    if (!g.memberProviderIds.includes(p)) {
      return reject('ILLEGAL_TRANSITION', `${p} is not on the ${g.name} roster`);
    }
  }
  const sub: ObservedRosterSubmission = {
    id: ev.rosterSubmissionId,
    groupId: ev.groupId,
    payerId: ev.payerId,
    productId: ev.productId,
    providerIds: ev.providerIds,
    submittedOn: state.meta.today,
    acknowledgedOn: null,
    loadedOn: null,
    rejectedProviderIds: [],
  };
  return accept({
    ...state,
    observed: {
      ...state.observed,
      rosterSubmissions: { ...state.observed.rosterSubmissions, [sub.id]: sub },
    },
  });
};

/* ══════════════════════════════ the propose-only gate ══════════════════════════════ */

function proposal(state: WorldState, id: string): Proposal | null {
  const p = state.proposals[id];
  return p === undefined ? null : p;
}

function putProposal(state: WorldState, p: Proposal): WorldState {
  return { ...state, proposals: { ...state.proposals, [p.id]: p } };
}

/**
 * Validate that a proposed action refers to things that exist, at PROPOSE time. A queue full
 * of proposals that cannot execute is a queue nobody reads.
 *
 * `submit_roster` is the one action whose frozen payload cannot be executed: it carries only
 * `{rosterSubmissionId, payerId}`, which cannot name the group, the product or the clinicians
 * on the file. Rather than invent them, this rejects with the reason stated in full. First
 * submissions go through `SubmitRosterToPayer`.
 */
function validateAction(state: WorldState, a: ProposedAction): string | null {
  switch (a.p) {
    case 'resubmit_claim':
      if (state.observed.claims[a.claimId] === undefined) return `no claim ${a.claimId}`;
      if (state.observed.claims[a.newClaimId] !== undefined) {
        return `claim ${a.newClaimId} already exists`;
      }
      return null;
    case 'appeal_claim':
      return state.observed.claims[a.claimId] === undefined ? `no claim ${a.claimId}` : null;
    case 'write_off_claim':
      if (state.observed.claims[a.claimId] === undefined) return `no claim ${a.claimId}`;
      if (a.amountCents <= 0) return 'a write-off must be a positive amount';
      return null;
    case 'submit_application':
    case 'follow_up_application':
      return state.observed.applications[a.applicationId] === undefined
        ? `no application ${a.applicationId}` : null;
    case 'request_evidence':
      return state.observed.evidenceRequests[a.requestId] !== undefined
        ? `evidence request ${a.requestId} already exists` : null;
    case 'submit_roster':
      return 'the frozen submit_roster payload carries only a roster submission id and a payer '
        + 'id, so it cannot name the group, the product or the clinicians on the file. Dispatch '
        + 'SubmitRosterToPayer directly.';
    default: {
      const never: never = a;
      return String(never);
    }
  }
}

const handleProposeAction: Handler<'ProposeAction'> = (state, ev) => {
  if (!hasPrefix(ev.proposalId, 'pro_')) {
    return reject('BAD_PAYLOAD', `proposal id must be pro_-prefixed: ${ev.proposalId}`);
  }
  if (state.proposals[ev.proposalId] !== undefined) {
    return reject('DUPLICATE_ID', `proposal ${ev.proposalId} already exists`);
  }
  if (ev.rationale.trim().length === 0) {
    return reject('BAD_PAYLOAD',
      'a proposal with no rationale records neither the inputs nor the rule that fired');
  }
  const bad = validateAction(state, ev.action);
  if (bad !== null) return reject('BAD_PAYLOAD', bad);
  const p: Proposal = {
    id: ev.proposalId,
    origin: ev.origin,
    action: ev.action,
    rationale: ev.rationale,
    proposedOn: state.meta.today,
    decision: null,
    decidedOn: null,
    decisionNote: null,
    submittedOn: null,
    withdrawnOn: null,
    withdrawalReason: null,
  };
  return accept(putProposal(state, p));
};

/** Approving is NOT sending. It records a human decision and nothing else moves. */
const handleDecideProposal: Handler<'DecideProposal'> = (state, ev) => {
  const p = proposal(state, ev.proposalId);
  if (p === null) return reject('UNKNOWN_ENTITY', `no proposal ${ev.proposalId}`);
  if (p.withdrawnOn !== null) {
    return reject('ILLEGAL_TRANSITION', `proposal ${p.id} was withdrawn`);
  }
  if (p.submittedOn !== null) {
    return reject('ILLEGAL_TRANSITION', `proposal ${p.id} has already been submitted`);
  }
  if (p.decision !== null) {
    return reject('ILLEGAL_TRANSITION',
      `proposal ${p.id} was already decided (${p.decision}); withdraw and re-propose instead`);
  }
  if (ev.decision === 'reject' && ev.note.trim().length === 0) {
    return reject('BAD_PAYLOAD', 'a rejection needs a note saying why');
  }
  return accept(putProposal(state, {
    ...p,
    decision: ev.decision,
    decidedOn: state.meta.today,
    decisionNote: ev.note,
  }));
};

/**
 * Synthesize the owning domain's event and run its handler. The gate never re-implements a
 * domain's semantics — if appealing a claim has a rule, that rule lives in `revenue`, fires
 * once, and fires here too.
 */
function execute(state: WorldState, a: ProposedAction, ctx: StepCtx): StepResult {
  switch (a.p) {
    case 'resubmit_claim': {
      const ev: PanelistEvent = {
        id: ctx.eventId, k: 'ResubmitClaim', claimId: a.claimId, newClaimId: a.newClaimId,
        frequencyCode: a.frequencyCode, changes: a.changes,
      };
      return REVENUE.ResubmitClaim(state, ev, ctx);
    }
    case 'appeal_claim': {
      const ev: PanelistEvent = {
        id: ctx.eventId, k: 'AppealClaim', claimId: a.claimId, level: a.level, basis: a.basis,
        attachedEvidenceIds: a.attachedEvidenceIds,
      };
      return REVENUE.AppealClaim(state, ev, ctx);
    }
    case 'write_off_claim': {
      const ev: PanelistEvent = {
        id: ctx.eventId, k: 'WriteOffClaim', claimId: a.claimId, amountCents: a.amountCents,
        reason: a.reason,
      };
      return REVENUE.WriteOffClaim(state, ev, ctx);
    }
    case 'submit_application': {
      const ev: PanelistEvent = {
        id: ctx.eventId, k: 'SubmitApplication', applicationId: a.applicationId,
      };
      return CREDENTIALING.SubmitApplication(state, ev, ctx);
    }
    case 'follow_up_application': {
      const ev: PanelistEvent = {
        id: ctx.eventId, k: 'FollowUpOnApplication', applicationId: a.applicationId,
        channel: a.channel,
      };
      return CREDENTIALING.FollowUpOnApplication(state, ev, ctx);
    }
    case 'request_evidence': {
      const ev: PanelistEvent = {
        id: ctx.eventId, k: 'RequestEvidence', requestId: a.requestId, channel: a.channel,
        subject: a.subject, question: a.question,
      };
      return ENROLLMENT.RequestEvidence(state, ev, ctx);
    }
    case 'submit_roster':
      return reject('BAD_PAYLOAD',
        'the frozen submit_roster payload cannot name the group, product or clinicians; '
        + 'dispatch SubmitRosterToPayer directly');
    default: {
      const never: never = a;
      return reject('BAD_PAYLOAD', String(never));
    }
  }
}

/**
 * THE ONLY EXECUTING STEP IN THE PRODUCT.
 *
 * If the owning domain refuses, the refusal is returned unchanged and the proposal stays
 * approved-but-unsubmitted. A proposal is never marked submitted for something that did not
 * happen.
 */
const handleSubmitApprovedProposal: Handler<'SubmitApprovedProposal'> = (state, ev, ctx) => {
  const p = proposal(state, ev.proposalId);
  if (p === null) return reject('UNKNOWN_ENTITY', `no proposal ${ev.proposalId}`);
  if (p.withdrawnOn !== null) return reject('ILLEGAL_TRANSITION', `proposal ${p.id} was withdrawn`);
  if (p.submittedOn !== null) {
    return reject('ILLEGAL_TRANSITION', `proposal ${p.id} has already been submitted`);
  }
  if (p.decision !== 'approve') {
    return reject('NOT_APPROVED',
      p.decision === 'reject'
        ? `proposal ${p.id} was rejected`
        : `proposal ${p.id} has not been approved by a human yet`);
  }
  const res = execute(state, p.action, ctx);
  if (!res.ok) return res;
  return accept(putProposal(res.state, { ...p, submittedOn: state.meta.today }));
};

const handleWithdrawProposal: Handler<'WithdrawProposal'> = (state, ev) => {
  const p = proposal(state, ev.proposalId);
  if (p === null) return reject('UNKNOWN_ENTITY', `no proposal ${ev.proposalId}`);
  if (p.withdrawnOn !== null) return accept(state);
  if (p.submittedOn !== null) {
    return reject('ILLEGAL_TRANSITION',
      `proposal ${p.id} was already submitted; withdrawing it would not un-send it`);
  }
  if (ev.reason.trim().length === 0) {
    return reject('BAD_PAYLOAD', 'a withdrawal needs a reason');
  }
  return accept(putProposal(state, {
    ...p, withdrawnOn: state.meta.today, withdrawalReason: ev.reason,
  }));
};

/* ══════════════════════════════ the slice ══════════════════════════════ */

export const rosterHandlers = {
  CreateGroup: handleCreateGroup,
  SetGroupTin: handleSetGroupTin,
  AddProviderToRoster: handleAddProviderToRoster,
  RemoveProviderFromRoster: handleRemoveProviderFromRoster,
  BulkAddProvidersToRoster: handleBulkAddProvidersToRoster,
  SubmitRosterToPayer: handleSubmitRosterToPayer,
  AddLocationToGroup: handleAddLocationToGroup,
  RemoveLocationFromGroup: handleRemoveLocationFromGroup,
  ProposeAction: handleProposeAction,
  DecideProposal: handleDecideProposal,
  SubmitApprovedProposal: handleSubmitApprovedProposal,
  WithdrawProposal: handleWithdrawProposal,
} satisfies HandlerSlice<
  | 'CreateGroup'
  | 'SetGroupTin'
  | 'AddProviderToRoster'
  | 'RemoveProviderFromRoster'
  | 'BulkAddProvidersToRoster'
  | 'SubmitRosterToPayer'
  | 'AddLocationToGroup'
  | 'RemoveLocationFromGroup'
  | 'ProposeAction'
  | 'DecideProposal'
  | 'SubmitApprovedProposal'
  | 'WithdrawProposal'
>;
