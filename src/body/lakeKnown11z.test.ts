// 11z: a lava lake the eyes kept is known before the cast's buckets, and a want of lava is met by it. The owner,
// 2026-11-27, watching z11f-s5 (server 5): the bot had seen a big lava lake right beside it at the
// surface while gathering food, and later dug deep down into the rock for lava lakes; "at least the first lava lake
// he should remember". The body had kept it (lava_lake_seen at 2.1 min, 16 still lava, fit for a room); the model never
// heard of it, as the LAVA LAKE line came only with both of the cast's buckets carried (it had a water bucket and one
// iron ingot), and at 49.8 min it called mc.stripMine({ want: { lava: true } }) 37 blocks from that lake.
// Here, with a stand-in bot: the line before the buckets (with what the cast still needs, by castPortal's own
// castMissing, so it follows the cast's kit rule), lakeKnown and its words, and the two calls with the want met.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { castMemory, forgetCasts } from "./castMemory";
import { castMissing } from "./castPortal";
import { exploreCave } from "./caves";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { bucketsMissing, forgetLavaLakes, judgeLakes, lakeCastFailed, lakeKnown, lakeKnownWords, lavaLakeLine, lookForLakes, noteLavaTops } from "./lavaLakes";
import { stripMine } from "./stripMine";

const LAVA = { id: 36, minStateId: 102, maxStateId: 117 };
const AIR = 0;
const STONE = 1;

function rect(x0: number, y: number, z0: number, w: number, d: number): Array<{ x: number; y: number; z: number }> {
  const out: Array<{ x: number; y: number; z: number }> = [];
  for (let x = x0; x < x0 + w; x++) for (let z = z0; z < z0 + d; z++) out.push({ x, y, z });
  return out;
}

/** A lake w by d of still lava at y, two deep. */
function lakeWorld(x0: number, y: number, z0: number, w: number, d: number): Map<string, number> {
  const cells = new Map<string, number>();
  for (const t of rect(x0, y, z0, w, d)) {
    cells.set(`${t.x},${t.y},${t.z}`, LAVA.minStateId);
    cells.set(`${t.x},${t.y - 1},${t.z}`, LAVA.minStateId);
  }
  return cells;
}

/** A stand-in bot (lavaLakes.test.ts's, with health, yaw and the inventory's items()). */
function standIn(cells: Map<string, number>, items: Array<[string, number]> = [], at = new Vec3(0, 64, 0)): Bot {
  const slots: Array<{ name: string; count: number } | null> = Array.from({ length: 46 }, () => null);
  items.forEach(([name, count], i) => (slots[9 + i] = { name, count }));
  const k = (p: Vec3): string => `${p.x},${p.y},${p.z}`;
  return {
    entity: { position: at, height: 1.8, yaw: 0 },
    health: 20,
    food: 20,
    game: { dimension: "overworld" },
    registry: {
      blocksByName: { lava: LAVA },
      blocksByStateId: Object.fromEntries([[AIR, { boundingBox: "empty" }], [STONE, { boundingBox: "block" }], ...Array.from({ length: 16 }, (_, i) => [LAVA.minStateId + i, { boundingBox: "empty" }])])
    },
    inventory: { slots, items: () => slots.filter((s): s is { name: string; count: number } => s !== null) },
    world: { getBlockStateId: (p: Vec3) => cells.get(k(p)) ?? AIR },
    blockAt: () => null,
    findBlocks: ({ maxDistance }: { maxDistance: number }) =>
      [...cells.entries()]
        .filter(([, id]) => id >= LAVA.minStateId && id <= LAVA.maxStateId)
        .map(([key]) => new Vec3(...(key.split(",").map(Number) as [number, number, number])))
        .filter((p) => p.distanceTo(at) <= maxDistance),
    on: () => undefined,
    once: () => undefined,
    removeListener: () => undefined,
    emit: () => true
  } as unknown as Bot;
}

/** z11f-s5's case: a lake of 16 at the surface level, 37 east; the bot as it was (a water bucket, 1 iron ingot). */
async function surfaceLake(items: Array<[string, number]>): Promise<Bot> {
  const bot = standIn(lakeWorld(37, 63, 0, 4, 4), items);
  forgetCasts(bot);
  forgetLavaLakes(bot);
  lookForLakes(bot, { mode: "open" });
  await judgeLakes(bot, 4);
  return bot;
}

const ctxOf = (bot: Bot): ActionContext => ({ bot, signal: new AbortController().signal, hand: undefined as never, activity: { fighting: false } });

/** The bucket part of castPortal's own castMissing, as the line words it (whatever the cast's kit rule is then). */
const bucketPart = (bot: Bot): string => castMissing(bot).filter((m) => /bucket/.test(m)).join(" and ");

