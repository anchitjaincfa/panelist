import type { ReactNode } from "react";
import { cn } from "./tokens";

export interface KeyValueRow {
  readonly key: string;
  readonly label: string;
  readonly value: ReactNode;
  /** Rendered under the value in small muted type. */
  readonly note?: string | undefined;
  /** Marker proving the value was computed. */
  readonly engineValue?: string | number | undefined;
}

export interface KeyValueListProps {
  readonly rows: readonly KeyValueRow[];
  /** `split` puts labels in a fixed left column; `stacked` is for narrow drawers. */
  readonly layout?: "split" | "stacked" | undefined;
  readonly dense?: boolean | undefined;
  readonly className?: string | undefined;
}

export function KeyValueList({
  rows,
  layout = "split",
  dense = false,
  className,
}: KeyValueListProps) {
  return (
    <dl className={cn("divide-y divide-border", className)}>
      {rows.map((row) => (
        <div
          key={row.key}
          className={cn(
            dense ? "py-1.5" : "py-2.5",
            layout === "split"
              ? "grid grid-cols-[minmax(8rem,11rem)_1fr] items-baseline gap-x-4"
              : "space-y-0.5"
          )}
        >
          <dt className="text-xs text-fg-muted">{row.label}</dt>
          <dd className="min-w-0 text-[0.8125rem] text-fg">
            <span data-engine-value={row.engineValue} className="[font-variant-numeric:tabular-nums]">
              {row.value}
            </span>
            {row.note ? <div className="mt-0.5 text-2xs text-fg-faint">{row.note}</div> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
