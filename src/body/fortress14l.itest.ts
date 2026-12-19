// Round 14l on the server: the fortress zone (bastion.ts, once all the blaze rods are carried) at z13v-s6's place, laid from its
// world copy (fixture 14l-z13v-s6-fortress, regionSite.ts: the fortress's bridges over the lava sea, the spawner at
// (332, 67, -213) with the run's blaze cage round it, the netherrack west), the line (bastionKnobs.fortress false: the tree
// before 14l's zone) against the fix, alternating on the same server (docs/phases/14l.md).
//  - "z13v": z13v-s6 at 129.32 min: mc.pearlHunt({ pearls: 12, minutes: 8 }) from the cage at the spawner, the 7 rods carried,
//    the run's kit; three wither skeletons where the run met them on the bridges north of it ((340, -230) and (332, -232) at
//    -25 s, one heard south-west of them), no forest in the box (none within 250 of the place in the world copy).
//  - "z13ve": the same with two endermen on the netherrack west, out of the zone (does the hunt still go for them?), and one
//    on the outcrop by the throne, in it.
//  - "z13vs6", "z13vs7": mc.findFortress() then mc.findSpawner() from the north-south bridge south of the throne (347.5, 64,
//    -189.5), 6 rods or 7: the fortress's own calls keep no zone (with 6 the zone is not active, with 7 the calls are
//    allowed): do they reach the spawner as before?
// The bot's book is seeded with what the run's eyes saw of the fortress before the hunt and the ground its fortress search had
// searched (testing/z13vSeen.ts; FORTRESS14L_SEED "none": only what the drill's eyes see, the ground none). The model's rhythm: a program cut by a reflex, 2 s, the same call again. One MEASURE
// line a rep: the arm, alive, the lowest health, the meetings with a wither skeleton (within 8, an episode ends past 12), their
// hits, the nearest one came, the seconds on a fortress block (the block under the feet), the nearest to the bridges' crossing
// where the run met them (344, -230), the blocks walked, the zone told (when), the first second out of every fortress zone,
// endermen killed, the spawner reached (s) and the nearest to it.
// Env: FORTRESS14L (cases, default "z13v"), FORTRESS14L_REPS (pairs, default 2), FORTRESS14L_MS (a rep's time, default 150 s;
// 120 s for the spawner cases), FORTRESS14L_ARMS (default "line,fix"; "now": the round's first version, the zone at once
// with the search's way out of it and the bricks' cost from inside; "noout": "now" without that way out), FORTRESS14L_SEED ("run"
// or "none"), FORTRESS14L_LOG (a tick log), FORTRESS14L_TRACE ("1": a line a second and every walk event), FORTRESS14L_STOP (a
// file whose presence stops before the next rep).
// Run: npx tsx tools/coordinator/lockrun.ts 1 "14l fortress" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/fortress14l.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { FORTRESS_ZONE_BLOCKS, bastionKnobs, fortressFootprint, fortressZoneKnobs, fortressZones, forgetBastions, noteFortressCells, zoneAt, type BastionZone } from "./bastion";
import { forgetCaution } from "./caution";
import { resetEndermanWatch } from "./endermen";
import { forgetSearch, outWalkKnobs, restoreSearchedGround } from "./fortressSearch";
import { forgetFortressSightings } from "./fortressSight";
import { forgetPearlHunt, fortressLeaveKnobs } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { forgetSpawnerSearch } from "./spawnerSearch";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { Z13V_GROUND, Z13V_SEEN_CELLS } from "./testing/z13vSeen";
import { armed, summonArmed } from "./testing/spawnHand";
import { resetWarpedForest } from "./warpedForest";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
const CASES = (process.env.FORTRESS14L ?? "z13v").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.FORTRESS14L_REPS ?? 2));
const ARMS = (process.env.FORTRESS14L_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const LOG = process.env.FORTRESS14L_LOG ?? "";
const STOP = process.env.FORTRESS14L_STOP ?? "";
const SEED = (process.env.FORTRESS14L_SEED ?? "run").trim();
const TRACE = process.env.FORTRESS14L_TRACE === "1";
const TAG = "f14l";
const SITE = "14l-z13v-s6-fortress";
/** Where the run met the wither skeletons: the bridges' crossing north of the throne. */
const CROSSING = { x: 344, z: -230 };
const SPAWNER = { x: 332, y: 67, z: -213 };

interface Case {
  name: string;
  bot: P;
  yaw: number;
  code: string;
  ms: number;
  rods: number;
  withers: P[];
  /** Endermen: columns (the floor's height found at the client near y). */
  endermen: Array<{ x: number; z: number; y: number }>;
  /** The spawner's case: reached within this (blocks), else none. */
  spawner: boolean;
  /** Cells set to cobbled deepslate after the lay: the cage as it stood when the hunt began. */
  cage?: P[];
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
const knobsWere = { ...bastionKnobs };
const outWere = { ...outWalkKnobs };
const zoneWere = { ...fortressZoneKnobs };
const leaveWere = { ...fortressLeaveKnobs };

function worn(item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** z13v-s6's kit at 129.3 min (its state record and equipment line), the rods as the case has them. */
async function kit(rods: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 0.7], ["chest", "iron_chestplate", 0.86], ["legs", "iron_leggings", 0.85], ["feet", "iron_boots", 0.83]] as Array<[string, string, number]>) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.8)}`);
  const hotbar: Array<[string, number, number | undefined]> = [["crafting_table", 1, undefined], ["iron_sword", 1, 0.16], ["cooked_mutton", 22, undefined], ["nether_brick_fence", 1, undefined], ["stone_pickaxe", 1, 0.99], ["blaze_rod", rods, undefined], ["cobbled_deepslate", 57, undefined], ["netherrack", 3, undefined], ["stone_pickaxe", 1, 0.08]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(item, left)} ${n}`);
  }
  const rest: Array<[string, number]> = [["spruce_planks", 35], ["spruce_boat", 2], ["oak_door", 3], ["iron_helmet", 1], ["coal", 12], ["stick", 7], ["stone_sword", 2], ["gold_nugget", 8], ["flint_and_steel", 1], ["ender_pearl", 1], ["flint", 1], ["cooked_beef", 3], ["gold_ingot", 2], ["stone_pickaxe", 1], ["water_bucket", 1], ["cooked_porkchop", 5], ["bone", 1], ["chest", 1], ["bucket", 2]];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "bucket"), "the run's kit", 10000);
  bot.setQuickBarSlot(1);
  await readyShield(bot).catch(() => false);
}

