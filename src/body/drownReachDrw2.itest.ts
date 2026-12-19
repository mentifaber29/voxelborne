// Server tests of round drw2 (docs/phases/drw2.md): drw1's open points 1 and 2 on the owner's word of 2026-12-08 (translated):
// "it always lets itself be hit before it strikes back; it can strike as soon as the mob is in reach". A drowned within the
// sword's reach is struck at once from dry land at the shore and beside the surface reflex's way up (drownedReach.ts
// drownedReachKnobs). The reflexes only, no program, the arms:
//   DRW2_ARM=line  drownedReachKnobs.shore and .surface off (main after drw1: a drowned in the water left alone from the land,
//                  the surface reflex strikes nothing; drw1's flight strokes on in both arms);
//   DRW2_ARM=fix   the defaults (both on).
// Cases (DRW2, a comma list; all five by default; DRW2_REPS the reps of each, 6):
//   shore1    the water arena's west shore (src/eval/arena/water.ts) at midnight: the bot on the grass at its edge, local
//             (9.5, SHORE_FEET, 24.5), the water's top level with the grass; a drowned with nothing in its hands in the one-deep
//             water of the beach 1.0 off (local (10.5, 20, 24.5)); the kit of a run (iron armour, the shield, the iron sword
//             held, an iron pickaxe, food, blocks, doors). 30 s.
//   shore2    the same with a second one in the two-deep water, local (11.5, 19, 23), 2.5 off, in the sword's reach.
//   z23e      the real place: z23e (the line bb0c2db4, 47.55 min, at night), the fixture drw2-z23e-bank read from the run's own
//             world (the wins archive's copy, regionSite.ts) and laid in place: a strip of sand one cell wide between a cliff
//             and the sea, the water's top level with the sand. The bot where the run's stood, (500.5, 63, 70.3), the run's kit;
//             a drowned with nothing in its hands where the run's struck from, (501.5, 62, 70.7), 1.1 off. 30 s.
//   cornered  the surface reflex in 8f's hole with no way out (drownStuck8f.itest.ts NO_WAY_OUT, the fixture 8f-z2c-stair):
//             the bot at the foot of the hole's water, (-16255.5, 23, 13179.5), its air 4 blocks up; held there with the
//             reflexes off until its air is down to 6 of 20; then a drowned 1.7 off in the water beside it and the reflexes on.
//             8f's run's kit. 20 s.
//   corneredsword  the same with the stone sword held from the start (off by default): the fix's first stroke at the first
//             tick, no swap. The `cornered` reps showed the first blow's time (its knock) deciding the way up: on the line the
//             drowned's first blow comes at its own time, with the fix together with the first stroke (1.0 s: the sword taken
//             at the first tick, then its cooldown) in 11 of 12.
//   deep      the same in the lake's open deep water: the bot on a stone set in the water at local (22, 14, 24), 5 under the
//             water's top face; at 6 of 20 the stone taken out, a drowned 2.0 off, the reflexes on. The run's kit. 20 s.
// One DRW2 line a rep: alive or DIED; the drowned's blows (the server's damage events with a drowned as their cause) before the
// bot's first stroke and in all; the drowning hurts apart; the strokes (bot.attack calls at a drowned that went through) and
// the hits landed; the kills; shore: the seconds in the water and the farthest from the start; surface: the surface
// reaction's blows and strokes, the seconds from its start to air (the eyes out of the water), its length, the lowest air, the
// first blow's time and the rise in the reaction's first 0.6 s (or to the first blow before then, its knock moving the bot).
// DRW2_LOG: a directory for the per-tick samples. Run (on a test server of its own):
//   DRW2=shore1,shore2 DRW2_ARM=line npm run test:file -- --keep src/body/drownReachDrw2.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { layWaterArena, SEA_TOP, SHORE_FEET, sweepWater, toWaterWorld } from "../eval/arena/water";
import { DROWN_TYPE_ID } from "./airHurts";
import { airTrailOf } from "./airPocket";
import { eyesInWater } from "./breathing";
import { forgetCaution } from "./caution";
import { drownedReachKnobs, setDrownedReachArm } from "./drownedReach";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { setPerception, VANILLA } from "./perception";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { entityInReach } from "./vanilla";
import { inWater } from "./waterThreats";

