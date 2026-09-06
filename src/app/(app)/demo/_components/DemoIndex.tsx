"use client";

/**
 * `/demo` — the four compiled-in scenarios. A7.
 *
 * This route exists so that "start over" always has somewhere to land, including from a link
 * that named a scenario which does not exist.
 */

import Link from "next/link";
import {
  Badge,
  Callout,
  Card,
  SectionHeader,
  StatTile,
  StatTileGrid,
} from "@/components/ui";
import {
  landingView,
  MAX_ACTIONS,
  MAX_SIMULATED_DAYS,
  NOT_ADVICE,
  scenarioBaselineDay,
  SYNTHETIC_DISCLOSURE,
} from "@/view/public";
import { SyntheticFooter } from "./SyntheticFooter";

export function DemoIndex() {
  const view = landingView();
  return (
    <>
      <SectionHeader
        level={1}
        eyebrow="The reliable demo"
        title="Four scenarios, compiled into the page"
        description="A fixed seed and a fixed list of actions. Each one reduces to the same world every time, cannot cold-start, and cannot expire."
      />

      <StatTileGrid>
        <StatTile
          label="Scenarios"
          value={String(view.scenarios.length)}
          detail="all prerendered"
          data-engine-value={view.scenarios.length}
        />
        <StatTile
          label="Action limit"
          value={String(MAX_ACTIONS)}
          detail="per world, so a shared link always replays"
          data-engine-value={MAX_ACTIONS}
        />
        <StatTile
          label="Simulated day limit"
          value={String(MAX_SIMULATED_DAYS)}
          detail="two years of payer time"
          data-engine-value={MAX_SIMULATED_DAYS}
        />
        <StatTile
          label="Real patient records"
          value="0"
          tone="ok"
          detail="there is nowhere to put one"
          data-engine-value={0}
        />
      </StatTileGrid>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {view.scenarios.map((s) => {
          const baseline = scenarioBaselineDay(s.scenarioId);
          return (
            <Card key={s.scenarioId} className="flex flex-col">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={s.href}
                  className="text-[0.9375rem] font-semibold tracking-[-0.006em] text-fg hover:text-accent"
                >
                  {s.title}
                </Link>
                {s.isDefault ? (
                  <Badge tone="accent" size="sm">
                    Default
                  </Badge>
                ) : null}
              </div>
              <p className="mt-1.5 flex-1 text-[0.8125rem] leading-relaxed text-fg-muted">
                {s.blurb}
              </p>
              <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-border pt-2.5 text-2xs text-fg-faint">
                <div className="flex gap-1.5">
                  <dt>Actions</dt>
                  <dd className="font-medium text-fg-muted" data-engine-value={s.actionCount}>
                    {String(s.actionCount)}
                  </dd>
                </div>
                <div className="flex gap-1.5">
                  <dt>Seed</dt>
                  <dd className="font-medium text-fg-muted" data-engine-value={s.seed}>
                    {String(s.seed)}
                  </dd>
                </div>
                <div className="flex gap-1.5">
                  <dt>Opens on day</dt>
                  <dd className="font-medium text-fg-muted" data-engine-value={baseline}>
                    {String(baseline)}
                  </dd>
                </div>
              </dl>
            </Card>
          );
        })}
      </div>

      <Callout tone="info" title="Cold start is designed, not empty">
        No data in Panelist is not the same as no data at the practice. The cold-start scenario
        imports a small roster and a handful of evidence artifacts, makes you resolve the one row
        that cannot be matched by rule, and leaves you with a real first task on the other side
        of it.
      </Callout>

      <SyntheticFooter disclosure={SYNTHETIC_DISCLOSURE} notAdvice={NOT_ADVICE} />
    </>
  );
}
