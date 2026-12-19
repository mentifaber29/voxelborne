// Round 11f: an end crystal broken by hand from cover (docs/phases/11f.md). The owner, 2026-11-26 (translated): "He
// should smash the crystals by hand. For that he has to build up, close to the crystal, and always smash so that a block
// is in front of him where possible: either, coming up from below, jump so that he just sees the crystal, and smash; or,
// standing right in front of it in reach, still place 2 blocks high in front of him, jump and smash. That way he takes
// very little damage. This should exist as a program and become active when crystals are left but no arrows."
//
// The two ways (crystalCover.ts has the geometry and why they cover):
// - beside: a tower beside the pillar up to a block under its top surface; the eyes are then just over the top's edge and
//   see the crystal, and every point of the body is under the crystal's centre, which lies on its bedrock: the bedrock
//   stops the explosion's every line to the body. No jump is needed there: the eyes see it standing. A caged crystal's
//   bars in the line are mined from that stand first (the body as covered).
// - cover: where no stand beside the pillar reaches the crystal (a pillar of radius 4 or 5), onto the top by a tower,
//   3 from the crystal two blocks of cover placed between, and the strike in a jump over them, on the tick the crystal
//   comes into sight while nothing of the body is in the explosion's line.
// The strike is made only when the body is covered by that count (bodyExposure 0), never in the open. Then down: a drop
// the water clutch catches when there is one and blocks enough are carried for the next tower, else the tower dug down.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countInventory, type Vec3Like } from "../core/worldState";
import { requireBowAndArrows, type ShootOptions } from "./archery";
import { place, pickTool } from "./blocks";
import { LANDING_CLEAR_SECONDS, breathClouds, inCloud } from "./breath";
import { chooseWeapon, resolveTarget, shootTarget, type ShootTargetResult } from "./combat";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { STRIKE_REACH, besideStands, blastDamage, coverStands, crystalBox, crystalSite, bodyExposure, shapesOf, type BesideStand, type CoverStand, type CrystalSite } from "./crystalCover";
import { outOfDragonReach, perchedDragonNear } from "./dragon";
import { waitOutLanding, walkHeld } from "./dragonWalks";
import { bucketsOf } from "./bucketFill";
import { canDrop, dropOffTop } from "./drops";
import { SAFE_FALL, clutchWaterLeft, waterSource } from "./fallBreak";
import { ActionError } from "./errors";
import { equipUnlocked } from "./items";
import { goTo, roundPos } from "./nav";
import { PILLAR_BLOCKS, standingCell, stepDownOrWhy, stepUpOrWhy } from "./pillar";
import { placedAt } from "./placed";
import { useOn } from "./use";
import { boxSight, eyesOf } from "./vanilla";

export interface SmashCrystalOptions {
  /** The whole of it at most this long (the walk, the tower, the strike, the way down). Default 240000. */
  timeoutMs?: number;
  /** After the strike: "auto" (a drop the clutch catches whenever it is safe, else dig; 11r), "dig", "drop", "stay". */
  down?: "auto" | "dig" | "drop" | "stay";
}

export interface SmashCrystalResult {
  target: "end_crystal";
  killed: boolean;
  /** "beside the pillar" (the first way) or "over a cover on its top" (the second). */
  way: string;
  /** Health before the strike and the least in the second after it. */
  healthBefore: number;
  healthAfter: number;
  damage: number;
  /** The share of the body in the explosion's line at the strike, as the server counts it (0 of 45 covered). */
  exposed: string;
  stand: Vec3Like;
  towerBlocks: number;
  barsMined: number;
  coverPlaced: number;
  down: string;
  seconds: number;
  /** 11r: waited for the dragon's landing or sitting before the walk between the pillars and the portal or the climb (ms). */
  landingWaitMs?: number;
}

/** Blocks the bot builds the tower and the cover of: the pillar's, end stone first (the dragon does not break it). */
export function buildBlocksCarried(bot: Bot): number {
  const inv = countInventory(bot.inventory.slots);
  return PILLAR_BLOCKS.reduce((n, name) => n + (inv[name] ?? 0), 0);
}

function buildBlock(bot: Bot): string | null {
  const inv = countInventory(bot.inventory.slots);
  return PILLAR_BLOCKS.find((name) => (inv[name] ?? 0) > 0) ?? null;
}

