// Round 21g on the server (docs/phases/21g.md): z21a's dragon fight (line 4cf14b9f, test server 1, a world of a random seed,
// vanilla perception). The dragon took 55 minutes: 77 programs of mc.attack(dragon, { atPortal: true }), not one of them a
// finished portal fight, 70 cut by the reflexes (out_of_breath 48, out_of_dragon_reach 15, dodge_fireball 6), the kill at last
// by a plain mc.attack. Every earlier win (z13e to z20c) fought on the one island of the seed mcagent-eval, whose exit portal's
// pillar tops out at 68 (the dragon sat at 68.9 to 69.8); z21a's tops out at 65 (it sat at 65.8 to 66.7), and its ground round
// the portal is flat at 62 and 63 where mcagent-eval's falls from 66 in the west to 61 in the east.
//
// The place: the fixture 21g-z21a-portal (z21a's End, the island's middle from -28 to 28 across and 56 to 80 up, read offline
// from a copy of its region files) laid over the test server's island at its own coordinates in the End, after a fresh dragon
// (the reset of src/eval/setup.ts on the tests' island). The dragon lands where the game's heightmap puts the portal's top, so
// on the laid pillar it sits as in z21a. The test island's middle is read from the client first and laid back at the end.
//
// The fight as the model ran it (11b's drill, dragonWait11b.itest.ts): mc.attack({ name: "ender_dragon" }, { atPortal: true })
// with the reflexes on, the bot in the vanilla profile, z21a's kit (iron armour, a shield, an iron sword, two iron pickaxes,
// food, a water bucket, a few blocks, no bow), no effects; a cut program started again 6 s later (the model took 2 to 20 s);
// the dragon sent down (phase 2) whenever it has flown 35 or more out for 3 s, so that it sits often. 21g2: a program refused for
// being too far from the portal or with the dragon out of sight is followed by a walk back, 14.5 out on the bot's bearing, as a
// model walks (the review of 21g: 35 refusals in a row after the bot was thrown 42 out).
//   LOW21G_ARM    line, perch, nosprint, fixhole, fix21g, fix (default) or server: islandKnobs.on (dragon.ts) and portalFightKnobs
//                 (dragonFight.ts: swingRecheck, shotTurn, sprintGrace, noHole, serverDragon, nearOut; with nearOut breath.ts's
//                 breathKnobs.firstRadius and 21g2's shutWhole and takeoffHold) all off (line), the island's heights only (perch), all but sprintGrace, serverDragon
//                 and nearOut (nosprint), all but noHole, serverDragon and nearOut (fixhole: the fix as the review of 2026-12-07
//                 ran it), all but serverDragon and nearOut (fix21g: 21g's fix as merged, round 21g2's line), all but
//                 serverDragon, which stays at its default, off: the owner kept the vanilla perception (fix), all on (server).
//                 22d (docs/phases/22d.md): fix and server with 22d's knobs too (dragon.ts sittingReachKnobs radius and headTip,
//                 dragonFight.ts portalFightKnobs.lowBreath); line22d: fix without them (21g2's fix as merged, round 22d's line);
//                 every other arm without them
//                 22d2 (docs/phases/22d2.md): fix and server with 22d2's knobs too (breath.ts breathKnobs.noDeeper and stepDown,
//                 fireball.ts sprintKnobs.underCloud, loot.ts gatherKnobs.clearOfClouds, dragonFight.ts
//                 portalFightKnobs.striker); line22d2: fix without them (22d's fix as merged, round 22d2's line); every other
//                 arm without them
//   LOW21G_ISLAND z21a (default): z21a's island laid, LOW21G_SHIFT blocks higher (default 0: its pillar's top at 65); z22d:
//                 z22d's (the fixture 22d-z22d-portal, its pillar's top at 63, the ground at 61 with the pits of its fight);
//                 eval: the test server's own island as it is (the seed mcagent-eval, the top at 68), nothing laid
//   LOW21G_REPS   runs of the fight (default 1), each from a fresh dragon
//   LOW21G_SITS   sittings a run waits for (default 6), LOW21G_LIMIT_S its time (default 480)
//   LOW21G_DRIVE  on (default) or off: the dragon sent down when away, or left to its own rhythm (it strafes and shoots then)
//   LOW21G_LOW    22d: on: the fight as z22d's last (health 8.5, food 9, nothing to eat): no food in the kit, the food bar
//                 drained to 14 or less (no regeneration from 18), the health cut to 10 at the start; LOW21G_LOW_REPS runs
//                 then (default LOW21G_REPS). LOW21G_LOWBREATH=off: portalFightKnobs.lowBreath off in any arm.
//                 LOW21G_LOW_AT=sitting: the health cut to 10 as the first sitting begins, not at the start (at the start
//                 the strafing dragon's first fireball, two hurts of 4 in z22d's pits, left 3 of 6 runs at 2)
//   LOW21G_LEDGE  22d: off: portalFightKnobs.ledgeCloud off in fix and server (the waiting spot clear of a cloud a block below
//                 its ground); the arms fix of 22d's first measurement ran before it was made, as with it off
//   LOW21G_SHIELD 22d2: on (default): the kit's shield in the off hand; off: none, as every run of 21g, 21g2 and 22d had it
//                 (the drill's /clear after the off hand's shield took that too)
//   LOW21G_ENDERMAN 22d2: sitting: an enderman laid at the bot 2 s into each run's first sitting and set on it (a hurt of 1 by
//                 the bot, so it targets the bot as the review's struck it at the head's tip); off (default): none laid
// One MEASURE line a run: the dragon killed or not and when, the sittings with their head hits (its health lost while it sat,
// 6 a hit of the iron sword), the programs and what ended each, the reflexes by name (out_of_breath split into a fresh cloud, a
// lingering one, and the fight's own way out let run), the damage the bot took by kind, deaths; the fight's sprints out of the breath.
// Every hurt of the bot, death or none (the review of 2026-12-07: 45 damage, health down to 6, nothing printed): its time,
// amount and health, where the bot stood, how deep its cell lay below the four beside it ("walls"), the reflex, the program and
// the pathfinder's goal under way, the dragon's phase and the cloud it stood in; and for a cell with walls of 2 or more, how the
// bot came into it. 21g2: a timeline of the first LOW21G_TIMELINE sittings (default 2) and of up to LOW21G_TIMELINE_NO_HIT later
// ones with no swing (default 2): the bot's place, the pathfinder's goal, the head in the eyes' reach, the cloud it stands in,
// the item in hand, the reflex, the dragon's place, its head and the stand under it, at each change; the swings.
// 22d: in the MEASURE line also the dragon's health lost, the sittings with no head hit, the hurts in a cloud (breath) and the
// others, the throws (leave_height), the food eaten, the neutral_swing lines; and each sitting as the fight told it
// (dragonFight.ts "portal_sitting": its seconds, the health it lost, the swings, the head hits, the bot's health, its goals).
// 22d2: in the MEASURE line also the hurts in a fireball's cloud (a cloud while the dragon does not sit), the endermen's blows
// and the seconds from the first blow of each row of them to the bot's first answer (the portal fight's striker fight, a swing
// at an enderman, a reflex about one); the pathfinder's planned way in the 6 s before a hurt in a fireball's cloud.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { Body } from "./body";
import { dragonHead, dragonHeadStand, dragonPhase, isDragon, sittingReachKnobs } from "./dragon";
import { lastBreathSteps, portalFightKnobs } from "./dragonFight";
import { breathClouds, breathKnobs, inCloud } from "./breath";
import { sprintKnobs } from "./fireball";
import { gatherKnobs } from "./loot";
import { islandKnobs } from "./dragon";
import { OPEN, VANILLA, setPerception } from "./perception";
import { entityInReach } from "./vanilla";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { laySite, readClientBox, readSite, unloadSite } from "./testing/siteFixture";

