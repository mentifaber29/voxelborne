// Round 19d (z19e-s6, the line e8efd24d, server 6, 173.6 min, "tried to swim in lava"; docs/phases/19d.md).
//
// In the Nether in full iron with a golden helmet and three shields, on the pearl hunt's search for a warped forest, a hoglin
// struck the bot twice on a crimson shelf 29 over a lava lake, and the defend reflex's stand met it each time ("it went out of
// reach"). The model then attacked it itself (`mc.attack(id)`, "clearing the nearby hoglin"). The chase walked 3.5 east to the
// shelf's step down, where the hoglin stood a block lower: there its blow (the shield down in the walk) threw the bot 3 up and
// 3.6 south onto the very rim of a ledge below; the chase's striker fight (chaseStriker.ts, 12h) held the bot there with the
// shield up, and the hoglin's next blow, a blocked one (11d: a hoglin's blocked blow still pushes 0.6 to 2.2), pushed it over:
// 28.9 into the lava, dead in 5 s. Round 11d's edge rule for a hoglin (fightEdge.ts blowCarriesOver: its open blow's push 6
// across, along its throw's ways) is kept by the reflexes' stands (edge.ts stepOutOfThePush before the defend's fight,
// rimCharge.ts off_the_rim before a hoglin coming), and the reflexes stand back while a program fights (activity.fighting);
// mc.attack's own chase and stand kept none of it. Read on the place (fixtures/sites/19d-z19e-s6-rim): the hoglin's open blow
// from where it stood carries the bot over from the stand where the blow came (its throw's way 40 degrees off), and from none
// of the chase's first 2.6 blocks.
//
// The owner's word (2026-12-03, translated): "At least during an active attack the edge rule must still be kept." "Near an edge
// no hoglin is attacked." So in a program's mc.attack (no reflex reaction steering the bot: the reflexes keep their own stands)
// at a kind whose blow carries further (fightEdge.ts KIND_PUSH_KEEP: a hoglin, a zoglin), 11d's reading of its open blow from
// where it is (blowCarriesOver, within ATTACK_RIM_LOOK and COMING_DY):
// - the chase steps into no stand where it carries the bot over a deadly edge: its keys let go each tick (holdOutOfThePush,
//   as rimGuard.ts's at a rim), the bot waits at the last clear stand for the mob to come away from the edge or to it;
// - no fight from such a stand: on one (a push, the mob come round), the chase stopped and the reflexes' step out of the push
//   first (offThePushFirst: edge.ts stepOutOfThePush, the mob as one coming, stands within ATTACK_STAND_REACH); with no stand
//   clear of it, the attack given up with words that say so (the reflexes, free again, meet the mob by their own stand);
// - held back from it with no progress for the chase's OUT_OF_REACH_MS: given up with words that say why (rimHeldWords);
// - the attack's shield fights (5j's at the start, 12h's striker) with the defend reflex's stand options (11p's rim guard, 13d's
//   hold for the blow, 13s's pair wait), the striker's not begun in a throw's flight: on the ground first, the stand read.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import type { ActionContext } from "./context";
import { COMING_DY, stepOutOfThePush } from "./edge";
import { ActionError } from "./errors";
import { blowCarriesOver, KIND_PUSH_KEEP } from "./fightEdge";
import { describeEntity } from "./observe";
import { letGoOfTheJump, stopNavigation } from "./nav";
import { isDead } from "./threats";

type BlockLookup = (p: Vec3) => { name: string; boundingBox: string } | null;

/**
 * 19d (docs/phases/19d.md): the switch for measuring. `on` (the fix): a program's mc.attack at a kind that pushes keeps 11d's
 * edge rule in its chase and its stand (this file's header); off (the line): the chase and the stand as before.
 */
export const attackRimKnobs = { on: true };

/** 19d: the mob is looked at for its push this far across (rimCharge.ts RIM_CHARGE_LOOK: a hoglin closes 8 in about 2 s). */
export const ATTACK_RIM_LOOK = 8;
/** 19d: the step out of the push looks at stands this far (rimCharge.ts RIM_STAND_REACH, the one for a mob coming). */
export const ATTACK_STAND_REACH = 3;
/** 19d: the chase's steps ahead looked at, along the way it moves (rimGuard.ts RIM_AHEAD's first two: a step and a sprint's slide). */
export const PUSH_AHEAD = [0.6, 1.2];
/** 19d: a throw's flight (z19e-s6's: 1.1 s, 3 up) is waited out this long at most before the striker's fight (combat.ts attack). */
export const RIM_LAND_MS = 1500;
/** 19d: a step ahead down to this much is the chase's own (combat.ts fightingMovements' maxDropDown); deeper is the rim guard's. */
const STEP_DOWN = 2;

