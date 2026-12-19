// Round 13s on the server (docs/phases/13s.md): z13g-s7's death (the line df303ec1, server 7, 81.6 min, "tried to swim in
// lava"). In the Nether with a golden helmet, iron chest, legs and boots, a diamond sword and a shield, at a cliff's edge 39 over
// the lava sea (the ground's top at y 64, the cliff west of x -2502); two hoglins came from the south-east (#15259 6.8 off,
// #15260 13.8 off). off_the_rim's fight: 11p's fence put in with the shield down for its clicks, two hoglins at hand, three open
// blows threw the bot onto its own fence and onto the next, a column of cobblestone two high and one wide at the edge; its
// blocked blows pushed the bot along the column and off its end, 39 down into the lava. The fixture 13s-z13g-s7-rim (server 7's
// world copy at the death, the run's seven fence blocks back to air).
//
// Cases (RIMPAIR13S names them, a comma list, pair by default; RIMPAIR13S_REPS the reps, default 4, line and fix alternating
// by rimFence.ts's knobs fenceKnobs (pairNoFence, defendInAgain, pairWindow): odd reps the line, even reps the fix; 19d9
// (docs/phases/19d9.md): RIMPAIR13S_TREE=fix or line, every rep on that arm of 13s's knobs, for a later round's arms set outside):
//   pair   the run's: the bot where off_the_rim began (-2498, 65, -365), standing in a program; the two hoglins summoned where the
//          run's were seen then, awake: they come.
// One MEASURE line a rep: died, falls, the lava, the highest the bot stood (on a fence), the fences put in, the open blows, the
// reactions. Asserted (RIMPAIR13S_ASSERT, default on, the fix's reps only): alive, no fall into the lava. Needs a running server
// (MC_SERVER, under lockrun); the place is laid from the fixture at its own coordinates in the Nether.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import type { Vec3Like } from "../core/worldState";
import { recordFalls, type FallRecord } from "./fallLog";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { fenceKnobs } from "./rimFence";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.RIMPAIR13S ?? "pair").split(",").filter(Boolean);
const REPS = Number(process.env.RIMPAIR13S_REPS ?? 4);
const CHECK = process.env.RIMPAIR13S_ASSERT !== "0";
/** 19d9: every rep on one arm of 13s's knobs (fix or line); unset, they alternate. */
const TREE = (process.env.RIMPAIR13S_TREE ?? "").trim();
const TAG = "rimpair13s";

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const falls: FallRecord[] = [];
let deaths = 0;

const RIM = readSite("13s-z13g-s7-rim");
const BOX = `x=${RIM.kept.x0},y=${RIM.kept.y0},z=${RIM.kept.z0},dx=${RIM.kept.x1 - RIM.kept.x0},dy=${RIM.kept.y1 - RIM.kept.y0 + 20},dz=${RIM.kept.z1 - RIM.kept.z0}`;
/** Ghasts and their fireballs within 100 of the spot (the open lava sea west of it). */
const GHASTS = "x=-2602,y=0,z=-466,dx=200,dy=128,dz=200";
/** Where off_the_rim began (its state at -30.06 s: (-2498, 65, -365)), the ground's top at y 64. */
const START = { x: -2497.5, y: 65, z: -364.5 };
/** The run's hoglins at off_the_rim's start (-29.98 s: "#15259 at (-2493.5, 67, -359.5) 6.8m", "#15260 at (-2490.1, 68, -353.5) 13.8m"). */
const HOGLINS = [{ x: -2493.5, y: 67, z: -359.5 }, { x: -2490.1, y: 68, z: -353.5 }];
/** The ground's top under the spot (y 64): the highest the feet stood above it says a fence stood under them. */
const GROUND_FEET = 65;

function result(name: string, rep: number, tree: string, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${tree} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("RimPairBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  fenceKnobs.pairNoFence = true;
  fenceKnobs.defendInAgain = true;
  fenceKnobs.pairWindow = true;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await unloadSite((c) => nether(c), RIM).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
});

