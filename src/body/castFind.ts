// The way to a site for the bucket-cast portal at a real lava lake (5m2), in vanilla perception: the
// lake's still lava counts only once the eyes have seen it; lava behind rock is only heard.
//
// The r1 runs' 21 calls of mc.castPortal cast nothing: seven with no lava in sight at all, the rest at
// lakes whose edges had rock over them or beside them (the server dumps of those places: none of 8
// fitted as they were, every one had sites of 12 to 35 blocks to dig; see castSite.ts). The bots stood
// at y -56 to -58, below the deep lakes' top at y -55, where a lake is a wall of lava behind the rock.
// What a player does, done here in order, each round looking again:
//  1. a site at the lava seen so far (planSite, with the rock to dig): taken;
//  2. still lava seen but no site: to the next place on its shore not yet looked from, and look;
//  3. lava heard (or deep down, where the lakes lie): the feet to one over the lava's top (the deep
//     lakes' top is y -55 in the overworld; a refused dig towards lava says its top), then a tunnel
//     one wide and two high towards the sound (straight on when none is heard), each step a doorway
//     dug at the feet and the head and a look through it; it stops where the floor ahead is lava (the
//     lake's top lies below the doorway, in sight) or a drop.
// Every dig is mc.mine's (from where the bot stands, in sight, its lava rule: no dig that lets lava
// onto the bot); every place is the pillar's. The digs that make the site (carveSite) likewise.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { mine } from "./blocks";
import { throwIfAborted, type ActionContext } from "./context";
import { digDown } from "./descend";
import { ActionError } from "./errors";
import { heardSounds } from "./hearing";
import { defaultNavTimeout, goTo, intoTheMiddle, runGoal } from "./nav";
import { pillar } from "./pillar";
import { blockInSight } from "./sight";
import { blockSight, eyesAt, eyesOf } from "./vanilla";
import { castLavaNeed, cellAt, frontDigs, framesAt, isOpen, isSolid, isStillLava, MAIN_STANDS, planSite, rankSites, reachableOnFoot, rockToDig, roomAt, ROOM_LAVA, SIDES, type SitePlan } from "./castSite";
import { frontLava } from "./castFront";
import type { EdgeFrame } from "./castPortal";
import { castMemory, heardLeftAt, legsNear, nextAfterSearch, noteWalked, walkedAt, wayName, type CastLeg } from "./castMemory";
import { noteWater } from "./castKit";
import { craft } from "./crafting";
import { lakeBook, lakeForCast, lakeToOffer, lakeTripFailed, lakeWord, LAKE_TRIP_MAX, noteLavaTops, TRIP_FAILS_MAX, type LavaLake } from "./lavaLakes";
import { walkOverTheGround } from "./lavaBridge";
import { fallOnlyWords, isSpring, lavaAtOf, onlyFall } from "./lavaKind";

/** Uses left on all the pickaxes carried (caves.ts counts them so too). */
export function pickaxeUses(bot: Bot): number {
  let n = 0;
  for (const i of bot.inventory.items()) {
    if (!i.name.endsWith("_pickaxe")) continue;
    const item = i as unknown as { maxDurability?: number; durabilityUsed?: number; count: number };
    n += Math.max(0, (item.maxDurability ?? 0) - (item.durabilityUsed ?? 0)) * Math.max(1, item.count);
  }
  return n;
}

/** The top of the lava that floods the overworld's deep caves: lava at y -55 and below, air over it. */
export const DEEP_LAVA_TOP = -55;
/** Deep down: below this the lakes at DEEP_LAVA_TOP are what the bot is near. */
const DEEP_FROM = -30;
/** A site with more digs than this is not taken (about two minutes of digging deepslate). */
export const MAX_DIGS = 48;
/** Still lava with open air over it, 8 to 16 from the shore, a site needs for the buckets of step 10. */
export const MIN_LAVA_PAST_WATER = 4;
/** How far the eyes look for the lake's lava. */
const LOOK = 32;
const MAX_WALKS = 8;
/** Blocks dug in tunnels in one call (7u: 64; the legs go on in the next call, the memory keeps them). */
const MAX_TUNNEL = 64;
/** A tunnel leg's length before it turns to a way not yet tunnelled (7u). */
export const LEG = 24;
/** Falling blocks dug down out of the way ahead before the tunnel goes round instead (7u). */
const MAX_FALLS = 10;
/** Shore walks with no site before a room is dug beside the lake instead (5m3). */
const ROOM_AFTER_WALKS = 3;
/** How far from the bot the entry of a room is looked for. */
const ROOM_ENTRY_WITHIN = 6;
/** 9c: walks to lakes seen before in one call (a second when the first found no way). */
const MAX_TRIPS = 2;
/**
 * 14b, z13e-s5 (line df303ec1, server 5) at 132.6 min: the walk to the lake seen before on a mountain's top, 28 over the bot in
 * a crack of it, 20 across and 35 off in a line, was goTo's walk: its own plan (digs and towers allowed) searched, the bot
 * digging along its partial ways where it stood (15 blocks), for 67 s; the way over the ground the leg's plan with lava bridges
 * then found in full was thrown away (lavaBridge.ts landWayKnobs), the walk's 72 s ran out, and the search after it dug a stair
 * down to y 5, away from the lake. On the place laid again (castMountain14b.itest) the walk's own partial ways also led the bot
 * up into a cave under the lake, where no plan found a way out in time (the line's first walk in 6 of 12 reps). The pathfinder
 * plans no long way up through the rock, as it plans none down (the stair down first, 9c): to a lake UP_TRIP or more above,
 * the way over the ground first (lavaBridge.ts walkOverTheGround: the plan with lava bridges, no digs, no towers, in full with
 * no bridge on it, walked in stages), then goTo as before from where it got. `groundFirst` off: goTo alone (the drill's knob).
 */
export const tripKnobs = { groundFirst: true };
/** 14b: a lake this far above the bot (its stand on the shore over the feet) is walked to over the ground first. */
export const UP_TRIP = 8;
/** 9c: no walk to a lake seen before this near while lava is heard (hearing.ts's QUIET_RANGE): the search follows the sound. */
const TRIP_NOT_WITHIN_HEARD = 16;
/** 9c: blocks dug in one call to free the top of a lake under the rock. */
const FREE_DIGS = 32;
/**
 * 9c: the still lava a lake dug free shows before the search goes on: twice a room's ROOM_LAVA (castCave9c.itest 6: with
 * 16 shown the room's row and floor took 6, and step 9 found 4 left, none in reach; each bucket takes a cell).
 */
const FREE_ENOUGH = 2 * ROOM_LAVA;

const COMPASS: Record<string, Array<[number, number]>> = {
  north: [[0, -1]],
  south: [[0, 1]],
  east: [[1, 0]],
  west: [[-1, 0]],
  "north-east": [[1, 0], [0, -1]],
  "north-west": [[-1, 0], [0, -1]],
  "south-east": [[1, 0], [0, 1]],
  "south-west": [[-1, 0], [0, 1]]
};

const key = (p: Vec3): string => `${p.x},${p.y},${p.z}`;
const WAYS: Array<[number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const FALLS = new Set(["gravel", "sand", "red_sand", "suspicious_gravel", "suspicious_sand"]);
export const frameKey = (f: EdgeFrame): string => `${f.origin}|${f.lake}|${f.along}`;
const turn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
const isLava = (b: { name?: string } | null | undefined): boolean => b?.name === "lava";
const isWater = (b: { name?: string } | null | undefined): boolean => b?.name === "water" || b?.name === "bubble_column";

export interface FoundSite {
  plan: SitePlan;
  /** What the search did, in order, for the result and the errors. */
  log: string[];
  seen: number;
  /** The still lava seen (a room's supply is counted from it). */
  lava: Vec3[];
}

/** Facing, as one of the four directions (mineflayer's yaw: 0 faces -z). */
function facing(bot: Bot): [number, number] {
  const yaw = bot.entity.yaw;
  const dx = -Math.sin(yaw);
  const dz = -Math.cos(yaw);
  return Math.abs(dx) > Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz) || 1];
}

