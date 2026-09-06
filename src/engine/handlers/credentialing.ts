/**
 * Handler slice — A1 — credentialing pipeline.
 *
 * The keys, the module name and the exported symbol are FROZEN: `engine/step.ts` builds its
 * dispatch table from them, and a missing key is a compile error there.
 *
 * Every handler has signature `(state, ev, ctx) => StepResult` and MUST NOT THROW. Anything
 * illegal returns `reject(code, detail)` and the reducer records it in `state.rejected`.
 * `FollowUpOnApplication` is the one COSTLY event here and goes through `chargeActions`.
 *
 * A note on what these handlers deliberately do NOT do: none of them approves anything, sends
 * a contract, or sets an effective date. Payer behaviour arrives from the simulator on
 * `AdvanceClock` and nowhere else — there is no "payer did X" event, and an operator cannot
 * grant themselves a committee approval by dispatching one.
 */
import type { EpochDay } from '../../core/brand';
import type { DocumentKind, SubjectRef } from '../../core/events';
import type { ApplicationId, DocumentId } from '../../core/ids';
import type {
  ObservedApplication, ObservedDocument, PayerInformationRequest, WorldState,
} from '../../core/world';
import { payerLabel } from '../../data/rulebook/payers';
import { tryFromIso } from '../dates';

import type { Handler, HandlerSlice } from './kit';
import { accept, chargeActions, reject } from './kit';

/* ────────────────────────────── shared lookups ────────────────────────────── */

function findApplication(state: WorldState, id: ApplicationId): ObservedApplication | null {
  const a = state.observed.applications[id];
  return a === undefined ? null : a;
}

function findDocument(state: WorldState, id: DocumentId): ObservedDocument | null {
  const d = state.observed.documents[id];
  return d === undefined ? null : d;
}

function isTerminal(app: ObservedApplication): boolean {
  return app.withdrawnOn !== null || app.deniedOn !== null;
}

function putApplication(state: WorldState, app: ObservedApplication): WorldState {
  return {
    ...state,
    observed: {
      ...state.observed,
      applications: { ...state.observed.applications, [app.id]: app },
    },
  };
}

function putDocument(state: WorldState, doc: ObservedDocument): WorldState {
  return {
    ...state,
    observed: {
      ...state.observed,
      documents: { ...state.observed.documents, [doc.id]: doc },
    },
  };
}

function blankApplication(
  id: ApplicationId,
  grain: ObservedApplication['grain'],
  route: ObservedApplication['route'],
  today: EpochDay,
): ObservedApplication {
  return {
    id,
    grain,
    route,
    createdOn: today,
    submittedOn: null,
    stage: 'draft',
    attachedDocumentIds: [],
    payerRequests: [],
    followUps: [],
    approvedOn: null,
    contractSentOn: null,
    countersignedOn: null,
    deniedOn: null,
    withdrawnOn: null,
    withdrawalReason: null,
    supersededByApplicationId: null,
    recredentialDueIso: null,
  };
}

/* ────────────────────────────── handlers ────────────────────────────── */

const handleCreateApplication: Handler<'CreateApplication'> = (state, ev) => {
  if (findApplication(state, ev.applicationId) !== null) {
    return reject('DUPLICATE_ID', `application ${ev.applicationId} already exists`);
  }
  if (state.observed.providers[ev.grain.providerId] === undefined) {
    return reject('UNKNOWN_ENTITY', `provider ${ev.grain.providerId} is not in this world`);
  }
  // One live application per 5-tuple. A second one at the same grain is not two chances, it is
  // two files the payer will reconcile against each other.
  for (const a of Object.values(state.observed.applications)) {
    if (isTerminal(a)) continue;
    if (a.supersededByApplicationId !== null) continue;
    if (a.grain.providerId !== ev.grain.providerId) continue;
    if (a.grain.payerId !== ev.grain.payerId) continue;
    if (a.grain.productId !== ev.grain.productId) continue;
    if (a.grain.tin !== ev.grain.tin) continue;
    if (a.grain.locationId !== ev.grain.locationId) continue;
    return reject(
      'ILLEGAL_TRANSITION',
      `${a.id} is already live at this provider, payer, product, tax id and location`,
    );
  }
  return accept(putApplication(
    state,
    blankApplication(ev.applicationId, ev.grain, ev.route, state.meta.today),
  ));
};

const handleAttachDocumentToApplication: Handler<'AttachDocumentToApplication'> = (state, ev) => {
  const app = findApplication(state, ev.applicationId);
  if (app === null) return reject('UNKNOWN_ENTITY', `no application ${ev.applicationId}`);
  if (isTerminal(app)) {
    return reject('ILLEGAL_TRANSITION', `${app.id} is closed; nothing can be attached to it`);
  }
  const doc = findDocument(state, ev.documentId);
  if (doc === null) return reject('UNKNOWN_ENTITY', `no document ${ev.documentId}`);
  if (doc.removedOn !== null) {
    return reject('ILLEGAL_TRANSITION', `document ${doc.id} was removed`);
  }
  if (app.attachedDocumentIds.includes(ev.documentId)) return accept(state);
  const next: ObservedApplication = {
    ...app,
    attachedDocumentIds: [...app.attachedDocumentIds, ev.documentId].slice().sort(),
  };
  return accept(putApplication(state, next));
};

