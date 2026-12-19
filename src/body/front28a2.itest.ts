// Round 28a2 on the server (docs/phases/28a2.md): a blow lands on the first entity the crosshair meets (neutralSwing.ts), line
// (FRONT28A2 and ANGER28A2 off: 33c2f132) against fix. The owner's word (2026-12-12): a blow never hits a mob behind the one in
// front, but the one in front, as a real player's, unless the one in front is peaceful.
//
// The place: the overworld sky arena at midnight, weather clear, easy, no mob spawns; the bot in 28a's niche of barrier blocks
// (behind and beside it), facing +x. Cases (FRONT28A2_CASES, default "ender,skeleton"):
//  - "ender": z28e's case (snap-c8d85c7e, 227.6 to 227.8 min): an enderman C angry at the bot 0.65 in front, the enderman A angry
//    at the bot 1.3 in front behind it (both still: walk 0, Slowness X, knockback resistance 1; made angry by a blow of 1 named
//    the bot's). z28e's kit, food 16. endermanFight.ts fightEnderman at A, as the defend reaction calls it, again until the rep's
//    time is up. The line: C an enderman to spare as a bystander, every blow at A held (28a's guard keeps the shield up); the fix:
//    C hostile to the bot takes the blows.
//  - "skeleton": a zombie 1.3 in front, a skeleton (its bow: testing/spawnHand.ts summonArmed) 2.6 in front behind it, both
//    with no AI; the bot with a diamond axe (no sweep) looks at the skeleton's middle and strikes at it every 1.1 s, 8 blows or
//    until it is dead. The line: the packet names the skeleton through the zombie; the fix: the zombie.
// Counted a rep: the blows that hurt (damage_event caused by the bot) at each mob, and those at the one behind while the one in
// front lived: alone (a blow at it), or within 100 ms of one at the one in front (the sword's sweep from the blow at the one in
// front: the game's, on a mob hostile to the bot, which nm1 leaves to it); nm1's counts (neutralSwingReport: held, onto); 28a's guard (heldShieldReport); the longest stretch the fight went
// with no blow landing; the bot's hurt and death; the fights' words.
// Env: FRONT28A2_CASES, FRONT28A2_ARMS (default "line,fix"), FRONT28A2_REPS (default 4), FRONT28A2_MS (the ender case's rep,
// default 16 s), FRONT28A2_LOG.
// Run: npm run test:file -- --keep src/body/front28a2.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { fightEnderman } from "./endermanFight";
import { angerReadKnobs, endermanAngry } from "./gaze";
import { heldShieldReport, resetHeldShield, type HeldShieldReport } from "./heldShield";
import { frontBlowKnobs, neutralSwingReport, resetNeutralSwing, type NeutralSwingReport } from "./neutralSwing";
import { readyShield } from "./shield";
import { deathOf, trackDeaths } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

const ALL = ["ender", "skeleton"];
const CASES = (process.env.FRONT28A2_CASES ?? ALL.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.FRONT28A2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.FRONT28A2_REPS ?? 4));
const REP_MS = Number(process.env.FRONT28A2_MS ?? 16_000);
const LOG = process.env.FRONT28A2_LOG ?? "";
const TAG = "f28";
const STILL = 'attributes:[{id:"minecraft:movement_speed",base:0.0d},{id:"minecraft:knockback_resistance",base:1.0d}]';
const FOOD = 16;

const r1 = (v: number): number => Math.round(v * 10) / 10;
let arena: Arena;
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const knobsWere = { anger: angerReadKnobs.bot, front: frontBlowKnobs.on };

function setArm(arm: string): void {
  if (arm === "line") angerReadKnobs.bot = frontBlowKnobs.on = false;
  else if (arm === "fix") angerReadKnobs.bot = frontBlowKnobs.on = true;
  else throw new Error(`no arm ${arm} (line, fix)`);
}

before(async () => {
  arena = await openArena("Front_28a2");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  trackDeaths(arena.bot);
  if (LOG) {
    logFile = LOG;
    fs.writeFileSync(logFile, "");
  }
});

