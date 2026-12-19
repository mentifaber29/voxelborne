// Server tests of round 7r (docs/phases/7r.md), the owner's answers of 2026-11-22.
//  A. The low dig-in at night, on by default, held until healed (else till the day): sealAll7j's "night" setting in a
//     field of its own (grass on dirt, barriers round it, no roof, lit so that nothing spawns): the bot armed but bare
//     at 4 at night, two skeletons with bows 12.8 off set on it, a creeper 16 off.
//     1. "healed": six cooked beef carried, the bar under 18: dug in, ate there, healed to 16 in the hole.
//     2. "cannot": nothing to eat, the bar at 10, the time 22,000 (the dawn near, so the test takes no whole night): held
//        until the day (not 45 s); a program asked for at 50 s waits for the hold's end.
//     3, 4 (a measure, only when named): "crowd", three zombies 11 to 12 off and no shooter; "armoured", full iron and a
//        shield at 4 with the skeletons: where the low dig-in does not dig, what the line's reactions do.
//  B. z1u-open-s7's dungeon (41.0 min, y -41): a cobblestone room 7 by 7 and 3 high in the dark under stone (a passage 3
//     wide off it to the west), the death's gear (a golden helmet, an iron chestplate, leggings and boots, a shield in
//     the off hand and two more, an iron sword and pickaxe, cobblestone, cooked porkchop), health 12 and the bar at 17:
//     5. "pair": two spiders 2.2 off, set on the bot;
//     6. "pairzombie": the same at 16 with a zombie beside them;
//     7. "three": three spiders (the flight stays);
//     8. "skeleton": two spiders and a skeleton with a bow (the flight stays);
//     9. "death" (only when named): z1u-open-s7 from its fall, at full health three zombies and the two spiders.
//    Round 22e2 (docs/phases/22e2.md; spiderPair.ts spiderPairKnobs.difficulty, SPIDERPAIR22E2=off for the line, a run each), the
//    pair's need read at the server's difficulty (easy here) where mineflayer's read "normal" (only when named, measures):
//     10. "pairzombie12": "pairzombie" at 12 (its need 11.8 on easy, 12.8 on normal);
//     11. "cavepair": two cave spiders at 8 (5.5 on easy, no poison; 10.5 on normal with its 5).
// The file imports nothing of round 7r, so the same file runs on the line (a frozen copy with this file copied in).
// ANSWERS7R names the cases (default all but the two measures), ANSWERS7R_REPS the reps (default 2), ANSWERS7R_EXPECT=after adds the
// round's assertions.
// Run with: npx tsx tools/coordinator/lockrun.ts 7 7r -- npx tsx --test --test-concurrency=1 src/body/answers7r.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ONLY = (process.env.ANSWERS7R ?? "healed,cannot,pair,pairzombie,three,skeleton").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.ANSWERS7R_REPS ?? 2);
const expectAfter = (process.env.ANSWERS7R_EXPECT ?? "").trim() === "after";
const r1 = (v: number): number => Math.round(v * 10) / 10;

// ---- the record of a run ------------------------------------------------------------------------------------------

interface Outcome {
  died: boolean;
  by: string;
  lowest: number;
  end: number;
  started: string[];
  lines: string[];
  hurts: string[];
  track: string[];
  /** When the dig-in's line came (s from the start), and the health then. */
  digEnd: number | null;
  digEndHealth: number | null;
  /** When a program asked for meanwhile started (s from the start). */
  programAt: number | null;
  where: string;
  left: string;
}

const living = (names: string[]): Entity[] => Object.values(arena.bot.entities).filter((e) => !!e.name && names.includes(e.name) && e.position && (e as { health?: number }).health !== 0 && e.isValid !== false);
const SPIDERS = ["spider", "cave_spider"];

