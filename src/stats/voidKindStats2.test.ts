// Round stats2 (docs/phases/stats2.md), the owner's word of 2026-12-05 (his 139): the statistics read "fell out of the
// world" as a fall (record.ts kindOfCause tested "fell" first), so the Runs tab grouped a void death under "fall". The
// game's void messages now read as the void, every fall message still as a fall; EXTRACTOR_VERSION 2 re-extracts the
// runs whose traces a backfill reads, and the backfill reads the stored messages of the others again.
// The messages are the game's own (1.21.11, minecraft-data's language.json: death.attack.outOfWorld[.player], the
// fall variants death.fell.*, death.attack.fall[.player], death.attack.flyIntoWall[.player]).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { countBy, deathRows } from "./aggregate";
import { RunCollector, addLine, readDeathMessage, rereadDeaths } from "./record";
import { readStore } from "./store";
import { EXTRACTOR_VERSION, type DeathRecord, type RunRecord } from "./types";

const NOW = Date.parse("2026-12-05T12:00:00Z");
const T0 = 1_796_000_000_000;
const START = { t: 1000, type: "run_start", scenario: "z1-dragon-from-nothing", agent: "brain", run: 1, clock: { t0EpochMs: T0 }, budget: { maxSeconds: 36000 }, perception: { profile: "vanilla" }, success: { type: "advancement", id: "minecraft:end/kill_dragon" } };
const minute = (m: number): number => 1000 + m * 60_000;
const IN_THE_END = { type: "state", x: 0, y: 60, z: 0, dimension: "the_end", health: 20, food: 18, inventory: { arrow: 18 } };

function collect(lines: Array<Record<string, unknown>>): RunRecord {
  const c = new RunCollector();
  for (const line of lines) addLine(c, JSON.stringify(line));
  const record = c.finish({ tracePath: "runs/z21a-s5/2026-12-05_10-00-00_z1-dragon-from-nothing_brain/run-01.jsonl", bytes: 1, mtimeMs: NOW - 3_600_000, version: { commit: null, source: null }, now: NOW });
  assert.ok(record);
  return record;
}

test("stats2: the game's void messages read as the void, the one after a mob's hit with its mob", () => {
  const cases: Array<[string, string | null]> = [
    ["EvalBot fell out of the world", null],
    ["EvalBot didn't want to live in the same world as Ender Dragon", "Ender Dragon"],
    ["EvalBot didn't want to live in the same world as Enderman", "Enderman"]
  ];
  for (const [message, killer] of cases) {
    const read = readDeathMessage(message);
    assert.equal(read.kind, "void", message);
    assert.equal(read.killer, killer, message);
    assert.equal(read.cause, message.replace(/^EvalBot /, ""), message);
  }
});

test("stats2: every fall message of the game still reads as a fall, with the mob it names", () => {
  const cases: Array<[string, string | null]> = [
    ["EvalBot hit the ground too hard", null],
    ["EvalBot hit the ground too hard while trying to escape Zombie", "Zombie"],
    ["EvalBot experienced kinetic energy", null],
    ["EvalBot experienced kinetic energy while trying to escape Phantom", "Phantom"],
    ["EvalBot fell from a high place", null],
    ["EvalBot fell off a ladder", null],
    ["EvalBot fell while climbing", null],
    ["EvalBot fell off scaffolding", null],
    ["EvalBot fell off some twisting vines", null],
    ["EvalBot fell off some vines", null],
    ["EvalBot fell off some weeping vines", null],
    ["EvalBot was doomed to fall", null],
    ["EvalBot was doomed to fall by Ender Dragon", "Ender Dragon"],
    ["EvalBot was doomed to fall by Skeleton using [Longbow]", "Skeleton"],
    ["EvalBot fell too far and was finished by Zombie", "Zombie"],
    ["EvalBot fell too far and was finished by Zombie using [Cleaver]", "Zombie"]
  ];
  for (const [message, killer] of cases) {
    const read = readDeathMessage(message);
    assert.equal(read.kind, "fall", message);
    assert.equal(read.killer, killer, message);
  }
});

