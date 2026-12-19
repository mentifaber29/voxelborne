import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { guarded, sleep, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { defaultNavTimeout, expectStepOff, requirePos, roundPos, runGoal, stopNavigation, walkHome } from "./nav";
import { kitRefusal, kitViewOf, netherKitCheck } from "./netherKit";
import { foodAheadNow, kitAheadOf } from "./netherOut";
import { netherFoodGateOf } from "./netherFirstFood";
import { wearGold } from "./headGear";
import { endGateOf, endGateRefusal, endKitAtPortal } from "./endKit";
import { withPortalZonesOff } from "./bastion";

const PORTAL = "nether_portal";
const END_PORTAL = "end_portal";
const SEARCH = 16;
/** A survival player has to stand in a portal for 80 ticks (4 s); one try waits this long. */
const IN_PORTAL_MS = 6500;
const ATTEMPTS = 3;
const TRANSFER_TIMEOUT_MS = 45000;
const ARRIVAL_TIMEOUT_MS = 20000;
/**
 * After a trip the server gives the player a portal cooldown of 10 ticks, and refreshes it on
 * every tick the player spends inside a portal. Only once the player has been out of every
 * portal that long can a portal take it anywhere; walking straight back in keeps it waiting
 * for ever.
 */
const COOLDOWN_MS = 1500;
/** When each bot last stepped out of a portal, to let the cooldown run out before going back in. */
const steppedOutAt = new WeakMap<Bot, number>();
const DANGER = new Set(["lava", "fire", "soul_fire", "magma_block", "campfire", "soul_campfire"]);

export interface PortalSide {
  dimension: string;
  position: Vec3Like;
}

export interface PortalResult {
  /** Where the bot stood in the portal it went into. */
  from: PortalSide;
  /** Where it arrived: inside the portal on the other side. */
  to: PortalSide;
  /** Where it stands now, a step out of the arrival portal (or still in it if there was no safe step). */
  position: Vec3Like;
}

const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

export function insidePortal(bot: Bot): boolean {
  const feet = bot.entity.position.floored();
  return bot.blockAt(feet)?.name === PORTAL || bot.blockAt(feet.offset(0, 1, 0))?.name === PORTAL;
}

/** The lowest portal block of the column, where the feet go. */
function bottomOf(bot: Bot, block: Block): Vec3 {
  let p = block.position.clone();
  while (bot.blockAt(p.offset(0, -1, 0))?.name === PORTAL) p = p.offset(0, -1, 0);
  return p;
}

/** A free cell next to the bot, outside every portal, on safe ground and with no lava beside it. */
function stepOutCell(bot: Bot): Vec3 | null {
  const feet = bot.entity.position.floored();
  const candidates: Vec3[] = [];
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        const cell = feet.offset(dx, dy, dz);
        const here = bot.blockAt(cell);
        const head = bot.blockAt(cell.offset(0, 1, 0));
        const floor = bot.blockAt(cell.offset(0, -1, 0));
        if (!here || !head || !floor) continue;
        if (here.boundingBox !== "empty" || head.boundingBox !== "empty" || floor.boundingBox !== "block") continue;
        if ([here, head].some((b) => b.name === PORTAL || DANGER.has(b.name) || b.name === "water") || DANGER.has(floor.name)) continue;
        const lavaBeside = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1), new Vec3(0, -1, 0)].some(
          (d) => bot.blockAt(cell.plus(d))?.name === "lava" || bot.blockAt(cell.offset(0, -1, 0).plus(d))?.name === "lava"
        );
        if (lavaBeside) continue;
        candidates.push(cell);
      }
    }
  }
  candidates.sort((a, b) => a.distanceTo(feet) - b.distanceTo(feet));
  return candidates[0] ?? null;
}

export async function stepOut(ctx: ActionContext): Promise<boolean> {
  const cell = stepOutCell(ctx.bot);
  if (!cell) return false;
  try {
    await runGoal(ctx, new goals.GoalBlock(cell.x, cell.y, cell.z), 8000, "step out of the portal");
  } catch (error) {
    if (error instanceof ActionError && error.code === "aborted") throw error;
    return false;
  }
  const out = !insidePortal(ctx.bot);
  if (out) steppedOutAt.set(ctx.bot, Date.now());
  return out;
}

