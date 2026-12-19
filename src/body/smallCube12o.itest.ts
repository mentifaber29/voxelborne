// Round 12o on the server (docs/phases/12o.md): z11j-s4's 80 minutes in a basalt delta full of magma cubes (the reflexes cut
// the programs 31 times for cubes, 10 of them a small one; twice out of the Nether "for a safer entry"). The owner's word: the
// smallest magma cubes let be (they do no harm, he thought: measured here), medium and big ones fought in melee; walk out of a
// dangerous area, do not go back.
// Cases (SMALL12O_CASE, a comma list, all by default; SMALL12O_REPS the reps of walk and delta, default 2):
//   measure  a cube of each size (small 1, medium 2, big 4) 2 off the bot standing still, the reflexes off, 12 s, in full iron
//            and bare: each blow's damage (the health before and after) and push (the bot's way in the 0.6 s after it, the
//            server's velocity for it). One MEASURE line a size and kit.
//   walk     the run's kit, the reflexes on, 4 small cubes and 1 medium about; a program walking back and forth across the
//            arena (as the model's walks), run again at once each time it is cut, 60 s: the programs cut and by what, the
//            reactions, the cubes left by size, the cubes' blows, the swats, the lowest health, the way walked.
//   real     z11j-s4's own arrival, (192.5, 50, -1061.5) in the Nether of the pool's seed (the same world as generated; the
//            run's portal and changes not there), the run's kit, findFortress run again at once after each cut, 420 s at most:
//            found or not (the run found nether bricks at (393, 57, -1078), 200 east, 77 minutes after its first arrival),
//            the time, the cuts, the reactions, the cubes, the health, the first leg, the delta's words.
//   delta    a basalt delta built in the Nether (basalt and blackstone floors, magma blocks, lava pools, 5 small and 2 medium
//            cubes about the start, and what spawns), wide to the north and south, a netherrack passage out of it east, nether
//            bricks at its far end 190 off; findFortress run again at once each time it is cut (as the model does), 300 s at most: found or
//            not, the time, the calls and their cuts, the reactions, the cubes killed by size, the lowest health, the first
//            leg's way, the delta's words in the trail.
// The same file runs on the line's tree for the A/B (it uses nothing new). SMALL12O_ASSERT=0 only measures.
// Needs a running server (MC_SERVER=n, under lockrun).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import type { ProgramResult } from "./body";
import { watchHits, stopHits } from "../eval/hits";
import { parseCount } from "../eval/gameFacts";
import { forgetSearch } from "./fortressSearch";
import { forgetFortressSightings } from "./fortressSight";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { ironReserveKnobs } from "./ironReserve";

// 14s3: their kits carry no iron; they pin their rounds' cases, not the gate's reserve (netherGate14s3.itest.ts's).
ironReserveKnobs.gate = false;

const ONLY = (process.env.SMALL12O_CASE ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.SMALL12O_REPS ?? 2);
const CHECK = process.env.SMALL12O_ASSERT !== "0";
const TREE = process.env.SMALL12O_TREE ?? "fix";
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("SmallCubeBot");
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

/** The arena's box, for the server's counts. */
function box(): string {
  const lo = arena.at(-13, -2, -13);
  return `x=${lo.x},y=${lo.y},z=${lo.z},dx=26,dy=12,dz=26`;
}

/** Magma cubes alive in a selector's area by the game's size (Size 0 small, 1 medium, 3 big), by the server's count. */
async function cubesBySize(where: string, dim = "overworld"): Promise<{ small: number; medium: number; big: number }> {
  const count = async (size: number): Promise<number> => parseCount(await arena.cmd(`execute in minecraft:${dim} if entity @e[type=minecraft:magma_cube,${where},nbt={Size:${size}}]`));
  return { small: await count(0), medium: await count(1), big: await count(3) };
}

async function clearCubes(where = box(), dim = "overworld"): Promise<void> {
  for (let i = 0; i < 6; i++) {
    const left = await cubesBySize(where, dim);
    if (left.small + left.medium + left.big === 0) return;
    await arena.cmd(`execute in minecraft:${dim} run kill @e[type=minecraft:magma_cube,${where}]`);
    await sleep(1600);
  }
}

