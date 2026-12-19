// Round 10f on the server: the look round on entering the Nether and the gaze toward a fortress recognised. The owner,
// 2026-11-25 (translated): watching z10a-s5, the bot never looked toward a big fortress across a lava lake right by its
// portal: it should look round on entry and look toward a fortress it has recognised; and later: "a bot should always look
// at a fortress when it gets it scanned".
//
// The cases (NLOOK10F: a comma list, all but "warm" by default; NLOOK10F_REPS reps, default 1; NLOOK10F_ASSERT=0
// measures only; NLOOK10F_LABEL names the tree in the log). The file names only what the line has too (the round's
// own words come as bot events), so the same file runs on the line.
//  - "warm": z10a-s5's entry laid (below) and the bot there once for 40 s, nothing measured: the Nether round it
//    generated on this server before the measured arrivals (z10a-s5's own arrival generated it too, but a measured
//    arrival should not wait on the generator).
//  - "entry": z10a-s5's Nether entry (server 5's region copies: the portal at (423, 38, 1005) on its soul soil ledge,
//    fixture 10f-z10a-s5-entry; the rest of the ground is the shared seed's, the same as server 5's): the bot in the
//    overworld, its kit on, the vanilla profile, the reflexes on; once the place's chunks are out of the server's
//    memory, put by command into the Nether by the portal (a dimension change as the portal's), facing north (away from
//    the fortress, which lies 82 to 95 off south and south-west across the lava lake), and left standing 25 s with no
//    program (the model's think after mc.enterPortal). Measured: when the chunks came, when and from where the fortress
//    was recognised (fortress_seen), how much of the circle the look the server has swept, and whether and when that
//    look turned to the fortress recognised. Hostile mobs within 80 are killed every 2 s.
//  - "gaze": over the Nether's roof (void biome, no spawns) a tower of nether bricks 70 off across a lava pool, built
//    while the bot is in the overworld (its bricks come with their chunks, as a fortress's do); the bot first into the
//    Nether 300 off (the arrival's own look round done there), then put by the pool facing away from the tower (a move
//    inside the Nether, no arrival). Measured: when it was recognised, and whether the look the server has turned to
//    it.
//  - "ender": the same place, a calm enderman summoned 11 off the arrival (kept in by barrier walls), the bot put by
//    command into the Nether by the pool (an arrival), the reflexes off (nothing fights it: the look is the presenter's
//    and the gaze guard's alone); killed by command after 10 s. Measured: what the presenter did while the enderman was
//    within 72 (nothing but the asked look: no look round, no gaze), whether it was ever angry, and the look round and
//    the gaze toward the tower after it was gone.
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import type { EventEmitter } from "node:events";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { cosmeticsRotations, type Rotation } from "./cosmetics";
import { endermanAngry } from "./gaze";
import { VANILLA, OPEN, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { viewDistance } from "./sight";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, readSite } from "./testing/siteFixture";
import { resetWarpedForest } from "./warpedForest";

// The presenter (cosmetics.ts) is what the server and a watcher see of the bot's looks: on here, as in the runs.
process.env.MC_COSMETICS = "on";

