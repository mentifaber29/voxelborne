// 13k: through a basalt delta and out of it. The owner (2026-11-28, translated): "make sure my new search
// handles a basalt delta well too: that is where the agent always has the most trouble getting through; although it can walk
// through the delta without trouble, building blocks and jumping, it keeps walking in a circle there. With the new search,
// so, simply walk through", and: "it has just died because it had to fight cubes in the delta. Do not fix that, but in
// future it should simply go out through the basalt delta and not stay in it, since then it is only a matter of time until
// it dies by cubes."
// z12i-s8 (snap-09d23ace, the line's old search): in the Nether from 58.3 min, the search in a basalt delta from about 64 to
// 110.7 min, its last 30 minutes in x 123..281, z 2154..2321 at y 36 to 41; 105 programs, the reflexes cut them 68 times
// (fight_cubes 40, off_magma 11, fight_shooters 8, defend 5, out_of_fire 4); dead at 112.6 min at (161, 29, 2241) in lava
// fleeing a magma cube.
// Here, from a place in a delta of the pool's seed (the world as generated; on the run's own server what it dug is there):
// the run's kit at the delta's start, the reflexes on, mc.findFortress({ maxSeconds: 110 }) again at once after each cut (as
// the model's next turn) for DELTA13K_SECONDS (600). Measured: the farthest from the start, the 16-by-16 cells walked, the
// seconds in the delta (every 2 s, the solid blocks within 4 of the feet: half or more basalt, blackstone or magma), when the
// bot was out of it for good (the first sample of an out stretch that lasted to the end or 120 s), the cuts by reflex, the
// lowest health, a death. The same file on the line's tree (it uses nothing of 13k's).
// DELTA13K_STARTS ("x,y,z;..."), DELTA13K_LABEL, DELTA13K_OUT (a directory for the trails). One DELTA13K line per start.
// Run with: npx tsx tools/coordinator/lockrun.ts 8 13k -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/deltaRun13k.itest.ts
import fs from "node:fs";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import type { ProgramResult } from "./body";
import { forgetSearch } from "./fortressSearch";
import { forgetFortressSightings } from "./fortressSight";
import { OPEN, VANILLA, setPerception } from "./perception";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const SECONDS = Number(process.env.DELTA13K_SECONDS ?? 600);
const LABEL = process.env.DELTA13K_LABEL ?? "tree";
const OUT = process.env.DELTA13K_OUT ?? "";
/** z12i-s8's circle (108 to 109 min at (165, 35, 2217)); z11j-s4's arrival (12o's real case); z11w-s6's death place (12y). */
const STARTS = (process.env.DELTA13K_STARTS ?? "165,35,2217;192,50,-1062;1583,64,490").split(";").filter(Boolean).map((s) => {
  const [x, y, z] = s.split(",").map(Number);
  return { x, y, z };
});
const DELTA_BLOCKS = new Set(["basalt", "polished_basalt", "smooth_basalt", "blackstone", "magma_block"]);

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const cellOf = (x: number, z: number): string => `${Math.floor(x / 16)},${Math.floor(z / 16)}`;

before(async () => {
  arena = await openArena("Delta13kBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await nether("forceload remove all").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
});

/** z12i-s8's kit at the delta's start (64.4 min): the Nether set worn, the shield, a stone sword, stone pickaxes, the blocks and the food it carried. */
async function runKit(): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("stone_sword");
  await h.give("shield");
  await h.give("stone_pickaxe", 4);
  await h.give("cobblestone", 34);
  await h.give("netherrack", 10);
  await h.give("gravel", 16);
  await h.give("cooked_porkchop", 19);
  await h.give("cooked_mutton", 26);
  await h.give("oak_log", 10);
  await h.give("oak_boat");
  await h.give("water_bucket");
  await h.give("bow");
  await h.give("arrow", 7);
  await h.give("flint_and_steel");
  await h.give("iron_helmet");
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield in the off hand", 8000);
}

/** In a delta: half or more of the solid blocks within 4 of the feet are basalt, blackstone or magma (20 solid at least). */
function inDelta(bot: Arena["bot"]): boolean {
  const f = bot.entity.position.floored();
  let solid = 0;
  let delta = 0;
  for (let dx = -4; dx <= 4; dx++) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dz = -4; dz <= 4; dz++) {
        const b = bot.blockAt(f.offset(dx, dy, dz));
        if (!b || b.boundingBox !== "block") continue;
        solid++;
        if (DELTA_BLOCKS.has(b.name)) delta++;
      }
    }
  }
  return solid >= 20 && delta * 2 >= solid;
}

