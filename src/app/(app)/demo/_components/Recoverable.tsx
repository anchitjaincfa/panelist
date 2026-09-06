"use client";

/**
 * Every failure in this product lands here. A7.
 *
 * A corrupt hash, an oversized payload, a rulebook the reader does not recognise, an unknown
 * scenario id: each one renders an explanation and a way out. Never a blank page, never a
 * stack trace, and never a screen that leaves someone stuck inside a link they were sent.
 */

import Link from "next/link";
import { Callout, ErrorState } from "@/components/ui";
import type { ErrorStateModel } from "@/view/primitives";
import { NOT_ADVICE, scenarioIds, SYNTHETIC_DISCLOSURE } from "@/view/public";
import { SyntheticFooter } from "./SyntheticFooter";

export function Recoverable({
  error,
  diagnostic,
}: {
  readonly error: ErrorStateModel;
  readonly diagnostic?: string | undefined;
}) {
  const ids = scenarioIds();
  return (
    <>
      <ErrorState
        title={error.title}
        detail={error.body}
        diagnostic={diagnostic}
        tone="warn"
        action={
          <Link
            href={error.startOverHref}
            className="rounded-md bg-accent px-3 py-1.5 text-2xs font-medium text-accent-fg transition-opacity hover:opacity-90"
          >
            Start over
          </Link>
        }
      />

      <Callout tone="info" title="The demos are compiled in and always open">
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {ids.map((id) => (
            <li key={id}>
              <Link
                href={`/demo/${id}`}
                className="font-mono text-2xs underline underline-offset-2 hover:text-fg"
              >
                /demo/{id}
              </Link>
            </li>
          ))}
        </ul>
      </Callout>

      <SyntheticFooter disclosure={SYNTHETIC_DISCLOSURE} notAdvice={NOT_ADVICE} />
    </>
  );
}
