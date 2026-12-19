// Round 29a on the server (docs/phases/29a.md; blazeRim.ts farRimKnobs): z29a's death (snap-6eb85cfd, test server, 112.1 min, the
// Nether, "tried to swim in lava"; a golden helmet, iron chest, legs and boots, a shield in the off hand, an iron sword, 7 blaze rods).
// mc.pearlHunt's walk had come down a spine of single soul soil blocks over the lava sea and towered the bot 6 cobblestones up from
// it, (-45, 49..54, -41), and dug the top back: it stood on the tower's top (-44.5, 54, -40.5), one wide, open on every side, the
// spine 5 under, the lava 22 under,
// looking straight down (F3: facing south, pitch 90). Blaze #18503 by the fortress (-80, 59, -64.2), 43 off with an open line to the
// bot, fired its salvos for 45 s: the first hit (shield down, no reaction) pushed the bot 0.7 toward the edge (sneak held there);
// then nothing for 44 s (the rim watch reads blazes within 32 only, blazeRim.ts blazeAtRim; a shot 43 off is not heard, farBlaze.ts
// SHOT_HEARD_RANGE 32; the head down, no fireball and no charge seen); the next salvo's hit started take_cover ("shot at by blaze
// from 43 blocks"), its walk back the way it came (10v) to the tower's south edge for a drop of 5 onto the spine, and the salvo's
// next hit carried the bot off the top past the spine, 26 down into the lava.
// The place: the fixture 29a-z29a-pillar (the run's Nether region file after the death, read offline), laid where it lies in the
// test server's Nether, with what the fall put there taken out (BEFORE: the block placed under the bot at the edge, the clutch's).
// A lid over the box. mob_griefing off (a fireball that misses leaves no fire; the push is the same), put back after.
// Each rep: the bot on the tower's top facing south and straight down (the run's look), z29a's kit, health 20, the model's rhythm
// (mc.wait 6 s, a turn of 8 s, again, as 11y's drill). Cases (BLAZE29A, a comma list, blaze and shots by default):
//   blaze   the blaze with its AI where the run's fired from (kept there), its salvos with vanilla's spread; BLAZE29A_MS (60 s).
//   shots   the blaze without AI there (it does not fire), the drill's volleys from its muzzle at the bot's middle (three, 0.3 s
//           apart, every 8 s from 2 s on), each fireball the blaze's (its Owner: the hit names it, its spawn too); the shot's
//           sound at the blaze (not heard 43 off); BLAZE29A_SHOTS_MS (30 s). Every volley whole: the first volley's second
//           hit comes 0.6 s after its first, before any answer to the first (the bot in the air from its push 0.4 s of that).
//   first   the same, the first volley one fireball (the run's first salvo: one hit, the other two wide), the volleys of three
//           after it; what comes after a first hit (not in the default; BLAZE29A=first).
// Arms (BLAZE29A_ARMS, default "line,range,fix", by turns within a rep): line, farRimKnobs all off; range, `far` only (the rim
// watch reads a blaze up to 48 that shot at the bot; the coordinator's reading); fix, `far` and `face`.
// The way there (BLAZE29A_CLIMB): "off" (default), the bot put on the top and the reflexes started there: no trail, so no way back
// off the top is read (the run's 44 s on it after the first hit: take_cover did not start then). "on": the tower's five blocks taken out, the reflexes started with the bot on the soul
// soil land north-west of the tower (-50.5, 51, -31.5; the run's state at 6654 s: (-50, 51, -32)), put along the spine of single
// soul soil blocks the run's walk came down (WAY, 300 ms a point) to the tower's foot (-44.5, 49, -40.5), then the tower set block by
// block with the bot put on each, as the run's walk towered: the reflexes' trail is the run's way (take_cover's way back,
// reflexes.ts offTheEdgeFirst: after the first hit it walks the bot back down the spine to the land), the blaze summoned after.
// One MEASURE line a rep: dead, falls into the lava, hits, blocks, each fireball near the bot (seen how far, the shield, the look
// off the blaze), the reactions, the rim watch's and the turns' lines. BLAZE29A_REPS (default 3). BLAZE29A_ASSERT=1 asserts the
// fix arm: alive, no fall into the lava.
// Run (one server-test job, a test server of its own):
//   BLAZE29A=blaze BLAZE29A_REPS=3 npm run test:file -- --keep src/body/blazeRim29a.itest.ts
//   BLAZE29A=blaze BLAZE29A_CLIMB=on BLAZE29A_ARMS=line,fix npm run test:file -- --keep src/body/blazeRim29a.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { farRimKnobs } from "./blazeRim";
import { forgetBlazeShots } from "./farBlaze";
import { recordFalls, type FallRecord } from "./fallLog";
import { soundName } from "./hearing";
import { inLavaNow } from "./lavaEscape";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetShotsHeard } from "./shotSight";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, siteCells, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.BLAZE29A ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => (ONLY.length === 0 ? name !== "first" : ONLY.includes(name));
const ARMS = (process.env.BLAZE29A_ARMS ?? "line,range,fix").split(",").filter(Boolean);
const REPS = Number(process.env.BLAZE29A_REPS ?? 3);
const CHECK = process.env.BLAZE29A_ASSERT === "1";
const BLAZE_MS = Number(process.env.BLAZE29A_MS ?? 60000);
const SHOTS_MS = Number(process.env.BLAZE29A_SHOTS_MS ?? 30000);
const TAG = "blaze29a";
const CLIMB = (process.env.BLAZE29A_CLIMB ?? "off").trim() === "on";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const falls: FallRecord[] = [];
let deaths = 0;
let griefing: string | null = null;
/** The bot's own velocity packets, read raw (blocks a tick). */
const pushes: Array<{ t: number; x: number; y: number; z: number }> = [];
/** The trace's lines of the rim watch and of the turns (bot events), with their time. */
const lines: Array<{ t: number; what: string }> = [];