/** The reflexes on for `ms` or until a death or `done`, everything noted; `at` runs once at its time (ms from the start). */
async function watch(ms: number, origin: { x: number; y: number; z: number }, done: (o: { digEnd: number | null; started: string[]; s: number; programAt: number | null }) => boolean, at?: { ms: number; run: () => void }): Promise<Outcome> {
  const bot = arena.bot;
  const t0 = Date.now();
  const sec = (): number => r1((Date.now() - t0) / 1000);
  const started: string[] = [];
  const hurts: string[] = [];
  const track: string[] = [];
  let died = false;
  let by = "";
  let lowest = bot.health;
  let last = bot.health;
  let digEnd: number | null = null;
  let digEndHealth: number | null = null;
  let programAt: number | null = null;
  const o = new Vec3(origin.x, origin.y, origin.z);
  const rel = (p: Vec3): string => `(${r1(p.x - o.x)},${r1(p.y - o.y)},${r1(p.z - o.z)})`;
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${sec()} ${data.name}: ${data.why.slice(0, 260)}`);
  };
  const onEnd = (data: { name: string; outcome?: string }): void => {
    if (data.name === "dig_in" && digEnd === null) {
      digEnd = sec();
      digEndHealth = r1(bot.health);
    }
  };
  const onProgram = (): void => {
    programAt ??= sec();
  };
  const onDeath = (): void => {
    died = true;
  };
  const onChat = (msg: { toString(): string }): void => {
    const s = msg.toString();
    if (s.includes(bot.username) && /slain|blown|died|killed|shot|starved/.test(s)) by = s;
  };
  const onHealth = (): void => {
    if (bot.health < last - 0.01) hurts.push(`${sec()} ${r1(last)}->${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
    last = bot.health;
    lowest = Math.min(lowest, bot.health);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("program_start" as never, onProgram as never);
  bot.on("death", onDeath);
  bot.on("message", onChat as never);
  bot.on("health", onHealth);
  const cursor = arena.body.events.cursor();
  let ran = false;
  try {
    arena.body.reflexes.start();
    let lastTrack = 0;
    while (Date.now() - t0 < ms && !died) {
      if (at && !ran && Date.now() - t0 >= at.ms) {
        ran = true;
        at.run();
      }
      if (done({ digEnd, started, s: sec(), programAt })) break;
      if (Date.now() - lastTrack >= 1000 && track.length < 200) {
        lastTrack = Date.now();
        const near = Object.values(bot.entities)
          .filter((e) => e !== bot.entity && e.position && e.isValid !== false && ["spider", "cave_spider", "zombie", "skeleton", "creeper"].includes(e.name ?? ""))
          .map((e) => `${e.name![0]}${e.id % 1000}@${r1(e.position.distanceTo(bot.entity.position))}`)
          .join(" ");
        track.push(`${sec()} ${rel(bot.entity.position)} h${r1(bot.health)} f${bot.food} t${bot.time.timeOfDay} ${arena.body.reflexes.reacting ?? "-"} [${near}]`);
      }
      await sleep(100);
    }
    await eventually(() => arena.body.reflexes.reacting === null || died, "the reaction over", 20000).catch(() => undefined);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("program_start" as never, onProgram as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("message", onChat as never);
    bot.removeListener("health", onHealth);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 700)] : []));
  const left = ["spider", "cave_spider", "zombie", "skeleton"].map((n) => `${n} ${living([n]).length}`).join(", ");
  const end = died ? 0 : r1(bot.health);
  const where = rel(bot.entity.position);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, lowest: died ? 0 : r1(lowest), end, started, lines, hurts, track, digEnd, digEndHealth, programAt, where, left };
}

function report(t: { diagnostic(s: string): void }, label: string, rep: number, o: Outcome): void {
  t.diagnostic(`${label} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}; dig-in ended ${o.digEnd ?? "-"} s at ${o.digEndHealth ?? "-"}; a program started ${o.programAt ?? "-"} s; at ${o.where}; left ${o.left}`);
  t.diagnostic(`${label} rep ${rep} started: ${o.started.join(" | ")}`);
  t.diagnostic(`${label} rep ${rep} lines: ${o.lines.join(" | ")}`);
  t.diagnostic(`${label} rep ${rep} hurts: ${o.hurts.join(" | ")}`);
  t.diagnostic(`${label} rep ${rep} track: ${o.track.join("; ")}`);
}

