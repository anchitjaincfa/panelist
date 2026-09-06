"use client";

/**
 * One compiled-in demo scenario. A7.
 *
 * These four routes ARE the reliable demo: a fixed seed and a fixed list of actions, compiled
 * into the bundle. They cannot cold-start, they cannot expire, and nothing about them is
 * fetched. An unknown scenario id renders a recoverable screen, never a blank page.
 */

import Link from "next/link";
import { useCallback } from "react";
import {
  Badge,
  Callout,
  Card,
  DataTable,
  EmptyState,
  SectionHeader,
  StatTile,
  StatTileGrid,
  type Column,
} from "@/components/ui";
import {
  coldStartEmpty,
  CURRENT_RULES_VERSION,
  NOT_ADVICE,
  scenarioDetail,
  SYNTHETIC_DISCLOSURE,
  unknownScenarioError,
  versionBannerFor,
  type CompositionRow,
} from "@/view/public";
import { coldStartView } from "@/view/simworld";
import { useWorld } from "../../WorldProvider";
import { ClockControl } from "./ClockControl";
import { Recoverable } from "./Recoverable";
import { SyntheticFooter } from "./SyntheticFooter";

const COLUMNS: readonly Column<CompositionRow>[] = [
  {
    id: "label",
    header: "In this scenario",
    cell: (row) => row.label,
  },
  {
    id: "count",
    header: "Count",
    align: "right",
    numeric: true,
    cell: (row) => String(row.count),
    engineValue: (row) => row.count,
  },
  {
    id: "why",
    header: "Why it is there",
    cell: (row) => <span className="text-fg-muted">{row.why}</span>,
  },
];

const DOMAIN_LINKS: readonly { readonly href: string; readonly label: string; readonly body: string }[] = [
  {
    href: "/credentialing",
    label: "Credentialing",
    body: "Where each application actually is, which ones have stalled, and how many days stand between here and the first dollar.",
  },
  {
    href: "/enrollment",
    label: "Enrollment and denials",
    body: "A denial ranked into competing explanations, with the evidence that would tell them apart and what asking would cost.",
  },
  {
    href: "/revenue",
    label: "Revenue and AR",
    body: "The claims ledger against behavioural-health benchmarks, and what is exposed to a retroactive effective date.",
  },
  {
    href: "/independence",
    label: "Independence analyzer",
    body: "The session volume at which your own contract beats the platform, and what leaving one would cost.",
  },
];

