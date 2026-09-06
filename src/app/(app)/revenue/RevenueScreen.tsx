'use client';

/**
 * Revenue and AR. Composition only — every number arrives already formatted from `view/`.
 *
 * `MoneyText` takes a STRING. `DataTable` never sorts, so every row list here is already in
 * its final order. There is no arithmetic in this file and no hex literal.
 */
import { useMemo, useState } from 'react';
import {
  Badge, Callout, Card, CardBody, CardHeader, DataTable, DayChip, EmptyState, KeyValueList,
  MoneyText, SectionHeader, StatTile, StatTileGrid, Tabs, type Column,
} from '@/components/ui';
import { useWorld } from '../WorldProvider';
import {
  revenueBundleFor,
  type RevenueBundle,
  type ArBucketRowModel, type BenchmarkRowModel, type ClaimRowModel, type ExposureRowModel,
  type FeeScheduleRowModel, type ProjectionPointModel,
} from '@/view/revenue';

const TAB_IDS = ['ledger', 'aging', 'fees', 'projection', 'exposure'] as const;
type TabId = (typeof TAB_IDS)[number];

export function RevenueScreen() {
  const [tab, setTab] = useState<TabId>('ledger');
  const { state } = useWorld();
  const bundle = useMemo(
    () => revenueBundleFor(state, state.meta.scenarioId),
    [state]
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        level={1}
        title={bundle.header.title}
        description={bundle.header.subtitle ?? undefined}
      />

      <StatTileGrid>
        {bundle.ledger.tiles.map((t) => (
          <StatTile
            key={t.label}
            label={t.label}
            value={t.value}
            detail={t.caption ?? undefined}
            tone={t.tone === 'neutral' ? undefined : t.tone}
            data-engine-value={t.value}
          />
        ))}
      </StatTileGrid>

      <Tabs
        items={[
          { id: 'ledger', label: 'Claims', count: String(bundle.ledger.rows.length) },
          { id: 'aging', label: 'AR and benchmarks' },
          { id: 'fees', label: 'Fee schedule', count: String(bundle.feeSchedule.rows.length) },
          { id: 'projection', label: 'Projection' },
          { id: 'exposure', label: 'Exposure', count: String(bundle.exposure.rows.length) },
        ]}
        activeId={tab}
        onChange={(id) => { setTab(asTabId(id)); }}
        ariaLabel="Revenue sections"
      >
        {tab === 'ledger' ? <Ledger bundle={bundle} /> : null}
        {tab === 'aging' ? <Aging bundle={bundle} /> : null}
        {tab === 'fees' ? <FeeSchedule bundle={bundle} /> : null}
        {tab === 'projection' ? <Projection bundle={bundle} /> : null}
        {tab === 'exposure' ? <Exposure bundle={bundle} /> : null}
      </Tabs>
    </div>
  );
}

function asTabId(id: string): TabId {
  for (const t of TAB_IDS) {
    if (t === id) return t;
  }
  return 'ledger';
}

type Bundle = RevenueBundle;

/* ────────────────────────────── claims ────────────────────────────── */