/** A magma cube at `dx, dz` from the arena's centre (the bot's spot): `size` the game's (big 4, medium 2, small 1). */
async function cube(dx: number, dz: number, size: 1 | 2 | 4): Promise<void> {
  const at = arena.at(dx, 0, dz);
  await h.run(`summon minecraft:magma_cube ${at.x + 0.5} ${at.y} ${at.z + 0.5} {Size:${size - 1},PersistenceRequired:1b}`);
}

const SIZE_NAME = { 1: "small", 2: "medium", 4: "big" } as const;

if (want("measure")) {
  for (const kit of ["iron", "bare"] as const) {
    for (const size of [1, 2, 4] as const) {
      test(`measure: a ${SIZE_NAME[size]} magma cube's blow on the bot standing, ${kit === "iron" ? "in full iron" : "bare"} (easy): damage and push`, { timeout: 120000 }, async () => {
        await arena.reset();
        await clearCubes();
        if (kit === "iron") {
          await h.wearIron();
          await eventually(() => [5, 6, 7, 8].every((s) => !!arena.bot.inventory.slots[s]), "the iron worn", 8000);
        }
        const bot = arena.bot;
        const difficulty = /is (\w+)/.exec(await arena.cmd("difficulty"))?.[1] ?? "?";
        const blows: Array<{ before: number; after: number; healed: boolean; push?: number; v?: number }> = [];
        let lastV = 0;
        let lastVAt = 0;
        const onVelocity = (p: { entityId: number; velocityX?: number; velocityZ?: number; velocity?: { x: number; z: number } }): void => {
          if (!bot.entity || p.entityId !== bot.entity.id) return;
          const vx = p.velocity?.x ?? p.velocityX ?? 0;
          const vz = p.velocity?.z ?? p.velocityZ ?? 0;
          lastV = Math.hypot(vx, vz) / 8000;
          lastVAt = Date.now();
        };
        bot._client.on("entity_velocity", onVelocity as never);
        let healedAt = 0;
        watchHits(bot, (type, data) => {
          if (type !== "hurt" || !data || (data.cause as { name?: string } | null)?.name !== "magma_cube") return;
          const health = data.health as number[];
          const blow = { before: health[0], after: health[1], healed: Date.now() - healedAt < 1500 };
          blows.push(blow);
          const at = bot.entity.position.clone();
          const t = Date.now();
          setTimeout(() => {
            (blow as { push?: number }).push = r2(Math.hypot(bot.entity.position.x - at.x, bot.entity.position.z - at.z));
            if (lastVAt >= t - 400) (blow as { v?: number }).v = r2(lastV * 20);
          }, 600);
        });
        try {
          await cube(0, 2, size);
          await eventually(() => Object.values(bot.entities).some((e) => e.name === "magma_cube"), "the cube", 8000);
          const until = Date.now() + 12000;
          while (Date.now() < until && bot.health > 0) {
            if (bot.health < 8) {
              healedAt = Date.now();
              await arena.cmd("effect give {bot} minecraft:instant_health 1 3 true");
            }
            await sleep(100);
          }
          await sleep(800);
        } finally {
          bot._client.removeListener("entity_velocity", onVelocity as never);
          stopHits(bot);
          await clearCubes();
        }
        const clean = blows.filter((b) => !b.healed && b.after > 0);
        const damages = clean.map((b) => r2(b.before - b.after));
        const pushes = blows.map((b) => b.push ?? 0);
        const speeds = blows.flatMap((b) => (b.v !== undefined ? [b.v] : []));
        const mean = (a: number[]): number => (a.length ? r2(a.reduce((s, x) => s + x, 0) / a.length) : 0);
        console.log(`MEASURE size=${SIZE_NAME[size]} kit=${kit} difficulty=${difficulty} blows=${blows.length} in 12 s damage=${JSON.stringify(damages)} mean=${mean(damages)} push=${JSON.stringify(pushes)} meanPush=${mean(pushes)} knockbackSpeed(b/s)=${JSON.stringify(speeds)} healthEnd=${r1(bot.health)}`);
        if (CHECK) assert.ok(blows.length > 0, "the cube struck the bot");
      });
    }
  }
}

/** The run's kit: iron with a golden helmet (the Nether's), an iron sword, three shields (one in the off hand), blocks, food, a pickaxe. */
async function runKit(): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("shield", 3);
  await h.give("cobblestone", 64);
  await h.give("cooked_beef", 32);
  await h.give("iron_pickaxe");
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield in the off hand", 8000);
}

