// Round nm1 (docs/phases/nm1.md): the rule under every melee hit (neutralSwing.ts): the crosshair's first entity, the sweep for
// every caller, which mobs are spared, and what a held hit does.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import {
  OFF_GROUND_MS,
  blockerOnRay,
  boxOfEntity,
  boxPoints,
  clearPoint,
  crosshairBlocked,
  directionOf,
  lookAtPoint,
  neutralSwingKnobs,
  neutralSwingReport,
  rayEntry,
  sparingSwing,
  sweepWouldHit,
  toSpare,
  wouldSweep,
  type Blocker,
  type SwingSeam
} from "./neutralSwing";
import { provoke } from "./threats";

const EYES = 1.62;
const near = (a: number, b: number, eps = 1e-6): boolean => Math.abs(a - b) < eps;

interface FakeBot extends Bot {
  hits: number;
  jump: boolean;
  looks: Array<{ yaw: number; pitch: number }>;
}

let nextId = 100;
/** 28a2: the game data's kinds (a zombie is "hostile", a piglin too; the front blow reads them), as mineflayer sets `type`. */
const TYPES = new Map<string, string>((require("minecraft-data")("1.21.11").entitiesArray as Array<{ name: string; type: string }>).map((e) => [e.name, e.type]));
function mob(name: string, x: number, y: number, z: number, extra: Record<string, unknown> = {}): Entity {
  const size: Record<string, [number, number]> = { piglin: [0.6, 1.95], zombified_piglin: [0.6, 1.95], enderman: [0.6, 2.9], zombie: [0.6, 1.95], iron_golem: [1.4, 2.7], blaze: [0.6, 1.8], player: [0.6, 1.8], fireball: [1, 1] };
  const [width, height] = size[name] ?? [0.6, 1.8];
  return { id: nextId++, name, type: TYPES.get(name) ?? "mob", position: new Vec3(x, y, z), width, height, isValid: true, ...extra } as unknown as Entity;
}

function fakeBot(others: Entity[], opts: { held?: string; onGround?: boolean; helmet?: string } = {}): FakeBot {
  const emitter = new EventEmitter();
  const slots: Array<{ name: string } | null> = new Array(46).fill(null);
  if (opts.helmet) slots[5] = { name: opts.helmet };
  const self = { id: 1, name: "player", type: "player", position: new Vec3(0, 64, 0), yaw: 0, pitch: 0, onGround: opts.onGround ?? true, height: 1.8, width: 0.6 };
  const bot = Object.assign(emitter, {
    entity: self,
    entities: Object.fromEntries([[1, self], ...others.map((e) => [e.id, e])]),
    heldItem: { name: opts.held ?? "iron_sword" },
    inventory: { slots },
    usingHeldItem: false,
    hits: 0,
    jump: false,
    looks: [] as Array<{ yaw: number; pitch: number }>,
    setControlState(name: string, on: boolean) {
      if (name === "jump") bot.jump = on;
    },
    getControlState(name: string) {
      return name === "jump" ? bot.jump : false;
    },
    look(yaw: number, pitch: number) {
      self.yaw = yaw;
      self.pitch = pitch;
      bot.looks.push({ yaw, pitch });
      return Promise.resolve();
    }
  });
  return bot as unknown as FakeBot;
}

function eyesOf(bot: Bot): Vec3 {
  return bot.entity.position.offset(0, EYES, 0);
}

/** The seam vanilla.ts gives, on the fake: the box, the eyes, the reach rule's point (the box's middle), no blocks, mineflayer's hit counted. */
function seamOf(bot: FakeBot, target: Entity, refusal: () => string | null = () => null): SwingSeam {
  return {
    box: () => (bot.entities[target.id] ? boxOfEntity(target) : null),
    eyes: () => eyesOf(bot),
    point: () => target.position.offset(0, (target.height ?? 1.8) / 2, 0),
    free: () => true,
    refusal,
    hit: () => {
      bot.hits += 1;
    }
  };
}

