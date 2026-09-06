/**
 * Evidence reliability priors for ALL 13 CHANNELS — not just the published 30% rep-error rate.
 * CONTRACT §5.11.
 *
 * `priorCorrectBp` is COPIED ONTO the Evidence at observation time, so replay is stable across
 * rulesVersion changes. Never re-read this table when rendering historical evidence.
 */
import type { EvidenceChannel } from '../../core/events';
import type { ConfirmationCriterion } from '../../core/world';
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

export type ChannelPrior = {
  readonly channel: EvidenceChannel;
  readonly label: string;
  /** P(this channel is correct), in integer basis points. */
  readonly priorCorrectBp: number;
  readonly isDocumentary: boolean;
  readonly criterion: ConfirmationCriterion;
  readonly requiresCorroborationFrom: readonly EvidenceChannel[];
  readonly minimumCorroboratingSources: number;
  /** Deterministic rank for the `ord` tuple. Lower sorts first. */
  readonly channelRank: number;
  readonly note: string | null;
};

export const CHANNEL_PRIORS: Cited<readonly ChannelPrior[]> = cited(
  [
    { channel: 'era_835', label: 'Electronic remittance (835)', priorCorrectBp: 9800, isDocumentary: true, criterion: 'documentary_alone', requiresCorroborationFrom: [], minimumCorroboratingSources: 0, channelRank: 1, note: 'The payer own adjudication record.' },
    { channel: 'nppes', label: 'NPPES registry', priorCorrectBp: 9700, isDocumentary: true, criterion: 'documentary_alone', requiresCorroborationFrom: [], minimumCorroboratingSources: 0, channelRank: 2, note: 'Authoritative for NPI and taxonomy, silent on enrollment.' },
    { channel: 'welcome_letter', label: 'Payer welcome letter', priorCorrectBp: 9500, isDocumentary: true, criterion: 'documentary_alone', requiresCorroborationFrom: [], minimumCorroboratingSources: 0, channelRank: 3, note: 'States an effective date the payer system may not yet reflect.' },
    { channel: 'caqh', label: 'CAQH ProView', priorCorrectBp: 9500, isDocumentary: true, criterion: 'documentary_alone', requiresCorroborationFrom: [], minimumCorroboratingSources: 0, channelRank: 4, note: 'Authoritative about your own profile, not about a payer decision.' },
    { channel: 'roster_file', label: 'Roster file acknowledgement', priorCorrectBp: 9300, isDocumentary: true, criterion: 'documentary_alone', requiresCorroborationFrom: [], minimumCorroboratingSources: 0, channelRank: 5, note: 'An acknowledgement is not a load.' },
    { channel: 'status_277', label: 'Claim status response (277)', priorCorrectBp: 9000, isDocumentary: true, criterion: 'two_independent_channels', requiresCorroborationFrom: ['era_835', 'payer_portal'], minimumCorroboratingSources: 1, channelRank: 6, note: null },
    { channel: 'clearinghouse', label: 'Clearinghouse report', priorCorrectBp: 9000, isDocumentary: true, criterion: 'two_independent_channels', requiresCorroborationFrom: ['era_835', 'status_277'], minimumCorroboratingSources: 1, channelRank: 7, note: 'Tells you what was transmitted, not what the payer decided.' },
    { channel: 'payer_portal', label: 'Payer portal', priorCorrectBp: 8800, isDocumentary: false, criterion: 'two_independent_channels', requiresCorroborationFrom: ['era_835', 'welcome_letter', 'status_277'], minimumCorroboratingSources: 1, channelRank: 8, note: 'Portals lag the adjudication system and often show a different grain.' },
    { channel: 'eligibility_271', label: 'Eligibility response (271)', priorCorrectBp: 8500, isDocumentary: true, criterion: 'two_independent_channels', requiresCorroborationFrom: ['era_835', 'payer_portal'], minimumCorroboratingSources: 1, channelRank: 9, note: 'Speaks about the MEMBER, not about your enrollment.' },
    { channel: 'email', label: 'Email from the payer', priorCorrectBp: 8200, isDocumentary: true, criterion: 'payer_written_only', requiresCorroborationFrom: [], minimumCorroboratingSources: 0, channelRank: 10, note: 'Confirming only when it is the payer own writing.' },
    { channel: 'fax', label: 'Fax from the payer', priorCorrectBp: 8000, isDocumentary: true, criterion: 'payer_written_only', requiresCorroborationFrom: [], minimumCorroboratingSources: 0, channelRank: 11, note: 'Confirming only when it is the payer own writing.' },
    { channel: 'rep_call', label: 'Phone call with a representative', priorCorrectBp: 7000, isDocumentary: false, criterion: 'never_confirming', requiresCorroborationFrom: ['era_835', 'welcome_letter', 'payer_portal'], minimumCorroboratingSources: 1, channelRank: 12, note: 'Reps are wrong roughly 30% of the time in this generator, and that rate is published. A rep call can SUGGEST, never CONFIRM alone.' },
    { channel: 'operator_manual', label: 'Something you entered yourself', priorCorrectBp: 6500, isDocumentary: false, criterion: 'never_confirming', requiresCorroborationFrom: ['era_835', 'welcome_letter', 'payer_portal', 'caqh'], minimumCorroboratingSources: 1, channelRank: 13, note: 'Your own recollection is evidence about you, not about the payer.' },
  ],
  'estimated',
  'https://www.panelist.example/methodology#evidence-priors',
  VERIFIED,
  'The 30% representative error rate is the one published figure; the other twelve priors are '
  + 'the generator design and are labeled `estimated`, not asserted as facts about real payers.',
);

const BY_CHANNEL: Readonly<Record<string, ChannelPrior>> = (() => {
  const m: Record<string, ChannelPrior> = {};
  for (const p of CHANNEL_PRIORS.value) m[p.channel] = p;
  return m;
})();

export function channelPrior(channel: string): ChannelPrior | null {
  const p = BY_CHANNEL[channel];
  return p === undefined ? null : p;
}

export function channelRank(channel: string): number {
  const p = BY_CHANNEL[channel];
  return p === undefined ? 99 : p.channelRank;
}

/** The published headline: representatives are wrong roughly 30% of the time. */
export const REP_ERROR_RATE_BP: Cited<number> = cited(
  3000, 'published',
  'https://www.panelist.example/methodology#rep-error-rate',
  VERIFIED,
  'Published in SPEC so the number is checkable rather than hidden in the generator.',
);
