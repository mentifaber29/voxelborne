// Round 25d (docs/phases/25d.md), z25f (snap-dfcd9f95) at 423.6 min: the walk back to the known fortress (goTo (-400, 65, -1800))
// stood on a netherrack cliff at (-244, 66, -1426) over a lava sea 34 below, and its straight leg bridged 32 north with 83
// netherrack: the crossing's check (20b, walkLegs.ts crossingEnd) took the top of a basalt pillar in the lava 34 down at
// (-244, -1479) for the far side (a dry drop), so the walk went 54 blocks out over the sea, one block wide; a ghast's bursts broke
// that floor at 428.4. Without a server, on the place (fixture 25d-z25f-sea, testing/sea25d.ts):
//   - crossingEnd: a dry drop a fall does not outlive is no far end (crossingKnobs.deadly), nor land beside the crossing;
//   - the walk in legs from the cliff begins no bridge into the sea (the line: the bridge of 32 begun), said where it stands;
//   - a dry drop the walk goes down (a step's) still ends a crossing, as before.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { AIM25D, ISLET25D, KIT25D, SHORE25D, sea25dSite, shore25dCell } from "./testing/sea25d";
import { siteLookup } from "./testing/siteFixture";
import { LEG_BRIDGE_MAX, crossingEnd, crossingKnobs, straightWay, walkInLegs, type Lookup } from "./walkLegs";

const asLookup = (look: ReturnType<typeof siteLookup>): Lookup => (p) => {
  const b = look(p);
  return b ? { name: b.name, boundingBox: b.boundingBox } : null;
};
const N = new Vec3(0, 0, -1);
const W = new Vec3(-1, 0, 0);
const E = new Vec3(1, 0, 0);

afterEach(() => {
  crossingKnobs.whole = true;
  crossingKnobs.side = true;
  crossingKnobs.deadly = true;
});

/** A bot over `lookup` with what the walk in legs reads up to the bridge's first block (its equip throws: the bridge begun); 20b's. */
function legBot(lookup: Lookup, at: { x: number; y: number; z: number }, netherrack: number): Bot & { begun: number } {
  const items: Array<{ name: string; count: number; type: number; slot: number }> = [];
  for (let left = netherrack, slot = 36; left > 0; left -= 64, slot++) items.push({ name: "netherrack", count: Math.min(64, left), type: 0, slot });
  const slots: unknown[] = new Array(46).fill(null);
  for (const it of items) slots[it.slot] = it;
  const bot = Object.assign(new EventEmitter(), {
    begun: 0,
    username: "Sea25d",
    entity: { position: new Vec3(at.x, at.y, at.z), onGround: true, velocity: new Vec3(0, 0, 0), yaw: 0, pitch: 0, height: 1.8 },
    game: { dimension: "minecraft:the_nether", minY: 0, height: 256 },
    health: 20,
    food: 20,
    entities: {},
    players: {},
    heldItem: null,
    inventory: { items: () => items, slots },
    blockAt: lookup,
    pathfinder: { thinkTimeout: 10000, setGoal: () => undefined },
    clearControlStates: () => undefined,
    equip: async () => {
      bot.begun += 1;
      throw new Error("the bridge begun");
    }
  });
  return bot as unknown as Bot & { begun: number };
}

const ctxOf = (bot: Bot): ActionContext => ({ bot, signal: new AbortController().signal, hand: {} as never, activity: { fighting: false } });
/** Every leg's plan on land out of time, as over the sea (the walk's plan found no way over it). */
const outOfTime = async (): Promise<number> => {
  throw new ActionError("unreachable", "goTo: no path (the plan out of time)", { plan: "timeout" });
};

async function walkFrom(lookup: Lookup, at: { x: number; y: number; z: number }, aim: { x: number; y: number; z: number }, netherrack: number): Promise<{ bot: Bot & { begun: number }; error: unknown }> {
  const bot = legBot(lookup, at, netherrack);
  try {
    await walkInLegs(ctxOf(bot), new goals.GoalNear(aim.x, aim.y, aim.z, 3), aim, 60000, `goTo (${aim.x}, ${aim.y}, ${aim.z})`, outOfTime, { bridges: true });
    return { bot, error: null };
  } catch (error) {
    return { bot, error };
  }
}

