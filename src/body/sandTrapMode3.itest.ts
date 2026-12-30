// Round mode3 (docs/phases/mode3.md): a warden of the game's own, called by a sculk shrieker's fourth warning, walled in
// where it comes out of the ground and buried in sand (the owner, 2026-12-20, translated: "go at the kill, by sand"). mode1b measured a
// warden set into a shaft of stone by command; here the warden comes out where the game puts it, and the probes say what a
// body has to do and how long it has. Each probe is one MEASURE line; they assert only that their warden was there. Read
// the lines, not the green.
// The game's facts, the blocks set by command, the bot no part of the measure but where said:
//  - "emerge": the bot in survival mode 4 blocks from the shrieker, still: where the warden comes out (from the shrieker,
//    and in its cell), and its pose, anger and place every 250 ms for 45 s.
//  - "ring2", "ring3": a ring of wool on the four sides of the cell it comes out in, 2 and 3 high, set as it appears; the
//    bot in creative mode (not noticed). Whether it gets out; then three blocks of sand let fall into its cell; its health
//    and place until it is dead or gone, and whether its sculk catalyst lies there.
//  - "stay": ring2's site with the bot in survival mode, still, 12 blocks from the warden (in its smell, out of the 6 at
//    which a sniff angers it): is it kept from going back into the ground, and its anger.
//  - "poke": the same, the bot jumping once on the spot every 45 s (one landing it hears): the same questions, how long
//    until it is dead, and where its sculk catalyst lies.
//  - "deaf": ring2's site, the bot in survival mode about 8 blocks from the warden, jumping once while it comes out, once
//    while it sniffs and once after: its anger after each landing (does it hear while it comes out).
//  - "sandonly": no ring; three sand let fall into its cells 3 s after it appeared, the bot still 12 blocks off: does the
//    sand alone keep it in its cell.
//  - "handsEarly", "handsLate": the ring 2 high on three sides and a column of wool 4 high on the fourth, set by command as
//    it appears; the bot on the column's top with sand, setting three sand over the warden's head by its own hands
//    (mc.place, leaning out over the edge), while it comes out (early) or after its first sniff (late): how long each
//    takes, the warden's anger after each, and what the warden does to a bot that stays up there for 40 s more.
//  - "stayFar": as "stay", the bot still in the arena's corner farthest from the warden (16 blocks and more, out of its
//    boom's 15): is it kept there too.
//  - "trigger": no sensor; the bot sneaks onto the shrieker, walks onto it, and jumps on it, 11 s apart: which of them
//    makes it shriek.
// The skill (sandTrap.ts mc.buryWarden), the body's own hands, the reflexes on, no effect on the bot:
//  - "skill": the bot 2 blocks from the shrieker with 16 wool and 6 sand, one call of mc.buryWarden with a program limit
//    of 600 s: when the ring was closed and the sand in (read off the blocks), the warden's anger, the booms, the bot's
//    hurts, the call's result, the sculk catalysts carried, the wardens left.
//  - "skillLine": the same with trapPhaseKnobs.standBack off (the reflexes as ever while the skill runs).
//  - "skillVeins": the skill on a floor with a sculk vein in every cell within 7 blocks of the shrieker.
//  - "second": a warden walled in and buried by command, then the bot (its warnings at 4) on the shrieker for 60 s: the
//    shrieks counted (world event 3007) and the wardens there (whether a shriek brings a second one while one is out).
//  - "vein": what a hand's block does to a sculk vein lying on the floor (mc.place of wool into its cell), and to a
//    carpet: whether a ring's cell that holds one can be set.
//  - "anger": the same ring, the bot in survival mode 3 blocks from it: the warden's anger as the client reads it after a
//    block of wool set, of cobblestone, of sand, and after the bot's own sneaking and walking steps.
// Env: MODE3 (a comma list of the probes; default emerge,anger); MODE3_REPS (how often "skill" runs, default 1).
// Run: MODE3=emerge,anger npm run test:file -- src/body/sandTrapMode3.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { POSE, SHRIEK_EVENT, readWarden } from "./deepDark";
import { soundName } from "./hearing";
import { forgetTrap } from "./sandTrap";
import { openArena, type Arena } from "./testing/arena";
import { trapPhaseKnobs } from "./trapPhase";
import { sleep } from "./testing/helpers";

const ASKED = (process.env.MODE3 ?? "emerge,anger").split(",").map((p) => p.trim());
const skip = (probe: string): { skip: boolean } => ({ skip: !ASKED.includes(probe) });
let arena: Arena;

before(async () => {
  arena = await openArena("Mode3Bot");
});
after(async () => {
  await arena?.cmd("execute in minecraft:overworld run kill @e[type=minecraft:warden]").catch(() => undefined);
  await arena?.cmd("effect clear {bot}").catch(() => undefined);
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.close();
});

