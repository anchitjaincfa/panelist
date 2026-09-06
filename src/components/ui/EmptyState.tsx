import type { ReactNode } from "react";
import { cn } from "./tokens";

/**
 * "No data in Panelist" is not "no data at the practice" (SPEC 3, cold start).
 * So an empty state always says what is absent and offers the next move.
 */
export interface EmptyStateProps {
  readonly title: string;
  readonly description?: string | undefined;
  readonly action?: ReactNode | undefined;
  readonly compact?: boolean | undefined;
  readonly className?: string | undefined;
}

export function EmptyState({ title, description, action, compact = false, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface-2/40 text-center",
        compact ? "px-4 py-6" : "px-6 py-12",
        className
      )}
    >
      <h3 className="text-sm font-semibold text-fg">{title}</h3>
      {description ? (
        <p className="mt-1.5 max-w-md text-[0.8125rem] leading-relaxed text-fg-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