/** The clutch's water left lying is fetched for the climb from this far at most. */
export const WATER_FETCH_DISTANCE = 64;

/**
 * Whether the climb may start as far as water goes (pure): no climb over a fall that hurts without a full water
 * bucket. 11f's final island run: the dragon threw the bot 15 blocks on its walk to a tower's foot, the clutch's water
 * was left out of reach and the bucket empty; the next call towered up with it empty, a blow of the dragon's took the
 * bot off the tower and the fall killed it. With an empty bucket and the clutch's water known: fill it there first.
 */
export function waterForClimb(climb: number, buckets: { water: number; empty: number }, left: Vec3 | null): "ok" | { fill: Vec3 } | { why: string } {
  if (climb <= SAFE_FALL || buckets.water > 0) return "ok";
  if (buckets.empty > 0 && left) return { fill: left };
  return { why: `no water bucket: a fall from the tower (${climb} up) would hurt or kill, the dragon's blows throw a bot off towers; ${buckets.empty > 0 ? "no water of the clutch's known to fill the bucket at" : "no bucket carried"}` };
}

/**
 * 11f took a drop off the tower (auto) only with this many blocks left after it (the next crystal's tower), else dug the
 * tower down. 11r, the owner's word (2026-11-27): "once a crystal is destroyed he does not stand about up there, above all
 * not while the dragon flies at him: jump straight down with the water bucket". A destroyed crystal turns the dragon on
 * the bot (its strafe at the one who broke it), and a tower dug down a block at a time keeps the bot up in its passes
 * (g3few8-3: inside the pillar, four passes, 15 to 0). Kept for the record; auto no longer reads it: the blocks for the
 * next tower are collected again (mc.collect("end_stone")), smashCrystal says how many it needs.
 */
export const DROP_KEEP_BLOCKS = 40;

const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

/**
 * old5b (docs/phases/old5b.md; old5's open point 3, taken with its recommendation by the owner's standing word). A call cut up
 * on its tower (11r's leave_height: off with the water bucket at once; dodge_fireball) leaves the tower standing in the
 * stand's column, and the next call's plan found the same stand with its foot on that tower's top: the walk there had no way
 * up a one-wide column ("goTo (-30.5, 81, -26.5): no path from (-30.7, 73, -26.5)", old5's ch1 and ch2, 38 s; and to
 * (27.5, 103, 24.5) for a cover's tower, 58 s), the walk dug into the tower's foot to get into its column, and the retry's
 * tower up from under what was left stopped at once ("cobblestone above the head", after 1 and 5 blocks). Now (`ownTower`) a
 * stand whose foot is the top of a tower of the bot's own (two or more of its placed blocks in a row right under the foot)
 * is passed over while the bot is not up on it, for another stand round the pillar (beside, or a cover on another side);
 * with no other stand, as before. `ownTower` false is the line.
 */
export const crystalStandKnobs = { ownTower: true };

/** old5b: the blocks of the bot's own in a row right under `foot` (`isOwn`: placed by the bot and still there). Pure. */
export function ownTowerUnder(isOwn: (p: Vec3) => boolean, foot: Vec3, depth = 120): number {
  let n = 0;
  while (n < depth && isOwn(foot.offset(0, -1 - n, 0))) n++;
  return n;
}

/** old5b: whether a stand is passed over: its foot on a tower of the bot's own (2 or more high), the bot not up on it. Pure. */
export function passOwnTower(stand: { foot: Vec3 }, isOwn: (p: Vec3) => boolean, feet: Vec3 | null): boolean {
  if (!crystalStandKnobs.ownTower || ownTowerUnder(isOwn, stand.foot) < 2) return false;
  const upOnIt = feet !== null && feet.x === stand.foot.x && feet.z === stand.foot.z && feet.y >= stand.foot.y;
  return !upOnIt;
}


