// Round 24b on the server (docs/phases/24b.md): z24c's death (snap-0fa94fb2, 107.8 min, the Nether, seed -3039894324112734241,
// "burned to death"; a golden helmet, iron chest and legs, diamond boots, a shield in the off hand, a diamond sword, 56 cobbled
// deepslate). mc.findFortress bridged west over the lava sea from (-63, 34, 197); a ghast's fireball 57 off cut the bridge 7 out
// (one block wide, its top at y 34, the lava's at 31.9) and was hit back. The model's next mc.findFortress went on west, a lava gap
// of 15 to the far shore: its goTo stood the bot on the bridge's end for the way round's search (lavaBridge.ts wayRound, 4 s,
// "searched 4001 ms"). At 0.7 s into it the ghast's next fireball was seen 50 off, the reflexes cut the program for ghast_away,
// and the search read no abort: the program held on to the executor's unwind grace (3 s), ghast_away waited for it to let go, the
// burst came 2.2 s on and threw the bot off the bridge into the lava sea, and the escape's nearest edge (4.4 across) was too far.
// The place: the fixture 24b-z24c-bridge (a copy of the run's Nether region file, read offline), laid where it lies in the test
// server's Nether before every rep (the bursts and the escape's blocks change it).
//
// The case (GHAST24B names them, a comma list; GHAST24B_REPS the reps, default 4):
//   search   the run's: the bot walked from the shore's end (-62.5, 34, 197.5) to the bridge's end (-69.5, 34, 197.5) (its trail
//            the bridge), turned to the ghast, the run's kit, health 20; a ghast (still, no AI, silent) at the run's place
//            (-33.6, 50.4, 226), 48 off; the model's turn as a program standing (mc.wait); the drill fires the ghast's fireball
//            at the bot (its shot's sound first, at the ghast) and, as the run's model did, queues its next program at once:
//            mc.goTo west over the gap of 15 to a block in the lava sea past it (ISLAND: no way round on land, as the run's
//            goal had none), which starts at the reaction's end; the ghast's
//            second fireball 0.7 s into that program (3 s after the first at least), in the way round's search.
//            Measured: each shot's answer (the reaction begun after its fireball came, before its burst) and how long after,
//            the walk's end (status, when after the second fireball), the search's words, the fireballs' hits, the falls into the
//            lava, the ticks in the lava, the escape's words, the deaths, the lowest health.
//   level    z24e's half (the coordinator's second case): the ghast's eyes level with the bot's over the lava sea, 35 off, firing 4
//            times 3 s apart at the bot on the bridge's end while the model's walk (its way round's search) is run again as it ends.
//   below    the same with the ghast in the lava sea, its eyes 4.5 under the lava's top as z24e's were: its fireballs flew in the
//            lava (out of sight) until some 13 from the bot.
//   sky      the drill's own check: what of the test world lies over the box, and the box's lava over the sea at the lay and 16 s on.
//   trail    24b3 (docs/phases/24b3.md): `search` with the run's way onto the bridge's end: the bot set where z24c's stood 6 s
//            before its bridge, on the basalt isle's cobblestone at (-63.5, 33, 194.5), and walked to the bridge's end by
//            (-63, 33, 195), the bridge's shore end (-63, 34, 197) and the bridge (its trail: the way back to a stand whose push is
//            clear, (-63, 33, 195), 9 back). The rest as `search`: the walk begins its way round's search 2 s after the first fireball,
//            the second comes 0.7 s into it.
//   firing   24b3: `trail` with the run's ghast firing on as z24c's did (every 3 s): after the first shot (the model's turn
//            standing) REPEAT_SHOTS more, SHOT_EVERY_MS apart, the first of them 0.7 s into the model's walk, and the walk run
//            again at once each time it ends (the run's models: the next program as the reaction ends).
// GHAST24B_ARM "line" or "fix" (default fix): lavaBridge.ts searchAbortKnobs.abort off (the line: the search runs its time out
// under the cut) or on. 24b3: GHAST24B_KNOB=back: the arm sets lavaBridge.ts ghastSearchKnobs.back instead (off: the way round
// searched where the bot stands; on: back along the trail first), searchAbortKnobs.abort on in both. GHAST24B_ASSERT=1 asserts alive
// and no fall into the lava (the fix's). GHAST24B_PATH=1 adds each
// fireball's synced places; GHAST24B_PROBE=1 (the repeat cases) what the sight makes of each fireball every 50 ms.
// 24b3: every case also counts the stands after the model's walk begins: the bot on the ground, still (under 0.02 a tick across),
// where the push of a burst from the ghast's eyes through it carries it over a deadly edge (fightEdge.ts pushCarriesOver), each
// stretch of 0.25 s or more with what ran (the walk's program or a reaction).
// Run (one server-test job, a test server of its own):
//   GHAST24B_ARM=line GHAST24B_REPS=8 npm run test:file -- --keep src/body/ghastSearch24b.itest.ts
//
// Round 24b4 (docs/phases/24b4.md; 24b3's open point 1): GHAST24B_KNOB=end: the arm sets lavaBridge.ts ghastEndKnobs (24b3's
// back and 24b's abort on in all): "line" both off (24b3 as merged: from the stand gone back to, the walk on by its own plan),
// "end" only `end` (the walk that went back ends there with the bridge's refusal), "fix" both (and the walks of the model's next
// programs that begin there, the fire on). GHAST24B_THINK_MS (default 0, 24b3's drill): `firing`'s walk is run again this long
// after it ended (the model's call; z24c's next program came 1.4 to 8.8 s after one ended, p10 to p90, median 3.3), and never
// sooner than WALK_GAP_MS after the last one began. 24b4 also reads, each case: every walk's end (its status, the error's words,
// where the bot stood), the first end's lines as the model reads them (brain/render.ts), each shot met where (walking, at a stand
// whose push is deadly, at a clear one, between programs) and answered how (the hit back at a deadly stand), and the seconds
// stood between programs (at the stand the walk ended at).
//   GHAST24B=firing GHAST24B_KNOB=end GHAST24B_ARM=fix GHAST24B_THINK_MS=3000 GHAST24B_REPS=8 npm run test:file -- --keep src/body/ghastSearch24b.itest.ts
//
// Round 24b2 (docs/phases/24b2.md; z24e's death): GHAST24B2_ARMS, a comma list of 24b2's arms each rep runs in turn (default fix;
// 24b's GHAST24B_ARM stays fix):
//   line   24b2's knobs off: a ghast's shot heard through the lava only turned to (ghastDodge.ts lavaShotKnobs off), 12b's wait
//          stands where it is (ghastAway.ts rimWaitKnobs off);
//   lava   part 1 alone (lavaShotKnobs on, rimWaitKnobs off); nolee: part 1 without its lee stand (lavaShotKnobs.lee off);
//   rim    part 2 alone (rimWaitKnobs on, lavaShotKnobs off); fix: both on, as shipped.
// Its cases on z24e's place (the fixture 24b2-z24e-rim, a copy of the run's Nether region file read offline, the death's fires on
// the shelf taken out), laid where it lies with a lid of netherrack over its box, as 24b's:
//   rim      the bot on the basalt shelf's south rim (-1075.7, 32, -348.8: where the run's fourth hit found it), the run's kit,
//            health 20; a ghast over the lake fires once at it while a program stands (the run's 8108: a fireball seen, the hit
//            back); then the ghast in the lake (its feet at (-1045.1, 24.8, -367.4), its eyes 4.5 under the lava's top, the run's
//            at the second hit) and the model's mc.wait(8000) (the run's 8110.26), run again as it ends; the ghast fires RIM_SHOTS
//            times RIM_EVERY_MS apart, its fireballs inside the lava until some 6 from the bot. Measured: each shot's answer and
//            hits, 12b's wait's notes (its steps off the rim and where to), the reactions' ends, the bot at each burst, the falls
//            into the lava, the deaths.
//   shelf    the same from the run's stand of the wait (-1073.5, 32, -352.3, beside a pillar of basalt: its push reads clear).
//   rimsky   the drill's own check of the place: what of the test world lies over its box, the box's lava over the lake at the
//            lay and 16 s on.
// Run (one server-test job each):
//   GHAST24B=below GHAST24B2_ARMS=line,lava GHAST24B_REPS=8 npm run test:file -- --keep src/body/ghastSearch24b.itest.ts
//   GHAST24B=rim GHAST24B2_ARMS=line,rim,fix GHAST24B_REPS=8 npm run test:file -- --keep src/body/ghastSearch24b.itest.ts
//   GHAST24B=shelf GHAST24B2_ARMS=line,fix GHAST24B_REPS=8 npm run test:file -- --keep src/body/ghastSearch24b.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { DAMAGE_TYPES } from "../eval/hits";
import { recordFalls, type FallRecord } from "./fallLog";
import { airTrailOf } from "./airPocket";
import { pushCarriesOver } from "./fightEdge";
import { rimWaitKnobs } from "./ghastAway";
import { lavaShotKnobs } from "./ghastDodge";
import { forgetLavaBridgePause, ghastEndKnobs, ghastSearchKnobs, searchAbortKnobs } from "./lavaBridge";
import { renderProgramResult } from "../brain/render";
import type { ProgramResult } from "./body";
import { inLavaNow } from "./lavaEscape";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetShotsHeard, projectileInView } from "./shotSight";
import { bodyLook, eyePosition, inFrustum, lineOfSight } from "./sight";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.GHAST24B ?? "search").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.GHAST24B_REPS ?? 4);
const ARM = (process.env.GHAST24B_ARM ?? "fix").trim().toLowerCase();
/** 24b3: which knob the arm sets: "abort" (24b's, default) or "back" (24b3's walk back along the trail); 24b4: "end" (ghastEndKnobs). */
const KNOB = (process.env.GHAST24B_KNOB ?? "abort").trim().toLowerCase();
/** 24b4: `firing`'s walk run again this long after it ended (the model's call); default 0 (24b3's drill: at once). */
const THINK_MS = Number(process.env.GHAST24B_THINK_MS ?? 0);
/** 24b4: a walk run again never sooner than this after the last one began (a walk that ends at once is not run again in a spin). */
const WALK_GAP_MS = 250;
const CHECK = process.env.GHAST24B_ASSERT === "1";
const PATH = process.env.GHAST24B_PATH === "1";
/** 24b: every 50 ms what the bot's sight makes of each fireball (in the view, the frustum, the line of sight), its look and the program's state. */
const PROBE = process.env.GHAST24B_PROBE === "1";
const TAG = "ghast24b";
/** 24b2: its knobs by arm (GHAST24B2_ARMS; the header). */
const ARMS_24B2: Readonly<Record<string, { count: boolean; lee: boolean; step: boolean }>> = {
  line: { count: false, lee: false, step: false },
  lava: { count: true, lee: true, step: false },
  nolee: { count: true, lee: false, step: false },
  rim: { count: false, lee: false, step: true },
  fix: { count: true, lee: true, step: true }
};
const ARMS2_ASKED = (process.env.GHAST24B2_ARMS ?? "fix").split(",").map((s) => s.trim().toLowerCase()).filter((s) => s in ARMS_24B2);
const ARMS2 = ARMS2_ASKED.length > 0 ? ARMS2_ASKED : ["fix"];
/** 24b2: the arm of the rep under way (its MEASURE line's). */
let arm2 = "fix";
function setArm24b2(name: string): void {
  const a = ARMS_24B2[name] ?? ARMS_24B2.fix;
  lavaShotKnobs.count = a.count;
  lavaShotKnobs.lee = a.lee;
  rimWaitKnobs.step = a.step;
  arm2 = name;
}

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const falls: FallRecord[] = [];
let deaths = 0;

