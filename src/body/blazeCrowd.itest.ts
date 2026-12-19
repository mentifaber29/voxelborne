// Several blazes at once (phase 5l): every armed blaze death of the 5j review runs came with 4 to 9
// blazes within 16, health falling 5 to 11 in 5 s, the bot on fire, fighting on. The bot in the arena
// with the n3 kit (iron armour, an iron sword, a shield, a bow and arrows, cobblestone, food), four
// blazes round it, the reflexes on; every hurt recorded with what the bot was doing then.
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { forgetPlaced, notePlaced } from "./placed";
import { bunker } from "./reflexes";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { notSafeToTidy, tidyWanted } from "./tidy";
import { gatherWanted } from "./loot";
import { openArena, type Arena } from "./testing/arena";
import { NETHER, fillIn, inDim, prepareSite, releaseSites, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);

/**
 * What the Nether brings near the shared site (1000, 40, 1000), killed before and in the cleanup tests (5y: on 5w's review, server
 * 5, a piglin outside the site's barriers drew its crossbow at the bot, "a piglin coming" to the safety rule, and no clean_up started).
 */
const NETHER_OWN = ["blaze", "magma_cube", "ghast", "skeleton", "wither_skeleton", "piglin", "piglin_brute", "zombified_piglin", "hoglin"];

/** On a wait that timed out: why the cleanup or the gathering did not start (the safety rule, the wants, the reaction, what is near). */
function whyNotStarted(lines: () => string[]): string {
  const b = arena.bot;
  const near = Object.values(b.entities).filter((e) => e !== b.entity && e.position && e.position.distanceTo(b.entity.position) < 40).map((e) => `${e.name} ${e.position.distanceTo(b.entity.position).toFixed(1)}`).join(", ");
  return `in ${String(b.game.dimension)} at ${b.entity.position}; unsafe: ${notSafeToTidy(b)}; clean_up wants: ${tidyWanted(b)}; gather wants: ${gatherWanted(b)}; reacting: ${arena.body.reflexes.reacting}; near: ${near}; ${lines().join(" | ")}`;
}

before(async () => {
  arena = await openArena("BlazeCrowdBot");
  useArena(arena);
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await releaseSites().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

interface Hurt {
  t: number;
  type: string;
  by: string | undefined;
  raised: boolean;
  burning: boolean;
  reaction: string | null;
  health: number;
}

/** Every hurt of the bot while `run` runs: its damage type, the projectile or mob, the shield up or not, the reaction then. */
async function hurtsDuring(run: () => Promise<void>): Promise<{ hurts: Hurt[]; died: boolean }> {
  const bot = arena.bot;
  const hurts: Hurt[] = [];
  const t0 = Date.now();
  let died = false;
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceDirectId: number }): void => {
    if (p.entityId !== bot.entity.id) return;
    const direct = p.sourceDirectId > 0 ? bot.entities[p.sourceDirectId - 1] : undefined;
    const held = bot.heldItem?.name ?? "";
    hurts.push({
      t: Math.round((Date.now() - t0) / 100) / 10,
      type: DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId),
      by: direct?.name,
      raised: !!bot.usingHeldItem && !/beef|bread|porkchop|apple|bow/.test(held),
      burning: onFire(bot.entity),
      reaction: arena.body.reflexes.reacting,
      health: Math.round(bot.health * 10) / 10
    });
  };
  const onDeath = (): void => {
    died = true;
  };
  bot._client.on("damage_event", onDamage);
  bot.once("death", onDeath);
  try {
    await run();
  } finally {
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("death", onDeath);
  }
  return { hurts, died };
}

function summary(hurts: Hurt[]): string {
  const count = (f: (h: Hurt) => boolean): number => hurts.filter(f).length;
  const fireballs = hurts.filter((x) => x.type === "fireball" || x.by === "small_fireball");
  const byReaction = new Map<string, number>();
  for (const x of fireballs) byReaction.set(x.reaction ?? "none (a program or idle)", (byReaction.get(x.reaction ?? "none (a program or idle)") ?? 0) + 1);
  return [
    `${hurts.length} hurts: fireball ${fireballs.length} (shield up ${fireballs.filter((x) => x.raised).length}), on_fire ${count((x) => x.type === "on_fire")}, in_fire ${count((x) => x.type === "in_fire")}, other ${count((x) => !["fireball", "on_fire", "in_fire"].includes(x.type) && x.by !== "small_fireball")}`,
    `fireballs by reaction: ${[...byReaction].map(([k, v]) => `${k} ${v}`).join(", ")}`
  ].join("; ");
}

