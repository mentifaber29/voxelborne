// Round 26d on the server (docs/phases/26d.md; ghastDodge.ts asideRimKnobs): z26a's death (snap-94a8e02d, 123.1 min, the Nether,
// "doomed to fall by Ghast"; a golden helmet, iron chest, legs and boots, a shield in the off hand, an iron sword). ghast_away had
// walked the bot into a notch on a cliff's rim (55.6, 89, -116.6), a drop of 25 to the valley 0.7 to 1.4 east of it. Ghast #23221
// (36.5, 95.8, -102.7) fired #23889 at it, its line 0.7 from the bot; the step aside (as between programs: 20c5's held look round)
// took the one cell its rules left, (54, 90, -114), a step up along the rim. Ghast #23577's fireball #23888, in sight 29 off on its
// way from (8.3, 91.2, -99.6), crossed that walk: its direct hit in the jump up the step threw the bot 4.4 east over the rim.
// The place: the fixture 26d-z26a-cliff (the run's Nether region file, read offline), laid where it lies in the test server's Nether,
// with the ground the two bursts took put back (BEFORE: the notch's east wall, the soul fire #23888's burst left at the cell).
// mob_griefing off for the drill (the bursts leave the place as it is; their push is the same), put back after. Difficulty hard (the
// run's; GHAST26D_DIFFICULTY), easy again after.
// Each rep: the bot in the notch facing #23221 (where 20c5's turn had it), the run's kit, health 20, between programs; both ghasts
// at the run's places (still, no AI, silent); #23889 fired from #23221's muzzle at a point 0.7 north-west of the bot's middle
// (F_AIM: the run's "its line 0.7 from the bot", on the side that leaves the step aside the run's one cell), its shot's sound first;
// at once #23888 along the run's line to where it hit the bot (55.2, 91.2, -115.1), GHAST26D_G_DIST (30) back from there, at the
// speed of a fireball long on its way (GHAST26D_G_SPEED, 1.9 a tick), so both are seen at the step aside's choice, #23889 the
// sooner. Watched GHAST26D_CASE_MS (8 s): the reactions and their words, the hurts, the falls, the deaths, the lowest health, how
// near #23888 came to the bot's middle, where the bot ended.
// GHAST26D_ARMS (default "line,fix", by turns within a rep): line, ghastDodge.ts asideRimKnobs all off (the cells as before 26d);
// fix, all on. GHAST26D_REPS (default 3). GHAST26D_ASSERT=1 asserts the fix arm: no fall of 3 or more, alive.
// Run (one server-test job, a test server of its own):
//   GHAST26D_REPS=3 npm run test:file -- --keep src/body/ghastRim26d.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { DAMAGE_TYPES } from "../eval/hits";
import { recordFalls, type FallRecord } from "./fallLog";
import type { GhastShot } from "./blastFloor";
import { asideCells, asideRimKnobs } from "./ghastDodge";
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

const ARMS = (process.env.GHAST26D_ARMS ?? "line,fix").split(",").filter(Boolean);
const REPS = Number(process.env.GHAST26D_REPS ?? 3);
const CHECK = process.env.GHAST26D_ASSERT === "1";
const CASE_MS = Number(process.env.GHAST26D_CASE_MS ?? 8000);
const G_DIST = Number(process.env.GHAST26D_G_DIST ?? 22);
const G_SPEED = Number(process.env.GHAST26D_G_SPEED ?? 1.9);
const G_LEAD_MS = Number(process.env.GHAST26D_G_LEAD_MS ?? 0);
const TAG = "ghast26d";
/** The run's difficulty (the whole runs are hard): the hit's and the burst's damage; the runner puts easy back before the next file. */
const DIFFICULTY = process.env.GHAST26D_DIFFICULTY ?? "hard";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const falls: FallRecord[] = [];
let deaths = 0;
let griefing: string | null = null;
let lastEnd = 0;
/** No dodge of a rep within the next one's 9t repeat (15 s) or 12b's pin (20 s). */
const QUIET_MS = 21000;