/** The plan for this crystal from where the bot is: the way and its stand, or why there is none. */
export function planSmash(bot: Bot, site: CrystalSite): { way: BesideStand | CoverStand } | { why: string } {
  const blockAt = (p: Vec3) => bot.blockAt(p, false);
  const feet = standingCell(bot);
  // old5b (crystalStandKnobs.ownTower): a stand on a tower of the bot's own passed over for another, beside or a cover; with
  // none other, as before.
  const isOwn = (p: Vec3): boolean => placedAt(bot, p) !== undefined;
  const kept = <T extends { foot: Vec3 }>(list: T[]): T[] => list.filter((s) => !passOwnTower(s, isOwn, feet));
  const coverAll = coverStands(blockAt, site);
  const besideAll = besideStands(blockAt, site);
  const coverKept = kept(coverAll);
  const besideKept = kept(besideAll);
  const cover = coverKept.length > 0 ? coverKept : coverAll;
  const onTop = feet !== null && feet.y === site.top && Math.hypot(feet.x - site.bedrock.x, feet.z - site.bedrock.z) <= site.radius + 0.5 && bot.blockAt(feet.offset(0, -1, 0))?.name === "obsidian";
  const near = <T extends { feet: Vec3 }>(list: T[]): T[] => [...list].sort((a, b) => a.feet.distanceTo(bot.entity.position) - b.feet.distanceTo(bot.entity.position));
  // On the top already: the cover there, no way down and up again.
  if (onTop && cover.length > 0) return { way: near(cover)[0] };
  const beside = besideKept.length > 0 ? besideKept : coverKept.length > 0 ? [] : besideAll;
  if (beside.length > 0) {
    // Among the best (fewest bars), the one nearest the bot; the one it stands in the column of first (a tower begun).
    const fewest = beside.filter((s) => s.bars.length === beside[0].bars.length);
    const begun = feet ? fewest.find((s) => s.feet.x === feet.x && s.feet.z === feet.z) : undefined;
    return { way: begun ?? near(fewest)[0] };
  }
  if (cover.length > 0) return { way: near(cover)[0] };
  return { why: `no stand reaches the crystal on the pillar at ${fmt(site.bedrock)} (radius ${site.radius}): none beside it within ${STRIKE_REACH} of the eyes under its top, none on its top 3 out with room for a cover` };
}

/** Up the tower in this column until the feet are at `feetY`: a block under the feet each jump. */
export async function towerUp(ctx: ActionContext, feetY: number, deadline: number): Promise<number> {
  const { bot } = ctx;
  let placed = 0;
  while (Math.floor(bot.entity.position.y + 0.2) < feetY) {
    throwIfAborted(ctx);
    if (Date.now() > deadline) throw new ActionError("timeout", `the tower was ${placed} blocks up, ${feetY - Math.floor(bot.entity.position.y + 0.2)} short, when the time was up`, { placed });
    if (!buildBlock(bot)) throw new ActionError("missing_item", `no blocks left for the tower after ${placed}, ${feetY - Math.floor(bot.entity.position.y + 0.2)} short: dig end stone first (mc.collect("end_stone", 64))`, { placed });
    const why = await ctx.hand.run(() => stepUpOrWhy(ctx));
    if (why) throw new ActionError("failed", `the tower up beside the pillar stopped after ${placed} blocks: ${why}`, { placed });
    placed++;
  }
  return placed;
}

/**
 * Down: a drop the clutch catches whenever it is safe (auto, 11r: a full bucket, a landing inside the island's ground, 5 to
 * 60 blocks, never into the void, lava or water: drops.ts findDrops), else the tower dug down to `footY`.
 */
export async function comeDown(ctx: ActionContext, footY: number, mode: NonNullable<SmashCrystalOptions["down"]>): Promise<string> {
  const { bot } = ctx;
  if (mode === "stay") return "stayed up";
  /** A drop the water clutch catches from here, out of the clouds and a sitting dragon's reach; null without one. */
  const drop = async (): Promise<string | null> => {
    if (!canDrop(bot)) return null;
    const clouds = breathClouds(bot);
    const dragon = perchedDragonNear(bot);
    // 12f: off the bot's own cell, else across the top to its nearest edge whose drop the clutch catches (dropOffTop).
    const account = await dropOffTop(ctx, (d) => clouds.every((c) => !inCloud(c, d.prediction.feet, LANDING_CLEAR_SECONDS)) && (!dragon || outOfDragonReach(dragon, d.prediction.feet)), { digOut: false });
    return account && !account.startsWith("no edge of the top") ? account : null;
  };
  if (mode === "drop" || mode === "auto") {
    const dropped = await drop();
    if (dropped) return dropped;
    if (mode === "drop") return "no drop the water clutch catches from here; stayed up";
  }
  // Never down through the pillar's obsidian (9.4 s a block): only a tower of the bot's own.
  if (bot.blockAt(bot.entity.position.offset(0, -0.5, 0).floored())?.name === "obsidian") return "stayed on the pillar's top: obsidian under the feet, no tower to dig down";
  let dug = 0;
  while (bot.entity.position.y > footY + 0.5) {
    throwIfAborted(ctx);
    const why = await ctx.hand.run(() => stepDownOrWhy(ctx));
    if (why) {
      // The dragon cut the cobblestone tower under the bot (11f's island run: "no floor under it" a block down from 103):
      // the drop then, blocks or not, rather than left up there.
      const dropped = mode === "auto" ? await drop() : null;
      return dropped ? `dug ${dug} blocks of the tower down, then (${why}) ${dropped}` : `dug ${dug} blocks of the tower down, then: ${why}`;
    }
    dug++;
  }
  return `the tower dug down (${dug} blocks)`;
}

