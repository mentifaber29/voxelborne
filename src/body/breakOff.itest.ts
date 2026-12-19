// Round 5n on the server: the break-off back into its old walls, the shield up while it walls in,
// the defend reflex only at what the sword can hit, mc.pillar by a fortress, and the cleanup of the
// bot's own blocks further off once it is safe, a spawner left asleep.
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { noteWalledCell, walledCells } from "./breakOff";
import { forgetPlaced, notePlaced, placedBlocks } from "./placed";
import { bunker } from "./reflexes";
import { readyShield, trackProjectiles } from "./shield";
import { onFire } from "./threats";
import { notSafeToTidy } from "./tidy";
import { roofKnobs } from "./walls";
import { openArena, type Arena } from "./testing/arena";
import { inDim, fillIn, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("BreakOffBot");
  useArena(arena);
  // old3 (docs/phases/old3.md): natural spawning off (set back after), as in most server tests. The Nether site at (1100, 40, 1000)
  // is spawnable ground, dark under its barriers: a piglin on it failed breakOff's cleanup at its start (F1), and wither skeletons
  // spawned on it during meleeRule's corridors (F2: 7 at the open corridor's start where 5 were summoned, 8 by its pillar, 10 in
  // the sealed one).
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  walledCells(arena.bot).length = 0;
  placedBlocks(arena.bot).length = 0;
});

const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));

/** The 8 wall cells round a feet cell. */
const wallCells = (c: Vec3): Vec3[] => [0, 1].flatMap((dy) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => c.offset(dx, dy, dz)));

describe("the break-off back into its walls (5n)", () => {
  // old3 (docs/phases/old3.md): since 18k (the owner's word of 2026-12-03: a roof over every set of walls, walls.ts
  // roofKnobs.always) the cell gets its roof too: the 2 open walls, then 13q's block on a wall's top in a jump and the roof
  // over the head against it, 4 blocks. 5n's "only the 2 open ones" was the walls before 18k (WALL_ROOF_ALWAYS=off: 2).
  test("an earlier break-off's cell 3 blocks off, 6 of its 8 walls standing: bunker() walks into it and places only the 2 open ones and its roof (18k)", async () => {
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("iron_pickaxe");
    await h.give("cobblestone", 40);
    const old = new Vec3(arena.at(3, 0, 0).x, arena.at(3, 0, 0).y, arena.at(3, 0, 0).z);
    // Its west side (towards the bot) dug open, as a program's walk out of it leaves it.
    const standing = wallCells(old).filter((c) => !(c.x === old.x - 1 && c.z === old.z));
    for (const c of standing) await h.setBlock(c, "cobblestone");
    noteWalledCell(arena.bot, old);
    const start = arena.bot.entity.position.floored();
    const text = await bunker(arena.body.context(new AbortController().signal));
    const feet = arena.bot.entity.position.floored();
    const walls = wallCells(old).map((c) => h.nameAt(c) ?? "?");
    const atStart = wallCells(start).filter((c) => h.nameAt(c) === "cobblestone" && !(c.x === old.x - 1 && c.z === old.z)).length;
    console.log(`REUSE ${text}; feet ${feet}, old ${old}; walls ${JSON.stringify(walls)}; new walls at the start ${atStart}`);
    assert.ok(feet.equals(old), `the bot at ${feet}, not in the old cell ${old}: ${text}`);
    assert.ok(walls.every((n) => n === "cobblestone"), `${text}: ${JSON.stringify(walls)}`);
    const roofed = roofKnobs.on && roofKnobs.always;
    if (roofed) assert.equal(h.nameAt(old.offset(0, 2, 0)), "cobblestone", `the roof over the head: ${text}`);
    assert.match(text, new RegExp(`back into the walls of an earlier break-off 3 blocks off \\(6 of 8 standing\\); walled in where it stood \\(${roofed ? 4 : 2} blocks placed\\)`));
    assert.equal(atStart, 0, "no walls built where it started");
  });
});

interface Hurt {
  t: number;
  type: string;
  by: string | undefined;
  raised: boolean;
  reaction: string | null;
  phase: string;
}

