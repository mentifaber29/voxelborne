// The blaze spawner brought into sight (6b, item 2). In the coordinator's r1 on the merged line
// (`runs/revline2/2026-11-19`, server 2) mc.findFortress found the fortress at 51.3 min; from
// 52.5 to 58.1 min and again at 84 min the model looked with mc.findBlocks("spawner") six times and
// more, empty every time (in the vanilla profile only blocks in sight), took its 6 rods from blazes
// about the fortress by bow and sword, and never called mc.blazeCage, which needs a spawner in sight.
// The pie chart had said all along where block entities were drawn within 64 ("east 1, south 1,
// south-west 2, west 1"), through walls, as a player turning round with it open learns it.
//
// The search, as a player does it: the pie chart read at every stop and on the way (in which compass
// sector something is drawn within 64, and in which nothing is), each reading narrowing the ground
// where a spawner can be (a sector with nothing drawn rules out all in it within 64; chests in sight
// are taken off their sector's count); blazes seen and heard are leads too (they spawn within a few
// blocks of their spawner); with no lead at all, the fortress's own floors not walked yet. From the
// floors in sight the one nearest the best ground (the fortress's own nether bricks first) is walked
// to by the body's usual way (its reflexes, the fights, the flight from a group on it), the eyes
// looking for the spawner every second on the way. It stops at the first spawner in sight.
//
// 9n (z9d-s5, docs/phases/9n.md: 46 calls in 3 hours, the throne's spawner never found, the rods from stray blazes):
// the spawner stood in the lava a basalt delta's pool let fall round it, out of the eyes' sight from every cell
// within 20; the search came to it, looked round it and gave it up, then followed the pie chart's other votes, the
// corridors' eight chests, until its memory started over 160 off its first reading. Now a spawner the lava hides is
// made out with the crosshair within 20 (F3's targeted block passes fluids); the blazes born near the bot are noted
// every second across the calls and the cuts, and the ground two were born by is the lead before the rest, looked at
// from where they were born and from floors facing those places; at any lead, before the floors round it, stands
// looking into its column (on the fortress's decks, not in its bricks); a lead given up after a look accounts for
// one of what the readings drew its way, and is looked at again once a blaze is born by it again; the memory holds
// while the bot is within 160 of any of its readings, which are kept in every place they were read; with nothing
// drawn and no fortress floor near, the fortress's bricks in sight up to 96 are walked toward; the result says where
// the search looked.
//
// 10b (z9x-s6, docs/phases/10b.md: 11 calls under the fortress's lanes, its spawners 15 to 22 over the bot, given up for
// the pearls): off the fortress with its bricks known near, the search first gets onto its walkways (fortressAccess.ts:
// up beside the brick column, through the netherrack beside it, or down onto it), at the lead when they stand over the
// feet, and with nothing drawn within 64 toward its parts not stood on at their walkways' height (a stop under a bridge
// searched nothing on it). A fortress known is never given up: no "no lead" while its bricks are known, and the result's
// next says to call again and where it goes on.
//
// 14f (z13q-s7, docs/phases/14f.md: on the fortress's walkways at 152.1 min, the first spawner in sight at 186.4, the
// readings' leads followed back and forth over the castle's roofs meanwhile): once the bot stands on the fortress (or by a
// floor of it it walked), the fortress's floor is walked from inside (fortressTour.ts): the nearest part not walked yet by
// the way along its floors, leg by leg, where it has been remembered and never a goal again, no roof and no wall top a
// goal; a part the floors do not lead to by the body's walk, which digs, builds and bridges where that is safe. The
// readings are not followed there. With every part seen walked the search goes on as before. tourKnobs.on false: the
// line's search.
//
// 14h (netherOut.ts, z13u-s3): the model's call stops for food under the mark of the way back, as mc.findFortress (the
// cage's own search keeps the cage's food rule).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { brickTops, ontoFortress, standsOnFortress, walkwayLevel, type OntoResult } from "./fortressAccess";
import { cellKey, extendLeg, failGoal, goalsLeft, legEnd, markVisited, newTour, noteFloor, noteSeen, planTour, setTouring, startCell, tourKnobs, tourSummary, type Tour } from "./fortressTour";
import { compassDirection, heardSounds } from "./hearing";
import { FORBIDDEN, goTo } from "./nav";
import { inSightOnly, perceivedFindBlocks, perceivedNearbyEntities, perceptionOf, pieChart, type PieChart } from "./perception";
import { blockInSight, cellInfo, eyePosition, lineOfSight, viewDistance, visibleSurface } from "./sight";
import { outNext, outReadingOf, outWhy } from "./netherOut";

export interface FindSpawnerOptions {
  /** The time bound, in seconds (default 120; at most 560, for a program of 600 s). */
  maxSeconds?: number;
  /** How far a spawner in sight counts (default 64, the pie chart's range). */
  maxDistance?: number;
  /** Forget what an earlier call learnt here (its readings, the ground walked). */
  fresh?: boolean;
}

export interface FindSpawnerResult {
  found: boolean;
  /** The spawner in sight, how far, from where it was seen. */
  spawner?: Vec3Like;
  distance?: number;
  seenFrom?: Vec3Like;
  /** 9n: the spawner stands in lava, made out with the crosshair through it (TARGET_RANGE), not seen by the eyes. */
  throughLava?: boolean;
  /** 9n: where the search has looked so far (all calls here): the ground walked, the leads given up, the blazes met. */
  searched?: string;
  /**
   * Why it stopped without one: "time", "no lead" (nothing drawn within 64, no fortress floor left to walk, and no fortress
   * brick known: 10b), "no way on", "explored" (10b: every part of the fortress seen stood on, nothing drawn within 64 the
   * readings leave; next names the blazes spawning in it or the next fortress), "not in the Nether".
   */
  stoppedBecause?: string;
  /** Where the readings put it when none is in sight yet: a compass direction and a distance from the bot. */
  lead?: string;
  /** Found: the call that gets the rods from it (the cage, the owner's way). 10b: not found, with a fortress known: how it goes on. */
  next?: string;
  seconds: number;
  /** Floors walked to in this call, pie chart readings in the search (all calls), blazes seen in it. */
  walks: number;
  readings: number;
  blazesSeen: number;
  position: Vec3Like;
  /** The search's trail, a line each (the last 12). */
  log: string[];
}

/** The pie chart's range (blocks): spawners and chests drawn within it. */
export const PIE_RANGE = 64;
/** The ground in bins this wide (x and z). */
export const BIN = 4;
/** A bin is judged by a reading only this far in, side to side (the chart counts within 64 in 3-D: a spawner 40 below at 50 is still drawn). */
const JUDGED_WITHIN = 50;
/** Readings are kept round the first one this far; a reading further off starts the search again. */
const SEARCH_AREA = 160;
/** A blaze is born within 4 of its spawner, side to side (spawnerFacts.itest); seen, the bins within this get its weight. */
const BLAZE_NEAR = 8;
/** A heard blaze's distance is rounded to 5: the bins within this of its point. */
const HEARD_NEAR = 10;
const WATCH_MS = 1000;
/** At the lead: this near it side to side, the spawner is above or below, or behind a wall here. */
export const AT_LEAD = 7;
/** The levels looked from at a lead, from the feet's (the walk digs its way there when it must, as a player digs to a spawner the chart puts right there). */
export const LEAD_LEVELS = [-6, -10, 6];
/** Never a level below this (the fortresses' floors stand at 48 and up; the lava sea at 31) nor above LEAD_TOP. */
export const LEAD_BOTTOM = 45;
const LEAD_TOP = 100;
/** Floors round a lead walked to before its levels are tried. */
const ROUND_LEAD = 2;
/** 9n: at the blazes' lead, walks to where they were born, then floors facing their births, before the floors round it. */
export const BIRTH_WALKS = 3;
export const FACING_BIRTHS = 4;
/** A lead given up rules out the ground this near it. */
const GIVEN_UP_NEAR = 8;
/** Rounds in a row with the bot not moving: the search has no way on. */
const STILL_ROUNDS = 4;
/** A hop toward the lead: at most this far (blocks), as the fortress search's. */
const HOP = 24;

/** A pie chart reading: where it was read, and what each sector holds once the chests in sight are taken off. */
export interface PieReading {
  at: Vec3Like;
  sectors: Record<string, number>;
}

/** The compass sectors a bin's square may lie in, seen from `at` (its middle's, and its corners' when they differ). */
function sectorsOf(at: Vec3Like, bx: number, bz: number): Set<string> {
  const out = new Set<string>();
  const x0 = bx * BIN;
  const z0 = bz * BIN;
  for (const [x, z] of [
    [x0 + BIN / 2, z0 + BIN / 2],
    [x0, z0],
    [x0 + BIN, z0],
    [x0, z0 + BIN],
    [x0 + BIN, z0 + BIN]
  ]) {
    const d = compassDirection(at, { x, y: at.y, z });
    if (d !== "here") out.add(d);
  }
  return out;
}

/**
 * 9n: a blaze first seen this near the bot was born about there: a spawner works only with a player within 16 of it
 * and puts its blazes within 4 of itself, so within 20 of the bot; the game's own spawning (blazes spawn all over a
 * fortress, in packs) puts none within 24 of a player. One first seen further off may have flown far.
 */
export const BIRTH_NEAR_BOT = 20;
/** 9n: blazes born within BLAZE_NEAR of a bin: this many make it the blazes' ground, looked at before any other the readings leave. */
export const BIRTHS_FOR_LEAD = 2;

/** A ground bin: its middle, its score, the blazes born by it (9n). */
export interface GroundBin {
  x: number;
  z: number;
  score: number;
  blazes?: number;
}

/**
 * The ground a spawner may stand on, by the readings (pure, for the unit test): every bin within
 * JUDGED_WITHIN of a reading whose sectors there all hold nothing is ruled out; the others get a vote
 * for each reading that has something drawn their way; blazes seen give the bins near them weight,
 * heard ones less. The best bins first. 9n: the blazes born by a bin (`births`, the first sightings of
 * distinct blazes near the bot) counted on it (`blazes`) and weighed as much as a sighting each.
 */
