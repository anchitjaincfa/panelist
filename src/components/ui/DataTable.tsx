"use client";

import type { ReactNode } from "react";
import { cn } from "./tokens";

export type SortDirection = "asc" | "desc";

export interface Column<Row> {
  readonly id: string;
  readonly header: ReactNode;
  readonly cell: (row: Row, index: number) => ReactNode;
  readonly align?: "left" | "right" | "center" | undefined;
  /** Any CSS width, e.g. "12rem" or "1%" to shrink-wrap. */
  readonly width?: string | undefined;
  readonly sortable?: boolean | undefined;
  /** Numeric columns get tabular figures and right alignment by default. */
  readonly numeric?: boolean | undefined;
  /** Marker proving this cell's value was computed. */
  readonly engineValue?: ((row: Row) => string | number | undefined) | undefined;
  readonly headerHint?: string | undefined;
}

export interface SortState {
  readonly columnId: string;
  readonly direction: SortDirection;
}

export interface DataTableProps<Row> {
  readonly columns: readonly Column<Row>[];
  /**
   * Rows in FINAL order. DataTable never sorts: the caller owns ordering,
   * because a total order with an `id` tie-break is a determinism requirement
   * and not something a presentation component may improvise.
   */
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row) => string;
  readonly sort?: SortState | undefined;
  readonly onSortChange?: ((columnId: string) => void) | undefined;
  readonly onRowClick?: ((row: Row) => void) | undefined;
  readonly isRowActive?: ((row: Row) => boolean) | undefined;
  readonly dense?: boolean | undefined;
  readonly stickyHeader?: boolean | undefined;
  readonly caption?: string | undefined;
  readonly empty?: ReactNode | undefined;
  readonly className?: string | undefined;
}

function alignClass(col: {
  readonly align?: "left" | "right" | "center" | undefined;
  readonly numeric?: boolean | undefined;
}): string {
  const a = col.align ?? (col.numeric ? "right" : "left");
  return a === "right" ? "text-right" : a === "center" ? "text-center" : "text-left";
}

export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  sort,
  onSortChange,
  onRowClick,
  isRowActive,
  dense = false,
  stickyHeader = false,
  caption,
  empty,
  className,
}: DataTableProps<Row>) {
  const pad = dense ? "px-3 py-1.5" : "px-3 py-2.5";

  if (rows.length === 0 && empty) {
    return <div className={className}>{empty}</div>;
  }

  return (
    // The only horizontal scroll allowed in Panelist is inside this wrapper.
    // The body never scrolls sideways, down to 375px.
    <div className={cn("w-full overflow-x-auto scrollbar-thin", className)}>
      <table className="w-full min-w-max border-collapse text-left text-[0.8125rem]">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead
          className={cn(
            "border-b border-border bg-surface-2/60",
            stickyHeader && "sticky top-0 z-10 backdrop-blur-sm"
          )}
        >
          <tr>
            {columns.map((col) => {
              const active = sort?.columnId === col.id;
              const sortable = Boolean(col.sortable && onSortChange);
              return (
                <th
                  key={col.id}
                  scope="col"
                  style={col.width ? { width: col.width } : undefined}
                  title={col.headerHint}
                  aria-sort={
                    active ? (sort?.direction === "asc" ? "ascending" : "descending") : "none"
                  }
                  className={cn(
                    "text-2xs font-medium uppercase text-fg-faint whitespace-nowrap",
                    pad,
                    alignClass(col)
                  )}
                >
                  {sortable ? (
                    <button
                      type="button"
                      onClick={() => onSortChange?.(col.id)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-xs uppercase transition-colors hover:text-fg",
                        active && "text-fg"
                      )}
                    >
                      {col.header}
                      <span aria-hidden className={cn("text-[0.6rem]", active ? "opacity-100" : "opacity-30")}>
                        {active && sort?.direction === "asc" ? "▲" : "▼"}
                      </span>
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row, i) => {
            const clickable = Boolean(onRowClick);
            return (
              <tr
                key={rowKey(row)}
                onClick={clickable ? () => onRowClick?.(row) : undefined}
                className={cn(
                  "transition-colors",
                  isRowActive?.(row) ? "bg-accent-soft/60" : "hover:bg-surface-2/70",
                  clickable && "cursor-pointer"
                )}
              >
                {columns.map((col) => (
                  <td
                    key={col.id}
                    data-engine-value={col.engineValue?.(row)}
                    className={cn(
                      pad,
                      "align-middle text-fg",
                      alignClass(col),
                      col.numeric && "[font-variant-numeric:tabular-nums]"
                    )}
                  >
                    {col.cell(row, i)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
