// 25e (docs/phases/25e.md): the Nether's known ways on disk beside the world's places.json. Written and read back exactly (the
// points, a fall's cell, the times), two agents of one world merged into one file (each its own pieces, a piece of the same id
// the writer's), the newest kept, a damaged file kept aside, no store for a task store in memory.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { EventEmitter } from "node:events";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { TrailPiece } from "../../body/trail";
import { endTrailPiece, forgetTrails, keepTrailStore, noteTrailTick, trailPieces } from "../../body/trailWalk";
import { TRAILS_FILE, mergeTrails, readTrails, trailStoreAt, trailStoreOf } from "./trails";

const dir = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "trails25e-"));

const piece = (id: string, by: string, xs: number[], began: number, extra: Partial<TrailPiece> = {}): TrailPiece => ({
  id,
  by,
  began,
  ended: began + 60_000,
  from: "start",
  to: "split",
  points: xs.map((x, i) => ({ x, y: 64 + (i % 3), z: -x })),
  ...extra
});

test("25e: the store writes the pieces and reads them back exactly", () => {
  const file = path.join(dir(), TRAILS_FILE);
  const store = trailStoreAt(file);
  assert.deepEqual(store.load(), []);
  const a = piece("a", "Dieter", [1, 5, 9], Date.parse("2026-12-10T05:00:00.000Z"));
  const b = piece("b", "Dieter", [20, 21, 30, 44], Date.parse("2026-12-10T05:10:00.000Z"), { from: "fall", fellFrom: { x: 9, y: 70, z: -9 }, to: null, ended: null });
  const saved = store.save([a, b]);
  assert.ok(saved);
  assert.deepEqual(store.load(), [a, b]);
  const text = fs.readFileSync(file, "utf8");
  assert.match(text, /"points":"1,64,-1 5,65,-5 9,66,-9"/);
  assert.match(text, /"fellFrom":"9,70,-9"/);
  assert.match(text, /round 25e/);
});

test("25e: two agents of one world share the file; a piece of the same id is the writer's", () => {
  const file = path.join(dir(), TRAILS_FILE);
  const one = trailStoreAt(file);
  const two = trailStoreAt(file);
  one.save([piece("a", "Alex", [1, 2], 1000)]);
  const both = two.save([piece("s", "Sam", [3, 4], 2000)]);
  assert.deepEqual(both?.map((p) => p.id).sort(), ["a", "s"]);
  // Alex's piece grows (being walked): the newer replaces it.
  one.save([piece("a", "Alex", [1, 2, 7], 1000)]);
  const all = readTrails(file);
  assert.equal(all.find((p) => p.id === "a")?.points.length, 3);
  assert.equal(all.length, 2);
  assert.equal(one.id, two.id);
});

test("25e: the newest points are kept; a damaged file is put aside, not read; a store in memory has none", () => {
  const old = piece("old", "A", [1, 2, 3], 1);
  const mid = piece("mid", "A", [4, 5, 6], 2);
  const kept = mergeTrails([old], [mid, piece("new", "A", [7, 8, 9], 3)]);
  assert.ok(kept.some((p) => p.id === "new"));
  const d = dir();
  const file = path.join(d, TRAILS_FILE);
  fs.writeFileSync(file, "{ not json");
  assert.deepEqual(readTrails(file), []);
  assert.ok(fs.readdirSync(d).some((f) => f.startsWith(`${TRAILS_FILE}.damaged-`)));
  // A piece that does not read is left out, the rest kept.
  fs.writeFileSync(file, JSON.stringify({ version: 1, note: "", pieces: [{ id: "x", by: "A", began: "nonsense", ended: null, from: "start", to: null, points: "1,2,3 4,5,6" }, { id: "y", by: "A", began: "2026-12-10T05:00:00.000Z", ended: null, from: "weird", to: null, points: "1,2,3 4,5,6" }] }));
  const read = readTrails(file);
  assert.deepEqual(read.map((p) => [p.id, p.from]), [["y", "start"]]);
  assert.equal(trailStoreOf({ dir: null }), null);
  assert.ok(trailStoreOf({ dir: d }));
});

test("25e: a bot's recording reaches the world's file; a second bot of the world reads it back", async () => {
  const fake = (name: string): Bot => {
    const bot = new EventEmitter() as unknown as Bot & { entity: { position: Vec3; onGround: boolean } };
    Object.assign(bot, { username: name, game: { dimension: "the_nether" }, entity: { position: new Vec3(0.5, 64, 0.5), onGround: true, velocity: new Vec3(0, 0, 0) } });
    (bot as unknown as { blockAt: (p: Vec3) => unknown }).blockAt = (p: Vec3) => ({ name: Math.floor(p.y) === 63 ? "netherrack" : "air", boundingBox: Math.floor(p.y) === 63 ? "block" : "empty", position: p.floored() });
    return bot;
  };
  const d = dir();
  const one = fake("Alex");
  forgetTrails(one);
  keepTrailStore(one, trailStoreOf({ dir: d }));
  for (let x = 0; x <= 30; x++) {
    (one.entity as { position: Vec3 }).position = new Vec3(x + 0.5, 64, 0.5);
    noteTrailTick(one);
  }
  endTrailPiece(one);
  await new Promise((r) => setTimeout(r, 900));
  const file = readTrails(path.join(d, TRAILS_FILE));
  assert.equal(file.length, 1);
  assert.equal(file[0].by, "Alex");
  assert.deepEqual(file[0].points.map((c) => c.x), [0, 12, 24, 30]);
  const two = fake("Sam");
  forgetTrails(two);
  keepTrailStore(two, trailStoreOf({ dir: d }));
  assert.deepEqual(trailPieces(two).map((p) => p.by), ["Alex"]);
  keepTrailStore(one, null);
  keepTrailStore(two, null);
});
