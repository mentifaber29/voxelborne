// Round 15g (docs/phases/15g.md; z15a-s1, "slain by Polar Bear" in the water of a frozen ocean, the ice 1 to 6 off): a polar
// bear coming at the bot in the water, no pillar there: onto the nearest land first, then 7o's pillar (bearAnswer.ts,
// `bearKnobs.land`); the owner's word (2026-12-01): no land within BEAR_LAND_WITHIN, the fight with the shield and the sword
// (`bearKnobs.fight`), not the swim away; without a weapon, or both knobs off, the line's flight.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { BEAR_LAND_WITHIN, bearAnswer, bearKnobs } from "./bearAnswer";
import type { EntityInfo } from "./observe";
import { planPillar } from "./pillarUp";

type Fake = { id: number; name: string; type: string; position: Vec3; metadata: object[] };
const adult = (id: number, x: number, y: number, z: number): Fake => ({ id, name: "polar_bear", type: "animal", position: new Vec3(x, y, z), metadata: [] });
const cub = (id: number, x: number, y: number, z: number): Fake => {
  const m: object[] = [];
  (m as unknown[])[16] = true;
  return { id, name: "polar_bear", type: "animal", position: new Vec3(x, y, z), metadata: m };
};

/** A frozen ocean: water up to y 62 (its top cell), air over it; ice at y 62 from x `iceFrom` east. */
function ocean(iceFrom: number): (p: Vec3) => { name: string; boundingBox: string; position: Vec3 } {
  return (p) => {
    const at = p.floored();
    if (at.y >= 63) return { name: "air", boundingBox: "empty", position: at };
    if (at.y === 62 && at.x >= iceFrom) return { name: "ice", boundingBox: "block", position: at };
    return { name: "water", boundingBox: "empty", position: at };
  };
}

const STATES = ["air", "water", "ice"];

function fakeBot(entities: Fake[], at: Vec3, blockAt: (p: Vec3) => { name: string; boundingBox: string }, carried: string[] = []): Bot {
  const bot = new EventEmitter() as unknown as Bot;
  const self = { id: 1, position: at };
  const all: Record<number, unknown> = { 1: self };
  for (const e of entities) all[e.id] = e;
  // The pillar's plan reads the cells by state id (pillarUp.ts cellLookup).
  const world = { getBlockStateId: (p: Vec3) => STATES.indexOf(blockAt(p).name) };
  const registry = { blocksByStateId: STATES.map((name) => ({ name, boundingBox: name === "ice" ? "block" : "empty" })) };
  Object.assign(bot, { entity: self, entities: all, inventory: { slots: [...new Array<null>(36).fill(null), ...carried.map((name) => ({ name, count: 1 }))], items: () => [{ name: "netherrack", count: 64 }] }, blockAt, world, registry });
  return bot;
}

const info = (e: Fake, from: Vec3): EntityInfo => ({ id: e.id, name: e.name, kind: "hostile", position: { x: e.position.x, y: e.position.y, z: e.position.z }, distance: Math.round(e.position.distanceTo(from) * 10) / 10 });
const flee = async (): Promise<string> => "fled";

afterEach(() => {
  bearKnobs.land = true;
  bearKnobs.fight = true;
  bearKnobs.waterFloor = true;
});

test("15g: a bear coming at the bot in the water, the ice 4 off: onto the land first, then the pillar (the line: away)", () => {
  const here = new Vec3(0.5, 62.1, 0.5);
  const mother = adult(10, 2.5, 62.5, 0.5);
  const bot = fakeBot([mother, cub(11, 3.5, 62.5, 2.5)], here, ocean(4));
  const answer = bearAnswer(bot, [info(mother, here)], null, flee);
  assert.ok(answer);
  assert.equal(answer.name, "bear_pillar");
  assert.match(answer.why, /in the water no pillar \(the feet are in water .*\): onto the land at \(6, 63, 0\), 4 off, past 1 of them, then up a pillar out of its reach/);
  bearKnobs.land = false;
  bearKnobs.fight = false;
  const line = bearAnswer(bot, [info(mother, here)], null, flee);
  assert.ok(line);
  assert.equal(line.name, "flee");
  assert.match(line.why, /no pillar here \(the feet are in water .*\): away from it/);
});

