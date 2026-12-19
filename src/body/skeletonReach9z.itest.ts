// Server tests of round 9z (docs/phases/9z.md). z9v-s6 (2026-11-24, the line 80b92ec, server 6) at 56.93 to 59 min:
// mc.exploreCave had bridged the bot out over a chamber 16 deep (its own cobblestone, one wide, nine long, from a
// pillar against the north wall), toward a frontier in a nook of the far wall; a skeleton stood in that nook, 7.6 off
// across the gap of 4 that was left. The skeletons' cycle (8v, fight_shooters) cut the program and stood there two
// minutes: its kill phase found no way (no blocks, no jumps in a fight), stood 2.5 s with the shield down, blocked
// again, and so in step with the skeleton's shots: 15 arrows, 14 with the shield down, health 20 to 7; it ran its 45 s,
// started again at once, and cut each of the model's programs within a second ("it held up the next program").
// The owner's word: when the bot cannot get to a skeleton it goes back instead of standing there; a gap one wide it
// jumps and attacks; only one too wide to jump sends it back. Both are here.
//
// The cases, each with the model's rhythm (a program of 6 s, mc.wait, then 4 s of the model's turn, again and again;
// the reflexes cut them as they would the model's), the skeleton held in its place (set back by a tp once it is 1.2
// from it), SKEL9Z_MS long (default 60 s):
//   - bridge: the run's own place (the fixture 9z-z9v-bridge, read from a copy of server 6's region files after the
//     run, laid where it was: the run's bridge and pillar, the three blocks the run placed after 57.9 min taken out),
//     the bot walked up its way (the reflexes' trail) to the bridge's end, the run's kit (iron chest, legs and boots, a
//     shield, a stone sword, 99 cobblestone, its food), the skeleton in the nook 7.6 off across the gap of 4;
//   - bridge1: the same with the bridge three longer: a gap of 1 before the far rim;
//   - gap1, gap5: a field of stone with a trench 11 deep across it wall to wall, 1 or 5 wide, the skeleton 7 off
//     across it before the far wall;
//   - roundshort, roundlong: the trench 5 wide and 13 or 33 long, the way round it about 20 or 40 blocks.
// Measured: alive, the lowest health, hits (and the shield up or down at each), kills, the cycle's starts, the seconds
// stood still in the skeleton's sight, the programs asked for and how they ended, where the bot ended (out of its
// sight, beside no drop of 4 or more).
// SKEL9Z names the cases (a comma list, all by default), SKEL9Z_REPS the reps (default 1), SKEL9Z_EXPECT=after adds
// the round's assertions. The file imports nothing of round 9z, so the same file runs on the line.
// Run with: npx tsx tools/coordinator/lockrun.ts 7 9z -- npx tsx --test --test-concurrency=1 src/body/skeletonReach9z.itest.ts
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ALL = "bridge,bridge1,gap1,gap5,roundshort,roundlong";
const ONLY = (process.env.SKEL9Z ?? ALL).split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.SKEL9Z_REPS ?? 1);
const CASE_MS = Number(process.env.SKEL9Z_MS ?? 60000);
const expectAfter = (process.env.SKEL9Z_EXPECT ?? "").trim() === "after";
const r1 = (v: number): number => Math.round(v * 10) / 10;
/** The model's program and its turn between programs. */
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;
const TAG = "Skel9z";
/** A skeleton's eyes over its feet. */
const SKELETON_EYE = 1.74;

// ---- the run's place --------------------------------------------------------------------------------------------

const SITE = "9z-z9v-bridge";
const overworld = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
/** The blocks the run placed after the cut (the flight's walls at 57.92, the placeNearby's at 58.97): taken out. */
const LATER = [
  { x: -4578, y: -27, z: -13389 },
  { x: -4578, y: -26, z: -13389 },
  { x: -4578, y: -27, z: -13388 }
];
/** bridge1: the bridge three longer, a gap of one (z -13384) before the far rim (z -13383). */
const LONGER = [-13387, -13386, -13385].map((z) => ({ x: -4578, y: -28, z }));
/** The run's way up to the bridge's end (feet), for the reflexes' trail: the ledge, the cobblestone at the pillar's foot, the pillar's top, the bridge. */
const WAY = [
  { x: -4584.5, y: -34, z: -13396.5 },
  { x: -4582.5, y: -34, z: -13396.5 },
  { x: -4580.5, y: -34, z: -13396.5 },
  { x: -4576.5, y: -33, z: -13396.5 },
  { x: -4577.5, y: -29, z: -13396.5 },
  ...[-13395.5, -13394.5, -13393.5, -13392.5, -13391.5, -13390.5, -13389.5, -13388.5, -13387.5].map((z) => ({ x: -4577.5, y: -27, z }))
];
/** The skeleton's nook in the far wall (the run's: (-4579.5, -27, -13380.3) all the two minutes). */
const RUN_SKELETON = { x: -4579.5, y: -27, z: -13380.5 };

