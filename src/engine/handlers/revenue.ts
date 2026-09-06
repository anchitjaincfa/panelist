/**
 * Handler slice — A3 — claims / ledger / fee schedule.
 *
 * Every handler has signature `(state, ev, ctx) => StepResult` and MUST NOT THROW. Anything
 * illegal returns `reject(code, detail)` and the reducer records it in `state.rejected`.
 *
 * A note on what is NOT rejected here: a claim may be created with a date of service in the
 * future. The scenarios do exactly that — a claim is entered for a session that is already on
 * the calendar and the clock is advanced afterwards. Rejecting it would empty the demo. What
 * IS rejected is a date that is not a real calendar date, a claim with no lines, and a second
 * claim on an id that already exists.
 */
import type { EpochDay } from '../../core/brand';
import { epochDay } from '../../core/brand';
import type { ClaimLineInput, FrequencyCode, Modifier, PlaceOfService } from '../../core/events';
import type { ClaimId } from '../../core/ids';
import type {
  ClaimAppeal, ClaimWriteOff, ObservedClaim, ObservedClaimLine, PatientPayment, StepResult,
  WorldState,
} from '../../core/world';
import { tryFromIso } from '../dates';
import type { HandlerSlice } from './kit';
import { accept, reject } from './kit';

function putClaim(state: WorldState, claim: ObservedClaim): WorldState {
  return {
    ...state,
    observed: {
      ...state.observed,
      claims: { ...state.observed.claims, [claim.id]: claim },
    },
  };
}

function findClaim(state: WorldState, claimId: string): ObservedClaim | null {
  const c: ObservedClaim | undefined = state.observed.claims[claimId];
  return c === undefined ? null : c;
}

function toObservedLine(l: ClaimLineInput): ObservedClaimLine {
  return {
    id: l.claimLineId,
    cpt: l.cpt,
    units: Math.trunc(l.units),
    minutes: l.minutes === null ? null : Math.trunc(l.minutes),
    chargeCents: Math.trunc(l.chargeCents),
    modifiers: l.modifiers.slice(),
    placeOfService: l.placeOfService,
    diagnosisCodes: l.diagnosisCodes.slice(),
  };
}

function linesAreWellFormed(lines: readonly ClaimLineInput[]): string | null {
  if (lines.length === 0) return 'a claim needs at least one line';
  const seen = new Set<string>();
  for (const l of lines) {
    if (seen.has(l.claimLineId)) return `duplicate claim line id ${l.claimLineId}`;
    seen.add(l.claimLineId);
    if (!Number.isFinite(l.units) || Math.trunc(l.units) < 1) {
      return `line ${l.claimLineId} has a unit count below one`;
    }
    if (!Number.isFinite(l.chargeCents) || Math.trunc(l.chargeCents) < 0) {
      return `line ${l.claimLineId} has a negative charge`;
    }
    // 90840 never stands alone: it is each additional thirty minutes of a crisis that started
    // with 90839.
    if (l.cpt === '90840' && !lines.some((o) => o.cpt === '90839')) {
      return '90840 cannot stand alone; it is an add-on to 90839';
    }
  }
  return null;
}

/* ────────────────────────────── handlers ────────────────────────────── */

const CreateClaim: HandlerSlice<'CreateClaim'>['CreateClaim'] = (state, ev) => {
  if (findClaim(state, ev.claimId) !== null) {
    return reject('DUPLICATE_ID', `claim ${ev.claimId} already exists`);
  }
  const dosDay: EpochDay | null = tryFromIso(ev.dosIso);
  if (dosDay === null) return reject('BAD_PAYLOAD', `${ev.dosIso} is not a calendar date`);
  const problem = linesAreWellFormed(ev.lines);
  if (problem !== null) return reject('BAD_PAYLOAD', problem);

  const claim: ObservedClaim = {
    id: ev.claimId,
    renderingProviderId: ev.grain.providerId,
    payerId: ev.grain.payerId,
    productId: ev.grain.productId,
    billingTin: ev.grain.tin,
    serviceLocationId: ev.grain.locationId,
    dosIso: ev.dosIso,
    dosDay,
    createdOn: state.meta.today,
    submittedOn: null,
    lifecycle: 'draft',
    frequencyCode: '1',
    lines: ev.lines.map(toObservedLine),
    adjudication: null,
    appeals: [],
    writeOffs: [],
    patientPayments: [],
    heldUntilDay: null,
    holdReason: null,
    voidedOn: null,
    replacesClaimId: null,
    replacedByClaimId: null,
  };
  return accept(putClaim(state, claim));
};