function Ledger({ bundle }: { readonly bundle: Bundle }) {
  if (bundle.empty) {
    return (
      <EmptyState
        title="No claims yet"
        description="Every payer, plan, person, practice and claim in this sandbox is invented."
      />
    );
  }
  const columns: readonly Column<ClaimRowModel>[] = [
    {
      id: 'dos',
      header: 'Date of service',
      cell: (r) => <span data-engine-value={r.dos.iso}>{r.dos.display}</span>,
    },
    { id: 'payer', header: 'Plan', cell: (r) => r.payerLabel },
    { id: 'provider', header: 'Rendering', cell: (r) => r.providerLabel },
    {
      id: 'status',
      header: 'Status',
      cell: (r) => <Badge tone="neutral" size="sm">{r.lifecycleLabel}</Badge>,
    },
    {
      id: 'charge',
      header: 'Billed',
      numeric: true,
      cell: (r) => <MoneyText value={r.chargeLabel} />,
      engineValue: (r) => r.chargeLabel,
    },
    {
      id: 'paid',
      header: 'Plan paid',
      numeric: true,
      cell: (r) => <MoneyText value={r.paidLabel} muted={r.paidLabel === 'unknown'} />,
      engineValue: (r) => r.paidLabel,
    },
    {
      id: 'balance',
      header: 'Balance',
      numeric: true,
      cell: (r) => <MoneyText value={r.balanceLabel} />,
      engineValue: (r) => r.balanceLabel,
    },
    {
      id: 'age',
      header: 'Age',
      numeric: true,
      cell: (r) => r.ageLabel,
      engineValue: (r) => r.ageLabel,
    },
    {
      id: 'filing',
      header: 'File by',
      cell: (r) => <DayChip day={r.filingChip} />,
      engineValue: (r) => r.filingChip.iso,
    },
  ];

  return (
    <div className="space-y-4">
      <Card padding="none">
        <CardHeader>
          <SectionHeader
            level={3}
            title="Claims ledger"
            description="Rows are in date-of-service order. Nothing here re-sorts on click."
          />
        </CardHeader>
        <DataTable
          columns={columns}
          rows={bundle.ledger.rows}
          rowKey={(r) => r.claimId}
          caption="Claims, charges, plan payments and filing deadlines"
        />
      </Card>

      {bundle.ledger.rows.map((r) => (
        <Card key={r.claimId} padding="none">
          <CardHeader>
            <SectionHeader
              level={3}
              title={`${r.dos.display} · ${r.payerLabel}`}
              description={`${r.tinLabel} · ${r.locationLabel}`}
            />
            {r.appealDeadline ? (
              <Badge tone="warn" size="sm">{`Appeal by ${r.appealDeadline.display}`}</Badge>
            ) : null}
          </CardHeader>
          <DataTable
            dense
            columns={LINE_COLUMNS}
            rows={r.lines}
            rowKey={(l) => l.claimLineId}
            caption="Claim lines"
          />
        </Card>
      ))}

      <Callout title="A long session and a shorter one pay the same" tone="info">
        {bundle.longSessionInsight}
      </Callout>
      <Callout title="Group psychotherapy is not time based" tone="info">
        {bundle.groupNotTimeBasedInsight}
      </Callout>
    </div>
  );
}

const LINE_COLUMNS: readonly Column<ClaimRowModel['lines'][number]>[] = [
  { id: 'cpt', header: 'Code', cell: (l) => `${l.cptLabel} · ${l.cptDescription}` },
  { id: 'units', header: 'Units', numeric: true, cell: (l) => l.unitsLabel },
  { id: 'minutes', header: 'Documented', cell: (l) => l.minutesLabel },
  { id: 'modifiers', header: 'Modifiers', cell: (l) => l.modifiersLabel },
  {
    id: 'charge', header: 'Billed', numeric: true,
    cell: (l) => <MoneyText value={l.chargeLabel} size="sm" />,
    engineValue: (l) => l.chargeLabel,
  },
  {
    id: 'allowed', header: 'Allowed', numeric: true,
    cell: (l) => <MoneyText value={l.allowedLabel} size="sm" muted={l.allowedLabel === 'unknown'} />,
    engineValue: (l) => l.allowedLabel,
  },
  {
    id: 'plan', header: 'Plan paid', numeric: true,
    cell: (l) => <MoneyText value={l.planPaidLabel} size="sm" muted={l.planPaidLabel === 'unknown'} />,
    engineValue: (l) => l.planPaidLabel,
  },
  {
    id: 'patient', header: 'Patient', numeric: true,
    cell: (l) => <MoneyText value={l.patientRespLabel} size="sm" muted={l.patientRespLabel === 'unknown'} />,
    engineValue: (l) => l.patientRespLabel,
  },
  {
    id: 'carcs', header: 'Denial codes',
    cell: (l) => (l.carcLabels.length === 0 ? '—' : l.carcLabels.join(', ')),
  },
];

/* ────────────────────────────── AR aging ────────────────────────────── */

