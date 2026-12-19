// Round 13i (docs/phases/13i.md): z11z-s3's 8 minutes held by two angry endermen that did not come (9 to 10 and 12 to 13 off,
// one in a pit 7 below), the bot in full gear: the pair in full gear is the hunt's to fight one at a time (12l's count), a wait
// for one that does not come ends (ComingWatch), and the angry ones it left do not hold the hunt.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { ComingWatch } from "./endermanFight";
import { ENDERMAN_FIGHT_MOST, angryPairInGear, endermanGroupKnobs } from "./endermanGroup";
import { APPROACH_FROM, NOT_COMING_BY, NOT_COMING_MS, OUT_OF_REACH_END_MS } from "./endermen";
import { GATHER_COMING_BY, GATHER_WAIT_MS, LEFT_AFTER_MS, stillLeft } from "./pearlHunt";
import { provoke } from "./threats";

const knobsWere = { ...endermanGroupKnobs };
afterEach(() => {
  Object.assign(endermanGroupKnobs, knobsWere);
});

test("the coming watch: one that does not come so much nearer within its time is stalled; coming nearer starts it again", () => {
  const w = new ComingWatch(1, 4000);
  assert.equal(w.stalled(9.8, 0), false, "the first feed");
  assert.equal(w.since(1000), 1000);
  assert.equal(w.stalled(9.5, 2000), false);
  assert.equal(w.stalled(9.8, 3999), false);
  assert.equal(w.stalled(9.8, 4000), true, "z11z-s3's 25016: 9.8 off for minutes");
  assert.equal(w.stalled(8.7, 4100), false, "1.1 nearer: coming");
  assert.equal(w.stalled(8.7, 8000), false);
  assert.equal(w.stalled(8.7, 8100), true);
  w.reset();
  assert.equal(w.since(9000), 0);
  assert.equal(w.stalled(20, 9000), false, "after a reset the first feed again");
  // The numbers: the fight's wait 4 s for 1 nearer, its end out of reach after 6 s, its walk to one from 16; the hunt's hold
  // 15 s for 2 nearer.
  assert.deepEqual([NOT_COMING_BY, NOT_COMING_MS, OUT_OF_REACH_END_MS, APPROACH_FROM, GATHER_COMING_BY, GATHER_WAIT_MS], [1, 4000, 6000, 16, 2, 15_000]);
});

test("one the hunt left is left a while unless at hand (the hold and the walk's watch count the others only)", () => {
  const left = new Map([[25016, 10_000 + LEFT_AFTER_MS]]);
  assert.equal(stillLeft(left, 25016, 9.8, 20_000), true);
  assert.equal(stillLeft(left, 25016, 3, 20_000), false, "at hand: fought again");
  assert.equal(stillLeft(left, 25016, 9.8, 10_000 + LEFT_AFTER_MS + 1), false, "after its time");
  assert.equal(stillLeft(left, 25043, 9.8, 20_000), false, "another one");
});

// A bot of the fields the pair's read asks (the open profile: every enderman known).
function fakeBot(gear: { helmet?: string; chest?: string; legs?: string; boots?: string; sword?: string; shield?: boolean }, endermen: Array<{ id: number; at: [number, number, number]; angry: boolean }>): Bot {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const registry = require("prismarine-registry")("1.21.11");
  const item = (name: string | undefined): unknown => (name ? { name, count: 1, type: registry.itemsByName[name]?.id ?? 0, maxDurability: registry.itemsByName[name]?.maxDurability ?? 0, durabilityUsed: 0 } : null);
  const slots: unknown[] = new Array(46).fill(null);
  slots[5] = item(gear.helmet);
  slots[6] = item(gear.chest);
  slots[7] = item(gear.legs);
  slots[8] = item(gear.boots);
  slots[36] = item(gear.sword);
  slots[45] = gear.shield ? item("shield") : null;
  const keys = registry.entitiesByName.enderman.metadataKeys as string[];
  const creepy = keys.indexOf("creepy");
  const stared = keys.indexOf("stared_at");
  const entities: Record<number, unknown> = {};
  for (const e of endermen) {
    const metadata: unknown[] = [];
    // 28a2 (gaze.ts angryAtBot): angry at the bot, its target a player (creepy) that is the bot (stared_at, no other player near).
    metadata[creepy] = e.angry;
    metadata[stared] = e.angry;
    entities[e.id] = { id: e.id, name: "enderman", type: "hostile", position: new Vec3(...e.at), metadata, isValid: true };
  }
  return {
    registry,
    entity: { id: 1, position: new Vec3(0, 64, 0) },
    entities,
    inventory: { slots, items: () => slots.filter((s) => s) },
    game: { dimension: "the_nether" }
  } as unknown as Bot;
}

