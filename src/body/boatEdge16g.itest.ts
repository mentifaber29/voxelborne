// Server drills of round 16g (docs/phases/16g.md): the carried boat used where goTo's walk meets long water mid-way. z15d-s4's
// own sea (server 4's world after the run, read offline: 15e's fixtures 15e-z15d-s4-sea0 to sea15, patched into this
// server's world of the same seed, the mobs in the boxes killed at each lay): the stronghold search's leg that began on land
// at (13346, 67, -11871), 50 blocks inland and 5 over the sea, swum in every arm of 15e (82 to 96 s), the boat carried.
// The drills (BOATEDGE16G, a comma list; all by default), each in the arms of BOATEDGE16G_ARMS (line: boatEdgeKnobs.edge
// off, every 15e knob on, the line as it is; fix: on; both by default), BOATEDGE16G_REPS reps (default 2):
//   leg1: the leg's start, an oak boat carried and the run's wood (as 15e's craft leaves it), goTo({x, z}, {range: 6}) to
//   160 along the stronghold line (the search's walkTo);
//   sea: the leg's start, no boat, the run's wood (15e crafts it at the start), the search's five legs to (13059, -11160).
// Each rep: one MEASURE line: seconds to the target (the program's), seconds in the water out of a boat (swum) and in a boat
// (rowed), sampled every 100 ms; the boat's lines (the stop at the edge, set, rowed, back); boats carried at the program's
// end and after 10 s more with the reflexes on (the model's turn); blows taken (health drops) and the health lost; deaths.
// BOATEDGE16G_LOG a directory for the samples.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { boatEdgeKnobs } from "./boatEdge";
import { boatCraftKnobs, forgetBoatTries } from "./boatCraft";
import { boatBackKnobs, rowKnobs } from "./boatWater";
import { holdsWater } from "./breathing";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { patchSite, readSite } from "./testing/siteFixture";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.BOATEDGE16G_REPS ?? 2);
const ONLY = (process.env.BOATEDGE16G ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const ARMS = (process.env.BOATEDGE16G_ARMS ?? "line,fix").split(",").filter(Boolean) as Array<"line" | "fix">;
const LOG_DIR = process.env.BOATEDGE16G_LOG ?? "";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("BoatEdge16g");
  await cmd("difficulty easy");
});

after(async () => {
  arm("fix");
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The line (16g's knob off, 15e's on: the line as it is), or the fix. */
function arm(which: "line" | "fix"): void {
  boatEdgeKnobs.edge = which === "fix";
  boatBackKnobs.bankWalk = true;
  boatBackKnobs.fetchAtOnce = true;
  rowKnobs.toTheEdge = true;
  rowKnobs.afloat = true;
  boatCraftKnobs.craft = true;
  boatCraftKnobs.wood = true;
}

type Kit = Array<[string, number]>;
/** z15d-s4's kit at 180 min, in short (15e's drills). */
const RUN_KIT: Kit = [["stone_sword", 1], ["wooden_pickaxe", 1], ["cooked_porkchop", 16], ["oak_door", 3], ["netherrack", 64], ["ender_eye", 14]];
/** z15d-s4's wood after the landing: 3 oak planks, an oak log, a birch log, a birch plank, a crafting table. */
const RUN_WOOD: Kit = [["oak_planks", 3], ["oak_log", 1], ["birch_log", 1], ["birch_planks", 1], ["crafting_table", 1]];

async function kit(extra: Kit = []): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of [...RUN_KIT, ...extra]) await cmd(`give {bot} minecraft:${item} ${n}`);
  for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => inventoryCount(bot, "stone_sword") >= 1 && inventoryCount(bot, "ender_eye") >= 14 && extra.every(([n, c]) => inventoryCount(bot, n) >= c), "the kit", 8000);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  // A flight from drowned the tail's end stopped in its boat leaves the bot riding (the next lay's teleport then fails): the boats near gone.
  await cmd("execute at {bot} run kill @e[type=minecraft:oak_boat,distance=..32]").catch(() => undefined);
  await eventually(() => !(bot as unknown as { vehicle?: unknown }).vehicle, "off the boat", 5000).catch(() => undefined);
  await sleep(300);
  await cmd("time set day");
  await cmd("weather clear");
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  forgetBoatTries(bot);
}

