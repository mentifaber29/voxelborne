// Server tests of round 6w for the deaths by mobs of 2026-11-21/22 (docs/phases/6w.md):
//   - ("ground", the goTo back into the killing ground refused, went with that refusal in round 7w: the owner,
//     2026-11-22: only where it is too dangerous should he not go back, and there the reflexes take care of it;
//     docs/phases/7w.md.)
//   - "ravine": z1k A's deaths 4 and 5 at their place (fixtures/sites/6w-z1k-ravine.json.gz, read from server 5's
//     region files after the run, laid in place again): the bot at health 11 on the ledge at the ravine's foot,
//     three zombies round it where the run had them; the run's flight stood there 6 s, hit five times, and died.
//   - "pocket": the flight that got nowhere (z1k A's ravine): a dark pocket 2 wide, 4 long and 7 high, closed, the
//     bot at its back at health 11 with no armour, a stone sword and cobblestone, three zombies at its front.
//   - "crowd": z1l-open B (57.5 min): at y -44 in full iron with a shield and a stone sword, health 11, two
//     skeletons 8 off, a spider and a zombie at hand; walled in, it raised the shield to each arrow and the
//     spider hit it 10 times.
// "ravine", "pocket" and "crowd" reproduce what is left open (docs/phases/6w.md) and fail on the line as after 6w: they
// run only when named in DEATHS6W (a comma list), DEATHS6W_REPS their reps (default 3).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.DEATHS6W ?? "").split(",").filter(Boolean);
/** The open items' drills: only when named. */
const named = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.DEATHS6W_REPS ?? 3);

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

/** Built places at x 9400 and up, z 8800 (no other test's ground), deep in stone. */
const B = { x: 9400, y: 30, z: 8800 };
const b = (dx: number, dy: number, dz: number): Vec3Like => ({ x: B.x + dx, y: B.y + dy, z: B.z + dz });
const fill = (lo: Vec3Like, hi: Vec3Like, block: string): Promise<string> => ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);

before(async () => {
  arena = await openArena("DeathBot6w");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await ow(`kill @e[tag=d6w]`).catch(() => undefined);
  await ow(`forceload remove ${B.x - 8} ${B.z - 8} ${B.x + 56} ${B.z + 8}`).catch(() => undefined);
  await unloadSite(ow, readSite("6w-z1k-ravine")).catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function kit(items: Array<[string, number]>, armour: string[] = []): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item, n]) => inventoryCount(arena.bot, item) >= Math.min(n, 64)), "the kit", 8000);
  const slots = ["armor.head", "armor.chest", "armor.legs", "armor.feet", "weapon.offhand"];
  for (let i = 0; i < armour.length; i++) if (armour[i]) await cmd(`item replace entity {bot} ${slots[i]} with minecraft:${armour[i]}`);
}

interface Fight {
  /** The longest the test's own 100 ms wait took (the event loop held). */
  lagMs: number;
  alive: boolean;
  lowest: number;
  hurts: number;
  lines: string[];
  at: string;
}

