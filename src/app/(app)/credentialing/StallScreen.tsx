"use client";

import { useMemo } from "react";

/**
 * Stalls, the follow-up agent and the panel-closure packet — one screen, because they are one
 * decision: this file is not moving, here is the message to send today, and here is the packet
 * if the reason turns out to be a panel nobody will admit is closed.
 */
import {
  Badge,
  Callout,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Column,
  DataTable,
  EmptyState,
  SectionHeader,
  StatTile,
  StatTileGrid,
} from "@/components/ui";
import type { StallReport } from "@/fixtures/credentialing/report";
import { credentialingReportFor } from "@/view/credentialing";
import { useWorld } from "../WorldProvider";
import { CredentialingNav, DayCell, DraftBlock, Prose, TONE_OF } from "./ui";

const STATUS_TONE = {
  done: "ok",
  due: "warn",
  missed: "late",
  upcoming: "neutral",
} as const;

const stallColumns: readonly Column<StallReport>[] = [
  { id: "payer", header: "Plan", cell: (r) => <span className="font-medium text-fg">{r.payerLabel}</span> },
  { id: "app", header: "File", cell: (r) => r.applicationId },
  { id: "stage", header: "Stuck in", cell: (r) => r.stageLabel, engineValue: (r) => r.stageKey },
  { id: "age", header: "For", numeric: true, cell: (r) => r.ageInStageLabel, engineValue: (r) => r.ageInStageLabel },
  { id: "p50", header: "Median", numeric: true, cell: (r) => r.stageP50Label, engineValue: (r) => r.stageP50Label },
  { id: "p90", header: "90th", numeric: true, cell: (r) => r.stageP90Label, engineValue: (r) => r.stageP90Label },
  {
    id: "mult",
    header: "Times median",
    numeric: true,
    cell: (r) => (
      <Badge tone={r.severity === "severe" ? "late" : "warn"} size="sm" data-engine-value={r.multipleOfMedianLabel}>
        {r.multipleOfMedianLabel}
      </Badge>
    ),
  },
  {
    id: "money",
    header: "Money waiting",
    numeric: true,
    cell: (r) => r.moneyWaitingLabel,
    engineValue: (r) => r.moneyWaitingEngineValue,
    headerHint: "Unpaid balance on claims already filed at that exact provider, plan, product, tax id and location.",
  },
  { id: "claims", header: "Claims", numeric: true, cell: (r) => r.claimsWaitingLabel, engineValue: (r) => r.claimsWaitingLabel },
  { id: "next", header: "Next contact", cell: (r) => <DayCell day={r.nextFollowUpOn} />, engineValue: (r) => r.nextFollowUpOn.iso },
];

