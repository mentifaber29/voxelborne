// Server tests of round 7l (docs/phases/7l.md): the two deaths on the line d4fbf34, each built in a dark cave in the
// arena (stone to 4 over the floor, a hall 5 by 5 and 3 high round the bot, four passages 3 wide off it, no light: the
// spiders hunt there; natural spawning off, set back after).
//  1. "creepers" (z1s-s6, 43.4 min, y 2): three creepers one after another, the bot with a shield in the off hand, a
//     stone and a wooden sword, health 12 and food 17 (no regeneration). On the line the creeper reaction met one
//     creeper at a time: a second one walked up and fused while the first was met, unseen by the reaction, and its
//     blast came 0.3 s after the first one's, too late for the shield. Built as the death's last 2 s: a closed chamber
//     7 by 7 (no straight run out: the shield), a creeper 2.5 off, and each next one summoned 2 off the bot on the far
//     side the moment the one before begins to fuse. "walkup" (only when named): the same kit in the cross of
//     passages, three creepers walking up from the east, the west and the north 1.5 s apart (on the line 0 of 4 hurt
//     once the setup's own hurt was 3 s old: a check that the round does not make it worse).
//  2. "spider" (z1s-s1, 40.4 min, y -44): a spider in the east passage (provoked: after the bot whatever the light,
//     as the death's was), the bot at health 8 with food 16 and nothing
//     to eat but rotten flesh, a diamond sword and a shield; a creeper from the north 4 s later. On the line the
//     low-health flight ran from the one spider, which follows a flight and bit the bot from 8 to 0 meanwhile.
//  3. "late" (a measure, only when CREEPERS7L names it): a lit creeper 0.8 off with a fuse of 8 ticks, the bot at
//     full health with a stone sword and a shield, answered at once by raw client calls (nothing of the body's):
//     the shield alone, a hit then the shield, a hit then a step back, a step back with the shield, a hit then the
//     sprint away (with a jump or not), the sprint's jump away alone. What each loses (CREEPERS7L_FUSE the fuse).
//  4. "bare" (a measure, only when named; the coordinator's z1t-s5 on de4fbd6): a lit creeper 2.5 off on a shore, no
//     shield, holding nothing, no straight way out (a pool 2 deep east, stone west and south): standing, the sprint
//     north past it, into the pool, a hit then the sprint south, a hit then the pool, and the body's own answer.
// The file imports nothing of round 7l, so the same file runs on the line (a frozen copy with this file copied in).
// CREEPERS7L (a comma list of creepers, walkup, spider, late, bare; default creepers and spider), CREEPERS7L_REPS the reps (default 4),
// CREEPERS7L_EXPECT=after adds the round's assertions.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> 7l -- npx tsx --test --test-concurrency=1 src/body/creepers7l.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ONLY = (process.env.CREEPERS7L ?? "creepers,spider").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.CREEPERS7L_REPS ?? 4);
const expectAfter = (process.env.CREEPERS7L_EXPECT ?? "").trim() === "after";

before(async () => {
  arena = await openArena("Creepers7lBot");
  await arena.cmd("difficulty easy");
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
});

const living = (name: string): Entity[] => Object.values(arena.bot.entities).filter((e) => e.name === name && (e as { health?: number }).health !== 0 && e.isValid !== false);
const rel = (p: { x: number; y: number; z: number }): string => `(${(p.x - arena.origin.x).toFixed(1)},${(p.y - arena.origin.y).toFixed(1)},${(p.z - arena.origin.z).toFixed(1)})`;

/**
 * The cave: the arena stone from the floor to 4 over it, a hall x -2..2, z -2..2 and passages 3 wide and 3 high to
 * the east (x 3..11), the west (x -11..-3), the north (z -11..-3) and the south (z 3..11). No light.
 */
