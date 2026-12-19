// Round 11f (docs/phases/11f.md), server tests of mc.smashCrystal on the real island: the End reset as the g3 runs have
// it (10 crystals on their pillars, two caged, the dragon flying), the bot in iron armour with g3-few-arrows' kit but
// no bow or arrow, its reflexes on, each crystal by the program the model calls. What each strike cost (the health
// in the second after it), how the body was covered (the server's count), the time, the way down, and what the
// dragon did meanwhile; then the naked controls: a strike from the same place without the cover.
// CRYSTAL11F_MAX (default 10) caps the crystals of the first test. old5b (docs/phases/old5b.md): CRYSTAL_STAND=line keeps a
// stand on a tower of the bot's own (crystalHand.ts crystalStandKnobs.ownTower off, the line); the summary counts the calls
// that failed on such a stand ("no path" to a stand's foot, a tower up stopped by a block over the head).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";

import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { Body } from "./body";
import { chooseWeapon } from "./combat";
import { besideStands, coverStands, crystalBox, crystalSite, bodyExposure, shapesOf, STRIKE_REACH } from "./crystalCover";
import { comeDown, crystalStandKnobs, planSmash, towerUp } from "./crystalHand";
import { equipUnlocked } from "./items";
import { goTo } from "./nav";
import { boxSight, eyesOf } from "./vanilla";
if (process.env.CRYSTAL_STAND === "line") crystalStandKnobs.ownTower = false;

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "SmashTestBot" });
  bot.on("error", () => undefined);
});