/** 19d: whether `name` is a kind whose blow carries further than 10v's PUSH_KEEP (fightEdge.ts KIND_PUSH_KEEP: a hoglin, a zoglin). */
export function pushKind(name: string | undefined): boolean {
  return !!name && Object.prototype.hasOwnProperty.call(KIND_PUSH_KEEP, name);
}

/**
 * 19d: whether the open blow of `mob` (its feet, `name` its kind), within ATTACK_RIM_LOOK across and COMING_DY above or below,
 * from where it stands through `feet` carries the body over a deadly edge (fightEdge.ts blowCarriesOver: its kind's keep and
 * its throw's ways). Pure.
 */
export function rimPushAt(blockAt: BlockLookup, feet: Vec3Like, mob: { x: number; y: number; z: number; name?: string }, health: number): boolean {
  if (Math.hypot(mob.x - feet.x, mob.z - feet.z) > ATTACK_RIM_LOOK || Math.abs(mob.y - feet.y) > COMING_DY) return false;
  return blowCarriesOver(blockAt, feet, mob, health);
}

/**
 * 19d: where the feet stand `d` along `way` (across) from `pos`: a block at the feet with room over it a step up, no floor a step
 * down to the first within STEP_DOWN; deeper, the feet's level (the rim's, as the push reads it there). Pure.
 */
export function standAhead(blockAt: BlockLookup, pos: Vec3Like, way: { x: number; z: number }, d: number): Vec3Like {
  const len = Math.hypot(way.x, way.z);
  const x = pos.x + (way.x / len) * d;
  const z = pos.z + (way.z / len) * d;
  const feet = Math.floor(pos.y + 0.01);
  const solid = (y: number): boolean => blockAt(new Vec3(Math.floor(x), y, Math.floor(z)))?.boundingBox === "block";
  if (solid(feet)) return !solid(feet + 1) && !solid(feet + 2) ? { x, y: feet + 1, z } : { x, y: pos.y, z };
  for (let down = 0; down <= STEP_DOWN; down++) if (solid(feet - 1 - down)) return { x, y: feet - down, z };
  return { x, y: pos.y, z };
}

/** 19d: whether a step of the chase along `way` from `pos` (PUSH_AHEAD) comes to a stand where `mob`'s blow carries the bot over (rimPushAt). Pure. */
export function pushAhead(blockAt: BlockLookup, pos: Vec3Like, way: { x: number; z: number }, mob: { x: number; y: number; z: number; name?: string }, health: number): boolean {
  if (Math.hypot(way.x, way.z) < 1e-6) return false;
  return PUSH_AHEAD.some((d) => rimPushAt(blockAt, standAhead(blockAt, pos, way, d), mob, health));
}

/**
 * 19d: the bots whose step out of the push runs now (offThePushFirst): its walk to a stand beyond two is the pathfinder's, across
 * the push it leaves, and is not held (rimfar's drill: held 27 to 78 ticks, the walk 3 to 7 s, a blow in the push meanwhile).
 */
const steppingOut = new WeakSet<Bot>();

/** 19d: pushAhead's last reading per bot (the same half block ahead and the mob's half block: the same answer, no reads again). */
const lastAhead = new WeakMap<Bot, { key: string; carried: boolean }>();

/**
 * 19d: the chase's walk kept out of `mob`'s push (combat.ts attack, every tick after the pathfinder's keys, as holdAtRim): on the
 * ground, the pathfinder walking (not the step out's keys), forward or sprint held, and a step ahead along the way it moves (the
 * way it faces when standing) comes to a stand where the mob's open blow carries the bot over a deadly edge (pushAhead): the
 * forward, sprint and jump keys let go for that tick. Not while the step out of the push walks (offThePushFirst). True when it held.
 */
