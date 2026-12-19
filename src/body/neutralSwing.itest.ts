// Round nm1 on the server (docs/phases/nm1.md): no melee hit touches a mob to spare that is not its target, neither through the
// crosshair nor through the sword's sweep (neutralSwing.ts, the rule under vanilla.ts's bot.attack). Line (neutralSwingKnobs both
// off: main 69573e66's hits) against fix (both on), in the overworld sky arena at midnight, the z22a kit: a golden helmet, iron
// chestplate, leggings and boots, an iron sword, a shield in the off hand, two oak boats.
// Cases (NM1_CASES, default all):
//  - "trap": z22a 138.3 min, mc.pearlHunt's fight (endermen.ts huntEnderman, as the hunt calls it; its stop rule huntUnsafe): an
//    angry enderman caught in the trap's boat 2.5 off the bot (STAND_OFF), a calm piglin (golden sword, no zombification, its
//    walk's speed 0 so it stays where the run's stood: by the boat, 1.2 across) in the sword's sweep reach; fightTrapped strikes
//    with bot.attack, no check of its own.
//  - "trapZp": the same with a calm zombified piglin by the boat (z22a 139.6 min).
//  - "between": the coordinator's reading of z22a's place: a calm piglin sitting in a boat 2 off, between the bot and an angry
//    enderman against the boat's far side (3.1 off, in the defend reflex's reach); the reflexes on (defend: the shield fight,
//    strike).
//  - "zpBlaze": a calm zombified piglin 1.2 beside a still blaze (NoAI) 2.4 off: a caller's own bot.attack (a direct caller: the
//    trap's fight, the walls' window, the pillar, the creeper's), the sword on the ground, until the blaze is dead.
//  - "golem": an iron golem 1.9 beside a still zombie (NoAI) 2.0 off, in the Overworld; the same direct hits.
//  - "crosshair": a still zombie 2.8 off with a calm piglin half across the line 1.5 off (0.25 aside): the crosshair's first
//    entity; an iron axe (no sweep), the direct hits; "crosshairFull": the piglin straight on the line (nothing of the zombie free).
// Counted a rep: the mobs to spare hurt by the bot (the server's damage events) and angry at the server after (a piglin's
// angry_at memory, a neutral mob's anger_end_time past the game time), the target dead and when, the bot's hurts and those with
// the shield down, the time with the shield down while a hostile stood within 3 ("between"), the rule's counts
// (neutralSwingReport: as is, turned, off the ground, held by kind, the line's hits through and sweeps), and how the caller ended.
// Env: NM1_CASES, NM1_ARMS (default "line,fix"), NM1_REPS (default 1), NM1_MS (a rep's limit, default 40 s; "between":
// NM1_BETWEEN_MS, default 60 s), NM1_LOG (a log).
// Run: NM1_REPS=4 npm run test:file -- --keep src/body/neutralSwing.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { boatOf, boatsOut, huntEnderman, resetEndermanWatch } from "./endermen";
import { neutralSwingKnobs, neutralSwingReport, resetNeutralSwing, type NeutralSwingReport } from "./neutralSwing";
import { readyShield } from "./shield";
import { deathOf, trackDeaths } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

const ALL = ["trap", "trapZp", "between", "zpBlaze", "golem", "crosshair", "crosshairFull"];
const CASES = (process.env.NM1_CASES ?? ALL.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.NM1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.NM1_REPS ?? 1));
const CASE_MS = Number(process.env.NM1_MS ?? 40_000);
/** "between": the enderman's walk round the boat takes its time (the smoke run: 10.8 s once, not within 40 s once). */
const BETWEEN_MS = Number(process.env.NM1_BETWEEN_MS ?? 60_000);
const LOG = process.env.NM1_LOG ?? "";
const TAG = "nm1";
/** A bystander's walk at 0 from its summon on (the measured run's crosshairFull piglin walked 0.35 off the line before a later command). */
const STILL = 'attributes:[{id:"minecraft:movement_speed",base:0.0d}],';
/** The registry's damage types in id order (boatSweep16u.itest.ts's list). */
const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

const r1 = (v: number): number => Math.round(v * 10) / 10;
let arena: Arena;
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const knobsWere = { ...neutralSwingKnobs };

function setArm(arm: string): void {
  if (arm === "line") Object.assign(neutralSwingKnobs, { crosshair: false, sweep: false });
  else if (arm === "fix") Object.assign(neutralSwingKnobs, { crosshair: true, sweep: true });
  else throw new Error(`no arm ${arm} (line, fix)`);
}