export function DemoScreen({ scenarioId }: { readonly scenarioId: string }) {
  const detail = scenarioDetail(scenarioId);
  const { state, dispatch, reset, spec, status } = useWorld();

  // INTEGRATION. This used to be a `useState` day index: the clock moved a label and no
  // number on any screen changed, because nothing was dispatched into the world. It now
  // appends a real `AdvanceClock` event, so the composition table, every domain screen and
  // this scenario's own counts all move together.
  const jump = useCallback(
    (days: number) => {
      dispatch((counters) => ({
        id: `ev_${String(counters.event + 1)}`,
        k: "AdvanceClock",
        days,
      }));
    },
    [dispatch]
  );

  const coldStart = coldStartView(state);

  if (detail === null) {
    return <Recoverable error={unknownScenarioError(scenarioId)} />;
  }

  if (status.kind === "recoverable") {
    return <Recoverable error={{
      title: "That link did not decode",
      body: `${status.reason} Nothing was lost on our side, because there is no our side: no part of this sandbox is stored on a server. The four demo scenarios below are compiled into the page and always open.`,
      recoverable: true,
      startOverHref: detail.card.href,
    }} />;
  }

  // The version envelope only means anything for a world that ARRIVED from somewhere. A
  // freshly opened demo is by definition on the current rulebook.
  const fromLink = status.kind === "ready" && status.source !== "default";
  const banner = versionBannerFor(spec.rulesVersion, CURRENT_RULES_VERSION);
  const showBanner = fromLink && banner.show;

  return (
    <>
      <SectionHeader
        level={1}
        eyebrow={detail.card.isDefault ? "Default demo scenario" : "Demo scenario"}
        title={detail.card.title}
        description={detail.card.blurb}
        actions={
          <Badge tone="info" size="sm">
            Synthetic
          </Badge>
        }
      />

      {showBanner ? (
        <Callout tone="warn" title="This world was generated under an older rulebook">
          {banner.message}
          <div className="mt-2">
            <Link
              href={detail.card.href}
              className="rounded-md border border-border-strong px-2.5 py-1.5 text-2xs font-medium text-fg transition-colors hover:bg-surface-2"
            >
              {banner.replayActionLabel}
            </Link>
          </div>
        </Callout>
      ) : null}

      <ClockControl
        dayIndex={state.meta.daysAdvanced}
        baselineDayIndex={detail.baselineDayIndex}
        actionCount={spec.events.length}
        onJump={jump}
        onReset={reset}
      />

      <StatTileGrid>
        <StatTile
          label="Seed"
          value={String(detail.card.seed)}
          detail="the same seed reduces to the same world, every time"
          data-engine-value={detail.card.seed}
        />
        <StatTile
          label="Actions in this world"
          value={String(spec.events.length)}
          detail={`${String(detail.card.actionCount)} compiled in, the rest are yours`}
          data-engine-value={spec.events.length}
        />
        <StatTile
          label="Simulated day"
          value={String(state.meta.daysAdvanced)}
          detail={`opens on day ${String(detail.baselineDayIndex)} — ${detail.baselineDisplay}`}
          data-engine-value={state.meta.daysAdvanced}
        />
        <StatTile
          label="Rulebook"
          value={CURRENT_RULES_VERSION}
          tone={showBanner ? "warn" : "ok"}
          detail={showBanner ? `link was made under ${banner.linkRulesVersion}` : "current"}
          data-engine-value={CURRENT_RULES_VERSION}
        />
      </StatTileGrid>

      <section className="space-y-3">
        <SectionHeader
          level={2}
          title="What is in this world"
          description="Counted from the compiled action list. Nothing here is a summary written by hand."
        />
        {detail.composition.length === 0 ? (
          <EmptyState {...toEmptyProps(scenarioId)} />
        ) : (
          <DataTable
            columns={COLUMNS}
            rows={detail.composition}
            rowKey={(row) => row.key}
            dense
            caption={`Composition of the ${detail.card.title} scenario`}
          />
        )}
      </section>

      {coldStart.mappings.length === 0 ? null : (
        <section className="space-y-3">
          <SectionHeader
            level={2}
            title="What the import could not decide for you"
            description={coldStart.explanation}
          />
          <Card>
            <div className="text-2xs text-fg-faint" data-engine-value={coldStart.progressLabel}>
              {coldStart.importedLabel} · {coldStart.progressLabel}
            </div>
            <ul className="mt-2 space-y-2.5">
              {coldStart.mappings.map((m) => (
                <li key={m.mappingId} className="text-[0.8125rem] leading-relaxed text-fg-muted">
                  <span className="text-fg">{m.label}</span>{" "}
                  <Badge tone={m.blocking ? "warn" : m.rejected ? "neutral" : "ok"} size="sm">
                    {m.blocking
                      ? "still open"
                      : m.rejected
                        ? "not a clinician"
                        : `resolved to ${m.chosenLabel ?? "unknown"}`}
                  </Badge>
                </li>
              ))}
            </ul>
            {coldStart.firstTaskLabel === null ? null : (
              <p
                className="mt-3 border-t border-border pt-2.5 text-[0.8125rem] leading-relaxed text-fg"
                data-engine-value={coldStart.firstTaskLabel}
              >
                {coldStart.firstTaskLabel}
              </p>
            )}
          </Card>
        </section>
      )}

      <section className="space-y-3">
        <SectionHeader
          level={2}
          title="Where to go from here"
          description="Move the clock first. On day zero a committee has not met, a roster has not loaded and nothing has denied — so most of these screens are honestly empty until time passes."
        />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {DOMAIN_LINKS.map((d) => (
            <Card key={d.href}>
              <Link
                href={d.href}
                className="text-[0.9375rem] font-semibold tracking-[-0.006em] text-fg hover:text-accent"
              >
                {d.label}
              </Link>
              <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-fg-muted">{d.body}</p>
            </Card>
          ))}
        </div>
      </section>

      <Callout tone="info" title="Every payer here except Medicare is invented">
        Northbridge Health Plan, Cascadia Behavioral, Meridian Choice, Summit Blue, Evercare and
        Sooner Care Partners do not exist. Each one declares the kind of real organisation it is
        modelled on, and uses that archetype&rsquo;s cited rules. Medicare is the one real payer,
        because it is a government programme with public statutory rules rather than a company.
      </Callout>

      <SyntheticFooter disclosure={SYNTHETIC_DISCLOSURE} notAdvice={NOT_ADVICE} />
    </>
  );
}

function toEmptyProps(scenarioId: string): {
  readonly title: string;
  readonly description: string;
} {
  if (scenarioId === "cold-start") {
    const e = coldStartEmpty();
    return { title: e.title, description: e.body };
  }
  return {
    title: "This scenario compiles in no actions",
    description:
      "That is a fixture problem rather than a state you can reach by using the product. The other three scenarios open with a world already in motion.",
  };
}
