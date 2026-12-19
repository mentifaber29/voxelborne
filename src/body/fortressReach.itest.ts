// How far the fortress search gets from a start with no fortress near (5q, the far search). n4 on
// 5p's tree found every fortress within 300 of its start and none beyond 500 (0 of 8): its searches
// walked 560 to 1,145 blocks in their 900 s but got only 137 to 303 from the start (the expanding
// square's legs of 160 and walks that wound round the ground). Here: from three of 5p's n4 starts
// whose nearest fortress was 650 to 880 off (all three drawn on server 3; their ground on the other
// servers is the seed's own unless a test here walked it before), the search for a fixed time, and
// what it got: the farthest from the start, the new ground (16 by 16 columns passed), the blocks
// walked, the lowest the feet came, the longest hold of the event loop; printed with the search's
// trail and a profile of each walk (testing/walkProfile.ts).
// FORTRESS_REACH_SECONDS (default 240) and FORTRESS_REACH_STARTS ("x,z;x,z") for a diagnostic run.
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { arriveAsByPortal } from "../eval/setup";
import { findFortress, forgetSearch } from "./fortressSearch";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { holdWhile, walkProfile } from "./testing/walkProfile";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("FortReachBot");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

const SECONDS = Number(process.env.FORTRESS_REACH_SECONDS ?? 240);
/**
 * 5p's n4 starts drawn on server 2, with the nearest fortress 968, 1,009 and 501 off (the trace's
 * locate); 5q's first runs of this test took three drawn on server 3 (19455,7172; 7690,-12300;
 * -11261,16384: 651, 688, 879 off). A start walked by a run before has its tunnels and blocks.
 */
const STARTS: Array<{ x: number; z: number }> = (process.env.FORTRESS_REACH_STARTS ?? "-19962,2977;-6144,-9217;-11651,-6230").split(";").map((s) => {
  const [x, z] = s.split(",").map(Number);
  return { x, z };
});

async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  await arena.cmd(`effect give {bot} minecraft:fire_resistance ${SECONDS + 120} 0 true`);
  await arena.cmd(`effect give {bot} minecraft:resistance ${SECONDS + 120} 4 true`);
  await arena.cmd(`effect give {bot} minecraft:saturation ${SECONDS + 120} 0 true`);
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  await arena.cmd("give {bot} minecraft:cobblestone 64");
  await eventually(() => inventoryCount(arena.bot, "cobblestone") === 64, "the kit", 10000);
}

describe("the fortress search far from any fortress (5q)", () => {
  const results: string[] = [];
  after(() => {
    for (const r of results) console.log(r);
  });
  for (const column of STARTS) {
    test(`from ${column.x},${column.z}: ${SECONDS} s, never down to the lava sea`, async () => {
      await arena.reset();
      await arena.cmd("effect give {bot} minecraft:resistance 60 4 true");
      await arena.cmd("effect give {bot} minecraft:fire_resistance 60 0 true");
      const why = await arriveAsByPortal(arena.bot, (c) => arena.cmd(c), column);
      assert.equal(why, null, `the arrival by ${column.x},${column.z}`);
      await kit();
      const bot = arena.bot;
      const start = bot.entity.position.clone();
      await nether(`kill @e[type=!minecraft:player,distance=..48,x=${Math.floor(start.x)},y=${Math.floor(start.y)},z=${Math.floor(start.z)}]`);
      forgetSearch(bot);
      await sleep(3000);
      // The new ground: the 16 by 16 columns the feet passed; the farthest from the start, sampled.
      const columns = new Set<string>();
      let reach = 0;
      const sampler = setInterval(() => {
        const p = bot.entity.position;
        columns.add(`${Math.floor(p.x / 16)},${Math.floor(p.z / 16)}`);
        reach = Math.max(reach, Math.hypot(p.x - start.x, p.z - start.z));
      }, 500);
      const trailLines: string[] = [];
      const t0 = Date.now();
      const profile = walkProfile(bot);
      const onTrail = (...a: unknown[]): void => {
        const text = String(a[0]);
        if (text.startsWith("picks") || text.startsWith("any way")) profile.cut();
        trailLines.push(`${((Date.now() - t0) / 1000).toFixed(0)} ${text}`);
        if (text.startsWith("walk to")) {
          const f = bot.entity.position.floored();
          const name = (dy: number): string => bot.blockAt(f.offset(0, dy, 0))?.name ?? "?";
          trailLines.push(`${profile.cut().slice(0, -1)}; feet ${name(0)}, head ${name(1)}, under ${name(-1)}]`);
        }
      };
      bot.on("fortress_search" as never, onTrail as never);
      const { value: r, worstMs } = await holdWhile(() => findFortress(arena.body.context(), { maxSeconds: SECONDS })).finally(() => {
        bot.removeListener("fortress_search" as never, onTrail as never);
        profile.stop();
        clearInterval(sampler);
      });
      const p = bot.entity.position;
      const net = Math.hypot(p.x - start.x, p.z - start.z);
      console.log(`TRAIL from ${column.x},${column.z}:\n  ${trailLines.join("\n  ")}`);
      const located = await arena.cmd(`execute in minecraft:the_nether positioned ${Math.floor(start.x)} 64 ${Math.floor(start.z)} run locate structure minecraft:fortress`).catch(() => "");
      const nearest = /\[(-?\d+), ~, (-?\d+)\] \((\d+) blocks away\)/.exec(located);
      const line = `REACH from ${column.x},${column.z}${nearest ? ` (nearest fortress ${nearest[3]} off, at ${nearest[1]},${nearest[2]})` : ""} (${Math.floor(start.x)},${Math.floor(start.y)},${Math.floor(start.z)}): ${r.found ? `found ${r.block} at ${r.at?.x},${r.at?.y},${r.at?.z} (${r.distance} off)` : `not found (${r.stoppedBecause})`}; ${r.seconds} s, walked ${r.walked}, farthest ${Math.round(reach)} from the start, ${Math.round(net)} at the end, ${columns.size} columns of 16, ${r.vantages} vantages, ${r.pillarLooks} pillar looks, leg ${r.leg} ${r.heading}, lowest y ${r.lowestY}; loop held ${worstMs} ms at most`;
      results.push(line);
      console.log(line);
      assert.ok(r.lowestY > 31, `down to y ${r.lowestY}`);
      assert.ok(worstMs < 1000, `the event loop held ${worstMs} ms`);
    });
  }
});
