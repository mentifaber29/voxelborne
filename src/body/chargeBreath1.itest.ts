// Round breath1 (docs/phases/breath1.md) on the server: no hole against the dragon's charge whose bottom lies in its breath
// (dragonCharge.ts chargeSite). A whole run's bot stood on the End's ground at feet 59, 2.7 from the middle of a fireball's cloud
// lying at 58, one level under it and 5.4 wide: over it, unhurt. The scan's end was to charge it; the hole two deep took it down
// into the cloud: three hurts of 4 in 3 s, 14.4 to dead, with no shield, before the dragon had come.
// The charge has to be foreseen, as the run's was: one dragon for all reps that has found the bot in a scan before (`shown`; again
// after a death, the respawned bot being a new one to it), and show_to_dragon off (DRAGON_SIGHT_WORKAROUND's knob, as 11r's test has
// it: it walks the bot into the scan's 20, and the dragon breathes at it there and charges no one).
// A rep, after 11r's test (dragonCharge11r.itest.ts): the bot on the island's ground 30 to 40 out where the line digs a hole two
// deep under it, max health BREATH1_HEALTH (14), iron armour, no shield, no resistance, a stone pickaxe, 12 end stone and
// cobblestone as the run's; a program that waits; the dragon sent down. As its scan begins a cloud is summoned as a fireball
// leaves it (radius 5, growing as the game's, the dragon its owner), 2.7 off across. The ground round the stand is put back after it.
// Cases (BREATH1_CASES, "case:reps", default "under:3,level:1,none:2"): the cloud one level under the feet (the run's); on the feet's
// own level (11r's line: the hole is the way out of it, a control); no cloud (a control).
// Arms (BREATH1_ARMS, default "line,fix"): chargeKnobs.breath off and on.
// Measured (one BREATH1 line a rep): the breath's hurts by the feet's height, the least health, the throw, deaths, the words of
// charge_hole. Asserted: with the fix in "under" no hole is dug, no hurt of the breath, no death; the controls the same words with
// the knob on as the line has them (a hole dug, never "breath lies").
// 2026-12-30: under, the line 5, 4 and 6 hurts of the breath in the hole, health 14 to 2, dead, dead; the fix none in 3 reps, no hole, 14
// all through. level and none: the same hole two deep with the knob off and on, no hurt. The dragon touched the bot in no rep.
// Needs a test server: npm run test:file -- src/body/chargeBreath1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { RconClient } from "../server/rcon";
import { Body } from "./body";
import { breathClouds } from "./breath";
import { dragonPhase, isDragon, perchY } from "./dragon";
import { CHARGE_HOLE_DEPTH, chargeKnobs, holeSite } from "./dragonCharge";
import { dragonSight, dragonSightKnobs, noteDragonSight, showsAt } from "./dragonSight";

const PLAN = (process.env.BREATH1_CASES ?? "under:3,level:1,none:2").split(",").map((s) => s.trim().split(":")).map(([kase, reps]) => ({ kase, reps: Number(reps ?? 1) }));
const CASES = PLAN.map((c) => c.kase);
const ARMS = (process.env.BREATH1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const HEALTH = Number(process.env.BREATH1_HEALTH ?? 14);
const KNOB = chargeKnobs.breath;
const SIGHT_KNOB = dragonSightKnobs.workaround;
const SITTING = new Set([5, 6, 7]);
/** The cloud's middle from the bot's (the run's: 24.5, 29.3 from 26.47, 31.19). */
const OFF = { x: -1.97, z: -1.89 };

let bot: Bot;
let rcon: RconClient;
let deaths = 0;
/** The bot's own motion packets (blocks a tick), and its hurts by what did them. */
const pushes: Array<{ t: number; across: number }> = [];
const hurts: Array<{ t: number; by: string; feet: number; health: number }> = [];
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const r1 = (v: number): number => Math.round(v * 10) / 10;

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "Breath1Bot" });
  bot.on("error", () => undefined);
  bot.on("death", () => {
    deaths += 1;
  });
  const client = (bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("entity_velocity", (p) => {
    const v = p.velocity as { x: number; z: number } | undefined;
    if (bot.entity && p.entityId === bot.entity.id && v) pushes.push({ t: Date.now(), across: Math.hypot(v.x, v.z) });
  });
  client.on("damage_event", (p) => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const direct = bot.entities[Number(p.sourceDirectId) - 1];
    hurts.push({ t: Date.now(), by: direct?.name ?? "none", feet: r1(bot.entity.position.y), health: r1(bot.health) });
  });
});

