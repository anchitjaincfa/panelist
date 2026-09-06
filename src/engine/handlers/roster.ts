/**
 * Handler slice — A6 — group / roster + the propose-only gate.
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

export const rosterHandlers = {
  CreateGroup: () => NOT_IMPLEMENTED,
  SetGroupTin: () => NOT_IMPLEMENTED,
  AddProviderToRoster: () => NOT_IMPLEMENTED,
  RemoveProviderFromRoster: () => NOT_IMPLEMENTED,
  BulkAddProvidersToRoster: () => NOT_IMPLEMENTED,
  SubmitRosterToPayer: () => NOT_IMPLEMENTED,
  AddLocationToGroup: () => NOT_IMPLEMENTED,
  RemoveLocationFromGroup: () => NOT_IMPLEMENTED,
  ProposeAction: () => NOT_IMPLEMENTED,
  DecideProposal: () => NOT_IMPLEMENTED,
  SubmitApprovedProposal: () => NOT_IMPLEMENTED,
  WithdrawProposal: () => NOT_IMPLEMENTED,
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
