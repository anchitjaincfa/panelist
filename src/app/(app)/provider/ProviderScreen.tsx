"use client";

/**
 * The provider profile screen: CAQH section completeness and the 120-day attestation clock,
 * the work-history gap detector with its ask-and-format flow, the document vault, and the
 * expirables radar read against the application timeline.
 *
 * This file composes `components/ui` and reads `view/provider`. It computes nothing: every
 * number, date and sentence below arrives as a string.
 */

import { useMemo, useState } from "react";
import { useWorld } from "../WorldProvider";
import {
  Badge,
  Callout,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  DayChip,
  EmptyState,
  KeyValueList,
  SectionHeader,
  StatTile,
  StatTileGrid,
  Tabs,
  type Column,
  type DayLike,
  type KeyValueRow,
  type Tone,
} from "@/components/ui";
import {
  chipTone,
  providerScreens,
  formatGapExplanation,
  type CaqhSectionRowModel,
  type Dated,
  type DocumentRowModel,
  type ExpirableRowModel,
  type ProviderScreenModel,
  type WorkHistoryRowModel,
} from "@/view/provider";

function toDay(d: Dated, showRelative = true): DayLike {
  return {
    iso: d.iso,
    display: d.display,
    fromToday: showRelative ? d.relative : undefined,
    tone: chipTone(d.tone),
  };
}

function YesNo({ value, yes, no }: { value: boolean; yes: string; no: string }) {
  return (
    <Badge tone={value ? "ok" : "late"} size="sm" dot>
      {value ? yes : no}
    </Badge>
  );
}

/* ────────────────────────────── profile ────────────────────────────── */