export function spawnerGround(
  readings: readonly PieReading[],
  leads: { seen: readonly Vec3Like[]; heard: readonly Vec3Like[]; walked: readonly Vec3Like[]; givenUp?: ReadonlyArray<Vec3Like & { looked?: boolean }>; births?: readonly Vec3Like[] }
): GroundBin[] {
  const births = leads.births ?? [];
  // 9n: a lead looked at round it and from other levels with none in sight accounts for one of what each reading drew
  // its way (most likely a chest the walls hide: z9d-s5 gave up 37 leads among its fortress's eight corridor chests,
  // the readings voting for the ground round each again and again).
  const looked = (leads.givenUp ?? []).filter((g) => g.looked);
  readings = looked.length === 0 ? readings : readings.map((r) => explained(r, looked));
  if (readings.length === 0 && leads.seen.length === 0 && births.length === 0) return [];
  const xs = [...readings.map((r) => r.at.x), ...leads.seen.map((s) => s.x), ...births.map((b) => b.x)];
  const zs = [...readings.map((r) => r.at.z), ...leads.seen.map((s) => s.z), ...births.map((b) => b.z)];
  const bx0 = Math.floor((Math.min(...xs) - PIE_RANGE) / BIN);
  const bx1 = Math.floor((Math.max(...xs) + PIE_RANGE) / BIN);
  const bz0 = Math.floor((Math.min(...zs) - PIE_RANGE) / BIN);
  const bz1 = Math.floor((Math.max(...zs) + PIE_RANGE) / BIN);
  const out: GroundBin[] = [];
  for (let bx = bx0; bx <= bx1; bx++) {
    for (let bz = bz0; bz <= bz1; bz++) {
      const cx = bx * BIN + BIN / 2;
      const cz = bz * BIN + BIN / 2;
      let score = 0;
      let judged = false;
      let out_ = false;
      for (const r of readings) {
        const d = Math.hypot(cx - r.at.x, cz - r.at.z);
        if (d > JUDGED_WITHIN || d < BIN) continue;
        judged = true;
        const ways = sectorsOf(r.at, bx, bz);
        if ([...ways].every((w) => (r.sectors[w] ?? 0) <= 0)) {
          out_ = true;
          break;
        }
        score += 1;
      }
      if (out_) continue;
      // A lead looked at from round it and from other levels with no spawner seen: given up (the next lead's turn;
      // 9n: until a blaze is born by it again, `reviveLeads`).
      if (leads.givenUp?.some((g) => Math.hypot(cx - g.x, cz - g.z) <= GIVEN_UP_NEAR)) continue;
      const born = births.filter((b) => Math.hypot(cx - b.x, cz - b.z) <= BLAZE_NEAR);
      for (const s of leads.seen) if (Math.hypot(cx - s.x, cz - s.z) <= BLAZE_NEAR) score += 2;
      for (const h of leads.heard) if (Math.hypot(cx - h.x, cz - h.z) <= HEARD_NEAR) score += 0.5;
      score += born.length * 2;
      // Ground walked over and looked at: a little less likely (the spawner may stand behind a wall there).
      for (const w of leads.walked) if (Math.hypot(cx - w.x, cz - w.z) <= 6) score -= 0.75;
      if (score <= 0 || (!judged && leads.seen.length === 0 && leads.heard.length === 0 && born.length === 0)) continue;
      out.push({ x: cx, z: cz, score, ...(born.length ? { blazes: born.length } : {}) });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/** 9n: a reading with the leads given up after a look taken off its sectors, one each, as the chests in sight are (readPie). */
export function explained(r: PieReading, looked: readonly Vec3Like[]): PieReading {
  const sectors = { ...r.sectors };
  for (const g of looked) {
    if (Math.hypot(g.x - r.at.x, g.z - r.at.z) > PIE_RANGE) continue;
    const d = compassDirection(r.at, { x: g.x, y: r.at.y, z: g.z });
    if (d !== "here" && (sectors[d] ?? 0) > 0) sectors[d] -= 1;
  }
  return { at: r.at, sectors };
}

/** 9n: the blazes' ground (bins with BIRTHS_FOR_LEAD born by them) when there is one, before all the rest; else all the ground. */
export function blazesFirst<T extends GroundBin>(ground: readonly T[]): readonly T[] {
  const tier = ground.filter((g) => (g.blazes ?? 0) >= BIRTHS_FOR_LEAD);
  return tier.length > 0 ? tier : ground;
}

/** The best ground's middle as one point (the bins within a vote of the best, nearest the bot weighed most), or null. */
export function bestGround(ground: ReadonlyArray<{ x: number; z: number; score: number }>, here: Vec3Like): { x: number; z: number; score: number; bins: number } | null {
  if (ground.length === 0) return null;
  const top = ground[0].score;
  const best = ground.filter((g) => g.score >= top - 0.5);
  // The cluster nearest the bot among the best: the nearest best bin and those within 12 of it.
  const nearest = best.reduce((a, b) => (Math.hypot(a.x - here.x, a.z - here.z) <= Math.hypot(b.x - here.x, b.z - here.z) ? a : b));
  const cluster = best.filter((g) => Math.hypot(g.x - nearest.x, g.z - nearest.z) <= 12);
  const x = cluster.reduce((n, g) => n + g.x, 0) / cluster.length;
  const z = cluster.reduce((n, g) => n + g.z, 0) / cluster.length;
  return { x, z, score: top, bins: best.length };
}

/**
 * The lead to follow (pure): the one followed so far while ground near it (within 8) is still among the
 * good (half the best's score or more); else the best ground nearest the bot.
 */
export function keepLead(all: readonly GroundBin[], here: Vec3Like, current: { x: number; z: number } | null): { x: number; z: number; score: number; bins: number; blazes: number } | null {
  const ground = blazesFirst(all);
  const blazes = ground === all ? 0 : Math.max(...ground.map((g) => g.blazes ?? 0));
  const lead = keepLeadOf(ground, here, current);
  return lead ? { ...lead, blazes } : null;
}

function keepLeadOf(ground: readonly GroundBin[], here: Vec3Like, current: { x: number; z: number } | null): { x: number; z: number; score: number; bins: number } | null {
  const best = bestGround(ground, here);
  if (!best || !current) return best;
  const near = ground.filter((g) => Math.hypot(g.x - current.x, g.z - current.z) <= 8 && g.score >= best.score * 0.5);
  if (near.length === 0) return best;
  const top = Math.max(...near.map((g) => g.score));
  const kept = near.filter((g) => g.score >= top - 0.5);
  return { x: kept.reduce((n, g) => n + g.x, 0) / kept.length, z: kept.reduce((n, g) => n + g.z, 0) / kept.length, score: top, bins: kept.length };
}

/** 9n: a blaze's first sighting near the bot (BIRTH_NEAR_BOT): about where it was born. */
export interface BlazeBirth extends Vec3Like {
  id: number;
  t: number;
}

interface SearchMemory {
  dimension: string;
  readings: PieReading[];
  seen: Vec3Like[];
  heard: Vec3Like[];
  walked: Vec3Like[];
  failed: Vec3Like[];
  /** 9n: with the time of the give-up (a lead's revival by the blazes born by it since) and whether it was looked at (it then accounts for one of what the readings drew its way). */
  givenUp: Array<Vec3Like & { t: number; looked?: boolean }>;
  /** Nether bricks seen (one a 2-block column), for the fortress's levels by a lead. */
  bricks: Map<string, Vec3Like>;
  /** The lead followed until it is given up (a nearer one of the same weight does not take its place: the search swung between two). */
  lead: { x: number; z: number } | null;
  /** At each lead (by its bin): the floors round it walked to, the levels tried, the floors facing the blazes' births (9n), the walks onto its walkways (10b). */
  atLead: Map<string, { around: number; levels: number[]; facing: number; births: number; stands: number; up?: number }>;
  /** 9n: the blazes born near the bot (their first sightings), noted every second while the bot is in the Nether, in the calls, between them and while a reflex has the body (blazeWatch). */
  births: BlazeBirth[];
  /** 9n: the leads looked at again since blazes were born by them after their give-up. */
  revived: number;
  /** 10b: the walks onto the fortress's walkways that got there (where, when). */
  onto: Array<Vec3Like & { t: number }>;
  /** 10b: walks onto the fortress that failed, by the anchor's square (accessKey). */
  ontoFailed: Map<string, number>;
  /** 10b: the stops on the fortress's floor (standsOnFortress): where the bot has been in it. */
  onFloor: Vec3Like[];
  /** 14f: the fortress's floor seen, walked and failed (fortressTour.ts). */
  tour: Tour;
}

const memories = new WeakMap<Bot, SearchMemory>();

/**
 * 9n: the memory is kept while the bot is within SEARCH_AREA of a reading of it (one round the first reading alone
 * started over in z9d-s5 at 120 min, 165 off the meeting point: the throne's give-up and readings went with it).
 */
function memoryOf(bot: Bot, fresh: boolean): SearchMemory {
  const here = bot.entity.position;
  const dimension = String(bot.game?.dimension ?? "");
  let m = memories.get(bot);
  const far = m && m.readings.length > 0 && m.readings.every((r) => Math.hypot(r.at.x - here.x, r.at.z - here.z) > SEARCH_AREA);
  if (!m || fresh || far || m.dimension !== dimension) {
    m = { dimension, readings: [], seen: [], heard: [], walked: [], failed: [], givenUp: [], bricks: new Map(), lead: null, atLead: new Map(), births: [], revived: 0, onto: [], ontoFailed: new Map(), onFloor: [], tour: newTour() };
    memories.set(bot, m);
  }
  return m;
}

/** Readings kept. */
const READINGS_KEPT = 80;

/**
 * A reading into the memory: one within 3 of the last with the same sectors adds nothing. 9n: past READINGS_KEPT the
 * older of the two kept nearest each other goes (the ground keeps a reading in every place it was read: the latest 80
 * alone had forgotten the throne's readings once z9d-s5's search was among the chests, 50 and more off).
 */
export function addReading(m: { readings: PieReading[] }, r: PieReading): void {
  const last = m.readings[m.readings.length - 1];
  if (last && Math.hypot(last.at.x - r.at.x, last.at.z - r.at.z) < 3 && Object.keys(r.sectors).every((k) => r.sectors[k] === last.sectors[k])) return;
  m.readings.push(r);
  if (m.readings.length <= READINGS_KEPT) return;
  let drop = 0;
  let nearest = Infinity;
  for (let i = 0; i < m.readings.length - 1; i++) {
    const a = m.readings[i].at;
    for (let j = i + 1; j < m.readings.length; j++) {
      const d = Math.hypot(a.x - m.readings[j].at.x, a.z - m.readings[j].at.z);
      if (d < nearest) {
        nearest = d;
        drop = i;
      }
    }
  }
  m.readings.splice(drop, 1);
}

/** 9n: births kept (the latest). */
const BIRTHS_KEPT = 60;
const BLAZE_WATCH_MS = 1000;
const blazeWatches = new WeakMap<Bot, ReturnType<typeof setInterval>>();

/** 9n: the blazes in sight now not seen before: their births (first seen within BIRTH_NEAR_BOT of the bot), into the memory. */
export function noteBirths(m: { births: BlazeBirth[] }, here: Vec3Like, blazes: ReadonlyArray<{ id: number; position: Vec3Like }>, now = Date.now(), known: Set<number> = new Set()): void {
  for (const b of blazes) {
    if (known.has(b.id) || m.births.some((x) => x.id === b.id)) continue;
    known.add(b.id);
    if (Math.hypot(b.position.x - here.x, b.position.y - here.y, b.position.z - here.z) > BIRTH_NEAR_BOT) continue;
    m.births.push({ id: b.id, x: b.position.x, y: b.position.y, z: b.position.z, t: now });
    if (m.births.length > BIRTHS_KEPT) m.births.shift();
  }
}

/**
 * 9n: the blazes watched across the calls and the cuts: every second while the bot is in the Nether (started by the
 * first call there, for the bot's life), the blazes in sight noted into the search's memory, a reflex fighting them or
 * not (z9d-s5's throne: the blazes born there were met by defend and guard, which cut the search, and never counted).
 */
function blazeWatch(bot: Bot): void {
  if (blazeWatches.has(bot)) return;
  const known = new Set<number>();
  const timer = setInterval(() => {
    try {
      if (!bot.entity || !String(bot.game?.dimension ?? "").includes("nether")) return;
      const m = memories.get(bot);
      if (!m) return;
      noteBirths(m, bot.entity.position, perceivedNearbyEntities(bot, { name: "blaze", maxDistance: PIE_RANGE }), Date.now(), known);
      if (known.size > 2000) known.clear();
    } catch {
      // a look that fails (the bot gone) stops nothing
    }
  }, BLAZE_WATCH_MS);
  (timer as { unref?: () => void }).unref?.();
  blazeWatches.set(bot, timer);
  if (typeof bot.once === "function") {
    bot.once("end", () => {
      clearInterval(timer);
      blazeWatches.delete(bot);
    });
  }
}

/**
 * 9n: leads given up that BIRTHS_FOR_LEAD blazes were born by since (within GIVEN_UP_NEAR + BLAZE_NEAR of it; one alone
 * may be the fortress's own, as in the chests reps, where one revived a chest's lead): looked at again, their
 * floors round them and levels anew (the floors walked to stay walked: other ones round it then). Returns them (pure).
 */
export function reviveLeads(m: { givenUp: Array<Vec3Like & { t: number }>; births: readonly BlazeBirth[]; atLead: Map<string, unknown> }): Array<Vec3Like & { t: number }> {
  const out: Array<Vec3Like & { t: number }> = [];
  for (let i = m.givenUp.length - 1; i >= 0; i--) {
    const g = m.givenUp[i];
    if (m.births.filter((b) => b.t > g.t && Math.hypot(b.x - g.x, b.z - g.z) <= GIVEN_UP_NEAR + BLAZE_NEAR).length < BIRTHS_FOR_LEAD) continue;
    m.givenUp.splice(i, 1);
    for (const key of [...m.atLead.keys()]) {
      const [bx, bz] = key.split(",").map(Number);
      if (Math.hypot(bx * BIN + BIN / 2 - g.x, bz * BIN + BIN / 2 - g.z) <= GIVEN_UP_NEAR) m.atLead.delete(key);
    }
    out.push(g);
  }
  return out;
}

/** 9n: where the search has looked (all calls here), in a line for the model: the ground walked, the leads given up, the blazes born. */
export function searchedSummary(m: Pick<SearchMemory, "walked" | "givenUp" | "births" | "readings" | "revived"> & { onto?: readonly Vec3Like[]; tour?: Tour }): string {
  const parts: string[] = [];
  // 14f: the fortress's floor walked from inside.
  if (m.tour && m.tour.cells.size > 0) {
    const t = tourSummary(m.tour);
    parts.push(`the fortress's floor walked from inside: ${t.walked} of ${t.cells} cells seen, ${t.left} left${t.roofs ? ` (${t.roofs} roof cells not walked)` : ""}`);
  }
  // 10b: the walks onto the fortress's walkways.
  if (m.onto?.length) parts.push(`onto the fortress's walkways ${m.onto.length} times (the last at ${m.onto.slice(-1).map((o) => `${Math.round(o.x)},${Math.round(o.y)},${Math.round(o.z)}`)[0]})`);
  if (m.walked.length) {
    const xs = m.walked.map((w) => w.x);
    const zs = m.walked.map((w) => w.z);
    parts.push(`${m.walked.length} stops over x ${Math.round(Math.min(...xs))}..${Math.round(Math.max(...xs))}, z ${Math.round(Math.min(...zs))}..${Math.round(Math.max(...zs))} (${m.readings.length} pie readings kept)`);
  }
  if (m.givenUp.length) parts.push(`leads given up (none in sight there): ${m.givenUp.slice(-6).map((g) => `${Math.round(g.x)},${Math.round(g.z)}`).join("; ")}`);
  if (m.births.length) {
    const groups: Array<{ x: number; z: number; n: number }> = [];
    for (const b of m.births) {
      const g = groups.find((c) => Math.hypot(c.x - b.x, c.z - b.z) <= BLAZE_NEAR);
      if (g) g.n++;
      else groups.push({ x: b.x, z: b.z, n: 1 });
    }
    parts.push(`blazes met near the bot: ${groups.sort((a, b) => b.n - a.n).slice(0, 4).map((g) => `${g.n} by ${Math.round(g.x)},${Math.round(g.z)}`).join("; ")}${m.revived ? ` (${m.revived} leads looked at again for them)` : ""}`);
  }
  return parts.join(". ") || "nothing yet";
}

/** For tests: forget the search's memory. */
export function forgetSpawnerSearch(bot: Bot): void {
  memories.delete(bot);
}

/**
 * The blocks of these kinds in sight within `maxDistance`, nearest first (the profile's rule: through
 * walls in the open one). Few of a kind stand round a fortress (spawners, chests): each candidate the
 * world has is looked at by the real sight rule, no look round the whole view (findBlocks' far look).
 */
export function kindInSight(bot: Bot, names: readonly string[], maxDistance: number, count: number): Array<{ position: Vec3Like; distance: number }> {
  const origin = bot.entity.position;
  const ids = names.map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined);
  if (ids.length === 0) return [];
  const sighted = inSightOnly(perceptionOf(bot));
  const eye = eyePosition(bot);
  const reach = sighted ? Math.min(maxDistance, viewDistance(bot)) : maxDistance;
  const cells = bot.findBlocks({ matching: ids, maxDistance: reach, count: 32 }).sort((a, b) => a.distanceSquared(origin) - b.distanceSquared(origin));
  const out: Array<{ position: Vec3Like; distance: number }> = [];
  for (const cell of cells) {
    if (out.length >= count) break;
    if (sighted && !blockInSight(bot, cell, eye, reach)) continue;
    out.push({ position: { x: cell.x, y: cell.y, z: cell.z }, distance: Math.round(origin.distanceTo(cell.offset(0.5, 0.5, 0.5)) * 10) / 10 });
  }
  return out;
}

/**
 * 9n: how far the crosshair's pick reaches (F3's "Targeted Block": 20 blocks). It passes through fluids, the eyes do
 * not: a spawner the lava hides from the eyes is still made out within it by its outline and the F3 line.
 */
export const TARGET_RANGE = 20;

/**
 * The nearest spawner in sight within `maxDistance` (through walls in the open profile), or null. 9n: in the in-sight
 * profile also one the lava hides, made out with the crosshair within TARGET_RANGE (`throughLava`): z9d-s5's throne
 * spawner stood in the lava a basalt delta's pool let fall round it, out of the eyes' sight from every cell round it.
 */
export function spawnerInSight(bot: Bot, maxDistance = PIE_RANGE): { position: Vec3Like; distance: number; throughLava?: boolean } | null {
  return kindInSight(bot, ["spawner"], maxDistance, 1)[0] ?? spawnerTargeted(bot, Math.min(maxDistance, TARGET_RANGE));
}

/** A spawner the crosshair can be put on through lava within `reach` (the in-sight profile only; the open one sees it already), the nearest, or null. */
export function spawnerTargeted(bot: Bot, reach = TARGET_RANGE): { position: Vec3Like; distance: number; throughLava: true } | null {
  if (!inSightOnly(perceptionOf(bot))) return null;
  const id = bot.registry.blocksByName.spawner?.id;
  if (id === undefined) return null;
  const origin = bot.entity.position;
  const eye = eyePosition(bot);
  const cells = bot.findBlocks({ matching: id, maxDistance: reach, count: 8 }).sort((a, b) => a.distanceSquared(origin) - b.distanceSquared(origin));
  for (const cell of cells) {
    if (!blockInSight(bot, cell, eye, reach, true)) continue;
    return { position: { x: cell.x, y: cell.y, z: cell.z }, distance: Math.round(origin.distanceTo(cell.offset(0.5, 0.5, 0.5)) * 10) / 10, throughLava: true };
  }
  return null;
}

/** A pie chart reading here, the chests in sight taken off their sectors (a chest is no spawner). */
export function readPie(bot: Bot, pie: PieChart = pieChart(bot)): PieReading {
  const here = bot.entity.position;
  const sectors = { ...pie.sectors };
  const chests = inSightOnly(perceptionOf(bot)) ? kindInSight(bot, ["chest", "trapped_chest"], PIE_RANGE, 16) : [];
  for (const c of chests) {
    const d = compassDirection(here, { x: c.position.x + 0.5, y: c.position.y + 0.5, z: c.position.z + 0.5 });
    if (d !== "here" && (sectors[d] ?? 0) > 0) sectors[d] -= 1;
  }
  return { at: { x: here.x, y: here.y, z: here.z }, sectors };
}

/** Blazes in sight now (their places), and blazes heard (the point each sound's direction and distance give). */
function blazeLeads(bot: Bot): { seen: Vec3Like[]; heard: Vec3Like[] } {
  const here = bot.entity.position;
  const seen = perceivedNearbyEntities(bot, { name: "blaze", maxDistance: PIE_RANGE }).map((b) => b.position);
  const heard: Vec3Like[] = [];
  for (const h of heardSounds(bot)) {
    if (h.what !== "blaze" || h.direction === "here") continue;
    const index = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"].indexOf(h.direction);
    if (index < 0) continue;
    const angle = (index * Math.PI) / 4;
    heard.push({ x: here.x + Math.sin(angle) * h.distance, y: here.y, z: here.z - Math.cos(angle) * h.distance });
  }
  return { seen, heard };
}

const FLOOR_NAMES = /^(nether_bricks|cracked_nether_bricks|chiseled_nether_bricks|red_nether_bricks|netherrack|basalt|polished_basalt|smooth_basalt|blackstone|soul_soil|soul_sand|crimson_nylium|warped_nylium|gravel|nether_quartz_ore|nether_gold_ore)$/;
const FORTRESS_FLOOR = /nether_bricks$/;
const FORTRESS_BLOCK = /^nether_brick(s|_fence|_stairs|_slab|_wall)$/;

/**
 * The fortress's level by a lead (pure): the feet's height on the nether bricks seen within 16 of it
 * (their middle height, the top of the bricks + 1), or null when none was seen there. A spawner stands
 * on its room's or platform's bricks, at the fortress's own levels: no reading says how high it stands.
 */
export function fortressLevelNear(bricks: Iterable<Vec3Like>, lead: { x: number; z: number }): number | null {
  const ys: number[] = [];
  for (const b of bricks) if (Math.hypot(b.x + 0.5 - lead.x, b.z + 0.5 - lead.z) <= 16) ys.push(b.y);
  if (ys.length < 3) return null;
  ys.sort((a, b) => a - b);
  return ys[Math.floor(ys.length / 2)] + 1;
}

function emptyCell(bot: Bot, x: number, y: number, z: number): boolean {
  const b = bot.blockAt(new Vec3(x, y, z));
  return !!b && b.boundingBox === "empty" && !/lava|water|fire|portal/.test(b.name);
}

/** Floors in sight to stand on: a full block seen from above, room for the body over it, no lava or fire beside. */
export function floorsInSight(bot: Bot, reach = 48, rays = 6000, lowest = -Infinity, bricks?: Map<string, Vec3Like>): Array<Vec3Like & { fortress: boolean }> {
  const eye = eyePosition(bot);
  const out: Array<Vec3Like & { fortress: boolean }> = [];
  for (const cell of visibleSurface(bot, reach, rays).values()) {
    const name = bot.registry.blocksByStateId[cell.stateId]?.name;
    if (bricks && name && FORTRESS_BLOCK.test(name) && bricks.size < 2000) bricks.set(`${cell.x >> 1},${cell.z >> 1},${cell.y >> 2}`, { x: cell.x, y: cell.y, z: cell.z });
    if (eye.y <= cell.y + 1 || cell.y + 1 < lowest) continue;
    if (!name || !FLOOR_NAMES.test(name)) continue;
    if (!emptyCell(bot, cell.x, cell.y + 1, cell.z) || !emptyCell(bot, cell.x, cell.y + 2, cell.z)) continue;
    let burning = false;
    for (let dx = -1; dx <= 1 && !burning; dx++) {
      for (let dz = -1; dz <= 1 && !burning; dz++) {
        for (const dy of [0, 1]) {
          const b = bot.blockAt(new Vec3(cell.x + dx, cell.y + dy, cell.z + dz))?.name;
          if (b === "lava" || b === "fire" || b === "soul_fire" || b === "magma_block") burning = true;
        }
      }
    }
    if (burning) continue;
    out.push({ x: cell.x, y: cell.y + 1, z: cell.z, fortress: FORTRESS_FLOOR.test(name) });
  }
  return out;
}

/**
 * The floor to walk to next (pure): toward the target, a hop of at most HOP, the fortress's own floors
 * first, not one walked to or failed before, at about the bot's height (the fortress's levels); one that
 * gets the bot nearer the target by 3 or more (or onto it).
 */
export function nextFloor(floors: ReadonlyArray<Vec3Like & { fortress: boolean }>, here: Vec3Like, target: { x: number; z: number }, been: { walked: readonly Vec3Like[]; failed: readonly Vec3Like[] }, level: number | null = null): (Vec3Like & { fortress: boolean }) | null {
  const toTarget = Math.hypot(target.x - here.x, target.z - here.z);
  const aim = level ?? here.y;
  let best: { f: Vec3Like & { fortress: boolean }; cost: number } | null = null;
  for (const f of floors) {
    const hop = Math.hypot(f.x + 0.5 - here.x, f.z + 0.5 - here.z);
    if (hop < 3 || hop > HOP) continue;
    if (Math.abs(f.y - here.y) > 12 && Math.abs(f.y - aim) > 4) continue;
    if (been.walked.some((w) => Math.hypot(w.x - f.x, w.z - f.z) < 4 && Math.abs(w.y - f.y) < 4)) continue;
    if (been.failed.some((w) => Math.hypot(w.x - f.x, w.z - f.z) < 3 && Math.abs(w.y - f.y) < 4)) continue;
    const left = Math.hypot(target.x - (f.x + 0.5), target.z - (f.z + 0.5));
    // Nearer the lead side to side, or as near and nearer the fortress's level there.
    if (left > toTarget - 3 && left > 6 && !(left <= toTarget + 2 && Math.abs(f.y - aim) + 3 <= Math.abs(here.y - aim))) continue;
    const cost = left + (f.fortress ? 0 : 6) + Math.abs(f.y - aim) * 0.5;
    if (!best || cost < best.cost) best = { f, cost };
  }
  return best?.f ?? null;
}

/**
 * With no lead: the fortress floor in sight furthest from the ground walked, within a hop. 10b: walked at its height (a
 * stop within 4 up or down of it): one under a bridge walked nothing on it.
 */
export function unwalkedFortressFloor(floors: ReadonlyArray<Vec3Like & { fortress: boolean }>, here: Vec3Like, been: { walked: readonly Vec3Like[]; failed: readonly Vec3Like[] }): (Vec3Like & { fortress: boolean }) | null {
  let best: { f: Vec3Like & { fortress: boolean }; away: number } | null = null;
  for (const f of floors) {
    if (!f.fortress) continue;
    const hop = Math.hypot(f.x + 0.5 - here.x, f.z + 0.5 - here.z);
    if (hop < 6 || hop > HOP || Math.abs(f.y - here.y) > 12) continue;
    if (been.failed.some((w) => Math.hypot(w.x - f.x, w.z - f.z) < 3 && Math.abs(w.y - f.y) < 4)) continue;
    const away = Math.min(hop, ...been.walked.filter((w) => Math.abs(w.y - f.y) <= 4).map((w) => Math.hypot(w.x - f.x, w.z - f.z)));
    if (away < 8) continue;
    if (!best || away > best.away) best = { f, away };
  }
  return best?.f ?? null;
}

/**
 * At a lead with no spawner in sight: a floor in sight round it (4 to 14 from its middle), at another
 * height or on another side than the stops so far, the lower first (a spawner stands on its room's
 * floor), never one walked to or failed (pure).
 */
export function floorRoundLead(floors: ReadonlyArray<Vec3Like & { fortress: boolean }>, here: Vec3Like, lead: { x: number; z: number }, been: { walked: readonly Vec3Like[]; failed: readonly Vec3Like[] }): (Vec3Like & { fortress: boolean }) | null {
  let best: { f: Vec3Like & { fortress: boolean }; cost: number } | null = null;
  for (const f of floors) {
    const off = Math.hypot(f.x + 0.5 - lead.x, f.z + 0.5 - lead.z);
    if (off < 4 || off > 14) continue;
    if (Math.hypot(f.x + 0.5 - here.x, f.z + 0.5 - here.z) > HOP || Math.abs(f.y - here.y) > 14) continue;
    if (been.walked.some((w) => Math.hypot(w.x - f.x, w.z - f.z) < 4 && Math.abs(w.y - f.y) < 3)) continue;
    if (been.failed.some((w) => Math.hypot(w.x - f.x, w.z - f.z) < 3 && Math.abs(w.y - f.y) < 4)) continue;
    // Another side: the angle round the lead away from the nearest stop round it so far.
    const angle = Math.atan2(f.z + 0.5 - lead.z, f.x + 0.5 - lead.x);
    const sides = been.walked.filter((w) => Math.hypot(w.x - lead.x, w.z - lead.z) <= 16).map((w) => Math.atan2(w.z - lead.z, w.x - lead.x));
    const apart = sides.length ? Math.min(...sides.map((a) => Math.abs(Math.atan2(Math.sin(angle - a), Math.cos(angle - a))))) : Math.PI;
    const cost = off * 0.3 + (f.y - here.y) * 0.4 - apart * 3 + (f.fortress ? 0 : 2);
    if (!best || cost < best.cost) best = { f, cost };
  }
  return best?.f ?? null;
}

/** 9n: the tries at a lead are kept for the ground this near its middle (a bin's neighbours). */
export const LEAD_AREA = 6;

/** 9n: the key of the tries at this lead: the one of a lead tried within LEAD_AREA of it, else its own bin's (pure). */
export function leadKey(atLead: ReadonlyMap<string, unknown>, lead: { x: number; z: number }): string {
  for (const key of atLead.keys()) {
    const [bx, bz] = key.split(",").map(Number);
    if (Math.hypot(bx * BIN + BIN / 2 - lead.x, bz * BIN + BIN / 2 - lead.z) <= LEAD_AREA) return key;
  }
  return `${Math.floor(lead.x / BIN)},${Math.floor(lead.z / BIN)}`;
}

/** 9n: stands looked from at a lead, before the floors round it: this near its middle side to side. */
export const STAND_NEAR = 12;
/** 9n: at a lead, stands looking into its column walked to before the floors round it and its levels. */
export const STANDS_AT_LEAD = 4;
/** 9n: the lead's column looked into: its middle cell and this many round it each way. */
const COLUMN = 2;
/** 9n: a stand must let the crosshair onto at least this many of the column's open cells. */
const STAND_MIN_VIEW = 4;

/** 9n: a cell the body can stand in: a full floor under it (no lava, magma or fire), the cell and the one over it open, no lava or fire beside them or the floor. */
function standable(bot: Bot, x: number, y: number, z: number): boolean {
  const floor = bot.blockAt(new Vec3(x, y - 1, z));
  if (!floor || floor.boundingBox !== "block" || /lava|magma|fire|water/.test(floor.name)) return false;
  if (!emptyCell(bot, x, y, z) || !emptyCell(bot, x, y + 1, z)) return false;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (const dy of [-1, 0, 1]) {
        const n = bot.blockAt(new Vec3(x + dx, y + dy, z + dz))?.name;
        if (n === "lava" || n === "fire" || n === "soul_fire") return false;
      }
    }
  }
  return true;
}

