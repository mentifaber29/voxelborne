// Round mode11 (docs/phases/mode11.md): a chest in an ancient city opened with nothing that hears its lid, or not at all.
//
// The case: five runs for the chests of five cities (mode10), one passed. Nearly every chest of a city has sculk sensors in
// its lid's hearing and a shrieker in theirs, and a lid is heard however quietly the body came: a warning at every opening.
// The pack told the model to wrap the sensors in wool first; one program did. The owner's word of 2026-12-28: wool is set
// unheard, so a chest or a shrieker is shielded with it and the chest opened; it is the basic gear of such a run, and where
// a chest cannot be opened unheard otherwise it is not opened when no wool is carried.
//
// So, in the deep dark's mode alone (taskMode.ts quietChests), a storage call (mc.chestContents, mc.withdraw, mc.deposit) at a
// chest with sculk sensors about:
//  1. goes to it by mc.sneakTo's walk, to a cell from which the crouching eyes see the chest in reach;
//  2. reckons which sensors hear the lid with a shrieker that can call a warden in their reach, and the fewest blocks of
//     wool that shut each of them off, on the lid's side or on the shrieker's (chestShieldPlan.ts);
//  3. sets them crouched, from where it stands or from cells it sneaks to, and reckons again after each;
//  4. opens the chest from the crouch, the key up for the click's packet alone (sneakWalk.ts clickCrouched).
// With fewer wool than that: refused before anything is set or opened (missing_item, how many it takes). With wool and a
// sensor no block of it shuts off (a floor or a wall in the line, side by side with the chest): opened all the same while
// the warning it costs is not the last before a warden's, and said; from LAST_WARNING on refused, since the next one brings
// the warden. A sensor with no such shrieker in its reach only clicks: nothing is done about it.
// The wool stays where it is set. A place left out: the cell over the chest (a full block there keeps the lid shut), the
// body's own cells, the stand the chest is opened from and the line of sight to it.
import type { Bot } from "mineflayer";
import { goals, type Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { REPLACEABLE } from "./blocks";
import { CALIBRATED_BLOCKS, HEARS_BLOCKS, keyOf, shieldPlan, shutsLadder, type Cell, type Sensor, type Shield } from "./chestShieldPlan";
import { throwIfAborted, type ActionContext } from "./context";
import { canSummonAt, warningLevel } from "./deepDark";
import { ActionError } from "./errors";
import { setWool } from "./sandTrap";
import { HEARS, chestInReach, clickCrouched, crouched, hearsNear, isWool, sneakMovements, sneakTo, standUp, woolCarried } from "./sneakWalk";
import { LAST_WARNING } from "./taskMode";
import { BLOCK_INTERACTION_RANGE, blockSight, eyesOf, faceSight } from "./vanilla";
import { descentColumns } from "./vines";

/** What a storage call did for a quiet opening, in its result. */
export interface QuietOpening {
  /** Blocks of wool set for it. */
  woolSet: number;
  /** Sculk sensors with a shrieker in reach that heard the lid all the same (no wool can stand in the line): a warning. */
  heardBy: number;
}

/** The eyes of a crouching body over its feet. */
const CROUCHED_EYES = 1.27;
/** A sculk sensor this near the chest makes the call a quiet one from the start: the walk to the chest is heard too. */
const SENSOR_ABOUT = 24;
/** The stands looked for: this far from the chest, this many cells of the walk's search at most. */
const STANDS_WITHIN = 12;
const STANDS_CELLS = 900;
/** A click's reach for a stand, a little inside the player's: the body stands up to 0.2 off its cell's middle. */
const STAND_REACH = BLOCK_INTERACTION_RANGE - 0.3;
/** Blocks of wool set for one chest at most, and tries that failed. */
const WOOL_MOST = 24;
const FAILS_MOST = 4;

const v = (c: Vec3Like): Vec3 => new Vec3(c.x, c.y, c.z);
const cellOf = (p: Vec3Like): Cell => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
const fmt = (c: Vec3Like): string => `(${c.x}, ${c.y}, ${c.z})`;
const crouchedEyes = (c: Vec3Like): Vec3 => new Vec3(c.x + 0.5, c.y + CROUCHED_EYES, c.z + 0.5);
const SIDES: readonly Vec3[] = [new Vec3(0, -1, 0), new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1), new Vec3(0, 1, 0)];

