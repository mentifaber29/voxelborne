// Round golem1 (docs/phases/golem1.md): mc.fightGolem, the skill of the task mode `iron_golem` (src/core/taskModes.ts; its line
// is in MODE_SKILLS and the mode's pack tells the model of it). The owner, 2026-12-28: the bot builds an iron golem itself and
// beats it, with as little health lost as can be, so that it could do it without armour too; "a block built into the wall and
// fought from there so that it does not hit him, or 3 blocks up": measured first (golemStandsGolem1.itest.ts), the table is in
// the round's record.
//  - A golem of the bot's own hands never strikes its builder, struck or not: the game lets it take no player for its target. So
//    it is built (golemBuild.ts) and beaten on open ground by the body's ordinary fight (combat.ts attack).
//  - Any other golem (a village's, one somebody else built: the bot cannot tell which) strikes back for up to 21 and throws the
//    bot up. It is beaten from a hole one wide and two deep: its blow reaches 0.83 to the sides of its own body and not under its
//    feet, it is too wide to fall in, and from the hole the bot's eyes are half a block under the floor it stands on. The hole is
//    dug before the golem is touched, then the bot strikes it once, runs back and drops in; the golem follows to the rim.
// The drops are picked up at the end. golemPhase.ts keeps the reflexes from running from the golem of the call; every other mob
// is answered by them as ever, so another mob can still cut the call.
// golem1b (the first runs with a model): on a snowy slope the golem had walked up to the hole while it was dug, and the way back led
// past it: two blows. Laid on a test server, the golem set beside the hole at the last dig, the bot died of it in three fights of
// six. So the blow of the lure is struck only with the golem LURE_FROM or more from the hole, looked at again right before it, from
// the hole's side of the golem, from as far off as the sword reaches and with the sword in the hand already: the way back leads away
// from it, and the bot is quicker. A golem nearer than that is struck out of the hole when it stands in the sword's reach of it, else
// another hole is dug. A hole the golem did not come to is not lured to again when there is another.
// Knob golemFightKnobs.near (GOLEM1_NEAR=off: the line).
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countInventory, type Vec3Like } from "../core/worldState";
import { itemEntityIds, mine, pickUpNewDrops } from "./blocks";
import { attack, fightWeapon } from "./combat";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { buildGolem, golemKindOf, golemsNear } from "./golemBuild";
import { holeAt, planHole, type HolePlan } from "./golemHole";
import { heldHole, holdHole, isOwnGolem, ownGolems, setFoughtGolem } from "./golemPhase";
import type { GolemCell } from "./golemPlan";
import { healthLost, strikeFrom } from "./golemStrike";
import { equipUnlocked, gained } from "./items";
import { requirePos, runGoal, stopNavigation } from "./nav";
import { deathOf, isDead } from "./threats";

export interface FightGolemOptions {
  /** The golem to fight, by its entity id (mc.nearbyEntities). Default: the bot's own that is near, else one is built. */
  golem?: number;
  /** Where the golem that is built is to stand. */
  at?: Vec3Like;
  /** false: the golem is built and left alone (a task that asks for a golem, not for its death). Default true. */
  fight?: boolean;
}

export interface FightGolemResult {
  killed: boolean;
  /** The golem was the bot's own work. */
  own: boolean;
  /** Its entity id. */
  golem: number;
  /** How it was fought: on open ground, or from the hole; null: it was not. */
  stand: "open" | "hole" | null;
  /** Health lost from the first blow on. */
  healthLost: number;
  seconds: number;
  collected: Record<string, number>;
}

/** How often the bot goes out of the hole and strikes the golem anew when it lost interest or did not come. */
const LURES = 3;
/** Under this health no lure and no way on in a hole where the golem's blows land after all. */
const LEAVE_AT = 8;
const HOLE_FIGHT_MS = 90_000;
const HOLE_AWAY_MS = 12_000;
/** The golem at least this far from the hole's middle, across, when it is struck to lure it. */
const LURE_FROM = 5.5;
/** A golem this near the hole's middle is in the sword's reach from in it, and waited for there WAIT_IN_MS. */
const FROM_INSIDE = 3;
const WAIT_IN_MS = 4_000;
/** How many holes are dug at the most. */
const HOLES = 8;

export const golemFightKnobs = { near: (process.env.GOLEM1_NEAR ?? "on").trim().toLowerCase() !== "off" };

const v = (c: Vec3Like): Vec3 => new Vec3(c.x, c.y, c.z);