/**
 * 9n: at a lead with nothing in sight, a stand round it (within STAND_NEAR of its middle, a hop of the bot, from 4 under
 * to 8 over the fortress's level there) from whose eyes the crosshair reaches the most open cells of the lead's column
 * (5 by 5 round its middle, from 2 under to 6 over that level; the cells a spawner may stand in, not the full blocks,
 * nor those the eyes reach from where the bot stands; blocks stop the line, lava does not): where a player
 * stands to look into the place the pie chart points at, on the fortress's own floors and decks rather than in its
 * bricks. Not one walked to or failed, nor under `lowest` (the search's floor); at least STAND_MIN_VIEW cells. Null
 * when none.
 * (The line looked from floors in sight, which below a fortress are all lower, seen from above, and from the lead's
 * column at other levels, dug into: in z9d-s5's fortress from under the throne, in its platform.)
 */
export function standLookingIn(bot: Bot, lead: { x: number; z: number }, level: number, here: Vec3Like, been: { walked: readonly Vec3Like[]; failed: readonly Vec3Like[] }, lowest = -Infinity): { stand: Vec3Like & { fortress: boolean }; view: number } | null {
  const cx = Math.floor(lead.x);
  const cz = Math.floor(lead.z);
  // The column's open cells (air, lava, fences, a spawner's cage: where something can stand), not its full blocks,
  // and not those the eyes reach from here already (a spawner there would be in sight now).
  const eyeHere = { x: here.x, y: here.y + 1.62, z: here.z };
  const targets: Vec3Like[] = [];
  for (let dx = -COLUMN; dx <= COLUMN; dx++) {
    for (let dz = -COLUMN; dz <= COLUMN; dz++) {
      for (let y = level - 2; y <= level + 6; y++) {
        const info = cellInfo(bot, cx + dx, y, cz + dz);
        if (!info || (info.full && info.name !== "lava")) continue;
        const t = { x: cx + dx, y, z: cz + dz };
        if (lineOfSight(bot, eyeHere, { x: t.x + 0.5, y: t.y + 0.5, z: t.z + 0.5 }, t)) continue;
        targets.push(t);
      }
    }
  }
  let best: { stand: Vec3Like & { fortress: boolean }; view: number; cost: number } | null = null;
  for (let x = cx - STAND_NEAR; x <= cx + STAND_NEAR; x++) {
    for (let z = cz - STAND_NEAR; z <= cz + STAND_NEAR; z++) {
      if (Math.hypot(x + 0.5 - lead.x, z + 0.5 - lead.z) > STAND_NEAR) continue;
      const hop = Math.hypot(x + 0.5 - here.x, z + 0.5 - here.z);
      if (hop > HOP) continue;
      for (let y = Math.max(level - 4, lowest); y <= level + 8; y++) {
        if (been.walked.some((w) => Math.hypot(w.x - (x + 0.5), w.z - (z + 0.5)) < 2 && Math.abs(w.y - y) < 2)) continue;
        if (been.failed.some((w) => Math.hypot(w.x - x, w.z - z) < 2 && Math.abs(w.y - y) < 3)) continue;
        if (!standable(bot, x, y, z)) continue;
        const eye = { x: x + 0.5, y: y + 1.62, z: z + 0.5 };
        let view = 0;
        for (const t of targets) {
          if (t.x === x && t.z === z && (t.y === y || t.y === y + 1)) continue;
          const c = { x: t.x + 0.5, y: t.y + 0.5, z: t.z + 0.5 };
          if (Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z) > TARGET_RANGE) continue;
          if (lineOfSight(bot, eye, c, t, true)) view++;
        }
        if (view < STAND_MIN_VIEW) continue;
        const floorName = bot.blockAt(new Vec3(x, y - 1, z))?.name ?? "";
        const cost = -view + hop * 0.15;
        if (!best || cost < best.cost) best = { stand: { x, y, z, fortress: FORTRESS_FLOOR.test(floorName) }, view, cost };
      }
    }
  }
  return best ? { stand: best.stand, view: best.view } : null;
}

