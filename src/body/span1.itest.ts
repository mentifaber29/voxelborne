// Round span1 on the server (docs/phases/span1.md; ghastBridge.ts spanKnobs): a lava bridge one block wide with a ghast's fireball
// coming, the line (SPAN_GHAST off: every ghast answer as before) against the fix (face_ghast for a ghast within 16, the hit back
// for a farther one's ball where no stand off its line is reached before it).
// The place, built by command in the Nether (no fixture): a box of barrier 41 wide and 41 high at (3200, 60, 3200), lava at its
// floor (y 61 to 62), a shore of netherrack 5 by 5 (top y 80) and a bridge of cobblestone one block wide along +x from it, 8 long
// (x 3207 to 3214, z 3233, top y 80): 18 over the lava. mob_griefing off (the bursts leave the bridge; their push is the same),
// difficulty hard (the whole runs'), both put back after.
// Each rep: the bot on the bridge's cell x 3212 (2 from its end) with cmp1's kit (a golden helmet, iron armour, a shield in the off
// hand, an iron sword), health 20, a program standing in it (mc.wait), the vanilla profile; a still ghast (no AI, silent) and its
// fireball by command, the ghast's sounds by playsound:
// - A, cmp1-haiku: the ghast 4.7 north and 2.7 under the feet (the run's place to the bot), its cries 3 s and 1.5 s before; the bot
//   looking east along the bridge (the run's look was elsewhere); its warn, then the ball made where the run's was, 2 from the eyes,
//   at the speed of a fresh shot (0.1 a tick) from there at the bot's middle (the game's aim: from the ball's feet).
// - B: the ghast 10 north at the bot's height, its cries as A's, the bot looking east; its ball made as the game makes it (4 out
//   of the ghast along its look, at its middle's height + 0.5), aimed at the bot's middle.
// - C, a far ghast across the bridge: 29 north at the bot's height, the bot looking at it (20c4's turn to a shot heard); its ball made
//   4 out of it (25 to fly, about 1.3 s): a stand 3 along the bridge is off its line, and at first in reach.
// - D, a far ghast along the bridge's line (z9w's): 25 east at the bot's height, the bot looking at it; no stand off its line.
// - E, cmp1-sonnet: the bridge cut after x 3212 and a ledge one higher beyond the gap (x 3214 on), the bot walking from x 3208
//   onto the ledge (mc.goTo; no blocks carried: the walk jumps the gap, as the run's did); a ghast 20 off to the north-east (over
//   16), its ball, long on its way (SPAN1_E_SPEED a tick), fired at the gap's edge as the bot passes x SPAN1_E_AT: it comes as the
//   walk jumps.
// - F, the bridge's own routine: no bridge yet, a far shore 12 beyond the shore, the bot at the shore's rim bridging east
//   (mc.bridge); once it is 3 out, a ghast summoned 10 north at its height, its cries; 2.5 s on, its warn and its ball as B's. The
//   line's bridge gives up and sprints back to the shore; the fix's stands (lavaBridge.ts spanHold) for face_ghast.
// Watched SPAN1_CASE_MS (7 s): the reactions and their words, the hurts, the falls, the deaths, the lowest health, the ball's
// nearest to the bot's middle, whether it went back off (its last place farther than its nearest by 4 or more, the burst away from
// the bot), the ghast hurt, where the bot ended.
// SPAN1_ARMS (default "line,fix", by turns within a rep), SPAN1_CASES (default "A,B,C,D,E"), SPAN1_REPS (default 2), SPAN1_ASSERT=1
// asserts the fix arm alive with no fall of 3 or more.
// Run (one server-test job, a test server of its own):
//   SPAN1_REPS=3 npm run test:file -- src/body/span1.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { recordFalls, type FallRecord } from "./fallLog";
import { spanKnobs, spanStand } from "./ghastBridge";
import { forgetLavaBridgePause } from "./lavaBridge";
import { forgetMobs } from "./mobKnown";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetShotsHeard } from "./shotSight";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";