/** The tower's top where the bot stood (on (-45, 53, -41)), and the blaze where it fired from. */
const TOP = { x: -44.5, y: 54, z: -40.5 };
const BLAZE_AT = { x: -80, y: 59, z: -64.2 };
/** The fall put these there (z29a's hotbar: 30 cobblestone on the top, 28 after the fall): before it they were air. */
const BEFORE: Record<string, string> = { "-45,53,-40": "minecraft:air", "-45,50,-39": "minecraft:air" };

/** The fixture with cells set (BEFORE); ghastRim26d.itest.ts's helper. */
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
  const cells = new Int32Array(W * (K.y1 - K.y0 + 1) * D).fill(-1);
  const at = (x: number, y: number, z: number): number => ((y - K.y0) * D + (z - K.z0)) * W + (x - K.x0);
  for (const [y, z, runs] of f.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[at(K.x0 + dx + k, y, z)] = i;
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

const SITE = withCells(readSite("29a-z29a-pillar"), BEFORE);
const K = SITE.kept;
const BOX = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 20},dz=${K.z1 - K.z0}`;
/** Ghasts, piglins and the rest of the test world's Nether within 100 of the place (the lava sea is open). */
const ROUND = `x=${K.x0 - 60},y=0,z=${K.z0 - 60},dx=${K.x1 - K.x0 + 120},dy=128,dz=${K.z1 - K.z0 + 120}`;

function setArm(arm: string): void {
  farRimKnobs.far = arm !== "line";
  farRimKnobs.face = arm === "fix";
}

before(async () => {
  arena = await openArena("BlazeRim29aBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  for (const event of ["blaze_rim", "sound_turn"]) arena.bot.on(event as never, ((what: unknown) => void lines.push({ t: Date.now(), what: `${event}: ${String(what).slice(0, 300)}` })) as never);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  const was = await arena.cmd("gamerule mob_griefing");
  griefing = /true/.test(was) ? "true" : "false";
  console.log(`${TAG}: ${was.trim()}; ${(await arena.cmd("gamerule mob_griefing false")).trim()}`);
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("entity_velocity", (p) => {
    const v = p.velocity as { x: number; y: number; z: number } | undefined;
    if (!arena.bot.entity || p.entityId !== arena.bot.entity.id || !v) return;
    if (Math.hypot(v.x, v.z) >= 0.05) pushes.push({ t: Date.now(), x: v.x, y: v.y, z: v.z });
  });
  const t0 = Date.now();
  await laySite((c) => nether(c), SITE);
  // The box's lid, once its chunks are loaded (laySite's forceload): the test world's Nether over the box kept out of it.
  console.log(`${TAG}: the lid: ${(await nether(`fill ${K.x0} ${K.y1 + 1} ${K.z0} ${K.x1} ${K.y1 + 1} ${K.z1} minecraft:netherrack`)).trim()}`);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  console.log(`${TAG}: laid z29a's place in ${Math.round((Date.now() - t0) / 1000)} s`);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  setArm("fix");
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (griefing) await arena?.cmd(`gamerule mob_griefing ${griefing}`).catch(() => undefined);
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
  forgetBlazeShots(arena.bot);
});

