import type { ReactNode } from "react";
import { cn } from "./tokens";

export interface SectionHeaderProps {
  readonly title: string;
  readonly description?: string | undefined;
  readonly eyebrow?: string | undefined;
  /** Right-aligned controls: filters, a link, a small action. */
  readonly actions?: ReactNode | undefined;
  readonly level?: 1 | 2 | 3 | undefined;
  readonly className?: string | undefined;
}

const SIZE = {
  1: "text-lg sm:text-xl font-semibold tracking-[-0.011em]",
  2: "text-[0.9375rem] font-semibold tracking-[-0.006em]",
  3: "text-sm font-semibold",
} as const;

export function SectionHeader({
  title,
  description,
  eyebrow,
  actions,
  level = 2,
  className,
}: SectionHeaderProps) {
  const Heading = level === 1 ? "h1" : level === 2 ? "h2" : "h3";
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-x-6 gap-y-2", className)}>
      <div className="min-w-0">
        {eyebrow ? (
          <div className="mb-1 text-2xs font-medium uppercase text-fg-faint">{eyebrow}</div>
        ) : null}
        <Heading className={cn(SIZE[level], "text-fg")}>{title}</Heading>
        {description ? (
          <p className="mt-1 max-w-prose text-[0.8125rem] leading-relaxed text-fg-muted">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}
