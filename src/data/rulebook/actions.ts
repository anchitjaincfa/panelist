/**
 * The action budget. CONTRACT §5.12.
 *
 * `actionsPerDay = 3`. Per-channel cost: rep_call 2, payer_portal 1, fax 1, email 1, else 0.
 * NO REFUND on an unanswered request — a call that returns nothing still cost you the call.
 */
import type { EvidenceChannel } from '../../core/events';
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

export const ACTIONS_PER_DAY_CITED: Cited<number> = cited(
  3, 'estimated',
  'https://www.panelist.example/methodology#action-budget',
  VERIFIED,
  'A solo clinician between sessions gets roughly three administrative pushes a day. This is a '
  + 'design choice, stated as one.',
);

export const ACTIONS_PER_DAY = ACTIONS_PER_DAY_CITED.value;

export const CHANNEL_ACTION_COST: Cited<Readonly<Record<EvidenceChannel, number>>> = cited(
  {
    rep_call: 2,
    payer_portal: 1,
    fax: 1,
    email: 1,
    welcome_letter: 0,
    roster_file: 0,
    era_835: 0,
    status_277: 0,
    eligibility_271: 0,
    caqh: 0,
    nppes: 0,
    clearinghouse: 0,
    operator_manual: 0,
  },
  'estimated',
  'https://www.panelist.example/methodology#action-budget',
  VERIFIED,
  'A rep call costs two because of the hold time. Passive channels cost nothing because they '
  + 'arrive whether you ask or not.',
);

/** Expected latency, in days, between placing a request and the answer being observable. */
export const CHANNEL_LATENCY_DAYS: Cited<Readonly<Record<EvidenceChannel, number>>> = cited(
  {
    rep_call: 0,
    payer_portal: 0,
    fax: 3,
    email: 2,
    welcome_letter: 0,
    roster_file: 0,
    era_835: 0,
    status_277: 1,
    eligibility_271: 0,
    caqh: 0,
    nppes: 0,
    clearinghouse: 1,
    operator_manual: 0,
  },
  'estimated',
  'https://www.panelist.example/methodology#action-budget',
  VERIFIED,
  null,
);

export function channelActionCost(channel: string): number {
  const table: Readonly<Record<string, number>> = CHANNEL_ACTION_COST.value;
  const c = table[channel];
  return c === undefined ? 0 : c;
}

export function channelLatencyDays(channel: string): number {
  const table: Readonly<Record<string, number>> = CHANNEL_LATENCY_DAYS.value;
  const c = table[channel];
  return c === undefined ? 0 : c;
}

export const NO_REFUND_NOTICE =
  'A paid action is spent when you take it. A call that comes back with nothing is still a call.';
