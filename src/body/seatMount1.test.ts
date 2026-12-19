// mount1 (docs/phases/mount1.md): the seat's decisions without a server: what a word of the model stands for, which
// vehicle is taken, where the body sits, when the reflexes stay quiet, the lines for the model, and the seat kept up against
// a bot of two event emitters that seats and unseats as the library and the game do.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import {
  SEATED_CALLS,
  SEAT_HIT_MS,
  bodySeat,
  dismount,
  mountKnobs,
  offSeatFirst,
  pickVehicle,
  quietInSeat,
  ridingFact,
  ridingLine,
  ridingOf,
  seatedNow,
  seatsOf,
  vehicleMatches,
  vehicleOf,
  watchSeat
} from "./mount";
import { MC_NAMES } from "./program";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

test("what a word stands for: boat any boat or raft, minecart the plain one, any other the entity's own name, * a wildcard", () => {
  for (const name of ["oak_boat", "bamboo_raft", "dark_oak_chest_boat"]) assert.equal(vehicleMatches("boat", name), true, name);
  for (const name of ["minecart", "horse", "boat_thing"]) assert.equal(vehicleMatches("boat", name), false, name);
  assert.equal(vehicleMatches("minecart", "minecart"), true);
  for (const name of ["chest_minecart", "furnace_minecart", "tnt_minecart", "hopper_minecart"]) assert.equal(vehicleMatches("minecart", name), false, name);
  assert.equal(vehicleMatches("horse", "horse"), true);
  assert.equal(vehicleMatches("horse", "skeleton_horse"), false);
  assert.equal(vehicleMatches("*horse", "skeleton_horse"), true);
  assert.equal(vehicleMatches("*horse", "horse"), true);
  assert.equal(vehicleMatches("minecraft:Pig", "pig"), true);
  assert.equal(vehicleMatches("", "pig"), false);
  assert.equal(vehicleMatches("a.b", "axb"), false, "a dot is a dot");
});

test("which vehicle: a seat that looks free before a full one, a boat without a chest first, then the nearest", () => {
  const seen = [
    { id: 1, name: "oak_boat", distance: 3, riders: 2 },
    { id: 2, name: "oak_chest_boat", distance: 4, riders: 0 },
    { id: 3, name: "birch_boat", distance: 9, riders: 1 },
    { id: 4, name: "spruce_boat", distance: 12, riders: 0 },
    { id: 5, name: "minecart", distance: 1, riders: 0 }
  ];
  assert.equal(pickVehicle("boat", seen)?.id, 3, "the nearest with a seat, no chest");
  assert.equal(pickVehicle("boat", seen.slice(0, 2))?.id, 2, "a chest boat with its seat free before a full boat");
  assert.equal(pickVehicle("boat", seen.slice(0, 1))?.id, 1, "a full one when nothing else is there: the game says no");
  assert.equal(pickVehicle("minecart", seen)?.id, 5);
  assert.equal(pickVehicle("horse", seen), null);
  assert.equal(seatsOf("oak_boat"), 2);
  assert.equal(seatsOf("oak_chest_boat"), 1);
  assert.equal(seatsOf("minecart"), 1);
});

test("where the body sits: legs inside a boat and a cart, on an animal's back", () => {
  const at = new Vec3(10, 64, 10);
  assert.ok(Math.abs(bodySeat({ name: "oak_boat", height: 0.5625, position: at }).y - (64 - 0.4125)) < 1e-9);
  assert.ok(Math.abs(bodySeat({ name: "minecart", height: 0.7, position: at }).y - (64 - 0.4125)) < 1e-9);
  assert.ok(Math.abs(bodySeat({ name: "horse", height: 1.6, position: at }).y - (64 + 0.84)) < 1e-9);
  assert.equal(bodySeat({ name: "horse", height: 1.6, position: at }).x, 10);
});

test("the reflexes while seated: quiet until a mob has hit the bot, and for SEAT_HIT_MS after as on foot", () => {
  assert.equal(quietInSeat(true, null), true);
  assert.equal(quietInSeat(true, 1000), false, "a hit a second ago");
  assert.equal(quietInSeat(true, SEAT_HIT_MS + 1), true, "the hit is over");
  assert.equal(quietInSeat(false, null), false, "on foot");
  mountKnobs.quiet = false;
  try {
    assert.equal(quietInSeat(true, null), false, "the knob off: as on foot");
  } finally {
    mountKnobs.quiet = true;
  }
});