const NOTCH = { x: 55.6, y: 89, z: -116.6 };
const GHAST_F = { x: 36.5, y: 95.8, z: -102.7 };
const GHAST_G = { x: 8.3, y: 91.2, z: -99.6 };
const GHAST_EYE = 2.6;
/** #23889's aim: a point 0.7 north-west of the bot's middle, across its way (ghastRim26d.test.ts). */
const F_AIM = { x: -0.41, y: 0.9, z: -0.57 };
/** #23889 where it was seen at the step aside's start (the trace's observation), and its speed then (fired some 0.2 s before). */
const F_SEEN = new Vec3(39.9, 97.8, -105.4);
const F_SPEED = Number(process.env.GHAST26D_F_SPEED ?? 0.35);
/** #23888: where it was seen at the step aside's start and where it hit the bot (its middle). */
const G_SEEN = new Vec3(29, 97.5, -109.3);
const G_HIT = new Vec3(55.2, 91.2, -115.1);
/** The ground before the bursts (ghastRim26d.test.ts BEFORE). */
const BEFORE: Record<string, string> = { "55,89,-118": "minecraft:netherrack", "56,89,-118": "minecraft:netherrack", "56,89,-117": "minecraft:soul_soil", "56,89,-116": "minecraft:soul_soil", "54,90,-114": "minecraft:air" };

/** The fixture with cells set (BEFORE). */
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

const SITE = withCells(readSite("26d-z26a-cliff"), BEFORE);
const K = SITE.kept;
const BOX = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 20},dz=${K.z1 - K.z0}`;

function setArm(arm: string): void {
  const on = arm !== "line";
  asideRimKnobs.cells = on;
  asideRimKnobs.way = on;
  asideRimKnobs.others = on;
}

before(async () => {
  arena = await openArena("GhastRim26dBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd(`difficulty ${DIFFICULTY}`);
  await arena.cmd("gamerule spawn_mobs false");
  const was = await arena.cmd("gamerule mob_griefing");
  griefing = /true/.test(was) ? "true" : "false";
  console.log(`${TAG}: ${was.trim()}; ${(await arena.cmd("gamerule mob_griefing false")).trim()}`);
  const t0 = Date.now();
  await laySite((c) => nether(c), SITE);
  // The box's lid, once its chunks are loaded (laySite's forceload): the test world's lava over the box (y 101 on) ran into it at
  // (48, 98 to 100, -111) and (58, 98 to 100, -113) and down onto the cliff, 3 from the step aside's cell (lavaWithin).
  console.log(`${TAG}: the lid: ${(await nether(`fill ${K.x0} ${K.y1 + 1} ${K.z0} ${K.x1} ${K.y1 + 1} ${K.z1} minecraft:netherrack`)).trim()}`);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  console.log(`${TAG}: laid z26a's cliff in ${Math.round((Date.now() - t0) / 1000)} s`);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  setArm("fix");
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("difficulty easy").catch(() => undefined);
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
});

