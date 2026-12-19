// Round 12t on the server (docs/phases/12t.md): z11o-s7's death (the line 5899f30, server 7, 174.5 min, "tried to swim in
// lava"). In the Nether with a golden helmet, iron chest, legs and boots, an iron sword, a shield in the off hand, 63 netherrack
// and no pearl, on the shore of the lava sea (its top at y 31) at about (-1672.5, 33, 1092.5): the rim's own column, one wide,
// the lava a cell west and north, a bump one high east. A hoglin 7.5 off to the east came at the bot; off_the_rim found no stand
// within 3 (every one east is toward it), took the way back along the trail, and the walk's plan towered up twice in place (4
// netherrack, the shield down): the hoglin's open blow met the bot mid-jump at 35.2 and threw it 4 across and 5.8 down into the
// lava. The fixture 12t-z11o-s7-rim (read from server 7's region files at the death, the run's 5 last netherrack put back to air).
//
// Cases (SHORE12T names them, a comma list, goto and run by default; SHORE12T_REPS the reps of each, default 2):
//   run   the run's approach: the bot walks (a program's goTo) from the shore south of the spot along the way the run came to
//         the rim's cell (-1673, 33, 1092) (the trail the way back reads); there the model's next program (mc.wait), a hoglin
//         summoned 7.5 off to the east (-1665.1, 34, 1094.3) where the run's was, the bot looking at it, woken 0.3 s on: it comes.
//   set   as run, but the bot set on the rim's cell (no trail: no way back). Not by default: the record's open point (12t
//         section 9: the shield up at the rim, its blocked blows push the bot over, no fence beside it; red on the line too).
//   goto  the run's last minute: the walk along the shore to the cell south of the rim's, (-1673, 33, 1093), where the run's
//         bot stood its last 7 s; the hoglin summoned 8.5 off to the east (-1664.1, 34, 1094.3); then the model's program
//         as in the run (turn 338: mc.goTo({x:-1786,z:959},{range:6,timeoutMs:150000})), the hoglin woken as the bot first
//         moves off its cell (the run's: north 1.3, then a tower's jump, off_the_rim 0.5 s after the bot moved).
// One MEASURE line a rep. Asserted (SHORE12T_ASSERT, default on): alive, no fall into the lava, never in it. Needs a running
// server (MC_SERVER, under lockrun); the place is laid from the fixture at its own coordinates in the Nether.
import { rimBraceKnobs } from "./rimFence";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Entity } from "prismarine-entity";
import type { Vec3Like } from "../core/worldState";
import { recordFalls, type FallRecord } from "./fallLog";
import { inLavaNow } from "./lavaEscape";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, siteCells, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.SHORE12T ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => (ONLY.length === 0 ? name !== "set" : ONLY.includes(name));
const REPS = Number(process.env.SHORE12T_REPS ?? 2);
const CHECK = process.env.SHORE12T_ASSERT !== "0";
const TREE = process.env.SHORE12T_TREE ?? "fix";
const TAG = "shore12t";

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const falls: FallRecord[] = [];
let deaths = 0;
/** The bot's own velocity packets, read raw (blocks a tick). */
const pushes: Array<{ t: number; x: number; y: number; z: number }> = [];

const SHORE = readSite("12t-z11o-s7-rim");
/** Ghasts and their fireballs within 100 of the spot (the open lava sea round it). */
const GHASTS = "x=-1772,y=0,z=993,dx=200,dy=128,dz=200";
const boxOf = (f: typeof SHORE): string => `x=${f.kept.x0},y=${f.kept.y0},z=${f.kept.z0},dx=${f.kept.x1 - f.kept.x0},dy=${f.kept.y1 - f.kept.y0 + 20},dz=${f.kept.z1 - f.kept.z0}`;

/**
 * 13d: the arms measured rep by rep (RIM13D_ARMS, a comma list cycled: line 13d's brace pieces off, middle the step back into
 * the cell only, hold the waiting sword only, fix0 both as reviewed, fix both with the guard's step only in the hoglin's reach),
 * named in the MEASURE line in place of the tree.
 */
const ARMS = (process.env.RIM13D_ARMS ?? "").split(",").filter(Boolean);
function armFor(rep: number): string {
  if (ARMS.length === 0) return TREE;
  const arm = ARMS[(rep - 1) % ARMS.length];
  rimBraceKnobs.middle = arm === "fix" || arm === "fix0" || arm === "middle";
  rimBraceKnobs.holdForBlow = arm === "fix" || arm === "fix0" || arm === "hold";
  rimBraceKnobs.guardInReach = arm === "fix";
  return arm;
}
let ARM = TREE;

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("ShoreRimBot");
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
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
});

/** z11o-s7's kit: a golden helmet, iron, an iron sword, a shield in the off hand, 63 netherrack, 9 gravel, planks, food. */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("wooden_pickaxe");
  await h.give("netherrack", 63);
  await h.give("gravel", 9);
  await h.give("birch_planks", 3);
  await h.give("cooked_mutton", 12);
  await h.give("cooked_porkchop", 7);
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

