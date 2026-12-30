// Round rise1 (docs/phases/rise1.md), the owner's word of 2026-12-18 (translated): "should he be under a large ocean in general, he
// should still get to the surface. Building up where water is above should not work when that is a cave, but when it is the sea
// floor over him and he could simply swim up, it should be possible; this should be tested too. In such a case he need not build
// to the side, he can simply open the ceiling over him to the water and swim out."
//
// The case: tobycm14's run 30 and tobycm12's run 140 came back from the Nether deep under a sea. The climb (gatherFood.ts climbUp)
// looks for a dry column within 12 blocks; under a wide sea there is none, and it stopped at once ("no way up: no dry ground over
// the bot within 12 blocks"). And its walk digs nothing that water touches (the plugin's dontCreateFlow, climbDig.ts), so even a
// climb that went up under the bed would not have opened it. 21e's rule stays for a cave: water with a block over it is not risen
// through. A sea is told from it by the column alone: from the sky down the first thing met is water, and under it the bed.
//
// So with no dry column near (or the way to it failed) the climb goes up under the bed in its own column, then through it:
// - The bed is stone down to the head's level: the cells over the head are dug bottom up from where the bot stands (OPEN_UP at
//   most), the water comes down, and the bot swims up.
// - The bed is sand or gravel over stone (most of the ocean's floor): dug from under, it falls onto the head and the bot
//   suffocates in it. As a player does it: the last stone over the head stays, the column beside is opened from the feet up, the
//   gravel comes down there and is dug piece by piece from the side, the water after it, and the bot steps in under the opening.
// The air: 15 s under water. The jump alone makes 3.5 blocks a second up (underwater.ts SWIM_UP), and the opening of a falling bed
// takes air too (the column's blocks are dug with the water about the head already): the drill's 34 of water came up with none
// left. So it is swum, as a player does it (the sprint, the look up and the jump: the swimming pose); SEA_DEEP is the deepest.
// The air reflex is held back to its last points meanwhile (as swim.ts diveInto holds it) and takes over below them as ever.
// Not under an ocean monument's reach (the caller's `column` gives none there), nor over a bubble column or magma.
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { holdsWater } from "./breathing";
import { FALLING } from "./climbOut";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { equipUnlocked } from "./items";
import { stopNavigation } from "./nav";
import { sprintFoodAllows } from "./sprintPacket";
import { chooseTool } from "./tools";
import { SWIM_UP, holdAirReflex, wantSwimming } from "./underwater";

/** RISE1_SEA=off: the line, a climb under a sea with no dry column within 12 stops at once. */
export const seaRiseKnobs = {
  on: (process.env.RISE1_SEA ?? "on").trim().toLowerCase() !== "off",
  /** The rise swum (the swimming pose); false: the jump alone, as the drill measured it first. */
  swim: true
};

/** The deepest water risen through (blocks from the bed to the top): 11.4 s of the 15 s the air lasts, 2 to 3 s the opening takes. */
export const SEA_DEEP = 40;
/** Cells over the head dug from where the bot stands, at most: the top one's underside is 3.4 over the eyes. */
export const OPEN_UP = 4;
/** A column of open sea is looked for this far across when the bot's own has none. */
export const SEA_NEAR = 6;
/** Falling blocks dug in the column beside, at most. */
const MAX_FALLEN = 30;
/** The column beside is open once the water stands in it with nothing to dig and nothing falling for this long. */
const OPEN_MS = 300;
/** Nothing new in the column beside for this long: it does not come (a fall of 3 blocks takes 0.7 s, the water 0.25 s a block). */
const STILL_MS = 5000;
/** No dig of these from here: unbreakable, or minutes by any tool. */
const HARD = 50;

type Cell = { name: string; boundingBox: string; hardness?: number | null } | null | undefined;
export type SeaLookup = (p: Vec3) => Cell;

const SIDES: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const wet = (b: Cell): boolean => !!b && holdsWater(b as unknown as Block);
/** Water the body swims up through (seagrass and kelp too), no bubble column (over magma it pulls down). */
const swimmable = (b: Cell): boolean => wet(b) && b!.boundingBox === "empty" && b!.name !== "bubble_column";
const rock = (b: Cell): boolean => !!b && b.boundingBox === "block" && !wet(b);
const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

export interface SeaColumn {
  x: number;
  z: number;
  /** The water's top cell. */
  surface: number;
  /** The bed's top block, the water over it. */
  bed: number;
  /** The highest block of the bed that does not fall: the bed itself, or the stone under its sand or gravel. */
  firm: number;
}