test("stats2: the world border's message is not the void (nor a fall): it stays other", () => {
  assert.deepEqual(readDeathMessage("EvalBot left the confines of this world"), { cause: "left the confines of this world", killer: null, kind: "other" });
  assert.equal(readDeathMessage("EvalBot left the confines of this world while fighting Zombie").kind, "other");
});

test("stats2: a run's void deaths are grouped under void, a fall's under fall; with no message, the hurt out_of_world is the void", () => {
  const r = collect([
    START,
    { t: minute(300), ...IN_THE_END },
    { t: minute(301) - 300, type: "chat", position: "system", message: "EvalBot fell out of the world" },
    { t: minute(301), type: "death", x: 9, y: -64, z: 0 },
    { t: minute(310), ...IN_THE_END },
    { t: minute(311) - 300, type: "chat", position: "system", message: "EvalBot didn't want to live in the same world as Enderman" },
    { t: minute(311), type: "death", x: 9, y: -64, z: 0 },
    { t: minute(320), ...IN_THE_END },
    { t: minute(321) - 2000, type: "hurt", damage: "out_of_world", cause: null },
    { t: minute(321), type: "death", x: 9, y: -64, z: 0 },
    { t: minute(330), ...IN_THE_END },
    { t: minute(331) - 300, type: "chat", position: "system", message: "EvalBot fell from a high place" },
    { t: minute(331), type: "death", x: 9, y: 50, z: 0 }
  ]);
  assert.equal(r.extractor, EXTRACTOR_VERSION);
  assert.equal(EXTRACTOR_VERSION, 2, "the bump re-extracts the runs a backfill reads");
  assert.deepEqual(
    r.deaths.map((d) => [d.minute, d.kind, d.label, d.killer, d.dimension]),
    [
      [301, "void", "void", null, "the_end"],
      [311, "void", "void", "Enderman", "the_end"],
      [321, "void", "void", null, "the_end"],
      [331, "fall", "fall", null, "the_end"]
    ]
  );
  assert.deepEqual(countBy(deathRows([r]), (d) => d.label), [
    { key: "void", count: 3 },
    { key: "fall", count: 1 }
  ]);
});

const stored = (cause: string | null, kind: DeathRecord["kind"], label: string, killer: string | null = null): DeathRecord => ({
  minute: 69.4,
  cause,
  killer,
  kind,
  label,
  dimension: "the_end",
  at: null,
  phase: "dragon",
  health: 20,
  food: 18,
  gear: null
});

/** A record without its allowed deaths, as the store keeps one that had none (no key). */
function withoutAllowed(r: RunRecord): RunRecord {
  const { allowedDeaths: _none, ...rest } = r;
  return rest;
}

/** A record of extractor 1 as the store keeps z11f-s5r2's (its trace gone): the void read as a fall. */
function storedRun(): RunRecord {
  const r = collect([START, { t: minute(1), ...IN_THE_END }]);
  return {
    ...r,
    extractor: 1,
    trace: { path: "/app/runs/z11f-s5r2/2026-11-27_16-17-33_z1-dragon-from-nothing_brain/run-01.jsonl", bytes: 1, records: 1 },
    deaths: [stored("fell out of the world", "fall", "fall"), stored("was slain by Zombie", "melee", "zombie", "Zombie"), stored(null, "melee", "zombie", "zombie")],
    allowedDeaths: [{ ...stored("didn't want to live in the same world as Ender Dragon", "other", "other"), allowed: { why: "none of the means" } }]
  };
}

