/**
 * CPT — real public code set. The AMA MIDPOINT RULE boundaries are load-bearing: boundary
 * tests pin 37/38 and 52/53.
 */
import type { Cpt } from '../../core/ids';
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

export type CptDefinition = {
  readonly cpt: Cpt;
  readonly label: string;
  readonly timeBased: boolean;
  /** Inclusive minute window under the AMA midpoint rule. `null` when not time-based. */
  readonly minMinutes: number | null;
  readonly maxMinutes: number | null;
  readonly isAddOn: boolean;
  readonly note: string | null;
};

export const CPT_DEFINITIONS: Cited<readonly CptDefinition[]> = cited(
  [
    { cpt: '90791', label: 'Diagnostic evaluation (no medical services)', timeBased: false, minMinutes: null, maxMinutes: null, isAddOn: false, note: null },
    { cpt: '90792', label: 'Diagnostic evaluation with medical services', timeBased: false, minMinutes: null, maxMinutes: null, isAddOn: false, note: 'Prescribers only.' },
    { cpt: '90832', label: 'Psychotherapy, 30 minutes', timeBased: true, minMinutes: 16, maxMinutes: 37, isAddOn: false, note: null },
    { cpt: '90834', label: 'Psychotherapy, 45 minutes', timeBased: true, minMinutes: 38, maxMinutes: 52, isAddOn: false, note: null },
    { cpt: '90837', label: 'Psychotherapy, 60 minutes', timeBased: true, minMinutes: 53, maxMinutes: null, isAddOn: false, note: 'No upper bound: a 90-minute and a 55-minute session reimburse identically.' },
    { cpt: '90846', label: 'Family psychotherapy without the patient present', timeBased: false, minMinutes: null, maxMinutes: null, isAddOn: false, note: null },
    { cpt: '90847', label: 'Family psychotherapy with the patient present', timeBased: false, minMinutes: null, maxMinutes: null, isAddOn: false, note: null },
    { cpt: '90853', label: 'Group psychotherapy', timeBased: false, minMinutes: null, maxMinutes: null, isAddOn: false, note: 'NOT time-based. A 45-minute and a 90-minute group pay the same.' },
    { cpt: '90785', label: 'Interactive complexity (add-on)', timeBased: false, minMinutes: null, maxMinutes: null, isAddOn: true, note: null },
    { cpt: '90839', label: 'Psychotherapy for crisis, first 60 minutes', timeBased: true, minMinutes: 30, maxMinutes: 74, isAddOn: false, note: 'Used for 30-74 minutes of crisis time.' },
    { cpt: '90840', label: 'Psychotherapy for crisis, each additional 30 minutes', timeBased: true, minMinutes: 75, maxMinutes: null, isAddOn: true, note: 'Only once combined time reaches 75+. Never stands alone.' },
    { cpt: '96156', label: 'Health behavior assessment', timeBased: false, minMinutes: null, maxMinutes: null, isAddOn: false, note: null },
    { cpt: '96158', label: 'Health behavior intervention, individual, first 30 minutes', timeBased: true, minMinutes: 16, maxMinutes: 45, isAddOn: false, note: null },
    { cpt: '96159', label: 'Health behavior intervention, each additional 15 minutes', timeBased: true, minMinutes: 8, maxMinutes: null, isAddOn: true, note: null },
  ],
  'published',
  'https://www.ama-assn.org/practice-management/cpt',
  VERIFIED,
  'AMA midpoint rule for time-based individual psychotherapy: 90832 16-37, 90834 38-52, 90837 53+.',
);

/**
 * 99354/99355 were DELETED Jan 1 2023, and 99417 cannot attach to psychotherapy — so there is
 * no mechanism to bill extra time on a long session.
 */
export const NO_PROLONGED_SERVICE_FOR_PSYCHOTHERAPY: Cited<boolean> = cited(
  true, 'published',
  'https://www.ama-assn.org/practice-management/cpt',
  VERIFIED,
  '99354/99355 deleted Jan 1 2023; 99417 cannot attach to psychotherapy codes. A 90-minute '
  + 'and a 55-minute 90837 reimburse identically.',
);

export const TIME_BASED_INDIVIDUAL_LADDER: Cited<readonly {
  readonly cpt: Cpt; readonly minMinutes: number; readonly maxMinutes: number | null;
}[]> = cited(
  [
    { cpt: '90832', minMinutes: 16, maxMinutes: 37 },
    { cpt: '90834', minMinutes: 38, maxMinutes: 52 },
    { cpt: '90837', minMinutes: 53, maxMinutes: null },
  ],
  'published',
  'https://www.ama-assn.org/practice-management/cpt',
  VERIFIED,
  'Boundary tests must pin 37/38 and 52/53.',
);

export const CRISIS_LADDER: Cited<{
  readonly baseCpt: Cpt;
  readonly baseMinMinutes: number;
  readonly baseMaxMinutes: number;
  readonly addOnCpt: Cpt;
  readonly addOnFirstAtMinutes: number;
  readonly addOnEveryMinutes: number;
}> = cited(
  {
    baseCpt: '90839',
    baseMinMinutes: 30,
    baseMaxMinutes: 74,
    addOnCpt: '90840',
    addOnFirstAtMinutes: 75,
    addOnEveryMinutes: 30,
  },
  'published',
  'https://www.ama-assn.org/practice-management/cpt',
  VERIFIED,
  '74 min -> 90839 x1. 75 min -> 90839 + 90840 x1. 105 min -> 90839 + 90840 x2.',
);

const BY_CODE: Readonly<Record<string, CptDefinition>> = (() => {
  const m: Record<string, CptDefinition> = {};
  for (const d of CPT_DEFINITIONS.value) m[d.cpt] = d;
  return m;
})();

export function cptDefinition(cpt: string): CptDefinition | null {
  const d = BY_CODE[cpt];
  return d === undefined ? null : d;
}
