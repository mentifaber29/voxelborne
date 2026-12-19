// Round 21d (docs/phases/21d.md): twisting vines in a fight. z21b (4cf14b9f, its own world, 233.1 min, "slain by Enderman" in a
// warped forest of the Nether). mc.findFortress walked down a column of twisting vines (vines.ts 19f4's way down: the step onto the
// column crouched, the slide in it); at 13973.0 s, the feet at (-105.4, 47.8, -25.3) in the column 4.7 over its foot, defend cut the
// walk for an angry enderman 2.5 off, standing 2.7 below on a netherrack step. Two things held sneak from that tick on, and the bot
// clung to the vines (y fixed at 47.7 for 1.65 s, two blows taken, the second one's push off the column):
//   the climb hold (vines.ts climbControl, 19f4's 78: a walk stopped mid-climb holds on with sneak until the next move), armed by
//   the walk in the column, held at once as the walk stopped;
//   the enderman fight's narrow footing (endermanFight.ts narrowFootingAt: "at an edge: no floor under the middle", the plants no
//   floor), read once at the fight's start: the fight "stood" (10l: no step at all, sneak held), and stood on after the push threw
//   the bot 4.7 down onto the floor: three more blows there with the bot crouched and still, no blow of its own in the defend's 6 s.
// The owner's word (2026-12-06): in the Nether, and generally on the ground, vine movement does not apply, holding sneak there makes
// no sense; above all in enderman fights he leaves the vines, which block and get in the way, rather than staying in them.
//
// Here, behind vineFightKnobs:
//   hold     the climb hold holds no sneak (and lets go of its own) while a melee fight's reaction steers the bot in the Nether
//            (FIGHT_REACTIONS), nor in an enderman fight anywhere (markVineFight, with `leave`), where the slide down the column
//            ends safe (slideDown: on a floor, or a free fall of SAFE_FALL at most after the column's last plant, no lava or fire
//            there): in a column of climb plants with sneak let go the body slides at the game's 0.15 a tick and the game counts no
//            fall while it does. Over a drop (weeping vines hanging from a ceiling, a vine down a cliff) the hold holds as before.
//   footing  the enderman fight's footing (endermanFight.ts fightFooting) read where the slide lets the body down (vineFooting):
//            the plants are no narrow footing. A body over a drop the slide does not end safe in is read where it is, as before.
//            The fight's alone: the hunt's and the stare watch's narrowFooting are as they were.
//   leave    an enderman fight (defend, the hunt, mc.attack's, the low-health fight on: endermanFight.ts fightEnderman; fight_close
//            at hand: shield.ts fightWithShield) that begins with the body in or on climb plants gets out of them first
//            (leaveTheVines): hanging, every key and sneak let go and the slide down to the column's foot, the shield up toward the
//            enderman meanwhile; then, the feet or the head still in a plant on the ground, a step on foot to the nearest stand with
//            no plant in the feet's and the head's cells (no block placed or dug). Then the fight as before.
//   shieldStep  that step by the movement keys facing the enderman with the shield up (stepFacing); off: the plugin's walk with
//            the shield lowered.
// Only the climb plants (vines.ts climbPlants: the vine and 16w's six); the ladder keeps 19f4's care. Off: the line (4cf14b9f).
// VINE21D_KNOBS=off starts a process with all four off.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { sleep, type ActionContext } from "./context";
import { reactingOf } from "./reacting";

const OFF = (process.env.VINE21D_KNOBS ?? "on").trim().toLowerCase() === "off";

export const vineFightKnobs = {
  /** 21d: the climb hold (vines.ts climbControl) holds no sneak in a melee fight's reaction in the Nether, nor in an enderman fight, where the slide ends safe. */
  hold: !OFF,
  /** 21d: the enderman fight's footing (endermanFight.ts fightFooting) read where the slide in the plants lets the body down. */
  footing: !OFF,
  /** 21d: an enderman fight that begins in or on climb plants gets out of them first (leaveTheVines). */
  leave: !OFF,
  /**
   * 21d: the step out of the plants by keys, facing the enderman with the shield up (stepFacing), where there is one and a shield
   * in the off hand; off: the plugin's step with the shield lowered, after which the fight raised it again and the server blocks
   * only from its fifth tick up (the drill's `walk`: a blow at the step's end in 5 of 6 reps off, 1 of 6 on).
   */
  shieldStep: !OFF
};

