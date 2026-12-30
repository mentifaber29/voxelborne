// Round 15e, the owner's word (2026-12-01, translated): "The agent seems not to use a boat for long sea
// stretches any more? Server 4, which goes to the stronghold, is on a huge open sea but only sneaks there instead of
// crafting itself a boat. I thought long sea stretches always take a boat automatically? Or do they use one only when one
// is there but craft none? Here, at least when he sees a tree somewhere or wood, or still has a little with him, he should
// always craft one first." The standing rule (13f): never bridge over open water; swim; long stretches by boat (7m, goTo's
// crossing from BOAT_ACROSS_FROM); the boat picked up again after every ride.
//
// z15d-s4 (line 20e3637f, server 4, 180.1 min): its oak boat rowed 97.6 blocks toward the stronghold, the drop was left at
// the landing (boatWater.ts boatBackKnobs: the take-back's bank walk threw), and from then on no boat was carried, but 2 logs
// and 4 planks (an oak boat's 7 oak planks' worth, a birch boat's 5) and a crafting table. Nothing crafts a boat: goTo's
// crossing (nav.ts rowAcross, boatWater.ts boatAcrossHelps) asks only for a carried one, and the stronghold search's legs
// swam some 800 blocks of sea in 9.7 min (a boat makes 8 blocks a second). The leg that went into that sea began on land at
// (13346, 67, -11871), 5 over the sea's top: the line read at the feet's height and the one under them (swim.ts waterRun,
// waterBetween) saw no water on it at all; the legs after it began in the sea, where no table is set down (wayOut.ts).
//
// So, narrowly, a boat crafted first where goTo's walk is about to cross a long stretch with none carried:
// - When: a goTo's walk (by column or to a block, swim and boat by default: underWater auto, boat not false) in the
//   overworld; no boat carried; no reflex steering (the flight from drowned takes its own); not riding; the bot on dry
//   ground (a station is never set down from the water, wayOut.ts stationRefusal); a stretch of open water of
//   BOAT_ACROSS_FROM or more on the straight line to the target, at the feet's height or the water's top up to SEA_BELOW
//   under it (seaRun: z15d-s4's leg from 5 over the sea).
// - With wood: 5 planks' worth of one overworld kind (planks, logs split; crimson and warped make no boat, bamboo a raft)
//   and a crafting table to hand (carried, near, or made of what is left: crafting.ts tablePlan), the boat crafted by
//   mc.craft (6s/9i: a table set down, used and taken back), the logs split to planks first.
// - With too little (boatCraftKnobs.wood): the trunk of an overworld tree in sight within BOAT_WOOD_SIGHT, its lowest log
//   at the feet's level to 2 over them (legLogs.ts trunkInSight), walked to (walk only) and as many logs taken as the boat
//   and its table need (fetchLegLogs, which looks at the danger again before the walk and each log), only before a stretch
//   of BOAT_WOOD_FROM or more (the walk there and back is dearer than a short swim; measured, docs/phases/15e.md); then
//   the craft.
// - Safe: nothing near, not hurt a moment ago, not burning (the chores' rule, legLogs.ts legUnsafe); else the next walk asks.
// - A try that made no boat (no wood and no tree, a craft that failed) is not tried again within BOAT_TRY_AGAIN_MS: every
//   goTo asks.
// boatCraftKnobs.craft off: no boat crafted (the line); wood off: no trunk walked to.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { carriedBoat } from "./boatDrop";
import { BOAT_ACROSS_FROM, noteBoatWater } from "./boatWater";
import { holdsWater } from "./breathing";
import type { ActionContext } from "./context";
import { craft, tablePlan } from "./crafting";
import { ActionError } from "./errors";
import { fetchLegLogs, legUnsafe, trunkInSight } from "./legLogs";
import { BOAT_PLANKS, woodKind } from "./woodReserve";
import { stationRefusal } from "./wayOut";


/** The water's top is looked for this far under the feet's height on the line (z15d-s4's leg: 5). */
export const SEA_BELOW = 8;
/** The line is read this far at most (the loaded world round the bot is some 160). */
export const SEA_READ = 160;
/**
 * A trunk this near the eyes and in sight is walked to for the boat's wood. Measured on the drills' sea of 60 (one log by
 * hand, the run's kit): the log taken 5.2 s into the walk at 8 off, 6.7 at 16, 8.0 at 24, 9.5 at 32 (about 0.2 s a block);
 * across 20.0 to 21.5 s at 8, 27.5 to 28.3 at 32, the swim 33.5 to 33.9, the wood carried 14.2 to 15.1 (docs/phases/15e.md).
 */