/** z29a's kit at the death: a golden helmet, iron chest, legs and boots, a shield in the off hand, the cobblestone held; the rest of its inventory (the run's state at 6654 s: its 3 doors, else early_gear crafts some and walks off the tower to set a table down). */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [slot, item, n] of [[0, "stone_pickaxe", 1], [1, "iron_pickaxe", 1], [2, "cooked_porkchop", 14], [4, "crafting_table", 2], [5, "cooked_chicken", 4], [7, "iron_sword", 1], [8, "cobblestone", 30]] as const) {
    await arena.cmd(`item replace entity {bot} hotbar.${slot} with minecraft:${item} ${n}`);
  }
  for (const [item, n] of [["netherrack", 49], ["nether_bricks", 46], ["cooked_beef", 10], ["gravel", 16], ["oak_log", 23], ["blaze_rod", 7], ["water_bucket", 1], ["acacia_boat", 2], ["shield", 2], ["acacia_door", 3], ["coal", 6], ["light_gray_wool", 1], ["feather", 9], ["stick", 3], ["gold_nugget", 19], ["brown_wool", 2], ["furnace", 1], ["raw_iron", 2], ["iron_helmet", 1], ["bone", 3], ["iron_ingot", 4]] as const) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.slots[44]?.name === "cobblestone", "the kit on", 10000);
  bot.setQuickBarSlot(8);
}

async function vitals(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
}

