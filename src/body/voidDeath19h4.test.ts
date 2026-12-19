// Round 19h4 (docs/phases/19h4.md), the owner's word of 2026-12-05 (on 19h3's question 2): a death the owner
// allows (in the End with a pillar open and none of the means against the crystals, 19h2) no longer ends z1. The body's read
// of a death as it comes (voidDeath.ts watchAllowedDeath): the End, the crystal book's open pillars, and the means on what
// was carried a moment before, never on the inventory the death itself empties. A fake bot, short times (10 ms reads, 500 ms
// settle).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { crystalsLineKnobs, endMeansOf, noteEndReset } from "./crystalBook";
import { allowedDeathWhy, deathAllowedIn, voidDeathKnobs, watchAllowedDeath } from "./voidDeath";

/** z19a-s1's inventory at 424.1 min (19h2's kit, voidDeath19h3.test.ts): no pickaxe and none to make, no pillar block, 18 arrows and no bow. */
const Z19A: Record<string, number> = { stick: 34, iron_door: 24, torch: 23, arrow: 18, gravel: 12, warped_roots: 10, feather: 9, string: 6, warped_nylium: 5, oak_door: 4, jungle_door: 3, leather: 2, nether_brick_fence: 2, ender_eye: 1, flint_and_steel: 1, furnace: 1, golden_helmet: 1, iron_bars: 1, iron_boots: 1, iron_chestplate: 1, iron_helmet: 1, iron_ingot: 1, iron_leggings: 1, jungle_boat: 1, shield: 1, stone_sword: 1, warped_fungus: 1, water_bucket: 1, white_dye: 1 };
const Z19A_WHY = "in the End with 10 of 10 pillars open and none of the means against the crystals (no pickaxe and none to be made, 0 of the 16 blocks a tower takes, 18 arrows and no bow)";

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const READ_MS = 10;
const SETTLE_MS = 500;

/** A bot in a world with a kit; `kit` and `dimension` change as the test says; the crystal book fresh (every pillar open). */
function fakeBot(kit: Record<string, number>, dimension = "minecraft:the_end") {
  const state = { kit };
  const inventory = Object.assign(new EventEmitter(), { items: () => Object.entries(state.kit).map(([name, count]) => ({ name, count })), slots: [] });
  const bot = Object.assign(new EventEmitter(), { health: 20, game: { dimension, minY: 0 }, inventory, entity: { position: new Vec3(9.5, 60, 0.5) }, entities: {} });
  noteEndReset(bot as never, true);
  const read = watchAllowedDeath(bot as never, READ_MS, SETTLE_MS);
  return { bot, state, read, done: () => bot.emit("end") };
}

test("19h4 deathAllowedIn and its why: 19h2's state, in the End only; the why in words", () => {
  const none = endMeansOf(Z19A);
  assert.equal(deathAllowedIn("minecraft:the_end", 10, none), true);
  assert.equal(deathAllowedIn("minecraft:overworld", 10, none), false, "the overworld");
  assert.equal(deathAllowedIn("the_nether", 10, none), false, "the Nether");
  assert.equal(deathAllowedIn("minecraft:the_end", 0, none), false, "every pillar cleared");
  assert.equal(deathAllowedIn("minecraft:the_end", 10, endMeansOf({ ...Z19A, bow: 1 })), false, "a bow with the arrows");
  assert.equal(allowedDeathWhy(10, none), Z19A_WHY);
  // 19h3's void switch is the body's guard, not the death's allowance: a death in that state is allowed with it off too.
  const before = voidDeathKnobs.on;
  voidDeathKnobs.on = false;
  try {
    assert.equal(deathAllowedIn("minecraft:the_end", 10, none), true);
  } finally {
    voidDeathKnobs.on = before;
  }
  crystalsLineKnobs.noMeansDeath = false;
  try {
    assert.equal(deathAllowedIn("minecraft:the_end", 10, none), false, "19h2's knob off: no death allowed");
  } finally {
    crystalsLineKnobs.noMeansDeath = true;
  }
});

