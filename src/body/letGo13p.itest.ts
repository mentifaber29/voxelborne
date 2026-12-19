// Round 13p on the server (docs/phases/13p.md): the wait of a reaction for the program it interrupted (reflexes.ts react, up to
// 4 s on the host's busy), the blows that land in it. z12d-s8's death (the line dd97504, server 8, 237.0 min, "tried to swim in
// lava"): in the Nether with a golden helmet, iron chest, legs and boots, an iron sword and a shield, on the cap of a huge crimson
// fungus over the lava sea (the cap's wart blocks at y 43, open air north of z -2527); the model's program
// mc.goTo({x:1618,z:-2534},{range:3,timeoutMs:60000}) from (1622.5, 44, -2516.5), the bot on the cap 10 s; a baby hoglin came
// from behind (south), the defend reflex was named with it 2.6 off, the program let go a second later; its two blows (6.95 and
// 6.13 s before the death, the shield down) came in that wait, the second pushed the bot north off the cap, 15.4 down into the
// lava. The fixture 13p-z12d-s8-rim (read from server 8's world copy world.z12d-s8-death at the death).
//
// Cases (LETGO13P names them, a comma list, rim by default; LETGO13P_REPS the reps of each, default 4, line and fix alternating
// by letGo.ts's knob: odd reps the line, even reps the fix):
//   rim    the run's: the model's goTo from where off_the_rim left the bot; once it has stood on the cap 9 s (the run's 10;
//          LETGO13P_STAND_MS), a baby hoglin summoned 2.8 behind it on the cap's column (1624.5, 44, -2523.5), awake.
//   adult  as rim, an adult hoglin (its open blow throws).
//   spider z12c-s7 (the line dd97504, server 7, t 8487 s: a spider's three hits while defend waited 2.65 s or more): in a cave at
//          y -28 under the model's goTo({x:-4456,y:64,z:13826},{range:2,timeoutMs:90000}) (its search 25 s on the spot); a
//          spider summoned 3.2 off once the goTo has run 9 s. The fixture 13p-z12c-s7-cave (server 7's world copy). Laid, but
//          its wait not the run's: the drill's goTo climbs and lets go in 40 ms (the run's 2.65 s came with the event loop held
//          200 to 290 ms every 0.3 s by its search, loop_lag); not by default.
//   capSpider as rim, a spider (z12c-s7's mob) from behind on the cap, the run's 3 s wait reproduced there.
// One MEASURE line a rep: the wait (from the reaction's choice, the program's interrupt, to its start), what the program was
// in at the choice, the first shield and first movement key after the choice, the mob's swings and the hurts in the wait,
// falls, the lava, a death. Asserted (LETGO13P_ASSERT, default on, the fix's reps only): no hurt in the wait once the shield
// is up, alive, no fall into the lava. Needs a running server (MC_SERVER, under lockrun); each place is laid from its fixture
// at its own coordinates (the pool's seed is the runs': the world round the box is theirs as generated).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Entity } from "prismarine-entity";
import type { Vec3Like } from "../core/worldState";
import { callsInFlight } from "./calls";
import { recordFalls, type FallRecord } from "./fallLog";
import { letGoKnobs, type LetGoReport } from "./letGo";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.LETGO13P ?? "rim").split(",").filter(Boolean);
const REPS = Number(process.env.LETGO13P_REPS ?? 4);
const CHECK = process.env.LETGO13P_ASSERT !== "0";
const TAG = "letgo13p";

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const falls: FallRecord[] = [];
let deaths = 0;

