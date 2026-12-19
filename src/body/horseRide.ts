// mount2 (docs/phases/mount2.md), the owner's go of 2026-12-11 after mount1 ("Yes, build steering": row a boat, ride a
// horse): the bot rides a saddled horse to a place. mount1 seated it and left it there: on a saddled horse the game
// leaves the moving to the rider's client, and the bot's client moved nothing.
// What the game's client does on a saddled horse, done here (the round's server test: the server takes `vehicle_move`
// from the first rider of a saddled horse, 4.00 blocks for 20 moves of 0.2 with no place set back, and none from the
// rider of a bare one): each tick the horse's own physics and what the client sends, the look, `vehicle_move`, and
// `player_input` when the keys change.
// - The physics are the library's (prismarine-physics, a copy of its own for the horse), with the horse's box, its step
//   of a whole block (HORSE_STEP) and its speed attribute in the place of the player's: the game moves every living
//   thing by the same rule, and a horse reads its rider's forward key as a player's legs do. On level ground that gives
//   43.17 blocks a second for a speed of 1 (the figure the game is known by; the unit test measures the library at it,
//   and the server set no place of a ride at that pace back). Nothing more of how the game moves a ridden horse was checked:
//   a client of the game may be a little faster, not slower. The air's own push is left at the player's.
// - No water (horseRoute.ts): a way that needs it ends there, and the model is told what stops it (steer.ts).
// - mount3 (docs/phases/mount3.md): the jump. Where the way has one (horseRoute.ts horseJump), the horse is ridden against
//   the rise and brought to rest, the jump key held for the charge's ticks (`player_input`), and at its release the
//   client says the power (`entity_action` start_riding_jump) and does what the game's client does with its horse (as
//   the 1.21.11 game behaves: the horse's upward speed set to its jump strength times the charge's share, and 0.4 of that
//   share added ahead while forward is held); then forward through the air onto the top. The jump strength is the
//   attribute the client is told. In the air the library's own push (0.02 a tick) stands for the game's (a tenth of the
//   horse's speed: read, not built). horseKnobs.jump off: mount2's line.
// - Steered along the way horseRoute.ts plans, column by column: the rider's look turned toward the next column (a horse
//   faces where its rider looks) by TURN a tick at most, forward held while the heading is within AHEAD of it, let go
//   before the end so that the ground stops it there.
// While it rides, the ride is the body's own (boatDrop.ts `riding`, as the boat on the water's): the seat's ticker rests,
// the reflexes begin nothing below the life-saving ones, sneak is held back.
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { guardSneak, stateOf } from "./boatDrop";
import { throwIfAborted, type ActionContext } from "./context";
import { HORSE_BOX, HORSE_STEP, horseRoute, jumpRise, type HorseBox, type JumpCharge, type RouteCell } from "./horseRoute";
import { bodySeat, clearRide } from "./mount";
import { stopNavigation } from "./nav";

// The copy mineflayer's physics loads (fallBreak.ts), a second instance of it: the horse's box and step are settings of
// the instance, and the bot's own stays as it is.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
  Physics: (registry: unknown, world: { getBlock(p: Vec3): Block | null }) => HorsePhysics;
};

export interface HorsePhysics {
  playerHalfWidth: number;
  playerHeight: number;
  stepHeight: number;
  movementSpeedAttribute: string;
  simulatePlayer(state: HorseState, world: { getBlock(p: Vec3): Block | null }): HorseState;
}

