import type { ReactNode } from "react";
import { cn, TONE_RULE, type Tone } from "./tokens";

/**
 * Inline note. Used heavily for the honesty language: "insufficient evidence",
 * "this is a modelling assumption you can edit", "synthetic data only".
 */
export interface CalloutProps {
  readonly children: ReactNode;
  readonly title?: string | undefined;
  readonly tone?: Tone | undefined;
  readonly compact?: boolean | undefined;
  readonly className?: string | undefined;
}

const TONE_BG: Record<Tone, string> = {
  neutral: "bg-neutral-soft/60",
  accent: "bg-accent-soft/60",
  ok: "bg-ok-soft/60",
  warn: "bg-warn-soft/60",
  late: "bg-late-soft/60",
  info: "bg-info-soft/60",
};

export function Callout({ children, title, tone = "info", compact = false, className }: CalloutProps) {
  return (
    <div
      className={cn(
        "rounded-md border-l-2 text-[0.8125rem] leading-relaxed text-fg-muted",
        compact ? "px-3 py-2" : "px-4 py-3",
        TONE_RULE[tone],
        TONE_BG[tone],
        className
      )}
    >
      {title ? <div className="mb-0.5 text-xs font-semibold text-fg">{title}</div> : null}
      {children}
    </div>
  );
}
