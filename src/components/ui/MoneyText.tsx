import { cn, TONE_FG, type EngineValueProps, type Tone } from "./tokens";

/**
 * Renders an already-formatted money string.
 *
 * MoneyText deliberately does NOT take cents and does NOT format. Money is
 * integer cents in engine/, and there is exactly one formatter, in
 * view/primitives.ts. A second formatter in a component is how two screens end
 * up disagreeing about the same dollar.
 *
 * TODO(f2): `value` will be produced by `formatMoney()` in view/primitives.ts.
 */
export interface MoneyTextProps extends EngineValueProps {
  /** e.g. "$4,182.50" or "-$310.00" - formatted upstream. */
  readonly value: string;
  readonly tone?: Tone | undefined;
  readonly size?: "sm" | "md" | "lg" | "xl" | undefined;
  readonly muted?: boolean | undefined;
  readonly title?: string | undefined;
  readonly className?: string | undefined;
}

const SIZE = {
  sm: "text-xs",
  md: "text-sm",
  lg: "text-lg tracking-[-0.012em]",
  xl: "text-2xl tracking-[-0.02em]",
} as const;

export function MoneyText({
  value,
  tone,
  size = "md",
  muted = false,
  title,
  className,
  ...rest
}: MoneyTextProps) {
  return (
    <span
      title={title}
      data-engine-value={rest["data-engine-value"] ?? value}
      className={cn(
        "font-medium [font-variant-numeric:tabular-nums]",
        SIZE[size],
        tone ? TONE_FG[tone] : muted ? "text-fg-muted" : "text-fg",
        className
      )}
    >
      {value}
    </span>
  );
}
