/**
 * THE DISCRIMINATING LAYER.
 *
 * The passive stream is keyed by collision family and therefore carries NO information about
 * which cause in the family is the real one. The only way to tell two family members apart is
 * to PAY for a targeted question — and even then the answer is partial, sometimes wrong and
 * sometimes simply absent. That is the product thesis, expressed as code.
 *
 * Reliability comes from the per-channel priors in `data/rulebook/channels.ts`. There is
 * exactly one such table; nothing here invents a second one.
 */
import type { EpochDay, IsoDate } from '../../../core/brand';
import type { EvidenceChannel, EvidenceQuestion } from '../../../core/events';
import { addDays, toIso } from '../../../engine/dates';
import { bernoulli, randInt } from '../../../engine/rng';
import { channelPrior } from '../../../data/rulebook/channels';
import { medicareAllowedCents } from '../../../data/rulebook/medicare';
import type { EvidenceContent } from '../../../core/world';
import type { Truth } from './truth';
import { REP_ERROR_DRAW_COUNT } from './truth';

export type Answer = {
  readonly content: EvidenceContent;
  readonly assertedEffectiveDate: IsoDate | null;
  readonly assertedTermDate: IsoDate | null;
  /** `true` when the source is telling the operator something that is not so. */
  readonly isWrong: boolean;
};

