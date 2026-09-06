/**
 * The landing page. A7.
 *
 * Deliberately NOT wrapped in <ClientOnly>: it reads no world, so it renders to static HTML
 * and is legible to a crawler and to someone on a slow connection. The one interactive part,
 * the free readiness check, is a client island.
 *
 * Composition only. Every string here comes from `view/public.ts` or is copy; every number
 * carries `data-engine-value` and is counted from real fixture data.
 */
import Link from "next/link";
import {
  AppFrame,
  Badge,
  Callout,
  Card,
  SectionHeader,
  StatTile,
  StatTileGrid,
} from "@/components/ui";
import {
  HOW_IT_WORKS,
  landingView,
  MARKET_CONTEXT,
  MARKET_CONTEXT_CAVEAT,
  MARKET_CONTEXT_SOURCE,
  MARKET_CONTEXT_VERIFIED,
  MAX_ACTIONS,
  MAX_SIMULATED_DAYS,
  NOT_ADVICE,
  SYNTHETIC_DISCLOSURE,
  WHAT_IS_REAL,
} from "@/view/public";
import { ReadinessCheck } from "./(app)/demo/_components/ReadinessCheck";
import { SyntheticFooter } from "./(app)/demo/_components/SyntheticFooter";

export const metadata = {
  title: "Panelist — get on insurance panels under your own NPI and tax ID",
  description:
    "A sandbox for the first 180 days of a therapy practice's insurance life. Every rule and every computation is real and cited; the payer world and the passage of time are simulated. No real patient data.",
};

const CONTRACT_COMPARISON: readonly {
  readonly heading: string;
  readonly tone: "neutral" | "accent";
  readonly points: readonly string[];
}[] = [
  {
    heading: "Through a managed platform",
    tone: "neutral",
    points: [
      "The payer contract is held under the platform's tax ID; you bill through its group NPI.",
      "You can be seeing insured clients in weeks rather than months. That is a real advantage and this product does not pretend otherwise.",
      "The rate is the platform's rate, and it can change without you.",
      "Leaving means the contract does not come with you. Existing clients may find you are no longer in network.",
    ],
  },
  {
    heading: "Under your own NPI and tax ID",
    tone: "accent",
    points: [
      "The contract, the rate and the client relationship are yours, and you keep the whole contracted amount.",
      "Credentialing takes 90 to 150 days before the first dollar, and the waiting is not the hard part.",
      "The hard part is that a claim can deny after approval because a roster loaded late, and nothing tells you that is why.",
      "That gap is what this sandbox is built to make visible before you are living in it.",
    ],
  },
];

