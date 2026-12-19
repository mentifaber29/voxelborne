// Round xh2 (docs/phases/xh2.md): the look stays on the mob fought, and a hit goes out only once the look the server has puts the
// crosshair on the mob's box. The owner's word of 2026-12-12 (translated): "he may only hit or dig what he is looking at right now,
// in his direct line of sight", and of the fights: the look does not stay on the mob; it swings, and the hit lands mid-swing.
//
// The case, combat.ts's fight with no shield (mc.attack, the defend reflex's chase): the chase's walk (mineflayer-pathfinder's
// GoalFollow) sets the look each tick to its path's next node, level (its monitorMovement: bot.look(heading, 0)), the sent look
// eased toward it by mineflayer's physics (3 rad/s); at each hit the loop turned the look to the mob at once (lookAt forced; aim.ts's
// look-first net writes it before the hit), and the next tick the walk took it back. The head went down to the mob at the hit and
// up again after it. A watcher's client steps another player's head over 3 ticks after each packet (1.21.11 client: the packet
// listener's rotate-head handling calls the living entity's head lerp with 3 steps, and its tick turns the head a third of what is
// left each tick), so the hit was seen while the head was still on its way. The shield fights (shield.ts) look at the mob each 50 ms
// and hit in the same turn: a flick when the point they look at jumps (out of reach to in reach, a mob that moved).
//
// The rule:
// - keep (combat.ts's fight with no shield, not the dragon, not in water, nothing held in use): each physics tick of the loop's
//   wait, after the walk's own look, with the mob in reach the walk is stopped (in reach nothing is to be gained by walking: the
//   hit is made from here) and the look is kept on the box: left as it is while it meets the box, else turned to the reach rule's
//   point at aim.ts's pace (TURN_DEG_PER_TICK), sent with that tick's packet. Out of reach and standing (the walk stopped, or none):
//   the look turned toward the mob where it is seen within KEEP_VIEW. Out of reach RESUME_TICKS in a row after a stop of its own:
//   the walk set again (the loop's follow). While the walk goes on, its yaw is left (it steers by it) and only the pitch is turned
//   toward the mob seen within KEEP_VIEW (the smoke run's chased pig: the walk's level look and the turn down at the reach's
//   edge made every hit after the first a turn of 13 to 22 degrees).
// - gate (that fight and the shield fights): a hit only when the look the server has (the last written, from the eyes it has)
//   meets the box first (aim.ts lookMeets, xh1's outlines and nm1's spared mobs included) and has not turned more than SETTLE_DEG
//   over the last HIT_SETTLE_TICKS ticks (the watchers' 3 steps); after GATE_WAIVE_MS of a hit held for the settling alone, the
//   hit goes out with the look on the box (a mob that circles the bot fast).
// Knobs fightLookKnobs.keep and .gate (XH2=off: neither, the line 3764d829; XH2=keep or XH2=gate: one alone).
// xh2c (docs/phases/xh2c.md, found by snow1's server test of the fights in powder snow): the gate held every hit whose look met,
// before the box, a block that xh1's rule makes the click's (a plant, powder snow): vanilla.ts's bot.attack would have broken
// that block (no hit made) and the next swing hit, but the call never went out. On main since xh2: xh1's chicken in grass and its
// cow behind tall grass, both done 3 of 3 in xh1, struck nothing in 15 s; a body in powder snow nothing in 12 s. Now such a look
// passes the gate (`breaksBefore`) and the settling still holds it. Knob fightLookKnobs.breaks (XH2C=off: held, xh2 as committed).
// strike1 (docs/phases/strike1.md; tobycm1 run 56): the gate held every hit whose look met a hostile mob before the box. nm1's
// crosshair (28a2: any entity the pick picks) counts such a mob as in the way. But vanilla.ts's bot.attack gives the blow to it, as
// a player's click would, and so does the game's pick, which takes the entity whose box holds the eyes at distance 0. In run 56 a
// second zombie stepped between the bot and the zombie its shield fight was after. For 9.4 s its box held the bot's eyes or stood
// first on the look. No blow went out until it stepped aside, and the bot died there with the shield up. Such a look now passes
// the gate (`hostileBefore`), and the settling still holds it. Knob fightLookKnobs.front (STRIKE1_FRONT=off: held, xh2 as
// committed). strikeLog.ts writes the hits the gate holds to the trace.
// settle1 (docs/phases/settle1.md; cm4gc-02, 108.8 min, "slain by Enderman" in a warped forest): the owner's word of 2026-12-14
// (translated): "why could he not simply aim at them and kill them, why must the look be calm; he should simply strike when he is
// looking at it". The gate's second half, the settling (SETTLE_DEG over HIT_SETTLE_TICKS, waived after GATE_WAIVE_MS), is dropped
// in every fight that asks the gate: a hit goes out as soon as the look the server has meets the box (or xh2c's block a click
// breaks, or strike1's hostile mob, before it). In cm4gc-02's last 2.6 s the gate held the hit at the enderman that killed the
// bot three times for the settling (178 ms at most), beside its 4 swings. Knob settleKnobs.strikeOnBox (SETTLE1=off: the settling, the line
// e60f487e).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { TURN_DEG_PER_TICK, aimEyes, claimLook, fromPacket, lookAngle, lookDirection, lookMeets, lookToward, sentRotation, serverEyesOf, turnSteps, type Look } from "./aim";
import { outlineOnLine, plantClick, type CellBlock, type OutlineHit } from "./crosshair";
import { blockerOnRay, blockersOf, boxOfEntity, frontBlowKnobs, neutralSwingKnobs, rayEntry, type Blocker } from "./neutralSwing";
import { nameOf, noteHeld } from "./strikeLog";

