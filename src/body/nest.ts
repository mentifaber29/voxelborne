// Round nest1 (docs/phases/nest1.md): a whole run died in a web between three cave spider spawners of one mineshaft (10, 16 and 24
// blocks apart), sent in by spawners.ts's break_spawner three times in 40 s, each time at whichever spawner was nearest. The owner's
// words after it (2026-12-28, translated): with several spawners in sight away from there at once and round that area; "if there are
// more spawners somewhere else that is irrelevant when they are behind corners"; a single one broken as fast as possible.
//
// A nest is two or more cave spider spawners within NEST_SPAN of each other (their reaches overlap: there is ground on which both spawn
// at once) that the bot has had in line of sight (spawners.ts Spawner.sighted, read by rays in both perception profiles: the open
// profile notes spawners through walls, and one that was never seen makes no nest). Seen once is enough: a nest stays one when a wall
// comes between, until a spawner of it is gone. Cave spiders only: the other kinds' spawners are dungeons', broken at the first try in
// most runs (8g, 8p, 20e). One the model keeps (mc.keepSpawner) is in no nest.
// In a nest: no break_spawner, one under way cut; within the reach of one of its spawners the walk out of every reach (leave_nest); the
// strip mine's stair and tunnel do not go into the reach and start again out of it (descend.ts, stripPlan.ts, stripMine.ts); the walks go
// round it where they can (keepPathsOutOfNests); mc.goTo and mc.mine of a place in the reach are refused with the reason, and mc.collect
// leaves its blocks (refuseIntoNest, nestKeepsOut), else the body leaves and the model goes back in, over and over. The model is told
// once what it is and where its reach ends; where it goes on is its own.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Vec3Like } from "../core/worldState";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { runGoal } from "./nav";
import { isKeptSpawner, knownSpawners, offSpawner, type Spawner } from "./spawners";

export const nestKnobs = {
  /** The rule (NEST1=off: the line, the nearest spawner broken whatever stands beside it). */
  on: (process.env.NEST1 ?? "on").trim().toLowerCase() !== "off"
};

/** spawners.ts SPAWNER_REACH, written out: the two files load each other, and it is needed while this one loads (nest1.test.ts holds them equal). */
const SPAWNER_REACH = 16;
/** Two spawners this near each other have reaches that overlap. */
export const NEST_SPAN = 2 * SPAWNER_REACH;
/** The walk out ends this far from every spawner of the nest (a player within SPAWNER_REACH is what makes them spawn). */
export const NEST_CLEAR = SPAWNER_REACH + 4;
/** A step within the reach of a nest's spawner costs a walk from outside this much more (outpost.ts STEP_COST). */
export const NEST_STEP_COST = 3;
export const LEAVE_NEST_MS = 45_000;
/** After a walk out that did not get out, not again before this: the fights and flights as on the line meanwhile. */
export const LEAVE_NEST_AGAIN_MS = 10_000;
/** From inside a nest's reach (a walk out that failed) a place counts as deeper in once it is this much nearer its nearest spawner. */
export const NEST_DEEPER = 2;
/** A block this near the eyes is dug from where the bot stands (nav.ts BLOCK_REACH), so from outside the reach no walk into it. */
const DIG_REACH = 4.5;
/** The known spawners are read for a nest this often. */
const LOOK_MS = 1000;

export interface Nest {
  spawners: Spawner[];
}

const keyOf = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;
const apart = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The nests among the spawners (pure): groups of two or more sighted cave spider spawners, each within NEST_SPAN of another of its group. */
export function nestsOf(spawners: readonly Spawner[]): Nest[] {
  const live = spawners.filter((s) => !s.lit && s.sighted === true && s.kind === "cave_spider");
  const out: Nest[] = [];
  const taken = new Set<string>();
  for (const s of live) {
    if (taken.has(keyOf(s))) continue;
    const group = [s];
    for (let i = 0; i < group.length; i++) for (const o of live) if (!group.includes(o) && apart(group[i], o) <= NEST_SPAN) group.push(o);
    if (group.length < 2) continue;
    for (const g of group) taken.add(keyOf(g));
    out.push({ spawners: group });
  }
  return out;
}

/** The distance from a point (feet) to the nest's nearest spawner. */
export function offNest(nest: Nest, p: Vec3Like): number {
  return Math.min(...nest.spawners.map((s) => offSpawner(s, p)));
}

/** Whether a walk or dig of the model's at `target` goes into the nest (pure): from outside any place in its reach, from inside one deeper in (the way out stays free). */
export function intoNest(nest: Nest, here: Vec3Like, target: Vec3Like): boolean {
  const to = offNest(nest, target);
  if (to > SPAWNER_REACH) return false;
  const from = offNest(nest, here);
  return from > SPAWNER_REACH || to < from - NEST_DEEPER;
}

