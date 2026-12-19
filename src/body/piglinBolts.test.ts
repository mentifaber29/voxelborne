// bows3 (docs/phases/bows3.md): the pure decisions of piglinBolts.ts: crossbow piglins in 8v's cycle with armour and a shield,
// the loaded crossbow read as a draw.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { cycleKinds } from "./pillagers";
import { crossbowPiglinsInCycle, cycleKindsWithPiglins, cycleTakes, goldAtHand, loadedCrossbow, loadedDraws, piglinBoltKnobs, piglinHostile } from "./piglinBolts";
// netherGold.ts sets goldAtHand's read (its goldStep).
import "./netherGold";
import { drawingAt } from "./shield";
import { SKELETON_KINDS, shooterAnswer } from "./shooterFight";
import { provoke } from "./threats";

const ON = { cycle: true, loaded: true };
const OFF = { cycle: false, loaded: false };

/** A held item as prismarine-item makes it from the server's (its components by type). */
function item(name: string, components: Record<string, unknown> = {}): { name: string; componentMap: Map<string, { type: string; data: unknown }> } {
  return { name, componentMap: new Map(Object.entries(components).map(([type, data]) => [type, { type, data }])) };
}
// The component's data as 1.21.11's protocol has it (SlotComponent: { projectiles: Slot[] }), read on the server by the drill's probe.
const LOADED = item("crossbow", { charged_projectiles: { projectiles: [{ itemCount: 1, itemId: 1 }] } });
const EMPTY = item("crossbow", { charged_projectiles: { projectiles: [] } });
const PLAIN = item("crossbow");

let ids = 100;
function mob(name: string, held: unknown): Entity {
  return { id: ids++, name, heldItem: held, equipment: [held], position: { x: 0, y: 0, z: 0, distanceTo: () => 5 } } as unknown as Entity;
}
/** A bot wearing `head` (slot 5) and nothing else. */
function botWearing(head: string | null): Bot {
  const slots: Array<{ name: string } | null> = new Array(46).fill(null);
  if (head) slots[5] = { name: head };
  return { inventory: { slots }, entities: {}, on: () => undefined } as unknown as Bot;
}

test("bows3: with armour and a shield, crossbow piglins in 8v's cycle as 17a's pillager; the kinds' lists themselves unchanged", () => {
  assert.equal(crossbowPiglinsInCycle({ armour: "full", shield: true }, ON), true);
  assert.equal(crossbowPiglinsInCycle({ armour: "part", shield: true }, ON), true);
  assert.equal(crossbowPiglinsInCycle({ armour: "none", shield: true }, ON), false, "no armour: the other rules");
  assert.equal(crossbowPiglinsInCycle({ armour: "full", shield: false }, ON), false, "no shield: the other rules");
  assert.equal(crossbowPiglinsInCycle({ armour: "full", shield: true }, OFF), false, "the line");
  const kit = { armour: "full" as const, shield: true };
  const kinds = cycleKindsWithPiglins(cycleKinds(kit), kit, ON);
  assert.ok(kinds.has("piglin") && kinds.has("pillager") && kinds.has("skeleton"));
  assert.equal(cycleKindsWithPiglins(cycleKinds(kit), kit, ON), kinds, "one set per kinds set");
  assert.equal(cycleKindsWithPiglins(cycleKinds(kit), kit, OFF), cycleKinds(kit), "the line: the kinds as they were");
  assert.equal(cycleKindsWithPiglins(SKELETON_KINDS, { armour: "none", shield: true }, ON), SKELETON_KINDS);
  assert.equal(SKELETON_KINDS.has("piglin") || cycleKinds(kit).has("piglin"), false, "the skeleton kinds and 17a's untouched");
});