const SubmitClaim: HandlerSlice<'SubmitClaim'>['SubmitClaim'] = (state, ev) => {
  const claim = findClaim(state, ev.claimId);
  if (claim === null) return reject('UNKNOWN_ENTITY', `no claim ${ev.claimId}`);
  if (claim.voidedOn !== null) return reject('ILLEGAL_TRANSITION', 'a voided claim cannot be filed');
  if (claim.heldUntilDay !== null) {
    return reject('ILLEGAL_TRANSITION', 'release the hold before filing this claim');
  }
  if (claim.submittedOn !== null) {
    return reject('ILLEGAL_TRANSITION', `claim ${ev.claimId} was already filed`);
  }
  return accept(putClaim(state, {
    ...claim,
    submittedOn: state.meta.today,
    lifecycle: 'submitted',
  }));
};

/**
 * A replacement (frequency 7) or a void-and-replace (frequency 8) is a NEW claim that points
 * back at the old one. Rewriting the original in place would destroy the filing history, which
 * is the one thing an appeal rests on.
 */
const ResubmitClaim: HandlerSlice<'ResubmitClaim'>['ResubmitClaim'] = (state, ev) => {
  const claim = findClaim(state, ev.claimId);
  if (claim === null) return reject('UNKNOWN_ENTITY', `no claim ${ev.claimId}`);
  if (findClaim(state, ev.newClaimId) !== null) {
    return reject('DUPLICATE_ID', `claim ${ev.newClaimId} already exists`);
  }
  if (claim.submittedOn === null) {
    return reject('ILLEGAL_TRANSITION', 'nothing has been filed yet, so there is nothing to replace');
  }
  const frequency: FrequencyCode = ev.frequencyCode;
  if (frequency === '1') {
    return reject('BAD_PAYLOAD', 'a replacement carries frequency 7 or 8, never 1');
  }

  let next: ObservedClaim = {
    ...claim,
    id: ev.newClaimId,
    createdOn: state.meta.today,
    submittedOn: null,
    lifecycle: 'draft',
    frequencyCode: frequency,
    adjudication: null,
    appeals: [],
    writeOffs: [],
    patientPayments: [],
    heldUntilDay: null,
    holdReason: null,
    voidedOn: null,
    replacesClaimId: claim.id,
    replacedByClaimId: null,
  };

  for (const change of ev.changes) {
    switch (change.c) {
      case 'tin': next = { ...next, billingTin: change.tin }; break;
      case 'location': next = { ...next, serviceLocationId: change.locationId }; break;
      case 'payer': next = { ...next, payerId: change.payerId }; break;
      case 'product': next = { ...next, productId: change.productId }; break;
      case 'renderingProvider': next = { ...next, renderingProviderId: change.providerId }; break;
      case 'dos': {
        const d = tryFromIso(change.dosIso);
        if (d === null) return reject('BAD_PAYLOAD', `${change.dosIso} is not a calendar date`);
        next = { ...next, dosIso: change.dosIso, dosDay: d };
        break;
      }
      case 'cpt':
        next = { ...next, lines: mapLine(next.lines, change.claimLineId, (l) => ({ ...l, cpt: change.cpt })) };
        break;
      case 'modifiers':
        next = { ...next, lines: mapLine(next.lines, change.claimLineId, (l) => ({ ...l, modifiers: change.modifiers.slice() as readonly Modifier[] })) };
        break;
      case 'units':
        next = { ...next, lines: mapLine(next.lines, change.claimLineId, (l) => ({ ...l, units: Math.trunc(change.units) })) };
        break;
      case 'charge':
        next = { ...next, lines: mapLine(next.lines, change.claimLineId, (l) => ({ ...l, chargeCents: Math.trunc(change.chargeCents) })) };
        break;
      case 'placeOfService':
        next = { ...next, lines: mapLine(next.lines, change.claimLineId, (l) => ({ ...l, placeOfService: change.placeOfService as PlaceOfService })) };
        break;
      case 'diagnosis':
        next = { ...next, lines: mapLine(next.lines, change.claimLineId, (l) => ({ ...l, diagnosisCodes: change.diagnosisCodes.slice() })) };
        break;
      default: {
        const never: never = change;
        void never;
        break;
      }
    }
  }

  const withOld = putClaim(state, { ...claim, replacedByClaimId: ev.newClaimId });
  return accept(putClaim(withOld, next));
};

