// Round 7c on the server: the death of z1n-s6 (2026-11-22, 11.4 min, the line 2543002). Bare, a stone sword, 182
// cobblestone, below its own mc.digDown stair in a cave at y 32 with four skeletons and a zombie: the group flight
// (6x) ran 16 blocks up into the stair and stopped there, 16 from them; the wait after the flight (afterFlight) stood
// 15 s while two skeletons came up the stair behind it and shot it from 2 to 4 blocks below, 13.7 to 2.2; the next
// flight was shot dead. Built here in a site of its own (stone round it, barriers outside, lit so that nothing spawns,
// roofed so that nothing burns), three cases, the bot bare at 17 with a stone sword, a stone pickaxe and cobblestone,
// no food (as in the run), the hunger bar under 18 (no regeneration), three skeletons with bows and a zombie in a cave:
//  1. "stair": a digDown stair from the cave (feet at 1) up 24 to a hall at 25 (z1n-s6: from y 32 up to the surface at
//     73; the flight stopped 16 up it). A player runs up it and puts a block into the stair behind him, which cuts the
//     arrows' line and the pursuit;
//  2. "tunnel": a one-wide tunnel two high, 24 long, from the cave to a hall at the cave's level: the same with the
//     tunnel's two cells (feet and head) behind;
//  3. "corner": no one-wide passage (a two-wide tunnel 9 long north into a hall that runs on straight ahead in its
//     line and west round the corner): no seal there (a cell with three ways is no narrow passage), the flight as the
//     line's; the 60 s outcome measured against the line's (the bar: no worse). A first form of the round also chose
//     refuges out of their sight and went on after the wait when one saw the bot again; it lost here, 1 of 7 alive
//     against the line's 4 of 5 (docs/phases/7c.md), and was taken out.
// In the stair and the tunnel the group is set on the bot at the start (each hit once "by" it: z1n-s6's pursuit, kept
// 15 s out of sight); in the corner it goes by what it sees (out of its sight 3 s, a skeleton gives the bot up).
// SEALBEHIND7C_REPS the reps of each (default 2); SEALBEHIND7C names the cases to run (default all);
// SEALBEHIND7C_PURSUE the cases with the pursuit (default "stair,tunnel"; "none" for none).
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells, watchHealthLoss } from "./breakOff";
import { placedBlocks } from "./placed";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);

const REPS = Number(process.env.SEALBEHIND7C_REPS ?? 2);
const NAMED = (process.env.SEALBEHIND7C ?? "").split(",").filter(Boolean);
const wanted = (name: string): boolean => NAMED.length === 0 || NAMED.includes(name);
/** The cases whose group is set on the bot at the start (see theGroup): the stair and the tunnel (z1n-s6's pursuit). */
const PURSUE = (process.env.SEALBEHIND7C_PURSUE ?? "stair,tunnel").split(",").filter(Boolean);

/** The site's origin: x east, z south; the cave's floor at S.y, its feet level one up. */
const S = { x: 7400, y: 100, z: 7000 };
const at = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: S.x + x, y: S.y + y, z: S.z + z });
/** The rock: x -12..12, y 0..29, z -42..10 of the origin; barriers round it. */
const LO = at(-12, 0, -42);
const HI = at(12, 29, 10);
/** Where the rock is filled in two halves (a fill takes at most 32768 blocks). */
const MID_Z = S.z - 16;

