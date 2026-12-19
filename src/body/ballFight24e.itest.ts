// Round 24e on the server (docs/phases/24e.md): z24b's death (snap-0fa94fb2, 355.1 min, the Nether, seed -3635711298857293492,
// hard, vanilla perception; "doomed to fall by Ghast"; a golden helmet, iron chest and legs, diamond boots, a shield in the off hand,
// a diamond sword, 7 blaze rods, 12 pearls, no pickaxe). The bot stood on the end of its own netherrack bridge at y 64 (the stand
// (205, 64, -408), 26 over the soul sand to the south-east, 8 over it to the north), a ghast 33 off to the north-north-west firing
// every 3 s; ghast_away answered seven fireballs, each by the hit back. 4 ms after the seventh's answer the model's program
// swung at the fireball it found within 8 (the seventh, sent back, flying off): mc.attack chased it for 2.35 s, until that ball
// left the client's range, holding the fight's flag and the hand, its follow turning the bot away from the ghast; the eighth
// fireball, fired about 1.1 s into the attack, came with no answer (the ghast branch reads no shot in a fight, the sound turn waits
// for the flag and the hand, and out of the view it is not perceived). It burst at the bot 0.28 s after the attack's end, in the
// first steps of the program's goTo, and pushed it over the bridge's side: 29.8 down, dead.
// The place: the fixture 24e-z24b-shelf (a copy of the run's Nether region file r.0.-1.mca, read offline): x 170 to 216, y 30 to
// 100, z -476 to -394, the bridge, the soul sand valley below it, the ghast's place and the open air to the north-north-west that the
// sent-back ball flew through (nothing in its way for 64 and more: it left the client's range). Laid where it lies in the test
// server's Nether under a lid of netherrack (y 101), once whole, then round the bridge before every rep (the bursts and a fall
// change it); the stand and the cover the last burst took (205, 64, -408) and (204, 65, -407) laid again as the trace has them.
//
// Cases (BALL24E names them, a comma list; BALL24E_REPS the reps, default 4):
//   shelf  the run's: the bot on the stand (205.6, 65, -407.6), the run's kit, health 20, turned to the ghast (still, no AI, silent)
//          at the run's place (192.6, 60.2, -437), 33 off. The drill fires its fireball at the bot between programs (the run's
//          seventh), and queues the model's program as it was (it starts at the reaction's end, as the run's did): its
//          mc.nearbyEntities within 8 for a fireball, mc.attack on it (5 s), then mc.goTo (209, ?, -398). The second fireball
//          SHOT_APART_MS (2.4 s) after the first, the same in both arms, so that on the line it bursts at the attack's end as
//          the run's eighth did (0.28 s after it). The run's seventh came from farther (seen 36 off, the drill's 28): its hit back
//          took 1.7 s and the attack 2.35 s, against the drill's 1.43 s and 2.15 s, and a second shot at the run's 2.85 s came
//          0.74 s after the attack's end, when the goTo had walked the bot out of its line (a miss: the first probe). A third
//          THIRD_AFTER_MS (3 s) after the second, the ghast and the bot alive (the bot's bow may kill it: shoot_ghast), for the
//          walk under the ghast's fire that follows.
//          Measured: each shot's answer (the reaction begun after its fireball came, before its first hit) and how long after,
//          the attack's start and end against the second fireball (in the view at its coming?), the hits, the falls off the
//          bridge (4 or more down), the deaths, the lowest health, the program's end and its logs (mc.attack's words), the
//          bot's look every 250 ms (yaw / degrees off the ghast) and the sound turns.
//   melee  the neighbour: a program's melee mc.attack on a wither skeleton (its stone sword, summonArmed) at hand on the soul
//          sand floor (199.5, 57, -415.5), the same ghast firing at the bot every 3 s: the ghast branch holds back while the
//          mob strikes at hand, as before (the fight's target is no fireball): the reactions begun, the hits, the kill.
// BALL24E_ARM "line" or "fix" (default fix): ballFight.ts ballFightKnobs.sentBack off (the line: mc.attack chases the fireball the
// bot sent back) or on (refused at once). BALL24E_ASSERT=1 asserts the fix's (alive, no fall off the bridge).
// Run (one server-test job, a test server of its own):
//   BALL24E_ARM=line BALL24E_REPS=8 npm run test:file -- --keep src/body/ballFight24e.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { DAMAGE_TYPES } from "../eval/hits";
import { ballFightKnobs } from "./ballFight";
import { recordFalls, type FallRecord } from "./fallLog";
import { forgetLavaBridgePause } from "./lavaBridge";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetShotsHeard, projectileInView } from "./shotSight";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.BALL24E ?? "shelf").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.BALL24E_REPS ?? 4);
const ARM = (process.env.BALL24E_ARM ?? "fix").trim().toLowerCase();
const CHECK = process.env.BALL24E_ASSERT === "1";
const TAG = "ball24e";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const falls: FallRecord[] = [];
let deaths = 0;

