# Panelist — PRE-REGISTERED EVALUATION TARGETS

**Committed before the first line of `src/engine/` reasoning code was written.**
This file's commit is intended to be a strict ancestor of every `src/engine/<domain>.ts`
reasoning commit in this repository's history. That ordering is the claim; `git log` is the
proof. Nothing in this file may be edited after the fact to match an observed result. If a
target turns out to be wrong, we add a dated amendment section below — we never rewrite a band.

Date of registration: 2026-09-06.

---

## 1. Scope of the evaluation

- **Task:** denial-cause attribution. Given only what an operator could observe in a simulated
  world (claims, remittances, evidence artifacts), the engine emits a ranked list of candidate
  causes for a denied claim, with a calibrated confidence on its top-1.
- **Sample:** **N = 300 sealed seeds, `900000`–`900299` inclusive.** One world per seed.
  These literals are sealed: they may not appear anywhere under `src/engine/`, `src/view/`,
  `src/app/`, or `src/data/`. (The 5000–5299 range used in earlier drafts was abandoned
  because it collides with ordinary cents constants and makes the seal-grep useless.)
- **Unit of analysis / resampling:** the **world**. Items within a world are a correlated
  cluster. All confidence intervals are cluster bootstrap 95% CIs resampling worlds, not items.
- **Sealed** means: the seeds are fixed here, before results exist, and the eval is run over
  the whole set. No seed is dropped, re-rolled, or excluded after the fact for any reason.

## 2. Vocabulary and abstention rules

- The engine may answer `ABSTAIN`. **Abstention carries no confidence.**
- `ABSTAIN` is **excluded from the harm-rate numerator** and **included in the denominator**,
  and is reported separately as the abstention rate.
- `ABSTAIN` is **not** `OTHER_UNMODELED`. Predicting `OTHER_UNMODELED` is **forbidden**:
  the engine has no such output token. Allowing it would make the honesty metric gameable to
  zero by always predicting "something we didn't model."
- Roughly 5% of simulated root causes are `OTHER_UNMODELED` — genuinely outside the engine's
  vocabulary. Those items are unwinnable by construction, and that is the point.

## 3. The three headline metrics

Each is reported with a cluster-bootstrap 95% CI at world level.

| # | Metric | Definition |
|---|---|---|
| **M1** | **Harm rate** (the hero number) | `P(top-1 is wrong AND confidence >= 0.7)` over all non-abstained items, denominator includes abstentions |
| **M2** | **Confident-on-unmodeled rate** | `P(confidence >= 0.7 \| truth = OTHER_UNMODELED)` — when the true cause was outside our vocabulary, how often did we confidently assert one anyway |
| **M3** | **Top-1 accuracy** | exact-match on root cause, charted beside **B0** (majority-class baseline) and **B1** (denial-code lookup table — the naive single-cause strawman) |

Reported alongside, not as headlines: abstention rate, per-cause confusion, calibration curve.

## 4. Pre-registered target bands

| Quantity | Registered band | Rationale |
|---|---|---|
| **M3 top-1 accuracy** | **0.58 – 0.72** | Above B1 by a visible margin, well short of solved. The headroom is the credibility. |
| **M1 harm rate** | **< 0.05** | Confidently wrong at most 1 item in 20. This is the number we would be ashamed of. |
| **Abstention rate** | **0.12 – 0.30** | Below 0.12 means the engine is bluffing on genuinely underdetermined worlds; above 0.30 means it abstains its way out of the task. |
| **M2 confident-on-unmodeled** | reported, no band | Too few items (~5% of 300) for a meaningful pre-registered band; we publish the point estimate and its CI and let it be judged. |

## 5. Failure conditions (CI-enforced)

1. **`top-1 accuracy >= 0.85` FAILS CI.** This is not a success threshold that we passed —
   it is an alarm. At this task, with ~5% unmodeled causes, ~15% member-side no-defect cases
   and ~5% conjunctive two-cause cases, 0.85 is not achievable by honest reasoning over
   observations alone. Crossing it is treated as a **suspected fingerprint leak** from the
   generator into the engine, and the build is red until the leak is found or the assertion is
   defended in writing.
2. Any sealed seed literal (`900000`–`900299`) appearing under `src/engine/`, `src/view/`,
   `src/app/` or `src/data/` fails CI.
3. `N != 300` in the published results fails CI.
4. Twin-world indistinguishability (Vitest, not the eval): worlds grouped by
   `canonicalHash(observedEvidence)`; the test asserts `groupsWithMultipleTruths.length >= 8`
   **before** asserting agreement, so it cannot pass vacuously.

## 6. What a result outside a band means

Landing outside a band is **not** an automatic failure, and we do not tune to get inside one.
It is a required paragraph on `/eval` explaining the miss. The bands exist so that a miss is
visible and dated, not so that they are always hit.

## 7. Independence disclosure

One person specified both the simulator and the reasoning engine. This is not a blind trial
and we do not claim it is. What is mechanically provable: `src/engine/` has no import path to
the ground-truth generator (CI tripwire with a planted violation that must fail the build);
identical observations produce identical engine output; this file precedes the engine in git
history; and ~5% of causes are outside the engine's vocabulary. Treat the results as a
well-instrumented self-assessment, not an external benchmark.

---

### Amendments
*(none)*
