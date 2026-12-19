// The bucket-cast portal's site at a real lake (5m2): the rock to dig, and the scheme's real limits.
// Partly on the server dumps of the r1 runs' lakes (testing/fixtures/sites).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { frameFits } from "./castPortal";
import { cellAt, framesAt, FRONT_CELLS, planRoom, planSite, rankSites, reachableOnFoot, ROOM_DOORS, ROOM_LAVA, roomAt, roomCells, waterRun, type Cell as SchemeCell, type SitePlan } from "./castSite";
import { readSite, siteLookup } from "./testing/siteFixture";

type Cell = { name: string; boundingBox: string; getProperties?: () => Record<string, unknown> };
const LAVA: Cell = { name: "lava", boundingBox: "empty", getProperties: () => ({ level: 0 }) };
const cell = (name: string): Cell => (name === "lava" ? LAVA : { name, boundingBox: name === "air" || name === "cave_air" || name === "water" ? "empty" : "block" });

/**
 * Stone up to y 1 everywhere, lava at y 1 where `lava` says; above y 1 air (`roof` false) or stone
 * (`roof` true: a lake in the rock, its top under the stone); `extra` over all of it.
 */
function world(lava: (x: number, z: number) => boolean, roof = false, extra: Record<string, string> = {}) {
  return (p: Vec3): Cell | null => {
    const k = `${p.x},${p.y},${p.z}`;
    if (extra[k]) return cell(extra[k]);
    if (p.y === 1 && lava(p.x, p.z)) return LAVA;
    if (p.y <= 1) return cell("stone");
    return cell(roof ? "stone" : "air");
  };
}
const lake = (x: number, z: number): boolean => x >= 1 && x <= 8 && z >= -4 && z <= 8;
/** The frame with its edge at x 1, z 0..3, the lake to +x. */
const F = { origin: new Vec3(0, 0, 0), lake: new Vec3(1, 0, 0), along: new Vec3(0, 0, 1) };

test("a lake in the open: the site as it is, nothing to dig", () => {
  const r = planSite(world(lake) as never, F);
  assert.ok("plan" in r, JSON.stringify(r));
  assert.equal(r.plan.digs.length, 0);
  assert.ok(r.plan.lavaOff >= 10, `lava off the frame: ${r.plan.lavaOff}`);
});

test("a lake under the rock (the deep lakes' edges): the rock over the edge and where the bot stands is dug, never the lake's level", () => {
  const blockAt = world(lake, true);
  // 5m's frameFits refused it: rock over the edge.
  assert.match(frameFits(blockAt as never, F), /over the edge is stone, not open/);
  const r = planSite(blockAt as never, F);
  assert.ok("plan" in r, JSON.stringify(r));
  const digs = new Set(r.plan.digs.map((c) => c.join(",")));
  for (const c of ["1,0,2", "1,3,4", "0,2,3", "0,1,4", "0,2,4", "0,0,6", "1,0,6", "-1,1,2", "-1,2,3"]) assert.ok(digs.has(c), `(${c}) dug`);
  assert.ok(r.plan.digs.every(([, , y]) => y >= 2), "nothing dug at the lake's level or under it");
  // 13m: nor the front stand's cells (castFront.ts): under the rock its bucket reaches no lava from there.
  assert.ok(![...digs].some((c) => c.startsWith("2,")), "nothing over the lake beyond the frame's plane");
  assert.ok(FRONT_CELLS.every((c) => !digs.has(c.join(","))), "no front stand under the rock");
  // The lava off the frame is under the rock too: none counted (its top is not open).
  assert.equal(r.plan.lavaOff, 0);
});

