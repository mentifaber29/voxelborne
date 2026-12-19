// ruin1 (docs/phases/ruin1.md): a monument read from its counted blocks, and an ocean ruin taken for neither a monument nor a
// stronghold, on the server: the tests' world's monument (mon1's) and ocean ruins as the game makes them.
// 1. monument: the bot over mon1's monument (3936, 11456) at y 130, as mon1's facts stood it. Its blocks counted chunk by chunk
//    from the client's sections, cell by cell; monumentNear's box with the count (fix) against every section whose palette
//    holds one (line, RUIN1_COUNT's knob off): the same.
// 2. ruins: `place structure minecraft:ocean_ruin_cold` (the harness's command) at chunks of the sea south of e3's stronghold
//    and west of the monument, out of both one's reach, until RUIN1_RUINS (3) ruins with a monument's block are made. At each
//    ruin: its monument blocks and its stone bricks at y 40 or lower counted; monumentNear and zoneNear round it, line and fix;
//    the stronghold watcher's look (lookForStronghold, the watcher stopped) from a barrier over it at the sea's top, as
//    tobycm7-18 swam, in the vanilla and the open profile, line (RUIN1_WET's knob off) and fix.
// 3. stronghold: the seed's stronghold under the sea (12e's, z11f-s5r2's place (3679.5, -14, 11376.4) cleared, as 12e's
//    inRock does): the watcher's look from there in both profiles, line and fix, and its bricks within 24 wet or dry.
// It changes the world (the ruins stay): run it on a server of its own, never before mon1's or 12e's tests in one run.
// Run: npm run test:file -- src/body/monumentRuin1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { parseLocate } from "../eval/setup";
import { MONUMENT_LEAST, monumentKnobs, monumentNear, zoneNear } from "./monument";
import { OPEN, VANILLA } from "./perception";
import { forgetStrongholdSightings, lookForStronghold, stopWatchingStrongholds, strongholdSign, strongholdSightKnobs, wetAt } from "./strongholdSight";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const RUINS = Number(process.env.RUIN1_RUINS ?? 3);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const say = (t: { diagnostic(s: string): void }, line: string): void => {
  t.diagnostic(line);
  console.log(line);
};

before(async () => {
  arena = await openArena("RuinBot");
  stopWatchingStrongholds(arena.bot);
});

