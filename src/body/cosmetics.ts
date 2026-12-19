/**
 * Round 6g: what a watcher sees of the bot's looks, and nothing else (the owner, 2026-11-20: "pure
 * cosmetics", it "must in no way affect how the agent works").
 *
 * In Minecraft the client moves itself and tells the server where it is and where it looks.
 * mineflayer sends the look from `bot.entity.yaw/pitch`, stepped toward it by its physics (3 rad/s);
 * the pathfinder sets that yaw at each next node of its grid path, so on a diagonal way the look the
 * server and every watcher see swings back and forth between the x and the z steps. This module sits
 * on the one place every rotation leaves the client, `bot._client.write`, outside the gaze guard
 * (gaze.ts), and changes only the rotation in the movement packets:
 *
 * - walking (the pathfinder's walk, or the idle wander of wander.ts): the sent look follows the way's
 *   heading, a point some blocks ahead along the path, at an eased turn rate;
 * - standing and waiting (no program, or a program in `mc.wait`; no reaction; nothing held, no key
 *   down): it looks round like a player, slow turns, now and then a glance at a mob or a sound in sight;
 * - everything else: the look mineflayer sends, eased back to it after a walk or a look round.
 *
 * What stays as it is: `bot.entity.yaw/pitch` (the physics moves by them; perception, sight, the
 * views, the reflexes, the plans read them), mineflayer's own record of what it sent (`lastSentYaw`,
 * so `bot.look`/`lookAt` resolve on the same tick as before), the packets' positions and ground
 * flags, and every packet that is not a movement packet.
 *
 * Exact where the server reads the look. Before any packet of an action (a use, a dig, a placement,
 * a hit, a swing, a click in a window, a bow's release) the look mineflayer last sent is put back
 * first, so the server has exactly the rotation it would have had without this module when it reads
 * the action; and it is kept for HOLD_MS after it, through a dig, while an item is used over time (a
 * shield up, a bow drawn, food), in a fight and through any reflex reaction, in a window, mounted, and
 * whenever an enderman or a creaking (the two mobs that react to a player's look) is within
 * SENSITIVE_RANGE. Server rotations from a teleport pass through untouched.
 *
 * Switched by MC_COSMETICS: on (default), off (nothing installed), looks (the looks, no wander);
 * off under the test runner unless set (the server tests run as before).
 *
 * Round 10f (the owner, 2026-11-25: "look round on entering the Nether, and look toward a fortress it
 * has recognised"; "a bot should always look at a fortress when it gets it scanned"), asked for by
 * netherLook.ts, under the same rules (nothing presented in an action's hold, a use, a dig, a fight, a
 * reflex, with an enderman or a creaking near), and not while the host names a danger at hand:
 * - a look round (`lookRoundOnce`): once a full circle at SURVEY_DEG_PER_S, the pitch a little up and
 *   down, while the bot stands (a program's or not); a walk pauses it, it goes on when the bot stands
 *   again, and it lapses SURVEY_WINDOW_MS after it was asked;
 * - a gaze (`gazeToward`): the head turned to a point (a glance's turn) and held GAZE_HOLD_MS, over a
 *   walk's look or a look round; one cut before GAZE_MIN_HOLD_MS is made again, one not made within
 *   GAZE_WAIT_MS lapses.
 * Sight is the eyes' all round (sight.ts): what the bot sees does not follow its look, so neither
 * changes what it finds; they are what the server and a watcher see.
 *
 * Round 15d (the owner, 2026-12-01, translated: "when throwing eyes of ender the agent also looks at the eye after it is
 * thrown; pure cosmetics, the agent gets the information from the server anyway, but it looks nicer, vanilla
 * movement"), asked for by the throw in use.ts (its knob eyeLookKnobs): a follow (`followEntity`), the head turned after
 * the thrown eye at a player's pace (an eased turn with a run-up, FOLLOW_*) from where it leaves the bot's body
 * (FOLLOW_NEAR) while it flies, then back to the asked look as after a walk. The throw's own packets hold nothing back
 * (its use, which carries its own rotation, and its release are written before the follow is asked), nor does the hand
 * the server shows in use from that use until the release reaches it; anything after cuts it at once and for good: an action packet (the exact look first, as always), an aim (aim.ts), a reflex, a fight,
 * a walk, keys held, a danger at hand (the host's), an enderman or a creaking near, a teleport, the presenter off.
 */
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { lineOfSight } from "./gaze";
import { soundsKept } from "./hearing";

/** A rotation as packets carry it: degrees, the game's yaw (0 south, unwrapped) and pitch (positive down). */
export interface Rotation {
  yaw: number;
  pitch: number;
}

export interface CosmeticsHost {
  /** A program runs (a task's, the idle shelter's). */
  programRunning(): boolean;
  /** A reflex reaction, a fall break or a reflex's meal has the bot. */
  reflexActive(): boolean;
  /** A fight (combat.ts) is on. */
  fighting(): boolean;
  /** 10f: a danger at hand (a hostile near, hurt a moment ago, fire), or null: no look round and no gaze then. */
  danger?(): string | null;
}

export interface CosmeticsSetting {
  /** The sent look smoothed while walking and looking round while waiting. */
  looks: boolean;
  /** The idle wander (wander.ts), wired by the agent's own CLI only. */
  wander: boolean;
}

/** MC_COSMETICS: on (default), off, looks; off under node's test runner unless set. */
export function cosmeticsSetting(env: NodeJS.ProcessEnv = process.env): CosmeticsSetting {
  const raw = (env.MC_COSMETICS ?? "").trim().toLowerCase();
  if (raw && !["on", "off", "looks"].includes(raw)) throw new Error(`MC_COSMETICS must be on, off or looks, got "${raw}"`);
  const value = raw || (env.NODE_TEST_CONTEXT ? "off" : "on");
  return { looks: value !== "off", wander: value === "on" };
}

// ---- tuning -------------------------------------------------------------------------------------

