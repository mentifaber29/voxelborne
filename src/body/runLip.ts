// Round lip1 (docs/phases/lip1.md), Toby's death of 2026-12-11 in the owner's own world (runs/2026-12-11_agent_Toby.jsonl,
// 45:15 to 47:52): the water of the portal's cast lay as a sheet over the obsidian of a lava lake in a cave, its thin end at the
// lake's lip. The run carried the body to the lip and held it there for two and a half minutes: every walk the model asked for
// ended "unreachable ... the body's guard held the keys back" or "no progress for 12 s", and nothing in the body answered a body
// that the water presses against the lava's lip. Then a dig's look turned the keys and it went in.
//
// The owner's word (2026-12-11): the body gets out of such a place by itself. Going against the run is what helps as a rule; where
// that leads nowhere it sets a block into the lava at the lip and builds its way out.
//
// So (leave_run, reflexes.ts): a body that nobody steers, standing in water whose run carries it into lava (lavaFlow.ts
// waterPullsIntoLava) for RUN_HELD_MS, leaves the run: on foot through water one deep and over dry floor to the nearest stand out
// of it (runWayOut: a dry cell with no lava beside it, or water that runs to no lava), each cell walked by the keys with the lava
// guard under them (lavaGuard.ts, lip1: no jump while wading, sneak when the keys are let go); where no such way is there, over
// lava cells at the floor's level that it covers first with carried blocks, sneaking at the edge (lavaEscape.ts toTheEdge and
// wallOff, 6z's hands), COVER_MOST at most; and with neither, to water that runs to no lava (a pool). Not while the cast or the
// obsidian skill works (their stands in their own water are theirs, sneak held), nor with a key held by whoever steers. With no
// way out the body is not taken at all (noWayOutOfRun: a reaction would only cut the dig or the build the model gets out by):
// the model is told, once a minute, and the guard's sneak holds the body at the lip meanwhile. A walk that did not get out is
// not tried again for RUN_QUIET_MS. And a program's walk that begins in such a run takes the same way on foot before it is
// planned (outOfRunFirst, nav.ts runGoal).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { callsInFlight } from "./calls";
import { throwIfAborted, waitFor, type ActionContext } from "./context";
import { walkToCell } from "./fireWayOut";
import { escapeBlock, inLavaNow, lavaBeside, toTheEdge, wallOff } from "./lavaEscape";
import { boxPush, isLava, isSolid, SIDES, waterDepth, waterPullsIntoLava, type Lookup, type WaterPull } from "./lavaFlow";
import { PILLAR_BLOCKS } from "./pillar";

/**
 * lip1's switches, on by default (a test measures the line, off): `leave` the reaction at all; `build` its second way, the blocks
 * set into the lava at the lip; `first` a walk's first step, out of the run on foot before its plan (outOfRunFirst).
 */
export const runLipKnobs = { leave: true, build: true, first: true };

/** In a run that carries into lava with no key held for this long: the reaction. */
export const RUN_HELD_MS = 2500;
/** After a try that found no way out or did not get there: none again for this long. */
export const RUN_QUIET_MS = 20_000;
/** The reaction's limit (against a run a walk makes 0.4 blocks a second: a way of eight cells takes 20 s). */
export const LEAVE_RUN_MS = 40_000;
/** How far across (cells, each way) a way out is looked for, and how far up or down from the feet. */
export const RUN_RING = 12;
const RUN_RISE = 2;
/** With no way out found: looked for again after this long, and said to the model once in this long. */
export const RUN_LOOK_MS = 5000;
export const RUN_SAY_MS = 60_000;
/** The most lava cells a way covers. */
export const COVER_MOST = 6;
/** A covered cell counts as this many walked (a way on foot is looked for first anyway: runWayOut). */
const COVER_COST = 6;
/** The skills that stand in their own water on purpose (castPortal.ts's wet stands, obsidian.ts's pours). */
const OWN_WATER: ReadonlySet<string> = new Set(["castPortal", "obsidian"]);
const FIRES: ReadonlySet<string> = new Set(["fire", "soul_fire"]);

const key = (c: Vec3): string => `${c.x},${c.y},${c.z}`;
const fmt = (c: Vec3): string => `(${c.x}, ${c.y}, ${c.z})`;

/** Room for a body to pass: loaded, nothing solid, no lava. */
function free(lookup: Lookup, c: Vec3): boolean {
  const b = lookup(c);
  return !!b && !isSolid(b) && !isLava(b);
}