const handleDetachDocumentFromApplication: Handler<'DetachDocumentFromApplication'> =
  (state, ev) => {
    const app = findApplication(state, ev.applicationId);
    if (app === null) return reject('UNKNOWN_ENTITY', `no application ${ev.applicationId}`);
    if (!app.attachedDocumentIds.includes(ev.documentId)) {
      return reject('UNKNOWN_ENTITY', `${ev.documentId} is not attached to ${app.id}`);
    }
    const next: ObservedApplication = {
      ...app,
      attachedDocumentIds: app.attachedDocumentIds.filter((d) => d !== ev.documentId),
    };
    return accept(putApplication(state, next));
  };

const handleSubmitApplication: Handler<'SubmitApplication'> = (state, ev) => {
  const app = findApplication(state, ev.applicationId);
  if (app === null) return reject('UNKNOWN_ENTITY', `no application ${ev.applicationId}`);
  if (isTerminal(app)) return reject('ILLEGAL_TRANSITION', `${app.id} is closed`);
  if (app.submittedOn !== null) {
    return reject('ILLEGAL_TRANSITION', `${app.id} was already submitted`);
  }
  const next: ObservedApplication = {
    ...app,
    submittedOn: state.meta.today,
    stage: 'submitted',
  };
  return accept(putApplication(state, next));
};

/** COSTLY. NO REFUND if the channel comes back with nothing. */
const handleFollowUpOnApplication: Handler<'FollowUpOnApplication'> = (state, ev) => {
  const app = findApplication(state, ev.applicationId);
  if (app === null) return reject('UNKNOWN_ENTITY', `no application ${ev.applicationId}`);
  if (app.submittedOn === null) {
    return reject('ILLEGAL_TRANSITION', `${app.id} has not been submitted; there is nothing to chase`);
  }
  if (isTerminal(app)) return reject('ILLEGAL_TRANSITION', `${app.id} is closed`);
  const charged = chargeActions(state, ev.channel);
  if (!charged.ok) return charged;
  const app2 = findApplication(charged.state, ev.applicationId);
  if (app2 === null) return reject('UNKNOWN_ENTITY', `no application ${ev.applicationId}`);
  const next: ObservedApplication = {
    ...app2,
    followUps: [...app2.followUps, { onDay: charged.state.meta.today, channel: ev.channel }],
  };
  return accept(putApplication(charged.state, next));
};

const handleRespondToPayerRequest: Handler<'RespondToPayerRequest'> = (state, ev) => {
  const app = findApplication(state, ev.applicationId);
  if (app === null) return reject('UNKNOWN_ENTITY', `no application ${ev.applicationId}`);
  if (isTerminal(app)) return reject('ILLEGAL_TRANSITION', `${app.id} is closed`);
  let found = false;
  for (const d of ev.attachedDocumentIds) {
    if (findDocument(state, d) === null) return reject('UNKNOWN_ENTITY', `no document ${d}`);
  }
  const requests: PayerInformationRequest[] = app.payerRequests.map((r) => {
    if (r.requestRef !== ev.requestRef || r.respondedOn !== null) return r;
    found = true;
    return {
      ...r,
      respondedOn: state.meta.today,
      responseText: ev.responseText,
      attachedDocumentIds: ev.attachedDocumentIds,
    };
  });
  if (!found) {
    return reject('UNKNOWN_ENTITY', `${app.id} has no open request ${ev.requestRef}`);
  }
  const stillOpen = requests.some((r) => r.respondedOn === null);
  const next: ObservedApplication = {
    ...app,
    payerRequests: requests,
    stage: stillOpen ? 'info_requested' : 'in_review',
    attachedDocumentIds: [
      ...new Set([...app.attachedDocumentIds, ...ev.attachedDocumentIds]),
    ].slice().sort(),
  };
  return accept(putApplication(state, next));
};

const handleWithdrawApplication: Handler<'WithdrawApplication'> = (state, ev) => {
  const app = findApplication(state, ev.applicationId);
  if (app === null) return reject('UNKNOWN_ENTITY', `no application ${ev.applicationId}`);
  if (isTerminal(app)) return reject('ILLEGAL_TRANSITION', `${app.id} is already closed`);
  if (ev.reason.length === 0) return reject('BAD_PAYLOAD', 'a withdrawal needs a reason');
  const next: ObservedApplication = {
    ...app,
    stage: 'withdrawn',
    withdrawnOn: state.meta.today,
    withdrawalReason: ev.reason,
  };
  return accept(putApplication(state, next));
};

