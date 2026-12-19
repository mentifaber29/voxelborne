// Round 6x on the server: the death of z1m-s6 (2026-11-22, 15.5 min). In a cave at y 22 below the bot's own stair,
// no armour and a stone sword: the defend reflex walked back toward two skeletons (13.7 off) from the model's own
// way out, the arrows took the bot from 19 to 11 in 3 s, the fast-loss break-off walled it in where it stood (no
// block went up) and a zombie at hand hit it four times in 3 s while it stood and ate. Three cases, each in a cave
// built in the arena: stone to 6 above the floor, a lit room 10 by 7 and 4 high round the bot, with the bot's stair
// up from the room's east end to the open ground above (or none: a closed pocket).
//  1. bare at full health, two skeletons and a zombie in sight: run from at once, up the stair (the group read with
//     the bare gear, caution.ts bareShooters);
//  2. part armour, the health falling fast to 11 among the two skeletons, a zombie near: the flight up the stair, no
//     walls in the room (the owner's flee-first at the break-off: walls only where there is no way out);
//  3. bunker() with a zombie at the one open side, health 12, food 15: the zombie fought first, no meal while it is
//     within reach (the zombie without AI, so that neither its blows nor the sword's knockback change the cell: the
//     rule alone is measured).
// And two of 6w's open cases of the same kind (docs/phases/6w.md; its drills copied here, built in this arena):
//  4. "pocket" (z1k A, deaths 4 and 5): a closed pocket 2 wide, 4 long and 7 high, the bot at its back at health 11,
//     bare, a stone sword and cobblestone, three zombies at its front: the low-health flight stood there and died
//     (0 of 3 in 6w); now walled in (no way out through the terrain), alive. CAVEFIGHT6X_REPS its reps (default 3).
//  5. "crowd" (z1l-open B, death 6), run only when CAVEFIGHT6X names it: full iron, a shield, a stone sword, health
//     11, two skeletons 8 off, a spider and a zombie at hand, in a closed dark hall (no way out: walls there before
//     and after). A measure.
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells, watchHealthLoss } from "./breakOff";
import { isFood } from "./food";
import { placedBlocks } from "./placed";
import { bunker } from "./reflexes";
import { isDead } from "./threats";
import { entityInReach } from "./vanilla";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("CaveFightBot");
  // The fast-loss count from the start (the reflexes install it at their first start).
  watchHealthLoss(arena.bot);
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
  walledCells(arena.bot).length = 0;
  placedBlocks(arena.bot).length = 0;
});

const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
const mobs = (name: string) => Object.values(arena.bot.entities).filter((e) => e.name === name && (e as { health?: number }).health !== 0);
const alive = (name: string): boolean => mobs(name).length > 0;

/** The rock's top: the open ground above the cave is one higher (the bot's feet there). */
const ROCK_TOP = 6;
const SURFACE = ROCK_TOP + 1;

/**
 * The cave: the arena filled with stone up to ROCK_TOP round a room 10 by 7 and 4 high (x -7 to 2, z -3 to 3 of the
 * origin, the bot at its middle-east), lit by light blocks under its roof so that nothing spawns. With `stair`, the
 * bot's own stair from the room's east wall up to the open ground at SURFACE, one wide and three high, as mc.digDown
 * cuts one (one block up for each block across).
 */
async function cave(stair: boolean): Promise<void> {
  const boxes: Array<[[number, number, number], [number, number, number]]> = [
    [[-12, 0, -12], [12, ROCK_TOP, -4]],
    [[-12, 0, 4], [12, ROCK_TOP, 12]],
    [[-12, 0, -3], [-8, ROCK_TOP, 3]],
    [[3, 0, -3], [12, ROCK_TOP, 3]],
    [[-7, 4, -3], [2, ROCK_TOP, 3]]
  ];
  for (const [lo, hi] of boxes) await h.fill(arena.at(...lo), arena.at(...hi), "stone");
  if (stair) for (let i = 0; i <= 5; i++) await h.fill(arena.at(3 + i, 1 + i, 0), arena.at(3 + i, 3 + i, 0), "air");
  for (const [dx, dz] of [[-5, -2], [-5, 2], [-1, -2], [-1, 2]]) {
    const p = arena.at(dx, 3, dz);
    await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
  }
  await eventually(() => h.nameAt(arena.at(0, 4, 0)) === "stone" && h.nameAt(arena.at(-7, 0, 0)) === "air" && h.nameAt(arena.at(5, 3, 0)) === (stair ? "air" : "stone"), "the cave at the client", 8000);
}