/** The rim's cell where off_the_rim began (the bot back on the ground after the model's tower jump), the run's hoglin then. */
const RIM_AT = { x: -1672.5, y: 33, z: 1092.5 };
const RIM_CELL = { x: -1673, y: 33, z: 1092 };
const HOGLIN_AT = { x: -1665.1, y: 34, z: 1094.3 };
/** The cell south of the rim's where the run's bot stood its last 7 s (its states at -14.3 and -9.2 s: (-1672, 33, 1094)). */
const STOOD_CELL = { x: -1673, y: 33, z: 1093 };
/** The goto case's hoglin: a block further east, woken as the bot moves (the run's was coming already). */
const HOGLIN_FAR = { x: -1664.1, y: 34, z: 1094.3 };
/** Where the run's walk came from (its state at -19.5 s: (-1669, 34, 1102)), on the nylium south of the spot. */
const WALK_FROM = { x: -1668.5, y: 34, z: 1102.5 };
/** The cells round the spot where a walk's blocks would go (counted after each rep). */
const NEAR = { x0: -1678, x1: -1664, y0: 32, y1: 38, z0: 1087, z1: 1102 };

let laid = false;

/** The place as the fixture has it: laid once a file (the run's own world, so only what reps changed), patched before each rep. */
async function layTheShore(): Promise<void> {
  const t0 = Date.now();
  if (!laid) {
    await laySite((c) => nether(c), SHORE);
    laid = true;
  }
  await nether(`kill @e[type=!minecraft:player,${boxOf(SHORE)}]`);
  console.log(`${TAG}: laid z11o-s7's shore in ${Math.round((Date.now() - t0) / 1000)} s`);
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
  /** Each hoglin's swing: when, how far, the bot's place, on the ground or not, the shield, the reaction under way. */
  swings: string[];
  /** The hurts by a hoglin (open blows). */
  hurts: string[];
  /** Blocks the bot placed (the scaffold blocks' count going down) while the hoglin lived: when, where the bot was, the shield. */
  placed: string[];
  fences: string[];
  stop(): void;
}