/**
 * The open sea in a column (pure): `top`, the highest cell of it that is ground or liquid (gatherFood.ts columnTop), is water, and
 * the first block under that water is the bed. Null for dry ground, ice over the water, a bed of magma, water deeper than SEA_DEEP,
 * or sand and gravel with no block under them. A flooded cave's column is none: its top is the ground over the cave.
 */
export function seaColumn(lookup: SeaLookup, x: number, z: number, top: number | null): SeaColumn | null {
  if (top === null || !swimmable(lookup(new Vec3(x, top, z)))) return null;
  let bed = top;
  while (top - bed <= SEA_DEEP && swimmable(lookup(new Vec3(x, bed, z)))) bed--;
  const floor = lookup(new Vec3(x, bed, z));
  if (top - bed > SEA_DEEP || !rock(floor) || floor!.name === "magma_block") return null;
  let firm = bed;
  while (bed - firm < 16 && FALLING.test(lookup(new Vec3(x, firm, z))?.name ?? "")) firm--;
  if (!rock(lookup(new Vec3(x, firm, z))) || FALLING.test(lookup(new Vec3(x, firm, z))!.name)) return null;
  return { x, z, surface: top, bed, firm };
}

export type SeaStep =
  /** Rock still between: so many up first, straight up or by the climb's stair. */
  | { what: "up"; by: number; sea: SeaColumn }
  /** Under a bed of rock: these cells over the head, bottom up, then the water. */
  | { what: "open"; dig: Vec3[]; sea: SeaColumn }
  /** Under a bed that falls: the column beside at `side` (its feet's cell) opened from here, `dig` its rock, bottom up. */
  | { what: "side"; side: Vec3; dig: Vec3[]; sea: SeaColumn }
  /** Under a bed that falls, every side's rock reaching higher than here: into the column beside at `to` first. */
  | { what: "step"; to: Vec3; sea: SeaColumn }
  /** The bed cannot be opened here. */
  | { what: "no"; why: string };

/**
 * The next step of the rise from the bot's cell (pure). `column`: the open sea of a column (seaColumn), or null. Null when the
 * bot's own column has no sea over it, or the bot is in its water already.
 */
export function seaStep(lookup: SeaLookup, feet: Vec3Like, column: (x: number, z: number) => SeaColumn | null): SeaStep | null {
  const f = new Vec3(Math.floor(feet.x), Math.floor(feet.y + 1e-3), Math.floor(feet.z));
  const own = column(f.x, f.z);
  if (!own || own.bed <= f.y + 1) return null;
  const lavaBy = (c: Vec3): boolean => [[0, 1, 0], [0, -1, 0], ...SIDES.map(([x, z]) => [x, 0, z])].some(([x, y, z]) => /lava/.test(lookup(c.offset(x, y, z))?.name ?? ""));
  const hard = (b: Cell): boolean => !b || b.hardness === null || b.hardness === undefined || b.hardness < 0 || b.hardness >= HARD;
  /** The rock of a column from `from` up to `to`, bottom up; the reason when a cell there is none to dig. */
  const rocks = (x: number, z: number, from: number, to: number): Vec3[] | string => {
    const out: Vec3[] = [];
    for (let y = from; y <= to; y++) {
      const c = new Vec3(x, y, z);
      const b = lookup(c);
      if (/lava/.test(b?.name ?? "") || lavaBy(c)) return `lava at or beside ${fmt(c)}`;
      if (!rock(b)) continue;
      if (hard(b)) return `${b!.name} at ${fmt(c)}`;
      out.push(c);
    }
    return out;
  };
  if (own.firm === own.bed) {
    const rest = own.bed - (f.y + 1);
    if (rest > OPEN_UP) return { what: "up", by: Math.min(OPEN_UP, rest - 2), sea: own };
    const dig = rocks(f.x, f.z, f.y + 2, own.bed);
    return typeof dig === "string" ? { what: "no", why: `the sea bed over the bot cannot be opened: ${dig}` } : { what: "open", dig, sea: own };
  }
  // The last block that does not fall stays over the head.
  const stand = own.firm - 2;
  if (f.y < stand) return { what: "up", by: Math.min(OPEN_UP, stand - f.y), sea: own };
  const sides = SIDES.map(([dx, dz]) => ({ foot: f.offset(dx, 0, dz), sea: column(f.x + dx, f.z + dz) }));
  let why = "";
  const open: Array<{ side: Vec3; dig: Vec3[]; sea: SeaColumn }> = [];
  for (const { foot, sea } of sides) {
    if (!sea || sea.firm > f.y + 2) continue;
    const floor = lookup(foot.offset(0, -1, 0));
    if (!rock(floor) || FALLING.test(floor!.name)) continue;
    const dig = rocks(foot.x, foot.z, foot.y, foot.y + 2);
    if (typeof dig === "string") why = dig;
    else open.push({ side: foot, dig, sea });
  }
  // The least that falls first.
  open.sort((a, b) => a.sea.bed - a.sea.firm - (b.sea.bed - b.sea.firm));
  if (open.length > 0) return { what: "side", ...open[0] };
  const higher = sides.find(({ foot, sea }) => sea && sea.firm > f.y + 2 && rock(lookup(foot.offset(0, -1, 0))) && typeof rocks(foot.x, foot.z, foot.y, foot.y + 1) !== "string");
  if (higher) return { what: "step", to: higher.foot, sea: higher.sea! };
  return { what: "no", why: `sand or gravel over the bot and no column beside it to open under the sea${why ? `: ${why}` : ""}` };
}

