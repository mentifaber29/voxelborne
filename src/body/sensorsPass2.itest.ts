// Round pass2 (docs/phases/pass2.md) on the server: what the body does by itself beside a sculk sensor, the line against
// the fix. The site in the test arena is the stand of a model's runs at the third ancient city (docs/phases/mode4.md):
// deepslate gold ore in reach of the bot, a sculk sensor 4 blocks from it and, beside the sensor, a sculk shrieker that
// can call a warden (as a city's can), the bot in iron with no golden helmet and an iron pickaxe, the reflexes on and no
// program running. Each probe is one MEASURE line with the server's own count of the player's warnings before and after
// it and the reactions the body began. Read the lines, not the green: the line's probes assert little.
//  - "choresFix":  the round's rule. 20 s: the cook does not begin (the gold for a golden helmet waits), no warning.
//  - "choresLine": cityPassKnobs.sensors off. The cook digs the ore, the sensor hears it, the shrieker warns; 16f's leave
//                  takes the body out of the shriekers' reach (walking, within the warning's 10 s).
//  - "leaveFix":   the body back at the ore more than 10 s after that warning, cityPassKnobs.sensors still off so that
//                  the cook wants to begin in the warned reach (16f: out of the reach first). The leave sneaks from its
//                  first step: no warning.
//  - "leaveLine":  the same with deepDarkKnobs.leaveFromWarning off: the leave walks its first 10 s and is heard.
// A warning counts once in ten seconds for a player and the fourth would call a warden: the probes run in this order on
// a new test server (the count is 0 there) and end at 2.
// Run: npm run test:file -- src/body/sensorsPass2.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { cityPassKnobs } from "./cityPass";
import { deepDarkKnobs } from "./deepDark";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
/** When the server last counted a warning of the bot (ms). */
let warnedAt = 0;

const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const xyz = (p: Vec3Like): string => `${p.x} ${p.y} ${p.z}`;
const STAND = (): Vec3Like => arena.at(3, 0, 4);
const FAR = (): Vec3Like => arena.at(-11, 0, -11);
const SENSOR = (): Vec3Like => arena.at(6, 0, 7);
const SHRIEKER = (): Vec3Like => arena.at(10, 0, 10);
const ORES = (): Vec3Like[] => [arena.at(5, 0, 4), arena.at(5, 1, 4), arena.at(5, 0, 3), arena.at(5, 1, 3)];

async function warnings(): Promise<number> {
  const said = await arena.cmd("data get entity {bot} warden_spawn_tracker.warning_level");
  const m = /(-?\d+)\s*$/.exec(said.trim());
  return m ? Number(m[1]) : -1;
}

async function tp(to: Vec3Like): Promise<void> {
  await arena.cmd(`tp {bot} ${to.x + 0.5} ${to.y} ${to.z + 0.5} -90 0`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - (to.x + 0.5), arena.bot.entity.position.z - (to.z + 0.5)) < 0.6 && arena.bot.entity.onGround, "the teleport", 10000);
}

/** The ore set again with the bot far from the shrieker (whatever a set block is to a sensor, no warning reaches it there), then the bot at the stand. */
async function stage(): Promise<void> {
  await tp(FAR());
  await sleep(500);
  for (const ore of ORES()) await world(`setblock ${xyz(ore)} minecraft:deepslate_gold_ore`);
  await world(`kill @e[type=minecraft:item,distance=..64]`).catch(() => undefined);
  await sleep(2500);
  await tp(STAND());
  await eventually(() => arena.bot.blockAt(arena.bot.entity.position.offset(2, 0, 0).floored())?.name === "deepslate_gold_ore", "the ore seen", 10000);
  await sleep(500);
}

interface Probe {
  before: number;
  after: number;
  seconds: number;
  reactions: string[];
  oresLeft: number;
  at: string;
  sneakedTicks: number;
  walkedTicks: number;
}

