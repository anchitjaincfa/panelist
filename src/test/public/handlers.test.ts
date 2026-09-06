/**
 * The three `public` handlers, through the real reducer.
 *
 * `step` NEVER throws: an unknown question key, an unknown provider and an empty answer set all
 * become recorded no-ops in `state.rejected`, because a shared URL must never brick.
 */
import { describe, expect, it } from 'vitest';
import type { PanelistEvent } from '@/core/events';
import { initial, step, world } from '@/engine/step';
import { READINESS_QUESTION_KEYS } from '@/data/rulebook/public';

const SEED = 101;

const firstKey: string = READINESS_QUESTION_KEYS[0] ?? 'individualNpi';

const yes = { t: 'bool', b: true } as const;
const no = { t: 'bool', b: false } as const;

function setAnswer(id: `ev_${string}`, questionKey: string): PanelistEvent {
  return { id, k: 'SetReadinessAnswer', questionKey, answer: yes };
}

describe('SetReadinessAnswer', () => {
  it('stores an answer under its question key', () => {
    const s = step(
      initial(SEED, 'test'),
      setAnswer('ev_1', firstKey),
    );
    expect(s.readinessAnswers[firstKey]).toEqual({ t: 'bool', b: true });
    expect(s.rejected.length).toBe(0);
  });

  it('rejects an unknown question key as a recorded no-op', () => {
    const s = step(
      initial(SEED, 'test'),
      setAnswer('ev_1', 'not-a-question'),
    );
    expect(Object.keys(s.readinessAnswers).length).toBe(0);
    expect(s.rejected.length).toBe(1);
    expect(s.rejected[0]?.code).toBe('BAD_PAYLOAD');
  });

  it('the last answer to a question wins, and nothing else moves', () => {
    const events: readonly PanelistEvent[] = [
      setAnswer('ev_1', firstKey),
      { id: 'ev_2', k: 'SetReadinessAnswer', questionKey: firstKey, answer: no },
    ];
    const s = world(SEED, events, 'test');
    expect(s.readinessAnswers[firstKey]).toEqual({ t: 'bool', b: false });
    expect(Object.keys(s.readinessAnswers).length).toBe(1);
  });
});

describe('ClearReadinessAnswers', () => {
  it('empties the answers and is a silent no-op when there are none', () => {
    const events: readonly PanelistEvent[] = [
      setAnswer('ev_1', firstKey),
      { id: 'ev_2', k: 'ClearReadinessAnswers' },
      { id: 'ev_3', k: 'ClearReadinessAnswers' },
    ];
    const s = world(SEED, events, 'test');
    expect(Object.keys(s.readinessAnswers).length).toBe(0);
    expect(s.rejected.length).toBe(0);
  });
});

describe('AdoptReadinessResultIntoWorld', () => {
  it('refuses a provider that does not exist', () => {
    const events: readonly PanelistEvent[] = [
      setAnswer('ev_1', firstKey),
      { id: 'ev_2', k: 'AdoptReadinessResultIntoWorld', providerId: 'prv_999' },
    ];
    const s = world(SEED, events, 'test');
    expect(s.rejected.length).toBe(1);
    expect(s.rejected[0]?.code).toBe('UNKNOWN_ENTITY');
    expect(s.workspace.notes.length).toBe(0);
  });

  it('refuses to adopt an empty answer set rather than writing an empty note', () => {
    const s = step(
      initial(SEED, 'test'),
      { id: 'ev_1', k: 'AdoptReadinessResultIntoWorld', providerId: 'prv_1' },
    );
    expect(s.rejected.length).toBe(1);
    expect(s.workspace.notes.length).toBe(0);
  });

  it('never merges an answer into observed state', () => {
    const events: readonly PanelistEvent[] = [
      setAnswer('ev_1', firstKey),
    ];
    const s = world(SEED, events, 'test');
    expect(Object.keys(s.observed.providers).length).toBe(0);
    expect(Object.keys(s.assertions).length).toBe(0);
  });
});

describe('the reducer stays total', () => {
  it('a malformed public event is a recorded no-op, not a throw', () => {
    const s = step(initial(SEED, 'test'), {
      id: 'ev_1', k: 'SetReadinessAnswer', questionKey: '', answer: { t: 'unknown' },
    });
    expect(s.rejected.length).toBe(1);
    expect(s.meta.eventCount).toBe(1);
  });
});