const ARMS = (process.env.SPAN1_ARMS ?? "line,fix").split(",").filter(Boolean);
const CASES = (process.env.SPAN1_CASES ?? "A,B,C,D,E,F").split(",").filter(Boolean);
const E_AT = Number(process.env.SPAN1_E_AT ?? 3210.6);
const E_SPEED = Number(process.env.SPAN1_E_SPEED ?? 1.0);
const REPS = Number(process.env.SPAN1_REPS ?? 2);
const CHECK = process.env.SPAN1_ASSERT === "1";
const CASE_MS = Number(process.env.SPAN1_CASE_MS ?? 7000);
const DIFFICULTY = process.env.SPAN1_DIFFICULTY ?? "hard";
const TAG = "span1";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const falls: FallRecord[] = [];
let deaths = 0;
let griefing: string | null = null;
let lastEnd = 0;
/** No dodge of a rep within the next one's 9t repeat (15 s) or 12b's pin (20 s). */
const QUIET_MS = 21000;

const X0 = 3200;
const Z0 = 3200;
const Y0 = 60;
const SIZE = 40;
const TOP = 80;
const BRIDGE = { x0: 3207, x1: 3214, z: 3233 };
const SHORE = { x0: 3202, x1: 3206, z0: 3231, z1: 3235 };
const STAND = new Vec3(3212.5, TOP + 1, 3233.5);
const BOX = `x=${X0},y=${Y0},z=${Z0},dx=${SIZE},dy=${SIZE},dz=${SIZE}`;
const EAST = -90;
const NORTH = 180;

interface Case {
  /** The ghast's feet, from the bot's feet. */
  ghast: Vec3;
  /** The bot's look (Minecraft yaw). */
  yaw: number;
  /** The ghast's cries before the shot (heard, not seen). */
  cries: boolean;
  /** Where the ball is made: its feet from the bot's feet, or null for 4 out of the ghast's middle toward the bot's middle. */
  ball: Vec3 | null;
  words: string;
}

const CASE: Record<string, Case> = {
  A: { ghast: new Vec3(0.07, -2.71, -4.74), yaw: EAST, cries: true, ball: new Vec3(-0.19, -0.21, -0.75), words: "cmp1-haiku: a ghast 4.7 north and 2.7 under the feet, heard; its ball made 2 from the eyes" },
  B: { ghast: new Vec3(0, -1.1, -10), yaw: EAST, cries: true, ball: null, words: "a ghast 10 north at the bot's height, heard; its ball made 4 out of it" },
  C: { ghast: new Vec3(0, -1.1, -29), yaw: NORTH, cries: false, ball: null, words: "a ghast 29 north at the bot's height, seen; its ball 25 to fly, a stand 3 along the bridge off its line" },
  D: { ghast: new Vec3(25, -1.1, 0), yaw: EAST, cries: false, ball: null, words: "a ghast 25 east along the bridge's line, seen; no stand off its line" },
  E: { ghast: new Vec3(18.7, -0.6, -14), yaw: EAST, cries: false, ball: null, words: "cmp1-sonnet: the walk on the bridge jumping a gap onto a ledge, a ghast 20 off north-east, its ball at the jump" },
  F: { ghast: new Vec3(0, -1.1, -10), yaw: -EAST, cries: true, ball: null, words: "the bridge's routine under way 3 out, a ghast come 10 north, heard; its ball" }
};
/** F: the bot's start at the shore's rim, the bridge's goal. */
const F_START = new Vec3(3206.5, TOP + 1, 3233.5);
const F_GOAL = { x: 3221, z: 3233 };
/** E: the bot's start on the bridge, the ledge's cell it walks to, the point of the jump its ball is aimed at (the middle mid-jump). */
const E_START = new Vec3(3208.5, TOP + 1, 3233.5);
const E_GOAL = { x: 3215, y: TOP + 2, z: 3233 };
const E_AIM = new Vec3(3213.3, TOP + 2.3, 3233.5);