/**
 * Looks for a site the cast can use, moving as a player does to see one; at most `maxSeconds`. Throws
 * not_found with what it did and saw when none is found.
 */
export async function findCastSite(ctx: ActionContext, options: { maxSeconds?: number; roomBy?: number; roomOnly?: boolean } = {}): Promise<FoundSite> {
  const { bot } = ctx;
  const deadline = Date.now() + (options.maxSeconds ?? 150) * 1000;
  // A room takes some 4 minutes to dig and cast: none planned after this (castPortal's own deadline less that).
  const roomBy = options.roomBy ?? Number.POSITIVE_INFINITY;
  const lavaId = bot.registry.blocksByName.lava?.id;
  const blockAt = (p: Vec3) => bot.blockAt(p);
  const overworld = normalizeDimension(bot.game?.dimension) === "overworld";
  const seen = new Map<string, Vec3>();
  /**
   * 10w: the tops of flowing lava and the springs (a single source a fall runs out of) seen in this call, and the lake's
   * still tops seen in it (`seen` is cleared when a lake is passed by; this is not): only a fall or a stream seen, the
   * search says so at once (z10n-s1: 0 still, 162 flowing, 72 blocks tunnelled towards the lava heard and on).
   */
  const flowingSeen = new Set<string>();
  const springsSeen = new Set<string>();
  let lakeTopsSeen = 0;
  /** A lake passed by before lies within the look's reach: the refusal for a fall is not said (the search goes on as before). */
  let passedNear = false;
  const lavaAt = lavaAtOf(bot);
  const looked: Vec3[] = [];
  const log: string[] = [];
  const reasons = new Map<string, number>();
  let refusalTop: number | null = null;
  let tunnelled = 0;
  let walks = 0;
  let stalls = 0;
  let digDowns = 0;
  let dugSteps = 0;
  let walkedAlong = false;
  /** What the calls before found (7u): the cells stood in, the legs, the pockets, the lakes passed, the bad sites. */
  const mem = castMemory(bot);
  noteWalked(mem, bot.entity.position.floored());
  /** The tunnel leg under way with no lava heard (7u): straight on up to LEG blocks, then a way not yet tunnelled. */
  let leg: { from: Vec3; way: [number, number]; blocks: number } | null = null;
  const legsDone: CastLeg[] = [];
  const endLeg = (why: string): void => {
    if (leg) {
      const done = { from: leg.from, way: leg.way, blocks: leg.blocks, why };
      mem.legs.push(done);
      legsDone.push(done);
    }
    leg = null;
  };
  /** Lava heard that is not followed (a pocket found before, a lake passed by): said once. */
  let heardLeft = "";
  /** Steps that failed one after the other: the tunnels end at four. */
  let failedSteps = 0;
  let surfaceDigs = 0;
  /** The lava heard no more followed this call: its way stayed shut. */
  let heardOff = false;
  /** Why the tunnels cannot go on for want of a pickaxe, once that is so (7u: z1w-s3). */
  let noPickaxe = "";
  /**
   * A pickaxe for the tunnel (7u). In z1w-s3 (line ed2473c) four calls ended with "could not dig (...):
   * deepslate drops nothing without a tool" after 25 to 45 blocks: the tunnels (two digs a block) had
   * worn out the last pickaxe, and each time the model made another and called again. A player makes one
   * on the spot: a stone pickaxe (3 cobblestone or cobbled deepslate, 2 sticks; planks to sticks) at the
   * crafting table carried or near, once a call. Else the tunnels stop here, saying why.
   */
  let pickaxeMade = false;
  /**
   * A niche in the tunnel's wall beside the feet for the crafting table (the server test: in a tunnel one
   * wide the craft found "no spot beside the bot to set the crafting_table down that leaves the way open",
   * as the model did at 114.5 min in z1v-s5): a cell of rock beside the feet that is not the tunnel's way.
   */
  const digNiche = async (): Promise<void> => {
    const feet = bot.entity.position.floored();
    for (const d of SIDES) {
      const c = feet.plus(d);
      if (isOpen(blockAt(c)) || walkedAt(mem, c) || !rockToDig(blockAt, c)) continue;
      const dug = await mine(ctx, c, { pickUp: false }).then(
        () => true,
        (error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          return false;
        }
      );
      if (dug) return;
    }
  };
  const ensurePickaxe = async (): Promise<boolean> => {
    if (noPickaxe) return false;
    const has = bot.inventory.items().some((i) => i.name.endsWith("_pickaxe"));
    // The next one made while the last can still dig the niche for the table (a few uses left).
    if (has && (pickaxeMade || pickaxeUses(bot) > 6)) return true;
    if (!pickaxeMade) {
      pickaxeMade = true;
      await digNiche();
      const made = await craft(ctx, "stone_pickaxe", 1).then(
        () => "",
        (error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          return error instanceof Error ? error.message.slice(0, 160) : String(error);
        }
      );
      if (!made && (has || bot.inventory.items().some((i) => i.name.endsWith("_pickaxe")))) {
        log.push(has ? `the last pickaxe nearly worn out in the tunnel: a stone pickaxe made` : `the last pickaxe worn out in the tunnel: a stone pickaxe made`);
        return true;
      }
      if (has) {
        log.push(`the last pickaxe nearly worn out, none made (${made || "the craft gave none"})`);
        return true;
      }
      noPickaxe = `no pickaxe left for the tunnels (the last one worn out) and none could be made here (${made || "the craft gave none"})`;
    } else noPickaxe = "no pickaxe left for the tunnels (the second worn out in this call)";
    log.push(noPickaxe);
    return false;
  };
  /**
   * The way for a new leg (7u): of the four, none tunnelled from within 12 of here before (the memory's
   * legs), none back along a tunnel (two or more of its next 16 cells walked), none into lava or water;
   * the one with the most rock in its next 8 cells at the feet and the head (new ground), the facing on
   * a tie. Null when every way is spent.
   */
  const pickWay = (): [number, number] | null => {
    const feet = bot.entity.position.floored();
    const near = legsNear(mem, feet, 12);
    const face = facing(bot);
    const out: Array<{ w: [number, number]; score: number }> = [];
    for (const w of [face, ...WAYS.filter((v) => v[0] !== face[0] || v[1] !== face[1])]) {
      if (near.some((l) => l.way[0] === w[0] && l.way[1] === w[1])) continue;
      const a = feet.offset(w[0], 0, w[1]);
      if ([a, a.offset(0, 1, 0)].some((c) => isLava(blockAt(c)) || isWater(blockAt(c)))) continue;
      let walked = 0;
      for (let d = 1; d <= 16; d++) if (walkedAt(mem, feet.offset(w[0] * d, 0, w[1] * d))) walked++;
      if (walked >= 2) continue;
      let rock = 0;
      for (let d = 1; d <= 8; d++) for (const dy of [0, 1]) if (isSolid(blockAt(feet.offset(w[0] * d, dy, w[1] * d)))) rock++;
      out.push({ w, score: walked * 20 - rock });
    }
    out.sort((a, b) => a.score - b.score);
    return out[0]?.w ?? null;
  };

  /** The lake seen passed by (7u): kept in the memory with why, its lava out of the search from now on. */
  const passLake = (at: Vec3): void => {
    const top = [...reasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([w]) => w);
    const why = `${seen.size} still lava, no site${top.length ? ` (${top.join("; ")})` : ""}${roomWhy ? `, ${roomWhy}` : seen.size < ROOM_LAVA ? `, too little for a room (${ROOM_LAVA})` : ""}`;
    const cells = new Set([...seen.keys()]);
    const nearest = [...seen.values()].sort((a, b) => a.distanceTo(at) - b.distanceTo(at))[0] ?? at;
    mem.passed.push({ at: nearest.clone(), why, cells });
    log.push(`the lake at (${nearest.x}, ${nearest.y}, ${nearest.z}) passed by: ${why}`);
    seen.clear();
    walkedAlong = false;
    stalls = 0;
    roomWhy = "";
  };

  /** Still lava in sight now, kept: the lake as the eyes have seen it. */
  const look = async (): Promise<number> => {
    // Many: findBlocks keeps the nearest, and a deep lake's cells under its top are nearer than the top
    // further off (5m3). Only the top is looked at (lava under lava is out of sight anyway).
    const found = bot.findBlocks({ matching: lavaId, maxDistance: LOOK, count: 20000 });
    let added = 0;
    const tops: Vec3[] = [];
    for (let i = 0, checked = 0; i < found.length; i++) {
      const p = found[i];
      if (seen.has(key(p))) continue;
      // A lake passed by before (7u: 228.4 min stopped at 227.9's small lake again).
      if (mem.passed.some((l) => l.cells.has(key(p)))) {
        passedNear = true;
        continue;
      }
      const b = blockAt(p);
      if (!isLava(b) || isLava(blockAt(p.offset(0, 1, 0)))) continue;
      if (++checked % 48 === 47) await turn();
      if (!blockInSight(bot, p)) continue;
      if (!isStillLava(b)) {
        flowingSeen.add(key(p));
        continue;
      }
      // 10w: the source of a fall or a stream, alone in the rock: no lake.
      if (isSpring(p, lavaAt)) {
        springsSeen.add(key(p));
        continue;
      }
      seen.set(key(p), p);
      tops.push(p);
      lakeTopsSeen++;
      added++;
    }
    // 9c: the lakes the search sees kept with those the eyes saw at other work (lavaLakes.ts).
    if (overworld) noteLavaTops(bot, tops);
    looked.push(bot.entity.position.floored());
    if (!mem.water || mem.water.distanceTo(bot.entity.position) > 32) noteWater(bot);
    return added;
  };

  /** The sites at the lava seen, an edge cell of each in sight at least (the rest the digs open), the best first. */
  const sites = async (): Promise<SitePlan[]> => {
    const out: SitePlan[] = [];
    let n = 0;
    for (const s of seen.values()) {
      for (const f of framesAt(s)) {
        if (++n % 160 === 0) await turn();
        // A site that could not be dug out or cast at before (7u: 136.8 min).
        if (mem.badSites.some((b) => b.key === frameKey(f) || b.at.distanceTo(cellAt(f, 0, 1, 2)) <= 2)) {
          reasons.set("a site tried before", (reasons.get("a site tried before") ?? 0) + 1);
          continue;
        }
        let r = planSite(blockAt, f, false);
        if ("why" in r) {
          const r3 = planSite(blockAt, f, true);
          if ("plan" in r3) r = r3;
        }
        if (!("plan" in r)) {
          const why = r.why.replace(/\(-?\d+,-?\d+,-?\d+\)/g, "(..)").replace(/ \(.*$/, "");
          if (!/^the shore at|^the edge at/.test(why)) reasons.set(why, (reasons.get(why) ?? 0) + 1);
          continue;
        }
        // Lava left for the buckets once the water has run (castSite's lavaOff): a cast that would run
        // dry at step 10, as three did at cave lakes in p1, is no site.
        // 13m: or the lava the front stand's bucket takes beside the frame, its layers down (castFront.ts): z11r-s2 left its lake
        // twice, "14 / 22 still lava seen; too little lava past the water's run".
        r.plan.lavaFront = frontDigs(blockAt, f) !== null ? frontLava(blockAt, f) : 0;
        if (r.plan.lavaOff < MIN_LAVA_PAST_WATER && r.plan.lavaFront < castLavaNeed(r.plan.three)) {
          reasons.set("too little lava past the water's run", (reasons.get("too little lava past the water's run") ?? 0) + 1);
          continue;
        }
        if (r.plan.digs.length > MAX_DIGS) {
          reasons.set(`more than ${MAX_DIGS} blocks to dig`, (reasons.get(`more than ${MAX_DIGS} blocks to dig`) ?? 0) + 1);
          continue;
        }
        out.push(r.plan);
      }
    }
    // The best first, each kept only when the bot can get behind its shore on foot (not across the lake).
    const ranked = rankSites(out, bot.entity.position);
    const from = bot.entity.position.floored();
    const kept: SitePlan[] = [];
    for (const p of ranked.slice(0, 12)) {
      await turn();
      if (MAIN_STANDS.some((c) => reachableOnFoot(blockAt, from, cellAt(p.frame, ...c)))) kept.push(p);
      else reasons.set("its shore not to be reached on foot (across the lava)", (reasons.get("its shore not to be reached on foot (across the lava)") ?? 0) + 1);
      if (kept.length > 0) break;
    }
    return kept;
  };

  /** Open cells on the shore of the still lava seen, one over its top, to stand in and look from; the nearest not yet looked from first. */
  const shoreStands = (): Vec3[] => {
    const out = new Map<string, Vec3>();
    for (const s of seen.values()) {
      if (!isOpen(blockAt(s.offset(0, 1, 0)))) continue;
      for (const d of SIDES) {
        const c = s.plus(d).offset(0, 1, 0);
        if (out.has(key(c))) continue;
        if (looked.some((l) => l.distanceTo(c) < 4)) continue;
        if (isSolid(blockAt(c.offset(0, -1, 0))) && isOpen(blockAt(c)) && isOpen(blockAt(c.offset(0, 1, 0)))) out.set(key(c), c);
      }
    }
    const here = bot.entity.position;
    return [...out.values()].sort((a, b) => a.distanceTo(here) - b.distanceTo(here));
  };

  /** 9c: the walks to a lake seen before (lavaLakes.ts) in this call, and the lakes walked to. */
  let trips = 0;
  const tripped = new Set<LavaLake>();
  /** A stand on the lake's shore one over its top, nearest `from`: firm ground, the feet and the head open; null when none is loaded. */
  const shoreOf = (lake: LavaLake, from: Vec3): Vec3 | null => {
    const tops = [...lake.cells]
      .map((k) => {
        const [x, y, z] = k.split(",").map(Number);
        return new Vec3(x, y, z);
      })
      .sort((a, b) => a.distanceTo(from) - b.distanceTo(from))
      .slice(0, 300);
    let best: Vec3 | null = null;
    for (const t of tops) {
      for (const d of SIDES) {
        const c = t.plus(d).offset(0, 1, 0);
        const floor = blockAt(c.offset(0, -1, 0));
        if (!isSolid(floor) || isLava(floor) || !isOpen(blockAt(c)) || !isOpen(blockAt(c.offset(0, 1, 0)))) continue;
        if (!best || c.distanceTo(from) < best.distanceTo(from)) best = c;
      }
      if (best && best.distanceTo(from) <= t.distanceTo(from)) break;
    }
    return best;
  };
  /**
   * 9c: to a lake seen before and fit for the cast (lavaLakes.ts lakeForCast): down by a stair towards it first when it
   * lies 8 or more below (the pathfinder plans no long way down through the rock), then goTo's walk (it digs, bridges,
   * swims) to a stand on its shore; there a look. A walk that does not get within 4 of it counts against the lake.
   * 14b: to a lake UP_TRIP or more above, up by the way over the ground first (tripKnobs.groundFirst), then goTo's walk.
   */
  const tripTo = async (offer: { lake: LavaLake; top: Vec3Like }): Promise<void> => {
    const { lake, top } = offer;
    const from = bot.entity.position.floored();
    const word = lakeWord(lake, from);
    const stand = shoreOf(lake, from) ?? new Vec3(top.x, top.y + 1, top.z);
    const t0 = Date.now();
    let why = "";
    // A pickaxe for the walk's digs first, as for the tunnels (7u's ensurePickaxe: castPortal7u.itest 6, the open
    // profile: the walk to the lake kept behind the rock wore out the last stone pickaxe, and none could be made after).
    await ensurePickaxe();
    try {
      if (from.y - stand.y >= 8) {
        const dx = stand.x - from.x;
        const dz = stand.z - from.z;
        const direction = Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? "east" : "west") : dz >= 0 ? "south" : "north";
        const r = await digDown(ctx, stand.y, { direction });
        noteWalked(mem, bot.entity.position.floored());
        log.push(`down towards the lava lake seen before: to y ${Math.floor(r.position.y)}${r.reached ? "" : ` (${r.stoppedBecause ?? "not reached"})`}`);
      }
      // 14b: up towards it first by the way over the ground when it lies UP_TRIP or more above (tripKnobs.groundFirst).
      if (tripKnobs.groundFirst && stand.y - from.y >= UP_TRIP) {
        try {
          const over = await walkOverTheGround(ctx, new goals.GoalNear(stand.x, stand.y, stand.z, 2), Math.max(20_000, deadline - Date.now()), "to the lava lake seen before", (c, g, ms, w) => runGoal(c, g, ms, w).then(() => 0));
          log.push(over ? `up towards the lava lake seen before: ${over}, to (${Math.floor(bot.entity.position.x)}, ${Math.floor(bot.entity.position.y)}, ${Math.floor(bot.entity.position.z)})` : "up towards the lava lake seen before: no way over the ground found");
        } catch (error) {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          log.push(`up towards the lava lake seen before over the ground: ${error instanceof Error ? error.message.slice(0, 120) : String(error)}`);
        }
      }
      const left = Math.max(20_000, deadline - Date.now());
      await goTo(ctx, { x: stand.x, y: stand.y, z: stand.z }, { range: 2, timeoutMs: Math.min(left, defaultNavTimeout(bot.entity.position.distanceTo(stand))) });
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      why = error instanceof Error ? error.message.slice(0, 160) : String(error);
    }
    const s = Math.round((Date.now() - t0) / 1000);
    if (bot.entity.position.distanceTo(stand.offset(0.5, 0, 0.5)) > 4) {
      lakeTripFailed(lake);
      log.push(`to the lava ${lake.fit ? "lake " : ""}seen before at ${word}: no way there in ${s} s (${why || "not reached"})`);
      return;
    }
    noteWalked(mem, bot.entity.position.floored());
    const added = await look();
    // The lava remembered all gone (scooped, turned): that lake let go.
    const still = [...lake.cells].slice(0, 300).some((k) => {
      const [x, y, z] = k.split(",").map(Number);
      return isStillLava(blockAt(new Vec3(x, y, z)));
    });
    if (!still) {
      lake.tripFails = TRIP_FAILS_MAX;
      log.push(`to the lava seen before at ${word}: there in ${s} s, the lava remembered there is gone`);
      return;
    }
    log.push(`to the lava ${lake.fit ? "lake " : ""}seen before at ${word}: there in ${s} s, ${added} still lava in sight`);
  };
  /**
   * 9c, the owner's fourth word (2026-11-24, translated): "even when only one block of the lava lake is visible and the
   * rest walled in, the agent should dig the lava free and, as before, cast the portal beside it into a free (if need
   * be self-dug) room." The lake's top dug free from where the bot stands: the rock one over the still lava that lies
   * beside the lava seen under that rock, nearest first, each block in sight and reach (mc.mine's rules, its lava rule
   * among them), none with lava or water beside or over it (rockToDig), never the bot's own floor; a look after each.
   * Until the lake shows FREE_ENOUGH or no block is left in reach from here. Where the bot stands two over
   * the lava's top beside it, one step down first: its floor dug where firm ground with no lava lies under and beside it
   * (the stand one over the lava's level, as the scheme's). The blocks dug, for the log.
   */
  let freeDigs = 0;
  let freeTried = false;
  const freeBad = new Set<string>();
  const freeCandidates = (): Vec3[] => {
    const feet = bot.entity.position.floored();
    const eye = eyesOf(bot);
    const out = new Map<string, Vec3>();
    for (const t of seen.values()) {
      for (const d of SIDES) {
        const n = t.plus(d);
        if (seen.has(key(n)) || !isStillLava(blockAt(n))) continue;
        const c = n.offset(0, 1, 0);
        const k = key(c);
        if (out.has(k) || freeBad.has(k) || c.equals(feet.offset(0, -1, 0)) || !isSolid(blockAt(c)) || !rockToDig(blockAt, c)) continue;
        if (eye.distanceTo(c.offset(0.5, 0.5, 0.5)) > 4.5) continue;
        out.set(k, c);
      }
    }
    return [...out.values()].sort((a, b) => a.distanceTo(eye) - b.distanceTo(eye));
  };
  const stepDown = async (): Promise<boolean> => {
    const feet = bot.entity.position.floored();
    const tops = [...seen.values()].filter((t) => Math.abs(t.x - feet.x) <= 3 && Math.abs(t.z - feet.z) <= 3);
    // Only where the one step makes the stand one over the lava's top (castCave9c 7: the feet two over it). Three or
    // more over, a step leaves the bot as far from the scheme's stand as before and only costs time: in castSite.itest's
    // v1a (four over, the lake's streams still running after the lay) the walk to the shore that came after it met a
    // stream the line's walk, a second earlier, passed before it ran there (8 to 45 samples in lava; the line 0).
    if (tops.length === 0 || feet.y !== Math.max(...tops.map((t) => t.y)) + 2) return false;
    const floor = feet.offset(0, -1, 0);
    const under = blockAt(floor.offset(0, -1, 0));
    if (!isSolid(under) || isLava(under) || !rockToDig(blockAt, floor)) return false;
    const ok = await mine(ctx, floor, { allowLava: true, pickUp: false }).then(
      () => true,
      (error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        return false;
      }
    );
    if (!ok) return false;
    for (let i = 0; i < 20 && Math.floor(bot.entity.position.y + 0.05) >= feet.y; i++) await new Promise((r) => setTimeout(r, 50));
    noteWalked(mem, bot.entity.position.floored());
    log.push(`a step down to y ${Math.floor(bot.entity.position.y + 0.05)}, one over the lava's top beside it`);
    await look();
    return true;
  };
  const digFree = async (): Promise<number> => {
    freeTried = true;
    let dug = 0;
    let stepped = false;
    const before = seen.size;
    for (let i = 0; i < FREE_DIGS && freeDigs < FREE_DIGS && seen.size < FREE_ENOUGH; i++) {
      throwIfAborted(ctx);
      const eye = eyesOf(bot);
      const cands = freeCandidates();
      let c = cands.find((q) => "sight" in blockSight(bot.world, eye, q));
      if (!c) {
        // In reach but hidden (castCave9c 6: from a tunnel one wide the lake's cells two off its line lay behind the
        // tunnel's walls): the rock that hides the nearest dug first, room made to get at the lava (the owner's word),
        // at the feet's height or over it, nothing that lets a liquid in.
        const feet = bot.entity.position.floored();
        for (const q of cands.slice(0, 6)) {
          const s = blockSight(bot.world, eye, q);
          const hider = "blocker" in s ? s.blocker?.position : undefined;
          if (!hider || freeBad.has(key(hider)) || hider.y < feet.y || !isSolid(blockAt(hider)) || !rockToDig(blockAt, hider)) continue;
          if (!("sight" in blockSight(bot.world, eye, hider))) continue;
          c = hider;
          break;
        }
      }
      if (!c) {
        if (!stepped && (stepped = await stepDown())) continue;
        break;
      }
      freeDigs++;
      const ok = await mine(ctx, c, { allowLava: true, pickUp: false }).then(
        () => true,
        (error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          return false;
        }
      );
      if (!ok) {
        freeBad.add(key(c));
        continue;
      }
      dug++;
      await look();
    }
    if (dug > 0 || stepped) log.push(`the lava under the rock dug free: ${dug} blocks over it dug, ${seen.size - before} more still lava in sight (${seen.size} in all)`);
    return dug + (stepped ? 1 : 0);
  };
  /** 9c: a lake seen before and fit for the cast that the call did not go to, further off than LAKE_TRIP_MAX: said in the error. */
  const farLake = (): string => {
    if (!overworld) return "";
    const here = bot.entity.position.floored();
    const far = lakeToOffer(lakeBook(bot).lakes, here, mem, { skip: tripped, max: 400 });
    if (!far || far.distance <= LAKE_TRIP_MAX) return "";
    return ` A lava lake fit for the cast was seen at ${lakeWord(far.lake, here)}: mc.goTo there, then mc.castPortal() there.`;
  };

  /** 10w: a lake fit for the cast seen before that the call did not go to (within 400), as the next step after a fall. */
  const knownLake = (): string => {
    if (!overworld) return "";
    const here = bot.entity.position.floored();
    const k = lakeToOffer(lakeBook(bot).lakes, here, mem, { skip: tripped, max: 400 });
    return k ? ` Next: a lava lake fit for the cast was seen at ${lakeWord(k.lake, here)}: mc.goTo there, then mc.castPortal() there.` : "";
  };

  /**
   * A room dug beside the lake (5m3, the owner's word), when no site at its edges fits: an entry cell
   * near the bot (one it can walk to, not across the lava) with rock enough beside it for the room
   * (castSite's planRoom: every cell the water or the lava can reach walled by rock, the water kept in
   * by the door, still lava for the buckets near the entry), the nearest first.
   */
  let roomWhy = "";
  let roomsTried = 0;
  const room = async (): Promise<SitePlan | null> => {
    if (seen.size < ROOM_LAVA || Date.now() > roomBy) return null;
    roomsTried++;
    const from = bot.entity.position.floored();
    const entries: Vec3[] = [];
    for (let dx = -ROOM_ENTRY_WITHIN; dx <= ROOM_ENTRY_WITHIN; dx++) {
      for (let dz = -ROOM_ENTRY_WITHIN; dz <= ROOM_ENTRY_WITHIN; dz++) {
        for (const dy of [0, -1, 1]) {
          const e = from.offset(dx, dy, dz);
          if (isSolid(blockAt(e.offset(0, -1, 0))) && isOpen(blockAt(e)) && isOpen(blockAt(e.offset(0, 1, 0)))) entries.push(e);
        }
      }
    }
    entries.sort((a, b) => a.distanceTo(from) - b.distanceTo(from));
    const lava = [...seen.values()];
    const whys = new Map<string, number>();
    let n = 0;
    for (const e of entries) {
      if (++n % 4 === 0) await turn();
      const r = roomAt(blockAt, e, lava);
      if ("why" in r) {
        whys.set(r.why, (whys.get(r.why) ?? 0) + 1);
        continue;
      }
      if (!e.equals(from) && !reachableOnFoot(blockAt, from, e, 3000)) {
        whys.set("its entry not to be reached on foot", (whys.get("its entry not to be reached on foot") ?? 0) + 1);
        continue;
      }
      return r.plan;
    }
    const top = [...whys.entries()].sort((a, b) => b[1] - a[1])[0];
    roomWhy = `no room beside the lake from (${from.x}, ${from.y}, ${from.z}) (${entries.length} entries: ${top ? top[0] : "none"})`;
    return null;
  };

  /** One step of a tunnel one wide and two high in direction (dx, dz): the doorway dug, a look through it, then into it. */
  const tunnelStep = async (dx: number, dz: number): Promise<"stepped" | "lake" | "drop" | string> => {
    const feet = bot.entity.position.floored();
    const ahead = feet.offset(dx, 0, dz);
    const dugHere = [ahead, ahead.offset(0, 1, 0)].some((c) => !isOpen(blockAt(c)));
    // Not under gravel or sand: dug out, it falls onto the head (p1 i: the free_head reflex broke four
    // calls off in one tunnel).
    const over = blockAt(ahead.offset(0, 2, 0));
    // Gravel or sand over the way (7u: 144.9 min, "gravel over the way" ended the search): dug down out
    // of the doorway from the cell behind it, as a player does, each fall landing ahead, not on the head.
    if (dugHere && over && FALLS.has(over.name)) {
      const why = await clearFalls(ahead);
      if (why) return why;
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      const todo = [ahead.offset(0, 1, 0), ahead].filter((c) => !isOpen(blockAt(c)));
      if (todo.length === 0) break;
      const c = todo[0];
      const b = blockAt(c);
      if (isLava(b) || isWater(b)) return `${b!.name} ahead at (${c.x}, ${c.y}, ${c.z})`;
      try {
        await mine(ctx, c, { allowLava: true, pickUp: false });
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        const top = (error as { data?: { lavaTop?: number } }).data?.lavaTop;
        if (typeof top === "number") refusalTop = top;
        return `could not dig (${c.x}, ${c.y}, ${c.z}): ${error instanceof Error ? error.message.slice(0, 160) : String(error)}`;
      }
    }
    if ([ahead, ahead.offset(0, 1, 0)].some((c) => !isOpen(blockAt(c)))) return `the way at (${ahead.x}, ${ahead.y}, ${ahead.z}) stays shut`;
    await look();
    const floor = blockAt(ahead.offset(0, -1, 0));
    if (isLava(floor)) return "lake";
    if (!isSolid(floor)) return "drop";
    const stepped = await runGoal(ctx, new goals.GoalBlock(ahead.x, ahead.y, ahead.z), 8000, "a step along the tunnel").then(
      () => true,
      (error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        return false;
      }
    );
    if (!stepped) return `the step to (${ahead.x}, ${ahead.y}, ${ahead.z}) did not come off`;
    tunnelled++;
    if (dugHere) dugSteps++;
    noteWalked(mem, ahead);
    if (leg) leg.blocks++;
    return "stepped";
  };

  /**
   * The falling blocks over the doorway `ahead` dug down out of the way: the head cell (then the feet
   * cell) dug from where the bot stands, each block over it falling in, until nothing that falls is
   * over the doorway; at most MAX_FALLS digs. Null when the way is clear; else why not.
   */
  const clearFalls = async (ahead: Vec3): Promise<string | null> => {
    let digs = 0;
    for (let guard = 0; guard < MAX_FALLS + 4; guard++) {
      const cells = [ahead.offset(0, 1, 0), ahead];
      const todo = cells.find((c) => !isOpen(blockAt(c)));
      const over = blockAt(ahead.offset(0, 2, 0));
      if (!todo && !FALLS.has(over?.name ?? "")) return null;
      if (!todo) {
        // Over the open doorway and not fallen yet: a moment for it.
        await new Promise((r) => setTimeout(r, 300));
        if (FALLS.has(blockAt(ahead.offset(0, 2, 0))?.name ?? "") && isOpen(blockAt(ahead.offset(0, 1, 0)))) {
          // Held up (a falling block stays put until a neighbour changes): the way's head cell is open
          // under it, which is a fall waiting for the bot's head. Go round instead.
          return `${over?.name} over the way at (${ahead.x}, ${ahead.y + 2}, ${ahead.z}) that does not fall`;
        }
        continue;
      }
      const b = blockAt(todo);
      if (isLava(b) || isWater(b)) return `${b!.name} ahead at (${todo.x}, ${todo.y}, ${todo.z})`;
      if (digs >= MAX_FALLS) return `${over?.name ?? "gravel"} over the way at (${ahead.x}, ${ahead.y + 2}, ${ahead.z}): ${digs} dug, more over it`;
      try {
        await mine(ctx, todo, { allowLava: true, pickUp: false });
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        return `could not dig (${todo.x}, ${todo.y}, ${todo.z}) under the ${over?.name ?? "gravel"}: ${error instanceof Error ? error.message.slice(0, 120) : String(error)}`;
      }
      digs++;
      // The next block falls into the cell dug: about half a second to land.
      for (let i = 0; i < 8 && isOpen(blockAt(todo)) && FALLS.has(blockAt(todo.offset(0, 1, 0))?.name ?? ""); i++) await new Promise((r) => setTimeout(r, 150));
    }
    return `${blockAt(ahead.offset(0, 2, 0))?.name ?? "gravel"} over the way at (${ahead.x}, ${ahead.y + 2}, ${ahead.z})`;
  };

  /** A doorway towards (dx, dz) from where the bot stands: the feet and head cells dug (mine's lava rule holds), a look through it. */
  const doorway = async (dx: number, dz: number): Promise<void> => {
    const ahead = bot.entity.position.floored().offset(dx, 0, dz);
    for (const c of [ahead.offset(0, 1, 0), ahead]) {
      const b = blockAt(c);
      if (isOpen(b) || isLava(b) || isWater(b)) continue;
      try {
        await mine(ctx, c, { allowLava: true, pickUp: false });
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        return;
      }
    }
    await look();
  };

  /** Up to `feetY` from below: the cell over the head dug (mine's lava rule holds), a block under the feet. */
  const climbTo = async (feetY: number): Promise<string | null> => {
    const from = bot.entity.position.y;
    for (let i = 0; i < 8 && Math.floor(bot.entity.position.y + 0.05) < feetY; i++) {
      throwIfAborted(ctx);
      const over = bot.entity.position.floored().offset(0, 2, 0);
      if (!isOpen(blockAt(over))) {
        if (isLava(blockAt(over)) || isWater(blockAt(over))) return `${blockAt(over)!.name} over the head`;
        try {
          await mine(ctx, over, { allowLava: true, pickUp: false });
        } catch (error) {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          return `could not dig over the head: ${error instanceof Error ? error.message.slice(0, 120) : String(error)}`;
        }
      }
      try {
        await pillar(ctx, 1);
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        return `could not go up: ${error instanceof Error ? error.message.slice(0, 120) : String(error)}`;
      }
    }
    log.push(`up from y ${Math.floor(from)} to ${Math.floor(bot.entity.position.y + 0.05)}`);
    return null;
  };

  const result = (plan: SitePlan): FoundSite => {
    const at = cellAt(plan.frame, 1, 0, 1);
    if (plan.room) {
      const top = [...reasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([w]) => w);
      log.push(`no site at the lake's edges${top.length ? ` (${top.join("; ")})` : ""}: a room dug beside it, its row at (${at.x}, ${at.y}, ${at.z}), ${plan.digs.length} blocks to dig, ${plan.room.lava} still lava near its entry`);
    } else log.push(`a site at the edge (${at.x}, ${at.y}, ${at.z}), ${plan.digs.length} blocks to dig`);
    return { plan, log, seen: seen.size, lava: [...seen.values()] };
  };

  await look();
  for (let round = 0; round < 240; round++) {
    throwIfAborted(ctx);
    // roomOnly (the server tests): a room at a real lake whose edges have sites.
    const best = options.roomOnly ? undefined : (await sites())[0];
    if (best) return result(best);
    if (Date.now() > deadline) break;
    // 9c. No lake fit for the cast in sight (no site at the lava seen, too little of it for a room): first to the
    // nearest lake seen before that is fit (lavaLakes.ts), before a search that does not know where to go (z7d-s3:
    // 37 minutes of digging down and walking about after a small lake failed).
    if (overworld && !options.roomOnly && trips < MAX_TRIPS && seen.size < ROOM_LAVA) {
      const offer = await lakeForCast(bot, [...seen.values()], tripped);
      // Not to a lake within hearing while lava is heard: the search goes towards what it hears there, as on the line
      // (castSite.itest's revcast fixture, the open profile: a walk of 5 to the lake kept through the rock below chose
      // a site whose step 2 found no face; the line's way down towards the lava heard casts there).
      const heardNear = offer !== null && offer.distance <= TRIP_NOT_WITHIN_HEARD && heardSounds(bot, 10_000).some((h) => h.what === "lava");
      if (offer && !heardNear) {
        trips++;
        tripped.add(offer.lake);
        await tripTo(offer);
        continue;
      }
    }
    // 9c. The lake under the rock, a block or a few of it in sight: its top dug free (digFree) before the shore or a
    // room is weighed.
    if (overworld && !options.roomOnly && seen.size > 0 && seen.size < FREE_ENOUGH && freeDigs < FREE_DIGS && (freeCandidates().length > 0 || !freeTried)) {
      if ((await digFree()) > 0) continue;
    }
    // 2. Along the shore of the lava seen; after a few walks with no site, a room beside the lake.
    const stands = walks < MAX_WALKS ? shoreStands() : [];
    if (seen.size >= ROOM_LAVA && (options.roomOnly || walks >= ROOM_AFTER_WALKS || stands.length === 0)) {
      const plan = await room();
      if (plan) return result(plan);
    }
    if (stands.length > 0) {
      walks++;
      const to = stands[0];
      const ok = await runGoal(ctx, new goals.GoalBlock(to.x, to.y, to.z), 25000, `to the lake's shore at (${to.x}, ${to.y}, ${to.z})`).then(
        () => true,
        (error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          return false;
        }
      );
      looked.push(to);
      if (ok) noteWalked(mem, bot.entity.position.floored());
      if (ok) {
        const added = await look();
        log.push(`to the shore at (${to.x}, ${to.y}, ${to.z}): ${added} more still lava in sight`);
      }
      continue;
    }
    // 10w: nothing of a lake seen in this call, only a fall or a stream (flowing lava, a spring it runs out of): no lake
    // for the cast here, said at once with the next step, no tunnel towards that lava nor its sound (the owner's word).
    if (!passedNear && onlyFall({ lakeTops: lakeTopsSeen, flowing: flowingSeen.size, springs: springsSeen.size })) {
      throw new ActionError("not_found", fallOnlyWords({ flowing: flowingSeen.size, springs: springsSeen.size, done: log, far: knownLake() }), { log, seen: 0, flowing: flowingSeen.size, springs: springsSeen.size, noLake: true });
    }
    // 3. Towards the lava heard, one over its top.
    const feet = bot.entity.position.floored();
    const feetY = Math.floor(bot.entity.position.y + 0.05);
    // Lava heard above the bot deep down is a fall or a pool higher up, not a lake at -55 (p1: ten calls
    // tunnelled at -54 towards lava heard "above ~10"): not followed there.
    const heardAny = heardOff ? undefined : heardSounds(bot, 10_000).find((h) => h.what === "lava");
    let heard = heardAny && !(overworld && feetY < DEEP_FROM && feetY <= DEEP_LAVA_TOP + 2 && heardAny.height === "above") ? heardAny : undefined;
    // Not the lava of a pocket found before, nor of a lake passed by (7u).
    if (heard) {
      const left = heardLeftAt(mem, feet);
      if (left) {
        if (left !== heardLeft) log.push(`the lava heard ${heard.direction} left: ${left}`);
        heardLeft = left;
        heard = undefined;
      }
    }
    const seenTop = [...seen.values()].filter((p) => isOpen(blockAt(p.offset(0, 1, 0)))).map((p) => p.y);
    // Deep down the lakes' top is -55 whatever a refused dig said (5v's cave: a lava fall's top at -48
    // sent the climb up into lava over the head); the refusal's top counts higher up only.
    const deep = overworld && feetY < DEEP_FROM;
    const level = seenTop.length > 0 ? Math.max(...seenTop) : deep ? DEEP_LAVA_TOP : refusalTop;
    // Lava heard that was left (a pocket, a lake passed by): the search goes on in legs at this height.
    const heardWasLeft = !heard && (heardOff || (!!heardAny && heardLeft !== ""));
    if (level === null && !heard && !heardWasLeft) {
      // High up with nothing in sight or heard: down to the lakes' top, as a player digs down (7u: at 95.0
      // and 142.2 min the call said so and the model dug down itself), when the call has the time.
      if (overworld && surfaceDigs === 0 && seen.size === 0 && deadline - Date.now() > 150_000) {
        surfaceDigs++;
        const r = await digDown(ctx, DEEP_LAVA_TOP + 1).catch((error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          log.push(`nothing in sight or heard at y ${feetY}; could not dig down to y ${DEEP_LAVA_TOP + 1}: ${error instanceof Error ? error.message.slice(0, 140) : String(error)}`);
          return null;
        });
        if (r) {
          log.push(`nothing in sight or heard at y ${feetY}: dug down to y ${Math.floor(r.position.y)}${r.reached ? "" : ` (${r.stoppedBecause ?? "not reached"})`}`);
          noteWalked(mem, bot.entity.position.floored());
          await look();
          continue;
        }
      }
      if (seen.size === 0 && flowingSeen.size === 0) throw new ActionError("not_found", `no lava in sight or heard here (y ${feetY})${log.length ? ` (${log.join("; ")})` : ""}: the lakes for the cast lie deep down (their top at y ${DEEP_LAVA_TOP}: mc.digDown(${DEEP_LAVA_TOP + 1}), then mc.castPortal() again), in caves and now and then on the surface.${farLake()}`, { log });
      break;
    }
    if (level !== null && feetY < level + 1) {
      const why = await climbTo(level + 1);
      if (why) {
        log.push(`could not get up to y ${level + 1}: ${why}`);
        break;
      }
      continue;
    }
    // Deep down with no still lava seen: the lakes lie at y -55, whatever lava is heard at this height
    // (p1: at y -43 the lava heard was a flowing fall, and a tunnel there found only that).
    if (level === DEEP_LAVA_TOP && overworld && feetY > level + 1 && digDowns < 3) {
      digDowns++;
      const r = await digDown(ctx, level + 1).catch((error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        return null;
      });
      log.push(r ? `dug down to y ${Math.floor(r.position.y)}${r.reached ? "" : ` (${r.stoppedBecause ?? "not reached"})`}` : `could not dig down to y ${level + 1}`);
      noteWalked(mem, bot.entity.position.floored());
      await look();
      if (r?.reached) continue;
      // Stopped on the way (a perch, a cave, water): a few steps on along the level, then again.
      const [fx, fz] = facing(bot);
      for (let i = 0; i < 4; i++) if ((await tunnelStep(fx, fz)) !== "stepped") break;
      continue;
    }
    if (!(await ensurePickaxe())) break;
    if (dugSteps >= MAX_TUNNEL || tunnelled >= 2 * MAX_TUNNEL) {
      endLeg(`${leg?.blocks ?? 0} blocks, the call's tunnelling done`);
      log.push(`tunnelled ${tunnelled} blocks (${dugSteps} dug)`);
      break;
    }
    // Towards the lava heard, never back into a cell walked before (7u: 112.6 to 115.1 min, six calls
    // walked back and forth under a pocket of lava three over the tunnel, "here", "east", "north" by
    // turns: the lava heard round the tunnel is a pocket behind the rock, not a lake). With none heard,
    // legs of LEG blocks into new rock, each turning to a way not tunnelled from here before.
    let ways: Array<[number, number]>;
    const following = !!heard;
    if (heard) {
      const w = COMPASS[heard.direction];
      const [hx, hz] = w ? w[tunnelled % w.length] : [0, 0];
      if (!w || walkedAt(mem, feet.offset(hx, 0, hz))) {
        mem.pockets.push(feet.clone());
        log.push(`at (${feet.x}, ${feetY}, ${feet.z}): the lava heard ${heard.direction} ~${heard.distance} is round the tunnel (${w ? "back the way it came" : "right here"}): a pocket behind the rock, not a lake; left`);
        continue;
      }
      endLeg("turned towards the lava heard");
      ways = w;
    } else {
      if (leg && leg.blocks >= LEG) endLeg(`${leg.blocks} blocks, no lake`);
      if (!leg) {
        const way = pickWay();
        if (!way) {
          const near = legsNear(mem, feet, 12);
          log.push(`at (${feet.x}, ${feetY}, ${feet.z}): every way from here tunnelled before (${near.map((l) => `${wayName(l.way)} ${l.blocks}`).join(", ") || "or shut"})`);
          break;
        }
        leg = { from: feet.clone(), way, blocks: 0 };
      }
      ways = [leg.way];
    }
    const [dx, dz] = ways[tunnelled % ways.length];
    const seenBefore = seen.size;
    const step = await tunnelStep(dx, dz);
    if (step === "stepped") {
      stalls = 0;
      failedSteps = 0;
      continue;
    }
    // The pickaxe wore out in this step: the next round makes one (ensurePickaxe), the way kept.
    if (/drops nothing without a tool/.test(step) && !bot.inventory.items().some((i) => i.name.endsWith("_pickaxe"))) continue;
    // At the lake's wall with no site at what the doorway shows (one cell of its top, the rest under the
    // rock: p1 e): along the wall, both ways, a doorway towards the lake at each step.
    if (step === "lake" && seen.size === seenBefore && !walkedAlong) {
      walkedAlong = true;
      const before = seen.size;
      for (const [sx, sz] of [[-dz, dx], [dz, -dx]] as Array<[number, number]>) {
        const back = bot.entity.position.floored();
        for (let k = 0; k < 6; k++) {
          if ((await tunnelStep(sx, sz)) !== "stepped") break;
          await doorway(dx, dz);
          if ((await sites()).length > 0) break;
        }
        if ((await sites()).length > 0) break;
        // Back to where it met the lake, for the other way.
        await runGoal(ctx, new goals.GoalBlock(back.x, back.y, back.z), 15000, "back along the lake's wall").catch((error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
        });
      }
      log.push(`along the lake's wall at (${Math.floor(bot.entity.position.x)}, ${feetY}, ${Math.floor(bot.entity.position.z)}): ${seen.size - before} more still lava in sight`);
      continue;
    }
    const where = `(${feet.x}, ${feetY}, ${feet.z})`;
    const towards = following ? `towards the lava heard ${heard!.direction}` : `on the tunnel ${wayName(ways[0])}`;
    const what = step === "lake" ? "the lake's top in sight below the doorway" : step === "drop" ? "an opening into a cave below" : step;
    // New lava in sight from the doorway: its shore stands are looked for next round.
    if ((step === "lake" || step === "drop") && seen.size > seenBefore) {
      log.push(`at ${where} ${towards}: ${what}`);
      continue;
    }
    // A cave below with no lava in sight (7u: four calls ended so): kept for the next step, the tunnel turns.
    if (step === "drop") {
      const cave = feet.offset(dx, -1, dz);
      if (!mem.caves.some((c) => c.distanceTo(cave) < 4)) mem.caves.push(cave);
    }
    // The same lake's top again with nothing new and no site at it: the lake passed by (7u: 227.9 and
    // 228.4 min stopped at the same small lake twice), the search goes on past it.
    if (step === "lake" && seen.size > 0 && seen.size === seenBefore && ++stalls >= 2) {
      passLake(feet);
      continue;
    }
    log.push(`at ${where} ${towards}: ${what}`);
    if (following) {
      // A way that stays shut: the other direction of a diagonal; then no more following of the lava heard
      // this call (its way is shut), unless a refused dig said its top and the bot is below it.
      if (ways.length > 1) {
        const [ex, ez] = ways[(tunnelled + 1) % ways.length];
        const again = await tunnelStep(ex, ez);
        if (again === "stepped" || again === "lake" || again === "drop") continue;
      }
      if (refusalTop !== null && feetY < refusalTop + 1) continue;
      heardOff = true;
    } else endLeg(what);
    if (++failedSteps >= 4) break;
  }
  // The last chance at the lake seen: a room beside it.
  if (seen.size >= ROOM_LAVA) {
    const plan = await room();
    if (plan) return result(plan);
  }
  endLeg(`${leg?.blocks ?? 0} blocks, the call's time`);
  if (roomWhy) log.push(roomWhy);
  else if (roomsTried === 0 && seen.size >= ROOM_LAVA && Date.now() > roomBy) log.push("no time left for a room beside the lake (about 4 minutes): call mc.castPortal() again here");
  if (tunnelled > 0 && !log.some((l) => l.startsWith("tunnelled"))) log.push(`tunnelled ${tunnelled} blocks (${dugSteps} dug)${Date.now() > deadline ? ", out of time" : ""}`);
  else if (Date.now() > deadline) log.push("out of time for the search");
  const top = [...reasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w]) => w);
  const seenCount = seen.size;
  // A lake with no site and no room for good (not for want of time): passed by in the calls after (7u).
  // Only a lake looked at from more than one place (its shore walked, or along its wall): a lake seen
  // through one doorway may be bigger than it looked.
  if (seen.size > 0 && (roomWhy || seen.size < ROOM_LAVA) && Date.now() <= roomBy && (walks > 0 || walkedAlong)) passLake(bot.entity.position.floored());
  const here = bot.entity.position.floored();
  // The pickaxes' wear, for the next call's tunnels (two digs a block).
  const wear = dugSteps > 0 || noPickaxe ? ` Pickaxes: ${pickaxeUses(bot)} uses left (a tunnel takes about 2 a block).` : "";
  const next = noPickaxe
    ? "Next: a pickaxe first (a stone pickaxe: 3 cobblestone or cobbled deepslate and 2 sticks at a crafting table), then mc.castPortal() again here: it goes on with the ways not tunnelled yet."
    : nextAfterSearch(mem, here, overworld && here.y < DEEP_FROM);
  const far = farLake();
  throw new ActionError(
    "not_found",
    `no site for the cast found (${seenCount} still lava seen${flowingSeen.size ? `, ${flowingSeen.size} flowing` : ""}${springsSeen.size ? `, ${springsSeen.size} single sources a fall runs out of` : ""}${top.length ? `; at the lava seen: ${top.join("; ")}` : ""}; ${log.join("; ") || "nothing done"}).${far || ` ${next}`}${wear}`,
    { log, seen: seenCount, reasons: Object.fromEntries(reasons), legs: legsDone.map((l) => `${wayName(l.way)} ${l.blocks} from (${l.from.x}, ${l.from.y}, ${l.from.z}): ${l.why}`) }
  );
}