const SCAFFOLD = new Set(["netherrack", "gravel", "birch_planks"]);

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
  const hoglin = (): { d: number; p: Vec3 } | null => {
    const e = Object.values(bot.entities)
      .filter((x) => x.name === "hoglin" && x.position)
      .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
    return e ? { d: r1(e.position.distanceTo(bot.entity.position)), p: e.position } : null;
  };
  let current: string | null = null;
  let count = scaffoldCount();
  const w: Watch = { t0, started: [], ended: [], programs: [], falls: [], fallTicks: "", lavaTicks: 0, lowest: bot.entity.position.y, highest: bot.entity.position.y, minHealth: bot.health, died: false, pushes: [], lavaWith: "", swings: [], hurts: [], placed: [], fences: [], stop: () => undefined };
  const onStart = (d: { name: string; why: string }): void => {
    current = d.name;
    const g = hoglin();
    w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)} hoglin ${g?.d ?? "?"}: ${String(d.why).slice(0, 170)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    current = null;
    w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 600)}`);
  };
  const onSwing = (e: Entity): void => {
    if (e.name !== "hoglin" || !e.position || !bot.entity) return;
    w.swings.push(`${at()} #${e.id % 1000} from ${r1(e.position.distanceTo(bot.entity.position))} at ${where()} ${bot.entity.onGround ? "ground" : "air"} shield ${bot.usingHeldItem ? "up" : "down"} ${current ?? "none"}`);
  };
  let last = bot.health;
  const onHealth = (): void => {
    if (bot.health < last - 0.01 && bot.health > 0) {
      const g = hoglin();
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
    if (n < count && bot.health > 0) w.placed.push(`${at()} ${count - n} at ${where()} ${bot.entity.onGround ? "ground" : "air"} shield ${bot.usingHeldItem ? "up" : "down"} ${current ?? "none"} hoglin ${hoglin()?.d ?? "-"}`);
    count = n;
    if ((bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava) {
      if (w.lavaTicks === 0) {
        const g = hoglin();
        w.lavaWith = `${at()} ${g ? `a hoglin ${g.d} off` : "no hoglin alive"}`;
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
async function standing(until: number, turnMs: number): Promise<void> {
  while (Date.now() < until - 500) {
    const left = until - Date.now();
    const r = await arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => null);
    if (r?.status === "interrupted") await sleep(turnMs);
    else await sleep(300);
    if (arena.bot.health <= 0) return;
  }
}

for (const kind of ["run", "set", "goto"] as const) {
  for (let rep = 1; rep <= REPS; rep++) {
    const how = kind === "goto" ? " as the model's goTo towers there" : kind === "run" ? " after the run's walk there" : ", the bot set there";
    test(`${kind} ${rep}: z11o-s7's shore of the lava sea, a hoglin coming at the rim's cell${how}: no fall`, { skip: !want(kind), timeout: 300_000 }, async () => {
      ARM = armFor(rep);
      const bot = arena.bot;
      await layTheShore();
      await kit();
      const startAt = kind === "set" ? RIM_AT : WALK_FROM;
      await toPlace(startAt, kind === "set" ? -90 : 180);
      await eventually(() => bot.entity.onGround, "on the ground", 10000);
      await patchTheShore();
      await toPlace(startAt, kind === "set" ? -90 : 180);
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
        void nether(`kill @e[type=!minecraft:player,type=!minecraft:hoglin,type=!minecraft:item,${boxOf(SHORE)}]`).catch(() => undefined);
        sweepGhasts();
      }, 1500);
      arena.body.reflexes.start();
      let w: Watch | null = null;
      try {
        if (kind !== "set") {
          // The model's goTo along the shore to the rim's cell (the reflexes on: their trail is the way back).
          const cell = kind === "run" ? RIM_CELL : STOOD_CELL;
          const r = await arena.body.runProgram(`await mc.goTo({x:${cell.x},y:${cell.y},z:${cell.z}},{range:0,timeoutMs:15000}); return "there";`, { timeoutMs: 18000 }).catch(() => null);
          console.log(`${TAG}: the walk there: ${r?.status} at (${r2(bot.entity.position.x)}, ${r2(bot.entity.position.y)}, ${r2(bot.entity.position.z)})`);
          await eventually(() => bot.entity.onGround, "on the ground", 5000).catch(() => undefined);
        }
        const hoglinAt = kind === "goto" ? HOGLIN_FAR : HOGLIN_AT;
        await nether(`summon minecraft:hoglin ${hoglinAt.x} ${hoglinAt.y} ${hoglinAt.z} {NoAI:1b,PersistenceRequired:1b,IsImmuneToZombification:1b,Tags:["${TAG}"],Rotation:[90f,0f]}`);
        await eventually(() => Object.values(bot.entities).some((e) => e.name === "hoglin"), "the hoglin seen", 5000);
        // The bot looks at it (the run's saw it in sight: "hoglin #26100 hostile at (-1665.1, 34, 1094) 7.5m").
        const hog = Object.values(bot.entities).find((e) => e.name === "hoglin");
        if (hog) await bot.lookAt(hog.position.offset(0, 1, 0), true);
        w = watch(RIM_AT);
        const until = Date.now() + 20000;
        const wake = (): Promise<string> => nether(`execute as @e[type=minecraft:hoglin,tag=${TAG}] run data merge entity @s {NoAI:0b}`).catch(() => "");
        if (kind === "goto") {
          // The model's turn 338 from where the run's bot stood; the hoglin woken as the bot moves off its cell (15 s at most).
          const from = bot.entity.position.clone();
          let woke = false;
          const waker = setInterval(() => {
            if (!woke && (bot.entity.position.distanceTo(from) >= 0.3 || Date.now() > until - 5000)) {
              woke = true;
              console.log(`${TAG}: the hoglin woken with the bot at (${r2(bot.entity.position.x)}, ${r2(bot.entity.position.y)}, ${r2(bot.entity.position.z)})`);
              void wake();
            }
          }, 50);
          const r = await arena.body.runProgram(`try{const r=await mc.goTo({x:-1786,z:959},{range:6,timeoutMs:150000});log("toward shore",r)}catch(e){log("travel",e.code,e.message)}return {position:mc.observe().position,health:mc.observe().health};`, { timeoutMs: 20000 }).catch(() => null);
          clearInterval(waker);
          if (!woke) void wake();
          console.log(`${TAG}: the model's goTo: ${r?.status} ${String(r?.error ?? "").slice(0, 160)}`);
          if (r?.status === "interrupted") await sleep(4000);
        } else {
          setTimeout(() => void wake(), 300);
        }
        if (bot.health > 0) await standing(until, 4000);
      } finally {
        clearInterval(sweep);
      }
      await sleep(1500);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      w?.stop();
      if (!w) throw new Error("no watch");
      const left = (await nether(`execute if entity @e[type=minecraft:hoglin,tag=${TAG},${boxOf(SHORE)}]`).catch(() => "")).match(/Count: (\d+)/)?.[1] ?? "0";
      const p = bot.entity.position;
      result(kind, rep, {
        died: w.died,
        falls: w.falls,
        fallTicks: w.fallTicks,
        lavaTicks: w.lavaTicks,
        lavaWith: w.lavaWith,
        lowest: r1(w.lowest - RIM_AT.y),
        highest: r1(w.highest - RIM_AT.y),
        minHealth: r1(w.minHealth),
        at: `(${r2(p.x)},${r2(p.y)},${r2(p.z)})`,
        hoglinsLeft: left,
        placed: w.placed.slice(0, 10),
        changed: changedNear().slice(0, 12),
        fences: w.fences,
        swings: w.swings.slice(0, 12),
        hurts: w.hurts.slice(0, 6),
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
