// Server tests of round drw1 (docs/phases/drw1.md): the owner's word of 2026-12-08, watching the bot fight drowned at the water's
// surface (translated): "it always lets itself be hit before it strikes back; it can strike as soon as the mob is in reach".
// The order: a drowned within the sword's reach is struck at once, in the water too, on the sword's cooldown; the bot never
// waits for the drowned's blow first (waterThreats.ts drownedStrikeKnobs). The reflexes only, no program, the arms:
//   DRW1_ARM=line      drownedStrikeKnobs.flight and .cornered off (the line: no stroke in the flight, 7s's zombie window in 8f's
//                      cornered fight);
//   DRW1_ARM=fix       the defaults: the flight's strokes and the cornered fight on the cooldown, the shield down in it
//                      (drownedStrikeKnobs.shield off);
//   DRW1_ARM=fixshield the fix with the shield between the strokes in the cornered fight (drownedStrikeKnobs.shield on: the
//                      fix as first built and measured);
//   DRW1_ARM=cshield   the cornered fight alone (`flight` off, `cornered` on), the shield between the strokes: with the
//                      flight's strokes on the cornered fight came in 2 of 42 reps, too few to read the shield in it;
//   DRW1_ARM=cbare     the same with the shield down through the fight (`shield` off).
// Cases (DRW1, a comma list; "open1night,open2night" by default; DRW1_REPS the reps of each, 6):
//   open1day, open1night  the owner's case on the water arena's lake (src/eval/arena/water.ts): the bot at the surface of the open
//                         water at local (22, SEA_TOP, 24), 10 from the west beach and 29 from the east one; a drowned with
//                         nothing in its hands at it already, come up between it and the near shore 2.2 off (local (20, 19, 24));
//                         by day (it goes after a player in the water) or at midnight; the kit of a run (iron armour, the shield
//                         in the off hand, the iron sword held, an iron pickaxe, food, blocks, doors). 30 s. (The first tries had
//                         them come from further: behind the bot 6 and 2.8 off, or ahead of it 5.8 and 6.9 off. The flight swam
//                         off from them at 2.2 blocks a second, round the ones ahead, and none struck it in the water on either
//                         arm: the owner's fight at the surface is the one that is at the bot already.)
//   open2day, open2night  the same with a second one 3.0 off behind it (local (24, 19, 26)).
//   open1bare             open1night with no shield.
//   z24a                  the real place: z24a (the line 0fa94fb2, 167.5 min, at night), the fixture drw1-z24a-shore read from the
//                         run's own world after the run (r.1.1.mca, regionSite.ts) and laid in place: deep water (its top cell y 62,
//                         the bed at y 51) at the foot of a gravel bank one over the water's top. The bot treading where the
//                         run's flight stood, (637.6, 62, 656.6), the run's kit (full iron, the shield, the iron sword held), a
//                         drowned with nothing in its hands where the run's struck its first blow from (167.64 min), (639, 61.1,
//                         657.4), 1.7 off. 30 s. (From 9.4 off, the flight's start in the run, the first try got out onto the
//                         bank in 6.6 s with the drowned never in reach: the place as the run left it hours later held no stall.)
//   cornered              8f's hole with no way out (the fixture 8f-z2c-stair and drownStuck8f.itest.ts's NO_WAY_OUT), the 8f
//                         run's kit, a drowned 4 off in the aquifer. 60 s.
// One DRW1 line a rep: alive or DIED; the drowned's blows before the bot's first stroke; the seconds from a drowned first in
// reach (vanilla.ts entityInReach: the eyes to its box, in sight) to the first stroke; the strokes (bot.attack calls at a
// drowned that went through) and the hits landed (damage events of the drowned by the bot); the kills; the blows in all (and in
// the water) and the shield's blocks; the seconds with a drowned in reach and no stroke for a second while the bot was in the water; the lowest
// health; the first sample on land (not in the water, on the ground); the reactions and their ends. DRW1_LOG: a directory for
// the per-tick samples. Run (on a test server of its own):
//   DRW1=open1night,open2night DRW1_ARM=line npm run test:file -- --keep src/body/drownStrikeDrw1.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { layWaterArena, SEA_TOP, sweepWater, toWaterWorld } from "../eval/arena/water";
import { airTrailOf } from "./airPocket";
import { forgetCaution } from "./caution";
import { soundName } from "./hearing";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { setPerception, VANILLA } from "./perception";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { entityInReach } from "./vanilla";
import { drownedStrikeKnobs, inWater, setDrownedStrikeArm } from "./waterThreats";