function knobsFromEnv(): { keep: boolean; gate: boolean; unknown: boolean; breaks: boolean; front: boolean } {
  const v = (process.env.XH2 ?? "").trim().toLowerCase();
  // xh2b: XH2B=off holds a hit while the sent look is unknown (xh2 as committed in 8994bbcd).
  const unknown = (process.env.XH2B ?? "on").trim().toLowerCase() !== "off";
  // xh2c: XH2C=off holds a hit whose look meets a block a click breaks before the box (xh2 as committed).
  const breaks = (process.env.XH2C ?? "on").trim().toLowerCase() !== "off";
  // strike1: STRIKE1_FRONT=off holds a hit whose look meets a hostile mob before the box (xh2 as committed).
  const front = (process.env.STRIKE1_FRONT ?? "on").trim().toLowerCase() !== "off";
  if (v === "off" || v === "line") return { keep: false, gate: false, unknown, breaks, front };
  if (v === "keep") return { keep: true, gate: false, unknown, breaks, front };
  if (v === "gate") return { keep: false, gate: true, unknown, breaks, front };
  return { keep: true, gate: true, unknown, breaks, front };
}

/**
 * xh2: the look kept on the mob, and the hit's gate; both off, the line 3764d829. xh2b: `unknown`, the gate's pass while the sent
 * look is not known. xh2c: `breaks`, the gate's pass for a look that meets a block a click breaks before the box. strike1: `front`,
 * the gate's pass for a look that meets a hostile mob before the box (the blow goes to it).
 */
export const fightLookKnobs = knobsFromEnv();

/**
 * settle1 (see the top): `strikeOnBox`, the hit as soon as the look the server has meets the box, no settling asked; off
 * (SETTLE1=off): xh2's settling, the line e60f487e.
 */
export const settleKnobs = { strikeOnBox: (process.env.SETTLE1 ?? "on").trim().toLowerCase() !== "off" };

/** A watcher's client steps a head's turn over this many ticks (1.21.11). */
export const HIT_SETTLE_TICKS = 3;
/** The sent look's turn over HIT_SETTLE_TICKS ticks under this counts as settled (a mob walking past at 2 blocks: about 7 a tick). */
export const SETTLE_DEG = 15;
/** A hit held for the settling alone this long goes out (the look on the box). */
export const GATE_WAIVE_MS = 300;
/** Out of reach this many ticks in a row after the keep stopped the walk: the walk again. */
export const RESUME_TICKS = 3;
/** Standing out of reach: the look turned toward a mob seen within this from the eyes. */
export const KEEP_VIEW = 8;