describe("several blazes at once (5l)", () => {
  test("four blazes round the bot, the n3 kit, the reflexes on, 45 s: it lives, and few fireballs get through", async () => {
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("shield");
    await h.give("bow");
    await h.give("arrow", 64);
    await h.give("cobblestone", 40);
    await h.give("cooked_beef", 16);
    await readyShield(arena.bot);
    for (const [dx, dz] of [[7, 0], [-7, 0], [0, 7], [0, -7]]) {
      const p = arena.at(dx, 2, dz);
      await h.run(`summon minecraft:blaze ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b}`);
    }
    await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "blaze").length === 4, "the blazes");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const { hurts, died } = await hurtsDuring(() => new Promise((r) => setTimeout(r, Number(process.env.CROWD_MS ?? 45000))));
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const events = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 120)}`] : []));
    const blazesLeft = Object.values(arena.bot.entities).filter((e) => e.name === "blaze").length;
    console.log(`CROWD ${died ? "DIED" : `alive at ${Math.round(arena.bot.health)}`}, blazes left ${blazesLeft}; ${summary(hurts)}`);
    console.log("CROWD HURTS " + JSON.stringify(hurts));
    console.log("CROWD REFLEXES " + JSON.stringify(events));
    if (process.env.MEASURE) return;
    assert.equal(died, false, summary(hurts));
  });
});

describe("burning at low health among blazes (5l)", () => {
  test("three blazes round, health 12, alight, the n3 kit: it breaks off (walls in, eats, waits the fire out) and lives 40 s", async () => {
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("shield");
    await h.give("cobblestone", 40);
    await h.give("cooked_beef", 16);
    await readyShield(arena.bot);
    await arena.cmd("damage {bot} 8 minecraft:generic");
    await eventually(() => arena.bot.health <= 12.5, "health 12");
    for (const [dx, dz] of [[6, 2], [-6, 2], [0, -7]]) {
      const p = arena.at(dx, 2, dz);
      await h.run(`summon minecraft:blaze ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b}`);
    }
    await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "blaze").length === 3, "the blazes");
    // Alight: a fire block in its cell for a moment.
    const feet = arena.at(0, 0, 0);
    await h.run(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:fire`);
    await eventually(() => onFire(arena.bot.entity), "on fire", 5000);
    await h.run(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:air`);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const { hurts, died } = await hurtsDuring(() => new Promise((r) => setTimeout(r, Number(process.env.CROWD_MS ?? 40000))));
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const events = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 160)}`] : []));
    console.log(`BURNING ${died ? "DIED" : `alive at ${Math.round(arena.bot.health)}`}; ${summary(hurts)}`);
    console.log("BURNING HURTS " + JSON.stringify(hurts));
    console.log("BURNING REFLEXES " + JSON.stringify(events));
    if (process.env.MEASURE) return;
    assert.equal(died, false, summary(hurts));
    assert.ok(events.some((e) => e.startsWith("break_off")), JSON.stringify(events));
  });
});

