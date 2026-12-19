// Round 17b on the server (docs/phases/17b.md): z17e-s6's death (the line f6d87da5, server 6, 13.1 min, "shot by Stray"), the
// first night on a frozen sea by a snowy shore, no armour (a stone and a wooden sword, a stone and a wooden pickaxe), no food.
// Strays shot it at the spruces (20 to 10.5); flights, the zombies back each time; the model's `mc.digDown(55, {maxSteps: 24})`
// on the sea's ice at (-20248.6, 63, -11938.5) cut 0.7 s in by `flee: health 11/20 with zombie 2.5 blocks away`, whose first
// leg made 13 blocks in 5.0 s ("timeout") while the zombie hit it four times in 3.5 s (10.5 to 0.5); go_below at 0.5 at
// (-20248.5, 63, -11978.5) "no ground within 2 to dig 3 down"; shot dead by a stray. Its last program, `mc.digDown(58,
// {maxSteps: 10})`, ran after the respawn at (-20472.5, 74, -12291.5) on a snow layer with nothing carried, and failed at once:
// "missing_tool: snow drops nothing without a tool; needs one of: wooden_shovel, ...". The owner (2026-12-02): snow is never
// refused by a dig; like dirt, with no fitting tool it is dug with the hand (tools.ts snowHandKnobs).
// The flight's slow first leg: each blow's knockback threw the bot off its plan on the ice, and the plugin walked back to the
// node it was thrown past, toward the zombie; planned again from where the blow put it (iceKnock.ts iceKnockKnobs).
// The fixtures, read offline from the death world's region files (a copy): 17b-z17e-s6-respawn (the snowy ground of the
// respawn) and 17b-z17e-s6-ice (the frozen sea of the flight and of go_below), patched into this server's world of the same seed
// where the death world had them, the mobs in their boxes killed, mobs not spawning.
// Cases (SNOW17B, a comma list; all by default), each in the arms of SNOW17B_ARMS ("line": the round's knobs off, tools.ts
// snowHandKnobs.on and iceKnock.ts iceKnockKnobs.replan; "fix": on; both by default), SNOW17B_REPS reps (default 2), the vanilla
// profile, the reflexes on, at night (the run's time), mobs not spawning:
//   dig     the respawn: nothing carried, health 20, food 20, the run's last program `return await mc.digDown(58,{maxSteps:10});`.
//   mine    the respawn: nothing carried, `mc.mine` of the snow layer in the cell east of the bot.
//   below   go_below on the respawn's snowy ground: the run's kit (a stone pickaxe, 13 dirt), three flights noted at night,
//           no mob: the reflex's way below (its shaft, its roof) and its words.
//   ice     go_below where the run's ran it, on the frozen sea at (-20248.5, 63, -11978.5), the run's kit: its words.
//   flight  the frozen sea: the bot where the model's digDown began (-20248.6, 63, -11938.5), facing north, the run's kit,
//           health 10.5, food 14 (no healing), a zombie coming at it as the run's came (summoned 8 west and 2 south, out of the
//           bot's sight, the reflexes off until it is within 2.6); then the model's digDown as the program, the low-health
//           flight takes it over; 26 s. Each physics tick logged (the keys, the speed, the use, the effects, the ground); the
//           flight's first 5 s, the zombie's blows and the knock replans measured.
//   ground  the same flight on plain ground (the sky arena's stone floor): whether the ice is in it.
// One MEASURE line a rep. SNOW17B_LOG a directory for the tick logs.
// Run with: MC_SERVER=6 npx tsx tools/coordinator/lockrun.ts 6 "17b snow" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/snow17b.itest.ts
import fs from "node:fs";
import path from "node:path";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { iceKnockKnobs } from "./iceKnock";
import { inventoryCount } from "./items";
import { noteNightFlights } from "./nightBelow";
import { OPEN, VANILLA, setPerception } from "./perception";
import { movementSpeed } from "./speedAttribute";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite } from "./testing/siteFixture";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { snowHandKnobs } from "./tools";

