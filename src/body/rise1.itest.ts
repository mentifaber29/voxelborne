// Server test of round rise1 (docs/phases/rise1.md; dayUp.ts `deep` and `throws`, topWait.ts, seaRise.ts): mc.findStronghold
// begun deep below ground at night, as after the way back from the Nether (tobycm14's run 28: the first eye thrown at y -54, 15
// minutes to the surface). The owner's word of 2026-12-18: first up, then throw, at night too with the full gear; without it
// straight up all the same and wait walled in at the top; under a sea open the ceiling to the water and swim up.
//
// A site in the sky, 53 by 53, barriers round and under it, rebuilt each rep from layers, nothing spawns, the time 14000. The bot in
// a short tunnel in its stone with eyes, a sword, a pickaxe, cobblestone, the armour whole and no food; the reflexes on; the program
// is mc.findStronghold alone, called again when it ends (as its words say), until the first eye has flown. Cases (RISE1_CASES):
//  - "fit": 28 under the grass, a shield too.
//  - "unfit": no shield. The wait under the top watched for 12 s, then the day comes.
//  - "mended": no shield; after the 12 s a shield is put into the off hand, the night goes on.
//  - "cavern": "unfit" with a cave 9 by 9 and 3 high whose floor is 7 under the grass: too open to close, a shaft in its floor.
//  - "shallow", "shallowunfit": 3 under the grass, one block over the head (the climb has no column to aim at there), with and
//    without the shield.
//  - "sea": 14 under a bed of stone, 12 of water over it, land 18 off.
//  - "gravel": 14 under the stone of a bed with 4 of gravel on it, 12 of water, no land.
//  - "deep": the same with 3 of sand, 34 of water.
//  - "byhand": "deep" with no shovel (the sand dug by hand, the last of it with the eyes under water: five times slower).
//  - "seaunfit": "gravel" with no shield: the wait under the bed, then the day.
// Arms (RISE1_ARMS, "line,fix"): the line is the round's knobs off (the sea cases': seaRise.ts's off alone). Asserted: the fix's
// first eye at the surface, alive, no air trouble; unfit first walled in near the top, no eye thrown meanwhile; the line's from below.
// RISE1_WALK=off: the climb's walks stop at once (gatherFood.ts climbKnobs): its stages straight up alone.
// RISE1_REPS (1) each, RISE1_MS a rep (170 s); RISE1_TRACK=1: the body's place and keys twice a second.
// Run with: npm run test:file -- src/body/rise1.itest.ts
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { forgetCaution } from "./caution";
import { dayUpKnobs, forgetWentBelow } from "./dayUp";
import { climbKnobs, undergroundAt } from "./gatherFood";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { seaRiseKnobs } from "./seaRise";
import { forgetStronghold } from "./strongholdSearch";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

climbKnobs.walk = process.env.RISE1_WALK !== "off";
seaRiseKnobs.swim = process.env.RISE1_SWIM !== "off";
const REPS = Number(process.env.RISE1_REPS ?? 1);
const CASE_MS = Number(process.env.RISE1_MS ?? 170_000);
const WATCH_MS = 12_000;
type Arm = "line" | "fix";
const ARMS = (process.env.RISE1_ARMS ?? "line,fix").split(",").map((a) => a.trim()).filter((a): a is Arm => a === "line" || a === "fix");