test("11z: the LAVA LAKE line before the buckets: a kept lake fit for the cast is named with no bucket carried, with what the cast still needs (castMissing's bucket part, the iron for a bucket)", async () => {
  const bot = await surfaceLake([["iron_ingot", 1], ["raw_iron", 2]]);
  const need = bucketPart(bot);
  assert.notEqual(need, "", "no bucket at all: the cast needs one, by any kit rule");
  const line = lavaLakeLine(bot);
  assert.ok(line.startsWith("LAVA LAKE seen: (37, 63, 0), 16 still lava seen, fit for the cast (a room beside it), 37 blocks east of here; mc.castPortal() goes there itself when no lake fit for it is in sight; "), line);
  assert.ok(line.includes(`; the cast still needs ${need}; a bucket is 3 iron_ingot at a crafting table: 1 carried, 2 raw_iron to smelt.`), line);
  assert.equal(bucketsMissing(bot), `${need}; a bucket is 3 iron_ingot at a crafting table: 1 carried, 2 raw_iron to smelt`);
});

test("11z: the line with one bucket (z11f-s5's water bucket): the lake named; what the cast still needs said exactly when castMissing names a bucket", async () => {
  const bot = await surfaceLake([["water_bucket", 1], ["iron_ingot", 1]]);
  const need = bucketPart(bot);
  const line = lavaLakeLine(bot);
  assert.match(line, /^LAVA LAKE seen: \(37, 63, 0\), 16 still lava seen, fit for the cast \(a room beside it\), 37 blocks east of here; mc\.castPortal\(\) goes there itself when no lake fit for it is in sight/);
  assert.equal(line.includes("; the cast still needs "), need !== "", line);
  if (need) assert.ok(line.endsWith(`; the cast still needs ${need}; a bucket is 3 iron_ingot at a crafting table: 1 carried.`), line);
  // Both buckets (the kit of 9c): the line as before, nothing more.
  const kit = await surfaceLake([["water_bucket", 1], ["bucket", 1]]);
  assert.equal(lavaLakeLine(kit), "LAVA LAKE seen: (37, 63, 0), 16 still lava seen, fit for the cast (a room beside it), 37 blocks east of here; mc.castPortal() goes there itself when no lake fit for it is in sight.");
});

test("11z: before the buckets only a lake fit for the cast: lava of unknown size (not judged, partly) is named with the buckets carried, as before, not without", () => {
  const bare = standIn(lakeWorld(37, 63, 0, 4, 4), [["iron_ingot", 1]]);
  forgetLavaLakes(bare);
  lookForLakes(bare, { mode: "open" });
  assert.equal(lavaLakeLine(bare), "", "not judged yet, no bucket: no LAVA line");
  const kit = standIn(lakeWorld(37, 63, 0, 4, 4), [["water_bucket", 1], ["bucket", 1]]);
  forgetLavaLakes(kit);
  lookForLakes(kit, { mode: "open" });
  assert.match(lavaLakeLine(kit), /^LAVA seen: \(37, 63, 0\), 16 still lava seen \(more of the lake may lie under the rock\), 37 blocks east of here; mc\.castPortal\(\) goes there and digs it free when no lava is in sight\.$/);
});

test("11z: the line before the buckets keeps 9c's conditions: not for a lake a cast failed at, the far lake's words past the trip, none in the Nether", async () => {
  const bot = await surfaceLake([]);
  lakeCastFailed(bot, [new Vec3(38, 63, 1)], "step 10");
  assert.equal(lavaLakeLine(bot), "", "a cast failed at it");
  const far = standIn(lakeWorld(300, 63, 0, 5, 5), []);
  forgetLavaLakes(far);
  noteLavaTops(far, rect(300, 63, 0, 5, 5));
  await judgeLakes(far, 4);
  assert.match(lavaLakeLine(far), /, 300 blocks east of here; mc\.goTo there first, then mc\.castPortal\(\); the cast still needs /);
  const nether = await surfaceLake([]);
  (nether.game as { dimension: string }).dimension = "the_nether";
  assert.equal(lavaLakeLine(nether), "");
});

test("11z: lakeKnown: a kept lake fit for the cast within the cast's trip, not left; none for lava not judged fit, past the trip, a lake the search passed by or a cast failed at, outside the overworld", async () => {
  const bot = await surfaceLake([]);
  const offer = lakeKnown(bot);
  assert.ok(offer, "the lake 37 off");
  assert.equal(offer!.lake.fit, "room");
  assert.equal(Math.round(offer!.distance), 37);
  const unjudged = standIn(lakeWorld(37, 63, 0, 4, 4), []);
  forgetLavaLakes(unjudged);
  lookForLakes(unjudged, { mode: "open" });
  assert.equal(lakeKnown(unjudged), null, "not judged fit (yet): no want met");
  const far = standIn(lakeWorld(200, 63, 0, 5, 5), []);
  forgetLavaLakes(far);
  noteLavaTops(far, rect(200, 63, 0, 5, 5));
  await judgeLakes(far, 4);
  assert.equal(lakeKnown(far), null, "200 off: past the cast's trip (160)");
  castMemory(bot).passed.push({ at: new Vec3(37, 63, 0), why: "no site", cells: new Set(["37,63,0"]) });
  assert.equal(lakeKnown(bot), null, "passed by the cast's search");
  castMemory(bot).passed.length = 0;
  assert.ok(lakeKnown(bot));
  lakeCastFailed(bot, [new Vec3(37, 63, 0)], "step 9");
  assert.equal(lakeKnown(bot), null, "a cast failed at it");
  const nether = await surfaceLake([]);
  (nether.game as { dimension: string }).dimension = "the_nether";
  assert.equal(lakeKnown(nether), null);
});

