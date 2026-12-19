// Round 14u on the server (docs/phases/14u.md): three wither skeletons at a bot in the full kit on the death places of the wither
// rounds, every answer the owner named as an arm (witherThree.ts witherThreeKnobs). The owner's word of 2026-11-30:
// "Measure what works best against three wither skeletons, maybe even fight them with a shield, otherwise I would say, if
// possible build up 4 blocks and then fight them, and if that does not work just run away, or in a dead end just build himself
// into the wall, 2 blocks, so that the wither skeletons cannot get through."
//
// The places are the fixtures of the rounds before, each laid in place in the Nether by its differences (14j's layDiff, 14o's
// ring of netherrack round the box where the server's own lava stands), the spawners as nether bricks, fire as air:
//  - z14e: 14o's z14e-s5 corridor north end (14o-z14e-s5-corridor), the bot at (1333.5, 66, 495.5) facing south, the three in
//    the corridor south of it (14o's case "run", the skeleton below left out: 14o's fix reads the dead end without it).
//  - z13a: 13u's z13a-s1 bridge (13u-z13a-s1-bridge), the bot at (458.5, 53, -3677.7), the three north on the deck 3.4, 7, 10.5.
//  - z13v: 14j's z13v-s6 crossing (14j-z13v-s6-arms), the bot at (343.6, 64, -231.7), the three west on the deck.
//  - z13n: 14j's z13n-s6 east bridge (14j-z13n-s6-fortress), the bot on its west rim at (441.2, 72, -2103.5), the three nearest
//    of the run's five (7.3 south-east, 8.5 north, 9.9 north-west on the middle bridge).
//  - z10j: 10p's z10j-s1 slope below the bridge (10p-z10j-corridor), the bot at (-1031.5, 61, 2289.5), A 2.2 off up the slope,
//    B below on the bot's own way up the slope's east face, and a third (the run had two and a blaze) beside B.
//  - z11t: 12x's z11t-s4 bridge (12x-z11t-s4-corridor), the bot at (-2273.5, 68, -2145.5), A at hand, B and C 16 and 18 south.
//  - z14g: z14g-s1's first wither flight (14u-z14g-s1-walkway, server 1's world copy at the death, read offline with
//    regionSite.ts): the bot on its own cobblestone at (1478.5, 66, 1363.5) on the stair of findSpawner's climb north of the
//    fortress's walkway, the three on the blocks 2 and 3 over its feet south of it where the run's look had them ((1478.6, 68,
//    1364.9), (1478.7, 68, 1365.7), (1478, 69, 1365.6)). The world copy is 80 s later: the walk out had dug the two blocks
//    they stood on and the run's west wall stood; set back (`patches`), so that the walls' plan reads as the run's ("west 2 to
//    place, south 1 to place, north over a drop", a pocket of 1 cell).
// The kit (the same everywhere, the brief's): a golden helmet, iron chestplate, leggings and boots (15 points), a shield in the
// off hand and two more, an iron sword, an iron pickaxe in the hand, 64 cobblestone, 64 netherrack, 16 cooked porkchops, a water
// bucket; health and food 20. Natural spawning off, easy, vanilla perception. The model's rhythm: a program (mc.wait 6 s), 4 s
// of the model's turn, again; the reflexes cut it as they would the model's. W14U_BLAZE=1: a blaze where the place had one in
// sight (`blaze`), summoned with the three.
// Arms (W14U_ARMS, a list run one after the other in each rep, the order turned every other rep): "line" (every 14u knob off:
// the flight, 13u's dead end with 14k's pillar from 8 clear), "stand" (the shield fight extended to three), "pillar" (up 4 by
// the ring at the flight's start and at each leg's end clear of them, 7h's hold), "walls" (the dead end's walls, not 14k's
// pillar, and the roof where a floor two over the feet lies beside the walls), "standedge" (the stand, not beside a drop or
// lava), "final" (the first choice: stand, standEdge, pillar, roof), "tree" (the knobs as the tree has them: the shipped choice).
// One MEASURE line a rep: dead, the lowest health, the wither skeletons' blows (the shield up or down), blocked, the wither's
// hurts, other hurts, the three killed and when the last of them died, the first answer, the reactions, the arm's own lines.
// Env: W14U_PLACES (default all), W14U_REPS (default 1), W14U_MS (a rep's time, default 60 s), W14U_LOG (an event and tick log),
// W14U_STOP (a file whose presence stops before the next rep).
// Run: npx tsx tools/coordinator/lockrun.ts 2 "14u drill" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/witherThree14u.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { soundName } from "./hearing";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import * as threeModule from "./witherThree";
import { summonArmed } from "./testing/spawnHand";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