async function cave(): Promise<void> {
  await h.fill(arena.at(-12, 0, -12), arena.at(12, 4, 12), "stone");
  await h.fill(arena.at(-2, 0, -2), arena.at(2, 2, 2), "air");
  await h.fill(arena.at(3, 0, -1), arena.at(11, 2, 1), "air");
  await h.fill(arena.at(-11, 0, -1), arena.at(-3, 2, 1), "air");
  await h.fill(arena.at(-1, 0, -11), arena.at(1, 2, -3), "air");
  await h.fill(arena.at(-1, 0, 3), arena.at(1, 2, 11), "air");
  await eventually(() => h.nameAt(arena.at(0, 3, 0)) === "stone" && h.nameAt(arena.at(10, 1, 0)) === "air" && h.nameAt(arena.at(0, 1, -10)) === "air" && h.nameAt(arena.at(5, 1, 5)) === "stone", "the cave at the client", 8000);
}

/** The chamber: the arena stone from the floor to 4 over it, a room 7 by 7 and 3 high round the bot (x, z -3..3), closed: no straight run gets out of a creeper's reach from its middle. */
async function chamber(): Promise<void> {
  await h.fill(arena.at(-12, 0, -12), arena.at(12, 4, 12), "stone");
  await h.fill(arena.at(-3, 0, -3), arena.at(3, 2, 3), "air");
  await eventually(() => h.nameAt(arena.at(0, 3, 0)) === "stone" && h.nameAt(arena.at(3, 1, 3)) === "air" && h.nameAt(arena.at(4, 1, 0)) === "stone", "the chamber at the client", 8000);
}

/**
 * The chain (z1s-s6's last 2 s): each next creeper summoned 2 off the bot the moment the one before begins to fuse
 * (its metadata 16 at the client), on the side away from the creepers there (of the free cells round the bot, the
 * one farthest from them): it walks up and fuses while the one before is met. Up to `count` in all.
 */
function chain(count: number): () => Promise<void> {
  const seen = new Set<number>();
  let summoned = 1;
  return async () => {
    const bot = arena.bot;
    if (summoned >= count) return;
    const creepers = Object.values(bot.entities).filter((e) => e.name === "creeper" && e.position && e.isValid !== false);
    const fused = creepers.find((e) => !seen.has(e.id) && ((e.metadata as unknown[] | undefined)?.[16] === 1 || (e.metadata as unknown[] | undefined)?.[18] === true));
    if (!fused) return;
    seen.add(fused.id);
    const me = bot.entity.position;
    const y = Math.floor(me.y + 0.01);
    let best: { x: number; z: number; d: number } | null = null;
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8;
      const x = me.x + Math.cos(a) * 2;
      const z = me.z + Math.sin(a) * 2;
      const at = (dy: number): string | undefined => bot.blockAt(new Vec3(Math.floor(x), y + dy, Math.floor(z)))?.name;
      if (at(0) !== "air" || at(1) !== "air" || at(-1) === "air") continue;
      const d = Math.min(...creepers.map((c) => Math.hypot(c.position.x - x, c.position.z - z)));
      if (!best || d > best.d) best = { x, z, d };
    }
    if (!best) return;
    summoned += 1;
    await h.run(`summon minecraft:creeper ${best.x.toFixed(2)} ${y} ${best.z.toFixed(2)} {PersistenceRequired:1b}`);
  };
}

/** The hunger bar down to `food` or a little less (no regeneration from below 18), then the health to `health`. */
async function vitals(health: number, food: number): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => arena.bot.food <= food, `food ${food}`, 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  for (let i = 0; i < 6 && arena.bot.health > health + 0.5; i++) {
    await arena.cmd(`damage {bot} ${Math.max(1, Math.round(arena.bot.health - health))} minecraft:generic`);
    await sleep(300);
  }
  await eventually(() => arena.bot.health <= health + 0.5, `health ${health}`);
}

/** A shield in the off hand and `items` in the inventory. */
async function kit(items: Array<[string, number]>): Promise<void> {
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of items) await h.give(item, n);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield in the off hand");
}

const summon = (type: string, x: number, z: number, nbt = "PersistenceRequired:1b"): Promise<string> => {
  const p = arena.at(x, 0, z);
  return summonArmed(h.run, `summon minecraft:${type} ${p.x + 0.5} ${p.y} ${p.z + 0.5} {${nbt}}`);
};

