// Round 11p on the server (docs/phases/11p.md): z11a-s7's death (the line 5bbb0b2, server 7, 173.4 min, "tried to swim in
// lava"). In the Nether in full iron with a golden helmet, a diamond sword, a shield, 128 cobblestone and no pearls, on a
// crimson ridge 69 over a lava lake (about 2069, 97, 93): off_the_rim stepped off the rim before a first hoglin and killed it;
// a second one was at hand by then (2.7 off) and the defend reflex found "no stand within 2 where it is not": it fought where
// it stood with the shield, and that hoglin's blocked blows (no hurt) pushed the bot north, 1.5 down a step, 0.9, then over the
// rim 0.1 s before its kill: 69 down into the lava. The fixture 11p-z11a-rim (read on server 7, the run's own world, after the
// run).
//
// Cases (RIMFENCE11P names them, a comma list, all by default; RIMFENCE11P_REPS the reps of each, default 2):
//   defend    the run's moment: the bot where defend began (2069.7, 98, 94.4) in a program (mc.wait), a hoglin at hand 2.7 off
//             to the south-south-east (2070.7, 99, 96.7), its AI on 0.4 s on (defend begins at the reflexes' first look, 0.3 s:
//             the hoglin's first blow then comes 0.55 to 1.4 s into defend, the run's 0.7; with its AI on at once, as in the
//             round's first A/B runs, 0.2 to 1.1 s, now and then before a raised shield blocks); a second one woken 6 s on, 6 off to the
//             south-east (heard "south-east ~5" in the run); the model's mc.wait to 25 s.
//   corner    the bot pushed into the rim's corner (2069.1, 97, 93.05) in a program (mc.wait), a hoglin 5.6 off to the
//             south-east (2073.5, 98, 96.5) woken 0.6 s on: it comes; a second one 14 s on (after the first's fight) from the
//             south (2070.5, 99, 99.5).
//   pair      as corner, the second one 2 s on: both at hand together (harder than the run: its third hoglin never came).
//   fenced    19d5 (docs/phases/19d5.md), only when named: the hand-over to the defend reflex after off_the_rim's fence held (19d4's
//             pair, its fix's 2 deaths there): the bot in the corner's cell (2069.6, 97, 93.45) with off_the_rim's fence of 2 at
//             (2068, 97, 93), (2069, 97, 92) (set by the drill, noted as the rim guard notes its fences: rimFence.ts noteFenced),
//             two hoglins at hand on the plateau, south (2069.6, 98, 95.6) and south-west (2067.5, 98, 95.5), both awake 0.3 s
//             on: the defend reflex begins at the reflexes' first look. From there 10z's step out of the push reads a stand one up
//             at (2071, 98, 93) (its reading of the push passes the diagonal between the two fence blocks).
//   far       19d6 (docs/phases/19d6.md), only when named: as corner, the hoglin from farther off, 8.5 to the south-east
//             (2075.5, 98, 98.5), woken 0.6 s on: off_the_rim sees it coming at 7 to 8 (the owner's word: seen 7.3 or more off, the
//             fence before its first blow); a second one 14 s on from 9.6 to the south-south-east (2073.5, 98, 101.5).
//   farpair   19d6, only when named: as far, both summoned at the start and woken together (the second 1.1 behind the first).
//             From each place on their ways in, no stand within 3 clear of the push (offline: the fence of the corner's cell, 2).
//   far12     19d8 (docs/phases/19d8.md), only when named: as far, the hoglin from farther still, 12.0 off on far's way to the
//             south-east (2078.5, 98, 100.5), so that it is read coming beyond 8 (from far's 8.5 the look's half-block gain reads it
//             8.0 off at most, whatever the look); a second one 14 s on from 13.2 to the east-south-east (2081.5, 98, 97.5).
//   farpair12 19d8, only when named: as far12, both summoned at the start and woken together (the second 1.2 behind the first).
//             From each place on both ways in, 8 to 13 off: the charge, no stand within 3, no way back (offline).
// 19d8: each MEASURE line has `charge`: rimCharge.ts's readings (`rim_charge`), the first beyond the look of 8 (out to 10; both
// arms read it) and the first within 8; `emu8`, the line's reading within 8 as the reflexes' looks would make it, read by a timer
// every 250 ms from the first reading (the reflexes' own interval; the nearest hoglin's distance from where the bot stood then,
// within 8 as rimChargeNow reads it, unrounded; the fix's reaction under way, the code makes none); the first hoglin blow after
// it, the fences (`fence_clicks`) before it and when one was complete.
// One MEASURE line a rep. Asserted (RIMFENCE11P_ASSERT, default on): alive, no fall into the lava. Needs a running server
// (MC_SERVER, under lockrun); the place is laid from the fixture at its own coordinates in the Nether.
import { noteFenced, rimBraceKnobs, type FenceClicks } from "./rimFence";
import type { RimChargeRead } from "./rimCharge";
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

