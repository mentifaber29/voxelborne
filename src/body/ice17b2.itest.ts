// Round 17b2 on the server (docs/phases/17b2.md), the follow-up of 17b on z17e-s6's places (the fixtures 17b-z17e-s6-ice and
// 17b-z17e-s6-respawn, read offline from the death world, patched into this server's world of the same seed where the death
// world had them, the mobs in their boxes killed, mobs not spawning), and in the sky arena for a walk round a corner.
// The owner's word (2026-12-02): on ice a new planning of the walk where the slide carries the bot off its plan (or a better
// general way); at night with only ice or water under it, go_below goes onto the land; refusing a dig is right only when the bot
// wants the item (mc.collect), not when it only breaks a block.
// Arms (ICE17B2_ARMS, a comma list): "line" the round's knobs off (iceDrift.ts mode off: 17b's knock replan in the
// open flight; nightBelow.ts goBelowKnobs.land off; tools.ts breakKnobs off: 17b's snow rule), "replan" all on (iceDriftKnobs.mode
// "replan"), "skip" all on with iceDriftKnobs.mode "skip" (the passed nodes taken off the plan in place). ICE17B2_REPS reps.
// Cases (ICE17B2, a comma list):
//   flight     17b's drill: the bot where the model's digDown began on the ice (-20248.6, 63, -11938.5), facing north, the run's
//              kit, health 10.5, food 14, a zombie coming at it from behind (summoned 8 west and 2 south, the reflexes off until it
//              is within 2.6), then the run's digDown as the program: the low-health flight; 26 s.
//   group      the same place, health 20 (ICE17B2_GROUP_HEALTH), food 14, two zombies 9 in front of it (north, in sight), the
//              reflexes on once both are seen: the group flight (at night with no armour a plain mob weighs 1); 26 s. (Coming
//              from behind one at a time the defend answers them, and at health 14 the low-health flight: not this.)
//   groupeast  where the group drill's one death came (the defend's end by the water holes, (-20244.5, 63, -11947.5)), health 13,
//              two zombies 3 west: the group flight from that corner (the iceberg east, water holes north); 26 s.
//   walkshore  goTo on foot from where go_below ran (-20248.5, 63, -11978.5) to the ground past the beach (-20275, 64, -11975):
//              the walk across the ice, its time, its way's length, its drifts.
//   walkstop   goTo on the ice from the digDown's place to (-20248.5, 63, -11956.5) (GoalBlock, 18 north), then 3 s: where the
//              slide left it (in its goal or not, how far from its middle).
//   corner     the arena: an ice floor, a stone wall two high across from x -10 to 4 at z 0, the bot at (0, 0, 6), goTo (0, 0, -6):
//              round the wall's end, two turns at a sprint on ice; its time, its way's length, its drifts, where it ended.
//   below      go_below where the run's ran it on the ice, the run's kit, three flights noted: the line's words, the fix's walk to
//              the ground and its shaft.
//   cobweb     the respawn, nothing carried: mc.mine of a cobweb set in the cell east of the bot.
//   collect    the respawn, nothing carried: mc.collect("snow", 2).
//   ore        the respawn, a wooden pickaxe only: mc.mine of an iron ore set in the cell east of the bot (one under the snow).
//   stone      the respawn, nothing carried: mc.mine of a stone set in the cell east of the bot.
//   dig        the respawn, nothing carried: 17b's program, `mc.digDown(58, {maxSteps: 10})`.
// One MEASURE line a rep. ICE17B2_LOG a directory for the flights' tick logs.
// Run with: MC_SERVER=6 npx tsx tools/coordinator/lockrun.ts 6 "17b2 ice" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/ice17b2.itest.ts
import fs from "node:fs";
import path from "node:path";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { iceDriftKnobs, type DriftMode } from "./iceDrift";
import { iceKnockKnobs } from "./iceKnock";
import { inventoryCount } from "./items";
import { goBelowKnobs, noteNightFlights } from "./nightBelow";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite } from "./testing/siteFixture";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { breakKnobs, snowHandKnobs } from "./tools";