interface Site {
  /** From the barrier floor up. */
  layers: Array<[string, number]>;
  /** The bot's feet over the floor. */
  feet: number;
  shield: boolean;
  /** Land at the sea's top from this far east on. */
  land?: number;
  sea?: boolean;
  noShovel?: boolean;
  /** A cave 9 by 9 and 3 high, its floor's top this far under the ground's. */
  cavern?: number;
  /** Not fit: what ends the wait. */
  ends?: "day" | "shield";
}
const SITES: Record<string, Site> = {
  fit: { layers: [["stone", 30], ["dirt", 2], ["grass_block", 1]], feet: 5, shield: true },
  unfit: { layers: [["stone", 30], ["dirt", 2], ["grass_block", 1]], feet: 5, shield: false, ends: "day" },
  mended: { layers: [["stone", 30], ["dirt", 2], ["grass_block", 1]], feet: 5, shield: false, ends: "shield" },
  cavern: { layers: [["stone", 30], ["dirt", 2], ["grass_block", 1]], feet: 5, shield: false, ends: "day", cavern: 7 },
  shallow: { layers: [["stone", 30], ["dirt", 2], ["grass_block", 1]], feet: 30, shield: true },
  shallowunfit: { layers: [["stone", 30], ["dirt", 2], ["grass_block", 1]], feet: 30, shield: false, ends: "day" },
  sea: { layers: [["stone", 20], ["water", 12]], feet: 5, shield: true, sea: true, land: 18 },
  gravel: { layers: [["stone", 20], ["gravel", 4], ["water", 12]], feet: 5, shield: true, sea: true },
  deep: { layers: [["stone", 20], ["sand", 3], ["water", 34]], feet: 5, shield: true, sea: true },
  byhand: { layers: [["stone", 20], ["sand", 3], ["water", 34]], feet: 5, shield: true, sea: true, noShovel: true },
  seaunfit: { layers: [["stone", 20], ["gravel", 4], ["water", 12]], feet: 5, shield: false, sea: true, ends: "day" }
};
const CASES = (process.env.RISE1_CASES ?? Object.keys(SITES).join(",")).split(",").map((c) => c.trim()).filter((c) => c in SITES);

let arena: Arena;
const h = arenaHelpers(() => arena);
const C = { x: 14000, y: 200, z: 14000 };
const R = 26;
const HIGH = 64;
const r1 = (v: number): number => Math.round(v * 10) / 10;

async function fill(y0: number, y1: number, block: string, r = R, x0 = -r): Promise<void> {
  const side = 2 * r + 1;
  const step = Math.max(1, Math.floor(32768 / (side * side)));
  for (let y = y0; y <= y1; y += step) {
    const reply = await h.run(`fill ${C.x + x0} ${C.y + y} ${C.z - r} ${C.x + r} ${C.y + Math.min(y1, y + step - 1)} ${C.z + r} minecraft:${block}`);
    assert.match(reply, /^Successfully filled|^No blocks were filled/, reply);
  }
}

const topOf = (site: Site): number => site.layers.reduce((n, [, k]) => n + k, 0);

async function build(site: Site): Promise<void> {
  // Solid first from the top down to nothing: the last rep's water gone before its walls are.
  await fill(0, HIGH, "air");
  await h.run(`kill @e[type=!minecraft:player,x=${C.x},y=${C.y + 20},z=${C.z},distance=..120]`);
  await fill(-1, -1, "barrier", R + 1);
  const top = topOf(site) + 4;
  const lo = -R - 1;
  const hi = R + 1;
  for (const [ax, az, bx, bz] of [[lo, lo, lo, hi], [hi, lo, hi, hi], [lo, lo, hi, lo], [lo, hi, hi, hi]]) await h.run(`fill ${C.x + ax} ${C.y} ${C.z + az} ${C.x + bx} ${C.y + top} ${C.z + bz} minecraft:barrier`);
  let y = 0;
  for (const [block, n] of site.layers) {
    if (site.land && block === "water") {
      await fill(y, y + n - 2, "stone", R, site.land);
      await fill(y + n - 1, y + n - 1, "grass_block", R, site.land);
      for (let k = y; k < y + n; k += 11) await h.run(`fill ${C.x - R} ${C.y + k} ${C.z - R} ${C.x + site.land - 1} ${C.y + Math.min(y + n - 1, k + 10)} ${C.z + R} minecraft:water`);
    } else await fill(y, y + n - 1, block);
    y += n;
  }
  if (site.cavern) await h.run(`fill ${C.x - 4} ${C.y + y - site.cavern} ${C.z - 4} ${C.x + 4} ${C.y + y - site.cavern + 2} ${C.z + 4} minecraft:air`);
  await h.run(`fill ${C.x - 4} ${C.y + site.feet} ${C.z} ${C.x} ${C.y + site.feet + 1} ${C.z} minecraft:air`);
}