/** The look asked at the target's middle, as a caller's lookAt before its hit. */
function lookAt(bot: Bot, target: Entity): void {
  const l = lookAtPoint(eyesOf(bot), target.position.offset(0, (target.height ?? 1.8) / 2, 0));
  bot.entity.yaw = l.yaw;
  bot.entity.pitch = l.pitch;
}

function withKnobs<T>(crosshair: boolean, sweep: boolean, fn: () => T): T {
  const was = { ...neutralSwingKnobs };
  neutralSwingKnobs.crosshair = crosshair;
  neutralSwingKnobs.sweep = sweep;
  try {
    return fn();
  } finally {
    Object.assign(neutralSwingKnobs, was);
  }
}

const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

test("nm1: a ray enters a box where it meets it, 0 from inside, null past it", () => {
  const box = { min: new Vec3(2, 0, -0.3), max: new Vec3(2.6, 2, 0.3) };
  assert.ok(near(rayEntry(new Vec3(0, 1, 0), new Vec3(1, 0, 0), box)!, 2));
  assert.equal(rayEntry(new Vec3(0, 1, 0), new Vec3(-1, 0, 0), box), null, "behind the eyes");
  assert.equal(rayEntry(new Vec3(0, 1, 1), new Vec3(1, 0, 0), box), null, "beside it");
  assert.equal(rayEntry(new Vec3(2.3, 1, 0), new Vec3(1, 0, 0), box), 0, "from inside");
  const d = directionOf(lookAtPoint(new Vec3(0, 1.62, 0), new Vec3(2, 1, 0)).yaw, lookAtPoint(new Vec3(0, 1.62, 0), new Vec3(2, 1, 0)).pitch);
  assert.ok(near(d.x * 0.62 + d.y * 2, 0, 1e-9) && d.x > 0, "mineflayer's look and its direction agree");
});

test("nm1: the crosshair's first entity: a mob to spare on the ray before the target blocks it; beside the ray, behind the target or past the reach not", () => {
  const eyes = new Vec3(0, 65.62, 0);
  const dir = new Vec3(1, 0, 0);
  const tTarget = 2.2;
  const piglin = (x: number, z: number): Blocker => ({ id: 7, name: "piglin", box: boxOfEntity({ position: new Vec3(x, 64, z), width: 0.6, height: 1.95 }) });
  assert.equal(blockerOnRay(eyes, dir, tTarget, [piglin(1.2, 0)])?.name, "piglin", "between");
  assert.equal(blockerOnRay(eyes, dir, tTarget, [piglin(1.2, 0.8)]), null, "beside the ray");
  assert.equal(blockerOnRay(eyes, dir, tTarget, [piglin(3.2, 0)]), null, "behind the target");
  assert.equal(blockerOnRay(eyes, dir, 4, [piglin(3.6, 0)], 3), null, "past the reach");
  assert.ok(near(blockerOnRay(eyes, dir, tTarget, [piglin(1.2, 0), piglin(0.9, 0.1)])!.distance, 0.6), "the nearest of two");
  assert.equal(blockerOnRay(eyes, dir, 0.9, [piglin(1.2, 0)])?.name, "piglin", "a tie blocks (either is the one clicked)");
});

