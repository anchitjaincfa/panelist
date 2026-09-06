/**
 * The PUBLIC simulator surface. FROZEN — CONTRACT.md §5.1.
 *
 * `engine/` may import this file and `sim/index.ts`. It may NEVER import `sim/internal/**`
 * (Boundary 1, enforced by ESLint `no-restricted-paths` PLUS a madge transitive-closure walk).
 *
 * GROUND TRUTH IS NOT HERE. `HiddenWorld` is deliberately OPAQUE: it carries no readable
 * fields, so nothing outside `sim/` can inspect a cause. Anything an operator could learn
 * arrives as a `SimObservation`.
 */
import type { EpochDay, IsoDate } from '../core/brand';
import type { EnrollmentSegment } from '../core/grain';
import type {
  ApplicationId, ClaimId, ProviderId, RosterSubmissionId,
} from '../core/ids';
import type {
  Adjudication, ApplicationStage, Contradiction, Evidence, PayerInformationRequest,
} from '../core/world';

declare const HIDDEN: unique symbol;

/**
 * Opaque handle to the simulator's private state. It has no readable structure by design.
 * Only `sim/**` and `eval/**` may unwrap it.
 */
export type HiddenWorld = { readonly [HIDDEN]: true };

/**
 * Everything the world can hand the operator on a given day. This is the COMPLETE set of
 * ways information enters `WorldState.observed`.
 */
export type SimObservation =
  | { readonly o: 'evidence'; readonly evidence: Evidence }
  | { readonly o: 'adjudication'; readonly claimId: ClaimId; readonly adjudication: Adjudication }
  | { readonly o: 'application_stage'; readonly applicationId: ApplicationId; readonly stage: ApplicationStage; readonly onDay: EpochDay; readonly effectiveIso: IsoDate | null }
  | { readonly o: 'payer_request'; readonly applicationId: ApplicationId; readonly request: PayerInformationRequest }
  | { readonly o: 'enrollment_segment'; readonly segment: EnrollmentSegment }
  | { readonly o: 'roster_loaded'; readonly rosterSubmissionId: RosterSubmissionId; readonly loadedOn: EpochDay; readonly rejectedProviderIds: readonly ProviderId[] }
  | { readonly o: 'contradiction'; readonly contradiction: Contradiction };

export type SimObservationKind = SimObservation['o'];

/** Result of moving the hidden world forward exactly one day. */
export type AdvanceResult = {
  readonly hidden: HiddenWorld;
  /** Ordered, deterministic. Ties broken on id by the producer, never by the consumer. */
  readonly observations: readonly SimObservation[];
};

/**
 * What the operator ASKED the world for. `advance` consumes these so that costly requests
 * placed today can arrive on a later day with the correct latency.
 */
export type SimIntent =
  | { readonly i: 'evidence_request'; readonly requestId: string; readonly channel: string; readonly subjectKey: string; readonly question: string; readonly placedOn: EpochDay }
  | { readonly i: 'application_submitted'; readonly applicationId: ApplicationId; readonly onDay: EpochDay }
  | { readonly i: 'application_followup'; readonly applicationId: ApplicationId; readonly channel: string; readonly onDay: EpochDay }
  | { readonly i: 'claim_submitted'; readonly claimId: ClaimId; readonly onDay: EpochDay }
  | { readonly i: 'claim_appealed'; readonly claimId: ClaimId; readonly level: 1 | 2; readonly onDay: EpochDay }
  | { readonly i: 'roster_submitted'; readonly rosterSubmissionId: RosterSubmissionId; readonly onDay: EpochDay };

export type SimInit = {
  readonly seed: number;
  readonly scenarioId: string;
  readonly startDay: EpochDay;
};