const WITHERS: P[] = [
  { x: 340.5, y: 64, z: -230.5 },
  { x: 332.5, y: 64, z: -232.5 },
  { x: 336.5, y: 64, z: -224.5 }
];
const HUNT = "return await mc.pearlHunt({ pearls: 12, minutes: 8 });";
/**
 * The cage's east wall where the hunt dug out of it ("tunnel 2" in its first call): the world copy is of the death, the cage
 * open there; closed again, the hunt begins in it as the run's did (its first look round: 0 floors in sight, the straight
 * run north).
 */
const CAGE_HOLE: P[] = [
  { x: 335, y: 67, z: -212 },
  { x: 335, y: 68, z: -212 }
];
const SPAWNER_CODE = "const f = await mc.findFortress({ maxSeconds: 60 }); const s = await mc.findSpawner({ maxSeconds: 100 }); return { found: f.found, spawner: s.found, at: s.spawner, stoppedBecause: s.stoppedBecause };";
const MS = Number(process.env.FORTRESS14L_MS ?? 0);
const CASES_BY_NAME: Record<string, Case> = {
  z13v: { name: "z13v", bot: { x: 333.5, y: 67, z: -211.5 }, yaw: 180, code: HUNT, ms: MS || 150_000, rods: 7, withers: WITHERS, endermen: [], spawner: false, cage: CAGE_HOLE },
  z13ve: {
    name: "z13ve",
    bot: { x: 333.5, y: 67, z: -211.5 },
    yaw: 180,
    code: HUNT,
    ms: MS || 180_000,
    rods: 7,
    withers: WITHERS,
    endermen: [
      { x: 266, z: -214, y: 58 },
      { x: 270, z: -190, y: 58 },
      { x: 306, z: -205, y: 66 }
    ],
    spawner: false,
    cage: CAGE_HOLE
  },
  z13vs6: { name: "z13vs6", bot: { x: 347.5, y: 64, z: -189.5 }, yaw: 180, code: SPAWNER_CODE, ms: MS || 120_000, rods: 6, withers: [], endermen: [], spawner: true },
  z13vs7: { name: "z13vs7", bot: { x: 347.5, y: 64, z: -189.5 }, yaw: 180, code: SPAWNER_CODE, ms: MS || 120_000, rods: 7, withers: [], endermen: [], spawner: true }
};

