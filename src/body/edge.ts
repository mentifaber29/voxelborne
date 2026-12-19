import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { onFootMovements } from "./blastFloor";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { pushStepReach } from "./enderRim";
import { blowsCarryOver, PUSH_MOBS_DY, PUSH_MOBS_WITHIN, PUSH_STAND_REACH, pushClearStandRead, rimStepBegins, rimStepFast, stepVia, unsafeDrop, viaCleared } from "./fightEdge";
import { mobsAtHand } from "./flightStall";
import { cliffEdgeStepCost, deepestDropBeside, goTo, hurtingColumn, runGoal, stopNavigation, walkVetoOf, withWalkVeto, type WalkVeto } from "./nav";
import { carriesShield, shieldInOffHand } from "./shield";
import { isDead } from "./threats";
import { pathTurn } from "./pathBudget";
import { paceStepMs, stepArrival, usingItem } from "./useSlow";

/**
 * A step back from a deadly edge before a fight (phase 5i). A hit pushes the bot a block away from
 * whoever struck it; at the edge of a drop it cannot survive that is the fall (5i: r1 run 3's sixth
 * death, a blaze's hit off a fortress bridge while the defend reflex fought it, 26 blocks; run 2's
 * at 13.7 min, a hoglin's, 46). The walks of the fight keep off such edges (nav.ts's edge cost);
 * this moves the bot off one it already stands on, to the nearest cell within 3 that is not beside
 * such a drop, when there is one.
 * 7b: an edge by the health left too (fightEdge.ts's unsafeDrop: a drop whose hurt would leave less than 3
 * hearts), not only at 20: in z1m-s2c the defend reflex began its fight by a ravine 18 deep at health 14.8.
 */
const REACH = 3;

/** Empty enough to stand in: no full block at the feet or the head. */
function standable(ctx: ActionContext, cell: Vec3): boolean {
  const { bot } = ctx;
  const floor = bot.blockAt(cell.offset(0, -1, 0));
  const feet = bot.blockAt(cell);
  const head = bot.blockAt(cell.offset(0, 1, 0));
  if (!floor || !feet || !head) return false;
  return floor.boundingBox === "block" && feet.boundingBox === "empty" && head.boundingBox === "empty" && !["lava", "fire", "soul_fire", "water"].includes(feet.name);
}

type CellRead = (p: Vec3) => { name: string; boundingBox: string } | null;

/**
 * 15f2 (witherPair.ts FOCUS_EDGE_KEEP; 15f's reading): whether a push away from any of `from` (a wither skeleton's blow, a blaze's
 * fireball) carries a body at `feet` within `keep` over a drop that hurts (nav.ts hurtingColumn: 4 or more, or lava or fire under
 * it): 8m's reading of a blast's push (creeper.ts blastPushesOver), along the level line from each through the feet every half
 * block, a block at the feet's level stops it, a floor block lets it on. Pure.
 */
export function pushEdgeNear(blockAt: CellRead, feet: Vec3Like, from: ReadonlyArray<{ x: number; z: number }>, keep: number): boolean {
  const top = Math.floor(feet.y - 0.01);
  for (const p of from) {
    const ux = feet.x - p.x;
    const uz = feet.z - p.z;
    const len = Math.hypot(ux, uz);
    if (len < 0.05) continue;
    for (let d = 0.5; d <= keep + 1e-9; d += 0.5) {
      const x = Math.floor(feet.x + (ux / len) * d);
      const z = Math.floor(feet.z + (uz / len) * d);
      if (blockAt(new Vec3(x, top + 1, z))?.boundingBox === "block") break;
      if (blockAt(new Vec3(x, top, z))?.boundingBox === "block") continue;
      if (hurtingColumn(blockAt as never, x, top, z)) return true;
    }
  }
  return false;
}

/**
 * 15f2 (witherPair.ts sprintPoints): whether a straight sprint over `points` (on the feet's level `y`) is clear: at each a floor
 * block under it, nothing at the feet or the head, no lava, fire or water there, and no edge a push away from `pushers` reaches
 * within `keep` (pushEdgeNear). Pure.
 */
