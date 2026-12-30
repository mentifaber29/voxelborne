// Round 11r: the dragon's charge at the bot and the hole against its throw (dragonCharge.ts), and the walks' timing by
// its landings (dragonWalks.ts): the decisions, pure or over a fake bot.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { CHARGE_HOLE_DEPTH, COMING_ABOVE, COMING_BELOW, COMING_WITHIN, holeDepth, LOW_UP_HIGH, PASSED_FAR, TARGET_NEAR, UP_HIGH_Y, boxesReachHeight, chargeBook, chargeKnobs, chargeSite, chargeThreat, courseOff, holeSite, inHole, markAnswered, meetCharge, noteCharge, resetChargeBook, towerCells, upHigh } from "./dragonCharge";
import { noteDragonSight, resetDragonSight } from "./dragonSight";
import type { BreathCloud } from "./breath";
import type { ActionContext } from "./context";
import { PORTAL_WAYS, SCAN_MS, landingPhase, walkHeld, walkInInTime, walkKnobs, wayNearPortal } from "./dragonWalks";
import { DELIBERATE_REACTIONS } from "./hurtStanding";
import { chargeTakesOver } from "./reflexes";
import { trackAttackers } from "./threats";
import { watchBlows } from "./chaseStriker";

const PHASE_AT = 16;
const solid = (name: string): Block => ({ name, boundingBox: "block" }) as unknown as Block;
const AIR = { name: "air", boundingBox: "empty" } as unknown as Block;
type At = (x: number, y: number, z: number) => string | null;

/** The island's west half as by the death: the feet at 66 (end stone to 65), solid down to 40. */
const island: At = (x, y) => (y <= 65 && y >= 40 ? "end_stone" : null);
const lookup = (at: At) => (x: number, y: number, z: number): Block => {
  const n = at(x, y, z);
  return n ? solid(n) : AIR;
};

