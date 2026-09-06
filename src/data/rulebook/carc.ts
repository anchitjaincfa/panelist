/**
 * X12 claim adjustment reason codes — real codes. All 18 the simulation uses.
 *
 * Group codes: CO contractual · PR patient responsibility · OA other · PI payer-initiated.
 * `doesNotProve` is the honest half: CO-B7 does NOT by itself prove an effective-date gap.
 */
import type { Carc } from '../../core/ids';
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

export type CarcDefinition = {
  readonly carc: Carc;
  readonly group: 'CO' | 'PR';
  readonly meaning: string;
  readonly plainLanguage: string;
  readonly doesNotProve: string | null;
  readonly family: 'enrollment' | 'routing' | 'authorization' | 'timing' | 'coding'
    | 'coverage' | 'patient_share' | 'other';
};

export const CARC_DEFINITIONS: Cited<readonly CarcDefinition[]> = cited(
  [
    { carc: 'CO-B7', group: 'CO', meaning: 'Provider was not certified or eligible to be paid for this procedure on this date of service.', plainLanguage: 'The payer did not consider you eligible for this service on that day.', doesNotProve: 'It does NOT prove an effective-date gap. A TIN mismatch, a location not on file, a roster that had not loaded, or a taxonomy problem all produce the same code.', family: 'enrollment' },
    { carc: 'CO-109', group: 'CO', meaning: 'Claim not covered by this payer or contractor; send to the correct payer or contractor.', plainLanguage: 'Wrong payer for this benefit.', doesNotProve: 'It does NOT prove a behavioral-health carve-out. Just as often it is a stale member card.', family: 'routing' },
    { carc: 'CO-197', group: 'CO', meaning: 'Precertification, authorization or notification absent.', plainLanguage: 'The payer wanted an authorization on file first.', doesNotProve: null, family: 'authorization' },
    { carc: 'CO-29', group: 'CO', meaning: 'The time limit for filing has expired.', plainLanguage: 'Filed after the timely-filing window.', doesNotProve: 'It does NOT prove the claim was never sent. Proof of timely submission is an appeal basis.', family: 'timing' },
    { carc: 'CO-16', group: 'CO', meaning: 'Claim or service lacks information or has submission/billing errors.', plainLanguage: 'Something on the claim was missing or malformed.', doesNotProve: 'Almost always needs the accompanying RARC to mean anything.', family: 'coding' },
    { carc: 'CO-18', group: 'CO', meaning: 'Exact duplicate claim or service.', plainLanguage: 'The payer already has this claim.', doesNotProve: 'It does NOT prove the first claim was paid.', family: 'other' },
    { carc: 'CO-27', group: 'CO', meaning: 'Expenses incurred after coverage terminated.', plainLanguage: 'The member was not covered on that date.', doesNotProve: 'A member-side termination is not a problem with your enrollment.', family: 'coverage' },
    { carc: 'CO-96', group: 'CO', meaning: 'Non-covered charges.', plainLanguage: 'The plan does not cover this service.', doesNotProve: null, family: 'coverage' },
    { carc: 'CO-97', group: 'CO', meaning: 'The benefit is included in the payment for another service already adjudicated.', plainLanguage: 'Bundled into another line.', doesNotProve: null, family: 'coding' },
    { carc: 'CO-11', group: 'CO', meaning: 'The diagnosis is inconsistent with the procedure.', plainLanguage: 'Diagnosis and procedure do not line up.', doesNotProve: null, family: 'coding' },
    { carc: 'CO-45', group: 'CO', meaning: 'Charge exceeds fee schedule / maximum allowable.', plainLanguage: 'The contractual write-down. Usually not a denial at all.', doesNotProve: 'A CO-45 line can still have been paid in full at the contracted rate.', family: 'other' },
    { carc: 'CO-50', group: 'CO', meaning: 'Non-covered because this is not deemed a medical necessity by the payer.', plainLanguage: 'The payer did not consider it medically necessary.', doesNotProve: null, family: 'coverage' },
    { carc: 'CO-151', group: 'CO', meaning: 'Payment adjusted because the payer deems the information does not support this many services.', plainLanguage: 'Too many of this service in the period.', doesNotProve: null, family: 'coding' },
    { carc: 'CO-204', group: 'CO', meaning: 'Service not covered under the patient current benefit plan.', plainLanguage: 'Not a benefit under this specific plan.', doesNotProve: null, family: 'coverage' },
    { carc: 'CO-22', group: 'CO', meaning: 'This care may be covered by another payer per coordination of benefits.', plainLanguage: 'Another plan is primary.', doesNotProve: null, family: 'routing' },
    { carc: 'PR-1', group: 'PR', meaning: 'Deductible amount.', plainLanguage: 'Applied to the member deductible.', doesNotProve: null, family: 'patient_share' },
    { carc: 'PR-2', group: 'PR', meaning: 'Coinsurance amount.', plainLanguage: 'The member coinsurance share.', doesNotProve: null, family: 'patient_share' },
    { carc: 'PR-3', group: 'PR', meaning: 'Copayment amount.', plainLanguage: 'The member copay.', doesNotProve: null, family: 'patient_share' },
  ],
  'published',
  'https://x12.org/codes/claim-adjustment-reason-codes',
  VERIFIED,
  'Group codes: CO contractual, PR patient responsibility, OA other, PI payer-initiated.',
);

const BY_CODE: Readonly<Record<string, CarcDefinition>> = (() => {
  const m: Record<string, CarcDefinition> = {};
  for (const d of CARC_DEFINITIONS.value) m[d.carc] = d;
  return m;
})();

export function carcDefinition(carc: string): CarcDefinition | null {
  const d = BY_CODE[carc];
  return d === undefined ? null : d;
}
