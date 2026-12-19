// Round 7o: polar bears and the other mobs that fight back (bears.ts, bearAnswer.ts, threats.ts, observe.ts,
// gearDanger.ts; the death: z1v-s6b, docs/phases/7o.md).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { BEAR_CLEAR, BEAR_STEP_COST, KEEP_CLEAR, bearStepCost, bearWithCub, clearOfBears, familyMembers, headingsTowardBears, isPolarCub } from "./bears";
import { bearAnswer } from "./bearAnswer";
import { gatherDanger } from "./gearDanger";
import { describeEntity, type EntityInfo } from "./observe";
import { readDanger } from "./reflexes";
import { isProvoked, trackAttackers } from "./threats";
import type { Safety } from "./tidy";

type Fake = { id: number; name: string; type: string; position: Vec3; metadata: object[] };
const adult = (id: number, x: number, z: number, y = 64): Fake => ({ id, name: "polar_bear", type: "animal", position: new Vec3(x, y, z), metadata: [] });
const cub = (id: number, x: number, z: number, y = 64): Fake => {
  const m: object[] = [];
  (m as unknown[])[16] = true;
  return { id, name: "polar_bear", type: "animal", position: new Vec3(x, y, z), metadata: m };
};

function fakeBot(entities: Fake[]): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  (bot as unknown as { entity: object }).entity = { id: 1, position: new Vec3(0, 64, 0) };
  const all: Record<number, unknown> = {};
  for (const e of entities) all[e.id] = e;
  (bot as unknown as { entities: object }).entities = all;
  (bot as unknown as { inventory: object }).inventory = { slots: [] };
  return bot;
}

test("7o: a cub by its baby flag; an adult with a cub within 8.7 across and 4 up or down is one about its cub", () => {
  assert.equal(isPolarCub(cub(2, 0, 0)), true);
  assert.equal(isPolarCub(adult(3, 0, 0)), false);
  assert.equal(isPolarCub({ name: "cow", metadata: cub(4, 0, 0).metadata } as never), false, "a calf is no cub of a bear");
  const a = adult(5, 10, 0);
  assert.equal(bearWithCub([a, cub(6, 18, 0)], a), true, "8 across");
  assert.equal(bearWithCub([a, cub(6, 19, 0)], a), false, "9 across");
  assert.equal(bearWithCub([a, cub(6, 12, 0, 68)], a), true, "4 up");
  assert.equal(bearWithCub([a, cub(6, 12, 0, 69)], a), false, "5 up");
  assert.equal(bearWithCub([a, adult(7, 12, 0)], a), false, "another adult is no cub");
  const c = cub(8, 12, 0);
  assert.equal(bearWithCub([a, c], c), false, "a cub itself is none");
});

test("7o: the families: adults about a cub and the cubs by one, within the range; a lone adult or an orphan cub none", () => {
  const all = [adult(10, 20, 0), cub(11, 22, 2), adult(12, -30, 0), cub(13, 40, 30)];
  const members = familyMembers(all as never, { x: 0, y: 64, z: 0 }, 64);
  assert.deepEqual(members.map((m) => [m.id, m.cub]), [[10, false], [11, true]]);
  assert.deepEqual(familyMembers(all as never, { x: 0, y: 64, z: 0 }, 21).map((m) => m.id), [10], "the cub at 22 beyond 21");
  assert.deepEqual(familyMembers([adult(1, 5, 5)] as never, { x: 0, y: 64, z: 0 }, 64), [], "no cub at all");
});

