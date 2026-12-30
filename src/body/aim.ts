/**
 * Round 8b: the look a player has when it clicks (the owner, 2026-11-22: building up, the bot did not seem to look
 * down to place under itself; vanilla survival only).
 *
 * A vanilla client clicks what its crosshair is on: the ray from its eyes along its look. The server only checks the
 * distance, so a bot can click a block it does not look at, and a watcher sees a block go in where the head never
 * turned. Measured before this round (lookAudit8b.itest.ts, docs/phases/8b.md):
 * - mineflayer's forced look (`lookAt(p, true)`, as `bot.dig(block, true)` and many of our own calls do) is sent with
 *   the next physics tick's movement packet, but the click right away: the server reads the dig or the hit with the
 *   look from before, and gets the look one tick after it;
 * - its unforced look resolves once the yaw has turned (its `move` check reads the yaw only) while the pitch is still
 *   on its way at 3 rad/s: a place or a use clicks before the pitch is there (the pathfinder's tower step placed
 *   under the feet looking up at the stone it had just dug over the head, or level);
 * - a forced look turns any amount in one tick.
 *
 * Two things here, installed under every caller with the reach rules (vanilla.ts):
 * - `aim`: the look turned to a point the way a player turns it, at most TURN_DEG_PER_TICK a tick from the look the
 *   server has (the presenter's, cosmetics.ts, when it shows one), resolved once the last step has gone out. The
 *   place and dig rules (vanilla.ts) aim before every click, the pillar (pillar.ts) before its jump, and the look is
 *   then held through the click (the presenter keeps the exact look for its HOLD_MS after it).
 * - the look-first net, between the gaze guard and the presenter on `_client.write`: an action packet (a place or use
 *   on a block, a dig's start or finish, a hit or a use on an entity) whose target the look the server has does not
 *   meet, while the look the body asked for (`bot.entity.yaw/pitch`) does, gets that look written first, in the same
 *   tick. A click on what neither look meets is let through as it is and counted (lookFirstReport).
 */
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { holdFromServerLook, noteServerLook } from "./cosmetics";
import { crosshairBlocked } from "./neutralSwing";
import { crosshairKnobs, outlineOnLine, type CellBlock } from "./crosshair";

/**
 * 8l: the turns and the hold, measured (docs/phases/8l.md; lookAudit8b.itest.ts's tower, pillar and dig cases): a
 * number from the environment for an A/B (MC_AIM_TURN, MC_AIM_JUMP_TURN, MC_AIM_SETTLE), else the round's choice.
 */
function knob(name: string, otherwise: number): number {
  const raw = (process.env[name] ?? "").trim();
  const v = raw === "" ? NaN : Number(raw);
  return Number.isFinite(v) && v >= 0 ? v : otherwise;
}
/**
 * A player's flick of the mouse: up to straight down in two ticks (90 a tick). 8b's 30 (a half turn in 6 ticks, and
 * 2 ticks held after it) put every dig over the head and the tower's place late in its jump: the owner, 2026-11-23,
 * "he always lags far behind" (8l).
 */
export const TURN_DEG_PER_TICK = Math.max(1, knob("MC_AIM_TURN", 90));
/**
 * In a jump (the pathfinder's tower step, which places once the feet are up, and the turn down after its dig over the
 * head): a flick from straight up to straight down in one tick, so the place goes at the jump's top, as before 8b.
 */
export const JUMP_TURN_DEG_PER_TICK = Math.max(1, knob("MC_AIM_JUMP_TURN", 180));
/**
 * After a turn the look is held this many ticks (and as many times 50 ms) before the click: the server tells the
 * players watching a player's look every other tick (its tracker's interval for players), so with the look out only a
 * tick before the click the watcher is shown the block before the head about every other time (8b: 0 against 2; 8l: 1
 * failed lookAudit8b's walls and farFace on the watcher's view, 2 passed all 12 cases).
 */
export const SETTLE_TICKS = Math.round(knob("MC_AIM_SETTLE", 2));
/**
 * The most an aim adds before a click or a dig starts: a half turn at TURN_DEG_PER_TICK, the settle, two ticks spare (the
 * coordinator's, after 8b's merge: lavaEscape's step dig had 1.5 s over the dig time and timed out once in three). 8l:
 * 300 ms with 90 a tick (500 with 8b's 30): it follows the turn, so the room over the aim's own time stays two ticks.
 */
