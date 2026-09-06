/**
 * THE DRIVER. Turns hidden truth into the artifacts an operator could hold, one day at a time.
 *
 * PURE AND STATELESS. `timelineFor` is a total function of
 * `(seed, scenarioId, startDay, pending)`; a day's observations are that timeline filtered to
 * the day. Nothing is memoized, nothing mutates at module scope, and no wall clock is read —
 * which is why the output is identical on replay and identical whether the clock advanced
 * thirty days at once or one day thirty times.
 *
 * The four properties `observe()` is required to have all live here:
 *   PARTIAL      — `unknown` and `no_information` are ordinary outcomes, not error states.
 *   CONTRADICTORY— the letter, the portal and the rep are all recorded and NONE is
 *                  authoritative. Contradictions are emitted, never resolved.
 *   LAGGY        — `issuedOn` may precede `observedOn`; the roster load is invisible and can
 *                  only be inferred from the denials that surround it.
 *   COSTLY       — a request that comes back with nothing still spent the action.
 */
import type { EpochDay } from '../../../core/brand';
import { epochDay } from '../../../core/brand';
import type { EvidenceChannel, EvidenceQuestion, SubjectRef } from '../../../core/events';
import { EVIDENCE_CHANNELS, EVIDENCE_QUESTIONS, subjectKey } from '../../../core/events';
import type { EnrollmentSegment } from '../../../core/grain';
import type {
  ApplicationId, Carc, ClaimId, ContradictionId, EvidenceRequestId, ProviderId,
} from '../../../core/ids';
import type {
  AdjudicatedLine, Adjudication, ApplicationStage, Contradiction, Evidence,
} from '../../../core/world';
import { addDays, toIso } from '../../../engine/dates';
import { cents, patientShare } from '../../../engine/money';
import { channelLatencyDays } from '../../../data/rulebook/actions';
import { channelRank } from '../../../data/rulebook/channels';
import type { SimIntent, SimObservation } from '../../types';
import { answerFor } from '../causal/answers';
import type { Truth } from '../causal/truth';
import { deriveTruth } from '../causal/truth';
import { arrivalSortKey } from '../causal/arrivals';
import { answerToken, makeEvidence, passiveEvidenceId, reactiveEvidenceId } from './evidence';
import { allowedCentsFor, FICTIONAL_COINSURANCE_BP } from './rates';
import { scenarioApplication, scenarioClaim, scenarioRoster } from './scenarios';
import { parseSubjectKey } from './subjects';

export type DriveInput = {
  readonly seed: number;
  readonly scenarioId: string;
  readonly startDay: EpochDay;
  readonly pending: readonly SimIntent[];
};

type Timed = {
  readonly day: number;
  readonly sort: string;
  readonly obs: SimObservation;
};

function isChannel(s: string): s is EvidenceChannel {
  for (const c of EVIDENCE_CHANNELS) if (c === s) return true;
  return false;
}

function isQuestion(s: string): s is EvidenceQuestion {
  for (const q of EVIDENCE_QUESTIONS) if (q === s) return true;
  return false;
}

/**
 * A request placed today can never arrive today: `advance` is called for days STRICTLY AFTER
 * the day the operator acted, so a zero-latency channel still answers tomorrow.
 */
function arrivalDay(placedOn: EpochDay, channel: EvidenceChannel): EpochDay {
  const lag = channelLatencyDays(channel);
  return addDays(placedOn, lag < 1 ? 1 : lag);
}

/* ────────────────────────────── the passive stream ────────────────────────────── */

