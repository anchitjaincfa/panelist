"use client";

/**
 * Group & roster.
 *
 * Composition only: every string on this page was produced by `engine/roster.ts` and shaped by
 * `view/roster.ts`. There is no arithmetic here, no date handling, and no styling that is not
 * a `components/ui` primitive.
 */

import { useState } from "react";
import Link from "next/link";
import {
  Badge,
  Callout,
  Card,
  DataTable,
  DayChip,
  EmptyState,
  KeyValueList,
  MoneyText,
  SectionHeader,
  StatTile,
  StatTileGrid,
  Tabs,
  type Column,
  type TabItem,
} from "@/components/ui";
import {
  defaultRosterScenarioId,
  rosterWorkspaceForScenario,
  type MemberLinkageRowModel,
  type PathComparisonModel,
  type PathSideModel,
  type PathStepModel,
  type RosterSubmissionRowModel,
  type RosterWorkspace,
} from "@/view/roster";
import type { Day, TableModel, TableRow, Tone as ViewTone } from "@/view/primitives";
import type { Tone } from "@/components/ui";

type TabId = "roster" | "paths" | "submissions" | "approvals";

const TAB_ITEMS: readonly TabItem[] = [
  { id: "roster", label: "Roster" },
  { id: "paths", label: "Delegated or not" },
  { id: "submissions", label: "Roster files" },
  { id: "approvals", label: "Approvals" },
];

function dayText(d: Day | null, fallback: string): string {
  return d === null ? fallback : d.display;
}

/** `view/primitives` carries a fourth tone, "none", which the chip palette does not have. */
function chipTone(t: ViewTone): Tone {
  return t === "none" ? "neutral" : t;
}

function DayCell({ day, fallback }: { readonly day: Day | null; readonly fallback: string }) {
  if (day === null) return <span className="text-fg-faint">{fallback}</span>;
  return <DayChip day={{ iso: day.iso, display: day.display, tone: chipTone(day.tone) }} size="sm" />;
}

/** A `TableModel` is already in final order; DataTable never sorts. */
function tableColumns(model: TableModel): readonly Column<TableRow>[] {
  return model.columns.map((c) => ({
    id: c.key,
    header: c.label,
    align: c.align,
    numeric: c.numericLike,
    cell: (row: TableRow) => row.cells[c.key] ?? "",
    engineValue: (row: TableRow) => row.cells[c.key],
  }));
}

/* ────────────────────────────── roster tab ────────────────────────────── */

function LinkageRow({ row }: { readonly row: MemberLinkageRowModel }) {
  return (
    <div className="border-t border-border py-2.5 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[0.8125rem] font-medium text-fg">{row.payerLabel}</span>
        <Badge tone={row.claimsDenyToday ? "late" : "ok"} size="sm" dot>
          {row.stateLabel}
        </Badge>
        <Badge tone={row.delegatedLabel === "Delegated" ? "ok" : "neutral"} size="sm">
          {row.delegatedLabel}
        </Badge>
        <span className="text-2xs text-fg-faint">{row.productLabel}</span>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-fg-muted">{row.note}</p>
      <div className="mt-1.5 flex flex-wrap gap-3 text-2xs text-fg-faint">
        <span>Effective {dayText(row.effectiveFrom, "not effective")}</span>
        <span>Roster sent {dayText(row.rosterSubmittedOn, "never")}</span>
        <span>Roster loaded {dayText(row.rosterLoadedOn, "not loaded")}</span>
      </div>
    </div>
  );
}

