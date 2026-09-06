import { cn, TONE_FILL, type EngineValueProps, type Tone } from "./tokens";

/**
 * A confidence reading, 0-100.
 *
 * It takes an integer PERCENT rather than a 0-1 probability on purpose: the
 * conversion is arithmetic, arithmetic belongs in engine/, and a component that
 * multiplies by 100 is a second place rounding can disagree.
 */
export interface ConfidenceBarProps extends EngineValueProps {
  /** Integer 0-100, computed upstream. */
  readonly percent: number;
  /** Formatted reading, e.g. "0.72". Shown to the right of the bar. */
  readonly reading?: string | undefined;
  readonly label?: string | undefined;
  readonly tone?: Tone | undefined;
  readonly size?: "sm" | "md" | undefined;
  readonly className?: string | undefined;
}

export function ConfidenceBar({
  percent,
  reading,
  label,
  tone = "accent",
  size = "md",
  className,
  ...rest
}: ConfidenceBarProps) {
  const clamped = percent < 0 ? 0 : percent > 100 ? 100 : percent;
  return (
    <div className={cn("min-w-0", className)}>
      {label || reading ? (
        <div className="mb-1 flex items-baseline justify-between gap-3">
          {label ? <span className="text-2xs font-medium uppercase text-fg-faint">{label}</span> : null}
          {reading ? (
            <span
              data-engine-value={rest["data-engine-value"] ?? reading}
              className="text-xs font-medium text-fg [font-variant-numeric:tabular-nums]"
            >
              {reading}
            </span>
          ) : null}
        </div>
      ) : null}
      <div
        role="meter"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ?? "Confidence"}
        className={cn(
          "w-full overflow-hidden rounded-full bg-surface-2 ring-1 ring-border ring-inset",
          size === "sm" ? "h-1" : "h-1.5"
        )}
      >
        <div
          className={cn("h-full rounded-full transition-[width] duration-300", TONE_FILL[tone])}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