interface Rep {
  rep: number;
  died: boolean;
  /** The most lost at once (a blast through the shield takes 8 or more on easy). */
  worst: number;
  by: string;
  lowest: number;
  end: number;
  blasts: number;
  started: string[];
  lines: string[];
  creeperWatch: string[];
  hurts: string[];
  track: string[];
  left: string;
}

/**
 * The reflexes on, `mobs` summoned at their times (ms from the start), until `ms` are up, the bot dies or `done`:
 * the reactions started, the creeper reaction's notes, every hurt, the health's lowest, the track.
 */
async function withMobs(rep: number, ms: number, mobs: Array<{ at: number; type: string; x: number; z: number; provoke?: boolean }>, done: () => boolean, step?: () => Promise<void>): Promise<Rep> {
  const bot = arena.bot;
  const started: string[] = [];
  const creeperWatch: string[] = [];
  const hurts: string[] = [];
  const track: string[] = [];
  const t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${sec()} ${data.name}: ${data.why}`);
  };
  const onWatch = (data: Record<string, unknown>): void => {
    creeperWatch.push(`${sec()} ${JSON.stringify(data)}`);
  };
  let died = false;
  let by = "";
  const onDeath = (): void => {
    died = true;
  };
  const onChat = (msg: { toString(): string }): void => {
    const s = msg.toString();
    if (s.includes(bot.username) && /slain|blown|died|killed/.test(s)) by = s;
  };
  let lowest = bot.health;
  let last = bot.health;
  let worst = 0;
  const onHealth = (): void => {
    if (bot.health < last - 0.01) hurts.push(`${sec()} ${last.toFixed(1)}->${bot.health.toFixed(1)} ${arena.body.reflexes.reacting ?? "-"}`);
    if (last - bot.health > worst) worst = last - bot.health;
    last = bot.health;
    if (bot.health < lowest) lowest = bot.health;
  };
  let blasts = 0;
  const onGone = (e: Entity): void => {
    if (e.name === "creeper") blasts += 1;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("creeper_watch" as never, onWatch as never);
  bot.on("death", onDeath);
  bot.on("message", onChat as never);
  bot.on("health", onHealth);
  bot.on("entityGone", onGone);
  const cursor = arena.body.events.cursor();
  try {
    arena.body.reflexes.start();
    const queue = [...mobs].sort((a, b) => a.at - b.at);
    let lastTrack = 0;
    while (Date.now() - t0 < ms && !died) {
      while (queue.length > 0 && Date.now() - t0 >= queue[0].at) {
        const m = queue.shift()!;
        await summon(m.type, m.x, m.z);
        // Provoked (a touch of the bot's): after the bot whatever the light, as the death's spider was.
        if (m.provoke) {
          const p = arena.at(m.x, 0, m.z);
          await h.run(`damage @e[type=minecraft:${m.type},limit=1,sort=nearest,x=${p.x + 0.5},y=${p.y},z=${p.z + 0.5},distance=..3] 0.5 minecraft:player_attack by ${bot.username}`);
        }
      }
      if (step) await step();
      if (queue.length === 0 && done()) break;
      if (Date.now() - lastTrack >= 500 && track.length < 120) {
        lastTrack = Date.now();
        const near = Object.values(bot.entities)
          .filter((e) => e !== bot.entity && e.position && (e.name === "creeper" || e.name === "spider") && e.isValid !== false)
          .map((e) => `${e.name![0]}${e.id % 1000}@${e.position.distanceTo(bot.entity.position).toFixed(1)}`)
          .join(" ");
        track.push(`${sec()} ${rel(bot.entity.position)} h${bot.health.toFixed(1)} f${bot.food} ${arena.body.reflexes.reacting ?? "-"} [${near}]`);
      }
      await sleep(50);
    }
    await eventually(() => arena.body.reflexes.reacting === null || died, "the reaction over", 30000).catch(() => undefined);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("creeper_watch" as never, onWatch as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("message", onChat as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("entityGone", onGone);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 400)] : []));
  const end = died ? 0 : bot.health;
  const left = ["creeper", "spider"].map((n) => `${n} ${living(n).length}`).join(", ");
  if (died) await eventually(() => bot.health > 0, "the respawn", 15000).catch(() => undefined);
  return { rep, died, worst: Math.round(worst * 10) / 10, by, lowest: died ? 0 : lowest, end, blasts, started, lines, creeperWatch, hurts, track, left };
}

function report(t: { diagnostic(s: string): void }, label: string, r: Rep): void {
  t.diagnostic(`${label} rep ${r.rep}: ${r.died ? `DIED (${r.by})` : `alive at ${r.end.toFixed(1)}`}, lowest ${r.lowest.toFixed(1)}, the most at once ${r.worst}, creepers gone ${r.blasts}, left ${r.left}`);
  t.diagnostic(`${label} rep ${r.rep} started: ${r.started.join(" | ")}`);
  t.diagnostic(`${label} rep ${r.rep} hurts: ${r.hurts.join(" | ")}`);
  t.diagnostic(`${label} rep ${r.rep} creeper_watch: ${r.creeperWatch.join(" | ")}`);
  t.diagnostic(`${label} rep ${r.rep} lines: ${r.lines.join(" | ")}`);
  t.diagnostic(`${label} rep ${r.rep} track: ${r.track.join("; ")}`);
}

/** The z1s-s6 kit: a shield in the off hand, a stone and a wooden sword, a stone pickaxe, cobblestone, rotten flesh; health 12, food 17; no hurt within 3 s. */
async function creeperKit(): Promise<void> {
  await kit([["stone_sword", 1], ["wooden_sword", 1], ["stone_pickaxe", 1], ["cobblestone", 64], ["rotten_flesh", 4]]);
  await vitals(12, 17);
  await h.run(`tp ${arena.bot.username} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5} 90 0`);
  // No hurt within the last 3 s at the start (the death's bot had been at 12.2 for minutes).
  await sleep(3500);
}

function creeperVerdict(t: { diagnostic(s: string): void }, label: string, reps: Rep[]): void {
  const deaths = reps.filter((r) => r.died).length;
  t.diagnostic(`${label}: deaths ${deaths} of ${reps.length}; lowest ${reps.map((r) => r.lowest.toFixed(1)).join(", ")}; the most at once ${reps.map((r) => r.worst).join(", ")}`);
  if (expectAfter) {
    assert.equal(deaths, 0, `no death: ${reps.map((r) => (r.died ? r.by : "alive")).join("; ")}`);
    // No blast past the shield (on easy one 3 off takes about 9, 2 off 13, 1 off 17).
    for (const r of reps) assert.ok(r.worst < 6, `no blast through: rep ${r.rep} lost ${r.worst} at once (${r.hurts.join(" | ")})`);
  }
}

describe("7l: z1s-s6, three creepers one after another in a cave", () => {
  test(`a shield, health 12: in a chamber 7 by 7 (no run out), each next creeper walks up 2 off while the one before fuses (${REPS} reps)`, { skip: !want("creepers"), timeout: REPS * 120000 + 30000 }, async (t) => {
    const reps: Rep[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      if (rep > 1) {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        await arena.reset();
      }
      await chamber();
      await creeperKit();
      const r = await withMobs(rep, 40000, [{ at: 0, type: "creeper", x: 2, z: 0 }], () => living("creeper").length === 0, chain(3));
      reps.push(r);
      report(t, "CREEPERS", r);
    }
    creeperVerdict(t, "CREEPERS", reps);
  });

  test(`the same kit in the cross of passages: the creepers walk up from the east, the west and the north 1.5 s apart (${REPS} reps)`, { skip: !want("walkup"), timeout: REPS * 120000 + 30000 }, async (t) => {
    const reps: Rep[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      if (rep > 1) {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        await arena.reset();
      }
      await cave();
      await creeperKit();
      const r = await withMobs(rep, 60000, [
        { at: 0, type: "creeper", x: 9, z: 0 },
        { at: 1500, type: "creeper", x: -9, z: 0 },
        { at: 3000, type: "creeper", x: 0, z: -9 }
      ], () => living("creeper").length === 0);
      reps.push(r);
      report(t, "WALKUP", r);
    }
    creeperVerdict(t, "WALKUP", reps);
  });
});

describe("7l: z1s-s1, a spider at health 8, a creeper coming", () => {
  test(`a diamond sword and a shield, food 16, only rotten flesh to eat: the spider from the east, a creeper from the north 4 s later (${REPS} reps)`, { skip: !want("spider"), timeout: REPS * 120000 + 30000 }, async (t) => {
    const reps: Rep[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      if (rep > 1) {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        await arena.reset();
      }
      await cave();
      await kit([["diamond_sword", 1], ["stone_sword", 1], ["iron_pickaxe", 1], ["cobblestone", 64], ["rotten_flesh", 7]]);
      await vitals(8, 16);
      await h.run(`tp ${arena.bot.username} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5} 90 0`);
      await sleep(3500);
      const r = await withMobs(rep, 60000, [
        { at: 0, type: "spider", x: 8, z: 0, provoke: true },
        { at: 4000, type: "creeper", x: 0, z: -9 }
      ], () => living("creeper").length === 0 && living("spider").length === 0 && arena.bot.health >= 12);
      reps.push(r);
      report(t, "SPIDER", r);
    }
    const deaths = reps.filter((r) => r.died).length;
    t.diagnostic(`SPIDER: deaths ${deaths} of ${reps.length}; lowest ${reps.map((r) => r.lowest.toFixed(1)).join(", ")}; end ${reps.map((r) => r.end.toFixed(1)).join(", ")}`);
    if (expectAfter) {
      assert.equal(deaths, 0, `no death: ${reps.map((r) => (r.died ? r.by : "alive")).join("; ")}`);
      for (const r of reps) assert.ok(!r.started.some((s) => / flee: health \d+\/20 with spider/.test(s)), `no flight from the lone spider: ${r.started.join(" | ")}`);
    }
  });
});

// ---- the measure: a creeper too late for the shield --------------------------------------------------------------

type Answer = "shield" | "hit_shield" | "hit_back" | "back_shield" | "hit_back_shield" | "hit_run" | "hit_run_jump" | "run_jump";
const ANSWERS: Answer[] = ((process.env.CREEPERS7L_ANSWERS ?? "").trim() ? (process.env.CREEPERS7L_ANSWERS as string).split(",").map((s) => s.trim()) : ["shield", "hit_shield", "hit_back", "back_shield", "hit_back_shield", "hit_run", "hit_run_jump", "run_jump"]) as Answer[];
const LATE_FUSE = Number(process.env.CREEPERS7L_FUSE ?? 8);

describe("7l: a creeper fusing 0.8 off with its blast a few ticks away (a measure)", () => {
  test(`each answer at once, ${REPS} reps, the fuse ${LATE_FUSE} ticks`, { skip: !want("late"), timeout: ANSWERS.length * REPS * 30000 + 30000 }, async (t) => {
    const rows: string[] = [];
    for (const answer of ANSWERS) {
      const lost: number[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        await arena.reset();
        const bot = arena.bot;
        await kit([["stone_sword", 1]]);
        await bot.equip(bot.inventory.items().find((i) => i.name === "stone_sword")!, "hand");
        await h.run(`tp ${bot.username} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5} -90 0`);
        await sleep(800);
        const health0 = bot.health;
        let lowest = health0;
        const onHealth = (): void => {
          lowest = Math.min(lowest, bot.health);
        };
        bot.on("health", onHealth);
        let seenAt = 0;
        let goneAt = 0;
        let atBlast = -1;
        let creeper: Entity | null = null;
        const onSpawn = (e: Entity): void => {
          if (e.name === "creeper" && !creeper) {
            creeper = e;
            seenAt = Date.now();
          }
        };
        const onGone = (e: Entity): void => {
          if (e === creeper) {
            goneAt = Date.now();
            atBlast = e.position.distanceTo(bot.entity.position);
          }
        };
        bot.on("entitySpawn", onSpawn);
        bot.on("entityGone", onGone);
        const summonedAt = Date.now();
        void h.run(`summon minecraft:creeper ${arena.origin.x + 1.3} ${arena.origin.y} ${arena.origin.z + 0.5} {ignited:1b,Fuse:${LATE_FUSE}s}`);
        await eventually(() => creeper !== null, "the creeper at the client", 3000);
        const c = creeper as unknown as Entity;
        const face = (): Promise<void> => bot.lookAt(c.position.offset(0, 0.85, 0), true).catch(() => undefined);
        const hit = answer.startsWith("hit");
        const back = answer.includes("back");
        const shield = answer.includes("shield");
        const run = answer.includes("run");
        if (hit) bot.attack(c);
        if (shield) {
          await face();
          bot.activateItem(true);
        }
        if (back) bot.setControlState("back", true);
        if (run) {
          // Turned straight away from it, the sprint (and a jump: a sprint's jump carries further at once).
          const d = bot.entity.position.minus(c.position);
          await bot.look(Math.atan2(-d.x, -d.z), 0, true).catch(() => undefined);
          bot.setControlState("forward", true);
          bot.setControlState("sprint", true);
          if (answer.includes("jump")) bot.setControlState("jump", true);
        }
        const t1 = Date.now();
        while (Date.now() - t1 < 1500 && !goneAt) {
          if (shield) await face();
          await sleep(50);
        }
        bot.clearControlStates();
        if (shield) bot.deactivateItem();
        await sleep(600);
        bot.removeListener("health", onHealth);
        bot.removeListener("entitySpawn", onSpawn);
        bot.removeListener("entityGone", onGone);
        const l = Math.round((health0 - lowest) * 10) / 10;
        lost.push(l);
        t.diagnostic(`LATE ${answer} rep ${rep}: lost ${l}, seen ${seenAt - summonedAt} ms after the summon, blast ${goneAt ? goneAt - seenAt : -1} ms after it was seen, ${atBlast.toFixed(2)} off at the blast`);
      }
      rows.push(`${answer}: lost ${lost.join(", ")} (mean ${(lost.reduce((a, b) => a + b, 0) / lost.length).toFixed(1)})`);
    }
    for (const r of rows) t.diagnostic(`LATE TABLE ${r}`);
  });
});

// ---- the measure: no shield and no straight way out (z1t-s5) -----------------------------------------------------

type BareAnswer = "stay" | "past" | "water" | "hit_south" | "hit_water" | "body";
const BARE_ANSWERS: BareAnswer[] = ((process.env.CREEPERS7L_BARE ?? "").trim() ? (process.env.CREEPERS7L_BARE as string).split(",").map((s) => s.trim()) : ["stay", "past", "water", "hit_south", "hit_water", "body"]) as BareAnswer[];

/**
 * z1t-s5's shore (the line de4fbd6, 5.07 min): land one up over the arena's floor, a strip 2 wide along a pool 2 deep
 * (x 1 to 5) with a wall at its back (x -2) and its south end closed 1.5 past the bot: no straight run gets out of a
 * blast's reach (east the water, west and south the stone, north the creeper).
 */
async function shore(): Promise<void> {
  await h.fill(arena.at(-12, 0, -12), arena.at(12, 0, 12), "stone");
  await h.fill(arena.at(1, -1, -8), arena.at(5, 0, 8), "water");
  await h.fill(arena.at(-2, 1, -8), arena.at(-2, 2, 3), "stone");
  await h.fill(arena.at(-1, 1, 2), arena.at(0, 2, 2), "stone");
  await eventually(() => h.nameAt(arena.at(0, 0, 0)) === "stone" && h.nameAt(arena.at(3, 0, 0)) === "water" && h.nameAt(arena.at(0, 1, 2)) === "stone", "the shore at the client", 8000);
}

describe("7l: z1t-s5, a creeper fusing 2.5 off, no shield, no straight way out (a measure)", () => {
  test(`each answer, ${REPS} reps: the bot at full health holding nothing, a stone sword on the hotbar`, { skip: !want("bare"), timeout: BARE_ANSWERS.length * REPS * 40000 + 30000 }, async (t) => {
    const rows: string[] = [];
    for (const answer of BARE_ANSWERS) {
      const lost: number[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        await arena.reset();
        const bot = arena.bot;
        await shore();
        for (const [item, n] of [["wooden_pickaxe", 1], ["stone_sword", 1], ["oak_planks", 13]] as Array<[string, number]>) await h.give(item, n);
        bot.setQuickBarSlot(8);
        const o = arena.origin;
        await h.run(`tp ${bot.username} ${o.x + 0.5} ${o.y + 1} ${o.z + 0.5} 180 0`);
        await eventually(() => Math.abs(bot.entity.position.y - (o.y + 1)) < 0.1 && bot.entity.onGround, "on the shore");
        await sleep(3200);
        const health0 = bot.health;
        let lowest = health0;
        const onHealth = (): void => {
          lowest = Math.min(lowest, bot.health);
        };
        bot.on("health", onHealth);
        let creeper: Entity | null = null;
        let goneAt = 0;
        let atBlast = -1;
        let seenAt = 0;
        const onSpawn = (e: Entity): void => {
          if (e.name === "creeper" && !creeper) {
            creeper = e;
            seenAt = Date.now();
          }
        };
        const onGone = (e: Entity): void => {
          if (e === creeper) {
            goneAt = Date.now();
            atBlast = e.position.distanceTo(bot.entity.position);
          }
        };
        bot.on("entitySpawn", onSpawn);
        bot.on("entityGone", onGone);
        const cursor = arena.body.events.cursor();
        if (answer === "body") arena.body.reflexes.start();
        void h.run(`summon minecraft:creeper ${o.x + 0.5} ${o.y + 1} ${o.z - 2} {ignited:1b}`);
        await eventually(() => creeper !== null, "the creeper at the client", 3000);
        const c = creeper as unknown as Entity;
        const lookYaw = (dx: number, dz: number): Promise<void> => bot.look(Math.atan2(-dx, -dz), 0, true).catch(() => undefined);
        if (answer.startsWith("hit")) {
          await bot.equip(bot.inventory.items().find((i) => i.name === "stone_sword")!, "hand");
          await bot.lookAt(c.position.offset(0, 0.85, 0), true).catch(() => undefined);
          bot.attack(c);
        }
        if (answer === "past") {
          // North past it along the strip's west half, the sprint and its jumps.
          await lookYaw(o.x - 0.5 - bot.entity.position.x, -10);
          bot.setControlState("forward", true);
          bot.setControlState("sprint", true);
          bot.setControlState("jump", true);
        }
        if (answer === "water" || answer === "hit_water") {
          // East off the edge into the pool, under the surface (sneaking sinks a swimmer).
          await lookYaw(1, 0);
          bot.setControlState("forward", true);
          bot.setControlState("sneak", true);
        }
        if (answer === "hit_south") {
          await lookYaw(0, 1);
          bot.setControlState("forward", true);
          bot.setControlState("sprint", true);
        }
        const t1 = Date.now();
        while (Date.now() - t1 < (answer === "body" ? 8000 : 2500) && !goneAt) {
          if ((answer === "water" || answer === "hit_water") && bot.entity.position.x > o.x + 2.2) bot.setControlState("forward", false);
          await sleep(50);
        }
        if (answer !== "body") bot.clearControlStates();
        await sleep(answer === "body" ? 4000 : 600);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        bot.removeListener("health", onHealth);
        bot.removeListener("entitySpawn", onSpawn);
        bot.removeListener("entityGone", onGone);
        const said = answer === "body" ? arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 300)] : [])).join(" | ") : "";
        const l = Math.round((health0 - lowest) * 10) / 10;
        lost.push(l);
        t.diagnostic(`BARE ${answer} rep ${rep}: lost ${l}, blast ${goneAt ? goneAt - seenAt : -1} ms after it was seen, ${atBlast.toFixed(2)} off at the blast, at ${rel(bot.entity.position)}${said ? `; ${said}` : ""}`);
        if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 15000).catch(() => undefined);
      }
      rows.push(`${answer}: lost ${lost.join(", ")} (mean ${(lost.reduce((a, b) => a + b, 0) / lost.length).toFixed(1)})`);
    }
    for (const r of rows) t.diagnostic(`BARE TABLE ${r}`);
  });
});

void Vec3;
