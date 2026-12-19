// Round 8v3 on the server (docs/phases/8v3.md), the owner's word (2026-12-05, on 19e3's question 5): 8v's cycle at a
// skeleton beside a blaze out of reach. 19e3's drill on z19g-s8's fortress (p1c-1, "both", the rods' kit): a skeleton on a ledge
// out of the sword's reach with a blaze 5 off, both in sight: the tick started `fight_shooters` with the blaze not among the
// others (reflexes.ts `hittable`: a hovering shooter counts only within reach), the cycle's own stop counted it (every hostile
// within OTHERS_NEAR in reach or in sight) and ended it at its first look, "the other rules now (another mob near, or no sword
// or shield)": 42 starts, 33 cuts of the walk, the portal not reached. The fix (shooterFight.ts cycleStartKnobs.agree): the
// start reads the others as the stop does, a cycle that would end at once is not started.
// The drill: a field of stone in the sky by day, barriers round it, lit; the bot in full iron, a shield in the off hand, an iron
// sword, 16 cooked beef, 64 cobblestone, an iron pickaxe; a skeleton (a bow, fire-resistant) on a ledge 5 high and 3 by 3, its
// feet 5 off the bot's lane and 5 up (out of the sword's reach from anywhere, no way up for a fight's walk), and a blaze 5 off
// the lane on the other side, abreast of the skeleton, on a stand 2 high (out of the sword's reach from the lane), both with their
// AI, both held in their places (Slowness so that neither walks off, and set back by a tp once 1.2 from it, 9z's hold), both set
// on the bot. The lane's walk lies within 10 of the blaze all along (as at p1c-1, where the blaze hovered 1.6 to 5.4 off the bot):
// the stretch where the two readings disagree. (A first layout with the lane running 15 past them, kept in the record, met a
// second loop of the line's beyond the blaze's 10: the full cycle's kill phase walked the bot under the ledge, out of the
// skeleton's sight, "none in sight any more", again and again; 9z's reach read takes a skeleton with no drop on the straight
// way to it as reachable. Not this round's.) The cases (CYCLE8V3, comma list, default "walk"):
//   - walk: the bot on the lane 8 south of them, the model's call mc.goTo 16 north (past both), called again 2 s after a cut or
//     a failure (the model's rhythm, 19e's drill), until the goal is reached or the rep's time is out;
//   - wait: the bot on the lane between them (the blaze 6.2 off, the skeleton 7.7), the model's mc.wait of 6 s and 4 s of its
//     turn, again and again (9z's).
// The arms (CYCLE8V3_ARMS, default "line,fix", alternating within a pair): "line" cycleStartKnobs.agree off, "fix" on.
// One MEASURE line a rep: alive, the lowest health, the hits (by the skeleton, the blaze, other), the cycle's starts and of them
// those ended at once (within 0.5 s, "the other rules now"), the starts held (the "cycle_held" lines, the fix), the program's
// cuts (by reaction), the programs and those that ran to their end, the goal reached (s), the reactions by name.
// Env: CYCLE8V3_REPS (pairs, default 4), CYCLE8V3_MS (a rep's time, default 90 s), CYCLE8V3_LOG (a log file),
// CYCLE8V3_EXPECT=after (the fix's assertions: alive; on the walk at most one start ended at once a rep; with both arms run, the
// fix's starts ended at once at most half the line's: docs/phases/8v3.md measured 0 against 13 on the walk, 4 against 20 at the
// wait, the fix's 4 each right after a knock-back or take_cover's last step, the tick and the stop a tick apart).
// Run: npx tsx tools/coordinator/lockrun.ts 9 "8v3 drill" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/cycleStart8v3.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { cycleStartKnobs } from "./shooterFight";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const CASES = (process.env.CYCLE8V3 ?? "walk").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.CYCLE8V3_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.CYCLE8V3_REPS ?? 4));
const MS = Number(process.env.CYCLE8V3_MS ?? 90_000);
const LOG = process.env.CYCLE8V3_LOG ?? "";
const expectAfter = (process.env.CYCLE8V3_EXPECT ?? "").trim() === "after";
const r1 = (v: number): number => Math.round(v * 10) / 10;
const TAG = "c8v3";
/** The wait case's program and the model's turn between programs (9z's rhythm). */
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;
/** A start ended this soon after it began ended "at once". */
const AT_ONCE_MS = 500;