/** The reflexes on, `ms` long (or until a death): what happened. */
async function watchFight(ms: number): Promise<Fight> {
  const bot = arena.bot;
  let lowest = bot.health;
  let last = bot.health;
  let hurts = 0;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  bot.once("death", onDeath);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let lagMs = 0;
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < ms && !died) {
      const before = Date.now();
      if (bot.health < last - 0.01) hurts++;
      last = bot.health;
      lowest = Math.min(lowest, bot.health);
      await sleep(100);
      lagMs = Math.max(lagMs, Date.now() - before - 100);
    }
  } finally {
    bot.removeListener("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const p = bot.entity.position;
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  return { lagMs, alive: !died, lowest: died ? 0 : Math.round(lowest * 10) / 10, hurts, lines, at: `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})` };
}

describe("6w: the ravine of z1k A's deaths 4 and 5", () => {
  test("at health 11 on the ledge at its foot, three zombies round the bot, a golden helmet and a shield, cobblestone carried: alive after 40 s", { skip: !named("ravine") }, async (t) => {
    const bot = arena.bot;
    const site = readSite("6w-z1k-ravine");
    const at = { x: 8825.5, y: 5, z: 1027.4 };
    const outcomes: Fight[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      bot.clearControlStates();
      if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
      await sleep(500);
      await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
      await ow(`tp {bot} ${at.x} ${site.kept.y1 + 60} ${at.z}`);
      await eventually(() => Math.hypot(bot.entity.position.x - at.x, bot.entity.position.z - at.z) < 1 && !!bot.blockAt(new Vec3(at.x + 12, at.y, at.z + 12)), "the bot over the place, its chunks in", 30000);
      await sleep(1500);
      await laySite(ow, site);
      // The bot's own blocks of the runs' later visits, gone again (the cobblestone there).
      for (const [x, y, z] of [[8824, 6, 1027], [8824, 7, 1030], [8824, 6, 1030]]) await ow(`setblock ${x} ${y} ${z} minecraft:air`);
      await cmd("time set midnight");
      await cmd("weather clear");
      await cmd("effect clear {bot}");
      await cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await cmd("effect give {bot} minecraft:saturation 1 20 true");
      await kit([["stone_sword", 1], ["wooden_sword", 1], ["iron_pickaxe", 1], ["cobblestone", 64], ["diorite", 35], ["cooked_beef", 18]], ["golden_helmet", "", "", "", "shield"]);
      await ow(`kill @e[type=!player,distance=..64]`).catch(() => undefined);
      await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 1 && bot.entity.onGround, "the bot on its ledge", 10000);
      await eventually(() => bot.health >= 20, "full health", 8000);
      // Magic: past the armour (a golden helmet takes some of a generic hit).
      await cmd("damage {bot} 9 minecraft:magic");
      await eventually(() => bot.health <= 11.5, "health 11", 5000);
      // Where the run had them at its flight (194:038): two below beside the ledge, one at its side.
      for (const [x, y, z] of [[8825.8, 4.9, 1025.7], [8824.5, 3, 1026.2], [8825.5, 6.2, 1027.9]]) {
        const out = await ow(`summon minecraft:zombie ${x} ${y} ${z} {PersistenceRequired:1b,Tags:["d6w"],CanPickUpLoot:0b}`);
        assert.match(out, /Summoned/, out);
      }
      const o = await watchFight(40000);
      t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest health ${o.lowest}, ${o.hurts} hurts, loop held up to ${o.lagMs} ms, at ${o.at}; ${o.lines.join(" | ") || "no reflex"}`);
      outcomes.push(o);
      await ow(`kill @e[tag=d6w]`).catch(() => undefined);
    }
    t.diagnostic(`SUMMARY alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}`);
    await unloadSite(ow, site).catch(() => undefined);
    for (const o of outcomes) assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
  });
});

/** A closed dark room from (0, 0, 0) to (dx, dy, dz) at B (inner cells), under 6 of stone; the bot over it first. */
async function room(dx: number, dy: number, dz: number): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${B.x + 22.5} ${B.y + 60} ${B.z + 0.5}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - (B.x + 22.5), arena.bot.entity.position.z - (B.z + 0.5)) < 1 && !!arena.bot.blockAt(new Vec3(B.x + 50, B.y, B.z)) && !!arena.bot.blockAt(new Vec3(B.x - 6, B.y, B.z)), "the bot over the place, its chunks in", 30000);
  await ow(`forceload add ${B.x - 8} ${B.z - 8} ${B.x + 56} ${B.z + 8}`);
  await fill(b(-6, -4, -6), b(52, 10, 6), "stone");
  await fill(b(0, 0, 0), b(dx, dy, dz), "air");
  await ow(`kill @e[type=!player,distance=..64]`).catch(() => undefined);
  await cmd("time set midnight");
  await cmd("weather clear");
}

async function lowHealthAt(p: Vec3Like, health: number): Promise<void> {
  const bot = arena.bot;
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await ow(`tp {bot} ${p.x} ${p.y} ${p.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 1 && bot.entity.onGround, "the bot in its place", 10000);
  await eventually(() => bot.health >= 20, "full health", 8000);
  await cmd(`damage {bot} ${20 - health} minecraft:magic`);
  await eventually(() => bot.health <= health + 0.5, `health ${health}`, 5000);
}

describe("6w: crowds at hand below ground", () => {
  test("the flight that gets nowhere: three zombies at the front of a closed pocket 2 wide, the bot at its back at health 11, bare, cobblestone carried: alive after 30 s", { skip: !named("pocket") }, async (t) => {
    const outcomes: Fight[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await room(3, 6, 1);
      await kit([["stone_sword", 1], ["cobblestone", 32], ["cooked_beef", 8]]);
      await lowHealthAt({ x: B.x + 0.5, y: B.y, z: B.z + 0.5 }, 11);
      for (const [x, z] of [[2.5, 0.5], [3.5, 1.5], [3.5, 0.5]]) {
        const out = await ow(`summon minecraft:zombie ${B.x + x} ${B.y} ${B.z + z} {PersistenceRequired:1b,Tags:["d6w"],CanPickUpLoot:0b}`);
        assert.match(out, /Summoned/, out);
      }
      const o = await watchFight(30000);
      t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest health ${o.lowest}, ${o.hurts} hurts, loop held up to ${o.lagMs} ms, at ${o.at}; ${o.lines.join(" | ") || "no reflex"}`);
      outcomes.push(o);
      await ow(`kill @e[tag=d6w]`).catch(() => undefined);
    }
    t.diagnostic(`SUMMARY alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}`);
    for (const o of outcomes) assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
  });

  test("z1l-open B (57.5 min): full iron, a shield, a stone sword, health 11; two skeletons 8 off, a spider and a zombie at hand, in a dark hall: alive after 40 s", { skip: !named("crowd") }, async (t) => {
    const outcomes: Fight[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await room(12, 4, 8);
      await kit([["stone_sword", 1], ["cobblestone", 64], ["cooked_beef", 12]], ["golden_helmet", "iron_chestplate", "iron_leggings", "iron_boots", "shield"]);
      await lowHealthAt({ x: B.x + 2.5, y: B.y, z: B.z + 4.5 }, 11);
      const mobs: Array<[string, number, number]> = [["skeleton", 10.5, 2.5], ["skeleton", 10.5, 6.5], ["spider", 3.5, 4.5], ["zombie", 2.5, 3.2]];
      for (const [type, x, z] of mobs) {
        // bows1 (docs/phases/bows1.md): the skeletons with their bows (a /summon with NBT gives none: they struck at hand before).
        const out = await summonArmed(ow, `summon minecraft:${type} ${B.x + x} ${B.y} ${B.z + z} ${armed(type, `{PersistenceRequired:1b,Tags:["d6w"],CanPickUpLoot:0b}`)}`);
        assert.match(out, /Summoned/, out);
      }
      const o = await watchFight(40000);
      t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest health ${o.lowest}, ${o.hurts} hurts, loop held up to ${o.lagMs} ms, at ${o.at}; ${o.lines.join(" | ") || "no reflex"}`);
      outcomes.push(o);
      await ow(`kill @e[tag=d6w]`).catch(() => undefined);
    }
    t.diagnostic(`SUMMARY alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}`);
    for (const o of outcomes) assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
  });
});
