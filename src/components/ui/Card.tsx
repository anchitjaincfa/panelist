import type { ReactNode } from "react";
import { cn } from "./tokens";

export interface CardProps {
  readonly children: ReactNode;
  readonly className?: string | undefined;
  /** `flush` removes the interior padding - use it when a DataTable is the body. */
  readonly padding?: "none" | "tight" | "normal" | undefined;
  readonly as?: "div" | "section" | "article" | undefined;
  readonly id?: string | undefined;
}

const PAD = {
  none: "",
  tight: "p-3",
  normal: "p-4 sm:p-5",
} as const;

export function Card({ children, className, padding = "normal", as = "section", id }: CardProps) {
  const Tag = as;
  return (
    <Tag
      id={id}
      className={cn(
        "rounded-lg bg-surface ring-1 ring-border shadow-card",
        PAD[padding],
        className
      )}
    >
      {children}
    </Tag>
  );
}

/** Header strip for a flush card - aligns with the table below it. */
export function CardHeader({ children, className }: { children: ReactNode; className?: string | undefined }) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3", className)}>
      {children}
    </div>
  );
}

export function CardBody({ children, className }: { children: ReactNode; className?: string | undefined }) {
  return <div className={cn("p-4 sm:p-5", className)}>{children}</div>;
}

export function CardFooter({ children, className }: { children: ReactNode; className?: string | undefined }) {
  return (
    <div className={cn("border-t border-border bg-surface-2/50 px-4 py-2.5 text-xs text-fg-muted", className)}>
      {children}
    </div>
  );
}
