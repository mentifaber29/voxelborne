// Round 7j on the server: the death of z1r-s8 (2026-11-22, 16.3 min, the line 76c3b14). Bare (no armour, no shield), a
// stone sword, 254 cobblestone, at the foot of its own mc.digDown stair at y 35 in a cave with a bogged and a creeper.
// The creeper's flight (the plain `flee`, before the group's read) went up the one-wide stair along the trail for its
// 10 s with the bogged following 3 to 5 steps behind and shooting from below, its arrows poisoning: 14 to 3, no block
// placed behind it (7c's seal was only in the group's flight). Then up to the surface at night with 3, shot to 0.5 by
// a skeleton at once, and shot dead in the flights that followed. Built here in a site of its own (stone round it,
// barriers outside, lit so that nothing spawns, roofed so that nothing burns), the bot bare at 14 with a stone sword,
// a stone pickaxe and cobblestone, no food, the hunger bar under 18 (no regeneration):
//  1. "stair": the bot walked down mc.digDown's stair (24 steps, one wide, three high) from a hall into the cave (its
//     trail: the flight underground goes back along it), a bogged with a bow 4.5 off in the cave, set on the bot
//     (hit once "by" it, as z1r-s8's after the defend), and a creeper 4 off: the creeper's flight up the stair.
//     A player runs up it and puts a block into it behind him;
//  2. "tunnel": a one-wide tunnel two high from the cave to a hall, the bot put in the cave (no trail: the open
//     flight's legs): the same with the tunnel's two cells behind;
//  3. "night" (the measurement of the low dig-in, respawnNight.ts judgeLowDigIn): a grass field at night under the
//     open sky, the bot armed but bare at 4, two skeletons in sight 12.8 off (set on it, drawing) and a creeper 16 off
//     (z1r-s8 at the surface at 15.6 min at 3, its skeletons 9.2 off, its creeper 7.5: inside the 6t leads, where the
//     rule does not dig): the line's flight across the open against a hole and a block over it (DIGIN_LOW_NIGHT).
// SEALALL7J names the cases (default "stair,tunnel"); SEALALL7J_REPS the reps (default 2); SEALALL7J_YAW the tunnel's start
// yaw (round 7j2, docs/phases/7j2.md: a measure; since old3, docs/phases/old3.md, 0 by default: the bot facing the cave, both
// mobs in view, as z1r-s8's bot that had fought there; 180, the drill as 7j built it, the measure).
// Run with: npx tsx tools/coordinator/lockrun.ts 8 7j -- npx tsx --test --test-concurrency=1 src/body/sealAll7j.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { walledCells, watchHealthLoss } from "./breakOff";
import { forgetCaution } from "./caution";
import { placedBlocks } from "./placed";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);

const REPS = Number(process.env.SEALALL7J_REPS ?? 2);
const NAMED = (process.env.SEALALL7J ?? "stair,tunnel").split(",").filter(Boolean);
const wanted = (name: string): boolean => NAMED.includes(name);
/**
 * 7j2 (docs/phases/7j2.md): the way the bot faces in the cave at the tunnel's start, the game's yaw. 180 (north, up the tunnel,
 * the bogged and the creeper behind it) is the drill as 7j built it; since 12m (mobKnown.ts, the owner's word of 2026-11-27) the
 * creeper standing silent behind the bot is unknown to the reflexes there. 0 (south, the cave, both in view) is z1r-s8's bot, which
 * had fought in the cave and knew both. SEALALL7J_YAW, the measure only; the default the drill as it was.
 * old3 (docs/phases/old3.md): the default is 0 now. 7j2 found the drill's start of 180 against 12m's rule (the bisect: green on
 * 12m's parent 690b1dba, red from 12m's merge 764c3821 on) and measured 0 at 8 of 8 (health 14 in all, the creeper's flight up the
 * tunnel, the seal); it left the default for the owner's answer (its question 1, recommendation 0). A start whose silent creeper
 * behind the bot the owner's rule of 2026-11-27 keeps unknown tests no case the bot can be in: its setup is outdated. 180 stays the
 * measure (SEALALL7J_YAW=180).
 */
const TUNNEL_YAW = Number(process.env.SEALALL7J_YAW ?? 0);