/** What the library's physics moves each tick: a horse in a player's place. */
export interface HorseState {
  pos: Vec3;
  vel: Vec3;
  onGround: boolean;
  isInWater: boolean;
  isInLava: boolean;
  isInWeb: boolean;
  isCollidedHorizontally: boolean;
  isCollidedVertically: boolean;
  elytraFlying: boolean;
  jumpTicks: number;
  jumpQueued: boolean;
  fireworkRocketDuration: number;
  attributes: Record<string, { value: number; modifiers: unknown[] }>;
  /** mineflayer's yaw (radians). */
  yaw: number;
  pitch: number;
  control: { forward: boolean; back: boolean; left: boolean; right: boolean; jump: boolean; sprint: boolean; sneak: boolean };
  jumpBoost: number;
  speed: number;
  slowness: number;
  dolphinsGrace: number;
  slowFalling: number;
  levitation: number;
  depthStrider: number;
  elytraEquipped: boolean;
}

/** mount3. jump off: mount2's line, a rise of two blocks ends a horse's way. */
export const horseKnobs = { jump: true };

const TICK_MS = 50;
const CATCH_UP = 2;
/** The rider's look turns this much a tick at most (degrees). */
const TURN = 25;
/** Forward is held while the heading is within this of the next column (degrees). */
const AHEAD = 40;
/** No block of progress for this many ticks: the way is blocked. */
const BLOCKED_TICKS = 60;
/** Further than this from the way's next column, the way is planned anew. */
const OFF_WAY = 2.5;
/** A leg rides this long at most without a new look at the way. */
const LEG_TICKS = 20 * 30;
/** The slowest a tame horse is (its speed attribute): what is reckoned with where the client was told none. */
const SLOWEST = 0.1125;

const toNotchianYaw = (yaw: number): number => ((Math.PI - yaw) * 180) / Math.PI;
const fmt = (p: { x: number; y: number; z: number }): string => `(${Math.round(p.x * 10) / 10}, ${Math.round(p.y * 10) / 10}, ${Math.round(p.z * 10) / 10})`;

/** A horse's speed attribute as the client was told it. */
export function horseSpeed(horse: Entity): number {
  const all = (horse as unknown as { attributes?: Record<string, { value?: number; modifiers?: Array<{ amount: number; operation: number }> }> }).attributes ?? {};
  const key = Object.keys(all).find((k) => k.endsWith("movement_speed"));
  const value = key ? all[key]?.value : undefined;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : SLOWEST;
}

/** mount3: a horse's jump strength as the client was told it (0: not told, and it is not asked to jump). */
export function horseJumpStrength(horse: Entity): number {
  const all = (horse as unknown as { attributes?: Record<string, { value?: number }> }).attributes ?? {};
  const key = Object.keys(all).find((k) => k.endsWith("jump_strength"));
  const value = key ? all[key]?.value : undefined;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * mount3: the jump begun (pure but for the state it changes): what the game's client does with a ridden horse on the
 * ground whose rider let the jump key go: its upward speed, and with forward held a push ahead.
 */
export function beginJump(s: HorseState, charge: JumpCharge, forward: boolean): void {
  s.vel.y = charge.v0;
  if (forward) {
    s.vel.x += -Math.sin(s.yaw) * 0.4 * charge.scale;
    s.vel.z += -Math.cos(s.yaw) * 0.4 * charge.scale;
  }
}

/** The horse's box as the client has it. */
export function boxOf(horse: Entity): HorseBox {
  const w = (horse as unknown as { width?: number }).width;
  const h = (horse as unknown as { height?: number }).height;
  return { half: typeof w === "number" && w > 0 ? w / 2 : HORSE_BOX.half, height: typeof h === "number" && h > 0 ? h : HORSE_BOX.height };
}

/** The library's physics with a horse's box and step in the player's place (an instance of its own; the tests' too). */
export function horsePhysics(registry: unknown, blockAt: (p: Vec3) => Block | null, box: HorseBox = HORSE_BOX): { physics: HorsePhysics; world: { getBlock(p: Vec3): Block | null } } {
  const world = { getBlock: blockAt };
  const physics = physicsModule.Physics(registry, world);
  physics.playerHalfWidth = box.half;
  physics.playerHeight = box.height;
  physics.stepHeight = HORSE_STEP;
  return { physics, world };
}

const instances = new WeakMap<Bot, ReturnType<typeof horsePhysics>>();
function physicsOf(bot: Bot, box: HorseBox): ReturnType<typeof horsePhysics> {
  let made = instances.get(bot);
  if (!made) {
    made = horsePhysics(bot.registry, (p) => bot.blockAt(p, false), box);
    instances.set(bot, made);
  }
  made.physics.playerHalfWidth = box.half;
  made.physics.playerHeight = box.height;
  return made;
}

/** The horse at rest where it stands, for the physics. */
export function horseState(pos: { x: number; y: number; z: number }, yaw: number, speed: number, speedKey: string): HorseState {
  return {
    pos: new Vec3(pos.x, pos.y, pos.z),
    vel: new Vec3(0, 0, 0),
    onGround: true,
    isInWater: false,
    isInLava: false,
    isInWeb: false,
    isCollidedHorizontally: false,
    isCollidedVertically: true,
    elytraFlying: false,
    jumpTicks: 0,
    jumpQueued: false,
    fireworkRocketDuration: 0,
    attributes: { [speedKey]: { value: speed, modifiers: [] } },
    yaw,
    pitch: 0,
    control: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false },
    jumpBoost: 0,
    speed: 0,
    slowness: 0,
    dolphinsGrace: 0,
    slowFalling: 0,
    levitation: 0,
    depthStrider: 0,
    elytraEquipped: false
  };
}