const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const xyz = (p: Vec3Like): string => `${p.x} ${p.y} ${p.z}`;
const WARDEN = "@e[type=minecraft:warden,limit=1,sort=nearest]";
const SHRIEKER = (): Vec3Like => arena.at(0, 0, 0);
const SENSOR = (): Vec3Like => arena.at(0, 0, 2);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const poseName = (pose: number | undefined): string => (pose === POSE.EMERGING ? "emerging" : pose === POSE.SNIFFING ? "sniffing" : pose === POSE.ROARING ? "roaring" : pose === POSE.DIGGING ? "digging" : String(pose ?? "?"));

const wardenOf = (): Entity | undefined => Object.values(arena.bot.entities).find((e) => e.name === "warden" && e.isValid);

async function health(): Promise<number | null> {
  const m = /entity data: (-?\d+(?:\.\d+)?)/.exec(await world(`execute positioned ${xyz(SHRIEKER())} run data get entity ${WARDEN} Health`).catch(() => ""));
  return m ? Number(m[1]) : null;
}

async function placeOf(): Promise<Vec3 | null> {
  const m = /entity data: \[(-?[\d.]+)d?, (-?[\d.]+)d?, (-?[\d.]+)d?\]/.exec(await world(`execute positioned ${xyz(SHRIEKER())} run data get entity ${WARDEN} Pos`).catch(() => ""));
  return m ? new Vec3(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

/** The site: the shrieker in the arena's middle, a sensor 2 from it, the bot `from`; the last probe's warden gone. */
async function lay(from: Vec3Like, mode: "survival" | "creative"): Promise<void> {
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  await world(`setblock ${xyz(SHRIEKER())} minecraft:sculk_shrieker[can_summon=true]`);
  await world(`setblock ${xyz(SENSOR())} minecraft:sculk_sensor`);
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await arena.cmd(`tp {bot} ${from.x + 0.5} ${from.y} ${from.z + 0.5}`);
  await sleep(1500);
  void mode;
}

/**
 * Jumps on the spot until a warden comes out (each landing is heard by the sensor; a warning counts once in ten seconds, and
 * the count stays with the player from probe to probe). The entity, how many jumps it took, and when it appeared.
 */
async function callWarden(): Promise<{ entity: Entity; jumps: number; at: number }> {
  const { bot } = arena;
  for (let jumps = 1; jumps <= 6; jumps++) {
    bot.setControlState("jump", true);
    await sleep(120);
    bot.setControlState("jump", false);
    const until = Date.now() + 10_600;
    while (Date.now() < until) {
      const entity = wardenOf();
      if (entity) return { entity, jumps, at: Date.now() };
      await sleep(50);
    }
  }
  throw new Error("no warden came after six jumps");
}

/** A ring of `block` on the four sides of `cell`, `high` blocks. */
async function ring(cell: Vec3Like, high: number, block: string): Promise<void> {
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) await world(`fill ${cell.x + dx} ${cell.y} ${cell.z + dz} ${cell.x + dx} ${cell.y + high - 1} ${cell.z + dz} minecraft:${block}`);
}

test("mode3 emerge: where a called warden comes out, and its pose, anger and place for 45 s", skip("emerge"), async () => {
  await lay(arena.at(-4, 0, 0), "survival");
  const { bot } = arena;
  const called = await callWarden();
  const first = called.entity.position.clone();
  const shrieker = SHRIEKER();
  const series: string[] = [];
  let last = "";
  const poses: Array<[number, string]> = [];
  const from = called.at;
  while (Date.now() - from < 45_000) {
    const entity = wardenOf();
    if (!entity) {
      series.push(`${r1((Date.now() - from) / 1000)} gone`);
      break;
    }
    const read = readWarden(bot, entity);
    const pose = poseName(read.pose);
    if (pose !== last) poses.push([r1((Date.now() - from) / 1000), pose]);
    last = pose;
    if (series.length % 8 === 0) series.push(`${r1((Date.now() - from) / 1000)} ${pose} anger ${read.anger ?? "?"} at (${r1(entity.position.x - shrieker.x)},${r1(entity.position.y - shrieker.y)},${r1(entity.position.z - shrieker.z)})`);
    else series.push("");
    await sleep(250);
  }
  console.log(
    `MEASURE mode3 emerge ${JSON.stringify({ gameMode: bot.game.gameMode, jumps: called.jumps, cameOut: { fromShrieker: [r2(first.x - shrieker.x), r2(first.y - shrieker.y), r2(first.z - shrieker.z)], inCell: [r2(first.x - Math.floor(first.x)), r2(first.z - Math.floor(first.z))] }, poses, series: series.filter(Boolean), botHealth: bot.health, botAt: [r1(bot.entity.position.x - shrieker.x), r1(bot.entity.position.z - shrieker.z)] })}`
  );
  assert.ok(first, "the warden was there");
});

async function ringed(high: number, botIs: "away" | "still" | "jumps" | "far" = "away", sandAfterMs = 32_000): Promise<void> {
  await lay(arena.at(-4, 0, 0), "survival");
  const { bot } = arena;
  const called = await callWarden();
  const at = called.entity.position.clone();
  const cell = { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) };
  await ring(cell, high, "white_wool");
  const ringMs = Date.now() - called.at;
  const booms: number[] = [];
  const angers: string[] = [];
  let lowest = 20;
  if (botIs === "away") {
    // Out of the measure: creative, at the arena's far corner.
    await arena.cmd("effect clear {bot}");
    await arena.cmd("gamemode creative {bot}");
    await arena.cmd(`tp {bot} ${arena.at(-11, 0, -11).x + 0.5} ${arena.at(-11, 0, -11).y} ${arena.at(-11, 0, -11).z + 0.5}`);
  } else if (botIs === "far") {
    // In survival mode in the arena's corner farthest from its cell.
    const mid = SHRIEKER();
    const corner = { x: mid.x + (cell.x >= mid.x ? -11 : 11), y: cell.y, z: mid.z + (cell.z >= mid.z ? -11 : 11) };
    await arena.cmd(`tp {bot} ${corner.x + 0.5} ${corner.y} ${corner.z + 0.5}`);
  } else {
    // In survival mode 12 blocks from its cell, toward the arena's middle and past it.
    const mid = SHRIEKER();
    const [ux, uz] = [cell.x - mid.x, cell.z - mid.z];
    const len = Math.hypot(ux, uz) || 1;
    const stand = { x: Math.round(cell.x - (12 * ux) / len), y: cell.y, z: Math.round(cell.z - (12 * uz) / len) };
    await arena.cmd(`tp {bot} ${stand.x + 0.5} ${stand.y} ${stand.z + 0.5}`);
  }
  const from = called.at;
  const onSound = (packet: { sound?: unknown; soundId?: number }): void => {
    if ((soundName(bot, packet.sound as never, packet.soundId) ?? "") === "entity.warden.sonic_boom") booms.push(r1((Date.now() - from) / 1000));
  };
  bot._client.on("sound_effect", onSound);
  let lastJump = Date.now();
  let lastAnger = "";
  const beside = setInterval(() => {
    lowest = Math.min(lowest, bot.health);
    const entity = wardenOf();
    if (entity) {
      const w = readWarden(bot, entity);
      const now = `${poseName(w.pose)} ${w.anger ?? 0}`;
      // Kept when the pose changes or the anger rose.
      const rose = (w.anger ?? 0) > Number(lastAnger.split(" ")[1] ?? 0);
      if (now.split(" ")[0] !== lastAnger.split(" ")[0] || rose) angers.push(`${r1((Date.now() - from) / 1000)} ${now}`);
      lastAnger = now;
    }
    if (botIs === "jumps" && Date.now() - lastJump >= 45_000) {
      lastJump = Date.now();
      angers.push(`${r1((Date.now() - from) / 1000)} JUMP`);
      bot.setControlState("jump", true);
      setTimeout(() => bot.setControlState("jump", false), 120);
    }
  }, 250);
  const sec = (): number => r1((Date.now() - from) / 1000);
  const track: string[] = [];
  const note = async (what: string): Promise<{ h: number | null; p: Vec3 | null }> => {
    const [h, p] = [await health(), await placeOf()];
    track.push(`${sec()} ${what}: health ${h}, at ${p ? `(${r2(p.x - cell.x)},${r2(p.y - cell.y)},${r2(p.z - cell.z)})` : "none"}`);
    return { h, p };
  };
  // The ring alone, until the sand: by default until it has come out, sniffed and had 20 s to walk.
  while (Date.now() - from < sandAfterMs) {
    await sleep(4000);
    await note("ringed");
  }
  const inRing = await placeOf();
  const stayed = !!inRing && Math.floor(inRing.x) === cell.x && Math.floor(inRing.z) === cell.z;
  // Three blocks of sand into its cell from above the ring.
  for (let i = 0; i < 3; i++) {
    await world(`setblock ${cell.x} ${cell.y + 6} ${cell.z} minecraft:sand`);
    await sleep(2000);
  }
  const column: string[] = [];
  for (let dy = 0; dy <= 3; dy++) column.push(/Test passed/.test(await world(`execute if block ${cell.x} ${cell.y + dy} ${cell.z} minecraft:sand`)) ? "sand" : "other");
  const sandAt = sec();
  let end = "alive";
  let reads = 0;
  for (;;) {
    await sleep(5000);
    reads += 1;
    const h = await health();
    if (h === null) {
      end = "gone";
      break;
    }
    if (reads % 6 === 0) await note("buried");
    if (Date.now() - from > 360_000) break;
  }
  clearInterval(beside);
  bot._client.removeListener("sound_effect", onSound);
  await sleep(1500);
  const catalyst = await world(`execute positioned ${xyz(cell)} if entity @e[type=minecraft:item,nbt={Item:{id:"minecraft:sculk_catalyst"}},distance=..8]`);
  const item = Object.values(bot.entities).find((e) => e.name === "item" && e.position.distanceTo(new Vec3(cell.x + 0.5, cell.y, cell.z + 0.5)) < 8);
  const itemAt = item ? [r2(item.position.x - cell.x), r2(item.position.y - cell.y), r2(item.position.z - cell.z)] : null;
  const columnAfter: string[] = [];
  for (let dy = 0; dy <= 4; dy++) columnAfter.push(/Test passed/.test(await world(`execute if block ${cell.x} ${cell.y + dy} ${cell.z} minecraft:sand`)) ? "sand" : "other");
  const botOff = r1(bot.entity.position.distanceTo(new Vec3(cell.x + 0.5, cell.y, cell.z + 0.5)));
  console.log(
    `MEASURE mode3 ${botIs === "away" ? `ring${high}` : botIs === "still" ? "stay" : botIs === "far" ? "stayFar" : "poke"} ${JSON.stringify({ gameMode: bot.game.gameMode, jumps: called.jumps, ringHigh: high, ringSetAfterMs: ringMs, inCell: [r2(at.x - cell.x), r2(at.z - cell.z)], stayedInRing: stayed, column, sandInAtS: sandAt, end, endAtS: sec(), catalystNear: catalyst, itemAt, columnAfter, botOff, booms, botLowest: lowest, angers, track })}`
  );
  await arena.cmd("gamemode survival {bot}");
}

