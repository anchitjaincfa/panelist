/**
 * Handler slice — A3 — claims / ledger / fee schedule.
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

export const revenueHandlers = {
  CreateClaim: () => NOT_IMPLEMENTED,
  SubmitClaim: () => NOT_IMPLEMENTED,
  ResubmitClaim: () => NOT_IMPLEMENTED,
  AppealClaim: () => NOT_IMPLEMENTED,
  VoidClaim: () => NOT_IMPLEMENTED,
  WriteOffClaim: () => NOT_IMPLEMENTED,
  ReverseWriteOff: () => NOT_IMPLEMENTED,
  RecordPatientPayment: () => NOT_IMPLEMENTED,
  HoldClaim: () => NOT_IMPLEMENTED,
  ReleaseClaimHold: () => NOT_IMPLEMENTED,
  SetFeeScheduleOverride: () => NOT_IMPLEMENTED,
} satisfies HandlerSlice<
  | 'CreateClaim'
  | 'SubmitClaim'
  | 'ResubmitClaim'
  | 'AppealClaim'
  | 'VoidClaim'
  | 'WriteOffClaim'
  | 'ReverseWriteOff'
  | 'RecordPatientPayment'
  | 'HoldClaim'
  | 'ReleaseClaimHold'
  | 'SetFeeScheduleOverride'
>;
