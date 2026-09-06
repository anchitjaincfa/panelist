import { cn, TONE_CHIP, type EngineValueProps, type Tone } from "./tokens";

/**
 * A date, and how it feels relative to the world's clock.
 *
 * TODO(f2): the shape below is structurally the `Day` returned by
 * view/primitives.ts (`{ iso, display, fromToday, tone }`). It is restated
 * locally so that components/ does not import view/ - `fromToday` is exactly
 * the value an agent would otherwise recompute against the wall clock, and the
 * wall clock is banned.
 */
export interface DayLike {
  readonly iso: string;
  /** Formatted upstream, e.g. "Sep 14". */
  readonly display: string;
  /** Formatted upstream, e.g. "in 8 days" / "42 days ago". */
  readonly fromToday?: string | undefined;
  readonly tone: Tone;
}

export interface DayChipProps extends EngineValueProps {
  readonly day: DayLike;
  readonly showRelative?: boolean | undefined;
  readonly size?: "sm" | "md" | undefined;
  readonly className?: string | undefined;
}

export function DayChip({
  day,
  showRelative = true,
  size = "md",
  className,
  ...rest
}: DayChipProps) {
  return (
    <span
      title={day.iso}
      data-engine-value={rest["data-engine-value"] ?? day.iso}
      className={cn(
        "inline-flex items-baseline gap-1.5 whitespace-nowrap rounded-md ring-1 ring-inset",
        size === "sm" ? "px-1.5 py-px text-2xs" : "px-2 py-0.5 text-xs",
        TONE_CHIP[day.tone],
        className
      )}
    >
      <span className="font-medium [font-variant-numeric:tabular-nums]">{day.display}</span>
      {showRelative && day.fromToday ? (
        <span className="opacity-70">{day.fromToday}</span>
      ) : null}
    </span>
  );
}
