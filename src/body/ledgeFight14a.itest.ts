// 14a: z13k-s2's death (df303ec1, server 2, 175.8 min, "slain by Enderman" in the Nether at (1308, 43, 1764)). The pearl hunt
// stood in its own netherrack tunnel along the west rim of a warped pit, (1307, 58, 1761..1766): the tunnel's east side the
// pit's open air from y 57 down to the pit's floor at 41, 16 deep. The hunt's fight with an angry enderman (30017) down in the
// pit: 68 ticks still at (1307.9, 58, 1762.3), then four ticks of forward and sprint south-east, over the rim, a jump with no
// key (the walk let go between the ticks, its jump still queued), 17.3 down, 20 to 6, two angry endermen at the landing.
// The fixture 14a-z13k-ledge (the run's world copy at its death, read from its region files: the tunnel, the rim, the pit).
// Here: the fixture laid where it was, the bot at the run's stand with the run's kit (golden helmet, iron chestplate,
// leggings and boots, the shield, an iron sword), health and food 20, vanilla perception, natural spawning off; an enderman
// in the pit below the rim (LEDGE14A_AT, default on the warped canopy's top 15 below, in sight from the stand, within the
// hunt's approach of 16), held still (its movement speed's base -1, as 13i's) and made angry at the bot by a blow of 1 named
// the bot's. Then the hunt's fight (endermanFight.ts fightEnderman with the hunt's options: endermen.ts fightOne) for
// LEDGE14A_MS (20 s) or until the body lands 5 or more below the stand. Every tick kept (the feet, the speed, the look, the
// steering's keys and the guard's, the plugin's next node). One LEDGE14A line of JSON a rep: fell, the fall, the health, the
// most the look stood off the plugin's way in the walk, the fight's words. LEDGE14A_REPS (10), LEDGE14A_ALTERNATE=1 (the
// default): odd reps the fix (fightKnobs.walkOwnLook on), even the line (off); LEDGE14A_LABEL with ALTERNATE=0 (the knob as
// ENDERMAN14A_WALK_LOOK has it); LEDGE14A_REFLEXES=1 the reflexes on; LEDGE14A_OUT a directory for each rep's ticks; a stop
// file LEDGE14A_STOP ends the reps between two. LEDGE14A_ALTERNATE=guard: the reps alternate the guard's half rule instead
// (lavaGuard.ts halfFallsOn, LAVA_GUARD_HALF_FALLS: odd on, even off), the fight's look as ENDERMAN14A_WALK_LOOK has it (off:
// the line's look, the walk off the rim the guard alone stands against). LEDGE14A_ALTERNATE=both: both knobs together, odd reps
// the round's whole fix (the look and the half rule on), even df303ec1's paths (both off).
// Run with: npx tsx tools/coordinator/lockrun.ts 2 "14a ledge" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/ledgeFight14a.itest.ts
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Entity } from "prismarine-entity";
import { fightEnderman, fightKnobs } from "./endermanFight";
import { APPROACH_FROM, OUT_OF_REACH_END_MS } from "./endermen";
import { FallTracker } from "./fallLog";
import { inventoryCount } from "./items";
import { halfFallsOn, lavaGuardOf } from "./lavaGuard";
import { OPEN, VANILLA, setPerception } from "./perception";
import { readyShield } from "./shield";
import { entityInSight } from "./sight";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const SITE = "14a-z13k-ledge";
const REPS = Math.max(1, Number(process.env.LEDGE14A_REPS ?? 10));
const ALTERNATE = (process.env.LEDGE14A_ALTERNATE ?? "1") !== "0" && process.env.LEDGE14A_ALTERNATE !== "guard";
const ALTERNATE_GUARD = process.env.LEDGE14A_ALTERNATE === "guard" || process.env.LEDGE14A_ALTERNATE === "both";
const LABEL = process.env.LEDGE14A_LABEL ?? (fightKnobs.walkOwnLook ? "fix" : "line");
const CASE_MS = Number(process.env.LEDGE14A_MS ?? 20_000);
const REFLEXES = process.env.LEDGE14A_REFLEXES === "1";
const OUT = process.env.LEDGE14A_OUT ?? "";
const STOP = process.env.LEDGE14A_STOP ?? "";
/** The run's stand: 68 ticks still there before the walk (the fall record's first ticks). */
const STAND = { x: 1307.9, y: 58, z: 1762.3 };
const [AX, AY, AZ] = (process.env.LEDGE14A_AT ?? "1309.5,43,1764.5").split(",").map(Number);
const AT = { x: AX, y: AY, z: AZ };
const TAG = "e14a";
/** The fight's own time in the hunt (endermen.ts FIGHT_MS). */
const FIGHT_MS = 30_000;
const BOX_SEL = "x=1280,y=20,z=1735,dx=60,dy=60,dz=60";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
let laid = false;
let spawning: string | null = null;