export async function fightGolem(ctx: ActionContext, options: FightGolemOptions = {}): Promise<FightGolemResult> {
  const { bot } = ctx;
  const began = Date.now();
  if (options.golem !== undefined && options.at !== undefined) throw new ActionError("invalid_argument", "golem (one that is there) and at (where one is to be built) do not go together");
  if (options.fight === false) {
    if (options.golem !== undefined) throw new ActionError("invalid_argument", "fight: false builds a golem; it does not go together with golem (one that is there)");
    const built = await buildGolem(ctx, options.at ? { at: requirePos(options.at, "at") } : {});
    return { killed: false, own: true, golem: built.id, stand: null, healthLost: 0, seconds: built.seconds, collected: {} };
  }
  let id = options.golem;
  if (id !== undefined && !golemsNear(bot).some((g) => g.id === id)) throw new ActionError("not_found", `no living iron golem ${String(id)} in sight`, { golem: id });
  if (id === undefined && options.at === undefined) id = nearestOwn(bot)?.id;
  if (id === undefined) id = (await buildGolem(ctx, options.at ? { at: requirePos(options.at, "at") } : {})).id;
  if (!fightWeapon(bot)) throw new ActionError("missing_item", "no sword and no axe carried to fight the iron golem with (it has 100 health)", { missing: { iron_sword: 1 }, golem: id });
  const own = isOwnGolem(bot, id);
  const hurt = healthLost(bot);
  setFoughtGolem(bot, id);
  try {
    const collected = own ? (await attack(ctx, id, { timeoutMs: 120_000 })).collected : await fromTheHole(ctx, id);
    return { killed: true, own, golem: id, stand: own ? "open" : "hole", healthLost: hurt.lost(), seconds: Math.round((Date.now() - began) / 100) / 10, collected };
  } finally {
    hurt.stop();
    setFoughtGolem(bot, null);
  }
}

function nearestOwn(bot: Bot): Entity | undefined {
  const mine = new Set(ownGolems(bot));
  return golemsNear(bot)
    .filter((g) => mine.has(g.id))
    .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
}

async function fromTheHole(ctx: ActionContext, id: number): Promise<Record<string, number>> {
  const { bot } = ctx;
  const golem = (): Entity => {
    const e = bot.entities[id];
    if (!e || isDead(bot, e)) throw new ActionError("not_found", "the iron golem went out of sight", { golem: id });
    return e;
  };
  const kindAt = (c: GolemCell) => golemKindOf(bot.blockAt(v(c)) as Block | null);
  const holeNow = (not?: HolePlan): HolePlan | null => {
    const feet = bot.entity.position.floored();
    const plans = planHole(kindAt, { from: { x: feet.x, y: feet.y, z: feet.z }, golem: golem().position });
    return plans.find((p) => !not || Math.abs(p.bottom.x - not.bottom.x) + Math.abs(p.bottom.z - not.bottom.z) >= 3) ?? null;
  };
  const before = countInventory(bot.inventory.slots);
  const known = itemEntityIds(bot);
  // A call that was cut in its hole goes on from there.
  const held = heldHole(bot, id);
  let hole = held ? holeAt(kindAt, { x: held.x, y: held.y + 2, z: held.z }) : null;
  let inside = hole !== null;
  const noGround = (): ActionError =>
    new ActionError("cannot_place", "no ground here to dig the hole in that the iron golem is fought from: full blocks 3 by 3, two deep, about level, 5 to 12 blocks from it and within 12 of you. Go to flatter ground on another side of it, or wait until it has walked on, and call again", { golem: id });
  const digNew = async (not?: HolePlan): Promise<HolePlan> => {
    if (++holes > HOLES) throw new ActionError("timeout", `the iron golem is still alive: ${HOLES} holes dug, and it walked up to each before it could be lured`, { golem: id });
    const next = holeNow(not);
    if (!next) throw noGround();
    await digHole(ctx, next);
    return next;
  };
  let holes = 0;
  if (!hole) hole = await digNew();
  for (let lure = 1; ; ) {
    throwIfAborted(ctx);
    const away = (): number => across(golem().position, hole as HolePlan);
    // In the hole already (a call that goes on), or the golem beside it: struck from in it, no lure.
    const near: boolean = inside || (golemFightKnobs.near && away() <= FROM_INSIDE);
    if (!near && golemFightKnobs.near && (away() < LURE_FROM || !(await strikeOnce(ctx, golem(), hole)))) {
      // It has walked up to the hole: not struck. Beside it now, it is struck from in it; else another hole.
      if (away() > FROM_INSIDE) hole = await digNew(hole);
      continue;
    }
    if (!near && !golemFightKnobs.near) await strikeOnce(ctx, golem(), null);
    if (!inside) await runGoal(ctx, new goals.GoalBlock(hole.bottom.x, hole.bottom.y, hole.bottom.z), 15_000, "run back into the hole");
    stopNavigation(bot);
    const last = golem().position.clone();
    // Whatever cuts the call from here on leaves the bot in the hole, the safest place there is.
    holdHole(bot, id, hole.bottom);
    const end = await strikeFrom(ctx, golem(), { maxMs: HOLE_FIGHT_MS, awayMs: near ? WAIT_IN_MS : HOLE_AWAY_MS, leaveAt: LEAVE_AT });
    if (end.how === "dead" || end.how === "hurt" || end.how === "gone") holdHole(bot, id, null);
    if (end.how === "dead") {
      const at = deathOf(bot, id)?.position ?? last;
      await pickUpNewDrops(ctx, new Vec3(at.x, at.y, at.z), known);
      return gained(before, countInventory(bot.inventory.slots));
    }
    if (end.how === "hurt") throw new ActionError("failed", `the fight with the iron golem ended at health ${Math.round(bot.health)}: its blows (or another mob's) reached the hole`, { golem: id, ...end });
    if (end.how === "gone") throw new ActionError("not_found", "the iron golem went out of sight", { golem: id, ...end });
    if (end.how === "time" || (!near && lure >= LURES)) throw new ActionError("timeout", `the iron golem is still alive: ${end.blows} blows struck, and it stayed out of reach of the hole`, { golem: id, ...end });
    if (!near) lure++;
    inside = false;
    holdHole(bot, id, null);
    // The way out may have opened a wall of the hole, or set a block into it.
    const top = { x: hole.bottom.x, y: hole.bottom.y + 2, z: hole.bottom.z };
    await runGoal(ctx, new goals.GoalBlock(hole.beside.x, hole.beside.y, hole.beside.z), 20_000, "climb out of the hole");
    const same = holeAt(kindAt, top);
    if (golemFightKnobs.near && !near && holeNow(hole)) hole = await digNew(hole);
    else if (same) await digHole(ctx, (hole = same));
    else hole = await digNew();
  }
}

