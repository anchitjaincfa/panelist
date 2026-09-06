"use client";

/**
 * The ONLY file in Panelist permitted to touch `window`, `location` or
 * `localStorage`. CI greps enforce that (ci/greps.mjs, rule `browser-globals`)
 * and ESLint's `no-restricted-globals` enforces it a second time.
 *
 * Why one file: a `WorldSpec` lives in `location.hash`, mirrored to
 * localStorage. Reading either during render is a hydration mismatch, and a
 * hydration mismatch in a deadline product is a wrong date on screen. So the
 * read happens exactly once, in an effect, here - and every screen renders
 * inside <ClientOnly>.
 *
 * Precedence: URL hash > localStorage > scenario default.
 */

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

/* -------------------------------------------------------------------------
 * TODO(f2): replace these placeholder types with the real ones from
 * `@/engine/types` (WorldSpec, World, SimEvent). Kept deliberately tiny so
 * that swapping them is a one-line import change and nothing else.
 * ---------------------------------------------------------------------- */
export interface WorldSpec {
  readonly v: number;
  readonly seed: number;
  readonly rulesVersion: string;
  readonly events: readonly unknown[];
}

export type WorldSource = "hash" | "storage" | "default";

export type WorldStatus =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly source: WorldSource }
  | { readonly kind: "recoverable"; readonly reason: string };

export interface WorldContextValue {
  readonly spec: WorldSpec;
  readonly status: WorldStatus;
  /** True once the browser-side read has completed. */
  readonly hydrated: boolean;
}

export const DEFAULT_RULES_VERSION = "2026.09.0";

/** The scenario the app falls back to when there is no hash and no storage. */
export const DEFAULT_SPEC: WorldSpec = {
  v: 1,
  seed: 1,
  rulesVersion: DEFAULT_RULES_VERSION,
  events: [],
};

/** Bounds from SPEC 3. A shared link must never brick the app. */
const MAX_ENCODED_BYTES = 64 * 1024;

const STORAGE_KEY = "panelist:world:default";

export class WorldContextError extends Error {
  override readonly name = "WorldContextError";
  constructor() {
    super(
      "useWorld() was called outside <WorldProvider>. Every screen must be rendered inside the (app) layout, wrapped in <ClientOnly>."
    );
  }
}

const WorldContext = createContext<WorldContextValue | null>(null);

function decodeSpec(encoded: string): WorldSpec {
  if (encoded.length > MAX_ENCODED_BYTES) {
    throw new Error("Shared link is larger than the 64 KiB limit.");
  }
  // TODO(f2): real codec (compressed, versioned envelope) lives with the
  // engine. This placeholder only has to be total and never throw upward
  // uncaught - callers convert a throw into a recoverable screen.
  const parsed: unknown = JSON.parse(decodeURIComponent(encoded));
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    typeof (parsed as { seed?: unknown }).seed !== "number"
  ) {
    throw new Error("Shared link does not contain a readable world.");
  }
  const raw = parsed as Partial<WorldSpec>;
  return {
    v: typeof raw.v === "number" ? raw.v : 1,
    seed: raw.seed ?? DEFAULT_SPEC.seed,
    rulesVersion:
      typeof raw.rulesVersion === "string" ? raw.rulesVersion : DEFAULT_RULES_VERSION,
    events: Array.isArray(raw.events) ? raw.events : [],
  };
}

export function WorldProvider({ children }: { children: ReactNode }) {
  const [spec, setSpec] = useState<WorldSpec>(DEFAULT_SPEC);
  const [status, setStatus] = useState<WorldStatus>({ kind: "loading" });

  useEffect(() => {
    const readOnce = (): void => {
      const hash = window.location.hash.replace(/^#/, "");
      if (hash.length > 0) {
        try {
          setSpec(decodeSpec(hash));
          setStatus({ kind: "ready", source: "hash" });
          return;
        } catch (err) {
          setStatus({
            kind: "recoverable",
            reason: err instanceof Error ? err.message : "Unreadable shared link.",
          });
          return;
        }
      }

      try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        if (stored !== null) {
          setSpec(decodeSpec(stored));
          setStatus({ kind: "ready", source: "storage" });
          return;
        }
      } catch {
        // Private browsing, blocked storage, corrupt value: fall through to
        // the default. Never a blank page.
      }

      setSpec(DEFAULT_SPEC);
      setStatus({ kind: "ready", source: "default" });
    };

    readOnce();
    window.addEventListener("hashchange", readOnce);
    return () => {
      window.removeEventListener("hashchange", readOnce);
    };
  }, []);

  const value = useMemo<WorldContextValue>(
    () => ({ spec, status, hydrated: status.kind !== "loading" }),
    [spec, status]
  );

  return <WorldContext.Provider value={value}>{children}</WorldContext.Provider>;
}

export function useWorld(): WorldContextValue {
  const ctx = useContext(WorldContext);
  if (ctx === null) throw new WorldContextError();
  return ctx;
}