/** After the last action packet, the exact look is kept this long. */
export const HOLD_MS = 1000;
/** Endermen and creakings react to a player's look; within this range nothing is presented. */
export const SENSITIVE_RANGE = 72;
const LOOK_SENSITIVE = new Set(["enderman", "creaking"]);
/** How far ahead along the path the walk's look aims, in blocks, and over how much of the way it takes the course. */
export const LOOK_AHEAD = 3;
const WAY_SPAN = 6;
/** The walk's turn: this share of what is left each tick, at most this many degrees a tick. */
const WALK_YAW_GAIN = 0.16;
const WALK_YAW_MAX = 7;
const WALK_PITCH_GAIN = 0.1;
const WALK_PITCH_MAX = 2.5;
/** Back to the exact look after a walk or a look round: quick, not a jump. */
const BACK_GAIN = 0.35;
const BACK_MAX = 18;
/** Within this the look counts as back (degrees). */
const BACK_DONE = 0.3;
/** A pause in the walk this short (a path planned again) keeps the walk's look. */
const WALK_GAP_MS = 400;
/** Standing still this long before it looks round. */
export const STILL_MS = 1200;
/** Glances: hold, and the turn's speed (degrees a second) with its shortest and longest time. */
const GLANCE_HOLD_MS: [number, number] = [1500, 5000];
const GLANCE_DEG_PER_S = 75;
const GLANCE_TURN_MS: [number, number] = [350, 1600];
/** A look round keeps within this of the look it started from (degrees), and these pitches. */
const ROUND_YAW = 80;
const ROUND_PITCH: [number, number] = [-6, 22];
/** Mobs and players this close, in sight, get a glance now and then; sounds this close too. */
const GLANCE_RANGE = 20;
const SOUND_RANGE = 16;
/** A physics tick older than this: physics stopped (mounted, dead, a test without it): nothing presented. */
const STALE_MS = 150;
/** 10f: the look round's turn (degrees a second), its run-up after a start or a pause, and its pitch (a little up, up and down twice round). */
export const SURVEY_DEG_PER_S = 60;
const SURVEY_RAMP_MS = 400;
const SURVEY_PITCH_BASE = -4;
const SURVEY_PITCH_WAVE = 8;
const SURVEY_PITCH_STEP = 2;
/** 10f: the turn back to where the look round stopped, after a gaze or a walk took the look (degrees a second). */
const SURVEY_BACK_DEG_PER_S = 90;
/** 10f: a look round not done this long after it was asked lapses (the moment of the arrival is over). */
export const SURVEY_WINDOW_MS = 45_000;
/** 10f: a gaze is held this long once turned; one cut before GAZE_MIN_HOLD_MS is made again; one not made within GAZE_WAIT_MS lapses. */
export const GAZE_HOLD_MS = 2500;
export const GAZE_MIN_HOLD_MS = 1000;
export const GAZE_WAIT_MS = 20_000;
/** 10f: the host's danger is asked at most this often. */
const DANGER_EVERY_MS = 250;
/** 15d: a followed point nearer the eyes than this (blocks) is not looked at: a thrown eye starts in the bot's own body. */
export const FOLLOW_NEAR = 1.5;
/**
 * 15d: the follow's turn: this share of what is left each tick, at most these degrees a tick (240 and 160 a second: a
 * player's eyes after something in flight, not aim.ts's flick of 90 a tick), from 30 % of that over its first
 * FOLLOW_RAMP_MS (a hand that starts to move).
 */
const FOLLOW_GAIN = 0.3;
export const FOLLOW_YAW_MAX = 12;
export const FOLLOW_PITCH_MAX = 8;
const FOLLOW_RAMP_MS = 250;
/** 15d: the follow's pitch keeps within this (degrees). */
const FOLLOW_PITCH_LIMIT = 80;

/** Movement packets: their rotation is the only thing changed. */
const MOVEMENT = new Set(["position", "position_look", "look", "flying"]);
/**
 * Packets that read no look: chat, keepalive, settings, the tick's end, slot choice, sprint and sneak
 * keys, a vehicle's own. Every other packet is an action: the exact look goes first.
 */
const BENIGN = new Set([
  "teleport_confirm",
  "message_acknowledgement",
  "chat_command",
  "chat_command_signed",
  "chat_message",
  "chat_session_update",
  "chunk_batch_received",
  "client_command",
  "tick_end",
  "settings",
  "tab_complete",
  "configuration_acknowledged",
  "cookie_response",
  "custom_payload",
  "keep_alive",
  "ping_request",
  "pong",
  "player_loaded",
  "held_item_slot",
  "entity_action",
  "player_input",
  "resource_pack_receive",
  "advancement_tab",
  "recipe_book",
  "displayed_recipe",
  "close_window",
  "select_bundle_item",
  "set_slot_state",
  "steer_boat",
  "vehicle_move",
  "abilities",
  "debug_subscription_request"
]);
/** Items used over time: the exact look is kept from the use to its release. */
const USED_OVER_TIME = /^(shield|bow|crossbow|trident|spyglass|goat_horn|brush|potion|milk_bucket|honey_bottle)$/;

// ---- the pure parts (unit-tested) ---------------------------------------------------------------

const DEG = Math.PI / 180;

/** Degrees wrapped into (-180, 180]. */
export function wrapDeg(d: number): number {
  let r = d % 360;
  if (r > 180) r -= 360;
  if (r <= -180) r += 360;
  return r;
}

/** The packet rotation of a look from `from` toward `to`; its yaw the equivalent nearest `nearYaw`. */
export function rotationToward(from: Vec3, to: Vec3, nearYaw: number): Rotation {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.atan2(dy, Math.hypot(dx, dz));
  const packetYaw = (Math.PI - yaw) / DEG;
  return { yaw: nearYaw + wrapDeg(packetYaw - nearYaw), pitch: -pitch / DEG };
}

/** One tick of an eased turn from `from` toward `to`: `gain` of what is left, at most `max` degrees. */
export function easeToward(from: Rotation, to: Rotation, yawGain: number, yawMax: number, pitchGain: number, pitchMax: number): Rotation {
  const step = (d: number, gain: number, max: number): number => {
    if (Math.abs(d) < 0.05) return d;
    const s = d * gain;
    return Math.sign(s) * Math.min(Math.max(Math.abs(s), 0.05), max, Math.abs(d));
  };
  const dy = wrapDeg(to.yaw - from.yaw);
  return { yaw: from.yaw + step(dy, yawGain, yawMax), pitch: from.pitch + step(to.pitch - from.pitch, pitchGain, pitchMax) };
}

/** The angle between two rotations' yaws and pitches, the larger of the two (degrees). */
export function rotationGap(a: Rotation, b: Rotation): number {
  return Math.max(Math.abs(wrapDeg(a.yaw - b.yaw)), Math.abs(a.pitch - b.pitch));
}

/**
 * The point `distance` blocks ahead along the way: from `position` to the path's next node, then
 * node to node (horizontal distance); the last node when the way is shorter. Null without nodes.
 */
export function lookAheadPoint(position: Vec3, path: ReadonlyArray<{ x: number; y: number; z: number }>, distance = LOOK_AHEAD): { point: Vec3; along: number } | null {
  if (path.length === 0) return null;
  let at = position;
  let along = 0;
  for (const node of path) {
    const next = new Vec3(node.x, node.y, node.z);
    const leg = Math.hypot(next.x - at.x, next.z - at.z);
    if (along + leg >= distance && leg > 1e-9) {
      const t = (distance - along) / leg;
      return { point: at.plus(next.minus(at).scaled(t)), along: distance };
    }
    along += leg;
    at = next;
  }
  return { point: at, along };
}

/**
 * Where the walk looks: along the way's own course over the next WAY_SPAN blocks (the principal
 * direction of points every half block along it, so a grid way's corners and the body's own sway
 * from side to side average out), as a point LOOK_AHEAD out from the bot, at the height the way has
 * there; toward the way's end when that is nearer than LOOK_AHEAD.
 */
export function wayAhead(position: Vec3, path: ReadonlyArray<{ x: number; y: number; z: number }>): { point: Vec3; along: number } | null {
  const first = lookAheadPoint(position, path, LOOK_AHEAD);
  if (!first || first.along < LOOK_AHEAD) return first;
  const points: Vec3[] = [];
  for (let d = 0.5; d <= WAY_SPAN + 1e-9; d += 0.5) {
    const a = lookAheadPoint(position, path, d);
    if (!a || a.along < d - 1e-9) break;
    points.push(a.point);
  }
  if (points.length < 4) return first;
  const mx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const mz = points.reduce((s, p) => s + p.z, 0) / points.length;
  let sxx = 0;
  let szz = 0;
  let sxz = 0;
  for (const p of points) {
    sxx += (p.x - mx) * (p.x - mx);
    szz += (p.z - mz) * (p.z - mz);
    sxz += (p.x - mx) * (p.z - mz);
  }
  // The principal axis of the points, turned the way they run.
  const angle = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  let ux = Math.cos(angle);
  let uz = Math.sin(angle);
  const run = points[points.length - 1].minus(points[0]);
  if (ux * run.x + uz * run.z < 0) {
    ux = -ux;
    uz = -uz;
  }
  return { point: new Vec3(position.x + ux * LOOK_AHEAD, first.point.y, position.z + uz * LOOK_AHEAD), along: LOOK_AHEAD };
}