// ---- A: the night field ---------------------------------------------------------------------------------------------

/** The field's origin (the grass's top at N.y - 1): x and z -FIELD..FIELD. */
const N = { x: 7900, y: 150, z: 7800 };
const FIELD = 32;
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

/** Grass on dirt over stone, barriers round it (no roof), lit from above so that nothing spawns; every mob in it gone. */
async function field(): Promise<void> {
  const F = FIELD + 1;
  const a = nat(-F, -6, -F);
  const b = nat(F, 8, F);
  await h.run(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
  await h.run(`kill @e[type=!minecraft:player,x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}]`).catch(() => undefined);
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

/** The hunger bar to `food` or a little less (no regeneration under 18), then the health to `to` (magic, from full). */
async function lowAt(to: number, food: number): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => arena.bot.food <= food, `food ${food}`, 20000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await eventually(() => arena.bot.health >= 20, "full health", 8000).catch(() => undefined);
  await arena.cmd(`damage {bot} ${Math.max(1, Math.round(arena.bot.health - to))} minecraft:magic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`, 5000);
}

const BOW = `{PersistenceRequired:1b,CanPickUpLoot:0b,equipment:{mainhand:{id:"minecraft:bow",count:1}}}`;

async function summonAt(type: string, p: { x: number; y: number; z: number }, nbt = "{PersistenceRequired:1b}"): Promise<void> {
  const out = await summonArmed(h.run, `summon minecraft:${type} ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${nbt}`);
  assert.match(out, /Summoned/, out);
}

/** A mob for the night, at (x, z) of the field, set on the bot by a hit "by" it when `set`. */
interface NightMob {
  type: string;
  x: number;
  z: number;
  nbt?: string;
  set?: boolean;
}
/** sealAll7j's: two skeletons with bows 12.8 off, set on the bot; a creeper 16 off. */
const SKELETONS: NightMob[] = [{ type: "skeleton", x: -8, z: 10, nbt: BOW, set: true }, { type: "skeleton", x: 8, z: 10, nbt: BOW, set: true }, { type: "creeper", x: 0, z: -16 }];
/** The melee crowd with no shooter: three zombies 11 to 12 off, set on the bot. */
const ZOMBIES: NightMob[] = [{ type: "zombie", x: -6, z: 10, set: true }, { type: "zombie", x: 0, z: 12, set: true }, { type: "zombie", x: 6, z: 10, set: true }];

/** sealAll7j's night: the bot on the field at `health` with the bar at `food`, `time`; `mobs` (sealAll7j's skeletons and creeper by default); `wear` dresses it. */
async function night(kit: Array<[string, number]>, health: number, food: number, time: number, mobs: NightMob[] = SKELETONS, wear?: () => Promise<void>): Promise<void> {
  const bot = arena.bot;
  await field();
  for (const [item, n] of kit) await h.give(item, n);
  await arena.cmd("weather clear");
  const start = nat(0, 0, 0);
  await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (start.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - start.y) < 0.1 && bot.entity.onGround, "the bot on the field", 10000);
  await eventually(() => h.nameAt(nat(0, -1, 0)) === "grass_block" && h.nameAt(nat(20, -1, -20)) === "grass_block" && h.nameAt(nat(0, -3, 0)) === "dirt", "the field at the client", 10000);
  await lowAt(health, food);
  if (wear) await wear();
  await arena.cmd(`time set ${time}`);
  await eventually(() => Math.abs(bot.time.timeOfDay - time) < 200, "the time at the client", 5000);
  // Untouchable while they are set on it (an arrow before the reflexes run is no measurement).
  await arena.cmd("effect give {bot} minecraft:resistance 10 255 true");
  for (const m of mobs) await summonAt(m.type, nat(m.x, 0, m.z), m.nbt);
  await eventually(() => mobs.every((m) => living([m.type]).length >= mobs.filter((n) => n.type === m.type).length), "the mobs at the client", 8000);
  for (const m of mobs.filter((n) => n.set)) {
    const p = nat(m.x, 0, m.z);
    await h.run(`damage @e[type=minecraft:${m.type},limit=1,sort=nearest,x=${p.x + 0.5},y=${p.y},z=${p.z + 0.5},distance=..2] 1 minecraft:player_attack by ${bot.username}`);
  }
  await sleep(1500);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await eventually(() => !Object.keys(bot.entity.effects ?? {}).length, "the resistance off at the client", 3000).catch(() => undefined);
  // A fresh start for the dig-in: no quiet time left from the case or rep before (7j's 60 s after a dig-in, reflexes.ts).
  (arena.body.reflexes as unknown as { digInQuietUntil?: number }).digInQuietUntil = 0;
}