const f1 = (p: { x: number; y: number; z: number }): string => `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
const boats = (): number => inventoryCount(arena.bot, "oak_boat") + inventoryCount(arena.bot, "birch_boat");

interface Measured {
  program: string;
  /** Seconds of the program (to the target when it got there). */
  seconds: number;
  swum: number;
  rowed: number;
  boatsEnd: number;
  boatsAfter: number;
  blows: number;
  lost: number;
  deaths: number;
  edges: string[];
  rows: string[];
  notRowed: string[];
  lines: string[];
  at: Vec3;
}

/** The reflexes on, the program run once, then `tailMs` more with the reflexes on; sampled every 100 ms. */
async function measure(label: string, program: string, o: { tailMs: number; timeoutMs: number }): Promise<Measured> {
  const bot = arena.bot;
  const samples: string[] = [];
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const edges: string[] = [];
  const rows: string[] = [];
  const notRowed: string[] = [];
  const onWater = (what: string): void => {
    samples.push(`${stamp()} boat_water ${what}`);
    if (/^at the water's edge/.test(what)) edges.push(what);
    if (/^rowed /.test(what)) rows.push(what);
    if (/^not rowed /.test(what)) notRowed.push(what);
  };
  const onLeg = (what: string): void => {
    samples.push(`${stamp()} walk_leg ${what}`);
  };
  let health = bot.health;
  let blows = 0;
  let lost = 0;
  let deaths = 0;
  const onHealth = (): void => {
    if (bot.health < health) {
      blows++;
      lost += health - bot.health;
      samples.push(`${stamp()} blow: health ${health.toFixed(1)} to ${bot.health.toFixed(1)}`);
    }
    health = bot.health;
  };
  const onDeath = (): void => {
    deaths++;
    samples.push(`${stamp()} DEATH at ${f1(bot.entity.position)}`);
  };
  bot.on("boat_water" as never, onWater as never);
  bot.on("walk_leg" as never, onLeg as never);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  const cursor = arena.body.events.cursor();
  let outcome = "running";
  let ended = false;
  let endedAt = 0;
  let boatsEnd = 0;
  let swum = 0;
  let rowed = 0;
  let lastLog = 0;
  let lastTick = Date.now();
  try {
    arena.body.reflexes.start();
    const run = arena.body.runProgram(program, { timeoutMs: o.timeoutMs }).then(
      (r) => {
        outcome = `${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 300)}` : ""}${(r as { value?: unknown }).value !== undefined ? ` ${JSON.stringify((r as { value?: unknown }).value).slice(0, 900)}` : ""}`;
        boatsEnd = boats();
        ended = true;
        endedAt = Date.now();
      },
      (e: unknown) => {
        outcome = `threw: ${String(e)}`;
        boatsEnd = boats();
        ended = true;
        endedAt = Date.now();
      }
    );
    while (!(ended && Date.now() - endedAt >= o.tailMs) && Date.now() - t0 < o.timeoutMs + o.tailMs + 10000) {
      const now = Date.now();
      const dt = (now - lastTick) / 1000;
      lastTick = now;
      const p = bot.entity.position;
      const riding = !!(bot as unknown as { vehicle?: unknown }).vehicle;
      const wet = holdsWater(bot.blockAt(p.floored()));
      if (!ended) {
        if (riding) rowed += dt;
        else if (wet) swum += dt;
      }
      if (now - lastLog >= 500) {
        lastLog = now;
        samples.push(`${stamp()} bot ${f1(p)} ${bot.entity.onGround ? "g" : "a"}${riding ? " riding" : wet ? " wet" : ""} boats ${boats()} health ${bot.health.toFixed(1)} reacting ${arena.body.reflexes.reacting ?? "-"}`);
      }
      await sleep(100);
    }
    if (!ended) arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("boat_water" as never, onWater as never);
    bot.removeListener("walk_leg" as never, onLeg as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 220)}`] : []));
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${label}.txt`), [`program ${outcome}`, ...lines, "", ...samples].join("\n"));
  }
  return {
    program: outcome,
    seconds: Math.round(((ended ? endedAt : Date.now()) - t0) / 100) / 10,
    swum: Math.round(swum * 10) / 10,
    rowed: Math.round(rowed * 10) / 10,
    boatsEnd,
    boatsAfter: boats(),
    blows,
    lost: Math.round(lost * 10) / 10,
    deaths,
    edges,
    rows,
    notRowed,
    lines,
    at: bot.entity.position.clone()
  };
}