/** z26a's kit at the death: a golden helmet, iron chest, legs and boots, a shield in the off hand, an iron sword, food, blocks. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [item, n] of [["iron_sword", 1], ["iron_pickaxe", 1], ["cooked_beef", 16], ["cobblestone", 64], ["netherrack", 32], ["water_bucket", 1]] as const) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "iron_sword"), "the kit on", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
}

async function vitals(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
}

/** The bot in the notch facing #23221 (20c5's turn toward its shot), the place as laid put back where a rep changed it. */
async function toTheNotch(): Promise<void> {
  const bot = arena.bot;
  const yaw = (Math.atan2(-(GHAST_F.x - NOTCH.x), GHAST_F.z - NOTCH.z) * 180) / Math.PI;
  await nether(`tp ${bot.username} ${NOTCH.x} ${NOTCH.y} ${NOTCH.z} ${yaw.toFixed(1)} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - NOTCH.x) < 0.05 && Math.abs(bot.entity.position.z - NOTCH.z) < 0.05, "in the notch", 30000);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z))), "the place's chunks at the client", 30000);
  await sleep(800);
  console.log(`${TAG}: before the patch, ${placeDiff()}`);
  const set = await patchSite((c) => nether(c), SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells; ${placeDiff()}`);
  await nether(`tp ${bot.username} ${NOTCH.x} ${NOTCH.y} ${NOTCH.z} ${yaw.toFixed(1)} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - NOTCH.x) < 0.05, "on the notch's floor", 10000);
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

async function theGhasts(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  for (const g of [GHAST_F, GHAST_G]) await nether(`summon minecraft:ghast ${g.x} ${g.y} ${g.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
}

const motion = (d: Vec3, speed: number): string => `Motion:[${(d.x * speed).toFixed(4)}d,${(d.y * speed).toFixed(4)}d,${(d.z * speed).toFixed(4)}d]`;

/**
 * #23889 from where the run's was seen at the step aside's start (F_SEEN, 21 off; a little higher than 4 out of the ghast's eyes as
 * the trace has the ghast) at the bot's middle shifted by F_AIM, at the speed of its age then (F_SPEED). The run's line, so the step
 * aside's cells are the run's (ghastRim26d.test.ts reads them on the fixture from the same line).
 */
async function fireF(): Promise<void> {
  const p = arena.bot.entity.position;
  const aim = new Vec3(p.x + F_AIM.x, p.y + F_AIM.y, p.z + F_AIM.z);
  const from = F_SEEN;
  const d = aim.minus(from).normalize();
  await nether(`playsound minecraft:entity.ghast.shoot hostile @a ${GHAST_F.x} ${GHAST_F.y} ${GHAST_F.z} 10 1`);
  await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {${motion(d, F_SPEED)},acceleration_power:0.1d,ExplosionPower:1b}`);
}

/** #23888 on the run's line to where it hit the bot, G_DIST back from there, at G_SPEED a tick (long on its way). */
async function fireG(): Promise<void> {
  const d = G_HIT.minus(G_SEEN).normalize();
  const from = G_HIT.minus(d.scaled(G_DIST));
  await nether(`playsound minecraft:entity.ghast.shoot hostile @a ${GHAST_G.x} ${GHAST_G.y} ${GHAST_G.z} 10 1`);
  await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {${motion(d, G_SPEED)},acceleration_power:0.1d,ExplosionPower:1b,Tags:["${TAG}g"]}`);
}

interface Watch {
  started: string[];
  ended: string[];
  hurts: string[];
  minHealth: number;
  lowest: number;
  /** How near #23888 (the fireball tagged by its spawn on the run's line) came to the bot's middle, and the bot then. */
  gNear: number;
  gNearAt: string;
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
    return p ? `(${r1(p.x)},${r1(p.y)},${r1(p.z)})` : "(?)";
  };
  const w: Watch = { started: [], ended: [], hurts: [], minHealth: bot.health, lowest: bot.entity.position.y, gNear: Infinity, gNearAt: "", stop: () => ({ died: false, falls: [] }) };
  const gFrom = G_HIT.minus(G_HIT.minus(G_SEEN).normalize().scaled(G_DIST));
  let gId: number | null = null;
  const onSpawn = (e: { id: number; name?: string; position: Vec3 }): void => {
    if (e.name === "fireball" && gId === null && e.position.distanceTo(gFrom) < 4) gId = e.id;
  };
  const onStart = (d: { name: string; why: string }): void => void w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 260)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 260)}`);
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    w.lowest = Math.min(w.lowest, bot.entity.position.y);
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    const middle = bot.entity.position.offset(0, 0.9, 0);
    const e = gId === null ? undefined : bot.entities[gId];
    if (e?.position) {
      // #23888: the fireball spawned where the drill fires it.
      const d = e.position.distanceTo(middle);
      if (d < w.gNear) {
        w.gNear = d;
        w.gNearAt = `${at()} bot ${where()} ${bot.entity.onGround ? "g" : "a"}`;
      }
    }
  };
  const client = (bot as unknown as { _client: { on(e: string, f: (p: Record<string, number>) => void): void; removeListener(e: string, f: (p: Record<string, number>) => void): void } })._client;
  const onDamage = (p: Record<string, number>): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const t = at();
    const pos = where();
    setTimeout(() => w.hurts.push(`${t} ${DAMAGE_TYPES[p.sourceTypeId] ?? p.sourceTypeId} at ${pos} h${r1(bot.health)}`), 150);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("physicsTick", onTick);
  bot.on("entitySpawn", onSpawn as never);
  client.on("damage_event", onDamage);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("entitySpawn", onSpawn as never);
    client.removeListener("damage_event", onDamage);
    return { died: deaths > deaths0, falls: falls.slice(falls0).filter((f) => f.blocks >= 2).map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) to (${r1(f.to.x)},${r1(f.to.y)},${r1(f.to.z)}) into ${f.landedIn}`) };
  };
  return w;
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of ARMS) {
    test(`${arm} ${rep}: z26a's notch on the cliff's rim, #23889 at the bot and #23888 across the step aside's walk: no fall`, { timeout: 240_000 }, async () => {
      const bot = arena.bot;
      setArm(arm);
      await kit();
      await toTheNotch();
      await vitals();
      await theGhasts();
      while (Date.now() < lastEnd + QUIET_MS) await sleep(200);
      await sleep(1500);
      const start = bot.entity.position.clone();
      {
        // The step aside's cells by the rules of before for #23889's line as fired (what ghastAwayWanted and the line's step read).
        const from = F_SEEN;
        const dir = start.offset(F_AIM.x, F_AIM.y, F_AIM.z).minus(from).normalize();
        const cells = asideCells(bot, { from, dir } as Pick<GhastShot, "from" | "dir">);
        console.log(`${TAG}: ${arm} ${rep} at (${r1(start.x)},${r1(start.y)},${r1(start.z)}) h${r1(bot.health)}: the rules' cells for #23889's line ${cells.map(String).join(" ") || "none"}`);
      }
      const w = watch();
      arena.body.reflexes.start();
      await sleep(300);
      await fireF();
      if (G_LEAD_MS > 0) await sleep(G_LEAD_MS);
      await fireG();
      const t0 = Date.now();
      while (Date.now() - t0 < CASE_MS && bot.health > 0) await sleep(100);
      await sleep(bot.health > 0 ? 500 : 1500);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      lastEnd = Date.now();
      const end = w.stop();
      const p = bot.entity?.position;
      const data = {
        died: end.died,
        falls: end.falls,
        fell: end.falls.some((f) => Number(f.split(" ")[0]) >= 3),
        healthLost: r1(20 - w.minHealth),
        lowestY: r1(w.lowest),
        moved: p ? r1(Math.hypot(p.x - start.x, p.z - start.z)) : null,
        end: p ? `(${r1(p.x)},${r1(p.y)},${r1(p.z)})` : null,
        gNear: Number.isFinite(w.gNear) ? r1(w.gNear) : null,
        gNearAt: w.gNearAt,
        started: w.started,
        ended: w.ended,
        hurts: w.hurts
      };
      console.log(`MEASURE ${TAG} ${arm} ${rep} ${JSON.stringify(data)}`);
      await nether(`kill @e[type=minecraft:fireball,${BOX}]`).catch(() => undefined);
      if (CHECK && arm === "fix") {
        assert.equal(data.died, false, "alive");
        assert.equal(data.fell, false, `no fall: ${end.falls.join("; ")}`);
      }
    });
  }
}