export interface FightLookReport {
  /** Ticks the look met the box and was left. */
  kept: number;
  /** Ticks the keep turned the look. */
  turns: number;
  /** Ticks of a walk the keep turned the pitch alone. */
  pitched: number;
  /** Walks the keep stopped in reach, and set again out of reach. */
  stops: number;
  resumes: number;
  /** Hits held by the gate: the look not on the box, or not settled. */
  heldOff: number;
  heldUnsettled: number;
  /** Hits let through after GATE_WAIVE_MS unsettled. */
  waived: number;
  /** xh2b: hits let through with nothing known of the look the server has. */
  unknown: number;
  /** xh2c: hits let through whose look meets a block a click breaks (a plant, powder snow) before the box. */
  breaks: number;
  /** strike1: hits let through whose look meets a hostile mob before the box (28a2: the blow goes to it). */
  front: number;
}

const reports = new WeakMap<Bot, FightLookReport>();

export function fightLookReport(bot: Bot): FightLookReport {
  let r = reports.get(bot);
  if (!r) {
    r = { kept: 0, turns: 0, pitched: 0, stops: 0, resumes: 0, heldOff: 0, heldUnsettled: 0, waived: 0, unknown: 0, breaks: 0, front: 0 };
    reports.set(bot, r);
  }
  return r;
}

// ---- pure decisions -------------------------------------------------------------------------------------------------------------

export interface KeepView {
  /** The keep acts now (its fight, not in water, nothing held in use). */
  handles: boolean;
  inReach: boolean;
  walking: boolean;
  /** Ticks out of reach in a row. */
  outTicks: number;
  /** The walk was stopped by the keep and not set again since. */
  stopped: boolean;
}

/** xh2 (pure): this tick's keep: stop the walk, set it again, and the look: whole, its pitch alone (a walk steers by the yaw), none. */
export function keepDecision(v: KeepView): { stop: boolean; resume: boolean; look: "whole" | "pitch" | null } {
  if (!v.handles) return { stop: false, resume: false, look: null };
  if (v.inReach) return { stop: v.walking, resume: false, look: "whole" };
  const resume = v.stopped && v.outTicks >= RESUME_TICKS;
  return { stop: false, resume, look: v.walking || resume ? "pitch" : "whole" };
}

/**
 * xh2 (pure): whether the sent looks of the last ticks (oldest first, one a tick, the look the server has now last) stay within
 * SETTLE_DEG of the last one, over HIT_SETTLE_TICKS ticks or more.
 */
export function settledOver(looks: readonly Look[]): boolean {
  if (looks.length < HIT_SETTLE_TICKS + 1) return false;
  const now = looks[looks.length - 1];
  return looks.every((l) => lookAngle(l, now) <= SETTLE_DEG);
}

/**
 * xh2 (pure): the gate's answer for a hit due now, the look on the box. settle1: `settle` false (settleKnobs.strikeOnBox), the
 * hit whatever the settling; true or left out, xh2's settling.
 */
export function gateAnswer(s: { on: boolean; settled: boolean; heldSinceMs: number | null; now: number; settle?: boolean }): "hit" | "off" | "unsettled" | "waived" {
  if (!s.on) return "off";
  if (s.settled || s.settle === false) return "hit";
  if (s.heldSinceMs !== null && s.now - s.heldSinceMs >= GATE_WAIVE_MS) return "waived";
  return "unsettled";
}

// ---- the sent look's settling, per bot ------------------------------------------------------------------------------------------

interface Settle {
  /** The sent look at each of the last ticks, oldest first. */
  looks: Look[];
  /** When a hit was first held for the settling alone (reset by a hit). */
  heldSince: number | null;
}

const settles = new WeakMap<Bot, Settle>();