const ONLY = (process.env.RIMFENCE11P ?? "").split(",").filter(Boolean);
// 19d5: `fenced` only when named. 19d6: `far` and `farpair` too. 19d8: `far12` and `farpair12` too.
const NAMED_ONLY = new Set(["fenced", "far", "farpair", "far12", "farpair12"]);
const want = (name: string): boolean => (ONLY.length === 0 && !NAMED_ONLY.has(name)) || ONLY.includes(name);
const REPS = Number(process.env.RIMFENCE11P_REPS ?? 2);
const CHECK = process.env.RIMFENCE11P_ASSERT !== "0";
const TREE = process.env.RIMFENCE11P_TREE ?? "fix";
const TAG = "rimfence11p";

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const falls: FallRecord[] = [];
let deaths = 0;
/** The bot's own velocity packets, read raw (blocks a tick). */
const pushes: Array<{ t: number; x: number; y: number; z: number }> = [];
/** The explosions' pushes of the bot (a ghast's fireball from outside the box), read raw. */
const explosions: Array<{ t: number; x: number; y: number; z: number }> = [];

const RIM = readSite("11p-z11a-rim");
/** Ghasts and their fireballs within 100 of the rim (the open lake under it: 11d's lift after the fight was taken for a ghast's burst). */
const GHASTS = "x=1970,y=0,z=-10,dx=200,dy=128,dz=200";
const boxOf = (f: typeof RIM): string => `x=${f.kept.x0},y=${f.kept.y0},z=${f.kept.z0},dx=${f.kept.x1 - f.kept.x0},dy=${f.kept.y1 - f.kept.y0 + 20},dz=${f.kept.z1 - f.kept.z0}`;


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
  arena = await openArena("RimFenceBot");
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
  client.on("explosion", (p) => {
    const k = p.playerKnockback as { x: number; y: number; z: number } | undefined;
    if (k && Math.hypot(k.x, k.y, k.z) > 0.01) explosions.push({ t: Date.now(), x: k.x, y: k.y, z: k.z });
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${boxOf(RIM)}]`).catch(() => undefined);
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

/**
 * z11a-s7's kit: a golden helmet, iron, a diamond sword, a shield in the off hand, 128 cobblestone, food.
 * 19d6: `carried`, the run's two more shields carried (11p.md, section 1): with one shield of the kit's three and no wood for the
 * next, 18j's leg_logs (shieldWood.ts) walked the bot off the corner toward the crimson stems at the far cases' start (the hoglin
 * still 8.5 off, asleep; the round's first smoke), before it came.
 */
async function kit(carried = 0): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("diamond_sword");
  await h.give("stone_pickaxe");
  await h.give("cobblestone", 64);
  await h.give("cobblestone", 64);
  await h.give("netherrack", 3);
  await h.give("cooked_porkchop", 26);
  await h.give("shield", 1);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour on");
  if (carried > 0) {
    await h.give("shield", carried);
    await eventually(() => arena.bot.inventory.items().filter((i) => i.name === "shield").length >= carried, "the shields carried");
  }
}

/** Full health and food. */
async function heal(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => arena.bot.health >= 19.9 && arena.bot.food >= 20, "full health and food", 5000).catch(() => undefined);
}

/** Where defend began in the run, the hoglin it fought then; the rim's corner the blows pushed the bot into. */
const DEFEND_AT = { x: 2069.7, y: 98, z: 94.4 };
const HOGLIN_AT_HAND = { x: 2070.7, y: 99, z: 96.7 };
const HOGLIN_SECOND = { x: 2074.5, y: 98, z: 98.5 };
const CORNER_AT = { x: 2069.1, y: 97, z: 93.05 };
const HOGLIN_COMING = { x: 2073.5, y: 98, z: 96.5 };
const HOGLIN_SOUTH = { x: 2070.5, y: 99, z: 99.5 };
/** 19d5: the corner's cell off_the_rim fenced in 19d4's pair, its fence of 2, the feet where the defend began there, two hoglins at hand. */
const FENCED_OWN = { x: 2069, y: 97, z: 93 };
const FENCED_CELLS = [
  { x: 2068, y: 97, z: 93 },
  { x: 2069, y: 97, z: 92 }
];
const FENCED_AT = { x: 2069.6, y: 97, z: 93.45 };
const FENCED_SOUTH = { x: 2069.6, y: 98, z: 95.6 };
const FENCED_WEST = { x: 2067.5, y: 98, z: 95.5 };
/** 19d6: the hoglins from farther off: 8.5 south-east of the corner, and 9.6 south-south-east (no stand within 3 from either's way). */
const FAR_SE = { x: 2075.5, y: 98, z: 98.5 };
const FAR_S = { x: 2073.5, y: 98, z: 101.5 };
/** 19d8: from farther still: 12.0 off on FAR_SE's way, and 13.2 off to the east-south-east (both ways clear of the stems). */
const FAR12_SE = { x: 2078.5, y: 98, z: 100.5 };
const FAR12_E = { x: 2081.5, y: 98, z: 97.5 };
/** The cells round the stands where a reaction's blocks would go (counted after each rep). */
const NEAR = { x0: 2064, x1: 2076, y0: 95, y1: 101, z0: 88, z1: 100 };

let laid = false;

/** The place as the fixture has it: laid once a file (the run's own world, so only what reps changed), patched before each rep. */
async function layTheRim(): Promise<void> {
  const t0 = Date.now();
  if (!laid) {
    await laySite((c) => nether(c), RIM);
    laid = true;
  }
  await nether(`kill @e[type=!minecraft:player,${boxOf(RIM)}]`);
  console.log(`${TAG}: laid z11a's rim in ${Math.round((Date.now() - t0) / 1000)} s`);
}

