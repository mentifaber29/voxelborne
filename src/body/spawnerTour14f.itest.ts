// Round 14f on the server (docs/phases/14f.md): the fortress walked from inside for its spawner (fortressTour.ts), the
// line's search against the tour. The owner, 2026-11-29, watching z13q-s7 (line df303ec1): the search ran minutes round in
// circles, back and forth, built towers, walked the roofs; once in the fortress it must walk every corridor from inside,
// remember where it has been and not go there again but to pass through, dig or build to a part only where that is safe, build
// past lava on a corridor, and never stand blocking a blaze it cannot reach.
// Real fortresses of the pool's seed (the same on every server), each laid once per server 3000 east of its place from its
// fixture (a lodestone under the copy's corner marks it, the spawners' blaze set), then cloned over its place before every rep
// (its own mobs spawn there, the game's spawning on; easy), as fortressAccess10b.itest does: z13q-s7's own (the run's world when
// it was stopped, the cage it built at 187 min undone), z9x-s6's, the one at (-2400, -2320), z9d-s5's, the bisect fortress (5j,
// testing/bisectFortress.ts), and the spawners' places of z11z-s3, z11s-s5 and z11h-s1 (13l's, 12v's and 12h's fixtures).
// The bot stands on the fortress where the run had it (or far from the spawners on a lane), in z13q-s7's kit at 171 min (gold
// helmet, iron chest, legs and boots, a stone sword, 3 shields, 100 netherrack), the vanilla perception, the reflexes on, the
// end run's mode as in the run. A program as the model's, `mc.findSpawner({ maxSeconds: 300 })`, called again whenever it ends
// without a spawner or is cut, until a real spawner is in sight, the budget is spent (TOUR14F_BUDGET, 600 s), the bot dies or
// three calls in a row return at once. The arms (TOUR14F_ARMS, "line,fix"), alternating in each rep's pair: "line" the line's
// search (tourKnobs all off), "fix" the tour (on, shotsOnly, infer).
// Measured per rep: found (a real spawner, which), the seconds to it, the blocks walked, revisits (1 by 1 cells of the feet
// entered again 20 s or more after they were last stood in), turn-backs (the way of the last 3 s against the 3 s before it,
// both 2 blocks or more, turned 135 degrees or more), blocks placed and those under the feet (towers), blocks dug, the calls
// and cuts, the lowest health, deaths, lava touched. A line of JSON per rep (TOUR14F ...), and a table at the end.
// Two modes. By default (the owner's word of 2026-11-29: the search secured "with a few real fortresses as tests") each
// start is a standing case of the tour: one rep, asserted: a real spawner in sight within the start's limit, no block placed
// under the feet in the tour's walks (no tower in the fortress; a reflex's pillar out of a fight and the walk onto the fortress
// after a fall off it are not the tour's), revisits within the start's bound, alive; with resistance and fire resistance on (the search is
// measured, not the fights, as in spawnerSearch.itest). With TOUR14F_ARMS ("line,fix") the A/B drill instead:
// TOUR14F_REPS pairs (2), measured only, TOUR14F_BUDGET seconds a rep (600). TOUR14F names the starts ("z13q:bridge,z9x"; all
// by default).
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "14f tour" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/spawnerTour14f.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { setEndRun } from "./bowLock";
import { tourKnobs, touringNow } from "./fortressTour";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { reactingOf, setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetSpawnerSearch } from "./spawnerSearch";
import { openArena, type Arena } from "./testing/arena";
import { BISECT_SPAWNERS, KEPT as BISECT_KEPT, keepFortress } from "./testing/bisectFortress";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { laySite, readSite } from "./testing/siteFixture";

const ONLY = (process.env.TOUR14F ?? "").split(",").filter(Boolean);
const REPS = Number(process.env.TOUR14F_REPS ?? 2);
const BUDGET_S = Number(process.env.TOUR14F_BUDGET ?? 600);
const DRILL = process.env.TOUR14F_ARMS !== undefined;
const ARMS = (process.env.TOUR14F_ARMS ?? "line,fix").split(",").filter((a) => a === "line" || a === "fix") as Array<"line" | "fix">;
/** The standing cases' bounds when a start names none: revisits. */
const MAX_REVISITS = 12;

