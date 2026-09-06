"use client";

/**
 * The free readiness check. A7.
 *
 * No sign-up, nothing sent anywhere: the answers live in component state and the verdicts come
 * from `view/public.ts`, which applies the SAME cited requirement table the sandbox runs on.
 * An unanswered question is `unknown` and stays that way — it is never counted as a pass.
 *
 * "Carry into the sandbox" produces the real `SetReadinessAnswer` action list as a downloadable
 * world file, which the replay screen imports. No browser globals: the download is a data URI
 * on an anchor, so this file touches neither `window` nor `document`.
 */

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import type { AssumptionValue } from "@/core/events";
import { Badge, Callout, Card, EmptyState, SectionHeader } from "@/components/ui";
import {
  readinessAdoptionSpec,
  readinessCheckFor,
  READINESS_CAVEAT,
  READINESS_INTRO,
  START_OVER_HREF,
} from "@/view/public";

type Answers = Readonly<Record<string, AssumptionValue>>;

const VERDICT_TONE = {
  met: "ok",
  unmet: "warn",
  unknown: "neutral",
} as const;

const VERDICT_LABEL = {
  met: "Met",
  unmet: "Not met",
  unknown: "Open",
} as const;

const WEIGHT_LABEL = {
  blocker: "Blocks the filing",
  caution: "Where it stalls",
  context: "Changes the rest",
} as const;

