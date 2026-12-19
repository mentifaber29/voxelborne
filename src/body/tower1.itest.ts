// Round tower1 (docs/phases/tower1.md, endKit.ts) on the server, the knob off (the line) and on.
//
// portal: tobycm9-13's portal room at 138.6 min (6e1f0e28): 189 of the gate's 192 blocks carried (178 cobblestone, 4 cobbled
// deepslate, 7 netherrack), 2 arrows and no bow, two good iron pickaxes and a full bar, so that only step 2 of the End's kit
// works (the stronghold's bricks to 192). In the sky arena: a ring of twelve end portal frames off the middle (x -5..-1,
// z -2..2 from the arena's centre), the bot one block east of it as in the run (it stood at (-1498, -5, 138) beside the
// ring's x -1499); a floor of stone bricks, a ceiling of them over the portal's place (3 over the floor, as the run's at
// y -2), a wall of them 7 east of the ring; stone inside the ring. END_KIT_PORTAL_CLEAR=off: the kit takes the nearest bricks,
// the portal's place among them; on: none within PORTAL_CLEAR of the frames, its bricks from farther, the 192 reached. Both
// with END_BLOCKS_SHORT=off (tower1b), so that the run's 3 short are dug at all.
//
// tower1b, the same room with END_BLOCKS_SHORT on: the run's 189 (3 short) dig nothing; 170 (22 short, 19 cobblestone fewer)
// dig the bricks to the 192, none by the portal. These four with END_KIT_PICKAXE_WAY=off (tower1c): their two iron pickaxes
// make the gate's way, and with it on nothing is mined.
//
// tower1c, the same room, the owner's case: one stone pickaxe, 128 blocks (117 cobblestone, 4 cobbled deepslate, 7
// netherrack), no bow. With 2 sticks and a crafting table carried (a spare's makings), END_KIT_PICKAXE_WAY=off: the spare
// made and the bricks mined to the 192; on: the spare made and no brick mined. With no makings, on: the bricks as before.
//
// junk: the junk reflex in the End's keep (the End run, the stronghold known): 160 cobblestone, 32 calcite, 40 end stone, 4
// leaf litter and wooden swords to one free slot. Its own list keeps 192 of its kinds with the calcite among them and throws the 40 end stone
// (the gate's 160 left); END_KEEP_GATE_COUNT on keeps the gate's 192 (8 end stone thrown).
//
// Every line the record reads is printed as TOWER1 {...}. Run: npm run test:file -- src/body/tower1.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { noteStrongholdOn, setEndRun } from "./bowLock";
import { PORTAL_CLEAR, blocksWayHolds, byThePortal, endBlocksShortKnobs, endKitAtPortal, endKitNeeds, endKitPickaxeKnobs, endKitPortalKnobs, endKitViewOf, frameBoxOf, pickaxesWayHolds, towerBlocksIn, towerKeepKnobs } from "./endKit";
import { forgetJunk } from "./junk";
import { forgetStronghold } from "./strongholdSearch";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const say = (data: Record<string, unknown>): void => console.log(`TOWER1 ${JSON.stringify(data)}`);

before(async () => {
  arena = await openArena("Tower1Bot");
  await arena.cmd("difficulty peaceful");
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) {
    setEndRun(arena.bot, false);
    forgetStronghold(arena.bot);
    forgetJunk(arena.bot);
  }
  endKitPortalKnobs.clear = true;
  endBlocksShortKnobs.from16 = true;
  endKitPickaxeKnobs.endStone = true;
  towerKeepKnobs.gateCount = true;
  await arena?.cmd("difficulty easy").catch(() => "");
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  forgetJunk(arena.bot);
  await arena.reset();
});

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

async function give(item: string, n: number): Promise<void> {
  const name = item.replace(/\[.*$/, "");
  const had = carried()[name] ?? 0;
  for (let left = n; left > 0; left -= 64) await arena.cmd(`give {bot} minecraft:${item} ${Math.min(64, left)}`);
  await eventually(() => (carried()[name] ?? 0) >= had + n, `${n} ${item}`, 5000);
}

const v = (p: Vec3Like): Vec3 => new Vec3(p.x, p.y, p.z);

const fill = async (lo: Vec3Like, hi: Vec3Like, block: string): Promise<void> => {
  await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);
};

/** The ring's twelve frames, relative to the arena's centre: x -5..-1, z -2..2, in the floor (dy -1). */
const RING: Array<[number, number]> = [
  ...[-4, -3, -2].flatMap((dx) => [[dx, -2], [dx, 2]] as Array<[number, number]>),
  ...[-1, 0, 1].flatMap((dz) => [[-5, dz], [-1, dz]] as Array<[number, number]>)
];