const ONLY = (process.env.DRW2 ?? "shore1,shore2,z23e,cornered,deep").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.DRW2_REPS ?? 6);
const ARM = (process.env.DRW2_ARM ?? "fix").trim();
const LOG_DIR = process.env.DRW2_LOG ?? "";
if (!["line", "fix"].includes(ARM)) throw new Error(`DRW2_ARM must be line or fix, not "${ARM}"`);

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let deaths = 0;

const BANK = readSite("drw2-z23e-bank");
const BK = BANK.kept;
const BANK_AREA = `x=${BK.x0 - 8},y=${BK.y0},z=${BK.z0 - 8},dx=${BK.x1 - BK.x0 + 16},dy=${BK.y1 - BK.y0 + 16},dz=${BK.z1 - BK.z0 + 16}`;
let bankLaid = false;
const STAIR = "8f-z2c-stair";
let stairLaid = false;
let lakeLaid = false;

before(async () => {
  setDrownedReachArm(ARM === "fix");
  console.log(`DRW2 arm ${ARM}: ${JSON.stringify(drownedReachKnobs)}`);
  arena = await openArena("Drw2Bot");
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
  setDrownedReachArm(true);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow("kill @e[tag=drw2]").catch(() => undefined);
  if (lakeLaid) {
    await sweepWater(cmd).catch(() => undefined);
    const a = toWaterWorld({ x: -16, y: 0, z: -16 });
    const b = toWaterWorld({ x: 79, y: 0, z: 63 });
    await ow(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
  }
  if (bankLaid) await unloadSite(ow, BANK).catch(() => undefined);
  if (stairLaid) await unloadSite(ow, readSite(STAIR)).catch(() => undefined);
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
/** The kit of a run (drownStrikeDrw1.itest.ts): the iron sword held, an iron pickaxe, food, blocks, doors. */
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

/** Full health and food, no effect. */
async function healthy(): Promise<void> {
  const bot = arena.bot;
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 8000).catch(() => undefined);
}

/** A drowned with nothing in its hands at `at`, tagged. */
async function summonDrowned(at: Vec3Like, tag: string): Promise<void> {
  const out = await ow(`summon minecraft:drowned ${at.x} ${at.y} ${at.z} {IsBaby:0b,PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["drw2","${tag}"]}`);
  assert.match(out, /Summoned/, out);
  await ow(`item replace entity @e[tag=${tag},limit=1] weapon.mainhand with minecraft:air`);
  await ow(`item replace entity @e[tag=${tag},limit=1] weapon.offhand with minecraft:air`);
}

/** The bot held under water, the reflexes off, until its air is down to `air` of 20 (underwater.itest.ts's way). */
async function airDownTo(air: number): Promise<number> {
  const bot = arena.bot;
  const from = Date.now();
  await eventually(() => eyesInWater(bot), "the eyes under water", 10000);
  while ((bot.oxygenLevel ?? 20) > air && Date.now() - from < 30000) await sleep(100);
  return bot.oxygenLevel ?? 20;
}

type Kind = "shore" | "surface";
interface Rep {
  died: boolean;
  blows: number;
  blowsBefore: number;
  strokes: number;
}

/** The reflexes on, `ms` long or to a death: what came of the drowned. */
async function measure(kind: Kind, name: string, n: number, ms: number): Promise<Rep> {
  const bot = arena.bot;
  const reactions: string[] = [];
  const ends: string[] = [];
  const t0 = Date.now();
  const sec = (t: number): string => ((t - t0) / 1000).toFixed(1);
  let surfaceFrom: number | null = null;
  let surfaceTo: number | null = null;
  let surfaceY = 0;
  let rise: number | null = null;
  let firstBlow: number | null = null;
  const onStart = (d: { name: string; why?: string }): void => {
    reactions.push(`${sec(Date.now())} ${d.name}: ${String(d.why ?? "").slice(0, 80)}`);
    if (d.name === "surface" && surfaceFrom === null) {
      surfaceFrom = Date.now();
      surfaceY = bot.entity?.position.y ?? 0;
    }
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    ends.push(`${sec(Date.now())} ${d.name} -> ${String(d.outcome ?? "").slice(0, 300)}`);
    if (d.name === "surface" && surfaceFrom !== null && surfaceTo === null) surfaceTo = Date.now();
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  let blows = 0;
  let blowsBefore = 0;
  let blowsSurface = 0;
  let drownHurts = 0;
  let otherHurts = 0;
  let strokes = 0;
  let strokesSurface = 0;
  let firstStroke: number | null = null;
  let landed = 0;
  let kills = 0;
  let lowest = bot.health;
  let lowestAir = bot.oxygenLevel ?? 20;
  let wetTicks = 0;
  let firstWet: number | null = null;
  let farthest = 0;
  let toAir: number | null = null;
  const start = bot.entity.position.clone();
  const strokeLines: string[] = [];
  const blowLines: string[] = [];
  // The hurts by their source: the server's damage event names the cause (a drowned's id + 1) and the type (drowning).
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId: number }): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const cause = p.sourceCauseId > 0 ? bot.entities[p.sourceCauseId - 1] : undefined;
    if (cause?.name === "drowned") {
      blows++;
      if (firstBlow === null) firstBlow = Date.now();
      if (strokes === 0) blowsBefore++;
      const r = arena.body.reflexes.reacting;
      if (r === "surface") blowsSurface++;
      if (blowLines.length < 30) blowLines.push(`${sec(Date.now())}@${cause.position.distanceTo(bot.entity.position).toFixed(1)}${inWater(bot) ? "w" : "l"}:${r ?? "-"}`);
    } else if (p.sourceTypeId === DROWN_TYPE_ID) drownHurts++;
    else otherHurts++;
  };
  bot._client.on("damage_event", onDamage as never);
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onHurt = (entity: Entity, source?: Entity): void => {
    if (entity?.name === "drowned" && source === bot.entity) landed++;
  };
  const onDead = (entity: Entity): void => {
    if (entity?.name === "drowned") kills++;
  };
  // The strokes: bot.attack at a drowned that went through (vanilla.ts's refusals throw).
  const attack = bot.attack;
  bot.attack = ((target: Entity, swing?: boolean) => {
    const r = (attack as (t: Entity, s?: boolean) => unknown).call(bot, target, swing);
    if (target?.name === "drowned") {
      const now = Date.now();
      strokes++;
      if (firstStroke === null) firstStroke = now;
      const reacting = arena.body.reflexes.reacting;
      if (reacting === "surface") strokesSurface++;
      if (strokeLines.length < 40) strokeLines.push(`${sec(now)}@${target.position.distanceTo(bot.entity.position).toFixed(1)}${inWater(bot) ? "w" : "l"}:${reacting ?? "-"}`);
    }
    return r;
  }) as typeof bot.attack;
  const onTick = (): void => {
    if (!bot.entity) return;
    const now = Date.now();
    lowestAir = Math.min(lowestAir, bot.oxygenLevel ?? 20);
    if (inWater(bot)) {
      wetTicks++;
      if (firstWet === null) firstWet = now;
    }
    farthest = Math.max(farthest, Math.hypot(bot.entity.position.x - start.x, bot.entity.position.z - start.z));
    if (kind === "surface" && surfaceFrom !== null && toAir === null && !eyesInWater(bot)) toAir = now;
    // The rise in the first 0.6 s of the surface reaction (or to the first blow, whose knock moves the bot): the strokes' cost.
    if (kind === "surface" && surfaceFrom !== null && rise === null && (now - surfaceFrom >= 600 || (firstBlow !== null && firstBlow >= surfaceFrom))) rise = Math.round((bot.entity.position.y - surfaceY) * 100) / 100;
  };
  bot.on("health", onHealth);
  bot.on("entityHurt", onHurt);
  bot.on("entityDead", onDead);
  bot.on("physicsTick", onTick);
  const samples: string[] = [];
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
        samples.push(`${sec(Date.now())} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} ${inWater(bot) ? "WET" : "dry"} air:${bot.oxygenLevel ?? "-"} hp:${bot.health.toFixed(1)} held:${bot.heldItem?.name ?? "-"} shield:${bot.usingHeldItem ? "up" : "-"} keys:${keys} yaw:${bot.entity.yaw.toFixed(2)} ${arena.body.reflexes.reacting ?? ""} drowned:${mobs}`);
      }
      await sleep(100);
    }
    await sleep(300);
  } finally {
    bot.attack = attack;
    bot._client.removeListener("damage_event", onDamage as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("entityHurt", onHurt);
    bot.removeListener("entityDead", onDead);
    bot.removeListener("physicsTick", onTick);
    for (const [e, f] of [["reaction_start", onStart], ["reaction_end", onEnd]] as const) bot.removeListener(e as never, f as never);
    await quiet();
  }
  const died = deaths > deaths0;
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 300)}`] : []));
  const r: Rep = { died, blows, blowsBefore: firstStroke === null ? blows : blowsBefore, strokes };
  const s = (from: number | null, to: number | null): string => (from === null || to === null ? "never" : `${((to - from) / 1000).toFixed(1)} s`);
  const where =
    kind === "shore"
      ? `in the water ${(wetTicks / 20).toFixed(2)} s (first at ${firstWet === null ? "never" : sec(firstWet)}); farthest from the start ${farthest.toFixed(1)}`
      : `surface: at ${surfaceFrom === null ? "never" : sec(surfaceFrom)}, to air ${s(surfaceFrom, toAir)}, held ${s(surfaceFrom, surfaceTo)}, its blows ${blowsSurface}, its strokes ${strokesSurface}; lowest air ${lowestAir}; the first blow at ${firstBlow === null ? "never" : sec(firstBlow)}; the rise ${rise === null ? "-" : rise} in ${surfaceFrom !== null && firstBlow !== null && firstBlow >= surfaceFrom && firstBlow - surfaceFrom < 600 ? s(surfaceFrom, firstBlow) : "0.6 s"}`;
  const line =
    `DRW2 ${ARM} ${name} ${n}: ${died ? "DIED" : "alive"}; blows before the first stroke ${r.blowsBefore}; blows ${blows}; drowning hurts ${drownHurts}; other hurts ${otherHurts}; ` +
    `strokes ${strokes}; landed ${landed}; kills ${kills}; lowest ${died ? "0.0" : lowest.toFixed(1)}; ${where} || ` +
    `strokes at ${strokeLines.join(" ") || "-"} || blows at ${blowLines.join(" ") || "-"} || reactions ${reactions.length}: ${reactions.join(" | ")} || ends: ${ends.join(" | ")} || reflex lines: ${lines.join(" | ")}`;
  console.log(line);
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${ARM}-${name}-${n}.txt`), [line, "", ...samples].join("\n"));
  }
  if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  await ow("kill @e[tag=drw2]").catch(() => undefined);
  return r;
}