export function sprintWayClear(blockAt: CellRead, y: number, points: ReadonlyArray<{ x: number; z: number }>, pushers: ReadonlyArray<{ x: number; z: number }>, keep: number): boolean {
  const top = Math.floor(y - 0.01);
  for (const p of points) {
    const x = Math.floor(p.x);
    const z = Math.floor(p.z);
    const floor = blockAt(new Vec3(x, top, z));
    const feet = blockAt(new Vec3(x, top + 1, z));
    const head = blockAt(new Vec3(x, top + 2, z));
    if (floor?.boundingBox !== "block" || feet?.boundingBox !== "empty" || head?.boundingBox !== "empty") return false;
    if (["lava", "fire", "soul_fire", "water"].includes(feet.name) || floor.name === "magma_block") return false;
    if (pushEdgeNear(blockAt, { x: p.x, y, z: p.z }, pushers, keep)) return false;
  }
  return true;
}

/** Closer than this the mob is on the bot: a step first only gives it free hits (5i: n3, a wither skeleton 3.2 off). */
const NO_TIME_WITHIN = 4;

/** "" when the bot is not at such an edge, or the mob it is to fight is too close for a step; else what it did. */
export async function stepBackFromEdge(ctx: ActionContext, from?: Vec3Like): Promise<string> {
  const { bot } = ctx;
  // 10z: a mob at hand whose blow's push carries the bot over a deadly edge: off that stand first, however near it is.
  const outOfThePush = await stepOutOfThePush(ctx);
  if (outOfThePush) return outOfThePush;
  if (from && bot.entity.position.distanceTo(new Vec3(from.x, from.y, from.z)) < NO_TIME_WITHIN) return "";
  const dimension = String(bot.game?.dimension ?? "");
  const lookup = (p: Vec3) => bot.blockAt(p);
  const here = bot.entity.position.floored();
  const limit = unsafeDrop(bot.health);
  const atEdge = (cell: Vec3): boolean => cliffEdgeStepCost(dimension, lookup, cell) > 0 || deepestDropBeside(lookup, cell) >= limit;
  if (!atEdge(here)) return "";
  const cells: Vec3[] = [];
  for (let dx = -REACH; dx <= REACH; dx++) {
    for (let dz = -REACH; dz <= REACH; dz++) {
      for (const dy of [0, -1, 1]) {
        if (dx === 0 && dz === 0) continue;
        const cell = here.offset(dx, dy, dz);
        if (standable(ctx, cell) && !atEdge(cell)) cells.push(cell);
      }
    }
  }
  // Not towards the mob: a cell no nearer to it than the bot is now.
  const mob = from ? new Vec3(from.x, from.y, from.z) : null;
  const usable = cells.filter((c) => !mob || c.offset(0.5, 0, 0.5).distanceTo(mob) >= bot.entity.position.distanceTo(mob) - 0.5);
  usable.sort((a, b) => a.distanceTo(here) - b.distanceTo(here));
  const cell = usable[0];
  if (!cell) return "at the edge of a deadly drop, no cell away from it within 3";
  try {
    // One short try: the fight waits for it.
    await goTo(ctx, { x: cell.x, y: cell.y, z: cell.z }, { range: 0, timeoutMs: 1500 });
    return `stepped back from the edge of a deadly drop to (${cell.x}, ${cell.y}, ${cell.z})`;
  } catch {
    return "at the edge of a deadly drop, the step back failed";
  }
}

/** 10z: the step out of a blow's push is this long at most (a stand two off, a step up). */
const PUSH_STEP_MS = 1500;
/** 10z2: a step up through a via (fightEdge.ts stepVia) jumps within this of the via's middle: at its face, 0.8 off. */
const VIA_JUMP = 0.9;
/** 11d: a walk to a stand beyond two (a mob still coming, rimCharge) is this long at most. */
const PUSH_WALK_MS = 2500;
/** 11d: a mob coming at the bot strikes it still from this far above or below its feet once there (a slope's step or two). */
export const COMING_DY = PUSH_MOBS_DY + 1;