test("bows3: the cycle takes a piglin only with a crossbow and hostile (no gold worn, or provoked); every other kind by its name", () => {
  const kit = { armour: "full" as const, shield: true };
  const kinds = cycleKindsWithPiglins(cycleKinds(kit), kit, ON);
  const iron = botWearing("iron_helmet");
  const gold = botWearing("golden_helmet");
  const crossbow = mob("piglin", PLAIN);
  const sword = mob("piglin", item("golden_sword"));
  assert.equal(cycleTakes(iron, kinds, crossbow), true, "no gold worn: hostile, a crossbow");
  assert.equal(cycleTakes(iron, kinds, sword), false, "a golden sword: the melee rules (piglinPair.ts), one of the others");
  assert.equal(cycleTakes(gold, kinds, crossbow), false, "gold worn: neutral, never taken");
  assert.equal(piglinHostile(gold, crossbow), false);
  provoke(gold, crossbow);
  assert.equal(cycleTakes(gold, kinds, crossbow), true, "gold worn but it struck: hostile for 30 s");
  assert.equal(cycleTakes(iron, cycleKinds(kit), mob("piglin", PLAIN)), false, "the line's kinds: no piglin");
  assert.equal(cycleTakes(iron, kinds, mob("pillager", PLAIN)), true, "a pillager by its name, as before");
  assert.equal(cycleTakes(iron, kinds, mob("skeleton", item("bow"))), true);
  assert.equal(cycleTakes(iron, kinds, mob("zombie", null)), false);
  assert.equal(cycleTakes(iron, kinds, undefined), false);
});

test("bows3: in the Nether with a golden piece to put on now (carried, or its gold), the cycle and the loaded read leave the piglins to 15a's nether_gold", () => {
  const kit = { armour: "full" as const, shield: true };
  const kinds = cycleKindsWithPiglins(cycleKinds(kit), kit, ON);
  /** A bot in `dimension` wearing an iron helmet, carrying `carried` (the 36 slots from 9). */
  const carrying = (dimension: string, carried: Array<[string, number]>): Bot => {
    const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
    slots[5] = { name: "iron_helmet", count: 1 };
    carried.forEach(([name, count], i) => (slots[9 + i] = { name, count }));
    return { inventory: { slots, inventoryStart: 9, inventoryEnd: 45 }, game: { dimension }, entities: {}, on: () => undefined } as unknown as Bot;
  };
  const crossbow = mob("piglin", PLAIN);
  const helmet = carrying("the_nether", [["golden_helmet", 1]]);
  assert.equal(goldAtHand(helmet), true, "a golden helmet carried: it goes on");
  assert.equal(cycleTakes(helmet, kinds, crossbow), false);
  const ingots = carrying("the_nether", [["gold_ingot", 4], ["gold_nugget", 14], ["iron_pickaxe", 1]]);
  assert.equal(goldAtHand(ingots), true, "5 ingots' worth (15a's some): the helmet is made");
  assert.equal(cycleTakes(ingots, kinds, crossbow), false);
  const short = carrying("the_nether", [["gold_ingot", 4], ["iron_pickaxe", 1]]);
  assert.equal(goldAtHand(short), false, "4 ingots and a pickaxe: short of the helmet");
  assert.equal(cycleTakes(short, kinds, crossbow), true, "nothing to put on: the cycle");
  const overworld = carrying("overworld", [["golden_helmet", 1]]);
  assert.equal(goldAtHand(overworld), false, "not in the Nether: no gold rule");
  assert.equal(cycleTakes(helmet, kinds, mob("skeleton", item("bow"))), true, "other kinds as before");
  assert.equal(loadedDraws(helmet, mob("piglin", LOADED), ON), false, "the loaded hold not read: the guard's gaps let nether_gold put it on");
  assert.equal(loadedDraws(short, mob("piglin", LOADED), ON), true, "nothing to put on: the loaded hold read");
});

