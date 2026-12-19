// Round 10j on the server (docs/phases/10j.md): "the pathfinder found no move from here", the 4-high drop with a block,
// and a block into a snow layer's or a plant's cell.
//
// Drills (NOMOVE10J names them, a comma list, all by default; NOMOVE10J_REPS the reps, 3 by default; NOMOVE10J_LOG a
// directory for the per-tick lines), each the walk as a program (mc.goTo), the reflexes on, as in the runs:
//   - beam: z10a-s5 at 120.94 min, on its Nether portal's top beam (feet 42, the floor all round at 37): its goTo (423, 38,
//     1005) range 1, from the beam's middle (423.5, 42, 1005.5); the fixture 10j-z10a-portal (the coordinator's region copy
//     at 97 min), the run's kit (netherrack, cobbled deepslate, basalt; no dirt, no cobblestone);
//   - beamEast: its goTo (430, 1005) range 1 at 119.81 min from the beam's east end (425.5, 42, 1005.5);
//   - bridge: z10a-s5 at 89.2 min at its lava bridge's end (277.5, 65, 843.5) by a fortress 3 off over the lava sea: the
//     search's walk to (259, 65, 838), range 2 (fixture 10j-z10a-bridge); the bridge onto the fortress is 10b's;
//   - reach: z10a-s5's walk back to its furnace 3 off (131.76 min, goWithinReach: within reach, out of sight): built in
//     the arena, a furnace behind a wall of obsidian 3 from the bot (within reach of its eyes already), the way to see it
//     round the wall's end;
//   - drop4, drop5, drop6: off an obsidian ledge 4, 5, 6 high (no way down through it, as z10a-s5's portal frame) to the
//     floor 3 east of its foot (iron pickaxe, netherrack); drop4s, drop5s, drop6s the same of stone (dug down as before);
//   - dropLava: off a 4-high obsidian ledge over a lava pool: never into the lava;
//   - snow1, snow2, grass: a tower of 3 (cobblestone) from a cell holding a snow layer of 1, of 2, short grass: what is dug.
// NOMOVE10J_TRACE streams the walk's events and every 20th tick to stderr; NOMOVE10J_NO_REFLEXES walks with the reflexes
// off. Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { clutchReports } from "./clutchDrop";
import { inventoryCount } from "./items";
import { boxInLava } from "./lavaFlow";
import { goWithinReach, stopNavigation } from "./nav";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteLookup, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.NOMOVE10J ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.NOMOVE10J_REPS ?? 3);
const LOG_DIR = process.env.NOMOVE10J_LOG ?? "";

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const overworld = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

type Kit = Array<[string, number]>;
type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };

/** z10a-s5's inventory at 119.03 min (its state then; worn a golden helmet, iron chest, legs and boots, a shield in the off hand). */
const LEDGE_KIT: Kit = [
  ["netherrack", 64], ["netherrack", 64], ["nether_bricks", 38], ["coal", 14], ["basalt", 10], ["blaze_rod", 8], ["soul_sand", 7], ["arrow", 4], ["flint", 4], ["raw_gold", 4],
  ["rotten_flesh", 4], ["bone", 3], ["cobbled_deepslate", 3], ["feather", 3], ["shield", 2], ["spruce_door", 3], ["spruce_log", 3], ["cooked_porkchop", 2], ["gold_ingot", 2], ["gravel", 2],
  ["spruce_boat", 2], ["black_wool", 1], ["bow", 1], ["crafting_table", 1], ["diamond_sword", 1], ["flint_and_steel", 1], ["iron_pickaxe", 1], ["spruce_planks", 1], ["stick", 1], ["stone_pickaxe", 1], ["torch", 1], ["water_bucket", 1]
];
/** z10a-s5's inventory at 89.24 min (its bridge's end): 3 cobblestone left, 80 cobbled deepslate, 36 netherrack. */
const BRIDGE_KIT: Kit = [
  ["cobbled_deepslate", 64], ["cobbled_deepslate", 16], ["netherrack", 36], ["coal", 15], ["cooked_porkchop", 13], ["cooked_mutton", 5], ["flint", 4], ["cobblestone", 3], ["shield", 2], ["spruce_door", 3],
  ["spruce_log", 3], ["stick", 3], ["spruce_boat", 2], ["stone_pickaxe", 2], ["bucket", 1], ["crafting_table", 1], ["diamond_sword", 1], ["flint_and_steel", 1], ["furnace", 1], ["iron_pickaxe", 1], ["water_bucket", 1]
];

