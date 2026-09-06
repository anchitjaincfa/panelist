"use client";

/**
 * Replay history. A7.
 *
 * REPLAY HISTORY, never a compliance record. A list of actions held in a browser cannot
 * establish who took one or when, and this product does not pretend otherwise. What it CAN do
 * is reproduce a world exactly: the same seed and the same actions reduce to the same numbers,
 * which is what makes a shared link worth sending.
 *
 * Download is a data URI on an anchor and import is a paste or a file read, so this file
 * touches neither `window` nor `document`. Only WorldProvider reads the location.
 */

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import {
  Badge,
  Callout,
  Card,
  DataTable,
  EmptyState,
  KeyValueList,
  SectionHeader,
  StatTile,
  StatTileGrid,
  type Column,
} from "@/components/ui";
import {
  corruptLinkError,
  CURRENT_RULES_VERSION,
  MAX_ACTIONS,
  MAX_ENCODED,
  MAX_SIMULATED_DAYS,
  NOT_A_COMPLIANCE_RECORD,
  NOT_ADVICE,
  oversizedLinkError,
  replayHistoryFor,
  START_OVER_HREF,
  SYNTHETIC_DISCLOSURE,
  versionBannerFor,
  type ReplayEntryModel,
  type ReplayInputEvent,
} from "@/view/public";
import { useWorld } from "../WorldProvider";
import { Recoverable } from "../demo/_components/Recoverable";
import { SyntheticFooter } from "../demo/_components/SyntheticFooter";

const COLUMNS: readonly Column<ReplayEntryModel>[] = [
  {
    id: "index",
    header: "#",
    align: "right",
    numeric: true,
    width: "3rem",
    cell: (row) => String(row.index),
    engineValue: (row) => row.index,
  },
  { id: "id", header: "Action id", cell: (row) => <span className="font-mono">{row.eventId}</span> },
  { id: "kind", header: "Action", cell: (row) => row.kindLabel },
  { id: "summary", header: "What it did", cell: (row) => <span className="text-fg-muted">{row.summary}</span> },
  {
    id: "state",
    header: "Outcome",
    cell: (row) =>
      row.rejected ? (
        <Badge tone="late" size="sm" title={row.rejectionLabel ?? ""}>
          Recorded no-op
        </Badge>
      ) : (
        <Badge tone="neutral" size="sm">
          Applied
        </Badge>
      ),
  },
];

type Parsed =
  | { readonly ok: true; readonly spec: ImportedSpec }
  | { readonly ok: false; readonly why: "unreadable" | "oversized"; readonly detail: string };

type ImportedSpec = {
  readonly v: number;
  readonly seed: number;
  readonly rulesVersion: string;
  readonly events: readonly ReplayInputEvent[];
};

function asEvents(value: unknown): readonly ReplayInputEvent[] {
  if (!Array.isArray(value)) return [];
  const out: ReplayInputEvent[] = [];
  for (const raw of value) {
    if (typeof raw !== "object" || raw === null) continue;
    const rec: Record<string, unknown> = { ...raw };
    const id = rec["id"];
    const k = rec["k"];
    if (typeof id !== "string" || typeof k !== "string") continue;
    const days = rec["days"];
    out.push({ id, k, days: typeof days === "number" ? days : undefined });
  }
  return out;
}

function parseSpec(text: string): Parsed {
  if (text.length > MAX_ENCODED) {
    return {
      ok: false,
      why: "oversized",
      detail: `${String(text.length)} characters`,
    };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, why: "unreadable", detail: "It is not valid JSON." };
  }
  if (typeof value !== "object" || value === null) {
    return { ok: false, why: "unreadable", detail: "The file is not an object." };
  }
  const rec: Record<string, unknown> = { ...value };
  const seed = rec["seed"];
  if (typeof seed !== "number") {
    return { ok: false, why: "unreadable", detail: "There is no seed in it, so it cannot replay." };
  }
  const events = asEvents(rec["events"]);
  if (events.length > MAX_ACTIONS) {
    return { ok: false, why: "oversized", detail: `${String(events.length)} actions` };
  }
  const rulesVersion = rec["rulesVersion"];
  const v = rec["v"];
  return {
    ok: true,
    spec: {
      v: typeof v === "number" ? v : 1,
      seed,
      rulesVersion: typeof rulesVersion === "string" ? rulesVersion : CURRENT_RULES_VERSION,
      events,
    },
  };
}

