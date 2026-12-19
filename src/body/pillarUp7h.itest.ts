// Round 7h on the server: up a pillar out of the zombies' reach where there is no way out.
//  0. "reach" (a measure, PILLAR7H_MEASURE=1): how high a pillar must be for a zombie, a baby zombie and a husk at its
//     foot not to hit the bot on top (the bot still, the reflexes off), on the same floor and from a ledge one up; and
//     whether a block goes in under the feet with a zombie pressed against the bot.
//  1. "z1o-s1" (15.445 min, line 3d4a77a; 7d's test 4): a closed cave 3 high (a hall 25 long and a side passage), two
//     zombies at hand from two sides, the bot bare (stone sword, stone pickaxe, cobblestone) at health 8, food 15. On
//     the line before 7d it walled in where it stood (both sides held) and died in 4 s; with 7d it ran round the hall
//     and died in 15 to 26 s: the zombies follow it through a closed place. Now: away first, then up a pillar at the
//     end of the flight (the ceiling dug for it), the zombies fought from the top, down once they are dead.
//  2. "z1p-s1" (25.6 min, line 2ab50ea): a one-wide stair as the pathfinder digs it (each column 3 high), the bot on it
//     at health 11, two zombies coming down it from above, the first at hand; below the bot two more steps and the
//     stair's closed foot, above a small closed room. The line closes the passage toward them (a zombie in the cell).
//     Now: up a pillar of 3 (the step above is one higher), two blocks of the ceiling dug first.
//  3. "low ceiling": the hall of 1 two high: two cells to dig for a pillar of 2.
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { walledCells, watchHealthLoss } from "./breakOff";
import { pillar } from "./pillar";
import { placedBlocks } from "./placed";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("PillarBot");
  watchHealthLoss(arena.bot);
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await nextRep();
});

const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));

/** The reflexes off, the respawn waited for, the arena as at a test's start, the client's entities forgotten (7d's nextRep). */
async function nextRep(): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await arena.reset();
  walledCells(arena.bot).length = 0;
  placedBlocks(arena.bot).length = 0;
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
}

type Cell = [number, number, number];
type Box = [Cell, Cell];
async function fillAll(boxes: Box[], block: string): Promise<void> {
  for (const [lo, hi] of boxes) await h.fill(arena.at(...lo), arena.at(...hi), block);
}
async function light(cells: Cell[]): Promise<void> {
  for (const c of cells) {
    const p = arena.at(...c);
    await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
  }
}
async function tpTo(x: number, y: number, z: number): Promise<void> {
  const o = arena.origin;
  await h.run(`tp ${arena.bot.username} ${o.x + x} ${o.y + y} ${o.z + z}`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (o.x + x)) < 0.3 && Math.abs(arena.bot.entity.position.z - (o.z + z)) < 0.3 && Math.abs(arena.bot.entity.position.y - (o.y + y)) < 0.6, "the bot in its place", 8000);
}
async function summon(type: string, x: number, y: number, z: number, data = ""): Promise<void> {
  const o = arena.origin;
  const out = await summonArmed(h.run, `summon minecraft:${type} ${o.x + x} ${o.y + y} ${o.z + z} {PersistenceRequired:1b,CanPickUpLoot:0b${data}}`);
  assert.match(out, /Summoned/, out);
}
/** What a bot underground carries: z1o-s1 had a stone sword, a stone pickaxe and 58 cobblestone; z1p-s1 three stone pickaxes and 199. */
async function gear(): Promise<void> {
  for (const [item, n] of [["stone_sword", 1], ["stone_pickaxe", 1], ["cobblestone", 64], ["cooked_beef", 8]] as Array<[string, number]>) await h.give(item, n);
}
/** The hunger bar to 15 or less (no regeneration meanwhile), as 6x's hungry. */
async function hungry(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => arena.bot.food <= 15, "food down", 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
}
async function magicHealthTo(to: number): Promise<void> {
  await eventually(() => arena.bot.health >= 20, "full health", 8000);
  await arena.cmd(`damage {bot} ${20 - to} minecraft:magic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`, 5000);
}

interface Fight {
  alive: boolean;
  lowest: number;
  lines: string[];
  started: string[];
  at: { x: number; y: number; z: number };
  /** The highest the feet stood above where they began. */
  rose: number;
  track: string[];
  /** Each hurt: when, the health, where the bot and the zombies were. */
  hurts: string[];
  /** The pillar's own lines (pillarUp.ts's "pillar" event; none on the line). */
  pillar: string[];
}