test("nm1: a clear part of the target: the nearest to the aim asked the crosshair meets first, null when the mob to spare covers it all", () => {
  const eyes = new Vec3(0, 65.62, 0);
  const zombie = boxOfEntity({ position: new Vec3(2.5, 64, 0), width: 0.6, height: 1.95 });
  const half = (x: number, z: number): Blocker => ({ id: 7, name: "piglin", box: boxOfEntity({ position: new Vec3(x, 64, z), width: 0.6, height: 1.95 }) });
  const middle = new Vec3(2.2, 65, 0);
  assert.equal(clearPoint(eyes, zombie, [half(1.2, 0)], () => true, middle), null, "a piglin straight between at 1.2: the zombie behind it all covered");
  const p = clearPoint(eyes, zombie, [half(1.8, 0.25)], () => true, middle);
  assert.ok(p, "a piglin half beside the line: a part free");
  const dir = p!.minus(eyes).normalize();
  const t = rayEntry(eyes, dir, zombie)!;
  assert.equal(blockerOnRay(eyes, dir, t, [half(1.8, 0.25)]), null, "the ray to it meets the zombie first");
  assert.ok(blockerOnRay(eyes, middle.minus(eyes).normalize(), 2.2, [half(1.8, 0.25)]), "the middle covered");
  assert.ok(p!.z < 0, "the side away from the piglin");
  assert.equal(clearPoint(eyes, zombie, [half(1.8, 0.25)], () => false, middle), null, "a block on every free ray: none");
  const first = clearPoint(eyes, zombie, [], () => true, middle)!;
  assert.ok(near(first.x, 2.2) && near(first.y, 64.975) && near(first.z, 0), "nothing between: the face's middle first");
  const pts = boxPoints(eyes, zombie, new Vec3(2.2, 65.8, 0.25));
  assert.ok(pts[0].y > 65.3 && pts[0].z > 0, "the points nearest to the aim asked first");
});

test("nm1: the sweep by what the client knows: a sword on the ground; not in the air, riding, another weapon, or at a fireball", () => {
  assert.equal(wouldSweep(true, "iron_sword"), true);
  assert.equal(wouldSweep(true, "netherite_sword"), true);
  assert.equal(wouldSweep(false, "iron_sword"), false, "in the air (rising or falling: no sweep)");
  assert.equal(wouldSweep(true, "iron_sword", true), false, "riding");
  assert.equal(wouldSweep(true, "iron_axe"), false, "an axe");
  assert.equal(wouldSweep(true, null), false, "the bare hand");
  assert.equal(wouldSweep(true, "iron_sword", false, "fireball"), false, "a fireball is turned back, no sweep");
  assert.equal(wouldSweep(true, "iron_sword", false, "blaze"), true);
});

test("nm1: the mobs to spare: the list; a piglin only while the bot wears gold or it is calm; a provoked zombified piglin still", () => {
  const piglin = mob("piglin", 2, 64, 0);
  const zp = mob("zombified_piglin", 2, 64, 1);
  const golem = mob("iron_golem", 2, 64, -1.5);
  const bare = fakeBot([piglin, zp, golem]);
  assert.equal(toSpare(bare, piglin), true, "a calm piglin, no gold");
  assert.equal(toSpare(bare, golem), true, "an iron golem");
  assert.equal(toSpare(bare, mob("zombie", 1, 64, 0)), false, "a zombie");
  assert.equal(toSpare(bare, mob("villager", 1, 64, 0)), true, "a villager");
  provoke(bare, piglin);
  provoke(bare, zp);
  assert.equal(toSpare(bare, piglin), false, "a provoked piglin, no gold: a foe like any other");
  assert.equal(toSpare(bare, zp), true, "a provoked zombified piglin: its group's anger still to spare (5j's line)");
  const gold = fakeBot([piglin], { helmet: "golden_helmet" });
  provoke(gold, piglin);
  assert.equal(toSpare(gold, piglin), true, "a provoked piglin, gold worn: still to spare");
  const blaze = mob("blaze", 2, 64, 0.2);
  const by = mob("piglin", 2, 64, 1.5);
  const b2 = fakeBot([blaze, by]);
  assert.equal(sweepWouldHit(b2, blaze)?.id, by.id, "a calm piglin beside the target: spared");
  provoke(b2, by);
  assert.equal(sweepWouldHit(b2, blaze), null, "provoked, no gold: no matter");
  assert.equal(sweepWouldHit(b2, by), null, "the target itself is never spared for its own hit");
});

test("nm1: nothing to spare about: the hit at once, as asked", () => {
  const zombie = mob("zombie", 2, 64, 0);
  const bot = fakeBot([zombie]);
  lookAt(bot, zombie);
  sparingSwing(bot, zombie, seamOf(bot, zombie));
  assert.equal(bot.hits, 1);
  assert.equal(bot.jump, false);
  assert.equal(neutralSwingReport(bot).asIs, 1);
});

