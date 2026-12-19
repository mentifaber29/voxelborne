// The block search's hold of the event loop (7g). In z1n-s8 (line bad372a) 18 of the 19 holds came from a plan
// step's blockNear end_portal_frame (range 16), every half second: mc.findBlocks took 91 to 266 ms, the holds ran up to
// 358 ms, the bot in the sea under ice. The search itself took 0.01 ms; the rest was the vanilla profile's far look
// (sight.ts visibleSurface), 20,000 rays through every water cell round, made anew at each eye cell, for a kind no
// section near holds. In memory, at the place (fixture 7e-z1n-ice), the old code took 80 to 200 ms; now well under 1.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { evaluate } from "../core/conditions";
import { sectionsThatMayHold, useFastBlockSearch } from "./findBlocks";
import { requireBlockIds } from "./knowledge";
import { VANILLA, perceivedFindBlocks, perceivedSnapshot, setPerception } from "./perception";
import { visibleSurface, visibleSurfaceOf, type SurfaceFilter } from "./sight";
import { readSite } from "./testing/siteFixture";
import { siteBot, siteRegistry, siteWorld, type SiteWorld } from "./testing/siteWorld";

// The fixture's box (x 12298-12334, y 42-70, z 1542-1574); round it stone below 42, the sea up to 62, air above.
const outside = (_x: number, y: number): string => (y < 42 ? "minecraft:stone" : y <= 62 ? "minecraft:water[level=0]" : "minecraft:air");
let shared: SiteWorld | null = null;
const world = (): SiteWorld => (shared ??= siteWorld(readSite("7e-z1n-ice"), outside));

/** A new bot each time: no look round kept from an earlier one. */
function vanillaBot(at: Vec3, w: SiteWorld = world()): Bot {
  const bot = siteBot(w, at);
  useFastBlockSearch(bot);
  setPerception(bot, VANILLA);
  return bot;
}

const ms = (fn: () => unknown): number => {
  const t = process.hrtime.bigint();
  fn();
  return Number(process.hrtime.bigint() - t) / 1e6;
};

/** The kind's states, as perception tells them. */
function kindFilter(bot: Bot, pattern: string, key: string): SurfaceFilter {
  const ids = new Set(requireBlockIds(siteRegistry, pattern));
  const wanted = (s: number): boolean => !!siteRegistry.blocksByStateId[s] && ids.has(siteRegistry.blocksByStateId[s].id);
  return { key, wanted, sections: (eye, radius) => sectionsThatMayHold(bot, wanted, eye, radius) };
}

test("7g: the plan poll's blockNear end_portal_frame in the sea under z1n-s8's ice finds nothing, in under 10 ms (80 to 200 ms before)", () => {
  for (const y of [50, 53, 56, 59]) {
    const at = new Vec3(12314.5, y, 1558.5);
    const times: number[] = [];
    for (let i = 0; i < 3; i++) {
      const bot = vanillaBot(at);
      let found: unknown;
      times.push(ms(() => (found = perceivedFindBlocks(bot, "end_portal_frame", { maxDistance: 16, count: 1 }))));
      assert.deepEqual(found, [], `y ${y}`);
    }
    assert.ok(Math.min(...times) < 10, `y ${y}: ${times.map((t) => t.toFixed(2)).join(", ")} ms`);
    const bot = vanillaBot(at);
    let result: unknown;
    const t = ms(() => (result = evaluate({ type: "blockNear", block: "end_portal_frame", range: 16 }, perceivedSnapshot(bot))));
    assert.deepEqual(result, { ok: false, detail: "no end_portal_frame within 16" });
    assert.ok(t < 50, `the poll's check at y ${y}: ${t.toFixed(2)} ms`);
  }
});

