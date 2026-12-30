// Round mode2 (docs/phases/mode2.md): mc.sneakTo, a walk a program can make with the sneak key held: the first skill that is
// a task mode's (the deep dark's; told to the model in packs/deep_dark.md, in no other task's reference).
// The case: the first runs of the deep dark's scenarios (mode1, mode1b). A plain walk into an ancient city drew three of the
// four warnings of its sculk shriekers in every run of the fixed program; the working model, told so by the mode's pack, took
// careful short walks, was warned at the first shrieker 47 blocks in and gave the task up in its own words: "I had no
// sneaking or silent route". A sculk sensor hears a step within 8 blocks and wakes the shriekers within 8 of it; a sneaking
// step and a sneaking landing are no vibration (16f measured it at a warden's own hearing). The body sneaks in two reactions
// of its own (16f's deepDarkWalk.ts); no program could.
// The walk: the plugin's way with 16f's quiet movements (no sprint, no parkour jump, nothing dug, no block placed) and no
// step down of more than one block, the sneak key pressed on every physics tick. The game's sneak holds the feet at an
// edge: 16f's two reactions let the key go there for the step down, and the round's first measure heard that step (one
// click of the sensor, one warning, with the key held on 98 in 100 ticks). So at a step down the walk jumps off the edge
// with the key held: in the air nothing holds the feet, and the landing is a sneaking one. It steps on no sculk sensor
// and no sculk shrieker. At about 1.3 blocks a second.
// No diagonal step past a corner: the plugin plans a diagonal when one of the two cells beside it is free, and a walking
// body gets past a wall on one side and a hole on the other by a jump. A sneaking one is held by the hole's edge: in the
// round's first walks in a real city mc.sneakTo stood 15 blocks in, on the wool walkway at such a corner, until "no
// progress for 12 s". So a diagonal is a sneaking walk's only with both cells beside it free and floored (diagonalOpen).
// The key is the walk's own, and the body stays crouched after it. In a real city the round's walk was warned each time
// where its first leg stopped, with every one of its moves made under the key. What the packets and the sensors' own
// particles showed, and the arena then measured: while a sneaking body moves through the air (a step up, the walk's own
// jump off an edge) the game goes on counting its way toward a walked step, and makes that step, at once and where the
// body stands, with the first movement or look packet that reaches it with the key up. The plugin lets every key go at
// each stop and each new path, the walk code at each end, for a tick each time, and the body's smoothed look sends its
// own packets in between: a step saved up sounded there. Six sneaking jumps and the key let go at rest: one click of a
// sensor 5 blocks off; the same jumps out of a sensor's reach, the key up for one tick there, then a sneaking walk to
// 4 blocks from it and the key let go: none. So (1) from the walk's first tick nothing lets the key go but standUp
// (holdCrouch: every other writer's "sneak off" is passed over); (2) a step saved up is spent on the way, the key up
// for one tick with a move behind it, where no sculk sensor is within its reach and the floor goes on level; (3) the
// body stays crouched when the walk is over, until a program's call that needs it upright (calls.ts's gate: any but
// CROUCH_KEEPS), a reaction of the body, a death or CROUCH_MAX_MS; and the walk's result says whether standing up
// where it ended may be heard (a step still saved, a sensor or a warden in reach).
// A chest looked into crouched. A crouching player's click on a chest opens nothing while a hand holds something (the
// shield, the sword), so the storage calls stood the body up first, and at a real city's chest that was heard every time
// (four warnings in four visits, where the round's first walk, which had lost its saved step somewhere on the way, drew
// none in three): the saved step sounded as the body stood up, the lid after it. So with the chest in reach and in sight
// (the storage call then walks nowhere) the body stays crouched and the click alone goes out with the key up: the key's
// two packets round the click's, no move or look between them, which is what a player does who lets the key go for the
// click while standing still. The step stays saved; the lid sounds as it does for anyone (CROUCH_CLICKS, the knob click).
// What it does not do: it opens no door and digs nothing a sensor would hear in its way; with no such way it fails as
// "unreachable" and the program decides. The body's reactions cut it as they cut every call.
// Round mode11 (docs/phases/mode11.md; the owner's word of 2026-12-28 after five runs for a city's chests, one of them
// passed: a step up, a step down and a ladder are no way lost for a sneaking player, and wool is set unheard):
//   steps    a step up the plugin stands before is a program's walk's own too, as pass1's walk took it (stepsUp);
//   ladders  the sneak key holds a body in a climbable (the game's rule), and nothing let it go: a run hung on a ladder two
//            blocks over its foot until its time was up. Where the way leads straight down a climb cell the key goes up, the
//            body slides as a player's does, and the key is down again at the foot (slidesDown). A slide is heard (its first
//            measure: one click, one warning at a sensor 4 off; the game makes a step of every 1.7 blocks of a climb, and
//            with the key up a sensor hears it). So a ladder down that a sensor with a shrieker behind it hears is no way
//            at first; with no other, wool tried too, it is taken while its warning is not the last before a warden's;
//   wool     with no way as it is and wool carried, the way is planned once more with wool as its block for steps and
//            bridges (a sensor hears no wool set, mode2's "setWool"), WOOL_KEPT of it kept for a chest's shield;
//   digs     in the same second plan its digs too where no sculk sensor hears them (pass1's rule, the sensors about the
//            body and about the place): at the tests' seed's city D a chest lies in the rock beside a cave, and no walk
//            without a dig ends within reach of it (23,718 cells searched). Not with a warden about: it hears a dig.
// The body's own short walks (the sand trap's, a chest's stands: `inner.asIs`) take the way as it is or none.
// Knobs: sneakKnobs.sneak (off: the same way walked, the server test's line), sneakKnobs.offSculk, sneakKnobs.corners,
// sneakKnobs.keyHeld (off: the key pressed on each tick and let go at the walk's end), sneakKnobs.spend, sneakKnobs.click;
// mode11's sneakKnobs.programSteps, .ladders, .wool and .digs (MODE11=off starts a process with all of them off).
import type { Bot } from "mineflayer";
import { goals, type Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { setCallGate } from "./calls";
import { CALIBRATED_BLOCKS, HEARS_BLOCKS, whoHears, type Cell } from "./chestShieldPlan";
import { type ActionContext } from "./context";
import { canSummonAt, warningLevel } from "./deepDark";
import { diagonalOpen, quietMovements, type CellSaid } from "./deepDarkWalk";
import { ActionError } from "./errors";
import { FORBIDDEN, REACH, runGoal } from "./nav";
import { LAST_WARNING, quietChests } from "./taskMode";
import { blockSight, eyesOf } from "./vanilla";
import { descentColumns } from "./vines";

/** mode11's knobs start on; MODE11=off is the line of all of them. */
const MODE11 = (process.env.MODE11 ?? "on").trim().toLowerCase() !== "off";

export const sneakKnobs = {
  /** The sneak key held on the way. Off: the same way, walked (the line a server test measures against). */
  sneak: true,
  /** No step onto a sculk sensor or a sculk shrieker. */
  offSculk: true,
  /** No diagonal step with a wall or a hole in a cell beside it. Off: the plugin's diagonals (the line of the corner's test). */
  corners: true,
  /**
   * The key is the walk's own: nothing lets it go on the way (the plugin lets every key go at each stop and new path),
   * and the body stays crouched after the walk until something needs it upright. Off: the round's first walk, the key
   * pressed on each tick and let go at the walk's end.
   */
  keyHeld: true,
  /** A step the game saved up is spent on the way where no sculk sensor is in reach. Off: carried to the walk's end. */
  spend: true,
  /** A chest in reach is looked into crouched, the key up for the click alone. Off: the storage calls stand the body up. */
  click: true,
  /** pass1's walk: a step up the plugin stands before is the walk's own (stepsUp). Off: it stands there (PASS1_STEP=off). */
  stepUp: process.env.PASS1_STEP !== "off",
  /** mode11: a program's mc.sneakTo takes the step up the plugin stands before itself too. Off: pass1's walk alone does. */
  programSteps: MODE11,
  /** mode11: the key goes up where the way leads straight down a ladder or a climb plant. Off: the key holds the body there. */
  ladders: MODE11,
  /** mode11: with no way as it is, wool carried is the way's block for steps and bridges. Off: "unreachable". */
  wool: MODE11,
  /** mode11: with no way as it is, the way's digs where no sculk sensor hears them. Off: "unreachable". */
  digs: MODE11,
  /** mode11: a forward held against the plugin's back key while it builds is let go. Off: the two hold the body still. */
  letGo: MODE11
};

/** The blocks a sneaking walk does not step on: they answer a body on them, sneaking or not. */
export const NO_STEP_ON: ReadonlySet<string> = new Set(["sculk_shrieker", "sculk_sensor", "calibrated_sculk_sensor"]);

/** What hears a step: a sculk sensor within 8 blocks (a shrieker hears nothing itself; a warden hears 16). */
export const HEARS: ReadonlySet<string> = new Set(["sculk_sensor", "calibrated_sculk_sensor"]);
/** The cube round the feet's cell a sensor's reach lies in. */
export const HEARD_WITHIN = 9;
/** A warden this near hears the step a stand-up sounds. */
export const WARDEN_HEARS_WITHIN = 20;
/** No floor to walk a tick on with the key up. */
const NO_FLOOR: ReadonlySet<string> = new Set(["air", "cave_air", "void_air", "water", "lava", "fire", "soul_fire", "powder_snow"]);
/** How often the walk looks whether a saved step can be spent, in ticks. */
export const SPEND_EVERY_TICKS = 5;
/** pass1: the sculk sensors a digging sneak walk keeps its digs and blocks from are read this far round the body, this often. */
export const SENSORS_WITHIN = 48;
export const SENSORS_EVERY_TICKS = 40;
/** A crouch nothing ended ends by itself after this long. */
export const CROUCH_MAX_MS = 180000;
/**
 * The calls of a program that leave the body crouched: the looks (they move nothing), and what a crouching player does
 * as well as a standing one. Every other call stands the body up first.
 */
export const CROUCH_KEEPS: ReadonlySet<string> = new Set([
  "observe",
  "inventory",
  "findBlocks",
  "blockAt",
  "nearbyEntities",
  "recipes",
  "toolsFor",
  "nearestLand",
  "sneakTo",
  "place",
  "equip",
  "eat",
  "wait",
  "chat",
  "whisper",
  // mode3 (sandTrap.ts): the call checks its kit and its shrieker's ground first and stands the body up itself when it
  // begins. Stood up by the gate, each refusal in a city sounded the step the crouch had saved: three refusals, three warnings.
  "buryWarden"
]);
/**
 * The storage calls: with their chest in reach and in sight they leave the body crouched too, their click sent with the
 * key up (see the header); with a walk to the chest before them they stand it up as every other call does.
 */
export const CROUCH_CLICKS: ReadonlySet<string> = new Set(["chestContents", "withdraw", "deposit"]);

/** The time a sneaking walk gets with none named: a block takes about 0.8 s. */
export const SNEAK_MS = 120000;
/** A sneaking block's time, for the default by the way's length. */
export const SNEAK_MS_PER_BLOCK = 1100;

export interface SneakOptions {
  /** How close is close enough, in blocks. Default 1. */
  range?: number;
  timeoutMs?: number;
}

export interface SneakResult {
  position: Vec3Like;
  /** Remaining distance to the target. */
  distance: number;
  seconds: number;
  /** The share of the way's physics ticks with the sneak key held. */
  sneaking: number;
  /**
   * What standing up from here costs: "quiet", or "heard": a step the game saved up in the walk's jumps sounds when the
   * body stands up, and a sculk sensor (or a warden) is in reach of it here.
   */
  standUp: "quiet" | "heard";
  /** mode11: with no way as it was, the wool set for steps and bridges of the way walked. */
  woolSet?: number;
  /** mode11: the only way led down a ladder in a sculk sensor's hearing: a warning. */
  ladderHeard?: true;
}

/**
 * Whether a body in `cell` stands on one of NO_STEP_ON: the block is in its feet's cell (they are half a block high) or the
 * one under it. Pure.
 */
export function onSculk(nameAt: (x: number, y: number, z: number) => string | null, cell: Vec3Like): boolean {
  const here = nameAt(cell.x, cell.y, cell.z);
  if (here && NO_STEP_ON.has(here)) return true;
  const under = nameAt(cell.x, cell.y - 1, cell.z);
  return !!under && NO_STEP_ON.has(under);
}

/** The time a sneaking walk of `blocks` gets when the program named none. Pure. */
export function sneakTime(blocks: number, asked?: number): number {
  if (typeof asked === "number" && asked > 0) return asked;
  return Math.max(SNEAK_MS, Math.round(blocks * SNEAK_MS_PER_BLOCK * 2));
}

/**
 * How near the way's next point the feet are when it is the step's turn: the plugin takes a step down across a corner
 * too (1.41 from the middle of the block before it; the third try reckoned with straight steps only), and it turns to
 * the next point a little before the middle.
 */
export const EDGE_WITHIN = 1.75;
/** At a step down the walk sneaks on to the edge, where the game holds the feet: still for this many ticks, it jumps. */
export const EDGE_STILL_TICKS = 3;
/** Less than this across in a tick is still (the speed is no measure: pressed against the edge it stays above zero). */
export const EDGE_STILL_MOVE = 0.003;
/** After the walk forward is let go and the body comes to rest under the key for this long (see sneakTo's end). */
export const REST_MS = 200;

/**
 * Whether the body stands at a step down this tick: on the ground, the way's next point lower and beside it (the game's
 * sneak keeps the feet on the edge: the walk jumps off). `next` is the plugin's point, the middle of a block's top (not
 * a cell: the second try added half a block to it and never found the body at an edge). Pure.
 */
export function stepsDown(feet: Vec3Like, onGround: boolean, next: Vec3Like | undefined): boolean {
  return !!next && onGround && next.y < feet.y - 0.5 && Math.hypot(next.x - feet.x, next.z - feet.z) < EDGE_WITHIN;
}

/** The plugin stood before a step up for this many ticks with no key but the sneak's: the step is the walk's (stepsUp). */
export const UP_STILL_TICKS = 8;
/**
 * A step up is beside the feet within this (to the middle of the block stepped onto): a diagonal one is 1.41 from a
 * cell's middle, and the body stands up to half a block off its own. The round's run 7 stood 1.80 from a diagonal step.
 */
export const UP_WITHIN = 2.2;
/** The jump of a step up is pressed from this near, or where the body stands against the step. */
export const UP_JUMP_WITHIN = 1.25;

/**
 * pass1 (docs/phases/pass1.md): whether the body stands before a step up this tick: on the ground, the way's next point
 * higher and beside it. The plugin's look ahead walks with the keys as they are and reckons a jump for 20 ticks: with the
 * sneak key down the jump falls short of the next block's middle there, the plugin lets go of forward and the body
 * stands (the round's runs 4 and 5: all of the city crossed unheard, then "no progress for 12 s" on the cave's steps
 * beyond it, only the sneak key held). In the game a crouching body jumps up a block it walks against. Pure.
 */
export function stepsUp(feet: Vec3Like, onGround: boolean, next: Vec3Like | undefined): boolean {
  return !!next && onGround && next.y > feet.y + 0.5 && next.y < feet.y + 1.5 && Math.hypot(next.x - feet.x, next.z - feet.z) < UP_WITHIN;
}

/** The plugin's maxDropDown of a sneaking walk: from the feet to the block landed on, so one block down. */
export const SNEAK_DROP = 2;

/** mode11: the step off a climbable onto a landing beside it waits until the landing is this far under the feet at most (vines.ts's own rule). */
const SLIDE_SAFE_DROP = 3;

/**
 * mode11: whether a body hanging in a climbable under the sneak key has to slide on this tick (pure): its feet are in a
 * climb cell (`climb`), on no ground, and the way's next point lies straight under it, or beside it and more than a safe
 * fall lower. The key holds the body in such a cell, as the game's does; it goes up for the slide alone.
 */
export function slidesDown(feet: Vec3Like, onGround: boolean, climb: boolean, next: Vec3Like | undefined): boolean {
  if (!next || onGround || !climb || next.y > feet.y - 0.01) return false;
  if (Math.floor(next.x) === Math.floor(feet.x) && Math.floor(next.z) === Math.floor(feet.z)) return true;
  return feet.y - next.y > SLIDE_SAFE_DROP;
}

/**
 * mode11: whether a sound made in a cell is heard by a sculk sensor with a shrieker in its reach that can call a warden,
 * nothing of wool in the lines (chestShieldPlan.ts whoHears). Asked cell by cell, each once: ladders are few.
 */
export function heardWithShrieker(bot: Bot): (cell: Cell) => boolean {
  const known = new Map<string, boolean>();
  const ids = [...HEARS].map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => typeof id === "number");
  const shrieker = bot.registry.blocksByName.sculk_shrieker?.id;
  return (cell) => {
    const k = `${cell.x},${cell.y},${cell.z}`;
    let heard = known.get(k);
    if (heard === undefined) {
      const at = new Vec3(cell.x, cell.y, cell.z);
      const sensors = ids.length === 0 || shrieker === undefined ? [] : bot.findBlocks({ matching: ids, point: at, maxDistance: CALIBRATED_BLOCKS + 1, count: 64 }).map((p) => ({ x: p.x, y: p.y, z: p.z, reach: bot.blockAt(p)?.name === "calibrated_sculk_sensor" ? CALIBRATED_BLOCKS : HEARS_BLOCKS }));
      const shriekers = sensors.length === 0 ? [] : bot.findBlocks({ matching: shrieker as number, point: at, maxDistance: CALIBRATED_BLOCKS + HEARS_BLOCKS + 1, count: 64 }).filter((p) => canSummonAt(bot, p) !== false);
      heard = whoHears([cell], sensors, shriekers, (c) => isWool(bot.blockAt(new Vec3(c.x, c.y, c.z))?.name ?? "")).length > 0;
      known.set(k, heard);
    }
    return heard;
  };
}