function mapLine(
  lines: readonly ObservedClaimLine[],
  claimLineId: string,
  f: (l: ObservedClaimLine) => ObservedClaimLine,
): readonly ObservedClaimLine[] {
  return lines.map((l) => (l.id === claimLineId ? f(l) : l));
}

const AppealClaim: HandlerSlice<'AppealClaim'>['AppealClaim'] = (state, ev) => {
  const claim = findClaim(state, ev.claimId);
  if (claim === null) return reject('UNKNOWN_ENTITY', `no claim ${ev.claimId}`);
  if (claim.adjudication === null) {
    return reject('ILLEGAL_TRANSITION', 'there is no determination to appeal yet');
  }
  if (claim.appeals.some((a) => a.level === ev.level && a.outcomeOn === null)) {
    return reject('ILLEGAL_TRANSITION', `a level ${String(ev.level)} appeal is already open`);
  }
  const appeal: ClaimAppeal = {
    level: ev.level,
    filedOn: state.meta.today,
    basis: ev.basis,
    attachedEvidenceIds: ev.attachedEvidenceIds.slice(),
    outcomeOn: null,
    outcome: null,
  };
  return accept(putClaim(state, {
    ...claim,
    lifecycle: 'appealed',
    appeals: [...claim.appeals, appeal],
  }));
};

const VoidClaim: HandlerSlice<'VoidClaim'>['VoidClaim'] = (state, ev) => {
  const claim = findClaim(state, ev.claimId);
  if (claim === null) return reject('UNKNOWN_ENTITY', `no claim ${ev.claimId}`);
  if (claim.voidedOn !== null) return accept(state);
  return accept(putClaim(state, {
    ...claim,
    voidedOn: state.meta.today,
    lifecycle: 'voided',
  }));
};

const WriteOffClaim: HandlerSlice<'WriteOffClaim'>['WriteOffClaim'] = (state, ev) => {
  const claim = findClaim(state, ev.claimId);
  if (claim === null) return reject('UNKNOWN_ENTITY', `no claim ${ev.claimId}`);
  const amount = Math.trunc(ev.amountCents);
  if (!Number.isFinite(ev.amountCents) || amount <= 0) {
    return reject('BAD_PAYLOAD', 'a write-off is a positive amount');
  }
  const w: ClaimWriteOff = {
    onDay: state.meta.today,
    amountCents: amount,
    reason: ev.reason,
    reversedOn: null,
  };
  return accept(putClaim(state, { ...claim, writeOffs: [...claim.writeOffs, w] }));
};

const ReverseWriteOff: HandlerSlice<'ReverseWriteOff'>['ReverseWriteOff'] = (state, ev) => {
  const claim = findClaim(state, ev.claimId);
  if (claim === null) return reject('UNKNOWN_ENTITY', `no claim ${ev.claimId}`);
  let reversed = false;
  const next: ClaimWriteOff[] = [];
  for (let i = claim.writeOffs.length - 1; i >= 0; i -= 1) {
    const w = claim.writeOffs[i];
    if (w === undefined) continue;
    if (!reversed && w.reversedOn === null) {
      reversed = true;
      next.unshift({ ...w, reversedOn: state.meta.today });
    } else {
      next.unshift(w);
    }
  }
  if (!reversed) return reject('ILLEGAL_TRANSITION', 'there is no live write-off to reverse');
  return accept(putClaim(state, { ...claim, writeOffs: next }));
};

