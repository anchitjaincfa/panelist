"use client";

import { useMemo } from "react";

/**
 * The pipeline board: ten states, per-application, with the three facts kept apart.
 * Every value on screen comes from `CREDENTIALING_SNAPSHOT`, which is the output of
 * `engine/credentialing.ts` and is checked against a live recomputation in CI.
 */
import Link from "next/link";
import {
  Badge,
  Callout,
  Card,
  CardBody,
  CardHeader,
  Column,
  DataTable,
  EmptyState,
  KeyValueList,
  ProgressPipeline,
  SectionHeader,
  StatTile,
  StatTileGrid,
} from "@/components/ui";
import type {
  ApplicationReport,
  CredentialingReport,
  FirstDollarReport,
} from "@/fixtures/credentialing/report";
import { credentialingReportFor } from "@/view/credentialing";
import { useWorld } from "../WorldProvider";
import { CredentialingNav, DayCell, PIPELINE_TONE_OF, Prose, TONE_OF } from "./ui";

/** A function of the report: one cell needs the report's own explanatory note. */
function applicationColumns(report: CredentialingReport): readonly Column<ApplicationReport>[] {
  return [
  {
    id: "payer",
    header: "Plan",
    cell: (r) => (
      <span className="flex items-center gap-2">
        <span className="font-medium text-fg">{r.payerLabel}</span>
        {r.payerIsReal ? (
          <Badge tone="info" size="sm" title="A federal programme with public statutory rules, not a company.">
            real programme
          </Badge>
        ) : (
          <Badge tone="neutral" size="sm" title="Invented for this sandbox.">
            invented
          </Badge>
        )}
      </span>
    ),
  },
  {
    id: "stage",
    header: "State",
    cell: (r) => (
      <span className="flex items-center gap-2">
        <Badge tone={PIPELINE_TONE_OF[r.stageState]} size="sm" data-engine-value={r.stageKey}>
          {r.stageLabel}
        </Badge>
        {r.stageIsInferred ? (
          <span className="text-2xs text-fg-faint" title={report.notes.substageIsInferred}>
            estimated
          </span>
        ) : null}
      </span>
    ),
    engineValue: (r) => r.stageKey,
  },
  {
    id: "age",
    header: "Age",
    numeric: true,
    cell: (r) => r.ageLabel,
    engineValue: (r) => r.ageLabel,
  },
  {
    id: "inStage",
    header: "In this state",
    numeric: true,
    cell: (r) => r.ageInStageLabel,
    engineValue: (r) => r.ageInStageLabel,
  },
  {
    id: "p90",
    header: "Published p90",
    numeric: true,
    cell: (r) => <DayCell day={r.expectedByP90} />,
    engineValue: (r) => r.expectedByP90.iso,
  },
  {
    id: "credentialed",
    header: "Credentialed",
    cell: (r) => <DayCell day={r.credentialedOn} />,
    engineValue: (r) => r.credentialedOn.iso,
  },
  {
    id: "executed",
    header: "Contract executed",
    cell: (r) => <DayCell day={r.contractExecutedOn} />,
    engineValue: (r) => r.contractExecutedOn.iso,
  },
  {
    id: "effective",
    header: "Effective",
    cell: (r) => <DayCell day={r.effectiveOn} />,
    engineValue: (r) => r.effectiveOn.iso,
  },
  {
    id: "roster",
    header: "Roster loaded",
    cell: (r) => <DayCell day={r.rosterLoadedOn} />,
    engineValue: (r) => r.rosterLoadedOn.iso,
  },
  {
    id: "dtfd",
    header: "To first dollar",
    numeric: true,
    cell: (r) => r.daysToFirstDollarLabel,
    engineValue: (r) => r.daysToFirstDollarLabel,
  },
  ];
}

const firstDollarColumns: readonly Column<FirstDollarReport>[] = [
  { id: "rank", header: "#", numeric: true, cell: (r) => String(r.rank), engineValue: (r) => r.rank },
  { id: "payer", header: "Plan", cell: (r) => r.payerLabel },
  { id: "grain", header: "Grain", cell: (r) => <span className="text-fg-muted">{r.grainLabel}</span> },
  {
    id: "days",
    header: "Days to first dollar",
    numeric: true,
    cell: (r) => r.totalDaysLabel,
    engineValue: (r) => r.totalDaysLabel,
  },
  {
    id: "on",
    header: "Projected",
    cell: (r) => <DayCell day={r.firstDollarOn} />,
    engineValue: (r) => r.firstDollarOn.iso,
  },
];