/** The reflexes on for `ms` or until a death: alive, the lowest health, the reactions, where it ended, a track. */
async function watchFight(ms: number): Promise<Fight> {
  const bot = arena.bot;
  const o = arena.origin;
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
  const track: string[] = [];
  const startY = bot.entity.position.y;
  let rose = 0;
  const t0 = Date.now();
  let lastTrack = -1;
  const hurts: string[] = [];
  let lastHealth = bot.health;
  const rel = (p: { x: number; y: number; z: number }): string => `(${(p.x - o.x).toFixed(1)},${(p.y - o.y).toFixed(1)},${(p.z - o.z).toFixed(1)})`;
  const onHealth = (): void => {
    if (bot.health < lastHealth - 0.01 && hurts.length < 24) {
      const mobs = Object.values(bot.entities).filter((e) => e !== bot.entity && e.name === "zombie" && e.position).map((e) => rel(e.position)).join(" ");
      hurts.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${lastHealth.toFixed(1)}->${bot.health.toFixed(1)} at ${rel(bot.entity.position)} zombies ${mobs}`);
    }
    lastHealth = bot.health;
  };
  bot.on("health", onHealth);
  const pillar: string[] = [];
  const onPillar = (what: string): void => {
    pillar.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${what}`);
  };
  bot.on("pillar" as never, onPillar as never);
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      rose = Math.max(rose, bot.entity.position.y - startY);
      const p = bot.entity.position;
      const second = Math.floor((Date.now() - t0) / 1000);
      if (track.length < 60 && second !== lastTrack) {
        lastTrack = second;
        track.push(`${second}s (${(p.x - o.x).toFixed(1)},${(p.y - o.y).toFixed(1)},${(p.z - o.z).toFixed(1)}) h${Math.round(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
      }
      await sleep(100);
    }
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("pillar" as never, onPillar as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const p = bot.entity.position;
  return { alive: !died, lowest: died ? 0 : Math.round(lowest * 10) / 10, lines: reflexLines(cursor), started, at: { x: p.x - o.x, y: p.y - o.y, z: p.z - o.z }, rose: Math.round(rose * 10) / 10, track, hurts, pillar };
}

/**
 * The closed cave of z1o-s1's kind (7d's closedCave): a hall 25 long, 3 wide (x -12 to 12, z -1 to 1) and `high` high,
 * a passage north from its west part (x -10, z -11 to -2), under rock: fewer than 300 cells, room to get 14 from what is
 * at hand. The bot at (-4.5, 0, 0.5). Lit.
 */
async function closedCave(high = 3): Promise<void> {
  await tpTo(-4.5, 0, 0.5);
  await fillAll(
    [
      [[-12, 0, -12], [12, 8, -2]],
      [[-12, 0, 2], [12, 8, 12]],
      [[-12, high, -1], [12, 8, 1]]
    ],
    "stone"
  );
  await h.fill(arena.at(-10, 0, -11), arena.at(-10, high - 1, -2), "air");
  await light([[-8, high - 1, -1], [8, high - 1, 1], [0, high - 1, -1], [-10, high - 1, -6]]);
  await eventually(() => h.nameAt(arena.at(-10, 0, -6)) === "air" && h.nameAt(arena.at(0, high, 0)) === "stone", "the cave at the client", 8000);
}

/**
 * z1p-s1's kind: rock all round, a one-wide stair rising east along z 0, as the pathfinder digs one up (each column
 * cut 3 high from its step: x -6 to 0, the feet at x + 6, so x -6 is the stair's foot at 0 and x 0 its top at 6), the
 * foot closed, and at the top a small closed room (x 1 to 5, z -1 to 1, the floor at 6, 3 high) the zombies come
 * from. The bot on the step at x -4 (the feet at 2). Lit.
 */
async function stairPassage(): Promise<void> {
  await fillAll([[[-12, 0, -12], [12, 8, 12]]], "stone");
  for (let x = -6; x <= 0; x++) await h.fill(arena.at(x, x + 6, 0), arena.at(x, Math.min(8, x + 8), 0), "air");
  await h.fill(arena.at(1, 6, -1), arena.at(5, 8, 1), "air");
  await light([[4, 8, -1], [4, 8, 1], [-2, 6, 0]]);
  await eventually(() => h.nameAt(arena.at(-4, 3, 0)) === "air" && h.nameAt(arena.at(-4, 5, 0)) === "stone" && h.nameAt(arena.at(3, 7, 0)) === "air", "the stair at the client", 8000);
  await tpTo(-3.5, 2, 0.5);
}

const REPS = Number(process.env.PILLAR7H_REPS ?? 3);
const MEASURE = process.env.PILLAR7H_MEASURE === "1";
const ONLY = (process.env.PILLAR7H_ONLY ?? "").split(",").filter(Boolean);
const wanted = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);

/** One test's reps: the place built, the bot geared and hurt, the zombies summoned, the reflexes on for `ms`. */
async function reps(t: { diagnostic(s: string): void }, label: string, setUp: () => Promise<void>, ms = 30000): Promise<Fight[]> {
  const outcomes: Fight[] = [];
  for (let rep = 0; rep < REPS; rep++) {
    if (rep > 0) await nextRep();
    await setUp();
    const o = await watchFight(ms);
    t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest ${o.lowest}, rose ${o.rose}, at (${o.at.x.toFixed(1)}, ${o.at.y.toFixed(1)}, ${o.at.z.toFixed(1)}); started ${JSON.stringify(o.started.slice(0, 6))}`);
    t.diagnostic(`rep ${rep + 1} lines: ${o.lines.map((l) => l.slice(0, 400)).join(" | ") || "no reflex"}`);
    t.diagnostic(`rep ${rep + 1} track: ${o.track.join("; ")}`);
    t.diagnostic(`rep ${rep + 1} hurts: ${o.hurts.join("; ") || "none"}`);
    t.diagnostic(`rep ${rep + 1} pillar: ${o.pillar.join(" | ") || "none"}`);
    outcomes.push(o);
  }
  t.diagnostic(`SUMMARY ${label} alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}, rose ${outcomes.map((o) => o.rose).join(", ")}`);
  return outcomes;
}