/** A bot in the End with a dragon (id 77) at `dragonAt` in `phase`; blocks from `world`. */
function endBot(feet: Vec3, world: At = island, dragonAt = new Vec3(0.5, 69.4, 0.5), phase: number | null = 0): Bot & { dragon: Entity; setPhase(p: number | null): void } {
  const registry = { entitiesByName: { ender_dragon: { metadataKeys: [...Array.from({ length: PHASE_AT }, (_, i) => `k${i}`), "phase"] } } };
  const metadata: unknown[] = [];
  metadata[PHASE_AT] = phase;
  const dragon = { id: 77, name: "ender_dragon", position: dragonAt, metadata } as unknown as Entity;
  const blockAt = (p: Vec3): Block => lookup(world)(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
  const raycast = (from: Vec3, dir: Vec3, range: number): Block | null => {
    for (let t = 0; t <= range; t += 0.05) {
      const b = blockAt(from.plus(dir.scaled(t)));
      if (b.boundingBox === "block") return b;
    }
    return null;
  };
  const handlers: Record<string, Array<(...args: unknown[]) => void>> = {};
  // 25c: the client's packets (damage_event: chaseStriker.ts watchBlows).
  const packets: Record<string, Array<(...args: unknown[]) => void>> = {};
  const bot = {
    game: { dimension: "minecraft:the_end" },
    entity: { id: 1, position: feet, onGround: true, velocity: new Vec3(0, 0, 0) },
    _client: {
      on: (event: string, f: (...args: unknown[]) => void) => {
        (packets[event] ??= []).push(f);
      },
      emit: (event: string, ...args: unknown[]) => {
        for (const f of packets[event] ?? []) f(...args);
      }
    },
    health: 20,
    food: 17,
    inventory: { slots: [] as Array<{ name: string } | null>, items: () => [] as Array<{ name: string }> },
    entities: { 77: dragon } as Record<number, Entity>,
    registry,
    blockAt,
    world: { raycast },
    getControlState: () => false,
    on: (event: string, f: (...args: unknown[]) => void) => {
      (handlers[event] ??= []).push(f);
    },
    emit: (event: string, ...args: unknown[]) => {
      for (const f of handlers[event] ?? []) f(...args);
    },
    dragon,
    setPhase(p: number | null) {
      metadata[PHASE_AT] = p;
    }
  };
  return bot as unknown as Bot & { dragon: Entity; setPhase(p: number | null): void };
}

/** Both notes (the sight's and the charge's) a quarter second apart through the phases, each `each` notes long. */
function notes(bot: Bot & { setPhase(p: number | null): void }, list: number[], each = 3, from = 1000): number {
  let now = from;
  for (const p of list) {
    bot.setPhase(p);
    for (let i = 0; i < each; i++) {
      noteDragonSight(bot, now);
      noteCharge(bot, now);
      now += 250;
    }
  }
  return now;
}

/** A dragon that has seen the bot (its first look: a charge at the scan's end, the bot 39 out in the open). */
function seenBot(feet = new Vec3(-38.6, 66, -5.6)): { bot: ReturnType<typeof endBot>; now: number } {
  const bot = endBot(feet);
  resetDragonSight(bot);
  resetChargeBook(bot);
  const now = notes(bot, [0, 2, 3, 6, 8, 0], 4);
  return { bot, now };
}

test("the hole's place: two end stone under the feet, a floor, dragon-proof walls; else a step aside; never obsidian, bedrock, a rim", () => {
  const feet = { x: -26.3, y: 66, z: -4.5 };
  // On ground at 66 (the island's high west, g3few8-2's blows): 3 deep, the head under a charging dragon's wings.
  assert.deepEqual(holeSite(lookup(island), feet), { cell: { x: -27, y: 66, z: -5 }, own: true, depth: 3 });
  assert.equal(CHARGE_HOLE_DEPTH, 2);
  assert.deepEqual([62, 64, 65, 66, 67, 70].map((y) => holeDepth(y)), [2, 2, 2, 3, 4, 4]);
  // 21g: on z21a's island (its perch 65.9) the same three lower.
  assert.deepEqual([59, 61, 62, 63, 64, 67].map((y) => holeDepth(y, 65.9)), [2, 2, 2, 3, 4, 4]);
  // On a pillar's obsidian, on the portal's bedrock: none (all round alike).
  for (const name of ["obsidian", "bedrock", "cobblestone"]) {
    const r = holeSite(lookup((x, y) => (y <= 65 && y >= 40 ? name : null)), feet);
    assert.ok("why" in r && r.why.includes(`${name} 1 under the feet, not end stone`), `${name}: ${JSON.stringify(r)}`);
  }
  // The bot's own cobblestone block under the feet on the island: the column a step aside.
  const patched: At = (x, y, z) => (x === -27 && z === -5 && y === 65 ? "cobblestone" : island(x, y, z));
  const aside = holeSite(lookup(patched), feet);
  assert.ok("cell" in aside && !aside.own && Math.abs(aside.cell.x + 27) + Math.abs(aside.cell.z + 5) >= 1, JSON.stringify(aside));
  assert.ok("cell" in aside && Math.hypot(aside.cell.x + 0.5 - feet.x, aside.cell.z + 0.5 - feet.z) < 1.5);
  // A thin rim over the void (end stone only as deep as the hole, 3 here): no floor under the hole.
  const rim: At = (x, y) => (y <= 65 && y >= 63 ? "end_stone" : null);
  const r = holeSite(lookup(rim), feet);
  assert.ok("why" in r && /no floor under the hole/.test(r.why), JSON.stringify(r));
  // At the island's edge: air beside the hole's lower block is no wall.
  const edge: At = (x, y, z) => (x >= -27 ? island(x, y, z) : y === 65 ? "end_stone" : null);
  const e = holeSite(lookup(edge), { x: -26.5, y: 66, z: -4.5 });
  assert.ok("cell" in e && e.cell.x >= -26, `the column one in from the edge: ${JSON.stringify(e)}`);
});

/** A breath cloud at `at` as a fireball leaves it (it grows 4 blocks in 30 s). */
const cloud = (at: [number, number, number], radius: number, id = 1): BreathCloud => ({ id, position: new Vec3(...at), radius, growth: 4 / 30 });
/** The island where run 13's bot stood: feet at 59, its perch about 66 (a hole two deep there). */
const low: At = (x, y) => (y <= 58 && y >= 30 ? "end_stone" : null);
const LOW_PERCH = 65.9;

test("breath1: no hole whose bottom lies in the dragon's breath (the run's place): with every column round in the cloud, none", () => {
  const was = chargeKnobs.breath;
  try {
    // The run: two fireballs' clouds one level under the feet, the nearer 5.4 wide as the reaction began and growing.
    const feet = { x: 26.47, y: 59, z: 31.19 };
    const clouds = [cloud([24.5, 58, 29.3], 5.4, 1), cloud([25, 58, 24.7], 6.7, 2)];
    const line = holeSite(lookup(low), feet, LOW_PERCH);
    assert.deepEqual(line, { cell: { x: 26, y: 59, z: 31 }, own: true, depth: 2 });
    chargeKnobs.breath = true;
    const r = chargeSite(lookup(low), feet, clouds, LOW_PERCH);
    assert.ok("why" in r && /breath lies where its bottom would be, at y 57/.test(r.why), JSON.stringify(r));
    // The run's hole was the column beside, (27, 31), its own not dug there: no other answer.
    const notOwn: At = (x, y, z) => (x === 26 && z === 31 && y === 58 ? "cobblestone" : low(x, y, z));
    assert.ok("cell" in holeSite(lookup(notOwn), feet, LOW_PERCH));
    assert.ok("why" in chargeSite(lookup(notOwn), feet, clouds, LOW_PERCH));
    // The knob off: the line's hole.
    chargeKnobs.breath = false;
    assert.deepEqual(chargeSite(lookup(low), feet, clouds, LOW_PERCH), line);
  } finally {
    chargeKnobs.breath = was;
  }
});

test("breath1: at the cloud's rim the hole goes to the nearest column clear of it down to the bottom", () => {
  const feet = { x: 26.47, y: 59, z: 31.19 };
  // Its radius 14 s on is 7: 7.3 with the body's half. The own column's middle 7.0 from the cloud's, the next one's 8.0.
  const c = cloud([19.5, 58, 31.5], 6);
  const r = chargeSite(lookup(low), feet, [c], LOW_PERCH);
  assert.ok("cell" in r, JSON.stringify(r));
  assert.equal(r.own, false);
  assert.equal(r.depth, 2);
  assert.ok(Math.hypot(r.cell.x + 0.5 - 19.5, r.cell.z + 0.5 - 31.5) > 7.3, JSON.stringify(r));
  assert.ok(Math.hypot(r.cell.x + 0.5 - feet.x, r.cell.z + 0.5 - feet.z) < 1.5, "one of the eight round it");
  // That column not to be dug (the bot's own block there and in the others clear): none, the bot stays over the cloud.
  const patched: At = (x, y, z) => (x === 27 && y === 58 ? "cobblestone" : low(x, y, z));
  assert.ok("why" in chargeSite(lookup(patched), feet, [c], LOW_PERCH));
});

test("breath1: nothing changes with no cloud about, with one whose reach the bottom is out of, or where a cloud reaches the stand too", () => {
  const feet = { x: 26.47, y: 59, z: 31.19 };
  const line = holeSite(lookup(low), feet, LOW_PERCH);
  const same = (clouds: BreathCloud[], what: string): void => assert.deepEqual(chargeSite(lookup(low), feet, clouds, LOW_PERCH), line, what);
  same([], "no cloud");
  // On the feet's level (11r's line, on purpose): two deep the head is under it, whatever its width.
  for (const y of [59, 58.9, 59.4, 60]) same([cloud([24.5, y, 29.3], 6)], `a cloud at ${y}, the feet's level`);
  // Far off across; far under the bottom; one that does not grow and ends short of the column.
  same([cloud([14, 58, 31.5], 6)], "12 off");
  same([cloud([26.5, 55, 31.5], 6)], "two under the bottom");
  same([{ ...cloud([19.5, 58, 31.5], 5), growth: 0 }], "the sitting dragon's (5, it does not grow), 7 off");
  // Two clouds, one at the stand and one at the bottom: no better place on the spot, the line's.
  same([cloud([26.5, 59, 31.5], 6, 1), cloud([26.5, 57, 31.5], 6, 2)], "the stand in one too");
  // Deeper holes of high ground: a cloud one under the feet and a hole three deep, the head under it at the bottom.
  const high = { x: -26.3, y: 66, z: -4.5 };
  assert.deepEqual(chargeSite(lookup(island), high, [cloud([-26.5, 65, -4.5], 6)]), holeSite(lookup(island), high));
  // No hole to be had at all: the line's word for it.
  const pillar = lookup((x, y) => (y <= 58 && y >= 30 ? "obsidian" : null));
  assert.deepEqual(chargeSite(pillar, feet, [cloud([24.5, 58, 29.3], 6)], LOW_PERCH), holeSite(pillar, feet, LOW_PERCH));
});

test("breath1: over a grid of stands and clouds the answer differs from the line's only where its bottom is breathed", () => {
  const rough: At = (x, y, z) => {
    const top = 58 + ((x * 7 + z * 13) % 5 === 0 ? 1 : 0);
    return y <= top && y >= 30 ? ((x + 3 * z) % 17 === 0 && y === top ? "cobblestone" : "end_stone") : null;
  };
  let asked = 0;
  let differ = 0;
  let aside = 0;
  for (let x = 0; x < 12; x++)
    for (let z = 0; z < 12; z++)
      for (const cy of [56, 57, 58, 59, 60])
        for (const off of [0, 4, 7, 9]) {
          const top = 58 + ((x * 7 + z * 13) % 5 === 0 ? 1 : 0);
          const feet = { x: x + 0.3, y: top + 1, z: z + 0.6 };
          const c = cloud([x + off, cy, z], 5.5);
          const line = holeSite(lookup(rough), feet, LOW_PERCH);
          const r = chargeSite(lookup(rough), feet, [c], LOW_PERCH);
          asked++;
          if (JSON.stringify(r) === JSON.stringify(line)) continue;
          differ++;
          assert.ok("cell" in line, "a place where the line has none stays so");
          const at = (cell: { x: number; z: number }, y: number): boolean => y - cy > -1.85 && y - cy < 0.55 && Math.hypot(cell.x + 0.5 - c.position.x, cell.z + 0.5 - c.position.z) <= 7.3;
          assert.ok(at(line.cell, line.cell.y - line.depth), `the line's bottom breathed: ${JSON.stringify({ feet, line, r })}`);
          if ("cell" in r) {
            aside++;
            for (let k = 0; k <= r.depth; k++) assert.ok(!at(r.cell, r.cell.y - k), `clear all the way down: ${JSON.stringify({ feet, line, r })}`);
          }
        }
  assert.ok(asked === 2880 && differ > 100 && differ < asked / 2 && aside > 10, JSON.stringify({ asked, differ, aside }));
});

test("breath1: the reaction digs nothing over a cloud its hole would end in, and digs as ever with the knob off, no cloud, or one on the feet's level", async () => {
  const was = chargeKnobs.breath;
  /** The reaction run on a fake bot at the run's place: whether it began to dig, and its words. A dig is refused, the dragon flies on: it ends at once. */
  const met = async (cloudY: number | null): Promise<{ digs: number; words: string }> => {
    // The portal's pillar as a real island has it: the perch over its top sets the hole's depth (perchY).
    const bot = endBot(new Vec3(26.5, 59, 31.5), (x, y, z) => (x === 0 && z === 0 && y <= 65 ? "bedrock" : low(x, y, z)));
    if (cloudY !== null) {
      const metadata: unknown[] = [];
      metadata[8] = 5.4;
      bot.entities[78] = { id: 78, name: "area_effect_cloud", position: new Vec3(24.5, cloudY, 29.3), metadata } as unknown as Entity;
    }
    Object.assign(bot, { setControlState: () => undefined, clearControlStates: () => undefined, look: async () => undefined, lookAt: async () => undefined, pathfinder: { setGoal: () => undefined, isMoving: () => false } });
    let digs = 0;
    const hand = {
      run: async () => {
        digs++;
        return "refused by the test";
      }
    };
    const ctx = { bot, signal: new AbortController().signal, hand, activity: { fighting: false } } as unknown as ActionContext;
    const words = await meetCharge(ctx, { kind: "scan_end", high: false, dragonId: 77, key: "scan:1", why: "a test" });
    return { digs, words };
  };
  try {
    chargeKnobs.breath = true;
    const over = await met(58);
    assert.equal(over.digs, 0, over.words);
    assert.match(over.words, /^no hole to dig \(the dragon's breath lies where its bottom would be, at y 57, .*\) at \(26, 59, 31\): 0 of 0 blocks round it placed/);
    for (const [cloudY, knob] of [[58, false], [59, true], [null, true], [null, false]] as Array<[number | null, boolean]>) {
      chargeKnobs.breath = knob;
      const r = await met(cloudY);
      assert.equal(r.digs, 1, `cloud ${cloudY}, knob ${knob}: ${r.words}`);
      assert.match(r.words, /^no hole dug \(the dig stopped after 0: refused by the test/);
    }
  } finally {
    chargeKnobs.breath = was;
  }
});

test("in a hole: blocks on all four sides at the feet and above; the open ground is none", () => {
  const holed: At = (x, y, z) => (x === -27 && z === -5 && (y === 65 || y === 64) ? null : island(x, y, z));
  assert.equal(inHole(lookup(holed), { x: -26.5, y: 64, z: -4.5 }), true);
  assert.equal(inHole(lookup(island), { x: -26.5, y: 66, z: -4.5 }), false);
  // One deep: the level above the feet is open.
  assert.equal(inHole(lookup(holed), { x: -26.5, y: 65, z: -4.5 }), false);
});

test("the charge at the bot: phase 8 after a scan, the bot at its target (its feet at the scan's end); not once it has passed", () => {
  const was = chargeKnobs.on;
  try {
    chargeKnobs.on = true;
    const bot = endBot(new Vec3(-26.3, 66, -4.5));
    resetDragonSight(bot);
    resetChargeBook(bot);
    let now = notes(bot, [0, 2, 3, 6], 4);
    // The scan's end: the charge. Its target is where the bot stood then.
    bot.setPhase(8);
    noteCharge(bot, now);
    assert.deepEqual(chargeBook(bot)?.charge?.target, { x: -26.3, y: 66, z: -4.5 });
    const threat = chargeThreat(bot, now);
    assert.equal(threat?.kind, "charge");
    assert.match(threat?.why ?? "", /charging the bot \(phase 8/);
    // The bot 9 blocks from the target: not at it (the charge flies to a fixed point).
    (bot.entity as unknown as { position: Vec3 }).position = new Vec3(-26.3 - TARGET_NEAR - 1, 66, -4.5);
    assert.equal(chargeThreat(bot, now), null);
    (bot.entity as unknown as { position: Vec3 }).position = new Vec3(-26.3, 66, -4.5);
    // Met once: a charge marked answered does not start it again.
    markAnswered(bot, threat!.key);
    assert.equal(chargeThreat(bot, now), null);
    // A second charge (a new note of 8 after another phase) is a new one.
    now = notes(bot, [0, 6], 2, now);
    bot.setPhase(8);
    noteCharge(bot, now);
    assert.equal(chargeThreat(bot, now)?.kind, "charge");
    // Going away from the bot at the charge's start (it leaves the perch with its landing's speed): not passed yet.
    (bot.dragon as unknown as { position: Vec3 }).position = new Vec3(4, 69.4, 4);
    noteCharge(bot, now + 100);
    assert.equal(chargeThreat(bot, now + 100)?.kind, "charge", "going away before it came near: not passed");
    // Passed: it came within the push's reach, then goes away farther than that across.
    (bot.dragon as unknown as { position: Vec3 }).position = new Vec3(-26.3 - 5, 68, -4.5);
    noteCharge(bot, now + 200);
    (bot.dragon as unknown as { position: Vec3 }).position = new Vec3(-26.3 - PASSED_FAR - 2, 68, -4.5);
    noteCharge(bot, now + 250);
    (bot.dragon as unknown as { position: Vec3 }).position = new Vec3(-26.3 - PASSED_FAR - 8, 68, -4.5);
    noteCharge(bot, now + 500);
    assert.equal(chargeThreat(bot, now + 500), null, "passed");
    // In a hole already: nothing to do.
    const holed: At = (x, y, z) => (x === -27 && z === -5 && (y === 65 || y === 64) ? null : island(x, y, z));
    const inIt = endBot(new Vec3(-26.5, 64, -4.5), holed);
    resetChargeBook(inIt);
    const t = notes(inIt, [6], 2);
    inIt.setPhase(8);
    noteCharge(inIt, t);
    assert.equal(chargeThreat(inIt, t), null);
    // The knob off: the line's.
    chargeKnobs.on = false;
    assert.equal(chargeThreat(bot, now), null);
  } finally {
    chargeKnobs.on = was;
  }
});

test("a charge with no target noted: by its course, within 35 degrees of the bot and closing", () => {
  const bot = endBot(new Vec3(-30.5, 66, 0.5));
  resetChargeBook(bot);
  // The reflexes started in its charge: no scan noted before.
  bot.setPhase(8);
  (bot.dragon as unknown as { position: Vec3 }).position = new Vec3(-5, 69, 0.5);
  noteCharge(bot, 1000);
  (bot.dragon as unknown as { position: Vec3 }).position = new Vec3(-10, 69, 1.5);
  noteCharge(bot, 1250);
  assert.equal(chargeBook(bot)?.charge?.target, null);
  assert.ok((courseOff(chargeBook(bot)!.course, bot.dragon.position, bot.entity.position) ?? 180) < 15);
  assert.equal(chargeThreat(bot, 1250)?.kind, "charge");
  // Its course away to the north: not at the bot.
  (bot.dragon as unknown as { position: Vec3 }).position = new Vec3(-10, 69, -5);
  noteCharge(bot, 1500);
  assert.equal(chargeThreat(bot, 1500), null);
  assert.equal(courseOff(null, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }), null, "no course: none");
});

test("ahead of a scan's end that will charge the bot: seen by the dragon, beyond its 20, the end within the lead; not otherwise", () => {
  const was = { ...chargeKnobs };
  try {
    chargeKnobs.on = true;
    chargeKnobs.leadMs = 3000;
    const { bot, now: t0 } = seenBot();
    // A new sitting: the scan begins.
    const since = notes(bot, [0, 2, 3], 3, t0);
    bot.setPhase(6);
    noteDragonSight(bot, since);
    noteCharge(bot, since);
    assert.equal(chargeBook(bot)?.scanSince, since);
    // 1 s in (4 s left): not yet.
    assert.equal(chargeThreat(bot, since + 1000), null);
    // 2.5 s in (2.5 s left, within the lead): the hole first.
    const threat = chargeThreat(bot, since + 2500);
    assert.equal(threat?.kind, "scan_end");
    assert.equal(threat?.endsAt, since + SCAN_MS);
    assert.match(threat?.why ?? "", /charges the bot/);
    // Met once.
    markAnswered(bot, threat!.key);
    assert.equal(chargeThreat(bot, since + 2600), null);
    // Within its 20 (the portal fight's stand 9 out east, feet 61): it finds the bot, no charge.
    const near = seenBot(new Vec3(9.5, 61, 0.5));
    const s2 = notes(near.bot, [0, 2, 3, 6], 2, near.now);
    assert.equal(chargeThreat(near.bot, s2 - 500 + 2500), null);
    // Walking into its 20 in time (5 blocks a second, 21 away with 2 s left): left to the walk.
    const walker = seenBot(new Vec3(-20.3, 66, 0.5));
    const s3 = notes(walker.bot, [0, 2, 3], 2, walker.now);
    walker.bot.setPhase(6);
    noteDragonSight(walker.bot, s3);
    noteCharge(walker.bot, s3);
    (walker.bot.entity as unknown as { velocity: Vec3 }).velocity = new Vec3(0.25, 0, 0);
    assert.equal(chargeThreat(walker.bot, s3 + 3000), null, "closing at 5 b/s: within the 20 before the end");
    (walker.bot.entity as unknown as { velocity: Vec3 }).velocity = new Vec3(0, 0, 0);
    assert.equal(chargeThreat(walker.bot, s3 + 3000)?.kind, "scan_end", "standing: charged");
    // Its first look still to come: no hole (a bot hidden then is never seen again, dragonSight.ts).
    const fresh = endBot(new Vec3(-38.6, 66, -5.6));
    resetDragonSight(fresh);
    resetChargeBook(fresh);
    const s4 = notes(fresh, [0, 2, 3], 2);
    fresh.setPhase(6);
    noteDragonSight(fresh, s4);
    noteCharge(fresh, s4);
    assert.equal(chargeThreat(fresh, s4 + 2500), null);
    // No lead: only at the charge.
    chargeKnobs.leadMs = 0;
    assert.equal(chargeThreat(walker.bot, s3 + 3000), null);
  } finally {
    Object.assign(chargeKnobs, was);
  }
});

test("on a tower the cells round the feet and the head, the side away from the dragon first", () => {
  const cells = towerCells({ x: 41.5, y: 90, z: 0.5 }, { x: 0.5, y: 69, z: 0.5 });
  assert.equal(cells.length, 8);
  assert.deepEqual(cells.slice(0, 2), [
    { x: 42, y: 90, z: 0 },
    { x: 42, y: 91, z: 0 }
  ]);
  assert.deepEqual(cells[cells.length - 2], { x: 40, y: 90, z: 0 }, "the side towards it last");
});

test("the reflex's place: charge_hole over a program and the chores, the breath's walk and a fireball's dodge; not over the air, lava, fire or the reach", () => {
  assert.equal(chargeTakesOver(null), true);
  for (const name of ["show_to_dragon", "defend", "endermen", "gather", "cook", "out_of_breath", "dodge_fireball"]) assert.equal(chargeTakesOver(name), true, name);
  for (const name of ["surface", "escape_lava", "out_of_fire", "free_head", "out_of_dragon_reach", "out_of_portal", "charge_hole", "leave_height"]) assert.equal(chargeTakesOver(name), false, name);
  assert.ok(DELIBERATE_REACTIONS.has("charge_hole"), "the dragon's blows on the bot in its hole do not cut it");
  assert.ok(DELIBERATE_REACTIONS.has("leave_height"), "nor its wait for the pass under way");
});

test("a way between the pillars and the portal: within 25 of its middle across; pillar to pillar on the ring is not", () => {
  assert.equal(PORTAL_WAYS, 25);
  // The death's walk in: from 39 out west to the stand 9 out east.
  assert.equal(wayNearPortal({ x: -38.6, y: 64, z: -5.6 }, { x: 9, y: 61, z: 0 }), true);
  // Out from the portal to a pillar 42 out.
  assert.equal(wayNearPortal({ x: 5, y: 62, z: 3 }, { x: 42, y: 64, z: 0 }), true);
  // Pillar to the next pillar on the ring (36 degrees on): never within 25.
  assert.equal(wayNearPortal({ x: 42, y: 64, z: 0 }, { x: 42 * Math.cos(0.63), y: 64, z: 42 * Math.sin(0.63) }), false);
  // Across to the far side: through the middle.
  assert.equal(wayNearPortal({ x: 42, y: 64, z: 0 }, { x: -42, y: 64, z: 0 }), true);
});

test("smashCrystal's walk and climb wait while the dragon comes in to land, lands or sits; not while it flies, nor pillar to pillar", () => {
  const was = walkKnobs.timing;
  try {
    walkKnobs.timing = true;
    const bot = endBot(new Vec3(5.5, 62, 3.5));
    const pillar = { x: 42, y: 64, z: 0 };
    for (const phase of [2, 3, 5, 6, 7]) {
      bot.setPhase(phase);
      assert.equal(landingPhase(bot), phase);
      assert.match(walkHeld(bot, pillar) ?? "", /the walk between the pillars and the portal waits/, `phase ${phase}`);
      assert.match(walkHeld(bot) ?? "", /the climb up the tower waits/, `phase ${phase}`);
    }
    for (const phase of [0, 1, 4, 8, 9, 10]) {
      bot.setPhase(phase);
      assert.equal(walkHeld(bot, pillar), null, `phase ${phase}`);
      assert.equal(walkHeld(bot), null, `phase ${phase}`);
    }
    bot.setPhase(2);
    (bot.entity as unknown as { position: Vec3 }).position = new Vec3(42.5, 64, 0.5);
    assert.equal(walkHeld(bot, { x: 34, y: 64, z: 25 }), null, "pillar to pillar");
    walkKnobs.timing = false;
    assert.equal(walkHeld(bot, pillar), null, "off");
  } finally {
    walkKnobs.timing = was;
  }
});

test("the portal fight's walk in during a scan: only when it reaches the 20 before the scan's end (g3few8-2: 39 out 2.1 s in, held)", () => {
  const dragon = { x: 0.8, y: 69.3, z: 1.1 };
  const feet = { x: -38.6, y: 64, z: -5.6 };
  // 2.1 s into the scan, 2.9 s left: 40 away needs about 5 s at 4.3 a second: held.
  assert.equal(walkInInTime(feet, dragon, 6, 1000, 3100), false);
  // At the scan's start from 30 out: in time.
  assert.equal(walkInInTime({ x: -29, y: 64, z: 0.5 }, dragon, 6, 1000, 1000), true);
  // Within its 20: always.
  assert.equal(walkInInTime({ x: 9.5, y: 61, z: 0.5 }, dragon, 6, 1000, 5900), true);
  // Roaring or breathing (it found someone), or the scan's start not seen: as before.
  assert.equal(walkInInTime(feet, dragon, 7, 1000, 3100), true);
  assert.equal(walkInInTime(feet, dragon, 6, null, 3100), true);
});

test("up high: a tower, a pillar or inside one at the dragon's flying height, within the pillars' ring; not the island's ground", () => {
  assert.equal(UP_HIGH_Y, 75);
  // g3few8-3: inside the pillar's side at (33.5, 89, 21.7).
  assert.equal(upHigh(endBot(new Vec3(33.5, 89, 21.7))), true);
  assert.equal(upHigh(endBot(new Vec3(-26.3, 66, -4.5))), false, "the island's ground");
  assert.equal(upHigh(endBot(new Vec3(100.5, 80, 0.5))), false, "beyond the pillars' ring (the arrival platform's way)");
});

/**
 * A hurt of the bot's as the client gets it: the damage_event (the ids one up: the cause, the direct source) and mineflayer's
 * entityHurt with the cause. A blow of the dragon's own: `direct` its id too; its breath's cloud: the cloud's.
 */
function hurtBy(bot: ReturnType<typeof endBot>, direct: number = bot.dragon.id): void {
  const b = bot as unknown as { emit(e: string, ...a: unknown[]): void; _client: { emit(e: string, ...a: unknown[]): void }; entity: { id: number } };
  b._client.emit("damage_event", { entityId: b.entity.id, sourceTypeId: 0, sourceCauseId: bot.dragon.id + 1, sourceDirectId: direct + 1 });
  b.emit("entityHurt", bot.entity, bot.dragon);
}

test("struck up high at low health (g3few8-3): leave_height, once a blow; not at good health, not on the ground", () => {
  const strike = (feet: Vec3, health: number): { bot: ReturnType<typeof endBot>; now: number } => {
    const bot = endBot(feet);
    (bot as unknown as { health: number }).health = health;
    resetChargeBook(bot);
    trackAttackers(bot);
    watchBlows(bot);
    const now = notes(bot, [1], 2, Date.now() - 600);
    hurtBy(bot);
    return { bot, now: Date.now() };
  };
  // Its last two passes found the bot at 10.5 and 6: struck at 6.
  const low = strike(new Vec3(33.5, 89, 21.7), 6);
  const threat = chargeThreat(low.bot, low.now);
  assert.equal(threat?.kind, "struck_high");
  assert.match(threat?.why ?? "", /hurt through blocks/);
  markAnswered(low.bot, threat!.key);
  assert.equal(chargeThreat(low.bot, low.now), null, "that blow met");
  assert.equal(LOW_UP_HIGH, 12);
  assert.equal(chargeThreat(strike(new Vec3(33.5, 89, 21.7), 15.2).bot), null, "good health with no bucket (or no fall reflex) and no shield: nothing to do up there");
  assert.equal(chargeThreat(strike(new Vec3(-26.3, 66, -4.5), 6).bot), null, "on the island's ground: the charge's own");
});

test("25c: up high the breath's hurt (its cloud the direct source, the dragon the cause) is no strike of the dragon's; a blow of its own is; the line took both", () => {
  const blowsOnly = chargeKnobs.blowsOnly;
  // z25c at 502.8 min: on pillar 2's top at 100, the shield carried, health 15.7 after the cloud's first hit.
  const hurt = (direct: "blow" | "breath"): ReturnType<typeof endBot> => {
    const bot = endBot(new Vec3(13.3, 100, 39.5));
    (bot.inventory as unknown as { slots: Array<{ name: string } | null> }).slots[45] = { name: "shield" };
    (bot as unknown as { health: number }).health = 15.7;
    resetChargeBook(bot);
    trackAttackers(bot);
    watchBlows(bot);
    notes(bot, [0], 2, Date.now() - 600);
    hurtBy(bot, direct === "blow" ? bot.dragon.id : 73460);
    return bot;
  };
  try {
    chargeKnobs.blowsOnly = true;
    assert.equal(chargeThreat(hurt("breath")), null, "the breath's hurt: left to out_of_breath");
    assert.equal(chargeThreat(hurt("blow"))?.kind, "struck_high", "a blow of the dragon's own");
    chargeKnobs.blowsOnly = false;
    assert.equal(chargeThreat(hurt("breath"))?.kind, "struck_high", "the line: the breath's hurt read as its strike");
  } finally {
    chargeKnobs.blowsOnly = blowsOnly;
  }
});

test("the dragon flying at the bot up high (the owner's word): leave_height with a shield or a bucket to act with; not landing, not on the ground", () => {
  const coming = (feet: Vec3, phase: number, shield: boolean): ReturnType<typeof endBot> => {
    const bot = endBot(feet);
    if (shield) (bot.inventory as unknown as { slots: Array<{ name: string } | null> }).slots[45] = { name: "shield" };
    resetChargeBook(bot);
    bot.setPhase(phase);
    // From 25 out east of the bot, 1 a tick at it.
    (bot.dragon as unknown as { position: Vec3 }).position = new Vec3(feet.x + 25, feet.y - 1, feet.z);
    noteCharge(bot, 1000);
    (bot.dragon as unknown as { position: Vec3 }).position = new Vec3(feet.x + 20, feet.y - 1, feet.z);
    noteCharge(bot, 1250);
    return bot;
  };
  const tower = new Vec3(33.5, 89, 21.7);
  const threat = chargeThreat(coming(tower, 1, true), 1250);
  assert.equal(threat?.kind, "coming_high");
  assert.equal(threat?.high, true);
  assert.match(threat?.why ?? "", /down with the water bucket at once, else the shield/);
  // Nothing to act with (no shield, no bucket, good health): left to the program.
  assert.equal(chargeThreat(coming(tower, 1, false), 1250), null);
  // Coming in to land: not at the bot.
  assert.equal(chargeThreat(coming(tower, 2, true), 1250), null);
  // On the island's ground: no tower case.
  assert.equal(chargeThreat(coming(new Vec3(-26.3, 66, -4.5), 1, true), 1250), null);
  // A charge up high is the tower case too, not a hole.
  const charged = endBot(tower);
  resetChargeBook(charged);
  const t = notes(charged, [6], 2);
  charged.setPhase(8);
  noteCharge(charged, t);
  const c = chargeThreat(charged, t);
  assert.equal(c?.kind, "charge");
  assert.equal(c?.high, true);
});

test("coming_high only from near and at a height the dragon's boxes reach the bot from (g3c-fix-1: climbs cut by passes far off and above)", () => {
  assert.equal(COMING_WITHIN, 25);
  assert.equal(COMING_BELOW, 4);
  assert.equal(COMING_ABOVE, 4);
  // The wings' boxes span from 2 below the dragon's place to 4 above, the body 1.8 up from the feet.
  assert.equal(boxesReachHeight(78, 78), true);
  assert.equal(boxesReachHeight(74, 78), true, "4 below the feet: the boxes' top at the feet");
  assert.equal(boxesReachHeight(73.5, 78), false, "the boxes' top under the feet");
  assert.equal(boxesReachHeight(81.8, 78), true, "3.8 above: the boxes' bottom at the head");
  assert.equal(boxesReachHeight(82.5, 78), false, "the boxes' bottom over the head");
  // g3c-fix-1 at 327.8 s, the one blow of its nine: the dragon 2.4 over the feet (beyond the proposal's 2).
  assert.equal(boxesReachHeight(80.4, 78), true);
  /** A dragon in the holding pattern flying at the bot on its tower: from `from` to `to` blocks east of it, `over` its feet. */
  const pass = (from: number, to: number, over: number): ReturnType<typeof endBot> => {
    const feet = new Vec3(33.5, 78, 30.5);
    const bot = endBot(feet);
    (bot.inventory as unknown as { slots: Array<{ name: string } | null> }).slots[45] = { name: "shield" };
    resetChargeBook(bot);
    bot.setPhase(0);
    (bot.dragon as unknown as { position: Vec3 }).position = new Vec3(feet.x + from, feet.y + over, feet.z);
    noteCharge(bot, 1000);
    (bot.dragon as unknown as { position: Vec3 }).position = new Vec3(feet.x + to, feet.y + over, feet.z);
    noteCharge(bot, 1250);
    return bot;
  };
  const near = chargeThreat(pass(23, 18, 2.4), 1250);
  assert.equal(near?.kind, "coming_high");
  assert.match(near?.why ?? "", /18 away, 2\.4 above the feet at 78/);
  // Far off still (30, 32, 33, 39 and 40 away in the run, each a climb cut and a drop): not yet.
  assert.equal(chargeThreat(pass(44, 39, -2.7), 1250), null);
  assert.equal(chargeThreat(pass(35, 30, 0), 1250), null);
  assert.equal(chargeThreat(pass(31, 26, 0), 1250), null);
  // Above (4.3, 7.6 and 11 over the feet in the run) or below (a pass under a tower top): its boxes do not reach the bot.
  assert.equal(chargeThreat(pass(20, 15, 4.3), 1250), null);
  assert.equal(chargeThreat(pass(20, 15, 7.6), 1250), null);
  assert.equal(chargeThreat(pass(20, 15, 11), 1250), null);
  assert.equal(chargeThreat(pass(20, 15, -6), 1250), null);
  assert.equal(chargeThreat(pass(20, 15, -4), 1250)?.kind, "coming_high");
  assert.equal(chargeThreat(pass(20, 15, 3.8), 1250)?.kind, "coming_high");
  // Nearer, it comes into reach: the same dragon noted again.
  const bot = pass(35, 30, 0);
  (bot.dragon as unknown as { position: Vec3 }).position = new Vec3(33.5 + 24, 78, 30.5);
  noteCharge(bot, 1500);
  assert.equal(chargeThreat(bot, 1500)?.kind, "coming_high");
});