after(async () => {
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

const KIT = [
  { item: "minecraft:iron_sword", count: 1 },
  { item: "minecraft:diamond_pickaxe", count: 1 },
  { item: "minecraft:cobblestone", count: 128 },
  { item: "minecraft:cooked_beef", count: 12 },
  { item: "minecraft:water_bucket", count: 1 }
];
const WEAR_IRON = ["head iron_helmet", "chest iron_chestplate", "legs iron_leggings", "feet iron_boots"].map((pair) => {
  const [slot, item] = pair.split(" ");
  return `item replace entity {bot} armor.${slot} with minecraft:${item}`;
});

/**
 * old5 (docs/phases/old5.md): a call cut by a reflex after its strike. 11f's calls ended with their strike's result; since
 * 11h and 11r the flying dragon's reflexes cut a call up there after the strike too (dodge_fireball, leave_height: the
 * owner's word of 2026-11-27, off the tower at once), and the crystal is gone with no result. old5's ch1 (alone): the
 * crystals at (33.5, 101, -24.5) and (-41.5, 95, -0.5) destroyed so, the bot on the top's level at each cut, 0.4 taken in
 * each call, as every covered strike takes. Nothing else breaks a crystal here (no bow; a dragon fireball's cloud hurts the
 * living only), so such a crystal is the call's kill, by the way the program takes at that pillar (planSmash: beside where
 * a stand is, else over a cover), its damage the call's largest hurt.
 */
function cutKill(way: string, damageEvents: number[]): Record<string, unknown> {
  return { target: "end_crystal", killed: true, way, damage: Math.max(0, ...damageEvents), cut: true };
}

/**
 * old5 (docs/phases/old5.md): the controls measure what a strike without the cover costs, nothing of the dragon. Their
 * setup moves (a walk and a tower of the test's own, no model to call again) were cut under the flying dragon: 14d's record
 * (2026-11-29: "every red of the controls was in the test's own setup moves under a live dragon", its goTo "something else
 * took over the movement" twice, its tower "nothing under the feet" twice; open: the controls' setup), 21g, 21g2, and old5's
 * ch1 ("goTo (40.5, 59, -1.5): something else took over the movement"). For them the dragon is held still (no AI, the
 * hovering phase) high over the island's middle, out of every pillar's way.
 */
async function holdDragon(): Promise<void> {
  const held = await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {NoAI:1b,DragonPhase:10}");
  assert.match(held, /^Modified entity data/, `the dragon held: ${held}`);
  const moved = await inEnd("tp @e[type=minecraft:ender_dragon,limit=1] 0 180 0");
  assert.match(moved, /^Teleported/, `the dragon over the island's middle: ${moved}`);
  await sleep(1000);
}

/** The End reset with its crystals, the kit, iron worn, no effect left, the bot on the island west of the platform. */
async function onTheIsland(): Promise<void> {
  await prepareBot(bot, rcon, { end: {}, give: KIT, commands: WEAR_IRON }, undefined, trace);
  await rcon.send(`effect clear ${bot.username}`);
  await inEnd(`spreadplayers 25 0 0 1 false ${bot.username}`);
  for (let i = 0; i < 100 && !(bot.entity.onGround && Math.hypot(bot.entity.position.x - 25, bot.entity.position.z) < 3); i++) await sleep(100);
  await sleep(2000);
}

const crystals = (): Entity[] => Object.values(bot.entities).filter((e) => e.name === "end_crystal" && e.position && Math.hypot(e.position.x, e.position.z) > 30);
const difficulty = async (): Promise<string> => (await rcon.send("difficulty")).replace(/^.*difficulty is /i, "").trim();

interface Smash {
  crystal: string;
  radius: number;
  caged: boolean;
  status: string;
  value: Record<string, unknown> | null;
  error: string | null;
  reflexes: string[];
  damageEvents: number[];
  died: boolean;
  ms: number;
  /** Where the bot is when the call ended. */
  at?: string;
}

test("by hand on the real island, every crystal by mc.smashCrystal: each strike covered and next to no damage through iron; the time, the way down and the dragon meanwhile", async (t) => {
  await onTheIsland();
  t.diagnostic(`difficulty ${await difficulty()}`);
  const body = new Body(bot);
  const results: Smash[] = [];
  const cap = Number(process.env.CRYSTAL11F_MAX ?? 10);
  // A crystal the program failed at four times is left (said in the results), the next one taken. old5 (docs/phases/old5.md):
  // 11f gave each crystal two calls (2026-11-26); the reflexes of the flying dragon that cut a call came after it
  // (show_to_dragon, 11h, the same day; leave_height and charge_hole, 11r, 2026-11-27, the owner's word: off the tower with
  // the water bucket at once), and the model calls again after each cut. Since then most calls are cut (21g2: the six crystals not
  // done cut 13 times; the base run of old5: all 8 calls at the four pillars of radius 4 and 5, the second way's only), so
  // the second way was asked of chance. Two rounds of a call and its retry a crystal now, the loop's turns to match.
  const failed = new Map<number, number>();
  const FAILS_LEFT = 4;
  // old5b: the calls that failed on a stand on a tower of the bot's own (old5's ch1 and ch2).
  const STAND_ERROR = /no path from|above the head/;
  let standErrors = 0;
  // old5b: the case itself, before each call: the plan from where the bot stands with the knob on and off; where they differ
  // a stand on a tower of the bot's own was there (passed over on the fix, taken on the line). Counted and printed with the
  // call's outcome after it.
  let ownTowerCases = 0;
  const ownTowerCase = (crystal: { x: number; y: number; z: number }): string | null => {
    const s = crystalSite((p) => bot.blockAt(p, false), crystal);
    if (!s) return null;
    const was = crystalStandKnobs.ownTower;
    const said = (r: ReturnType<typeof planSmash>): string => ("way" in r ? `${r.way.kind} foot (${r.way.foot.x}, ${r.way.foot.y}, ${r.way.foot.z})` : `none`);
    try {
      crystalStandKnobs.ownTower = true;
      const fix = said(planSmash(bot, s));
      crystalStandKnobs.ownTower = false;
      const line = said(planSmash(bot, s));
      return fix === line ? null : `line ${line}; fix ${fix}`;
    } finally {
      crystalStandKnobs.ownTower = was;
    }
  };
  try {
    for (let i = 0; i < cap + 10; i++) {
      if (results.filter((s) => s.status.startsWith("ok")).length >= cap) break;
      const left = crystals().filter((c) => (failed.get(c.id) ?? 0) < FAILS_LEFT).sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position));
      if (left.length === 0) break;
      const target = left[0];
      const site = crystalSite((p) => bot.blockAt(p, false), target.position);
      // old5: the way the program takes at this pillar from the ground (planSmash's order), for a call cut after its strike.
      const wayHere = site ? (besideStands((p) => bot.blockAt(p, false), site).length > 0 ? "beside the pillar" : "over a cover on its top") : "unknown";
      // 11r: CRYSTAL11F_BLOCKS (default 64): the cobblestone carried before each crystal, set to it (36: under 11f's 40 for
      // a drop, so the line digs its towers down and the fix drops: the way down measured).
      const want = Number(process.env.CRYSTAL11F_BLOCKS ?? 64);
      const have = bot.inventory.items().filter((it) => it.name === "cobblestone").reduce((n, it) => n + it.count, 0);
      if (process.env.CRYSTAL11F_BLOCKS) {
        await rcon.send(`clear ${bot.username} minecraft:cobblestone`);
        await rcon.send(`give ${bot.username} minecraft:cobblestone ${want}`);
      } else if (have < 64) await rcon.send(`give ${bot.username} minecraft:cobblestone 64`);
      if (!bot.inventory.items().some((it) => it.name === "water_bucket")) await rcon.send(`clear ${bot.username} minecraft:bucket`).then(() => rcon.send(`give ${bot.username} minecraft:water_bucket 1`));
      await sleep(500);
      const caseHere = ownTowerCase(target.position);
      const t0 = Date.now();
      const r = await body.runProgram(`return await mc.smashCrystal(${target.id});`, { timeoutMs: 300000 });
      if (caseHere) {
        ownTowerCases++;
        console.log(`CRYSTAL11F_OWNTOWER first call at (${target.position.x}, ${target.position.y}, ${target.position.z}): ${caseHere}; the call ${r.status}${r.error ? `: ${r.error.message.slice(0, 160)}` : ""}`);
      }
      const smash: Smash = {
        crystal: `(${target.position.x}, ${target.position.y}, ${target.position.z})`,
        radius: site?.radius ?? -1,
        caged: (site?.bars ?? 0) > 0,
        status: r.status,
        value: (r.value as Record<string, unknown> | undefined) ?? null,
        error: r.error ? `${(r.error as { code?: string }).code ?? ""}: ${r.error.message}` : null,
        reflexes: r.events.filter((e) => e.type === "reflex").map((e) => `${(e as { name: string }).name}: ${String((e as { detail?: string }).detail ?? "").slice(0, 160)}`),
        damageEvents: r.events.filter((e) => e.type === "damage").map((e) => (e as { amount: number }).amount),
        died: !!r.death,
        ms: Date.now() - t0,
        at: `(${bot.entity.position.x.toFixed(1)}, ${bot.entity.position.y.toFixed(1)}, ${bot.entity.position.z.toFixed(1)})`
      } as Smash;
      if (r.status !== "ok" && !r.death && bot.entities[target.id] !== target) {
        smash.status = "ok (the call cut after its strike)";
        smash.value = cutKill(wayHere, smash.damageEvents);
      }
      results.push(smash);
      if (STAND_ERROR.test(smash.error ?? "")) standErrors++;
      console.log(`CRYSTAL11F ${JSON.stringify(smash)}`);
      t.diagnostic(JSON.stringify(smash));
      if (smash.died) break;
      // Interrupted by a reflex (a fireball, the breath): once more from where it is, as the model would.
      if (r.status !== "ok" && bot.entities[target.id] === target) {
        const caseAgain = ownTowerCase(target.position);
        const again = await body.runProgram(`return await mc.smashCrystal(${target.id});`, { timeoutMs: 300000 });
        if (caseAgain) {
          ownTowerCases++;
          console.log(`CRYSTAL11F_OWNTOWER retry at (${target.position.x}, ${target.position.y}, ${target.position.z}): ${caseAgain}; the call ${again.status}${again.error ? `: ${again.error.message.slice(0, 160)}` : ""}`);
        }
        const p0 = bot.entity.position;
        const retry = {
          crystal: smash.crystal,
          retry: true,
          status: again.status,
          value: again.value ?? null,
          error: again.error?.message ?? null,
          died: !!again.death,
          at: `(${p0.x.toFixed(1)}, ${p0.y.toFixed(1)}, ${p0.z.toFixed(1)})`,
          reflexes: again.events.filter((e) => e.type === "reflex").map((e) => `${(e as { name: string }).name}: ${String((e as { detail?: string }).detail ?? "").slice(0, 200)}`),
          damageEvents: again.events.filter((e) => e.type === "damage").map((e) => (e as { amount: number }).amount)
        };
        if (STAND_ERROR.test(retry.error ?? "")) standErrors++;
        console.log(`CRYSTAL11F ${JSON.stringify(retry)}`);
        t.diagnostic(JSON.stringify(retry));
        if (again.status === "ok") results[results.length - 1] = { ...smash, status: "ok (second call)", value: again.value as Record<string, unknown> };
        else if (!again.death && bot.entities[target.id] !== target) results[results.length - 1] = { ...smash, status: "ok (the second call cut after its strike)", value: cutKill(wayHere, retry.damageEvents) };
        else failed.set(target.id, (failed.get(target.id) ?? 0) + 1);
        if (again.death) break;
      }
      if (r.status !== "ok" && bot.entities[target.id] === target) failed.set(target.id, (failed.get(target.id) ?? 0) + 1);
    }
  } finally {
    body.reflexes.stop();
  }
  const ok = results.filter((s) => s.status.startsWith("ok") && s.value?.killed === true);
  const ways = new Set(ok.map((s) => String(s.value?.way)));
  const summary = { n: results.length, killed: ok.length, ways: [...ways], damage: ok.map((s) => s.value?.damage), seconds: ok.map((s) => s.value?.seconds), died: results.some((s) => s.died), line: !crystalStandKnobs.ownTower, standErrors, ownTowerCases };
  console.log(`CRYSTAL11F_SUMMARY ${JSON.stringify(summary)}`);
  t.diagnostic(JSON.stringify(summary));
  assert.ok(ok.length >= 5, `at least 5 crystals by hand: ${JSON.stringify(summary)}`);
  assert.equal(ways.size, 2, `both ways: ${JSON.stringify(summary)}`);
  for (const s of ok) assert.ok(Number(s.value?.damage ?? 99) < 2, `next to no damage from the strike: ${JSON.stringify(s)}`);
  assert.equal(summary.died, false);
});

