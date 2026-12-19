// Round 20e3 (docs/phases/20e3.md), the owner's word on 20e2's question 4 (2026-12-04): with no weapon among cave spiders (or
// other melee mobs in a mineshaft corridor) and no sword to be made, the pickaxe's stand instead of a flight into the corridor's
// dead ends. The pure decisions of pickaxeFight.ts: when the stand is read (readPickaxeFoes), the mineshaft read on z20a-s1's
// corridor (the fixture 20e-z20a-s1-webs as at 348.28), the kinds a web's walk waits for (pickaxeKindsOnly) and the strike's gap.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { EntityInfo } from "./observe";
import { NONE_COMING, PICKAXE_CHARGE_MS, SWORD_STRIKE_MS, mineshaftMark, mineshaftNear, pickaxeKindsOnly, readPickaxeFoes, strikeGapMs } from "./pickaxeFight";
import { siteLookup } from "./testing/siteFixture";
import { atTheStart } from "./testing/site20e";

let ids = 1;
const mob = (name: string, distance: number): EntityInfo => ({ id: ids++, name, kind: "hostile", position: { x: distance, y: 0, z: 0 }, distance });
const bare = { weapon: null, pickaxe: "iron_pickaxe", swordPossible: () => false, mineshaft: () => true };
const all = (): boolean => true;
const none = (): boolean => false;

test("20e3 readPickaxeFoes: two cave spiders at hand, no weapon, none to be made, an iron pickaxe: the stand, nearest first", () => {
  const a = mob("cave_spider", 0.7);
  const b = mob("cave_spider", 0.8);
  const r = readPickaxeFoes([a, b], bare, all, none);
  assert.equal(typeof r, "object");
  if (typeof r === "string") return;
  assert.deepEqual(r.foes.map((e) => e.id), [a.id, b.id]);
  assert.equal(r.pickaxe, "iron_pickaxe");
  assert.equal(r.mineshaft, false, "cave spiders anywhere: the mineshaft not asked");
  assert.match(r.why, /no weapon and none to be made of what is carried: fought with the iron_pickaxe where the bot stands/);
  assert.match(r.why, /does not shake them\)$/);
});

test("20e3 readPickaxeFoes: refused with a weapon, without a pickaxe, with a sword to be made, none near", () => {
  const spider = [mob("cave_spider", 1.5)];
  assert.equal(readPickaxeFoes(spider, { ...bare, weapon: "stone_sword" }, all, none), "a weapon carried");
  assert.equal(readPickaxeFoes(spider, { ...bare, pickaxe: null }, all, none), "no pickaxe carried");
  assert.equal(readPickaxeFoes(spider, { ...bare, swordPossible: () => true }, all, none), "a sword to be made of what is carried");
  assert.equal(readPickaxeFoes([mob("cave_spider", 12)], bare, all, none), "none within 10");
});

test("20e3 readPickaxeFoes: a creeper or a shooter seeing the bot: the line's answers (flee first)", () => {
  assert.equal(readPickaxeFoes([mob("cave_spider", 1), mob("creeper", 6)], bare, all, none), "creeper 6 blocks away");
  const skeleton = mob("skeleton", 14);
  assert.equal(readPickaxeFoes([mob("cave_spider", 1), skeleton], bare, all, (e) => e.id === skeleton.id), "skeleton 14 blocks away");
  // A skeleton out of sight 14 off is beyond PICKAXE_NEAR and not a shooter seeing the bot: not counted.
  assert.equal(typeof readPickaxeFoes([mob("cave_spider", 1), mob("skeleton", 14)], bare, all, none), "object");
});

