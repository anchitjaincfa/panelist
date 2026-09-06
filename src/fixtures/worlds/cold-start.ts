/**
 * COLD START — designed, not empty.
 *
 * No data IN PANELIST is not the same as no data at the practice. This scenario imports a
 * small roster and an evidence bundle, requires resolving ONE ambiguous mapping, and yields a
 * real first task on the other side of it.
 */
import type { EventPayload, ScenarioFixture } from './build';
import { withEventIds } from './build';

const payloads: readonly EventPayload[] = [
  { k: 'AcknowledgeBanner', banner: 'coldStart' },
  { k: 'AcknowledgeBanner', banner: 'syntheticData' },

  { k: 'ImportRoster', fixtureId: 'roster-two-clinicians', providerIds: ['prv_1', 'prv_2'] },
  { k: 'ImportEvidenceBundle', fixtureId: 'evidence-eight-artifacts' },

  // The ambiguous row: two providers in the imported file share a surname and a location, and
  // the roster gives no NPI. It cannot be resolved by rule — a person has to choose.
  { k: 'ResolveImportMapping', mappingId: 'map_1', chosen: 'prv_2' },
  // And a row that is simply wrong and should not become a provider at all.
  { k: 'RejectImportRow', mappingId: 'map_2', reason: 'Front-desk staff, not a clinician.' },
];

export const coldStart: ScenarioFixture = {
  scenarioId: 'cold-start',
  seed: 404,
  title: 'Cold start',
  blurb:
    'Nothing in Panelist yet, but plenty at the practice. Import what you have, resolve the one '
    + 'row that cannot be resolved by rule, and you have a first task.',
  events: withEventIds(payloads),
};
