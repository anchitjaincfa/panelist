"use client";

/**
 * The enrollment grid at FULL grain: provider x payer x product x tax ID x location, with the
 * date range as the value on the key rather than part of it.
 */
import {
  Callout,
  Card,
  DataTable,
  DayChip,
  EmptyState,
  SectionHeader,
  type Column,
} from "@/components/ui";
import { grainScreen, type GrainRowModel } from "@/view/enrollment";
import { useEnrollmentWorld } from "./useEnrollmentWorld";
import { chip, CrossLinks, Tiles } from "./parts";

const columns: readonly Column<GrainRowModel>[] = [
  { id: "provider", header: "Clinician", cell: (r) => r.providerLabel },
  { id: "payer", header: "Payer", cell: (r) => r.payerLabel },
  { id: "product", header: "Product", cell: (r) => r.productLabel },
  {
    id: "tin",
    header: "Tax ID",
    cell: (r) => <span className="font-medium">{r.tinLabel}</span>,
    headerHint: "A claim joins on ITS OWN tax ID, not on your current one.",
  },
  {
    id: "loc",
    header: "Service location",
    cell: (r) => r.locationLabel,
    headerHint: "Location is part of the key. An unlisted office denies like a missing enrollment.",
  },
  { id: "status", header: "Status", cell: (r) => r.stateLabel },
  {
    id: "from",
    header: "Effective from",
    cell: (r) => <DayChip day={chip(r.effectiveFrom)} size="sm" showRelative={false} />,
    engineValue: (r) => r.effectiveFrom.iso,
  },
  {
    id: "to",
    header: "Term date",
    cell: (r) =>
      r.termDateInclusive === null ? (
        <span className="text-fg-faint">open-ended</span>
      ) : (
        <DayChip day={chip(r.termDateInclusive)} size="sm" showRelative={false} />
      ),
    headerHint: "Shown INCLUSIVE, the way a payer states it. Stored half-open.",
  },
  {
    id: "known",
    header: "You could know",
    cell: (r) => <DayChip day={chip(r.knownFrom)} size="sm" showRelative={false} />,
    headerHint: "The day this row first became visible to you. The gap from the effective date is the roster-load window.",
    engineValue: (r) => r.knownLagLabel,
  },
  {
    id: "lag",
    header: "Lag (days)",
    numeric: true,
    cell: (r) => r.knownLagLabel,
    engineValue: (r) => r.knownLagLabel,
  },
];

export function GrainScreen() {
  const state = useEnrollmentWorld();
  const screen = grainScreen(state);
  const body = screen.body;

  return (
    <>
      <SectionHeader
        level={1}
        eyebrow="Enrollment & denials"
        title={screen.header.title}
        description={screen.header.subtitle ?? undefined}
        actions={<CrossLinks current="/enrollment/grain" />}
      />

      {body === null ? null : <Tiles tiles={body.tiles} />}

      <Callout title="Why the grain is five-dimensional" tone="info">
        {body?.grainExplanation}
      </Callout>

      <Callout title="Term dates are stated inclusive and stored half-open." tone="neutral">
        A payer that says your participation ended on the fifteenth means the fifteenth is
        covered. Storing that date directly as the end of the range is a one-day error that
        produces a CO-B7 on exactly one session, in every scenario, forever.
      </Callout>

      {body === null || body.rows.length === 0 ? (
        <EmptyState
          title={screen.empty?.title ?? "No enrollment on file yet"}
          description={screen.empty?.body ?? undefined}
        />
      ) : (
        <Card padding="none">
          <DataTable
            columns={columns}
            rows={body.rows}
            rowKey={(r) => r.grainKey}
            caption="Enrollment segments at full grain"
            stickyHeader
          />
        </Card>
      )}
    </>
  );
}
