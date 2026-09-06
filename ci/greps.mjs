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
    codeOnly: true,
  },
  {
    // INTEGRATION GATE. SPEC 9: an agent missing a number writes `TODO(view)` and renders a
    // placeholder rather than computing inline, and acceptance criterion 10 requires zero of
    // them on the integration branch. This is NOT `codeOnly`: the marker only ever appears in
    // a comment, so stripping comments would make the rule unable to fire at all - which is
    // the exact failure mode this file's tripwire exists to catch.
    id: "todo-view",
    re: /TODO\(view\)/,
    why: "A surviving TODO(view) is an unresolved view/engine seam. Acceptance criterion 10: zero on the integration branch. Compute the number in engine/ and render it, or delete the surface.",
    scope: (r) => under(r, "src"),
  },
  {
    // Acceptance criterion 12: every nav entry renders a real number and no shipped surface
    // carries a placeholder marker. The loading skeleton is `data-skeleton`, deliberately, so
    // this rule needs no exception.
    id: "data-placeholder",
    re: /data-placeholder/,
    why: "A shipped screen may not carry a data-placeholder. Every rendered computed value gets data-engine-value; a value that does not exist yet is an EmptyState, not a placeholder.",
    scope: (r) => under(r, "src/app") || under(r, "src/components"),
  },
  {
    id: "browser-globals",
    re: /\b(?:location|window|localStorage|sessionStorage)\s*\.\s*[A-Za-z_$][\w$]*/,
    why: "Only src/app/(app)/WorldProvider.tsx may touch the browser. Everything else uses useWorld() inside <ClientOnly>.",
    scope: (r) => under(r, "src") && r !== "src/app/(app)/WorldProvider.tsx",
    codeOnly: true,
  },
];


/**
 * Blank out comment text so prose cannot trip a code rule. A doc comment explaining WHY a
 * word is banned must not itself be a violation, and a sentence ending in "location." is not
 * a browser global. Rules opt in with `codeOnly: true`.
 */
function stripComments(lines) {
  let inBlock = false;
  return lines.map((line) => {
    let out = "";
    let i = 0;
    while (i < line.length) {
      if (inBlock) {
        const close = line.indexOf("*/", i);
        if (close === -1) { i = line.length; } else { inBlock = false; i = close + 2; }
        continue;
      }
      const lineC = line.indexOf("//", i);
      const blockC = line.indexOf("/*", i);
      if (blockC !== -1 && (lineC === -1 || blockC < lineC)) {
        out += line.slice(i, blockC);
        inBlock = true;
        i = blockC + 2;
        continue;
      }
      if (lineC !== -1) { out += line.slice(i, lineC); i = line.length; continue; }
      out += line.slice(i);
      i = line.length;
    }
    return out;
  });
}

const violations = [];
for (const file of walk(ROOT)) {
  const r = rel(file);
  const lines = fs.readFileSync(file, "utf8").split("\n");
  const codeLines = stripComments(lines);
  for (const rule of RULES) {
    if (!rule.scope(r)) continue;
    const target = rule.codeOnly ? codeLines : lines;
    target.forEach((line, i) => {
      const m = rule.re.exec(line);
      if (m) violations.push({ file: r, line: i + 1, rule, match: m[0], text: (lines[i] ?? line).trim().slice(0, 120) });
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
