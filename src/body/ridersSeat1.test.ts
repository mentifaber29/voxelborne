// Round seat1 (riders.ts, docs/phases/seat1.md): a rider that got out of its vehicle is its rider no longer. The fake bot
// here seats passengers as mineflayer's own set_passengers handler does (lib/plugins/entities.js, 4.39: the passengers a
// packet names are seated, one that is named no longer is never taken out), then the body's part runs after it.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { followVehicles, leftVehicle, riderPosition, ridersKnobs } from "./riders";

interface Fake {
  id: number;
  name: string;
  position: Vec3;
  height: number;
  passengers: Fake[];
  vehicle: Fake | null;
}

const entity = (id: number, name: string, x: number, z: number): Fake => ({ id, name, position: new Vec3(x, 64, z), height: name === "player" ? 1.8 : 0.5625, passengers: [], vehicle: null });

/** A bot of two emitters and its entities, with the library's handler registered first, as on a real bot. */
function fakeBot(entities: Fake[], self: Fake) {
  const client = new EventEmitter();
  const bot = Object.assign(new EventEmitter(), { _client: client, entities: Object.fromEntries(entities.map((e) => [e.id, e])) as Record<number, Fake>, entity: self });
  client.on("set_passengers", ({ entityId, passengers }: { entityId: number; passengers: number[] }) => {
    const vehicle = bot.entities[entityId] ?? null;
    for (const id of passengers) {
      const rider = bot.entities[id];
      if (!rider) continue;
      if (rider.vehicle) rider.vehicle.passengers.splice(rider.vehicle.passengers.indexOf(rider), 1);
      rider.vehicle = vehicle;
      if (vehicle) vehicle.passengers.push(rider);
    }
  });
  followVehicles(bot as unknown as Bot);
  return {
    bot,
    passengers: (vehicle: Fake, ids: number[]): boolean => client.emit("set_passengers", { entityId: vehicle.id, passengers: ids }),
    /** The vehicle at a new place, told as the library tells it. */
    moved: (vehicle: Fake, x: number, z: number): void => {
      vehicle.position.set(x, 64, z);
      bot.emit("entityMoved", vehicle);
    }
  };
}

afterEach(() => {
  ridersKnobs.leave = true;
});

test("seat1: a rider rides with its vehicle (6a); out of it, it stays where it walks, whatever the vehicle does after; with the knob off it is put back on it (the line)", () => {
  for (const leave of [true, false]) {
    ridersKnobs.leave = leave;
    const self = entity(1, "player", 0, 0);
    const owner = entity(2, "player", 10, 0);
    const boat = entity(3, "oak_boat", 10, 0);
    const f = fakeBot([self, owner, boat], self);
    f.passengers(boat, [owner.id]);
    f.moved(boat, 14, 2);
    assert.deepEqual(owner.position, riderPosition(boat as unknown as Entity), "in the boat: where the boat is");
    assert.equal(owner.vehicle, boat);
    // Out of the boat: the server names the boat's passengers anew, none. The owner walks 20 blocks off.
    f.passengers(boat, []);
    owner.position.set(34, 64, 2);
    f.moved(boat, 14.1, 2);
    if (leave) {
      assert.deepEqual([owner.position.x, owner.position.z], [34, 2], "out of the boat: where it walked");
      assert.equal(owner.vehicle, null);
      assert.deepEqual(boat.passengers, []);
    } else {
      assert.deepEqual([owner.position.x, owner.position.z], [14.1, 2], "the line: back on the boat with the boat's next packet");
    }
  }
});

test("seat1: of two riders one gets out: the other rides on; back in, it rides again", () => {
  const self = entity(1, "player", 0, 0);
  const a = entity(2, "player", 5, 0);
  const b = entity(4, "player", 5, 0);
  const boat = entity(3, "oak_boat", 5, 0);
  const f = fakeBot([self, a, b, boat], self);
  f.passengers(boat, [a.id, b.id]);
  f.passengers(boat, [b.id]);
  a.position.set(-8, 64, 0);
  f.moved(boat, 9, 0);
  assert.equal(a.position.x, -8);
  assert.equal(b.position.x, 9);
  assert.deepEqual(boat.passengers, [b]);
  f.passengers(boat, [b.id, a.id]);
  f.moved(boat, 11, 0);
  assert.equal(a.position.x, 11);
  assert.equal(b.position.x, 11);
});

test("seat1: the bot itself is not taken off its vehicle here (its own rides clear their state), and a vehicle nobody rides is left alone", () => {
  const self = entity(1, "player", 0, 0);
  const peer = entity(2, "player", 0, 0);
  const boat = entity(3, "oak_boat", 0, 0);
  boat.passengers.push(self, peer);
  self.vehicle = boat;
  peer.vehicle = boat;
  const left = leftVehicle(boat as unknown as Entity, [], self as unknown as Entity);
  assert.deepEqual(left, [peer]);
  assert.deepEqual(boat.passengers, [self]);
  assert.equal(self.vehicle, boat);
  assert.equal(peer.vehicle, null);
  assert.deepEqual(leftVehicle(entity(9, "minecart", 0, 0) as unknown as Entity, [], null), []);
});

test("seat1: a rider the list holds but that rides something else by now is not moved with the old vehicle", () => {
  const self = entity(1, "player", 0, 0);
  const rider = entity(2, "zombie", 3, 0);
  const chicken = entity(3, "chicken", 3, 0);
  const f = fakeBot([self, rider, chicken], self);
  f.passengers(chicken, [rider.id]);
  rider.vehicle = null;
  rider.position.set(20, 64, 0);
  f.moved(chicken, 4, 0);
  assert.equal(rider.position.x, 20);
});