/**
 * 9n: at the blazes' lead, where a blaze was born to walk to (within 2 of it): the latest birth not within 3 of a stop
 * walked or of a walk that failed (pure). The cell a blaze was born in was open air.
 */
export function birthToWalk(births: readonly Vec3Like[], here: Vec3Like, been: { walked: readonly Vec3Like[]; failed: readonly Vec3Like[] }): (Vec3Like & { fortress: boolean }) | null {
  for (let i = births.length - 1; i >= 0; i--) {
    const b = births[i];
    if (Math.hypot(b.x - here.x, b.y - here.y, b.z - here.z) < 3) continue;
    if (been.walked.some((w) => Math.hypot(w.x - b.x, w.y - b.y, w.z - b.z) < 3)) continue;
    if (been.failed.some((w) => Math.hypot(w.x + 0.5 - b.x, w.y - b.y, w.z + 0.5 - b.z) < 3)) continue;
    return { x: Math.floor(b.x), y: Math.floor(b.y), z: Math.floor(b.z), fortress: false };
  }
  return null;
}

/**
 * 9n: at the blazes' lead, a floor in sight from whose eyes the crosshair's line (blocks hide, lava does not) runs to
 * where blazes were born there (the middle of a blaze where it was first seen; their spawner stands within 4 of each),
 * within TARGET_RANGE: the one facing the most births, then the nearest the bot; within a hop and 14 up or down, not
 * one walked to (within 2) or failed. Null when none faces one. A player watches where the blazes come from.
 */
