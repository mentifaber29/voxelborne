// Round 30f on the server (docs/phases/30f.md): z30f's death (snap-22754d68, 117.9 min, the Nether, "tried to swim in lava"; a
// golden helmet, iron chest, legs and boots, a shield in the off hand, a diamond sword, health 20). mc.findFortress's straight
// run hopped on "through" (fortressSearch.ts crossWatching) from (-911, 41, -442): the walk towered the bot 7 up on the west rim
// of a netherrack promontory over a lava lake (the pillar (-920, 42..48, -432)) and bridged three blocks west from its top at
// y 48; at the bridge's end (-922.5, 49, -431.5), 17 over the lake's top, the plugin held its path and gave no key for about 3 s:
// nav.ts's watchdog planned it again "to the middle" once (wedged_replan) and it wedged again. Ghast #19785 at (-864.1, 59.4,
// -418.1), 60 off to the east, behind the bot (it faced west), fired; its shot was heard and nothing turned to it, and its
// fireball, never seen, hit the bot: the push carried it 3.5 west off the bridge and 21.9 down into the lake; escape_lava found
// no footing (the lake runs on under the promontory), dead 6 s on.
// The place: the fixture 30f-z30f-bridge (the run's Nether region file, read offline), laid where it lies in the test server's
// Nether inside a shell of netherrack, its fires out; the pillar and the bridge taken away before the walk (BRIDGE_BEFORE).
// Cases (GHAST30F names them, a comma list; all by default):
//   walk  the walk alone (no ghast) from each of GHAST30F_FROM (default "hop": where the hop began, 15 netherrack, the run's;
//         "end", "top": the bridge's end, the pillar's top, 5), the hop's goTo (GHAST30F_GOAL, default the hop's goal by
//         runHop's reckoning (-930, 49, -442); GHAST30F_RANGE 2) with the search's rules on the plugin's movements (searchWalk:
//         crossWatching's floor and its dearer placed block); watched GHAST30F_WALK_MS (10 s): the wedged plans, the plugin's
//         plans, the keys and the plugin's state as they change. Whether the walk stands where the run's stood.
//   shot  line and fix by turns (GHAST30F_ARMS, default "line,fix", the order turned each rep): the same walk from the first of
//         GHAST30F_FROM; once the bot has stood still with no key, the plugin moving, GHAST30F_STILL_MS (600) on the rim (feet at
//         y 47.9 or more, x at GHAST30F_AT_X or west of it: default -921.9, the bridge's end; -919 takes the tower's top too),
//         the run's ghast's fireball fired from its muzzle at the bot's middle (the ghast held still, no AI, silent), then its
//         shot's sound (vanilla's level event 1016 as a sound effect at volume 10; GHAST30F_SOUND_FIRST=1 the sound first, the
//         first jobs' order); watched GHAST30F_CASE_MS (9 s): the turns toward the shot, the reactions, the hurts, the falls, the
//         deaths, and for 2.5 s after the shot the look's angle off the ghast, the fireball's distance and whether it is in the
//         view, read at the ticks' end ("xN": N ticks run at once; GHAST30F_LOOKS=1 also every bot.look of the first 0.8 s and
//         who asked). The arm sets the round's knob: line edgeStepKnobs.wedged off (22754d68), fix on. A rep in which the walk
//         went another way and never stood on the rim fires nothing ("void").
// GHAST30F_REPS (default 1). Run (one server-test job, a test server of its own):
//   GHAST30F=shot GHAST30F_REPS=6 npm run test:file -- --keep src/body/ghastWedge30f.itest.ts
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { DAMAGE_TYPES } from "../eval/hits";
import { setEndRun } from "./bowLock";
import { edgeStepKnobs } from "./edgeStep";
import { recordFalls, type FallRecord } from "./fallLog";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetShotsHeard, projectileInView } from "./shotSight";
import { rimShootersSeeing } from "./blazeRim";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, siteCells, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.GHAST30F ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const ARMS = (process.env.GHAST30F_ARMS ?? "line,fix").split(",").filter(Boolean);
const REPS = Number(process.env.GHAST30F_REPS ?? 1);
const WALK_MS = Number(process.env.GHAST30F_WALK_MS ?? 10000);
const CASE_MS = Number(process.env.GHAST30F_CASE_MS ?? 9000);
const STILL_MS = Number(process.env.GHAST30F_STILL_MS ?? 600);
/** GHAST30F_SOUND_FIRST=1: the shot's sound before its fireball (the first jobs' order); default the fireball first. */
const SOUND_FIRST = process.env.GHAST30F_SOUND_FIRST === "1";
/** GHAST30F_AT_X: the shot only where the bot's x is this or west of it (-919: the tower's top too; -921.9: the bridge's end). */
const AT_X = Number(process.env.GHAST30F_AT_X ?? -921.9);
const RANGE = Number(process.env.GHAST30F_RANGE ?? 2);
const GOAL = (process.env.GHAST30F_GOAL ?? "-930,49,-442").split(",").map(Number);
/** GHAST30F_FROM: where the bot is set, a comma list for the walk case (the shot case the first); "hop" with no other. */
const FROM_LIST = (process.env.GHAST30F_FROM ?? "hop").split(",").filter(Boolean);
const FROM_NAME = FROM_LIST[0];
const TAG = "ghast30f";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const falls: FallRecord[] = [];
let deaths = 0;
let lastEnd = 0;
/** No dodge of a rep within the next one's 9t repeat (15 s) or 12b's pin (20 s). */
const QUIET_MS = 21000;