/** Every step of it for the trace (the runner's event `chest_shield`); nothing of it reaches the model. */
function said(bot: Bot, line: string): void {
  bot.emit("chest_shield" as never, line as never);
}

const nameAtOf = (bot: Bot) => (x: number, y: number, z: number): string | null => {
  const id = bot.world.getBlockStateId(new Vec3(x, y, z));
  return id === undefined || id === null ? null : ((bot.registry.blocksByStateId[id] as { name: string } | undefined)?.name ?? null);
};

/** Done where the crouching eyes see the block within a player's reach. */
class SeenCrouched extends goals.Goal {
  constructor(
    private readonly target: Vec3,
    private readonly world: Bot["world"]
  ) {
    super();
  }

  heuristic(node: Vec3Like): number {
    return Math.max(0, crouchedEyes(node).distanceTo(this.target.offset(0.5, 0.5, 0.5)) - STAND_REACH);
  }

  isEnd(node: Vec3Like): boolean {
    if (node.x === this.target.x && node.z === this.target.z && (node.y === this.target.y || node.y + 1 === this.target.y)) return false;
    const eyes = crouchedEyes(node);
    return eyes.distanceTo(this.target.offset(0.5, 0.5, 0.5)) <= STAND_REACH + 0.75 && "sight" in blockSight(this.world, eyes, this.target, STAND_REACH);
  }
}

/** The sensors within hearing of a lid and the shriekers behind them that can call a warden, as the world has them now. */
function about(bot: Bot, lids: readonly Vec3[]): { sensors: Sensor[]; shriekers: Cell[] } {
  const ids = [...HEARS].map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => typeof id === "number");
  const found = bot.findBlocks({ matching: ids, point: lids[0], maxDistance: CALIBRATED_BLOCKS + 2, count: 256 });
  const sensors = found.map((p) => ({ x: p.x, y: p.y, z: p.z, reach: bot.blockAt(p)?.name === "calibrated_sculk_sensor" ? CALIBRATED_BLOCKS : HEARS_BLOCKS }));
  const shrieker = bot.registry.blocksByName.sculk_shrieker?.id;
  const shriekers = shrieker === undefined ? [] : bot.findBlocks({ matching: shrieker, point: lids[0], maxDistance: CALIBRATED_BLOCKS + HEARS_BLOCKS + 2, count: 128 }).filter((p) => canSummonAt(bot, p) !== false);
  return { sensors, shriekers: shriekers.map(cellOf) };
}

/** The cells the sneaking walk reaches near the chest from where the body stands, the nearest by steps first. */
async function standsOf(bot: Bot, chest: Vec3): Promise<Cell[]> {
  type Node = Cell & { remainingBlocks: number; cost: number; toBreak: unknown[]; toPlace: unknown[] };
  const m = sneakMovements(bot.pathfinder.movements, nameAtOf(bot)) as Movements & { getNeighbors(n: Node): Node[] };
  const start = cellOf(bot.entity.position.offset(0, 0.2, 0));
  const seen = new Set<string>([keyOf(start)]);
  const out: Cell[] = [start];
  let front: Node[] = [{ ...start, remainingBlocks: 0, cost: 0, toBreak: [], toPlace: [] }];
  let slice = Date.now();
  while (front.length > 0 && out.length < STANDS_CELLS) {
    const next: Node[] = [];
    for (const node of front) {
      if (Date.now() - slice > 15) {
        await new Promise((resolve) => setImmediate(resolve));
        slice = Date.now();
      }
      for (const n of m.getNeighbors(node)) {
        const k = keyOf(n);
        if (seen.has(k) || Math.max(Math.abs(n.x - chest.x), Math.abs(n.y - chest.y), Math.abs(n.z - chest.z)) > STANDS_WITHIN) continue;
        seen.add(k);
        next.push(n);
        out.push({ x: n.x, y: n.y, z: n.z });
      }
    }
    front = next;
  }
  return out;
}