before(async () => {
  arena = await openArena("Fortress14l");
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
  Object.assign(bastionKnobs, knobsWere);
  Object.assign(outWalkKnobs, outWere);
  Object.assign(fortressZoneKnobs, zoneWere);
  Object.assign(fortressLeaveKnobs, leaveWere);
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await clearSite(readSite(SITE)).catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function clearSite(site: SiteFixture): Promise<void> {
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

/** The fixture's cells the client sees otherwise, set (solids first, liquids last): 12l's layDiff (14e's). */
let kinds: Record<string, number> = {};
let where: Record<string, string[]> = {};
async function layDiff(site: SiteFixture): Promise<number> {
  kinds = {};
  where = {};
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
        const want = site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air");
        if (same) {
          flush();
          continue;
        }
        cells++;
        const short = (st: string): string => st.replace(/^minecraft:/, "").replace(/\[.*$/, "");
        const kind = `${short(have ?? "")}>${short(want)}`;
        kinds[kind] = (kinds[kind] ?? 0) + 1;
        if ((where[kind] ??= []).length < 8 && kinds[kind] % 40 === 1) where[kind].push(`${x},${y},${z}`);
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

/** The site laid in place (the bot on the Nether's roof over it meanwhile, its chunks at the client): 14e's. */
async function laySite(site: SiteFixture): Promise<void> {
  const bot = arena.bot;
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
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
  const t = Date.now();
  const passes: number[] = [];
  for (let pass = 0; pass < 8; pass++) {
    const n = await layDiff(site);
    passes.push(n);
    if (n === 0) break;
    if (pass >= 3) log(`pass ${pass + 1}: ${JSON.stringify(Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 12))} at ${JSON.stringify(Object.fromEntries(Object.entries(where).filter(([k]) => /lava/.test(k))))}`);
    await sleep(2000);
  }
  log(`laid ${site.name} in ${((Date.now() - t) / 1000).toFixed(1)} s (passes ${passes.join(", ")})`);
  // The place's own lava falls (some 590 cells of flowing lava in the copy, at a dozen falls over the lava sea) run anew each
  // pass, the same in both arms (14e's z13o place: 300 to 450 a pass).
  if (passes[passes.length - 1] > 2500) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearSite(site);
}

/** The floor's top under (x, z) near y at the client: a cell with room for a body over a full block. */
function standAt(x: number, z: number, y: number): P | null {
  const bot = arena.bot;
  for (let d = 0; d <= 14; d++) {
    for (const yy of [y + d, y - d]) {
      const feet = bot.blockAt(new Vec3(x, yy, z));
      const head = bot.blockAt(new Vec3(x, yy + 1, z));
      const ground = bot.blockAt(new Vec3(x, yy - 1, z));
      if (feet && head && ground && feet.boundingBox === "empty" && head.boundingBox === "empty" && ground.boundingBox === "block" && feet.name !== "lava" && head.name !== "lava") return { x: x + 0.5, y: yy, z: z + 0.5 };
    }
  }
  return null;
}

async function summonTagged(kind: string, p: P, name: string): Promise<Entity | null> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === kind).map((e) => e.id));
  // bows1 (docs/phases/bows1.md): the wither skeletons with their stone swords (a /summon with NBT gives none: they struck bare-handed before).
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} ${armed(kind, `{PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]}`)}`);
  if (!/Summoned/.test(out)) {
    log(`summon ${kind} ${name}: ${out}`);
    return null;
  }
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === kind && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 4)), `${kind} ${name} at the client`, 10000).catch(() => undefined);
  return found ?? null;
}

interface Outcome {
  arm: string;
  died: boolean;
  by: string;
  lowest: number;
  meetings: number;
  witherHits: number;
  nearestWither: number;
  onBricksS: number;
  nearestCrossing: number;
  walked: number;
  zoneAt: number;
  zone: string;
  leftZoneAt: number;
  /** 14l: the first second out of every fortress zone of what was seen, acting or not. */
  outAt: number;
  killed: number;
  which: string;
  spawnerAt: number;
  nearestSpawner: number;
  where: string;
  seconds: number;
  reactions: string;
}

async function runRep(c: Case, arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetPearlHunt(bot);
  forgetSearch(bot);
  forgetSpawnerSearch(bot);
  forgetFortressSightings(bot);
  resetWarpedForest(bot);
  resetEndermanWatch(bot);
  forgetBastions(bot);
  const site = readSite(SITE);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await laySite(site);
  for (const p of c.cage ?? []) await nether(`setblock ${p.x} ${p.y} ${p.z} minecraft:cobbled_deepslate`);
  await kit(c.rods);
  await nether(`tp {bot} ${c.bot.x} ${c.bot.y} ${c.bot.z} ${c.yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(c.bot.x, c.bot.y, c.bot.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await clearSite(site);
  forgetBastions(bot);
  forgetFortressSightings(bot);
  // What the run's eyes had seen of the fortress before the hunt (the bot's book; a fresh one sees only the drill's), and the
  // ground its fortress search had searched (the hunt's search counts it: its first straight run north, as the run's).
  forgetSearch(bot);
  if (SEED === "run") {
    noteFortressCells(bot, Z13V_SEEN_CELLS);
    restoreSearchedGround(bot, Z13V_GROUND, "fortress");
  }
  const withers: number[] = [];
  for (let i = 0; i < c.withers.length; i++) {
    const w = await summonTagged("wither_skeleton", c.withers[i], `w${i}`);
    if (w) withers.push(w.id);
  }
  const enders: number[] = [];
  // 14l: the ones summoned (z13ve's second, at (270, -190), finds no stand: never there, so never killed).
  const summoned: number[] = [];
  for (let i = 0; i < c.endermen.length; i++) {
    const e = c.endermen[i];
    const at = standAt(e.x, e.z, e.y);
    if (!at) {
      log(`no stand for enderman ${i} at ${e.x},${e.z}`);
      continue;
    }
    const ent = await summonTagged("enderman", at, `e${i}`);
    if (ent) {
      enders.push(ent.id);
      summoned.push(i);
    }
  }
  Object.assign(bastionKnobs, knobsWere);
  bastionKnobs.fortress = arm !== "line";
  // The owner's design (2026-11-30) as the tree has it in "fix": the zone acts once the bot is out of the fortress or after the
  // cooloff, the hunt leaves the fortress first meanwhile. "now": the round's first version (35bf22d0): the zone at once, the
  // search's staged way out of it first, the bricks' step cost from inside. "noout": "now" without that way out.
  Object.assign(outWalkKnobs, outWere);
  Object.assign(fortressZoneKnobs, zoneWere);
  Object.assign(fortressLeaveKnobs, leaveWere);
  if (arm === "now" || arm === "noout") {
    fortressZoneKnobs.cooloffMs = 0;
    fortressZoneKnobs.insideCost = true;
    outWalkKnobs.on = arm === "now";
    outWalkKnobs.staged = true;
  }
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deathsBefore = deaths;
  let lowest = bot.health;
  let by = "";
  let meetings = 0;
  let near = false;
  let witherHits = 0;
  let nearestWither = 999;
  let onBricks = 0;
  let nearestCrossing = 999;
  let walked = 0;
  let last = bot.entity.position.clone();
  let zoneAt0 = -1;
  let zone = "-";
  let leftZoneAt = -1;
  let outAt = -1;
  let spawnerAt = -1;
  let nearestSpawner = 999;
  const reactions: Record<string, number> = {};
  const onZone = (z: { x: number; z: number; radius: number; blocks: number; cells: number }): void => {
    if (zoneAt0 < 0) {
      zoneAt0 = r1(sec());
      zone = `(${z.x},${z.z}) r ${z.radius} (${z.blocks} blocks, ${z.cells} cells) at ${fmt(bot.entity.position)}`;
    }
    log(`${sec().toFixed(2)} ZONE ${JSON.stringify(z)}`);
  };
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name}: ${String(d.outcome ?? "")}`);
  const onLine = (line: string): void => log(`${sec().toFixed(2)} LINE ${line}`);
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (cause?.name === "wither_skeleton") witherHits += 1;
    log(`${sec().toFixed(2)} HURT by ${cause?.name ?? "-"} at ${fmt(bot.entity.position)} h ${r1(bot.health)}`);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|burn|lava|wither/.test(text)) by = text;
  };
  const walkEvents = ["staged_walk", "partial_walked", "walk_leg", "place_cost_replan", "lava_bridge", "lava_replan", "plan_held", "search_stuck", "goal_reached", "onto_its_block", "pickaxe_first"];
  const walkListeners = walkEvents.map((name) => [name, (...a: unknown[]): void => log(`${sec().toFixed(2)} WALK ${name} ${a.map((x) => (typeof x === "object" && x !== null ? JSON.stringify(x).slice(0, 160) : String(x))).join(" ")}`)] as const);
  if (TRACE) for (const [name, f] of walkListeners) bot.on(name as never, f as never);
  bot.on("fortress_zone" as never, onZone as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("pearl_hunt" as never, onLine as never);
  bot.on("fortress_search" as never, onLine as never);
  bot.on("spawner_search" as never, onLine as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot._client.on("damage_event", onDamage);
  log(`==== knobs ${JSON.stringify(bastionKnobs)} zone ${JSON.stringify(fortressZoneKnobs)} leave ${JSON.stringify(fortressLeaveKnobs)} out ${JSON.stringify(outWalkKnobs)} seed ${SEED}`);
  log(`==== ${c.name} rep ${rep} arm ${arm} at ${fmt(bot.entity.position)} rods ${c.rods} withers ${withers.length} endermen ${enders.length}`);
  let over = false;
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      const r = await arena.body.runProgram(c.code, { timeoutMs: 600_000 }).catch((error: unknown) => ({ status: "error", error: { message: String(error) } }));
      log(`${sec().toFixed(2)} PROGRAM ${(r as { status: string }).status} ${JSON.stringify((r as { error?: unknown }).error ?? (r as { value?: unknown }).value ?? "").slice(0, 400)}`);
      if (over || deaths !== deathsBefore) break;
      if (c.spawner && (r as { status: string }).status === "ok") break;
      await sleep(2000);
    }
  })();
  const brickUnder = (p: Vec3): boolean => [-1, -2].some((dy) => FORTRESS_ZONE_BLOCKS.has(bot.blockAt(p.floored().offset(0, dy, 0))?.name ?? ""));
  try {
    let tick = 0;
    while (sec() * 1000 < c.ms && deaths === deathsBefore) {
      const p = bot.entity.position;
      walked += p.distanceTo(last);
      last = p.clone();
      const ws = withers.map((id) => bot.entities[id]).filter((w) => w?.position && w.isValid !== false);
      const w = ws.sort((a, z) => a.position.distanceTo(p) - z.position.distanceTo(p))[0];
      if (w) {
        const d = w.position.distanceTo(p);
        nearestWither = Math.min(nearestWither, d);
        if (!near && d <= 8) {
          near = true;
          meetings += 1;
          log(`${sec().toFixed(2)} MEET a wither skeleton ${r1(d)} off at ${fmt(w.position)}, the bot at ${fmt(p)}`);
        } else if (near && d > 12) near = false;
      }
      if (bot.entity.onGround && brickUnder(p)) onBricks += 0.25;
      nearestCrossing = Math.min(nearestCrossing, Math.hypot(p.x - CROSSING.x, p.z - CROSSING.z));
      const ds = p.distanceTo(new Vec3(SPAWNER.x + 0.5, SPAWNER.y + 0.5, SPAWNER.z + 0.5));
      nearestSpawner = Math.min(nearestSpawner, ds);
      if (spawnerAt < 0 && ds <= 4) spawnerAt = r1(sec());
      const fz = fortressZones(bot);
      if (zoneAt0 >= 0 && leftZoneAt < 0 && (fz.length === 0 || zoneAt(fz as BastionZone[], p) === null)) {
        leftZoneAt = r1(sec());
        log(`${sec().toFixed(2)} OUT of the fortress zones at ${fmt(p)}`);
      }
      // 14l: out of every fortress zone of what was seen, acting or not (the line's too: the book notes its bricks always).
      const foot = fortressFootprint(bot);
      if (outAt < 0 && foot.length > 0 && zoneAt(foot, p) === null) {
        outAt = r1(sec());
        log(`${sec().toFixed(2)} OUTSIDE the fortress at ${fmt(p)}`);
      }
      if (TRACE && tick % 4 === 0) log(`${sec().toFixed(2)} T ${fmt(p)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} goal ${bot.pathfinder.goal ? "set" : "-"} moving ${bot.pathfinder.isMoving()} zones ${fz.length}${w ? ` wither ${r1(w.position.distanceTo(p))}` : ""}`);
      tick++;
      await sleep(250);
    }
  } finally {
    over = true;
    for (const [name, f] of walkListeners) bot.removeListener(name as never, f as never);
    bot.removeListener("fortress_zone" as never, onZone as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("pearl_hunt" as never, onLine as never);
    bot.removeListener("fortress_search" as never, onLine as never);
    bot.removeListener("spawner_search" as never, onLine as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot._client.removeListener("damage_event", onDamage);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const where = fmt(bot.entity.position);
  arena.body.reflexes.stop();
  arena.body.interrupt("the rep's end");
  await Promise.race([model, sleep(15000)]);
  let killed = 0;
  const which: number[] = [];
  for (const i of summoned)
    if (!/passed/i.test(await nether(`execute if entity @e[type=minecraft:enderman,tag=${TAG}e${i}]`).catch(() => "passed"))) {
      killed += 1;
      which.push(i);
    }
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  const out: Outcome = {
    arm,
    died,
    by,
    lowest: died ? 0 : r1(lowest),
    meetings,
    witherHits,
    nearestWither: r1(nearestWither),
    onBricksS: r1(onBricks),
    nearestCrossing: r1(nearestCrossing),
    walked: Math.round(walked),
    zoneAt: zoneAt0,
    zone,
    leftZoneAt,
    outAt,
    killed,
    which: which.join(","),
    spawnerAt,
    nearestSpawner: r1(nearestSpawner),
    where,
    seconds: r1(seconds),
    reactions: Object.entries(reactions)
      .map(([k, v]) => `${k} ${v}`)
      .join(", ")
  };
  const line = `MEASURE ${c.name} rep ${rep} ${JSON.stringify(out)}`;
  console.log(line);
  log(line);
  return out;
}

test("14l: the fortress zone at z13v-s6's place, the line against the fix", { timeout: 4 * 3600_000 }, async () => {
  const all: Outcome[] = [];
  for (const name of CASES) {
    const c = CASES_BY_NAME[name];
    assert.ok(c, `no case ${name}`);
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
        if (STOP && fs.existsSync(STOP)) {
          console.log(`STOP file ${STOP}: stopped before ${name} rep ${rep} ${arm}`);
          return;
        }
        all.push(await runRep(c, arm, rep));
      }
    }
    for (const arm of ARMS) {
      const of = all.filter((o) => o.arm === arm);
      console.log(`SUMMARY ${name} ${arm}: ${of.length} reps, ${of.filter((o) => o.died).length} died, meetings ${of.map((o) => o.meetings).join("/")}, wither hits ${of.map((o) => o.witherHits).join("/")}, on bricks ${of.map((o) => o.onBricksS).join("/")} s, walked ${of.map((o) => o.walked).join("/")}, killed ${of.map((o) => o.killed).join("/")}, spawner ${of.map((o) => o.spawnerAt).join("/")}`);
    }
    all.length = 0;
  }
});