/** What the bot carried in z1m-s6: a stone sword and a stone pickaxe, 64 cobblestone, cooked porkchops; `part`: an iron chestplate and leggings on (11 points: part armour). */
async function gear(part = false): Promise<void> {
  await h.give("stone_sword");
  await h.give("stone_pickaxe");
  await h.give("cobblestone", 64);
  await h.give("cooked_porkchop", 16);
  if (part) {
    await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
    await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
    await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate" && arena.bot.inventory.slots[7]?.name === "iron_leggings", "the armour on");
  }
}

/** The hunger bar below 18 (no regeneration meanwhile), as meleeRule.itest's lowHealth. */
async function hungry(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => arena.bot.food <= 15, "food down", 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

/** Health down to `to` (armour takes part of a generic hurt: again until it is there). */
async function healthTo(to: number): Promise<void> {
  for (let i = 0; i < 6 && arena.bot.health > to + 0.5; i++) {
    await arena.cmd(`damage {bot} ${Math.max(1, Math.round(arena.bot.health - to))} minecraft:generic`);
    await sleep(300);
  }
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`);
}

/** Two skeletons with bows at the room's west end and a zombie between them and the bot (`zombieAt` across from the origin). */
async function theCaveMobs(zombieAt: [number, number]): Promise<void> {
  for (const dz of [-2, 2]) {
    const p = arena.at(-6, 0, dz);
    await summonArmed(h.run, `summon minecraft:skeleton ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
  }
  const z = arena.at(zombieAt[0], 0, zombieAt[1]);
  await h.run(`summon minecraft:zombie ${z.x + 0.5} ${z.y} ${z.z + 0.5} {PersistenceRequired:1b}`);
  await eventually(() => mobs("skeleton").length === 2 && alive("zombie"), "the skeletons and the zombie", 8000);
}

interface Run {
  started: string[];
  lines: string[];
  topY: number;
  placedInRoom: number;
  died: boolean;
  track: string[];
}