const below = (o: Outcome): boolean => /^\([-\d.]+,(-[\d.]+),/.test(o.where) && Number(/^\([-\d.]+,(-[\d.]+),/.exec(o.where)![1]) <= -1.5;

// ---- B: the dungeon -------------------------------------------------------------------------------------------------

/**
 * The arena stone from its floor to 7 over it, a cobblestone room x, z -3..3, 3 high (its floor mossy), a passage x -11..-4, z -1..1 off it; dark.
 * 22e4 (docs/phases/22e4.md section 5.1): to 7, not 5, so that the room reads below ground by its cover (gatherFood.ts undergroundAt:
 * DEEP_COVER 6 over the head's cell, as at y -41 under stone), not by the client's sky light after the fill, which read the open
 * sky's in some reps (the low-health flight's dead end, 20a's, is read only below ground).
 */
async function dungeon(): Promise<void> {
  await h.fill(arena.at(-12, 0, -12), arena.at(12, 7, 12), "stone");
  await h.fill(arena.at(-4, -1, -4), arena.at(4, 3, 4), "cobblestone");
  await h.fill(arena.at(-3, -1, -3), arena.at(3, -1, 3), "mossy_cobblestone");
  await h.fill(arena.at(-3, 0, -3), arena.at(3, 2, 3), "air");
  await h.fill(arena.at(-11, 0, -1), arena.at(-4, 2, 1), "air");
  await eventually(() => h.nameAt(arena.at(0, 3, 0)) === "cobblestone" && h.nameAt(arena.at(3, 1, 3)) === "air" && h.nameAt(arena.at(-10, 1, 0)) === "air" && h.nameAt(arena.at(4, 1, 0)) === "cobblestone", "the dungeon at the client", 8000);
}

/** The hunger bar to `food` or a little less, then the health to `health` (before the armour: magic). */
async function vitals(health: number, food: number): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => arena.bot.food <= food, `food ${food}`, 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  for (let i = 0; i < 6 && arena.bot.health > health + 0.5; i++) {
    await arena.cmd(`damage {bot} ${Math.max(1, Math.round(arena.bot.health - health))} minecraft:magic`);
    await sleep(300);
  }
  await eventually(() => arena.bot.health <= health + 0.5, `health ${health}`);
}

/** z1u-open-s7's gear: worn, the shield in the off hand, the rest carried. */
async function deathGear(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of [["iron_sword", 1], ["iron_pickaxe", 1], ["cobblestone", 64], ["cooked_porkchop", 8], ["shield", 2]] as Array<[string, number]>) await h.give(item, n);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[6]?.name === "iron_chestplate" && arena.bot.inventory.slots[5]?.name === "golden_helmet", "the gear worn");
}

