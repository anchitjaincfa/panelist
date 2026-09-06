import type { ReactNode } from "react";
import {
  cn,
  PROVENANCE_LABEL,
  PROVENANCE_TONE,
  TONE_CHIP,
  TONE_FILL,
  type EngineValueProps,
  type Provenance,
  type Tone,
} from "./tokens";

export interface BadgeProps extends EngineValueProps {
  readonly children?: ReactNode | undefined;
  readonly tone?: Tone | undefined;
  readonly size?: "sm" | "md" | undefined;
  /** Small leading dot. Useful in dense tables where the chip itself is quiet. */
  readonly dot?: boolean | undefined;
  readonly title?: string | undefined;
  readonly className?: string | undefined;
}

const SIZE = {
  sm: "px-1.5 py-px text-2xs",
  md: "px-2 py-0.5 text-xs",
} as const;

export function Badge({
  children,
  tone = "neutral",
  size = "md",
  dot = false,
  title,
  className,
  ...rest
}: BadgeProps) {
  return (
    <span
      title={title}
      data-engine-value={rest["data-engine-value"]}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium ring-1 ring-inset",
        SIZE[size],
        TONE_CHIP[tone],
        className
      )}
    >
      {dot ? <span className={cn("size-1.5 shrink-0 rounded-full", TONE_FILL[tone])} /> : null}
      {children}
    </span>
  );
}

/**
 * Provenance badge. Per SPEC 5 these belong on INPUTS - the rulebook and the
 * assumptions drawer - not on every output number.
 */
export function ProvenanceBadge({
  provenance,
  lastVerified,
  className,
}: {
  readonly provenance: Provenance;
  /** ISO day string, already formatted by view/primitives. */
  readonly lastVerified?: string | undefined;
  readonly className?: string | undefined;
}) {
  return (
    <Badge
      tone={PROVENANCE_TONE[provenance]}
      size="sm"
      dot
      title={lastVerified ? `Last verified ${lastVerified}` : undefined}
      className={className}
    >
      {PROVENANCE_LABEL[provenance]}
    </Badge>
  );
}