function say(t: TestContext, name: string, which: string, rep: number, m: Measured): void {
  t.diagnostic(
    `MEASURE ${name} ${which} rep ${rep}: ${m.seconds} s, swum ${m.swum} s, rowed ${m.rowed} s; boats ${m.boatsEnd} at the end, ${m.boatsAfter} after 10 s; blows ${m.blows} (${m.lost} lost), deaths ${m.deaths}; ${m.edges.join(" | ") || "no stop at an edge"}; ${m.rows.join(" | ") || "not rowed"}${m.notRowed.length ? `; ${m.notRowed.join(" | ")}` : ""}; at ${f1(m.at)}; ${m.lines.join(" | ").slice(0, 400) || "no reflex"}`
  );
  t.diagnostic(`${name} ${which} rep ${rep}: program ${m.program.slice(0, 900)}`);
}

/** The run's legs as the stronghold search walks them (walkTo: goTo({x, z}, {range: 6})), each leg's seconds and boat. */
const legsProgram = (legs: Array<{ x: number; z: number }>): string =>
  `const out = []; for (const [x, z] of ${JSON.stringify(legs.map((l) => [l.x, l.z]))}) { const t0 = Date.now(); const r = await mc.goTo({x, z}, {range: 6, timeoutMs: 240000}).catch(e => String(e.message || e).slice(0, 160)); out.push({to: [x, z], s: Math.round((Date.now() - t0) / 100) / 10, r: typeof r === "string" ? r : {d: r.distance, rowed: r.rowed ? r.rowed.blocks : 0, back: r.rowed ? r.rowed.boatBack : null, way: r.way || null}}); } return {out, boats: (mc.inventory().oak_boat || 0) + (mc.inventory().birch_boat || 0)};`;

async function seaDrill(t: TestContext, name: string, o: { legs: Array<{ x: number; z: number }>; sites: string[]; extra: Kit; timeoutMs: number }): Promise<Record<string, Measured[]>> {
  const out: Record<string, Measured[]> = {};
  for (const which of ARMS) {
    out[which] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      arm(which);
      await fresh();
      setPerception(arena.bot, VANILLA);
      t.diagnostic(`${name} ${which} rep ${rep}: ${await layReal(o.sites, SEA_RUN.start)}`);
      const bot = arena.bot;
      await ow(`tp {bot} ${SEA_RUN.start.x} ${SEA_RUN.start.y} ${SEA_RUN.start.z} 0 0`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(SEA_RUN.start.x, SEA_RUN.start.y, SEA_RUN.start.z)) < 1.5 && !!bot.entity.onGround, "the bot at the leg's start", 30000);
      await cmd("effect clear {bot} minecraft:slow_falling");
      await kit(o.extra);
      await sleep(1000);
      const m = await measure(`${name}-${which}-${rep}`, legsProgram(o.legs), { tailMs: 10000, timeoutMs: o.timeoutMs });
      say(t, name, which, rep, m);
      out[which].push(m);
    }
  }
  arm("fix");
  setPerception(arena.bot, OPEN);
  return out;
}