/** The signed turn from one of mineflayer's yaws to another, in degrees (positive: to the left, as its yaw grows). */
export function turnTo(from: number, to: number): number {
  let d = ((to - from) * 180) / Math.PI;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

/**
 * The rider's keys for a tick (pure): the look turned toward the column steered at by TURN at most, forward while the
 * heading is near it and the end is further than the horse still rolls (on the ground it keeps 0.546 of its speed a
 * tick: 1.2 times its speed to go).
 */
export function horseKeys(here: { x: number; z: number; yaw: number }, aim: { x: number; z: number }, toEnd: number, speed: number, range: number): { yaw: number; forward: boolean } {
  const want = Math.atan2(-(aim.x - here.x), -(aim.z - here.z));
  const diff = turnTo(here.yaw, want);
  const yaw = here.yaw + (Math.max(-TURN, Math.min(TURN, diff)) * Math.PI) / 180;
  const coasting = toEnd <= Math.max(range * 0.5, speed * 1.2 + 0.2);
  return { yaw, forward: !coasting && Math.abs(turnTo(yaw, want)) < AHEAD };
}

export interface HorseLegEnd {
  outcome: "arrived" | "blocked" | "out" | "stopped" | "time" | "off_way" | "leg";
  ticks: number;
  /** Blocks along the way. */
  rode: number;
  /** Places the server set the horse back to. */
  corrections: number;
  /** The fastest it went, in blocks a second. */
  top: number;
  /** mount3: jumps that landed on their rise. */
  jumps: number;
}

function send(bot: Bot, name: string, params: Record<string, unknown>): void {
  (bot._client as unknown as { write(name: string, params: unknown): void }).write(name, params);
}

/**
 * One leg along `cells` (the client's part of a ridden horse): each tick the keys, the horse's physics, and what a vanilla
 * client sends. Ends at the last column (within `range` of it, at rest), when nothing gets on, when the horse is off its
 * way, or when the game took the bot off.
 */
async function rideLeg(ctx: ActionContext, horse: Entity, cells: RouteCell[], range: number, deadline: number): Promise<HorseLegEnd> {
  const { bot } = ctx;
  const st = stateOf(bot);
  const box = boxOf(horse);
  const { physics, world } = physicsOf(bot, box);
  const speed = horseSpeed(horse);
  let s = horseState(horse.position, bot.entity.yaw, speed, physics.movementSpeedAttribute);
  let corrections = 0;
  const onCorrection = (p: { x: number; y: number; z: number }): void => {
    corrections++;
    s.pos.set(p.x, p.y, p.z);
    s.vel.set(0, 0, 0);
  };
  let thrownOut = false;
  const onPassengers = (packet: { entityId: number; passengers: number[] }): void => {
    if (packet.entityId === horse.id && !packet.passengers.includes(bot.entity.id)) thrownOut = true;
  };
  bot._client.on("vehicle_move", onCorrection);
  bot._client.on("set_passengers", onPassengers);
  st.riding = true;
  stopNavigation(bot);
  let forwardSent = false;
  let jumpSent = false;
  const keys = (forward: boolean, jump = false): void => {
    if (forward === forwardSent && jump === jumpSent) return;
    forwardSent = forward;
    jumpSent = jump;
    send(bot, "player_input", { inputs: { forward, backward: false, left: false, right: false, jump, shift: false, sprint: false } });
  };
  // mount3: the jump onto the column steered at, where the way has one: against the rise, the charge, the air.
  const landed = new Set<number>();
  let leap: { phase: "approach" | "charge" | "air"; ticks: number; tries: number } | null = null;
  let jumps = 0;
  const last = cells[cells.length - 1];
  let i = 0;
  let tick = 0;
  let rode = 0;
  let top = 0;
  let progress = { at: 0, x: s.pos.x, z: s.pos.z };
  let outcome: HorseLegEnd["outcome"] = "stopped";
  const t0 = performance.now();
  try {
    for (;;) {
      const due = Math.floor((performance.now() - t0) / TICK_MS);
      if (due <= tick) {
        await new Promise((r) => setTimeout(r, Math.max(1, t0 + (tick + 1) * TICK_MS - performance.now())));
        continue;
      }
      if (due - tick > CATCH_UP) tick = due - CATCH_UP;
      tick++;
      if (thrownOut || !bot.entities[horse.id]) {
        outcome = "out";
        break;
      }
      if (ctx.signal.aborted) break;
      if (Date.now() > deadline) {
        outcome = "time";
        break;
      }
      const v = Math.hypot(s.vel.x, s.vel.z);
      // The column steered at: the next one further off than the horse gets in two ticks.
      // Before a jump the horse comes to rest on the column it jumps from: straight at the rise from its middle.
      const before = (n: number): boolean => n < cells.length - 1 && cells[n + 1].jump !== undefined && !landed.has(n + 1);
      while (i < cells.length - 1 && !(cells[i].jump && !landed.has(i)) && Math.hypot(cells[i].x - s.pos.x, cells[i].z - s.pos.z) < (before(i) ? (v < 0.1 ? 0.4 : 0) : Math.max(0.8, v * 2))) i++;
      const aim = cells[i];
      const charge = aim.jump && !landed.has(i) ? aim.jump : null;
      if (charge && !leap) leap = { phase: "approach", ticks: 0, tries: 0 };
      if (!charge) leap = null;
      const toAim = Math.hypot(aim.x - s.pos.x, aim.z - s.pos.z);
      if (toAim > OFF_WAY + v * 2) {
        outcome = "off_way";
        break;
      }
      const toEnd = Math.hypot(last.x - s.pos.x, last.z - s.pos.z);
      const k = before(i) ? horseKeys({ x: s.pos.x, z: s.pos.z, yaw: s.yaw }, aim, toAim, v, 0.5) : horseKeys({ x: s.pos.x, z: s.pos.z, yaw: s.yaw }, aim, i >= cells.length - 1 ? toEnd : Infinity, v, range);
      s.yaw = k.yaw;
      let forward = k.forward;
      let jumpKey = false;
      if (leap && charge && i > 0) {
        // Straight at the rise from the column before it: the horse's front against it, then at rest.
        const from = cells[i - 1];
        const ax = Math.sign(Math.round(aim.x - from.x));
        const az = Math.sign(Math.round(aim.z - from.z));
        const toFace = (aim.x - s.pos.x) * ax + (aim.z - s.pos.z) * az - 0.5;
        const straight = Math.abs(turnTo(s.yaw, Math.atan2(-ax, -az)));
        if (leap.phase === "approach") {
          leap.ticks++;
          if (leap.ticks > 200) {
            outcome = "blocked";
            break;
          }
          if (toFace <= box.half + 0.3) {
            s.yaw = s.yaw + (Math.max(-TURN, Math.min(TURN, turnTo(s.yaw, Math.atan2(-ax, -az)))) * Math.PI) / 180;
            forward = straight < 8 && toFace > box.half + 0.02 && !s.isCollidedHorizontally;
            if (!forward && straight < 8 && v < 0.02 && s.onGround) leap = { phase: "charge", ticks: 0, tries: leap.tries };
          }
        } else if (leap.phase === "charge") {
          forward = false;
          if (leap.ticks <= charge.ticks) {
            jumpKey = true;
            leap.ticks++;
          } else {
            // The key let go: the client says the power, and its horse jumps.
            keys(true, false);
            send(bot, "entity_action", { entityId: bot.entity.id, actionId: "start_riding_jump", jumpBoost: charge.power });
            forward = true;
            beginJump(s, charge, true);
            s.onGround = false;
            leap = { phase: "air", ticks: 0, tries: leap.tries };
          }
        } else {
          forward = true;
          leap.ticks++;
          if (s.onGround && leap.ticks > 1) {
            if (s.pos.y >= aim.y - 0.1) {
              landed.add(i);
              jumps++;
              leap = null;
            } else if (leap.tries >= 1) {
              outcome = "blocked";
              break;
            } else leap = { phase: "approach", ticks: 0, tries: leap.tries + 1 };
          }
        }
      }
      s.control.forward = forward;
      const was = s.pos.clone();
      s = physics.simulatePlayer(s, world);
      keys(forward, jumpKey);
      rode += Math.hypot(s.pos.x - was.x, s.pos.z - was.z);
      top = Math.max(top, Math.hypot(s.pos.x - was.x, s.pos.z - was.z) * 20);
      const yaw = toNotchianYaw(s.yaw);
      send(bot, "look", { yaw, pitch: 5, flags: { onGround: false, hasHorizontalCollision: false } });
      send(bot, "vehicle_move", { x: s.pos.x, y: s.pos.y, z: s.pos.z, yaw, pitch: 0, onGround: s.onGround });
      horse.position.set(s.pos.x, s.pos.y, s.pos.z);
      horse.yaw = s.yaw;
      const seat = bodySeat(horse);
      bot.entity.position.set(seat.x, seat.y, seat.z);
      bot.entity.velocity.set(s.vel.x, s.vel.y, s.vel.z);
      bot.entity.yaw = s.yaw;
      bot.entity.onGround = false;
      if (Math.hypot(s.pos.x - progress.x, s.pos.z - progress.z) >= 1) progress = { at: tick, x: s.pos.x, z: s.pos.z };
      if (i >= cells.length - 1 && Math.hypot(last.x - s.pos.x, last.z - s.pos.z) <= Math.max(range, 0.8) && Math.hypot(s.vel.x, s.vel.z) < 0.02 && s.onGround) {
        outcome = "arrived";
        break;
      }
      if (leap) progress = { ...progress, at: Math.max(progress.at, tick - BLOCKED_TICKS + 40) };
      if (tick - progress.at > BLOCKED_TICKS) {
        outcome = "blocked";
        break;
      }
      if (tick >= LEG_TICKS) {
        outcome = "leg";
        break;
      }
    }
  } finally {
    // At rest before the seat is the ticker's again: the keys let go, and the horse where the client has it.
    try {
      keys(false);
    } catch {
      // a connection that is closing
    }
    bot._client.removeListener("vehicle_move", onCorrection);
    bot._client.removeListener("set_passengers", onPassengers);
    st.riding = false;
    // The game took the bot off mid-ride (thrown off, the horse gone): the library would keep it on the horse (seat1).
    if (outcome === "out") clearRide(bot);
  }
  return { outcome, ticks: tick, rode: Math.round(rode * 10) / 10, corrections, top: Math.round(top * 10) / 10, jumps };
}

export interface HorseRide {
  /** Blocks ridden, the seconds it took, and the fastest it went (blocks a second). */
  rode: number;
  seconds: number;
  top: number;
  legs: number;
  /** How the last leg ended. */
  outcome: HorseLegEnd["outcome"] | "no_way";
  /** From the horse to the target on the map at the end. */
  left: number;
  /** What stops the horse's way toward the target, where it ended short of it. */
  stoppedBy: string | null;
  corrections: number;
  /** mount3: jumps made, and the highest rise in whole blocks this horse jumps (0: it is not asked to jump). */
  jumps: number;
  jumpRise: number;
}

/**
 * The saddled horse the bot sits on, ridden toward `target` (its column): the way over the ground planned in legs
 * (horseRoute.ts) and ridden, the bot still on it at the end, wherever that is. The caller says what that means.
 */
export async function rideHorseTo(ctx: ActionContext, horse: Entity, target: { x: number; z: number }, options: { range?: number; timeoutMs?: number } = {}): Promise<HorseRide> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  const range = Math.max(1, options.range ?? 1.5);
  const started = Date.now();
  const deadline = started + (options.timeoutMs ?? 180000);
  const at = (p: Vec3): Block | null => bot.blockAt(p, false);
  const box = boxOf(horse);
  guardSneak(bot);
  const left = (): number => Math.hypot(horse.position.x - target.x, horse.position.z - target.z);
  let legs = 0;
  let rode = 0;
  let top = 0;
  let corrections = 0;
  let jumps = 0;
  const strength = horseKnobs.jump ? horseJumpStrength(horse) : 0;
  let outcome: HorseRide["outcome"] = "no_way";
  let stoppedBy: string | null = null;
  let short = 0;
  for (;;) {
    throwIfAborted(ctx);
    if (left() <= range) {
      outcome = "arrived";
      break;
    }
    const route = horseRoute(at, horse.position, target, range, box, undefined, undefined, strength);
    stoppedBy = route.reached ? null : route.stoppedBy;
    if (route.cells.length < 2) {
      outcome = "no_way";
      break;
    }
    legs++;
    const end = await rideLeg(ctx, horse, route.cells, route.reached ? range : 1, deadline);
    rode += end.rode;
    corrections += end.corrections;
    jumps += end.jumps;
    top = Math.max(top, end.top);
    outcome = end.outcome;
    if (end.outcome === "out" || end.outcome === "stopped" || end.outcome === "time") break;
    if (end.outcome === "arrived" && route.reached) break;
    // On in another leg while the last one got on: a leg that ended short twice over has no way further.
    short = end.rode < 2 ? short + 1 : 0;
    if (short >= 2 || Date.now() > deadline) break;
  }
  const result: HorseRide = { rode: Math.round(rode * 10) / 10, seconds: Math.round((Date.now() - started) / 100) / 10, top, legs, outcome, left: Math.round(left() * 10) / 10, stoppedBy, corrections, jumps, jumpRise: jumpRise(strength) };
  (bot as unknown as { emit(event: string, what: string): void }).emit("horse_ride", `rode the ${horse.name ?? "horse"} ${result.rode} blocks in ${result.seconds} s (${result.legs} legs, ${result.outcome}, top ${result.top} blocks a second, set back ${result.corrections} times${result.jumps ? `, ${result.jumps} jumps` : ""}), ${result.left} from the target at ${fmt(horse.position)}${result.corrections ? `, ${result.corrections} corrections` : ""}`);
  return result;
}
