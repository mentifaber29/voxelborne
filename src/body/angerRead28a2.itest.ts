// Round 28a2 on the server (docs/phases/28a2.md): the shared read of an enderman angry at the bot (gaze.ts angryAtBot), line
// (ANGER28A2 and FRONT28A2 off: 33c2f132, each place's read of the game's flag, or the flag or provoked) against fix. The owner's
// word (2026-12-12): an enderman angry at something else, the dragon behind the bot in the End, one running at the bot for it,
// is not angry at the bot; only a blow or a stare makes one so.
//
// The place: the overworld sky arena at midnight (no daylight teleport), weather clear, easy, no mob spawns; z28e's kit (a golden
// helmet, iron chestplate and leggings, diamond boots, a diamond sword, the shield in the off hand), the open profile. Cases
// (ANGER28A2_CASES, default "endermite,dragon,stare"):
//  - "endermite": two endermen E1 and E2 7 in front of the bot, 3 to either side, their walk's speed 0 (Slowness X, knockback
//    resistance 1), each with an endermite 1.2 beyond it (no AI, Resistance V: it lives; the enderman's third target goal takes
//    it). Never struck nor stared at by the bot (the gaze guard). The reflexes on for the rep's time.
//  - "dragon": the End's case in the overworld: an ender dragon with no AI (Resistance V) 10 behind the bot, two endermen 9 and 10
//    in front, 1.5 to either side, free to walk, each hurt by the dragon (a blow of 1, mob_attack by the dragon: the hurt-by goal
//    takes the dragon, as its wings and head do in the End); they run at the dragon, past the bot. The reflexes on.
//  In both, a calm enderman H with no AI 8 behind the bot and 6 aside: the pearl hunt's quarry, its stop read for it (endermen.ts
//  angryOther: "another enderman angry N blocks away").
//  - "stare": one enderman 8 in front, still; the bot stares at its eyes on purpose (gaze.ts stareOnPurpose) until its flags rise,
//    then looks away. The reflexes off: the reads alone (both arms must read it angry).
// Counted a rep, each enderman: the ticks with the game's flag (creepy) and with stared_at, the ticks the arm's body read angry at
// the bot (gaze.ts angryForBody with the arm's knob) before any blow of the bot's at it, the observation's kinds, the nearest it
// came, the ticks the hunt's choice read it not calm (endermen.ts endermenInSight); the group's count (endermanGroup.ts
// angryEndermenKnown) at most; the ticks the hunt's stop for another angry enderman held for H; the reactions started; the blows the bot struck at them
// (damage_event caused by the bot); its anger at the end by the world (RCON `data get entity ... angry_at` against the bot's and
// the dragon's or endermite's UUID).
// Env: ANGER28A2_CASES, ANGER28A2_ARMS (default "line,fix"), ANGER28A2_REPS (default 4), ANGER28A2_MS (a rep, default 16 s),
// ANGER28A2_LOG (a log, a line every 4 ticks).
// Run: npm run test:file -- --keep src/body/angerRead28a2.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { angryEndermenKnown } from "./endermanGroup";
import { angryOther, endermenInSight } from "./endermen";
import { ENDERMAN_EYE_HEIGHT, angerReadKnobs, angryAtBot, angryForBody, endermanAngry, endermanStaredAt, stareOnPurpose, stareOver } from "./gaze";
import { frontBlowKnobs } from "./neutralSwing";
import { describeEntity } from "./observe";
import { readyShield } from "./shield";
import { isProvoked, trackDeaths } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ALL = ["endermite", "dragon", "stare"];
const CASES = (process.env.ANGER28A2_CASES ?? ALL.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.ANGER28A2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.ANGER28A2_REPS ?? 4));
const REP_MS = Number(process.env.ANGER28A2_MS ?? 16_000);
const LOG = process.env.ANGER28A2_LOG ?? "";
const TAG = "a28";
const STILL = 'attributes:[{id:"minecraft:movement_speed",base:0.0d},{id:"minecraft:knockback_resistance",base:1.0d}]';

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
  arena = await openArena("Anger_28a2");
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