const ONLY = (process.env.SNOW17B ?? "dig,mine,below,ice,flight,ground").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const ARMS = (process.env.SNOW17B_ARMS ?? "line,fix").split(",").filter(Boolean) as Array<"line" | "fix">;
const REPS = Number(process.env.SNOW17B_REPS ?? 2);
const LOG_DIR = process.env.SNOW17B_LOG ?? "";
const TAG = "snow17b";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const f1 = (p: { x: number; y: number; z: number }): string => `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;

before(async () => {
  arena = await openArena("Snow17b");
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
});

after(async () => {
  arm("fix");
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The round's knobs: "line" off, "fix" on (tools.ts snowHandKnobs, iceKnock.ts iceKnockKnobs). */
function arm(which: "line" | "fix"): void {
  snowHandKnobs.on = which === "fix";
  iceKnockKnobs.replan = which === "fix";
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

/** The run's time of night (its observations: 359 to 419 s until day). */
async function night(): Promise<void> {
  await cmd("time set 16000");
}

// ---- the places ----------------------------------------------------------------------------------------------------

const RESPAWN = readSite("17b-z17e-s6-respawn");
const ICE = readSite("17b-z17e-s6-ice");

/** The fixture laid where it was: patched in (the cells a rep dug put back), the bot over its box first, the mobs in it gone. */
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

/** The bot at `at` on its floor facing `yaw` (the game's degrees: 0 south, 180 north), slow falling off. */
async function place(at: Vec3, yaw: number): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(at) < 1.2 && !!bot.entity.onGround, `the bot at ${f1(at)}`, 30000);
  await cmd("effect clear {bot} minecraft:slow_falling");
  await sleep(300);
}

/** The hunger bar to `food` or under (no healing below 18), then the health to `to` (magic, from full). */
async function hurtTo(food: number, to: number): Promise<void> {
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => bot.food <= food, `food ${food}`, 20000);
  await cmd("effect clear {bot} minecraft:hunger");
  await cmd(`damage {bot} ${r1(bot.health - to)} minecraft:magic`);
  await eventually(() => bot.health <= to + 0.5, `health ${to}`, 5000);
}

interface Run {
  status: string;
  value?: unknown;
  error?: unknown;
  seconds: number;
  lines: string[];
  dug: Record<string, number>;
}

/**
 * The program with the reflexes on, `tailMs` more after it (or until `done` holds, when given); the reflexes' lines and the
 * blocks dug round the bot.
 */
async function runWithReflexes(program: string, timeoutMs: number, tailMs: number, done?: () => boolean): Promise<Run> {
  const bot = arena.bot;
  const dug: Record<string, number> = {};
  const onBlock = (old: { name: string; position: Vec3 } | null, now: { name: string }): void => {
    if (!old || old.name === now.name || old.name === "air" || old.position.distanceTo(bot.entity.position) > 6) return;
    if (now.name === "air" || now.name === "water" || now.name === "cave_air") dug[old.name] = (dug[old.name] ?? 0) + 1;
  };
  bot.on("blockUpdate", onBlock as never);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let out: Run = { status: "running", seconds: 0, lines: [], dug };
  let ended = false;
  let endedAt = 0;
  try {
    arena.body.reflexes.start();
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
    while (!(ended && (done ? done() : true) && Date.now() - endedAt >= (done ? 0 : tailMs)) && Date.now() - t0 < timeoutMs + tailMs + 10000) await sleep(100);
    if (!ended) arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("blockUpdate", onBlock as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  out.seconds = r1(((ended ? endedAt : Date.now()) - t0) / 1000);
  out.lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 300)}`] : []));
  return out;
}

// ---- dig, mine: the respawn's snow --------------------------------------------------------------------------------

/** Where the run respawned, on the snow layer at (-20473, 74, -12292); it faced south. */
const RESPAWN_AT = new Vec3(-20472.5, 74, -12291.5);
const DIG_PROGRAM = "return await mc.digDown(58,{maxSteps:10});";

for (const which of ARMS) {
  test(`17b dig ${which}: the run's last program on the respawn's snow layer with nothing carried`, { skip: !want("dig") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      arm("fix");
      await fresh();
      setPerception(arena.bot, VANILLA);
      t.diagnostic(await lay(RESPAWN));
      await kit([]);
      await night();
      arm(which);
      await place(RESPAWN_AT, 0);
      const r = await runWithReflexes(DIG_PROGRAM, 90000, 500);
      const v = r.value as { steps?: number; dug?: Record<string, number>; lost?: Record<string, number>; stoppedBecause?: string } | undefined;
      const e = r.error as { code?: string; message?: string } | undefined;
      result(t, "dig", which, rep, { status: r.status, seconds: r.seconds, error: e ? `${e.code}: ${String(e.message).slice(0, 220)}` : null, steps: v?.steps ?? null, stair: v?.dug ?? null, lost: v?.lost ?? null, stopped: v?.stoppedBecause?.slice(0, 220) ?? null, y: r1(arena.bot.entity.position.y), dugSeen: r.dug, stoneDug: (r.dug.stone ?? 0) + (r.dug.copper_ore ?? 0) + (r.dug.coal_ore ?? 0), reflexes: r.lines.slice(0, 4) });
    }
    arm("fix");
  });
}