/**
 * 10z (z10q-s8): with a mob at hand (fightEdge.ts PUSH_MOBS_WITHIN) whose blow's push carries the bot over a deadly edge
 * (blowsCarryOver), a step to the nearest stand where no such push does (pushClearStand), facing the nearest of them with
 * the shield up when one is carried (a blocked blow pushes nothing), by the keys (a player backing off, not the
 * pathfinder's walk that turns its back). "" when no mob at hand pushes the bot over an edge; else what it did.
 * 11d (z10s-s5): each mob's push by its kind (a hoglin's longer, and its throw's ways): whether a blow carries the bot over by
 * its open push, the stand by its blocked push when a shield is carried (the fight after holds it up); `coming`, the ids of
 * mobs that strike coming at the bot from further off (reflexes.ts rimCharge), looked at with those at hand; `reach`, the
 * stands looked at this far for them (the ones beyond two walked to by the pathfinder, PUSH_WALK_MS at most); `keepShield`, the
 * shield left up at the end (the caller's fight goes on with it: lowered and raised again, its block's quarter second began anew).
 * 19d3 (docs/phases/19d3.md): `lowerShield`, the shield fight's own step (its rim guard's, in the window after the hoglins'
 * swings): a raised shield lowered for the step where 19d2's reading holds (fightEdge.ts rimStepBegins); `raiseBy`, the time
 * by which such a lowered shield is up again wherever the feet are (fightEdge.ts raiseShieldBy: before the hoglins' next blow).
 */