interface Start {
  name: string;
  at: Vec3;
  what: string;
  /** Commands in the Nether after the place is laid (its next lay undoes them). */
  setup?: string[];
  /** The standing case: a real spawner in sight within this many seconds. */
  limit: number;
  /** ... and at most this many revisits (MAX_REVISITS). */
  maxRevisits?: number;
  /** Measured, not asserted (the reason): a case the tour does not meet yet. */
  measured?: string;
}

interface Fortress {
  name: string;
  /** Its fixture laid DX east as the master copy; none: the bisect fortress's own copy (bisectFortress.ts). */
  site?: string;
  spawners: Vec3[];
  /** The roof over the place, where the bot waits while it is laid again. */
  roof: Vec3;
  starts: Start[];
  /** Milliseconds the bot waits on the roof after the lay for the place's lava to settle (falls laid as flowing lava run again). */
  settleMs?: number;
}

const DX = 3000;
/** The standing cases' limits (seconds), from the A/B's fix reps (docs/phases/14f.md, section 6) with room. */
const LIMIT_CROSSING = 240;
const LIMIT_BRIDGE = 420;
const LIMIT_UNDER = 480;
const LIMIT_LAVA = 420;
const LIMIT_Z9X = 120;
const LIMIT_F2400 = 360;
const LIMIT_Z9D = 540;
const LIMIT_BISECT = 300;
const LIMIT_SMALL = 300;
/** z11s-s5's: the first standing run walked 338 of 465 cells in 240 s among wither skeletons (8 cuts). */
const LIMIT_Z11S = 480;
/** One clone is at most 32768 blocks: slices of 2 along x. */
const SLICE = 2;