async function dungeonRun(health: number, mobs: Array<{ type: string; x: number; z: number; nbt?: string }>, ms: number): Promise<Outcome> {
  const bot = arena.bot;
  await dungeon();
  await vitals(health, 17);
  await deathGear();
  await h.run(`tp ${bot.username} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5} -90 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (arena.origin.x + 0.5)) < 0.3 && bot.entity.onGround, "the bot in the room", 5000);
  // No hurt within the last 3 s at the start.
  await sleep(3500);
  for (const m of mobs) {
    const p = arena.at(m.x, 0, m.z);
    await summonAt(m.type, p, m.nbt ?? "{PersistenceRequired:1b}");
    // Set on the bot (as the death's were, after it whatever the light).
    await h.run(`damage @e[type=minecraft:${m.type},limit=1,sort=nearest,x=${p.x + 0.5},y=${p.y},z=${p.z + 0.5},distance=..2] 0.5 minecraft:player_attack by ${bot.username}`);
  }
  await eventually(() => mobs.every((m) => living([m.type]).length >= mobs.filter((n) => n.type === m.type).length), "the mobs at the client", 8000);
  return watch(ms, arena.origin, () => living([...SPIDERS, "zombie", "skeleton"]).length === 0);
}

// ---- the tests ------------------------------------------------------------------------------------------------------

before(async () => {
  arena = await openArena("Answers7rBot");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  arena?.body.reflexes.stop();
  if (want("healed") || want("cannot")) await clearField().catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  // 22e4 (docs/phases/22e4.md section 5.1): no rep walks back into an earlier rep's walls (breakOff.ts, 5n's reuse), the cells
  // gone with the room laid anew but the memory of them kept.
  walledCells(arena.bot).length = 0;
});

async function nextRep(): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await arena.reset();
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
}

const STONE_KIT: Array<[string, number]> = [["stone_sword", 1], ["stone_pickaxe", 1], ["cobblestone", 64]];
/** 8v (the owner's word: walled in by placing blocks, not by digging): with blocks the walls come first, so the dig-in's cases carry none (skeletons8v.itest "walls6", "wallscannot" for the walls). */
const DIG_KIT: Array<[string, number]> = STONE_KIT.filter(([name]) => name !== "cobblestone");
const digLine = (o: Outcome): string => o.lines.find((l) => l.startsWith("dig_in:")) ?? "";

describe("7r A: the low dig-in at night, held until healed, else till the day", () => {
  test(`healed: six cooked beef carried, health 4, the bar under 18, time 14,000: dug in, healed in the hole (${REPS} reps)`, { skip: !want("healed"), timeout: REPS * 260000 + 30000 }, async (t) => {
    const outs: Outcome[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      if (rep > 1) await nextRep();
      await night([...DIG_KIT, ["cooked_beef", 6]], 4, 16, 14000);
      // Over once the dig-in's hold is over; with no dig-in (the line's flights) after 60 s.
      const o = await watch(200000, N, (s) => (s.digEnd !== null && arena.body.reflexes.reacting === null) || (s.s >= 60 && !s.started.some((x) => / dig_in: /.test(x))));
      report(t, "HEALED", rep, o);
      outs.push(o);
    }
    t.diagnostic(`SUMMARY healed: alive ${outs.filter((o) => !o.died).length}/${outs.length}; dig-in ended ${outs.map((o) => `${o.digEnd ?? "-"} s at ${o.digEndHealth ?? "-"}`).join(", ")}; lowest ${outs.map((o) => o.lowest).join(", ")}`);
    if (expectAfter) {
      for (const o of outs) {
        assert.ok(!o.died, `alive: ${o.by} ${o.hurts.join(" | ")}`);
        assert.ok(o.started.some((s) => / dig_in: /.test(s)), `dug in: ${o.started.join(" | ")}`);
        assert.match(digLine(o), /healed/, digLine(o));
        assert.ok((o.digEndHealth ?? 0) >= 16, `healed to 16 (${o.digEndHealth}): ${digLine(o)}`);
        assert.ok(below(o), `in the hole at the end: ${o.where}`);
      }
    }
  });

  test(`cannot: nothing to eat, the bar at 10, health 4, time 22,000: held till the day, not 45 s; a program asked for at 50 s waits (${REPS} reps)`, { skip: !want("cannot"), timeout: REPS * 330000 + 30000 }, async (t) => {
    const outs: Outcome[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      if (rep > 1) await nextRep();
      await night(DIG_KIT, 4, 10, 22000);
      // At 50 s, a dig-in's hold under way: the next program asked for (as the model's would be), noted when it starts.
      let program: Promise<unknown> | null = null;
      let asked = false;
      const o = await watch(260000, N, (s) => (s.digEnd !== null && arena.body.reflexes.reacting === null && (program !== null ? s.programAt !== null || s.s > s.digEnd + 10 : s.s > 52)) || (s.s >= 60 && !s.started.some((x) => / dig_in: /.test(x))), {
        ms: 50000,
        run: () => {
          asked = true;
          if (arena.body.reflexes.reacting === "dig_in") program = arena.body.runProgram("return 1", { timeoutMs: 5000 }).catch((error) => error);
        }
      });
      t.diagnostic(`CANNOT rep ${rep}: a program asked for at 50 s: ${program ? "yes, the dig-in under way" : asked ? "no, no dig-in under way then" : "no"}`);
      if (program) await Promise.race([program, sleep(70000)]);
      report(t, "CANNOT", rep, o);
      outs.push(o);
    }
    t.diagnostic(`SUMMARY cannot: alive ${outs.filter((o) => !o.died).length}/${outs.length}; dig-in ended ${outs.map((o) => `${o.digEnd ?? "-"} s at ${o.digEndHealth ?? "-"}`).join(", ")}; the program started ${outs.map((o) => o.programAt ?? "-").join(", ")} s`);
    if (expectAfter) {
      for (const o of outs) {
        assert.ok(!o.died, `alive: ${o.by} ${o.hurts.join(" | ")}`);
        assert.match(digLine(o), /could not heal/, digLine(o));
        assert.match(digLine(o), /it is day/, digLine(o));
        assert.ok((o.digEnd ?? 0) >= 75, `held beyond 45 s (ended at ${o.digEnd} s): ${digLine(o)}`);
        assert.ok(!o.lines.some((l) => l.startsWith("settle_limit")), `not cut by the next program: ${o.lines.join(" | ")}`);
        assert.ok(o.programAt !== null && o.digEnd !== null && o.programAt >= o.digEnd - 1, `the program waited for the hold's end (program ${o.programAt} s, the hold ${o.digEnd} s)`);
      }
    }
  });
});

