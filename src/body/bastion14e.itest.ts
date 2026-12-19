// Round 14e on the server: the bastion zone (bastion.ts) at the places of the two deaths of 2026-11-29, each laid in place from
// its world copy (fixtures 14e-z13o-s4-bastion, 14e-z13p-s6-bastion, regionSite.ts), the run's own program from the moment
// before the meeting, the brute that killed the bot summoned at its home (the world copy's Brain home), the line (the knob
// off: bastionKnobs.zone false) and the fix alternating on the same server.
//  - "z13o": z13o-s4 at 79.48 min: mc.pearlHunt({ pearls: 14, minutes: 8 }) from (-365.7, 69, -1033) in the warped forest by
//    the bastion's north wall; the brute of home (-394, 74, -1019); four endermen in the forest (two west of the bastion's
//    zone of the run's first look, two east of it), to see that the hunt still finds them.
//  - "z13p": z13p-s6 at 105.58 min: mc.findFortress({ maxSeconds: 560, direction: "north", fresh: true }) from (109, 68, 2671),
//    then mc.findFortress({ maxSeconds: 560 }) again; the brute of home (136, 67, 2608).
// The model's rhythm: a program cut by a reflex, 2 s, the same call again (the hunt's, the search's without its direction).
// One MEASURE line a rep: the arm, alive, the lowest health, the meetings with the brute (within 8, an episode ends past 12),
// its hits, the nearest it came, the seconds within the bastion's box (8 round it), the nearest to the bastion's middle, the
// blocks walked, the zone (when, where, how big), endermen killed and pearls gained (z13o), the way north (z13p).
// Env: BASTION14E (cases, default "z13o,z13p"), BASTION14E_REPS (pairs, default 3), BASTION14E_MS (a rep's time, default
// 150 s for z13o, 180 s for z13p), BASTION14E_ARMS (default "line,fix"), BASTION14E_LOG (a tick log), BASTION14E_STOP (a
// file whose presence stops before the next rep).
// 14l (docs/phases/14l.md): the arms "look0" and "look1" (the zone on; the hunt walk's look round counted from the walk's start,
// the line, or from its first step, 14l's fix: pearlHunt.ts walkLookKnobs), MEASURE's leftZoneAt (the first second out of
// every zone after one formed), and with BASTION14E_TRACE every walk event and the callers of each goal reset.
// Run: npx tsx tools/coordinator/lockrun.ts 1 "14e bastion" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/bastion14e.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { bastionKnobs, bastionZones, forgetBastions, zoneAt, type BastionZone } from "./bastion";
import { forgetCaution } from "./caution";
import { resetEndermanWatch } from "./endermen";
import { forgetSearch } from "./fortressSearch";
import { forgetPearlHunt, walkLookKnobs } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";
import { resetWarpedForest } from "./warpedForest";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
const CASES = (process.env.BASTION14E ?? "z13o,z13p").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.BASTION14E_REPS ?? 3));
const ARMS = (process.env.BASTION14E_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const LOG = process.env.BASTION14E_LOG ?? "";
const STOP = process.env.BASTION14E_STOP ?? "";
// "killer" (the brute that killed the bot, the default) or "all" (every brute of the bastion at its home, as the world copy has them).
const BRUTES = (process.env.BASTION14E_BRUTES ?? "killer").trim();
// The fix's knobs set otherwise ("paths=0,search=1"): which user does what.
const KNOBS = (process.env.BASTION14E_KNOBS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
// A line a second: where the bot is, what the pathfinder last said.
const TRACE = process.env.BASTION14E_TRACE === "1";
const TAG = "b14e";

interface Case {
  name: string;
  site: string;
  bot: P;
  yaw: number;
  first: string;
  again: string;
  ms: number;
  brute: { home: P; health?: number };
  /** The bastion's other brutes' homes (the world copy's). */
  others: P[];
  /** The bastion's box (structure start, the world copy) and middle. */
  box: { x0: number; x1: number; z0: number; z1: number };
  middle: { x: number; z: number };
  /** Endermen: columns (the floor's height found at the client). */
  endermen: Array<{ x: number; z: number; y: number }>;
  kit: () => Promise<void>;
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
const knobsWere = { ...bastionKnobs };

function worn(item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

async function kitOf(armour: Array<[string, string, number]>, offhand: [string, number], hotbar: Array<[string, number, number | undefined]>, rest: Array<[string, number]>, held: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of armour) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn(offhand[0], offhand[1])}`);
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(item, left)} ${n}`);
  }
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const last = rest[rest.length - 1][0];
  await eventually(() => bot.inventory.slots[45]?.name === offhand[0] && bot.inventory.items().some((i) => i.name === last), "the run's kit", 10000);
  bot.setQuickBarSlot(held);
  await readyShield(bot).catch(() => false);
}