describe("bare in a blaze's sight (5l)", () => {
  test("no weapon, no armour, a blaze 14 blocks off in sight: out of its sight, hardly a hit in 30 s", async () => {
    // A wall to hide behind 3 blocks east.
    await h.fill(arena.at(3, 0, -2), arena.at(3, 2, 2), "stone");
    const p = arena.at(-11, 2, 0);
    await h.run(`summon minecraft:blaze ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b}`);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "blaze"), "the blaze");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const { hurts, died } = await hurtsDuring(() => new Promise((r) => setTimeout(r, Number(process.env.CROWD_MS ?? 30000))));
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const events = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 160)}`] : []));
    console.log(`BARE ${died ? "DIED" : `alive at ${Math.round(arena.bot.health)}`}; ${summary(hurts)}`);
    console.log("BARE REFLEXES " + JSON.stringify(events));
    if (process.env.MEASURE) return;
    assert.equal(died, false, summary(hurts));
    assert.ok(hurts.filter((x) => x.by === "small_fireball" || x.type === "fireball").length <= 1, summary(hurts));
  });
});

describe("a program at a crowd of blazes on netherrack (5l)", () => {
  test("the n3 kit, five blazes kept coming, a netherrack floor (its fire burns on), a program attacking blaze after blaze for 90 s, the reflexes on: it lives", async () => {
    // The fortress ground: on netherrack a fireball's fire does not go out.
    await h.fill(arena.at(-12, -1, -12), arena.at(12, -1, 12), "netherrack");
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("shield");
    await h.give("bow");
    await h.give("arrow", 64);
    await h.give("cobblestone", 40);
    await h.give("cooked_beef", 16);
    await readyShield(arena.bot);
    for (const [dx, dz] of [[7, 0], [-7, 0], [0, 7], [0, -7], [5, 5]]) {
      const p = arena.at(dx, 2, dz);
      await h.run(`summon minecraft:blaze ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b}`);
    }
    await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "blaze").length === 5, "the blazes");
    // As a spawner keeps them coming: one more at a corner whenever fewer than five live.
    const corners = [[10, 10], [-10, 10], [10, -10], [-10, -10]];
    let next = 0;
    const keep = setInterval(() => {
      if (Object.values(arena.bot.entities).filter((e) => e.name === "blaze").length >= 5) return;
      const [dx, dz] = corners[next++ % corners.length];
      const p = arena.at(dx, 3, dz);
      void arena.cmd(`summon minecraft:blaze ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b}`);
    }, 3000);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    let killed = 0;
    const programs: string[] = [];
    const { hurts, died } = await hurtsDuring(async () => {
      const until = Date.now() + Number(process.env.CROWD_MS ?? 90000);
      let dead = false;
      arena.bot.once("death", () => {
        dead = true;
      });
      while (Date.now() < until && !dead) {
        const result = await arena.body.runProgram("const b = mc.nearbyEntities({ name: 'blaze', maxDistance: 24 })[0]; if (!b) { await mc.wait(1000); return 0; } const r = await mc.attack(b.id, { timeoutMs: 15000 }); return r.killed ? 1 : 0;", { timeoutMs: 20000 });
        if (result.status === "ok") killed += Number(result.value);
        else {
          programs.push(String((result.error as { message?: string })?.message ?? result.status).slice(0, 80));
          await arena.body.reflexes.settled();
        }
      }
    });
    clearInterval(keep);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const events = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 140)}`] : []));
    console.log(`PROGRAM ${died ? "DIED" : `alive at ${Math.round(arena.bot.health)}`}, killed ${killed}; ${summary(hurts)}`);
    console.log("PROGRAM HURTS " + JSON.stringify(hurts));
    console.log("PROGRAM REFLEXES " + JSON.stringify(events));
    console.log("PROGRAM INTERRUPTED " + JSON.stringify(programs));
    if (process.env.MEASURE) return;
    assert.equal(died, false, summary(hurts));
  });
});

describe("the break-off's walls (5l)", () => {
  test("on netherrack, alight, at health 10, two blazes round: bunker() walls in all four sides at the feet and the head", async () => {
    await h.fill(arena.at(-12, -1, -12), arena.at(12, -1, 12), "netherrack");
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("shield");
    await h.give("cobblestone", 40);
    await h.give("cooked_beef", 16);
    await readyShield(arena.bot);
    for (const [dx, dz] of [[6, 1], [-6, 1]]) {
      const p = arena.at(dx, 2, dz);
      await h.run(`summon minecraft:blaze ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b}`);
    }
    await arena.cmd("damage {bot} 10 minecraft:generic");
    const feet = arena.at(0, 0, 0);
    await h.run(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:fire`);
    await eventually(() => onFire(arena.bot.entity), "on fire", 5000);
    await h.run(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:air`);
    const text = await bunker(arena.body.context(new AbortController().signal));
    const walls = [0, 1].flatMap((dy) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => h.nameAt({ x: feet.x + dx, y: feet.y + dy, z: feet.z + dz }) ?? "?"));
    console.log("BUNKER", text, JSON.stringify(walls), `health ${arena.bot.health}`);
    assert.ok(walls.every((n) => n === "cobblestone"), `${text}: ${JSON.stringify(walls)}`);
  });
});