const SITE = readSite("24e-z24b-shelf");
const K = SITE.kept;
const BOX = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 10},dz=${K.z1 - K.z0}`;
/** The lid over the box: the test world's own Nether over it (lava, 24b's sky check) kept out. */
const LID_Y = K.y1 + 1;
/** Round the bridge and the fall's landing: laid again before every rep (a burst, its fires, a fall's drops, the walk's blocks). */
const AROUND = { x0: 192, x1: 216, y0: 34, y1: 72, z0: -416, z1: -394 };
/** What the last burst took (the trace: the walk's bridge step placed the stand at 21295 s, the model's cover at 21299.9 s). */
const TAKEN: Array<[number, number, number]> = [
  [205, 64, -408],
  [204, 65, -407]
];
/** The run's stand (the fall's start and its ticks: 205.6, 65, -407.6) and the ghast at the last burst (the hurt's cause), its eyes 2.6 over its feet. */
const STAND = { x: 205.6, y: 65, z: -407.6 };
const GHAST_AT = { x: 192.6, y: 60.2, z: -437 };
const GHAST_EYE = 2.6;
/** The second fireball after the first (the run: 2.85 s after the seventh was heard, its seventh's flight and answer 0.3 s longer; see the header). */
const SHOT_APART_MS = 2400;
/** The third after the second (a ghast's charge: 3 s). */
const THIRD_AFTER_MS = 3000;
/** After the last fireball the rep watches this long (its burst, a fall of 27, the death and the respawn). */
const AFTER_MS = 6000;
/** No shot of a rep within this of the last rep's (ghastPin.ts PINNED_MS: the count of bursts and dodges is 20 s). */
const REP_QUIET_MS = 21000;
/** The model's program as the run had it (21302.57 s). */
const MODEL_PROGRAM =
  "const f=mc.nearbyEntities({maxDistance:8}).find(e=>e.name==='fireball');\n" +
  "if(f){try{log('swat',await mc.attack(f.id,{timeoutMs:5000}));}catch(e){log('swat failed',e.code,e.message);}}\n" +
  "try{const r=await mc.goTo({x:209,z:-398},{range:2,timeoutMs:20000});log('moved to cover',r.position);}catch(e){log('move',e.code,e.message);}\n" +
  "return mc.observe().position;";
/** The melee neighbour: the bot on the soul sand floor 22 from the ghast, the wither skeleton 1.6 west of it. */
const FLOOR = { x: 199.5, y: 57, z: -415.5 };
const MELEE_SHOTS = 4;

/** z24b's kit at 355 min (worn: a golden helmet, iron chest and legs, diamond boots; a shield in the off hand). */
const KIT: Array<[string, number]> = [
  ["diamond_sword", 1], ["netherrack", 23], ["basalt", 30], ["soul_sand", 33], ["soul_soil", 24], ["cooked_beef", 9], ["cooked_porkchop", 9],
  ["blaze_rod", 7], ["ender_pearl", 12], ["water_bucket", 1], ["flint_and_steel", 1], ["crafting_table", 1], ["furnace", 1], ["iron_helmet", 1],
  ["acacia_door", 3], ["bow", 2], ["arrow", 2], ["blackstone", 5]
];

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${rep} ${JSON.stringify(data)}`);
}

