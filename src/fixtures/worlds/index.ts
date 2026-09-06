/**
 * The four compiled-in scenarios. These ARE the reliable demo — they cannot cold-start or
 * expire. `/demo/solo-lmft-tulsa` is the default.
 *
 * Shared fixtures are READ-ONLY. You may read any of these. You may not edit one. If one is
 * wrong, stop and report — do not fix it and do not work around it.
 */
import type { ScenarioFixture } from './build';
import { coldStart } from './cold-start';
import { denialHeavyGroup } from './denial-heavy-group';
import { psydSacramento } from './psyd-sacramento';
import { soloLmftTulsa } from './solo-lmft-tulsa';

export type { ScenarioFixture } from './build';
export { coldStart, denialHeavyGroup, psydSacramento, soloLmftTulsa };

export const DEFAULT_SCENARIO_ID = 'solo-lmft-tulsa';

export const SCENARIOS: readonly ScenarioFixture[] = [
  soloLmftTulsa,
  psydSacramento,
  denialHeavyGroup,
  coldStart,
];

export const SCENARIO_IDS: readonly string[] = SCENARIOS.map((s) => s.scenarioId);

export function scenario(scenarioId: string): ScenarioFixture | null {
  for (const s of SCENARIOS) {
    if (s.scenarioId === scenarioId) return s;
  }
  return null;
}
