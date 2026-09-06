"use client";

/**
 * THE SCOREBOARD.
 *
 * Composition only. Every number and every string on this screen was produced by the eval run
 * and written to `src/eval/results/latest.json`; nothing here computes, formats or rounds.
 *
 * Losses are the default tab. That is the argument, not a layout preference: a page that opens
 * on its wins is a brochure.
 */

import { useState } from "react";
import {
  Badge,
  Callout,
  Card,
  CardBody,
  CardHeader,
  ConfidenceBar,
  DataTable,
  EmptyState,
  ErrorState,
  KeyValueList,
  SectionHeader,
  StatTile,
  StatTileGrid,
  type Column,
  type KeyValueRow,
} from "@/components/ui";
import {
  CASE_TABS,
  RESULTS,
  casesFor,
  metricById,
  resultsAreReal,
  shownCountFor,
  targetTone,
  verdictTone,
  type CaseTabId,
} from "@/eval/present";
import type {
  ByCauseJson,
  CaseJson,
  LossIndexJson,
  MetricJson,
  TargetJson,
} from "@/eval/types";

const INDEPENDENCE_HEADING = "How independent is this, really?";

function MetricTile({ metric }: { readonly metric: MetricJson | null }) {
  if (metric === null) return null;
  return (
    <StatTile
      label={metric.label}
      value={metric.valueText}
      detail={metric.denominatorText}
      delta={metric.intervalText}
      hint={metric.definition}
      data-engine-value={metric.valueText}
    />
  );
}

function BaselineBar({
  label,
  metric,
  tone,
}: {
  readonly label: string;
  readonly metric: MetricJson;
  readonly tone: "accent" | "neutral";
}) {
  return (
    <div className="space-y-1">
      <ConfidenceBar
        percent={metric.valuePercent}
        reading={metric.valueText}
        tone={tone}
        label={label}
        data-engine-value={metric.valueText}
      />
      <div className="text-2xs text-fg-faint" data-engine-value={metric.intervalText}>
        {metric.intervalText} — {metric.denominatorText}
      </div>
    </div>
  );
}