const ONLY = (process.env.ICE17B2 ?? "flight,group,walkshore,walkstop,corner,below,cobweb,collect,ore,stone,dig").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
type ArmName = "line" | "replan" | "skip";
const ARMS = (process.env.ICE17B2_ARMS ?? "line,replan").split(",").filter(Boolean) as ArmName[];
const REPS = Number(process.env.ICE17B2_REPS ?? 2);
const LOG_DIR = process.env.ICE17B2_LOG ?? "";
const TAG = "ice17b2";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const f1 = (p: { x: number; y: number; z: number }): string => `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("Ice17b2");
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
});

after(async () => {
  arm("replan");
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The round's knobs by the arm; 17b's own stay on (its line). */
function arm(which: ArmName): void {
  const on = which !== "line";
  iceDriftKnobs.mode = (which === "line" ? "off" : which) as DriftMode;
  goBelowKnobs.land = on;
  breakKnobs.on = on;
  iceKnockKnobs.replan = true;
  snowHandKnobs.on = true;
}

function result(t: TestContext, name: string, which: string, rep: number, data: Record<string, unknown>): void {
  t.diagnostic(`MEASURE ${TAG} ${name} ${which} ${rep} ${JSON.stringify(data)}`);
}

type Kit = Array<[string, number]>;
/** z17e-s6's inventory at the flight (its observation at 761 s), no armour. */
const RUN_KIT: Kit = [
  ["stripped_spruce_log", 16], ["dirt", 13], ["spruce_fence", 5], ["bone", 4], ["sand", 4], ["arrow", 3], ["spruce_door", 3], ["stick", 2],
  ["sugar_cane", 2], ["cobblestone", 1], ["crafting_table", 1], ["diorite", 1], ["raw_iron", 1], ["spruce_log", 1], ["stone_pickaxe", 1],
  ["stone_sword", 1], ["wooden_pickaxe", 1], ["wooden_sword", 1]
];

async function kit(items: Kit): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([n, c]) => inventoryCount(bot, n) >= c), "the kit", 8000);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(300);
  await cmd("weather clear");
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 10 true");
  noteNightFlights(bot, []);
}

const night = (): Promise<string> => cmd("time set 16000");

const RESPAWN = readSite("17b-z17e-s6-respawn");
const ICE = readSite("17b-z17e-s6-ice");

async function lay(site: SiteFixture): Promise<string> {
  const bot = arena.bot;
  const K = site.kept;
  const mx = Math.round((K.x0 + K.x1) / 2);
  const mz = Math.round((K.z0 + K.z1) / 2);
  await cmd("effect give {bot} minecraft:slow_falling 600 0 true");
  await ow(`tp {bot} ${mx + 0.5} ${K.y1 + 30} ${mz + 0.5}`);
  const corners = [new Vec3(K.x0, K.y0, K.z0), new Vec3(K.x1, K.y0, K.z0), new Vec3(K.x0, K.y0, K.z1), new Vec3(K.x1, K.y0, K.z1)];
  await eventually(() => Math.abs(bot.entity.position.x - (mx + 0.5)) < 2 && corners.every((c) => !!bot.blockAt(c)), "the site's chunks in", 60000);
  await sleep(500);
  const rounds = await patchSite(ow, site, (p) => bot.blockAt(p), 2, 1500);
  await ow(`kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 10},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 60},dz=${K.z1 - K.z0 + 32}]`).catch(() => undefined);
  return `${site.name} laid: ${rounds.reduce((a, b) => a + b, 0)} cells set (${rounds.join(", ")})`;
}

async function place(at: Vec3, yaw: number, dim = true): Promise<void> {
  const bot = arena.bot;
  await (dim ? ow : cmd)(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(at) < 1.2 && !!bot.entity.onGround, `the bot at ${f1(at)}`, 30000);
  await cmd("effect clear {bot} minecraft:slow_falling");
  await sleep(300);
}

async function hurtTo(food: number, to: number): Promise<void> {
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => bot.food <= food, `food ${food}`, 20000);
  await cmd("effect clear {bot} minecraft:hunger");
  if (bot.health > to + 0.3) await cmd(`damage {bot} ${r1(bot.health - to)} minecraft:magic`);
  await eventually(() => bot.health <= to + 0.5, `health ${to}`, 5000);
}

interface Run {
  status: string;
  value?: unknown;
  error?: unknown;
  seconds: number;
  lines: string[];
  drifts: string[];
}

/** The program with the reflexes on (or off), `tailMs` more after it, or until `done`; the reflexes' lines and the drift lines. */
async function runIt(program: string, timeoutMs: number, tailMs: number, o: { reflexes?: boolean; done?: () => boolean } = {}): Promise<Run> {
  const bot = arena.bot;
  const drifts: string[] = [];
  const t0 = Date.now();
  const onDrift = (what: string): void => void drifts.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${what}`);
  bot.on("ice_drift" as never, onDrift as never);
  bot.on("knock_replan" as never, onDrift as never);
  const cursor = arena.body.events.cursor();
  let out: Run = { status: "running", seconds: 0, lines: [], drifts };
  let ended = false;
  let endedAt = 0;
  try {
    if (o.reflexes !== false) arena.body.reflexes.start();
    const run = arena.body.runProgram(program, { timeoutMs }).then(
      (r) => {
        out = { ...out, status: r.status, value: (r as { value?: unknown }).value, error: r.error };
        ended = true;
        endedAt = Date.now();
      },
      (e: unknown) => {
        out = { ...out, status: `threw: ${String(e)}` };
        ended = true;
        endedAt = Date.now();
      }
    );
    while (!(ended && (o.done ? o.done() : Date.now() - endedAt >= tailMs)) && Date.now() - t0 < timeoutMs + tailMs + 10000) await sleep(100);
    if (!ended) arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("ice_drift" as never, onDrift as never);
    bot.removeListener("knock_replan" as never, onDrift as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  out.seconds = r1(((ended ? endedAt : Date.now()) - t0) / 1000);
  out.lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 300)}`] : []));
  return out;
}

const errorOf = (r: Run): string | null => {
  const e = r.error as { code?: string; message?: string } | undefined;
  return e ? `${e.code}: ${String(e.message).slice(0, 300)}` : null;
};

// ---- flight, group: the flights on the ice ---------------------------------------------------------------------------

const FLIGHT_AT = new Vec3(-20248.6, 63, -11938.5);
/** The group drill's health: full (ICE17B2_GROUP_HEALTH): over the low-health flight's mark, so the group's flight answers. */
const GROUP_HEALTH = Number(process.env.ICE17B2_GROUP_HEALTH ?? 20);
const DIG_ICE_PROGRAM = "const r=await mc.digDown(55,{maxSteps:24}); log(r); return mc.observe().position;";

async function flightDrill(t: TestContext, name: string, which: ArmName, rep: number, zombies: Array<{ dx: number; dz: number }>, health: number, program: string, startWithin = 2.6, at = FLIGHT_AT): Promise<void> {
  const bot = arena.bot;
  await kit(RUN_KIT);
  await night();
  arm(which);
  await place(at, 180);
  await hurtTo(14, health);
  for (const z of zombies) await ow(`summon minecraft:zombie ${at.x + z.dx} ${at.y} ${at.z + z.dz} {PersistenceRequired:1b,CanPickUpLoot:0b,IsBaby:0b}`);
  await eventually(() => Object.values(bot.entities).filter((e) => e.name === "zombie" && e.position.distanceTo(bot.entity.position) <= startWithin).length >= Math.min(zombies.length, startWithin > 3 ? zombies.length : 1), `a zombie come within ${startWithin}`, 20000);
  const hits: string[] = [];
  const t0 = Date.now();
  let lowest = bot.health;
  const ticks: string[] = [];
  const pos: Array<{ t: number; x: number; z: number }> = [];
  const onDamage = (d: { entityId: number }): void => {
    if (bot.entity && d.entityId === bot.entity.id) hits.push(`${((Date.now() - t0) / 1000).toFixed(1)}:${r1(bot.health)}`);
  };
  const onTick = (): void => {
    const p = bot.entity.position;
    lowest = Math.min(lowest, bot.health);
    pos.push({ t: Date.now() - t0, x: p.x, z: p.z });
    if (LOG_DIR) {
      const c = bot.controlState as unknown as Record<string, boolean>;
      ticks.push(`${Date.now() - t0}\t${p.x.toFixed(2)}\t${p.y.toFixed(2)}\t${p.z.toFixed(2)}\tv ${bot.entity.velocity.x.toFixed(2)},${bot.entity.velocity.z.toFixed(2)}\t${bot.entity.onGround ? "g" : "a"}\t${["forward", "back", "sprint", "jump"].filter((k) => c[k]).join("+")}\tyaw ${Math.round((bot.entity.yaw * 180) / Math.PI)}\thp ${r1(bot.health)}`);
    }
  };
  const starts: string[] = [];
  const onStart = (d: { name: string; why: string }): void => void starts.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${d.name}`);
  bot._client.on("damage_event", onDamage);
  bot.on("physicsTick", onTick);
  bot.on("reaction_start" as never, onStart as never);
  let r: Run;
  try {
    r = await runIt(program, 14000, 12000);
  } finally {
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("reaction_start" as never, onStart as never);
  }
  const fleeT = starts.length ? Number(starts[0].split(" ")[0]) * 1000 : 0;
  const span = pos.filter((q) => q.t >= fleeT && q.t <= fleeT + 5000);
  const first5 = span.length > 1 ? r1(Math.hypot(span[span.length - 1].x - span[0].x, span[span.length - 1].z - span[0].z)) : 0;
  result(t, name, which, rep, { blows: hits.length, hits, lowest: r1(lowest), died: lowest <= 0, first5s: first5, drifts: r.drifts.length, reactions: starts.slice(0, 5), lines: r.lines.map((l) => l.slice(0, 220)).slice(0, 3) });
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${name}-${which}-${rep}.txt`), [`reactions: ${starts.join(" | ")}`, `hits: ${hits.join(" ")}`, `drifts: ${r.drifts.join(" | ")}`, `lines: ${r.lines.join(" | ")}`, ...ticks].join("\n"));
  }
  await ow("kill @e[type=minecraft:zombie,distance=..80]").catch(() => undefined);
}

for (const which of ARMS) {
  test(`17b2 flight ${which}: the low-health flight on z17e-s6's ice, a zombie coming`, { skip: !want("flight") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      arm("replan");
      await fresh();
      setPerception(arena.bot, VANILLA);
      t.diagnostic(await lay(ICE));
      await flightDrill(t, "flight", which, rep, [{ dx: -8, dz: 2 }], 10.5, DIG_ICE_PROGRAM);
    }
  });
}