// ---- the field --------------------------------------------------------------------------------------------------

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
/** The walk from 8 south of them to 8 north (within 10 of the blaze all along: 9.6 at either end). */
const STARTS: Record<string, { x: number; y: number; z: number }> = { walk: { x: N.x + 0.5, y: N.y, z: N.z - 7.5 }, wait: { x: N.x + 0.5, y: N.y, z: N.z - 2.5 } };
const GOAL = { x: N.x, y: N.y, z: N.z + 8 };
const WALK_CODE = `const r = await mc.goTo({x:${GOAL.x},y:${GOAL.y},z:${GOAL.z}},{range:1,timeoutMs:60000}); return r;`;
const WAIT_CODE = `await mc.wait(${PROGRAM_MS}); return "waited";`;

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

/** Stone two deep, the ledge and the blaze's stand, barriers round it (no roof), lit so that nothing spawns; any fire gone. */
async function field(): Promise<void> {
  await h.run(`forceload add ${LO.x} ${LO.z} ${HI.x} ${HI.z}`);
  await clearMobs();
  for (let z = LO.z; z <= HI.z; z += 12) await fillAll({ x: LO.x, y: LO.y, z }, { x: HI.x, y: HI.y, z: Math.min(HI.z, z + 11) }, "minecraft:air");
  await fillAll(nat(-FX, -2, -FZ), nat(FX, -1, FZ), "minecraft:stone");
  await fillAll(nat(4, 0, -1), nat(6, 4, 1), "minecraft:stone");
  await fillAll(nat(-5, 0, 0), nat(-5, 1, 0), "minecraft:stone");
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

let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
const agreeWere = cycleStartKnobs.agree;

before(async () => {
  arena = await openArena("Cycle8v3Bot");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  if (LOG) {
    logFile = LOG;
    fs.writeFileSync(logFile, "");
  }
});

after(async () => {
  cycleStartKnobs.agree = agreeWere;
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
  starts: number;
  atOnce: number;
  held: number;
  programs: number;
  programsOk: number;
  cut: number;
  cutBy: string;
  reachedAt: number;
  reactions: string;
  skeletonAlive: boolean;
  seconds: number;
}

async function runRep(name: string, arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  const start = STARTS[name];
  assert.ok(start, `no case ${name}`);
  await quiet();
  await field();
  await kit();
  await arena.cmd("weather clear");
  await arena.cmd("time set 6000");
  await h.run(`tp ${bot.username} ${start.x} ${start.y} ${start.z} 0 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 0.5 && bot.entity.onGround, "the bot at its start", 20000);
  await eventually(() => h.nameAt(nat(5, 4, 0)) === "stone" && h.nameAt(nat(-5, 1, 0)) === "stone", "the ledge and the stand at the client", 10000);
  await arena.cmd("effect give {bot} minecraft:saturation 2 255 true");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and bar", 8000).catch(() => undefined);
  cycleStartKnobs.agree = arm === "fix";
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
  let starts = 0;
  let atOnce = 0;
  let held = 0;
  let programs = 0;
  let programsOk = 0;
  let cut = 0;
  const cutBy: Record<string, number> = {};
  let reachedAt = -1;
  const reactions: Record<string, number> = {};
  const startedAt = new Map<string, number>();
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    startedAt.set(d.name, Date.now());
    if (d.name === "fight_shooters") starts += 1;
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why.slice(0, 240)} at ${fmt(bot.entity.position)} h ${r1(bot.health)}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const outcome = String(d.outcome ?? "");
    if (d.name === "fight_shooters" && Date.now() - (startedAt.get(d.name) ?? 0) <= AT_ONCE_MS && /the other rules now/.test(outcome)) atOnce += 1;
    log(`${sec().toFixed(2)} END ${d.name}: ${outcome.slice(0, 260)}`);
  };
  const onHeld = (what: unknown): void => {
    held += 1;
    log(`${sec().toFixed(2)} HELD ${String(what)}`);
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
  const onDamage = (p: { entityId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    hits += 1;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (cause?.name === "skeleton") bySkeleton += 1;
    else if (cause?.name === "blaze") byBlaze += 1;
    else byOther += 1;
    const shield = bot.usingHeldItem ? "up" : "down";
    log(`${sec().toFixed(2)} HURT by ${cause?.name ?? "-"} at ${fmt(bot.entity.position)} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} shield ${shield}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("cycle_held" as never, onHeld as never);
  bot.on("death", onDeath);
  bot.on("message", onChat as never);
  bot.on("health", onHealth);
  bot._client.on("damage_event", onDamage);
  log(`==== ${name} rep ${rep} arm ${arm} agree ${cycleStartKnobs.agree} at ${fmt(bot.entity.position)}`);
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
      const code = name === "walk" ? WALK_CODE : WAIT_CODE;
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
    while (sec() * 1000 < MS && !died) {
      const p = bot.entity.position;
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
        log(`${sec().toFixed(2)} T ${fmt(p)} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} shield ${bot.usingHeldItem ? "up" : "-"} sk ${sk ? r1(sk.position.distanceTo(p)) : "-"} blaze ${bl ? r1(bl.position.distanceTo(p)) : "-"}`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    clearInterval(hold);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("cycle_held" as never, onHeld as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("message", onChat as never);
    bot.removeListener("health", onHealth);
    bot._client.removeListener("damage_event", onDamage);
  }
  const seconds = r1(sec());
  const skeletonAlive = /passed/i.test(await h.run(`execute if entity @e[type=minecraft:skeleton,tag=${TAG}]`).catch(() => ""));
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
    starts,
    atOnce,
    held,
    programs,
    programsOk,
    cut,
    cutBy: Object.entries(cutBy).map(([k, v]) => `${k} ${v}`).join(", "),
    reachedAt,
    reactions: Object.entries(reactions).map(([k, v]) => `${k} ${v}`).join(", "),
    skeletonAlive,
    seconds
  };
  const line = `MEASURE 8v3 rep ${rep} ${JSON.stringify(out)}`;
  console.log(line);
  log(line);
  return out;
}

function fmt(p: { x: number; y: number; z: number }): string {
  return `(${r1(p.x - N.x)},${r1(p.y - N.y)},${r1(p.z - N.z)})`;
}

test("8v3: a skeleton on a ledge out of reach and a blaze 5 off out of reach, both in sight: the line against the fix", { timeout: 4 * 3600_000 }, async () => {
  const all: Outcome[] = [];
  for (let rep = 1; rep <= REPS; rep++) {
    for (const name of CASES) {
      for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) all.push(await runRep(name, arm, rep));
    }
  }
  for (const name of CASES) for (const arm of ARMS) {
    const of = all.filter((o) => o.arm === arm && o.case === name);
    console.log(`SUMMARY ${name} ${arm}: ${of.length} reps, ${of.filter((o) => o.died).length} died, lowest ${of.map((o) => o.lowest).join("/")}, starts ${of.map((o) => o.starts).join("/")} (at once ${of.map((o) => o.atOnce).join("/")}), held ${of.map((o) => o.held).join("/")}, cut ${of.map((o) => o.cut).join("/")}, programs ok ${of.map((o) => `${o.programsOk}/${o.programs}`).join(" ")}, reached ${of.map((o) => o.reachedAt).join("/")} s, hits ${of.map((o) => `${o.hits} (sk ${o.bySkeleton}, blaze ${o.byBlaze})`).join(", ")}`);
  }
  if (expectAfter) {
    for (const o of all.filter((x) => x.arm === "fix")) {
      assert.equal(o.died, false, `${o.case} fix: alive`);
      if (o.case === "walk") assert.ok(o.atOnce <= 1, `${o.case} fix: the cycle ended at once ${o.atOnce} times`);
    }
    for (const name of CASES) {
      const atOnce = (arm: string): number => all.filter((o) => o.arm === arm && o.case === name).reduce((n, o) => n + o.atOnce, 0);
      if (ARMS.includes("line") && ARMS.includes("fix")) assert.ok(atOnce("fix") * 2 <= atOnce("line"), `${name}: ended at once ${atOnce("fix")} (fix) against ${atOnce("line")} (line)`);
    }
  }
});