describe("13k: through a basalt delta and out of it", () => {
  const lines: string[] = [];
  after(() => {
    for (const l of lines) console.log(l);
  });
  for (const start of STARTS) {
    test(`from ${start.x},${start.y},${start.z}: ${SECONDS} s of findFortress, the reflexes on, again after each cut (${LABEL})`, { timeout: (SECONDS + 300) * 1000 }, async () => {
      await arena.reset();
      setPerception(arena.bot, VANILLA);
      await nether(`forceload add ${start.x - 32} ${start.z - 32} ${start.x + 32} ${start.z + 32}`);
      await sleep(3000);
      await nether(`fill ${start.x} ${start.y} ${start.z} ${start.x} ${start.y + 1} ${start.z} minecraft:air`);
      await nether(`setblock ${start.x} ${start.y - 1} ${start.z} minecraft:basalt keep`);
      await nether(`tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 90 0`);
      const bot = arena.bot;
      await eventually(() => String(bot.game.dimension).includes("nether") && Math.hypot(bot.entity.position.x - start.x - 0.5, bot.entity.position.z - start.z - 0.5) < 1.5 && bot.entity.onGround, `in the Nether at ${start.x},${start.y},${start.z}`, 30000);
      await runKit();
      await nether("forceload remove all");
      forgetSearch(bot);
      forgetFortressSightings(bot);
      await sleep(1500);
      const from = bot.entity.position.clone();
      const t0 = Date.now();
      const cells = new Set<string>([cellOf(from.x, from.z)]);
      let farthest = 0;
      const atMinute: number[] = [];
      const samples: boolean[] = [];
      const sampler = setInterval(() => {
        if (!bot.entity || bot.health <= 0) return;
        const p = bot.entity.position;
        farthest = Math.max(farthest, Math.hypot(p.x - from.x, p.z - from.z));
        cells.add(cellOf(p.x, p.z));
        const minute = Math.floor((Date.now() - t0) / 60_000);
        if (atMinute.length <= minute) atMinute.push(Math.round(Math.hypot(p.x - from.x, p.z - from.z)));
        samples.push(inDelta(bot));
      }, 2000);
      const trail: string[] = [];
      const onTrail = (line: unknown): void => void trail.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${String(line)}`);
      const reactions = new Map<string, number>();
      const onReaction = (d: { name: string }): void => void reactions.set(d.name, (reactions.get(d.name) ?? 0) + 1);
      let lowest = bot.health;
      let died: number | null = null;
      const onDeath = (): void => {
        died ??= Math.round((Date.now() - t0) / 1000);
      };
      const watch = setInterval(() => {
        lowest = Math.min(lowest, bot.health);
      }, 100);
      bot.on("fortress_search" as never, onTrail as never);
      bot.on("reaction_start" as never, onReaction as never);
      bot.on("death", onDeath);
      const cuts: string[] = [];
      let programs = 0;
      let last: ProgramResult | null = null;
      try {
        arena.body.reflexes.start();
        const until = t0 + SECONDS * 1000;
        while (Date.now() < until && bot.health > 0 && died === null) {
          programs += 1;
          const left = Math.max(20, Math.round((until - Date.now()) / 1000));
          last = await arena.body.runProgram(`return await mc.findFortress({ maxSeconds: ${Math.min(110, left)} });`, { timeoutMs: Math.min(110, left) * 1000 + 15000, standstill: false });
          if (last.status === "interrupted") cuts.push(String(last.error?.message ?? "").replace(/^the program was interrupted: /, "").replace(/^reflex /, "").replace(/:.*$/, "").slice(0, 40));
          if (last.status === "ok" && (last.value as { found?: boolean } | undefined)?.found) break;
          await sleep(1500);
        }
      } finally {
        clearInterval(sampler);
        clearInterval(watch);
        bot.removeListener("fortress_search" as never, onTrail as never);
        bot.removeListener("reaction_start" as never, onReaction as never);
        bot.removeListener("death", onDeath);
        arena.body.interrupt("the drill's end");
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        setPerception(bot, OPEN);
      }
      // Out for good: the first sample of the stretch out of the delta that lasted to the end, or 60 samples (120 s).
      let outAt: number | null = null;
      for (let i = 0; i < samples.length; i++) {
        if (samples[i]) continue;
        let j = i;
        while (j < samples.length && !samples[j]) j++;
        if (j === samples.length || j - i >= 60) {
          outAt = i * 2;
          break;
        }
        i = j;
      }
      const byCut = new Map<string, number>();
      for (const c of cuts) byCut.set(c, (byCut.get(c) ?? 0) + 1);
      const value = last?.value as { found?: boolean; at?: { x: number; y: number; z: number } } | undefined;
      const p = bot.entity?.position ?? from;
      const record = {
        label: LABEL,
        start,
        seconds: Math.round((Date.now() - t0) / 1000),
        found: value?.found ? value.at : null,
        died,
        lowest: Math.round(lowest * 10) / 10,
        farthest: Math.round(farthest),
        end: Math.round(Math.hypot(p.x - from.x, p.z - from.z)),
        cells: cells.size,
        offByMinute: atMinute,
        deltaSeconds: samples.filter(Boolean).length * 2,
        deltaShareByMinute: Array.from({ length: Math.ceil(samples.length / 30) }, (_, m) => {
          const part = samples.slice(m * 30, m * 30 + 30);
          return Math.round((100 * part.filter(Boolean).length) / Math.max(1, part.length));
        }),
        outForGoodAt: outAt,
        outAtEnd: samples.length > 0 ? !samples[samples.length - 1] : null,
        programs,
        cuts: Object.fromEntries(byCut),
        reactions: Object.fromEntries(reactions),
        turns: trail.filter((l) => / turns after /.test(l)).length,
        backs: trail.filter((l) => /to the area R /.test(l)).length,
        runs: trail.filter((l) => /a straight run /.test(l)).length,
        runEnds: trail.filter((l) => /the straight run .* ends after/.test(l)).length,
        hopsNowhere: trail.filter((l) => /got nowhere/.test(l)).length,
        deltaRounds: trail.filter((l) => /in a basalt delta/.test(l)).length,
        legsAgain: trail.filter((l) => /legs again/.test(l)).length
      };
      const line = `DELTA13K ${JSON.stringify(record)}`;
      lines.push(line);
      console.log(line);
      if (OUT) {
        fs.mkdirSync(OUT, { recursive: true });
        fs.writeFileSync(path.join(OUT, `delta-${LABEL}_${start.x}_${start.z}.trail.txt`), `${line}\n${trail.join("\n")}\n`);
      }
    });
  }
});