// ---- the lake ------------------------------------------------------------------------------------------------------------

/** The lake laid anew, the bot over it out of its box meanwhile, the time set. */
async function lake(): Promise<void> {
  await quiet();
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  const over = toWaterWorld({ x: 22, y: SEA_TOP + 45, z: 24 });
  await ow(`tp {bot} ${over.x + 0.5} ${over.y} ${over.z + 0.5}`);
  if (!lakeLaid) await sleep(1500);
  await layWaterArena(cmd);
  lakeLaid = true;
  await sweepWater(cmd);
  await cmd("time set 18000");
  await cmd("weather clear");
}

/** shore1, shore2: the bot on the west shore's grass at its edge, the water's top level with it. */
async function onTheShore(): Promise<void> {
  const bot = arena.bot;
  await lake();
  const w = toWaterWorld({ x: 9, y: SHORE_FEET, z: 24 });
  await ow(`tp {bot} ${w.x + 0.5} ${w.y} ${w.z + 0.5} -90 0`);
  await eventually(() => Math.hypot(bot.entity.position.x - (w.x + 0.5), bot.entity.position.z - (w.z + 0.5)) < 0.4 && !!bot.blockAt(new Vec3(w.x + 20, w.y, w.z)), "the bot on the shore", 30000);
  await healthy();
  await kit(RUN_KIT, [...IRON, ...SHIELD], "iron_sword");
  await cmd("effect clear {bot} minecraft:slow_falling");
  await eventually(() => bot.entity.onGround, "on the ground", 5000);
  forgetCaution(bot);
  airTrailOf(bot).length = 0;
  await sleep(400);
}

