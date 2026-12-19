// Air without doors in a flooded cave (phase 4o2), and the head in a block. A tunnel two high and
// 40 long cut through stone, full of water, a dry room at its west end; no door carried. From
// several air levels (the bot held in the water with the reflexes off until its air is down to
// that), with and without blocks: the reflex goes back to the dry room when that is within the air,
// else digs a pocket (into the ceiling; under a thin roof with the sea over it, into the wall or the
// floor) and breathes there. The suffocation reflex: gravel or sand dropped on the bot in a shaft,
// dry and under water.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { DAMAGE_TYPES } from "../eval/hits";
import { proveHands, summonArmed } from "./testing/spawnHand";
import { digOutKnobs } from "./digOut";

let arena: Arena;
const h = arenaHelpers(() => arena);

/** The tunnel's floor at y 100 (stone), water in y 101 and 102, its ceiling at 103; along x from 1 to 40 at z 0. The dry room x -4 to 0. */
const C = { x: 8700, y: 100, z: 8400 };
const at = (dx: number, dy: number, dz: number): Vec3Like => ({ x: C.x + dx, y: C.y + dy, z: C.z + dz });

async function cave(options: { roof?: "thick" | "thin"; walls?: string } = {}): Promise<void> {
  await h.run(`forceload add ${C.x - 8} ${C.z - 6} ${C.x + 44} ${C.z + 6}`);
  await h.fill(at(-6, -5, -5), at(43, 9, 5), "barrier outline");
  await h.fill(at(-5, -4, -4), at(42, 8, 4), "stone");
  if (options.walls) {
    await h.fill(at(1, 1, -1), at(40, 2, -1), options.walls);
    await h.fill(at(1, 1, 1), at(40, 2, 1), options.walls);
  }
  // The dry room at the west end, open to the tunnel.
  await h.fill(at(-4, 1, -1), at(0, 3, 1), "air");
  await h.fill(at(1, 1, 0), at(40, 2, 0), "water");
  // A thin roof: the ceiling one block thick with the sea over it.
  if (options.roof === "thin") await h.fill(at(1, 4, -3), at(40, 7, 3), "water");
  await h.run(`kill @e[type=item,x=${C.x - 5},y=${C.y - 4},z=${C.z - 4},dx=48,dy=13,dz=8]`);
}

function reflexLines(cursor: number): Array<{ name: string; detail: string }> {
  return arena.body.events
    .since(cursor)
    .filter((e) => e.type === "reflex")
    .map((e) => ({ name: (e as { name?: string }).name ?? "", detail: e.detail }));
}

/** Into the tunnel at dx, held there with the reflexes off until the air is down to `air`; then the reflexes on until a surface reflex ends or 40 s. */
async function from(dx: number, air: number): Promise<{ lines: string[]; healthLost: number; leastAir: number; startAir: number }> {
  const bot = arena.bot;
  await h.run(`tp {bot} ${C.x + dx + 0.5} ${C.y + 1} ${C.z + 0.5}`);
  await eventually(() => Math.abs(bot.entity.position.x - (C.x + dx + 0.5)) < 0.4 && bot.entity.onGround, "in the tunnel on its floor", 10000);
  await eventually(() => (bot.oxygenLevel ?? 20) <= air, `the air down to ${air}`, 20000);
  const startAir = bot.oxygenLevel ?? 20;
  const before = bot.health;
  let leastAir = 20;
  let leastHealth = bot.health;
  const cursor = arena.body.events.cursor();
  arena.body.reflexes.start();
  const deadline = Date.now() + 40000;
  while (Date.now() < deadline && !reflexLines(cursor).some((e) => e.name === "surface")) {
    leastAir = Math.min(leastAir, bot.oxygenLevel ?? 20);
    leastHealth = Math.min(leastHealth, bot.health);
    await sleep(100);
  }
  // A few seconds after it: the air back, or not.
  for (let i = 0; i < 20; i++) {
    leastHealth = Math.min(leastHealth, bot.health);
    await sleep(100);
  }
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  return { lines: reflexLines(cursor).map((e) => `${e.name}: ${e.detail}`), healthLost: Math.round((before - leastHealth) * 10) / 10, leastAir, startAir };
}