test("stats2: a stored record's deaths read again from their messages; a death with no message and one that reads the same untouched", () => {
  const before = storedRun();
  const after = rereadDeaths(before);
  assert.ok(after);
  assert.deepEqual(
    after.deaths.map((d) => [d.kind, d.label, d.killer]),
    [
      ["void", "void", null],
      ["melee", "zombie", "Zombie"],
      ["melee", "zombie", "zombie"]
    ]
  );
  assert.equal(after.deaths[1], before.deaths[1], "a death that reads the same is the same");
  assert.equal(after.deaths[2], before.deaths[2], "a death with no message is left");
  assert.deepEqual(after.allowedDeaths?.map((d) => [d.kind, d.label, d.killer, d.allowed?.why]), [["void", "void", "Ender Dragon", "none of the means"]]);
  assert.equal(after.extractor, 1, "the record still says which extractor read its trace");
  assert.equal(rereadDeaths(after), null, "read again: nothing to change");
  assert.equal(rereadDeaths(withoutAllowed({ ...before, deaths: [before.deaths[1]] })), null);
  assert.equal("allowedDeaths" in rereadDeaths(withoutAllowed(before))!, false, "no allowedDeaths added");
});

test("stats2: the backfill re-extracts a run whose trace it reads and reads the stored messages of a run whose trace is gone, once", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-stats2-"));
  try {
    const file = path.join(dir, "run-stats.jsonl");
    // Run A: its trace under the folder, stored by extractor 1 with the void read as a fall.
    const traceDir = path.join(dir, "runs", "z21a-s5", "2026-12-05_10-00-00_z1-dragon-from-nothing_brain");
    fs.mkdirSync(traceDir, { recursive: true });
    const lines = [
      START,
      { t: minute(300), ...IN_THE_END },
      { t: minute(301) - 300, type: "chat", position: "system", message: "EvalBot fell out of the world" },
      { t: minute(301), type: "death", x: 9, y: -64, z: 0 },
      { t: minute(301) + 50, type: "run_end", outcome: "died", seconds: 301 * 60 }
    ];
    fs.writeFileSync(path.join(traceDir, "run-01.jsonl"), lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
    const a = collect(lines);
    const storedA: RunRecord = { ...a, extractor: 1, deaths: a.deaths.map((d) => ({ ...d, kind: "fall", label: "fall" })) };
    // Run B: its trace gone.
    const storedB: RunRecord = { ...storedRun(), id: `${T0 + 1}-1` };
    const untouched: RunRecord = withoutAllowed({ ...storedRun(), id: `${T0 + 2}-1`, deaths: [stored("was slain by Zombie", "melee", "zombie", "Zombie")] });
    fs.writeFileSync(file, [storedA, storedB, untouched].map((r) => JSON.stringify(r)).join("\n") + "\n");
    const backfill = (): string => {
      const out = spawnSync(process.execPath, ["--import", "tsx", path.join(__dirname, "cli.ts"), "backfill", path.join(dir, "runs")], {
        cwd: path.resolve(__dirname, "..", ".."),
        env: { ...process.env, RUN_STATS_FILE: file, NODE_NO_WARNINGS: "1" },
        encoding: "utf8"
      });
      assert.equal(out.status, 0, out.stderr);
      return out.stdout;
    };
    const first = backfill();
    assert.match(first, /updated 1, unchanged 0, .*deaths read anew 1/);
    assert.match(first, /reread .*"fell out of the world" fall -> void; "didn't want to live in the same world as Ender Dragon" other -> void/);
    const byId = new Map(readStore(file).records.map((r) => [r.id, r]));
    assert.equal(byId.get(a.id)?.extractor, EXTRACTOR_VERSION);
    assert.deepEqual(byId.get(a.id)?.deaths.map((d) => d.label), ["void"]);
    assert.equal(byId.get(storedB.id)?.extractor, 1);
    assert.deepEqual(byId.get(storedB.id)?.deaths.map((d) => d.label), ["void", "zombie", "zombie"]);
    assert.deepEqual(byId.get(untouched.id), untouched);
    assert.equal(fs.readFileSync(file, "utf8").trim().split("\n").length, 5, "one line each for the two runs that changed");
    const second = backfill();
    assert.match(second, /updated 0, unchanged 1, .*deaths read anew 0/);
    assert.equal(fs.readFileSync(file, "utf8").trim().split("\n").length, 5, "a second backfill writes nothing");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