test("nm1: a mob to spare in the sweep's reach: the hit from the jump, after the tick that has the bot up, for any caller", async () => {
  const enderman = mob("enderman", 2.5, 64, 0);
  const piglin = mob("piglin", 2.5, 64, 1.2);
  const bot = fakeBot([enderman, piglin]);
  lookAt(bot, enderman);
  sparingSwing(bot, enderman, seamOf(bot, enderman));
  assert.equal(bot.hits, 0, "not on the ground");
  assert.equal(bot.jump, true, "the jump asked");
  bot.emit("physicsTick");
  await flush();
  assert.equal(bot.hits, 0, "still on the ground at the first tick");
  bot.entity.onGround = false;
  bot.emit("physicsTick");
  assert.equal(bot.hits, 0, "not in the tick's handlers: after its movement packet");
  await flush();
  assert.equal(bot.hits, 1, "the hit up");
  assert.equal(bot.jump, false, "the jump let go");
  const r = neutralSwingReport(bot);
  assert.equal(r.offGround, 1);
  assert.equal(r.swept, 0);
  bot.emit("physicsTick");
  await flush();
  assert.equal(bot.hits, 1, "once");
});

test("nm1: up already (a jump, a fall, water) the hit goes at once; the knob off, on the ground: the line's sweep, counted", () => {
  const blaze = mob("blaze", 2.5, 64, 0);
  const zp = mob("zombified_piglin", 2.5, 64, 1.2);
  const up = fakeBot([blaze, zp], { onGround: false });
  lookAt(up, blaze);
  sparingSwing(up, blaze, seamOf(up, blaze));
  assert.equal(up.hits, 1);
  const line = fakeBot([blaze, zp]);
  lookAt(line, blaze);
  withKnobs(true, false, () => sparingSwing(line, blaze, seamOf(line, blaze)));
  assert.equal(line.hits, 1, "the line: at once");
  assert.equal(line.jump, false);
  assert.equal(neutralSwingReport(line).swept, 1, "with the mob to spare in the sweep's reach");
  const axe = fakeBot([blaze, zp], { held: "iron_axe" });
  lookAt(axe, blaze);
  sparingSwing(axe, blaze, seamOf(axe, blaze));
  assert.equal(axe.hits, 1, "an axe does not sweep");
});

test("nm1: a hit waiting for its jump is held when the bot is not up in time, the shield came up, or the target went", async () => {
  const mk = (): { bot: FakeBot; target: Entity } => {
    const target = mob("enderman", 2.5, 64, 0);
    const bot = fakeBot([target, mob("piglin", 2.5, 64, 1.2)]);
    lookAt(bot, target);
    sparingSwing(bot, target, seamOf(bot, target));
    return { bot, target };
  };
  const late = mk();
  const realNow = Date.now;
  Date.now = () => realNow() + OFF_GROUND_MS + 50;
  try {
    late.bot.emit("physicsTick");
  } finally {
    Date.now = realNow;
  }
  assert.equal(late.bot.hits, 0);
  assert.equal(late.bot.jump, false, "the jump let go");
  assert.equal(neutralSwingReport(late.bot).held.noJump, 1);
  const shield = mk();
  (shield.bot as unknown as { usingHeldItem: boolean }).usingHeldItem = true;
  shield.bot.entity.onGround = false;
  shield.bot.emit("physicsTick");
  await flush();
  assert.equal(shield.bot.hits, 0);
  assert.equal(neutralSwingReport(shield.bot).held.shield, 1, "the hand that holds the shield up does not strike");
  const gone = mk();
  delete gone.bot.entities[gone.target.id];
  gone.bot.entity.onGround = false;
  gone.bot.emit("physicsTick");
  await flush();
  assert.equal(gone.bot.hits, 0);
  assert.equal(neutralSwingReport(gone.bot).held.gone, 1);
});

