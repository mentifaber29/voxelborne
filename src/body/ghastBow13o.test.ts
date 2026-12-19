// Round 13o (docs/phases/13o.md): z12g-s7 (snap-09d23ace, server 7, 104.0 min, "tried to swim in lava"): the fortress search's
// walk towered the bot 4 up at the lava sea's rim and bridged south from there one block wide, 10 over the sea; a ghast's
// fireball from 50 off struck it at the bridge's end, no reaction (beside a walk), its burst threw it 4.2 off the end into the
// sea. Offline here: the edge step (edgeStep.ts) and the push at the bridge's end on the fixture 13o-z12g-s7-rim (the death's
// world; the last walk's tower and bridge as they stood), the owner's bow against ghasts (bowLock.ts lockFreeFor, ghastBow.ts
// ghastStandWhy and sureShotWhy), and the bow before the Nether (earlyGear.ts bowPlan).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { carriesBow } from "./archery";
import { bowHeldBack, bowLockReason, lockFreeFor, setEndRun } from "./bowLock";
import { bowKitKnobs } from "./bowKit";
import { BOW_STRING, bowPlan, earlyGearPlan, type GearView } from "./earlyGear";
import { edgeStepNow } from "./edgeStep";
import { pushCarriesOver } from "./fightEdge";
import { GHAST_BOW_REACH, GHAST_SURE_REACH, SURE_SIDE, ghastBowKnobs, ghastStandWhy, launchAt, sureShotWhy } from "./ghastBow";
import { OPEN_HIT_KEEP } from "./ghastDodge";
import { readSite, siteLookup } from "./testing/siteFixture";

const PLACE = siteLookup(readSite("13o-z12g-s7-rim"));
const lookup = (p: Vec3): { name: string; boundingBox: string } | null => PLACE(p.floored()) as never;
const RESIST = (name: string): number => (name === "netherrack" ? 0.4 : name === "air" || name === "cave_air" || name === "fire" ? 0 : 6);
/** The run's ghast at the hit (the hurt's cause), its eyes 2.6 over it. */
const GHAST = { x: 438.2, y: 40.9, z: 1642.9 };
const EYES = { x: GHAST.x, y: GHAST.y + 2.6, z: GHAST.z };
/** The bridge's end where the fireball struck, and the tower's top it was walked from. */
const STRUCK = { x: 416.5, y: 41, z: 1687.8 };
const TOWER = { x: 416.5, y: 41, z: 1686.5 };

test("13o: the place as the death left it: the tower and the bridge one block wide at y 40 over the lava sea (its top at y 31)", () => {
  for (const z of [1686, 1687, 1688]) assert.equal(lookup(new Vec3(416, 40, z))?.name, "cobblestone", `the bridge at z ${z}`);
  assert.equal(lookup(new Vec3(416, 40, 1689))?.name, "air", "the bridge's end");
  for (const x of [415, 417]) assert.equal(lookup(new Vec3(x, 40, 1687))?.name, "air", `one block wide (x ${x})`);
  assert.match(lookup(new Vec3(416, 31, 1692))?.name ?? "", /lava/, "the sea where the bot fell in");
  assert.match(lookup(new Vec3(416, 29, 1692))?.name ?? "", /lava/, "3 deep there");
});

test("13o: at the bridge's end the burst's push along the shot's way carries the bot over the edge (10v's PUSH_KEEP), at the tower's top too with an open hit (OPEN_HIT_KEEP)", () => {
  const way = { x: STRUCK.x - EYES.x, z: STRUCK.z - EYES.z };
  assert.equal(pushCarriesOver(lookup, STRUCK, way, 20), true);
  assert.equal(pushCarriesOver(lookup, TOWER, { x: TOWER.x - EYES.x, z: TOWER.z - EYES.z }, 20, OPEN_HIT_KEEP), true);
});

test("13o: edgeStepNow: the bridge step (sneak and back), the edge held (sneak), the tower (a jump in place) hold the bot; a walk with a key on and no sneak moves on", () => {
  const keys = (on: Partial<Record<"forward" | "back" | "left" | "right" | "jump" | "sprint" | "sneak", boolean>>) => ({ controlState: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false, ...on } }) as unknown as Bot;
  assert.match(edgeStepNow(keys({ back: true, sneak: true })) ?? "", /bridge step/);
  assert.match(edgeStepNow(keys({ sneak: true })) ?? "", /sneaking at an edge/);
  assert.match(edgeStepNow(keys({ jump: true })) ?? "", /tower/);
  assert.equal(edgeStepNow(keys({ forward: true })), null);
  assert.equal(edgeStepNow(keys({ forward: true, jump: true, sprint: true })), null, "a jump forward moves on");
  assert.equal(edgeStepNow(keys({ back: true })), null);
});

function fakeBot(arrows: number, dimension = "minecraft:the_nether"): Bot {
  const slots: Array<{ name: string; count: number } | null> = Array(46).fill(null);
  slots[36] = { name: "bow", count: 1 };
  if (arrows > 0) slots[37] = { name: "arrow", count: arrows };
  return { inventory: { slots }, game: { dimension } } as unknown as Bot;
}