export function StallScreen() {
  const { state } = useWorld();
  const report = useMemo(() => credentialingReportFor(state), [state]);

  const moneyTile = report.tiles.find((t) => t.key === "money_waiting") ?? null;
  const stalledTile = report.tiles.find((t) => t.key === "stalled") ?? null;

  return (
    <>
      <CredentialingNav />
      <SectionHeader
        level={1}
        eyebrow="Get on panels"
        title="Stalls and follow-up"
        description="A file sitting in one state three times longer than its median is the one worth a phone call today. Ranked by the money already filed and waiting behind it."
      />

      <StatTileGrid>
        {stalledTile === null ? null : (
          <StatTile
            label={stalledTile.label}
            value={stalledTile.value}
            detail={stalledTile.detail ?? undefined}
            tone={TONE_OF[stalledTile.tone]}
            data-engine-value={stalledTile.engineValue}
          />
        )}
        {moneyTile === null ? null : (
          <StatTile
            label={moneyTile.label}
            value={moneyTile.value}
            detail={moneyTile.detail ?? undefined}
            tone={TONE_OF[moneyTile.tone]}
            data-engine-value={moneyTile.engineValue}
          />
        )}
        <StatTile
          label="Follow-up plans running"
          value={String(report.followUps.length)}
          detail="one per submitted file"
          data-engine-value={report.followUps.length}
        />
        <StatTile
          label="Closure packets drafted"
          value={String(report.packets.length)}
          detail="on suspicion, never on a finding"
          data-engine-value={report.packets.length}
        />
      </StatTileGrid>

      {report.stalls.length === 0 ? (
        <EmptyState
          title="Nothing is past its published window"
          description="Every file is inside the window its plan publishes. That is not the same as moving."
        />
      ) : (
        <Card padding="none">
          <CardHeader>
            <SectionHeader level={3} title="Ranked by what is waiting behind them" />
          </CardHeader>
          <DataTable
            columns={stallColumns}
            rows={report.stalls}
            rowKey={(r) => r.applicationId}
            caption="Stalled applications ranked by money waiting"
            dense
          />
          <CardBody className="space-y-2">
            {report.stalls.map((s) => (
              <Prose key={`todo-${s.applicationId}`}>
                <span className="font-medium text-fg">{s.payerLabel}:</span> {s.whatToDo}
              </Prose>
            ))}
          </CardBody>
        </Card>
      )}

      <SectionHeader
        level={2}
        title="The follow-up agent"
        description="A cadence, a deterministic draft for each contact, and a log of the contacts you actually made."
      />

      <Callout tone="info" title="Who does the work">
        {report.notes.followUpOwnership}
      </Callout>

      {report.followUps.map((plan) => (
        <Card key={plan.applicationId} padding="none">
          <CardHeader>
            <SectionHeader level={3} title={plan.payerLabel} description={plan.referenceLabel} />
            <Badge tone="neutral" data-engine-value={plan.nextDueOn.iso}>
              next {plan.nextDueOn.display}
            </Badge>
          </CardHeader>
          <CardBody className="space-y-4">
            {plan.steps.map((s) => (
              <div key={s.stepKey} className="space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-[0.8125rem] font-semibold text-fg">
                    {s.dayLabel} · {s.channelLabel}
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge tone={STATUS_TONE[s.status]} size="sm" data-engine-value={s.status}>
                      {s.statusLabel}
                    </Badge>
                    <Badge tone="neutral" size="sm" data-engine-value={s.actionCostLabel}>
                      {s.actionCostLabel}
                    </Badge>
                    <DayCell day={s.dueOn} />
                  </span>
                </div>
                <p className="max-w-prose text-2xs text-fg-muted">{s.purpose}</p>
                <DraftBlock text={s.draftBody} />
              </div>
            ))}
          </CardBody>
          <CardFooter>
            <span className="block font-medium text-fg">Evidence log</span>
            {plan.log.length === 0 ? (
              <span>No contact has been logged against this file.</span>
            ) : (
              <ul className="mt-1 space-y-0.5">
                {plan.log.map((e) => (
                  <li key={e.entryKey} data-engine-value={e.onDay.iso}>
                    {e.dayLabel} · {e.onDay.display} · {e.channelLabel} — {e.note}
                  </li>
                ))}
              </ul>
            )}
          </CardFooter>
        </Card>
      ))}

      {report.packets.length === 0 ? (
        <>
          <SectionHeader
            level={2}
            title="Panel-closure appeal packets"
            description="Generated on suspicion, and only when there is one."
          />
          <EmptyState
            title="No packet has been drafted"
            description="No file is sitting past its published window WITHOUT a committee decision, which is the only thing that raises a panel-closure suspicion. A file that has already been approved is not behind a closed panel, and Panelist will not draft an appeal on a hunch."
          />
        </>
      ) : (
        <>
          <SectionHeader
            level={2}
            title="Panel-closure appeal packets"
            description="Generated on suspicion, and every one of them says so on its first line."
          />
          {report.packets.map((p) => (
            <Card key={p.packetKey} padding="none">
              <CardHeader>
                <SectionHeader level={3} title={p.payerLabel} description={p.generatedFor} />
                <Badge tone="warn" data-engine-value={p.confidenceLabel}>
                  {p.confidenceLabel}
                </Badge>
              </CardHeader>
              <CardBody className="space-y-3">
                <Callout tone="warn" compact>
                  {p.suspicionNotice}
                </Callout>
                {p.sections.map((s) => (
                  <div key={s.heading}>
                    <div className="text-2xs font-medium uppercase text-fg-faint">{s.heading}</div>
                    <Prose>{s.body}</Prose>
                  </div>
                ))}
              </CardBody>
              <CardFooter>
                Evidence cited: {p.citedEvidenceIds.length === 0 ? "none" : p.citedEvidenceIds.join(", ")}
              </CardFooter>
            </Card>
          ))}
        </>
      )}
    </>
  );
}
