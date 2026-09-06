/**
 * COLLISION FAMILIES — CONSTRUCTED, NOT HOPED FOR. CONTRACT §5.9.
 *
 * A collision family is a set of DIFFERENT root causes that produce a BYTE-IDENTICAL passive
 * observation stream and differ only in prior weight. The twin-world test asserts that at
 * least eight groups contain two or more DIFFERENT ground truths BEFORE it asserts the engine
 * answers them identically — if the families were not deliberately authored here, that test is
 * vacuously green and the blindness claim is worthless.
 *
 * The guarantee is structural: `PASSIVE_SHAPE` below is keyed by FAMILY, never by cause, and
 * the passive stream builder (`../world/passive.ts`) is a pure function of
 * `(familyId, startDay)`. A cause can only ever be distinguished by evidence the operator
 * PAYS for — which is the whole product thesis.
 */
import type { RootCause } from './causes';

export type CollisionFamilyId =
  | 'cf_letter_vs_load'
  | 'cf_identity_pair'
  | 'cf_routing_109'
  | 'cf_absence_pair'
  | 'cf_recred_vs_load'
  | 'cf_silent_stall'
  | 'cf_npi_vs_delegation'
  | 'cf_109_thin'
  | 'cf_underdetermined'
  | 'cf_date_vs_panel';

/** The passive script shape each family emits. One shape per family, never shared. */
export type PassiveShape =
  | 'b7_letter_and_portal'
  | 'b7_identity'
  | 'c109_routing'
  | 'b7_absence'
  | 'b7_after_clean_history'
  | 'silent_stall'
  | 'b7_mixed_identity'
  | 'c109_thin'
  | 'single_denial_only'
  | 'b7_with_stalled_application';

export type CollisionFamily = {
  readonly id: CollisionFamilyId;
  readonly shape: PassiveShape;
  /** Two or more DIFFERENT causes. A one-cause family is not a collision family. */
  readonly causes: readonly RootCause[];
  readonly label: string;
};

export const COLLISION_FAMILIES: readonly CollisionFamily[] = [
  {
    id: 'cf_letter_vs_load',
    shape: 'b7_letter_and_portal',
    causes: ['enrollment.effective_date', 'payer.roster_load_lag'],
    label: 'CO-B7 with a clean welcome letter in hand. The obvious answer is contradicted.',
  },
  {
    id: 'cf_identity_pair',
    shape: 'b7_identity',
    causes: ['enrollment.location_tin', 'claim.npi_mapping'],
    label: 'CO-B7 where the enrollment may be perfect and the claim identity wrong.',
  },
  {
    id: 'cf_routing_109',
    shape: 'c109_routing',
    causes: ['enrollment.product_network_mismatch', 'member_side'],
    label: 'CO-109 that is either a carve-out misroute or a stale member card.',
  },
  {
    id: 'cf_absence_pair',
    shape: 'b7_absence',
    causes: ['enrollment.delegation_path', 'enrollment.effective_date'],
    label: 'CO-B7 whose answer must be inferred from an ABSENCE, not from a document.',
  },
  {
    id: 'cf_recred_vs_load',
    shape: 'b7_after_clean_history',
    causes: ['enrollment.recred_attestation_lapse', 'payer.roster_load_lag'],
    label: 'Three years of clean payment, then CO-B7. The paid history is the tell.',
  },
  {
    id: 'cf_silent_stall',
    shape: 'silent_stall',
    causes: ['application.panel_closed', 'OTHER_UNMODELED'],
    label: 'An application that simply stops moving, with no notification of any kind.',
  },
  {
    id: 'cf_npi_vs_delegation',
    shape: 'b7_mixed_identity',
    causes: ['claim.npi_mapping', 'enrollment.delegation_path'],
    label: 'A reversed NPI and an uncredentialed associate deny identically.',
  },
  {
    id: 'cf_109_thin',
    shape: 'c109_thin',
    causes: ['member_side', 'enrollment.location_tin'],
    label: 'CO-109 with nothing to corroborate it either way.',
  },
  {
    id: 'cf_underdetermined',
    shape: 'single_denial_only',
    causes: ['enrollment.effective_date', 'member_side', 'OTHER_UNMODELED'],
    label: 'One denial, no portal, no letter. The correct answer is to abstain.',
  },
  {
    id: 'cf_date_vs_panel',
    shape: 'b7_with_stalled_application',
    causes: ['enrollment.effective_date', 'application.panel_closed'],
    label: 'A denial alongside an application that never reached committee.',
  },
];

const BY_ID: Readonly<Record<string, CollisionFamily>> = (() => {
  const m: Record<string, CollisionFamily> = {};
  for (const f of COLLISION_FAMILIES) m[f.id] = f;
  return m;
})();

export function collisionFamily(id: CollisionFamilyId): CollisionFamily {
  const f = BY_ID[id];
  // Total by construction: `id` is a closed union over the table above.
  return f === undefined ? COLLISION_FAMILIES[0] as CollisionFamily : f;
}

/**
 * Which families a cause may live in, with integer draw weights. Every cause appears in at
 * least one family, and every family holds at least two DIFFERENT causes, so a 300-world
 * sample lands multiple distinct truths in every family.
 */
export const FAMILY_CHOICE_BP: Readonly<Record<RootCause, readonly {
  readonly item: CollisionFamilyId; readonly weight: number;
}[]>> = {
  'enrollment.effective_date': [
    { item: 'cf_letter_vs_load', weight: 40 },
    { item: 'cf_absence_pair', weight: 20 },
    { item: 'cf_underdetermined', weight: 20 },
    { item: 'cf_date_vs_panel', weight: 20 },
  ],
  'payer.roster_load_lag': [
    { item: 'cf_letter_vs_load', weight: 55 },
    { item: 'cf_recred_vs_load', weight: 45 },
  ],
  'claim.npi_mapping': [
    { item: 'cf_identity_pair', weight: 50 },
    { item: 'cf_npi_vs_delegation', weight: 50 },
  ],
  'enrollment.product_network_mismatch': [
    { item: 'cf_routing_109', weight: 100 },
  ],
  'enrollment.location_tin': [
    { item: 'cf_identity_pair', weight: 60 },
    { item: 'cf_109_thin', weight: 40 },
  ],
  'enrollment.delegation_path': [
    { item: 'cf_absence_pair', weight: 55 },
    { item: 'cf_npi_vs_delegation', weight: 45 },
  ],
  'enrollment.recred_attestation_lapse': [
    { item: 'cf_recred_vs_load', weight: 100 },
  ],
  member_side: [
    { item: 'cf_routing_109', weight: 40 },
    { item: 'cf_109_thin', weight: 35 },
    { item: 'cf_underdetermined', weight: 25 },
  ],
  'application.panel_closed': [
    { item: 'cf_silent_stall', weight: 60 },
    { item: 'cf_date_vs_panel', weight: 40 },
  ],
  OTHER_UNMODELED: [
    { item: 'cf_silent_stall', weight: 55 },
    { item: 'cf_underdetermined', weight: 45 },
  ],
};

/** The other causes in the same family — the pool a conjunctive second cause is drawn from. */
export function familyMates(id: CollisionFamilyId, primary: RootCause): readonly RootCause[] {
  return collisionFamily(id).causes.filter((c) => c !== primary);
}
