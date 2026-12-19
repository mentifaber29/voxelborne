// Server tests of round 5z: out of lava with no footing in reach, the places of four deaths rebuilt
// by command at places of their own (testing/lavaSites.ts), each several times, and mc.mine towards
// lava beside the feet. LAVA_REPS (default 5) sets how often each place is tried.
//
// - r1's shaft (the coordinator's r1 R025, 717 to 730 s): one wide, 6 deep, the lava let in at
//   the feet from the east (the block there taken away as the model's mine did);
// - the same with the lava from above (an inlet in the shaft's west wall three over the floor, the
//   lava falling down the shaft onto the bot);
// - n4's pool (rev5v R070, 816 to 821 s): a pool one deep in a basalt delta, a wall two high east;
// - the cage run's trench (rev5y R102, 63 to 73 s and 121 to 128 s): a trench of lava one wide
//   and one deep at the foot of a drop of 5, walls two high; the bot falls in from 5 over it.
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { forgetLavaEscapes, inLavaNow } from "./lavaEscape";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { DELTA, EDGE, PIT, SHAFT, buildDelta, buildEdge, buildPit, buildShaft, clearDelta, clearEdge, clearPit, clearShaft, setAt, type LavaSite } from "./testing/lavaSites";
import { lavaBeside } from "./lavaEscape";
import { blockInSight } from "./sight";

const REPS = Number(process.env.LAVA_REPS ?? 5);
let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const inDim = (s: LavaSite, c: string): Promise<string> => arena.cmd(`execute in minecraft:${s.dim} run ${c}`);

before(async () => {
  arena = await openArena("LavaTestBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await clearShaft(cmd).catch(() => undefined);
  await clearDelta(cmd).catch(() => undefined);
  await clearPit(cmd).catch(() => undefined);
  await clearEdge(cmd).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const reflexLines = (cursor: number): Array<{ name: string; detail: string }> =>
  arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));

/** The kit the dead bots wore: a golden helmet, iron for the rest, the shield; the blocks and tools given. */
async function kit(items: Array<[string, number]>): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"], ["weapon.offhand", "shield"]]) {
    await cmd(`item replace entity {bot} ${slot.includes(".") ? slot : `armor.${slot}`} with minecraft:${item}`);
  }
  for (const [item, count] of items) await cmd(`give {bot} minecraft:${item} ${count}`);
  await eventually(() => items.every(([item, count]) => inventoryCount(arena.bot, item) >= count), "the kit");
}

/** Into the place: the bot at `p` (block coordinates and fractions), full health and food, no fire. */
async function placeBot(s: LavaSite, p: { x: number; y: number; z: number }): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  // 6z: each rep afresh (a second escape from the same cell within 30 s covers the edge's lava).
  forgetLavaEscapes(arena.bot);
  await inDim(s, `tp {bot} ${p.x} ${p.y} ${p.z}`);
  await eventually(() => String(arena.bot.game?.dimension ?? "").replace(/^minecraft:/, "") === s.dim && Math.hypot(arena.bot.entity.position.x - p.x, arena.bot.entity.position.z - p.z) < 0.5, `the bot at the ${s.dim} site`, 30000);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => arena.bot.health >= 20 && arena.bot.food >= 20, "full health and food", 8000);
  await inDim(s, `kill @e[type=!minecraft:player,x=${s.x - 12},y=${s.y - 8},z=${s.z - 12},dx=24,dy=20,dz=24]`);
}

interface Outcome {
  alive: boolean;
  out: boolean;
  lowest: number;
  health: number;
  seconds: number;
  passes: number;
  lines: string[];
  said: string[];
  at: string;
}