describe("the break-off's meal (5l)", () => {
  test("walled in at health 4 and food 14, the shield in the off hand, a blaze about: bunker() eats and the bot heals", async () => {
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("shield");
    await h.give("cobblestone", 40);
    await h.give("cooked_beef", 16);
    await readyShield(arena.bot);
    await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
    await eventually(() => arena.bot.food <= 15, "food down", 15000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
    await arena.cmd("damage {bot} 16 minecraft:generic");
    await eventually(() => arena.bot.health <= 4.5, "health 4");
    const p = arena.at(7, 2, 0);
    await h.run(`summon minecraft:blaze ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b}`);
    const from = { health: arena.bot.health, food: arena.bot.food };
    const text = await bunker(arena.body.context(new AbortController().signal));
    console.log("MEAL", text, `health ${from.health} to ${arena.bot.health}, food ${from.food} to ${arena.bot.food}`);
    assert.ok(arena.bot.food > from.food, `food ${from.food} to ${arena.bot.food}: ${text}`);
    assert.ok(arena.bot.health >= from.health + 4, `health ${from.health} to ${arena.bot.health}: ${text}`);
  });
});

describe("the cleanup after a fight (5l)", () => {
  test("in the Nether on netherrack, alight at health 10 among blazes: walled in; the blazes dead, the walls dug back and picked up, at most 2 of its blocks left", async () => {
    const site = NETHER;
    await prepareSite(site);
    const lo = { x: site.x - 5, y: site.top - 1, z: site.z - 5 };
    const hi = { x: site.x + 5, y: site.top - 1, z: site.z + 5 };
    await fillIn(site.dim, lo, hi, "minecraft:netherrack");
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("iron_pickaxe");
    await h.give("shield");
    await h.give("cobblestone", 40);
    await h.give("cooked_beef", 16);
    await readyShield(arena.bot);
    await inDim(site.dim, `tp ${arena.bot.username} ${site.x + 0.5} ${site.top} ${site.z + 0.5}`);
    await eventually(() => String(arena.bot.game.dimension).includes("nether") && Math.abs(arena.bot.entity.position.x - (site.x + 0.5)) < 0.5 && arena.bot.entity.onGround, "at the Nether site", 20000);
    const killBlazes = (): Promise<string> => inDim(site.dim, `kill @e[type=minecraft:blaze,x=${site.x},y=${site.top},z=${site.z},distance=..40]`);
    // What else the Nether brings near the site (a magma cube 10 off stopped a cleanup): the fight's end is all of them gone.
    const killHostiles = async (): Promise<void> => {
      for (const type of NETHER_OWN) await inDim(site.dim, `kill @e[type=minecraft:${type},x=${site.x},y=${site.top},z=${site.z},distance=..40]`);
    };
    try {
      // The Nether's own first too (5y: on server 5 a piglin outside the site's barriers made a dangerous group with the three
      // blazes at health 10 alight, and the walls never went up: the flight's rule, not the break-off's).
      await killHostiles();
      const replies: string[] = [];
      for (const [dx, dz] of [[4, 1], [-4, 1], [0, -4]]) replies.push(await inDim(site.dim, `summon minecraft:blaze ${site.x + dx + 0.5} ${site.top + 2} ${site.z + dz + 0.5} {PersistenceRequired:1b}`));
      const blazes = (): number => Object.values(arena.bot.entities).filter((e) => e.name === "blaze" && e.position.distanceTo(arena.bot.entity.position) < 12).length;
      await eventually(() => blazes() === 3, `the blazes (${replies.join("; ")}; seen ${blazes()})`, 10000);
      // chk3b (docs/phases/chk3b.md, cleanupSetupChk3b.itest): the damage again until the server applies it. Dealt once, moments
      // after the tp into the Nether, the server answered "Target is invulnerable to the given damage type" in 2 of 8 of the
      // drill's reps (j62): the health stayed at 20, no break-off was due, the guard, no walls ("timed out waiting for: walled
      // in", j47).
      for (let i = 0; i < 20 && !/Applied/.test(await arena.cmd("damage {bot} 10 minecraft:generic")); i++) await sleep(500);
      await eventually(() => arena.bot.health <= 11, "health 10", 5000);
      await inDim(site.dim, `setblock ${site.x} ${site.top} ${site.z} minecraft:fire`);
      await eventually(() => onFire(arena.bot.entity), "on fire", 5000);
      await inDim(site.dim, `setblock ${site.x} ${site.top} ${site.z} minecraft:air`);
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const cobble = arena.bot.registry.blocksByName.cobblestone.id;
      const placed = (): number => arena.bot.findBlocks({ matching: cobble, maxDistance: 10, count: 50 }).length;
      await eventually(() => placed() >= 6, "walled in", 20000).catch((error: unknown) => {
        console.log(`CLEANUP NOT WALLED IN ${whyNotStarted(() => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : [])))}`);
        throw error;
      });
      const most = placed();
      // The fight is over: the blazes die (as by the sword), and nothing comes after.
      await new Promise((r) => setTimeout(r, 4000));
      await killHostiles();
      const lines = (): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
      await eventually(() => lines().some((l) => /dug back \d+ of the blocks it placed/.test(l)), "the walls dug back", 90000).catch((error: unknown) => {
        console.log(`CLEANUP WHY NOT ${whyNotStarted(lines)}`);
        throw error;
      });
      // All of them, once nothing is about (a cleanup cut by a mob that came near goes on later).
      const until = Date.now() + 60000;
      while (Date.now() < until && (placed() > 2 || arena.body.reflexes.reacting !== null)) {
        await killHostiles();
        await new Promise((r) => setTimeout(r, 1000));
      }
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const left = arena.bot.findBlocks({ matching: cobble, maxDistance: 10, count: 50 });
      console.log(`CLEANUP walls ${most}, left ${left.length} (${left.join(" ")}); cobblestone carried ${arena.bot.inventory.items().filter((i) => i.name === "cobblestone").reduce((n, i) => n + i.count, 0)}; ${lines().join(" | ")}`);
      assert.ok(left.length <= 2, `${left.length} of the bot's blocks left: ${left.join(" ")}`);
      assert.ok(arena.bot.health > 0, "alive");
    } finally {
      arena.body.reflexes.stop();
      await killBlazes().catch(() => undefined);
    }
  });
});

describe("gathering what a fight left (5l)", () => {
  test("three blazes killed by the reflexes, rods lying round from earlier kills too: once nothing is about, the bot gathers them all", async () => {
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("shield");
    // Food as the Nether kit carries it: since 9q the gather reflex runs under the cave guard, which in the overworld (this
    // arena, roofed) refuses walks into a cave without food; in the Nether it does not judge at all.
    await h.give("cooked_beef", 8);
    await readyShield(arena.bot);
    const rods = new Set<number>();
    const onSpawn = (e: { id: number; name?: string; getDroppedItem?: () => { name: string } | null }): void => {
      if (e.name === "item") setTimeout(() => (e.getDroppedItem?.()?.name === "blaze_rod" ? rods.add(e.id) : undefined), 300);
    };
    arena.bot.on("entitySpawn", onSpawn as never);
    const cursor = arena.body.events.cursor();
    try {
      // Rods from kills before: three spots 5 to 9 blocks off.
      for (const [dx, dz] of [[6, 2], [-5, 4], [2, -9]]) {
        const p = arena.at(dx, 0, dz);
        await h.run(`summon minecraft:item ${p.x + 0.5} ${p.y} ${p.z + 0.5} {Item:{id:"minecraft:blaze_rod",count:1}}`);
      }
      arena.body.reflexes.start();
      // Three blazes at hand, one at a time, each hitting the bot once: the reflexes fight them (one hit kills).
      for (const [dx, dz] of [[2, 1], [-2, -1], [1, -2]]) {
        const p = arena.at(dx, 1, dz);
        await h.run(`summon minecraft:blaze ${p.x + 0.5} ${p.y} ${p.z + 0.5} {NoAI:1b,Health:1f,PersistenceRequired:1b,Tags:["gather"]}`);
        await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "blaze"), "the blaze", 5000);
        await arena.cmd(`execute in minecraft:overworld positioned ${p.x} ${p.y} ${p.z} run damage {bot} 1 minecraft:mob_attack by @e[type=minecraft:blaze,limit=1,sort=nearest,distance=..3]`);
        await eventually(() => !Object.values(arena.bot.entities).some((e) => e.name === "blaze"), "the blaze killed", 20000);
      }
      const lines = (): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
      const lying = (): number => Object.values(arena.bot.entities).filter((e) => e.name === "item" && (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.()?.name === "blaze_rod").length;
      await eventually(() => lying() === 0 && arena.body.reflexes.reacting === null, "the rods gathered", 45000);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const carried = arena.bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0);
      console.log(`GATHER ${rods.size} rods seen on the ground, ${carried} carried, ${lying()} left; ${lines().join(" | ")}`);
      assert.ok(rods.size >= 3, `${rods.size} rods seen`);
      assert.equal(carried, rods.size, "every rod seen is carried");
      assert.ok(lines().some((l) => /^gather: .*picked up \d+ blaze_rod/.test(l)), lines().join(" | "));
    } finally {
      arena.bot.removeListener("entitySpawn", onSpawn as never);
      arena.body.reflexes.stop();
    }
  });
});

