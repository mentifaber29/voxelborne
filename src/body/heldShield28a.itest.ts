// Round 28a on the server (docs/phases/28a.md): the shield up while nm1's crosshair holds a blow at an angry enderman
// (heldShield.ts), line (heldShieldKnobs.on false: the fights as before 28a) against fix (on). z28e (snap-c8d85c7e, 227.6 to
// 227.8 min, the Nether at (531, 68, -158)): three endermen angry at the bot, one of them always between the bot and the one
// fought, nm1 holding every blow at it; the fights lowered the shield for each held blow, and the bot died in 10 s.
//
// The place: the overworld sky arena at midnight (no daylight teleport), weather clear, easy, no mob spawns; z28e's kit (a golden
// helmet, iron chestplate and leggings, diamond boots, a diamond sword, the shield in the off hand), food 16 as in the run (no
// regeneration under 18), health 20. The bot in a niche of barrier blocks (behind it and beside it, 3 high: a blow's push
// carries it nowhere; it slides 0.2 in it; 2 high beside it), facing +x. Two calm endermen C and D 0.65 in front, 0.31 to either side (no AI:
// held where they stand), two angry ones A and B behind them at 1.3 in front and 0.4 to either side (their walk's speed 0 and
// Slowness X: within their attack's reach, the boxes apart), all four with knockback resistance 1. From the bot's eyes, anywhere
// in its niche, no part of A or B is free past C, D and the other: nm1 holds every blow (z28e's one calm enderman with the
// second angry one beside the one fought held it; heldShield28a.test.ts). A and B made angry at the bot by a blow of 1 named the
// bot's (no teleport: a living source), B HELD28A_OFFSET after A. At HELD28A_FREE_AT (default 12 s) C and D are taken 8 blocks
// off (tp): the blows are free from then on, and the fights strike (the fix's second half: free again, the fight goes on as
// before, at full charge).
// Cases (HELD28A_CASES, default "defend,close"):
//  - "defend": endermanFight.ts fightEnderman at the nearer of A and B that lives, as the defend reaction calls it
//    (fightEndermanThenPearl), again until the rep's time is up.
//  - "close": shield.ts fightWithShield at the nearer of A and B, 10 s a call with fight_close's rim guard (edge.ts
//    stepOutOfThePush), as fight_close calls it (fightMeleeWithShield), again until the rep's time is up.
// Counted a rep: the blows named by the server (damage_event from an enderman; the shield up or down then), the health's drops
// of 1 or more (a blow within 10 ticks of a blocked one is not named), the blocks (the shield's block sound at the bot), the
// health's curve (each change, s:h), the blows struck (damage_event on A, B or C caused by the bot: C's would break nm1), the
// bot's death, nm1's counts (neutralSwingReport) and the guard's (heldShieldReport), C's anger at the end (the game's flag), the
// fights' words.
// Env: HELD28A_CASES, HELD28A_ARMS (default "line,fix"), HELD28A_REPS (default 4), HELD28A_MS (a rep, default 24 s),
// HELD28A_FREE_AT (s; 0: never), HELD28A_OFFSET (B's anger after A's, ms, a list taken rep by rep; default 0,250,500,750: one
// rep at each phase of B's blows against A's), HELD28A_LOG (a log, with a line every 4 ticks).
// Run: npm run test:file -- --keep src/body/heldShield28a.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { chooseWeapon } from "./combat";
import { stepOutOfThePush } from "./edge";
import { fightEnderman } from "./endermanFight";
import { endermanAngry } from "./gaze";
import { heldShieldKnobs, heldShieldReport, resetHeldShield, type HeldShieldReport } from "./heldShield";
import { soundName } from "./hearing";
import { neutralSwingReport, resetNeutralSwing, type NeutralSwingReport } from "./neutralSwing";
import { fightWithShield, readyShield } from "./shield";
import { deathOf, trackDeaths } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ALL = ["defend", "close"];
const CASES = (process.env.HELD28A_CASES ?? ALL.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.HELD28A_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.HELD28A_REPS ?? 4));
const REP_MS = Number(process.env.HELD28A_MS ?? 24_000);
const FREE_AT_MS = Number(process.env.HELD28A_FREE_AT ?? 12) * 1000;
/**
 * How long after A's anger B's comes (ms), a list taken rep by rep: each attacks every 20 ticks from its first blow, so this
 * offsets B's blows from A's. The first measurement's offset of a tick or none had both blows land in one tick, both blocked
 * before the defend fight lowered its shield; z28e's three struck out of step.
 */
