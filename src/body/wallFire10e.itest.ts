// Server tests of round 10e (docs/phases/10e.md): the walls among many blazes and the fire at the feet. z9x-s6 (line
// 8914121, 249.0 min, "fireballed by Blaze"): at a fortress's throne, a program attacking blaze after blaze among up to ten,
// the crowd break-off at health 16 ("7.7 lost in 5 s, 10 shooters in sight"), three of its wall cells held by blazes, cut
// 2.4 s later by "standing in fire" with no block placed; out_of_fire out in 0.5 s, burning; the next break-off at health 9
// ("on fire, 8 shooters in sight") placed its first block after 5.7 s, dead at once. Full iron with a golden helmet, a
// shield, a stone sword, netherrack.
//  "crowd": the arena's floor nether bricks, z9x-s6's gear, ten blazes kept (three in the east, west and north wall cells at
//    the start, seven round at 5 to 8 off and 2 to 4 up; while fewer than ten live within 24, one more each second: in an
//    open wall cell when fewer than KEEP_AT_HAND (2) are within 2.5 of the bot, as the throne's spawner put them there,
//    else every other second at a far spot), a hurt of CROWD_HURT (5, magic) at the start (the run's 20 to 16 before its
//    break-off came by the blazes' blows), the reflexes on and the run's program (mc.attack at the nearest blaze within 5,
//    again and again) until the first break-off; a fire set at the bot's feet FIRE_MS (800) after that break-off begins (the
//    run's fireball's fire); then the reflexes alone to 45 s after it. Recorded: the reactions (start, why, end), the walls' notes, the blocks
//    placed (when), the first moment the 8 wall cells round the bot stand (from the first break-off), the health then, the
//    lowest, a death, the time in fire, the hurts by kind, the fire punched out.
//  "low" (10e's addition: the low-health break-off among many blazes; the line's crowd rep that died through it): health 11.6
//    with no regeneration (food 15) and no fast loss (the hurt more than 5 s before), nine blazes kept (three in its wall
//    cells), alight, the reflexes and the program as in "crowd"; the first break-off the low-health one ("health 12/20 with
//    blaze ... blocks away, on fire, N shooters in sight"); the fire at its feet 0.8 s into it. Asserted as "crowd", and that the
//    first break-off is the low-health one.
//  "few": two blazes at range, the crowd break-off brought on by a hurt (magic, 7), the fire at its feet as in "crowd": with
//    two blazes the fire's cut stays (out_of_fire first), on the line and the fix alike.
//  "lava": six blazes kept, the crowd break-off as in "crowd", a lava source at the feet instead of the fire: the lava's cut
//    stays (escape_lava), the walls are not closed round the lava.
// Asserted (MEASURE=1: nothing): "crowd": alive to the end, the walls closed, no break-off cut by "standing in fire"; "few": its
// break-off cut by "standing in fire" and out_of_fire next; "lava": its break-off cut by "in lava", escape_lava next, the bot
// not walled in with lava in its cell. WALLFIRE10E a comma list of the cases (all by default), WALLFIRE10E_REPS the reps (1).
// Needs a running server (under lockrun); natural spawning off while it runs (spawn_mobs, set back after).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { inventoryCount } from "./items";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.WALLFIRE10E_REPS ?? 1);
const ONLY = (process.env.WALLFIRE10E ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const MEASURE = !!process.env.MEASURE;
/** The fire (or the lava) at the feet this long after the first break-off began (z9x-s6: the cut came 2.35 s in). */
const FIRE_MS = Number(process.env.FIRE_MS ?? 800);
/** Watched this long after the first break-off began. */
const AFTER_MS = Number(process.env.AFTER_MS ?? 45000);
/** No break-off within this long: the rep ends, said so. */
const NO_BREAK_OFF_MS = 60000;

let arena: Arena;
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("WallFire10e");
  await arena.cmd("difficulty easy");
  await arena.cmd("tick unfreeze");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("gamerule mob_griefing true").catch(() => undefined);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const SIDES: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const FIRES = new Set(["fire", "soul_fire"]);

/** The 8 wall cells round the bot's cell solid. */
function sealed(): boolean {
  const bot = arena.bot;
  const feet = bot.entity.position.floored();
  return [0, 1].every((dy) => SIDES.every(([dx, dz]) => bot.blockAt(feet.offset(dx, dy, dz))?.boundingBox === "block"));
}

/** A fire (or lava) block in a cell the bot's body overlaps. */
function bodyIn(names: Set<string>): boolean {
  const bot = arena.bot;
  const p = bot.entity.position;
  for (let x = Math.floor(p.x - 0.3); x <= Math.floor(p.x + 0.3 - 1e-6); x++) {
    for (let z = Math.floor(p.z - 0.3); z <= Math.floor(p.z + 0.3 - 1e-6); z++) {
      for (let y = Math.floor(p.y); y <= Math.floor(p.y + 1.8 - 1e-6); y++) if (names.has(bot.blockAt(new Vec3(x, y, z))?.name ?? "")) return true;
    }
  }
  return false;
}

const blazesNear = (within = 20): number => Object.values(arena.bot.entities).filter((e) => e.name === "blaze" && e.position && e.position.distanceTo(arena.bot.entity.position) <= within).length;

/** z9x-s6's gear at 248.86 min: a golden helmet, iron chestplate, leggings and boots, a shield, a stone sword, netherrack, porkchops. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of [["stone_sword", 1], ["cooked_porkchop", 6], ["netherrack", 64], ["netherrack", 64]] as const) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "netherrack") === 128 && inventoryCount(bot, "stone_sword") === 1, "the kit", 8000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the shield in the off hand", 5000);
  await readyShield(bot).catch(() => false);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
}

/** A fresh rep: the arena rebuilt, its floor nether bricks (a fireball's fire burns a few seconds on it, as at a fortress). */
async function freshRep(): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await arena.reset();
  await run(`fill ${arena.at(-12, -1, -12).x} ${arena.at(-12, -1, -12).y} ${arena.at(-12, -1, -12).z} ${arena.at(12, -1, 12).x} ${arena.at(12, -1, 12).y} ${arena.at(12, -1, 12).z} minecraft:nether_bricks`);
  const state = arena.body.reflexes as unknown as { lastHold: unknown; fleeQuietUntil: number };
  state.lastHold = null;
  state.fleeQuietUntil = 0;
  await kit();
  await eventually(() => arena.bot.health >= 20, "full health", 8000);
}

