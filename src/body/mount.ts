// mount1 (docs/phases/mount1.md), the owner's word of 2026-12-11 (translated): "a wholly new skill, to mount something, a
// horse or a boat ... an important skill for Minecraft, since often one only has to look at something and then mount it,
// minecarts too." The case behind it, the same day's game (runs/2026-12-11_agent_Toby.jsonl, 16642 s): the owner
// sat in the boat the bot had given them and wrote "I'm in the boat, get in" (said in German); the chat model, with no
// order to get in, gave follow, and the bot walked 136 blocks along the shore beside the boat.
// Until now the body sat only in a boat it had set down itself (boatDrop.ts the descent, boatWater.ts the crossing), each
// steering it as the game's client does. Here the plain thing a player does at something that stands there: walk up to
// it, look at it, click it with the empty hand (mc.mount), and the sneak key to get off again (mc.dismount). The round:
// - The click and the game's answer. The server seats the player and names it among the vehicle's passengers; nothing else
//   says a click worked, and nothing says why it did not (a full boat, a young animal, one that needs a saddle), so no
//   answer within MOUNT_MS is "failed", with what was clicked and what was held.
// - A seat is a state the library does not keep up. Its physics stop at the mount: no tick, no position and no look sent,
//   and a look that is not forced never resolves. And it never learns that the game took the bot off again (seat1's
//   finding, for the bot itself: the passengers' packet without the bot is not read). So while the bot sits, a ticker
//   here does a passenger's part of the game's client: the bot where its vehicle is, its look sent each tick, a look asked
//   for set at once; and the passengers' packet without the bot, or the vehicle gone, ends the ride (mountKnobs.follow).
// - The bot rides along. It does not steer (a round of its own): in a boat's first seat and on a saddled animal the game
//   leaves the moving to the rider's client, so such a vehicle stays where it is while the bot sits on it; a second seat,
//   a rail and an animal that walks by itself carry it.
//   mount2 (docs/phases/mount2.md, steer.ts) is that round: from a boat's first seat on water and from a saddled horse
//   mc.goTo moves the vehicle (steerOf here says which seat that is; mountKnobs.steer off is this round's line).
// - Seated, the body cannot walk: whatever walks would hang (no physics tick). So a reaction of the reflexes, and every
//   call of a program but the ones that need no step (SEATED_CALLS), get out first (mountKnobs.offFirst). And as in the
//   body's own boat on the water (7m), no reaction but the ones that save its life begins while it sits, until a mob has
//   hit it (SEAT_HIT_MS): from then the reflexes are as on foot, and the first of them gets out (mountKnobs.quiet).
// - A sneak pressed by anything else (the lava guard's at an edge, a reflex's) is the dismount key while seated: held back,
//   as boatDrop.ts guardSneak does for the body's own ride.
// mount4 (docs/phases/mount4.md), the owner in a game of 2026-12-14 (translated): "taming works, but it cannot move the
// horse? I had also given it a saddle, but it does not put it on." mount2 rides a saddled horse; nothing put a saddle on.
// What the game does (1.21.11): a click with a saddle in the main hand on a horse that is tame, grown,
// not ridden and bare puts it on and takes one from the hand; on one that is not tame the same click only makes it rear;
// a sneaking click on a tame one opens its inventory. So mc.mount, with a saddle carried, clicks such an animal with the
// saddle first and with the empty hand then (saddleFirst the decision, putSaddleOn the click; mountKnobs.saddle off is
// the line before). Already on it bare: off, the saddle on, on again. A saddle is never taken off again here.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { RIDER_DY, boatCount, breakAndPickUp, isBoatEntity, stateOf } from "./boatDrop";
import { boatMedium } from "./boatPhysics";
import { waterBoatWorld } from "./boatWater";
import { sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { holdIdle } from "./holds";
import { goTo, roundPos } from "./nav";
import { inSightOnly, perceivedNearbyEntities, perceptionOf } from "./perception";
import { entityInReach } from "./vanilla";

export const mountKnobs = {
  /** Off: the seat as the library leaves it: the bot's own place stays where it got in, no look is sent, a look not forced hangs. */
  follow: true,
  /** Off: a reaction and a call that walks begin seated (the line: they stand until their limit). */
  offFirst: true,
  /** Off: the reflexes begin every reaction while the bot sits, as on foot. */
  quiet: true,
  /** mount2. Off: mount1's line: in a first seat nothing steers, and mc.goTo gets off first and walks. */
  steer: true,
  /** mount4. Off: a saddle the bot carries stays carried: mc.mount clicks with the empty hand only. */
  saddle: true
};

/** How long the game has to seat the bot after the click, and to let it off after the sneak key. */
export const MOUNT_MS = 2500;
/** A mob's hit this long ago still counts while seated: the reflexes are as on foot. */
export const SEAT_HIT_MS = 5000;
/** How far mc.mount looks for what it was told by name. */
export const MOUNT_RANGE = 32;
/** A seat the body did not ask for itself (another module's click) is the ticker's only after this long. */
const SETTLE_MS = 400;
const IDLE_HOLD = "seated in or on something";
const TICK_MS = 50;

/**
 * The calls of a program that need no step and are answered in the seat; every other call gets out first. The looks are
 * synchronous and never walk.
 */
export const SEATED_CALLS: ReadonlySet<string> = new Set([
  "observe",
  "inventory",
  "findBlocks",
  "blockAt",
  "nearbyEntities",
  "recipes",
  "toolsFor",
  "nearestLand",
  "wait",
  "eat",
  "equip",
  "wearArmor",
  "chat",
  "whisper",
  "mount",
  "dismount"
]);

export interface MountOptions {
  /** How far a vehicle told by name may be (default 32). */
  maxDistance?: number;
  /** A player: what they ride is taken first where it is what the name says (their boat for "boat"), whatever else is nearer. */
  with?: string;
}

export interface MountResult {
  /** What the bot sits in or on now: the entity's name ("oak_boat", "minecart", "horse"). */
  riding: string;
  id: number;
  /** The other riders, by name, in the order of their seats. */
  with: string[];
  /** The bot has the first seat (the one that steers: mount2, steerOf). */
  first: boolean;
  text: string;
}

export interface DismountResult {
  /** What the bot got out of or off; null when it rode nothing. */
  left: string | null;
  position: Vec3Like;
  /** follow1d, with `take`: the boat was broken and its item picked up. */
  took?: boolean;
  /** follow1d, with `take`: what became of the boat, in words. */
  text?: string;
}

export interface DismountOptions {
  /**
   * follow1d (docs/phases/follow1.md section 8; the owner's question of 2026-12-14, whether the bot can gather its boat
   * again by itself after it got out): out of a boat or raft that nobody else sits in, the boat is broken by hand and its
   * item picked up, as the body does with its own boats (boatDrop.ts breakAndPickUp). A boat with someone in it, a
   * minecart and an animal are left as they are.
   */
  take?: boolean;
}

/** follow1d (pure): whether the vehicle the bot just left is taken along: a boat or raft, still there, nobody in it. */
export function takesBoat(c: { take: boolean; boat: boolean; there: boolean; others: number }): boolean {
  return c.take && c.boat && c.there && c.others === 0;
}

/** What the model is told of the seat (observe.ts `riding`). */
export interface RidingInfo {
  vehicle: string;
  id: number;
  with: string[];
  first: boolean;
  /** mount2: what mc.goTo does with it from the first seat: rows a boat that is afloat, rides a saddled horse. */
  steer?: Steer;
}

/** mount2: how the bot moves what it sits in the first seat of. */
export type Steer = "row" | "ride";

/**
 * mount2: the animals a rider's client moves once they carry a saddle. The round's server test rode a horse; a donkey and
 * a mule are ridden by the same rule in the game (not tried). The undead horses, a camel, a pig and a strider are not here.
 */
export const RIDDEN_KIN: ReadonlySet<string> = new Set(["horse", "donkey", "mule"]);

/** mount2: whether an animal carries a saddle, as the client is told (its equipment; the round's server test read it there). */
export function saddled(entity: Entity): boolean {
  return ((entity as unknown as { equipment?: Array<{ name?: string } | null | undefined> }).equipment ?? []).some((item) => item?.name === "saddle");
}

/** mount4: a horse's flag for tame in its "flags" byte (1.21.11). */
const TAME_FLAG = 0x02;

/** mount4: the value an entity's metadata has under `key`, by the name the game's data gives the entry (never by a number written here). */
function metadataOf(bot: Bot, entity: Entity, key: string): unknown {
  const keys = (bot.registry.entitiesByName[entity.name ?? ""] as unknown as { metadataKeys?: string[] } | undefined)?.metadataKeys;
  const index = keys ? keys.indexOf(key) : -1;
  return index < 0 ? undefined : (entity.metadata as unknown[] | undefined)?.[index];
}

/** mount4 (pure): tame by the flags byte. The server sends an entry only where it is not the default, and the default is 0: a value never told is not tame. */
export function tameFlag(flags: unknown): boolean {
  return typeof flags === "number" && (flags & TAME_FLAG) !== 0;
}

/** mount4: whether a horse, donkey or mule is tame, as the client is told. */
export function tameOf(bot: Bot, entity: Entity): boolean {
  return tameFlag(metadataOf(bot, entity, "flags"));
}

export interface SaddleCase {
  /** The entity's name. */
  name: string;
  tame: boolean;
  /** Not grown: the game puts no saddle on it. */
  baby: boolean;
  /** It carries a saddle already. */
  saddled: boolean;
  /** Riders other than the bot itself: a ridden horse takes no saddle by a click. */
  others: number;
  /** Saddles in the bot's inventory. */
  carried: number;
}

/**
 * mount4: whether mc.mount puts a saddle on first (pure): a horse or its kin that is tame, grown, bare and ridden by
 * nobody else, with a saddle carried. Anything else is clicked with the empty hand as before; one that is not tame would
 * only rear at the saddle.
 */
export function saddleFirst(c: SaddleCase): boolean {
  return mountKnobs.saddle && RIDDEN_KIN.has(c.name) && c.tame && !c.baby && !c.saddled && c.others === 0 && c.carried > 0;
}

const carriedSaddle = (bot: Bot) => bot.inventory.items().find((item) => item.name === "saddle") ?? null;

/** mount4: saddleFirst for an entity as the bot sees it now. */
function saddleFirstNow(bot: Bot, entity: Entity): boolean {
  const name = entity.name ?? "";
  if (!RIDDEN_KIN.has(name)) return false;
  const others = (seatState(entity).passengers ?? []).filter((r) => r && r !== bot.entity).length;
  return saddleFirst({ name, tame: tameOf(bot, entity), baby: metadataOf(bot, entity, "baby") === true, saddled: saddled(entity), others, carried: carriedSaddle(bot) ? 1 : 0 });
}

/**
 * mount2: what the first rider's client moves (pure): a boat or raft that is afloat is rowed, a saddled horse (or its kin)
 * ridden. A second seat, a boat on land, a bare animal and everything else move by themselves or not at all.
 */
export function steerKind(name: string, first: boolean, saddle: boolean, afloat: boolean): Steer | null {
  if (!first) return null;
  if (BOAT.test(name)) return afloat ? "row" : null;
  if (RIDDEN_KIN.has(name)) return saddle ? "ride" : null;
  return null;
}

/** mount2: how mc.goTo moves what the bot sits in now, or null: it gets off first and walks (mountKnobs.steer). */
export function steerOf(bot: Bot): Steer | null {
  if (!mountKnobs.steer || !seatedNow(bot)) return null;
  const vehicle = vehicleOf(bot);
  if (!vehicle?.position) return null;
  const riders = (seatState(vehicle).passengers ?? []).filter((r) => r);
  const first = riders.length === 0 || riders[0] === bot.entity;
  const name = vehicle.name ?? "";
  let afloat = false;
  if (first && BOAT.test(name)) {
    try {
      afloat = boatMedium(waterBoatWorld(bot), vehicle.position.x, vehicle.position.y, vehicle.position.z)?.status === "in_water";
    } catch {
      afloat = false;
    }
  }
  return steerKind(name, first, saddled(vehicle), afloat);
}

interface Seated {
  passengers?: Entity[];
  vehicle?: Entity | null;
}
const seatState = (entity: Entity): Seated => entity as unknown as Seated;

/** What mineflayer has the bot riding (not in its typings). */
export function vehicleOf(bot: Bot): Entity | null {
  return (bot as unknown as { vehicle?: Entity | null }).vehicle ?? null;
}

interface Seat {
  timer: ReturnType<typeof setInterval> | null;
  /** When the game seated the bot. */
  since: number;
  /** mc.mount's own click (the seat is the ticker's at once). */
  claimed: boolean;
  /** Between the sneak released for the click and the seat: no sneak goes out. */
  boarding: boolean;
  /** The body's own way out is under way: its sneak goes through. */
  leaving: boolean;
  /** What the ticker has the bot on (its name), for the word of an end nobody asked for. */
  on: string | null;
  say: ((detail: string) => void) | null;
}
const seats = new WeakMap<Bot, Seat>();
function seatOf(bot: Bot): Seat {
  let s = seats.get(bot);
  if (!s) {
    s = { timer: null, since: 0, claimed: false, boarding: false, leaving: false, on: null, say: null };
    seats.set(bot, s);
  }
  return s;
}

/**
 * Whether the bot sits in or on something as a passenger: the game has it on a vehicle and no ride of the body's own
 * steers it (boatDrop.ts, boatWater.ts: `riding`). A seat another module clicked itself counts once it has settled.
 */
export function seatedNow(bot: Bot, now = Date.now()): boolean {
  if (!vehicleOf(bot)) return false;
  if (stateOf(bot).riding) return false;
  const s = seatOf(bot);
  return s.claimed || now - s.since >= SETTLE_MS;
}

/** The seat for the model, or null. */
export function ridingOf(bot: Bot): RidingInfo | null {
  if (!seatedNow(bot)) return null;
  const vehicle = vehicleOf(bot);
  if (!vehicle) return null;
  const riders = (seatState(vehicle).passengers ?? []).filter((r) => r);
  const first = riders.length === 0 || riders[0] === bot.entity;
  const steer = steerOf(bot);
  return { vehicle: vehicle.name ?? "entity", id: vehicle.id, with: riders.filter((r) => r !== bot.entity).map(riderName), first, ...(steer ? { steer } : {}) };
}

const riderName = (rider: Entity): string => (rider.type === "player" ? (rider.username ?? "a player") : (rider.name ?? "a mob"));

/** The seat as one line for the model (pure; model-facing text). */
export function ridingLine(r: RidingInfo): string {
  const company = r.with.length > 0 ? ` with ${r.with.join(" and ")}` : "";
  const steering = !r.first
    ? `${r.with[0] ?? "another rider"} has its first seat; you ride along`
    : r.steer === "row"
      ? "you have its first seat: mc.goTo(place) rows it there over the water, and you stay in it"
      : r.steer === "ride"
        ? "you have its first seat and it is saddled: mc.goTo(place) rides it there, and you stay on it"
        : mountKnobs.saddle && RIDDEN_KIN.has(r.vehicle)
          ? // mount4: why it is not steered, and what mends it.
            `you have its first seat and cannot steer: it carries no saddle and moves only by itself (mc.mount(${r.id}) puts a saddle you carry on it once it is tame)`
          : "you have its first seat and cannot steer: it moves only by itself";
  return `Riding: ${r.vehicle} (entity ${r.id})${company}; ${steering}. mc.dismount() gets off; so does every action but ${r.steer ? "goTo, " : ""}wait, eat, equip and chat.`;
}

/** The seat in a chat turn's facts (pure; model-facing text). */
export function ridingFact(r: RidingInfo): string {
  const company = r.with.length > 0 ? ` with ${r.with.join(" and ")}` : "";
  // mount4: a bare horse says what it lacks.
  const bare = mountKnobs.saddle && RIDDEN_KIN.has(r.vehicle) ? "; it carries no saddle, so nobody steers it (you cannot)" : "; nobody steers it (you cannot)";
  const seat = !r.first ? `; ${r.with[0] ?? "another rider"} has the first seat` : r.steer === "row" ? "; you have the first seat and row it where you go" : r.steer === "ride" ? "; it is saddled and you ride it where you go" : bare;
  return `you sit in or on the ${r.vehicle} (entity ${r.id})${company}${seat}`;
}

const BOAT = /(_boat|_raft)$/;

/**
 * Whether an entity of `name` is what the model's `word` stands for (pure): "boat" any boat or raft, "minecart" the plain
 * one (the ones with a chest, furnace, hopper or TNT seat nobody), any other word the entity's own name, with "*" as a
 * wildcard.
 */
export function vehicleMatches(word: string, name: string): boolean {
  const w = word.trim().toLowerCase().replace(/^minecraft:/, "");
  if (w === "") return false;
  if (w === "boat" || w === "raft") return BOAT.test(name);
  if (w.includes("*")) return new RegExp(`^${w.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`).test(name);
  return name === w;
}

/** How many riders a vehicle of `name` looks full with to a player (pure): the game decides, this only orders the choice. */
export function seatsOf(name: string): number {
  if (BOAT.test(name)) return /chest/.test(name) ? 1 : 2;
  return name === "camel" || name === "camel_husk" ? 2 : 1;
}

export interface VehicleSeen {
  id: number;
  name: string;
  distance: number;
  riders: number;
}

/**
 * Which of the vehicles seen the bot gets into for `word` (pure): one with a seat that looks free before a full one, a
 * boat without a chest before one with, then the nearest. Null when none matches.
 */
export function pickVehicle(word: string, seen: readonly VehicleSeen[]): VehicleSeen | null {
  const fits = seen.filter((v) => vehicleMatches(word, v.name));
  if (fits.length === 0) return null;
  const rank = (v: VehicleSeen): number => (v.riders >= seatsOf(v.name) ? 2 : 0) + (/chest/.test(v.name) ? 1 : 0);
  return [...fits].sort((a, b) => rank(a) - rank(b) || a.distance - b.distance)[0];
}

/**
 * Where a player's feet are on a vehicle (about; the game's attachment points): in a boat and a minecart the legs are
 * inside it (boatDrop.ts RIDER_DY, measured there for the boat), on an animal's back near nine tenths of its height less
 * the 0.6 a player sits in.
 */
export function bodySeat(vehicle: { name?: string; height?: number; position: Vec3 }): Vec3 {
  const name = vehicle.name ?? "";
  const dy = BOAT.test(name) || name.endsWith("minecart") ? RIDER_DY : (vehicle.height ?? 1) * 0.9 - 0.6;
  return vehicle.position.offset(0, dy, 0);
}

/**
 * Whether the reflexes begin nothing but what saves the body's life now (pure): seated, and no mob's hit in the last
 * SEAT_HIT_MS. `hitMsAgo`: how long ago a mob last hit the bot, or null.
 */
export function quietInSeat(seated: boolean, hitMsAgo: number | null): boolean {
  return mountKnobs.quiet && seated && (hitMsAgo === null || hitMsAgo > SEAT_HIT_MS);
}

function write(bot: Bot, name: string, params: Record<string, unknown>): void {
  (bot._client as unknown as { write(name: string, params: unknown): void }).write(name, params);
}

const NO_KEYS = { forward: false, backward: false, left: false, right: false, jump: false, shift: false, sprint: false };

/** One tick of a passenger, as the game's client does it: the body on its vehicle, its look sent. */
function seatTick(bot: Bot): void {
  // A ride of the body's own (boatDrop.ts, boatWater.ts) clears the vehicle itself when it is over: the ticker ends with it.
  if (!vehicleOf(bot)) return stopTicker(bot);
  if (!mountKnobs.follow || !seatedNow(bot)) return;
  const vehicle = vehicleOf(bot);
  const me = bot.entity;
  if (!vehicle?.position || !me?.position) return;
  const at = bodySeat(vehicle);
  me.position.set(at.x, at.y, at.z);
  me.velocity.set(0, 0, 0);
  me.onGround = false;
  // What the physics last read where the bot got in (afloat, in a web) is not the seat's.
  const flags = me as unknown as { isInWater?: boolean; isInLava?: boolean; isInWeb?: boolean };
  flags.isInWater = false;
  flags.isInLava = false;
  flags.isInWeb = false;
  if ((bot._client as unknown as { state?: string }).state !== "play") return;
  try {
    write(bot, "look", { yaw: ((Math.PI - me.yaw) * 180) / Math.PI, pitch: (-me.pitch * 180) / Math.PI, onGround: false, flags: { onGround: false, hasHorizontalCollision: false } });
  } catch {
    // a connection that is closing
  }
}

function startTicker(bot: Bot): void {
  const s = seatOf(bot);
  s.on = vehicleOf(bot)?.name ?? s.on;
  if (s.timer) return;
  s.since = Date.now();
  // The waiting's routines (the night shelter, the wander) and the chores between programs leave a seated body alone (holds.ts).
  holdIdle(bot, IDLE_HOLD, true);
  s.timer = setInterval(() => seatTick(bot), TICK_MS);
  s.timer.unref?.();
}

function stopTicker(bot: Bot): void {
  const s = seatOf(bot);
  if (s.timer) clearInterval(s.timer);
  holdIdle(bot, IDLE_HOLD, false);
  s.timer = null;
  s.claimed = false;
  s.boarding = false;
  s.leaving = false;
  s.on = null;
}

/** The library's own state of the bot's ride, cleared (it keeps the vehicle when the game takes the bot off). mount2: a ride the body steers clears it itself (horseRide.ts). */
export function clearRide(bot: Bot): Entity | null {
  const vehicle = vehicleOf(bot);
  if (vehicle) {
    const riders = seatState(vehicle).passengers;
    const at = riders ? riders.indexOf(bot.entity) : -1;
    if (riders && at >= 0) riders.splice(at, 1);
  }
  if (bot.entity) seatState(bot.entity).vehicle = null;
  (bot as unknown as { vehicle: Entity | null }).vehicle = null;
  stopTicker(bot);
  return vehicle;
}

const watched = new WeakSet<Bot>();

/**
 * The bot's own seat kept up (called once, when the body is made): the ticker while it sits, the ride's end when the game
 * takes it off, a look set at once and no sneak from anything else while seated. `say`: an end the body did not ask for,
 * for the events.
 */
export function watchSeat(bot: Bot, say?: (detail: string) => void): void {
  const s = seatOf(bot);
  if (say) s.say = say;
  if (watched.has(bot)) return;
  watched.add(bot);
  const emitter = bot as unknown as { on(event: string, listener: (...args: unknown[]) => void): void };
  emitter.on("mount", () => startTicker(bot));
  emitter.on("dismount", () => {
    // The library's own end of a ride (the vehicle is gone; it has cleared its state): the same as the game's packet below.
    const was = s.timer !== null && !s.leaving && !stateOf(bot).riding ? s.on : null;
    stopTicker(bot);
    if (was) s.say?.(`off the ${was}: it is gone`);
  });
  // After mineflayer's own handler: it reads the passengers a packet names, never that the bot is named no longer.
  bot._client.on("set_passengers", (packet: { entityId: number; passengers: number[] }) => {
    const vehicle = vehicleOf(bot);
    if (!vehicle || !bot.entity || vehicle.id !== packet.entityId || (packet.passengers ?? []).includes(bot.entity.id)) return;
    // A ride of the body's own (boatDrop.ts, boatWater.ts) ends itself.
    if (stateOf(bot).riding) return;
    const asked = s.leaving;
    const name = vehicle.name ?? "vehicle";
    clearRide(bot);
    if (!asked) s.say?.(`off the ${name}: the game took you off it (thrown off, pushed out, or it went under)`);
  });
  for (const event of ["death", "end"]) {
    emitter.on(event, () => {
      if (vehicleOf(bot) && !stateOf(bot).riding) clearRide(bot);
      else stopTicker(bot);
    });
  }
  // A look asked for while seated is set at once: the library turns a look over its physics ticks, and there are none.
  const look = bot.look.bind(bot);
  bot.look = (yaw: number, pitch: number, force?: boolean): Promise<void> => look(yaw, pitch, mountKnobs.follow && seatedNow(bot) ? true : force);
  // The sneak key is the way off: nothing but the body's own way out presses it while seated or getting in.
  const press = bot.setControlState.bind(bot);
  bot.setControlState = ((control: Parameters<Bot["setControlState"]>[0], state: boolean) => {
    if (control === "sneak" && state && !s.leaving && (s.boarding || seatedNow(bot))) return;
    press(control, state);
  }) as Bot["setControlState"];
}

/** The vehicle mc.mount means by `target`: an entity's id, a player's name (what that player rides), or a kind's word. */
function findVehicle(bot: Bot, target: number | string, maxDistance: number, withPlayer?: string): Entity {
  if (typeof target === "number") {
    const entity = bot.entities[target];
    if (!entity?.position || entity === bot.entity) throw new ActionError("not_found", `no entity ${target} in view (ids are of mc.nearbyEntities)`);
    return entity;
  }
  const word = target.trim();
  const player = Object.values(bot.players).find((p) => p.username.toLowerCase() === word.toLowerCase());
  if (player && player.username !== bot.username) {
    const ridden = player.entity ? seatState(player.entity).vehicle : null;
    if (!player.entity) throw new ActionError("not_found", `${player.username} is not in view`);
    if (!ridden?.position) throw new ActionError("not_found", `${player.username} rides nothing now: name what to get into or onto ("boat", "minecart", "horse", an entity id)`);
    return ridden;
  }
  // The owner's "get in" comes as "boat" from the chat model (mount1's series: 6 of 6 answers): their boat, not a nearer one.
  const mate = withPlayer ? Object.values(bot.players).find((p) => p.username.toLowerCase() === withPlayer.toLowerCase()) : undefined;
  const theirs = mate?.entity && mate.username !== bot.username ? seatState(mate.entity).vehicle : null;
  if (theirs?.position && vehicleMatches(word, theirs.name ?? "")) return theirs;
  const near = inSightOnly(perceptionOf(bot)) ? perceivedNearbyEntities(bot, { maxDistance }) : null;
  const inView = near ? new Set(near.map((e) => e.id)) : null;
  const me = bot.entity.position;
  const seen: VehicleSeen[] = Object.values(bot.entities)
    .filter((e) => e !== bot.entity && e.position && e.name && e.position.distanceTo(me) <= maxDistance && (!inView || inView.has(e.id)))
    .map((e) => ({ id: e.id, name: e.name as string, distance: e.position.distanceTo(me), riders: (seatState(e).passengers ?? []).filter((r) => r).length }));
  const pick = pickVehicle(word, seen);
  if (!pick) {
    const kinds = [...new Set(seen.filter((v) => BOAT.test(v.name) || /minecart|horse|donkey|mule|camel|pig|strider|llama/.test(v.name)).map((v) => v.name))].slice(0, 8);
    throw new ActionError("not_found", `no ${word} ${inView ? "in sight" : "in view"} within ${maxDistance} blocks${kinds.length > 0 ? `; there: ${kinds.join(", ")}` : ""}`);
  }
  return bot.entities[pick.id];
}

async function walkUpTo(ctx: ActionContext, vehicle: Entity, until: number): Promise<Vec3> {
  const { bot } = ctx;
  const what = vehicle.name ?? "entity";
  for (let walks = 0; walks < 6; walks++) {
    throwIfAborted(ctx);
    if (!bot.entities[vehicle.id]) throw new ActionError("not_found", `the ${what} #${vehicle.id} is gone`);
    const reach = entityInReach(bot, vehicle);
    if (reach.ok) return reach.point;
    if (Date.now() > until) break;
    const p = vehicle.position;
    await goTo(ctx, { x: p.x, y: p.y, z: p.z }, { range: 2, timeoutMs: Math.min(60000, Math.max(5000, until - Date.now())) }).catch((error: unknown) => {
      if (error instanceof ActionError && error.code === "aborted") throw error;
    });
  }
  const reach = entityInReach(bot, vehicle);
  if (!reach.ok) throw new ActionError("unreachable", `cannot get within reach of the ${what} #${vehicle.id}: ${reach.why}`);
  return reach.point;
}

/** The main hand empty, as a player clicks an animal to get on: a free hotbar slot, else the item put away. */
async function emptyHand(ctx: ActionContext): Promise<void> {
  const { bot } = ctx;
  if (!bot.heldItem) return;
  for (let slot = 0; slot < 9; slot++) {
    if (!bot.inventory.slots[36 + slot]) {
      bot.setQuickBarSlot(slot);
      return;
    }
  }
  await bot.unequip("hand").catch(() => undefined);
}

/**
 * mount4: the saddle the bot carries put on `vehicle`, as a player does: the saddle in the main hand, a look at the animal,
 * a click (interact at, then interact; no sneak, which would open its inventory), and the animal's equipment awaited as
 * the client is told it. Returns the words for the result: put on, or why not. The caller holds the hand and keeps sneak out.
 */
async function putSaddleOn(ctx: ActionContext, vehicle: Entity, point: Vec3): Promise<{ on: boolean; text: string }> {
  const { bot } = ctx;
  const item = carriedSaddle(bot);
  if (!item) return { on: false, text: "no saddle carried" };
  try {
    await bot.equip(item, "hand");
  } catch (error) {
    return { on: false, text: `your saddle did not come into the hand (${error instanceof Error ? error.message : String(error)})` };
  }
  throwIfAborted(ctx);
  if (bot.getControlState("sneak")) bot.setControlState("sneak", false);
  await bot.lookAt(point, true);
  await sleep(ctx, 60);
  const rel = point.minus(vehicle.position);
  write(bot, "use_entity", { target: vehicle.id, mouse: 2, x: rel.x, y: rel.y, z: rel.z, hand: 0, sneaking: false });
  write(bot, "use_entity", { target: vehicle.id, mouse: 0, hand: 0, sneaking: false });
  const on = (await waitFor(ctx, () => saddled(vehicle), MOUNT_MS, 25)) === true;
  return on ? { on, text: "put your saddle on it" } : { on, text: "your saddle did not go on it (the game gave the click no answer)" };
}

/**
 * Into or onto `target` as a player gets on: a walk within reach and sight of it, a look at it, a click with the empty
 * hand (interact at, then interact), and the game's answer awaited. Already on it: nothing; on something else: off that first.
 * mount4: a tame bare horse (or its kin) gets the saddle the bot carries first (saddleFirst), also when the bot sits on it
 * already: off, the saddle on, on again.
 */
export async function mount(ctx: ActionContext, target: number | string, options: MountOptions = {}): Promise<MountResult> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  if ((typeof target !== "number" || !Number.isFinite(target)) && (typeof target !== "string" || target.trim() === "")) {
    throw new ActionError("invalid_argument", `mount needs what to get into or onto: an entity id of mc.nearbyEntities, a name ("boat", "minecart", "horse"), or a player's name (what that player rides); got ${JSON.stringify(target)}`);
  }
  const maxDistance = Math.min(128, Math.max(2, typeof options.maxDistance === "number" && Number.isFinite(options.maxDistance) ? options.maxDistance : MOUNT_RANGE));
  const vehicle = findVehicle(bot, target, maxDistance, typeof options.with === "string" ? options.with : undefined);
  const what = vehicle.name ?? "entity";
  const now = vehicleOf(bot);
  if (now && now.id === vehicle.id && !saddleFirstNow(bot, vehicle)) return resultOf(bot, vehicle, `already on the ${what}`);
  if (now) await dismount(ctx);
  const s = seatOf(bot);
  let point = await walkUpTo(ctx, vehicle, Date.now() + 60000);
  return ctx.hand.run(async () => {
    s.boarding = true;
    // mount4: what the saddle's click came to, for the result and for a mount that fails after it.
    let saddle: { on: boolean; text: string } | null = null;
    try {
      if (saddleFirstNow(bot, vehicle)) {
        saddle = await putSaddleOn(ctx, vehicle, point);
        // The animal may have stepped meanwhile: the mount's click at where it is now.
        const reach = entityInReach(bot, vehicle);
        if (reach.ok) point = reach.point;
      }
      // Into a boat or a cart a player gets with anything in the hand; an animal is clicked with the empty hand.
      if (!BOAT.test(what) && !what.endsWith("minecart")) await emptyHand(ctx);
      if (bot.getControlState("sneak")) bot.setControlState("sneak", false);
      await bot.lookAt(point, true);
      await sleep(ctx, 60);
      const seated = new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => {
          bot._client.removeListener("set_passengers", onPassengers);
          resolve(false);
        }, MOUNT_MS);
        const onPassengers = (packet: { entityId: number; passengers: number[] }): void => {
          if (packet.entityId !== vehicle.id || !packet.passengers.includes(bot.entity.id)) return;
          clearTimeout(timer);
          bot._client.removeListener("set_passengers", onPassengers);
          resolve(true);
        };
        bot._client.on("set_passengers", onPassengers);
      });
      s.claimed = true;
      const rel = point.minus(vehicle.position);
      write(bot, "use_entity", { target: vehicle.id, mouse: 2, x: rel.x, y: rel.y, z: rel.z, hand: 0, sneaking: false });
      write(bot, "use_entity", { target: vehicle.id, mouse: 0, hand: 0, sneaking: false });
      if (!(await seated)) {
        s.claimed = false;
        const riders = (seatState(vehicle).passengers ?? []).filter((r) => r).map(riderName);
        throw new ActionError(
          "failed",
          `the click on the ${what} #${vehicle.id} seated you nowhere (held: ${bot.heldItem?.name ?? "nothing"}${riders.length > 0 ? `; on it: ${riders.join(", ")}` : ""}${saddle ? `; before it, ${saddle.text}` : ""}): it is full, too young, needs a saddle, or is nothing to ride`,
          { vehicle: what, id: vehicle.id }
        );
      }
    } finally {
      s.boarding = false;
    }
    startTicker(bot);
    seatTick(bot);
    return resultOf(bot, vehicle, saddle ? `${saddle.text}; on the ${what}` : `on the ${what}`);
  });
}