export const AIM_ALLOWANCE_MS = (Math.ceil(180 / TURN_DEG_PER_TICK) + SETTLE_TICKS + 2) * 50;
/** A look within this of the asked one (degrees) is there. */
const THERE_DEG = 0.3;
/** Ticks an aim may take before it is given its end at once (physics stalled). */
const MAX_TICKS = 40;
const EYE_HEIGHT = 1.62;
const SNEAK_EYE_HEIGHT = 1.27;
const BLOCK_REACH = 4.5;
const ENTITY_REACH = 3;
const DEG = Math.PI / 180;

/** A rotation as the packets carry it: degrees, the game's yaw (0 south, unwrapped) and pitch (positive down). */
export interface PacketRotation {
  yaw: number;
  pitch: number;
}

/** A look as mineflayer has it: radians, yaw 0 north, pitch positive up. */
export interface Look {
  yaw: number;
  pitch: number;
}

export function wrapRad(a: number): number {
  let r = a % (2 * Math.PI);
  if (r > Math.PI) r -= 2 * Math.PI;
  if (r <= -Math.PI) r += 2 * Math.PI;
  return r;
}

export function toPacket(look: Look): PacketRotation {
  return { yaw: (Math.PI - look.yaw) / DEG, pitch: -look.pitch / DEG };
}

export function fromPacket(r: PacketRotation): Look {
  return { yaw: wrapRad(Math.PI - r.yaw * DEG), pitch: -r.pitch * DEG };
}

/** mineflayer's look as a unit vector. */
export function lookDirection(look: Look): Vec3 {
  return new Vec3(-Math.sin(look.yaw) * Math.cos(look.pitch), Math.sin(look.pitch), -Math.cos(look.yaw) * Math.cos(look.pitch));
}

/** The angle between two looks' directions, in degrees. */
export function lookAngle(a: Look, b: Look): number {
  const d = lookDirection(a).dot(lookDirection(b));
  return Math.acos(Math.max(-1, Math.min(1, d))) / DEG;
}

/** The look from `eyes` at `point` (mineflayer's lookAt). */
export function lookToward(eyes: Vec3, point: Vec3): Look {
  const d = point.minus(eyes);
  return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
}

/**
 * The steps of a turn from `from` to `to` (pure, for the tests): yaw the short way round and pitch together, in as few
 * ticks as keep each tick's turn within `perTick` degrees; the last step is `to` itself. Empty when it is there. 11v:
 * with `ease` the turn starts and ends slowly (smoothstep: a hand on a mouse), its fastest tick still within `perTick`.
 */
export function turnSteps(from: Look, to: Look, perTick = TURN_DEG_PER_TICK, ease = false): Look[] {
  const total = lookAngle(from, to);
  const dYaw = wrapRad(to.yaw - from.yaw);
  const dPitch = to.pitch - from.pitch;
  if (total < THERE_DEG && Math.abs(dPitch) < THERE_DEG * DEG && Math.abs(dYaw) * Math.cos(Math.max(Math.abs(from.pitch), Math.abs(to.pitch))) < THERE_DEG * DEG) return [];
  const shape = (t: number): number => (ease ? t * t * (3 - 2 * t) : t);
  const at = (t: number): Look => ({ yaw: from.yaw + dYaw * shape(t), pitch: from.pitch + dPitch * shape(t) });
  for (let n = Math.max(1, Math.ceil(total / perTick)); n <= MAX_TICKS; n++) {
    const steps: Look[] = [];
    let prev = from;
    let widest = 0;
    for (let i = 1; i <= n; i++) {
      const s = i === n ? { yaw: from.yaw + dYaw, pitch: to.pitch } : at(i / n);
      widest = Math.max(widest, lookAngle(prev, s));
      steps.push(s);
      prev = s;
    }
    if (widest <= perTick + 1e-6 || n === MAX_TICKS) return steps;
  }
  return [to];
}

// ---- the state on the bot: what was last written, the aim going on ------------------------------------------------

interface AimState {
  /** The rotation and position last written under the presenter (what the server has, before the gaze guard). */
  sent: PacketRotation | null;
  position: Vec3 | null;
  /** The aim going on: a newer one ends it. */
  token: number;
  /** The look-first net's work, by packet: looks put first, clicks on what neither look met. */
  report: { put: Record<string, number>; neither: Record<string, number>; aims: number; steps: number };
}