/** The melee fights of the reflexes (reflexes.ts takeOver names) in which the climb hold lets go in the Nether. */
export const FIGHT_REACTIONS: ReadonlySet<string> = new Set(["defend", "fight_close", "answer_hit", "hit_back", "endermen", "fight_shooters", "fight_witch", "fight_cubes", "guard"]);

/** A free fall of this much after the column's last plant hurts nothing (fallBreak.ts SAFE_FALL). */
export const SAFE_FALL = 3;
/** The slide's look down the column goes this far at most. */
const SLIDE_LOOK = 48;
/** The game's slide in a climbable: 0.15 a tick. */
const SLIDE_PER_TICK = 0.15;
/** The step out of the plants on foot is this long at most. */
const STEP_MS = 2500;

type Look = (p: Vec3) => { name?: string; boundingBox?: string } | null;
const BURNING = new Set(["lava", "fire", "soul_fire"]);
const HOT_FLOOR = new Set(["magma_block", "campfire", "soul_campfire", "lava"]);

export interface Slide {
  /** The feet's cell where the body comes to stand (on a floor, or in water). */
  landing: Vec3;
  /** The blocks slid and fallen from the feet down to the landing. */
  down: number;
  /** The free fall after the column's last plant (0: the plants reach the landing). */
  fall: number;
  safe: boolean;
  why: string;
}

/**
 * 21d (pure): the body's way down with every key and sneak let go from `pos`, its feet in a climb plant or just over one: down the
 * column at the game's slide, then a free fall from the column's last plant to the first floor (a block that is no plant) or water.
 * Safe: the free fall SAFE_FALL at most, no lava or fire in the way or at the landing, no hot floor. Null: the feet neither in a
 * plant nor just over one (not in a column), or the column's cells unknown.
 */
export function slideDown(look: Look, pos: Vec3Like, isPlant: (name: string | undefined) => boolean): Slide | null {
  const x = Math.floor(pos.x);
  const z = Math.floor(pos.z);
  const top = Math.floor(pos.y);
  const feet = look(new Vec3(x, top, z));
  const under = look(new Vec3(x, top - 1, z));
  if (!feet || (!isPlant(feet.name) && !(isPlant(under?.name) && under?.boundingBox !== "block"))) return null;
  let lowestPlant: number | null = null;
  for (let y = top; y > top - SLIDE_LOOK; y--) {
    const cell = look(new Vec3(x, y, z));
    if (!cell) return null;
    if (BURNING.has(cell.name ?? "")) return { landing: new Vec3(x, y, z), down: pos.y - y, fall: lowestPlant === null ? 0 : lowestPlant - y, safe: false, why: `${cell.name} at (${x}, ${y}, ${z})` };
    if (isPlant(cell.name)) lowestPlant = y;
    const fall = lowestPlant === null ? 0 : Math.max(0, lowestPlant - y);
    if (cell.name === "water") return { landing: new Vec3(x, y, z), down: pos.y - y, fall, safe: true, why: `water at (${x}, ${y}, ${z})` };
    const below = look(new Vec3(x, y - 1, z));
    if (!below) return null;
    if (below.boundingBox === "block" && !isPlant(below.name)) {
      const hot = HOT_FLOOR.has(below.name ?? "");
      const safe = fall <= SAFE_FALL && !hot;
      const why = hot ? `${below.name} under the landing` : fall > SAFE_FALL ? `a fall of ${fall} after the plants` : fall > 0 ? `a fall of ${fall} after the plants onto ${below.name}` : `the column's foot on ${below.name}`;
      return { landing: new Vec3(x, y, z), down: pos.y - y, fall, safe, why };
    }
  }
  return { landing: new Vec3(x, top - SLIDE_LOOK, z), down: SLIDE_LOOK, fall: SLIDE_LOOK, safe: false, why: `no floor within ${SLIDE_LOOK}` };
}

/**
 * 21d (pure): where the body is held by climb plants: "hanging" off the ground with its feet in a plant (or just over a column's top
 * with no floor), "standing" on the ground with its feet's or its head's cell a plant; null: no plant holds it.
 */