test("20e3 readPickaxeFoes: the melee kinds only in a mineshaft corridor; other kinds refused", () => {
  const zombies = [mob("zombie", 1.2), mob("zombie", 3)];
  const inShaft = readPickaxeFoes(zombies, bare, all, none);
  assert.equal(typeof inShaft, "object");
  if (typeof inShaft !== "string") {
    assert.equal(inShaft.mineshaft, true);
    assert.match(inShaft.why, /the mineshaft's corridors end in rock\)$/);
  }
  assert.equal(readPickaxeFoes(zombies, { ...bare, mineshaft: () => false }, all, none), "zombie 1.2 blocks away, not in a mineshaft corridor");
  assert.equal(readPickaxeFoes([mob("cave_spider", 1), mob("zombie", 4)], { ...bare, mineshaft: () => false }, all, none), "zombie 4 blocks away, not in a mineshaft corridor");
  assert.equal(readPickaxeFoes([mob("cave_spider", 1), mob("enderman", 4)], bare, all, none), "enderman 4 blocks away");
  assert.equal(readPickaxeFoes([mob("vindicator", 2)], bare, all, none), "vindicator 2 blocks away");
});

test("20e3 readPickaxeFoes: the kinds about and none can hurt the bot within 8 yet: NONE_COMING (no flight, no stand)", () => {
  assert.equal(readPickaxeFoes([mob("cave_spider", 3)], bare, none, none), NONE_COMING);
  assert.equal(readPickaxeFoes([mob("cave_spider", 9)], bare, all, none), NONE_COMING);
  // The mineshaft asked once for many of the melee kinds.
  let asked = 0;
  readPickaxeFoes([mob("zombie", 2), mob("husk", 3), mob("spider", 4)], { ...bare, mineshaft: () => (asked++, true) }, all, none);
  assert.equal(asked, 1);
});

test("20e3 mineshaftNear on z20a-s1's corridor (fixture 20e-z20a-s1-webs): where the box hung, the stand's place and by the spawner: a mineshaft", () => {
  const look = siteLookup(atTheStart());
  const nameAt = (x: number, y: number, z: number): string | undefined => look(new Vec3(x, y, z))?.name;
  assert.equal(mineshaftNear(nameAt, { x: 3752, y: -7, z: 16279 }), true, "where the line's box hung in the webs");
  assert.equal(mineshaftNear(nameAt, { x: 3751, y: -7, z: 16277 }), true, "where the fix's stand fought");
  assert.equal(mineshaftNear(nameAt, { x: 3752, y: -7, z: 16285 }), true, "by the spawner");
  const stone = (): string => "stone";
  assert.equal(mineshaftNear(stone, { x: 0, y: 0, z: 0 }), false, "solid stone round");
  assert.equal(mineshaftNear((x, y, z) => (x === 4 && y === 3 && z === -4 ? "rail" : "stone"), { x: 0, y: 0, z: 0 }), true, "a rail at the box's corner");
  assert.equal(mineshaftNear((x, y, z) => (x === 5 && y === 0 && z === 0 ? "rail" : "stone"), { x: 0, y: 0, z: 0 }), false, "a rail 5 off: not near");
  assert.equal(mineshaftMark("minecraft:iron_chain"), true);
  assert.equal(mineshaftMark("oak_fence"), false, "a fence alone is not a mineshaft's (villages)");
});

test("20e3 pickaxeKindsOnly: cave spiders anywhere, the melee kinds in a mineshaft, nothing else, none at hand false", () => {
  assert.equal(pickaxeKindsOnly(["cave_spider"], () => false), true);
  assert.equal(pickaxeKindsOnly(["cave_spider", "zombie"], () => false), false);
  assert.equal(pickaxeKindsOnly(["cave_spider", "zombie"], () => true), true);
  assert.equal(pickaxeKindsOnly(["skeleton"], () => true), false);
  assert.equal(pickaxeKindsOnly([], () => true), false);
});

test("20e3 strikeGapMs: a pickaxe waits its full charge with the knob on; a sword and the knob off: the line's 650 ms", () => {
  assert.equal(strikeGapMs("iron_pickaxe", true), PICKAXE_CHARGE_MS);
  assert.ok(PICKAXE_CHARGE_MS >= 1000 / 1.2, "a pickaxe's attack speed 1.2: 833 ms");
  assert.equal(strikeGapMs("iron_sword", true), SWORD_STRIKE_MS);
  assert.equal(strikeGapMs(null, true), SWORD_STRIKE_MS);
  assert.equal(strikeGapMs("iron_pickaxe", false), SWORD_STRIKE_MS, "the line");
});
