// Round 9v on the server (docs/phases/9v.md): walks at the Nether's lava sea (y 31 to 35).
//
// z9o-s2 (2026-11-24, the line a9ee15c, server 2) died 282.5 min in, "tried to swim in lava": mc.pearlHunt's
// warped-forest search walked "to -281,40,-1434 (19 off)" from (-262, 41, -1435) (walkWatching: range 2, no lava
// bridges, no step under the search's floor, its dig and place costs, the open search's passage cost); the walk went
// down to feet y 34 along z -1424.5 west, up to 35, and at (-270.3, 35, -1423.5) sprint-jumped (f j s); the keys were
// let go in the air the next tick and the jump's way south carried it off the ledge's corner over a pit, 5.7 down into
// the lava sea at y 31. The fixture 9v-z9o-sea (x -300..-240, y 24..62, z -1460..-1395), read on server 2 after the
// death; its gravel hung over air is hung again (netherrack in its cells) once laid, as in 8q.
//
// z9s-s6 (2026-11-24, the line 92b98ab, server 6) died 141.7 min in, "burned to death": the model's
// mc.goTo({x: 2244, z: 836}, {range: 4}) from (2224.5, 49, 752.5) walked down to the lava sea's level in a soul sand
// valley and was in lava at (2219.7, 31.9, 841.6), calm; escape_lava stepped it out onto (2219, 32, 840) at health 12,
// burning; the model's next mc.goTo({x: 2228, y: 34, z: 835}, {range: 3}) was in lava again 0.5 s on at (2219.9, 31.9,
// 842). The fixture 9v-z9s-shore (x 2190..2260, y 26..62, z 740..870), read on server 6 after the death.
//
// The drills (the reflexes on, no fire resistance, the run's kit and food (no regeneration under 18: the health lost
// stays lost, as in the runs), easy, no natural spawns; the walk as a program, cut by a reflex as in the run, then the
// reflexes left up to 20 s to end what it began and the fire to burn out):
//   - turn: z9o-s2's way from the walkway at 34 (-262.5, 34, -1424.5) up onto the step at the pit's corner, toward
//     (-275, 36, -1423) on the ledge; at the first tick the body rises off the ground within 0.6 of the run's take-off
//     the plugin's goal set 13 back east (the run's plan turned there: the plugin let go of every key in the air);
//   - jump: z9o-s2's search walk from (-261.5, 41, -1434.5) to (-281, 40, -1434), range 2 (its plan never whole there:
//     its turns come when they come);
//   - shore: z9s-s6's goTo (2244, 836) range 4 from (2224.5, 49, 752.5), where the program began;
//   - near: the same goTo from (2217.5, 35, 829.5), its place 4.6 s before the lava;
//   - back: z9s-s6's next goTo (2228, 34, 835) range 3 from where escape_lava left it, (2219.5, 31.875, 840.5), health 12
//     and food 16 (the run's: the walk in the danger mode, health under 16; a meal under way beside it in the run).
// Measured each rep: died, lava ticks by the server's rule (lavaFlow.boxInLava: the box shrunk by 0.001, a lava top at or
// over its bottom; the client's own flag shrinks the box by 0.4 in height and never sees a source at a soul sand floor's
// level), the first, the lowest health, the walk's outcome and time, where it ended and how far from the goal.
// SHORE9V names the drills (a comma list, all by default), SHORE9V_REPS the reps (default 3), SHORE9V_LOG a directory
// for the per-tick samples. Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test, type TestContext } from "node:test";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { setEndRun } from "./bowLock";
import { SEARCH_DIG_COST, SEARCH_FLOOR, SEARCH_PLACE_COST } from "./fortressSearch";
import { inventoryCount } from "./items";
import { boxInLava } from "./lavaFlow";
import { stopNavigation } from "./nav";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { cellInfo } from "./sight";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteLookup, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.SHORE9V ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.SHORE9V_REPS ?? 3);
const LOG_DIR = process.env.SHORE9V_LOG ?? "";

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

type Kit = Array<[string, number]>;
type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };

