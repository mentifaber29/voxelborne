// Round shield2 on the server (docs/phases/shield2.md), the owner's word (2026-12-05): find out whether the bot's raised
// shield blocks a skeleton's arrows at all, and fix it if it does not. Almost every shield rule of his rests on it (skeletons,
// pillagers, crossbow piglins, blazes: "the shield up until the arrow strikes, then the fight", "the shield toward the shooter",
// three shields in the Nether). 8v6's record (open point 2): in 79 reps of 8v4's drill no shield block reached the bot; 9z's open
// point: in bridge1 the first arrow hurt in the block phase with the shield up.
// The field: stone in the sky by day, barriers round it, lit, the game's spawning off; the bot in full iron, a shield in the off
// hand, an iron sword in the main hand; a skeleton (a bow through summonArmed, the owner's 84; fire-resistant) 8 off, held in its
// place (Slowness, a tp back once 1.2 from it), set on the bot. The cases (SHIELD2, comma list, default "level,ledge"):
//   - level: the skeleton on the floor 8 off;
//   - ledge: the skeleton on a stone pillar 3 by 3, 4 high (its feet 4 up), 8 off across;
//   - ledge5: 8v4's drill's place of the skeleton from its wait spot: a pillar 3 by 3, 5 high (its feet 5 up), 5 east and 3 north
//     (5.8 across, 7.7 off).
// The modes (SHIELD2_MODES, default "open,hold,guard,step"), no reflexes but where named:
//   - open: the shield never raised, the bot facing the skeleton (the arrows that hit at all);
//   - hold: the shield raised once and held up the whole rep, the bot facing the skeleton (its eyes, looked at every 100 ms);
//   - guard: the body's guard as the reflexes run it between programs (shield.ts guardWithShield, started at a shot coming:
//     shotComing polled every 50 ms; the reflexes' trackers on);
//   - step: the body's guard beside a program (shield.ts guardStep every 250 ms and at each arrow's move, as reflexes.ts
//     shieldBeside);
//   - reflexes: the reflexes on and the model's mc.wait(6000) with 4 s of its turn between (as the runs);
//   - walk: the reflexes on and a program walking 4 east and 4 west of the start across the skeleton's line, half a second of
//     the model's turn between (the guard beside the walk, fight_shooters cutting it, the walk again after).
// The arms (SHIELD2_ARMS, default "line,fix"; the order turned each rep): shieldHoldKnobs (shield.ts) off and on.
// SHIELD2_SKRES: the skeleton's Resistance amplifier (255: the sword cannot kill it); SHIELD2_RESPAWN=on: a skeleton killed is
// summoned again at its place, the rep runs its whole time.
// Counted a rep: the arrows shot (spawned within 3 of the skeleton), the hits (the damage events on the bot), the blocks (the
// shield's block sound within 3 of the bot), the shield's wear, the lowest health; at each hit and block: the server's use (the
// bot's own living flags, entity data 8, as the server sent them) and how long it had been up, the client's yaw off the
// skeleton, the yaw last sent to the server off the skeleton (the movement packets' and the use's rotation), the watcher's view
// of the bot's head yaw (SHIELD2_WATCH=on: a spectator 6 off). Every raise and lowering of the shield with its caller (the body's
// frame), and the churns: a raise within 150 ms of a lowering (a fresh use, its 5 ticks again, where the server's flags may never
// show it down: the release and the use in one tick). One SHIELD2 line a rep.
// Env: SHIELD2_REPS (default 2), SHIELD2_MS (a rep's time, default 30000), SHIELD2_LOG (a log file), SHIELD2_EXPECT=after (the
// fix's hold, guard and step block at least half the arrows that reach the bot).
// Run: npx tsx tools/coordinator/lockrun.ts 7 "shield2 probe" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/arrowShield2.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import mineflayer, { type Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { loadEvalConfig } from "../eval/config";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { guardStep, guardWithShield, endGuard, readyShield, shieldHoldKnobs, shotComing, trackProjectiles, incomingProjectile } from "./shield";
import { watchShots } from "./shotSight";
import { soundName } from "./hearing";
import { mobKnown } from "./mobKnown";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const CASES = (process.env.SHIELD2 ?? "level,ledge").split(",").map((s) => s.trim()).filter(Boolean);
const MODES = (process.env.SHIELD2_MODES ?? "open,hold,guard,step").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.SHIELD2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.SHIELD2_REPS ?? 2));
const REP_MS = Math.max(5000, Number(process.env.SHIELD2_MS ?? 30000));
const LOG = process.env.SHIELD2_LOG ?? "";
const WATCH = (process.env.SHIELD2_WATCH ?? "off").trim() === "on";
/** Every sound within 6 of the bot logged (SHIELD2_SOUNDS=on). */
const SOUNDS = (process.env.SHIELD2_SOUNDS ?? "off").trim() === "on";
const expectAfter = (process.env.SHIELD2_EXPECT ?? "").trim() === "after";
/** The skeleton's Resistance amplifier (SHIELD2_SKRES, default none: a skeleton the sword kills): 255 keeps it alive a whole rep. */
const SKRES = (process.env.SHIELD2_SKRES ?? "").trim();
/** A skeleton killed summoned again (SHIELD2_RESPAWN=on). */
const RESPAWN = (process.env.SHIELD2_RESPAWN ?? "off").trim() === "on";
const r1 = (v: number): number => Math.round(v * 10) / 10;
const TAG = "shield2";
const WATCHER = "Shield2Eye";
const DEG = 180 / Math.PI;