after(async () => {
  chargeKnobs.breath = KNOB;
  dragonSightKnobs.workaround = SIGHT_KNOB;
  await rcon?.send(`attribute ${bot.username} minecraft:max_health base set 20`).catch(() => undefined);
  await inEnd("kill @e[type=minecraft:area_effect_cloud]").catch(() => undefined);
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, () => undefined).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

const dragonEntity = (): Entity | null => Object.values(bot.entities).find((e) => isDragon(e) && !!e.position) ?? null;
const phaseNow = (): number | null => {
  const d = dragonEntity();
  return d ? dragonPhase(bot, d) : null;
};
const look = (x: number, y: number, z: number) => bot.blockAt(new Vec3(x, y, z));

/** The stands 30 to 40 out where the line digs its hole two deep in the bot's own column, 30 degrees apart at least. */
function stands(n: number): Array<{ x: number; y: number; z: number }> {
  const out: Array<{ x: number; y: number; z: number; bearing: number }> = [];
  for (let bearing = 0; bearing < 360 && out.length < n; bearing += 10) {
    if (out.some((s) => bearing - s.bearing < 30)) continue;
    for (let away = 32; away <= 38; away += 2) {
      const x = Math.floor(Math.cos((bearing * Math.PI) / 180) * away);
      const z = Math.floor(Math.sin((bearing * Math.PI) / 180) * away);
      let y = 80;
      while (y > 50 && look(x, y - 1, z)?.boundingBox !== "block") y--;
      const feet = { x: x + 0.5, y, z: z + 0.5 };
      const site = holeSite(look, feet, perchY(bot));
      if (!("cell" in site) || !site.own || site.depth !== CHARGE_HOLE_DEPTH) continue;
      out.push({ ...feet, bearing });
      break;
    }
  }
  return out;
}

async function kitUp(): Promise<void> {
  await rcon.send(`clear ${bot.username}`);
  for (const [item, count] of [["stone_sword", 1], ["stone_pickaxe", 1], ["end_stone", 12], ["cobblestone", 64], ["cooked_porkchop", 12]]) await rcon.send(`give ${bot.username} minecraft:${item} ${count}`);
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await rcon.send(`item replace entity ${bot.username} armor.${slot} with minecraft:${item}`);
}

/** Puts the bot at a place and waits until it stands there. */
async function standAt(p: { x: number; y: number; z: number }): Promise<void> {
  await inEnd(`tp ${bot.username} ${p.x} ${p.y} ${p.z}`);
  const until = Date.now() + 8000;
  while (Date.now() < until && !(bot.entity.onGround && Math.abs(bot.entity.position.x - p.x) < 0.3 && Math.abs(bot.entity.position.z - p.z) < 0.3)) await sleep(100);
}

/** Away from the portal in flight, then sent down to it (11r's). */
async function sendDown(): Promise<void> {
  const until = Date.now() + 90000;
  for (;;) {
    const d = dragonEntity();
    const ph = phaseNow();
    if (Date.now() > until || (d && ph !== null && !SITTING.has(ph) && ph !== 2 && ph !== 3 && ph !== 4 && Math.hypot(d.position.x, d.position.z) > 35)) break;
    await sleep(250);
  }
  await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:2}");
}

/** The highest ground's feet at a column. */
function feetAt(x: number, z: number): number {
  let y = 80;
  while (y > 50 && look(x, y - 1, z)?.boundingBox !== "block") y--;
  return y;
}

/** The dragon has found the bot in a scan (its cache): the bot stands, unhurt by anything, where a sitting dragon sees it, no reflexes on. */
async function shown(): Promise<void> {
  if (dragonSight(bot)?.look === "seen" && dragonSight(bot)?.dragonId === dragonEntity()?.id) return;
  const spots: Array<{ x: number; y: number; z: number }> = [];
  for (let bearing = 0; bearing < 360; bearing += 15) {
    for (const away of [15, 13, 17]) {
      const x = Math.floor(Math.cos((bearing * Math.PI) / 180) * away);
      const z = Math.floor(Math.sin((bearing * Math.PI) / 180) * away);
      const feet = { x: x + 0.5, y: feetAt(x, z), z: z + 0.5 };
      if (showsAt(bot, feet, [])) spots.push(feet);
    }
  }
  assert.ok(spots.length > 0, "a place where the sitting dragon sees the bot");
  await rcon.send(`effect give ${bot.username} minecraft:resistance 300 4 true`);
  await standAt(spots[0]);
  await sendDown();
  const until = Date.now() + 90000;
  while (Date.now() < until && noteDragonSight(bot)?.look === "pending") await sleep(50);
  assert.equal(dragonSight(bot)?.look, "seen", `the dragon found the bot at ${JSON.stringify(spots[0])}`);
  await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:4}");
}

