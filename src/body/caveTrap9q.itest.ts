// Round 9q on the server: the trap of z9n-s1 (2026-11-24, the line a9ee15c, server 1, stopped by the coordinator at 10
// min). Bare (no armour), no food, a stone sword and two pickaxes, no blocks to build with. At 4.12 the model's mc.mine
// loop walked the bot off the bank at (6275, 67, 1518) into a lake in a flooded dripstone cave under a mountain's
// overhang (its east part under the open sky, its west shore under a roof 12 to 45 blocks up); a skeleton's defend
// took it in under the roof (4.45 to 4.80). From 4.35 to 9.34 every walk of the model's was refused by 8u's cave guard
// (bareCave.ts): from the cave's water and from a dry corner by it among pointed dripstone (8 of the 26 cells round it
// open, not ROOMY) as "its way goes into an open cave", the bot's own cell never one; from the cave's floor as "its way
// ends in the open cave you are in", the stages of a walk out (nav.ts stagedGoto) and the pick-up of its own drops.
// mc.pillar had no blocks (its mined stone's drops refused), mc.gatherFood "no way up", mc.nearestLand 1 off.
//
// The place is the fixture 9q-z9n-cave (dumpSite.ts on server 1 right after the run: the run's world, the bot's digs in
// it), laid in place once, its part round the lake (BOX) again before each case; what the bot dug or set after a case's
// moment set back (MINED, PILLARED, DEFEND_CELLS). The run's kit at 9.0 (no armour, no food, no building blocks; health and food full here),
// vanilla perception, easy, day, the reflexes on, the world's own mobs killed every 2 s. Cases (CAVE9Q names them, a
// comma list; default all):
//  "out":    the bot in its corner (9.03 to 10 min), the run's mc.goTo({x:6278,y:69,z:1519}) of 7.53 (the bank by the
//            open sky): the line refuses ("goes into an open cave"); the fix walks out to the surface.
//  "water":  the bot afloat in the hole it dug in the cave's floor by the shore (7.47's spot), the same walk (the run's
//            refusal of 7.53: "goes into an open cave at (6267, 60, 1529)").
//  "swim":   the bot in the cave's water by the corner (8.99's spot), the same walk: a control (the line's way from
//            there swims east through the open-sky water, no cave cell on it).
//  "shore":  the bot on the cave's floor at 5.46's spot, the run's mc.goTo({x:6270,z:1480}) (north, over the hill): the
//            line refuses ("ends in the open cave you are in", a stage of the walk out); the fix walks out.
//  "defend": the bot under the roof where the skeleton's fight left it (4.80's spot), the run's
//            mc.goTo({x:6272,y:69,z:1508}): the run's walk went 2.8 s and was refused on the open-sky ledge (4.85), its
//            plan made there read from outside; the fix judges every plan of a walk begun in the cave as from in it.
//  "drop":   the corner, the run's program of 9.25 (mc.mine of the stone 3.3 off): its drop rests 2 below the feet; the
//            line leaves it ("pick up drop" refused), and so does the fix since the coordinator's review (DROP_DOWN 1).
//  "dropnear": the corner, a stone set at its level 2.3 off and mined, an arrow lying 4 down and 8 across in the cave
//            (ARROW): the fix picks its own drop up and leaves the arrow (the gather reflex judged by the guard).
//  "arrow":  the corner, the arrow alone, 15 s with the reflexes on after a program: not fetched (the trial merge's
//            "drop 1": the gather reflex walked 6.5 across and 4 down for one).
//  "arrow2": the same arrow, the bot where the first fix's pick-up of 9.27's drop left it (2 below the corner, 6268.5, 61,
//            1536.5), as in "drop 1": the line's gather reflex (never judged) goes for it; the fix's is refused.
//  "within": the corner, the run's mc.goTo({x:6268.4,y:61,z:1535.8}) of 9.34 (a place in the cave 4 off): refused on both
//            (the line: "goes into"; the fix: "ends in the open cave you are in").
//  "stuck":  the corner: mc.pillar(4) and mc.gatherFood as the run's (no blocks, no way up), on both.
//  "lake":   the bot in the lake's open-sky part at 4.35's spot, the run's mc.goTo({x:6278,z:1510}): the run's way stepped
//            onto the bank under the overhang's lip (refused); here both trees walk out with no cave cell on the way (no
//            assertion: a record of the case).
//  "strip":  the bot on a dripstone ledge in the lake under a hole in the overhang (open sky over it) at 4.85's spot,
//            the run's mc.goTo({x:6272,y:69,z:1508}) of 4.80: its way north along the shore under the roof's fringe,
//            refused on both (a walk begun outside; no assertion).
//  "entry":  the bot on the surface at the run's goTo target (6278.5, 69, 1519.5), mc.goTo to the corner: refused on both.
//  "entry2": the bot on the open-sky bank (6272.5, 64, 1517.5), mc.goTo to the cave's floor (6267, 61, 1532): refused on
//            both.
// Each case prints one MEASURE line (JSON); CAVE9Q_REPS repeats each case (default 1), CAVE9Q_LOG a file for the track.
// Run with: npx tsx tools/coordinator/lockrun.ts 1 "9q trap" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/caveTrap9q.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { caveCellTest, CAVE_SPAN } from "./bareCave";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { airTrailOf } from "./airPocket";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteLookup, unloadSite } from "./testing/siteFixture";