for (const which of ARMS) {
  test(`17b2 group ${which}: the group flight on z17e-s6's ice, two zombies coming`, { skip: !want("group") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      arm("replan");
      await fresh();
      setPerception(arena.bot, VANILLA);
      t.diagnostic(await lay(ICE));
      await flightDrill(t, "group", which, rep, [{ dx: 0, dz: -9 }, { dx: 1.5, dz: -9.5 }], GROUP_HEALTH, "await mc.wait(20000); return mc.observe().position;", 12);
    }
  });
}

/** Where the group drill's one death came (its fix arm's first rep): the defend's end by the water holes east of the flight's place. */
const EAST_AT = new Vec3(-20244.5, 63, -11947.5);

for (const which of ARMS) {
  test(`17b2 groupeast ${which}: the group flight from the water holes' corner, two zombies 3 west`, { skip: !want("groupeast") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      arm("replan");
      await fresh();
      setPerception(arena.bot, VANILLA);
      t.diagnostic(await lay(ICE));
      await flightDrill(t, "groupeast", which, rep, [{ dx: -3.5, dz: 0.5 }, { dx: -3, dz: -2 }], 13, "await mc.wait(20000); return mc.observe().position;", 8, EAST_AT);
    }
  });
}

// ---- walks on the ice -------------------------------------------------------------------------------------------------