before(async () => {
  arena = await openArena("Ledge14aBot");
  const rule = await arena.cmd("gamerule spawn_mobs").catch(() => "");
  spawning = /true|false/.exec(rule)?.[0] ?? null;
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("difficulty easy");
});

after(async () => {
  if (arena) setPerception(arena.bot, OPEN);
  arena?.body.reflexes.stop();
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  if (spawning) await arena?.cmd(`gamerule spawn_mobs ${spawning}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

interface Tick {
  t: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  g: boolean;
  yaw: number;
  keys: string;
  real: string;
  queued: boolean;
  node: string;
  /** The look the physics moved by this tick off the way to the plugin's next node (its live plan's first), degrees (null: none). */
  off: number | null;
}

const on = (k: Record<string, boolean>): string => Object.entries(k).filter(([, v]) => v).map(([c]) => c[0] + (c === "sprint" ? "s" : "")).join("") || "-";
const r2 = (v: number): number => Math.round(v * 100) / 100;

function creepy(e: Entity): boolean {
  const keys = (arena.bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).enderman?.metadataKeys;
  const i = keys ? keys.indexOf("creepy") : -1;
  return i >= 0 && (e.metadata as unknown[] | undefined)?.[i] === true;
}

function worn(item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** z13k-s2's kit at the fall (its last state line): the armour, the shield, the sword, the food, the tools. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as Array<[string, string]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, 0.7)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.8)}`);
  const hotbar: Array<[string, number]> = [["iron_sword", 1], ["stone_pickaxe", 1], ["netherrack", 64], ["cooked_porkchop", 9], ["cooked_beef", 4], ["water_bucket", 1], ["birch_log", 16], ["gravel", 16], ["bow", 1]];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(hotbar[i][0])} ${hotbar[i][1]}`);
  for (const [item, n] of [["netherrack", 51], ["shield", 2], ["stone_pickaxe", 1], ["arrow", 16], ["spruce_boat", 2], ["blaze_rod", 8], ["iron_helmet", 1], ["flint_and_steel", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && inventoryCount(bot, "blaze_rod") === 8, "the run's kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

async function summonStill(): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  const out = await nether(`summon minecraft:enderman ${AT.x} ${AT.y} ${AT.z} {PersistenceRequired:1b,NoAI:1b,Tags:["${TAG}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "enderman" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(AT.x, AT.y, AT.z)) < 3)), "the enderman at the client", 10000);
  // Still (13i): its movement speed's base -1 (the anger adds to it); its goals run: it turns to the bot, strikes at hand.
  await nether(`attribute @e[type=minecraft:enderman,tag=${TAG},limit=1] minecraft:movement_speed base set -1`);
  await nether(`data merge entity @e[type=minecraft:enderman,tag=${TAG},limit=1] {NoAI:0b}`);
  await sleep(400);
  for (let i = 0; i < 4 && !creepy(bot.entities[found!.id] ?? found!); i++) {
    await nether(`damage @e[type=minecraft:enderman,tag=${TAG},limit=1] 1 minecraft:player_attack by ${bot.username}`);
    await eventually(() => !!bot.entities[found!.id] && creepy(bot.entities[found!.id]), "the enderman angry at the bot", 1500).catch(() => undefined);
  }
  return bot.entities[found!.id] ?? found!;
}

describe("14a: the hunt's fight on the warped pit's rim, as z13k-s2 met it", () => {
  const lines: string[] = [];
  after(() => {
    for (const l of lines) console.log(l);
  });
  for (let rep = 1; rep <= REPS; rep++) {
    test(`rep ${rep}: the fight with an angry enderman 15 below in the pit, from the rim's stand`, { timeout: 240_000 }, async (t) => {
      if (STOP && fs.existsSync(STOP)) {
        t.skip("the stop file is there");
        return;
      }
      if (ALTERNATE) fightKnobs.walkOwnLook = rep % 2 === 1;
      if (ALTERNATE_GUARD) process.env.LAVA_GUARD_HALF_FALLS = rep % 2 === 1 ? "on" : "off";
      const look = fightKnobs.walkOwnLook ? "look-fix" : "look-line";
      const label = ALTERNATE ? (rep % 2 === 1 ? "fix" : "line") : ALTERNATE_GUARD ? `${look}, guard-half ${rep % 2 === 1 ? "on" : "off"}` : LABEL;
      const bot = arena.bot;
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      bot.clearControlStates();
      if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
      setPerception(bot, VANILLA);
      const site = readSite(SITE);
      if (!laid) {
        await laySite(nether, site);
        laid = true;
      }
      await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
      await nether(`tp {bot} ${STAND.x} ${STAND.y} ${STAND.z} -36 40`);
      await eventually(() => String(bot.game.dimension).includes("nether") && Math.hypot(bot.entity.position.x - STAND.x, bot.entity.position.z - STAND.z) < 0.3 && bot.entity.onGround, "at the stand", 30000);
      // What an earlier rep dug or broke, back as the fixture has it (a second round for what the first one's set let fall).
      const patched = await patchSite(nether, site, (p) => bot.blockAt(p), 3, 1500);
      await nether(`tp {bot} ${STAND.x} ${STAND.y} ${STAND.z} -36 40`);
      await runKit();
      await arena.cmd("effect clear {bot}");
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
      await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
      await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
      await sleep(600);
      for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "enderman") delete bot.entities[e.id];
      const mob = await summonStill();
      await sleep(800);
      const p0 = bot.entity.position.clone();
      const seen = entityInSight(bot, mob);
      const angry = creepy(bot.entities[mob.id] ?? mob);
      const distance = mob.position.distanceTo(p0);
      const guard = lavaGuardOf(bot);
      const stats0 = guard?.stats() ?? null;
      const t0 = Date.now();
      const ticks: Tick[] = [];
      const notes: string[] = [];
      const note = (s: string): void => void notes.push(`${((Date.now() - t0) / 1000).toFixed(2)} ${s}`);
      // The plugin's plan, the array it walks and shifts at its nodes (its next node first).
      let plan: Array<{ x: number; y: number; z: number }> = [];
      const onPath = (r: { status?: string; path?: Array<{ x: number; y: number; z: number; toPlace?: unknown[]; toBreak?: unknown[] }> }): void => {
        const p = r.path ?? [];
        plan = p;
        note(`path ${r.status} ${p.length}: ${p.slice(0, 5).map((n) => `${Math.floor(n.x)},${Math.floor(n.y)},${Math.floor(n.z)}${n.toBreak?.length ? "+d" : ""}${n.toPlace?.length ? "+p" : ""}`).join(" ")}`);
      };
      const tracker = new FallTracker();
      let fall: { blocks: number; from: string; to: string; healthBefore: number } | null = null;
      let healthBefore = bot.health;
      let landedAt: number | null = null;
      let prev = Date.now();
      let walkTicks = 0;
      let mostOff = 0;
      const onTick = (): void => {
        const e = bot.entity;
        if (!e?.position) return;
        const now = Date.now();
        let off: number | null = null;
        const n0 = plan[0];
        const next = n0 ? { x: n0.x, z: n0.z, text: `${Math.floor(n0.x)},${Math.floor(n0.y)},${Math.floor(n0.z)}` } : null;
        if (next && bot.pathfinder.isMoving()) {
          const toNode = Math.atan2(-(next.x - e.position.x), -(next.z - e.position.z));
          off = Math.round((Math.abs(Math.atan2(Math.sin(e.yaw - toNode), Math.cos(e.yaw - toNode))) * 180) / Math.PI);
        }
        const keys = bot.controlState as unknown as Record<string, boolean>;
        if (keys.forward) {
          walkTicks += 1;
          if (off !== null) mostOff = Math.max(mostOff, off);
        }
        ticks.push({ t: now - t0, x: r2(e.position.x), y: r2(e.position.y), z: r2(e.position.z), vx: r2(e.velocity.x), vy: r2(e.velocity.y), vz: r2(e.velocity.z), g: e.onGround, yaw: Math.round((e.yaw * 180) / Math.PI), keys: on(keys), real: guard ? on(guard.real() as unknown as Record<string, boolean>) : "?", queued: Boolean((bot as unknown as { jumpQueued?: boolean }).jumpQueued), node: next?.text ?? "", off });
        const r = tracker.step({ gap: now - prev, x: e.position.x, y: e.position.y, z: e.position.z, ground: e.onGround, liquid: null, keys: on(keys) });
        prev = now;
        if (e.onGround) healthBefore = Math.max(healthBefore, bot.health);
        if (r && !fall) {
          fall = { blocks: r.blocks, from: `${r.from.x},${r.from.y},${r.from.z}`, to: `${r.to.x},${r.to.y},${r.to.z}`, healthBefore };
          landedAt = now;
          note(`fall ${r.blocks} from ${fall.from} to ${fall.to}`);
        }
      };
      const onGuard = (s: unknown): void => note(`guard: ${String(s)}`);
      const onStep = (s: unknown): void => note(`step: ${String(s)}`);
      const onEdge = (s: unknown): void => note(`edge: ${String(s)}`);
      const onHealth = (): void => note(`health ${bot.health.toFixed(1)}`);
      // First of the tick's listeners (before the plugin's): the look and the keys the physics just moved the body by.
      bot.prependListener("physicsTick", onTick);
      bot.on("path_update" as never, onPath as never);
      bot.on("lava_guard" as never, onGuard as never);
      bot.on("step_held" as never, onStep as never);
      bot.on("edge_hold" as never, onEdge as never);
      bot.on("health", onHealth);
      if (REFLEXES) arena.body.reflexes.start();
      const stop = new AbortController();
      const watch = setInterval(() => {
        if (landedAt !== null && Date.now() - landedAt > 800) stop.abort("landed below the rim");
        else if (Date.now() - t0 > CASE_MS) stop.abort("the case's time");
      }, 100);
      let words = "";
      try {
        const fought = await fightEnderman(arena.body.context(stop.signal), mob.id, { timeoutMs: FIGHT_MS, notComingMs: OUT_OF_REACH_END_MS, approachWithin: APPROACH_FROM });
        words = fought.text;
      } catch (error) {
        words = `stopped: ${error instanceof Error ? error.message.slice(0, 120) : String(error)}`;
      } finally {
        clearInterval(watch);
        if (REFLEXES) {
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
        }
        bot.pathfinder.setGoal(null);
        bot.clearControlStates();
        await sleep(600);
        bot.removeListener("physicsTick", onTick);
        bot.removeListener("path_update" as never, onPath as never);
        bot.removeListener("lava_guard" as never, onGuard as never);
        bot.removeListener("step_held" as never, onStep as never);
        bot.removeListener("edge_hold" as never, onEdge as never);
        bot.removeListener("health", onHealth);
      }
      const end = bot.entity.position;
      const lowest = ticks.reduce((m, k) => Math.min(m, k.y), Infinity);
      const f = fall as { blocks: number; from: string; to: string; healthBefore: number } | null;
      const row = {
        rep,
        label,
        fell: f !== null,
        fall: f?.blocks ?? 0,
        from: f?.from ?? null,
        to: f?.to ?? null,
        health: { before: r2(f?.healthBefore ?? 20), after: r2(bot.health) },
        lowestY: r2(lowest),
        end: `${r2(end.x)},${r2(end.y)},${r2(end.z)}`,
        walkTicks,
        mostOffPlan: mostOff,
        start: { seen, angry, distance: r2(distance) },
        patched,
        // The guard's work in the rep (its vetoes, the physics ticks it followed, its time); its half rule on or off (LAVA_GUARD_HALF_FALLS).
        guard: (() => {
          const s1 = guard?.stats();
          return s1 && stats0 ? { half: halfFallsOn(), checks: s1.checks - stats0.checks, vetoes: s1.vetoes - stats0.vetoes, simulated: s1.simulated - stats0.simulated, ms: Math.round(s1.ms - stats0.ms) } : null;
        })(),
        fight: words.slice(0, 160)
      };
      const line = `LEDGE14A ${JSON.stringify(row)}`;
      lines.push(line);
      console.log(line);
      if (OUT) {
        fs.mkdirSync(OUT, { recursive: true });
        fs.writeFileSync(path.join(OUT, `rep${String(rep).padStart(2, "0")}-${label}.json`), JSON.stringify({ row, notes, ticks }, null, 0));
      }
      await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
      if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true").catch(() => undefined);
    });
  }
});
