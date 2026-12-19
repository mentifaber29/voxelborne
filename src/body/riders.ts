// A mob that rides another (round 6a): the server sends no position for a passenger, only its vehicle's;
// the game's client puts the rider on its vehicle every frame. mineflayer does not, and kept a rider
// where it was first seen: in the probe (stairFight.itest.ts) a baby zombie on a chicken stayed 6
// blocks off at its spawn for the client while it rode up to the bot and hit it. A chicken jockey (a
// baby zombie on a chicken) that followed the bot down its stair from the surface would have been out
// of sight and out of every reflex's range, as in r1 R187 (18 hits, no reaction, "slain by
// Zombie"). Every rider is put on its vehicle as the vehicle moves, as a player sees it.
// seat1 (docs/phases/seat1.md; the owner's game of 2026-12-11, runs/2026-12-11_agent_Toby.jsonl): a rider that got
// out stayed a rider. The server names a vehicle's passengers anew each time they change (set_passengers, an empty list when
// the last one gets out); mineflayer's handler looks at the passengers that are named and never takes out one that is named no
// longer (for the bot itself boatDrop.ts getOut clears it by hand). So the owner, out of the boat the bot had given them, was
// put back on that boat with every packet of the empty boat: 21 and then 24 blocks off for minutes in the chat turn's facts
// while they stood beside the bot, and 4 cooked_porkchop thrown at the boat ("still lie 0.4 blocks from you"); "come" and
// "follow" read the same place. Now a passenger a vehicle's list names no longer is taken off it (ridersKnobs.leave), and only
// a rider whose own vehicle it is is moved with a vehicle.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";

/** How high a rider sits above its vehicle's feet, by the vehicle (about; the game's attachment points). */
const RIDE_HEIGHT: Record<string, number> = {
  chicken: 0.35,
  spider: 0.55,
  cave_spider: 0.4,
  strider: 1.15,
  hoglin: 1.2,
  zoglin: 1.2,
  skeleton_horse: 1.3,
  zombie_horse: 1.3,
  horse: 1.3,
  ravager: 1.85,
  camel: 1.9,
  minecart: 0.15,
  boat: 0.2
};

const following = new WeakSet<Bot>();

/** seat1: `leave`, on by default: a passenger its vehicle's list names no longer is its rider no longer. Off: the line. */
export const ridersKnobs = { leave: true };

/** What mineflayer keeps of a ride on an entity: its riders, and what it rides. */
interface Seated {
  passengers?: Entity[];
  vehicle?: unknown;
}
const seat = (entity: Entity): Seated => entity as unknown as Seated;

/**
 * seat1: the riders of `vehicle` that its new list of passengers (`listed`, entity ids) names no longer, taken out of its
 * passengers and off it. Not the bot itself: its own rides clear its state themselves (boatDrop.ts getOut). Returns them.
 */
export function leftVehicle(vehicle: Entity, listed: readonly number[], self: Entity | null): Entity[] {
  const riders = seat(vehicle).passengers;
  if (!riders || riders.length === 0) return [];
  const left = riders.filter((rider) => rider && rider !== self && !listed.includes(rider.id));
  for (const rider of left) {
    riders.splice(riders.indexOf(rider), 1);
    if (seat(rider).vehicle === vehicle) seat(rider).vehicle = null;
  }
  return left;
}

/** Where a rider of `vehicle` sits now. */
export function riderPosition(vehicle: Entity): Entity["position"] {
  const name = vehicle.name ?? "";
  const height = RIDE_HEIGHT[name] ?? (name.endsWith("_boat") || name.endsWith("_raft") ? 0.2 : name.endsWith("minecart") ? 0.15 : (vehicle.height ?? 1) * 0.6);
  return vehicle.position.offset(0, height, 0);
}

/** Puts every rider (not the bot itself) on its vehicle each time the vehicle moves. */
export function followVehicles(bot: Bot): void {
  if (following.has(bot)) return;
  following.add(bot);
  bot.on("entityMoved", (vehicle: Entity) => {
    const riders = seat(vehicle).passengers;
    if (!riders || riders.length === 0 || !vehicle.position) return;
    const at = riderPosition(vehicle);
    for (const rider of riders) {
      if (!rider || rider === bot.entity || !rider.position) continue;
      // seat1: only a rider whose own vehicle this is (one that got out is no rider, whatever the list still holds).
      if (ridersKnobs.leave && seat(rider).vehicle !== vehicle) continue;
      rider.position.set(at.x, at.y, at.z);
    }
  });
  // seat1: after mineflayer's own handler (registered with the bot), which has seated the passengers the packet names.
  bot._client.on("set_passengers", (packet: { entityId: number; passengers: number[] }) => {
    if (!ridersKnobs.leave) return;
    const vehicle = bot.entities[packet.entityId] as Entity | undefined;
    if (vehicle) leftVehicle(vehicle, packet.passengers ?? [], bot.entity ?? null);
  });
}