/** The sent look's settling, tracked each physics tick from the first fight on (the tick's handler runs before its packet). */
function settleOf(bot: Bot): Settle {
  let s = settles.get(bot);
  if (!s) {
    const state: Settle = { looks: [], heldSince: null };
    s = state;
    settles.set(bot, state);
    bot.on("physicsTick", () => {
      const sent = sentRotation(bot);
      if (!sent) return;
      state.looks.push(fromPacket(sent));
      if (state.looks.length > HIT_SETTLE_TICKS + 1) state.looks.shift();
    });
  }
  return s;
}

/** Whether the look the server has meets the target's box first, from the eyes it has (aim.ts lookMeets, as a hit reads it). */
export function sentLookOn(bot: Bot, target: Entity): boolean {
  const sent = sentRotation(bot);
  if (!sent || !target?.position) return false;
  return lookMeets(bot, serverEyesOf(bot), fromPacket(sent), { entity: target, attack: true });
}

/** A hit's reach (aim.ts ENTITY_REACH). */
const HIT_REACH = 3;

/**
 * xh2c: the block a click breaks on the way (crosshair.ts plantClick: grass, a flower, powder snow) that the look the server has
 * meets first, before the target's box within reach, with no solid block before it; null when there is none (the look not
 * toward the box, nothing in the way, or a block the rule holds). vanilla.ts's bot.attack makes such a call the click on it.
 */
export function breaksBefore(bot: Bot, target: Entity): OutlineHit | null {
  const sent = sentRotation(bot);
  if (!sent || !target?.position || typeof bot.blockAt !== "function") return null;
  const eyes = serverEyesOf(bot);
  const dir = lookDirection(fromPacket(sent));
  const half = (target.width ?? 0.6) / 2;
  const t = rayEntry(eyes, dir, { min: target.position.offset(-half, 0, -half), max: target.position.offset(half, target.height ?? 1.8, half) });
  if (t === null || t > HIT_REACH) return null;
  const first = outlineOnLine((x, y, z) => bot.blockAt(new Vec3(x, y, z)) as CellBlock | null, eyes, eyes.plus(dir.scaled(t)));
  if (!first) return null;
  if (first.distance > 1e-6) {
    const solid = bot.world?.raycast?.(eyes, dir, first.distance) as unknown as { intersect: Vec3 } | null | undefined;
    if (solid && solid.intersect.distanceTo(eyes) < first.distance - 1e-6) return null;
  }
  return plantClick(first.name, bot.registry?.blocksByName?.[first.name]?.hardness) ? first : null;
}

/**
 * strike1 (see the top): the hostile mob that the look the server has meets first, with no block before it, on its way to the
 * target's box within reach (or that holds the eyes: the game's pick takes it then, whatever the look). vanilla.ts's hit gives the
 * blow to it (neutralSwing.ts crosshair, 28a2). null: none, or 28a2's rule off (the blow then goes to the target past it).
 */
export function hostileBefore(bot: Bot, target: Entity): Blocker | null {
  const sent = sentRotation(bot);
  if (!sent || !target?.position || !frontBlowKnobs.on || !neutralSwingKnobs.crosshair) return null;
  const eyes = serverEyesOf(bot);
  const dir = lookDirection(fromPacket(sent));
  const t = rayEntry(eyes, dir, boxOfEntity(target));
  const onBox = t !== null && t <= HIT_REACH;
  const first = blockerOnRay(eyes, dir, onBox ? t : HIT_REACH, blockersOf(bot, target, eyes));
  if (!first || first.kind !== "hostile" || (!onBox && first.distance > 1e-6)) return null;
  if (first.distance > 1e-6) {
    const solid = bot.world?.raycast?.(eyes, dir, first.distance) as unknown as { intersect: Vec3 } | null | undefined;
    if (solid && solid.intersect.distanceTo(eyes) < first.distance - 1e-6) return null;
  }
  return first;
}

/** strike1: a look in the trace's words, degrees as the game counts them (yaw from south, pitch up negative). */
function lookWords(sent: { yaw: number; pitch: number } | null): string {
  if (!sent) return "the look not known";
  return `yaw ${sent.yaw.toFixed(1)}, pitch ${sent.pitch.toFixed(1)}`;
}

