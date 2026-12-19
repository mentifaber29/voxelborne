// Exploring caves (6q) on the server, in the vanilla profile, in caves built in a body of stone underground
// (81 by 33 by 81 at y 0 to 32, at 12000, 12000; the world's own caves there filled), dark (no torch, no sky):
// - fork: a tunnel to a junction, a branch north to a room with coal, a branch south that turns east (out of
//   sight from the junction) to a room with an iron vein of six: the iron got by the way round, not through
//   the rock between; torches set in the dark.
// - ravine: a tunnel that opens high on a ravine's side, the ravine's floor a ramp down to 15 below; iron at
//   its foot (two) and one high on its wall: the two got, no fall that hurts, the high one left.
// - pool: the only way on goes under water (a tunnel full of it): it stops, the head never under water.
// - lava: a pool of lava beside the tunnel, an iron ore that lava touches, a lake of still lava at its end:
//   want lava: it stops at the lake's shore and says so, never burning; the ore by the lava left.
// - mobs: two zombies and a skeleton in the dark of the branch north, iron in the branch south; the reflexes
//   on, the call made as a program (so a reflex interrupts it, as in a run) and made again after each, up to
//   five times: alive at the end; the danger left or fought.
// Natural spawning off for all but the mobs' test (spawn_mobs false, set back after). Needs a running server
// (MC_SERVER, under lockrun). Since 7k the kit holds a shield, since 7p an iron chestplate and boots worn too, since 9d
// the iron leggings (full gear, 18 with the shield): the call refuses a bot out of full gear (caveGear9d.itest.ts).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { exploreCave, forgetCave, forgetCaveCues, type ExploreCaveOptions, type ExploreCaveResult } from "./caves";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { holdWhile } from "./testing/walkProfile";
import { armed, summonArmed } from "./testing/spawnHand";

let arena: Arena;
/** The box's corner: relative (0, 0, 0). */
const B = { x: 12000, y: 0, z: 12000 };
const SIZE = { x: 80, y: 32, z: 80 };

const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("CaveBot");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  await run(`forceload add ${B.x - 8} ${B.z - 8} ${B.x + SIZE.x + 8} ${B.z + SIZE.z + 8}`);
});