function resultOf(bot: Bot, vehicle: Entity, text: string): MountResult {
  const riders = (seatState(vehicle).passengers ?? []).filter((r) => r);
  const others = riders.filter((r) => r !== bot.entity).map(riderName);
  const first = riders.length === 0 || riders[0] === bot.entity;
  const steer = steerOf(bot);
  const seat = !first ? "you ride along" : steer === "row" ? "in its first seat: mc.goTo rows it over the water" : steer === "ride" ? "in its first seat, and it is saddled: mc.goTo rides it" : "in its first seat: you cannot steer, it moves only by itself";
  return {
    riding: vehicle.name ?? "entity",
    id: vehicle.id,
    with: others,
    first,
    text: `${text}${others.length > 0 ? ` with ${others.join(" and ")}` : ""}; ${seat}`
  };
}

/**
 * Off what the bot rides: the sneak key, as a player gets off; the game puts the player beside the vehicle and sends its
 * place, which starts the library's physics again. Rides nothing: nothing happens.
 */
export async function dismount(ctx: ActionContext, options: DismountOptions = {}): Promise<DismountResult> {
  const { bot } = ctx;
  const vehicle = vehicleOf(bot);
  if (!vehicle) return { left: null, position: roundPos(bot.entity.position) };
  const what = vehicle.name ?? "vehicle";
  const s = seatOf(bot);
  const out = new Promise<boolean>((resolve) => {
    const finish = (ok: boolean): void => {
      clearTimeout(timer);
      bot._client.removeListener("set_passengers", onPassengers);
      bot.removeListener("forcedMove", onForced);
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), MOUNT_MS);
    const onPassengers = (packet: { entityId: number; passengers: number[] }): void => {
      if (packet.entityId === vehicle.id && !packet.passengers.includes(bot.entity.id)) finish(true);
    };
    const onForced = (): void => finish(true);
    bot._client.on("set_passengers", onPassengers);
    bot.on("forcedMove", onForced);
  });
  s.leaving = true;
  let ok = false;
  try {
    write(bot, "player_input", { inputs: { ...NO_KEYS, shift: true } });
    ok = await out;
  } finally {
    // The key let go again, unless something of the body holds sneak by its own state.
    if (!bot.getControlState("sneak")) {
      try {
        write(bot, "player_input", { inputs: { ...NO_KEYS } });
      } catch {
        // a connection that is closing
      }
    }
    if (ok) clearRide(bot);
    s.leaving = false;
  }
  if (!ok) throw new ActionError("failed", `the game did not let you off the ${what} #${vehicle.id}`);
  // Its place beside the vehicle has come (or comes with the next packet): on its feet before anything walks.
  await waitFor(ctx, () => bot.entity.onGround || (bot.entity as unknown as { isInWater?: boolean }).isInWater, 1500, 25).catch(() => null);
  if (!options.take) return { left: what, position: roundPos(bot.entity.position) };
  // follow1d: the boat taken along.
  const boat = isBoatEntity(vehicle);
  const others = (seatState(vehicle).passengers ?? []).filter((r) => r && r !== bot.entity).length;
  if (!takesBoat({ take: true, boat, there: !!bot.entities[vehicle.id], others })) {
    const text = !boat ? `the ${what} is left where it is` : others > 0 ? `the ${what} is left: someone sits in it` : `the ${what} is gone`;
    return { left: what, position: roundPos(bot.entity.position), took: false, text };
  }
  const took = await breakAndPickUp(ctx, vehicle, boatCount(bot) + 1);
  throwIfAborted(ctx);
  return { left: what, position: roundPos(bot.entity.position), took, text: took ? `took the ${what} along` : `the ${what} was not picked up` };
}