function ProfileSection({ model }: { model: ProviderScreenModel }) {
  const p = model.profile;

  const identity: KeyValueRow[] = [
    {
      key: "npi",
      label: "NPI-1",
      value: (
        <span className="inline-flex flex-wrap items-center gap-2">
          <span>{p.npiLabel}</span>
          <YesNo value={p.npiValid} yes="check digit valid" no="check digit invalid" />
        </span>
      ),
      note: p.npiNote,
      engineValue: p.npiLabel,
    },
    {
      key: "npi2",
      label: "NPI-2",
      value: p.npi2Label ?? "none recorded",
      note: p.npi2Note,
      engineValue: p.npi2Label ?? "none",
    },
    ...p.facts.map((f) => ({
      key: f.key,
      label: f.label,
      value: f.value,
      note: f.note ?? (f.userSupplied ? "You supply this." : undefined),
      engineValue: f.value,
    })),
  ];

  const licenceColumns: Column<(typeof p.licenses)[number]>[] = [
    { id: "state", header: "State", cell: (r) => r.stateCode, width: "5rem" },
    { id: "number", header: "Licence number", cell: (r) => r.licenseNumber },
    {
      id: "expires",
      header: "Expires",
      cell: (r) => <DayChip day={toDay(r.expires)} size="sm" />,
      engineValue: (r) => r.expires.iso,
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <SectionHeader
          title="Identity and identifiers"
          description="The record every plan reads before it says yes."
        />
        <KeyValueList className="mt-3" rows={identity} />
      </Card>

      <Card padding="none">
        <CardHeader>
          <SectionHeader
            level={3}
            title="Licences"
            description={`Licensed in ${p.licenseStatesLabel}. Each state is its own enrolment.`}
          />
          <Badge tone="neutral" size="sm" data-engine-value={p.licenseStatesLabel}>
            {p.licenseStatesLabel}
          </Badge>
        </CardHeader>
        <DataTable
          columns={licenceColumns}
          rows={p.licenses}
          rowKey={(r) => r.documentId}
          caption="State licences"
          empty={<EmptyState compact title="No licence on file" />}
        />
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <SectionHeader level={3} title="Malpractice cover" />
          <p
            className="mt-2 text-[0.8125rem] text-fg"
            data-engine-value={p.malpracticeLabel}
          >
            {p.malpracticeLabel}
          </p>
          <div className="mt-2">
            {p.malpracticeMeetsMinimum === null ? (
              <Badge tone="neutral" size="sm" dot>
                limits not readable from the certificate
              </Badge>
            ) : (
              <YesNo
                value={p.malpracticeMeetsMinimum}
                yes="meets the market minimum"
                no="below the market minimum"
              />
            )}
          </div>
          <p className="mt-2 text-2xs text-fg-faint">{p.malpracticeNote}</p>
        </Card>

        <Card>
          <SectionHeader level={3} title="Prescribing" />
          <div className="mt-2">
            <Badge tone={p.deaApplicable ? "info" : "neutral"} size="sm" dot>
              {p.deaApplicable ? "Prescriber" : "Non-prescriber"}
            </Badge>
          </div>
          <p className="mt-2 max-w-prose text-[0.8125rem] leading-relaxed text-fg-muted">
            {p.deaNote}
          </p>
        </Card>
      </div>

      <Card>
        <SectionHeader
          level={3}
          title="Practice locations"
          description="A location missing from the profile is a denial later, on that location's claims only."
        />
        <KeyValueList
          className="mt-3"
          rows={p.practiceLocations.map((l) => ({
            key: l.key,
            label: l.label,
            value: l.value,
            engineValue: l.value,
          }))}
        />
      </Card>
    </div>
  );
}

/* ────────────────────────────── CAQH ────────────────────────────── */

function CaqhSection({ model }: { model: ProviderScreenModel }) {
  const c = model.caqh;
  const [openSection, setOpenSection] = useState<string | null>(null);

  const columns: Column<CaqhSectionRowModel>[] = [
    {
      id: "section",
      header: "Section",
      cell: (r) => (
        <button
          type="button"
          onClick={() => setOpenSection(openSection === r.sectionKey ? null : r.sectionKey)}
          className="text-left font-medium text-fg hover:text-accent"
        >
          {r.label}
        </button>
      ),
    },
    {
      id: "fields",
      header: "Fields",
      cell: (r) => r.fieldsCompleteLabel,
      numeric: true,
      engineValue: (r) => r.fieldsCompleteLabel,
    },
    {
      id: "state",
      header: "State",
      cell: (r) => (
        <Badge tone={r.complete ? "ok" : r.blocking ? "late" : "warn"} size="sm" dot>
          {r.complete ? "complete" : r.blocking ? "blocking an application" : "incomplete"}
        </Badge>
      ),
    },
    {
      id: "marked",
      header: "Marked in CAQH",
      cell: (r) =>
        r.hasStoredCode ? (
          <Badge tone={r.markedCompleteInCaqh ? "ok" : "neutral"} size="sm">
            {r.markedCompleteInCaqh ? "yes" : "not yet"}
          </Badge>
        ) : (
          <span className="text-fg-faint">derived from the record</span>
        ),
    },
  ];

  const open = c.sections.filter((s) => s.sectionKey === openSection)[0];

  return (
    <div className="space-y-6">
      <StatTileGrid>
        {c.tiles.map((t) => (
          <StatTile
            key={t.label}
            label={t.label}
            value={t.value}
            detail={t.caption ?? undefined}
            tone={t.tone as Tone}
            data-engine-value={t.value}
          />
        ))}
      </StatTileGrid>

      <Card>
        <SectionHeader
          title="Attestation"
          description={c.attestationRule}
          actions={<DayChip day={toDay(c.attestationDue)} />}
        />
        <KeyValueList
          className="mt-3"
          rows={[
            {
              key: "caqhId",
              label: "CAQH Provider ID",
              value: c.caqhProviderIdLabel,
              note: "Permanent and portable. It moves with you between practices.",
              engineValue: c.caqhProviderIdLabel,
            },
            {
              key: "last",
              label: "Last attested",
              value: <DayChip day={toDay(c.lastAttested)} size="sm" />,
              engineValue: c.lastAttested.iso,
            },
            {
              key: "due",
              label: `Due (${c.attestationCycleLabel})`,
              value: <DayChip day={toDay(c.attestationDue)} size="sm" />,
              note: c.attestationCountdownLabel,
              engineValue: c.attestationDue.iso,
            },
            {
              key: "ifToday",
              label: "If you attest today",
              value: <DayChip day={toDay(c.ifAttestedTodayDue)} size="sm" />,
              note: "The clock restarts from the day you attest, not from the day it was due.",
              engineValue: c.ifAttestedTodayDue.iso,
            },
          ]}
        />
        <Callout
          className="mt-4"
          tone={c.attestationLapsed ? "late" : "warn"}
          title={c.attestationLapsed ? "This profile has lapsed" : "What a lapse does"}
        >
          <ul className="list-disc space-y-1 pl-4">
            {c.lapseConsequences.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Callout>
      </Card>

      <Card>
        <SectionHeader
          title="Plan authorization"
          description="Authorizing a plan to read your CAQH profile is opt-in, one plan at a time. Nothing on the application tells you it is missing."
        />
        <KeyValueList
          className="mt-3"
          rows={[
            {
              key: "authorized",
              label: "Authorized",
              value:
                c.authorizedPayerLabels.length === 0
                  ? "none"
                  : c.authorizedPayerLabels.join(", "),
              engineValue: c.authorizedPayerLabels.join(","),
            },
            {
              key: "missing",
              label: "Reads CAQH, not authorized",
              value:
                c.unauthorizedPayerLabels.length === 0
                  ? "none"
                  : c.unauthorizedPayerLabels.join(", "),
              engineValue: c.unauthorizedPayerLabels.join(","),
            },
            {
              key: "irrelevant",
              label: "Does not read CAQH",
              value:
                c.caqhIrrelevantPayerLabels.length === 0
                  ? "none"
                  : c.caqhIrrelevantPayerLabels.join(", "),
              note: "These plans apply on their own portal or through PECOS. A missing authorization here explains nothing.",
              engineValue: c.caqhIrrelevantPayerLabels.join(","),
            },
          ]}
        />
        {c.authorizationWarning ? (
          <Callout className="mt-4" tone="late" title="Silently stalled">
            {c.authorizationWarning}
          </Callout>
        ) : null}
        {c.stalledByAuthorization.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {c.stalledByAuthorization.map((s) => (
              <li
                key={s.applicationId}
                className="rounded-md bg-surface-2 px-3 py-2 text-[0.8125rem] text-fg-muted"
              >
                <span className="font-medium text-fg">{s.payerLabel}</span>{" "}
                <span data-engine-value={s.ageLabel}>{s.ageLabel}</span>
                {", "}
                <span data-engine-value={s.medianLabel}>{s.medianLabel}</span>
                {". Route: "}
                {s.routeLabel}
                {". "}
                {s.overdue ? (
                  <Badge tone="late" size="sm">
                    past its median
                  </Badge>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      <Card padding="none">
        <CardHeader>
          <SectionHeader
            level={3}
            title="Sections"
            description="Thirteen sections. Completeness is read off the record; three of them have no CAQH completion code at all."
          />
          <Badge tone="neutral" size="sm" data-engine-value={c.sectionsCompleteLabel}>
            {c.sectionsCompleteLabel}
          </Badge>
        </CardHeader>
        <DataTable
          columns={columns}
          rows={c.sections}
          rowKey={(r) => r.sectionKey}
          caption="CAQH sections"
        />
        {open ? (
          <CardBody className="border-t border-border">
            <SectionHeader level={3} title={open.label} description={open.blurb} />
            {open.whatIsMissing ? (
              <Callout className="mt-3" tone={open.blocking ? "late" : "warn"}>
                {open.whatIsMissing}
              </Callout>
            ) : null}
            <ul className="mt-3 space-y-2">
              {open.fields.map((f) => (
                <li
                  key={f.fieldKey}
                  className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border pb-2 text-[0.8125rem] last:border-b-0"
                >
                  <Badge tone={f.satisfied ? "ok" : "warn"} size="sm" dot>
                    {f.satisfied ? "on file" : "missing"}
                  </Badge>
                  <span className="font-medium text-fg">{f.label}</span>
                  <span className="text-fg-muted" data-engine-value={f.detail ?? "unknown"}>
                    {f.detail ?? "not recorded"}
                  </span>
                  <span className="text-2xs text-fg-faint">
                    {f.sourceLabel}
                    {f.requiredByLabels.length > 0
                      ? ` · required by ${f.requiredByLabels.join(", ")}`
                      : ""}
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        ) : (
          <CardBody className="border-t border-border text-xs text-fg-faint">
            Select a section to see its fields and which plans require each one.
          </CardBody>
        )}
      </Card>
    </div>
  );
}

/* ────────────────────────────── work history ────────────────────────────── */

function GapRow({ row }: { row: WorkHistoryRowModel }) {
  const [answer, setAnswer] = useState("");

  return (
    <div className="rounded-md bg-warn-soft/50 p-3 ring-1 ring-warn-line ring-inset">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="warn" size="sm" dot>
          {row.gapLengthLabel ?? "gap"}
        </Badge>
        <span className="text-[0.8125rem] font-medium text-fg">{row.employer}</span>
        <span className="text-xs text-fg-muted" data-engine-value={row.gapFromIso ?? ""}>
          {row.fromLabel} – {row.toLabel}
        </span>
      </div>

      {row.explanation ? (
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-fg">
          <span className="text-fg-faint">Your explanation: </span>
          {row.explanation}
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          <label className="block text-xs font-medium text-fg" htmlFor={`why-${row.rowKey}`}>
            Why were you out of practice between these dates?
          </label>
          <textarea
            id={`why-${row.rowKey}`}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            rows={2}
            placeholder="In your own words."
            className="w-full rounded-md bg-surface px-3 py-2 text-[0.8125rem] text-fg ring-1 ring-border ring-inset placeholder:text-fg-faint focus:outline-none focus:ring-accent"
          />
          <div className="space-y-2">
            {row.templates.map((t) => (
              <div key={t.payerId} className="rounded-md bg-surface p-2.5 ring-1 ring-border ring-inset">
                <div className="flex flex-wrap items-center gap-2 text-2xs text-fg-faint">
                  <span className="font-medium text-fg-muted">{t.payerLabel}</span>
                  <span>{t.maxCharsLabel}</span>
                  {t.requiresSignature ? <Badge size="sm">signature required</Badge> : null}
                </div>
                <p
                  className="mt-1 text-[0.8125rem] leading-relaxed text-fg"
                  data-engine-value={t.template}
                >
                  {formatGapExplanation(row, t.template, answer)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function GapSection({ model }: { model: ProviderScreenModel }) {
  const g = model.gaps;
  return (
    <div className="space-y-6">
      <StatTileGrid>
        {g.tiles.map((t) => (
          <StatTile
            key={t.label}
            label={t.label}
            value={t.value}
            detail={t.caption ?? undefined}
            tone={t.tone as Tone}
            data-engine-value={t.value}
          />
        ))}
      </StatTileGrid>

      <Callout tone="info" title="How this works">
        <p>{g.rule}</p>
        <p className="mt-1.5">{g.askRule}</p>
      </Callout>

      <Card>
        <SectionHeader
          title="Timeline"
          description={g.timelineStartNote}
          actions={<DayChip day={toDay(g.timelineStart, false)} showRelative={false} />}
        />
        <p className="mt-2 text-xs text-fg-muted" data-engine-value={g.unexplainedCountLabel}>
          {g.unexplainedCountLabel}
        </p>
        <div className="mt-4 space-y-3">
          {g.rows.map((row) =>
            row.isGap ? (
              <GapRow key={row.rowKey} row={row} />
            ) : (
              <div
                key={row.rowKey}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-surface-2 px-3 py-2"
              >
                <span className="text-[0.8125rem] font-medium text-fg">{row.employer}</span>
                <span className="text-xs text-fg-muted" data-engine-value={row.from.iso}>
                  {row.fromLabel} – {row.toLabel}
                </span>
              </div>
            )
          )}
        </div>
      </Card>
    </div>
  );
}

/* ────────────────────────────── vault ────────────────────────────── */

function VaultSection({ model }: { model: ProviderScreenModel }) {
  const v = model.vault;

  const columns: Column<DocumentRowModel>[] = [
    { id: "kind", header: "Kind", cell: (r) => r.kindLabel },
    { id: "label", header: "Document", cell: (r) => r.label },
    {
      id: "issued",
      header: "Issued",
      cell: (r) => (r.issued ? <DayChip day={toDay(r.issued, false)} showRelative={false} size="sm" /> : "—"),
      engineValue: (r) => r.issued?.iso ?? "",
    },
    {
      id: "expires",
      header: "Expires",
      cell: (r) => (r.expires ? <DayChip day={toDay(r.expires)} size="sm" /> : "does not expire"),
      engineValue: (r) => r.expires?.iso ?? "",
    },
    {
      id: "status",
      header: "Status",
      cell: (r) => (
        <Badge tone={r.statusTone as Tone} size="sm" dot>
          {r.statusLabel}
        </Badge>
      ),
    },
    {
      id: "satisfies",
      header: "Satisfies",
      cell: (r) => (r.satisfiesLabels.length === 0 ? "—" : r.satisfiesLabels.join(", ")),
      engineValue: (r) => r.satisfiesLabels.join(","),
    },
    {
      id: "attached",
      header: "Attached",
      cell: (r) => r.attachedToLabel,
      engineValue: (r) => r.attachedToApplicationIds.join(","),
    },
  ];

  return (
    <div className="space-y-6">
      <StatTileGrid>
        {v.tiles.map((t) => (
          <StatTile
            key={t.label}
            label={t.label}
            value={t.value}
            detail={t.caption ?? undefined}
            tone={t.tone as Tone}
            data-engine-value={t.value}
          />
        ))}
      </StatTileGrid>

      <Callout tone={model.profile.deaApplicable ? "info" : "neutral"} title="What this packet asks for">
        {v.prescriberOnlyNote}
      </Callout>

      {v.missingRequired.length > 0 ? (
        <Callout tone="late" title="Required and not on file">
          <ul className="list-disc space-y-1 pl-4">
            {v.missingRequired.map((m) => (
              <li key={m.kind}>
                <span className="font-medium">{m.label}</span> — {m.why}
              </li>
            ))}
          </ul>
        </Callout>
      ) : null}

      <Card padding="none">
        <CardHeader>
          <SectionHeader level={3} title="Documents" />
        </CardHeader>
        <DataTable
          columns={columns}
          rows={v.rows}
          rowKey={(r) => r.documentId}
          caption="Document vault"
          empty={<EmptyState compact title="No documents yet" />}
        />
      </Card>
    </div>
  );
}

/* ────────────────────────────── radar ────────────────────────────── */

function RadarRow({ row }: { row: ExpirableRowModel }) {
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-2xs font-medium uppercase text-fg-faint">{row.kindLabel}</div>
          <div className="text-[0.8125rem] font-medium text-fg">{row.label}</div>
        </div>
        <DayChip day={toDay(row.expires)} />
      </div>
      <p
        className="mt-2 max-w-prose text-[0.8125rem] leading-relaxed text-fg"
        data-engine-value={row.expires.iso}
      >
        {row.headlineLabel}
      </p>
      {row.clashes.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {row.clashes.map((c) => (
            <li key={`${c.applicationId}-${c.milestone.iso}`} className="text-xs text-fg-muted">
              <Badge tone={c.severe ? "late" : "warn"} size="sm">
                {c.applicationId}
              </Badge>{" "}
              <span data-engine-value={c.milestone.iso}>
                {c.payerLabel} — {c.relationLabel}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-2 text-2xs text-fg-faint">{row.consequenceIfLapsed}</p>
    </Card>
  );
}

function RadarSection({ model }: { model: ProviderScreenModel }) {
  const r = model.radar;
  return (
    <div className="space-y-6">
      <StatTileGrid>
        {r.tiles.map((t) => (
          <StatTile
            key={t.label}
            label={t.label}
            value={t.value}
            detail={t.caption ?? undefined}
            tone={t.tone as Tone}
            data-engine-value={t.value}
          />
        ))}
      </StatTileGrid>

      <Callout tone="info" title="Read against the application timeline">
        {r.milestoneNote}
      </Callout>

      <div className="space-y-3">
        {r.rows.map((row) => (
          <RadarRow key={row.rowKey} row={row} />
        ))}
      </div>
    </div>
  );
}

/* ────────────────────────────── the screen ────────────────────────────── */

const TABS = [
  { id: "profile", label: "Profile" },
  { id: "caqh", label: "CAQH" },
  { id: "gaps", label: "Work history" },
  { id: "vault", label: "Documents" },
  { id: "radar", label: "Expirables" },
];

export function ProviderScreen() {
  const { state } = useWorld();
  const models = useMemo(() => providerScreens(state), [state]);
  const [providerId, setProviderId] = useState(models[0]?.providerId ?? "");
  const [tab, setTab] = useState("profile");

  const model = models.filter((m) => m.providerId === providerId)[0];

  if (model === undefined) {
    return (
      <EmptyState
        title="No provider record yet"
        description="Every payer, plan, person, practice and claim in this sandbox is invented. No real patient data is used anywhere."
      />
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        level={1}
        title="Provider profile"
        description="The record every payer reads before they say yes. Every plan, person and practice here is invented."
        actions={<DayChip day={toDay(model.today, false)} showRelative={false} />}
      />

      {models.length > 1 ? (
        <Tabs
          variant="segmented"
          ariaLabel="Provider"
          items={models.map((m) => ({ id: m.providerId, label: `${m.displayName}, ${m.licenseTypeLabel}` }))}
          activeId={providerId}
          onChange={setProviderId}
        />
      ) : null}

      <StatTileGrid>
        {model.tiles.map((t) => (
          <StatTile
            key={t.label}
            label={t.label}
            value={t.value}
            detail={t.caption ?? undefined}
            tone={t.tone as Tone}
            data-engine-value={t.value}
          />
        ))}
      </StatTileGrid>

      <Tabs items={TABS} activeId={tab} onChange={setTab} ariaLabel="Provider sections">
        {tab === "profile" ? <ProfileSection model={model} /> : null}
        {tab === "caqh" ? <CaqhSection model={model} /> : null}
        {tab === "gaps" ? <GapSection model={model} /> : null}
        {tab === "vault" ? <VaultSection model={model} /> : null}
        {tab === "radar" ? <RadarSection model={model} /> : null}
      </Tabs>
    </div>
  );
}
