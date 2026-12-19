// A cliff over the lava sea (phase 5i): r1 run 3 fell 56 blocks into lava 25 s after its arrival in
// the Nether, walking towards nether bricks seen across the lava sea. Built beside the arena, in the
// open: a shelf, a drop of 56 to a lava lake, and ground on the far side. Needs a running server.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { recordFalls, type FallRecord } from "./fallLog";
import { goTo } from "./nav";
import { forgetLavaBridgePause, lavaBridgeEvents } from "./lavaBridge";
import { nearbyEntities } from "./observe";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ctx = () => arena.body.context(new AbortController().signal);
const falls: FallRecord[] = [];

/** The site: 30 east of the arena's centre, outside its walls, in the open air at its floor's height. */
const site = () => ({ x: arena.origin.x + 30, y: arena.origin.y, z: arena.origin.z });
const DEPTH = 56;
const GAP = 16;

async function clearSite(): Promise<void> {
  const s = site();
  await h.fill({ x: s.x - 8, y: s.y - 3, z: s.z - 9 }, { x: s.x + GAP + 10, y: s.y + 4, z: s.z + 9 }, "air");
  await h.fill({ x: s.x - 8, y: s.y - DEPTH - 1, z: s.z - 9 }, { x: s.x + GAP + 10, y: s.y - DEPTH, z: s.z + 9 }, "air");
}

async function buildSite(): Promise<void> {
  const s = site();
  await h.run(`forceload add ${s.x - 8} ${s.z - 9} ${s.x + GAP + 10} ${s.z + 9}`);
  await clearSite();
  // The shelf the bot stands on, three thick, its east edge at s.x.
  await h.fill({ x: s.x - 7, y: s.y - 3, z: s.z - 8 }, { x: s.x, y: s.y - 1, z: s.z + 8 }, "netherrack");
  // The lava lake 56 below, in a basin.
  await h.fill({ x: s.x - 8, y: s.y - DEPTH - 1, z: s.z - 9 }, { x: s.x + GAP + 10, y: s.y - DEPTH, z: s.z + 9 }, "stone");
  await h.fill({ x: s.x - 7, y: s.y - DEPTH, z: s.z - 8 }, { x: s.x + GAP + 9, y: s.y - DEPTH, z: s.z + 8 }, "lava");
  // The far side.
  await h.fill({ x: s.x + GAP, y: s.y - 3, z: s.z - 3 }, { x: s.x + GAP + 8, y: s.y - 1, z: s.z + 3 }, "netherrack");
  await eventually(() => h.nameAt({ x: s.x, y: s.y - 1, z: s.z }) === "netherrack" && h.nameAt({ x: s.x + 5, y: s.y - DEPTH, z: s.z }) === "lava", "the site at the client", 20000);
}

before(async () => {
  arena = await openArena("CliffTestBot");
  recordFalls(arena.bot, (fall) => falls.push(fall));
});