const OFFSETS = (process.env.HELD28A_OFFSET ?? "0,250,500,750").split(",").map((v) => Number(v.trim())).filter((v) => Number.isFinite(v) && v >= 0);
const LOG = process.env.HELD28A_LOG ?? "";
const TAG = "h28a";
/** Still (walk 0) and unmoved by blows (knockback resistance 1), from the summon on. */
const STILL = 'attributes:[{id:"minecraft:movement_speed",base:0.0d},{id:"minecraft:knockback_resistance",base:1.0d}]';
/** z28e's food (no regeneration under 18). */
const FOOD = 16;

const r1 = (v: number): number => Math.round(v * 10) / 10;
let arena: Arena;
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const knobWas = heldShieldKnobs.on;

function setArm(arm: string): void {
  if (arm === "line") heldShieldKnobs.on = false;
  else if (arm === "fix") heldShieldKnobs.on = true;
  else throw new Error(`no arm ${arm} (line, fix)`);
}

before(async () => {
  arena = await openArena("Held_28a");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  trackDeaths(arena.bot);
  if (LOG) {
    logFile = LOG;
    fs.writeFileSync(logFile, "");
  }
});

after(async () => {
  heldShieldKnobs.on = knobWas;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** z28e's kit at 227.6 min: the golden helmet, iron chest and legs, diamond boots, the diamond sword, the shield in the off hand. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "diamond_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:diamond_sword");
  await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:netherrack 32");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.slots[8]?.name === "diamond_boots" && bot.inventory.slots[36]?.name === "diamond_sword", "the kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

/** Health 20 (magic: no armour), then the food down to FOOD (the saturation spent first). */
async function startState(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  if (bot.food > FOOD) {
    await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
    await eventually(() => bot.food <= FOOD, `food ${FOOD}`, 20000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
}

const living = (name: string): Entity[] => Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === name && e.position && e.isValid !== false && (e as { health?: number }).health !== 0);

/** The new one of that name where it was summoned (the calm pair's first measurement took C and D after their teleport). */
async function newOne(name: string, known: Set<number>, what: string, where: Vec3): Promise<Entity> {
  let found: Entity | undefined;
  await eventually(() => (found = living(name).find((e) => !known.has(e.id) && e.position.distanceTo(where) < 0.6)) !== undefined, what, 8000);
  known.add(found!.id);
  return found!;
}

interface Outcome {
  case: string;
  arm: string;
  rep: number;
  offset: number;
  died: boolean;
  /** Blows named by the server, with the shield up and down then. */
  namedUp: number;
  namedDown: number;
  /** Health drops of 1 or more (every blow that hurt, named or not); those before C was taken off. */
  drops: number;
  dropsHeld: number;
  blocked: number;
  /** Blows struck at A or B (the bot's cause), and at C (nm1 broken); those before C was taken off. */
  struck: number;
  struckHeld: number;
  struckC: number;
  killed: number;
  lowest: number;
  end: number;
  curve: string;
  cAngry: boolean;
  nm1: NeutralSwingReport;
  guard: HeldShieldReport;
  words: string[];
  seconds: number;
}

function line(o: Outcome): string {
  const held = Object.entries(o.nm1.held).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${n}`).join(", ") || "none";
  return `MEASURE ${o.case} ${o.arm} rep ${o.rep} (B ${o.offset} ms after A): ${o.died ? "DIED" : `alive at ${o.end}`} after ${o.seconds} s, lowest ${o.lowest}; blows hurt ${o.drops} (${o.dropsHeld} before C went; named ${o.namedUp + o.namedDown}: up ${o.namedUp}, down ${o.namedDown}), blocked ${o.blocked}; struck ${o.struck} (${o.struckHeld} before C went, C ${o.struckC}), killed ${o.killed}; C angry ${o.cAngry}; nm1 held ${held}, through ${o.nm1.through}; guard ticks ${o.guard.ticks}, blows held ${o.guard.blows}, spells ${o.guard.spells}; curve ${o.curve}; fights: ${o.words.join(" | ").slice(0, 400)}`;
}

async function runRep(name: string, arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await arena.reset();
  await kit();
  await arena.cmd("time set 18000");
  await arena.cmd("weather clear");
  await startState();
  setArm(arm);
  resetNeutralSwing(bot);
  resetHeldShield(bot);
  const o = arena.origin;
  const cx = o.x + 0.5;
  const cz = o.z + 0.5;
  const y = o.y;
  // The niche: barrier behind (x - 1) the bot's cell, 3 high, and beside it (z - 1, z + 1), 2 high (the bot's feet rise 1.25 in a
  // jump: it stays in); open to +x. Not 3 beside: C's and D's boxes reach 0.15 into those columns, and an enderman whose eyes
  // (2.55 up) are in a block suffocates and teleports (the calm pair's first measurement: C and D 8 to 12 off, 10 up, each rep).
  await ow(`fill ${o.x - 1} ${y} ${o.z - 1} ${o.x - 1} ${y + 2} ${o.z + 1} minecraft:barrier`);
  await ow(`fill ${o.x} ${y} ${o.z - 1} ${o.x} ${y + 1} ${o.z - 1} minecraft:barrier`);
  await ow(`fill ${o.x} ${y} ${o.z + 1} ${o.x} ${y + 1} ${o.z + 1} minecraft:barrier`);
  await ow(`fill ${o.x} ${y + 2} ${o.z - 1} ${o.x} ${y + 2} ${o.z + 1} minecraft:air`);
  await ow(`tp {bot} ${cx.toFixed(3)} ${y} ${cz.toFixed(3)} -90 0`);
  await eventually(() => Math.abs(bot.entity.position.x - cx) < 0.2 && Math.abs(bot.entity.position.z - cz) < 0.2 && bot.entity.onGround, "the bot in its niche", 8000);
  const known = new Set(Object.keys(bot.entities).map(Number));
  // Decimals written out: a whole number in a command is the block's middle (x.5).
  const summon = async (tag: string, dx: number, dz: number, what: string, extra = ""): Promise<Entity> => {
    await ow(`summon minecraft:enderman ${(cx + dx).toFixed(3)} ${y} ${(cz + dz).toFixed(3)} {PersistenceRequired:1b,${extra}${STILL},Tags:["${TAG}","${TAG}${tag}"]}`);
    return newOne("enderman", known, what, new Vec3(cx + dx, y, cz + dz));
  };
  // C with no AI: the second diagnostic's C drifted 0.17 forward and 0.19 aside within 2 s (pushed between A and B), and a
  // drift of 0.05 frees a corner of A past it. Two of them side by side (C and D, 0.31 to either side): the bot slides 0.2 to
  // either side and 0.2 back in its niche (the third measurement's rep 2 began 0.2 aside, and nm1 found a part of B free past a
  // single C, rightly); the geometry's scan (eyes 1.62 to 2.87 high, the bot anywhere in its niche) finds no part of A or B free
  // past the two and the other.
  const c = await summon("c", 0.65, 0.31, "the calm enderman C", "NoAI:1b,");
  const d = await summon("d", 0.65, -0.31, "the calm enderman D", "NoAI:1b,");
  const calm = [c, d];
  const a = await summon("a", 1.3, 0.4, "the enderman A");
  const b = await summon("b", 1.3, -0.4, "the enderman B");
  // Their walk's speed at 0 by command too (nm1's still: the summon's attribute alone let a piglin walk 0.35 off), and Slowness
  // X: an angry enderman's speed gets the game's attacking modifier (+0.15 on the base), and the smoke run's A and B walked round
  // C at a base of 0 (the diagnostic's log: A from 1.3 to 0.8 in front within 3 s); Slowness X takes the whole of it.
  for (const tag of ["c", "d", "a", "b"]) {
    await ow(`attribute @e[tag=${TAG}${tag},limit=1] minecraft:movement_speed base set 0`);
    await ow(`attribute @e[tag=${TAG}${tag},limit=1] minecraft:knockback_resistance base set 1`);
    await ow(`effect give @e[tag=${TAG}${tag},limit=1] minecraft:slowness infinite 9 true`);
  }
  await sleep(500);
  const offset = OFFSETS[(rep - 1) % Math.max(1, OFFSETS.length)] ?? 0;
  await ow(`damage @e[tag=${TAG}a,limit=1] 1 minecraft:player_attack by ${bot.username}`);
  if (offset > 0) await sleep(offset);
  await ow(`damage @e[tag=${TAG}b,limit=1] 1 minecraft:player_attack by ${bot.username}`);
  await eventually(() => endermanAngry(bot, a) && endermanAngry(bot, b), "A and B angry (the game's flag)", 5000).catch(() => log("A or B not read angry"));
  log(`speed of A angry: ${await ow(`attribute @e[tag=${TAG}a,limit=1] minecraft:movement_speed get`)}`);

  const t0 = Date.now();
  const sec = (): number => r1((Date.now() - t0) / 1000);
  let namedUp = 0;
  let namedDown = 0;
  let drops = 0;
  let dropsHeld = 0;
  let blocked = 0;
  let struck = 0;
  let struckHeld = 0;
  let freed = false;
  let struckC = 0;
  let lowest = bot.health;
  let was = bot.health;
  let died = false;
  const curve: string[] = [`0:${r1(bot.health)}`];
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    if (bot.health <= was - 1) {
      drops += 1;
      if (!freed) dropsHeld += 1;
    }
    if (Math.abs(bot.health - was) >= 0.1) curve.push(`${sec()}:${r1(bot.health)}`);
    was = bot.health;
    if (bot.health <= 0) died = true;
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    const byBot = (p.sourceCauseId ?? 0) - 1 === bot.entity.id;
    if (p.entityId === bot.entity.id) {
      const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
      if (bot.usingHeldItem) namedUp += 1;
      else namedDown += 1;
      log(`${sec()} BLOW by ${cause?.name ?? "-"} #${cause?.id ?? "-"} shield ${bot.usingHeldItem ? "up" : "down"} h ${r1(bot.health)} yaw ${r1(bot.entity.yaw)}`);
    } else if (byBot && (p.entityId === a.id || p.entityId === b.id)) {
      struck += 1;
      if (!freed) struckHeld += 1;
      log(`${sec()} STRUCK #${p.entityId} ground ${bot.entity.onGround}${freed ? "" : " (C still before them)"}`);
    } else if (byBot && calm.some((m) => m.id === p.entityId)) {
      struckC += 1;
      log(`${sec()} STRUCK C`);
    }
  };
  const onSound = (p: { sound?: unknown; soundId?: number; x: number; y: number; z: number }): void => {
    const s = soundName(bot, p.sound as never, p.soundId) ?? "";
    if (!/shield\.block/.test(s) || !bot.entity) return;
    if (Math.hypot(p.x / 8 - bot.entity.position.x, p.z / 8 - bot.entity.position.z) <= 2) {
      blocked += 1;
      log(`${sec()} BLOCKED`);
    }
  };
  const onSwing = (text: unknown): void => log(`${sec()} NEUTRAL_SWING ${String(text)}`);
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    if (!logFile || ticks % 4 !== 0) return;
    const e = bot.entity;
    const r2 = (v: number): number => Math.round(v * 100) / 100;
    const at = (m: Entity, n: string): string => (bot.entities[m.id]?.position ? `${n} ${r2(m.position.x - cx)},${r2(m.position.z - cz)}` : `${n} -`);
    log(`${sec()} T ${r1(e.position.x - cx)},${r1(e.position.y - y)},${r1(e.position.z - cz)} ${e.onGround ? "G" : "A"} ${bot.usingHeldItem ? "USE" : "-"} yaw ${r1(e.yaw)} pitch ${r1(e.pitch)} h ${r1(bot.health)} | ${at(c, "C")} ${at(d, "D")} ${at(a, "A")} ${at(b, "B")}`);
  };
  bot.on("health", onHealth);
  bot.on("physicsTick", onTick);
  bot.on("neutral_swing" as never, onSwing as never);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  log(`==== ${name} rep ${rep} arm ${arm} knob ${heldShieldKnobs.on}; B's anger ${offset} ms after A's; C #${c.id} at ${c.position.toString()}, D #${d.id} at ${d.position.toString()}, A #${a.id} at ${a.position.toString()}, B #${b.id} at ${b.position.toString()}, bot ${bot.entity.position.toString()} h ${r1(bot.health)} food ${bot.food}`);
  const words: string[] = [];
  const alive = (e: Entity): boolean => !deathOf(bot, e.id) && !!bot.entities[e.id];
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort("the rep's limit"), REP_MS);
  const ctx = arena.body.context(stop.signal);
  // C taken off at FREE_AT_MS: the blows free.
  const freeTimer = FREE_AT_MS > 0 ? setTimeout(() => {
    freed = true;
    log(`${sec()} FREE: C and D taken 8 off`);
    void ow(`tp @e[tag=${TAG}c,limit=1] ${(cx + 1).toFixed(3)} ${y} ${(cz + 8).toFixed(3)}`).catch(() => undefined);
    void ow(`tp @e[tag=${TAG}d,limit=1] ${(cx + 1).toFixed(3)} ${y} ${(cz + 9).toFixed(3)}`).catch(() => undefined);
  }, FREE_AT_MS) : null;
  try {
    while (Date.now() - t0 < REP_MS && !died && bot.health > 0 && (alive(a) || alive(b))) {
      // The nearer of the two that live: the defend reaction and fight_close go for the one at hand; the second measurement's
      // loop that kept to A fought A 8 off after its teleport while B struck the bot from behind (both arms).
      const near = [a, b].filter(alive).sort((p, q) => p.position.distanceTo(bot.entity.position) - q.position.distanceTo(bot.entity.position));
      const target = near[0] ?? a;
      const left = REP_MS - (Date.now() - t0);
      try {
        if (name === "defend") words.push((await fightEnderman(ctx, target.id, { timeoutMs: left })).text);
        else if (name === "close") words.push((await fightWithShield(ctx, target.id, chooseWeapon(bot), Math.min(10_000, left), { rimGuard: () => stepOutOfThePush(ctx) })).text);
        else throw new Error(`no case ${name}`);
      } catch (error) {
        if (stop.signal.aborted) break;
        words.push(`error ${String(error).slice(0, 120)}`);
        await sleep(200);
      }
    }
  } finally {
    clearTimeout(timer);
    if (freeTimer) clearTimeout(freeTimer);
    bot.removeListener("health", onHealth);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("neutral_swing" as never, onSwing as never);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("sound_effect", onSound);
    bot.clearControlStates();
    if (bot.usingHeldItem) bot.deactivateItem();
  }
  const seconds = sec();
  const cAngry = calm.some((m) => !!bot.entities[m.id] && endermanAngry(bot, bot.entities[m.id]));
  const out: Outcome = {
    case: name,
    arm,
    rep,
    offset,
    died,
    namedUp,
    namedDown,
    drops,
    dropsHeld,
    blocked,
    struck,
    struckHeld,
    struckC,
    killed: [a, b].filter((e) => !alive(e)).length,
    lowest: r1(lowest),
    end: r1(Math.max(0, bot.health)),
    curve: curve.join(" "),
    cAngry,
    nm1: neutralSwingReport(bot),
    guard: heldShieldReport(bot),
    words,
    seconds
  };
  log(line(out));
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await sleep(300);
  return out;
}