describe("up a pillar out of the zombies' reach where there is no way out (7h)", () => {
  test("z1o-s1's kind: a closed cave 3 high, two zombies at hand from two sides (north and east), health 8, bare: alive after 30 s", { skip: !wanted("z1o") }, async (t) => {
    const outcomes = await reps(t, "z1o", async () => {
      await closedCave(3);
      await gear();
      await hungry();
      await magicHealthTo(8);
      for (const [x, z] of [[-4.5, -0.6], [-3.4, 0.5]] as Array<[number, number]>) await summon("zombie", x, 0, z);
    });
    for (const o of outcomes) assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
  });

  test("z1p-s1's kind: a one-wide stair, two zombies coming down it from above, the first at hand, health 11, bare: alive after 30 s", { skip: !wanted("z1p") }, async (t) => {
    const outcomes = await reps(t, "z1p", async () => {
      await stairPassage();
      await gear();
      await hungry();
      await magicHealthTo(11);
      await summon("zombie", -2.6, 3, 0.5);
      await summon("zombie", -0.5, 5, 0.5);
    });
    for (const o of outcomes) assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
  });

  test("a low ceiling: the closed cave of z1o-s1's kind 2 high, two zombies at hand from two sides, health 8, bare: alive after 30 s", { skip: !wanted("low") }, async (t) => {
    const outcomes = await reps(t, "low", async () => {
      await closedCave(2);
      await gear();
      await hungry();
      await magicHealthTo(8);
      for (const [x, z] of [[-4.5, -0.6], [-3.4, 0.5]] as Array<[number, number]>) await summon("zombie", x, 0, z);
    });
    for (const o of outcomes) assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
  });
});

// ---- 0. The measure ----

/** A stone roof over the arena (no sun on the mobs) and light under it, so that nothing spawns. */
async function roofed(): Promise<void> {
  await h.fill(arena.at(-12, 8, -12), arena.at(12, 8, 12), "stone");
  await light([[-6, 7, -6], [6, 7, -6], [-6, 7, 6], [6, 7, 6], [0, 7, 0]]);
  await eventually(() => h.nameAt(arena.at(0, 8, 0)) === "stone", "the roof at the client", 8000);
}

interface Reach {
  hits: number;
  /** The mob's highest feet above the floor it began on, and its nearest centre to the pillar's axis (as the client saw it). */
  topY: number;
  nearest: number;
}