for (const which of ARMS) {
  test(`17b mine ${which}: mc.mine of a snow layer beside the respawn with nothing carried`, { skip: !want("mine") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      arm("fix");
      await fresh();
      setPerception(arena.bot, VANILLA);
      t.diagnostic(await lay(RESPAWN));
      await kit([]);
      await night();
      arm(which);
      await place(RESPAWN_AT, 0);
      // The snow layer of the cell east of the bot, (-20472, 74, -12292) in the fixture.
      const target = { x: -20472, y: 74, z: -12292 };
      const before = arena.bot.blockAt(new Vec3(target.x, target.y, target.z))?.name;
      const r = await runWithReflexes(`return await mc.mine(${JSON.stringify(target)});`, 30000, 300);
      const e = r.error as { code?: string; message?: string } | undefined;
      result(t, "mine", which, rep, { before, status: r.status, seconds: r.seconds, error: e ? `${e.code}: ${String(e.message).slice(0, 200)}` : null, value: JSON.stringify(r.value ?? null).slice(0, 200), after: arena.bot.blockAt(new Vec3(target.x, target.y, target.z))?.name });
    }
    arm("fix");
  });
}

// ---- below, ice: go_below ---------------------------------------------------------------------------------------

/** Three flights at night at the surface noted, then the reflexes with a program that waits, until go_below has ended. */
async function goBelowHere(t: TestContext, name: string, which: string, rep: number): Promise<void> {
  const bot = arena.bot;
  const now = Date.now();
  noteNightFlights(bot, [now - 40000, now - 25000, now - 10000]);
  let reacted = "";
  let over = false;
  const onStart = (d: { name: string; why: string }): void => {
    if (d.name === "go_below" && !reacted) reacted = String(d.why).slice(0, 120);
  };
  const onEnd = (d: { name: string }): void => {
    if (d.name === "go_below") over = true;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  const y0 = bot.entity.position.y;
  const t0 = Date.now();
  let r: Run;
  try {
    // Until go_below has ended (its reaction cuts the program's wait), at most its 60 s and a little.
    r = await runWithReflexes("await mc.wait(25000); return mc.observe().position;", 30000, 40000, () => over || (!reacted && Date.now() - t0 > 27000));
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
  }
  const line = r.lines.find((l) => l.startsWith("go_below")) ?? null;
  const p = bot.entity.position;
  const roof = bot.blockAt(p.floored().offset(0, 2, 0))?.name;
  result(t, name, which, rep, { reacted: !!reacted, ended: over, seconds: r1((Date.now() - t0) / 1000), down: r1(y0 - p.y), at: f1(p), overHead: roof ?? null, below: line ? line.slice(0, 300) : null, dug: r.dug, others: r.lines.filter((l) => !l.startsWith("go_below")).slice(0, 3) });
}

for (const which of ARMS) {
  test(`17b below ${which}: go_below on the respawn's snowy ground with the run's kit`, { skip: !want("below") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      arm("fix");
      await fresh();
      setPerception(arena.bot, VANILLA);
      t.diagnostic(await lay(RESPAWN));
      await kit(RUN_KIT);
      await night();
      arm(which);
      await place(RESPAWN_AT, 0);
      await goBelowHere(t, "below", which, rep);
    }
    arm("fix");
  });
}

/** Where go_below ran at 0.5 health: on the sea's ice, (-20248.5, 63, -11978.5). */
const ICE_BELOW = new Vec3(-20248.5, 63, -11978.5);

for (const which of ARMS) {
  test(`17b ice ${which}: go_below where the run's ran it, on the frozen sea`, { skip: !want("ice") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      arm("fix");
      await fresh();
      setPerception(arena.bot, VANILLA);
      t.diagnostic(await lay(ICE));
      await kit(RUN_KIT);
      await night();
      arm(which);
      await place(ICE_BELOW, 180);
      await goBelowHere(t, "ice", which, rep);
    }
    arm("fix");
  });
}

// ---- flight, ground: the low-health flight's first leg -------------------------------------------------------------