const ONLY = (process.env.DRW1 ?? "open1night,open2night").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.DRW1_REPS ?? 6);
const ARM = (process.env.DRW1_ARM ?? "fix").trim();
const LOG_DIR = process.env.DRW1_LOG ?? "";
if (!["line", "fix", "fixshield", "cshield", "cbare"].includes(ARM)) throw new Error(`DRW1_ARM must be line, fix, fixshield, cshield or cbare, not "${ARM}"`);

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let deaths = 0;

const Z24A = readSite("drw1-z24a-shore");
const ZK = Z24A.kept;
const Z24A_AREA = `x=${ZK.x0 - 8},y=${ZK.y0},z=${ZK.z0 - 8},dx=${ZK.x1 - ZK.x0 + 16},dy=${ZK.y1 - ZK.y0 + 16},dz=${ZK.z1 - ZK.z0 + 16}`;
let z24aLaid = false;
const STAIR = "8f-z2c-stair";
let lakeLaid = false;

before(async () => {
  setDrownedStrikeArm(ARM !== "line");
  if (ARM === "cshield" || ARM === "cbare") drownedStrikeKnobs.flight = false;
  drownedStrikeKnobs.shield = ARM === "fixshield" || ARM === "cshield";
  console.log(`DRW1 arm ${ARM}: ${JSON.stringify(drownedStrikeKnobs)}`);
  arena = await openArena("Drw1Bot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
  await cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  setDrownedStrikeArm(true);
  drownedStrikeKnobs.shield = false;
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow("kill @e[tag=drw1]").catch(() => undefined);
  if (lakeLaid) {
    await sweepWater(cmd).catch(() => undefined);
    const a = toWaterWorld({ x: -16, y: 0, z: -16 });
    const b = toWaterWorld({ x: 79, y: 0, z: 63 });
    await ow(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
  }
  if (z24aLaid) await ow(`forceload remove ${ZK.x0} ${ZK.z0} ${ZK.x1} ${ZK.z1}`).catch(() => undefined);
  await unloadSite(ow, readSite(STAIR)).catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The reflexes stopped, no walk, alive. */
async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

type Kit = Array<[string, number]>;
/** The kit of a run at z24a's time: the iron sword held, an iron pickaxe, food, blocks, doors. */
const RUN_KIT: Kit = [["iron_sword", 1], ["iron_pickaxe", 1], ["cooked_beef", 16], ["cobblestone", 32], ["oak_planks", 16], ["oak_door", 3]];
/** 8f's run's inventory at 38.0 min (drownStuck8f.itest.ts RUN_KIT). */
const STAIR_KIT: Kit = [
  ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 12], ["bread", 64], ["oak_planks", 18], ["dirt", 17], ["raw_iron", 13], ["coal", 12],
  ["cooked_beef", 4], ["feather", 10], ["torch", 9], ["arrow", 4], ["furnace", 2], ["string", 2], ["crafting_table", 1], ["oak_log", 1],
  ["iron_pickaxe", 1], ["wooden_pickaxe", 1], ["stone_sword", 1]
];

async function kit(items: Kit, wear: Array<[string, string]>, hold: string): Promise<void> {
  const bot = arena.bot;
  await cmd("execute at {bot} run kill @e[type=item,distance=..24]").catch(() => undefined);
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item]) => inventoryCount(bot, item) >= 1), "the kit", 8000);
  for (const [slot, item] of wear) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  const held = bot.inventory.items().find((i) => i.name === hold);
  if (held) await bot.equip(held, "hand").catch(() => undefined);
  await eventually(() => bot.heldItem?.name === hold, `${hold} in the hand`, 5000).catch(() => undefined);
}

