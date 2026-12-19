import type { Bot } from "mineflayer";

/**
 * A record of every long fall, for the trace (phase 5i). Three `r1` runs fell 23, 46 and 60 blocks
 * on Nether walks, two with no hit before it, and a trace that samples the bot every 5 s cannot say
 * why: the walk's own drop, a dig under the feet, a step over an edge while the event loop stalled.
 * This keeps the last 5 s tick by tick and writes them down when a drop of 5 blocks or more ends,
 * with the blocks dug and the path the pathfinder was following. Nothing in it acts.
 */

/** A drop of this many blocks or more is written down. */
export const LOGGED_FALL = 5;
/** Ticks kept: 5 s, so a 60-block fall's start is still among them when it lands. */
const KEEP = 100;
/** A move this long in one tick is a teleport (a portal, a respawn), not a fall: terminal speed is under 4. */
const TELEPORT = 8;

export interface FallSample {
  /** Milliseconds since the previous tick (a stalled event loop shows as one long gap, then gaps of 0). */
  gap: number;
  x: number;
  y: number;
  z: number;
  ground: boolean;
  /** In water or lava: a fall ends there. */
  liquid: string | null;
  /** Movement keys held: f(orward), b(ack), l(eft), r(ight), j(ump), s(print), c (sneak). */
  keys: string;
}

export interface FallRecord {
  /** Where it last stood before the fall. */
  from: { x: number; y: number; z: number };
  to: { x: number; y: number; z: number };
  blocks: number;
  landedIn: string;
  /** The ticks before the landing, oldest first, as "gap x y z g|a keys". */
  ticks: string[];
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** The detection, apart from the bot (tested in fallLog.test.ts). */
export class FallTracker {
  private samples: FallSample[] = [];
  /** The last tick on the ground or in a liquid, and the highest point in the air since. */
  private stood: FallSample | null = null;
  private top: FallSample | null = null;

  step(sample: FallSample): FallRecord | null {
    const last = this.samples[this.samples.length - 1];
    this.samples.push(sample);
    if (this.samples.length > KEEP) this.samples.shift();
    if (last && Math.hypot(sample.x - last.x, sample.y - last.y, sample.z - last.z) > TELEPORT) {
      this.top = null;
      this.stood = null;
      this.samples = [sample];
      return null;
    }
    const landed = sample.ground || sample.liquid !== null;
    if (!landed) {
      if (!this.top || sample.y > this.top.y) this.top = sample;
      return null;
    }
    const top = this.top && this.stood && this.stood.y > this.top.y ? this.stood : this.top;
    const from = this.stood ?? top;
    this.top = null;
    this.stood = sample;
    if (!top || !from || top.y - sample.y < LOGGED_FALL) return null;
    return {
      from: { x: round1(from.x), y: round1(from.y), z: round1(from.z) },
      to: { x: round1(sample.x), y: round1(sample.y), z: round1(sample.z) },
      blocks: round1(top.y - sample.y),
      landedIn: sample.liquid ?? "ground",
      ticks: this.samples.map((s) => `${s.gap} ${round1(s.x)} ${round1(s.y)} ${round1(s.z)} ${s.ground ? "g" : s.liquid ? s.liquid[0] : "a"} ${s.keys}`)
    };
  }
}

const KEYS: Array<[keyof Bot["controlState"], string]> = [
  ["forward", "f"],
  ["back", "b"],
  ["left", "l"],
  ["right", "r"],
  ["jump", "j"],
  ["sprint", "s"],
  ["sneak", "c"]
];

/**
 * Watches the bot's falls and hands each long one to `write`, with the blocks dug in the 5 s before
 * it and the next nodes of the path then followed.
 */
export function recordFalls(bot: Bot, write: (record: FallRecord & { dug: string[]; path: string[]; pathStatus: string | null; health: number }) => void): void {
  const tracker = new FallTracker();
  let previous = Date.now();
  const dug: Array<{ at: number; text: string }> = [];
  let path: string[] = [];
  let pathStatus: string | null = null;
  const onDug = (block: { name: string; position: { x: number; y: number; z: number } }): void => {
    dug.push({ at: Date.now(), text: `${block.name} ${block.position.x} ${block.position.y} ${block.position.z}` });
    if (dug.length > 10) dug.shift();
  };
  // 13b: mineflayer-pathfinder's reset while digging takes every diggingCompleted listener away
  // (removeAllListeners('diggingCompleted', fn): the second argument is no filter), this one with them, from the first such
  // reset to the end of the run: every fall record of the runs had "dug": [] (z12b-s8's fall too, its floor dug by the
  // walk). It is put back at each tick when gone.
  const listenDug = (): void => {
    if (!bot.listeners("diggingCompleted").includes(onDug as never)) bot.on("diggingCompleted", onDug as never);
  };
  listenDug();
  bot.on("path_update" as never, ((result: { status: string; path: Array<{ x: number; y: number; z: number }> }) => {
    pathStatus = result.status;
    path = result.path.slice(0, 8).map((p) => `${Math.floor(p.x)} ${Math.floor(p.y)} ${Math.floor(p.z)}`);
  }) as never);
  bot.on("physicsTick", () => {
    listenDug();
    const now = Date.now();
    const entity = bot.entity as Bot["entity"] & { isInWater?: boolean; isInLava?: boolean };
    if (!entity?.position) return;
    const record = tracker.step({
      gap: now - previous,
      x: entity.position.x,
      y: entity.position.y,
      z: entity.position.z,
      ground: entity.onGround,
      liquid: entity.isInLava ? "lava" : entity.isInWater ? "water" : null,
      keys: KEYS.filter(([key]) => bot.controlState[key]).map(([, letter]) => letter).join("") || "-"
    });
    previous = now;
    if (record) {
      write({
        ...record,
        dug: dug.filter((d) => now - d.at <= 5000).map((d) => `${d.text} ${now - d.at} ms before`),
        path,
        pathStatus,
        health: Math.round(bot.health * 10) / 10
      });
    }
  });
}