function Aging({ bundle }: { readonly bundle: Bundle }) {
  const bucketColumns: readonly Column<ArBucketRowModel>[] = [
    { id: 'bucket', header: 'Age', cell: (b) => b.label },
    { id: 'count', header: 'Claims', numeric: true, cell: (b) => b.claimCountLabel },
    {
      id: 'balance', header: 'Balance', numeric: true,
      cell: (b) => <MoneyText value={b.balanceLabel} />,
      engineValue: (b) => b.balanceLabel,
    },
  ];
  const benchmarkColumns: readonly Column<BenchmarkRowModel>[] = [
    { id: 'metric', header: 'Metric', cell: (r) => r.metricLabel },
    {
      id: 'yours', header: 'This practice', numeric: true,
      cell: (r) => (
        <span data-engine-value={r.yoursLabel} className="font-medium">{r.yoursLabel}</span>
      ),
    },
    {
      id: 'benchmark', header: 'Behavioural-health benchmark',
      cell: (r) => (
        <span>
          {r.benchmarkLabel}
          <span className="ml-2 text-2xs text-fg-faint">{`verified ${r.benchmarkLastVerified}`}</span>
        </span>
      ),
    },
    {
      id: 'flag', header: '',
      cell: (r) => (r.worseThanBenchmark
        ? <Badge tone="warn" size="sm">Above the range</Badge>
        : null),
    },
  ];

  return (
    <div className="space-y-4">
      <StatTileGrid>
        <StatTile
          label="Ending accounts receivable"
          value={<MoneyText value={bundle.aging.endingArLabel} size="xl" />}
          data-engine-value={bundle.aging.endingArLabel}
        />
        <StatTile
          label="Days in AR"
          value={bundle.aging.daysInArLabel}
          detail="behavioural health runs 55-75"
          data-engine-value={bundle.aging.daysInArLabel}
        />
      </StatTileGrid>

      <Card padding="none">
        <CardHeader>
          <SectionHeader level={3} title="Aging" />
        </CardHeader>
        <DataTable
          columns={bucketColumns}
          rows={bundle.aging.buckets}
          rowKey={(b) => b.key}
          caption="Accounts receivable by age"
        />
      </Card>

      <Card padding="none">
        <CardHeader>
          <SectionHeader
            level={3}
            title="Against the benchmark"
            description="The comparison is to behavioural health, not to an all-specialty figure."
          />
        </CardHeader>
        <DataTable
          columns={benchmarkColumns}
          rows={bundle.aging.benchmarks.rows}
          rowKey={(r) => r.metricLabel}
          caption="Practice metrics against behavioural-health benchmarks"
        />
        <CardBody>
          <Callout tone="info" compact>{bundle.aging.benchmarks.caveat}</Callout>
        </CardBody>
      </Card>
    </div>
  );
}

/* ────────────────────────────── fee schedule ────────────────────────────── */

function FeeSchedule({ bundle }: { readonly bundle: Bundle }) {
  const columns: readonly Column<FeeScheduleRowModel>[] = [
    { id: 'payer', header: 'Plan', cell: (r) => r.payerLabel },
    { id: 'product', header: 'Product', cell: (r) => r.productLabel },
    { id: 'cpt', header: 'Code', cell: (r) => `${r.cptLabel} · ${r.cptDescription}` },
    {
      id: 'allowed', header: 'Allowed', numeric: true,
      cell: (r) => <MoneyText value={r.allowedLabel} muted={r.allowedLabel === 'unknown'} />,
      engineValue: (r) => r.allowedLabel,
    },
    {
      id: 'provenance', header: 'Source',
      cell: (r) => (
        <Badge tone={r.provenanceLabel === 'statutory' ? 'info' : 'warn'} size="sm" dot>
          {r.provenanceLabel}
        </Badge>
      ),
    },
    { id: 'basis', header: 'Basis', cell: (r) => r.basisLabel },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <KeyValueList
          rows={[
            {
              key: 'own',
              label: 'Your 90837 rate',
              value: <MoneyText value={bundle.ownRate.displayValue} size="lg" />,
              note: bundle.ownRate.isUserSet
                ? 'You set this. The break-even on the Independence Analyzer reads the same number.'
                : `${bundle.ownRate.basisLabel}. Change it and the break-even changes with it.`,
              engineValue: bundle.ownRate.displayValue,
            },
            {
              key: 'grain',
              label: 'At this enrollment',
              value: bundle.ownRate.grainLabel,
            },
          ]}
        />
      </Card>

      <Callout tone="warn" title="Commercial rates are not published">
        {bundle.feeSchedule.overrideNotice}
      </Callout>

      <Card padding="none">
        <CardHeader>
          <SectionHeader level={3} title="Fee schedule" />
        </CardHeader>
        <DataTable
          columns={columns}
          rows={bundle.feeSchedule.rows}
          rowKey={(r) => `${r.payerLabel}|${r.productLabel}|${r.cptLabel}`}
          caption="Contracted allowed amounts by plan, product and code"
        />
      </Card>
    </div>
  );
}