/** The crystal's centre seen by none of the body where the bot is now (the server's count). */
function exposureHere(bot: Bot, site: CrystalSite, feet: Vec3 = bot.entity.position): { seen: number; total: number } {
  const e = bodyExposure(shapesOf((p) => bot.blockAt(p, false)), site.center, feet, bot.getControlState("sneak") ? 1.5 : 1.8);
  return { seen: e.seen, total: e.total };
}

/** Waits until the crystal is gone from the client (destroyed), up to `ms`. */
async function gone(ctx: ActionContext, crystal: Entity, ms: number): Promise<boolean> {
  const { bot } = ctx;
  return (await waitFor(ctx, () => bot.entities[crystal.id] !== crystal || (crystal as { isValid?: boolean }).isValid === false, ms, 25)) === true;
}

/** The health watched from now for `ms`: the least it fell to. */
function watchHealth(bot: Bot): { lowest: () => number; stop: () => void } {
  let lowest = bot.health;
  const onHealth = (): void => {
    lowest = Math.min(lowest, bot.health);
  };
  bot.on("health", onHealth);
  return { lowest: () => lowest, stop: () => bot.removeListener("health", onHealth) };
}

/**
 * The first way's strike: the bars in the line mined, then the crystal struck from where the bot stands, covered. The bars
 * are those the hit's own check (vanilla.ts boxSight, under bot.attack) finds in the way, one at a time: the plan's line
 * can pass a gap that check's aim points do not (11f's first island run: a corner bar of a cage, and no strike).
 */
async function strikeStanding(ctx: ActionContext, crystal: Entity, site: CrystalSite): Promise<{ barsMined: number; exposed: string }> {
  const { bot } = ctx;
  let barsMined = 0;
  const box = crystalBox(site.center);
  let sight = boxSight(bot.world, eyesOf(bot), box, STRIKE_REACH);
  for (let i = 0; i < 8 && !sight.ok; i++) {
    throwIfAborted(ctx);
    const bar = sight.blocker ? bot.blockAt(sight.blocker) : null;
    if (!bar || bar.name !== "iron_bars" || eyesOf(bot).distanceTo(bar.position.offset(0.5, 0.5, 0.5)) > 4.5) break;
    await ctx.hand.run(async () => {
      const tool = pickTool(bot, bar, true);
      if (tool) await equipUnlocked(ctx, tool);
      await guarded(ctx, bot.dig(bar, true), { timeoutMs: bot.digTime(bar) + 3000, cancel: () => bot.stopDigging(), what: `mining the bar at ${fmt(bar.position)} in the line to the crystal` });
    });
    barsMined++;
    await waitFor(ctx, () => bot.blockAt(bar.position)?.name !== "iron_bars", 1000, 25);
    sight = boxSight(bot.world, eyesOf(bot), box, STRIKE_REACH);
  }
  if (!sight.ok) throw new ActionError("unreachable", `cannot strike the crystal from ${fmt(roundPos(bot.entity.position))}: ${sight.why}${barsMined > 0 ? ` (after ${barsMined} bars mined)` : ""}`);
  const exposure = exposureHere(bot, site);
  if (exposure.seen > 0) throw new ActionError("failed", `not covered here: ${exposure.seen} of ${exposure.total} points of the body in the explosion's line at ${fmt(roundPos(bot.entity.position))}; no strike`);
  const point = sight.point;
  await ctx.hand.run(async () => {
    const weapon = chooseWeapon(bot);
    if (weapon) await equipUnlocked(ctx, weapon);
    await bot.lookAt(point, true);
    bot.attack(crystal);
  });
  return { barsMined, exposed: `${exposure.seen}/${exposure.total}` };
}

