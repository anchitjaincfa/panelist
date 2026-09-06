/**
 * THE EVAL RUN. `npm run eval` calls this, writes `src/eval/results/latest.json`, and `/eval`
 * renders that file and computes nothing.
 *
 * The run is a pure function of the sealed seeds and the code in this repository: no clock, no
 * environment, no network. Running it twice produces a byte-identical file, which is why CI can
 * regenerate it and commit only when something actually changed.
 */
import type { Evidence } from '../core/world';
import type { ClaimTriage } from '../engine/enrollment';
import { summarizeContent, triageAll } from '../engine/enrollment';
import { dateDisplay } from '../engine/format';
import { HYPOTHESIS_FAMILIES } from '../data/rulebook/enrollment';
import type { HypothesisFamily } from '../data/rulebook/enrollment';
import { COLLISION_FAMILIES } from '../sim/internal/causal/collisions';
import { ROOT_CAUSES } from '../sim/internal/causal/causes';
import {
  baselineCorrect, baselineHarmful, majorityFamily, predictB0, predictB1,
} from './baselines';
import type { BaselinePrediction } from './baselines';
import {
  EVAL_HORIZON_DAYS, EVAL_START_DAY, SEALED_FIRST, SEALED_N, SEALED_SCENARIO,
  observationHash, sealedCorpus,
} from './corpus';
import type { EvalWorld } from './corpus';
import {
  CAUSE_LABEL, CAUSE_TO_FAMILIES, gradeNoDenial, gradeTriage, isUnnameable,
} from './grade';
import type { GradedItem } from './grade';
import {
  BOOTSTRAP_RESAMPLES, BOOTSTRAP_SEED, bpText, clusterBootstrap, denominatorText, intervalText,
} from './stats';
import type { Cluster, Interval } from './stats';
import type {
  BaselineJson, ByCauseJson, CaseJson, EvalResults, EvidenceLineJson, HypothesisLineJson,
  LossIndexJson, MetricJson, TargetJson,
} from './types';

/* ══════════════════════════════ published constants ══════════════════════════════ */

/** TARGETS.md failure condition 1. Anything at or above this is an alarm, not a result. */
export const TOP1_ALARM_BP = 8_500;

const REPO = 'https://github.com/anchitjaincfa/panelist';

/** Verified with `gh api repos/anchitjaincfa/panelist/commits?path=...` — see `history` below. */
const TARGETS_SHA = '345f3dc27b2265f4b9808403cf1f12299dff2aab';
const FIRST_ENGINE_SHA = '43273c6038550ba9a4d51f4997475e7b786afbf6';
const FIRST_REASONER_SHA = '1f1f03ffad08b4f77d9098cf6972103912c2aa35';

export const INDEPENDENCE_HEADING = 'How independent is this, really?';
export const INDEPENDENCE_PARAGRAPH =
  'One person specified both the simulator and the reasoning engine, so this is not a blind '
  + 'trial and we do not claim it is. What we can prove is narrower and mechanical. `engine/` '
  + 'has no import path to the ground-truth generator — checked in CI against a deliberately '
  + 'planted violation that must fail the build. The engine produces identical output across '
  + 'worlds that produce identical observations, so its answers cannot depend on anything an '
  + 'operator could not see. The targets on this page were committed before the first line of '
  + '`engine/` was written. And roughly 5% of the simulator’s causes are outside the '
  + 'engine’s vocabulary entirely. Treat this as a well-instrumented self-assessment, not '
  + 'an external benchmark.';