after(async () => {
  monumentKnobs.count = true;
  strongholdSightKnobs.wet = true;
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const E3 = { x: 3680, z: 11376 };
const MONUMENT_NAMES = ["prismarine", "prismarine_bricks", "dark_prismarine", "sea_lantern"];
const BRICKS = ["stone_bricks", "mossy_stone_bricks", "cracked_stone_bricks", "chiseled_stone_bricks", "stone_brick_stairs"];

/** Loads the area round a point and stands the bot on a barrier block at `y - 1` there. */
async function standAt(x: number, z: number, y: number): Promise<void> {
  await ow(`forceload add ${x - 64} ${z - 64} ${x + 64} ${z + 64}`);
  await sleep(3000);
  await ow(`setblock ${x} ${y - 1} ${z} minecraft:barrier`);
  await ow(`tp ${arena.bot.username} ${x + 0.5} ${y} ${z + 0.5}`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(x + 0.5, y, z + 0.5)) < 1, "at the stand", 20000);
  await sleep(6000);
}

type Column = { sections: Array<{ data?: { get?(i: number): number; value?: number; palette?: number[] }; palette?: number[] } | null> };

/** Every chunk within `r` chunks of (x, z): the cells holding one of `names`, counted cell by cell (no cap), by chunk. */
function countBy(bot: Bot, x: number, z: number, r: number, names: string[], maxY = 320): Map<string, number> {
  const states = new Set<number>();
  for (const n of names) {
    const b = bot.registry.blocksByName[n];
    for (let s = b.minStateId!; s <= b.maxStateId!; s++) states.add(s);
  }
  const world = bot.world as unknown as { getColumn(cx: number, cz: number): Column | null };
  const out = new Map<string, number>();
  for (let cx = Math.floor(x / 16) - r; cx <= Math.floor(x / 16) + r; cx++) {
    for (let cz = Math.floor(z / 16) - r; cz <= Math.floor(z / 16) + r; cz++) {
      const col = world.getColumn(cx, cz);
      let n = 0;
      col?.sections.forEach((s, i) => {
        if (!s?.data?.get) return;
        const pal = s.palette ?? s.data.palette;
        if (Array.isArray(pal) && !pal.some((p) => states.has(p))) return;
        if (!Array.isArray(pal) && typeof s.data.value === "number" && !states.has(s.data.value)) return;
        for (let c = 0; c < 4096; c++) if (-64 + i * 16 + (c >> 8) <= maxY && states.has(s.data.get(c))) n++;
      });
      if (n > 0) out.set(`${cx},${cz}`, n);
    }
  }
  return out;
}

const sum = (m: Map<string, number>): number => [...m.values()].reduce((a, b) => a + b, 0);

test("ruin1 monument: mon1's monument counted chunk by chunk; its box with the count the same as without", async (t) => {
  const mon = parseLocate(await arena.cmd(`execute in minecraft:overworld positioned ${E3.x} 64 ${E3.z} run locate structure minecraft:monument`));
  assert.ok(mon);
  await standAt(mon.x, mon.z, 130);
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  const counts = countBy(bot, mon.x, mon.z, 6, MONUMENT_NAMES);
  const sorted = [...counts.entries()].sort((a, b) => a[1] - b[1]);
  say(t, `RUIN1 monument at (${mon.x}, ${mon.z}): ${counts.size} chunks hold its blocks, ${sum(counts)} in all; the fewest in a chunk ${sorted.slice(0, 4).map(([k, n]) => `${k}: ${n}`).join(", ")}; the most ${sorted.at(-1)?.join(": ")}`);
  const center = { x: mon.x, y: 62, z: mon.z };
  monumentKnobs.count = false;
  const line = monumentNear(bot, center, 96);
  monumentKnobs.count = true;
  const fix = monumentNear(bot, center, 96);
  say(t, `RUIN1 monument box: line ${JSON.stringify(line?.blocks)}, fix ${JSON.stringify(fix?.blocks)}`);
  assert.ok(fix?.blocks, "a monument with the count");
  assert.deepEqual(fix.blocks, line?.blocks);
  assert.ok(sum(counts) >= 20 * MONUMENT_LEAST, `thousands of blocks: ${sum(counts)}`);
});

test("ruin1 stronghold: the seed's stronghold under the sea seen from inside it, both profiles; its bricks wet or dry", async (t) => {
  const bot = arena.bot;
  const at = { x: 3679.5, y: -14, z: 11376.4 };
  await ow(`forceload add ${E3.x - 64} ${E3.z - 64} ${E3.x + 64} ${E3.z + 64}`);
  await ow(`tp {bot} ${at.x} ${at.y + 30} ${at.z}`);
  await sleep(3000);
  await ow(`setblock ${Math.floor(at.x)} ${at.y} ${Math.floor(at.z)} minecraft:air`);
  await ow(`setblock ${Math.floor(at.x)} ${at.y + 1} ${Math.floor(at.z)} minecraft:air`);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - at.x, bot.entity.position.z - at.z) < 1 && Math.abs(bot.entity.position.y - at.y) < 1.5, "in the stronghold", 20000);
  await sleep(6000);
  // Its bricks within 24 (at y 40 or lower): wet or dry by the fix's rule.
  const names = new Set(BRICKS);
  let dry = 0;
  let wet = 0;
  for (let x = Math.floor(at.x) - 24; x <= Math.floor(at.x) + 24; x++) {
    for (let z = Math.floor(at.z) - 24; z <= Math.floor(at.z) + 24; z++) {
      for (let y = -40; y <= 0; y++) {
        const b = bot.blockAt(new Vec3(x, y, z));
        if (!b || !names.has(b.name)) continue;
        if (strongholdSign(b.name, y, wetAt((p) => bot.blockAt(p), { x, y, z }))) dry++;
        else wet++;
      }
    }
  }
  const looks: string[] = [];
  const fix: Record<string, boolean> = {};
  for (const arm of ["line", "fix"] as const) {
    strongholdSightKnobs.wet = arm === "fix";
    for (const [name, profile] of [["vanilla", VANILLA], ["open", OPEN]] as const) {
      forgetStrongholdSightings(bot);
      const s = lookForStronghold(bot, profile);
      looks.push(`${arm} ${name}: ${s ? `${s.block} at (${s.at.x}, ${s.at.y}, ${s.at.z})` : "none"}`);
      if (arm === "fix") fix[name] = !!s;
    }
  }
  strongholdSightKnobs.wet = true;
  forgetStrongholdSightings(bot);
  say(t, `RUIN1 stronghold from (${at.x}, ${at.y}, ${at.z}): its bricks within 24 ${dry} dry, ${wet} wet; looks: ${looks.join("; ")}`);
  assert.ok(fix.vanilla && fix.open, "seen in both profiles");
});

