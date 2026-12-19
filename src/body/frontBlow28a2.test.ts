// Round 28a2 (docs/phases/28a2.md): a blow lands on the first entity the crosshair meets, as a player's (neutralSwing.ts, the owner's
// word of 2026-12-12): hostile to the bot (a hostile mob, a provoked one, an enderman angry at the bot) it takes the blow; peaceful
// (a mob to spare, an enderman angry at something else among them, an animal, a villager, a player) or a thing (a boat, a minecart,
// an armour stand) the blow is aimed past it or held, as nm1. Never a blow at a mob behind the one in front. The callers' books:
// a blow that went to the one in front is no hit on their target (blowLanded).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { angerReadKnobs } from "./gaze";
import {
  blowLanded,
  boxOfEntity,
  frontBlowKnobs,
  frontKind,
  frontKindOf,
  lastBlow,
  lookAtPoint,
  neutralSwingReport,
  aimCatches,
  sparingSwing,
  toSpare,
  type SwingSeam
} from "./neutralSwing";
import { provoke } from "./threats";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("minecraft-data")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */
const KEYS: string[] = registry.entitiesByName.enderman.metadataKeys;
const TYPES = new Map<string, string>((registry.entitiesArray as Array<{ name: string; type: string }>).map((e) => [e.name, e.type]));
const EYES = 1.62;

interface FakeBot extends Bot {
  struck: number[];
  jump: boolean;
}

let nextId = 1000;
function mob(name: string, x: number, y: number, z: number, extra: Record<string, unknown> = {}): Entity {
  const size: Record<string, [number, number]> = { enderman: [0.6, 2.9], zombie: [0.6, 1.95], skeleton: [0.6, 1.99], piglin: [0.6, 1.95], oak_boat: [1.375, 0.5625], minecart: [0.98, 0.7], armor_stand: [0.5, 1.975], cow: [0.9, 1.4], player: [0.6, 1.8], item: [0.25, 0.25], arrow: [0.5, 0.5], warden: [0.9, 2.9] };
  const [width, height] = size[name] ?? [0.6, 1.8];
  return { id: nextId++, name, type: TYPES.get(name) ?? "other", position: new Vec3(x, y, z), width, height, isValid: true, metadata: [], ...extra } as unknown as Entity;
}

/** An enderman angry at the bot (the flag and stared_at, no other player near: gaze.ts angryAtBot) or at something else (the flag alone). */
function enderman(x: number, z: number, anger: "calm" | "bot" | "else" = "calm"): Entity {
  const e = mob("enderman", x, 64, z);
  const m = e.metadata as unknown[];
  m[KEYS.indexOf("creepy")] = anger !== "calm";
  m[KEYS.indexOf("stared_at")] = anger === "bot";
  return e;
}

function fakeBot(others: Entity[], opts: { onGround?: boolean; held?: string } = {}): FakeBot {
  const emitter = new EventEmitter();
  const self = { id: 1, name: "player", type: "player", position: new Vec3(0, 64, 0), yaw: 0, pitch: 0, onGround: opts.onGround ?? true, height: 1.8, width: 0.6 };
  const bot = Object.assign(emitter, {
    entity: self,
    entities: Object.fromEntries([[1, self], ...others.map((e) => [e.id, e])]),
    registry: { entitiesByName: registry.entitiesByName },
    heldItem: { name: opts.held ?? "iron_sword" },
    inventory: { slots: new Array(46).fill(null) },
    usingHeldItem: false,
    struck: [] as number[],
    jump: false,
    setControlState(name: string, on: boolean) {
      if (name === "jump") bot.jump = on;
    },
    getControlState(name: string) {
      return name === "jump" ? bot.jump : false;
    },
    look(yaw: number, pitch: number) {
      self.yaw = yaw;
      self.pitch = pitch;
      return Promise.resolve();
    }
  });
  return bot as unknown as FakeBot;
}

/** vanilla.ts's seam on the fake: no blocks; the hit's packet records whom it names. */
function seamOf(bot: FakeBot, target: Entity): SwingSeam {
  return {
    box: () => (bot.entities[target.id] ? boxOfEntity(target) : null),
    eyes: () => bot.entity.position.offset(0, EYES, 0),
    point: () => target.position.offset(0, (target.height ?? 1.8) / 2, 0),
    free: () => true,
    refusal: () => null,
    hit: (other) => {
      bot.struck.push((other ?? target).id);
    }
  };
}

function lookAt(bot: Bot, target: Entity): void {
  const l = lookAtPoint(bot.entity.position.offset(0, EYES, 0), target.position.offset(0, (target.height ?? 1.8) / 2, 0));
  bot.entity.yaw = l.yaw;
  bot.entity.pitch = l.pitch;
}

function withFront<T>(on: boolean, fn: () => T): T {
  const was = frontBlowKnobs.on;
  frontBlowKnobs.on = on;
  try {
    return fn();
  } finally {
    frontBlowKnobs.on = was;
  }
}