/** mode11: the movements with no step straight down a climbable into a cell `heard` names; `met` is told of each one left out. */
export function noLoudLadders(m: Movements, climbs: (x: number, y: number, z: number) => boolean, heard: (cell: Cell) => boolean, met: () => void): Movements {
  type Self = { getNeighbors(node: Cell): Cell[] };
  const before = (m as unknown as Self).getNeighbors;
  (m as unknown as Self).getNeighbors = function (this: Self, node: Cell): Cell[] {
    return before.call(this, node).filter((n) => {
      if (n.x !== node.x || n.z !== node.z || n.y >= node.y || !(climbs(n.x, n.y, n.z) || climbs(node.x, node.y, node.z))) return true;
      if (!heard({ x: n.x, y: n.y, z: n.z })) return true;
      met();
      return false;
    });
  };
  return m;
}

/** mode11: wool the walk leaves in the inventory when it builds its way of it: a chest's shield needs some (chestShield.ts). */
export const WOOL_KEPT = 12;
/** mode11: what a block of wool set costs the way's plan, in blocks walked: a way round is taken before a bridge. */
export const WOOL_COST = 6;
/**
 * mode11: how much stronger the second plan pulls toward its goal. With wool and digs nearly every cell is a way, and the
 * plugin's search looked at all the cheap ones first. Measured at three chests of real cities, pulled once and twice:
 * 979 and 52 ms, 3758 and 792, 189 and 19; the ways 5 and 7 in 100 dearer and the same.
 */