after(async () => {
  await clearSite().catch(() => undefined);
  await h.run(`forceload remove ${site().x - 8} ${site().z - 9} ${site().x + GAP + 10} ${site().z + 9}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
  falls.length = 0;
});

/** A stone block 14 high west of the arena with a shaft down its middle to a water pool (5i: r1 run 4's cave pool). */
const shaft = () => ({ x: arena.origin.x - 30, y: arena.origin.y, z: arena.origin.z });

async function buildShaft(): Promise<void> {
  const c = shaft();
  await h.run(`forceload add ${c.x - 4} ${c.z - 4} ${c.x + 4} ${c.z + 4}`);
  await h.fill({ x: c.x - 3, y: c.y - 15, z: c.z - 3 }, { x: c.x + 3, y: c.y + 3, z: c.z + 3 }, "air");
  await h.fill({ x: c.x - 2, y: c.y - 14, z: c.z - 2 }, { x: c.x + 2, y: c.y - 1, z: c.z + 2 }, "stone");
  await h.fill({ x: c.x, y: c.y - 12, z: c.z }, { x: c.x, y: c.y - 1, z: c.z }, "air");
  await h.setBlock({ x: c.x, y: c.y - 13, z: c.z }, "water");
  await eventually(() => h.nameAt({ x: c.x, y: c.y - 13, z: c.z }) === "water" && h.nameAt({ x: c.x, y: c.y - 1, z: c.z }) === "air", "the shaft at the client", 20000);
}

describe("a drop into water (5i)", () => {
  after(async () => {
    const c = shaft();
    await h.fill({ x: c.x - 3, y: c.y - 15, z: c.z - 3 }, { x: c.x + 3, y: c.y + 3, z: c.z + 3 }, "air").catch(() => undefined);
    await h.run(`forceload remove ${c.x - 4} ${c.z - 4} ${c.x + 4} ${c.z + 4}`).catch(() => undefined);
  });

  test("goTo to the pool at the foot of a 12-deep shaft: no drop of more than 4 into the water", async () => {
    await buildShaft();
    await h.give("iron_pickaxe");
    const c = shaft();
    await arena.cmd(`tp {bot} ${c.x + 2 + 0.5} ${c.y} ${c.z + 0.5}`);
    await eventually(() => Math.abs(arena.bot.entity.position.x - (c.x + 2.5)) < 0.5 && arena.bot.entity.onGround, "on the block", 10000);
    const outcome = await goTo(ctx(), { x: c.x, y: c.y - 12, z: c.z }, { range: 1, timeoutMs: 60000 }).then(
      (r) => `arrived ${JSON.stringify(r)}`,
      (error) => `refused: ${error instanceof Error ? error.message : String(error)}`
    );
    // Before 5i the pathfinder planned the 12-block drop into the pool.
    assert.deepEqual(falls.filter((f) => f.blocks > 4).map((f) => `${f.blocks} into ${f.landedIn}`), [], `${outcome}; ${JSON.stringify(falls)}`);
  });
});

describe("a cliff over lava (5i)", () => {
  test("goTo to the far side of a 56-block drop onto lava, with 60 cobblestone: no plugin bridge out over it, across by the lava bridge's routine or refused, no fall", async (t) => {
    await buildSite();
    await h.give("cobblestone", 60);
    forgetLavaBridgePause(arena.bot);
    const cursor = lavaBridgeEvents(arena.bot).length;
    const s = site();
    await arena.cmd(`tp {bot} ${s.x - 3 + 0.5} ${s.y} ${s.z + 0.5}`);
    await eventually(() => Math.abs(arena.bot.entity.position.x - (s.x - 2.5)) < 0.5 && arena.bot.entity.onGround, "on the shelf", 10000);
    const outcome = await goTo(ctx(), { x: s.x + GAP + 4, y: s.y, z: s.z }, { range: 2, timeoutMs: 60000 }).then(
      (r) => `arrived ${JSON.stringify(r)}`,
      (error) => `refused: ${error instanceof Error ? error.message : String(error)}`
    );
    // Before 5i (lava searched 48 deep) the plugin bridged across. Since 5k it never bridges over a
    // deadly drop (once a cached search was quick enough, it bridged along the lava lake's rim, where
    // the drop lands on stone, and fell 3 times in 4): the lava bridge's routine crosses it, sneak
    // held, when its verdict allows (calm, 60 blocks, full health: it does), or goTo is refused.
    const events = lavaBridgeEvents(arena.bot).slice(cursor);
    t.diagnostic(`${outcome}; ${events.join(" | ")}`);
    assert.deepEqual(falls.map((f) => `${f.blocks} into ${f.landedIn}`), [], JSON.stringify(falls));
    if (/^arrived/.test(outcome)) {
      assert.ok(events.some((e) => /^\S+ across: /.test(e)), `across by the routine: ${events.join(" | ")}`);
      assert.ok(arena.bot.entity.position.x >= s.x + GAP, `on the far side: ${arena.bot.entity.position}`);
    } else {
      assert.match(outcome, /^refused/, outcome);
      assert.ok(arena.bot.entity.position.x <= s.x + 1, `on the shelf: ${arena.bot.entity.position}`);
    }
  });

  test("in danger (health 14), a walk along the shelf's edge keeps a step back from it (5q: calm it may walk the edge)", async () => {
    await buildSite();
    const s = site();
    await arena.cmd("damage {bot} 6 minecraft:generic");
    await eventually(() => arena.bot.health <= 14.5, "health 14", 5000);
    await arena.cmd(`tp {bot} ${s.x + 0.5} ${s.y} ${s.z - 7 + 0.5}`);
    await eventually(() => Math.abs(arena.bot.entity.position.z - (s.z - 6.5)) < 0.5 && arena.bot.entity.onGround, "at the edge", 10000);
    let onEdge = 0;
    let samples = 0;
    const timer = setInterval(() => {
      const p = arena.bot.entity.position;
      if (Math.abs(p.z - (s.z + 0.5)) <= 4) {
        samples += 1;
        if (Math.floor(p.x) === s.x) onEdge += 1;
      }
    }, 50);
    try {
      await goTo(ctx(), { x: s.x, y: s.y, z: s.z + 7 }, { range: 1, timeoutMs: 30000 });
    } finally {
      clearInterval(timer);
    }
    assert.ok(samples >= 5, `${samples} samples in the middle`);
    // Without the edge cost the way runs along the edge column, every sample on it.
    assert.ok(onEdge <= 1, `${onEdge} of ${samples} samples in the middle on the edge column`);
    assert.deepEqual(falls, []);
  });

  test("in fire at the shelf's edge, walls inland: out of the fire, still on the shelf (5i: n3 ran on off a cliff, 41 blocks)", async () => {
    await buildSite();
    const s = site();
    // Walls one cell in from the edge, so the footings out of the fire are along the edge.
    await h.fill({ x: s.x - 1, y: s.y, z: s.z - 2 }, { x: s.x - 1, y: s.y + 1, z: s.z + 2 }, "stone");
    await h.setBlock({ x: s.x, y: s.y, z: s.z }, "fire");
    await eventually(() => h.nameAt({ x: s.x, y: s.y, z: s.z }) === "fire", "the fire at the client", 10000);
    await arena.cmd(`tp {bot} ${s.x + 0.5} ${s.y} ${s.z + 0.5}`);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    try {
      await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "out_of_fire"), "the out_of_fire reflex", 10000);
      await new Promise((r) => setTimeout(r, 1500));
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    assert.deepEqual(falls, []);
    assert.ok(arena.bot.entity.position.y >= s.y - 0.1 && arena.bot.entity.position.x < s.x + 1, `on the shelf: ${arena.bot.entity.position}`);
  });

  test("hit by a zombie 6 blocks off while standing at the edge: it steps back from the edge, then fights", async () => {
    await buildSite();
    await h.give("iron_sword");
    const s = site();
    await arena.cmd(`tp {bot} ${s.x + 0.5} ${s.y} ${s.z + 0.5}`);
    await eventually(() => Math.floor(arena.bot.entity.position.x) === s.x && arena.bot.entity.onGround, "at the edge", 10000);
    await h.run(`summon minecraft:zombie ${s.x - 6 + 0.5} ${s.y} ${s.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "the zombie");
    const cursor = arena.body.events.cursor();
    // old3 (docs/phases/old3.md): the command's hit comes with the game's knockback (0.4, away from the
    // zombie: east, over the edge), about 0.9 of a block on the ground, which no zombie 6 off could deal: the bot stood on the
    // edge column's middle and was off the shelf before the reflexes' first read ("attacked by zombie from 7.4 blocks", then
    // dead in the lava 56 below). Knockback resistance for the hit alone, so the case is the one named: at the edge, hit.
    await arena.cmd("attribute {bot} minecraft:knockback_resistance base set 1");
    arena.body.reflexes.start();
    try {
      // The hit, as the zombie's: the defend reflex goes for whoever hit the bot within 8.
      await arena.cmd(`damage {bot} 2 minecraft:mob_attack by @e[type=minecraft:zombie,limit=1,sort=nearest]`);
      await arena.cmd("attribute {bot} minecraft:knockback_resistance base set 0");
      await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "defend"), "the defend reflex's end", 30000);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      await arena.cmd("attribute {bot} minecraft:knockback_resistance base set 0").catch(() => undefined);
    }
    const defend = arena.body.events.since(cursor).find((e) => e.type === "reflex" && e.name === "defend") as { detail: string } | undefined;
    assert.match(defend?.detail ?? "", /stepped back from the edge of a deadly drop to .*; killed zombie/, defend?.detail);
    assert.deepEqual(falls, []);
  });
});