let laidWhole = false;
let lastShot = 0;

before(async () => {
  arena = await openArena("Ball24eBot");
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
  ballFightKnobs.sentBack = true;
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("difficulty easy").catch(() => undefined);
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
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
  ballFightKnobs.sentBack = ARM !== "line";
  forgetLavaBridgePause(arena.bot);
  forgetShotsHeard(arena.bot);
});

/** The fixture's cells within `box` (its runs cut at the box's sides), as a fixture of its own. */
function within(site: SiteFixture, box: typeof AROUND): SiteFixture {
  const rows: SiteFixture["rows"] = [];
  for (const [y, z, runs] of site.rows) {
    if (y < box.y0 || y > box.y1 || z < box.z0 || z > box.z1) continue;
    const cut: Array<[number, number, number]> = [];
    for (const [dx, length, i] of runs) {
      const a = Math.max(site.kept.x0 + dx, box.x0);
      const b = Math.min(site.kept.x0 + dx + length - 1, box.x1);
      if (a <= b) cut.push([a - box.x0, b - a + 1, i]);
    }
    rows.push([y, z, cut]);
  }
  return { ...site, kept: { ...box }, rows };
}

async function layThePlace(): Promise<void> {
  const t0 = Date.now();
  if (!laidWhole) {
    await nether(`fill ${K.x0} ${LID_Y} ${K.z0} ${K.x1} ${LID_Y} ${K.z1} minecraft:netherrack`);
    await laySite((c) => nether(c), SITE);
    laidWhole = true;
  } else {
    await laySite((c) => nether(c), within(SITE, AROUND));
  }
  for (const [x, y, z] of TAKEN) await nether(`setblock ${x} ${y} ${z} minecraft:netherrack`);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  await nether(`kill @e[type=minecraft:ghast,distance=..200,x=${STAND.x},y=${STAND.y},z=${STAND.z}]`).catch(() => "");
  console.log(`${TAG}: laid z24b's shelf in ${Math.round((Date.now() - t0) / 1000)} s`);
}