const RIM = readSite("13p-z12d-s8-rim");
const CAVE = readSite("13p-z12c-s7-cave");
type Site = typeof RIM;
type Dim = "the_nether" | "overworld";
const boxOf = (f: Site): string => `x=${f.kept.x0},y=${f.kept.y0},z=${f.kept.z0},dx=${f.kept.x1 - f.kept.x0},dy=${f.kept.y1 - f.kept.y0 + 20},dz=${f.kept.z1 - f.kept.z0}`;
/** Ghasts and their fireballs within 100 of the rim (the open lava sea round it). */
const GHASTS = "x=1524,y=0,z=-2626,dx=200,dy=128,dz=200";
/** How long the bot stands before the mob comes (the run's: 10 s on the cap, 16 s into the goTo); LETGO13P_STAND_MS. */
const STAND_MS = Number(process.env.LETGO13P_STAND_MS ?? 9000);
/** The walk's own events, for what the goTo is in when the mob comes. */
const WALK_EVENTS = ["staged_walk", "walk_leg", "search_on", "search_stuck", "place_cost_replan", "surface_replan", "partial_walked", "work_slice_held", "plan_held", "lava_guard", "lava_replan", "lava_bridge", "walk_mode", "mode_replan", "tower_replan", "idle_replan", "step_held", "edge_hold", "recentre_kept", "wedged_replan", "corner_centred", "onto_its_block", "floor_dig_held", "pickaxe_first"];

interface Case {
  dim: Dim;
  site: Site;
  what: string;
  /** Where the bot begins (and faces: the tp's yaw). */
  start: Vec3Like;
  yaw: number;
  /** Where it must have stood STAND_MS before the mob comes (null: anywhere, the program's time only). */
  standAt: Vec3Like | null;
  program: string;
  programMs: number;
  mob: string;
  mobAt: Vec3Like;
  nbt: string;
  kit(): Promise<void>;
}

const tagged = (extra: string): string => `{${extra}PersistenceRequired:1b,Tags:["${TAG}"]}`;

const CASES: Record<string, Case> = {
  rim: {
    dim: "the_nether",
    site: RIM,
    what: "z12d-s8's fungus cap over the lava sea, a baby hoglin from behind while the model's goTo plans",
    // Where off_the_rim left the bot (its reaction's end: "now at (1622.5, 44, -2516.5)"), the model's goTo began there.
    start: { x: 1622.5, y: 44, z: -2516.5 },
    yaw: 180,
    // The cap's cell the run's bot stood its last 10 s on (its hurts at (1624.5, 44, -2526.3)).
    standAt: { x: 1624.5, y: 44, z: -2526.3 },
    program: "await mc.goTo({x: 1618, z: -2534}, {range: 3, timeoutMs: 60000}); return mc.observe().position;",
    programMs: 65000,
    mob: "hoglin",
    // 2.8 behind on the cap's column (the wart blocks at x 1624, z -2523 to -2527).
    mobAt: { x: 1624.5, y: 44, z: -2523.5 },
    nbt: tagged("Age:-24000,IsImmuneToZombification:1b,Rotation:[180f,0f],"),
    kit: netherKit
  },
  adult: {
    dim: "the_nether",
    site: RIM,
    what: "z12d-s8's fungus cap over the lava sea, an adult hoglin from behind while the model's goTo plans",
    start: { x: 1622.5, y: 44, z: -2516.5 },
    yaw: 180,
    standAt: { x: 1624.5, y: 44, z: -2526.3 },
    program: "await mc.goTo({x: 1618, z: -2534}, {range: 3, timeoutMs: 60000}); return mc.observe().position;",
    programMs: 65000,
    mob: "hoglin",
    mobAt: { x: 1624.5, y: 44, z: -2523.5 },
    nbt: tagged("IsImmuneToZombification:1b,Rotation:[180f,0f],"),
    kit: netherKit
  },
  capSpider: {
    dim: "the_nether",
    site: RIM,
    what: "z12d-s8's fungus cap over the lava sea, a spider from behind while the model's goTo plans",
    start: { x: 1622.5, y: 44, z: -2516.5 },
    yaw: 180,
    standAt: { x: 1624.5, y: 44, z: -2526.3 },
    program: "await mc.goTo({x: 1618, z: -2534}, {range: 3, timeoutMs: 60000}); return mc.observe().position;",
    programMs: 65000,
    mob: "spider",
    mobAt: { x: 1624.5, y: 44, z: -2523.5 },
    nbt: tagged("Rotation:[180f,0f],"),
    kit: netherKit
  },
  spider: {
    dim: "overworld",
    site: CAVE,
    what: "z12c-s7's cave at y -28, a spider while the model's goTo to the surface searches",
    start: { x: -4460.5, y: -28, z: 13831.5 },
    yaw: -150,
    standAt: null,
    program: "await mc.goTo({x: -4456, y: 64, z: 13826}, {range: 2, timeoutMs: 90000}); return mc.observe().position;",
    programMs: 95000,
    mob: "spider",
    // 3.2 off (the run's defend: "spider 3.2 blocks away"), on the cave's floor at (-4462, -29, 13828).
    mobAt: { x: -4461.5, y: -28, z: 13828.5 },
    nbt: tagged(""),
    kit: caveKit
  }
};