const SHORE_1 = ((w) => ({ x: w.x + 0.5, y: w.y, z: w.z + 0.5 }))(toWaterWorld({ x: 10, y: SEA_TOP, z: 24 }));
const SHORE_2 = ((w) => ({ x: w.x + 0.5, y: w.y, z: w.z }))(toWaterWorld({ x: 11, y: SEA_TOP - 1, z: 23 }));

/** deep: the bot on a stone in the lake's open deep water, 5 under the water's top face, down to 6 of 20 air; the stone out. */
const DEEP_STONE = toWaterWorld({ x: 22, y: 14, z: 24 });
async function inTheDeep(): Promise<number> {
  const bot = arena.bot;
  await lake();
  await ow(`setblock ${DEEP_STONE.x} ${DEEP_STONE.y} ${DEEP_STONE.z} minecraft:stone`);
  await ow(`tp {bot} ${DEEP_STONE.x + 0.5} ${DEEP_STONE.y + 1} ${DEEP_STONE.z + 0.5} -90 0`);
  await eventually(() => Math.hypot(bot.entity.position.x - (DEEP_STONE.x + 0.5), bot.entity.position.z - (DEEP_STONE.z + 0.5)) < 0.6, "the bot in the deep", 30000);
  await healthy();
  await kit(RUN_KIT, [...IRON, ...SHIELD], "iron_sword");
  await cmd("effect clear {bot} minecraft:slow_falling");
  forgetCaution(bot);
  airTrailOf(bot).length = 0;
  return airDownTo(6);
}