// What 3d4a77a's code (before 7g: the whole look round) found in this world, each with a new bot: the count, the first
// three and the last, and a hash of all ("name x,y,z distance" joined by ";", sha1, 16 hex). Most of the stone at 32
// with a large count and one cell of the sand are the far look's (not among the candidates in sight).
const PINS: Array<[[number, number, number], string, number, number, number, string[], string | null, string]> = [
  [[12314.5, 50, 1558.5], "end_portal_frame", 16, 1, 0, [], null, "da39a3ee5e6b4b0d"],
  [[12314.5, 53, 1558.5], "end_portal_frame", 16, 1, 0, [], null, "da39a3ee5e6b4b0d"],
  [[12314.5, 56, 1558.5], "end_portal_frame", 16, 1, 0, [], null, "da39a3ee5e6b4b0d"],
  [[12314.5, 59, 1558.5], "end_portal_frame", 16, 1, 0, [], null, "da39a3ee5e6b4b0d"],
  [[12314.5, 56, 1558.5], "stone", 16, 10, 0, [], null, "da39a3ee5e6b4b0d"],
  [[12314.5, 56, 1558.5], "*ice", 32, 8, 8, ["ice 12314,62,1558 6.5", "ice 12314,62,1559 6.6", "ice 12315,62,1558 6.6"], "ice 12315,62,1557 6.7", "65b73adb80ae173b"],
  [[12314.5, 50, 1558.5], "gravel", 32, 6, 6, ["gravel 12314,47,1558 2.5", "gravel 12314,47,1559 2.7", "gravel 12315,47,1558 2.7"], "gravel 12315,47,1559 2.9", "559bd363b3cda2a0"],
  [[12314.5, 61, 1558.5], "snow", 32, 4, 4, ["snow 12331,63,1572 22.2", "snow 12332,64,1571 22.5", "snow 12333,63,1570 22.6"], "snow 12330,63,1574 22.8", "0a3534c1ebba6ab6"],
  [[12314.5, 56, 1558.5], "stone", 32, 200, 98, ["stone 12304,45,1564 15.7", "stone 12302,46,1562 15.8", "stone 12303,45,1563 16"], "stone 12301,41,1583 31.7", "6d2be7c4f9912cbe"],
  [[12308.5, 56, 1562.5], "stone", 32, 30, 30, ["stone 12302,46,1562 11.2", "stone 12304,45,1564 11.4", "stone 12305,45,1558 11.6"], "stone 12300,41,1559 16.8", "28387c7a705d591e"],
  [[12319.5, 53, 1551.5], "stone", 32, 20, 20, ["stone 12333,47,1558 16.6", "stone 12333,47,1559 17", "stone 12333,47,1560 17.5"], "stone 12302,46,1562 21.3", "4c7ace5eac24eafd"],
  [[12322.5, 56, 1566.5], "sand", 32, 200, 150, ["sand 12327,52,1571 7.9", "sand 12326,52,1572 8", "sand 12328,52,1570 8"], "sand 12334,66,1572 17", "67ba735996deceee"],
  [[12314.5, 65, 1558.5], "stone", 32, 200, 55, ["stone 12302,46,1562 22.4", "stone 12303,45,1556 22.5", "stone 12304,45,1564 22.7"], "stone 12298,41,1560 28.5", "d73a47b08cc16a02"]
];

test("7g: the vanilla findBlocks finds what it found before 7g (pins from 3d4a77a's code, the far look's cells among them)", () => {
  for (const [[x, y, z], pattern, maxDistance, count, n, first, last, sha] of PINS) {
    const found = perceivedFindBlocks(vanillaBot(new Vec3(x, y, z)), pattern, { maxDistance, count });
    const lines = found.map((b) => `${b.name} ${b.position.x},${b.position.y},${b.position.z} ${b.distance}`);
    const what = `${pattern} ${maxDistance}/${count} at ${x},${y},${z}`;
    assert.equal(lines.length, n, what);
    assert.deepEqual(lines.slice(0, 3), first, what);
    assert.equal(lines[lines.length - 1] ?? null, last, what);
    assert.equal(crypto.createHash("sha1").update(lines.join(";")).digest("hex").slice(0, 16), sha, what);
  }
});

test("7g: the far look of a kind is the whole look round's cells of that kind, in its order", () => {
  let seed = 11;
  const rnd = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const kinds = ["stone", "sand", "*ice", "gravel", "water", "*_ore", "snow", "end_portal_frame"];
  let cells = 0;
  for (let n = 0; n < 6; n++) {
    const at = new Vec3(12314.5 + (rnd() - 0.5) * 24, 46 + rnd() * 22, 1558.5 + (rnd() - 0.5) * 24);
    for (const reach of [16, 32]) {
      const whole = visibleSurface(siteBot(world(), at), reach);
      for (const kind of kinds) {
        const bot = siteBot(world(), at);
        const filter = kindFilter(bot, kind, kind);
        const expected = [...whole.entries()].filter(([, c]) => filter.wanted(c.stateId));
        const got = [...visibleSurfaceOf(bot, reach, filter).entries()];
        assert.deepEqual(got, expected, `${kind} at ${at}, reach ${reach}`);
        cells += expected.length;
      }
    }
  }
  assert.ok(cells > 1000, `cells compared: ${cells}`);
});

