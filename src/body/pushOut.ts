// Round 8e: out of a wall the body stands in, as the game's own client does it (the owner, 2026-11-23, translated:
// "He should be able to throw it anywhere like a real player. If he glitches into a wall, which is actually not usual
// when throwing ender pearls, he should dig himself out").
//
// Why it is not usual for a player: the vanilla client pushes its player out of blocks it stands in by itself
// (each tick, at the four corners of the box 0.35 of its width out): where the
// cell under a corner suffocates over the box's height, the motion along the nearest free side's axis is set to 0.1 a
// tick toward it. A pearl sets the player down at the face of the block it hits, its box partly in that block; the
// client walks it out in a tick or two. Mineflayer has no such step, so z2a-s7 (140.0 min) stayed in the netherrack its
// pearl hit and suffocated. Where no side is free (a pocket closed all round, z2a-s7's own), nothing is pushed: the
// head is dug free (suffocation.ts, 8d).
//
// The step runs after each physics tick of mineflayer (physicsTick): the motion set there is the next tick's, as the
// client sets it before the tick's movement. Mineflayer's collision does not hold a box that already overlaps a block,
// so the motion out goes through. In play the box never overlaps a block, so the step does nothing then.
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { suffocates } from "./suffocation";

/** The corners' offset from the middle, as a part of the width (the client's 0.35). */
const CORNER = 0.35;
/** The motion toward the free side, a tick (the client's 0.1). */
export const PUSH_SPEED = 0.1;
const EPSILON = 1e-7;

type BlockAt = (p: { x: number; y: number; z: number }) => Block | null;

/** Whether the column of cell (x, z) has a suffocating block within the box's height. */
export function columnSuffocates(blockAt: BlockAt, x: number, z: number, minY: number, maxY: number): boolean {
  for (let y = Math.floor(minY + EPSILON); y <= Math.floor(maxY - EPSILON); y++) {
    if (suffocates(blockAt({ x, y, z }))) return true;
  }
  return false;
}

export interface Push {
  axis: "x" | "z";
  /** The motion to set along it: +-PUSH_SPEED. */
  v: number;
}

/**
 * The push at one corner (x, z) of the box (pure; the client's push toward the nearest free side): null where the corner's cell
 * does not suffocate or no side of it is free; else toward the nearest free side.
 */
export function cornerPush(blockAt: BlockAt, x: number, z: number, minY: number, maxY: number): Push | null {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  if (!columnSuffocates(blockAt, cx, cz, minY, maxY)) return null;
  const dx = x - cx;
  const dz = z - cz;
  let best: Push | null = null;
  let bestD = Infinity;
  // West, east, north, south, as the client looks at them.
  const sides: Array<[number, number, number, Push]> = [
    [-1, 0, dx, { axis: "x", v: -PUSH_SPEED }],
    [1, 0, 1 - dx, { axis: "x", v: PUSH_SPEED }],
    [0, -1, dz, { axis: "z", v: -PUSH_SPEED }],
    [0, 1, 1 - dz, { axis: "z", v: PUSH_SPEED }]
  ];
  for (const [sx, sz, d, push] of sides) {
    if (d < bestD && !columnSuffocates(blockAt, cx + sx, cz + sz, minY, maxY)) {
      bestD = d;
      best = push;
    }
  }
  return best;
}

/** The pushes of the four corners for a box at `feet` (pure): the last on each axis wins, as the client's four calls. */
export function pushesOut(blockAt: BlockAt, feet: { x: number; y: number; z: number }, height = 1.8, width = 0.6): { x?: number; z?: number } {
  const o = width * CORNER;
  const out: { x?: number; z?: number } = {};
  for (const [ox, oz] of [[-o, o], [-o, -o], [o, -o], [o, o]]) {
    const p = cornerPush(blockAt, feet.x + ox, feet.z + oz, feet.y, feet.y + height);
    if (p) out[p.axis] = p.v;
  }
  return out;
}

/** The push on (a switch for measuring it against the line before 8e: MC_PUSHOUT=off). */
export const pushOutKnobs = { on: (process.env.MC_PUSHOUT ?? "on").trim().toLowerCase() !== "off" };

/** After each physics tick: the motion out of a wall the box stands in (once per bot). */
export function watchPushOut(bot: Bot): void {
  const marked = bot as Bot & { __pushOut?: boolean };
  if (marked.__pushOut || !pushOutKnobs.on) return;
  marked.__pushOut = true;
  let pushing = false;
  const blockAt: BlockAt = (p) => bot.blockAt(new Vec3(p.x, p.y, p.z));
  bot.on("physicsTick", () => {
    const e = bot.entity;
    if (!e?.position || !e.velocity || bot.health <= 0) return;
    // Never a throw out of the physics tick (an error there stops the bot's own movement).
    let push: { x?: number; z?: number };
    try {
      push = pushesOut(blockAt, e.position, e.height || 1.8, e.width || 0.6);
    } catch {
      return;
    }
    if (push.x === undefined && push.z === undefined) {
      if (pushing) (bot as unknown as { emit(event: string, data: unknown): void }).emit("pushed_out", { at: [e.position.x, e.position.y, e.position.z] });
      pushing = false;
      return;
    }
    pushing = true;
    if (push.x !== undefined) e.velocity.x = push.x;
    if (push.z !== undefined) e.velocity.z = push.z;
  });
}
