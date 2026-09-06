"use client";

/**
 * The ONLY file in Panelist permitted to touch `window`, `location` or
 * `localStorage`. CI greps enforce that (ci/greps.mjs, rule `browser-globals`)
 * and ESLint's `no-restricted-globals` enforces it a second time.
 *
 * Why one file: a `WorldSpec` lives in `location.hash`, mirrored to localStorage. Reading
 * either during render is a hydration mismatch, and a hydration mismatch in a deadline product
 * is a wrong date on screen. So the read happens exactly once, in an effect, here - and every
 * screen renders inside <ClientOnly>.
 *
 * Precedence: URL hash > localStorage > scenario default.
 *
 * INTEGRATION. This used to expose `{spec, status, hydrated}` and no world at all, so every
 * screen fell back to a compiled-in fixture folded at module load: nine private worlds, and a
 * clock that moved a label and nothing else. It now exposes `{state, dispatch, today, spec,
 * status}` per CONTRACT 5.17. The codec, the memoized fold and the id minter live in
 * `view/world.ts`, because `app/**` may not import `engine/**` (Boundary 2).
 */

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { EpochDay } from "@/core/brand";
import type { PanelistEvent } from "@/core/events";
import type { EntityCounters } from "@/core/ids";
import type { WorldState } from "@/core/world";
import { RULES_VERSION } from "@/data/rulebook/index";
import { DEFAULT_SCENARIO_ID, SCENARIO_IDS } from "@/fixtures/worlds/index";
import {
  checkAppend,
  countersOf,
  decodeSpec,
  encodeSpec,
  nextEventIdFor,
  scenarioSpec,
  worldFor,
  type WorldSpec,
} from "@/view/world";

export type { WorldSpec } from "@/view/world";

export type WorldSource = "hash" | "storage" | "default";

export type WorldStatus =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly source: WorldSource }
  | { readonly kind: "recoverable"; readonly reason: string };

/**
 * A dispatch argument is either a finished event or a FACTORY that receives the current
 * entity counters, so `${prefix}_${1 + count of that kind}` is computed from the world the
 * user is actually looking at (CONTRACT 0). Ids are never derived from event index.
 */
export type EventFactory = (counters: EntityCounters) => PanelistEvent | null;
export type Dispatchable = PanelistEvent | EventFactory;

export interface WorldContextValue {
  /** The reduced world. Every screen reads THIS. */
  readonly state: WorldState;
  readonly dispatch: (e: Dispatchable) => void;
  /** `state.meta.today`. Carried separately because it is the value screens recompute wrongly. */
  readonly today: EpochDay;
  readonly spec: WorldSpec;
  readonly status: WorldStatus;
  /** True once the browser-side read has completed. */
  readonly hydrated: boolean;
  /** Set when the last dispatch was refused by a bound. Never a thrown error. */
  readonly lastRefusal: string | null;
  /** Drop every dispatched action and go back to the compiled-in scenario. */
  readonly reset: () => void;
}

/** ONE rules version, the rulebook's. */
export const DEFAULT_RULES_VERSION = RULES_VERSION;

function storageKey(scenarioId: string): string {
  return `panelist:world:${scenarioId}`;
}

/**
 * Which compiled-in scenario this route opens on. `usePathname` is a Next hook, not a browser
 * global, so it is legal everywhere; the point of reading it here is that `/demo/psyd-sacramento`
 * must open the PsyD world rather than the default one.
 */
function scenarioIdFor(pathname: string): string {
  const parts = pathname.split("/").filter((p) => p.length > 0);
  if (parts[0] === "demo" && parts[1] !== undefined && SCENARIO_IDS.includes(parts[1])) {
    return parts[1];
  }
  return DEFAULT_SCENARIO_ID;
}

export class WorldContextError extends Error {
  override readonly name = "WorldContextError";
  constructor() {
    super(
      "useWorld() was called outside <WorldProvider>. Every screen must be rendered inside the (app) layout, wrapped in <ClientOnly>."
    );
  }
}

const WorldContext = createContext<WorldContextValue | null>(null);