export function PipelineScreen() {
  const { state } = useWorld();
  const report = useMemo(() => credentialingReportFor(state), [state]);

  if (report.applications.length === 0) {
    return (
      <EmptyState
        title="No applications yet"
        description={report.notes.syntheticData}
      />
    );
  }

  const boardSteps = report.stages.map((s) => ({
    id: s.stageKey,
    label: s.label,
    state: s.state,
    meta: `${s.countLabel} · ${s.medianAgeLabel}`,
    hint: s.hint,
    engineValue: s.count,
  }));

  return (
    <>
      <CredentialingNav />
      <SectionHeader
        level={1}
        eyebrow={`Day ${report.today.display}`}
        title="Credentialing"
        description="Ten states, three separate facts, and one lag after all of them during which a clean claim still comes back denied."
      />

      <StatTileGrid>
        {report.tiles.map((t) => (
          <StatTile
            key={t.key}
            label={t.label}
            value={t.value}
            detail={t.detail ?? undefined}
            hint={t.hint ?? undefined}
            tone={TONE_OF[t.tone]}
            data-engine-value={t.engineValue}
          />
        ))}
      </StatTileGrid>

      <Callout title="Credentialed, contracted and effective are three different things" tone="info">
        {report.notes.effectiveDateRule}
      </Callout>

      <Card padding="none">
        <CardHeader>
          <SectionHeader
            level={3}
            title="Where every file is sitting"
            description="Count and median age in each state."
          />
        </CardHeader>
        <CardBody>
          <ProgressPipeline steps={boardSteps} ariaLabel="Credentialing pipeline" />
        </CardBody>
      </Card>

      <Card padding="none">
        <CardHeader>
          <SectionHeader level={3} title="Applications" />
        </CardHeader>
        <DataTable
          columns={applicationColumns(report)}
          rows={report.applications}
          rowKey={(r) => r.applicationId}
          caption="Applications by plan, with the three facts kept apart"
          dense
        />
      </Card>

      {report.applications.map((a) => (
        <Card key={a.applicationId} padding="none">
          <CardHeader>
            <SectionHeader
              level={3}
              title={`${a.payerLabel} · ${a.applicationId}`}
              description={a.grainLabel}
            />
            <Badge tone={PIPELINE_TONE_OF[a.stageState]} data-engine-value={a.stageKey}>
              {a.stageLabel}
            </Badge>
          </CardHeader>
          <CardBody className="space-y-4">
            <ProgressPipeline
              steps={a.steps.map((s) => ({
                id: s.id,
                label: s.label,
                state: s.state,
                meta: s.meta,
                hint: s.hint,
                engineValue: s.meta,
              }))}
              ariaLabel={`Pipeline for ${a.applicationId}`}
              compact
            />
            <KeyValueList
              layout="split"
              dense
              rows={[
                { key: "route", label: "Route", value: a.routeLabel },
                { key: "submitted", label: "Submitted", value: <DayCell day={a.submittedOn} />, engineValue: a.submittedOn.iso },
                { key: "p50", label: "Published median", value: <DayCell day={a.expectedByP50} />, engineValue: a.expectedByP50.iso },
                { key: "credentialed", label: "Credentialed (committee)", value: <DayCell day={a.credentialedOn} />, engineValue: a.credentialedOn.iso },
                { key: "executed", label: "Contracted (executed)", value: <DayCell day={a.contractExecutedOn} />, engineValue: a.contractExecutedOn.iso },
                { key: "effective", label: "Effective (the later of the two)", value: <DayCell day={a.effectiveOn} />, note: a.effectiveDateBasis, engineValue: a.effectiveOn.iso },
                { key: "roster", label: "Roster loaded", value: <DayCell day={a.rosterLoadedOn} />, note: `Roster lag: ${a.rosterLagLabel}. Claims can still deny until this day.`, engineValue: a.rosterLoadedOn.iso },
                { key: "followups", label: "Follow-ups logged", value: a.followUpCountLabel, engineValue: a.followUpCountLabel },
              ]}
            />
            {a.missingDocumentLabels.length > 0 ? (
              <Callout tone="warn" title="Documents this route asks for and does not have" compact>
                {a.missingDocumentLabels.join(", ")}
              </Callout>
            ) : null}
            {a.blocked && a.blockedReason !== null ? (
              <Callout tone="late" title="Waiting on you" compact>
                {a.blockedReason}
                {a.openPayerRequests.map((r) => (
                  <span key={r.requestRef} className="mt-1 block">
                    {r.requestRef}: {r.prompt}
                  </span>
                ))}
              </Callout>
            ) : null}
            {a.stallReason !== null ? (
              <Callout tone={a.severelyStalled ? "late" : "warn"} title="This file is not moving" compact>
                {a.stallReason}{" "}
                <Link href="/credentialing/stalls" className="text-accent underline underline-offset-2">
                  See what is waiting behind it
                </Link>
                .
              </Callout>
            ) : null}
          </CardBody>
        </Card>
      ))}

      <Card padding="none">
        <CardHeader>
          <SectionHeader
            level={3}
            title="Days to first dollar"
            description="Submission, committee, effective date, roster load, first billable session, payment lag."
          />
        </CardHeader>
        <DataTable
          columns={firstDollarColumns}
          rows={report.firstDollar}
          rowKey={(r) => r.key}
          caption="Plans ranked by days to first dollar"
          dense
        />
        <CardBody>
          <Prose>
            {report.firstDollar.length === 0
              ? "No application is live, so nothing can be ranked."
              : report.firstDollar[0]?.note}
          </Prose>
          {report.firstDollar.map((r) => (
            <div key={`legs-${r.key}`} className="mt-4">
              <div className="text-2xs font-medium uppercase text-fg-faint">{r.payerLabel}</div>
              <KeyValueList
                layout="split"
                dense
                rows={r.legs.map((l) => ({
                  key: l.legKey,
                  label: l.label,
                  value: (
                    <span className="flex items-center gap-2">
                      <span data-engine-value={l.days}>{l.daysLabel}</span>
                      <DayCell day={l.endsOn} />
                    </span>
                  ),
                  note: l.observed ? "Observed" : "Projected",
                  engineValue: l.days,
                }))}
              />
            </div>
          ))}
        </CardBody>
      </Card>

      <Callout tone="neutral" compact>
        {report.notes.syntheticData}
      </Callout>
    </>
  );
}