export function vineHold(look: Look, pos: Vec3Like, onGround: boolean, isPlant: (name: string | undefined) => boolean): "hanging" | "standing" | null {
  const x = Math.floor(pos.x);
  const y = Math.floor(pos.y);
  const z = Math.floor(pos.z);
  const feet = look(new Vec3(x, y, z));
  if (!onGround) {
    const under = look(new Vec3(x, y - 1, z));
    return isPlant(feet?.name) || (isPlant(under?.name) && under?.boundingBox !== "block" && feet?.boundingBox !== "block") ? "hanging" : null;
  }
  return isPlant(feet?.name) || isPlant(look(new Vec3(x, y + 1, z))?.name) ? "standing" : null;
}

/**
 * 21d (pure, `footing`): the place the enderman fight reads its footing at for a body hanging in climb plants: where the slide
 * lets it down (the landing's floor, at the body's x and z), when the slide ends safe; null otherwise (the body's own place).
 */
export function vineFooting(look: Look, pos: Vec3Like, onGround: boolean, isPlant: (name: string | undefined) => boolean): Vec3 | null {
  if (vineHold(look, pos, onGround, isPlant) !== "hanging") return null;
  const slide = slideDown(look, pos, isPlant);
  return slide?.safe ? new Vec3(pos.x, slide.landing.y, pos.z) : null;
}

/**
 * 21d (pure): the stand a step out of the plants goes to, from the feet's cell `feet`: of the eight cells round it, level, one up or
 * one down, the nearest to `pos` whose feet's and head's cells hold no block, no plant and no liquid, with a floor under it that
 * is no plant, no hot floor, and no lava beside its feet; null when none.
 */
export function vineFreeStand(look: Look, pos: Vec3Like, isPlant: (name: string | undefined) => boolean): Vec3 | null {
  const feet = new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
  const open = (p: Vec3): boolean => {
    const b = look(p);
    return !!b && b.boundingBox !== "block" && !isPlant(b.name) && b.name !== "water" && !BURNING.has(b.name ?? "");
  };
  let best: Vec3 | null = null;
  let bestD = Infinity;
  for (const dy of [0, 1, -1]) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0) continue;
        const c = feet.offset(dx, dy, dz);
        const floor = look(c.offset(0, -1, 0));
        if (!floor || floor.boundingBox !== "block" || isPlant(floor.name) || HOT_FLOOR.has(floor.name ?? "")) continue;
        if (!open(c) || !open(c.offset(0, 1, 0))) continue;
        // A step up needs the head's room over the feet's cell too; a diagonal the two cells beside it open at the feet.
        if (dy === 1 && look(feet.offset(0, 2, 0))?.boundingBox === "block") continue;
        if (dx !== 0 && dz !== 0 && look(feet.offset(dx, Math.max(0, dy), 0))?.boundingBox === "block" && look(feet.offset(0, Math.max(0, dy), dz))?.boundingBox === "block") continue;
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ax, az]) => look(c.offset(ax, 0, az))?.name === "lava" || look(c.offset(ax, -1, az))?.name === "lava")) continue;
        const d = Math.hypot(c.x + 0.5 - pos.x, c.z + 0.5 - pos.z) + Math.abs(dy) * 0.5;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
    }
  }
  return best;
}

/** 21d: the enderman fights under way (markVineFight), by bot. */
const fights = new WeakMap<Bot, number>();

/** 21d (`leave`): an enderman fight begins: the climb hold yields in it (where the slide ends safe). Returns its end. */
export function markVineFight(bot: Bot): () => void {
  fights.set(bot, (fights.get(bot) ?? 0) + 1);
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    const n = (fights.get(bot) ?? 1) - 1;
    if (n > 0) fights.set(bot, n);
    else fights.delete(bot);
  };
}

/**
 * 21d (pure): whether the climb hold yields to a fight: `hold` with a melee fight's reaction steering in the Nether, or `leave` with
 * an enderman fight under way anywhere. The slide's safety is the caller's (holdYields).
 */
export function fightWantsNoHold(reacting: string | null, dimension: string, enderFight: boolean, knobs: { hold: boolean; leave: boolean } = vineFightKnobs): boolean {
  if (knobs.leave && enderFight) return true;
  return knobs.hold && dimension === "the_nether" && reacting !== null && FIGHT_REACTIONS.has(reacting);
}