/** The walk's look toward a point on the way: its heading, the pitch a little down and following the slope. */
export function walkRotation(position: Vec3, ahead: Vec3, nearYaw: number): Rotation {
  const r = rotationToward(position, ahead, nearYaw);
  // The way's slope (feet to feet), halved, kept within ±20°, and a little down, as a player walks.
  const slope = Math.max(-20, Math.min(20, r.pitch * 0.5));
  return { yaw: r.yaw, pitch: slope + 4 };
}

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export interface Glance {
  from: Rotation;
  to: Rotation;
  startAt: number;
  turnMs: number;
  until: number;
  what: string;
}

/** The look of a glance at a time: the eased turn, then held. */
export function glanceAt(g: Glance, now: number): Rotation {
  const t = g.turnMs <= 0 ? 1 : smoothstep((now - g.startAt) / g.turnMs);
  return { yaw: g.from.yaw + wrapDeg(g.to.yaw - g.from.yaw) * t, pitch: g.from.pitch + (g.to.pitch - g.from.pitch) * t };
}

/** How long a turn of this many degrees takes in a look round. */
export function glanceTurnMs(degrees: number): number {
  return Math.max(GLANCE_TURN_MS[0], Math.min(GLANCE_TURN_MS[1], (Math.abs(degrees) / GLANCE_DEG_PER_S) * 1000));
}

/**
 * chk2 (the owner, 2026-12-10: the slow look round while standing has to be as it was): the look round's glances turned
 * at GLANCE_DEG_PER_S whatever their size, as 6g's record has them ("turned in 0.35 to 1.6 s (75°/s, eased)"; its watcher
 * saw at most 5.6° in 50 ms, the eased middle of 75°/s). The longest time of GLANCE_TURN_MS made each glance of more than
 * 120° faster: a turn from one side of the look round to the other (up to 160°) at up to 100°/s, a glance at a sound
 * behind (180°) at 112°/s, their eased middles at 7.5 and 8.4° a tick; cosmetics.itest's "standing" saw up to 9.8° in its
 * 50 ms, on the line before the batch of rounds of 2026-12-08 as after it. Off (GLANCE_STEADY=off): the line, every
 * glance within 1.6 s.
 */
export const glanceKnobs = { steady: (process.env.GLANCE_STEADY ?? "on").trim().toLowerCase() !== "off" };

/** chk2: how long a look round's glance of this many degrees takes at GLANCE_DEG_PER_S (never under the shortest turn). */
export function steadyGlanceMs(degrees: number): number {
  return Math.max(GLANCE_TURN_MS[0], (Math.abs(degrees) / GLANCE_DEG_PER_S) * 1000);
}

/** Something to glance at: a point (a mob's eyes, a sound) or none. */
export type GlanceCue = { what: string; point: Vec3 } | null;

/**
 * The next glance of a look round from `from` (the look now), round `base` (the look it started
 * from): a cue when there is one (a sound 60 % of the time, a mob in sight 20 %), else back toward the
 * base (a fifth of the rest) or a turn of the head within ROUND_YAW of it.
 */
export function nextGlance(from: Rotation, base: Rotation, now: number, rng: () => number, cue: { sound: GlanceCue; mob: GlanceCue }, eyes: Vec3): Glance {
  const hold = GLANCE_HOLD_MS[0] + rng() * (GLANCE_HOLD_MS[1] - GLANCE_HOLD_MS[0]);
  const r = rng();
  let to: Rotation;
  let what: string;
  const clampPitch = (p: number): number => Math.max(-40, Math.min(40, p));
  // A sound gets a look most of the time; a mob in sight a fifth of the time; back toward the start
  // now and then; else a turn of the head.
  if (cue.sound && r < 0.6) {
    const t = rotationToward(eyes, cue.sound.point, from.yaw);
    to = { yaw: t.yaw, pitch: clampPitch(t.pitch) };
    what = cue.sound.what;
  } else if (cue.mob && r < 0.2) {
    const t = rotationToward(eyes, cue.mob.point, from.yaw);
    to = { yaw: t.yaw, pitch: clampPitch(t.pitch) };
    what = cue.mob.what;
  } else if (rng() < 0.2) {
    to = { yaw: from.yaw + wrapDeg(base.yaw + (rng() - 0.5) * 10 - from.yaw), pitch: Math.max(ROUND_PITCH[0], Math.min(ROUND_PITCH[1], base.pitch)) + (rng() - 0.5) * 4 };
    what = "back";
  } else {
    const yaw = base.yaw + (rng() * 2 - 1) * ROUND_YAW;
    to = { yaw: from.yaw + wrapDeg(yaw - from.yaw), pitch: ROUND_PITCH[0] + rng() * (ROUND_PITCH[1] - ROUND_PITCH[0]) };
    what = "round";
  }
  const turnMs = glanceKnobs.steady ? steadyGlanceMs(rotationGap(from, to)) : glanceTurnMs(rotationGap(from, to));
  return { from, to, startAt: now, turnMs, until: now + turnMs + hold, what };
}

/** 10f: the look round's pitch at a share of its circle (0 to 1): a little up, up and down twice round. */
export function surveyPitch(share: number): number {
  return SURVEY_PITCH_BASE + SURVEY_PITCH_WAVE * Math.sin(4 * Math.PI * share);
}

/**
 * 10f: one tick of the look round: from the look now (`from`), `turned` degrees of the circle done, `dt` ms since its
 * last tick, `sinceResume` ms since it began or went on after a pause (the run-up). The look to present and the
 * degrees turned after it. The turn slows over its last 30 degrees.
 */
export function surveyStep(from: Rotation, turned: number, dt: number, sinceResume: number): { look: Rotation; turned: number } {
  const left = Math.max(0, 360 - turned);
  const ramp = Math.max(0.15, Math.min(1, sinceResume / SURVEY_RAMP_MS));
  const ending = left < 30 ? Math.max(0.3, left / 30) : 1;
  const step = Math.min(left, ((SURVEY_DEG_PER_S * Math.max(0, Math.min(dt, 100))) / 1000) * ramp * ending);
  const now = turned + step;
  const pitch = surveyPitch(now / 360);
  const dp = Math.max(-SURVEY_PITCH_STEP, Math.min(SURVEY_PITCH_STEP, pitch - from.pitch));
  return { look: { yaw: from.yaw + step, pitch: from.pitch + dp }, turned: now >= 360 - 1e-6 ? 360 : now };
}

/** 10f: the gaze's look at a time: from the look it began at toward `to` (a glance's eased turn), then held. Pure. */
export function gazeLook(from: Rotation, to: Rotation, startedAt: number, turnMs: number, now: number): Rotation {
  const t = turnMs <= 0 ? 1 : smoothstep((now - startedAt) / turnMs);
  return { yaw: from.yaw + wrapDeg(to.yaw - from.yaw) * t, pitch: from.pitch + (to.pitch - from.pitch) * t };
}

