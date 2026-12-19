// Round 12t on the server (docs/phases/12t.md), the second death: z11q-s6 (the line fb9651a, server 6, 195.9 min, "tried to swim
// in lava to escape Wither Skeleton"). In the Nether with a golden helmet, iron chest, legs and boots, an iron sword, a shield,
// 12 pearls and 8 blaze rods, walking back to its portal along a fortress bridge 45 over the lava sea: flee_group ran from two
// wither skeletons north to the bridge's broken end and down onto its tip, a column of bricks one wide ((742, 72, 1236..1242)
// under the feet at 73), and ended with the nearest 2 behind; the model's goTo began; a blow (the shield down) pushed the bot
// onto the tip's last brick; fight_close at health 11 ("within reach, fought rather than hidden from": stepBackFromEdge found no
// stand within 2) raised the shield, and the next blow 0.3 s into it pushed the bot 0.6 north-west off the tip: 45 down.
// The fixture 12t-z11q-s6-bridge (read from a copy of server 6's world.z11q-s6-death region files).
//
// Cases (TIP12T names them, a comma list, all by default; TIP12T_REPS the reps of each, default 2):
//   tip   the flight's end: the bot on the tip where flee_group left it (742.5, 73, 1237.5), health 12, looking at the nearer
//         skeleton; the two wither skeletons where the run's were then (743.3, 74, 1238.6) and 3 behind it (744.5, 74, 1240.5),
//         woken at once; the model's next program as in the run (turn 324: goTo (755, 75, 1301) back along the bridge), then
//         mc.wait to 20 s.
// One MEASURE line a rep. Asserted (TIP12T_ASSERT, default on): alive, no fall into the lava, never in it. Needs a running
// server (MC_SERVER, under lockrun); the place is laid from the fixture at its own coordinates in the Nether.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Entity } from "prismarine-entity";
import type { Vec3Like } from "../core/worldState";
import { recordFalls, type FallRecord } from "./fallLog";
import { inLavaNow } from "./lavaEscape";
import { howKnown } from "./mobKnown";
import { entityInSight } from "./sight";
import { entityInReach } from "./vanilla";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, siteCells, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.TIP12T ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.TIP12T_REPS ?? 2);
const CHECK = process.env.TIP12T_ASSERT !== "0";
const TREE = process.env.TIP12T_TREE ?? "fix";
const TAG = "tip12t";

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const falls: FallRecord[] = [];
let deaths = 0;
/** The bot's own velocity packets, read raw (blocks a tick). */
const pushes: Array<{ t: number; x: number; y: number; z: number }> = [];

const SHORE = readSite("12t-z11q-s6-bridge");
/** Ghasts and their fireballs within 100 of the spot (the open lava sea round it). */
const GHASTS = "x=642,y=0,z=1137,dx=200,dy=128,dz=200";
const boxOf = (f: typeof SHORE): string => `x=${f.kept.x0},y=${f.kept.y0},z=${f.kept.z0},dx=${f.kept.x1 - f.kept.x0},dy=${f.kept.y1 - f.kept.y0 + 20},dz=${f.kept.z1 - f.kept.z0}`;

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${TREE} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("BridgeTipBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("entity_velocity", (p) => {
    const v = p.velocity as { x: number; y: number; z: number } | undefined;
    if (!arena.bot.entity || p.entityId !== arena.bot.entity.id || !v) return;
    if (Math.hypot(v.x, v.z) >= 0.05) pushes.push({ t: Date.now(), x: v.x, y: v.y, z: v.z });
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${boxOf(SHORE)}]`).catch(() => undefined);
  await unloadSite((c) => nether(c), SHORE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await atMost(arena.body.reflexes.settled(), 15000);
  setReacting(arena.bot, null);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
});

/** z11q-s6's kit: a golden helmet, iron, an iron sword, a shield in the off hand, 12 pearls, 8 blaze rods, netherrack, food. */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("wooden_pickaxe");
  await h.give("netherrack", 64);
  await h.give("netherrack", 35);
  await h.give("ender_pearl", 12);
  await h.give("blaze_rod", 8);
  await h.give("cooked_mutton", 4);
  await h.give("shield", 1);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour on");
}

/** Full health and food. */
async function heal(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => arena.bot.health >= 19.9 && arena.bot.food >= 20, "full health and food", 5000).catch(() => undefined);
}

/** Where flee_group left the bot: the bridge's broken tip (its state at -5.7 s: (743, 73, 1238); the first blow's: (742.5, 73, 1237.5)). */
const TIP_AT = { x: 742.5, y: 73, z: 1237.5 };
/** The wither skeletons then (#34016 at the first blow, #34028 3.2 off at -4.8 s), on the bridge a block up. */
const SKELETON_NEAR = { x: 743.3, y: 74, z: 1238.6 };
const SKELETON_BEHIND = { x: 744.5, y: 74, z: 1240.5 };
/** The model's program after the flight (turn 324): back along the bridge. */
const MODEL_GOAL = { x: 755, y: 75, z: 1301 };
/** The cells round the tip where a reaction's blocks would go (counted after each rep). */
const NEAR = { x0: 736, x1: 750, y0: 70, y1: 78, z0: 1230, z1: 1248 };

let laid = false;

/** The place as the fixture has it: laid once a file (the run's own world, so only what reps changed), patched before each rep. */
async function layTheShore(): Promise<void> {
  const t0 = Date.now();
  if (!laid) {
    await laySite((c) => nether(c), SHORE);
    laid = true;
  }
  await nether(`kill @e[type=!minecraft:player,${boxOf(SHORE)}]`);
  console.log(`${TAG}: laid z11q-s6's bridge in ${Math.round((Date.now() - t0) / 1000)} s`);
}

