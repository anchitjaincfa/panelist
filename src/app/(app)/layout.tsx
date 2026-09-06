import type { ReactNode } from "react";
import { AppFrame } from "@/components/ui";
import { WorldProvider } from "./WorldProvider";

/**
 * The application shell. Every domain route renders inside it.
 *
 * WorldProvider is mounted once, here. The clock control slot in the top bar is
 * intentionally empty in Foundation - TODO(f2): pass the AdvanceClock control
 * as `clockSlot`.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <WorldProvider>
      <AppFrame>{children}</AppFrame>
    </WorldProvider>
  );
}