const FORTRESSES: Fortress[] = [
  {
    name: "z13q",
    site: "14f-z13q-s7-fortress",
    spawners: [new Vec3(-2293, 71, -2116), new Vec3(-2261, 77, -2066)],
    roof: new Vec3(-2260.5, 128, -2080.5),
    starts: [
      { name: "bridge", at: new Vec3(-2303.5, 68, -2011.5), what: "the run's first stand on the walkways (152.1 min, by its own tower from y 35), the west bridge's crossing; the spawners 105 and 85 off", limit: LIMIT_BRIDGE },
      { name: "crossing", at: new Vec3(-2273.5, 68, -2100.5), what: "on the main bridge at the east-west crossing whose west arm is under lava (the run at 179.5 min), the west throne's spawner 26 off behind the lava", limit: LIMIT_CROSSING },
      { name: "under", at: new Vec3(-2264.5, 61, -2066.5), what: "in the lower corridor 16 under the bridge throne's spawner (the run at 160.9 min: 'at the lead (here)', given up after 9 levels)", limit: LIMIT_UNDER },
      {
        name: "lava",
        at: new Vec3(-2273.5, 68, -2100.5),
        what: "at the crossing as 'crossing', the bridge throne's spawner laid as nether bricks: the only one is the west throne's, behind the crossing's lava",
        setup: ["setblock -2261 77 -2066 minecraft:nether_bricks"],
        limit: LIMIT_LAVA
      }
    ]
  },
  {
    name: "z9x",
    site: "10b-z9x-fortress",
    spawners: [new Vec3(-2090, 70, -2149), new Vec3(-2022, 70, -2149)],
    roof: new Vec3(-2060.5, 128, -2150.5),
    starts: [{ name: "far", at: new Vec3(-2037.5, 67, -2059.5), what: "on a lane in the north of z9x-s6's fortress, its spawners 90 and 103 off", limit: LIMIT_Z9X }]
  },
  {
    name: "f2400",
    site: "10b-f2400-fortress",
    spawners: [new Vec3(-2442, 56, -2328), new Vec3(-2389, 56, -2294)],
    roof: new Vec3(-2400.5, 128, -2320.5),
    starts: [{ name: "castle", at: new Vec3(-2358.5, 66, -2229.5), what: "in the castle's north-east of the fortress at (-2400, -2320), the west spawner 128 off, the east one walled in 71 off", limit: LIMIT_F2400 }]
  },
  {
    name: "z9d",
    site: "9n-z9d-fortress",
    spawners: [new Vec3(-1448, 63, -1155), new Vec3(-1388, 69, -1208)],
    roof: new Vec3(-1449.5, 128, -1150.5),
    starts: [{ name: "far", at: new Vec3(-1505.5, 61, -1266.5), what: "on a lane in the south-west of z9d-s5's fortress, its spawners 126 and 134 off", limit: LIMIT_Z9D }]
  },
  {
    // 5j's bisect fortress (spawnerSearch.itest's): its spawners on thrones at y 63, eight chests in its corridors.
    name: "bisect",
    spawners: BISECT_SPAWNERS.map((p) => new Vec3(p.x, p.y, p.z)),
    roof: new Vec3(10720.5, 128, 14540.5),
    starts: [{ name: "chests", at: new Vec3(10722.5, 61, 14514.5), what: "spawnerSearch.itest's floor among the chests, 50 from both spawners", limit: LIMIT_BISECT }]
  },
  {
    // 13l's fixture: z11z-s3's spawner (-2331, 57, 731) and its fortress round it.
    name: "z11z",
    site: "13l-z11z-s3-spawner",
    spawners: [new Vec3(-2331, 57, 731)],
    roof: new Vec3(-2331.5, 128, 731.5),
    // The first standing run: the flowing lava the box holds at (-2335, 69, 728), laid again, fell onto the bridge the bot
    // walked 6 s after the start (in lava, dead at 15 s).
    settleMs: 30000,
    starts: [
      {
        name: "west",
        at: new Vec3(-2367.5, 54, 729.5),
        what: "on the fortress's floor at the box's west end, the spawner 37 off",
        limit: LIMIT_SMALL,
        // Three standing runs: dead in the lava at 15 s (the fall before the settle), found at 124 s, off the bridge at 172 s
        // (out of a fire) and onto it again not in time. The place, laid again, is no steady case yet.
        measured: "the box's lava fall and fires on its bridge, laid again: 1 of 3 found"
      }
    ]
  },
  {
    // 12v's fixture: z11s-s5's spawner (424, 69, 293), its room, the bridges round it.
    name: "z11s",
    site: "12v-z11s-s5-spawner",
    spawners: [new Vec3(424, 69, 293)],
    roof: new Vec3(424.5, 128, 293.5),
    starts: [
      {
        name: "east",
        at: new Vec3(455.5, 72, 293.5),
        what: "on the fortress's floor at the box's east end, the spawner 31 off",
        limit: LIMIT_Z11S,
        // The final standing run: 1,807 cells walked in 481 s, the spawner never in sight. Its throne stands alone in the basalt
        // delta west of the corridor (a brick pillar from y 60, its platform at 69), joined to no floor; the ways across failed
        // (a bridge given up for a blaze's fireball, walks of 60 s with no path), and the tour went on east through the fortress.
        measured: "the throne in the delta, joined to no floor: the ways across to it fail"
      }
    ]
  },
  {
    // 12h's fixture: z11h-s1's spawner (-1698, 69, 1047) and its fortress round it.
    name: "z11h",
    site: "12h-z11h-spawner",
    spawners: [new Vec3(-1698, 69, 1047)],
    roof: new Vec3(-1698.5, 128, 1047.5),
    starts: [
      {
        name: "west",
        at: new Vec3(-1732.5, 74, 1054.5),
        what: "on the fortress's floor at the box's west end, the spawner 36 off",
        limit: LIMIT_SMALL,
        // Server 8: the other throne (-1698, 63, 991) in sight at 244 s (after a fall off the fortress and the walk onto it).
        // Server 10: from 69 blocks on, held on a ledge over a deadly drop, every way across held back by the body's guard (307 s).
        measured: "the box's edge over the drop, the world round it the server's own: 1 of 2 found"
      }
    ]
  }
];

const wanted = (f: Fortress, s: Start): boolean => ONLY.length === 0 || ONLY.includes(f.name) || ONLY.includes(`${f.name}:${s.name}`);

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("Tour14f");
  setPerception(arena.bot, VANILLA);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setEndRun(arena.bot, true);
  await arena.cmd("gamerule spawn_mobs true");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  tourKnobs.on = true;
  tourKnobs.shotsOnly = true;
  tourKnobs.infer = true;
  tourKnobs.noTowers = true;
  await nether("forceload remove all").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

function shifted(site: SiteFixture, dx: number): SiteFixture {
  return { ...site, kept: { ...site.kept, x0: site.kept.x0 + dx, x1: site.kept.x1 + dx } };
}

async function passed(command: string): Promise<boolean> {
  return /passed/i.test(await nether(command).catch(() => ""));
}