/** The run's ghast at the hit (the hurt's cause), its eyes 2.6 over it. */
const GHAST = { x: -864.1, y: 59.4, z: -418.1 };
const GHAST_EYE = 2.6;
/** Where the bot stood at the bridge's end (the fall record's first ticks, sneaking, then still), facing west (the result's F3). */
const FROMS: Record<string, Vec3Like & { yaw: number }> = {
  end: { x: -922.2, y: 49, z: -431.5, yaw: 90 },
  top: { x: -919.5, y: 49, z: -431.5, yaw: 90 },
  // Where the hop began (the search's walk to its second pick ended "unreachable" at -911,41,-442), the bridge's cells as before
  // the hop (BRIDGE_BEFORE: the pillar and the bridge the walk put up taken away).
  hop: { x: -910.5, y: 41, z: -441.5, yaw: 90 }
};
const FROM = FROMS[FROM_NAME] ?? FROMS.end;
if (FROM_LIST.length > 1 && FROM_LIST.includes("hop")) throw new Error("GHAST30F_FROM: hop lays the place before the hop, with no other");
/** The bridge's cells the burst took (the fixture has them as air; the walk had placed netherrack). */
const BRIDGE: Record<string, string> = { "-922,48,-432": "minecraft:netherrack", "-923,48,-432": "minecraft:netherrack" };