/** strike1: what the look the server has meets instead of the target's box, for the trace (strikeLog.ts). */
function lookOff(bot: Bot, target: Entity): string {
  const sent = sentRotation(bot);
  const words = [`the look the server has (${lookWords(sent)})`];
  if (sent && target?.position) {
    const eyes = serverEyesOf(bot);
    const dir = lookDirection(fromPacket(sent));
    const t = rayEntry(eyes, dir, boxOfEntity(target));
    const onBox = t !== null && t <= HIT_REACH;
    const first = blockerOnRay(eyes, dir, onBox ? t : HIT_REACH, blockersOf(bot, target, eyes));
    const solid = bot.world?.raycast?.(eyes, dir, onBox ? t : HIT_REACH) as unknown as { position: Vec3; name?: string; intersect: Vec3 } | null | undefined;
    const tSolid = solid ? solid.intersect.distanceTo(eyes) : Infinity;
    if (first && first.distance <= tSolid) words.push(`meets ${first.name} #${first.id} (${first.kind ?? "held"}) ${first.distance < 1e-6 ? "round the eyes" : `${first.distance.toFixed(2)} off`} first`);
    else if (solid) words.push(`meets ${solid.name ?? "a block"} at (${solid.position.x}, ${solid.position.y}, ${solid.position.z}) first`);
    else words.push(onBox ? "is on its box, an outline or a mob in the way" : `misses its box (${nameOf(target)} ${target.position.distanceTo(eyes).toFixed(1)} off)`);
  }
  const digging = (bot as unknown as { targetDigBlock?: { name?: string; position?: Vec3 } | null }).targetDigBlock;
  if (digging?.position) words.push(`a dig of ${digging.name ?? "a block"} at (${digging.position.x}, ${digging.position.y}, ${digging.position.z}) going on`);
  return words.join(", ");
}

/**
 * xh2: whether a hit at `target` due now may go out (fightLookKnobs.gate): the look the server has on its box, settled for the
 * watchers' 3 ticks (or held for that alone GATE_WAIVE_MS). True with the gate off. Counts what it holds. settle1
 * (settleKnobs.strikeOnBox): the look on the box alone, no settling.
 */
export function hitAllowed(bot: Bot, target: Entity): boolean {
  if (!fightLookKnobs.gate) return true;
  // xh2b: nothing known of the look the server has (no look-first hook on the bot, aim.ts installLookFirst: a bot in a unit
  // test; or nothing written yet): the gate cannot read it and holds nothing, the line's hit. Before, such a bot's hits were
  // held for good (drw1's cornered fight on a bot in memory struck none). In play every bot has the hook (vanilla.ts) and
  // writes its look each tick from the join. fightLookKnobs.unknown off: held (xh2 as committed).
  if (fightLookKnobs.unknown && !sentRotation(bot)) {
    fightLookReport(bot).unknown += 1;
    return true;
  }
  const settle = settleOf(bot);
  const report = fightLookReport(bot);
  if (!sentLookOn(bot, target)) {
    // xh2c: the look meets a block the click breaks before the box: the call goes out as that click (vanilla.ts).
    if (fightLookKnobs.breaks && breaksBefore(bot, target)) report.breaks += 1;
    // strike1: the look meets a hostile mob before the box: the blow goes to it (vanilla.ts, 28a2).
    else if (fightLookKnobs.front && hostileBefore(bot, target)) report.front += 1;
    else {
      report.heldOff += 1;
      noteHeld(bot, target, "off", () => lookOff(bot, target));
      return false;
    }
  }
  // The looks the ticks found (each the one written before it) and the one the server has now (written since, or the same).
  const sent = sentRotation(bot);
  const looks = sent ? [...settle.looks, fromPacket(sent)] : settle.looks;
  // settle1 (settleKnobs.strikeOnBox): the look on the box is enough; the settling is asked only on the line.
  const answer = gateAnswer({ on: true, settled: settledOver(looks), heldSinceMs: settle.heldSince, now: Date.now(), settle: !settleKnobs.strikeOnBox });
  if (answer === "unsettled") {
    settle.heldSince ??= Date.now();
    report.heldUnsettled += 1;
    noteHeld(bot, target, "unsettled", () => `the look the server has not settled (${lookWords(sent)})`);
    return false;
  }
  if (answer === "waived") report.waived += 1;
  settle.heldSince = null;
  return true;
}

