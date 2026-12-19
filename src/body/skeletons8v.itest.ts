// Server tests of round 8v (docs/phases/8v.md), the owner's word of 2026-11-23: the bot against skeletons in every
// situation, measured and secured. A field of grass on dirt (barriers round it, lit so that nothing spawns) by night or
// by day (the skeletons fire-resistant: they do not burn), or a closed cave pocket under stone; the bot in full iron, a
// shield in the off hand and two more carried, an iron sword, 64 cobblestone, a stone pickaxe, 8 cooked beef, at full
// health; N skeletons with bows (1 to 5) on an arc 10 off in front of it, set on it. The reflexes alone (no model), up
// to 90 s or until every skeleton is dead.
// SKEL8V names the cases ("<setting><n>": night1..night5, day1..day5, cave1..cave5; default the ones the suite keeps,
// below), SKEL8V_REPS the reps (default 1), SKEL8V_EXPECT=after adds the round's assertions.
// The file imports nothing of round 8v, so the same file runs on the line (a frozen copy with this file copied in).
// Run with: npx tsx tools/coordinator/lockrun.ts 5 8v -- npx tsx --test --test-concurrency=1 src/body/skeletons8v.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const DEFAULT_CASES = "night1,night2,night3,night5,day2,cave3,walls6,wallscannot,noblocks6,run9,group5h12,fight2h12,up1x2,up2stepx2,up2wallx2";
const ONLY = (process.env.SKEL8V ?? DEFAULT_CASES).split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.SKEL8V_REPS ?? 1);
const expectAfter = (process.env.SKEL8V_EXPECT ?? "").trim() === "after";
const r1 = (v: number): number => Math.round(v * 10) / 10;

export interface Outcome {
  died: boolean;
  by: string;
  start: number;
  lowest: number;
  end: number;
  kills: number;
  /** Seconds until every skeleton was dead, or null. */
  allDeadAt: number | null;
  seconds: number;
  /** Seconds in the guard reaction (the shield up, standing). */
  guardS: number;
  /** Seconds the bot stood (moved under 0.5 in a second) with a skeleton alive. */
  stoodS: number;
  hits: number;
  /** Hits taken in a flight (flee_group, flee). */
  flightHits: number;
  started: string[];
  ended: string[];
  hurts: string[];
  track: string[];
  where: string;
  /** When a program asked for meanwhile started (s), or null. */
  programAt: number | null;
  /** Seconds the bot looked down (pitch under -0.8, about 45 degrees) with a skeleton alive over it (a block up or more). */
  lookDownS: number;
}

const living = (names: string[]): Entity[] => Object.values(arena.bot.entities).filter((e) => !!e.name && names.includes(e.name) && e.position && (e as { health?: number }).health !== 0 && e.isValid !== false);

