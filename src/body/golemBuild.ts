// Round golem1 (docs/phases/golem1.md): an iron golem built by the bot's own hands, and one mended with iron ingots. The owner,
// 2026-12-28: the bot is to build an iron golem itself and then beat it (golemFight.ts), and in a round of its own to have one
// beat a wither while it keeps the golem alive. Both begin here, so this file knows nothing of either fight.
//  - buildGolem: finds the ground (golemPlan.ts, the pure half, says what the game takes for a golem and why the T is laid flat),
//    or takes the place the caller names for the golem to come out on; crafts the iron blocks that are short of the ingots
//    carried; digs the plants in the way; sets the four iron blocks from the far end to the near one and the head last, all by
//    clicks on faces the eyes see (vanilla.ts). The head is a carved pumpkin or a jack o'lantern; with neither, a pumpkin is set
//    and carved where it stands with the shears. A build that was cut is gone on with: iron blocks that stand in the T count.
//  - Which golem is the bot's: the one that was not there before the head's click and comes out in the foot's cell. Its entity id
//    is noted (golemPhase.ts); the game's flag of a player's golem is not read for it, since no player sees that flag.
//  - healGolem: one click with an iron ingot gives a golem 25 of its 100 health back and uses the ingot up; at full health the
//    click does nothing and the ingot stays. How hurt a golem is a player sees by its cracks (golemCracks); `cracks` says that.
// Errors, by code: missing_item (data.missing: how many of which item), cannot_place (no ground for it, or a block that could not
// be set), failed (the T stands and no golem came), not_found and unreachable (the golem to be mended), and craft's own.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countInventory, type Vec3Like } from "../core/worldState";
import { mine, place, REPLACEABLE } from "./blocks";
import { guarded, throwIfAborted, waitFor, type ActionContext } from "./context";
import { craft } from "./crafting";
import { ActionError } from "./errors";
import { noteOwnGolem } from "./golemPhase";
import { golemCracks, golemNeeds, planGolem, type GolemCell, type GolemCellKind, type GolemPlan } from "./golemPlan";
import { equipUnlocked, inventoryCount } from "./items";
import { requirePos, runGoal, stopNavigation } from "./nav";
import { isDead } from "./threats";
import { entityInReach } from "./vanilla";

export interface BuildGolemOptions {
  /** The cell the golem is to come out on (its feet), on level ground of full blocks. Default: the nearest place with the room. */
  at?: Vec3Like;
}

export interface BuiltGolem {
  /** The golem's entity id. */
  id: number;
  /** Where it came out. */
  at: Vec3Like;
  /** Iron blocks crafted for it. */
  crafted: number;
  seconds: number;
}

const LIQUID = new Set(["water", "lava", "bubble_column"]);
const AIR = new Set(["air", "cave_air", "void_air"]);
/** The client's metadata field of a living thing's health. */
const LIVING_HEALTH = 9;
const v = (c: Vec3Like): Vec3 => new Vec3(c.x, c.y, c.z);
const fmt = (c: Vec3Like): string => `(${c.x}, ${c.y}, ${c.z})`;
const listed = (missing: Record<string, number>): string =>
  Object.entries(missing)
    .map(([name, n]) => `${n} ${name}`)
    .join(", ");

/** A cell as the plan reads it. */
export function golemKindOf(block: Pick<Block, "name" | "boundingBox" | "shapes"> | null): GolemCellKind {
  if (!block || LIQUID.has(block.name)) return "other";
  if (AIR.has(block.name)) return "air";
  if (block.name === "iron_block") return "iron";
  if (block.name === "pumpkin") return "pumpkin";
  if (REPLACEABLE.has(block.name) || (block.boundingBox === "empty" && (block.shapes ?? []).length === 0)) return "clear";
  const s = block.shapes;
  const full = block.boundingBox === "block" && Array.isArray(s) && s.length === 1 && s[0][0] === 0 && s[0][1] === 0 && s[0][2] === 0 && s[0][3] === 1 && s[0][4] === 1 && s[0][5] === 1;
  return full ? "full" : "other";
}

export const golemsNear = (bot: Bot): Entity[] => Object.values(bot.entities).filter((e) => e.name === "iron_golem" && e.isValid !== false && !!e.position && !isDead(bot, e));

export function golemHealth(entity: Entity): number | null {
  const health = (entity.metadata as unknown[] | undefined)?.[LIVING_HEALTH];
  return typeof health === "number" ? health : null;
}

const HEADS = new Set(["carved_pumpkin", "jack_o_lantern"]);
const NO_BODY = new Set(["object", "orb", "projectile"]);
/** Of the type "other", as the boats are: the server sets a block where they lie (wither1: a freshly dug room had "no place"). */
const LIES_THERE = new Set(["item", "experience_orb"]);
/** Whether a creature (not the bot), a boat or a minecart reaches into a cell: the server sets no block there. */
export function standsIn(bot: Bot, c: Vec3Like): boolean {
  return Object.values(bot.entities).some((e) => {
    if (e === bot.entity || !e.position || e.isValid === false || LIES_THERE.has(e.name ?? "") || (NO_BODY.has(e.type) && !/boat|raft|minecart/.test(e.name ?? ""))) return false;
    const half = (e.width ?? 0) / 2;
    const p = e.position;
    return p.x + half > c.x && p.x - half < c.x + 1 && p.z + half > c.z && p.z - half < c.z + 1 && p.y + (e.height ?? 0) > c.y && p.y < c.y + 1;
  });
}