test("mode3 ring2: a called warden in a ring of wool 2 high, then buried in sand", skip("ring2"), () => ringed(2));
test("mode3 ring3: a called warden in a ring of wool 3 high, then buried in sand", skip("ring3"), () => ringed(3));
test("mode3 stay: the ring 2 high and the sand after 9 s, the bot still 12 blocks off in survival mode", skip("stay"), () => ringed(2, "still", 9000));
test("mode3 poke: the same, the bot jumping once on the spot every 45 s", skip("poke"), () => ringed(2, "jumps", 9000));
test("mode3 stayFar: the same, the bot still in the arena's farthest corner", skip("stayFar"), () => ringed(2, "far", 9000));

test("mode3 trigger: sneaking onto a shrieker, walking onto it, jumping on it, with no sensor near", skip("trigger"), async () => {
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  const { bot } = arena;
  const shrieker = SHRIEKER();
  await world(`setblock ${xyz(shrieker)} minecraft:sculk_shrieker[can_summon=true]`);
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd(`tp {bot} ${shrieker.x - 1.5} ${shrieker.y} ${shrieker.z + 0.5}`);
  await sleep(1500);
  const shrieks: number[] = [];
  const sounds = new Set<string>();
  const from = Date.now();
  const sec = (): number => r1((Date.now() - from) / 1000);
  const onSound = (packet: { sound?: unknown; soundId?: number }): void => {
    const name = soundName(bot, packet.sound as never, packet.soundId) ?? "";
    if (/nearby_|emerge/.test(name)) sounds.add(`${sec()} ${name.replace("entity.warden.", "")}`);
  };
  bot._client.on("sound_effect", onSound);
  // The shriek itself is a world event (deepDark.ts SHRIEK_EVENT).
  const onEvent = (packet: { effectId?: number }): void => {
    if (packet.effectId === SHRIEK_EVENT) shrieks.push(sec());
  };
  bot._client.on("world_event", onEvent);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  // A warden that comes is taken out at once: the probe is the shrieker's.
  const sweep = setInterval(() => void world("kill @e[type=minecraft:warden]").catch(() => undefined), 1500);
  const track: string[] = [];
  const step = async (what: string, act: () => Promise<void>): Promise<void> => {
    const before = shrieks.length;
    await act();
    await sleep(2500);
    track.push(`${sec()} ${what}: ${shrieks.length - before} shriek(s), bot at (${r2(bot.entity.position.x - shrieker.x)},${r2(bot.entity.position.y - shrieker.y)},${r2(bot.entity.position.z - shrieker.z)})`);
    await sleep(9000);
  };
  const mid = { x: shrieker.x + 0.5, z: shrieker.z + 0.5 };
  const offMid = (): number => r2(Math.hypot(bot.entity.position.x - mid.x, bot.entity.position.z - mid.z));
  /** Walks (or sneaks) toward x until within `within` of it. */
  const toX = async (x: number, sneak: boolean, within = 0.08): Promise<void> => {
    bot.setControlState("sneak", sneak);
    await sleep(sneak ? 300 : 0);
    await bot.look(x > bot.entity.position.x ? -Math.PI / 2 : Math.PI / 2, 0, true);
    bot.setControlState("forward", true);
    const until = Date.now() + 4000;
    while (Date.now() < until && Math.abs(bot.entity.position.x - x) > within) await sleep(10);
    bot.setControlState("forward", false);
    await sleep(400);
    bot.setControlState("sneak", false);
  };
  await step("sneaked onto its middle", () => toX(mid.x, true));
  track.push(`off its middle ${offMid()}`);
  await step("jumped on its middle", jumpOnce);
  await step("walked 0.3 on it", () => toX(mid.x + 0.3, false, 0.05));
  await step("sneaked off it", () => toX(shrieker.x - 1.0, true));
  await step("walked across it", () => toX(shrieker.x + 2.5, false));
  await step("walked back across it", () => toX(shrieker.x - 1.0, false));
  await world("kill @e[type=minecraft:warden]");
  clearInterval(sweep);
  bot._client.removeListener("sound_effect", onSound);
  bot._client.removeListener("world_event", onEvent);
  console.log(`MEASURE mode3 trigger ${JSON.stringify({ gameMode: bot.game.gameMode, shrieks, sounds: [...sounds], track })}`);
});