/**
 * A cell a body can walk in, the feet at `c` (pure): a full floor under it that does not burn, room for the box, no lava or fire in
 * it, and water one deep at most (none at the head).
 */
export function runStand(lookup: Lookup, c: Vec3): boolean {
  const floor = lookup(c.offset(0, -1, 0));
  if (!isSolid(floor) || floor?.name === "magma_block") return false;
  if (!free(lookup, c) || !free(lookup, c.offset(0, 1, 0))) return false;
  return !FIRES.has(lookup(c)?.name ?? "") && waterDepth(lookup(c.offset(0, 1, 0))) < 0;
}

/**
 * A cell with no floor that a carried block gives one (pure), or null: room for the box at `c`, and under it lava (the lake's top
 * level with the floor: the block goes into the lava) or one free cell over lava (the lake one lower: the block goes over it).
 * The cell the block goes into.
 */
export function coverCell(lookup: Lookup, c: Vec3): Vec3 | null {
  if (!free(lookup, c) || !free(lookup, c.offset(0, 1, 0)) || waterDepth(lookup(c)) >= 0) return null;
  const under = c.offset(0, -1, 0);
  if (isLava(lookup(under))) return under;
  return free(lookup, under) && isLava(lookup(c.offset(0, -2, 0))) ? under : null;
}

/** Where a way out ends (pure): a stand with no lava beside it that is dry ("dry"), or in water that carries a body to no lava ("still"). */
export function runEnd(lookup: Lookup, c: Vec3): "dry" | "still" | null {
  if (!runStand(lookup, c) || lavaBeside(lookup, c)) return null;
  if (waterDepth(lookup(c)) < 0) return "dry";
  return waterPullsIntoLava(lookup, { x: c.x + 0.5, y: c.y, z: c.z + 0.5 }) === null ? "still" : null;
}

export interface RunWay {
  /** The cells to go through in their order, the body's own not among them, the stand last. */
  cells: Vec3[];
  /** Of them, the ones with no floor yet: a block first (coverCell). */
  cover: Vec3[];
  /** The stand is dry (else: water that runs to no lava). */
  dry: boolean;
}

/** The cell of its box the body stands in (pure): of the columns under the box the standable one nearest its middle; or null. */
export function runStart(lookup: Lookup, pos: Vec3Like): Vec3 | null {
  const y = Math.floor(pos.y + 0.2);
  let best: Vec3 | null = null;
  let bestD = Infinity;
  for (let x = Math.floor(pos.x - 0.299); x <= Math.floor(pos.x + 0.299); x++) {
    for (let z = Math.floor(pos.z - 0.299); z <= Math.floor(pos.z + 0.299); z++) {
      const c = new Vec3(x, y, z);
      const d = Math.hypot(x + 0.5 - pos.x, z + 0.5 - pos.z);
      if (d < bestD && runStand(lookup, c)) {
        best = c;
        bestD = d;
      }
    }
  }
  return best;
}

interface Node {
  cell: Vec3;
  cost: number;
  from: Node | null;
  covers: number;
  cover: boolean;
}

/**
 * The cheapest way from `start` to an end by steps to the four sides (level, one up, one down), `blocks` lava cells covered at
 * most; `still`: an end in water that runs to no lava counts too (else a dry one only).
 */
function search(lookup: Lookup, start: Vec3, blocks: number, ring: number, still: boolean): RunWay | null {
  const first: Node = { cell: start, cost: 0, from: null, covers: 0, cover: false };
  const best = new Map<string, Node>([[key(start), first]]);
  const open: Node[] = [first];
  while (open.length > 0) {
    let i = 0;
    for (let j = 1; j < open.length; j++) if (open[j].cost < open[i].cost) i = j;
    const n = open.splice(i, 1)[0];
    if (best.get(key(n.cell)) !== n) continue;
    const goal = n.from && !n.cover ? runEnd(lookup, n.cell) : null;
    if (goal === "dry" || (goal && still)) {
      const cells: Vec3[] = [];
      const cover: Vec3[] = [];
      for (let m: Node | null = n; m && m.from; m = m.from) {
        cells.unshift(m.cell);
        if (m.cover) cover.unshift(m.cell);
      }
      return { cells, cover, dry: goal === "dry" };
    }
    for (const side of SIDES) {
      const level = n.cell.plus(side);
      for (const dy of [0, 1, -1]) {
        const c = level.offset(0, dy, 0);
        if (Math.abs(c.x - start.x) > ring || Math.abs(c.z - start.z) > ring || Math.abs(c.y - start.y) > RUN_RISE) continue;
        let cover = false;
        if (runStand(lookup, c)) {
          // A step up needs the room to jump in, a step down the room to walk off into.
          if (dy === 1 && (!free(lookup, n.cell.offset(0, 2, 0)) || n.cover)) continue;
          if (dy === -1 && (!free(lookup, level) || !free(lookup, level.offset(0, 1, 0)))) continue;
        } else if (dy === 0 && n.covers < blocks && coverCell(lookup, c)) cover = true;
        else continue;
        // A stand in water that still carries to the lava costs a little more than a dry one: out of the run sooner.
        const cost = n.cost + 1 + (cover ? COVER_COST : 0) + (lavaBeside(lookup, c) ? 1 : 0) + (dy !== 0 ? 0.5 : 0) + (waterDepth(lookup(c)) >= 0 ? 0.25 : 0);
        const old = best.get(key(c));
        if (old && old.cost <= cost) continue;
        const next: Node = { cell: c, cost, from: n, covers: n.covers + (cover ? 1 : 0), cover };
        best.set(key(c), next);
        open.push(next);
      }
    }
  }
  return null;
}

