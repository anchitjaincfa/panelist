/**
 * COLD START — designed, not empty.
 *
 * No data IN PANELIST is not the same as no data at the practice. This scenario imports a
 * small roster and an evidence bundle, requires resolving ONE ambiguous mapping, and yields a
 * real first task on the other side of it.
 *
 * INTEGRATION. Every event below except the two banners used to land in `state.rejected`,
 * because the four cold-start handlers were still `NOT_IMPLEMENTED` — so this scenario, which
 * exists to prove that an empty Panelist is not an empty practice, rendered as an empty
 * product. The imports are real now; `src/test/integration/scenarios.test.ts` asserts that no
 * scenario ever silently drops an event again.
 *
 * The first task on the other side of the import: the associate is on the group roster and has
 * no individual application anywhere. Advance the clock and the roster comes back with her
 * name removed from it.
 */
import type { EventPayload, ScenarioFixture } from './build';
import { grain, LOC1, PRD_NBH, PRV1, PRV2, TIN1, withEventIds } from './build';
import { EVIDENCE_FIXTURE_ID, ROSTER_FIXTURE_ID } from '../coldstart';

const payloads: readonly EventPayload[] = [
  { k: 'AcknowledgeBanner', banner: 'coldStart' },
  { k: 'AcknowledgeBanner', banner: 'syntheticData' },

  { k: 'ImportRoster', fixtureId: ROSTER_FIXTURE_ID, providerIds: [PRV1, PRV2] },
  { k: 'ImportEvidenceBundle', fixtureId: EVIDENCE_FIXTURE_ID },

  // The ambiguous row: two providers in the imported file share a surname and a location, and
  // the roster gives no NPI. It cannot be resolved by rule — a person has to choose.
  { k: 'ResolveImportMapping', mappingId: 'map_1', chosen: PRV2 },
  // And a row that is simply wrong and should not become a provider at all.
  { k: 'RejectImportRow', mappingId: 'map_2', reason: 'Front-desk staff, not a clinician.' },

  // What the practice had already done before Panelist existed: the owner's individual
  // application is in, and the group roster went to the plan with both names on it.
  {
    k: 'CreateApplication', applicationId: 'app_1',
    grain: grain(PRV1, 'nbh', PRD_NBH, TIN1, LOC1), route: 'caqh_plus_supplement',
  },
  { k: 'SubmitApplication', applicationId: 'app_1' },
  {
    k: 'SubmitRosterToPayer', rosterSubmissionId: 'ros_1', groupId: 'grp_1', payerId: 'nbh',
    productId: PRD_NBH, providerIds: [PRV1, PRV2],
  },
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