export async function stepOutOfThePush(ctx: ActionContext, options: { coming?: readonly number[]; reach?: number; keepShield?: boolean; lowerShield?: boolean; raiseBy?: number } = {}): Promise<string> {
  const { bot } = ctx;
  if (!bot.entity?.onGround) return "";
  const lookup = (p: Vec3) => bot.blockAt(p);
  const feet = bot.entity.position.clone();
  const mobs = mobsAtHand(bot, PUSH_MOBS_WITHIN).filter((e) => bot.entities[e.id] && !isDead(bot, bot.entities[e.id]));
  // 10l, the owner's word: no move on a narrow place while an enderman is about (endermanFight.ts holds it there, sneaking).
  // 16q (docs/phases/16q.md, enderRim.ts): an enderman at hand read as the rest, the stand within the step's reach only (no walk).
  const reachFor = pushStepReach(mobs.map((e) => e.name), Math.max(PUSH_STAND_REACH, options.reach ?? PUSH_STAND_REACH), PUSH_STAND_REACH);
  if (reachFor === null) return "";
  const coming = (options.coming ?? [])
    .filter((id) => !mobs.some((e) => e.id === id))
    .map((id) => bot.entities[id])
    .filter((e) => !!e?.position && !isDead(bot, e) && e.name !== "enderman")
    .map((e) => ({ ...e.position, id: e.id, name: e.name ?? "", at: "coming" }));
  const pushing = [
    ...blowsCarryOver(lookup, feet, mobs.map((e) => ({ ...e.position, id: e.id, name: e.name, at: "at hand" })), bot.health),
    ...blowsCarryOver(lookup, feet, coming, bot.health, COMING_DY)
  ];
  if (pushing.length === 0) return "";
  const what = `${pushing.map((m) => `${m.name} ${m.at}`).join(" and ")}, its blow's push over a deadly edge`;
  const reach = reachFor;
  // With a shield the fight after holds it up toward them: the stand where their blocked blows' push is clear (a hoglin's
  // blocked blow carries 2.2 at most, its open one up to 5.4: near a rim no stand is clear of that, 11d's drill).
  // 16d (docs/phases/16d.md, the owner's word): one where their open blows' push is clear too, where there is one within the
  // step's reach (fightEdge.ts pushClearStandRead: no walk where 11d's stand is a step); 11d's by the blocked push only where
  // there is none.
  const standMobs = [...mobs.map((e) => ({ x: e.position.x, y: e.position.y, z: e.position.z, name: e.name })), ...coming.map((m) => ({ x: m.x, y: m.y, z: m.z, name: m.name }))];
  const read = pushClearStandRead(lookup, feet, standMobs, bot.health, reach, carriesShield(bot));
  pushStandLine(bot, { feet: { x: feet.x, y: feet.y, z: feet.z }, mobs: standMobs, health: bot.health, reach, blocked: carriesShield(bot), cell: read ? { x: read.cell.x, y: read.cell.y, z: read.cell.z } : null, push: read?.push ?? null });
  const cell = read?.cell ?? null;
  if (!cell) return `${what}: no stand within ${reach} where it is not`;
  const target = new Vec3(cell.x + 0.5, cell.y, cell.z + 0.5);
  const shield = shieldInOffHand(bot);
  stopNavigation(bot);
  bot.clearControlStates();
  const there = (): boolean => {
    const p = bot.entity.position;
    // 15l: with the shield up (a fifth of the pace, no run-on) at the stand's middle itself (useSlow.ts stepArrival).
    return Math.hypot(target.x - p.x, target.z - p.z) < stepArrival(usingItem(bot)) && Math.floor(p.y + 0.2) === cell.y && bot.entity.onGround;
  };
  // 11d: a stand beyond two, for a mob still coming: a short walk there (the pathfinder's), then faced as below.
  // 12t: as the body walks it now (walkOffTheRim: a plan that places or digs is walked on foot instead).
  const far = Math.max(Math.abs(cell.x - Math.floor(feet.x)), Math.abs(cell.z - Math.floor(feet.z))) > PUSH_STAND_REACH;
  if (far) {
    try {
      await walkOffTheRim(ctx, new goals.GoalBlock(cell.x, cell.y, cell.z), PUSH_WALK_MS, "to a stand clear of the push", (judged) => goTo(judged, { x: cell.x, y: cell.y, z: cell.z }, { range: 0, timeoutMs: PUSH_WALK_MS }));
    } catch {
      // not there: said below
    }
  }
  let until = Date.now() + PUSH_STEP_MS;
  // 19d2 (docs/phases/19d2.md, fightEdge.ts rimStepFast): where even their blocked blow's push carries the bot over (a rim with
  // 0.2 of floor under the box), the shield saves the hurt, not the fall: the step at the full pace with the shield down, the
  // shield up once the feet are out of that reading. A shield already up (the fight's, before its rim guard's step) stays up and
  // the step goes as on the line: lowered, an open blow throws further, and raised again its block's quarter second begins anew
  // (rimFence11p's defend: a blow 0.3 s after such a lowering hurt and threw the bot 5.3 down).
  const pushingNow = (): Array<{ x: number; y: number; z: number; name?: string }> =>
    pushing.flatMap((m) => {
      const e = bot.entities[m.id];
      return e?.position && !isDead(bot, e) ? [{ x: e.position.x, y: e.position.y, z: e.position.z, name: m.name }] : [];
    });
  // Read where the step begins (after a walk to a stand beyond two, there), and only for a step still to go.
  // 19d3 (docs/phases/19d3.md, the owner's word): the shield fight's own step off such a rim (`lowerShield`: its rim guard's, in
  // the window after the hoglins' swings) lowers its raised shield too: the bot does not stand and block there.
  const upAtStart = !!shield && bot.usingHeldItem;
  let fast = !there() && rimStepBegins(!!shield, upAtStart, rimStepFast(lookup, bot.entity.position, pushingNow(), bot.health), options.lowerShield === true);
  const lowered = fast && upAtStart;
  if (lowered) bot.deactivateItem();
  const began = Date.now();
  const fastAtStart = fast;
  let raisedAfter: number | null = null;
  let raised = false;
  const raise = (): void => {
    if (shield && !raised) {
      bot.activateItem(true);
      raised = true;
    }
  };
  // 10z2 (docs/phases/10z2.md, fightEdge.ts stepVia): a diagonal stand whose straight way passes a block's corner, at the pace
  // (the shield up), through the neighbour on the way with room: its middle first until the body is clear of the corner.
  const fromCell = new Vec3(Math.floor(feet.x), Math.floor(feet.y + 0.2), Math.floor(feet.z));
  // The reading in both arms (the drills' push_step line); with the knob off no via is taken.
  const viaRead = far ? null : stepVia(lookup, feet, cell, true);
  const via = far ? null : stepVia(lookup, feet, cell);
  const viaMiddle = via ? via.offset(0.5, 0, 0.5) : null;
  let viaDone = !via || viaCleared(bot.entity.position, fromCell, via);
  // The drills' reading in both arms: whether the body got clear of the corner read (viaRead) during the step.
  let clearedRead = !viaRead || viaCleared(bot.entity.position, fromCell, viaRead);
  // The way left: through the via's middle while the corner is ahead (its time at the pace, paceStepMs).
  const wayLeft = (p: Vec3Like): number => (viaMiddle && !viaDone ? Math.hypot(viaMiddle.x - p.x, viaMiddle.z - p.z) + Math.hypot(target.x - viaMiddle.x, target.z - viaMiddle.z) : Math.hypot(target.x - p.x, target.z - p.z));
  try {
    if (!fast) raise();
    // 15l: with the shield up the step goes at a fifth of the pace (useSlow.ts): its time by its way at that pace.
    until = Date.now() + paceStepMs(PUSH_STEP_MS, wayLeft(bot.entity.position), usingItem(bot));
    while (!there() && Date.now() < until && !ctx.signal.aborted && bot.health > 0) {
      const p = bot.entity.position;
      if (!viaDone && viaCleared(p, fromCell, via as Vec3)) viaDone = true;
      if (!clearedRead && viaCleared(p, fromCell, viaRead as Vec3)) clearedRead = true;
      // 10z2: at the pace, the via's middle until the corner is cleared (at the full pace the run carries the body past it: the line).
      const aim = viaMiddle && !viaDone && usingItem(bot) ? viaMiddle : target;
      const dx = aim.x - p.x;
      const dz = aim.z - p.z;
      const len = Math.hypot(dx, dz);
      // 19d2: out of their blocked blow's push: the shield up toward them, the rest of the way at the pace (its time anew).
      // 19d3: a shield lowered for the step is up again by `raiseBy` (before the hoglins' next blow), wherever the feet are.
      const due = lowered && options.raiseBy !== undefined && Date.now() >= options.raiseBy;
      if (fast && (due || (bot.entity.onGround && !rimStepFast(lookup, p, pushingNow(), bot.health)))) {
        fast = false;
        raisedAfter = Date.now() - began;
        raise();
        until = Math.max(until, Date.now() + paceStepMs(PUSH_STEP_MS, wayLeft(p), usingItem(bot)));
      }
      // Facing the nearest of those at hand (the shield toward its blow), else the stand.
      const near = pushing.map((m) => bot.entities[m.id]).filter((e) => e && !isDead(bot, e)).sort((a, b) => a.position.distanceTo(p) - b.position.distanceTo(p))[0];
      // 16q: an enderman by its feet (endermanFight.ts: an angry one looked in the eyes within 4 teleports off).
      const look = near ? near.position.offset(0, near.name === "enderman" ? 0.3 : (near.height ?? 1.8) * 0.8, 0) : target.offset(0, 1.6, 0);
      await bot.lookAt(look, true);
      const keys = len > 0.05 ? keysFor(bot.entity.yaw, dx / len, dz / len) : { forward: false, back: false, left: false, right: false };
      for (const k of ["forward", "back", "left", "right"] as const) bot.setControlState(k, keys[k]);
      // 10z2: toward the via (a straight neighbour) the jump at its face (the body touches it 0.8 off its middle), not short of it.
      bot.setControlState("jump", cell.y > Math.floor(p.y + 0.2) && len < (aim === viaMiddle ? VIA_JUMP : 1.3));
      await sleep(ctx, 50);
    }
    // 19d2: the caller's fight goes on with it up (`keepShield`), as after a step with the shield up the whole way.
    if (options.keepShield) raise();
  } finally {
    bot.clearControlStates();
    if (raised && !options.keepShield) bot.deactivateItem();
  }
  const ok = there() || (Math.floor(bot.entity.position.x) === cell.x && Math.floor(bot.entity.position.z) === cell.z && Math.floor(bot.entity.position.y + 0.2) === cell.y);
  pushStepLine(bot, { cell: { x: cell.x, y: cell.y, z: cell.z }, far, fast: fastAtStart, lowered, raisedAfter, ms: Date.now() - began, there: ok, via: viaRead ? { x: viaRead.x, y: viaRead.y, z: viaRead.z } : null, viaTaken: !!via, cleared: clearedRead });
  // 19d2: "the shield up" when it was up for the step (the line's whole step; the fast step's rest out of the blocked push).
  return ok ? `${what}: ${far ? "walked" : "stepped"} to (${cell.x}, ${cell.y}, ${cell.z}), where it is not${raised ? ", the shield up" : ""}` : `${what}: the ${far ? "walk" : "step"} to (${cell.x}, ${cell.y}, ${cell.z}) did not get there`;
}