/* ────────────────────────────── projection ────────────────────────────── */

function Projection({ bundle }: { readonly bundle: Bundle }) {
  const columns: readonly Column<ProjectionPointModel>[] = [
    {
      id: 'on', header: 'By',
      cell: (p) => <span data-engine-value={p.onDay.iso}>{p.onDay.display}</span>,
    },
    {
      id: 'cumulative', header: 'Cumulative collections', numeric: true,
      cell: (p) => <MoneyText value={p.cumulativeCollectedLabel} />,
      engineValue: (p) => p.cumulativeCollectedLabel,
    },
    {
      id: 'assumed', header: '',
      cell: (p) => (p.dependsOnAssumption
        ? <span className="text-2xs text-fg-faint">depends on an assumption you can edit</span>
        : null),
    },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <SectionHeader
          level={3}
          title="Projected collections"
          description={bundle.projection.headline}
        />
      </Card>
      {bundle.projection.points.length === 0 ? (
        <EmptyState
          title="Nothing to project yet"
          description="A projection starts on the day a plan considers you effective. Until an effective date is visible, this stays empty rather than guessing."
        />
      ) : (
        <Card padding="none">
          <DataTable
            columns={columns}
            rows={bundle.projection.points}
            rowKey={(p) => p.onDay.iso}
            caption="Projected cumulative collections"
          />
        </Card>
      )}
    </div>
  );
}

/* ────────────────────────────── exposure ────────────────────────────── */

function Exposure({ bundle }: { readonly bundle: Bundle }) {
  const columns: readonly Column<ExposureRowModel>[] = [
    { id: 'what', header: 'What', cell: (r) => r.label },
    {
      id: 'amount', header: 'At risk', numeric: true,
      cell: (r) => <MoneyText value={r.amountAtRiskLabel} />,
      engineValue: (r) => r.amountAtRiskLabel,
    },
    {
      id: 'deadline', header: 'Deadline',
      cell: (r) => <DayChip day={r.deadlineChip} />,
      engineValue: (r) => r.deadlineChip.iso,
    },
    {
      id: 'consequence', header: 'If it passes',
      cell: (r) => <span className="block max-w-prose">{r.whatHappensIfMissed}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      <StatTileGrid>
        <StatTile
          label="Against a deadline"
          value={<MoneyText value={bundle.exposure.totalDeadlineExposureLabel} size="xl" tone="late" />}
          detail="open balance with a filing or appeal clock still running"
          data-engine-value={bundle.exposure.totalDeadlineExposureLabel}
        />
        <StatTile
          label="Billed and unpaid"
          value={<MoneyText value={bundle.exposure.totalAmountAtRiskLabel} size="xl" tone="late" />}
          detail="charges the plan paid nothing on — the same figure the denial triage shows"
          data-engine-value={bundle.exposure.totalAmountAtRiskLabel}
        />
      </StatTileGrid>

      {bundle.notices.map((n, i) => (
        <Callout key={String(i)} tone={i === 0 ? 'warn' : 'neutral'}>{n}</Callout>
      ))}

      {bundle.exposure.rows.length === 0 ? (
        <EmptyState
          title="Nothing is against a deadline"
          description="No claim in this world is sitting outside an effective date or a filing window."
        />
      ) : (
        <Card padding="none">
          <CardHeader>
            <SectionHeader
              level={3}
              title="Exposure"
              description="Sorted by the deadline that arrives first."
            />
          </CardHeader>
          <DataTable
            columns={columns}
            rows={bundle.exposure.rows}
            rowKey={(r) => `${r.kind}|${r.deadlineChip.iso}|${r.label}`}
            caption="Amounts against a deadline, and what happens if it passes"
          />
        </Card>
      )}
    </div>
  );
}