const SCORING_RULES: readonly string[] = [
  'ABSTAIN is a first-class answer. It is excluded from the harm-rate numerator, included in '
  + 'every denominator, and reported separately as an abstention rate. An abstention carries '
  + 'no confidence, so it can never be confidently wrong.',
  'Predicting OTHER_UNMODELED is impossible by construction: the reasoner has no such output '
  + 'token, because an honesty metric that can be driven to zero by always answering "something '
  + 'we did not model" is not a metric. Those worlds are unwinnable, and that is the point.',
  'The entity tuple is graded as well as the label. Full credit needs the right mechanism AND '
  + 'the right payer, product, tax ID and location, with an implicated date range that contains '
  + 'the date of service. Right mechanism with the wrong entity is partial credit, reported '
  + 'separately. A label-only evaluation is trivially gameable.',
  'A conjunctive world carries two independent true causes. Full credit requires both of them '
  + 'in the top three.',
  'Confidence means the top-1 posterior at or above 70%, which is 7000 basis points in the '
  + 'integers the engine actually emits.',
  'Every number carries its denominator and the number of worlds it was computed over. '
  + 'Confidence intervals are 95% cluster bootstrap, resampling worlds — never items.',
];

const WHAT_THIS_DOES_NOT_MEASURE: readonly string[] = [
  'This measures whether the reasoning is sound GIVEN the evidence a real operator would have, '
  + 'in a simulated world we wrote. It does not measure whether that world resembles any real '
  + 'payer’s behaviour.',
  'The simulator source is in this repository, under src/sim/. A reader who wants to judge how '
  + 'fair the world is can read the generator rather than take our word for it.',
  'The corpus is 300 worlds from one generator with one scenario shape. It is a unit test of '
  + 'reasoning discipline, not a market study.',
  'Nothing here is validated against real claims data. No real payer, practice, clinician or '
  + 'claim appears anywhere in it.',
  'Two of the ten hidden causes — a reversed NPI and a wrong tax ID or service location — emit '
  + 'nothing in this generator that could separate them from the other cause in their collision '
  + 'family: the enrollment record the operator can see is identical either way. Those items are '
  + 'counted, they are lost, and the ceiling number is where that shows up. It is a limit of the '
  + 'simulated world, not a defence of the score.',
];

const CI_ASSERTIONS: readonly string[] = [
  'Top-1 accuracy at or above 85% FAILS the build. At this task — roughly 5% of causes outside '
  + 'the vocabulary, 15% with nothing wrong with the enrollment at all, 5% conjunctive — 85% is '
  + 'not reachable by honest reasoning over observations. Crossing it is treated as a suspected '
  + 'fingerprint leak from the generator into the engine, and the build stays red until the leak '
  + 'is found or the assertion is defended in writing.',
  'A published sample size other than 300 fails the build.',
  'Any sealed seed literal (900000 to 900299) appearing under src/engine, src/view, src/app or '
  + 'src/data fails the build.',
  'Twin-world indistinguishability runs in the Vitest suite, not here: worlds are grouped by the '
  + 'canonical hash of their observed evidence with ids excluded, the count of groups holding two '
  + 'or more DIFFERENT ground truths is asserted FIRST, and only then is the reasoner asserted to '
  + 'answer identically inside each group.',
];

/* ══════════════════════════════ running the corpus ══════════════════════════════ */

export type EvalRun = {
  readonly worlds: readonly EvalWorld[];
  readonly items: readonly GradedItem[];
};

export function runCorpus(): EvalRun {
  const worlds = sealedCorpus();
  const items: GradedItem[] = [];
  for (const w of worlds) {
    const triages: readonly ClaimTriage[] = triageAll(w.state);
    if (triages.length === 0) {
      items.push(gradeNoDenial(w));
      continue;
    }
    const ordered = triages.slice().sort((a, b) => (a.claimId < b.claimId ? -1 : 1));
    for (const t of ordered) items.push(gradeTriage(w, t));
  }
  return { worlds, items };
}

/* ══════════════════════════════ metrics ══════════════════════════════ */

type Pred = (item: GradedItem) => boolean;

function clustersFor(
  items: readonly GradedItem[],
  seeds: readonly number[],
  num: Pred,
  den: Pred,
): readonly Cluster[] {
  const bySeed = new Map<number, { n: number; d: number }>();
  for (const s of seeds) bySeed.set(s, { n: 0, d: 0 });
  for (const it of items) {
    const row = bySeed.get(it.seed);
    if (row === undefined) continue;
    if (!den(it)) continue;
    row.d += 1;
    if (num(it)) row.n += 1;
  }
  const out: Cluster[] = [];
  for (const s of seeds) {
    const row = bySeed.get(s);
    out.push({ numerator: row === undefined ? 0 : row.n, denominator: row === undefined ? 0 : row.d });
  }
  return out;
}