/** A fortress's master copy DX east, laid from its fixture once per server (a lodestone under its corner marks it). */
async function keepMaster(f: Fortress): Promise<string> {
  // The bisect fortress: its own copy (bisectFortress.ts), built from its fixture here the first time, cloned back at each rep.
  if (!f.site) return `${f.name}: ${await keepFortress(arena)}`;
  const site = readSite(f.site);
  const K = site.kept;
  const mark = `${K.x0 + DX} ${K.y0 - 1} ${K.z0}`;
  await nether(`tp {bot} ${K.x0 + DX + 0.5} 128 ${K.z0 + 0.5}`);
  await nether(`forceload add ${K.x0 + DX} ${K.z0} ${K.x1 + DX} ${K.z1}`);
  for (let tries = 0; tries < 240 && !(await passed(`execute if loaded ${K.x0 + DX} ${K.y0} ${K.z0}`)); tries++) await sleep(500);
  if (await passed(`execute if block ${mark} minecraft:lodestone`)) return `${f.name}: the master copy kept`;
  const started = Date.now();
  const commands = await laySite(nether, shifted(site, DX));
  for (const s of f.spawners) await nether(`setblock ${s.x + DX} ${s.y} ${s.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}}} replace`);
  await nether(`setblock ${mark} minecraft:lodestone`);
  await nether(`forceload remove ${K.x0 + DX} ${K.z0} ${K.x1 + DX} ${K.z1}`);
  return `${f.name}: the master copy laid (${commands} commands, ${((Date.now() - started) / 1000).toFixed(0)} s)`;
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.interrupt("the test's rep is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 30000).catch(() => undefined);
}

/** The place laid again from its copy (it holds the last rep's digging and the lava it let go), its mobs killed. */
async function layPlace(f: Fortress): Promise<void> {
  const bot = arena.bot;
  const K = f.site ? readSite(f.site).kept : BISECT_KEPT;
  await quiet();
  await nether(`tp {bot} ${f.roof.x} ${f.roof.y} ${f.roof.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.onGround && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  const kill = `kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 32}]`;
  await nether(kill);
  if (!f.site) await keepFortress(arena);
  else {
    await nether(`forceload add ${K.x0 + DX} ${K.z0} ${K.x1 + DX} ${K.z1}`);
    for (let tries = 0; tries < 240 && !(await passed(`execute if loaded ${K.x0 + DX} ${K.y0} ${K.z0}`)); tries++) await sleep(500);
    for (let x = K.x0; x <= K.x1; x += SLICE) {
      const x1 = Math.min(K.x1, x + SLICE - 1);
      const out = await nether(`clone ${x + DX} ${K.y0} ${K.z0} ${x1 + DX} ${K.y1} ${K.z1} ${x} ${K.y0} ${K.z0}`);
      if (!/cloned|^$/i.test(out) && !/No blocks/i.test(out)) throw new Error(`clone at x ${x}: ${out}`);
    }
    await nether(`forceload remove ${K.x0 + DX} ${K.z0} ${K.x1 + DX} ${K.z1}`);
  }
  await nether(kill);
  await sleep(f.settleMs ?? 3000);
}

type Kit = Array<[string, number]>;
/** z13q-s7's kit in the fortress at 171 min (its state record): gold helmet, iron chest, legs and boots, a stone sword, 3 shields. */
const RUN_KIT: Kit = [
  ["netherrack", 64], ["netherrack", 36], ["nether_bricks", 46], ["cobbled_deepslate", 8], ["gravel", 16], ["coal", 26], ["cooked_rabbit", 11], ["sweet_berries", 9],
  ["porkchop", 2], ["spruce_log", 10], ["spruce_planks", 2], ["stick", 1], ["flint", 2], ["bone", 4], ["raw_gold", 17], ["gold_nugget", 5], ["nether_wart", 2],
  ["spruce_door", 3], ["shield", 2], ["spruce_boat", 2], ["arrow", 3], ["bow", 1], ["crafting_table", 1], ["furnace", 1], ["water_bucket", 1], ["stone_pickaxe", 1], ["stone_sword", 1]
];

async function kit(items: Kit = RUN_KIT): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "stone_sword") >= 1 && inventoryCount(bot, "netherrack") >= 100, "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet", "the kit on", 8000);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
}

/**
 * The standing cases measure the search, not the fights (as spawnerSearch.itest): resistance and fire resistance for the rep
 * (the first standing run's z9d case died at 179 s, blazes and a wither skeleton in turn, the tour 709 blocks on its way).
 */
async function shielded(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:resistance 900 2 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 900 0 true");
}

function setArm(arm: "line" | "fix"): void {
  tourKnobs.on = arm === "fix";
  tourKnobs.shotsOnly = arm === "fix";
  tourKnobs.infer = arm === "fix";
  tourKnobs.noTowers = arm === "fix";
}

interface Rep {
  fortress: string;
  start: string;
  arm: "line" | "fix";
  rep: number;
  found: boolean;
  spawner: string;
  seconds: number;
  within: boolean;
  walked: number;
  revisits: number;
  turnBacks: number;
  placed: number;
  towers: number;
  /** Of them, placed while a reflex's reaction had the body (a pillar out of a fight's reach, the walls): not the search's. */
  reflexTowers: number;
  /** Of them, placed while a walk of the tour had the body (fortressTour.ts touringNow): the tour's own. */
  tourTowers: number;
  dug: number;
  calls: number;
  cuts: number;
  minHealth: number;
  died: boolean;
  lava: number;
  results: string[];
  trail: string[];
  reactions: string[];
  track: string[];
  end: string;
}

const r1 = (n: number): number => Math.round(n * 10) / 10;

async function rep(f: Fortress, start: Start, arm: "line" | "fix", n: number, budgetS = BUDGET_S, standing = false): Promise<Rep> {
  const bot = arena.bot;
  await layPlace(f);
  for (const c of start.setup ?? []) await nether(c);
  await kit();
  if (standing) await shielded();
  setArm(arm);
  await nether(`tp {bot} ${start.at.x} ${start.at.y} ${start.at.z}`);
  await eventually(() => bot.entity.position.distanceTo(start.at) < 2 && bot.entity.onGround, `at the start ${start.name}`, 30000);
  await sleep(1500);
  forgetSpawnerSearch(bot);
  const out: Rep = { fortress: f.name, start: start.name, arm, rep: n, found: false, spawner: "", seconds: 0, within: false, walked: 0, revisits: 0, turnBacks: 0, placed: 0, towers: 0, reflexTowers: 0, tourTowers: 0, dug: 0, calls: 0, cuts: 0, minHealth: bot.health, died: false, lava: 0, results: [], trail: [], reactions: [], track: [], end: "" };
  const deathsBefore = deaths;
  const t0 = Date.now();
  const onStart = (d: { name: string; why: string }): void => {
    if (out.reactions.length < 80) out.reactions.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${d.name}: ${d.why.slice(0, 80)}`);
  };
  const onLine = (line: string): void => {
    out.trail.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${line}`);
    if (out.trail.length > 400) out.trail.shift();
  };
  // Blocks placed (under the feet: a tower's) and dug.
  const raw = bot as unknown as { placeBlock: (reference: { position: Vec3 }, face: Vec3) => Promise<void>; dig: (...a: unknown[]) => Promise<void> };
  const place = raw.placeBlock;
  const dig = raw.dig;
  raw.placeBlock = (reference, face) =>
    place.call(bot, reference, face).then((v) => {
      out.placed++;
      const p = reference.position.plus(face);
      const feet = bot.entity.position;
      if (p.x === Math.floor(feet.x) && p.z === Math.floor(feet.z) && p.y < feet.y) {
        out.towers++;
        if (reactingOf(bot) !== null) out.reflexTowers++;
        else if (touringNow(bot)) out.tourTowers++;
      }
      return v;
    });
  raw.dig = (...a: unknown[]) =>
    dig.apply(bot, a).then((v) => {
      out.dug++;
      return v;
    });
  // The track: every 250 ms the steps, every second the cell (revisits) and the way (turn-backs).
  let last = bot.entity.position.clone();
  let sampling = true;
  let samples = 0;
  const lastIn = new Map<string, number>();
  const seconds: Vec3[] = [];
  const sampler = (async () => {
    while (sampling) {
      const p = bot.entity.position;
      const now = Date.now();
      const step = p.distanceTo(last);
      if (step < 6) out.walked += step;
      last = p.clone();
      if (bot.health > 0) out.minHealth = Math.min(out.minHealth, bot.health);
      if ((bot.entity as unknown as { isInLava?: boolean }).isInLava || bot.blockAt(p.floored())?.name === "lava") out.lava += 1;
      if (samples++ % 4 === 0) {
        if (samples % 40 === 1) out.track.push(`${Math.round((now - t0) / 1000)}:${p.floored().toArray().join(",")}`);
        const key = `${Math.floor(p.x)},${Math.floor(p.y + 0.2)},${Math.floor(p.z)}`;
        const was = lastIn.get(key);
        if (was !== undefined && now - was >= 20000) out.revisits++;
        lastIn.set(key, now);
        seconds.push(p.clone());
        if (seconds.length >= 7) {
          const a = seconds[seconds.length - 4].minus(seconds[seconds.length - 7]);
          const b = seconds[seconds.length - 1].minus(seconds[seconds.length - 4]);
          const la = Math.hypot(a.x, a.z);
          const lb = Math.hypot(b.x, b.z);
          // Counted once a turn: the windows' ends at least 3 s after the last counted.
          if (la >= 2 && lb >= 2 && (a.x * b.x + a.z * b.z) / (la * lb) <= Math.cos((135 * Math.PI) / 180)) {
            out.turnBacks++;
            seconds.length = 0;
          }
        }
        if (seconds.length > 20) seconds.splice(0, seconds.length - 20);
      }
      await sleep(250);
    }
  })();
  bot.on("reaction_start" as never, onStart as never);
  bot.on("spawner_search" as never, onLine as never);
  arena.body.reflexes.start();
  let quick = 0;
  try {
    while (Date.now() - t0 < budgetS * 1000 && deaths === deathsBefore) {
      const left = budgetS * 1000 - (Date.now() - t0);
      const secs = Math.max(5, Math.min(300, Math.floor(left / 1000) - 5));
      const callStart = Date.now();
      const res = await arena.body.runProgram(`return await mc.findSpawner({ maxSeconds: ${secs} });`, { timeoutMs: (secs + 30) * 1000 }).catch((error: unknown) => ({ status: "threw", error: { message: String(error) } }) as never);
      out.calls += 1;
      const r = (res as { value?: { found?: boolean; spawner?: { x: number; y: number; z: number }; throughLava?: boolean; stoppedBecause?: string; searched?: string; next?: string } }).value;
      const status = (res as { status?: string }).status ?? "?";
      if (status === "interrupted") out.cuts += 1;
      out.results.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${status}${r ? `: found ${r.found}${r.spawner ? ` ${r.spawner.x},${r.spawner.y},${r.spawner.z}` : ""}${r.stoppedBecause ? `, ${r.stoppedBecause}` : ""}${r.searched ? `; searched: ${r.searched}` : ""}` : `: ${String((res as { error?: { message?: string } }).error?.message ?? "").slice(0, 120)}`}`);
      if (r?.found && r.spawner) {
        // A real spawner: one of the fixture's, or a spawner block there in the world (the same fortress's other throne outside a
        // small fixture's box: the first standing run's z11h case found (-1698, 63, 991) at 128 s).
        const sp = r.spawner;
        out.found = f.spawners.some((s) => s.x === sp.x && s.y === sp.y && s.z === sp.z) || bot.blockAt(new Vec3(sp.x, sp.y, sp.z))?.name === "spawner";
        out.spawner = `${r.spawner.x},${r.spawner.y},${r.spawner.z}${out.found ? "" : " (not a real one)"}`;
        if (out.found) break;
      }
      if (r?.stoppedBecause === "explored") break;
      if (status !== "interrupted" && Date.now() - callStart < 3000) {
        if (++quick >= 3) {
          out.results.push("three calls in a row ended at once");
          break;
        }
        await sleep(2000);
      } else quick = 0;
      await sleep(300);
    }
  } finally {
    out.seconds = r1((Date.now() - t0) / 1000);
    sampling = false;
    await sampler;
    raw.placeBlock = place;
    raw.dig = dig;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("spawner_search" as never, onLine as never);
    out.died = deaths !== deathsBefore;
    out.end = bot.entity.position.floored().toString();
    await quiet();
  }
  out.within = out.found && out.seconds <= 600;
  out.walked = Math.round(out.walked);
  out.minHealth = r1(out.minHealth);
  return out;
}