interface Walked {
  run: Run;
  seconds: number;
  way: number;
  end: Vec3;
}

/** A walk program; the way's length (the sum of the steps, across) and where the bot stands `settleMs` after the program. */
async function walk(program: string, settleMs: number): Promise<Walked> {
  const bot = arena.bot;
  let way = 0;
  let last = bot.entity.position.clone();
  const onTick = (): void => {
    const p = bot.entity.position;
    way += Math.hypot(p.x - last.x, p.z - last.z);
    last = p.clone();
  };
  bot.on("physicsTick", onTick);
  let run: Run;
  try {
    run = await runIt(program, 60000, settleMs, { reflexes: false });
  } finally {
    bot.removeListener("physicsTick", onTick);
  }
  return { run, seconds: run.seconds, way: r1(way), end: bot.entity.position.clone() };
}

const ICE_BELOW = new Vec3(-20248.5, 63, -11978.5);
const LAND = { x: -20275, y: 64, z: -11975 };

for (const which of ARMS) {
  test(`17b2 walkshore ${which}: goTo across the ice to the ground past the beach`, { skip: !want("walkshore") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      arm("replan");
      await fresh();
      setPerception(arena.bot, VANILLA);
      t.diagnostic(await lay(ICE));
      await kit(RUN_KIT);
      arm(which);
      await place(ICE_BELOW, 90);
      const w = await walk(`await mc.goTo(${JSON.stringify(LAND)}, {range: 0}); return mc.observe().position;`, 2000);
      result(t, "walkshore", which, rep, { status: w.run.status, error: errorOf(w.run), seconds: w.seconds, way: w.way, straight: r1(Math.hypot(LAND.x + 0.5 - ICE_BELOW.x, LAND.z + 0.5 - ICE_BELOW.z)), end: f1(w.end), off: r1(Math.hypot(w.end.x - (LAND.x + 0.5), w.end.z - (LAND.z + 0.5))), drifts: w.run.drifts.length, driftLines: w.run.drifts.slice(0, 4) });
    }
  });
}