/** Samples the warden's pose and anger (kept when the pose changes or the anger rose), the bot's health drops and the booms heard. */
function watch(from: number): { angers: string[]; booms: number[]; hurts: string[]; note: (what: string) => void; stop: () => void } {
  const { bot } = arena;
  const angers: string[] = [];
  const booms: number[] = [];
  const hurts: string[] = [];
  const sec = (): number => r1((Date.now() - from) / 1000);
  const onSound = (packet: { sound?: unknown; soundId?: number }): void => {
    if ((soundName(bot, packet.sound as never, packet.soundId) ?? "") === "entity.warden.sonic_boom") booms.push(sec());
  };
  bot._client.on("sound_effect", onSound);
  let last = "";
  let health = bot.health;
  const timer = setInterval(() => {
    if (bot.health < health - 0.01) hurts.push(`${sec()} ${r1(health)} -> ${r1(bot.health)}`);
    health = bot.health;
    const entity = wardenOf();
    if (!entity) return;
    const w = readWarden(bot, entity);
    const now = `${poseName(w.pose)} ${w.anger ?? 0}`;
    const rose = (w.anger ?? 0) > Number(last.split(" ")[1] ?? 0);
    if (now.split(" ")[0] !== last.split(" ")[0] || rose) angers.push(`${sec()} ${now}`);
    last = now;
  }, 250);
  return {
    angers,
    booms,
    hurts,
    note: (what) => angers.push(`${sec()} ${what}`),
    stop: () => {
      clearInterval(timer);
      bot._client.removeListener("sound_effect", onSound);
    }
  };
}