/**
 * 15d: where the follow looks: from the eyes at the followed point, its yaw the equivalent nearest `nearYaw`, the pitch
 * within FOLLOW_PITCH_LIMIT; null while the point is within FOLLOW_NEAR of the eyes (a thrown eye starts in the body). Pure.
 */
export function followTarget(eyes: Vec3, point: Vec3, nearYaw: number): Rotation | null {
  if (eyes.distanceTo(point) < FOLLOW_NEAR) return null;
  const r = rotationToward(eyes, point, nearYaw);
  return { yaw: r.yaw, pitch: Math.max(-FOLLOW_PITCH_LIMIT, Math.min(FOLLOW_PITCH_LIMIT, r.pitch)) };
}

/**
 * 15d: one tick of the follow from the look now toward `target` (null: held where it is), `sinceStart` ms after the
 * follow began: FOLLOW_GAIN of what is left, at most FOLLOW_YAW_MAX and FOLLOW_PITCH_MAX, from 30 % of those over the
 * first FOLLOW_RAMP_MS. Pure.
 */
export function followStep(from: Rotation, target: Rotation | null, sinceStart: number): Rotation {
  if (!target) return from;
  const ramp = Math.max(0.3, Math.min(1, sinceStart / FOLLOW_RAMP_MS));
  return easeToward(from, target, FOLLOW_GAIN, FOLLOW_YAW_MAX * ramp, FOLLOW_GAIN, FOLLOW_PITCH_MAX * ramp);
}

/** 10f: how a look round ended (lookRoundOnce's callback). */
export interface LookRoundEnd {
  /** The whole circle turned. */
  completed: boolean;
  /** Degrees of it turned. */
  turned: number;
  /** From the first turn to the end (ms), and of it the time presented (the rest paused). */
  ms: number;
  presentedMs: number;
  /** Why it ended short. */
  why?: string;
}

/** 10f: how a gaze ended (gazeToward's callback). */
export interface GazeEnd {
  /** Turned to the point and held. */
  presented: boolean;
  /** From the ask to the turn's start, and how long it was held there (ms). */
  waitedMs: number;
  heldMs: number;
  /** Why it lapsed, or the last thing that held it back. */
  why?: string;
}

/** 15d: how a follow ended (followEntity's callback). */
export interface FollowEnd {
  /** Presented at all, and for how long (ms). */
  presented: boolean;
  presentedMs: number;
  /** From the ask to the end (ms). */
  ms: number;
  /** "gone" (the entity is no more), the asker's words (stopFollowing), or what cut it ("cut: ..."). */
  why: string;
}

// ---- the presenter ------------------------------------------------------------------------------

type Mode = "exact" | "back" | "walk" | "round" | "survey" | "gaze" | "follow";

interface Survey {
  askedAt: number;
  startedAt: number | null;
  lastAt: number | null;
  resumedAt: number;
  turned: number;
  /** Where the round's own turn stopped (a gaze or a walk took the look meanwhile: it turns back there first). */
  yaw: number | null;
  presentedMs: number;
  held: string | null;
  onEnd?: (end: LookRoundEnd) => void;
}

interface GazeCue {
  point: Vec3;
  what: string;
  askedAt: number;
  startedAt: number | null;
  from: Rotation | null;
  turnMs: number;
  held: string | null;
  onEnd?: (end: GazeEnd) => void;
}

/** 15d: the entity followed (a thrown eye), from its ask. */
interface FollowCue {
  id: number;
  what: string;
  askedAt: number;
  startedAt: number | null;
  /** The first tick it had a point to turn to (out of the body): the turn's run-up from there. */
  turnAt: number | null;
  lastAt: number | null;
  presentedMs: number;
  onEnd?: (end: FollowEnd) => void;
}

interface PathNode {
  x: number;
  y: number;
  z: number;
}

interface State {
  host: CosmeticsHost;
  enabled: boolean;
  now: () => number;
  rng: () => number;
  /** The rotation mineflayer (or whatever wrote it) last asked the server to have. */
  intended: Rotation | null;
  /** The rotation last written (what the server has, before the gaze guard). */
  server: Rotation | null;
  /** The last movement packet's ground flags. */
  ground: { onGround: unknown; flags: unknown } | null;
  /** The rotation presented now; null: the packets go as they are. */
  presented: Rotation | null;
  mode: Mode;
  lastTickAt: number;
  holdUntil: number;
  /** A use over time (a shield up, a bow drawn, food), from its use_item to its release. */
  using: boolean;
  waits: number;
  stillSince: number | null;
  walkedAt: number;
  base: Rotation | null;
  glance: Glance | null;
  soundSeen: number;
  path: PathNode[] | null;
  /** The wander's target (wander.ts), while it walks. */
  walkTarget: Vec3 | null;
  tickWrote: boolean;
  teleport: boolean;
  programAt: number;
  report: CosmeticsReport;
  /** 10f: the look round asked for, the gazes asked for (the first is made first), the host's danger as last asked. */
  survey: Survey | null;
  gazes: GazeCue[];
  danger: { at: number; why: string | null };
  /** 15d: the follow asked for (a thrown eye), the last action packet's time (or an aim's), and the time up to which the actions' hold is waived (a follow's ask: the throw's own packets). */
  follow: FollowCue | null;
  actedAt: number;
  holdWaived: number;
}

export interface CosmeticsReport {
  /** The exact look put back before an action packet, by the packet's name. */
  restores: Record<string, number>;
  /** Ticks in each mode. */
  ticks: Record<Mode, number>;
  /** Movement packets whose rotation was changed, and look packets added on a tick without one. */
  rewritten: number;
  added: number;
  /** The last glances (for the tests and the record). */
  glances: string[];
  /** 8b: presented looks let go for a turn to an action (aim.ts): the look turned from there, nothing to put back. */
  aims: number;
  /** 15d: the last follows' ends: what, why, how long presented. */
  follows: string[];
}

const STATES = new WeakMap<Bot, State>();

export interface InstallOptions {
  /** Install whatever MC_COSMETICS says (a test turns it on with `force`). */
  force?: boolean;
  now?: () => number;
  rng?: () => number;
}

/** Whether the presenter is on this bot and on. */
export function cosmeticsOn(bot: Bot): boolean {
  return STATES.get(bot)?.enabled === true;
}

/** The host given at install (wander.ts reads the program and reflex state from it). */
export function cosmeticsHost(bot: Bot): CosmeticsHost | null {
  return STATES.get(bot)?.host ?? null;
}

/** Turns the presenter on or off at once (a test's comparison); off puts the exact look back now. */
export function setCosmetics(bot: Bot, enabled: boolean): void {
  const state = STATES.get(bot);
  if (!state) return;
  state.enabled = enabled;
  if (!enabled) STATES_EXACT.get(bot)?.("switched off");
}

export function cosmeticsReport(bot: Bot): CosmeticsReport | null {
  const r = STATES.get(bot)?.report;
  return r ? { ...r, restores: { ...r.restores }, ticks: { ...r.ticks }, glances: [...r.glances], follows: [...r.follows] } : null;
}

/** The rotation the server has from this module now (for the tests), and the one asked for. */
export function cosmeticsRotations(bot: Bot): { server: Rotation | null; intended: Rotation | null; presented: Rotation | null; mode: Mode } | null {
  const s = STATES.get(bot);
  return s ? { server: s.server, intended: s.intended, presented: s.presented, mode: s.mode } : null;
}