/** Whether wool goes into `cell` by a click from `eye`: a face of a full block beside it in sight (a sculk vein's cell: the top of the block under it). */
function setsFrom(bot: Bot, eye: Vec3, cell: Cell): boolean {
  const at = v(cell);
  if (eye.distanceTo(at.offset(0.5, 0.5, 0.5)) > STAND_REACH + 1) return false;
  const vein = bot.blockAt(at)?.name === "sculk_vein";
  for (const side of vein ? SIDES.slice(0, 1) : SIDES) {
    const beside = bot.blockAt(at.plus(side));
    if (!beside || beside.boundingBox !== "block") continue;
    if ("sight" in faceSight(bot.world, eye, beside.position, side.scaled(-1), STAND_REACH)) return true;
  }
  return false;
}

/** The cells of a line of sight, a little to each side of it: no wool there. */
function sightCells(eye: Vec3, point: Vec3): Set<string> {
  const out = new Set<string>();
  const d = point.minus(eye);
  const steps = Math.max(1, Math.ceil(d.norm() / 0.1));
  for (let i = 0; i <= steps; i++) out.add(keyOf(cellOf(eye.plus(d.scaled(i / steps)))));
  return out;
}

/**
 * A storage call's way to its chest and the chest made ready for a quiet opening (see the header). Null: nothing of it here
 * (no sculk sensor about, not the overworld), the caller walks and opens as ever. The body is crouched when it returns
 * something, with the chest in reach and in sight, and the next click goes out with the key up.
 */