const IRON2 = ["iron_pickaxe", "iron_pickaxe"];
const PORTAL_CASES: ReadonlyArray<{ title: string; arm: string; clear: boolean; short: boolean; pickaxeWay: boolean; cobblestone: number; pickaxes: string[]; makings: boolean }> = [
  { title: "tower1 portal: the kit's stone bricks at tobycm9-13's portal ring, END_KIT_PORTAL_CLEAR=off (END_BLOCKS_SHORT=off)", arm: "off", clear: false, short: false, pickaxeWay: false, cobblestone: 178, pickaxes: IRON2, makings: false },
  { title: "tower1 portal: the kit's stone bricks at tobycm9-13's portal ring, END_KIT_PORTAL_CLEAR=on (END_BLOCKS_SHORT=off)", arm: "on", clear: true, short: false, pickaxeWay: false, cobblestone: 178, pickaxes: IRON2, makings: false },
  { title: "tower1b portal: the run's 189, 3 short, END_BLOCKS_SHORT=on: nothing dug", arm: "few", clear: true, short: true, pickaxeWay: false, cobblestone: 178, pickaxes: IRON2, makings: false },
  { title: "tower1b portal: 170, 22 short, END_BLOCKS_SHORT=on: dug to the 192, none by the portal", arm: "many", clear: true, short: true, pickaxeWay: false, cobblestone: 159, pickaxes: IRON2, makings: false },
  { title: "tower1c portal: one stone pickaxe and a spare's makings, 128 blocks, END_KIT_PICKAXE_WAY=off: the spare and the bricks", arm: "pickOff", clear: true, short: true, pickaxeWay: false, cobblestone: 117, pickaxes: ["stone_pickaxe"], makings: true },
  { title: "tower1c portal: one stone pickaxe and a spare's makings, 128 blocks, END_KIT_PICKAXE_WAY=on: the spare, no brick", arm: "pickOn", clear: true, short: true, pickaxeWay: true, cobblestone: 117, pickaxes: ["stone_pickaxe"], makings: true },
  { title: "tower1c portal: one stone pickaxe and no makings, 128 blocks, END_KIT_PICKAXE_WAY=on: the bricks as before", arm: "pickNone", clear: true, short: true, pickaxeWay: true, cobblestone: 117, pickaxes: ["stone_pickaxe"], makings: false }
];

for (const c of PORTAL_CASES) {
  test(c.title, { timeout: 8 * 60_000 }, async () => {
    const bot = arena.bot;
    const arm = c.arm;
    endKitPortalKnobs.clear = c.clear;
    endBlocksShortKnobs.from16 = c.short;
    endKitPickaxeKnobs.endStone = c.pickaxeWay;
    setEndRun(bot, true);
    try {
      const a = arena.at.bind(arena);
      await fill(a(-12, -1, -12), a(12, -1, 12), "stone_bricks");
      await fill(a(-4, -1, -1), a(-2, -1, 1), "stone");
      for (const [dx, dz] of RING) await arena.cmd(`setblock ${a(dx, -1, dz).x} ${a(dx, -1, dz).y} ${a(dx, -1, dz).z} minecraft:end_portal_frame`);
      await fill(a(-7, 3, -4), a(1, 3, 4), "stone_bricks");
      await fill(a(6, 0, -6), a(6, 3, 6), "stone_bricks");
      await eventually(() => bot.blockAt(v(a(-5, -1, 0)))?.name === "end_portal_frame" && bot.blockAt(v(a(6, 3, 6)))?.name === "stone_bricks", "the room seen", 5000);
      for (const p of c.pickaxes) await give(p, 1);
      if (c.makings) {
        await give("stick", 2);
        await give("crafting_table", 1);
      }
      await give("cobblestone", c.cobblestone);
      await give("cobbled_deepslate", 4);
      await give("netherrack", 7);
      await give("arrow", 2);
      await give("cooked_beef", 20);
      const frames = RING.map(([dx, dz]) => a(dx, -1, dz));
      const box = frameBoxOf(frames)!;
      const bricksIn = (inPlace: boolean): number => {
        let n = 0;
        for (let dx = -12; dx <= 12; dx++) {
          for (let dz = -12; dz <= 12; dz++) {
            for (let dy = -1; dy <= 3; dy++) {
              const p = a(dx, dy, dz);
              if (byThePortal(box, p) !== inPlace) continue;
              if (bot.blockAt(v(p))?.name === "stone_bricks") n++;
            }
          }
        }
        return n;
      };
      const placeBefore = bricksIn(true);
      const outBefore = bricksIn(false);
      const before = endKitNeeds(endKitViewOf(bot));
      const t0 = Date.now();
      const done = await endKitAtPortal(arena.body.context());
      await sleep(1500);
      const afterNeed = endKitNeeds(endKitViewOf(bot));
      const placeDug = placeBefore - bricksIn(true);
      const outDug = outBefore - bricksIn(false);
      const at = bot.entity.position;
      const kinds = carried();
      say({ case: "portal", arm, short: c.short, pickaxeWay: c.pickaxeWay, good: [before.good, afterNeed.good], gateBlocks: blocksWayHolds(afterNeed.blocks), gatePickaxes: pickaxesWayHolds(endKitViewOf(bot).pickaxes), kinds: { cobblestone: kinds.cobblestone ?? 0, cobbled_deepslate: kinds.cobbled_deepslate ?? 0, netherrack: kinds.netherrack ?? 0, stone_bricks: kinds.stone_bricks ?? 0 }, seconds: Math.round((Date.now() - t0) / 100) / 10, before: before.blocks, after: afterNeed.blocks, placeDug, outDug, clear: PORTAL_CLEAR, at: [Math.round(at.x - arena.origin.x), Math.round(at.y - arena.origin.y), Math.round(at.z - arena.origin.z)], done });
      assert.equal(before.blocks, c.cobblestone + 11);
      if (arm === "pickOn") {
        assert.equal(afterNeed.good, 2, `the spare made: ${done.join(" | ")}`);
        assert.deepEqual([placeDug, outDug], [0, 0], `no brick mined: ${done.join(" | ")}`);
        assert.ok(done.some((l) => /^no stone bricks mined for the towers: .* the blocks short are end stone, dug in the End$/.test(l)), `said: ${done.join(" | ")}`);
        assert.equal(pickaxesWayHolds(endKitViewOf(bot).pickaxes), true, "the gate's way of the pickaxes");
        return;
      }
      if (arm === "pickOff" || arm === "pickNone") {
        assert.equal(afterNeed.good, arm === "pickOff" ? 2 : 1, `the spare: ${done.join(" | ")}`);
        assert.equal(placeDug, 0, `no brick by the portal: ${done.join(" | ")}`);
        assert.ok(outDug >= 60 && blocksWayHolds(afterNeed.blocks), `the bricks to the 192, ${outDug} mined, ${afterNeed.blocks} carried: ${done.join(" | ")}`);
        return;
      }
      if (arm === "few") {
        assert.ok(!done.some((l) => /stone bricks/.test(l)), `step 2 did not run: ${done.join(" | ")}`);
        assert.deepEqual([placeDug, outDug, afterNeed.blocks], [0, 0, 189], `nothing dug: ${done.join(" | ")}`);
        assert.equal(blocksWayHolds(afterNeed.blocks), true, "the gate's way of the blocks holds at 189");
        return;
      }
      assert.ok(done.some((l) => /stone bricks/.test(l)), `step 2 ran: ${done.join(" | ")}`);
      if (arm !== "off") {
        assert.equal(placeDug, 0, `no brick by the portal: ${done.join(" | ")}`);
        // tower1b's 22: once 191 at the end (a drop of the 22 not in the inventory), once 192; the gate's way holds either way.
        if (arm === "many") assert.ok(outDug >= 22 && blocksWayHolds(afterNeed.blocks), `the 22 from farther, ${afterNeed.blocks} carried: ${done.join(" | ")}`);
        else assert.ok(outDug > 0 && afterNeed.blocks >= 192, `the bricks from farther, ${afterNeed.blocks} carried: ${done.join(" | ")}`);
      } else {
        assert.ok(placeDug > 0, `the line takes the nearest, by the portal: ${placeDug} there, ${outDug} beyond`);
      }
    } finally {
      endKitPortalKnobs.clear = true;
      endBlocksShortKnobs.from16 = true;
      endKitPickaxeKnobs.endStone = true;
      setEndRun(bot, false);
    }
  });
}