/** Polls `check` every 10 ms from now until it holds; the ms it took, or null by the deadline. */
async function msUntil(check: () => boolean, timeoutMs: number): Promise<number | null> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (check()) return Date.now() - t0;
    await sleep(10);
  }
  return null;
}

/** When the client last saw a blaze come (its spawn packet), from now on. */
function blazeSeen(): { at: () => number | null; stop: () => void } {
  let at: number | null = null;
  const onSpawn = (e: { name?: string }): void => {
    if (e.name === "blaze") at = Date.now();
  };
  arena.bot.on("entitySpawn", onSpawn as never);
  return { at: () => at, stop: () => arena.bot.removeListener("entitySpawn", onSpawn as never) };
}

describe("safe, strictly, for the cleanup (5l, part 14)", () => {
  test("three obsidian blocks of a break-off, a diamond pickaxe: no clean_up with a blaze within 24; the blaze killed, it starts; a blaze summoned 1 s into the dig stops it within 0.5 s, the block stays", async () => {
    const site = NETHER;
    await prepareSite(site);
    await fillIn(site.dim, { x: site.x - 5, y: site.top - 1, z: site.z - 5 }, { x: site.x + 5, y: site.top - 1, z: site.z + 5 }, "minecraft:netherrack");
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("diamond_pickaxe");
    await h.give("shield");
    await readyShield(arena.bot);
    await inDim(site.dim, `tp ${arena.bot.username} ${site.x + 0.5} ${site.top} ${site.z + 0.5}`);
    await eventually(() => String(arena.bot.game.dimension).includes("nether") && Math.abs(arena.bot.entity.position.x - (site.x + 0.5)) < 0.5 && arena.bot.entity.onGround, "at the Nether site", 20000);
    // Nothing of the Nether's own about (a ghast in sight within 64 counts too).
    const killAll = async (): Promise<void> => {
      for (const type of [...NETHER_OWN, "item"]) await inDim(site.dim, `kill @e[type=minecraft:${type},x=${site.x},y=${site.top},z=${site.z},distance=..80]`);
    };
    // Three blocks at the feet's level, 2 off: what a break-off left (the list's entries, as the recorder makes them).
    const cells = [new Vec3(site.x + 2, site.top, site.z), new Vec3(site.x - 2, site.top, site.z), new Vec3(site.x, site.top, site.z + 2)];
    const seen = blazeSeen();
    const cursor = arena.body.events.cursor();
    const lines = (): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
    try {
      await killAll();
      for (const c of cells) await inDim(site.dim, `setblock ${c.x} ${c.y} ${c.z} minecraft:obsidian`);
      await eventually(() => cells.every((c) => arena.bot.blockAt(c)?.name === "obsidian"), "the obsidian at the client", 5000);
      for (const c of cells) notePlaced(arena.bot, { x: c.x, y: c.y, z: c.z, name: "obsidian", dimension: "the_nether", at: Date.now(), by: "break_off", scaffold: false });
      // 1. A blaze 15 above (NoAI: it does not shoot), within 24: the cleanup must not start in 6 s.
      const blazeAt = { x: site.x + 0.5, y: site.top + 15, z: site.z + 0.5 };
      await inDim(site.dim, `summon minecraft:blaze ${blazeAt.x} ${blazeAt.y} ${blazeAt.z} {NoAI:1b,PersistenceRequired:1b}`);
      // This one, within 20 (one of the Nether's own far off is no sign of it).
      await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "blaze" && e.position.distanceTo(arena.bot.entity.position) < 20), "the blaze", 5000);
      const summoned = await inDim(site.dim, `execute if entity @e[type=minecraft:blaze,x=${site.x},y=${site.top},z=${site.z},distance=..30]`);
      const blazesAt = (): string => Object.values(arena.bot.entities).filter((e) => e.name === "blaze").map((e) => `blaze ${e.id} at (${e.position.x.toFixed(1)}, ${e.position.y.toFixed(1)}, ${e.position.z.toFixed(1)}) ${e.position.distanceTo(arena.bot.entity.position).toFixed(1)} off, health ${String((e as { health?: number }).health)}`).join("; ");
      arena.body.reflexes.start();
      const whyNot = notSafeToTidy(arena.bot);
      const view = `${summoned}; ${blazesAt()}; the bot at ${arena.bot.entity.position} in ${String(arena.bot.game.dimension)}`;
      await sleep(6000);
      const during = lines();
      const wantedDuring = tidyWanted(arena.bot);
      assert.ok(!during.some((l) => l.startsWith("clean_up")) && arena.body.reflexes.reacting !== "clean_up", `a clean_up with a blaze within 24: ${during.join(" | ")}`);
      assert.match(whyNot ?? "", /blaze 1[45] blocks away/, view);
      assert.equal(wantedDuring, null);
      // 2. The blaze killed: the cleanup starts (the next tick that finds it safe).
      await inDim(site.dim, `kill @e[type=minecraft:blaze,x=${site.x},y=${site.top},z=${site.z},distance=..40]`);
      const startMs = await msUntil(() => arena.body.reflexes.reacting === "clean_up", 5000);
      assert.ok(startMs !== null, `no clean_up within 5 s of the blaze's death: ${whyNotStarted(lines)}`);
      const digging = (): Vec3 | null => (arena.bot as unknown as { targetDigBlock?: { position: Vec3 } | null }).targetDigBlock?.position ?? null;
      const digStartMs = await msUntil(() => digging() !== null, 5000);
      assert.ok(digStartMs !== null, `the clean_up did not dig: ${lines().join(" | ")}`);
      const target = digging()!.clone();
      const digFrom = Date.now();
      // 3. A blaze summoned about 1 s into the dig (of 9.4 s): the dig stops at once, the block stays.
      await sleep(1000);
      const seenBefore = seen.at();
      await inDim(site.dim, `summon minecraft:blaze ${blazeAt.x} ${blazeAt.y} ${blazeAt.z} {NoAI:1b,PersistenceRequired:1b}`);
      const stoppedAfterCommand = await msUntil(() => digging() === null, 3000);
      const stoppedAt = Date.now();
      const sawAt = seen.at();
      await msUntil(() => arena.body.reflexes.reacting === null, 3000);
      await sleep(500);
      const stays = await inDim(site.dim, `execute if block ${target.x} ${target.y} ${target.z} minecraft:obsidian`);
      const sinceSeen = sawAt !== null && sawAt !== seenBefore ? stoppedAt - sawAt : null;
      const all = lines();
      console.log(`SAFE CLEANUP dug for ${stoppedAt - digFrom} ms of the block (diamond pickaxe on obsidian: 9.4 s); blocked by "${whyNot}"; started ${startMs} ms after the kill, dug from ${digStartMs} ms; stopped ${stoppedAfterCommand} ms after the summon command, ${sinceSeen} ms after the client saw the blaze; block at (${target.x}, ${target.y}, ${target.z}): ${stays}; ${all.join(" | ")}`);
      assert.ok(stoppedAfterCommand !== null, "the dig went on with a blaze about");
      assert.ok(sinceSeen !== null && sinceSeen <= 500, `stopped ${sinceSeen} ms after the client saw the blaze`);
      assert.match(stays, /passed/i, `the block was dug: ${stays}`);
      assert.ok(all.some((l) => /^clean_up: .*stopped: (no longer safe: )?blaze \d+ blocks away/.test(l)), all.join(" | "));
    } finally {
      seen.stop();
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      for (const c of cells) {
        forgetPlaced(arena.bot, c);
        await inDim(site.dim, `setblock ${c.x} ${c.y} ${c.z} minecraft:air`).catch(() => undefined);
      }
      await killAll().catch(() => undefined);
    }
  });
});