/**
 * The second way's strike: a jump at the stand behind the cover, the crystal struck on the rising tick it is in sight
 * and in reach while none of the body is in the explosion's line; tried up to three jumps.
 */
async function jumpStrike(ctx: ActionContext, crystal: Entity, site: CrystalSite): Promise<{ exposed: string }> {
  const { bot } = ctx;
  const box = crystalBox(site.center);
  return ctx.hand.run(async () => {
    const weapon = chooseWeapon(bot);
    if (weapon) await equipUnlocked(ctx, weapon);
    // Turned to it before the jump: in the jump only the last bit of the look is left.
    await bot.lookAt(site.center.offset(0, 1.4, 0), true);
    for (let attempt = 0; attempt < 3; attempt++) {
      throwIfAborted(ctx);
      await waitFor(ctx, () => bot.entity.onGround, 1500, 25);
      const startY = bot.entity.position.y;
      const struck = await new Promise<string | null>((resolve) => {
        let rose = false;
        let done = false;
        const finish = (outcome: string | null): void => {
          if (done) return;
          done = true;
          bot.removeListener("move", onMove);
          clearTimeout(timer);
          bot.setControlState("jump", false);
          resolve(outcome);
        };
        // Right after the tick's position went to the server: the strike is made from there.
        const onMove = (): void => {
          const p = bot.entity.position;
          if (p.y > startY + 0.2) rose = true;
          if (!rose) return;
          if (bot.entity.onGround || (bot.entity.velocity?.y ?? 0) < -0.05) return finish(null);
          const sight = boxSight(bot.world, eyesOf(bot), box, STRIKE_REACH);
          if (!sight.ok) return;
          const exposure = exposureHere(bot, site, p);
          if (exposure.seen > 0) return;
          void bot.lookAt(sight.point, true);
          try {
            bot.attack(crystal);
          } catch {
            return;
          }
          finish(`${exposure.seen}/${exposure.total}`);
        };
        const timer = setTimeout(() => finish(null), 2000);
        bot.on("move", onMove);
        bot.setControlState("jump", true);
        setTimeout(() => bot.setControlState("jump", false), 120);
      });
      if (struck) return { exposed: struck };
      if (!bot.entities[crystal.id]) return { exposed: "?" };
    }
    throw new ActionError("failed", `three jumps behind the cover at ${fmt(roundPos(bot.entity.position))} without the crystal in sight and reach while covered`);
  });
}

/**
 * An end crystal broken by hand from cover (the owner's two ways), for when no arrows are left: to a stand beside its
 * pillar (or on its top behind a cover), up a tower of carried blocks, the strike only while the body is covered, and
 * down again. Throws with why when it cannot.
 */