/**
 * The way out of a run for a body at `pos` (pure), within `ring`: on foot to dry ground where there is such a way (against the
 * run, as a rule); else, with `blocks` carried, to dry ground over lava cells covered first (COVER_MOST at most); else on foot
 * to water that runs to no lava (the source's own cell, a pool). Null: none, or the body stands in no cell (in the air, in lava).
 */
export function runWayOut(lookup: Lookup, pos: Vec3Like, options: { blocks?: number; ring?: number } = {}): RunWay | null {
  const start = runStart(lookup, pos);
  if (!start) return null;
  const ring = options.ring ?? RUN_RING;
  const blocks = Math.min(options.blocks ?? 0, COVER_MOST);
  return search(lookup, start, 0, ring, false) ?? (blocks > 0 ? search(lookup, start, blocks, ring, false) : null) ?? search(lookup, start, 0, ring, true);
}

/** The blocks carried that a way may be built of (pillar.ts PILLAR_BLOCKS, as the lava's escape uses). */
export function coverBlocks(bot: Bot): number {
  return bot.inventory.items().reduce((n, i) => n + (PILLAR_BLOCKS.includes(i.name) ? i.count : 0), 0);
}

/**
 * Whether the body is carried toward lava by a run now, for the reaction (the tick's read): in water, no key held by whoever
 * steers (a walk, a skill's stand with its sneak), none of the skills that stand in their own water in flight, and the run carries
 * a body left alone into lava. The pull, or null.
 */
export function carriedToLava(bot: Bot): WaterPull | null {
  if (!runLipKnobs.leave) return null;
  for (const k of ["forward", "back", "left", "right", "jump", "sneak"] as const) if (bot.getControlState(k)) return null;
  return runToLava(bot);
}

/** The run the body is in that carries a body left alone into lava (its pull), but while a skill stands in its own water. */
function runToLava(bot: Bot): WaterPull | null {
  if (!bot.entity || !(bot.entity as unknown as { isInWater?: boolean }).isInWater || typeof bot.blockAt !== "function") return null;
  if (callsInFlight(bot).some((name) => OWN_WATER.has(name))) return null;
  return waterPullsIntoLava((p) => bot.blockAt(p), bot.entity.position);
}

/** The words for a run with no way out of it (`where`: the run; `carried`: the blocks carried for a way over the lava). */
function noWayWords(where: string, carried: number): string {
  return `no way out of ${where} found within ${RUN_RING} blocks (on foot through water one deep${carried > 0 ? `, or over at most ${COVER_MOST} lava cells covered with carried blocks` : "; no blocks carried to cover the lava with"}): held at the edge by a sneak meanwhile. Dig or build a way out from here (mc.mine, mc.place), or take the water's source up with a bucket`;
}

/**
 * The look before the body is taken (the tick's): null where a way out is there now; else the note for the model, and the body
 * is left to whoever steers it (with no way to walk, a reaction would only cut the dig or the build the model gets out by).
 */
export function noWayOutOfRun(bot: Bot, pull: WaterPull): string | null {
  const carried = runLipKnobs.build ? coverBlocks(bot) : 0;
  if (runWayOut((p) => bot.blockAt(p), bot.entity.position, { blocks: carried })) return null;
  return `standing in water that runs into the lava at ${fmt(pull.lava)}, ${pull.blocks} blocks on; ${noWayWords("it", carried)}`;
}