interface Place {
  name: string;
  site: string;
  bot: P;
  yaw: number;
  withers: P[];
  /** A blaze in sight of the bot's place (W14U_BLAZE=1). */
  blaze?: P;
  /** Cells set after the lay (the place as it was at the run's moment, where the world copy is later). */
  patches?: Array<[number, number, number, string]>;
  /**
   * Flowing lava neither laid nor taken out (only sources and solids), the falls from above not fed but cut: 14j's crossing,
   * whose falls run on down through the box's floor in the run's world and flood it on a pool server's (its ground under the box).
   */
  flowsFree?: boolean;
}

const PLACES: Place[] = [
  { name: "z14e", site: "14o-z14e-s5-corridor", bot: { x: 1333.5, y: 66, z: 495.5 }, yaw: 0, withers: [{ x: 1333.5, y: 66, z: 498.5 }, { x: 1332.5, y: 66, z: 499.5 }, { x: 1333.5, y: 66, z: 502.0 }], blaze: { x: 1333.5, y: 67, z: 508.5 } },
  { name: "z13a", site: "13u-z13a-s1-bridge", bot: { x: 458.5, y: 53, z: -3677.7 }, yaw: 180, withers: [{ x: 458.9, y: 53, z: -3681.1 }, { x: 459.5, y: 53, z: -3684.7 }, { x: 458.5, y: 53, z: -3688.2 }], blaze: { x: 466.5, y: 57, z: -3680.5 } },
  { name: "z13v", site: "14j-z13v-s6-arms", bot: { x: 343.6, y: 64, z: -231.7 }, yaw: 90, withers: [{ x: 340.1, y: 64, z: -231.4 }, { x: 336.5, y: 64, z: -232.3 }, { x: 334.5, y: 64, z: -230.5 }], flowsFree: true },
  { name: "z13n", site: "14j-z13n-s6-fortress", bot: { x: 441.2, y: 72, z: -2103.5 }, yaw: -90, withers: [{ x: 445.4, y: 72, z: -2097.5 }, { x: 441.5, y: 72, z: -2112 }, { x: 432.5, y: 72, z: -2108.2 }], blaze: { x: 441.5, y: 76, z: -2120.5 } },
  { name: "z10j", site: "10p-z10j-corridor", bot: { x: -1031.5, y: 61, z: 2289.5 }, yaw: 90, withers: [{ x: -1033.3, y: 62, z: 2290.4 }, { x: -1028.5, y: 58, z: 2293.5 }, { x: -1029.5, y: 59, z: 2294.5 }], blaze: { x: -1021.5, y: 64, z: 2289.5 } },
  { name: "z11t", site: "12x-z11t-s4-corridor", bot: { x: -2273.5, y: 68, z: -2145.5 }, yaw: 0, withers: [{ x: -2274.5, y: 68, z: -2147.2 }, { x: -2274.3, y: 68, z: -2129.7 }, { x: -2271.5, y: 69, z: -2127.7 }] },
  {
    name: "z14g",
    site: "14u-z14g-s1-walkway",
    bot: { x: 1478.5, y: 66, z: 1363.5 },
    yaw: 0,
    withers: [{ x: 1478.5, y: 68, z: 1364.5 }, { x: 1478.5, y: 68, z: 1365.5 }, { x: 1477.5, y: 69, z: 1365.5 }],
    patches: [
      [1478, 67, 1364, "minecraft:basalt[axis=y]"],
      [1478, 67, 1365, "minecraft:basalt[axis=y]"],
      [1477, 66, 1363, "minecraft:air"]
    ]
  }
];