const STATES_EXACT = new WeakMap<Bot, (why: string) => void>();

/**
 * Round 8b: a look turned for an action (aim.ts) begins where the server's look is and is shown as it turns. The
 * presenter lets go there: a look it presents becomes the asked one (nothing jumps, the aim turns on from it), and it
 * presents nothing for HOLD_MS. The rotation the server has, or null without the presenter (or nothing sent yet).
 */
export function holdFromServerLook(bot: Bot): Rotation | null {
  const state = STATES.get(bot);
  if (!state || !state.enabled) return null;
  state.holdUntil = Math.max(state.holdUntil, state.now() + HOLD_MS);
  // 15d: an aim is an action: the follow of a thrown eye ends, the hold is not waived.
  state.actedAt = state.now();
  if (state.follow) endFollow(state, state.follow, "cut: an aim");
  const server = state.server;
  if (state.presented) {
    state.presented = null;
    state.glance = null;
    state.base = null;
    state.mode = "exact";
    if (server) state.intended = { ...server };
    state.report.aims += 1;
  }
  return server ? { ...server } : null;
}

/**
 * Round 8b: a look written under the presenter (aim.ts's look-first net, before a click) is what the server has now,
 * and the one asked for: kept as both, so the presenter neither writes the old one again nor thinks it is there.
 */
export function noteServerLook(bot: Bot, r: Rotation): void {
  const state = STATES.get(bot);
  if (!state) return;
  state.server = { ...r };
  state.intended = { ...r };
}

/** A program is about to start: the wander lets go (wander.ts listens), nothing waits on it. */
export function programStarts(bot: Bot): void {
  const state = STATES.get(bot);
  if (state) state.programAt = state.now();
  (bot as unknown as { emit(event: string, ...args: unknown[]): void }).emit("cosmetics_program");
}

/** While `fn` runs the program waits (mc.wait): the look round may run. */
export async function waiting<T>(bot: Bot, fn: () => Promise<T>): Promise<T> {
  const state = STATES.get(bot);
  if (!state) return fn();
  state.waits += 1;
  try {
    return await fn();
  } finally {
    state.waits -= 1;
  }
}

/** The wander's walk: its target while it walks, null when it stops (wander.ts). */
export function setWalkTarget(bot: Bot, target: Vec3 | null): void {
  const state = STATES.get(bot);
  if (state) state.walkTarget = target;
}

/** The program's start this recently (wander.ts waits after one). */
export function msSinceProgram(bot: Bot): number {
  const state = STATES.get(bot);
  return state ? state.now() - state.programAt : Infinity;
}

/**
 * 10f: a look round once, a full circle (netherLook.ts: on entering the Nether). False when the presenter is off (it
 * shows nothing then). One asked before the last one ended takes its place (that one ends, "asked again").
 */
export function lookRoundOnce(bot: Bot, onEnd?: (end: LookRoundEnd) => void): boolean {
  const state = STATES.get(bot);
  if (!state || !state.enabled) return false;
  const old = state.survey;
  state.survey = { askedAt: state.now(), startedAt: null, lastAt: null, resumedAt: state.now(), turned: 0, yaw: null, presentedMs: 0, held: null, onEnd };
  if (old) endSurvey(state, old, false, "asked again");
  return true;
}

/** 10f: the head turned to `point` and held (netherLook.ts: a fortress recognised). False when the presenter is off. */
export function gazeToward(bot: Bot, point: Vec3, what: string, onEnd?: (end: GazeEnd) => void): boolean {
  const state = STATES.get(bot);
  if (!state || !state.enabled) return false;
  state.gazes.push({ point: point.clone(), what, askedAt: state.now(), startedAt: null, from: null, turnMs: 0, held: null, onEnd });
  // At most three waiting: the oldest not begun lapses.
  while (state.gazes.length > 3) {
    const i = state.gazes.findIndex((g) => g.startedAt === null);
    const [dropped] = state.gazes.splice(i < 0 ? 0 : i, 1);
    endGaze(state, dropped, false, "more asked");
  }
  return true;
}

/** 10f: the look round and the gazes asked for and not made yet end (a death, the Nether left): `why` said. */
export function cancelPresenterLooks(bot: Bot, why: string): void {
  const state = STATES.get(bot);
  if (!state) return;
  if (state.survey) endSurvey(state, state.survey, false, why);
  for (const g of [...state.gazes]) endGaze(state, g, false, why);
}

/**
 * 15d: the sent look follows the entity `id` (a thrown eye of ender: use.ts) while it is there, from where it is
 * FOLLOW_NEAR off the eyes, unless something needs the look or the body (that cuts it for good). False when the
 * presenter is off (it shows nothing then). The actions' hold of the packets written before the ask is waived (the
 * throw's use and release). One asked while another follows takes its place.
 */
export function followEntity(bot: Bot, id: number, what: string, onEnd?: (end: FollowEnd) => void): boolean {
  const state = STATES.get(bot);
  if (!state || !state.enabled) return false;
  if (state.follow) endFollow(state, state.follow, "asked again");
  const t = state.now();
  state.follow = { id, what, askedAt: t, startedAt: null, turnAt: null, lastAt: null, presentedMs: 0, onEnd };
  state.holdWaived = t;
  return true;
}

/** 15d: the follow of `id` ends (the asker's watch of the flight is over): `why` said; nothing when it ended already. */
export function stopFollowing(bot: Bot, id: number, why: string): void {
  const state = STATES.get(bot);
  if (state?.follow && state.follow.id === id) endFollow(state, state.follow, why);
}

function endFollow(state: State, f: FollowCue, why: string): void {
  if (state.follow === f) state.follow = null;
  const presentedMs = Math.round(f.presentedMs);
  state.report.follows.push(`${f.what}: ${why}, presented ${presentedMs} ms`);
  if (state.report.follows.length > 20) state.report.follows.shift();
  try {
    f.onEnd?.({ presented: f.startedAt !== null, presentedMs, ms: state.now() - f.askedAt, why });
  } catch {
    // the asker's trouble is not the presenter's
  }
}

/** 10f: the look round and the gazes asked for and not ended (for the tests and the trace). */
export function presenterLooks(bot: Bot): { survey: { turned: number; startedAt: number | null } | null; gazes: Array<{ what: string; startedAt: number | null }> } | null {
  const state = STATES.get(bot);
  if (!state) return null;
  return { survey: state.survey ? { turned: state.survey.turned, startedAt: state.survey.startedAt } : null, gazes: state.gazes.map((g) => ({ what: g.what, startedAt: g.startedAt })) };
}

function endSurvey(state: State, s: Survey, completed: boolean, why?: string): void {
  if (state.survey === s) state.survey = null;
  const t = state.now();
  try {
    s.onEnd?.({ completed, turned: Math.round(s.turned), ms: s.startedAt === null ? 0 : t - s.startedAt, presentedMs: Math.round(s.presentedMs), ...(why ? { why } : {}) });
  } catch {
    // the asker's trouble is not the presenter's
  }
}

function endGaze(state: State, g: GazeCue, presented: boolean, why?: string): void {
  const i = state.gazes.indexOf(g);
  if (i >= 0) state.gazes.splice(i, 1);
  const t = state.now();
  const turned = g.startedAt === null ? null : g.startedAt + g.turnMs;
  try {
    g.onEnd?.({ presented, waitedMs: (g.startedAt ?? t) - g.askedAt, heldMs: turned === null ? 0 : Math.max(0, t - turned), ...(why ? { why } : {}) });
  } catch {
    // the asker's trouble is not the presenter's
  }
}