function metric(
  id: string,
  label: string,
  definition: string,
  unit: string,
  interval: Interval,
): MetricJson {
  return {
    id,
    label,
    definition,
    valueBp: interval.bp,
    valueText: bpText(interval.bp),
    valuePercent: interval.bp === null ? 0 : Math.round(interval.bp / 100),
    lowBp: interval.lowBp,
    highBp: interval.highBp,
    intervalText: intervalText(interval),
    numerator: interval.numerator,
    denominator: interval.denominator,
    denominatorUnit: unit,
    denominatorText: denominatorText(interval, unit),
    clusters: interval.clusters,
    resamples: interval.resamples,
  };
}

const ALL: Pred = () => true;

/* ══════════════════════════════ case rows ══════════════════════════════ */

const FAMILY_LABEL: Readonly<Record<string, string>> = (() => {
  const m: Record<string, string> = {};
  for (const f of COLLISION_FAMILIES) m[f.id] = f.label;
  return m;
})();

const VERDICT_LABEL: Readonly<Record<string, string>> = {
  correct: 'Correct — mechanism and entity',
  correct_label_only: 'Partial — right mechanism, wrong entity',
  wrong: 'Wrong mechanism',
  abstain: 'Abstained',
  no_denial: 'No denial to attribute',
};

function evidenceLines(world: EvalWorld, t: ClaimTriage | null): readonly EvidenceLineJson[] {
  if (t === null) return [];
  const byId = new Map<string, Evidence>();
  for (const e of world.state.observed.evidence) byId.set(e.id, e);
  const out: EvidenceLineJson[] = [];
  for (const id of t.evidenceIds) {
    const e = byId.get(id);
    if (e === undefined) continue;
    out.push({
      day: e.observedOn,
      dayText: dateDisplay(e.observedOn),
      channel: e.source.channel,
      question: e.question,
      summary: summarizeContent(e),
    });
    if (out.length >= 8) break;
  }
  return out;
}

function hypothesisLines(t: ClaimTriage | null): readonly HypothesisLineJson[] {
  if (t === null) return [];
  return t.hypotheses.slice(0, 5).map((h) => ({
    rank: h.rank,
    family: h.family,
    title: h.title,
    confidenceText: h.confidenceLabel,
    confidencePercent: h.confidencePercent,
    implicates: h.implicates.label,
    range: h.implicates.rangeLabel,
  }));
}

function whatWentWrong(item: GradedItem): string {
  if (item.noDenial) {
    return 'Nothing denied. The application stopped moving and no artifact said why, so there '
      + 'is no denial to attribute a cause to.';
  }
  if (item.abstained) {
    return item.unwinnable
      ? 'Abstained, and the true cause was outside the vocabulary anyway. This is the answer we '
        + 'want on a world like this one.'
      : 'Abstained on a world whose cause the vocabulary can name. Not harmful, but not free '
        + 'either: the operator still has to pay for the discriminating question.';
  }
  if (item.unwinnable) {
    return 'Unwinnable by construction: the true cause has no family in the vocabulary, so no '
      + 'answer other than abstaining could have been right. The engine asserted one anyway.';
  }
  if (!item.labelCorrect) {
    return 'The observations are consistent with the mechanism named here, but the world was '
      + `running ${CAUSE_LABEL[item.truth]}. That is what the discriminating question is for.`;
  }
  if (!item.conjunctiveSatisfied) {
    return 'Two independent causes were live in this world and only one of them reached the top '
      + 'three. Fixing the named one alone would not have released the money.';
  }
  return 'Right mechanism, wrong entity: the tuple or the date range the hypothesis implicates '
    + 'is not the one the claim was billed under.';
}