test("7o: the headings toward a family: a leg's way within 16 of one, nearer than now; a way off from one near stays open", () => {
  // A family 40 east (the death's last leg ended 6 to 8 off one): east only (north-east passes it at 28).
  assert.deepEqual([...headingsTowardBears({ x: 0, z: 0 }, [{ x: 40, z: 0 }], 56)], [2]);
  // One 30 east and 12 north: east passes it at 12, north-east at 12.7; north at 30, south-east at 29.7.
  assert.deepEqual([...headingsTowardBears({ x: 0, z: 0 }, [{ x: 30, z: -12 }], 56)].sort(), [1, 2]);
  // One 10 off to the south (inside 16 already): north, north-east and north-west lead off, open; south and its sides closed.
  const near = headingsTowardBears({ x: 0, z: 0 }, [{ x: 0, z: 10 }], 56);
  assert.ok(!near.has(0) && !near.has(1) && !near.has(7), [...near].join(","));
  assert.ok(near.has(4) && near.has(3) && near.has(5), [...near].join(","));
  // Far beyond the leg: nothing blocked.
  assert.equal(headingsTowardBears({ x: 0, z: 0 }, [{ x: 90, z: 0 }], 56).size, 0);
  assert.equal(clearOfBears({ x: 0, z: 0 }, [{ x: 15, y: 64, z: 0 }]), false);
  assert.equal(clearOfBears({ x: 0, z: 0 }, [{ x: BEAR_CLEAR + 0.1, y: 64, z: 0 }]), true);
  assert.equal(clearOfBears({ x: 0, y: 64, z: 0 }, [{ x: 5, y: 80, z: 0 }]), true, "16 under a cliff is no matter");
});

test("7o: the walk's step cost: within 16 of a family member, none for a lone adult or far off", () => {
  const bot = fakeBot([adult(20, 30, 0), cub(21, 31, 2)]);
  const cost = bearStepCost(bot);
  assert.equal(cost({ position: new Vec3(20, 64, 0) }), BEAR_STEP_COST, "10 from the adult");
  assert.equal(cost({ position: new Vec3(0, 64, 0) }), 0, "30 off");
  const lone = bearStepCost(fakeBot([adult(22, 5, 0)]));
  assert.equal(lone({ position: new Vec3(4, 64, 0) }), 0, "a lone adult takes no player as its target");
});

test("7o: to the eyes an adult about its cub is hostile, its cub an animal shown as a cub, a lone adult an animal", () => {
  const a = adult(30, 6, 0);
  const c = cub(31, 8, 1);
  const lone = adult(32, -20, 0);
  const bot = fakeBot([a, c, lone]);
  assert.equal(describeEntity(bot, a as never).kind, "hostile");
  const cubInfo = describeEntity(bot, c as never);
  assert.equal(cubInfo.kind, "animal");
  assert.equal(cubInfo.baby, true);
  assert.equal(describeEntity(bot, lone as never).kind, "animal");
  assert.equal(describeEntity(bot, lone as never).baby, undefined);
});

test("7o: the gathering holds within 16 of a hostile polar bear, armoured or not; a cow or a far bear does not hold it", () => {
  const s = (name: string, distance: number): Safety => ({ health: 20, burning: false, msSinceHurt: Infinity, hostiles: [{ name, distance, seesBot: false }], projectile: null });
  for (const armoured of [false, true]) {
    assert.match(gatherDanger(s("polar_bear", 15), armoured) ?? "", /^polar_bear 15 blocks away/, `armoured ${armoured}`);
    assert.equal(gatherDanger(s("polar_bear", 17), armoured), null, `armoured ${armoured}: beyond 16`);
  }
  assert.equal(gatherDanger(s("zombie", 15), true), null, "armoured, a zombie at 15 holds nothing (6o)");
});

test("7o: the danger read: two angry bears are a group to run from at full health; one alone is none", () => {
  const bear = (id: number, d: number): EntityInfo => ({ id, name: "polar_bear", kind: "hostile", position: { x: d, y: 64, z: 0 }, distance: d });
  const read = (list: EntityInfo[]) => readDanger(list, () => "plain", () => true, () => true, { health: 20, burning: false, withering: false });
  const two = read([bear(1, 3), bear(2, 6)]);
  assert.equal(two.score, 3);
  assert.equal(two.flee, true);
  assert.equal(read([bear(1, 3)]).flee, false, "one alone");
  // A bear and a zombie: 2 of 3 at full health, run from below 14.
  const zombie: EntityInfo = { id: 3, name: "zombie", kind: "hostile", position: { x: 4, y: 64, z: 0 }, distance: 4 };
  assert.equal(read([bear(1, 3), zombie]).score, 2);
});