// Measured, not asserted (the trigger's reach, docs/phases/7r.md): what the bot does where the low dig-in does not dig.
describe("7r A: where the low dig-in does not dig (a measure)", () => {
  test(`crowd: three zombies 11 to 12 off at night, no shooter, health 4, six cooked beef (${REPS} reps)`, { skip: !want("crowd"), timeout: REPS * 200000 + 30000 }, async (t) => {
    const outs: Outcome[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      if (rep > 1) await nextRep();
      await night([...STONE_KIT, ["cooked_beef", 6]], 4, 16, 14000, ZOMBIES);
      const o = await watch(90000, N, (s) => s.digEnd !== null && arena.body.reflexes.reacting === null);
      report(t, "CROWD", rep, o);
      outs.push(o);
    }
    t.diagnostic(`SUMMARY crowd: alive ${outs.filter((o) => !o.died).length}/${outs.length}; lowest ${outs.map((o) => o.lowest).join(", ")}; end ${outs.map((o) => o.end).join(", ")}`);
  });

  test(`armoured: full iron and a shield, an iron sword, health 4, six cooked beef, the two skeletons and the creeper (${REPS} reps)`, { skip: !want("armoured"), timeout: REPS * 200000 + 30000 }, async (t) => {
    const outs: Outcome[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      if (rep > 1) await nextRep();
      await night([["iron_sword", 1], ["stone_pickaxe", 1], ["cobblestone", 64], ["cooked_beef", 6]], 4, 16, 14000, SKELETONS, async () => {
        await h.wearIron();
        await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
        await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the iron worn");
      });
      const o = await watch(90000, N, (s) => s.digEnd !== null && arena.body.reflexes.reacting === null);
      report(t, "ARMOURED", rep, o);
      outs.push(o);
    }
    t.diagnostic(`SUMMARY armoured: alive ${outs.filter((o) => !o.died).length}/${outs.length}; lowest ${outs.map((o) => o.lowest).join(", ")}; end ${outs.map((o) => o.end).join(", ")}`);
  });
});

const PAIR_WHY = /no flight shakes a spider/;