async function fill(lo: [number, number, number], hi: [number, number, number], block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 60; attempt++) {
    reply = await nether(`fill ${lo.join(" ")} ${hi.join(" ")} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(150);
  }
  throw new Error(`fill answered "${reply}"`);
}

/** The bridge and its shore laid again, fire out, the rest of the box air over its lava; E: the gap and the ledge beyond it. */
async function layBridge(gap = false, short = false): Promise<void> {
  await fill([X0 + 1, TOP - 3, Z0 + 1], [X0 + SIZE - 1, TOP + 8, Z0 + SIZE - 1], "minecraft:air");
  await fill([SHORE.x0, TOP, SHORE.z0], [SHORE.x1, TOP, SHORE.z1], "minecraft:netherrack");
  if (!short) await fill([BRIDGE.x0, TOP, BRIDGE.z], [gap ? 3212 : BRIDGE.x1, TOP, BRIDGE.z], "minecraft:cobblestone");
  if (gap) await fill([3214, TOP, 3231], [3218, TOP + 1, 3235], "minecraft:netherrack");
  // F: a far shore for mc.bridge (it bridges only to one), 10 beyond the bridge's 2 cells.
  if (short) await fill([3219, TOP, 3231], [3223, TOP, 3235], "minecraft:netherrack");
}

function setArm(arm: string): void {
  spanKnobs.on = arm !== "line";
}

before(async () => {
  arena = await openArena("Span1Bot");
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
  await arena.cmd("gamerule mob_griefing false");
  const t0 = Date.now();
  await nether(`forceload add ${X0} ${Z0} ${X0 + SIZE} ${Z0 + SIZE}`);
  const X1 = X0 + SIZE;
  const Z1 = Z0 + SIZE;
  const Y1 = Y0 + SIZE;
  // The shell: floor, lid, four walls (each within fill's 32768).
  await fill([X0, Y0, Z0], [X1, Y0, Z1], "minecraft:barrier");
  await fill([X0, Y1, Z0], [X1, Y1, Z1], "minecraft:barrier");
  await fill([X0, Y0, Z0], [X0, Y1, Z1], "minecraft:barrier");
  await fill([X1, Y0, Z0], [X1, Y1, Z1], "minecraft:barrier");
  await fill([X0, Y0, Z0], [X1, Y1, Z0], "minecraft:barrier");
  await fill([X0, Y0, Z1], [X1, Y1, Z1], "minecraft:barrier");
  for (let y = Y0 + 1; y < Y1; y += 13) await fill([X0 + 1, y, Z0 + 1], [X1 - 1, Math.min(y + 12, Y1 - 1), Z1 - 1], "minecraft:air");
  await fill([X0 + 1, Y0 + 1, Z0 + 1], [X1 - 1, Y0 + 2, Z1 - 1], "minecraft:lava");
  await layBridge();
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  console.log(`${TAG}: built the box in ${Math.round((Date.now() - t0) / 1000)} s`);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  spanKnobs.on = true;
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("difficulty easy").catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (griefing) await arena?.cmd(`gamerule mob_griefing ${griefing}`).catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await nether(`forceload remove ${X0} ${Z0} ${X0 + SIZE} ${Z0 + SIZE}`).catch(() => undefined);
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
  forgetMobs(arena.bot);
});

/** cmp1's kit in the Nether: a golden helmet, iron chest, legs and boots, a shield in the off hand, an iron sword, food, blocks. */
async function kit(blocks = true): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [item, n] of [["iron_sword", 1], ["iron_pickaxe", 1], ["cooked_beef", 16], ...(blocks ? [["cobblestone", 64], ["netherrack", 32]] : [])] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "iron_sword"), "the kit on", 10000);
  const pick = bot.inventory.items().find((i) => i.name === (blocks ? "cobblestone" : "iron_pickaxe"));
  if (pick) await bot.equip(pick, "hand").catch(() => undefined);
}

async function vitals(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
}

async function toTheBridge(yaw: number, gap = false, short = false): Promise<void> {
  const bot = arena.bot;
  await layBridge(gap, short);
  const at = gap ? E_START : short ? F_START : STAND;
  await nether(`tp ${bot.username} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05, "on the bridge", 30000);
  await eventually(() => (short ? bot.blockAt(new Vec3(BRIDGE.x0, TOP, BRIDGE.z))?.name === "air" && bot.blockAt(new Vec3(3219, TOP, BRIDGE.z))?.name === "netherrack" : bot.blockAt(new Vec3(gap ? 3212 : BRIDGE.x1, TOP, BRIDGE.z))?.name === "cobblestone") && bot.blockAt(new Vec3(SHORE.x0, TOP, SHORE.z0))?.name === "netherrack" && (!gap || (bot.blockAt(new Vec3(3213, TOP, BRIDGE.z))?.name === "air" && bot.blockAt(new Vec3(3214, TOP + 1, BRIDGE.z))?.name === "netherrack")), "the bridge at the client", 20000);
  await eventually(() => bot.entity.onGround, "on its floor", 10000);
}