/** An enderman or a creaking within SENSITIVE_RANGE of the bot. */
export function lookSensitiveNear(bot: Bot, range = SENSITIVE_RANGE): Entity | null {
  const here = bot.entity?.position;
  if (!here) return null;
  for (const e of Object.values(bot.entities)) {
    if (e === bot.entity || !e.position || !LOOK_SENSITIVE.has(e.name ?? "")) continue;
    if (e.position.distanceTo(here) <= range) return e;
  }
  return null;
}

function livingHandActive(bot: Bot): boolean {
  const keys = (bot.registry?.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined> | undefined)?.player?.metadataKeys;
  const at = keys ? keys.indexOf("living_entity_flags") : -1;
  const flags = at >= 0 ? (bot.entity as unknown as { metadata?: unknown[] }).metadata?.[at] : undefined;
  return typeof flags === "number" && (flags & 1) === 1;
}

/** Why the look must be exact now (and at once), or null. */
function exactNow(bot: Bot, state: State, now: number): string | null {
  if (!state.enabled) return "off";
  if (!state.intended || !state.ground) return "no look sent yet";
  const e = bot.entity;
  if (!e?.position || (bot.health ?? 20) <= 0 || (bot as unknown as { isAlive?: boolean }).isAlive === false) return "not alive";
  const mode = bot.game?.gameMode;
  if (mode === "creative" || mode === "spectator") return "game mode";
  if ((bot as unknown as { vehicle?: unknown }).vehicle) return "mounted";
  // 15d: not the hold of the packets written before a follow was asked (a thrown eye's use and release), nor, while it
  // follows with no action since, the hand the server still shows in use: the throw's own (vanilla's eye starts a use
  // that lasts until the release reaches the server; any use after it begins with a packet of its own, which cuts).
  const waived = state.actedAt <= state.holdWaived;
  if (now < state.holdUntil && !waived) return "after an action";
  if (state.using || (livingHandActive(bot) && !(waived && state.follow))) return "an item in use";
  if ((bot as unknown as { targetDigBlock?: unknown }).targetDigBlock) return "digging";
  if (bot.isSleeping) return "in bed";
  if (bot.currentWindow) return "a window open";
  if (state.host.fighting()) return "fighting";
  if (state.host.reflexActive()) return "a reflex";
  if (lookSensitiveNear(bot)) return "an enderman or a creaking near";
  return null;
}

