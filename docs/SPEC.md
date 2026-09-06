# Panelist — Build Spec (v4, operative)

Product of four debate rounds: 3 adversarial reviewers + Codex (R1), a counter-reviewer +
an evaluation-methodology specialist + Codex (R2), a pre-build reviewer + Codex (R3).
This document is what the build agents read. Where it contradicts PLAN-v1..v3, this wins.

---

## 1. WHAT IT IS

**Panelist — own your panel.** A working sandbox for the first 180 days of a therapy
practice's insurance life: get credentialed under your own NPI and tax ID, find out why
money is stuck, and decide whether holding your own contract beats joining a platform.

Source: IdeaBrowser 2026-09-05 idea of the day — *"an agent sidekick that files every
application and helps therapists get paid."*

**Positioning wedge (from competitive research):** managed platforms (Headway, Alma, Grow,
Rula) hold the payer contract under *their* tax ID; the clinician bills through the
platform's group NPI. Leaving can mean losing insurance coverage for existing clients.
Meanwhile no behavioral-health credentialing pure-play exists — Medallion/CertifyOS/
Verifiable sell only to payers and health systems. Panelist is for clinicians who want
their own contracts.

## 2. NON-NEGOTIABLE GROUND RULES

1. **Everything on screen is computed.** No authored results. Inputs are constants in
   `data/rulebook/` with a citation URL and `lastVerified`.
2. **Reasoning produces ranked hypotheses, never a "traceback."** CO-B7 does not prove an
   effective-date gap; it says the payer considered the provider ineligible for that
   service on that date. "Insufficient evidence" is a first-class output.
3. **The simulator is blind.** `engine/` has no import path to ground truth. Proven by a
   CI tripwire, not asserted.
4. **Fictional entities inside the simulation.** All payers, plans, people, practices and
   claims in the sandbox are invented. Real company names appear ONLY in the cited rulebook
   and the Independence Analyzer, under the three-tier sourcing rule (§7).
5. **No billing instructions.** No "bill under a supervisor," no "convert to self-pay."
   Panelist shows exposure, deadlines and options with consequences. Decision support only.
6. **No LLM inside the world.** All generated artifacts are deterministic templates.
7. **Zero real PHI.** Everything synthetic, stated on every revenue surface.