export function floorFacingBirths(bot: Bot, floors: ReadonlyArray<Vec3Like & { fortress: boolean }>, here: Vec3Like, births: readonly Vec3Like[], been: { walked: readonly Vec3Like[]; failed: readonly Vec3Like[] }): { floor: Vec3Like & { fortress: boolean }; facing: number } | null {
  let best: { floor: Vec3Like & { fortress: boolean }; facing: number; cost: number } | null = null;
  for (const f of floors) {
    const hop = Math.hypot(f.x + 0.5 - here.x, f.z + 0.5 - here.z);
    if (hop > HOP || Math.abs(f.y - here.y) > 14) continue;
    if (been.walked.some((w) => Math.hypot(w.x - (f.x + 0.5), w.z - (f.z + 0.5)) < 2 && Math.abs(w.y - f.y) < 2)) continue;
    if (been.failed.some((w) => Math.hypot(w.x - f.x, w.z - f.z) < 3 && Math.abs(w.y - f.y) < 4)) continue;
    const eye = { x: f.x + 0.5, y: f.y + 1.62, z: f.z + 0.5 };
    let facing = 0;
    for (const b of births) {
      const middle = { x: b.x, y: b.y + 0.9, z: b.z };
      if (Math.hypot(middle.x - eye.x, middle.y - eye.y, middle.z - eye.z) > TARGET_RANGE) continue;
      if (lineOfSight(bot, eye, middle, undefined, true)) facing++;
    }
    if (facing === 0) continue;
    const cost = -facing * 10 + hop * 0.3;
    if (!best || cost < best.cost) best = { floor: f, facing, cost };
  }
  return best ? { floor: best.floor, facing: best.facing } : null;
}

/**
 * The fortress's bricks seen furthest from the ground walked (8 or more from it, within `within` of the bot: 64), not by
 * a hop that failed (pure). 10b: with `tops` (brickTops of the bricks known), the ground walked by a brick only by stops
 * at its walkways' height or higher, less 3 (walkwayLevel): z9x-s6's stops under its bridge crossing had the crossing
 * walked, and the hops went to the columns' feet far off.
 */
export function bricksAway(bricks: Iterable<Vec3Like>, here: Vec3Like, been: { walked: readonly Vec3Like[]; failed: readonly Vec3Like[] }, within = PIE_RANGE, tops?: ReadonlyMap<string, number>): Vec3Like | null {
  let best: { b: Vec3Like; away: number } | null = null;
  for (const b of bricks) {
    if (Math.hypot(b.x + 0.5 - here.x, b.z + 0.5 - here.z) > within) continue;
    if (been.failed.some((f) => Math.hypot(f.x - b.x, f.z - b.z) < 6)) continue;
    const level = tops ? walkwayLevel(tops, b) : null;
    const walked = level === null ? been.walked : been.walked.filter((w) => w.y >= level - 3);
    const away = Math.min(...walked.map((w) => Math.hypot(w.x - b.x, w.z - b.z)), Infinity);
    if (away < 8) continue;
    if (!best || away > best.away) best = { b, away };
  }
  return best?.b ?? null;
}

/** 10b: stops on the fortress's floor this near (side to side and up or down) put the bot in the fortress here. */
export const IN_FORTRESS = 16;
/** 10b: the bricks a walk onto the fortress is for: this near the bot (side to side). */
export const ONTO_REACH = 32;
/** 10b: walks onto the fortress by one square of ONTO_SQUARE that fail before its bricks are left for others. */
export const ONTO_TRIES = 2;
const ONTO_SQUARE = 8;
/** 10b: at a lead, its walkways this far or more over the feet: onto them first (at most ONTO_AT_LEAD walks a lead). */
export const UNDER_WALKWAYS = 6;
export const ONTO_AT_LEAD = 2;

/** 10b: a point at most `hop` from `here` toward `to`, side to side (pure). */
export function hopToward(here: { x: number; z: number }, to: { x: number; z: number }, hop: number): { x: number; z: number } {
  const d = Math.hypot(to.x - here.x, to.z - here.z);
  const k = Math.min(1, hop / Math.max(1e-6, d));
  return { x: here.x + (to.x - here.x) * k, z: here.z + (to.z - here.z) * k };
}

/** 10b: the square of a walk onto the fortress by `p`, for its failures. */
export function ontoKey(p: { x: number; z: number }): string {
  return `${Math.floor(p.x / ONTO_SQUARE)},${Math.floor(p.z / ONTO_SQUARE)}`;
}

/**
 * 10b: the bricks to get onto the fortress by (pure): of the bricks known within `within` of the bot (side to side), the
 * one nearest `toward` (the lead's way, or the bot), the bot's own distance weighed half, with its walkways' level
 * (walkwayLevel); not one whose square failed ONTO_TRIES times; with `walked`, not one whose walkways a stop stood on (within
 * 8, at their level less 3 or higher: the parts of the fortress not searched yet).
 */
export function ontoAnchor(
  bricks: Iterable<Vec3Like>,
  tops: ReadonlyMap<string, number>,
  here: Vec3Like,
  toward: { x: number; z: number },
  been: { failed: ReadonlyMap<string, number>; walked?: readonly Vec3Like[] },
  within = ONTO_REACH
): { anchor: Vec3Like; level: number } | null {
  let best: { anchor: Vec3Like; level: number; cost: number } | null = null;
  for (const b of bricks) {
    const fromBot = Math.hypot(b.x + 0.5 - here.x, b.z + 0.5 - here.z);
    if (fromBot > within) continue;
    if ((been.failed.get(ontoKey(b)) ?? 0) >= ONTO_TRIES) continue;
    const level = walkwayLevel(tops, b);
    if (level === null) continue;
    if (been.walked?.some((w) => Math.hypot(w.x - b.x, w.z - b.z) < 8 && w.y >= level - 3)) continue;
    const cost = Math.hypot(b.x + 0.5 - toward.x, b.z + 0.5 - toward.z) + fromBot * 0.5;
    if (!best || cost < best.cost) best = { anchor: b, level, cost };
  }
  return best ? { anchor: best.anchor, level: best.level } : null;
}

/** 10b: a brick known is searched when a stop stood this near it (side to side) at its walkways' level less 3 or higher. */
export const PART_SEARCHED = 8;

/**
 * 10b: the bricks known not searched yet (pure): no stop within PART_SEARCHED of them (side to side) at their walkways'
 * level less 3 or higher (walkwayLevel by `tops`; a stop under a bridge searched nothing on it), and not in a square where
 * the walk onto the fortress failed ONTO_TRIES times (out of reach). None, with bricks known: the fortress is explored
 * through as far as it was seen (the owner, 2026-11-25: only then may the search say so and name a new fortress).
 */
export function unsearchedBricks(bricks: Iterable<Vec3Like>, tops: ReadonlyMap<string, number>, been: { walked: readonly Vec3Like[]; failed: ReadonlyMap<string, number> }): Vec3Like[] {
  const out: Vec3Like[] = [];
  for (const b of bricks) {
    if ((been.failed.get(ontoKey(b)) ?? 0) >= ONTO_TRIES) continue;
    const level = walkwayLevel(tops, b) ?? b.y + 1;
    if (been.walked.some((w) => Math.hypot(w.x - b.x, w.z - b.z) < PART_SEARCHED && w.y >= level - 3)) continue;
    out.push(b);
  }
  return out;
}

/** 10b: the next step for a fortress explored through with no spawner in sight anywhere in it (pure): the blazes spawning in it, else the next fortress. */
export function exploredNext(parts: number, blazes: number): string {
  const done = `this fortress is explored through (its walkways, corridors and bridges stood on, ${parts} parts of it seen), no spawner in sight anywhere in it`;
  if (blazes > 0) return `${done}; blazes spawn in it (${blazes} met): get the rods from them here (mc.attack on a blaze in reach, the shield to its fireballs; from a corner, one at a time), then go on`;
  return `${done}, nor a blaze: search the next fortress, mc.findFortress({ fresh: true }) once this one is out of sight (its search stops at the first nether bricks it sees)`;
}

/** 9n: how far the fortress's bricks are looked for when none is noted within 64 (the view distance caps it). */
export const FAR_BRICKS = 96;

/** 9n: the fortress's bricks in sight up to FAR_BRICKS (the look findFortress has), the nearest first. */
function farBricks(bot: Bot): Vec3Like[] {
  try {
    return perceivedFindBlocks(bot, "nether_bricks", { maxDistance: FAR_BRICKS, count: 40 }).map((b) => b.position);
  } catch {
    return [];
  }
}