async function kit(): Promise<void> {
  const bot = arena.bot;
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "diamond_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:diamond_sword");
  await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:cooked_beef 16");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[8]?.name === "diamond_boots" && bot.inventory.slots[36]?.name === "diamond_sword", "the kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

const living = (name: string): Entity[] => Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === name && e.position && e.isValid !== false && (e as { health?: number }).health !== 0);

async function newOne(name: string, known: Set<number>, what: string, where: Vec3, within = 0.8): Promise<Entity> {
  let found: Entity | undefined;
  await eventually(() => (found = living(name).find((e) => !known.has(e.id) && e.position.distanceTo(where) < within)) !== undefined, what, 8000);
  known.add(found!.id);
  return found!;
}

/** An entity's UUID as the four ints the game writes, from `data get entity <sel> <path>`; null when none. */
async function uuidAt(selector: string, path: string): Promise<string | null> {
  const out = await ow(`data get entity ${selector} ${path}`).catch(() => "");
  const m = /\[I;\s*(-?\d+),\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\]/.exec(out);
  return m ? `${m[1]},${m[2]},${m[3]},${m[4]}` : null;
}

interface PerEnderman {
  tag: string;
  creepy: number;
  stared: number;
  /** Ticks the arm's body read it angry at the bot before the bot's first blow at it. */
  readAngry: number;
  /** Ticks the fix's read (angryAtBot) said so, in any arm, before a blow. */
  fixRead: number;
  /** Ticks the line's read (the flag, or provoked) said so, in any arm, before a blow. */
  lineRead: number;
  /** Ticks the hunt's choice (endermenInSight) read it not calm, before a blow. */
  notCalm: number;
  kinds: Record<string, number>;
  nearest: number;
  struck: number;
  /** The world's word at the end: "bot", "other" (its target's), "none". */
  angryAt: string;
}

interface Outcome {
  case: string;
  arm: string;
  rep: number;
  ticks: number;
  group: number;
  /** Ticks the hunt's stop for another angry enderman held for the calm quarry H. */
  huntStop: number;
  reactions: string[];
  ems: PerEnderman[];
  hurt: number;
  seconds: number;
}