/** Stable, cause-independent index into the pre-drawn rep-error table. */
export function repDrawIndex(requestId: string): number {
  let h = 2166136261;
  for (let i = 0; i < requestId.length; i += 1) {
    h ^= requestId.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h % REP_ERROR_DRAW_COUNT;
}

function firstSegment(t: Truth): Truth['trueEnrollment'][number] | null {
  let best: Truth['trueEnrollment'][number] | null = null;
  for (const s of t.trueEnrollment) {
    if (best === null || s.effectiveFrom < best.effectiveFrom) best = s;
  }
  return best;
}

/** What is actually true, before any channel gets a chance to garble it. */
function truthful(t: Truth, question: EvidenceQuestion, day: EpochDay): Answer {
  const seg = firstSegment(t);
  switch (question) {
    case 'enrollment_status': {
      const state = seg === null ? 'not_started' : seg.status;
      return {
        content: { c: 'enrollment_state', state },
        assertedEffectiveDate: seg === null ? null : toIso(seg.effectiveFrom),
        assertedTermDate: null,
        isWrong: false,
      };
    }
    case 'effective_date': {
      const iso = seg === null ? 'unknown' : toIso(seg.effectiveFrom);
      return {
        content: { c: 'effective_date', dateIso: iso },
        assertedEffectiveDate: seg === null ? null : toIso(seg.effectiveFrom),
        assertedTermDate: null,
        isWrong: false,
      };
    }
    case 'term_date': {
      const end = seg === null ? null : seg.effectiveToExclusive;
      // Payers state term dates INCLUSIVE; we hold half-open. Exclusive T means inclusive T-1.
      const iso = end === null ? 'unknown' : toIso(addDays(end, -1));
      return {
        content: { c: 'term_date', inclusiveDateIso: iso },
        assertedEffectiveDate: null,
        assertedTermDate: end === null ? null : toIso(addDays(end, -1)),
        isWrong: false,
      };
    }
    case 'application_status': {
      const stage = t.truePanelClosed
        ? 'in_review'
        : t.trueEnrollment.length === 0 ? 'unknown' : 'approved';
      return {
        content: { c: 'application_stage', stage },
        assertedEffectiveDate: null, assertedTermDate: null, isWrong: false,
      };
    }
    case 'panel_status': {
      return {
        content: { c: 'panel_state', panel: t.truePanelClosed ? 'closed' : 'open' },
        assertedEffectiveDate: null, assertedTermDate: null, isWrong: false,
      };
    }
    case 'claim_status': {
      return {
        content: { c: 'claim_state', lifecycle: 'adjudicated', carcs: [] },
        assertedEffectiveDate: null, assertedTermDate: null, isWrong: false,
      };
    }
    case 'fee_schedule': {
      const allowed = medicareAllowedCents('90837');
      return {
        content: {
          c: 'fee_schedule', cpt: '90837',
          allowedCents: allowed === null ? 'unknown' : allowed,
        },
        assertedEffectiveDate: null, assertedTermDate: null, isWrong: false,
      };
    }
    case 'delegation_status': {
      return {
        content: { c: 'delegation', delegated: t.trueDelegation },
        assertedEffectiveDate: null, assertedTermDate: null, isWrong: false,
      };
    }
    case 'roster_load_status': {
      const d = t.trueRosterLoadDay;
      return {
        content: {
          c: 'roster_load',
          loadedOnIso: d === null || d > day ? 'unknown' : toIso(d),
        },
        assertedEffectiveDate: null, assertedTermDate: null, isWrong: false,
      };
    }
    default: {
      const never: never = question;
      void never;
      return {
        content: { c: 'no_information', reason: 'rep_could_not_find' },
        assertedEffectiveDate: null, assertedTermDate: null, isWrong: false,
      };
    }
  }
}

/**
 * A source that is WRONG. Not random noise — a plausible, confidently stated wrong answer, the
 * kind that sends an operator down a two-week detour.
 */
function distorted(t: Truth, question: EvidenceQuestion, day: EpochDay): Answer {
  const base = truthful(t, question, day);
  switch (base.content.c) {
    case 'enrollment_state': {
      const flipped = base.content.state === 'active' ? 'not_started' : 'active';
      return { ...base, content: { c: 'enrollment_state', state: flipped }, isWrong: true };
    }
    case 'effective_date': {
      // "It's been effective since the first of September." It has not.
      const wrong = toIso(addDays(t.startDay, -45));
      return {
        content: { c: 'effective_date', dateIso: wrong },
        assertedEffectiveDate: wrong, assertedTermDate: null, isWrong: true,
      };
    }
    case 'term_date': {
      return {
        content: { c: 'term_date', inclusiveDateIso: 'unknown' },
        assertedEffectiveDate: null, assertedTermDate: null, isWrong: true,
      };
    }
    case 'application_stage': {
      return { ...base, content: { c: 'application_stage', stage: 'approved' }, isWrong: true };
    }
    case 'panel_state': {
      const flipped = base.content.panel === 'closed' ? 'open' : 'closed';
      return { ...base, content: { c: 'panel_state', panel: flipped }, isWrong: true };
    }
    case 'delegation': {
      const d = base.content.delegated;
      return {
        ...base,
        content: { c: 'delegation', delegated: d === 'unknown' ? true : !d },
        isWrong: true,
      };
    }
    case 'roster_load': {
      return {
        content: { c: 'roster_load', loadedOnIso: toIso(addDays(t.startDay, -10)) },
        assertedEffectiveDate: null, assertedTermDate: null, isWrong: true,
      };
    }
    default: {
      return { ...base, isWrong: true };
    }
  }
}

const UNKNOWN_BY_QUESTION: Readonly<Record<EvidenceQuestion, EvidenceContent>> = {
  enrollment_status: { c: 'enrollment_state', state: 'unknown' },
  effective_date: { c: 'effective_date', dateIso: 'unknown' },
  term_date: { c: 'term_date', inclusiveDateIso: 'unknown' },
  application_status: { c: 'application_stage', stage: 'unknown' },
  panel_status: { c: 'panel_state', panel: 'unknown' },
  claim_status: { c: 'claim_state', lifecycle: 'unknown', carcs: [] },
  fee_schedule: { c: 'fee_schedule', cpt: '90837', allowedCents: 'unknown' },
  delegation_status: { c: 'delegation', delegated: 'unknown' },
  roster_load_status: { c: 'roster_load', loadedOnIso: 'unknown' },
};

/**
 * Answer one PAID question. Partial by default: a channel that cannot speak to a question
 * says `unknown`, and a call that finds nothing returns `no_information` — which still cost
 * the operator the call. There is no refund.
 */
export function answerFor(
  t: Truth, channel: EvidenceChannel, question: EvidenceQuestion,
  requestId: string, day: EpochDay,
): Answer {
  const prior = channelPrior(channel);
  const priorBp = prior === null ? 5000 : prior.priorCorrectBp;

  if (channel === 'rep_call') {
    // A rep call is `never_confirming`. Roughly one call in five comes back with nothing at
    // all, and roughly three in ten of the rest are simply wrong. Both are published.
    const nothing = randInt(t.seed, requestId, day, 'answer.repNothing', 0, 9) < 2;
    if (nothing) {
      return {
        content: { c: 'no_information', reason: 'rep_could_not_find' },
        assertedEffectiveDate: null, assertedTermDate: null, isWrong: false,
      };
    }
    const wrong = t.repErrorDraws[repDrawIndex(requestId)] === true;
    return wrong ? distorted(t, question, day) : truthful(t, question, day);
  }

  if (channel === 'payer_portal') {
    // Portals lag the adjudication system and often show a different grain. A portal that
    // cannot answer says so rather than guessing.
    const silent = randInt(t.seed, requestId, day, 'answer.portalSilent', 0, 9) < 4;
    if (silent) {
      return {
        content: UNKNOWN_BY_QUESTION[question],
        assertedEffectiveDate: null, assertedTermDate: null, isWrong: false,
      };
    }
    return truthful(t, question, day);
  }

  if (channel === 'operator_manual') {
    // The operator's own recollection is evidence about the operator, not about the payer.
    const wrong = bernoulli(t.seed, requestId, day, 'answer.selfReport', 3500);
    return wrong ? distorted(t, question, day) : truthful(t, question, day);
  }

  const errs = bernoulli(t.seed, requestId, day, 'answer.channelError', 10_000 - priorBp);
  if (errs) {
    const nothing = randInt(t.seed, requestId, day, 'answer.docNothing', 0, 9) < 5;
    if (nothing) {
      return {
        content: { c: 'no_information', reason: 'no_response' },
        assertedEffectiveDate: null, assertedTermDate: null, isWrong: false,
      };
    }
    return distorted(t, question, day);
  }
  return truthful(t, question, day);
}