export async function quietOpening(ctx: ActionContext, chest: Vec3, name: string, lids: readonly Vec3[]): Promise<QuietOpening | null> {
  const { bot } = ctx;
  const ids = [...HEARS].map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => typeof id === "number");
  const near = normalizeDimension(bot.game?.dimension) === "overworld" && ids.length > 0 && (bot.findBlocks({ matching: ids, point: chest, maxDistance: SENSOR_ABOUT, count: 1 }).length > 0 || hearsNear(nameAtOf(bot), bot.entity.position));
  if (!near) {
    // As the crouch's gate does for a storage call in every other task (sneakWalk.ts holdCrouch).
    if (crouched(bot)) {
      if (chestInReach(bot, chest)) clickCrouched(bot);
      else standUp(bot);
    }
    return null;
  }
  const what = `the ${name} at ${fmt(chest)}`;
  const goal = new SeenCrouched(chest, bot.world);
  // Without wool nothing is walked for: what hears the lid is known from here where the ground round the chest is loaded.
  const carried = (): number => woolCarried(bot).reduce((n, w) => n + w.count, 0);
  const isWoolAt = (c: Cell): boolean => isWool(bot.blockAt(v(c))?.name ?? "");
  const hearers = (): Shield => {
    const { sensors, shriekers } = about(bot, lids);
    return shieldPlan(lids, sensors, shriekers, isWoolAt, () => false, chest);
  };
  const none = (needed: string): ActionError =>
    new ActionError("missing_item", `${what} is not opened: its lid would be heard by a sculk sensor with a shrieker in its reach (a warning), and ${needed}. Wool between the chest and the sensor, or the sensor and the shrieker, makes it quiet; the call sets it by itself when it is carried`, { item: "white_wool" });
  if (carried() === 0 && hearers().left.length > 0) throw none("no wool is carried to shut it off");

  // The way there, by the sneaking walk; crouched from here on.
  const reach = async (): Promise<void> => {
    if (crouched(bot) && bot.entity.onGround && "sight" in blockSight(bot.world, eyesOf(bot), chest)) return;
    await sneakTo(ctx, chest, {}, { goal });
  };
  await reach();

  let woolSet = 0;
  let fails = 0;
  const bad = new Set<string>();
  let stands: Cell[] | null = null;
  let left: Shield["left"] = [];
  for (;;) {
    throwIfAborted(ctx);
    const { sensors, shriekers } = about(bot, lids);
    if (shieldPlan(lids, sensors, shriekers, isWoolAt, () => false, chest).left.length === 0) {
      left = [];
      break;
    }
    stands ??= await standsOf(bot, chest);
    // The stand the chest is opened from: where the body is when it sees the chest, else the nearest that does.
    const here = cellOf(bot.entity.position.offset(0, 0.2, 0));
    const opensFrom = goal.isEnd(here) ? here : (stands.find((s) => goal.isEnd(s)) ?? here);
    const kept = new Set<string>([...lids.map((l) => keyOf({ x: l.x, y: l.y + 1, z: l.z })), keyOf(here), keyOf({ ...here, y: here.y + 1 }), keyOf(opensFrom), keyOf({ ...opensFrom, y: opensFrom.y + 1 })]);
    const seen = blockSight(bot.world, crouchedEyes(opensFrom), chest, STAND_REACH);
    if ("sight" in seen) for (const k of sightCells(crouchedEyes(opensFrom), seen.sight.point)) kept.add(k);
    const from = new Map<string, Cell | null>();
    const standFor = (c: Cell): Cell | null => {
      const k = keyOf(c);
      if (!from.has(k)) {
        const clear = (s: Cell): boolean => !(s.x === c.x && s.z === c.z && (s.y === c.y || s.y + 1 === c.y));
        const at = setsFrom(bot, eyesOf(bot), c) && clear(here) ? here : (stands!.find((s) => clear(s) && !isWoolAt(s) && setsFrom(bot, crouchedEyes(s), c)) ?? null);
        from.set(k, at);
      }
      return from.get(k) ?? null;
    };
    const climbs = (c: Cell): boolean => descentColumns().includes(bot.blockAt(v(c))?.name ?? "");
    const free = (c: Cell): boolean => {
      const k = keyOf(c);
      const is = bot.blockAt(v(c))?.name;
      return !kept.has(k) && !bad.has(k) && is !== undefined && (REPLACEABLE.has(is) || is === "sculk_vein") && is !== "water" && is !== "lava" && !shutsLadder(c, climbs) && standFor(c) !== null;
    };
    const plan = shieldPlan(lids, sensors, shriekers, isWoolAt, free, here);
    said(bot, `${what}: ${sensors.length} sensors about, plan ${plan.wool.map(fmt).join(" ") || "none"}, ${plan.left.length} left (${plan.left.map((h) => fmt(h.sensor)).join(" ")}), ${carried()} wool, level ${warningLevel(bot)}`);
    left = plan.left;
    // A sensor nothing shuts off is heard once however many others are shut off: no wool is spent then.
    if (left.length > 0) break;
    if (plan.wool.length > carried()) {
      const have = carried();
      throw none(`it takes ${plan.wool.length} more block${plan.wool.length === 1 ? "" : "s"} of wool to shut it off, ${have === 0 ? "none is" : `${have} are`} carried`);
    }
    if (woolSet >= WOOL_MOST) throw new ActionError("cannot_place", `${what} is not opened: ${woolSet} blocks of wool set round it and its lid would still be heard`, { woolSet });
    const cell = plan.wool[0]!;
    const stand = standFor(cell)!;
    try {
      if (keyOf(stand) !== keyOf(here)) await sneakTo(ctx, stand, { range: 0 }, { asIs: true });
      await setWool(ctx, woolCarried(bot)[0]!.name, cell);
      woolSet += 1;
      said(bot, `wool set at ${fmt(cell)} from ${fmt(stand)}`);
    } catch (error) {
      if (ctx.signal.aborted || !(error instanceof ActionError)) throw error;
      said(bot, `no wool at ${fmt(cell)} from ${fmt(stand)}: ${error.message}`.slice(0, 400));
      bad.add(keyOf(cell));
      stands = null;
      if ((fails += 1) > FAILS_MOST) throw error;
    }
  }
  if (left.length > 0 && carried() === 0 && woolSet === 0) throw none("no wool is carried to shut it off");
  const level = warningLevel(bot);
  if (left.length > 0 && level >= LAST_WARNING) {
    throw new ActionError("cannot_place", `${what} is not opened: wool cannot shut off ${left.length === 1 ? "the sculk sensor" : `${left.length} sculk sensors, one of them`} at ${fmt(left[0]!.sensor)}, which would hear its lid, and the next warning (${level + 1} of 4) brings a warden. Go for another chest, or wait out of the shriekers' reach until a warning has fallen away`, { warnings: level, heardBy: left.length });
  }
  await reach();
  clickCrouched(bot);
  said(bot, `${what}: opened with ${woolSet} wool set, heard by ${left.length}`);
  return { woolSet, heardBy: left.length };
}
