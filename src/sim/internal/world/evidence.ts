/**
 * THE BLINDNESS MEMBRANE, construction side.
 *
 * Every artifact the operator can hold is built here, and nothing built here may carry a
 * fingerprint of the cause. Specifically FORBIDDEN, because each of them would let a reasoner
 * cheat while still passing a naive citation check:
 *   - an `id` that encodes the cause (ids are positional and cause-independent)
 *   - a `sourceRuleId` or a `_debug` field of any kind
 *   - a sub-day timestamp
 *   - cause-dependent ordering, or a cause-dependent array length
 *
 * `observedOn` is the day the OPERATOR could first see the artifact. `issuedOn` may PRECEDE it
 * — that gap is the roster-load story, and it is the only trace the lag leaves.
 */
import type { EpochDay, IsoDate } from '../../../core/brand';
import type { EvidenceChannel, EvidenceQuestion, SubjectRef } from '../../../core/events';
import type { EvidenceId, EvidenceRequestId } from '../../../core/ids';
import type { Evidence, EvidenceContent } from '../../../core/world';
import { channelActionCost, channelLatencyDays } from '../../../data/rulebook/actions';
import { channelPrior, channelRank } from '../../../data/rulebook/channels';

/** Passive artifacts occupy `evd_1 .. evd_499`; answers to paid requests start at `evd_500`. */
export const REACTIVE_ID_BASE = 500;

export function passiveEvidenceId(index: number): EvidenceId {
  return `evd_${String(index + 1)}`;
}

/**
 * Answers are numbered from the REQUEST, which the operator minted. That is deliberate: it is
 * information the operator already had, so it leaks nothing about the cause.
 */
export function reactiveEvidenceId(requestId: string): EvidenceId {
  const tail = requestId.slice(requestId.indexOf('_') + 1);
  const n = Number(tail);
  if (Number.isInteger(n) && n > 0) return `evd_${String(REACTIVE_ID_BASE + n)}`;
  let h = 2166136261;
  for (let i = 0; i < requestId.length; i += 1) {
    h ^= requestId.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `evd_${String(REACTIVE_ID_BASE + (h % 100_000) + 1000)}`;
}

/**
 * A locator names WHERE the artifact lives, the way a portal reference or a call log entry
 * would. It is built from the channel, the question and the day and from nothing else, so two
 * worlds in the same collision family produce identical locators.
 */
function locatorFor(channel: EvidenceChannel, question: EvidenceQuestion, day: EpochDay): string {
  return `${channel}/${question}/${String(day)}`;
}

export type EvidenceInput = {
  readonly id: EvidenceId;
  readonly subject: SubjectRef;
  readonly question: EvidenceQuestion;
  readonly channel: EvidenceChannel;
  readonly requestId: EvidenceRequestId | null;
  readonly observedOn: EpochDay;
  readonly issuedOn: IsoDate | null;
  readonly assertedEffectiveDate: IsoDate | null;
  readonly assertedTermDate: IsoDate | null;
  readonly content: EvidenceContent;
};

export function makeEvidence(i: EvidenceInput): Evidence {
  const prior = channelPrior(i.channel);
  return {
    id: i.id,
    subject: i.subject,
    question: i.question,
    source: {
      channel: i.channel,
      locator: locatorFor(i.channel, i.question, i.observedOn),
      requestId: i.requestId,
      // Copied in AT OBSERVATION TIME so replay is stable across rulesVersion changes.
      priorCorrectBp: prior === null ? 5000 : prior.priorCorrectBp,
      isDocumentary: prior !== null && prior.isDocumentary,
    },
    observedOn: i.observedOn,
    issuedOn: i.issuedOn,
    assertedEffectiveDate: i.assertedEffectiveDate,
    assertedTermDate: i.assertedTermDate,
    content: i.content,
    supersedes: null,
    supersededBy: null,
    supersessionBasis: 'none',
    contradictionIds: [],
    cost: {
      actions: i.requestId === null ? 0 : channelActionCost(i.channel),
      latencyDays: channelLatencyDays(i.channel),
      moneyCents: 0,
    },
    confirmation: {
      criterion: prior === null ? 'never_confirming' : prior.criterion,
      requiresCorroborationFrom: prior === null ? [] : prior.requiresCorroborationFrom,
      minimumCorroboratingSources: prior === null ? 1 : prior.minimumCorroboratingSources,
    },
    ord: [i.observedOn, channelRank(i.channel), i.id],
  };
}

/**
 * The comparable answer a piece of evidence gives, reduced to a token. `null` means the
 * evidence says nothing that could disagree with anything — `unknown` and `no_information` are
 * REAL outcomes and are never treated as a contradiction.
 */
export function answerToken(e: Evidence): string | null {
  const c = e.content;
  switch (c.c) {
    case 'enrollment_state': return c.state === 'unknown' ? null : `state:${c.state}`;
    case 'effective_date': return c.dateIso === 'unknown' ? null : `eff:${c.dateIso}`;
    case 'term_date': return c.inclusiveDateIso === 'unknown' ? null : `term:${c.inclusiveDateIso}`;
    case 'application_stage': return c.stage === 'unknown' ? null : `stage:${c.stage}`;
    case 'panel_state': return c.panel === 'unknown' ? null : `panel:${c.panel}`;
    case 'claim_state': return c.lifecycle === 'unknown' ? null : `claim:${c.lifecycle}|${c.carcs.join(',')}`;
    case 'fee_schedule': return c.allowedCents === 'unknown' ? null : `fee:${c.cpt}:${String(c.allowedCents)}`;
    case 'delegation': return c.delegated === 'unknown' ? null : `deleg:${String(c.delegated)}`;
    case 'roster_load': return c.loadedOnIso === 'unknown' ? null : `roster:${c.loadedOnIso}`;
    case 'no_information': return null;
    default: {
      const never: never = c;
      void never;
      return null;
    }
  }
}
