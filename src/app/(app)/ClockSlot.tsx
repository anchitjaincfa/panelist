"use client";

/**
 * THE CLOCK, in the application top bar.
 *
 * Advancing time is the central interaction in Panelist: credentialing takes 90 to 150 days,
 * so a world that cannot move cannot show the product working at all. This dispatches a real
 * `AdvanceClock` event through `useWorld()`, which appends it to the spec, re-folds the world
 * and re-renders every screen — the numbers move, not just the date.
 *
 * INTEGRATION. `AppFrame` shipped with an empty `clockSlot` and the only clock in the build
 * was `demo/_components/ClockControl`, which moved a `useState` day index and nothing else: the
 * date label changed and every figure on the page stayed exactly where it was.
 *
 * NO ARITHMETIC HERE. The date, the day count and the bound notice all come from
 * `view/simworld.ts` and `view/public.ts`.
 */

import { clockView } from "@/view/simworld";
import { CLOCK_JUMP_DAYS, MAX_ACTIONS, MAX_SIMULATED_DAYS } from "@/view/public";
import { useWorld } from "./WorldProvider";

export function ClockSlot() {
  const { state, dispatch, spec, lastRefusal } = useWorld();
  const view = clockView(state);
  const outOfActions = spec.events.length >= MAX_ACTIONS;
  const frozen = !view.canAdvance || outOfActions;

  return (
    <div className="flex items-center gap-2">
      <div className="hidden min-w-0 text-right sm:block">
        <div
          className="truncate text-[0.8125rem] font-medium leading-tight text-fg tnum"
          data-engine-value={view.today.iso}
          title={`Simulated date. ${view.daysAdvancedLabel} of ${view.maxAdvanceLabel}.`}
        >
          {view.today.display}
        </div>
        <div className="text-2xs leading-tight text-fg-faint" data-engine-value={state.meta.daysAdvanced}>
          {view.daysAdvancedLabel}
        </div>
      </div>

      <div className="flex items-center gap-1">
        {CLOCK_JUMP_DAYS.map((days) => (
          <button
            key={days}
            type="button"
            disabled={frozen}
            title={
              frozen
                ? `This world is at the ${String(MAX_SIMULATED_DAYS)}-day or ${String(MAX_ACTIONS)}-action limit.`
                : `Advance the simulated clock by ${String(days)} days`
            }
            onClick={() => {
              // The id follows CONTRACT 0: minted from the CURRENT counters, never from an
              // event index. The provider mints the envelope id to the same value.
              dispatch((counters) => ({
                id: `ev_${String(counters.event + 1)}`,
                k: "AdvanceClock",
                days,
              }));
            }}
            className={
              frozen
                ? "rounded-md border border-border px-2 py-1 text-2xs font-medium text-fg-faint"
                : "rounded-md border border-border-strong px-2 py-1 text-2xs font-medium text-fg transition-colors hover:bg-surface-2"
            }
          >
            {`+${String(days)}d`}
          </button>
        ))}
      </div>

      {lastRefusal === null ? null : (
        <span className="hidden max-w-[16rem] truncate text-2xs text-warn lg:inline" role="status">
          {lastRefusal}
        </span>
      )}
    </div>
  );
}