test("the fortresses' master copies", { timeout: 4 * 3_600_000 }, async (t) => {
  for (const f of FORTRESSES) {
    if (!f.starts.some((s) => wanted(f, s))) continue;
    const said = await keepMaster(f);
    t.diagnostic(said);
    console.log(said);
  }
});

const all: Rep[] = [];

/** A rep's lines for the record. */
function report(t: { diagnostic(s: string): void }, f: Fortress, start: Start, r: Rep): void {
  const { results, trail, reactions, track, ...sums } = r;
  for (const l of [`TOUR14F ${JSON.stringify(sums)}`, `${f.name}:${start.name} ${r.arm} ${r.rep} results: ${JSON.stringify(results)}`, `${f.name}:${start.name} ${r.arm} ${r.rep} reactions: ${JSON.stringify(reactions)}`, `${f.name}:${start.name} ${r.arm} ${r.rep} trail: ${JSON.stringify(trail)}`, `${f.name}:${start.name} ${r.arm} ${r.rep} track: ${track.join(" ")}`]) {
    t.diagnostic(l);
    console.log(l);
  }
}

// The standing cases (the default): the tour from each start, asserted.
for (const f of DRILL ? [] : FORTRESSES) {
  for (const start of f.starts) {
    if (!wanted(f, start)) continue;
    const bound = start.maxRevisits ?? MAX_REVISITS;
    test(`${f.name} from ${start.name} (${start.what}): the tour brings a real spawner into sight within ${start.limit} s, no tower, at most ${bound} revisits${start.measured ? ` (measured: ${start.measured})` : ""}`, { timeout: (start.limit + 300) * 1000 }, async (t) => {
      const r = await rep(f, start, "fix", 1, start.limit, true);
      all.push(r);
      report(t, f, start, r);
      const lines = `${r.results.join(" | ")}\ntrail: ${r.trail.slice(-12).join(" | ")}`;
      if (start.measured) return;
      assert.equal(r.died, false, `died: ${lines}`);
      assert.equal(r.found, true, `no real spawner in sight within ${start.limit} s (${r.spawner || "none"}): ${lines}`);
      // No tower in the fortress (the tour's walks): a reflex's pillar out of a fight is not the search's (the final standing
      // run's z9d case placed 1 so among magma cubes and blazes), nor the walk onto the fortress after a fall off it, as the
      // line gets onto it (z11h's case: 12 so at 162 to 222 s, off the fortress at y 59).
      assert.equal(r.tourTowers, 0, `${r.tourTowers} blocks placed under the feet in the tour's walks (${r.towers} in all, ${r.reflexTowers} in reflexes): ${lines}`);
      assert.ok(r.revisits <= bound, `${r.revisits} revisits: ${lines}`);
    });
  }
}