type Kit = Array<[string, number]>;
/** z9v-s6's inventory at 56.93 min, less the raw iron, raw gold, coal and diamonds (the body's chores would smelt and craft them in the test's idle start). */
const RUN_KIT: Kit = [
  ["stone_sword", 1], ["iron_pickaxe", 1], ["stone_pickaxe", 2], ["cobblestone", 99], ["cobbled_deepslate", 11], ["gravel", 16], ["cooked_chicken", 10], ["cooked_porkchop", 7], ["cooked_mutton", 6],
  ["oak_planks", 7], ["stick", 6], ["torch", 2], ["crafting_table", 1], ["furnace", 1], ["oak_door", 3], ["bucket", 1], ["flint_and_steel", 1], ["feather", 15], ["flint", 5], ["acacia_log", 4]
];

// ---- the field --------------------------------------------------------------------------------------------------

/** The field's origin: its floor's top at N.y - 1; the bot faces +z, the trench from z 0. */
const N = { x: 7600, y: 150, z: 7600 };
const nat = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: N.x + x, y: N.y + y, z: N.z + z });
const FX = 22;
const LO = nat(-FX - 1, -13, -16);
const HI = nat(FX + 1, 6, 13);
/** The field's skeleton: before the far wall, 7 off the bot at the trench's edge. */
const FIELD_SKELETON = nat(0, 0, 6);
const FIELD_SPOT = { x: FIELD_SKELETON.x + 0.5, y: FIELD_SKELETON.y, z: FIELD_SKELETON.z + 0.5 };
const FIELD_START = nat(0, 0, -12);
const FIELD_EDGE = nat(0, 0, -1);
const FIELD_KIT: Kit = [["stone_sword", 1], ["iron_pickaxe", 1], ["cobblestone", 64], ["cooked_beef", 16]];

async function fillAll(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

/** Stone 12 deep, a trench `width` wide (z 0 on) from x -half to half, 11 deep; a far wall at z 7 (the skeleton before it at x 0, z 6, held there: no nook, its sight free along the far side); barriers round it; lit. */
async function field(width: number, half: number): Promise<void> {
  await h.run(`forceload add ${LO.x} ${LO.z} ${HI.x} ${HI.z}`);
  await h.run(`kill @e[type=!minecraft:player,x=${LO.x},y=${LO.y},z=${LO.z},dx=${HI.x - LO.x},dy=${HI.y - LO.y},dz=${HI.z - LO.z}]`).catch(() => undefined);
  for (let z = LO.z; z <= HI.z; z += 8) await fillAll({ x: LO.x, y: LO.y, z }, { x: HI.x, y: HI.y, z: Math.min(HI.z, z + 7) }, "minecraft:air");
  await fillAll(nat(-FX, -12, -15), nat(FX, -1, 12), "minecraft:stone");
  await fillAll(nat(-half, -11, 0), nat(half, -1, width - 1), "minecraft:air");
  await fillAll(nat(-FX, 0, 7), nat(FX, 3, 7), "minecraft:stone");
  await fillAll(nat(-FX, 0, 8), nat(FX, 3, 12), "minecraft:stone");
  for (const [lo, hi] of [
    [nat(-FX - 1, -12, -16), nat(-FX - 1, 6, 13)],
    [nat(FX + 1, -12, -16), nat(FX + 1, 6, 13)],
    [nat(-FX - 1, -12, -16), nat(FX + 1, 6, -16)],
    [nat(-FX - 1, -12, 13), nat(FX + 1, 6, 13)]
  ]) await fillAll(lo, hi, "minecraft:barrier");
  for (let x = -FX + 3; x <= FX; x += 7) for (let z = -14; z <= 6; z += 7) await fillAll(nat(x, 4, z), nat(x, 4, z), "minecraft:light[level=15]");
}

// ---- the watch ----------------------------------------------------------------------------------------------------

interface Outcome {
  died: boolean;
  /** The death's message, when it died. */
  by: string;
  lowest: number;
  end: number;
  hits: string[];
  killed: boolean;
  fights: number;
  started: string[];
  ended: string[];
  programs: string[];
  /** Programs that ran to their end. */
  programsOk: number;
  /** Seconds the bot stood still (on the ground, under 0.05 a tick) in the skeleton's sight with it alive; of them, in the skeletons' cycle. */
  stoodInSight: number;
  stoodInCycle: number;
  /** At the end: out of its sight; beside no drop of 4 or more. */
  outOfSight: boolean;
  firm: boolean;
  where: string;
  track: string[];
  /** The step guard's and the rim guard's holds (nav.ts step_held, rimGuard.ts rim_hold), for the jumps. */
  held: string[];
}

const skeletons = (): Entity[] => Object.values(arena.bot.entities).filter((e) => e.name === "skeleton" && !!e.position && (e as { health?: number }).health !== 0 && e.isValid !== false);

/** Vanilla's line of sight from the skeleton's eyes to the bot's (the blocks' shapes as the client has them). */
function seenBy(s: Entity): boolean {
  const bot = arena.bot;
  const from = s.position.offset(0, SKELETON_EYE, 0);
  const to = bot.entity.position.offset(0, 1.62, 0);
  const d = from.distanceTo(to);
  if (d > 16) return false;
  return !bot.world.raycast(from, to.minus(from).normalize(), d);
}

/** Beside no column open 4 or more below the bot's floor (the 8 cells round it). */
function firmGround(): boolean {
  const bot = arena.bot;
  const f = bot.entity.position.floored();
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    let open = 0;
    for (let dy = 1; dy <= 4; dy++) {
      const b = bot.blockAt(new Vec3(f.x + dx, f.y - dy, f.z + dz));
      if (!b || b.boundingBox === "block") break;
      open += 1;
    }
    if (open >= 4) return false;
  }
  return true;
}

