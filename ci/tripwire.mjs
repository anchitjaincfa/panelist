#!/usr/bin/env node
/**
 * THE TRIPWIRE.
 *
 * A guard that silently resolves nothing passes green forever. If the `@/`
 * alias fails to resolve, `no-restricted-paths` matches zero imports and the
 * build stays green while the project's central claim - "the simulator is
 * blind" - quietly becomes false.
 *
 * So we do not trust the guards. We plant six real violations, one at a time,
 * and assert that the relevant guard FAILS, with the EXPECTED RULE, and then
 * assert the guards pass again on the clean tree. Everything is removed, even
 * on failure.
 *
 *   a) engine/ importing sim/internal/causal/*        -> ESLint boundaries rule
 *   b) engine/ -> sim/index -> sim/internal/causal/*  -> transitive graph walk
 *   c) app/ importing engine/*                        -> ESLint boundaries rule
 *   d) `a * b` inside view/                           -> no-restricted-syntax
 *   e) a surviving TODO(view) marker                  -> ci/greps.mjs `todo-view`
 *   f) a shipped placeholder attribute in app/        -> ci/greps.mjs `data-placeholder`
 *
 * (e) and (f) exist because acceptance criteria 10 and 12 were, until integration,
 * enforced by nothing at all: the markers were in the brief and in no gate. A criterion
 * with no gate is a comment.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");

/** @type {{file:string, prior:string|null}[]} */
const touched = [];
/** @type {string[]} */
const madeDirs = [];

function ensureDir(dir) {
  if (fs.existsSync(dir)) return;
  ensureDir(path.dirname(dir));
  fs.mkdirSync(dir);
  madeDirs.push(dir);
}

function plant(relPath, content) {
  const file = path.join(ROOT, relPath);
  ensureDir(path.dirname(file));
  const prior = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  touched.push({ file, prior });
  fs.writeFileSync(file, content);
  return file;
}

function cleanup() {
  for (const { file, prior } of touched.reverse()) {
    if (prior === null) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } else {
      fs.writeFileSync(file, prior);
    }
  }
  touched.length = 0;
  for (const dir of madeDirs.reverse()) {
    try {
      if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
    } catch {
      /* best effort */
    }
  }
  madeDirs.length = 0;
}

function eslintOn(targets) {
  const r = spawnSync(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["eslint", "--no-warn-ignored", "-f", "json", ...targets],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
  );
  let results = [];
  const raw = (r.stdout ?? "").trim();
  if (raw.startsWith("[")) {
    try {
      results = JSON.parse(raw);
    } catch {
      results = [];
    }
  }
  const ruleIds = new Set();
  const messages = [];
  for (const f of results) {
    for (const m of f.messages ?? []) {
      if (m.severity === 2) {
        if (m.ruleId) ruleIds.add(m.ruleId);
        messages.push(`${path.relative(ROOT, f.filePath)}:${m.line} ${m.ruleId ?? "(fatal)"} ${m.message}`);
      }
    }
  }
  return { status: r.status ?? 1, ruleIds, messages, stderr: r.stderr ?? "" };
}