const SITE = readSite("24b-z24c-bridge");
const K = SITE.kept;
const BOX = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 10},dz=${K.z1 - K.z0}`;
/** The bridge's shore end (its cobblestone at (-63, 33, 197)), its far end (the seventh block, cobbled deepslate at (-70, 33, 197)). */
const SHORE = { x: -62.5, y: 34, z: 197.5 };
/** 24b3: where z24c's bot stood at 6451.9 s, before its bridge: the basalt isle's cobblestone at (-64, 32, 194). */
const ISLE = { x: -63.5, y: 33, z: 194.5 };
const END = { x: -70, y: 34, z: 197 };
/** The ghast's place in the run (its feet), its eyes over them; the far shore west over the gap of 15 (its soul soil at (-86, 33, 197)). */
const GHAST_AT = { x: -33.6, y: 50.4, z: 226 };
const GHAST_EYE = 2.6;
const FAR = { x: -86, y: 34, z: 197 };
/**
 * The walk's goal: one block of netherrack 5 out in the lava sea (its top at y 34, 11 past the far shore, 5 from the nearest
 * land), so that the gap on the straight way west is the run's (15, the far shore's soul soil) and its way round has no way on
 * land, as the run's had none ("the way round none found; searched 4001 ms"): the search runs its time out whatever the test
 * world round the laid box is (to the far shore itself the test world's ground gave a way round in 128 ms, the first probe).
 */
const ISLAND = { x: -75, y: 34, z: 200 };
/** The run: the second fireball seen 0.7 s into the model's next program, 3.0 s after the first was heard. */
const INTO_WALK_MS = 700;
const SHOT_APART_MS = 3000;
/** After the second fireball the rep watches this long (its burst, a fall, the escape's 8 s). */
const AFTER_MS = 14000;
/**
 * 24b, z24e's half (the coordinator's second case: snap-0fa94fb2, 135.5 min, burned to death at a soul sand valley's lava lake,
 * a ghast firing every 3 s from 30 to 40 off, its feet at y 24.8 to 28 in the lake, its eyes 1.3 to 4.5 under the lava's top):
 * the ghast fires REPEAT_SHOTS times SHOT_EVERY_MS apart at the bot on the bridge's end while the model's walk (its way round's
 * search) is run again each time it ends. `level`: the ghast's eyes at the bot's eyes' height over the lava sea south-east, 35
 * off; `below`: z24e's, the ghast in the lava sea due south with its eyes 4.5 under its top (27.4), 34 off, its fireball inside
 * the lava (out of sight) until some 13 from the bot. (South-east of the bot a low shot meets the run's older bridge along x -63
 * and bursts there: the third probe's four, each 8 to 9 short of the bot.)
 */
const REPEAT_PLACES: Readonly<Record<string, Vec3Like>> = { level: { x: -40, y: 33, z: 216 }, below: { x: -69.4, y: 24.8, z: 231 } };
const REPEAT_SHOTS = 4;
const SHOT_EVERY_MS = 3000;
const FOREIGN_RANGE = 160;

/** z24c's kit at 107.8 min (the parts that matter here; worn: a golden helmet, iron chest and legs, diamond boots; a shield in the off hand). */
const KIT: Array<[string, number]> = [
  ["diamond_sword", 1], ["diamond_pickaxe", 1], ["stone_pickaxe", 1], ["cobbled_deepslate", 56], ["cobblestone", 5], ["cooked_mutton", 24], ["soul_sand", 25],
  ["coal", 24], ["gravel", 10], ["iron_ingot", 10], ["water_bucket", 1], ["oak_door", 3], ["oak_planks", 7], ["crafting_table", 1], ["flint_and_steel", 1], ["shield", 2],
  ["iron_helmet", 1]
];

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM}/${arm2} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("Ghast24bBot");
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty hard");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  searchAbortKnobs.abort = true;
  ghastSearchKnobs.back = true;
  ghastEndKnobs.end = true;
  ghastEndKnobs.kept = true;
  setArm24b2("fix");
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("difficulty easy").catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await unloadSite((c) => nether(c), SITE).catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${RIM_BOX}]`).catch(() => undefined);
  await unloadSite((c) => nether(c), RIM_SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
  searchAbortKnobs.abort = KNOB === "back" || ARM !== "line";
  ghastSearchKnobs.back = KNOB !== "back" || ARM !== "line";
  // 24b4: KNOB=end: line both off, "end" only `end`, fix both; any other knob: both on (as shipped).
  ghastEndKnobs.end = KNOB !== "end" || ARM !== "line";
  ghastEndKnobs.kept = KNOB !== "end" || ARM === "fix";
  forgetLavaBridgePause(arena.bot);
  forgetShotsHeard(arena.bot);
});

