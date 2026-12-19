// Server tests of round 11b: the portal fight's wait and the reach reflex while the dragon lands.
// g3lean1-s1 (line 4be465d): the fight waited on the island's west, where the ground beside the
// portal is at 66 and 67, in the landing reach (reckoned from the portal's middle and the perch:
// feet above 64.1 within 12.5); the reach reflex cut it 14 times as phase 3 began with the dragon
// still 45 to 65 blocks off, and the model's next program came after the dragon had sat its 5 s.
// Two measurements (the landing's way in with probes on the waiting stands; whether the sitting
// dragon turns to the bot), then the fight itself, with no arrows, cuts and head hits per sitting.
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
const numbers = (reply: string): number[] => [...reply.replace(/^.*entity data: /, "").matchAll(/-?\d+(\.\d+)?(E-?\d+)?/g)].map((m) => Number(m[0]));
const SITTING = new Set([5, 6, 7]);
const r1 = (v: number): number => Math.round(v * 10) / 10;

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "WaitTestBot" });
  bot.on("error", () => undefined);
});

after(async () => {
  await inEnd("kill @e[tag=waitprobe]").catch(() => undefined);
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

/** The dragon's phases from the client, every 50 ms, with where it was: a list of changes, and samples while it lands. */
function watchDragon(): { stop: () => void; changes: Array<{ t: number; phase: number | null; at: Vec3; health: number | null }>; landing: Array<{ t: number; at: Vec3 }> } {
  const changes: Array<{ t: number; phase: number | null; at: Vec3; health: number | null }> = [];
  const landing: Array<{ t: number; at: Vec3 }> = [];
  let last: number | null | undefined;
  const timer = setInterval(() => {
    const d = dragonEntity();
    if (!d) return;
    const phase = dragonPhase(bot, d);
    if (phase !== last) {
      last = phase;
      changes.push({ t: Date.now(), phase, at: d.position.clone(), health: dragonHealth(d) });
    }
    if (phase === 3) landing.push({ t: Date.now(), at: d.position.clone() });
  }, 50);
  return { stop: () => clearInterval(timer), changes, landing };
}

const send = (phase: number): Promise<string> => inEnd(`data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:${phase}}`);
const phaseNow = (): number | null => {
  const d = dragonEntity();
  return d ? dragonPhase(bot, d) : null;
};

/** Sends it down (phase 2) once it is well away from the portal, and waits until it has sat and taken off again: the sitting's phases. */
async function oneLanding(limitMs = 120000): Promise<{ sat: boolean; phases: number[] }> {
  const until = Date.now() + limitMs;
  // Away first (a landing begun over the portal is no landing from afar).
  while (Date.now() < until) {
    const d = dragonEntity();
    const ph = phaseNow();
    if (d && ph !== null && !SITTING.has(ph) && ph !== 3 && ph !== 4 && Math.hypot(d.position.x, d.position.z) > 35) break;
    await sleep(250);
  }
  await send(2);
  const phases: number[] = [];
  let sat = false;
  while (Date.now() < until) {
    const ph = phaseNow();
    if (ph !== null && phases[phases.length - 1] !== ph) phases.push(ph);
    if (ph !== null && SITTING.has(ph)) sat = true;
    if (sat && ph !== null && !SITTING.has(ph)) break;
    await sleep(50);
  }
  return { sat, phases };
}

test("measured 11b: the landing dragon's way in, and the probes on the fight's waiting stands", async (t) => {
  await prepareBot(bot, rcon, { end: { crystals: false } }, undefined, trace);
  for (const e of ["resistance 600 4", "fire_resistance 600 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  // The bot out east, 30 from the middle: further than the sitting dragon looks for a player (20), as in g3lean1.
  await inEnd(`tp ${bot.username} 30.5 70 0.5`);
  await sleep(4000);
  // Probes on the ground: west (180, 225 and 270 degrees, the ground at 65 to 67) at 6, 9, 11, 13.5 and 15 out; east at 9 (61 to 63).
  const probes: Array<{ tag: string; cell: Vec3; label: string }> = [];
  const spots: Array<[number, number]> = [];
  for (const deg of [180, 225, 270]) for (const r of [6, 9, 11, 13.5, 15]) spots.push([deg, r]);
  for (const deg of [0, 45, 315]) spots.push([deg, 9]);
  for (const [deg, r] of spots) {
    const x = Math.floor(Math.cos((deg * Math.PI) / 180) * r);
    const z = Math.floor(Math.sin((deg * Math.PI) / 180) * r);
    const feet = groundFeet(x, z);
    const tag = `wp${probes.length}`;
    await inEnd(`summon minecraft:zombie ${x + 0.5} ${feet} ${z + 0.5} {NoAI:1b,Silent:1b,PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["waitprobe","${tag}"],attributes:[{id:"minecraft:max_health",base:1024}],Health:1024f}`);
    probes.push({ tag, cell: new Vec3(x, feet, z), label: `${deg}deg r${r} (${x},${feet},${z}) across ${r1(Math.hypot(x + 0.5, z + 0.5))}` });
  }
  const health = async (): Promise<number[]> => {
    const out: number[] = [];
    for (const p of probes) out.push(numbers(await inEnd(`data get entity @e[tag=${p.tag},limit=1] Health`))[0] ?? Number.NaN);
    return out;
  };
  const watch = watchDragon();
  const losses: Record<string, number[]> = {};
  const add = (label: string, before: number[], afterward: number[]): void => {
    const row = losses[label] ?? probes.map(() => 0);
    for (let i = 0; i < probes.length; i++) row[i] += Math.max(0, Math.round((before[i] - afterward[i]) * 10) / 10);
    losses[label] = row;
  };
  const runs = Number(process.env.LANDINGS ?? 6);
  try {
    for (let n = 0; n < runs; n++) {
      // Away, then down; the probes read as each phase begins.
      const until = Date.now() + 120000;
      while (Date.now() < until) {
        const d = dragonEntity();
        const ph = phaseNow();
        if (d && ph !== null && !SITTING.has(ph) && ph !== 3 && ph !== 4 && Math.hypot(d.position.x, d.position.z) > 35) break;
        await sleep(250);
      }
      await send(2);
      let h = await health();
      let window = "approach";
      const seen: string[] = [];
      // Until it has begun to land, whatever it does is the approach (sent down again after 20 s of none).
      let landed = false;
      let sent = Date.now();
      while (Date.now() < until) {
        const ph = phaseNow();
        if (ph === 3 || (ph !== null && SITTING.has(ph))) landed = true;
        if (!landed && Date.now() - sent > 20000) {
          await send(2);
          sent = Date.now();
        }
        const now = ph === 3 ? "landing" : ph !== null && SITTING.has(ph) ? "sitting" : !landed ? "approach" : ph === 4 ? "takeoff" : "after";
        if (now !== window) {
          const h2 = await health();
          add(window, h, h2);
          h = h2;
          seen.push(`${window}->${now}`);
          window = now;
          if (now === "after") break;
        }
        await sleep(50);
      }
      // The first seconds after the takeoff, low over the island.
      await sleep(3000);
      add("after", h, await health());
      t.diagnostic(`landing ${n + 1}: ${seen.join(", ")}`);
    }
  } finally {
    watch.stop();
  }
  // The way in: each landing's samples, by the time left until it sat.
  const sits = watch.changes.filter((c, i) => c.phase !== null && SITTING.has(c.phase) && !(i > 0 && SITTING.has(watch.changes[i - 1].phase ?? -1)));
  for (const sit of sits) {
    const start = [...watch.changes].reverse().find((c) => c.phase === 3 && c.t < sit.t);
    if (!start) continue;
    const way = watch.landing.filter((s) => s.t >= start.t && s.t <= sit.t);
    const samples: string[] = [];
    let next = start.t;
    for (const s of way) {
      if (s.t < next) continue;
      next = s.t + 500;
      samples.push(`${r1((sit.t - s.t) / 1000)}s:${r1(Math.hypot(s.at.x, s.at.z))}/${r1(s.at.y)}`);
    }
    // Its speed, the most over half a second.
    let fastest = 0;
    for (let i = 0; i < way.length; i++) {
      const j = way.findIndex((s) => s.t >= way[i].t + 500);
      if (j > i) fastest = Math.max(fastest, way[i].at.distanceTo(way[j].at) / ((way[j].t - way[i].t) / 1000));
    }
    t.diagnostic(`landing of ${r1((sit.t - start.t) / 1000)} s, fastest ${r1(fastest)} blocks/s (time to sit: across from the middle / height): ${samples.join(" ")}`);
  }
  t.diagnostic(`phases seen: ${watch.changes.map((c) => `${c.phase}@${r1(Math.hypot(c.at.x, c.at.z))}/${r1(c.at.y)}`).join(" ")}`);
  for (const [label, row] of Object.entries(losses)) {
    const hurt = row.map((loss, i) => (loss > 0.5 ? `${probes[i].label}: ${loss}` : "")).filter(Boolean);
    t.diagnostic(`${label}: ${hurt.length} probes hurt${hurt.length ? `: ${hurt.join("; ")}` : ""}`);
  }
  const moved: string[] = [];
  for (const p of probes) {
    const pos = numbers(await inEnd(`data get entity @e[tag=${p.tag},limit=1] Pos`));
    if (pos.length >= 3 && Math.hypot(pos[0] - (p.cell.x + 0.5), pos[2] - (p.cell.z + 0.5)) > 0.5) moved.push(`${p.label} to (${pos.map(r1).join(",")})`);
  }
  t.diagnostic(`probes pushed: ${moved.join("; ") || "none"}`);
  assert.ok(sits.length >= 1, "it sat at least once");
});

test("measured 11b: whether the sitting dragon turns to a bot it could not see at its first look", async (t) => {
  // The bot 9 out east on the ground (61), within 20 of the sitting dragon; walled in for the first landing.
  const lines: string[] = [];
  const sitting = async (label: string): Promise<void> => {
    const { sat, phases } = await oneLanding();
    lines.push(`${label}: ${sat ? "sat" : "did not sit"}, phases ${phases.join(" ")}`);
  };
  const place = async (): Promise<void> => {
    await inEnd(`tp ${bot.username} 9.5 61 0.5`);
    const until = Date.now() + 8000;
    while (Date.now() < until && !(bot.entity.onGround && Math.abs(bot.entity.position.x - 9.5) < 0.3)) await sleep(100);
  };
  // A fresh dragon, the bot walled in (a hollow box of end stone round it: no line from the dragon's eyes) for its first sitting.
  await prepareBot(bot, rcon, { end: { crystals: false } }, undefined, trace);
  for (const e of ["resistance 600 4", "fire_resistance 600 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  await inEnd("fill 8 61 -1 10 63 1 minecraft:end_stone hollow");
  await inEnd("fill 9 61 0 9 62 0 minecraft:air");
  await place();
  await sitting("fresh dragon, the bot walled in");
  await inEnd("fill 8 61 -1 10 63 1 minecraft:air");
  await place();
  await sitting("the same dragon, the bot in the open");
  await sitting("the same dragon, the bot in the open again");
  // A fresh dragon, the bot in the open from the first.
  await prepareBot(bot, rcon, { end: { crystals: false } }, undefined, trace);
  for (const e of ["resistance 600 4", "fire_resistance 600 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  await place();
  await sitting("fresh dragon, the bot in the open");
  await sitting("the same dragon, the bot in the open again");
  t.diagnostic(lines.join(" | "));
  assert.ok(lines.length === 5);
});

/**
 * The fight as g3lean1-s1 had it: mc.attack(dragon, { atPortal: true }) with no bow, the reflexes on,
 * the bot starting on the island's west (its ground at 66 and 67 by the portal), the dragon sent down
 * each time it is away. A cut program is started again 6 s later, as the model did (3 to 11 s).
 * WAIT_BLIND=1: the dragon's first sitting with the bot walled in first, as measured above.
 */
test("11b: the portal fight with no arrows from the island's west: no cut while the dragon lands, and the head hits in each sitting", async (t) => {
  const want = Number(process.env.WAIT_SITTINGS ?? 4);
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
  const settle = async (x: number, z: number): Promise<void> => {
    await inEnd(`tp ${bot.username} ${x} 72 ${z}`);
    const until = Date.now() + 8000;
    while (Date.now() < until && !(bot.entity.onGround && Math.abs(bot.entity.position.x - x) < 0.3 && bot.entity.position.y < 70)) await sleep(100);
  };
  if (process.env.WAIT_BLIND === "1") {
    await inEnd("fill 8 61 -1 10 63 1 minecraft:end_stone hollow");
    await inEnd("fill 9 61 0 9 62 0 minecraft:air");
    // Inside it (a fall from above lands on its roof, in sight).
    await inEnd(`tp ${bot.username} 9.5 61 0.5`);
    const inside = Date.now() + 8000;
    while (Date.now() < inside && !(bot.entity.onGround && Math.abs(bot.entity.position.x - 9.5) < 0.3 && bot.entity.position.y < 62)) await sleep(100);
    assert.ok(bot.entity.position.y < 62, `inside the box: ${bot.entity.position}`);
    const first = await oneLanding();
    t.diagnostic(`the first sitting with the bot walled in: phases ${first.phases.join(" ")}`);
    await inEnd("fill 8 61 -1 10 63 1 minecraft:air");
  }
  await settle(-16.5, -0.5);
  const body = new Body(bot);
  body.reflexes.start();
  const cursor = body.events.cursor();
  const watch = watchDragon();
  const runs: string[] = [];
  let programs = 0;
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
  const sittingsDone = (): number => watch.changes.filter((c, i) => c.phase === 4 && i > 0 && SITTING.has(watch.changes[i - 1].phase ?? -1)).length;
  const deadline = Date.now() + Number(process.env.WAIT_LIMIT_S ?? 420) * 1000;
  try {
    while (sittingsDone() < want && Date.now() < deadline && dragonEntity()) {
      programs++;
      const started = Date.now();
      const left = Math.max(5000, deadline - Date.now());
      const result = await body.runProgram(`const d = mc.nearbyEntities({ name: "ender_dragon", maxDistance: 300 })[0]; return await mc.attack(d.id, { atPortal: true, timeoutMs: ${left} });`, { timeoutMs: Math.min(600000, left + 5000) });
      const t0 = watch.changes[0]?.t ?? started;
      runs.push(`${r1((started - t0) / 1000)}s ${result.status} after ${r1((Date.now() - started) / 1000)} s${result.status !== "ok" ? `: ${(result.error?.message ?? "").slice(0, 100)}` : ""}`);
      if (sittingsDone() >= want || Date.now() >= deadline || !dragonEntity()) break;
      // The model's turn.
      await sleep(6000);
    }
  } finally {
    stop = true;
    await driver;
    watch.stop();
    body.reflexes.stop();
  }
  const t0 = watch.changes[0]?.t ?? Date.now();
  const cuts = body.events.since(cursor).filter((e) => e.type === "reflex" && e.name === "out_of_dragon_reach").map((e) => (e as { detail: string }).detail);
  const landingCuts = cuts.filter((d) => /landing on/.test(d)).length;
  // Each sitting: its length, its phases, the dragon's health lost in it (6 a head hit with the iron sword), where the bot was.
  const sittings: string[] = [];
  let hits = 0;
  for (let i = 0; i < watch.changes.length; i++) {
    const c = watch.changes[i];
    if (c.phase === null || !SITTING.has(c.phase) || (i > 0 && SITTING.has(watch.changes[i - 1].phase ?? -1))) continue;
    let j = i;
    while (j + 1 < watch.changes.length && SITTING.has(watch.changes[j + 1].phase ?? -1)) j++;
    const end = watch.changes[j + 1];
    const lost = c.health !== null && end?.health !== null && end ? c.health - end.health : 0;
    const head = Math.round(lost / 6);
    hits += head;
    sittings.push(`at ${r1((c.t - t0) / 1000)} s for ${end ? r1((end.t - c.t) / 1000) : "?"} s (${watch.changes.slice(i, j + 1).map((x) => x.phase).join("")}): lost ${r1(lost)} (${head} head hits)`);
  }
  t.diagnostic(`${programs} programs: ${runs.join(" | ")}`);
  const left = dragonEntity();
  const lastChange = watch.changes[watch.changes.length - 1];
  t.diagnostic(`sittings: ${sittings.join(" | ")}; head hits ${hits}; the dragon at the end: ${left ? `health ${dragonHealth(left)}` : `gone (killed), last seen at ${lastChange ? r1((lastChange.t - t0) / 1000) : "?"} s with health ${lastChange?.health}`}`);
  t.diagnostic(`reach cuts ${cuts.length} (landing ${landingCuts}): ${cuts.map((d) => d.slice(0, 120)).join(" | ")}`);
  t.diagnostic(`other reflexes: ${body.events.since(cursor).filter((e) => e.type === "reflex" && e.name !== "out_of_dragon_reach").map((e) => `${(e as { name: string }).name}: ${(e as { detail: string }).detail.slice(0, 80)}`).join(" | ").slice(0, 800)}`);
  assert.ok(sittings.length >= 1, "it sat");
  assert.equal(landingCuts, 0, `no cut while it lands: ${cuts.join(" | ")}`);
});