/**
 * 21d: the climb hold's question (vines.ts climbControl, each tick it would hold): whether it yields to a fight now. Yes when a fight
 * wants no hold (fightWantsNoHold) and the body's slide down the plants from where it is ends safe (slideDown).
 */
export function holdYields(bot: Bot, isPlant: (name: string | undefined) => boolean): boolean {
  if (!vineFightKnobs.hold && !vineFightKnobs.leave) return false;
  if (!bot.entity) return false;
  if (!fightWantsNoHold(reactingOf(bot), normalizeDimension(bot.game?.dimension), (fights.get(bot) ?? 0) > 0)) return false;
  return slideDown((p) => bot.blockAt(p), bot.entity.position, isPlant)?.safe === true;
}

/** Movements of the walk with nothing placed or dug (as blastFloor.ts onFootMovements, and no digging). */
function onFootOnly<M extends object>(usual: M): M {
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as M, usual);
  const rules = m as unknown as { scafoldingBlocks: number[]; allow1by1towers: boolean; canDig: boolean };
  rules.scafoldingBlocks = [];
  rules.allow1by1towers = false;
  rules.canDig = false;
  return m;
}

function tell(bot: Bot, what: string): void {
  try {
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("vine_fight", what);
  } catch {
    // the trace's trouble only
  }
}

/** The movement keys for a step along the unit `dx, dz` with the bot facing `yaw` (as cubeFight.ts keysFor: 0 north, forward (-sin, -cos)). */
export function stepKeys(yaw: number, dx: number, dz: number): { forward: boolean; back: boolean; left: boolean; right: boolean } {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const ahead = dx * fx + dz * fz;
  const right = dx * -fz + dz * fx;
  return { forward: ahead > 0.38, back: ahead < -0.38, right: right > 0.38, left: right < -0.38 };
}

/**
 * 21d (`shieldStep`): the step to `stand` by the movement keys, the look on the enderman's feet and the shield up the whole way (a
 * raised shield walks at a fifth of the pace: the step out of a column is about a block), a jump for a stand one up; until the
 * body stands out of the plants, is within 0.15 of the stand's middle, or STEP_MS. Every key let go at its end.
 */
async function stepFacing(ctx: ActionContext, stand: Vec3, mobId: number, look: Look, isPlant: (name: string | undefined) => boolean): Promise<void> {
  const { bot } = ctx;
  const target = new Vec3(stand.x + 0.5, stand.y, stand.z + 0.5);
  const deadline = Date.now() + STEP_MS;
  try {
    while (Date.now() < deadline) {
      const e = bot.entity;
      if (e.onGround && vineHold(look, e.position, true, isPlant) === null) break;
      const mob = bot.entities[mobId];
      if (mob?.position) await bot.lookAt(mob.position.offset(0, 0.3, 0), true);
      if (!bot.usingHeldItem) bot.activateItem(true);
      const dx = target.x - e.position.x;
      const dz = target.z - e.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.15) break;
      const keys = stepKeys(e.yaw, dx / d, dz / d);
      for (const k of ["forward", "back", "left", "right"] as const) if (bot.getControlState(k) !== keys[k]) bot.setControlState(k, keys[k]);
      const up = stand.y > Math.floor(e.position.y + 1e-6) && e.onGround;
      if (bot.getControlState("jump") !== up) bot.setControlState("jump", up);
      await sleep(ctx, 50);
    }
  } finally {
    for (const k of ["forward", "back", "left", "right", "jump"] as const) bot.setControlState(k, false);
  }
}

const at = (p: Vec3Like): string => `(${Math.round(p.x * 10) / 10}, ${Math.round(p.y * 10) / 10}, ${Math.round(p.z * 10) / 10})`;

/**
 * 21d (`leave`): an enderman fight's first move with the body in or on climb plants: out of them. Hanging (vineHold) where the slide
 * ends safe: every movement key and sneak let go (the climb hold yields in the fight: markVineFight is the caller's), the shield up
 * toward the enderman (`mobId`) while it slides, until the body stands or is in water (the slide's own time and a second at most).
 * Then, standing with the feet's or the head's cell a plant: a step on foot to vineFreeStand (the plugin's walk with nothing placed
 * or dug, STEP_MS at most). What it did in words ("" when the body was in no plant, or the knob is off).
 */