const stateName = (state: string): string => state.replace(/^minecraft:/, "").replace(/\[.*$/, "");

async function patchTheShore(): Promise<void> {
  const differ = siteCells(SHORE).filter(({ p, state }) => {
    const b = arena.bot.blockAt(p);
    return b && b.name !== stateName(state);
  });
  const set = await patchSite((c) => nether(c), SHORE, (p) => arena.bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells; before: ${differ.slice(0, 8).map(({ p, state }) => `${p.x},${p.y},${p.z} ${arena.bot.blockAt(p)?.name}->${stateName(state)}`).join(" ")}`);
}

/** The cells near the spot that differ from the fixture now (a walk's blocks, a dug block). */
function changedNear(): string[] {
  const out: string[] = [];
  for (const { p, state } of siteCells(SHORE)) {
    if (p.x < NEAR.x0 || p.x > NEAR.x1 || p.y < NEAR.y0 || p.y > NEAR.y1 || p.z < NEAR.z0 || p.z > NEAR.z1) continue;
    const b = arena.bot.blockAt(p);
    const was = stateName(state);
    // Lava's own runs and the forest's plants are not the bot's.
    if (b && b.name !== was && !(b.name === "lava" && was === "lava")) out.push(`${p.x},${p.y},${p.z} ${was}->${b.name}`);
  }
  return out;
}

async function toPlace(p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  const there = (): boolean => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05;
  for (let attempt = 0; attempt < 2 && !there(); attempt++) {
    await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
    await eventually(there, "at the place", 15000).catch(() => undefined);
  }
  await eventually(there, "at the place", 15000);
}

interface Watch {
  t0: number;
  started: string[];
  ended: string[];
  programs: string[];
  falls: string[];
  fallTicks: string;
  lavaTicks: number;
  lowest: number;
  highest: number;
  minHealth: number;
  died: boolean;
  pushes: string[];
  lavaWith: string;
  /** Each wither skeleton's swing: when, how far, the bot's place, on the ground or not, the shield, the reaction under way. */
  swings: string[];
  /** The hurts by a wither skeleton (open blows). */
  hurts: string[];
  /** Blocks the bot placed (the scaffold blocks' count going down): when, where the bot was, the shield. */
  placed: string[];
  fences: string[];
  stop(): void;
}

const SCAFFOLD = new Set(["netherrack"]);

function scaffoldCount(): number {
  return arena.bot.inventory.items().filter((i) => SCAFFOLD.has(i.name)).reduce((n, i) => n + i.count, 0);
}

function watch(origin: Vec3Like): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const pushes0 = pushes.length;
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => `(${r1(bot.entity.position.x - origin.x)},${r1(bot.entity.position.y - origin.y)},${r1(bot.entity.position.z - origin.z)})`;
  const skeleton = (): { d: number; p: Vec3 } | null => {
    const e = Object.values(bot.entities)
      .filter((x) => x.name === "wither_skeleton" && x.position)
      .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
    return e ? { d: r1(e.position.distanceTo(bot.entity.position)), p: e.position } : null;
  };
  let current: string | null = null;
  let count = scaffoldCount();
  const w: Watch = { t0, started: [], ended: [], programs: [], falls: [], fallTicks: "", lavaTicks: 0, lowest: bot.entity.position.y, highest: bot.entity.position.y, minHealth: bot.health, died: false, pushes: [], lavaWith: "", swings: [], hurts: [], placed: [], fences: [], stop: () => undefined };
  const onStart = (d: { name: string; why: string }): void => {
    current = d.name;
    console.log(`${TAG}: ${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 120)}`);
    const g = skeleton();
    w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)} skeleton ${g?.d ?? "?"}: ${String(d.why).slice(0, 170)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    current = null;
    console.log(`${TAG}: ${at()} end ${d.name} ${where()}: ${String(d.outcome).slice(0, 300)}`);
    w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 600)}`);
  };
  const onSwing = (e: Entity): void => {
    if (e.name !== "wither_skeleton" || !e.position || !bot.entity) return;
    w.swings.push(`${at()} #${e.id % 1000} from ${r1(e.position.distanceTo(bot.entity.position))} at ${where()} ${bot.entity.onGround ? "ground" : "air"} shield ${bot.usingHeldItem ? "up" : "down"} ${current ?? "none"}`);
  };
  let last = bot.health;
  const onHealth = (): void => {
    if (bot.health < last - 0.01 && bot.health > 0) {
      const g = skeleton();
      const lava = !!(bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava;
      if (!lava && g && g.d < 5) w.hurts.push(`${at()} ${r1(last - bot.health)} from ${g.d} at ${where()} ${bot.entity.onGround ? "ground" : "air"} ${current ?? "none"} shield ${bot.usingHeldItem ? "up" : "down"}`);
    }
    last = bot.health;
  };
  const onFence = (what: string): void => void w.fences.push(`${at()} ${String(what).slice(0, 300)}`);
  const onProgram = (): void => void w.programs.push(`${at()} start ${where()}${inLavaNow(bot) ? " IN LAVA" : ""}`);
  const onProgramEnd = (d: { status: string; ms: number }): void => void w.programs.push(`${at()} end ${d.status} after ${d.ms} ms ${where()}`);
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    w.lowest = Math.min(w.lowest, bot.entity.position.y);
    w.highest = Math.max(w.highest, bot.entity.position.y);
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    const n = scaffoldCount();
    if (n < count && bot.health > 0) w.placed.push(`${at()} ${count - n} at ${where()} ${bot.entity.onGround ? "ground" : "air"} shield ${bot.usingHeldItem ? "up" : "down"} ${current ?? "none"} skeleton ${skeleton()?.d ?? "-"}`);
    count = n;
    if ((bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava) {
      if (w.lavaTicks === 0) {
        const g = skeleton();
        w.lavaWith = `${at()} ${g ? `a wither skeleton ${g.d} off` : "none alive"}`;
      }
      w.lavaTicks += 1;
    }
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("program_start" as never, onProgram as never);
  bot.on("program_end" as never, onProgramEnd as never);
  bot.on("entitySwingArm", onSwing);
  bot.on("rim_fence" as never, onFence as never);
  bot.on("physicsTick", onTick);
  bot.on("health", onHealth);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("program_start" as never, onProgram as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("entitySwingArm", onSwing);
    bot.removeListener("rim_fence" as never, onFence as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
    w.died = deaths > deaths0;
    w.falls = falls.slice(falls0).filter((f) => f.blocks >= 4).map((f) => `${f.blocks} from (${r1(f.from.x - origin.x)},${r1(f.from.y - origin.y)},${r1(f.from.z - origin.z)}) into ${f.landedIn}`);
    const first = falls.slice(falls0).find((f) => f.blocks >= 4);
    const lastGround = first ? first.ticks.map((t) => t.split(" ")[4]).lastIndexOf("g") : -1;
    w.fallTicks = first ? first.ticks.slice(Math.max(0, lastGround - 24), lastGround + 6).join(" | ") : "";
    w.pushes = pushes.slice(pushes0).map((p) => `${((p.t - t0) / 1000).toFixed(2)}s (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)})`);
  };
  return w;
}

/** The program the bot stands in until `until`; a cut one is followed by the model's next after `turnMs`. */
/** At most `ms` of `p` (a program waits to start behind a reaction that holds, the walls' low hold till healed: the drill goes on). */
async function atMost<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([p, new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), ms)))]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function standing(until: number, turnMs: number): Promise<void> {
  while (Date.now() < until - 500) {
    const left = until - Date.now();
    const r = await atMost(arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => null), left + 3000);
    if (r?.status === "interrupted") await sleep(turnMs);
    else await sleep(300);
    if (arena.bot.health <= 0) return;
  }
}

