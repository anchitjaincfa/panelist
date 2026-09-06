/**
 * The shared vocabulary of the component kit.
 *
 * Nine agents COMPOSE src/components/ui/**. They do not invent styling, and
 * they do not pass raw color classes. A component takes a `Tone`, and the kit
 * decides what that looks like - which is the only reason the product ends up
 * with one visual language instead of nine.
 */

export type Tone = "neutral" | "accent" | "ok" | "warn" | "late" | "info";

/**
 * Provenance of an input, per SPEC 5. Provenance goes on INPUTS, not outputs:
 * five badge states on every number is confetti.
 */
export type Provenance =
  | "statutory"
  | "published"
  | "estimated"
  | "user"
  | "unknown";

export const PROVENANCE_LABEL: Record<Provenance, string> = {
  statutory: "Statutory",
  published: "Published",
  estimated: "Estimated",
  user: "Your input",
  unknown: "Unknown",
};

export const PROVENANCE_TONE: Record<Provenance, Tone> = {
  statutory: "info",
  published: "ok",
  estimated: "warn",
  user: "accent",
  unknown: "neutral",
};

/** Solid text color per tone. */
export const TONE_FG: Record<Tone, string> = {
  neutral: "text-fg-muted",
  accent: "text-accent",
  ok: "text-ok",
  warn: "text-warn",
  late: "text-late",
  info: "text-info",
};

/** Soft filled chip: background + text + hairline. */
export const TONE_CHIP: Record<Tone, string> = {
  neutral: "bg-neutral-soft text-fg-muted ring-neutral-line",
  accent: "bg-accent-soft text-accent ring-accent-line",
  ok: "bg-ok-soft text-ok ring-ok-line",
  warn: "bg-warn-soft text-warn ring-warn-line",
  late: "bg-late-soft text-late ring-late-line",
  info: "bg-info-soft text-info ring-info-line",
};

/** Solid bar / dot fill per tone. */
export const TONE_FILL: Record<Tone, string> = {
  neutral: "bg-border-strong",
  accent: "bg-accent",
  ok: "bg-ok",
  warn: "bg-warn",
  late: "bg-late",
  info: "bg-info",
};

/** Left rule used by Callout and ErrorState. */
export const TONE_RULE: Record<Tone, string> = {
  neutral: "border-l-border-strong",
  accent: "border-l-accent",
  ok: "border-l-ok",
  warn: "border-l-warn",
  late: "border-l-late",
  info: "border-l-info",
};

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter((p): p is string => typeof p === "string" && p.length > 0).join(" ");
}

/**
 * Passthrough for the marker that proves a number on screen was computed.
 * Acceptance criterion 12: every nav entry must render at least one.
 */
export interface EngineValueProps {
  readonly "data-engine-value"?: string | number | undefined;
}
