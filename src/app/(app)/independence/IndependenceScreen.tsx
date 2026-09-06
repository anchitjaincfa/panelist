"use client";

/**
 * The Independence Analyzer.
 *
 * Composition only: every string on this screen was formatted in `engine/` and shaped in
 * `view/`. There is no arithmetic here and no styling invented here.
 *
 * Provenance lives on INPUTS. The assumptions drawer carries badge, citation and last-verified
 * date on every row; an output number carries at most one quiet marker meaning "this depends
 * on an assumption you can edit", and that marker opens the drawer.
 */

import { useMemo, useState } from "react";
import { useWorld } from "../WorldProvider";
import {
  Badge,
  Callout,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  Drawer,
  KeyValueList,
  ProvenanceBadge,
  SectionHeader,
  StatTile,
  StatTileGrid,
  type Column,
  type KeyValueRow,
} from "@/components/ui";
import {
  independenceModel,
  type AssumptionRowModel,
  type ExitCostRowModel,
  type PlatformCardModel,
  type ScenarioRankRowModel,
} from "@/view/independence";
import type { TableRow } from "@/view/primitives";

function tableColumns(
  columns: readonly { readonly key: string; readonly label: string; readonly align: "left" | "right"; readonly numericLike: boolean }[]
): readonly Column<TableRow>[] {
  return columns.map((c) => ({
    id: c.key,
    header: c.label,
    align: c.align,
    numeric: c.numericLike,
    cell: (row: TableRow) => row.cells[c.key] ?? "unknown",
    engineValue: (row: TableRow) => row.cells[c.key],
  }));
}