test("nm1: a newer hit takes the place of one waiting; the jump kept, one hit", async () => {
  const target = mob("enderman", 2.5, 64, 0);
  const bot = fakeBot([target, mob("piglin", 2.5, 64, 1.2)]);
  lookAt(bot, target);
  sparingSwing(bot, target, seamOf(bot, target));
  sparingSwing(bot, target, seamOf(bot, target));
  assert.equal(bot.listenerCount("physicsTick"), 1);
  assert.equal(bot.jump, true);
  bot.entity.onGround = false;
  bot.emit("physicsTick");
  await flush();
  assert.equal(bot.hits, 1);
});

test("nm1: the crosshair: a calm piglin straight between: the hit held; half beside the line: the look turned to the free part, then the hit", () => {
  const zombie = mob("zombie", 2.5, 64, 0);
  const between = mob("piglin", 1.2, 64, 0);
  const held = fakeBot([zombie, between], { held: "iron_axe" });
  lookAt(held, zombie);
  sparingSwing(held, zombie, seamOf(held, zombie));
  assert.equal(held.hits, 0);
  assert.equal(neutralSwingReport(held).held.crosshair, 1);
  const side = mob("piglin", 1.8, 64, 0.25);
  const turned = fakeBot([zombie, side], { held: "iron_axe" });
  lookAt(turned, zombie);
  sparingSwing(turned, zombie, seamOf(turned, zombie));
  assert.equal(turned.hits, 1);
  assert.equal(turned.looks.length, 1, "the look turned at once (aim.ts's net writes it before the hit)");
  const eyes = eyesOf(turned);
  const dir = directionOf(turned.entity.yaw, turned.entity.pitch);
  assert.ok(!crosshairBlocked(turned, eyes, dir, rayEntry(eyes, dir, boxOfEntity(zombie))!, zombie), "the look taken meets the zombie first");
  assert.equal(neutralSwingReport(turned).reaimed, 1);
  const player = mob("player", 1.2, 64, 0);
  const p = fakeBot([zombie, player], { held: "iron_axe" });
  lookAt(p, zombie);
  sparingSwing(p, zombie, seamOf(p, zombie));
  assert.equal(p.hits, 0, "a player between: held too");
  const foe = mob("zombie", 1.2, 64, 0);
  const f = fakeBot([zombie, foe], { held: "iron_axe" });
  lookAt(f, zombie);
  sparingSwing(f, zombie, seamOf(f, zombie));
  assert.equal(f.hits, 1, "a hostile between: no matter");
});

test("nm1: the crosshair knob off: the line's hit through the piglin, counted; aim.ts's net reads it only with the knob", () => {
  const zombie = mob("zombie", 2.5, 64, 0);
  const between = mob("piglin", 1.2, 64, 0);
  const bot = fakeBot([zombie, between], { held: "iron_axe" });
  lookAt(bot, zombie);
  withKnobs(false, true, () => sparingSwing(bot, zombie, seamOf(bot, zombie)));
  assert.equal(bot.hits, 1);
  assert.equal(neutralSwingReport(bot).through, 1);
  const eyes = eyesOf(bot);
  const dir = directionOf(bot.entity.yaw, bot.entity.pitch);
  const t = rayEntry(eyes, dir, boxOfEntity(zombie))!;
  assert.equal(crosshairBlocked(bot, eyes, dir, t, zombie), true);
  assert.equal(withKnobs(false, true, () => crosshairBlocked(bot, eyes, dir, t, zombie)), false);
});

test("nm1: the jump's hit reads the crosshair too, at the moment it is made", async () => {
  const blaze = mob("blaze", 2.5, 64, 0);
  const zp = mob("zombified_piglin", 2.5, 64, 1.2);
  const bot = fakeBot([blaze, zp]);
  lookAt(bot, blaze);
  sparingSwing(bot, blaze, seamOf(bot, blaze));
  const walker = mob("piglin", 1.2, 64, 0);
  bot.entities[walker.id] = walker;
  bot.entity.onGround = false;
  bot.emit("physicsTick");
  await flush();
  assert.equal(bot.hits, 0, "a piglin walked into the line meanwhile: held");
  assert.equal(neutralSwingReport(bot).held.crosshair, 1);
});