/** The reaction's words for why it began. */
export function leaveRunWhy(pull: WaterPull): string {
  return `standing in water that runs into the lava at ${fmt(pull.lava)}, ${pull.blocks} blocks on: out of the run`;
}

/** The middle of the body within the cell's column, on its level. */
function inCell(bot: Bot, c: Vec3): boolean {
  const p = bot.entity.position;
  return Math.floor(p.x) === c.x && Math.floor(p.z) === c.z && Math.abs(p.y - c.y) < 0.6;
}

/** How far to the side of the cell's middle a body may stand for the step up: its box then fits a gap one cell wide. */
const STEP_ALIGNED = 0.2;

/**
 * The steering of a step up out of a run onto `cell` from the cell `from` beside it (pure; lab-measured, lavaGuardLip1.test.ts):
 * where to look, and whether to press the jump. The run pushes a body along the bank, past a gap one cell wide, faster than a
 * straight walk at the gap corrects, so the look leans against the body's offset along the bank (and a little up the run), and
 * the jump is pressed only with the box in line with the cell.
 */
export function stepUpAim(pos: Vec3Like, from: Vec3, cell: Vec3, push: Vec3Like): { look: { x: number; z: number }; jump: boolean } {
  const d = { x: Math.sign(cell.x - from.x), z: Math.sign(cell.z - from.z) };
  // Along the bank: the axis across the step.
  const side = { x: Math.abs(d.z), z: Math.abs(d.x) };
  const along = (v: { x: number; z: number }): number => v.x * side.x + v.z * side.z;
  const mid = { x: cell.x + 0.5, z: cell.z + 0.5 };
  const off = along(mid) - along(pos);
  if (pos.y >= cell.y - 0.01) return { look: mid, jump: false };
  // A little up the run of the middle: the hop's first ticks are in the water and drift with it.
  const lead = -Math.sign(along(push)) * 0.1;
  const lean = Math.max(-2.5, Math.min(2.5, 6 * (off + lead)));
  return { look: { x: pos.x + 2 * (d.x + side.x * lean), z: pos.z + 2 * (d.z + side.z * lean) }, jump: Math.abs(off) <= STEP_ALIGNED };
}

/**
 * A step up onto `cell` (its floor one over the feet's) from `from`, by the keys: forward held and the look steered
 * (stepUpAim), the jump held once the box is in line, until the body stands in the cell, or `ms`. Out of water one deep the
 * jump lifts the body only once it is pressed against the bank (the physics' swim up and its hop out of water; near lava the
 * guard presses the jump only then, lavaGuard.ts lip1), so the keys are held, not tapped: a walk that jumps from the ground
 * alone (fireWayOut.ts walkToCell) never leaves such water.
 */
async function ontoBank(ctx: ActionContext, from: Vec3, cell: Vec3, ms: number): Promise<boolean> {
  const { bot } = ctx;
  const lookup: Lookup = (p) => bot.blockAt(p);
  const steer = (): void => {
    const p = bot.entity.position;
    const aim = stepUpAim(p, from, cell, boxPush(lookup, p));
    void bot.lookAt(new Vec3(aim.look.x, p.y + 1.62, aim.look.z), true);
    bot.setControlState("jump", aim.jump);
  };
  try {
    bot.setControlState("sneak", false);
    steer();
    bot.setControlState("forward", true);
    const up = await waitFor(
      ctx,
      () => {
        if (inLavaNow(bot)) return true;
        const p = bot.entity.position;
        if (inCell(bot, cell) && bot.entity.onGround && Math.hypot(cell.x + 0.5 - p.x, cell.z + 0.5 - p.z) <= 0.35) return true;
        steer();
        return false;
      },
      ms,
      50
    );
    return up === true && !inLavaNow(bot);
  } finally {
    for (const k of ["forward", "jump"] as const) bot.setControlState(k, false);
  }
}

/**
 * lip1: out of a run that carries the body to lava (the reaction leave_run): the way of runWayOut walked cell by cell by the keys,
 * a cell with no floor covered first from the edge before it, sneaking. The line for the model: where it stands now and how it
 * got there, or why it is still in the run ("no way out ..." first when none was found).
 */
