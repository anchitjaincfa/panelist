import { cn } from "./tokens";

/**
 * A deterministic placeholder. No randomised widths, no animation offsets
 * derived from data - a skeleton that differs between server and client is a
 * hydration mismatch wearing a costume.
 */
export function Skeleton({ className }: { className?: string | undefined }) {
  return (
    <div
      aria-hidden
      className={cn(
        "animate-pulse rounded-md bg-surface-2 ring-1 ring-border/60 ring-inset",
        className ?? "h-4 w-full"
      )}
    />
  );
}

export function SkeletonText({ lines = 3 }: { lines?: number | undefined }) {
  return (
    <div aria-hidden className="space-y-2">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={i === lines - 1 ? "h-3 w-2/3" : "h-3 w-full"} />
      ))}
    </div>
  );
}
