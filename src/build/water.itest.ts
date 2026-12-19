// Round w5c (Windows): the hands in water, and what they dug for their way put back. Run 5 of the
// settlement (docs/phases/w5c.md): seagrass on a lake's bed and the fill at its waterline had "no
// spot to stand on" (the hands offered no spot in water, and a face of a block open to water did
// not count as one to dig it from), the swim found no way to a pond beside the lake the bot was in
// and fell back to a tunnel toward it, and nothing dug for the way was ever put back. Needs a
// running server (npm run servers:up -- 5).
import assert from "node:assert/strict";
import { Vec3 } from "vec3";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { UNSEEN, parseBlockState } from "./blockState";
import { structureFrom, type Structure } from "./schematic";
import { KIT, assertBuilt, assertClickedAsAPlayer, data, giveFor, runBuild, type Run } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;

before(async () => {
  site = await openSite("WaterTestBot");
});

after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});

beforeEach(async () => {
  await site.reset();
});

/** A structure that names only these cells; every other cell of its box is left as it is (a planner's package). */
function only(size: Vec3Like, map: Record<string, string>): Structure {
  return structureFrom(size, data.dataVersion, (x, y, z) => (map[`${x},${y},${z}`] ? parseBlockState(map[`${x},${y},${z}`]) : UNSEEN));
}

const fill = (a: Vec3Like, b: Vec3Like, block: string): Promise<string> => site.cmd(`execute in minecraft:overworld run fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${block}`);
const setblock = (p: Vec3Like, block: string): Promise<string> => site.cmd(`execute in minecraft:overworld run setblock ${p.x} ${p.y} ${p.z} ${block}`);
const name = (p: Vec3Like): string => site.bot.blockAt(new Vec3(p.x, p.y, p.z))?.name ?? "unloaded";
const settle = (ms = 2000): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A plateau of stone six high over the site's floor: its top at dy 5, walked at dy 6. */
async function plateau(): Promise<void> {
  await fill(site.at(-12, 0, -12), site.at(12, 5, 12), "minecraft:stone");
}

/**
 * A basin cut into the plateau from `a` to `b`, water from dy 1 to its brim at dy 5: level with the
 * plateau's top, as a lake is with its shore. (A bank a block above the water is no way out for the
 * swim's plan, which has no step out of the water up two: the pathfinder digs one, see w5c.md.)
 */
async function basin(a: { x: number; z: number }, b: { x: number; z: number }): Promise<void> {
  await fill(site.at(a.x, 1, a.z), site.at(b.x, 5, b.z), "minecraft:water");
}

function counts(run: Run): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of run.events) out[String(e.type)] = (out[String(e.type)] ?? 0) + 1;
  return out;
}