const RecordPatientPayment: HandlerSlice<'RecordPatientPayment'>['RecordPatientPayment'] = (state, ev) => {
  const claim = findClaim(state, ev.claimId);
  if (claim === null) return reject('UNKNOWN_ENTITY', `no claim ${ev.claimId}`);
  const amount = Math.trunc(ev.amountCents);
  if (!Number.isFinite(ev.amountCents) || amount <= 0) {
    return reject('BAD_PAYLOAD', 'a patient payment is a positive amount');
  }
  const p: PatientPayment = { onDay: state.meta.today, amountCents: amount, method: ev.method };
  return accept(putClaim(state, { ...claim, patientPayments: [...claim.patientPayments, p] }));
};

/**
 * Holding a claim does NOT pause the filing window. The hold is recorded; the exposure screen
 * shows what the hold is costing.
 */
const HoldClaim: HandlerSlice<'HoldClaim'>['HoldClaim'] = (state, ev) => {
  const claim = findClaim(state, ev.claimId);
  if (claim === null) return reject('UNKNOWN_ENTITY', `no claim ${ev.claimId}`);
  if (claim.submittedOn !== null) {
    return reject('ILLEGAL_TRANSITION', 'this claim has already been filed');
  }
  if (ev.untilDay <= state.meta.today) {
    return reject('PAST_DEADLINE', 'a hold has to end in the future');
  }
  return accept(putClaim(state, {
    ...claim,
    heldUntilDay: epochDay(ev.untilDay),
    holdReason: ev.reason,
    lifecycle: 'held',
  }));
};

const ReleaseClaimHold: HandlerSlice<'ReleaseClaimHold'>['ReleaseClaimHold'] = (state, ev) => {
  const claim = findClaim(state, ev.claimId);
  if (claim === null) return reject('UNKNOWN_ENTITY', `no claim ${ev.claimId}`);
  if (claim.heldUntilDay === null) return reject('ILLEGAL_TRANSITION', 'this claim is not on hold');
  return accept(putClaim(state, {
    ...claim,
    heldUntilDay: null,
    holdReason: null,
    lifecycle: 'draft',
  }));
};

/** PROJECTIONS ONLY. An override never rewrites what a payer already paid (CONTRACT §5.20). */
const SetFeeScheduleOverride: HandlerSlice<'SetFeeScheduleOverride'>['SetFeeScheduleOverride'] =
  (state, ev) => {
    const amount = Math.trunc(ev.allowedCents);
    if (!Number.isFinite(ev.allowedCents) || amount < 0) {
      return reject('BAD_PAYLOAD', 'a contracted rate is not negative');
    }
    const key = `${ev.payerId}|${ev.productId}|${ev.cpt}`;
    return accept({
      ...state,
      overrides: {
        ...state.overrides,
        feeSchedule: { ...state.overrides.feeSchedule, [key]: amount },
      },
    });
  };

export const revenueHandlers = {
  CreateClaim,
  SubmitClaim,
  ResubmitClaim,
  AppealClaim,
  VoidClaim,
  WriteOffClaim,
  ReverseWriteOff,
  RecordPatientPayment,
  HoldClaim,
  ReleaseClaimHold,
  SetFeeScheduleOverride,
} satisfies HandlerSlice<
  | 'CreateClaim'
  | 'SubmitClaim'
  | 'ResubmitClaim'
  | 'AppealClaim'
  | 'VoidClaim'
  | 'WriteOffClaim'
  | 'ReverseWriteOff'
  | 'RecordPatientPayment'
  | 'HoldClaim'
  | 'ReleaseClaimHold'
  | 'SetFeeScheduleOverride'
>;

/** Exported so tests can assert the reducer never throws on a malformed claim. */
export type RevenueStepResult = StepResult;
export type RevenueClaimId = ClaimId;
