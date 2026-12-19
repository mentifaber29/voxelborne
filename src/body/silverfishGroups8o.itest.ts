// Round 8o, the owner's word (2026-11-23): "Other silverfish he should kill if he can, since they are usually one hit and
// not too dangerous if you kill them quickly, a group of a few too. ... run some tests of how many he can fight without gear
// and with gear, with a sword in both cases, and how much damage he takes." The measure: groups of 1, 2, 3, 4, 6 and 8
// silverfish, summoned round the bot at hand in a room ("hand") or down a one-wide passage 8 to 12 off, coming at it one
// after another ("passage"), the bot (a) with no armour and a stone sword, (b) with no armour and an iron sword, (c) in full
// iron with an iron sword, each with the shield in the off hand ("cn": c without it), 64 cobblestone, no food, health and
// food 20; the reflexes on, no program, until every silverfish is dead, the bot is, or 60 s.
// The place: a room 15 by 15 and 4 high and a passage 1 wide, 2 high and 21 long, walled with barrier, the floor polished
// andesite (no block a silverfish goes into, no infested block: the fight alone, not the call for help), in the sky at
// (9400, 170, 9400), lit by the day through the barrier. Both are closed places of fewer than 300 cells (7h): there the
// line's crowd rule is off for silverfish (crowdOff), as in a one-wide passage. "open": a floor 31 by 31 walled 3 high, no
// roof, the silverfish round the bot 1.3 off: room for the crowd's flight (the line's at three or more, four in armour).
// Measured each rep: alive, the lowest health, the damage taken (the hurts summed: the regeneration of a full bar hides it
// in the health), the time until the last died, the bot's hits on each silverfish it killed (bot.attack on it, a sweep's
// touch not counted) and its critical hits (the server's critical effect on it), the reactions.
// SILVERFISHG8O_GEARS (default "a,b,c"), SILVERFISHG8O_SIZES ("1,2,3,4,6,8"), SILVERFISHG8O_LAYOUTS ("hand,passage"),
// SILVERFISHG8O_REPS (3), SILVERFISHG8O_LOG a file for the per-rep lines. A measure: it asserts nothing but that it ran.
// Run with: npx tsx tools/coordinator/lockrun.ts 6 "8o groups" -- npx tsx --test --test-concurrency=1 src/body/silverfishGroups8o.itest.ts
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { walledCells, watchHealthLoss } from "./breakOff";
import { forgetCaution } from "./caution";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const list = (v: string | undefined, d: string): string[] => (v ?? d).split(",").map((s) => s.trim()).filter(Boolean);
const GEARS = list(process.env.SILVERFISHG8O_GEARS, "a,b,c");
const SIZES = list(process.env.SILVERFISHG8O_SIZES, "1,2,3,4,6,8").map(Number);
const LAYOUTS = list(process.env.SILVERFISHG8O_LAYOUTS, "hand,passage");
const REPS = Number(process.env.SILVERFISHG8O_REPS ?? 3);
const LOG = process.env.SILVERFISHG8O_LOG ?? "";
const CAP_MS = 60_000;

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

const G = { x: 9400, y: 170, z: 9400 };
const at = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: G.x + x, y: G.y + y, z: G.z + z });
/** The room's middle (the bot's feet) and the passage's dead end (the bot two cells in, facing east along it). */
const ROOM = at(0.5, 0, 0.5);
const PASSAGE = at(21.5, 0, 0.5);
/** "open": the middle of a floor 31 by 31 walled 3 high (961 cells: no closed place, 7h; the crowd's flight has room). */
const OPEN = at(65.5, 0, 0.5);
const FORCE = { lo: at(-10, 0, -16), hi: at(82, 0, 16) };