/** The reflexes on for up to `ms` or until `done`: the reactions' starts, the highest the bot got, the blocks it placed in the room. */
async function withReflexes(ms: number, done: () => boolean): Promise<Run> {
  const bot = arena.bot;
  const o = arena.origin;
  const started: string[] = [];
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${data.name}: ${data.why}`);
  };
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("death", onDeath);
  const cursor = arena.body.events.cursor();
  let topY = bot.entity.position.y - o.y;
  const track: string[] = [];
  const t0 = Date.now();
  try {
    arena.body.reflexes.start();
    const until = Date.now() + ms;
    while (Date.now() < until && !done() && !died) {
      const p = bot.entity.position;
      topY = Math.max(topY, p.y - o.y);
      if (track.length < 80) track.push(`${((Date.now() - t0) / 1000).toFixed(1)}s (${(p.x - o.x).toFixed(1)},${(p.y - o.y).toFixed(1)},${(p.z - o.z).toFixed(1)}) h${Math.round(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
      await sleep(250);
    }
    await eventually(() => arena.body.reflexes.reacting === null || died, "the reaction over", 45000).catch(() => undefined);
    topY = Math.max(topY, bot.entity.position.y - o.y);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  let placedInRoom = 0;
  for (let x = -7; x <= 2; x++) for (let y = 0; y <= 3; y++) for (let z = -3; z <= 3; z++) if (h.nameAt(arena.at(x, y, z)) === "cobblestone") placedInRoom += 1;
  return { started, lines: reflexLines(cursor), topY, placedInRoom, died, track };
}

const atSurface = (): boolean => arena.bot.entity.position.y - arena.origin.y >= SURFACE - 0.5 && arena.bot.entity.onGround;

describe("the cave fight of z1m-s6 (6x)", () => {
  test("bare at full health with a stone sword, two skeletons and a zombie in sight in the cave, its stair behind: run from at once, up the stair; not fought", async () => {
    await cave(true);
    await gear();
    await theCaveMobs([-4, 0]);
    const run = await withReflexes(30000, atSurface);
    console.log(`BARE FULL ${run.died ? "DIED" : `alive at ${Math.round(arena.bot.health)}`}; top y ${run.topY.toFixed(1)}; placed in the room ${run.placedInRoom}; started ${JSON.stringify(run.started)}`);
    console.log(`BARE FULL lines ${run.lines.map((l) => l.slice(0, 260)).join(" | ")}`);
    console.log(`BARE FULL track ${run.track.join("; ")}`);
    assert.ok(run.started.length > 0, "no reaction");
    assert.match(run.started[0], /^flee_group: .*skeleton.*no armour: the shooters lead/, JSON.stringify(run.started));
    assert.ok(run.topY >= SURFACE - 0.5, `up the stair to the open ground (top y ${run.topY.toFixed(1)}): ${run.track.slice(-8).join("; ")}`);
    assert.ok(!run.died, "alive");
  });

  test("part armour, the health falling fast to 11 among two skeletons in sight, a zombie near, the stair behind: the flight up the stair, no walls in the room", async () => {
    await cave(true);
    await gear(true);
    await hungry();
    // old3 (docs/phases/old3.md): facing the room's west end, where the skeletons stand ("in sight"). Since 12m (mobKnown.ts,
    // the owner's word of 2026-11-27) the reflexes know a mob only in the view (or heard, or hitting); the arena faces the
    // bot south, the two skeletons 72 degrees and more off it, so the zombie's first blow started the defend and the bot saw
    // them only when it turned to it (as 12m turned meleeRule's bot to its five).
    await arena.bot.lookAt(new Vec3(arena.origin.x - 6, arena.origin.y + 1.6, arena.origin.z), true);
    await theCaveMobs([-3, 1]);
    await healthTo(11);
    const run = await withReflexes(30000, atSurface);
    console.log(`FAST LOSS ${run.died ? "DIED" : `alive at ${Math.round(arena.bot.health)}`}; top y ${run.topY.toFixed(1)}; placed in the room ${run.placedInRoom}; started ${JSON.stringify(run.started)}`);
    console.log(`FAST LOSS lines ${run.lines.map((l) => l.slice(0, 260)).join(" | ")}`);
    console.log(`FAST LOSS track ${run.track.join("; ")}`);
    assert.ok(run.started.length > 0, "no reaction");
    assert.match(run.started[0], /^flee_group: health \d+\/20, [\d.]+ lost in 5 s, 2 shooters in sight: away from them first/, JSON.stringify(run.started));
    assert.ok(!run.started.some((s) => s.startsWith("break_off")), `no walls where there is a way out: ${JSON.stringify(run.started)}`);
    assert.equal(run.placedInRoom, 0, "no block placed in the room");
    assert.ok(run.topY >= SURFACE - 0.5, `up the stair to the open ground (top y ${run.topY.toFixed(1)}): ${run.track.slice(-8).join("; ")}`);
    assert.ok(!run.died, "alive");
  });

  test("bunker() walled in but for the side a zombie stands in (no AI), health 12 and food 15: the zombie fought first, no meal while it is within the sword's reach", async () => {
    await cave(false);
    await gear();
    await hungry();
    const bot = arena.bot;
    const o = arena.origin;
    // Six of the eight walls stand (west, north, south at the feet and the head); the east cell open, the zombie in it.
    for (const [dx, dz] of [[-1, 0], [0, -1], [0, 1]]) for (const dy of [0, 1]) await h.setBlock(arena.at(dx, dy, dz), "cobblestone");
    const z = arena.at(1, 0, 0);
    await h.run(`summon minecraft:zombie ${z.x + 0.5} ${z.y} ${z.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await eventually(() => alive("zombie"), "the zombie");
    await healthTo(12);
    const zombie = mobs("zombie")[0];
    // Sampled every 50 ms: a meal under way (food in the hand, in use) while the zombie is alive within the sword's reach.
    let mealsInReach = 0;
    let samples = 0;
    let blowsInMeal = 0;
    const eating = (): boolean => !!bot.usingHeldItem && !!bot.heldItem && isFood(bot, bot.heldItem.name);
    const zombieNear = (): boolean => {
      const e = bot.entities[zombie.id];
      return !!e && !isDead(bot, e) && entityInReach(bot, e).ok;
    };
    const watch = setInterval(() => {
      samples += 1;
      if (eating() && zombieNear()) mealsInReach += 1;
    }, 50);
    const onHurt = (p: { entityId: number; sourceDirectId: number }): void => {
      if (p.entityId === bot.entity.id && p.sourceDirectId - 1 === zombie.id && eating()) blowsInMeal += 1;
    };
    bot._client.on("damage_event", onHurt);
    let text = "";
    try {
      text = await bunker(arena.body.context(AbortSignal.timeout(45000)), { wallsFirst: true }).catch((error: unknown) => `ended: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      clearInterval(watch);
      bot._client.removeListener("damage_event", onHurt);
    }
    const zombieAlive = !!bot.entities[zombie.id] && !isDead(bot, bot.entities[zombie.id]);
    console.log(`BUNKER ${bot.health <= 0 ? "DIED" : `alive at ${Math.round(bot.health)}`}; zombie ${zombieAlive ? "alive" : "dead"}; meal samples with the zombie in reach: ${mealsInReach} of ${samples}; its blows during a meal ${blowsInMeal}; feet ${bot.entity.position.floored().minus(new Vec3(o.x, o.y, o.z))}; ${text}`);
    assert.equal(mealsInReach, 0, `a meal with the zombie within reach (${blowsInMeal} of its blows during one): ${text}`);
    assert.ok(!zombieAlive, `the zombie fought to the end: ${text}`);
    assert.ok(bot.health > 0, "alive");
  });
});

const REPS = Number(process.env.CAVEFIGHT6X_REPS ?? 3);
const NAMED = (process.env.CAVEFIGHT6X ?? "").split(",").filter(Boolean);

/** Stone everywhere in the arena (to its top) but a closed room from (0, 0, 0) to (dx, dy, dz) of the origin, the bot in its west-north corner; lit, so that nothing spawns. */
async function closedRoom(dx: number, dy: number, dz: number): Promise<void> {
  const H = 8;
  const boxes: Array<[[number, number, number], [number, number, number]]> = [
    [[-12, 0, -12], [-1, H, 12]],
    [[dx + 1, 0, -12], [12, H, 12]],
    [[0, 0, -12], [dx, H, -1]],
    [[0, 0, dz + 1], [dx, H, 12]]
  ];
  if (dy < H) boxes.push([[0, dy + 1, 0], [dx, H, dz]]);
  for (const [lo, hi] of boxes) await h.fill(arena.at(...lo), arena.at(...hi), "stone");
  const light = arena.at(Math.floor(dx / 2), Math.min(dy, 3), Math.floor(dz / 2));
  await h.run(`setblock ${light.x} ${light.y} ${light.z} minecraft:light[level=15]`);
  await eventually(() => h.nameAt(arena.at(-1, 0, 0)) === "stone" && h.nameAt(arena.at(dx + 1, 0, 0)) === "stone" && h.nameAt(arena.at(0, 0, dz + 1)) === "stone", "the room at the client", 8000);
}

interface Fight {
  alive: boolean;
  lowest: number;
  lines: string[];
  started: string[];
  at: string;
}

/** The reflexes on for `ms` or until a death: alive, the lowest health, the reflexes' lines, where it ended. */
async function watchFight(ms: number): Promise<Fight> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  const started: string[] = [];
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${data.name}: ${data.why}`);
  };
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      await sleep(100);
    }
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const p = bot.entity.position;
  const o = arena.origin;
  return { alive: !died, lowest: died ? 0 : Math.round(lowest * 10) / 10, lines: reflexLines(cursor), started, at: `(${(p.x - o.x).toFixed(1)}, ${(p.y - o.y).toFixed(1)}, ${(p.z - o.z).toFixed(1)})` };
}

/** Health to `to` past the armour (magic), from full. */
async function magicHealthTo(to: number): Promise<void> {
  await eventually(() => arena.bot.health >= 20, "full health", 8000);
  await arena.cmd(`damage {bot} ${20 - to} minecraft:magic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`, 5000);
}

/** Between reps: the reflexes off, the respawn waited for, the arena as at a test's start. */
async function nextRep(): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await arena.reset();
  walledCells(arena.bot).length = 0;
  placedBlocks(arena.bot).length = 0;
  // After a death the client keeps the mobs the dead player saw (mineflayer clears its entities at a login only; the
  // new player gets no removal for what it never tracked): the last rep's zombies, killed by the reset, would stand on
  // in bot.entities (the line's second rep read "6 zombie" so). Everything but the bot forgotten; what lives is sent again.
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
}

describe("6w's open cases of the same kind: the bot standing under melee blows (6x)", () => {
  test("6w's pocket (z1k A, deaths 4 and 5): three zombies at the front of a closed pocket 2 wide, the bot at its back at health 11, bare, cobblestone carried: walled in, alive after 30 s", async (t) => {
    const outcomes: Fight[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      await closedRoom(3, 6, 1);
      for (const [item, n] of [["stone_sword", 1], ["cobblestone", 32], ["cooked_beef", 8]] as Array<[string, number]>) await h.give(item, n);
      await magicHealthTo(11);
      for (const [x, z] of [[2.5, 0.5], [3.5, 1.5], [3.5, 0.5]]) {
        const out = await h.run(`summon minecraft:zombie ${arena.origin.x + x} ${arena.origin.y} ${arena.origin.z + z} {PersistenceRequired:1b,CanPickUpLoot:0b}`);
        assert.match(out, /Summoned/, out);
      }
      const o = await watchFight(30000);
      t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest health ${o.lowest}, at ${o.at}; started ${JSON.stringify(o.started.slice(0, 4))}; ${o.lines.map((l) => l.slice(0, 240)).join(" | ") || "no reflex"}`);
      outcomes.push(o);
    }
    t.diagnostic(`SUMMARY pocket alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}`);
    for (const o of outcomes) assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
  });

  test("6w's crowd (z1l-open B, death 6): full iron, a shield, a stone sword, health 11; two skeletons 8 off, a spider and a zombie at hand, in a closed dark hall: alive after 40 s (a measure)", { skip: !NAMED.includes("crowd") }, async (t) => {
    const outcomes: Fight[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      // The hall as 6w's room(12, 4, 8), the bot 2 in from its west wall (6w: B + (2.5, 0, 4.5)).
      await closedRoom(12, 4, 8);
      await h.run(`tp ${arena.bot.username} ${arena.origin.x + 2.5} ${arena.origin.y} ${arena.origin.z + 4.5}`);
      await eventually(() => Math.abs(arena.bot.entity.position.z - (arena.origin.z + 4.5)) < 0.3 && arena.bot.entity.onGround, "the bot in its place", 8000);
      for (const [item, n] of [["stone_sword", 1], ["cobblestone", 64], ["cooked_beef", 12]] as Array<[string, number]>) await h.give(item, n);
      for (const [slot, item] of [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
      await magicHealthTo(11);
      for (const [type, x, z] of [["skeleton", 10.5, 2.5], ["skeleton", 10.5, 6.5], ["spider", 3.5, 4.5], ["zombie", 2.5, 3.2]] as Array<[string, number, number]>) {
        const bow = type === "skeleton" ? ",equipment:{mainhand:{id:\"minecraft:bow\",count:1}}" : "";
        const out = await summonArmed(h.run, `summon minecraft:${type} ${arena.origin.x + x} ${arena.origin.y} ${arena.origin.z + z} {PersistenceRequired:1b,CanPickUpLoot:0b${bow}}`);
        assert.match(out, /Summoned/, out);
      }
      const o = await watchFight(40000);
      t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest health ${o.lowest}, at ${o.at}; started ${JSON.stringify(o.started.slice(0, 4))}; ${o.lines.map((l) => l.slice(0, 240)).join(" | ") || "no reflex"}`);
      outcomes.push(o);
    }
    t.diagnostic(`SUMMARY crowd alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}`);
    for (const o of outcomes) assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
  });
});