const stateName = (state: string): string => state.replace(/^minecraft:/, "").replace(/\[.*$/, "");

async function patchTheRim(): Promise<void> {
  const differ = siteCells(RIM).filter(({ p, state }) => {
    const b = arena.bot.blockAt(p);
    return b && b.name !== stateName(state);
  });
  const set = await patchSite((c) => nether(c), RIM, (p) => arena.bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells; before: ${differ.slice(0, 8).map(({ p, state }) => `${p.x},${p.y},${p.z} ${arena.bot.blockAt(p)?.name}->${stateName(state)}`).join(" ")}`);
}

/** The cells near the stands that differ from the fixture now (a reaction's blocks, a dug block). */
function changedNear(): string[] {
  const out: string[] = [];
  for (const { p, state } of siteCells(RIM)) {
    if (p.x < NEAR.x0 || p.x > NEAR.x1 || p.y < NEAR.y0 || p.y > NEAR.y1 || p.z < NEAR.z0 || p.z > NEAR.z1) continue;
    const b = arena.bot.blockAt(p);
    if (b && b.name !== stateName(state)) out.push(`${p.x},${p.y},${p.z} ${stateName(state)}->${b.name}`);
  }
  return out;
}

async function toPlace(p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  const there = (): boolean => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05;
  // After a death's respawn in the overworld the first tp into the Nether was now and then lost (the round's A/B: "at the
  // place" timed out 30 s on): once more after 15 s.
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
  minHealth: number;
  died: boolean;
  pushes: string[];
  explosions: string[];
  lavaWith: string;
  /** Each hoglin's swing: when, how far, the bot's place, the shield, the reaction under way. */
  swings: string[];
  /** The hurts by a hoglin (open blows). */
  hurts: string[];
  /** 11p's fences (rimFence.ts's rim_fence lines). */
  fences: string[];
  /** 19d8: the charge's readings, the first blow, the fences before it (rimCharge.ts rim_charge, rimFence.ts fence_clicks). */
  charge: Record<string, unknown>;
  stop(): void;
}

/**
 * 19d8: the charge's readings of one rep: `far`, the first beyond the look of 8 (its distance, no stand and no way back, answered);
 * `near`, the first within 8 (the code's: the line's charge); `emu8`, the line's reading within 8 at the reflexes' looks (watch's
 * timer), where the code made none (the fix's reaction under way from the far one); `firstBlow`, the first hoglin swing after off_the_rim began, and from its start (`offToBlowS`); the fences'
 * clicks before it (`placedBefore`, `completeBefore`: one went through its plan), `completeAt` (the first fence through its plan),
 * `unfencedS` (from the first blow to that, 0 when before it; null: never). Times in s from the rep's start.
 */
function chargeSummary(t0: number, reads: ReadonlyArray<RimChargeRead & { t: number }>, emu8: number | null, clicks: ReadonlyArray<FenceClicks & { end: number }>, swings: readonly number[], offAt: number | null): Record<string, unknown> {
  const s = (t: number | null): number | null => (t === null ? null : r2((t - t0) / 1000));
  const far = reads.find((r) => r.look > 8) ?? null;
  const near = reads.find((r) => r.look <= 8) ?? null;
  const blow = swings.find((x) => offAt !== null && x >= offAt) ?? null;
  const beforeBlow = clicks.filter((c) => blow === null || c.end <= blow);
  const complete = clicks.find((c) => c.cut === null && c.planned > 0) ?? null;
  return {
    far: far ? { t: s(far.t), d: far.distance, noWay: far.noWay, acted: far.acted, ids: far.ids.length } : null,
    near: near ? { t: s(near.t), d: near.distance, acted: near.acted } : null,
    emu8,
    off: s(offAt),
    firstBlow: s(blow),
    offToBlowS: blow !== null && offAt !== null ? r2((blow - offAt) / 1000) : null,
    placedBefore: beforeBlow.reduce((n, c) => n + c.placed, 0),
    completeBefore: beforeBlow.some((c) => c.cut === null && c.planned > 0),
    completeAt: s(complete?.end ?? null),
    unfencedS: blow === null || complete === null ? (complete === null ? null : 0) : r2(Math.max(0, complete.end - blow) / 1000),
    clicks: clicks.slice(0, 6).map((c) => `${s(c.end - c.ms)}s ${c.before ? "before" : c.early ? "early" : "guard"} ${c.placed}/${c.planned}${c.cut ? ` cut ${c.cut}` : ""} step ${c.stepMs ?? "-"} toBlow ${c.toBlow ?? "-"}`)
  };
}

function watch(origin: Vec3Like): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const pushes0 = pushes.length;
  const explosions0 = explosions.length;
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
  const w: Watch = { t0, started: [], ended: [], programs: [], falls: [], fallTicks: "", lavaTicks: 0, lowest: bot.entity.position.y, minHealth: bot.health, died: false, pushes: [], explosions: [], lavaWith: "", swings: [], hurts: [], fences: [], charge: {}, stop: () => undefined };
  // 19d8: rimCharge.ts's readings; from the first, beyond 8, the line's looks every 250 ms (the reflexes' interval, its phase)
  // for the first within 8: the nearest hoglin's distance from where the bot stood at the first (feet to feet, unrounded, as
  // rimChargeNow's `within`); each fence's clicks; the hoglins' swings.
  const reads: Array<RimChargeRead & { t: number }> = [];
  let emu8: number | null = null;
  let looks: NodeJS.Timeout | null = null;
  const clicks: Array<FenceClicks & { end: number }> = [];
  const swingTimes: number[] = [];
  let offAt: number | null = null;
  const onCharge = (r: RimChargeRead): void => {
    if (reads.length < 40) reads.push({ ...r, t: Date.now() });
    if (reads.length > 1 || !bot.entity) return;
    if (r.look <= 8) {
      emu8 = r.distance;
      return;
    }
    const spot = bot.entity.position.clone();
    let k = 0;
    looks = setInterval(() => {
      k += 1;
      const ds = Object.values(bot.entities).filter((x) => x.name === "hoglin" && x.position).map((x) => x.position.distanceTo(spot));
      const d = ds.length > 0 ? Math.min(...ds) : null;
      if (d !== null && d <= 8) emu8 = r1(d);
      if (emu8 !== null || k >= 12) {
        if (looks) clearInterval(looks);
        looks = null;
      }
    }, 250);
  };
  const onClicks = (f: FenceClicks): void => void clicks.push({ ...f, end: Date.now() });
  const onStart = (d: { name: string; why: string }): void => {
    current = d.name;
    if (d.name === "off_the_rim" && offAt === null) offAt = Date.now();
    const g = hoglin();
    w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)} hoglin ${g?.d ?? "?"}: ${String(d.why).slice(0, 170)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    current = null;
    w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 600)}`);
  };
  const onSwing = (e: Entity): void => {
    if (e.name !== "hoglin" || !e.position || !bot.entity) return;
    swingTimes.push(Date.now());
    w.swings.push(`${at()} #${e.id % 1000} from ${r1(e.position.distanceTo(bot.entity.position))} at ${where()} shield ${bot.usingHeldItem ? "up" : "down"} ${current ?? "none"}`);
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
  const onFence = (what: string): void => void w.fences.push(`${at()} ${String(what).slice(0, 400)}`);
  const onProgram = (): void => void w.programs.push(`${at()} start ${where()}${inLavaNow(bot) ? " IN LAVA" : ""}`);
  const onProgramEnd = (d: { status: string; ms: number }): void => void w.programs.push(`${at()} end ${d.status} after ${d.ms} ms ${where()}`);
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    w.lowest = Math.min(w.lowest, bot.entity.position.y);
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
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
  bot.on("rim_charge" as never, onCharge as never);
  bot.on("fence_clicks" as never, onClicks as never);
  bot.on("physicsTick", onTick);
  bot.on("health", onHealth);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("program_start" as never, onProgram as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("entitySwingArm", onSwing);
    bot.removeListener("rim_fence" as never, onFence as never);
    bot.removeListener("rim_charge" as never, onCharge as never);
    bot.removeListener("fence_clicks" as never, onClicks as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
    w.died = deaths > deaths0;
    w.falls = falls.slice(falls0).filter((f) => f.blocks >= 4).map((f) => `${f.blocks} from (${r1(f.from.x - origin.x)},${r1(f.from.y - origin.y)},${r1(f.from.z - origin.z)}) into ${f.landedIn}`);
    const first = falls.slice(falls0).find((f) => f.blocks >= 4);
    const lastGround = first ? first.ticks.map((t) => t.split(" ")[4]).lastIndexOf("g") : -1;
    w.fallTicks = first ? first.ticks.slice(Math.max(0, lastGround - 24), lastGround + 6).join(" | ") : "";
    w.pushes = pushes.slice(pushes0).map((p) => `${((p.t - t0) / 1000).toFixed(2)}s (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)})`);
    w.explosions = explosions.slice(explosions0).map((p) => `${((p.t - t0) / 1000).toFixed(2)}s (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)})`);
    if (looks) clearInterval(looks);
    w.charge = chargeSummary(t0, reads, emu8, clicks, swingTimes, offAt);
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

const CASES = {
  defend: { at: DEFEND_AT, yaw: 0, first: HOGLIN_AT_HAND, wakeMs: 400, second: HOGLIN_SECOND, secondMs: 6000 },
  corner: { at: CORNER_AT, yaw: -45, first: HOGLIN_COMING, wakeMs: 600, second: HOGLIN_SOUTH, secondMs: 14000 },
  pair: { at: CORNER_AT, yaw: -45, first: HOGLIN_COMING, wakeMs: 600, second: HOGLIN_SOUTH, secondMs: 2000 },
  // 19d5: secondMs 0, the second summoned with the first and woken with it.
  fenced: { at: FENCED_AT, yaw: 15, first: FENCED_SOUTH, wakeMs: 300, second: FENCED_WEST, secondMs: 0 },
  // 19d6: from 8.5 and 9.6 off; farpair's second summoned with the first and woken with it.
  far: { at: CORNER_AT, yaw: -45, first: FAR_SE, wakeMs: 600, second: FAR_S, secondMs: 14000 },
  farpair: { at: CORNER_AT, yaw: -45, first: FAR_SE, wakeMs: 600, second: FAR_S, secondMs: 0 },
  // 19d8: from 12.0 and 13.2 off; farpair12's second summoned with the first and woken with it.
  far12: { at: CORNER_AT, yaw: -45, first: FAR12_SE, wakeMs: 600, second: FAR12_E, secondMs: 14000 },
  farpair12: { at: CORNER_AT, yaw: -45, first: FAR12_SE, wakeMs: 600, second: FAR12_E, secondMs: 0 }
} as const;

for (const kind of Object.keys(CASES) as Array<keyof typeof CASES>) {
  for (let rep = 1; rep <= REPS; rep++) {
    const c = CASES[kind];
    const farOff = kind === "far" || kind === "farpair" ? " from 8.5 off" : kind === "far12" || kind === "farpair12" ? " from 12 off" : "";
    const what = kind === "fenced" ? "in the corner's cell off_the_rim fenced, two hoglins at hand" : `${kind === "defend" ? "a hoglin at hand where defend began" : `a hoglin coming at the rim's corner${farOff}`}, a second one ${kind === "pair" || kind === "farpair" || kind === "farpair12" ? "with it" : "later"}`;
    test(`${kind} ${rep}: z11a's rim over the lava lake, ${what}: no fall`, { skip: !want(kind), timeout: 300_000 }, async () => {
      ARM = armFor(rep);
      const bot = arena.bot;
      await layTheRim();
      // 19d6: the far cases with the run's two more shields (kit's `carried`). 19d8: its far12 cases too.
      await kit(kind === "far" || kind === "farpair" || kind === "far12" || kind === "farpair12" ? 2 : 0);
      await toPlace(c.at, c.yaw);
      await eventually(() => bot.entity.onGround, "on the ground", 10000);
      await patchTheRim();
      await toPlace(c.at, c.yaw);
      await eventually(() => bot.entity.onGround, "on the ground", 10000);
      await heal();
      await nether(`kill @e[type=!minecraft:player,${boxOf(RIM)}]`);
      await sleep(500);
      const summon = (p: Vec3Like, tag: string): Promise<string> => nether(`summon minecraft:hoglin ${p.x} ${p.y} ${p.z} {NoAI:1b,PersistenceRequired:1b,IsImmuneToZombification:1b,Tags:["${TAG}","${tag}"],Rotation:[180f,0f]}`);
      await summon(c.first, "first");
      await eventually(() => Object.values(bot.entities).some((e) => e.name === "hoglin"), "the hoglin seen", 5000);
      // 19d5: the second with the first; off_the_rim's fence of 2 at the corner's cell, noted as its rim guard notes it.
      if (c.secondMs === 0) await summon(c.second, "second");
      if (kind === "fenced") {
        for (const f of FENCED_CELLS) await nether(`setblock ${f.x} ${f.y} ${f.z} minecraft:cobblestone`);
        await eventually(() => FENCED_CELLS.every((f) => bot.blockAt(new Vec3(f.x, f.y, f.z))?.name === "cobblestone"), "the fence seen", 5000);
        const cells = FENCED_CELLS.map((f) => new Vec3(f.x, f.y, f.z));
        noteFenced(bot, new Vec3(FENCED_OWN.x, FENCED_OWN.y, FENCED_OWN.z), cells, cells);
      }
      const sweepGhasts = (): void => {
        void nether(`kill @e[type=minecraft:ghast,${GHASTS}]`).catch(() => undefined);
        void nether(`kill @e[type=minecraft:fireball,${GHASTS}]`).catch(() => undefined);
      };
      sweepGhasts();
      const sweep = setInterval(() => {
        void nether(`kill @e[type=!minecraft:player,type=!minecraft:hoglin,type=!minecraft:item,${boxOf(RIM)}]`).catch(() => undefined);
        sweepGhasts();
      }, 1500);
      const wake = (tag: string): Promise<string> => nether(`execute as @e[type=minecraft:hoglin,tag=${tag}] run data merge entity @s {NoAI:0b}`).catch(() => "");
      const w = watch(c.at);
      arena.body.reflexes.start();
      const until = Date.now() + 25000;
      const timers: NodeJS.Timeout[] = [];
      try {
        timers.push(setTimeout(() => void wake("first"), c.wakeMs));
        timers.push(
          c.secondMs === 0
            ? setTimeout(() => void wake("second"), c.wakeMs)
            : setTimeout(() => {
                void summon(c.second, "second").then(() => wake("second"));
              }, c.secondMs)
        );
        if (bot.health > 0) await standing(until, 4000);
      } finally {
        clearInterval(sweep);
        for (const t of timers) clearTimeout(t);
      }
      await sleep(1500);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      w.stop();
      const left = (await nether(`execute if entity @e[type=minecraft:hoglin,tag=${TAG},${boxOf(RIM)}]`).catch(() => "")).match(/Count: (\d+)/)?.[1] ?? "0";
      const p = bot.entity.position;
      result(kind, rep, {
        died: w.died,
        falls: w.falls,
        fallTicks: w.fallTicks,
        lavaTicks: w.lavaTicks,
        lavaWith: w.lavaWith,
        explosions: w.explosions,
        lowest: r1(w.lowest - c.at.y),
        minHealth: r1(w.minHealth),
        at: `(${r2(p.x)},${r2(p.y)},${r2(p.z)})`,
        hoglinsLeft: left,
        changed: changedNear().slice(0, 10),
        fences: w.fences,
        charge: w.charge,
        swings: w.swings.slice(0, 12),
        hurts: w.hurts.slice(0, 6),
        pushes: w.pushes.slice(0, 10),
        started: w.started,
        ended: w.ended,
        programs: w.programs
      });
      await nether(`kill @e[type=!minecraft:player,${boxOf(RIM)}]`);
      if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
      if (CHECK) {
        assert.ok(!w.died, "alive");
        assert.ok(!w.falls.some((f) => / into lava$/.test(f)), `no fall into the lava: ${w.falls.join("; ")}`);
        assert.equal(w.lavaTicks, 0, "never in the lava");
      }
    });
  }
}