export const BOAT_WOOD_SIGHT = 32;
/**
 * The trunk only before a stretch this long or longer (or one whose end is beyond what is read). The walk, a log by hand
 * and the craft cost some 10 s and 0.2 s a block off; the boat saves 0.4 s a block on still water (swum 1.8 blocks a second
 * there, rowed 7.5), 0.6 on z15d-s4's sea (swum 1.35): even from 32 off it pays from about 41 and 28 blocks, and the boat
 * is kept for the stretches after.
 */
export const BOAT_WOOD_FROM = 32;
/** A try that made no boat is not tried again within this. */
export const BOAT_TRY_AGAIN_MS = 60_000;

/** `craft`: the boat crafted before a long stretch (off: the line); `wood`: the trunk walked to for it; `woodSight`: how near (the drills' measure). */
export const boatCraftKnobs = { craft: true, wood: true, woodSight: BOAT_WOOD_SIGHT };
/** A crafting table near enough for mc.craft to walk to (crafting.ts STATION_WALK). */
const TABLE_NEAR = 12;

type At = (p: Vec3) => { name: string; boundingBox: string } | null;

/** The wood kinds that make a boat (bamboo a raft); crimson and warped make none. */
const BOAT_KINDS = new Set(["oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "pale_oak", "bamboo"]);

/** The boat a wood kind makes. */
export function boatItemOf(kind: string): string {
  return kind === "bamboo" ? "bamboo_raft" : `${kind}_boat`;
}

/** Planks a log-like item splits into (a bamboo block 2), 0 for planks or no wood. */
function splitsInto(name: string): number {
  if (/_planks$/.test(name) || woodKind(name) === null) return 0;
  return /bamboo_block$/.test(name) ? 2 : 4;
}

export interface BoatPlan {
  kind: string;
  /** The boat's item. */
  boat: string;
  /** The planks it is made of. */
  planks: string;
  /** Planks to make from logs first (0: enough carried), and the log they come from. */
  split: number;
  log: string | null;
  /** The table: carried, made (crafting.ts tablePlan), or one near. */
  table: "carried" | "planks" | "log" | "near";
}

/**
 * The boat that can be crafted of what is carried (pure): 5 planks of one overworld kind, the planks of logs of that kind
 * split first where the planks alone are fewer; the kind with planks enough first (nothing split), else the one with the
 * most wood. A table carried, made of what is left (tablePlan) or `tableNear`. Null when none can be.
 */
export function boatPlan(inventory: Readonly<Record<string, number>>, tableNear = false): BoatPlan | null {
  const byKind = new Map<string, { planks: number; logs: Array<{ name: string; n: number; each: number }> }>();
  for (const [name, n] of Object.entries(inventory)) {
    const kind = woodKind(name);
    if (!kind || !BOAT_KINDS.has(kind) || n <= 0) continue;
    const k = byKind.get(kind) ?? { planks: 0, logs: [] };
    if (/_planks$/.test(name)) k.planks += n;
    else if (splitsInto(name) > 0) k.logs.push({ name, n, each: splitsInto(name) });
    byKind.set(kind, k);
  }
  const worth = (k: { planks: number; logs: Array<{ n: number; each: number }> }): number => k.planks + k.logs.reduce((a, l) => a + l.n * l.each, 0);
  const kinds = [...byKind.entries()]
    .filter(([, k]) => worth(k) >= BOAT_PLANKS)
    .sort((a, b) => Number(b[1].planks >= BOAT_PLANKS) - Number(a[1].planks >= BOAT_PLANKS) || worth(b[1]) - worth(a[1]));
  for (const [kind, k] of kinds) {
    const planks = kind === "bamboo" ? "bamboo_planks" : `${kind}_planks`;
    // The logs to split: the plain log first (a stripped one or a wood block is the same wood).
    const logs = [...k.logs].sort((a, b) => Number(/_log$/.test(b.name) && !b.name.startsWith("stripped_")) - Number(/_log$/.test(a.name) && !a.name.startsWith("stripped_")) || b.n - a.n);
    const after: Record<string, number> = { ...inventory };
    let have = k.planks;
    let split = 0;
    let log: string | null = null;
    for (const l of logs) {
      while (have < BOAT_PLANKS && (after[l.name] ?? 0) > 0) {
        after[l.name] -= 1;
        have += l.each;
        split += l.each;
        log ??= l.name;
      }
    }
    if (have < BOAT_PLANKS) continue;
    after[planks] = (after[planks] ?? 0) + split;
    const table = tablePlan(after, [{ ingredients: { [planks]: BOAT_PLANKS }, yields: 1 }], 1);
    // 19g4 (tableKit.ts craft): a table of mixed planks is one of planks here.
    const how = table ? (table.how === "mixed" ? "planks" : table.how) : tableNear ? "near" : null;
    if (!how) continue;
    return { kind, boat: boatItemOf(kind), planks, split, log, table: how };
  }
  return null;
}

/** Logs of `log` (a trunk's) to take so that a boat can be crafted (pure): 1 to 3, or null when 3 do not do. */
export function logsForBoat(inventory: Readonly<Record<string, number>>, log: string, tableNear = false): number | null {
  for (let n = 1; n <= 3; n++) {
    if (boatPlan({ ...inventory, [log]: (inventory[log] ?? 0) + n }, tableNear)) return n;
  }
  return null;
}

/**
 * Whether a column is water for seaRun (pure): the first cell at `y0` or under it (to `below` under it) that is not open
 * holds water (16g: the stretch at the water's edge, boatEdge.ts stretchAhead, reads its columns the same way).
 */
export function wetColumn(at: At, x: number, z: number, y0: number, below = SEA_BELOW): boolean {
  for (let y = y0; y >= y0 - below; y--) {
    const b = at(new Vec3(x, y, z));
    if (!b) return false;
    if (holdsWater(b as never)) return true;
    if (b.boundingBox !== "empty") return false;
  }
  return false;
}

/**
 * The longest stretch of open water on the straight line from `from` to `to`, in blocks (pure), read every block up to
 * `read`: a column is water where the first cell at `from`'s height or under it (to `below` under it) that is not open
 * holds water: the feet's height, or the water's top under a line that runs over the sea. `open`: whether its end was
 * still water where the read stopped (the stretch goes on beyond it).
 */
export function seaRun(at: At, from: Vec3Like, to: { x: number; z: number }, below = SEA_BELOW, read = SEA_READ): { run: number; open: boolean } {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dz);
  const n = Math.min(read, Math.floor(len));
  const y0 = Math.floor(from.y);
  let run = 0;
  let longest = 0;
  for (let k = 1; k <= n; k++) {
    const x = Math.floor(from.x + (dx * k) / len);
    const z = Math.floor(from.z + (dz * k) / len);
    const wet = wetColumn(at, x, z, y0, below);
    run = wet ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return { run: longest, open: run > 0 && n < len };
}

/** What the start of a walk weighs (pure, for the tests). */
export interface BoatFirstWatch {
  on: boolean;
  dimension: string;
  boatCarried: boolean;
  reacting: boolean;
  riding: boolean;
  /** Why no table can be set down where the bot is (in the water), or null. */
  wet: string | null;
  now: number;
  quietUntil: number;
  sea: () => { run: number; open: boolean };
}

/** Whether to make a boat before this walk: the stretch's length, or null (pure). */
export function judgeBoatFirst(s: BoatFirstWatch): { run: number; open: boolean } | null {
  if (!s.on || s.dimension !== "overworld" || s.boatCarried || s.reacting || s.riding || s.wet) return null;
  if (s.now < s.quietUntil) return null;
  const sea = s.sea();
  return sea.run >= BOAT_ACROSS_FROM ? sea : null;
}

const quiet = new WeakMap<Bot, number>();
/** The last reason the craft waited for, said once. */
const held = new WeakMap<Bot, string>();

/** The quiet after a try and the reason said, forgotten (the drills, between reps). */
export function forgetBoatTries(bot: Bot): void {
  quiet.delete(bot);
  held.delete(bot);
}

const fmt = (p: Vec3Like): string => `(${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)})`;

function carriedNow(bot: Bot): Record<string, number> {
  return countInventory(bot.inventory.slots);
}

/** A crafting table within TABLE_NEAR (down1's boat for a drop asks it too: dropBoat.ts). */
export function tableNearBot(bot: Bot): boolean {
  const id = bot.registry.blocksByName.crafting_table?.id;
  if (id === undefined || typeof bot.findBlocks !== "function") return false;
  return bot.findBlocks({ matching: id, maxDistance: TABLE_NEAR, count: 1 }).length > 0;
}

/** The craft of a plan: the planks split first, then the boat (mc.craft's own table rule). Words, or throws. down1 crafts with it too. */
export async function craftBoat(ctx: ActionContext, plan: BoatPlan): Promise<string> {
  if (plan.split > 0) await craft(ctx, plan.planks, plan.split);
  const r = await craft(ctx, plan.boat, 1);
  return `crafted ${r.crafted.count} ${r.crafted.name}${plan.split > 0 ? ` (${plan.split} ${plan.planks} of ${plan.log} first)` : ""}${r.table ? `; ${r.table}` : ""}`;
}

/**
 * Before a goTo's walk (nav.ts walkThere): a boat crafted when a long stretch of open water lies on the line to `target`
 * and none is carried (judgeBoatFirst), of the wood carried or, with too little, of a trunk near (boatCraftKnobs.wood).
 * What it did, for the trace ("boat_water"), or null when it did not try. Throws only when aborted.
 */
export async function boatFirst(ctx: ActionContext, target: { x: number; z: number }, reacting: boolean): Promise<string | null> {
  const { bot } = ctx;
  if (!bot.entity || bot.health <= 0) return null;
  const now = Date.now();
  const at: At = (p) => bot.blockAt(p, false);
  const sea = judgeBoatFirst({
    on: boatCraftKnobs.craft,
    dimension: normalizeDimension(bot.game?.dimension),
    boatCarried: carriedBoat(bot) !== null,
    reacting,
    riding: !!(bot as unknown as { vehicle?: unknown }).vehicle,
    wet: stationRefusal((p) => bot.blockAt(p), bot.entity.position, "crafting_table"),
    now,
    quietUntil: quiet.get(bot) ?? 0,
    sea: () => seaRun(at, bot.entity.position, target)
  });
  if (!sea) return null;
  const stretch = `${sea.run}${sea.open ? "+" : ""} blocks of open water on the way to (${Math.round(target.x)}, ${Math.round(target.z)})`;
  const say = (what: string): string => {
    noteBoatWater(bot, what);
    return what;
  };
  // Not with a mob at hand, hurt a moment ago, burning (the chores' rule): the next walk asks again; said once a reason.
  const unsafe = legUnsafe(bot);
  if (unsafe) {
    const words = `no boat carried, ${stretch}: none made now (${unsafe})`;
    if (held.get(bot) !== unsafe) say(words);
    held.set(bot, unsafe);
    return words;
  }
  held.delete(bot);
  const failed = (why: string): string => {
    quiet.set(bot, Date.now() + BOAT_TRY_AGAIN_MS);
    return say(`no boat carried, ${stretch}: ${why}`);
  };
  try {
    let plan = boatPlan(carriedNow(bot), tableNearBot(bot));
    let wood = "";
    if (!plan) {
      if (!boatCraftKnobs.wood) return failed("too little wood for one (5 planks of one overworld kind and a table)");
      if (sea.run < BOAT_WOOD_FROM && !sea.open) return failed(`too little wood for one, and the stretch is under ${BOAT_WOOD_FROM}: no tree walked to`);
      const trunk = trunkInSight(bot, now, boatCraftKnobs.woodSight);
      if (!trunk) return failed(`too little wood for one, and no tree in sight within ${boatCraftKnobs.woodSight}`);
      const want = logsForBoat(carriedNow(bot), trunk.name, tableNearBot(bot));
      if (want === null) return failed(`too little wood for one, and 3 ${trunk.name} would not do`);
      try {
        wood = await fetchLegLogs(ctx, { at: trunk.at, want, name: trunk.name }, "a boat");
      } catch (error) {
        if ((error instanceof ActionError && error.code === "aborted") || ctx.signal.aborted) throw error;
        return failed(`too little wood for one, and the take at the tree at ${fmt(trunk.at)} failed: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`);
      }
      plan = boatPlan(carriedNow(bot), tableNearBot(bot));
      if (!plan) return failed(`${wood}; still too little wood for one`);
      wood = `${wood}; `;
    }
    const words = await craftBoat(ctx, plan);
    if (!carriedBoat(bot)) return failed(`${wood}${words}, but no boat carried after it`);
    return say(`no boat carried, ${stretch}: ${wood}${words}, at ${fmt(bot.entity.position)}`);
  } catch (error) {
    if (error instanceof ActionError && error.code === "aborted") throw error;
    if (ctx.signal.aborted) throw error;
    return failed(`the craft failed: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`);
  }
}