/** Waits until the bot has been out of every portal long enough for the cooldown to run out. */
async function letCooldownPass(ctx: ActionContext): Promise<void> {
  const since = Date.now() - (steppedOutAt.get(ctx.bot) ?? 0);
  if (since < COOLDOWN_MS) await sleep(ctx, COOLDOWN_MS - since);
}

function nextWorld(ctx: ActionContext, from: string): Promise<void> {
  const { bot } = ctx;
  let poll: ReturnType<typeof setInterval> | undefined;
  let check: (() => void) | undefined;
  // Ended on the timeout and on an abort too (6u): left running, the poll kept a test file's process
  // alive for ever after a trip that never came (stronghold.itest hung over an hour on the pool).
  const stop = (): void => {
    if (poll !== undefined) clearInterval(poll);
    if (check) bot.removeListener("respawn", check);
  };
  const arrived = new Promise<void>((resolve) => {
    check = (): void => {
      if (normalizeDimension(bot.game?.dimension) !== from) {
        stop();
        resolve();
      }
    };
    poll = setInterval(check, 100);
    bot.on("respawn", check);
  });
  return guarded(ctx, arrived, { timeoutMs: TRANSFER_TIMEOUT_MS, what: "going through the portal", cancel: stop });
}

/**
 * Walks into the nearest nether portal (or the one at `position`), waits in it until the bot is
 * in the other dimension and the ground there has loaded, then steps out of the arrival portal.
 * A portal the bot just arrived through takes it back only after it has left it for a moment;
 * this action does that by itself.
 */