function RosterTab({ workspace }: { readonly workspace: RosterWorkspace }) {
  const group = workspace.group;
  if (group === null) {
    return (
      <>
        <Callout title="No group in this scenario" tone="info">
          {workspace.emptyMessage}
        </Callout>
        <Card>
          <KeyValueList
            rows={[
              {
                key: "nppes",
                label: "Why this is hard",
                value: "NPPES keeps no roster.",
                note: "Individual-to-group linkage is established separately at every payer.",
              },
            ]}
          />
        </Card>
      </>
    );
  }

  return (
    <>
      <StatTileGrid>
        {group.tiles.map((t) => (
          <StatTile
            key={t.label}
            label={t.label}
            value={t.value}
            detail={t.caption ?? undefined}
            tone={t.tone === "info" ? "info" : t.tone}
            data-engine-value={t.value}
          />
        ))}
      </StatTileGrid>

      <Card>
        <SectionHeader
          level={2}
          title={group.nameLabel}
          description={`Type-2 NPI billed under ${group.tinLabel}. ${group.memberCountLabel} on the roster.`}
        />
        <KeyValueList
          rows={[
            { key: "tin", label: "Tax ID (EIN)", value: group.tinLabel, engineValue: group.tinLabel },
            {
              key: "locations",
              label: "Service locations",
              value: group.locationLabels.length === 0 ? "none recorded" : group.locationLabels.join(" · "),
              note: "A service location is part of the enrollment key, not a detail.",
            },
            {
              key: "members",
              label: "On the roster",
              value: group.memberCountLabel,
              engineValue: group.memberCountLabel,
            },
          ]}
        />
      </Card>

      <Callout title="Group membership is not linkage" tone="warn">
        {group.nppesNote}
      </Callout>

      <Card padding="tight">
        <DataTable
          caption="Roster membership and per-payer linkage"
          rowKey={(r) => r.id}
          rows={group.membersTable.rows}
          columns={tableColumns(group.membersTable)}
          empty={<EmptyState title="Nobody is on this roster yet" />}
        />
      </Card>

      {group.members.map((m) => (
        <Card key={m.providerId}>
          <SectionHeader
            level={3}
            title={m.nameLabel}
            description={`${m.licenseTypeLabel} · Type-1 NPI ${m.npiLabel} · ${m.summaryLabel}`}
          />
          <div className="mt-1">
            {m.linkages.map((l) => (
              <LinkageRow key={l.key} row={l} />
            ))}
          </div>
        </Card>
      ))}
    </>
  );
}

/* ────────────────────────────── paths tab ────────────────────────────── */

function PathStep({ step }: { readonly step: PathStepModel }) {
  return (
    <li className="border-l-2 border-border pl-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-[0.8125rem] font-medium text-fg">{step.label}</span>
        <Badge tone={step.isWait ? "warn" : "neutral"} size="sm">
          {step.daysLabel}
        </Badge>
        <span className="text-2xs uppercase text-fg-faint">{step.ownerLabel}</span>
      </div>
      <p className="mt-0.5 text-xs leading-relaxed text-fg-muted">{step.detail}</p>
    </li>
  );
}

function PathSide({ side, tone }: { readonly side: PathSideModel; readonly tone: "ok" | "late" }) {
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="text-[0.9375rem] font-semibold tracking-[-0.006em] text-fg">{side.title}</h4>
        <Badge tone={tone} data-engine-value={side.engineValue}>
          {side.p50Label}
        </Badge>
      </div>
      <p className="mt-1 text-[0.8125rem] leading-relaxed text-fg-muted">{side.headline}</p>
      <ol className="mt-3 space-y-2.5">
        {side.steps.map((s) => (
          <PathStep key={s.id} step={s} />
        ))}
      </ol>
      <p className="mt-3 text-2xs text-fg-faint">
        Typical {side.p50Label}; {side.p90Label} at the 90th percentile.
      </p>
    </Card>
  );
}

function PathCard({ path }: { readonly path: PathComparisonModel }) {
  return (
    <section className="space-y-3">
      <SectionHeader
        level={3}
        eyebrow={path.isReal ? "Real payer" : "Fictional plan"}
        title={path.payerLabel}
        description={path.archetypeLabel}
      />
      <Callout tone={path.delegationAvailable ? "info" : "warn"} compact>
        {path.verdict}
      </Callout>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <PathSide side={path.delegated} tone="ok" />
        <PathSide side={path.nonDelegated} tone="late" />
      </div>
      <p className="text-[0.8125rem] text-fg-muted">
        Not delegating costs{" "}
        <strong className="font-semibold text-fg" data-engine-value={path.extraP50EngineValue}>
          {path.extraP50Label}
        </strong>{" "}
        more per clinician at the median, and {path.extraP90Label} more at the 90th percentile.
      </p>
    </section>
  );
}

