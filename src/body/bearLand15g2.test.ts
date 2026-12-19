// Round 15g2 (docs/phases/15g2.md), the owner's word on 15g's measure (2026-12-01): "let him fight against 2 polar bears instead
// of fleeing". bearAnswer.ts `bearKnobs.landFight`: on land or ice where 7o's pillar does not go up, up to BEAR_FIGHT_UP_TO adults
// coming, in the full kit (an iron sword or better, a shield, the armour read full): the fight; the pillar first where it goes
// up; three or more, or less gear, the flight; the keep-clear walk before one comes as before.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { BEAR_FIGHT_UP_TO, bearAnswer, bearKnobs } from "./bearAnswer";
import type { EntityInfo } from "./observe";

type Fake = { id: number; name: string; type: string; position: Vec3; metadata: object[] };
const adult = (id: number, x: number, y: number, z: number): Fake => ({ id, name: "polar_bear", type: "animal", position: new Vec3(x, y, z), metadata: [] });
const cub = (id: number, x: number, y: number, z: number): Fake => {
  const m: object[] = [];
  (m as unknown[])[16] = true;
  return { id, name: "polar_bear", type: "animal", position: new Vec3(x, y, z), metadata: m };
};

const STATES = ["air", "water", "ice"];
/** An ice field at y 62 (the feet at 63) round the bot, the water beyond 12 across. */
const field = (p: Vec3): { name: string; boundingBox: string } => {
  const at = p.floored();
  if (at.y >= 63) return { name: "air", boundingBox: "empty" };
  if (at.y === 62 && Math.abs(at.x) <= 12 && Math.abs(at.z) <= 12) return { name: "ice", boundingBox: "block" };
  return { name: "water", boundingBox: "empty" };
};

interface Kit {
  armour?: string[];
  sword?: string | null;
  shield?: boolean;
  blocks?: number;
}

/** The z15a-s1 kit by default: full iron worn, an iron sword, a shield in the off hand, no blocks for a pillar. */
function fakeBot(entities: Fake[], at: Vec3, kit: Kit = {}): Bot {
  const bot = new EventEmitter() as unknown as Bot;
  const self = { id: 1, position: at };
  const all: Record<number, unknown> = { 1: self };
  for (const e of entities) all[e.id] = e;
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  (kit.armour ?? ["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots"]).forEach((name, i) => (slots[5 + i] = { name, count: 1 }));
  const sword = kit.sword === undefined ? "iron_sword" : kit.sword;
  if (sword) slots[36] = { name: sword, count: 1 };
  if (kit.shield ?? true) slots[45] = { name: "shield", count: 1 };
  const blocks = kit.blocks ?? 0;
  if (blocks > 0) slots[37] = { name: "netherrack", count: blocks };
  const world = { getBlockStateId: (p: Vec3) => STATES.indexOf(field(p).name) };
  const registry = { blocksByStateId: STATES.map((name) => ({ name, boundingBox: name === "ice" ? "block" : "empty" })) };
  const items = (): Array<{ name: string; count: number }> => slots.slice(9, 45).filter((i): i is { name: string; count: number } => !!i);
  Object.assign(bot, { entity: self, entities: all, inventory: { slots, items }, blockAt: field, world, registry });
  return bot;
}

const info = (e: Fake, from: Vec3): EntityInfo => ({ id: e.id, name: e.name, kind: "hostile", position: { x: e.position.x, y: e.position.y, z: e.position.z }, distance: Math.round(e.position.distanceTo(from) * 10) / 10 });
const flee = async (): Promise<string> => "fled";
const here = new Vec3(0.5, 63, 0.5);
/** `n` adults coming (3 to 4 off on the ice), each with its cub behind it. */
function bearsAt(n: number): Fake[] {
  const out: Fake[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n;
    out.push(adult(10 + 2 * i, 0.5 + 3.5 * Math.cos(a), 63, 0.5 + 3.5 * Math.sin(a)), cub(11 + 2 * i, 0.5 + 5 * Math.cos(a), 63, 0.5 + 5 * Math.sin(a)));
  }
  return out;
}
const adultsOf = (list: Fake[]): EntityInfo[] => list.filter((e) => !(e.metadata as unknown[])[16]).map((e) => info(e, here));

afterEach(() => {
  bearKnobs.landFight = true;
  bearKnobs.tread = true;
});

test("15g2: on the ice, no blocks for a pillar, one or two adults coming, the full kit: the fight, not the flight (the line: away)", () => {
  for (const n of [1, BEAR_FIGHT_UP_TO]) {
    const list = bearsAt(n);
    const bot = fakeBot(list, here);
    const answer = bearAnswer(bot, adultsOf(list), null, flee);
    assert.ok(answer);
    assert.equal(answer.name, "fight_close", `${n} bears`);
    assert.match(answer.why, /no pillar here \(0 blocks carried, 2 wanted\): .* in the full kit, the fight, the shield up between blows/);
    bearKnobs.landFight = false;
    const line = bearAnswer(bot, adultsOf(list), null, flee);
    bearKnobs.landFight = true;
    assert.ok(line);
    assert.equal(line.name, "flee");
    assert.match(line.why, /no pillar here \(0 blocks carried, 2 wanted\): away from it/);
  }
});

test("15g2: three adults coming, or less than the full kit: the flight as before", () => {
  const three = bearsAt(3);
  const answer = bearAnswer(fakeBot(three, here), adultsOf(three), null, flee);
  assert.ok(answer);
  assert.equal(answer.name, "flee", "three bears");
  const two = bearsAt(2);
  const kits: Array<[string, Kit]> = [
    ["no shield", { shield: false }],
    ["a stone sword", { sword: "stone_sword" }],
    ["no weapon", { sword: null }],
    ["iron boots only (7o's death)", { armour: ["", "", "", "iron_boots"] }]
  ];
  for (const [what, kit] of kits) {
    const a = bearAnswer(fakeBot(two, here, kit), adultsOf(two), null, flee);
    assert.ok(a);
    assert.equal(a.name, "flee", what);
  }
});

test("15g2: blocks carried on the ice: 7o's pillar first; a bear not yet coming: kept clear as before", () => {
  const two = bearsAt(2);
  const pillar = bearAnswer(fakeBot(two, here, { blocks: 64 }), adultsOf(two), null, flee);
  assert.ok(pillar);
  assert.equal(pillar.name, "bear_pillar");
  assert.match(pillar.why, /up a pillar out of its reach, a flight does not outrun it \(2 up, out of their reach\)/);
  const far = [adult(30, 10.5, 63, 0.5), cub(31, 12.5, 63, 0.5)];
  const keep = bearAnswer(fakeBot(far, here), adultsOf(far), null, flee);
  assert.ok(keep);
  assert.equal(keep.name, "flee");
  assert.match(keep.why, /about its cub: kept clear/);
});