async function summonBlaze(dx: number, dy: number, dz: number, exact = false): Promise<void> {
  const p = arena.at(0, 0, 0);
  const x = exact ? p.x + dx : p.x + dx + 0.5;
  const z = exact ? p.z + dz : p.z + dz + 0.5;
  await run(`summon minecraft:blaze ${x} ${p.y + dy} ${z} {PersistenceRequired:1b}`);
}

/** Three in the east, west and north wall cells (z9x-s6's first plan: "east a blaze in it, west a blaze in it, ... north a blaze in it"). */
const AT_HAND: Array<[number, number, number]> = [[1.5, 0.1, 0.5], [-0.5, 0.1, 0.5], [0.5, 0.1, -0.5]];
const ROUND: Array<[number, number, number]> = [[7, 3, 0], [-7, 3, 2], [0, 4, 7], [5, 2, -6], [-5, 3, -6], [6, 4, 6], [-6, 2, 6], [7, 4, -7]];
/** Where the keeper brings one more (the spawner's next), far off. */
const FAR: Array<[number, number, number]> = [[10, 4, 10], [-10, 4, 10], [10, 4, -10], [-10, 4, -10], [0, 5, 10], [0, 5, -10]];

interface Hurt {
  t: number;
  type: string;
  by?: string;
  health: number;
  reaction: string | null;
}

interface Rep {
  name: string;
  breakOffs: Array<{ t: number; why: string; end?: string; endT?: number }>;
  reactions: string[];
  walls: string[];
  placed: number[];
  closedAt: number | null;
  closedHealth: number | null;
  closedBlocks: number | null;
  startHealth: number | null;
  lowest: number;
  died: number | null;
  inFireMs: number;
  inFireAfterClosedMs: number;
  inLavaMs: number;
  hurts: Hurt[];
  punched: boolean;
  endHealth: number;
  endSealed: boolean;
  set: string;
  blazesKept: number;
  /** The first break-off's start, s from the rep's start (every other time here is from the rep's start too). */
  firstAt: number | null;
}