describe("a bridge out over a pit 25 deep (5j: a 28-block fall bridging backwards in n3)", () => {
  const pit = () => ({ x: arena.origin.x + 30, y: arena.origin.y, z: arena.origin.z - 20 });
  const PIT = 25;
  const SPAN = 8;
  async function buildPit(): Promise<void> {
    const s = pit();
    await h.run(`forceload add ${s.x - 8} ${s.z - 4} ${s.x + SPAN + 10} ${s.z + 4}`);
    await h.fill({ x: s.x - 8, y: s.y - PIT - 1, z: s.z - 4 }, { x: s.x + SPAN + 10, y: s.y + 3, z: s.z + 4 }, "air");
    await h.fill({ x: s.x - 6, y: s.y - 1, z: s.z - 2 }, { x: s.x, y: s.y - 1, z: s.z + 2 }, "stone");
    await h.fill({ x: s.x + SPAN, y: s.y - 1, z: s.z - 2 }, { x: s.x + SPAN + 6, y: s.y - 1, z: s.z + 2 }, "stone");
    await h.fill({ x: s.x - 8, y: s.y - PIT - 1, z: s.z - 4 }, { x: s.x + SPAN + 10, y: s.y - PIT - 1, z: s.z + 4 }, "stone");
    await eventually(() => h.nameAt({ x: s.x, y: s.y - 1, z: s.z }) === "stone" && h.nameAt({ x: s.x + SPAN, y: s.y - 1, z: s.z }) === "stone", "the pit at the client", 20000);
  }

  test("goTo across it with cobblestone, five times: across by the lava bridge's routine, no fall (5k: the plugin never bridges over a deadly drop)", async () => {
    const s = pit();
    const outcomes: string[] = [];
    try {
      for (let trial = 0; trial < 5; trial++) {
        await arena.reset();
        falls.length = 0;
        await buildPit();
        await h.give("cobblestone", 32);
        await arena.cmd(`tp {bot} ${s.x - 3 + 0.5} ${s.y} ${s.z + 0.5} -90 0`);
        await eventually(() => Math.abs(arena.bot.entity.position.x - (s.x - 2.5)) < 0.5 && arena.bot.entity.onGround, "on the near side", 10000);
        forgetLavaBridgePause(arena.bot);
        const cursor = lavaBridgeEvents(arena.bot).length;
        const outcome = await goTo(ctx(), { x: s.x + SPAN + 3, y: s.y, z: s.z }, { range: 1, timeoutMs: 60000 }).then(
          () => "across",
          (e: unknown) => `refused: ${e instanceof Error ? e.message.slice(0, 60) : String(e)}`
        );
        const routine = lavaBridgeEvents(arena.bot).slice(cursor).some((e) => /^\S+ across: /.test(e)) ? " by the routine" : "";
        outcomes.push(`${outcome}${routine}; falls ${falls.map((f) => `${f.blocks}`).join(",") || "none"}`);
      }
    } finally {
      await h.fill({ x: s.x - 8, y: s.y - PIT - 1, z: s.z - 4 }, { x: s.x + SPAN + 10, y: s.y + 3, z: s.z + 4 }, "air").catch(() => undefined);
      await h.run(`forceload remove ${s.x - 8} ${s.z - 4} ${s.x + SPAN + 10} ${s.z + 4}`).catch(() => undefined);
    }
    console.log("BRIDGE", JSON.stringify(outcomes));
    assert.ok(outcomes.every((o) => o === "across by the routine; falls none"), JSON.stringify(outcomes));
  });
});