/** Digs the block at `cell` with the tool that digs it fastest, standing where the bot is. */
async function digCell(ctx: ActionContext, cell: Vec3, what: string): Promise<void> {
  const { bot } = ctx;
  const block = bot.blockAt(cell);
  if (!block || block.boundingBox !== "block") return;
  await ctx.hand.run(async () => {
    const tool = chooseTool(bot, block, true).item;
    if (tool) await equipUnlocked(ctx, tool.name);
    stopNavigation(bot);
    // With the water coming in, a dig is five times slower for the eyes in it and five times for feet off the ground.
    await guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) * 5 + 5000, cancel: () => bot.stopDigging(), what: `digging the ${block.name} at ${fmt(cell)} ${what}` });
  });
}

/** A block on its way down in the column over `foot`, as the client sees it. */
function fallingIn(bot: Bot, foot: Vec3): boolean {
  return Object.values(bot.entities).some((e) => e.name === "falling_block" && Math.floor(e.position.x) === foot.x && Math.floor(e.position.z) === foot.z && e.position.y >= foot.y - 1);
}

/** Keys toward the middle of the column at (x, z); how far off it the bot is. */
async function toward(bot: Bot, x: number, z: number): Promise<number> {
  const p = bot.entity.position;
  const off = Math.hypot(x + 0.5 - p.x, z + 0.5 - p.z);
  if (off > 0.12) await bot.lookAt(new Vec3(x + 0.5, p.y + 1.62, z + 0.5), true);
  bot.setControlState("forward", off > 0.12);
  return off;
}

/** Into the middle of the column at (x, z), within `near` of it. */
async function middle(ctx: ActionContext, x: number, z: number, near: number, timeoutMs: number): Promise<boolean> {
  const { bot } = ctx;
  const deadline = Date.now() + timeoutMs;
  try {
    for (;;) {
      throwIfAborted(ctx);
      if ((await toward(bot, x, z)) <= near) return true;
      if (Date.now() >= deadline) return false;
      await sleep(ctx, 50);
    }
  } finally {
    bot.setControlState("forward", false);
  }
}

/** The look up of a swimmer on its way up (radians): nearly straight, the way it goes by its yaw. */
const PITCH_UP = 1.45;

/**
 * Up the water of `sea` until the eyes are out at the top, as a player swims up: the sprint, the look up and the jump held (the
 * game's swimming pose, underwater.ts enableSwimming), twice as fast as the jump alone; round the column's middle, since the pose
 * goes forward too. With too little food for a sprint the jump alone, the box in the middle while in the shaft.
 */
async function rise(ctx: ActionContext, sea: SeaColumn): Promise<boolean> {
  const { bot } = ctx;
  const out = (): boolean => bot.entity.position.y > sea.bed && !holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()));
  const deadline = Date.now() + 5000 + ((sea.surface + 1 - bot.entity.position.y) / SWIM_UP) * 1500;
  bot.setControlState("sprint", false);
  bot.setControlState("sneak", false);
  while (!out() && Date.now() < deadline) {
    throwIfAborted(ctx);
    const p = bot.entity.position;
    if (seaRiseKnobs.swim && sprintFoodAllows(bot.food ?? 20, bot.game?.gameMode === "creative")) {
      const off = Math.hypot(sea.x + 0.5 - p.x, sea.z + 0.5 - p.z);
      wantSwimming(bot);
      await bot.look(off > 0.3 ? Math.atan2(-(sea.x + 0.5 - p.x), -(sea.z + 0.5 - p.z)) : bot.entity.yaw, PITCH_UP, true);
      bot.setControlState("forward", true);
      bot.setControlState("sprint", true);
    } else if (p.y < sea.bed + 1.5) await toward(bot, sea.x, sea.z);
    else bot.setControlState("forward", false);
    bot.setControlState("jump", true);
    await sleep(ctx, 50);
  }
  return out();
}