const jumpOnce = async (): Promise<void> => {
  arena.bot.setControlState("jump", true);
  await sleep(120);
  arena.bot.setControlState("jump", false);
};

test("mode3 deaf: a landing while the warden comes out, while it sniffs and after", skip("deaf"), async () => {
  await lay(arena.at(-4, 0, 0), "survival");
  const { bot } = arena;
  const called = await callWarden();
  const at = called.entity.position.clone();
  const cell = { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) };
  await ring(cell, 2, "white_wool");
  const from = called.at;
  const seen = watch(from);
  const off = r1(bot.entity.position.distanceTo(at));
  for (const [atMs, what] of [[2500, "JUMP (coming out)"], [5000, "JUMP (coming out)"], [8500, "JUMP (sniffing)"], [14_000, "JUMP (after)"], [19_000, "JUMP (after)"]] as const) {
    while (Date.now() - from < atMs) await sleep(50);
    seen.note(what);
    await jumpOnce();
  }
  while (Date.now() - from < 24_000) await sleep(250);
  seen.stop();
  console.log(`MEASURE mode3 deaf ${JSON.stringify({ gameMode: bot.game.gameMode, jumps: called.jumps, botOff: off, angers: seen.angers, booms: seen.booms, hurts: seen.hurts })}`);
});

test("mode3 sandonly: three sand in its cells and no ring", skip("sandonly"), async () => {
  await lay(arena.at(-4, 0, 0), "survival");
  const { bot } = arena;
  const called = await callWarden();
  const at = called.entity.position.clone();
  const cell = { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) };
  const from = called.at;
  const mid = SHRIEKER();
  const [ux, uz] = [cell.x - mid.x, cell.z - mid.z];
  const len = Math.hypot(ux, uz) || 1;
  await arena.cmd(`tp {bot} ${Math.round(cell.x - (12 * ux) / len) + 0.5} ${cell.y} ${Math.round(cell.z - (12 * uz) / len) + 0.5}`);
  const seen = watch(from);
  while (Date.now() - from < 3000) await sleep(50);
  for (let i = 0; i < 3; i++) await world(`setblock ${cell.x} ${cell.y + 6 + i} ${cell.z} minecraft:sand`);
  const track: string[] = [];
  while (Date.now() - from < 60_000) {
    await sleep(4000);
    const [h, p] = [await health(), await placeOf()];
    track.push(`${r1((Date.now() - from) / 1000)}: health ${h ?? "?"}, at (${p ? `${r1(p.x - cell.x)},${r1(p.y - cell.y)},${r1(p.z - cell.z)}` : "?"})`);
    if (h === null) break;
  }
  seen.stop();
  console.log(`MEASURE mode3 sandonly ${JSON.stringify({ gameMode: bot.game.gameMode, jumps: called.jumps, angers: seen.angers, booms: seen.booms, hurts: seen.hurts, track })}`);
});

