// Presets (presets.ts): saved, read back and checked again; a name that is no file name and no path; a
// body with only its own keys; bounded in number and size; a file read whole only when it is a file of
// bounded size; a broken entry named, left out and kept; nothing written while the file cannot be read;
// and a preset that no longer passes is shown as such.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readEvalCatalog } from "./evalCatalog";
import { MAX_FILE_BYTES, MAX_PRESETS, PRESETS_FILE_NAME, Presets, readPresetsFile } from "./presets";
import { RunRequestError, checkRun, knownProviders, whatOf, type RunContext } from "./runDescription";
import { Refusal } from "./supervisor";
import type { ServerSettings } from "./types";

const KEY = "sk-openai-0123456789";
let ctx: RunContext = { providers: knownProviders({ OPENAI_API_KEY: KEY }, null), maxPlayers: 8, baseUrlSet: false, providersFile: null };
/** Launch's check: a 422 with the description's words. */
const check = (raw: unknown) => {
  try {
    return checkRun(raw, ctx);
  } catch (error) {
    if (error instanceof RunRequestError) throw new Refusal(422, error.message);
    throw error;
  }
};
const Z1 = { kind: "eval", server: 6, scenario: "z1-dragon-from-nothing", evalAgent: "brain", chat: "on", out: "z10l" };
const SETTINGS: ServerSettings = { type: "FABRIC", replay: false, seed: "-4172144997902289642", difficulty: "easy" };

function store() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-presets-"));
  let n = 0;
  const presets = new Presets({ dir, check, what: (d) => whatOf(d), now: () => new Date("2026-11-26T12:00:00.000Z"), newId: () => (++n).toString(16).padStart(8, "0") });
  return { dir, presets, file: path.join(dir, PRESETS_FILE_NAME) };
}

const refusal = (work: () => unknown, status: number, pattern: RegExp): void => {
  assert.throws(work, (e: unknown) => e instanceof Refusal && e.status === status && pattern.test(e.message), String(pattern));
};

test("saved, read back and checked again: the run as Launch checked it, the settings as Servers checks them, nothing of .env", () => {
  const { presets, file } = store();
  const saved = presets.save({ name: "z1 long run", run: Z1, server: SETTINGS }, "browser-2");
  assert.deepEqual(saved, { id: "00000001", name: "z1 long run", replaced: false, message: "preset z1 long run saved" });
  const listed = presets.list();
  assert.equal(listed.writable, true);
  assert.deepEqual(listed.problems, []);
  const p = listed.presets[0];
  assert.equal(p.name, "z1 long run");
  assert.equal(p.problem, null);
  assert.equal(p.broken, false);
  assert.deepEqual(p.server, SETTINGS);
  assert.equal(p.by, "browser-2");
  assert.equal(p.what, "eval z1-dragon-from-nothing with the agent brain, 1 run");
  assert.deepEqual(p.run, checkRun(Z1, ctx), "the whole checked description, every default in it");
  const text = fs.readFileSync(file, "utf8");
  assert.ok(!text.includes(KEY), "no key");
  assert.deepEqual(Object.keys(JSON.parse(text).presets[0]).sort(), ["by", "id", "name", "run", "savedAt", "server"]);
  const got = presets.get("00000001");
  assert.equal(got.run?.scenario, "z1-dragon-from-nothing");
});

