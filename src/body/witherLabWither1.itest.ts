// Round wither1 (docs/phases/wither1.md), the lab: what a wither and an iron golem do to each other deep below ground, with no
// player in it. The owner, 2026-12-28: the bot summons a wither, an iron golem stands beside it and fights it while the bot
// keeps the golem alive with iron ingots, deep down so that the wither does not get away. Before a skill is built on that, the
// numbers: how high the room is, how many golems, how much healing.
// Six sites at once, each a block of deepslate 33 x 33 x 26 (the floor at y -40) laid into the ground 64 blocks from the next, a room in its middle.
// The wither is put there by command as the summon leaves it (Invul 220, 100 health), the golems with PlayerCreated; the bot is
// in spectator mode over them (no target of anything) and reads their health and places off the client. With `heal` a golem
// under three quarters of its health gets 25 back at once, by command, as one ingot gives it, `every` ms apart at the least.
// One MEASURE line a site; the tests assert only that the wither was there. Read the lines, not the green.
// Env: WITHER1_LAB (a comma list of the batches below; none: nothing runs), WITHER1_REPS (default 1).
// Run: WITHER1_LAB=height npm run test:file -- src/body/witherLabWither1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { openArena, type Arena } from "./testing/arena";
import { sleep } from "./testing/helpers";

interface Site {
  /** Half the room's inner width (3: 7 x 7) and its height. */
  half: number;
  high: number;
  golems: number;
  heal: boolean;
  every?: number;
  /** Obsidian over the room (its ceiling's first layer), this many blocks to each side of the middle. */
  lid?: number;
  /** How far the first golem stands from the wither's column. */
  off?: number;
  /** A water source in the wither's column, 3 over the floor, while it is born: "left" there, or "taken" up again after the blast. */
  water?: "left" | "taken";
  /**
   * The wither's health at no new low for STALL_MS: "third" puts one more golem beside the one nearest to it (once); "way" opens
   * the ground between that golem and the wither at the old floor's height, 3 wide and 4 high, 3 blocks on (each time).
   */
  stall?: "third" | "way";
}

const BATCHES: Record<string, Site[]> = {
  // The ceiling's height with one golem that is healed.
  height: [
    { half: 3, high: 4, golems: 1, heal: true },
    { half: 3, high: 5, golems: 1, heal: true },
    { half: 3, high: 6, golems: 1, heal: true },
    { half: 3, high: 8, golems: 1, heal: true },
    { half: 3, high: 4, golems: 1, heal: true, lid: 4 },
    { half: 3, high: 12, golems: 1, heal: true }
  ],
  // How many golems, with no healing at all, and one healed for the comparison.
  golems: [
    { half: 3, high: 4, golems: 1, heal: false },
    { half: 3, high: 4, golems: 2, heal: false },
    { half: 3, high: 4, golems: 3, heal: false },
    { half: 3, high: 4, golems: 4, heal: false },
    { half: 3, high: 4, golems: 2, heal: true },
    { half: 3, high: 4, golems: 3, heal: true }
  ],
  // The room's width, and where the golem stands when the wither's birth blast comes.
  width: [
    { half: 1, high: 4, golems: 1, heal: true },
    { half: 2, high: 4, golems: 1, heal: true },
    { half: 5, high: 4, golems: 1, heal: true },
    { half: 5, high: 4, golems: 1, heal: true, off: 5 },
    { half: 2, high: 4, golems: 1, heal: true, every: 1000 },
    { half: 2, high: 4, golems: 1, heal: true, every: 2000 }
  ],
  // A ceiling the wither is born into (3 high): its birth blast makes it 4.
  low: [
    { half: 2, high: 3, golems: 1, heal: true },
    { half: 2, high: 3, golems: 1, heal: true },
    { half: 3, high: 3, golems: 1, heal: true },
    { half: 3, high: 3, golems: 1, heal: true },
    { half: 1, high: 3, golems: 1, heal: true },
    { half: 2, high: 3, golems: 2, heal: true }
  ],
  // The stand-offs of the 4 high room counted: the same site six times.
  // The birth blast in water. Rooms 3 to each side: a golem 2 off its middle stands in the wall of a smaller one where no
  // blast opens it (it suffocated there and struck nothing).
  water: [
    ...Array.from({ length: 3 }, () => ({ half: 3, high: 4, golems: 1, heal: true, water: "left" as const })),
    ...Array.from({ length: 3 }, () => ({ half: 3, high: 4, golems: 1, heal: true, water: "taken" as const }))
  ],
  // The room the skill digs for two golems (witherPlan.ts ROOM_FOR_TWO).
  final: Array.from({ length: 6 }, () => ({ half: 3, high: 3, golems: 2, heal: true })),
  third: Array.from({ length: 6 }, () => ({ half: 3, high: 4, golems: 2, heal: true, stall: "third" as const })),
  way: Array.from({ length: 6 }, () => ({ half: 3, high: 4, golems: 2, heal: true, stall: "way" as const })),
  wayone: Array.from({ length: 6 }, () => ({ half: 2, high: 4, golems: 1, heal: true, stall: "way" as const })),
  wet: Array.from({ length: 6 }, () => ({ half: 3, high: 4, golems: 2, heal: true, water: "taken" as const })),
  tall: Array.from({ length: 6 }, () => ({ half: 3, high: 4, golems: 2, heal: true })),
  two: Array.from({ length: 6 }, () => ({ half: 2, high: 4, golems: 2, heal: true })),
  four: Array.from({ length: 6 }, () => ({ half: 2, high: 4, golems: 1, heal: true })),
  three: Array.from({ length: 6 }, () => ({ half: 2, high: 3, golems: 1, heal: true }))
};