after(async () => {
  angerReadKnobs.bot = knobsWere.anger;
  frontBlowKnobs.on = knobsWere.front;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function kit(weapon: string): Promise<void> {
  const bot = arena.bot;
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "diamond_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd(`item replace entity {bot} hotbar.0 with minecraft:${weapon}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[8]?.name === "diamond_boots" && bot.inventory.slots[36]?.name === weapon, "the kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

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
  died: boolean;
  /** Blows that hurt the one in front, the one behind, and the one behind while the one in front lived (a blow at it; a sweep). */
  front: number;
  behind: number;
  behindThrough: number;
  behindSwept: number;
  frontKilled: boolean;
  behindKilled: boolean;
  /** The longest stretch with no blow landing (s), from the first blow asked. */
  gap: number;
  hurt: number;
  nm1: NeutralSwingReport;
  guard: HeldShieldReport;
  words: string[];
  seconds: number;
}

function line(o: Outcome): string {
  const held = Object.entries(o.nm1.held).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${n}`).join(", ") || "none";
  return `MEASURE ${o.case} ${o.arm} rep ${o.rep}: ${o.died ? "DIED" : "alive"} after ${o.seconds} s; blows at the one in front ${o.front}${o.frontKilled ? " (killed)" : ""}, at the one behind ${o.behind}${o.behindKilled ? " (killed)" : ""} (${o.behindThrough} while the one in front lived, ${o.behindSwept} more swept by a blow at it); longest stretch with no blow ${o.gap} s; bot hurt ${o.hurt}; nm1 held ${held}, onto ${o.nm1.onto}, through ${o.nm1.through}; guard blows held ${o.guard.blows}, spells ${o.guard.spells}; words: ${o.words.join(" | ").slice(0, 300)}`;
}

async function runRep(name: string, arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await arena.reset();
  await kit(name === "skeleton" ? "diamond_axe" : "diamond_sword");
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
  // 28a's niche: barrier behind the bot's cell 3 high and beside it 2 high; open to +x.
  await ow(`fill ${o.x - 1} ${y} ${o.z - 1} ${o.x - 1} ${y + 2} ${o.z + 1} minecraft:barrier`);
  await ow(`fill ${o.x} ${y} ${o.z - 1} ${o.x} ${y + 1} ${o.z - 1} minecraft:barrier`);
  await ow(`fill ${o.x} ${y} ${o.z + 1} ${o.x} ${y + 1} ${o.z + 1} minecraft:barrier`);
  await ow(`fill ${o.x} ${y + 2} ${o.z - 1} ${o.x} ${y + 2} ${o.z + 1} minecraft:air`);
  await ow(`tp {bot} ${cx.toFixed(3)} ${y} ${cz.toFixed(3)} -90 0`);
  await eventually(() => Math.abs(bot.entity.position.x - cx) < 0.2 && Math.abs(bot.entity.position.z - cz) < 0.2 && bot.entity.onGround, "the bot in its niche", 8000);
  const known = new Set(Object.keys(bot.entities).map(Number));
  const at = (dx: number): string => `${(cx + dx).toFixed(3)} ${y} ${cz.toFixed(3)}`;
  let front: Entity;
  let behind: Entity;
  if (name === "ender") {
    await ow(`summon minecraft:enderman ${at(0.65)} {PersistenceRequired:1b,${STILL},Tags:["${TAG}","${TAG}c"]}`);
    front = await newOne("enderman", known, "the enderman C", new Vec3(cx + 0.65, y, cz));
    await ow(`summon minecraft:enderman ${at(1.3)} {PersistenceRequired:1b,${STILL},Tags:["${TAG}","${TAG}a"]}`);
    behind = await newOne("enderman", known, "the enderman A", new Vec3(cx + 1.3, y, cz));
    for (const tag of ["c", "a"]) {
      await ow(`attribute @e[tag=${TAG}${tag},limit=1] minecraft:movement_speed base set 0`);
      await ow(`attribute @e[tag=${TAG}${tag},limit=1] minecraft:knockback_resistance base set 1`);
      await ow(`effect give @e[tag=${TAG}${tag},limit=1] minecraft:slowness infinite 9 true`);
    }
    await sleep(500);
    await ow(`damage @e[tag=${TAG}a,limit=1] 1 minecraft:player_attack by ${bot.username}`);
    await ow(`damage @e[tag=${TAG}c,limit=1] 1 minecraft:player_attack by ${bot.username}`);
    await eventually(() => endermanAngry(bot, front) && endermanAngry(bot, behind), "C and A angry (the game's flag)", 5000).catch(() => log("C or A not read angry"));
  } else if (name === "skeleton") {
    await ow(`summon minecraft:zombie ${at(1.3)} {NoAI:1b,PersistenceRequired:1b,IsBaby:0b,Tags:["${TAG}","${TAG}z"]}`);
    front = await newOne("zombie", known, "the zombie", new Vec3(cx + 1.3, y, cz));
    await summonArmed((c) => ow(c), `summon minecraft:skeleton ${at(2.6)} {NoAI:1b,PersistenceRequired:1b,Tags:["${TAG}","${TAG}s"]}`);
    behind = await newOne("skeleton", known, "the skeleton", new Vec3(cx + 2.6, y, cz));
    await sleep(300);
  } else throw new Error(`no case ${name}`);

  const t0 = Date.now();
  const sec = (): number => r1((Date.now() - t0) / 1000);
  let nFront = 0;
  let nBehind = 0;
  let through = 0;
  let swept = 0;
  let lastFront = 0;
  let pendingBehind: NodeJS.Timeout | null = null;
  let hurt = 0;
  let was = bot.health;
  let died = false;
  let lastLanded = 0;
  let firstAsked = 0;
  let gap = 0;
  const alive = (e: Entity): boolean => !deathOf(bot, e.id) && !!bot.entities[e.id] && (bot.entities[e.id] as { health?: number }).health !== 0;
  const onDamage = (p: { entityId: number; sourceCauseId?: number }): void => {
    if ((p.sourceCauseId ?? 0) - 1 !== bot.entity.id) {
      if (p.entityId === bot.entity.id) log(`${sec()} BLOW at the bot by #${(p.sourceCauseId ?? 0) - 1} shield ${bot.usingHeldItem ? "up" : "down"}`);
      return;
    }
    const now = Date.now();
    if (p.entityId === front.id) {
      nFront += 1;
      lastFront = now;
      // The one behind hurt just before in the same tick: the sweep of this blow.
      if (pendingBehind) {
        clearTimeout(pendingBehind);
        pendingBehind = null;
        through -= 1;
        swept += 1;
        log(`${sec()} (the last at the one behind: this blow's sweep)`);
      }
    } else if (p.entityId === behind.id) {
      nBehind += 1;
      if (now - lastFront <= 100) swept += 1;
      else if (alive(front)) {
        through += 1;
        pendingBehind = setTimeout(() => (pendingBehind = null), 100);
      }
    } else return;
    if (firstAsked) gap = Math.max(gap, (now - Math.max(lastLanded, firstAsked)) / 1000);
    lastLanded = now;
    log(`${sec()} STRUCK ${p.entityId === front.id ? "front" : "behind"}${p.entityId === behind.id && alive(front) ? " (through the one in front)" : ""}`);
  };
  const onHealth = (): void => {
    if (bot.health <= was - 1) hurt += 1;
    was = bot.health;
    if (bot.health <= 0) died = true;
  };
  const onSwing = (text: unknown): void => log(`${sec()} NEUTRAL_SWING ${String(text)}`);
  bot.on("health", onHealth);
  bot.on("neutral_swing" as never, onSwing as never);
  bot._client.on("damage_event", onDamage);
  log(`==== ${name} rep ${rep} arm ${arm} front ${frontBlowKnobs.on} anger ${angerReadKnobs.bot}; front #${front.id} ${front.name} at ${front.position.toString()}, behind #${behind.id} ${behind.name} at ${behind.position.toString()}`);
  const words: string[] = [];
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort("the rep's limit"), name === "ender" ? REP_MS : 20_000);
  const ctx = arena.body.context(stop.signal);
  try {
    if (name === "ender") {
      firstAsked = Date.now();
      while (!stop.signal.aborted && !died && bot.health > 0 && alive(behind)) {
        try {
          words.push((await fightEnderman(ctx, behind.id, { timeoutMs: REP_MS - (Date.now() - t0) })).text);
        } catch (error) {
          if (stop.signal.aborted) break;
          words.push(`error ${String(error).slice(0, 120)}`);
          await sleep(200);
        }
      }
    } else {
      for (let i = 0; i < 8 && alive(behind) && !stop.signal.aborted; i++) {
        await bot.lookAt(behind.position.offset(0, 1, 0), true);
        if (!firstAsked) firstAsked = Date.now();
        bot.attack(behind);
        await sleep(1100);
      }
      words.push(`${nFront + nBehind} blows landed`);
    }
  } finally {
    clearTimeout(timer);
    bot.removeListener("health", onHealth);
    bot.removeListener("neutral_swing" as never, onSwing as never);
    bot._client.removeListener("damage_event", onDamage);
    bot.clearControlStates();
    if (bot.usingHeldItem) bot.deactivateItem();
  }
  if (firstAsked) gap = Math.max(gap, (Date.now() - Math.max(lastLanded, firstAsked)) / 1000);
  if (pendingBehind) clearTimeout(pendingBehind);
  const out: Outcome = { case: name, arm, rep, died, front: nFront, behind: nBehind, behindThrough: through, behindSwept: swept, frontKilled: !alive(front), behindKilled: !alive(behind), gap: r1(gap), hurt, nm1: neutralSwingReport(bot), guard: heldShieldReport(bot), words, seconds: sec() };
  log(line(out));
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await sleep(300);
  return out;
}

