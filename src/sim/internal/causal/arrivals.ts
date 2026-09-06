/**
 * The shape of a SCHEDULED ARRIVAL: a thing the world will hand the operator on a given day
 * whether or not the operator asks for it. Every field is an OFFSET from the world's start
 * day, never an absolute day, so a family's script is a pure function of the family — which is
 * what makes two worlds in the same family byte-identical.
 *
 * `issuedOffset` may be SMALLER than `dayOffset`. That gap is the roster-load story: the payer
 * generated the document days before the operator could see it, and the operator can only
 * infer the lag from the denials in between.
 */
import type { EvidenceChannel, EvidenceQuestion, SubjectRef } from '../../../core/events';
import type { EnrollmentStatus } from '../../../core/grain';
import type { PayerId, ProductId } from '../../../core/ids';
import type { EvidenceContent } from '../../../core/world';

export type EvidenceArrival = {
  readonly kind: 'evidence';
  /** Days after the world's start day on which the OPERATOR can first see it. */
  readonly dayOffset: number;
  readonly channel: EvidenceChannel;
  readonly question: EvidenceQuestion;
  readonly subject: SubjectRef;
  /** May precede `dayOffset`. `null` for a channel that issues nothing. */
  readonly issuedOffset: number | null;
  readonly assertedEffectiveOffset: number | null;
  /** Payer-shaped INCLUSIVE term date offset. */
  readonly assertedTermOffset: number | null;
  readonly content: EvidenceContent;
};

export type SegmentArrival = {
  readonly kind: 'segment';
  readonly dayOffset: number;
  readonly payerId: PayerId;
  readonly productId: ProductId;
  readonly status: EnrollmentStatus;
  readonly effectiveFromOffset: number;
  readonly effectiveToExclusiveOffset: number | null;
  readonly knownFromOffset: number;
};

export type ScheduledArrival = EvidenceArrival | SegmentArrival;

/** Total order over arrivals. Deterministic, and NEVER cause-dependent. */
export function arrivalSortKey(a: ScheduledArrival, index: number): string {
  const day = String(a.dayOffset).padStart(6, '0');
  const kind = a.kind === 'evidence' ? '1' : '2';
  const tail = a.kind === 'evidence' ? `${a.channel}|${a.question}` : `${a.payerId}|${a.productId}`;
  return `${day}|${kind}|${tail}|${String(index).padStart(4, '0')}`;
}
