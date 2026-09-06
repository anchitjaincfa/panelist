/** Telehealth coding and the Medicare behavioural-health flexibilities. */
import type { Cited } from './cited';
import { cited, VERIFIED } from './cited';

export const TELEHEALTH_MODIFIER: Cited<string> = cited(
  '95', 'published',
  'https://www.cms.gov/medicare/coverage/telehealth',
  VERIFIED,
  'Modifier 95. GT is retired for Medicare Part B.',
);

export const GT_MODIFIER_RETIRED: Cited<boolean> = cited(
  true, 'published',
  'https://www.cms.gov/medicare/coverage/telehealth',
  VERIFIED,
  'Retired for Medicare Part B.',
);

export const PLACE_OF_SERVICE_TELEHEALTH: Cited<{
  readonly notPatientHome: string; readonly patientHome: string;
}> = cited(
  { notPatientHome: '02', patientHome: '10' }, 'published',
  'https://www.cms.gov/medicare/coding-billing/place-of-service-codes',
  VERIFIED,
  'POS 02 = telehealth NOT at the patient home. POS 10 = the patient home.',
);

export const MEDICARE_BH_TELEHEALTH_THROUGH: Cited<string> = cited(
  '2027-12-31', 'published',
  'https://www.cms.gov/medicare/coverage/telehealth',
  VERIFIED,
  'Extended through Dec 31 2027 by the CAA 2026, signed Feb 3 2026. The in-person requirement '
  + 'is suspended through the same date.',
);

export const MEDICARE_BH_AUDIO_ONLY_PERMANENT: Cited<boolean> = cited(
  true, 'published',
  'https://www.cms.gov/medicare/coverage/telehealth',
  VERIFIED,
  'Audio-only is permanent for behavioural health.',
);