/** Where the model's digDown began (the zombie then 2.5 west, coming: its first blow 0.5 s later, from 1.2 west and 0.5 south). */
const FLIGHT_AT = new Vec3(-20248.6, 63, -11938.5);
/** Where the drill's zombie is summoned (from the bot), and how near it comes before the program and the reflexes start. */
const ZOMBIE_FROM = { dx: -8, dz: 2 };
const ZOMBIE_NEAR = 2.6;
const DIG_ICE_PROGRAM = "const r=await mc.digDown(55,{maxSteps:24}); log(r); return mc.observe().position;";

interface Tick {
  t: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  ground: boolean;
  keys: string;
  yaw: number;
  speed: number;
  using: boolean;
  effects: string;
  under: string;
  zombie: string;
  health: number;
}

async function flightDrill(t: TestContext, name: string, which: "line" | "fix", rep: number, at: Vec3): Promise<void> {
  const bot = arena.bot;
  await kit(RUN_KIT);
  await night();
  arm(which);
  await place(at, 180);
  await hurtTo(14, 10.5);
  // The zombie (persistent, no loot) coming at the bot as the run's came (it had chased it: its first blow 0.5 s into the
  // flight): summoned 8 west and 2 south (behind the bot's left shoulder, out of its sight), the reflexes off until it is
  // within 2.6 (its walk at the bot), then the program at once (the run's: the digDown, cut by the flight).
  const zAt = at.offset(ZOMBIE_FROM.dx, 0, ZOMBIE_FROM.dz);
  const summoned = await ow(`summon minecraft:zombie ${zAt.x} ${zAt.y} ${zAt.z} {PersistenceRequired:1b,CanPickUpLoot:0b,IsBaby:0b}`);
  await eventually(() => Object.values(bot.entities).some((e) => e.name === "zombie" && e.position.distanceTo(bot.entity.position) <= ZOMBIE_NEAR), "the zombie come within 2.6", 20000);
  const ticks: Tick[] = [];
  const hits: Array<{ t: number; at: string; zombie: string; health: number }> = [];
  const knocks: Array<{ t: number; v: string }> = [];
  const t0 = Date.now();
  const zombie = (): { position: Vec3 } | undefined =>
    Object.values(bot.entities)
      .filter((e) => e.name === "zombie")
      .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
  const onTick = (): void => {
    const p = bot.entity.position;
    const c = bot.controlState as unknown as Record<string, boolean | number>;
    const keys = ["forward", "back", "left", "right", "sprint", "jump", "sneak"].filter((k) => c[k]).map((k) => (typeof c[k] === "number" ? `${k}=${c[k]}` : k)).join("+");
    const effects = Object.entries((bot.entity as unknown as { effects?: Record<string, { amplifier: number; duration: number }> }).effects ?? {}).map(([id, e]) => `${id}:${e.amplifier}`).join(",");
    const z = zombie();
    ticks.push({
      t: Date.now() - t0,
      x: r2(p.x),
      y: r2(p.y),
      z: r2(p.z),
      vx: r2(bot.entity.velocity.x),
      vz: r2(bot.entity.velocity.z),
      ground: !!bot.entity.onGround,
      keys,
      yaw: Math.round((bot.entity.yaw * 180) / Math.PI),
      speed: Math.round(movementSpeed((bot.entity as unknown as { attributes?: Record<string, never> }).attributes, !!c.sprint) * 1000) / 1000,
      using: !!(bot as unknown as { usingHeldItem?: boolean }).usingHeldItem,
      effects,
      under: bot.blockAt(p.offset(0, -0.2, 0).floored())?.name ?? "?",
      zombie: z ? `${r1(z.position.x - p.x)},${r1(z.position.z - p.z)}` : "-",
      health: bot.health
    });
  };
  const onDamage = (d: { entityId: number }): void => {
    if (!bot.entity || d.entityId !== bot.entity.id) return;
    const z = zombie();
    hits.push({ t: Date.now() - t0, at: f1(bot.entity.position), zombie: z ? f1(z.position) : "-", health: bot.health });
  };
  const onVelocity = (d: { entityId: number; velocity?: { x: number; y: number; z: number }; velocityX?: number; velocityY?: number; velocityZ?: number }): void => {
    if (!bot.entity || d.entityId !== bot.entity.id) return;
    knocks.push({ t: Date.now() - t0, v: JSON.stringify(d.velocity ?? { x: d.velocityX, y: d.velocityY, z: d.velocityZ }) });
  };
  const starts: string[] = [];
  const onStart = (d: { name: string; why: string }): void => void starts.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${d.name}: ${String(d.why).slice(0, 100)}`);
  const replans: string[] = [];
  const onReplan = (what: string): void => void replans.push(`${((Date.now() - t0) / 1000).toFixed(2)} ${what}`);
  bot.on("knock_replan" as never, onReplan as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  bot._client.on("entity_velocity", onVelocity as never);
  bot.on("reaction_start" as never, onStart as never);
  const from = bot.entity.position.clone();
  let r: Run;
  try {
    r = await runWithReflexes(DIG_ICE_PROGRAM, 14000, 12000);
  } finally {
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("entity_velocity", onVelocity as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("knock_replan" as never, onReplan as never);
  }
  // The flight's start: its reaction's start; its first 5 s.
  const fleeAt = starts.find((s) => / flee/.test(s));
  const fleeT = fleeAt ? Number(fleeAt.split(" ")[0]) * 1000 : 0;
  const within = (a: number, b: number): Tick[] => ticks.filter((k) => k.t >= a && k.t <= b);
  const span = within(fleeT, fleeT + 5000);
  const gained = span.length > 1 ? r1(Math.hypot(span[span.length - 1].x - span[0].x, span[span.length - 1].z - span[0].z)) : 0;
  const perSecond: number[] = [];
  for (let s = 0; s < 5; s++) {
    const w = within(fleeT + s * 1000, fleeT + (s + 1) * 1000);
    perSecond.push(w.length > 1 ? r1(Math.hypot(w[w.length - 1].x - w[0].x, w[w.length - 1].z - w[0].z)) : 0);
  }
  const keyShare = (k: string): number => (span.length ? Math.round((span.filter((x) => x.keys.split("+").includes(k)).length / span.length) * 100) : 0);
  const under: Record<string, number> = {};
  for (const k of span) under[k.under] = (under[k.under] ?? 0) + 1;
  result(t, name, which, rep, {
    summoned: /Summoned/.test(summoned),
    fleeAt: fleeAt ?? null,
    first5s: gained,
    perSecond,
    hitsIn5s: hits.filter((h) => h.t >= fleeT && h.t <= fleeT + 5000).length,
    hits: hits.map((h) => `${(h.t / 1000).toFixed(1)}:${r1(h.health)}`),
    replans: replans.length,
    lowest: ticks.length ? r1(Math.min(...ticks.map((k) => k.health))) : null,
    died: ticks.some((k) => k.health <= 0),
    forward: keyShare("forward"),
    sprint: keyShare("sprint"),
    jump: keyShare("jump"),
    sneak: keyShare("sneak"),
    using: span.filter((k) => k.using).length,
    speeds: [...new Set(span.map((k) => k.speed))].slice(0, 6),
    effects: [...new Set(span.map((k) => k.effects))].slice(0, 4),
    under,
    moved: r1(bot.entity.position.distanceTo(from)),
    program: r.status,
    reactions: starts.slice(0, 6),
    lines: r.lines.slice(0, 3)
  });
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    const rows = ticks.map((k) => `${k.t}\t${k.x}\t${k.y}\t${k.z}\tv ${k.vx},${k.vz}\t${k.ground ? "g" : "a"}\t${k.keys}\tyaw ${k.yaw}\tspd ${k.speed}\t${k.using ? "USING" : ""}\t${k.effects}\t${k.under}\tzombie ${k.zombie}\thp ${r1(k.health)}`);
    fs.writeFileSync(path.join(LOG_DIR, `${name}-${which}-${rep}.txt`), [`reactions: ${starts.join(" | ")}`, `hits: ${JSON.stringify(hits)}`, `knocks: ${JSON.stringify(knocks)}`, `replans: ${replans.join(" | ")}`, `lines: ${r.lines.join(" | ")}`, ...rows].join("\n"));
  }
  await ow("kill @e[type=minecraft:zombie,distance=..64]").catch(() => undefined);
}

for (const which of ARMS) {
  test(`17b flight ${which}: the low-health flight's first leg on the frozen sea, a zombie 2.5 off`, { skip: !want("flight") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      arm("fix");
      await fresh();
      setPerception(arena.bot, VANILLA);
      t.diagnostic(await lay(ICE));
      await flightDrill(t, "flight", which, rep, FLIGHT_AT);
    }
    arm("fix");
  });
}

for (const which of ARMS) {
  test(`17b ground ${which}: the same flight on the sky arena's stone floor`, { skip: !want("ground") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      arm("fix");
      await fresh();
      setPerception(arena.bot, VANILLA);
      await arena.reset();
      const o = arena.origin;
      await flightDrill(t, "ground", which, rep, new Vec3(o.x + 0.4, o.y, o.z + 0.5));
    }
    arm("fix");
  });
}
