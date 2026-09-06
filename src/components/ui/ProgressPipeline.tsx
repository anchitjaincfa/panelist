import { cn, type Tone } from "./tokens";

/**
 * A horizontal state machine. The credentialing application pipeline is the
 * spine of the product, so this component is deliberately explicit about the
 * states an application can actually be in - including the ones that are not
 * progress: `blocked` and `stalled`.
 *
 * `stalled` is not a payer state. It is an inference: nothing has moved for
 * longer than expected. Rendering it differently from `blocked` is the point.
 */
export type PipelineState =
  | "done"
  | "current"
  | "stalled"
  | "blocked"
  | "todo"
  | "skipped";

export interface PipelineStep {
  readonly id: string;
  readonly label: string;
  readonly state: PipelineState;
  /** e.g. "Sep 14" or "day 62" - formatted upstream. */
  readonly meta?: string | undefined;
  readonly hint?: string | undefined;
  readonly engineValue?: string | number | undefined;
}

const STATE_TONE: Record<PipelineState, Tone> = {
  done: "ok",
  current: "accent",
  stalled: "warn",
  blocked: "late",
  todo: "neutral",
  skipped: "neutral",
};

const NODE: Record<PipelineState, string> = {
  done: "bg-ok text-canvas ring-ok",
  current: "bg-accent text-accent-fg ring-accent",
  stalled: "bg-warn-soft text-warn ring-warn",
  blocked: "bg-late-soft text-late ring-late",
  todo: "bg-surface text-fg-faint ring-border",
  skipped: "bg-surface text-fg-faint ring-border",
};

const CONNECTOR: Record<PipelineState, string> = {
  done: "bg-ok/60",
  current: "bg-accent/40",
  stalled: "bg-warn/40",
  blocked: "bg-late/40",
  todo: "bg-border",
  skipped: "bg-border",
};

const LABEL: Record<PipelineState, string> = {
  done: "text-fg",
  current: "text-fg font-semibold",
  stalled: "text-warn font-medium",
  blocked: "text-late font-medium",
  todo: "text-fg-faint",
  skipped: "text-fg-faint line-through",
};

export interface ProgressPipelineProps {
  readonly steps: readonly PipelineStep[];
  readonly ariaLabel?: string | undefined;
  readonly compact?: boolean | undefined;
  readonly className?: string | undefined;
}

export function ProgressPipeline({
  steps,
  ariaLabel,
  compact = false,
  className,
}: ProgressPipelineProps) {
  return (
    <div className={cn("w-full overflow-x-auto scrollbar-thin", className)}>
      <ol
        aria-label={ariaLabel ?? "Pipeline"}
        className={cn("flex min-w-max items-start", compact ? "gap-0" : "gap-0")}
      >
        {steps.map((step, i) => {
          const last = i === steps.length - 1;
          const tone = STATE_TONE[step.state];
          return (
            <li key={step.id} className="flex items-start" title={step.hint}>
              <div className={cn("flex flex-col items-center", compact ? "w-24" : "w-32")}>
                <div className="flex w-full items-center">
                  <span className={cn("h-px flex-1", i === 0 ? "bg-transparent" : CONNECTOR[steps[i - 1]?.state ?? "todo"])} />
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-full text-[0.625rem] font-semibold ring-1",
                      NODE[step.state]
                    )}
                  >
                    {step.state === "done" ? "✓" : step.state === "blocked" ? "!" : i + 1}
                  </span>
                  <span className={cn("h-px flex-1", last ? "bg-transparent" : CONNECTOR[step.state])} />
                </div>
                <div className="mt-1.5 px-1 text-center">
                  <div className={cn("text-[0.6875rem] leading-tight", LABEL[step.state])}>
                    {step.label}
                  </div>
                  {step.meta ? (
                    <div
                      data-engine-value={step.engineValue}
                      className={cn(
                        "mt-0.5 text-2xs [font-variant-numeric:tabular-nums]",
                        tone === "neutral" ? "text-fg-faint" : "text-fg-muted"
                      )}
                    >
                      {step.meta}
                    </div>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