const IRON: Array<[string, string]> = [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"]];
const SHIELD: Array<[string, string]> = [["weapon.offhand", "shield"]];
/** 8f's run's armour: a leather helmet, iron chestplate, leggings and boots, the shield. */
const STAIR_WEAR: Array<[string, string]> = [["armor.head", "leather_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ...SHIELD];

/** Full health and food, no effect but `keep`. */
async function healthy(): Promise<void> {
  const bot = arena.bot;
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 8000).catch(() => undefined);
}

/** A drowned with nothing in its hands at `at`, tagged; its id once the client has it. */
async function summonDrowned(at: Vec3Like, tag: string): Promise<void> {
  const out = await ow(`summon minecraft:drowned ${at.x} ${at.y} ${at.z} {IsBaby:0b,PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["drw1","${tag}"]}`);
  assert.match(out, /Summoned/, out);
  await ow(`item replace entity @e[tag=${tag},limit=1] weapon.mainhand with minecraft:air`);
  await ow(`item replace entity @e[tag=${tag},limit=1] weapon.offhand with minecraft:air`);
}

interface Rep {
  died: boolean;
  lowest: number;
  blows: number;
  blowsWet: number;
  blowsBefore: number;
  reachToStroke: number | null;
  strokes: number;
  landed: number;
  kills: number;
  idleWet: number;
  land: number | null;
}

/** The reflexes on, `ms` long or to a death: what came of the drowned. */
async function measure(name: string, n: number, ms: number): Promise<Rep> {
  const bot = arena.bot;
  const reactions: string[] = [];
  const ends: string[] = [];
  const t0 = Date.now();
  const sec = (t: number): string => ((t - t0) / 1000).toFixed(1);
  const onStart = (d: { name: string; why?: string }): void => void reactions.push(`${sec(Date.now())} ${d.name}: ${String(d.why ?? "").slice(0, 80)}`);
  const onEnd = (d: { name: string; outcome?: string }): void => void ends.push(`${sec(Date.now())} ${d.name} -> ${String(d.outcome ?? "").slice(0, 300)}`);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  let blows = 0;
  let blowsWet = 0;
  let blowsBefore = 0;
  let health = bot.health;
  let strokes = 0;
  let firstStroke: number | null = null;
  let lastStroke = 0;
  let firstReach: number | null = null;
  let landed = 0;
  let kills = 0;
  let idleTicks = 0;
  let land: number | null = null;
  let lowest = bot.health;
  const strokeLines: string[] = [];
  const onHealth = (): void => {
    if (bot.health < health - 0.01 && bot.health > 0) {
      blows++;
      if (inWater(bot)) blowsWet++;
      if (strokes === 0) blowsBefore++;
    }
    health = bot.health;
    lowest = Math.min(lowest, bot.health);
  };
  const onHurt = (entity: Entity, source?: Entity): void => {
    if (entity?.name === "drowned" && source === bot.entity) landed++;
  };
  const onDead = (entity: Entity): void => {
    if (entity?.name === "drowned") kills++;
  };
  // The shield's blocks: its block sound at the bot (arrowShield2.itest.ts: by the packet's own name, hearing.ts soundName).
  let blocked = 0;
  const onSound = (p: { sound?: { soundId?: number; data?: { soundName?: string } }; soundId?: number; x: number; y: number; z: number }): void => {
    const s = soundName(bot, p.sound as never, p.soundId) ?? "";
    if (/shield\.block/.test(s) && bot.entity && new Vec3(p.x / 8, p.y / 8, p.z / 8).distanceTo(bot.entity.position) <= 3) blocked++;
  };
  bot._client.on("sound_effect", onSound as never);
  // The strokes: bot.attack at a drowned that went through (vanilla.ts's refusals throw).
  const attack = bot.attack;
  bot.attack = ((target: Entity, swing?: boolean) => {
    const r = (attack as (t: Entity, s?: boolean) => unknown).call(bot, target, swing);
    if (target?.name === "drowned") {
      const now = Date.now();
      strokes++;
      lastStroke = now;
      if (firstStroke === null) firstStroke = now;
      if (strokeLines.length < 40) strokeLines.push(`${sec(now)}@${target.position.distanceTo(bot.entity.position).toFixed(1)}${inWater(bot) ? "w" : "l"}:${arena.body.reflexes.reacting ?? "-"}`);
    }
    return r;
  }) as typeof bot.attack;
  const samples: string[] = [];
  const onTick = (): void => {
    if (!bot.entity) return;
    const now = Date.now();
    const drowned = Object.values(bot.entities).filter((e) => e.name === "drowned" && !!e.position && e.position.distanceTo(bot.entity.position) < 6);
    const inReach = drowned.some((e) => entityInReach(bot, e).ok);
    const wet = inWater(bot);
    if (inReach && firstReach === null) firstReach = now;
    if (inReach && wet && now - lastStroke > 1000) idleTicks++;
    if (land === null && !wet && bot.entity.onGround) land = now;
  };
  bot.on("health", onHealth);
  bot.on("entityHurt", onHurt);
  bot.on("entityDead", onDead);
  bot.on("physicsTick", onTick);
  const deaths0 = deaths;
  const cursor = arena.body.events.cursor();
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < ms && deaths === deaths0) {
      if (LOG_DIR && bot.entity) {
        const p = bot.entity.position;
        const c = bot.controlState;
        const keys = (["forward", "back", "left", "right", "jump", "sneak", "sprint"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
        const mobs = Object.values(bot.entities).filter((e) => e.name === "drowned" && e.position).map((e) => `${e.position.distanceTo(p).toFixed(1)}${entityInReach(bot, e).ok ? "R" : ""}`).join(",");
        samples.push(`${sec(Date.now())} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} ${inWater(bot) ? "WET" : "dry"} hp:${bot.health.toFixed(1)} held:${bot.heldItem?.name ?? "-"} shield:${bot.usingHeldItem ? "up" : "-"} keys:${keys} yaw:${bot.entity.yaw.toFixed(2)} ${arena.body.reflexes.reacting ?? ""} drowned:${mobs}`);
      }
      await sleep(100);
    }
    await sleep(300);
  } finally {
    bot.attack = attack;
    bot.removeListener("health", onHealth);
    bot.removeListener("entityHurt", onHurt);
    bot.removeListener("entityDead", onDead);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("sound_effect", onSound as never);
    for (const [e, f] of [["reaction_start", onStart], ["reaction_end", onEnd]] as const) bot.removeListener(e as never, f as never);
    await quiet();
  }
  const died = deaths > deaths0;
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 300)}`] : []));
  const r: Rep = {
    died,
    lowest: died ? 0 : Math.round(lowest * 10) / 10,
    blows,
    blowsWet,
    blowsBefore: firstStroke === null ? blows : blowsBefore,
    reachToStroke: firstReach !== null && firstStroke !== null ? Math.round(Math.max(0, firstStroke - firstReach) / 100) / 10 : null,
    strokes,
    landed,
    kills,
    idleWet: Math.round(idleTicks * 5) / 100,
    land: land === null ? null : Math.round((land - t0) / 100) / 10
  };
  const line =
    `DRW1 ${ARM} ${name} ${n}: ${died ? "DIED" : "alive"}; blows before the first stroke ${r.blowsBefore}; reach to stroke ${firstReach === null ? "never in reach" : r.reachToStroke === null ? "no stroke" : `${r.reachToStroke} s`}; ` +
    `strokes ${strokes}; landed ${landed}; kills ${kills}; blows ${blows} (in the water ${blowsWet}); shield blocks ${blocked}; idle in reach in the water ${r.idleWet} s; lowest ${r.lowest.toFixed(1)}; land ${r.land ?? "never"}; ` +
    `strokes at ${strokeLines.join(" ") || "-"} || reactions ${reactions.length}: ${reactions.join(" | ")} || ends: ${ends.join(" | ")} || reflex lines: ${lines.join(" | ")}`;
  console.log(line);
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${ARM}-${name}-${n}.txt`), [line, "", ...samples].join("\n"));
  }
  if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  await ow("kill @e[tag=drw1]").catch(() => undefined);
  return r;
}