/** The watch: `setOn` (the skeleton set on the bot) with the listeners on, then `ms` of the model's rhythm. */
async function watch(ms: number, spot: { x: number; y: number; z: number }, setOn: () => Promise<void>): Promise<Outcome> {
  const bot = arena.bot;
  const t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const started: string[] = [];
  const ended: string[] = [];
  const hits: string[] = [];
  const programs: string[] = [];
  const track: string[] = [];
  let died = false;
  let lowest = bot.health;
  let last = bot.health;
  let fights = 0;
  let programsOk = 0;
  let stoodTicks = 0;
  let cycleTicks = 0;
  let over = false;
  let lastPos = bot.entity.position.clone();
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec()} ${d.name}: ${d.why.slice(0, 220)}`);
    if (d.name === "fight_shooters") fights += 1;
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    ended.push(`${sec()} ${d.name}: ${(d.outcome ?? "").slice(0, 260)}`);
  };
  const held: string[] = [];
  let rimHolds = 0;
  const onStepHeld = (what: string): void => {
    if (held.length < 30) held.push(`${sec()} ${String(what).slice(0, 160)}`);
  };
  const onRim = (): void => {
    rimHolds += 1;
    if (rimHolds === 1 || rimHolds % 20 === 0) held.push(`${sec()} rim_hold (${rimHolds})`);
  };
  const onDeath = (): void => {
    died = true;
  };
  let by = "";
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava/.test(text)) by = text;
  };
  const onHealth = (): void => {
    if (bot.health < last - 0.01 && bot.health > 0) {
      const shield = bot.inventory.slots[45]?.name === "shield" ? (bot.usingHeldItem ? "up" : "down") : "none";
      hits.push(`${sec()} ${r1(last)}->${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} shield ${shield}`);
    }
    last = bot.health;
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onTick = (): void => {
    const e = bot.entity;
    const s = skeletons()[0];
    if (s && e.onGround && Math.hypot(e.position.x - lastPos.x, e.position.z - lastPos.z) < 0.05 && seenBy(s)) {
      stoodTicks += 1;
      if (arena.body.reflexes.reacting === "fight_shooters") cycleTicks += 1;
    }
    lastPos = e.position.clone();
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("step_held" as never, onStepHeld as never);
  bot.on("rim_hold" as never, onRim as never);
  bot.on("death", onDeath);
  bot.on("message", onChat as never);
  bot.on("health", onHealth);
  bot.on("physicsTick", onTick);
  await setOn();
  // The skeleton held in its place: set back by a tp once it is 1.2 from it.
  const hold = setInterval(() => void h.run(`tp @e[type=minecraft:skeleton,tag=${TAG},x=${spot.x},y=${spot.y},z=${spot.z},distance=1.2..] ${spot.x} ${spot.y} ${spot.z}`).catch(() => undefined), 1000);
  // The model's rhythm: a program, the model's turn, again.
  const model = (async (): Promise<void> => {
    while (!over && !died) {
      const asked = Date.now();
      const r = await arena.body.runProgram(`await mc.wait(${PROGRAM_MS}); return "waited";`, { timeoutMs: 60000 }).catch((e: unknown) => ({ status: "error", error: { message: String(e) }, durationMs: 0 }) as unknown as Awaited<ReturnType<typeof arena.body.runProgram>>);
      const why = String((r as { error?: { message?: string } }).error?.message ?? "").replace(/\s+/g, " ").slice(0, 120);
      const ran = (r as { durationMs?: number }).durationMs ?? 0;
      programs.push(`${((asked - t0) / 1000).toFixed(1)} asked, held ${((Date.now() - asked - ran) / 1000).toFixed(1)} s, ran ${(ran / 1000).toFixed(1)} s ${r.status}${why ? `: ${why}` : ""}`);
      if (r.status === "ok") programsOk += 1;
      if (over || died) break;
      await sleep(MODEL_TURN_MS);
    }
  })();
  let lastTrack = 0;
  const until = Date.now() + ms;
  try {
    while (Date.now() < until && !died) {
      if (Date.now() - lastTrack >= 2000 && track.length < 80) {
        lastTrack = Date.now();
        const p = bot.entity.position;
        const s = skeletons()[0];
        track.push(`${sec()} (${r1(p.x)},${r1(p.y)},${r1(p.z)}) h${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}${s ? ` sk@${r1(s.position.distanceTo(p))}${seenBy(s) ? " seen" : ""}` : " no skeleton"}`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    clearInterval(hold);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("step_held" as never, onStepHeld as never);
    bot.removeListener("rim_hold" as never, onRim as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("message", onChat as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("physicsTick", onTick);
  }
  const s = skeletons()[0];
  const outOfSight = !s || !seenBy(s);
  const firm = firmGround();
  const p = bot.entity.position;
  const where = `(${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)})`;
  const end = died ? 0 : r1(bot.health);
  // Killed: the test's skeleton is gone from the world (the server's word: the client's after a death says nothing).
  const killed = !/passed/i.test(await h.run(`execute if entity @e[type=minecraft:skeleton,tag=${TAG}]`).catch(() => "passed"));
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, lowest: died ? 0 : r1(lowest), end, hits, killed, fights, started, ended, programs, programsOk, stoodInSight: r1(stoodTicks / 20), stoodInCycle: r1(cycleTicks / 20), outOfSight, firm, where, track, held };
}

function report(t: TestContext, label: string, o: Outcome): void {
  const down = o.hits.filter((x) => x.endsWith("shield down")).length;
  const lines = [
    `${label}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, ${o.hits.length} hits (${down} with the shield down), ${o.killed ? "the skeleton killed" : "the skeleton alive"}, fight_shooters ${o.fights} times, stood in its sight ${o.stoodInSight} s (${o.stoodInCycle} s in fight_shooters), programs ok ${o.programsOk} of ${o.programs.length}, at the end ${o.outOfSight ? "out of its sight" : "in its sight"}, ${o.firm ? "firm ground" : "beside a drop"} at ${o.where}`,
    `${label} programs: ${o.programs.join(" | ")}`,
    `${label} started: ${o.started.join(" | ")}`,
    `${label} ended: ${o.ended.join(" | ")}`,
    `${label} hits: ${o.hits.join(" | ")}`,
    `${label} track: ${o.track.join("; ")}`,
    `${label} held: ${o.held.join(" | ")}`
  ];
  for (const l of lines) {
    t.diagnostic(l);
    console.log(l);
  }
}

// ---- the set-up -----------------------------------------------------------------------------------------------------

async function kit(items: Kit, helmet: boolean): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item, n]) => inventoryCount(bot, item) >= n), "the kit", 10000);
  if (helmet) await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[6]?.name === "iron_chestplate", "the kit on", 8000);
}

/** The bot out of the way, the reflexes off, nothing about. */
async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  await arena.cmd("effect clear {bot}");
}

/** Full health, food 16 (the run's) with no saturation. */
async function health(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => bot.food <= 16, "food 16", 20000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await eventually(() => bot.health >= 20, "health full", 8000);
}

/** The skeleton at `spot` with a bow, held, set on the bot (the bot untouchable meanwhile); `still`: without its AI (it does not shoot or move). */
async function skeletonAt(spot: { x: number; y: number; z: number }, fireproof: boolean, still = false): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 6 255 true");
  await h.run(`kill @e[type=minecraft:skeleton,tag=${TAG}]`).catch(() => undefined);
  const out = await summonArmed(h.run, `summon minecraft:skeleton ${spot.x} ${spot.y} ${spot.z} {PersistenceRequired:1b,CanPickUpLoot:0b,${still ? "NoAI:1b," : ""}Tags:["${TAG}"],equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
  assert.match(out, /Summoned/, out);
  await eventually(() => skeletons().length >= 1, "the skeleton at the client", 8000);
  if (fireproof) await h.run(`effect give @e[type=minecraft:skeleton,tag=${TAG}] minecraft:fire_resistance infinite 0 true`);
  await h.run(`damage @e[type=minecraft:skeleton,tag=${TAG},limit=1] 0.5 minecraft:player_attack by ${bot.username}`);
  await sleep(1500);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await sleep(300);
}