/** The ground round a stand as it was (name by name; the End's ground has no states), put back after a rep. */
function groundRound(p: { x: number; y: number; z: number }): () => Promise<void> {
  const was = new Map<string, string>();
  const [cx, cy, cz] = [Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)];
  const each = (f: (x: number, y: number, z: number) => void): void => {
    for (let x = cx - 4; x <= cx + 4; x++) for (let y = cy - 7; y <= cy + 5; y++) for (let z = cz - 4; z <= cz + 4; z++) f(x, y, z);
  };
  each((x, y, z) => was.set(`${x} ${y} ${z}`, bot.blockAt(new Vec3(x, y, z))?.name ?? "air"));
  return async () => {
    const off: string[] = [];
    each((x, y, z) => {
      const now = bot.blockAt(new Vec3(x, y, z))?.name;
      const then = was.get(`${x} ${y} ${z}`)!;
      if (now !== undefined && now !== then) off.push(`${x} ${y} ${z} minecraft:${then}`);
    });
    for (const o of off) await inEnd(`setblock ${o}`);
  };
}

async function freshDragon(): Promise<void> {
  await prepareBot(bot, rcon, { end: { crystals: false } }, undefined, () => undefined);
  await sleep(1500);
}

interface Rep {
  case: string;
  arm: string;
  rep: number;
  mode: string;
  charged: boolean;
  /** The summoned cloud as the client had it: its middle from the bot's feet and its radius, first and last seen. */
  cloud: string[];
  /** Hurts of the breath's cloud from the summoning to the dragon's going by. */
  breath: Array<{ s: number; feet: number; health: number }>;
  otherHurts: string[];
  health: string;
  thrown: number;
  died: boolean;
  words: string;
  /** Whether the dragon had found the bot before, so that the bot foresees the charge. */
  seen: string;
  /** Another cloud than the summoned one near the bot: the rep's breath hurts are not to be read. */
  strays: number;
}

async function rep(kase: string, arm: string, n: number, stand: { x: number; y: number; z: number }): Promise<Rep> {
  deaths = 0;
  pushes.length = 0;
  hurts.length = 0;
  await rcon.send(`effect clear ${bot.username}`);
  await rcon.send(`effect give ${bot.username} minecraft:fire_resistance 900 0 true`);
  await rcon.send(`attribute ${bot.username} minecraft:max_health base set ${HEALTH}`);
  await rcon.send(`effect give ${bot.username} minecraft:instant_health 1 10 true`);
  await kitUp();
  await inEnd("kill @e[type=minecraft:area_effect_cloud]");
  await standAt(stand);
  const putBack = groundRound(stand);
  const health0 = bot.health;
  const at = bot.entity.position.clone();
  const body = new Body(bot);
  body.reflexes.start();
  const cursor = body.events.cursor();
  let least = bot.health;
  let farthest = 0;
  let scanAt = 0;
  let chargeAt = 0;
  let chargeOver = 0;
  let leftAt = 0;
  let strays = 0;
  let mine: number | null = null;
  const cloud: string[] = [];
  let stop = false;
  const watch = setInterval(() => {
    const ph = phaseNow();
    if (ph === 6 && !scanAt) scanAt = Date.now();
    if (ph === 8 && !chargeAt) chargeAt = Date.now();
    if (scanAt && !chargeAt && !leftAt && ph === 4) leftAt = Date.now();
    if (chargeAt && !chargeOver && ph !== null && ph !== 8) chargeOver = Date.now();
    if (!bot.entity || deaths > 0) return;
    least = Math.min(least, bot.health);
    farthest = Math.max(farthest, Math.hypot(bot.entity.position.x - at.x, bot.entity.position.z - at.z));
    for (const e of Object.values(bot.entities)) {
      if (e.name !== "area_effect_cloud" || !scanAt) continue;
      if (mine === null && kase !== "none") mine = e.id;
      else if (e.id !== mine && e.position.distanceTo(at) < 9) strays++;
      if (e.id !== mine) continue;
      const c = breathClouds(bot).find((b) => b.id === e.id);
      const said = `${r1(e.position.x - at.x)} ${r1(e.position.y - at.y)} ${r1(e.position.z - at.z)}, radius ${c ? r1(c.radius) : "none"}`;
      if (cloud.length < 2) cloud.push(said);
      else cloud[1] = said;
    }
  }, 50);
  const holder = (async () => {
    while (!stop && deaths === 0) {
      await body.runProgram("await mc.wait(170000); return 'held';", { timeoutMs: 180000 });
      if (!stop) await sleep(3000);
    }
  })();
  let cloudAt = 0;
  try {
    await sendDown();
    const until = Date.now() + 120000;
    while (Date.now() < until && deaths === 0) {
      if (scanAt && !cloudAt) {
        cloudAt = Date.now();
        await inEnd("kill @e[type=minecraft:area_effect_cloud]");
        if (kase !== "none") {
          const y = Math.floor(at.y + 0.05) - (kase === "under" ? 1 : 0);
          const summon = (particle: string): Promise<string> => inEnd(`summon minecraft:area_effect_cloud ${(at.x + OFF.x).toFixed(2)} ${y} ${(at.z + OFF.z).toFixed(2)} {Radius:5.0f,Duration:600,RadiusPerTick:0.00667f,potion_contents:{custom_effects:[{id:"minecraft:instant_damage",amplifier:1b,duration:1}]},custom_particle:${particle}}`);
          // The particle's form differs between versions (25c's test).
          let summoned = await summon('{type:"minecraft:dragon_breath"}');
          if (!/Summoned/.test(summoned)) summoned = await summon('{type:"minecraft:dragon_breath",power:1.0f}');
          if (!/Summoned/.test(summoned)) throw new Error(`no cloud: ${summoned}`);
          await inEnd("data modify entity @e[type=minecraft:area_effect_cloud,limit=1] Owner set from entity @e[type=minecraft:ender_dragon,limit=1] UUID");
        }
      }
      if (chargeOver && Date.now() - chargeOver > 7000) break;
      // It took off and charged no one: the rep is none.
      if (leftAt && Date.now() - leftAt > 2000) break;
      await sleep(100);
    }
  } finally {
    stop = true;
    body.interrupt("the test: the rep is over");
    await holder;
    clearInterval(watch);
    body.reflexes.stop();
    await inEnd("kill @e[type=minecraft:area_effect_cloud]");
    // A dead bot's client is out of the End: what it left is the fresh dragon's stand's own (another stand is taken then).
    if (deaths === 0) await putBack();
  }
  const words = body.events.since(cursor).filter((e) => e.type === "reflex").map((e) => e as unknown as { name: string; detail: string });
  return {
    case: kase,
    arm,
    rep: n,
    mode: String(bot.game.gameMode),
    charged: chargeAt > 0,
    cloud,
    breath: hurts.filter((h) => h.by === "area_effect_cloud").map((h) => ({ s: r1((h.t - cloudAt) / 1000), feet: r1(h.feet - at.y), health: h.health })),
    otherHurts: hurts.filter((h) => h.by !== "area_effect_cloud").map((h) => `${h.by} at ${r1((h.t - cloudAt) / 1000)} s`),
    health: `${r1(health0)} to ${deaths > 0 ? "dead" : r1(least)}`,
    thrown: r1(farthest),
    died: deaths > 0,
    words: words.filter((e) => e.name === "charge_hole").map((e) => e.detail.slice(0, 400)).join(" || ") || `none (${words.map((e) => e.name).join(", ")})`,
    seen: dragonSight(bot)?.look ?? "none",
    strays
  };
}