export const BUILT_PULL = 2;
/** The wool a player carries: any colour, and no carpet. */
export const isWool = (name: string): boolean => name.endsWith("_wool");

/** mode11: the wool items carried, by name, the most of one colour first. */
export function woolCarried(bot: Bot): Array<{ name: string; type: number; count: number }> {
  const all = new Map<string, { name: string; type: number; count: number }>();
  for (const item of bot.inventory.items()) {
    if (!isWool(item.name)) continue;
    const had = all.get(item.name);
    if (had) had.count += item.count;
    else all.set(item.name, { name: item.name, type: item.type, count: item.count });
  }
  return [...all.values()].sort((a, b) => b.count - a.count);
}

/**
 * mode11: the sneaking walk's movements with wool as the block its steps and bridges are built of, all but WOOL_KEPT of it.
 * No clutch drop (clutchDrop.ts, the copy has it from the walk's usual movements and weighs it once it may dig): a fall of
 * four onto a block set under it, cobblestone more often than wool, is a sound, and a sneaking step down is one block. The
 * round's runs with a model took five of them: one drew a warning, four cut the program (docs/phases/mode11.md, section 3).
 */
export function woolMovements(quiet: Movements, usual: Movements, types: readonly number[], carried: () => number): Movements {
  const m = Object.assign(Object.create(Object.getPrototypeOf(quiet)) as Movements, quiet);
  Object.assign(m, {
    scafoldingBlocks: [...types],
    placeCost: WOOL_COST,
    exclusionAreasPlace: [...((usual as unknown as { exclusionAreasPlace?: unknown[] }).exclusionAreasPlace ?? [])],
    countScaffoldingItems: (): number => Math.max(0, carried() - WOOL_KEPT)
  });
  type Dropping = { getMoveDropDown?: (node: Vec3Like, dir: { x: number; z: number }, neighbors: Array<{ clutch?: unknown }>) => void };
  const drop = (m as unknown as Dropping).getMoveDropDown;
  if (drop) {
    (m as unknown as Dropping).getMoveDropDown = function (this: Dropping, node, dir, neighbors): void {
      const from = neighbors.length;
      drop.call(this, node, dir, neighbors);
      for (let i = neighbors.length - 1; i >= from; i--) if (neighbors[i].clutch) neighbors.splice(i, 1);
    };
  }
  return m;
}

