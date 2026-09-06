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
 * shimmer offsets - or it becomes its own hydration mismatch.
 */

import { useEffect, useState, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/Skeleton";

export function ClientOnly({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback?: ReactNode | undefined;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <>{fallback ?? <ScreenSkeleton />}</>;
  }
  return <>{children}</>;
}

export function ScreenSkeleton() {
  return (
    <div aria-hidden className="space-y-6" data-placeholder-skeleton>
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