const CASES_BY_NAME: Record<string, Case> = {
  z13o: {
    name: "z13o",
    site: "14e-z13o-s4-bastion",
    bot: { x: -365.7, y: 69, z: -1033 },
    yaw: 90,
    first: "return await mc.pearlHunt({ pearls: 14, minutes: 8 });",
    again: "return await mc.pearlHunt({ pearls: 14, minutes: 8 });",
    ms: Number(process.env.BASTION14E_MS ?? 150_000),
    brute: { home: { x: -394, y: 74, z: -1019 } },
    others: [
      { x: -393, y: 74, z: -1014 },
      { x: -394, y: 74, z: -1015 },
      { x: -396, y: 81, z: -980 }
    ],
    box: { x0: -408, x1: -353, z0: -1023, z1: -960 },
    middle: { x: -381, z: -992 },
    endermen: [
      { x: -432, z: -1048, y: 75 },
      { x: -428, z: -1076, y: 75 },
      { x: -330, z: -1038, y: 68 },
      { x: -316, z: -1032, y: 68 }
    ],
    // z13o-s4's state at 79.40 min (its equipment line: the shield at 0.13).
    kit: () =>
      kitOf(
        [["head", "golden_helmet", 0.88], ["chest", "iron_chestplate", 0.96], ["legs", "iron_leggings", 0.96], ["feet", "iron_boots", 0.95]],
        ["shield", 0.13],
        [["iron_sword", 1, 0.7], ["stone_pickaxe", 1, 0.8], ["netherrack", 59, undefined], ["cobblestone", 11, undefined], ["cooked_porkchop", 33, undefined], ["cooked_mutton", 14, undefined], ["oak_boat", 1, undefined], ["water_bucket", 1, undefined], ["crafting_table", 1, undefined]],
        [["stone_pickaxe", 3], ["shield", 1], ["cooked_beef", 10], ["cooked_chicken", 3], ["gravel", 16], ["oak_log", 9], ["oak_planks", 4], ["coal", 5], ["feather", 9], ["ender_pearl", 5], ["birch_door", 3], ["white_wool", 2], ["light_gray_wool", 1], ["flint_and_steel", 1], ["flint", 1], ["gold_ingot", 1], ["iron_helmet", 1], ["arrow", 1], ["string", 1], ["cracked_polished_blackstone_bricks", 1], ["warped_nylium", 2]],
        0
      )
  },
  // z13o-s4 at 78.9 min, the forest's east part where the hunt had worked before it came along the bastion's wall:
  // mc.pearlHunt from (-339, 71, -1041), 61 from the zone's middle of the run's first look; two endermen east of it, two
  // in the forest by the bastion (in that zone). Does the hunt still find endermen, and keep out of the zone?
  z13oe: {
    name: "z13oe",
    site: "14e-z13o-s4-bastion",
    bot: { x: -338.5, y: 71, z: -1040.5 },
    yaw: 90,
    first: "return await mc.pearlHunt({ pearls: 14, minutes: 8 });",
    again: "return await mc.pearlHunt({ pearls: 14, minutes: 8 });",
    ms: Number(process.env.BASTION14E_MS ?? 180_000),
    brute: { home: { x: -394, y: 74, z: -1019 } },
    others: [
      { x: -393, y: 74, z: -1014 },
      { x: -394, y: 74, z: -1015 },
      { x: -396, y: 81, z: -980 }
    ],
    box: { x0: -408, x1: -353, z0: -1023, z1: -960 },
    middle: { x: -381, z: -992 },
    endermen: [
      { x: -372, z: -1050, y: 70 },
      { x: -384, z: -1062, y: 70 },
      { x: -312, z: -1034, y: 68 },
      { x: -304, z: -1044, y: 68 }
    ],
    kit: () => CASES_BY_NAME.z13o.kit()
  },
  z13p: {
    name: "z13p",
    site: "14e-z13p-s6-bastion",
    bot: { x: 109.5, y: 68, z: 2671.5 },
    yaw: 180,
    first: 'return await mc.findFortress({ maxSeconds: 560, direction: "north", fresh: true });',
    again: "return await mc.findFortress({ maxSeconds: 560 });",
    ms: Number(process.env.BASTION14E_MS ?? 180_000),
    brute: { home: { x: 136, y: 67, z: 2608 } },
    others: [
      { x: 135, y: 37, z: 2584 },
      { x: 137, y: 74, z: 2582 },
      { x: 138, y: 74, z: 2583 },
      { x: 140, y: 81, z: 2596 },
      { x: 139, y: 80, z: 2596 }
    ],
    box: { x0: 97, x1: 152, z0: 2576, z1: 2639 },
    middle: { x: 125, z: 2608 },
    endermen: [],
    // z13p-s6's state at 106.39 min (its equipment line).
    kit: () =>
      kitOf(
        [["head", "golden_helmet", 0.99], ["chest", "iron_chestplate", 0.85], ["legs", "iron_leggings", 0.84], ["feet", "iron_boots", 0.82]],
        ["shield", 0.84],
        [["stone_sword", 1, 0.8], ["stone_pickaxe", 1, 0.6], ["netherrack", 64, undefined], ["cobblestone", 26, undefined], ["cooked_porkchop", 9, undefined], ["cooked_chicken", 7, undefined], ["oak_boat", 2, undefined], ["crafting_table", 1, undefined], ["bow", 1, undefined]],
        [["netherrack", 35], ["stone_pickaxe", 3], ["stone_sword", 1], ["shield", 2], ["cooked_mutton", 2], ["porkchop", 2], ["oak_log", 6], ["oak_planks", 6], ["coal", 19], ["furnace", 1], ["flint_and_steel", 1], ["string", 4], ["leather", 1], ["bucket", 1], ["gold_nugget", 4], ["oak_door", 3], ["feather", 11], ["stick", 1], ["raw_iron", 2], ["gravel", 12], ["bone", 5], ["quartz", 1]],
        0
      )
  }
};