/** The place as the client sees it against the fixture as laid (by name; cave air as air): the cells that differ, a few of them. */
function placeDiff(): string {
  const bot = arena.bot;
  const name = (s: string): string => {
    const n = s.replace(/^minecraft:/, "").replace(/\[.*$/, "");
    return n === "cave_air" || n === "void_air" ? "air" : n;
  };
  const some: string[] = [];
  let n = 0;
  for (const { p, state } of siteCells(SITE)) {
    const b = bot.blockAt(p);
    if (!b || name(b.name) === name(state)) continue;
    n++;
    if (some.length < 10) some.push(`(${p.x},${p.y},${p.z}) ${name(state)}>${name(b.name)}`);
  }
  return `the place against the fixture: ${n} cells differ${n ? ` (${some.join("; ")})` : ""}`;
}

/** On the tower's top facing south and straight down (the run's look: F3 yaw 0, pitch 90), the place as laid put back first. */
async function toTheTop(): Promise<void> {
  const bot = arena.bot;
  const there = (): boolean => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - TOP.x) < 0.05 && Math.abs(bot.entity.position.z - TOP.z) < 0.05;
  await nether(`tp ${bot.username} ${TOP.x} ${TOP.y} ${TOP.z} 0 90`);
  await eventually(there, "on the top", 30000);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z))), "the place's chunks at the client", 30000);
  await sleep(800);
  const set = await patchSite((c) => nether(c), SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells; ${placeDiff()}`);
  await nether(`tp ${bot.username} ${TOP.x} ${TOP.y} ${TOP.z} 0 90`);
  await eventually(() => there() && bot.entity.onGround && Math.abs(bot.entity.pitch + Math.PI / 2) < 0.05, "on the top, looking down", 10000);
}

/** The tower the run's walk built on the spine (cobblestone), the top's block the last. */
const TOWER = [49, 50, 51, 52, 53].map((y) => ({ x: -45, y, z: -41 }));
/** The run's way from the land north-west down the spine of soul soil to the tower's foot (feet; the fixture's tops). */
const WAY = [
  { x: -50.5, y: 51, z: -31.5 },
  { x: -49.5, y: 51, z: -32.5 },
  { x: -48.5, y: 51, z: -33.5 },
  { x: -47.5, y: 51, z: -34.5 },
  { x: -46.5, y: 51, z: -35.5 },
  { x: -46.5, y: 51, z: -36.5 },
  { x: -46.5, y: 50, z: -37.5 },
  { x: -45.5, y: 50, z: -38.5 },
  { x: -44.5, y: 50, z: -38.5 },
  { x: -44.5, y: 49, z: -39.5 },
  { x: -44.5, y: 49, z: -40.5 }
];

/** 29a's way up (CLIMB): the tower taken out, the bot at its foot, the reflexes on, then the tower set block by block under it. */
async function climb(): Promise<void> {
  const bot = arena.bot;
  for (const c of TOWER) await nether(`setblock ${c.x} ${c.y} ${c.z} minecraft:air`);
  const [start, ...way] = WAY;
  await nether(`tp ${bot.username} ${start.x} ${start.y} ${start.z} 150 30`);
  await eventually(() => Math.abs(bot.entity.position.x - start.x) < 0.05 && Math.abs(bot.entity.position.z - start.z) < 0.05 && bot.entity.onGround, "on the land north-west", 10000);
  arena.body.reflexes.start();
  await sleep(600);
  for (const w of way) {
    await nether(`tp ${bot.username} ${w.x} ${w.y} ${w.z} 150 30`);
    await sleep(300);
  }
  for (let k = 1; ; k++) {
    try {
      await eventually(() => Math.abs(bot.entity.position.x - TOP.x) < 0.05 && Math.abs(bot.entity.position.y - TOWER[0].y) < 0.05 && Math.abs(bot.entity.position.z - TOP.z) < 0.05 && bot.entity.onGround, "at the tower's foot", 3000);
      break;
    } catch (error) {
      const p = bot.entity.position;
      console.log(`${TAG}: not at the tower's foot (try ${k}): at (${r2(p.x)},${r1(p.y)},${r2(p.z)}), reacting ${arena.body.reflexes.reacting ?? "-"}`);
      if (k >= 3) throw error;
      await nether(`tp ${bot.username} ${TOP.x} ${TOWER[0].y} ${TOP.z} 150 30`);
    }
  }
  for (const c of TOWER) {
    await nether(`setblock ${c.x} ${c.y} ${c.z} minecraft:cobblestone`);
    await nether(`tp ${bot.username} ${TOP.x} ${c.y + 1} ${TOP.z} 0 90`);
    await sleep(300);
  }
  // On the top, looking down (the run's look after its dig): put so again where a reaction turned the head meanwhile.
  const onTop = (): boolean => Math.abs(bot.entity.position.x - TOP.x) < 0.05 && Math.abs(bot.entity.position.y - TOP.y) < 0.05 && Math.abs(bot.entity.position.z - TOP.z) < 0.05 && bot.entity.onGround && Math.abs(bot.entity.pitch + Math.PI / 2) < 0.05;
  for (let k = 1; ; k++) {
    try {
      await eventually(onTop, "on the top again, looking down", 3000);
      break;
    } catch (error) {
      const p = bot.entity.position;
      console.log(`${TAG}: not on the top looking down (try ${k}): at (${r2(p.x)},${r1(p.y)},${r2(p.z)}) pitch ${r2(bot.entity.pitch)}, reacting ${arena.body.reflexes.reacting ?? "-"}`);
      if (k >= 3) throw error;
      await nether(`tp ${bot.username} ${TOP.x} ${TOP.y} ${TOP.z} 0 90`);
    }
  }
  await sleep(400);
  console.log(`${TAG}: climbed the tower, the reflexes on since its foot`);
}

/** The blaze's UUID as the Owner of the drill's fireballs ("Owner:[I;...]," or "" when not read). */
let owner = "";

async function theBlaze(ai: boolean): Promise<void> {
  const bot = arena.bot;
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  await nether(`kill @e[type=!minecraft:player,type=!minecraft:item,${ROUND}]`).catch(() => undefined);
  await nether(`summon minecraft:blaze ${BLAZE_AT.x} ${BLAZE_AT.y} ${BLAZE_AT.z} {NoAI:${ai ? 0 : 1}b,PersistenceRequired:1b,Tags:["${TAG}"],Rotation:[-56f,0f]}`);
  await eventually(() => Object.values(bot.entities).some((e) => e.name === "blaze"), "the blaze at the client", 8000);
  const out = await nether(`data get entity @e[type=minecraft:blaze,tag=${TAG},limit=1] UUID`).catch(() => "");
  const m = /\[I;\s*(-?\d+),\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\]/.exec(out);
  owner = m ? `Owner:[I;${m[1]},${m[2]},${m[3]},${m[4]}],` : "";
}