describe("safe, strictly, for the gathering (5l, part 14)", () => {
  test("a rod 10 blocks off, the bot on its way to it: a blaze within 24 stops the walk within 0.5 s, the rod stays; the blaze gone, it is gathered", async () => {
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("shield");
    await readyShield(arena.bot);
    const seen = blazeSeen();
    const cursor = arena.body.events.cursor();
    const lines = (): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
    const rods = (): number => arena.bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0);
    const rodLying = (): boolean => Object.values(arena.bot.entities).some((e) => e.name === "item" && (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.()?.name === "blaze_rod");
    try {
      const p = arena.at(10, 0, 0);
      await h.run(`summon minecraft:item ${p.x + 0.5} ${p.y} ${p.z + 0.5} {Item:{id:"minecraft:blaze_rod",count:1}}`);
      await eventually(rodLying, "the rod at the client", 5000);
      const from = arena.bot.entity.position.clone();
      arena.body.reflexes.start();
      await eventually(() => arena.body.reflexes.reacting === "gather", "the gathering", 8000).catch((error: unknown) => {
        console.log(`SAFE GATHER WHY NOT ${whyNotStarted(lines)}`);
        throw error;
      });
      await eventually(() => arena.bot.entity.position.distanceTo(from) >= 2, "on its way", 5000);
      // A blaze 20 behind it (NoAI: no shot), within 24: the walk stops at once.
      const b = arena.at(-10, 4, 0);
      await h.run(`summon minecraft:blaze ${b.x + 0.5} ${b.y} ${b.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
      const endedAfterCommand = await msUntil(() => arena.body.reflexes.reacting !== "gather", 3000);
      const endedAt = Date.now();
      const sawAt = seen.at();
      const atEnd = arena.bot.entity.position.clone();
      await sleep(1000);
      const drift = arena.bot.entity.position.distanceTo(atEnd);
      const stillLying = rodLying();
      const carriedThen = rods();
      const stopLines = lines();
      const sinceSeen = sawAt !== null ? endedAt - sawAt : null;
      // The blaze gone: the gathering comes again (5 s after the last) and takes the rod.
      await h.run(`kill @e[type=minecraft:blaze,x=${b.x},y=${b.y},z=${b.z},distance=..30]`);
      await eventually(() => rods() === 1, "the rod gathered once the blaze is gone", 20000);
      console.log(`SAFE GATHER stopped ${endedAfterCommand} ms after the summon command, ${sinceSeen} ms after the client saw the blaze; ${Math.round(arena.bot.entity.position.distanceTo(from) * 10) / 10} from the start; moved ${Math.round(drift * 100) / 100} in the second after; rod lying ${stillLying}, carried ${carriedThen}; then carried ${rods()}; ${lines().join(" | ")}`);
      assert.ok(sinceSeen !== null && sinceSeen <= 500, `the gathering ended ${sinceSeen} ms after the client saw the blaze`);
      assert.ok(stillLying && carriedThen === 0, `the rod was taken with a blaze about: lying ${stillLying}, carried ${carriedThen}`);
      assert.ok(drift < 0.5, `moved on ${drift} after the stop`);
      assert.ok(stopLines.some((l) => /^gather: .*stopped: (no longer safe: )?blaze \d+ blocks away/.test(l)), stopLines.join(" | "));
    } finally {
      seen.stop();
      arena.body.reflexes.stop();
    }
  });
});