export async function enterPortal(ctx: ActionContext, position?: Vec3Like): Promise<PortalResult> {
  const { bot } = ctx;
  const fromDimension = normalizeDimension(bot.game?.dimension);
  const ids = [bot.registry.blocksByName[PORTAL].id, bot.registry.blocksByName[END_PORTAL].id];
  let portal: Block | null;
  if (position !== undefined) {
    const p = requirePos(position, "enterPortal position").floored();
    portal = bot.findBlock({ matching: ids, maxDistance: 3, point: p });
    if (!portal) throw new ActionError("not_found", `no nether_portal or end_portal at or next to ${fmt(p)}`);
  } else {
    portal = bot.findBlock({ matching: ids, maxDistance: SEARCH });
    if (!portal) {
      const frames = bot.findBlocks({ matching: bot.registry.blocksByName.end_portal_frame.id, maxDistance: SEARCH, count: 12 }).length;
      const end = frames > 0 ? ` There are ${frames} end_portal_frame blocks nearby: an end portal opens once all 12 hold an eye (mc.useOn("ender_eye", frame); mc.blockAt(frame).properties.eye says which do).` : "";
      throw new ActionError(
        "not_found",
        `no nether_portal or end_portal within ${SEARCH} blocks. A nether portal is an obsidian frame 4 wide and 5 high (the corners may be left out) around a 2 by 3 opening; light it with mc.useOn("flint_and_steel", <a cell at the bottom of the opening>).${end}`
      );
    }
  }
  if (portal.name === END_PORTAL) {
    // 14d (endKit.ts): in the End run the body makes what it can of the End's kit here first (the spare pickaxe, the arrows,
    // with no arrow the towers' blocks, a meal when hungry), then steps in (z13i-s3: one stone pickaxe into the End, broken
    // there with 4 crystals left). 14m: on the way in only, from the overworld; the End's exit portal is the way home
    // (endExit.ts), no kit before it. 19k, the owner's word of 2026-12-04 (endKit.ts endGateCheck), in place of 14d's "no
    // barrier": then the gate, refused without a sword, a water bucket, the meals and one of arrows with a bow, 192 blocks
    // or the pickaxes (z19a-s1: in with 18 arrows and no bow, one stone pickaxe and 157 blocks; it broke, crystals stood).
    if (fromDimension === "overworld") {
      await endKitAtPortal(ctx);
      const gate = endGateOf(bot);
      if (gate) throw new ActionError("missing_kit", endGateRefusal(gate), { endGate: true, missing: gate.missing });
    }
    return enterEndPortal(ctx, portal, fromDimension);
  }
  // 6a, the owner's rule: never into the Nether without the full set (the way home: mc.enterPortal refuses it only in the
  // End run with the Nether's step open and the kit and food fine, 13h, netherExit.ts).
  if (fromDimension === "overworld") {
    // 19j: the refusal's food words name what going back to the work left in the Nether wants (netherOut.ts). 19j2: the
    // gate's meals 40 on the End run's first way in (netherFirstFood.ts).
    const kit = netherKitCheck(kitViewOf(bot), kitAheadOf(foodAheadNow(bot)), netherFoodGateOf(bot));
    if (kit.missing.length > 0) throw new ActionError("missing_kit", kitRefusal(kit), { missing: kit.missing, short: kit.short });
    // 7v: the golden helmet carried goes on before the walk in (outside the Nether the head wears iron: headGear.ts).
    await wearGold(ctx);
  }
  const target = bottomOf(bot, portal);

  // Just arrived through it, most likely: the server lets the bot use it again once it has been out for a moment.
  if (insidePortal(bot)) await stepOut(ctx);

  const transfer = nextWorld(ctx, fromDimension);
  transfer.catch(() => undefined);
  let entered: Vec3Like = roundPos(bot.entity.position);
  for (let attempt = 0; attempt < ATTEMPTS && normalizeDimension(bot.game?.dimension) === fromDimension; attempt++) {
    if (attempt > 0 && insidePortal(bot)) {
      // Stood in it for longer than a trip takes: a cooldown is still being refreshed. Out, wait, in again.
      await stepOut(ctx);
    }
    await letCooldownPass(ctx);
    if (!insidePortal(bot)) {
      try {
        // 14r: into a portal in a bastion's or a fortress's zone with those zones' rules off (bastion.ts withPortalZonesOff).
        await withPortalZonesOff(bot, target, () => runGoal(ctx, new goals.GoalBlock(target.x, target.y, target.z), defaultNavTimeout(bot.entity.position.distanceTo(target)), `walk into the portal at ${fmt(target)}`));
      } catch (error) {
        // Arriving on the other side ends the walk with an error from the switched world.
        if (normalizeDimension(bot.game?.dimension) !== fromDimension) break;
        throw error;
      }
    }
    stopNavigation(bot);
    entered = roundPos(bot.entity.position);
    // Stand still in it; leaving it before the 80 ticks are up starts the count again.
    await waitFor(ctx, () => normalizeDimension(bot.game?.dimension) !== fromDimension || !insidePortal(bot), IN_PORTAL_MS, 100);
  }
  try {
    await transfer;
  } catch (error) {
    if (error instanceof ActionError && error.code === "aborted") throw error;
    throw new ActionError("failed", `stood in the portal at ${fmt(entered)} but stayed in ${fromDimension}; is it lit (nether_portal blocks inside the frame)?`, { position: entered });
  }
  stopNavigation(bot);

  // The new world: wait for the position packet and the ground under the bot.
  const toDimension = normalizeDimension(bot.game?.dimension);
  await waitFor(ctx, () => bot.blockAt(bot.entity.position.floored().offset(0, -1, 0)) !== null && bot.entity.position.distanceTo(new Vec3(entered.x, entered.y, entered.z)) > 0.01, ARRIVAL_TIMEOUT_MS, 100);
  await guarded(ctx, bot.waitForChunksToLoad(), { timeoutMs: ARRIVAL_TIMEOUT_MS, what: "loading the ground on the other side" }).catch((error) => {
    if (error instanceof ActionError && error.code === "aborted") throw error;
  });
  await sleep(ctx, 500);
  const arrived = roundPos(bot.entity.position);
  await stepOut(ctx);
  return {
    from: { dimension: fromDimension, position: entered },
    to: { dimension: toDimension, position: arrived },
    position: roundPos(bot.entity.position)
  };
}