const STATES = new WeakMap<Bot, AimState>();

function stateOf(bot: Bot): AimState {
  let s = STATES.get(bot);
  if (!s) {
    s = { sent: null, position: null, token: 0, report: { put: {}, neither: {}, aims: 0, steps: 0 } };
    STATES.set(bot, s);
  }
  return s;
}

/** The rotation last written to the server (packet degrees), or null before any. */
export function sentRotation(bot: Bot): PacketRotation | null {
  const s = STATES.get(bot)?.sent;
  return s ? { ...s } : null;
}

export function lookFirstReport(bot: Bot): AimState["report"] {
  const r = stateOf(bot).report;
  return { put: { ...r.put }, neither: { ...r.neither }, aims: r.aims, steps: r.steps };
}

/** The eyes where the server has the bot. */
function serverEyes(bot: Bot, state: AimState): Vec3 {
  const feet = state.position ?? bot.entity.position;
  return feet.offset(0, bot.getControlState?.("sneak") ? SNEAK_EYE_HEIGHT : EYE_HEIGHT, 0);
}

type Target = { block: Vec3; face: number | null; place?: boolean } | { entity: Entity; attack?: boolean };

/**
 * head1 (docs/phases/head1.md; tobycm1, 11 of its 26 deaths: runs 12, 18-r2, 20, 35, 36, 39, 44, 46, 49 and 50 suffocated in sand or
 * gravel, 48 drowned under ice): the eyes inside the block a dig is at count as meeting it, whatever the look. The 1.21.11 client's
 * pick asks the cell the ray starts in first, and a block's shape gives a hit there ("inside") when the point a thousandth of
 * the ray along lies in the shape: a player with its head in sand has the sand in the crosshair. mineflayer's
 * raycast (prismarine-world's RaycastIterator) steps out of its start cell before it asks a block, so since dig1's watch (digWatch.ts,
 * which asks lookMeets each tick of a dig) free_head's dig of the block at the eyes was given up on its first tick, "the look could
 * not follow it (0 degrees in a tick)", every quarter second until the death (inWall8d.itest.ts failed so, 3 of 3, unrun since).
 * Knob headDigKnobs.on (HEAD1=off: the line, dig1 as committed).
 */
export const headDigKnobs = { on: !["off", "line"].includes((process.env.HEAD1 ?? "").trim().toLowerCase()) };

/**
 * head1 (pure): whether `point` lies in one of `shapes` (minecraft-data's boxes, [x0, y0, z0, x1, y1, z1] in the cell) of the block
 * at `cell`.
 */
export function insideShapes(shapes: readonly (readonly number[])[] | undefined, cell: Vec3, point: Vec3): boolean {
  const p = point.minus(cell);
  return (shapes ?? []).some(([x0, y0, z0, x1, y1, z1]) => p.x >= x0 && p.x < x1 && p.y >= y0 && p.y < y1 && p.z >= z0 && p.z < z1);
}

/** head1: a dig's ray from `eyes` along `dir` starts inside the block at `cell` (the game's clip: its point a thousandth along). */
function startsInside(bot: Bot, eyes: Vec3, dir: Vec3, cell: Vec3): boolean {
  if (!headDigKnobs.on || typeof bot.blockAt !== "function" || !eyes.floored().equals(cell)) return false;
  const block = bot.blockAt(cell) as { shapes?: number[][] } | null;
  return insideShapes(block?.shapes, cell, eyes.plus(dir.scaled(BLOCK_REACH * 0.001)));
}

/**
 * web1 (docs/phases/web1.md): a dig of a cobweb is met on the web. xh1 leaves the web out of the outlines (crosshair.ts LEFT_OUT:
 * 20e4 and 20e6 keep their own rule for the digs behind one) and it has no collision shape, so since dig1's watch (digWatch.ts asks
 * lookMeets each tick of a dig) no look met one and every dig of a web was given up on its first tick, "the look could not follow it
 * (0 degrees in a tick)": the walks, cut_web, break_spawner's way, mc.mine (the cloud's runs from tobycm1 on: "cut 0" each time). In
 * the 1.21.11 client a web's outline is its whole cell. Counted for the dig's own web only: a hit or a dig behind a web is as before.
 * Knob webDigKnobs.on (WEB1=off: the line, no web dug).
 */