/** Waits until the bot has stood out of the lava for 2 s after the first escape, or died, or `ms`. */
async function watch(cursor: number, start: () => Promise<void>, ms = 20000): Promise<Outcome> {
  let lowest = arena.bot.health;
  let died = false;
  let passes = 0;
  const onHealth = (): void => {
    lowest = Math.min(lowest, arena.bot.health);
  };
  const onDeath = (): void => {
    died = true;
  };
  const onReaction = (r: { name: string }): void => {
    if (r.name === "escape_lava") passes++;
  };
  arena.bot.on("health", onHealth);
  arena.bot.once("death", onDeath);
  arena.bot.on("reaction_start" as never, onReaction as never);
  const t0said = Date.now();
  const said: string[] = [];
  const onSaid = (what: string): void => {
    said.push(`${((Date.now() - t0said) / 1000).toFixed(1)} s ${what}`);
  };
  arena.bot.on("lava_escape" as never, onSaid as never);
  const t0 = Date.now();
  let outSince: number | null = null;
  try {
    arena.body.reflexes.start();
    await start();
    while (Date.now() - t0 < ms && !died) {
      const out = passes > 0 && !inLavaNow(arena.bot) && arena.bot.entity.onGround && arena.body.reflexes.reacting === null;
      outSince = out ? (outSince ?? Date.now()) : null;
      if (outSince !== null && Date.now() - outSince > 2000) break;
      await sleep(100);
    }
  } finally {
    arena.bot.removeListener("health", onHealth);
    arena.bot.removeListener("death", onDeath);
    arena.bot.removeListener("reaction_start" as never, onReaction as never);
    arena.bot.removeListener("lava_escape" as never, onSaid as never);
  }
  const p = arena.bot.entity.position;
  const outcome: Outcome = {
    alive: !died && arena.bot.health > 0,
    out: !died && !inLavaNow(arena.bot),
    lowest: Math.round(lowest * 10) / 10,
    health: Math.round(arena.bot.health * 10) / 10,
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    passes,
    lines: reflexLines(cursor).filter((l) => l.name === "escape_lava").map((l) => l.detail),
    said,
    at: `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`
  };
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  return outcome;
}

function report(t: TestContext, label: string, results: Outcome[]): void {
  for (const [i, r] of results.entries()) t.diagnostic(`${label} #${i + 1}: ${r.alive ? "alive" : "DEAD"}, ${r.out ? "out" : "IN LAVA"}, lowest ${r.lowest}, health ${r.health}, ${r.passes} passes, ${r.seconds} s, at ${r.at}; ${r.lines.join(" | ")}; ways: ${r.said.join(" / ")}`);
  const alive = results.filter((r) => r.alive && r.out).length;
  t.diagnostic(`${label}: ${alive} of ${results.length} alive and out; lowest health ${Math.min(...results.map((r) => r.lowest))}`);
}

const SHAFT_FEET = { x: SHAFT.x + 0.5, y: SHAFT.y, z: SHAFT.z + 0.5 };

describe("r1's shaft (5z)", () => {
  test("lava let in at the feet from the east: out on a pillar, alive", async (t) => {
    const results: Outcome[] = [];
    for (let i = 0; i < REPS; i++) {
      await buildShaft(cmd);
      await placeBot(SHAFT, SHAFT_FEET);
      await kit([["cobbled_deepslate", 64], ["diamond_pickaxe", 1]]);
      await eventually(() => arena.bot.entity.onGround, "on the floor", 5000);
      const cursor = arena.body.events.cursor();
      // The model's mine of the block east of the feet, the lava lake behind it.
      results.push(await watch(cursor, () => setAt(cmd, SHAFT, [1, 0, 0], "minecraft:air")));
    }
    await clearShaft(cmd);
    report(t, "shaft, at the feet", results);
    for (const r of results) {
      assert.ok(r.alive && r.out, JSON.stringify(r));
      assert.match(r.lines.join(" | "), /out of the lava/, JSON.stringify(r));
    }
  });

  test("lava from above (falling down the shaft): out by a step dug into the wall or the lava walled off, alive", async (t) => {
    const results: Outcome[] = [];
    for (let i = 0; i < REPS; i++) {
      await buildShaft(cmd);
      await placeBot(SHAFT, SHAFT_FEET);
      await kit([["cobbled_deepslate", 64], ["diamond_pickaxe", 1]]);
      await eventually(() => arena.bot.entity.onGround, "on the floor", 5000);
      const cursor = arena.body.events.cursor();
      results.push(await watch(cursor, () => setAt(cmd, SHAFT, [-1, 3, 0], "minecraft:lava"), 25000));
    }
    await clearShaft(cmd);
    report(t, "shaft, from above", results);
    for (const r of results) assert.ok(r.alive && r.out, JSON.stringify(r));
  });

  test("lava at the feet with no blocks carried: a step dug into the wall, alive", async (t) => {
    const results: Outcome[] = [];
    for (let i = 0; i < Math.min(REPS, 3); i++) {
      await buildShaft(cmd);
      await placeBot(SHAFT, SHAFT_FEET);
      await kit([["diamond_pickaxe", 1]]);
      await eventually(() => arena.bot.entity.onGround, "on the floor", 5000);
      const cursor = arena.body.events.cursor();
      results.push(await watch(cursor, () => setAt(cmd, SHAFT, [1, 0, 0], "minecraft:air")));
    }
    await clearShaft(cmd);
    report(t, "shaft, no blocks", results);
    for (const r of results) assert.ok(r.alive && r.out, JSON.stringify(r));
  });
});