function line(o: Outcome): string {
  const ems = o.ems.map((e) => `${e.tag}: creepy ${e.creepy}, stared ${e.stared}, read angry ${e.readAngry} (fix read ${e.fixRead}, line read ${e.lineRead}), not calm to the hunt ${e.notCalm}, kinds ${Object.entries(e.kinds).map(([k, n]) => `${k} ${n}`).join("/")}, nearest ${e.nearest}, struck ${e.struck}, world: angry at ${e.angryAt}`).join("; ");
  return `MEASURE ${o.case} ${o.arm} rep ${o.rep}: ${o.ticks} ticks in ${o.seconds} s; group count at most ${o.group}; hunt stopped for H ${o.huntStop} ticks; reactions ${o.reactions.length ? o.reactions.join(" | ").slice(0, 300) : "none"}; bot hurt ${o.hurt}; ${ems}`;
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
  setArm(arm);
  const o = arena.origin;
  const cx = o.x + 0.5;
  const cz = o.z + 0.5;
  const y = o.y;
  await ow(`tp {bot} ${cx.toFixed(3)} ${y} ${cz.toFixed(3)} -90 0`);
  await eventually(() => Math.abs(bot.entity.position.x - cx) < 0.3 && Math.abs(bot.entity.position.z - cz) < 0.3 && bot.entity.onGround, "the bot in place", 8000);
  const known = new Set(Object.keys(bot.entities).map(Number));
  const at = (dx: number, dz: number): string => `${(cx + dx).toFixed(3)} ${y} ${(cz + dz).toFixed(3)}`;
  const ems: Array<{ tag: string; e: Entity; other: string | null }> = [];
  const others: string[] = [];
  let quarry: Entity | null = null;
  if (name !== "stare") {
    await ow(`summon minecraft:enderman ${at(-8, 6)} {NoAI:1b,PersistenceRequired:1b,Tags:["${TAG}","${TAG}h"]}`);
    quarry = await newOne("enderman", known, "the calm enderman H", new Vec3(cx - 8, y, cz + 6));
  }
  if (name === "endermite") {
    for (const [tag, dz] of [["1", 3], ["2", -3]] as const) {
      await ow(`summon minecraft:enderman ${at(7, dz)} {PersistenceRequired:1b,${STILL},Tags:["${TAG}","${TAG}e${tag}"]}`);
      const e = await newOne("enderman", known, `the enderman E${tag}`, new Vec3(cx + 7, y, cz + dz));
      await ow(`summon minecraft:endermite ${at(8.2, dz)} {NoAI:1b,PersistenceRequired:1b,Tags:["${TAG}","${TAG}m${tag}"]}`);
      await ow(`effect give @e[tag=${TAG}m${tag},limit=1] minecraft:resistance infinite 4 true`);
      ems.push({ tag: `E${tag}`, e, other: `@e[tag=${TAG}m${tag},limit=1]` });
      others.push(`@e[tag=${TAG}m${tag},limit=1]`);
    }
    for (const x of ems) {
      await ow(`attribute @e[tag=${TAG}e${x.tag.slice(1)},limit=1] minecraft:movement_speed base set 0`);
      await ow(`effect give @e[tag=${TAG}e${x.tag.slice(1)},limit=1] minecraft:slowness infinite 9 true`);
    }
    await eventually(() => ems.every((x) => endermanAngry(bot, bot.entities[x.e.id] ?? x.e)), "both endermen at their endermites (the flag)", 8000).catch(() => log("not both at their endermites"));
  } else if (name === "dragon") {
    await ow(`summon minecraft:ender_dragon ${at(-10, 0)} {NoAI:1b,PersistenceRequired:1b,Tags:["${TAG}","${TAG}d"]}`);
    await ow(`effect give @e[tag=${TAG}d,limit=1] minecraft:resistance infinite 4 true`);
    for (const [tag, dx, dz] of [["1", 9, 1.5], ["2", 10, -1.5]] as const) {
      await ow(`summon minecraft:enderman ${at(dx, dz)} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}e${tag}"]}`);
      const e = await newOne("enderman", known, `the enderman E${tag}`, new Vec3(cx + dx, y, cz + dz));
      ems.push({ tag: `E${tag}`, e, other: `@e[tag=${TAG}d,limit=1]` });
    }
    await sleep(300);
    for (const x of ems) await ow(`damage @e[tag=${TAG}e${x.tag.slice(1)},limit=1] 1 minecraft:mob_attack by @e[tag=${TAG}d,limit=1]`);
    await eventually(() => ems.every((x) => endermanAngry(bot, bot.entities[x.e.id] ?? x.e)), "both endermen at the dragon (the flag)", 5000).catch(() => log("not both at the dragon"));
  } else if (name === "stare") {
    await ow(`summon minecraft:enderman ${at(8, 0)} {PersistenceRequired:1b,${STILL},Tags:["${TAG}","${TAG}e1"]}`);
    const e = await newOne("enderman", known, "the enderman E1", new Vec3(cx + 8, y, cz));
    await ow(`attribute @e[tag=${TAG}e1,limit=1] minecraft:movement_speed base set 0`);
    await ow(`effect give @e[tag=${TAG}e1,limit=1] minecraft:slowness infinite 9 true`);
    ems.push({ tag: "E1", e, other: null });
  } else throw new Error(`no case ${name}`);

  const t0 = Date.now();
  const sec = (): number => r1((Date.now() - t0) / 1000);
  const per = new Map<number, PerEnderman>(ems.map((x) => [x.e.id, { tag: x.tag, creepy: 0, stared: 0, readAngry: 0, fixRead: 0, lineRead: 0, notCalm: 0, kinds: {}, nearest: 99, struck: 0, angryAt: "none" }]));
  const struckAt = new Set<number>();
  const reactions: string[] = [];
  let ticks = 0;
  let group = 0;
  let huntStop = 0;
  let hurt = 0;
  let was = bot.health;
  const onTick = (): void => {
    ticks += 1;
    const me = bot.entity?.position;
    if (!me) return;
    const sight = endermenInSight(bot, 64);
    for (const x of ems) {
      const e = bot.entities[x.e.id];
      const p = per.get(x.e.id)!;
      if (!e?.position) continue;
      if (!struckAt.has(e.id) && sight.some((s) => s.id === e.id && !s.calm)) p.notCalm += 1;
      p.nearest = Math.min(p.nearest, r1(e.position.distanceTo(me)));
      if (endermanAngry(bot, e)) p.creepy += 1;
      if (endermanStaredAt(bot, e)) p.stared += 1;
      const kind = describeEntity(bot, e).kind;
      p.kinds[kind] = (p.kinds[kind] ?? 0) + 1;
      if (!struckAt.has(e.id)) {
        if (angryForBody(bot, e)) p.readAngry += 1;
        if (angryAtBot(bot, e)) p.fixRead += 1;
        if (endermanAngry(bot, e) || isProvoked(bot, e)) p.lineRead += 1;
      }
    }
    group = Math.max(group, angryEndermenKnown(bot, 32).length);
    if (quarry && bot.entities[quarry.id] && angryOther(bot, quarry.id)) huntStop += 1;
    if (logFile && ticks % 4 === 0) log(`${sec()} T ${arena.body.reflexes.reacting ?? "-"} h ${r1(bot.health)} | ${ems.map((x) => { const e = bot.entities[x.e.id]; return e?.position ? `${x.tag} ${r1(e.position.x - cx)},${r1(e.position.z - cz)}${endermanAngry(bot, e) ? " C" : ""}${endermanStaredAt(bot, e) ? " S" : ""}${angryAtBot(bot, e) ? " AT-BOT" : ""}` : `${x.tag} -`; }).join(" ")}`);
  };
  const onDamage = (p: { entityId: number; sourceCauseId?: number }): void => {
    if ((p.sourceCauseId ?? 0) - 1 !== bot.entity.id) return;
    const m = per.get(p.entityId);
    if (!m) return;
    m.struck += 1;
    struckAt.add(p.entityId);
    log(`${sec()} STRUCK ${m.tag}`);
  };
  const onHealth = (): void => {
    if (bot.health <= was - 1) hurt += 1;
    was = bot.health;
  };
  const onStart = (d: { name: string; why: string }): void => {
    reactions.push(`${sec()} ${d.name}: ${String(d.why).slice(0, 100)}`);
    log(`${sec()} START ${d.name}: ${d.why}`);
  };
  bot.on("physicsTick", onTick);
  bot.on("health", onHealth);
  bot.on("reaction_start" as never, onStart as never);
  bot._client.on("damage_event", onDamage);
  log(`==== ${name} rep ${rep} arm ${arm} anger ${angerReadKnobs.bot} front ${frontBlowKnobs.on}; ${ems.map((x) => `${x.tag} #${x.e.id} at ${x.e.position.toString()}`).join(", ")}`);
  try {
    if (name === "stare") {
      const e = ems[0].e;
      // The stare on purpose: the look on its eyes until its flags rise (3 s at most), then away to the floor behind.
      stareOnPurpose(bot, e.id);
      const until = Date.now() + 3000;
      while (Date.now() < until && !(endermanStaredAt(bot, bot.entities[e.id] ?? e) && endermanAngry(bot, bot.entities[e.id] ?? e))) {
        await bot.lookAt((bot.entities[e.id] ?? e).position.offset(0, ENDERMAN_EYE_HEIGHT, 0), true);
        await sleep(50);
      }
      log(`${sec()} stare over: stared ${endermanStaredAt(bot, bot.entities[e.id] ?? e)}, creepy ${endermanAngry(bot, bot.entities[e.id] ?? e)}`);
      stareOver(bot, e.id);
      await bot.lookAt(bot.entity.position.offset(-4, 0, 0), true);
      await sleep(Math.max(0, REP_MS - (Date.now() - t0)));
    } else {
      arena.body.reflexes.start();
      await sleep(REP_MS);
    }
  } finally {
    arena.body.reflexes.stop();
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot._client.removeListener("damage_event", onDamage);
    bot.clearControlStates();
    if (bot.usingHeldItem) bot.deactivateItem();
  }
  await arena.body.reflexes.settled();
  // The world's word on whom each is angry at.
  const botUuid = await uuidAt("{bot}", "UUID");
  for (const x of ems) {
    const angry = await uuidAt(`@e[tag=${TAG}e${x.tag.slice(1)},limit=1]`, "angry_at");
    const other = x.other ? await uuidAt(x.other, "UUID") : null;
    per.get(x.e.id)!.angryAt = angry === null ? "none" : angry === botUuid ? "bot" : angry === other ? (name === "dragon" ? "dragon" : "endermite") : `other ${angry}`;
  }
  const out: Outcome = { case: name, arm, rep, ticks, group, huntStop, reactions, ems: [...per.values()], hurt, seconds: sec() };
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
      const ems = mine.flatMap((o) => o.ems);
      const sum = (f: (e: PerEnderman) => number): number => ems.reduce((n, e) => n + f(e), 0);
      const kinds: Record<string, number> = {};
      for (const e of ems) for (const [k, n] of Object.entries(e.kinds)) kinds[k] = (kinds[k] ?? 0) + n;
      const worlds: Record<string, number> = {};
      for (const e of ems) worlds[e.angryAt] = (worlds[e.angryAt] ?? 0) + 1;
      const text = `SUMMARY ${name} ${arm}: ${mine.length} reps, ${ems.length} endermen; ticks with the flag ${sum((e) => e.creepy)}, stared_at ${sum((e) => e.stared)}; read angry at the bot (the arm's read, before a blow) ${sum((e) => e.readAngry)} ticks, in ${ems.filter((e) => e.readAngry > 0).length} endermen; group count at most ${Math.max(0, ...mine.map((o) => o.group))}; not calm to the hunt ${sum((e) => e.notCalm)} ticks; the hunt stopped for H ${mine.reduce((n, o) => n + o.huntStop, 0)} ticks; reps with a reaction ${mine.filter((o) => o.reactions.length > 0).length} (${[...new Set(mine.flatMap((o) => o.reactions.map((r) => r.split(" ")[1])))].join(", ") || "none"}); struck ${sum((e) => e.struck)}; kinds ${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join("/")}; nearest ${ems.map((e) => e.nearest).join("/")}; the world: ${Object.entries(worlds).map(([k, n]) => `${k} ${n}`).join(", ")}; bot hurt ${mine.reduce((n, o) => n + o.hurt, 0)}`;
      console.log(text);
      t.diagnostic(text);
      log(text);
    }
    assert.ok(outs.length > 0);
    const fix = outs.filter((o) => o.arm === "fix").flatMap((o) => o.ems);
    if (name === "endermite" || name === "dragon") assert.equal(fix.reduce((n, e) => n + e.readAngry, 0), 0, "the fix read one angry at something else as angry at the bot");
    if (name === "stare") for (const o of outs) assert.ok(o.ems[0].readAngry > 0, `${o.arm} rep ${o.rep}: the stare's anger not read`);
  });
}