export const webDigKnobs = { on: !["off", "line"].includes((process.env.WEB1 ?? "").trim().toLowerCase()) };

/** web1: how far along `dir` from `eyes` the cobweb at `cell` is met (0 from inside it); null for another block or a look past it. */
function webAhead(bot: Bot, eyes: Vec3, dir: Vec3, cell: Vec3): number | null {
  if (!webDigKnobs.on || typeof bot.blockAt !== "function" || bot.blockAt(cell)?.name !== "cobweb") return null;
  return rayBoxDistance(eyes, dir, cell, cell.offset(1, 1, 1));
}

/**
 * Whether a ray from `eyes` along `look` clicks the target as a player's crosshair would: the block (on the face) first within
 * reach, the entity's box first within 3. nm1 (neutralSwing.ts, docs/phases/nm1.md): a hit's ray that meets a mob to spare or a
 * player before the target does not click it either (with neutralSwingKnobs.crosshair). xh1 (crosshair.ts): nor one that meets
 * the outline of a block with no collision shape first (grass, a flower, a torch); a block of that kind is clicked on its outline.
 * head1: a dig's ray that starts inside its block's shape meets it there. web1: a dig's cobweb is met on its cell.
 */
export function lookMeets(bot: Bot, eyes: Vec3, look: Look, target: Target): boolean {
  const dir = lookDirection(look);
  if ("block" in target && !target.place && startsInside(bot, eyes, dir, target.block)) return true;
  const hit = bot.world.raycast(eyes, dir, BLOCK_REACH + 0.01) as unknown as { position: Vec3; face: number; intersect: Vec3 } | null;
  const tHit = hit ? hit.intersect.distanceTo(eyes) : Infinity;
  const outline = (length: number): { cell: Vec3; distance: number } | null =>
    crosshairKnobs.on && typeof bot.blockAt === "function" ? outlineOnLine((x, y, z) => bot.blockAt(new Vec3(x, y, z)) as CellBlock | null, eyes, eyes.plus(dir.scaled(length))) : null;
  if ("block" in target) {
    // A place's click is left as it was (xh1 changed no placing: a plant a player's click meets first is an open point).
    const first = target.place ? null : outline(Math.min(tHit, BLOCK_REACH));
    const web = target.place ? null : webAhead(bot, eyes, dir, target.block);
    if (web !== null) return web <= BLOCK_REACH + 1e-6 && web <= tHit && (!first || web <= first.distance);
    if (first && first.distance < tHit) return first.cell.equals(target.block);
    return !!hit && hit.position.equals(target.block) && (target.face === null || hit.face === target.face) && tHit <= BLOCK_REACH + 1e-6;
  }
  const e = target.entity;
  if (!e.position) return false;
  const half = (e.width ?? 0.6) / 2;
  const t = rayBoxDistance(eyes, dir, e.position.offset(-half, 0, -half), e.position.offset(half, e.height ?? 1.8, half));
  if (t === null || t > ENTITY_REACH) return false;
  if (target.attack && crosshairBlocked(bot, eyes, dir, t, e)) return false;
  if (outline(t)) return false;
  return tHit >= t;
}

function rayBoxDistance(from: Vec3, dir: Vec3, min: Vec3, max: Vec3): number | null {
  let tIn = -Infinity;
  let tOut = Infinity;
  for (const a of ["x", "y", "z"] as const) {
    if (Math.abs(dir[a]) < 1e-12) {
      if (from[a] < min[a] || from[a] > max[a]) return null;
      continue;
    }
    let t1 = (min[a] - from[a]) / dir[a];
    let t2 = (max[a] - from[a]) / dir[a];
    if (t1 > t2) [t1, t2] = [t2, t1];
    tIn = Math.max(tIn, t1);
    tOut = Math.min(tOut, t2);
  }
  if (tIn > tOut || tOut < 0) return null;
  return Math.max(0, tIn);
}