/**
 * The bed opened over the bot (seaStep's "open" or "side") and up through the water to its top, the eyes out. What it did, in
 * words; throws (an ActionError) when a step failed, the bot then where that left it, the air reflex free again.
 */
export async function openAndRise(ctx: ActionContext, step: Extract<SeaStep, { what: "open" | "side" }>): Promise<string> {
  const { bot } = ctx;
  const { sea } = step;
  const t0 = Date.now();
  const seconds = (from: number): string => ((Date.now() - from) / 1000).toFixed(1);
  let said: string;
  holdAirReflex(bot, true);
  try {
    stopNavigation(bot);
    bot.clearControlStates();
    // The whole breath first (dry under the bed it fills at 4 points a tick).
    await waitFor(ctx, () => (bot.oxygenLevel ?? 20) >= 20, 5000, 100);
    if (step.what === "open") {
      await middle(ctx, sea.x, sea.z, 0.15, 1500);
      for (const cell of step.dig) {
        throwIfAborted(ctx);
        await digCell(ctx, cell, "over the head, under the sea");
      }
      said = `opened the sea bed over the head (${step.dig.length} dug)`;
    } else {
      // The rock beside, the feet's cell first; then whatever comes down, each piece as it lies, until the column stands open.
      for (const cell of step.dig) {
        throwIfAborted(ctx);
        await digCell(ctx, cell, "in the column beside, under the sea");
      }
      let fallen = 0;
      let still = Date.now();
      let openAt: number | null = null;
      while (fallen < MAX_FALLEN && Date.now() - still < STILL_MS) {
        throwIfAborted(ctx);
        const cell = [0, 1, 2].map((dy) => step.side.offset(0, dy, 0)).find((c) => rock(bot.blockAt(c)));
        if (!cell) {
          if (!holdsWater(bot.blockAt(step.side.offset(0, 1, 0))) || fallingIn(bot, step.side)) openAt = null;
          else openAt ??= Date.now();
          if (openAt !== null && Date.now() - openAt >= OPEN_MS) break;
          await sleep(ctx, 50);
          continue;
        }
        openAt = null;
        try {
          await digCell(ctx, cell, "come down in the column beside");
        } catch (error) {
          // One more fell into the cell meanwhile: the next look digs it.
          if (ctx.signal.aborted) throw error;
        }
        fallen += 1;
        still = Date.now();
      }
      if (rock(bot.blockAt(step.side)) || rock(bot.blockAt(step.side.offset(0, 1, 0)))) throw new ActionError("failed", `the column beside at ${fmt(step.side)} kept filling: ${fallen} dug`);
      said = `opened the column beside at ${fmt(step.side)} (${step.dig.length} dug, then ${fallen} digs at the sand or gravel as it came down)`;
      if (!(await middle(ctx, step.side.x, step.side.z, 0.2, 4000))) throw new ActionError("stuck", `${said}, but not into it`);
    }
    // The water at the feet and the eyes: down the opening, and up from the floor.
    const came = await waitFor(ctx, () => holdsWater(bot.blockAt(bot.entity.position.offset(0, 0.1, 0).floored())) && holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored())), 6000, 50);
    if (came === null) throw new ActionError("failed", `${said}, but no water came down at ${fmt(bot.entity.position.floored())}`);
    const opening = seconds(t0);
    const t1 = Date.now();
    if (!(await rise(ctx, sea))) {
      const p = bot.entity.position;
      throw new ActionError("stuck", `${said}, but the rise stopped at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}), the sea's top at y ${sea.surface}, the air ${bot.oxygenLevel}/20`);
    }
    return `${said} in ${opening} s, up through ${sea.surface - sea.bed} of water in ${seconds(t1)} s, the air ${bot.oxygenLevel}/20`;
  } finally {
    holdAirReflex(bot, false);
    bot.clearControlStates();
  }
}