async function fill(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

async function killAll(): Promise<void> {
  for (const type of ["silverfish", "item", "experience_orb", "zombie", "skeleton", "spider", "creeper"]) {
    await ow(`kill @e[type=minecraft:${type},x=${G.x - 12},y=${G.y - 3},z=${G.z - 18},dx=96,dy=10,dz=36]`).catch(() => undefined);
  }
}

/** The room (x -7..7, z -7..7, 4 high), the passage (x 20..40 at z 0, 2 high) and the open floor, barrier round, polished andesite under; again every rep. */
async function build(): Promise<void> {
  await ow(`forceload add ${FORCE.lo.x} ${FORCE.lo.z} ${FORCE.hi.x} ${FORCE.hi.z}`);
  await fill(at(-8, -1, -8), at(8, 4, 8), "barrier");
  await fill(at(-7, 0, -7), at(7, 3, 7), "air");
  await fill(at(-7, -1, -7), at(7, -1, 7), "polished_andesite");
  await fill(at(19, -1, -1), at(41, 2, 1), "barrier");
  await fill(at(20, 0, 0), at(40, 1, 0), "air");
  await fill(at(20, -1, 0), at(40, -1, 0), "polished_andesite");
  await fill(at(49, -1, -16), at(81, 2, 16), "barrier");
  await fill(at(50, 0, -15), at(80, 2, 15), "air");
  await fill(at(50, -1, -15), at(80, -1, 15), "polished_andesite");
}

/** The gear: a (no armour, stone sword), b (no armour, iron sword), c (full iron, iron sword), cn (c, no shield). */
async function kit(gear: string): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0 && !bot.inventory.slots[45], "an empty inventory", 8000);
  const iron = gear === "c" || gear === "cn";
  if (iron) for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  if (gear !== "cn") await cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await cmd(`give {bot} minecraft:${gear === "a" ? "stone_sword" : "iron_sword"}`);
  await cmd("give {bot} minecraft:cobblestone 64");
  if (gear !== "cn") await readyShield(bot);
  await eventually(() => bot.inventory.items().some((i) => i.name.endsWith("_sword")) && bot.inventory.items().some((i) => i.name === "cobblestone") && (gear === "cn" || bot.inventory.slots[45]?.name === "shield") && (!iron || bot.inventory.slots[6]?.name === "iron_chestplate"), "the kit on", 8000);
  forgetCaution(bot);
}

