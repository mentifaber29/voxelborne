// Round 13s (docs/phases/13s.md): z13g-s7's death (the line df303ec1, server 7, 81.6 min, "tried to swim in lava"): two hoglins
// at a cliff's edge 39 over the lava sea; 11p's fence put in with the shield down for its clicks, three open blows there threw
// the bot onto its own fence and then onto the next, a column two high and one wide at the edge, and the blocked blows pushed
// it off the column's end. Offline on the place (the fixture 13s-z13g-s7-rim, the run's seven fence blocks back to air): the
// rule for a second hoglin at hand (rimFence.ts twoAtHand), the fence the line would have read there, the words the guard and
// 13d's shield rule read.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { Bot } from "mineflayer";
import { fenceFrom, fenceKnobs, holdForTheBlow, pairWaitFor, twoAtHand } from "./rimFence";
import { rimGuardOnlyRead } from "./shield";
import { readSite, siteLookup } from "./testing/siteFixture";

const RIM = siteLookup(readSite("13s-z13g-s7-rim"));
/** The bot at the first fence (-23.28 s), the two hoglins where their first hits came from (-23.11 and -22.38 s). */
const FEET = { x: -2499.44, y: 65, z: -368.55 };
const H15260 = { x: -2499.4, y: 65, z: -366.8, name: "hoglin", width: 1.3965 };
const H15259 = { x: -2498.3, y: 66, z: -368.7, name: "hoglin", width: 1.3965 };

test("13s twoAtHand: z13g-s7's two hoglins at the first fence (1.8 and 1.5 off): two; the second coming 5 off (rimFence11p's pair): two; 9 off, or one: not", () => {
  assert.equal(twoAtHand(FEET, [H15260, H15259]), true, "the run's two");
  assert.equal(twoAtHand(FEET, [H15260]), false, "one");
  assert.equal(twoAtHand(FEET, [H15260, { ...H15259, x: -2494.3 }]), true, "the second 5.2 off, coming: at the bot within the clicks");
  assert.equal(twoAtHand(FEET, [H15260, { ...H15259, x: -2489.3 }]), false, "the second 10 off: not yet");
  assert.equal(twoAtHand(FEET, []), false, "none");
});

test("13s the place: at the run's first fence the line reads a fence on the cliff's side (its blocked push over the edge, cells beside it)", () => {
  const from = fenceFrom((p: Vec3) => RIM(p) as never, FEET, [H15260, H15259], 20);
  assert.ok(from, "the push carries it over the edge from there");
  assert.ok(!("why" in from!.plan), `a fence there: ${JSON.stringify(from!.plan)}`);
  const cells = (from!.plan as { cells: Vec3[] }).cells;
  assert.ok(cells.length >= 1 && cells.every((c) => c.x <= -2500), `beside it to the west, the cliff's side: ${cells.map((c) => `${c.x},${c.y},${c.z}`).join(" ")}`);
  // The run's fence blocks are air in the fixture (put back): the cells it read are open.
  for (const c of cells) assert.equal(RIM(new Vec3(c.x, c.y, c.z))?.name, "air", `${c.x},${c.y},${c.z} open`);
});

test("13s the words: the guard goes on to 10z's step and 13d's step back in, and the fight keeps its shield up (a read only)", () => {
  const words = "hoglin's blocked blow pushes it over a deadly edge: no fence (two at hand: no time for its clicks with the shield down)";
  assert.ok(/: no fence|: no blocks for a fence/.test(words), "rimFence.ts guardTheRim's read of the fence's words");
  assert.equal(rimGuardOnlyRead(words), true, "shield.ts rimGuardOnlyRead: the shield as the fight had it");
});

test("13s pairWaitFor: at the cliff's edge with the second hoglin at hand, the sword waits in the window until it has swung too", () => {
  const first = { id: 1, name: "hoglin", position: new Vec3(H15260.x, H15260.y, H15260.z) };
  const second = { id: 2, name: "hoglin", position: new Vec3(H15259.x, H15259.y, H15259.z) };
  const self = { id: 99, name: "player", position: new Vec3(FEET.x, FEET.y, FEET.z) };
  const bot = { entity: self, health: 20, entities: { 1: first, 2: second, 99: self }, blockAt: (p: Vec3) => RIM(p) } as unknown as Bot;
  assert.equal(holdForTheBlow(bot, first as never), true, "the place: an open blow carries the bot over the edge");
  const wait = pairWaitFor(bot);
  const now = Date.now();
  assert.equal(wait(first as never, new Map([[1, now]])), true, "the first just swung, the second not: the window waits");
  assert.equal(wait(first as never, new Map([[1, now], [2, now - 150]])), false, "both swung: strike");
  assert.equal(wait(first as never, new Map([[1, now], [2, now - 1500]])), true, "the second's swing long ago: it may strike any moment");
  const alone = { ...bot, entities: { 1: first, 99: self } } as unknown as Bot;
  assert.equal(pairWaitFor(alone)(first as never, new Map([[1, now]])), false, "one hoglin: the window as before");
  fenceKnobs.pairWindow = false;
  try {
    assert.equal(wait(first as never, new Map([[1, now]])), false, "the knob off: the line");
  } finally {
    fenceKnobs.pairWindow = true;
  }
});
