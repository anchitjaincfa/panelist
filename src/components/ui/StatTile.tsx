import type { ReactNode } from "react";
import { cn, TONE_FG, type EngineValueProps, type Tone } from "./tokens";

export interface StatTileProps extends EngineValueProps {
  readonly label: string;
  /** Already formatted. Components never compute and never format. */
  readonly value: ReactNode;
  readonly unit?: string | undefined;
  /** A short qualifier under the value, e.g. "across 3 payers". */
  readonly detail?: string | undefined;
  /** Direction-neutral change string, e.g. "+2 since day 90". */
  readonly delta?: string | undefined;
  readonly deltaTone?: Tone | undefined;
  readonly tone?: Tone | undefined;
  readonly hint?: string | undefined;
  readonly className?: string | undefined;
}

export function StatTile({
  label,
  value,
  unit,
  detail,
  delta,
  deltaTone = "neutral",
  tone,
  hint,
  className,
  ...rest
}: StatTileProps) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col justify-between rounded-lg bg-surface p-4 ring-1 ring-border shadow-card",
        className
      )}
      title={hint}
    >
      <div className="text-2xs font-medium uppercase text-fg-faint">{label}</div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span
          data-engine-value={rest["data-engine-value"]}
          className={cn(
            "truncate text-2xl font-semibold tracking-[-0.02em] [font-variant-numeric:tabular-nums]",
            tone ? TONE_FG[tone] : "text-fg"
          )}
        >
          {value}
        </span>
        {unit ? <span className="text-xs font-medium text-fg-faint">{unit}</span> : null}
      </div>
      {detail || delta ? (
        <div className="mt-1.5 flex items-center gap-2 text-xs">
          {delta ? <span className={cn("font-medium", TONE_FG[deltaTone])}>{delta}</span> : null}
          {detail ? <span className="truncate text-fg-muted">{detail}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

export function StatTileGrid({ children, className }: { children: ReactNode; className?: string | undefined }) {
  return (
    <div className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4", className)}>
      {children}
    </div>
  );
}