/** 16d: the stand's choice for the drills (a `push_stand` event on the bot, as rimFence.ts's `rim_fence`); no model reads it. */
function pushStandLine(bot: Bot, what: { feet: Vec3Like; mobs: ReadonlyArray<Vec3Like & { name?: string }>; health: number; reach: number; blocked: boolean; cell: Vec3Like | null; push: "open" | "blocked" | null }): void {
  try {
    (bot as unknown as { emit(event: string, what: unknown): void }).emit("push_stand", what);
  } catch {
    // the trace's trouble only
  }
}

/**
 * 19d2: the step's end for the drills (a `push_step` event): whether it began at the full pace, when the shield came up, its time. 19d3:
 * `lowered`, a raised shield lowered for it. 10z2: `via`, the corner's via read (fightEdge.ts stepVia, in both arms), `viaTaken` (the
 * knob on), `cleared` (the body clear of the corner by the step's end).
 */
function pushStepLine(bot: Bot, what: { cell: Vec3Like; far: boolean; fast: boolean; lowered: boolean; raisedAfter: number | null; ms: number; there: boolean; via: Vec3Like | null; viaTaken: boolean; cleared: boolean }): void {
  try {
    (bot as unknown as { emit(event: string, what: unknown): void }).emit("push_step", what);
  } catch {
    // the trace's trouble only
  }
}