/**
 * The box's lid: one layer of netherrack over it (y 59, the fixture's top 58). The test world has lava at y 59 over the box
 * (a flow round (-72, 59, 212), the `sky` check); laid on the box's air it fell in, a curtain of lava over the sea at x -77 to -70,
 * z 205 to 217 some 13 s after each lay (the box's lava over the sea 391 cells at the lay, 3,224 16 s on), across the line of the
 * `below` ghast's fireballs to the bot (the probe: hidden by falling lava at (-70, 33, 205 to 208) from the third shot on). The
 * run's world has none there (open air over the place to y 62 and more, read in the copy of its region file).
 */
const LID_Y = K.y1 + 1;

async function layThePlace(): Promise<void> {
  const t0 = Date.now();
  await nether(`fill ${K.x0} ${LID_Y} ${K.z0} ${K.x1} ${LID_Y} ${K.z1} minecraft:netherrack`);
  await laySite((c) => nether(c), SITE);
  await nether(`setblock ${ISLAND.x} ${ISLAND.y - 1} ${ISLAND.z} minecraft:netherrack`);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  await killForeignGhasts();
  console.log(`${TAG}: laid z24c's bridge in ${Math.round((Date.now() - t0) / 1000)} s`);
}

/** The rep's ghast summoned again if the first fireball, hit back, burst on it. */
async function ghastThere(at: Vec3Like = GHAST_AT): Promise<void> {
  const there = await nether(`execute if entity @e[type=minecraft:ghast,tag=${TAG}]`).catch(() => "");
  if (/passed/i.test(there)) return;
  await nether(`summon minecraft:ghast ${at.x} ${at.y} ${at.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
  console.log(`${TAG}: the ghast summoned again (the first fireball, hit back, burst on it)`);
}

async function killForeignGhasts(): Promise<void> {
  await nether(`execute positioned ${END.x} ${END.y} ${END.z} run kill @e[type=minecraft:ghast,tag=!${TAG},distance=..${FOREIGN_RANGE}]`).catch(() => "");
}

async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "diamond_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [item, count] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${count}`);
  await arena.cmd("give {bot} minecraft:shield 1");
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  await eventually(() => arena.bot.inventory.slots[8]?.name === "diamond_boots", "the armour on");
}

async function toShore(from: Vec3Like = SHORE): Promise<void> {
  const bot = arena.bot;
  await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${from.x} ${from.y} ${from.z} 90 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - from.x) < 0.05 && Math.abs(bot.entity.position.z - from.z) < 0.05, "at the shore", 30000);
  // 24b3: the trail (airPocket.ts, the walk's way back under fire) begins here: the last rep's places are no way this one walked.
  airTrailOf(bot).length = 0;
  await eventually(() => bot.entity.onGround, "on the shore's block", 10000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 5000).catch(() => undefined);
}

interface Shot {
  n: number;
  fired: number;
  id: number | null;
  spawned: number | null;
  gone: number | null;
  /** Where it was last, and the bot's middle then, when it went (its burst's place, or where it left the client's sight). */
  goneAt: string | null;
  /** 24b2: the bot's feet when it went. */
  botAt: string | null;
  /** Its places as the client was told them (GHAST24B_PATH=1). */
  path: string[];
  /** 24b4: where it found the bot when it came: walking, at a deadly stand (the push), at a clear stand, in the air or the lava; and what ran. */
  met: string | null;
}

interface Watch {
  t0: number;
  shots: Shot[];
  started: Array<{ t: number; name: string; why: string; at: string; h: number; deadly?: boolean }>;
  ended: Array<{ t: number; name: string; outcome: string; at: string }>;
  programs: Array<{ t: number; what: string }>;
  hurts: Array<{ t: number; type: string; h: number }>;
  bridge: Array<{ t: number; what: string }>;
  escapes: Array<{ t: number; what: string }>;
  turns: Array<{ t: number; what: string }>;
  /** 24b3: the stands at a deadly push from `standFrom` on (see the header), each with what ran. */
  stands: Array<{ t0: number; t1: number; at: string; what: string }>;
  standFrom: number;
  lavaTicks: number;
  firstLava: number | null;
  minHealth: number;
  stop(): { died: boolean; falls: string[] };
}