const ONLY = (process.env.W14U_PLACES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.W14U_ARMS ?? "line,stand,pillar,walls").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.W14U_REPS ?? 1));
const CASE_MS = Number(process.env.W14U_MS ?? 60_000);
const BLAZE = process.env.W14U_BLAZE === "1";
/**
 * W14U_SAT: "full" (default: the saturation effect fills the bar and its saturation, 20; the first sets) or "none" (then the
 * saturation drained by a short hunger effect, the bar left at 20: no regeneration from saturation in the fight, as a bot
 * whose last meal is long past; the round's later sets, after 13u's drill, which gives none, measured the stand far lower).
 */
const SAT = (process.env.W14U_SAT ?? "full").trim();
const LOG = process.env.W14U_LOG ?? "";
const STOP = process.env.W14U_STOP ?? "";
const TAG = "w14u";
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;
/** The lay's unsettled cells (a liquid still running) refuse a rep only this near the bot's place (across). */
const UNSETTLED_NEAR = 16;
/** At most this many unsettled cells there (14j's tolerance for the whole box: a lava fall beside the crossing keeps running). */
const UNSETTLED_MOST = 80;
/** A rep ends this long after the last of the three died. */
const AFTER_ALL_MS = 3000;

// The round's knobs, when the tree has them (the line has none: "line" and "tree" only there).
const knobs = (threeModule as unknown as { witherThreeKnobs?: { stand: boolean; pillar: boolean; walls: boolean; roof?: boolean; standEdge?: boolean } }).witherThreeKnobs ?? null;
const knobsWere = knobs ? { ...knobs } : null;