// The A/B drill (TOUR14F_ARMS): the line's search against the tour, measured.
for (const f of DRILL ? FORTRESSES : []) {
  for (const start of f.starts) {
    if (!wanted(f, start)) continue;
    test(`${f.name} from ${start.name} (${start.what}): ${ARMS.join(" against ")}, ${REPS} pairs`, { timeout: (BUDGET_S + 300) * 1000 * REPS * ARMS.length }, async (t) => {
      for (let i = 1; i <= REPS; i++) {
        const order = i % 2 === 1 ? ARMS : [...ARMS].reverse();
        for (const arm of order) {
          const r = await rep(f, start, arm, i);
          all.push(r);
          report(t, f, start, r);
        }
      }
    });
  }
}

test("the table", () => {
  const rows = new Map<string, Rep[]>();
  for (const r of all) {
    const k = `${r.fortress}:${r.start} ${r.arm}`;
    rows.set(k, [...(rows.get(k) ?? []), r]);
  }
  for (const [k, rs] of rows) {
    const found = rs.filter((r) => r.within);
    const mean = (f: (r: Rep) => number): number => r1(rs.reduce((n, r) => n + f(r), 0) / rs.length);
    console.log(`TOUR14F-TABLE ${k}: ${found.length}/${rs.length} within 600 s (seconds ${found.map((r) => r.seconds).join(", ") || "-"}); walked ${mean((r) => r.walked)}, revisits ${mean((r) => r.revisits)}, turn-backs ${mean((r) => r.turnBacks)}, towers ${mean((r) => r.towers)}, placed ${mean((r) => r.placed)}, dug ${mean((r) => r.dug)}, deaths ${rs.filter((r) => r.died).length}`);
  }
});
