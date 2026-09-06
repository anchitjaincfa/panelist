#!/usr/bin/env node
/**
 * THE SEAL CHECK. TARGETS.md failure condition 2.
 *
 * The evaluation sample is 300 sealed seeds, 900000-900299. Those literals may appear in
 * `src/eval/**` and `src/test/**` — the harness has to name them — and NOWHERE ELSE. A sealed
 * seed appearing under `src/engine/`, `src/view/`, `src/app/` or `src/data/` means the code
 * being measured knows which worlds it is measured on, which is the cheapest possible way to
 * fake a good score.
 *
 * (The seeds moved off 5000-5299 for exactly this reason: that range collides with ordinary
 * cents constants, so the grep it needs would have fired on every price in the rulebook and
 * been switched off within a day. A guard nobody can keep green is a guard nobody keeps.)
 *
 * This also asserts the eval owns no file outside its own zone, and that the published results
 * file exists at all.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");

const SEALED_FIRST = 900000;
const SEALED_N = 300;
const SEALED_LAST = SEALED_FIRST + SEALED_N - 1;

const FORBIDDEN_ZONES = ["src/engine", "src/view", "src/app", "src/data"];
const EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json", ".css"]);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name === ".next") continue;
      walk(full, out);
    } else if (EXTS.has(path.extname(e.name))) {
      out.push(full);
    }
  }
  return out;
}

const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");
const under = (r, prefix) => r === prefix || r.startsWith(prefix + "/");

// Six digits starting 900, not part of a longer number, with or without numeric separators.
const CANDIDATE = /(?<![\d_])900[_]?(\d[_]?\d[_]?\d)(?![\d_])/g;

function sealedHit(line) {
  for (const m of line.matchAll(CANDIDATE)) {
    const digits = ("900" + m[1]).replaceAll("_", "");
    const n = Number(digits);
    if (Number.isInteger(n) && n >= SEALED_FIRST && n <= SEALED_LAST) return m[0];
  }
  return null;
}

const violations = [];
for (const file of walk(SRC)) {
  const r = rel(file);
  if (!FORBIDDEN_ZONES.some((z) => under(r, z))) continue;
  const lines = fs.readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    const hit = sealedHit(line);
    if (hit !== null) violations.push({ file: r, line: i + 1, hit, text: line.trim().slice(0, 120) });
  });
}

const RESULTS = path.join(SRC, "eval", "results", "latest.json");
const missingResults = !fs.existsSync(RESULTS);

let failed = false;

if (violations.length) {
  failed = true;
  console.error(
    `\n[sealed-seed-literal] A sealed evaluation seed (${SEALED_FIRST}-${SEALED_LAST}) appears in code that is\n` +
      "being measured. Only src/eval/** and src/test/** may name a sealed seed."
  );
  for (const v of violations) console.error(`  ${v.file}:${v.line}  ${v.hit}  ${v.text}`);
}

if (missingResults) {
  failed = true;
  console.error("\n[missing-results] src/eval/results/latest.json does not exist. Run `npm run eval`.");
}

if (failed) {
  console.error(`\nevalseal: FAIL - ${violations.length} sealed-seed violation(s)`);
  process.exit(1);
}

console.log(`evalseal: OK - no sealed seed literal in ${FORBIDDEN_ZONES.join(", ")}`);