async function watch(ms: number, origin: { x: number; y: number; z: number }, total: number, at?: { ms: number; run: () => void }): Promise<Outcome> {
  const bot = arena.bot;
  const t0 = Date.now();
  const sec = (): number => r1((Date.now() - t0) / 1000);
  const started: string[] = [];
  const ended: string[] = [];
  const hurts: string[] = [];
  const track: string[] = [];
  let died = false;
  let by = "";
  const start = r1(bot.health);
  let lowest = bot.health;
  let last = bot.health;
  let hits = 0;
  let guardFrom: number | null = null;
  let guardMs = 0;
  let allDeadAt: number | null = null;
  const o = new Vec3(origin.x, origin.y, origin.z);
  const rel = (p: Vec3): string => `(${r1(p.x - o.x)},${r1(p.y - o.y)},${r1(p.z - o.z)})`;
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${sec()} ${data.name}: ${data.why.slice(0, 200)}`);
    if (data.name === "guard") guardFrom = Date.now();
  };
  const onEnd = (data: { name: string; outcome?: string }): void => {
    ended.push(`${sec()} ${data.name}: ${(data.outcome ?? "").slice(0, 200)}`);
    if (data.name === "guard" && guardFrom !== null) {
      guardMs += Date.now() - guardFrom;
      guardFrom = null;
    }
  };
  const onDeath = (): void => {
    died = true;
  };
  let programAt: number | null = null;
  const onProgram = (): void => {
    programAt ??= sec();
  };
  let ran = false;
  const onChat = (msg: { toString(): string }): void => {
    const s = msg.toString();
    if (s.includes(bot.username) && /slain|blown|died|killed|shot|starved/.test(s)) by = s;
  };
  const onHealth = (): void => {
    if (bot.health < last - 0.01 && bot.health > 0) {
      hits += 1;
      const shield = bot.inventory.slots[45]?.name === "shield" ? (bot.usingHeldItem ? "up" : "down") : "none";
      hurts.push(`${sec()} ${r1(last)}->${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"} shield ${shield}`);
    }
    last = bot.health;
    lowest = Math.min(lowest, bot.health);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("death", onDeath);
  bot.on("message", onChat as never);
  bot.on("health", onHealth);
  bot.on("program_start" as never, onProgram as never);
  let stoodMs = 0;
  let lookDownMs = 0;
  let lastSample = Date.now();
  let lastPos = bot.entity.position.clone();
  let lastStep = Date.now();
  try {
    arena.body.reflexes.start();
    let lastTrack = 0;
    while (Date.now() - t0 < ms && !died) {
      if (at && !ran && Date.now() - t0 >= at.ms) {
        ran = true;
        at.run();
      }
      const alive = living(["skeleton"]).length;
      const now = Date.now();
      if (living(["skeleton"]).some((e) => e.position.y - bot.entity.position.y >= 0.9) && bot.entity.pitch < -0.8) lookDownMs += now - lastSample;
      lastSample = now;
      if (alive === 0) {
        allDeadAt ??= sec();
        if (arena.body.reflexes.reacting === null) break;
      }
      if (Date.now() - lastStep >= 1000) {
        if (alive > 0 && bot.entity.position.distanceTo(lastPos) < 0.5) stoodMs += Date.now() - lastStep;
        lastPos = bot.entity.position.clone();
        lastStep = Date.now();
      }
      if (Date.now() - lastTrack >= 1000 && track.length < 120) {
        lastTrack = Date.now();
        const near = living(["skeleton", "creeper", "zombie"])
          .map((e) => `${e.name![0]}${e.id % 1000}@${r1(e.position.distanceTo(bot.entity.position))}`)
          .join(" ");
        track.push(`${sec()} ${rel(bot.entity.position)} h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"} [${near}]`);
      }
      await sleep(100);
    }
    await eventually(() => arena.body.reflexes.reacting === null || died, "the reaction over", 20000).catch(() => undefined);
  } finally {
    if (guardFrom !== null) guardMs += Date.now() - guardFrom;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("message", onChat as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("program_start" as never, onProgram as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const kills = total - living(["skeleton"]).length;
  const end = died ? 0 : r1(bot.health);
  const where = rel(bot.entity.position);
  const seconds = sec();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  const flightHits = hurts.filter((x) => / (flee_group|flee) shield /.test(x)).length;
  return { died, by, start, lowest: died ? 0 : r1(lowest), end, kills, allDeadAt, seconds, guardS: r1(guardMs / 1000), stoodS: r1(stoodMs / 1000), hits, flightHits, started, ended, hurts, track, where, programAt, lookDownS: r1(lookDownMs / 1000) };
}

function report(t: { diagnostic(s: string): void }, label: string, rep: number, o: Outcome): void {
  t.diagnostic(`${label} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, from ${o.start}, lowest ${o.lowest}, ${o.hits} hits (${o.flightHits} in flights); kills ${o.kills}${o.allDeadAt !== null ? ` (all by ${o.allDeadAt} s)` : ""}; ${o.seconds} s; guard ${o.guardS} s, stood ${o.stoodS} s, looked down ${o.lookDownS} s; at ${o.where}`);
  t.diagnostic(`${label} rep ${rep} started: ${o.started.join(" | ")}`);
  t.diagnostic(`${label} rep ${rep} ended: ${o.ended.join(" | ")}`);
  t.diagnostic(`${label} rep ${rep} hurts: ${o.hurts.join(" | ")}`);
  t.diagnostic(`${label} rep ${rep} track: ${o.track.join("; ")}`);
}

// ---- the places -----------------------------------------------------------------------------------------------------

/** The field's (and the pocket's) origin: the floor's top at N.y - 1. */
const N = { x: 7300, y: 150, z: 7100 };
const FIELD = 24;
/** The cave pocket: x, z -POCKET..POCKET, POCKET_H high, under stone. */
const POCKET = 11;
const POCKET_H = 5;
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

const F = FIELD + 1;
const SITE_LO = nat(-F, -6, -F);
const SITE_HI = nat(F, 10, F);

async function clearSite(): Promise<void> {
  await h.run(`kill @e[type=!minecraft:player,x=${SITE_LO.x},y=${SITE_LO.y},z=${SITE_LO.z},dx=${SITE_HI.x - SITE_LO.x},dy=${SITE_HI.y - SITE_LO.y},dz=${SITE_HI.z - SITE_LO.z}]`).catch(() => undefined);
  for (let z0 = -F; z0 <= F; z0 += 16) await fillSite(nat(-F, -6, z0), nat(F, 10, Math.min(F, z0 + 15)), "minecraft:air");
}

/** Grass on dirt over stone, barriers round it (no roof), lit so that nothing spawns. */
async function field(): Promise<void> {
  await h.run(`forceload add ${SITE_LO.x} ${SITE_LO.z} ${SITE_HI.x} ${SITE_HI.z}`);
  await clearSite();
  await fillSite(nat(-F, -6, -F), nat(F, -6, F), "minecraft:stone");
  await fillSite(nat(-FIELD, -5, -FIELD), nat(FIELD, -2, FIELD), "minecraft:dirt");
  await fillSite(nat(-FIELD, -1, -FIELD), nat(FIELD, -1, FIELD), "minecraft:grass_block");
  for (const [lo, hi] of [
    [nat(-F, -5, -F), nat(-F, 6, F)],
    [nat(F, -5, -F), nat(F, 6, F)],
    [nat(-F, -5, -F), nat(F, 6, -F)],
    [nat(-F, -5, F), nat(F, 6, F)]
  ]) await fillSite(lo, hi, "minecraft:barrier");
  for (let x = -FIELD + 4; x <= FIELD; x += 8) for (let z = -FIELD + 4; z <= FIELD; z += 8) {
    const p = nat(x, 3, z);
    await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
  }
}

/** A closed pocket under stone: stone round it all, its floor stone, lit so that nothing spawns. */
async function pocket(): Promise<void> {
  await h.run(`forceload add ${SITE_LO.x} ${SITE_LO.z} ${SITE_HI.x} ${SITE_HI.z}`);
  await clearSite();
  await fillSite(nat(-POCKET - 3, -4, -POCKET - 3), nat(POCKET + 3, POCKET_H + 3, POCKET + 3), "minecraft:stone");
  await fillSite(nat(-POCKET, 0, -POCKET), nat(POCKET, POCKET_H - 1, POCKET), "minecraft:air");
  for (let x = -POCKET + 3; x <= POCKET; x += 6) for (let z = -POCKET + 3; z <= POCKET; z += 6) {
    const p = nat(x, POCKET_H - 1, z);
    await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
  }
}

/** The hunger bar full, the health full. */
async function fresh(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:saturation 2 255 true");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => arena.bot.health >= 20 && arena.bot.food >= 20, "full health and bar", 8000).catch(() => undefined);
}

const BOW = `{PersistenceRequired:1b,CanPickUpLoot:0b,equipment:{mainhand:{id:"minecraft:bow",count:1}}}`;

async function summonAt(type: string, p: { x: number; y: number; z: number }, nbt = "{PersistenceRequired:1b}"): Promise<void> {
  const out = await summonArmed(h.run, `summon minecraft:${type} ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${nbt}`);
  assert.match(out, /Summoned/, out);
}

/** N skeletons on an arc DIST off in front of the bot (+z), 120 degrees wide at most. */
const DIST = 10;
function arc(n: number): Array<{ x: number; z: number }> {
  const spread = n === 1 ? 0 : Math.min(240, 60 * (n - 1));
  const out: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < n; i++) {
    const deg = n === 1 ? 0 : -spread / 2 + (spread * i) / (n - 1);
    const rad = (deg * Math.PI) / 180;
    out.push({ x: Math.round(Math.sin(rad) * DIST), z: Math.round(Math.cos(rad) * DIST) });
  }
  return out;
}

const KIT: Array<[string, number]> = [["iron_sword", 1], ["shield", 2], ["cobblestone", 64], ["stone_pickaxe", 1], ["cooked_beef", 8]];

type Setting = "night" | "day" | "cave";

async function scene(setting: Setting, n: number, opts: { health?: number; blocks?: boolean; gear?: "full" | "part" | "none"; food?: boolean; time?: number } = {}): Promise<Array<{ x: number; z: number }>> {
  const bot = arena.bot;
  if (setting === "cave") await pocket();
  else await field();
  for (const [item, count] of KIT) if ((opts.blocks !== false || item !== "cobblestone") && (opts.food !== false || item !== "cooked_beef")) await h.give(item, count);
  await arena.cmd("weather clear");
  const start = setting === "cave" ? nat(0, 0, -POCKET + 2) : nat(0, 0, -6);
  await h.run(`tp ${arena.bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (start.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - start.y) < 0.1 && bot.entity.onGround, "the bot in place", 10000);
  await eventually(() => (setting === "cave" ? h.nameAt(nat(0, -1, 0)) === "stone" && h.nameAt(nat(0, POCKET_H, 0)) === "stone" : h.nameAt(nat(0, -1, 0)) === "grass_block"), "the place at the client", 10000);
  // Full iron; "part": an iron chestplate and boots (8 points); "none": no armour. A shield in the off hand always.
  const gear = opts.gear ?? "full";
  if (gear === "full") await h.wearIron();
  if (gear === "part") for (const [slot, item] of [["chest", "iron_chestplate"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && (gear === "none" || bot.inventory.slots[6]?.name === "iron_chestplate") && (gear !== "full" || bot.inventory.slots[5]?.name === "iron_helmet"), "the gear worn");
  const time = opts.time ?? (setting === "day" ? 6000 : 14000);
  await arena.cmd(`time set ${time}`);
  await eventually(() => Math.abs(bot.time.timeOfDay - time) < 200, "the time at the client", 5000);
  await fresh();
  if (opts.health !== undefined && opts.health < 20) {
    // The bar to 16 (no healing under 18, the saturation gone), then the health (magic, from full).
    await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
    await eventually(() => bot.food <= 16, "food 16", 20000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
    await arena.cmd(`damage {bot} ${Math.round((bot.health - opts.health) * 2) / 2} minecraft:magic`);
    await eventually(() => bot.health <= opts.health! + 0.5, `health ${opts.health}`, 5000);
    // The set-up's loss out of the 5 s the fast-loss read looks back over (reflexes.ts FAST_LOSS_MS).
    await sleep(5500);
  }
  // Untouchable while they are set on it.
  await arena.cmd("effect give {bot} minecraft:resistance 10 255 true");
  const spots = arc(n).map((p) => ({ x: p.x, z: p.z + (setting === "cave" ? -POCKET + 2 : -6) }));
  for (const p of spots) await summonAt("skeleton", nat(p.x, 0, p.z), BOW);
  await eventually(() => living(["skeleton"]).length >= n, "the skeletons at the client", 8000);
  if (setting === "day") await h.run(`effect give @e[type=minecraft:skeleton,x=${SITE_LO.x},y=${SITE_LO.y},z=${SITE_LO.z},dx=${SITE_HI.x - SITE_LO.x},dy=${SITE_HI.y - SITE_LO.y},dz=${SITE_HI.z - SITE_LO.z}] minecraft:fire_resistance infinite 0 true`);
  for (const p of spots) {
    const q = nat(p.x, 0, p.z);
    await h.run(`damage @e[type=minecraft:skeleton,limit=1,sort=nearest,x=${q.x + 0.5},y=${q.y},z=${q.z + 0.5},distance=..2] 0.5 minecraft:player_attack by ${bot.username}`);
  }
  await sleep(1500);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await eventually(() => !Object.keys(bot.entity.effects ?? {}).length, "the resistance off at the client", 3000).catch(() => undefined);
  await sleep(300);
  return spots;
}

before(async () => {
  arena = await openArena("Skel8vBot");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  arena?.body.reflexes.stop();
  await clearSite().catch(() => undefined);
  await h.run(`forceload remove ${SITE_LO.x} ${SITE_LO.z} ${SITE_HI.x} ${SITE_HI.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

async function nextRep(): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await arena.reset();
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
}

const SETTINGS: Setting[] = ["night", "day", "cave"];

describe("8v: N skeletons against full iron, a shield and an iron sword", () => {
  for (const setting of SETTINGS) {
    for (let n = 1; n <= 8; n++) {
      const name = `${setting}${n}`;
      test(`${name}: ${n} skeleton${n === 1 ? "" : "s"} 10 off, ${setting === "cave" ? "a closed pocket under stone" : setting === "day" ? "open ground by day" : "open ground by night"} (${REPS} reps)`, { skip: !want(name), timeout: REPS * 150000 + 30000 }, async (t) => {
        const outs: Outcome[] = [];
        for (let rep = 1; rep <= REPS; rep++) {
          if (rep > 1) await nextRep();
          const at = setting === "cave" ? nat(0, 0, -POCKET + 2) : nat(0, 0, -6);
          await scene(setting, n);
          const o = await watch(90000, at, n);
          report(t, name.toUpperCase(), rep, o);
          outs.push(o);
        }
        t.diagnostic(`SUMMARY ${name}: alive ${outs.filter((o) => !o.died).length}/${outs.length}; lowest ${outs.map((o) => o.lowest).join(", ")}; kills ${outs.map((o) => o.kills).join(", ")} of ${n}; all dead by ${outs.map((o) => o.allDeadAt ?? "-").join(", ")} s; hits ${outs.map((o) => o.hits).join(", ")} (in flights ${outs.map((o) => o.flightHits).join(", ")}); guard ${outs.map((o) => o.guardS).join(", ")} s; stood ${outs.map((o) => o.stoodS).join(", ")} s`);
        if (expectAfter) {
          for (const o of outs) {
            assert.ok(!o.died, `alive: ${o.by} ${o.hurts.join(" | ")}`);
            if (n <= FIGHT_MAX) {
              // The cycle: every one killed, no standing guard.
              assert.ok(o.started.some((s) => / fight_shooters: /.test(s)), `the fight's cycle: ${o.started.join(" | ")}`);
              assert.equal(o.kills, n, `all killed: ${o.ended.join(" | ")}`);
              assert.ok(o.guardS <= 3, `no standing guard (${o.guardS} s): ${o.started.join(" | ")}`);
            } else {
              // More than a few: away from the group at once.
              assert.match(o.started[0] ?? "", / flee_group: .*away from the group at once/, o.started.join(" | "));
            }
          }
        }
      });
    }
  }
});

/** The round's fightMax (shooterFight.ts shooterKnobs: the most measured), here as a number: the file imports nothing of round 8v. */
const FIGHT_MAX = 8;

describe("8v: the limits by health: the flight, the walls by placing blocks", () => {
  const cases: Array<{ name: string; setting: Setting; n: number; health: number; blocks: boolean; what: string }> = [
    { name: "fight2h12", setting: "night", n: 2, health: 12, blocks: true, what: "health 12 by night (above the run's 9 for two): the fight's cycle" },
    { name: "group5h12", setting: "night", n: 5, health: 12, blocks: true, what: "health 12 by night (the run's 13.5 for five): away from them at once" },
    { name: "walls6", setting: "night", n: 2, health: 6, blocks: true, what: "health 6 by night, 64 cobblestone: walled in by placing blocks, not dug in" },
    { name: "walls6day", setting: "day", n: 2, health: 6, blocks: true, what: "health 6 by day, 64 cobblestone: walled in by placing blocks" },
    { name: "walls6cave", setting: "cave", n: 2, health: 6, blocks: true, what: "health 6 in the pocket, 64 cobblestone: walled in by placing blocks" },
    { name: "noblocks6", setting: "night", n: 2, health: 6, blocks: false, what: "health 6 by night, no blocks: the night's dig-in (the line's)" },
    { name: "run9", setting: "night", n: 2, health: 9, blocks: true, what: "health 9 by night: the flight at once" }
  ];
  for (const c of cases) {
    test(`${c.name}: ${c.n} skeletons 10 off, ${c.what} (${REPS} reps)`, { skip: !want(c.name), timeout: REPS * 170000 + 30000 }, async (t) => {
      const outs: Outcome[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        if (rep > 1) await nextRep();
        const at = c.setting === "cave" ? nat(0, 0, -POCKET + 2) : nat(0, 0, -6);
        await scene(c.setting, c.n, { health: c.health, blocks: c.blocks });
        const o = await watch(90000, at, c.n);
        report(t, c.name.toUpperCase(), rep, o);
        outs.push(o);
      }
      t.diagnostic(`SUMMARY ${c.name}: alive ${outs.filter((o) => !o.died).length}/${outs.length}; lowest ${outs.map((o) => o.lowest).join(", ")}; end ${outs.map((o) => o.end).join(", ")}; hits ${outs.map((o) => o.hits).join(", ")} (in flights ${outs.map((o) => o.flightHits).join(", ")}); first ${outs.map((o) => (o.started[0] ?? "-").slice(0, 60)).join(" / ")}`);
      if (expectAfter) {
        for (const o of outs) {
          assert.ok(!o.died, `alive: ${o.by} ${o.hurts.join(" | ")}`);
          if (c.name.startsWith("walls")) {
            assert.ok(o.started.some((s) => / break_off: .*walled in at once with blocks/.test(s)), `walled in by blocks: ${o.started.join(" | ")}`);
            assert.ok(!o.started.some((s) => / dig_in: /.test(s)), `not dug in: ${o.started.join(" | ")}`);
          } else if (c.name === "noblocks6") {
            assert.ok(!o.started.some((s) => / break_off: .*walled in at once/.test(s)), `no walls without blocks: ${o.started.join(" | ")}`);
          } else if (c.name === "run9" || c.name === "group5h12") {
            assert.match(o.started[0] ?? "", / flee_group: health [\d.]+\/20 with \d skeletons in sight \(run at [\d.]+ for them\): away from them at once/, o.started.join(" | "));
          } else if (c.name === "fight2h12") {
            assert.match(o.started[0] ?? "", / fight_shooters: /, o.started.join(" | "));
            assert.equal(o.kills, c.n, `both killed: ${o.ended.join(" | ")}`);
          }
        }
      }
    });
  }
});

// Measures by name only ("<setting><n>h<health>", e.g. night3h10): n skeletons at a health below full (the bar at 16), for
// the limits' measurements (docs/phases/8v.md); the knobs SKELETON_RUN_AT and SKELETON_WALLS_AT set what the fix does there.
describe("8v: measures at a health below full (by name only)", () => {
  for (const name of ONLY) {
    const m = /^(night|day|cave)(\d)(?:h([\d.]+))?(?:g(none|part))?$/.exec(name);
    if (!m || (m[3] === undefined && m[4] === undefined)) continue;
    const setting = m[1] as Setting;
    const n = Number(m[2]);
    const health = m[3] === undefined ? 20 : Number(m[3]);
    const gear = (m[4] ?? "full") as "full" | "part" | "none";
    test(`${name}: ${n} skeletons 10 off at health ${health}, ${gear} armour (${REPS} reps)`, { timeout: REPS * 170000 + 30000 }, async (t) => {
      const outs: Outcome[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        if (rep > 1) await nextRep();
        const at = setting === "cave" ? nat(0, 0, -POCKET + 2) : nat(0, 0, -6);
        await scene(setting, n, { health, gear });
        const o = await watch(90000, at, n);
        report(t, name.toUpperCase(), rep, o);
        outs.push(o);
      }
      t.diagnostic(`SUMMARY ${name}: alive ${outs.filter((o) => !o.died).length}/${outs.length}; lowest ${outs.map((o) => o.lowest).join(", ")}; end ${outs.map((o) => o.end).join(", ")}; kills ${outs.map((o) => o.kills).join(", ")} of ${n}; hits ${outs.map((o) => o.hits).join(", ")} (in flights ${outs.map((o) => o.flightHits).join(", ")}); first ${outs.map((o) => (o.started[0] ?? "-").slice(0, 50)).join(" / ")}`);
    });
  }
});

// 7r's hold in the walls (the owner's word of 2026-11-22: "if he cannot heal, he should wait until it is day"; 2026-11-23:
// walled in by placing blocks): two skeletons, health 4, 64 cobblestone, nothing to eat, the bar at 16, the time 22,500
// (the day at 24,500, 100 s on, so the test takes no whole night): walled in, held until the day; a program asked for at
// 50 s waits for the hold's end.
describe("8v: the walls held as 7r's hold: until the day when it cannot heal", () => {
  test(`wallscannot: 2 skeletons, health 4, blocks, no food, time 22,500 (${REPS} reps)`, { skip: !want("wallscannot"), timeout: REPS * 230000 + 30000 }, async (t) => {
    const outs: Array<Outcome & { asked: boolean }> = [];
    for (let rep = 1; rep <= REPS; rep++) {
      if (rep > 1) await nextRep();
      const at = nat(0, 0, -6);
      await scene("night", 2, { health: 4, blocks: true, food: false, time: 22500 });
      let program: Promise<unknown> | null = null;
      // The program's start noted past the watch (it waits for the hold), and the reaction's whole line (the trace's end is cut at 200).
      const cursor = arena.body.events.cursor();
      const t0 = Date.now();
      let programAt: number | null = null;
      const onProgram = (): void => {
        programAt ??= Math.round((Date.now() - t0) / 100) / 10;
      };
      arena.bot.on("program_start" as never, onProgram as never);
      const o = await watch(150000, at, 2, {
        ms: 50000,
        run: () => {
          if (arena.body.reflexes.reacting === "break_off") program = arena.body.runProgram("return 1", { timeoutMs: 5000 }).catch((error) => error);
        }
      });
      if (program) await Promise.race([program, sleep(60000)]);
      arena.bot.removeListener("program_start" as never, onProgram as never);
      const line = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name === "break_off" ? [String(e.detail)] : [])).find((d) => /walled in/.test(d)) ?? "";
      report(t, "WALLSCANNOT", rep, o);
      t.diagnostic(`WALLSCANNOT rep ${rep}: a program asked for at 50 s: ${program ? `yes, started at ${programAt ?? "-"} s` : "no break_off under way then"}; the walls' line: ${line.slice(0, 600)}`);
      outs.push({ ...o, asked: program !== null, programAt, line } as Outcome & { asked: boolean; line: string });
    }
    if (expectAfter) {
      for (const o of outs as Array<Outcome & { asked: boolean; line: string }>) {
        assert.ok(!o.died, `alive: ${o.by} ${o.hurts.join(" | ")}`);
        assert.ok(o.started.some((s) => / break_off: .*walled in at once with blocks/.test(s)), `walled in by blocks: ${o.started.join(" | ")}`);
        assert.match(o.line, /could not heal/, o.line);
        assert.match(o.line, /it is day/, o.line);
        const end = o.ended.find((s) => / break_off: .*walled in/.test(s)) ?? "";
        const endAt = Number(end.split(" ")[0]);
        assert.ok(endAt >= 75, `held to the day, beyond 45 s (ended at ${endAt} s): ${end}`);
        assert.ok(o.asked && o.programAt !== null && o.programAt >= endAt - 1, `the program waited for the hold's end (program ${o.programAt} s, the hold ${endAt} s)`);
      }
    }
  });
});

// The owner's word of 2026-11-24 (translated): "add more tests for skeleton fights: once he stood a block below two
// skeletons that shot at him; he blocked, but then just looked at the ground several times instead of attacking; he seems to
// have trouble with height differences in this reflex." z7d-s3 (90.7 to 91.2 min): skeletons at y 29 to 29.8 over the bot at
// 26 to 28, 2 to 5 off. A ledge of stone on the night field in front of the bot (x -10..10, z 2..14), 1 or 2 high, with a
// step up in front of it or a sheer face; one or two skeletons on it 4 to 6 off. The cycle must look and strike at their
// height (no look at the ground: "looked down" counts the seconds with the pitch under 45 degrees down and a skeleton over the
// bot) and get up to them where a player would (the step, else a pillar).
describe("8v: skeletons above the bot (a ledge, a step)", () => {
  const cases: Array<{ name: string; height: number; step: boolean; n: number }> = [
    { name: "up1x2", height: 1, step: false, n: 2 },
    { name: "up2stepx2", height: 2, step: true, n: 2 },
    { name: "up2wallx2", height: 2, step: false, n: 2 },
    { name: "up2wallx1", height: 2, step: false, n: 1 }
  ];
  for (const c of cases) {
    test(`${c.name}: ${c.n} skeleton${c.n === 1 ? "" : "s"} on a ledge ${c.height} up, ${c.step ? "a step up in front" : "a sheer face"} (${REPS} reps)`, { skip: !want(c.name), timeout: REPS * 150000 + 30000 }, async (t) => {
      const outs: Outcome[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        if (rep > 1) await nextRep();
        await field();
        await fillSite(nat(-10, 0, 2), nat(10, c.height - 1, 14), "minecraft:stone");
        if (c.step) await h.run(`setblock ${nat(0, 0, 1).x} ${nat(0, 0, 1).y} ${nat(0, 0, 1).z} minecraft:stone`);
        const bot = arena.bot;
        for (const [item, count] of KIT) await h.give(item, count);
        await arena.cmd("weather clear");
        const start = nat(0, 0, -1);
        await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 0 0`);
        await eventually(() => Math.abs(bot.entity.position.z - (start.z + 0.5)) < 0.3 && bot.entity.onGround, "the bot in place", 10000);
        await eventually(() => h.nameAt(nat(0, c.height - 1, 4)) === "stone", "the ledge at the client", 10000);
        await h.wearIron();
        await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
        await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet", "the gear worn");
        await arena.cmd("time set 14000");
        await eventually(() => Math.abs(bot.time.timeOfDay - 14000) < 200, "the time at the client", 5000);
        await fresh();
        await arena.cmd("effect give {bot} minecraft:resistance 10 255 true");
        const spots = [{ x: -2, z: 4 }, { x: 2, z: 6 }].slice(0, c.n);
        for (const p of spots) await summonAt("skeleton", nat(p.x, c.height, p.z), BOW);
        await eventually(() => living(["skeleton"]).length >= c.n, "the skeletons at the client", 8000);
        for (const p of spots) {
          const q = nat(p.x, c.height, p.z);
          await h.run(`damage @e[type=minecraft:skeleton,limit=1,sort=nearest,x=${q.x + 0.5},y=${q.y},z=${q.z + 0.5},distance=..2] 0.5 minecraft:player_attack by ${bot.username}`);
        }
        await sleep(1500);
        await arena.cmd("effect clear {bot} minecraft:resistance");
        await eventually(() => !Object.keys(bot.entity.effects ?? {}).length, "the resistance off at the client", 3000).catch(() => undefined);
        await sleep(300);
        const o = await watch(90000, start, c.n);
        report(t, c.name.toUpperCase(), rep, o);
        outs.push(o);
      }
      t.diagnostic(`SUMMARY ${c.name}: alive ${outs.filter((o) => !o.died).length}/${outs.length}; lowest ${outs.map((o) => o.lowest).join(", ")}; kills ${outs.map((o) => o.kills).join(", ")} of ${c.n}; all dead by ${outs.map((o) => o.allDeadAt ?? "-").join(", ")} s; hits ${outs.map((o) => o.hits).join(", ")}; looked down ${outs.map((o) => o.lookDownS).join(", ")} s; guard ${outs.map((o) => o.guardS).join(", ")} s`);
      if (expectAfter) {
        for (const o of outs) {
          assert.ok(!o.died, `alive: ${o.by} ${o.hurts.join(" | ")}`);
          assert.equal(o.kills, c.n, `all killed: ${o.ended.join(" | ")}`);
          assert.ok(o.lookDownS <= 1, `no look at the ground (${o.lookDownS} s looked down): ${o.ended.join(" | ")}`);
        }
      }
    });
  }
});
