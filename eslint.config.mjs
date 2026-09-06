import path from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import importPlugin from "eslint-plugin-import";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

/*
 * ---------------------------------------------------------------------------
 * Panelist boundary enforcement
 * ---------------------------------------------------------------------------
 * The two architectural boundaries (SPEC 3) are:
 *   B1  nothing outside sim/ and eval/ may import sim/internal/causal/**
 *   B2  app/** may import view/** only - never engine/** or sim/**
 *
 * These are enforced with eslint-plugin-import's `no-restricted-paths`, which
 * is PATH based (so `../../` cannot defeat it) - unlike `no-restricted-imports`.
 *
 * The plugin is registered under the name `boundaries` rather than `import`
 * so that it can never collide with the copy of eslint-plugin-import that
 * eslint-config-next registers. `no-restricted-paths` still reads its resolver
 * from the canonical `settings["import/resolver-next"]` key.
 *
 * CRITICAL: if the `@/` alias does not RESOLVE, `no-restricted-paths` matches
 * nothing and passes green forever. `ci/tripwire.mjs` plants a real violation
 * and asserts this rule fires. Never delete that tripwire.
 */
const boundaryZones = [
  // B1 - the simulator's hidden causes are unreachable from reasoning/UI.
  { target: "./src/engine", from: "./src/sim/internal" },
  { target: "./src/view", from: "./src/sim/internal" },
  { target: "./src/app", from: "./src/sim/internal" },
  // B2 - the UI layer sees shaped view models only.
  { target: "./src/app", from: "./src/engine" },
  { target: "./src/app", from: "./src/sim" },
];

// Anything time-like or locale-like is banned outside the two files that are
// allowed to own it. Vercel runs UTC, the browser runs local: a `Date` in a
// component is both a hydration bug and a wrong deadline.
const TIME_ALLOWLIST = [
  "src/view/primitives.ts",
  "src/engine/dates.ts",
  "src/test/**",
  "src/eval/**",
  "**/*.test.ts",
  "**/*.test.tsx",
  "**/*.spec.ts",
  "**/*.spec.tsx",
];

// `no-restricted-syntax` does NOT merge across flat-config objects - the last
// matching object wins outright. So every block below that sets it must spread
// ANY_SYNTAX (and, where relevant, timeRestrictedSyntax) back in.
const ANY_SYNTAX = [
  {
    selector: "TSAsExpression > TSAnyKeyword",
    message: "`as any` is banned. Model the type properly or narrow it.",
  },
  {
    selector: "TSTypeAssertion > TSAnyKeyword",
    message: "`<any>` casts are banned.",
  },
];