function CaseCard({ row }: { readonly row: CaseJson }) {
  return (
    <Card id={row.id} padding="tight">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={verdictTone(row.verdict)}>{row.verdictLabel}</Badge>
          {row.harmful ? <Badge tone="late">Confident and wrong</Badge> : null}
          {row.unwinnable ? <Badge tone="neutral">Outside the vocabulary</Badge> : null}
          {row.carcs.map((c) => (
            <Badge key={c} tone="neutral">
              {c}
            </Badge>
          ))}
          <a
            className="ml-auto text-2xs text-fg-faint underline decoration-dotted"
            href={row.permalink}
          >
            seed {row.seed}
            {row.claimId === "" ? "" : ` · ${row.claimId}`}
          </a>
        </div>
      </CardHeader>
      <CardBody>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <div className="text-2xs font-medium uppercase text-fg-faint">
              What the operator could see
            </div>
            {row.evidence.length === 0 ? (
              <div className="text-xs text-fg-muted">
                Nothing but the denial itself.
              </div>
            ) : (
              <ul className="space-y-1">
                {row.evidence.map((e, i) => (
                  <li key={`${row.id}-e-${String(i)}`} className="text-xs text-fg-muted">
                    <span className="text-fg">{e.dayText}</span>
                    {" · "}
                    {e.channel}
                    {" · "}
                    {e.summary}
                  </li>
                ))}
              </ul>
            )}
            <div className="pt-2 text-2xs font-medium uppercase text-fg-faint">
              The hidden truth
            </div>
            <div className="text-xs text-fg" data-engine-value={row.truthCause}>
              {row.truthLabel}
            </div>
            {row.secondaryLabel === null ? null : (
              <div className="text-xs text-fg-muted">
                Second true cause, same world: {row.secondaryLabel}
              </div>
            )}
            <div className="text-2xs text-fg-faint">
              Collision family {row.collisionFamilyId} — {row.familyLabel}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-2xs font-medium uppercase text-fg-faint">
              What the engine answered
            </div>
            <div className="text-xs font-medium text-fg" data-engine-value={row.confidenceText}>
              {row.top1Title} — {row.confidenceText}
            </div>
            {row.abstainReason === "" ? null : (
              <div className="text-xs text-fg-muted">{row.abstainReason}</div>
            )}
            {row.hypotheses.length === 0 ? null : (
              <ol className="space-y-1">
                {row.hypotheses.map((h) => (
                  <li key={`${row.id}-h-${String(h.rank)}`} className="text-xs text-fg-muted">
                    <span className="text-fg">{h.rank}.</span> {h.title}
                    {" — "}
                    <span data-engine-value={h.confidenceText}>{h.confidenceText}</span>
                    <div className="text-2xs text-fg-faint">
                      implicates {h.implicates} · {h.range}
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <div className="pt-1 text-xs text-fg-muted">{row.whatWentWrong}</div>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}

export function EvalScreen() {
  const [tab, setTab] = useState<CaseTabId>("losses");

  if (!resultsAreReal()) {
    return (
      <ErrorState
        title="The evaluation has not been run on this commit"
        detail="npm run eval writes src/eval/results/latest.json, and this page renders that file and nothing else. Until the run happens there is nothing honest to show, so it shows nothing."
        diagnostic="src/eval/results/latest.json schema 0"
      />
    );
  }

  const r = RESULTS;
  const rows = casesFor(tab);
  const m3 = metricById("M3");
  const m3Label = metricById("M3L");

  const targetColumns: readonly Column<TargetJson>[] = [
    { id: "quantity", header: "Quantity", cell: (t) => t.quantity },
    { id: "band", header: "Registered band", cell: (t) => t.band, engineValue: (t) => t.band },
    {
      id: "observed",
      header: "Observed",
      cell: (t) => t.observed,
      engineValue: (t) => t.observed,
    },
    {
      id: "status",
      header: "Result",
      cell: (t) => <Badge tone={targetTone(t.status)}>{t.status}</Badge>,
    },
    { id: "note", header: "Why the band is there", cell: (t) => t.note },
  ];

  const causeColumns: readonly Column<ByCauseJson>[] = [
    { id: "label", header: "Hidden cause", cell: (c) => c.label },
    {
      id: "items",
      header: "Items",
      align: "right",
      numeric: true,
      cell: (c) => c.items,
      engineValue: (c) => c.items,
    },
    {
      id: "correct",
      header: "Correct",
      align: "right",
      numeric: true,
      cell: (c) => c.accuracyText,
      engineValue: (c) => c.accuracyText,
    },
    {
      id: "labelOnly",
      header: "Right mechanism, wrong entity",
      align: "right",
      numeric: true,
      cell: (c) => c.labelOnly,
      engineValue: (c) => c.labelOnly,
    },
    {
      id: "abstained",
      header: "Abstained",
      align: "right",
      numeric: true,
      cell: (c) => c.abstained,
      engineValue: (c) => c.abstained,
    },
    {
      id: "harmful",
      header: "Confidently wrong",
      align: "right",
      numeric: true,
      cell: (c) => c.harmful,
      engineValue: (c) => c.harmful,
    },
    {
      id: "nameable",
      header: "In vocabulary",
      cell: (c) => (c.nameable ? "yes" : "no — unwinnable"),
    },
  ];

  const lossIndexColumns: readonly Column<LossIndexJson>[] = [
    {
      id: "seed",
      header: "Seed",
      cell: (l) => (l.hasCard ? <a className="underline decoration-dotted" href={l.permalink}>{l.seed}</a> : l.seed),
      engineValue: (l) => l.seed,
    },
    { id: "claim", header: "Claim", cell: (l) => l.claimId },
    { id: "truth", header: "Hidden truth", cell: (l) => l.truthLabel },
    { id: "answer", header: "What the engine said", cell: (l) => l.top1Title },
    {
      id: "confidence",
      header: "Confidence",
      align: "right",
      numeric: true,
      cell: (l) => l.confidenceText,
      engineValue: (l) => l.confidenceText,
    },
    {
      id: "verdict",
      header: "Verdict",
      cell: (l) => (l.harmful ? <Badge tone="late">Confident and wrong</Badge> : l.verdictLabel),
    },
  ];

  const corpusRows: readonly KeyValueRow[] = [
    {
      key: "seeds",
      label: "Sealed seeds",
      value: `${r.corpus.seedFirst} to ${r.corpus.seedLast}`,
      engineValue: r.corpus.worlds,
    },
    {
      key: "worlds",
      label: "Worlds",
      value: r.corpus.worlds,
      note: "One world per seed. No seed is dropped, re-rolled or excluded.",
      engineValue: r.corpus.worlds,
    },
    {
      key: "items",
      label: "Denial-attribution items",
      value: r.corpus.items,
      note: "One per denied claim. A world with no denial contributes exactly one item, on which there is nothing to attribute.",
      engineValue: r.corpus.items,
    },
    {
      key: "unwinnable",
      label: "Items no answer could get right",
      value: r.corpus.unwinnableItems,
      note: "The true cause has no family in the engine vocabulary. Abstaining is the only good answer.",
      engineValue: r.corpus.unwinnableItems,
    },
    {
      key: "conjunctive",
      label: "Conjunctive worlds",
      value: r.corpus.conjunctiveWorlds,
      note: "Two independent true causes. Both must reach the top three for full credit.",
      engineValue: r.corpus.conjunctiveWorlds,
    },
    {
      key: "noDenial",
      label: "Worlds that never produced a denial",
      value: r.corpus.noDenialWorlds,
      note: "An application that stopped moving and said nothing. Counted in every denominator.",
      engineValue: r.corpus.noDenialWorlds,
    },
    {
      key: "twins",
      label: "Observation groups",
      value: `${r.corpus.twinGroups} groups, ${r.corpus.twinGroupsWithMultipleTruths} of them holding two or more different truths`,
      note: "Worlds whose observed evidence hashes identically once evidence ids are excluded. The Vitest suite asserts the second number is at least eight BEFORE it asserts the engine answers identically inside each group.",
      engineValue: r.corpus.twinGroups,
    },
    {
      key: "bootstrap",
      label: "Bootstrap",
      value: `${r.corpus.bootstrapResamples} resamples, seed ${r.corpus.bootstrapSeed}`,
      note: "Clusters and resampling unit are both the world.",
      engineValue: r.corpus.bootstrapResamples,
    },
  ];

  return (
    <div className="space-y-8">
      <SectionHeader
        eyebrow="Method"
        title={r.title}
        description="Pre-registered, sealed, and reported with the losses first. The targets on this page were written down before the reasoner existed, and nothing below has been tuned to hit them."
      />

      <StatTileGrid>
        <MetricTile metric={metricById("M1")} />
        <MetricTile metric={metricById("M2")} />
        <MetricTile metric={metricById("M3")} />
        <MetricTile metric={metricById("M4")} />
      </StatTileGrid>

      <Callout tone="info" title="Read the harm rate first">
        Accuracy is the number a demo shows. The harm rate is the number an operator lives with:
        how often the product asserts a mechanism at seventy percent or more and is wrong. An
        abstention is never counted as harm, and always counted in the denominator.
      </Callout>

      <Card>
        <CardHeader>
          <SectionHeader
            level={2}
            title="Against two baselines, on the same items"
            description="B1 is the strawman: the denial code as a lookup key. The visible headroom above it is the claim; the visible headroom above Panelist is the honesty."
          />
        </CardHeader>
        <CardBody>
          <div className="space-y-4">
            {m3 === null ? null : (
              <BaselineBar
                label="Panelist — top-1, mechanism and entity"
                metric={m3}
                tone="accent"
              />
            )}
            {m3Label === null ? null : (
              <BaselineBar
                label="Panelist — top-1, label only"
                metric={m3Label}
                tone="accent"
              />
            )}
            {r.baselines.map((b) => (
              <div key={b.id} className="space-y-2">
                <BaselineBar label={`${b.label} — top-1`} metric={b.top1} tone="neutral" />
                <div className="text-2xs text-fg-faint">{b.description}</div>
                <div className="text-2xs text-fg-muted">
                  Harm rate: <span data-engine-value={b.harm.intervalText}>{b.harm.intervalText}</span>
                  {" — "}
                  {b.harm.definition}
                </div>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <SectionHeader
            level={2}
            title="Pre-registered targets"
            description="Registered before the first line of engine code. A miss is disclosed here, dated, and left alone."
          />
        </CardHeader>
        <CardBody>
          <div className="space-y-3">
            <DataTable
              columns={targetColumns}
              rows={r.targets}
              rowKey={(t) => t.id}
              caption="Pre-registered target bands and what the sealed run produced."
            />
            <Callout tone="warn" title="Reading the misses">
              {r.targetsNote}
            </Callout>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <SectionHeader
            level={2}
            title={tab === "losses" ? "Losses" : tab === "wins" ? "Wins" : "Abstentions"}
            description="Every row shows the evidence the operator had, the ranked hypotheses the engine produced, and the hidden truth."
            actions={
              <div className="flex flex-wrap gap-1">
                {CASE_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    aria-pressed={t.id === tab}
                    className={
                      t.id === tab
                        ? "rounded-md bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent ring-1 ring-accent-line"
                        : "rounded-md px-2.5 py-1 text-xs font-medium text-fg-muted ring-1 ring-border"
                    }
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            }
          />
        </CardHeader>
        <CardBody>
          <div className="space-y-3">
            <div className="text-xs text-fg-muted" data-engine-value={shownCountFor(tab)}>
              Showing {rows.length} detailed of {shownCountFor(tab)} in this category.
            </div>
            {tab === "losses" && r.lossIndex.length > 0 ? (
              <DataTable
                columns={lossIndexColumns}
                rows={r.lossIndex}
                rowKey={(l) => `${String(l.seed)}-${l.claimId}`}
                dense
                caption="Every loss in the sealed corpus, by seed. The cards below carry the full evidence for the worst of them."
              />
            ) : null}
            {rows.length === 0 ? (
              <EmptyState
                title="Nothing in this tab"
                description="No item in the sealed corpus fell into this category."
              />
            ) : (
              rows.map((row) => <CaseCard key={row.id} row={row} />)
            )}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <SectionHeader level={2} title="Where it fails, by hidden cause" />
        </CardHeader>
        <CardBody>
          <DataTable
            columns={causeColumns}
            rows={r.byCause}
            rowKey={(c) => c.cause}
            caption="Per-cause breakdown. Two causes have no family in the engine vocabulary at all."
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <SectionHeader level={2} title="The corpus" />
        </CardHeader>
        <CardBody>
          <KeyValueList rows={corpusRows} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <SectionHeader level={2} title="The scoring rules, frozen in code" />
        </CardHeader>
        <CardBody>
          <ul className="space-y-2">
            {r.scoringRules.map((rule, i) => (
              <li key={`rule-${String(i)}`} className="text-xs text-fg-muted">
                {rule}
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <SectionHeader level={2} title="What the build refuses to accept" />
        </CardHeader>
        <CardBody>
          <ul className="space-y-2">
            {r.ciAssertions.map((a, i) => (
              <li key={`ci-${String(i)}`} className="text-xs text-fg-muted">
                {a}
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      <Callout tone="warn" title={INDEPENDENCE_HEADING}>
        {r.independenceParagraph}
      </Callout>

      <Card>
        <CardHeader>
          <SectionHeader
            level={2}
            title="The targets precede the engine, and git says so"
            description={r.history.claim}
          />
        </CardHeader>
        <CardBody>
          <KeyValueList
            rows={[
              {
                key: "targets",
                label: "TARGETS.md committed",
                value: (
                  <a className="underline decoration-dotted" href={r.history.targetsUrl}>
                    {r.history.targetsSha.slice(0, 12)}
                  </a>
                ),
                note: r.history.targetsCommittedText,
              },
              {
                key: "engine",
                label: "First commit touching src/engine/",
                value: (
                  <a className="underline decoration-dotted" href={r.history.firstEngineUrl}>
                    {r.history.firstEngineSha.slice(0, 12)}
                  </a>
                ),
                note: r.history.firstEngineCommittedText,
              },
              {
                key: "reasoner",
                label: "First commit of the denial reasoner",
                value: (
                  <a className="underline decoration-dotted" href={r.history.firstReasonerUrl}>
                    {r.history.firstReasonerSha.slice(0, 12)}
                  </a>
                ),
                note: r.history.firstReasonerCommittedText,
              },
            ]}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <SectionHeader level={2} title="What this does not measure" />
        </CardHeader>
        <CardBody>
          <ul className="space-y-2">
            {r.whatThisDoesNotMeasure.map((line, i) => (
              <li key={`limit-${String(i)}`} className="text-xs text-fg-muted">
                {line}
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>
    </div>
  );
}