/** The fixture with cells set (BRIDGE) and its fires out (the burst's, the ground's). */
function withCells(f: SiteFixture, set: Record<string, string>): SiteFixture {
  const K = f.kept;
  const W = K.x1 - K.x0 + 1;
  const D = K.z1 - K.z0 + 1;
  const palette = f.palette.slice();
  const index = (state: string): number => {
    let i = palette.indexOf(state);
    if (i < 0) {
      i = palette.length;
      palette.push(state);
    }
    return i;
  };
  const air = index("minecraft:air");
  const cells = new Int32Array(W * (K.y1 - K.y0 + 1) * D).fill(-1);
  const at = (x: number, y: number, z: number): number => ((y - K.y0) * D + (z - K.z0)) * W + (x - K.x0);
  // The fires out; the gravel as netherrack (laid, it fell through the lake to its floor: 118 cells 18 and more off the stand).
  const rack = index("minecraft:netherrack");
  for (const [y, z, runs] of f.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[at(K.x0 + dx + k, y, z)] = /minecraft:fire\b/.test(f.palette[i]) ? air : /minecraft:gravel\b/.test(f.palette[i]) ? rack : i;
  for (const [c, state] of Object.entries(set)) {
    const [x, y, z] = c.split(",").map(Number);
    cells[at(x, y, z)] = index(state);
  }
  const rows: SiteFixture["rows"] = [];
  for (let y = K.y0; y <= K.y1; y++) {
    for (let z = K.z0; z <= K.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      let last = -2;
      for (let x = K.x0; x <= K.x1; x++) {
        const i = cells[at(x, y, z)];
        if (i < 0) {
          last = -2;
          continue;
        }
        if (i === last) runs[runs.length - 1][1]++;
        else runs.push([x - K.x0, 1, i]);
        last = i;
      }
      rows.push([y, z, runs]);
    }
  }
  return { ...f, palette, rows };
}

/** Before the hop: the pillar (-920, 42..48, -432) and the bridge (-921..-923, 48, -432) the walk put up, as air. */
const BRIDGE_BEFORE: Record<string, string> = Object.fromEntries([
  ...[42, 43, 44, 45, 46, 47, 48].map((y) => [`-920,${y},-432`, "minecraft:air"]),
  ...[-921, -922, -923].map((x) => [`${x},48,-432`, "minecraft:air"])
]);
const SITE = withCells(readSite("30f-z30f-bridge"), FROM_NAME === "hop" ? BRIDGE_BEFORE : BRIDGE);
const K = SITE.kept;
const BOX = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 20},dz=${K.z1 - K.z0}`;

/** fortressSearch.ts crossWatching's rules on the movements for a hop "through": no step below its floor, a placed block dearer. */
function searchWalk(): () => void {
  const bot = arena.bot;
  const m = bot.pathfinder.movements as unknown as { exclusionAreasStep: Array<(block: { position?: Vec3 }) => number>; placeCost: number };
  const floorY = Math.min(34, Math.floor(bot.entity.position.y) - 1);
  const noDeeper = (block: { position?: Vec3 }): number => (block.position && block.position.y < floorY ? 1000 : 0);
  m.exclusionAreasStep.push(noDeeper);
  const place = m.placeCost;
  m.placeCost = Math.max(place, 6);
  return () => {
    const k = m.exclusionAreasStep.indexOf(noDeeper);
    if (k >= 0) m.exclusionAreasStep.splice(k, 1);
    m.placeCost = place;
  };
}

before(async () => {
  arena = await openArena("GhastWedge30fBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  // The run's mode: a dragon run (the bow lock), the vanilla profile.
  setEndRun(arena.bot, true);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  const t0 = Date.now();
  await laySite((c) => nether(c), SITE);
  // A shell of netherrack round the box, one block out (its sides, its top and its floor): the test world's lava beside and over
  // the box ran into it (6579 cells of air the fixture has were lava in the second job's patch), and the lake would run out.
  const shell = [
    `${K.x0 - 1} ${K.y0 - 1} ${K.z0 - 1} ${K.x0 - 1} ${K.y1 + 1} ${K.z1 + 1}`,
    `${K.x1 + 1} ${K.y0 - 1} ${K.z0 - 1} ${K.x1 + 1} ${K.y1 + 1} ${K.z1 + 1}`,
    `${K.x0 - 1} ${K.y0 - 1} ${K.z0 - 1} ${K.x1 + 1} ${K.y1 + 1} ${K.z0 - 1}`,
    `${K.x0 - 1} ${K.y0 - 1} ${K.z1 + 1} ${K.x1 + 1} ${K.y1 + 1} ${K.z1 + 1}`,
    `${K.x0 - 1} ${K.y1 + 1} ${K.z0 - 1} ${K.x1 + 1} ${K.y1 + 1} ${K.z1 + 1}`,
    `${K.x0 - 1} ${K.y0 - 1} ${K.z0 - 1} ${K.x1 + 1} ${K.y0 - 1} ${K.z1 + 1}`
  ];
  for (const box of shell) await nether(`fill ${box} minecraft:netherrack`);
  // Laid again inside the shell: what ran in before it closed is gone.
  await laySite((c) => nether(c), SITE);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  console.log(`${TAG}: laid z30f's bridge in ${Math.round((Date.now() - t0) / 1000)} s`);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  if (arena) setEndRun(arena.bot, false);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await unloadSite((c) => nether(c), SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
  forgetShotsHeard(arena.bot);
});