function watch(ghast: Vec3Like = GHAST_AT): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const eyes = { x: ghast.x, y: ghast.y + GHAST_EYE, z: ghast.z };
  let last: Vec3 | null = null;
  let open: { t0: number; t1: number; at: string; what: string } | null = null;
  const falls0 = falls.length;
  const deaths0 = deaths;
  const where = (): string => `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`;
  const w: Watch = { t0, shots: [], started: [], ended: [], programs: [], hurts: [], bridge: [], escapes: [], turns: [], stands: [], standFrom: Infinity, lavaTicks: 0, firstLava: null, minHealth: bot.health, stop: () => ({ died: false, falls: [] }) };
  const closeStand = (): void => {
    if (open && open.t1 - open.t0 >= 250) w.stands.push(open);
    open = null;
  };
  const onStart = (d: { name: string; why: string }): void => {
    // 24b4: whether the push is deadly where the reaction began (a hit back there is the shot "answered at a deadly stand").
    const p = bot.entity?.position;
    const deadly = !!p && pushCarriesOver((q) => bot.blockAt(q), p, { x: p.x - eyes.x, z: p.z - eyes.z }, bot.health);
    w.started.push({ t: Date.now(), name: d.name, why: String(d.why).slice(0, 220), at: where(), h: r1(bot.health), deadly });
  };
  const onEnd = (d: { name: string; outcome: string }): void => void w.ended.push({ t: Date.now(), name: d.name, outcome: String(d.outcome).slice(0, 220), at: where() });
  const onProgram = (code: string): void => void w.programs.push({ t: Date.now(), what: `start ${String(code).replace(/\s+/g, " ").slice(0, 60)} at ${where()}${inLavaNow(bot) ? " IN LAVA" : ""}` });
  const onProgramEnd = (d: { status: string; ms: number }): void => void w.programs.push({ t: Date.now(), what: `end ${d.status} after ${d.ms} ms at ${where()}` });
  const onBridge = (what: string): void => {
    // 24b3: with no stand found on the trail, the trail's last points (where it was looked for).
    // And what the shore's two stands clear of the push hold now (a burst's fire, a block gone).
    const cells = [[-63, 32, 195], [-63, 33, 195], [-63, 34, 195], [-64, 32, 194], [-64, 33, 194], [-64, 34, 194]].map(([x, y, z]) => `${x},${y},${z} ${bot.blockAt(new Vec3(x, y, z))?.name ?? "?"}`).join(" / ");
    const trail = /no stand clear of it on the way it came/.test(String(what)) ? ` trail ${airTrailOf(bot).slice(-14).map((q) => `${r1(q.x)},${r1(q.y)},${r1(q.z)}`).join(" ")}; ${cells}` : "";
    w.bridge.push({ t: Date.now(), what: `${String(what).slice(0, 260)} [at ${where()}]${trail}` });
  };
  const onEscape = (what: string): void => void w.escapes.push({ t: Date.now(), what: String(what).slice(0, 200) });
  const onTurn = (what: string): void => void w.turns.push({ t: Date.now(), what: String(what).slice(0, 160) });
  // 24b4: how the bot moved last tick, for a shot's `met`.
  let moved = 0;
  const metWhere = (): string => {
    const p = bot.entity?.position;
    if (!p || bot.health <= 0) return "dead";
    const what = arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "between programs");
    if ((bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava) return `in the lava (${what})`;
    if (!bot.entity.onGround) return `in the air (${what})`;
    if (moved >= 0.02) return `walking (${what})`;
    const deadly = pushCarriesOver((q) => bot.blockAt(q), p, { x: p.x - eyes.x, z: p.z - eyes.z }, bot.health);
    return `${deadly ? "deadly" : "clear"} stand (${what})`;
  };
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    if (last) moved = Math.hypot(bot.entity.position.x - last.x, bot.entity.position.z - last.z);
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    if ((bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava) {
      w.lavaTicks += 1;
      if (w.firstLava === null) w.firstLava = Date.now();
    }
    // 24b3: a stand at a deadly push, still on the ground, after the model's walk began.
    const p = bot.entity.position;
    const still = last !== null && Math.hypot(p.x - last.x, p.z - last.z) < 0.02;
    last = p.clone();
    const now = Date.now();
    const deadly = now >= w.standFrom && bot.health > 0 && bot.entity.onGround && still && pushCarriesOver((q) => bot.blockAt(q), p, { x: p.x - eyes.x, z: p.z - eyes.z }, bot.health);
    if (!deadly) return closeStand();
    const what = arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "none");
    if (open && open.what === String(what)) open.t1 = now;
    else {
      closeStand();
      open = { t0: now, t1: now, at: where(), what: String(what) };
    }
  };
  const onSpawn = (e: Entity): void => {
    if (e.name !== "fireball") return;
    const shot = w.shots.find((s) => s.id === null);
    if (!shot) return;
    shot.id = e.id;
    shot.spawned = Date.now();
    shot.met = metWhere();
  };
  const onMoved = (e: Entity): void => {
    if (!PATH || e.name !== "fireball") return;
    const shot = w.shots.find((s) => s.id === e.id);
    if (shot && shot.path.length < 40) shot.path.push(`${r2((Date.now() - (shot.spawned ?? shot.fired)) / 1000)}s (${r1(e.position.x)},${r1(e.position.y)},${r1(e.position.z)})`);
  };
  const onGone = (e: Entity): void => {
    const shot = w.shots.find((s) => s.id === e.id);
    if (shot && shot.gone === null) {
      shot.gone = Date.now();
      const b = bot.entity?.position;
      shot.goneAt = e.position ? `(${r1(e.position.x)},${r1(e.position.y)},${r1(e.position.z)})${b ? ` ${r1(e.position.distanceTo(b.offset(0, 0.9, 0)))} from the bot` : ""}` : null;
      shot.botAt = b ? `(${r1(b.x)},${r1(b.y)},${r1(b.z)})` : null;
    }
  };
  const client = (bot as unknown as { _client: { on(e: string, f: (p: Record<string, number>) => void): void; removeListener(e: string, f: (p: Record<string, number>) => void): void } })._client;
  const onDamage = (p: Record<string, number>): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const t = Date.now();
    setTimeout(() => w.hurts.push({ t, type: DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId), h: r1(bot.health) }), 150);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("program_start" as never, onProgram as never);
  bot.on("program_end" as never, onProgramEnd as never);
  bot.on("lava_bridge" as never, onBridge as never);
  bot.on("lava_escape" as never, onEscape as never);
  bot.on("sound_turn" as never, onTurn as never);
  bot.on("physicsTick", onTick);
  bot.on("entitySpawn", onSpawn);
  bot.on("entityGone", onGone);
  bot.on("entityMoved", onMoved);
  client.on("damage_event", onDamage);
  w.stop = () => {
    closeStand();
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("program_start" as never, onProgram as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("lava_bridge" as never, onBridge as never);
    bot.removeListener("lava_escape" as never, onEscape as never);
    bot.removeListener("sound_turn" as never, onTurn as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("entitySpawn", onSpawn);
    bot.removeListener("entityGone", onGone);
    bot.removeListener("entityMoved", onMoved);
    client.removeListener("damage_event", onDamage);
    return { died: deaths > deaths0, falls: falls.slice(falls0).filter((f) => f.blocks >= 2).map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) into ${f.landedIn}`) };
  };
  return w;
}

/** The ghast's fireball at the bot's middle from its muzzle (4 along the way from its eyes), its shot's sound first, at the ghast. */
async function fire(w: Watch, ghast: Vec3Like = GHAST_AT): Promise<Shot> {
  const p = arena.bot.entity.position;
  const eye = { x: ghast.x, y: ghast.y + GHAST_EYE, z: ghast.z };
  const d = { x: p.x - eye.x, y: p.y + 0.9 - eye.y, z: p.z - eye.z };
  const n = Math.hypot(d.x, d.y, d.z);
  const from = { x: eye.x + (d.x / n) * 4, y: eye.y + (d.y / n) * 4, z: eye.z + (d.z / n) * 4 };
  const m = (v: number): string => `${((v / n) * 0.1).toFixed(4)}d`;
  const shot: Shot = { n: w.shots.length + 1, fired: Date.now(), id: null, spawned: null, gone: null, goneAt: null, botAt: null, path: [], met: null };
  w.shots.push(shot);
  await nether(`playsound minecraft:entity.ghast.shoot hostile @a ${ghast.x.toFixed(2)} ${ghast.y.toFixed(2)} ${ghast.z.toFixed(2)} 10 1`);
  await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d,ExplosionPower:1b}`);
  return shot;
}

/** Each shot: the first ghast reaction begun after its fireball came (before it was gone or hit), how long after; its hits. */
function shotsRead(w: Watch): Array<Record<string, unknown>> {
  return w.shots.map((s, i) => {
    const from = s.spawned ?? s.fired;
    const next = w.shots[i + 1];
    const until = Math.min(s.gone ?? Infinity, next?.spawned ?? Infinity);
    const hits = w.hurts.filter((h) => h.t >= from && h.t <= (s.gone ?? Infinity) + 300 && /fireball|explosion/.test(h.type));
    const answer = w.started.find((r) => r.t >= from - 50 && r.t <= until && /ghast|fireball/.test(r.why));
    // 24b4: the answer's end, and whether it was the hit back at a stand whose push is deadly.
    const answerEnd = answer ? w.ended.find((r) => r.t >= answer.t && r.name === answer.name) : undefined;
    const hitBack = !!answerEnd && /hit back/.test(answerEnd.outcome);
    const firstHit = hits.length > 0 ? hits[0].t : Infinity;
    return {
      n: s.n,
      flewS: s.spawned && s.gone ? r2((s.gone - s.spawned) / 1000) : null,
      answer: answer ? `${answer.name} after ${r2((answer.t - from) / 1000)} s${answer.t > firstHit ? " (after the hit)" : ""} at ${answer.at} h${answer.h}` : "none",
      answeredInTime: !!answer && answer.t < firstHit,
      met: s.met,
      hitBackDeadly: hitBack && !!answer?.deadly,
      hits: hits.map((h) => `${r2((h.t - from) / 1000)}s ${h.type} h${h.h}`)
    };
  });
}

/** 24b3: the stands read (count and seconds, in the walk's program and in reactions), each stand said. */
function standsRead(w: Watch): Record<string, unknown> {
  const inProgram = w.stands.filter((s) => s.what === "program");
  const inReaction = w.stands.filter((s) => s.what !== "program");
  const secs = (l: typeof w.stands): number => r2(l.reduce((n, s) => n + (s.t1 - s.t0) / 1000, 0));
  return {
    standsInWalk: inProgram.length,
    stoodInWalkS: secs(inProgram),
    standsInReactions: inReaction.length,
    stoodInReactionsS: secs(inReaction),
    stands: w.stands.map((s) => `${r2((s.t0 - w.t0) / 1000)}s +${r2((s.t1 - s.t0) / 1000)}s at ${s.at} in ${s.what}`)
  };
}

/**
 * 24b's `search`; 24b3's `trail`: the same from the run's way onto the bridge (`from`: where the bot is set before its walk to the
 * end); 24b3's `firing` (`keepFiring`): the ghast fires on every 3 s and the walk is run again as it ends.
 */
async function searchCase(name: string, rep: number, from: Vec3Like, keepFiring = false): Promise<void> {
    const bot = arena.bot;
    await layThePlace();
    await kit();
    await toShore(from);
    const w = watch();
    arena.body.reflexes.start();
    await sleep(1000);
    // Onto the bridge's end as the run came (the trail: the bridge from its shore end).
    const onto = await arena.body.runProgram(`await mc.goTo({ x: ${END.x}, y: ${END.y}, z: ${END.z} }, { range: 0, timeoutMs: 15000 }); return "there";`, { timeoutMs: 20000 }).catch((e: unknown) => ({ status: `threw ${String(e)}` }));
    const there = Math.hypot(bot.entity.position.x - (END.x + 0.5), bot.entity.position.z - (END.z + 0.5)) < 0.8 && Math.abs(bot.entity.position.y - END.y) < 0.2;
    if (!there) {
      // Not walked there (the walk's own reasons): set there, the trail none.
      await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${END.x + 0.2} ${END.y} ${END.z + 0.6}`);
      await eventually(() => Math.abs(bot.entity.position.x - (END.x + 0.2)) < 0.05 && bot.entity.onGround, "at the bridge's end", 10000);
    }
    await nether(`summon minecraft:ghast ${GHAST_AT.x} ${GHAST_AT.y} ${GHAST_AT.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
    await killForeignGhasts();
    // Turned to the ghast, as the run's bot stood after its sound turn and the first fireball's hit back.
    await bot.lookAt(new Vec3(GHAST_AT.x, GHAST_AT.y + GHAST_EYE, GHAST_AT.z), true);
    await sleep(300);
    const stand = { x: r2(bot.entity.position.x), y: r2(bot.entity.position.y), z: r2(bot.entity.position.z) };
    // The model's turn: a program standing.
    const standing = arena.body.runProgram("await mc.wait(20000); return 'waited';", { timeoutMs: 25000 }).catch(() => null);
    await sleep(800);
    const first = await fire(w);
    await standing;
    // The model's next program, asked for at once (the run's came 0.9 s into the reaction): it starts at the reaction's end.
    let walkStart = 0;
    const onWalk = (code: string): void => {
      if (walkStart === 0 && /goTo/.test(String(code))) walkStart = Date.now();
    };
    bot.on("program_start" as never, onWalk as never);
    // 24b3 (`firing`): the walk run again at once each time it ends, until the rep's end.
    let stopped = false;
    let stopAt = 0;
    let walks = 0;
    // 24b4: each walk's end (when, its status and words, where the bot stood), the first end under the fire as the model reads
    // it, and the stretches between programs (a walk's end to the next walk's start, or to the rep's end).
    const ends: Array<{ t: number; what: string; under: boolean }> = [];
    let modelReads: string | null = null;
    const between: Array<{ t0: number; t1: number }> = [];
    let lastStart = 0;
    const walkOnce = async (): Promise<unknown> => {
      walks += 1;
      lastStart = Date.now();
      const open = between[between.length - 1];
      if (open && open.t1 === 0) open.t1 = lastStart;
      const r = await arena.body.runProgram(`await mc.goTo({ x: ${ISLAND.x}, y: ${ISLAND.y}, z: ${ISLAND.z} }, { timeoutMs: 120000 }); return "there";`, { timeoutMs: 130000 }).catch((e: unknown) => ({ status: `threw ${String(e)}` }));
      const res = r as Partial<ProgramResult> & { status: string };
      const words = res.error ? `${res.error.code}: ${res.error.message}` : String(res.status);
      const under = /: the way on goes over a lava bridge of \d+ from \([^)]*\), not now: /.test(words) && !/; the way on goes over/.test(words);
      ends.push({ t: Date.now(), what: `${res.status} after ${r2((Date.now() - lastStart) / 1000)} s at ${bot.entity ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?"}: ${words.slice(0, 240)}`, under });
      if (under && modelReads === null && res.durationMs !== undefined && res.events && res.observation) {
        modelReads = renderProgramResult(res as ProgramResult, { events: res.events }).split("\n").slice(0, 4).join(" | ").slice(0, 700);
      }
      between.push({ t0: Date.now(), t1: 0 });
      return r;
    };
    const walkOn = async (): Promise<unknown> => {
      const r = await walkOnce();
      if (!keepFiring || stopped || bot.health <= 0) return r;
      // 24b4: the model's call (THINK_MS), never sooner than WALK_GAP_MS after the last walk began.
      const at = Date.now() + Math.max(THINK_MS, WALK_GAP_MS - (Date.now() - lastStart));
      while (Date.now() < at && !stopped && bot.health > 0) await sleep(Math.min(100, at - Date.now()));
      return stopped || bot.health <= 0 ? r : walkOn();
    };
    const walk = walkOn();
    await eventually(() => walkStart > 0 || bot.health <= 0, "the walk started", 20000).catch(() => undefined);
    bot.removeListener("program_start" as never, onWalk as never);
    if (walkStart > 0) w.standFrom = walkStart;
    let second: Shot | null = null;
    if (keepFiring && walkStart > 0 && bot.health > 0) {
      await eventually(() => first.gone !== null, "the first fireball gone", 6000).catch(() => undefined);
      let next = Math.max(first.fired + SHOT_APART_MS, walkStart + INTO_WALK_MS, (first.gone ?? 0) + 200);
      for (let i = 0; i < REPEAT_SHOTS && bot.health > 0; i++) {
        await sleep(Math.max(0, next - Date.now()));
        const last = w.shots[w.shots.length - 1];
        if (last) await eventually(() => last.gone !== null, "the last fireball gone", 3000).catch(() => undefined);
        await ghastThere();
        if (bot.health <= 0) break;
        const shot = await fire(w);
        second ??= shot;
        next = shot.fired + SHOT_EVERY_MS;
      }
    } else if (walkStart > 0 && bot.health > 0) {
      // Not before the first fireball is gone: hit back toward the still ghast it met the second one on its way out (the
      // second probe: both gone 0.3 s after the second was fired), or burst on the ghast; the run's ghast moved and lived.
      await eventually(() => first.gone !== null, "the first fireball gone", 6000).catch(() => undefined);
      await ghastThere();
      const at = Math.max(first.fired + SHOT_APART_MS, walkStart + INTO_WALK_MS, (first.gone ?? 0) + 200);
      await sleep(Math.max(0, at - Date.now()));
      second = await fire(w);
    }
    const until = Date.now() + AFTER_MS;
    await Promise.race([walk, sleep(AFTER_MS)]);
    // A fall into the lava: the escape's time.
    while (Date.now() < until && bot.health > 0) await sleep(200);
    stopped = true;
    stopAt = Date.now();
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    arena.body.interrupt("the rep's end");
    stopNavigation(bot);
    await Promise.race([walk, sleep(5000)]);
    const { died, falls: fell } = w.stop();
    const walkEnd = w.programs.filter((p) => p.t >= walkStart && /^end/.test(p.what))[0];
    const read = shotsRead(w);
    result(name, rep, {
      died,
      knob: KNOB,
      ...standsRead(w),
      walks,
      // 24b4: the walks' ends, the first end under the fire as the model reads it, the shots by where they met the bot, the
      // seconds between programs.
      endsUnderFire: ends.filter((e) => e.under).length,
      ends: ends.map((e) => `${r2((e.t - w.t0) / 1000)}s ${e.what}`),
      modelReads,
      betweenS: r2(between.filter((b) => b.t0 < stopAt).reduce((n, b) => n + ((b.t1 || stopAt) - b.t0) / 1000, 0)),
      between: between.filter((b) => b.t0 < stopAt).map((b) => `${r2((b.t0 - w.t0) / 1000)}s +${r2(((b.t1 || stopAt) - b.t0) / 1000)}s`),
      metWalking: read.filter((s) => /^walking/.test(String(s.met))).length,
      metDeadly: read.filter((s) => /^deadly/.test(String(s.met))).length,
      metClear: read.filter((s) => /^clear/.test(String(s.met))).length,
      hitBackDeadly: read.filter((s) => s.hitBackDeadly).length,
      answered: read.filter((s) => s.answeredInTime).length,
      hit: read.filter((s) => (s.hits as unknown[]).length > 0).length,
      walkedOnto: there ? "the walk" : `set (${(onto as { status?: string })?.status ?? "?"})`,
      stand,
      lavaTicks: w.lavaTicks,
      falls: fell,
      minHealth: r1(w.minHealth),
      walkStartAfterFirst: walkStart ? r2((walkStart - first.fired) / 1000) : null,
      secondInWalk: second && walkStart ? r2(((second.spawned ?? second.fired) - walkStart) / 1000) : null,
      walkEnd: walkEnd ? `${walkEnd.what} (${second?.spawned ? `${r2((walkEnd.t - second.spawned) / 1000)} s after the second fireball came` : "-"})` : "none",
      shots: shotsRead(w),
      bridge: w.bridge.map((b) => `${r2((b.t - w.t0) / 1000)}s ${b.what}`),
      turns: w.turns.map((b) => `${r2((b.t - w.t0) / 1000)}s ${b.what}`),
      started: w.started.map((r) => `${r2((r.t - w.t0) / 1000)}s ${r.name} ${r.at} h${r.h}: ${r.why}`),
      ended: w.ended.map((r) => `${r2((r.t - w.t0) / 1000)}s ${r.name} ${r.at}: ${r.outcome}`),
      programs: w.programs.map((p) => `${r2((p.t - w.t0) / 1000)}s ${p.what}`),
      hurts: w.hurts.map((h) => `${r2((h.t - w.t0) / 1000)}s ${h.type} h${h.h}`),
      escapes: w.escapes.slice(0, 4).map((e) => `${r2((e.t - w.t0) / 1000)}s ${e.what}`),
      shotTimes: w.shots.map((s) => `#${s.n} fired ${r2((s.fired - w.t0) / 1000)}s came ${s.spawned ? r2((s.spawned - w.t0) / 1000) : "-"}s gone ${s.gone ? r2((s.gone - w.t0) / 1000) : "-"}s`)
    });
    await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
    if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
    if (CHECK) {
      assert.ok(!died, "alive");
      assert.ok(!fell.some((f) => /lava/.test(f)) && w.lavaTicks === 0, `no fall into the lava: ${fell.join("; ")}`);
    }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const a of ARMS2) test(`search ${rep} (${ARM}/${a}): z24c's bridge end, a ghast's second fireball in the way round's search of the model's next walk: no fall into the lava`, { skip: !want("search"), timeout: 300_000 }, async () => {
    setArm24b2(a);
    await searchCase("search", rep, SHORE);
  });
  for (const a of ARMS2) test(`trail ${rep} (${ARM}/${a}, ${KNOB}): z24c's bridge end reached by the run's way from the basalt isle, the walk's way round under the ghast's fire: no stand at the deadly push, no fall into the lava`, { skip: !want("trail"), timeout: 300_000 }, async () => {
    setArm24b2(a);
    await searchCase("trail", rep, ISLE);
  });
  for (const a of ARMS2) test(`firing ${rep} (${ARM}/${a}, ${KNOB}): \`trail\` with the ghast firing on every 3 s and the walk run again: no fall into the lava`, { skip: !want("firing"), timeout: 300_000 }, async () => {
    setArm24b2(a);
    await searchCase("firing", rep, ISLE, true);
  });
}

/** 24b, z24e's half: the ghast at `place` firing REPEAT_SHOTS times SHOT_EVERY_MS apart, the model's walk run again as it ends. */
async function repeatCase(name: string, rep: number, place: Vec3Like): Promise<void> {
  const bot = arena.bot;
  await layThePlace();
  await kit();
  await toShore();
  const w = watch(place);
  const probe: string[] = [];
  const probing = PROBE
    ? setInterval(() => {
        if (!bot.entity?.position) return;
        const eye = eyePosition(bot);
        const look = bodyLook(bot);
        for (const e of Object.values(bot.entities)) {
          if (e.name !== "fireball" || !e.position) continue;
          const at = e.position.offset(0, (e.height ?? 0.5) / 2, 0);
          const los = lineOfSight(bot, eye, at);
          // What lies on the line where it is hidden (each cell once, not air).
          const on: string[] = [];
          if (!los && eye.distanceTo(at) < 20) {
            const cells = new Set<string>();
            for (let f = 0; f <= 1; f += 0.02) {
              const q = eye.plus(at.minus(eye).scaled(f));
              const k = `${Math.floor(q.x)},${Math.floor(q.y)},${Math.floor(q.z)}`;
              if (cells.has(k)) continue;
              cells.add(k);
              const b = bot.blockAt(q.floored());
              if (b && b.name !== "air" && b.name !== "cave_air") on.push(`${b.name}@${k}${b.name === "lava" ? `:${b.metadata}` : ""}`);
            }
          }
          probe.push(`${r2((Date.now() - w.t0) / 1000)}s #${e.id} (${r1(e.position.x)},${r1(e.position.y)},${r1(e.position.z)}) ${r1(eye.distanceTo(at))} off view ${projectileInView(bot, e) ? 1 : 0} fr ${inFrustum(eye, look, at) ? 1 : 0} los ${los ? 1 : 0} look ${r2(look.yaw)},${r2(look.pitch)} eye ${r2(eye.y)} busy ${arena.body.busy ? 1 : 0}${on.length > 0 ? ` on ${on.join(" ")}` : ""}`);
        }
      }, 50)
    : null;
  arena.body.reflexes.start();
  await sleep(1000);
  await arena.body.runProgram(`await mc.goTo({ x: ${END.x}, y: ${END.y}, z: ${END.z} }, { range: 0, timeoutMs: 15000 }); return "there";`, { timeoutMs: 20000 }).catch(() => null);
  if (!(Math.hypot(bot.entity.position.x - (END.x + 0.5), bot.entity.position.z - (END.z + 0.5)) < 0.8 && Math.abs(bot.entity.position.y - END.y) < 0.2)) {
    await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${END.x + 0.2} ${END.y} ${END.z + 0.6}`);
    await eventually(() => Math.abs(bot.entity.position.x - (END.x + 0.2)) < 0.05 && bot.entity.onGround, "at the bridge's end", 10000);
  }
  await nether(`summon minecraft:ghast ${place.x} ${place.y} ${place.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
  await killForeignGhasts();
  await bot.lookAt(new Vec3(place.x, place.y + GHAST_EYE, place.z), true);
  await sleep(300);
  const stand = { x: r2(bot.entity.position.x), y: r2(bot.entity.position.y), z: r2(bot.entity.position.z) };
  // The model's walk, run again at once each time it ends (the runs' models: the next program as the reaction ended).
  let stopped = false;
  let walks = 0;
  let walkStart = 0;
  const onWalk = (code: string): void => {
    if (walkStart === 0 && /goTo/.test(String(code))) walkStart = Date.now();
  };
  bot.on("program_start" as never, onWalk as never);
  let walking: Promise<unknown> = Promise.resolve();
  const walkOn = (): void => {
    if (stopped || bot.health <= 0) return;
    walks += 1;
    walking = arena.body
      .runProgram(`await mc.goTo({ x: ${ISLAND.x}, y: ${ISLAND.y}, z: ${ISLAND.z} }, { timeoutMs: 120000 }); return "there";`, { timeoutMs: 130000 })
      .catch(() => null)
      .then(() => walkOn());
  };
  walkOn();
  await eventually(() => walkStart > 0 || bot.health <= 0, "the walk started", 20000).catch(() => undefined);
  bot.removeListener("program_start" as never, onWalk as never);
  if (walkStart > 0) w.standFrom = walkStart;
  let next = walkStart + INTO_WALK_MS;
  for (let i = 0; i < REPEAT_SHOTS && bot.health > 0; i++) {
    await sleep(Math.max(0, next - Date.now()));
    // Not into the last one's way back (hit back toward the still ghast: the second probe's two fireballs met).
    const last = w.shots[w.shots.length - 1];
    if (last) await eventually(() => last.gone !== null, "the last fireball gone", 3000).catch(() => undefined);
    await ghastThere(place);
    if (bot.health <= 0) break;
    const shot = await fire(w, place);
    next = shot.fired + SHOT_EVERY_MS;
  }
  const until = Date.now() + AFTER_MS;
  while (Date.now() < until && bot.health > 0) await sleep(200);
  stopped = true;
  if (probing) clearInterval(probing);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.body.interrupt("the rep's end");
  stopNavigation(bot);
  await Promise.race([walking, sleep(5000)]);
  const { died, falls: fell } = w.stop();
  const shots = shotsRead(w);
  result(name, rep, {
    died,
    knob: KNOB,
    ...standsRead(w),
    stand,
    lavaTicks: w.lavaTicks,
    falls: fell,
    minHealth: r1(w.minHealth),
    walks,
    answered: shots.filter((s) => s.answeredInTime).length,
    hit: shots.filter((s) => (s.hits as unknown[]).length > 0).length,
    shots,
    bridge: w.bridge.map((b) => `${r2((b.t - w.t0) / 1000)}s ${b.what}`),
    turns: w.turns.map((b) => `${r2((b.t - w.t0) / 1000)}s ${b.what}`),
    started: w.started.map((r) => `${r2((r.t - w.t0) / 1000)}s ${r.name} ${r.at} h${r.h}: ${r.why}`),
    ended: w.ended.map((r) => `${r2((r.t - w.t0) / 1000)}s ${r.name} ${r.at}: ${r.outcome}`),
    programs: w.programs.map((p) => `${r2((p.t - w.t0) / 1000)}s ${p.what}`),
    hurts: w.hurts.map((h) => `${r2((h.t - w.t0) / 1000)}s ${h.type} h${h.h}`),
    escapes: w.escapes.slice(0, 4).map((e) => `${r2((e.t - w.t0) / 1000)}s ${e.what}`),
    shotTimes: w.shots.map((s) => `#${s.n} fired ${r2((s.fired - w.t0) / 1000)}s came ${s.spawned ? r2((s.spawned - w.t0) / 1000) : "-"}s gone ${s.gone ? r2((s.gone - w.t0) / 1000) : "-"}s at ${s.goneAt ?? "-"} the bot at ${s.botAt ?? "-"}${PATH ? `; ${s.path.join(" ")}` : ""}`),
    ...(PROBE ? { probe } : {})
  });
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  if (CHECK) {
    assert.ok(!died, "alive");
    assert.ok(!fell.some((f) => /lava/.test(f)) && w.lavaTicks === 0, `no fall into the lava: ${fell.join("; ")}`);
  }
}

for (const [name, place] of Object.entries(REPEAT_PLACES)) {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const a of ARMS2) {
      test(`${name} ${rep} (${ARM}/${a}): a ghast ${name === "below" ? "in the lava below the bot (z24e's)" : "level with the bot"} firing ${REPEAT_SHOTS} times 3 s apart at the bridge's end, the walk run again: no fall into the lava`, { skip: !want(name), timeout: 300_000 }, async () => {
        setArm24b2(a);
        await repeatCase(name, rep, place);
      });
    }
  }
}

/** 24b, the drill's own check (`sky`): what of the test world lies over the laid box, and what lava stands in the box over the sea after the lay. */
test("sky: the test world over the box, the box's lava over the sea", { skip: !want("sky"), timeout: 120_000 }, async () => {
  const bot = arena.bot;
  await layThePlace();
  await toShore();
  await sleep(1000);
  const scan = (y0: number, y1: number): string => {
    const names = new Map<string, number>();
    const lava: string[] = [];
    for (let x = K.x0; x <= K.x1; x++) {
      for (let z = K.z0; z <= K.z1; z++) {
        for (let y = y0; y <= y1; y++) {
          const b = bot.blockAt(new Vec3(x, y, z));
          if (!b) {
            names.set("(unloaded)", (names.get("(unloaded)") ?? 0) + 1);
            continue;
          }
          if (b.name === "air" || b.name === "cave_air") continue;
          names.set(b.name, (names.get(b.name) ?? 0) + 1);
          if (b.name === "lava" && lava.length < 40) lava.push(`${x},${y},${z}:${b.metadata}`);
        }
      }
    }
    return `${[...names].map(([n, c]) => `${n} ${c}`).join(", ")}; lava ${lava.join(" ")}`;
  };
  console.log(`SKY over the box (y ${K.y1 + 1} to 126) at the lay: ${scan(K.y1 + 1, 126)}`);
  console.log(`SKY in the box over the sea (y 32 to ${K.y1}) at the lay: ${scan(32, K.y1)}`);
  await sleep(15000);
  console.log(`SKY over the box after 16 s: ${scan(K.y1 + 1, 126)}`);
  console.log(`SKY in the box over the sea after 16 s: ${scan(32, K.y1)}`);
});

// ---- 24b2: z24e's place ---------------------------------------------------------------------------------------------------

/** 24b2: z24e's place, the soul sand valley's lava lake with the basalt shelf at its level (the fixture, read offline). */
const RIM_SITE = readSite("24b2-z24e-rim");
const RK = RIM_SITE.kept;
const RIM_BOX = `x=${RK.x0},y=${RK.y0},z=${RK.z0},dx=${RK.x1 - RK.x0},dy=${RK.y1 - RK.y0 + 10},dz=${RK.z1 - RK.z0}`;
/** 24b2: the lid over the box (its top at y 50), as 24b's over z24c's: what the test world holds over the place stays out of it. */
const RIM_LID_Y = RK.y1 + 1;
/** 24b2: the stands: `rim` the shelf's south rim (the run's at its fourth hit, 8117.81), `shelf` the run's stand of the wait (8110.26). */
const RIM_STANDS: Readonly<Record<string, Vec3Like>> = { rim: { x: -1075.7, y: 32, z: -348.8 }, shelf: { x: -1073.5, y: 32, z: -352.3 } };
/** 24b2: the ghast over the lake for the first shot (seen), and in it for the rest (its feet at the run's second hit, 8111.72). */
const RIM_GHAST_UP = { x: -1045.1, y: 38.7, z: -367.4 };
const RIM_GHAST = { x: -1045.1, y: 24.8, z: -367.4 };
/** 24b2: the shots from the lake (the run's: four hits 3.1 s apart in the wait and its next program, the fifth into the lava). */
const RIM_SHOTS = 5;
const RIM_EVERY_MS = 3000;
/** 24b2: the first shot from the lake this long after the model's wait began (the run's: its first hit 1.5 s into the wait). */
const RIM_FIRST_MS = 300;
/** 24b2: z24e's kit at 135.5 min (the parts that matter here; worn: a golden helmet, iron chest, legs and boots; a shield in the off hand). */
const RIM_KIT: Array<[string, number]> = [
  ["iron_sword", 1], ["iron_pickaxe", 1], ["stone_pickaxe", 2], ["netherrack", 64], ["netherrack", 62], ["cooked_beef", 17], ["cooked_mutton", 17], ["soul_soil", 10],
  ["soul_sand", 8], ["blaze_rod", 7], ["shield", 2], ["water_bucket", 1], ["cherry_door", 3], ["crafting_table", 1], ["iron_helmet", 1], ["birch_log", 4]
];

async function layTheRim(): Promise<void> {
  const t0 = Date.now();
  await nether(`forceload add ${RK.x0} ${RK.z0} ${RK.x1} ${RK.z1}`);
  // The lid first (the chunks loaded for it), so that nothing over the box falls in while the lay clears it.
  for (const until = Date.now() + 120_000; ; ) {
    const out = await nether(`fill ${RK.x0} ${RIM_LID_Y} ${RK.z0} ${RK.x1} ${RIM_LID_Y} ${RK.z1} minecraft:netherrack`).catch((e: unknown) => String(e));
    if (!/not loaded/i.test(out) || Date.now() > until) break;
    await sleep(500);
  }
  await laySite((c) => nether(c), RIM_SITE);
  await nether(`kill @e[type=!minecraft:player,${RIM_BOX}]`);
  await nether(`execute positioned ${RIM_STANDS.rim.x} ${RIM_STANDS.rim.y} ${RIM_STANDS.rim.z} run kill @e[type=minecraft:ghast,tag=!${TAG},distance=..${FOREIGN_RANGE}]`).catch(() => "");
  console.log(`${TAG}: laid z24e's shelf in ${Math.round((Date.now() - t0) / 1000)} s`);
}

async function kitRim(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [item, count] of RIM_KIT) await arena.cmd(`give {bot} minecraft:${item} ${count}`);
  await arena.cmd("give {bot} minecraft:shield 1");
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  await eventually(() => arena.bot.inventory.slots[8]?.name === "iron_boots", "the armour on");
  await arena.bot.equip(arena.bot.inventory.items().find((i) => i.name === "iron_sword")!, "hand").catch(() => undefined);
}

