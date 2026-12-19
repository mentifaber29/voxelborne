// Round 8v4 on the server (docs/phases/8v4.md), the owner's word (2026-12-05, on 8v3's questions 2 and 3; the
// coordinator's 186 and 187): 8v's cycle and the defend at a skeleton out of reach beside a blaze. 8v3's drill (cycleStart8v3.itest.ts,
// its field and its cases) with 8v3's agreement on (main's line) and this round's two knobs (shooterFight.ts besideBlazeKnobs):
// - `cycle` (Q186): the cycle's start held too while a blaze within 10 is known to the reflexes though out of sight now (seen a
//   moment ago, its fireball came). 8v3's wait case: from behind take_cover's blocks the cycle started, its kill phase stepped into
//   the blaze's line, the stop ended it 0.7 to 1.5 s later (12 of the fix's 16 starts).
// - `defend` (Q187): no defend walk at a skeleton out of the sword's reach while a blaze within 10 the reflexes know of is in sight,
//   a shield carried. 8v3's walk and wait: with the cycle held the skeleton's arrow started the defend, which walked to the ledge's
//   foot (5 to 17 s, a step dug into it) and left the bot there in the blaze's line, where take_cover "found no cover nearby" at
//   each salvo and cut the model's wait each time (22 take_cover cuts against the line's 3).
// The field (8v3's): stone in the sky by day, barriers round it, lit, the game's spawning off, the vanilla perception; the bot in
// full iron, a shield in the off hand, an iron sword, an iron pickaxe, 16 cooked beef, 64 cobblestone; a skeleton (a bow through
// summonArmed, fire-resistant) on a ledge 5 high and 3 by 3, its feet 5 off the bot's lane and 5 up (out of the sword's reach from
// anywhere, no way up for a fight's walk); a blaze on a stand 2 high 5 off the lane on the other side, abreast of the skeleton;
// both with their AI, held in their places (Slowness, a tp back once 1.2 from it), both set on the bot. The cases (BESIDE8V4, comma
// list, default "walk,wait,cover"):
//   - walk: 8v3's: the bot on the lane 8 south of them, the model's mc.goTo 16 north past both, again 2 s after a cut or a failure,
//     until the goal or the rep's time;
//   - wait: 8v3's: the bot on the lane between them (the blaze 6.2 off, the skeleton 7.7), the model's mc.wait of 6 s and 4 s of its
//     turn, again and again;
//   - cover (new, the blaze behind cover): a wall of stone 2 high and 3 long (x -1, z -4 to -2) between the lane and the blaze; the
//     bot's spot behind it at 8v3's wait spot, out of the blaze's line (from its eyes) and in the skeleton's sight. The bot starts 2
//     east of it in the blaze's sight, facing it; the model's first call waits there 4 s (the blaze seen and its salvo), each next
//     one walks back behind the wall (mc.goTo, range 0.5) and waits 6 s, 4 s of its turn between.
// The arms (BESIDE8V4_ARMS, default "line,cycle,defend,sight,fix", the order turned each rep): "line" the knobs off (8v3 as merged),
// "cycle" only Q186's, "defend" only Q187's (a blaze in sight), "sight" both by the owner's words (`defendKnown` off), "fix" all
// three (the defend held too for a blaze known out of sight: the cover case's probe, the defend's walk out of the cover into its
// line).
// One MEASURE line a rep: alive, the lowest health, the hits (by the skeleton, the blaze, other: the fire's ticks) and those with the
// shield down, the cycle's starts and of them ended at once (within 0.5 s, "the other rules now") and ended "the other rules now" at
// all, the starts held (the "cycle_held" lines: 8v3's and this round's words, at most one in 5 s a skeleton), the defends at the
// skeleton and the defends held (the "defend_held" lines), take_cover's starts, its "found no cover nearby" ends, the program's cuts
// (by reaction), the programs and those run to their end, the seconds in the blaze's line (its eyes to the bot's, sampled every
// 0.1 s), the goal reached (s), the reactions by name.
// Env: BESIDE8V4_SEEN_MS (besideBlazeKnobs.seenMs in every arm; its default else: 0 is the first series' reading, mobKnown alone),
// BESIDE8V4_REPS (rounds of all arms, default 6), BESIDE8V4_REP0 (the first round's number, default 1), BESIDE8V4_MS (a rep's time: the walk 90 s, the others 60 s by default),
// BESIDE8V4_LOG (a log file), BESIDE8V4_EXPECT=after (the fix alive in every rep; with the line run too, the fix's defends at the
// skeleton fewer than the line's over the cases run, or none in both. Not the starts nor take_cover's cuts: the round's two series,
// docs/phases/8v4.md, with the line's defend walk away from the field its starts and cuts are fewer, and they spread widely rep by rep).
// Round 8v6 (docs/phases/8v6.md; the owner's word of 2026-12-05 on 8v4's questions 3 and 4): two arms more, "held" (main's
// line: every 8v4 knob on, shooterFight.ts heldCoverKnobs both off) and "fix6" (heldCoverKnobs both on, whatever their defaults:
// the skeleton's arrow while the defend at it is held for the blaze answered by take_cover from it, the spot out of the blaze's
// sight too, with no spot and no wall the bot stays; answer_hit's chase of it held the same way). Counted beside the above:
// take_cover's starts from the skeleton, answer_hit's at the skeleton and its chases ("turned to it and fought it"), the seconds in
// the blaze's line while a defend or answer_hit at the skeleton runs, the skeleton's hits with the shield up while the bot faced away
// from it (more than 90 degrees off; each hit's log line says how far off it faced the skeleton and the blaze), and the shield's
// blocks (its block sound at the bot). BESIDE8V4_EXPECT=after with "fix6" run: alive in every rep, no defend at the skeleton and no
// chase of it.
// Round shield2 (docs/phases/shield2.md; the owner's word of 2026-12-05: whether the raised shield blocks a skeleton's
// arrows at all): two arms more, "line2" (main's line: every 8v4 knob on, shield.ts shieldHoldKnobs off) and "fix2" (the same with
// shieldHoldKnobs on); every other arm with shieldHoldKnobs off (as it was measured). Counted beside the above: the shield's blocks
// (its block sound at the bot, read from the packet by hearing.ts soundName: mineflayer's soundEffectHeard names 1.21.11's sounds
// one off), the skeleton's hits with the server's use of the shield up (the bot's own living flags as the server sent them) and of
// them those with it up 300 ms or more (past the shield's 5 ticks); each hit's log line says how long the server's use had been up
// and how far off the look was from the skeleton and the blaze.
// Since the merge with 8v6: the blocks of every arm counted from the packet as above (8v6's own count listened to
// soundEffectHeard, whose names are one off: no block ever came there); heldCoverKnobs both off in "line2" and "fix2" (shield2
// measured on 01b60278, before them), shieldHoldKnobs off in "held" and "fix6" (8v6 measured before it).
// Run: npx tsx tools/coordinator/lockrun.ts 9 "8v4 drill" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/besideBlaze8v4.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield, shieldHoldKnobs } from "./shield";
import { soundName } from "./hearing";
import { besideBlazeKnobs, cycleStartKnobs, heldCoverKnobs } from "./shooterFight";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const CASES = (process.env.BESIDE8V4 ?? "walk,wait,cover").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.BESIDE8V4_ARMS ?? "line,cycle,defend,sight,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.BESIDE8V4_REPS ?? 6));
/** The first round's number (a measure split over jobs goes on with the arms' turned order). */
const REP0 = Math.max(1, Number(process.env.BESIDE8V4_REP0 ?? 1));
const MS_SET = process.env.BESIDE8V4_MS ? Number(process.env.BESIDE8V4_MS) : null;
const LOG = process.env.BESIDE8V4_LOG ?? "";
const expectAfter = (process.env.BESIDE8V4_EXPECT ?? "").trim() === "after";
const r1 = (v: number): number => Math.round(v * 10) / 10;
const TAG = "b8v4";
/** The model's programs and its turn between them (9z's rhythm). */
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;
/** The cover case's first call: the wait in the blaze's sight before the walk behind the wall. */
const FIRST_WAIT_MS = 4000;
/** A start ended this soon after it began ended "at once". */
const AT_ONCE_MS = 500;
/** A blaze's eyes over its feet (vanilla's 0.85 of its 1.8; reflexes.ts BLAZE_EYES), the player's eyes over the feet. */
const BLAZE_EYES = 1.53;
const PLAYER_EYES = 1.62;