// ---- the lake ------------------------------------------------------------------------------------------------------------

/** The bot at the surface of the open water at local (22, SEA_TOP, 24), the lake laid anew, the time set, the kit. */
async function onTheLake(time: "day" | "midnight", shield: boolean): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  // Over the lake, out of its box, while it is laid anew (each rep: what the reps before set in it, doors and blocks, gone).
  const over = toWaterWorld({ x: 22, y: SEA_TOP + 45, z: 24 });
  await ow(`tp {bot} ${over.x + 0.5} ${over.y} ${over.z + 0.5}`);
  if (!lakeLaid) await sleep(1500);
  await layWaterArena(cmd);
  lakeLaid = true;
  await sweepWater(cmd);
  await cmd(`time set ${time}`);
  await cmd("weather clear");
  const w = toWaterWorld({ x: 22, y: SEA_TOP, z: 24 });
  await ow(`tp {bot} ${w.x + 0.5} ${w.y} ${w.z + 0.5} 90 0`);
  await eventually(() => Math.hypot(bot.entity.position.x - (w.x + 0.5), bot.entity.position.z - (w.z + 0.5)) < 0.6 && !!bot.blockAt(new Vec3(w.x - 20, w.y, w.z)), "the bot on the lake", 30000);
  await healthy();
  await kit(RUN_KIT, shield ? [...IRON, ...SHIELD] : IRON, "iron_sword");
  await cmd("effect clear {bot} minecraft:slow_falling");
  forgetCaution(bot);
  airTrailOf(bot).length = 0;
  await sleep(400);
}

