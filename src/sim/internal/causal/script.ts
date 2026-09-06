/**
 * THE PASSIVE SCRIPT — what the world hands the operator whether or not the operator asks.
 *
 * Keyed by COLLISION FAMILY SHAPE and by nothing else. It never reads a root cause, so two
 * worlds in the same family emit byte-identical observation streams by construction rather
 * than by luck. That is the guarantee CONTRACT §5.9 requires and the twin-world test checks.
 *
 * Every script here is one of the adversarial situations the product exists to handle:
 *   b7_letter_and_portal        roster-load lag WITH a clean welcome letter in hand
 *   b7_identity                 reversed NPI / wrong TIN — the enrollment looks perfect
 *   c109_routing                product-grain mismatch behind one brand, or a stale card
 *   b7_absence                  non-delegated group: the answer is an ABSENCE
 *   b7_after_clean_history      recred lapse after three years of clean payment
 *   silent_stall                panel closed mid-application, with NO notification
 *   b7_mixed_identity           a reversed NPI and an uncredentialed associate, identical
 *   c109_thin                   CO-109 with nothing to corroborate it
 *   single_denial_only          genuinely insufficient — the correct answer is to abstain
 *   b7_with_stalled_application a denial beside an application that never reached committee
 */
import type { EpochDay } from '../../../core/brand';
import type { SubjectRef } from '../../../core/events';
import type { EnrollmentKey } from '../../../core/grain';
import type { ClaimId, PayerId, ProductId } from '../../../core/ids';
import { addDays, toIso } from '../../../engine/dates';
import type { PassiveShape } from './collisions';
import type { EvidenceArrival, ScheduledArrival, SegmentArrival } from './arrivals';

/**
 * The world's own entity handles. These are the ids the compiled-in scenarios also use, so a
 * generated world talks about the same practice the fixtures do. They are IDENTICAL across
 * every family — an id that varied by family would be a fingerprint.
 */
const PRV = 'prv_1' as const;
const TIN = 'tin_1' as const;
const LOC = 'loc_1' as const;
const APP = 'app_1' as const;
const GRP = 'grp_1' as const;

const PRODUCT_OF: Readonly<Record<PayerId, ProductId>> = {
  mcr: 'prd_1', nbh: 'prd_2', cbh: 'prd_3', mrd: 'prd_4',
  smb: 'prd_5', evc: 'prd_6', okm: 'prd_7',
};

function key(payerId: PayerId): EnrollmentKey {
  return {
    providerId: PRV, payerId, productId: PRODUCT_OF[payerId], tin: TIN, locationId: LOC,
  };
}

function enr(payerId: PayerId): SubjectRef {
  return { s: 'enrollment', key: key(payerId) };
}

function claim(n: number): SubjectRef {
  const id: ClaimId = `clm_${String(n)}`;
  return { s: 'claim', claimId: id };
}

/** An 835 remittance line saying the claim adjudicated with these codes. */
function era(dayOffset: number, n: number, carcs: readonly ('CO-B7' | 'CO-109')[]): EvidenceArrival {
  return {
    kind: 'evidence',
    dayOffset,
    channel: 'era_835',
    question: 'claim_status',
    subject: claim(n),
    issuedOffset: dayOffset - 2,
    assertedEffectiveOffset: null,
    assertedTermOffset: null,
    content: { c: 'claim_state', lifecycle: 'adjudicated', carcs },
  };
}

function portalEnrollment(
  dayOffset: number, payerId: PayerId,
  state: 'unknown' | 'active' | 'not_started' | 'in_process',
): EvidenceArrival {
  return {
    kind: 'evidence',
    dayOffset,
    channel: 'payer_portal',
    question: 'enrollment_status',
    subject: enr(payerId),
    issuedOffset: null,
    assertedEffectiveOffset: null,
    assertedTermOffset: null,
    content: { c: 'enrollment_state', state },
  };
}

function portalApplication(
  dayOffset: number,
  stage: 'submitted' | 'in_review' | 'unknown',
): EvidenceArrival {
  return {
    kind: 'evidence',
    dayOffset,
    channel: 'payer_portal',
    question: 'application_status',
    subject: { s: 'application', applicationId: APP },
    issuedOffset: null,
    assertedEffectiveOffset: null,
    assertedTermOffset: null,
    content: { c: 'application_stage', stage },
  };
}

function seg(
  dayOffset: number, payerId: PayerId,
  status: SegmentArrival['status'],
  effectiveFromOffset: number,
  effectiveToExclusiveOffset: number | null,
): SegmentArrival {
  return {
    kind: 'segment',
    dayOffset,
    payerId,
    productId: PRODUCT_OF[payerId],
    status,
    effectiveFromOffset,
    effectiveToExclusiveOffset,
    knownFromOffset: dayOffset,
  };
}

/**
 * Build the passive script. `startDay` is threaded in only so that asserted dates are real
 * ISO strings; every timing decision is an offset, so the script is identical for two worlds
 * that share a family and a start day.
 */