/** The bot on a pillar `height` high (still, the reflexes off) with one mob at its foot for `ms`: the hits on it. */
async function reachRun(type: string, data: string, height: number, ledge: boolean, ms = 12000): Promise<Reach> {
  const bot = arena.bot;
  const o = arena.origin;
  await roofed();
  await h.fill(arena.at(0, 0, 0), arena.at(0, height - 1, 0), "cobblestone");
  if (ledge) await h.fill(arena.at(1, 0, -1), arena.at(1, 0, 1), "stone");
  await tpTo(0.5, height, 0.5);
  const floor = ledge ? 1 : 0;
  await summon(type, ledge ? 1.5 : 2.5, floor, 0.5, data);
  let hits = 0;
  let last = bot.health;
  const onHealth = (): void => {
    if (bot.health < last - 0.01) hits += 1;
    last = bot.health;
  };
  bot.on("health", onHealth);
  let topY = 0;
  let nearest = Infinity;
  const t0 = Date.now();
  try {
    while (Date.now() - t0 < ms && bot.health > 0) {
      for (const e of Object.values(bot.entities)) {
        if (e === bot.entity || e.name !== type || !e.position) continue;
        topY = Math.max(topY, e.position.y - o.y - floor);
        nearest = Math.min(nearest, Math.hypot(e.position.x - (o.x + 0.5), e.position.z - (o.z + 0.5)));
      }
      if (bot.health <= 10) await arena.cmd("effect give {bot} minecraft:instant_health 1 1 true");
      await sleep(50);
    }
  } finally {
    bot.removeListener("health", onHealth);
  }
  return { hits, topY: Math.round(topY * 100) / 100, nearest: Math.round(nearest * 100) / 100 };
}

describe("the reach up a pillar, measured (7h)", { skip: !MEASURE }, () => {
  test("a zombie, a baby zombie and a husk at the foot of a pillar 1, 2 and 3 high, and a zombie on a ledge one up beside one 2 and 3 high: the hits on the bot on top in 12 s", async (t) => {
    const rows: string[] = [];
    const kinds: Array<[string, string, string]> = [
      ["zombie", "", "zombie"],
      ["zombie", ",IsBaby:1b", "baby zombie"],
      ["husk", "", "husk"]
    ];
    for (const [type, data, label] of kinds) {
      for (const height of [1, 2, 3]) {
        await nextRep();
        const r = await reachRun(type, data, height, false);
        rows.push(`${label} on the floor, pillar ${height}: ${r.hits} hits, its feet up to ${r.topY}, its centre ${r.nearest} from the pillar's axis`);
        console.log(`MEASURE ${rows[rows.length - 1]}`);
      }
    }
    for (const height of [2, 3]) {
      await nextRep();
      const r = await reachRun("zombie", "", height, true);
      rows.push(`zombie on a ledge 1 up, pillar ${height}: ${r.hits} hits, its feet up to ${r.topY} over the ledge, its centre ${r.nearest} from the pillar's axis`);
      console.log(`MEASURE ${rows[rows.length - 1]}`);
    }
    for (const row of rows) t.diagnostic(row);
  });

  test("mc.pillar(2) with a zombie pressed against the bot (its centre 0.6 to 0.9 off), and the same right after a blow of the sword: does the block go in under the feet?", async (t) => {
    const bot = arena.bot;
    const o = arena.origin;
    const rows: string[] = [];
    for (const swat of [false, true]) {
      for (let rep = 0; rep < 3; rep++) {
        await nextRep();
        await roofed();
        await h.give("cobblestone", 16);
        await h.give("stone_sword", 1);
        await arena.cmd("effect give {bot} minecraft:resistance 30 4 true");
        await summon("zombie", 1.3, 0, 0.5);
        await eventually(() => Object.values(bot.entities).some((e) => e.name === "zombie" && Math.hypot(e.position.x - bot.entity.position.x, e.position.z - bot.entity.position.z) < 1.0), "the zombie pressed against the bot", 8000).catch(() => undefined);
        await sleep(600);
        const zombie = Object.values(bot.entities).find((e) => e.name === "zombie");
        const off = zombie ? Math.hypot(zombie.position.x - bot.entity.position.x, zombie.position.z - bot.entity.position.z) : NaN;
        if (swat && zombie) {
          const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
          if (sword) await bot.equip(sword, "hand");
          await bot.lookAt(zombie.position.offset(0, 1.5, 0), true);
          bot.attack(zombie);
          await sleep(100);
        }
        const t0 = Date.now();
        const outcome = await pillar(arena.body.context(AbortSignal.timeout(12000)), 2).then(
          (r) => `up ${r.placed}`,
          (error: unknown) => `failed: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`
        );
        const feet = bot.entity.position.y - o.y;
        rows.push(`${swat ? "after a blow" : "pressed"}, rep ${rep + 1}: the zombie ${off.toFixed(2)} off; ${outcome} in ${((Date.now() - t0) / 1000).toFixed(1)} s, the feet at ${feet.toFixed(2)}`);
        console.log(`MEASURE ${rows[rows.length - 1]}`);
      }
    }
    for (const row of rows) t.diagnostic(row);
  });
});