function setArm(arm: string): void {
  if (!knobs || !knobsWere) return;
  Object.assign(knobs, knobsWere);
  if (arm === "tree") return;
  // "final": the first choice measured (the stand where no drop or lava is beside the bot, the pillar, the roof), whatever the
  // tree's defaults are now.
  if (arm === "final") {
    Object.assign(knobs, { stand: true, standEdge: true, pillar: true, roof: true, walls: false });
    return;
  }
  knobs.stand = arm === "stand" || arm === "standedge";
  if ("standEdge" in knobs) knobs.standEdge = arm === "standedge";
  knobs.pillar = arm === "pillar";
  knobs.walls = arm === "walls" || arm === "wallsonly";
  if ("roof" in knobs) knobs.roof = arm === "walls" || arm === "roof";
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
const laid = new Set<string>();

before(async () => {
  arena = await openArena("Wither14u");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  if (LOG) {
    logFile = LOG;
    fs.writeFileSync(logFile, "");
  }
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (knobs && knobsWere) Object.assign(knobs, knobsWere);
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  for (const name of laid) {
    await clearBox(readSite(name)).catch(() => undefined);
    await unloadSite(nether, readSite(name)).catch(() => undefined);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the box and round it (a rep's skeletons that followed a flight out of the box among them). */
async function clearBox(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 32},y=${K.y0 - 24},z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 64}]`).catch(() => undefined);
}

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);
const vineOf = (s: string): string | null => (/^minecraft:(weeping|twisting)_vines/.test(s) ? s.replace(/_plant/, "").replace(/\[.*$/, "") : null);
const fireOf = (s: string): boolean => /^minecraft:(soul_)?fire/.test(s);
const spawnerOf = (s: string): boolean => /^minecraft:spawner/.test(s);

/** The fixture's cells the client sees otherwise, set (solids first, liquids last): 14j's layDiff with the patches over it. */
async function layDiff(site: SiteFixture, patches: Map<string, string>, seen: string[] = [], cellsAt: P[] = [], flowsFree = false): Promise<number> {
  const bot = arena.bot;
  const K = site.kept;
  const solids: string[] = [];
  const liquids: string[] = [];
  let cells = 0;
  for (const [y, z, runs] of site.rows) {
    let run: { x0: number; x1: number; state: string } | null = null;
    const flush = (): void => {
      if (!run) return;
      const cmd = run.x0 === run.x1 ? `setblock ${run.x0} ${y} ${z} ${run.state}` : `fill ${run.x0} ${y} ${z} ${run.x1} ${y} ${z} ${run.state}`;
      (liquidOf(run.state) ? liquids : solids).push(cmd);
      run = null;
    };
    for (const [dx, length, i] of runs) {
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        const raw = patches.get(`${x},${y},${z}`) ?? site.palette[i];
        const want = fireOf(raw) ? "minecraft:air" : spawnerOf(raw) ? "minecraft:nether_bricks" : raw;
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const flowing = (st: string): boolean => /^minecraft:lava\[level=([1-9]|1[0-5])\]/.test(st);
        if (flowsFree && (flowing(want) || (flowing(have) && /^minecraft:(cave_)?air$/.test(want)))) {
          flush();
          continue;
        }
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : vineOf(want) ? vineOf(want) === vineOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air") || (want === "minecraft:cave_air" && have === "minecraft:air");
        if (same) {
          flush();
          continue;
        }
        cells++;
        cellsAt.push({ x, y, z });
        if (seen.length < 12) seen.push(`${x},${y},${z} ${have.replace("minecraft:", "")} -> ${want.replace("minecraft:", "")}`);
        if (run && run.state === want && run.x1 === x - 1) run.x1 = x;
        else {
          flush();
          run = { x0: x, x1: x, state: want };
        }
      }
    }
    flush();
  }
  let n = 0;
  for (const cmd of [...solids, ...liquids]) {
    await nether(cmd);
    if (++n % 400 === 0) await new Promise((r) => setImmediate(r));
  }
  return cells;
}

/** The place laid in place (the bot on the Nether's roof over it meanwhile, its chunks at the client): 14o's laySite. */
async function layPlace(place: Place): Promise<void> {
  const bot = arena.bot;
  const site = readSite(place.site);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  laid.add(place.site);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127 && Math.abs(bot.entity.position.x - cx - 0.5) < 2, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 60000);
  // The server's own Nether's lava round the box kept out: the ring and the layer over the box, where they hold lava, netherrack.
  for (const [a, b] of [
    [{ x: K.x0 - 1, y: K.y1 + 1, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1 + 2, z: K.z1 + 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z0 - 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z1 + 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x0 - 1, y: K.y1, z: K.z1 + 1 }],
    [{ x: K.x1 + 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }]
  ] as Array<[P, P]>) {
    const area = (b.x - a.x + 1) * (b.z - a.z + 1);
    const dy = Math.max(1, Math.floor(32768 / area));
    for (let y = a.y; y <= b.y; y += dy) await nether(`fill ${a.x} ${y} ${a.z} ${b.x} ${Math.min(b.y, y + dy - 1)} ${b.z} minecraft:netherrack replace minecraft:lava`).catch(() => "");
  }
  // The lava falls that come into the box from above (the fixture's falling lava in its top layer: 10p's slope, 14j's crossing)
  // fed again from a source right over each, the cells beside the source at that height closed (no sheet over the box: 10p's
  // finding); the netherrack layer above had cut them, and the falls drained and spread at their feet between the reps.
  const feeds: string[] = [];
  for (const [y, z, runs] of site.rows) {
    if (y !== K.y1) continue;
    for (const [dx, length, i] of runs) {
      if (!/^minecraft:lava\[level=(8|9|1[0-5])\]/.test(site.palette[i])) continue;
      for (let k = 0; k < length; k++) feeds.push(`${K.x0 + dx + k} ${K.y1 + 1} ${z}`);
    }
  }
  for (const at of feeds) await nether(`setblock ${at} minecraft:${place.flowsFree ? "netherrack" : "lava"}`);
  for (const at of feeds) {
    const [x, y, z] = at.split(" ").map(Number);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) await nether(`setblock ${x + ox} ${y} ${z + oz} minecraft:netherrack keep`).catch(() => "");
    await nether(`setblock ${x} ${y + 1} ${z} minecraft:netherrack keep`).catch(() => "");
  }
  if (feeds.length) log(`${place.flowsFree ? "cut" : "fed"} ${feeds.length} lava falls from above the box at y ${K.y1 + 1}`);
  // flowsFree: every lava of the box taken out first (the flows a rep before left, fed or not), the sources laid again below.
  if (place.flowsFree) {
    const dy = Math.max(1, Math.floor(32768 / ((K.x1 - K.x0 + 1) * (K.z1 - K.z0 + 1))));
    for (let y = K.y0; y <= K.y1; y += dy) await nether(`fill ${K.x0} ${y} ${K.z0} ${K.x1} ${Math.min(K.y1, y + dy - 1)} ${K.z1} minecraft:air replace minecraft:lava`).catch(() => "");
  }
  const patches = new Map((place.patches ?? []).map(([x, y, z, state]) => [`${x},${y},${z}`, state] as const));
  const t = Date.now();
  const passes: number[] = [];
  let left: string[] = [];
  let at: P[] = [];
  for (let pass = 0; pass < 8; pass++) {
    left = [];
    at = [];
    const n = await layDiff(site, patches, left, at, !!place.flowsFree);
    passes.push(n);
    if (n === 0) break;
    // A liquid that keeps running sets about as many each pass: two passes no fewer than the one before, done (the check below).
    if (passes.length >= 4 && n >= passes[passes.length - 2] && passes[passes.length - 2] >= passes[passes.length - 3]) break;
    await sleep(2000);
  }
  log(`laid ${site.name} in ${((Date.now() - t) / 1000).toFixed(1)} s (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  // A liquid of the box that never settles (lava running in a fixture's far corner) is no part of the place: only an unsettled cell
  // within UNSETTLED_NEAR of the bot's place (across) refuses the rep.
  const near = at.filter((c) => Math.hypot(c.x + 0.5 - place.bot.x, c.z + 0.5 - place.bot.z) <= UNSETTLED_NEAR);
  if (near.length > UNSETTLED_MOST || passes[passes.length - 1] > 800) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes; ${near.length} within ${UNSETTLED_NEAR} of the bot (${near.slice(0, 4).map((c) => `${c.x},${c.y},${c.z}`).join(" ")})`);
  await clearBox(site);
}

/** The brief's kit: a golden helmet, iron chestplate, leggings and boots, a shield and two more, an iron sword, the pickaxe in the hand. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as Array<[string, string]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  const hotbar: Array<[string, number]> = [["iron_pickaxe", 1], ["iron_sword", 1], ["cobblestone", 64], ["netherrack", 64], ["cooked_porkchop", 16], ["shield", 1], ["shield", 1], ["water_bucket", 1]];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with minecraft:${hotbar[i][0]} ${hotbar[i][1]}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

async function summonWither(p: P, name: string): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:wither_skeleton ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"],equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`);
  assert.match(out, /Summoned/, out);
}

/** The registry's damage types in id order (12x's list). */
const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

const withers = (): Array<{ id: number; position: Vec3 }> =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === "wither_skeleton" && e.position && e.isValid !== false && (e as { health?: number }).health !== 0) as Array<{ id: number; position: Vec3 }>;

interface Outcome {
  place: string;
  sat: string;
  food: number;
  arm: string;
  blaze: boolean;
  died: boolean;
  by: string;
  lowest: number;
  blowsUp: number;
  blowsDown: number;
  blocked: number;
  witherHurts: number;
  other: string[];
  killed: number;
  allAt: number;
  strikes: number;
  first: string;
  reactions: string;
  notes: string[];
  where: string;
  seconds: number;
}

async function runRep(place: Place, arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  const site = readSite(place.site);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await layPlace(place);
  await kit();
  await nether(`tp {bot} ${place.bot.x} ${place.bot.y} ${place.bot.z} ${place.yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(place.bot.x, place.bot.y, place.bot.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  if (SAT === "none") {
    // Hunger CXCIX: 1.0 exhaustion a tick, a saturation point every 4 ticks; cleared once it is all but gone.
    await arena.cmd("effect give {bot} minecraft:hunger 10 199 true");
    await eventually(() => (bot.foodSaturation ?? 20) <= 0.5, "the saturation drained", 8000).catch(() => undefined);
    await arena.cmd("effect clear {bot} minecraft:hunger");
    await sleep(300);
  }
  await clearBox(site);
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && (e.name === "wither_skeleton" || e.name === "blaze")) delete bot.entities[e.id];
  setArm(arm);
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the rep before's program ended", 20000).catch(() => undefined);
  }
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deathsBefore = deaths;
  let lowest = bot.health;
  let blowsUp = 0;
  let blowsDown = 0;
  let blocked = 0;
  let witherHurts = 0;
  let strikes = 0;
  let by = "";
  let first = "";
  const other: string[] = [];
  const notes: string[] = [];
  const reactions: Record<string, number> = {};
  const note = (s: string): void => {
    if (notes.length < 10) notes.push(s.slice(0, 260));
  };
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    if (!first) first = `${sec().toFixed(1)} ${d.name}: ${d.why.slice(0, 120)}`;
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const text = String(d.outcome ?? "");
    if (/^(flee_group|defend|climb_away|flee|fight_close)$/.test(d.name)) note(`${sec().toFixed(1)} ${d.name}: ${text.slice(0, 220)}`);
    log(`${sec().toFixed(2)} END ${d.name}: ${text}`);
  };
  const onThree = (d: unknown): void => {
    note(`${sec().toFixed(1)} three ${JSON.stringify(d).slice(0, 200)}`);
    log(`${sec().toFixed(2)} THREE ${JSON.stringify(d)}`);
  };
  const onDeadEnd = (d: { why: string; end: P & { clear: number } }): void => {
    note(`${sec().toFixed(1)} dead end: ${d.why}, far end ${fmt(d.end)} ${d.end.clear} from them`);
    log(`${sec().toFixed(2)} DEAD_END ${JSON.stringify(d)}`);
  };
  const onWalls = (what: string): void => log(`${sec().toFixed(2)} WALLS ${what}`);
  const onPillar = (what: string): void => log(`${sec().toFixed(2)} PILLAR ${what}`);
  const onPlan = (p: { refuge?: P | null; cells?: number; group?: number }): void => log(`${sec().toFixed(2)} FLIGHT_PLAN refuge ${p.refuge ? fmt(p.refuge) : "none"} cells ${p.cells} group ${p.group} at ${fmt(bot.entity.position)}`);
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    if (type === "mob_attack" && cause?.name === "wither_skeleton") {
      if (bot.usingHeldItem) blowsUp += 1;
      else blowsDown += 1;
      log(`${sec().toFixed(2)} BLOW shield ${bot.usingHeldItem ? "up" : "down"} at ${fmt(bot.entity.position)} from ${cause.id} ${fmt(cause.position)} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
    } else if (type === "wither") witherHurts += 1;
    else {
      if (other.length < 8) other.push(`${type}${cause?.name ? `:${cause.name}` : ""}`);
      log(`${sec().toFixed(2)} HURT ${type} ${cause?.name ?? "-"}`);
    }
  };
  const onSound = (p: { sound?: unknown; soundId?: number; x: number; y: number; z: number }): void => {
    const name = soundName(bot, p.sound as never, p.soundId) ?? "";
    if (!/shield\.block/.test(name) || !bot.entity) return;
    if (Math.hypot(p.x / 8 - bot.entity.position.x, p.z / 8 - bot.entity.position.z) <= 2) {
      blocked += 1;
      log(`${sec().toFixed(2)} BLOCKED`);
    }
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered|fireball/.test(text)) by = text;
  };
  const attack = bot.attack.bind(bot) as unknown as (...args: unknown[]) => unknown;
  (bot as unknown as { attack: (...args: unknown[]) => unknown }).attack = (...args: unknown[]): unknown => {
    if ((args[0] as { name?: string })?.name === "wither_skeleton") strikes += 1;
    return attack(...args);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("wither_three" as never, onThree as never);
  bot.on("flight_dead_end" as never, onDeadEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("pillar" as never, onPillar as never);
  bot.on("flight_plan" as never, onPlan as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  log(`==== ${place.name} rep ${rep} arm ${arm} blaze ${BLAZE} sat ${SAT} knobs ${JSON.stringify(knobs)} at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food} saturation ${r1(bot.foodSaturation ?? -1)}`);
  for (let i = 0; i < place.withers.length; i++) await summonWither(place.withers[i], `w${i}`);
  if (BLAZE && place.blaze) {
    const out = await nether(`summon minecraft:blaze ${place.blaze.x} ${place.blaze.y} ${place.blaze.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}b"]}`);
    assert.match(out, /Summoned/, out);
  }
  await eventually(() => withers().length >= place.withers.length, "the skeletons at the client", 5000).catch(() => undefined);
  const ids = new Set(withers().map((s) => s.id));
  let killed = 0;
  let allAt = -1;
  const onDead = (e: { id: number; position?: P }): void => {
    if (ids.has(e.id)) {
      ids.delete(e.id);
      killed += 1;
      if (killed === place.withers.length) allAt = r1(sec());
      log(`${sec().toFixed(2)} KILLED ${e.id} at ${e.position ? fmt(e.position) : "?"}`);
    }
  };
  bot.on("entityDead", onDead as never);
  let over = false;
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      await arena.body.runProgram(`await mc.wait(${PROGRAM_MS}); return "waited";`, { timeoutMs: 60000 }).catch(() => undefined);
      if (over || deaths !== deathsBefore) break;
      await sleep(MODEL_TURN_MS);
    }
  })();
  let tick = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore && !(allAt >= 0 && sec() > allAt + AFTER_ALL_MS / 1000)) {
      const p = bot.entity.position;
      if (tick % 2 === 0) {
        const sk = withers().map((s) => `${s.id}@${fmt(s.position)}/${r1(s.position.distanceTo(p))}`).join(" ");
        log(`${sec().toFixed(2)} T ${fmt(p)} h${r1(bot.health)} ${bot.entity.onGround ? "G" : "A"} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} | ${sk}`);
      }
      tick++;
      await sleep(250);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("wither_three" as never, onThree as never);
    bot.removeListener("flight_dead_end" as never, onDeadEnd as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("pillar" as never, onPillar as never);
    bot.removeListener("flight_plan" as never, onPlan as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("sound_effect", onSound);
    bot.removeListener("entityDead", onDead as never);
    (bot as unknown as { attack: unknown }).attack = attack;
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const where = fmt(bot.entity.position);
  arena.body.interrupt("the rep's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(10000)]);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  const out: Outcome = {
    place: place.name,
    sat: SAT,
    food: bot.food,
    arm,
    blaze: BLAZE && !!place.blaze,
    died,
    by,
    lowest: died ? 0 : r1(lowest),
    blowsUp,
    blowsDown,
    blocked,
    witherHurts,
    other,
    killed,
    allAt,
    strikes,
    first,
    reactions: Object.entries(reactions)
      .map(([k, v]) => `${k} ${v}`)
      .join(", "),
    notes,
    where,
    seconds: r1(seconds)
  };
  const line = `MEASURE ${place.name} rep ${rep} ${JSON.stringify(out)}`;
  console.log(line);
  log(line);
  return out;
}

test("14u: three wither skeletons on the death places, every arm", { timeout: 12 * 3600_000 }, async (t) => {
  if (ARMS.some((a) => a !== "line" && a !== "tree") && !knobs) {
    t.skip("the tree has no 14u knobs");
    return;
  }
  const places = PLACES.filter((p) => ONLY.length === 0 || ONLY.includes(p.name));
  const all: Outcome[] = [];
  for (const place of places) {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
        if (STOP && fs.existsSync(STOP)) {
          console.log(`STOP file ${STOP}: stopped before ${place.name} rep ${rep} ${arm}`);
          rep = REPS + 1;
          break;
        }
        all.push(await runRep(place, arm, rep));
      }
    }
    for (const arm of ARMS) {
      const of = all.filter((o) => o.arm === arm && o.place === place.name);
      if (of.length === 0) continue;
      const line = `SUMMARY ${place.name} ${arm}${BLAZE ? " blaze" : ""}: ${of.length} reps, ${of.filter((o) => o.died).length} died, lowest ${of.map((o) => o.lowest).join("/")}, blows ${of.map((o) => `${o.blowsUp + o.blowsDown}(${o.blowsDown}d)`).join("/")}, killed ${of.map((o) => o.killed).join("/")}, all at ${of.map((o) => o.allAt).join("/")}`;
      console.log(line);
      log(line);
      t.diagnostic(line);
    }
  }
});