async function hands(when: "early" | "late"): Promise<void> {
  await lay(arena.at(-4, 0, 0), "survival");
  const { bot } = arena;
  await arena.cmd("give {bot} minecraft:sand 8");
  const called = await callWarden();
  const at = called.entity.position.clone();
  const cell = { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) };
  await ring(cell, 2, "white_wool");
  // The column on the side toward the arena's middle (room over it), 4 high; the bot on its top.
  const mid = SHRIEKER();
  const side: [number, number] = Math.abs(cell.x - mid.x) >= Math.abs(cell.z - mid.z) ? [-Math.sign(cell.x - mid.x) || -1, 0] : [0, -Math.sign(cell.z - mid.z) || -1];
  const column = { x: cell.x + side[0], y: cell.y, z: cell.z + side[1] };
  await world(`fill ${column.x} ${column.y} ${column.z} ${column.x} ${column.y + 3} ${column.z} minecraft:white_wool`);
  const from = called.at;
  const seen = watch(from);
  const sec = (): number => r1((Date.now() - from) / 1000);
  if (when === "late") while (Date.now() - from < 12_500) await sleep(50);
  await arena.cmd(`tp {bot} ${column.x + 0.5} ${column.y + 4} ${column.z + 0.5}`);
  await sleep(600);
  const over = { x: cell.x, y: cell.y + 3, z: cell.z };
  const sets: string[] = [];
  for (let i = 0; i < 3; i++) {
    const began = Date.now();
    seen.note(`SAND ${i + 1} begins`);
    const result = await arena.body.runProgram(`await mc.place("sand", ${JSON.stringify(over)});`, { timeoutMs: 15000 });
    sets.push(`${sec()} sand ${i + 1}: ${result.status}${result.status === "ok" ? "" : ` ${JSON.stringify(result.error ?? "").slice(0, 160)}`} in ${Date.now() - began} ms, bot at (${r2(bot.entity.position.x - column.x)},${r2(bot.entity.position.y - column.y)},${r2(bot.entity.position.z - column.z)})`);
    await sleep(700);
  }
  const filled: string[] = [];
  for (let dy = 0; dy <= 3; dy++) filled.push(/Test passed/.test(await world(`execute if block ${cell.x} ${cell.y + dy} ${cell.z} minecraft:sand`)) ? "sand" : "other");
  seen.note("STAYS on the column");
  const track: string[] = [];
  const until = Date.now() + 40_000;
  while (Date.now() < until) {
    await sleep(5000);
    track.push(`${sec()}: warden health ${(await health()) ?? "?"}, bot health ${r1(bot.health)}, bot at y ${r1(bot.entity.position.y - column.y)}`);
  }
  seen.stop();
  console.log(`MEASURE mode3 hands${when === "early" ? "Early" : "Late"} ${JSON.stringify({ gameMode: bot.game.gameMode, jumps: called.jumps, side, sets, filled, angers: seen.angers, booms: seen.booms, hurts: seen.hurts, track })}`);
}

test("mode3 handsEarly: three sand set over its head by hand while it comes out", skip("handsEarly"), () => hands("early"));
test("mode3 handsLate: three sand set over its head by hand after its first sniff", skip("handsLate"), () => hands("late"));

async function skill(standBack: boolean, veins = false): Promise<void> {
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  const { bot } = arena;
  forgetTrap(bot);
  const shrieker = SHRIEKER();
  // As a city's floor round a shrieker: a sculk vein in every cell of the floor within 7 blocks.
  if (veins) await world(`fill ${shrieker.x - 7} ${shrieker.y} ${shrieker.z - 7} ${shrieker.x + 7} ${shrieker.y} ${shrieker.z + 7} minecraft:sculk_vein[down=true]`);
  await world(`setblock ${xyz(shrieker)} minecraft:sculk_shrieker[can_summon=true]`);
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("give {bot} minecraft:white_wool 16");
  await arena.cmd("give {bot} minecraft:sand 6");
  await arena.cmd(`tp {bot} ${shrieker.x - 1.5} ${shrieker.y} ${shrieker.z + 0.5}`);
  await sleep(1500);
  trapPhaseKnobs.standBack = standBack;
  const began = Date.now();
  let from = 0;
  const seen = watch(began);
  arena.body.reflexes.start();
  // What stands round the warden, read off the world every 100 ms.
  let ringAt: number | null = null;
  let sandAt: number | null = null;
  let cell: Vec3 | null = null;
  const name = (x: number, y: number, z: number): string => bot.blockAt(new Vec3(x, y, z))?.name ?? "?";
  const blocks = setInterval(() => {
    const entity = wardenOf();
    if (entity && !cell) {
      cell = entity.position.floored();
      from = Date.now();
      seen.note("WARDEN appears");
    }
    if (!cell) return;
    const c = cell;
    const ringed = [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => name(c.x + dx, c.y, c.z + dz).endsWith("_wool") && name(c.x + dx, c.y + 1, c.z + dz).endsWith("_wool"));
    if (ringed && ringAt === null) ringAt = Date.now() - from;
    const sand = [0, 1, 2].every((dy) => name(c.x, c.y + dy, c.z) === "sand");
    if (sand && sandAt === null) sandAt = Date.now() - from;
  }, 100);
  let result: unknown;
  let reactions: string[] = [];
  let lowest = 20;
  const lowestTimer = setInterval(() => (lowest = Math.min(lowest, bot.health)), 250);
  try {
    const r = await arena.body.runProgram("return await mc.buryWarden();", { timeoutMs: 600_000 });
    result = r.status === "ok" ? r.value : { status: r.status, error: r.error };
    reactions = r.events.filter((e) => e.type === "reflex").map((e) => `${(e as { name: string }).name}: ${String((e as { detail: string }).detail).slice(0, 110)}`);
  } finally {
    clearInterval(blocks);
    clearInterval(lowestTimer);
    seen.stop();
    arena.body.reflexes.stop();
    trapPhaseKnobs.standBack = true;
  }
  const wardens = Object.values(bot.entities).filter((e) => e.name === "warden" && e.isValid).length;
  const wool = bot.inventory.items().filter((i) => i.name.endsWith("_wool")).reduce((n, i) => n + i.count, 0);
  const sandLeft = bot.inventory.items().filter((i) => i.name === "sand").reduce((n, i) => n + i.count, 0);
  const catalysts = bot.inventory.items().filter((i) => i.name === "sculk_catalyst").reduce((n, i) => n + i.count, 0);
  const c = cell as Vec3 | null;
  console.log(
    `MEASURE mode3 ${standBack ? "skill" : "skillLine"} ${JSON.stringify({ gameMode: bot.game.gameMode, standBack, wardenAppearedAtS: from ? r1((from - began) / 1000) : null, wardenCell: c ? [c.x - shrieker.x, c.y - shrieker.y, c.z - shrieker.z] : null, ringClosedMs: ringAt, sandInMs: sandAt, result, catalysts, woolLeft: wool, sandLeft, wardensLeft: wardens, botLowest: r1(lowest), botEnd: [r1(bot.entity.position.x - shrieker.x), r1(bot.entity.position.y - shrieker.y), r1(bot.entity.position.z - shrieker.z)], reactions, booms: seen.booms, hurts: seen.hurts, angers: seen.angers })}`
  );
  await world("kill @e[type=minecraft:warden]");
}