/**
 * 12t (z11o-s7, 174.5 min): the movements of off_the_rim's walks when their usual plan builds or digs (walkOffTheRim): over what
 * is there, as the body walks it now: no block placed, no tower (blastFloor.ts onFootMovements), nothing dug. Each of those takes
 * the hand that raises the shield and holds the body at the rim while the mob comes: on the shore of the lava sea the way back's
 * usual plan towered twice in place (a cell with no floor of its own is no edge: nav.ts cliffEdgeStepCost), the shield down,
 * and the hoglin's open blow met the body mid-jump; in the drill (shoreRim12t.itest) a plan from a tower's top dug the tower
 * down as the hoglin came. A copy.
 */
export function rimWalkMovements<M extends object>(usual: M): M {
  const m = onFootMovements(usual);
  (m as unknown as { canDig: boolean }).canDig = false;
  return m;
}

/** 12t: whether a plan's moves place a block or dig one (a tower's step, a bridge's block, a dig through). Pure. */
export function planBuildsOrDigs(path: ReadonlyArray<{ x: number; y: number; z: number }>): boolean {
  return path.some((n) => {
    const move = n as { toPlace?: unknown[]; toBreak?: unknown[] };
    return (move.toPlace?.length ?? 0) > 0 || (move.toBreak?.length ?? 0) > 0;
  });
}

