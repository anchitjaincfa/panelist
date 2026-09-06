/**
 * Handler slice — A7 — public / readiness check.
 *
 * The keys, the module name and the exported symbol are FROZEN: `engine/step.ts` builds its
 * dispatch table from them.
 *
 * Every handler has signature `(state, ev, ctx) => StepResult` and MUST NOT THROW. Return
 * `reject(code, detail)` for anything illegal; the reducer records it in `state.rejected`.
 *
 * The readiness check is a lead magnet that runs before there is a world. Its answers are the
 * VISITOR'S OWN STATEMENTS, so they live in `state.readinessAnswers` and are never merged into
 * `observed` — adopting a result writes a note and a tag against the provider, and changes no
 * observed fact.
 */
import type { AssumptionValue } from '../../core/events';
import { subjectKey } from '../../core/events';
import type { ObservedProvider } from '../../core/world';
import { isReadinessQuestionKey } from '../../data/rulebook/public';
import { readinessAdoptionNote } from '../public';
import type { HandlerSlice } from './kit';
import { accept, reject } from './kit';

const ADOPTED_TAG = 'readiness-adopted';

export const publicHandlers = {
  SetReadinessAnswer: (state, ev) => {
    if (!isReadinessQuestionKey(ev.questionKey)) {
      return reject('BAD_PAYLOAD', `unknown readiness question: ${ev.questionKey}`);
    }
    const answers: Readonly<Record<string, AssumptionValue>> = {
      ...state.readinessAnswers,
      [ev.questionKey]: ev.answer,
    };
    return accept({ ...state, readinessAnswers: answers });
  },

  ClearReadinessAnswers: (state) => {
    if (Object.keys(state.readinessAnswers).length === 0) return accept(state);
    return accept({ ...state, readinessAnswers: {} });
  },

  AdoptReadinessResultIntoWorld: (state, ev) => {
    const provider: ObservedProvider | undefined = state.observed.providers[ev.providerId];
    if (provider === undefined) {
      return reject('UNKNOWN_ENTITY', `no provider ${ev.providerId} to adopt the result onto`);
    }
    if (Object.keys(state.readinessAnswers).length === 0) {
      return reject('BAD_PAYLOAD', 'there are no readiness answers to adopt');
    }
    const key = subjectKey({ s: 'provider', providerId: ev.providerId });
    const existingTags: readonly string[] = state.workspace.tags[key] ?? [];
    const tags = existingTags.includes(ADOPTED_TAG)
      ? existingTags
      : [...existingTags, ADOPTED_TAG].slice().sort();
    return accept({
      ...state,
      workspace: {
        ...state.workspace,
        notes: [
          ...state.workspace.notes,
          {
            subjectKey: key,
            text: readinessAdoptionNote(state.readinessAnswers),
            onDay: state.meta.today,
          },
        ],
        tags: { ...state.workspace.tags, [key]: tags },
      },
    });
  },
} satisfies HandlerSlice<
  | 'SetReadinessAnswer'
  | 'ClearReadinessAnswers'
  | 'AdoptReadinessResultIntoWorld'
>;
