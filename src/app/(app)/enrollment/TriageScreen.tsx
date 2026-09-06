"use client";

/**
 * Denial triage. Every row leads to a RANKED list of mechanisms with the tuple each one
 * implicates and the question that would separate it — or to an explicit abstention.
 */
import { useState } from "react";
import {
  Badge,
  Callout,
  Card,
  DataTable,
  DayChip,
  EmptyState,
  SectionHeader,
  type Column,
} from "@/components/ui";
import { denialDetailView, enrollmentScreen, type TriageRowModel } from "@/view/enrollment";
import { useEnrollmentWorld } from "./useEnrollmentWorld";
import {
  Abstention,
  chip,
  CrossLinks,
  DiscriminatingList,
  EvidenceList,
  HypothesisCard,
  MoneyCell,
  Tiles,
} from "./parts";

export function TriageScreen() {
  const state = useEnrollmentWorld();
  const screen = enrollmentScreen(state);
  const body = screen.body;
  const rows = body === null ? [] : body.rows;
  const [selected, setSelected] = useState<string | null>(null);
  const activeId = selected ?? rows[0]?.claimId ?? null;
  const detail = activeId === null ? null : denialDetailView(state, activeId);

  const columns: readonly Column<TriageRowModel>[] = [
    {
      id: "claim",
      header: "Claim",
      cell: (r) => <span className="font-medium">{r.claimId}</span>,
      width: "7rem",
    },
    { id: "dos", header: "Date of service", cell: (r) => <DayChip day={chip(r.dos)} size="sm" /> },
    { id: "payer", header: "Payer", cell: (r) => r.payerLabel },
    {
      id: "codes",
      header: "Codes",
      cell: (r) => (
        <span className="flex flex-wrap gap-1">
          {r.carcLabels.map((c) => (
            <Badge key={c} tone="late" size="sm">
              {c}
            </Badge>
          ))}
        </span>
      ),
    },
    {
      id: "risk",
      header: "Billed and unpaid",
      numeric: true,
      cell: (r) => <MoneyCell value={r.amountAtRisk} />,
      engineValue: (r) => r.amountAtRisk,
    },
    {
      id: "top",
      header: "Leading explanation",
      cell: (r) =>
        r.abstained ? (
          <Badge tone="info" size="sm">
            insufficient evidence
          </Badge>
        ) : (
          <span>
            {r.topHypothesisLabel}{" "}
            <span className="text-fg-faint">{r.confidenceLabel}</span>
          </span>
        ),
      engineValue: (r) => (r.abstained ? "abstain" : r.confidenceLabel),
    },
    {
      id: "appeal",
      header: "Appeal closes",
      cell: (r) => (r.appealDeadline === null ? "—" : <DayChip day={chip(r.appealDeadline)} size="sm" />),
    },
  ];

  return (
    <>
      <SectionHeader
        level={1}
        eyebrow="Enrollment & denials"
        title={screen.header.title}
        description={screen.header.subtitle ?? undefined}
        actions={<CrossLinks current="/enrollment" />}
      />

      {body === null ? null : <Tiles tiles={body.tiles} />}

      <Callout title="A denial code is not a cause." tone="info">
        CO-B7 says the payer did not consider you eligible for that service on that date. It does
        not say why. Every row below resolves to a ranked list of mechanisms, each pointed at the
        five-part key it implicates — or to an explicit abstention when the evidence does not
        separate them.
      </Callout>

      {body !== null && body.linkage.length > 0 ? (
        <Card>
          <SectionHeader
            level={2}
            title="These denials look like one problem, not many"
            description="One investigation over the whole group beats one appeal letter per claim. Opening it contacts nobody and changes nothing at the payer."
          />
          <ul className="mt-3 space-y-2">
            {body.linkage.map((c) => (
              <li
                key={c.candidateId}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[0.8125rem]"
              >
                <span className="text-fg" data-engine-value={c.claimCountLabel}>
                  {c.label}
                </span>
                <MoneyCell value={c.amountAtRisk} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          title={screen.empty?.title ?? "Nothing denied yet"}
          description={screen.empty?.body ?? undefined}
        />
      ) : (
        <Card padding="none">
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.claimId}
            onRowClick={(r) => setSelected(r.claimId)}
            isRowActive={(r) => r.claimId === activeId}
            caption="Denied claims awaiting an explanation"
          />
        </Card>
      )}

      {detail === null ? null : (
        <>
          <SectionHeader
            level={2}
            title={`Why ${detail.claimId} denied`}
            description={detail.whatThePayerSaid}
          />
          <Callout title="What that does not prove" tone="warn">
            {detail.whatThatDoesNotProve}
          </Callout>

          {detail.insufficientEvidence && detail.insufficientEvidenceReason !== null ? (
            <Abstention reason={detail.insufficientEvidenceReason} />
          ) : null}

          <div className="grid grid-cols-1 gap-3">
            {detail.hypotheses.map((h) => (
              <HypothesisCard key={h.hypothesisId} card={h} index={h.rank} />
            ))}
          </div>

          <SectionHeader
            level={2}
            title="What would tell them apart"
            description="Ordered by how many rival pairs the answer would separate, then by what it costs you."
          />
          <DiscriminatingList probes={detail.discriminating} />

          <SectionHeader level={2} title="Evidence on this claim" />
          <EvidenceList items={detail.evidence} />
        </>
      )}
    </>
  );
}