/**
 * One rep: `blazes` the positions at the start, `keep` how many the keeper keeps, `hurt` health taken at the start (magic),
 * `put` what is set at the feet once the break-off has run FIRE_MS ("fire", "lava", or none).
 */
async function oneRep(name: string, setup: { atHand: Array<[number, number, number]>; round: Array<[number, number, number]>; keep: number; hurt?: number; put: "fire" | "lava" | null; program: boolean; keepAtHand?: number; low?: number }): Promise<Rep> {
  await freshRep();
  const bot = arena.bot;
  const t0 = Date.now();
  let first: number | null = null;
  const rep: Rep = { name, breakOffs: [], reactions: [], walls: [], placed: [], closedAt: null, closedHealth: null, closedBlocks: null, startHealth: null, lowest: 20, died: null, inFireMs: 0, inFireAfterClosedMs: 0, inLavaMs: 0, hurts: [], punched: false, endHealth: 0, endSealed: false, set: "", blazesKept: 0, firstAt: null };
  const rel = (): number => Math.round((Date.now() - t0) / 10) / 100;
  const onStart = (d: { name: string; why: string }): void => {
    if (d.name === "break_off") {
      if (first === null) {
        first = Date.now();
        rep.firstAt = rel();
        rep.startHealth = Math.round(bot.health * 10) / 10;
      }
      rep.breakOffs.push({ t: rel(), why: d.why });
    }
    rep.reactions.push(`${rel()} start ${d.name}: ${d.why.slice(0, 140)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    if (d.name === "break_off") {
      const last = rep.breakOffs[rep.breakOffs.length - 1];
      if (last && last.end === undefined) {
        last.end = d.outcome.slice(0, 200);
        last.endT = rel();
      }
    }
    rep.reactions.push(`${rel()} end ${d.name}: ${d.outcome.slice(0, 160)}`);
  };
  const onWalls = (what: string): void => {
    rep.walls.push(`${rel()} ${String(what).slice(0, 220)}`);
    if (/punched out/.test(String(what))) rep.punched = true;
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceDirectId: number }): void => {
    if (p.entityId !== bot.entity.id) return;
    const direct = p.sourceDirectId > 0 ? bot.entities[p.sourceDirectId - 1] : undefined;
    rep.hurts.push({ t: rel(), type: DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId), by: direct?.name, health: Math.round(bot.health * 10) / 10, reaction: arena.body.reflexes.reacting });
  };
  let dead = false;
  const onDeath = (): void => {
    dead = true;
    rep.died = rel();
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot._client.on("damage_event", onDamage);
  bot.once("death", onDeath);
  let keeper: NodeJS.Timeout | null = null;
  let sampler: NodeJS.Timeout | null = null;
  try {
    // "low": the health down to `low` with no regeneration (food 15) more than 5 s before the blazes come (no fast loss: the
    // crowd break-off's 6 in 5 s not met), so the low-health break-off is the first.
    if (setup.low !== undefined) {
      await arena.cmd("effect give {bot} minecraft:hunger 6 255 true");
      await eventually(() => bot.food <= 15, "food down to 15", 20000);
      await arena.cmd("effect clear {bot} minecraft:hunger");
      await arena.cmd(`damage {bot} ${20 - setup.low} minecraft:magic`);
      await eventually(() => bot.health <= setup.low! + 0.2, `health ${setup.low}`, 5000);
      await sleep(5500);
      // Alight (the run's "on fire"): a fire block at its feet for a moment, out again before the blazes come (their blows
      // before the reflexes start kept short).
      const feet = bot.entity.position.floored();
      await run(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:fire`);
      await eventually(() => onFire(bot.entity), "on fire", 5000).catch(() => undefined);
      await run(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:air`);
    }
    for (const [dx, dy, dz] of setup.atHand) await summonBlaze(dx, dy, dz, true);
    for (const [dx, dy, dz] of setup.round) await summonBlaze(dx, dy, dz);
    const total = setup.atHand.length + setup.round.length;
    await eventually(() => blazesNear() >= total, `the ${total} blazes`, 8000);
    let next = 0;
    let tick = 0;
    keeper = setInterval(() => {
      if (dead || !bot.entity) return;
      tick++;
      // z9x-s6's throne: the spawner beside the bot brought them into its wall cells ("east a blaze in it, west ..."). Kept at
      // hand (`keepAtHand` within 2.5 of the bot) in a wall cell still open at the feet and the head, one a second.
      const cell = bot.entity.position.floored();
      const atHand = Object.values(bot.entities).filter((e) => e.name === "blaze" && e.position && e.position.distanceTo(bot.entity.position.offset(0, 0.9, 0)) <= 2.5).length;
      if (setup.keepAtHand && atHand < setup.keepAtHand && blazesNear(24) < setup.keep) {
        const open = SIDES.filter(([dx, dz]) => [0, 1].every((dy) => bot.blockAt(cell.offset(dx, dy, dz))?.name === "air"));
        if (open.length > 0) {
          const [dx, dz] = open[tick % open.length];
          rep.blazesKept++;
          void run(`summon minecraft:blaze ${cell.x + dx + 0.5} ${cell.y + 0.1} ${cell.z + dz + 0.5} {PersistenceRequired:1b}`).catch(() => undefined);
          return;
        }
      }
      if (tick % 2 === 1 || blazesNear(24) >= setup.keep) return;
      const [dx, dy, dz] = FAR[next++ % FAR.length];
      rep.blazesKept++;
      void summonBlaze(dx, dy, dz).catch(() => undefined);
    }, 1000);
    let lastSample = Date.now();
    let blocks = inventoryCount(bot, "netherrack");
    sampler = setInterval(() => {
      const now = Date.now();
      const dt = now - lastSample;
      lastSample = now;
      if (dead || !bot.entity || bot.health <= 0) return;
      rep.lowest = Math.min(rep.lowest, Math.round(bot.health * 10) / 10);
      const inFire = bodyIn(FIRES);
      if (inFire) rep.inFireMs += dt;
      if (bodyIn(new Set(["lava"]))) rep.inLavaMs += dt;
      const n = inventoryCount(bot, "netherrack");
      // Not the inventory's loss at a death (the drop of all of it at once).
      if (n < blocks && blocks - n <= 4) for (let i = 0; i < blocks - n; i++) rep.placed.push(rel());
      blocks = n;
      if (first !== null && sealed()) {
        if (rep.closedAt === null) {
          rep.closedAt = rel();
          rep.closedHealth = Math.round(bot.health * 10) / 10;
          rep.closedBlocks = rep.placed.length;
        } else if (inFire) rep.inFireAfterClosedMs += dt;
      }
    }, 100);
    arena.body.reflexes.start();
    if (setup.hurt) await arena.cmd(`damage {bot} ${setup.hurt} minecraft:magic`);
    // The run's program until the first break-off (the model observed after it): the nearest blaze within 5 attacked.
    const program = (async (): Promise<void> => {
      while (setup.program && first === null && !dead && Date.now() - t0 < NO_BREAK_OFF_MS) {
        await arena.body.reflexes.settled();
        if (first !== null || dead) break;
        const result = await arena.body.runProgram("const b = mc.nearbyEntities({ maxDistance: 5, name: 'blaze' })[0]; if (!b) { await mc.wait(500); return 'no close blaze'; } const r = await mc.attack(b.id, { timeoutMs: 45000 }); return r;", { timeoutMs: 50000 });
        if (result.status !== "ok") await sleep(300);
      }
    })();
    await eventually(() => first !== null || dead, "the first break-off", NO_BREAK_OFF_MS).catch(() => undefined);
    if (first !== null && setup.put && !dead) {
      await sleep(Math.max(0, FIRE_MS - (Date.now() - first)));
      const feet = bot.entity.position.floored();
      const was = bot.blockAt(feet)?.name;
      if (was === "air") rep.set = `${await run(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:${setup.put}`)} at ${rel()} s (${feet.x}, ${feet.y}, ${feet.z})`;
      else rep.set = `not set: ${was} at the feet at ${rel()} s`;
    }
    const end = (first ?? t0) + (first !== null ? AFTER_MS : 0);
    while (Date.now() < end && !dead) await sleep(100);
    await program.catch(() => undefined);
    rep.endHealth = dead ? 0 : Math.round(bot.health * 10) / 10;
    rep.endSealed = !dead && sealed();
  } finally {
    if (keeper) clearInterval(keeper);
    if (sampler) clearInterval(sampler);
    arena.body.reflexes.stop();
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("death", onDeath);
    await arena.body.reflexes.settled();
    await run(`kill @e[type=minecraft:blaze,x=${arena.at(0, 0, 0).x},y=${arena.at(0, 0, 0).y},z=${arena.at(0, 0, 0).z},distance=..40]`).catch(() => undefined);
  }
  return rep;
}

function show(rep: Rep, i: number): void {
  const kinds = new Map<string, number>();
  for (const x of rep.hurts) kinds.set(x.type, (kinds.get(x.type) ?? 0) + 1);
  const firstOff = rep.breakOffs[0];
  const from = rep.firstAt ?? 0;
  const after = (t: number | null): number | null => (t === null ? null : Math.round((t - from) * 100) / 100);
  const line = {
    rep: i,
    died: after(rep.died),
    firstAt: rep.firstAt,
    startHealth: rep.startHealth,
    firstBreakOff: firstOff ? `${firstOff.why} -> ${firstOff.end ?? "(running)"} at ${after(firstOff.endT ?? null)}` : "none",
    breakOffs: rep.breakOffs.length,
    cutByFire: rep.breakOffs.filter((b) => /standing in fire/.test(b.end ?? "")).length,
    outOfFire: rep.reactions.filter((r) => / start out_of_fire/.test(r)).length,
    closedAfter: after(rep.closedAt),
    closedHealth: rep.closedHealth,
    closedBlocks: rep.closedBlocks,
    placed: rep.placed.map((t) => after(t)),
    lowest: rep.lowest,
    endHealth: rep.endHealth,
    endSealed: rep.endSealed,
    inFireS: Math.round(rep.inFireMs / 100) / 10,
    inFireAfterClosedS: Math.round(rep.inFireAfterClosedMs / 100) / 10,
    inLavaS: Math.round(rep.inLavaMs / 100) / 10,
    punched: rep.punched,
    hurts: Object.fromEntries(kinds),
    set: rep.set,
    blazesKept: rep.blazesKept
  };
  console.log(`WALLFIRE10E ${rep.name} ${JSON.stringify(line)}`);
  console.log(`WALLFIRE10E ${rep.name} REACTIONS ${JSON.stringify(rep.reactions)}`);
  console.log(`WALLFIRE10E ${rep.name} WALLS ${JSON.stringify(rep.walls)}`);
  console.log(`WALLFIRE10E ${rep.name} HURTS ${JSON.stringify(rep.hurts)}`);
}

describe("the walls among many blazes and the fire at the feet (10e)", { skip: !want("crowd") }, () => {
  test("crowd: z9x-s6's gear among ten blazes kept, three in its wall cells, a fire at its feet in the break-off: the walls go on, closed, the fire punched out, alive", { timeout: REPS * 150000 }, async () => {
    const reps: Rep[] = [];
    for (let i = 0; i < REPS; i++) {
      const rep = await oneRep("crowd", { atHand: AT_HAND, round: ROUND.slice(0, 7), keep: 10, hurt: Number(process.env.CROWD_HURT ?? 5), put: "fire", program: true, keepAtHand: Number(process.env.KEEP_AT_HAND ?? 2) });
      show(rep, i + 1);
      reps.push(rep);
    }
    if (MEASURE) return;
    for (const rep of reps) {
      assert.ok(rep.breakOffs.length > 0, `no break-off: ${JSON.stringify(rep.reactions)}`);
      assert.equal(rep.breakOffs.filter((b) => /standing in fire/.test(b.end ?? "")).length, 0, `a break-off cut by the fire: ${JSON.stringify(rep.breakOffs)}`);
      assert.equal(rep.died, null, `died: ${JSON.stringify(rep.reactions)}`);
      assert.ok(rep.closedAt !== null, `the walls never closed: ${JSON.stringify(rep.walls)}`);
    }
  });
});

describe("the low-health break-off among many blazes and the fire at the feet (10e)", { skip: !want("low") }, () => {
  test("low: the line's death in this test (\"health 12/20 with blaze 1.2 blocks away, on fire, 9 shooters in sight\"): health 11.6 with no fast loss, alight, nine blazes kept (three in its wall cells), a fire at its feet in the break-off: the walls go on, closed, alive", { timeout: REPS * 150000 }, async () => {
    const reps: Rep[] = [];
    for (let i = 0; i < REPS; i++) {
      const rep = await oneRep("low", { atHand: AT_HAND, round: ROUND.slice(0, 6), keep: 9, low: Number(process.env.LOW_HEALTH ?? 15), put: "fire", program: true, keepAtHand: Number(process.env.KEEP_AT_HAND ?? 2) });
      show(rep, i + 1);
      reps.push(rep);
    }
    if (MEASURE) return;
    for (const rep of reps) {
      assert.ok(rep.breakOffs.length > 0, `no break-off: ${JSON.stringify(rep.reactions)}`);
      assert.match(rep.breakOffs[0].why, /with blaze [\d.]+ blocks away, (on fire, )?\d+ shooters in sight/, `the first break-off the low-health one: ${JSON.stringify(rep.reactions)}`);
      assert.equal(rep.breakOffs.filter((b) => /standing in fire/.test(b.end ?? "")).length, 0, `a break-off cut by the fire: ${JSON.stringify(rep.breakOffs)}`);
      assert.equal(rep.died, null, `died: ${JSON.stringify(rep.reactions)}`);
      assert.ok(rep.closedAt !== null, `the walls never closed: ${JSON.stringify(rep.walls)}`);
    }
  });
});

describe("two blazes and the fire at the feet (10e)", { skip: !want("few") }, () => {
  test("few: two blazes at range, the crowd break-off by a hurt, a fire at its feet: cut by the fire, out_of_fire first (as before)", { timeout: REPS * 120000 }, async () => {
    const reps: Rep[] = [];
    for (let i = 0; i < REPS; i++) {
      const rep = await oneRep("few", { atHand: [], round: [[7, 3, 0], [-7, 3, 2]], keep: 2, hurt: 7, put: "fire", program: true });
      show(rep, i + 1);
      reps.push(rep);
    }
    if (MEASURE) return;
    for (const rep of reps) {
      assert.ok(rep.breakOffs.length > 0, `no break-off: ${JSON.stringify(rep.reactions)}`);
      assert.match(rep.breakOffs[0].end ?? "", /standing in fire/, JSON.stringify(rep.reactions));
      assert.ok(rep.reactions.some((r) => / start out_of_fire/.test(r)), JSON.stringify(rep.reactions));
    }
  });
});

describe("many blazes and lava at the feet (10e)", { skip: !want("lava") }, () => {
  test("lava: six blazes kept, a lava source at its feet in the break-off: cut by the lava, escape_lava, never walled in with lava in its cell", { timeout: REPS * 150000 }, async () => {
    const reps: Rep[] = [];
    for (let i = 0; i < REPS; i++) {
      const rep = await oneRep("lava", { atHand: [], round: ROUND.slice(0, 6), keep: 6, hurt: 7, put: "lava", program: true });
      show(rep, i + 1);
      reps.push(rep);
    }
    if (MEASURE) return;
    for (const rep of reps) {
      assert.ok(rep.breakOffs.length > 0, `no break-off: ${JSON.stringify(rep.reactions)}`);
      assert.match(rep.breakOffs[0].end ?? "", /in lava/, JSON.stringify(rep.reactions));
      assert.ok(rep.reactions.some((r) => / start escape_lava/.test(r)), JSON.stringify(rep.reactions));
      assert.ok(rep.inLavaMs < 4000, `in lava ${rep.inLavaMs} ms`);
    }
  });
});
