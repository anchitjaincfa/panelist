"use client";

/**
 * Shared shaping for the four credentialing screens. Composition only: no arithmetic, no
 * styling of its own, no colors — every visual decision is delegated to the component kit.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Badge, DayChip, type DayLike, type Tone } from "@/components/ui";
import type {
  ReportDay,
  ReportPipelineState,
  ReportTone,
} from "@/fixtures/credentialing/report";

/** `ReportTone` has a `none`; the component kit calls that `neutral`. */
export const TONE_OF: Record<ReportTone, Tone> = {
  ok: "ok",
  warn: "warn",
  late: "late",
  none: "neutral",
};

export const PIPELINE_TONE_OF: Record<ReportPipelineState, Tone> = {
  done: "ok",
  current: "accent",
  stalled: "warn",
  blocked: "late",
  todo: "neutral",
  skipped: "neutral",
};

export function toDayLike(d: ReportDay): DayLike {
  return {
    iso: d.iso,
    display: d.display,
    fromToday: d.relative,
    tone: TONE_OF[d.tone],
  };
}

export function DayCell({ day }: { readonly day: ReportDay }) {
  if (!day.known) {
    return (
      <span className="text-fg-faint" data-engine-value="unknown">
        unknown
      </span>
    );
  }
  return <DayChip day={toDayLike(day)} size="sm" data-engine-value={day.iso} />;
}

export function ProjectedMark({ projected }: { readonly projected: boolean }) {
  if (!projected) return null;
  return (
    <Badge tone="neutral" size="sm" title="A projection from published windows, not a date a plan has given you.">
      projected
    </Badge>
  );
}

export function Prose({ children }: { readonly children: ReactNode }) {
  return <p className="max-w-prose text-[0.8125rem] leading-relaxed text-fg-muted">{children}</p>;
}

/** A fixed-width block for a drafted message. Scrolls inside itself, never the page. */
export function DraftBlock({ text }: { readonly text: string }) {
  return (
    <div className="w-full overflow-x-auto scrollbar-thin rounded-md bg-surface-2 p-3 ring-1 ring-border">
      <pre className="min-w-max whitespace-pre text-2xs leading-relaxed text-fg-muted">{text}</pre>
    </div>
  );
}

const SURFACES: readonly { readonly href: string; readonly label: string }[] = [
  { href: "/credentialing", label: "Pipeline" },
  { href: "/credentialing/readiness", label: "Readiness" },
  { href: "/credentialing/stalls", label: "Stalls and follow-up" },
  { href: "/credentialing/recredentialing", label: "Recredentialing" },
];

/** The four credentialing surfaces. One nav entry, four screens. */
export function CredentialingNav() {
  const pathname = usePathname();
  return (
    <div className="flex items-center gap-1 overflow-x-auto scrollbar-thin border-b border-border">
      {SURFACES.map((s) => {
        const active = s.href === pathname;
        return (
          <Link
            key={s.href}
            href={s.href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "-mb-px shrink-0 whitespace-nowrap border-b-2 border-b-accent px-3 py-2 text-xs font-medium text-fg"
                : "-mb-px shrink-0 whitespace-nowrap border-b-2 border-b-transparent px-3 py-2 text-xs font-medium text-fg-muted hover:text-fg"
            }
          >
            {s.label}
          </Link>
        );
      })}
    </div>
  );
}