/** 12t: a way on foot (rimWalkMovements) is looked for this long before off_the_rim walks (none found: no walk, the brace). */
export const ON_FOOT_PLAN_MS = 400;

type Planner = { getPathFromTo?: (movements: unknown, start: Vec3, goal: goals.Goal, options: { timeout: number }) => Generator<{ result: { status: string } }> };

/**
 * 12t (z11r-s2): whether the plugin's search finds a way on foot (`movements`) from where the bot stands to `goal` within `ms`
 * (its slices, as nav.ts stagedGoto runs them). With none, a walk with those movements stands its whole search (the plugin's
 * think time, 10 s; the walk's own 3 at most) in place at the rim, the shield down: z11r-s2's drill on the fix, the hoglin's
 * open blow 1.9 s into it.
 */
export async function planOnFoot(bot: Bot, movements: object, goal: goals.Goal, ms = ON_FOOT_PLAN_MS): Promise<boolean> {
  const planner = bot.pathfinder as unknown as Planner;
  if (typeof planner?.getPathFromTo !== "function" || !bot.entity) return false;
  const search = planner.getPathFromTo(movements, bot.entity.position.clone(), goal, { timeout: ms });
  let result = search.next().value?.result;
  while (result?.status === "partial") {
    await pathTurn();
    result = search.next().value?.result;
  }
  return result?.status === "success";
}

/**
 * 12t: `goal` walked as the body walks it now. First a way on foot looked for (planOnFoot, ON_FOOT_PLAN_MS): none, no walk (an
 * error: the caller's "did not get there", the shield toward the mob where the bot stands, as 11d's answer with no way). Then the
 * walk as it was (`usualWalk`: runGoal to `goal` unless the caller had another), every plan of it judged (nav.ts withWalkVeto,
 * the context's own judge first): one that places or digs (planBuildsOrDigs) is refused before a move of it is made, and the walk
 * goes on to `goal` with rimWalkMovements for the time left, the usual movements back after. A plan on foot is walked as before,
 * by the same walk (the planner's choice among ways of the same cost stays its own).
 */
export async function walkOffTheRim(ctx: ActionContext, goal: goals.Goal, timeoutMs: number, what: string, usualWalk?: (judged: ActionContext) => Promise<unknown>): Promise<void> {
  const until = Date.now() + timeoutMs;
  const rim = rimWalkMovements(ctx.bot.pathfinder.movements);
  if (!(await planOnFoot(ctx.bot, rim, goal))) throw new ActionError("unreachable", `${what}: no way there on foot within ${ON_FOOT_PLAN_MS} ms`, { onFoot: false });
  throwIfAborted(ctx);
  const prior = walkVetoOf(ctx);
  const builds = new ActionError("failed", `${what}: its plan builds or digs at the rim`, { builds: true });
  const veto: WalkVeto = (path, status, words, from) => prior?.(path, status, words, from) ?? (planBuildsOrDigs(path) ? builds : null);
  const judged = withWalkVeto(ctx, veto);
  try {
    await (usualWalk ? usualWalk(judged) : runGoal(judged, goal, timeoutMs, what));
    return;
  } catch (error) {
    if (error !== builds || ctx.signal.aborted) throw error;
  }
  const left = until - Date.now();
  if (left < 250) throw builds;
  const usual = ctx.bot.pathfinder.movements;
  ctx.bot.pathfinder.setMovements(rim);
  try {
    await runGoal(ctx, goal, left, what);
  } finally {
    ctx.bot.pathfinder.setMovements(usual);
  }
}