async function fillSite(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

const air = (lo: [number, number, number], hi: [number, number, number]): Promise<void> => fillSite(at(...lo), at(...hi), "minecraft:air");
const lights = async (cells: Array<[number, number, number]>): Promise<void> => {
  for (const c of cells) {
    const p = at(...c);
    await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
  }
};

/** Solid stone, barriers outside it (its six faces), every mob and item in it gone. */
async function rock(): Promise<void> {
  const [a, b] = [{ x: LO.x - 1, y: LO.y - 1, z: LO.z - 1 }, { x: HI.x + 1, y: HI.y + 1, z: HI.z + 1 }];
  await h.run(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
  await h.run(`kill @e[type=!minecraft:player,x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}]`).catch(() => undefined);
  for (const [lo, hi] of [
    [a, { ...b, y: a.y }],
    [{ ...a, y: b.y }, b],
    [a, { ...b, x: a.x }],
    [{ ...a, x: b.x }, b],
    [a, { ...b, z: a.z }],
    [{ ...a, z: b.z }, b]
  ]) await fillSite(lo, hi, "minecraft:barrier");
  await fillSite(LO, { ...HI, z: MID_Z }, "minecraft:stone");
  await fillSite({ ...LO, z: MID_Z + 1 }, HI, "minecraft:stone");
}

async function clearSite(): Promise<void> {
  const [a, b] = [{ x: LO.x - 1, y: LO.y - 1, z: LO.z - 1 }, { x: HI.x + 1, y: HI.y + 1, z: HI.z + 1 }];
  await h.run(`kill @e[type=!minecraft:player,x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}]`).catch(() => undefined);
  await fillSite(a, { ...b, z: MID_Z }, "minecraft:air").catch(() => undefined);
  await fillSite({ ...a, z: MID_Z + 1 }, b, "minecraft:air").catch(() => undefined);
  await h.run(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
}

/** The cave: x -5..5, z 1..8, four high (feet at 1), lit under its roof. */
async function cave(): Promise<void> {
  await air([-5, 1, 1], [5, 4, 8]);
  await lights([[-4, 4, 2], [4, 4, 2], [-4, 4, 7], [4, 4, 7]]);
}

/** The stair's steps: step i (1..24) at z 1 - i, its feet at 1 + i, three high, as mc.digDown cuts one. */
const STEPS = 24;
const stepAt = (i: number): [number, number, number] => [0, 1 + i, 1 - i];

type Case = "stair" | "tunnel" | "corner";

async function site(kind: Case): Promise<void> {
  await rock();
  await cave();
  if (kind === "stair") {
    for (let i = 1; i <= STEPS; i++) {
      const [x, y, z] = stepAt(i);
      await air([x, y, z], [x, y + 2, z]);
    }
    // The hall at the stair's top (the open ground of the run, roofed): 25 by 19, three high.
    await air([-12, 25, -42], [12, 27, -24]);
    await lights([[-8, 27, -28], [8, 27, -28], [-8, 27, -38], [8, 27, -38], [0, 27, -33]]);
  } else if (kind === "tunnel") {
    await air([0, 1, -23], [0, 2, 0]);
    await air([-12, 1, -42], [12, 3, -24]);
    await lights([[-8, 3, -28], [8, 3, -28], [-8, 3, -38], [8, 3, -38], [0, 3, -33]]);
  } else {
    // Two wide, three high, 9 long north, then the hall: x -12..1, z -42..-9 (on in the tunnel's line, and west of it).
    await air([0, 1, -8], [1, 3, 0]);
    await air([-12, 1, -42], [1, 3, -9]);
    await lights([[-6, 3, -12], [-6, 3, -22], [-6, 3, -32], [-6, 3, -40], [-11, 3, -26], [0, 3, -30]]);
  }
}

/** z1n-s6's kit: a stone sword and pickaxe, cobblestone; no food. */
async function gear(): Promise<void> {
  await h.give("stone_sword");
  await h.give("stone_pickaxe");
  await h.give("cobblestone", 64);
}

/** The hunger bar below 18 (no regeneration meanwhile), then the health to `to` (magic, from full). */
async function bareAt(to: number): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => arena.bot.food <= 16, "food down", 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await eventually(() => arena.bot.health >= 20, "full health", 8000);
  await arena.cmd(`damage {bot} ${20 - to} minecraft:magic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`, 5000);
}

/** Three skeletons with bows at the cave's south end and a zombie before them. */
async function theGroup(pursue: boolean): Promise<void> {
  for (const [x, z] of [[-3, 7], [0, 8], [3, 7]]) {
    const p = at(x, 1, z);
    const out = await summonArmed(h.run, `summon minecraft:skeleton ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,CanPickUpLoot:0b,equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
    assert.match(out, /Summoned/, out);
  }
  const z = at(0, 1, 6);
  const out = await h.run(`summon minecraft:zombie ${z.x + 0.5} ${z.y} ${z.z + 0.5} {PersistenceRequired:1b,CanPickUpLoot:0b,IsBaby:0b}`);
  assert.match(out, /Summoned/, out);
  const seen = (): string => Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.position).map((e) => `${e.name}@${Math.round(e.position.x - S.x)},${Math.round(e.position.y - S.y)},${Math.round(e.position.z - S.z)}`).join(" ");
  await eventually(() => named("skeleton").length >= 3 && named("zombie").length >= 1, `the group at the client (sees ${seen()})`, 8000).catch((error: unknown) => {
    throw new Error(`${error instanceof Error ? error.message : String(error)}; now ${seen()}`);
  });
  // Set on the bot as z1n-s6's were (they had shot it and came up after it): each hit once "by" it, so that it keeps the
  // bot as its target for 15 s out of its sight (a mob's hurt-by target), not the 3 s of one it has only seen. Without
  // it the line's skeletons often lost the bot in the stair and stayed below (`7c/line-2.log`, before it).
  if (pursue) {
    for (const [type, x, z] of [["skeleton", -3, 7], ["skeleton", 0, 8], ["skeleton", 3, 7], ["zombie", 0, 6]] as Array<[string, number, number]>) {
      const p = at(x, 1, z);
      await h.run(`damage @e[type=minecraft:${type},limit=1,sort=nearest,x=${p.x + 0.5},y=${p.y},z=${p.z + 0.5},distance=..2] 1 minecraft:player_attack by {bot}`);
    }
  }
}

const named = (name: string) => Object.values(arena.bot.entities).filter((e) => e.name === name && e.position && (e as { health?: number }).health !== 0);

interface Outcome {
  alive: boolean;
  lowest: number;
  /** Arrows that hit. */
  arrows: number;
  /** Of them, those more than 3 s after the first reaction began. */
  late: number;
  started: string[];
  lines: string[];
  track: string[];
  hurts: string[];
  /** Cobblestone the bot placed outside the cave (the seal), where. */
  sealed: string[];
  end: string;
  /** Skeletons that see the bot's eyes at the end. */
  seenBy: number;
  /** When the first flight (the first flee_group reaction) ended: where, the health, how many skeletons within 24 saw the bot. */
  first: { at: string; health: number; seenBy: number } | null;
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

function sightTo(from: Vec3, to: Vec3): boolean {
  const d = from.distanceTo(to);
  return !arena.bot.world.raycast(from, to.minus(from).normalize(), d);
}

/** The bot in its place, the group summoned, the reflexes on for `ms` or until a death. */
async function run(kind: Case, ms = 60000): Promise<Outcome> {
  const bot = arena.bot;
  await site(kind);
  await gear();
  const start = at(0, 1, 2);
  await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.z - (start.z + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - start.y) < 0.1 && bot.entity.onGround, "the bot in the cave", 10000);
  const probe = kind === "stair" ? at(0, 20, -18) : kind === "tunnel" ? at(0, 1, -20) : at(-6, 1, -20);
  await eventually(() => h.nameAt(probe) === "air" && h.nameAt(at(0, 1, 5)) === "air" && h.nameAt(at(2, 2, 0)) === "stone", "the site at the client", 10000);
  await bareAt(17);
  await theGroup(PURSUE.includes(kind));
  let lowest = bot.health;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  const started: string[] = [];
  const t0 = Date.now();
  let firstAt = 0;
  const onStart = (data: { name: string; why: string }): void => {
    if (started.length === 0) firstAt = Date.now();
    started.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${data.name}: ${data.why.slice(0, 160)}`);
  };
  const hurts: string[] = [];
  let arrows = 0;
  let lateArrows = 0;
  const onDamage = (packet: { entityId: number; sourceCauseId: number; sourceDirectId: number }): void => {
    if (packet.entityId !== bot.entity.id) return;
    const cause = bot.entities[packet.sourceCauseId - 1];
    const direct = bot.entities[packet.sourceDirectId - 1];
    const arrow = direct?.name === "arrow" || (cause?.name === "skeleton" && direct !== cause);
    if (arrow) {
      arrows += 1;
      if (firstAt && Date.now() - firstAt > 3000) lateArrows += 1;
    }
    const p = bot.entity.position;
    const o = new Vec3(S.x, S.y, S.z);
    hurts.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${cause?.name ?? "?"}${arrow ? " arrow" : ""} at (${r1(p.x - o.x)},${r1(p.y - o.y)},${r1(p.z - o.z)})${cause?.position ? ` from (${r1(cause.position.x - o.x)},${r1(cause.position.y - o.y)},${r1(cause.position.z - o.z)})` : ""} h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
  };
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot._client.on("damage_event", onDamage);
  const cursor = arena.body.events.cursor();
  const track: string[] = [];
  const o = new Vec3(S.x, S.y, S.z);
  const seers = (within: number): number => named("skeleton").filter((s) => s.position.distanceTo(bot.entity.position) <= within && sightTo(s.position.offset(0, 1.74, 0), bot.entity.position.offset(0, 1.62, 0))).length;
  let fleeing = false;
  let first: Outcome["first"] = null;
  try {
    arena.body.reflexes.start();
    let lastTrack = 0;
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      const now = arena.body.reflexes.reacting;
      if (now === "flee_group") fleeing = true;
      else if (fleeing && !first) {
        const q = bot.entity.position;
        first = { at: `(${r1(q.x - o.x)}, ${r1(q.y - o.y)}, ${r1(q.z - o.z)})`, health: r1(bot.health), seenBy: seers(24) };
      }
      if (Date.now() - lastTrack >= 1000 && track.length < 60) {
        lastTrack = Date.now();
        const p = bot.entity.position;
        track.push(`${((Date.now() - t0) / 1000).toFixed(0)}s (${r1(p.x - S.x)},${r1(p.y - S.y)},${r1(p.z - S.z)}) h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
      }
      await sleep(100);
    }
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot._client.removeListener("damage_event", onDamage);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  const sealed: string[] = [];
  for (let x = -12; x <= 12; x++) {
    for (let y = 1; y <= 28; y++) {
      for (let z = -42; z <= 0; z++) {
        if (h.nameAt(at(x, y, z)) === "cobblestone") sealed.push(`(${x},${y},${z})`);
      }
    }
  }
  const p = bot.entity.position;
  const eyes = p.offset(0, 1.62, 0);
  const seenBy = died ? 0 : named("skeleton").filter((s) => s.position.distanceTo(p) <= 16 && sightTo(s.position.offset(0, 1.74, 0), eyes)).length;
  return { alive: !died, lowest: died ? 0 : r1(lowest), arrows, late: lateArrows, started, lines, track, hurts, sealed, end: `(${r1(p.x - S.x)}, ${r1(p.y - S.y)}, ${r1(p.z - S.z)})`, seenBy, first };
}

/** Between reps: the reflexes off, the respawn waited for, the arena as at a test's start, the client's mobs forgotten (6x). */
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

before(async () => {
  arena = await openArena("SealBehindBot");
  watchHealthLoss(arena.bot);
});

after(async () => {
  arena?.body.reflexes.stop();
  await clearSite().catch(() => undefined);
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

function report(t: { diagnostic(s: string): void }, kind: string, rep: number, o: Outcome): void {
  t.diagnostic(`${kind} rep ${rep}: ${o.alive ? `alive, lowest ${o.lowest}` : "DEAD"}; ${o.arrows} arrows (${o.late} after the first 3 s); end ${o.end}, seen by ${o.seenBy} skeletons; first flight's end ${o.first ? `${o.first.at} at ${o.first.health}, seen by ${o.first.seenBy}` : "none"}; cobblestone placed ${o.sealed.length ? o.sealed.join(" ") : "none"}`);
  t.diagnostic(`${kind} rep ${rep} started: ${o.started.join(" | ")}`);
  t.diagnostic(`${kind} rep ${rep} lines: ${o.lines.map((l) => l.slice(0, 1200)).join(" | ")}`);
  t.diagnostic(`${kind} rep ${rep} hurts: ${o.hurts.join("; ")}`);
  t.diagnostic(`${kind} rep ${rep} track: ${o.track.join("; ")}`);
}

describe("z1n-s6: bare, shot in its own stair after the group flight (7c)", () => {
  test("stair: three skeletons and a zombie in the cave, the bot's digDown stair up 24 to a hall: up the stair, a block into it behind, alive with little lost", { skip: !wanted("stair") }, async (t) => {
    const outcomes: Outcome[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      const o = await run("stair");
      report(t, "STAIR", rep + 1, o);
      outcomes.push(o);
    }
    t.diagnostic(`SUMMARY stair alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}, arrows ${outcomes.map((o) => o.arrows).join(", ")}`);
    for (const o of outcomes) {
      assert.match(o.started[0] ?? "", /flee_group: .*skeleton.*no armour: the shooters lead/, JSON.stringify(o.started));
      assert.ok(o.alive, `alive: ${o.hurts.join("; ")}`);
      assert.ok(o.lowest >= 11, `little lost (lowest ${o.lowest}): ${o.hurts.join("; ")}`);
      // The seal in the stair: one of its cells (x 0, z 0 to -23) holds the bot's cobblestone.
      assert.ok(o.sealed.some((c) => /^\(0,\d+,(0|-\d+)\)$/.test(c) && Number(c.split(",")[2].replace(")", "")) >= -23), `a block in the stair behind: ${o.sealed.join(" ")}; ${o.lines.join(" | ")}`);
      assert.ok(o.lines.some((l) => /sealed/.test(l)), `the flight says so: ${o.lines.join(" | ")}`);
    }
  });

  test("tunnel: the same with a one-wide tunnel two high from the cave to a hall: its two cells behind the bot filled, alive with little lost", { skip: !wanted("tunnel") }, async (t) => {
    const outcomes: Outcome[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      const o = await run("tunnel");
      report(t, "TUNNEL", rep + 1, o);
      outcomes.push(o);
    }
    t.diagnostic(`SUMMARY tunnel alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}, arrows ${outcomes.map((o) => o.arrows).join(", ")}`);
    for (const o of outcomes) {
      assert.match(o.started[0] ?? "", /flee_group: /, JSON.stringify(o.started));
      assert.ok(o.alive, `alive: ${o.hurts.join("; ")}`);
      assert.ok(o.lowest >= 11, `little lost (lowest ${o.lowest}): ${o.hurts.join("; ")}`);
      assert.ok(o.sealed.some((c) => /^\(0,[12],(0|-\d+)\)$/.test(c)), `the tunnel sealed behind: ${o.sealed.join(" ")}; ${o.lines.join(" | ")}`);
    }
  });

  // Asserted: the flight from them, and no block placed (a passage two wide is not sealed). Measured, not asserted: the
  // 60 s outcome, against the line's (skeletons that walk into the hall after the flight meet the shooter rules: defend,
  // take_cover, the low-health flee; docs/phases/7c.md).
  test("corner: a two-wide tunnel to a hall on in its line and west round the corner: the flight, no seal in a passage two wide (the outcome measured)", { skip: !wanted("corner") }, async (t) => {
    const outcomes: Outcome[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      const o = await run("corner");
      report(t, "CORNER", rep + 1, o);
      outcomes.push(o);
    }
    t.diagnostic(`SUMMARY corner alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}, arrows ${outcomes.map((o) => o.arrows).join(", ")}; first flight's end ${outcomes.map((o) => (o.first ? `${o.first.at} h${o.first.health} seen by ${o.first.seenBy}` : "none")).join(", ")}`);
    for (const o of outcomes) {
      assert.match(o.started[0] ?? "", /flee_group: /, JSON.stringify(o.started));
      assert.ok(!o.lines.some((l) => /sealed the passage/.test(l)), `no seal in a passage two wide: ${o.lines.join(" | ")}`);
    }
  });
});