function passive(t: Truth): readonly Timed[] {
  const arrivals = t.scheduledArrivals
    .map((a, i) => ({ a, i, k: arrivalSortKey(a, i) }))
    .slice()
    .sort((x, y) => (x.k < y.k ? -1 : x.k > y.k ? 1 : 0));

  const out: Timed[] = [];
  let evIndex = 0;
  for (const { a, k } of arrivals) {
    const day = addDays(t.startDay, a.dayOffset);
    if (a.kind === 'evidence') {
      const id = passiveEvidenceId(evIndex);
      evIndex += 1;
      const evidence: Evidence = makeEvidence({
        id,
        subject: a.subject,
        question: a.question,
        channel: a.channel,
        requestId: null,
        observedOn: day,
        issuedOn: a.issuedOffset === null ? null : toIso(addDays(t.startDay, a.issuedOffset)),
        assertedEffectiveDate: a.assertedEffectiveOffset === null
          ? null : toIso(addDays(t.startDay, a.assertedEffectiveOffset)),
        assertedTermDate: a.assertedTermOffset === null
          ? null : toIso(addDays(t.startDay, a.assertedTermOffset)),
        content: a.content,
      });
      out.push({ day, sort: `1|${k}`, obs: { o: 'evidence', evidence } });
      continue;
    }
    const segment: EnrollmentSegment = {
      key: {
        providerId: 'prv_1',
        payerId: a.payerId,
        productId: a.productId,
        tin: 'tin_1',
        locationId: 'loc_1',
      },
      status: a.status,
      effectiveFrom: addDays(t.startDay, a.effectiveFromOffset),
      effectiveToExclusive: a.effectiveToExclusiveOffset === null
        ? null : addDays(t.startDay, a.effectiveToExclusiveOffset),
      knownFrom: addDays(t.startDay, a.knownFromOffset),
    };
    out.push({ day, sort: `2|${k}`, obs: { o: 'enrollment_segment', segment } });
  }
  return out;
}

/* ────────────────────────────── answers to paid requests ────────────────────────────── */

function requestAnswer(t: Truth, x: Extract<SimIntent, { i: 'evidence_request' }>): Timed | null {
  if (!isChannel(x.channel) || !isQuestion(x.question)) return null;
  const day = arrivalDay(x.placedOn, x.channel);
  const subject: SubjectRef = parseSubjectKey(x.subjectKey) ?? { s: 'world' };
  const a = answerFor(t, x.channel, x.question, x.requestId, day);
  const requestId: EvidenceRequestId = `req_${x.requestId.slice(x.requestId.indexOf('_') + 1)}`;
  const evidence: Evidence = makeEvidence({
    id: reactiveEvidenceId(x.requestId),
    subject,
    question: x.question,
    channel: x.channel,
    requestId,
    observedOn: day,
    // A documentary channel issues a document; a phone call issues nothing.
    issuedOn: x.channel === 'rep_call' || x.channel === 'payer_portal'
      ? null : toIso(addDays(day, -1)),
    assertedEffectiveDate: a.assertedEffectiveDate,
    assertedTermDate: a.assertedTermDate,
    content: a.content,
  });
  return {
    day,
    sort: `3|${String(day).padStart(6, '0')}|${x.requestId}`,
    obs: { o: 'evidence', evidence },
  };
}

/* ────────────────────────────── applications ────────────────────────────── */

function applicationStages(
  t: Truth, x: Extract<SimIntent, { i: 'application_submitted' }>,
): readonly Timed[] {
  const model = scenarioApplication(t.scenarioId, x.applicationId);
  const approvalDays = model === null ? 75 : model.approvalDays;
  const stalls = model === null ? t.truePanelClosed : model.stalls;

  const push = (day: EpochDay, stage: ApplicationStage, effOffset: number | null): Timed => ({
    day,
    sort: `4|${String(day).padStart(6, '0')}|${x.applicationId}|${stage}`,
    obs: {
      o: 'application_stage',
      applicationId: x.applicationId,
      stage,
      onDay: day,
      effectiveIso: effOffset === null ? null : toIso(addDays(day, effOffset)),
    },
  });

  const inReview = push(addDays(x.onDay, 7), 'in_review', null);
  if (stalls) {
    // It moves once and then never again. NOTHING tells the operator why: no letter, no
    // portal note, no call-back. The absence IS the signal.
    return [inReview];
  }
  const approvedOn = addDays(x.onDay, approvalDays);
  return [
    inReview,
    push(approvedOn, 'approved', 0),
    push(addDays(approvedOn, 7), 'contract_sent', null),
  ];
}