test("the scheme's real limits: the shore, the cell behind the edge, lava or water in the room, a dig that lets lava in, gravel over a dig", () => {
  const roofed = (extra: Record<string, string>) => world(lake, true, extra);
  const why = (blockAt: ReturnType<typeof world>, f = F): string => {
    const r = planSite(blockAt as never, f);
    return "why" in r ? r.why : "fits";
  };
  // The shore lava: the frame stands in the lake.
  assert.match(why(world(lake), { origin: new Vec3(1, 0, 0), lake: new Vec3(1, 0, 0), along: new Vec3(0, 0, 1) }), /^the shore at \(0,0,1\) is lava/);
  // Behind the edge open: the water would run on over the lake.
  assert.match(why(world(lake, false, { "2,1,1": "air" })), /\(2,1,1\) behind the edge is open/);
  // (The lookups are world cells, x y z; F's scheme cell (x, z, y) is the world's (x, y, z).)
  // Lava where the frame's room is (a lake whose top is higher there).
  assert.match(why(roofed({ "1,3,1": "lava" })), /\(1,1,3\) is lava, where the frame's room is/);
  // Lava beside a dug cell at its level: digging it lets the lava in.
  assert.match(why(roofed({ "2,2,0": "lava" })), /digging \(1,0,2\) would let the lava beside it in/);
  assert.match(why(roofed({ "1,5,2": "gravel" })), /\(1,2,4\) has gravel over it/);
  // No ground behind the shore at all.
  const hole: Record<string, string> = {};
  for (let z = -2; z <= 5; z++) for (let x = -3; x <= -1; x++) hole[`${x},1,${z}`] = "air";
  assert.match(why(world(lake, false, hole)), /no firm ground behind the shore/);
});

test("ranked: the fewest digs first, then edges of 4, then the nearest; too little lava off the frame last", () => {
  const p = (digs: number, three: boolean, x: number, lavaOff = 20, endStands = 2): SitePlan => ({ frame: { origin: new Vec3(x, 0, 0), lake: new Vec3(1, 0, 0), along: new Vec3(0, 0, 1) }, three, digs: Array.from({ length: digs }, () => [0, 0, 2]), lavaOff, endStands });
  const ranked = rankSites([p(5, false, 10), p(0, true, 20), p(0, false, 30), p(0, false, 5, 3), p(5, false, 2)], new Vec3(0, 2, 0));
  assert.deepEqual(ranked.map((r) => [r.digs.length, r.three, r.frame.origin.x]), [[0, false, 30], [0, true, 20], [5, false, 2], [5, false, 10], [0, false, 5]]);
  // A site whose shore ends at the edge (no stand beyond an end) after one with 7 digs more.
  const ends = rankSites([p(0, false, 1, 20, 1), p(7, false, 2)], new Vec3(0, 2, 0));
  assert.deepEqual(ends.map((r) => r.frame.origin.x), [2, 1]);
});

test("the coordinator's r1 lake (R106, the dump of the place as generated): 5m's frameFits took a frame whose stand behind the shore is rock and whose tower has gravel over it; a site of 2 digs lies next to it", () => {
  const site = readSite("revlineB");
  const blockAt = siteLookup(site);
  // The run's frame: "step 1: no firm ground behind the shore at (-1,2,2)".
  const run = { origin: new Vec3(8510, -56, -9113), lake: new Vec3(1, 0, 0), along: new Vec3(0, 0, 1) };
  assert.equal(frameFits(blockAt as never, run), "", "5m's check let it pass");
  assert.equal(blockAt(cellAt(run, -1, 2, 2))?.name, "deepslate", "the stand is rock");
  const r = planSite(blockAt as never, run);
  assert.ok("why" in r && /gravel over it/.test(r.why), JSON.stringify(r));
  // The best site in the dump's middle, as the analysis found it.
  const plans: SitePlan[] = [];
  for (let x = 8505; x <= 8516; x++) {
    for (let z = -9118; z <= -9100; z++) {
      for (const f of framesAt(new Vec3(x, -55, z))) {
        const p = planSite(blockAt as never, f);
        if ("plan" in p) plans.push(p.plan);
      }
    }
  }
  const best = rankSites(plans, new Vec3(8510, -54, -9112))[0];
  assert.ok(best && best.digs.length <= 3, `best: ${best ? `${best.digs.length} digs at ${cellAt(best.frame, 1, 0, 1)}` : "none"}`);
});

test("the lit cast of 5m's review (rev5m R059, a wide cave lake): sites with nothing to dig, as 5m's check found them", () => {
  const blockAt = siteLookup(readSite("rev5m"));
  const f = { origin: new Vec3(-9584, -56, 9272), lake: new Vec3(1, 0, 0), along: new Vec3(0, 0, 1) };
  assert.equal(frameFits(blockAt as never, f), "");
  const r = planSite(blockAt as never, f);
  assert.ok("plan" in r && r.plan.digs.length === 0, JSON.stringify(r));
});

test("the shore behind a site is reached on foot, digging through rock, never across the lava (5m2: revcast's site lay across a channel from the bot's doorway)", () => {
  // Rock everywhere but a channel of lava two wide along z at x 3..4, from the bottom of the world
  // here (y -3) up to y 1 (the lava's level; the bot's feet one over it, at y 2), open air over it.
  const blockAt = (p: Vec3): Cell | null => {
    if (Math.abs(p.x) > 20 || Math.abs(p.z) > 20 || p.y < -3 || p.y > 8) return null;
    if (p.y <= 1 && (p.x === 3 || p.x === 4)) return LAVA;
    if (p.y >= 2 && (p.x === 3 || p.x === 4)) return cell("air");
    return cell("stone");
  };
  assert.equal(reachableOnFoot(blockAt as never, new Vec3(6, 2, 0), new Vec3(1, 2, 0)), false, "across the channel");
  assert.equal(reachableOnFoot(blockAt as never, new Vec3(6, 2, 0), new Vec3(8, 2, 5)), true, "on its own side, through the rock");
  assert.equal(reachableOnFoot(blockAt as never, new Vec3(6, 2, 0), new Vec3(7, 4, 1)), true, "up a step at a time");
});

// 5m3: the dug room beside the lake. A pocket of lava in solid rock: stone everywhere from y -6 to 12,
// a cave of air x -2..8, z -3..5, y 2..4 (its floor at y 1), a pool of lava x 2..6, z -2..3, y 0..1
// (30 still lava at its top): too small for a site at its edges (the water of step 9 would turn the lava
// the buckets need), the room dug into the cave's west wall.
function pocket(extra: Record<string, string> = {}) {
  return (p: Vec3): Cell | null => {
    const k = `${p.x},${p.y},${p.z}`;
    if (extra[k]) return cell(extra[k]);
    if (Math.abs(p.x) > 30 || Math.abs(p.z) > 30 || p.y < -6 || p.y > 12) return null;
    if (p.x >= 2 && p.x <= 6 && p.z >= -2 && p.z <= 3 && (p.y === 0 || p.y === 1)) return LAVA;
    if (p.x >= -2 && p.x <= 8 && p.z >= -3 && p.z <= 5 && p.y >= 2 && p.y <= 4) return cell("air");
    return cell("stone");
  };
}
const pocketLava = (): Vec3[] => {
  const out: Vec3[] = [];
  for (let x = 2; x <= 6; x++) for (let z = -2; z <= 3; z++) out.push(new Vec3(x, 1, z));
  return out;
};

test("a pocket of lava too small for a site at its edges: no site (too little lava past the water's run); a room in the rock beside it", () => {
  const blockAt = pocket();
  for (const s of pocketLava()) {
    for (const f of framesAt(s)) {
      const r = planSite(blockAt as never, f);
      assert.ok("why" in r || r.plan.lavaOff < 4, `a site at ${cellAt(f, 1, 0, 1)}: ${JSON.stringify("plan" in r ? r.plan.lavaOff : r)}`);
    }
  }
  // The bot in the cave by its west wall, one over the lava's top.
  const r = roomAt(blockAt as never, new Vec3(-2, 2, 1), pocketLava());
  assert.ok("plan" in r, JSON.stringify(r));
  const plan = r.plan;
  assert.ok(plan.room, "a room");
  assert.equal(plan.room!.lava, 30, "the pool's 30 still lava its supply");
  // Every dig is rock, the row among them; the whole room open after them; rock round every wet cell.
  const W = (c: SchemeCell): Vec3 => cellAt(plan.frame, ...c);
  assert.ok(plan.digs.every((c) => blockAt(W(c))?.name === "stone"), "only rock dug");
  for (const c of [[1, 0, 1], [1, 1, 1], [1, 2, 1], [1, 3, 1]] as SchemeCell[]) assert.ok(plan.digs.some((d) => d.join(",") === c.join(",")), `the row's (${c.join(",")}) dug`);
  assert.ok(plan.digs.length >= 40 && plan.digs.length <= 52, `digs: ${plan.digs.length}`);
  // The room lies off the pool: none of its cells, nor the rock beside its row and floor, is lava.
  const { open, row, floor } = roomCells(plan.room!.door);
  for (const c of [...open, ...row, ...floor]) {
    assert.notEqual(blockAt(W(c))?.name, "lava", `(${c.join(",")}) in the pool`);
    for (const d of [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1), new Vec3(0, -1, 0)]) assert.notEqual(blockAt(W(c).plus(d))?.name, "lava", `lava beside (${c.join(",")})`);
  }
  // The entry is the bot's cell or next to it, open, on firm ground.
  const e = W(plan.room!.entry);
  assert.ok(e.distanceTo(new Vec3(-2, 2, 1)) < 1, `the entry at ${e}`);
});