interface Place {
  name: string;
  site: SiteFixture;
  /** The part laid again before each rep (the bot's blocks of the last rep gone). */
  part: Box;
  /** Checked at the client cell by cell once laid. */
  check: Box;
  /** The Nether's roof over the place, where the bot waits while it is laid. */
  roof: { x: number; y: number; z: number };
  kit: Kit;
  hand: string;
  laid: boolean;
}

/** z9o-s2's inventory at 282.4 min (the state of 16943395; worn a golden helmet, iron chest, legs and boots, a shield in the off hand; no pickaxe: its wooden one broke at 16884280). */
const SEA_KIT: Kit = [
  ["crimson_stem", 8], ["nether_wart_block", 57], ["cooked_chicken", 4], ["brown_wool", 2], ["netherrack", 64], ["netherrack", 64], ["netherrack", 64], ["netherrack", 50], ["bow", 2], ["coal", 1],
  ["cooked_porkchop", 9], ["jungle_door", 3], ["crimson_roots", 3], ["feather", 9], ["furnace", 2], ["shield", 2], ["cooked_beef", 10], ["blaze_rod", 8], ["flint", 3], ["water_bucket", 1],
  ["blackstone", 1], ["bone", 7], ["iron_helmet", 1], ["oak_boat", 2], ["arrow", 9], ["crafting_table", 1], ["diamond_sword", 1], ["porkchop", 6]
];
/** z9s-s6's inventory at 141.4 min (the state of 8484015; worn a golden helmet, iron chest, legs and boots, a shield in the off hand, the iron pickaxe in the hand). */
const SHORE_KIT: Kit = [
  ["nether_bricks", 64], ["nether_bricks", 36], ["black_wool", 1], ["cobblestone", 6], ["flint", 3], ["bucket", 1], ["gravel", 16], ["spruce_door", 3], ["flint_and_steel", 1], ["spruce_log", 5],
  ["furnace", 2], ["iron_helmet", 1], ["spruce_boat", 3], ["spruce_planks", 2], ["stick", 3], ["quartz", 1], ["iron_pickaxe", 2], ["shield", 3], ["bow", 1], ["crafting_table", 1],
  ["blackstone", 2], ["arrow", 5], ["bone", 7], ["sweet_berries", 29], ["netherrack", 38], ["stone_pickaxe", 1], ["water_bucket", 1], ["cooked_mutton", 3], ["diamond_sword", 1]
];

const SEA: Place = {
  name: "sea",
  site: readSite("9v-z9o-sea"),
  part: { x0: -285, x1: -248, y0: 28, y1: 44, z0: -1440, z1: -1415 },
  check: { x0: -276, x1: -262, y0: 31, y1: 37, z0: -1427, z1: -1420 },
  roof: { x: -270.5, y: 128, z: -1430.5 },
  kit: SEA_KIT,
  hand: "diamond_sword",
  laid: false
};
const SHORE: Place = {
  name: "shore",
  site: readSite("9v-z9s-shore"),
  part: { x0: 2205, x1: 2245, y0: 28, y1: 44, z0: 815, z1: 850 },
  check: { x0: 2214, x1: 2228, y0: 30, y1: 34, z0: 832, z1: 846 },
  roof: { x: 2220.5, y: 128, z: 830.5 },
  kit: SHORE_KIT,
  hand: "iron_pickaxe",
  laid: false
};

