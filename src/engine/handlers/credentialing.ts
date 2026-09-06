/**
 * Handler slice — A1 — credentialing pipeline.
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

export const credentialingHandlers = {
  CreateApplication: () => NOT_IMPLEMENTED,
  AttachDocumentToApplication: () => NOT_IMPLEMENTED,
  DetachDocumentFromApplication: () => NOT_IMPLEMENTED,
  SubmitApplication: () => NOT_IMPLEMENTED,
  FollowUpOnApplication: () => NOT_IMPLEMENTED,
  RespondToPayerRequest: () => NOT_IMPLEMENTED,
  WithdrawApplication: () => NOT_IMPLEMENTED,
  ReapplyApplication: () => NOT_IMPLEMENTED,
  CountersignContract: () => NOT_IMPLEMENTED,
  ScheduleRecredential: () => NOT_IMPLEMENTED,
  GeneratePanelClosurePacket: () => NOT_IMPLEMENTED,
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