async function toStand(at: Vec3Like): Promise<void> {
  const bot = arena.bot;
  await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${at.x} ${at.y} ${at.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05, "at the stand", 30000);
  await eventually(() => bot.entity.onGround, "on the shelf", 10000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 5000).catch(() => undefined);
}

/** 24b2: z24e's wait on the shelf under a ghast in the lake (the header's `rim` and `shelf`). */
async function rimCase(name: string, rep: number, stand: Vec3Like): Promise<void> {
  const bot = arena.bot;
  await layTheRim();
  await kitRim();
  await toStand(stand);
  const w = watch();
  const notes: string[] = [];
  arena.body.reflexes.start();
  await sleep(1000);
  const at = (): string => `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`;
  const stood = at();
  // The ghast over the lake, the bot turned to it (the run's sound turn at 8107.69), a program standing (the model's turn).
  await nether(`summon minecraft:ghast ${RIM_GHAST_UP.x} ${RIM_GHAST_UP.y} ${RIM_GHAST_UP.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
  await bot.lookAt(new Vec3(RIM_GHAST_UP.x, RIM_GHAST_UP.y + GHAST_EYE, RIM_GHAST_UP.z), true);
  await sleep(300);
  const standing = arena.body.runProgram("await mc.wait(20000); return 'waited';", { timeoutMs: 25000 }).catch(() => null);
  await sleep(800);
  // Its first shot, seen over the lake (the run's 8108.18, hit back).
  const first = await fire(w, RIM_GHAST_UP);
  await eventually(() => first.gone !== null, "the first fireball gone", 6000).catch(() => undefined);
  await sleep(300);
  // The ghast into the lake (the run's: from y 38.7 over it at 8100.56 to 24.8 in it at 8111.72).
  await nether(`kill @e[type=minecraft:ghast,tag=${TAG}]`).catch(() => undefined);
  await nether(`summon minecraft:ghast ${RIM_GHAST.x} ${RIM_GHAST.y} ${RIM_GHAST.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
  // The model's next turn: the program standing given up if no reaction cut it.
  if (arena.body.busy) arena.body.interrupt("the model's next program");
  await Promise.race([standing, sleep(5000)]);
  const waitStand = at();
  const firstRead = shotsRead(w)[0];
  if (bot.health <= 0) {
    w.stop();
    result(name, rep, { died: true, stood, firstShot: firstRead, note: "died at the first shot" });
    await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
    return;
  }
  // The model's mc.wait(8000), run again at once each time it ends (the run's model: the wait again after each cut).
  let stopped = false;
  let waits = 0;
  let waitStart = 0;
  let waiting: Promise<unknown> = Promise.resolve();
  const waitOn = (): void => {
    if (stopped || bot.health <= 0) return;
    waits += 1;
    if (waitStart === 0) waitStart = Date.now();
    waiting = arena.body
      .runProgram("await mc.wait(8000); return 'waited';", { timeoutMs: 20000 })
      .then((r) => {
        for (const e of r.events ?? []) if (e.type === "reflex" && (e as { name?: string }).name === "ghast_wait") notes.push(`${r2((((e as { t?: number }).t ?? Date.now()) - w.t0) / 1000)}s ${(e as { detail?: string }).detail ?? ""}`);
      })
      .catch(() => null)
      .then(() => waitOn());
  };
  waitOn();
  let next = waitStart + RIM_FIRST_MS;
  for (let i = 0; i < RIM_SHOTS && bot.health > 0; i++) {
    await sleep(Math.max(0, next - Date.now()));
    const last = w.shots[w.shots.length - 1];
    if (last) await eventually(() => last.gone !== null, "the last fireball gone", 3000).catch(() => undefined);
    await ghastThere(RIM_GHAST);
    if (bot.health <= 0) break;
    const shot = await fire(w, RIM_GHAST);
    next = shot.fired + RIM_EVERY_MS;
  }
  const until = Date.now() + AFTER_MS;
  while (Date.now() < until && bot.health > 0) await sleep(200);
  stopped = true;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.body.interrupt("the rep's end");
  stopNavigation(bot);
  await Promise.race([waiting, sleep(5000)]);
  const { died, falls: fell } = w.stop();
  const shots = shotsRead(w);
  const lake = shots.slice(1);
  const steps = w.ended.filter((r) => / stepped [\d.]+ /.test(r.outcome)).map((r) => `${r2((r.t - w.t0) / 1000)}s ${r.name} ${r.at}: ${r.outcome}`);
  result(name, rep, {
    died,
    stood,
    waitStand,
    lavaTicks: w.lavaTicks,
    falls: fell,
    minHealth: r1(w.minHealth),
    waits,
    answered: lake.filter((s) => s.answeredInTime).length,
    hit: lake.filter((s) => (s.hits as unknown[]).length > 0).length,
    rimSteps: notes.filter((n) => / stepped [\d.]+ to /.test(n)).length,
    notes,
    steps,
    firstShot: firstRead,
    shots: lake,
    turns: w.turns.map((b) => `${r2((b.t - w.t0) / 1000)}s ${b.what}`),
    started: w.started.map((r) => `${r2((r.t - w.t0) / 1000)}s ${r.name} ${r.at} h${r.h}: ${r.why}`),
    ended: w.ended.map((r) => `${r2((r.t - w.t0) / 1000)}s ${r.name} ${r.at}: ${r.outcome}`),
    programs: w.programs.map((p) => `${r2((p.t - w.t0) / 1000)}s ${p.what}`),
    hurts: w.hurts.map((h) => `${r2((h.t - w.t0) / 1000)}s ${h.type} h${h.h}`),
    escapes: w.escapes.slice(0, 4).map((e) => `${r2((e.t - w.t0) / 1000)}s ${e.what}`),
    shotTimes: w.shots.map((s) => `#${s.n} fired ${r2((s.fired - w.t0) / 1000)}s came ${s.spawned ? r2((s.spawned - w.t0) / 1000) : "-"}s gone ${s.gone ? r2((s.gone - w.t0) / 1000) : "-"}s at ${s.goneAt ?? "-"} the bot at ${s.botAt ?? "-"}${PATH ? `; ${s.path.join(" ")}` : ""}`)
  });
  await nether(`kill @e[type=!minecraft:player,${RIM_BOX}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  if (CHECK) {
    assert.ok(!died, "alive");
    assert.ok(!fell.some((f) => /lava/.test(f)) && w.lavaTicks === 0, `no fall into the lava: ${fell.join("; ")}`);
  }
}

for (const [name, stand] of Object.entries(RIM_STANDS)) {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const a of ARMS2) {
      test(`${name} ${rep} (${ARM}/${a}): z24e's shelf, ${name === "rim" ? "at its south rim" : "the run's stand of the wait"}, the model's mc.wait(8000) under a ghast in the lake firing ${RIM_SHOTS} times 3 s apart: no fall into the lava`, { skip: !want(name), timeout: 300_000 }, async () => {
        setArm24b2(a);
        await rimCase(name, rep, stand);
      });
    }
  }
}

