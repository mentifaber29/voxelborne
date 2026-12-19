// Round 7d on the server: the break-off's walls where they cannot go up, and its "no way out" where there is one.
//  1. "pillar" (z1n-s5, 10.6 min, dead at 10.9): the bot on its own 1-wide pillar standing in a deep pool in a cave,
//     bare with a stone sword, cobblestone, health 12 and food 15; four zombies at hand from the trench east of it (one
//     lower, as the death's zombies in the water beside its pillar). The line's search takes no water for a way and saw
//     a pocket (the death: "a pocket of 1 cells shut in all round") and walled in where the walls could not close: the
//     three sides over the pool with nothing to place against, the trench's held by the zombies (the death: "0 blocks
//     placed, 8 cells left open", four blows, 11.7 to 1.7). Now the pool is the way (walls.ts wayOutCells), taken
//     (leaveByWater). LEDGE7D_REPS its reps (default 3).
//  2. "in the air" (z1n-s8 at 15.56: a break-off begun in a fall of 6 out of the model's goTo, "0 blocks placed, 8 cells
//     left open"; z1m-s6: down a step from y 23 to 22 in its walls, no block placed): bunker() called while the bot
//     falls 5 onto the flat floor. The line walls round the cell in the air; now round the cell it lands in.
//  4. "two at hand" (z1o-s1 at 15.445, line 3d4a77a: "health 8/20 with zombie 0.7 blocks away, no way out through the
//     terrain (a pocket of 189 cells shut in all round): walled in", a zombie at the north and one at the east, four blows
//     in 2.8 s, dead): the same closed cave as 3, health 8, bare, two zombies at hand from two sides. The line walls in
//     (a pocket) with both sides held, both strike; now the cave has room (no pocket) and two held sides are no walls
//     (planWalls: at most one held), and the flight goes. TWO7D_REPS its reps (default 3).
//  3. "lush room" (z1n-s8 at 13.18 and 14.53: "a pocket of 182 cells shut in all round" in a lush cave, a skeleton
//     7.5 off, walled in at health 7): a closed cave 25 long with a side passage, a skeleton with a bow 7.5 off, the bot
//     at health 7, bare: the line walls in (a closed place of fewer than 300 cells); now a cave with room to get 14
//     from it is no pocket, and the shooter's rules go (cover in the passage).
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells, watchHealthLoss } from "./breakOff";
import { placedBlocks } from "./placed";
import { bunker } from "./reflexes";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("WallsBot");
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

/** The reflexes off, the respawn waited for, the arena as at a test's start, the client's entities forgotten (6x's nextRep). */
async function nextRep(): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await arena.reset();
  walledCells(arena.bot).length = 0;
  placedBlocks(arena.bot).length = 0;
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
}

