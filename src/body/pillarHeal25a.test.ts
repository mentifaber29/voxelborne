// Round 25a (docs/phases/25a.md; z25d at 92.6 to 93.2 min in a fortress corridor): the pure halves. (1) pillarUp.ts pillarHealHolds and
// reflexes.ts holdingLow: a reaction's pillar hold on top with the health under K1's `upTo` holds the next program (body.ts settled),
// as 7r's dig-in, 21b's walls and heal_up do. (2) walls.ts: the walls' plan on z25d's pillar top in the corridor's roof hole reads the
// north and south cells "1 to place" (the face's side only), the east and west "over a drop": the click of a side's cell is the one
// place() walked for (its face hidden by the roof), and wallStayKnobs.stay keeps it from the walk.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { healFirstKnobs } from "./healFirst";
import { notePillarTop, onPillarTop, pillarHealHolds, pillarHealKnobs } from "./pillarUp";
import { Reflexes, type ReflexHost } from "./reflexes";
import { planWalls, wallStayKnobs, type CellLookup } from "./walls";

const holdWas = pillarHealKnobs.hold;
const stayWas = wallStayKnobs.stay;
afterEach(() => {
  pillarHealKnobs.hold = holdWas;
  wallStayKnobs.stay = stayWas;
});

test("25a: both knobs on by default", () => {
  assert.equal(holdWas, process.env.PILLARHOLD25A?.trim().toLowerCase() !== "off");
  assert.equal(stayWas, process.env.WALLSTAY25A?.trim().toLowerCase() !== "off");
});

test("25a pillarHealHolds: on top under K1's upTo the next program waits; at upTo, off the top or with the knob off it does not", () => {
  const upTo = healFirstKnobs.upTo;
  assert.equal(upTo, 18);
  // z25d: on top at 12.5 when the settle limit's 20 s were over.
  assert.equal(pillarHealHolds({ onTop: true, health: 12.5, upTo }, true), true);
  assert.equal(pillarHealHolds({ onTop: true, health: 17.9, upTo }, true), true);
  assert.equal(pillarHealHolds({ onTop: true, health: 18, upTo }, true), false);
  assert.equal(pillarHealHolds({ onTop: false, health: 4, upTo }, true), false);
  assert.equal(pillarHealHolds({ onTop: true, health: 4, upTo }, false), false);
});

function fakeBot(health: number): Bot {
  return { entity: { position: new Vec3(99.5, 72, 65.5), onGround: true }, health, entities: {}, on: () => undefined } as unknown as Bot;
}

function reflexesOf(bot: Bot): { reflexes: Reflexes; set(name: string | null): void } {
  const host = { bot, busy: false, activity: { fighting: false }, addEvent: () => undefined, msSinceDamage: () => 1e9, interrupt: () => false, context: () => ({}) } as unknown as ReflexHost;
  const reflexes = new Reflexes(host);
  return {
    reflexes,
    set: (name) => {
      (reflexes as unknown as { current: unknown }).current = name ? { name, controller: new AbortController() } : null;
    }
  };
}

test("25a holdingLow: flee_group's pillar hold on top at 12.5 holds the next program; at 18, after the hold or with the knob off not", () => {
  const bot = fakeBot(12.5);
  const { reflexes, set } = reflexesOf(bot);
  set("flee_group");
  assert.equal(reflexes.holdingLow(), false, "not on top yet: the flight's legs are the settle limit's as before");
  notePillarTop(bot, true);
  assert.equal(onPillarTop(bot), true);
  pillarHealKnobs.hold = true;
  assert.equal(reflexes.holdingLow(), true);
  // K2's pillar_up and the cave flight's pillar alike (the same hold on top).
  set("pillar_up");
  assert.equal(reflexes.holdingLow(), true);
  set("flee_group");
  (bot as unknown as { health: number }).health = 18;
  assert.equal(reflexes.holdingLow(), false, "healed to upTo: the program has the bot");
  (bot as unknown as { health: number }).health = 12.5;
  pillarHealKnobs.hold = false;
  assert.equal(reflexes.holdingLow(), false, "the line");
  pillarHealKnobs.hold = true;
  set(null);
  assert.equal(reflexes.holdingLow(), false, "no reaction under way");
  set("flee_group");
  notePillarTop(bot, false);
  assert.equal(reflexes.holdingLow(), false, "the hold on top over");
});

/** z25d's corridor at (99, 65): floor y 67, the interior y 68..71, the roof y 72 with its cell (99, 72, 65) dug; the pillar 68..70. */
function corridor(): CellLookup {
  const solid = { name: "nether_bricks", boundingBox: "block" };
  const rack = { name: "netherrack", boundingBox: "block" };
  const air = { name: "air", boundingBox: "empty" };
  return (x, y, z) => {
    if (x === 99 && z === 65 && y >= 68 && y <= 70) return rack;
    if (x === 99 && z === 65 && y === 72) return air;
    if (y <= 67 || y === 72 || z <= 63 || z >= 67) return y >= 73 ? air : solid;
    return air;
  };
}

// 27b (docs/phases/27b.md): east and west still over a drop, now with the words why no helper goes under their edge (the roof's
// block beside the head: no room to lean out); was "east over a drop, west over a drop, ...".
test("25a: the walls' plan on z25d's pillar top in the roof hole: north and south 1 to place, east and west over a drop, can close", () => {
  const plan = planWalls(corridor(), { x: 99, y: 71, z: 65 }, [], (n) => n === "air");
  assert.equal(plan.why, "east over a drop (no helper: no room to lean out (nether_bricks beside the head)), west over a drop (no helper: no room to lean out (nether_bricks beside the head)), south 1 to place, north 1 to place");
  assert.equal(plan.toFill, 2);
  assert.equal(plan.canClose, true);
  // The north cell's one face to place against is the corridor's wall (99, 71, 63); the eyes (72.62) are over the roof's bottom, so the
  // line to that face crosses the roof's block (99, 72, 64): hidden, which the plan's reading (the face's side only) does not see.
  const north = plan.sides.find((s) => s.name === "north");
  assert.deepEqual(north?.cells.map((c) => `${c.x},${c.y},${c.z} ${c.state}`), ["99,71,64 fill", "99,72,64 wall"]);
});