const OPEN_1 = ((w) => ({ x: w.x + 0.5, y: w.y, z: w.z + 0.5 }))(toWaterWorld({ x: 20, y: 19, z: 24 }));
const OPEN_2 = ((w) => ({ x: w.x + 0.5, y: w.y, z: w.z + 0.5 }))(toWaterWorld({ x: 24, y: 19, z: 26 }));

const OPEN: Array<{ name: string; time: "day" | "midnight"; two: boolean; shield: boolean; what: string }> = [
  { name: "open1day", time: "day", two: false, shield: true, what: "by day, one drowned" },
  { name: "open1night", time: "midnight", two: false, shield: true, what: "at night, one drowned" },
  { name: "open2day", time: "day", two: true, shield: true, what: "by day, two drowned" },
  { name: "open2night", time: "midnight", two: true, shield: true, what: "at night, two drowned" },
  { name: "open1bare", time: "midnight", two: false, shield: false, what: "at night, one drowned, no shield" }
];

// ---- z24a's shore --------------------------------------------------------------------------------------------------------

/** z24a's place as the run left it: laid once whole, then put back cell by cell; no mob in it. */
async function atZ24a(): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} 637.5 160 650.5 0 0`);
  await eventually(() => bot.blockAt(new Vec3(ZK.x0, ZK.y0, ZK.z0)) !== null && bot.blockAt(new Vec3(ZK.x1, ZK.y1, ZK.z1)) !== null, "the box seen", 120000);
  if (!z24aLaid) {
    await laySite(ow, Z24A);
    z24aLaid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${Z24A_AREA}]`);
  await patchSite(ow, Z24A, (p) => bot.blockAt(p));
  await ow(`kill @e[type=!minecraft:player,${Z24A_AREA}]`);
  await cmd("time set 18000");
  await cmd("weather clear");
  await ow("tp {bot} 637.6 62 656.6 180 0");
  await eventually(() => Math.hypot(bot.entity.position.x - 637.6, bot.entity.position.z - 656.6) < 0.4, "the bot where the run's flight stood", 10000);
  await healthy();
  await kit(RUN_KIT, [...IRON, ...SHIELD], "iron_sword");
  await cmd("effect clear {bot} minecraft:slow_falling");
  forgetCaution(bot);
  airTrailOf(bot).length = 0;
  await sleep(400);
}