/** z13g-s7's kit: a golden helmet, iron, a diamond sword, a shield in the off hand and two more, its blocks and food. */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("diamond_sword");
  await h.give("iron_pickaxe");
  await h.give("cobblestone", 24);
  await h.give("netherrack", 5);
  await h.give("gravel", 16);
  await h.give("baked_potato", 10);
  await h.give("cooked_chicken", 7);
  await h.give("oak_boat", 2);
  await h.give("shield", 3);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour on");
}

async function heal(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => arena.bot.health >= 19.9 && arena.bot.food >= 20, "full health and food", 5000).catch(() => undefined);
}

let laid = false;

async function toPlace(p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  const there = (): boolean => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05;
  for (let attempt = 0; attempt < 2 && !there(); attempt++) {
    await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
    await eventually(there, "at the place", 15000).catch(() => undefined);
  }
  await eventually(there, "at the place", 15000);
}

async function layTheRim(): Promise<void> {
  const t0 = Date.now();
  if (!laid) {
    await laySite((c) => nether(c), RIM);
    laid = true;
  }
  await toPlace(START, -135);
  const set = await patchSite((c) => nether(c), RIM, (p) => arena.bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  console.log(`${TAG}: z13g-s7's rim ready in ${Math.round((Date.now() - t0) / 1000)} s`);
}

interface Watch {
  started: string[];
  ended: string[];
  fences: string[];
  hurts: string[];
  swings: string[];
  highest: number;
  lowest: number;
  lavaTicks: number;
  placed: number;
  died: boolean;
  falls: string[];
  minHealth: number;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`;
  const falls0 = falls.length;
  const deaths0 = deaths;
  const cobble = (): number => bot.inventory.items().filter((i) => i.name === "cobblestone").reduce((n, i) => n + i.count, 0);
  const cobble0 = cobble();
  let current: string | null = null;
  const w: Watch = { started: [], ended: [], fences: [], hurts: [], swings: [], highest: bot.entity.position.y, lowest: bot.entity.position.y, lavaTicks: 0, placed: 0, died: false, falls: [], minHealth: bot.health, stop: () => undefined };
  const onStart = (d: { name: string; why: string }): void => {
    current = d.name;
    w.started.push(`${at()} ${d.name} ${where()}: ${String(d.why).slice(0, 120)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    current = null;
    w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 260)}`);
  };
  const onFence = (what: string): void => void w.fences.push(`${at()} ${String(what).slice(0, 220)}`);
  const onSwing = (e: Entity): void => {
    if (e.name !== "hoglin" || !e.position || !bot.entity || e.position.distanceTo(bot.entity.position) > 5) return;
    w.swings.push(`${at()} #${e.id % 1000} from ${r1(e.position.distanceTo(bot.entity.position))} at ${where()} shield ${bot.usingHeldItem ? "up" : "down"} ${current ?? "none"}`);
  };
  let last = bot.health;
  const onHealth = (): void => {
    const lava = !!(bot.entity as typeof bot.entity & { isInLava?: boolean })?.isInLava;
    if (bot.health < last - 0.01 && bot.health > 0 && !lava) w.hurts.push(`${at()} ${r1(last - bot.health)} at ${where()} ${current ?? "none"}`);
    last = bot.health;
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
  };
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    // On the ground near the rim only (not after a death's way out of the Nether, at y 200).
    if (bot.entity.onGround && bot.entity.position.y < 100 && String(bot.game.dimension).includes("nether")) w.highest = Math.max(w.highest, bot.entity.position.y);
    w.lowest = Math.min(w.lowest, bot.entity.position.y);
    if ((bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava) w.lavaTicks += 1;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("rim_fence" as never, onFence as never);
  bot.on("entitySwingArm", onSwing);
  bot.on("health", onHealth);
  bot.on("physicsTick", onTick);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("rim_fence" as never, onFence as never);
    bot.removeListener("entitySwingArm", onSwing);
    bot.removeListener("health", onHealth);
    bot.removeListener("physicsTick", onTick);
    w.died = deaths > deaths0;
    w.placed = Math.max(0, cobble0 - cobble());
    w.falls = falls.slice(falls0).filter((f) => f.blocks >= 4).map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) into ${f.landedIn}`);
  };
  return w;
}

/** The program the bot stands in until `until` (the run's: the model's findFortress, cut by off_the_rim); a cut one is followed by the next. */
async function standing(until: number): Promise<void> {
  while (Date.now() < until - 500 && arena.bot.health > 0) {
    const left = until - Date.now();
    const r = await arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => null);
    await sleep(r?.status === "interrupted" ? 2000 : 300);
  }
}

for (const kind of ["pair"] as const) {
  for (let rep = 1; rep <= REPS; rep++) {
    const tree = TREE === "fix" || TREE === "line" ? TREE : rep % 2 === 1 ? "line" : "fix";
    test(`${kind} ${rep} (${tree}): z13g-s7's cliff over the lava sea, two hoglins coming: no fall into the lava`, { skip: !ONLY.includes(kind), timeout: 240_000 }, async () => {
      const bot = arena.bot;
      fenceKnobs.pairNoFence = tree === "fix";
      fenceKnobs.defendInAgain = tree === "fix";
      fenceKnobs.pairWindow = tree === "fix";
      await kit();
      await layTheRim();
      await toPlace(START, -135);
      await eventually(() => bot.entity.onGround, "on the ground", 10000);
      await heal();
      await nether(`kill @e[type=!minecraft:player,${BOX}]`);
      const sweepGhasts = (): void => {
        void nether(`kill @e[type=minecraft:ghast,${GHASTS}]`).catch(() => undefined);
        void nether(`kill @e[type=minecraft:fireball,${GHASTS}]`).catch(() => undefined);
      };
      sweepGhasts();
      const sweep = setInterval(() => {
        void nether(`kill @e[type=!minecraft:player,type=!minecraft:hoglin,type=!minecraft:item,${BOX}]`).catch(() => undefined);
        sweepGhasts();
      }, 1500);
      arena.body.reflexes.start();
      let w: Watch | null = null;
      try {
        w = watch();
        for (const p of HOGLINS) await nether(`summon minecraft:hoglin ${p.x} ${p.y} ${p.z} {IsImmuneToZombification:1b,PersistenceRequired:1b,Tags:["${TAG}"],Rotation:[135f,0f]}`);
        await standing(Date.now() + 35000);
      } finally {
        clearInterval(sweep);
      }
      await sleep(1000);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      w?.stop();
      if (!w) throw new Error("no watch");
      const left = (await nether(`execute if entity @e[type=minecraft:hoglin,tag=${TAG},${BOX}]`).catch(() => "")).match(/Count: (\d+)/)?.[1] ?? "0";
      const p = bot.entity.position;
      result(kind, rep, tree, {
        died: w.died,
        falls: w.falls,
        lavaTicks: w.lavaTicks,
        minHealth: r1(w.minHealth),
        highestOver: r1(w.highest - GROUND_FEET),
        placed: w.placed,
        fencesIn: w.fences.filter((f) => /fenced it with/.test(f)).length,
        hoglinsLeft: left,
        at: `(${r2(p.x)},${r2(p.y)},${r2(p.z)})`,
        fences: w.fences.slice(0, 14),
        hurts: w.hurts.slice(0, 10),
        swings: w.swings.slice(0, 14),
        started: w.started.slice(0, 8),
        ended: w.ended.slice(0, 8)
      });
      await nether(`kill @e[type=!minecraft:player,${BOX}]`);
      if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
      if (CHECK && tree === "fix") {
        assert.ok(!w.died, "alive");
        assert.ok(!w.falls.some((f) => / into lava$/.test(f)), `no fall into the lava: ${w.falls.join("; ")}`);
      }
    });
  }
}