/** The underground site's origin: x east, z south; the cave's floor at S.y, its feet level one up. */
const S = { x: 7800, y: 100, z: 7000 };
const at = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: S.x + x, y: S.y + y, z: S.z + z });
/** The rock: x -12..12, y 0..29, z -42..10 of the origin; barriers round it. */
const LO = at(-12, 0, -42);
const HI = at(12, 29, 10);
const MID_Z = S.z - 16;

/** The night field's origin (the grass's top at N.y - 1): x and z -FIELD..FIELD. */
const N = { x: 7800, y: 150, z: 7400 };
const FIELD = 40;
const nat = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: N.x + x, y: N.y + y, z: N.z + z });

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

type Case = "stair" | "tunnel";

async function site(kind: Case): Promise<void> {
  await rock();
  await cave();
  if (kind === "stair") {
    for (let i = 1; i <= STEPS; i++) {
      const [x, y, z] = stepAt(i);
      await air([x, y, z], [x, y + 2, z]);
    }
    await air([-12, 25, -42], [12, 27, -24]);
    await lights([[-8, 27, -28], [8, 27, -28], [-8, 27, -38], [8, 27, -38], [0, 27, -33]]);
  } else {
    await air([0, 1, -23], [0, 2, 0]);
    await air([-12, 1, -42], [12, 3, -24]);
    await lights([[-8, 3, -28], [8, 3, -28], [-8, 3, -38], [8, 3, -38], [0, 3, -33]]);
  }
}

/** z1r-s8's kit: a stone sword and pickaxe, cobblestone; no food. */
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

const named = (name: string) => Object.values(arena.bot.entities).filter((e) => e.name === name && e.position && (e as { health?: number }).health !== 0);

async function summon(type: string, p: { x: number; y: number; z: number }, nbt: string): Promise<void> {
  const out = await summonArmed(h.run, `summon minecraft:${type} ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${nbt}`);
  assert.match(out, /Summoned/, out);
}

const BOW = `{PersistenceRequired:1b,CanPickUpLoot:0b,equipment:{mainhand:{id:"minecraft:bow",count:1}}}`;

interface Outcome {
  alive: boolean;
  lowest: number;
  arrows: number;
  magic: number;
  started: string[];
  lines: string[];
  track: string[];
  hurts: string[];
  sealed: string[];
  end: string;
  trail: number;
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** The reflexes on for `ms` or until a death, everything noted. */
async function watch(ms: number, origin: { x: number; y: number; z: number }, cobble: () => string[]): Promise<Omit<Outcome, "trail">> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  const started: string[] = [];
  const t0 = Date.now();
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${data.name}: ${data.why.slice(0, 200)}`);
  };
  const hurts: string[] = [];
  let arrows = 0;
  let magic = 0;
  const o = new Vec3(origin.x, origin.y, origin.z);
  const onDamage = (packet: { entityId: number; sourceTypeId: number; sourceCauseId: number; sourceDirectId: number }): void => {
    if (packet.entityId !== bot.entity.id) return;
    const cause = bot.entities[packet.sourceCauseId - 1];
    const direct = bot.entities[packet.sourceDirectId - 1];
    const arrow = direct?.name === "arrow" || ((cause?.name === "skeleton" || cause?.name === "bogged") && direct !== cause);
    if (arrow) arrows += 1;
    if (!cause && !direct) magic += 1;
    const p = bot.entity.position;
    hurts.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${cause?.name ?? "?"}${arrow ? " arrow" : ""} at (${r1(p.x - o.x)},${r1(p.y - o.y)},${r1(p.z - o.z)})${cause?.position ? ` from (${r1(cause.position.x - o.x)},${r1(cause.position.y - o.y)},${r1(cause.position.z - o.z)})` : ""} h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
  };
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot._client.on("damage_event", onDamage);
  const cursor = arena.body.events.cursor();
  const track: string[] = [];
  try {
    let lastTrack = 0;
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      if (Date.now() - lastTrack >= 1000 && track.length < 70) {
        lastTrack = Date.now();
        const p = bot.entity.position;
        track.push(`${((Date.now() - t0) / 1000).toFixed(0)}s (${r1(p.x - o.x)},${r1(p.y - o.y)},${r1(p.z - o.z)}) h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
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
  const p = bot.entity.position;
  return { alive: !died, lowest: died ? 0 : r1(lowest), arrows, magic, started, lines, track, hurts, sealed: died ? [] : cobble(), end: `(${r1(p.x - o.x)}, ${r1(p.y - o.y)}, ${r1(p.z - o.z)})` };
}