const timeRestrictedSyntax = [
  {
    selector: "NewExpression[callee.name='Date']",
    message:
      "`new Date()` is banned. The clock is an integer epoch day on the world state; use engine/dates.ts.",
  },
  {
    selector: "MemberExpression[object.name='Date']",
    message: "`Date.*` is banned. Use engine/dates.ts (integer epoch-day arithmetic).",
  },
  {
    selector: "Identifier[name='Intl']",
    message: "`Intl` is banned - locale-dependent output is not deterministic. Use view/primitives.ts.",
  },
  {
    selector: "MemberExpression[property.name='toLocaleString']",
    message: "`toLocaleString` is banned - locale-dependent output is not deterministic.",
  },
  {
    selector: "MemberExpression[property.name='toLocaleDateString']",
    message: "`toLocaleDateString` is banned - locale-dependent output is not deterministic.",
  },
  {
    selector: "MemberExpression[property.name='toLocaleTimeString']",
    message: "`toLocaleTimeString` is banned - locale-dependent output is not deterministic.",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,

  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "node_modules/**",
    "next-env.d.ts",
    "ci/**",
    "coverage/**",
    "src/eval/results/**",
  ]),

  // -------------------------------------------------------------------------
  // Resolver + boundary zones
  // -------------------------------------------------------------------------
  {
    name: "panelist/boundaries",
    files: ["src/**/*.{ts,tsx}"],
    plugins: { boundaries: importPlugin },
    settings: {
      "import/resolver-next": [
        createTypeScriptImportResolver({
          alwaysTryTypes: true,
          project: path.join(ROOT, "tsconfig.json"),
        }),
      ],
    },
    rules: {
      "boundaries/no-restricted-paths": [
        "error",
        { basePath: ROOT, zones: boundaryZones },
      ],
    },
  },

  // -------------------------------------------------------------------------
  // Repo-wide correctness bans
  // -------------------------------------------------------------------------
  {
    name: "panelist/no-escape-hatches",
    files: ["**/*.{ts,tsx,mts}"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-ignore": true,
          "ts-expect-error": true,
          "ts-nocheck": true,
          "ts-check": false,
          minimumDescriptionLength: 1000,
        },
      ],
      "no-restricted-syntax": ["error", ...ANY_SYNTAX],
    },
  },

  // -------------------------------------------------------------------------
  // Determinism: no wall clock / locale outside the two owning files
  // -------------------------------------------------------------------------
  {
    name: "panelist/determinism",
    files: ["src/**/*.{ts,tsx}"],
    ignores: TIME_ALLOWLIST,
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "Date", message: "Use the integer epoch-day clock (engine/dates.ts)." },
        { name: "Intl", message: "Locale APIs are non-deterministic. Use view/primitives.ts." },
      ],
      "no-restricted-syntax": ["error", ...ANY_SYNTAX, ...timeRestrictedSyntax],
    },
  },

  // -------------------------------------------------------------------------
  // engine/**: pure, total, side-effect free
  // -------------------------------------------------------------------------
  {
    name: "panelist/engine-purity",
    files: ["src/engine/**/*.ts"],
    ignores: ["src/engine/dates.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "Date", message: "engine/ has no wall clock. Use state.today + engine/dates.ts." },
        { name: "Intl", message: "engine/ produces numbers, not formatted strings." },
        { name: "fetch", message: "engine/ is pure. No I/O." },
        { name: "crypto", message: "engine/ is deterministic. Use rand(seed, entityId, simDay, purpose)." },
        { name: "performance", message: "engine/ is deterministic. No wall-clock timers." },
        { name: "localStorage", message: "engine/ is pure. Persistence lives in WorldProvider." },
        { name: "sessionStorage", message: "engine/ is pure. Persistence lives in WorldProvider." },
        { name: "window", message: "engine/ is environment-free." },
        { name: "document", message: "engine/ is environment-free." },
      ],
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "Use rand(seed, entityId, simDay, purpose)." },
        { object: "crypto", property: "randomUUID", message: "Ids must be derived from stable identity, not randomness." },
        { object: "performance", property: "now", message: "engine/ is deterministic." },
        { object: "process", property: "env", message: "engine/ reads no environment." },
        { object: "Date", property: "now", message: "engine/ has no wall clock." },
      ],
      "no-restricted-syntax": [
        "error",
        ...ANY_SYNTAX,
        ...timeRestrictedSyntax,
        {
          selector: "CallExpression[callee.name='fetch']",
          message: "engine/ is pure. No I/O.",
        },
        {
          selector: "MemberExpression[object.name='process'][property.name='env']",
          message: "engine/ reads no environment.",
        },
        {
          selector: "MemberExpression[property.name='toFixed']",
          message: "`toFixed` is banned in engine/. Money is integer cents; format in view/primitives.ts.",
        },
        {
          selector: "MemberExpression[object.name='Math'][property.name='random']",
          message: "Use rand(seed, entityId, simDay, purpose).",
        },
      ],
    },
  },

  // -------------------------------------------------------------------------
  // view/**: presentation shaping only. NO arithmetic.
  // -------------------------------------------------------------------------
  // We ban `*`, `/`, `%` and every `Math.*` call. `+` is deliberately NOT
  // banned: it is indistinguishable from string concatenation at the syntax
  // level, and banning it would make label building impossible. If you find
  // yourself wanting `+` on two numbers in view/, that number belongs in
  // engine/ - this is a review-time rule, not a lint-time one.
  {
    name: "panelist/view-no-arithmetic",
    files: ["src/view/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...ANY_SYNTAX,
        ...timeRestrictedSyntax,
        {
          selector: "BinaryExpression[operator='*']",
          message: "No arithmetic in view/. Every computed number comes from engine/.",
        },
        {
          selector: "BinaryExpression[operator='/']",
          message: "No arithmetic in view/. Every computed number comes from engine/.",
        },
        {
          selector: "BinaryExpression[operator='%']",
          message: "No arithmetic in view/. Every computed number comes from engine/.",
        },
        {
          selector: "BinaryExpression[operator='**']",
          message: "No arithmetic in view/. Every computed number comes from engine/.",
        },
        {
          selector: "AssignmentExpression[operator=/^(\\*|\\/|%|\\*\\*)=$/]",
          message: "No arithmetic in view/. Every computed number comes from engine/.",
        },
        {
          selector: "MemberExpression[object.name='Math']",
          message: "No `Math.*` in view/. Every computed number comes from engine/.",
        },
      ],
    },
  },

  // -------------------------------------------------------------------------
  // app/**: composition only
  // -------------------------------------------------------------------------
  {
    name: "panelist/app-shell",
    files: ["src/app/**/*.{ts,tsx}"],
    ignores: ["src/app/**/WorldProvider.tsx"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "Date", message: "Use the integer epoch-day clock." },
        { name: "Intl", message: "Locale APIs are non-deterministic." },
        {
          name: "location",
          message: "Only src/app/(app)/WorldProvider.tsx may read location. Use useWorld().",
        },
        {
          name: "window",
          message: "Only src/app/(app)/WorldProvider.tsx may touch window. Wrap in <ClientOnly>.",
        },
        {
          name: "localStorage",
          message: "Only src/app/(app)/WorldProvider.tsx may touch localStorage.",
        },
      ],
    },
  },
]);

export default eslintConfig;