// ---- the keep ----------------------------------------------------------------------------------------------------------------

export interface KeepSeam {
  target(): Entity | null;
  /** The keep acts now (its fight, not in water, nothing held in use). */
  handles(): boolean;
  /** The reach rule's point of the box (vanilla.ts entityInReach), or null out of reach. */
  reach(): Vec3 | null;
  /** A point of the box seen within KEEP_VIEW, for a look while standing out of reach; null: none. */
  view(): Vec3 | null;
  walking(): boolean;
  stopWalk(): void;
  resumeWalk(): void;
}

export interface Keeper {
  /** The keep acts on the ticks while `on` (the loop's wait). */
  active(on: boolean): void;
  /** The keep holds the look now (its knob, its fight's conditions): the loop's hit then leaves the look to it. */
  holds(): boolean;
  dispose(): void;
}

/** xh2: the keep (see the top), a physics tick listener for one fight; with fightLookKnobs.keep off, a keeper that does nothing. */
export function keepFightLook(bot: Bot, seam: KeepSeam): Keeper {
  if (!fightLookKnobs.keep) return { active: () => undefined, holds: () => false, dispose: () => undefined };
  settleOf(bot);
  const report = fightLookReport(bot);
  let on = false;
  let stopped = false;
  let outTicks = 0;
  const onTick = (): void => {
    if (!on || !bot.entity) return;
    const target = seam.target();
    if (!target?.position) return;
    const handles = seam.handles();
    const point = handles ? seam.reach() : null;
    outTicks = point ? 0 : outTicks + 1;
    const d = keepDecision({ handles, inReach: !!point, walking: seam.walking(), outTicks, stopped });
    if (d.stop) {
      seam.stopWalk();
      stopped = true;
      report.stops += 1;
    }
    if (d.resume) {
      seam.resumeWalk();
      stopped = false;
      report.resumes += 1;
    }
    if (!d.look) return;
    const aim = point ?? seam.view();
    if (!aim) return;
    if (d.look === "pitch") {
      // The walk's yaw (it steers by it), the pitch toward the mob, not forced: mineflayer eases the sent look toward both as it
      // eased the walk's, and nothing of the walk changes.
      const to = lookToward(aimEyes(bot), aim);
      if (Math.abs(to.pitch - bot.entity.pitch) > 0.01) {
        void bot.look(bot.entity.yaw, to.pitch, false);
        report.pitched += 1;
      }
      return;
    }
    const eyes = aimEyes(bot);
    // The look this tick will carry: the one asked when the server has it already, else the one the server has (a walk's look
    // asked this tick, sent eased, is not the mob's), kept (dig1's watch reads it so too).
    const asked: Look = { yaw: bot.entity.yaw, pitch: bot.entity.pitch };
    const sentNow = sentRotation(bot);
    const sent = sentNow ? fromPacket(sentNow) : null;
    const pending = !sent || lookAngle(asked, sent) > 0.05;
    const keep = pending ? sent : asked;
    if (point && keep && lookMeets(bot, eyes, keep, { entity: target, attack: true })) {
      report.kept += 1;
      if (pending) {
        claimLook(bot);
        void bot.look(keep.yaw, keep.pitch, true);
      }
      return;
    }
    const to = lookToward(eyes, aim);
    const step = turnSteps(keep ?? asked, to, TURN_DEG_PER_TICK)[0] ?? to;
    claimLook(bot);
    void bot.look(step.yaw, step.pitch, true);
    report.turns += 1;
  };
  bot.on("physicsTick", onTick);
  return {
    active: (v) => {
      on = v;
    },
    holds: () => seam.handles(),
    dispose: () => {
      on = false;
      bot.removeListener("physicsTick", onTick);
    }
  };
}