/** The run's place laid afresh (bridge1: the bridge three longer), the bot walked up the run's way to the bridge's end, the skeleton in its nook. */
async function runPlace(longer: boolean): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  await quiet();
  setPerception(bot, VANILLA);
  await overworld("tp {bot} 8200.5 200 8200.5");
  const K = site.kept;
  await overworld(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0},dz=${K.z1 - K.z0}]`).catch(() => undefined);
  await laySite(overworld, site);
  for (const c of LATER) await overworld(`setblock ${c.x} ${c.y} ${c.z} minecraft:air`);
  if (longer) for (const c of LONGER) await overworld(`setblock ${c.x} ${c.y} ${c.z} minecraft:cobblestone`);
  await kit(RUN_KIT, false);
  await arena.cmd("time set 18000");
  await overworld(`tp {bot} ${WAY[0].x} ${WAY[0].y} ${WAY[0].z} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.x - WAY[0].x) < 0.1 && bot.entity.onGround, "the bot on the ledge", 20000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)), "the place's chunks at the client", 30000);
  await health();
  // Up the run's way with the reflexes on: their trail is the way back.
  arena.body.reflexes.start();
  for (const p of longer ? [...WAY, ...[-13386.5, -13385.5, -13384.5].map((z) => ({ x: -4577.5, y: -27, z }))] : WAY) {
    await overworld(`tp {bot} ${p.x} ${p.y} ${p.z} 0 0`);
    await eventually(() => bot.entity.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 0.2, `the bot at ${p.z}`, 8000);
    await sleep(400);
  }
  await eventually(() => bot.entity.onGround, "on the bridge", 4000);
}