test("mode3 skill: mc.buryWarden by the body's own hands, the reflexes on", skip("skill"), async () => {
  for (let rep = 0; rep < Number(process.env.MODE3_REPS ?? 1); rep++) await skill(true);
});
test("mode3 skillLine: the same with the reflexes as ever while it runs", skip("skillLine"), () => skill(false));
test("mode3 skillVeins: the same on a floor covered in sculk veins", skip("skillVeins"), () => skill(true, true));

test("mode3 second: a buried warden, the bot on the shrieker again for 60 s", skip("second"), async () => {
  await lay(arena.at(-4, 0, 0), "survival");
  const { bot } = arena;
  const called = await callWarden();
  const from = called.at;
  const sec = (): number => r1((Date.now() - from) / 1000);
  const at = called.entity.position.clone();
  const cell = { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) };
  await ring(cell, 2, "white_wool");
  // Off the shrieker while the first comes out and is buried.
  await arena.cmd(`tp {bot} ${arena.at(-11, 0, -11).x + 0.5} ${arena.at(-11, 0, -11).y} ${arena.at(-11, 0, -11).z + 0.5}`);
  while (Date.now() - from < 9000) await sleep(250);
  for (let i = 0; i < 3; i++) {
    await world(`setblock ${cell.x} ${cell.y + 6} ${cell.z} minecraft:sand`);
    await sleep(2000);
  }
  const shrieks: number[] = [];
  const onEvent = (packet: { effectId?: number }): void => {
    if (packet.effectId === SHRIEK_EVENT) shrieks.push(sec());
  };
  bot._client.on("world_event", onEvent);
  const ids = new Set<number>();
  const counts: string[] = [];
  let last = -1;
  const count = setInterval(() => {
    const now = Object.values(bot.entities).filter((e) => e.name === "warden" && e.isValid);
    for (const e of now) ids.add(e.id);
    if (now.length !== last) counts.push(`${sec()} ${now.length}`);
    last = now.length;
  }, 250);
  const shrieker = SHRIEKER();
  const onAt = sec();
  await arena.cmd(`tp {bot} ${shrieker.x + 0.5} ${shrieker.y + 0.5} ${shrieker.z + 0.5}`);
  await sleep(60_000);
  clearInterval(count);
  bot._client.removeListener("world_event", onEvent);
  const level = await world(`data get entity ${bot.username} warden_spawn_tracker.warning_level`);
  console.log(`MEASURE mode3 second ${JSON.stringify({ gameMode: bot.game.gameMode, cell: [cell.x - shrieker.x, cell.y - shrieker.y, cell.z - shrieker.z], onShriekerAtS: onAt, shrieks, wardensSeen: ids.size, counts, firstHealth: await health(), level: level.slice(-40) })}`);
  await world("kill @e[type=minecraft:warden]");
});