function result(name: string, rep: number, tree: string, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${tree} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("LetGoBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  letGoKnobs.on = true;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  for (const [dim, site] of laidSites) {
    await inDim(dim, `kill @e[type=!minecraft:player,${boxOf(site)}]`).catch(() => undefined);
    await unloadSite((c) => inDim(dim, c), site).catch(() => undefined);
  }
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

/** z12d-s8's kit: a golden helmet, iron, an iron sword, a shield in the off hand and two more, its blocks and food. */
async function netherKit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("iron_pickaxe");
  await h.give("netherrack", 24);
  await h.give("gravel", 16);
  await h.give("cooked_porkchop", 20);
  await h.give("cooked_beef", 12);
  await h.give("oak_boat", 2);
  await h.give("shield", 3);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour on");
}

/** z12c-s7's kit: iron armour, a shield in the off hand, its gravel, a stone pickaxe, blocks, food. */
async function caveKit(): Promise<void> {
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("stone_pickaxe");
  await h.give("gravel", 11);
  await h.give("cobbled_deepslate", 32);
  await h.give("cooked_beef", 8);
  await h.give("shield", 1);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour on");
}

async function heal(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => arena.bot.health >= 19.9 && arena.bot.food >= 20, "full health and food", 5000).catch(() => undefined);
}

const laidSites: Array<[Dim, Site]> = [];