/** The cycle's memory of a blaze its reading counted (besideBlazeKnobs.seenMs); BESIDE8V4_SEEN_MS sets it for the arms that read it. */
const SEEN_MS = process.env.BESIDE8V4_SEEN_MS ? Number(process.env.BESIDE8V4_SEEN_MS) : besideBlazeKnobs.seenMs;
const ARM_KNOBS: Record<string, { cycle: boolean; defend: boolean; defendKnown: boolean; seenMs: number }> = {
  line: { cycle: false, defend: false, defendKnown: false, seenMs: SEEN_MS },
  cycle: { cycle: true, defend: false, defendKnown: false, seenMs: SEEN_MS },
  defend: { cycle: false, defend: true, defendKnown: false, seenMs: SEEN_MS },
  sight: { cycle: true, defend: true, defendKnown: false, seenMs: SEEN_MS },
  fix: { cycle: true, defend: true, defendKnown: true, seenMs: SEEN_MS },
  // 8v6: main's line (8v4's fix as merged) and 8v6's fix, the same 8v4 knobs.
  held: { cycle: true, defend: true, defendKnown: true, seenMs: SEEN_MS },
  fix6: { cycle: true, defend: true, defendKnown: true, seenMs: SEEN_MS },
  // shield2: main's line (8v4's fix as merged) and shield2's fix, the same 8v4 knobs.
  line2: { cycle: true, defend: true, defendKnown: true, seenMs: SEEN_MS },
  fix2: { cycle: true, defend: true, defendKnown: true, seenMs: SEEN_MS }
};
/** 8v6: heldCoverKnobs by arm, off in every arm but "fix6" (8v4's arms as they were measured, shield2's "line2" and "fix2" too). */
const ARM_COVER: Record<string, { cover: boolean; answerHit: boolean }> = { fix6: { cover: true, answerHit: true } };
const COVER_OFF = { cover: false, answerHit: false };
/** shield2: shieldHoldKnobs.on by arm, off in every arm but "fix2" (8v4's and 8v6's arms as they were measured). */
const ARM_HOLD: Record<string, boolean> = { line2: false, fix2: true };