before(async () => {
  arena = await openArena("Rise1Bot");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await h.run(`forceload add ${C.x - R - 1} ${C.z - R - 1} ${C.x + R + 1} ${C.z + R + 1}`);
});

after(async () => {
  Object.assign(dayUpKnobs, { legs: true, night: true, deep: true, throws: true });
  seaRiseKnobs.on = true;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await fill(0, HIGH, "air").catch(() => undefined);
  await h.run(`forceload remove ${C.x - R - 1} ${C.z - R - 1} ${C.x + R + 1} ${C.z + R + 1}`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function kit(site: Site): Promise<void> {
  const { bot } = arena;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory");
  await h.wearIron();
  if (site.shield) await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of [["stone_sword", 1], ["iron_pickaxe", 1], ["stone_shovel", 1], ["cobblestone", 64], ["ender_eye", 14]] as Array<[string, number]>) if (item !== "stone_shovel" || !site.noShovel) await h.give(item, n);
}

interface Rep {
  name: string;
  arm: Arm;
  /** The first eye's throw: the feet under the top (0: at it), the seconds from the start; null: none flew. */
  thrown: { under: number; seconds: number } | null;
  /** The wait under the top: the feet under it, the open cells round the bot then, what it did meanwhile. */
  wait: { under: number; open: string[]; seconds: number } | null;
  leastAir: number;
  healthLost: number;
  died: boolean;
  calls: string[];
  lines: string[];
}

/** The cells round the bot's two and over its head that are not full blocks. */
function openRound(): string[] {
  const { bot } = arena;
  const f = bot.entity.position.floored();
  const cells = [[0, -1, 0], [0, 2, 0], ...[0, 1].flatMap((y) => [[1, y, 0], [-1, y, 0], [0, y, 1], [0, y, -1]])];
  return cells.map(([x, y, z]) => ({ at: `${x},${y},${z}`, b: bot.blockAt(f.offset(x, y, z)) })).filter(({ b }) => b?.boundingBox !== "block").map(({ at, b }) => `${at} ${b?.name}`);
}

async function rep(name: string, arm: Arm): Promise<Rep> {
  const { bot } = arena;
  const site = SITES[name];
  const top = C.y + topOf(site);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  // The site built while the bot is away: its chunks and their light come whole with the teleport.
  await arena.reset();
  await build(site);
  await sleep(2500);
  await h.run(`tp ${bot.username} ${C.x + 0.5} ${C.y + site.feet} ${C.z + 0.5}`);
  await eventually(() => ["stone", "dirt"].includes(h.nameAt({ x: C.x + 1, y: C.y + site.feet, z: C.z }) ?? "") && bot.entity.position.distanceTo(new Vec3(C.x + 0.5, C.y + site.feet, C.z + 0.5)) < 1 && !!bot.blockAt(new Vec3(C.x + R, top, C.z + R)) && !!bot.blockAt(new Vec3(C.x - R, top, C.z - R)), "the bot in its tunnel", 30000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await kit(site);
  await arena.cmd("time set 14000");
  await eventually(() => Math.abs((bot.time.timeOfDay % 24000) - 14000) < 300, "the night at the client", 5000);
  await sleep(1000);
  forgetCaution(bot);
  forgetStronghold(bot);
  forgetWentBelow(bot);
  setPerception(bot, VANILLA);
  const on = arm === "fix";
  Object.assign(dayUpKnobs, { legs: true, night: true, deep: on || !!site.sea, throws: on || !!site.sea });
  seaRiseKnobs.on = on;
  assert.ok(undergroundAt(bot), "the tunnel counts as below ground");

  const t0 = Date.now();
  const lines: string[] = [];
  const calls: string[] = [];
  const under = (): number => r1(top - bot.entity.position.y);
  const stamp = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s under ${under()}`;
  let thrown: Rep["thrown"] = null;
  let wait: Rep["wait"] = null;
  let waitSeen = 0;
  let leastAir = 20;
  let leastHealth = bot.health;
  const health = bot.health;
  let died = false;
  const eyes = inventoryCount(bot, "ender_eye");
  const onStep = (line: string): void => {
    lines.push(`${stamp()} step: ${String(line).slice(0, 420)}`);
    if (/walled in under the top/.test(line) && !waitSeen) waitSeen = Date.now();
  };
  const onUp = (data: unknown): void => {
    lines.push(`${stamp()} day_up ${JSON.stringify(data).slice(0, 420)}`);
  };
  const onReaction = (d: { name?: string; outcome?: string }): void => {
    lines.push(`${stamp()} reaction ${d?.name}: ${(d?.outcome ?? "").slice(0, 160)}`);
  };
  const onDeath = (): void => {
    died = true;
  };
  // Under a sea: what changes in the cells about the bot (the opening, what comes down, the water).
  const onBlock = (was: { name?: string } | null, now: { name?: string; position?: Vec3 } | null): void => {
    const at = now?.position;
    if (!site.sea || !at || was?.name === now?.name || Math.abs(at.x - C.x) > 1 || Math.abs(at.z - C.z) > 1 || Math.abs(at.y - bot.entity.position.y) > 3) return;
    lines.push(`${stamp()} (${at.x - C.x}, ${at.y - C.y}, ${at.z - C.z}) ${was?.name} -> ${now?.name}, in hand ${bot.heldItem?.name ?? "nothing"}`);
  };
  bot.on("blockUpdate", onBlock as never);
  bot.on("stronghold_search" as never, onStep as never);
  bot.on("day_up" as never, onUp as never);
  bot.on("reaction_end" as never, onReaction as never);
  bot.on("death", onDeath);
  let ended = false;
  let airSaid = 0;
  let trackSaid = 0;
  const sampler = setInterval(() => {
    if (process.env.RISE1_TRACK && Date.now() - trackSaid >= 500) {
      trackSaid = Date.now();
      const p = bot.entity.position;
      const keys = (["forward", "back", "left", "right", "jump", "sneak", "sprint"] as const).filter((k) => bot.getControlState(k)).join(",");
      const f = p.floored();
      lines.push(`${stamp()} track (${r1(p.x - C.x)}, ${r1(p.y - C.y)}, ${r1(p.z - C.z)}) keys ${keys || "none"}, hand ${bot.heldItem?.name ?? "nothing"}, under ${bot.blockAt(f.offset(0, -1, 0))?.name}, column up ${[0, 1, 2, 3, 4, 5].map((dy) => bot.blockAt(f.offset(0, dy, 0))?.name).join(" ")}`);
    }
    if ((bot.oxygenLevel ?? 20) < 20 && Date.now() - airSaid >= 500) {
      airSaid = Date.now();
      const p = bot.entity.position;
      lines.push(`${stamp()} air ${bot.oxygenLevel} at (${r1(p.x - C.x)}, ${r1(p.y - C.y)}, ${r1(p.z - C.z)}), feet in ${bot.blockAt(p.floored())?.name}, eyes in ${bot.blockAt(p.offset(0, 1.62, 0).floored())?.name}`);
    }
    leastAir = Math.min(leastAir, bot.oxygenLevel ?? 20);
    leastHealth = Math.min(leastHealth, bot.health);
    if (!thrown && inventoryCount(bot, "ender_eye") < eyes) {
      thrown = { under: under(), seconds: r1((Date.now() - t0) / 1000) };
      lines.push(`${stamp()} the first eye flies`);
      setTimeout(() => arena.body.interrupt("rise1 drill: the first eye has flown"), 1500);
    }
    if (waitSeen && !ended && Date.now() - waitSeen >= WATCH_MS) {
      ended = true;
      wait = { under: under(), open: openRound(), seconds: r1((Date.now() - t0) / 1000) };
      lines.push(`${stamp()} the wait watched: open round it ${JSON.stringify(wait.open)}`);
      void (site.ends === "shield" ? arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield") : arena.cmd("time set 1000"));
    }
  }, 100);
  arena.body.reflexes.start();
  try {
    while (!thrown && !died && Date.now() - t0 < CASE_MS) {
      const left = Math.max(20, Math.floor((CASE_MS - (Date.now() - t0)) / 1000));
      const r = await arena.body.runProgram(`return await mc.findStronghold({ maxSeconds: ${left} });`, { timeoutMs: (left + 15) * 1000 });
      const v = r.value as { stage?: string; stoppedBecause?: string } | undefined;
      calls.push(`${stamp()} ${r.status} after ${r1(r.durationMs / 1000)} s, ${v?.stage ?? "-"}: ${(v?.stoppedBecause ?? r.error?.message ?? "").slice(0, 300)}`);
      await sleep(500);
    }
  } finally {
    clearInterval(sampler);
    bot.removeListener("stronghold_search" as never, onStep as never);
    bot.removeListener("day_up" as never, onUp as never);
    bot.removeListener("reaction_end" as never, onReaction as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("blockUpdate", onBlock as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    stopNavigation(bot);
    bot.clearControlStates();
  }
  return { name, arm, thrown, wait, leastAir, healthLost: r1(health - leastHealth), died, calls, lines };
}

function say(t: TestContext, r: Rep, n: number): void {
  const thrown = r.thrown ? `the first eye ${r.thrown.under} under the top after ${r.thrown.seconds} s` : "no eye thrown";
  const wait = r.wait ? `, waited ${r.wait.under} under the top (open round it: ${r.wait.open.join("; ") || "nothing"})` : "";
  t.diagnostic(`RISE1 ${r.name} ${r.arm} #${n}: ${thrown}${wait}, least air ${r.leastAir}, health lost ${r.healthLost}${r.died ? ", DIED" : ""}`);
  for (const c of r.calls) t.diagnostic(`  call ${c}`);
  for (const l of r.lines) t.diagnostic(`  ${l}`);
}

for (const name of CASES) {
  test(`rise1 ${name}: mc.findStronghold from deep below ground at night`, { timeout: 30 * 60_000 }, async (t) => {
    const site = SITES[name];
    const reps: Rep[] = [];
    for (let n = 1; n <= REPS; n++) {
      for (const arm of ARMS) {
        const r = await rep(name, arm);
        reps.push(r);
        say(t, r, n);
      }
    }
    if (process.env.MEASURE) return;
    for (const r of reps) {
      assert.ok(r.thrown, `${r.arm}: an eye flew`);
      if (r.arm === "line") {
        assert.ok(r.thrown.under >= Math.min(10, topOf(site) - site.feet - 1), `line: thrown from below (${r.thrown.under} under the top)`);
        continue;
      }
      assert.ok(!r.died, "fix: alive");
      assert.ok(r.thrown.under <= 1.5, `fix: thrown at the surface (${r.thrown.under} under the top)`);
      assert.ok(r.healthLost <= 2, `fix: no hurt to speak of (${r.healthLost})`);
      if (site.sea) assert.ok(r.leastAir >= 4, `fix: air left (${r.leastAir})`);
      if (!site.shield) {
        assert.ok(r.wait, "fix: a wait under the top");
        const bed = site.sea ? site.layers.slice(1).reduce((k, [, v]) => k + v, 0) : 0;
        assert.ok(r.wait.under - bed <= 10, `fix: near the top (${r.wait.under} under it)`);
        assert.deepEqual(r.wait.open, [], "fix: walled in");
        assert.ok(r.thrown.seconds > r.wait.seconds, "fix: no eye before the wait was over");
      } else assert.equal(r.wait, null, "fix: no wait with the gear whole");
    }
  });
}