interface Watch {
  started: string[];
  ended: string[];
  hurts: string[];
  minHealth: number;
  lowest: number;
  ballNear: number;
  ballNearAt: string;
  ballLast: number;
  ghastHurt: number;
  explosion: string;
  stop(): { died: boolean; falls: string[] };
}

function watch(ghastAt: Vec3): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const falls0 = falls.length;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => {
    const p = bot.entity?.position;
    return p ? `(${r1(p.x)},${r1(p.y)},${r1(p.z)})` : "(?)";
  };
  const w: Watch = { started: [], ended: [], hurts: [], minHealth: bot.health, lowest: bot.entity.position.y, ballNear: Infinity, ballNearAt: "", ballLast: Infinity, ghastHurt: 0, explosion: "", stop: () => ({ died: false, falls: [] }) };
  let ballId: number | null = null;
  let ghastId: number | null = null;
  const onSpawn = (e: { id: number; name?: string; position: Vec3 }): void => {
    if (e.name === "fireball" && ballId === null) ballId = e.id;
    if (e.name === "ghast" && ghastId === null && e.position.distanceTo(ghastAt) < 1) ghastId = e.id;
  };
  for (const e of Object.values(bot.entities)) if (e.name === "ghast" && e.position.distanceTo(ghastAt) < 1) ghastId = e.id;
  const onStart = (d: { name: string; why: string }): void => void w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 280)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 280)}`);
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    w.lowest = Math.min(w.lowest, bot.entity.position.y);
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    const e = ballId === null ? undefined : bot.entities[ballId];
    if (e?.position) {
      const d = e.position.offset(0, 0.5, 0).distanceTo(bot.entity.position.offset(0, 0.9, 0));
      w.ballLast = d;
      if (d < w.ballNear) {
        w.ballNear = d;
        w.ballNearAt = `${at()} bot ${where()} ${bot.entity.onGround ? "g" : "a"}`;
      }
    }
  };
  const client = (bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void; removeListener(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  const onDamage = (p: Record<string, unknown>): void => {
    if (ghastId !== null && p.entityId === ghastId) {
      w.ghastHurt += 1;
      return;
    }
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const t = at();
    const pos = where();
    setTimeout(() => w.hurts.push(`${t} ${DAMAGE_TYPES[p.sourceTypeId as number] ?? p.sourceTypeId} at ${pos} h${r1(bot.health)}`), 150);
  };
  const onExplosion = (p: Record<string, unknown>): void => {
    const c = (p.center ?? p) as { x?: number; y?: number; z?: number };
    if (typeof c.x !== "number" || !bot.entity?.position) return;
    const d = new Vec3(c.x, c.y ?? 0, c.z ?? 0).distanceTo(bot.entity.position.offset(0, 0.9, 0));
    w.explosion ||= `${at()} ${r1(d)} from the bot's middle at (${r1(c.x)},${r1(c.y ?? 0)},${r1(c.z ?? 0)})`;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("physicsTick", onTick);
  bot.on("entitySpawn", onSpawn as never);
  client.on("damage_event", onDamage);
  client.on("explosion", onExplosion);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("entitySpawn", onSpawn as never);
    client.removeListener("damage_event", onDamage);
    client.removeListener("explosion", onExplosion);
    return { died: deaths > deaths0, falls: falls.slice(falls0).filter((f) => f.blocks >= 2).map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) to (${r1(f.to.x)},${r1(f.to.y)},${r1(f.to.z)}) into ${f.landedIn}`) };
  };
  return w;
}

const motion = (d: Vec3, speed: number): string => `Motion:[${(d.x * speed).toFixed(4)}d,${(d.y * speed).toFixed(4)}d,${(d.z * speed).toFixed(4)}d]`;

for (let rep = 1; rep <= REPS; rep++) {
  for (const name of CASES) {
    for (const arm of ARMS) {
      const c = CASE[name];
      test(`${arm} ${name} ${rep}: ${c.words}: no fall off the bridge`, { timeout: 120_000 }, async () => {
        const bot = arena.bot;
        setArm(arm);
        const jump = name === "E";
        const bridging = name === "F";
        await kit(!jump);
        await toTheBridge(c.yaw, jump, bridging);
        await vitals();
        await nether(`kill @e[type=!minecraft:player,${BOX}]`);
        if (bridging) {
          // F: the bridge's routine first; the ghast once the bot is 3 out on it, 10 north at its height.
          while (Date.now() < lastEnd + QUIET_MS) await sleep(200);
          console.log(`${TAG}: ${arm} F ${rep} at (${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)}) h${r1(bot.health)}: bridging east`);
          forgetLavaBridgePause(bot);
          const notes: string[] = [];
          const onNote = (what: string): void => void notes.push(`${((Date.now() - tb) / 1000).toFixed(2)}s ${what}`.slice(0, 240));
          bot.on("lava_bridge" as never, onNote as never);
          const tb = Date.now();
          arena.body.reflexes.start();
          await sleep(300);
          const w = watch(new Vec3(0, -1000, 0));
          const built = arena.body.runProgram(`return await mc.bridge(${JSON.stringify(F_GOAL)});`, { timeoutMs: 60000 }).catch((e: unknown) => ({ status: `threw ${String(e)}` }));
          while (bot.entity.position.x < 3209.3 && Date.now() - tb < 20000 && bot.health > 0) await sleep(25);
          const out = bot.entity.position.clone();
          const ghastFeet = new Vec3(out.x, out.y + c.ghast.y, out.z + c.ghast.z);
          await nether(`summon minecraft:ghast ${ghastFeet.x.toFixed(2)} ${ghastFeet.y.toFixed(2)} ${ghastFeet.z.toFixed(2)} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
          const at = (): string => `${((Date.now() - tb) / 1000).toFixed(2)}s`;
          const cry = (): Promise<string> => nether(`playsound minecraft:entity.ghast.ambient hostile @a ${ghastFeet.x.toFixed(2)} ${ghastFeet.y.toFixed(2)} ${ghastFeet.z.toFixed(2)} 10 1`);
          await cry();
          console.log(`${TAG}: ${arm} F ${rep} the ghast at ${at()}, the bot at (${r1(out.x)},${r1(out.y)},${r1(out.z)})`);
          await sleep(1500);
          await cry();
          await sleep(1000);
          await nether(`playsound minecraft:entity.ghast.warn hostile @a ${ghastFeet.x.toFixed(2)} ${ghastFeet.y.toFixed(2)} ${ghastFeet.z.toFixed(2)} 10 1`);
          await sleep(500);
          const gm = ghastFeet.offset(0, 2, 0);
          const middle = bot.entity.position.offset(0, 0.9, 0);
          const shotAt = bot.entity.position.clone();
          const view = middle.minus(gm).normalize();
          const from = new Vec3(gm.x + view.x * 4, gm.y + 0.5, gm.z + view.z * 4);
          const d = middle.minus(from).normalize();
          await nether(`playsound minecraft:entity.ghast.shoot hostile @a ${ghastFeet.x.toFixed(2)} ${ghastFeet.y.toFixed(2)} ${ghastFeet.z.toFixed(2)} 10 1`);
          await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {${motion(d, 0.1)},acceleration_power:0.1d,ExplosionPower:1b}`);
          const t0 = Date.now();
          while (Date.now() - t0 < CASE_MS && bot.health > 0) await sleep(100);
          await sleep(bot.health > 0 ? 500 : 1500);
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
          arena.body.interrupt?.("the case's end");
          const result = await Promise.race([built, sleep(3000).then(() => ({ status: "still bridging" }))]);
          lastEnd = Date.now();
          const end = w.stop();
          bot.removeListener("lava_bridge" as never, onNote as never);
          const p = bot.entity?.position;
          const r = result as { status?: string; error?: { message?: string } | string; logs?: unknown };
          const data = {
            died: end.died,
            falls: end.falls,
            fell: end.falls.some((f) => Number(f.split(" ")[0]) >= 3),
            healthLost: r1(20 - w.minHealth),
            lowestY: r1(w.lowest),
            shotAt: `(${r1(shotAt.x)},${r1(shotAt.y)},${r1(shotAt.z)})`,
            onShore: shotAt.x < 3207,
            end: p ? `(${r1(p.x)},${r1(p.y)},${r1(p.z)})` : null,
            bridge: `${r.status ?? "?"} ${typeof r.error === "string" ? r.error : (r.error?.message ?? "")}`.slice(0, 300),
            ballNear: Number.isFinite(w.ballNear) ? r1(w.ballNear) : null,
            ballLast: Number.isFinite(w.ballLast) ? r1(w.ballLast) : null,
            sentOff: Number.isFinite(w.ballLast) && w.ballLast >= w.ballNear + 4,
            explosion: w.explosion,
            notes,
            started: w.started,
            ended: w.ended,
            hurts: w.hurts
          };
          console.log(`MEASURE ${TAG} ${arm} ${name} ${rep} ${JSON.stringify(data)}`);
          await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
          if (CHECK && arm === "fix") {
            assert.equal(data.died, false, "alive");
            assert.equal(data.fell, false, `no fall: ${end.falls.join("; ")}`);
          }
          return;
        }
        const feet = bot.entity.position.clone();
        const ghastFeet = feet.plus(c.ghast);
        await nether(`summon minecraft:ghast ${ghastFeet.x.toFixed(2)} ${ghastFeet.y.toFixed(2)} ${ghastFeet.z.toFixed(2)} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
        await eventually(() => Object.values(bot.entities).some((e) => e.name === "ghast"), "the ghast at the client", 10000);
        while (Date.now() < lastEnd + QUIET_MS) await sleep(200);
        const stand = spanStand((p) => bot.blockAt(p), bot.entity.position);
        console.log(`${TAG}: ${arm} ${name} ${rep} at (${r1(feet.x)},${r1(feet.y)},${r1(feet.z)}) h${r1(bot.health)}: the stand ${stand ? `one wide, open ${stand.open.join(" ")}` : "not one wide"}`);
        const w = watch(ghastFeet);
        const gm = ghastFeet.offset(0, 2, 0);
        if (jump) {
          // E: the walk onto the ledge, its ball fired as the bot passes E_AT (aimed at the jump, long on its way).
          arena.body.reflexes.start();
          await sleep(300);
          const walk = arena.body.runProgram(`await mc.goTo(${JSON.stringify(E_GOAL)}, { range: 0, timeoutMs: 15000 }); return "there";`, { timeoutMs: 20000 }).catch((e: unknown) => ({ status: `threw ${String(e)}` }));
          const tw = Date.now();
          while (bot.entity.position.x < E_AT && Date.now() - tw < 8000 && bot.health > 0) await sleep(20);
          const view = E_AIM.minus(gm).normalize();
          const from = new Vec3(gm.x + view.x * 4, gm.y + 0.5, gm.z + view.z * 4);
          const d = E_AIM.minus(from).normalize();
          await nether(`playsound minecraft:entity.ghast.shoot hostile @a ${ghastFeet.x.toFixed(2)} ${ghastFeet.y.toFixed(2)} ${ghastFeet.z.toFixed(2)} 10 1`);
          await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {${motion(d, E_SPEED)},acceleration_power:0.1d,ExplosionPower:1b}`);
          console.log(`${TAG}: ${arm} E ${rep} fired at the bot at (${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)}) ${bot.entity.onGround ? "g" : "a"}, ${Math.round((Date.now() - tw) / 100) / 10} s into the walk`);
          const t0 = Date.now();
          while (Date.now() - t0 < CASE_MS && bot.health > 0) await sleep(100);
          await sleep(bot.health > 0 ? 500 : 1500);
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
          arena.body.interrupt?.("the case's end");
          const walked = await Promise.race([walk, sleep(3000).then(() => ({ status: "still walking" }))]);
          lastEnd = Date.now();
          const end = w.stop();
          const p = bot.entity?.position;
          const data = {
            died: end.died,
            falls: end.falls,
            fell: end.falls.some((f) => Number(f.split(" ")[0]) >= 3),
            healthLost: r1(20 - w.minHealth),
            lowestY: r1(w.lowest),
            end: p ? `(${r1(p.x)},${r1(p.y)},${r1(p.z)})` : null,
            onLedge: !!p && p.x >= 3214 && p.y >= TOP + 1.9,
            walk: (walked as { status?: string }).status ?? null,
            ballNear: Number.isFinite(w.ballNear) ? r1(w.ballNear) : null,
            ballNearAt: w.ballNearAt,
            ballLast: Number.isFinite(w.ballLast) ? r1(w.ballLast) : null,
            sentOff: Number.isFinite(w.ballLast) && w.ballLast >= w.ballNear + 4,
            explosion: w.explosion,
            ghastHurt: w.ghastHurt,
            started: w.started,
            ended: w.ended,
            hurts: w.hurts
          };
          console.log(`MEASURE ${TAG} ${arm} ${name} ${rep} ${JSON.stringify(data)}`);
          await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
          if (CHECK && arm === "fix") {
            assert.equal(data.died, false, "alive");
            assert.equal(data.fell, false, `no fall: ${end.falls.join("; ")}`);
          }
          return;
        }
        const program = arena.body.runProgram("await mc.wait(30000); return 'waited';", { timeoutMs: 35000 }).catch(() => null);
        await sleep(300);
        arena.body.reflexes.start();
        const cry = (): Promise<string> => nether(`playsound minecraft:entity.ghast.ambient hostile @a ${ghastFeet.x.toFixed(2)} ${ghastFeet.y.toFixed(2)} ${ghastFeet.z.toFixed(2)} 10 1`);
        if (c.cries) {
          await cry();
          await sleep(1500);
          await cry();
          await sleep(1000);
        } else await sleep(1500);
        await nether(`playsound minecraft:entity.ghast.warn hostile @a ${ghastFeet.x.toFixed(2)} ${ghastFeet.y.toFixed(2)} ${ghastFeet.z.toFixed(2)} 10 1`);
        await sleep(500);
        // The game's shot (Ghast's fireball goal): made 4 out of the ghast along its look (x and z), at its middle's height + 0.5,
        // aimed from there at the target's middle (its feet + half its height). A: where the run's was made (that rule's place).
        const middle = bot.entity.position.offset(0, 0.9, 0);
        const view = middle.minus(gm).normalize();
        const ballFeet = c.ball ? bot.entity.position.plus(c.ball) : new Vec3(gm.x + view.x * 4, gm.y + 0.5, gm.z + view.z * 4);
        const ballDir = middle.minus(ballFeet).normalize();
        await nether(`playsound minecraft:entity.ghast.shoot hostile @a ${ghastFeet.x.toFixed(2)} ${ghastFeet.y.toFixed(2)} ${ghastFeet.z.toFixed(2)} 10 1`);
        await nether(`summon minecraft:fireball ${ballFeet.x.toFixed(2)} ${ballFeet.y.toFixed(2)} ${ballFeet.z.toFixed(2)} {${motion(ballDir, 0.1)},acceleration_power:0.1d,ExplosionPower:1b}`);
        const t0 = Date.now();
        while (Date.now() - t0 < CASE_MS && bot.health > 0) await sleep(100);
        await sleep(bot.health > 0 ? 500 : 1500);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        arena.body.interrupt?.("the case's end");
        await Promise.race([program, sleep(3000)]);
        lastEnd = Date.now();
        const end = w.stop();
        const p = bot.entity?.position;
        const data = {
          died: end.died,
          falls: end.falls,
          fell: end.falls.some((f) => Number(f.split(" ")[0]) >= 3),
          healthLost: r1(20 - w.minHealth),
          lowestY: r1(w.lowest),
          end: p ? `(${r1(p.x)},${r1(p.y)},${r1(p.z)})` : null,
          ballNear: Number.isFinite(w.ballNear) ? r1(w.ballNear) : null,
          ballNearAt: w.ballNearAt,
          ballLast: Number.isFinite(w.ballLast) ? r1(w.ballLast) : null,
          sentOff: Number.isFinite(w.ballLast) && w.ballLast >= w.ballNear + 4,
          explosion: w.explosion,
          ghastHurt: w.ghastHurt,
          started: w.started,
          ended: w.ended,
          hurts: w.hurts
        };
        console.log(`MEASURE ${TAG} ${arm} ${name} ${rep} ${JSON.stringify(data)}`);
        await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
        if (CHECK && arm === "fix") {
          assert.equal(data.died, false, "alive");
          assert.equal(data.fell, false, `no fall: ${end.falls.join("; ")}`);
        }
      });
    }
  }
}