const ONLY = (process.env.NLOOK10F ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => (ONLY.length === 0 ? name !== "warm" : ONLY.includes(name));
const REPS = Number(process.env.NLOOK10F_REPS ?? 1);
const LABEL = process.env.NLOOK10F_LABEL ?? "";
const ASSERT = process.env.NLOOK10F_ASSERT !== "0";

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

/** z10a-s5's entry: where the bot stood after mc.enterPortal (its feet), and the near fortress's cells seen first from there (82 to 95 off: server 5's region copies, runs/10f/sight.ts). */
const ENTRY = { x: 423.5, y: 38, z: 1004.5 };
const FORTRESS_NEAR = [
  { x: 421, y: 39, z: 1087 },
  { x: 344, y: 55, z: 1067 },
  { x: 368, y: 51, z: 1083 }
];
/** The chunks within the fog (96 at a view distance of 12) of the entry, and the box swept of hostile mobs. */
const SWEEP = `x=${ENTRY.x - 80},y=0,z=${ENTRY.z - 80},dx=160,dy=128,dz=160`;

/** The gaze case's place over the roof. */
const G = { x: 5600, y: 150, z: 5600 };
const G_BOX = { x0: G.x - 12, x1: G.x + 82, y0: G.y - 2, y1: G.y + 14, z0: G.z - 12, z1: G.z + 12 };
const G_SEL = `x=${G_BOX.x0},y=${G_BOX.y0},z=${G_BOX.z0},dx=${G_BOX.x1 - G_BOX.x0},dy=${G_BOX.y1 - G_BOX.y0 + 10},dz=${G_BOX.z1 - G_BOX.z0}`;
const TOWER = { x0: G.x + 68, x1: G.x + 72, y0: G.y, y1: G.y + 8, z0: G.z - 2, z1: G.z + 2 };
/** The first arrival of the gaze case, far from the tower (300 off: its chunks out of the view distance). */
const G_ARRIVE = { x: G.x - 300, y: G.y, z: G.z };

/** The round's module on the fix, the 10a book on both. */
type SightModule = { forgetFortressSightings(bot: unknown): void; fortressWatchStats(bot: unknown): { looks: number; lookMsMax: number; lookMsTotal: number; seen: number } };
const sightModule = async (): Promise<SightModule | null> => (await import(`./fortressSight${""}`).catch(() => null)) as SightModule | null;

before(async () => {
  arena = await openArena("Look10fBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`forceload remove ${G_BOX.x0} ${G_BOX.z0} ${G_BOX.x1} ${G_BOX.z1}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  await arena.reset().catch(async () => {
    await sleep(3000);
    await arena.reset();
  });
  resetWarpedForest(arena.bot);
  (await sightModule())?.forgetFortressSightings(arena.bot);
});

/** The run's Nether kit (the armour worn by command, the shield in the off hand). */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("iron_pickaxe");
  await h.give("shield", 3);
  await h.give("cooked_beef", 16);
  await h.give("netherrack", 64);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[5]?.name === "golden_helmet", "the kit on");
}

const loadedAt = async (x: number, z: number): Promise<boolean> => /passed/i.test(await nether(`execute if loaded ${Math.floor(x)} 64 ${Math.floor(z)}`).catch(() => ""));