/**
 * An end portal takes the bot the moment it touches it, but it lies over lava, so the
 * pathfinder never steps onto it (its lava rules forbid standing above a column that ends in
 * lava). The bot walks onto a frame block beside the portal with the pathfinder, then steps in
 * by hand towards the middle of the portal. 14m: the End's exit portal the same way: onto its
 * bedrock rim, then in towards the pillar (a step down of one onto the portal over bedrock).
 */
async function enterEndPortal(ctx: ActionContext, portal: Block, fromDimension: string): Promise<PortalResult> {
  const { bot } = ctx;
  const portalId = bot.registry.blocksByName[END_PORTAL].id;
  // 14m: the whole portal, the End's exit portal's 20 cells round its pillar too (their middle the pillar's), the frame's 9.
  const cells = bot.findBlocks({ matching: portalId, maxDistance: 6, point: portal.position, count: 24 });
  const centre = cells.reduce((sum, c) => sum.offset(c.x, c.y, c.z), new Vec3(0, 0, 0)).scaled(1 / Math.max(1, cells.length)).offset(0.5, 0, 0.5);
  // Somewhere to stand right beside the portal: on top of a frame, or on any solid cell next to a portal block.
  const spots: Vec3[] = [];
  for (const cell of cells) {
    for (const d of [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)]) {
      const below = cell.plus(d);
      const feet = below.offset(0, 1, 0);
      const floor = bot.blockAt(below);
      if (!floor || floor.boundingBox !== "block" || floor.name === END_PORTAL) continue;
      if (bot.blockAt(feet)?.boundingBox !== "empty" || bot.blockAt(feet.offset(0, 1, 0))?.boundingBox !== "empty") continue;
      spots.push(feet);
    }
  }
  spots.sort((a, b) => a.distanceTo(bot.entity.position) - b.distanceTo(bot.entity.position));
  const spot = spots[0];
  if (!spot) throw new ActionError("unreachable", `found no place to stand beside the end portal at ${fmt(portal.position)}`);
  const walk = (): Promise<void> => runGoal(ctx, new goals.GoalBlock(spot.x, spot.y, spot.z), defaultNavTimeout(bot.entity.position.distanceTo(spot)), `walk up to the end portal at ${fmt(portal.position)}`);
  // 14m: onto the End's exit portal's rim without the fountain's step cost (nav.ts walkHome): the dragon is dead.
  await (fromDimension === "the_end" ? walkHome(bot, walk) : walk());
  stopNavigation(bot);
  const entered = roundPos(bot.entity.position);
  const transfer = nextWorld(ctx, fromDimension);
  transfer.catch(() => undefined);
  try {
    await bot.lookAt(new Vec3(centre.x, bot.entity.position.y + 1.6, centre.z), true);
    // The step off the frame is the body's own (6u): 6b's step guard (nav.ts, keepStepsOnTheirLanding)
    // let go of the forward key at the frame's edge, a drop into the lava under the portal ahead, and
    // the bot stood there until the trip timed out (stronghold.itest, every run on the Windows pool).
    expectStepOff(bot, 5000);
    bot.setControlState("forward", true);
    await transfer;
  } catch (error) {
    if (error instanceof ActionError && error.code === "aborted") throw error;
    throw new ActionError("failed", `stepped towards the end portal from ${fmt(entered)} but stayed in ${fromDimension}`, { position: entered });
  } finally {
    bot.clearControlStates();
  }
  stopNavigation(bot);
  const toDimension = normalizeDimension(bot.game?.dimension);
  await waitFor(ctx, () => bot.blockAt(bot.entity.position.floored().offset(0, -1, 0)) !== null && bot.entity.position.distanceTo(new Vec3(entered.x, entered.y, entered.z)) > 0.01, ARRIVAL_TIMEOUT_MS, 100);
  await guarded(ctx, bot.waitForChunksToLoad(), { timeoutMs: ARRIVAL_TIMEOUT_MS, what: "loading the ground on the other side" }).catch((error) => {
    if (error instanceof ActionError && error.code === "aborted") throw error;
  });
  await sleep(ctx, 500);
  const arrived = roundPos(bot.entity.position);
  return { from: { dimension: fromDimension, position: entered }, to: { dimension: toDimension, position: arrived }, position: arrived };
}