interface Book {
  quietUntil: number;
  told: Set<string>;
  watching: boolean;
}
const books = new WeakMap<Bot, Book>();
function bookOf(bot: Bot): Book {
  let b = books.get(bot);
  if (!b) books.set(bot, (b = { quietUntil: 0, told: new Set(), watching: false }));
  return b;
}

export function forgetNests(bot: Bot): void {
  const b = bookOf(bot);
  b.quietUntil = 0;
  b.told.clear();
}

export function knownNests(bot: Bot): Nest[] {
  if (!nestKnobs.on) return [];
  const known = knownSpawners(bot);
  return known.length < 2 ? [] : nestsOf(known.filter((s) => !isKeptSpawner(bot, s)));
}

/** The nest this spawner belongs to, or null. */
export function nestWith(bot: Bot, s: Vec3Like): Nest | null {
  return knownNests(bot).find((n) => n.spawners.some((o) => keyOf(o) === keyOf(s))) ?? null;
}

function words(nest: Nest): string {
  return `${nest.spawners.length} cave spider spawners near each other at ${nest.spawners.map((s) => `(${s.x}, ${s.y}, ${s.z})`).join(", ")}`;
}

/** Told the model once a nest (and again once it has grown): the text, or null. */
export function nestNews(bot: Bot): string | null {
  const book = bookOf(bot);
  for (const n of knownNests(bot)) {
    const key = n.spawners.map(keyOf).sort().join(" ");
    if (book.told.has(key)) continue;
    book.told.add(key);
    return `a nest: ${words(n)}. Within ${SPAWNER_REACH} blocks of them several spawn cave spiders at once, more than a fight ends. The body does not break these: it leaves at once and keeps its stairs and walks out of their reach, and mc.goTo or mc.mine of a place in it is refused. Go on ${NEST_CLEAR} or more blocks from all of them`;
  }
  return null;
}

/** Looks every LOOK_MS for a nest among the known spawners and tells each once through `report`; the trace gets "nest_seen". Stops when the bot ends. */
export function watchNests(bot: Bot, report: (detail: string) => void): void {
  const book = bookOf(bot);
  if (book.watching) return;
  book.watching = true;
  const timer = setInterval(() => {
    try {
      const news = bot.entity ? nestNews(bot) : null;
      if (!news) return;
      report(news);
      (bot.emit as (event: string, data: unknown) => boolean)("nest_seen", { nests: knownNests(bot).map((n) => n.spawners.map((s) => ({ x: s.x, y: s.y, z: s.z }))) });
    } catch {
      // a look that failed is no reason to stop looking
    }
  }, LOOK_MS);
  timer.unref?.();
  bot.once("end", () => {
    clearInterval(timer);
    book.watching = false;
  });
}

/** The tick's question: the bot stands in a nest's reach, with why it leaves, or null. */
export function leaveNestWanted(bot: Bot, now = Date.now()): { nest: Nest; why: string } | null {
  if (!bot.entity || now < bookOf(bot).quietUntil) return null;
  const p = bot.entity.position;
  for (const nest of knownNests(bot)) {
    const d = offNest(nest, p);
    if (d <= SPAWNER_REACH) return { nest, why: `${words(nest)}, the nearest ${Math.round(d * 10) / 10} off: out of their reach at once, not in among them` };
  }
  return null;
}

/** Everywhere NEST_CLEAR or more from every spawner of the nest. */
class OutOfNest extends goals.Goal {
  constructor(private readonly nest: Nest) {
    super();
  }
  private off(n: Vec3Like): number {
    return offNest(this.nest, { x: n.x + 0.5, y: n.y, z: n.z + 0.5 });
  }
  heuristic(node: Vec3Like): number {
    return Math.max(0, NEST_CLEAR - this.off(node));
  }
  isEnd(node: Vec3Like): boolean {
    return this.off(node) >= NEST_CLEAR;
  }
  hasChanged(): boolean {
    return false;
  }
  isValid(): boolean {
    return true;
  }
}

/** The walk out of the nest's reach: on open ground first (no dig, no block set), then with the body's own digs. */
export async function leaveNest(ctx: ActionContext, nest: Nest): Promise<string> {
  const { bot } = ctx;
  const from = Math.round(offNest(nest, bot.entity.position));
  const usual = bot.pathfinder.movements;
  const open = Object.assign(Object.create(Object.getPrototypeOf(usual)) as typeof usual, usual) as typeof usual & { canDig: boolean; allow1by1towers: boolean; allowSprinting: boolean; scafoldingBlocks: number[] };
  open.canDig = false;
  open.allow1by1towers = false;
  open.allowSprinting = true;
  open.scafoldingBlocks = [];
  let why = "";
  const t0 = Date.now();
  for (const m of [open, usual]) {
    if (offNest(nest, bot.entity.position) >= SPAWNER_REACH + 1) break;
    bot.pathfinder.setMovements(m);
    try {
      await runGoal(ctx, new OutOfNest(nest), 20_000, "out of the spawners' reach");
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      why = error instanceof Error ? error.message.slice(0, 120) : String(error);
    } finally {
      bot.pathfinder.setMovements(usual);
    }
  }
  const now = offNest(nest, bot.entity.position);
  const out = now > SPAWNER_REACH;
  if (!out) bookOf(bot).quietUntil = Date.now() + LEAVE_NEST_AGAIN_MS;
  return `${out ? "out of" : "not out of"} the reach of ${words(nest)}: ${from} to ${Math.round(now)} blocks from the nearest in ${((Date.now() - t0) / 1000).toFixed(1)} s${!out && why ? `; ${why}` : ""}${out ? `; keep ${NEST_CLEAR} or more from them` : ""}`;
}