## 3. ARCHITECTURE — four names, two enforced boundaries

    sim/
      internal/causal/**   HIDDEN CAUSES. Owner: agent AS only.
      internal/world/**    mechanical world (clock, claim lifecycle, expiry). Per-domain owners.
      index.ts             exports observe() only. Foundation-owned, then frozen.
    engine/                reasoning + ALL arithmetic. one file per domain, one owner.
    view/                  presentation shaping. one file per domain. NO arithmetic. No barrel.
    app/                   UI. May import view/ only.
    data/rulebook/         cited constants
    eval/                  scoring harness (may import sim/internal/causal)

**Boundary 1:** nothing outside `sim/` and `eval/` imports `sim/internal/causal/**`.
**Boundary 2:** `app/**` imports `view/**` only — never `engine/**` or `sim/**`.

Enforced by `eslint-plugin-import` `no-restricted-paths` (path-based; `no-restricted-imports`
is defeated by `../../`) **plus `madge` transitive-closure** — a one-hop lint misses
`engine → sim/index → sim/internal`.

### The tripwire (Foundation writes this before any agent starts)
`ci/tripwire.mjs` plants four violations in turn, asserts the guard **fails**, removes them,
asserts it **passes**:
1. `engine/__tripwire.ts` importing `sim/internal/causal/*` → ESLint must error
2. the same via a `sim/index.ts` re-export chain → **madge** must error
3. `app/__tripwire.tsx` importing `engine/*` → ESLint must error
4. `view/__tripwire.ts` containing `a * b` → no-arithmetic rule must error

*A guard that silently resolves nothing passes green forever. Without the tripwire we could
ship a product whose central claim was never checked.*

### Determinism
- **Integer epoch-day clock.** `state.today: number`; dates are `YYYY-MM-DD`; date math is
  integer arithmetic in `engine/dates.ts`. `Date` banned elsewhere (Vercel is UTC, the
  browser is local — a `Date` in a component is a hydration bug *and* a wrong deadline).
- **Integer cents**, branded `Cents = number & {__cents}`, one `roundHalfAwayFromZero`
  (`Math.round(-0.5) === -0`, wrong for write-offs). Rounding at exactly one boundary.
- **RNG keyed by stable identity, not event index**:
  `rand(seed, entityId, simDay, purpose)`. Indexing by event position would mean adding a
  note shifts every later draw and `AdvanceClock(30) ≠ 30 × AdvanceClock(1)`.
- **`step` is total, never throws.** Invalid events → recorded no-ops in `state.rejected[]`.
  A shared URL must never brick.
- Event union frozen in Foundation; additions only.
- `world = events.reduce(step, initial(seed))`, memoized by **(seed, rulesVersion,
  prefixDigest)** — prefix *length* is not a cache identity.
- Arrays + total-order comparators tie-breaking on `id`; canonical stringify for hashing.
- `Day = {iso, display, fromToday, tone}` — kept, because `fromToday` is exactly the value
  agents recompute wrongly against the wall clock. `Money` as an opaque object is **not**
  used: `a.cents + b.cents` compiles, so it prevented nothing.

### Persistence — no database
`WorldSpec = {v, seed, rulesVersion, events}` in `location.hash`, mirrored to
`localStorage` under a scenario-namespaced key.
- Precedence: **URL hash > localStorage > scenario default.**
- Version envelope: a link from an older `rulesVersion` shows a banner + "replay under
  current rules."
- Bounded: ≤64 KiB encoded, ≤256 KiB decompressed, ≤500 events, ≤730 advanced days.
  Corrupt/oversized/mismatched → a recoverable screen with "start over," never a blank page.
- The download is **replay history**, not an audit trail.

Four scenarios compiled into the bundle (these are the reliable demo — they cannot cold-start
or expire): `/demo/solo-lmft-tulsa` (**default**), `/demo/psyd-sacramento`,
`/demo/denial-heavy-group`, `/demo/cold-start`.

**Cold start is designed, not empty:** no data *in Panelist* ≠ no data at the practice.
It imports a small roster + evidence, requires resolving one ambiguous mapping, and yields
a real first task.

### Client/server boundary (decided now, not at hour six)
Foundation ships exactly one `WorldProvider.tsx` (`'use client'`, reads the hash in
`useEffect`), one `<ClientOnly>` with a stable skeleton, one `useWorld()`.
**Every page.tsx is a 5-line shell rendering `<ClientOnly><Screen/></ClientOnly>`.**
No agent file may touch `location`/`window` outside `WorldProvider`.

### Tailwind v4 (no config file)
`app/globals.css` holds `@import "tailwindcss";` + a complete `@theme` token block.
`postcss.config.mjs` = `{ plugins: { "@tailwindcss/postcss": {} } }`.
CI greps **fail** on: `tailwind.config`, `@tailwind `, `theme.extend`, `bg-opacity-`, and any
`#rrggbb` literal under `app/**`/`components/**`. Agents **compose** `components/ui/**`
(Card, StatTile, DataTable, Badge, MoneyText, DayChip, EmptyState, ErrorState) — they do not
invent styling. This also prevents nine agents shipping nine visual languages.

## 4. THE REASONING MODEL

Enrollment state at full grain:
**(provider × payer × product/network × TIN × location × dateRange).** That grain mismatch
is where CO-B7 is actually born; a payer-grain catalog cannot express it.

Investigation loop (mandatory foundation, not breadth):
> identify related claims → preserve competing explanations → request discriminating
> evidence → update or split → record a proposed correction → observe the outcome

It must distinguish a **suspected common cause** from a **confirmed shared defect** —
otherwise one investigation over twelve claims is a way to propagate one wrong assumption
twelve times. Opening an investigation never implies anything changed at the payer.

Evidence is **partial** (status often simply unknown), **contradictory** (welcome letter says
9/1, portal says 10/15, the rep says pending — reps are wrong ~30% of the time in the
generator, and that rate is published in SPEC), **laggy** (roster loads days after the
effective date and is invisible), and **costly** (a call takes an action and may return
nothing).

## 5. THE INDEPENDENCE ANALYZER (headline)

Compare *join a platform* vs *hold your own contract*. Output is a **break-even session
volume** plus a **sensitivity statement** — *"holding your own contract beats the platform
above 9 sessions/week; below that the platform wins"* — plus an **exit-cost panel**: what is
tied to the platform's tax ID and what happens to those clients if you leave.

**Every named-platform figure is a user-editable input with a cited default.** This is both
the honest design and the legal de-risker: a factual assertion becomes a modeling assumption
the user owns.

Rejected: v1's NPV "sequencing optimizer" as headline. Three of its four inputs (contracted
commercial rate, county BH member share, panel closure status) are unknowable, and wrapping
them in an NPV manufactures precision from assumptions. Scenario ranking survives as a
secondary surface with an editable assumptions drawer.

**Provenance goes on inputs, not outputs.** Five badge states on every number is confetti.
The rulebook and assumptions drawer carry badge + citation + `lastVerified`; output numbers
carry at most one subtle marker meaning "depends on an assumption you can edit."

## 6. EVAL — small, honest, pre-registered

`npm run eval` → `eval/results/latest.json` → `/eval`. N = 300 sealed seeds `[5000,5299]`,
denial-cause task only.

**Three headline numbers, each with a cluster-bootstrap 95% CI at world level:**
- **harm rate** = `P(top-1 wrong ∧ confidence ≥ 0.7)` — the hero number, not accuracy
- **`P(confidence ≥ 0.7 | truth = OTHER_UNMODELED)`** — *when the real cause was something we
  never modeled, how often did we confidently assert one anyway.* The most honest number the
  project can publish. Never cut.
- **top-1 accuracy**, charted beside **B0** (majority class) and **B1** (denial-code lookup —
  i.e. the v1 "traceback" strawman). Visible headroom is the credibility.

Generator design that makes it non-trivial: ~5% `OTHER_UNMODELED` causes outside the engine's
vocabulary; ~15% member-side "nothing is wrong with your enrollment" cases (prevents learning
"it's always credentialing"); ~5% conjunctive two-cause cases; deliberate collision families.

- **Losses are the default tab.** Wins second.
- `eval/TARGETS.md` committed **before** the first `engine/` commit; provable from git history.
- **CI asserts top-1 < 0.85** — anything higher is a fingerprint leak, not a result.
- **Twin-world indistinguishability** lives in the Vitest suite, not the eval: group worlds by
  `canonicalHash(observedEvidence)`, keep groups with ≥2 different truths, assert identical
  engine output within each group. Same observations + different answers = a proven leak.
  It survives total eval collapse. v2's `evidence ⊆ observed` is kept but renamed
  `citations_are_real` — it checks the citation set, not the decision function, and is
  vacuously satisfiable by citing nothing.

**The honesty paragraph ships verbatim on `/eval`:**
> **How independent is this, really?** One person specified both the simulator and the
> reasoning engine, so this is not a blind trial and we do not claim it is. What we can prove
> is narrower and mechanical. `engine/` has no import path to the ground-truth generator —
> checked in CI against a deliberately planted violation that must fail the build. The engine
> produces identical output across worlds that produce identical observations, so its answers
> cannot depend on anything an operator could not see. The targets on this page were committed
> before the first line of `engine/` was written. And roughly 5% of the simulator's causes are
> outside the engine's vocabulary entirely. Treat this as a well-instrumented self-assessment,
> not an external benchmark.

## 7. COMPETITIVE CLAIMS — three tiers (legal design)

The exposure is Lanham Act §43(a)(1)(B) false advertising and republication liability, not
defamation. So:

- **Tier A — Documented.** The company's own published words, verbatim, ≤1 sentence, with URL
  + retrieval date. Word marks only; **no logos, no brand colors, no trade dress.**
- **Tier B — Reported.** Named publication, attributed inline, reporting-the-report — never
  adopted as our own assertion.
- **Tier C — Practitioner reports.** Anonymized, aggregated, **linked not quoted**, and
  **feeding zero calculations**, with an explicit "unverified, not a representative sample."

Footer everywhere: *"Panelist is not affiliated with, endorsed by, or sponsored by any
platform named. All marks belong to their owners."* Plus a `/methodology` page and a
corrections address.

**Fabricated-stat guard:** IdeaBrowser's "68,000 new therapists since 2024" is unverified and
likely fabricated — it must not appear. The "+57% providers per 100k since 2018" claim is
verified exactly (America's Health Rankings, 230.5 → 362.6, Sept 2018–Sept 2025) and may be
cited.

## 8. AGENTS — 9 parallel, zero shared files

Foundation pre-creates and stubs every file that would otherwise need appending —
`engine/step.ts` (full dispatch table), `data/rulebook/index.ts`, `app/nav.config.ts`,
all nine `engine/handlers/<d>.ts`, all nine `view/<d>.ts` with real signatures.

Each agent owns exactly:
`sim/internal/world/<d>.ts` · `engine/handlers/<d>.ts` (body only) · `engine/<d>.ts` ·
`view/<d>.ts` · `data/rulebook/<d>.ts` · `app/(app)/<d>/**` · `test/<d>/**` · `fixtures/<d>/**`

| Agent | domain | owns |
|---|---|---|
| **AS** | `sim` | `sim/internal/causal/**` only — ground truth, collision families, OTHER_UNMODELED, tiers. Never writes engine/view/app. |
| **A1** | `credentialing` | pipeline, stall detection, readiness, days-to-first-dollar, recred calendar, panel-closure packet |
| **A2** | `enrollment` | enrollment grain, denial triage → hypotheses, discriminating evidence, investigations, work queue. **Blind to `sim/internal/causal`.** |
| **A3** | `revenue` | claims ledger, AR vs BH benchmarks, fee schedule, revenue projection, retro/hold exposure |
| **A4** | `independence` | Independence Analyzer, break-even, exit-cost panel, scenario ranking, assumptions drawer, `/methodology` |
| **A5** | `provider` | CAQH sections + 120-day attestation, gap detector, document vault, expirables radar, profile |
| **A6** | `roster` | group/roster, delegation status, bulk roster-add, propose-only approval gate |
| **A7** | `public` | landing, free readiness check, replay history UI, share UX, version banner, all empty/error states |
| **A8** | `eval` | `eval/**` + `/eval` scoreboard. Only `eval/**` and `sim/**` may import causal. |

Shared fixtures are **read-only**: *"You may read any shared fixture. You may not edit one.
If one is wrong, stop and report — do not fix it and do not work around it."*

Dependencies (A4 → A1/A3, A8 → A2) consume **Foundation-frozen stub signatures**, so nobody
blocks. This was the scheduling defect flagged in R2; it is handled structurally now.

## 9. BUDGET

| share | phase |
|---|---|
| 0–15% | Foundation, serial, one agent. Deployed green before anything else starts. |
| 15–40% | The vertical slice, integrated continuously: advance clock → CO-B7 → ranked hypotheses → request discriminating evidence → one investigation over affected claims → observed outcome. |
| 40–80% | Breadth: nine parallel vertical workstreams, each owning its domain *through the UI*. |
| 80–100% | Freeze new starts. Integration, adversarial review **against the deployed URL**, resolve every `TODO(view)`, delete anything incomplete rather than half-shipping it. |

Degradation rule (resolving the reviewers-vs-brief tension): **the brief wins on scope, the
reviewers win on order — when time is short, cut engineering ceremony, not features.**

`TODO(view)` escape hatch: an agent missing a number writes the marker and renders a
placeholder rather than computing inline. CI gate on the integration branch only.

## 10. TESTS
- Golden snapshots per scenario, **plus ≥15 independently hand-calculated numbers** in
  `fixtures/expected/handcalc.ts` (a golden captured from stubs certifies placeholders).
- **≥18 cross-check invariants** — the primary seam detector. Two prior builds went green with
  every agent's own tests passing and still produced wrong numbers, because seam bugs are
  value-level, not type-level.
- Determinism: replay-twice; full-vs-incremental; `AdvanceClock(30) === 30×AdvanceClock(1)`;
  `Date`/`Math.random`/`Intl` monkeypatched to throw in engine tests; `TZ=Pacific/Kiritimati` leg.
- One Playwright run against the **deployed** URL asserting an exact dollar string.
- `next build` (not `next dev`, not `tsc`) in CI from hour one.

## 11. ACCEPTANCE (all must pass)
1. All four `/demo/*` URLs return 200 from an unauthenticated context.
2. Fresh incognito on the default demo renders a non-zero dollar figure, zero console errors.
3. `npm ci && npm run build` exits 0 in Actions on pinned Node.
4. `tsc --noEmit` clean with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`;
   `any`/`@ts-ignore`/`as any` count 0 (or ≤3 justified).
5. `node ci/tripwire.mjs` exits 0 — all four planted violations fail the guards.
6. No sealed eval seed literal appears in `engine/ view/ app/ data/`.
7. Tests green, and green under `TZ=Pacific/Kiritimati`.
8. Goldens green; ≥15 hand-calculated numbers asserted.
9. ≥18 cross-check invariants pass.
10. Zero `TODO(view)` on main.
11. Playwright against production: advance to day 180, exact dollar string matches golden.
12. Every `nav.config.ts` entry loads, renders ≥1 `data-engine-value`, zero `data-placeholder`.
13. Copy URL after ≥20 actions → identical numbers in a clean browser context.
14. Corrupt hash / oversized payload / version mismatch each render a recoverable screen.
15. `/eval` shows N, three numbers with CIs, both baselines, losses-first, scope sentence;
    TARGETS.md commit is an ancestor of the first `engine/` commit; top-1 < 0.85 assertion passes.
16. Golden JSON contains no `NaN|Infinity|1970-01-01|-0`; NPIs are Luhn-valid; no claim dated
    after `today`; banned-copy grep clean (`traceback`, `audit trail`, `guarantee`, `68,000`).