/** A blaze's small fireball from its muzzle (vanilla: half its height and 0.5 up) at the bot's middle: 0.1 a tick along, acceleration 0.1. */
async function fireAtBot(): Promise<void> {
  const bot = arena.bot;
  if (!bot.entity) return;
  const from = { x: BLAZE_AT.x, y: BLAZE_AT.y + 1.4, z: BLAZE_AT.z };
  const to = { x: bot.entity.position.x, y: bot.entity.position.y + 0.9, z: bot.entity.position.z };
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  const n = Math.hypot(d.x, d.y, d.z);
  const m = (v: number): string => `${((v / n) * 0.1).toFixed(5)}d`;
  await nether(`playsound minecraft:entity.blaze.shoot hostile @a ${BLAZE_AT.x.toFixed(2)} ${BLAZE_AT.y.toFixed(2)} ${BLAZE_AT.z.toFixed(2)} 2 1`);
  await nether(`summon minecraft:small_fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {${owner}Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d}`);
}

interface Watch {
  started: string[];
  ended: string[];
  programs: string[];
  falls: string[];
  lowest: number;
  minHealth: number;
  died: boolean;
  pushes: string[];
  /** Each small fireball that came within 3 of the bot's middle: hit (the hurt) or blocked (the shield's sound) or by. */
  shots: string[];
  hits: number;
  blocked: number;
  /** Small fireballs seen at the client in all (the blaze's salvos, the misses too). */
  fireballs: number;
  lines: string[];
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const pushes0 = pushes.length;
  const lines0 = lines.length;
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r2(bot.entity.position.x)},${r1(bot.entity.position.y)},${r2(bot.entity.position.z)})` : "(?)");
  let current: string | null = null;
  let upSince = 0;
  let lastBlock = 0;
  const w: Watch = { started: [], ended: [], programs: [], falls: [], lowest: bot.entity.position.y, minHealth: bot.health, died: false, pushes: [], shots: [], hits: 0, blocked: 0, fireballs: 0, lines: [], stop: () => undefined };
  const near = new Map<number, { first: number; firstAt: number; last: Vec3Like; v: Vec3Like | null }>();
  const hitBy = new Set<number>();
  const onStart = (d: { name: string; why: string }): void => {
    current = d.name;
    w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 220)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    current = null;
    w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 300)}`);
  };
  const middle = (): Vec3Like => ({ x: bot.entity.position.x, y: bot.entity.position.y + 0.9, z: bot.entity.position.z });
  const dist = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const onMoved = (e: Entity): void => {
    if (e.name !== "small_fireball" || !e.position) return;
    const n = near.get(e.id);
    const v = e.velocity && Math.hypot(e.velocity.x, e.velocity.y, e.velocity.z) >= 0.05 ? e.velocity.clone() : n ? { x: e.position.x - n.last.x, y: e.position.y - n.last.y, z: e.position.z - n.last.z } : null;
    if (!n) {
      w.fireballs += 1;
      near.set(e.id, { first: Date.now(), firstAt: r1(dist(e.position, middle())), last: e.position.clone(), v });
    } else {
      n.last = e.position.clone();
      if (v) n.v = v;
    }
  };
  const missOf = (p: Vec3Like, v: Vec3Like | null): number => {
    const m = middle();
    const to = { x: m.x - p.x, y: m.y - p.y, z: m.z - p.z };
    if (!v) return dist(p, m);
    const s = Math.hypot(v.x, v.y, v.z);
    if (s < 1e-6) return dist(p, m);
    const along = (to.x * v.x + to.y * v.y + to.z * v.z) / s;
    if (along < -1) return Infinity;
    return Math.sqrt(Math.max(0, dist(p, m) ** 2 - along * along));
  };
  const onGone = (e: Entity): void => {
    if (e.name !== "small_fireball") return;
    const n = near.get(e.id);
    near.delete(e.id);
    const id = e.id;
    const miss = n ? missOf(n.last, n.v) : Infinity;
    if (!n || (miss > 2 && !hitBy.has(id))) return;
    const goneAt = Date.now();
    const shield = bot.usingHeldItem ? `up ${upSince ? Date.now() - upSince : "?"} ms` : "down";
    // The look's way across against the way to the blaze (degrees; the shield blocks what comes from within 90 of the look), and
    // the look's pitch (90: straight down).
    const look = { x: -Math.sin(bot.entity.yaw), z: -Math.cos(bot.entity.yaw) };
    const off = (p: Vec3Like): number => {
      const d = { x: p.x - bot.entity.position.x, z: p.z - bot.entity.position.z };
      const n2 = Math.hypot(d.x, d.z) || 1;
      return Math.round((Math.acos(Math.max(-1, Math.min(1, (d.x * look.x + d.z * look.z) / n2))) * 180) / Math.PI);
    };
    const pitch = Math.round((-bot.entity.pitch * 180) / Math.PI);
    const state = `${at()} #${id % 1000} first seen ${n.firstAt} off ${((goneAt - n.first) / 1000).toFixed(2)} s before, its course ${r1(miss)} off the middle, at ${where()} ${bot.entity.onGround ? "ground" : "air"}, shield ${shield}, the look ${off(BLAZE_AT)} off the blaze pitch ${pitch}, ${current ?? "none"}`;
    setTimeout(() => {
      const hurt = hitBy.has(id);
      const block = !hurt && lastBlock >= goneAt - 200;
      if (hurt) w.hits += 1;
      if (block) w.blocked += 1;
      w.shots.push(`${state}: ${hurt ? "HIT" : block ? "blocked" : "by"}`);
    }, 300);
  };
  const client = (bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void; removeListener(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  const onDamage = (p: Record<string, unknown>): void => {
    if (p.entityId !== bot.entity?.id) return;
    const direct = Number(p.sourceDirectId ?? 0) - 1;
    if (bot.entities[direct]?.name === "small_fireball") hitBy.add(direct);
  };
  const onSound = (p: Record<string, unknown>): void => {
    // The shield's block: its sound at the bot (1.21.5's blocks_attacks plays it; no entity event).
    const s = soundName(bot, p.sound as never, p.soundId as number | undefined) ?? "";
    if (!/shield\.block/.test(s) || !bot.entity) return;
    if (Math.hypot(Number(p.x) / 8 - bot.entity.position.x, Number(p.z) / 8 - bot.entity.position.z) <= 2) lastBlock = Date.now();
  };
  const onProgram = (): void => void w.programs.push(`${at()} start ${where()}`);
  const onProgramEnd = (d: { status: string; ms: number }): void => void w.programs.push(`${at()} end ${d.status} after ${d.ms} ms ${where()}`);
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    if (bot.usingHeldItem && !upSince) upSince = Date.now();
    if (!bot.usingHeldItem) upSince = 0;
    w.lowest = Math.min(w.lowest, bot.entity.position.y);
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("program_start" as never, onProgram as never);
  bot.on("program_end" as never, onProgramEnd as never);
  bot.on("entityMoved", onMoved);
  bot.on("entitySpawn", onMoved);
  bot.on("entityGone", onGone);
  bot.on("physicsTick", onTick);
  client.on("sound_effect", onSound);
  client.on("damage_event", onDamage);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("program_start" as never, onProgram as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("entityMoved", onMoved);
    bot.removeListener("entitySpawn", onMoved);
    bot.removeListener("entityGone", onGone);
    bot.removeListener("physicsTick", onTick);
    client.removeListener("sound_effect", onSound);
    client.removeListener("damage_event", onDamage);
    w.died = deaths > deaths0;
    w.falls = falls.slice(falls0).filter((f) => f.blocks >= 3).map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) to (${r1(f.to.x)},${r1(f.to.y)},${r1(f.to.z)}) into ${f.landedIn}`);
    w.pushes = pushes.slice(pushes0).map((p) => `${((p.t - t0) / 1000).toFixed(2)}s (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)})`);
    // The rim watch's lines and the turns, a few of each kind.
    const seen = new Map<string, number>();
    for (const l of lines.slice(lines0)) {
      const kind = l.what.slice(0, 40);
      const k = (seen.get(kind) ?? 0) + 1;
      seen.set(kind, k);
      if (k <= 3) w.lines.push(`${((l.t - t0) / 1000).toFixed(2)}s ${l.what}`);
    }
  };
  return w;
}

/** The model's rhythm: a program standing (mc.wait), the model's turn (no program), again, until `until` (11y's drill's). */
async function rhythm(until: number, programMs: number, turnMs: number): Promise<void> {
  while (Date.now() < until - 500) {
    const left = until - Date.now();
    await arena.body.runProgram(`await mc.wait(${Math.max(500, Math.min(programMs, left - 300))}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => null);
    if (arena.bot.health <= 0) return;
    await sleep(Math.min(turnMs, Math.max(0, until - Date.now())));
    if (arena.bot.health <= 0) return;
  }
}