describe("the shield while walling in (5n)", () => {
  test("bunker() under fire (the blazes shooting already, the reflexes off): the fireballs that hit while it places and waits come with the shield up", async () => {
    await h.fill(arena.at(-12, -1, -12), arena.at(12, -1, 12), "netherrack");
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("shield");
    await h.give("cobblestone", 40);
    await h.give("cooked_beef", 16);
    await readyShield(arena.bot);
    const bot = arena.bot;
    for (const [dx, dz] of [[6, 2], [-6, 2], [0, -7]]) {
      const p = arena.at(dx, 2, dz);
      await h.run(`summon minecraft:blaze ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b}`);
    }
    await eventually(() => Object.values(bot.entities).filter((e) => e.name === "blaze").length === 3, "the blazes");
    await arena.cmd("damage {bot} 6 minecraft:generic");
    // As the reflexes do when they run: every projectile followed as its positions arrive.
    trackProjectiles(bot);
    // The first fireball on its way: they shoot.
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "small_fireball"), "a fireball", 20000);
    const hurts: Hurt[] = [];
    const t0 = Date.now();
    let placing = false;
    let inBunker = true;
    const raw = bot as unknown as { _genericPlace: (...a: unknown[]) => Promise<unknown> };
    const inner = raw._genericPlace;
    raw._genericPlace = async (...a: unknown[]) => {
      placing = true;
      try {
        return await inner.apply(bot, a);
      } finally {
        setTimeout(() => (placing = false), 150);
      }
    };
    const onDamage = (p: { entityId: number; sourceTypeId: number; sourceDirectId: number }): void => {
      if (p.entityId !== bot.entity.id) return;
      const direct = p.sourceDirectId > 0 ? bot.entities[p.sourceDirectId - 1] : undefined;
      hurts.push({ t: Math.round((Date.now() - t0) / 100) / 10, type: DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId), by: direct?.name, raised: !!bot.usingHeldItem && !/beef/.test(bot.heldItem?.name ?? ""), reaction: inBunker ? "bunker" : null, phase: inBunker ? (placing ? "placing" : "in the walls") : "other" });
    };
    bot._client.on("damage_event", onDamage);
    let text = "";
    try {
      const ctx = arena.body.context(AbortSignal.timeout(Number(process.env.CROWD_MS ?? 30000)));
      text = await bunker(ctx).catch((error: unknown) => `ended: ${error instanceof Error ? error.message : String(error)}`);
      inBunker = false;
    } finally {
      bot._client.removeListener("damage_event", onDamage);
      raw._genericPlace = inner;
    }
    const fireballs = hurts.filter((x) => x.type === "fireball" || x.by === "small_fireball");
    const count = (f: (x: Hurt) => boolean): number => fireballs.filter(f).length;
    console.log(`UNDER FIRE ${bot.health <= 0 ? "DIED" : `alive at ${Math.round(bot.health)}`}; ${text.slice(0, 200)}; fireball hits ${fireballs.length}: placing ${count((x) => x.phase === "placing")} (shield down ${count((x) => x.phase === "placing" && !x.raised)}), in its walls ${count((x) => x.phase === "in the walls")} (down ${count((x) => x.phase === "in the walls" && !x.raised)}); on_fire ${hurts.filter((x) => x.type === "on_fire").length}`);
    console.log("UNDER FIRE HURTS " + JSON.stringify(hurts));
    if (process.env.MEASURE) return;
    assert.ok(count((x) => !x.raised) <= 1, `fireballs with the shield down in bunker(): ${JSON.stringify(fireballs)}`);
  });
});