interface Tally {
  programs: number;
  cuts: string[];
  reactions: Map<string, number>;
  cubeBlows: number;
  swats: number;
  swatSkips: Map<string, number>;
  lowest: number;
  trail: string[];
}

/** Programs run again at once after each cut (as the model's next turn), the reflexes on, until `done` or `ms`. */
async function programLoop(code: () => string, ms: number, done: (r: ProgramResult | null) => boolean): Promise<Tally & { last: ProgramResult | null }> {
  const bot = arena.bot;
  const tally: Tally & { last: ProgramResult | null } = { programs: 0, cuts: [], reactions: new Map(), cubeBlows: 0, swats: 0, swatSkips: new Map(), lowest: bot.health, trail: [], last: null };
  const onStart = (d: { name: string }): void => {
    tally.reactions.set(d.name, (tally.reactions.get(d.name) ?? 0) + 1);
  };
  const onSwat = (line: unknown): void => {
    const text = String(line);
    if (/struck once/.test(text)) tally.swats += 1;
    else {
      const why = /not answered yet: (.*)$/.exec(text)?.[1] ?? text;
      tally.swatSkips.set(why, (tally.swatSkips.get(why) ?? 0) + 1);
    }
  };
  const onTrail = (line: unknown): void => {
    if (tally.trail.length < 400) tally.trail.push(String(line));
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("cube_swat" as never, onSwat as never);
  bot.on("fortress_search" as never, onTrail as never);
  watchHits(bot, (type, data) => {
    if (type === "hurt" && data && (data.cause as { name?: string } | null)?.name === "magma_cube") tally.cubeBlows += 1;
  });
  const watch = setInterval(() => {
    tally.lowest = Math.min(tally.lowest, bot.health);
  }, 100);
  try {
    arena.body.reflexes.start();
    const until = Date.now() + ms;
    while (Date.now() < until && bot.health > 0 && !done(tally.last)) {
      tally.programs += 1;
      const left = Math.max(5000, until - Date.now());
      const r = await arena.body.runProgram(code(), { timeoutMs: left + 5000, standstill: false });
      tally.last = r;
      if (r.status === "interrupted") tally.cuts.push(String(r.error?.message ?? "").replace(/^the program was interrupted: /, "").slice(0, 120));
      if (done(r)) break;
      // The model's next turn.
      await sleep(1500);
    }
  } finally {
    clearInterval(watch);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("cube_swat" as never, onSwat as never);
    bot.removeListener("fortress_search" as never, onTrail as never);
    stopHits(bot);
    arena.body.interrupt("the drill's end");
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  return tally;
}

/** The search's rounds in a delta with a way out in sight (where, which ways) and its turns out of it from a pillar's top. */
const outRounds = (trail: string[]): string[] =>
  trail
    .filter((l) => l.includes("out of it: ") || l.includes("turns out of it"))
    .map((l) => {
      const m = /^round at (\S+):.*out of it: ([a-z, -]+)\)/.exec(l);
      return m ? `${m[1]} ${m[2]}` : l.slice(0, 160);
    })
    .slice(0, 12);

const cutsBy = (cuts: string[]): string => {
  const by = new Map<string, number>();
  for (const c of cuts) {
    const k = c.replace(/:.*$/, "").replace(/^reflex /, "");
    by.set(k, (by.get(k) ?? 0) + 1);
  }
  return [...by].map(([k, n]) => `${k} ${n}`).join(", ") || "none";
};

if (want("walk")) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`walk #${rep}: back and forth across the arena among 4 small and 1 medium magma cubes, the program run again after each cut, 60 s`, { timeout: 180000 }, async () => {
      await arena.reset();
      await clearCubes();
      await runKit();
      for (const [dx, dz] of [[3, 3], [-3, 3], [4, -2], [-4, -3]] as const) await cube(dx, dz, 1);
      await cube(7, 6, 2);
      await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "magma_cube").length >= 5, "the cubes", 8000);
      const before = await cubesBySize(box());
      const a = arena.at(-10, 0, 0);
      const b = arena.at(10, 0, 0);
      const start = arena.bot.entity.position.clone();
      let walked = 0;
      let last = start.clone();
      const sampler = setInterval(() => {
        const p = arena.bot.entity.position;
        walked += Math.hypot(p.x - last.x, p.z - last.z);
        last = p.clone();
      }, 250);
      let tally: Tally;
      try {
        tally = await programLoop(() => `for (let i = 0; i < 30; i++) { await mc.goTo({x:${a.x},y:${a.y},z:${a.z}}, {range: 1}); await mc.goTo({x:${b.x},y:${b.y},z:${b.z}}, {range: 1}); } return "done";`, 60000, () => false);
      } finally {
        clearInterval(sampler);
      }
      const left = await cubesBySize(box());
      await clearCubes();
      console.log(`MEASURE walk tree=${TREE} rep=${rep} alive=${arena.bot.health > 0} programs=${tally.programs} cuts=${tally.cuts.length} (${cutsBy(tally.cuts)}) reactions=${JSON.stringify(Object.fromEntries(tally.reactions))} cubesBefore=${JSON.stringify(before)} left=${JSON.stringify(left)} cubeBlows=${tally.cubeBlows} swats=${tally.swats} unswatted=${JSON.stringify(Object.fromEntries(tally.swatSkips))} lowest=${r1(tally.lowest)} walked=${Math.round(walked)} | ${tally.cuts.slice(0, 8).join(" | ")}`);
      if (CHECK) {
        assert.ok(arena.bot.health > 0, "alive");
        // The small ones that strike are struck once (and die of it): only no fight is started for one. 17i, the owner's word
        // (smallCubes.ts smallSwarmKnobs, docs/phases/17i.md): but for three or more about the bot, killed with the sword (the
        // fight's why names them: "N small ones within 3.4").
        if (TREE === "fix") assert.ok(!tally.cuts.some((c) => /fight_cubes: small/.test(c) && !/, ([3-9]|\d{2,}) small ones within /.test(c)), `no cut for a small cube but a swarm of three or more: ${tally.cuts.join(" | ")}`);
      }
    });
  }
}