/** One blow at `target` with the others round it, the look on the target: whom the packet named (none: held or waiting). */
function blow(target: Entity, others: Entity[], on = true, opts: { onGround?: boolean; prep?: (bot: FakeBot) => void } = {}): { bot: FakeBot; struck: number[] } {
  const bot = fakeBot([target, ...others], { onGround: opts.onGround ?? false });
  opts.prep?.(bot);
  lookAt(bot, target);
  withFront(on, () => sparingSwing(bot, target, seamOf(bot, target)));
  return { bot, struck: bot.struck };
}

test("28a2: aimCatches, what the crosshair catches in the game: living ones, players, boats, minecarts, armour stands, crystals; not items, orbs, arrows, the dragon", () => {
  for (const n of ["zombie", "enderman", "cow", "villager", "player", "armor_stand", "oak_boat", "bamboo_raft", "minecart", "chest_minecart", "end_crystal", "item_frame", "painting", "tnt", "falling_block", "bat", "squid", "iron_golem"]) {
    assert.equal(aimCatches(n, TYPES.get(n)), true, n);
  }
  for (const n of ["item", "experience_orb", "arrow", "trident", "fireball", "area_effect_cloud", "ender_dragon", "text_display", "marker", "lightning_bolt", "eye_of_ender"]) {
    assert.equal(aimCatches(n, TYPES.get(n)), false, n);
  }
});

test("28a2: frontKindOf, the one in front: hostile to the bot takes the blow; a mob to spare, an animal, a villager, a player, the warden peaceful; a boat a thing", () => {
  const k = (name: string, more: Partial<{ provoked: boolean; spared: boolean }> = {}) => frontKindOf({ name, type: TYPES.get(name) ?? "other", provoked: false, spared: false, ...more });
  assert.equal(k("zombie"), "hostile");
  assert.equal(k("skeleton"), "hostile");
  assert.equal(k("magma_cube"), "hostile", "filed under 'mob' by the game data, hostile by name");
  assert.equal(k("enderman", { spared: true }), "peaceful", "calm, or angry at something else");
  assert.equal(k("enderman"), "hostile", "angry at the bot: not to spare");
  assert.equal(k("piglin", { spared: true, provoked: true }), "hostile", "provoked: hostile whatever");
  assert.equal(k("cow"), "peaceful");
  assert.equal(k("villager", { spared: true }), "peaceful");
  assert.equal(k("iron_golem", { spared: true }), "peaceful");
  assert.equal(k("player"), "peaceful");
  assert.equal(k("player", { provoked: true }), "peaceful", "a player is never struck for another's blow");
  assert.equal(k("warden"), "peaceful", "never fought (its anger is the warden's flight)");
  assert.equal(k("oak_boat"), "thing");
  assert.equal(k("minecart"), "thing");
  assert.equal(k("armor_stand"), "thing");
});

test("28a2: frontKind and toSpare on the body: an enderman angry at the bot no bystander to spare, one angry at something else still is; the knob off the line's", () => {
  const atBot = enderman(1.2, 0, "bot");
  const atElse = enderman(1.2, 0.8, "else");
  const calm = enderman(1.2, -0.8);
  const bot = fakeBot([atBot, atElse, calm]);
  assert.equal(toSpare(bot, atBot), false);
  assert.equal(toSpare(bot, atElse), true);
  assert.equal(toSpare(bot, calm), true);
  assert.equal(frontKind(bot, atBot), "hostile");
  assert.equal(frontKind(bot, atElse), "peaceful");
  assert.equal(frontKind(bot, calm), "peaceful");
  withFront(false, () => assert.equal(toSpare(bot, atBot), true, "the line: every enderman spared"));
  const was = angerReadKnobs.bot;
  angerReadKnobs.bot = false;
  try {
    assert.equal(toSpare(bot, atElse), false, "the anger read's line: the flag alone read as angry at the bot");
  } finally {
    angerReadKnobs.bot = was;
  }
});

test("28a2: a zombie in front of a skeleton: the fix's blow names the zombie, never the skeleton; the line's went through to the skeleton", () => {
  const skeleton = mob("skeleton", 2.6, 64, 0);
  const zombie = mob("zombie", 1.3, 64, 0);
  const fix = blow(skeleton, [zombie]);
  assert.deepEqual(fix.struck, [zombie.id]);
  assert.equal(neutralSwingReport(fix.bot).onto, 1);
  assert.deepEqual(lastBlow(fix.bot), { asked: skeleton.id, landed: zombie.id, at: lastBlow(fix.bot)!.at });
  assert.equal(blowLanded(fix.bot, skeleton.id, 0), false, "no hit on the skeleton in the caller's book");
  const line = blow(skeleton, [zombie], false);
  assert.deepEqual(line.struck, [skeleton.id], "the line: the packet named the one behind");
  assert.equal(blowLanded(line.bot, skeleton.id, 0), true, "the line's books: every blow asked");
});