export function WorldProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const scenarioId = scenarioIdFor(pathname);

  const [spec, setSpec] = useState<WorldSpec>(() => scenarioSpec(scenarioId));
  const [status, setStatus] = useState<WorldStatus>({ kind: "loading" });
  const [lastRefusal, setLastRefusal] = useState<string | null>(null);

  // The provider writes the hash itself on dispatch; that write fires `hashchange`, which
  // would otherwise re-decode and clobber the state we just set. The ref lets the reader
  // ignore exactly the writes it made.
  const selfWrite = useRef<string | null>(null);

  useEffect(() => {
    const readOnce = (): void => {
      const fallback = scenarioSpec(scenarioId);
      const hash = window.location.hash.replace(/^#/, "");

      if (hash.length > 0) {
        if (selfWrite.current === hash) {
          setStatus({ kind: "ready", source: "hash" });
          return;
        }
        const decoded = decodeSpec(hash, scenarioId);
        if (decoded.ok) {
          setSpec(decoded.spec);
          setStatus({ kind: "ready", source: "hash" });
        } else {
          setStatus({ kind: "recoverable", reason: decoded.reason });
        }
        return;
      }

      try {
        const stored = window.localStorage.getItem(storageKey(scenarioId));
        if (stored !== null) {
          const decoded = decodeSpec(stored, scenarioId);
          if (decoded.ok) {
            setSpec(decoded.spec);
            setStatus({ kind: "ready", source: "storage" });
            return;
          }
          // A corrupt mirror is not a corrupt link: drop it and open the scenario.
          window.localStorage.removeItem(storageKey(scenarioId));
        }
      } catch {
        // Private browsing, blocked storage, corrupt value: fall through to the scenario
        // default. Never a blank page.
      }

      setSpec(fallback);
      setStatus({ kind: "ready", source: "default" });
    };

    readOnce();
    window.addEventListener("hashchange", readOnce);
    return () => {
      window.removeEventListener("hashchange", readOnce);
    };
  }, [scenarioId]);

  const state = useMemo<WorldState>(() => worldFor(spec), [spec]);

  const persist = useCallback((next: WorldSpec): void => {
    const encoded = encodeSpec(next);
    selfWrite.current = encoded;
    try {
      window.location.hash = encoded;
    } catch {
      // A hash the browser refuses is not a reason to lose the world in memory.
    }
    try {
      window.localStorage.setItem(storageKey(next.scenarioId), encoded);
    } catch {
      // Storage blocked or full. The URL is still the source of truth.
    }
  }, []);

  const dispatch = useCallback(
    (e: Dispatchable): void => {
      setSpec((current) => {
        const folded = worldFor(current);
        const counters = countersOf(folded, current.events.length);
        const built = typeof e === "function" ? e(counters) : e;
        if (built === null) return current;
        // The envelope id is always minted here, so no caller can collide with another.
        const ev: PanelistEvent = { ...built, id: nextEventIdFor(current.events.length) };
        const advanceDays = ev.k === "AdvanceClock" ? ev.days : 0;
        const bound = checkAppend(current, folded, advanceDays);
        if (!bound.ok) {
          setLastRefusal(bound.reason);
          return current;
        }
        setLastRefusal(null);
        const next: WorldSpec = { ...current, events: [...current.events, ev] };
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const reset = useCallback((): void => {
    const fresh = scenarioSpec(scenarioId);
    setLastRefusal(null);
    selfWrite.current = "";
    try {
      window.localStorage.removeItem(storageKey(scenarioId));
    } catch {
      // nothing to clear
    }
    try {
      window.location.hash = "";
    } catch {
      // nothing to clear
    }
    setSpec(fresh);
    setStatus({ kind: "ready", source: "default" });
  }, [scenarioId]);

  const value = useMemo<WorldContextValue>(
    () => ({
      state,
      dispatch,
      today: state.meta.today,
      spec,
      status,
      hydrated: status.kind !== "loading",
      lastRefusal,
      reset,
    }),
    [state, dispatch, spec, status, lastRefusal, reset]
  );

  return <WorldContext.Provider value={value}>{children}</WorldContext.Provider>;
}

export function useWorld(): WorldContextValue {
  const ctx = useContext(WorldContext);
  if (ctx === null) throw new WorldContextError();
  return ctx;
}
