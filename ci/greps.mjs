#!/usr/bin/env node
/**
 * Blocking greps. Cheap, unambiguous, and they catch the class of drift that
 * a type system cannot: nine agents inventing nine visual languages, a stray
 * hex literal that bypasses the token system, banned copy, and any file other
 * than WorldProvider reaching for the browser.
 *
 * This file lives in ci/, which is excluded from the scan - otherwise the
 * patterns below would match themselves.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SKIP_DIRS = new Set([
  "node_modules", ".next", ".git", "ci", ".github", "out", "build",
  "coverage", "public", "docs", "test-results", "playwright-report",
]);
const SKIP_FILES = new Set(["package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml"]);
const EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css", ".json"]);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      walk(path.join(dir, e.name), out);
    } else if (EXTS.has(path.extname(e.name)) && !SKIP_FILES.has(e.name)) {
      out.push(path.join(dir, e.name));
    }
  }
  return out;
}

const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");
const under = (r, prefix) => r === prefix || r.startsWith(prefix + "/");

/**
 * @type {{id:string, re:RegExp, why:string, scope:(r:string)=>boolean}[]}
 */
const RULES = [
  {
    id: "tailwind-v3-config",
    re: /tailwind\.config/,
    why: "Tailwind v4 has no config file. Design tokens live in src/app/globals.css @theme.",
    scope: () => true,
  },
  {
    id: "tailwind-v3-directive",
    re: /@tailwind /,
    why: 'Tailwind v4 uses a single `@import "tailwindcss";`.',
    scope: () => true,
  },
  {
    id: "theme-extend",
    re: /theme\.extend/,
    why: "Tailwind v4 has no theme.extend. Add a token to the @theme block instead.",
    scope: () => true,
  },
  {
    id: "bg-opacity",
    re: /bg-opacity-/,
    why: "Removed in Tailwind v4. Use the bg-<token>/<alpha> slash syntax.",
    scope: () => true,
  },
  {
    id: "hex-color-literal",
    re: /#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\b/,
    why: "Colors must come from @theme tokens, not hex literals.",
    scope: (r) => under(r, "src/app") || under(r, "src/components"),
  },
  {
    id: "banned-copy",
    re: /traceback|audit trail|AI-powered|guarantee|68,000/i,
    why: "Banned copy (SPEC 2, 7). Panelist ranks hypotheses; it does not trace, guarantee, or cite unverified figures.",
    scope: (r) => under(r, "src"),
  },
  {
    id: "browser-globals",
    re: /\b(?:location|window|localStorage|sessionStorage)\s*\./,
    why: "Only src/app/(app)/WorldProvider.tsx may touch the browser. Everything else uses useWorld() inside <ClientOnly>.",
    scope: (r) => under(r, "src") && r !== "src/app/(app)/WorldProvider.tsx",
  },
];

const violations = [];
for (const file of walk(ROOT)) {
  const r = rel(file);
  const lines = fs.readFileSync(file, "utf8").split("\n");
  for (const rule of RULES) {
    if (!rule.scope(r)) continue;
    lines.forEach((line, i) => {
      const m = rule.re.exec(line);
      if (m) violations.push({ file: r, line: i + 1, rule, match: m[0], text: line.trim().slice(0, 120) });
    });
  }
}

if (violations.length) {
  const byRule = new Map();
  for (const v of violations) {
    if (!byRule.has(v.rule.id)) byRule.set(v.rule.id, []);
    byRule.get(v.rule.id).push(v);
  }
  for (const [id, vs] of byRule) {
    console.error(`\n[${id}] ${vs[0].rule.why}`);
    for (const v of vs) console.error(`  ${v.file}:${v.line}  ${v.text}`);
  }
  console.error(`\ngreps: FAIL - ${violations.length} violation(s)`);
  process.exit(1);
}

console.log("greps: OK");