before(async () => {
  arena = await openArena("CaveBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

describe("air without doors under a ceiling", () => {
  for (const air of [20, 9, 5]) {
    test(`in the tunnel 25 from the dry room, an iron pickaxe, no blocks, from ${air} of 20: a pocket in the ceiling, no harm`, async (t) => {
      await cave();
      await h.give("iron_pickaxe", 1);
      const r = await from(25, air);
      t.diagnostic(`from ${r.startAir}/20: least air ${r.leastAir}, health lost ${r.healthLost}; ${r.lines.join(" | ")}`);
      assert.ok(r.lines.some((l) => /air pocket into the ceiling/.test(l)), r.lines.join(" | "));
      assert.ok(r.healthLost <= 0, `no harm: ${r.healthLost}`);
    });
  }

  test("in the tunnel 8 from the dry room (within the air): back to it, no dig", async (t) => {
    await cave();
    await h.give("iron_pickaxe", 1);
    // Its trail of air: in the dry room first, then into the tunnel.
    await h.run(`tp {bot} ${C.x - 2 + 0.5} ${C.y + 1} ${C.z + 0.5}`);
    await eventually(() => Math.abs(arena.bot.entity.position.x - (C.x - 1.5)) < 0.4 && arena.bot.entity.onGround, "in the dry room", 10000);
    await sleep(1000);
    const r = await from(8, 20);
    t.diagnostic(`least air ${r.leastAir}, health lost ${r.healthLost}; ${r.lines.join(" | ")}`);
    // 6i: the swim's plan to the nearest air comes first when it is quick (here the dry room, the same way back).
    assert.ok(r.lines.some((l) => /swam \d+ blocks (back the way it came, to air|to the nearest air at)/.test(l)), r.lines.join(" | "));
    assert.ok(!r.lines.some((l) => /dug/.test(l)), "no dig");
    assert.ok(r.healthLost <= 0, `no harm: ${r.healthLost}`);
  });

  for (const blocks of [false, true]) {
    test(`under a thin roof with the sea over it, ${blocks ? "with" : "without"} cobblestone: a nook into the wall closed behind it, no harm`, async (t) => {
      await cave({ roof: "thin" });
      await h.give("iron_pickaxe", 1);
      if (blocks) await h.give("cobblestone", 8);
      const r = await from(25, 20);
      t.diagnostic(`least air ${r.leastAir}, health lost ${r.healthLost}; ${r.lines.join(" | ")}`);
      assert.ok(r.lines.some((l) => /nook into the wall/.test(l)), r.lines.join(" | "));
      assert.ok(r.healthLost <= 0, `no harm: ${r.healthLost}`);
    });
  }

  test("under a thin roof between walls of obsidian: the shaft into the floor, sealed over the head, no harm", async (t) => {
    await cave({ roof: "thin", walls: "obsidian" });
    await h.give("iron_pickaxe", 1);
    const r = await from(25, 20);
    t.diagnostic(`least air ${r.leastAir}, health lost ${r.healthLost}; ${r.lines.join(" | ")}`);
    assert.ok(r.lines.some((l) => /dug 3 into the floor/.test(l)), r.lines.join(" | "));
    assert.ok(r.healthLost <= 0, `no harm: ${r.healthLost}`);
  });
});

describe("the way through a flooded tunnel without doors, and a drop in its water", () => {
  test("goTo the far end of the tunnel (40 of water, two high) from the dry room, an iron pickaxe, no doors: swim, pocket, swim, there and back, no harm", async (t) => {
    const bot = arena.bot;
    await cave();
    await h.give("iron_pickaxe", 1);
    await h.run(`tp {bot} ${C.x - 2 + 0.5} ${C.y + 1} ${C.z + 0.5}`);
    await eventually(() => Math.abs(bot.entity.position.x - (C.x - 1.5)) < 0.4 && bot.entity.onGround, "in the dry room", 10000);
    await sleep(1000);
    const before = bot.health;
    let least = 20;
    let watching = true;
    const watch = (async () => {
      while (watching) {
        least = Math.min(least, bot.oxygenLevel ?? 20);
        await sleep(100);
      }
    })();
    const ctx = arena.body.context();
    const { goTo } = await import("./nav");
    const t0 = Date.now();
    const there = await goTo(ctx, { x: C.x + 39.5, y: C.y + 1, z: C.z + 0.5 }, { range: 1.5 }).catch((e: unknown) => e);
    const thereMs = Date.now() - t0;
    const back = await goTo(ctx, { x: C.x - 1.5, y: C.y + 1, z: C.z + 0.5 }, { range: 1.5 }).catch((e: unknown) => e);
    watching = false;
    await watch;
    const text = (r: unknown): string => (r instanceof Error ? r.message : JSON.stringify(r));
    t.diagnostic(`there in ${(thereMs / 1000).toFixed(1)} s: ${text(there)} || back: ${text(back)} || least air ${least}, health ${before} to ${bot.health}`);
    assert.ok(!(there instanceof Error), text(there));
    assert.ok(!(back instanceof Error), text(back));
    assert.ok(bot.health >= before, "no harm");
  });

  test("a drop floating in the tunnel's water beside a dry nook: the wall dug, swum to, picked up, no harm", async (t) => {
    const bot = arena.bot;
    await cave();
    // A dry nook at z 2 beside the tunnel (x 20), a block of stone (z 1) between it and the water.
    await h.fill(at(20, 1, 2), at(20, 2, 2), "air");
    await h.give("iron_pickaxe", 1);
    await h.run(`tp {bot} ${C.x + 20.5} ${C.y + 1} ${C.z + 2.5}`);
    await eventually(() => Math.abs(bot.entity.position.z - (C.z + 2.5)) < 0.4 && bot.entity.onGround, "in the nook", 10000);
    await h.run(`summon minecraft:item ${C.x + 20.5} ${C.y + 1.2} ${C.z + 0.5} {Item:{id:"minecraft:gold_block",count:1},PickupDelay:0}`);
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "item"), "the drop seen", 5000);
    const before = bot.health;
    const { pickUpNewDrops } = await import("./blocks");
    const { Vec3 } = await import("vec3");
    const missed = await pickUpNewDrops(arena.body.context(), new Vec3(C.x + 20.5, C.y + 1.5, C.z + 0.5), new Set());
    const gold = bot.inventory.items().filter((i) => i.name === "gold_block").length;
    t.diagnostic(`missed ${missed}, gold ${gold}, health ${before} to ${bot.health}, at ${JSON.stringify(bot.entity.position)}`);
    assert.equal(gold, 1, "picked up");
    assert.ok(bot.health >= before, "no harm");
  });
});

// 5s, the drowning of 5p's r1 R168 at 548 s: a pool in a cave (water 3 deep, air 2 over it,
// stone above), a 1 by 1 shaft 3 deep in its floor, the bot at the shaft's foot, and a crafting
// table set into the pool's top water cell right over the shaft (the program's, for doors). No
// pickaxe: no nook, no shaft of its own. The surface lies one block aside of the table.
const S = { x: 8800, y: 100, z: 8400 };
const sat = (dx: number, dy: number, dz: number): Vec3Like => ({ x: S.x + dx, y: S.y + dy, z: S.z + dz });
async function shaftUnderTable(): Promise<void> {
  await h.run(`forceload add ${S.x - 6} ${S.z - 6} ${S.x + 8} ${S.z + 8}`);
  await h.fill(sat(-4, -6, -4), sat(6, 9, 5), "barrier outline");
  await h.fill(sat(-3, -5, -3), sat(5, 8, 4), "stone");
  // The pool x 0 to 2, z 0 to 1, water y 1 to 3; air y 4 and 5 over it; the shaft at (1, -2..0, 0).
  await h.fill(sat(0, 1, 0), sat(2, 3, 1), "water");
  await h.fill(sat(0, 4, 0), sat(2, 5, 1), "air");
  await h.fill(sat(1, -2, 0), sat(1, 0, 0), "water");
  await h.run(`kill @e[type=item,x=${S.x - 3},y=${S.y - 5},z=${S.z - 3},dx=9,dy=14,dz=8]`);
}

describe("5s: a block over the head in a flooded shaft, the surface a step aside", () => {
  for (const trail of [false, true] as const) {
    test(`a crafting table in the pool's top cell over the shaft, no pickaxe, from 6 of 20, ${trail ? "the last air at the table's cell (as in the run)" : "no air near on the trail (fallen in)"}: swum round it to the air, no harm`, async (t) => {
      const bot = arena.bot;
      await shaftUnderTable();
      if (trail) {
        // Its trail of air: floating at the pool's surface over the shaft first, the feet in the top
        // water cell where the table then goes (as in the run).
        await h.run(`tp {bot} ${S.x + 1.5} ${S.y + 3} ${S.z + 0.5}`);
        await eventually(() => Math.abs(bot.entity.position.x - (S.x + 1.5)) < 0.4 && Math.abs(bot.entity.position.y - (S.y + 3)) < 1.5, "at the pool's surface", 10000);
        await sleep(1500);
      }
      // Down to the shaft's foot, then the table over it.
      await h.run(`tp {bot} ${S.x + 1.5} ${S.y - 2} ${S.z + 0.5}`);
      await eventually(() => Math.abs(bot.entity.position.y - (S.y - 2)) < 0.5, "at the shaft's foot", 10000);
      await h.setBlock(sat(1, 3, 0), "crafting_table");
      await eventually(() => (bot.oxygenLevel ?? 20) <= 6, "the air down to 6", 20000);
      const startAir = bot.oxygenLevel ?? 20;
      const before = bot.health;
      let least = bot.health;
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const deadline = Date.now() + 30000;
      while (Date.now() < deadline && !reflexLines(cursor).some((e) => e.name === "surface")) {
        least = Math.min(least, bot.health);
        await sleep(100);
      }
      // The air when the reaction ended (the bot sinks again once it lets go of jump).
      const airAtEnd = bot.oxygenLevel ?? 20;
      for (let i = 0; i < 20; i++) {
        least = Math.min(least, bot.health);
        await sleep(100);
      }
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const lines = reflexLines(cursor).map((e) => `${e.name}: ${e.detail}`);
      t.diagnostic(`from ${startAir}/20: the air ${airAtEnd}/20 at the reaction's end, health ${before} to at least ${least}, at ${JSON.stringify(bot.entity.position)}; ${lines.join(" | ")}`);
      assert.ok(lines.some((l) => /^surface: /.test(l) && !/still under water/.test(l)), lines.join(" | "));
      assert.ok(before - least <= 0, `no harm: ${before - least}`);
      assert.ok(airAtEnd >= 14, `the air back: ${airAtEnd}/20`);
    });
  }
});

// 5s, the drowning of the fourth final r1 run at 4,814 s: a 1-wide shaft dug up from a cave into
// water, the water falling down the shaft onto the bot, the swim up at 7 of 20, dead 9 s later. Here:
// a 1 by 1 shaft 6 high in stone, the bot at its foot (dry), a pool 3 deep over its top with air over
// the pool; the shaft's plug taken out, the water falls down onto the bot. Cobblestone carried.
// old4 (docs/phases/old4.md): `covered`, the pool's water up to the stone (no air over its top): a flooded cave, the
// one water 21e's climb rule is for since 21e3 (floodClimb.ts underCover, floodClimbKnobs.airOver).
const F = { x: 8850, y: 100, z: 8400 };
const fat = (dx: number, dy: number, dz: number): Vec3Like => ({ x: F.x + dx, y: F.y + dy, z: F.z + dz });
/** The shaft and the pool over it, the bot dry at the shaft's foot with 16 cobblestone (no pickaxe). */
async function pourShaft(covered = false): Promise<void> {
  const bot = arena.bot;
  await h.run(`forceload add ${F.x - 5} ${F.z - 5} ${F.x + 5} ${F.z + 5}`);
  await h.fill(fat(-4, -2, -4), fat(4, 13, 4), "barrier outline");
  await h.fill(fat(-3, -1, -3), fat(3, 12, 3), "stone");
  await h.fill(fat(0, 0, 0), fat(0, 5, 0), "air");
  await h.fill(fat(-2, 7, -2), fat(2, 9, 2), "water");
  if (!covered) await h.fill(fat(-2, 10, -2), fat(2, 12, 2), "air");
  await h.run(`kill @e[type=item,x=${F.x - 3},y=${F.y - 1},z=${F.z - 3},dx=7,dy=14,dz=7]`);
  await h.give("cobblestone", 16);
  await h.run(`tp {bot} ${F.x + 0.5} ${F.y} ${F.z + 0.5}`);
  await eventually(() => Math.abs(bot.entity.position.y - F.y) < 0.2 && bot.entity.onGround, "at the shaft's foot", 10000);
}

/**
 * The plug between the shaft and the pool taken out. old4 (docs/phases/old4.md): the client may get the air and the water that
 * falls into it at once, so the air alone was not always seen there ("timed out waiting for: air at 8850,106,8400", once in
 * three runs alone): air or the water is the plug out.
 */
async function unplug(): Promise<void> {
  const plug = fat(0, 6, 0);
  await h.run(`setblock ${plug.x} ${plug.y} ${plug.z} minecraft:air`);
  await eventually(() => ["air", "water"].includes(h.nameAt(plug) ?? ""), `the plug out at ${plug.x},${plug.y},${plug.z}`, 5000);
}

describe("5s: water falling down a shaft onto the bot", () => {
  test("a 1-wide shaft opened into a pool over it, cobblestone carried: a block over the head stops the fall, the water runs off, no death", async (t) => {
    const bot = arena.bot;
    // 21e (docs/phases/21e.md): with no pickaxe carried 14s's dig_out climbs by hand from the shaft's foot, and since 21e its
    // climb closes the water's way over the head itself (the next test); this one pins 5s's air reflex: dig_out off here.
    const handUp = digOutKnobs.handUp;
    digOutKnobs.handUp = false;
    t.after(() => {
      digOutKnobs.handUp = handUp;
    });
    await pourShaft();
    const before = bot.health;
    let least = bot.health;
    let leastAir = 20;
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    // The plug out: the pool pours down the shaft.
    await unplug();
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline && !reflexLines(cursor).some((e) => e.name === "surface")) {
      least = Math.min(least, bot.health);
      leastAir = Math.min(leastAir, bot.oxygenLevel ?? 20);
      await sleep(100);
    }
    for (let i = 0; i < 30; i++) {
      least = Math.min(least, bot.health);
      await sleep(100);
    }
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const lines = reflexLines(cursor).map((e) => `${e.name}: ${e.detail}`);
    t.diagnostic(`health ${before} to at least ${least}, least air ${leastAir}, the air now ${bot.oxygenLevel}; at ${JSON.stringify(bot.entity.position)}; ${lines.join(" | ")}`);
    // 8a: the surface reflex may also take the checked swim to the nearest air (the pool's top) when it lasts the whole
    // way; the seal over the head and that swim both keep the bot from drowning.
    assert.ok(lines.some((l) => /^surface: .*(sealed the hole over the head|swam \d+ blocks to the nearest air at .* the whole way)/.test(l)), lines.join(" | "));
    assert.ok(least > 0 && before - least <= 4, `little harm: ${before - least}`);
  });

  // 21e (docs/phases/21e.md, floodClimb.ts): the same with 14s's climb by hand under way (no pickaxe carried): the climb
  // meets the water over its head under the pool's cover and closes its way at once, before the air runs low (2026-12-06,
  // the line on the same server: the climb rose into the water, "no way up: the climb came up into water", and the air
  // reflex sealed the hole at 6 of 20).
  // old4 (docs/phases/old4.md): since 21e3 (e1000e79, the owner's word of 2026-12-07: the rule only for caves and the like,
  // where there is no air over the water's surface; water with air over it is swum up) the pool with air over its water is
  // no flooded cave, and the climb swam up into it there (red on every line since 21e3; green with FLOOD_AIR_OVER=off). The
  // case kept where the rule is now: the pool's water up to the stone over it.
  test("21e: the same with 14s's climb by hand under way, the pool's water up to the stone (a flooded cave): the climb closes the water's way over its head itself, the air kept", async (t) => {
    const bot = arena.bot;
    await pourShaft(true);
    const before = bot.health;
    let least = bot.health;
    let leastAir = 20;
    const floods: Array<Record<string, unknown>> = [];
    const onNote = (data: Record<string, unknown>): void => {
      if (data.flood) floods.push(data.flood as Record<string, unknown>);
    };
    const closed = (): boolean => floods.some((f) => Array.isArray(f.sealed) && f.sealed.length > 0);
    bot.on("gather_food" as never, onNote as never);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    try {
      await unplug();
      const deadline = Date.now() + 45000;
      while (Date.now() < deadline && !closed()) {
        least = Math.min(least, bot.health);
        leastAir = Math.min(leastAir, bot.oxygenLevel ?? 20);
        await sleep(100);
      }
      for (let i = 0; i < 50; i++) {
        least = Math.min(least, bot.health);
        leastAir = Math.min(leastAir, bot.oxygenLevel ?? 20);
        await sleep(100);
      }
    } finally {
      bot.removeListener("gather_food" as never, onNote as never);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const lines = reflexLines(cursor).map((e) => `${e.name}: ${e.detail}`);
    t.diagnostic(`health ${before} to at least ${least}, least air ${leastAir}; at ${JSON.stringify(bot.entity.position)}; flood ${JSON.stringify(floods).slice(0, 600)}; ${lines.join(" | ")}`);
    assert.ok(closed(), `the climb closed the water's way: ${JSON.stringify(floods)} | ${lines.join(" | ")}`);
    assert.ok(leastAir > 8, `the air kept: the least ${leastAir}`);
    assert.ok(least > 0 && before - least <= 4, `little harm: ${before - least}`);
  });
});

describe("the head in a block", () => {
  for (const [what, wet] of [["gravel", false], ["sand", false], ["gravel", true]] as const) {
    test(`${what} dropped on the bot in a shaft${wet ? " under water" : ""}: the reflex digs the head free, little harm`, async (t) => {
      const bot = arena.bot;
      await cave();
      // A shaft 1 by 1 from the tunnel's floor up to y 108 at x 30, the bot at its bottom.
      await h.fill(at(30, 3, 0), at(30, 8, 0), wet ? "water" : "air");
      if (!wet) await h.fill(at(30, 1, 0), at(30, 2, 0), "air");
      if (!wet) {
        await h.run(`fill ${C.x + 29} ${C.y + 1} ${C.z} ${C.x + 29} ${C.y + 2} ${C.z} minecraft:stone`);
        await h.run(`fill ${C.x + 31} ${C.y + 1} ${C.z} ${C.x + 31} ${C.y + 2} ${C.z} minecraft:stone`);
      }
      await h.give("iron_shovel", 1);
      await h.run(`tp {bot} ${C.x + 30.5} ${C.y + 1} ${C.z + 0.5}`);
      await eventually(() => Math.abs(bot.entity.position.x - (C.x + 30.5)) < 0.4 && bot.entity.onGround, "at the shaft's bottom", 10000);
      const before = bot.health;
      let least = bot.health;
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      // Three of it over the bot's head, falling.
      await h.fill(at(30, 5, 0), at(30, 7, 0), what);
      const deadline = Date.now() + 15000;
      let freed = false;
      while (Date.now() < deadline) {
        least = Math.min(least, bot.health);
        if (reflexLines(cursor).some((e) => e.name === "free_head")) {
          freed = true;
          break;
        }
        await sleep(100);
      }
      await sleep(1500);
      least = Math.min(least, bot.health);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const lines = reflexLines(cursor).map((e) => `${e.name}: ${e.detail}`);
      t.diagnostic(`health ${before} to at least ${least}; ${lines.join(" | ")}`);
      assert.ok(freed, lines.join(" | "));
      assert.ok(before - least <= 4, `little harm: ${before - least}`);
    });
  }
});

/** An open pool 60 long, 24 wide and 6 deep under the sky (its water's top at y 106), stone around. */
const P = { x: 8900, y: 100, z: 8400 };
const pat = (dx: number, dy: number, dz: number): Vec3Like => ({ x: P.x + dx, y: P.y + dy, z: P.z + dz });
async function pool(): Promise<void> {
  await h.run(`forceload add ${P.x - 2} ${P.z - 14} ${P.x + 62} ${P.z + 14}`);
  await h.fill(pat(-1, -1, -13), pat(61, 12, 13), "barrier outline");
  await h.fill(pat(0, 0, -12), pat(60, 0, 12), "stone");
  await h.fill(pat(0, 1, -12), pat(60, 6, 12), "water");
  await h.fill(pat(0, 7, -12), pat(60, 11, 12), "air");
  await h.run(`kill @e[type=!minecraft:player,x=${P.x},y=${P.y},z=${P.z - 12},dx=60,dy=12,dz=24]`);
}

describe("a drowned with a trident in the water", () => {
  // 5s: armed with no shield it is got away from too (5p's r1 R168 at 3,695 s). 6d, the owner's
  // rule: with a shield too (5m2's review r1, R284: the defend reflex at one in full iron, dead).
  for (const kit of ["none", "sword and shield", "sword", "sword, a shore near"] as const) {
    const armed = kit !== "none";
    const fought = false;
    const shielded = kit === "sword and shield";
    const label =
      kit === "none"
        ? "unarmed: swum away from, out of its reach"
        : kit === "sword and shield"
          ? "armed (an iron sword) with a shield, at full health: got away from too (6d, the owner's rule)"
          : kit === "sword"
            ? "armed (an iron sword) with no shield, at full health: swum away from (5s)"
            : "armed with no shield, a shore 6 blocks west: out of the water onto the land (5s)";
    test(label, async (t) => {
      const bot = arena.bot;
      await pool();
      // The shore: stone up to the water's top (y 106) from x 0 to 14, the bot at 20.5.
      if (kit === "sword, a shore near") await h.fill(pat(0, 1, -12), pat(14, 6, 12), "stone");
      if (armed) await h.give("iron_sword", 1);
      if (fought || shielded) await h.give("shield", 1);
      await h.run(`time set midnight`);
      await h.run(`tp {bot} ${P.x + 20.5} ${P.y + 6} ${P.z + 0.5}`);
      await eventually(() => Math.abs(bot.entity.position.x - (P.x + 20.5)) < 0.5, "in the pool", 10000);
      await summonArmed(h.run, `summon minecraft:drowned ${P.x + 29.5} ${P.y + 4} ${P.z + 0.5} {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:trident",count:1}}}`);
      await h.run(`item replace entity @e[type=minecraft:drowned,x=${P.x},y=${P.y},z=${P.z - 12},dx=60,dy=12,dz=24,limit=1] weapon.mainhand with minecraft:trident`);
      await proveHands(h.run, `@e[type=minecraft:drowned,x=${P.x},y=${P.y},z=${P.z - 12},dx=60,dy=12,dz=24]`, "trident");
      await eventually(() => Object.values(bot.entities).some((e) => e.name === "drowned" && (e as { heldItem?: { name?: string } }).heldItem?.name === "trident"), "the drowned holding a trident", 10000);
      const before = bot.health;
      let least = bot.health;
      let leastAir = 20;
      // Each hurt by its source as the server tells it (4p: the armed case once ended at 3 under a
      // shard run's load; what took it there, for the shield rule by mob kind, 5j's).
      const hurts: string[] = [];
      let lastHealth = bot.health;
      const onDamage = (p: { entityId: number; sourceTypeId: number; sourceDirectId: number }): void => {
        if (p.entityId !== bot.entity.id) return;
        const direct = bot.entities[p.sourceDirectId - 1]?.name ?? "none";
        const at = Date.now();
        setTimeout(() => {
          hurts.push(`${((at - started) / 1000).toFixed(1)} s ${DAMAGE_TYPES[p.sourceTypeId] ?? p.sourceTypeId} by ${direct} ${Math.round((lastHealth - bot.health) * 10) / 10}`);
          lastHealth = bot.health;
        }, 150);
      };
      const started = Date.now();
      bot._client.on("damage_event", onDamage);
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const deadline = Date.now() + 40000;
      while (Date.now() < deadline) {
        least = Math.min(least, bot.health);
        leastAir = Math.min(leastAir, bot.oxygenLevel ?? 20);
        const names = reflexLines(cursor).map((e) => e.name);
        if (names.includes("swim_away") || names.includes("flee_drowned") || names.includes("defend")) break;
        await sleep(100);
      }
      await sleep(3000);
      least = Math.min(least, bot.health);
      bot._client.removeListener("damage_event", onDamage);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const drowned = Object.values(bot.entities).find((e) => e.name === "drowned");
      const off = drowned ? Math.round(drowned.position.distanceTo(bot.entity.position)) : null;
      const lines = reflexLines(cursor).map((e) => `${e.name}: ${e.detail}`);
      t.diagnostic(`health ${before} to at least ${least}, least air ${leastAir}; the drowned ${off === null ? "gone" : `${off} off`}; hurts ${hurts.join(", ") || "none"}; ${lines.join(" | ")}`);
      await h.run(`kill @e[type=minecraft:drowned,x=${P.x},y=${P.y},z=${P.z - 12},dx=60,dy=12,dz=24]`);
      await h.run(`time set day`);
      if (fought) {
        // Not got away from for want of a shield (5s); at the flee health the swim away is the old
        // rule's, which the throws that come through can bring about (the shield beside the defend
        // reflex's swim at the drowned does not come up in time: the record).
        assert.ok(!lines.some((l) => l.startsWith("swim_away") && /with no shield/.test(l)), lines.join(" | "));
        assert.ok(lines.some((l) => l.startsWith("defend") || l.startsWith("guard")), lines.join(" | "));
      } else {
        assert.ok(lines.some((l) => l.startsWith("flee_drowned")), lines.join(" | "));
        assert.ok(!lines.some((l) => l.startsWith("defend")), lines.join(" | "));
        assert.ok(least > 0, "alive");
      }
      if (kit === "sword, a shore near") {
        assert.ok(lines.some((l) => /^flee_drowned: .*out of the water onto land/.test(l)), lines.join(" | "));
        assert.ok(!bot.blockAt(bot.entity.position.floored())?.name.includes("water"), "out of the water");
      }
    });
  }
});