/**
 * z30f's kit at the death (the state record at -6.4 s): worn, the off hand, and the inventory, netherrack in the hand. From the
 * hop's start (FROM hop) the netherrack it had there (the state record at -31.7 s: 15; the plugin plans no more placed blocks
 * than the bot carries).
 */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["netherrack", FROM_NAME === "hop" ? 15 : 5], ["diamond_sword", 1], ["iron_pickaxe", 2], ["cobbled_deepslate", 3], ["water_bucket", 1], ["cooked_porkchop", 31], ["cooked_beef", 20],
    ["bow", 1], ["arrow", 9], ["iron_helmet", 1], ["spruce_door", 3], ["beef", 8], ["raw_gold", 8], ["birch_planks", 3], ["shield", 2], ["mutton", 12], ["chicken", 8],
    ["iron_ingot", 7], ["stick", 2], ["feather", 15], ["oak_boat", 2], ["flint_and_steel", 1], ["quartz", 1], ["white_wool", 6], ["cooked_chicken", 2]
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "diamond_sword"), "the kit on", 10000);
  const rack = bot.inventory.items().find((i) => i.name === "netherrack");
  if (rack) await bot.equip(rack, "hand").catch(() => undefined);
}

async function vitals(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
}

/** The place as laid (fixture) against what the client sees: the cells that differ, a few of them. */
function placeDiff(): string {
  const bot = arena.bot;
  const name = (s: string): string => {
    const n = s.replace(/^minecraft:/, "").replace(/\[.*$/, "");
    return n === "cave_air" || n === "void_air" ? "air" : n;
  };
  // By kind (the fixture's > the client's) with the kind's y range and its cell nearest the stand.
  const kinds = new Map<string, { n: number; y0: number; y1: number; near: string; d: number }>();
  let n = 0;
  for (const { p, state } of siteCells(SITE)) {
    const b = bot.blockAt(p);
    if (!b || name(b.name) === name(state)) continue;
    n++;
    const kind = `${name(state)}>${name(b.name)}`;
    const k = kinds.get(kind) ?? { n: 0, y0: p.y, y1: p.y, near: "", d: Infinity };
    k.n++;
    k.y0 = Math.min(k.y0, p.y);
    k.y1 = Math.max(k.y1, p.y);
    const d = Math.hypot(p.x - FROM.x, p.y - FROM.y, p.z - FROM.z);
    if (d < k.d) {
      k.d = d;
      k.near = `${p.x},${p.y},${p.z}`;
    }
    kinds.set(kind, k);
  }
  const some = [...kinds.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 8).map(([kind, k]) => `${kind} ${k.n} y ${k.y0}..${k.y1}, nearest (${k.near}) ${Math.round(k.d)} off`);
  return `the place against the fixture: ${n} cells differ${n ? ` (${some.join("; ")})` : ""}`;
}

/** The bot where it stood, the place put back where a rep changed it. */
async function toTheStand(at: Vec3Like & { yaw: number } = FROM): Promise<void> {
  const FROM = at;
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${FROM.x} ${FROM.y} ${FROM.z} ${FROM.yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - FROM.x) < 0.05 && Math.abs(bot.entity.position.z - FROM.z) < 0.05, "at the stand", 30000);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z))), "the place's chunks at the client", 30000);
  await sleep(800);
  const set = await patchSite((c) => nether(c), SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells; ${placeDiff()}`);
  await nether(`tp ${bot.username} ${FROM.x} ${FROM.y} ${FROM.z} ${FROM.yaw} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - FROM.x) < 0.05, "on the bridge", 10000);
}