// The diagonal's rule (diagonalOpen, CellSaid) is in deepDarkWalk.ts since mode5: 16f's own quiet walks keep it too.
export { diagonalOpen, type CellSaid };

/**
 * 16f's quiet movements with no step onto the sculk that answers one and no diagonal past a corner. pass1 (cityPass.ts),
 * `heardAt` given: the usual movements' digging and block setting again, but where `heardAt` says a sculk sensor hears the
 * block (a dug or set block is heard as a step is); still no tower under the feet, no jump over a gap, no sprint.
 */
export function sneakMovements(usual: Movements, nameAt: (x: number, y: number, z: number) => string | null, heardAt?: (cell: Vec3Like) => boolean): Movements {
  const m = quietMovements(usual);
  if (heardAt) {
    type Digging = { canDig: boolean; scafoldingBlocks: number[]; exclusionAreasBreak: unknown[]; exclusionAreasPlace: unknown[] };
    const u = usual as unknown as Digging;
    const heard = (block: { position?: Vec3Like }): number => (block.position && heardAt(block.position) ? FORBIDDEN : 0);
    Object.assign(m as unknown as Digging, { canDig: u.canDig, scafoldingBlocks: u.scafoldingBlocks, exclusionAreasBreak: [...(u.exclusionAreasBreak ?? []), heard], exclusionAreasPlace: [...(u.exclusionAreasPlace ?? []), heard] });
  }
  type Planner = {
    getMoveDiagonal(node: Vec3Like, dir: { x: number; z: number }, neighbors: unknown[]): void;
    getBlock(node: Vec3Like, dx: number, dy: number, dz: number): CellSaid;
  };
  // The copy's own: the usual movements keep theirs (nav.ts's wrapper round the plugin's).
  const diagonal = (m as unknown as Planner).getMoveDiagonal;
  (m as unknown as Planner).getMoveDiagonal = function (this: Planner, node, dir, neighbors): void {
    if (sneakKnobs.corners && sneakKnobs.sneak && !diagonalOpen((dx, dy, dz) => this.getBlock(node, dx, dy, dz), dir)) return;
    diagonal.call(this, node, dir, neighbors);
  };
  // A step down of one block and no more: a jump off an edge and one block down is a fall of 2.25, no hurt. The plugin
  // counts from the feet to the block landed on, so that is 2 (with 1 it planned no step down but a diagonal one, which
  // it reckons by itself: the round's first probes went down that way).
  m.maxDropDown = SNEAK_DROP;
  const rule = (block: { position?: Vec3Like }): number => (sneakKnobs.offSculk && block.position && onSculk(nameAt, block.position) ? FORBIDDEN : 0);
  // quietMovements copies the fields: the list is the usual movements' own until it is a new one.
  (m as unknown as { exclusionAreasStep: unknown[] }).exclusionAreasStep = [...usual.exclusionAreasStep, rule];
  return m;
}

/** One tick's horizontal move that counts as one (the game counts any). */
const MOVED = 1e-4;

/**
 * Whether something that hears a step is within its reach of `feet`: a sculk sensor in the cube of `within` blocks round
 * the feet's cell (a sensor hears 8 blocks; the cube holds that ball). `nameAt` is the block's name at a cell. Pure.
 */