test("bows3: a loaded crossbow (charged_projectiles not empty) in a piglin's hand is drawn; a pillager's and the line's not", () => {
  assert.equal(loadedCrossbow({ heldItem: LOADED }), true);
  assert.equal(loadedCrossbow({ heldItem: EMPTY }), false, "charged_projectiles empty: unloaded");
  assert.equal(loadedCrossbow({ heldItem: PLAIN }), false, "no component: unloaded");
  assert.equal(loadedCrossbow({ heldItem: item("crossbow", { charged_projectiles: [{}] }) }), true, "the list as the data itself");
  assert.equal(loadedCrossbow({ heldItem: item("crossbow", { charged_projectiles: [] }) }), false, "an empty list as the data itself");
  assert.equal(loadedCrossbow({ heldItem: item("bow", { charged_projectiles: [{}] }) }), false, "not a crossbow");
  assert.equal(loadedCrossbow({ heldItem: null, equipment: [LOADED] }), true, "the equipment's main hand");
  const iron = botWearing("iron_helmet");
  const gold = botWearing("golden_helmet");
  assert.equal(loadedDraws(iron, mob("piglin", LOADED), ON), true);
  assert.equal(loadedDraws(iron, mob("piglin", EMPTY), ON), false);
  assert.equal(loadedDraws(iron, mob("pillager", LOADED), ON), false, "the round's case only: the pillager as before (a question to the owner)");
  assert.equal(loadedDraws(iron, mob("piglin", LOADED), OFF), false, "the line");
  const neutral = mob("piglin", LOADED);
  assert.equal(loadedDraws(gold, neutral, ON), false, "gold worn: a neutral piglin's loaded crossbow is aimed at another (a hoglin)");
  provoke(gold, neutral);
  assert.equal(loadedDraws(gold, neutral, ON), true, "gold worn but it struck: hostile, drawn");
});

test("bows3: the cycle's words name the crossbow piglins; without them the words as before", () => {
  const base = { others: 0, health: 20, armour: "full" as const, armed: true, shield: true, walls: false, engaged: true };
  assert.match(shooterAnswer({ ...base, shooters: 1, piglins: 1 })?.why ?? "", /^1 crossbow piglin in sight: the shield up until an arrow strikes it/);
  assert.equal(shooterAnswer({ ...base, shooters: 1, piglins: 1 })?.answer, "fight");
  assert.match(shooterAnswer({ ...base, shooters: 3, piglins: 3 })?.why ?? "", /^3 crossbow piglins in sight/);
  assert.match(shooterAnswer({ ...base, shooters: 4, pillagers: 1, piglins: 2 })?.why ?? "", /^1 skeleton and 1 pillager and 2 crossbow piglins in sight/);
  assert.match(shooterAnswer({ ...base, shooters: 3, pillagers: 1 })?.why ?? "", /^2 skeletons and 1 pillager in sight/, "17a's words as before");
  assert.match(shooterAnswer({ ...base, shooters: 1, pillagers: 1 })?.why ?? "", /^1 pillager in sight/, "17a's words as before");
  assert.match(shooterAnswer({ ...base, shooters: 2 })?.why ?? "", /^2 skeletons in sight/, "the skeletons' words as before");
  assert.equal(shooterAnswer({ ...base, shooters: 2, piglins: 2, health: 8 })?.answer, "flee", "low health: the flight, as from skeletons");
});

test("bows3: shield.ts drawingAt reads a living piglin's loaded crossbow as a draw (the hand let go), with the knob only; a dead one's not", () => {
  const near = (entities: unknown[]): Bot => ({ entity: { position: new Vec3(0, 64, 0) }, inventory: { slots: new Array(46).fill(null) }, entities: Object.fromEntries(entities.map((e, i) => [i + 2, e])) }) as unknown as Bot;
  const open = (): boolean => true;
  const piglin = (held: unknown, extra: Record<string, unknown> = {}) => ({ id: 2, name: "piglin", height: 1.95, position: new Vec3(7, 64, 0), metadata: Object.assign([], { 8: 0 }), heldItem: held, ...extra });
  const before = piglinBoltKnobs.loaded;
  try {
    piglinBoltKnobs.loaded = true;
    assert.equal(drawingAt(near([piglin(LOADED)]), open)?.name, "piglin", "loaded, the hand let go: drawn");
    assert.equal(drawingAt(near([piglin(EMPTY)]), open), null, "shot, not charging yet: not drawn");
    assert.equal(drawingAt(near([piglin(LOADED, { health: 0 })]), open), null, "dead, its body still there: not drawn");
    piglinBoltKnobs.loaded = false;
    assert.equal(drawingAt(near([piglin(LOADED)]), open), null, "the line: the hand's bit only");
  } finally {
    piglinBoltKnobs.loaded = before;
  }
});