const ARM = (process.env.LOW21G_ARM ?? "fix").trim().toLowerCase();
/** 22d: the fight at low health with nothing to eat (z22d's death). */
const LOW = (process.env.LOW21G_LOW ?? "off").trim().toLowerCase() === "on";
const LOW_AT_SITTING = LOW && (process.env.LOW21G_LOW_AT ?? "start").trim().toLowerCase() === "sitting";
const REPS = Number((LOW ? process.env.LOW21G_LOW_REPS : undefined) ?? process.env.LOW21G_REPS ?? 1);
const WANT_SITS = Number(process.env.LOW21G_SITS ?? 6);
/** 21g2: the sittings a run prints a timeline of (default 2): the bot's place, goal, the head in reach, the clouds, the swings. */
const TIMELINE = Number(process.env.LOW21G_TIMELINE ?? 2);
/** 21g2: and up to this many later sittings of 10 s or more with no swing. */
const TIMELINE_NO_HIT = Number(process.env.LOW21G_TIMELINE_NO_HIT ?? 2);
const LIMIT_S = Number(process.env.LOW21G_LIMIT_S ?? 480);
const DRIVE = (process.env.LOW21G_DRIVE ?? "on").trim().toLowerCase() !== "off";
const ISLAND_SAID = (process.env.LOW21G_ISLAND ?? "z21a").trim().toLowerCase();
const ISLAND = ISLAND_SAID === "eval" ? "eval" : ISLAND_SAID === "z22d" ? "z22d" : "z21a";
/** 22d: the island laid and its pillar's top (z21a's at 65, z22d's at 63); the feet on its ground 2 below that. */
const SITE = ISLAND === "z22d" ? "22d-z22d-portal" : "21g-z21a-portal";
const TOP = ISLAND === "z22d" ? 63 : 65;
/** 22d: the food in the kit (the food the fight eats is what is gone at its end). */
const FOODS = new Set(["cooked_beef", "cooked_porkchop"]);
const SHIFT = Math.round(Number(process.env.LOW21G_SHIFT ?? 0));
/** 22d2: an enderman laid at the bot in each run's first sitting (the coordinator's review of 22d). */
const ENDERMAN = (process.env.LOW21G_ENDERMAN ?? "off").trim().toLowerCase() === "sitting";
/** 22d2: the shield in the off hand (default); off: the kit as 21g's and 22d's runs had it, with no shield. */
const SHIELD = (process.env.LOW21G_SHIELD ?? "on").trim().toLowerCase() !== "off";

/** The fixture laid `dy` higher (a third height of island: the code must not hang on one number). */
function shifted(site: SiteFixture, dy: number): SiteFixture {
  if (dy === 0) return site;
  return { ...site, name: `${site.name}${dy > 0 ? "+" : ""}${dy}`, kept: { ...site.kept, y0: site.kept.y0 + dy, y1: site.kept.y1 + dy }, rows: site.rows.map(([y, z, runs]) => [y + dy, z, runs]) };
}

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const SITTING = new Set([5, 6, 7]);
const r1 = (v: number): number => Math.round(v * 10) / 10;

/** The bot's place and what moved it, every 250 ms. */
interface Sample {
  t: number;
  at: Vec3;
  /** How many blocks high the lowest of the four walls beside its feet' cell is (0 to 3): 2 or more, a pit it cannot step out of. */
  walls: number;
  reflex: string | null;
  program: boolean;
  goal: string;
  phase: number | null;
  cloud: string;
  /** 21g2: the head in the eyes' reach, the goal's target, the dragon's place and its head's stand, the item in hand. */
  reach: boolean;
  target: string;
  dragon: string;
  held: string;
  /** 22d2: the pathfinder's last planned way (its first nodes) and its age. */
  path: string;
}

/** 22d2: the pathfinder's last plan (path_update). */
let lastPlan: { t: number; status: string; nodes: Array<{ x: number; y: number; z: number }> } | null = null;