export async function smashCrystal(ctx: ActionContext, target: unknown, options: SmashCrystalOptions = {}): Promise<SmashCrystalResult> {
  const { bot } = ctx;
  const t0 = Date.now();
  const deadline = t0 + (options.timeoutMs ?? 240000);
  let crystal: Entity;
  try {
    crystal = resolveTarget(bot, target);
  } catch (error) {
    // A crystal destroyed meanwhile (resolveTarget's "already dead"): nothing left to do.
    if (error instanceof ActionError) throw error;
    return { target: "end_crystal", killed: true, way: "none: it was gone already", healthBefore: bot.health, healthAfter: bot.health, damage: 0, exposed: "", stand: roundPos(bot.entity.position), towerBlocks: 0, barsMined: 0, coverPlaced: 0, down: "", seconds: 0 };
  }
  if (crystal.name !== "end_crystal") throw new ActionError("invalid_argument", `mc.smashCrystal is for an end_crystal, not ${crystal.name ?? "that"}`);
  const site = crystalSite((p) => bot.blockAt(p, false), crystal.position);
  if (!site) throw new ActionError("unreachable", `the end_crystal at ${fmt(roundPos(crystal.position))} does not stand on a pillar's bedrock (it is not loaded, or not one of the pillars')`);
  const plan = planSmash(bot, site);
  if ("why" in plan) throw new ActionError("unreachable", plan.why);
  const stand = plan.way;
  // Blocks: the tower from its foot to the stand's level, and the cover.
  const towerHeight = stand.kind === "beside" ? stand.feet.y - stand.foot.y : stand.tower.y - stand.foot.y;
  const feetNow = standingCell(bot);
  const inColumn = feetNow !== null && ((stand.kind === "beside" && feetNow.x === stand.feet.x && feetNow.z === stand.feet.z) || (stand.kind === "cover" && feetNow.x === stand.tower.x && feetNow.z === stand.tower.z));
  const onTop = feetNow !== null && stand.kind === "cover" && feetNow.y === site.top && bot.blockAt(feetNow.offset(0, -1, 0))?.name === "obsidian";
  const needed = (onTop ? 0 : inColumn ? Math.max(0, (stand.kind === "beside" ? stand.feet.y : stand.tower.y) - (feetNow?.y ?? 0)) : towerHeight) + (stand.kind === "cover" ? 2 : 0);
  if (buildBlocksCarried(bot) < needed) throw new ActionError("missing_item", `${needed} blocks needed for the tower${stand.kind === "cover" ? " and the cover" : ""} at the crystal's pillar, ${buildBlocksCarried(bot)} carried: dig end stone first (mc.collect("end_stone", ${needed + 8}))`, { needed });
  // The water for the climb: a full bucket, else the clutch's water left lying fetched first (useOn walks to it).
  const left = clutchWaterLeft(bot)
    .filter((w) => waterSource(bot.blockAt(w)) && w.distanceTo(bot.entity.position) <= WATER_FETCH_DISTANCE)
    .sort((a, b) => a.distanceTo(bot.entity.position) - b.distanceTo(bot.entity.position))[0] ?? null;
  const water = waterForClimb(needed, bucketsOf(bot), left);
  if (water !== "ok" && "fill" in water) {
    await useOn(ctx, "bucket", water.fill).catch((error: unknown) => {
      if (ctx.signal.aborted) throw error;
    });
    if (bucketsOf(bot).water === 0) throw new ActionError("missing_item", `no water bucket for the climb (${needed} up): the bucket could not be filled at the clutch's water at ${fmt(water.fill)}; fill it there (mc.useOn("bucket", ${fmt(water.fill)})) before the tower`, { item: "water_bucket" });
  } else if (water !== "ok") {
    throw new ActionError("missing_item", water.why, { item: "water_bucket" });
  }
  let towerBlocks = 0;
  let coverPlaced = 0;
  let barsMined = 0;
  let exposed = "";
  const health = { before: bot.health, after: bot.health };
  const way = stand.kind === "beside" ? "beside the pillar" : "over a cover on its top";
  let landingWaitMs = 0;
  // To the tower's foot and up (or on in the column it stands in, a tower begun).
  if (!onTop) {
    const column = stand.kind === "beside" ? stand.feet : stand.tower;
    if (!inColumn) {
      // 11r (dragonWalks.ts, the owner's word): a walk between the pillars and the portal waits while the dragon lands or sits.
      const foot = { x: stand.foot.x + 0.5, y: stand.foot.y, z: stand.foot.z + 0.5 };
      landingWaitMs += (await waitOutLanding(ctx, () => walkHeld(bot, foot), Math.max(0, deadline - Date.now()))).ms;
      await goTo(ctx, foot, { range: 0, timeoutMs: Math.max(5000, deadline - Date.now()) });
    }
    // 11r: and the climb from the ground (a tower begun goes on): up there the charge at its scan's end has no hole.
    const onGround = standingCell(bot)?.y === stand.foot.y;
    if (onGround) landingWaitMs += (await waitOutLanding(ctx, () => walkHeld(bot), Math.max(0, deadline - Date.now()))).ms;
    towerBlocks = await towerUp(ctx, column.y, deadline);
  }
  if (bot.entities[crystal.id] !== crystal) {
    return { target: "end_crystal", killed: true, way, healthBefore: health.before, healthAfter: bot.health, damage: 0, exposed: "gone before the strike", stand: roundPos(bot.entity.position), towerBlocks, barsMined, coverPlaced, down: await comeDown(ctx, stand.foot.y, options.down ?? "auto"), seconds: Math.round((Date.now() - t0) / 100) / 10, ...(landingWaitMs > 0 ? { landingWaitMs } : {}) };
  }
  // The strike, its damage watched.
  if (stand.kind === "cover") {
    // Onto the top to the stand, the cover between.
    await goTo(ctx, { x: stand.feet.x + 0.5, y: stand.feet.y, z: stand.feet.z + 0.5 }, { range: 0, timeoutMs: Math.max(5000, Math.min(30000, deadline - Date.now())) });
    for (const cell of stand.cover) {
      if (bot.blockAt(cell)?.boundingBox === "block") continue;
      const block = buildBlock(bot);
      if (!block) throw new ActionError("missing_item", "no block left for the cover");
      await place(ctx, block, cell, { stayPut: true });
      coverPlaced++;
    }
  }
  health.before = bot.health;
  const watch = watchHealth(bot);
  let killed: boolean;
  try {
    if (stand.kind === "beside") {
      const s = await strikeStanding(ctx, crystal, site);
      barsMined = s.barsMined;
      exposed = s.exposed;
    } else {
      exposed = (await jumpStrike(ctx, crystal, site)).exposed;
    }
    killed = await gone(ctx, crystal, 2000);
    await sleep(ctx, 700);
  } finally {
    health.after = watch.lowest();
    watch.stop();
  }
  if (!killed) throw new ActionError("failed", `struck the crystal from ${fmt(roundPos(bot.entity.position))}, but it is still there`, { way });
  const standAt = roundPos(bot.entity.position);
  // Down: from the top back onto the tower first.
  let down: string;
  if (stand.kind === "cover" && (options.down ?? "auto") !== "stay") {
    await goTo(ctx, { x: stand.tower.x + 0.5, y: stand.tower.y, z: stand.tower.z + 0.5 }, { range: 0, timeoutMs: 20000 }).catch(() => undefined);
  }
  down = await comeDown(ctx, stand.foot.y, options.down ?? "auto");
  return {
    target: "end_crystal",
    killed,
    way,
    healthBefore: Math.round(health.before * 10) / 10,
    healthAfter: Math.round(health.after * 10) / 10,
    damage: Math.round((health.before - health.after) * 10) / 10,
    exposed,
    stand: standAt,
    towerBlocks,
    barsMined,
    coverPlaced,
    down,
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    ...(landingWaitMs > 0 ? { landingWaitMs } : {})
  };
}