describe("7r B: z1u-open-s7's dungeon, two spiders against the death's gear", () => {
  // The spiders (1.4 wide) summoned a cell in from the wall: summoned against it, one's axis went into the wall's cell
  // and it suffocated there in 8 s (the chain's first run: "killed none; none of them about", both spiders dead).
  // "death" is a measure (alive asserted only): with two zombies or more about the pair rule does not apply (one slow mob beside them at most).
  const cases: Array<{ name: string; health: number; mobs: Array<{ type: string; x: number; z: number; nbt?: string }>; fought: boolean; measure?: boolean }> = [
    { name: "pair", health: 12, mobs: [{ type: "spider", x: 2, z: -1 }, { type: "spider", x: 2, z: 1 }], fought: true },
    { name: "pairzombie", health: 16, mobs: [{ type: "spider", x: 2, z: -1 }, { type: "spider", x: 2, z: 1 }, { type: "zombie", x: 2, z: 3 }], fought: true },
    { name: "three", health: 12, mobs: [{ type: "spider", x: 2, z: -1 }, { type: "spider", x: 2, z: 1 }, { type: "spider", x: 0, z: 2 }], fought: false },
    { name: "skeleton", health: 12, mobs: [{ type: "spider", x: 2, z: -1 }, { type: "spider", x: 2, z: 1 }, { type: "skeleton", x: 1, z: 3, nbt: BOW }], fought: false },
    // z1u-open-s7 from its fall (only when named): full health, three zombies and the two spiders at once.
    { name: "death", health: 20, mobs: [{ type: "zombie", x: -2, z: -2 }, { type: "zombie", x: -2, z: 2 }, { type: "zombie", x: 0, z: 3 }, { type: "spider", x: 2, z: -1 }, { type: "spider", x: 2, z: 1 }], fought: false, measure: true },
    // 22e2 (only when named, measures): where the difficulty read changes the decision on easy.
    { name: "pairzombie12", health: 12, mobs: [{ type: "spider", x: 2, z: -1 }, { type: "spider", x: 2, z: 1 }, { type: "zombie", x: 2, z: 3 }], fought: true, measure: true },
    { name: "cavepair", health: 8, mobs: [{ type: "cave_spider", x: 2, z: -1 }, { type: "cave_spider", x: 2, z: 1 }], fought: true, measure: true }
  ];
  for (const c of cases) {
    test(`${c.name}: health ${c.health}, ${c.mobs.map((m) => m.type).join(", ")} (${REPS} reps)`, { skip: !want(c.name), timeout: REPS * 150000 + 30000 }, async (t) => {
      const outs: Outcome[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        if (rep > 1) await nextRep();
        const o = await dungeonRun(c.health, c.mobs, 60000);
        report(t, c.name.toUpperCase(), rep, o);
        outs.push(o);
      }
      t.diagnostic(`SUMMARY ${c.name}: deaths ${outs.filter((o) => o.died).length}/${outs.length}; lowest ${outs.map((o) => o.lowest).join(", ")}; end ${outs.map((o) => o.end).join(", ")}; left ${outs.map((o) => o.left).join(" / ")}`);
      if (expectAfter) {
        for (const o of outs) {
          if (c.measure) {
            assert.ok(!o.died, `alive: ${o.by} ${o.hurts.join(" | ")}`);
          } else if (c.fought) {
            assert.ok(!o.died, `alive: ${o.by} ${o.hurts.join(" | ")}`);
            assert.ok(living(SPIDERS).length === 0 && /^spider 0, cave_spider 0/.test(o.left), `both spiders dead: ${o.left}`);
            assert.ok(o.started.some((s) => PAIR_WHY.test(s)), `the pair stood against: ${o.started.join(" | ")}`);
            assert.ok(!o.started.some((s) => / flee(_group)?: .*spider/.test(s)), `no flight from them: ${o.started.join(" | ")}`);
          } else {
            assert.ok(!o.started.some((s) => PAIR_WHY.test(s)), `no pair stand: ${o.started.join(" | ")}`);
            assert.ok(o.started.some((s) => / (flee|flee_group|take_cover|break_off): /.test(s)), `the flight stays: ${o.started.join(" | ")}`);
          }
        }
      }
    });
  }
});