function wallsAround(at: Vec3): number {
  const feet = Math.floor(at.y + 0.05);
  let least = 3;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let high = 0;
    while (high < 3 && bot.blockAt(new Vec3(Math.floor(at.x) + dx, feet + high, Math.floor(at.z) + dz))?.boundingBox === "block") high++;
    least = Math.min(least, high);
  }
  return least;
}

function sampleNow(body: Body, program: boolean): Sample {
  const at = bot.entity.position.clone();
  const cloud = breathClouds(bot).find((c) => inCloud(c, at));
  const g = (bot.pathfinder as unknown as { goal?: { constructor?: { name?: string }; x?: number; z?: number } | null }).goal;
  const goal = g?.constructor?.name ?? "-";
  const target = g && typeof g.x === "number" && typeof g.z === "number" ? `(${r1(g.x)}, ${r1(g.z)})` : "";
  const d = dragonEntity();
  const reach = d ? entityInReach(bot, { id: d.id + 1 }).ok : false;
  const dragon = d ? `(${r1(d.position.x)}, ${r1(d.position.y)}, ${r1(d.position.z)}) stand (${r1(dragonHeadStand(d).x)}, ${r1(dragonHeadStand(d).z)}) head (${r1(dragonHead(d).x)}, ${r1(dragonHead(d).z)})` : "-";
  const path = lastPlan && goal !== "-" ? `${lastPlan.status} ${lastPlan.nodes.slice(0, 4).map((n) => `${n.x},${n.y},${n.z}`).join(" ")}` : "-";
  return { t: Date.now(), at, walls: wallsAround(at), reflex: body.reflexes.reacting, program, goal, phase: phaseNow(), cloud: cloud ? `${cloud.id}@(${r1(cloud.position.x)}, ${r1(cloud.position.y)}, ${r1(cloud.position.z)}) r${r1(cloud.radius)}` : "-", reach, target, dragon, held: bot.heldItem?.name ?? "hand", path };
}

const sampleLine = (x: Sample, t0: number): string =>
  `${r1((x.t - t0) / 1000)}s at (${r1(x.at.x)}, ${r1(x.at.y)}, ${r1(x.at.z)}) walls ${x.walls} reflex ${x.reflex ?? "-"} program ${x.program ? "on" : "-"} goal ${x.goal} phase ${x.phase ?? "-"} cloud ${x.cloud}`;

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "LowPerchBot" });
  bot.on("error", () => undefined);
});