const ASKED = (process.env.WITHER1_LAB ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.WITHER1_REPS ?? 1);
const FLOOR = -40;
const MID = { x: 9000, z: 9000 };
const HEALTH = 9;
const LIMIT_MS = 90_000;
const STALL_MS = 8000;
let arena: Arena;

before(async () => {
  arena = await openArena("Wither1Lab");
  await arena.cmd("gamerule spawn_mobs false");
});
after(async () => {
  await world("kill @e[type=minecraft:wither]").catch(() => undefined);
  await world("kill @e[type=minecraft:iron_golem]").catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await world("forceload remove all").catch(() => undefined);
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.close();
});

const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const siteAt = (i: number): { x: number; y: number; z: number } => ({ x: MID.x + ((i % 3) - 1) * 64, y: FLOOR, z: MID.z + (i < 3 ? -32 : 32) });
const healthOf = (e: Entity | undefined): number | null => {
  const h = (e?.metadata as unknown[] | undefined)?.[HEALTH];
  return typeof h === "number" ? h : null;
};
const alive = (e: Entity): boolean => e.isValid && (healthOf(e) ?? 1) > 0;

async function lay(i: number, s: Site): Promise<void> {
  const c = siteAt(i);
  const from = `${c.x - 16} ${c.y - 12} ${c.z - 16}`;
  const to = `${c.x + 16} ${c.y + 13} ${c.z + 16}`;
  await world(`fill ${from} ${to} minecraft:deepslate`);
  await world(`fill ${c.x - s.half} ${c.y} ${c.z - s.half} ${c.x + s.half} ${c.y + s.high - 1} ${c.z + s.half} minecraft:air`);
  if (s.lid !== undefined) await world(`fill ${c.x - s.lid} ${c.y + s.high} ${c.z - s.lid} ${c.x + s.lid} ${c.y + s.high} ${c.z + s.lid} minecraft:obsidian`);
}

/** Where the golems of a site stand: beside the wither's column, on the four sides in turn. */
function stands(i: number, s: Site): Array<{ x: number; z: number }> {
  const c = siteAt(i);
  const off = s.off ?? 2;
  return [[off, 0], [-off, 0], [0, off], [0, -off]].slice(0, s.golems).map(([dx, dz]) => ({ x: c.x + 0.5 + (s.half < 2 ? Math.sign(dx) : dx), z: c.z + 0.5 + (s.half < 2 ? Math.sign(dz) : dz) }));
}

