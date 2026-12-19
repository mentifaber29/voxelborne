// Round 24d2 (docs/phases/24d2.md) on the server: the owner's word of 2026-12-08 on mc.gatherFood (stay on land and keep off the
// sea, walk out of a desert, begun on the water make for land and hunt there), line (onLandKnobs all off: main as merged)
// against fix (all on), on three real places read offline from the runs' saved worlds:
// - LAND24D2_PART=coast (the default): 24d's drill (huntedOut24d.itest.ts) on z24a's hunting ground (fixtures/sites/24d-z24a-hunt):
//   the run's prey, the book of looked-over chunks as the run's calls left it at 222.3 min, the run's kit and 28 meals, at the
//   222.4 call's start; mc.gatherFood({ meals: 40 }) again and again for LAND24D2_SECONDS (360). The owner's word on the
//   peninsula (2026-12-08, "if he runs into water everywhere on a peninsula he should just turn back again and keep
//   searching in another direction"): the legs that turned back from the water, how near the bot came to the peninsula's south
//   tip (TIP) and how far south it went, and the chunks not looked over it reached after its first turn back. Round the box
//   z24a's sea is laid in bands west, south and east (SEA_BANDS; the test world has mountains there).
// - LAND24D2_PART=desert: z23d's desert and badlands (fixtures/sites/24d2-z23d-desert: z23d's saved world at its end, x -600 to
//   -160, z -740 to -340, y 60 to 135; the ground more than 4 under each column's top laid as stone, the terracotta of one colour,
//   the leaves of one state). In the run (15.5 min) the call's 14 legs went north-west from the green edge into the badlands,
//   583 blocks with no kill, and ended in the water. Starts taken in turn: "edge" (z23d's call, under the tree at (-312, 91, -443)),
//   "sand" (the desert some 90 west of the green, (-440, 71, -372), green ground in sight east) and "deep" ((-430, 79, -440), the
//   green behind the terracotta plateau and out of sight); the prey the world held at its end (grown ones: cows, pigs,
//   sheep and chickens on the green ground east, rabbits in the desert); the book as z23d's first call left it (BOOK23D: its
//   way out from the middle points north-west); z23d's kit at the call (stone sword and pickaxe, a
//   leather cap, 18 meals and 11 raw); mc.gatherFood({ meals: 40 }) for LAND24D2_SECONDS (180). The F3 line's biome is the test
//   world's here (a fixture lays blocks, not biomes): the drill weighs the eyes' rule (mostly barren ground in sight).
// - LAND24D2_PART=sea: z24a's sea south of the peninsula (fixtures/sites/24d2-z24a-sea: x 580 to 1020, z 440 to 915, y 30 to 110),
//   the bot set in the open water at (800, 62, 700), 84 from the peninsula's south tip and some 105 from the island south of it,
//   no land within 64; the prey z24a's world held in the box at its end (on the peninsula); the 24d kit with 10 meals
//   (LAND24D2_BOAT=on: an oak boat besides); mc.gatherFood({ meals: 40 }) for LAND24D2_SECONDS (240), the calls stopped when one
//   ends in the water (the model's turn then).
// By day (1000), mobs off, the vanilla profile, the reflexes on; LAND24D2_ARMS (default "line,fix", taken in turn each rep;
// "fix-<knob>": all on but that one), LAND24D2_REPS (6). One LAND24D2 line a rep, the sums at the end.
// LAND24D2_START: the starts' labels taken (coast: "222.4", "tip"; desert: "edge", "sand", "deep"; all by default, in turn by rep).
// LAND24D2_RUNS: several runs in one job, one test each (one server, each box laid once): a comma list of
// <part>[+boat][/<start>][x<reps>][@<seconds>], e.g. "coast/222.4x6@360,coast/tipx4@300,desertx6,seax6,sea+boatx3".
// Each box is laid once where it lies on this server's world (a kept server keeps it: looked for by a sample of its cells).
// Needs a test server: LAND24D2_PART=coast npm run test:file -- --keep src/body/onLand24d2.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { countMeals, mealValue } from "../core/meals";
import { countInventory } from "../core/worldState";
import { holdsWater } from "./breathing";
import { columnKind, huntedOutKnobs, lookedOver, onLandKnobs, setLookedOver, type ColumnKind } from "./gatherFood";
import { forgetCooking } from "./cook";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { boxInWater } from "./swim";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteLookup } from "./testing/siteFixture";