test("25d the place at 423.6 min: from the cliff (-244, 66, -1426) the straight leg north is a bridge of 32 over the sea; the line's crossing ends 52 blocks on at the pillar's top 34 down (-244, -1479), the fix's nowhere", () => {
  const walk = asLookup(siteLookup(sea25dSite("walk")));
  const feet = shore25dCell();
  assert.equal(walk(feet.offset(0, -1, 0))?.name, "netherrack", "on the cliff's edge");
  const untilN = Math.round(Math.abs(AIM25D.z - SHORE25D.z));
  const untilW = Math.round(Math.abs(AIM25D.x - SHORE25D.x));
  const leg = straightWay(walk, feet, N, untilN, LEG_BRIDGE_MAX);
  assert.equal(leg.kind, "bridge");
  if (leg.kind !== "bridge") return;
  assert.deepEqual([leg.gap.shore.x, leg.gap.shore.y, leg.gap.shore.z, leg.gap.length], [-244, 66, -1426, LEG_BRIDGE_MAX]);
  // The pillar's top: no floor at the walk's level, basalt at y 31, the lava round it; 34 down.
  const islet = new Vec3(ISLET25D.x, ISLET25D.y, ISLET25D.z);
  for (let y = 32; y <= 65; y++) assert.equal(walk(new Vec3(islet.x, y, islet.z))?.name, "air", `open at y ${y}`);
  assert.equal(walk(new Vec3(islet.x, 31, islet.z))?.name, "basalt");
  assert.equal(walk(new Vec3(islet.x, 31, islet.z + 1))?.name, "lava", "lava beside it");
  const crossing = (blocks: number) => crossingEnd(walk, feet, N, untilN, blocks, { dir: W, until: untilW }, LEG_BRIDGE_MAX);
  crossingKnobs.deadly = false;
  assert.deepEqual(crossing(KIT25D.netherrack - 8), { blocks: 52, cells: 52 }, "the line: the pillar's top the far side, within the 75");
  crossingKnobs.deadly = true;
  for (const blocks of [KIT25D.netherrack - 8, KIT25D.netherrack - 8 + 64, 300]) assert.equal(crossing(blocks), null, `the fix: no far end (${blocks})`);
});

test("25d the straight leg: z25f's walk from the cliff with 83 netherrack begins no bridge into the sea (the line: the bridge of 32 begun), said where it stands", async () => {
  const walk = asLookup(siteLookup(sea25dSite("walk")));
  const fix = await walkFrom(walk, SHORE25D, AIM25D, KIT25D.netherrack);
  assert.equal(fix.bot.begun, 0, `no bridge begun: ${String(fix.error)}`);
  assert.ok(fix.error instanceof ActionError && fix.error.code === "unreachable", String(fix.error));
  assert.match((fix.error as ActionError).message, /north: a lava bridge of 32 north from \(-244, 66, -1426\) wanted, and the lava goes on past it, its far side not within the 75 blocks carried \(8 kept in reserve\): a bridge begun would end out over the lava with the blocks out/);
  crossingKnobs.deadly = false;
  const line = await walkFrom(walk, SHORE25D, AIM25D, KIT25D.netherrack);
  assert.equal(line.bot.begun, 1, `the line: begun: ${String(line.error)}`);
});

/** A floor at y 63 for x <= 0, the lava sea's top at y 40 from x 1 on, and at x `at` a pillar whose top is at y `top` (its floor). */
function seaWithPillar(at: number, top: number): Lookup {
  const cell = (name: string) => ({ name, boundingBox: name === "air" || name === "lava" ? "empty" : "block" });
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (x < -20 || x > 200 || y < 0 || y > 120 || Math.abs(z) > 30) return null;
    if (y <= 39) return cell("netherrack");
    if (x === at && z === 0 && y <= top) return cell("basalt");
    if (y === 40) return cell(x <= 0 ? "netherrack" : "lava");
    if (y <= 63 && x <= 0) return cell("netherrack");
    return cell("air");
  };
}

test("25d crossingEnd: a pillar's top a step or a few under the walk's level ends the crossing (the way down, as before); 20 or more under it ends none (the knob off: it does)", () => {
  const from = new Vec3(0, 64, 0);
  // The walk's level is 64 (its floor 63); the pillar at x 30.
  assert.deepEqual(crossingEnd(seaWithPillar(30, 62), from, E, 150, 100), { blocks: 29, cells: 29 }, "a step down (2)");
  assert.deepEqual(crossingEnd(seaWithPillar(30, 50), from, E, 150, 100), { blocks: 29, cells: 29 }, "13 down");
  assert.equal(crossingEnd(seaWithPillar(30, 43), from, E, 150, 100), null, "20 down: none");
  assert.equal(crossingEnd(seaWithPillar(30, 41), from, E, 150, 100), null, "22 down: none");
  crossingKnobs.deadly = false;
  assert.deepEqual(crossingEnd(seaWithPillar(30, 41), from, E, 150, 100), { blocks: 29, cells: 29 }, "the line: 22 down ends it");
});

test("25d sideLand: a pillar's top 22 under the walk's level beside the crossing is no land beside it; one a step under it is", () => {
  const from = new Vec3(0, 64, 0);
  // The pillar 3 south of the line at x 40, past the leg's own 32.
  const beside = (top: number): Lookup => {
    const sea = seaWithPillar(-99, 0);
    return (p) => (Math.floor(p.x) === 40 && Math.floor(p.z) === 3 && Math.floor(p.y) >= 41 && Math.floor(p.y) <= top ? { name: "basalt", boundingBox: "block" } : sea(p));
  };
  assert.deepEqual(crossingEnd(beside(62), from, E, 150, 100, undefined, LEG_BRIDGE_MAX), { blocks: 42, cells: 42 }, "a step under: land beside (40 along and 2 aside)");
  assert.equal(crossingEnd(beside(41), from, E, 150, 100, undefined, LEG_BRIDGE_MAX), null, "22 under: none (the sea goes on, no far side within 100)");
  crossingKnobs.deadly = false;
  assert.deepEqual(crossingEnd(beside(41), from, E, 150, 100, undefined, LEG_BRIDGE_MAX), { blocks: 42, cells: 42 }, "the line: land beside");
});