export async function leaveTheVines(ctx: ActionContext, plants: readonly string[], mobId?: number): Promise<string> {
  const { bot } = ctx;
  if (!vineFightKnobs.leave || !bot.entity) return "";
  const isPlant = (name: string | undefined): boolean => name !== undefined && plants.includes(name);
  const look: Look = (p) => bot.blockAt(p);
  const hold = vineHold(look, bot.entity.position, bot.entity.onGround, isPlant);
  if (!hold) return "";
  const said: string[] = [];
  if (hold === "hanging") {
    const slide = slideDown(look, bot.entity.position, isPlant);
    if (!slide?.safe) {
      const text = `in the ${bot.blockAt(bot.entity.position.floored())?.name ?? "plants"} at ${at(bot.entity.position)}: held on, the slide down not safe (${slide?.why ?? "unknown"})`;
      tell(bot, text);
      return text;
    }
    const from = bot.entity.position.clone();
    for (const key of ["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const) bot.setControlState(key, false);
    bot.pathfinder?.setGoal(null);
    const offhand = bot.inventory.slots[45]?.name === "shield";
    const deadline = Date.now() + (slide.down / SLIDE_PER_TICK) * 50 + 1000;
    while (Date.now() < deadline) {
      const e = bot.entity as typeof bot.entity & { isInWater?: boolean };
      if (e.onGround || e.isInWater) break;
      // The climb hold yields to the fight; sneak written by another (a guard) let go again while it slides.
      if (bot.getControlState("sneak")) bot.setControlState("sneak", false);
      const mob = mobId !== undefined ? bot.entities[mobId] : undefined;
      if (mob?.position) {
        await bot.lookAt(mob.position.offset(0, 0.3, 0), true);
        if (offhand && !bot.usingHeldItem) bot.activateItem(true);
      }
      await sleep(ctx, 50);
    }
    said.push(`slid ${Math.round((from.y - bot.entity.position.y) * 10) / 10} down the ${bot.blockAt(from.floored())?.name ?? "plants"} from ${at(from)} to ${at(bot.entity.position)}`);
  }
  if (vineHold(look, bot.entity.position, bot.entity.onGround, isPlant) === "standing") {
    const stand = vineFreeStand(look, bot.entity.position, isPlant);
    const facing = vineFightKnobs.shieldStep && mobId !== undefined && bot.entities[mobId]?.position !== undefined && bot.inventory.slots[45]?.name === "shield";
    if (!stand) said.push("no stand without plants beside");
    else if (facing) {
      await stepFacing(ctx, stand, mobId as number, look, isPlant);
      const out = vineHold(look, bot.entity.position, bot.entity.onGround, isPlant) === null;
      said.push(out ? `stepped out of them facing it, the shield up, to ${at(bot.entity.position)}` : `the step to (${stand.x}, ${stand.y}, ${stand.z}) did not get out of them`);
    } else if (bot.pathfinder) {
      const usual = bot.pathfinder.movements;
      const using = bot.usingHeldItem;
      // A step on foot goes at a fifth of the pace under a raised shield: lowered for it, the fight raises it again.
      if (using) bot.deactivateItem();
      bot.pathfinder.setMovements(onFootOnly(usual));
      bot.pathfinder.setGoal(new goals.GoalBlock(stand.x, stand.y, stand.z));
      const deadline = Date.now() + STEP_MS;
      try {
        while (Date.now() < deadline) {
          const e = bot.entity;
          if (e.onGround && vineHold(look, e.position, true, isPlant) === null) break;
          if (!bot.pathfinder.isMoving() && e.position.floored().equals(stand)) break;
          await sleep(ctx, 50);
        }
      } finally {
        bot.pathfinder.setGoal(null);
        bot.pathfinder.setMovements(usual);
      }
      const out = vineHold(look, bot.entity.position, bot.entity.onGround, isPlant) === null;
      said.push(out ? `stepped out of them to ${at(bot.entity.position)}` : `the step to (${stand.x}, ${stand.y}, ${stand.z}) did not get out of them`);
    }
  }
  const text = `out of the vines first: ${said.join("; ")}`;
  tell(bot, text);
  return text;
}