const FULL = { helmet: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", boots: "iron_boots", sword: "iron_sword", shield: true };

test("the pair in full gear: two angry endermen known (12l's count), the hunt's to fight one at a time; not without full gear, not three", () => {
  assert.equal(ENDERMAN_FIGHT_MOST, 2);
  // z11z-s3 at 10052 s: 25016 9.8 off, another 13 off, both angry; the kit full (golden helmet, iron, an iron sword, a shield).
  const two = [
    { id: 25016, at: [-2.6, 57, 5.3] as [number, number, number], angry: true },
    { id: 25043, at: [10, 64, 8] as [number, number, number], angry: true }
  ];
  const pair = angryPairInGear(fakeBot(FULL, two));
  assert.ok(pair, "the pair");
  assert.deepEqual(pair.map((e: Entity) => e.id), [25016, 25043], "nearest first");
  assert.equal(angryPairInGear(fakeBot({ ...FULL, sword: "stone_sword" }, two)), null, "a stone sword: not full gear");
  assert.equal(angryPairInGear(fakeBot({ ...FULL, shield: false }, two)), null, "no shield");
  // 15c (the owner's word of 2026-12-01: against endermen one armour piece less too): no helmet, 13 points, is the enderman
  // kit (endermanGroup.ts endermanKit); two pieces less is not; the line's 15 by the knob.
  assert.equal(angryPairInGear(fakeBot({ ...FULL, helmet: undefined }, two))?.length, 2, "no helmet: 13 points, 15c's kit");
  assert.equal(angryPairInGear(fakeBot({ ...FULL, helmet: undefined, boots: undefined }, two)), null, "no helmet nor boots: 11 points");
  endermanGroupKnobs.kitArmour = 15;
  assert.equal(angryPairInGear(fakeBot({ ...FULL, helmet: undefined }, two)), null, "no helmet: 13 points, the line's 15");
  endermanGroupKnobs.kitArmour = knobsWere.kitArmour;
  assert.equal(angryPairInGear(fakeBot(FULL, [two[0]])), null, "one alone: the old way (angryAlone)");
  assert.equal(angryPairInGear(fakeBot(FULL, [...two, { id: 3, at: [0, 64, 12], angry: true }])), null, "three: more than the count");
  assert.equal(angryPairInGear(fakeBot(FULL, [...two, { id: 3, at: [0, 64, 12], angry: false }]))?.length, 2, "a calm one beside is no third");
  assert.equal(angryPairInGear(fakeBot(FULL, [two[0], { id: 25043, at: [10, 64, 8], angry: false }])), null, "the other calm");
  // Provoked by the bot (its blow) counts as angry, as in the group's read.
  const b = fakeBot(FULL, [two[0], { id: 25043, at: [10, 64, 8], angry: false }]);
  provoke(b, (b.entities as Record<number, Entity>)[25043]);
  assert.equal(angryPairInGear(b)?.length, 2, "provoked");
  // Beyond the hunt's 32: not known about here.
  assert.equal(angryPairInGear(fakeBot(FULL, [two[0], { id: 25043, at: [40, 64, 0], angry: true }])), null);
  // The one fought counts whether the eyes have it this moment or not (the drill: out of view on the walk to it, the pair
  // read as one, the other's anger stopped the fight). The open profile knows every one, so one known of two is made here by
  // a third that is calm: the fought one passed in is counted with the one known.
  const seen = fakeBot(FULL, [two[0], { id: 25043, at: [10, 64, 8], angry: true }]);
  assert.equal(angryPairInGear(seen, 32, 25043)?.length, 2, "both known: the same");
  const one = fakeBot(FULL, [two[0]]);
  (one.entities as Record<number, unknown>)[25043] = { id: 25043, name: "enderman", position: new Vec3(40, 64, 0), metadata: (() => { const m: unknown[] = []; const k = (one.registry as unknown as { entitiesByName: Record<string, { metadataKeys: string[] }> }).entitiesByName.enderman.metadataKeys; m[k.indexOf("creepy")] = m[k.indexOf("stared_at")] = true; return m; })(), isValid: true };
  assert.equal(angryPairInGear(one), null, "the fought one beyond the read: one");
  assert.equal(angryPairInGear(one, 32, 25043)?.length, 1, "counted with it: a pair (the list holds the one known)");
  // 10u's knobs for the server tests: no pair under "nook" or "flee".
  endermanGroupKnobs.answer = "nook";
  assert.equal(angryPairInGear(fakeBot(FULL, two)), null);
});