/** The case's place: laid once a file, patched before each rep with the bot there (only what reps changed). */
async function layThePlace(c: Case): Promise<void> {
  const t0 = Date.now();
  if (!laidSites.some(([, site]) => site === c.site)) {
    await laySite((x) => inDim(c.dim, x), c.site);
    laidSites.push([c.dim, c.site]);
  }
  await toPlace(c, c.start, c.yaw);
  const set = await patchSite((x) => inDim(c.dim, x), c.site, (p) => arena.bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await inDim(c.dim, `kill @e[type=!minecraft:player,${boxOf(c.site)}]`);
  console.log(`${TAG}: ${c.site.name} ready in ${Math.round((Date.now() - t0) / 1000)} s`);
}

async function toPlace(c: Case, p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  const there = (): boolean => String(bot.game.dimension).includes(c.dim === "the_nether" ? "nether" : "overworld") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05;
  for (let attempt = 0; attempt < 2 && !there(); attempt++) {
    await arena.cmd(`execute in minecraft:${c.dim} run tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
    await eventually(there, "at the place", 15000).catch(() => undefined);
  }
  await eventually(there, "at the place", 15000);
}

const MOVE = new Set(["forward", "back", "left", "right", "jump", "sprint"]);

interface Watch {
  /** The reaction's choice (the program's interrupt by a reflex): ms from the watch's start, and its words. */
  choiceAt: number | null;
  choice: string;
  /** What the program was in at the choice. */
  inFlight: string;
  startAt: number | null;
  started: string[];
  ended: string[];
  programEndAt: number | null;
  firstShield: number | null;
  firstKey: number | null;
  /** The first tick after the choice with no movement key down and no pathfinder goal. */
  stillAt: number | null;
  swings: string[];
  hurts: string[];
  holds: LetGoReport[];
  lavaTicks: number;
  died: boolean;
  falls: string[];
  minHealth: number;
  stop(): void;
}

function watch(mobKind: string): Watch {
  const bot = arena.bot;
  const body = arena.body as unknown as { interrupt(reason: string): boolean };
  const t0 = Date.now();
  const at = (): number => Date.now() - t0;
  const falls0 = falls.length;
  const deaths0 = deaths;
  const w: Watch = { choiceAt: null, choice: "", inFlight: "", startAt: null, started: [], ended: [], programEndAt: null, firstShield: null, firstKey: null, stillAt: null, swings: [], hurts: [], holds: [], lavaTicks: 0, died: false, falls: [], minHealth: bot.health, stop: () => undefined };
  const interrupt = body.interrupt.bind(arena.body);
  body.interrupt = (reason: string): boolean => {
    if (w.choiceAt === null && reason.startsWith("reflex ") && arena.body.busy) {
      w.choiceAt = at();
      w.choice = reason.slice(0, 160);
      const hand = (arena.body as unknown as { hand?: { locked: boolean } }).hand;
      const goal = (bot as unknown as { pathfinder?: { goal: unknown } }).pathfinder?.goal;
      w.inFlight = `calls [${callsInFlight(bot).join(", ")}], hand ${hand?.locked ? "held" : "free"}, dig ${bot.targetDigBlock ? "on" : "off"}, goal ${goal ? "set" : "none"}, keys [${[...MOVE].filter((k) => bot.getControlState(k as never)).join(",")}]`;
    }
    return interrupt(reason);
  };
  const activate = bot.activateItem.bind(bot);
  (bot as unknown as { activateItem: (offHand?: boolean) => void }).activateItem = (offHand?: boolean) => {
    if (offHand && w.choiceAt !== null && w.firstShield === null) w.firstShield = at() - w.choiceAt;
    activate(offHand);
  };
  const setControl = bot.setControlState.bind(bot);
  (bot as unknown as { setControlState: (k: string, v: boolean) => void }).setControlState = (k: string, v: boolean) => {
    if (v && MOVE.has(k) && w.choiceAt !== null && w.firstKey === null) w.firstKey = at() - w.choiceAt;
    setControl(k as never, v);
  };
  const inWait = (): boolean => w.choiceAt !== null && w.startAt === null;
  const mobNear = (): { d: number; e: Entity } | null => {
    const e = Object.values(bot.entities)
      .filter((x) => x.name === mobKind && x.position)
      .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
    return e ? { d: r1(e.position.distanceTo(bot.entity.position)), e } : null;
  };
  const onStart = (d: { name: string; why: string }): void => {
    if (w.choiceAt !== null && w.startAt === null) w.startAt = at();
    w.started.push(`${(at() / 1000).toFixed(2)}s ${d.name}: ${String(d.why).slice(0, 120)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => void w.ended.push(`${(at() / 1000).toFixed(2)}s ${d.name}: ${String(d.outcome).slice(0, 240)}`);
  const onProgramEnd = (): void => {
    if (w.choiceAt !== null && w.programEndAt === null) w.programEndAt = at();
  };
  const onHold = (report: LetGoReport): void => void w.holds.push(report);
  const onSwing = (e: Entity): void => {
    if (e.name !== mobKind || !e.position || !bot.entity || e.position.distanceTo(bot.entity.position) > 5) return;
    w.swings.push(`${(at() / 1000).toFixed(2)}s from ${r1(e.position.distanceTo(bot.entity.position))} ${inWait() ? "IN THE WAIT" : w.choiceAt === null ? "before" : "after"} shield ${bot.usingHeldItem ? "up" : "down"}`);
  };
  let last = bot.health;
  const onHealth = (): void => {
    if (bot.health < last - 0.01 && bot.health > 0) {
      const g = mobNear();
      const lava = !!(bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava;
      if (!lava && g && g.d < 5) w.hurts.push(`${(at() / 1000).toFixed(2)}s ${r1(last - bot.health)} from ${g.d} ${inWait() ? "IN THE WAIT" : w.choiceAt === null ? "before" : "after"}`);
    }
    last = bot.health;
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
  };
  const onTick = (): void => {
    if ((bot.entity as typeof bot.entity & { isInLava?: boolean })?.isInLava) w.lavaTicks += 1;
    if (w.choiceAt !== null && w.stillAt === null) {
      const goal = (bot as unknown as { pathfinder?: { goal: unknown } }).pathfinder?.goal;
      if (!goal && ![...MOVE].some((k) => bot.getControlState(k as never))) w.stillAt = at() - w.choiceAt;
    }
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("program_end" as never, onProgramEnd as never);
  bot.on("let_go_hold" as never, onHold as never);
  bot.on("entitySwingArm", onSwing);
  bot.on("health", onHealth);
  bot.on("physicsTick", onTick);
  w.stop = () => {
    body.interrupt = interrupt;
    (bot as unknown as { activateItem: unknown }).activateItem = activate;
    (bot as unknown as { setControlState: unknown }).setControlState = setControl;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("let_go_hold" as never, onHold as never);
    bot.removeListener("entitySwingArm", onSwing);
    bot.removeListener("health", onHealth);
    bot.removeListener("physicsTick", onTick);
    w.died = deaths > deaths0;
    w.falls = falls.slice(falls0).filter((f) => f.blocks >= 4).map((f) => `${f.blocks} into ${f.landedIn}`);
  };
  return w;
}

for (const kind of Object.keys(CASES)) {
  const c = CASES[kind];
  for (let rep = 1; rep <= REPS; rep++) {
    const tree = rep % 2 === 1 ? "line" : "fix";
    test(`${kind} ${rep} (${tree}): ${c.what}: the shield up in the wait`, { skip: !ONLY.includes(kind), timeout: 240_000 }, async () => {
      const bot = arena.bot;
      letGoKnobs.on = tree === "fix";
      await c.kit();
      await layThePlace(c);
      await toPlace(c, c.start, c.yaw);
      await eventually(() => bot.entity.onGround, "on the ground", 10000);
      await heal();
      await inDim(c.dim, `kill @e[type=!minecraft:player,${boxOf(c.site)}]`);
      const sweepGhasts = (): void => {
        if (c.dim !== "the_nether") return;
        void nether(`kill @e[type=minecraft:ghast,${GHASTS}]`).catch(() => undefined);
        void nether(`kill @e[type=minecraft:fireball,${GHASTS}]`).catch(() => undefined);
      };
      sweepGhasts();
      const sweep = setInterval(() => {
        void inDim(c.dim, `kill @e[type=!minecraft:player,type=!minecraft:${c.mob},type=!minecraft:item,${boxOf(c.site)}]`).catch(() => undefined);
        sweepGhasts();
      }, 1500);
      arena.body.reflexes.start();
      let w: Watch | null = null;
      let summonedOn = "";
      const walk: string[] = [];
      const listeners: Array<[string, (x: unknown) => void]> = [];
      try {
        const t0 = Date.now();
        const walkSeen = (what: string) => (x: unknown): void => {
          if (walk.length < 40) walk.push(`${((Date.now() - t0) / 1000).toFixed(2)}s ${what}${x === undefined ? "" : ` ${String(typeof x === "object" ? JSON.stringify(x) : x).slice(0, 140)}`}`);
        };
        for (const e of WALK_EVENTS) listeners.push([e, walkSeen(e)]);
        for (const [e, f] of listeners) bot.on(e as never, f as never);
        let standSince: number | null = null;
        let summoned = false;
        const summon = (): void => {
          if (summoned) return;
          summoned = true;
          const p = bot.entity.position;
          summonedOn = `the bot at (${r2(p.x)}, ${r2(p.y)}, ${r2(p.z)}) ${((Date.now() - t0) / 1000).toFixed(1)} s into the goTo`;
          w = watch(c.mob);
          void summonArmed((command) => inDim(c.dim, command), `summon minecraft:${c.mob} ${c.mobAt.x} ${c.mobAt.y} ${c.mobAt.z} ${c.nbt}`);
        };
        const waker = setInterval(() => {
          const p = bot.entity?.position;
          if (!p) return;
          const standing = c.standAt === null || (Math.hypot(p.x - c.standAt.x, p.z - c.standAt.z) <= 1.2 && Math.abs(p.y - c.standAt.y) < 0.5 && bot.entity.onGround);
          standSince = standing ? (standSince ?? Date.now()) : null;
          if ((standSince !== null && Date.now() - standSince >= STAND_MS) || Date.now() - t0 >= STAND_MS + 15000) summon();
        }, 50);
        const r = await arena.body.runProgram(c.program, { timeoutMs: c.programMs }).catch((e: unknown) => ({ status: "error", error: String(e) }) as { status: string; error?: unknown });
        clearInterval(waker);
        if (!summoned) summon();
        const error = (r as { error?: unknown })?.error;
        console.log(`${TAG}: the goTo: ${r?.status} ${(typeof error === "object" ? JSON.stringify(error) : String(error ?? "")).slice(0, 200)}; the ${c.mob} summoned with ${summonedOn}`);
        // The reaction's fight to its end (the run's defend, 25 s at most), then a few seconds more.
        const until = Date.now() + 14000;
        await eventually(() => Date.now() > until || (!arena.body.reflexes.reacting && Date.now() > until - 9000), "the fight", 20000).catch(() => undefined);
      } finally {
        clearInterval(sweep);
        for (const [e, f] of listeners) bot.removeListener(e as never, f as never);
      }
      await sleep(1000);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const ww = w as Watch | null;
      ww?.stop();
      if (!ww) throw new Error("no watch");
      const p = bot.entity.position;
      const wait = ww.choiceAt !== null && ww.startAt !== null ? ww.startAt - ww.choiceAt : null;
      result(kind, rep, tree, {
        died: ww.died,
        falls: ww.falls,
        lavaTicks: ww.lavaTicks,
        minHealth: r1(ww.minHealth),
        summoned: summonedOn,
        choice: ww.choice,
        choiceAt: ww.choiceAt,
        waitMs: wait,
        programEndMs: ww.programEndAt !== null && ww.choiceAt !== null ? ww.programEndAt - ww.choiceAt : null,
        inFlight: ww.inFlight,
        firstShieldMs: ww.firstShield,
        firstKeyMs: ww.firstKey,
        stillMs: ww.stillAt,
        swings: ww.swings.slice(0, 10),
        hurts: ww.hurts.slice(0, 8),
        swingsInWait: ww.swings.filter((x) => x.includes("IN THE WAIT")).length,
        hurtsInWait: ww.hurts.filter((x) => x.includes("IN THE WAIT")).length,
        holds: ww.holds,
        walk,
        started: ww.started.slice(0, 6),
        ended: ww.ended.slice(0, 6),
        at: `(${r2(p.x)},${r2(p.y)},${r2(p.z)})`
      });
      await inDim(c.dim, `kill @e[type=!minecraft:player,${boxOf(c.site)}]`);
      if (ww.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
      if (CHECK && tree === "fix") {
        const hold = ww.holds[0];
        if (hold?.shieldMs !== null && hold?.shieldMs !== undefined && ww.choiceAt !== null) {
          const upAt = ww.choiceAt + hold.shieldMs + 250;
          const late = ww.hurts.filter((x) => x.includes("IN THE WAIT")).map((x) => Number(x.split("s ")[0]) * 1000).filter((t) => t > upAt + 150);
          assert.equal(late.length, 0, `no hurt in the wait once the shield is up: ${ww.hurts.join("; ")}`);
        }
        assert.ok(!ww.died, "alive");
        assert.ok(!ww.falls.some((f) => / into lava$/.test(f)), `no fall into the lava: ${ww.falls.join("; ")}`);
      }
    });
  }
}