describe("the defend reflex only at what the sword can hit (5n)", () => {
  test("a blaze 3.4 off, just out of the sword's reach, and a wither skeleton 2 off behind a wall: neither fought in 8 s; within reach, each is", async () => {
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("shield");
    await readyShield(arena.bot);
    const bot = arena.bot;
    const blazeAt = arena.at(0, 0, 0);
    // NoAI: they stay where they are put, and shoot or swing at nothing.
    await h.run(`summon minecraft:blaze ${blazeAt.x + 3.9} ${blazeAt.y} ${blazeAt.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    // A stone wall 2 high between the bot and the skeleton, west.
    await h.fill(arena.at(-1, 0, -1), arena.at(-1, 2, 1), "stone");
    // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: NoAI, it swings at nothing (above); the break-off reads its kind, not its hand).
    await summonArmed(h.run, `summon minecraft:wither_skeleton ${blazeAt.x - 1.5} ${blazeAt.y} ${blazeAt.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "blaze") && Object.values(bot.entities).some((e) => e.name === "wither_skeleton"), "the two");
    const cursor = arena.body.events.cursor();
    const started: string[] = [];
    const onStart = (data: { name: string; why: string }): void => {
      started.push(`${data.name}: ${data.why}`);
    };
    bot.on("reaction_start" as never, onStart as never);
    try {
      arena.body.reflexes.start();
      await sleep(8000);
      const during = started.slice();
      console.log(`OUT OF REACH, 8 s: started ${JSON.stringify(during)}; ${reflexLines(cursor).join(" | ")}`);
      assert.ok(!during.some((s) => s.startsWith("defend") || s.startsWith("fight_close")), JSON.stringify(during));
      // The wall gone: the skeleton is in sight and in reach.
      await h.fill(arena.at(-1, 0, -1), arena.at(-1, 2, 1), "air");
      await eventually(() => started.some((s) => s.startsWith("defend") && s.includes("wither_skeleton")), `defend at the skeleton: ${JSON.stringify(started)}`, 5000);
      // NoAI, it never swings, and the shield fight strikes right after a swing: killed by command.
      await h.run(`kill @e[type=minecraft:wither_skeleton,x=${blazeAt.x},y=${blazeAt.y},z=${blazeAt.z},distance=..8]`);
      await eventually(() => !Object.values(bot.entities).some((e) => e.name === "wither_skeleton") && arena.body.reflexes.reacting === null, "the skeleton gone, the defend over", 25000);
      // The blaze brought within reach.
      await h.run(`tp @e[type=minecraft:blaze,limit=1,sort=nearest,x=${blazeAt.x},y=${blazeAt.y},z=${blazeAt.z}] ${blazeAt.x + 2.5} ${blazeAt.y} ${blazeAt.z + 0.5}`);
      await eventually(() => started.some((s) => s.startsWith("defend") && s.includes("blaze")), `defend at the blaze: ${JSON.stringify(started)}`, 5000);
      console.log(`IN REACH: started ${JSON.stringify(started)}; ${reflexLines(cursor).join(" | ")}`);
    } finally {
      bot.removeListener("reaction_start" as never, onStart as never);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
  });
});

/**
 * A walled-in Nether site, wider than the fall lab's: a netherrack floor 2·half+1 across at `top`-1,
 * air above it to top+8, barriers round it and over it (nothing of the Nether's own comes in or
 * looks in).
 */
async function wideNetherSite(x: number, z: number, top: number, half: number): Promise<void> {
  await inDim("the_nether", `forceload add ${x - half - 1} ${z - half - 1} ${x + half + 1} ${z + half + 1}`);
  const lo = { x: x - half - 1, z: z - half - 1 };
  const hi = { x: x + half + 1, z: z + half + 1 };
  await fillIn("the_nether", { x: lo.x, y: top - 2, z: lo.z }, { x: hi.x, y: top + 9, z: hi.z }, "minecraft:barrier");
  await fillIn("the_nether", { x: x - half, y: top, z: z - half }, { x: x + half, y: top + 8, z: z + half }, "minecraft:air");
  await fillIn("the_nether", { x: x - half, y: top - 1, z: z - half }, { x: x + half, y: top - 1, z: z + half }, "minecraft:netherrack");
  // old3 (docs/phases/old3.md): what spawned on the site's floor since an earlier test laid it, or stood there before, is taken
  // away (F1: "not safe: piglin 9 blocks away" at the start of the cleanup's test, before any reflex), as meleeRule's corridor does
  // on the same ground.
  await inDim("the_nether", `kill @e[type=!minecraft:player,x=${lo.x},y=${top - 2},z=${lo.z},dx=${hi.x - lo.x},dy=12,dz=${hi.z - lo.z}]`);
}

const WIDE = { x: 1100, z: 1000, top: 40, half: 20 };

async function toWide(dx: number, dz: number): Promise<void> {
  const bot = arena.bot;
  await inDim("the_nether", `tp ${bot.username} ${WIDE.x + dx + 0.5} ${WIDE.top} ${WIDE.z + dz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - (WIDE.x + dx + 0.5)) < 0.6 && Math.abs(bot.entity.position.z - (WIDE.z + dz + 0.5)) < 0.6 && bot.entity.onGround, "at the wide Nether site", 20000);
}

describe("mc.pillar by a fortress (5n)", () => {
  test("nether bricks in sight 8 blocks off: a pillar of 6 refused, one of 3 built, then down", async () => {
    await wideNetherSite(WIDE.x, WIDE.z, WIDE.top, WIDE.half);
    await h.give("cobblestone", 20);
    await h.give("iron_pickaxe");
    await toWide(0, 0);
    await fillIn("the_nether", { x: WIDE.x + 8, y: WIDE.top, z: WIDE.z - 2 }, { x: WIDE.x + 8, y: WIDE.top + 3, z: WIDE.z + 2 }, "minecraft:nether_bricks");
    await eventually(() => arena.bot.blockAt(new Vec3(WIDE.x + 8, WIDE.top + 1, WIDE.z))?.name === "nether_bricks", "the bricks at the client", 5000);
    const tall = await arena.body.runProgram("return await mc.pillar(6);", { timeoutMs: 20000 });
    const message = String((tall.error as { message?: string } | undefined)?.message ?? "");
    console.log(`PILLAR 6: ${tall.status} ${message}`);
    assert.equal(tall.status, "error");
    assert.match(message, /no pillar higher than 3 by a fortress \(nether_bricks 8 blocks away in sight\)/);
    const low = await arena.body.runProgram("return await mc.pillar(3);", { timeoutMs: 20000 });
    console.log(`PILLAR 3: ${low.status} ${JSON.stringify(low.value)}`);
    assert.equal(low.status, "ok", JSON.stringify(low.error));
    const down = await arena.body.runProgram("return await mc.pillar(-3);", { timeoutMs: 40000 });
    assert.equal(down.status, "ok", JSON.stringify(down.error));
    await fillIn("the_nether", { x: WIDE.x + 8, y: WIDE.top, z: WIDE.z - 2 }, { x: WIDE.x + 8, y: WIDE.top + 3, z: WIDE.z + 2 }, "minecraft:air");
  });
});

describe("the cleanup further off, a spawner left asleep (5n)", () => {
  test("its blocks 8 off taken once safe; those within a spawner's range left while the bot is 30 from it, taken once it stands by the spawner", async () => {
    await wideNetherSite(WIDE.x, WIDE.z, WIDE.top, WIDE.half);
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("iron_pickaxe");
    const bot = arena.bot;
    // An empty spawner (it spawns nothing) at the east end; the bot at the west end, 30 from it.
    const spawner = new Vec3(WIDE.x + 18, WIDE.top, WIDE.z);
    await inDim("the_nether", `setblock ${spawner.x} ${spawner.y} ${spawner.z} minecraft:spawner`);
    await toWide(-12, 0);
    // A: what a break-off left 8 east of the bot, 22 from the spawner; B: one 8 from the spawner.
    const a = [new Vec3(WIDE.x - 4, WIDE.top, WIDE.z), new Vec3(WIDE.x - 4, WIDE.top + 1, WIDE.z), new Vec3(WIDE.x - 4, WIDE.top, WIDE.z + 1)];
    const b = [new Vec3(WIDE.x + 10, WIDE.top, WIDE.z), new Vec3(WIDE.x + 10, WIDE.top + 1, WIDE.z), new Vec3(WIDE.x + 10, WIDE.top, WIDE.z - 1)];
    for (const c of [...a, ...b]) await inDim("the_nether", `setblock ${c.x} ${c.y} ${c.z} minecraft:cobblestone`);
    await eventually(() => [...a, ...b].every((c) => bot.blockAt(c)?.name === "cobblestone") && bot.blockAt(spawner)?.name === "spawner", "the blocks at the client", 8000);
    for (const c of [...a, ...b]) notePlaced(bot, { x: c.x, y: c.y, z: c.z, name: "cobblestone", dimension: "the_nether", at: Date.now(), by: "break_off", scaffold: false });
    const cursor = arena.body.events.cursor();
    const there = (cells: Vec3[]): number => cells.filter((c) => bot.blockAt(c)?.name === "cobblestone").length;
    try {
      assert.equal(notSafeToTidy(bot), null, `not safe: ${notSafeToTidy(bot)}`);
      arena.body.reflexes.start();
      await eventually(() => there(a) === 0, `A dug back: ${reflexLines(cursor).join(" | ")}`, 60000);
      await sleep(16000);
      const bLeft = there(b);
      const first = reflexLines(cursor);
      console.log(`FAR CLEANUP A left ${there(a)}, B left ${bLeft}; the bot at ${bot.entity.position.floored()}, ${Math.round(bot.entity.position.distanceTo(spawner))} from the spawner; ${first.join(" | ")}`);
      assert.equal(bLeft, 3, `the blocks by the spawner were taken from outside its range: ${first.join(" | ")}`);
      assert.ok(bot.entity.position.distanceTo(spawner.offset(0.5, 0, 0.5)) > 16, "the bot went within the spawner's range");
      // By the spawner (12 from it): those are taken too.
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      await toWide(6, 0);
      arena.body.reflexes.start();
      await eventually(() => there(b) === 0, `B dug back with the bot by the spawner: ${reflexLines(cursor).join(" | ")}`, 60000);
      const carried = bot.inventory.items().filter((i) => i.name === "cobblestone").reduce((n, i) => n + i.count, 0);
      console.log(`FAR CLEANUP then B left ${there(b)}; carried ${carried}; ${reflexLines(cursor).join(" | ")}`);
      assert.ok(carried >= 5, `picked up ${carried}`);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      for (const c of [...a, ...b]) {
        forgetPlaced(bot, c);
        await inDim("the_nether", `setblock ${c.x} ${c.y} ${c.z} minecraft:air`).catch(() => undefined);
      }
      await inDim("the_nether", `setblock ${spawner.x} ${spawner.y} ${spawner.z} minecraft:air`).catch(() => undefined);
    }
  });
});
