// Server tests of round 11h: the dragon's first look at the bot (a Minecraft 1.21.11 bug, dragonSight.ts) and the
// workaround's reflex, show_to_dragon. The file imports nothing of dragonSight.ts, so it runs on a tree without it (the
// line) as well; DRAGON_SIGHT_WORKAROUND=off turns the reflex off on a tree with it.
//
// The first test is the version check dragonSight.ts names: run it after a Minecraft update. While the bug is there, a
// dragon that could not see the bot at its first sitting never turns to it again ("hidden ... then open": 6 4, 6 4);
// once it is fixed, the second sitting there shows 6 7 5 and the workaround can go.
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
import { dragonPhase, isDragon } from "./dragon";

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const SITTING = new Set([5, 6, 7]);
const r1 = (v: number): number => Math.round(v * 10) / 10;

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "SightTestBot" });
  bot.on("error", () => undefined);
});

after(async () => {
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

/** The feet's height on the island's ground at (x, z), from the client. */
function groundFeet(x: number, z: number): number {
  for (let y = 80; y > 40; y--) {
    const below = bot.blockAt(new Vec3(x, y - 1, z));
    if (below && below.boundingBox === "block") return y;
  }
  return 0;
}

const send = (phase: number): Promise<string> => inEnd(`data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:${phase}}`);
const phaseNow = (): number | null => {
  const d = dragonEntity();
  return d ? dragonPhase(bot, d) : null;
};

/** The dragon's phases every 50 ms: the changes, with its place and health and the bot's place. */
function watchDragon(): { stop: () => void; changes: Array<{ t: number; phase: number | null; at: Vec3; health: number | null; bot: Vec3 }> } {
  const changes: Array<{ t: number; phase: number | null; at: Vec3; health: number | null; bot: Vec3 }> = [];
  let last: number | null | undefined;
  const timer = setInterval(() => {
    const d = dragonEntity();
    if (!d) return;
    const phase = dragonPhase(bot, d);
    if (phase !== last) {
      last = phase;
      changes.push({ t: Date.now(), phase, at: d.position.clone(), health: dragonHealth(d), bot: bot.entity.position.clone() });
    }
  }, 50);
  return { stop: () => clearInterval(timer), changes };
}

/** Waits until it is away from the portal in flight (more than 35 out), then sends it down (phase 2). */
async function sendDownFromAway(limitMs = 90000): Promise<void> {
  const until = Date.now() + limitMs;
  while (Date.now() < until) {
    const d = dragonEntity();
    const ph = phaseNow();
    if (d && ph !== null && !SITTING.has(ph) && ph !== 2 && ph !== 3 && ph !== 4 && Math.hypot(d.position.x, d.position.z) > 35) break;
    await sleep(250);
  }
  await send(2);
}

/** One landing from afar: its phases from phase 2 until it is off the portal again after sitting. */
async function oneLanding(limitMs = 150000): Promise<{ sat: boolean; phases: number[]; botAtScan: Vec3 | null }> {
  const until = Date.now() + limitMs;
  await sendDownFromAway();
  const phases: number[] = [];
  let sat = false;
  let botAtScan: Vec3 | null = null;
  let sent = Date.now();
  while (Date.now() < until) {
    const ph = phaseNow();
    if (ph !== null && phases[phases.length - 1] !== ph) phases.push(ph);
    if (ph === 6 && !botAtScan) botAtScan = bot.entity.position.clone();
    if (ph !== null && SITTING.has(ph)) sat = true;
    if (sat && ph !== null && !SITTING.has(ph)) break;
    // Sent down again when it has not begun to land in 25 s (a phase change of its own).
    if (!sat && ph !== 2 && ph !== 3 && Date.now() - sent > 25000) {
      await send(2);
      sent = Date.now();
    }
    await sleep(50);
  }
  return { sat, phases, botAtScan };
}

async function freshDragon(): Promise<void> {
  await prepareBot(bot, rcon, { end: { crystals: false } }, undefined, trace);
  for (const e of ["resistance 900 4", "fire_resistance 900 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
}

/** Puts the bot at (x, feet, z) and waits until it stands there. */
async function placeBot(x: number, feet: number, z: number): Promise<void> {
  await inEnd(`tp ${bot.username} ${x} ${feet} ${z}`);
  const until = Date.now() + 8000;
  while (Date.now() < until && !(bot.entity.onGround && Math.abs(bot.entity.position.x - x) < 0.3 && Math.abs(bot.entity.position.z - z) < 0.3 && Math.abs(bot.entity.position.y - feet) < 0.6)) await sleep(100);
}

/** g3lean1-s1's pit: a shaft 5 deep in the island's ground 27 out (at (-19, 17)); its bottom's feet height. */
async function digPit(): Promise<number> {
  const top = groundFeet(-19, 17);
  assert.ok(top > 60, `the ground at (-19, 17): ${top}`);
  await inEnd(`fill -19 ${top - 5} 17 -19 ${top - 1} 17 minecraft:air`);
  return top - 5;
}

/**
 * The version check (dragonSight.ts): what the dragon's first look at the bot does to its later sittings. Three fresh
 * dragons: the bot hidden in a pit 27 out at the first sitting (as g3lean1-s1: its look at the scan's end, within 150);
 * the bot in the open 30 out (its look at the scan's end, it charges), then walled in 9 out (a "seen" kept for good);
 * the bot beyond 150 (no look at all). After each, a sitting with the bot in the open 9 out east, within its 20.
 */
test("measured 11h: the dragon's first look at the bot, and its later sittings", async (t) => {
  const lines: string[] = [];
  const sitting = async (label: string): Promise<void> => {
    const { sat, phases, botAtScan } = await oneLanding();
    const d = dragonEntity();
    const from = botAtScan && d ? ` the bot at (${r1(botAtScan.x)}, ${r1(botAtScan.y)}, ${r1(botAtScan.z)})` : "";
    lines.push(`${label}: ${sat ? "sat" : "did not sit"}, phases ${phases.join(" ")}${from}`);
    t.diagnostic(lines[lines.length - 1]);
  };
  const open9 = async (): Promise<void> => placeBot(9.5, groundFeet(9, 0), 0.5);
  const cases = (process.env.SIGHT_CASES ?? "pit,open30,far").split(",");
  if (cases.includes("pit")) {
    await freshDragon();
    const feet = await digPit();
    await placeBot(-18.5, feet, 17.5);
    await sitting("fresh dragon, the bot hidden in a pit 27 out");
    await open9();
    await sitting("the same dragon, the bot in the open 9 out");
    await sitting("the same dragon, the bot in the open 9 out again");
  }
  if (cases.includes("open30")) {
    await freshDragon();
    await placeBot(30.5, groundFeet(30, 0), 0.5);
    await sitting("fresh dragon, the bot in the open 30 out");
    await inEnd("fill 8 61 -1 10 63 1 minecraft:end_stone hollow");
    await inEnd("fill 9 61 0 9 62 0 minecraft:air");
    await placeBot(9.5, 61, 0.5);
    await sitting("the same dragon, the bot walled in 9 out");
    await inEnd("fill 8 61 -1 10 63 1 minecraft:air");
  }
  if (cases.includes("far")) {
    await freshDragon();
    // A platform of end stone 155 out east at 69 (the dragon sits at about 69: 154 off, beyond its 150).
    await inEnd("fill 153 69 -2 157 69 2 minecraft:end_stone");
    await placeBot(155.5, 70, 0.5);
    await sitting("fresh dragon, the bot 155 out (beyond 150)");
    await open9();
    await sitting("the same dragon, the bot in the open 9 out");
    await inEnd("fill 153 69 -2 157 69 2 minecraft:air");
  }
  t.diagnostic(lines.join(" | "));
  assert.ok(lines.length >= 1);
});

/**
 * Line against fix: g3lean1-s1's first sitting (the bot in a pit 27 out, a program holding it there), then the portal
 * fight for the sittings after it (mc.attack(id, { atPortal: true }) with no bow, started again 6 s after a cut, the
 * dragon sent down whenever it is away), as 11b's fight test. On the line the dragon is blind from its first sitting;
 * with the workaround the reflex cuts the program at its landing and shows the bot to it.
 */
test("11h: the first landing with the bot in a pit 27 out, then the portal fight", async (t) => {
  const later = Number(process.env.SIGHT_LATER ?? 2);
  await prepareBot(bot, rcon, {
    end: { crystals: false },
    give: [
      { item: "minecraft:iron_sword", count: 1 },
      { item: "minecraft:diamond_pickaxe", count: 1 },
      { item: "minecraft:cobblestone", count: 64 },
      { item: "minecraft:cooked_beef", count: 12 },
      { item: "minecraft:water_bucket", count: 1 }
    ]
  }, undefined, trace);
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await rcon.send(`item replace entity ${bot.username} armor.${slot} with minecraft:${item}`);
  for (const e of ["resistance 900 4", "fire_resistance 900 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  const feet = await digPit();
  await placeBot(-18.5, feet, 17.5);
  assert.ok(bot.entity.position.y < feet + 0.5, `in the pit: ${bot.entity.position}`);
  const body = new Body(bot);
  body.reflexes.start();
  const cursor = body.events.cursor();
  const watch = watchDragon();
  const t0 = Date.now();
  const at = (t: number): number => r1((t - t0) / 1000);
  const runs: string[] = [];
  let stop = false;
  // The dragon sent down whenever it is away from the portal in flight.
  const driver = (async () => {
    let awaySince = 0;
    while (!stop) {
      const d = dragonEntity();
      const ph = phaseNow();
      const away = d && ph !== null && [0, 1, 8, 10].includes(ph) && Math.hypot(d.position.x, d.position.z) > 35;
      if (away) {
        awaySince ||= Date.now();
        if (Date.now() - awaySince > 3000) {
          await send(2).catch(() => undefined);
          awaySince = 0;
        }
      } else awaySince = 0;
      await sleep(250);
    }
  })();
  const sittingsDone = (): number => watch.changes.filter((c, i) => c.phase !== null && !SITTING.has(c.phase) && i > 0 && SITTING.has(watch.changes[i - 1].phase ?? -1)).length;
  const deadline = Date.now() + Number(process.env.SIGHT_LIMIT_S ?? 480) * 1000;
  try {
    // The first landing: a program that holds the bot where it is (as the model's did in g3lean1-s1, in a pit 5 deep 27
    // out), started again 3 s after a cut (another reflex's: the breath, a fireball) until the first sitting is over.
    let holding: Promise<void> | null = null;
    const holdOnce = async (): Promise<void> => {
      const started = Date.now();
      const r = await body.runProgram("await mc.wait(170000); return 'held';", { timeoutMs: 180000 });
      runs.push(`${at(started)}s hold ${r.status} after ${r1((Date.now() - started) / 1000)} s${r.status !== "ok" ? `: ${(r.error?.message ?? "").slice(0, 300)}` : ""}`);
    };
    let firstOver = false;
    const holder = (async () => {
      while (!firstOver && Date.now() < deadline) {
        holding = holdOnce();
        await holding;
        if (!firstOver) await sleep(3000);
      }
    })();
    while (sittingsDone() < 1 && Date.now() < deadline) await sleep(250);
    firstOver = true;
    body.interrupt("the test: the first sitting is over");
    await holder;
    // The sittings after it: the portal fight, started again 6 s after a cut (the model's turn).
    while (sittingsDone() < 1 + later && Date.now() < deadline && dragonEntity()) {
      const started = Date.now();
      const left = Math.max(5000, deadline - Date.now());
      const result = await body.runProgram(`const d = mc.nearbyEntities({ name: "ender_dragon", maxDistance: 300 })[0]; return await mc.attack(d.id, { atPortal: true, timeoutMs: ${left} });`, { timeoutMs: Math.min(600000, left + 5000) });
      runs.push(`${at(started)}s fight ${result.status} after ${r1((Date.now() - started) / 1000)} s${result.status !== "ok" ? `: ${(result.error?.message ?? "").slice(0, 100)}` : ""}`);
      if (sittingsDone() >= 1 + later || Date.now() >= deadline || !dragonEntity()) break;
      await sleep(6000);
    }
  } finally {
    stop = true;
    await driver;
    watch.stop();
    body.reflexes.stop();
  }
  // Each sitting: when, how long, its phases, the dragon's health lost (6 a head hit), where the bot was as it began.
  const sittings: Array<{ phases: string; text: string; hits: number }> = [];
  for (let i = 0; i < watch.changes.length; i++) {
    const c = watch.changes[i];
    if (c.phase === null || !SITTING.has(c.phase) || (i > 0 && SITTING.has(watch.changes[i - 1].phase ?? -1))) continue;
    let j = i;
    while (j + 1 < watch.changes.length && SITTING.has(watch.changes[j + 1].phase ?? -1)) j++;
    const end = watch.changes[j + 1];
    const lost = c.health !== null && end && end.health !== null ? c.health - end.health : 0;
    const phases = watch.changes.slice(i, j + 2).map((x) => x.phase).join("");
    const from = r1(c.bot.distanceTo(c.at));
    sittings.push({ phases, hits: Math.round(lost / 6), text: `at ${at(c.t)} s for ${end ? r1((end.t - c.t) / 1000) : "?"} s (${phases}), the bot at (${r1(c.bot.x)}, ${r1(c.bot.y)}, ${r1(c.bot.z)}) ${from} off: lost ${r1(lost)}` });
  }
  const seeing = (p: string): boolean => /[578]/.test(p.slice(1));
  const events = body.events.since(cursor).filter((e) => e.type === "reflex") as Array<{ name: string; detail: string }>;
  const shows = events.filter((e) => e.name === "show_to_dragon");
  t.diagnostic(`first sitting: ${sittings[0]?.text ?? "none"}; ${sittings[0] ? (seeing(sittings[0].phases) ? "SEEN" : "BLIND") : ""}`);
  t.diagnostic(`later sittings: ${sittings.slice(1).map((s) => `${s.text} ${seeing(s.phases) ? "SEEN" : "BLIND"}`).join(" | ")}`);
  t.diagnostic(`seen ${sittings.filter((s) => seeing(s.phases)).length} of ${sittings.length}; head hits after the first: ${sittings.slice(1).reduce((n, s) => n + s.hits, 0)}`);
  t.diagnostic(`programs: ${runs.join(" | ")}`);
  t.diagnostic(`show_to_dragon: ${shows.map((e) => e.detail.slice(e.detail.indexOf(";") + 1, e.detail.indexOf(";") + 420)).join(" | ") || "none"}`);
  t.diagnostic(`other reflexes: ${events.filter((e) => e.name !== "show_to_dragon").map((e) => `${e.name}: ${e.detail.slice(0, 80)}`).join(" | ").slice(0, 900)}`);
  t.diagnostic(`phases: ${watch.changes.map((c) => `${c.phase}@${at(c.t)}`).join(" ")}`);
  assert.ok(sittings.length >= 1, "it sat");
});