type Part = "coast" | "desert" | "sea";
/** LAND24D2_NOTES=on: every note of mc.gatherFood printed with its second (NOTE24D2 lines). */
const NOTES = (process.env.LAND24D2_NOTES ?? "off").trim().toLowerCase() === "on";
const ARMS = (process.env.LAND24D2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const SECONDS_OF: Record<Part, number> = { coast: 360, desert: 180, sea: 240 };

interface Run {
  part: Part;
  boat: boolean;
  starts: string[];
  reps: number;
  seconds: number;
}

/** The runs of this job: LAND24D2_RUNS, else the one run of LAND24D2_PART, _START, _REPS, _SECONDS and _BOAT. */
function runsOf(env: NodeJS.ProcessEnv): Run[] {
  const list = (env.LAND24D2_RUNS ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (list.length === 0) {
    const part = (env.LAND24D2_PART ?? "coast").trim() as Part;
    return [
      {
        part,
        boat: (env.LAND24D2_BOAT ?? "off").trim().toLowerCase() === "on",
        starts: (env.LAND24D2_START ?? "").split(",").map((x) => x.trim()).filter(Boolean),
        reps: Number(env.LAND24D2_REPS ?? 6),
        seconds: Number(env.LAND24D2_SECONDS ?? SECONDS_OF[part])
      }
    ];
  }
  return list.map((item) => {
    const m = /^(coast|desert|sea)(\+boat)?(?:\/([\w.]+?))?(?:x(\d+))?(?:@(\d+))?$/.exec(item);
    assert.ok(m, `LAND24D2_RUNS: ${item} is not <part>[+boat][/<start>][x<reps>][@<seconds>]`);
    const part = m[1] as Part;
    return { part, boat: !!m[2], starts: m[3] ? [m[3]] : [], reps: m[4] ? Number(m[4]) : 6, seconds: m[5] ? Number(m[5]) : SECONDS_OF[part] };
  });
}
const RUNS = runsOf(process.env);
for (const r of RUNS) assert.ok(["coast", "desert", "sea"].includes(r.part), `a part is coast, desert or sea, not ${r.part}`);

type Prey = [string, number, number, number, string?];
interface Place {
  site: string;
  starts: Array<{ label: string; x: number; y: number; z: number; yaw: number; wet?: boolean }>;
  prey: Prey[];
  kit: Array<[string, number]>;
  armour: Array<[string, string]>;
  book?: string;
}

/** 24d's: the chunks z24a's calls had looked over by 222.3 min (huntedOut24d.itest.ts BOOK), as cx: cz runs. */
const BOOK24D =
  "1:-6..-5 2:-7..-4 3:-7..-4 4:-6..-3 5:-6..-4 7:-6..-4 8:-6..-3 9:-7..-3 10:-7..-4 11:-6..-4 13:-3..-1 14:-3..0 15:-3..-1 16:-3..-1 17:-2..0 18:-3..0 19:-2..0 20:-2..2 21:-2..2 22:-1..3 23:0..3 24:0..4 25:1..4 26:1..4 27:1..4 28:2..4 29:1..3 30:0..5 31:1..6 32:3..7 33:4..7 34:5..8 35:6..9,35..37,39..41 36:6..9,33..41 37:6..9,12,33..41 38:6..13,15..18,32..41 39:6..18,32..42 40:7..20,32..43 41:7..22,32..43 42:7..16,18..23,28..30,32..44 43:7..16,18..23,28..43 44:8..14,19..43 45:8..12,22..43 46:8..12,22..43 47:8..11,22..43 48:9..15,28..33,36..42 49:10..15,27..34 50:10..15,26..34 51:10..13,26..34 52:9..13,21..34 53:8..12,20..33 54:8..11,20..33 55:8..10,19..32 56:8..10,18..21,26..32 57:8..10,17..21,27..30 58:5..13,16..20 59:3..21 60:3..21 61:3..20 62:4..5,7..17,19 63:7..14 64:8..15 65:9..15 66:12..15 67:13..14";

/**
 * z23d's book at the 15.5 min call: the chunks within LOOKED_RADIUS (32) of the bot at each leg's start of its first call (2.8 to
 * 9.9 min, 23 legs north-west from (1, -20) into the desert at (-464, -471); the trace's places), as cx: cz runs. The middle of
 * them lies at (-230, -249), so the way out from it points north-west into the badlands from the edge (the run's 14 legs).
 */
const BOOK23D =
  "-30:-30..-28 -29:-31..-28 -28:-31..-27 -27:-30..-25 -26:-30..-25 -25:-29..-23 -24:-26..-22 -23:-26..-21 -22:-24..-20 " +
  "-21:-23..-19 -20:-22..-19 -19:-22..-18 -18:-21..-18 -17:-21..-16 -16:-20..-16 -15:-18..-14 -14:-18..-13 -13:-17..-12 " +
  "-12:-15..-10 -11:-15..-10 -10:-14..-10 -9:-13..-7 -8:-12..-6 -7:-11..-6 -6:-9..-7 -3:-5..-4 -2:-6..-1 -1:-6..0 0:-5..0 " +
  "1:-5..-1";

/** z24a's prey at the run's end (24d's PREY); the sea's box holds those from z 440 on. */
const PREY24A: Prey[] = [
  ["rabbit", 621.3, 71, 331.7, "{RabbitType:1}"], ["rabbit", 609.5, 71, 330.9, "{RabbitType:3}"], ["rabbit", 623.8, 71, 328.3, "{RabbitType:3}"],
  ["rabbit", 597.8, 72, 344.3, "{RabbitType:1}"], ["rabbit", 596.8, 72, 342.7, "{RabbitType:1}"], ["rabbit", 615.5, 74, 357.6, "{RabbitType:3}"],
  ["rabbit", 621.5, 73, 372.3, "{RabbitType:3}"], ["rabbit", 688.7, 72, 368.7, "{RabbitType:1}"], ["rabbit", 637.8, 72, 397.4, "{RabbitType:3}"],
  ["rabbit", 648.3, 71, 393.7, "{RabbitType:1}"], ["rabbit", 590.3, 73, 444.7],
  ["sheep", 594.7, 74, 454.5], ["sheep", 600.2, 73, 479.3], ["sheep", 596.1, 73, 482.5], ["sheep", 603.2, 72, 485.7], ["sheep", 675.5, 90, 511.7],
  ["cow", 594.8, 74, 473.6], ["cow", 607.5, 73, 479.8], ["cow", 607.2, 72, 490.5], ["cow", 597.1, 73, 481.7], ["cow", 797.5, 74, 476.2], ["cow", 794.9, 72, 467.3],
  ["pig", 791.8, 71, 451.8], ["pig", 794.5, 72, 457.5],
  ["chicken", 697.9, 77, 499.8]
];

/** z23d's world at its end in the desert's box: the grown prey (rabbits in the desert, the rest on the green ground east). */
const PREY23D: Prey[] = [
  ["rabbit", -449.1, 83, -508.8, "{RabbitType:4}"], ["cow", -191.5, 102, -509.8], ["rabbit", -414.5, 89, -484.1, "{RabbitType:4}"], ["chicken", -258.8, 99, -486.3],
  ["rabbit", -470.5, 76, -467.5, "{RabbitType:4}"], ["cow", -172.8, 87, -473.7], ["cow", -162.8, 86, -466.2], ["cow", -170.8, 88, -479.9],
  ["rabbit", -474.5, 74, -437.9, "{RabbitType:4}"], ["pig", -207.2, 83, -442.2], ["pig", -213.8, 78, -423.2], ["cow", -177.2, 79, -419.8],
  ["cow", -184.2, 79, -416.8], ["pig", -208.8, 77, -407.8], ["pig", -213.1, 77, -416.0], ["cow", -176.5, 79, -415.9], ["cow", -171.0, 76, -400.0],
  ["chicken", -282.8, 111, -729.9], ["chicken", -302.8, 110, -708.4], ["chicken", -280.9, 122, -714.2], ["sheep", -263.5, 89, -580.2], ["pig", -263.1, 97, -565.6],
  ["pig", -286.5, 94, -552.7], ["pig", -282.3, 94, -547.8], ["sheep", -249.8, 98, -555.8], ["chicken", -248.1, 98, -545.1], ["sheep", -243.2, 101, -533.8, "{Color:15}"],
  ["chicken", -240.9, 100, -535.8], ["pig", -242.8, 99, -541.7], ["chicken", -238.7, 99, -532.3], ["sheep", -233.8, 96, -537.8], ["chicken", -302.1, 106, -512.6],
  ["rabbit", -583.4, 80, -467.6, "{RabbitType:4}"], ["rabbit", -517.5, 75, -456.4, "{RabbitType:4}"], ["rabbit", -543.5, 78, -446.6, "{RabbitType:4}"],
  ["rabbit", -530.2, 72, -429.5, "{RabbitType:4}"], ["rabbit", -554.3, 79, -401.3, "{RabbitType:4}"], ["rabbit", -512.0, 77, -398.0, "{RabbitType:4}"]
];

const IRON: Array<[string, string]> = [
  ["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]
];
const KIT24A: Array<[string, number]> = [["iron_sword", 1], ["shield", 2], ["iron_pickaxe", 2], ["water_bucket", 1], ["furnace", 1], ["coal", 22], ["crafting_table", 1], ["oak_log", 12]];

const PLACES: Record<Part, Place> = {
  coast: {
    site: "24d-z24a-hunt",
    starts: [
      { label: "222.4", x: 746.5, y: 70, z: 510.5, yaw: 90 },
      // The peninsula's south-west lobe (grass at (640, 68, 632)), the sea south, east and west of it, the land north.
      { label: "tip", x: 640.5, y: 69, z: 632.5, yaw: 0 },
      // In the sea strip west of the prey (the fix's first tip rep: in it from 150 s on, under the water, five cuts of the air
      // reflex), the bank a steep slope east: (584, 64), (585, 68), (586, 70).
      { label: "strip", x: 582.5, y: 62, z: 472.5, yaw: 90, wet: true }
    ],
    prey: PREY24A, kit: [...KIT24A, ["cooked_beef", 14], ["cooked_porkchop", 14]], armour: IRON, book: BOOK24D },
  desert: {
    site: "24d2-z23d-desert",
    starts: [
      { label: "edge", x: -311.5, y: 91, z: -442.5, yaw: 45 },
      // The desert some 90 west of the green ground (east, past a band of terracotta), and deep in it (the green behind the
      // terracotta plateau, none in sight: straight on).
      { label: "sand", x: -439.5, y: 71, z: -371.5, yaw: 90 },
      { label: "deep", x: -429.5, y: 79, z: -439.5, yaw: 90 }
    ],
    prey: PREY23D,
    book: BOOK23D,
    kit: [["stone_sword", 1], ["stone_pickaxe", 1], ["wooden_pickaxe", 1], ["furnace", 1], ["smoker", 1], ["crafting_table", 1], ["oak_log", 14], ["dirt", 11], ["cobblestone", 2], ["cooked_mutton", 13], ["cooked_beef", 5], ["beef", 4], ["porkchop", 7]],
    armour: [["armor.head", "leather_helmet"]]
  },
  sea: {
    site: "24d2-z24a-sea",
    starts: [{ label: "sea", x: 800.5, y: 62.2, z: 700.5, yaw: 0 }],
    prey: PREY24A.filter(([, , , z]) => z >= 440),
    kit: [...KIT24A, ["cooked_beef", 10]],
    armour: IRON
  }
};

/** A run's place: its part's, the starts it names (all by default, in turn by rep), a boat besides with +boat. */
function placeOf(run: Run): Place {
  const p = PLACES[run.part];
  const starts = run.starts.length > 0 ? p.starts.filter((st) => run.starts.includes(st.label)) : p.starts;
  assert.ok(starts.length > 0, `no start ${run.starts.join(", ")} among ${p.starts.map((st) => st.label).join(", ")}`);
  return { ...p, starts, kit: run.boat ? [...p.kit, ["oak_boat", 1]] : p.kit };
}
for (const r of RUNS) placeOf(r);
/** The coast: the south tip of z24a's peninsula (the fixture's top map: rock and grass round (640, 645), the sea round it). */
const TIP = { x: 640, z: 645 };
let arena: Arena;
let deaths = 0;
// The run under way: its part, place, box (set by useRun at each test's start).
let PART: Part = RUNS[0].part;
let P: Place = placeOf(RUNS[0]);
let SITE = readSite(P.site);
let K = SITE.kept;
let AREA = "";
let forceloaded: typeof K | null = null;
const areaOf = (k: typeof K): string => `x=${k.x0 - 8},y=${k.y0 - 40},z=${k.z0 - 8},dx=${k.x1 - k.x0 + 16},dy=${k.y1 - k.y0 + 80},dz=${k.z1 - k.z0 + 16}`;
AREA = areaOf(K);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const say = (data: Record<string, unknown>): void => console.log(`LAND24D2 ${JSON.stringify(data)}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

function bookKeys(book: string): string[] {
  const out: string[] = [];
  for (const part of book.split(" ")) {
    const [cx, runs] = part.split(":");
    for (const run of runs.split(",")) {
      const [a, b] = run.split("..").map(Number);
      for (let cz = a; cz <= (b ?? a); cz++) out.push(`${cx},${cz}`);
    }
  }
  return out;
}

const setAll = (on: boolean): void => {
  for (const k of Object.keys(onLandKnobs) as Array<keyof typeof onLandKnobs>) onLandKnobs[k] = on;
};

before(async () => {
  arena = await openArena("Land24d2Bot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  setPerception(arena.bot, VANILLA);
  for (const k of Object.keys(huntedOutKnobs) as Array<keyof typeof huntedOutKnobs>) huntedOutKnobs[k] = true;
  arena.body.reflexes.start();
});

after(async () => {
  setAll(true);
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  // The box stays laid in the kept server's world; its chunks are let go (the next session forceloads them again).
  await forceload("remove").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The chunks of the box, forceloaded in pieces of at most 256 (laySite's own forceload of the whole box is refused). */
async function forceload(how: "add" | "remove" = "add"): Promise<void> {
  const cz0 = Math.floor(K.z0 / 16);
  const cz1 = Math.floor(K.z1 / 16);
  const width = Math.floor(K.x1 / 16) - Math.floor(K.x0 / 16) + 1;
  const step = Math.max(1, Math.floor(256 / width));
  for (let cz = cz0; cz <= cz1; cz += step) await ow(`forceload ${how} ${K.x0} ${cz * 16} ${K.x1} ${Math.min(cz + step - 1, cz1) * 16 + 15}`);
}

/** Whether the box is laid already (a kept server): a sample of its cells round the first start as the client sees them. */
function siteLaid(look: ReturnType<typeof siteLookup>): { laid: boolean; matched: number; of: number } {
  const bot = arena.bot;
  const at = P.starts[0];
  let matched = 0;
  let of = 0;
  for (let i = 0; of < 80 && i < 6000; i++) {
    const x = Math.floor(at.x + (Math.random() - 0.5) * 160);
    const z = Math.floor(at.z + (Math.random() - 0.5) * 160);
    const y = Math.max(K.y0, Math.floor(at.y) - 30) + Math.floor(Math.random() * 50);
    const want = look(new Vec3(x, y, z));
    const seen = bot.blockAt(new Vec3(x, y, z));
    if (!want || !seen) continue;
    if (want.name === "air" && seen.name === "air") continue;
    of += 1;
    if (want.name === seen.name) matched += 1;
  }
  return { laid: of > 0 && matched / of >= 0.9, matched, of };
}

/**
 * The coast's sea round its box. z24a's world (read offline) has the sea west of x 576 from z 448 on, south of z 703 and east of
 * x 911; the test server's own world there has mountains, and the first line rep from 222.4 swam the strip west of the prey and
 * walked on 250 blocks over them. Laid once a server as z24a's sea: water from 51 to 62 over sand at 50, air over it to 200, in
 * bands 80 wide (the look round's 72 and more).
 */
const SEA_BANDS = [
  { x0: 496, x1: 575, z0: 448, z1: 783 },
  { x0: 576, x1: 991, z0: 704, z1: 783 },
  { x0: 912, x1: 991, z0: 352, z1: 703 }
];

async function seaRound(): Promise<void> {
  const t0 = Date.now();
  let laidBands = 0;
  for (const b of SEA_BANDS) {
    const cx0 = Math.floor(b.x0 / 16);
    const cx1 = Math.floor(b.x1 / 16);
    const cz0 = Math.floor(b.z0 / 16);
    const cz1 = Math.floor(b.z1 / 16);
    const step = Math.max(1, Math.floor(256 / (cx1 - cx0 + 1)));
    const load = async (how: "add" | "remove"): Promise<void> => {
      for (let cz = cz0; cz <= cz1; cz += step) await ow(`forceload ${how} ${b.x0} ${cz * 16} ${b.x1} ${Math.min(cz + step - 1, cz1) * 16 + 15}`);
    };
    await load("add");
    try {
      const mx = Math.floor((b.x0 + b.x1) / 2);
      const mz = Math.floor((b.z0 + b.z1) / 2);
      const is = async (y: number, name: string): Promise<boolean> => /passed/i.test(await ow(`execute if block ${mx} ${y} ${mz} minecraft:${name}`).catch(() => ""));
      if ((await is(62, "water")) && (await is(63, "air")) && (await is(50, "sand"))) continue;
      laidBands += 1;
      for (let x = b.x0; x <= b.x1; x++) {
        await ow(`fill ${x} 131 ${b.z0} ${x} 200 ${b.z1} minecraft:air`);
        await ow(`fill ${x} 63 ${b.z0} ${x} 130 ${b.z1} minecraft:air`);
        await ow(`fill ${x} 51 ${b.z0} ${x} 62 ${b.z1} minecraft:water`);
        await ow(`fill ${x} 50 ${b.z0} ${x} 50 ${b.z1} minecraft:sand`);
      }
    } finally {
      await load("remove").catch(() => undefined);
    }
  }
  say({ seaRound: { laidBands, seconds: r1((Date.now() - t0) / 1000) } });
}

/** The boxes laid and cleared over in this job (by site). */
const ready = new Set<string>();

/** The run's part, place and box; the box of the run before let go (its chunks no longer forceloaded). */
async function useRun(run: Run): Promise<void> {
  PART = run.part;
  P = placeOf(run);
  SITE = readSite(P.site);
  if (forceloaded && (forceloaded.x0 !== SITE.kept.x0 || forceloaded.z0 !== SITE.kept.z0)) {
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    await forceload("remove").catch(() => undefined);
    forceloaded = null;
  }
  K = SITE.kept;
  AREA = areaOf(K);
}

async function placeBack(): Promise<void> {
  const bot = arena.bot;
  if (!forceloaded) {
    await forceload();
    forceloaded = K;
  }
  if (!ready.has(P.site)) {
    const at = P.starts[0];
    await arena.cmd("effect give {bot} minecraft:slow_falling 900 0 true");
    await ow(`tp {bot} ${at.x} ${K.y1 + 6} ${at.z} 0 0`);
    await eventually(() => bot.blockAt(new Vec3(at.x + 60, 60, at.z + 60)) !== null && bot.blockAt(new Vec3(at.x - 60, 60, at.z - 60)) !== null, "the box seen", 120000);
    await sleep(3000);
    const look = siteLookup(SITE);
    const was = siteLaid(look);
    say({ siteLaid: was });
    if (!was.laid) {
      const t0 = Date.now();
      const commands = await laySite(ow, SITE);
      say({ laidSite: { commands, seconds: r1((Date.now() - t0) / 1000) } });
      await sleep(5000);
    }
    // The test world's own ground over the box's top cleared: the run's sky over the place.
    for (let x = K.x0; x <= K.x1; x++) {
      await ow(`fill ${x} ${K.y1 + 1} ${K.z0} ${x} ${K.y1 + 64} ${K.z1} minecraft:air`);
      await ow(`fill ${x} ${K.y1 + 65} ${K.z0} ${x} ${K.y1 + 128} ${K.z1} minecraft:air`);
    }
    if (PART === "coast") await seaRound();
    await sleep(3000);
    ready.add(P.site);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  await ow(`kill @e[type=minecraft:item,${AREA}]`);
  // The rep before's loads forgotten (the body's book of its furnaces, cook.ts): the desert's reps walked back 74 to 231 blocks
  // to the rep before's furnace at their start (backToLoad), the whole of a 150 s rep in one.
  forgetCooking(bot);
  // The rep before's blocks taken away (a furnace with its load, a table, a step): each rep finds the place as laid.
  for (const b of placedBlocks(bot)) if (/overworld/.test(b.dimension)) await ow(`setblock ${b.x} ${b.y} ${b.z} minecraft:air`).catch(() => undefined);
  placedBlocks(bot).length = 0;
}

async function kitUp(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item] of P.armour) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  for (const [item, n] of P.kit) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const lastItem = P.kit[P.kit.length - 1][0];
  await eventually(() => bot.inventory.items().some((i) => i.name === lastItem), "the kit", 8000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 8000).catch(() => undefined);
}

async function placeAt(at: { x: number; y: number; z: number; yaw: number; wet?: boolean }): Promise<void> {
  const bot = arena.bot;
  for (let attempt = 0; ; attempt++) {
    await ow(`tp {bot} ${at.x.toFixed(2)} ${at.y.toFixed(2)} ${at.z.toFixed(2)} ${at.yaw} 0`);
    // In the water the body floats: the place by x and z.
    const there = await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.5 && Math.abs(bot.entity.position.z - at.z) < 0.5 && (PART === "sea" || at.wet === true || Math.abs(bot.entity.position.y - at.y) < 0.6), "at the start", 5000).then(() => true, () => false);
    if (there) return;
    if (attempt >= 3) throw new Error(`not at the start: at ${bot.entity.position}`);
    await sleep(500);
  }
}

async function preyLeft(): Promise<number> {
  const out = await ow(`execute if entity @e[tag=land24d2,${AREA}]`).catch(() => "");
  const m = /count:\s*(\d+)/i.exec(out);
  return m ? Number(m[1]) : 0;
}

function setArm(arm: string): void {
  setAll(arm !== "line");
  const m = /^fix-(\w+)$/.exec(arm);
  if (m) {
    assert.ok(m[1] in onLandKnobs, `no knob ${m[1]}`);
    onLandKnobs[m[1] as keyof typeof onLandKnobs] = false;
  }
}

/** The kind of the ground under the feet (the first block under them that is not air or a plant passed through). */
function groundKind(): ColumnKind | null {
  const bot = arena.bot;
  const p = bot.entity.position;
  for (let dy = 0; dy <= 3; dy++) {
    const b = bot.blockAt(new Vec3(Math.floor(p.x), Math.floor(p.y - 0.01) - dy, Math.floor(p.z)));
    if (!b) return null;
    if (b.name === "air" || b.name === "cave_air") continue;
    return columnKind(b.name);
  }
  return null;
}

/** The kind of the ground a leg's end stands on (the block under it). */
function endKind(to: { x: number; y?: number; z: number }): ColumnKind | null {
  const bot = arena.bot;
  if (to.y === undefined) return null;
  const b = bot.blockAt(new Vec3(Math.floor(to.x), Math.floor(to.y) - 1, Math.floor(to.z)));
  return b ? columnKind(b.name) : null;
}

/** The first second after which the bot keeps off barren ground for 20 s, once it stood on it (0: never on it). */
function leftSandAt(series: Array<[number, ColumnKind | null]>): number | null {
  if (!series.some(([, k]) => k === "barren")) return 0;
  for (let i = 0; i < series.length; i++) {
    const [t, k] = series[i];
    if (k === "barren" || k === null) continue;
    if (!series.slice(0, i).some(([, kk]) => kk === "barren")) continue;
    const window = series.filter(([tt]) => tt >= t && tt <= t + 20);
    if (window.length >= 15 && !window.some(([, kk]) => kk === "barren")) return t;
  }
  return null;
}

const foodOf = (inv: Record<string, number>): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [name, n] of Object.entries(inv)) if (mealValue(name) > 0 || /^(beef|porkchop|mutton|chicken|rabbit|cod|salmon|potato)$/.test(name)) out[name] = n;
  return out;
};
const RAW = /^(beef|porkchop|mutton|chicken|rabbit)$/;

for (const run of RUNS) {
  const REPS = run.reps;
  const SECONDS = run.seconds;
  const label = `${run.part}${run.boat ? "+boat" : ""}${run.starts.length > 0 ? `/${run.starts.join(",")}` : ""}`;
  test(`24d2 ${label}: mc.gatherFood toward 40, ${ARMS.join(" against ")} (${REPS} reps of ${SECONDS} s each)`, { timeout: REPS * ARMS.length * (SECONDS + 240) * 1000 + 1_500_000 }, async () => {
  await useRun(run);
  const bot = arena.bot;
  const failed: string[] = [];
  const sums: Record<string, Record<string, number>> = {};
  for (let rep = 1; rep <= REPS; rep++) {
    const start = P.starts[(rep - 1) % P.starts.length];
    for (const arm of ARMS) {
      setArm(arm);
      await quiet();
      await placeBack();
      await kitUp();
      await arena.cmd("time set 1000");
      await placeAt(start);
      for (const [kind, x, y, z, nbt] of P.prey) {
        const tags = `Tags:["land24d2"],PersistenceRequired:1b`;
        const data = nbt ? nbt.replace(/^\{/, `{${tags},`) : `{${tags}}`;
        await ow(`summon minecraft:${kind} ${x} ${y} ${z} ${data}`);
      }
      const summoned = await preyLeft();
      lookedOver(bot, true);
      if (P.book) setLookedOver(bot, bookKeys(P.book));
      await arena.cmd("effect clear {bot} minecraft:slow_falling");
      await sleep(PART === "sea" || start.wet === true ? 300 : 1500);
      arena.body.reflexes.start();
      const deathsBefore = deaths;
      const inv0 = countInventory(bot.inventory.slots);
      const meals0 = countMeals(inv0);
      const t0 = Date.now();
      const s = (): number => r1((Date.now() - t0) / 1000);
      let lastFood = bot.food;
      let lastInv = foodOf(inv0);
      let eaten = 0;
      let walked = 0;
      let lastPos = bot.entity.position.clone();
      let inWaterMs = 0;
      let underMs = 0;
      let barrenMs = 0;
      let minY = Infinity;
      let leftBox: number | null = null;
      let landAt: number | null = null;
      let maxZ = -Infinity;
      let tipNear = Infinity;
      const drowned = new Set<number>();
      let last = Date.now();
      const track: Array<[number, number, number, number]> = [];
      const ground: Array<[number, ColumnKind | null]> = [];
      let nextTrack = 0;
      let nextGround = 0;
      const sampler = setInterval(() => {
        const now = Date.now();
        const dt = now - last;
        last = now;
        if (!bot.entity) return;
        const p = bot.entity.position;
        walked += Math.hypot(p.x - lastPos.x, p.z - lastPos.z);
        lastPos = p.clone();
        if (p.y < minY) minY = p.y;
        if (p.z > maxZ) maxZ = p.z;
        tipNear = Math.min(tipNear, Math.hypot(p.x - TIP.x, p.z - TIP.z));
        const wet = boxInWater((q) => bot.blockAt(q), p);
        if (wet) inWaterMs += dt;
        if (landAt === null && !wet && bot.entity.onGround) landAt = s();
        if (holdsWater(bot.blockAt(new Vec3(Math.floor(p.x), Math.floor(p.y + 1.62), Math.floor(p.z))))) underMs += dt;
        if (leftBox === null && (p.x < K.x0 || p.x > K.x1 + 1 || p.z < K.z0 || p.z > K.z1 + 1)) leftBox = s();
        if (PART === "desert") {
          const kind = bot.entity.onGround ? groundKind() : null;
          if (kind === "barren") barrenMs += dt;
          if (now - t0 >= nextGround) {
            nextGround += 1000;
            ground.push([Math.round((now - t0) / 1000), kind]);
          }
        }
        for (const e of Object.values(bot.entities)) if (e.name === "drowned" && e.position && e.position.distanceTo(p) <= 16) drowned.add(e.id);
        if (now - t0 >= nextTrack) {
          nextTrack += 10_000;
          track.push([Math.round((now - t0) / 1000), Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)]);
        }
        const inv = foodOf(countInventory(bot.inventory.slots));
        if (bot.food > lastFood) for (const [name, n] of Object.entries(lastInv)) if ((inv[name] ?? 0) < n) eaten += mealValue(name, n - (inv[name] ?? 0));
        lastFood = bot.food;
        lastInv = inv;
      }, 100);
      const notes = { legs: 0, failedLegs: 0, overSea: 0, seaSeen: 0, shut: 0, desert: 0, barrenShut: 0, endsBarren: 0, endsGreen: 0, far: 0, turnBacks: 0 };
      let firstTurn: { s: number; at: [number, number]; book: number } | null = null;
      const lands: unknown[] = [];
      const onNote = (data: Record<string, unknown>): void => {
        if (NOTES) console.log(`NOTE24D2 ${s()} @${bot.entity.position.floored().toArray().join(",")} ${JSON.stringify(data).slice(0, 400)}`);
        if ("far" in data) notes.far += 1;
        if ("leg" in data && "failed" in data && !("to" in data)) notes.failedLegs += 1;
        else if ("leg" in data) {
          notes.legs += 1;
          const kind = endKind(data.to as { x: number; y?: number; z: number });
          if (kind === "barren") notes.endsBarren += 1;
          if (kind === "green") notes.endsGreen += 1;
        }
        if ("heading" in data) {
          if (data.sea) notes.seaSeen += 1;
          if (data.overSea) notes.overSea += 1;
          if (data.shut) notes.shut += 1;
          if (data.desert) notes.desert += 1;
          if (data.barrenShut) notes.barrenShut += 1;
          if (data.turnBack) {
            notes.turnBacks += 1;
            if (!firstTurn) firstTurn = { s: s(), at: [Math.round(bot.entity.position.x), Math.round(bot.entity.position.z)], book: lookedOver(bot).length };
          }
        }
        if ("landFar" in data) lands.push(data.landFar);
      };
      bot.on("gather_food" as never, onNote as never);
      const cursor = arena.body.events.cursor();
      const calls: Array<Record<string, unknown>> = [];
      let targetAt: number | null = null;
      const killed: Record<string, number> = {};
      try {
        while (Date.now() - t0 < SECONDS * 1000) {
          const rem = Math.max(30, Math.round(SECONDS - (Date.now() - t0) / 1000));
          const r = await arena.body.runProgram(`return await mc.gatherFood({ meals: 40, maxSeconds: ${rem} });`, { timeoutMs: (rem + 180) * 1000 });
          const v = (r.value ?? {}) as { killed?: Record<string, number>; legs?: number; areas?: number; stoppedBecause?: string; next?: string };
          for (const [k, n] of Object.entries(v.killed ?? {})) killed[k] = (killed[k] ?? 0) + n;
          calls.push({ s: s(), status: r.status, ...(v.stoppedBecause ? { stopped: String(v.stoppedBecause).slice(0, 110) } : {}), ...(r.error ? { error: String(r.error.message ?? r.error).slice(0, 90) } : {}), legs: v.legs, areas: v.areas });
          if (r.status !== "ok") await sleep(1000);
          if (deaths !== deathsBefore) break;
          if (v.stoppedBecause === "target") {
            targetAt = s();
            break;
          }
          // The sea: a call that ends in the water hands the turn to the model (the drill's measure ends there).
          if (PART === "sea" && String(v.stoppedBecause ?? "").startsWith("in the water")) break;
        }
      } finally {
        clearInterval(sampler);
        bot.removeListener("gather_food" as never, onNote as never);
      }
      const inv1 = countInventory(bot.inventory.slots);
      const meals1 = countMeals(inv1);
      const raw = Object.entries(inv1).filter(([n]) => RAW.test(n)).reduce((n, [, c]) => n + c, 0);
      const reflexes = arena.body.events.since(cursor).filter((e) => e.type === "reflex") as Array<{ t: number; name: string; detail: string }>;
      const surfaceCuts = reflexes.filter((e) => e.name === "surface").length;
      const left = await preyLeft();
      const line = {
        part: PART,
        ...(run.boat ? { boat: true } : {}),
        arm,
        rep,
        start: start.label,
        seconds: s(),
        meals: [r1(meals0), r1(meals1)],
        net: r1(meals1 - meals0),
        targetAt,
        raw,
        eaten: r1(eaten),
        killed,
        prey: [summoned, left],
        surfaceCuts,
        inWater: r1(inWaterMs / 1000),
        underWater: r1(underMs / 1000),
        walked: Math.round(walked),
        legs: notes.legs,
        failedLegs: notes.failedLegs,
        overSea: notes.overSea,
        seaSeen: notes.seaSeen,
        shut: notes.shut,
        far: notes.far,
        ...(PART === "coast" ? { turnBacks: notes.turnBacks, firstTurn, freshAfterTurn: firstTurn ? lookedOver(bot).length - (firstTurn as { book: number }).book : null, maxZ: r1(maxZ), tipNear: r1(tipNear) } : {}),
        ...(PART === "desert" ? { onBarren: r1(barrenMs / 1000), leftSandAt: leftSandAt(ground), endsBarren: notes.endsBarren, endsGreen: notes.endsGreen, desertLegs: notes.desert, barrenShut: notes.barrenShut } : {}),
        ...(PART === "sea" ? { landAt, drowned: drowned.size, lands } : {}),
        minY: r1(minY),
        leftBox,
        died: deaths > deathsBefore,
        calls: calls.slice(0, 14),
        reflexes: reflexes.slice(0, 12).map((e) => ({ s: r1((e.t - t0) / 1000), name: e.name, detail: String(e.detail).slice(0, 60) })),
        at: { x: r1(bot.entity.position.x), y: r1(bot.entity.position.y), z: r1(bot.entity.position.z) },
        track
      };
      say(line);
      const sum = (sums[`${arm}${P.starts.length > 1 ? `@${start.label}` : ""}`] ??= { reps: 0, net: 0, raw: 0, eaten: 0, kills: 0, surfaceCuts: 0, inWater: 0, underWater: 0, walked: 0, legs: 0, overSea: 0, deaths: 0, target: 0 });
      sum.reps += 1;
      sum.net += line.net;
      sum.raw += raw;
      sum.eaten += line.eaten;
      sum.kills += Object.values(killed).reduce((a, b) => a + b, 0);
      sum.surfaceCuts += surfaceCuts;
      sum.inWater += line.inWater;
      sum.underWater += line.underWater;
      sum.walked += line.walked;
      sum.legs += line.legs;
      sum.overSea += line.overSea;
      sum.deaths += line.died ? 1 : 0;
      sum.target += targetAt !== null ? 1 : 0;
      if (arm === "fix" && line.died) failed.push(`rep ${rep}: a death`);
      await quiet();
    }
  }
  say({ run: label, sums });
  assert.deepEqual(failed, []);
  });
}
