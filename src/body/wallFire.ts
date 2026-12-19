// Round 10e (docs/phases/10e.md): the walls under many blazes, not cut by a fire at the feet. z9x-s6 (line 8914121, 249.0 min,
// "fireballed by Blaze"): at a fortress's throne among up to ten blazes the crowd break-off began at health 16 ("7.7 lost in
// 5 s, 10 shooters in sight"); 2.4 s later, no block placed yet, the tick cut it, "standing in fire" (a fireball's fire at
// its feet); out_of_fire stepped out in 0.5 s, burning; the next break-off at health 9 ("on fire, 8 shooters in sight")
// placed its first block after 5.7 s and the bot died in it. The owner (2026-11-25): "when many blazes shoot at
// it and it gets critical it walls itself in and is not interrupted by the fire; it can punch the fire out once walled in.
// Standing briefly in fire in such a case does less harm than standing in the open, shot on, not walled in."
// So, for those walls only: the fire at the feet does not cut them, the walls first (no fight at a blaze between the blocks,
// no wait for a shot to pass before a click), then the fire punched out from inside them. Lava, the air and the rest of the tick's cuts
// as ever; a single blaze, two or three, calm cases, every other reaction: out_of_fire first, as before.
//
// Round 13q (docs/phases/13q.md): no step out of a fire in the bot's own walls. z12c-s7 (the line dd97504, 296.2 min, the
// Nether, "slain by Blaze"): walled in at (-550, 68, 1564) beside a blaze spawner's cage room (all eight cells closed, the
// cell over the head open to the room), held there 24 s with no hurt; then a fireball's fire in its cell, out_of_fire's step
// out of it (fireWayOut.ts: the only cells left are over the walls) lifted the body to 69.2, where a blaze hovering over the
// south wall's top struck it (11.9 to 8; a blaze strikes what is within 2 of it), and its push put the bot onto the north
// wall's top, where the blaze struck again (4.6 to 0.7). In its cell, the feet 2 under the walls' tops, no blaze over the
// walls reaches it. So in walls closed on all eight cells (reflexes.ts sealedAround) the fire is punched out where the bot
// stands (fireOutInWalls), as a player does with no water: no step, no jump. Elsewhere out_of_fire as before.
//
// Round 28b, part 2 (docs/phases/28b.md; the owner's word of 2026-12-12 after z28f: "at least when he walls himself in during a
// flight, he should punch out the fire if he stands in one"). Before it, a fire block in the body's cells cut a flight's walls
// under way (the tick's "standing in fire"), and out_of_fire stepped out of it, out of the half-built walls, unless all eight cells
// stood (13q). So (flightFireKnobs.punch, FLIGHTFIRE28B=off for the line), 10e's way for the walls of a flight (the reactions the
// reflexes call RUNNING, their walls through reflexes.ts bunker): the fire does not cut them (fireKeepsFlightWalls), and it is
// punched out from inside them before the next block and in their wait (punchOutFireAtFeet, one hit). Lava, the air and the
// other cuts as ever; a body that only burns (no fire block in its cells) has nothing to punch. z28f itself had no fire block
// in its cells (it burned from a blaze's fireball): this part is the owner's word, not that death's fix.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { guarded, sleep, type ActionContext } from "./context";
import { ActionError } from "./errors";

/**
 * Blazes in sight from which the walls go on through a fire: more than the owner's "about 3" a bot fights directly (9r,
 * the cage's middle wall: at most about 3 with the bot, "he can fight them all directly and does not get into a critical
 * spot"). z9x-s6's two break-offs: 10 and 8 shooters in sight, all blazes.
 */
export const MANY_BLAZES = 4;

/** Many blazes among `shooters` (a break-off's shooters in sight: the crowd one's, the low-health one's): its walls go on through a fire at the feet. */
export function manyBlazes(shooters: ReadonlyArray<{ name: string }>): boolean {
  return shooters.filter((e) => e.name === "blaze").length >= MANY_BLAZES;
}

/**
 * Whether a fire the bot stands in cuts the reaction under way (the tick's urgent cut, "standing in fire"): always, but
 * for the walls a break-off among many blazes put up (the crowd one's and, by the coordinator's addition, the low-health
 * one's; `throughFire`, set for their whole reaction: the build, the fire punched out, the hold).
 */
export function fireCutsReaction(current: string | null | undefined, throughFire: boolean): boolean {
  return !(throughFire && current === "break_off");
}

const FIRE = new Set(["fire", "soul_fire"]);
const HALF = 0.3;
const HEIGHT = 1.8;

