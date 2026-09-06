"use client";

import { useMemo } from "react";
import type { WorldState } from "@/core/world";
import { DEFAULT_SCENARIO, scenarioWorld } from "@/view/enrollment";

/**
 * The world every enrollment screen reads.
 *
 * TODO(f2): `useWorld()` will return `{state, dispatch, today}` (CONTRACT §5.17). Until the
 * provider carries a decoded world, the screens replay the compiled-in default scenario, which
 * is the same deterministic fold the tests use. One line changes when the provider lands.
 */
export function useEnrollmentWorld(): WorldState {
  return useMemo(() => scenarioWorld(DEFAULT_SCENARIO), []);
}