describe("the Nether's pools (5z)", () => {
  test("n4's pool in a basalt delta, one deep, a wall two high east: out, alive", async (t) => {
    const results: Outcome[] = [];
    for (let i = 0; i < REPS; i++) {
      await buildDelta(cmd);
      await placeBot(DELTA, { x: DELTA.x - 3.5, y: DELTA.y, z: DELTA.z + 0.5 });
      await kit([["cobblestone", 63], ["netherrack", 50], ["iron_pickaxe", 1], ["iron_sword", 1]]);
      const cursor = arena.body.events.cursor();
      // Into the cell it died in, as it walked in (its feet 0.7 east in the cell).
      results.push(await watch(cursor, () => inDim(DELTA, `tp {bot} ${DELTA.x + 0.7} ${DELTA.y} ${DELTA.z + 0.5}`).then(() => undefined)));
    }
    await clearDelta(cmd);
    report(t, "delta pool", results);
    for (const r of results) assert.ok(r.alive && r.out, JSON.stringify(r));
  });

  test("the cage run's trench at the foot of a drop of 5: fallen in, out, alive", async (t) => {
    const results: Outcome[] = [];
    for (let i = 0; i < REPS; i++) {
      await buildPit(cmd);
      // On the ledge it stood on (19344, 70, -8354 is basalt), then over the trench, falling.
      await placeBot(PIT, { x: PIT.x + 0.5, y: PIT.y + 5, z: PIT.z + 1.5 });
      await kit([["cobblestone", 125], ["basalt", 12], ["iron_pickaxe", 1], ["iron_sword", 1]]);
      const cursor = arena.body.events.cursor();
      results.push(await watch(cursor, () => inDim(PIT, `tp {bot} ${PIT.x + 0.9} ${PIT.y + 5} ${PIT.z + 0.6}`).then(() => undefined)));
    }
    await clearPit(cmd);
    report(t, "cage trench", results);
    for (const r of results) assert.ok(r.alive && r.out, JSON.stringify(r));
  });
});

describe("a pool's edge (5z)", () => {
  test("in a pool one deep at its edge: out onto the shore, then a step back from the edge (a knock-back no longer puts it in), alive", async (t) => {
    const results: Outcome[] = [];
    for (let i = 0; i < REPS; i++) {
      await buildEdge(cmd);
      await placeBot(EDGE, { x: EDGE.x - 4.5, y: EDGE.y, z: EDGE.z + 0.5 });
      await kit([["cobblestone", 64], ["iron_pickaxe", 1]]);
      const cursor = arena.body.events.cursor();
      results.push(await watch(cursor, () => inDim(EDGE, `tp {bot} ${EDGE.x + 0.4} ${EDGE.y - 1} ${EDGE.z + 0.5}`).then(() => undefined)));
      const feet = new Vec3(Math.floor(arena.bot.entity.position.x), Math.floor(arena.bot.entity.position.y + 0.2), Math.floor(arena.bot.entity.position.z));
      results[results.length - 1].at += lavaBeside((p) => arena.bot.blockAt(p), feet) ? " AT THE EDGE" : " a step back from the edge";
    }
    await clearEdge(cmd);
    report(t, "pool edge", results);
    for (const r of results) {
      assert.ok(r.alive && r.out, JSON.stringify(r));
      assert.match(r.at, /a step back from the edge/, JSON.stringify(r));
    }
  });
});