/* ────────────────────────────── adjudication ────────────────────────────── */

function adjudicationFor(t: Truth, claimId: ClaimId, receivedOn: EpochDay): Adjudication | null {
  const model = scenarioClaim(t.scenarioId, claimId);
  if (model === null) return null;
  const denied = model.denyCarcs.length > 0;
  const lines: AdjudicatedLine[] = model.lines.map((ln) => {
    if (denied) {
      return {
        claimLineId: ln.id,
        allowedCents: 0,
        paidCents: 0,
        patientRespCents: 0,
        deductibleCents: 0,
        copayCents: 0,
        coinsuranceCents: 0,
        contractualAdjCents: ln.chargeCents,
        carcs: model.denyCarcs,
        rarcs: [],
      };
    }
    const allowed = allowedCentsFor(model.payerId, ln.cpt, model.licenseType) ?? 0;
    const share = patientShare({
      allowed: cents(allowed),
      remainingDeductible: cents(0),
      copay: cents(0),
      coinsuranceBp: FICTIONAL_COINSURANCE_BP,
    });
    return {
      claimLineId: ln.id,
      allowedCents: allowed,
      paidCents: share.planPaidCents,
      patientRespCents: share.patientRespCents,
      deductibleCents: share.deductibleApplied,
      copayCents: share.copayApplied,
      coinsuranceCents: share.coinsuranceCents,
      contractualAdjCents: ln.chargeCents - allowed,
      carcs: allowed < ln.chargeCents ? ['CO-45'] : [],
      rarcs: [],
    };
  });
  const claimLevelCarcs: readonly Carc[] = denied ? model.denyCarcs : [];
  return {
    receivedOn,
    remittanceIso: toIso(receivedOn),
    // A fictional plan's remittance reference. Derived from the claim id and the day, so it
    // carries no information about why the claim adjudicated the way it did.
    checkNumber: `RA-${claimId.slice(4)}-${String(receivedOn)}`,
    lines,
    claimLevelCarcs,
  };
}

function claimObservations(
  t: Truth, x: Extract<SimIntent, { i: 'claim_submitted' }>,
): readonly Timed[] {
  const model = scenarioClaim(t.scenarioId, x.claimId);
  const lag = model === null ? 21 : model.adjudicationDays;
  const day = addDays(x.onDay, lag);
  const adjudication = adjudicationFor(t, x.claimId, day);
  if (adjudication === null) return [];
  const out: Timed[] = [{
    day,
    sort: `5|${String(day).padStart(6, '0')}|${x.claimId}`,
    obs: { o: 'adjudication', claimId: x.claimId, adjudication },
  }];
  // The remittance is also a piece of evidence in its own right — an 835 is the payer's own
  // adjudication record, and it is the highest-prior channel there is.
  const evidence: Evidence = makeEvidence({
    id: `evd_${String(900_000 + Number(x.claimId.slice(4)))}`,
    subject: { s: 'claim', claimId: x.claimId },
    question: 'claim_status',
    channel: 'era_835',
    requestId: null,
    observedOn: day,
    issuedOn: toIso(addDays(day, -2)),
    assertedEffectiveDate: null,
    assertedTermDate: null,
    content: {
      c: 'claim_state',
      lifecycle: 'adjudicated',
      carcs: adjudication.claimLevelCarcs,
    },
  });
  out.push({
    day,
    sort: `6|${String(day).padStart(6, '0')}|${x.claimId}`,
    obs: { o: 'evidence', evidence },
  });
  return out;
}