// ---- the field (8v3's) ------------------------------------------------------------------------------------------

/** The field's origin: its floor's top at N.y; the lane along x 0 from z -15 to 15. */
const N = { x: 7380, y: 160, z: 7820 };
const nat = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: N.x + x, y: N.y + y, z: N.z + z });
const FX = 10;
const FZ = 20;
const LO = nat(-FX - 1, -3, -FZ - 1);
const HI = nat(FX + 1, 9, FZ + 1);
/** The skeleton's ledge: stone x 4..6, z -1..1, 5 high (its top face at y 5); the skeleton held on its middle. */
const SKELETON_SPOT = { x: N.x + 5.5, y: N.y + 5, z: N.z + 0.5 };
/** The blaze's stand: stone at x -5, z 0, 2 high; the blaze held on it, 5 off the lane, abreast of the skeleton. */
const BLAZE_SPOT = { x: N.x - 4.5, y: N.y + 2, z: N.z + 0.5 };
/** The cover case's wall: stone x -1, z -4 to -2, 2 high, between 8v3's wait spot and the blaze. */
const WALL_LO = nat(-1, 0, -4);
const WALL_HI = nat(-1, 1, -2);
/** Behind the wall (8v3's wait spot) and the cover case's start 2 east of it (in the blaze's sight). */
const COVER_SPOT = { x: N.x + 0.5, y: N.y, z: N.z - 2.5 };
const STARTS: Record<string, { x: number; y: number; z: number; yaw: number }> = {
  walk: { x: N.x + 0.5, y: N.y, z: N.z - 7.5, yaw: 0 },
  wait: { x: N.x + 0.5, y: N.y, z: N.z - 2.5, yaw: 0 },
  cover: { x: N.x + 2.5, y: N.y, z: N.z - 2.5, yaw: 90 }
};
const GOAL = { x: N.x, y: N.y, z: N.z + 8 };
const WALK_CODE = `const r = await mc.goTo({x:${GOAL.x},y:${GOAL.y},z:${GOAL.z}},{range:1,timeoutMs:60000}); return r;`;
const WAIT_CODE = `await mc.wait(${PROGRAM_MS}); return "waited";`;
const COVER_FIRST = `await mc.wait(${FIRST_WAIT_MS}); return "waited";`;
const COVER_CODE = `await mc.goTo({x:${COVER_SPOT.x},y:${COVER_SPOT.y},z:${COVER_SPOT.z}},{range:0.5,timeoutMs:15000}); await mc.wait(${PROGRAM_MS}); return "waited behind the wall";`;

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