/** The target an action packet clicks, or null for one that reads no look. */
function targetOf(bot: Bot, name: string, params: Record<string, unknown>): Target | null {
  if (name === "block_place") {
    const l = params.location as { x: number; y: number; z: number } | undefined;
    return l ? { block: new Vec3(l.x, l.y, l.z), face: typeof params.direction === "number" ? params.direction : null, place: true } : null;
  }
  if (name === "block_dig" && (params.status === 0 || params.status === 2)) {
    const l = params.location as { x: number; y: number; z: number } | undefined;
    return l ? { block: new Vec3(l.x, l.y, l.z), face: null } : null;
  }
  if (name === "use_entity") {
    const e = bot.entities[params.target as number];
    // nm1: mouse 1 is a hit (the crosshair's first entity is read for it).
    return e ? { entity: e, attack: params.mouse === 1 } : null;
  }
  return null;
}

/**
 * The look-first net (see the top): under the presenter, over the gaze guard. Installed once, with the reach rules.
 */
export function installLookFirst(bot: Bot): void {
  const state = stateOf(bot);
  if ((state as unknown as { installed?: boolean }).installed) return;
  (state as unknown as { installed?: boolean }).installed = true;
  const client = bot._client as unknown as { write: (name: string, params: Record<string, unknown>) => void };
  const write = client.write.bind(client);
  client.write = (name: string, params: Record<string, unknown>): void => {
    if (name === "position" || name === "position_look" || name === "look") {
      if (name !== "look" && typeof params.x === "number") state.position = new Vec3(params.x, params.y as number, params.z as number);
      if (name !== "position" && typeof params.yaw === "number" && typeof params.pitch === "number") state.sent = { yaw: params.yaw, pitch: params.pitch };
    } else if (name === "use_item" && params.rotation && typeof (params.rotation as { x?: unknown }).x === "number") {
      const r = params.rotation as { x: number; y: number };
      state.sent = { yaw: r.x, pitch: r.y };
    } else if (state.sent && bot.entity?.position) {
      const target = targetOf(bot, name, params);
      if (target) {
        const eyes = serverEyes(bot, state);
        const asked: Look = { yaw: bot.entity.yaw, pitch: bot.entity.pitch };
        if (!lookMeets(bot, eyes, fromPacket(state.sent), target)) {
          if (lookMeets(bot, eyes, asked, target)) {
            const r = toPacket(asked);
            // The yaw as near the last one as it is (the packets' yaw is unwrapped).
            const yaw = state.sent.yaw + (((((r.yaw - state.sent.yaw) % 360) + 540) % 360) - 180);
            const onGround = bot.entity.onGround;
            write("look", { yaw: Math.fround(yaw), pitch: Math.fround(r.pitch), onGround, flags: { onGround, hasHorizontalCollision: undefined } });
            state.sent = { yaw, pitch: r.pitch };
            noteServerLook(bot, state.sent);
            state.report.put[name] = (state.report.put[name] ?? 0) + 1;
          } else {
            state.report.neither[name] = (state.report.neither[name] ?? 0) + 1;
          }
        }
      }
    }
    write(name, params);
  };
}

/** The look the server has now, as mineflayer's radians: the presenter's (made the asked one) or the last written. */
function startLook(bot: Bot): Look {
  const presented = holdFromServerLook(bot);
  if (presented) return fromPacket(presented);
  const sent = STATES.get(bot)?.sent;
  if (sent) return fromPacket(sent);
  return { yaw: bot.entity.yaw, pitch: bot.entity.pitch };
}

export interface AimOptions {
  signal?: AbortSignal;
  /** Ticks the look is held after a turn before it resolves (SETTLE_TICKS), and as many times 50 ms; 0 in a jump. */
  settle?: number;
  /** The turn's speed, degrees a tick (TURN_DEG_PER_TICK). */
  perTick?: number;
  /** aimAt: the eyes it aims from (aimEyes, the client's), e.g. where the server has them (serverEyesOf). */
  eyes?: Vec3;
  /** 11v: the turn eased in and out (turnSteps' ease). */
  ease?: boolean;
  /**
   * 30f (docs/phases/30f.md): ticks the turn's last look is set again after it (a forced look each tick) before it resolves, so a
   * look set by another each tick (the pathfinder's at its next node) does not take it back before a tick's end has read it: the
   * ticks the physics caught up on come at once, and a read after them (shotSight.ts's sight) sees the last tick's look only. 0
   * (the default): none, as before.
   */
  keep?: number;
}

/**
 * Turns the look to (`yaw`, `pitch`) (mineflayer's radians; a null yaw keeps the one the server has) as a player turns
 * it: from the look the server has, at most TURN_DEG_PER_TICK a tick, each step a forced look sent with that tick's
 * movement packet, then held `settle` ticks. Resolves once that is done (at once when the server has the look
 * already), or when a newer aim or the signal ends it.
 */
