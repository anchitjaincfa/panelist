"use client";

/**
 * Readiness per payer. Not a vanity percentage: an ORDERED BLOCKER LIST, cheapest unblock
 * first, with what to do about each one.
 */
import { useMemo, useState } from "react";
import {
  Badge,
  Callout,
  Card,
  CardBody,
  CardHeader,
  SectionHeader,
  StatTile,
  StatTileGrid,
  Tabs,
} from "@/components/ui";
import { credentialingReportFor } from "@/view/credentialing";
import { useWorld } from "../WorldProvider";
import { CredentialingNav, Prose } from "./ui";

export function ReadinessScreen() {
  const { state } = useWorld();
  const report = useMemo(() => credentialingReportFor(state), [state]);
  const providerIds = useMemo(
    () => [...new Set(report.readiness.map((r) => r.providerId))],
    [report]
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const providerId = chosen ?? providerIds[0] ?? "";
  const setProviderId = setChosen;
  const rows = report.readiness.filter((r) => r.providerId === providerId);
  const worst = rows.length === 0 ? null : rows[rows.length - 1] ?? null;
  const best = rows.length === 0 ? null : rows[0] ?? null;

  return (
    <>
      <CredentialingNav />
      <SectionHeader
        level={1}
        eyebrow="Get on panels"
        title="Readiness by plan"
        description="Ordered so the first line is the one you can clear this afternoon. Plans are ordered by how soon each one can pay you."
      />

      <StatTileGrid>
        <StatTile
          label="Plans assessed"
          value={String(rows.length)}
          detail="every plan in the catalogue, applied to or not"
          data-engine-value={rows.length}
        />
        <StatTile
          label="Closest to paying"
          value={best === null ? "unknown" : best.daysToFirstDollarLabel}
          detail={best === null ? undefined : best.payerLabel}
          data-engine-value={best === null ? "unknown" : best.daysToFirstDollarLabel}
        />
        <StatTile
          label="Blockers on the closest plan"
          value={best === null ? "unknown" : best.blockerCountLabel}
          detail={best === null ? undefined : "cheapest first, below"}
          tone={best !== null && best.blockers.length > 0 ? "warn" : "ok"}
          data-engine-value={best === null ? "unknown" : best.blockerCountLabel}
        />
        <StatTile
          label="Most blocked plan"
          value={worst === null ? "unknown" : worst.blockerCountLabel}
          detail={worst === null ? undefined : worst.payerLabel}
          tone="neutral"
          data-engine-value={worst === null ? "unknown" : worst.blockerCountLabel}
        />
      </StatTileGrid>

      <Callout title="The one that stalls an application silently" tone="warn">
        {report.notes.caqhAuthorization}
      </Callout>

      {providerIds.length > 1 ? (
        <Tabs
          items={providerIds.map((id) => ({
            id,
            label: report.readiness.find((r) => r.providerId === id)?.providerLabel ?? id,
          }))}
          activeId={providerId}
          onChange={setProviderId}
          ariaLabel="Clinician"
        />
      ) : null}

      {rows.map((r) => (
        <Card key={`${r.providerId}|${r.payerId}`} padding="none">
          <CardHeader>
            <SectionHeader level={3} title={r.payerLabel} description={r.routeLabel} />
            <span className="flex items-center gap-2">
              <Badge
                tone={r.blockers.length === 0 ? "ok" : "warn"}
                data-engine-value={r.blockerCountLabel}
              >
                {r.blockerCountLabel} blocking
              </Badge>
              <Badge tone="neutral" data-engine-value={r.daysToFirstDollarLabel}>
                {r.daysToFirstDollarLabel} to first dollar
              </Badge>
            </span>
          </CardHeader>
          <CardBody className="space-y-4">
            <Prose>{r.summary}</Prose>

            {r.blockers.length === 0 ? null : (
              <ol className="space-y-3">
                {r.blockers.map((b, i) => (
                  <li key={b.blockerKey} className="rounded-md bg-surface-2 p-3 ring-1 ring-border">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-[0.8125rem] font-semibold text-fg">
                        <span data-engine-value={i + 1}>{i + 1}.</span> {b.label}
                      </span>
                      <Badge tone="neutral" size="sm" data-engine-value={b.effortRank}>
                        {b.effortLabel}
                      </Badge>
                    </div>
                    <p className="mt-1 max-w-prose text-2xs leading-relaxed text-fg-muted">
                      {b.why}
                    </p>
                    <p className="mt-1.5 max-w-prose text-2xs leading-relaxed text-fg">
                      {b.whatToDo}
                    </p>
                  </li>
                ))}
              </ol>
            )}

            <details>
              <summary className="cursor-pointer text-2xs uppercase text-fg-faint">
                Already satisfied ({r.satisfied.length})
              </summary>
              <ul className="mt-2 space-y-1.5">
                {r.satisfied.map((b) => (
                  <li key={b.blockerKey} className="text-2xs text-fg-muted">
                    <span className="text-ok">Clear</span> — {b.label}
                  </li>
                ))}
              </ul>
            </details>
          </CardBody>
        </Card>
      ))}

      <Callout title="What Panelist will never ask you for" tone="info">
        {report.notes.deaPrescribersOnly}
      </Callout>
    </>
  );
}