test("13o, the owner's word: in an End run the bow lock leaves the bow free against a ghast, and only a ghast", () => {
  const bot = fakeBot(16);
  setEndRun(bot, true);
  assert.ok(bowLockReason(bot), "locked in the Nether under 64");
  assert.ok(bowLockReason(bot, { name: "blaze" }), "a blaze keeps the lock");
  assert.ok(bowLockReason(bot, "skeleton"), "a skeleton keeps the lock");
  assert.equal(bowLockReason(bot, { name: "ghast" }), null);
  assert.equal(bowLockReason(bot, "ghast"), null);
  assert.equal(carriesBow(bot, { name: "ghast" }), true);
  assert.equal(carriesBow(bot, { name: "blaze" }), false);
  assert.equal(carriesBow(bot), false, "with no target named the lock holds");
  assert.equal(bowHeldBack(bot, "a shot at a ghast", { name: "ghast" }), null);
  assert.equal(lockFreeFor("ghast"), true);
  assert.equal(lockFreeFor({ name: "wither_skeleton" }), false);
  assert.equal(lockFreeFor(null), false);
});

test("13o: ghastStandWhy on z12g-s7's place: the bridge's end and the tower's top are no stand (the open hit's push over the edge); a stand in the open floor back from the rim is", () => {
  assert.match(ghastStandWhy(lookup, RESIST, STRUCK, EYES, 20) ?? "", /open hit's push from the ghast carries the bot over a deadly edge within 5/);
  assert.match(ghastStandWhy(lookup, RESIST, TOWER, EYES, 20) ?? "", /push/);
  assert.equal(ghastStandWhy(lookup, RESIST, STRUCK, EYES, 20, false), "not on the ground");
  // The netherrack floor at the tower's foot, north of it (its top at y 37), back from the rim.
  const shelf = [
    { x: 416.5, y: 37, z: 1684.5 },
    { x: 414.5, y: 37, z: 1684.5 }
  ];
  const clear = shelf.filter((p) => lookup(new Vec3(p.x, p.y - 1, p.z))?.boundingBox === "block" && lookup(new Vec3(p.x, p.y, p.z))?.boundingBox === "empty" && ghastStandWhy(lookup, RESIST, p, EYES, 20) === null);
  assert.equal(clear.length, 2, `a stand back from the rim passes: ${shelf.map((p) => `${p.x},${p.y},${p.z}: ${lookup(new Vec3(p.x, p.y - 1, p.z))?.name}/${lookup(new Vec3(p.x, p.y, p.z))?.name} ${ghastStandWhy(lookup, RESIST, p, EYES, 20)}`).join("; ")}`);
});

test("13o: ghastStandWhy: fire at the body or lava under the feet, a weak floor over lava", () => {
  const solid = { name: "stone", boundingBox: "block" };
  const air = { name: "air", boundingBox: "empty" };
  const flat = (p: Vec3): { name: string; boundingBox: string } => (p.y < 64 ? solid : air);
  const feet = { x: 0.5, y: 64, z: 0.5 };
  const eyes = { x: 30, y: 66, z: 0.5 };
  assert.equal(ghastStandWhy(flat, RESIST, feet, eyes, 20), null, "a flat stone floor");
  const fire = (p: Vec3) => (p.x === 0 && p.y === 64 && p.z === 0 ? { name: "fire", boundingBox: "empty" } : flat(p));
  assert.match(ghastStandWhy(fire, RESIST, feet, eyes, 20) ?? "", /fire at the body/);
  // One layer of netherrack over lava: a burst takes it.
  const weak = (p: Vec3) => (p.y === 63 ? { name: "netherrack", boundingBox: "block" } : p.y < 63 ? { name: "lava", boundingBox: "empty" } : air);
  assert.match(ghastStandWhy(weak, RESIST, feet, eyes, 20) ?? "", /a burst takes the floor|push/);
});

/** A bot whose world has nothing in the way but the blocks `wall` names, a ghast of 4 by 4 at `ghast`. */
function sightBot(at: Vec3, ghastAt: Vec3, wall: (p: Vec3) => boolean = () => false): { bot: Bot; ghast: Entity } {
  const ghast = { id: 7, name: "ghast", position: ghastAt, width: 4, height: 4 } as unknown as Entity;
  const raycast = (from: Vec3, dir: Vec3, range: number): { position: Vec3 } | null => {
    for (let d = 0; d <= range; d += 0.1) {
      const p = from.plus(dir.scaled(d)).floored();
      if (wall(p)) return { position: p };
    }
    return null;
  };
  const bot = { entity: { id: 1, position: at }, entities: { 7: ghast }, world: { raycast } } as unknown as Bot;
  return { bot, ghast };
}

test("13o: the reach is the owner's 40 (GHAST_BOW_REACH, the knob's default); 24 the range the series measured all but sure", () => {
  assert.equal(GHAST_BOW_REACH, 40);
  assert.equal(GHAST_SURE_REACH, 24);
  if (process.env.GHAST_BOW_REACH === undefined) assert.equal(ghastBowKnobs.reach, GHAST_BOW_REACH);
});

test("13o: sureShotWhy: within the reach with the arcs clear the shot is taken; beyond it, a block in the arc's way to its side, not", () => {
  const feet = new Vec3(0.5, 64, 0.5);
  const near = sightBot(feet, new Vec3(0.5, 66, -20.5));
  assert.equal(sureShotWhy(near.bot, near.ghast, launchAt(feet)), null);
  const at36 = sightBot(feet, new Vec3(0.5, 66, -36.5));
  assert.equal(sureShotWhy(at36.bot, at36.ghast, launchAt(feet)), null, "36 off: within the owner's 40");
  const far = sightBot(feet, new Vec3(0.5, 66, -(ghastBowKnobs.reach + 6)));
  assert.match(sureShotWhy(far.bot, far.ghast, launchAt(feet)) ?? "", new RegExp(`beyond the ${ghastBowKnobs.reach}`));
  // A pillar 10 out, in the way of the arc to one side of the middle only (x 1 to 2 at the arc's height there).
  const pillar = sightBot(feet, new Vec3(0.5, 66, -20.5), (p) => p.z === -8 && p.x === 0 + Math.round(SURE_SIDE / 3) && p.y >= 64 && p.y <= 70);
  assert.match(sureShotWhy(pillar.bot, pillar.ghast, launchAt(feet)) ?? "", /arc|middle/);
});

const BARE = { head: null, torso: null, legs: null, feet: null };
const view = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({ worn: { ...BARE }, offHand: null, carried, tableNear: false, free: 10, dimension: "overworld", endRun: true, ...more });

test("13o, the owner's choice (the bow when the string is there): in an End run in the overworld before the Nether, 3 string make the bow, the feathers and flint carried arrows (a flint kept without a flint and steel)", () => {
  const kit = { string: 3, stick: 2, oak_planks: 8, crafting_table: 1, feather: 5, flint: 3 };
  const { plan, why } = bowPlan(view(kit));
  assert.ok(plan, why);
  assert.equal(plan.bow, true);
  assert.equal(plan.arrows, 2, "3 flint, one kept for the flint and steel");
  assert.equal(plan.sticks, 1, "3 for the bow and 2 for the arrows, 2 carried: one craft of 4");
  assert.equal(plan.planksFrom, undefined);
  assert.match(why, /^before the Nether, 3 string, no bow, 2 feathers and flint$/);
  assert.equal(bowPlan(view({ ...kit, flint_and_steel: 1 })).plan?.arrows, 3, "with a flint and steel every flint goes");
  assert.equal(bowPlan(view({ ...kit, string: BOW_STRING - 1, feather: 0 })).plan, null, "2 string: no bow");
  assert.match(bowPlan(view({ ...kit, string: 2 })).why, /2 of 3 string/);
  // A bow carried: only the arrows.
  const arrowsOnly = bowPlan(view({ bow: 1, stick: 4, crafting_table: 1, feather: 2, flint: 4 })).plan;
  assert.deepEqual(arrowsOnly, { bow: false, arrows: 2, sticks: 0 });
  assert.equal(bowPlan(view({ bow: 1, stick: 4, crafting_table: 1, feather: 2, flint: 1 })).plan, null, "the one flint kept");
  // Sticks of a log when no planks.
  assert.deepEqual(bowPlan(view({ string: 3, spruce_log: 2, crafting_table: 1 })).plan, { bow: true, arrows: 0, sticks: 1, planksFrom: { log: "spruce_log", planks: "spruce_planks" } });
});

test("13o: no bow made outside an End run, outside the overworld, after the Nether (rods or eyes carried), nor in the first tier's moment", () => {
  const kit = { string: 3, stick: 4, crafting_table: 1 };
  assert.match(bowPlan(view(kit, { endRun: false })).why, /no End run/);
  // room1 (bowKit.ts bowKitKnobs.anywhere) makes the bow in every world of the End run: 13o's rule on its line here.
  bowKitKnobs.anywhere = false;
  try {
    assert.match(bowPlan(view(kit, { dimension: "the_nether" })).why, /not in the overworld/);
    assert.match(bowPlan(view({ ...kit, blaze_rod: 2 })).why, /after the Nether/);
    assert.match(bowPlan(view({ ...kit, ender_eye: 1 })).why, /after the Nether/);
  } finally {
    bowKitKnobs.anywhere = true;
  }
  const whole = earlyGearPlan(view(kit, { worn: { head: "iron_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" }, offHand: "shield" }));
  assert.ok(whole.plan?.bow, whole.why);
  assert.match(whole.why, /before the Nether, 3 string, no bow: a bow made of 3 string and 3 sticks/);
});