async function place(layout: string): Promise<void> {
  const bot = arena.bot;
  const p = layout === "hand" ? ROOM : layout === "open" ? OPEN : PASSAGE;
  await ow(`tp {bot} ${p.x} ${p.y} ${p.z} ${layout === "passage" ? -90 : 0} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 0.3 && bot.entity.onGround, "the bot in its place", 10000);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 5000);
  await cmd("effect clear {bot}");
  await sleep(300);
}

/** The silverfish: round the bot 1.3 off ("hand", "open"), or along the passage 8 to 12 off ("passage"). */
async function summon(layout: string, n: number): Promise<void> {
  const c = layout === "open" ? OPEN : ROOM;
  for (let i = 0; i < n; i++) {
    const p =
      layout !== "passage"
        ? { x: c.x + 1.3 * Math.cos((2 * Math.PI * i) / n + 0.4), y: c.y, z: c.z + 1.3 * Math.sin((2 * Math.PI * i) / n + 0.4) }
        : { x: PASSAGE.x + 8 + (4 * i) / Math.max(1, n - 1), y: PASSAGE.y, z: PASSAGE.z };
    await ow(`summon minecraft:silverfish ${p.x.toFixed(2)} ${p.y} ${p.z.toFixed(2)}`);
  }
  await eventually(() => silverfish().length >= n, `${n} silverfish at the client`, 5000);
}

const silverfish = (): Entity[] => Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === "silverfish" && e.isValid !== false && !!e.position && e.position.distanceTo(arena.bot.entity.position) <= 40);
const r1 = (v: number): number => Math.round(v * 10) / 10;

interface Rep {
  alive: boolean;
  lowest: number;
  damage: number;
  /** Seconds until the last silverfish died, or null when not all died. */
  allDeadS: number | null;
  killed: number;
  /** Hits on each killed silverfish. */
  hitsPerKill: number[];
  crits: number;
  hits: number;
  reactions: string[];
}

async function fight(n: number): Promise<Rep> {
  const bot = arena.bot;
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  let lowest = bot.health;
  let damage = 0;
  const hitsOn = new Map<number, number>();
  const dead = new Set<number>();
  let crits = 0;
  const reactions: string[] = [];
  const t0 = Date.now();
  // The bot's hits counted where they go out (vanilla.ts's reach rule wraps bot.attack already: this wraps that).
  const original = (bot as unknown as { attack: (...a: unknown[]) => unknown }).attack;
  (bot as unknown as { attack: (...a: unknown[]) => unknown }).attack = function (this: unknown, ...a: unknown[]) {
    const e = a[0] as Entity | undefined;
    const out = original.apply(bot, a);
    if (e?.name === "silverfish") hitsOn.set(e.id, (hitsOn.get(e.id) ?? 0) + 1);
    return out;
  };
  const onCrit = (e: Entity): void => {
    if (e?.name === "silverfish") crits += 1;
  };
  const onDead = (e: Entity): void => {
    if (e?.name === "silverfish") dead.add(e.id);
  };
  const onStart = (d: { name: string; why: string }): void => {
    reactions.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${d.name}${d.name === "flee_group" || d.name === "break_off" || d.name === "fight_close" || d.name === "flee" ? ` (h${r1(bot.health)})` : ""}`);
  };
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const h = (data as { health: number[] }).health;
    damage += Math.max(0, h[0] - h[1]);
  });
  bot.once("death", onDeath);
  bot.on("entityCriticalEffect", onCrit as never);
  bot.on("entityDead", onDead as never);
  bot.on("reaction_start" as never, onStart as never);
  let allDeadS: number | null = null;
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < CAP_MS && !died) {
      lowest = Math.min(lowest, bot.health);
      if (silverfish().length === 0) {
        allDeadS = r1((Date.now() - t0) / 1000);
        break;
      }
      await sleep(50);
    }
  } finally {
    (bot as unknown as { attack: unknown }).attack = original;
    bot.removeListener("death", onDeath);
    bot.removeListener("entityCriticalEffect", onCrit as never);
    bot.removeListener("entityDead", onDead as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    stopHits(bot);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const hitsPerKill = [...dead].map((id) => hitsOn.get(id) ?? 0);
  const hits = [...hitsOn.values()].reduce((a, b) => a + b, 0);
  return { alive: !died, lowest: died ? 0 : r1(lowest), damage: r1(damage), allDeadS: died ? null : allDeadS, killed: dead.size, hitsPerKill, crits, hits, reactions };
}

function line(label: string, n: number, o: Rep): string {
  const hpk = o.hitsPerKill.length ? r1(o.hitsPerKill.reduce((a, b) => a + b, 0) / o.hitsPerKill.length) : "-";
  return `${label}: ${o.alive ? `alive, lowest ${o.lowest}` : "DEAD"}; damage ${o.damage}; ${o.allDeadS !== null ? `all ${n} dead in ${o.allDeadS} s` : `${o.killed} of ${n} killed`}; hits ${o.hits}, per kill ${hpk} [${o.hitsPerKill.join(" ")}], crits ${o.crits}; ${o.reactions.join(" > ") || "no reaction"}`;
}

before(async () => {
  arena = await openArena("SilverfishG8o");
  watchHealthLoss(arena.bot);
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
  await cmd("time set 6000");
  await cmd("effect give {bot} minecraft:slow_falling 30 0 true");
  await ow(`tp {bot} ${ROOM.x} ${G.y + 6} ${ROOM.z}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - ROOM.x, arena.bot.entity.position.z - ROOM.z) < 1, "the bot over the place", 20000);
  await build();
  await killAll();
});

after(async () => {
  arena?.body.reflexes.stop();
  await killAll().catch(() => undefined);
  await ow(`forceload remove ${FORCE.lo.x} ${FORCE.lo.z} ${FORCE.hi.x} ${FORCE.hi.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

describe("8o: how many silverfish the bot fights, by gear", { timeout: 3_600_000 }, () => {
  for (const layout of LAYOUTS) {
    for (const gear of GEARS) {
      test(`${layout}, gear ${gear}: groups of ${SIZES.join(", ")}`, async (t) => {
        const rows: string[] = [];
        for (const n of SIZES) {
          const reps: Rep[] = [];
          for (let rep = 1; rep <= REPS; rep++) {
            if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
            arena.body.reflexes.stop();
            await arena.body.reflexes.settled();
            await killAll();
            // The place built again: a rep's walls or pillar (the line's break-off) stay otherwise and shut the next one off.
            await build();
            await cmd("time set 6000");
            await kit(gear);
            await place(layout);
            for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity && e.name === "silverfish") delete arena.bot.entities[e.id];
            await summon(layout, n);
            const o = await fight(n);
            reps.push(o);
            const l = line(`${layout} ${gear} n${n} rep ${rep}`, n, o);
            t.diagnostic(l);
            if (LOG) fs.appendFileSync(LOG, `${l}\n`);
          }
          const alive = reps.filter((o) => o.alive).length;
          const mean = (xs: number[]): number => (xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length) : NaN);
          const killedAll = reps.filter((o) => o.allDeadS !== null);
          const hpk = reps.flatMap((o) => o.hitsPerKill);
          const row = `ROW ${layout} ${gear} n${n}: alive ${alive}/${reps.length}; damage ${reps.map((o) => o.damage).join(", ")} (mean ${mean(reps.map((o) => o.damage))}); lowest ${reps.map((o) => o.lowest).join(", ")}; all dead ${killedAll.length}/${reps.length} in ${killedAll.map((o) => o.allDeadS).join(", ")} s; hits per kill ${mean(hpk)} (crits ${reps.reduce((a, o) => a + o.crits, 0)}); flights ${reps.filter((o) => o.reactions.some((r) => /flee|break_off/.test(r))).length}/${reps.length}`;
          rows.push(row);
          t.diagnostic(row);
          if (LOG) fs.appendFileSync(LOG, `${row}\n`);
        }
        t.diagnostic(rows.join("\n"));
      });
    }
  }
});
