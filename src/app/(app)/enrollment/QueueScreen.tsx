"use client";

/**
 * ONE prioritized list across credentialing and accounts receivable: what to do next, through
 * which channel, before which deadline, and what proves it is done.
 *
 * Dollars are attributed once per group of related work, so the same money is never counted
 * twice down the list.
 */
import {
  Badge,
  Callout,
  Card,
  DataTable,
  DayChip,
  EmptyState,
  SectionHeader,
  StatTile,
  StatTileGrid,
  type Column,
} from "@/components/ui";
import { NO_REFUND_NOTICE } from "@/data/rulebook/actions";
import {
  contradictionsView,
  nextEvidenceArrival,
  workQueueScreen,
  type WorkQueueRowModel,
} from "@/view/enrollment";
import { useEnrollmentWorld } from "./useEnrollmentWorld";
import { chip, CrossLinks, EvidenceList, MoneyCell } from "./parts";

const columns: readonly Column<WorkQueueRowModel>[] = [
  {
    id: "title",
    header: "Do this",
    cell: (r) => (
      <div className="min-w-0">
        <div className="font-medium text-fg">{r.title}</div>
        <div className="mt-0.5 text-2xs leading-relaxed text-fg-muted">{r.why}</div>
      </div>
    ),
    width: "28rem",
  },
  { id: "channel", header: "Through", cell: (r) => r.channelLabel },
  {
    id: "cost",
    header: "Costs",
    cell: (r) => r.costLabel,
    engineValue: (r) => r.costLabel,
  },
  {
    id: "due",
    header: "Before",
    cell: (r) => (r.due === null ? <span className="text-fg-faint">no deadline</span> : <DayChip day={chip(r.due)} size="sm" />),
    engineValue: (r) => r.due?.iso,
  },
  {
    id: "money",
    header: "Dollars",
    numeric: true,
    cell: (r) =>
      r.countsDollars ? (
        <MoneyCell value={r.amountLabel} />
      ) : (
        <span className="text-2xs text-fg-faint">{r.amountLabel}</span>
      ),
    engineValue: (r) => r.amountLabel,
  },
  {
    id: "proves",
    header: "Done when",
    cell: (r) => <span className="text-fg-muted">{r.provesDone}</span>,
    width: "20rem",
  },
];

export function QueueScreen() {
  const state = useEnrollmentWorld();
  const screen = workQueueScreen(state);
  const body = screen.body;
  const rows = body === null ? [] : body.rows;
  const arrival = nextEvidenceArrival(state);
  const contradictions = contradictionsView(state);

  return (
    <>
      <SectionHeader
        level={1}
        eyebrow="Enrollment & denials"
        title={screen.header.title}
        description={screen.header.subtitle ?? undefined}
        actions={<CrossLinks current="/enrollment/queue" />}
      />

      <StatTileGrid>
        <StatTile
          label="Items waiting"
          value={String(rows.length)}
          detail="credentialing and accounts receivable in one list"
          data-engine-value={rows.length}
        />
        <StatTile
          label="Dollars in the queue"
          value={body?.moneyLabel ?? "unknown"}
          tone="late"
          detail="counted once per group of related work"
          data-engine-value={body?.moneyLabel}
        />
        <StatTile
          label="Action budget"
          value={body?.budgetLabel ?? "unknown"}
          data-engine-value={body?.budgetLabel}
        />
        <StatTile
          label="Next answer expected"
          value={arrival.display}
          detail={arrival.relative}
          data-engine-value={arrival.iso}
        />
      </StatTileGrid>

      <Callout title="A paid action is spent when you take it." tone="warn">
        {NO_REFUND_NOTICE}
      </Callout>

      {rows.length === 0 ? (
        <EmptyState
          title={screen.empty?.title ?? "Nothing is waiting on you"}
          description={screen.empty?.body ?? undefined}
        />
      ) : (
        <Card padding="none">
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.workItemId}
            caption="Prioritized work queue"
            stickyHeader
          />
        </Card>
      )}

      {body !== null && body.dismissedItems.length > 0 ? (
        <Card>
          <SectionHeader
            level={2}
            title="Dismissed"
            description="Still here, still countable. Dismissing something is not the same as it going away."
          />
          <ul className="mt-2 space-y-1.5 text-[0.8125rem] text-fg-muted">
            {body.dismissedItems.map((i) => (
              <li key={i.workItemId} className="flex items-center gap-2">
                <Badge tone="neutral" size="sm">
                  dismissed
                </Badge>
                {i.title}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {contradictions.length > 0 ? (
        <>
          <SectionHeader
            level={2}
            title="Sources that disagree"
            description="Cross-channel disagreement is never resolved for you."
          />
          {contradictions.map((c) => (
            <Card key={c.contradictionId} className="space-y-3">
              <SectionHeader
                level={3}
                title={c.questionLabel}
                description={c.neverAutoResolvedNotice}
              />
              <EvidenceList items={c.sides} />
              {c.resolvedLabel === null ? (
                <Badge tone="warn" size="sm">
                  unresolved
                </Badge>
              ) : (
                <Badge tone="ok" size="sm" data-engine-value={c.resolvedLabel}>
                  {c.resolvedLabel}
                </Badge>
              )}
            </Card>
          ))}
        </>
      ) : null}
    </>
  );
}