export function IndependenceScreen() {
  const { state } = useWorld();
  const model = useMemo(() => independenceModel(state), [state]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const be = model.breakEven;
  const ramp = model.ramp;

  const openDrawer = () => setDrawerOpen(true);
  const closeDrawer = () => setDrawerOpen(false);

  const inputRows: readonly KeyValueRow[] = [
    { key: "ownRate", label: "Your rate, 90837", value: be.ownRateLabel, engineValue: be.ownRateLabel },
    { key: "ownFixed", label: "Your fixed cost", value: be.ownFixedCostLabel, engineValue: be.ownFixedCostLabel },
    { key: "platformRate", label: "Platform rate, 90837", value: be.platformRateLabel, engineValue: be.platformRateLabel },
    { key: "platformFee", label: "Platform fee", value: be.platformFeeLabel, engineValue: be.platformFeeLabel },
  ];

  return (
    <>
      <SectionHeader
        level={1}
        eyebrow="Decide"
        title="Hold your own contract, or join a platform"
        description="A managed platform holds the payer contract under its own tax ID and bills through its group NPI, so leaving is not only a pay cut in reverse. This compares the two on money, on the wait, and on what you would be walking away from."
        actions={
          <button
            type="button"
            onClick={openDrawer}
            className="rounded-md bg-surface-2 px-3 py-1.5 text-xs font-medium text-fg ring-1 ring-border transition-colors hover:bg-surface-3"
          >
            Assumptions
          </button>
        }
      />

      <StatTileGrid>
        {model.tiles.map((t) => (
          <StatTile
            key={t.label}
            label={t.label}
            value={t.value}
            detail={t.caption ?? undefined}
            tone={t.tone === "info" ? "info" : t.tone === "warn" ? "warn" : "neutral"}
            hint={t.dependsOnAssumption ? "Depends on an assumption you can edit." : undefined}
            data-engine-value={t.value}
          />
        ))}
      </StatTileGrid>

      <Card>
        <SectionHeader
          level={2}
          title="Break-even session volume"
          description={`A per-month figure becomes a per-week figure at ${be.weeksPerMonthLabel} weeks per month. Break-even rounds up: a fraction of a session clears nothing.`}
          actions={
            <button
              type="button"
              onClick={openDrawer}
              className="text-2xs font-medium uppercase text-fg-faint underline underline-offset-2 transition-colors hover:text-fg"
            >
              Depends on assumptions
            </button>
          }
        />
        <p
          className="mt-3 max-w-prose text-[0.9375rem] leading-relaxed text-fg"
          data-engine-value={be.sensitivityStatement}
        >
          {be.sensitivityStatement}
        </p>
        {be.whyNotComputable ? (
          <Callout tone="warn" className="mt-3" compact>
            {be.whyNotComputable}
          </Callout>
        ) : null}
        <div className="mt-4">
          <KeyValueList rows={inputRows} dense />
        </div>
        <p className="mt-3 text-2xs text-fg-faint">
          Every figure above is an input with a cited default, not a claim about any company.
          Change one and every number on this page changes with it.
        </p>
      </Card>

      <Card padding="none">
        <CardHeader>
          <div className="min-w-0">
            <h2 className="text-[0.9375rem] font-semibold tracking-[-0.006em] text-fg">
              The ramp
            </h2>
            <p className="mt-1 max-w-prose text-[0.8125rem] leading-relaxed text-fg-muted">
              Your own contract earns nothing until it is effective, while its fixed cost runs
              from month one. Over a short enough horizon that reverses the monthly answer, so
              the horizon and the discount are shown rather than folded in.
            </p>
          </div>
        </CardHeader>
        <CardBody>
          <KeyValueList
            dense
            rows={[
              { key: "lag", label: "Wait before you are paid", value: ramp.startLagLabel, engineValue: ramp.startLagLabel },
              { key: "horizon", label: "Horizon", value: ramp.horizonLabel, engineValue: ramp.horizonLabel },
              { key: "discount", label: "Discount", value: ramp.discountRateLabel, engineValue: ramp.discountRateLabel },
              { key: "volume", label: "Volume assumed", value: ramp.volumeAssumptionLabel },
            ]}
          />
          <p
            className="mt-3 max-w-prose text-[0.8125rem] leading-relaxed text-fg"
            data-engine-value={model.rampSensitivity}
          >
            {model.rampSensitivity}
          </p>
        </CardBody>
        <DataTable
          columns={tableColumns(ramp.table.columns)}
          rows={ramp.table.rows}
          rowKey={(r) => r.id}
          dense
          caption="Cumulative net over the horizon, month by month"
        />
      </Card>

      <Card padding="none">
        <CardHeader>
          <div className="min-w-0">
            <h2 className="text-[0.9375rem] font-semibold tracking-[-0.006em] text-fg">
              What leaving would cost
            </h2>
            <p className="mt-1 max-w-prose text-[0.8125rem] leading-relaxed text-fg-muted">
              {model.exitCost.summary}
            </p>
          </div>
        </CardHeader>
        <DataTable
          columns={tableColumns(model.exitCostTable.columns)}
          rows={model.exitCostTable.rows}
          rowKey={(r) => r.id}
          dense
          caption="Contracts by whose tax ID holds them"
        />
        <CardBody>
          <Callout tone="warn" title="What is not knowable from here">
            {model.exitCost.unknownsNotice}
          </Callout>
          <ul className="mt-3 space-y-1.5">
            {model.exitCost.rows
              .filter((r: ExitCostRowModel) => r.heldByPlatform)
              .map((r: ExitCostRowModel) => (
                <li key={r.payerLabel} className="text-[0.8125rem] leading-relaxed text-fg-muted">
                  <span className="font-medium text-fg">{r.payerLabel}</span>
                  {" — "}
                  {r.whatIsUnknown}
                </li>
              ))}
          </ul>
        </CardBody>
      </Card>

      <Card>
        <SectionHeader
          level={2}
          title="The platforms, and where each figure came from"
          description="Word marks only. Each rate below is a crowd-sourced default for a model you control."
        />
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          {model.platforms.map((p: PlatformCardModel) => (
            <div key={p.platformKey} className="rounded-md bg-surface-2/50 p-3 ring-1 ring-border">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[0.8125rem] font-semibold text-fg">{p.displayName}</span>
                <Badge tone="neutral" size="sm">{`Tier ${p.tier}`}</Badge>
              </div>
              <dl className="mt-2 space-y-1 text-xs text-fg-muted">
                <div className="flex items-baseline justify-between gap-3">
                  <dt>90837</dt>
                  <dd data-engine-value={p.rate90837.value} className="font-medium text-fg [font-variant-numeric:tabular-nums]">
                    {p.rate90837.value}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt>Fee per month</dt>
                  <dd data-engine-value={p.monthlyFee.value} className="font-medium text-fg [font-variant-numeric:tabular-nums]">
                    {p.monthlyFee.value}
                  </dd>
                </div>
              </dl>
              <div className="mt-2">
                <ProvenanceBadge
                  provenance={p.rate90837.provenance.kind}
                  lastVerified={p.rate90837.provenance.lastVerified}
                />
              </div>
              {p.quote ? (
                <blockquote className="mt-2 border-l-2 border-l-border pl-2 text-xs leading-relaxed text-fg-muted">
                  <span>{`"${p.quote}"`}</span>
                  <footer className="mt-1 text-2xs text-fg-faint">
                    {p.displayName}
                    {", retrieved "}
                    {p.retrievedOn}
                    {" — "}
                    <a className="underline underline-offset-2" href={p.quoteSource ?? "#"}>
                      source
                    </a>
                  </footer>
                </blockquote>
              ) : null}
            </div>
          ))}
        </div>

        <div className="mt-4 border-t border-border pt-3">
          <h3 className="text-2xs font-medium uppercase text-fg-faint">Reported elsewhere</h3>
          <ul className="mt-1.5 space-y-1">
            {model.reported.map((line) => (
              <li key={line} className="text-xs leading-relaxed text-fg-muted">
                {line}
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-2xs text-fg-faint">
            Attributed to the publication named. Panelist does not adopt these as its own
            assertions and none of them feeds a calculation on this page.
          </p>
        </div>

        <div className="mt-4 border-t border-border pt-3">
          <h3 className="text-2xs font-medium uppercase text-fg-faint">Practitioner reports</h3>
          <ul className="mt-1.5 space-y-1">
            {model.practitionerThemes.map((line) => (
              <li key={line} className="text-xs leading-relaxed text-fg-muted">
                {line}
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-2xs text-fg-faint">{model.practitionerNotice}</p>
        </div>
      </Card>

      <Card padding="none">
        <CardHeader>
          <div className="min-w-0">
            <h2 className="text-[0.9375rem] font-semibold tracking-[-0.006em] text-fg">
              Which panel to chase first
            </h2>
            <p className="mt-1 max-w-prose text-[0.8125rem] leading-relaxed text-fg-muted">
              {model.ranking.caution}
            </p>
          </div>
        </CardHeader>
        <DataTable
          columns={rankingColumns}
          rows={model.ranking.rows}
          rowKey={(r) => r.scenarioKey}
          dense
          caption="Payers ranked on computable criteria"
        />
        <CardBody>
          <DataTable
            columns={tableColumns(model.ranking.weights.columns)}
            rows={model.ranking.weights.rows}
            rowKey={(r) => r.id}
            dense
            caption="Criteria and weights"
          />
        </CardBody>
      </Card>

      <p className="text-2xs leading-relaxed text-fg-faint">
        {model.notAffiliatedNotice}
        {" "}
        <a className="underline underline-offset-2" href="/methodology">
          How these figures are sourced
        </a>
        .
      </p>

      <Drawer
        open={drawerOpen}
        onClose={closeDrawer}
        title="Assumptions"
        description="Every input, where it came from, and when it was last checked."
        width="lg"
      >
        <p className="text-xs leading-relaxed text-fg-muted">{model.assumptions.unknownNotice}</p>
        <div className="mt-4 space-y-3">
          {model.assumptions.rows.map((row: AssumptionRowModel) => (
            <div key={row.key} className="rounded-md bg-surface-2/50 p-3 ring-1 ring-border">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-[0.8125rem] font-medium text-fg">{row.label}</span>
                <span
                  data-engine-value={row.displayValue}
                  className="text-[0.8125rem] font-semibold text-fg [font-variant-numeric:tabular-nums]"
                >
                  {row.displayValue}
                </span>
              </div>
              {row.citation ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <ProvenanceBadge
                    provenance={row.citation.provenance}
                    lastVerified={row.citation.lastVerified}
                  />
                  {row.citation.source.length > 0 ? (
                    <a
                      className="text-2xs text-fg-faint underline underline-offset-2"
                      href={row.citation.source}
                    >
                      source
                    </a>
                  ) : null}
                  {row.isUnknown ? <Badge tone="warn" size="sm">unknown</Badge> : null}
                  {row.isUserSet ? <Badge tone="accent" size="sm">your input</Badge> : null}
                </div>
              ) : null}
              {row.citation?.note ? (
                <p className="mt-1.5 text-2xs leading-relaxed text-fg-faint">{row.citation.note}</p>
              ) : null}
            </div>
          ))}
        </div>
      </Drawer>
    </>
  );
}

const rankingColumns: readonly Column<ScenarioRankRowModel>[] = [
  {
    id: "rank",
    header: "#",
    numeric: true,
    width: "1%",
    cell: (r) => String(r.rank),
    engineValue: (r) => r.rank,
  },
  { id: "label", header: "Payer", cell: (r) => r.label },
  {
    id: "score",
    header: "Score",
    numeric: true,
    cell: (r) => r.scoreLabel,
    engineValue: (r) => r.scoreLabel,
  },
  {
    id: "time",
    header: "Days to a decision",
    cell: (r) => r.perDimension["time_to_first_dollar"] ?? "unknown",
    engineValue: (r) => r.perDimension["time_to_first_dollar"],
  },
  {
    id: "effort",
    header: "Application effort",
    cell: (r) => r.perDimension["admin_burden"] ?? "unknown",
  },
  {
    id: "filing",
    header: "Filing deadline",
    cell: (r) => r.perDimension["client_continuity_risk"] ?? "unknown",
  },
  {
    id: "retro",
    header: "Retroactive billing",
    cell: (r) => r.perDimension["rate_control"] ?? "unknown",
  },
  {
    id: "rate",
    header: "Statutory rate",
    cell: (r) => r.perDimension["net_income"] ?? "unknown",
  },
];
