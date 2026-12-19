// Round swim1 (docs/phases/swim1.md; the rules and the line's measures: swimFast.ts): the stroke, the body's sprint-swim
// at the surface of open water, as a player swims across a river or a bay: down from the top with shift until the eyes are
// under, the sprint (the swimming pose begins), then up into the band just under the top, the eyes out, and on at 3.9
// b/s where the line floated at 2.2 (the pathfinder's ways) or 1.8 (swimAcross's).
//
// Whoever steers keeps the yaw and forward; the stroke takes jump, shift, the sprint and the pitch for the tick
// (strokeTick) and gives them back when it ends (letGoStroke). The pathfinder's ways get it from installSwimStroke's
// listener after the plugin's own (its follower holds jump and lets go of the sprint in water each tick; the stroke's keys
// come after and are what the lava guard settles at the tick's end). Only on a way that runs on through open water for
// STROKE_FROM; let go STROKE_EXIT before it ends, so the plugin's float and its lift out of the water take the bank as
// before. Not with food 6 or less or an item in use (the game's client sprints then neither: sprintPacket.ts, useSlow.ts),
// nor in a vehicle, nor under a ceiling, in running water or a bubble column (surfaceOver: the line's ways there).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { eyeWater, holdsWater } from "./breathing";
import { livePath } from "./jumps";
import { sprintFoodAllows } from "./sprintPacket";
import { mobKnown } from "./mobKnown";
import { boxOverGround, deepEnough, drownedAhead, passedNode, SPRINT_FLAG, sprintEnded, STROKE_EXIT, STROKE_FROM, strokeKeys, surfaceOver, swimFastKnobs, waterStretch } from "./swimFast";
import { isSwimming, wantSwimming } from "./underwater";
import { usingItem } from "./useSlow";

/** Who holds the stroke now: the pathfinder's walk or the swim's own steering. */
export type StrokeBy = "walk" | "own";
const stroking = new WeakMap<Bot, StrokeBy>();

/** Whether the stroke holds the bot's keys now (and for whom). */
export function strokeOf(bot: Bot): StrokeBy | null {
  return stroking.get(bot) ?? null;
}

/**
 * One tick of the stroke for `by`, the way running on `left` blocks through open water from the body: sets jump, shift, the
 * sprint and the pitch and says true; false (nothing set) where it does not swim, and the steering's own keys hold. The
 * steering lets go with letGoStroke when it takes its keys back.
 */
export function strokeTick(bot: Bot, left: number, by: StrokeBy): boolean {
  const e = bot.entity;
  if (!e?.position || bot.health <= 0 || (bot as unknown as { vehicle?: unknown }).vehicle) return false;
  const blockAt = (p: Vec3): Block | null => bot.blockAt(p);
  const p = e.position;
  const surface = surfaceOver(blockAt, p);
  if (!surface) return false;
  const was = stroking.get(bot) === by;
  const swimming = isSwimming(bot);
  if (left < (was ? STROKE_EXIT : STROKE_FROM)) return false;
  if (!was && !swimming && !deepEnough(blockAt, p, surface)) return false;
  if (!sprintFoodAllows(typeof bot.food === "number" ? bot.food : 20, bot.game?.gameMode === "creative") || usingItem(bot)) return false;
  if (swimFastKnobs.drowned && drownedAhead(p, e.yaw, knownDrowned(bot))) return false;
  const keys = strokeKeys({ swimming, feetY: p.y, vy: e.velocity.y, top: surface.top, eyesUnder: eyeWater(blockAt, p).inWater });
  bot.setControlState("jump", false);
  const last = lastTick.get(bot);
  bot.setControlState("sneak", keys.sneak && !boxOverGround(blockAt, p, e.onGround) && !(last && boxOverGround(blockAt, last.at, last.onGround)));
  if (keys.sprint) pressSprint(bot);
  else bot.setControlState("sprint", false);
  wantSwimming(bot);
  if (Math.abs(e.pitch - keys.pitch) > 1e-3) void Promise.resolve(bot.look(e.yaw, keys.pitch, true)).catch(() => undefined);
  stroking.set(bot, by);
  return true;
}

/**
 * When the stroke last pressed the sprint after it was let go: the server's end of the sprint within ECHO_MS after it is the
 * echo of the stop before it (a stage's new goal lets go of every key and keepGlide presses the sprint again in the same tick;
 * the server's flags of the stop may come after the press), not a stroke's end of it.
 */