after(async () => {
  setPerception(bot, OPEN);
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

function dragonEntity(): Entity | null {
  return Object.values(bot.entities).find((e) => isDragon(e) && !!e.position) ?? null;
}

function dragonHealth(dragon: Entity): number | null {
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).ender_dragon?.metadataKeys;
  const at = keys ? keys.indexOf("health") : -1;
  const value = at >= 0 ? (dragon.metadata as unknown[] | undefined)?.[at] : undefined;
  return typeof value === "number" ? value : null;
}

const phaseNow = (): number | null => {
  const d = dragonEntity();
  return d ? dragonPhase(bot, d) : null;
};

/** The feet's height on the ground at (x, z) as the client sees it (from 100 down), 70 when not loaded. */
function standY(x: number, z: number): number {
  for (let y = 100; y > 40; y--) {
    const below = bot.blockAt(new Vec3(x, y - 1, z));
    if (below?.boundingBox === "block" && bot.blockAt(new Vec3(x, y, z))?.boundingBox === "empty" && bot.blockAt(new Vec3(x, y + 1, z))?.boundingBox === "empty") return y;
  }
  return 70;
}

/** The highest bedrock at the portal's middle as the client sees it (the pillar's top), or null. */
function pillarTop(): number | null {
  for (let y = 90; y > 40; y--) if (bot.blockAt(new Vec3(0, y, 0))?.name === "bedrock") return y;
  return null;
}

/** The dragon's phases from the client every 50 ms, with its health. */
function watchDragon(): { stop: () => void; changes: Array<{ t: number; phase: number | null; at: Vec3; health: number | null }>; deadAt: number | null } {
  const changes: Array<{ t: number; phase: number | null; at: Vec3; health: number | null }> = [];
  let last: number | null | undefined;
  const watch = { stop: () => clearInterval(timer), changes, deadAt: null as number | null };
  const timer = setInterval(() => {
    const d = dragonEntity();
    if (!d) return;
    const health = dragonHealth(d);
    if (watch.deadAt === null && health !== null && health <= 0) watch.deadAt = Date.now();
    const phase = dragonPhase(bot, d);
    if (phase !== last) {
      last = phase;
      changes.push({ t: Date.now(), phase, at: d.position.clone(), health: dragonHealth(d) });
    }
  }, 50);
  return watch;
}

test(`21g: the portal fight on ${ISLAND === "eval" ? "the tests' own island (mcagent-eval)" : `${ISLAND}'s island${SHIFT ? ` laid ${SHIFT} higher` : ""}`} (arm ${ARM}, drive ${DRIVE ? "on" : "off"}, ${REPS} run(s))`, async (t) => {
  const fixed = ARM === "fix" || ARM === "server" || ARM === "fix21g" || ARM === "line22d" || ARM === "line22d2";
  const fixed21g2 = ARM === "fix" || ARM === "server" || ARM === "line22d" || ARM === "line22d2";
  islandKnobs.on = ARM !== "line";
  portalFightKnobs.swingRecheck = fixed || ARM === "nosprint" || ARM === "fixhole";
  portalFightKnobs.shotTurn = fixed || ARM === "nosprint" || ARM === "fixhole";
  portalFightKnobs.sprintGrace = fixed || ARM === "fixhole";
  portalFightKnobs.noHole = fixed || ARM === "nosprint";
  portalFightKnobs.serverDragon = ARM === "server";
  // 21g2: the near way out of the breath and back (dragonFight.ts portalFightKnobs.nearOut) and the clouds' growth from their first
  // radius sent (breath.ts breathKnobs.firstRadius): on in fix, server and line22d only; fix21g is 21g's fix as merged.
  portalFightKnobs.nearOut = fixed21g2;
  breathKnobs.firstRadius = fixed21g2;
  // 21g2: the walk in under the head shut whole (portalFightKnobs.shutWhole) and no walk in as it takes off (takeoffHold).
  portalFightKnobs.shutWhole = fixed21g2;
  portalFightKnobs.takeoffHold = fixed21g2;
  // 22d: the sitting reach of its head and neck, the stand at the head's tip, the leave at the breath at low health.
  const fixed22d = ARM === "fix" || ARM === "server" || ARM === "line22d2";
  sittingReachKnobs.radius = fixed22d;
  sittingReachKnobs.headTip = fixed22d;
  portalFightKnobs.lowBreath = fixed22d && (process.env.LOW21G_LOWBREATH ?? "on").trim().toLowerCase() !== "off";
  portalFightKnobs.ledgeCloud = fixed22d && (process.env.LOW21G_LEDGE ?? "on").trim().toLowerCase() !== "off";
  // 22d2: no step deeper into a cloud from its room, no step or dig down into one, no first jump of a sprint under one, no item
  // in one gathered, the striker at hand fought first in the portal fight.
  const fixed22d2 = ARM === "fix" || ARM === "server";
  breathKnobs.noDeeper = fixed22d2;
  breathKnobs.stepDown = fixed22d2;
  sprintKnobs.underCloud = fixed22d2;
  gatherKnobs.clearOfClouds = fixed22d2;
  portalFightKnobs.striker = fixed22d2;
  const site = shifted(readSite(SITE), SHIFT);
  const wantTop = ISLAND === "eval" ? null : TOP + SHIFT;
  const lines: string[] = [];
  for (let rep = 1; rep <= REPS; rep++) {
    await prepareBot(bot, rcon, {
      end: { crystals: false },
      give: [
        { item: "minecraft:iron_sword", count: 1 },
        { item: "minecraft:iron_pickaxe", count: 2 },
        { item: "minecraft:stone_pickaxe", count: 1 },
        { item: "minecraft:end_stone", count: 11 },
        { item: "minecraft:cobbled_deepslate", count: 10 },
        { item: "minecraft:cooked_beef", count: 16 },
        { item: "minecraft:cooked_porkchop", count: 16 },
        { item: "minecraft:water_bucket", count: 1 },
        { item: "minecraft:shield", count: 1 }
      ].filter((g) => !LOW || !FOODS.has(g.item.replace("minecraft:", "")))
    }, undefined, trace);
    for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await rcon.send(`item replace entity ${bot.username} armor.${slot} with minecraft:${item}`);
    // 22d2: the shield cleared first, then one put in the off hand (LOW21G_SHIELD=off: the kit of 21g and 22d). Before, the clear
    // came after it and took the off hand's too (vanilla's /clear reads every slot): every run of 21g's, 21g2's and 22d's drill
    // fought with no shield at all.
    if (SHIELD) {
      await rcon.send(`clear ${bot.username} minecraft:shield`);
      await rcon.send(`item replace entity ${bot.username} weapon.offhand with minecraft:shield`);
    } else {
      await rcon.send(`item replace entity ${bot.username} weapon.offhand with minecraft:shield`);
      await rcon.send(`clear ${bot.username} minecraft:shield`);
    }
    await rcon.send(`effect clear ${bot.username}`);
    setPerception(bot, VANILLA);
    // The tests' island as it is, to lay back; then z21a's (none on the tests' own island).
    const send = (c: string): Promise<string> => inEnd(c);
    const backup = ISLAND === "eval" ? null : readClientBox(bot, site.kept, "the tests' island", "the test server's End as the client saw it before the lay");
    const before = pillarTop();
    if (ISLAND !== "eval") await laySite(send, site);
    for (let wait = 0; wait < 60 && wantTop !== null && pillarTop() !== wantTop; wait++) await sleep(250);
    t.diagnostic(`run ${rep}: the pillar's top ${before} -> ${pillarTop()}`);
    // 22d2: the shield the bot carries (the off hand is slot 45).
    await sleep(500);
    t.diagnostic(`run ${rep}: the off hand ${bot.inventory.slots[45]?.name ?? "empty"}, shields in the inventory ${bot.inventory.items().filter((i) => i.name === "shield").length}`);
    const body = new Body(bot);
    const watch = watchDragon();
    let stop = false;
    let driver: Promise<void> = Promise.resolve();
    const programs: string[] = [];
    const t0 = Date.now();
    let killedAt: number | null = null;
    let lowest = 20;
    const onHealth = (): void => {
      lowest = Math.min(lowest, bot.health);
    };
    bot.on("health", onHealth);
    // The dragon's fireballs, and the turns toward its shots heard (reflexes.ts turnToBigShot's "sound_turn").
    let fireballs = 0;
    let soundTurns = 0;
    const onSpawn = (e: Entity): void => {
      if (e.name === "dragon_fireball") fireballs += 1;
    };
    const onTurn = (): void => {
      soundTurns += 1;
    };
    bot.on("entitySpawn", onSpawn);
    bot.on("sound_turn" as never, onTurn as never);
    const track: Sample[] = [];
    let programOn = false;
    const sampler = setInterval(() => {
      if (bot.entity?.position) track.push(sampleNow(body, programOn));
    }, 100);
    // 21g2: every swing the bot makes (bot.attack), for the timeline. 22d2: and those at an enderman.
    const swings: number[] = [];
    const enderSwings: number[] = [];
    const attack = bot.attack.bind(bot);
    bot.attack = ((target: Entity) => {
      swings.push(Date.now());
      if (target?.name === "enderman") enderSwings.push(Date.now());
      return attack(target);
    }) as typeof bot.attack;
    // 22d2: the endermen's blows on the bot, the portal fight's striker fights, the pathfinder's plans.
    const enderBlows: number[] = [];
    const onHurt = (entity: Entity, source?: Entity): void => {
      if (entity === bot.entity && source?.name === "enderman") enderBlows.push(Date.now());
    };
    const strikers: Array<Record<string, unknown>> = [];
    const onStriker = (data: Record<string, unknown>): void => {
      strikers.push({ at: r1((Date.now() - t0) / 1000), ...data });
    };
    const onPlan = (r: { status: string; path: Array<{ x: number; y: number; z: number }> }): void => {
      lastPlan = { t: Date.now(), status: r.status, nodes: r.path.map((n) => ({ x: n.x, y: n.y, z: n.z })) };
    };
    lastPlan = null;
    bot.on("entityHurt", onHurt);
    bot.on("portal_striker" as never, onStriker as never);
    bot.on("path_update" as never, onPlan as never);
    let walks = 0;
    // 22d: each sitting as the fight told it, the neutral_swing lines, the food at the start.
    const tallies: Array<Record<string, unknown>> = [];
    const onSitting = (data: Record<string, unknown>): void => {
      tallies.push({ at: r1((Date.now() - t0) / 1000), ...data });
    };
    let neutralSwings = 0;
    const onNeutral = (): void => {
      neutralSwings += 1;
    };
    bot.on("portal_sitting" as never, onSitting as never);
    bot.on("neutral_swing" as never, onNeutral as never);
    const food = (): number => bot.inventory.items().filter((i) => FOODS.has(i.name)).reduce((n, i) => n + i.count, 0);
    let foodStart = 0;
    let dragonStart: number | null = null;
    try {
      if (wantTop !== null) assert.equal(pillarTop(), wantTop, "z21a's pillar laid");
      // East of the portal on z21a's ground, where its fight began (7.5, 63, -6.5 and 9.5, 63, -0.5); on the tests' island
      // on its ground there (the low east side); on z22d's at 61 there.
      const startY = ISLAND === "eval" ? standY(9, -1) : TOP - 2 + SHIFT;
      await inEnd(`tp ${bot.username} 9.5 ${startY} -0.5`);
      const until = Date.now() + 8000;
      while (Date.now() < until && !(bot.entity.onGround && Math.abs(bot.entity.position.x - 9.5) < 0.3)) await sleep(100);
      if (LOW) {
        // 22d: the food bar to 14 or less (no regeneration: that needs 18), then the health to 10 by a hurt that armour and
        // effects do not touch.
        await rcon.send(`effect give ${bot.username} minecraft:hunger 30 255 true`);
        const drained = Date.now() + 30000;
        while (Date.now() < drained && bot.food > 14) await sleep(100);
        await rcon.send(`effect clear ${bot.username} minecraft:hunger`);
        if (!LOW_AT_SITTING) {
          for (const kind of ["generic_kill", "out_of_world"]) {
            if (bot.health <= 10.2) break;
            await rcon.send(`damage ${bot.username} ${r1(bot.health - 10)} minecraft:${kind}`);
            await sleep(600);
          }
        }
        t.diagnostic(`run ${rep}: low: health ${r1(bot.health)}, food ${bot.food}${LOW_AT_SITTING ? ", the health to 10 at the first sitting" : ""}`);
      }
      body.reflexes.start();
      foodStart = food();
      const first = dragonEntity();
      dragonStart = first ? dragonHealth(first) : null;
      const cursor = body.events.cursor();
      driver = (async () => {
        let awaySince = 0;
        while (!stop && DRIVE) {
          const d = dragonEntity();
          const ph = phaseNow();
          const away = d && ph !== null && [0, 1, 8, 10].includes(ph) && Math.hypot(d.position.x, d.position.z) > 35;
          if (away) {
            awaySince ||= Date.now();
            if (Date.now() - awaySince > 3000) {
              await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:2}").catch(() => undefined);
              awaySince = 0;
            }
          } else awaySince = 0;
          await sleep(250);
        }
      })();
      // 22d2 (LOW21G_ENDERMAN=sitting): an enderman laid at the bot 2 s into the first sitting, set on it.
      if (ENDERMAN) {
        void (async () => {
          while (!stop && !SITTING.has(phaseNow() ?? -1)) await sleep(100);
          await sleep(2000);
          if (stop) return;
          const laid = await inEnd(`execute at ${bot.username} run summon minecraft:enderman ~ ~ ~`).catch((e: unknown) => String(e));
          await sleep(250);
          const set = await inEnd(`execute at ${bot.username} run damage @e[type=minecraft:enderman,sort=nearest,limit=1] 1 minecraft:player_attack by ${bot.username}`).catch((e: unknown) => String(e));
          const p = bot.entity.position;
          t.diagnostic(`run ${rep}: an enderman laid at the bot (${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)}) at ${r1((Date.now() - t0) / 1000)} s, health ${r1(bot.health)}: ${String(laid).trim().slice(0, 60)}; ${String(set).trim().slice(0, 60)}`);
        })();
      }
      // 22d (LOW21G_LOW_AT=sitting): the health cut to 10 as the first sitting begins.
      if (LOW_AT_SITTING) {
        void (async () => {
          while (!stop && !SITTING.has(phaseNow() ?? -1)) await sleep(100);
          if (stop) return;
          for (const kind of ["generic_kill", "out_of_world"]) {
            if (bot.health <= 10.2) break;
            await rcon.send(`damage ${bot.username} ${r1(bot.health - 10)} minecraft:${kind}`).catch(() => undefined);
            await sleep(600);
          }
          t.diagnostic(`run ${rep}: low at the first sitting (${r1((Date.now() - t0) / 1000)} s): health ${r1(bot.health)}, food ${bot.food}`);
        })();
      }
      const sittingsDone = (): number => watch.changes.filter((c, i) => c.phase !== null && !SITTING.has(c.phase) && i > 0 && SITTING.has(watch.changes[i - 1].phase ?? -1)).length;
      const deadline = Date.now() + LIMIT_S * 1000;
      let deaths = 0;
      while (sittingsDone() < WANT_SITS && Date.now() < deadline && dragonEntity()) {
        const started = Date.now();
        const left = Math.max(5000, deadline - Date.now());
        programOn = true;
        const result = await body.runProgram(`return await mc.attack({ name: "ender_dragon", maxDistance: 300 }, { atPortal: true, timeoutMs: ${left} });`, { timeoutMs: Math.min(600000, left + 5000) }).finally(() => {
          programOn = false;
        });
        const why = result.status === "ok" ? `ok ${JSON.stringify(result.value).slice(0, 120)}` : (result.error?.message ?? "").replace(/^aborted: the program was interrupted: /, "").slice(0, 90);
        programs.push(`${r1((started - t0) / 1000)}s ${result.status} after ${r1((Date.now() - started) / 1000)} s: ${why}`);
        if (body.events.since(cursor).some((e) => e.type === "death")) {
          deaths = body.events.since(cursor).filter((e) => e.type === "death").length;
          break;
        }
        if (!dragonEntity() || (result.status === "ok" && /"killed"/.test(JSON.stringify(result.value)))) break;
        if (sittingsDone() >= WANT_SITS || Date.now() >= deadline) break;
        await sleep(6000);
        // 21g2 (the coordinator's review of 21g): refused for being too far or with the dragon out of sight, the model walks back
        // to the island's ground by the portal, in the open, before it tries again; the drill as it: 14.5 out on the bot's bearing
        // (the fight's waiting ring), a bearing further round each time it is refused there again.
        if (result.status !== "ok" && /starts on the island's ground within|no ender_dragon in sight/.test(result.error?.message ?? "")) {
          const p = bot.entity.position;
          const bearing = Math.atan2(p.z, p.x) + (Math.hypot(p.x, p.z) < 17 ? (walks % 8) * (Math.PI / 4) : 0);
          const x = Math.round(Math.cos(bearing) * 14.5 * 10) / 10;
          const z = Math.round(Math.sin(bearing) * 14.5 * 10) / 10;
          walks += 1;
          const walked = await body.runProgram(`return await mc.goTo({ x: ${x}, z: ${z} }, { range: 2, timeoutMs: 60000 });`, { timeoutMs: 65000 });
          programs.push(`${r1((Date.now() - t0) / 1000)}s walk back to (${x}, ${z}): ${walked.status}${walked.status === "ok" ? "" : ` ${(walked.error?.message ?? "").slice(0, 60)}`}`);
          if (body.events.since(cursor).some((e) => e.type === "death")) {
            deaths = body.events.since(cursor).filter((e) => e.type === "death").length;
            break;
          }
        }
      }
      // 22d: a death the loop did not stop for (the program ended by it with the dragon gone from the client: the bot respawned
      // in the overworld) counted too, and the dragon gone so not taken for a kill (z22d's low-health arm, runs 1 and 3).
      deaths = body.events.since(cursor).filter((e) => e.type === "death").length;
      // Killed: its dying phase (9) or its health at 0 seen, else gone from the client with the bot alive.
      const dying = watch.changes.find((c) => c.phase === 9 || (c.health !== null && c.health <= 0));
      if (watch.deadAt !== null) killedAt = watch.deadAt;
      else if (dying) killedAt = dying.t;
      else if (!dragonEntity() && deaths === 0) killedAt = Date.now();
      // Each sitting: its length, its phases, the health it lost (6 a head hit), the programs' cuts in it.
      const sittings: string[] = [];
      let hits = 0;
      for (let i = 0; i < watch.changes.length; i++) {
        const c = watch.changes[i];
        if (c.phase === null || !SITTING.has(c.phase) || (i > 0 && SITTING.has(watch.changes[i - 1].phase ?? -1))) continue;
        let j = i;
        while (j + 1 < watch.changes.length && SITTING.has(watch.changes[j + 1].phase ?? -1)) j++;
        const end = watch.changes[j + 1];
        const lost = c.health !== null && end && end.health !== null ? c.health - end.health : 0;
        const head = Math.max(0, Math.round(lost / 6));
        hits += head;
        sittings.push(`${r1((c.t - t0) / 1000)}s ${end ? r1((end.t - c.t) / 1000) : "?"}s y${r1(c.at.y)} (${watch.changes.slice(i, j + 1).map((x) => x.phase).join("")}) ${head}h`);
      }
      const events = body.events.since(cursor);
      const reflexes = new Map<string, number>();
      for (const e of events) {
        if (e.type !== "reflex") continue;
        const name = e.name === "out_of_breath" ? (/fresh cloud/.test(e.detail) ? "out_of_breath:fresh" : /left to the program/.test(e.detail) ? "out_of_breath:left" : "out_of_breath:other") : e.name;
        reflexes.set(name, (reflexes.get(name) ?? 0) + 1);
      }
      const cuts = new Map<string, number>();
      for (const p of programs) {
        const m = /reflex (\w+)/.exec(p);
        const k = m ? m[1] : p.includes(" ok ") ? "ok" : p.includes(" error ") ? "error" : p.includes(" timeout ") ? "timeout" : "other";
        cuts.set(k, (cuts.get(k) ?? 0) + 1);
      }
      const damage = events.filter((e) => e.type === "damage").reduce((n, e) => n + (e as { amount: number }).amount, 0);
      const last = dragonEntity();
      // 22d: the health it lost, the sittings with no head hit, the hurts in a cloud, the throws, the food eaten.
      const healthEnd = last ? dragonHealth(last) : 0;
      const lost = dragonStart !== null && healthEnd !== null ? r1(dragonStart - healthEnd) : "?";
      const noHit = sittings.filter((x) => / 0h$/.test(x)).length;
      const sampleNear = (time: number): Sample | null => [...track].reverse().find((x) => x.t <= time) ?? track[0] ?? null;
      const hurtList = events.filter((e) => e.type === "damage");
      const breathHits = hurtList.filter((e) => (sampleNear(e.t)?.cloud ?? "-") !== "-").length;
      const throws = reflexes.get("leave_height") ?? 0;
      // 22d2: the hurts in a fireball's cloud (in a cloud while the dragon does not sit); the endermen's blows in rows (10 s apart
      // or more) and the seconds from each row's first blow to the bot's first answer after it.
      const fireballHits = hurtList.filter((e) => { const x = sampleNear(e.t); return !!x && x.cloud !== "-" && !SITTING.has(x.phase ?? -1); }).length;
      const enderReflexes = events.filter((e) => e.type === "reflex" && /enderman/.test((e as { detail?: string }).detail ?? "")).map((e) => ({ t: e.t, what: `reflex ${(e as { name: string }).name}` }));
      const answers = [...strikers.filter((s) => s.name === "enderman").map((s) => ({ t: Number(s.startedAt), what: "the fight's striker fight" })), ...enderSwings.map((t) => ({ t, what: "a swing" })), ...enderReflexes].sort((a, b) => a.t - b.t);
      const rows: string[] = [];
      const answerSeconds: number[] = [];
      for (let i = 0; i < enderBlows.length; i++) {
        if (i > 0 && enderBlows[i] - enderBlows[i - 1] < 10000) continue;
        let j = i;
        while (j + 1 < enderBlows.length && enderBlows[j + 1] - enderBlows[j] < 10000) j++;
        const answer = answers.find((a) => a.t >= enderBlows[i] - 50);
        if (answer) answerSeconds.push(r1((answer.t - enderBlows[i]) / 1000));
        rows.push(`${j - i + 1} blows ${r1((enderBlows[i] - t0) / 1000)}s to ${r1((enderBlows[j] - t0) / 1000)}s, answered ${answer ? `${r1((answer.t - enderBlows[i]) / 1000)} s after the first by ${answer.what}` : "never"}`);
      }
      const foodUsed = deaths > 0 ? "died" : String(foodStart - food());
      const measure = `MEASURE 21g island=${ISLAND}${SHIFT > 0 ? `+${SHIFT}` : SHIFT < 0 ? `${SHIFT}` : ""} arm=${ARM}${LOW ? `-low${LOW_AT_SITTING ? "sit" : ""}${portalFightKnobs.lowBreath ? "" : "-nolowbreath"}` : ""}${fixed22d && !portalFightKnobs.ledgeCloud ? "-noledge" : ""} drive=${DRIVE ? "on" : "off"} run=${rep} killed=${killedAt !== null ? `${r1((killedAt - t0) / 1000)}s` : "no"} dragonHealth=${last ? dragonHealth(last) : "gone"} sittings=${sittings.length} headHits=${hits} programs=${programs.length} cuts=${[...cuts].map(([k, v]) => `${k}:${v}`).join(",")} reflexes=${[...reflexes].map(([k, v]) => `${k}:${v}`).join(",")} damage=${r1(damage)} fireballs=${fireballs} soundTurns=${soundTurns} deaths=${deaths} lowestHealth=${r1(lowest)} swings=${swings.length} walks=${walks} lost=${lost} noHitSittings=${noHit} breathHits=${breathHits} otherHits=${hurtList.length - breathHits} throws=${throws} foodUsed=${foodUsed} neutralSwings=${neutralSwings} fireballHits=${fireballHits} endermanBlows=${enderBlows.length} endermanAnswerS=${answerSeconds.join("/") || "-"} strikerFights=${strikers.length} seconds=${r1((Date.now() - t0) / 1000)}`;
      lines.push(measure);
      t.diagnostic(measure);
      t.diagnostic(`sittings: ${sittings.join(" | ")}`);
      t.diagnostic(`portal sittings (22d): ${tallies.map((x) => JSON.stringify(x)).join(" | ").slice(0, 8000)}`);
      if (enderBlows.length > 0 || strikers.length > 0) t.diagnostic(`endermen (22d2): ${rows.join(" | ") || "no blow"}; the fight's striker fights: ${strikers.map((x) => JSON.stringify(x)).join(" | ").slice(0, 3000) || "none"}`);
      t.diagnostic(`programs: ${programs.join(" | ")}`);
      t.diagnostic(`reflex lines: ${events.filter((e) => e.type === "reflex" && ["out_of_breath", "out_of_dragon_reach", "dodge_fireball", "charge_hole"].includes((e as { name: string }).name)).map((e) => `${r1((e.t - t0) / 1000)}s ${(e as { name: string }).name}: ${(e as { detail: string }).detail.slice(0, 140)}`).join(" | ").slice(0, 6000)}`);
      t.diagnostic(`breath sprints (the last 20, s since the epoch; the run began at ${r1(t0 / 1000)}): ${lastBreathSteps(bot).join(" | ")}`);
      // 21g2: a timeline of the first sittings: a line where the phase, the goal, the head's reach, the cloud or the hand changes,
      // and each swing.
      // Also up to TIMELINE_NO_HIT sittings of 10 s or more with no swing after those.
      const starts = watch.changes.filter((c, i) => c.phase !== null && SITTING.has(c.phase) && !(i > 0 && SITTING.has(watch.changes[i - 1].phase ?? -1)));
      const endOf = (start: (typeof watch.changes)[number]): number => {
        let j = watch.changes.indexOf(start);
        while (j + 1 < watch.changes.length && SITTING.has(watch.changes[j + 1].phase ?? -1)) j++;
        return watch.changes[j + 1]?.t ?? Date.now();
      };
      const noSwing = starts.slice(TIMELINE).filter((s) => endOf(s) - s.t >= 10000 && !swings.some((w) => w >= s.t && w <= endOf(s))).slice(0, TIMELINE_NO_HIT);
      for (const start of [...starts.slice(0, TIMELINE), ...noSwing]) {
        const k = starts.indexOf(start);
        const end = endOf(start);
        const from = start.t - 3000;
        const to = end + 3000;
        const out: string[] = [];
        let key = "";
        for (const x of track) {
          if (x.t < from || x.t > to) continue;
          const next = `${x.phase} ${x.goal} ${x.reach} ${x.cloud.split("@")[0]} ${x.held} ${x.reflex ?? "-"}`;
          if (next === key) continue;
          key = next;
          out.push(`${r1((x.t - t0) / 1000)}s (${r1(x.at.x)}, ${r1(x.at.y)}, ${r1(x.at.z)}) ph${x.phase ?? "-"} ${x.goal}${x.target} reach ${x.reach ? "yes" : "no"} cloud ${x.cloud} hand ${x.held} reflex ${x.reflex ?? "-"} dragon ${x.dragon}`);
        }
        const hit = swings.filter((w) => w >= from && w <= to).map((w) => r1((w - t0) / 1000));
        t.diagnostic(`timeline of sitting ${k + 1} (${r1((start.t - t0) / 1000)}s to ${r1((end - t0) / 1000)}s), swings at ${hit.join(", ") || "none"}: ${out.join(" | ")}`);
      }
      // Every hurt, with the sample at it (the last one before), and how the bot came into a pit it was hurt in.
      const sampleAt = (time: number): Sample | null => [...track].reverse().find((x) => x.t <= time) ?? track[0] ?? null;
      const hurts = events.filter((e) => e.type === "damage") as Array<{ t: number; amount: number; health: number }>;
      t.diagnostic(`hurts (${hurts.length}, ${r1(damage)} in all): ${hurts.map((e) => { const x = sampleAt(e.t); return `-${e.amount} to ${e.health} ${x ? sampleLine({ ...x, t: e.t }, t0) : "no sample"}`; }).join(" | ").slice(0, 8000)}`);
      const cellOf = (x: Sample): string => `${Math.floor(x.at.x)},${Math.floor(x.at.y + 0.05)},${Math.floor(x.at.z)}`;
      const pits = new Set<string>();
      for (const e of hurts) {
        const x = sampleAt(e.t);
        if (!x || x.walls < 2 || pits.has(cellOf(x))) continue;
        pits.add(cellOf(x));
        const i = track.indexOf(x);
        let j = i;
        while (j > 0 && cellOf(track[j - 1]) === cellOf(x)) j--;
        t.diagnostic(`into the pit cell (${cellOf(x)}) hurt in: ${track.slice(Math.max(0, j - 8), j + 2).map((y) => sampleLine(y, t0)).join(" | ")}`);
      }
      // 22d: a hurt in a cloud while the dragon does not sit (a fireball's): the 6 s before its first hurt, with the goal's target
      // (21g2's question 8: the waiting spot in a fireball's cloud; the line's run 4 on z22d's island, 3 hurts of 4).
      const fireSeen = new Set<string>();
      for (const e of hurts) {
        const x = sampleAt(e.t);
        if (!x || x.cloud === "-" || SITTING.has(x.phase ?? -1)) continue;
        const id = x.cloud.split("@")[0];
        if (fireSeen.has(id)) continue;
        fireSeen.add(id);
        const out: string[] = [];
        let key = "";
        for (const y of track) {
          if (y.t < e.t - 6000 || y.t > e.t) continue;
          const next = `${y.goal}${y.target} ${y.cloud.split("@")[0]} ${y.reflex ?? "-"} ${Math.floor(y.at.x)},${Math.floor(y.at.z)} ${y.path}`;
          if (next === key) continue;
          key = next;
          out.push(`${r1((y.t - t0) / 1000)}s (${r1(y.at.x)}, ${r1(y.at.y)}, ${r1(y.at.z)}) ${y.goal}${y.target} cloud ${y.cloud} reflex ${y.reflex ?? "-"} phase ${y.phase ?? "-"} way ${y.path}`);
        }
        t.diagnostic(`into the cloud ${id} out of a sitting (hurt at ${r1((e.t - t0) / 1000)}s): ${out.join(" | ").slice(-4000)}`);
      }
      // A death: its record, the damage before it and the last reflexes in full (fixN run 2 lost the walk's "next step" to the cut).
      const death = events.find((e) => e.type === "death");
      if (death) {
        const before = events.filter((e) => e.t <= death.t && death.t - e.t < 30000);
        t.diagnostic(`death: ${r1((death.t - t0) / 1000)}s ${JSON.stringify(death)}`);
        t.diagnostic(`damage before it: ${before.filter((e) => e.type === "damage").map((e) => `${r1((e.t - t0) / 1000)}s -${(e as { amount: number }).amount} to ${(e as { health: number }).health}`).join(", ")}`);
        t.diagnostic(`reflexes before it: ${before.filter((e) => e.type === "reflex").map((e) => `${r1((e.t - t0) / 1000)}s ${(e as { name: string }).name}: ${(e as { detail: string }).detail}`).join(" | ")}`);
      }
    } finally {
      clearInterval(sampler);
      bot.attack = attack;
      bot.removeListener("health", onHealth);
      bot.removeListener("entitySpawn", onSpawn);
      bot.removeListener("sound_turn" as never, onTurn as never);
      bot.removeListener("portal_sitting" as never, onSitting as never);
      bot.removeListener("neutral_swing" as never, onNeutral as never);
      bot.removeListener("entityHurt", onHurt);
      bot.removeListener("portal_striker" as never, onStriker as never);
      bot.removeListener("path_update" as never, onPlan as never);
      stop = true;
      await driver;
      watch.stop();
      body.reflexes.stop();
      // The tests' island back: the clouds, fireballs and drops gone, then its blocks.
      for (const type of ["area_effect_cloud", "dragon_fireball", "item"]) await inEnd(`kill @e[type=minecraft:${type},x=0,y=64,z=0,distance=..60]`).catch(() => undefined);
      // 22d2: the enderman laid (LOW21G_ENDERMAN) not left for the next run.
      if (ENDERMAN) await inEnd("kill @e[type=minecraft:enderman,x=0,y=64,z=0,distance=..60]").catch(() => undefined);
      await inEnd(`tp ${bot.username} 100.5 49 0.5`).catch(() => undefined);
      if (backup) {
        await laySite(send, backup);
        await unloadSite(send, site);
      }
      setPerception(bot, OPEN);
    }
  }
  t.diagnostic(lines.join("\n"));
  assert.ok(lines.length === REPS);
});