test("the room's real limits: air beside a cell the water reaches, gravel over the room, the lake in the room, too little lava", () => {
  const e = new Vec3(-2, 2, 1);
  const base = roomAt(pocket() as never, e, pocketLava());
  assert.ok("plan" in base);
  const f = base.plan.frame;
  const d = base.plan.room!.door;
  const W = (c: SchemeCell): Vec3 => cellAt(f, ...c);
  const k = (p: Vec3): string => `${p.x},${p.y},${p.z}`;
  const why = (extra: Record<string, string>, lava = pocketLava()): string => {
    const r = planRoom(pocket(extra) as never, f, d, lava);
    return "why" in r ? r.why : "fits";
  };
  // A cave behind the stand (-1,2,2), whose floor the water runs over: it would run out.
  assert.match(why({ [k(W([-2, 2, 2]))]: "air" }), /\(-2,2,2\) beside the room is air, not rock/);
  // Air by the tower's top room, where no water comes: no matter.
  assert.equal(why({ [k(W([-1, 0, 6]))]: "air" }), "fits");
  // Lava there: it would run in.
  assert.match(why({ [k(W([-1, 0, 6]))]: "lava" }), /beside the room is lava/);
  assert.match(why({ [k(W([0, 2, 5]))]: "gravel" }), /\(0,2,5\) over the room is gravel, which falls/);
  // A lava stream in a cave over the room's top (v1a): the air there opens to it.
  assert.match(why({ [k(W([0, 0, 7]))]: "air", [k(W([0, 0, 8]))]: "air", [k(W([1, 0, 8]))]: "lava" }), /\(0,0,7\) beside the room opens to lava or water near it/);
  assert.match(why({ [k(W([1, 2, 1]))]: "lava" }), /\(1,2,1\) in the room is lava/);
  assert.match(why({}, pocketLava().slice(0, ROOM_LAVA - 1)), /too little still lava/);
});