/** The field's origin: its floor's top at N.y; the bot at N, the skeleton 8 north (+z). */
const N = { x: 7460, y: 170, z: 7900 };
const nat = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: N.x + x, y: N.y + y, z: N.z + z });
const FX = 8;
const FZ = 14;
const LO = nat(-FX - 1, -3, -FZ - 1);
const HI = nat(FX + 1, 10, FZ + 1);
const BOT_SPOT = { x: N.x + 0.5, y: N.y, z: N.z + 0.5 };
const SPOTS: Record<string, { x: number; y: number; z: number }> = {
  level: { x: N.x + 0.5, y: N.y, z: N.z + 8.5 },
  ledge: { x: N.x + 0.5, y: N.y + 4, z: N.z + 8.5 },
  ledge5: { x: N.x + 5.5, y: N.y + 5, z: N.z + 3.5 }
};
const WATCH_SPOT = { x: N.x + 6.5, y: N.y + 2, z: N.z + 2.5 };

async function fillAll(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

async function clearMobs(): Promise<void> {
  await h.run(`kill @e[type=!minecraft:player,x=${LO.x},y=${LO.y},z=${LO.z},dx=${HI.x - LO.x},dy=${HI.y - LO.y},dz=${HI.z - LO.z}]`).catch(() => undefined);
}

/** Stone two deep, the ledge's pillar for the ledge case, barriers round it (no roof), lit. */
async function field(name: string): Promise<void> {
  await h.run(`forceload add ${LO.x} ${LO.z} ${HI.x} ${HI.z}`);
  await clearMobs();
  await fillAll(LO, HI, "minecraft:air");
  await fillAll(nat(-FX, -2, -FZ), nat(FX, -1, FZ), "minecraft:stone");
  if (name === "ledge") await fillAll(nat(-1, 0, 7), nat(1, 3, 9), "minecraft:stone");
  if (name === "ledge5") await fillAll(nat(4, 0, 2), nat(6, 4, 4), "minecraft:stone");
  for (const [lo, hi] of [
    [nat(-FX - 1, -2, -FZ - 1), nat(-FX - 1, 9, FZ + 1)],
    [nat(FX + 1, -2, -FZ - 1), nat(FX + 1, 9, FZ + 1)],
    [nat(-FX - 1, -2, -FZ - 1), nat(FX + 1, 9, -FZ - 1)],
    [nat(-FX - 1, -2, FZ + 1), nat(FX + 1, 9, FZ + 1)]
  ]) await fillAll(lo, hi, "minecraft:barrier");
  for (let x = -FX + 2; x <= FX; x += 6) for (let z = -FZ + 2; z <= FZ; z += 6) await fillAll(nat(x, 9, z), nat(x, 9, z), "minecraft:light[level=15]");
}

const KIT: Array<[string, number]> = [["iron_sword", 1], ["cooked_beef", 16], ["cobblestone", 64]];

async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await h.wearIron();
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && KIT.every(([item]) => bot.inventory.items().some((i) => i.name === item)), "the kit", 10000);
  bot.setQuickBarSlot(0);
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await bot.equip(sword, "hand");
  await readyShield(bot).catch(() => false);
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  endGuard(bot);
  if (bot.usingHeldItem) bot.deactivateItem();
  await arena.cmd("effect clear {bot}");
}