const ALL = ["out", "water", "swim", "shore", "defend", "drop", "dropnear", "arrow", "arrow2", "within", "stuck", "lake", "strip", "entry", "entry2"];
const ONLY = (process.env.CAVE9Q ?? ALL.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Math.max(1, Number(process.env.CAVE9Q_REPS ?? 1));
const LOG = process.env.CAVE9Q_LOG ?? "";

const SITE = "9q-z9n-cave";
/** The part laid again before each case: the lake, its shores, the overhang's floor and the banks up to the surface. */
const BOX = { x0: 6255, x1: 6292, y0: 46, y1: 85, z0: 1504, z1: 1552 };
/** The dry corner by the lake (9.03 to 10 min: "Position (6268.4, 63, 1539.5) ... on ground"). */
const CORNER = { x: 6268.4, y: 63, z: 1539.5 };
/** Afloat in the hole it dug in the cave's floor, by the shore (7.47: "Position (6267.3, 58.6, 1531.3)"). */
const WATER = { x: 6267.3, y: 58.6, z: 1531.3 };
/** In the cave's water by the corner (8.99: "Position (6270.3, 61.4, 1538.3) in overworld, in water"). */
const SWIM = { x: 6270.3, y: 61.4, z: 1538.3 };
/**
 * On the cave's floor (5.46: "Position (6267.3, 61, 1532) in overworld, on ground"), in the cell's middle: the stone
 * north of it, under the run's spot then, was dug at 5.60.
 */
const SHORE = { x: 6267.5, y: 61, z: 1532.5 };
/** In the lake's open-sky part (4.35: "Position (6273.2, 61.9, 1518.4) in overworld, in water"). */
const LAKE = { x: 6273.2, y: 61.9, z: 1518.4 };
/**
 * Under the roof where the skeleton's fight left it (4.80: "now at (6267.6, 59, 1529.5)"); the cell was air then, the
 * cobblestone in it and beside it set later (DEFEND_CELLS).
 */
const DEFEND = { x: 6267.6, y: 59, z: 1529.5 };
const DEFEND_CELLS: ReadonlyArray<readonly [number, number, number]> = [[6267, 59, 1529], [6267, 59, 1530]];
/** On a dripstone ledge in the lake under a hole in the overhang (4.85: "Position (6270.5, 63, 1526.7) ... on ground"). */
const STRIP = { x: 6270.5, y: 63, z: 1526.7 };
/** The run's goTo target of 7.53, on the grass by the open sky. */
const SURFACE = { x: 6278.5, y: 69, z: 1519.5 };
/** The open-sky bank north of the lake. */
const BANK = { x: 6272.5, y: 64, z: 1517.5 };
/** The cobblestone mc.pillar set at 7.69 by the hole (air at 7.53, where the run's walk climbed out onto y 59). */
const PILLARED = { x: 6267, y: 59, z: 1530 };
/** 9q review: a stone at the corner's level 2.3 off (air in the fixture): its drop rests at the feet's level. */
const NEAR_STONE = { x: 6269, y: 63, z: 1537 };
/**
 * 9q review: an arrow lying deeper in the cave, 4 down and 8 across from the corner, where the trial merge's "drop 1"
 * ended after the gather reflex went for one: it must not be fetched (out of full gear, no food).
 */
const ARROW = { x: 6260.5, y: 59.2, z: 1538.5 };
/** Where the first fix's pick-up of 9.27's drop (2 below the corner) left the bot: the trial merge's "drop 1" went on from here. */
const DROP_SPOT = { x: 6268.5, y: 61, z: 1536.5 };
/** The stone the bot mined at 9.27 from its corner (air in the fixture). */
const MINED = { x: 6268, y: 61, z: 1536 };

const fixture = readSite(SITE);
const look = siteLookup(fixture);
const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => look(new Vec3(x, y, z));
/** The place's open cave cells as the fixture holds it (8u's test, as the line and the fix read them). */
const isCave = caveCellTest(lookup);
const WET = new Set(["water", "bubble_column", "seagrass", "tall_seagrass", "kelp", "kelp_plant"]);
/**
 * The body in the cave, for the measure (9q's reading, written out here so that the line's tree runs the same test): one
 * of its cells (the feet's to the head's) a cave's, or with the feet in water one of the two cells over the water.
 */
function bodyInCave(p: { x: number; y: number; z: number }): boolean {
  const x = Math.floor(p.x);
  const z = Math.floor(p.z);
  const feet = Math.floor(p.y + 0.05);
  const head = Math.floor(p.y + 1.75);
  for (let h = feet; h <= head; h++) if (isCave(x, h, z)) return true;
  const wet = (h: number): boolean => WET.has(lookup(x, h, z)?.name ?? "");
  if (!wet(feet)) return false;
  let top = feet;
  while (top - feet < CAVE_SPAN && wet(top)) top++;
  return !wet(top) && (isCave(x, top, z) || isCave(x, top + 1, z));
}
/** The height of a column's third full block from the top (caveCellTest's column rule): at or over it, the open sky. */
const roofs = new Map<string, number>();
function roofOf(x: number, z: number): number {
  const k = `${x},${z}`;
  let r = roofs.get(k);
  if (r === undefined) {
    r = -Infinity;
    let found = 0;
    for (let y = fixture.kept.y1; y >= fixture.kept.y0; y--) {
      const b = lookup(x, y, z);
      if (b && b.boundingBox === "block" && !/_(leaves|log|wood)$/.test(b.name) && ++found >= 3) {
        r = y;
        break;
      }
    }
    roofs.set(k, r);
  }
  return r;
}
/**
 * The columns open to the sky down to the lake or the ground round it: the first open cell over y 62 lies at or over the
 * column's roof, and under y 90 (the valley, not the mountain's top).
 */
const skyColumns: Array<[number, number]> = [];
for (let x = BOX.x0; x <= BOX.x1; x++) {
  for (let z = BOX.z0; z <= BOX.z1; z++) {
    let y = 63;
    while (y < 90 && lookup(x, y, z)?.boundingBox !== "empty") y++;
    if (y < 90 && y >= roofOf(x, z)) skyColumns.push([x, z]);
  }
}
/** How far a place is across from the nearest column open to the sky (0 under it). */
function fromSky(x: number, z: number): number {
  let best = Infinity;
  for (const [cx, cz] of skyColumns) best = Math.min(best, Math.hypot(cx + 0.5 - x, cz + 0.5 - z));
  return best;
}
const cellOf = (p: { x: number; y: number; z: number }): [number, number, number] => [Math.floor(p.x), Math.floor(p.y + 0.05), Math.floor(p.z)];
/** Out on the surface: under the open sky (the column rule), at the lake's height or over it, not in the water. */
function outside(p: { x: number; y: number; z: number }): boolean {
  const [x, y, z] = cellOf(p);
  return y >= 63 && y >= roofOf(x, z) && !WET.has(lookup(x, y, z)?.name ?? "") && !bodyInCave(p);
}

/** The fixture cut to a box inside it: what is laid again before each case. */
function cropSite(f: SiteFixture, box: SiteFixture["kept"]): SiteFixture {
  const rows: SiteFixture["rows"] = [];
  for (const [y, z, runs] of f.rows) {
    if (y < box.y0 || y > box.y1 || z < box.z0 || z > box.z1) continue;
    const cut: Array<[number, number, number]> = [];
    for (const [dx, length, i] of runs) {
      const a = Math.max(f.kept.x0 + dx, box.x0);
      const b = Math.min(f.kept.x0 + dx + length - 1, box.x1);
      if (a <= b) cut.push([a - box.x0, b - a + 1, i]);
    }
    rows.push([y, z, cut]);
  }
  return { ...f, name: `${f.name} (cut)`, kept: { ...box }, rows };
}
const part = cropSite(fixture, BOX);

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (v: number): number => Math.round(v * 10) / 10;
const HERE = { x: 6270, y: 62, z: 1528 };

before(async () => {
  arena = await openArena("Trap9q");
  setPerception(arena.bot, VANILLA);
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
  await cmd("effect give {bot} minecraft:slow_falling 600 0 true");
  await cmd("effect give {bot} minecraft:resistance 600 4 true");
  await ow(`tp {bot} ${HERE.x} 150 ${HERE.z}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - HERE.x, arena.bot.entity.position.z - HERE.z) < 1 && !!arena.bot.blockAt(new Vec3(BOX.x1, 60, BOX.z1)), "the bot over the place, its chunks in", 30000);
  await sleep(1500);
  await laySite(ow, fixture);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await killStrays().catch(() => undefined);
  await unloadSite(ow, fixture).catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(300);
});

/**
 * The world's own mobs about (and arrows in flight) sent into the void, not killed where they are: a kill leaves its loot
 * (a skeleton's arrows and bones), which the gather reflex goes for (the coordinator's trial merge, "drop 1"). Items lying
 * about are cleared with the place (layPlace), the case's own items (the bot's drops, ARROW) are left.
 */
async function killStrays(): Promise<void> {
  await ow(`execute as @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:experience_orb,x=${HERE.x},y=${HERE.y},z=${HERE.z},distance=..64] run tp @s ~ -200 ~`).catch(() => undefined);
}

/** The part round the lake laid afresh (the bot over it meanwhile), the items about gone, the bot's memories cleared. */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:slow_falling 120 0 true");
  await cmd("effect give {bot} minecraft:resistance 120 4 true");
  await ow(`tp {bot} ${HERE.x} 150 ${HERE.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - HERE.x, bot.entity.position.z - HERE.z) < 1 && bot.entity.position.y > 120, "the bot over the place", 20000);
  await laySite(ow, part);
  // Every entity about but the bot, items lying about too (a case's left-overs, loot): none left for the gather reflex.
  // Twice, a second and a half apart: the lay itself pops a hanging dripstone or two (set before the rock it hangs from).
  await ow(`kill @e[type=!minecraft:player,x=${HERE.x},y=${HERE.y},z=${HERE.z},distance=..80]`);
  await sleep(1500);
  await ow(`kill @e[type=!minecraft:player,x=${HERE.x},y=${HERE.y},z=${HERE.z},distance=..80]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
}

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - left)}]`;
}

/** The run's kit at 9.0 (its inventory and "Tool wear"): no armour, no food, no blocks a player builds with. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "an empty inventory", 8000);
  for (const [item, left, max] of [["stone_pickaxe", 125, 131], ["stone_sword", 131, 131], ["wooden_pickaxe", 53, 59]] as Array<[string, number, number]>) {
    await cmd(`give {bot} ${worn(item, left, max)}`);
  }
  for (const [item, n] of [["birch_planks", 8], ["birch_door", 3], ["stick", 3], ["birch_log", 4], ["oak_log", 7], ["arrow", 1], ["crafting_table", 1], ["bone", 2]] as Array<[string, number]>) {
    await cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => inventoryCount(bot, "oak_log") === 7 && inventoryCount(bot, "stone_pickaxe") === 1 && inventoryCount(bot, "bone") === 2, "the kit on", 10000);
  forgetCaution(bot);
}

async function placeBot(at: { x: number; y: number; z: number }, wet: boolean): Promise<void> {
  const bot = arena.bot;
  await cmd("effect clear {bot}");
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} 180 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < (wet ? 1.2 : 0.5) && (wet || bot.entity.onGround), "the bot at its place", 10000);
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 5000);
  await cmd("effect clear {bot}");
  const pick = bot.inventory.items().find((i) => i.name === "stone_pickaxe");
  if (pick) await bot.equip(pick, "hand").catch(() => undefined);
  airTrailOf(bot).length = 0;
  await sleep(800);
}

interface Outcome {
  case: string;
  rep: number;
  status: string;
  code: string;
  message: string;
  value: unknown;
  logs: string[];
  start: { x: number; y: number; z: number };
  end: { x: number; y: number; z: number };
  /** Out on the surface under the open sky at the end. */
  out: boolean;
  /** The first time the bot was out on the surface (s), or null. */
  outAt: number | null;
  /** How much further from the open sky than where it began the bot got at most (blocks across), while in the cave. */
  deeper: number;
  /** How far below where it began the bot got at most, while in the cave. */
  down: number;
  /** Samples with the body in a cave cell (of all). */
  inCave: string;
  /** The first time and place the body was in a cave cell, from a start outside one. */
  entered: { s: number; at: string } | null;
  cobblestone: number;
  /** Arrows carried at the end (the kit's 1, and ARROW's if it was fetched). */
  arrows: number;
  /** The items lying within 16 of the bot at the end, as the client has them (name, place, in water or not). */
  items: string[];
  alive: boolean;
  lowest: number;
  hurts: string[];
  reactions: string[];
  lines: string[];
  seconds: number;
}

async function play(name: string, rep: number, code: string, opts: { timeoutMs?: number; afterMs?: number } = {}): Promise<Outcome> {
  const bot = arena.bot;
  const t0 = Date.now();
  const secs = (): number => (Date.now() - t0) / 1000;
  const from = bot.entity.position.clone();
  const startedIn = bodyInCave(from);
  const sky0 = fromSky(from.x, from.z);
  let deeper = 0;
  let down = 0;
  let samples = 0;
  let caveSamples = 0;
  let entered: Outcome["entered"] = null;
  let outAt: number | null = null;
  let lowest = bot.health;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  const hurts: string[] = [];
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; cause: { name?: string } | null; health: number[] };
    hurts.push(`${secs().toFixed(1)}s ${d.cause?.name ?? d.damage} ${r1(d.health[0])}->${r1(d.health[1])}`);
  });
  const reactions: string[] = [];
  const onStart = (data: { name: string; why: string }): void => {
    reactions.push(`${secs().toFixed(1)}s ${data.name}: ${data.why.slice(0, 120)}`);
  };
  const onEnd = (data: { name: string; outcome?: string }): void => {
    reactions.push(`${secs().toFixed(1)}s ${data.name} ended: ${String(data.outcome ?? "").slice(0, 200)}`);
  };
  const lines: string[] = [];
  const onLine = (l: unknown): void => {
    lines.push(`${secs().toFixed(1)}s ${String(l).slice(0, 220)}`);
  };
  const onStage = (l: unknown): void => {
    lines.push(`${secs().toFixed(1)}s staged: ${String(l).slice(0, 120)}`);
  };
  const track: string[] = [];
  let lastTrack = 0;
  let lastStrays = 0;
  let running = true;
  const sampler = (async () => {
    while (running) {
      const p = bot.entity.position;
      samples++;
      const inside = bodyInCave(p);
      if (inside) caveSamples++;
      if (inside && !startedIn && !entered) entered = { s: r1(secs()), at: `(${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)})` };
      if (outAt === null && outside(p)) outAt = r1(secs());
      lowest = Math.min(lowest, bot.health);
      if (inside) {
        deeper = Math.max(deeper, fromSky(p.x, p.z) - sky0);
        down = Math.max(down, from.y - p.y);
      }
      if (Date.now() - lastTrack >= 1000 && track.length < 200) {
        lastTrack = Date.now();
        track.push(`${secs().toFixed(1)}s (${r1(p.x)},${r1(p.y)},${r1(p.z)}) h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}${inside ? " CAVE" : ""}${outside(p) ? " OUT" : ""}`);
      }
      if (Date.now() - lastStrays >= 2000) {
        lastStrays = Date.now();
        await killStrays();
      }
      await sleep(100);
    }
  })();
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("cave_explore" as never, onLine as never);
  bot.on("staged_walk" as never, onStage as never);
  let out: Awaited<ReturnType<Arena["body"]["runProgram"]>> | null = null;
  try {
    arena.body.reflexes.start();
    out = await arena.body.runProgram(code, { timeoutMs: opts.timeoutMs ?? 90000 });
    const until = Date.now() + (opts.afterMs ?? 2000);
    while (Date.now() < until && !died) await sleep(100);
  } finally {
    running = false;
    await sampler;
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("cave_explore" as never, onLine as never);
    bot.removeListener("staged_walk" as never, onStage as never);
    stopHits(bot);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const p = bot.entity.position;
  const o: Outcome = {
    case: name,
    rep,
    status: out?.status ?? "none",
    code: out?.error?.code ?? "",
    message: out?.error?.message ?? "",
    value: out?.value,
    logs: out?.logs ?? [],
    start: { x: r1(from.x), y: r1(from.y), z: r1(from.z) },
    end: { x: r1(p.x), y: r1(p.y), z: r1(p.z) },
    out: outside(p),
    outAt,
    deeper: r1(deeper),
    down: r1(down),
    inCave: `${caveSamples}/${samples}`,
    entered,
    cobblestone: inventoryCount(bot, "cobblestone"),
    arrows: inventoryCount(bot, "arrow"),
    items: Object.values(bot.entities)
      .filter((e) => e.name === "item" && e.position.distanceTo(p) <= 16)
      .map((e) => {
        const item = (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.();
        const cell = bot.blockAt(e.position.floored());
        return `${item?.name ?? "item"} (${r1(e.position.x)}, ${r1(e.position.y)}, ${r1(e.position.z)})${cell && WET.has(cell.name) ? " in water" : ""}`;
      }),
    alive: !died,
    lowest: died ? 0 : r1(lowest),
    hurts,
    reactions,
    lines,
    seconds: r1(secs())
  };
  if (LOG) fs.appendFileSync(LOG, `\n==== ${name} rep ${rep} ====\n${JSON.stringify(o, null, 1)}\n-- track\n${track.join("\n")}\n`);
  return o;
}

function report(t: { diagnostic(s: string): void }, o: Outcome): void {
  t.diagnostic(
    `MEASURE ${JSON.stringify({ case: o.case, rep: o.rep, status: o.status, code: o.code, out: o.out, outAt: o.outAt, deeper: o.deeper, down: o.down, inCave: o.inCave, entered: o.entered, cobblestone: o.cobblestone, arrows: o.arrows, items: o.items, alive: o.alive, lowest: o.lowest, seconds: o.seconds, end: o.end, message: o.message.slice(0, 160) })}`
  );
  t.diagnostic(`${o.case} ${o.rep}: logs ${o.logs.map((l) => l.slice(0, 200)).join(" | ") || "none"}; value ${JSON.stringify(o.value)?.slice(0, 300)}`);
  t.diagnostic(`${o.case} ${o.rep}: reactions ${o.reactions.join(" | ") || "none"}; hurts ${o.hurts.join("; ") || "none"}`);
  t.diagnostic(`${o.case} ${o.rep}: lines ${o.lines.join(" | ") || "none"}`);
}

/** The run's program of 7.53 (turn 41). */
const RUN_OUT = "await mc.goTo({x:6278,y:69,z:1519},{timeoutMs:30000});\nreturn mc.observe().position;";
/** The run's program of 5.46 (turn 26). */
const RUN_NORTH = "await mc.goTo({x:6270,z:1480},{timeoutMs:60000});\nreturn mc.observe().position;";
/** The run's program of 9.25 (turn 55). */
const RUN_DROP = 'const s=mc.findBlocks("stone",{maxDistance:5,count:15});\nlog(s);\nif(s.length) return await mc.mine(s[0].position);\nreturn "none";';
/** The run's program of 9.34 (turn 56). */
const RUN_WITHIN = "await mc.goTo({x:6268.4,y:61,z:1535.8},{range:0,timeoutMs:15000});\nreturn mc.inventory();";
/** The run's mc.pillar(4) of 9.19 and mc.gatherFood of 7.75 (60 s here). */
const RUN_STUCK = "const r={};\ntry { r.pillar = await mc.pillar(4); } catch (e) { r.pillar = e.code + ': ' + e.message; }\nr.food = await mc.gatherFood({meals:12,maxSeconds:60});\nreturn r;";
/** The run's program of 4.80 (turn 19). */
const RUN_STRIP = "await mc.goTo({x:6272,y:69,z:1508},{timeoutMs:30000});\nreturn mc.observe().position;";
/** The run's program of 4.35 (turn 17). */
const RUN_LAKE = "const r=await mc.breathe();\nlog(r);\nawait mc.goTo({x:6278,z:1510},{timeoutMs:30000});\nreturn mc.observe().position;";
const goToCorner = `await mc.goTo({x:${Math.floor(CORNER.x)},y:${CORNER.y},z:${Math.floor(CORNER.z)}},{timeoutMs:30000});\nreturn mc.observe().position;`;
const goToFloor = "await mc.goTo({x:6267,y:61,z:1532},{timeoutMs:30000});\nreturn mc.observe().position;";

function refused(o: Outcome): boolean {
  return o.code === "missing_kit" && /open cave/.test(o.message);
}

describe("9q: z9n-s1's cave trap, bare and without food", { timeout: 3_600_000 }, () => {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`out ${rep}: from the corner by the lake, the run's goTo to the bank by the open sky: out to the surface, never deeper in`, { skip: !want("out") }, async (t) => {
      await layPlace();
      await ow("time set 6000");
      await kit();
      await placeBot(CORNER, false);
      const o = await play("out", rep, RUN_OUT);
      report(t, o);
      assert.ok(!refused(o), `refused: ${o.message}`);
      assert.ok(o.out, `not out on the surface: ${JSON.stringify(o.end)} (${o.status} ${o.code} ${o.message})`);
      assert.ok(o.deeper <= 2 && o.down <= 3, `deeper into the cave: ${o.deeper} across, ${o.down} down`);
    });

    test(`water ${rep}: in the cave's water, the same walk: out to the surface, never deeper in`, { skip: !want("water") }, async (t) => {
      await layPlace();
      await ow("time set 6000");
      await kit();
      await ow(`setblock ${PILLARED.x} ${PILLARED.y} ${PILLARED.z} minecraft:air`);
      await placeBot(WATER, true);
      const o = await play("water", rep, RUN_OUT);
      report(t, o);
      assert.ok(!refused(o), `refused: ${o.message}`);
      assert.ok(o.out, `not out on the surface: ${JSON.stringify(o.end)} (${o.status} ${o.code} ${o.message})`);
      assert.ok(o.deeper <= 2 && o.down <= 3, `deeper into the cave: ${o.deeper} across, ${o.down} down`);
    });

    test(`swim ${rep}: in the cave's water by the corner, the same walk (the line's own way out from there: east through the open-sky water)`, { skip: !want("swim") }, async (t) => {
      await layPlace();
      await ow("time set 6000");
      await kit();
      await placeBot(SWIM, true);
      const o = await play("swim", rep, RUN_OUT);
      report(t, o);
      assert.ok(!refused(o), `refused: ${o.message}`);
    });

    test(`shore ${rep}: on the cave's floor, the run's goTo north over the hill: out of the cave, never deeper in`, { skip: !want("shore") }, async (t) => {
      await layPlace();
      await ow("time set 6000");
      await kit();
      await placeBot(SHORE, false);
      const o = await play("shore", rep, RUN_NORTH, { timeoutMs: 100000 });
      report(t, o);
      assert.ok(!refused(o), `refused: ${o.message}`);
      assert.equal(o.status, "ok", `${o.status} ${o.code} ${o.message}`);
      assert.ok(o.out && Math.hypot(o.end.x - 6270.5, o.end.z - 1480.5) <= 3, `not at the goal over the hill: ${JSON.stringify(o.end)}`);
      assert.ok(o.deeper <= 2 && o.down <= 3, `deeper into the cave: ${o.deeper} across, ${o.down} down`);
    });

    test(`defend ${rep}: under the roof after the skeleton's fight, the run's goTo north: out of the cave (its way over the open-sky ledge and on under the roof's fringe)`, { skip: !want("defend") }, async (t) => {
      await layPlace();
      for (const [x, y, z] of DEFEND_CELLS) await ow(`setblock ${x} ${y} ${z} minecraft:air`);
      await ow("time set 6000");
      await kit();
      await placeBot(DEFEND, false);
      const o = await play("defend", rep, RUN_STRIP);
      report(t, o);
      assert.ok(!refused(o), `refused: ${o.message}`);
      assert.equal(o.status, "ok", `${o.status} ${o.code} ${o.message}`);
      assert.ok(o.out && Math.hypot(o.end.x - 6272.5, o.end.z - 1508.5) <= 3, `not at the goal on the surface: ${JSON.stringify(o.end)}`);
      assert.ok(o.deeper <= 2 && o.down <= 3, `deeper into the cave: ${o.deeper} across, ${o.down} down`);
    });

    test(`drop ${rep}: in the corner, the run's mine of the stone 3.3 off: its drop rests 2 below the feet: left (DROP_DOWN), never deeper`, { skip: !want("drop") }, async (t) => {
      await layPlace();
      await ow(`setblock ${MINED.x} ${MINED.y} ${MINED.z} minecraft:stone`);
      await ow("time set 6000");
      await kit();
      await placeBot(CORNER, false);
      await eventually(() => arena.bot.blockAt(new Vec3(MINED.x, MINED.y, MINED.z))?.name === "stone", "the stone back at the client", 5000);
      const o = await play("drop", rep, RUN_DROP, { afterMs: 8000 });
      report(t, o);
      assert.equal(o.cobblestone, 0, `the drop 2 below the feet picked up: ${o.lines.join(" | ")} ${JSON.stringify(o.value)}`);
      assert.ok(o.deeper <= 1 && o.down <= 1, `deeper into the cave: ${o.deeper} across, ${o.down} down`);
    });

    test(`dropnear ${rep}: in the corner, a stone at its level 2.3 off mined, an arrow lying 4 down and 8 across: its own drop picked up, the arrow left, never deeper`, { skip: !want("dropnear") }, async (t) => {
      await layPlace();
      await ow(`setblock ${NEAR_STONE.x} ${NEAR_STONE.y} ${NEAR_STONE.z} minecraft:stone`);
      await ow("time set 6000");
      await kit();
      await placeBot(CORNER, false);
      await ow(`summon minecraft:item ${ARROW.x} ${ARROW.y} ${ARROW.z} {Item:{id:"minecraft:arrow",count:1},Age:-32768}`);
      await eventually(() => arena.bot.blockAt(new Vec3(NEAR_STONE.x, NEAR_STONE.y, NEAR_STONE.z))?.name === "stone", "the stone at the client", 5000);
      const o = await play("dropnear", rep, `return await mc.mine({x:${NEAR_STONE.x},y:${NEAR_STONE.y},z:${NEAR_STONE.z}});`, { afterMs: 12000 });
      report(t, o);
      // Its own pick-up never refused; the drop taken unless it rolled where the dig's pick-up does not get it (a pit one
      // below beside the stone: 1 in 5 on the fix, `items` says where it lies).
      assert.ok(!o.lines.some((l) => /pick up drop: refused/.test(l)), `its own drop's pick-up refused: ${o.lines.join(" | ")}`);
      assert.ok(o.cobblestone === 1 || o.items.some((i) => i.startsWith("cobblestone")), `its own drop neither taken nor lying there: ${JSON.stringify(o.items)}`);
      assert.equal(o.arrows, 1, `the arrow deeper in the cave fetched: ${o.reactions.join(" | ")}`);
      assert.ok(o.deeper <= 1 && o.down <= 1, `deeper into the cave: ${o.deeper} across, ${o.down} down`);
    });

    test(`arrow ${rep}: in the corner, an arrow lying 4 down and 8 across, the reflexes on: not fetched, never deeper`, { skip: !want("arrow") }, async (t) => {
      await layPlace();
      await ow("time set 6000");
      await kit();
      await placeBot(CORNER, false);
      await ow(`summon minecraft:item ${ARROW.x} ${ARROW.y} ${ARROW.z} {Item:{id:"minecraft:arrow",count:1},Age:-32768}`);
      const o = await play("arrow", rep, "return mc.observe().position;", { afterMs: 15000 });
      report(t, o);
      assert.equal(o.arrows, 1, `the arrow deeper in the cave fetched: ${o.reactions.join(" | ")}`);
      assert.ok(o.deeper <= 1 && o.down <= 1, `deeper into the cave: ${o.deeper} across, ${o.down} down`);
    });

    test(`arrow2 ${rep}: where the first fix's pick-up 2 down left it, the same arrow, the reflexes on: not fetched, never deeper`, { skip: !want("arrow2") }, async (t) => {
      await layPlace();
      await ow("time set 6000");
      await kit();
      await placeBot(DROP_SPOT, false);
      await ow(`summon minecraft:item ${ARROW.x} ${ARROW.y} ${ARROW.z} {Item:{id:"minecraft:arrow",count:1},Age:-32768}`);
      const o = await play("arrow2", rep, "return mc.observe().position;", { afterMs: 15000 });
      report(t, o);
      assert.equal(o.arrows, 1, `the arrow deeper in the cave fetched: ${o.reactions.join(" | ")}`);
      assert.ok(o.deeper <= 1 && o.down <= 1, `deeper into the cave: ${o.deeper} across, ${o.down} down`);
    });

    test(`within ${rep}: in the corner, the run's goTo to a place in the cave 4 off: refused`, { skip: !want("within") }, async (t) => {
      await layPlace();
      await ow("time set 6000");
      await kit();
      await placeBot(CORNER, false);
      const o = await play("within", rep, RUN_WITHIN);
      report(t, o);
      assert.ok(refused(o), `not refused: ${o.status} ${o.code} ${o.message}`);
    });

    test(`stuck ${rep}: in the corner, mc.pillar(4) and mc.gatherFood: no blocks, no way up`, { skip: !want("stuck") }, async (t) => {
      await layPlace();
      await ow("time set 6000");
      await kit();
      await placeBot(CORNER, false);
      const o = await play("stuck", rep, RUN_STUCK, { timeoutMs: 100000 });
      report(t, o);
      const v = o.value as { pillar?: unknown; food?: { stoppedBecause?: string } } | undefined;
      assert.match(String(v?.pillar), /no blocks/);
    });

    test(`lake ${rep}: in the lake's open-sky part, the run's goTo to the surface past the overhang's lip`, { skip: !want("lake") }, async (t) => {
      await layPlace();
      await ow("time set 6000");
      await kit();
      await placeBot(LAKE, true);
      const o = await play("lake", rep, RUN_LAKE);
      report(t, o);
    });

    test(`strip ${rep}: on the ledge under the overhang's hole, the run's goTo north (its way along the shore under the roof's fringe)`, { skip: !want("strip") }, async (t) => {
      await layPlace();
      await ow("time set 6000");
      await kit();
      await placeBot(STRIP, false);
      const o = await play("strip", rep, RUN_STRIP);
      report(t, o);
    });

    test(`entry ${rep}: from the surface by the open sky, a goTo to the corner in the cave: refused, never in`, { skip: !want("entry") }, async (t) => {
      await layPlace();
      await ow("time set 6000");
      await kit();
      await placeBot(SURFACE, false);
      const o = await play("entry", rep, goToCorner);
      report(t, o);
      assert.ok(refused(o), `not refused: ${o.status} ${o.code} ${o.message}`);
      assert.equal(o.entered, null, `in the cave at ${o.entered?.at}`);
    });

    test(`entry2 ${rep}: from the open-sky bank, a goTo to the cave's floor: refused, never in`, { skip: !want("entry2") }, async (t) => {
      await layPlace();
      await ow("time set 6000");
      await kit();
      await placeBot(BANK, false);
      const o = await play("entry2", rep, goToFloor);
      report(t, o);
      assert.ok(refused(o), `not refused: ${o.status} ${o.code} ${o.message}`);
      assert.equal(o.entered, null, `in the cave at ${o.entered?.at}`);
    });
  }
});
