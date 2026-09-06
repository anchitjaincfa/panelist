"use client";

/**
 * Shared pieces of the enrollment surface. Composition only: every string and every number
 * arrives already formatted from `view/enrollment.ts`.
 */
import Link from "next/link";
import {
  Badge,
  Callout,
  Card,
  ConfidenceBar,
  DayChip,
  KeyValueList,
  MoneyText,
  SectionHeader,
  StatTile,
  StatTileGrid,
  type DayLike,
} from "@/components/ui";
import type {
  DayModel,
  DiscriminatingQuestionModel,
  EnrollmentEvidenceCard,
  EnrollmentHypothesisCard,
} from "@/view/enrollment";
import type { StatTileModel } from "@/view/primitives";

export function chip(d: DayModel): DayLike {
  return {
    iso: d.iso,
    display: d.display,
    fromToday: d.relative,
    tone: d.tone === "none" ? "neutral" : d.tone,
  };
}

export function Tiles({ tiles }: { readonly tiles: readonly StatTileModel[] }) {
  return (
    <StatTileGrid>
      {tiles.map((t) => (
        <StatTile
          key={t.label}
          label={t.label}
          value={t.value}
          tone={t.tone === "neutral" ? undefined : t.tone}
          detail={t.caption ?? undefined}
          data-engine-value={t.value}
        />
      ))}
    </StatTileGrid>
  );
}

export function HypothesisCard({
  card,
  index,
}: {
  readonly card: EnrollmentHypothesisCard;
  readonly index: number;
}) {
  return (
    <Card className={card.dismissed ? "opacity-60" : undefined}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="text-2xs font-medium uppercase text-fg-faint">
            Rank {String(index)}
          </div>
          <h3 className="mt-0.5 text-[0.9375rem] font-semibold tracking-[-0.006em] text-fg">
            {card.title}
          </h3>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {card.pinned ? (
            <Badge tone="accent" size="sm">
              pinned
            </Badge>
          ) : null}
          {card.dismissed ? (
            <Badge tone="neutral" size="sm">
              ruled out
            </Badge>
          ) : null}
        </div>
      </div>

      <div className="mt-3 max-w-xs">
        <ConfidenceBar
          percent={card.confidencePercent}
          reading={card.confidenceLabel}
          label="Confidence"
          data-engine-value={card.confidenceLabel}
        />
      </div>

      <p className="mt-3 text-[0.8125rem] leading-relaxed text-fg-muted">{card.mechanism}</p>

      <KeyValueList
        className="mt-3"
        dense
        rows={[
          { key: "plain", label: "In plain words", value: card.plainLanguage },
          {
            key: "implicates",
            label: "Entity implicated",
            value: card.implicatesLabel,
            note: card.implicatesRangeLabel,
            engineValue: card.implicatesLabel,
          },
          {
            key: "discriminates",
            label: "What would separate it",
            value:
              card.discriminatingQuestion ??
              "Nothing observable would tell this one from its rivals.",
          },
          {
            key: "evidence",
            label: "Supporting evidence",
            value:
              card.supportingEvidenceIds.length === 0
                ? "None yet — this rests on the record, not on a document."
                : card.supportingEvidenceIds.join(", "),
            engineValue: card.supportingEvidenceIds.length,
          },
          { key: "correction", label: "Correction to propose", value: card.correction },
        ]}
      />

      {card.signalLabels.length > 0 ? (
        <ul className="mt-3 space-y-1 text-2xs text-fg-faint">
          {card.signalLabels.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

export function DiscriminatingList({
  probes,
}: {
  readonly probes: readonly DiscriminatingQuestionModel[];
}) {
  if (probes.length === 0) {
    return (
      <Callout title="Nothing left to ask" tone="neutral">
        No question in the model would separate the explanations that are still standing.
      </Callout>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-3">
      {probes.map((p) => (
        <Card key={p.question}>
          <SectionHeader level={3} title={p.question} description={p.confirmationNote} />
          <KeyValueList
            className="mt-2"
            dense
            rows={[
              { key: "channel", label: "Ask through", value: p.channelLabel },
              { key: "cost", label: "What it costs", value: p.costLabel, engineValue: p.costLabel },
              {
                key: "separates",
                label: "Would separate",
                value: p.wouldSeparate.join(", "),
                engineValue: p.wouldSeparate.length,
              },
              {
                key: "expect",
                label: "Each one predicts",
                value: (
                  <ul className="space-y-1">
                    {p.expectationLines.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                ),
              },
            ]}
          />
        </Card>
      ))}
    </div>
  );
}

export function EvidenceList({ items }: { readonly items: readonly EnrollmentEvidenceCard[] }) {
  if (items.length === 0) {
    return (
      <Callout tone="neutral" compact>
        No evidence has arrived on this yet. Nothing in Panelist is not the same as nothing at
        your practice.
      </Callout>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {items.map((e) => (
        <Card key={e.evidenceId} padding="tight">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-fg">{e.channelLabel}</span>
            <div className="flex items-center gap-1.5">
              {e.superseded ? (
                <Badge tone="neutral" size="sm">
                  superseded
                </Badge>
              ) : null}
              {e.contradicted ? (
                <Badge tone="warn" size="sm">
                  contradicted
                </Badge>
              ) : null}
              <DayChip day={chip(e.observedOn)} size="sm" />
            </div>
          </div>
          <p className="mt-1.5 text-[0.8125rem] text-fg" data-engine-value={e.evidenceId}>
            {e.summary}
          </p>
          <p className="mt-1 text-2xs text-fg-faint">{e.reliability}</p>
          <p className="mt-0.5 text-2xs text-fg-faint">{e.confirming}</p>
        </Card>
      ))}
    </div>
  );
}

export function Abstention({ reason }: { readonly reason: string }) {
  return (
    <Callout title="Insufficient evidence" tone="info">
      {reason} An abstention carries no confidence, and it is not a claim that something
      unmodelled happened.
    </Callout>
  );
}

export function MoneyCell({ value }: { readonly value: string }) {
  return <MoneyText value={value} size="sm" data-engine-value={value} />;
}

export function CrossLinks({ current }: { readonly current: string }) {
  const links: readonly { readonly href: string; readonly label: string }[] = [
    { href: "/enrollment", label: "Denial triage" },
    { href: "/enrollment/grain", label: "Enrollment grid" },
    { href: "/enrollment/investigations", label: "Investigations" },
    { href: "/enrollment/queue", label: "Work queue" },
  ];
  return (
    <nav className="flex flex-wrap items-center gap-1.5" aria-label="Enrollment sections">
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={
            l.href === current
              ? "rounded-md bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent"
              : "rounded-md px-2.5 py-1 text-xs font-medium text-fg-muted hover:bg-surface-2 hover:text-fg"
          }
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
