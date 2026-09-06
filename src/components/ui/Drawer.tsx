"use client";

import { useEffect, type ReactNode } from "react";
import { cn } from "./tokens";

export interface DrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly description?: string | undefined;
  readonly footer?: ReactNode | undefined;
  readonly width?: "sm" | "md" | "lg" | undefined;
  readonly children: ReactNode;
}

const WIDTH = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-md",
  lg: "sm:max-w-xl",
} as const;

/**
 * Right-hand detail surface: evidence for one claim, the assumptions drawer on
 * the Independence Analyzer, one investigation's competing explanations.
 * Full width below the `sm` breakpoint so it stays usable at 375px.
 */
export function Drawer({
  open,
  onClose,
  title,
  description,
  footer,
  width = "md",
  children,
}: DrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-canvas/70 backdrop-blur-[2px]"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "relative flex h-full w-full flex-col bg-surface shadow-overlay ring-1 ring-border",
          WIDTH[width]
        )}
      >
        <header className="flex items-start justify-between gap-4 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-fg">{title}</h2>
            {description ? (
              <p className="mt-0.5 text-xs leading-relaxed text-fg-muted">{description}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-1 shrink-0 rounded-md px-2 py-1 text-xs font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            Close
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin px-4 py-4">{children}</div>
        {footer ? (
          <footer className="border-t border-border bg-surface-2/50 px-4 py-3">{footer}</footer>
        ) : null}
      </aside>
    </div>
  );
}