export function holdOutOfThePush(bot: Bot, mob: Entity | undefined): boolean {
  if (!attackRimKnobs.on || steppingOut.has(bot) || !bot.entity?.onGround || !mob?.position || !pushKind(mob.name)) return false;
  if (!bot.pathfinder?.isMoving() || (!bot.getControlState("forward") && !bot.getControlState("sprint"))) return false;
  const pos = bot.entity.position;
  const v = bot.entity.velocity;
  const way = Math.hypot(v.x, v.z) > 0.03 ? { x: v.x, z: v.z } : { x: -Math.sin(bot.entity.yaw), z: -Math.cos(bot.entity.yaw) };
  const at = { x: mob.position.x, y: mob.position.y, z: mob.position.z, name: mob.name };
  const half = (n: number): number => Math.round(n * 2);
  const angle = Math.round((Math.atan2(way.z, way.x) * 8) / Math.PI);
  const key = `${half(pos.x)},${Math.floor(pos.y + 0.01)},${half(pos.z)},${angle}|${half(at.x)},${Math.round(at.y)},${half(at.z)}|${Math.round(bot.health)}`;
  const last = lastAhead.get(bot);
  const carried = last && last.key === key ? last.carried : pushAhead((p) => bot.blockAt(p), pos, way, at, bot.health);
  lastAhead.set(bot, { key, carried });
  if (!carried) return false;
  bot.setControlState("forward", false);
  bot.setControlState("sprint", false);
  letGoOfTheJump(bot);
  emitLine(bot, { held: true, at: { x: pos.x, y: pos.y, z: pos.z }, mob: { x: at.x, y: at.y, z: at.z } });
  return true;
}

/** 19d: the mobs of `mobs` (alive, of a kind that pushes) whose open blow carries the bot where it stands over a deadly edge (rimPushAt). */
function pushingNow(bot: Bot, mobs: readonly Entity[]): Entity[] {
  const lookup = (p: Vec3): ReturnType<BlockLookup> => bot.blockAt(p);
  const feet = bot.entity.position;
  return mobs.filter((m) => !!m?.position && pushKind(m.name) && !isDead(bot, m) && rimPushAt(lookup, feet, { x: m.position.x, y: m.position.y, z: m.position.z, name: m.name }, bot.health));
}

/**
 * 19d: the stand's edge rule in mc.attack, on the ground (combat.ts attack, before a fight from where the bot stands): where the
 * open blow of any of `mobs` (the target; the striker at hand) carries the bot over a deadly edge, the chase stopped and the
 * reflexes' step out of the push (edge.ts stepOutOfThePush, those of them not at hand as ones coming, stands within
 * ATTACK_STAND_REACH). "" when the stand is clear (nothing done); the step's words when it got to a clear one; an "unreachable"
 * ActionError (data `atDeadlyEdge`) when it did not: no stand clear of the push, the attack given up.
 */
export async function offThePushFirst(ctx: ActionContext, mobs: readonly Entity[]): Promise<string> {
  const { bot } = ctx;
  if (!attackRimKnobs.on || !bot.entity?.onGround) return "";
  const pushing = pushingNow(bot, mobs);
  if (pushing.length === 0) return "";
  stopNavigation(bot);
  let step: string;
  steppingOut.add(bot);
  try {
    step = await stepOutOfThePush(ctx, { coming: pushing.map((m) => m.id), reach: ATTACK_STAND_REACH });
  } finally {
    steppingOut.delete(bot);
  }
  const still = pushingNow(bot, pushing);
  emitLine(bot, { held: false, at: { x: bot.entity.position.x, y: bot.entity.position.y, z: bot.entity.position.z }, step, clear: still.length === 0 });
  if (still.length === 0) return step || "out of its push";
  const mob = still[0];
  throw new ActionError("unreachable", `${mob.name} not attacked at a deadly edge: from where it is, its blow (it throws up to ${KIND_PUSH_KEEP[mob.name ?? ""] ?? 6} blocks) would carry the bot over a deadly drop or into lava where the bot stands, and no stand within ${ATTACK_STAND_REACH} is clear of it. Fight it only with that much floor behind the bot (on the side away from it): let it come to the bot back from the edge, or leave it`, { entity: describeEntity(bot, mob), atDeadlyEdge: true });
}

/** 19d: the words of an attack given up after the chase was held back from `name`'s push (holdOutOfThePush) for `seconds` with no progress. */
export function rimHeldWords(name: string, seconds: number): string {
  return `${name} not attacked at a deadly edge: for ${seconds} s every step toward it came where its blow (it throws up to ${KIND_PUSH_KEEP[name] ?? 6} blocks) would carry the bot over a deadly drop or into lava; the bot waited back from the edge and it did not come away. Fight it only with that much floor behind the bot (on the side away from it): let it come to the bot back from the edge, or leave it`;
}

/** 19d: the hold's and the step's lines for the drills (an `attack_rim` event on the bot, as edge.ts's `push_stand`); no model reads it. */
function emitLine(bot: Bot, what: Record<string, unknown>): void {
  try {
    (bot as unknown as { emit(event: string, what: unknown): void }).emit("attack_rim", what);
  } catch {
    // the trace's trouble only
  }
}