const skeleton = (): Entity | undefined => Object.values(arena.bot.entities).find((e) => e.name === "skeleton" && !!e.position && e.isValid !== false && (e as { health?: number }).health !== 0);

async function skeletonOn(spot: { x: number; y: number; z: number }): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 6 255 true");
  const sk = await summonArmed(h.run, `summon minecraft:skeleton ${spot.x} ${spot.y} ${spot.z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]}`);
  assert.match(sk, /Summoned/, sk);
  await eventually(() => !!skeleton(), "the skeleton at the client", 8000);
  await h.run(`effect give @e[type=minecraft:skeleton,tag=${TAG}] minecraft:fire_resistance infinite 0 true`);
  await h.run(`effect give @e[type=minecraft:skeleton,tag=${TAG}] minecraft:slowness infinite 255 true`);
  if (SKRES) await h.run(`effect give @e[type=minecraft:skeleton,tag=${TAG}] minecraft:resistance infinite ${SKRES} true`);
  await h.run(`damage @e[type=minecraft:skeleton,tag=${TAG},limit=1] 0.5 minecraft:player_attack by ${bot.username}`);
  await sleep(1500);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await sleep(300);
}

/** A skeleton again at `spot` mid-rep (SHIELD2_RESPAWN): as skeletonOn without the bot's Resistance and the waits. */
async function skeletonAgain(spot: { x: number; y: number; z: number }): Promise<void> {
  const bot = arena.bot;
  await clearMobs();
  const sk = await summonArmed(h.run, `summon minecraft:skeleton ${spot.x} ${spot.y} ${spot.z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]}`);
  assert.match(sk, /Summoned/, sk);
  await eventually(() => !!skeleton(), "the skeleton again at the client", 8000);
  await h.run(`effect give @e[type=minecraft:skeleton,tag=${TAG}] minecraft:fire_resistance infinite 0 true`);
  await h.run(`effect give @e[type=minecraft:skeleton,tag=${TAG}] minecraft:slowness infinite 255 true`);
  if (SKRES) await h.run(`effect give @e[type=minecraft:skeleton,tag=${TAG}] minecraft:resistance infinite ${SKRES} true`);
  await h.run(`damage @e[type=minecraft:skeleton,tag=${TAG},limit=1] 0.5 minecraft:player_attack by ${bot.username}`);
}

/** Degrees between the yaw of `yaw` (mineflayer's radians) and the way from `from` to `to`, across only. */
function offYaw(yaw: number, from: { x: number; z: number }, to: { x: number; z: number }): number {
  const want = Math.atan2(-(to.x - from.x), -(to.z - from.z));
  let d = (yaw - want) * DEG;
  d = ((d % 360) + 540) % 360 - 180;
  return Math.round(Math.abs(d));
}