const sprintFrom = new WeakMap<Bot, number>();
const ECHO_MS = 300;

function pressSprint(bot: Bot): void {
  if (!bot.getControlState("sprint")) sprintFrom.set(bot, Date.now());
  bot.setControlState("sprint", true);
}

/** The body's place and ground at the last tick (the place the server has when a key comes: boxOverGround). */
const lastTick = new WeakMap<Bot, { at: Vec3; onGround: boolean }>();

/** The drowned the bot knows of (mobKnown.ts: in view, in reach, kept, heard, or the ones that hit it), their feet. */
function knownDrowned(bot: Bot): Vec3[] {
  const out: Vec3[] = [];
  for (const m of Object.values(bot.entities ?? {})) {
    if (m?.name === "drowned" && m.position && m.isValid !== false && mobKnown(bot, m)) out.push(m.position);
  }
  return out;
}

/**
 * The stroke gives `by`'s keys back: shift, and the sprint while the feet are in water (the pose ends; out on the bank the
 * steering's sprint of this tick stays); jump and the look are the steering's again.
 */
export function letGoStroke(bot: Bot, by: StrokeBy): void {
  if (stroking.get(bot) !== by) return;
  stroking.delete(bot);
  bot.setControlState("sneak", false);
  const p = bot.entity?.position;
  if (p && holdsWater(bot.blockAt(p.floored()))) bot.setControlState("sprint", false);
}

/**
 * nav.ts's staged walk (stagedGoto: a way past 24 walked in stages of 8 moves, each a goto of its own that the plugin ends with
 * its full stop, the keys let go and the speed across set to nothing): the stroke over a stage's end in open water, so that it
 * does not dive again every 8 blocks (swim1.itest sea-30, the first fix arm: the pose lost at each stage's end, a dive and a
 * rise of a second each).
 *
 * - "stage": a stage is walked whose end is a float node in open water (stageEndsAfloat), with more of the walk after it: the
 *   stroke swims to the stage's end (no let-go STROKE_EXIT before it) and then holds the pose over the gap to the next
 *   stage's way (the glide: the sprint and forward held, the look's pitch, GLIDE_TICKS at most; the plugin's stop of the
 *   speed is left as it is).
 * - "glide": the stage before the last goto (to the goal itself) ended afloat: the glide over the gap only; that goto's way is
 *   swum as any other (let go before its end), and the mode ends with its first tick.
 * - null: none (set by nav when the staged walk ends, whichever way: a halt lets go at once).
 */
export type StageMode = "stage" | "glide" | null;
const stageModes = new WeakMap<Bot, Exclude<StageMode, null>>();
export function strokeThroughStage(bot: Bot, mode: StageMode): void {
  if (mode) stageModes.set(bot, mode);
  else stageModes.delete(bot);
}
/** At most this many ticks of the pose held between two stages. */
export const GLIDE_TICKS = 10;
const glided = new WeakMap<Bot, number>();

/**
 * nav.ts: a stage's goto has begun while the stroke glides between two stages. Its new goal let go of every key (the plugin's
 * resetPath), between two ticks: the sprint and forward pressed again at once, else the pose (it lasts only while the sprint
 * is held) ends before the next tick and the body sinks and dives again (the first wired arm on the server, sea-30: at every
 * stage's end the pose lost, a dive of a second each).
 */
export function keepGlide(bot: Bot): void {
  if (!swimFastKnobs.walks || !stageModes.has(bot) || strokeOf(bot) !== "walk" || !isSwimming(bot)) return;
  pressSprint(bot);
  bot.setControlState("forward", true);
}

/** A stage's end node (the pathfinder's move: its cell) is a float node in open water, the stroke's to swim through. */
export function stageEndsAfloat(bot: Bot, node: { x: number; y: number; z: number }): boolean {
  const at = new Vec3(Math.floor(node.x) + 0.5, Math.floor(node.y), Math.floor(node.z) + 0.5);
  return surfaceOver((p) => bot.blockAt(p), at)?.cell === Math.floor(node.y);
}

/**
 * swim.ts swimAcross's legs of 20 (each a swim of its own to within 3 of the leg's end): a leg with another after it is swum
 * through its end, and followSwim keeps the pose over to the next leg (the sprint and forward held while it is planned) where
 * the line stopped and dove again at each leg.
 */
