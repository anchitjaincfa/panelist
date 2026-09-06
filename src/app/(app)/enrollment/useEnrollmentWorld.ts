"use client";

import type { WorldState } from "@/core/world";
import { useWorld } from "../WorldProvider";

/**
 * The world every enrollment screen reads.
 *
 * INTEGRATION: this used to replay a compiled-in scenario on every render, so the enrollment
 * screens were the only ones in the app that could not see a dispatched action or an advanced
 * clock. `useWorld()` now returns the reduced world (CONTRACT 5.17) and this is a one-line
 * adapter kept so the four enrollment screens have one import to change, not four.
 */
export function useEnrollmentWorld(): WorldState {
  return useWorld().state;
}