/** Stone two deep, the ledge and the blaze's stand (and the cover case's wall), barriers round it (no roof), lit; any fire gone. */
async function field(name: string): Promise<void> {
  await h.run(`forceload add ${LO.x} ${LO.z} ${HI.x} ${HI.z}`);
  await clearMobs();
  for (let z = LO.z; z <= HI.z; z += 12) await fillAll({ x: LO.x, y: LO.y, z }, { x: HI.x, y: HI.y, z: Math.min(HI.z, z + 11) }, "minecraft:air");
  await fillAll(nat(-FX, -2, -FZ), nat(FX, -1, FZ), "minecraft:stone");
  await fillAll(nat(4, 0, -1), nat(6, 4, 1), "minecraft:stone");
  await fillAll(nat(-5, 0, 0), nat(-5, 1, 0), "minecraft:stone");
  if (name === "cover") await fillAll(WALL_LO, WALL_HI, "minecraft:stone");
  for (const [lo, hi] of [
    [nat(-FX - 1, -2, -FZ - 1), nat(-FX - 1, 8, FZ + 1)],
    [nat(FX + 1, -2, -FZ - 1), nat(FX + 1, 8, FZ + 1)],
    [nat(-FX - 1, -2, -FZ - 1), nat(FX + 1, 8, -FZ - 1)],
    [nat(-FX - 1, -2, FZ + 1), nat(FX + 1, 8, FZ + 1)]
  ]) await fillAll(lo, hi, "minecraft:barrier");
  for (let x = -FX + 2; x <= FX; x += 6) for (let z = -FZ + 2; z <= FZ; z += 6) await fillAll(nat(x, 8, z), nat(x, 8, z), "minecraft:light[level=15]");
}

// ---- the bot ----------------------------------------------------------------------------------------------------

const KIT: Array<[string, number]> = [["iron_sword", 1], ["iron_pickaxe", 1], ["cooked_beef", 16], ["cobblestone", 64]];

async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await h.wearIron();
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && KIT.every(([item]) => bot.inventory.items().some((i) => i.name === item)), "the kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

/** The reflexes off, nothing held, no effects. */
async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  await arena.cmd("effect clear {bot}");
}

const mobs = (name: string): Entity[] => Object.values(arena.bot.entities).filter((e) => e.name === name && !!e.position && (e as { health?: number }).health !== 0 && e.isValid !== false);

