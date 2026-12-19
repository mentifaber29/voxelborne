// Round 8o, the death of z4f-s6 (silverfish in a one-wide tunnel of a mountain's infested stone): silverfish are no part
// of a crowd (plainCrowd.ts), and at the flee health with silverfish at hand and nothing else near a bot with a weapon
// fights them on (silverfish.ts silverfishToFight); every other read as before.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { EntityInfo } from "./observe";
import { SILVERFISH_MOST, inCrowd, silverfishCrowd } from "./plainCrowd";
import { readDanger } from "./reflexes";
import { shieldKind } from "./shield";
import { SILVERFISH_AT_HAND, silverfishToFight } from "./silverfish";

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance });
const kindOf = (e: EntityInfo) => shieldKind(e as never);
const all = (): boolean => true;
const none = (): boolean => false;
const full = { health: 20, burning: false, withering: false };

test("8o: z4f-s6's crowd cut (four silverfish 0.5 to 1.4 off, no armour, health 19): no group now; four zombies still one", () => {
  const four = (name: string): EntityInfo[] => [info(name, 0.5), info(name, 0.8), info(name, 1.1), info(name, 1.4)];
  const silverfish = readDanger(four("silverfish"), kindOf, all, all, { ...full, health: 19 });
  assert.equal(silverfish.flee, false);
  assert.equal(silverfish.crowd, undefined);
  assert.equal(silverfish.score, 0);
  // The run's second read (25.161: three at hand) and a crowd of seven (the server test's line): none either.
  assert.equal(readDanger(four("silverfish").slice(0, 3), kindOf, all, all, full).flee, false);
  assert.equal(readDanger([...four("silverfish"), ...four("silverfish").slice(0, 3)], kindOf, all, all, full).flee, false);
  // The 7z crowd as it was: zombies, endermites.
  assert.equal(readDanger(four("zombie"), kindOf, all, all, full).crowd, 4);
  assert.equal(readDanger(four("endermite"), kindOf, all, all, full).crowd, 4);
  // Silverfish beside zombies count for nothing: two zombies and two silverfish no crowd, three zombies and a silverfish one of 3.
  assert.equal(readDanger([info("zombie", 0.6), info("silverfish", 0.7), info("zombie", 1), info("silverfish", 1.2)], kindOf, all, all, full).flee, false);
  assert.equal(readDanger([info("zombie", 0.6), info("silverfish", 0.7), info("zombie", 1), info("zombie", 1.2)], kindOf, all, all, full).crowd, 3);
  assert.equal(inCrowd(info("silverfish", 1), "plain"), false);
});

test("8o: at the flee health, silverfish at hand, nothing else near, a weapon: fought on (the nearest at hand)", () => {
  // z4f-s6 at 25.30: health 11, four silverfish 0.4 to 0.9 off, a stone sword.
  const run = [info("silverfish", 0.4), info("silverfish", 0.6), info("silverfish", 0.6), info("silverfish", 0.9)];
  assert.equal(silverfishToFight(run, "stone_sword", all, none)?.id, run[0].id);
  // Any weapon of the fights' (chooseWeapon: a sword or an axe).
  assert.equal(silverfishToFight(run, "wooden_axe", all, none)?.id, run[0].id);
  // More of them further off (coming out of the stone) change nothing.
  assert.equal(silverfishToFight([...run, info("silverfish", 5), info("silverfish", 7.5)], "stone_sword", all, none)?.id, run[0].id);
  // At hand is within 3.5; the one that hit the bot, wherever it is now.
  assert.equal(SILVERFISH_AT_HAND, 3.5);
  const far = [info("silverfish", 4.2), info("silverfish", 6)];
  assert.equal(silverfishToFight(far, "stone_sword", all, none), null);
  assert.equal(silverfishToFight(far, "stone_sword", all, none, far[1].id)?.id, far[1].id);
  // One it cannot reach nor see (behind the stone) is none of them.
  const unseen = info("silverfish", 1);
  assert.equal(silverfishToFight([unseen], "stone_sword", (e) => e.id !== unseen.id, none), null);
});

test("8o: the low-health rules as before: no weapon, another mob within 8, a shooter seeing it within 16", () => {
  const run = (): EntityInfo[] => [info("silverfish", 0.4), info("silverfish", 0.6)];
  assert.equal(silverfishToFight(run(), null, all, none), null, "no weapon: the flight or the walls as before");
  for (const other of ["zombie", "spider", "creeper", "endermite", "cave_spider"]) assert.equal(silverfishToFight([...run(), info(other, 6)], "stone_sword", all, none), null, other);
  // A zombie beyond 8 or out of reach and sight changes nothing.
  assert.equal(silverfishToFight([...run(), info("zombie", 9)], "stone_sword", all, none)?.name, "silverfish");
  const behind = info("zombie", 5);
  assert.equal(silverfishToFight([...run(), behind], "stone_sword", (e) => e.id !== behind.id, none)?.name, "silverfish");
  // A skeleton that sees the bot within 16: none (the shooter rules); out of its sight, or beyond 16: fought on.
  const skeleton = info("skeleton", 12);
  const sees = (e: EntityInfo): boolean => e.id === skeleton.id;
  assert.equal(silverfishToFight([...run(), skeleton], "stone_sword", (e) => e.name === "silverfish", sees), null);
  assert.equal(silverfishToFight([...run(), skeleton], "stone_sword", (e) => e.name === "silverfish", none)?.name, "silverfish");
  assert.equal(silverfishToFight([...run(), info("skeleton", 20)], "stone_sword", (e) => e.name === "silverfish", (e) => e.name === "skeleton")?.name, "silverfish");
  // The dragon is never of it (left to the program).
  assert.equal(silverfishToFight([...run(), info("ender_dragon", 6)], "stone_sword", all, none)?.name, "silverfish");
});

test("8o: the measured most: silverfish at hand a group to run from only past the 12 measured", () => {
  assert.equal(SILVERFISH_MOST, 12);
  for (const n of [0, 1, 3, 4, 8, 12]) assert.equal(silverfishCrowd(n), false, String(n));
  assert.equal(silverfishCrowd(13), true);
});

test("8o: the most in the group read: twelve at hand fought, thirteen a group; beyond 3 off none at hand; not with crowdOff; zombies beside them as before", () => {
  const n = (k: number, d = 0.6): EntityInfo[] => Array.from({ length: k }, (_, i) => info("silverfish", d + (i % 12) * 0.2));
  assert.equal(readDanger(n(12), kindOf, all, all, full).flee, false);
  assert.equal(readDanger(n(12), kindOf, all, all, { ...full, health: 5, burning: true }).flee, false, "at any health (the low-health fight then)");
  const thirteen = readDanger(n(13), kindOf, all, all, full);
  assert.equal(thirteen.flee, true);
  assert.equal(thirteen.crowd, 13);
  assert.equal(readDanger(n(13), kindOf, all, all, { ...full, crowdOff: true }).flee, false, "6a's passage, 7h's closed place: their rules");
  assert.equal(readDanger(n(13, 3.2), kindOf, all, all, full).flee, false, "beyond 3 off");
  // Zombies beside them: the zombies' crowd as before, the silverfish not counted into it.
  assert.equal(readDanger([...n(2), info("zombie", 1), info("zombie", 1.2)], kindOf, all, all, full).flee, false);
  assert.equal(readDanger([...n(2), info("zombie", 1), info("zombie", 1.2), info("zombie", 1.4)], kindOf, all, all, full).crowd, 3);
});