test("the lines for the model, word for word", () => {
  assert.equal(
    ridingLine({ vehicle: "oak_boat", id: 41, with: ["Ada"], first: false }),
    "Riding: oak_boat (entity 41) with Ada; Ada has its first seat; you ride along. mc.dismount() gets off; so does every action but wait, eat, equip and chat."
  );
  assert.equal(
    ridingLine({ vehicle: "minecart", id: 7, with: [], first: true }),
    "Riding: minecart (entity 7); you have its first seat and cannot steer: it moves only by itself. mc.dismount() gets off; so does every action but wait, eat, equip and chat."
  );
  assert.equal(ridingFact({ vehicle: "oak_boat", id: 41, with: ["Ada"], first: false }), "you sit in or on the oak_boat (entity 41) with Ada; Ada has the first seat");
  // mount4: a bare horse says what it lacks; a pig (nothing mc.mount saddles) as before.
  assert.equal(ridingFact({ vehicle: "horse", id: 9, with: [], first: true }), "you sit in or on the horse (entity 9); it carries no saddle, so nobody steers it (you cannot)");
  assert.equal(ridingFact({ vehicle: "pig", id: 9, with: [], first: true }), "you sit in or on the pig (entity 9); nobody steers it (you cannot)");
});

test("the calls answered in the seat: every look of a program, and the ones that need no step", () => {
  for (const name of ["observe", "inventory", "findBlocks", "blockAt", "nearbyEntities", "recipes", "toolsFor", "nearestLand", "wait", "eat", "equip", "wearArmor", "chat", "whisper", "mount", "dismount"]) {
    assert.ok(SEATED_CALLS.has(name), name);
    assert.ok((MC_NAMES as readonly string[]).includes(name), `${name} is a call of mc`);
  }
  for (const name of ["goTo", "mine", "collect", "place", "attack", "give", "craft", "sleep", "boatDown"]) assert.equal(SEATED_CALLS.has(name), false, name);
});

interface Fake {
  bot: Bot;
  client: EventEmitter & { written: Array<{ name: string; params: Record<string, unknown> }> };
  vehicle: { id: number; name: string; height: number; position: Vec3; passengers: unknown[] };
  pressed: Array<[string, boolean]>;
  looks: Array<boolean | undefined>;
  said: string[];
  /** The game seats the bot, as the library's handler then does. */
  seat(): void;
  /** The game answers the sneak key: the passengers without the bot. */
  letOff: boolean;
}

function fake(): Fake {
  const client = Object.assign(new EventEmitter(), { written: [] as Array<{ name: string; params: Record<string, unknown> }>, state: "play" });
  const bot = new EventEmitter() as unknown as Record<string, unknown> & EventEmitter;
  const entity = { id: 1, type: "player", username: "Toby", position: new Vec3(0, 64, 0), velocity: new Vec3(0, 0, 0), onGround: true, yaw: 0, pitch: 0, vehicle: null as unknown };
  const vehicle = { id: 50, name: "oak_boat", height: 0.5625, position: new Vec3(5, 63, 5), passengers: [] as unknown[] };
  const f: Fake = { bot: bot as unknown as Bot, client, vehicle, pressed: [], looks: [], said: [], seat: () => undefined, letOff: true };
  bot._client = client;
  bot.entity = entity;
  bot.username = "Toby";
  bot.entities = { 1: entity, 50: vehicle };
  bot.players = {};
  bot.vehicle = null;
  const controls: Record<string, boolean> = {};
  bot.setControlState = (control: string, state: boolean) => {
    controls[control] = state;
    f.pressed.push([control, state]);
  };
  bot.getControlState = (control: string) => controls[control] === true;
  bot.look = async (_yaw: number, _pitch: number, force?: boolean) => {
    f.looks.push(force);
  };
  (client as unknown as { write(name: string, params: Record<string, unknown>): void }).write = (name, params) => {
    client.written.push({ name, params });
    const inputs = (params as { inputs?: { shift?: boolean } }).inputs;
    if (name === "player_input" && inputs?.shift && f.letOff) setTimeout(() => client.emit("set_passengers", { entityId: vehicle.id, passengers: [] }), 5);
  };
  f.seat = () => {
    vehicle.passengers.push(entity);
    entity.vehicle = vehicle;
    bot.vehicle = vehicle;
    client.emit("set_passengers", { entityId: vehicle.id, passengers: [entity.id] });
    bot.emit("mount");
  };
  watchSeat(f.bot, (detail) => f.said.push(detail));
  return f;
}

const ctxOf = (bot: Bot): ActionContext => ({ bot, signal: new AbortController().signal }) as unknown as ActionContext;