async function batch(name: string, sites: Site[]): Promise<void> {
  const { bot } = arena;
  bot.physicsEnabled = false;
  await arena.cmd("gamemode spectator {bot}");
  await world("kill @e[type=minecraft:wither]");
  await world("kill @e[type=minecraft:iron_golem]");
  await world("kill @e[type=minecraft:item]");
  await world(`forceload add ${MID.x - 96} ${MID.z - 64} ${MID.x + 96} ${MID.z + 64}`);
  await world(`tp {bot} ${MID.x} 0 ${MID.z}`);
  await sleep(6000);
  for (const [i, s] of sites.entries()) await lay(i, s);
  await sleep(1500);
  for (const [i, s] of sites.entries()) {
    const c = siteAt(i);
    for (const g of stands(i, s)) await world(`summon minecraft:iron_golem ${g.x} ${c.y} ${g.z} {PlayerCreated:1b,PersistenceRequired:1b}`);
    await world(`summon minecraft:wither ${c.x + 0.5} ${c.y + 0.55} ${c.z + 0.5} {Invul:220,Health:100f}`);
  }
  const runs = sites.map((s, i) => ({ s, c: siteAt(i), t0: Date.now(), ingots: 0, healedAt: new Map<number, number>(), golems: new Set<number>(), wither: null as number | null, line: [] as string[], fightFrom: null as number | null, end: "", endS: 0, highest: 0, farthest: 0, lowest: 100, lastLine: 0, golemEnd: 0, wet: !!s.water, dry: false, least: 301, leastAt: 0, cures: [] as number[] }));
  const near = (e: Entity, c: { x: number; z: number }): boolean => Math.abs(e.position.x - c.x) < 32 && Math.abs(e.position.z - c.z) < 32;
  const began = Date.now();
  for (const r of runs) if (r.s.water) await world(`setblock ${r.c.x} ${r.c.y + 3} ${r.c.z} minecraft:water`);
  while (Date.now() - began < LIMIT_MS + 12_000 && runs.some((r) => !r.end)) {
    const all = Object.values(bot.entities);
    for (const r of runs) {
      if (r.end) continue;
      const now = r1((Date.now() - r.t0) / 1000);
      const wither = r.wither === null ? all.find((e) => e.name === "wither" && near(e, r.c)) : bot.entities[r.wither];
      if (wither && r.wither === null) r.wither = wither.id;
      const golems = all.filter((e) => e.name === "iron_golem" && alive(e) && near(e, r.c));
      for (const g of golems) r.golems.add(g.id);
      const wh = healthOf(wither);
      if (r.s.water === "taken" && !r.dry && now > 11.6) {
        r.dry = true;
        void world(`setblock ${r.c.x} ${r.c.y + 3} ${r.c.z} minecraft:air`);
      }
      if (wh !== null && r.fightFrom !== null && (wh < r.least || !r.leastAt)) {
        r.least = wh;
        r.leastAt = Date.now();
      }
      if (r.s.stall && wither && golems.length > 0 && r.leastAt && Date.now() - r.leastAt > STALL_MS && !(r.s.stall === "third" && r.cures.length > 0)) {
        r.leastAt = Date.now();
        r.cures.push(now);
        const g = golems.reduce((a, b) => (b.position.distanceTo(wither.position) < a.position.distanceTo(wither.position) ? b : a));
        const d = wither.position.minus(g.position);
        const flat = Math.hypot(d.x, d.z) || 1;
        if (r.s.stall === "third") void world(`summon minecraft:iron_golem ${r1(g.position.x - (d.x / flat) * 1.6)} ${Math.ceil(g.position.y)} ${r1(g.position.z - (d.z / flat) * 1.6)} {PlayerCreated:1b,PersistenceRequired:1b}`);
        else {
          const to = { x: g.position.x + (d.x / flat) * 3, z: g.position.z + (d.z / flat) * 3 };
          const lo = (a: number, b: number): number => Math.floor(Math.min(a, b)) - 1;
          const hi = (a: number, b: number): number => Math.floor(Math.max(a, b)) + 1;
          void world(`fill ${lo(g.position.x, to.x)} ${r.c.y} ${lo(g.position.z, to.z)} ${hi(g.position.x, to.x)} ${r.c.y + 3} ${hi(g.position.z, to.z)} minecraft:air`);
        }
      }
      const invul = Number((wither?.metadata as unknown[] | undefined)?.[19] ?? 0);
      if (wither && r.fightFrom === null && now > 5 && invul === 0) r.fightFrom = now;
      if (r.wither !== null && (!wither || !wither.isValid || wh === 0)) {
        r.end = wh === 0 || (wh !== null && wh < 30) ? "wither dead" : `wither gone at ${wh}`;
        r.endS = now;
        continue;
      }
      if (wither && r.fightFrom !== null) {
        r.highest = Math.max(r.highest, r1(wither.position.y - r.c.y));
        r.farthest = Math.max(r.farthest, r1(Math.hypot(wither.position.x - r.c.x - 0.5, wither.position.z - r.c.z - 0.5)));
      }
      if (r.golems.size >= r.s.golems && golems.length === 0) {
        if (!r.golemEnd) r.golemEnd = now;
        if (now - r.golemEnd > 6) {
          r.end = "golems dead";
          r.endS = r.golemEnd;
          continue;
        }
      }
      if (now > LIMIT_MS / 1000) {
        r.end = "time";
        r.endS = now;
        continue;
      }
      for (const g of golems) {
        const h = healthOf(g) ?? 100;
        r.lowest = Math.min(r.lowest, h);
        if (r.s.heal && h < 75 && Date.now() - (r.healedAt.get(g.id) ?? 0) >= (r.s.every ?? 400)) {
          r.healedAt.set(g.id, Date.now());
          r.ingots++;
          void world(`data modify entity ${g.uuid} Health set value ${Math.min(100, h + 25)}f`);
        }
      }
      if (now - r.lastLine >= 3 && r.fightFrom !== null) {
        r.lastLine = now;
        r.line.push(`${now}: w ${wh === null ? "?" : Math.round(wh)} up ${wither ? r1(wither.position.y - r.c.y) : "?"} off ${wither ? r1(Math.hypot(wither.position.x - r.c.x - 0.5, wither.position.z - r.c.z - 0.5)) : "?"} g ${golems.map((g) => `${Math.round(healthOf(g) ?? 0)}@${wither ? r1(Math.hypot(g.position.x - wither.position.x, g.position.z - wither.position.z)) : "?"}/${r1(g.position.y - r.c.y)}`).join(" ") || "none"}`);
      }
    }
    await sleep(150);
  }
  await sleep(500);
  for (const r of runs) {
    const star = Object.values(bot.entities).some((e) => e.name === "item" && near(e, r.c) && (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.()?.name === "nether_star");
    console.log(`MEASURE wither1 lab ${name} ${JSON.stringify({ site: r.s, end: r.end, fightS: r.fightFrom === null ? null : r1(r.endS - r.fightFrom), ingots: r.ingots, golemsLeft: Object.values(bot.entities).filter((e) => e.name === "iron_golem" && alive(e) && near(e, r.c)).length, golemLowest: Math.round(r.lowest), witherHighest: r.highest, witherFarthest: r.farthest, star, cures: r.cures, line: r.line })}`);
    assert.ok(r.wither !== null, "the wither was there");
  }
}

for (const [name, sites] of Object.entries(BATCHES)) {
  for (let rep = 0; rep < REPS; rep++) test(`wither1 lab ${name} ${rep + 1}`, { skip: !ASKED.includes(name) }, () => batch(name, sites));
}