/** A strike from where the bot stands now, without any cover check: the control. What it cost and the server's count. */
async function nakedStrike(body: Body, crystal: Entity): Promise<{ damage: number; seen: string; feet: string }> {
  const ctx = body.context();
  const site = crystalSite((p) => bot.blockAt(p, false), crystal.position)!;
  const exposure = bodyExposure(shapesOf((p) => bot.blockAt(p, false)), site.center, bot.entity.position);
  const sight = boxSight(bot.world, eyesOf(bot), crystalBox(site.center), STRIKE_REACH);
  assert.ok(sight.ok, `the crystal in sight and reach for the control: ${JSON.stringify(sight)}`);
  const before = bot.health;
  let lowest = before;
  const onHealth = (): void => {
    lowest = Math.min(lowest, bot.health);
  };
  bot.on("health", onHealth);
  try {
    await ctx.hand.run(async () => {
      const weapon = chooseWeapon(bot);
      if (weapon) await equipUnlocked(ctx, weapon);
      await bot.lookAt(sight.point, true);
      bot.attack(crystal);
    });
    await sleep(1500);
  } finally {
    bot.removeListener("health", onHealth);
  }
  const p = bot.entity.position;
  return { damage: Math.round((before - lowest) * 10) / 10, seen: `${exposure.seen}/${exposure.total}`, feet: `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})` };
}