test("19h4 watchAllowedDeath: z19a-s1's kit in the End for a while: an allowed death, with why; one reader a bot", async () => {
  const f = fakeBot(Z19A);
  try {
    await sleep(SETTLE_MS + 150);
    const read = f.read();
    assert.ok(read, "allowed");
    assert.equal(read.open, 10);
    assert.equal(read.why, Z19A_WHY);
    assert.equal(watchAllowedDeath(f.bot as never), f.read, "installed once a bot");
  } finally {
    f.done();
  }
});

test("19h4 watchAllowedDeath: the death's emptying of the slots is no loss of the means (a bow carried up to the death)", async () => {
  const f = fakeBot({ ...Z19A, bow: 1 });
  try {
    await sleep(SETTLE_MS + 150);
    assert.equal(f.read(), null, "a bow and arrows: no allowed death");
    // The server empties the inventory before the health update that says the death (events.ts SUDDEN_EMPTY_MS).
    f.state.kit = {};
    assert.equal(f.read(), null, "emptied, read at once");
    await sleep(30);
    assert.equal(f.read(), null, "emptied and read again by the sampler, still within the moment");
    // Slot by slot: the bow gone first, the rest after.
    const g = fakeBot({ ...Z19A, bow: 1 });
    try {
      await sleep(SETTLE_MS + 150);
      const { bow: _bow, ...rest } = g.state.kit;
      g.state.kit = rest;
      await sleep(25);
      assert.equal(g.read(), null, "the bow's slot emptied first");
    } finally {
      g.done();
    }
  } finally {
    f.done();
  }
});

test("19h4 watchAllowedDeath: a means lost a while before the death (the arrows shot) makes it allowed; a gain counts at once", async () => {
  const { arrow: _arrow, ...noArrows } = Z19A;
  const f = fakeBot({ ...Z19A, bow: 1 });
  try {
    await sleep(SETTLE_MS + 150);
    assert.equal(f.read(), null);
    f.state.kit = { ...noArrows, bow: 1 };
    await sleep(SETTLE_MS + 150);
    const read = f.read();
    assert.ok(read, "the bow without arrows is no means");
    assert.match(read.why, /no pickaxe and none to be made, 0 of the 16 blocks a tower takes, no arrows\)$/);
    // A bow's arrows picked up a moment before the death: read at once.
    f.state.kit = { ...Z19A, bow: 1 };
    f.bot.inventory.emit("updateSlot", 9, null, { name: "arrow", count: 18 });
    assert.equal(f.read(), null, "the gain read at once");
  } finally {
    f.done();
  }
});

test("19h4 watchAllowedDeath: the why keeps the kit when all of it goes at once a moment before the death's health update", async () => {
  const f = fakeBot(Z19A);
  try {
    await sleep(SETTLE_MS + 150);
    f.state.kit = {};
    await sleep(30);
    const read = f.read();
    assert.ok(read, "still allowed: none of the means before either");
    assert.equal(read.why, Z19A_WHY, "the kit as it was, not the emptied inventory");
  } finally {
    f.done();
  }
});

test("19h4 watchAllowedDeath: out of the End, every pillar cleared, 19h2's knob off, or no read since the bot came into the End: none", async () => {
  const f = fakeBot(Z19A, "minecraft:overworld");
  try {
    await sleep(SETTLE_MS + 150);
    assert.equal(f.read(), null, "the overworld");
    f.bot.game.dimension = "minecraft:the_end";
    assert.equal(f.read(), null, "just come into the End: nothing read there yet");
    await sleep(SETTLE_MS + 150);
    assert.ok(f.read(), "read in the End for a while");
    noteEndReset(f.bot as never, false);
    assert.equal(f.read(), null, "every pillar cleared: the dragon fight is open");
    noteEndReset(f.bot as never, true);
    crystalsLineKnobs.noMeansDeath = false;
    try {
      assert.equal(f.read(), null, "19h2's knob off");
    } finally {
      crystalsLineKnobs.noMeansDeath = true;
    }
    assert.ok(f.read());
    // Dead (health 0): no more reads; the last one before stands.
    f.bot.health = 0;
    f.state.kit = { ...Z19A, bow: 1 };
    await sleep(30);
    assert.ok(f.read(), "a dead body's inventory is not read");
  } finally {
    f.done();
  }
});