test("mode3 vein: wool set into a cell that holds a sculk vein, and one that holds a carpet", skip("vein"), async () => {
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  const { bot } = arena;
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("give {bot} minecraft:white_wool 8");
  const vein = arena.at(3, 0, 0);
  const carpet = arena.at(3, 0, 2);
  await world(`setblock ${xyz(vein)} minecraft:sculk_vein[down=true]`);
  await world(`setblock ${xyz(carpet)} minecraft:gray_carpet`);
  await arena.cmd(`tp {bot} ${vein.x - 1.5} ${vein.y} ${vein.z + 1.5}`);
  await sleep(1500);
  const out: Record<string, unknown> = { gameMode: bot.game.gameMode };
  for (const [name, at] of [["vein", vein], ["carpet", carpet]] as const) {
    const cell = new Vec3(at.x, at.y, at.z);
    const before = bot.blockAt(cell)?.name;
    const r = await arena.body.runProgram(`return await mc.place("white_wool", ${JSON.stringify({ x: at.x, y: at.y, z: at.z })});`, { timeoutMs: 20_000 });
    await sleep(500);
    out[name] = { before, status: r.status, error: r.error ? `${r.error.code}: ${r.error.message.slice(0, 160)}` : null, after: bot.blockAt(cell)?.name };
    // The body's place refuses by its own list. What the game does with a player's click: the hand's wool clicked onto the
    // top of the floor block under the cell, the bot looking at it, and the cell read from the server a second later.
    const floor = bot.blockAt(cell.offset(0, -1, 0));
    let click = "no floor";
    if (floor) {
      try {
        const wool = bot.inventory.items().find((i) => i.name === "white_wool");
        if (wool) await bot.equip(wool, "hand");
        await bot.lookAt(cell.offset(0.5, 0.05, 0.5), true);
        await bot.placeBlock(floor, new Vec3(0, 1, 0));
        click = "ok";
      } catch (error) {
        click = String((error as Error).message).slice(0, 120);
      }
    }
    await sleep(1000);
    const server = /Test passed/.test(await world(`execute if block ${xyz(at)} minecraft:white_wool`)) ? "white_wool" : "not wool";
    (out[name] as Record<string, unknown>).click = { said: click, client: bot.blockAt(cell)?.name, server, woolLeft: bot.inventory.items().filter((i) => i.name === "white_wool").reduce((n, i) => n + i.count, 0) };
  }
  console.log(`MEASURE mode3 vein ${JSON.stringify(out)}`);
});

test("mode3 anger: a ringed warden's anger after wool, cobblestone and sand set 3 blocks from it, and after steps", skip("anger"), async () => {
  await lay(arena.at(-4, 0, 0), "survival");
  const { bot } = arena;
  await arena.cmd("give {bot} minecraft:white_wool 16");
  await arena.cmd("give {bot} minecraft:cobblestone 16");
  await arena.cmd("give {bot} minecraft:sand 16");
  const called = await callWarden();
  const at = called.entity.position.clone();
  const cell = { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) };
  await ring(cell, 3, "white_wool");
  const from = called.at;
  const sec = (): number => r1((Date.now() - from) / 1000);
  const read = (): string => {
    const entity = wardenOf();
    if (!entity) return "gone";
    const w = readWarden(bot, entity);
    return `${poseName(w.pose)} ${w.anger ?? "?"}`;
  };
  const off = (): number => {
    const entity = wardenOf();
    return entity ? r1(entity.position.distanceTo(bot.entity.position)) : -1;
  };
  const track: string[] = [];
  const step = async (what: string, act: () => Promise<unknown>): Promise<void> => {
    const before = read();
    let said = "ok";
    await act().catch((error: unknown) => (said = String((error as Error)?.message ?? error).slice(0, 120)));
    await sleep(2500);
    track.push(`${sec()} ${what} (${said}; ${off()} off): ${before} -> ${read()}`);
  };
  // Until it has come out and sniffed.
  while (Date.now() - from < 13_000) await sleep(250);
  track.push(`${sec()} after its sniff: ${read()}, ${off()} off`);
  const here = bot.entity.position.floored();
  const run = (code: string): Promise<unknown> => arena.body.runProgram(code, { timeoutMs: 20000 }).then((r) => (r.status === "ok" ? r : Promise.reject(new Error(`${r.status}: ${JSON.stringify(r.error ?? "")}`))));
  await step("wait 2.5 s", () => sleep(10));
  await step("wool set", () => run(`await mc.place("white_wool", ${JSON.stringify({ x: here.x, y: here.y, z: here.z - 2 })});`));
  await step("wool set again", () => run(`await mc.place("white_wool", ${JSON.stringify({ x: here.x, y: here.y, z: here.z + 2 })});`));
  await step("cobblestone set", () => run(`await mc.place("cobblestone", ${JSON.stringify({ x: here.x - 1, y: here.y, z: here.z - 2 })});`));
  await step("wait 2.5 s", () => sleep(10));
  await step("sand set", () => run(`await mc.place("sand", ${JSON.stringify({ x: here.x - 1, y: here.y, z: here.z + 2 })});`));
  await step("sneaked 2 blocks", async () => {
    bot.setControlState("sneak", true);
    await sleep(300);
    bot.setControlState("back", true);
    await sleep(1500);
    bot.setControlState("back", false);
    await sleep(300);
    bot.setControlState("sneak", false);
  });
  await step("walked 2 blocks", async () => {
    bot.setControlState("back", true);
    await sleep(450);
    bot.setControlState("back", false);
  });
  console.log(`MEASURE mode3 anger ${JSON.stringify({ gameMode: bot.game.gameMode, jumps: called.jumps, wardenCell: [cell.x - SHRIEKER().x, cell.z - SHRIEKER().z], track, botHealth: bot.health })}`);
});
