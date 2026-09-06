/**
 * Handler slice — A2 — evidence + triage + investigations.
 *
 * FOUNDATION STUB. The OWNER of this domain replaces each body. The keys, the module name and
 * the exported symbol are FROZEN: `engine/step.ts` builds its dispatch table from them, and a
 * missing key is a compile error there.
 *
 * Every handler has signature `(state, ev, ctx) => StepResult` and MUST NOT THROW. Return
 * `reject(code, detail)` for anything illegal; the reducer records it in `state.rejected`.
 * Use `chargeActions(state, channel)` for COSTLY events — do not invent a second budget rule.
 */
import type { HandlerSlice } from '../step';
import { NOT_IMPLEMENTED } from '../step';

export const enrollmentHandlers = {
  RequestEvidence: () => NOT_IMPLEMENTED,
  CancelEvidenceRequest: () => NOT_IMPLEMENTED,
  MarkEvidenceRead: () => NOT_IMPLEMENTED,
  MarkEvidenceSuperseded: () => NOT_IMPLEMENTED,
  ResolveContradiction: () => NOT_IMPLEMENTED,
  ReopenContradiction: () => NOT_IMPLEMENTED,
  AssertFact: () => NOT_IMPLEMENTED,
  RetractAssertion: () => NOT_IMPLEMENTED,
  OpenInvestigation: () => NOT_IMPLEMENTED,
  AttachClaimsToInvestigation: () => NOT_IMPLEMENTED,
  DetachClaimsFromInvestigation: () => NOT_IMPLEMENTED,
  SplitInvestigation: () => NOT_IMPLEMENTED,
  MergeInvestigations: () => NOT_IMPLEMENTED,
  DismissHypothesis: () => NOT_IMPLEMENTED,
  UndismissHypothesis: () => NOT_IMPLEMENTED,
  PinHypothesis: () => NOT_IMPLEMENTED,
  ConfirmSharedDefect: () => NOT_IMPLEMENTED,
  RevokeSharedDefect: () => NOT_IMPLEMENTED,
  CloseInvestigation: () => NOT_IMPLEMENTED,
  ReopenInvestigation: () => NOT_IMPLEMENTED,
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