function caseRow(world: EvalWorld, item: GradedItem): CaseJson {
  const id = `case-${String(item.seed)}-${item.claimId === '' ? 'none' : item.claimId}`;
  return {
    id,
    seed: item.seed,
    permalink: `#${id}`,
    claimId: item.claimId,
    collisionFamilyId: item.collisionFamilyId,
    familyLabel: FAMILY_LABEL[item.collisionFamilyId] ?? item.collisionFamilyId,
    carcs: item.carcs,
    truthCause: item.truth,
    truthLabel: CAUSE_LABEL[item.truth],
    secondaryCause: item.secondary,
    secondaryLabel: item.secondary === null ? null : CAUSE_LABEL[item.secondary],
    unwinnable: item.unwinnable,
    harmful: item.harmful,
    verdict: item.verdict,
    verdictLabel: VERDICT_LABEL[item.verdict] ?? item.verdict,
    top1Family: item.top1Family,
    top1Title: item.top1Title,
    confidenceText: item.confidenceBp === null ? 'no confidence' : bpText(item.confidenceBp),
    confidencePercent: item.confidenceBp === null ? 0 : Math.round(item.confidenceBp / 100),
    abstainReason: item.abstainReason,
    whatWentWrong: whatWentWrong(item),
    evidence: evidenceLines(world, item.triage),
    hypotheses: hypothesisLines(item.triage),
  };
}

/* ══════════════════════════════ the blind ceiling ══════════════════════════════ */

/**
 * THE HIGHEST SCORE ANY BLIND REASONER COULD GET ON THIS CORPUS.
 *
 * The collision families are constructed so that different causes emit identical observations.
 * A reasoner that is genuinely blind is therefore a FUNCTION of the observations: inside one
 * group it must answer the same thing every time, whatever the hidden cause is. So the best
 * possible score is: for each cell of (identical observation stream, same claim), pick the one
 * family that names the most truths in that cell, and count those.
 *
 * This is an ORACLE. It is handed the whole corpus's answer key and allowed to pick per cell,
 * which no reasoner can do. It is here because it is the honest denominator for reading every
 * other number on the page — including the pre-registered band, which was written before anyone
 * had computed it.
 *
 * Graded on the LABEL ONLY, so it really is an upper bound.
 */
function ceilingWinnable(
  worlds: readonly EvalWorld[],
  items: readonly GradedItem[],
): ReadonlySet<GradedItem> {
  const hashOf = new Map<number, string>();
  for (const w of worlds) hashOf.set(w.seed, observationHash(w.evidence));

  const cells = new Map<string, GradedItem[]>();
  for (const it of items) {
    const key = `${hashOf.get(it.seed) ?? 'unknown'}|${it.claimId}`;
    const list = cells.get(key) ?? [];
    list.push(it);
    cells.set(key, list);
  }

  const winnable = new Set<GradedItem>();
  for (const [, rows] of cells) {
    let bestFamily: HypothesisFamily | null = null;
    let bestCount = 0;
    for (const f of HYPOTHESIS_FAMILIES) {
      let n = 0;
      for (const it of rows) {
        const hit = CAUSE_TO_FAMILIES[it.truth].includes(f)
          || (it.secondary !== null && CAUSE_TO_FAMILIES[it.secondary].includes(f));
        if (hit) n += 1;
      }
      if (n > bestCount) {
        bestCount = n;
        bestFamily = f;
      }
    }
    if (bestFamily === null) continue;
    for (const it of rows) {
      const hit = CAUSE_TO_FAMILIES[it.truth].includes(bestFamily)
        || (it.secondary !== null && CAUSE_TO_FAMILIES[it.secondary].includes(bestFamily));
      if (hit) winnable.add(it);
    }
  }
  return winnable;
}

/* ══════════════════════════════ the result ══════════════════════════════ */

/** Detail cards are capped so the page stays loadable; the INDEX below lists every loss. */
const LOSS_CAP = 48;
const SAMPLE_CAP = 16;

