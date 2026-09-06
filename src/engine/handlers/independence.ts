/**
 * Handler slice — A4 — Independence Analyzer inputs.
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

export const independenceHandlers = {
  SetIndependenceInput: () => NOT_IMPLEMENTED,
  ResetIndependenceInput: () => NOT_IMPLEMENTED,
  SetIndependenceHorizon: () => NOT_IMPLEMENTED,
  SetScenarioRankingWeight: () => NOT_IMPLEMENTED,
  MarkContractHeldByPlatform: () => NOT_IMPLEMENTED,
} satisfies HandlerSlice<
  | 'SetIndependenceInput'
  | 'ResetIndependenceInput'
  | 'SetIndependenceHorizon'
  | 'SetScenarioRankingWeight'
  | 'MarkContractHeldByPlatform'
>;