for (const arm of ["off", "on"] as const) {
  test(`tower1 junk: the junk reflex in the End's keep with calcite among its kinds, END_KEEP_GATE_COUNT=${arm}`, { timeout: 3 * 60_000 }, async () => {
    const bot = arena.bot;
    towerKeepKnobs.gateCount = arm === "on";
    setEndRun(bot, true);
    noteStrongholdOn(bot);
    try {
      await give("cobblestone", 160);
      await give("calcite", 32);
      await give("end_stone", 40);
      // The reflex throws at 64 or two kinds (junkWanted): the run's leaf litter beside, as at 8,267 s.
      await give("leaf_litter", 4);
      const free = (): number => 36 - bot.inventory.items().length;
      while (free() > 1) await arena.cmd("give {bot} minecraft:wooden_sword 1");
      await eventually(() => free() <= 1, "one free slot", 10000);
      const before = towerBlocksIn(carried());
      const ends: string[] = [];
      const onEnd = (d: { name: string; outcome: string }): void => {
        if (d.name === "junk_out") ends.push(d.outcome);
      };
      bot.on("reaction_end" as never, onEnd as never);
      arena.body.reflexes.start();
      try {
        await eventually(() => ends.length > 0, "the junk thrown out", 40000);
        await sleep(3000);
      } finally {
        bot.removeListener("reaction_end" as never, onEnd as never);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
      }
      const c = carried();
      const kept = towerBlocksIn(c);
      say({ case: "junk", arm, before, kept, cobblestone: c.cobblestone ?? 0, calcite: c.calcite ?? 0, end_stone: c.end_stone ?? 0, junk: ends.map((e) => e.slice(0, 200)) });
      assert.equal(before, 200);
      if (arm === "on") assert.equal(kept, 192, `the gate's 192 kept: ${ends.join(" | ")}`);
      else assert.equal(kept, 160, `the line: its own list's 192 with the calcite, the end stone thrown: ${ends.join(" | ")}`);
    } finally {
      towerKeepKnobs.gateCount = true;
      setEndRun(bot, false);
      forgetStronghold(bot);
    }
  });
}