function PathsTab({ workspace }: { readonly workspace: RosterWorkspace }) {
  return (
    <>
      <Callout title="This is the whole distinction" tone="warn">
        {workspace.delegation.nonDelegatedWarning}
      </Callout>

      {workspace.delegation.rows.length > 0 ? (
        <Card padding="tight">
          <DataTable
            caption="Delegation status by payer and product"
            rowKey={(r) => r.id}
            rows={workspace.delegation.table.rows}
            columns={tableColumns(workspace.delegation.table)}
          />
        </Card>
      ) : null}

      {workspace.delegation.rows.map((r) => (
        <Callout key={r.key} tone={r.delegated === true ? "ok" : r.isKnown ? "warn" : "neutral"} compact>
          <strong className="font-semibold">{r.payerLabel}:</strong> {r.whatItMeans}
        </Callout>
      ))}

      <div className="space-y-8">
        {workspace.delegation.paths.map((p) => (
          <PathCard key={p.payerId} path={p} />
        ))}
      </div>
    </>
  );
}

/* ────────────────────────────── submissions tab ────────────────────────────── */

const SUBMISSION_COLUMNS: readonly Column<RosterSubmissionRowModel>[] = [
  { id: "payer", header: "Payer", cell: (r) => r.payerLabel },
  { id: "state", header: "State", cell: (r) => <Badge tone={r.loadedOn === null ? "warn" : "ok"} size="sm">{r.stateLabel}</Badge> },
  { id: "clinicians", header: "On the file", numeric: true, cell: (r) => r.providerCountLabel, engineValue: (r) => r.providerCountLabel },
  { id: "submitted", header: "Submitted", cell: (r) => <DayCell day={r.submittedOn} fallback="unknown" /> },
  { id: "loaded", header: "Loaded", cell: (r) => <DayCell day={r.loadedOn} fallback="not loaded" /> },
  {
    id: "lag",
    header: "Submit to load",
    numeric: true,
    cell: (r) => (r.loadedOn === null ? r.daysWaitingLabel : r.loadLagLabel),
    engineValue: (r) => (r.loadedOn === null ? r.daysWaitingLabel : r.loadLagLabel),
  },
  {
    id: "bounced",
    header: "Bounced",
    cell: (r) => (r.rejectedProviderLabels.length === 0 ? "none" : r.rejectedProviderLabels.join(", ")),
  },
];

function SubmissionsTab({ workspace }: { readonly workspace: RosterWorkspace }) {
  const rows = workspace.submissions.rows;
  return (
    <>
      <StatTileGrid>
        <StatTile
          label="Charges denied CO-B7"
          value={<MoneyText value={workspace.deniedLabel} tone="late" />}
          detail="at this group's billing tax ID"
          data-engine-value={workspace.deniedEngineValue}
        />
        <StatTile
          label="Charges at risk"
          value={<MoneyText value={workspace.atRiskLabel} tone="warn" />}
          detail="dates of service with no active segment"
          data-engine-value={workspace.atRiskEngineValue}
        />
      </StatTileGrid>

      <Callout title="A denial code is not a cause" tone="info">
        {workspace.exposureNote}
      </Callout>

      <Card padding="tight">
        <DataTable
          caption="Roster files sent to payers"
          rowKey={(r) => r.rosterSubmissionId}
          rows={rows}
          columns={SUBMISSION_COLUMNS}
          empty={
            <EmptyState
              title="No roster file has been sent yet"
              description={workspace.submissions.lagExplanation}
            />
          }
        />
      </Card>

      {rows.map((r) => (
        <Callout key={r.rosterSubmissionId} tone={r.loadedOn === null ? "warn" : "neutral"} compact>
          <strong className="font-semibold">{r.payerLabel}:</strong> {r.loadLagNote}
        </Callout>
      ))}
    </>
  );
}

/* ────────────────────────────── approvals tab ────────────────────────────── */