function appealObservations(
  t: Truth, x: Extract<SimIntent, { i: 'claim_appealed' }>,
): readonly Timed[] {
  const day = addDays(x.onDay, 45);
  // An appeal only lands when the thing being appealed was a timing problem at the payer.
  // Appealing a claim that carried the wrong identity changes nothing, and the second
  // remittance says exactly what the first one did.
  const overturns = t.rootCause === 'payer.roster_load_lag'
    || t.rootCause === 'enrollment.effective_date';
  const model = scenarioClaim(t.scenarioId, x.claimId);
  const carcs: readonly Carc[] = overturns ? [] : (model === null ? ['CO-B7'] : model.denyCarcs);
  const evidence: Evidence = makeEvidence({
    id: `evd_${String(950_000 + Number(x.claimId.slice(4)) * 10 + x.level)}`,
    subject: { s: 'claim', claimId: x.claimId },
    question: 'claim_status',
    channel: 'era_835',
    requestId: null,
    observedOn: day,
    issuedOn: toIso(addDays(day, -3)),
    assertedEffectiveDate: null,
    assertedTermDate: null,
    content: { c: 'claim_state', lifecycle: 'adjudicated', carcs },
  });
  return [{
    day,
    sort: `7|${String(day).padStart(6, '0')}|${x.claimId}|${String(x.level)}`,
    obs: { o: 'evidence', evidence },
  }];
}

function rosterObservations(
  t: Truth, x: Extract<SimIntent, { i: 'roster_submitted' }>,
): readonly Timed[] {
  const model = scenarioRoster(t.scenarioId, x.rosterSubmissionId);
  const lag = model === null ? 12 : model.loadDays;
  const rejected: readonly ProviderId[] = model === null ? [] : model.rejectedProviderIds;
  const day = addDays(x.onDay, lag);
  const ack = addDays(x.onDay, 2);
  // An acknowledgement is NOT a load. The two arrive days apart and say different things.
  const ackEvidence: Evidence = makeEvidence({
    id: `evd_${String(970_000 + Number(x.rosterSubmissionId.slice(4)))}`,
    subject: { s: 'rosterSubmission', rosterSubmissionId: x.rosterSubmissionId },
    question: 'roster_load_status',
    channel: 'roster_file',
    requestId: null,
    observedOn: ack,
    issuedOn: toIso(addDays(ack, -1)),
    assertedEffectiveDate: null,
    assertedTermDate: null,
    content: { c: 'roster_load', loadedOnIso: 'unknown' },
  });
  return [
    {
      day: ack,
      sort: `8|${String(ack).padStart(6, '0')}|${x.rosterSubmissionId}`,
      obs: { o: 'evidence', evidence: ackEvidence },
    },
    {
      day,
      sort: `9|${String(day).padStart(6, '0')}|${x.rosterSubmissionId}`,
      obs: {
        o: 'roster_loaded',
        rosterSubmissionId: x.rosterSubmissionId,
        loadedOn: day,
        rejectedProviderIds: rejected,
      },
    },
  ];
}

/* ────────────────────────────── contradictions ────────────────────────────── */

/**
 * Disagreement across DIFFERENT channels about the SAME subject and question. Emitted,
 * never resolved: the welcome letter says one thing, the portal says another and the rep says
 * a third, and none of them is authoritative. Deciding is an operator act.
 */