export default function Page() {
  const view = landingView();
  const realCount = WHAT_IS_REAL.filter((p) => p.real).length;
  const simulatedCount = WHAT_IS_REAL.filter((p) => !p.real).length;
  const scenarioCount = view.scenarios.length;

  return (
    <AppFrame>
      {/* ---- hero ---------------------------------------------------- */}
      <header className="max-w-3xl">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="info" size="sm">
            Sandbox
          </Badge>
          <Badge tone="neutral" size="sm">
            Simulated payer world
          </Badge>
          <Badge tone="ok" size="sm">
            Zero real patient data
          </Badge>
        </div>
        <h1 className="mt-4 text-2xl font-semibold leading-[1.15] tracking-[-0.02em] text-fg sm:text-[2rem]">
          {view.headline}
        </h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-fg-muted">{view.subhead}</p>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Link
            href={view.scenarios.find((s) => s.isDefault)?.href ?? "/demo/solo-lmft-tulsa"}
            className="rounded-md bg-accent px-3.5 py-2 text-[0.8125rem] font-medium text-accent-fg transition-opacity hover:opacity-90"
          >
            Open the default demo
          </Link>
          <Link
            href="#readiness"
            className="rounded-md border border-border-strong px-3.5 py-2 text-[0.8125rem] font-medium text-fg transition-colors hover:bg-surface-2"
          >
            Free readiness check
          </Link>
          <Link
            href="/replay"
            className="px-1 text-[0.8125rem] font-medium text-fg-muted underline underline-offset-4 transition-colors hover:text-fg"
          >
            Replay history
          </Link>
        </div>
      </header>

      <StatTileGrid>
        <StatTile
          label="Demo scenarios"
          value={String(view.scenarios.length)}
          detail="compiled into the bundle; none can expire"
          data-engine-value={view.scenarios.length}
        />
        <StatTile
          label="Things that are real"
          value={String(realCount)}
          tone="ok"
          detail="every rule, every computation, all cited"
          data-engine-value={realCount}
        />
        <StatTile
          label="Things that are simulated"
          value={String(simulatedCount)}
          tone="info"
          detail="payer behaviour and the passage of time"
          data-engine-value={simulatedCount}
        />
        <StatTile
          label="Simulated days available"
          value={String(MAX_SIMULATED_DAYS)}
          detail={`bounded, with at most ${String(MAX_ACTIONS)} actions per world`}
          data-engine-value={MAX_SIMULATED_DAYS}
        />
      </StatTileGrid>

      {/* ---- the wedge ----------------------------------------------- */}
      <section className="space-y-3">
        <SectionHeader
          level={2}
          eyebrow="The decision"
          title="Whose contract is it"
          description="This is the only question that changes what happens when you leave, and it is decided before you file the first application."
        />
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {CONTRACT_COMPARISON.map((col) => (
            <Card key={col.heading}>
              <div className="flex items-center gap-2">
                <Badge tone={col.tone} size="sm">
                  {col.heading}
                </Badge>
              </div>
              <ul className="mt-3 space-y-2.5">
                {col.points.map((p) => (
                  <li
                    key={p}
                    className="border-l-2 border-border pl-3 text-[0.8125rem] leading-relaxed text-fg-muted"
                  >
                    {p}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
        <p className="text-2xs leading-relaxed text-fg-faint">
          Panelist is not affiliated with, endorsed by, or sponsored by any platform named. Where
          the Independence Analyzer uses a platform figure, it is an input you can edit with a
          cited default, because a rate someone else controls is an assumption, not a fact.
        </p>
      </section>

      {/* ---- how it works -------------------------------------------- */}
      <section className="space-y-3">
        <SectionHeader
          level={2}
          eyebrow="How it works"
          title="Four moves, in order"
          description="The clock is the product. Credentialing takes 90 to 150 days, so a view that cannot move forward cannot show any of this happening."
        />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {HOW_IT_WORKS.map((step) => (
            <Card key={step.n}>
              <div className="font-mono text-2xs text-fg-faint">{step.n}</div>
              <h3 className="mt-1 text-[0.9375rem] font-semibold tracking-[-0.006em] text-fg">
                {step.title}
              </h3>
              <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-fg-muted">{step.body}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* ---- the four scenarios -------------------------------------- */}
      <section className="space-y-3">
        <SectionHeader
          level={2}
          eyebrow="The demo"
          title="Four scenarios, compiled in"
          description="Each one is a fixed seed and a fixed list of actions that reduce to the same world every time. They do not cold-start, they cannot expire, and nothing about them is fetched."
        />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {view.scenarios.map((s) => (
            <Card key={s.scenarioId} className="flex flex-col">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={s.href}
                  className="text-[0.9375rem] font-semibold tracking-[-0.006em] text-fg hover:text-accent"
                >
                  {s.title}
                </Link>
                {s.isDefault ? (
                  <Badge tone="accent" size="sm">
                    Default
                  </Badge>
                ) : null}
              </div>
              <p className="mt-1.5 flex-1 text-[0.8125rem] leading-relaxed text-fg-muted">
                {s.blurb}
              </p>
              <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-border pt-2.5 text-2xs text-fg-faint">
                <div className="flex gap-1.5">
                  <dt>Actions</dt>
                  <dd className="font-medium text-fg-muted" data-engine-value={s.actionCount}>
                    {String(s.actionCount)}
                  </dd>
                </div>
                <div className="flex gap-1.5">
                  <dt>Seed</dt>
                  <dd className="font-medium text-fg-muted" data-engine-value={s.seed}>
                    {String(s.seed)}
                  </dd>
                </div>
                <div className="flex gap-1.5">
                  <dt>Route</dt>
                  <dd className="font-mono text-fg-muted">{s.href}</dd>
                </div>
              </dl>
            </Card>
          ))}
        </div>
        <p className="text-2xs text-fg-faint" data-engine-value={scenarioCount}>
          {String(scenarioCount)} scenarios enumerated from the compiled fixture set. The action
          counts above are read from those fixtures, not written down here.
        </p>
      </section>

      {/* ---- real vs simulated --------------------------------------- */}
      <section className="space-y-3">
        <SectionHeader
          level={2}
          eyebrow="Honesty"
          title="What is real and what is simulated"
          description="Stated plainly, because a sandbox that blurs this is worse than no sandbox."
        />
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <Card>
            <div className="text-2xs font-medium uppercase text-ok">Real</div>
            <ul className="mt-2.5 space-y-3">
              {WHAT_IS_REAL.filter((p) => p.real).map((p) => (
                <li key={p.claim}>
                  <div className="text-[0.8125rem] font-medium text-fg">{p.claim}</div>
                  <p className="mt-0.5 text-[0.8125rem] leading-relaxed text-fg-muted">
                    {p.detail}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <div className="text-2xs font-medium uppercase text-info">Simulated</div>
            <ul className="mt-2.5 space-y-3">
              {WHAT_IS_REAL.filter((p) => !p.real).map((p) => (
                <li key={p.claim}>
                  <div className="text-[0.8125rem] font-medium text-fg">{p.claim}</div>
                  <p className="mt-0.5 text-[0.8125rem] leading-relaxed text-fg-muted">
                    {p.detail}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Callout title="Nothing on a screen here was written down by hand" tone="info">
          Every figure is computed from the world state by code, and every constant it is computed
          from carries a source URL and the date that source was last checked. A denial produces a
          ranked list of explanations with the evidence that would tell them apart, never a single
          asserted cause — and when the evidence does not separate them, the answer is that the
          evidence is insufficient.
        </Callout>
      </section>

      {/* ---- the readiness check ------------------------------------- */}
      <section id="readiness" className="scroll-mt-20 space-y-3">
        <SectionHeader
          level={2}
          eyebrow="Free, no sign-up"
          title="Readiness check"
          description="The same published requirements the sandbox runs on, applied to your answers, in your browser."
        />
        <ReadinessCheck />
      </section>

      {/* ---- market context ------------------------------------------ */}
      <section className="space-y-3">
        <SectionHeader level={2} eyebrow="Context" title="Why this keeps coming up" />
        <Card>
          <p className="text-[0.8125rem] leading-relaxed text-fg">{MARKET_CONTEXT}</p>
          <p className="mt-2 text-2xs leading-relaxed text-fg-faint">
            {MARKET_CONTEXT_CAVEAT} Source:{" "}
            <a
              href={MARKET_CONTEXT_SOURCE}
              className="underline underline-offset-2 hover:text-fg-muted"
              rel="nofollow noreferrer"
            >
              America&rsquo;s Health Rankings
            </a>
            , last checked {MARKET_CONTEXT_VERIFIED}. Figures that circulate alongside this one
            without a primary source do not appear anywhere in this product.
          </p>
        </Card>
      </section>

      <SyntheticFooter disclosure={SYNTHETIC_DISCLOSURE} notAdvice={NOT_ADVICE} />
    </AppFrame>
  );
}