/** The cobblestone the bot placed outside the cave (the stair's and the tunnel's cells, the halls). */
function cobbleUnderground(): string[] {
  const out: string[] = [];
  for (let x = -12; x <= 12; x++) for (let y = 1; y <= 28; y++) for (let z = -42; z <= 0; z++) if (h.nameAt(at(x, y, z)) === "cobblestone") out.push(`(${x},${y},${z})`);
  return out;
}

/** The trail's length (the flight underground goes back along it). */
const trailOf = (): number => ((arena.body.reflexes as unknown as { trail?: unknown[] }).trail ?? []).length;

async function runUnderground(kind: Case, ms = 60000): Promise<Outcome> {
  const bot = arena.bot;
  await site(kind);
  await gear();
  const foot = at(0, 1, 1);
  const probe = kind === "stair" ? at(0, 20, -18) : at(0, 1, -20);
  if (kind === "stair") {
    // From the hall at the stair's top down it into the cave, the reflexes on (they note the trail as it walks).
    const top = at(0, 25, -25);
    await h.run(`tp ${bot.username} ${top.x + 0.5} ${top.y} ${top.z + 0.5} 180 0`);
    await eventually(() => Math.abs(bot.entity.position.z - (top.z + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - top.y) < 0.1 && bot.entity.onGround, "the bot in the hall", 10000);
    await eventually(() => h.nameAt(probe) === "air" && h.nameAt(at(0, 1, 5)) === "air" && h.nameAt(at(2, 2, 0)) === "stone", "the site at the client", 10000);
    await bareAt(14);
    arena.body.reflexes.start();
    await bot.pathfinder.goto(new goals.GoalBlock(foot.x, foot.y, foot.z));
    await eventually(() => bot.entity.onGround, "on the ground at the foot", 3000);
  } else {
    await h.run(`tp ${bot.username} ${foot.x + 0.5} ${foot.y} ${foot.z + 0.5} ${TUNNEL_YAW} 0`);
    await eventually(() => Math.abs(bot.entity.position.z - (foot.z + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - foot.y) < 0.1 && bot.entity.onGround, "the bot in the cave", 10000);
    await eventually(() => h.nameAt(probe) === "air" && h.nameAt(at(0, 1, 5)) === "air" && h.nameAt(at(2, 2, 0)) === "stone", "the site at the client", 10000);
    await bareAt(14);
  }
  const trail = trailOf();
  // z1r-s8's: the bogged 2 east and 4 south of the stair's foot, the creeper 3.4 off.
  await summon("bogged", at(2, 1, 5), BOW);
  await summon("creeper", at(-3, 1, 4), "{PersistenceRequired:1b}");
  await eventually(() => named("bogged").length >= 1 && named("creeper").length >= 1, "the bogged and the creeper at the client", 8000);
  // Set on the bot as z1r-s8's was (the defend had fought it): hit once "by" it.
  const b = at(2, 1, 5);
  await h.run(`damage @e[type=minecraft:bogged,limit=1,sort=nearest,x=${b.x + 0.5},y=${b.y},z=${b.z + 0.5},distance=..2] 1 minecraft:player_attack by ${bot.username}`);
  if (kind !== "stair") arena.body.reflexes.start();
  const o = await watch(ms, S, cobbleUnderground);
  return { ...o, trail };
}

/** The night field: grass on dirt over stone, barriers round it (no roof), lit from above so that nothing spawns. */
async function field(): Promise<void> {
  const F = FIELD + 1;
  const a = nat(-F, -6, -F);
  const b = nat(F, 8, F);
  await h.run(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
  await h.run(`kill @e[type=!minecraft:player,x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}]`).catch(() => undefined);
  // In strips (a fill takes at most 32768 blocks).
  for (let z0 = -F; z0 <= F; z0 += 24) await fillSite(nat(-F, -6, z0), nat(F, 8, Math.min(F, z0 + 23)), "minecraft:air");
  await fillSite(nat(-F, -6, -F), nat(F, -6, F), "minecraft:stone");
  await fillSite(nat(-FIELD, -5, -FIELD), nat(FIELD, -2, FIELD), "minecraft:dirt");
  await fillSite(nat(-FIELD, -1, -FIELD), nat(FIELD, -1, FIELD), "minecraft:grass_block");
  for (const [lo, hi] of [
    [nat(-F, -5, -F), nat(-F, 4, F)],
    [nat(F, -5, -F), nat(F, 4, F)],
    [nat(-F, -5, -F), nat(F, 4, -F)],
    [nat(-F, -5, F), nat(F, 4, F)]
  ]) await fillSite(lo, hi, "minecraft:barrier");
  for (let x = -FIELD + 4; x <= FIELD; x += 8) for (let z = -FIELD + 4; z <= FIELD; z += 8) {
    const p = nat(x, 3, z);
    await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
  }
}

async function clearField(): Promise<void> {
  const F = FIELD + 1;
  const a = nat(-F, -6, -F);
  const b = nat(F, 8, F);
  await h.run(`kill @e[type=!minecraft:player,x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}]`).catch(() => undefined);
  for (let z0 = -F; z0 <= F; z0 += 24) await fillSite(nat(-F, -6, z0), nat(F, 8, Math.min(F, z0 + 23)), "minecraft:air").catch(() => undefined);
  await h.run(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
}

let startHealth = 0;

async function runNight(ms = 60000): Promise<Outcome> {
  const bot = arena.bot;
  await field();
  await gear();
  await arena.cmd("weather clear");
  const start = nat(0, 0, 0);
  await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (start.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - start.y) < 0.1 && bot.entity.onGround, "the bot on the field", 10000);
  await eventually(() => h.nameAt(nat(0, -1, 0)) === "grass_block" && h.nameAt(nat(30, -1, -30)) === "grass_block" && h.nameAt(nat(0, -3, 0)) === "dirt", "the field at the client", 10000);
  await bareAt(4);
  await arena.cmd("time set 14000");
  await eventually(() => Math.abs(bot.time.timeOfDay - 14000) < 200, "night at the client", 5000);
  forgetCaution(bot);
  // Untouchable while they are set on it (an arrow at 4 before the reflexes run is no measurement).
  await arena.cmd("effect give {bot} minecraft:resistance 10 255 true");
  await summon("skeleton", nat(-8, 0, 10), BOW);
  await summon("skeleton", nat(8, 0, 10), BOW);
  await summon("creeper", nat(0, 0, -16), "{PersistenceRequired:1b}");
  await eventually(() => named("skeleton").length >= 2 && named("creeper").length >= 1, "the skeletons and the creeper at the client", 8000);
  // Engaged already, as z1r-s8's were when it came up out of its stair (an arrow 0.3 s into the flight): each set on the
  // bot by a hit "by" it, and a moment to see it and draw (a skeleton shoots once it has seen its target for 1 s).
  for (const x of [-8, 8]) {
    const p = nat(x, 0, 10);
    await h.run(`damage @e[type=minecraft:skeleton,limit=1,sort=nearest,x=${p.x + 0.5},y=${p.y},z=${p.z + 0.5},distance=..2] 1 minecraft:player_attack by ${bot.username}`);
  }
  await sleep(1500);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await eventually(() => !Object.keys(bot.entity.effects ?? {}).length, "the resistance off at the client", 3000).catch(() => undefined);
  startHealth = r1(bot.health);
  // 7r: no quiet time left from the rep before (a dig-in's 60 s, reflexes.ts): 7r's hold lasts the whole watch.
  (arena.body.reflexes as unknown as { digInQuietUntil?: number }).digInQuietUntil = 0;
  arena.body.reflexes.start();
  const holeOrCobble = (): string[] => {
    const out: string[] = [];
    for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) for (let y = -4; y <= 1; y++) {
      const n = h.nameAt(nat(x, y, z));
      if (y < 0 && n === "air") out.push(`hole(${x},${y},${z})`);
      else if (n === "cobblestone" || (y === -1 && n === "dirt")) out.push(`${n}(${x},${y},${z})`);
    }
    return out;
  };
  const o = await watch(ms, N, holeOrCobble);
  return { ...o, trail: 0, end: `${o.end}, health at the start ${startHealth}` };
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
  forgetCaution(arena.bot);
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
}

before(async () => {
  arena = await openArena("SealAllBot");
  watchHealthLoss(arena.bot);
});

after(async () => {
  arena?.body.reflexes.stop();
  await clearSite().catch(() => undefined);
  if (wanted("night")) await clearField().catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  walledCells(arena.bot).length = 0;
  placedBlocks(arena.bot).length = 0;
  forgetCaution(arena.bot);
});

function report(t: { diagnostic(s: string): void }, kind: string, rep: number, o: Outcome): void {
  t.diagnostic(`${kind} rep ${rep}: ${o.alive ? `alive, lowest ${o.lowest}` : "DEAD"}; ${o.arrows} arrows, ${o.magic} magic; trail ${o.trail}; end ${o.end}; placed/dug ${o.sealed.length ? o.sealed.join(" ") : "none"}`);
  t.diagnostic(`${kind} rep ${rep} started: ${o.started.join(" | ")}`);
  t.diagnostic(`${kind} rep ${rep} lines: ${o.lines.map((l) => l.slice(0, 1200)).join(" | ")}`);
  t.diagnostic(`${kind} rep ${rep} hurts: ${o.hurts.join("; ")}`);
  t.diagnostic(`${kind} rep ${rep} track: ${o.track.join("; ")}`);
}

const STAIR_CELL = /^\(0,(\d+),(0|-\d+)\)$/;

describe("z1r-s8: bare, the creeper's flight up its own stair with a bogged shooting from below (7j)", () => {
  test("stair: the bot down its digDown stair into the cave, a bogged and a creeper there: the creeper's flight up it, a block behind it, alive with little lost", { skip: !wanted("stair") }, async (t) => {
    const outcomes: Outcome[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      const o = await runUnderground("stair");
      report(t, "STAIR", rep + 1, o);
      outcomes.push(o);
    }
    t.diagnostic(`SUMMARY stair alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}, arrows ${outcomes.map((o) => o.arrows).join(", ")}, magic ${outcomes.map((o) => o.magic).join(", ")}`);
    for (const o of outcomes) {
      assert.ok(o.trail >= 8, `the walk down noted a trail (${o.trail})`);
      assert.match(o.started.join(" | "), /flee: creeper|creeper_blast/, JSON.stringify(o.started));
      assert.ok(o.alive, `alive: ${o.hurts.join("; ")}`);
      assert.ok(o.lowest >= 8, `little lost (lowest ${o.lowest}): ${o.hurts.join("; ")}`);
      assert.ok(o.sealed.some((c) => STAIR_CELL.test(c) && Number(STAIR_CELL.exec(c)![2]) >= -23), `a block in the stair behind: ${o.sealed.join(" ")}; ${o.lines.join(" | ")}`);
      assert.ok(o.lines.some((l) => /^flee: .*sealed the passage/.test(l)), `the plain flight says so: ${o.lines.join(" | ")}`);
    }
  });

  test("tunnel: the bot in the cave by a one-wide tunnel two high (no trail), a bogged and a creeper: the open flight up it, its two cells behind filled, alive", { skip: !wanted("tunnel") }, async (t) => {
    const outcomes: Outcome[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      const o = await runUnderground("tunnel");
      report(t, "TUNNEL", rep + 1, o);
      outcomes.push(o);
    }
    t.diagnostic(`SUMMARY tunnel alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}, arrows ${outcomes.map((o) => o.arrows).join(", ")}, magic ${outcomes.map((o) => o.magic).join(", ")}`);
    for (const o of outcomes) {
      assert.match(o.started.join(" | "), /flee: creeper|creeper_blast/, JSON.stringify(o.started));
      assert.ok(o.alive, `alive: ${o.hurts.join("; ")}`);
      assert.ok(o.lowest >= 8, `little lost (lowest ${o.lowest}): ${o.hurts.join("; ")}`);
      assert.ok(o.sealed.some((c) => /^\(0,[12],(0|-\d+)\)$/.test(c)), `the tunnel sealed behind: ${o.sealed.join(" ")}; ${o.lines.join(" | ")}`);
      // The flight's own seal (take_cover's cover blocks are cobblestone in the tunnel too).
      assert.ok(o.lines.some((l) => /^flee: .*sealed the passage/.test(l)), `the plain flight says so: ${o.lines.join(" | ")}`);
    }
  });

  // Measured, not asserted (the choice of the default, docs/phases/7j.md): DIGIN_LOW_NIGHT=on against off.
  test("night: armed but bare at 4 at night on open grass, two skeletons 12.8 off and a creeper 16 off: the 60 s outcome (the low dig-in measured)", { skip: !wanted("night") }, async (t) => {
    const outcomes: Outcome[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      const o = await runNight();
      report(t, "NIGHT", rep + 1, o);
      outcomes.push(o);
    }
    t.diagnostic(`SUMMARY night (DIGIN_LOW_NIGHT=${process.env.DIGIN_LOW_NIGHT ?? "default"}) alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}, arrows ${outcomes.map((o) => o.arrows).join(", ")}`);
  });
});