type Box = [[number, number, number], [number, number, number]];
async function fillAll(boxes: Box[], block: string): Promise<void> {
  for (const [lo, hi] of boxes) await h.fill(arena.at(...lo), arena.at(...hi), block);
}
async function light(cells: Array<[number, number, number]>): Promise<void> {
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
async function gear(): Promise<void> {
  for (const [item, n] of [["stone_sword", 1], ["cobblestone", 64], ["cooked_beef", 8]] as Array<[string, number]>) await h.give(item, n);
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
function cobbleIn(lo: [number, number, number], hi: [number, number, number]): number {
  let n = 0;
  for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) if (h.nameAt(arena.at(x, y, z)) === "cobblestone") n += 1;
  return n;
}

interface Fight {
  alive: boolean;
  lowest: number;
  lines: string[];
  started: string[];
  at: { x: number; y: number; z: number };
  track: string[];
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
  const t0 = Date.now();
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      const p = bot.entity.position;
      if (track.length < 60 && (Date.now() - t0) % 1000 < 110) track.push(`${((Date.now() - t0) / 1000).toFixed(0)}s (${(p.x - o.x).toFixed(1)},${(p.y - o.y).toFixed(1)},${(p.z - o.z).toFixed(1)}) h${Math.round(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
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
  return { alive: !died, lowest: died ? 0 : Math.round(lowest * 10) / 10, lines: reflexLines(cursor), started, at: { x: p.x - o.x, y: p.y - o.y, z: p.z - o.z }, track };
}

const REPS = Number(process.env.LEDGE7D_REPS ?? 3);

/**
 * The cave of z1n-s5's kind, in the arena (relative to the origin; the arena's floor at -1, its barrier roof at 9): rock
 * to 8 but the cave (x -11 to 1, z -3 to 3, y 0 to 7), under a rock roof at 8 (no sun on the zombies, the day's rules
 * underground as in the death). In it: the bot's own pillar of dirt (x 0, z 0, 5 high: the feet at 5, the head at 6,
 * two under the roof), standing in a pool 4 deep (water y 0 to 3, x -10 to 0, z -3 to 3) that lies round it on three
 * sides (west, north, south: the death's waterfall round its pillar); a beach at the pool's west end (x -11, its floor
 * at 2: the pool's level); and east of the pillar the trench the zombies stand in (x 1, z -1 to 1, the feet at 4, one
 * under the bot's, as the death's zombies in the water beside it), closed but toward the pillar. Lit, so that nothing
 * spawns.
 */
async function pillarCave(): Promise<void> {
  // The bot out of the way of the rock first: on the beach.
  await fillAll(
    [
      [[-12, 0, -12], [12, 8, -4]],
      [[-12, 0, 4], [12, 8, 12]],
      [[-12, 0, -3], [-12, 8, 3]],
      [[2, 0, -3], [12, 8, 3]],
      [[-11, 8, -3], [1, 8, 3]],
      [[-11, 0, -3], [-11, 2, 3]]
    ],
    "stone"
  );
  await tpTo(-10.5, 3, 0.5);
  await h.fill(arena.at(-10, 0, -3), arena.at(0, 3, 3), "water");
  await fillAll(
    [
      [[1, 0, -3], [1, 7, -2]],
      [[1, 0, 2], [1, 7, 3]],
      [[1, 0, -1], [1, 3, 1]]
    ],
    "stone"
  );
  await h.fill(arena.at(0, 0, 0), arena.at(0, 4, 0), "dirt");
  await light([[-5, 7, -3], [-5, 7, 3], [-9, 7, 0], [-3, 7, -3], [-3, 7, 3]]);
  await eventually(() => h.nameAt(arena.at(0, 4, 0)) === "dirt" && h.nameAt(arena.at(-5, 2, 0)) === "water" && h.nameAt(arena.at(1, 3, 0)) === "stone", "the cave at the client", 8000);
  await tpTo(0.5, 5, 0.5);
}

describe("the walls where they cannot go up, and the water a way (7d)", () => {
  test("z1n-s5's kind: on its own pillar in a pool, four zombies at hand from the trench beside it, health 12, bare: no walls; out by the water, alive", async (t) => {
    const outcomes: Array<Fight & { placed: number }> = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      await pillarCave();
      await gear();
      await hungry();
      await magicHealthTo(12);
      for (const [x, y, z] of [[1.5, 4, 0.5], [1.5, 4, -0.5], [1.5, 4, 1.5], [1.5, 4, 0.5]] as Array<[number, number, number]>) await summon("zombie", x, y, z);
      const o = await watchFight(30000);
      const placed = cobbleIn([-11, 0, -3], [1, 7, 3]);
      t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest ${o.lowest}, at (${o.at.x.toFixed(1)}, ${o.at.y.toFixed(1)}, ${o.at.z.toFixed(1)}), ${placed} cobblestone in the cave; started ${JSON.stringify(o.started.slice(0, 5))}`);
      t.diagnostic(`rep ${rep + 1} lines: ${o.lines.map((l) => l.slice(0, 300)).join(" | ") || "no reflex"}`);
      t.diagnostic(`rep ${rep + 1} track: ${o.track.join("; ")}`);
      outcomes.push({ ...o, placed });
    }
    t.diagnostic(`SUMMARY pillar alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}, walls ${outcomes.map((o) => o.placed).join(", ")}`);
    for (const o of outcomes) {
      assert.ok(!o.started.some((s) => s.startsWith("break_off") && /walled in/.test(s)), `no walls that cannot close: ${JSON.stringify(o.started)}`);
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
    }
  });

  test("z1n-s8's and z1m-s6's kind: bunker() begun while the bot falls 5 onto the floor: the walls round the cell it lands in, all 8", async () => {
    const bot = arena.bot;
    await h.give("cobblestone", 32);
    await tpTo(0.5, 5, 0.5);
    // Let go: the bot falls, and the walls are begun at once, as a reflex takes over from a program's walk.
    await eventually(() => bot.entity.position.y - arena.origin.y < 4.9, "falling", 3000);
    const text = await bunker(arena.body.context(AbortSignal.timeout(30000)), { wallsFirst: true }).catch((error: unknown) => `ended: ${error instanceof Error ? error.message : String(error)}`);
    const feet = bot.entity.position.floored().minus(new Vec3(arena.origin.x, arena.origin.y, arena.origin.z));
    const round = cobbleIn([-1, 0, -1], [1, 1, 1]);
    console.log(`IN THE AIR feet ${feet}; ${round} cobblestone round the floor cell; ${text}`);
    assert.equal(feet.y, 0, "on the floor");
    assert.ok(round >= 8, `the walls round the cell it landed in: ${round} (${text})`);
  });

  test("z1n-s8's kind: a closed cave with room (25 long and a side passage), a skeleton 7.5 off, health 7, bare: not walled in as a pocket; out of its sight, alive", async (t) => {
    await closedCave();
    await gear();
    await magicHealthTo(7);
    await summon("skeleton", 3.5, 0, 0.5, ',equipment:{mainhand:{id:"minecraft:bow",count:1}}');
    const o = await watchFight(25000);
    const placed = cobbleIn([-12, 0, -11], [12, 2, 1]);
    t.diagnostic(`LUSH ${o.alive ? "alive" : "DEAD"}, lowest ${o.lowest}, at (${o.at.x.toFixed(1)}, ${o.at.y.toFixed(1)}, ${o.at.z.toFixed(1)}), ${placed} cobblestone; started ${JSON.stringify(o.started.slice(0, 5))}`);
    t.diagnostic(`LUSH lines: ${o.lines.map((l) => l.slice(0, 300)).join(" | ") || "no reflex"}`);
    t.diagnostic(`LUSH track: ${o.track.join("; ")}`);
    assert.ok(!o.started.some((s) => /a pocket of \d+ cells shut in all round/.test(s)), `no pocket where there is room: ${JSON.stringify(o.started)}`);
    assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
  });

  test("z1o-s1's kind: the same closed cave, two zombies at hand from two sides (north and east), health 8, bare: no walls with both sides held; away, alive", async (t) => {
    const outcomes: Fight[] = [];
    for (let rep = 0; rep < TWO_REPS; rep++) {
      if (rep > 0) await nextRep();
      await closedCave();
      await gear();
      await hungry();
      await magicHealthTo(8);
      for (const [x, z] of [[-4.5, -0.6], [-3.4, 0.5]] as Array<[number, number]>) await summon("zombie", x, 0, z);
      const o = await watchFight(30000);
      t.diagnostic(`rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"}, lowest ${o.lowest}, at (${o.at.x.toFixed(1)}, ${o.at.y.toFixed(1)}, ${o.at.z.toFixed(1)}); started ${JSON.stringify(o.started.slice(0, 5))}`);
      t.diagnostic(`rep ${rep + 1} lines: ${o.lines.map((l) => l.slice(0, 300)).join(" | ") || "no reflex"}`);
      t.diagnostic(`rep ${rep + 1} track: ${o.track.join("; ")}`);
      outcomes.push(o);
    }
    t.diagnostic(`SUMMARY two alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}`);
    for (const o of outcomes) {
      assert.ok(!/^break_off: .*: walled in$/.test(o.started[0] ?? ""), `first no walls with both sides held: ${JSON.stringify(o.started)}`);
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
    }
  });
});

const TWO_REPS = Number(process.env.TWO7D_REPS ?? 3);

/**
 * z1n-s8's and z1o-s1's kind of place: a closed cave under rock, a hall 25 long, 3 wide, 3 high (x -12 to 12, z -1 to
 * 1) and a passage north from its west part (x -10, z -11 to -2): fewer than 300 cells (the line's pocket), room to get
 * 14 from what is at hand. The bot at (-4.5, 0, 0.5). Lit.
 */
async function closedCave(): Promise<void> {
  await tpTo(-4.5, 0, 0.5);
  await fillAll(
    [
      [[-12, 0, -12], [12, 8, -2]],
      [[-12, 0, 2], [12, 8, 12]],
      [[-12, 3, -1], [12, 8, 1]]
    ],
    "stone"
  );
  await h.fill(arena.at(-10, 0, -11), arena.at(-10, 2, -2), "air");
  await light([[-8, 2, -1], [8, 2, 1], [0, 2, -1], [-10, 2, -6]]);
  await eventually(() => h.nameAt(arena.at(-10, 0, -6)) === "air" && h.nameAt(arena.at(0, 3, 0)) === "stone", "the cave at the client", 8000);
}