test("the naked controls: a strike from the same stands without the cover (beside the pillar a block higher, on the top without the two blocks)", async (t) => {
  await onTheIsland();
  await holdDragon();
  const body = new Body(bot);
  const out: Array<Record<string, unknown>> = [];
  try {
    const sites = crystals().map((c) => ({ c, site: crystalSite((p) => bot.blockAt(p, false), c.position) })).filter((x) => x.site);
    // Beside: a pillar of radius 2 or 3 without a cage; the tower one block higher than the program's stand.
    const small = sites.filter((x) => x.site!.radius <= 3 && x.site!.bars === 0).sort((a, b) => a.c.position.distanceTo(bot.entity.position) - b.c.position.distanceTo(bot.entity.position))[0];
    if (small) {
      const site = small.site!;
      const stand = besideStands((p) => bot.blockAt(p, false), site)[0];
      const ctx = body.context();
      await goTo(ctx, { x: stand.foot.x + 0.5, y: stand.foot.y, z: stand.foot.z + 0.5 }, { range: 0, timeoutMs: 120000 });
      await towerUp(ctx, stand.feet.y + 1, Date.now() + 120000);
      const r = await nakedStrike(body, small.c);
      const row = { way: "beside, a block higher (the feet on the top's level)", radius: site.radius, ...r };
      out.push(row);
      console.log(`CRYSTAL11F_CONTROL ${JSON.stringify(row)}`);
      t.diagnostic(JSON.stringify(row));
      await comeDown(ctx, stand.foot.y, "dig");
    }
    // Cover: a pillar of radius 4 or 5, onto its top at the cover stand, no cover placed, struck standing.
    const wide = sites.filter((x) => x.site!.radius >= 4).sort((a, b) => a.c.position.distanceTo(bot.entity.position) - b.c.position.distanceTo(bot.entity.position))[0];
    if (wide && bot.health > 0) {
      await rcon.send(`effect give ${bot.username} minecraft:instant_health 1 10 true`);
      const site = wide.site!;
      const stand = coverStands((p) => bot.blockAt(p, false), site)[0];
      const ctx = body.context();
      await goTo(ctx, { x: stand.foot.x + 0.5, y: stand.foot.y, z: stand.foot.z + 0.5 }, { range: 0, timeoutMs: 120000 });
      await towerUp(ctx, stand.tower.y, Date.now() + 120000);
      await goTo(ctx, { x: stand.feet.x + 0.5, y: stand.feet.y, z: stand.feet.z + 0.5 }, { range: 0, timeoutMs: 30000 });
      const r = await nakedStrike(body, wide.c);
      const row = { way: "on the top 3 out, no cover, standing", radius: site.radius, ...r };
      out.push(row);
      console.log(`CRYSTAL11F_CONTROL ${JSON.stringify(row)}`);
      t.diagnostic(JSON.stringify(row));
    }
  } finally {
    body.reflexes.stop();
  }
  assert.ok(out.length >= 1, "a control was struck");
  for (const row of out) assert.ok(Number(row.damage) >= 2, `the naked strike hurts: ${JSON.stringify(row)}`);
});