const CASES = {
  blaze: { ai: true, ms: BLAZE_MS },
  shots: { ai: false, ms: SHOTS_MS },
  first: { ai: false, ms: SHOTS_MS }
} as const;

for (const kind of Object.keys(CASES) as Array<keyof typeof CASES>) {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of ARMS) {
      const c = CASES[kind];
      test(`${kind} ${arm} ${rep}: z29a's tower top over the lava sea, ${c.ai ? "the blaze firing" : "the drill's volleys"} from 43 off: no fall into the lava`, { skip: !want(kind), timeout: c.ms + 180_000 }, async () => {
        const bot = arena.bot;
        setArm(arm);
        await kit();
        await toTheTop();
        await vitals();
        if (CLIMB) await climb();
        await theBlaze(c.ai);
        const sweep = setInterval(() => {
          void nether(`kill @e[type=!minecraft:player,type=!minecraft:blaze,type=!minecraft:small_fireball,type=!minecraft:item,${BOX}]`).catch(() => undefined);
          void nether(`kill @e[type=minecraft:blaze,tag=!${TAG},${BOX}]`).catch(() => undefined);
          void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:blaze,type=!minecraft:small_fireball,${ROUND}]`).catch(() => undefined);
          // The blaze back where the run's stood (a blaze with its AI hovers and drifts a little).
          if (c.ai) void nether(`execute as @e[type=minecraft:blaze,tag=${TAG}] at @s if entity @s[distance=1.5..] run tp @s ${BLAZE_AT.x} ${BLAZE_AT.y} ${BLAZE_AT.z}`).catch(() => undefined);
        }, 1500);
        const timers: NodeJS.Timeout[] = [];
        if (!c.ai) for (let t = 2000; t < c.ms - 2000; t += 8000) for (let k = 0; k < (kind === "first" && t === 2000 ? 1 : 3); k++) timers.push(setTimeout(() => void fireAtBot().catch(() => undefined), t + k * 300));
        const start = bot.entity.position.clone();
        console.log(`${TAG}: ${kind} ${arm} ${rep} at (${r2(start.x)},${r1(start.y)},${r2(start.z)}) yaw ${r2(bot.entity.yaw)} pitch ${r2(bot.entity.pitch)} h${r1(bot.health)}, owner ${owner ? "set" : "none"}`);
        const w = watch();
        if (!CLIMB) arena.body.reflexes.start();
        const until = Date.now() + c.ms;
        try {
          if (bot.health > 0) await rhythm(until, 6000, 8000);
        } finally {
          clearInterval(sweep);
          for (const t of timers) clearTimeout(t);
        }
        // A fall under way when the time is up: its end.
        await eventually(() => bot.health <= 0 || (bot.entity.onGround && !inLavaNow(bot)), "on the ground", 12000).catch(() => undefined);
        await sleep(800);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        w.stop();
        const p = bot.entity?.position;
        const intoLava = w.falls.some((f) => / into lava$/.test(f));
        const data = {
          died: w.died,
          intoLava,
          falls: w.falls,
          lowest: r1(w.lowest - TOP.y),
          minHealth: r1(w.minHealth),
          end: p ? `(${r2(p.x)},${r1(p.y)},${r2(p.z)})` : null,
          fireballs: w.fireballs,
          hits: w.hits,
          blocked: w.blocked,
          shots: w.shots,
          pushes: w.pushes.slice(0, 10),
          lines: w.lines,
          started: w.started.slice(0, 30),
          ended: w.ended.slice(0, 30)
        };
        console.log(`MEASURE ${TAG} ${kind} ${arm} ${rep} ${JSON.stringify(data)}`);
        await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
        if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
        if (CHECK && arm === "fix") {
          assert.equal(data.died, false, "alive");
          assert.equal(intoLava, false, `no fall into the lava: ${w.falls.join("; ")}`);
        }
      });
    }
  }
}