function greps() {
  const r = spawnSync(process.execPath, [path.join(ROOT, "ci", "greps.mjs")], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return { status: r.status ?? 1, out: (r.stdout ?? "") + (r.stderr ?? "") };
}

function boundaries() {
  const r = spawnSync(process.execPath, [path.join(ROOT, "ci", "boundaries.mjs")], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return { status: r.status ?? 1, out: (r.stdout ?? "") + (r.stderr ?? "") };
}

const failures = [];
function check(name, ok, detail) {
  if (ok) {
    console.log(`  PASS  ${name}`);
  } else {
    console.log(`  FAIL  ${name}`);
    if (detail) console.log("        " + String(detail).split("\n").join("\n        "));
    failures.push(name);
  }
}

const STUB = "export const x = 1;\n";

try {
  // Stub targets the planted violations point at. They must exist, or the
  // specifier resolves to nothing and the guard has nothing to match - which
  // is precisely the failure mode this file exists to detect.
  plant("src/sim/internal/causal/x.ts", STUB);
  plant("src/engine/x.ts", STUB);

  // ---- (a) engine/ -> sim/internal/causal/*  (ESLint, one hop) -------------
  console.log("\ntripwire a: engine/ importing sim/internal/causal/*");
  {
    const f = plant(
      "src/engine/__tripwire.ts",
      'import { x } from "@/sim/internal/causal/x";\n\nexport const leaked = x;\n'
    );
    const r = eslintOn([f]);
    check(
      "ESLint rejects engine -> sim/internal/causal",
      r.status !== 0 && r.ruleIds.has("boundaries/no-restricted-paths"),
      `exit=${r.status} rules=[${[...r.ruleIds].join(", ")}]\n${r.messages.join("\n")}\n${r.stderr}`
    );
    fs.unlinkSync(f);
    touched.pop();
  }

  // ---- (b) engine/ -> sim/index -> sim/internal/causal/* (transitive) ------
  console.log("\ntripwire b: engine/ -> sim/index -> sim/internal/causal/* (transitive)");
  {
    const simIndex = path.join(SRC, "sim", "index.ts");
    const priorIndex = fs.existsSync(simIndex) ? fs.readFileSync(simIndex, "utf8") : "";
    plant("src/sim/index.ts", priorIndex + '\nexport { x } from "./internal/causal/x";\n');
    plant("src/engine/__tripwire2.ts", 'import { x } from "@/sim";\n\nexport const leaked2 = x;\n');

    const eb = eslintOn([path.join(SRC, "engine", "__tripwire2.ts")]);
    // Sanity: the one-hop rule is BLIND to this. If ESLint alone caught it we
    // would not know whether the transitive check works at all.
    if (eb.ruleIds.has("boundaries/no-restricted-paths")) {
      console.log("  note  ESLint also flagged it (harmless), still asserting the graph walk");
    }

    const b = boundaries();
    check(
      "Transitive graph walk rejects engine -> sim/index -> sim/internal",
      b.status !== 0 && /BOUNDARY VIOLATIONS/.test(b.out),
      `exit=${b.status}\n${b.out}`
    );
    cleanupTwo();
  }

  // ---- (c) app/ -> engine/* (ESLint) --------------------------------------
  console.log("\ntripwire c: app/ importing engine/*");
  {
    const f = plant(
      "src/app/__tripwire.tsx",
      'import { x } from "@/engine/x";\n\nexport default function T() {\n  return <div>{x}</div>;\n}\n'
    );
    const r = eslintOn([f]);
    check(
      "ESLint rejects app -> engine",
      r.status !== 0 && r.ruleIds.has("boundaries/no-restricted-paths"),
      `exit=${r.status} rules=[${[...r.ruleIds].join(", ")}]\n${r.messages.join("\n")}\n${r.stderr}`
    );
    fs.unlinkSync(f);
    touched.pop();
  }

  // ---- (d) arithmetic in view/ (ESLint) -----------------------------------
  console.log("\ntripwire d: arithmetic in view/");
  {
    const f = plant(
      "src/view/__tripwire.ts",
      "const a = 2;\nconst b = 3;\nexport const z = a * b;\n"
    );
    const r = eslintOn([f]);
    check(
      "ESLint rejects arithmetic in view/",
      r.status !== 0 && r.ruleIds.has("no-restricted-syntax"),
      `exit=${r.status} rules=[${[...r.ruleIds].join(", ")}]\n${r.messages.join("\n")}\n${r.stderr}`
    );
    fs.unlinkSync(f);
    touched.pop();
  }

  // ---- (e) a surviving TODO(view) marker (ci/greps.mjs) -------------------
  console.log("\ntripwire e: a surviving TODO(view) marker");
  {
    // The marker only ever appears in a comment, so the rule must NOT strip comments.
    // Planting it inside one is the whole point of this case.
    plant("src/view/__tripwire_todo.ts", "// TODO" + "(view): a number this file cannot compute.\nexport const t = 1;\n");
    const g = greps();
    check(
      "ci/greps.mjs rejects a surviving TODO(view)",
      g.status !== 0 && /\[todo-view\]/.test(g.out),
      `exit=${g.status}\n${g.out}`
    );
    cleanupOne();
  }

  // ---- (f) a shipped placeholder attribute (ci/greps.mjs) -----------------
  console.log("\ntripwire f: a data-placeholder attribute in shipped UI");
  {
    plant(
      "src/app/__tripwire_placeholder.tsx",
      "export default function T() {\n  return <div data-" + "placeholder>unknown</div>;\n}\n"
    );
    const g = greps();
    check(
      "ci/greps.mjs rejects a shipped placeholder attribute",
      g.status !== 0 && /\[data-placeholder\]/.test(g.out),
      `exit=${g.status}\n${g.out}`
    );
    cleanupOne();
  }
} finally {
  cleanup();
}

// ---- clean tree must be green -------------------------------------------
console.log("\ntripwire: the guards must PASS on the clean tree");
{
  const r = eslintOn([ROOT]);
  check("ESLint clean on the real tree", r.status === 0, `exit=${r.status}\n${r.messages.slice(0, 40).join("\n")}\n${r.stderr}`);
  const b = boundaries();
  check("Transitive graph walk clean on the real tree", b.status === 0, b.out);
  const g = greps();
  check("ci/greps.mjs clean on the real tree", g.status === 0, g.out);
}

if (failures.length) {
  console.error(`\ntripwire: FAIL - ${failures.length} guard(s) did not behave as required:`);
  for (const f of failures) console.error("  - " + f);
  console.error(
    "\nA guard that does not fire on a planted violation is worse than no guard.\n" +
      "Do not weaken the tripwire to make this pass - fix the guard."
  );
  process.exit(1);
}
console.log("\ntripwire: OK - all six violations were caught and the clean tree is green");

/** Undo exactly the last file planted. */
function cleanupOne() {
  const t = touched.pop();
  if (!t) return;
  if (t.prior === null) {
    if (fs.existsSync(t.file)) fs.unlinkSync(t.file);
  } else {
    fs.writeFileSync(t.file, t.prior);
  }
}

/** Undo just the files planted since the two shared stubs. */
function cleanupTwo() {
  for (let i = 0; i < 2; i++) {
    const t = touched.pop();
    if (!t) break;
    if (t.prior === null) {
      if (fs.existsSync(t.file)) fs.unlinkSync(t.file);
    } else {
      fs.writeFileSync(t.file, t.prior);
    }
  }
}