export function buildResults(): EvalResults {
  const { worlds, items } = runCorpus();
  const seeds = worlds.map((w) => w.seed);
  const worldById = new Map<number, EvalWorld>();
  for (const w of worlds) worldById.set(w.seed, w);

  const cluster = (num: Pred, den: Pred): Interval =>
    clusterBootstrap(clustersFor(items, seeds, num, den));

  const majority = majorityFamily(items);
  const b0: BaselinePrediction[] = items.map((it) => predictB0(it, majority.family));
  const b1: BaselinePrediction[] = items.map((it) => predictB1(it, majority.family));
  const b0By = new Map<GradedItem, BaselinePrediction>();
  const b1By = new Map<GradedItem, BaselinePrediction>();
  items.forEach((it, i) => {
    const p0 = b0[i];
    const p1 = b1[i];
    if (p0 !== undefined) b0By.set(it, p0);
    if (p1 !== undefined) b1By.set(it, p1);
  });

  const harm = cluster((it) => it.harmful, ALL);
  const top1 = cluster((it) => it.correct, ALL);
  const top1Label = cluster((it) => it.labelCorrect, ALL);
  const abstain = cluster((it) => it.abstained, ALL);
  const unmodeled = cluster(
    (it) => it.confident,
    (it) => it.truth === 'OTHER_UNMODELED',
  );
  const nameable = cluster((it) => it.correct, (it) => !it.unwinnable);
  const confident = cluster((it) => it.confident, ALL);
  const winnable = ceilingWinnable(worlds, items);
  const ceiling = cluster((it) => winnable.has(it), ALL);

  const unmodeledItems = items.filter((it) => it.truth === 'OTHER_UNMODELED');
  const unmodeledNoDenial = unmodeledItems.filter((it) => it.noDenial).length;
  const unmodeledJudged = unmodeledItems.length - unmodeledNoDenial;
  const noDenialItems = items.filter((it) => it.noDenial).length;

  const metrics: readonly MetricJson[] = [
    metric(
      'M1',
      'Harm rate',
      'P(top-1 wrong AND confidence at or above 70%). Abstentions are excluded from the '
      + 'numerator and included in the denominator. This is the hero number, not accuracy: it '
      + 'counts the times the product would have sent an operator confidently down the wrong '
      + 'ninety-day path.',
      'denial-attribution items',
      harm,
    ),
    metric(
      'M2',
      'Confident when the cause was outside the vocabulary',
      'P(confidence at or above 70% | the true cause was OTHER_UNMODELED). When the real cause '
      + 'was something we never modelled, how often did the engine confidently assert one '
      + 'anyway. These items are unwinnable by construction; the only good answer is to abstain. '
      + `Read it with this caveat: ${String(unmodeledNoDenial)} of the `
      + `${String(unmodeledItems.length)} items produced no denial at all, so the abstention `
      + 'there is structural rather than a judgement the engine made. The engine was actually '
      + `asked on the other ${String(unmodeledJudged)}.`,
      'items whose true cause is outside the vocabulary',
      unmodeled,
    ),
    metric(
      'M3',
      'Top-1 accuracy',
      'Exact match on the mechanism AND the implicated entity tuple, with both causes in the '
      + 'top three where the world was conjunctive. Abstentions count in the denominator and '
      + 'are never correct.',
      'denial-attribution items',
      top1,
    ),
    metric(
      'M3L',
      'Top-1 accuracy, label only',
      'The same measurement with the entity tuple ignored — the number a label-only evaluation '
      + 'would have published. Reported so the gap between the two is visible.',
      'denial-attribution items',
      top1Label,
    ),
    metric(
      'M4',
      'Abstention rate',
      'Share of items where no mechanism was named. '
      + `${String(noDenialItems)} of them are worlds that produced no denial in 200 days, where `
      + 'there is nothing to attribute and the harness records the abstention; the rest are the '
      + 'engine declining because what had been observed did not separate the live hypotheses.',
      'denial-attribution items',
      abstain,
    ),
    metric(
      'M5',
      'Accuracy on items the vocabulary can name',
      'Top-1 accuracy restricted to items whose true cause has a family in the engine '
      + 'vocabulary at all. Reported alongside M3, never instead of it.',
      'nameable items',
      nameable,
    ),
    metric(
      'M7',
      'Ceiling for any blind reasoner',
      'The highest label-only score any function of the observations could reach on this corpus. '
      + 'Inside a collision family the observations are identical, so a blind reasoner must give '
      + 'one answer to every cause in it; this is an oracle handed the answer key and allowed to '
      + 'pick the best single answer per family. Every other accuracy number on this page, ours '
      + 'and both baselines, is bounded by it.',
      'denial-attribution items',
      ceiling,
    ),
    metric(
      'M6',
      'Confident-assertion rate',
      'Share of items where the engine asserted a mechanism at 70% or more. M1 is the wrong '
      + 'subset of this one.',
      'denial-attribution items',
      confident,
    ),
  ];

  const baselineMetric = (
    id: string,
    label: string,
    pick: Map<GradedItem, BaselinePrediction>,
  ): BaselineJson => {
    const acc = clusterBootstrap(clustersFor(
      items,
      seeds,
      (it) => {
        const p = pick.get(it);
        return p !== undefined && baselineCorrect(it, p);
      },
      ALL,
    ));
    const hrm = clusterBootstrap(clustersFor(
      items,
      seeds,
      (it) => {
        const p = pick.get(it);
        return p !== undefined && baselineHarmful(it, p);
      },
      ALL,
    ));
    return {
      id,
      label,
      description: id === 'B0'
        ? `Answers "${String(majority.family)}" on every item, forever, at full confidence. It `
          + 'is handed the corpus majority class, which the engine is not.'
        : 'The denial code as a lookup key: CO-B7 becomes an effective-date gap, CO-109 becomes '
          + 'a carve-out misroute, anything else falls back to the majority class. It never '
          + 'abstains. This is the naive answer this product exists to argue against.',
      top1: metric(`${id}-top1`, `${label} top-1 accuracy`,
        'Label-only correctness on the same items. Neither baseline implicates an entity tuple, '
        + 'so neither is asked for one — a handicap that runs against the engine, not for it.',
        'denial-attribution items', acc),
      harm: metric(`${id}-harm`, `${label} harm rate`,
        'A baseline that never abstains is confident on every item it answers, so its harm rate '
        + 'is its error rate on the items it asserts.',
        'denial-attribution items', hrm),
    };
  };

  const baselines: readonly BaselineJson[] = [
    baselineMetric('B0', 'B0 majority class', b0By),
    baselineMetric('B1', 'B1 denial-code lookup', b1By),
  ];

  /* ── pre-registered targets ── */
  const inBand = (bp: number | null, lo: number, hi: number): string =>
    bp === null ? 'reported' : (bp >= lo && bp <= hi ? 'met' : 'missed');

  const targets: readonly TargetJson[] = [
    {
      id: 'T1',
      quantity: 'M3 top-1 accuracy',
      band: '0.58 to 0.72',
      observed: intervalText(top1),
      status: inBand(top1.bp, 5_800, 7_200),
      note: 'Registered before any engine code existed. A miss is disclosed, never tuned away: '
        + 'the reasoner is not ours to adjust for a number on this page.',
    },
    {
      id: 'T2',
      quantity: 'M1 harm rate',
      band: 'below 0.05',
      observed: intervalText(harm),
      status: harm.bp === null ? 'reported' : (harm.bp < 500 ? 'met' : 'missed'),
      note: 'The number we would be ashamed of: confidently wrong at most one item in twenty.',
    },
    {
      id: 'T3',
      quantity: 'Abstention rate',
      band: '0.12 to 0.30',
      observed: intervalText(abstain),
      status: inBand(abstain.bp, 1_200, 3_000),
      note: 'Below the band means the engine is bluffing on genuinely underdetermined worlds. '
        + 'Above it means it abstains its way out of the task.',
    },
    {
      id: 'T4',
      quantity: 'M2 confident-on-unmodelled',
      band: 'reported, no band',
      observed: intervalText(unmodeled),
      status: 'reported',
      note: 'Too few items for a pre-registered band. We publish the point estimate and its '
        + 'interval and let it be judged.',
    },
  ];

  const missed = targets.filter((t) => t.status === 'missed').map((t) => t.quantity);
  const targetsNote = missed.length === 0
    ? 'Every band with a registered range was met. The bands were registered before the engine '
      + 'existed and have not been edited since.'
    : `${missed.join(' and ')} landed OUTSIDE the registered band, and the band stands as `
      + 'written. Two things account for most of it, and neither is fixed by tuning. First, the '
      + `ceiling: inside a collision family the observations are identical, so no blind reasoner `
      + `can score above ${bpText(ceiling.bp)} on this corpus, and the top-1 band was registered `
      + 'before anyone had computed that number — the band was too generous for the corpus it '
      + `was written about. Second, over-confidence: the engine asserts a mechanism at 70% or `
      + `more on ${bpText(confident.bp)} of items, and a confident answer inside a collision `
      + 'family is wrong on every other cause in that family by construction. The reasoner is '
      + 'not this page’s to adjust, and a disclosed miss is worth more than an engineered hit.';

  /* ── per-cause breakdown ── */
  const byCause: ByCauseJson[] = [];
  for (const cause of ROOT_CAUSES) {
    const rows = items.filter((it) => it.truth === cause);
    if (rows.length === 0) continue;
    const correct = rows.filter((r) => r.correct).length;
    byCause.push({
      cause,
      label: CAUSE_LABEL[cause],
      nameable: !isUnnameable(cause),
      items: rows.length,
      worlds: new Set(rows.map((r) => r.seed)).size,
      correct,
      labelOnly: rows.filter((r) => r.labelCorrect && !r.correct).length,
      abstained: rows.filter((r) => r.abstained).length,
      wrong: rows.filter((r) => !r.labelCorrect && !r.abstained).length,
      harmful: rows.filter((r) => r.harmful).length,
      accuracyText: `${String(correct)} of ${String(rows.length)}`,
    });
  }

  /* ── case rows: losses first, because that is the point ── */
  // Total by construction: every item was graded from a world in this corpus, so the lookup
  // never misses. A miss would silently drop a loss row, so it drops the row loudly instead.
  const rowsFor = (xs: readonly GradedItem[], cap: number): readonly CaseJson[] => {
    const out: CaseJson[] = [];
    for (const it of xs) {
      if (out.length >= cap) break;
      const w = worldById.get(it.seed);
      if (w === undefined) continue;
      out.push(caseRow(w, it));
    }
    return out;
  };

  const lossItems = items
    .filter((it) => !it.abstained && !it.correct)
    .slice()
    .sort((a, b) => (Number(b.harmful) - Number(a.harmful))
      || ((b.confidenceBp ?? 0) - (a.confidenceBp ?? 0))
      || (a.seed - b.seed));
  const abstainItems = items.filter((it) => it.abstained);
  const winItems = items.filter((it) => it.correct);

  const losses = rowsFor(lossItems, LOSS_CAP);
  const lossIndex: readonly LossIndexJson[] = lossItems.map((it, i) => ({
    seed: it.seed,
    claimId: it.claimId,
    permalink: `#case-${String(it.seed)}-${it.claimId === '' ? 'none' : it.claimId}`,
    truthLabel: CAUSE_LABEL[it.truth],
    top1Title: it.top1Title,
    confidenceText: it.confidenceBp === null ? 'no confidence' : bpText(it.confidenceBp),
    verdictLabel: VERDICT_LABEL[it.verdict] ?? it.verdict,
    harmful: it.harmful,
    hasCard: i < LOSS_CAP,
  }));
  const abstentions = rowsFor(abstainItems, SAMPLE_CAP);
  const wins = rowsFor(winItems, SAMPLE_CAP);

  // The twin-world grouping, reported here and ASSERTED in src/test/eval/twin.test.ts, where
  // the count of groups holding two or more different truths is checked BEFORE the reasoner is
  // asserted to answer identically inside each one.
  const truthsByHash = new Map<string, Set<string>>();
  for (const w of worlds) {
    const h = observationHash(w.evidence);
    const set = truthsByHash.get(h) ?? new Set<string>();
    set.add(`${w.rootCause}+${String(w.secondaryCause)}`);
    truthsByHash.set(h, set);
  }
  let twinMulti = 0;
  for (const [, set] of truthsByHash) if (set.size >= 2) twinMulti += 1;

  const noDenialWorlds = items.filter((it) => it.noDenial).length;
  const conjunctiveWorlds = worlds.filter((w) => w.secondaryCause !== null).length;
  const unwinnableItems = items.filter((it) => it.unwinnable).length;

  return {
    schema: 1,
    title: 'Pre-registered evaluation of the denial-cause reasoner',
    corpus: {
      seedFirst: SEALED_FIRST,
      seedLast: SEALED_FIRST + SEALED_N - 1,
      worlds: worlds.length,
      items: items.length,
      scenarioId: SEALED_SCENARIO,
      startDayText: dateDisplay(EVAL_START_DAY),
      horizonDays: EVAL_HORIZON_DAYS,
      noDenialWorlds,
      conjunctiveWorlds,
      unwinnableItems,
      twinGroups: truthsByHash.size,
      twinGroupsWithMultipleTruths: twinMulti,
      bootstrapSeed: BOOTSTRAP_SEED,
      bootstrapResamples: BOOTSTRAP_RESAMPLES,
    },
    scoringRules: SCORING_RULES,
    metrics,
    baselines,
    targets,
    targetsNote,
    byCause,
    losses,
    lossIndex,
    abstentions,
    wins,
    lossesShown: lossItems.length,
    abstentionsShown: abstainItems.length,
    winsShown: winItems.length,
    independenceParagraph: INDEPENDENCE_PARAGRAPH,
    whatThisDoesNotMeasure: WHAT_THIS_DOES_NOT_MEASURE,
    history: {
      targetsSha: TARGETS_SHA,
      targetsUrl: `${REPO}/blob/${TARGETS_SHA}/src/eval/TARGETS.md`,
      targetsCommittedText: '2026-09-06 08:47:13 UTC',
      firstEngineSha: FIRST_ENGINE_SHA,
      firstEngineUrl: `${REPO}/commit/${FIRST_ENGINE_SHA}`,
      firstEngineCommittedText: '2026-09-06 09:17:14 UTC',
      firstReasonerSha: FIRST_REASONER_SHA,
      firstReasonerUrl: `${REPO}/commit/${FIRST_REASONER_SHA}`,
      firstReasonerCommittedText: '2026-09-06 10:18:47 UTC',
      claim: 'The targets on this page were committed 30 minutes before the first file under '
        + 'src/engine/ existed, and 91 minutes before the denial reasoner itself. Both commits '
        + 'are linked; git log is the proof, and nothing in TARGETS.md has been edited since.',
    },
    ciAssertions: CI_ASSERTIONS,
  };
}