/** The movement keys for a step along (dx, dz) (unit) with the bot facing `yaw` (mineflayer's: 0 north, forward (-sin, -cos)). */
function keysFor(yaw: number, dx: number, dz: number): { forward: boolean; back: boolean; left: boolean; right: boolean } {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const ahead = dx * fx + dz * fz;
  const right = dx * -fz + dz * fx;
  return { forward: ahead > 0.38, back: ahead < -0.38, right: right > 0.38, left: right < -0.38 };
}


/** 11y: the step off a blaze's rim is this long at most (a stand two off, a step up or down). */
const RIM_STEP_MS = 1500;
/** 11y: the stand of the step off a blaze's rim is within this many cells (blazeRim.ts RIM_STAND_REACH). */
const RIM_STEP_CELLS = 2;

/**
 * 15l: the step off a blaze's rim, its longest (a stand RIM_STEP_CELLS off on both axes) with the shield up at a fifth of the
 * pace (paceStepMs); the reaction's hold outlives it (reflexes.ts).
 */
export function blazeRimStepMs(using = true): number {
  return paceStepMs(RIM_STEP_MS, Math.SQRT2 * RIM_STEP_CELLS, using);
}

/**
 * 11y (z11c-s2r2, blazeRim.ts): off a stand where a blaze's fireball's open hit carries the bot over a deadly edge, to `cell`
 * (blazeClearStand: within two, its push clear), by the keys facing the blaze with the shield up (raised only when it is not up
 * already: a raise begins the block's quarter second anew), as 10z's step out of a blow's push. What it did.
 */
export async function stepOffBlazeRim(ctx: ActionContext, blazeId: number, cell: Vec3): Promise<string> {
  const { bot } = ctx;
  const target = new Vec3(cell.x + 0.5, cell.y, cell.z + 0.5);
  const shield = shieldInOffHand(bot);
  const raised = shield && !bot.usingHeldItem;
  stopNavigation(bot);
  bot.clearControlStates();
  const there = (): boolean => {
    const p = bot.entity.position;
    // 15l: with the shield up (a fifth of the pace, no run-on) at the stand's middle itself (useSlow.ts stepArrival).
    return Math.hypot(target.x - p.x, target.z - p.z) < stepArrival(usingItem(bot)) && Math.floor(p.y + 0.2) === cell.y && bot.entity.onGround;
  };
  let until = Date.now() + RIM_STEP_MS;
  try {
    if (raised) bot.activateItem(true);
    // 15l: with the shield up the step goes at a fifth of the pace (useSlow.ts): its time by its way at that pace.
    until = Date.now() + paceStepMs(RIM_STEP_MS, Math.hypot(target.x - bot.entity.position.x, target.z - bot.entity.position.z), usingItem(bot));
    while (!there() && Date.now() < until && !ctx.signal.aborted && bot.health > 0) {
      const p = bot.entity.position;
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      const len = Math.hypot(dx, dz);
      const blaze = bot.entities[blazeId];
      await bot.lookAt(blaze?.position ? blaze.position.offset(0, (blaze.height ?? 1.8) * 0.8, 0) : target.offset(0, 1.6, 0), true);
      const keys = len > 0.05 ? keysFor(bot.entity.yaw, dx / len, dz / len) : { forward: false, back: false, left: false, right: false };
      for (const k of ["forward", "back", "left", "right"] as const) bot.setControlState(k, keys[k]);
      bot.setControlState("jump", cell.y > Math.floor(p.y + 0.2) && len < 1.3);
      await sleep(ctx, 50);
    }
  } finally {
    bot.clearControlStates();
    if (raised) bot.deactivateItem();
  }
  const ok = there() || (Math.floor(bot.entity.position.x) === cell.x && Math.floor(bot.entity.position.z) === cell.z && Math.floor(bot.entity.position.y + 0.2) === cell.y);
  return ok ? `stepped to (${cell.x}, ${cell.y}, ${cell.z}), where its hit's push is clear${shield ? ", the shield up" : ""}` : `the step to (${cell.x}, ${cell.y}, ${cell.z}) did not get there`;
}
