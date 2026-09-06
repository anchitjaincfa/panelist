"use client";

/**
 * Renders a stable skeleton on the server and on the first client paint, then
 * the real children. Every page.tsx in Panelist is a five-line shell:
 *
 *     export default function Page() {
 *       return (
 *         <ClientOnly>
 *           <SomeScreen />
 *         </ClientOnly>
 *       );
 *     }
 *
 * The skeleton must be deterministic - no widths derived from data, no random
 * shimmer offsets - or it becomes its own hydration mismatch. Its marker is
 * `data-skeleton`, so the CI grep for a shipped placeholder attribute needs no
 * exception carved into it for the one legitimate case.
 */

import { useSyncExternalStore, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/Skeleton";

export function ClientOnly({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback?: ReactNode | undefined;
}) {
  // useSyncExternalStore rather than setState-in-an-effect: the server
  // snapshot is `false` and the client snapshot is `true`, which is exactly the
  // "am I hydrated" question, and React 19's lint rules reject the effect form.
  const mounted = useSyncExternalStore(subscribeToNothing, () => true, () => false);

  if (!mounted) {
    return <>{fallback ?? <ScreenSkeleton />}</>;
  }
  return <>{children}</>;
}

/** Mount state never changes after hydration, so there is nothing to subscribe to. */
function subscribeToNothing(): () => void {
  return () => {};
}

export function ScreenSkeleton() {
  return (
    <div aria-hidden className="space-y-6" data-skeleton>
      <div className="space-y-2">
        <Skeleton className="h-5 w-56" />
        <Skeleton className="h-3.5 w-80" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}