const throughLegs = new WeakSet<Bot>();
export function strokeThroughLegs(bot: Bot, on: boolean): void {
  if (on) throughLegs.add(bot);
  else throughLegs.delete(bot);
}
export function legsThrough(bot: Bot): boolean {
  return swimFastKnobs.ownSwim && throughLegs.has(bot);
}

const installed = new WeakSet<Bot>();

/**
 * The stroke on the pathfinder's ways (swimFastKnobs.walks), once per bot: a physicsTick listener that must come after the
 * plugin's own and nav's (setupNavigation installs it after its listener). While the plugin walks (its path not done,
 * forward held), the stretch of its path through open water from the body (waterStretch) is what is left to swim.
 */
export function installSwimStroke(bot: Bot): void {
  if (installed.has(bot)) return;
  installed.add(bot);
  bot.on("physicsTick", () => {
    const path = livePath(bot);
    const e = bot.entity;
    const mode = swimFastKnobs.walks ? (stageModes.get(bot) ?? null) : null;
    const walking = swimFastKnobs.walks && path.length > 0 && bot.getControlState("forward");
    const gliding = glided.get(bot);
    if (!walking && mode && strokeOf(bot) === "walk" && isSwimming(bot) && (gliding ?? 0) < GLIDE_TICKS && e?.position) {
      // Between two stages in open water: the pose held until the next stage's way.
      glided.set(bot, (gliding ?? 0) + 1);
      bot.setControlState("forward", true);
      if (strokeTick(bot, Infinity, "walk")) return;
    }
    if (gliding !== undefined) {
      glided.delete(bot);
      // A glide that ends with no way walked after it: its forward let go (the plugin's next way presses its own).
      if (!walking) bot.setControlState("forward", false);
    }
    if (walking && mode === "glide") stageModes.delete(bot);
    const stretch = walking && e?.position ? waterStretch((p) => bot.blockAt(p), e.position, path) : null;
    // A stage's end in open water with the walk going on past it: no let-go before it.
    const left = stretch && stretch.toEnd && mode === "stage" ? Infinity : (stretch?.left ?? 0);
    // A node the stroke has gone past (passedNode): reached, and the look this tick to the next (the plugin looked back to
    // it). The path is the plugin's own array, shifted as it shifts it; never its last node, whose end the plugin decides.
    // Only while the stroke holds (it began in an earlier tick).
    if (stretch && strokeOf(bot) === "walk" && path.length > 1 && passedNode(e.position, path[0], path[1])) {
      path.shift();
      const n = path[0];
      void Promise.resolve(bot.look(Math.atan2(-(n.x - e.position.x), -(n.z - e.position.z)), e.pitch, true)).catch(() => undefined);
    }
    if (!stretch || !strokeTick(bot, left, "walk")) {
      letGoStroke(bot, "walk");
      return;
    }
  });
  // After the stroke's tick: the place the tick sends (the server has it when the next tick's keys come).
  bot.on("physicsTick", () => {
    if (bot.entity?.position) lastTick.set(bot, { at: bot.entity.position.clone(), onGround: bot.entity.onGround === true });
  });
  bot.on("death", () => {
    stroking.delete(bot);
    glided.delete(bot);
    stageModes.delete(bot);
    throughLegs.delete(bot);
  });
  // The server's end of the sprint (a sprint stroke at a mob: swimFast.ts sprintEnded) is the stroke's too: its sprint key let
  // go, the pose ends, and the stroke dives for it again (in the band the eyes are out, and the pose begins only with them
  // under, as the game's client sprints again in water only then).
  let serverSprint: boolean | undefined;
  const client = (bot as unknown as { _client?: { on?: (event: string, listener: (packet: never) => void) => void } })._client;
  if (typeof client?.on !== "function") return;
  client.on("entity_metadata", (packet: { entityId: number; metadata: Array<{ key: number; value: unknown }> }) => {
    if (!bot.entity || packet.entityId !== bot.entity.id || !Array.isArray(packet.metadata)) return;
    const flags = packet.metadata.find((m) => m.key === 0);
    if (!flags) return;
    const value = Number(flags.value) || 0;
    const ended = sprintEnded(serverSprint, value);
    serverSprint = (value & SPRINT_FLAG) !== 0;
    if (!ended || !swimFastKnobs.hitEnds || strokeOf(bot) === null || !bot.getControlState("sprint")) return;
    if (Date.now() - (sprintFrom.get(bot) ?? 0) < ECHO_MS) return;
    bot.setControlState("sprint", false);
  });
}