interface Place {
  name: string;
  site: SiteFixture;
  /** The part laid again before each rep (the bot's blocks of the last rep gone), and checked at the client. */
  part: Box;
  roof: { x: number; y: number; z: number };
  laid: boolean;
}

const PORTAL: Place = { name: "portal", site: readSite("10j-z10a-portal"), part: { x0: 412, x1: 436, y0: 34, y1: 48, z0: 995, z1: 1015 }, roof: { x: 424.5, y: 128, z: 1005.5 }, laid: false };
const BRIDGE: Place = { name: "bridge", site: readSite("10j-z10a-bridge"), part: { x0: 260, x1: 290, y0: 58, y1: 70, z0: 832, z1: 858 }, roof: { x: 277.5, y: 128, z: 846.5 }, laid: false };

before(async () => {
  arena = await openArena("NoMove10j");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  for (const p of [PORTAL, BRIDGE]) if (p.laid) await unloadSite(nether, p.site).catch(() => undefined);
  await overworld("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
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

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The place laid (whole once, then its part), the mobs gone, the bot on the Nether's roof meanwhile; its part checked at the client. */
async function layPlace(place: Place): Promise<void> {
  const bot = arena.bot;
  await quiet();
  const K = place.site.kept;
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${place.roof.x} ${place.roof.y} ${place.roof.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && bot.entity.onGround && bot.entity.position.y > 127, "the bot on the Nether's roof, the place's chunks in", 30000);
  if (!place.laid) {
    const t0 = Date.now();
    await laySite(nether, place.site);
    place.laid = true;
    await sleep(2500);
    console.error(`10j: ${place.name} laid in ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  const P = place.part;
  await nether(`kill @e[type=!minecraft:player,x=${P.x0 - 32},y=${P.y0 - 8},z=${P.z0 - 32},dx=${P.x1 - P.x0 + 64},dy=${P.y1 - P.y0 + 40},dz=${P.z1 - P.z0 + 64}]`);
  await laySite(nether, crop(place.site, P));
  await sleep(1500);
  const fixture = siteLookup(place.site);
  const same = (name: string | undefined): string | undefined => (name && /_nylium$/.test(name) ? "netherrack" : name);
  const differs = (): string | null => {
    for (let x = P.x0; x <= P.x1; x++) for (let y = P.y0; y <= P.y1; y++) for (let z = P.z0; z <= P.z1; z++) {
      const p = new Vec3(x, y, z);
      const fix = same(fixture(p)?.name);
      if (fix === "gravel" || fix === "fire" || fix === "soul_fire") continue;
      // The portal's blocks go as they are laid before their frame is whole (air in their cells, the frame kept): the
      // walk's planner sees no difference (no box either way), and the bot is not carried off to the overworld.
      if (fix === "nether_portal" && bot.blockAt(p)?.name === "air") continue;
      if (same(bot.blockAt(p)?.name) !== fix) return `${p}: ${bot.blockAt(p)?.name} at the client, ${fix} in the fixture`;
    }
    return null;
  };
  await eventually(() => differs() === null, "the place at the client", 20000).catch(() => {
    throw new Error(`the place not at the client: ${differs()}`);
  });
}

async function giveKit(kit: Kit, hand: string): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of kit) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const want = (name: string): number => kit.filter(([i]) => i === name).reduce((s, [, n]) => s + n, 0);
  await eventually(() => kit.every(([name]) => inventoryCount(bot, name) >= Math.min(want(name), 1)), "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the kit on", 8000);
  const held = bot.inventory.items().find((i) => i.name === hand);
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

async function healed(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
}

async function toStart(dim: "the_nether" | "overworld", at: { x: number; y: number; z: number }, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await arena.cmd(`execute in minecraft:${dim} run tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05 && Math.abs(bot.entity.position.y - at.y) < 0.2 && bot.entity.onGround, "at the start", 15000).catch(() => {
    const p = bot.entity.position;
    throw new Error(`not at the start (${at.x}, ${at.y}, ${at.z}): at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} ${bot.entity.onGround ? "on the ground" : "in the air"} in ${bot.game.dimension}, health ${bot.health}`);
  });
  await sleep(600);
}

interface Watch {
  lines: string[];
  lavaTicks: number;
  minHealth: number;
  dug: string[];
  placed: string[];
  plans: string[];
  died: boolean;
  stop(): void;
}

/** Every tick the feet and the health; the walk's events, its plans' statuses, the blocks dug. */
function watch(t0: number): Watch {
  const bot = arena.bot;
  const w: Watch = { lines: [], lavaTicks: 0, minHealth: bot.health, dug: [], placed: [], plans: [], died: false, stop: () => undefined };
  const ms = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const where = (): string => `${bot.entity.position.x.toFixed(2)},${bot.entity.position.y.toFixed(2)},${bot.entity.position.z.toFixed(2)}`;
  const deathsBefore = deaths;
  const onTick = (): void => {
    const e = bot.entity;
    if (!e?.position) return;
    if (boxInLava((p) => bot.blockAt(p), e.position)) w.lavaTicks += 1;
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    w.lines.push(`${ms()} ${where()} ${e.onGround ? "g" : "a"} h${bot.health.toFixed(1)} held ${bot.heldItem?.name ?? "-"}`);
    if (process.env.NOMOVE10J_TRACE && w.lines.length % 20 === 0) console.error(`${w.lines[w.lines.length - 1]} keys ${(["forward", "back", "jump", "sprint", "sneak"] as const).filter((k) => bot.controlState[k]).join(" ")} moving ${bot.pathfinder.isMoving()} mining ${bot.pathfinder.isMining()} building ${bot.pathfinder.isBuilding()}`);
  };
  const said = (name: string) => (...a: unknown[]): void => {
    // Not the whole of an object: a GoalReach holds the client's world (its JSON never ends).
    const text = (x: unknown): string => (typeof x === "string" ? x : x && typeof x === "object" ? JSON.stringify(x, (k, v) => (k === "world" || k === "bot" ? undefined : v))?.slice(0, 300) ?? "" : String(x));
    w.lines.push(`${ms()} [${name}] ${a.map(text).join(" ").slice(0, 300)}`);
    if (process.env.NOMOVE10J_TRACE) console.error(w.lines[w.lines.length - 1]);
  };
  const onPath = (...a: unknown[]): void => {
    const r = a[0] as { status: string; path: Array<{ x: number; y: number; z: number; toBreak?: unknown[]; toPlace?: unknown[]; clutch?: unknown }> };
    w.plans.push(`${ms()} ${r.status}/${r.path.length}`);
    w.lines.push(`${ms()} [path_update] ${r.status} at ${where()}: ${r.path.slice(0, 14).map((n) => `${n.x},${n.y},${n.z}${n.toBreak?.length ? ` b${n.toBreak.length}` : ""}${n.toPlace?.length ? ` p${n.toPlace.length}` : ""}${n.clutch ? " C" : ""}`).join(" > ")}`);
    if (process.env.NOMOVE10J_TRACE) console.error(w.lines[w.lines.length - 1].slice(0, 300));
  };
  // What the walk dug and placed near the bot, as the client's world changes (a block to air: dug; air, a plant or a snow
  // layer to a block: placed).
  const AIRY = /^(air|cave_air|void_air)$/;
  const onUpdate = (old: { name?: string; position?: Vec3 } | null, now: { name?: string; boundingBox?: string; position?: Vec3 } | null): void => {
    if (!old?.position || !now || old.position.distanceTo(bot.entity.position) > 8) return;
    if (!AIRY.test(old.name ?? "") && !/^(water|lava|fire|soul_fire)$/.test(old.name ?? "") && AIRY.test(now.name ?? "")) {
      w.dug.push(`${old.name}@${old.position}`);
      w.lines.push(`${ms()} [dug] ${old.name} at ${old.position}`);
    } else if (now.boundingBox === "block" && (AIRY.test(old.name ?? "") || /^(snow|short_grass|fern|tall_grass|lava|water)$/.test(old.name ?? ""))) {
      w.placed.push(`${now.name}@${old.position}${AIRY.test(old.name ?? "") ? "" : ` (on ${old.name})`}`);
      w.lines.push(`${ms()} [placed] ${now.name} at ${old.position} (was ${old.name})`);
    }
  };
  const events: Array<[string, (...a: unknown[]) => void]> = [
    ["path_update", onPath],
    ["blockUpdate", onUpdate as (...a: unknown[]) => void],
    ...["path_reset", "path_stop", "goal_reached", "staged_walk", "step_held", "edge_hold", "wedged_replan", "idle_replan", "clutch_drop", "reaction_start", "reaction_end", "lava_bridge", "boat_down", "place_cost_replan", "search_stuck"].map((n) => [n, said(n)] as [string, (...a: unknown[]) => void])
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

interface Outcome {
  ok: boolean;
  text: string;
  ms: number;
  at: Vec3;
}

/** One rep: the program (or the walk), measured. */
async function rep(t: TestContext, name: string, n: number, walk: () => Promise<{ ok: boolean; text: string }>): Promise<{ row: string; w: Watch; out: Outcome; placed: number; clutches: string; cells: Array<{ x: number; y: number; z: number }> }> {
  const bot = arena.bot;
  const t0 = Date.now();
  const clutchBefore = clutchReports(bot).length;
  const w = watch(t0);
  if (!process.env.NOMOVE10J_NO_REFLEXES) arena.body.reflexes.start();
  let result: { ok: boolean; text: string };
  const say = (what: string): void => {
    if (process.env.NOMOVE10J_TRACE) console.error(`10j rep ${name} ${n}: ${what} at ${((Date.now() - t0) / 1000).toFixed(1)} s, ${bot.entity.position.toString()}, reacting ${arena.body.reflexes.reacting ?? "-"}`);
  };
  say("the walk");
  try {
    result = await walk();
  } catch (error) {
    result = { ok: false, text: `threw ${error instanceof Error ? error.message : String(error)}` };
  }
  const ms = Date.now() - t0;
  say(`the walk ended: ${result.text.slice(0, 120)}`);
  // A landing and its health.
  await sleep(1200);
  w.stop();
  await quiet();
  say("quiet");
  const at = bot.entity.position.clone();
  const placed = w.placed.length;
  const cells = clutchReports(bot)
    .slice(clutchBefore)
    .map((r) => (r as { cell?: { x: number; y: number; z: number } }).cell ?? { x: 0, y: 0, z: 0 });
  const clutches = clutchReports(bot)
    .slice(clutchBefore)
    .map((r) => `${r.placedTick !== null ? `placed t${r.placedTick}` : "none"} landed t${r.landedTick} fell ${r.fell} health ${r.healthBefore}->${r.healthAfter ?? "?"}${r.why.length ? ` (${r.why.join("; ")})` : ""}`)
    .join(" | ");
  const out: Outcome = { ok: result.ok, text: result.text, ms, at };
  const row = `${name.toUpperCase()} ${n}: ${w.died ? "DIED" : "alive"}, ${(ms / 1000).toFixed(1)} s: ${result.text.slice(0, 260)}; at ${at.x.toFixed(1)},${at.y.toFixed(1)},${at.z.toFixed(1)}; min health ${w.minHealth.toFixed(1)}; lava ticks ${w.lavaTicks}; blocks placed ${placed}${placed ? ` (${[...new Set(w.placed.map((d) => d.split("@")[0]))].join(" ")})` : ""}, dug ${w.dug.length}${w.dug.length ? ` (${[...new Set(w.dug.map((d) => d.split("@")[0]))].join(" ")})` : ""}; first plans ${w.plans.slice(0, 4).join(" ")}${clutches ? `; clutch ${clutches}` : ""}`;
  t.diagnostic(row);
  console.log(row);
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${name}-${n}.txt`), `${row}\n${w.lines.join("\n")}\n`);
  }
  if (w.died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  return { row, w, out, placed, clutches, cells };
}

async function program(code: string, timeoutMs: number): Promise<{ ok: boolean; text: string }> {
  const r = await arena.body.runProgram(code, { timeoutMs });
  return r.status === "ok" ? { ok: true, text: `ok ${JSON.stringify(r.value ?? null).slice(0, 200)}` } : { ok: false, text: `${r.status}: ${(r.error?.message ?? "").slice(0, 300)}` };
}

// ---- The Nether's places of z10a-s5.

interface NetherDrill {
  name: string;
  run: string;
  place: Place;
  kit: Kit;
  at: { x: number; y: number; z: number };
  code: string;
  timeoutMs: number;
  /** Arrived: the end within this of the goal (x, z, and y when given). */
  goal: { x: number; y?: number; z: number; within: number };
  /** Cells set to air after the lay: the place as it was at the case (the run's own digs before it, its blocks placed after it). */
  cleared?: Array<[number, number, number]>;
}

/** z10a-s5's shaft down onto its portal's beam (it came down it at 119.03 min, "in the air" at (423.4, 43.8, 1005.5); its look at 119.39: (423, 43, 1005) air). */
const SHAFT: Array<[number, number, number]> = [
  [423, 43, 1005],
  [423, 44, 1005],
  [423, 45, 1005],
  [423, 46, 1005]
];

/** The blocks the copy (97 min) holds that z10a-s5 placed after 89.23 min (the model's bridging by hand, 94 to 96 min): not there at the case. */
const BRIDGE_LATER: Array<[number, number, number]> = [
  [277, 65, 843],
  [277, 64, 842],
  [276, 64, 842]
];

const NETHER: NetherDrill[] = [
  { name: "beam", run: "z10a-s5's goTo (423, 38, 1005) range 1 from its portal's top beam (120.94 min)", place: PORTAL, kit: LEDGE_KIT, at: { x: 423.5, y: 42, z: 1005.5 }, code: "return await mc.goTo({x: 423, y: 38, z: 1005}, {range: 1, timeoutMs: 30000});", timeoutMs: 45000, goal: { x: 423.5, y: 38, z: 1005.5, within: 2.5 }, cleared: SHAFT },
  { name: "beamEast", run: "z10a-s5's goTo (430, 1005) range 1 from the beam's east end (119.81 min)", place: PORTAL, kit: LEDGE_KIT, at: { x: 425.5, y: 42, z: 1005.5 }, code: "return await mc.goTo({x: 430, z: 1005}, {range: 1, timeoutMs: 60000});", timeoutMs: 75000, goal: { x: 430.5, z: 1005.5, within: 2.5 }, cleared: [...SHAFT, [424, 43, 1005], [425, 43, 1005]] },
  { name: "bridge", run: "z10a-s5's search walk to (259, 65, 838) range 2 from its lava bridge's end (89.23 min)", place: BRIDGE, kit: BRIDGE_KIT, at: { x: 277.5, y: 65, z: 843.5 }, code: "return await mc.goTo({x: 259, y: 65, z: 838}, {range: 2, timeoutMs: 90000});", timeoutMs: 110000, goal: { x: 259.5, y: 65, z: 838.5, within: 3.5 }, cleared: BRIDGE_LATER }
];

for (const d of NETHER) {
  test(`${d.name}: ${d.run}: no 'no move from here'; the walk builds or digs its way`, { skip: !want(d.name) }, async (t) => {
    const bad: string[] = [];
    for (let n = 1; n <= REPS; n++) {
      await layPlace(d.place);
      for (const [x, y, z] of d.cleared ?? []) await nether(`setblock ${x} ${y} ${z} minecraft:air`);
      if (d.cleared?.length) await eventually(() => d.cleared!.every(([x, y, z]) => arena.bot.blockAt(new Vec3(x, y, z))?.name === "air"), "the run's own digs", 5000);
      await giveKit(d.kit, "iron_pickaxe");
      await toStart("the_nether", d.at);
      // After the teleport onto the place (a hurt seen once at the walk's start on the beam, before any step: the drop off
      // the roof's teleport), so the walk's own health is what is measured.
      await healed();
      await sleep(500);
      const r = await rep(t, d.name, n, () => program(d.code, d.timeoutMs));
      const p = r.out.at;
      const off = Math.hypot(p.x - d.goal.x, p.z - d.goal.z, d.goal.y === undefined ? 0 : p.y - d.goal.y);
      if (/no move from here/.test(r.out.text)) bad.push(`rep ${n}: no move from here`);
      if (r.w.died || r.w.lavaTicks > 0) bad.push(`rep ${n}: ${r.w.died ? "died" : `${r.w.lavaTicks} lava ticks`}`);
      if (d.name !== "bridge" && off > d.goal.within) bad.push(`rep ${n}: ended ${off.toFixed(1)} from the goal (${r.out.text.slice(0, 120)})`);
    }
    assert.deepEqual(bad, []);
  });
}

// ---- The arena's builds.

const C = (): { x: number; y: number; z: number } => arena.origin;
const fill = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<string> => {
  const c = C();
  return overworld(`fill ${c.x + x0} ${c.y + y0} ${c.z + z0} ${c.x + x1} ${c.y + y1} ${c.z + z1} ${block}`);
};
const setblock = (x: number, y: number, z: number, block: string): Promise<string> => {
  const c = C();
  return overworld(`setblock ${c.x + x} ${c.y + y} ${c.z + z} ${block}`);
};

/** The arena reset, the kit given, the bot healed. */
async function arenaReady(kit: Kit, hand: string): Promise<void> {
  await quiet();
  await arena.reset();
  await giveKit(kit, hand);
  await healed();
}

test("reach: z10a-s5's walk back to its furnace 3 off, within reach and out of sight (goWithinReach): the walk finds a place it sees the furnace from", { skip: !want("reach") }, async (t) => {
  const bad: string[] = [];
  for (let n = 1; n <= REPS; n++) {
    await arenaReady([["cobblestone", 16], ["iron_pickaxe", 1]], "iron_pickaxe");
    // A wall of obsidian from floor to roof at z 1, x -12 to 8 (the way round it at its east end); the furnace 2 behind it.
    await fill(-12, 0, 1, 8, 8, 1, "minecraft:obsidian");
    // A second wall behind the furnace's row, x -4 to 12, z 4: the way round is long (a winding corridor).
    await fill(-4, 0, 4, 12, 8, 4, "minecraft:obsidian");
    await setblock(0, 0, 3, "minecraft:furnace[facing=south]");
    // The bot within reach of it already (3.2 from the eyes to its middle), as the run's at 3 off: no cell nearer by the goal's measure.
    await toStart("overworld", { x: C().x + 0.5, y: C().y, z: C().z + 0.5 });
    const furnace = new Vec3(C().x, C().y, C().z + 3);
    const r = await rep(t, "reach", n, async () => {
      try {
        await goWithinReach(arena.body.context(), furnace, "back to the furnace");
        return { ok: true, text: "ok" };
      } catch (error) {
        return { ok: false, text: error instanceof Error ? error.message : String(error) };
      }
    });
    if (/no move from here/.test(r.out.text)) bad.push(`rep ${n}: no move from here`);
    if (!r.out.ok) bad.push(`rep ${n}: ${r.out.text.slice(0, 140)}`);
  }
  assert.deepEqual(bad, []);
});

/**
 * A ledge `h` high of `block` (x -4 to -1, z -2 to 2, its top at y h - 1), the bot on it at (-1.5, h, 0.5); the floor east
 * (a lava pool with `lava`). Obsidian: no way down through it (an iron pickaxe digs it in no time the planner takes), as
 * z10a-s5's portal frame; stone: dug down as before (the line's way), or the clutch where that is cheaper.
 */
async function buildLedge(h: number, block: string, lava: boolean): Promise<Vec3> {
  await fill(-4, 0, -2, -1, h - 1, 2, `minecraft:${block}`);
  if (lava) {
    // A pool one deep east of the ledge's foot, x 0 to 3, z -2 to 2 (its floor the arena's stone dug out), the goal beyond it.
    await fill(0, -1, -2, 3, -1, 2, "minecraft:lava");
    await fill(0, -2, -2, 3, -2, 2, "minecraft:stone");
  }
  return new Vec3(C().x - 1.5, C().y + h, C().z + 0.5);
}

for (const [name, h, block, lava] of [
  ["drop4", 4, "obsidian", false],
  ["drop5", 5, "obsidian", false],
  ["drop6", 6, "obsidian", false],
  ["drop4s", 4, "stone", false],
  ["drop5s", 5, "stone", false],
  ["drop6s", 6, "stone", false],
  ["dropLava", 4, "obsidian", true]
] as Array<[string, number, string, boolean]>) {
  const clutchOnly = block === "obsidian" && !lava;
  const outcome = lava ? "never into the lava" : clutchOnly ? (h === 4 ? "down on a block placed in the fall, no damage" : `no way down without a fall that hurts (${h - 1} with one block): no damage, said so`) : "down, no damage";
  test(`${name}: off a ${block} ledge ${h} high${lava ? " over a lava pool" : ""} to the floor east: ${outcome}`, { skip: !want(name) }, async (t) => {
    const bad: string[] = [];
    let clutched = 0;
    for (let n = 1; n <= REPS; n++) {
      await arenaReady([["netherrack", 32], ["iron_pickaxe", 1]], "iron_pickaxe");
      const start = await buildLedge(h, block, lava);
      await toStart("overworld", { x: start.x, y: start.y, z: start.z });
      const goal = lava ? { x: C().x + 5, y: C().y, z: C().z } : { x: C().x + 3, y: C().y, z: C().z };
      const r = await rep(t, name, n, () => program(`return await mc.goTo({x: ${goal.x}, y: ${goal.y}, z: ${goal.z}}, {range: 1, timeoutMs: 25000});`, 40000));
      if (r.clutches.includes("placed")) clutched++;
      if (r.w.died || r.w.lavaTicks > 0) bad.push(`rep ${n}: ${r.w.died ? "died" : `${r.w.lavaTicks} lava ticks`}`);
      if (r.w.minHealth < 20) bad.push(`rep ${n}: health ${r.w.minHealth}`);
      // The pool: x 0 to 3, z -2 to 2, at the floor's level (y -1).
      const overPool = (c: { x: number; y: number; z: number }): boolean => c.x - C().x >= 0 && c.x - C().x <= 3 && Math.abs(c.z - C().z) <= 2;
      if (lava && r.cells.some(overPool)) bad.push(`rep ${n}: a clutch over the lava (${r.clutches})`);
      if (!lava && (h === 4 || !clutchOnly) && !r.out.ok) bad.push(`rep ${n}: ${r.out.text.slice(0, 140)}`);
    }
    if (name === "drop4") assert.equal(clutched, REPS, `every rep down by the clutch (${clutched} of ${REPS})`);
    assert.deepEqual(bad, []);
  });
}

for (const [name, cell] of [
  ["snow1", "minecraft:snow[layers=1]"],
  ["snow2", "minecraft:snow[layers=2]"],
  ["grass", "minecraft:short_grass"]
] as Array<[string, string]>) {
  test(`${name}: a tower of 3 from a cell holding ${cell.replace("minecraft:", "")}: ${name === "snow2" ? "dug first, as vanilla needs" : "the block replaces it, nothing dug"}`, { skip: !want(name) }, async (t) => {
    const bad: string[] = [];
    for (let n = 1; n <= REPS; n++) {
      // Cobblestone: the plugin's own scaffolding, so the line towers too (with netherrack alone it plans no tower: cause 2).
      await arenaReady([["cobblestone", 16]], "cobblestone");
      // Dirt under the cell (short grass needs it; snow sits on it as on stone), the cell itself, the bot in it.
      await setblock(0, -1, 0, "minecraft:dirt");
      await setblock(0, 0, 0, cell);
      await eventually(() => arena.bot.blockAt(new Vec3(C().x, C().y, C().z))?.name === cell.replace(/^minecraft:|\[.*$/g, ""), "the cell at the client", 5000);
      const goal = { x: C().x, y: C().y + 3, z: C().z };
      const r = await rep(t, name, n, () => program(`return await mc.goTo({x: ${goal.x}, y: ${goal.y}, z: ${goal.z}}, {range: 0, timeoutMs: 20000});`, 30000));
      const dugCell = r.w.dug.filter((d) => /^(snow|short_grass)@/.test(d)).length;
      if (!r.out.ok) bad.push(`rep ${n}: ${r.out.text.slice(0, 140)}`);
      if (name === "snow2" ? dugCell !== 1 : dugCell !== 0) bad.push(`rep ${n}: the cell's ${cell} dug ${dugCell} times`);
    }
    assert.deepEqual(bad, []);
  });
}