// ---- z23e's bank ---------------------------------------------------------------------------------------------------------

/** z23e's place as the run left it: laid once whole (the air over it cleared), then put back cell by cell; no mob in it. */
async function atZ23e(): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow("tp {bot} 500.5 160 70.5 -90 0");
  await eventually(() => bot.blockAt(new Vec3(BK.x0, BK.y0, BK.z0)) !== null && bot.blockAt(new Vec3(BK.x1, BK.y1, BK.z1)) !== null, "the box seen", 120000);
  if (!bankLaid) {
    await laySite(ow, BANK);
    bankLaid = true;
    await ow(`fill ${BK.x0} ${BK.y1 + 1} ${BK.z0} ${BK.x1} ${BK.y1 + 20} ${BK.z1} minecraft:air`);
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${BANK_AREA}]`);
  await patchSite(ow, BANK, (p) => bot.blockAt(p));
  await ow(`kill @e[type=!minecraft:player,${BANK_AREA}]`);
  await cmd("time set 18000");
  await cmd("weather clear");
  await ow("tp {bot} 500.5 63 70.3 -90 0");
  await eventually(() => Math.hypot(bot.entity.position.x - 500.5, bot.entity.position.z - 70.3) < 0.4, "the bot where the run's stood", 10000);
  await healthy();
  await kit(RUN_KIT, [...IRON, ...SHIELD], "iron_sword");
  await cmd("effect clear {bot} minecraft:slow_falling");
  await eventually(() => bot.entity.onGround, "on the ground", 5000);
  forgetCaution(bot);
  airTrailOf(bot).length = 0;
  await sleep(400);
}

// ---- 8f's hole -----------------------------------------------------------------------------------------------------------

/** drownStuck8f.itest.ts: over the place; the foot of the hole's water (its air 4 up, at (-16256, 28, 13179)). */
const OVER = { x: -16255.5, y: 40, z: 13187.5 };
const LOW = { x: -16255.5, y: 23, z: 13179.5 };
/** drownStuck8f.itest.ts NO_WAY_OUT: the place at 38.5 min, the place-walk's cells stone again. */
const NO_WAY_OUT: Array<[number, number, number, string]> = [
  [-16256, 27, 13180, "water"],
  [-16256, 28, 13180, "stone"],
  [-16257, 29, 13178, "stone"],
  [-16257, 30, 13178, "stone"]
];

async function deepInTheHole(air = 6, hold = "iron_pickaxe"): Promise<number> {
  const bot = arena.bot;
  await quiet();
  const site = readSite(STAIR);
  await ow("kill @e[tag=drw2]").catch(() => undefined);
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${OVER.x} ${site.kept.y1 + 30} ${OVER.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - OVER.x, bot.entity.position.z - OVER.z) < 1 && !!bot.blockAt(new Vec3(LOW.x - 8, 27, LOW.z - 8)), "the bot over the place, its chunks in", 30000);
  await sleep(1500);
  await laySite(ow, site);
  stairLaid = true;
  for (const [x, y, z, block] of NO_WAY_OUT) await ow(`setblock ${x} ${y} ${z} minecraft:${block}`);
  for (const type of ["item", "drowned", "zombie", "skeleton", "creeper", "spider", "squid", "glow_squid", "axolotl", "bat", "enderman", "witch"]) await ow(`kill @e[type=${type},x=${LOW.x},y=${LOW.y},z=${LOW.z},distance=..64]`).catch(() => undefined);
  await cmd("time set 1000");
  await healthy();
  await kit(STAIR_KIT, STAIR_WEAR, hold);
  await ow(`tp {bot} ${LOW.x} ${LOW.y} ${LOW.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(LOW.x, LOW.y, LOW.z)) < 0.8, "the bot at the foot of the hole's water", 10000);
  await cmd("effect clear {bot} minecraft:slow_falling");
  forgetCaution(bot);
  airTrailOf(bot).length = 0;
  return airDownTo(air);
}