describe("the hands in water, and the way put back (w5c)", () => {
  test("a lake: seagrass dug off its bed, dirt on its bed four deep and at a shallow edge, from spots in the water", async () => {
    await plateau();
    await basin({ x: -6, z: -6 }, { x: 2, z: 2 });
    // A shelf at the lake's east side: water one deep over it, where the bot wades.
    await fill(site.at(0, 1, -6), site.at(2, 4, 2), "minecraft:stone");
    await setblock(site.at(-5, 1, -5), "minecraft:seagrass");
    await setblock(site.at(-3, 1, -1), "minecraft:seagrass");
    await setblock(site.at(-4, 1, -3), "minecraft:tall_seagrass[half=lower]");
    await setblock(site.at(-4, 2, -3), "minecraft:tall_seagrass[half=upper]");
    await settle();
    const origin = site.at(-6, 0, -6);
    const structure = only({ x: 9, y: 6, z: 9 }, {
      "1,1,1": "water[level=0]",
      "3,1,5": "water[level=0]",
      "2,1,3": "water[level=0]",
      "2,2,3": "water[level=0]",
      // On the bed, five deep: the eyes in water there.
      "4,1,6": "dirt",
      // In the water one deep over the shelf, at the shore: wading.
      "7,5,7": "dirt"
    });
    const lakeWater = (): number => {
      let n = 0;
      for (let x = -6; x <= 2; x++) for (let y = 1; y <= 5; y++) for (let z = -6; z <= 2; z++) if (["water", "seagrass", "tall_seagrass"].includes(name(site.at(x, y, z)))) n++;
      return n;
    };
    const waterBefore = lakeWater();
    await site.cmd(`execute in minecraft:overworld run tp {bot} ${site.at(8, 6, 8).x + 0.5} ${site.at(8, 6, 8).y} ${site.at(8, 6, 8).z + 0.5}`);
    await settle(1500);
    await giveFor(site, structure, origin, { dirt: 8 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 10 * 60_000 });
    console.log(`lake: ${JSON.stringify(counts(r))}, lowest health ${r.lowestHealth}`);
    assertBuilt(site, structure, origin, r);
    assertClickedAsAPlayer(r);
    assert.equal(r.died, false, "the bot did not die");
    assert.equal(r.events.filter((e) => e.type === "drained").length, 0, "no cell of the lake drained");
    assert.equal(r.events.filter((e) => e.type === "dig_refused").length, 0, "no dig refused");
    // The two cells filled are the lake's only change: its water otherwise as it was.
    assert.equal(lakeWater(), waterBefore - 2, "the lake's water as before but for the two filled cells");
    assert.equal(r.report.putBack?.left ?? 0, 0, "whatever was dug for the way, put back");
  });

  test("a pond beyond a ridge, the bot on the bed of the lake beside it: there over the ridge, and no tunnel", async () => {
    await plateau();
    await basin({ x: -10, z: -4 }, { x: -4, z: 4 });
    await basin({ x: 0, z: -3 }, { x: 5, z: 3 });
    await setblock(site.at(2, 1, 0), "minecraft:seagrass");
    await setblock(site.at(4, 1, 2), "minecraft:seagrass");
    await settle();
    const origin = site.at(0, 0, -3);
    const structure = only({ x: 6, y: 6, z: 7 }, { "2,1,3": "water[level=0]", "4,1,5": "water[level=0]" });
    // On the lake's bed, as in run 5.
    await site.cmd(`execute in minecraft:overworld run tp {bot} ${site.at(-7, 1, 0).x + 0.5} ${site.at(-7, 1, 0).y} ${site.at(-7, 1, 0).z + 0.5}`);
    await settle(1500);
    await site.give({ ...KIT, dirt: 8 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 10 * 60_000 });
    console.log(`pond: ${JSON.stringify(counts(r))}, lowest health ${r.lowestHealth}`);
    assertBuilt(site, structure, origin, r);
    assert.equal(r.died, false, "the bot did not die");
    const ridge: string[] = [];
    for (let x = -3; x <= -1; x++) for (let y = 1; y <= 5; y++) for (let z = -4; z <= 4; z++) if (name(site.at(x, y, z)) !== "stone") ridge.push(`${x},${y},${z}: ${name(site.at(x, y, z))}`);
    assert.deepEqual(ridge, [], "the ridge between the two waters whole: no tunnel through it");
    assert.equal(r.events.filter((e) => e.type === "dug_on_the_way").length - (r.report.putBack?.put ?? 0), 0, "nothing dug that was not put back");
  });

  test("w2d: a seagrass dug while the bot's own dig timer runs late, as under load: the water the server leaves is seen, not poured into", async () => {
    // w2c: 1 of 3 with all eight servers testing at once, twice "a pour into a dug seagrass's cell
    // left air". Mineflayer's dig sets the cell to air in the bot's world when its own timer runs
    // out; the server breaks a seagrass at once and sends its water first. Here the timer runs late
    // on purpose (400 ms, as a busy event loop makes it), so the race goes the bad way every time.
    await plateau();
    // A pond one deep in the plateau's top, a seagrass in its middle that the structure wants water in.
    await fill(site.at(-1, 5, -1), site.at(1, 5, 1), "minecraft:water");
    await setblock(site.at(0, 5, 0), "minecraft:seagrass");
    await settle();
    const origin = site.at(-1, 0, -1);
    const structure = only({ x: 3, y: 6, z: 3 }, { "1,5,1": "water[level=0]" });
    await site.cmd(`execute in minecraft:overworld run tp {bot} ${site.at(3, 6, 0).x + 0.5} ${site.at(3, 6, 0).y} ${site.at(3, 6, 0).z + 0.5}`);
    await settle(1500);
    await site.give({ ...KIT, dirt: 8 });
    const bot = site.bot as unknown as { digTime: (block: { name: string }) => number };
    const digTime = bot.digTime;
    bot.digTime = (block) => (block.name === "seagrass" ? Math.max(400, digTime(block)) : digTime(block));
    let r: Run;
    try {
      r = await runBuild(site, structure, origin, { timeoutMs: 5 * 60_000 });
    } finally {
      bot.digTime = digTime;
    }
    console.log(`late dig: ${JSON.stringify(counts(r))}`);
    assertBuilt(site, structure, origin, r);
    const pours = r.events.filter((e) => e.type === "poured");
    assert.deepEqual(pours.map((e) => e.by), ["the plant dug, its water left"], `poured: ${JSON.stringify(pours)}`);
    assert.ok(r.events.some((e) => e.type === "dig_resynced"), "the bot's world set back to the server's water");
  });

  test("walled in a room the package leaves as it is: dug free, the build done, and the room's wall put back", async () => {
    // A closed room of stone in the build's box, the bot inside; the package names only three
    // cells outside it, so no pass of the build puts the wall back (w5c: its diff skips the room).
    await fill(site.at(-2, 0, -2), site.at(2, 3, 2), "minecraft:stone hollow");
    await settle();
    await site.cmd(`execute in minecraft:overworld run tp {bot} ${site.at(0, 1, 0).x + 0.5} ${site.at(0, 1, 0).y} ${site.at(0, 1, 0).z + 0.5}`);
    await settle(1500);
    const origin = site.at(-2, 0, -2);
    const structure = only({ x: 9, y: 4, z: 5 }, { "6,0,2": "cobblestone", "7,0,2": "cobblestone", "8,0,2": "cobblestone" });
    await giveFor(site, structure, origin, { dirt: 16 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 10 * 60_000 });
    console.log(`room: ${JSON.stringify(counts(r))}; put back ${JSON.stringify(r.report.putBack)}`);
    assertBuilt(site, structure, origin, r);
    assertClickedAsAPlayer(r);
    assert.ok(r.events.some((e) => e.type === "escaped"), "it dug itself free");
    const dug = r.events.filter((e) => e.type === "dug_on_the_way");
    assert.ok(dug.length >= 1, "what it dug was noted");
    assert.equal(r.report.putBack?.put, dug.length, "every block dug for the way put back");
    const holes: string[] = [];
    for (let x = -2; x <= 2; x++) {
      for (let y = 0; y <= 3; y++) {
        for (let z = -2; z <= 2; z++) {
          const wall = x === -2 || x === 2 || y === 0 || y === 3 || z === -2 || z === 2;
          // Stone dug with a pickaxe gives cobblestone, and goes back as that.
          if (wall && !["stone", "cobblestone"].includes(name(site.at(x, y, z)))) holes.push(`${x},${y},${z}: ${name(site.at(x, y, z))}`);
        }
      }
    }
    assert.deepEqual(holes, [], "the room's wall whole again");
  });
});
