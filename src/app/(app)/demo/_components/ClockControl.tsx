"use client";

/**
 * The clock. A7.
 *
 * Advancing time is the central interaction: credentialing takes 90 to 150 days, so a static
 * view cannot show this product working at all. The control offers +1, +7 and +30 day jumps and
 * reads out the simulated date and how far the world has moved.
 *
 * The date comes from `view/public.ts`'s calendar lookup, which is a compiled projection of
 * `engine/dates.ts` asserted equal to it in `src/test/public/calendar.test.ts`. No date
 * arithmetic happens here, and there is no wall clock anywhere near this file.
 *
 * BOUNDS. At most 730 advanced days and 500 actions per world. When a jump would cross either,
 * the control says so rather than silently doing nothing.
 */

import { CLOCK_JUMP_DAYS, clockView, MAX_ACTIONS, MAX_SIMULATED_DAYS } from "@/view/public";

export interface ClockControlProps {
  readonly dayIndex: number;
  readonly baselineDayIndex: number;
  readonly actionCount: number;
  readonly onJump: (days: number) => void;
  readonly onReset: () => void;
}

export function ClockControl({
  dayIndex,
  baselineDayIndex,
  actionCount,
  onJump,
  onReset,
}: ClockControlProps) {
  const view = clockView(dayIndex);
  const outOfActions = actionCount >= MAX_ACTIONS;
  const frozen = view.atBound || outOfActions;

  return (
    <div className="rounded-lg border border-border bg-surface p-3 shadow-card sm:p-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="text-2xs font-medium uppercase text-fg-faint">Simulated date</div>
          <div
            className="mt-0.5 text-lg font-semibold tracking-[-0.014em] text-fg tnum"
            data-engine-value={view.iso}
          >
            {view.display}
          </div>
          <div className="mt-0.5 text-2xs text-fg-muted" data-engine-value={dayIndex}>
            Day {String(dayIndex)} of {String(MAX_SIMULATED_DAYS)} · scenario opens on day{" "}
            {String(baselineDayIndex)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CLOCK_JUMP_DAYS.map((days) => (
            <button
              key={days}
              type="button"
              disabled={frozen}
              onClick={() => {
                onJump(days);
              }}
              className={
                frozen
                  ? "rounded-md border border-border px-2.5 py-1.5 text-2xs font-medium text-fg-faint"
                  : "rounded-md border border-border-strong px-2.5 py-1.5 text-2xs font-medium text-fg transition-colors hover:bg-surface-2"
              }
            >
              {`+${String(days)} ${days === 1 ? "day" : "days"}`}
            </button>
          ))}
          <button
            type="button"
            disabled={dayIndex === baselineDayIndex}
            onClick={onReset}
            className={
              dayIndex === baselineDayIndex
                ? "rounded-md px-2.5 py-1.5 text-2xs font-medium text-fg-faint"
                : "rounded-md px-2.5 py-1.5 text-2xs font-medium text-fg-muted underline underline-offset-2 transition-colors hover:text-fg"
            }
          >
            Back to the start
          </button>
        </div>
      </div>

      <div className="mt-3 border-t border-border pt-2.5 text-2xs leading-relaxed text-fg-faint">
        {frozen ? (
          <span className="text-warn">
            {view.atBound
              ? view.boundNotice
              : `This world is at the ${String(MAX_ACTIONS)}-action limit. A shared link replays at most that many, so the clock stops here rather than producing a world that cannot be shared.`}
          </span>
        ) : (
          <span>
            {view.boundNotice} Nothing here is your calendar: the date above is the simulated one,
            and every payer response is produced from the world seed rather than from a clock.
          </span>
        )}
      </div>
    </div>
  );
}