/** The fire cells a body with its feet at `p` is in (as the game counts the cells it touches), the feet's level first. */
export function fireCellsAt(isFire: (x: number, y: number, z: number) => boolean, p: { x: number; y: number; z: number }): Vec3[] {
  const out: Vec3[] = [];
  for (let y = Math.floor(p.y); y <= Math.floor(p.y + HEIGHT - 1e-6); y++) {
    for (let x = Math.floor(p.x - HALF); x <= Math.floor(p.x + HALF - 1e-6); x++) {
      for (let z = Math.floor(p.z - HALF); z <= Math.floor(p.z + HALF - 1e-6); z++) if (isFire(x, y, z)) out.push(new Vec3(x, y, z));
    }
  }
  return out;
}

/**
 * A fire in the cells the bot's body is in, punched out (one hit: fire has no hardness), as a player does; whether one was.
 * As the cage's emergency does in its walls (blazeCage.ts fireAtFeetOut, 9r).
 */
export async function punchOutFireAtFeet(ctx: ActionContext): Promise<boolean> {
  const { bot } = ctx;
  const cells = fireCellsAt((x, y, z) => FIRE.has(bot.blockAt(new Vec3(x, y, z))?.name ?? ""), bot.entity.position);
  for (const cell of cells) {
    const block = bot.blockAt(cell);
    if (!block || !FIRE.has(block.name)) continue;
    try {
      await ctx.hand.run(() => guarded(ctx, bot.dig(block, true), { timeoutMs: 1500, what: "punching out the fire at its feet" }));
      emitWalls(bot, `the fire at (${cell.x}, ${cell.y}, ${cell.z}) punched out`);
      return true;
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
    }
  }
  return false;
}

function emitWalls(bot: Bot, what: string): void {
  try {
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("walls", what);
  } catch {
    // the trace's trouble only
  }
}

/** 13q: the fire in the bot's own walls punched out where it stands (fireOutInWalls); FIRE_IN_WALLS=off: the line's step out. */
export const fireWallsKnobs = {
  punchInWalls: (process.env.FIRE_IN_WALLS ?? "on").trim().toLowerCase() !== "off"
};

/** 13q: the punch out at most this many times (a fire set again by the next fireball), this long between. */
const PUNCH_TRIES = 4;
const PUNCH_GAP_MS = 150;

/**
 * 13q: the fire the bot's body is in, in walls closed round it, punched out where it stands (no step, no jump: z12c-s7's step
 * out of the fire lifted it into a blaze's reach over its walls), the punch again for a fire set again. What it did.
 */
export async function fireOutInWalls(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const burning = (): boolean => fireCellsAt((x, y, z) => FIRE.has(bot.blockAt(new Vec3(x, y, z))?.name ?? ""), bot.entity.position).length > 0;
  let punched = 0;
  for (let n = 0; n < PUNCH_TRIES && burning(); n++) {
    if (await punchOutFireAtFeet(ctx)) punched += 1;
    else await sleep(ctx, PUNCH_GAP_MS);
  }
  return burning() ? `in its walls: the fire not out after ${PUNCH_TRIES} tries (${punched} punched out); no step out of the walls` : `in its walls: the fire punched out where it stands (${punched} punch${punched === 1 ? "" : "es"}), no step out of the walls`;
}

/** 28b part 2: a flight's walls go on through a fire in the body's cells, punched out from inside them (FLIGHTFIRE28B=off: the line). */
export const flightFireKnobs = {
  punch: (process.env.FLIGHTFIRE28B ?? "on").trim().toLowerCase() !== "off"
};

const goingUp = new WeakMap<Bot, number>();

/** 28b part 2: `run` with the bot's walls marked as under way (reflexes.ts bunker), for the tick's fire cut. */
export async function wallsGoingUp<T>(bot: Bot, run: () => Promise<T>): Promise<T> {
  goingUp.set(bot, (goingUp.get(bot) ?? 0) + 1);
  try {
    return await run();
  } finally {
    const n = (goingUp.get(bot) ?? 1) - 1;
    if (n > 0) goingUp.set(bot, n);
    else goingUp.delete(bot);
  }
}

/** 28b part 2: whether the bot's walls are under way (reflexes.ts bunker runs). */
export function wallsGoingUpOf(bot: Bot): boolean {
  return (goingUp.get(bot) ?? 0) > 0;
}

/**
 * 28b part 2 (pure): whether a fire in the body's cells leaves the reaction under way uncut: a flight's (`running`, the reflexes'
 * RUNNING) while its walls go up (`walling`), the knob on. Else the tick's cut as before (fireCutsReaction).
 */
export function fireKeepsFlightWalls(running: boolean, walling: boolean, knob = flightFireKnobs.punch): boolean {
  return knob && running && walling;
}