/**
 * mount1: off the seat before something that walks (`forWhat`: a reaction's name, a call). Returns what it got off, or null
 * when the bot sat on nothing; a way off that failed is said and the caller goes on.
 */
export async function getOutFirst(ctx: ActionContext, forWhat: string): Promise<string | null> {
  const { bot } = ctx;
  if (!mountKnobs.offFirst || !seatedNow(bot)) return null;
  const what = vehicleOf(bot)?.name ?? "vehicle";
  const s = seatOf(bot);
  try {
    await dismount(ctx);
    s.say?.(`off the ${what} first, for ${forWhat} (seated, the body cannot walk)`);
    return what;
  } catch (error) {
    if (error instanceof ActionError && error.code === "aborted") throw error;
    s.say?.(`still on the ${what} for ${forWhat}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/**
 * mount1: a program's calls with the seat's rule: the ones of SEATED_CALLS are answered where the bot sits, every other one
 * gets off first (api.ts). mount2: `stays`: a call the seat takes as it is now (mc.goTo in a seat the bot steers from).
 */
export function offSeatFirst<T extends object>(ctx: ActionContext, api: T, stays?: (name: string) => boolean): T {
  const out = { ...api } as Record<string, unknown>;
  for (const [name, fn] of Object.entries(api)) {
    if (SEATED_CALLS.has(name) || typeof fn !== "function") continue;
    const call = fn as (...args: unknown[]) => unknown;
    out[name] = async (...args: unknown[]): Promise<unknown> => {
      if (!stays?.(name)) await getOutFirst(ctx, `mc.${name}`);
      return call(...args);
    };
  }
  return out as T;
}