after(async () => {
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await run("forceload remove all").catch(() => undefined);
  if (arena) {
    arena.body.reflexes.stop();
    setPerception(arena.bot, OPEN);
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`).catch(() => undefined);
    await sleep(1500);
    await arena.close();
  }
});

/** A fill in the box's frame, sliced to the command's limit. */
async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  const per = Math.max(1, Math.floor(32768 / ((y1 - y0 + 1) * (z1 - z0 + 1))));
  for (let x = x0; x <= x1; x += per) {
    for (let attempt = 0; ; attempt++) {
      const out = await run(`fill ${B.x + x} ${B.y + y0} ${B.z + z0} ${B.x + Math.min(x1, x + per - 1)} ${B.y + y1} ${B.z + z1} minecraft:${block}`);
      if (/^Successfully filled|^No blocks were filled/.test(out)) break;
      if (attempt > 40) throw new Error(`fill answered "${out}"`);
      await sleep(250);
    }
  }
}
const set = (x: number, y: number, z: number, block: string): Promise<string> => run(`setblock ${B.x + x} ${B.y + y} ${B.z + z} minecraft:${block}`);

/** The body of stone, the entities in it killed. */
async function stoneBody(): Promise<void> {
  await fill(0, 0, 0, SIZE.x, SIZE.y, SIZE.z, "stone");
  await run(`kill @e[type=!minecraft:player,x=${B.x - 4},y=${B.y - 4},z=${B.z - 4},dx=${SIZE.x + 8},dy=${SIZE.y + 8},dz=${SIZE.z + 8}]`);
}

/** The start room every layout has (x 4 to 10, z 36 to 44, the floor's top at y 10) and the tunnel east from it to x `to`. */
async function startRoom(to = 30): Promise<void> {
  await fill(4, 11, 36, 10, 14, 44, "air");
  await fill(11, 11, 39, to, 13, 41, "air");
}

async function startBot(kit: Array<[string, number]> = []): Promise<void> {
  const bot = arena.bot;
  await run(`tp {bot} ${B.x + 7.5} ${B.y + 11} ${B.z + 40.5} -90 0`);
  await eventually(() => Math.hypot(bot.entity.position.x - B.x - 7.5, bot.entity.position.z - B.z - 40.5) < 1 && bot.entity.onGround, "in the start room", 20000);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  // 7k: a shield carried (not bare: the call refuses a bare bot; bareCaves7k.itest.ts has the bare cases).
  for (const [item, n] of [["stone_pickaxe", 1], ["stone_sword", 1], ["cooked_beef", 8], ["torch", 8], ["shield", 1], ...kit] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "torch") >= 8 && inventoryCount(bot, "cooked_beef") >= 8 && inventoryCount(bot, "shield") >= 1, "the kit", 10000);
  // 9d: full gear for the caves (an iron chestplate, leggings and boots and the shield: 18; 7p's chestplate and boots alone are refused since).
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await eventually(() => bot.inventory.slots[6]?.name === "iron_chestplate" && bot.inventory.slots[7]?.name === "iron_leggings" && bot.inventory.slots[8]?.name === "iron_boots", "the armour on", 10000);
  forgetCave(bot);
  await sleep(2500);
}

interface Explored {
  r: ExploreCaveResult;
  worstMs: number;
  trail: string[];
  /** Stone dug outside the cave's own cells (the pathfinder's tunnels), and ore dug. */
  dug: Record<string, number>;
  lowestOxygen: number;
  burned: boolean;
  way: string[];
}

async function explore(options: ExploreCaveOptions): Promise<Explored> {
  const bot = arena.bot;
  const trail: string[] = [];
  const t0 = Date.now();
  const onTrail = (line: unknown): void => {
    trail.push(`${((Date.now() - t0) / 1000).toFixed(0)} ${String(line)}`);
  };
  const dug: Record<string, number> = {};
  // What turned to air in the box, by its old name (the dig's own event names the block after the dig).
  const onDug = (old: { name?: string; position?: Vec3 } | null, now: { name?: string } | null): void => {
    if (!old?.name || !now?.name || old.name === now.name || !/^(air|cave_air)$/.test(now.name) || /air|lava|water|fire|torch/.test(old.name)) return;
    const p = old.position;
    if (!p || p.x < B.x || p.x > B.x + SIZE.x || p.z < B.z || p.z > B.z + SIZE.z || p.y < B.y - 40 || p.y > B.y + SIZE.y) return;
    dug[old.name] = (dug[old.name] ?? 0) + 1;
  };
  let lowestOxygen = 20;
  let burned = false;
  const way: string[] = [];
  let ticks = 0;
  const watch = setInterval(() => {
    lowestOxygen = Math.min(lowestOxygen, bot.oxygenLevel ?? 20);
    if (onFire(bot.entity)) burned = true;
    if (ticks++ % 8 === 0) way.push(`${Math.round(bot.entity.position.x - B.x)},${Math.round(bot.entity.position.y - B.y)},${Math.round(bot.entity.position.z - B.z)}`);
  }, 250);
  bot.on("cave_explore" as never, onTrail as never);
  bot.on("blockUpdate", onDug);
  try {
    const { value: r, worstMs } = await holdWhile(() => exploreCave(arena.body.context(), options));
    return { r, worstMs, trail, dug, lowestOxygen, burned, way };
  } finally {
    clearInterval(watch);
    bot.removeListener("cave_explore" as never, onTrail as never);
    bot.removeListener("blockUpdate", onDug);
  }
}

const line = (e: Explored): string =>
  `${e.r.stoppedBecause}; short ${JSON.stringify(e.r.short)}; got ${JSON.stringify(e.r.got)}; ${e.r.seconds} s, walked ${e.r.walked}, stands ${e.r.stands}, new cells ${e.r.newCells}, frontier ${e.r.frontier}; torches ${e.r.torches ?? 0}; health ${JSON.stringify(e.r.health)}, hurt ${e.r.hurt}; dug ${JSON.stringify(e.dug)}; oxygen low ${e.lowestOxygen}; burned ${e.burned}; loop held ${e.worstMs} ms; lava ${JSON.stringify(e.r.lava ?? null)}; left ${JSON.stringify(e.r.left ?? [])}; next: ${e.r.next}\n  way ${e.way.join(" ")}\n  ${e.trail.join("\n  ")}`;

/** Dug blocks that are not ore: the way dug through rock. */
const rockDug = (e: Explored): number => Object.entries(e.dug).filter(([n]) => !/_ore$|torch/.test(n)).reduce((s, [, n]) => s + n, 0);

describe("exploring caves (6q): built caves in the dark, the vanilla profile", () => {
  test("fork: the iron round the corner of the south branch, not through the rock; coal along; torches in the dark", async () => {
    await stoneBody();
    await startRoom(30);
    // The junction, the branch north to a room with coal in its west wall, the branch south turning east to a room with iron.
    await fill(31, 11, 36, 37, 14, 44, "air");
    await fill(33, 11, 10, 35, 13, 35, "air");
    await fill(28, 11, 4, 40, 15, 9, "air");
    for (const [x, y, z] of [[27, 12, 6], [27, 13, 6], [27, 12, 7]]) await set(x, y, z, "coal_ore");
    await fill(33, 11, 45, 35, 13, 60, "air");
    await fill(36, 11, 58, 60, 13, 60, "air");
    await fill(61, 11, 54, 70, 15, 64, "air");
    for (const [x, y, z] of [[71, 12, 58], [71, 13, 58], [71, 12, 59], [71, 13, 59], [72, 12, 58], [72, 13, 59]]) await set(x, y, z, "iron_ore");
    await startBot();
    const e = await explore({ want: { iron: 5 }, maxSeconds: 240 });
    console.log(`FORK: ${line(e)}`);
    assert.deepEqual(e.r.short, [], line(e));
    assert.ok(inventoryCount(arena.bot, "raw_iron") >= 5, "the iron carried");
    assert.ok(rockDug(e) <= 16, `no way through the rock between the branches: ${rockDug(e)} blocks of rock dug`);
    assert.ok((e.r.torches ?? 0) >= 1, "a torch set in the dark");
    assert.ok(e.worstMs < 1000, `the event loop held ${e.worstMs} ms`);
    assert.equal(e.r.hurt, 0, "no hurt in an empty cave");
  });

  test("ravine: down its ramp to the iron at its foot, no fall that hurts; the ore high on its wall left", async () => {
    await stoneBody();
    // A tunnel at y 21 east to the ravine's west side (x 20); the ravine x 20 to 24, z 20 to 60, open up to y 30;
    // its floor flat at y 20 (top) in the north, a ramp down from z 40 to 5 at z 60.
    await fill(4, 21, 39, 19, 23, 41, "air");
    await fill(4, 21, 36, 10, 24, 44, "air");
    await fill(20, 6, 20, 24, 30, 60, "air");
    await fill(20, 0, 20, 24, 20, 39, "stone");
    // South of z 40 its deep floor (top 5) in the west three, a ramp down along the east wall (x 23, 24) from 20 to 5.
    await fill(20, 0, 40, 22, 5, 60, "stone");
    for (let z = 40; z <= 60; z++) {
      const top = Math.round(20 - ((z - 40) * 15) / 20);
      await fill(23, 0, z, 24, top, z, "stone");
    }
    // Iron at the foot of its walls (a block over the deep floor and the ramp's foot), and one high on the west wall.
    await set(19, 6, 59, "iron_ore");
    await set(25, 6, 60, "iron_ore");
    await set(19, 18, 55, "iron_ore");
    await run(`tp {bot} ${B.x + 7.5} ${B.y + 21} ${B.z + 40.5} -90 0`);
    await eventually(() => Math.abs(arena.bot.entity.position.y - B.y - 21) < 0.2 && arena.bot.entity.onGround, "in the tunnel", 20000);
    await startBotAt(21);
    const e = await explore({ want: { iron: 2 }, maxSeconds: 200 });
    console.log(`RAVINE: ${line(e)}`);
    assert.deepEqual(e.r.short, [], line(e));
    assert.equal(e.r.hurt, 0, `no fall that hurts: ${e.r.hurt} hurts, health ${JSON.stringify(e.r.health)}`);
    assert.equal(arena.bot.blockAt(new Vec3(B.x + 19, B.y + 18, B.z + 55))?.name, "iron_ore", "the ore high on the wall left in it");
    assert.ok(e.worstMs < 1000, `the event loop held ${e.worstMs} ms`);
  });

  test("pool: the way on under water is not taken, the head never under water", async () => {
    await stoneBody();
    // A bigger room (a small cave), the tunnel east from it under water from x 25 to 32.
    await fill(4, 11, 32, 16, 15, 48, "air");
    await startRoom(40);
    await fill(25, 11, 39, 32, 13, 41, "water");
    await fill(41, 11, 36, 50, 14, 44, "air");
    await set(51, 12, 40, "iron_ore");
    await set(51, 13, 40, "iron_ore");
    await startBot();
    const e = await explore({ want: { iron: 2 }, maxSeconds: 120 });
    console.log(`POOL: ${line(e)}`);
    assert.equal(e.lowestOxygen, 20, "the head never under water");
    assert.equal(inventoryCount(arena.bot, "raw_iron"), 0, "the iron beyond the water not got");
    assert.match(e.r.stoppedBecause, /water|explored|no cave|time/, e.r.stoppedBecause);
    assert.ok(e.worstMs < 1000, `the event loop held ${e.worstMs} ms`);
  });

  test("lava: at the lake's shore for the cast, never burning; the ore lava touches left", async () => {
    await stoneBody();
    await startRoom(30);
    // A channel of lava one wide beside the tunnel (its south wall open over x 15 to 25, the lava x 18 to 22), an iron ore beyond it that lava touches.
    await fill(15, 11, 42, 25, 13, 43, "air");
    await fill(18, 10, 43, 22, 10, 43, "lava");
    await set(20, 11, 44, "air");
    await set(20, 10, 44, "iron_ore");
    // The lake at the tunnel's end: a room x 31 to 45, z 30 to 50, still lava at y 10 over x 34 to 42, z 34 to 46.
    await fill(31, 11, 30, 45, 15, 50, "air");
    await fill(34, 10, 34, 42, 10, 46, "lava");
    await startBot();
    const e = await explore({ want: { lava: true }, maxSeconds: 150 });
    console.log(`LAVA: ${line(e)}`);
    assert.match(e.r.stoppedBecause, /^found: a lava lake/, line(e));
    assert.ok(e.r.lava, "the lake in the result");
    assert.equal(e.burned, false, "never burning");
    assert.ok(e.r.health.lowest >= 19, `no hurt: ${JSON.stringify(e.r.health)}`);
    const p = arena.bot.entity.position;
    assert.ok(Math.hypot(p.x - B.x - 38, p.z - B.z - 40) <= 14, `at the lake: ${p}`);
    assert.equal(arena.bot.blockAt(new Vec3(B.x + 20, B.y + 10, B.z + 44))?.name, "iron_ore", "the ore lava touches left");
    assert.ok(e.worstMs < 1000, `the event loop held ${e.worstMs} ms`);
  });

  test("the cue: the model's mc.digDown breaks into a cave, and the result's events name the cave and the call; in solid rock none", async () => {
    await stoneBody();
    // A closed room at the top (its floor's top at y 25, round x 20, z 40) and a cave round it lower down: a corridor
    // 5 wide and 4 high (y 18 to 21, its floor's top at 17) on the square 8 to 12 out from the room's middle, so that the
    // stair, whichever way it starts, breaks into the corridor's side at its floor after 8 steps and steps in (digDown
    // goes on only to a cell with a floor under it). (The first two versions had a cave right under the stair: 7 high,
    // digDown stopped on its roof before the drop, "an open drop of more than 3 blocks below", the cave never in sight,
    // and rightly no cue; 3 high, it dug the roof open but found no step down onto air: "could not step down".)
    await fill(17, 26, 37, 23, 29, 43, "air");
    await fill(8, 18, 28, 32, 21, 52, "air");
    await fill(13, 18, 33, 27, 21, 47, "stone");
    await run(`tp {bot} ${B.x + 20.5} ${B.y + 26} ${B.z + 40.5} -90 0`);
    await eventually(() => Math.abs(arena.bot.entity.position.y - B.y - 26) < 0.2 && arena.bot.entity.onGround, "in the room", 20000);
    await startBotAt(26);
    forgetCaveCues(arena.bot);
    const t0 = Date.now();
    const out = await arena.body.runProgram("return await mc.digDown(" + (B.y + 18) + ");", { timeoutMs: 120000 });
    const cue = out.events.find((e) => e.type === "reflex" && e.name === "cave");
    console.log(`CUE: ${out.status} in ${((Date.now() - t0) / 1000).toFixed(1)} s, at ${arena.bot.entity.position.floored()}; ${JSON.stringify(cue ?? null)}; value ${JSON.stringify(out.value).slice(0, 300)}`);
    assert.equal(out.status, "ok", JSON.stringify(out.error));
    assert.ok(cue && cue.type === "reflex", "a cave event");
    // 9d: in full gear the cave first for what is looked for (the calls named).
    assert.match((cue as { detail: string }).detail, /^a cave opened here \(in sight: \d+ free cells[^)]*\)\. In full gear a cave is the better way to ore and lava than digging on .*mc\.exploreCave\(\{ want: \{ iron: 20 \} \}\) for iron/);
    // In solid rock: a stair down with no cave, no line.
    await stoneBody();
    await fill(17, 26, 37, 23, 29, 43, "air");
    await run(`tp {bot} ${B.x + 20.5} ${B.y + 26} ${B.z + 40.5} -90 0`);
    await eventually(() => Math.abs(arena.bot.entity.position.y - B.y - 26) < 0.2 && arena.bot.entity.onGround, "in the room again", 20000);
    await startBotAt(26);
    forgetCaveCues(arena.bot);
    const none = await arena.body.runProgram("return await mc.digDown(" + (B.y + 18) + ");", { timeoutMs: 120000 });
    console.log(`NO CUE: ${none.status}, at ${arena.bot.entity.position.floored()}; events ${JSON.stringify(none.events.filter((e) => e.type === "reflex"))}`);
    assert.equal(none.status, "ok", JSON.stringify(none.error));
    assert.ok(!none.events.some((e) => e.type === "reflex" && e.name === "cave"), "no cave line in solid rock");
  });

  test("mobs in the dark: zombies and a skeleton in the branch north, iron in the branch south; the reflexes on, alive", async () => {
    await stoneBody();
    await startRoom(30);
    await fill(31, 11, 36, 37, 14, 44, "air");
    await fill(33, 11, 10, 35, 13, 35, "air");
    await fill(28, 11, 4, 40, 15, 9, "air");
    await fill(33, 11, 45, 35, 13, 60, "air");
    await fill(36, 11, 58, 60, 13, 60, "air");
    await fill(61, 11, 54, 70, 15, 64, "air");
    for (const [x, y, z] of [[71, 12, 58], [71, 13, 58], [71, 12, 59], [71, 13, 59]]) await set(x, y, z, "iron_ore");
    await startBot();
    for (const [mob, x, z] of [["zombie", 32, 6], ["zombie", 36, 7], ["skeleton", 34, 5]] as Array<[string, number, number]>) {
      // bows1 (docs/phases/bows1.md): the skeleton with its bow (a /summon with NBT gives none: it struck at hand before).
      await summonArmed(run, `summon minecraft:${mob} ${B.x + x + 0.5} ${B.y + 11} ${B.z + z + 0.5} ${armed(mob, "{PersistenceRequired:1b}")}`);
    }
    arena.body.reflexes.start();
    const trail: string[] = [];
    const onTrail = (l: unknown): void => {
      trail.push(String(l));
    };
    arena.bot.on("cave_explore" as never, onTrail as never);
    const outcomes: string[] = [];
    try {
      for (let i = 0; i < 5 && inventoryCount(arena.bot, "raw_iron") < 4; i++) {
        const out = await arena.body.runProgram("return await mc.exploreCave({ want: { iron: 4 }, maxSeconds: 150 });", { timeoutMs: 170000 });
        outcomes.push(`${out.status}: ${out.status === "ok" ? JSON.stringify((out.value as ExploreCaveResult).stoppedBecause) : JSON.stringify(out.error)}`);
        if (arena.bot.health <= 0) break;
        await sleep(1000);
      }
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      arena.bot.removeListener("cave_explore" as never, onTrail as never);
    }
    console.log(`MOBS: iron ${inventoryCount(arena.bot, "raw_iron")}, health ${arena.bot.health}\n  ${outcomes.join("\n  ")}\n  ${trail.join("\n  ")}`);
    assert.ok(arena.bot.health > 0, "alive");
  });
});

/** startBot without the teleport to the start room (the ravine's start is higher). */
async function startBotAt(y: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  for (const [item, n] of [["stone_pickaxe", 1], ["stone_sword", 1], ["cooked_beef", 8], ["torch", 8], ["shield", 1]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "torch") >= 8 && inventoryCount(bot, "shield") >= 1 && Math.abs(bot.entity.position.y - B.y - y) < 0.3, "the kit", 10000);
  // 9d: full gear for the caves (an iron chestplate, leggings and boots and the shield: 18; 7p's chestplate and boots alone are refused since).
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await eventually(() => bot.inventory.slots[6]?.name === "iron_chestplate" && bot.inventory.slots[7]?.name === "iron_leggings" && bot.inventory.slots[8]?.name === "iron_boots", "the armour on", 10000);
  forgetCave(bot);
  await sleep(2500);
}