test("breath1: the hole against the dragon's charge over a breath cloud, line and fix", { timeout: 3600000 }, async (t) => {
  dragonSightKnobs.workaround = false;
  await freshDragon();
  let places = stands(6);
  assert.ok(places.length > 1, "stands where the line digs two deep");
  t.diagnostic(`stands: ${places.map((p) => `${p.x} ${p.y} ${p.z}`).join(", ")}`);
  const all: Rep[] = [];
  for (const { kase, reps } of PLAN) {
    for (let n = 1; n <= reps; n++) {
      for (const arm of ARMS) {
        chargeKnobs.breath = arm !== "line";
        await shown();
        const stand = places[(n - 1) % places.length];
        const r = await rep(kase, arm, n, stand);
        all.push(r);
        console.log(`BREATH1 ${JSON.stringify(r)}`);
        if (r.died) {
          await freshDragon();
          places = stands(6);
        }
      }
    }
  }
  const of = (kase: string, arm: string): Rep[] => all.filter((r) => r.case === kase && r.arm === arm && r.charged && r.strays === 0 && !/^none/.test(r.words));
  for (const kase of CASES) for (const arm of ARMS) t.diagnostic(`${kase} ${arm}: ${of(kase, arm).map((r) => `${r.breath.length} breath hurts, health ${r.health}, moved ${r.thrown}${r.died ? ", dead" : ""}`).join(" | ")}`);
  assert.ok(all.every((r) => r.mode === "survival"), "in survival");
  if (ARMS.includes("fix") && CASES.includes("under")) {
    const reps = of("under", "fix");
    assert.ok(reps.length > 0, "a charge at the bot over the cloud");
    assert.ok(reps.every((r) => r.cloud.length > 0), "the cloud seen");
    assert.deepEqual(reps.filter((r) => r.breath.length > 0 || r.died || /dug \d down/.test(r.words)), [], "over the cloud: no hole, no hurt of the breath, no death");
  }
  // The controls: the fix's word never comes, and with no cloud the hole is dug as ever.
  for (const kase of ["level", "none"]) for (const r of all.filter((x) => x.case === kase)) assert.doesNotMatch(r.words, /breath lies/, `${kase} ${r.arm}`);
  for (const arm of ARMS) for (const r of of("none", arm)) assert.match(r.words, /dug 2 down/, `no cloud, ${arm}`);
});