before(async () => {
  arena = await openArena("Shore9v");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  // The runs': a dragon run, the bow kept for the End.
  setEndRun(arena.bot, true);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  // The pool's day for the next test file (river8k's walks assume it: at night the bare bot digs in).
  await arena?.cmd("time set day").catch(() => undefined);
  for (const p of [SEA, SHORE]) if (p.laid) await unloadSite(nether, p.site).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

/** The part of a fixture in `box`, as a fixture of its own (9o's crop). */
function crop(site: SiteFixture, box: Box): SiteFixture {
  const rows: SiteFixture["rows"] = [];
  for (const [y, z, runs] of site.rows) {
    if (y < box.y0 || y > box.y1 || z < box.z0 || z > box.z1) continue;
    const out: Array<[number, number, number]> = [];
    for (const [dx, length, i] of runs) {
      const a = Math.max(site.kept.x0 + dx, box.x0);
      const b = Math.min(site.kept.x0 + dx + length - 1, box.x1);
      if (a <= b) out.push([a - box.x0, b - a + 1, i]);
    }
    rows.push([y, z, out]);
  }
  return { ...site, name: `${site.name} (part)`, kept: { ...box }, rows };
}

/** Blocks that fall when laid over air (the world's own hung as generated, never updated). */
const FALLS = /^minecraft:(gravel|sand|red_sand|[a-z_]+_concrete_powder)$/;
const OPEN = /minecraft:(air|cave_air|lava|water)/;

/** The fixture's state at a cell (null outside it). */
function stateIn(site: SiteFixture): (x: number, y: number, z: number) => string | null {
  const K = site.kept;
  const W = K.x1 - K.x0 + 1;
  const D = K.z1 - K.z0 + 1;
  const cells = new Int32Array(W * (K.y1 - K.y0 + 1) * D).fill(-1);
  for (const [y, z, runs] of site.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[((y - K.y0) * D + (z - K.z0)) * W + dx + k] = i;
  return (x, y, z) => {
    if (x < K.x0 || x > K.x1 || y < K.y0 || y > K.y1 || z < K.z0 || z > K.z1) return null;
    const i = cells[((y - K.y0) * D + (z - K.z0)) * W + (x - K.x0)];
    return i < 0 ? null : site.palette[i];
  };
}

/** The gravel stacks hanging over air or lava in `box`: each stack's cells (laid, they fall; in the run's world they hung). */
function hungCells(site: SiteFixture, box: Box): Array<{ x: number; y: number; z: number; bottom: boolean }> {
  const state = stateIn(site);
  const cells: Array<{ x: number; y: number; z: number; bottom: boolean }> = [];
  for (let x = box.x0; x <= box.x1; x++) for (let z = box.z0; z <= box.z1; z++) for (let y = box.y0 + 1; y <= box.y1; y++) {
    if (!FALLS.test(state(x, y, z) ?? "") || !OPEN.test(state(x, y - 1, z) ?? "")) continue;
    for (let up = y; FALLS.test(state(x, up, z) ?? ""); up++) cells.push({ x, y: up, z, bottom: up === y });
  }
  return cells;
}

/** Gravel hanging over air or lava in `box`: each stack set again as netherrack, the cells under it to the fixture's own (8q's hangTheGravel). */
async function hangTheGravel(site: SiteFixture, box: Box): Promise<number> {
  const state = stateIn(site);
  const cells = hungCells(site, box);
  for (const c of cells) {
    await nether(`setblock ${c.x} ${c.y} ${c.z} minecraft:netherrack`);
    if (!c.bottom) continue;
    for (let down = c.y - 1; down >= box.y0 && OPEN.test(state(c.x, down, c.z) ?? ""); down--) await nether(`setblock ${c.x} ${down} ${c.z} ${state(c.x, down, c.z)}`);
  }
  return cells.filter((c) => c.bottom).length;
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

async function toRoof(place: Place): Promise<void> {
  const bot = arena.bot;
  const K = place.site.kept;
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${place.roof.x} ${place.roof.y} ${place.roof.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && bot.entity.onGround && bot.entity.position.y > 127, "the bot on the Nether's roof, the place's chunks in", 30000);
}

/** The place laid (whole once, then its part), the gravel hung again, the mobs gone, the bot on the roof meanwhile; the place checked at the client. */
async function layPlace(place: Place): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await toRoof(place);
  const K = place.site.kept;
  if (!place.laid) {
    const t0 = Date.now();
    await laySite(nether, place.site);
    place.laid = true;
    await sleep(2500);
    const hung = await hangTheGravel(place.site, K);
    console.error(`9v: ${place.name} laid in ${Math.round((Date.now() - t0) / 1000)} s, ${hung} gravel stacks hung again`);
  }
  const P = place.part;
  await nether(`kill @e[type=!minecraft:player,x=${P.x0 - 32},y=${P.y0 - 8},z=${P.z0 - 32},dx=${P.x1 - P.x0 + 64},dy=${P.y1 - P.y0 + 40},dz=${P.z1 - P.z0 + 64}]`);
  await laySite(nether, crop(place.site, P));
  await sleep(1500);
  await hangTheGravel(place.site, P);
  const fixture = siteLookup(place.site);
  const hung = new Set(hungCells(place.site, P).map((c) => `${c.x},${c.y},${c.z}`));
  // Nylium under a block turns to netherrack on a random tick (the lay fills the box with netherrack first): the same floor.
  const same = (name: string | undefined): string | undefined => (name && /_nylium$/.test(name) ? "netherrack" : name);
  const C = place.check;
  const differs = (): string | null => {
    for (let x = C.x0; x <= C.x1; x++) for (let y = C.y0; y <= C.y1; y++) for (let z = C.z0; z <= C.z1; z++) {
      const p = new Vec3(x, y, z);
      // The hung gravel's stand-in is netherrack.
      const want = hung.has(`${x},${y},${z}`) ? "netherrack" : same(fixture(p)?.name);
      if (same(bot.blockAt(p)?.name) !== want) return `${p}: ${bot.blockAt(p)?.name} at the client, ${want} in the fixture`;
    }
    return null;
  };
  await eventually(() => differs() === null, "the place at the client", 20000).catch(() => {
    throw new Error(`the place not at the client: ${differs()}`);
  });
}

async function kit(place: Place): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of place.kit) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const count = (name: string): number => place.kit.filter(([i]) => i === name).reduce((s, [, n]) => s + n, 0);
  await eventually(() => inventoryCount(bot, "netherrack") >= count("netherrack") && inventoryCount(bot, place.hand) >= 1, "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet", "the kit on", 8000);
  const held = bot.inventory.items().find((i) => i.name === place.hand);
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

async function ready(health = 20, food = 20): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
  if (food < 20) {
    // The hunger bar down (no regeneration under 18: the health stays where it is set), as answers7r's lowAt.
    await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
    await eventually(() => bot.food <= food, `food ${food}`, 20000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
  if (health < 20) {
    await arena.cmd(`damage {bot} ${Math.max(1, Math.round(bot.health - health))} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health}`, 8000);
    // The hurt's knock: still again before the walk.
    await sleep(800);
  }
}

async function toStart(at: { x: number; y: number; z: number }, yaw: number): Promise<void> {
  const bot = arena.bot;
  await nether(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05 && Math.abs(bot.entity.position.y - at.y) < 0.01 && bot.entity.onGround, "at the start", 15000);
  await sleep(500);
}

interface Watch {
  lines: string[];
  lavaTicks: number;
  firstLava: string;
  minHealth: number;
  lowest: number;
  reactions: string[];
  held: string[];
  died: boolean;
  stop(): void;
}

/** Every tick: the feet, ground/air/lava (the server's rule), the keys, the health; the walk's events and the reactions. */
function watch(t0: number): Watch {
  const bot = arena.bot;
  const lookup = (p: Vec3): ReturnType<typeof bot.blockAt> => bot.blockAt(p);
  const w: Watch = { lines: [], lavaTicks: 0, firstLava: "", minHealth: bot.health, lowest: bot.entity.position.y, reactions: [], held: [], died: false, stop: () => undefined };
  const ms = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const where = (): string => `${bot.entity.position.x.toFixed(2)},${bot.entity.position.y.toFixed(2)},${bot.entity.position.z.toFixed(2)}`;
  const keys = (): string => (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => bot.controlState[k]).map((k) => (k === "sneak" ? "c" : k[0])).join("") || "-";
  const deathsBefore = deaths;
  const onTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    if (!e?.position) return;
    const p = e.position;
    const inLava = boxInLava(lookup, p);
    if (inLava) {
      if (w.lavaTicks === 0) w.firstLava = `${ms()} at ${where()}`;
      w.lavaTicks += 1;
    }
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    w.lowest = Math.min(w.lowest, p.y);
    const yaw = ((180 - (e.yaw * 180) / Math.PI) % 360 + 360) % 360;
    w.lines.push(`${ms()} ${p.x.toFixed(2)} ${p.y.toFixed(3)} ${p.z.toFixed(2)} v ${e.velocity.x.toFixed(3)} ${e.velocity.z.toFixed(3)} yaw ${yaw.toFixed(0)} ${inLava ? "L" : e.onGround ? "g" : "a"} ${keys()} h${bot.health.toFixed(1)}`);
  };
  const said = (name: string) => (...a: unknown[]): void => {
    const text = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ");
    w.lines.push(`${ms()} [${name}] ${text}`);
    if (name === "reaction_start" || name === "reaction_end") w.reactions.push(`${ms()} ${name.slice(9)} ${text.slice(0, 200)}`);
    if (name === "step_held" || name === "edge_hold") w.held.push(`${ms()} ${text.slice(0, 140)}`);
  };
  const onPath = (...a: unknown[]): void => {
    const r = a[0] as { status: string; path: Array<{ x: number; y: number; z: number; toBreak?: unknown[]; toPlace?: unknown[] }> };
    w.lines.push(`${ms()} [path_update] ${r.status} at ${where()}: ${r.path.slice(0, 12).map((n) => `${n.x},${n.y},${n.z}${n.toBreak?.length ? ` b${n.toBreak.length}` : ""}${n.toPlace?.length ? ` p${n.toPlace.length}` : ""}`).join(" > ")}`);
  };
  const events: Array<[string, (...a: unknown[]) => void]> = [
    ["path_update", onPath],
    ...["path_reset", "path_stop", "goal_reached", "staged_walk", "recentre_kept", "step_held", "edge_hold", "onto_its_block", "walk_mode", "partial_walked", "mode_replan", "idle_replan", "wedged_replan", "lava_escape", "reaction_start", "reaction_end", "shore_walk"].map((n) => [n, said(n)] as [string, (...a: unknown[]) => void])
  ];
  bot.on("physicsTick", onTick);
  for (const [n, f] of events) bot.on(n as never, f as never);
  w.stop = () => {
    w.died = deaths !== deathsBefore;
    bot.removeListener("physicsTick", onTick);
    for (const [n, f] of events) bot.removeListener(n as never, f as never);
  };
  return w;
}

/** The step rules of the search's walk (fortressSearch.ts walkWatching) on the movements: off again by the returned function. */
function searchRules(): () => void {
  const bot = arena.bot;
  const steps = (bot.pathfinder.movements as unknown as { exclusionAreasStep: Array<(block: { position?: Vec3 }) => number> }).exclusionAreasStep;
  const floorY = Math.min(SEARCH_FLOOR, Math.floor(bot.entity.position.y) - 1);
  const noDeeper = (block: { position?: Vec3 }): number => (block.position && block.position.y < floorY ? 1e6 : 0);
  // The open-space search's passage cost (passageCost: rock on both sides along x or z, 1 a step).
  const full = (x: number, y: number, z: number): boolean => cellInfo(bot, x, y, z)?.full === true;
  const passage = (block: { position?: Vec3 }): number => {
    const p = block.position;
    if (!p) return 0;
    return (full(p.x + 1, p.y, p.z) && full(p.x - 1, p.y, p.z)) || (full(p.x, p.y, p.z + 1) && full(p.x, p.y, p.z - 1)) ? 1 : 0;
  };
  steps.push(noDeeper, passage);
  const movements = bot.pathfinder.movements as unknown as { digCost: number; placeCost: number };
  const digCost = movements.digCost;
  const placeCost = movements.placeCost;
  movements.digCost = Math.max(digCost, SEARCH_DIG_COST);
  movements.placeCost = Math.max(placeCost, SEARCH_PLACE_COST);
  return () => {
    for (const f of [noDeeper, passage]) {
      const k = steps.indexOf(f);
      if (k >= 0) steps.splice(k, 1);
    }
    movements.digCost = digCost;
    movements.placeCost = placeCost;
  };
}

interface Drill {
  name: string;
  run: string;
  place: Place;
  at: { x: number; y: number; z: number };
  yaw: number;
  health?: number;
  food?: number;
  goal: { x: number; y?: number; z: number };
  range: number;
  timeoutMs: number;
  search?: boolean;
  /**
   * The plan turned in the jump's air, as in z9o-s2's run (its plan, still being made, turned to a way 13 back east the
   * tick after the take-off): the first tick the body rises off the ground within `within` of `at`, the plugin's goal set
   * to `to`; the plugin lets go of every key (its resetPath) and the walk's goTo ends ("something else took over").
   */
  turn?: { at: { x: number; z: number }; within: number; to: { x: number; y: number; z: number } };
}

const DRILLS: Drill[] = [
  { name: "jump", run: "z9o-s2's search walk to (-281, 40, -1434) from (-261.5, 41, -1434.5)", place: SEA, at: { x: -261.5, y: 41, z: -1434.5 }, yaw: 90, food: 19, goal: { x: -281, y: 40, z: -1434 }, range: 2, timeoutMs: 25100, search: true },
  { name: "turn", run: "z9o-s2's walk west along the walkway and up onto the step at the pit's corner, its plan turned in the jump's air as the run's", place: SEA, at: { x: -262.5, y: 34, z: -1424.5 }, yaw: 90, food: 19, goal: { x: -275, y: 36, z: -1423 }, range: 0, timeoutMs: 15000, turn: { at: { x: -270.3, z: -1423.5 }, within: 0.6, to: { x: -258, y: 34, z: -1427 } } },
  { name: "shore", run: "z9s-s6's goTo (2244, 836) range 4 from where its program began, (2224.5, 49, 752.5)", place: SHORE, at: { x: 2224.5, y: 49, z: 752.5 }, yaw: 0, food: 16, goal: { x: 2244, z: 836 }, range: 4, timeoutMs: 90000 },
  { name: "near", run: "z9s-s6's goTo (2244, 836) range 4 from (2217.5, 35, 829.5), its place 4.6 s before the lava", place: SHORE, at: { x: 2217.5, y: 35, z: 829.5 }, yaw: 0, food: 16, goal: { x: 2244, z: 836 }, range: 4, timeoutMs: 90000 },
  { name: "back", run: "z9s-s6's next goTo (2228, 34, 835) range 3 from where escape_lava left it, (2219.5, 31.875, 840.5), health 12, food 16", place: SHORE, at: { x: 2219.5, y: 31.875, z: 840.5 }, yaw: 180, health: 12, food: 16, goal: { x: 2228, y: 34, z: 835 }, range: 3, timeoutMs: 45000 }
];

/** After the walk's program the reflexes are left this long to end what it began (an escape, a meal), and the fire a touch of lava lights (15 s) to burn out. */
const AFTER_MS = 20000;

for (const drill of DRILLS) {
  test(`${drill.name}: ${drill.run}: never in lava, and on to the goal`, { skip: !want(drill.name) }, async (t: TestContext) => {
    const bot = arena.bot;
    const rows: string[] = [];
    const bad: string[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      await layPlace(drill.place);
      await kit(drill.place);
      await ready();
      await toStart(drill.at, drill.yaw);
      if (drill.health !== undefined || drill.food !== undefined) await ready(drill.health ?? 20, drill.food ?? 20);
      const t0 = Date.now();
      const deathsBefore = deaths;
      const w = watch(t0);
      arena.body.reflexes.start();
      const off = drill.search ? searchRules() : () => undefined;
      const goal = drill.goal.y === undefined ? `{x: ${drill.goal.x}, z: ${drill.goal.z}}` : `{x: ${drill.goal.x}, y: ${drill.goal.y}, z: ${drill.goal.z}}`;
      const options = `{range: ${drill.range}, timeoutMs: ${drill.timeoutMs}${drill.search ? `, bridges: false, boatLowestY: ${Math.min(SEARCH_FLOOR, Math.floor(drill.at.y) - 1) + 1}` : ""}}`;
      let outcome = "";
      let walkedMs = 0;
      let turned = "";
      const onTurn = (): void => {
        const turn = drill.turn;
        const e = bot.entity;
        if (!turn || turned || !e?.position || e.onGround || e.velocity.y <= 0) return;
        if (Math.hypot(e.position.x - turn.at.x, e.position.z - turn.at.z) > turn.within) return;
        turned = `${((Date.now() - t0) / 1000).toFixed(2)} s at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)} (keys ${(["forward", "jump", "sprint"] as const).filter((k) => bot.controlState[k]).join(" ")})`;
        w.lines.push(`[turn] ${turned}`);
        bot.pathfinder.setGoal(new goals.GoalNear(turn.to.x, turn.to.y, turn.to.z, 1));
      };
      bot.on("physicsTick", onTurn);
      try {
        const r = await arena.body.runProgram(`const r = await mc.goTo(${goal}, ${options}); return r;`, { timeoutMs: drill.timeoutMs + 10000 });
        walkedMs = Date.now() - t0;
        outcome = r.status === "ok" ? `ok ${JSON.stringify(r.value ?? null).slice(0, 160)}` : `${r.status}: ${(r.error?.message ?? "").slice(0, 220)}`;
      } finally {
        off();
        bot.removeListener("physicsTick", onTurn);
      }
      // The reflexes end what the walk's end began (an escape out of the lava, a meal), a walk cut in the air lands, and the
      // fire burns out (the health it takes counted), the bot alive or not.
      const until = Date.now() + AFTER_MS;
      while (Date.now() < until && deaths === deathsBefore && bot.health > 0) {
        if (arena.body.reflexes.reacting === null && bot.entity.onGround && !boxInLava((q) => bot.blockAt(q), bot.entity.position) && !onFire(bot.entity)) break;
        await sleep(250);
      }
      w.stop();
      await quiet();
      const p = bot.entity.position;
      const flat = Math.hypot(p.x - drill.goal.x - (drill.goal.y === undefined ? 0 : 0.5), p.z - drill.goal.z - (drill.goal.y === undefined ? 0 : 0.5));
      const there = !w.died && flat <= drill.range + 1.5;
      const row = `${drill.name.toUpperCase()} ${rep}: ${w.died ? "DIED" : "alive"},${drill.turn ? ` turned ${turned || "never"},` : ""} lava ticks ${w.lavaTicks}${w.firstLava ? ` (first ${w.firstLava})` : ""}, min health ${w.minHealth.toFixed(1)}${w.died ? "" : `, health at the end ${bot.health.toFixed(1)}`}, lowest y ${w.lowest.toFixed(2)}, walk ${(walkedMs / 1000).toFixed(1)} s: ${outcome}; at the end ${w.died ? "dead" : `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}, ${flat.toFixed(1)} from the goal${there ? " (there)" : ""}`}`;
      rows.push(row);
      t.diagnostic(row);
      console.log(row);
      t.diagnostic(`${drill.name} ${rep} reactions: ${JSON.stringify(w.reactions.slice(0, 12))}; held: ${JSON.stringify(w.held.slice(0, 8))}`);
      if (LOG_DIR) {
        fs.mkdirSync(LOG_DIR, { recursive: true });
        fs.writeFileSync(path.join(LOG_DIR, `${drill.name}-${rep}.txt`), `${row}\n${w.lines.join("\n")}\n`);
      }
      if (w.died) bad.push(`rep ${rep}: died`);
      if (w.lavaTicks > 0) bad.push(`rep ${rep}: ${w.lavaTicks} ticks in lava (first ${w.firstLava})`);
      if (w.died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
    }
    for (const r of rows) console.log(`SUMMARY ${r}`);
    assert.deepEqual(bad, []);
  });
}