describe("an open floor (5z)", () => {
  test("a source set at the feet on the arena's floor (body.itest's \"gets out of lava\"): out and clear of its run, alive", async (t) => {
    const results: Outcome[] = [];
    for (let i = 0; i < REPS; i++) {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      await arena.reset();
      await kit([["cobblestone", 16]]);
      const here = arena.at(0, 0, 0);
      const cursor = arena.body.events.cursor();
      results.push(await watch(cursor, () => arena.cmd(`execute in minecraft:overworld run setblock ${here.x} ${here.y} ${here.z} minecraft:lava`).then(() => undefined), 12000));
      // As body.itest asks: the feet's cell not lava once the reflex has reported.
      const p = arena.bot.entity.position.floored();
      results[results.length - 1].at += ` feet in ${arena.bot.blockAt(p)?.name}`;
      await arena.cmd(`execute in minecraft:overworld run fill ${here.x - 6} ${here.y} ${here.z - 6} ${here.x + 6} ${here.y} ${here.z + 6} minecraft:air replace minecraft:lava`);
    }
    report(t, "open floor", results);
    for (const r of results) {
      assert.ok(r.alive && r.out, JSON.stringify(r));
      assert.doesNotMatch(r.at, /feet in lava/, JSON.stringify(r));
    }
  });
});

describe("mc.mine towards lava beside the feet (5z)", () => {
  test("refused with allowLava too, the lava stays out; from a block higher the wall opens onto the lake, which lies below the feet", async (t) => {
    await buildShaft(cmd);
    await placeBot(SHAFT, SHAFT_FEET);
    await kit([["cobbled_deepslate", 64], ["diamond_pickaxe", 1]]);
    await eventually(() => arena.bot.entity.onGround, "on the floor", 5000);
    const east = { x: SHAFT.x + 1, y: SHAFT.y, z: SHAFT.z };
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    try {
      const plain = await arena.body.runProgram(`await mc.mine(${JSON.stringify(east)});`);
      t.diagnostic(`without allowLava: ${plain.error?.code}: ${plain.error?.message}`);
      assert.equal(plain.error?.code, "lava_nearby");
      assert.doesNotMatch(plain.error?.message ?? "", /Pass \{ allowLava: true \}|allowLava: true \} digs it/, "no invitation beside the feet");
      const allowed = await arena.body.runProgram(`await mc.mine(${JSON.stringify(east)}, { allowLava: true });`);
      t.diagnostic(`with allowLava: ${allowed.error?.code}: ${allowed.error?.message}`);
      assert.equal(allowed.error?.code, "lava_nearby");
      assert.match(allowed.error?.message ?? "", /run onto the bot/);
      assert.match(allowed.error?.message ?? "", /up to y \d+/);
      await sleep(4000);
      assert.equal(arena.bot.blockAt(new Vec3(east.x, east.y, east.z))?.name, "deepslate", "the wall is whole");
      assert.equal(inLavaNow(arena.bot), false);
      assert.ok(!reflexLines(cursor).some((l) => l.name === "escape_lava"), JSON.stringify(reflexLines(cursor)));
      // The way the message says: the feet over the lava's top (y 1 here: two up), then the wall at the feet and the head.
      const up = await arena.body.runProgram(`await mc.pillar(2); await mc.mine({ x: ${east.x}, y: ${east.y + 2}, z: ${east.z} }); return await mc.mine({ x: ${east.x}, y: ${east.y + 3}, z: ${east.z} });`);
      t.diagnostic(`from two up: ${up.error ? `${up.error.code}: ${up.error.message}` : JSON.stringify(up.value)}`);
      assert.equal(up.error, undefined);
      await sleep(3000);
      const lake = new Vec3(SHAFT.x + 2, SHAFT.y + 1, SHAFT.z);
      assert.equal(arena.bot.blockAt(lake)?.name, "lava");
      assert.ok(blockInSight(arena.bot, lake), "the lake's top in sight");
      assert.equal(inLavaNow(arena.bot), false);
      assert.ok(!reflexLines(cursor).some((l) => l.name === "escape_lava"), JSON.stringify(reflexLines(cursor)));
      assert.ok(arena.bot.health >= 19, `health ${arena.bot.health}`);
    } finally {
      arena.body.reflexes.stop();
      await clearShaft(cmd);
    }
  });
});