/** The world behind a plain object: no WorldSync, so the look round asks it cell by cell (and it counts the asks). */
function countingWorld(w: SiteWorld): { world: SiteWorld; reads: () => number } {
  let reads = 0;
  const plain = {
    getBlockStateId: (p: Vec3) => {
      reads++;
      return w.getBlockStateId(p);
    },
    getColumn: (x: number, z: number) => w.getColumn(x, z),
    getBlock: (p: Vec3) => w.getBlock(p)
  };
  return { world: plain as unknown as SiteWorld, reads: () => reads };
}

test("7g: the look round reads a WorldSync a column at a time and gets the world's own answers", () => {
  for (const at of [new Vec3(12314.5, 56, 1558.5), new Vec3(12305.2, 64, 1549.7), new Vec3(12325.8, 50.3, 1566.1)]) {
    for (const reach of [16, 40]) {
      const fast = [...visibleSurface(siteBot(world(), at), reach).entries()];
      const each = [...visibleSurface(siteBot(countingWorld(world()).world, at), reach).entries()];
      assert.ok(fast.length > 100, `${at}: ${fast.length}`);
      assert.deepEqual(fast, each, `${at}, reach ${reach}`);
    }
  }
});

test("7g: a far look for a kind no section near may hold walks no ray; for one some may, fewer than the whole", () => {
  const at = new Vec3(12314.5, 56, 1558.5);
  const frame = countingWorld(world());
  const bot = siteBot(frame.world, at);
  assert.equal(visibleSurfaceOf(bot, 32, kindFilter(bot, "end_portal_frame", "frame")).size, 0);
  assert.equal(frame.reads(), 0, "no cell read");
  const whole = countingWorld(world());
  visibleSurface(siteBot(whole.world, at), 32);
  const snow = countingWorld(world());
  const snowBot = siteBot(snow.world, at);
  visibleSurfaceOf(snowBot, 32, kindFilter(snowBot, "snow", "snow"));
  assert.ok(snow.reads() > 0 && snow.reads() < whole.reads() / 2, `snow ${snow.reads()}, whole ${whole.reads()}`);
});

test("7g: the far look is kept 3 s for the same eye cell and kind, like the whole look round", () => {
  const counted = countingWorld(world());
  const bot = siteBot(counted.world, new Vec3(12314.5, 56, 1558.5));
  const filter = kindFilter(bot, "sand", "sand");
  const first = visibleSurfaceOf(bot, 32, filter);
  const reads = counted.reads();
  assert.ok(reads > 0);
  assert.equal(visibleSurfaceOf(bot, 32, filter), first, "kept");
  assert.equal(counted.reads(), reads, "nothing read again");
  (bot.entity as { position: Vec3 }).position = new Vec3(12314.5, 58, 1558.5);
  visibleSurfaceOf(bot, 32, filter);
  assert.ok(counted.reads() > reads, "a new eye cell: looked again");
});

test("7g: a pattern's block ids are worked out once per registry; a caller's change to them stays its own", () => {
  const a = requireBlockIds(siteRegistry, "*gold_ore");
  assert.deepEqual(a.map((id) => siteRegistry.blocks[id].name).sort(), ["deepslate_gold_ore", "gold_ore", "nether_gold_ore"]);
  a.push(1);
  const b = requireBlockIds(siteRegistry, "minecraft:*gold_ore");
  assert.equal(b.length, 3, "the cached ids unchanged");
  const t = ms(() => {
    for (let i = 0; i < 200; i++) requireBlockIds(siteRegistry, "*_log");
  });
  assert.ok(t < 20, `200 lookups of *_log: ${t.toFixed(2)} ms`);
  assert.throws(() => requireBlockIds(siteRegistry, "no_such_block"), /no block is named "no_such_block"/);
  assert.throws(() => requireBlockIds(siteRegistry, "no_such_block"), /no block is named "no_such_block"/, "still an error the second time");
});
