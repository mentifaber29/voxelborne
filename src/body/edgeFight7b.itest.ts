// Round 7b on the server: the death of z1m-s2c (2026-11-22, 104.7 min, "doomed to fall by Skeleton"). At y -19 by a
// ravine in full iron with a shield and a diamond sword, health 14.8: the defend reflex's chase after a skeleton
// sprinted down a stair of one-block steps toward the ravine; at a step's corner the pathfinder pressed a
// sprint-jump (its own check counts a node as reached in the air), and the tick after, in the air, let go of every
// key. The step guard (6b) had judged the jump with its keys held all the way (a landing on the ledge beyond,
// within 4); without them the bot came down short, 18 blocks into the ravine, 15 hurt. The rim guard (5k) took
// only drops of 21 and more for an edge.
//
// The site, built in the open air east of the arena (s = the site's corner, feet levels):
//   x -6..0  the bot's ledge, feet 0       x 1..4   a stair down, one block a step (feet -1, -2, -3, -4)
//   x 5..6   the ravine, down to feet -20  x 7..11  the ledge across, feet -5 (where the skeleton stands)
// with barrier walls along z -4 and 4 and at both ends: no way round. Three cases:
//  1. "take-off": the trace's keys as the pathfinder pressed them (forward and sprint down the stair, a
//     sprint-jump at the first touch-down, every key let go the tick after), in the defend reaction: no fall;
//  2. "skeleton": the reflexes on, a skeleton with a bow on the ledge across hits the bot: no chase over the
//     edge (the shield, cover or blocks), no fall;
//  3. "zombie": the plain case, a zombie on the ledge across hits the bot: the chase stops at the rim, no fall.
// EDGEFIGHT7B names the cases to run (a comma list; all by default), EDGEFIGHT7B_REPS their reps (default 2).
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { recordFalls, type FallRecord } from "./fallLog";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.EDGEFIGHT7B ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.EDGEFIGHT7B_REPS ?? 2);

let arena: Arena;
const h = arenaHelpers(() => arena);
const falls: FallRecord[] = [];
let deaths = 0;

