/**
 * Monkeypatch the ambient, non-deterministic globals so any use inside `engine/` FAILS LOUDLY.
 *
 * `Date` in a component is a hydration bug AND a wrong deadline: Vercel is UTC and the browser
 * is local. `Math.random` breaks replay. `Intl` differs between Node and Chrome, so a formatted
 * string would not be stable across environments — which is why formatting is hand-rolled.
 */
export type Restore = () => void;

/** Install the traps. Returns a function that puts the globals back. */
export function forbidAmbient(): Restore {
  const g = globalThis as unknown as Record<string, unknown>;
  const realDate = g['Date'];
  const realRandom = Math.random;
  const realIntl = g['Intl'];

  const boom = (what: string) => () => {
    throw new Error(`${what} is banned in engine code — it is not deterministic`);
  };

  g['Date'] = new Proxy(Object as unknown as object, {
    construct: boom('new Date()'),
    apply: boom('Date()'),
    get: (_t, prop) => {
      if (prop === 'now') return boom('Date.now()');
      throw new Error(`Date.${String(prop)} is banned in engine code`);
    },
  });
  Math.random = boom('Math.random()') as unknown as typeof Math.random;
  g['Intl'] = new Proxy({} as object, {
    get: (_t, prop) => {
      throw new Error(`Intl.${String(prop)} is banned — ICU differs between Node and Chrome`);
    },
  });

  return () => {
    g['Date'] = realDate;
    Math.random = realRandom;
    g['Intl'] = realIntl;
  };
}