/** The reflexes on for `ms` at the most, ended early by `until`; the warnings before and after, the reactions begun. */
async function probe(ms: number, until: (p: { warnings: number; reactions: string[] }) => boolean): Promise<Probe> {
  const wait = warnedAt + 11_000 - Date.now();
  if (wait > 0) await sleep(wait);
  const { bot, body } = arena;
  const before = await warnings();
  const cursor = body.events.cursor();
  let sneakedTicks = 0;
  let walkedTicks = 0;
  let last = bot.entity.position.clone();
  const onTick = (): void => {
    const p = bot.entity.position;
    if (Math.hypot(p.x - last.x, p.z - last.z) > 0.02) {
      if (bot.getControlState("sneak")) sneakedTicks += 1;
      else walkedTicks += 1;
    }
    last = p.clone();
  };
  bot.on("physicsTick", onTick);
  const t0 = Date.now();
  const reactions = (): string[] => body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${String(e.detail).slice(0, 110)}`] : []));
  body.reflexes.start();
  let now = before;
  try {
    while (Date.now() - t0 < ms) {
      await sleep(1000);
      now = await warnings();
      if (until({ warnings: now - before, reactions: reactions() })) break;
    }
    // What is under way ends (a leave out of the reach), then the count once more.
    await sleep(4000);
  } finally {
    body.reflexes.stop();
    await body.reflexes.settled();
    bot.removeListener("physicsTick", onTick);
  }
  await sleep(1500);
  const afterLevel = await warnings();
  if (afterLevel > before) warnedAt = Date.now();
  const oresLeft = ORES().filter((o) => bot.blockAt(bot.entity.position.clone().set(o.x, o.y, o.z))?.name === "deepslate_gold_ore").length;
  const p = bot.entity.position;
  return { before, after: afterLevel, seconds: Math.round((Date.now() - t0) / 100) / 10, reactions: reactions(), oresLeft, at: `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`, sneakedTicks, walkedTicks };
}

const say = (name: string, p: Probe): void => console.log(`MEASURE pass2 ${name} ${JSON.stringify({ gameMode: arena.bot.game.gameMode, sensors: cityPassKnobs.sensors, leaveFromWarning: deepDarkKnobs.leaveFromWarning, ...p })}`);

before(async () => {
  arena = await openArena("Pass2Bot");
  await arena.cmd("gamerule spawn_mobs false").catch(() => undefined);
  await arena.reset();
  await arena.cmd("gamemode survival {bot}");
  // The kit before the sensor stands: a piece of armour put on is heard by one (docs/phases/mode4.md).
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  for (const [item, n] of [["iron_pickaxe", 1], ["iron_sword", 1], ["cooked_beef", 32], ["cobblestone", 64]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await sleep(1500);
  await tp(FAR());
  await world(`setblock ${xyz(SENSOR())} minecraft:sculk_sensor`);
  await world(`setblock ${xyz(SHRIEKER())} minecraft:sculk_shrieker[can_summon=true]`);
  await sleep(2000);
});

after(async () => {
  cityPassKnobs.sensors = true;
  deepDarkKnobs.leaveFromWarning = true;
  await arena?.close();
});

test("pass2 choresFix: with a sculk sensor in hearing the body's cook does not begin, and nothing is heard", { timeout: 120_000 }, async () => {
  await stage();
  const p = await probe(20_000, () => false);
  say("choresFix", p);
  assert.equal(p.after, p.before, "no warning");
  assert.equal(p.oresLeft, 4, "no ore dug");
  assert.ok(!p.reactions.some((r) => r.startsWith("cook")), `no cook: ${p.reactions.join(" | ")}`);
});

test("pass2 choresLine: the knob off, the cook digs beside the sensor and the shrieker warns", { timeout: 180_000 }, async () => {
  await stage();
  cityPassKnobs.sensors = false;
  try {
    const p = await probe(40_000, (s) => s.warnings > 0 && s.reactions.some((r) => r.startsWith("leave_shriekers")));
    say("choresLine", p);
    assert.ok(p.reactions.some((r) => r.startsWith("cook")), `the cook began: ${p.reactions.join(" | ")}`);
  } finally {
    cityPassKnobs.sensors = true;
  }
});

test("pass2 leaveFix: a leave begun after the warning's 10 s sneaks, and is not heard", { timeout: 180_000 }, async (t) => {
  if ((await warnings()) < 1 || (await warnings()) >= 3) return t.skip("the line before it drew no warning, or three are counted");
  await sleep(Math.max(0, warnedAt + 12_000 - Date.now()));
  await stage();
  cityPassKnobs.sensors = false;
  deepDarkKnobs.leaveFromWarning = true;
  try {
    const p = await probe(30_000, (s) => s.reactions.some((r) => r.startsWith("leave_shriekers")));
    say("leaveFix", p);
    assert.ok(p.reactions.some((r) => r.startsWith("leave_shriekers")), `the leave began: ${p.reactions.join(" | ")}`);
    assert.equal(p.after, p.before, "no warning");
  } finally {
    cityPassKnobs.sensors = true;
  }
});

test("pass2 leaveLine: the knob off, the same leave walks its first 10 s", { timeout: 180_000 }, async (t) => {
  if ((await warnings()) < 1 || (await warnings()) >= 3) return t.skip("no warning to leave from, or three are counted");
  await sleep(Math.max(0, warnedAt + 12_000 - Date.now()));
  await stage();
  cityPassKnobs.sensors = false;
  deepDarkKnobs.leaveFromWarning = false;
  try {
    const p = await probe(30_000, (s) => s.warnings > 0 || s.reactions.some((r) => r.startsWith("leave_shriekers")));
    say("leaveLine", p);
    assert.ok(p.reactions.some((r) => r.startsWith("leave_shriekers")), `the leave began: ${p.reactions.join(" | ")}`);
  } finally {
    cityPassKnobs.sensors = true;
    deepDarkKnobs.leaveFromWarning = true;
  }
});