for (const name of CASES) {
  test(`28a2 ${name}: line against fix, ${REPS} reps an arm`, { timeout: 60 * 60_000 }, async (t) => {
    const outs: Outcome[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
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
      const text = `SUMMARY ${name} ${arm}: ${mine.length} reps; died ${mine.filter((o) => o.died).length}; blows at the one in front ${sum((o) => o.front)} (killed ${mine.filter((o) => o.frontKilled).length}), at the one behind ${sum((o) => o.behind)} (killed ${mine.filter((o) => o.behindKilled).length}; ${sum((o) => o.behindThrough)} while the one in front lived, ${sum((o) => o.behindSwept)} swept by a blow at it); longest stretch with no blow ${mine.map((o) => o.gap).join("/")} s; bot hurt ${sum((o) => o.hurt)}; nm1 held ${sum((o) => Object.values(o.nm1.held).reduce((x, y) => x + y, 0))}, onto ${sum((o) => o.nm1.onto)}; guard blows held ${sum((o) => o.guard.blows)}`;
      console.log(text);
      t.diagnostic(text);
      log(text);
    }
    assert.ok(outs.length > 0);
    // The fix never strikes the one behind while the one in front lives.
    assert.equal(outs.filter((o) => o.arm === "fix").reduce((n, o) => n + o.behindThrough, 0), 0, "the fix struck the one behind through the one in front");
  });
}