/** Whether a bow and an arrow are carried (mc.shoot can shoot at all). */
export function canShoot(bot: Bot): boolean {
  try {
    requireBowAndArrows(bot);
    return true;
  } catch {
    return false;
  }
}

/**
 * 11f, mc.shoot: an end crystal with no bow or no arrow left is broken by hand from cover (smashCrystal), and one still
 * standing when the arrows ran out in the shooting too (the owner: the program "becomes active when crystals are left
 * but no arrows"). Anything else as mc.shoot was.
 */
export async function shootOrSmash(ctx: ActionContext, target: unknown, options: ShootOptions = {}): Promise<ShootTargetResult & { byHand?: SmashCrystalResult }> {
  const { bot } = ctx;
  let crystal: Entity | null = null;
  try {
    crystal = resolveTarget(bot, target);
  } catch {
    // mc.shoot says why (not found, already dead) as it did.
  }
  const isCrystal = crystal?.name === "end_crystal";
  if (isCrystal && !canShoot(bot)) {
    const byHand = await smashCrystal(ctx, crystal!.id, { timeoutMs: Math.max(options.timeoutMs ?? 0, 240000) });
    return { target: "end_crystal", shots: 0, hits: 0, arrowsUsed: 0, killed: byHand.killed, collected: {}, byHand };
  }
  const shot = await shootTarget(ctx, target, options);
  const id = crystal?.id;
  if (isCrystal && !shot.killed && !canShoot(bot) && id !== undefined && bot.entities[id]) {
    const byHand = await smashCrystal(ctx, id, { timeoutMs: 240000 });
    return { ...shot, killed: byHand.killed, byHand };
  }
  return shot;
}

/** For the record: the damage the server's count gives a strike from `feet` with `fraction` of the body seen (iron, easy). */
export function expectedDamage(site: CrystalSite, feet: Vec3Like, fraction: number): number {
  return blastDamage(feet, site.center, fraction, { difficulty: "easy", armor: 15 });
}