/** z10a-s5's entry laid (once a file), the chunks let go. */
let laid = false;
async function layEntry(): Promise<void> {
  if (laid) return;
  const site = readSite("10f-z10a-s5-entry");
  await laySite(nether, site);
  // The portal's blocks set before its frame closed may have broken: lit again by fire in the frame (the game's portal).
  const portal = await nether("execute if block 423 38 1005 minecraft:nether_portal");
  if (!/passed/i.test(portal)) await nether("setblock 423 38 1005 minecraft:fire");
  const K = site.kept;
  await nether(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  laid = true;
}

/** Until the server has let the place's chunks go (none of the bot's, none forced): an arrival that loads them as z10a-s5's did. */
async function untilUnloaded(points: Vec3Like[], timeoutMs = 120_000): Promise<number> {
  const t0 = Date.now();
  for (;;) {
    let any = false;
    for (const p of points) if (await loadedAt(p.x, p.z)) any = true;
    if (!any) return Date.now() - t0;
    if (Date.now() - t0 > timeoutMs) throw new Error(`the place's chunks stayed loaded ${timeoutMs / 1000} s`);
    await sleep(1000);
  }
}

/** The gaze and ender cases' place over the roof, built while the bot is in the overworld (the bricks come with their chunks); the chunks let go. */
async function buildPool(): Promise<void> {
  const { x0, x1, y0, y1, z0, z1 } = G_BOX;
  await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
  for (let y = y0; y <= y1; y += 4) {
    const reply = await nether(`fillbiome ${x0} ${y} ${z0} ${x1} ${Math.min(y + 3, y1)} ${z1} minecraft:the_void`);
    if (!/biome/i.test(reply)) throw new Error(`fillbiome: ${reply}`);
  }
  await nether(`fill ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} minecraft:air`);
  await nether(`fill ${x0} ${G.y - 2} ${z0} ${x1} ${G.y - 2} ${z1} minecraft:barrier`);
  await nether(`fill ${x0} ${G.y - 1} ${z0} ${G.x + 2} ${G.y - 1} ${z1} minecraft:netherrack`);
  await nether(`fill ${G.x + 3} ${G.y - 1} ${z0} ${G.x + 65} ${G.y - 1} ${z1} minecraft:lava`);
  await nether(`fill ${G.x + 66} ${G.y - 1} ${z0} ${x1} ${G.y - 1} ${z1} minecraft:netherrack`);
  // Walls of barrier round the box (the ender case's enderman stays in it).
  await nether(`fill ${x0} ${G.y} ${z0} ${x1} ${y1} ${z0} minecraft:barrier`);
  await nether(`fill ${x0} ${G.y} ${z1} ${x1} ${y1} ${z1} minecraft:barrier`);
  await nether(`fill ${x0} ${G.y} ${z0} ${x0} ${y1} ${z1} minecraft:barrier`);
  await nether(`fill ${x1} ${G.y} ${z0} ${x1} ${y1} ${z1} minecraft:barrier`);
  await nether(`fill ${TOWER.x0} ${TOWER.y0} ${TOWER.z0} ${TOWER.x1} ${TOWER.y1} ${TOWER.z1} minecraft:nether_bricks`);
  await nether(`fill ${TOWER.x0 - 1} ${TOWER.y0} ${TOWER.z0} ${TOWER.x0 - 1} ${TOWER.y0 + 1} ${TOWER.z1} minecraft:nether_brick_fence`);
  await nether(`kill @e[type=!minecraft:player,${G_SEL}]`);
  await nether(`forceload remove ${x0} ${z0} ${x1} ${z1}`);
}

interface Sample {
  t: number;
  server: Rotation | null;
  mode: string;
  x: number;
  y: number;
  z: number;
}

interface Recording {
  samples: Sample[];
  chunks: Array<{ t: number; x: number; z: number }>;
  seen: Array<{ t: number; data: Record<string, unknown> }>;
  looks: Array<{ t: number; data: Record<string, unknown> }>;
  gazes: Array<{ t: number; data: Record<string, unknown> }>;
  lagMax: number;
  stop(): void;
}

/** From `t0` on: the look the server has each tick (the presenter's), the chunks as they come, the round's events and the 10a event. */
function record(t0: () => number): Recording {
  const bot = arena.bot;
  const r: Recording = { samples: [], chunks: [], seen: [], looks: [], gazes: [], lagMax: 0, stop: () => undefined };
  const tick = (): void => {
    const rot = cosmeticsRotations(bot);
    const p = bot.entity?.position;
    r.samples.push({ t: Date.now() - t0(), server: rot?.server ? { ...rot.server } : null, mode: rot?.mode ?? "?", x: p?.x ?? 0, y: p?.y ?? 0, z: p?.z ?? 0 });
  };
  const chunk = (c: { x: number; z: number }): void => void r.chunks.push({ t: Date.now() - t0(), x: c.x, z: c.z });
  const seen = (data: Record<string, unknown>): void => void r.seen.push({ t: Date.now() - t0(), data });
  const look = (data: Record<string, unknown>): void => void r.looks.push({ t: Date.now() - t0(), data });
  const gaze = (data: Record<string, unknown>): void => void r.gazes.push({ t: Date.now() - t0(), data });
  const events = bot as unknown as { on(e: string, f: (...a: never[]) => void): void; removeListener(e: string, f: (...a: never[]) => void): void };
  events.on("physicsTick", tick);
  events.on("chunkColumnLoad", chunk);
  events.on("fortress_seen", seen);
  events.on("nether_look", look);
  events.on("fortress_gaze", gaze);
  let last = Date.now();
  const lag = setInterval(() => {
    const late = Date.now() - last - 20;
    last = Date.now();
    if (late > r.lagMax) r.lagMax = late;
  }, 20);
  r.stop = () => {
    clearInterval(lag);
    events.removeListener("physicsTick", tick);
    events.removeListener("chunkColumnLoad", chunk);
    events.removeListener("fortress_seen", seen);
    events.removeListener("nether_look", look);
    events.removeListener("fortress_gaze", gaze);
  };
  return r;
}

const DEG = 180 / Math.PI;

/** The angle (degrees) between a look the server has (packet degrees: yaw 0 south, pitch down) and the way from the eyes to `p`. */
function angleTo(s: Sample, p: Vec3Like): number {
  const r = s.server as Rotation;
  const yaw = (r.yaw / DEG) as number;
  const pitch = (r.pitch / DEG) as number;
  const v = { x: -Math.sin(yaw) * Math.cos(pitch), y: -Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) };
  const eye = { x: s.x, y: s.y + 1.62, z: s.z };
  const d = { x: p.x + 0.5 - eye.x, y: p.y + 0.5 - eye.y, z: p.z + 0.5 - eye.z };
  const n = Math.hypot(d.x, d.y, d.z);
  return Math.acos(Math.max(-1, Math.min(1, (v.x * d.x + v.y * d.y + v.z * d.z) / n))) * DEG;
}