export async function leaveRun(ctx: ActionContext, options: { build?: boolean } = {}): Promise<string> {
  const { bot } = ctx;
  const lookup: Lookup = (p) => bot.blockAt(p);
  const pull = waterPullsIntoLava(lookup, bot.entity.position);
  const where = pull ? `the water's run to the lava at ${fmt(pull.lava)}` : "the water's run";
  const carried = runLipKnobs.build && options.build !== false ? coverBlocks(bot) : 0;
  const way = runWayOut(lookup, bot.entity.position, { blocks: carried });
  // The world changed between the tick's look (noWayOutOfRun) and here.
  if (!way) return noWayWords(where, carried);
  const end = way.cells[way.cells.length - 1];
  const covered: Vec3[] = [];
  let block: string | null = null;
  try {
    for (const cell of way.cells) {
      throwIfAborted(ctx);
      if (inLavaNow(bot)) return `in lava on the way out of ${where}: left to the lava's reflex`;
      const building = way.cover.some((c) => c.equals(cell)) && !isSolid(bot.blockAt(cell.offset(0, -1, 0)));
      if (building) {
        const into = cell.offset(0, -1, 0);
        block = escapeBlock(bot);
        if (!block) return `still in ${where}: the blocks for the way out ran out at ${fmt(into)}${covered.length ? ` (${covered.length} set)` : ""}`;
        // At the edge, sneaking (the edge holds the box on the floor; over it the side of the floor's block comes into sight).
        bot.setControlState("sneak", true);
        let ok = await wallOff(ctx, into, block, true);
        if (!ok) {
          await toTheEdge(ctx, into, 1500);
          ok = await wallOff(ctx, into, escapeBlock(bot) ?? block, true);
        }
        if (!ok) return `still in ${where}: no face in sight to set a block into ${fmt(into)} against${covered.length ? ` (${covered.length} set before it)` : ""}`;
        covered.push(into);
      }
      const wet = waterDepth(bot.blockAt(cell)) >= 0 || (bot.entity as unknown as { isInWater?: boolean }).isInWater === true;
      // Onto a block over the lava and at the lava's side the last of the way at a sneak, to the middle and at rest (dry floor
      // only: against a run a sneak makes no way).
      const precise = !wet && (building || lavaBeside(lookup, cell));
      const here = runStart(lookup, bot.entity.position);
      const rise = !!here && cell.y > here.y;
      const got = rise ? ((await ontoBank(ctx, here, cell, 6000)) ? "done" : "stalled") : await walkToCell(ctx, cell, { ms: wet ? 7000 : 3000, sprint: false, done: (at) => at && (wet || bot.entity.onGround), stallMs: 2500, precise });
      if (got !== "done" && !inCell(bot, cell)) {
        const p = bot.entity.position;
        const held = waterPullsIntoLava(lookup, p);
        return `${held ? "still in" : "out of"} ${where}, short of the way's end ${fmt(end)}: the walk to ${fmt(cell)} ${got === "time" ? "ran out of time" : "made no way"} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})${covered.length ? `; ${covered.length} ${block} set into the lava` : ""}`;
      }
    }
  } finally {
    // Every key let go, the sneak too: at a lip the guard's own sneak holds a body nobody steers (lavaGuard.ts).
    bot.clearControlStates();
  }
  const how = covered.length > 0 ? `${covered.length} ${block} set into the lava at ${covered.map(fmt).join(", ")} and over ${covered.length === 1 ? "it" : "them"}` : "on foot against the run";
  return `out of ${where}: ${how} to ${way.dry ? "dry ground" : "water that runs to no lava"} at ${fmt(end)}`;
}

/**
 * lip1: a walk's first step (nav.ts runGoal; a program's walk, not a reaction's): begun in a run that carries the body to lava,
 * out of the run on foot first, by the reaction's own way with nothing built, and the walk is planned from where that ends. The
 * plan from a cell of the run does not get out of it: under the open sky the plugin sets a block beside the run and jumps onto
 * it out of the water, a jump a wading body in the guard's reach does not get (lavaGuard.ts lipKnobs.wade); the guard then held
 * the walk at the lip through its replans, "the way runs into lava" (the server test's walk from the lip, 3 of 3). What was
 * done, or null: not in such a run, in a skill's own water, or no way out of it on foot (the walk then plans as before).
 */
export async function outOfRunFirst(ctx: ActionContext): Promise<string | null> {
  const { bot } = ctx;
  if (!runLipKnobs.first || !runToLava(bot)) return null;
  if (!runWayOut((p) => bot.blockAt(p), bot.entity.position, { blocks: 0 })) return null;
  return leaveRun(ctx, { build: false });
}
