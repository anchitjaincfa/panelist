"use client";

import type { ReactNode } from "react";
import { cn } from "./tokens";

export interface TabItem {
  readonly id: string;
  readonly label: string;
  /** Small trailing count, e.g. "12". Formatted upstream. */
  readonly count?: string | undefined;
  readonly disabled?: boolean | undefined;
}

export interface TabsProps {
  readonly items: readonly TabItem[];
  readonly activeId: string;
  readonly onChange: (id: string) => void;
  readonly variant?: "underline" | "segmented" | undefined;
  readonly ariaLabel?: string | undefined;
  readonly className?: string | undefined;
  readonly children?: ReactNode | undefined;
}

/**
 * Controlled. The caller owns which tab is active, because on several screens
 * that selection is part of the shareable world state, not local UI state.
 * (SPEC 6: losses are the default tab - order your items accordingly.)
 */
export function Tabs({
  items,
  activeId,
  onChange,
  variant = "underline",
  ariaLabel,
  className,
  children,
}: TabsProps) {
  return (
    <div className={className}>
      <div
        role="tablist"
        aria-label={ariaLabel ?? "Sections"}
        className={cn(
          "flex items-center overflow-x-auto scrollbar-thin",
          variant === "underline"
            ? "gap-1 border-b border-border"
            : "gap-0.5 rounded-md bg-surface-2 p-0.5 ring-1 ring-border ring-inset"
        )}
      >
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={item.disabled}
              onClick={() => onChange(item.id)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                variant === "underline"
                  ? cn(
                      "-mb-px border-b-2 px-3 py-2",
                      active
                        ? "border-b-accent text-fg"
                        : "border-b-transparent text-fg-muted hover:text-fg"
                    )
                  : cn(
                      "rounded-sm px-2.5 py-1",
                      active ? "bg-surface text-fg shadow-card" : "text-fg-muted hover:text-fg"
                    )
              )}
            >
              {item.label}
              {item.count ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-px text-2xs [font-variant-numeric:tabular-nums]",
                    active ? "bg-accent-soft text-accent" : "bg-surface-3 text-fg-faint"
                  )}
                >
                  {item.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {children ? <div className="pt-4">{children}</div> : null}
    </div>
  );
}