test("7o: the bot's own hit: a wolf and its pack, a polar bear, an iron golem hostile at once; a cub sets the adults within 20 on it, not itself", () => {
  const wolf = { id: 40, name: "wolf", type: "animal", position: new Vec3(3, 64, 0), metadata: [] };
  const pack = { id: 41, name: "wolf", type: "animal", position: new Vec3(8, 64, 0), metadata: [] };
  const golem = { id: 42, name: "iron_golem", type: "mob", position: new Vec3(-3, 64, 0), metadata: [] };
  const mother = adult(43, 0, 15);
  const far = adult(44, 0, 40);
  const c = cub(45, 0, 12);
  const cow = { id: 46, name: "cow", type: "animal", position: new Vec3(2, 64, 2), metadata: [] };
  const bot = fakeBot([wolf, pack, golem, mother, far, c, cow] as never);
  trackAttackers(bot);
  bot.emit("entityHurt", wolf, bot.entity);
  assert.equal(isProvoked(bot, wolf as never), true);
  assert.equal(isProvoked(bot, pack as never), true, "the pack");
  bot.emit("entityHurt", golem, bot.entity);
  assert.equal(describeEntity(bot, golem as never).kind, "hostile", "the golem the bot hit");
  bot.emit("entityHurt", c, bot.entity);
  assert.equal(isProvoked(bot, mother as never), true, "the mother 3 from the cub");
  assert.equal(isProvoked(bot, far as never), false, "an adult 28 from the cub");
  assert.equal(isProvoked(bot, c as never), false, "the cub itself fights nothing");
  assert.equal(describeEntity(bot, c as never).kind, "animal");
  bot.emit("entityHurt", cow, bot.entity);
  assert.equal(describeEntity(bot, cow as never).kind, "animal", "a cow fights nothing back");
});

test("7o: an iron golem that hits the bot is hostile now (the reflexes run from it, ALWAYS_FLEE)", () => {
  const golem = { id: 50, name: "iron_golem", type: "mob", position: new Vec3(2, 64, 0), metadata: [] };
  const bot = fakeBot([golem] as never);
  trackAttackers(bot);
  assert.notEqual(describeEntity(bot, golem as never).kind, "hostile");
  bot.emit("entityHurt", bot.entity, golem);
  assert.equal(describeEntity(bot, golem as never).kind, "hostile");
});

test("7o: the reflexes' answer: none beyond 12; an adult about its cub within 12 not yet coming is walked off from", async () => {
  const a = adult(60, 10, 0);
  const c = cub(61, 12, 1);
  const bot = fakeBot([a, c]);
  const info = (d: number): EntityInfo => ({ id: 60, name: "polar_bear", kind: "hostile", position: { x: d, y: 64, z: 0 }, distance: d });
  const flee = async (): Promise<string> => "fled";
  assert.equal(bearAnswer(bot, [info(KEEP_CLEAR + 1)], null, flee), null);
  const answer = bearAnswer(bot, [info(10)], null, flee);
  assert.ok(answer);
  assert.equal(answer.name, "flee");
  assert.match(answer.why, /about its cub: kept clear/);
  assert.equal(await answer.react({} as never), "fled");
  // A cub in the tick's list (provoked by mistake) is no bear to answer.
  const cubInfo: EntityInfo = { id: 61, name: "polar_bear", kind: "hostile", position: { x: 12, y: 64, z: 1 }, distance: 12 };
  assert.equal(bearAnswer(bot, [cubInfo], null, flee), null);
});