function controlsHeld(bot: Bot): boolean {
  for (const c of ["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const) if (bot.getControlState(c)) return true;
  return false;
}

function pathfinderWalking(bot: Bot): boolean {
  const pf = (bot as unknown as { pathfinder?: { isMoving?: () => boolean; isMining?: () => boolean; isBuilding?: () => boolean } }).pathfinder;
  if (!pf?.isMoving?.()) return false;
  return !pf.isMining?.() && !pf.isBuilding?.();
}

/** Something in sight to glance at: a sound heard since the last look, or a mob, an animal or a player. */
function cues(bot: Bot, state: State, eyes: Vec3): { sound: GlanceCue; mob: GlanceCue } {
  let sound: GlanceCue = null;
  for (const s of soundsKept(bot)) {
    if (s.t <= state.soundSeen) continue;
    const p = new Vec3(s.position.x, s.position.y + 0.5, s.position.z);
    const d = p.distanceTo(eyes);
    if (d < 1.5 || d > SOUND_RANGE) continue;
    sound = { what: `sound ${s.name}`, point: p };
  }
  state.soundSeen = state.now();
  const mobs: Array<{ what: string; point: Vec3 }> = [];
  for (const e of Object.values(bot.entities)) {
    if (e === bot.entity || !e.position) continue;
    const type = String(e.type);
    if (type === "object" || type === "orb" || type === "projectile" || type === "global" || e.name === "item" || LOOK_SENSITIVE.has(e.name ?? "")) continue;
    const point = e.position.offset(0, (e.height ?? 1.6) * 0.85, 0);
    if (point.distanceTo(eyes) > GLANCE_RANGE) continue;
    if (!lineOfSight(bot, eyes, point)) continue;
    mobs.push({ what: e.username ?? e.name ?? "entity", point });
  }
  const mob = mobs.length > 0 ? mobs[Math.floor(state.rng() * mobs.length)] : null;
  return { sound, mob };
}

/**
 * Puts the presenter on this bot: once, after the gaze guard (Body's constructor, after
 * enforcePlayerReach), so what it presents is still kept off every enderman's eyes. Does nothing
 * when MC_COSMETICS turns the looks off, unless forced (a test).
 */
export function installCosmetics(bot: Bot, host: CosmeticsHost, options: InstallOptions = {}): boolean {
  if (STATES.has(bot)) return true;
  if (!options.force && !cosmeticsSetting().looks) return false;
  const now = options.now ?? Date.now;
  const state: State = {
    host,
    enabled: true,
    now,
    rng: options.rng ?? Math.random,
    intended: null,
    server: null,
    ground: null,
    presented: null,
    mode: "exact",
    lastTickAt: -Infinity,
    holdUntil: 0,
    using: false,
    waits: 0,
    stillSince: null,
    walkedAt: -Infinity,
    base: null,
    glance: null,
    soundSeen: now(),
    path: null,
    walkTarget: null,
    tickWrote: false,
    teleport: false,
    programAt: -Infinity,
    report: { restores: {}, ticks: { exact: 0, back: 0, walk: 0, round: 0, survey: 0, gaze: 0, follow: 0 }, rewritten: 0, added: 0, glances: [], aims: 0, follows: [] },
    survey: null,
    gazes: [],
    danger: { at: -Infinity, why: null },
    follow: null,
    actedAt: 0,
    holdWaived: -Infinity
  };
  STATES.set(bot, state);

  const client = bot._client as unknown as { write: (name: string, params: Record<string, unknown>) => void; prependListener?: (event: string, fn: (...args: unknown[]) => void) => void };
  const next = client.write.bind(client);

  const lookPacket = (r: Rotation): Record<string, unknown> => ({ yaw: Math.fround(r.yaw), pitch: Math.fround(r.pitch), onGround: state.ground?.onGround ?? false, flags: state.ground?.flags ?? { onGround: false, hasHorizontalCollision: undefined } });

  /** What is presented, if anything, for a packet written now. */
  const presenting = (): Rotation | null => {
    if (!state.presented) return null;
    if (state.now() - state.lastTickAt > STALE_MS) return null;
    return state.presented;
  };

  /** The exact look back now (before an action, or when presenting must stop at once). */
  const exact = (why: string): void => {
    state.presented = null;
    state.glance = null;
    state.base = null;
    state.mode = "exact";
    if (state.intended && state.server && rotationGap(state.server, state.intended) > 1e-4) {
      next("look", lookPacket(state.intended));
      state.server = state.intended;
      state.report.restores[why] = (state.report.restores[why] ?? 0) + 1;
    }
  };
  STATES_EXACT.set(bot, exact);

  client.write = (name: string, params: Record<string, unknown>): void => {
    if (MOVEMENT.has(name)) {
      const hasLook = (name === "look" || name === "position_look") && typeof params.yaw === "number" && typeof params.pitch === "number";
      if ("onGround" in params || "flags" in params) state.ground = { onGround: params.onGround, flags: params.flags };
      if (hasLook) state.intended = { yaw: params.yaw as number, pitch: params.pitch as number };
      state.tickWrote = true;
      // The answer to a teleport (the server set the rotation itself): as it is.
      if (state.teleport && name === "position_look") {
        state.teleport = false;
        state.presented = null;
        state.mode = "exact";
        state.server = state.intended;
        next(name, params);
        return;
      }
      const p = presenting();
      if (!p) {
        if (hasLook) {
          state.server = state.intended;
        } else if (state.server && state.intended && rotationGap(state.server, state.intended) > 1e-4) {
          // Nothing presented, yet the server still has a presented look (physics paused while one
          // was): the asked look goes with this packet.
          const r = state.intended;
          if (name === "position") next("position_look", { ...params, yaw: Math.fround(r.yaw), pitch: Math.fround(r.pitch) });
          else next("look", { yaw: Math.fround(r.yaw), pitch: Math.fround(r.pitch), onGround: params.onGround, flags: params.flags });
          state.server = r;
          return;
        }
        next(name, params);
        return;
      }
      if (hasLook) {
        next(name, { ...params, yaw: Math.fround(p.yaw), pitch: Math.fround(p.pitch) });
        state.server = p;
        state.report.rewritten += 1;
        return;
      }
      if (state.server && rotationGap(state.server, p) < 1e-4) {
        next(name, params);
        return;
      }
      if (name === "position") {
        next("position_look", { ...params, yaw: Math.fround(p.yaw), pitch: Math.fround(p.pitch) });
      } else {
        next("look", { yaw: Math.fround(p.yaw), pitch: Math.fround(p.pitch), onGround: params.onGround, flags: params.flags });
      }
      state.server = p;
      state.report.rewritten += 1;
      return;
    }
    if (!BENIGN.has(name)) {
      // An action: the exact look first, and kept a while. 15d: it ends a follow.
      state.holdUntil = state.now() + HOLD_MS;
      state.actedAt = state.now();
      if (state.follow) endFollow(state, state.follow, `cut: an action (${name})`);
      if (name === "use_item") {
        const hand = params.hand === 1 ? bot.inventory?.slots?.[45] : bot.heldItem;
        const item = hand?.name ?? "";
        const food = (bot.registry as unknown as { foodsByName?: Record<string, unknown> } | undefined)?.foodsByName?.[item] !== undefined;
        if (USED_OVER_TIME.test(item) || food) state.using = true;
      } else if (name === "block_dig" && (params.status === 5 || params.status === 6)) {
        state.using = false;
      }
      exact(name);
    } else if (name === "held_item_slot") {
      state.using = false;
    }
    next(name, params);
  };

  // A teleport's rotation (and a rotation the server sets) is the server's: nothing presented over it.
  const onServerRotation = (): void => {
    if (state.follow) endFollow(state, state.follow, "cut: the server's rotation");
    state.teleport = true;
    state.presented = null;
    state.glance = null;
    state.base = null;
    state.mode = "exact";
    state.path = null;
  };
  if (client.prependListener) {
    client.prependListener("position", onServerRotation);
    client.prependListener("player_rotation", () => {
      onServerRotation();
      // The server set it and wants no answer: what it has now is its own.
      state.teleport = false;
      state.server = null;
    });
  }
  const events = bot as unknown as { on(event: string, fn: (...args: unknown[]) => void): void };
  events.on("death", onServerRotation);
  events.on("mount", () => exact("mounted"));
  events.on("path_update", (...args: unknown[]) => {
    const results = args[0] as { path?: PathNode[]; status?: string } | undefined;
    state.path = results?.path && results.path.length > 0 ? results.path : null;
  });
  for (const ended of ["path_reset", "path_stop", "goal_reached"]) events.on(ended, () => (state.path = null));

  const flush = (): void => {
    if (state.tickWrote) return;
    const p = presenting();
    if (!p || (state.server && rotationGap(state.server, p) < 1e-4)) return;
    next("look", lookPacket(p));
    state.server = p;
    state.report.added += 1;
  };

  bot.on("physicsTick", () => {
    const t = state.now();
    state.lastTickAt = t;
    state.tickWrote = false;
    step(t);
    state.report.ticks[state.mode] += 1;
    queueMicrotask(flush);
  });

  /** 10f: the host's danger at hand, asked at most every DANGER_EVERY_MS. */
  const dangerNow = (t: number): string | null => {
    if (t - state.danger.at >= DANGER_EVERY_MS) {
      let why: string | null = null;
      try {
        why = state.host.danger?.() ?? null;
      } catch {
        why = null;
      }
      state.danger = { at: t, why };
    }
    return state.danger.why;
  };

  /** 10f: a look round past its window and gazes past their wait lapse; a gaze cut short (by `why`) is made again later, or counts when held long enough. */
  const lapse = (t: number, cut: string | null): void => {
    const s = state.survey;
    if (s && t - s.askedAt > SURVEY_WINDOW_MS) endSurvey(state, s, false, `not done within ${SURVEY_WINDOW_MS / 1000} s (last held by: ${s.held ?? "nothing"})`);
    else if (s && cut) s.held = cut;
    for (const g of [...state.gazes]) {
      if (g.startedAt !== null && cut) {
        const held = t - (g.startedAt + g.turnMs);
        if (held >= GAZE_MIN_HOLD_MS) endGaze(state, g, true, `cut by: ${cut}`);
        else {
          g.startedAt = null;
          g.from = null;
          g.held = cut;
        }
      } else if (g.startedAt === null) {
        if (cut) g.held = cut;
        if (t - g.askedAt > GAZE_WAIT_MS) endGaze(state, g, false, `not made within ${GAZE_WAIT_MS / 1000} s (last held by: ${g.held ?? "nothing"})`);
      }
    }
  };

  /** 10f: the first gaze asked, presented: the turn to its point, then held; ended once held GAZE_HOLD_MS. */
  const presentGaze = (g: GazeCue, t: number, from: Rotation): void => {
    const e = bot.entity;
    const eyes = e.position.offset(0, (e as unknown as { eyeHeight?: number }).eyeHeight ?? 1.62, 0);
    if (g.startedAt === null) {
      g.startedAt = t;
      g.from = { ...from };
      const aim = rotationToward(eyes, g.point, from.yaw);
      g.turnMs = glanceTurnMs(rotationGap(from, aim));
    }
    const aim = rotationToward(eyes, g.point, (g.from as Rotation).yaw);
    const to = { yaw: aim.yaw, pitch: Math.max(-70, Math.min(70, aim.pitch)) };
    state.presented = gazeLook(g.from as Rotation, to, g.startedAt, g.turnMs, t);
    state.glance = null;
    state.base = null;
    state.mode = "gaze";
    if (t >= g.startedAt + g.turnMs + GAZE_HOLD_MS) endGaze(state, g, true);
  };

  /** 15d: the follow presented: a tick's turn after the entity (the middle of its box), held while it is near the eyes. */
  const presentFollow = (f: FollowCue, followed: Entity, t: number, from: Rotation): void => {
    if (f.startedAt === null) f.startedAt = t;
    f.presentedMs += f.lastAt === null ? 0 : Math.max(0, Math.min(t - f.lastAt, 100));
    f.lastAt = t;
    const e = bot.entity;
    const eyes = e.position.offset(0, (e as unknown as { eyeHeight?: number }).eyeHeight ?? 1.62, 0);
    const aim = followTarget(eyes, followed.position.offset(0, (followed.height ?? 0.25) / 2, 0), from.yaw);
    if (aim && f.turnAt === null) f.turnAt = t;
    state.presented = followStep(from, aim, f.turnAt === null ? 0 : t - f.turnAt);
    state.glance = null;
    state.base = null;
    state.mode = "follow";
    if (state.survey) state.survey.held = `a follow (${f.what})`;
  };

  /** 10f: the look round presented: a tick's turn; ended once the circle is round. */
  const presentSurvey = (s: Survey, t: number, from: Rotation): void => {
    if (s.startedAt === null) s.startedAt = t;
    // Begun, or on after a pause: a run-up.
    if (s.lastAt === null || t - s.lastAt > 200) {
      s.lastAt = t;
      s.resumedAt = t;
    }
    const dt = t - s.lastAt;
    s.lastAt = t;
    s.presentedMs += Math.max(0, Math.min(dt, 100));
    // Taken elsewhere meanwhile (a gaze at a fortress, a walk): back to where the round stopped, then on round, so the
    // circle is the whole circle.
    const back = s.yaw === null ? 0 : wrapDeg(s.yaw - from.yaw);
    if (Math.abs(back) > 2) {
      const turn = Math.sign(back) * Math.min(Math.abs(back), (SURVEY_BACK_DEG_PER_S * Math.max(0, Math.min(dt, 100))) / 1000);
      const pitch = surveyPitch(s.turned / 360);
      state.presented = { yaw: from.yaw + turn, pitch: from.pitch + Math.max(-SURVEY_PITCH_STEP, Math.min(SURVEY_PITCH_STEP, pitch - from.pitch)) };
      s.yaw = from.yaw + back;
      s.resumedAt = t;
      state.glance = null;
      state.base = null;
      state.mode = "survey";
      return;
    }
    const next = surveyStep(from, s.turned, dt, t - s.resumedAt);
    s.turned = next.turned;
    s.yaw = next.look.yaw;
    state.presented = next.look;
    state.glance = null;
    state.base = null;
    state.mode = "survey";
    if (s.turned >= 360) endSurvey(state, s, true);
  };

  const step = (t: number): void => {
    const why = exactNow(bot, state, t);
    const asked = state.survey !== null || state.gazes.length > 0;
    if (why) {
      if (state.follow) endFollow(state, state.follow, `cut: ${why}`);
      if (asked) lapse(t, why);
      if (state.presented) exact(why);
      state.mode = "exact";
      state.stillSince = null;
      return;
    }
    const intended = state.intended as Rotation;
    const from = state.presented ?? state.server ?? intended;
    const e = bot.entity;
    // 15d: a thrown eye followed, while nothing else needs the look or the body; once it is gone, the look as below.
    if (state.follow) {
      const f = state.follow;
      const cut = pathfinderWalking(bot) || state.walkTarget !== null ? "a walk" : controlsHeld(bot) ? "keys held" : dangerNow(t);
      const target = bot.entities[f.id];
      if (cut) endFollow(state, f, `cut: ${cut}`);
      else if (!target?.position) endFollow(state, f, "gone");
      else {
        presentFollow(f, target, t, from);
        state.stillSince = null;
        return;
      }
    }
    // 10f: a gaze asked (a fortress recognised): over a walk's look or a look round, unless a danger is at hand.
    if (asked) {
      const danger = dangerNow(t);
      lapse(t, danger);
      if (!danger && state.gazes.length > 0) {
        presentGaze(state.gazes[0], t, from);
        state.stillSince = null;
        return;
      }
    }
    // Walking: the pathfinder's walk (nothing dug or built on the way, no sneak) or the wander's.
    const walking = (pathfinderWalking(bot) || state.walkTarget !== null) && !bot.getControlState("sneak");
    if (walking) {
      state.walkedAt = t;
      state.stillSince = null;
      state.glance = null;
      state.base = null;
      if (state.survey) state.survey.held = "a walk";
      let target: Rotation;
      const ahead = state.walkTarget ? { point: state.walkTarget, along: Math.hypot(state.walkTarget.x - e.position.x, state.walkTarget.z - e.position.z) } : state.path ? wayAhead(e.position, state.path) : null;
      if (ahead && ahead.along > 0.8) target = walkRotation(e.position, ahead.point, from.yaw);
      else if (ahead) target = from;
      // No path known: the asked look, eased (the zigzag's mean).
      else target = intended;
      state.presented = easeToward(from, target, WALK_YAW_GAIN, WALK_YAW_MAX, WALK_PITCH_GAIN, WALK_PITCH_MAX);
      state.mode = "walk";
      return;
    }
    // A moment between two paths keeps the walk's look.
    if (state.mode === "walk" && t - state.walkedAt < WALK_GAP_MS && state.presented) return;
    // 10f: the look round asked (an arrival in the Nether): while the bot stands, a program's or not; keys held (a step, a
    // swim) hold it.
    if (state.survey) {
      if (!controlsHeld(bot) && dangerNow(t) === null) {
        presentSurvey(state.survey, t, from);
        state.stillSince = null;
        return;
      }
      state.survey.held = controlsHeld(bot) ? "keys held" : (state.danger.why ?? state.survey.held);
    }
    const still = !controlsHeld(bot) && !pathfinderWalking(bot) && e.onGround && !(e as unknown as { isInWater?: boolean }).isInWater && !(e as unknown as { isInLava?: boolean }).isInLava && Math.hypot(e.velocity.x, e.velocity.z) < 0.02;
    const waitingNow = !state.host.programRunning() || state.waits > 0;
    if (still && waitingNow) {
      state.stillSince ??= t;
      if (t - state.stillSince >= STILL_MS) {
        if (!state.glance || !state.base) {
          // The look round starts from the look it has, round the look it was given.
          state.base = { yaw: from.yaw + wrapDeg(intended.yaw - from.yaw), pitch: intended.pitch };
          const wait = 300 + state.rng() * 1500;
          state.glance = { from, to: from, startAt: t, turnMs: 0, until: t + wait, what: "start" };
        }
        if (t >= state.glance.until) {
          const eyes = e.position.offset(0, (e as unknown as { eyeHeight?: number }).eyeHeight ?? 1.62, 0);
          state.glance = nextGlance(glanceAt(state.glance, t), state.base, t, state.rng, cues(bot, state, eyes), eyes);
          state.report.glances.push(state.glance.what);
          if (state.report.glances.length > 50) state.report.glances.shift();
        }
        state.presented = glanceAt(state.glance, t);
        state.mode = "round";
        return;
      }
    } else {
      state.stillSince = null;
    }
    // Neither: back to the asked look, then the packets go as they are.
    state.glance = null;
    state.base = null;
    if (!state.presented) {
      state.mode = "exact";
      return;
    }
    const back = easeToward(state.presented, intended, BACK_GAIN, BACK_MAX, BACK_GAIN, BACK_MAX);
    if (rotationGap(back, intended) <= BACK_DONE) {
      // The last step lands on the asked look itself; once the server has it the packets go as they are.
      state.mode = "back";
      state.presented = state.server && rotationGap(state.server, intended) < 1e-4 ? null : { ...intended };
      return;
    }
    state.presented = back;
    state.mode = "back";
  };
  return true;
}