before(async () => {
  arena = await openArena("Bastion14e");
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
  walkLookKnobs.fromFirstStep = true;
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  for (const name of CASES) {
    const c = CASES_BY_NAME[name];
    if (!c) continue;
    await clearSite(readSite(c.site)).catch(() => undefined);
    await unloadSite(nether, readSite(c.site)).catch(() => undefined);
  }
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

/** The fixture's cells the client sees otherwise, set (solids first, liquids last): 12l's layDiff. */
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
        if ((where[kind] ??= []).length < 6 && kinds[kind] % 25 === 1) where[kind].push(`${x},${y},${z}`);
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

/** The site laid in place (the bot on the Nether's roof over it meanwhile, its chunks at the client). */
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
  // The server's own Nether's lava round the box (its falls from over the box's top, its sides) kept out: the ring and the
  // layer over the box, where they hold lava, netherrack (the first lays: 150 to 250 cells of lava in again each pass).
  for (const [a, b] of [
    [{ x: K.x0 - 1, y: K.y1 + 1, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1 + 2, z: K.z1 + 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z0 - 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z1 + 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x0 - 1, y: K.y1, z: K.z1 + 1 }],
    [{ x: K.x1 + 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }]
  ] as Array<[P, P]>) {
    // In slabs of y within the fill's limit.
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
    if (pass >= 3) log(`pass ${pass + 1}: ${JSON.stringify(Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 12))} at ${JSON.stringify(Object.fromEntries(Object.entries(where).filter(([k]) => /^lava/.test(k))))}`);
    await sleep(2000);
  }
  log(`laid ${site.name} in ${((Date.now() - t) / 1000).toFixed(1)} s (passes ${passes.join(", ")})`);
  // What keeps changing is lava: the place's own lava falls running anew over cells the copy had dry (300 to 450 cells a pass at
  // z13o's place, all over the box: the passes' kinds and cells), the same in both arms; and the forest's vines.
  if (passes[passes.length - 1] > 1000) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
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

async function summonTagged(kind: string, p: P, name: string, extra = ""): Promise<Entity | null> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === kind).map((e) => e.id));
  // bows1 (docs/phases/bows1.md): a brute with its golden axe (a /summon with NBT gives none: its blows disabled no shield before).
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} ${armed(kind, `{PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]${extra ? `,${extra}` : ""}}`)}`);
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
  bruteHits: number;
  nearestBrute: number;
  inBoxS: number;
  nearestMiddle: number;
  walked: number;
  zoneAt: number;
  zone: string;
  /** 14l: the first second the bot stood outside every zone after one formed (-1: never), and its stands in one then. */
  leftZoneAt: number;
  killed: number;
  /** Which of the case's endermen (their index) were killed. */
  which: string;
  pearls: number;
  northward: number;
  where: string;
  seconds: number;
  reactions: string;
}

const zoneAt0 = (zones: BastionZone[], p: P): boolean => zones.length > 0 && zoneAt(zones, p) !== null;

const pearlsOf = (): number => arena.bot.inventory.items().filter((i) => i.name === "ender_pearl").reduce((n, i) => n + i.count, 0);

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
  resetWarpedForest(bot);
  resetEndermanWatch(bot);
  forgetBastions(bot);
  const site = readSite(c.site);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await laySite(site);
  await c.kit();
  await nether(`tp {bot} ${c.bot.x} ${c.bot.y} ${c.bot.z} ${c.yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(c.bot.x, c.bot.y, c.bot.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await clearSite(site);
  forgetBastions(bot);
  // The brute at its home (the world copy's Brain: its home memory), still until the reflexes and the program start.
  const homeNbt = (h: P): string => `IsImmuneToZombification:1b,Brain:{memories:{"minecraft:home":{value:{dimension:"minecraft:the_nether",pos:[I;${h.x},${h.y},${h.z}]}}}}`;
  const h = c.brute.home;
  const brute = await summonTagged("piglin_brute", { x: h.x + 0.5, y: h.y, z: h.z + 0.5 }, "brute", homeNbt(h));
  const brutes: number[] = brute ? [brute.id] : [];
  if (BRUTES === "all") {
    for (let i = 0; i < c.others.length; i++) {
      const o = c.others[i];
      const other = await summonTagged("piglin_brute", { x: o.x + 0.5, y: o.y, z: o.z + 0.5 }, `brute${i}`, homeNbt(o));
      if (other) brutes.push(other.id);
    }
  }
  const enders: Array<number> = [];
  for (let i = 0; i < c.endermen.length; i++) {
    const e = c.endermen[i];
    const at = standAt(e.x, e.z, e.y);
    if (!at) {
      log(`no stand for enderman ${i} at ${e.x},${e.z}`);
      continue;
    }
    const ent = await summonTagged("enderman", at, `e${i}`);
    if (ent) enders.push(ent.id);
  }
  Object.assign(bastionKnobs, knobsWere);
  bastionKnobs.zone = arm !== "line";
  // 14l: "look0" and "look1": the zone's fix, the hunt walk's look round counted from the walk's start (the line) or from its
  // first step (14l's fix: pearlHunt.ts walkLookKnobs); every other arm the tree's (from the first step).
  walkLookKnobs.fromFirstStep = arm !== "look0";
  if (arm !== "line") for (const k of KNOBS) {
    const [name, v] = k.split("=");
    if (name in bastionKnobs) (bastionKnobs as Record<string, boolean>)[name] = v !== "0";
  }
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deathsBefore = deaths;
  const pearls0 = pearlsOf();
  let lowest = bot.health;
  let by = "";
  let meetings = 0;
  let near = false;
  let bruteHits = 0;
  let nearestBrute = 999;
  let inBox = 0;
  let nearestMiddle = 999;
  let walked = 0;
  let last = bot.entity.position.clone();
  let zoneAt = -1;
  let zone = "-";
  let leftZoneAt = -1;
  const reactions: Record<string, number> = {};
  const onZone = (z: BastionZone): void => {
    if (zoneAt < 0) {
      zoneAt = r1(sec());
      zone = `(${z.x},${z.z}) r ${z.radius} (${z.blocks} blocks, ${z.brutes} brutes) at ${fmt(bot.entity.position)}`;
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
    if (cause?.name === "piglin_brute") bruteHits += 1;
    log(`${sec().toFixed(2)} HURT by ${cause?.name ?? "-"} at ${fmt(bot.entity.position)} h ${r1(bot.health)}`);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|burn|lava/.test(text)) by = text;
  };
  let pathSaid = "";
  const onPath = (r: { status?: string; path?: unknown[] }): void => {
    pathSaid = `${r.status ?? "?"} ${r.path?.length ?? 0}`;
    if (TRACE) log(`${sec().toFixed(2)} PATH ${pathSaid}`);
  };
  bot.on("path_update" as never, onPath as never);
  // 14l: with the trace, every walk event of the body's and the plugin's (the standstill of 65 s at z13o's start: what the walk did).
  const walkEvents = ["staged_walk", "walk_leg", "place_cost_replan", "partial_walked", "idle_replan", "wedged_replan", "lava_replan", "tower_replan", "surface_replan", "mode_replan", "plan_held", "search_stuck", "work_slice_held", "lava_bridge", "goal_updated", "path_reset", "path_stop", "goal_reached", "onto_its_block", "pickaxe_first", "walk_mode"];
  let searchOns = 0;
  const onSearchOn = (): void => {
    searchOns += 1;
  };
  const callers = (): string =>
    ((Error.stackTraceLimit = 40), new Error().stack ?? "")
      .split("\n")
      .filter((l) => /src[\\/]body/.test(l) && !/itest/.test(l))
      .slice(0, 7)
      .map((l) => l.trim().replace(/^at /, "").replace(/\(.*[\\/]src[\\/]body[\\/]/, "("))
      .join(" < ");
  const walkListeners = walkEvents.map((name) => {
    const f = (...a: unknown[]): void => log(`${sec().toFixed(2)} WALK ${name}${name === "goal_updated" && a[0] == null ? ` from ${callers()}` : ""} ${a.map((x) => (typeof x === "object" && x !== null ? (name === "goal_updated" ? JSON.stringify({ x: (x as { x?: number }).x, y: (x as { y?: number }).y, z: (x as { z?: number }).z, rangeSq: (x as { rangeSq?: number }).rangeSq }) : JSON.stringify(x).slice(0, 160)) : String(x))).join(" ")}`);
    return [name, f] as const;
  });
  if (TRACE) {
    for (const [name, f] of walkListeners) bot.on(name as never, f as never);
    bot.on("search_on" as never, onSearchOn as never);
  }
  bot.on("bastion_zone" as never, onZone as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("pearl_hunt" as never, onLine as never);
  bot.on("fortress_search" as never, onLine as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot._client.on("damage_event", onDamage);
  log(`==== knobs ${JSON.stringify(bastionKnobs)}`);
  log(`==== ${c.name} rep ${rep} arm ${arm} at ${fmt(bot.entity.position)} brutes ${brutes.length} (${BRUTES}) endermen ${enders.length}`);
  let over = false;
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    let code = c.first;
    while (!over && deaths === deathsBefore) {
      const r = await arena.body.runProgram(code, { timeoutMs: 600_000 }).catch((error: unknown) => ({ status: "error", error: { message: String(error) } }));
      log(`${sec().toFixed(2)} PROGRAM ${(r as { status: string }).status} ${JSON.stringify((r as { error?: unknown }).error ?? (r as { value?: unknown }).value ?? "").slice(0, 300)}`);
      code = c.again;
      if (over || deaths !== deathsBefore) break;
      await sleep(2000);
    }
  })();
  try {
    while (sec() * 1000 < c.ms && deaths === deathsBefore) {
      const p = bot.entity.position;
      walked += p.distanceTo(last);
      last = p.clone();
      const near8 = brutes.map((id) => bot.entities[id]).filter((b) => b?.position && b.isValid !== false);
      const b = near8.sort((a, z) => a.position.distanceTo(p) - z.position.distanceTo(p))[0];
      if (b) {
        const d = b.position.distanceTo(p);
        nearestBrute = Math.min(nearestBrute, d);
        if (!near && d <= 8) {
          near = true;
          meetings += 1;
          log(`${sec().toFixed(2)} MEET the brute ${r1(d)} off at ${fmt(b.position)}, the bot at ${fmt(p)}`);
        } else if (near && d > 12) near = false;
      }
      if (p.x >= c.box.x0 - 8 && p.x <= c.box.x1 + 8 && p.z >= c.box.z0 - 8 && p.z <= c.box.z1 + 8) inBox += 0.25;
      nearestMiddle = Math.min(nearestMiddle, Math.hypot(p.x - c.middle.x, p.z - c.middle.z));
      if (zoneAt >= 0 && leftZoneAt < 0 && !zoneAt0(bastionZones(bot), p)) leftZoneAt = r1(sec());
      if (TRACE && Math.round(sec() * 4) % 4 === 0) log(`${sec().toFixed(2)} T ${fmt(p)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} path ${pathSaid} goal ${bot.pathfinder.goal ? "set" : "-"} moving ${bot.pathfinder.isMoving()} mining ${bot.pathfinder.isMining()} building ${bot.pathfinder.isBuilding()} search_on ${searchOns} keys ${Object.entries(bot.controlState).filter(([, v]) => v).map(([k]) => k).join("+") || "-"}`);
      await sleep(250);
    }
  } finally {
    over = true;
    bot.removeListener("path_update" as never, onPath as never);
    for (const [name, f] of walkListeners) bot.removeListener(name as never, f as never);
    bot.removeListener("search_on" as never, onSearchOn as never);
    bot.removeListener("bastion_zone" as never, onZone as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("pearl_hunt" as never, onLine as never);
    bot.removeListener("fortress_search" as never, onLine as never);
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
  for (let i = 0; i < c.endermen.length; i++)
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
    bruteHits,
    nearestBrute: r1(nearestBrute),
    inBoxS: r1(inBox),
    nearestMiddle: r1(nearestMiddle),
    walked: Math.round(walked),
    zoneAt,
    zone,
    leftZoneAt,
    killed,
    which: which.join(","),
    pearls: pearlsOf() - pearls0,
    northward: r1(c.bot.z - bot.entity.position.z),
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

test("14e: the bastion zone at z13o-s4's and z13p-s6's places, the line against the fix", { timeout: 4 * 3600_000 }, async () => {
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
      console.log(`SUMMARY ${name} ${arm}: ${of.length} reps, ${of.filter((o) => o.died).length} died, meetings ${of.map((o) => o.meetings).join("/")}, brute hits ${of.map((o) => o.bruteHits).join("/")}, walked ${of.map((o) => o.walked).join("/")}, in the box ${of.map((o) => o.inBoxS).join("/")} s, killed ${of.map((o) => o.killed).join("/")}`);
    }
    all.length = 0;
  }
});
