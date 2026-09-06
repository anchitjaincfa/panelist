#!/usr/bin/env node
/**
 * Transitive boundary check.
 *
 * ESLint's `no-restricted-paths` is a ONE HOP check: it sees the specifier a
 * file writes, nothing more. It therefore misses
 *
 *     engine/x.ts -> sim/index.ts -> sim/internal/causal/truth.ts
 *
 * which is exactly the leak that would invalidate the project's central claim
 * ("the simulator is blind"). This script builds the whole module graph under
 * src/ and asserts reachability, not adjacency.
 *
 * The graph is built from a deterministic specifier scan rather than from a
 * resolver we cannot audit, and ANY unresolvable `@/` or relative specifier is
 * a hard failure - a graph with silent holes in it is worse than no graph,
 * because it passes.
 *
 * `npm run boundaries` runs `madge --circular` first (cycles make reachability
 * arguments meaningless) and then this file.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");

const CODE_EXT = [".ts", ".tsx"];
const PROBE = [".ts", ".tsx", ".d.ts", ".json", "/index.ts", "/index.tsx"];

/** @param {string} dir */
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name === "results") continue;
      walk(full, out);
    } else if (CODE_EXT.includes(path.extname(e.name))) {
      out.push(full);
    }
  }
  return out;
}

const SPEC_RE =
  /(?:^|[\s;}])(?:import|export)\s+(?:type\s+)?[^'"()]*?from\s*['"]([^'"]+)['"]|(?:^|[\s;}])import\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

/** @param {string} file */
function specifiers(file) {
  const src = fs.readFileSync(file, "utf8");
  const found = new Set();
  for (const m of src.matchAll(SPEC_RE)) {
    const s = m[1] ?? m[2] ?? m[3] ?? m[4];
    if (s) found.add(s);
  }
  return [...found];
}

function resolveSpec(fromFile, spec) {
  let base = null;
  if (spec.startsWith("@/")) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith("./") || spec.startsWith("../")) base = path.resolve(path.dirname(fromFile), spec);
  else return { kind: "external" };

  if (fs.existsSync(base) && fs.statSync(base).isFile()) return { kind: "file", file: base };
  for (const p of PROBE) {
    const cand = base + p;
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return { kind: "file", file: cand };
  }
  return { kind: "unresolved" };
}

const files = walk(SRC);
/** @type {Map<string, string[]>} */
const graph = new Map();
const unresolved = [];

for (const f of files) {
  const edges = [];
  for (const spec of specifiers(f)) {
    const r = resolveSpec(f, spec);
    if (r.kind === "file") edges.push(r.file);
    else if (r.kind === "unresolved") unresolved.push(`${path.relative(ROOT, f)} -> "${spec}"`);
  }
  graph.set(f, edges);
}

const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");
const under = (f, dir) => {
  const r = rel(f);
  return r === dir || r.startsWith(dir + "/");
};

const ZONES = [
  { targets: ["src/engine", "src/view", "src/app"], forbidden: ["src/sim/internal"], why: "Boundary 1: the reasoning engine and the UI have no import path to the simulator's hidden causes." },
  {
    targets: ["src/app"],
    forbidden: ["src/engine", "src/sim"],
    // DIRECT ONLY. `app -> view -> engine/format` is REQUIRED by the architecture: view/ contains
    // no arithmetic, so every display string is produced engine-side. A transitive rule here would
    // forbid every screen that renders a computed number. Boundary 1 stays transitive because
    // `engine -> sim/index -> sim/internal` is exactly the leak it exists to catch.
    directOnly: true,
    why: "Boundary 2: app/** composes view/** only (direct imports of engine/ or sim/ are forbidden).",
  },
];

const violations = [];

for (const zone of ZONES) {
  for (const start of files) {
    if (!zone.targets.some((t) => under(start, t))) continue;
    // BFS keeping the path so the error message is actionable.
    const seen = new Set([start]);
    /** @type {string[][]} */
    const queue = [[start]];
    while (queue.length) {
      const chain = queue.shift();
      const node = chain[chain.length - 1];
      for (const next of graph.get(node) ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        const chain2 = [...chain, next];
        if (zone.forbidden.some((d) => under(next, d))) {
          // chain2 is [start, ..., next]; a direct import is length 2.
          if (!zone.directOnly || chain2.length === 2) violations.push({ zone, chain: chain2 });
          continue;
        }
        queue.push(chain2);
      }
    }
  }
}

let failed = false;

if (unresolved.length) {
  failed = true;
  console.error("\nUNRESOLVED IMPORTS (the boundary graph would have holes in it):");
  for (const u of [...new Set(unresolved)].sort()) console.error("  " + u);
}

if (violations.length) {
  failed = true;
  console.error("\nBOUNDARY VIOLATIONS (transitive):");
  const seenMsg = new Set();
  for (const v of violations) {
    const msg = v.chain.map(rel).join("\n       -> ");
    if (seenMsg.has(msg)) continue;
    seenMsg.add(msg);
    console.error(`\n  ${v.zone.why}\n       ${msg}`);
  }
}

if (failed) {
  console.error(`\nboundaries: FAIL (${violations.length} violation(s), ${unresolved.length} unresolved)`);
  process.exit(1);
}

console.log(`boundaries: OK - ${files.length} module(s), 0 violations, 0 unresolved specifiers`);