test("11z: lakeKnownWords: where, its size and fit, how far; mc.castPortal() goes there; first what the cast still needs (castMissing), nothing first with the kit", async () => {
  const bot = await surfaceLake([["water_bucket", 1], ["iron_ingot", 1]]);
  const w = lakeKnownWords(bot, lakeKnown(bot)!.lake);
  assert.equal(w.lake, "a lava lake seen before, (37, 63, 0), 16 still lava seen, fit for the cast (a room beside it), 37 blocks east of here");
  assert.equal(w.found, `found: ${w.lake}: no digging for another`);
  const missing = castMissing(bot);
  assert.ok(w.next.startsWith(`first get what the cast still needs: ${missing.join(", ")}`), w.next);
  assert.ok(w.next.endsWith("; then mc.castPortal() goes to that lake itself and casts there, timeout_seconds 600"), w.next);
  assert.deepEqual(w.known, { at: { x: 37, y: 63, z: 0 }, still: 16, fit: "room", distance: 37 });
  const kit = await surfaceLake([["water_bucket", 1], ["bucket", 1], ["flint_and_steel", 1], ["cobblestone", 64]]);
  assert.deepEqual(castMissing(kit), []);
  assert.equal(lakeKnownWords(kit, lakeKnown(kit)!.lake).next, "mc.castPortal() goes to that lake itself and casts there, timeout_seconds 600");
});

test("11z: mc.stripMine({ want: { lava: true } }) with a lake kept: back at once with the lake, nothing dug, no pickaxe needed; with no lake known it goes on (here to its pickaxe check)", async () => {
  const bot = await surfaceLake([["water_bucket", 1], ["iron_ingot", 1]]);
  const r = await stripMine(ctxOf(bot), { want: { lava: true } });
  assert.match(r.stoppedBecause, /^found: a lava lake seen before, \(37, 63, 0\), 16 still lava seen, fit for the cast \(a room beside it\), 37 blocks east of here: no digging for another$/);
  assert.match(r.next, /mc\.castPortal\(\) goes to that lake itself and casts there, timeout_seconds 600$/);
  assert.deepEqual(r.short, []);
  assert.deepEqual(r.lakeKnown, { at: { x: 37, y: 63, z: 0 }, still: 16, fit: "room", distance: 37 });
  assert.equal(r.dug, 0);
  assert.equal(r.tunnel.length, 0);
  assert.equal(r.lava, undefined, "no lava found by digging");
  // No lake known: the call goes on as on the line (no pickaxe and nothing to make one of: refused there).
  const none = standIn(new Map(), [["water_bucket", 1]]);
  forgetLavaLakes(none);
  await assert.rejects(stripMine(ctxOf(none), { want: { lava: true } }), (e: unknown) => e instanceof ActionError && e.code === "missing_item" && /no pickaxe carried/.test(e.message));
});

test("11z: mc.stripMine with lava and iron wanted and a lake kept: lava counts as got, the call goes on for the iron (here to its pickaxe check)", async () => {
  const bot = await surfaceLake([["water_bucket", 1]]);
  await assert.rejects(stripMine(ctxOf(bot), { want: { iron: 16, lava: true } }), (e: unknown) => e instanceof ActionError && e.code === "missing_item" && /no pickaxe carried/.test(e.message));
});

test("11z: mc.exploreCave({ want: { lava: true } }) with a lake kept: back at once with the lake (a want met, before the gear's gate); lava and iron: on for the iron (the gate refuses out of gear); no lake known: refused out of gear as on the line", async () => {
  const bot = await surfaceLake([["water_bucket", 1], ["iron_ingot", 1]]);
  const r = await exploreCave(ctxOf(bot), { want: { lava: true } });
  assert.match(r.stoppedBecause, /^found: a lava lake seen before, \(37, 63, 0\), 16 still lava seen, fit for the cast \(a room beside it\), 37 blocks east of here: no digging for another$/);
  assert.match(r.next, /mc\.castPortal\(\) goes to that lake itself and casts there, timeout_seconds 600$/);
  assert.deepEqual(r.short, []);
  assert.deepEqual(r.lakeKnown, { at: { x: 37, y: 63, z: 0 }, still: 16, fit: "room", distance: 37 });
  assert.equal(r.walked, 0);
  await assert.rejects(exploreCave(ctxOf(bot), { want: { iron: 16, lava: true } }), (e: unknown) => e instanceof ActionError && e.code === "missing_kit");
  const none = standIn(new Map(), [["water_bucket", 1]]);
  forgetLavaLakes(none);
  await assert.rejects(exploreCave(ctxOf(none), { want: { lava: true } }), (e: unknown) => e instanceof ActionError && e.code === "missing_kit");
});