export function hearsNear(nameAt: (x: number, y: number, z: number) => string | null, feet: Vec3Like, within = HEARD_WITHIN): boolean {
  const fx = Math.floor(feet.x);
  const fy = Math.floor(feet.y);
  const fz = Math.floor(feet.z);
  for (let dy = -within; dy <= within; dy++) {
    for (let dx = -within; dx <= within; dx++) {
      for (let dz = -within; dz <= within; dz++) {
        const name = nameAt(fx + dx, fy + dy, fz + dz);
        if (name && HEARS.has(name)) return true;
      }
    }
  }
  return false;
}

/**
 * Whether the floor goes on level for the next block the way `dir` (a unit vector) from `feet`: the tick the key is up
 * for (spending a saved step) nothing holds the feet at an edge. Pure.
 */
export function levelAhead(nameAt: (x: number, y: number, z: number) => string | null, feet: Vec3Like, dir: { x: number; z: number }): boolean {
  const under = Math.floor(feet.y - 0.01);
  for (const d of [0.6, 1.2]) {
    const name = nameAt(Math.floor(feet.x + dir.x * d), under, Math.floor(feet.z + dir.z * d));
    if (!name || NO_FLOOR.has(name)) return false;
  }
  return true;
}

/** What a bot's sneak holds between ticks and calls. */
interface Crouch {
  /** A walked step the game has saved up under the key (see the header): it sounds when the key goes up. */
  saved: boolean;
  /** The key is this module's: nothing lets it go but standUp. */
  held: boolean;
  /** Spending a saved step: 2 asked for, 1 the key is up this tick, 0 nothing. */
  flip: 0 | 1 | 2;
  last: { x: number; z: number } | null;
  /** A storage call at a chest in reach is in flight: its click goes out with the key up, the body crouched. */
  click: boolean;
  /** mode11: the way leads down a climbable: the key stays up while it does (slidesDown). */
  slide: boolean;
  /** The key under this module's wrapper. */
  raw: ((control: Parameters<Bot["setControlState"]>[0], state: boolean) => void) | null;
  release: (() => void) | null;
  /** Sneaking walks in flight: CROUCH_MAX_MS is the crouch's time between calls, not a walk's (crouchClock). */
  walks: number;
  /** The clock begun anew (a walk ended: the time between calls begins there). */
  again: (() => void) | null;
}

/**
 * What the crouch's clock does when it runs out (pure). pass1 (docs/phases/pass1.md): with a sneaking walk in flight the
 * key stays and the clock begins again. The clock stood the body up three minutes after the walk began, whatever ran:
 * the round's runs through a real city sneaked for 180 s and walked on upright on the sneaking walk's plan, and two of
 * the three were warned by a shrieker within half a minute of that.
 */
export function crouchClock(walks: number): "stand" | "again" {
  return walks > 0 ? "again" : "stand";
}

const crouches = new WeakMap<Bot, Crouch>();

function crouchOf(bot: Bot): Crouch {
  let c = crouches.get(bot);
  if (!c) crouches.set(bot, (c = { saved: false, held: false, flip: 0, last: null, click: false, slide: false, raw: null, release: null, walks: 0, again: null }));
  return c;
}

/** The chest a storage call names: mc.chestContents(position), mc.withdraw and mc.deposit(items, { position }). None named: none. */
export function chestOf(name: string, args: readonly unknown[]): unknown {
  return name === "chestContents" ? args[0] : (args[1] as { position?: unknown } | null | undefined)?.position;
}

/** A storage call's block in reach and in sight from the crouching eyes: the call walks nowhere then (nav.ts goWithinReach). */
function inReach(bot: Bot, position: unknown): boolean {
  const p = position as Partial<Vec3Like> | null | undefined;
  if (!p || typeof p.x !== "number" || typeof p.y !== "number" || typeof p.z !== "number") return false;
  const at = new Vec3(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
  return eyesOf(bot).distanceTo(at.offset(0.5, 0.5, 0.5)) <= REACH + 1 && "sight" in blockSight(bot.world, eyesOf(bot), at);
}

/** Whether the body is crouched by a sneaking walk of its own (the key held between calls). */
export function crouched(bot: Bot): boolean {
  return crouches.get(bot)?.held === true;
}

/** mode11: the click a storage call makes next goes out with the key up for its packet, the body crouched (`clicking`). */
export function clickCrouched(bot: Bot): void {
  const c = crouches.get(bot);
  if (c?.held) c.click = true;
}

/** mode11: whether a crouched body has the block at `position` in reach and in sight: a storage call walks nowhere then. */
export const chestInReach = (bot: Bot, position: unknown): boolean => inReach(bot, position);

/**
 * The key down and this module's: every other writer's "sneak off" is passed over (the plugin lets every key go at each
 * stop and new path, the walk code at each end, a program's end too), and each tick presses it again. Until standUp.
 */
function holdCrouch(bot: Bot): Crouch {
  const c = crouchOf(bot);
  if (c.held) return c;
  const set = bot.setControlState;
  const raw = ((control: Parameters<Bot["setControlState"]>[0], state: boolean): void => set.call(bot, control, state)) as NonNullable<Crouch["raw"]>;
  const sticky = ((control: Parameters<Bot["setControlState"]>[0], state: boolean): void => {
    if (control === "sneak" && !state && c.held) return;
    set.call(bot, control, state);
  }) as Bot["setControlState"];
  bot.setControlState = sticky;
  const tick = (): void => {
    const p = bot.entity?.position;
    const moved = !!p && !!c.last && Math.hypot(p.x - c.last.x, p.z - c.last.z) > MOVED;
    if (p) c.last = { x: p.x, z: p.z };
    if (c.slide) {
      if (bot.getControlState("sneak")) raw("sneak", false);
      return;
    }
    if (c.flip === 2) {
      // Up with a packet of the body's move behind it: the server takes the step now, where nothing hears it.
      if (!moved) return;
      raw("sneak", false);
      c.flip = 1;
      return;
    }
    if (c.flip === 1) {
      raw("sneak", true);
      c.flip = 0;
      c.saved = false;
      return;
    }
    if (!bot.getControlState("sneak")) raw("sneak", true);
  };
  const stand = (): void => standUp(bot);
  let timer: ReturnType<typeof setTimeout>;
  const clock = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => (crouchClock(c.walks) === "again" ? clock() : stand()), CROUCH_MAX_MS);
    timer.unref?.();
  };
  clock();
  c.again = clock;
  bot.on("physicsTick", tick);
  bot.on("reaction_start" as never, stand as never);
  bot.on("death", stand);
  setCallGate(bot, (name, args) => {
    c.click = false;
    if (CROUCH_KEEPS.has(name)) return;
    // mode11: in the deep dark's mode the storage call sees to its crouch itself (chestShield.ts).
    if (CROUCH_CLICKS.has(name) && quietChests(bot)) return;
    if (sneakKnobs.click && CROUCH_CLICKS.has(name) && inReach(bot, chestOf(name, args))) c.click = true;
    else standUp(bot);
  });
  // The click of a storage call, crouched: the key up for that packet alone (see the header).
  const client = bot._client as unknown as { write: (name: string, params: unknown) => void };
  const write = client.write;
  const clicking = function (this: unknown, name: string, params: unknown): void {
    if (name !== "block_place" || !c.held || !c.click) return write.call(client, name, params);
    write.call(client, "player_input", { inputs: { shift: false } });
    write.call(client, name, params);
    write.call(client, "player_input", { inputs: { shift: true } });
  };
  client.write = clicking;
  c.held = true;
  c.flip = 0;
  c.last = null;
  c.click = false;
  c.slide = false;
  c.raw = raw;
  c.release = () => {
    clearTimeout(timer);
    bot.removeListener("physicsTick", tick);
    bot.removeListener("reaction_start" as never, stand as never);
    bot.removeListener("death", stand);
    setCallGate(bot, null);
    // Another wrapper put over one of these since stays: this one passes everything on from now.
    if (bot.setControlState === sticky) bot.setControlState = set;
    if (client.write === clicking) client.write = write;
    c.again = null;
  };
  raw("sneak", true);
  return c;
}