test("a preset that no longer passes is shown as such and gives no run: a provider's key gone, a scenario gone from the code", () => {
  const { presets } = store();
  presets.save({ name: "agent", run: { server: 2, bots: ["Alex"], goal: "wood" } }, "browser-1");
  presets.save({ name: "z1", run: Z1 }, "browser-1");
  const before = ctx;
  try {
    ctx = { ...before, providers: knownProviders({}, null) };
    const listed = presets.list();
    for (const p of listed.presets) {
      assert.match(p.problem ?? "", /^it no longer passes Launch's check: Provider: openai needs OPENAI_API_KEY in \.env, which is not set$/);
      assert.equal(p.run, null);
    }
    assert.equal(presets.get("00000001").run, null);
    // A scenario the code no longer has.
    const without = readEvalCatalog();
    without.scenarios = without.scenarios.filter((s) => s.id !== "z1-dragon-from-nothing");
    ctx = { ...before, catalog: without };
    const z1 = presets.list().presets.find((p) => p.name === "z1");
    assert.match(z1?.problem ?? "", /Scenario \(scenario\) is a scenario of the eval's registry/);
  } finally {
    ctx = before;
  }
  assert.equal(presets.list().presets.every((p) => p.problem === null), true, "and passes again once the key is back");
});

test("a name is no file name and no path; a body takes only its own keys, and none is repeated", () => {
  const { presets } = store();
  for (const name of ["", "   ", ".", "..", "a.b", "a/b", "a\\b", "C:x", "x".repeat(41), "z1\nx", "a\tb", "<b>", "é", 7, null]) {
    refusal(() => presets.save({ name, run: Z1 }, "browser-1"), 422, /a preset's name/);
  }
  assert.equal(presets.save({ name: "  ok-name_2 x  ", run: Z1 }, "browser-1").name, "ok-name_2 x", "trimmed");
  refusal(() => presets.save({ name: "x", run: Z1, path: "../../evil", cmd: "id" }, "browser-1"), 422, /^2 keys of the request are no part of a preset$/);
  refusal(() => presets.save({ name: "x", run: { ...Z1, sneaky: "sk-guess-1234" } }, "browser-1"), 422, /^1 key of the request is no option of a run$/);
  refusal(() => presets.save({ name: "x", run: Z1, server: { ...SETTINGS, mods: ["x"] } }, "browser-1"), 422, /the server's settings: 1 unknown setting/);
  refusal(() => presets.save({ name: "x", run: Z1, replace: "yes" }, "browser-1"), 422, /replace is true or false/);
  refusal(() => presets.save({ name: "x", run: Z1 }, "admin"), 400, /a paired browser/);
  refusal(() => presets.save([], "browser-1"), 422, /\{name, run, server\?, replace\?\}/);
  refusal(() => presets.get("../00000001"), 404, /no such preset/);
});

test("names are unique without regard to case; replace keeps the id; rename and delete; at most MAX_PRESETS", () => {
  const { presets } = store();
  presets.save({ name: "Long", run: Z1 }, "browser-1");
  refusal(() => presets.save({ name: "long", run: Z1 }, "browser-1"), 409, /a preset named long exists/);
  const replaced = presets.save({ name: "long", run: { ...Z1, runs: 3 }, replace: true }, "browser-2");
  assert.equal(replaced.id, "00000001");
  assert.equal(presets.list().presets.length, 1);
  assert.equal(presets.get("00000001").run?.runs, 3);
  presets.save({ name: "other", run: Z1 }, "browser-1");
  refusal(() => presets.rename("00000001", { name: "OTHER" }), 409, /a preset named OTHER exists/);
  refusal(() => presets.rename("00000001", { name: "x", id: "00000002" }), 422, /the body takes only name/);
  assert.equal(presets.rename("00000001", { name: "z1 nightly" }).name, "z1 nightly");
  assert.equal(presets.delete("00000002").name, "other");
  refusal(() => presets.delete("00000002"), 404, /no such preset/);
  for (let i = presets.list().presets.length; i < MAX_PRESETS; i++) presets.save({ name: `p${i}`, run: Z1 }, "browser-1");
  refusal(() => presets.save({ name: "one more", run: Z1 }, "browser-1"), 409, new RegExp(`^${MAX_PRESETS} presets are kept at most`));
});

test("the file: read only as a file of bounded size; while it cannot be read nothing is written; a broken entry is named, kept and deletable", () => {
  const { presets, file, dir } = store();
  // Too large: unreadable, and no write replaces it.
  fs.writeFileSync(file, `{"version":1,"presets":[]}${" ".repeat(MAX_FILE_BYTES)}`);
  assert.equal(readPresetsFile(file).state, "unreadable");
  assert.equal(presets.list().writable, false);
  refusal(() => presets.save({ name: "x", run: Z1 }, "browser-1"), 503, /cannot be read .*nothing is written/);
  assert.ok(fs.statSync(file).size > MAX_FILE_BYTES, "left as it was");
  // Not JSON: likewise.
  fs.writeFileSync(file, "{not json");
  refusal(() => presets.delete("00000001"), 503, /cannot be read/);
  assert.equal(fs.readFileSync(file, "utf8"), "{not json");
  // A directory in its place.
  fs.rmSync(file);
  fs.mkdirSync(file);
  assert.equal(readPresetsFile(file).state, "unreadable");
  fs.rmSync(file, { recursive: true });
  // Broken entries: named and left out, kept as they were by every write, a readable id deletable.
  const broken = { id: "0000beef", name: "bad", run: Z1, server: { type: "PAPER" }, savedAt: "2026-11-26T00:00:00.000Z", by: null };
  fs.writeFileSync(file, JSON.stringify({ version: 1, presets: [broken, "a string", { id: "../x" }] }));
  const listed = presets.list();
  assert.equal(listed.problems.length, 3);
  assert.match(listed.problems[0], /entry 1 .* \(bad\): its server's settings do not check/);
  assert.deepEqual(listed.presets.map((p) => [p.id, p.broken]), [["0000beef", true]]);
  refusal(() => presets.get("0000beef"), 409, /cannot be read as a preset/);
  presets.save({ name: "good", run: Z1 }, "browser-1");
  const kept = JSON.parse(fs.readFileSync(file, "utf8")).presets;
  assert.deepEqual(kept.slice(0, 3), [broken, "a string", { id: "../x" }], "kept as they were");
  refusal(() => presets.save({ name: "BAD", run: Z1, replace: true }, "browser-1"), 409, /cannot be read as a preset: delete it first/);
  assert.equal(presets.delete("0000beef").name, "bad");
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).presets.length, 3);
  // More entries than a file may hold: unreadable as a whole.
  fs.writeFileSync(file, JSON.stringify({ version: 1, presets: Array.from({ length: MAX_PRESETS + 1 }, () => ({})) }));
  assert.equal(readPresetsFile(file).state, "unreadable");
  assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp")).length, 0, "no temporary file left");
});

test("review 11: a rename that fails leaves no temporary file, and the file as it was", (t) => {
  const { presets, file, dir } = store();
  presets.save({ name: "kept", run: Z1 }, "browser-1");
  const before = fs.readFileSync(file, "utf8");
  t.mock.method(fs, "renameSync", () => {
    throw Object.assign(new Error("EPERM: operation not permitted, rename"), { code: "EPERM" });
  });
  assert.throws(() => presets.save({ name: "second", run: Z1 }, "browser-1"), /EPERM/);
  t.mock.restoreAll();
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp")), []);
  assert.equal(fs.readFileSync(file, "utf8"), before);
  // A replace says it replaced (the activity's line takes it).
  assert.equal(presets.save({ name: "kept", run: Z1, replace: true }, "browser-1").replaced, true);
  assert.equal(presets.save({ name: "third", run: Z1 }, "browser-1").replaced, false);
});