test("15g: no land within BEAR_LAND_WITHIN: the fight with a sword carried (the owner's word), else the line's flight", () => {
  const here = new Vec3(0.5, 62.1, 0.5);
  const mother = adult(10, 2.5, 62.5, 0.5);
  const armed = fakeBot([mother, cub(11, 3.5, 62.5, 2.5)], here, ocean(BEAR_LAND_WITHIN + 4), ["iron_sword", "shield"]);
  const answer = bearAnswer(armed, [info(mother, here)], null, flee);
  assert.ok(answer);
  assert.equal(answer.name, "fight_close");
  assert.match(answer.why, /in the water no pillar \(the feet are in water .*\) and no land within 8: the fight, the shield up between blows/);
  bearKnobs.fight = false;
  const line = bearAnswer(armed, [info(mother, here)], null, flee);
  assert.ok(line);
  assert.equal(line.name, "flee");
  assert.match(line.why, /no pillar here \(the feet are in water/);
  bearKnobs.fight = true;
  const bare = bearAnswer(fakeBot([mother, cub(11, 3.5, 62.5, 2.5)], here, ocean(BEAR_LAND_WITHIN + 4)), [info(mother, here)], null, flee);
  assert.ok(bare);
  assert.equal(bare.name, "flee", "no weapon: the flight");
});

test("15g: a bear not yet coming: kept clear as before, land or no land", () => {
  const here = new Vec3(0.5, 62.1, 0.5);
  // 10 off, about its cub, not coming: walked off from as in 7o, land or no land.
  const off = adult(20, 10.5, 63, 0.5);
  const near = fakeBot([off, cub(21, 12.5, 63, 1.5)], here, ocean(4), ["iron_sword"]);
  const keep = bearAnswer(near, [info(off, here)], null, flee);
  assert.ok(keep);
  assert.equal(keep.name, "flee");
  assert.match(keep.why, /about its cub: kept clear/);
});

test("15g: on the ice, 7o's pillar as before (the land rule only in the water)", () => {
  const here = new Vec3(6.5, 63, 0.5);
  const mother = adult(10, 4.5, 63, 0.5);
  const bot = fakeBot([mother, cub(11, 5.5, 63, 2.5)], here, ocean(4), ["iron_sword", "shield"]);
  const answer = bearAnswer(bot, [info(mother, here)], null, flee);
  assert.ok(answer);
  assert.equal(answer.name, "bear_pillar");
  assert.match(answer.why, /up a pillar out of its reach, a flight does not outrun it \(2 up, out of their reach\)/);
  assert.doesNotMatch(answer.why, /onto the land/);
});

test("15g: a single block of ice in the water: the water beside it a floor at its top (2 up), not out of their reach already", () => {
  // The ice at y 62, the water's top cell y 62 all round, air from 63: the bot's feet at 63 on the ice.
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } => (y >= 63 ? { name: "air", boundingBox: "empty" } : x === 0 && z === 0 && y === 62 ? { name: "ice", boundingBox: "block" } : { name: "water", boundingBox: "empty" });
  const bear = [{ name: "polar_bear", height: 1.4 }];
  const opts = { carried: 64, digMs: (): number => 500 };
  const line = planPillar(lookup, { x: 0, y: 63, z: 0 }, bear, opts);
  assert.equal(line.ok, true);
  assert.equal(line.blocks, 0);
  assert.match(line.why, /out of their reach already \(no floor beside it within 3 under its feet\)/);
  const fix = planPillar(lookup, { x: 0, y: 63, z: 0 }, bear, { ...opts, waterFloor: true });
  assert.equal(fix.ok, true);
  assert.equal(fix.blocks, 2);
  assert.equal(fix.top, 65);
  // On a floe of ice the floor is the ice's top as before.
  const floe = (x: number, y: number, z: number): { name: string; boundingBox: string } => (y >= 63 ? { name: "air", boundingBox: "empty" } : y === 62 && Math.abs(x) <= 3 && Math.abs(z) <= 3 ? { name: "ice", boundingBox: "block" } : { name: "water", boundingBox: "empty" });
  assert.deepEqual([planPillar(floe, { x: 0, y: 63, z: 0 }, bear, opts).top, planPillar(floe, { x: 0, y: 63, z: 0 }, bear, { ...opts, waterFloor: true }).top], [65, 65]);
});