/** The skeleton (a bow, fire-resistant) and the blaze summoned in their places and set on the bot (untouchable meanwhile). */
async function mobsOn(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 6 255 true");
  // bows2: the bow given and read back through summonArmed.
  const sk = await summonArmed(h.run, `summon minecraft:skeleton ${SKELETON_SPOT.x} ${SKELETON_SPOT.y} ${SKELETON_SPOT.z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]}`);
  assert.match(sk, /Summoned/, sk);
  const bl = await h.run(`summon minecraft:blaze ${BLAZE_SPOT.x} ${BLAZE_SPOT.y} ${BLAZE_SPOT.z} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
  assert.match(bl, /Summoned/, bl);
  await eventually(() => mobs("skeleton").length >= 1 && mobs("blaze").length >= 1, "the skeleton and the blaze at the client", 8000);
  await h.run(`effect give @e[type=minecraft:skeleton,tag=${TAG}] minecraft:fire_resistance infinite 0 true`);
  // Neither walks off its place (the skeleton's way to a target out of its bow's range runs off the ledge); both still turn and shoot.
  await h.run(`effect give @e[type=minecraft:skeleton,tag=${TAG}] minecraft:slowness infinite 255 true`);
  await h.run(`effect give @e[type=minecraft:blaze,tag=${TAG}] minecraft:slowness infinite 255 true`);
  await h.run(`damage @e[type=minecraft:skeleton,tag=${TAG},limit=1] 0.5 minecraft:player_attack by ${bot.username}`);
  await h.run(`damage @e[type=minecraft:blaze,tag=${TAG},limit=1] 0.5 minecraft:player_attack by ${bot.username}`);
  await sleep(1500);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await sleep(300);
}

/** The bot in the blaze's line: nothing solid between its eyes and the bot's (vanilla's sight, eye to eye; reflexes.ts inSightOf). */
function inBlazeLine(): boolean {
  const bot = arena.bot;
  const bl = mobs("blaze")[0];
  if (!bl?.position || !bot.entity) return false;
  const from = bl.position.offset(0, BLAZE_EYES, 0);
  const to = bot.entity.position.offset(0, PLAYER_EYES, 0);
  const d = from.distanceTo(to);
  if (d < 0.5) return true;
  return !bot.world.raycast(from, to.minus(from).normalize(), d);
}

let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
const agreeWere = cycleStartKnobs.agree;
const knobsWere = { ...besideBlazeKnobs };
const coverWere = { ...heldCoverKnobs };
const holdWere = { ...shieldHoldKnobs };

before(async () => {
  arena = await openArena("Beside8v4Bot");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  if (LOG) {
    logFile = LOG;
    fs.appendFileSync(logFile, "");
  }
});

after(async () => {
  cycleStartKnobs.agree = agreeWere;
  Object.assign(besideBlazeKnobs, knobsWere);
  Object.assign(heldCoverKnobs, coverWere);
  Object.assign(shieldHoldKnobs, holdWere);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await clearMobs().catch(() => undefined);
  await fillAll(LO, HI, "minecraft:air").catch(() => undefined);
  await h.run(`forceload remove ${LO.x} ${LO.z} ${HI.x} ${HI.z}`).catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

interface Outcome {
  case: string;
  arm: string;
  died: boolean;
  by: string;
  lowest: number;
  hits: number;
  bySkeleton: number;
  byBlaze: number;
  byOther: number;
  shieldDown: number;
  starts: number;
  atOnce: number;
  otherRules: number;
  held: number;
  heldBlaze: number;
  defends: number;
  defendHeld: number;
  covers: number;
  noCover: number;
  programs: number;
  programsOk: number;
  cut: number;
  cutBy: string;
  coverCuts: number;
  inLine: number;
  reachedAt: number;
  reactions: string;
  seconds: number;
  /** 8v6: take_cover's starts from the skeleton (its words name it). */
  coversSk: number;
  /** 8v6: answer_hit's starts at the skeleton, and of them those that "turned to it and fought it" (the chase). */
  chases: number;
  chaseFought: number;
  /** 8v6: the seconds in the blaze's line while a defend or answer_hit at the skeleton ran. */
  chaseInLine: number;
  /** 8v6: the skeleton's hits with the shield up and the bot facing more than 90 degrees off it. */
  facingAway: number;
  /** 8v6, shield2: the shield's blocks (its block sound within 3 of the bot, named from the packet by hearing.ts soundName). */
  blocked: number;
  /** shield2: the skeleton's hits with the server's use of the shield up, and of them up 300 ms or more. */
  skUp: number;
  skUpLate: number;
}

async function runRep(name: string, arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  const start = STARTS[name];
  assert.ok(start, `no case ${name}`);
  const knobs = ARM_KNOBS[arm];
  assert.ok(knobs, `no arm ${arm}`);
  const ms = MS_SET ?? (name === "walk" ? 90_000 : 60_000);
  await quiet();
  await field(name);
  await kit();
  await arena.cmd("weather clear");
  await arena.cmd("time set 6000");
  await h.run(`tp ${bot.username} ${start.x} ${start.y} ${start.z} ${start.yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 0.5 && bot.entity.onGround, "the bot at its start", 20000);
  await eventually(() => h.nameAt(nat(5, 4, 0)) === "stone" && h.nameAt(nat(-5, 1, 0)) === "stone" && (name !== "cover" || h.nameAt(nat(-1, 1, -3)) === "stone"), "the ledge, the stand and the wall at the client", 10000);
  await arena.cmd("effect give {bot} minecraft:saturation 2 255 true");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and bar", 8000).catch(() => undefined);
  cycleStartKnobs.agree = true;
  Object.assign(besideBlazeKnobs, knobs);
  Object.assign(heldCoverKnobs, ARM_COVER[arm] ?? COVER_OFF);
  shieldHoldKnobs.on = ARM_HOLD[arm] ?? false;
  await mobsOn();
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  let died = false;
  let by = "";
  let lowest = bot.health;
  let hits = 0;
  let bySkeleton = 0;
  let byBlaze = 0;
  let byOther = 0;
  let shieldDown = 0;
  let starts = 0;
  let atOnce = 0;
  let otherRules = 0;
  let held = 0;
  let heldBlaze = 0;
  let defends = 0;
  let defendHeld = 0;
  let covers = 0;
  let noCover = 0;
  let programs = 0;
  let programsOk = 0;
  let cut = 0;
  let inLineTicks = 0;
  let coversSk = 0;
  let chases = 0;
  let chaseFought = 0;
  let chaseInLineTicks = 0;
  let facingAway = 0;
  let blocked = 0;
  let chasing = false;
  const cutBy: Record<string, number> = {};
  let reachedAt = -1;
  const reactions: Record<string, number> = {};
  const startedAt = new Map<string, number>();
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    startedAt.set(d.name, Date.now());
    if (d.name === "fight_shooters") starts += 1;
    if (d.name === "defend" && /skeleton/.test(d.why)) defends += 1;
    if (d.name === "take_cover") covers += 1;
    if (d.name === "take_cover" && /skeleton/.test(d.why)) coversSk += 1;
    if (d.name === "answer_hit" && /skeleton/.test(d.why)) chases += 1;
    if ((d.name === "defend" || d.name === "answer_hit") && /skeleton/.test(d.why)) chasing = true;
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why.slice(0, 240)} at ${fmt(bot.entity.position)} h ${r1(bot.health)}${inBlazeLine() ? " in-line" : ""}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const outcome = String(d.outcome ?? "");
    if (d.name === "fight_shooters" && /the other rules now/.test(outcome)) {
      otherRules += 1;
      if (Date.now() - (startedAt.get(d.name) ?? 0) <= AT_ONCE_MS) atOnce += 1;
    }
    if (d.name === "take_cover" && /found no cover nearby/.test(outcome)) noCover += 1;
    if (d.name === "defend" || d.name === "answer_hit") chasing = false;
    if (d.name === "answer_hit" && /turned to it and fought it/.test(outcome)) chaseFought += 1;
    log(`${sec().toFixed(2)} END ${d.name}: ${outcome.slice(0, 260)} at ${fmt(bot.entity.position)}${inBlazeLine() ? " in-line" : ""}`);
  };
  const onHeld = (what: unknown): void => {
    held += 1;
    if (/known out of sight/.test(String(what))) heldBlaze += 1;
    log(`${sec().toFixed(2)} HELD ${String(what)}`);
  };
  const onDefendHeld = (what: unknown): void => {
    defendHeld += 1;
    log(`${sec().toFixed(2)} DEFEND_HELD ${String(what)}`);
  };
  const onDeath = (): void => {
    died = true;
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|burn|fireball|blaze/.test(text)) by = text;
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  // shield2: the server's use of the bot's own item (its living flags as sent) and since when.
  let serverUse = Number((bot.entity.metadata as unknown[] | undefined)?.[8] ?? 0) | 0;
  let useSince = Date.now();
  let skUp = 0;
  let skUpLate = 0;
  const onMeta = (packet: { entityId?: number; metadata?: Array<{ key: number; value: unknown }> }): void => {
    if (packet.entityId !== bot.entity?.id) return;
    const m = packet.metadata?.find((x) => x.key === 8);
    if (!m) return;
    const flags = Number(m.value) | 0;
    if ((flags & 1) && !(serverUse & 1)) useSince = Date.now();
    serverUse = flags;
  };
  const looks = (): string => {
    const sk = mobs("skeleton")[0];
    const bl = mobs("blaze")[0];
    const me = bot.entity.position;
    const up = serverUse & 1 ? `up ${Date.now() - useSince} ms` : "down";
    return `server ${up} faces sk ${sk ? offYaw(bot.entity.yaw, me, sk.position) : "-"} blaze ${bl ? offYaw(bot.entity.yaw, me, bl.position) : "-"}`;
  };
  const onDamage = (p: { entityId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    hits += 1;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (cause?.name === "skeleton") bySkeleton += 1;
    else if (cause?.name === "blaze") byBlaze += 1;
    else byOther += 1;
    const shield = bot.usingHeldItem ? "up" : "down";
    if (!bot.usingHeldItem) shieldDown += 1;
    // 8v6: how far off the look was from the skeleton (degrees, the yaw only) at the hit, the shield up by the client's flag.
    const offSk = offLook(mobs("skeleton")[0]);
    if (cause?.name === "skeleton" && bot.usingHeldItem && offSk !== null && offSk > 90) facingAway += 1;
    // shield2: the skeleton's hits with the server's use of the shield up, and of them up 300 ms or more.
    if (cause?.name === "skeleton" && serverUse & 1) {
      skUp += 1;
      if (Date.now() - useSince >= 300) skUpLate += 1;
    }
    log(`${sec().toFixed(2)} HURT by ${cause?.name ?? "-"} at ${fmt(bot.entity.position)} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} shield ${shield} ${looks()}`);
  };
  // shield2: a block by the shield (its block sound at the blocker), named from the packet (hearing.ts soundName).
  const onSound = (p: { sound?: { soundId?: number; data?: { soundName?: string } }; soundId?: number; x: number; y: number; z: number }): void => {
    if (!/shield\.block/.test(soundName(bot, p.sound, p.soundId) ?? "") || !bot.entity || new Vec3(p.x / 8, p.y / 8, p.z / 8).distanceTo(bot.entity.position) > 3) return;
    blocked += 1;
    log(`${sec().toFixed(2)} BLOCKED at ${fmt(bot.entity.position)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} ${looks()}`);
  };
  bot._client.on("entity_metadata", onMeta as never);
  bot._client.on("sound_effect", onSound as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("cycle_held" as never, onHeld as never);
  bot.on("defend_held" as never, onDefendHeld as never);
  bot.on("death", onDeath);
  bot.on("message", onChat as never);
  bot.on("health", onHealth);
  bot._client.on("damage_event", onDamage);
  log(`==== ${name} rep ${rep} arm ${arm} cycle ${besideBlazeKnobs.cycle} defend ${besideBlazeKnobs.defend} known ${besideBlazeKnobs.defendKnown} seen ${besideBlazeKnobs.seenMs} agree ${cycleStartKnobs.agree} cover6 ${heldCoverKnobs.cover} answer6 ${heldCoverKnobs.answerHit} hold2 ${shieldHoldKnobs.on} at ${fmt(bot.entity.position)}`);
  // Both held in their places: set back by a tp once 1.2 from it.
  const hold = setInterval(() => {
    void h.run(`tp @e[type=minecraft:skeleton,tag=${TAG},x=${SKELETON_SPOT.x},y=${SKELETON_SPOT.y},z=${SKELETON_SPOT.z},distance=1.2..] ${SKELETON_SPOT.x} ${SKELETON_SPOT.y} ${SKELETON_SPOT.z}`).catch(() => undefined);
    void h.run(`tp @e[type=minecraft:blaze,tag=${TAG},x=${BLAZE_SPOT.x},y=${BLAZE_SPOT.y},z=${BLAZE_SPOT.z},distance=1.2..] ${BLAZE_SPOT.x} ${BLAZE_SPOT.y} ${BLAZE_SPOT.z}`).catch(() => undefined);
  }, 1000);
  let over = false;
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!over && !died) {
      programs += 1;
      const code = name === "walk" ? WALK_CODE : name === "cover" ? (programs === 1 ? COVER_FIRST : COVER_CODE) : WAIT_CODE;
      const r = await arena.body.runProgram(code, { timeoutMs: 120_000 }).catch((error: unknown) => ({ status: "error", error: { message: String(error) } }));
      const status = (r as { status: string }).status;
      const message = String((r as { error?: { message?: string } }).error?.message ?? "");
      if (status === "interrupted") {
        cut += 1;
        const reflex = /reflex (\w+)/.exec(message)?.[1] ?? "other";
        cutBy[reflex] = (cutBy[reflex] ?? 0) + 1;
      }
      if (status === "ok") programsOk += 1;
      log(`${sec().toFixed(2)} PROGRAM ${status} ${message.replace(/\s+/g, " ").slice(0, 240)}`);
      if (over || died) break;
      if (name === "walk" && bot.entity.position.distanceTo(new Vec3(GOAL.x + 0.5, GOAL.y, GOAL.z + 0.5)) <= 2) break;
      await sleep(name === "walk" ? 2000 : MODEL_TURN_MS);
    }
  })();
  try {
    let lastTrack = 0;
    while (sec() * 1000 < ms && !died) {
      const p = bot.entity.position;
      const line = inBlazeLine();
      if (line) inLineTicks += 1;
      if (line && chasing) chaseInLineTicks += 1;
      if (name === "walk" && reachedAt < 0 && p.distanceTo(new Vec3(GOAL.x + 0.5, GOAL.y, GOAL.z + 0.5)) <= 2) {
        reachedAt = r1(sec());
        log(`${sec().toFixed(2)} REACHED ${fmt(p)} h ${r1(bot.health)}`);
        await Promise.race([model, sleep(3000)]);
        break;
      }
      if (Date.now() - lastTrack >= 1000) {
        lastTrack = Date.now();
        const sk = mobs("skeleton")[0];
        const bl = mobs("blaze")[0];
        log(`${sec().toFixed(2)} T ${fmt(p)} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} shield ${bot.usingHeldItem ? "up" : "-"} sk ${sk ? r1(sk.position.distanceTo(p)) : "-"} blaze ${bl ? r1(bl.position.distanceTo(p)) : "-"}${line ? " in-line" : ""}`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    clearInterval(hold);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("cycle_held" as never, onHeld as never);
    bot.removeListener("defend_held" as never, onDefendHeld as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("message", onChat as never);
    bot.removeListener("health", onHealth);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("entity_metadata", onMeta as never);
    bot._client.removeListener("sound_effect", onSound as never);
  }
  const seconds = r1(sec());
  arena.body.interrupt("the rep's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(10000)]);
  await clearMobs();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  const out: Outcome = {
    case: name,
    arm,
    died,
    by,
    lowest: died ? 0 : r1(lowest),
    hits,
    bySkeleton,
    byBlaze,
    byOther,
    shieldDown,
    starts,
    atOnce,
    otherRules,
    held,
    heldBlaze,
    defends,
    defendHeld,
    covers,
    noCover,
    programs,
    programsOk,
    cut,
    cutBy: Object.entries(cutBy).map(([k, v]) => `${k} ${v}`).join(", "),
    coverCuts: cutBy.take_cover ?? 0,
    // Sampled every 0.1 s of the loop (its own work makes a sample a little longer than that: a lower bound).
    inLine: r1(inLineTicks / 10),
    reachedAt,
    reactions: Object.entries(reactions).map(([k, v]) => `${k} ${v}`).join(", "),
    seconds,
    coversSk,
    chases,
    chaseFought,
    chaseInLine: r1(chaseInLineTicks / 10),
    facingAway,
    blocked,
    skUp,
    skUpLate
  };
  const line = `MEASURE 8v4 rep ${rep} ${JSON.stringify(out)}`;
  console.log(line);
  log(line);
  return out;
}

/** shield2: degrees between the yaw (mineflayer's radians) and the way from `from` to `to`, across only. */
function offYaw(yaw: number, from: { x: number; z: number }, to: { x: number; z: number }): number {
  const want = Math.atan2(-(to.x - from.x), -(to.z - from.z));
  const d = ((((yaw - want) * 180) / Math.PI) % 360 + 540) % 360 - 180;
  return Math.round(Math.abs(d));
}

/** 8v6: how far off the bot's look (its yaw) is from the way to `e`, in degrees (0 to 180), or null. */
function offLook(e: Entity | undefined): number | null {
  const bot = arena.bot;
  if (!e?.position || !bot.entity) return null;
  const d = e.position.minus(bot.entity.position);
  const want = Math.atan2(-d.x, -d.z);
  let diff = Math.abs(want - bot.entity.yaw) % (2 * Math.PI);
  if (diff > Math.PI) diff = 2 * Math.PI - diff;
  return Math.round((diff * 180) / Math.PI);
}

function fmt(p: { x: number; y: number; z: number }): string {
  return `(${r1(p.x - N.x)},${r1(p.y - N.y)},${r1(p.z - N.z)})`;
}

const sum = (of: Outcome[], k: keyof Outcome): number => of.reduce((n, o) => n + Number(o[k]), 0);

test("8v4: a skeleton on a ledge out of reach and a blaze 5 off: the cycle's start and the defend beside the blaze, the line against each knob and the fix", { timeout: 6 * 3600_000 }, async () => {
  const all: Outcome[] = [];
  for (let rep = REP0; rep < REP0 + REPS; rep++) {
    for (const name of CASES) {
      // The arms' order turned each rep (the server's state drifts over a job).
      const k = (rep - 1) % ARMS.length;
      for (const arm of [...ARMS.slice(k), ...ARMS.slice(0, k)]) all.push(await runRep(name, arm, rep));
    }
  }
  for (const name of CASES) for (const arm of ARMS) {
    const of = all.filter((o) => o.arm === arm && o.case === name);
    console.log(`SUMMARY ${name} ${arm}: ${of.length} reps, ${of.filter((o) => o.died).length} died, lowest ${of.map((o) => o.lowest).join("/")}, starts ${sum(of, "starts")} (at once ${sum(of, "atOnce")}, other rules ${sum(of, "otherRules")}), held ${sum(of, "held")} (by a blaze known ${sum(of, "heldBlaze")}), defends ${sum(of, "defends")} (held ${sum(of, "defendHeld")}), take_cover ${sum(of, "covers")} (no cover ${sum(of, "noCover")}, cuts ${sum(of, "coverCuts")}), cuts ${sum(of, "cut")}, programs ok ${sum(of, "programsOk")}/${sum(of, "programs")}, hits ${sum(of, "hits")} (sk ${sum(of, "bySkeleton")}, blaze ${sum(of, "byBlaze")}, other ${sum(of, "byOther")}; shield down ${sum(of, "shieldDown")}; the skeleton's with the server's shield up ${sum(of, "skUp")}, up 300 ms or more ${sum(of, "skUpLate")}), blocked ${sum(of, "blocked")}, in the blaze's line ${r1(sum(of, "inLine"))} s, reached ${of.map((o) => o.reachedAt).join("/")} s; 8v6: take_cover from the skeleton ${sum(of, "coversSk")}, answer_hit at it ${sum(of, "chases")} (fought ${sum(of, "chaseFought")}), in the blaze's line in a defend or answer_hit at it ${r1(sum(of, "chaseInLine"))} s, the skeleton's hits facing away with the shield up ${sum(of, "facingAway")}`);
  }
  if (expectAfter) {
    for (const o of all.filter((x) => x.arm === "fix")) assert.equal(o.died, false, `${o.case} fix: alive`);
    if (ARMS.includes("line") && ARMS.includes("fix")) {
      const fix = sum(all.filter((o) => o.arm === "fix"), "defends");
      const line = sum(all.filter((o) => o.arm === "line"), "defends");
      assert.ok(fix < line || fix === 0, `defends at the skeleton: ${fix} (fix) against ${line} (line)`);
    }
    // 8v6: the fix alive, no defend at the skeleton and no chase of it (answer_hit's "turned to it and fought it").
    for (const o of all.filter((x) => x.arm === "fix6")) {
      assert.equal(o.died, false, `${o.case} fix6: alive`);
      assert.equal(o.defends, 0, `${o.case} fix6: no defend at the skeleton`);
      assert.equal(o.chaseFought, 0, `${o.case} fix6: no chase of the skeleton`);
    }
  }
});