const across = (p: Vec3Like, hole: HolePlan): number => Math.hypot(p.x - hole.bottom.x - 0.5, p.z - hole.bottom.z - 0.5);

/** The hole's two blocks dug from beside it. */
async function digHole(ctx: ActionContext, hole: HolePlan): Promise<void> {
  const { bot } = ctx;
  await runGoal(ctx, new goals.GoalBlock(hole.beside.x, hole.beside.y, hole.beside.z), 20_000, "walk to the ground for the hole");
  for (const c of hole.dig) {
    if (bot.blockAt(v(c))?.boundingBox !== "empty") await mine(ctx, c, { allowNoDrop: true, vein: false, pickUp: false });
  }
}

/**
 * Up to the golem and one blow at it, from as far as a player's reach allows; with `hole` from that side of the golem, and only while
 * it is LURE_FROM or more from it: false, not struck, when it is not.
 */
async function strikeOnce(ctx: ActionContext, golem: Entity, hole: HolePlan | null): Promise<boolean> {
  const { bot } = ctx;
  const deadline = Date.now() + 20_000;
  const weapon = hole ? fightWeapon(bot) : null;
  if (weapon) await ctx.hand.run(() => equipUnlocked(ctx, weapon));
  for (let tries = 1; ; tries++) {
    throwIfAborted(ctx);
    const g = golem.position;
    let goal: goals.Goal = new goals.GoalNear(g.x, g.y, g.z, 2);
    if (hole) {
      const far = across(g, hole);
      const x = g.x + ((hole.bottom.x + 0.5 - g.x) / far) * 3;
      const z = g.z + ((hole.bottom.z + 0.5 - g.z) / far) * 3;
      goal = new goals.GoalNearXZ(Math.floor(x), Math.floor(z), Math.min(tries - 1, 2));
    }
    await runGoal(ctx, goal, 10_000, "walk up to the iron golem").catch((error: unknown) => {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    });
    // Not struck with the golem at the hole, nor from its far side: the way back would lead past it.
    if (hole && (across(golem.position, hole) < LURE_FROM || across(golem.position, hole) < across(bot.entity.position, hole) + 1)) {
      if (across(golem.position, hole) < LURE_FROM) return false;
      if (Date.now() > deadline) throw new ActionError("unreachable", "the iron golem could not be walked up to", { golem: golem.id });
      await sleep(ctx, 100);
      continue;
    }
    const end = await strikeFrom(ctx, golem, { maxMs: hole ? 700 : 1500, awayMs: hole ? 300 : 700, blows: 1 });
    if (end.blows > 0 || end.how === "dead") return true;
    if (Date.now() > deadline) throw new ActionError("unreachable", "the iron golem could not be walked up to", { golem: golem.id });
  }
}