const STOP_AT = { x: -20249, y: 63, z: -11957 };

for (const which of ARMS) {
  test(`17b2 walkstop ${which}: goTo 18 north on the ice, where the slide leaves it`, { skip: !want("walkstop") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      arm("replan");
      await fresh();
      setPerception(arena.bot, VANILLA);
      t.diagnostic(await lay(ICE));
      await kit(RUN_KIT);
      arm(which);
      await place(FLIGHT_AT, 180);
      const w = await walk(`await mc.goTo(${JSON.stringify(STOP_AT)}, {range: 0}); return mc.observe().position;`, 3000);
      const e = w.end.floored();
      result(t, "walkstop", which, rep, { status: w.run.status, error: errorOf(w.run), seconds: w.seconds, way: w.way, end: f1(w.end), inGoal: e.x === STOP_AT.x && e.z === STOP_AT.z, off: r1(Math.hypot(w.end.x - (STOP_AT.x + 0.5), w.end.z - (STOP_AT.z + 0.5))), drifts: w.run.drifts.length, driftLines: w.run.drifts.slice(0, 4) });
    }
  });
}

for (const which of ARMS) {
  test(`17b2 corner ${which}: the arena's ice, round a wall's end, two turns`, { skip: !want("corner") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      arm("replan");
      await fresh();
      setPerception(arena.bot, VANILLA);
      await arena.reset();
      const o = arena.origin;
      const a = (dx: number, dy: number, dz: number): string => `${o.x + dx} ${o.y + dy} ${o.z + dz}`;
      await cmd(`fill ${a(-11, -1, -11)} ${a(11, -1, 11)} minecraft:ice`);
      await cmd(`fill ${a(-11, 0, 0)} ${a(4, 1, 0)} minecraft:stone`);
      await kit(RUN_KIT);
      arm(which);
      const start = new Vec3(o.x + 0.5, o.y, o.z + 6.5);
      await place(start, 180, false);
      const goal = { x: o.x, y: o.y, z: o.z - 6 };
      const w = await walk(`await mc.goTo(${JSON.stringify(goal)}, {range: 0}); return mc.observe().position;`, 3000);
      const e = w.end.floored();
      result(t, "corner", which, rep, { status: w.run.status, error: errorOf(w.run), seconds: w.seconds, way: w.way, end: `${r1(w.end.x - o.x)},${r1(w.end.z - o.z)}`, inGoal: e.x === goal.x && e.z === goal.z, drifts: w.run.drifts.length, driftLines: w.run.drifts.slice(0, 4) });
    }
  });
}

// ---- below: go_below on the ice --------------------------------------------------------------------------------------