test("ruin1 ruins: ocean ruins as the game makes them are no monument and no stronghold (fix); the line's reads", async (t) => {
  const bot = arena.bot;
  let made = 0;
  let tried = 0;
  const lines: string[] = [];
  for (const z of [11568, 11616, 11664, 11712, 11760]) {
    for (const x of [3664, 3712, 3760]) {
      if (made >= RUINS) break;
      await standAt(x, z, 130);
      const top = bot.blockAt(new Vec3(x, 62, z))?.name;
      if (top !== "water") {
        say(t, `RUIN1 (${x}, ${z}): no sea (${top}), skipped`);
        continue;
      }
      tried++;
      const placed = await ow(`place structure minecraft:ocean_ruin_cold ${x} 62 ${z}`);
      await sleep(4000);
      const mon = countBy(bot, x, z, 2, MONUMENT_NAMES);
      const low = countBy(bot, x, z, 2, BRICKS, 40);
      const all = countBy(bot, x, z, 2, BRICKS);
      const head = `RUIN1 ruin at (${x}, ${z}): ${placed.trim().slice(0, 80)}; ${sum(mon)} monument blocks in ${mon.size} chunks, ${sum(all)} bricks, ${sum(low)} at y 40 or lower`;
      if (sum(all) === 0) {
        say(t, `${head}: no ruin here`);
        continue;
      }
      // The monument's read round it.
      const center = { x, y: 62, z };
      monumentKnobs.count = false;
      const lineSeen = monumentNear(bot, center, 96);
      const lineZone = zoneNear(bot, center);
      monumentKnobs.count = true;
      const fixSeen = monumentNear(bot, center, 96);
      const fixZone = zoneNear(bot, center);
      // The watcher's look from the sea's top over it.
      await ow(`setblock ${x} 61 ${z} minecraft:barrier`);
      await ow(`tp ${bot.username} ${x + 0.5} 62 ${z + 0.5}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(x + 0.5, 62, z + 0.5)) < 1, "over the ruin", 20000);
      await sleep(4000);
      const looks: string[] = [];
      let fixSighting = false;
      for (const arm of ["line", "fix"] as const) {
        strongholdSightKnobs.wet = arm === "fix";
        for (const [name, profile] of [["vanilla", VANILLA], ["open", OPEN]] as const) {
          forgetStrongholdSightings(bot);
          const s = lookForStronghold(bot, profile);
          looks.push(`${arm} ${name}: ${s ? `${s.block} at (${s.at.x}, ${s.at.y}, ${s.at.z})` : "none"}`);
          if (arm === "fix" && s) fixSighting = true;
        }
      }
      strongholdSightKnobs.wet = true;
      forgetStrongholdSightings(bot);
      const line = `${head}; monument line ${JSON.stringify(lineSeen?.blocks ?? null)} zone ${JSON.stringify(lineZone)}, fix ${JSON.stringify(fixSeen?.blocks ?? null)} zone ${JSON.stringify(fixZone)}; stronghold looks: ${looks.join("; ")}`;
      lines.push(line);
      say(t, line);
      assert.equal(fixSeen?.blocks ?? null, null, "no monument's blocks with the count");
      assert.equal(fixZone, null, "no zone");
      assert.equal(fixSighting, false, "no stronghold seen");
      if (sum(mon) > 0) made++;
    }
  }
  say(t, `RUIN1 ruins: ${tried} placed in the sea, ${made} with a monument's block`);
  assert.ok(made >= 1, "at least one ruin with a monument's block");
});