/** Of 36 sectors of 10 degrees round the bot, those the look the server has pointed into in [from, to] ms. */
function sectorsSwept(samples: Sample[], from: number, to: number): number {
  const set = new Set<number>();
  for (const s of samples) if (s.server && s.t >= from && s.t <= to) set.add(Math.floor((((s.server.yaw % 360) + 360) % 360) / 10));
  return set.size;
}

/** After `from` ms: the nearest the look came to `p` (degrees), when, and how long it was within 10 degrees of it. */
function gazeOn(samples: Sample[], p: Vec3Like, from: number, to: number): { min: number; at: number | null; within10Ms: number } {
  let min = Infinity;
  let at: number | null = null;
  let within = 0;
  let prev: number | null = null;
  for (const s of samples) {
    if (!s.server || s.t < from || s.t > to) continue;
    const a = angleTo(s, p);
    if (a < min) {
      min = a;
      at = s.t;
    }
    if (a <= 10 && prev !== null) within += s.t - prev;
    prev = s.t;
  }
  return { min: Math.round(min * 10) / 10, at, within10Ms: within };
}

describe("10f: the look round on entering the Nether, the gaze toward a fortress recognised", () => {
  test("warm: z10a-s5's entry laid and its Nether round generated (nothing measured)", { skip: !want("warm"), timeout: 600_000 }, async () => {
    await layEntry();
    await nether(`tp {bot} ${ENTRY.x} ${ENTRY.y} ${ENTRY.z} 180 0`);
    await eventually(() => String(arena.bot.game.dimension).includes("nether") && arena.bot.entity.onGround, "in the Nether at the entry", 60_000);
    const sweep = setInterval(() => void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,${SWEEP}]`).catch(() => undefined), 2000);
    try {
      await sleep(40_000);
    } finally {
      clearInterval(sweep);
    }
    console.log(`[10f warm${LABEL ? ` ${LABEL}` : ""}] ${arena.bot.entity.position} chunks held ${Object.keys((arena.bot.world as unknown as { async: { columns: object } }).async?.columns ?? {}).length}`);
  });

  for (let rep = 1; rep <= REPS; rep++) {
    test(`entry ${rep}: z10a-s5's Nether entry, the fortress 82 to 95 off across the lava lake: recognised from the entry, the look round, the gaze`, { skip: !want("entry"), timeout: 600_000 }, async () => {
      const bot = arena.bot;
      const mod = await sightModule();
      await layEntry();
      await kit();
      setPerception(bot, VANILLA);
      const unloadMs = await untilUnloaded([ENTRY, ...FORTRESS_NEAR]);
      mod?.forgetFortressSightings(bot);
      resetWarpedForest(bot);
      arena.body.reflexes.start();
      let t0 = 0;
      const rec = record(() => t0);
      const sweep = setInterval(() => void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,${SWEEP}]`).catch(() => undefined), 2000);
      const stats0 = mod?.fortressWatchStats(bot);
      try {
        const arrived = new Promise<void>((resolve) => bot.once("respawn", () => resolve()));
        t0 = Date.now();
        await nether(`tp {bot} ${ENTRY.x} ${ENTRY.y} ${ENTRY.z} 180 0`);
        await arrived;
        t0 = Date.now();
        await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.onGround, "in the Nether at the entry", 30_000);
        await sleep(25_000);
      } finally {
        clearInterval(sweep);
        rec.stop();
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
      }
      const stats1 = mod?.fortressWatchStats(bot);
      // How far the eyes see here: the Nether's fog, half the server's view distance (pool1).
      const fog = viewDistance(bot);
      // The chunks: within 96 of the entry (the fog at a view distance of 12), all and the last; the fortress's near cells' chunks.
      // (chunkColumnLoad gives a column's corner in blocks.)
      const near = rec.chunks.filter((c) => Math.hypot(Math.max(0, Math.abs(c.x + 8 - ENTRY.x) - 8), Math.max(0, Math.abs(c.z + 8 - ENTRY.z) - 8)) <= 96);
      const lastNear = Math.max(...near.map((c) => c.t));
      const fortChunks = FORTRESS_NEAR.map((p) => rec.chunks.find((c) => c.x === Math.floor(p.x / 16) * 16 && c.z === Math.floor(p.z / 16) * 16)?.t ?? null);
      const first = rec.seen[0];
      const firstAt = first ? (first.data.at as Vec3Like) : null;
      const firstFrom = first ? (first.data.from as Vec3Like) : null;
      const fromEntry = firstFrom ? Math.hypot(firstFrom.x + 0.5 - ENTRY.x, firstFrom.z + 0.5 - ENTRY.z) <= 2 : false;
      const swept15 = sectorsSwept(rec.samples, 0, 15_000);
      const swept25 = sectorsSwept(rec.samples, 0, 25_000);
      const gaze = firstAt && first ? gazeOn(rec.samples, firstAt, first.t, first.t + 8000) : null;
      const modes: Record<string, number> = {};
      for (const s of rec.samples) modes[s.mode] = (modes[s.mode] ?? 0) + 1;
      const out = {
        rep,
        fog,
        unloadWaitS: Math.round(unloadMs / 100) / 10,
        chunks: { within96: near.length, by: Object.fromEntries([1, 2, 3, 5, 8].map((sec) => [`${sec}s`, near.filter((c) => c.t <= sec * 1000).length])), lastWithin96S: near.length ? Math.round(lastNear / 100) / 10 : null, fortressChunksS: fortChunks.map((t) => (t === null ? null : Math.round(t / 100) / 10)) },
        seen: rec.seen.map((s) => ({ s: Math.round(s.t / 100) / 10, at: s.data.at, from: s.data.from, d: s.data.distance })),
        recognisedS: first ? Math.round(first.t / 100) / 10 : null,
        fromEntry,
        swept: { first15s: swept15, first25s: swept25, of: 36 },
        gaze,
        lookRound: rec.looks.map((l) => ({ s: Math.round(l.t / 100) / 10, ...l.data })),
        gazes: rec.gazes.map((g) => ({ s: Math.round(g.t / 100) / 10, ...g.data })),
        modes,
        watcher: stats0 && stats1 ? { looks: stats1.looks - stats0.looks, msMax: stats1.lookMsMax } : null,
        lagMax: rec.lagMax
      };
      console.log(`[10f entry${LABEL ? ` ${LABEL}` : ""}] ${JSON.stringify(out)}`);
      if (ASSERT) {
        // pool1: the fortress's near blocks are 82 to 95 off, in the fog's reach only from a view distance of 12 (96),
        // which this case was measured at; at the pool's 10 since 2026-11-29 (80) nothing of it is in sight from the
        // entry, and only the look round is the case's.
        if (fog >= 96) {
          assert.ok(first, "the fortress recognised");
          assert.ok(fromEntry, `from the entry: ${JSON.stringify(firstFrom)}`);
        }
        assert.ok(swept15 >= 34, `the look round swept ${swept15} of 36 sectors in 15 s`);
        if (fog >= 96) assert.ok(gaze && gaze.min <= 5 && gaze.within10Ms >= 1000, `the gaze on the fortress: ${JSON.stringify(gaze)}`);
      }
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`gaze ${rep}: a tower of nether bricks 70 off across lava, the bot facing away (no arrival): the look turns to it`, { skip: !want("gaze"), timeout: 600_000 }, async () => {
      const bot = arena.bot;
      const mod = await sightModule();
      await buildPool();
      await kit();
      setPerception(bot, VANILLA);
      await untilUnloaded([G, { x: TOWER.x0, y: G.y, z: G.z }]);
      // Into the Nether far off: the arrival (its look round) there.
      await nether(`forceload add ${G_ARRIVE.x - 2} ${G_ARRIVE.z - 2} ${G_ARRIVE.x + 2} ${G_ARRIVE.z + 2}`);
      await nether(`fill ${G_ARRIVE.x - 2} ${G.y - 1} ${G_ARRIVE.z - 2} ${G_ARRIVE.x + 2} ${G.y - 1} ${G_ARRIVE.z + 2} minecraft:barrier`);
      await nether(`fill ${G_ARRIVE.x - 2} ${G.y} ${G_ARRIVE.z - 2} ${G_ARRIVE.x + 2} ${G.y + 3} ${G_ARRIVE.z + 2} minecraft:air`);
      await nether(`tp {bot} ${G_ARRIVE.x + 0.5} ${G.y} ${G_ARRIVE.z + 0.5} 90 0`);
      await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.onGround, "in the Nether, far off", 30_000);
      await sleep(15_000);
      mod?.forgetFortressSightings(bot);
      resetWarpedForest(bot);
      arena.body.reflexes.start();
      let t0 = 0;
      const rec = record(() => t0);
      const sweep = setInterval(() => void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,${G_SEL}]`).catch(() => undefined), 2000);
      try {
        t0 = Date.now();
        // Facing west, the tower east: a move inside the Nether.
        await nether(`tp {bot} ${G.x + 0.5} ${G.y} ${G.z + 0.5} 90 0`);
        await eventually(() => Math.abs(bot.entity.position.x - (G.x + 0.5)) < 0.5 && bot.entity.onGround, "by the pool", 30_000);
        await sleep(15_000);
      } finally {
        clearInterval(sweep);
        rec.stop();
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        await nether(`forceload remove ${G_ARRIVE.x - 2} ${G_ARRIVE.z - 2} ${G_ARRIVE.x + 2} ${G_ARRIVE.z + 2}`).catch(() => undefined);
      }
      const first = rec.seen[0];
      const firstAt = first ? (first.data.at as Vec3Like) : null;
      const gaze = firstAt && first ? gazeOn(rec.samples, firstAt, first.t, first.t + 8000) : null;
      const awayBefore = firstAt && first ? gazeOn(rec.samples, firstAt, 0, first.t).min : null;
      const out = {
        rep,
        seen: rec.seen.map((s) => ({ s: Math.round(s.t / 100) / 10, at: s.data.at, from: s.data.from, d: s.data.distance })),
        recognisedS: first ? Math.round(first.t / 100) / 10 : null,
        awayBefore,
        gaze,
        lookRound: rec.looks.map((l) => ({ s: Math.round(l.t / 100) / 10, ...l.data })),
        gazes: rec.gazes.map((g) => ({ s: Math.round(g.t / 100) / 10, ...g.data })),
        lagMax: rec.lagMax
      };
      console.log(`[10f gaze${LABEL ? ` ${LABEL}` : ""}] ${JSON.stringify(out)}`);
      if (ASSERT) {
        assert.ok(first, "the tower recognised");
        assert.ok(gaze && gaze.min <= 5 && gaze.within10Ms >= 1000, `the gaze on the tower: ${JSON.stringify(gaze)}`);
        assert.equal(rec.looks.length, 0, "no look round: no arrival");
      }
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`ender ${rep}: an arrival with a calm enderman 11 off and the tower across the pool: no look round or gaze while it is near, never angry; both once it is gone`, { skip: !want("ender"), timeout: 600_000 }, async () => {
      const bot = arena.bot;
      const mod = await sightModule();
      await buildPool();
      await kit();
      setPerception(bot, VANILLA);
      await untilUnloaded([G, { x: TOWER.x0, y: G.y, z: G.z }]);
      const { x0, x1, z0, z1 } = G_BOX;
      await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
      const E = { x: G.x - 8, y: G.y, z: G.z + 8 };
      await nether(`summon minecraft:enderman ${E.x + 0.5} ${E.y} ${E.z + 0.5} {PersistenceRequired:1b}`);
      mod?.forgetFortressSightings(bot);
      resetWarpedForest(bot);
      // The reflexes off: nothing fights it; the look is the presenter's and the gaze guard's alone.
      let t0 = 0;
      const rec = record(() => t0);
      const angry: number[] = [];
      const near: Array<{ t: number; mode: string }> = [];
      const watch = (): void => {
        const e = Object.values(bot.entities).find((x) => x.name === "enderman");
        const t = Date.now() - t0;
        if (!e) return;
        if (endermanAngry(bot, e)) angry.push(t);
        if (e.position.distanceTo(bot.entity.position) <= 72) near.push({ t, mode: cosmeticsRotations(bot)?.mode ?? "?" });
      };
      (bot as unknown as EventEmitter).on("physicsTick", watch);
      let killedAt = 0;
      try {
        const arrived = new Promise<void>((resolve) => bot.once("respawn", () => resolve()));
        t0 = Date.now();
        await nether(`tp {bot} ${G.x + 0.5} ${G.y} ${G.z + 0.5} 90 0`);
        await arrived;
        t0 = Date.now();
        await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.onGround, "in the Nether by the pool", 30_000);
        await sleep(Math.max(0, 10_000 - (Date.now() - t0)));
        await nether(`kill @e[type=minecraft:enderman,${G_SEL}]`);
        killedAt = Date.now() - t0;
        await sleep(15_000);
      } finally {
        (bot as unknown as EventEmitter).removeListener("physicsTick", watch);
        rec.stop();
        await nether(`forceload remove ${x0} ${z0} ${x1} ${z1}`).catch(() => undefined);
      }
      const whileNear: Record<string, number> = {};
      for (const n of near) whileNear[n.mode] = (whileNear[n.mode] ?? 0) + 1;
      const after: Record<string, number> = {};
      for (const s of rec.samples) if (s.t > killedAt + 500) after[s.mode] = (after[s.mode] ?? 0) + 1;
      const first = rec.seen[0];
      const firstAt = first ? (first.data.at as Vec3Like) : null;
      const gaze = firstAt ? gazeOn(rec.samples, firstAt, killedAt, killedAt + 12_000) : null;
      const out = {
        rep,
        killedS: Math.round(killedAt / 100) / 10,
        nearTicks: near.length,
        whileNear,
        angryTicks: angry.length,
        after,
        seen: rec.seen.map((s) => ({ s: Math.round(s.t / 100) / 10, at: s.data.at, d: s.data.distance })),
        swept: { beforeKill: sectorsSwept(rec.samples.filter((s) => s.mode === "survey" || s.mode === "gaze"), 0, killedAt), afterKill: sectorsSwept(rec.samples, killedAt, killedAt + 15_000) },
        gaze,
        lookRound: rec.looks.map((l) => ({ s: Math.round(l.t / 100) / 10, ...l.data })),
        gazes: rec.gazes.map((g) => ({ s: Math.round(g.t / 100) / 10, ...g.data }))
      };
      console.log(`[10f ender${LABEL ? ` ${LABEL}` : ""}] ${JSON.stringify(out)}`);
      if (ASSERT) {
        assert.ok(near.length > 100, `the enderman was near (${near.length} ticks)`);
        assert.equal((whileNear.survey ?? 0) + (whileNear.gaze ?? 0) + (whileNear.round ?? 0), 0, `nothing presented while it was near: ${JSON.stringify(whileNear)}`);
        assert.equal(angry.length, 0, "never angry");
        const end = rec.looks.find((l) => l.data.phase === "end");
        assert.ok(end && end.data.completed === true, `the look round done after: ${JSON.stringify(rec.looks)}`);
        assert.ok(gaze && gaze.min <= 5, `the gaze after: ${JSON.stringify(gaze)}`);
      }
    });
  }
});