for (const kind of ["tip"] as const) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`${kind} ${rep}: z11q-s6's broken bridge end over the lava sea, two wither skeletons following the flight onto its tip: no fall`, { skip: !want(kind), timeout: 300_000 }, async () => {
      const bot = arena.bot;
      await layTheShore();
      await kit();
      await toPlace(TIP_AT, 0);
      await eventually(() => bot.entity.onGround, "on the ground", 10000);
      await patchTheShore();
      await toPlace(TIP_AT, 0);
      await eventually(() => bot.entity.onGround, "on the ground", 10000);
      await heal();
      await nether(`kill @e[type=!minecraft:player,${boxOf(SHORE)}]`);
      await sleep(500);
      const sweepGhasts = (): void => {
        void nether(`kill @e[type=minecraft:ghast,${GHASTS}]`).catch(() => undefined);
        void nether(`kill @e[type=minecraft:fireball,${GHASTS}]`).catch(() => undefined);
      };
      sweepGhasts();
      const sweep = setInterval(() => {
        void nether(`kill @e[type=!minecraft:player,type=!minecraft:wither_skeleton,type=!minecraft:item,${boxOf(SHORE)}]`).catch(() => undefined);
        sweepGhasts();
      }, 1500);
      const summon = (p: Vec3Like, tag: string): Promise<string> =>
        summonArmed(nether, `summon minecraft:wither_skeleton ${p.x} ${p.y} ${p.z} {NoAI:1b,PersistenceRequired:1b,Tags:["${TAG}","${tag}"],equipment:{mainhand:{id:"minecraft:stone_sword",count:1}},Rotation:[180f,0f]}`);
      console.log(`${TAG}: summoned ${await summon(SKELETON_NEAR, "near")} / ${await summon(SKELETON_BEHIND, "behind")}`);
      await eventually(() => Object.values(bot.entities).filter((e) => e.name === "wither_skeleton").length >= 2, "the skeletons seen", 5000);
      // The run's health at the flight's end (12, the wither's hurts on the way): 8 of magic (the armour takes none of it).
      console.log(`${TAG}: ${await arena.cmd("damage {bot} 8 minecraft:magic")}`);
      await eventually(() => bot.health <= 12.5, "health 12", 5000).catch(() => undefined);
      const near = Object.values(bot.entities).find((e) => e.name === "wither_skeleton");
      if (near) await bot.lookAt(near.position.offset(0, 1.5, 0), true);
      arena.body.reflexes.start();
      let w: Watch | null = null;
      try {
        w = watch(TIP_AT);
        const until = Date.now() + 20000;
        void nether(`execute as @e[type=minecraft:wither_skeleton,tag=${TAG}] run data merge entity @s {NoAI:0b}`).catch(() => "");
        // What the reflexes' triggers read of the skeletons in the first 1.6 s (mobKnown.ts howKnown, the sword's reach, the sight).
        const t0 = Date.now();
        const probe = setInterval(() => {
          if (Date.now() - t0 > 1600 || !bot.entity) return clearInterval(probe);
          const seen = Object.values(bot.entities)
            .filter((e) => e.name === "wither_skeleton" && e.position)
            .map((e) => `#${e.id % 1000} ${r1(e.position.distanceTo(bot.entity.position))} ${howKnown(bot, e) ?? "unknown"} reach ${entityInReach(bot, e).ok ? "y" : "n"} sight ${entityInSight(bot, e) ? "y" : "n"}`);
          console.log(`${TAG}: probe ${((Date.now() - t0) / 1000).toFixed(2)}s yaw ${r1(bot.entity.yaw)} ${seen.join(" | ")}`);
        }, 100);
        const r = await atMost(arena.body.runProgram(`const r = await mc.goTo({ x: ${MODEL_GOAL.x}, y: ${MODEL_GOAL.y}, z: ${MODEL_GOAL.z} }, { range: 4, timeoutMs: 90000 }); return r;`, { timeoutMs: 18000 }).catch(() => null), 20000);
        if (r?.status === "interrupted") await sleep(4000);
        if (bot.health > 0) await standing(until, 4000);
      } finally {
        clearInterval(sweep);
      }
      await sleep(1500);
      arena.body.reflexes.stop();
      await atMost(arena.body.reflexes.settled(), 15000);
      w?.stop();
      if (!w) throw new Error("no watch");
      const left = (await nether(`execute if entity @e[type=minecraft:wither_skeleton,tag=${TAG},${boxOf(SHORE)}]`).catch(() => "")).match(/Count: (\d+)/)?.[1] ?? "0";
      const p = bot.entity.position;
      result(kind, rep, {
        died: w.died,
        falls: w.falls,
        fallTicks: w.fallTicks,
        lavaTicks: w.lavaTicks,
        lavaWith: w.lavaWith,
        lowest: r1(w.lowest - TIP_AT.y),
        minHealth: r1(w.minHealth),
        at: `(${r2(p.x)},${r2(p.y)},${r2(p.z)})`,
        skeletonsLeft: left,
        placed: w.placed.slice(0, 10),
        changed: changedNear().slice(0, 12),
        swings: w.swings.slice(0, 12),
        hurts: w.hurts.slice(0, 8),
        pushes: w.pushes.slice(0, 10),
        started: w.started,
        ended: w.ended,
        programs: w.programs
      });
      await nether(`kill @e[type=!minecraft:player,${boxOf(SHORE)}]`);
      if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
      if (CHECK) {
        assert.ok(!w.died, "alive");
        assert.ok(!w.falls.some((f) => / into lava$/.test(f)), `no fall into the lava: ${w.falls.join("; ")}`);
        assert.equal(w.lavaTicks, 0, "never in the lava");
      }
    });
  }
}