// ---- the delta, built in the Nether ------------------------------------------------------------------------------------
/**
 * The delta's west edge and its middle line (z). Away from the seed's structures (locate on server 2): the nearest fortress
 * 629 off (-29760, -31088), the nearest bastion 229 (-29296, -31008), 154 from the box's nearest corner. (The first site,
 * (-30016, -29700), had a fortress 223 off at (-30080, -29568): the line's search tunnelled out of the box and found it.)
 */
const SITE = { x: -29200, y: 50, z: -30800 };
/** The start: in the delta's middle, 35 from its west wall. */
const START = { x: SITE.x + 35, y: SITE.y, z: SITE.z };

async function fillSliced(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  const per = Math.max(1, Math.floor(32768 / ((y1 - y0 + 1) * (z1 - z0 + 1))));
  for (let x = x0; x <= x1; x += per) {
    const out = await nether(`fill ${x} ${y0} ${z0} ${Math.min(x1, x + per - 1)} ${y1} ${z1} minecraft:${block}`);
    if (!/^Successfully filled|^No blocks were filled/.test(out)) throw new Error(`fill answered "${out}"`);
  }
}

/** A seeded pick, the same site every rep and tree. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

async function buildDelta(): Promise<void> {
  const s = SITE;
  await nether(`forceload add ${s.x - 8} ${s.z - 90} ${s.x + 240} ${s.z + 90}`);
  await sleep(4000);
  // The rock; the delta's cave 71 by 161 (y 50 to 78); the passage east 13 wide (y 50 to 70), 160 long.
  await fillSliced(s.x - 4, 40, s.z - 84, s.x + 234, 90, s.z + 84, "netherrack");
  // A bedrock shell round the rock: no way out of the box through it (the search's straight-on walks dig).
  await fillSliced(s.x - 4, 40, s.z - 84, s.x - 4, 90, s.z + 84, "bedrock");
  await fillSliced(s.x + 234, 40, s.z - 84, s.x + 234, 90, s.z + 84, "bedrock");
  await fillSliced(s.x - 4, 40, s.z - 84, s.x + 234, 90, s.z - 84, "bedrock");
  await fillSliced(s.x - 4, 40, s.z + 84, s.x + 234, 90, s.z + 84, "bedrock");
  await fillSliced(s.x - 4, 90, s.z - 84, s.x + 234, 90, s.z + 84, "bedrock");
  await fillSliced(s.x - 4, 40, s.z - 84, s.x + 234, 40, s.z + 84, "bedrock");
  await fillSliced(s.x, 50, s.z - 80, s.x + 70, 78, s.z + 80, "air");
  await fillSliced(s.x + 70, 50, s.z - 6, s.x + 230, 70, s.z + 6, "air");
  // The delta's floor: basalt with blackstone strips; magma blocks and lava pools here and there, none on the start's way east.
  await fillSliced(s.x, 49, s.z - 80, s.x + 70, 49, s.z + 80, "basalt");
  const pick = rng(12);
  for (let i = 0; i < 40; i++) {
    const x = s.x + Math.floor(pick() * 66);
    const z = s.z - 78 + Math.floor(pick() * 150);
    await nether(`fill ${x} 49 ${z} ${x + 3} 49 ${z + 2} minecraft:blackstone`);
  }
  for (let i = 0; i < 24; i++) {
    const x = s.x + Math.floor(pick() * 68);
    const z = s.z - 78 + Math.floor(pick() * 156);
    if (Math.abs(z - s.z) <= 4 && x >= START.x - 3) continue;
    await nether(`setblock ${x} 49 ${z} minecraft:magma_block`);
  }
  for (let i = 0; i < 10; i++) {
    const x = s.x + 3 + Math.floor(pick() * 62);
    const z = s.z - 75 + Math.floor(pick() * 150);
    if (Math.abs(z - s.z) <= 6) continue;
    await nether(`fill ${x} 49 ${z} ${x + 2} 49 ${z + 2} minecraft:lava`);
  }
  // A few basalt columns (a delta's spikes).
  for (let i = 0; i < 18; i++) {
    const x = s.x + 2 + Math.floor(pick() * 66);
    const z = s.z - 76 + Math.floor(pick() * 152);
    if (Math.abs(z - s.z) <= 5) continue;
    await nether(`fill ${x} 50 ${z} ${x} ${54 + Math.floor(pick() * 6)} ${z} minecraft:basalt`);
  }
  // The box a basalt delta by its biome too (what spawns in it: magma cubes and ghasts, as in z11j-s4's; the site's own biome
  // spawned hoglins: the first line rep was slain by one).
  for (let x = Math.floor((s.x - 4) / 4) * 4; x <= s.x + 234; x += 4) {
    for (const [y0, y1] of [[40, 63], [64, 90]]) {
      const out = await nether(`fillbiome ${x} ${y0} ${s.z - 84} ${x + 3} ${y1} ${s.z + 84} minecraft:basalt_deltas`);
      if (/error|unknown|too many/i.test(out)) throw new Error(`fillbiome answered "${out}"`);
    }
  }
  // The fortress's bricks at the passage's far end: 191 to 195 east of the start (beyond the fog's 80 until the bot is well
  // into the passage).
  await fillSliced(s.x + 226, 50, s.z - 6, s.x + 230, 58, s.z + 6, "nether_bricks");
  await nether(`kill @e[type=!minecraft:player,x=${s.x - 4},y=40,z=${s.z - 84},dx=238,dy=50,dz=168]`);
}

async function intoNether(p: { x: number; y: number; z: number }): Promise<void> {
  await nether(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5} 90 0`);
  const bot = arena.bot;
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.hypot(bot.entity.position.x - p.x - 0.5, bot.entity.position.z - p.z - 0.5) < 1.5 && bot.entity.onGround, `in the Nether at ${p.x},${p.y},${p.z}`, 30000);
}

if (want("delta")) {
  const deltaArea = `x=${SITE.x},y=45,z=${SITE.z - 82},dx=235,dy=40,dz=164`;
  for (let rep = 1; rep <= REPS; rep++) {
    test(`delta #${rep}: findFortress from inside a basalt delta among magma cubes, run again after each cut, 300 s at most`, { timeout: 480000 }, async () => {
      await arena.reset();
      setPerception(arena.bot, VANILLA);
      await buildDelta();
      await intoNether(START);
      await runKit();
      // The cubes about the start (none east of it on the way out within 3).
      const cubes: Array<[number, number, 1 | 2]> = [[-4, 3, 1], [-3, -4, 1], [2, 5, 1], [1, -6, 1], [-6, 0, 1], [-8, 6, 2], [-7, -7, 2]];
      for (const [dx, dz, size] of cubes) await nether(`summon minecraft:magma_cube ${START.x + dx + 0.5} ${START.y} ${START.z + dz + 0.5} {Size:${size - 1},PersistenceRequired:1b}`);
      await eventually(() => Object.values(arena.bot.entities).filter((e: Entity) => e.name === "magma_cube").length >= 5, "the cubes", 10000);
      const before = await cubesBySize(deltaArea, "the_nether");
      forgetSearch(arena.bot);
      forgetFortressSightings(arena.bot);
      await sleep(1500);
      const t0 = Date.now();
      const foundIn = (r: ProgramResult | null): boolean => r?.status === "ok" && (r.value as { found?: boolean } | undefined)?.found === true;
      const tally = await programLoop(() => `const r = await mc.findFortress({ maxSeconds: ${Math.max(20, Math.round((300000 - (Date.now() - t0)) / 1000))} }); return r;`, 300000, foundIn);
      const seconds = Math.round((Date.now() - t0) / 1000);
      const value = tally.last?.value as { found?: boolean; at?: { x: number; y: number; z: number }; distance?: number; stoppedBecause?: string } | undefined;
      const p = arena.bot.entity.position;
      const firstLeg = /leg 1 ([a-z-]+)/.exec(tally.trail.find((l) => l.startsWith("round at")) ?? "")?.[1] ?? "?";
      const deltaWords = tally.trail.filter((l) => l.includes("in a basalt delta")).length;
      const left = await cubesBySize(deltaArea, "the_nether");
      await clearCubes(deltaArea, "the_nether");
      setPerception(arena.bot, OPEN);
      console.log(`MEASURE delta tree=${TREE} rep=${rep} alive=${arena.bot.health > 0} found=${foundIn(tally.last)}${value?.at ? ` at (${value.at.x}, ${value.at.y}, ${value.at.z}) ${value.distance} off` : value?.stoppedBecause ? ` (${value.stoppedBecause})` : ""} seconds=${seconds} at=(${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)}) eastOfStart=${Math.round(p.x - START.x)} programs=${tally.programs} cuts=${tally.cuts.length} (${cutsBy(tally.cuts)}) reactions=${JSON.stringify(Object.fromEntries(tally.reactions))} cubesBefore=${JSON.stringify(before)} left=${JSON.stringify(left)} cubeBlows=${tally.cubeBlows} swats=${tally.swats} lowest=${r1(tally.lowest)} firstLeg=${firstLeg} deltaLines=${deltaWords} unswatted=${JSON.stringify(Object.fromEntries(tally.swatSkips))} cutsSaid=${JSON.stringify(tally.cuts.slice(0, 10))} | ${tally.trail.filter((l) => /^(round at|picks|walk to|decision|the leg)/.test(l)).slice(0, 14).map((l) => l.slice(0, 170)).join(" || ")}`);
      if (CHECK) {
        assert.ok(arena.bot.health > 0, "alive");
        if (TREE === "fix") assert.ok(deltaWords > 0, "the delta read");
      }
    });
  }
}

// ---- z11j-s4's own arrival (the pool's seed) ------------------------------------------------------------------------------
const ARRIVAL = { x: 192, y: 50, z: -1062 };
const REAL_MS = Number(process.env.SMALL12O_REAL_S ?? 420) * 1000;

if (want("real")) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`real #${rep}: findFortress from z11j-s4's arrival in the basalt delta, run again after each cut, ${REAL_MS / 1000} s at most`, { timeout: REAL_MS + 180000 }, async () => {
      await arena.reset();
      setPerception(arena.bot, VANILLA);
      await nether(`forceload add ${ARRIVAL.x - 32} ${ARRIVAL.z - 32} ${ARRIVAL.x + 32} ${ARRIVAL.z + 32}`);
      await sleep(3000);
      // The arrival's cell clear (a portal there in the run's world; here the world as generated, maybe rock).
      await nether(`fill ${ARRIVAL.x} ${ARRIVAL.y} ${ARRIVAL.z} ${ARRIVAL.x} ${ARRIVAL.y + 1} ${ARRIVAL.z} minecraft:air`);
      await nether(`setblock ${ARRIVAL.x} ${ARRIVAL.y - 1} ${ARRIVAL.z} minecraft:basalt keep`);
      await intoNether(ARRIVAL);
      await runKit();
      await nether("forceload remove all");
      forgetSearch(arena.bot);
      forgetFortressSightings(arena.bot);
      await sleep(1500);
      const area = `x=${ARRIVAL.x - 200},y=0,z=${ARRIVAL.z - 200},dx=600,dy=128,dz=400`;
      const t0 = Date.now();
      const foundIn = (r: ProgramResult | null): boolean => r?.status === "ok" && (r.value as { found?: boolean } | undefined)?.found === true;
      const tally = await programLoop(() => `const r = await mc.findFortress({ maxSeconds: ${Math.max(20, Math.round((REAL_MS - (Date.now() - t0)) / 1000))} }); return r;`, REAL_MS, foundIn);
      const seconds = Math.round((Date.now() - t0) / 1000);
      const value = tally.last?.value as { found?: boolean; at?: { x: number; y: number; z: number }; distance?: number; stoppedBecause?: string } | undefined;
      const p = arena.bot.entity.position;
      const firstLeg = /leg 1 ([a-z-]+)/.exec(tally.trail.find((l) => l.startsWith("round at")) ?? "")?.[1] ?? "?";
      const deltaWords = tally.trail.filter((l) => l.includes("in a basalt delta")).length;
      const cubesNow = await cubesBySize(area, "the_nether");
      setPerception(arena.bot, OPEN);
      console.log(`MEASURE real tree=${TREE} rep=${rep} alive=${arena.bot.health > 0} found=${foundIn(tally.last)}${value?.at ? ` at (${value.at.x}, ${value.at.y}, ${value.at.z}) ${value.distance} off` : value?.stoppedBecause ? ` (${value.stoppedBecause})` : ""} seconds=${seconds} at=(${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)}) programs=${tally.programs} cuts=${tally.cuts.length} (${cutsBy(tally.cuts)}) reactions=${JSON.stringify(Object.fromEntries(tally.reactions))} cubesAboutAtEnd=${JSON.stringify(cubesNow)} cubeBlows=${tally.cubeBlows} swats=${tally.swats} lowest=${r1(tally.lowest)} firstLeg=${firstLeg} deltaLines=${deltaWords} outOfIt=${JSON.stringify(outRounds(tally.trail))} pillars=${tally.trail.filter((l) => l.startsWith("pillar of")).length} | ${tally.trail.filter((l) => /^(round at|picks|walk to|decision|the leg|legs again|from the pillar)/.test(l)).slice(0, 16).map((l) => l.slice(0, 170)).join(" || ")}`);
      if (CHECK) assert.ok(arena.bot.health > 0, "alive");
    });
  }
}

// ---- the exit's word (warpedForest.ts exitWordText) -------------------------------------------------------------------
if (want("exit")) {
  test("exit: mc.enterPortal out of the Nether with the kit and food fine and no rods: the trip made, its result says the same portal leads back to the same place", { timeout: 180000 }, async () => {
    await arena.reset();
    // A frame beside the bot, lit (nether.itest's).
    await h.fill(arena.at(3, 0, 3), arena.at(6, 4, 3), "obsidian");
    await h.fill(arena.at(4, 1, 3), arena.at(5, 3, 3), "air");
    await eventually(() => h.nameAt(arena.at(6, 4, 3)) === "obsidian" && h.nameAt(arena.at(4, 2, 3)) === "air", "the frame", 8000);
    await runKit();
    await h.give("oak_boat", 2);
    // Lit by the server (the portal's own blocks), as the frame's fire would.
    const lo = arena.at(4, 1, 3);
    const hi = arena.at(5, 3, 3);
    await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:nether_portal[axis=x]`);
    await eventually(() => h.nameAt(arena.at(4, 2, 3)) === "nether_portal", "the portal lit", 8000);
    const into = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 60000 });
    assert.equal(into.status, "ok", JSON.stringify(into.error));
    assert.match(String(arena.bot.game.dimension), /nether/);
    await sleep(3000);
    const out = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 60000 });
    const value = out.value as { to?: { dimension: string }; note?: string } | undefined;
    console.log(`MEASURE exit tree=${TREE} status=${out.status} to=${value?.to?.dimension} note=${JSON.stringify(value?.note ?? null)}`);
    assert.equal(out.status, "ok", JSON.stringify(out.error));
    assert.equal(value?.to?.dimension, "overworld", "never refused");
    if (CHECK && TREE === "fix") assert.match(value?.note ?? "", /^Out of the Nether with the kit and food fine and blaze rods 0 of 7, ender pearls 0 of 12 \(said once on this visit\): this portal, and any new one within about 128 blocks of it here, leads back into the same place in the Nether \(the portal at \(-?\d+, \d+, -?\d+\)\)/);
  });
}