test("the water of step 9 in the room (the game's spread, the most it covers): every cell of step 10 has water beside it, the door keeps it in", () => {
  const ck = (c: SchemeCell): string => c.join(",");
  const blocks = new Set(["0,0,2", "0,0,3", "0,0,4", "1,0,4", "0,2,2", "0,3,2", "1,0,1", "1,3,1", "1,1,0", "1,2,0"]);
  for (const door of ROOM_DOORS) {
    const { open, row, floor, entry } = roomCells(door);
    const inside = new Set([...open, ...row, ...floor].map(ck));
    const passage = new Set(entry.map(ck));
    const run = waterRun((c) => (inside.has(ck(c)) && !blocks.has(ck(c))) || passage.has(ck(c)), [0, 1, 4]);
    assert.ok(!entry.some((c) => run.has(ck(c))), `out of the door ${JSON.stringify(door)}`);
    for (const c of [[1, 0, 2], [1, 0, 3], [1, 1, 4], [1, 2, 4], [1, 3, 2], [1, 3, 3]] as SchemeCell[]) {
      const near = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1]].some(([dx, dz, dy]) => run.has(ck([c[0] + dx, c[1] + dz, c[2] + dy])));
      // (1,2,4) turns by (0,2,4); (1,1,4) by the source itself.
      assert.ok(near, `no water beside (${c.join(",")})`);
    }
    // The stands behind the shore are wet (5m2: at a cave lake the water ran over all of them).
    assert.ok(run.has("-1,1,2") && run.has("-1,2,2"), "the main stands");
  }
  // In the open the run spreads 7 from where it lands, then stops.
  const flat = waterRun((c) => c[2] >= 1, [0, 0, 1]);
  assert.ok(flat.has("7,0,1") && !flat.has("8,0,1") && !flat.has("0,0,2"));
});

test("9c: from the room's stands the bot walks out of every door with the scheme's blocks of step 9 in place (stripMine9k's wall and lakefloor: a sill door shut by the tower)", () => {
  const ck = (c: SchemeCell): string => c.join(",");
  const blocks = new Set(["0,0,2", "0,0,3", "0,0,4", "1,0,4", "0,2,2", "0,3,2", "1,0,1", "1,3,1", "1,1,0", "1,2,0"]);
  for (const door of ROOM_DOORS) {
    const { open, entry } = roomCells(door);
    const air = new Set([...open, ...entry].map(ck).filter((k) => !blocks.has(k)));
    // Scheme (x, z, y) as (x, y, z); nothing dug on the way (every rock ruled out).
    const blockAt = (p: Vec3): Cell | null => cell(air.has(ck([p.x, p.z, p.y])) ? "air" : blocks.has(ck([p.x, p.z, p.y])) ? "cobblestone" : "stone");
    const out = entry[0];
    for (const stand of [[-1, 1, 2], [-1, 2, 2]] as SchemeCell[]) {
      assert.ok(reachableOnFoot(blockAt as never, new Vec3(stand[0], stand[2], stand[1]), new Vec3(out[0], out[2], out[1]), 6000, () => true), `from (${stand.join(",")}) out of the door ${JSON.stringify(door)}`);
    }
  }
});