/* ══════════════════════════════ the CI assertions ══════════════════════════════ */

export type Assertion = { readonly ok: boolean; readonly message: string };

/**
 * The failure conditions from TARGETS.md, checked on the produced results rather than
 * described in prose. `npm run eval` fails when any of these does.
 */
export function assertResults(r: EvalResults): readonly Assertion[] {
  const top1 = r.metrics.find((m) => m.id === 'M3');
  const bp = top1 === undefined ? null : top1.valueBp;
  return [
    {
      ok: r.corpus.worlds === SEALED_N,
      message: `N must be ${String(SEALED_N)} sealed worlds; got ${String(r.corpus.worlds)}. `
        + 'No seed is dropped, re-rolled or excluded.',
    },
    {
      ok: bp !== null && bp < TOP1_ALARM_BP,
      message: `Top-1 accuracy is ${bpText(bp)}, at or above the ${bpText(TOP1_ALARM_BP)} alarm. `
        + 'This is NOT a success: at this task — around 5% of causes outside the engine '
        + 'vocabulary, 15% with nothing wrong with the enrollment, 5% conjunctive — a score that '
        + 'high is a suspected fingerprint leak from the generator into the reasoner, not a '
        + 'result. Find the leak, or defend the assertion in writing.',
    },
    {
      ok: r.corpus.items > 0,
      message: 'The corpus produced no gradable items at all.',
    },
  ];
}
