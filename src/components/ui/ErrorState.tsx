import type { ReactNode } from "react";
import { cn } from "./tokens";

/**
 * Recoverable by construction. A corrupt hash, an oversized payload or a rules
 * version mismatch must land here - never on a blank page (acceptance 14).
 */
export interface ErrorStateProps {
  readonly title: string;
  readonly detail?: string | undefined;
  /** Short technical line, monospaced. Keep it copyable. */
  readonly diagnostic?: string | undefined;
  readonly action?: ReactNode | undefined;
  readonly tone?: "late" | "warn" | undefined;
  readonly className?: string | undefined;
}

export function ErrorState({
  title,
  detail,
  diagnostic,
  action,
  tone = "late",
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "rounded-lg border-l-2 bg-surface p-4 ring-1 ring-border shadow-card sm:p-5",
        tone === "late" ? "border-l-late" : "border-l-warn",
        className
      )}
    >
      <h3 className={cn("text-sm font-semibold", tone === "late" ? "text-late" : "text-warn")}>
        {title}
      </h3>
      {detail ? (
        <p className="mt-1.5 max-w-prose text-[0.8125rem] leading-relaxed text-fg-muted">{detail}</p>
      ) : null}
      {diagnostic ? (
        <pre className="mt-3 overflow-x-auto rounded-md bg-surface-2 px-3 py-2 font-mono text-2xs text-fg-muted scrollbar-thin">
          {diagnostic}
        </pre>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