/** For the strip mine's stair and tunnel (descend.ts stepHazard, stripMine.ts): the step from `feet` to `to` goes into a nest's reach, or deeper into it. */
export function stepIntoNest(bot: Bot, feet: Vec3Like, to: Vec3Like): { at: Vec3Like; text: string } | null {
  const mid = (c: Vec3Like): Vec3Like => ({ x: c.x + 0.5, y: c.y, z: c.z + 0.5 });
  for (const nest of knownNests(bot)) {
    const d = offNest(nest, mid(to));
    if (d <= SPAWNER_REACH + 1 && d < offNest(nest, mid(feet))) {
      const s = [...nest.spawners].sort((a, b) => offSpawner(a, mid(to)) - offSpawner(b, mid(to)))[0];
      return { at: { x: s.x, y: s.y, z: s.z }, text: `a nest's reach: ${words(nest)}` };
    }
  }
  return null;
}

/** For the strip mine's new start: a column whose whole way down keeps out of every nest's reach. */
export function columnClearOfNests(bot: Bot, p: Vec3Like): boolean {
  return knownNests(bot).every((n) => n.spawners.every((s) => (s.y > p.y ? offSpawner(s, p) : Math.hypot(s.x - p.x, s.z - p.z)) >= SPAWNER_REACH + 1));
}

/** The walks' rule: a step into a nest's reach costs more while the bot is outside it: round it where there is a way round. */
export function keepPathsOutOfNests(bot: Bot): void {
  const movements = bot.pathfinder?.movements as unknown as { exclusionAreasStep?: Array<(block: { position?: Vec3Like }) => number> } | undefined;
  if (!movements?.exclusionAreasStep) return;
  let cached: { at: number; nests: Nest[] } = { at: 0, nests: [] };
  movements.exclusionAreasStep.push((block) => {
    if (!nestKnobs.on || !block.position || !bot.entity) return 0;
    const now = Date.now();
    if (now - cached.at > 250) {
      const p = bot.entity.position;
      cached = { at: now, nests: knownNests(bot).filter((n) => offNest(n, p) > SPAWNER_REACH) };
    }
    // One wider than the reach: a way along its rim went 15.6 off, and leave_nest cut the walk there.
    return cached.nests.some((n) => offNest(n, block.position!) <= SPAWNER_REACH + 1) ? NEST_STEP_COST : 0;
  });
}

/**
 * Throws unreachable when a walk (`walk`) or a dig of the model's at `target` goes into a nest (intoNest): refused with the reason, as a
 * walk into a pillager outpost is (outpost.ts refuseIntoOutpost). A block dug from where the bot stands outside the reach is no walk into it.
 */
export function refuseIntoNest(bot: Bot, target: Vec3Like, what: string, walk = true): void {
  if (!bot.entity) return;
  const here = bot.entity.position;
  const nest = knownNests(bot).find((n) => intoNest(n, here, target));
  if (!nest) return;
  if (!walk && offNest(nest, here) > SPAWNER_REACH && Math.hypot(target.x + 0.5 - here.x, target.y + 0.5 - (here.y + 1.62), target.z + 0.5 - here.z) <= DIG_REACH) return;
  throw new ActionError(
    "unreachable",
    `${what}: into a nest of ${words(nest)} (${Math.round(offNest(nest, target))} blocks from the nearest): within ${SPAWNER_REACH} blocks of them several spawn cave spiders at once, and the body leaves at once. Take a place ${NEST_CLEAR} or more blocks from all of them. Only if you mean to go in all the same: mc.keepSpawner on each of them first, the body then neither leaves nor breaks them`,
    { nest: nest.spawners.map((s) => ({ x: s.x, y: s.y, z: s.z })) }
  );
}

/** For mc.collect (blocks.ts), as outpost.ts collectKeepsOut: a block that lies in a nest, or deeper in from inside it, is left. */
export function nestKeepsOut(bot: Bot, p: Vec3Like): boolean {
  if (!nestKnobs.on || !bot.entity) return false;
  const here = bot.entity.position;
  return knownNests(bot).some((n) => intoNest(n, here, p));
}