function ApprovalsTab({ workspace }: { readonly workspace: RosterWorkspace }) {
  const gate = workspace.gate;
  return (
    <>
      <Callout title="Nothing here has been sent" tone="info">
        {gate.gateExplanation}
      </Callout>

      <SectionHeader
        level={2}
        title="Rules that fired"
        description="Each card records what the rule read, what it concluded, and the action it would propose. Proposing is a separate act; approving is another; submitting is the only one that does anything."
      />

      {gate.suggestions.length === 0 ? (
        <EmptyState
          title="No rule fired on this world"
          description="Nothing about this roster currently meets a rule's conditions."
        />
      ) : (
        <div className="space-y-3">
          {gate.suggestions.map((s) => (
            <Card key={s.key}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="text-[0.875rem] font-semibold text-fg">{s.ruleTitle}</h4>
                <Badge tone={s.alreadyProposed ? "neutral" : "accent"} size="sm">
                  {s.alreadyProposed ? "Already proposed" : "Not proposed"}
                </Badge>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-fg-muted">{s.ruleStatement}</p>
              <div className="mt-3 text-2xs uppercase text-fg-faint">Inputs it read</div>
              <ul className="mt-1 space-y-0.5 text-xs text-fg-muted">
                {s.inputs.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
              <div className="mt-3 text-2xs uppercase text-fg-faint">Output</div>
              <p className="mt-1 text-[0.8125rem] text-fg" data-engine-value={s.key}>
                {s.output}
              </p>
              <div className="mt-3 text-2xs uppercase text-fg-faint">Proposed action</div>
              <p className="mt-1 text-[0.8125rem] text-fg">{s.actionLabel}</p>
            </Card>
          ))}
        </div>
      )}

      <SectionHeader level={2} title="Approval queue" description="Pending decisions first." />
      {gate.pending.length === 0 && gate.decided.length === 0 && gate.submitted.length === 0 ? (
        <EmptyState
          title="Nothing is waiting on you"
          description="A suggestion becomes a proposal only when somebody proposes it."
        />
      ) : (
        <div className="space-y-3">
          {[...gate.pending, ...gate.decided, ...gate.submitted].map((p) => (
            <Card key={p.proposalId}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="text-[0.875rem] font-semibold text-fg">{p.title}</h4>
                <Badge tone={p.canSubmit ? "accent" : p.canApprove ? "warn" : "neutral"} size="sm">
                  {p.decisionLabel}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-fg-muted">{p.rationale}</p>
              <div className="mt-2">
                <DayCell day={p.proposedOn} fallback="unknown" />
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

/* ────────────────────────────── the screen ────────────────────────────── */

export function RosterScreen({ scenarioId }: { readonly scenarioId?: string | undefined }) {
  const id = scenarioId ?? defaultRosterScenarioId();
  const workspace = rosterWorkspaceForScenario(id);
  const [tab, setTab] = useState<TabId>("roster");

  if (workspace === null) {
    return (
      <EmptyState
        title="No such scenario"
        description="Pick one of the compiled-in demos instead."
        action={
          <Link href="/roster" className="text-accent">
            Back to the default roster
          </Link>
        }
      />
    );
  }

  return (
    <>
      <SectionHeader
        level={1}
        eyebrow="Get on panels"
        title={workspace.header.title}
        description={workspace.header.subtitle ?? undefined}
      />

      <Tabs
        items={TAB_ITEMS}
        activeId={tab}
        ariaLabel="Roster sections"
        onChange={(next) => {
          if (next === "roster" || next === "paths" || next === "submissions" || next === "approvals") {
            setTab(next);
          }
        }}
      />

      <div className="space-y-4">
        {tab === "roster" ? <RosterTab workspace={workspace} /> : null}
        {tab === "paths" ? <PathsTab workspace={workspace} /> : null}
        {tab === "submissions" ? <SubmissionsTab workspace={workspace} /> : null}
        {tab === "approvals" ? <ApprovalsTab workspace={workspace} /> : null}
      </div>

      <p className="text-2xs text-fg-faint">
        Scenario{" "}
        <span data-engine-value={workspace.scenarioId}>{workspace.scenarioId}</span>
        {" · "}
        {workspace.scenarioIds.map((s) => (
          <Link key={s} href={`/roster/${s}`} className="mr-2 text-accent hover:underline">
            {s}
          </Link>
        ))}
      </p>
    </>
  );
}