test("28a2: z28e's case: an enderman angry at the bot in front of the one fought takes the blow; a calm one in front holds it (nm1, 28a)", () => {
  const fought = enderman(2.6, 0, "bot");
  const front = enderman(1.3, 0, "bot");
  const fix = blow(fought, [front]);
  assert.deepEqual(fix.struck, [front.id]);
  const line = blow(fought, [front], false);
  assert.deepEqual(line.struck, [], "the line: spared as a bystander, the blow held (z28e: 10 s held to the death)");
  assert.equal(neutralSwingReport(line.bot).held.crosshair, 1);
  const calmFront = enderman(1.3, 0);
  const calm = blow(fought, [calmFront]);
  assert.deepEqual(calm.struck, [], "calm in front: held");
  assert.equal(neutralSwingReport(calm.bot).held.crosshair, 1);
  assert.equal(lastBlow(calm.bot)?.landed, null);
  // Angry at an endermite or the dragon in front: as a calm one.
  const elsewhere = blow(fought, [enderman(1.3, 0, "else")]);
  assert.deepEqual(elsewhere.struck, []);
});

test("28a2: provoked by the bot in front (a zombified piglin): it takes the blow; calm, the blow is aimed past it or held", () => {
  const target = mob("zombie", 2.6, 64, 0);
  const zp = mob("zombified_piglin", 1.3, 64, 0);
  const angry = blow(target, [zp], true, { prep: (bot) => provoke(bot, zp) });
  assert.deepEqual(angry.struck, [zp.id]);
  const calm = blow(target, [mob("zombified_piglin", 1.3, 64, 0)]);
  assert.deepEqual(calm.struck, []);
});

test("28a2: peaceful ones and things in front: a cow, a villager, a player, a boat, a minecart, an armour stand: held when they cover the target, counted; never struck", () => {
  for (const name of ["cow", "villager", "player", "oak_boat", "minecart", "armor_stand"]) {
    const target = mob("zombie", 2.6, 64, 0);
    const front = name === "oak_boat" || name === "minecart" ? mob(name, 1.3, 64.9, 0) : mob(name, 1.3, 64, 0);
    const r = blow(target, [front]);
    assert.ok(!r.struck.includes(front.id), `${name} never struck`);
    const report = neutralSwingReport(r.bot);
    if (r.struck.length === 0) assert.equal(report.held.crosshair, 1, name);
    else assert.deepEqual(r.struck, [target.id], `${name}: the look turned past it`);
    if (["oak_boat", "minecart", "armor_stand"].includes(name)) assert.equal(report.things, 1, `${name} counted as a thing`);
  }
});

test("28a2: what the pick passes through: an item, an arrow, a dead zombie, the bot's own boat: the blow at the target as asked", () => {
  const target = mob("zombie", 2.6, 64, 0);
  assert.deepEqual(blow(target, [mob("item", 1.3, 64.9, 0)]).struck, [target.id]);
  assert.deepEqual(blow(target, [mob("arrow", 1.3, 64.9, 0)]).struck, [target.id]);
  assert.deepEqual(blow(target, [mob("zombie", 1.3, 64, 0, { health: 0 })]).struck, [target.id]);
  const boat = mob("oak_boat", 0.4, 64.9, 0);
  const seated = blow(target, [boat], true, { prep: (bot) => ((bot as unknown as { vehicle: Entity }).vehicle = boat) });
  assert.deepEqual(seated.struck, [target.id]);
});

test("28a2: a hostile one beside the ray, not in front: the blow at the target; one behind the target: never struck", () => {
  const target = mob("zombie", 1.6, 64, 0);
  assert.deepEqual(blow(target, [mob("skeleton", 1.3, 64, 1.2)]).struck, [target.id]);
  assert.deepEqual(blow(target, [mob("skeleton", 2.8, 64, 0)]).struck, [target.id]);
});

test("28a2: the sweep's check on the blow's new target: a calm piglin beside the zombie in front: the blow waits for the jump, then names the zombie", async () => {
  const skeleton = mob("skeleton", 2.6, 64, 0);
  const zombie = mob("zombie", 1.3, 64, 0);
  const piglin = mob("piglin", 1.3, 64, 1.1);
  const bot = fakeBot([skeleton, zombie, piglin], { onGround: true });
  lookAt(bot, skeleton);
  sparingSwing(bot, skeleton, seamOf(bot, skeleton));
  assert.deepEqual(bot.struck, [], "on the ground with a piglin in the zombie's sweep: not yet");
  assert.equal(bot.jump, true);
  assert.equal(blowLanded(bot, skeleton.id, 0), false, "waiting: no blow landed");
  bot.entity.onGround = false;
  bot.emit("physicsTick");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(bot.struck, [zombie.id]);
});
