import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * `npm run eval` — a SEPARATE Vitest project whose only member is the eval entry point.
 *
 * It is separate on purpose. The main config includes `src/**\/*.{test,spec}.ts`, which
 * `src/eval/generate.eval.ts` deliberately does not match, so running the test suite can never
 * rewrite the published results as a side effect. The eval is a thing you run, look at, and
 * commit — not something that quietly changes underneath a test run.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/eval/generate.eval.ts"],
    globals: false,
    reporters: ["default"],
    // 300 worlds, ~660 triages and 2000 bootstrap resamples per metric. Slower than a unit
    // test and nowhere near a default timeout, but the default is not worth relying on.
    testTimeout: 600_000,
    hookTimeout: 600_000,
  },
});