async function ghastThere(): Promise<void> {
  const there = await nether(`execute if entity @e[type=minecraft:ghast,tag=${TAG}]`).catch(() => "");
  if (/passed/i.test(there)) return;
  await nether(`summon minecraft:ghast ${GHAST_AT.x} ${GHAST_AT.y} ${GHAST_AT.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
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

async function standAt(p: Vec3Like): Promise<void> {
  const bot = arena.bot;
  await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${p.x} ${p.y} ${p.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the stand", 30000);
  await eventually(() => bot.entity.onGround, "on the stand", 10000);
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
  goneAt: string | null;
  /** Whether the fireball was in the bot's view (shotSight.ts projectileInView) 100 ms after it came, and the look then. */
  inView: string | null;
}

interface Watch {
  t0: number;
  shots: Shot[];
  started: Array<{ t: number; name: string; why: string; at: string; h: number }>;
  ended: Array<{ t: number; name: string; outcome: string; at: string }>;
  programs: Array<{ t: number; what: string }>;
  calls: Array<{ t: number; name: string; phase: string }>;
  /** The look every 250 ms (yaw, and the angle off the ghast) and the sound turns. */
  looks: string[];
  turns: Array<{ t: number; what: string }>;
  deaths0?: number;
  hurts: Array<{ t: number; type: string; h: number }>;
  minHealth: number;
  stop(): { died: boolean; falls: string[] };
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const deaths0 = deaths;
  const where = (): string => `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`;
  const w: Watch = { t0, shots: [], started: [], ended: [], programs: [], calls: [], looks: [], turns: [], hurts: [], deaths0, minHealth: bot.health, stop: () => ({ died: false, falls: [] }) };
  const onStart = (d: { name: string; why: string }): void => void w.started.push({ t: Date.now(), name: d.name, why: String(d.why).slice(0, 260), at: where(), h: r1(bot.health) });
  const onEnd = (d: { name: string; outcome: string }): void => void w.ended.push({ t: Date.now(), name: d.name, outcome: String(d.outcome).slice(0, 260), at: where() });
  const onProgram = (code: string): void => void w.programs.push({ t: Date.now(), what: `start ${String(code).replace(/\s+/g, " ").slice(0, 50)} at ${where()}` });
  const onProgramEnd = (d: { status: string; ms: number }): void => void w.programs.push({ t: Date.now(), what: `end ${d.status} after ${d.ms} ms at ${where()}` });
  const onCall = (d: { name: string; phase: string }): void => void w.calls.push({ t: Date.now(), name: d.name, phase: d.phase });
  let lookAt = 0;
  const onTick = (): void => {
    if (bot.entity?.position && bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    if (bot.entity && Date.now() - lookAt >= 250) {
      lookAt = Date.now();
      w.looks.push(`${r2((lookAt - t0) / 1000)}s ${r2(bot.entity.yaw)}/${offGhast(bot)}`);
    }
  };
  const onTurn = (line: string): void => void w.turns.push({ t: Date.now(), what: String(line).slice(0, 120) });
  const onSpawn = (e: Entity): void => {
    if (e.name !== "fireball") return;
    const shot = w.shots.find((s) => s.id === null);
    if (!shot) return;
    shot.id = e.id;
    shot.spawned = Date.now();
    setTimeout(() => {
      const f = bot.entities[e.id];
      if (!f || !bot.entity) return;
      shot.inView = `${projectileInView(bot, f) ? "in view" : "out of view"} (yaw ${r2(bot.entity.yaw)}, pitch ${r2(bot.entity.pitch)})`;
    }, 100);
  };
  const onGone = (e: Entity): void => {
    const shot = w.shots.find((s) => s.id === e.id);
    if (shot && shot.gone === null) {
      shot.gone = Date.now();
      const b = bot.entity?.position;
      shot.goneAt = e.position ? `(${r1(e.position.x)},${r1(e.position.y)},${r1(e.position.z)})${b ? ` ${r1(e.position.distanceTo(b.offset(0, 0.9, 0)))} from the bot` : ""}` : null;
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
  bot.on("mc_call" as never, onCall as never);
  bot.on("sound_turn" as never, onTurn as never);
  bot.on("physicsTick", onTick);
  bot.on("entitySpawn", onSpawn);
  bot.on("entityGone", onGone);
  client.on("damage_event", onDamage);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("program_start" as never, onProgram as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("mc_call" as never, onCall as never);
    bot.removeListener("sound_turn" as never, onTurn as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("entitySpawn", onSpawn);
    bot.removeListener("entityGone", onGone);
    client.removeListener("damage_event", onDamage);
    return { died: deaths > deaths0, falls: falls.slice(falls0).filter((f) => f.blocks >= 4).map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) to y ${r1(f.to.y)} into ${f.landedIn}`) };
  };
  return w;
}

/** The look's angle off the ghast in degrees (yaw only: mineflayer's yaw 0 looks to -z). */
function offGhast(bot: Arena["bot"]): number {
  const p = bot.entity.position;
  const want = Math.atan2(-(GHAST_AT.x - p.x), -(GHAST_AT.z - p.z));
  let d = Math.abs(bot.entity.yaw - want) % (2 * Math.PI);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return Math.round((d * 180) / Math.PI);
}