export function buildScript(shape: PassiveShape, startDay: EpochDay): readonly ScheduledArrival[] {
  const iso = (offset: number): ReturnType<typeof toIso> => toIso(addDays(startDay, offset));

  switch (shape) {
    case 'b7_letter_and_portal': {
      // The welcome letter is CLEAN and the claims still deny. The obvious answer is
      // contradicted by the document in the operator's hand.
      const letter: EvidenceArrival = {
        kind: 'evidence',
        dayOffset: 2,
        channel: 'welcome_letter',
        question: 'effective_date',
        subject: enr('nbh'),
        issuedOffset: -8,
        assertedEffectiveOffset: 0,
        assertedTermOffset: null,
        content: { c: 'effective_date', dateIso: iso(0) },
      };
      // The payer's own fax says a DIFFERENT effective date from the payer's own letter.
      // Both are recorded, neither is authoritative and nothing resolves them automatically.
      const faxed: EvidenceArrival = {
        kind: 'evidence',
        dayOffset: 26,
        channel: 'fax',
        question: 'effective_date',
        subject: enr('nbh'),
        issuedOffset: 24,
        assertedEffectiveOffset: 45,
        assertedTermOffset: null,
        content: { c: 'effective_date', dateIso: iso(45) },
      };
      return [
        letter,
        era(9, 1, ['CO-B7']),
        era(16, 2, ['CO-B7']),
        portalEnrollment(21, 'nbh', 'unknown'),
        faxed,
        era(30, 3, ['CO-B7']),
        portalEnrollment(38, 'nbh', 'active'),
        seg(38, 'nbh', 'active', 0, null),
      ];
    }
    case 'b7_identity': {
      return [
        era(6, 1, ['CO-B7']),
        era(13, 2, ['CO-B7']),
        portalEnrollment(18, 'nbh', 'active'),
        seg(18, 'nbh', 'active', -30, null),
        era(24, 3, ['CO-B7']),
      ];
    }
    case 'c109_routing': {
      const elig: EvidenceArrival = {
        kind: 'evidence',
        dayOffset: 11,
        channel: 'eligibility_271',
        question: 'enrollment_status',
        subject: { s: 'payer', payerId: 'mrd' },
        issuedOffset: 11,
        assertedEffectiveOffset: null,
        assertedTermOffset: null,
        content: { c: 'enrollment_state', state: 'unknown' },
      };
      return [
        era(5, 1, ['CO-109']),
        elig,
        era(12, 2, ['CO-109']),
        portalEnrollment(20, 'mrd', 'active'),
        seg(20, 'mrd', 'active', -60, null),
      ];
    }
    case 'b7_absence': {
      // NOTHING confirms an enrollment here, and nothing denies one either. The answer has to
      // be inferred from what is missing.
      const delegation: EvidenceArrival = {
        kind: 'evidence',
        dayOffset: 15,
        channel: 'payer_portal',
        question: 'delegation_status',
        subject: { s: 'group', groupId: GRP },
        issuedOffset: null,
        assertedEffectiveOffset: null,
        assertedTermOffset: null,
        content: { c: 'delegation', delegated: 'unknown' },
      };
      return [
        era(8, 1, ['CO-B7']),
        era(9, 2, ['CO-B7']),
        portalEnrollment(15, 'evc', 'not_started'),
        delegation,
        era(26, 3, ['CO-B7']),
      ];
    }
    case 'b7_after_clean_history': {
      const caqhStatus: EvidenceArrival = {
        kind: 'evidence',
        dayOffset: 31,
        channel: 'caqh',
        question: 'application_status',
        subject: { s: 'provider', providerId: PRV },
        issuedOffset: 31,
        assertedEffectiveOffset: null,
        assertedTermOffset: null,
        content: { c: 'application_stage', stage: 'unknown' },
      };
      return [
        era(3, 1, []),
        era(10, 2, []),
        era(17, 3, ['CO-B7']),
        portalEnrollment(24, 'smb', 'unknown'),
        caqhStatus,
        // Three years of coverage that stops the day the denials start. Stored half-open:
        // a payer-stated INCLUSIVE term of start+16 is start+17 exclusive.
        seg(24, 'smb', 'active', -1080, 17),
      ];
    }
    case 'silent_stall': {
      const panel: EvidenceArrival = {
        kind: 'evidence',
        dayOffset: 120,
        channel: 'payer_portal',
        question: 'panel_status',
        subject: { s: 'payer', payerId: 'cbh' },
        issuedOffset: null,
        assertedEffectiveOffset: null,
        assertedTermOffset: null,
        content: { c: 'panel_state', panel: 'unknown' },
      };
      return [
        portalApplication(14, 'in_review'),
        portalApplication(45, 'in_review'),
        portalApplication(90, 'unknown'),
        panel,
      ];
    }
    case 'b7_mixed_identity': {
      const status277: EvidenceArrival = {
        kind: 'evidence',
        dayOffset: 14,
        channel: 'status_277',
        question: 'claim_status',
        subject: claim(1),
        issuedOffset: 13,
        assertedEffectiveOffset: null,
        assertedTermOffset: null,
        content: { c: 'claim_state', lifecycle: 'adjudicated', carcs: ['CO-B7'] },
      };
      return [
        era(7, 1, ['CO-B7']),
        era(7, 2, ['CO-B7']),
        status277,
        portalEnrollment(21, 'evc', 'unknown'),
        era(29, 3, ['CO-B7']),
      ];
    }
    case 'c109_thin': {
      return [
        era(9, 1, ['CO-109']),
        portalEnrollment(19, 'mrd', 'unknown'),
      ];
    }
    case 'single_denial_only': {
      // One denial. No portal, no letter, no roster acknowledgement. There is not enough here
      // to name a cause, and saying so is the correct answer.
      return [era(12, 1, ['CO-B7'])];
    }
    case 'b7_with_stalled_application': {
      return [
        era(11, 1, ['CO-B7']),
        portalApplication(20, 'submitted'),
        portalApplication(48, 'submitted'),
        era(55, 2, ['CO-B7']),
        portalApplication(80, 'unknown'),
      ];
    }
    default: {
      const never: never = shape;
      void never;
      return [];
    }
  }
}