for (const name of CASES) {
  test(`28a ${name}: line against fix, ${REPS} reps an arm`, { timeout: 60 * 60_000 }, async (t) => {
    const outs: Outcome[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      // The arms' order turned every other rep.
      const arms = rep % 2 === 1 ? ARMS : [...ARMS].reverse();
      for (const arm of arms) {
        const o = await runRep(name, arm, rep);
        outs.push(o);
        console.log(line(o));
        t.diagnostic(line(o));
      }
    }
    for (const arm of ARMS) {
      const mine = outs.filter((o) => o.arm === arm);
      const sum = (f: (o: Outcome) => number): number => mine.reduce((n, o) => n + f(o), 0);
      const text = `SUMMARY ${name} ${arm}: ${mine.length} reps; died ${mine.filter((o) => o.died).length}; blows hurt ${sum((o) => o.drops)} (${sum((o) => o.dropsHeld)} before C went; named ${sum((o) => o.namedUp + o.namedDown)}: up ${sum((o) => o.namedUp)}, down ${sum((o) => o.namedDown)}), blocked ${sum((o) => o.blocked)}; lowest ${mine.map((o) => o.lowest).join("/")}, end ${mine.map((o) => o.end).join("/")}; struck ${sum((o) => o.struck)} (${sum((o) => o.struckHeld)} before C went, C ${sum((o) => o.struckC)}), killed ${sum((o) => o.killed)}; C angry ${mine.filter((o) => o.cAngry).length}; nm1 held ${sum((o) => Object.values(o.nm1.held).reduce((x, y) => x + y, 0))}, through ${sum((o) => o.nm1.through)}; guard blows held ${sum((o) => o.guard.blows)}`;
      console.log(text);
      t.diagnostic(text);
      log(text);
    }
    assert.ok(outs.length > 0);
    // nm1 holds in both arms: no blow through C.
    assert.equal(outs.reduce((n, o) => n + o.struckC, 0), 0, "a blow struck C through nm1");
  });
}