/**
 * Upright: the key let go, which a sneaking walk leaves to the next thing that needs the body so (a call that is not
 * one of CROUCH_KEEPS, a reaction of the body, a death, CROUCH_MAX_MS). A step saved up sounds with it.
 */
export function standUp(bot: Bot): void {
  const c = crouches.get(bot);
  if (!c?.held) return;
  c.held = false;
  c.flip = 0;
  c.click = false;
  c.slide = false;
  c.saved = false;
  c.release?.();
  c.release = null;
  c.raw = null;
  bot.setControlState("sneak", false);
}

/** mc.sneakTo: to `position` with the sneak key held, on no sculk that answers a step; the body stays crouched after it. */
export async function sneakTo(ctx: ActionContext, position: Vec3Like | { x: number; z: number }, options: SneakOptions = {}, inner: { digs?: boolean; asIs?: boolean; goal?: goals.Goal; took?: { stepsUp: number; way?: () => unknown; idle?: () => boolean } } = {}): Promise<SneakResult> {
  const { bot } = ctx;
  if (!position || typeof position.x !== "number" || typeof position.z !== "number") throw new ActionError("failed", "sneakTo needs a position {x, y, z} or {x, z}");
  const y = typeof (position as Vec3Like).y === "number" ? (position as Vec3Like).y : null;
  const range = typeof options.range === "number" && options.range >= 0 ? options.range : 1;
  const off = (): number => {
    const p = bot.entity.position;
    return y === null ? Math.hypot(position.x + 0.5 - p.x, position.z + 0.5 - p.z) : Math.hypot(position.x + 0.5 - p.x, y - p.y, position.z + 0.5 - p.z);
  };
  const nameAt = (x: number, yy: number, z: number): string | null => {
    const id = bot.world.getBlockStateId(new Vec3(x, yy, z));
    return id === undefined || id === null ? null : ((bot.registry.blocksByStateId[id] as { name: string } | undefined)?.name ?? null);
  };
  const heardHere = (): boolean => {
    const p = bot.entity.position;
    if (hearsNear(nameAt, p)) return true;
    return Object.values(bot.entities).some((e) => e?.name === "warden" && !!e.position && e.position.distanceTo(p) <= WARDEN_HEARS_WITHIN);
  };
  // pass1 (`inner.digs`, a walk of the body's own through a city's zone, never a program's mc.sneakTo): the sculk sensors
  // about the body, read again every SENSORS_EVERY_TICKS; a block within their hearing is neither dug nor set.
  const sensorIds = [...HEARS].map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => typeof id === "number");
  let sensors: Vec3[] = [];
  // mode11: a program's walk that digs reads those about the place too: its plan is made whole, once.
  let digging = false;
  const readSensors = (): void => {
    sensors = (inner.digs || digging) && sensorIds.length > 0 ? bot.findBlocks({ matching: sensorIds, maxDistance: SENSORS_WITHIN, count: 512 }) : [];
    if (digging) sensors.push(...bot.findBlocks({ matching: sensorIds, point: new Vec3(position.x, y ?? bot.entity.position.y, position.z), maxDistance: SENSORS_WITHIN, count: 512 }));
  };
  readSensors();
  const heardAt = (cell: Vec3Like): boolean => sensors.some((s) => Math.abs(s.x - cell.x) <= HEARD_WITHIN && Math.abs(s.y - cell.y) <= HEARD_WITHIN && Math.abs(s.z - cell.z) <= HEARD_WITHIN);
  const usual = bot.pathfinder.movements;
  const on = sneakKnobs.sneak;
  // The key: this walk's own from here (the line: pressed on each tick, let go by whatever lets the keys go).
  const c = on && sneakKnobs.keyHeld ? holdCrouch(bot) : null;
  if (c) c.walks += 1;
  let path: Vec3Like[] = [];
  let ticks = 0;
  let held = 0;
  let jumping = false;
  let still = 0;
  let before = 0;
  let rising = false;
  let stepsTaken = 0;
  let last = { x: bot.entity.position.x, z: bot.entity.position.z };
  const started = Date.now();
  // pass1's walk, for the trace: the plugin's last plans (seconds into the walk, how each ended, its points).
  const plans: string[] = [];
  let wasDown = false;
  const onPath = (r: { path?: Vec3Like[]; status?: string }): void => {
    if (Array.isArray(r.path)) path = r.path;
    if (inner.digs) {
      plans.push(`${Math.round((Date.now() - started) / 1000)}s ${r.status ?? "?"} ${Array.isArray(r.path) ? r.path.length : "?"}`);
      if (plans.length > 6) plans.shift();
    }
  };
  const onTick = (): void => {
    ticks += 1;
    if ((inner.digs || digging) && ticks % SENSORS_EVERY_TICKS === 0) readSensors();
    const p = bot.entity.position;
    const moved = Math.hypot(p.x - last.x, p.z - last.z);
    if (c) {
      // Something stood the body up (a reaction took it): the walk is being cut, and the keys are not its any more.
      if (!c.held) return;
      if (c.flip === 0 && !c.slide) held += 1;
    } else {
      if (on) held += 1;
      if (bot.getControlState("sneak") !== on) bot.setControlState("sneak", on);
    }
    if (bot.getControlState("sprint")) bot.setControlState("sprint", false);
    // At a step down the sneak holds the feet on the edge, and the plugin, whose own look ahead walks with the keys as
    // they are, finds no way on and lets go of forward (the first try stood on the edge until "no progress for 12 s").
    // So the step is this walk's: forward and jump with the sneak key held, toward the cell the plugin looks at. This
    // listener runs after the plugin's, so its keys are the next tick's.
    const down = on && stepsDown(p, bot.entity.onGround, path[0]);
    wasDown = down;
    // mode11: down a ladder. The key holds the body there: up while the way leads down it, with no other key (a push
    // against the ladder climbs), and down again at the foot. What the game had saved up is sounded with it.
    if (c) {
      const slides = on && sneakKnobs.ladders && slidesDown(p, bot.entity.onGround, descentColumns().includes(nameAt(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) ?? ""), path[0]);
      if (slides) {
        for (const key of ["forward", "back", "left", "right", "jump"] as const) if (bot.getControlState(key)) bot.setControlState(key, false);
        if (!c.slide) c.raw?.("sneak", false);
        c.slide = true;
        c.flip = 0;
        c.saved = false;
        jumping = false;
        rising = false;
        last = { x: p.x, z: p.z };
        return;
      }
      if (c.slide) {
        c.slide = false;
        c.raw?.("sneak", true);
      }
    }
    if (down) {
      // On to the edge, sneaking: the game stops the feet there. Stopped, off it by a jump.
      still = moved < EDGE_STILL_MOVE ? still + 1 : 0;
      bot.setControlState("forward", true);
      bot.setControlState("jump", still >= EDGE_STILL_TICKS);
      jumping = true;
    } else if (jumping && bot.entity.onGround) {
      bot.setControlState("jump", false);
      jumping = false;
      still = 0;
    } else if (jumping) {
      // In the air over the edge: on, the key held (the plugin may have let go of forward again).
      bot.setControlState("forward", true);
      bot.setControlState("jump", false);
    }
    // pass1's walk: a step up the plugin stands before (stepsUp). Forward toward the point the plugin looks at, the sneak
    // key held, and the jump from beside the step (or against it); the plugin's keys again once the feet are on it.
    // mode11: a program's walk too.
    if (on && (inner.digs || sneakKnobs.programSteps) && sneakKnobs.stepUp && !down && !jumping) {
      const up = stepsUp(p, bot.entity.onGround, path[0]) && !bot.pathfinder.isMining() && !bot.pathfinder.isBuilding();
      before = up && !bot.getControlState("forward") ? before + 1 : 0;
      if (up && (before >= UP_STILL_TICKS || rising)) {
        if (!rising) {
          stepsTaken += 1;
          if (inner.took) inner.took.stepsUp += 1;
        }
        rising = true;
        bot.setControlState("forward", true);
        const off = path[0] ? Math.hypot(path[0].x - p.x, path[0].z - p.z) : 0;
        bot.setControlState("jump", off < UP_JUMP_WITHIN || moved < EDGE_STILL_MOVE);
      } else if (rising) {
        // In the air, or the step is taken: forward on while it rises, the jump key up.
        bot.setControlState("jump", false);
        if (bot.entity.onGround) rising = false;
        else bot.setControlState("forward", true);
      }
    }
    // mode11: to set a block over a gap the plugin lets every key go once and then goes back to the edge by the back key
    // alone. A forward pressed in between (this walk's own steps press it in the air) stays down against it: the body stood
    // so until "no progress for 12 s" (city B, once). The plugin never wants the two together, so forward is let go. A
    // program's walk's alone: pass1's, which every task has, is as it was.
    if (sneakKnobs.letGo && on && !inner.digs && !down && !jumping && !rising && bot.pathfinder.isBuilding() && bot.getControlState("back") && bot.getControlState("forward")) bot.setControlState("forward", false);
    if (c) {
      // The game saves a step up while the body moves through the air under the key (a step up, this walk's jump off
      // an edge), and takes it when the key goes up. Spent on the way where nothing hears it.
      if (!bot.entity.onGround && moved > MOVED) c.saved = true;
      if (sneakKnobs.spend && c.saved && c.flip === 0 && ticks % SPEND_EVERY_TICKS === 0 && bot.entity.onGround && !down && !jumping && moved > 0.01) {
        const dir = { x: (p.x - last.x) / moved, z: (p.z - last.z) / moved };
        if (levelAhead(nameAt, p, dir) && !heardHere()) c.flip = 2;
      }
    }
    last = { x: p.x, z: p.z };
  };
  // pass1's walk, for the trace: the plugin's next points with what stands under, at and over each, and the keys down.
  const wayNow = (): unknown => {
    const cell = (p: Vec3Like): string => `(${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)}) ${nameAt(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z))}/${nameAt(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))}/${nameAt(Math.floor(p.x), Math.floor(p.y) + 1, Math.floor(p.z))}`;
    const f = bot.entity.position;
    return {
      feet: `(${f.x.toFixed(2)}, ${f.y.toFixed(2)}, ${f.z.toFixed(2)})`,
      next: path.slice(0, 3).map(cell),
      points: path.length,
      keys: (["forward", "jump", "sneak", "sprint"] as const).filter((k) => bot.getControlState(k)),
      plugin: { moving: bot.pathfinder.isMoving(), mining: bot.pathfinder.isMining(), building: bot.pathfinder.isBuilding() },
      plans,
      walk: { down: wasDown, jumping, rising, before, onGround: bot.entity.onGround, held: c ? c.held : null }
    };
  };
  if (inner.took) {
    inner.took.way = wayNow;
    // The plugin has no plan it walks and does nothing: it thinks, or it stands at the end of a plan that was a part of the way.
    inner.took.idle = () => !bot.pathfinder.isMoving() && !bot.pathfinder.isMining() && !bot.pathfinder.isBuilding();
  }
  const what = `sneakTo (${position.x}, ${y === null ? "" : `${y}, `}${position.z})`;
  // mode11: a program's walk first takes no ladder down that is heard (see the header).
  const loud = heardWithShrieker(bot);
  let loudMet = false;
  let ladderHeard = false;
  const climbs = (x: number, yy: number, z: number): boolean => descentColumns().includes(nameAt(x, yy, z) ?? "");
  const quietWay = on && !inner.digs && !inner.asIs && sneakKnobs.ladders;
  const quietly = (m: Movements): Movements => (quietWay ? noLoudLadders(m, climbs, loud, () => (loudMet = true)) : m);
  bot.pathfinder.setMovements(quietly(sneakMovements(usual, nameAt, inner.digs ? heardAt : undefined)));
  bot.on("path_update" as never, onPath as never);
  bot.on("physicsTick", onTick);
  let standing: SneakResult["standUp"] = "quiet";
  let withWool = false;
  const woolBefore = woolCarried(bot).reduce((n, w) => n + w.count, 0);
  try {
    // mode11 (`inner.goal`): a goal of the body's own in place of the range round the position (a stand that sees a chest).
    const goal = inner.goal ?? (y === null ? new goals.GoalNearXZ(position.x, position.z, range) : new goals.GoalNear(position.x, y, position.z, range));
    const pulled = Object.assign(Object.create(goal) as goals.Goal, { heuristic: (node: Vec3Like): number => BUILT_PULL * (goal as unknown as { heuristic(n: Vec3Like): number }).heuristic(node) });
    const given = sneakTime(off(), options.timeoutMs);
    // A second plan has the walk's time again, unless the program named one: the first can end after a part of the way.
    let more = 0;
    const time = (): number => given + more - (Date.now() - started);
    const noWay = (error: unknown): boolean => on && !inner.digs && !inner.asIs && !ctx.signal.aborted && error instanceof ActionError && error.code === "unreachable" && time() >= 5000;
    try {
      await runGoal(ctx, goal, given, what);
    } catch (error) {
      if (!noWay(error)) throw error;
      let failed = error;
      // mode11: no way as it is: once more with wool for its steps and bridges, which no sensor hears set, and with its
      // digs where no sensor hears them.
      const wool = woolCarried(bot);
      const spare = (): number => woolCarried(bot).reduce((n, w) => n + w.count, 0);
      const built = (m: Movements): Movements => woolMovements(m, usual, sneakKnobs.wool ? wool.map((w) => w.type) : [], spare);
      // The digs go into the same plan as the wool: with wool alone the search for a chest in the rock ran 90 s without an
      // end and the walk went to and fro on its partial plans; with both it had the way in 17 s.
      digging = sneakKnobs.digs && !Object.values(bot.entities).some((e) => e?.name === "warden");
      withWool = sneakKnobs.wool && spare() > WOOL_KEPT;
      if (digging || withWool) {
        readSensors();
        bot.pathfinder.setMovements(built(quietly(sneakMovements(usual, nameAt, digging ? heardAt : undefined))));
        if (options.timeoutMs === undefined) more = Date.now() - started;
        bot.emit("chest_shield" as never, `${what}: no way as it is after ${Math.round((Date.now() - started) / 1000)} s (${String((error as ActionError).data.plan)}), planned again with ${withWool ? "wool" : "no wool"} and ${digging ? "digs" : "no digs"}` as never);
        try {
          await runGoal(ctx, pulled, time(), what);
          failed = null;
        } catch (again) {
          if (!noWay(again)) throw again;
          failed = again;
        }
      }
      if (failed) {
        if (!loudMet) throw failed;
        const level = warningLevel(bot);
        if (level >= LAST_WARNING) throw new ActionError("unreachable", `${what}: the only way leads down a ladder in a sculk sensor's hearing, which is heard, and the next warning (${level + 1} of 4) brings a warden. Go elsewhere, or wait out of the shriekers' reach until a warning has fallen away`, { warnings: level });
        ladderHeard = true;
        const plain = sneakMovements(usual, nameAt, digging ? heardAt : undefined);
        bot.pathfinder.setMovements(digging || withWool ? built(plain) : plain);
        await runGoal(ctx, digging || withWool ? pulled : goal, time(), what);
      }
    }
  } catch (error) {
    // pass1's walk: where the way stopped, for the trace.
    if (inner.digs && error instanceof ActionError) {
      error.data.stepsUp = stepsTaken;
      error.data.way = wayNow();
    }
    throw error;
  } finally {
    bot.removeListener("path_update" as never, onPath as never);
    bot.removeListener("physicsTick", onTick);
    bot.pathfinder.setMovements(usual);
    if (c) {
      if (c.slide) {
        c.slide = false;
        if (c.held) c.raw?.("sneak", true);
      }
      c.walks = Math.max(0, c.walks - 1);
      c.again?.();
    }
    // Forward first, the body to rest under the key: a walk that failed at an edge let both keys go at once in the
    // round's measure, and what was left of its speed carried the body over the edge, walking: one click, one warning.
    bot.setControlState("forward", false);
    bot.setControlState("jump", false);
    if (c?.held) {
      // A spend asked for and not begun is not this stop's.
      if (c.flip === 2) c.flip = 0;
      await new Promise((resolve) => setTimeout(resolve, REST_MS));
      if (c.held && c.saved && heardHere()) standing = "heard";
    } else if (!c && on) {
      const holdSneak = (): void => {
        if (!bot.getControlState("sneak")) bot.setControlState("sneak", true);
      };
      bot.on("physicsTick", holdSneak);
      await new Promise((resolve) => setTimeout(resolve, REST_MS));
      bot.removeListener("physicsTick", holdSneak);
      bot.setControlState("sneak", false);
    }
  }
  const p = bot.entity.position;
  return {
    position: { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round(p.z * 10) / 10 },
    distance: Math.round(off() * 10) / 10,
    seconds: Math.round((Date.now() - started) / 100) / 10,
    sneaking: ticks === 0 ? 0 : Math.round((held / ticks) * 100) / 100,
    standUp: standing,
    ...(withWool ? { woolSet: Math.max(0, woolBefore - woolCarried(bot).reduce((n, w) => n + w.count, 0)) } : {}),
    ...(ladderHeard ? { ladderHeard: true as const } : {})
  };
}
