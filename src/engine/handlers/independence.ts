/**
 * Handler slice — A4 — Independence Analyzer inputs.
 *
 * The keys, the module name and the exported symbol are FROZEN: `engine/step.ts` builds its
 * dispatch table from them, and a missing key is a compile error there.
 *
 * Every handler MUST NOT THROW. Anything illegal returns `reject(code, detail)` and the
 * reducer records it in `state.rejected`. None of these events is COSTLY — editing your own
 * assumptions is not an action against a payer, so no budget is charged.
 *
 * Note what these events do NOT do: they never write a derived number into the world. They
 * store an INPUT. Every output on the analyzer is recomputed from these inputs on read.
 */
import type { AssumptionValue } from '../../core/events';
import { PAYER_IDS } from '../../core/ids';
import { isIndependenceInputKey, platformDefault } from '../../data/rulebook/platforms';
import type { HandlerSlice } from './kit';
import { accept, reject } from './kit';

/** Clock-independent bounds. A shared link must never brick, so everything is clamped here. */
const MIN_HORIZON_MONTHS = 1;
const MAX_HORIZON_MONTHS = 120;
const MAX_WEIGHT_BP = 10_000;

function isFiniteInteger(n: number): boolean {
  return Number.isInteger(n);
}

/** A value is well-formed if every numeric member is a finite integer. */
function badPayload(v: AssumptionValue): string | null {
  switch (v.t) {
    case 'cents':
      return isFiniteInteger(v.cents) ? null : 'cents must be an integer number of cents';
    case 'bp':
      return isFiniteInteger(v.bp) ? null : 'bp must be an integer basis-point value';
    case 'int':
      return isFiniteInteger(v.n) ? null : 'int must be an integer';
    case 'days':
      return isFiniteInteger(v.days) ? null : 'days must be an integer number of days';
    case 'text':
      return v.s.length > 200 ? 'text is longer than 200 characters' : null;
    case 'date':
      return v.iso.length === 10 ? null : 'date must be YYYY-MM-DD';
    default:
      return null;
  }
}

export const independenceHandlers = {
  SetIndependenceInput: (state, ev) => {
    if (ev.key.length === 0) return reject('BAD_PAYLOAD', 'independence input key is empty');
    // A key no reader looks at is a silent no-op that reads as a success. See
    // `isIndependenceInputKey` for the four fixtures this caught.
    if (!isIndependenceInputKey(ev.key)) {
      return reject('BAD_PAYLOAD', `no independence input is read from the key ${ev.key}`);
    }
    const bad = badPayload(ev.value);
    if (bad !== null) return reject('BAD_PAYLOAD', bad);
    return accept({
      ...state,
      independence: {
        ...state.independence,
        inputs: { ...state.independence.inputs, [ev.key]: ev.value },
      },
    });
  },

  ResetIndependenceInput: (state, ev) => {
    if (state.independence.inputs[ev.key] === undefined) return accept(state);
    const next: Record<string, AssumptionValue> = {};
    for (const [k, v] of Object.entries(state.independence.inputs)) {
      if (k !== ev.key) next[k] = v;
    }
    return accept({ ...state, independence: { ...state.independence, inputs: next } });
  },

  SetIndependenceHorizon: (state, ev) => {
    if (!isFiniteInteger(ev.months)) {
      return reject('BAD_PAYLOAD', 'horizon must be a whole number of months');
    }
    if (ev.months < MIN_HORIZON_MONTHS || ev.months > MAX_HORIZON_MONTHS) {
      return reject(
        'BAD_PAYLOAD',
        `horizon must be between ${String(MIN_HORIZON_MONTHS)} and ${String(MAX_HORIZON_MONTHS)} months`,
      );
    }
    return accept({
      ...state,
      independence: { ...state.independence, horizonMonths: ev.months },
    });
  },

  SetScenarioRankingWeight: (state, ev) => {
    if (!isFiniteInteger(ev.weightBp)) {
      return reject('BAD_PAYLOAD', 'weight must be an integer basis-point value');
    }
    if (ev.weightBp < 0 || ev.weightBp > MAX_WEIGHT_BP) {
      return reject('BAD_PAYLOAD', 'weight must be between 0 and 10000 basis points');
    }
    return accept({
      ...state,
      independence: {
        ...state.independence,
        weightsBp: { ...state.independence.weightsBp, [ev.dimension]: ev.weightBp },
      },
    });
  },

  MarkContractHeldByPlatform: (state, ev) => {
    if (!PAYER_IDS.includes(ev.payerId)) {
      return reject('UNKNOWN_ENTITY', `unknown payer: ${ev.payerId}`);
    }
    if (platformDefault(ev.platformKey) === null) {
      return reject('UNKNOWN_ENTITY', `unknown platform: ${ev.platformKey}`);
    }
    const key = `${ev.payerId}|${ev.platformKey}`;
    return accept({
      ...state,
      independence: {
        ...state.independence,
        contractsHeldByPlatform: {
          ...state.independence.contractsHeldByPlatform,
          [key]: ev.heldByPlatform,
        },
      },
    });
  },
} satisfies HandlerSlice<
  | 'SetIndependenceInput'
  | 'ResetIndependenceInput'
  | 'SetIndependenceHorizon'
  | 'SetScenarioRankingWeight'
  | 'MarkContractHeldByPlatform'
>;