// ---- 8f's hole -----------------------------------------------------------------------------------------------------------

/** drownStuck8f.itest.ts: the hole's water cell, the run's spot in it; over the place. */
const SPOT = { x: -16255.5, y: 27, z: 13179.5 };
const OVER = { x: -16255.5, y: 40, z: 13187.5 };
/** drownStuck8f.itest.ts NO_WAY_OUT: the place at 38.5 min, the place-walk's cells stone again (no bank to let the water up to). */
const NO_WAY_OUT: Array<[number, number, number, string]> = [
  [-16256, 27, 13180, "water"],
  [-16256, 28, 13180, "stone"],
  [-16257, 29, 13178, "stone"],
  [-16257, 30, 13178, "stone"]
];

async function inTheHole(): Promise<void> {
  const bot = arena.bot;
  await quiet();
  const site = readSite(STAIR);
  await ow("kill @e[tag=drw1]").catch(() => undefined);
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${OVER.x} ${site.kept.y1 + 30} ${OVER.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - OVER.x, bot.entity.position.z - OVER.z) < 1 && !!bot.blockAt(new Vec3(SPOT.x - 8, 27, SPOT.z - 8)), "the bot over the place, its chunks in", 30000);
  await sleep(1500);
  await laySite(ow, site);
  for (const [x, y, z, block] of NO_WAY_OUT) await ow(`setblock ${x} ${y} ${z} minecraft:${block}`);
  for (const type of ["item", "drowned", "zombie", "skeleton", "creeper", "spider", "squid", "glow_squid", "axolotl", "bat", "enderman", "witch"]) await ow(`kill @e[type=${type},x=${SPOT.x},y=${SPOT.y},z=${SPOT.z},distance=..64]`).catch(() => undefined);
  await cmd("time set 1000");
  await healthy();
  await kit(STAIR_KIT, STAIR_WEAR, "iron_pickaxe");
  await ow(`tp {bot} ${SPOT.x} ${SPOT.y} ${SPOT.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(SPOT.x, SPOT.y, SPOT.z)) < 0.8, "the bot in the hole", 10000);
  await cmd("effect clear {bot} minecraft:slow_falling");
  forgetCaution(bot);
  airTrailOf(bot).length = 0;
  await sleep(1000);
}

for (let n = 1; n <= REPS; n++) {
  for (const c of OPEN) {
    test(`drw1 ${c.name} ${n}: at the surface of the open water ${c.what} coming at it (the run's kit): alive`, { skip: !ONLY.includes(c.name), timeout: 300_000 }, async () => {
      await onTheLake(c.time, c.shield);
      await summonDrowned(OPEN_1, `drw1_${c.name}_${n}_a`);
      if (c.two) await summonDrowned(OPEN_2, `drw1_${c.name}_${n}_b`);
      const r = await measure(c.name, n, Number(process.env.DRW1_MS ?? 30000));
      assert.ok(!r.died, "alive");
    });
  }
  test(`drw1 z24a ${n}: treading where z24a's flight stood at the foot of the bank, the drowned 1.7 off where its first blow came from, night: alive`, { skip: !ONLY.includes("z24a"), timeout: 300_000 }, async () => {
    await atZ24a();
    await summonDrowned({ x: 639.0, y: 61.1, z: 657.4 }, `drw1_z24a_${n}`);
    const r = await measure("z24a", n, Number(process.env.DRW1_MS ?? 30000));
    assert.ok(!r.died, "alive");
  });
  test(`drw1 cornered ${n}: 8f's hole with no way out, a drowned 4 off: alive`, { skip: !ONLY.includes("cornered"), timeout: 300_000 }, async () => {
    await inTheHole();
    await summonDrowned({ x: -16258.5, y: 25, z: 13177.5 }, `drw1_cornered_${n}`);
    const r = await measure("cornered", n, 60000);
    assert.ok(!r.died, "alive");
  });
}
