/**
 * Handler slice — A8 — eval scoreboard (owns no operator events today).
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

export const evalxHandlers = {

} satisfies HandlerSlice<never>;