function contradictions(items: readonly Timed[]): readonly Timed[] {
  const evidence: { readonly t: Timed; readonly e: Evidence }[] = [];
  for (const it of items) if (it.obs.o === 'evidence') evidence.push({ t: it, e: it.obs.evidence });
  evidence.sort((a, b) => {
    const d = a.e.observedOn - b.e.observedOn;
    if (d !== 0) return d;
    const r = channelRank(a.e.source.channel) - channelRank(b.e.source.channel);
    if (r !== 0) return r;
    return a.e.id < b.e.id ? -1 : a.e.id > b.e.id ? 1 : 0;
  });

  const seen = new Map<string, { readonly e: Evidence; readonly token: string }[]>();
  const out: Timed[] = [];
  for (const { e } of evidence) {
    const token = answerToken(e);
    const key = `${subjectKey(e.subject)}|${e.question}`;
    const prior = seen.get(key) ?? [];
    if (token !== null) {
      for (const p of prior) {
        if (p.e.source.channel === e.source.channel) continue;
        if (p.token === token) continue;
        const id: ContradictionId = `ctr_${p.e.id.slice(4)}x${e.id.slice(4)}`;
        const contradiction: Contradiction = {
          id,
          subject: e.subject,
          question: e.question,
          evidenceIds: [p.e.id, e.id],
          detectedOn: e.observedOn,
          resolvedOn: null,
          keptEvidenceId: null,
          rationale: null,
          reopenedOn: null,
        };
        out.push({
          day: e.observedOn,
          sort: `A|${String(e.observedOn).padStart(6, '0')}|${id}`,
          obs: { o: 'contradiction', contradiction },
        });
      }
      seen.set(key, [...prior, { e, token }]);
    } else {
      seen.set(key, prior);
    }
  }
  return out;
}

/* ────────────────────────────── the timeline ────────────────────────────── */

function timelineFor(input: DriveInput): readonly Timed[] {
  const t: Truth = deriveTruth(input.seed, input.scenarioId, input.startDay);
  const items: Timed[] = [...passive(t)];

  for (const x of input.pending) {
    switch (x.i) {
      case 'evidence_request': {
        const a = requestAnswer(t, x);
        if (a !== null) items.push(a);
        break;
      }
      case 'application_submitted': {
        items.push(...applicationStages(t, x));
        break;
      }
      case 'application_followup': {
        // A follow-up is a paid nudge, not a new fact. It produces a portal reading, which is
        // as often `unknown` as it is anything else.
        const day = addDays(x.onDay, 2);
        const appId: ApplicationId = x.applicationId;
        const evidence: Evidence = makeEvidence({
          id: `evd_${String(980_000 + Number(appId.slice(4)) * 100 + (x.onDay % 100))}`,
          subject: { s: 'application', applicationId: appId },
          question: 'application_status',
          channel: 'payer_portal',
          requestId: null,
          observedOn: day,
          issuedOn: null,
          assertedEffectiveDate: null,
          assertedTermDate: null,
          content: answerFor(t, 'payer_portal', 'application_status', `fu_${appId}`, day).content,
        });
        items.push({
          day,
          sort: `B|${String(day).padStart(6, '0')}|${appId}`,
          obs: { o: 'evidence', evidence },
        });
        break;
      }
      case 'claim_submitted': {
        items.push(...claimObservations(t, x));
        break;
      }
      case 'claim_appealed': {
        items.push(...appealObservations(t, x));
        break;
      }
      case 'roster_submitted': {
        items.push(...rosterObservations(t, x));
        break;
      }
      default: {
        const never: never = x;
        void never;
        break;
      }
    }
  }

  items.push(...contradictions(items));
  return items.slice().sort((a, b) => {
    const d = a.day - b.day;
    if (d !== 0) return d;
    return a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0;
  });
}

/** Everything the world hands over on EXACTLY `day`. */
export function driveDay(input: DriveInput, day: EpochDay): readonly SimObservation[] {
  const out: SimObservation[] = [];
  for (const it of timelineFor(input)) if (it.day === day) out.push(it.obs);
  return out;
}

/** Everything observable from the start of the world through `day`, in arrival order. */
export function driveThrough(input: DriveInput, day: EpochDay): readonly SimObservation[] {
  const out: SimObservation[] = [];
  for (const it of timelineFor(input)) if (it.day <= day) out.push(it.obs);
  return out;
}

/** Test/eval-only accessor. Nothing under `src/engine/**` can reach this. */
export function truthOf(input: DriveInput): Truth {
  return deriveTruth(input.seed, input.scenarioId, epochDay(input.startDay));
}