for (const which of ARMS) {
  test(`17b2 below ${which}: go_below where the run's ran it, on the frozen sea`, { skip: !want("below") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      arm("replan");
      await fresh();
      setPerception(arena.bot, VANILLA);
      t.diagnostic(await lay(ICE));
      await kit(RUN_KIT);
      await night();
      arm(which);
      await place(ICE_BELOW, 180);
      const bot = arena.bot;
      noteNightFlights(bot, [Date.now() - 40000, Date.now() - 25000, Date.now() - 10000]);
      let over = false;
      let started = false;
      const onStart = (d: { name: string }): void => {
        if (d.name === "go_below") started = true;
      };
      const onEnd = (d: { name: string }): void => {
        if (d.name === "go_below") over = true;
      };
      bot.on("reaction_start" as never, onStart as never);
      bot.on("reaction_end" as never, onEnd as never);
      const t0 = Date.now();
      let r: Run;
      try {
        r = await runIt("await mc.wait(25000); return mc.observe().position;", 30000, 60000, { done: () => over || (!started && Date.now() - t0 > 27000) });
      } finally {
        bot.removeListener("reaction_start" as never, onStart as never);
        bot.removeListener("reaction_end" as never, onEnd as never);
      }
      const p = bot.entity.position;
      const line = r.lines.find((l) => l.startsWith("go_below")) ?? null;
      result(t, "below", which, rep, { started, ended: over, seconds: r1((Date.now() - t0) / 1000), at: f1(p), down: r1(ICE_BELOW.y - p.y), overHead: bot.blockAt(p.floored().offset(0, 2, 0))?.name ?? null, under: bot.blockAt(p.floored().offset(0, -1, 0))?.name ?? null, below: line ? line.slice(0, 420) : null, drifts: r.drifts.length });
    }
  });
}

// ---- the dig refusal at the respawn --------------------------------------------------------------------------------

const RESPAWN_AT = new Vec3(-20472.5, 74, -12291.5);
/** The cell east of the bot at the respawn: a snow layer at 74 over grass in the fixture. */
const EAST = { x: -20472, y: 74, z: -12292 };

async function respawnCase(t: TestContext, name: string, which: ArmName, rep: number, items: Kit, set: string | null, program: string): Promise<void> {
  arm("replan");
  await fresh();
  setPerception(arena.bot, VANILLA);
  t.diagnostic(await lay(RESPAWN));
  await kit(items);
  await night();
  if (set) await ow(`setblock ${EAST.x} ${EAST.y} ${EAST.z} minecraft:${set}`);
  arm(which);
  await place(RESPAWN_AT, 0);
  const before = arena.bot.blockAt(new Vec3(EAST.x, EAST.y, EAST.z))?.name;
  const r = await runIt(program, 90000, 500);
  const v = r.value as Record<string, unknown> | undefined;
  result(t, name, which, rep, { before, after: arena.bot.blockAt(new Vec3(EAST.x, EAST.y, EAST.z))?.name, status: r.status, seconds: r.seconds, error: errorOf(r), value: JSON.stringify(v ?? null).slice(0, 260), y: r1(arena.bot.entity.position.y), inventory: JSON.stringify(Object.fromEntries(arena.bot.inventory.items().map((i) => [i.name, i.count]))), lines: r.lines.slice(0, 2) });
}

const MINE_EAST = `return await mc.mine(${JSON.stringify(EAST)});`;

for (const which of ARMS) {
  test(`17b2 cobweb ${which}: mc.mine of a cobweb, nothing carried`, { skip: !want("cobweb") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) await respawnCase(t, "cobweb", which, rep, [], "cobweb", MINE_EAST);
  });
  test(`17b2 collect ${which}: mc.collect("snow", 2), nothing carried`, { skip: !want("collect") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) await respawnCase(t, "collect", which, rep, [], null, `return await mc.collect("snow", 2);`);
  });
  test(`17b2 ore ${which}: mc.mine of an iron ore with a wooden pickaxe`, { skip: !want("ore") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) await respawnCase(t, "ore", which, rep, [["wooden_pickaxe", 1]], "iron_ore", MINE_EAST);
  });
  test(`17b2 stone ${which}: mc.mine of stone, nothing carried`, { skip: !want("stone") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) await respawnCase(t, "stone", which, rep, [], "stone", MINE_EAST);
  });
  test(`17b2 dig ${which}: 17b's digDown on the respawn's snow, nothing carried`, { skip: !want("dig") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) await respawnCase(t, "dig", which, rep, [], null, "return await mc.digDown(58,{maxSteps:10});");
  });
}