/** The cage's call for a spawner found (6b: in the pinned G run the model went to helpers.blazeStand with the spawner found, and never called the cage). */
function cageCall(p: Vec3Like, inLava = false): string {
  const call = `mc.blazeCage({ spawner: { x: ${p.x}, y: ${p.y}, z: ${p.z} } }) in run_program with timeout_seconds 600: the cage is the way to the rods`;
  // 9n: the spawner stands in lava; 9x: the cage stops the lava's sources first where it can (blazeCage.ts makeRoomSafe), else says why.
  return inLava ? `${call}. It stands in lava (made out through it with the crosshair, not seen): the cage first stops the lava's sources that feed its room from stands not beside lava, and refuses with the reason where it cannot (then search on for another spawner)` : call;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;
const posOf = (bot: Bot): Vec3Like => ({ x: round1(bot.entity.position.x), y: round1(bot.entity.position.y), z: round1(bot.entity.position.z) });
const at = (p: Vec3Like): string => `${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.z)}`;

/**
 * mc.findSpawner: brings a spawner into sight, by the pie chart, the blazes seen and heard, and the
 * fortress's own ways (the file's head says how). Interrupted (a reflex), call it again: it goes on from
 * what it learnt.
 */
/**
 * 14h: `own.foodStop` false for the blaze cage's own search (its food rule is its own: CAGE_MEALS_RESERVE); the model's call
 * stops for food under the mark of the way back (netherOut.ts; z13u-s3 searched on among blazes from 7 meals to 0, 439 blocks
 * from its portal).
 */
export async function findSpawner(ctx: ActionContext, options: FindSpawnerOptions = {}, own: { foodStop?: boolean } = {}): Promise<FindSpawnerResult> {
  const { bot } = ctx;
  const t0 = Date.now();
  const maxSeconds = Math.max(5, Math.min(560, options.maxSeconds ?? 120));
  const deadline = t0 + maxSeconds * 1000;
  const reach = Math.max(8, Math.min(PIE_RANGE, options.maxDistance ?? PIE_RANGE));
  const m = memoryOf(bot, options.fresh === true);
  blazeWatch(bot);
  const log: string[] = [];
  let walks = 0;
  const blazes = new Set<number>();
  const note = (line: string): void => {
    log.push(`${Math.round((Date.now() - t0) / 1000)} s: ${line}`);
    if (log.length > 12) log.shift();
    bot.emit("spawner_search" as never, line as never);
  };
  // 10b: what says how it goes on first (found, why it stopped, the lead, next), the trail last: a program that logs the
  // result sees a line of 300 characters (render.ts), and z9x-s6's model saw found, the seconds, the counts and the first
  // line of the trail, never its lead or where it had searched.
  const result = (fields: Partial<FindSpawnerResult>): FindSpawnerResult => ({
    found: fields.found ?? false,
    ...(fields.spawner ? { spawner: fields.spawner } : {}),
    ...(fields.stoppedBecause ? { stoppedBecause: fields.stoppedBecause } : {}),
    ...(fields.next ? { next: fields.next } : {}),
    ...(fields.lead ? { lead: fields.lead } : {}),
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    walks,
    readings: m.readings.length,
    blazesSeen: blazes.size,
    position: posOf(bot),
    searched: searchedSummary(m),
    log,
    ...fields
  });
  /**
   * 10b: with a fortress known (its bricks seen), the call that goes on: every fortress has a spawner or two, and blazes
   * spawn in it (z9x-s6's model left its fortress for the pearls after 8 calls whose results named no next step).
   */
  const goOn = (): string | undefined => {
    if (m.bricks.size === 0) return undefined;
    const tops = brickTops(m.bricks.values());
    const here = bot.entity.position;
    const level = walkwayLevel(tops, here);
    // 14f: its floor not walked yet from inside first.
    const left = tourKnobs.on && m.tour.cells.size > 0 ? goalsLeft(m.tour) : 0;
    const where = left > 0 ? `its floor from inside, ${left} cells seen not walked yet` : m.lead ? `the lead ${compassDirection(here, { x: m.lead.x, y: here.y, z: m.lead.z })}, about ${Math.round(Math.hypot(m.lead.x - here.x, m.lead.z - here.z))} off` : "the fortress's parts not stood on yet";
    return `a fortress seen always has a spawner: call mc.findSpawner({ maxSeconds: 300 }) again, it goes on (${where}${level !== null ? `; its walkways by you at y ${level} or higher` : ""})`;
  };
  const foundNow = (): FindSpawnerResult | null => {
    const s = spawnerInSight(bot, reach);
    if (!s) return null;
    note(`spawner ${s.throughLava ? "made out through the lava (the crosshair's F3 targeted block)" : "in sight"} at ${at(s.position)}, ${s.distance} off`);
    return result({ found: true, spawner: s.position, distance: s.distance, seenFrom: posOf(bot), next: cageCall(s.position, s.throughLava), ...(s.throughLava ? { throughLava: true } : {}) });
  };
  if (!String(bot.game?.dimension ?? "").includes("nether")) {
    const here = foundNow();
    return here ?? result({ stoppedBecause: "not in the Nether" });
  }
  /** One look here: the spawner, the pie chart, the blazes. */
  const look = (): FindSpawnerResult | null => {
    const here = foundNow();
    if (here) return here;
    addReading(m, readPie(bot));
    const leads = blazeLeads(bot);
    for (const b of perceivedNearbyEntities(bot, { name: "blaze", maxDistance: PIE_RANGE })) blazes.add(b.id);
    m.seen.push(...leads.seen);
    m.heard.push(...leads.heard);
    if (m.seen.length > 60) m.seen.splice(0, m.seen.length - 60);
    if (m.heard.length > 30) m.heard.splice(0, m.heard.length - 30);
    return null;
  };
  let lead: string | undefined;
  let still = 0;
  // 10b: after a walk onto the fortress that failed, one round of the search's own walks before the next (fix2's bisect rep on
  // a column in the lava sea: eight walks onto it refused at once, one after the other, then "no way on" in 6 s).
  let ontoPaused = false;
  // 10b: a walk to a floor of the fortress that found no way, the bot off it: the walk onto it next (z10a-s5 from 88.7 min:
  // at the end of its own bridge 3 to 5 from the fortress, its floors in sight walked to again and again, "no path").
  let ontoNext = false;
  /**
   * A round that did not move the bot: after STILL_ROUNDS in a row the search has no way on. 10b: with a fortress known,
   * the walks onto it that failed are forgotten then and it goes on, twice as long, before it says so (with its next).
   */
  const stillRound = (): FindSpawnerResult | null => {
    still += 1;
    const known = m.bricks.size > 0;
    if (known && still === STILL_ROUNDS) m.ontoFailed.clear();
    if (still < (known ? STILL_ROUNDS * 2 : STILL_ROUNDS)) return null;
    const next = goOn();
    return result({ stoppedBecause: "no way on", ...(lead ? { lead } : {}), ...(next ? { next } : {}) });
  };
  const lowest = Math.min(LEAD_BOTTOM, Math.floor(bot.entity.position.y) - 2);
  /**
   * 14f: one round of the fortress walked from inside (fortressTour.ts): its floor seen noted, then a leg along its floors
   * toward the nearest part not walked yet, or the way to one they do not lead to. "walked" when it walked (or tried), a
   * result when the spawner came into sight or the search has no way on, null when the bot is not in the fortress or
   * nothing seen of its floor is left to walk.
   */
  const tourRound = async (): Promise<FindSpawnerResult | "walked" | null> => {
    const tour = m.tour;
    const here = bot.entity.position.clone();
    tourLook(bot, tour, 48, 6000);
    // The fortress's bricks for the next of a result (goOn) and the search after the tour (the look is the one just made).
    floorsInSight(bot, 48, 6000, lowest, m.bricks);
    if (!standsOnFortress(bot) && !startCell(tour, here)) return null;
    // The pie chart's ground (and the blazes born near the bot) as the order's pull: the goals there first (tourKnobs.toward).
    const ground = tourKnobs.toward > 0 ? bestGround(blazesFirst(spawnerGround(m.readings, m)), here) : null;
    const plan = planTour(tour, here, Date.now(), tourKnobs.order, ground);
    const s = tourSummary(tour);
    if (!plan) {
      if (!tour.doneAt) note(`in the fortress at ${at(here)}: every part of its floor seen is walked (${s.walked} of ${s.cells} cells${s.roofs ? `; ${s.roofs} roof cells not walked` : ""}), none left: on as before`);
      tour.doneAt ||= Date.now();
      return null;
    }
    tour.doneAt = 0;
    // In a pocket of the fortress under its walkways (a few cells of its floor known, the walkways by the bricks' tops POCKET_UNDER
    // or more over the feet): onto them first, as the line gets onto them (fortressAccess.ts), then the tour from there; once a
    // POCKET_RETRY_MS. fortressAccess10b's z9x foot start on the tour: 240 s of ways across from 10 cells in the castle's base at
    // 61, each failing (stuck, 60 s), the lanes at 67 by the bricks' tops.
    const walkway = walkwayLevel(brickTops(m.bricks.values()), here);
    if (s.cells < POCKET_CELLS && walkway !== null && walkway >= Math.floor(here.y) + POCKET_UNDER && Date.now() - tour.pocketAt >= POCKET_RETRY_MS) {
      tour.pocketAt = Date.now();
      note(`in the fortress at ${at(here)}: in a pocket of its floor (${s.cells} cells known), its walkways at y ${walkway} over the feet: onto them first`);
      const outcome = await ontoLooking(ctx, { anchor: { x: here.x, y: walkway, z: here.z }, level: walkway }, Math.min(deadline - Date.now(), ONTO_MS), reach, lowest, () => {
        addReading(m, readPie(bot));
        tourLook(bot, tour, 32, 3000);
      });
      walks++;
      if (outcome.seen) {
        note(`spawner ${outcome.seen.throughLava ? "made out through the lava (the crosshair's F3 targeted block)" : "in sight"} at ${at(outcome.seen.position)} on the way onto the fortress, ${outcome.seen.distance} off`);
        return result({ found: true, spawner: outcome.seen.position, distance: outcome.seen.distance, seenFrom: posOf(bot), next: cageCall(outcome.seen.position, outcome.seen.throughLava), ...(outcome.seen.throughLava ? { throughLava: true } : {}) });
      }
      if (outcome.done) m.onto.push({ ...outcome.done.at, t: Date.now() });
      note(outcome.error ? `onto the fortress's walkways from the pocket: ${outcome.error.slice(0, 160)}` : `on the fortress's walkways at ${at(bot.entity.position)}`);
      return "walked";
    }
    tour.target = cellKey(plan.target.x, plan.target.y, plan.target.z);
    // A leg along the floors (on along the goals beyond its goal when the way runs straight there), or the way across.
    const leg = plan.path && plan.path.length > 1 ? extendLeg(tour, plan.path, legEnd(plan.path)) : null;
    const to = leg ? leg.cell : plan.target;
    const toCentre = new Vec3(to.x + 0.5, to.y, to.z + 0.5);
    const off = bot.entity.position.distanceTo(toCentre);
    const counts = `${s.walked} of ${s.cells} cells walked, ${plan.left} left`;
    if (leg && plan.across) note(`in the fortress at ${at(here)}: its floor at ${at(plan.target)} not joined to here by its floors (${counts}): along them to the nearest of them, a leg of ${leg.steps} to ${at(to)}`);
    else if (leg) note(`in the fortress at ${at(here)}: to its floor not walked yet at ${at(plan.target)} (${plan.steps} steps along its floors; ${counts}): a leg of ${leg.steps} to ${at(to)}`);
    else note(`in the fortress at ${at(here)}: its floor at ${at(plan.target)} not joined to here by its floors (${plan.steps} off; ${counts}): the way there, dug, built or bridged where that is safe`);
    const from = bot.entity.position.clone();
    const ms = leg ? Math.max(8000, leg.steps * 1500 + 4000) : TOUR_REACH_MS;
    // A leg of one cell to the cell itself (range 0): goTo's range of 1 is reached by it before a step.
    const outcome = await tourWalk(ctx, tour, to, Math.min(deadline - Date.now(), ms), reach, lowest, off <= 1.6 ? 0 : 1, () => {
      addReading(m, readPie(bot));
      m.seen.push(...blazeLeads(bot).seen);
      for (const b of perceivedNearbyEntities(bot, { name: "blaze", maxDistance: PIE_RANGE })) blazes.add(b.id);
      tourLook(bot, tour, 32, 3000);
    });
    walks++;
    if (leg) tour.legs++;
    else tour.reaches++;
    if (outcome.seen) {
      note(`spawner ${outcome.seen.throughLava ? "made out through the lava (the crosshair's F3 targeted block)" : "in sight"} at ${at(outcome.seen.position)} on the way through the fortress, ${outcome.seen.distance} off`);
      return result({ found: true, spawner: outcome.seen.position, distance: outcome.seen.distance, seenFrom: posOf(bot), next: cageCall(outcome.seen.position, outcome.seen.throughLava), ...(outcome.seen.throughLava ? { throughLava: true } : {}) });
    }
    // There: within 1.8 of the leg's end, having moved half a block or more (a walk that ends where it began did not get there:
    // f2400's castle in the first A/B, a leg of 1 whose end goTo's range of 1 had reached already, 40 rounds in a row).
    const there = bot.entity.position.distanceTo(toCentre) <= 1.8 && bot.entity.position.distanceTo(from) >= 0.5;
    if (outcome.error || !there) {
      // Not there: the leg's end failed (and its goal), left for the other parts and tried again later; the floors' way
      // not through the leg's end meanwhile.
      failGoal(tour, to, Date.now(), leg !== null);
      if (leg && !plan.across) failGoal(tour, plan.target);
      note(`in the fortress: the way to ${at(to)}: ${(outcome.error ?? `ended at ${at(bot.entity.position)}`).slice(0, 140)}`);
    }
    // No "no way on" while the tour has parts left (a fortress is never given up): a round that did not get there failed its
    // goal, and the next one goes elsewhere; the call's time bounds it.
    if (bot.entity.position.distanceTo(from) >= 1.5) still = 0;
    return "walked";
  };
  for (;;) {
    throwIfAborted(ctx);
    const seen = look();
    if (seen) return seen;
    if (Date.now() >= deadline) {
      const next = goOn();
      return result({ stoppedBecause: "time", ...(lead ? { lead } : {}), ...(next ? { next } : {}) });
    }
    // 14h: under the mark of the way back, out for food (a spawner in sight is still said first: the look above).
    const reading = own.foodStop === false ? null : outReadingOf(bot);
    const hungry = reading ? outWhy(reading) : null;
    if (reading && hungry) {
      note(`${hungry}: the search stops, out for food`);
      return result({ stoppedBecause: hungry, next: outNext(reading), ...(lead ? { lead } : {}) });
    }
    const here = bot.entity.position;
    if (!m.walked.some((w) => Math.hypot(w.x - here.x, w.z - here.z) < 2 && Math.abs(w.y - here.y) < 3)) m.walked.push({ x: here.x, y: here.y, z: here.z });
    // 14f: in the fortress, its floor walked from inside (fortressTour.ts); nothing left there, on as before.
    if (tourKnobs.on) {
      const toured = await tourRound();
      if (toured === "walked") continue;
      if (toured) return toured;
    }
    // 9n: a lead given up that blazes were born by since: looked at again.
    for (const g of reviveLeads(m)) {
      m.revived += 1;
      note(`at ${at(here)}: blazes born again by the lead given up at ${Math.round(g.x)},${Math.round(g.z)}: looked at again`);
    }
    const ground = spawnerGround(m.readings, m);

    const best = keepLead(ground, here, m.lead);
    m.lead = best ? { x: best.x, z: best.z } : null;
    // Never deeper than the fortresses' floors (or than 2 below where the search began, when it began below them).
    const floors = floorsInSight(bot, 48, 6000, lowest, m.bricks);
    // 10b: the walkways' level by the lead (the top of the bricks known by it, less a room's walls), before the bricks'
    // middle height (fortressLevelNear: in z9x-s6 the columns' and the foundation's bricks put it at 48, 19 under the
    // lanes, and the lead's levels and stands were tried under the fortress).
    const tops = brickTops(m.bricks.values());
    const onIt = standsOnFortress(bot);
    const paused = ontoPaused;
    ontoPaused = false;
    if (onIt && !m.onFloor.some((f) => Math.hypot(f.x - here.x, f.z - here.z) < 3 && Math.abs(f.y - here.y) < 3)) {
      m.onFloor.push({ x: here.x, y: here.y, z: here.z });
      if (m.onFloor.length > 200) m.onFloor.shift();
    }
    // 10b: in the fortress here: on its floor within IN_FORTRESS of here before, at about this height (its rooms and the
    // lead's levels under its lanes are the search's own; only a fall far under them takes it out again).
    const inIt = m.onFloor.some((f) => Math.hypot(f.x - here.x, f.z - here.z) <= IN_FORTRESS && Math.abs(f.y - here.y) <= IN_FORTRESS);
    const walkway = best ? walkwayLevel(tops, best) : null;
    const middle = best ? fortressLevelNear(m.bricks.values(), best) : null;
    const level = walkway ?? middle;
    // The line's level (the bricks' middle height) when it is lower: a fortress of several levels has floors under its top
    // ones (f2400's castle: 53, 58, 63 and 65 under walls to 70). The lead's stands and levels look from both.
    const lowLevel = walkway !== null && middle !== null ? Math.min(walkway, middle) : level;
    let to: (Vec3Like & { fortress: boolean }) | null = null;
    let onto: { anchor: Vec3Like; level: number } | null = null;
    let range = 1;
    let why: string;
    if (best) {
      const d = Math.hypot(best.x - here.x, best.z - here.z);
      lead = `${compassDirection(here, { x: best.x, y: here.y, z: best.z })}, about ${Math.round(d)} off (${best.bins} bins of ${BIN} the readings leave, score ${best.score}${best.blazes ? `, ${best.blazes} blazes born there` : ""})`;
      if (d <= AT_LEAD) {
        // At the lead and none in sight: it stands above or below, or behind a wall. A floor round it
        // first, then its column a level lower or higher (the walk digs there where it must), then the
        // lead given up for the next.
        // 9n: the tries count for the lead's ground, not its one bin (its middle moves a bin or two as readings come:
        // in a chests rep of the fix 20 stands were looked from in 3 minutes at one chest's ground, its key new each time).
        const key = leadKey(m.atLead, best);
        const tries = m.atLead.get(key) ?? { around: 0, levels: [], facing: 0, births: 0, stands: 0 };
        m.atLead.set(key, tries);
        // 10b: its walkways over the feet (z9x-s6 stood 22 under the west throne's spawner, at the lead): onto them first.
        // In the fortress here, only from well under them (f2400's first rep: the lead's levels under its upper lanes, the walk
        // back onto them, again and again).
        if (level !== null && level >= Math.floor(here.y) + UNDER_WALKWAYS + (inIt ? 4 : 0) && (tries.up ?? 0) < ONTO_AT_LEAD && (m.ontoFailed.get(ontoKey(best)) ?? 0) < ONTO_TRIES) {
          tries.up = (tries.up ?? 0) + 1;
          onto = { anchor: { x: best.x, y: level, z: best.z }, level };
        }
        // 9n: at the blazes' lead, first where they were born (their spawner within 4 of each: a player goes where the
        // blazes come from and looks), then the floors in sight facing those places, then as at any lead.
        const born = best.blazes >= BIRTHS_FOR_LEAD ? m.births.filter((b) => Math.hypot(b.x - best.x, b.z - best.z) <= BLAZE_NEAR + BIN).slice(-12) : [];
        const birthPlace = !onto && born.length && tries.births < BIRTH_WALKS ? birthToWalk(born, here, m) : null;
        const facing = !onto && !birthPlace && born.length && tries.facing < FACING_BIRTHS ? floorFacingBirths(bot, floors, here, born, m) : null;
        // 9n: then a stand looking into the lead's column (the fortress's level there, else the feet's), as a player
        // stands on the fortress's deck by the place and looks.
        // 10b: the walkways' level and the lower one in turn.
        const standLevel = (tries.stands % 2 === 1 ? lowLevel : level) ?? Math.floor(here.y);
        const looking = !onto && !birthPlace && !facing && tries.stands < STANDS_AT_LEAD ? standLookingIn(bot, best, standLevel, here, m, lowest) : null;
        to = onto ? null : (birthPlace ?? (facing ? facing.floor : looking ? looking.stand : tries.around < ROUND_LEAD ? floorRoundLead(floors, here, best, m) : null));
        if (onto) {
          why = `at the lead (${lead}), none in sight, the fortress's walkways at y ${level} over the feet: up onto them`;
        } else if (looking) {
          tries.stands++;
          why = `at the lead (${lead}), none in sight: a stand looking into its column (${looking.view} of its cells in the crosshair's reach)`;
        } else if (birthPlace) {
          tries.births++;
          range = 2;
          why = `at the blazes' lead (${lead}), none in sight: to where a blaze was born`;
        } else if (facing) {
          tries.facing++;
          why = `at the blazes' lead (${lead}), none in sight: a floor facing where ${facing.facing} of the ${born.length} were born`;
        } else if (to) {
          tries.around++;
          why = `at the lead (${lead}), none in sight: a floor round it`;
        } else {
          // The fortress's own level there first (the bricks seen by it), then a level up and down from the feet.
          const ys = [...new Set([level, lowLevel].filter((l): l is number => l !== null && Math.abs(l - here.y) >= 3).map((l) => Math.round(l - Math.floor(here.y))))].concat(LEAD_LEVELS);
          const dy = ys.find((d) => !tries.levels.includes(d) && here.y + d >= lowest && here.y + d <= LEAD_TOP);
          if (dy !== undefined) {
            tries.levels.push(dy);
            to = { x: Math.floor(best.x), y: Math.floor(here.y) + dy, z: Math.floor(best.z), fortress: false };
            range = 3;
            why = `at the lead (${lead}), none in sight: its column ${dy > 0 ? `${dy} up` : `${-dy} down`}${(level !== null && Math.floor(here.y) + dy === level) || (lowLevel !== null && Math.floor(here.y) + dy === lowLevel) ? " (the fortress's level there)" : ""}`;
          } else {
            m.givenUp.push({ x: best.x, y: here.y, z: best.z, t: Date.now(), looked: true });
            m.lead = null;
            note(`at ${at(here)}: the lead ${lead} looked at round it and from ${tries.levels.length} levels, no spawner: given up (one of what the readings drew its way taken as found)`);
            continue;
          }
        }
      } else {
        to = nextFloor(floors, here, best, m, level);
        why = `toward the ground the readings leave: ${lead}`;
      }
    } else {
      lead = undefined;
      to = unwalkedFortressFloor(floors, here, m);
      why = "nothing drawn within 64 the readings leave: the fortress's floors not walked yet";
    }
    // 10b: off the fortress with its bricks known near and no floor of its own to walk to: onto its walkways first, by the
    // bricks the lead's way (with a lead), or by those whose walkways no stop has stood on (without one). Taken when they
    // stand over the feet or under them (the bot above the bricks' top), or when nothing else is in sight to walk to.
    const forced = ontoNext;
    ontoNext = false;
    if (!onto && !onIt && !paused && (!to || !to.fortress || forced)) {
      const toward = best ? hopToward(here, best, HOP / 2) : { x: here.x, z: here.z };
      const by = ontoAnchor(m.bricks.values(), tops, here, toward, { failed: m.ontoFailed, ...(best ? {} : { walked: m.walked }) });
      const feet = Math.floor(here.y);
      // In the fortress here (f2400's first server rep: a lead's levels under its upper lanes, the walk back onto them, again
      // and again for 7 minutes), only from well under its walkways.
      const take = by && (forced || (inIt ? by.level >= feet + UNDER_WALKWAYS + 4 : !to || by.level >= feet + 3 || feet >= by.level + UNDER_WALKWAYS + 3));
      if (by && take) {
        onto = by;
        to = null;
        why = `${why}; off the fortress, its bricks at ${at(by.anchor)} (walkways at y ${by.level}${by.level > here.y ? " over the feet" : ""})`;
      }
    }
    if (!onto && !to && !best) {
      // Nothing drawn within 64 (a fortress's spawner further off) and no fortress floor in sight to walk
      // to: toward the fortress's bricks seen furthest from the ground walked, at their height, a hop.
      // 9n: none within 64 (bricks are noted from the floors' look within 48): the fortress's bricks in
      // sight up to the view distance (z9d-s5 met its fortress 70 off, from the lava sea's shore: "no lead").
      // 10b: the ground walked by the bricks counted at their walkways' height only (bricksAway's tops), and the hop at
      // that height, not the brick's own (z9x-s6's went to the columns' feet at y 42 to 56, off the fortress); within
      // ONTO_REACH onto the walkways there.
      if (!bricksAway(m.bricks.values(), here, m, PIE_RANGE, tops)) for (const b of farBricks(bot)) m.bricks.set(`${b.x >> 1},${b.z >> 1},${b.y >> 2}`, b);
      const allTops = brickTops(m.bricks.values());
      const brick = bricksAway(m.bricks.values(), here, m, FAR_BRICKS, allTops);
      if (brick) {
        const d = Math.hypot(brick.x + 0.5 - here.x, brick.z + 0.5 - here.z);
        const k = Math.min(1, HOP / Math.max(1, d));
        const walkway = walkwayLevel(allTops, brick) ?? brick.y + 1;
        if (d <= ONTO_REACH && !paused && (m.ontoFailed.get(ontoKey(brick)) ?? 0) < ONTO_TRIES) {
          onto = { anchor: brick, level: walkway };
          why = `${why}; none in sight: the fortress's bricks seen at ${at(brick)}, their walkways not stood on`;
        } else {
          to = { x: Math.floor(here.x + (brick.x + 0.5 - here.x) * k), y: Math.max(lowest, walkway), z: Math.floor(here.z + (brick.z + 0.5 - here.z) * k), fortress: true };
          range = 3;
          why = `${why}; none in sight: toward the fortress's bricks seen at ${at(brick)} (their walkways at y ${walkway})`;
        }
      } else if (m.bricks.size > 0) {
        // 10b: no brick known left to walk toward (bricksAway): the parts not searched yet (unsearchedBricks), the nearest,
        // onto its walkways; none left, the fortress is explored through as far as it was seen: only now the search says so
        // (the owner, 2026-11-25), with the blazes spawning in it or the next fortress in its next.
        const open = unsearchedBricks(m.bricks.values(), allTops, { walked: m.walked, failed: m.ontoFailed });
        if (open.length === 0) {
          note(`at ${at(here)}: nothing drawn within 64 the readings leave, and every part of the fortress seen stood on: explored through`);
          return result({ stoppedBecause: "explored", next: exploredNext(brickTops(m.bricks.values()).size, m.births.length || (m.seen.length > 0 ? 1 : 0)) });
        }
        const any = !paused ? ontoAnchor(open, allTops, here, { x: here.x, z: here.z }, { failed: m.ontoFailed }, FAR_BRICKS) : null;
        if (any) {
          onto = any;
          why = `${why}; ${open.length} of the fortress's bricks seen not stood by yet: onto the walkways by ${at(any.anchor)}`;
        }
      }
    }
    if (onto) {
      // 10b: the walk onto the fortress's walkways (fortressAccess.ts), the eyes looking for the spawner on the way.
      note(`at ${at(here)}: ${why}; onto the fortress's walkways by ${Math.round(onto.anchor.x)},${Math.round(onto.anchor.z)} at y ${onto.level} or higher`);
      const from = bot.entity.position.clone();
      const outcome = await ontoLooking(ctx, onto, Math.min(deadline - Date.now(), ONTO_MS), reach, lowest, () => {
        addReading(m, readPie(bot));
        m.seen.push(...blazeLeads(bot).seen);
        for (const b of perceivedNearbyEntities(bot, { name: "blaze", maxDistance: PIE_RANGE })) blazes.add(b.id);
        // 14f: the fortress's floor seen on the way into the tour (its next round walks it).
        if (tourKnobs.on) tourLook(bot, m.tour, 32, 3000);
      });
      walks++;
      if (outcome.seen) {
        note(`spawner ${outcome.seen.throughLava ? "made out through the lava (the crosshair's F3 targeted block)" : "in sight"} at ${at(outcome.seen.position)} on the way onto the fortress, ${outcome.seen.distance} off`);
        return result({ found: true, spawner: outcome.seen.position, distance: outcome.seen.distance, seenFrom: posOf(bot), next: cageCall(outcome.seen.position, outcome.seen.throughLava), ...(outcome.seen.throughLava ? { throughLava: true } : {}) });
      }
      if (outcome.error) {
        m.ontoFailed.set(ontoKey(onto.anchor), (m.ontoFailed.get(ontoKey(onto.anchor)) ?? 0) + 1);
        ontoPaused = true;
        note(`onto the fortress by ${Math.round(onto.anchor.x)},${Math.round(onto.anchor.z)}: ${outcome.error.slice(0, 160)}`);
      } else if (outcome.done) {
        m.onto.push({ ...outcome.done.at, t: Date.now() });
        note(`on the fortress's walkways at ${at(outcome.done.at)} (${outcome.done.rose >= 0 ? `${outcome.done.rose} up` : `${-outcome.done.rose} down`}, ${outcome.done.seconds} s)`);
      }
      if (bot.entity.position.distanceTo(from) < 1.5) {
        const stuck = stillRound();
        if (stuck) return stuck;
      } else still = 0;
      continue;
    }
    if (!to) {
      note(`at ${at(here)}: ${why}; no floor in sight to walk to (${floors.length} floors seen)`);
      // 10b: "no lead" only with no fortress known: its bricks known, the search goes on (time, or the walks above).
      if (!best && m.bricks.size === 0) return result({ stoppedBecause: "no lead" });
      if (!best) {
        const stuck = stillRound();
        if (stuck) return stuck;
        continue;
      }
      // Straight toward the lead at the feet's height (the fortress's own level), a hop at most.
      const d = Math.hypot(best.x - here.x, best.z - here.z);
      const k = Math.min(1, HOP / Math.max(1, d));
      // At the fortress's level there when known (bricks seen by the lead), within 12 of the feet a hop.
      const y = level !== null ? Math.max(Math.floor(here.y) - 12, Math.min(Math.floor(here.y) + 12, level)) : Math.floor(here.y);
      to = { x: Math.floor(here.x + (best.x - here.x) * k), y: Math.max(lowest, y), z: Math.floor(here.z + (best.z - here.z) * k), fortress: false };
      range = 2;
      // That hop failed before (this call or an earlier one): the lead given up, the next one's turn.
      if (m.failed.some((f) => Math.hypot(f.x - to!.x, f.z - to!.z) < 3 && Math.abs(f.y - to!.y) < 3)) {
        m.givenUp.push({ x: best.x, y: here.y, z: best.z, t: Date.now() });
        m.lead = null;
        note(`at ${at(here)}: the way toward the lead ${lead} failed before: given up`);
        const stuck = stillRound();
        if (stuck) return stuck;
        continue;
      }
    } else note(`at ${at(here)}: ${why}; walk to ${at(to)}${to.fortress ? " (the fortress's floor)" : ""}`);
    const from = bot.entity.position.clone();
    const outcome = await walkLooking(ctx, to, Math.min(deadline - Date.now(), 35000), reach, range, lowest, () => {
      addReading(m, readPie(bot));
      const leads = blazeLeads(bot);
      m.seen.push(...leads.seen);
      for (const b of perceivedNearbyEntities(bot, { name: "blaze", maxDistance: PIE_RANGE })) blazes.add(b.id);
      // 14f: the fortress's floor seen on the way into the tour (its next round walks it).
      if (tourKnobs.on) tourLook(bot, m.tour, 32, 3000);
    });
    walks++;
    if (outcome.seen) {
      note(`spawner ${outcome.seen.throughLava ? "made out through the lava (the crosshair's F3 targeted block)" : "in sight"} at ${at(outcome.seen.position)} on the way, ${outcome.seen.distance} off`);
      return result({ found: true, spawner: outcome.seen.position, distance: outcome.seen.distance, seenFrom: posOf(bot), next: cageCall(outcome.seen.position, outcome.seen.throughLava), ...(outcome.seen.throughLava ? { throughLava: true } : {}) });
    }
    if (outcome.error) {
      m.failed.push({ x: to.x, y: to.y, z: to.z });
      note(`walk to ${at(to)}: ${outcome.error.slice(0, 140)}`);
      if (to.fortress && !standsOnFortress(bot) && /unreachable|timeout/.test(outcome.error)) ontoNext = true;
    }
    // No way on: rounds in a row that did not move the bot (a walk to where it stands, one refused at once).
    if (bot.entity.position.distanceTo(from) < 1.5) {
      if (!outcome.error) m.failed.push({ x: to.x, y: to.y, z: to.z });
      const stuck = stillRound();
      if (stuck) return stuck;
    } else still = 0;
  }
}

/** The walk to a floor, the eyes looking for the spawner every second (and the pie chart read every other). */
async function walkLooking(ctx: ActionContext, to: Vec3Like, ms: number, reach: number, range: number, lowest: number, onTheWay: () => void): Promise<{ seen: { position: Vec3Like; distance: number; throughLava?: boolean } | null; error?: string }> {
  const { bot } = ctx;
  // No step below the search's lowest floor on the way (as the fortress search's walks: 5q).
  const steps = (bot.pathfinder.movements as unknown as { exclusionAreasStep: Array<(block: { position?: Vec3 }) => number> }).exclusionAreasStep;
  const noDeeper = (block: { position?: Vec3 }): number => (block.position && block.position.y < lowest - 1 ? FORBIDDEN : 0);
  steps.push(noDeeper);
  try {
    return await looking(ctx, reach, onTheWay, async (signal) => {
      await goTo({ ...ctx, signal }, to, { range, timeoutMs: Math.max(5000, ms) });
    });
  } finally {
    const k = steps.indexOf(noDeeper);
    if (k >= 0) steps.splice(k, 1);
  }
}

/** 14f: a pocket of the fortress's floor: fewer cells known than this, the walkways this far or more over the feet; tried once a POCKET_RETRY_MS. */
const POCKET_CELLS = 40;
const POCKET_UNDER = 4;
const POCKET_RETRY_MS = 120000;

/** 14f: how long a walk to a part of the fortress its floors do not lead to may take (a dig, a tower, a bridge over lava). */
const TOUR_REACH_MS = 60000;

/** 14f: the fortress's blocks the tour reads among those seen (its floors' tops, and by any of them seen the floor nearest it). */
const FORTRESS_BRICK = /nether_brick/;

/** 14f: the cell under the feet into the tour (when it is the fortress's floor) and the cells round it walked. */
function tourFeet(bot: Bot, tour: Tour): void {
  const p = bot.entity.position;
  if (standsOnFortress(bot)) noteFloor(tour, (c) => bot.blockAt(c), Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
  markVisited(tour, p);
}

/** 14f: the fortress's floor in sight into the tour (fortressTour.ts noteSeen), the feet's cell and the cells round it walked. */
function tourLook(bot: Bot, tour: Tour, reach: number, rays: number): number {
  const names = bot.registry.blocksByStateId;
  const seen: Array<{ x: number; y: number; z: number; name: string }> = [];
  for (const c of visibleSurface(bot, reach, rays).values()) {
    const name = names[c.stateId]?.name;
    if (name && FORTRESS_BRICK.test(name)) seen.push({ x: c.x, y: c.y, z: c.z, name });
  }
  const n = noteSeen(tour, (c) => bot.blockAt(c), seen, eyePosition(bot).y);
  tourFeet(bot, tour);
  return n;
}

/**
 * 14f: a walk of the tour, the eyes looking for the spawner on the way (walkLooking), the cells passed walked every 400 ms,
 * and the shield beside it for a shot in flight only (setTouring: fortressTour.ts shotsOnly). tourKnobs.noTowers: no tower
 * in its plans (the walk's movements a copy with allow1by1towers off; it digs, steps up, bridges as ever): the owner's "builds
 * some towers or other"; the final A/B's z13q bridge rep 2 towered 7 up to a part seen over the bridge's south end, a roof.
 * A part only a tower gets to fails, and the search after the tour goes onto it as before (ontoFortress).
 */
async function tourWalk(ctx: ActionContext, tour: Tour, to: Vec3Like, ms: number, reach: number, lowest: number, range: number, onTheWay: () => void): Promise<{ seen: { position: Vec3Like; distance: number; throughLava?: boolean } | null; error?: string }> {
  const { bot } = ctx;
  setTouring(bot, true);
  const mark = setInterval(() => {
    try {
      tourFeet(bot, tour);
    } catch {
      // a look that fails (the bot gone) stops nothing
    }
  }, 400);
  const usual = bot.pathfinder.movements;
  const walking = tourKnobs.noTowers ? (Object.assign(Object.create(Object.getPrototypeOf(usual)), usual) as typeof usual) : usual;
  if (walking !== usual) {
    walking.allow1by1towers = false;
    bot.pathfinder.setMovements(walking);
  }
  try {
    return await walkLooking(ctx, to, ms, reach, range, lowest, onTheWay);
  } finally {
    clearInterval(mark);
    setTouring(bot, false);
    if (walking !== usual && bot.pathfinder.movements === walking) bot.pathfinder.setMovements(usual);
    if (bot.entity) tourFeet(bot, tour);
  }
}

/** 10b: how long a walk onto the fortress's walkways may take (a tower of 30 with a dig through its deck, a tunnel through the netherrack). */
const ONTO_MS = 60000;

/** 10b: the walk onto the fortress's walkways (fortressAccess.ts), the eyes looking for the spawner every second as on any walk. */
async function ontoLooking(ctx: ActionContext, onto: { anchor: Vec3Like; level: number }, ms: number, reach: number, lowest: number, onTheWay: () => void): Promise<{ seen: { position: Vec3Like; distance: number; throughLava?: boolean } | null; error?: string; done?: OntoResult }> {
  let done: OntoResult | undefined;
  const out = await looking(ctx, reach, onTheWay, async (signal) => {
    done = await ontoFortress({ ...ctx, signal }, onto.anchor, onto.level, { timeoutMs: Math.max(5000, ms), lowest });
  });
  return { ...out, ...(done ? { done } : {}) };
}

/** A walk under the eyes: every second a look for the spawner (which stops the walk), every other the pie chart's reading. */
async function looking(ctx: ActionContext, reach: number, onTheWay: () => void, walk: (signal: AbortSignal) => Promise<void>): Promise<{ seen: { position: Vec3Like; distance: number; throughLava?: boolean } | null; error?: string }> {
  const { bot } = ctx;
  const stop = new AbortController();
  const follow = (): void => stop.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", follow, { once: true });
  let seen: { position: Vec3Like; distance: number; throughLava?: boolean } | null = null;
  let ticks = 0;
  const watch = setInterval(() => {
    if (seen || stop.signal.aborted) return;
    try {
      seen = spawnerInSight(bot, reach);
      if (seen) stop.abort("a spawner in sight");
      else if (ticks++ % 2 === 1) onTheWay();
    } catch {
      // a look that fails (the bot gone) is no reason to stop the walk
    }
  }, WATCH_MS);
  try {
    await walk(stop.signal);
    return { seen: seen ?? spawnerInSight(bot, reach) };
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    if (seen) return { seen };
    if (!(error instanceof ActionError)) throw error;
    return { seen: spawnerInSight(bot, reach), error: `${error.code}: ${error.message}` };
  } finally {
    clearInterval(watch);
    ctx.signal.removeEventListener("abort", follow);
  }
}
