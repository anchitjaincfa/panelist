import type { ReactNode } from "react";
import { AppFrame } from "@/components/ui";
import { ClockSlot } from "./ClockSlot";
import { WorldProvider } from "./WorldProvider";

/**
 * The application shell. Every domain route renders inside it.
 *
 * WorldProvider is mounted once, here, and the clock control is mounted into the
 * top bar's `clockSlot`. That slot was empty through Foundation and breadth: the
 * only clock in the build lived on the demo screen and moved a local day index,
 * so advancing time changed a label and left every number on the page alone.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <WorldProvider>
      <AppFrame clockSlot={<ClockSlot />}>{children}</AppFrame>
    </WorldProvider>
  );
}