let eye: Bot | null = null;
function joinWatcher(): Promise<Bot> {
  const config = loadEvalConfig();
  return new Promise((resolve, reject) => {
    const b = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username: WATCHER, auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
    const timer = setTimeout(() => reject(new Error("the watcher did not spawn within 30 s")), 30000);
    b.once("spawn", () => {
      clearTimeout(timer);
      resolve(b);
    });
    b.once("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}
/** The bot as the watcher sees it: its head's yaw (radians, mineflayer's) and its living flags. */
function watched(): { headYaw: number; flags: number } | null {
  if (!eye) return null;
  const e = Object.values(eye.entities).find((x) => x.username === arena.bot.username) as (Entity & { headYaw?: number }) | undefined;
  if (!e) return null;
  const flags = Number((e.metadata as unknown[] | undefined)?.[8] ?? 0) | 0;
  return { headYaw: e.headYaw ?? e.yaw, flags };
}

/** The yaw last sent to the server (the game's degrees: 0 south, 90 west), from the movement packets and the use's rotation. */
let sentYaw: number | null = null;
function watchSentLook(bot: Bot): void {
  const client = bot._client as unknown as { write: (name: string, params: Record<string, unknown>) => void };
  const next = client.write.bind(client);
  client.write = (name: string, params: Record<string, unknown>): void => {
    if ((name === "look" || name === "position_look") && typeof params.yaw === "number") sentYaw = params.yaw as number;
    if (name === "use_item" && typeof (params.rotation as { x?: number } | undefined)?.x === "number") sentYaw = (params.rotation as { x: number }).x;
    next(name, params);
  };
}
/** Degrees between the yaw sent and the way across from the bot to `to`. */
function sentOff(from: { x: number; z: number }, to: { x: number; z: number }): number {
  if (sentYaw === null) return -1;
  const want = Math.atan2(-(to.x - from.x), to.z - from.z) * DEG;
  const d = ((((sentYaw - want) % 360) + 540) % 360) - 180;
  return Math.round(Math.abs(d));
}
/** The caller of a raise or a lowering: the first frame in the body's code outside this file. */
function caller(): string {
  const lines = (new Error().stack ?? "").split("\n").slice(2);
  const own = lines.find((l) => /src[\\/]body[\\/]/.test(l) && !/arrowShield2/.test(l));
  const m = own?.match(/at (?:async )?([^ ]+) .*[\\/]([a-zA-Z0-9]+\.ts):(\d+)/);
  return m ? `${m[1]} ${m[2]}:${m[3]}` : (own ?? "?").trim().slice(0, 80);
}

let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
const holdWere = { ...shieldHoldKnobs };

before(async () => {
  arena = await openArena("Shield2Bot");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  trackProjectiles(arena.bot);
  watchShots(arena.bot);
  watchSentLook(arena.bot);
  if (LOG) {
    logFile = LOG;
    fs.appendFileSync(logFile, "");
  }
  if (WATCH) {
    eye = await joinWatcher();
    eye.on("error", () => undefined);
    await arena.cmd(`gamemode spectator ${WATCHER}`);
    eye.physicsEnabled = false;
  }
}, { timeout: 120000 });

after(async () => {
  Object.assign(shieldHoldKnobs, holdWere);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  if (eye) {
    try {
      eye.quit();
    } catch {
      // gone
    }
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await clearMobs().catch(() => undefined);
  await fillAll(LO, HI, "minecraft:air").catch(() => undefined);
  await h.run(`forceload remove ${LO.x} ${LO.z} ${HI.x} ${HI.z}`).catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
}, { timeout: 60000 });

interface Outcome {
  case: string;
  mode: string;
  arm: string;
  died: boolean;
  lowest: number;
  arrows: number;
  hits: number;
  hitsUp: number;
  hitsUpLate: number;
  blocks: number;
  /** A raise within 150 ms of a lowering (a fresh use). */
  churns: number;
  /** Skeletons summoned again (SHIELD2_RESPAWN). */
  again: number;
  wear: number;
  seconds: number;
}

async function runRep(name: string, mode: string, arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  const spot = SPOTS[name];
  assert.ok(spot, `no case ${name}`);
  await quiet();
  await field(name);
  await kit();
  await arena.cmd("weather clear");
  await arena.cmd("time set 6000");
  await h.run(`tp ${bot.username} ${BOT_SPOT.x} ${BOT_SPOT.y} ${BOT_SPOT.z} 0 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(BOT_SPOT.x, BOT_SPOT.y, BOT_SPOT.z)) < 0.5 && bot.entity.onGround, "the bot at its start", 20000);
  if (name === "ledge") await eventually(() => h.nameAt(nat(0, 3, 8)) === "stone", "the ledge at the client", 10000);
  if (name === "ledge5") await eventually(() => h.nameAt(nat(5, 4, 3)) === "stone", "the ledge at the client", 10000);
  if (eye) {
    await h.run(`tp ${WATCHER} ${WATCH_SPOT.x} ${WATCH_SPOT.y} ${WATCH_SPOT.z}`);
    await sleep(500);
  }
  await arena.cmd("effect give {bot} minecraft:saturation 2 255 true");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and bar", 8000).catch(() => undefined);
  shieldHoldKnobs.on = arm === "fix";
  await skeletonOn(spot);
  const sk0 = skeleton();
  if (sk0) await bot.lookAt(sk0.position.offset(0, 1.5, 0), true);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const wear0 = (bot.inventory.slots[45] as unknown as { durabilityUsed?: number } | null)?.durabilityUsed ?? 0;
  let died = false;
  let lowest = bot.health;
  let arrows = 0;
  let hits = 0;
  let hitsUp = 0;
  let hitsUpLate = 0;
  let blocks = 0;
  let churns = 0;
  let again = 0;
  let lastLower = 0;
  // The server's use of the bot's own item (its living flags as sent) and since when (the packet's arrival).
  let serverUse = 0;
  let useSince = 0;
  const onMeta = (packet: { entityId?: number; metadata?: Array<{ key: number; value: unknown }> }): void => {
    if (packet.entityId !== bot.entity?.id) return;
    const m = packet.metadata?.find((x) => x.key === 8);
    if (!m) return;
    const flags = Number(m.value) | 0;
    if ((flags & 1) && !(serverUse & 1)) useSince = Date.now();
    serverUse = flags;
    log(`${sec().toFixed(2)} FLAGS ${flags}`);
  };
  const state = (): string => {
    const sk = skeleton();
    const me = bot.entity.position;
    const off = sk ? offYaw(bot.entity.yaw, me, sk.position) : -1;
    const w = watched();
    const woff = w && sk ? offYaw(w.headYaw, me, sk.position) : -1;
    const up = serverUse & 1 ? `up ${Date.now() - useSince} ms${serverUse & 2 ? " off" : " main"}` : "down";
    const sent = sk ? sentOff(me, sk.position) : -1;
    return `client ${bot.usingHeldItem ? "up" : "down"} server ${up} faces ${off} sent ${sent}${w ? ` watcher head ${woff} flags ${w.flags}` : ""} h ${r1(bot.health)}`;
  };
  const onSpawn = (e: Entity): void => {
    const sk = skeleton();
    if (e.name !== "arrow" || !sk || !e.position || e.position.distanceTo(sk.position) > 3) return;
    arrows += 1;
    log(`${sec().toFixed(2)} ARROW ${arrows} ${state()}`);
  };
  const onDamage = (p: { entityId: number; sourceTypeId?: number; sourceCauseId?: number; sourceDirectId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    hits += 1;
    if (serverUse & 1) {
      hitsUp += 1;
      if (Date.now() - useSince >= 300) hitsUpLate += 1;
    }
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    const direct = bot.entities[(p.sourceDirectId ?? 0) - 1];
    const me = bot.entity.position;
    const rel = direct?.position ? ` direct ${direct.name} at (${r1(direct.position.x - me.x)},${r1(direct.position.y - me.y)},${r1(direct.position.z - me.z)})` : "";
    log(`${sec().toFixed(2)} HURT by ${cause?.name ?? "-"} type ${p.sourceTypeId ?? "-"}${rel} ${state()}`);
  };
  // The shield's block sound by the packet's own name (hearing.ts soundName: mineflayer's soundEffectHeard names the registry's
  // sounds one off in 1.21.11, so its "shield block" never comes: 8v6's count of none in 79 reps).
  const onSound = (p: { sound?: { soundId?: number; data?: { soundName?: string } }; soundId?: number; x: number; y: number; z: number }): void => {
    const s = soundName(bot, p.sound, p.soundId) ?? "";
    if (SOUNDS && bot.entity && new Vec3(p.x / 8, p.y / 8, p.z / 8).distanceTo(bot.entity.position) <= 6) log(`${sec().toFixed(2)} SOUND ${s} at (${r1(p.x / 8 - bot.entity.position.x)},${r1(p.y / 8 - bot.entity.position.y)},${r1(p.z / 8 - bot.entity.position.z)})`);
    if (!/shield\.block/.test(s) || !bot.entity || new Vec3(p.x / 8, p.y / 8, p.z / 8).distanceTo(bot.entity.position) > 3) return;
    blocks += 1;
    log(`${sec().toFixed(2)} BLOCKED ${state()}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onDeath = (): void => {
    died = true;
  };
  const onStart = (d: { name: string; why: string }): void => log(`${sec().toFixed(2)} START ${d.name}: ${String(d.why).slice(0, 200)} ${state()}`);
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name}: ${String(d.outcome ?? "").slice(0, 200)}`);
  const activate0 = bot.activateItem;
  const deactivate0 = bot.deactivateItem;
  bot.activateItem = (offHand?: boolean): void => {
    const churn = Date.now() - lastLower < 150;
    log(`${sec().toFixed(2)} RAISE${offHand ? "" : " main"}${churn ? " CHURN" : ""} by ${caller()} ${state()}`);
    if (churn) {
      churns += 1;
      // The release and the use in one tick: the server's flags stay up, its use begins afresh.
      useSince = Date.now();
    }
    activate0.call(bot, offHand);
  };
  bot.deactivateItem = (): void => {
    log(`${sec().toFixed(2)} LOWER by ${caller()} ${state()}`);
    if (bot.usingHeldItem) lastLower = Date.now();
    deactivate0.call(bot);
  };
  bot._client.on("entity_metadata", onMeta as never);
  bot._client.on("damage_event", onDamage as never);
  bot.on("entitySpawn", onSpawn);
  bot._client.on("sound_effect", onSound as never);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  // The use as the server had it at the start (a raise left over is none: quiet lowered it).
  serverUse = Number((bot.entity.metadata as unknown[] | undefined)?.[8] ?? 0) | 0;
  useSince = Date.now();
  log(`==== ${name} ${mode} rep ${rep} arm ${arm} hold ${shieldHoldKnobs.on} ${state()}`);
  const hold = setInterval(() => {
    void h.run(`tp @e[type=minecraft:skeleton,tag=${TAG},x=${spot.x},y=${spot.y},z=${spot.z},distance=1.2..] ${spot.x} ${spot.y} ${spot.z}`).catch(() => undefined);
  }, 1000);
  let over = false;
  const ctx = arena.body.context();
  const known = (e: Entity): boolean => mobKnown(bot, e);
  const onMoved = (e: Entity): void => {
    if (mode === "step" && !over && e.name === "arrow" && incomingProjectile(bot)) guardStep(bot, known);
  };
  bot.on("entityMoved", onMoved);
  const driver = (async (): Promise<void> => {
    if (mode === "hold") bot.activateItem(true);
    if (mode === "walk") {
      arena.body.reflexes.start();
      const a = { x: BOT_SPOT.x + 4, y: BOT_SPOT.y, z: BOT_SPOT.z };
      const b = { x: BOT_SPOT.x - 4, y: BOT_SPOT.y, z: BOT_SPOT.z };
      while (!over && !died) {
        const code = `for (let i = 0; i < 3; i++) { await mc.goTo(${JSON.stringify(a)}, { range: 0 }); await mc.goTo(${JSON.stringify(b)}, { range: 0 }); } return 'walked';`;
        const r = await arena.body.runProgram(code, { timeoutMs: 60_000 }).catch((error: unknown) => ({ status: "error", error: { message: String(error) } }));
        log(`${sec().toFixed(2)} PROGRAM ${(r as { status: string }).status} ${String((r as { error?: { message?: string } }).error?.message ?? "").slice(0, 160)}`);
        if (over || died) break;
        await sleep(500);
      }
      return;
    }
    if (mode === "reflexes") {
      arena.body.reflexes.start();
      while (!over && !died) {
        const r = await arena.body.runProgram("await mc.wait(6000); return 'waited';", { timeoutMs: 60_000 }).catch((error: unknown) => ({ status: "error", error: { message: String(error) } }));
        log(`${sec().toFixed(2)} PROGRAM ${(r as { status: string }).status} ${String((r as { error?: { message?: string } }).error?.message ?? "").slice(0, 160)}`);
        if (over || died) break;
        await sleep(4000);
      }
      return;
    }
    while (!over && !died) {
      const sk = skeleton();
      if (mode === "open" || mode === "hold") {
        if (sk) await bot.lookAt(sk.position.offset(0, 1.5, 0), true);
        await sleep(100);
      } else if (mode === "guard") {
        if (shotComing(bot, true, known)) {
          const said = await guardWithShield(ctx, 8000);
          log(`${sec().toFixed(2)} GUARD ${said}`);
        } else await sleep(50);
      } else if (mode === "step") {
        guardStep(bot, known);
        await sleep(250);
      } else throw new Error(`no mode ${mode}`);
    }
  })();
  try {
    while (sec() * 1000 < REP_MS && !died) {
      if (!skeleton()) {
        if (!RESPAWN) break;
        await sleep(1000);
        if (sec() * 1000 >= REP_MS || died) break;
        await skeletonAgain(spot);
        again += 1;
        log(`${sec().toFixed(2)} AGAIN ${again}`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    clearInterval(hold);
  }
  arena.body.interrupt("the rep's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await Promise.race([driver, sleep(10000)]);
  endGuard(bot);
  if (bot.usingHeldItem) bot.deactivateItem();
  bot.activateItem = activate0;
  bot.deactivateItem = deactivate0;
  bot._client.removeListener("entity_metadata", onMeta as never);
  bot._client.removeListener("damage_event", onDamage as never);
  bot.removeListener("entitySpawn", onSpawn);
  bot._client.removeListener("sound_effect", onSound as never);
  bot.removeListener("health", onHealth);
  bot.removeListener("death", onDeath);
  bot.removeListener("reaction_start" as never, onStart as never);
  bot.removeListener("reaction_end" as never, onEnd as never);
  bot.removeListener("entityMoved", onMoved);
  const wear = ((bot.inventory.slots[45] as unknown as { durabilityUsed?: number } | null)?.durabilityUsed ?? 0) - wear0;
  const seconds = r1(sec());
  await clearMobs();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  const out: Outcome = { case: name, mode, arm, died, lowest: died ? 0 : r1(lowest), arrows, hits, hitsUp, hitsUpLate, blocks, churns, again, wear, seconds };
  const line = `SHIELD2 rep ${rep} ${JSON.stringify(out)}`;
  console.log(line);
  log(line);
  return out;
}

const sum = (of: Outcome[], k: keyof Outcome): number => of.reduce((n, o) => n + Number(o[k]), 0);

test("shield2: a skeleton's arrows at a raised shield, level and from a ledge, held and by the body's guard", { timeout: 6 * 3600_000 }, async () => {
  const all: Outcome[] = [];
  for (let rep = 1; rep <= REPS; rep++) {
    for (const name of CASES) {
      for (const mode of MODES) {
        const k = (rep - 1) % ARMS.length;
        for (const arm of [...ARMS.slice(k), ...ARMS.slice(0, k)]) all.push(await runRep(name, mode, arm, rep));
      }
    }
  }
  for (const name of CASES) for (const mode of MODES) for (const arm of ARMS) {
    const of = all.filter((o) => o.case === name && o.mode === mode && o.arm === arm);
    const line = `SUMMARY ${name} ${mode} ${arm}: ${of.length} reps, ${of.filter((o) => o.died).length} died, lowest ${of.map((o) => o.lowest).join("/")}, arrows ${sum(of, "arrows")}, hits ${sum(of, "hits")} (server up ${sum(of, "hitsUp")}, up 300 ms or more ${sum(of, "hitsUpLate")}), blocks ${sum(of, "blocks")}, churns ${sum(of, "churns")}, again ${sum(of, "again")}, wear ${sum(of, "wear")}`;
    console.log(line);
    log(line);
  }
  if (expectAfter) {
    for (const name of CASES) for (const mode of MODES.filter((m) => m === "hold" || m === "guard" || m === "step")) {
      const of = all.filter((o) => o.case === name && o.mode === mode && o.arm === "fix");
      if (of.length === 0) continue;
      const blocks = sum(of, "blocks");
      const hits = sum(of, "hits");
      assert.ok(blocks >= hits, `${name} ${mode} fix: ${blocks} blocks against ${hits} hits`);
    }
  }
});