/**
 * Digs the site out (the plan's digs), each block from where the bot stands with it in sight and
 * reach, never through another block, mc.mine's lava rule holding; the stands are the site's own
 * cells. Throws failed naming the block it could not get at.
 */
export async function carveSite(ctx: ActionContext, plan: SitePlan, deadline: number): Promise<number> {
  const { bot } = ctx;
  const f = plan.frame;
  const W = (x: number, z: number, y: number): Vec3 => cellAt(f, x, z, y);
  const blockAt = (p: Vec3) => bot.blockAt(p);
  const cells = plan.digs.map((c) => W(...c));
  let dug = 0;
  // Places to stand while digging: the site's own row behind the shore and the shore (y 2), as they open.
  const standsNear = (): Vec3[] => {
    const out: Vec3[] = [];
    for (let x = -2; x <= 0; x++) for (let z = -2; z <= 5; z++) out.push(W(x, z, 2));
    return out.filter((c) => isSolid(blockAt(c.offset(0, -1, 0))) && isOpen(blockAt(c)) && isOpen(blockAt(c.offset(0, 1, 0))));
  };
  const fmt = (p: Vec3): string => `(${p.x}, ${p.y}, ${p.z})`;
  const scheme = (p: Vec3): string => {
    const i = cells.findIndex((c) => c.equals(p));
    return i >= 0 ? `(${plan.digs[i].join(",")})` : "";
  };
  const walkErrors: string[] = [];
  const lastDug: string[] = [];
  let recentred = 0;
  bot.setControlState("sneak", false);
  for (let guard = 0; guard < 4 * cells.length + 20; guard++) {
    throwIfAborted(ctx);
    if (Date.now() > deadline) throw new ActionError("timeout", `digging the site out took too long (${dug} of ${cells.length} dug)`);
    const left = cells.filter((c) => !isOpen(blockAt(c)));
    if (left.length === 0) {
      // Behind the shore for step 1: the cast's own rules keep the pathfinder off the frame's plane.
      for (const c of [W(-1, 2, 2), W(-1, 1, 2)]) {
        if (bot.entity.position.floored().equals(c)) break;
        const ok = await runGoal(ctx, new goals.GoalBlock(c.x, c.y, c.z), 20000, "behind the shore").then(
          () => true,
          (error: unknown) => {
            if (error instanceof ActionError && error.code === "aborted") throw error;
            return false;
          }
        );
        if (ok) break;
      }
      return dug;
    }
    const eye = eyesOf(bot);
    const now = left.filter((c) => "sight" in blockSight(bot.world, eye, c)).sort((a, b) => a.distanceTo(eye) - b.distanceTo(eye));
    if (now.length > 0) {
      const c = now[0];
      const b = blockAt(c);
      if (isLava(b) || isWater(b)) {
        // Where it came from: the liquid round it, and what was dug last.
        const round: string[] = [];
        for (let dx = -2; dx <= 2; dx++) for (let dy = -1; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) {
          const q = c.offset(dx, dy, dz);
          const n = blockAt(q);
          if (isLava(n) || isWater(n)) round.push(`${fmt(q)} ${n!.name}${Number((n as { getProperties?: () => Record<string, unknown> }).getProperties?.().level ?? 0) > 0 ? " flowing" : ""}`);
        }
        throw new ActionError("failed", `the site's cell ${fmt(c)} ${scheme(c)} is ${b!.name} now (round it: ${round.slice(0, 12).join("; ")}; dug last: ${lastDug.slice(-6).join(" ")})`);
      }
      await mine(ctx, c, { allowLava: true, pickUp: false });
      lastDug.push(`${fmt(c)}${scheme(c)}`);
      dug++;
      recentred = 0;
      continue;
    }
    const here = bot.entity.position.floored();
    // Seen from the middle of the cell it stands in, not from where it stands in it: to the middle.
    if (recentred < 2 && left.some((c) => "sight" in blockSight(bot.world, eyesAt(here), c))) {
      recentred++;
      intoTheMiddle(bot);
      await new Promise((r) => setTimeout(r, 150));
      continue;
    }
    // From another stand: the nearest from which one of them is in sight.
    const stands = standsNear()
      .filter((s) => !s.equals(here) && left.some((c) => "sight" in blockSight(bot.world, eyesAt(s), c)))
      .sort((a, b) => a.distanceTo(bot.entity.position) - b.distanceTo(bot.entity.position));
    let moved = false;
    for (const s of stands.slice(0, 4)) {
      moved = await runGoal(ctx, new goals.GoalBlock(s.x, s.y, s.z), 20000, `to ${fmt(s)} to dig the site out`).then(
        () => true,
        (error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          walkErrors.push(`${fmt(s)}: ${error instanceof Error ? error.message.slice(0, 80) : String(error)}`);
          return false;
        }
      );
      if (moved) break;
    }
    if (moved) continue;
    // Not at the site yet: to its main stand (the pathfinder digs its way there, not through the site's ground).
    const main = W(-1, 1, 2);
    if (bot.entity.position.distanceTo(main.offset(0.5, 0, 0.5)) > 2.5) {
      const near = await runGoal(ctx, new goals.GoalNear(main.x, main.y, main.z, 1), 30000, "to the site").then(
        () => true,
        (error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          walkErrors.push(`to the site: ${error instanceof Error ? error.message.slice(0, 80) : String(error)}`);
          return false;
        }
      );
      if (near) continue;
    }
    const p = bot.entity.position;
    throw new ActionError(
      "failed",
      `could not get at ${fmt(left[0])} ${scheme(left[0])} to dig the site out (${dug} of ${cells.length} dug; left ${left.map((c) => scheme(c)).join(" ")}; the bot at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}); ${stands.length} stands in sight of one${walkErrors.length ? `; ${walkErrors.slice(-3).join("; ")}` : ""})`
    );
  }
  throw new ActionError("failed", `digging the site out did not end (${dug} of ${cells.length} dug)`);
}

/**
 * The pathfinder's rule while the site is dug out (5m2): it digs nothing at the lake's level or under
 * it round the site (the shore, the ground behind it, the edge's end, the cells behind the edge). Its
 * own lava rules keep it off the edge. (A first version also kept its steps and digs off the lake's
 * side of the frame: at revcast's lake the bot's doorway stood there, beside the frame's near end, and
 * the pathfinder found no move at all.)
 */
export function carvePathRules(f: EdgeFrame): { dig: (b: { position?: Vec3 }) => number } {
  return {
    dig: (b) => {
      if (!b.position) return 0;
      const dx = Math.floor(b.position.x) - f.origin.x;
      const dz = Math.floor(b.position.z) - f.origin.z;
      const x = dx * f.lake.x + dz * f.lake.z;
      const z = dx * f.along.x + dz * f.along.z;
      const y = Math.floor(b.position.y) - f.origin.y;
      return x >= -3 && x <= 4 && z >= -3 && z <= 6 && y <= 1 ? 1000 : 0;
    }
  };
}