async function theGhast(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  await nether(`summon minecraft:ghast ${GHAST.x} ${GHAST.y} ${GHAST.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
}

/** A ghast's fireball from the run's ghast's muzzle at the bot's middle (vanilla's: 4 out of its eyes toward the target, 0.1 a tick to start, power 1), its shot's sound first. */
async function fire(): Promise<void> {
  const bot = arena.bot;
  const p = bot.entity.position;
  const eye = new Vec3(GHAST.x, GHAST.y + GHAST_EYE, GHAST.z);
  const d = new Vec3(p.x, p.y + 0.9, p.z).minus(eye).normalize();
  const from = eye.plus(d.scaled(4));
  const ball = `summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {Motion:[${(d.x * 0.1).toFixed(4)}d,${(d.y * 0.1).toFixed(4)}d,${(d.z * 0.1).toFixed(4)}d],acceleration_power:0.1d,ExplosionPower:1b}`;
  const sound = `playsound minecraft:entity.ghast.shoot hostile @a ${GHAST.x} ${GHAST.y} ${GHAST.z} 10 1`;
  // Vanilla sends the shot's level event and the fireball's spawn in the same tick. Two commands come a few ticks apart: the
  // sound first (the first jobs, SOUND_FIRST) left a turn made at the sound done before the fireball was there, the walk's own
  // look taking the head back (one rep); the fireball first (default) has it there when the sound comes, as the run's client had.
  if (SOUND_FIRST) {
    await nether(sound);
    await nether(ball);
  } else {
    await nether(ball);
    await nether(sound);
  }
}

/** After the shot: the look's angle off the ghast's eyes, the fireball's distance and the plugin's path, as they change. */
function lookTrace(): { start(): void; stop(): string[] } {
  const bot = arena.bot;
  const lines: string[] = [];
  let t0 = 0;
  let last = "";
  // Read at the tick's end (a microtask after every physicsTick handler: the look the sight reads, shotSight.ts). mineflayer runs
  // the ticks it is behind by in one go (physics.js doPhysics): a read after two or more is marked "xN" (the looks of the ticks
  // before the last of them were never read, by this or by the sight).
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    if (ticks === 1) queueMicrotask(read);
  };
  const read = (): void => {
    const batch = ticks;
    ticks = 0;
    const e = bot.entity;
    if (!t0 || !e?.position || Date.now() - t0 > 2500 || lines.length >= 300) return;
    const eyes = e.position.offset(0, 1.62, 0);
    const to = new Vec3(GHAST.x, GHAST.y + GHAST_EYE, GHAST.z).minus(eyes).normalize();
    const look = new Vec3(-Math.sin(e.yaw) * Math.cos(e.pitch), Math.sin(e.pitch), -Math.cos(e.yaw) * Math.cos(e.pitch));
    const angle = Math.round((Math.acos(Math.max(-1, Math.min(1, look.dot(to)))) * 180) / Math.PI / 5) * 5;
    const ball = Object.values(bot.entities).find((x) => x.name === "fireball" && x.position);
    const moving = (bot.pathfinder as unknown as { isMoving(): boolean }).isMoving();
    const inView = ball ? (projectileInView(bot, ball) ? " in view" : "") : "";
    const now = `a${angle} ${ball ? `F${Math.round(ball.position.distanceTo(e.position) / 5) * 5}${inView}` : "-"} m${moving ? 1 : 0}`;
    if (now !== last || batch > 1) lines.push(`${((Date.now() - t0) / 1000).toFixed(2)} ${now}${batch > 1 ? ` x${batch}` : ""}`);
    last = now;
  };
  bot.on("physicsTick", onTick);
  // GHAST30F_LOOKS=1: every bot.look of the first 0.8 s after the shot (its angle off the ghast, forced or not, who asked: the
  // first frame of the stack outside node_modules' look itself), each tick marked "|".
  const lookCalls = process.env.GHAST30F_LOOKS === "1";
  const raw = bot.look;
  const angleOf = (yaw: number, pitch: number): number => {
    const e = bot.entity;
    const to = new Vec3(GHAST.x, GHAST.y + GHAST_EYE, GHAST.z).minus(e.position.offset(0, 1.62, 0)).normalize();
    const v = new Vec3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    return Math.round((Math.acos(Math.max(-1, Math.min(1, v.dot(to)))) * 180) / Math.PI);
  };
  const mark = (): void => {
    if (t0 && Date.now() - t0 <= 800) lines.push("|");
  };
  if (lookCalls) {
    bot.look = ((yaw: number, pitch: number, force?: boolean) => {
      if (t0 && Date.now() - t0 <= 800 && lines.length < 200) {
        const who = (new Error().stack ?? "").split("\n").slice(2).map((l) => l.trim()).find((l) => !l.includes("ghastWedge30f")) ?? "?";
        lines.push(`  look a${angleOf(yaw, pitch)}${force ? " forced" : ""} ${who.replace(/^at /, "").replace(/\(.*[\\/]/, "(").slice(0, 70)}`);
      }
      return raw(yaw, pitch, force);
    }) as typeof bot.look;
    bot.prependListener("physicsTick", mark);
  }
  return {
    start: () => {
      t0 = Date.now();
    },
    stop: () => {
      bot.removeListener("physicsTick", onTick);
      if (lookCalls) {
        bot.look = raw;
        bot.removeListener("physicsTick", mark);
      }
      return lines;
    }
  };
}

const KEYS: Array<["forward" | "back" | "left" | "right" | "jump" | "sprint" | "sneak", string]> = [["forward", "f"], ["back", "b"], ["left", "l"], ["right", "r"], ["jump", "j"], ["sprint", "s"], ["sneak", "c"]];

interface Watch {
  t0: number;
  /** The walk's state as it changes: keys, the plugin's moving/mining/building, ground, still. */
  states: string[];
  wedged: string[];
  turns: string[];
  started: string[];
  ended: string[];
  hurts: string[];
  lowest: number;
  minHealth: number;
  /** Since when (ms after t0) the bot stands still with no direction key while the plugin moves; null: not now. */
  stillSince: number | null;
  stop(): { died: boolean; falls: string[] };
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const falls0 = falls.length;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => {
    const p = bot.entity?.position;
    return p ? `(${r2(p.x)},${r2(p.y)},${r2(p.z)})` : "(?)";
  };
  const keys = (): string => KEYS.filter(([k]) => bot.controlState[k]).map(([, l]) => l).join("") || "-";
  const w: Watch = { t0, states: [], wedged: [], turns: [], started: [], ended: [], hurts: [], lowest: bot.entity.position.y, minHealth: bot.health, stillSince: null, stop: () => ({ died: false, falls: [] }) };
  let last = "";
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    w.lowest = Math.min(w.lowest, bot.entity.position.y);
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    const pf = bot.pathfinder as unknown as { isMoving(): boolean; isMining(): boolean; isBuilding(): boolean };
    const v = bot.entity.velocity;
    const still = Math.hypot(v.x, v.z) < 0.01;
    const moving = pf.isMoving();
    const direction = ["forward", "back", "left", "right"].some((k) => bot.controlState[k as "forward"]);
    // The walk wedged as the watchdog reads it (nav.ts, 5q): the path held, nothing dug or placed, no key, on the ground, still.
    if (moving && !direction && !bot.controlState.jump && !bot.controlState.sneak && !pf.isMining() && !pf.isBuilding() && still && bot.entity.onGround) w.stillSince ??= Date.now() - t0;
    else w.stillSince = null;
    const state = `keys ${keys()} m${moving ? 1 : 0}${pf.isMining() ? " mining" : ""}${pf.isBuilding() ? " building" : ""} ${bot.entity.onGround ? "g" : "a"}${still ? " still" : ""}`;
    if (state !== last && w.states.length < 400) w.states.push(`${at()} ${where()} ${state}`);
    last = state;
  };
  const onWedged = (line: string): void => void w.wedged.push(`${at()} ${where()}: ${String(line)}`);
  // The plugin's plans as they change (status, length, first nodes): a partial plan held at the bridge's end (the run's last
  // plan was "partial", the fall record's pathStatus).
  let lastPlan = "";
  const onPlan = (r: { status: string; path: Array<{ x: number; y: number; z: number }> }): void => {
    const plan = `plan ${r.status} ${r.path.length}${r.path.slice(0, 3).map((n) => ` ${Math.floor(n.x)},${Math.floor(n.y)},${Math.floor(n.z)}`).join("")}`;
    if (plan !== lastPlan && w.states.length < 400) w.states.push(`${at()} ${where()} ${plan}`);
    lastPlan = plan;
  };
  const onTurn = (line: string): void => void w.turns.push(`${at()} ${where()} keys ${keys()}: ${String(line).slice(0, 160)}`);
  const onStart = (d: { name: string; why: string }): void => void w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 260)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 260)}`);
  const client = (bot as unknown as { _client: { on(e: string, f: (p: Record<string, number>) => void): void; removeListener(e: string, f: (p: Record<string, number>) => void): void } })._client;
  const onDamage = (p: Record<string, number>): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const t = at();
    const pos = where();
    setTimeout(() => w.hurts.push(`${t} ${DAMAGE_TYPES[p.sourceTypeId] ?? p.sourceTypeId} at ${pos} h${r1(bot.health)}`), 150);
  };
  bot.on("physicsTick", onTick);
  bot.on("wedged_replan" as never, onWedged as never);
  bot.on("path_update" as never, onPlan as never);
  bot.on("sound_turn" as never, onTurn as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  client.on("damage_event", onDamage);
  w.stop = () => {
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("wedged_replan" as never, onWedged as never);
    bot.removeListener("path_update" as never, onPlan as never);
    bot.removeListener("sound_turn" as never, onTurn as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    client.removeListener("damage_event", onDamage);
    return { died: deaths > deaths0, falls: falls.slice(falls0).filter((f) => f.blocks >= 2).map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) to (${r1(f.to.x)},${r1(f.to.y)},${r1(f.to.z)}) into ${f.landedIn}`) };
  };
  return w;
}

const GOTO = `return await mc.goTo({x:${GOAL[0]},y:${GOAL[1]},z:${GOAL[2]}},{range:${RANGE},timeoutMs:30000,bridges:true,boatLowestY:35});`;

/** The hop's walk as a program (the search's rules on the movements while it runs); its end said. */
function walk(w: Watch, out: { program: string }): Promise<void> {
  const undo = searchWalk();
  return arena.body
    .runProgram(GOTO, { timeoutMs: 40000 })
    .then((r) => {
      out.program = `${((Date.now() - w.t0) / 1000).toFixed(1)}s ${r.status} ${(r.error ? JSON.stringify(r.error) : JSON.stringify(r.value ?? "")).slice(0, 240)}`;
    })
    .catch((e) => {
      out.program = `threw ${String(e).slice(0, 200)}`;
    })
    .finally(undo);
}

async function endCase(): Promise<void> {
  arena.body.interrupt("the case's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  await sleep(1000);
  lastEnd = Date.now();
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const fromName of FROM_LIST)
  test(`walk ${fromName} ${rep}: z30f's bridge, the hop's walk on from ${fromName}: whether it stands (no ghast)`, { skip: !want("walk"), timeout: 180_000 }, async () => {
    const bot = arena.bot;
    await kit();
    await toTheStand(FROMS[fromName] ?? FROM);
    await vitals();
    while (Date.now() < lastEnd + 3000) await sleep(200);
    const w = watch();
    arena.body.reflexes.start();
    const out = { program: "" };
    const walking = walk(w, out);
    while (Date.now() - w.t0 < WALK_MS && bot.health > 0) await sleep(100);
    await endCase();
    await walking.catch(() => undefined);
    const end = w.stop();
    const p = bot.entity?.position;
    console.log(`MEASURE ${TAG} walk ${fromName} ${GOAL.join(",")} ${rep} ${JSON.stringify({ died: end.died, falls: end.falls, end: p ? `(${r2(p.x)},${r2(p.y)},${r2(p.z)})` : null, program: out.program, wedged: w.wedged, started: w.started, ended: w.ended, states: w.states })}`);
  });

  // The arms' order turns with each rep (line, fix; fix, line; ...): a rep after one whose ghast_away ran walked another way.
  for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
    test(`shot ${arm} ${rep}: z30f's bridge's end, the walk standing, the ghast's fireball from behind: no fall`, { skip: !want("shot"), timeout: 180_000 }, async () => {
      const bot = arena.bot;
      const wedgedWas = edgeStepKnobs.wedged;
      edgeStepKnobs.wedged = arm === "fix";
      await kit();
      await toTheStand();
      await vitals();
      await theGhast();
      while (Date.now() < lastEnd + QUIET_MS) await sleep(200);
      await sleep(800);
      // The ghasts the client has at the walk's start (11y's tower rule reads them: blazeRim.ts rimShootersSeeing).
      const ghastsAtStart = Object.values(bot.entities)
        .filter((e) => e.name === "ghast")
        .map((e) => `#${e.id} (${r1(e.position.x)},${r1(e.position.y)},${r1(e.position.z)})${(e as { isValid?: boolean }).isValid === false ? " gone" : ""}`);
      const rimShooters = rimShootersSeeing(bot).length;
      const w = watch();
      arena.body.reflexes.start();
      const out = { program: "" };
      const walking = walk(w, out);
      // After the shot, 2.5 s: the look's angle off the ghast's eyes (degrees), the fireball's distance (F), the plugin's path
      // (m1 held), as they change: whether the turn holds or the walk's own look takes the head back.
      const looks = lookTrace();
      // Fired once the walk has held the bot still with no key STILL_MS (the run's: the shot 0.6 s after the bridge step's sneak let go).
      let fired = "";
      let firedAt = 0;
      while (Date.now() - w.t0 < 40000 && bot.health > 0) {
        // Only on the rim's tower or bridge (feet at y 47.9 or more, at AT_X or west of it, the drop to the lake beside):
        // the walk's plan differs from rep to rep, and a stand on the promontory below is no case (its line to the ghast hidden).
        const q = bot.entity.position;
        if (w.stillSince !== null && Date.now() - w.t0 - w.stillSince >= STILL_MS && q.y >= 47.9 && q.x <= AT_X) {
          const p = bot.entity.position;
          firedAt = Date.now() - w.t0;
          fired = `${(firedAt / 1000).toFixed(2)}s at (${r2(p.x)},${r2(p.y)},${r2(p.z)}) yaw ${Math.round((bot.entity.yaw * 180) / Math.PI)}, still ${((firedAt - (w.stillSince ?? firedAt)) / 1000).toFixed(2)} s`;
          looks.start();
          await fire();
          break;
        }
        await sleep(50);
      }
      const t1 = Date.now();
      while (Date.now() - t1 < CASE_MS && bot.health > 0) await sleep(100);
      await sleep(bot.health > 0 ? 500 : 1500);
      await endCase();
      await walking.catch(() => undefined);
      edgeStepKnobs.wedged = wedgedWas;
      const end = w.stop();
      const p = bot.entity?.position;
      const secs = (line: string): number => Number(line.slice(0, line.indexOf("s ")));
      const after = (line: string | undefined): number | null => (line && firedAt ? Math.round((secs(line) - firedAt / 1000) * 100) / 100 : null);
      const data = {
        died: end.died,
        falls: end.falls,
        intoLava: end.falls.some((f) => / into lava$/.test(f)),
        fired: fired || "never (the walk did not stand)",
        ghastsAtStart,
        rimShooters,
        looks: looks.stop(),
        turnAfter: after(w.turns[0]),
        answerAfter: after(w.started.find((l) => / (hit_back|step_aside|ghast_away|shoot_ghast) /.test(l))),
        hurtAfter: after(w.hurts[0]),
        healthLost: r1(20 - w.minHealth),
        lowestY: r1(w.lowest),
        end: p ? `(${r2(p.x)},${r2(p.y)},${r2(p.z)})` : null,
        program: out.program,
        turns: w.turns,
        started: w.started,
        ended: w.ended,
        hurts: w.hurts,
        wedged: w.wedged,
        states: w.states
      };
      console.log(`MEASURE ${TAG} shot ${arm} ${rep} ${JSON.stringify(data)}`);
      await nether(`kill @e[type=minecraft:fireball,${BOX}]`).catch(() => undefined);
    });
  }
}
