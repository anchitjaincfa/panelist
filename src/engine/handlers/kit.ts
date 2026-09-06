/**
 * Shared handler toolkit.
 *
 * These live here, NOT in `engine/step.ts`, because `step.ts` imports every handler slice.
 * A handler importing a *value* back from `step.ts` is a genuine runtime cycle, which the
 * boundaries check rejects. Everything a handler needs is therefore defined here, and
 * `step.ts` re-exports it so existing import sites keep working.
 */
import type { EpochDay } from '../../core/brand';
import type { EventKind, EventOf, PanelistEvent } from '../../core/events';
import type { EventId } from '../../core/ids';
import type { RejectCode, StepResult, WorldState } from '../../core/world';
import { ACTIONS_PER_DAY, channelActionCost } from '../../data/rulebook/actions';

export type StepCtx = {
  readonly seed: number;
  readonly today: EpochDay;
  readonly eventId: EventId;
};

export type Handler<K extends EventKind> = (
  state: WorldState,
  ev: EventOf<K>,
  ctx: StepCtx,
) => StepResult;

/** A domain module's slice of the dispatch table. */
export type HandlerSlice<K extends EventKind> = { readonly [P in K]: Handler<P> };

export type GenericHandler = (state: WorldState, ev: PanelistEvent, ctx: StepCtx) => StepResult;

export function accept(state: WorldState): StepResult {
  return { ok: true, state };
}

export function reject(code: RejectCode, detail: string): StepResult {
  return { ok: false, code, detail };
}

/** The stub every unimplemented handler returns. */
export const NOT_IMPLEMENTED: StepResult = {
  ok: false,
  code: 'ILLEGAL_TRANSITION',
  detail: 'not implemented',
};

/**
 * Charge the action budget for a costly event. Shared so nine agents do not write nine
 * budget rules. NO REFUND on an unanswered request (CONTRACT §5.12).
 */
export function chargeActions(state: WorldState, channel: string): StepResult {
  const cost = channelActionCost(channel);
  if (cost === 0) return accept(state);
  const used = state.budget.actionsUsedToday + cost;
  if (used > state.budget.actionsPerDay) {
    return reject('OUT_OF_BUDGET', `${channel} costs ${String(cost)} action(s); today's budget is spent`);
  }
  return accept({
    ...state,
    budget: {
      ...state.budget,
      actionsUsedToday: used,
      actionsUsedTotal: state.budget.actionsUsedTotal + cost,
    },
  });
}

export { ACTIONS_PER_DAY };