export function ReadinessCheck() {
  const [answers, setAnswers] = useState<Answers>({});
  const [showAdoption, setShowAdoption] = useState(false);

  const view = useMemo(() => readinessCheckFor(answers), [answers]);
  const result = view.result;

  const setAnswer = useCallback((key: string, value: AssumptionValue) => {
    setAnswers((prev) => ({ ...prev, [key]: value }));
    setShowAdoption(false);
  }, []);

  const clear = useCallback(() => {
    setAnswers({});
    setShowAdoption(false);
  }, []);

  const answered = view.questions.filter((q) => q.answered);
  const met = view.questions.filter((q) => q.verdict === "met");
  const blockers = view.questions.filter(
    (q) => q.verdict === "unmet" && q.weight === "blocker"
  );
  const cautions = view.questions.filter(
    (q) => q.verdict === "unmet" && q.weight === "caution"
  );

  const spec = useMemo(() => readinessAdoptionSpec(answers, 101), [answers]);
  const specJson = useMemo(() => JSON.stringify(spec, null, 2), [spec]);
  const specHref = `data:application/json;charset=utf-8,${encodeURIComponent(specJson)}`;

  return (
    <Card padding="none">
      <div className="border-b border-border px-4 py-3 sm:px-5">
        <p className="text-[0.8125rem] leading-relaxed text-fg-muted">{READINESS_INTRO}</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-fg-faint">
          <span data-engine-value={answered.length}>
            <span className="font-medium text-fg-muted">{String(answered.length)}</span> of{" "}
            <span className="font-medium text-fg-muted">{String(view.questions.length)}</span>{" "}
            answered
          </span>
          <span data-engine-value={met.length}>
            <span className="font-medium text-ok">{String(met.length)}</span> met
          </span>
          <span data-engine-value={blockers.length}>
            <span className="font-medium text-warn">{String(blockers.length)}</span> blocking
          </span>
          <span data-engine-value={cautions.length}>
            <span className="font-medium text-warn">{String(cautions.length)}</span> where it
            stalls
          </span>
          {answered.length > 0 ? (
            <button
              type="button"
              onClick={clear}
              className="underline underline-offset-2 transition-colors hover:text-fg"
            >
              Clear answers
            </button>
          ) : null}
        </div>
      </div>

      <ol className="divide-y divide-border">
        {view.questions.map((q, i) => (
          <li key={q.questionKey} className="px-4 py-3.5 sm:px-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex min-w-0 gap-2.5">
                <span className="mt-0.5 shrink-0 font-mono text-2xs text-fg-faint">
                  {String(i + 1)}
                </span>
                <div className="min-w-0">
                  <p className="text-[0.8125rem] font-medium leading-relaxed text-fg">
                    {q.prompt}
                  </p>
                  <p className="mt-0.5 text-2xs text-fg-faint">{WEIGHT_LABEL[q.weight]}</p>
                </div>
              </div>
              <Badge tone={VERDICT_TONE[q.verdict]} size="sm">
                {VERDICT_LABEL[q.verdict]}
              </Badge>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5 pl-0 sm:pl-7">
              {q.kind === "bool" ? (
                <>
                  <ChoiceButton
                    active={q.answerLabel === "Yes"}
                    label="Yes"
                    onSelect={() => {
                      setAnswer(q.questionKey, { t: "bool", b: true });
                    }}
                  />
                  <ChoiceButton
                    active={q.answerLabel === "No"}
                    label="No"
                    onSelect={() => {
                      setAnswer(q.questionKey, { t: "bool", b: false });
                    }}
                  />
                </>
              ) : (
                q.choices.map((c) => (
                  <ChoiceButton
                    key={c.value}
                    active={q.answerLabel === c.label}
                    label={c.label}
                    onSelect={() => {
                      setAnswer(q.questionKey, { t: "text", s: c.value });
                    }}
                  />
                ))
              )}
            </div>

            {q.answered ? (
              <p className="mt-2.5 border-l-2 border-border pl-3 text-[0.8125rem] leading-relaxed text-fg-muted sm:ml-7">
                {q.message}
              </p>
            ) : null}

            <p className="mt-2 text-2xs leading-relaxed text-fg-faint sm:ml-7">
              {q.citationNote}{" "}
              <a
                href={q.citationSource}
                rel="nofollow noreferrer"
                className="underline underline-offset-2 hover:text-fg-muted"
              >
                Source
              </a>
              , last checked {q.lastVerified}.
            </p>
          </li>
        ))}
      </ol>

      <div className="border-t border-border px-4 py-4 sm:px-5">
        {answered.length === 0 || result === null ? (
          <EmptyState
            compact
            title="No result yet"
            description="Answer at least one question above. Nothing is scored until you do, and an unanswered question is never counted as a pass."
          />
        ) : (
          <>
            <SectionHeader level={3} title={result.headline} />
            {result.nextSteps.length > 0 ? (
              <ol className="mt-2.5 space-y-2">
                {result.nextSteps.map((step) => (
                  <li
                    key={step}
                    className="border-l-2 border-accent-line pl-3 text-[0.8125rem] leading-relaxed text-fg-muted"
                  >
                    {step}
                  </li>
                ))}
              </ol>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowAdoption((v) => !v);
                }}
                className="rounded-md bg-accent px-3 py-1.5 text-2xs font-medium text-accent-fg transition-opacity hover:opacity-90"
              >
                {showAdoption ? "Hide the sandbox file" : "Carry this into the sandbox"}
              </button>
              <Link
                href={START_OVER_HREF}
                className="rounded-md border border-border-strong px-3 py-1.5 text-2xs font-medium text-fg transition-colors hover:bg-surface-2"
              >
                Open the default demo
              </Link>
            </div>

            {showAdoption ? (
              <div className="mt-3 space-y-2">
                <Callout tone="info" compact title="What this file is">
                  Your answers become{" "}
                  <span data-engine-value={spec.events.length} className="font-medium">
                    {String(spec.events.length)}
                  </span>{" "}
                  <span className="font-mono">SetReadinessAnswer</span> actions against rulebook{" "}
                  {spec.rulesVersion}. Download it and import it on the replay screen, and the
                  sandbox replays them as if you had answered inside it. They are recorded as
                  your statements, never as verified facts about you.
                </Callout>
                <pre className="max-h-56 overflow-auto rounded-md border border-border bg-surface-2 p-3 font-mono text-2xs leading-relaxed text-fg-muted">
                  {specJson}
                </pre>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={specHref}
                    download="panelist-readiness.json"
                    className="rounded-md border border-border-strong px-3 py-1.5 text-2xs font-medium text-fg transition-colors hover:bg-surface-2"
                  >
                    Download the file
                  </a>
                  <Link
                    href="/replay"
                    className="rounded-md border border-border-strong px-3 py-1.5 text-2xs font-medium text-fg transition-colors hover:bg-surface-2"
                  >
                    Go to replay history to import it
                  </Link>
                </div>
              </div>
            ) : null}

            <p className="mt-4 border-t border-border pt-3 text-2xs leading-relaxed text-fg-faint">
              {READINESS_CAVEAT}
            </p>
          </>
        )}
      </div>
    </Card>
  );
}

function ChoiceButton({
  label,
  active,
  onSelect,
}: {
  readonly label: string;
  readonly active: boolean;
  readonly onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={
        active
          ? "rounded-md bg-accent-soft px-2.5 py-1 text-2xs font-medium text-accent ring-1 ring-accent-line"
          : "rounded-md bg-surface-2 px-2.5 py-1 text-2xs font-medium text-fg-muted ring-1 ring-border transition-colors hover:text-fg"
      }
    >
      {label}
    </button>
  );
}