export function aim(bot: Bot, yaw: number | null, pitch: number, options: AimOptions = {}): Promise<number> {
  const { signal } = options;
  const settle = Math.max(0, options.settle ?? SETTLE_TICKS);
  const state = stateOf(bot);
  const token = ++state.token;
  const from = startLook(bot);
  if (yaw === null) yaw = from.yaw;
  const steps = turnSteps(from, { yaw, pitch }, options.perTick ?? TURN_DEG_PER_TICK, options.ease === true);
  if (steps.length === 0) {
    // There: the body's own look set to it too, without a turn the server would see.
    if (lookAngle({ yaw: bot.entity.yaw, pitch: bot.entity.pitch }, { yaw, pitch }) > THERE_DEG) void bot.look(from.yaw, from.pitch, true);
    return Promise.resolve(0);
  }
  state.report.aims += 1;
  const turned = steps.length;
  for (let k = Math.max(0, Math.floor(options.keep ?? 0)); k > 0; k--) steps.push(steps[turned - 1]);
  return new Promise<void>((resolve) => {
    let i = 0;
    let done = false;
    let lastStepAt = 0;
    const end = (): void => {
      if (done) return;
      done = true;
      bot.removeListener("physicsTick", onTick);
      clearTimeout(timer);
      // After this tick's movement packet (mineflayer writes it right after the tick's handlers).
      queueMicrotask(resolve);
    };
    const onTick = (): void => {
      if (state.token !== token || signal?.aborted) return end();
      if (i < steps.length) {
        const s = steps[i];
        void bot.look(s.yaw, s.pitch, true);
        state.report.steps += 1;
        lastStepAt = Date.now();
      }
      i += 1;
      // Held in ticks and in time (ticks the physics caught up on come at once).
      if (i >= steps.length + settle && Date.now() - lastStepAt >= settle * 50 - 5) end();
    };
    // Physics stalled: the look's end at once, and a moment for it to go out.
    const timer = setTimeout(() => {
      if (done) return;
      const last = steps[steps.length - 1];
      void bot.look(last.yaw, last.pitch, true);
      done = true;
      bot.removeListener("physicsTick", onTick);
      setTimeout(resolve, 60);
    }, 50 * (steps.length + settle + 10));
    bot.on("physicsTick", onTick);
  }).then(() => turned);
}

/**
 * dig1 (digWatch.ts): a look set outside `aim` each tick (a dig's watch keeps its block in the crosshair with forced looks): every
 * aim still turning ends at its next tick instead of turning the look away again.
 */
export function claimLook(bot: Bot): void {
  stateOf(bot).token += 1;
}

/** The eyes as the server has them next: the client's position, the height by the sneak key (the pose follows it). */
export function aimEyes(bot: Bot): Vec3 {
  return bot.entity.position.offset(0, bot.getControlState?.("sneak") ? SNEAK_EYE_HEIGHT : EYE_HEIGHT, 0);
}

/** The eyes where the server has the bot now (its last position written). */
export function serverEyesOf(bot: Bot): Vec3 {
  return serverEyes(bot, stateOf(bot));
}

/** 12u: the feet where the server has the bot (its last position written), else the client's. */
export function serverFeetOf(bot: Bot): Vec3 {
  return (stateOf(bot).position ?? bot.entity.position).clone();
}

/** `aim` at a point from where the eyes are now; straight under or over the eyes the yaw stays as it is. */
export function aimAt(bot: Bot, point: Vec3, options: AimOptions = {}): Promise<number> {
  const eyes = options.eyes ?? aimEyes(bot);
  const look = lookToward(eyes, point);
  if (Math.hypot(point.x - eyes.x, point.z - eyes.z) < 1e-3) return aim(bot, null, look.pitch, options);
  return aim(bot, look.yaw, look.pitch, options);
}

/** Whether the look the server has meets the block (on the face) as a click would, from the server's eyes. */
export function sentLookMeets(bot: Bot, block: Vec3, face: number | null, place = false): boolean {
  const state = STATES.get(bot);
  if (!state?.sent) return false;
  return lookMeets(bot, serverEyes(bot, state), fromPacket(state.sent), { block, face, place });
}