export function ReplayScreen() {
  const { state, spec, status } = useWorld();
  const [draft, setDraft] = useState("");
  const [parsed, setParsed] = useState<Parsed | null>(null);

  const liveEvents = useMemo(() => asEvents(spec.events), [spec.events]);
  // The rejections come from the folded world, not from an empty list. An action the reducer
  // refused is still part of the replay, and hiding it is how a dropped event stays invisible.
  const rejections = useMemo(
    () => state.rejected.map((r) => ({ eventId: r.eventId, code: r.code, detail: r.detail })),
    [state.rejected]
  );
  const live = useMemo(
    () => replayHistoryFor(liveEvents, rejections),
    [liveEvents, rejections]
  );

  const imported = parsed !== null && parsed.ok ? parsed.spec : null;
  const importedView = useMemo(
    () => (imported === null ? null : replayHistoryFor(imported.events, [])),
    [imported]
  );

  const onImport = useCallback(() => {
    setParsed(parseSpec(draft.trim()));
  }, [draft]);

  const onFile = useCallback((file: File | null) => {
    if (file === null) return;
    void file.text().then((text) => {
      setDraft(text);
      setParsed(parseSpec(text.trim()));
    });
  }, []);

  const downloadSpec = useMemo(
    () =>
      JSON.stringify(
        { v: spec.v, seed: spec.seed, rulesVersion: spec.rulesVersion, events: liveEvents },
        null,
        2
      ),
    [spec.v, spec.seed, spec.rulesVersion, liveEvents]
  );
  const downloadHref = `data:application/json;charset=utf-8,${encodeURIComponent(downloadSpec)}`;

  const shareEncoded = useMemo(
    () =>
      imported === null
        ? ""
        : encodeURIComponent(
            JSON.stringify({
              v: imported.v,
              seed: imported.seed,
              rulesVersion: imported.rulesVersion,
              events: imported.events,
            })
          ),
    [imported]
  );
  const shareTooBig = shareEncoded.length > MAX_ENCODED;

  if (status.kind === "recoverable") {
    return <Recoverable error={corruptLinkError()} diagnostic={status.reason} />;
  }

  const banner =
    imported === null
      ? null
      : versionBannerFor(imported.rulesVersion, CURRENT_RULES_VERSION);

  return (
    <>
      <SectionHeader
        level={1}
        eyebrow="Replay history"
        title="Every action in this world, in order"
        description={NOT_A_COMPLIANCE_RECORD}
      />

      <StatTileGrid>
        <StatTile
          label="Actions"
          value={String(liveEvents.length)}
          detail={`of ${String(MAX_ACTIONS)} a link can carry`}
          data-engine-value={liveEvents.length}
        />
        <StatTile
          label="Seed"
          value={String(spec.seed)}
          detail="the same seed and actions reduce to the same world"
          data-engine-value={spec.seed}
        />
        <StatTile
          label="Rulebook"
          value={spec.rulesVersion}
          detail={
            spec.rulesVersion === CURRENT_RULES_VERSION
              ? "current"
              : `current is ${CURRENT_RULES_VERSION}`
          }
          tone={spec.rulesVersion === CURRENT_RULES_VERSION ? "ok" : "warn"}
          data-engine-value={spec.rulesVersion}
        />
        <StatTile
          label="Simulated day limit"
          value={String(MAX_SIMULATED_DAYS)}
          detail="past which a link is refused with an explanation"
          data-engine-value={MAX_SIMULATED_DAYS}
        />
      </StatTileGrid>

      <section className="space-y-3">
        <SectionHeader
          level={2}
          title="This world"
          actions={
            liveEvents.length > 0 ? (
              <a
                href={downloadHref}
                download="panelist-replay.json"
                className="rounded-md border border-border-strong px-2.5 py-1.5 text-2xs font-medium text-fg transition-colors hover:bg-surface-2"
              >
                Download replay history
              </a>
            ) : undefined
          }
        />
        {live.entries.length === 0 ? (
          <EmptyState
            title={live.empty?.title ?? "No actions in this world yet"}
            description={live.empty?.body ?? ""}
            action={
              <Link
                href={START_OVER_HREF}
                className="rounded-md bg-accent px-3 py-1.5 text-2xs font-medium text-accent-fg transition-opacity hover:opacity-90"
              >
                {live.empty?.actionLabel ?? "Open the default demo"}
              </Link>
            }
          />
        ) : (
          <DataTable
            columns={COLUMNS}
            rows={live.entries}
            rowKey={(row) => row.eventId}
            dense
            stickyHeader
            caption="Actions in this world, in the order they were applied"
          />
        )}
      </section>

      <section className="space-y-3">
        <SectionHeader
          level={2}
          title="Import a world"
          description="Paste a replay file, or choose one you downloaded. Nothing is uploaded: it is read in the browser and checked against the same bounds a shared link is checked against."
        />
        <Card>
          <label
            htmlFor="replay-import"
            className="block text-2xs font-medium uppercase text-fg-faint"
          >
            Replay file
          </label>
          <textarea
            id="replay-import"
            value={draft}
            spellCheck={false}
            onChange={(e) => {
              setDraft(e.target.value);
            }}
            rows={6}
            placeholder='{ "v": 1, "seed": 101, "rulesVersion": "…", "events": [] }'
            className="mt-1.5 w-full rounded-md border border-border bg-surface-2 p-2.5 font-mono text-2xs leading-relaxed text-fg"
          />
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onImport}
              disabled={draft.trim().length === 0}
              className={
                draft.trim().length === 0
                  ? "rounded-md border border-border px-3 py-1.5 text-2xs font-medium text-fg-faint"
                  : "rounded-md bg-accent px-3 py-1.5 text-2xs font-medium text-accent-fg transition-opacity hover:opacity-90"
              }
            >
              Read it
            </button>
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                onFile(e.target.files?.item(0) ?? null);
              }}
              className="text-2xs text-fg-muted file:mr-2 file:rounded-md file:border file:border-border-strong file:bg-surface file:px-2.5 file:py-1.5 file:text-2xs file:font-medium file:text-fg"
            />
            {draft.length > 0 ? (
              <span className="text-2xs text-fg-faint" data-engine-value={draft.length}>
                {String(draft.length)} of {String(MAX_ENCODED)} characters
              </span>
            ) : null}
          </div>
        </Card>

        {parsed !== null && !parsed.ok ? (
          <Recoverable
            error={
              parsed.why === "oversized"
                ? oversizedLinkError(
                    "encoded size or action count",
                    parsed.detail,
                    `${String(MAX_ENCODED)} characters and ${String(MAX_ACTIONS)} actions`
                  )
                : corruptLinkError()
            }
            diagnostic={parsed.detail}
          />
        ) : null}

        {imported !== null && importedView !== null ? (
          <>
            {banner !== null && banner.show ? (
              <Callout tone="warn" title="Generated under an older rulebook">
                {banner.message}
                <div className="mt-2">
                  <a
                    href={`/replay#${shareEncoded}`}
                    className="rounded-md border border-border-strong px-2.5 py-1.5 text-2xs font-medium text-fg transition-colors hover:bg-surface-2"
                  >
                    {banner.replayActionLabel}
                  </a>
                </div>
              </Callout>
            ) : null}

            <Card>
              <KeyValueList
                rows={[
                  { key: "seed", label: "Seed", value: String(imported.seed), engineValue: imported.seed },
                  {
                    key: "rules",
                    label: "Rulebook",
                    value: imported.rulesVersion,
                    note:
                      imported.rulesVersion === CURRENT_RULES_VERSION
                        ? "current"
                        : `current is ${CURRENT_RULES_VERSION}`,
                  },
                  {
                    key: "actions",
                    label: "Actions",
                    value: importedView.eventCountLabel,
                    engineValue: imported.events.length,
                  },
                  {
                    key: "size",
                    label: "Encoded",
                    value: `${String(shareEncoded.length)} of ${String(MAX_ENCODED)} characters`,
                    engineValue: shareEncoded.length,
                    note: shareTooBig ? "past the limit; it cannot travel in a link" : undefined,
                  },
                ]}
              />
              {shareTooBig ? null : (
                <div className="mt-3">
                  <a
                    href={`/replay#${shareEncoded}`}
                    className="rounded-md bg-accent px-3 py-1.5 text-2xs font-medium text-accent-fg transition-opacity hover:opacity-90"
                  >
                    Load this world
                  </a>
                  <p className="mt-1.5 text-2xs text-fg-faint">
                    The world travels in the link itself. Nothing is stored on a server, so the
                    link is the only copy — and it is also the whole share mechanism.
                  </p>
                </div>
              )}
            </Card>

            {importedView.entries.length === 0 ? (
              <EmptyState
                compact
                title="That file replays no actions"
                description="It parsed and it is within every bound. It simply contains an empty action list, which reduces to the scenario's starting world."
              />
            ) : (
              <DataTable
                columns={COLUMNS}
                rows={importedView.entries}
                rowKey={(row) => row.eventId}
                dense
                caption="Actions in the imported file"
              />
            )}
          </>
        ) : null}
      </section>

      <SyntheticFooter disclosure={SYNTHETIC_DISCLOSURE} notAdvice={NOT_ADVICE} />
    </>
  );
}
