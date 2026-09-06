"use client";

/**
 * The investigation workspace.
 *
 * `confirmedDefect === null` means SUSPECTED. It is rendered as "suspected", never as
 * "confirmed", because the difference between the two is a stored operator act and not a
 * threshold the engine crossed on its own.
 */
import { useState } from "react";
import {
  Badge,
  Callout,
  Card,
  DataTable,
  DayChip,
  EmptyState,
  KeyValueList,
  SectionHeader,
  Tabs,
  type Column,
} from "@/components/ui";
import { investigationsScreen, type InvestigationView } from "@/view/enrollment";
import type { TableRow } from "@/view/primitives";
import { useEnrollmentWorld } from "./useEnrollmentWorld";
import {
  Abstention,
  chip,
  CrossLinks,
  DiscriminatingList,
  EvidenceList,
  HypothesisCard,
} from "./parts";

function claimColumns(view: InvestigationView): readonly Column<TableRow>[] {
  return view.claims.columns.map((c) => ({
    id: c.key,
    header: c.label,
    align: c.align,
    numeric: c.numericLike,
    cell: (row: TableRow) => row.cells[c.key] ?? "",
    engineValue: (row: TableRow) => row.cells[c.key],
  }));
}

function Workspace({ view }: { readonly view: InvestigationView }) {
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <SectionHeader level={2} title={view.title} description={view.sharedTupleLabel} />
          <Badge tone={view.isConfirmed ? "ok" : "warn"} data-engine-value={view.defectLabel}>
            {view.defectLabel}
          </Badge>
        </div>
        <KeyValueList
          className="mt-3"
          dense
          rows={[
            {
              key: "opened",
              label: "Opened",
              value: <DayChip day={chip(view.openedOn)} size="sm" />,
              engineValue: view.openedOn.iso,
            },
            {
              key: "claims",
              label: "Claims covered",
              value: view.claimCountLabel,
              engineValue: view.claimCountLabel,
            },
            {
              key: "risk",
              label: "Billed and unpaid",
              value: view.amountAtRisk,
              engineValue: view.amountAtRisk,
              note: "counted once across the whole investigation, never per claim as well",
            },
            {
              key: "resolution",
              label: "Resolution",
              value: view.resolutionLabel ?? "Open",
            },
          ]}
        />
      </Card>

      <Callout
        title={view.isConfirmed ? "Confirmed shared defect" : "Suspected common cause"}
        tone={view.isConfirmed ? "ok" : "warn"}
      >
        {view.confirmationRequirement}
      </Callout>

      {view.insufficientEvidence && view.insufficientEvidenceReason !== null ? (
        <Abstention reason={view.insufficientEvidenceReason} />
      ) : null}

      <Card padding="none">
        <DataTable
          columns={claimColumns(view)}
          rows={view.claims.rows}
          rowKey={(r) => r.id}
          caption="Claims covered by this investigation"
          empty={<EmptyState title={view.claims.emptyMessage} compact />}
        />
      </Card>

      <SectionHeader
        level={2}
        title="Competing explanations, all still standing"
        description="Ruling one out is an operator act with a reason on the record. Nothing here is discarded quietly."
      />
      <div className="grid grid-cols-1 gap-3">
        {view.hypotheses.map((h) => (
          <HypothesisCard key={h.hypothesisId} card={h} index={h.rank} />
        ))}
      </div>

      <SectionHeader level={2} title="The question that would separate them" />
      <DiscriminatingList probes={view.discriminating} />

      <SectionHeader level={2} title="Evidence gathered" />
      <EvidenceList items={view.evidence} />
    </div>
  );
}

export function InvestigationsScreen() {
  const state = useEnrollmentWorld();
  const screen = investigationsScreen(state);
  const views = screen.body ?? [];
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = views.find((v) => v.investigationId === (activeId ?? views[0]?.investigationId));

  return (
    <>
      <SectionHeader
        level={1}
        eyebrow="Enrollment & denials"
        title={screen.header.title}
        description={screen.header.subtitle ?? undefined}
        actions={<CrossLinks current="/enrollment/investigations" />}
      />

      <Callout title="Opening one asserts nothing." tone="info">
        An investigation records what you believe you are looking at. It contacts no payer,
        changes no payer record, and does not claim a cause. Splitting one preserves every claim
        exactly: none lost, none counted twice.
      </Callout>

      {views.length === 0 || active === undefined ? (
        <EmptyState
          title={screen.empty?.title ?? "No investigation open"}
          description={screen.empty?.body ?? undefined}
        />
      ) : (
        <>
          <Tabs
            items={views.map((v) => ({
              id: v.investigationId,
              label: v.title,
              count: v.claimCountLabel,
            }))}
            activeId={active.investigationId}
            onChange={setActiveId}
            ariaLabel="Investigations"
          />
          <Workspace view={active} />
        </>
      )}
    </>
  );
}