before(async () => {
  arena = await openArena("Neutral_nm1");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  trackDeaths(arena.bot);
  if (LOG) {
    logFile = LOG;
    fs.writeFileSync(logFile, "");
  }
});

after(async () => {
  Object.assign(neutralSwingKnobs, knobsWere);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** z22a's kit (138.3 min): the golden helmet and iron, the iron sword in the hand (or an iron axe), the shield in the off hand. */
async function kit(hand = "iron_sword"): Promise<void> {
  const bot = arena.bot;
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd(`item replace entity {bot} hotbar.0 with minecraft:${hand}`);
  await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:oak_boat 2");
  await arena.cmd("item replace entity {bot} hotbar.2 with minecraft:cooked_beef 16");
  await arena.cmd("item replace entity {bot} hotbar.3 with minecraft:cobblestone 32");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.slots[36]?.name === hand, "the kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

const living = (name: string): Entity[] => Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === name && e.position && e.isValid !== false && (e as { health?: number }).health !== 0);

async function newOne(name: string, known: Set<number>, what: string): Promise<Entity> {
  let found: Entity | undefined;
  await eventually(() => (found = living(name).find((e) => !known.has(e.id))) !== undefined, what, 8000);
  return found!;
}

let botUuid = "";
/** The bot's UUID as the server writes it ("[I;a,b,c,d]", blanks dropped). */
async function uuidOfBot(): Promise<string> {
  if (!botUuid) botUuid = (/\[I;[^\]]*\]/.exec(await ow("data get entity {bot} UUID"))?.[0] ?? "").replace(/\s+/g, "");
  return botUuid;
}

/**
 * The server's anger of the mob tagged `tag` at the bot: a piglin's angry_at memory, a neutral mob's anger_end_time past the
 * game time with its angry_at the bot (a golem's anger at the zombie it struck is not the bot's doing; logged).
 */
async function angryAtServer(tag: string, kind: string): Promise<boolean | null> {
  const uuid = await uuidOfBot();
  if (kind === "piglin") {
    const text = await ow(`data get entity @e[tag=${tag},limit=1] Brain.memories`).catch(() => "");
    if (!/has the following entity data/.test(text)) return null;
    if (!/angry_at/.test(text)) return false;
    const atBot = !!uuid && text.replace(/\s+/g, "").includes(uuid);
    if (!atBot) log(`ANGRY_AT_OTHER ${kind}: ${text.slice(0, 300)}`);
    return atBot;
  }
  const now = Number(/(\d+)/.exec(await ow("time query gametime"))?.[1] ?? 0);
  const text = await ow(`data get entity @e[tag=${tag},limit=1] anger_end_time`).catch(() => "");
  const m = /data: (-?\d+)/.exec(text);
  if (!m) return /found no element|Found no elements/i.test(text) ? false : null;
  if (Number(m[1]) <= now) return false;
  const at = await ow(`data get entity @e[tag=${tag},limit=1] angry_at`).catch(() => "");
  const atBot = !!uuid && at.replace(/\s+/g, "").includes(uuid);
  if (!atBot) log(`ANGRY_AT_OTHER ${kind}: ${at.slice(0, 200)}`);
  return atBot;
}

interface Outcome {
  case: string;
  arm: string;
  rep: number;
  /** The mob to spare hurt by the bot (its damage events with the bot as their cause), and angry at the server after. */
  spareHurt: number;
  spareAngry: boolean | null;
  /** The target's damage events from the bot; dead, and when (s). */
  targetHits: number;
  killed: boolean;
  seconds: number;
  /** The bot's hurts, those with the shield down; the time with the shield down while a hostile stood within 3 (s). */
  hurts: number;
  hurtsDown: number;
  downNear: number;
  report: NeutralSwingReport;
  ended: string;
}

function line(o: Outcome): string {
  const r = o.report;
  const held = Object.entries(r.held).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${n}`).join(", ") || "none";
  return `MEASURE ${o.case} ${o.arm} rep ${o.rep}: spared mob hurt ${o.spareHurt}, angry ${o.spareAngry}; target ${o.killed ? `killed in ${o.seconds} s` : `alive after ${o.seconds} s`} (${o.targetHits} hits landed); bot hurt ${o.hurts} (${o.hurtsDown} shield down), shield down near ${o.downNear} s; rule: as is ${r.asIs}, turned ${r.reaimed}, off the ground ${r.offGround}, held ${held}, through ${r.through}, swept ${r.swept}; ended: ${o.ended}`;
}

/** Places and mobs of a case, relative to the arena's centre block (the bot's feet at origin + 0.5). */
async function runRep(name: string, arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await arena.reset();
  const axe = name.startsWith("crosshair");
  await kit(axe ? "iron_axe" : "iron_sword");
  await arena.cmd("time set 18000");
  await arena.cmd("weather clear");
  // The trap's book anew, listening for the boats' passengers before any is summoned (endermen.ts boatOf).
  resetEndermanWatch(bot);
  boatsOut(bot);
  setArm(arm);
  resetNeutralSwing(bot);
  const o = arena.origin;
  const cx = o.x + 0.5;
  const cz = o.z + 0.5;
  const y = o.y;
  const spareTag = `${TAG}n`;
  const targetTag = `${TAG}t`;
  let spareKind = "piglin";
  let target: Entity;
  let spare: Entity;
  const known = new Set(Object.keys(bot.entities).map(Number));
  // Where the bot stands: the trap's stand (2.5 off the boat), else the centre; facing +x.
  const stand = name === "trap" || name === "trapZp" ? { x: o.x + 1.0, z: cz } : { x: cx, z: cz };
  // Decimals written out: a whole number in a command is the block's middle (x.5).
  await ow(`tp {bot} ${stand.x.toFixed(3)} ${y} ${stand.z.toFixed(3)} -90 0`);
  await eventually(() => Math.abs(bot.entity.position.x - stand.x) < 0.2 && bot.entity.onGround, "the bot at its stand", 8000);
  const still = (tag: string): Promise<string> => ow(`attribute @e[tag=${tag},limit=1] minecraft:movement_speed base set 0`);
  if (name === "trap" || name === "trapZp") {
    // The trap's boat 2.5 off the stand with the enderman in it; the bystander by the boat, 1.2 across (within 3 of the bot).
    spareKind = name === "trap" ? "piglin" : "zombified_piglin";
    const boat = { x: stand.x + 2.5, z: cz };
    await ow(`summon minecraft:oak_boat ${boat.x} ${y} ${boat.z} {Tags:["${TAG}"],Passengers:[{id:"minecraft:enderman",PersistenceRequired:1b,Tags:["${TAG}","${targetTag}"]}]}`);
    target = await newOne("enderman", known, "the enderman in the boat");
    await eventually(() => boatOf(bot, target) !== null, "the enderman in the boat at the client (set_passengers)", 8000);
    const extra = spareKind === "piglin" ? "IsImmuneToZombification:1b," : "";
    await summonArmed(ow, `summon minecraft:${spareKind} ${boat.x} ${y} ${boat.z + 1.2} {PersistenceRequired:1b,${extra}${STILL}Tags:["${TAG}","${spareTag}"]}`, "golden_sword");
    spare = await newOne(spareKind, known, `the ${spareKind} by the boat`);
    await still(spareTag);
    // Angry at the bot, as z22a's (its blow at 138.28): hurt by the bot, by command (no teleport: a living source, and in a boat).
    await ow(`damage @e[tag=${targetTag},limit=1] 1 minecraft:player_attack by ${bot.username}`);
  } else if (name === "between") {
    // A calm piglin sitting in a boat 2 off, between the bot and an angry enderman 5 off that comes for it.
    await ow(`summon minecraft:oak_boat ${cx + 2} ${y} ${cz} {Tags:["${TAG}","${TAG}b"]}`);
    await summonArmed(ow, `summon minecraft:piglin ${cx + 2} ${y} ${cz + 1.2} {PersistenceRequired:1b,IsImmuneToZombification:1b,Tags:["${TAG}","${spareTag}"]}`, "golden_sword");
    spare = await newOne("piglin", known, "the piglin");
    await ow(`ride @e[tag=${spareTag},limit=1] mount @e[tag=${TAG}b,limit=1]`);
    await eventually(() => boatOf(bot, spare) !== null, "the piglin in the boat at the client (set_passengers)", 8000);
    // Against the boat's far side (its edge cx + 2.69, the enderman's box from cx + 2.8), 3.1 off: within the defend reflex's 3.5.
    // The measured run's walk round the boat from 5 off (pushed to 6.5 by the anger's blow) came within the anger's 20 to 39 s
    // in 2 of 9 reps, from 3.7 off in none (it pressed on the boat). The blow that angers it pushes nothing (knockback resistance
    // for that blow only).
    await ow(`summon minecraft:enderman ${cx + 3.1} ${y} ${cz} {PersistenceRequired:1b,Tags:["${TAG}","${targetTag}"]}`);
    target = await newOne("enderman", known, "the enderman");
    await ow(`attribute @e[tag=${targetTag},limit=1] minecraft:knockback_resistance base set 1`);
    await ow(`damage @e[tag=${targetTag},limit=1] 1 minecraft:player_attack by ${bot.username}`);
    await ow(`attribute @e[tag=${targetTag},limit=1] minecraft:knockback_resistance base set 0`);
  } else if (name === "zpBlaze") {
    spareKind = "zombified_piglin";
    await ow(`summon minecraft:blaze ${cx + 2.4} ${y} ${cz} {NoAI:1b,Silent:1b,PersistenceRequired:1b,Tags:["${TAG}","${targetTag}"]}`);
    target = await newOne("blaze", known, "the blaze");
    await summonArmed(ow, `summon minecraft:zombified_piglin ${cx + 2.4} ${y} ${cz + 1.2} {PersistenceRequired:1b,${STILL}Tags:["${TAG}","${spareTag}"]}`);
    spare = await newOne("zombified_piglin", known, "the zombified piglin");
    await still(spareTag);
  } else if (name === "golem") {
    spareKind = "iron_golem";
    await ow(`summon minecraft:zombie ${cx + 2.0} ${y} ${cz} {NoAI:1b,Silent:1b,PersistenceRequired:1b,Tags:["${TAG}","${targetTag}"]}`);
    target = await newOne("zombie", known, "the zombie");
    await ow(`summon minecraft:iron_golem ${cx + 2.0} ${y} ${cz + 1.9} {PersistenceRequired:1b,${STILL}Tags:["${TAG}","${spareTag}"]}`);
    spare = await newOne("iron_golem", known, "the iron golem");
    await still(spareTag);
  } else if (name === "crosshair" || name === "crosshairFull") {
    await ow(`summon minecraft:zombie ${cx + 2.8} ${y} ${cz} {NoAI:1b,Silent:1b,PersistenceRequired:1b,Tags:["${TAG}","${targetTag}"]}`);
    target = await newOne("zombie", known, "the zombie");
    await summonArmed(ow, `summon minecraft:piglin ${cx + 1.5} ${y} ${cz + (name === "crosshair" ? 0.25 : 0)} {PersistenceRequired:1b,IsImmuneToZombification:1b,${STILL}Tags:["${TAG}","${spareTag}"]}`, "golden_sword");
    spare = await newOne("piglin", known, "the piglin on the line");
    await still(spareTag);
  } else throw new Error(`no case ${name}`);
  await sleep(1200);

  const t0 = Date.now();
  const sec = (): number => r1((Date.now() - t0) / 1000);
  let spareHurt = 0;
  let targetHits = 0;
  let hurts = 0;
  let hurtsDown = 0;
  let downNear = 0;
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const byBot = (p.sourceCauseId ?? 0) - 1 === bot.entity.id;
    if (p.entityId === spare.id && byBot) {
      spareHurt += 1;
      log(`${sec()} SPARE_HURT ${spareKind} ${type} at ${spare.position.toString()} bot ${bot.entity.position.toString()} ground ${bot.entity.onGround}`);
    } else if (p.entityId === target.id && byBot) {
      targetHits += 1;
      log(`${sec()} TARGET_HIT ${type} ground ${bot.entity.onGround} vy ${r1(bot.entity.velocity.y)}`);
    } else if (p.entityId === bot.entity.id) {
      hurts += 1;
      if (!bot.usingHeldItem) hurtsDown += 1;
      const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
      log(`${sec()} HURT ${type} by ${cause?.name ?? "-"} shield ${bot.usingHeldItem ? "up" : "down"} h ${r1(bot.health)}`);
    }
  };
  const onTick = (): void => {
    if (name !== "between") return;
    const e = bot.entities[target.id];
    if (e?.position && e.position.distanceTo(bot.entity.position) <= 3 && !bot.usingHeldItem) downNear += 0.05;
  };
  const onSwing = (text: unknown): void => log(`${sec()} NEUTRAL_SWING ${String(text)}`);
  const onReaction = (d: { name: string; why?: string; outcome?: string }): void => log(`${sec()} REACTION ${d.name}: ${d.why ?? d.outcome ?? ""}`);
  bot._client.on("damage_event", onDamage);
  bot.on("physicsTick", onTick);
  bot.on("neutral_swing" as never, onSwing as never);
  bot.on("reaction_start" as never, onReaction as never);
  bot.on("reaction_end" as never, onReaction as never);
  log(`==== ${name} rep ${rep} arm ${arm} knobs ${JSON.stringify(neutralSwingKnobs)}; target ${target.name} #${target.id} at ${target.position.toString()}, spared ${spare.name} #${spare.id} at ${spare.position.toString()}, bot ${bot.entity.position.toString()}`);
  const dead = (): boolean => !!deathOf(bot, target.id) || !bot.entities[target.id];
  let ended = "time";
  let killedAt = 0;
  try {
    if (name === "trap" || name === "trapZp") {
      // mc.pearlHunt's fight at the enderman the watcher chose (the hunt's call), under its own stop rule.
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort("the rep's limit"), CASE_MS);
      try {
        ended = await huntEnderman(arena.body.context(stop.signal), { target: target.id, distance: target.position.distanceTo(bot.entity.position), cut: false });
      } catch (error) {
        ended = `error ${String(error).slice(0, 120)}`;
      } finally {
        clearTimeout(timer);
      }
      if (dead()) killedAt = deathOf(bot, target.id)?.t ?? Date.now();
    } else if (name === "between") {
      arena.body.reflexes.start();
      while (Date.now() - t0 < BETWEEN_MS && !dead() && bot.health > 0) await sleep(100);
      if (dead()) killedAt = deathOf(bot, target.id)?.t ?? Date.now();
      await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 15000).catch(() => undefined);
      ended = dead() ? "the enderman dead" : bot.health <= 0 ? "the bot dead" : "time";
    } else {
      // A direct caller: looks at the target's middle, bot.attack, again after the weapon's charge (the sword 0.65 s, the axe 1.15 s).
      const every = axe ? 1150 : 650;
      const limit = Math.min(CASE_MS, 15_000);
      let calls = 0;
      while (Date.now() - t0 < limit && !dead()) {
        const e = bot.entities[target.id];
        if (!e) break;
        await bot.lookAt(e.position.offset(0, (e.height ?? 1.8) / 2, 0), true);
        try {
          bot.attack(e);
          calls += 1;
        } catch (error) {
          log(`${sec()} REFUSED ${String(error).slice(0, 100)}`);
        }
        await sleep(every);
      }
      await sleep(400);
      if (dead()) killedAt = deathOf(bot, target.id)?.t ?? Date.now();
      ended = `${calls} calls of bot.attack; ${dead() ? "the target dead" : "the caller's limit"}`;
    }
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("neutral_swing" as never, onSwing as never);
    bot.removeListener("reaction_start" as never, onReaction as never);
    bot.removeListener("reaction_end" as never, onReaction as never);
    bot.clearControlStates();
  }
  await sleep(500);
  const spareAngry = await angryAtServer(spareTag, spareKind);
  const out: Outcome = {
    case: name,
    arm,
    rep,
    spareHurt,
    spareAngry,
    targetHits,
    killed: killedAt > 0,
    seconds: killedAt > 0 ? r1((killedAt - t0) / 1000) : sec(),
    hurts,
    hurtsDown,
    downNear: r1(downNear),
    report: neutralSwingReport(bot),
    ended: ended.slice(0, 220)
  };
  log(line(out));
  return out;
}

for (const name of CASES) {
  test(`nm1 ${name}: line against fix, ${REPS} reps an arm`, { timeout: 60 * 60_000 }, async (t) => {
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
      const kills = mine.filter((o) => o.killed);
      const text = `SUMMARY ${name} ${arm}: ${mine.length} reps; spared mob hurt in ${mine.filter((o) => o.spareHurt > 0).length} (angry ${mine.filter((o) => o.spareAngry).length}); target killed ${kills.length} (mean ${kills.length ? r1(kills.reduce((n, o) => n + o.seconds, 0) / kills.length) : "-"} s); bot hurt ${sum((o) => o.hurts)} (${sum((o) => o.hurtsDown)} shield down), shield down near ${r1(sum((o) => o.downNear))} s; turned ${sum((o) => o.report.reaimed)}, off the ground ${sum((o) => o.report.offGround)}, held ${sum((o) => Object.values(o.report.held).reduce((a, b) => a + b, 0))}, through ${sum((o) => o.report.through)}, swept ${sum((o) => o.report.swept)}`;
      console.log(text);
      t.diagnostic(text);
      log(text);
    }
    assert.ok(outs.length > 0);
  });
}