describe("16g: the carried boat used where goTo's walk meets long water mid-way (z15d-s4's sea, 181 min)", () => {
  test("leg1: from the leg's start on land 5 over the sea, an oak boat carried: the line swims the sea the pathfinder walks into; the fix stops at the water's edge, rows, has the boat back", { skip: !want("leg1") }, async (t) => {
    const out = await seaDrill(t, "leg1", { legs: [SEA_RUN.legs[0]], sites: SEA_SITES.slice(0, 5), extra: [["oak_boat", 1], ...RUN_WOOD], timeoutMs: 300000 });
    // A rep a reflex cut (the sea's drowned: the flight takes the bot, as designed) is not the crossing's to judge.
    for (const m of (out.fix ?? []).filter((x) => !/interrupted/.test(x.program))) {
      assert.ok(m.edges.length >= 1, "stopped at the water's edge");
      assert.ok(m.rows.length >= 1, `rowed: ${m.notRowed.join(" | ")}`);
      assert.equal(m.boatsEnd, 1, `the boat back: ${m.rows.join(" | ")}`);
      assert.equal(m.deaths, 0);
    }
    for (const m of out.line ?? []) assert.equal(m.edges.length, 0, "no stop at the edge on the line");
  });

  test("sea: from the leg's start, no boat, the run's wood: the search's five legs to (13059, -11160)", { skip: !want("sea") }, async (t) => {
    const out = await seaDrill(t, "sea", { legs: SEA_RUN.legs, sites: SEA_SITES, extra: RUN_WOOD, timeoutMs: 900000 });
    for (const m of (out.fix ?? []).filter((x) => !/interrupted/.test(x.program))) {
      assert.ok(m.rows.length >= 1, "rowed");
      assert.equal(m.deaths, 0);
    }
  });
});

/** The fixtures of z15d-s4's world after the run (15e: server 4's region files, read offline), the sea in bands along the stronghold line. */
const SEA_SITES = Array.from({ length: 16 }, (_, k) => `15e-z15d-s4-sea${k}`);
const sites = new Map<string, SiteFixture>();
function siteOf(name: string): SiteFixture {
  let s = sites.get(name);
  if (!s) sites.set(name, (s = readSite(name)));
  return s;
}

/** The run's own world laid where it was (15e's layReal): each fixture patched in, the bot over its box first, the mobs in it gone; the cells set. */
async function layReal(names: string[], end: { x: number; z: number }): Promise<string> {
  const bot = arena.bot;
  const set: number[] = [];
  await cmd("effect give {bot} minecraft:slow_falling 600 0 true");
  for (const name of names) {
    const site = siteOf(name);
    const K = site.kept;
    const mx = Math.round((K.x0 + K.x1) / 2);
    const mz = Math.round((K.z0 + K.z1) / 2);
    await ow(`tp {bot} ${mx + 0.5} 90 ${mz + 0.5}`);
    const corners = [new Vec3(K.x0, K.y0, K.z0), new Vec3(K.x1, K.y0, K.z0), new Vec3(K.x0, K.y0, K.z1), new Vec3(K.x1, K.y0, K.z1)];
    await eventually(() => Math.abs(bot.entity.position.x - (mx + 0.5)) < 2 && corners.every((c) => !!bot.blockAt(c)), `the chunks of ${name} in`, 60000);
    await sleep(500);
    const rounds = await patchSite(ow, site, (p) => bot.blockAt(p), 2, 1500);
    set.push(rounds.reduce((a, b) => a + b, 0));
    await ow(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 20},dz=${K.z1 - K.z0}]`).catch(() => undefined);
  }
  await ow(`tp {bot} ${end.x} 90 ${end.z}`);
  return `the run's world laid: ${names.length} boxes, ${set.reduce((a, b) => a + b, 0)} cells set (${set.join(", ")})`;
}

/** 15e's SEA_RUN: the leg's start on land 5 over the sea, the legs 160 along the stronghold line and the last to (13059, -11160). */
const SEA_RUN = {
  start: { x: 13346.5, y: 67, z: -11870.5 },
  legs: [
    { x: 13285.8, z: -11722.8 },
    { x: 13225.6, z: -11574.6 },
    { x: 13165.5, z: -11426.5 },
    { x: 13105.3, z: -11278.4 },
    { x: 13059, z: -11160 }
  ]
};
