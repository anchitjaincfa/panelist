"use client";

import { useMemo } from "react";

/**
 * The recredentialing calendar, projected forward against the application timeline. A
 * certificate expiring mid-committee is a silent killer, so the collision is the point of the
 * screen rather than a footnote on it.
 */
import {
  Badge,
  Callout,
  Card,
  CardBody,
  CardHeader,
  Column,
  DataTable,
  EmptyState,
  SectionHeader,
  StatTile,
  StatTileGrid,
} from "@/components/ui";
import type { RecredentialEntryReport } from "@/fixtures/credentialing/report";
import { credentialingReportFor } from "@/view/credentialing";
import { useWorld } from "../WorldProvider";
import { CredentialingNav, DayCell, Prose } from "./ui";

const columns: readonly Column<RecredentialEntryReport>[] = [
  { id: "kind", header: "What", cell: (r) => r.kindLabel, engineValue: (r) => r.kind },
  { id: "subject", header: "Which", cell: (r) => <span className="text-fg-muted">{r.subjectLabel}</span> },
  { id: "due", header: "Due", cell: (r) => <DayCell day={r.dueOn} />, engineValue: (r) => r.dueOn.iso },
  {
    id: "when",
    header: "From today",
    numeric: true,
    cell: (r) => r.dueOn.relative,
    engineValue: (r) => r.dueOn.fromToday,
  },
  { id: "basis", header: "Basis", cell: (r) => <span className="text-fg-muted">{r.basisLabel}</span> },
  {
    id: "collision",
    header: "Collides with a live review",
    cell: (r) =>
      r.collisionWarning === null ? (
        <span className="text-fg-faint">no</span>
      ) : (
        <Badge tone="late" size="sm">
          yes
        </Badge>
      ),
    engineValue: (r) => (r.collisionWarning === null ? "no" : "yes"),
  },
];

export function RecredentialScreen() {
  const { state } = useWorld();
  const report = useMemo(() => credentialingReportFor(state), [state]);

  const collisions = report.recredential.filter((e) => e.collisionWarning !== null);
  const overdue = report.recredential.filter((e) => e.dueOn.known && e.dueOn.tone === "late");
  const soon = report.recredential.filter((e) => e.dueOn.known && e.dueOn.tone === "warn");

  return (
    <>
      <CredentialingNav />
      <SectionHeader
        level={1}
        eyebrow="Get on panels"
        title="Recredentialing calendar"
        description="Thirty-six month cycles, the hundred-and-twenty day attestation, and every expirable you hold — projected forward against the applications still in flight."
      />

      <StatTileGrid>
        <StatTile
          label="Dates tracked"
          value={String(report.recredential.length)}
          detail="cycles, attestations and expiries"
          data-engine-value={report.recredential.length}
        />
        <StatTile
          label="Already past"
          value={String(overdue.length)}
          tone={overdue.length === 0 ? "ok" : "late"}
          detail="lapsed as of today"
          data-engine-value={overdue.length}
        />
        <StatTile
          label="Inside a week"
          value={String(soon.length)}
          tone={soon.length === 0 ? "ok" : "warn"}
          detail="due in the next seven days"
          data-engine-value={soon.length}
        />
        <StatTile
          label="Colliding with a live review"
          value={String(collisions.length)}
          tone={collisions.length === 0 ? "ok" : "late"}
          detail="expiry lands before a plan goes effective"
          data-engine-value={collisions.length}
        />
      </StatTileGrid>

      {collisions.length === 0 ? null : (
        <Callout tone="late" title="A certificate expiring mid-review is a silent killer">
          {collisions.map((c) => (
            <span key={c.entryKey} className="mt-1 block" data-engine-value={c.dueOn.iso}>
              {c.subjectLabel} — {c.collisionWarning}
            </span>
          ))}
        </Callout>
      )}

      {report.recredential.length === 0 ? (
        <EmptyState
          title="Nothing to renew yet"
          description="No approval, attestation or expirable is on file, so there is no cycle to project."
        />
      ) : (
        <Card padding="none">
          <CardHeader>
            <SectionHeader level={3} title="Everything with a date on it" />
          </CardHeader>
          <DataTable
            columns={columns}
            rows={report.recredential}
            rowKey={(r) => r.entryKey}
            caption="Recredentialing and expiry calendar"
            dense
          />
          <CardBody>
            <Prose>
              Recredentialing runs on a thirty-six month cycle measured from committee approval,
              and the CAQH profile has to be re-attested every hundred and twenty days
              independently of it. A lapse in either one blocks new applications and can trigger
              denials at plans you are already on.
            </Prose>
          </CardBody>
        </Card>
      )}

      <Callout tone="neutral" compact>
        {report.notes.syntheticData}
      </Callout>
    </>
  );
}
