// What mc.castPortal remembers from one call to the next (7u). In z1v-s5 (line d6432ed) the model called
// it 29 times between 82 and 245 minutes and no portal came of it; each call began its search afresh:
// six calls in a row tunnelled "60 blocks" back and forth over the same few cells under a pocket of
// lava heard round the bot (112.6 to 115.1 min), two stopped at the same small lake ("too little lava
// past the water's run", 227.9 and 228.4), and one picked a site beside the frame the call before had
// left half cast. A player keeps in mind where he has dug and what he found there. Here, per bot and
// dimension, for the run: the cells the search stood in, the tunnel legs and why each ended, the lava
// heard close by that was not found (a pocket behind the rock), the lakes passed by and why, the sites
// that could not be made or cast at, the caves met below a doorway, the still water seen last (for a
// refill), and the failed calls in all (after LAST_RESORT_AFTER the error names the obsidian frame).
import type { Bot } from "mineflayer";
import type { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";

export interface CastLeg {
  from: Vec3;
  way: [number, number];
  blocks: number;
  why: string;
}

export interface CastMemory {
  dimension: string;
  /** Failed calls in all (not_found and failed), whatever the dimension. */
  fails: number;
  /** Cells the search stood in (keys "x,y,z"), its tunnels' and its walks'. */
  walked: Set<string>;
  legs: CastLeg[];
  /** Lava heard close by and not found: no tunnel follows lava heard within POCKET_NEAR of one. */
  pockets: Vec3[];
  /** Lakes seen with no site and no room: their lava cells (keys) are passed by, the lava heard near them not followed. */
  passed: Array<{ at: Vec3; why: string; cells: Set<string> }>;
  /** Sites that could not be dug out or cast at (the frame's key, its cell (0,1,2)), and why: not taken again, nor one within 2 of it. */
  badSites: Array<{ key: string; at: Vec3; why: string }>;
  /** Openings into a cave below a tunnel's doorway. */
  caves: Vec3[];
  /** Still water seen last during a search. */
  water: Vec3 | null;
}

/** Failed casts after which the error names the last resort, the obsidian frame (the owner's word: told, never done by itself). */
export const LAST_RESORT_AFTER = 6;
/**
 * Lava heard within this of a pocket noted is not followed again: the lava heard is the nearest with air
 * over it within hearing.ts's QUIET_RANGE (16), so near the pocket it is the pocket's.
 */
export const POCKET_NEAR = 18;
const WALKED_MAX = 6000;

const memories = new WeakMap<Bot, CastMemory>();

/** The bot's cast memory for the dimension it is in (the places kept per dimension, the fails across them). */
export function castMemory(bot: Bot): CastMemory {
  const dimension = normalizeDimension(bot.game?.dimension);
  let m = memories.get(bot);
  if (!m || m.dimension !== dimension) {
    m = { dimension, fails: m?.fails ?? 0, walked: new Set(), legs: [], pockets: [], passed: [], badSites: [], caves: [], water: null };
    memories.set(bot, m);
  }
  return m;
}

/** 9c: what else forgets with it (lavaLakes.ts: the lakes seen, the cast's frames), registered by those modules. */
const alsoForget: Array<(bot: Bot) => void> = [];
export function forgetWithCasts(fn: (bot: Bot) => void): void {
  if (!alsoForget.includes(fn)) alsoForget.push(fn);
}

/** Forgets all of it (the server tests, between cases), and what forgets with it. */
export function forgetCasts(bot: Bot): void {
  memories.delete(bot);
  for (const fn of alsoForget) fn(bot);
}

const key = (p: Vec3): string => `${p.x},${p.y},${p.z}`;

/** A cell the search stood in. */
export function noteWalked(m: CastMemory, p: Vec3): void {
  const k = key(p);
  m.walked.delete(k);
  m.walked.add(k);
  if (m.walked.size > WALKED_MAX) {
    const first = m.walked.values().next().value;
    if (first !== undefined) m.walked.delete(first);
  }
}

export function walkedAt(m: CastMemory, p: Vec3): boolean {
  return m.walked.has(key(p));
}

/** Whether lava heard from `p` is to be left: within POCKET_NEAR of a pocket noted, or of a lake passed by. */
export function heardLeftAt(m: CastMemory, p: Vec3): string | null {
  const pocket = m.pockets.find((q) => q.distanceTo(p) <= POCKET_NEAR);
  if (pocket) return `the pocket of lava heard at (${pocket.x}, ${pocket.y}, ${pocket.z}) before`;
  for (const lake of m.passed) {
    let near = lake.at.distanceTo(p) <= 16;
    let n = 0;
    for (const k of lake.cells) {
      if (near || ++n > 400) break;
      const [x, y, z] = k.split(",").map(Number);
      near = Math.hypot(x - p.x, y - p.y, z - p.z) <= 16;
    }
    if (near) return `the lake passed by at (${lake.at.x}, ${lake.at.y}, ${lake.at.z}) (${lake.why})`;
  }
  return null;
}

/** The ways (of four) tunnelled from within `near` of `p` already, each with its length and end. */
export function legsNear(m: CastMemory, p: Vec3, near = 24): CastLeg[] {
  return m.legs.filter((l) => l.from.distanceTo(p) <= near);
}

const WAY_NAME: Record<string, string> = { "0,-1": "north", "0,1": "south", "1,0": "east", "-1,0": "west" };
export const wayName = (w: [number, number]): string => WAY_NAME[`${w[0]},${w[1]}`] ?? `(${w[0]}, ${w[1]})`;

/** The last resort's word after LAST_RESORT_AFTER failed casts ("" before). */
export function lastResortWord(fails: number): string {
  if (fails < LAST_RESORT_AFTER) return "";
  return ` ${fails} casts have failed in all. The last resort is the obsidian frame (the pack "nether"): mc.obsidian(10) on the shore of still lava in sight within 12, with a water_bucket and a diamond_pickaxe (it pours the water beside the lava, takes it back and mines what turned), or obsidian mined where it lies (a diamond_pickaxe, about 10 s a block); then helpers.buildNetherPortal() where the portal should stand.`;
}

/**
 * The next step after a search that found no site (7u): something new, not the same call again where
 * it has looked. A cave met below a doorway first (mc.exploreCave goes through caves, the cast's search
 * does not); else the ways from here not yet tunnelled (a call here takes them); else on to new ground.
 */
export function nextAfterSearch(m: CastMemory, here: Vec3, deep: boolean): string {
  const cave = [...m.caves].reverse().find((c) => c.distanceTo(here) <= 48);
  const legs = legsNear(m, here);
  const done = new Set(legs.map((l) => wayName(l.way)));
  const left = ["north", "east", "south", "west"].filter((w) => !done.has(w));
  const dug = legs.length ? `the tunnels from here: ${legs.map((l) => `${wayName(l.way)} ${l.blocks} (${l.why})`).join(", ")}` : "";
  if (cave) return `Next: a cave opens below the tunnel at (${cave.x}, ${cave.y}, ${cave.z}): go down into it and mc.exploreCave({ want: { lava: true } }) through it (it stops at the shore of a lake fit for the cast), then mc.castPortal() there.${dug ? ` (${dug})` : ""}`;
  if (deep && left.length > 0 && legs.length > 0) return `Next: mc.castPortal() again here goes on with the ways not tunnelled yet (${left.join(", ")}); it does not dig the same tunnels again (${dug}).`;
  if (deep) return `Next: no lake within the tunnels from here${dug ? ` (${dug})` : ""}: go 64 blocks or more on to new ground (mc.goTo along the level, or mc.digDown(-54) at another place), then mc.castPortal() again.`;
  return "Next: deep down the lakes' top is at y -55 (mc.digDown(-54), then mc.castPortal() again); higher up, a cave with lava in sight (mc.exploreCave({ want: { lava: true } })).";
}