test("seated: the body where its vehicle is, its look sent each tick, a look set at once, no sneak from anything else", async () => {
  const f = fake();
  assert.equal(seatedNow(f.bot), false);
  f.seat();
  assert.equal(seatedNow(f.bot), false, "a seat nobody of the body asked for settles first");
  await sleep(520);
  assert.equal(seatedNow(f.bot), true);
  const me = f.bot.entity;
  assert.ok(Math.abs(me.position.x - 5) < 1e-9 && Math.abs(me.position.y - (63 - 0.4125)) < 1e-9, `at ${me.position}`);
  assert.equal(me.onGround, false);
  f.vehicle.position.set(9, 63, 7);
  await sleep(120);
  assert.ok(Math.abs(me.position.x - 9) < 1e-9 && Math.abs(me.position.z - 7) < 1e-9, "the vehicle moved: the body with it");
  assert.ok(f.client.written.filter((w) => w.name === "look").length >= 2, "a look each tick, as the game's client sends it");
  await f.bot.look(1, 0, false);
  assert.equal(f.looks.pop(), true, "a look asked for is set at once");
  f.bot.setControlState("sneak", true);
  f.bot.setControlState("forward", true);
  assert.deepEqual(f.pressed, [["forward", true]], "the sneak key is the way off: held back");
  assert.deepEqual(ridingOf(f.bot), { vehicle: "oak_boat", id: 50, with: [], first: true });
  // The game takes the bot off (thrown off): the ride is over for the body too, and it is said.
  f.vehicle.passengers.length = 0;
  f.client.emit("set_passengers", { entityId: 50, passengers: [] });
  assert.equal(vehicleOf(f.bot), null);
  assert.equal(seatedNow(f.bot), false);
  assert.equal(ridingOf(f.bot), null);
  assert.deepEqual(f.said, ["off the oak_boat: the game took you off it (thrown off, pushed out, or it went under)"]);
  const sent = f.client.written.length;
  await sleep(120);
  assert.equal(f.client.written.length, sent, "no tick once the ride is over");
  await f.bot.look(1, 0, false);
  assert.equal(f.looks.pop(), false, "on foot a look is the library's again");
  f.bot.setControlState("sneak", true);
  assert.deepEqual(f.pressed.pop(), ["sneak", true], "and sneak is sneak");
});

test("with the knob off the seat is as the library leaves it: the body stays where it got in, nothing is sent", async () => {
  mountKnobs.follow = false;
  try {
    const f = fake();
    f.seat();
    await sleep(520);
    assert.equal(f.bot.entity.position.x, 0, "where it got in");
    assert.equal(f.client.written.filter((w) => w.name === "look").length, 0);
    await f.bot.look(1, 0, false);
    assert.equal(f.looks.pop(), false);
    f.client.emit("set_passengers", { entityId: 50, passengers: [] });
  } finally {
    mountKnobs.follow = true;
  }
});

test("a second rider in the first seat: the model is told who has it", async () => {
  const f = fake();
  const ada = { id: 2, type: "player", username: "Ada", position: new Vec3(5, 63, 5) };
  f.vehicle.passengers.push(ada);
  f.seat();
  await sleep(450);
  assert.deepEqual(ridingOf(f.bot), { vehicle: "oak_boat", id: 50, with: ["Ada"], first: false });
  f.client.emit("set_passengers", { entityId: 50, passengers: [2] });
});

test("off the seat: the sneak key, the game's answer, the state cleared; nothing ridden is no error", async () => {
  const f = fake();
  assert.deepEqual((await dismount(ctxOf(f.bot))).left, null);
  f.seat();
  await sleep(450);
  f.bot.entity.onGround = true;
  const done = dismount(ctxOf(f.bot));
  // The body's own way off is not said as the game's.
  const result = await done;
  assert.equal(result.left, "oak_boat");
  assert.equal(vehicleOf(f.bot), null);
  assert.deepEqual(f.said, []);
  const keys = f.client.written.filter((w) => w.name === "player_input").map((w) => (w.params as { inputs: { shift: boolean } }).inputs.shift);
  assert.deepEqual(keys, [true, false], "the key pressed and let go");
});

test("the game does not let it off: failed, and the seat stays", async () => {
  const f = fake();
  f.letOff = false;
  f.seat();
  await sleep(450);
  await assert.rejects(dismount(ctxOf(f.bot)), /did not let you off the oak_boat/);
  assert.equal(seatedNow(f.bot), true);
  f.client.emit("set_passengers", { entityId: 50, passengers: [] });
});

test("a program's calls: the seat's own are answered there, every other gets off first", async () => {
  const f = fake();
  const calls: string[] = [];
  const api = offSeatFirst(ctxOf(f.bot), {
    observe: () => "seen",
    wait: async (ms: number) => {
      calls.push(`wait ${ms} seated=${seatedNow(f.bot)}`);
    },
    goTo: async (where: string) => {
      calls.push(`goTo ${where} seated=${seatedNow(f.bot)}`);
      return "walked";
    }
  });
  assert.equal(api.observe(), "seen", "a look stays what it is");
  assert.equal(await api.goTo("a"), "walked");
  f.seat();
  await sleep(450);
  f.bot.entity.onGround = true;
  await api.wait(5);
  assert.equal(await api.goTo("b"), "walked");
  assert.deepEqual(calls, ["goTo a seated=false", "wait 5 seated=true", "goTo b seated=false"]);
  assert.deepEqual(f.said, ["off the oak_boat first, for mc.goTo (seated, the body cannot walk)"]);
  // The knob off: the call begins seated (the line).
  mountKnobs.offFirst = false;
  try {
    f.seat();
    await sleep(450);
    await api.goTo("c");
    assert.equal(calls.pop(), "goTo c seated=true");
    f.client.emit("set_passengers", { entityId: 50, passengers: [] });
  } finally {
    mountKnobs.offFirst = true;
  }
});
