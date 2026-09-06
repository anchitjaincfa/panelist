/**
 * `/methodology` — how a figure about a named company gets onto a screen in this product.
 *
 * Three tiers, a corrections address, and the non-affiliation notice. This page is a server
 * component on purpose: it depends on the rulebook, not on the world, so it prerenders.
 */
import { Callout, Card, SectionHeader } from "@/components/ui";
import { defaultMethodologyView } from "@/view/independence";

export function MethodologyScreen() {
  const view = defaultMethodologyView();

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-10">
      <SectionHeader
        level={1}
        eyebrow="Method"
        title="How these figures are sourced"
        description="Panelist names real platforms in exactly one place, and it does so under rules that keep a factual claim from becoming an assertion we cannot stand behind."
      />

      {view.sections.map((s) => (
        <Card key={s.heading}>
          <h2 className="text-[0.9375rem] font-semibold tracking-[-0.006em] text-fg">
            {s.heading}
          </h2>
          <p className="mt-1.5 max-w-prose text-[0.8125rem] leading-relaxed text-fg-muted">
            {s.body}
          </p>
        </Card>
      ))}

      <Card padding="none">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-[0.9375rem] font-semibold tracking-[-0.006em] text-fg">
            Citations
          </h2>
        </div>
        <ul className="divide-y divide-border">
          {view.citations.map((c) => (
            <li key={c.label} className="px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-[0.8125rem] font-medium text-fg">{c.label}</span>
                <span
                  className="text-2xs uppercase text-fg-faint"
                  data-engine-value={c.provenance}
                >
                  {c.provenance}
                  {c.lastVerified.length > 0 ? ` · checked ${c.lastVerified}` : ""}
                </span>
              </div>
              {c.source.length > 0 ? (
                <a
                  className="mt-1 block break-all text-2xs text-fg-faint underline underline-offset-2"
                  href={c.source}
                >
                  {c.source}
                </a>
              ) : null}
              {c.note ? (
                <p className="mt-1 text-2xs leading-relaxed text-fg-faint">{c.note}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>

      <Callout tone="info" title="Corrections">
        {`Write to ${view.correctionsAddress} with the source and we will correct it or remove it.`}
      </Callout>

      <p className="text-2xs leading-relaxed text-fg-faint">{view.notAffiliatedNotice}</p>
    </main>
  );
}