/** The ghast's fireball at the bot's middle from its muzzle (4 along the way from its eyes), its shot's sound first, at the ghast. */
async function fire(w: Watch): Promise<Shot> {
  const p = arena.bot.entity.position;
  const eye = { x: GHAST_AT.x, y: GHAST_AT.y + GHAST_EYE, z: GHAST_AT.z };
  const d = { x: p.x - eye.x, y: p.y + 0.9 - eye.y, z: p.z - eye.z };
  const n = Math.hypot(d.x, d.y, d.z);
  const from = { x: eye.x + (d.x / n) * 4, y: eye.y + (d.y / n) * 4, z: eye.z + (d.z / n) * 4 };
  const m = (v: number): string => `${((v / n) * 0.1).toFixed(4)}d`;
  const shot: Shot = { n: w.shots.length + 1, fired: Date.now(), id: null, spawned: null, gone: null, goneAt: null, inView: null };
  w.shots.push(shot);
  lastShot = Date.now();
  await nether(`playsound minecraft:entity.ghast.shoot hostile @a ${GHAST_AT.x.toFixed(2)} ${GHAST_AT.y.toFixed(2)} ${GHAST_AT.z.toFixed(2)} 10 1`);
  await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d,ExplosionPower:1b}`);
  return shot;
}

/** Each shot: the first ghast reaction begun after its fireball came (before it was gone or hit), how long after; its hits. */
function shotsRead(w: Watch): Array<Record<string, unknown>> {
  return w.shots.map((s, i) => {
    const from = s.spawned ?? s.fired;
    const next = w.shots[i + 1];
    const until = Math.min(s.gone ?? Infinity, next?.spawned ?? Infinity);
    // A fireball's hurt is the shot's whose fireball was gone nearest to it (within 500 ms): a sent-back one is gone far off.
    const nearestGone = (t: number): Shot | undefined =>
      w.shots.filter((o) => o.gone !== null && Math.abs((o.gone as number) - t) <= 500).sort((x, y) => Math.abs((x.gone as number) - t) - Math.abs((y.gone as number) - t))[0];
    const hits = w.hurts.filter((h) => /fireball|explosion/.test(h.type) && nearestGone(h.t) === s);
    const answer = w.started.find((r) => r.t >= from - 50 && r.t <= until && /ghast|fireball/.test(r.why));
    const firstHit = hits.length > 0 ? hits[0].t : Infinity;
    return {
      n: s.n,
      flewS: s.spawned && s.gone ? r2((s.gone - s.spawned) / 1000) : null,
      inView: s.inView,
      answer: answer ? `${answer.name} after ${r2((answer.t - from) / 1000)} s${answer.t > firstHit ? " (after the hit)" : ""} at ${answer.at} h${answer.h}` : "none",
      answeredInTime: !!answer && answer.t < firstHit,
      hits: hits.map((h) => `${r2((h.t - from) / 1000)}s ${h.type} h${h.h}`)
    };
  });
}

async function quietSinceLastRep(): Promise<void> {
  const wait = lastShot + REP_QUIET_MS - Date.now();
  if (wait > 0) await sleep(wait);
}

/** Whether the bot died since the watch began. */
function deathSince(w: Watch): boolean {
  return w.deaths0 !== undefined && deaths > w.deaths0;
}

/** A fall off the bridge: one of 4 or more from the bridge's height. */
function offTheBridge(fell: string[]): boolean {
  return fell.some((f) => / from \([\d.-]+,6[4-9][\d.]*,/.test(f));
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`shelf ${rep} (${ARM}): z24b's bridge end, the model's mc.attack on the fireball just sent back while the ghast's next comes: answered, not pushed off`, { skip: !want("shelf"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await layThePlace();
    await kit();
    await standAt(STAND);
    await ghastThere();
    const w = watch();
    arena.body.reflexes.start();
    await sleep(1000);
    await bot.lookAt(new Vec3(GHAST_AT.x, GHAST_AT.y + GHAST_EYE, GHAST_AT.z), true);
    await sleep(300);
    await quietSinceLastRep();
    const stand = { x: r2(bot.entity.position.x), y: r2(bot.entity.position.y), z: r2(bot.entity.position.z) };
    // The first fireball between programs (the run's seventh); the model's program asked for as its answer begins, started by
    // the body at the answer's end (the run's: 4 ms after it).
    const first = await fire(w);
    await eventually(() => w.started.some((r) => r.t >= first.fired) || bot.health <= 0, "the first answer begun", 4000).catch(() => undefined);
    let programEnd: { status?: string; logs?: string[]; error?: unknown } | null = null;
    const program = arena.body
      .runProgram(MODEL_PROGRAM, { timeoutMs: 40000 })
      .then((r) => void (programEnd = { status: r.status, logs: r.logs, error: r.error }))
      .catch((e: unknown) => void (programEnd = { status: `threw ${String(e)}` }));
    const attackStart = (): number => w.calls.find((c) => c.name === "attack" && c.phase === "start")?.t ?? 0;
    await eventually(() => attackStart() > 0 || programEnd !== null || bot.health <= 0, "the attack begun", 8000).catch(() => undefined);
    let second: Shot | null = null;
    let ghastKilled: string | null = null;
    // The ghast as it is (no new one within a rep: the bot's bow may kill it, shoot_ghast).
    const ghastLives = async (): Promise<boolean> => {
      const there = /passed/i.test(await nether(`execute if entity @e[type=minecraft:ghast,tag=${TAG}]`).catch(() => ""));
      if (!there && ghastKilled === null) ghastKilled = `${r2((Date.now() - w.t0) / 1000)}s`;
      return there;
    };
    await sleep(Math.max(0, first.fired + SHOT_APART_MS - Date.now()));
    if (bot.health > 0 && (await ghastLives())) second = await fire(w);
    if (second) {
      await sleep(Math.max(0, second.fired + THIRD_AFTER_MS - Date.now()));
      if (bot.health > 0 && !deathSince(w) && (await ghastLives())) await fire(w);
    }
    const until = Date.now() + AFTER_MS;
    while (Date.now() < until) await sleep(200);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    arena.body.interrupt("the rep's end");
    stopNavigation(bot);
    await Promise.race([program, sleep(5000)]);
    const { died, falls: fell } = w.stop();
    const shots = shotsRead(w);
    const aStart = attackStart();
    const aEnd = w.calls.find((c) => c.name === "attack" && c.phase === "end")?.t ?? 0;
    const came = second?.spawned ?? second?.fired ?? 0;
    const burst = second?.gone ?? 0;
    const pe = programEnd as { status?: string; logs?: string[]; error?: unknown } | null;
    result("shelf", rep, {
      died,
      offTheBridge: offTheBridge(fell),
      falls: fell,
      minHealth: r1(w.minHealth),
      stand,
      secondAnswered: shots[1]?.answeredInTime ?? null,
      answered: shots.filter((s) => s.answeredInTime).length,
      hit: shots.filter((s) => (s.hits as unknown[]).length > 0).length,
      ghastKilled,
      attack: aStart ? `${r2((aEnd ? aEnd - aStart : Date.now() - aStart) / 1000)} s; the second came ${came ? r2((came - aStart) / 1000) : "-"} s into it; the attack ended ${aEnd && came ? r2((aEnd - came) / 1000) : "-"} s after it came${burst && aEnd ? `, ${r2((burst - aEnd) / 1000)} s before its end (burst or out of sight)` : ""}` : "none",
      program: pe ? `${pe.status}; ${JSON.stringify(pe.error ?? null).slice(0, 200)}; logs ${JSON.stringify(pe.logs ?? []).slice(0, 500)}` : "unended",
      shots,
      started: w.started.map((r) => `${r2((r.t - w.t0) / 1000)}s ${r.name} ${r.at} h${r.h}: ${r.why}`),
      ended: w.ended.map((r) => `${r2((r.t - w.t0) / 1000)}s ${r.name} ${r.at}: ${r.outcome}`),
      programs: w.programs.map((p) => `${r2((p.t - w.t0) / 1000)}s ${p.what}`),
      turns: w.turns.map((r) => `${r2((r.t - w.t0) / 1000)}s ${r.what}`),
      looks: w.looks.filter((l) => { const t = Number(l.split("s ")[0]); return t >= 1 && t <= 9; }).join(" "),
      calls: w.calls.filter((c) => c.name !== "observe" && c.name !== "nearbyEntities").map((c) => `${r2((c.t - w.t0) / 1000)}s ${c.name} ${c.phase}`),
      hurts: w.hurts.map((h) => `${r2((h.t - w.t0) / 1000)}s ${h.type} h${h.h}`),
      shotTimes: w.shots.map((s) => `#${s.n} fired ${r2((s.fired - w.t0) / 1000)}s came ${s.spawned ? r2((s.spawned - w.t0) / 1000) : "-"}s gone ${s.gone ? r2((s.gone - w.t0) / 1000) : "-"}s at ${s.goneAt ?? "-"}`)
    });
    await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
    if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
    if (CHECK) {
      assert.ok(!died, "alive");
      assert.ok(!offTheBridge(fell), `not off the bridge: ${fell.join("; ")}`);
    }
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`melee ${rep} (${ARM}): a program's mc.attack on a wither skeleton at hand, the ghast firing every 3 s: the mob at hand fought, the ghast branch held back as before`, { skip: !want("melee"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await layThePlace();
    await kit();
    await standAt(FLOOR);
    await ghastThere();
    const w = watch();
    arena.body.reflexes.start();
    await sleep(1000);
    await quietSinceLastRep();
    await summonArmed((c) => nether(c), `summon minecraft:wither_skeleton ${FLOOR.x - 1.6} ${FLOOR.y} ${FLOOR.z} {PersistenceRequired:1b,Tags:["${TAG}m"]}`);
    let skeleton: Entity | undefined;
    await eventually(() => !!(skeleton = Object.values(bot.entities).find((e) => e.name === "wither_skeleton")), "the skeleton seen", 5000);
    const t0 = Date.now();
    let programEnd: { status?: string; logs?: string[]; error?: unknown; value?: unknown } | null = null;
    const program = arena.body
      .runProgram(`return await mc.attack(${skeleton!.id}, { timeoutMs: 20000 });`, { timeoutMs: 30000 })
      .then((r) => void (programEnd = { status: r.status, logs: r.logs, error: r.error, value: r.value }))
      .catch((e: unknown) => void (programEnd = { status: `threw ${String(e)}` }));
    for (let i = 0; i < MELEE_SHOTS && bot.health > 0 && programEnd === null; i++) {
      await sleep(Math.max(0, t0 + 800 + i * 3000 - Date.now()));
      await ghastThere();
      await fire(w);
    }
    await Promise.race([program, sleep(20000)]);
    const fightEnd = Date.now();
    await sleep(3000);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    arena.body.interrupt("the rep's end");
    stopNavigation(bot);
    const { died, falls: fell } = w.stop();
    const pe = programEnd as { status?: string; logs?: string[]; error?: unknown; value?: unknown } | null;
    const inFight = w.started.filter((r) => r.t <= fightEnd);
    result("melee", rep, {
      died,
      falls: fell,
      minHealth: r1(w.minHealth),
      program: pe ? `${pe.status} after ${r2((fightEnd - t0) / 1000)} s; ${JSON.stringify(pe.value ?? pe.error ?? null).slice(0, 300)}` : "unended",
      ghastAnswersInFight: inFight.filter((r) => /ghast|fireball/.test(r.why)).map((r) => `${r2((r.t - w.t0) / 1000)}s ${r.name}`),
      shots: shotsRead(w),
      started: w.started.map((r) => `${r2((r.t - w.t0) / 1000)}s ${r.name} ${r.at} h${r.h}: ${r.why}`),
      ended: w.ended.map((r) => `${r2((r.t - w.t0) / 1000)}s ${r.name} ${r.at}: ${r.outcome}`),
      programs: w.programs.map((p) => `${r2((p.t - w.t0) / 1000)}s ${p.what}`),
      hurts: w.hurts.map((h) => `${r2((h.t - w.t0) / 1000)}s ${h.type} h${h.h}`)
    });
    await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
    if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  });
}