before(async () => {
  arena = await openArena("EdgeFightBot");
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  await clear().catch(() => undefined);
  await h.run(`forceload remove ${site().x - 9} ${site().z - 6} ${site().x + 14} ${site().z + 6}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  await arena.reset();
});

/** The site's corner: 45 east of the arena and 30 up, in the open air. */
const site = (): Vec3Like => ({ x: arena.origin.x + 45, y: arena.origin.y + 30, z: arena.origin.z });
const at = (dx: number, feet: number, dz = 0): Vec3Like => ({ x: site().x + dx, y: site().y + feet, z: site().z + dz });
const BOTTOM = -20;

async function clear(): Promise<void> {
  const s = site();
  await h.run(`kill @e[type=!minecraft:player,x=${s.x - 9},y=${s.y + BOTTOM - 2},z=${s.z - 6},dx=23,dy=${-BOTTOM + 8},dz=12]`);
  await h.fill({ x: s.x - 9, y: s.y + BOTTOM - 2, z: s.z - 6 }, { x: s.x + 14, y: s.y + 4, z: s.z + 6 }, "air");
}

/** A row of the site: stone under the feet level `feet` from x0 to x1 (z -3 to 3). */
async function row(x0: number, x1: number, feet: number): Promise<void> {
  await h.fill(at(x0, feet - 1, -3), at(x1, feet - 1, 3), "stone");
}

async function buildSite(): Promise<void> {
  const s = site();
  await h.run(`forceload add ${s.x - 9} ${s.z - 6} ${s.x + 14} ${s.z + 6}`);
  await clear();
  await h.fill(at(-8, BOTTOM - 1, -5), at(13, BOTTOM - 1, 5), "stone");
  await row(-6, 0, 0);
  for (let i = 1; i <= 4; i++) await row(i, i, -i);
  await row(7, 11, -5);
  // No way round: barrier walls along both sides and at both ends.
  await h.fill(at(-7, BOTTOM, -4), at(12, 3, -4), "barrier");
  await h.fill(at(-7, BOTTOM, 4), at(12, 3, 4), "barrier");
  await h.fill(at(-7, BOTTOM, -4), at(-7, 3, 4), "barrier");
  await h.fill(at(12, BOTTOM, -4), at(12, 3, 4), "barrier");
  await eventually(() => h.nameAt(at(0, -1)) === "stone" && h.nameAt(at(4, -5)) === "stone" && h.nameAt(at(9, -6)) === "stone" && h.nameAt(at(5, -1)) === "air" && h.nameAt(at(5, BOTTOM - 1)) === "stone", "the site at the client", 20000);
}

/** What the bot had in z1m-s2c: full iron, a shield in the off hand, a diamond sword, cobblestone; no food (no meal heals it meanwhile). */
async function gear(): Promise<void> {
  await h.wearIron();
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await h.give("diamond_sword");
  await h.give("cobblestone", 31);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour and the shield on");
}

/** On the bot's ledge, 1.5 west of its east rim, facing east (the stair). */
async function toTheLedge(): Promise<void> {
  const p = at(-2, 0);
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5} -90 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (p.x + 0.5)) < 0.3 && arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - p.y) < 0.1, "on the ledge", 10000);
}

/** The hunger bar to 15 (no regeneration) and the health to about 15, as in the trace (14.8, food 15). */
async function hurtAsInTheRun(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => arena.bot.food <= 15, "food down", 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  for (let i = 0; i < 8 && arena.bot.health > 15.5; i++) {
    await arena.cmd(`damage {bot} ${Math.max(1, Math.round(arena.bot.health - 15) + 1)} minecraft:generic`);
    await sleep(300);
  }
  await eventually(() => arena.bot.health <= 15.5, "health 15", 6000);
  // Out of the hit's 3 s: the reflexes start with no hurt of their own.
  await sleep(3500);
}

const feetNow = (): number => arena.bot.entity.position.y - site().y;
const fallsOf = (list: FallRecord[]): string[] => list.filter((f) => f.blocks >= 4).map((f) => `${f.blocks} from ${f.from.x - site().x},${f.from.y - site().y} into ${f.landedIn}`);

interface Run {
  started: string[];
  track: string[];
  died: boolean;
  falls: string[];
  stepHeld: string[];
  /** The last ticks before each fall's landing (fallLog's "gap x y z g|a keys"). */
  fallTicks: string[];
  /** The lowest feet level the bot stood at (relative to the ledge's). */
  lowest: number;
}

/**
 * The reflexes on for up to `ms`: the reactions' starts, a track of the bot, the falls and the step guard's holds.
 * `hit` once at the start, and again each second for the first 8 s while no reaction but the shield's guard began
 * (the guard's raised shield takes an arrow, and the hit's 3 s pass under it).
 */
async function withReflexes(ms: number, hit: () => Promise<void>): Promise<Run> {
  const bot = arena.bot;
  const started: string[] = [];
  const stepHeld: string[] = [];
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${data.name}: ${data.why}`);
  };
  const onHeld = (what: string): void => {
    if (stepHeld.length < 30) stepHeld.push(what);
  };
  const deathsBefore = deaths;
  bot.on("reaction_start" as never, onStart as never);
  bot.on("step_held" as never, onHeld as never);
  falls.length = 0;
  const track: string[] = [];
  const t0 = Date.now();
  let lowest = 0;
  const onTick = (): void => {
    if (bot.entity.onGround) lowest = Math.min(lowest, feetNow());
  };
  bot.on("physicsTick", onTick);
  try {
    arena.body.reflexes.start();
    await hit();
    let hits = 1;
    let lastHit = Date.now();
    const until = Date.now() + ms;
    while (Date.now() < until && deaths === deathsBefore) {
      if (hits < 8 && Date.now() - lastHit >= 1000 && started.every((s) => s.startsWith("guard:"))) {
        await hit();
        hits += 1;
        lastHit = Date.now();
      }
      const p = bot.entity.position;
      if (track.length < 120) track.push(`${((Date.now() - t0) / 1000).toFixed(1)}s (${(p.x - site().x).toFixed(1)},${(p.y - site().y).toFixed(1)}) h${Math.round(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
      if (fallsOf(falls).length > 0) break;
      await sleep(250);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("step_held" as never, onHeld as never);
    bot.removeListener("physicsTick", onTick);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const o = site();
  const fallTicks = falls.filter((f) => f.blocks >= 4).flatMap((f) => f.ticks.slice(-40).map((t) => t.replace(/^(\d+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/, (_m, gap: string, x: string, y: string, z: string) => `${gap} ${(Number(x) - o.x).toFixed(1)} ${(Number(y) - o.y).toFixed(1)} ${(Number(z) - o.z).toFixed(1)}`)));
  return { started, track, died: deaths !== deathsBefore, falls: fallsOf(falls), stepHeld, fallTicks, lowest };
}

describe("the ravine's edge in a fight (7b, z1m-s2c)", () => {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`take-off ${rep}: the trace's keys in the defend reaction (down the stair at a sprint, a sprint-jump at the touch-down, every key let go in the air): the jump is not taken, no fall`, { skip: !want("take-off") }, async () => {
      await buildSite();
      await gear();
      await toTheLedge();
      await hurtAsInTheRun();
      const bot = arena.bot;
      falls.length = 0;
      const deathsBefore = deaths;
      const held: string[] = [];
      const onHeld = (what: string): void => {
        held.push(what);
      };
      bot.on("step_held" as never, onHeld as never);
      // Before the body's own listeners, as the pathfinder's: the keys the guards then see.
      const now: { phase: "run" | "jump" | "air" | "done" } = { phase: "run" };
      const keys: string[] = [];
      let jumpFrom = "";
      const press = (): void => {
        const p = bot.entity.position;
        const feet = p.y - site().y;
        if (now.phase === "run") {
          void bot.look(-Math.PI / 2, 0, true);
          bot.setControlState("forward", true);
          bot.setControlState("sprint", true);
          if (bot.entity.onGround && feet < -0.5) {
            now.phase = "jump";
            jumpFrom = `${(p.x - site().x).toFixed(2)},${feet.toFixed(2)}`;
            bot.setControlState("jump", true);
          }
        } else if (now.phase === "jump") {
          // The tick after the take-off: every key let go, as the pathfinder did in the trace ("-" from then on).
          now.phase = "air";
          bot.clearControlStates();
        } else if (now.phase === "air" && bot.entity.onGround) {
          now.phase = "done";
          bot.clearControlStates();
        }
      };
      const record = (): void => {
        const c = bot.controlState;
        if (keys.length < 60 && now.phase !== "done") keys.push(`${(bot.entity.position.x - site().x).toFixed(2)},${feetNow().toFixed(2)} ${bot.entity.onGround ? "g" : "a"} ${["forward", "jump", "sprint"].filter((k) => c[k as "forward"]).map((k) => k[0]).join("") || "-"}`);
      };
      setReacting(bot, "defend");
      bot.prependListener("physicsTick", press);
      bot.on("physicsTick", record);
      try {
        const until = Date.now() + 8000;
        while (Date.now() < until && now.phase !== "done" && deaths === deathsBefore) await sleep(50);
        await sleep(1500);
      } finally {
        bot.removeListener("physicsTick", press);
        bot.removeListener("physicsTick", record);
        bot.removeListener("step_held" as never, onHeld as never);
        bot.clearControlStates();
        setReacting(bot, null);
      }
      const died = deaths !== deathsBefore;
      console.log(`TAKE-OFF ${rep}: ${died ? "DIED" : `alive at health ${bot.health.toFixed(1)}`}, feet ${feetNow().toFixed(2)}, x ${(bot.entity.position.x - site().x).toFixed(2)}; the jump pressed at ${jumpFrom}; falls ${JSON.stringify(fallsOf(falls))}; held ${JSON.stringify(held.slice(0, 6))}`);
      console.log(`TAKE-OFF ${rep} keys ${keys.join(" | ")}`);
      assert.deepEqual(fallsOf(falls), [], "no fall");
      assert.ok(!died, "alive");
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`skeleton ${rep}: a skeleton with a bow across the ravine hits the bot at health 15 (full iron, a shield, a diamond sword): not chased over the edge, no fall`, { skip: !want("skeleton") }, async () => {
      await buildSite();
      await gear();
      await toTheLedge();
      await hurtAsInTheRun();
      const p = at(9, -5);
      await summonArmed(h.run, `summon minecraft:skeleton ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:bow",count:1},head:{id:"minecraft:iron_helmet",count:1}}}`);
      await h.run(`effect give @e[type=minecraft:skeleton,x=${site().x - 9},y=${site().y + BOTTOM - 2},z=${site().z - 6},dx=23,dy=30,dz=12] minecraft:fire_resistance 120 0 true`);
      await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "skeleton"), "the skeleton", 8000);
      const s = site();
      const run = await withReflexes(25000, async () => {
        await arena.cmd(`execute in minecraft:overworld positioned ${s.x} ${s.y} ${s.z} run damage {bot} 1 minecraft:mob_attack by @e[type=minecraft:skeleton,limit=1,sort=nearest,distance=..24]`);
      });
      console.log(`SKELETON ${rep}: ${run.died ? "DIED" : `alive at health ${arena.bot.health.toFixed(1)}`}, feet ${feetNow().toFixed(2)}, lowest ${run.lowest.toFixed(2)}; falls ${JSON.stringify(run.falls)}; started ${JSON.stringify(run.started)}`);
      console.log(`SKELETON ${rep} track ${run.track.join("; ")}`);
      console.log(`SKELETON ${rep} step held ${JSON.stringify(run.stepHeld.slice(0, 8))}`);
      if (run.fallTicks.length > 0) console.log(`SKELETON ${rep} fall ticks ${run.fallTicks.join(" | ")}`);
      assert.deepEqual(run.falls, [], "no fall");
      assert.ok(!run.died, "alive");
      // Not gone after: no defend chase at it, and the bot no further down the stair toward the ravine than its first step.
      assert.ok(!run.started.some((s) => /^defend: .*skeleton/.test(s)), `no chase: ${JSON.stringify(run.started)}`);
      assert.ok(run.lowest >= -1.01, `on the ledge (lowest feet ${run.lowest.toFixed(2)})`);
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`zombie ${rep}: a zombie across the ravine hits the bot at health 15: the chase stops at the rim, no fall`, { skip: !want("zombie") }, async () => {
      await buildSite();
      await gear();
      await toTheLedge();
      await hurtAsInTheRun();
      const p = at(8, -5);
      // Without its AI: it stands at the far rim, the bot's chase is the one thing measured.
      await h.run(`summon minecraft:zombie ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,NoAI:1b}`);
      await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "zombie"), "the zombie", 8000);
      const s = site();
      const run = await withReflexes(20000, async () => {
        await arena.cmd(`execute in minecraft:overworld positioned ${s.x} ${s.y} ${s.z} run damage {bot} 1 minecraft:mob_attack by @e[type=minecraft:zombie,limit=1,sort=nearest,distance=..24]`);
      });
      console.log(`ZOMBIE ${rep}: ${run.died ? "DIED" : `alive at health ${arena.bot.health.toFixed(1)}`}, feet ${feetNow().toFixed(2)}, lowest ${run.lowest.toFixed(2)}, x ${(arena.bot.entity.position.x - site().x).toFixed(2)}; falls ${JSON.stringify(run.falls)}; started ${JSON.stringify(run.started)}`);
      console.log(`ZOMBIE ${rep} track ${run.track.join("; ")}`);
      console.log(`ZOMBIE ${rep} step held ${JSON.stringify(run.stepHeld.slice(0, 8))}`);
      if (run.fallTicks.length > 0) console.log(`ZOMBIE ${rep} fall ticks ${run.fallTicks.join(" | ")}`);
      assert.deepEqual(run.falls, [], "no fall");
      assert.ok(!run.died, "alive");
      assert.ok(feetNow() >= -4.01, `up on the ledge or the stair (feet ${feetNow().toFixed(2)})`);
    });
  }
});