const handleReapplyApplication: Handler<'ReapplyApplication'> = (state, ev) => {
  const app = findApplication(state, ev.applicationId);
  if (app === null) return reject('UNKNOWN_ENTITY', `no application ${ev.applicationId}`);
  if (!isTerminal(app)) {
    return reject('ILLEGAL_TRANSITION', `${app.id} is still live; withdraw it before reapplying`);
  }
  if (app.supersededByApplicationId !== null) {
    return reject('ILLEGAL_TRANSITION', `${app.id} was already superseded`);
  }
  if (findApplication(state, ev.newApplicationId) !== null) {
    return reject('DUPLICATE_ID', `application ${ev.newApplicationId} already exists`);
  }
  const fresh = blankApplication(ev.newApplicationId, app.grain, app.route, state.meta.today);
  const superseded: ObservedApplication = {
    ...app,
    supersededByApplicationId: ev.newApplicationId,
  };
  return accept(putApplication(putApplication(state, superseded), fresh));
};

/**
 * Countersigning is CONTRACTING, not credentialing, and it does not make anything effective:
 * the effective date is the later of execution and committee approval, and the roster load
 * comes after that.
 */
const handleCountersignContract: Handler<'CountersignContract'> = (state, ev) => {
  const app = findApplication(state, ev.applicationId);
  if (app === null) return reject('UNKNOWN_ENTITY', `no application ${ev.applicationId}`);
  if (isTerminal(app)) return reject('ILLEGAL_TRANSITION', `${app.id} is closed`);
  if (app.contractSentOn === null) {
    return reject('ILLEGAL_TRANSITION', `${app.id} has no contract to sign yet`);
  }
  if (app.countersignedOn !== null) {
    return reject('ILLEGAL_TRANSITION', `${app.id} is already executed`);
  }
  const doc = findDocument(state, ev.documentId);
  if (doc === null) return reject('UNKNOWN_ENTITY', `no document ${ev.documentId}`);
  const next: ObservedApplication = {
    ...app,
    stage: 'countersigned',
    countersignedOn: state.meta.today,
    attachedDocumentIds: app.attachedDocumentIds.includes(ev.documentId)
      ? app.attachedDocumentIds
      : [...app.attachedDocumentIds, ev.documentId].slice().sort(),
  };
  return accept(putApplication(state, next));
};

const handleScheduleRecredential: Handler<'ScheduleRecredential'> = (state, ev) => {
  const app = findApplication(state, ev.applicationId);
  if (app === null) return reject('UNKNOWN_ENTITY', `no application ${ev.applicationId}`);
  if (app.approvedOn === null) {
    return reject('ILLEGAL_TRANSITION', `${app.id} has not been approved, so nothing recredentials`);
  }
  const due = tryFromIso(ev.dueIso);
  if (due === null) return reject('BAD_PAYLOAD', `${ev.dueIso} is not a calendar date`);
  if (due <= state.meta.today) {
    return reject('PAST_DEADLINE', 'a recredentialing date in the past is not a plan');
  }
  return accept(putApplication(state, { ...app, recredentialDueIso: ev.dueIso }));
};

/**
 * The packet is GENERATED ON SUSPICION and the document says so. Panel closure is not knowable
 * from outside, so this never records a finding — it records a request for one in writing.
 */
const handleGeneratePanelClosurePacket: Handler<'GeneratePanelClosurePacket'> = (state, ev) => {
  if (findDocument(state, ev.documentId) !== null) {
    return reject('DUPLICATE_ID', `document ${ev.documentId} already exists`);
  }
  const subject: SubjectRef = { s: 'payer', payerId: ev.payerId };
  const kind: DocumentKind = 'other';
  const doc: ObservedDocument = {
    id: ev.documentId,
    subject,
    kind,
    label: `Suspected panel closure — ${payerLabel(ev.payerId)} ${ev.productId} — appeal packet`,
    addedOn: state.meta.today,
    issuedIso: null,
    expiresIso: null,
    replacedByDocumentId: null,
    removedOn: null,
    removalReason: null,
  };
  return accept(putDocument(state, doc));
};

export const credentialingHandlers = {
  CreateApplication: handleCreateApplication,
  AttachDocumentToApplication: handleAttachDocumentToApplication,
  DetachDocumentFromApplication: handleDetachDocumentFromApplication,
  SubmitApplication: handleSubmitApplication,
  FollowUpOnApplication: handleFollowUpOnApplication,
  RespondToPayerRequest: handleRespondToPayerRequest,
  WithdrawApplication: handleWithdrawApplication,
  ReapplyApplication: handleReapplyApplication,
  CountersignContract: handleCountersignContract,
  ScheduleRecredential: handleScheduleRecredential,
  GeneratePanelClosurePacket: handleGeneratePanelClosurePacket,
} satisfies HandlerSlice<
  | 'CreateApplication'
  | 'AttachDocumentToApplication'
  | 'DetachDocumentFromApplication'
  | 'SubmitApplication'
  | 'FollowUpOnApplication'
  | 'RespondToPayerRequest'
  | 'WithdrawApplication'
  | 'ReapplyApplication'
  | 'CountersignContract'
  | 'ScheduleRecredential'
  | 'GeneratePanelClosurePacket'
>;