for (let n = 1; n <= REPS; n++) {
  for (const c of [
    { name: "shore1", two: false, what: "one drowned in the water 1.0 off" },
    { name: "shore2", two: true, what: "two drowned in the water, 1.0 and 2.5 off" }
  ]) {
    test(`drw2 ${c.name} ${n}: on dry land at the water's edge at night, ${c.what} (the run's kit): alive`, { skip: !ONLY.includes(c.name), timeout: 300_000 }, async () => {
      await onTheShore();
      await summonDrowned(SHORE_1, `drw2_${c.name}_${n}_a`);
      if (c.two) await summonDrowned(SHORE_2, `drw2_${c.name}_${n}_b`);
      const r = await measure("shore", c.name, n, Number(process.env.DRW2_MS ?? 30000));
      assert.ok(!r.died, "alive");
    });
  }
  test(`drw2 z23e ${n}: on z23e's strip of sand at the sea's edge at night, a drowned in the water where the run's struck from (the run's kit): alive`, { skip: !ONLY.includes("z23e"), timeout: 300_000 }, async () => {
    await atZ23e();
    await summonDrowned({ x: 501.5, y: 62, z: 70.7 }, `drw2_z23e_${n}`);
    const r = await measure("shore", "z23e", n, Number(process.env.DRW2_MS ?? 30000));
    assert.ok(!r.died, "alive");
  });
  test(`drw2 cornered ${n}: at the foot of the water in 8f's hole with no way out, 6 of 20 air, a drowned at it: alive`, { skip: !ONLY.includes("cornered"), timeout: 300_000 }, async () => {
    const air = await deepInTheHole();
    console.log(`DRW2 ${ARM} cornered ${n}: air ${air} at the start`);
    await summonDrowned({ x: -16256.5, y: 24, z: 13178.5 }, `drw2_cornered_${n}`);
    const r = await measure("surface", "cornered", n, 20000);
    assert.ok(!r.died, "alive");
  });
  test(`drw2 corneredsword ${n}: the same with the stone sword held from the start (no swap): alive`, { skip: !ONLY.includes("corneredsword"), timeout: 300_000 }, async () => {
    const air = await deepInTheHole(6, "stone_sword");
    console.log(`DRW2 ${ARM} corneredsword ${n}: air ${air} at the start`);
    await summonDrowned({ x: -16256.5, y: 24, z: 13178.5 }, `drw2_corneredsword_${n}`);
    const r = await measure("surface", "corneredsword", n, 20000);
    assert.ok(!r.died, "alive");
  });
  test(`drw2 deep ${n}: in the lake's open deep water 5 under its top, 6 of 20 air, a drowned at it: alive`, { skip: !ONLY.includes("deep"), timeout: 300_000 }, async () => {
    const air = await inTheDeep();
    console.log(`DRW2 ${ARM} deep ${n}: air ${air} at the start`);
    await summonDrowned(((w) => ({ x: w.x + 0.5, y: w.y, z: w.z + 0.5 }))(toWaterWorld({ x: 24, y: 15, z: 24 })), `drw2_deep_${n}`);
    await ow(`setblock ${DEEP_STONE.x} ${DEEP_STONE.y} ${DEEP_STONE.z} minecraft:water`);
    const r = await measure("surface", "deep", n, 20000);
    assert.ok(!r.died, "alive");
  });
}