/** 24b2, the drill's own check (`rimsky`): what of the test world lies over z24e's box, and the box's lava over the lake after the lay. */
test("rimsky: the test world over z24e's box, the box's lava over the lake", { skip: !want("rimsky"), timeout: 180_000 }, async () => {
  const bot = arena.bot;
  await layTheRim();
  await toStand(RIM_STANDS.shelf);
  await sleep(1000);
  const scan = (y0: number, y1: number): string => {
    const names = new Map<string, number>();
    const lava: string[] = [];
    for (let x = RK.x0; x <= RK.x1; x++) {
      for (let z = RK.z0; z <= RK.z1; z++) {
        for (let y = y0; y <= y1; y++) {
          const b = bot.blockAt(new Vec3(x, y, z));
          if (!b) {
            names.set("(unloaded)", (names.get("(unloaded)") ?? 0) + 1);
            continue;
          }
          if (b.name === "air" || b.name === "cave_air") continue;
          names.set(b.name, (names.get(b.name) ?? 0) + 1);
          if (b.name === "lava" && lava.length < 40) lava.push(`${x},${y},${z}:${b.metadata}`);
        }
      }
    }
    return `${[...names].map(([n, c]) => `${n} ${c}`).join(", ")}; lava ${lava.join(" ")}`;
  };
  // The fixture's own lava over the lake's top (y 32 up): what the lay should hold.
  let fixtureLava = 0;
  for (const [y, , runs] of RIM_SITE.rows) if (y >= 32) for (const [, length, i] of runs) if (/lava/.test(RIM_SITE.palette[i])) fixtureLava += length;
  console.log(`RIMSKY the fixture's lava from y 32 up: ${fixtureLava}`);
  console.log(`RIMSKY over the box (y ${RIM_LID_Y} to 126) at the lay: ${scan(RIM_LID_Y, 126)}`);
  console.log(`RIMSKY in the box over the lake (y 32 to ${RK.y1}) at the lay: ${scan(32, RK.y1)}`);
  await sleep(15000);
  console.log(`RIMSKY over the box after 16 s: ${scan(RIM_LID_Y, 126)}`);
  console.log(`RIMSKY in the box over the lake after 16 s: ${scan(32, RK.y1)}`);
});