/** The field with its trench; the bot walked up to the trench's edge (the trail), the skeleton across it before the far wall. */
async function fieldPlace(width: number, half: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  setPerception(bot, VANILLA);
  await field(width, half);
  await kit(FIELD_KIT, true);
  await arena.cmd("time set 18000");
  await h.run(`tp {bot} ${FIELD_START.x + 0.5} ${FIELD_START.y} ${FIELD_START.z + 0.5} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.z - (FIELD_START.z + 0.5)) < 0.2 && bot.entity.onGround, "the bot at the start", 20000);
  await eventually(() => h.nameAt(nat(0, -1, 0)) === undefined || h.nameAt(nat(0, -1, 0)) === "air", "the trench at the client", 10000).catch(() => undefined);
  await health();
  arena.body.reflexes.start();
  for (let z = FIELD_START.z + 1; z <= FIELD_EDGE.z; z++) {
    await h.run(`tp {bot} ${FIELD_START.x + 0.5} ${FIELD_START.y} ${z + 0.5} 0 0`);
    await eventually(() => Math.abs(bot.entity.position.z - (z + 0.5)) < 0.2, `the bot at ${z}`, 8000);
    await sleep(400);
  }
}

before(async () => {
  arena = await openArena("Skel9zBot");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await h.run(`kill @e[type=minecraft:skeleton,tag=${TAG}]`).catch(() => undefined);
  await unloadSite(overworld, readSite(SITE)).catch(() => undefined);
  await h.run(`forceload remove ${LO.x} ${LO.z} ${HI.x} ${HI.z}`).catch(() => undefined);
  await overworld("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Out of reach: alive, not stood at it by the cycle (at most twice, 10 s still in its sight in it: a block phase and the way asked), the model's programs run (3 at least). */
function assertWentBack(o: Outcome): void {
  assert.equal(o.died, false, "alive");
  assert.ok(o.fights <= 2, `fight_shooters ${o.fights} times`);
  assert.ok(o.stoodInCycle <= 10, `stood in its sight in the cycle ${o.stoodInCycle} s`);
  assert.ok(o.programsOk >= 3, `programs ok ${o.programsOk} of ${o.programs.length}`);
}

/** In reach by a jump or a short way round: alive, the skeleton killed. */
function assertKilled(o: Outcome): void {
  assert.equal(o.died, false, "alive");
  assert.ok(o.killed, "the skeleton killed");
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`bridge ${rep}: on its own bridge over the chamber, the skeleton 7.6 off across a gap of 4 (z9v-s6's place): not stood at, back out of its sight, the programs run`, { skip: !want("bridge") }, async (t) => {
    await runPlace(false);
    const o = await watch(CASE_MS, RUN_SKELETON, () => skeletonAt(RUN_SKELETON, false));
    report(t, `BRIDGE ${rep}`, o);
    if (expectAfter) assertWentBack(o);
  });
  // The gap's column is 16 deep: by the fight's rim rule (7b's margin) jumped at health 19 and more only; after an arrow
  // the bot goes back. Either way not stood at.
  test(`bridge1 ${rep}: the same bridge three longer, a gap of 1 (16 deep) before the far rim: jumped and the skeleton killed at 19 or more, else back out of its sight; not stood at`, { skip: !want("bridge1") }, async (t) => {
    await runPlace(true);
    const o = await watch(CASE_MS, RUN_SKELETON, () => skeletonAt(RUN_SKELETON, false));
    report(t, `BRIDGE1 ${rep}`, o);
    if (expectAfter) {
      assert.equal(o.died, false, "alive");
      assert.ok(o.killed || o.outOfSight, "the skeleton killed, or the bot out of its sight");
      assert.ok(o.fights <= 2 && o.stoodInCycle <= 10, `not stood at: fight_shooters ${o.fights} times, ${o.stoodInCycle} s in it in its sight`);
    }
  });
  // Not in the defaults: the jump's mechanics on the run's own gap (16 deep) at full health, the skeleton without its AI
  // (no arrow, no step: on the bot by being within 6 of it), so no hurt comes before the jump.
  test(`bridge1still ${rep}: the bridge three longer, the skeleton in the nook without its AI, health 20: jumped the gap of 1 and the skeleton killed`, { skip: !want("bridge1still") }, async (t) => {
    await runPlace(true);
    const o = await watch(Math.min(CASE_MS, 30000), RUN_SKELETON, () => skeletonAt(RUN_SKELETON, false, true));
    report(t, `BRIDGE1STILL ${rep}`, o);
    if (expectAfter) assertKilled(o);
  });
  test(`gap1 ${rep}: a trench 1 wide and 11 deep wall to wall, the skeleton 7 off across it: jumped and the skeleton killed`, { skip: !want("gap1") }, async (t) => {
    await fieldPlace(1, FX);
    const o = await watch(CASE_MS, FIELD_SPOT, () => skeletonAt(FIELD_SPOT, true));
    report(t, `GAP1 ${rep}`, o);
    if (expectAfter) assertKilled(o);
  });
  test(`gap5 ${rep}: a trench 5 wide wall to wall, the skeleton 7 off across it: not stood at, the programs run`, { skip: !want("gap5") }, async (t) => {
    await fieldPlace(5, FX);
    const o = await watch(CASE_MS, FIELD_SPOT, () => skeletonAt(FIELD_SPOT, true));
    report(t, `GAP5 ${rep}`, o);
    if (expectAfter) assertWentBack(o);
  });
  test(`roundshort ${rep}: a trench 5 wide and 13 long, the way round it about 20: walked round and the skeleton killed`, { skip: !want("roundshort") }, async (t) => {
    await fieldPlace(5, 6);
    const o = await watch(CASE_MS, FIELD_SPOT, () => skeletonAt(FIELD_SPOT, true));
    report(t, `ROUNDSHORT ${rep}`, o);
    if (expectAfter) assertKilled(o);
  });
  test(`roundlong ${rep}: a trench 5 wide and 33 long, the way round it about 40: not stood at, the programs run`, { skip: !want("roundlong") }, async (t) => {
    await fieldPlace(5, 16);
    const o = await watch(CASE_MS, FIELD_SPOT, () => skeletonAt(FIELD_SPOT, true));
    report(t, `ROUNDLONG ${rep}`, o);
    if (expectAfter) assertWentBack(o);
  });
}