/** Builds an iron golem by the bot's own hands (see the header). */
export async function buildGolem(ctx: ActionContext, options: BuildGolemOptions = {}): Promise<BuiltGolem> {
  const { bot } = ctx;
  const began = Date.now();
  const foot = options.at ? requirePos(options.at, "at").floored() : undefined;
  const kindAt = (c: GolemCell): GolemCellKind => (standsIn(bot, c) ? "other" : golemKindOf(bot.blockAt(v(c)) as Block | null));
  const feet = (): GolemCell => {
    const p = bot.entity.position;
    return { x: Math.floor(p.x), y: Math.floor(p.y + 0.2), z: Math.floor(p.z) };
  };
  const plansNow = (): GolemPlan[] => {
    const { plans, why } = planGolem(kindAt, { from: feet(), ...(foot ? { foot: { x: foot.x, y: foot.y, z: foot.z } } : {}) });
    if (plans.length === 0) {
      const elsewhere = foot ? planGolem(kindAt, { from: feet() }).plans[0]?.foot : undefined;
      throw new ActionError(
        "cannot_place",
        `${foot ? `no iron golem can be built to stand at ${fmt(foot)}` : "no ground for an iron golem within 10 blocks"}: ${why}. It is laid out flat: level ground of full blocks, 3 wide and 4 long, with 3 of air over it${elsewhere ? `. Near you one can stand at ${fmt(elsewhere)}: call without \`at\`, and the ground is found for you` : ""}`,
        { why, ...(elsewhere ? { fits: elsewhere } : {}), ...(foot ? { at: { x: foot.x, y: foot.y, z: foot.z } } : {}) }
      );
    }
    return plans;
  };
  const needsOf = (plan: GolemPlan): ReturnType<typeof golemNeeds> => {
    const needs = golemNeeds(countInventory(bot.inventory.slots), plan.iron.length, plan.pumpkinSet);
    if (Object.keys(needs.missing).length > 0) {
      throw new ActionError("missing_item", `an iron golem needs 4 iron_block (36 iron_ingot) and a carved_pumpkin (or a pumpkin and shears); short of ${listed(needs.missing)}`, { missing: needs.missing });
    }
    return needs;
  };

  // The ground and the materials looked at before anything is made or walked.
  const first = needsOf(plansNow()[0]);
  if (first.craft > 0) await craft(ctx, "iron_block", first.craft, undefined, true);

  // Planned again: the craft may have walked to a table, or set one down.
  let last: ActionError | null = null;
  for (const plan of plansNow().slice(0, 3)) {
    throwIfAborted(ctx);
    try {
      await toStand(ctx, plan.stand);
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      last = error;
      continue;
    }
    const needs = needsOf(plan);
    // Every cell of the T and beside it cleared before the first iron stands, and looked at twice: later a dig at a plant
    // behind an arm would take the arm out of its way (measured).
    for (let look = 0; look < 2; look++) {
      for (const c of [...plan.iron, ...(plan.pumpkinSet ? [] : [plan.head]), ...plan.beside]) {
        if (kindAt(c) === "clear") await mine(ctx, c, { allowNoDrop: true, pickUp: false });
      }
    }
    // A dig may have walked the body off its stand.
    await toStand(ctx, plan.stand);
    for (const c of plan.iron) await place(ctx, "iron_block", c, { stayPut: true, noLean: true });
    const id = await makeWithHead(ctx, plan, needs.head);
    if (id === null) {
      const cells = [plan.foot, ...plan.arms, plan.body, plan.head, ...plan.beside].map((c) => `${bot.blockAt(v(c))?.name ?? "?"} ${fmt(c)}`);
      throw new ActionError("failed", `the four iron blocks and the head are set and no iron golem came out at ${fmt(plan.foot)}: ${cells.join(", ")}`, { at: plan.foot, cells });
    }
    noteOwnGolem(bot, id);
    const at = bot.entities[id]?.position ?? v(plan.foot);
    return { id, at: { x: round1(at.x), y: round1(at.y), z: round1(at.z) }, crafted: first.craft, seconds: Math.round((Date.now() - began) / 100) / 10 };
  }
  throw last ?? new ActionError("cannot_place", "no place for an iron golem could be walked to");
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

async function toStand(ctx: ActionContext, stand: GolemCell): Promise<void> {
  const { bot } = ctx;
  const there = (): boolean => {
    const p = bot.entity.position;
    return Math.floor(p.x) === stand.x && Math.floor(p.z) === stand.z && Math.abs(p.y - stand.y) < 0.6;
  };
  if (!there()) await runGoal(ctx, new goals.GoalBlock(stand.x, stand.y, stand.z), 20000, `walk to ${fmt(stand)}, beside the place for the iron golem`);
  // The body's coast after a walk is over before the first click (mode9: a block is refused in a cell the body reaches into).
  await waitFor(ctx, () => bot.entity.onGround && Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) < 0.01, 600, 25);
}

/**
 * The head set (or carved) and the golem it makes. The body's `place` waits for the block it has set, and this one is gone the
 * moment it is there, so the click is the skill's own; what counts is the golem, not the click's answer.
 */
async function makeWithHead(ctx: ActionContext, plan: GolemPlan, head: "carved_pumpkin" | "jack_o_lantern" | "shears"): Promise<number | null> {
  const { bot } = ctx;
  const cell = v(plan.head);
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "iron_golem").map((e) => e.id));
  const born = (): Entity | null => golemsNear(bot).find((e) => !before.has(e.id) && Math.hypot(e.position.x - plan.foot.x - 0.5, e.position.z - plan.foot.z - 0.5) <= 2 && Math.abs(e.position.y - plan.foot.y) <= 2) ?? null;
  if (head === "shears" && !plan.pumpkinSet) await place(ctx, "pumpkin", plan.head, { stayPut: true, noLean: true });
  let refused = "";
  await ctx.hand.run(async () => {
    await equipUnlocked(ctx, head);
    stopNavigation(bot);
    const block = bot.blockAt(head === "shears" ? cell : cell.offset(0, -1, 0));
    if (!block) throw new ActionError("not_found", `the position ${fmt(plan.head)} is not loaded`);
    const click = head === "shears" ? bot.activateBlock(block) : bot.placeBlock(block, new Vec3(0, 1, 0));
    // The click's own wait is for a block that never stays: over as soon as the golem is there.
    await Promise.race([
      guarded(ctx, click, { timeoutMs: 3000, what: head === "shears" ? "carving the pumpkin" : `setting the ${head}` }).catch((error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        refused = error instanceof Error ? error.message : String(error);
      }),
      waitFor(ctx, born, 3000, 25)
    ]);
  });
  const golem = await waitFor(ctx, born, 3000, 25);
  // A click the client refused before it was sent is an error of its own; a server that took it and made no golem is null.
  if (!golem && refused && !HEADS.has(bot.blockAt(cell)?.name ?? "")) throw new ActionError("cannot_place", `the head could not be set at ${fmt(plan.head)}: ${refused.slice(0, 200)}`, { at: plan.head });
  return golem?.id ?? null;
}

export interface HealGolemOptions {
  /** How many ingots at the most, one click each. Default 1. */
  ingots?: number;
  /** Walk up to the golem when it is out of reach. Default true; false: unreachable then, with no step made. */
  walk?: boolean;
}

export interface HealedGolem {
  /** Ingots used up: 25 health each. */
  used: number;
  /** The last click did nothing: the golem is whole. */
  whole: boolean;
  /** How cracked it looks now: 0 whole or nearly, 1 under 75 health, 2 under 50, 3 under 25; null when it is not in sight. */
  cracks: 0 | 1 | 2 | 3 | null;
}

/** Mends an iron golem by a click with an iron ingot (see the header). */
export async function healGolem(ctx: ActionContext, id: number, options: HealGolemOptions = {}): Promise<HealedGolem> {
  const { bot } = ctx;
  const ingots = options.ingots ?? 1;
  if (!Number.isInteger(ingots) || ingots < 1) throw new ActionError("invalid_argument", `ingots must be a whole number from 1, got ${String(options.ingots)}`);
  const golemNow = (): Entity => {
    const e = golemsNear(bot).find((g) => g.id === id);
    if (!e) throw new ActionError("not_found", `no living iron golem ${id} near`, { id });
    return e;
  };
  let used = 0;
  let whole = false;
  while (used < ingots && !whole) {
    throwIfAborted(ctx);
    const golem = golemNow();
    if (inventoryCount(bot, "iron_ingot") === 0) {
      if (used > 0) break;
      throw new ActionError("missing_item", "no iron_ingot carried to mend the iron golem with", { missing: { iron_ingot: 1 } });
    }
    if (!entityInReach(bot, golem).ok) {
      if (options.walk !== false) await runGoal(ctx, new goals.GoalFollow(golem, 2), 15000, "walk up to the iron golem").catch((error: unknown) => {
        if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      });
      stopNavigation(bot);
      const reach = entityInReach(bot, golemNow());
      if (!reach.ok) throw new ActionError("unreachable", `the iron golem is out of reach: ${reach.why}`, { id });
    }
    const had = inventoryCount(bot, "iron_ingot");
    await ctx.hand.run(async () => {
      await equipUnlocked(ctx, "iron_ingot");
      await guarded(ctx, bot.activateEntity(golemNow()), { timeoutMs: 1500, what: "clicking the iron golem" });
    });
    if (await waitFor(ctx, () => inventoryCount(bot, "iron_ingot") < had, 700, 25)) used++;
    else whole = true;
  }
  const after = golemsNear(bot).find((g) => g.id === id);
  const health = after ? golemHealth(after) : null;
  return { used, whole, cracks: health === null ? null : golemCracks(health) };
}
