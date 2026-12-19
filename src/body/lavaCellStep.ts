// 16m (docs/phases/16m.md), the owner's word (2026-12-01): "yes, at the portal room the bot should not hang because of some
// lava pathfinding problems, check this too in a round, that everything works smoothly here; actually he should be able to
// walk up the stairs in front of the portal and then simply set the eyes from above".
//
// The case: 16e's cave drill on z15i-s11's real stronghold (stronghold15j.itest.ts, series 1, fix rep 2) stood 20 minutes
// at (-13937.2, -16.5, -2497.3), on the low step of the first stone brick stair up to the frames' platform, the frames 5
// off: every walk "no path ... (the pathfinder found no move from here)" or "no progress for 12 s". Lava had come out
// beside the stairs, (-13938, -17, -2498) and (-13937, -17, -2499), a thin flow (its top at -16.78, under the feet): the
// room's corner pool at (-13940..-13938, -17, -2501), whose rim brick (-13938, -17, -2500) is an infested one, runs out
// three cells when that brick goes, as it goes when a silverfish hit beside it wakes the others in the blocks.
//
// The cause, two readings of "in lava" that the server does not share. The server burns a body whose box (shrunk by
// 0.001) reaches into a lava cell under that lava's top (lavaFlow.ts boxInLava): the body on the step was not in it. But
// the client's physics (prismarine-physics: the box shrunk by 0.1 across and 0.4 up and down, any lava block in a cell of
// it, its height not looked at) read it in lava, and with it mineflayer-pathfinder: its walk simulates each way first and
// gives it up at the first tick its simulation reads lava, so it pressed no key (the plan up the stairs was there and was
// never walked); and its planner begins at the cell the body's middle is over, here the lava's (the step's low half is 0.5
// wide, the body 0.6: on it the box always reaches 0.1 or more into the cell beside), from which the planner's lava rule
// forbids every move ("no move from here"). The stand-still watch does not change where the bot stands, nor did the
// explorer's next ways, all from the same stand.
//
// The step (`lavaReadBeside`, pure; `stepOutOfTheLavaReading`): before a walk (nav.ts runGoal, after 5q's ontoItsBlock),
// a body on the ground on a block (fallBreak.ts supportUnder) that the client's physics reads in lava while the server's
// test does not steps onto the block it stands on as a player walks: the look toward that block's middle and forward
// held until the client's reading is out of the lava (on the stair: up onto its high half), STEP_TICKS at most. The lava
// guard under every movement holds that step as any other: nothing walks into the lava. Then the walk as before, from a
// stand its planner and its walk read as the server does. Off (`lavaCellStepKnobs.on` false): no step (the line).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { throwIfAborted, type ActionContext } from "./context";
import { supportUnder, type SimWorld } from "./fallBreak";
import { boxInLava, type Lookup } from "./lavaFlow";

export const lavaCellStepKnobs = { on: true };

/** The step's keys held this many ticks at most (in the client's lava the body is slow: the stair's riser in about 10). */
export const STEP_TICKS = 30;

/**
 * Whether the client's physics reads a body with its feet at `pos` in lava (prismarine-physics: its box shrunk by 0.1
 * across and 0.4 up and down, a lava block in any cell of it, whatever its height). Pure.
 */
export function readInLava(lookup: Lookup, pos: Vec3Like): boolean {
  const lo = { x: pos.x - 0.2, y: pos.y + 0.4, z: pos.z - 0.2 };
  const hi = { x: pos.x + 0.2, y: pos.y + 1.4, z: pos.z + 0.2 };
  for (let y = Math.floor(lo.y); y <= Math.floor(hi.y); y++) {
    for (let z = Math.floor(lo.z); z <= Math.floor(hi.z); z++) {
      for (let x = Math.floor(lo.x); x <= Math.floor(hi.x); x++) {
        if (lookup(new Vec3(x, y, z))?.name === "lava") return true;
      }
    }
  }
  return false;
}

/**
 * 16m: the block a body on the ground with its feet at `pos` stands on, when the client's physics reads that body in
 * lava (readInLava) while the server's test does not (boxInLava): where it steps before a walk. Null otherwise. Pure.
 */
export function lavaReadBeside(world: SimWorld, pos: Vec3Like, onGround: boolean): Vec3 | null {
  if (!onGround) return null;
  const lookup: Lookup = (p) => world.getBlock(p) as ReturnType<Lookup>;
  if (!readInLava(lookup, pos) || boxInLava(lookup, pos)) return null;
  const support = supportUnder(world, pos);
  return support ? support.position.clone() : null;
}

/** The step onto the block the body stands on (see the top of the file); what was done, or null when no step was wanted. */
export async function stepOutOfTheLavaReading(ctx: ActionContext): Promise<string | null> {
  const { bot } = ctx;
  const e = bot.entity;
  if (!lavaCellStepKnobs.on || !e?.position || typeof bot.blockAt !== "function") return null;
  const world: SimWorld = { getBlock: (p) => bot.blockAt(p) };
  const support = lavaReadBeside(world, e.position, e.onGround);
  if (!support) return null;
  const from = e.position.clone();
  const to = support.offset(0.5, 0, 0.5);
  const lookup: Lookup = (p) => bot.blockAt(p);
  let ticks = 0;
  await bot.look(Math.atan2(-(to.x - from.x), -(to.z - from.z)), 0, true);
  bot.setControlState("sprint", false);
  bot.setControlState("forward", true);
  try {
    for (; ticks < STEP_TICKS && readInLava(lookup, bot.entity.position); ticks++) {
      await (bot as Bot).waitForTicks(1);
      throwIfAborted(ctx);
    }
  } finally {
    bot.setControlState("forward", false);
  }
  const p = bot.entity.position;
  const out = !readInLava(lookup, p);
  return `on ${bot.blockAt(support)?.name ?? "its block"} at (${support.x}, ${support.y}, ${support.z}) with the lava beside read as in it at ${from.x.toFixed(2)},${from.y.toFixed(2)},${from.z.toFixed(2)}: a step onto it, ${out ? `out of that reading at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} in ${ticks} ticks` : `still read in it after ${ticks} ticks`}`;
}
