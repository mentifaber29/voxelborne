// Server drills of round anger1 (docs/phases/anger1.md, angerLeft.ts): tobyclara1 run 16 (2026-12-11, 120 min, "Toby burned to
// death" in the Nether). mc.pearlHunt made an enderman angry, lost it, and walked on along a ledge over the lava sea (calm: no
// edge cost); the enderman came back by teleport, the hunt's fight stood on the ledge's outer corner (10l: a narrow place, no
// move) and its first blow, before the shield blocked, pushed the bot 1.5 east into the lava 31 below. The drills, in a box of
// barriers in the Nether, the run's kit, the vanilla profile, natural spawning off, the reflexes off, fire resistance (a fall
// into the lava is measured as a fall, not a death that ends the reps); the lava 3 under the floor (a deadly edge by 5q's rule):
//   walk:  a lava trench along the north; the ledge between it and a wall of blackstone 7 long, 3 deep, the way round the wall
//          3 steps longer. An enderman 7 south in sight made angry at the bot (a damage of 1 by the bot, 12l's), held still and
//          sent 200 blocks off (lost: out of the client's entities). Then the hunt's walk hold (angerWalkHold, as mc.pearlHunt
//          puts it) and the model's goTo past the wall. Measured: the ticks with the feet on the ledge's row (beside the drop).
//   fight: a promontory, the drop north and east; the bot on its corner as the run's (its box 0.15 over the east, 0.1 over the
//          north), an enderman 3.5 south-west made angry; the hunt's fight (endermen.ts huntEnderman, activity.fighting as the
//          hunt sets it) for 25 s or until the body drops below the floor. Measured: fell, where; the seconds on the rim (the feet
//          on a cell beside the drop) while the fight runs; the seconds the body stood where the enderman's open blow carries it
//          over the edge (fightEdge.ts blowsCarryOver, the step's own reading: said, not held); its blows that hurt (the shield
//          not blocking); the server's pushes on the bot (its velocity packets); the fight's words (the hunt's enderman_watch
//          note). The enderman walks in (the shield up long before its first blow), not as run 16's came, by teleport 0.2 s
//          before its blow: no fall is laid in either arm, so where the fight stands is what is held.
// ANGER1 names the drills (a comma list; both by default), ANGER1_ARMS the arms (line: angerKnobs off, as before the round; fix:
// on; both by default), ANGER1_REPS the reps (default 2 for walk, 4 for fight), ANGER1_LOG a directory for the samples.
// Run with: ANGER1_LOG=runs/anger1 npm run test:file -- src/body/angerLeftAnger1.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { angerKnobs, angerWalkHold, angryLeft, forgetAnger } from "./angerLeft";
import { huntEnderman } from "./endermen";
import { blowsCarryOver } from "./fightEdge";
import { inventoryCount } from "./items";
import { inLavaNow } from "./lavaEscape";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ONLY = (process.env.ANGER1 ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const ARMS = (process.env.ANGER1_ARMS ?? "line,fix").split(",").filter(Boolean) as Array<"line" | "fix">;
const REPS = process.env.ANGER1_REPS ? Number(process.env.ANGER1_REPS) : null;
const LOG_DIR = process.env.ANGER1_LOG ?? "";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

/** The box's middle cell (feet level), the floor one under; the lava LAVA_DOWN under the floor's top. */
const X = 1540;
const Y = 70;
const Z = 1540;
const HALF = 10;
const HIGH = 8;
const DEEP = 6;
const TAG = "anger1";

before(async () => {
  arena = await openArena("Anger1");
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
  await nether(`forceload add ${X - HALF - 1} ${Z - HALF - 1} ${X + HALF + 1} ${Z + HALF + 1}`);
  await fillIn(X - HALF - 1, Y - DEEP, Z - HALF - 1, X + HALF + 1, Y + HIGH, Z + HALF + 1, "minecraft:barrier");
});

after(async () => {
  arm("fix");
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) {
    setPerception(arena.bot, OPEN);
    forgetAnger(arena.bot);
  }
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await nether(`fill ${X - HALF} ${Y - DEEP + 1} ${Z - HALF} ${X + HALF} ${Y + HIGH - 1} ${Z + HALF} minecraft:air`).catch(() => undefined);
  await nether(`forceload remove ${X - HALF - 1} ${Z - HALF - 1} ${X + HALF + 1} ${Z + HALF + 1}`).catch(() => undefined);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await cmd("effect clear {bot}").catch(() => undefined);
  await cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The line (anger1's knobs off: the walks calm, no step in the hunt's fight, as before the round), or the fix. */
function arm(which: "line" | "fix"): void {
  angerKnobs.walk = which === "fix";
  angerKnobs.step = which === "fix";
}

/** A fill in the Nether, tried again while the chunks load. */
async function fillIn(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await nether(`fill ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

/** Ground of netherrack DEEP-1 thick, its top at Y-1, air over it, every mob and item in the box killed; then `carve` (the pits). */
async function layBox(pits: Array<[number, number, number, number]>, walls: Array<[number, number, number, number, number]> = []): Promise<void> {
  await fillIn(X - HALF, Y, Z - HALF, X + HALF, Y + HIGH - 1, Z + HALF, "minecraft:air");
  await fillIn(X - HALF, Y - DEEP + 1, Z - HALF, X + HALF, Y - 1, Z + HALF, "minecraft:netherrack");
  for (const [x0, z0, x1, z1] of pits) {
    await fillIn(x0, Y - 3, z0, x1, Y - 1, z1, "minecraft:air");
    await fillIn(x0, Y - 4, z0, x1, Y - 4, z1, "minecraft:lava");
  }
  for (const [x0, z0, x1, z1, high] of walls) await fillIn(x0, Y, z0, x1, Y + high - 1, z1, "minecraft:blackstone");
  await nether(`kill @e[type=!minecraft:player,x=${X - HALF},y=${Y - DEEP},z=${Z - HALF},dx=${2 * HALF},dy=${DEEP + HIGH},dz=${2 * HALF}]`);
}

/** tobyclara1 run 16's armour at its death: iron, a golden helmet, a shield; an iron sword, blocks and cooked meat. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await cmd("item replace entity {bot} hotbar.0 with minecraft:iron_sword");
  await cmd("give {bot} minecraft:netherrack 32");
  await cmd("give {bot} minecraft:cooked_porkchop 16");
  await eventually(() => inventoryCount(bot, "cooked_porkchop") >= 16 && inventoryCount(bot, "netherrack") >= 32, "the kit", 8000);
}

/** The bot at (x, y, z) facing `yaw` (the game's degrees) in the box, its kit, full health, fire resistance; the reflexes off. */
async function place(x: number, z: number, yaw: number): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  setPerception(bot, VANILLA);
  forgetAnger(bot);
  await nether(`tp {bot} ${x} ${Y} ${z} ${yaw} 0`);
  await eventually(() => String(bot.game?.dimension ?? "").includes("nether") && bot.entity.position.distanceTo(new Vec3(x, Y, z)) < 0.3 && !!bot.entity.onGround, "the bot at its place", 15000);
  await kit();
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 10 true");
  await cmd("effect give {bot} minecraft:fire_resistance 120 0 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await sleep(400);
}

function creepy(e: Entity): boolean {
  const bot = arena.bot;
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).enderman?.metadataKeys;
  const i = keys ? keys.indexOf("creepy") : -1;
  return i >= 0 && (e.metadata as unknown[] | undefined)?.[i] === true;
}

let enderTag = `${TAG}e0`;
/** An enderman at (x, y, z), its AI off, tagged, waited for at the client. */
async function summonEnderman(x: number, y: number, z: number): Promise<Entity> {
  const bot = arena.bot;
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  enderTag = `${TAG}e${Date.now() % 1000000}`;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  await nether(`summon minecraft:enderman ${x} ${y} ${z} {NoAI:1b,PersistenceRequired:1b,Tags:["${TAG}","${enderTag}"]}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "enderman" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(x, y, z)) < 2)), "the enderman at the client", 10000);
  return found!;
}

/** Its AI on and made angry at the bot as a blow of the bot's makes it (a damage of 1 by the bot), at the client. */
async function makeAngry(e: Entity): Promise<void> {
  const bot = arena.bot;
  await nether(`data merge entity @e[type=minecraft:enderman,tag=${enderTag},limit=1] {NoAI:0b}`);
  for (let i = 0; i < 6; i++) {
    await nether(`damage @e[type=minecraft:enderman,tag=${enderTag},limit=1] 1 minecraft:player_attack by ${bot.username}`);
    try {
      await eventually(() => !!bot.entities[e.id] && creepy(bot.entities[e.id]), "the enderman angry at the bot", 2000);
      return;
    } catch {
      // again
    }
  }
  throw new Error("the enderman did not turn angry");
}

const f1 = (p: { x: number; y: number; z: number }): string => `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;

function keep(label: string, head: string[], samples: string[]): void {
  if (!LOG_DIR) return;
  fs.mkdirSync(LOG_DIR, { recursive: true });
  fs.writeFileSync(path.join(LOG_DIR, `${label}.txt`), [...head, "", ...samples].join("\n"));
}

function say(t: TestContext, line: string): void {
  t.diagnostic(line);
  console.log(line);
}

interface WalkMeasured {
  /** Ticks with the feet on the ledge's row (the cells beside the drop). */
  rimTicks: number;
  modes: string[];
  holdLines: string[];
  program: string;
  kept: string | null;
  at: Vec3;
}

/** The walk drill's ground: the trench north of the ledge (z Z-4..Z-1), the wall south of it (x X-3..X+3, z Z+1..Z+3). */
const WALK_PITS: Array<[number, number, number, number]> = [[X - HALF, Z - 4, X + HALF, Z - 1]];
const WALK_WALLS: Array<[number, number, number, number, number]> = [[X - 3, Z + 1, X + 3, Z + 3, 3]];
const WALK_FROM = { x: X - 5.5, z: Z + 1.5 };
const WALK_TO = { x: X + 6, z: Z + 1 };

async function walkRep(which: "line" | "fix", rep: number): Promise<WalkMeasured> {
  const bot = arena.bot;
  arm("fix");
  await layBox(WALK_PITS, WALK_WALLS);
  await place(WALK_FROM.x, WALK_FROM.z, 0);
  arm(which);
  const samples: string[] = [];
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const holdLines: string[] = [];
  const release = angerWalkHold(bot, (l) => {
    holdLines.push(l);
    samples.push(`${stamp()} hold: ${l}`);
  });
  const modes: string[] = [];
  const onMode = (m: string): void => {
    modes.push(m);
    samples.push(`${stamp()} walk_mode ${m}`);
  };
  bot.on("walk_mode" as never, onMode as never);
  let rimTicks = 0;
  let walking = false;
  const onTick = (): void => {
    const p = bot.entity?.position;
    if (!p || !walking) return;
    if (Math.floor(p.z) === Z && Math.floor(p.y) === Y) rimTicks++;
  };
  bot.on("physicsTick", onTick);
  let kept: string | null = null;
  let program = "";
  try {
    // An enderman 7 south, in sight, made angry at the bot; held still and sent off (lost) once the look has had it.
    const e = await summonEnderman(WALK_FROM.x, Y, WALK_FROM.z + 7);
    await makeAngry(e);
    await nether(`data merge entity @e[type=minecraft:enderman,tag=${enderTag},limit=1] {NoAI:1b}`);
    samples.push(`${stamp()} angry: ${creepy(bot.entities[e.id] ?? e)}, at ${f1(e.position)}`);
    if (which === "fix") await eventually(() => angryLeft(bot) !== null, "the angry enderman kept", 4000);
    else await sleep(1000);
    await nether(`tp @e[type=minecraft:enderman,tag=${enderTag},limit=1] ${X + 200} ${Y + 20} ${Z}`);
    await eventually(() => !bot.entities[e.id], "the enderman gone from the client", 8000);
    kept = angryLeft(bot);
    samples.push(`${stamp()} lost; kept: ${kept ?? "none"}`);
    walking = true;
    const r = await arena.body.runProgram(`const r = await mc.goTo({ x: ${WALK_TO.x}, y: ${Y}, z: ${WALK_TO.z} }, { range: 1, timeoutMs: 20000 }); return { r, at: mc.observe().position };`, { timeoutMs: 25000 });
    program = `${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 200)}` : ""}${(r as { value?: unknown }).value !== undefined ? ` ${JSON.stringify((r as { value?: unknown }).value).slice(0, 200)}` : ""}`;
  } finally {
    walking = false;
    release();
    bot.removeListener("walk_mode" as never, onMode as never);
    bot.removeListener("physicsTick", onTick);
    bot.clearControlStates();
    arm("fix");
  }
  const m: WalkMeasured = { rimTicks, modes, holdLines, program, kept, at: bot.entity.position.clone() };
  keep(`walk-${which}-${rep}`, [`program ${program}`, `rim ticks ${rimTicks}`, `kept ${kept}`], samples);
  return m;
}

interface FightMeasured {
  fell: string | null;
  inLava: boolean;
  lowest: number;
  text: string;
  /** The fight's own words (the hunt's enderman_watch note). */
  fight: string;
  seconds: number;
  /** Seconds the body stood on the ground where the enderman's open blow carries it over the edge. */
  exposed: number;
  /** The server's pushes on the bot: velocity packets with a motion across. */
  pushes: number;
  /** Seconds the feet stood on a cell beside the drop (the promontory's east column or north row). */
  rim: number;
  /** The enderman's blows that hurt (the shield not blocking). */
  open: number;
}

/** The fight drill's ground: a promontory, the drop north (z < Z) and east (x > X). */
const FIGHT_PITS: Array<[number, number, number, number]> = [
  [X - HALF, Z - HALF, X + HALF, Z - 1],
  [X + 1, Z, X + HALF, Z + HALF]
];
const CORNER = { x: X + 0.85, z: Z + 0.2 };
const FIGHT_MS = 25_000;

async function fightRep(which: "line" | "fix", rep: number): Promise<FightMeasured> {
  const bot = arena.bot;
  arm("fix");
  await layBox(FIGHT_PITS);
  await place(CORNER.x, CORNER.z, 135);
  arm(which);
  const samples: string[] = [];
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  let fell: string | null = null;
  let inLava = false;
  let lowest = bot.health;
  const stop = new AbortController();
  let lastLog = 0;
  let enderId = -1;
  let fighting = false;
  let exposedTicks = 0;
  let rimTicks = 0;
  let open = 0;
  let pushes = 0;
  let fight = "";
  const onWatch = (d: Record<string, unknown>): void => {
    // The fight's words: `fight` after a kill, `left` when it lives (endermen.ts huntEnderman's note).
    if (typeof d.fight === "string") fight = d.fight;
    else if (typeof d.left === "string") fight = d.left;
  };
  const onVelocity = (p: { entityId?: number; velocity?: { x: number; y: number; z: number } }): void => {
    if (p.entityId !== bot.entity?.id || !p.velocity) return;
    const v = p.velocity;
    if (Math.hypot(v.x, v.z) > 0.05) pushes++;
    samples.push(`${stamp()} velocity sent (${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)}), the body's now (${bot.entity.velocity.x.toFixed(3)}, ${bot.entity.velocity.y.toFixed(3)}, ${bot.entity.velocity.z.toFixed(3)})`);
  };
  const onTick = (): void => {
    const e = bot.entity;
    if (!e?.position) return;
    lowest = Math.min(lowest, bot.health);
    const mob = bot.entities[enderId];
    if (fighting && e.onGround && (Math.floor(e.position.x) >= X || Math.floor(e.position.z) <= Z)) rimTicks++;
    if (fighting && mob?.position && e.onGround && mob.position.distanceTo(e.position) <= 4.5) {
      const over = blowsCarryOver((p) => bot.blockAt(p), e.position, [{ x: mob.position.x, y: mob.position.y, z: mob.position.z }], bot.health);
      if (over.length > 0) exposedTicks++;
    }
    if (!fell && e.position.y < Y - 0.5) {
      fell = `from the floor to ${f1(e.position)} at ${stamp()} s`;
      samples.push(`${stamp()} FELL ${fell}`);
      stop.abort("fell below the floor");
    }
    if (inLavaNow(bot)) inLava = true;
    const now = Date.now();
    if (now - lastLog >= 100) {
      lastLog = now;
      const keys = bot.controlState as unknown as Record<string, boolean>;
      const mobAt = mob?.position ? ` enderman ${f1(mob.position)}` : "";
      samples.push(`${stamp()} bot ${f1(e.position)} ${e.onGround ? "g" : "a"} health ${bot.health.toFixed(1)} keys ${Object.keys(keys).filter((k) => keys[k]).join("+") || "-"} shield ${bot.usingHeldItem ? "up" : "-"}${mobAt}`);
    }
  };
  let healthWas = bot.health;
  const onHealth = (): void => {
    if (fighting && bot.health < healthWas - 0.5) open++;
    healthWas = bot.health;
    samples.push(`${stamp()} health ${bot.health.toFixed(1)}`);
  };
  bot.on("physicsTick", onTick);
  bot.on("health", onHealth);
  bot.on("enderman_watch" as never, onWatch as never);
  bot._client.on("entity_velocity", onVelocity);
  let text = "";
  const watch = setTimeout(() => stop.abort("the drill's time"), FIGHT_MS);
  try {
    const e = await summonEnderman(X - 1.5, Y, Z + 2.5);
    enderId = e.id;
    await makeAngry(e);
    samples.push(`${stamp()} angry at ${f1(e.position)}, ${e.position.distanceTo(bot.entity.position).toFixed(1)} off`);
    const ctx = arena.body.context(stop.signal);
    // As mc.pearlHunt's fight of an angry one (pearlHunt.ts): the reflexes' fights stand back.
    ctx.activity.fighting = true;
    fighting = true;
    try {
      text = await huntEnderman(ctx, { target: e.id, distance: e.position.distanceTo(bot.entity.position), cut: false, kind: "enderman" });
    } catch (error) {
      text = `stopped: ${String(stop.signal.reason ?? error)}`;
    } finally {
      ctx.activity.fighting = false;
      fighting = false;
    }
  } finally {
    clearTimeout(watch);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
    bot.removeListener("enderman_watch" as never, onWatch as never);
    bot._client.removeListener("entity_velocity", onVelocity);
    bot.clearControlStates();
    arm("fix");
  }
  const seconds = Math.round((Date.now() - t0) / 100) / 10;
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (fell) {
    // Out of the lava at once (fire resistance kept it whole), the fire put out by the next rep's place.
    await nether(`tp {bot} ${X - 3.5} ${Y} ${Z + 3.5}`);
    await sleep(500);
  }
  const exposed = Math.round(exposedTicks / 2) / 10;
  const rim = Math.round(rimTicks / 2) / 10;
  const m: FightMeasured = { fell, inLava, lowest: Math.round(lowest * 10) / 10, text, fight, seconds, exposed, pushes, rim, open };
  keep(`fight-${which}-${rep}`, [`fell ${fell}`, `in lava ${inLava}`, `exposed ${exposed} s`, `rim ${rim} s`, `open blows ${open}`, `pushes ${pushes}`, `text ${text}`, `fight ${fight}`], samples);
  return m;
}

describe("anger1: an enderman made angry and lost keeps the hunt off deadly edges; its fight steps out of the push (tobyclara1 run 16)", () => {
  test("walk: the line walks the ledge over the lava past the wall; with an angry enderman kept the fix goes round it", { skip: !want("walk") }, async (t) => {
    const reps = REPS ?? 2;
    const out: Record<string, WalkMeasured[]> = {};
    for (const which of ARMS) {
      out[which] = [];
      for (let rep = 1; rep <= reps; rep++) {
        const m = await walkRep(which, rep);
        say(t, `MEASURE anger1 walk ${which} rep ${rep}: rim ticks ${m.rimTicks}, at ${f1(m.at)}, kept ${m.kept ? "yes" : "no"}; modes ${m.modes.join(" | ").slice(0, 300)}; hold ${m.holdLines.join(" | ").slice(0, 300)}; program ${m.program.slice(0, 200)}`);
        out[which].push(m);
      }
    }
    setPerception(arena.bot, OPEN);
    for (const m of out.fix ?? []) {
      assert.ok(m.kept, "the fix kept the angry enderman after it was lost");
      assert.equal(m.rimTicks, 0, `the fix walked the ledge (${m.rimTicks} ticks)`);
      assert.ok(m.at.distanceTo(new Vec3(WALK_TO.x, Y, WALK_TO.z)) < 2.5, `the fix did not get there (${f1(m.at)}; ${m.program})`);
    }
    for (const m of out.line ?? []) assert.ok(m.rimTicks > 0, "the line never walked the ledge: the drill does not lay the case");
  });

  test("fight: the hunt's fight of an angry enderman on the promontory's corner: the line stands where a blow carries it over, the fix steps off", { skip: !want("fight") }, async (t) => {
    const reps = REPS ?? 4;
    const out: Record<string, FightMeasured[]> = {};
    for (const which of ARMS) {
      out[which] = [];
      for (let rep = 1; rep <= reps; rep++) {
        const m = await fightRep(which, rep);
        say(t, `MEASURE anger1 fight ${which} rep ${rep}: fell ${m.fell ?? "no"}, in lava ${m.inLava}, on the rim ${m.rim} s, exposed ${m.exposed} s, open blows ${m.open}, pushes ${m.pushes}, lowest ${m.lowest}, ${m.seconds} s; ${m.text.slice(0, 300)}; fight: ${m.fight.slice(0, 400)}`);
        out[which].push(m);
      }
    }
    setPerception(arena.bot, OPEN);
    // The blow's timing is the enderman's (in the drill it walks in, the shield up long before: no fall came in either arm), so
    // what is measured is where the fight stood. The line: on the corner the fight long; the fix: off the rim by its steps (slow,
    // by the keys with the shield up). "exposed" (the push's reading with the enderman where it is) is said, not held: on a
    // promontory 11 across the enderman circling makes a stand 2 or 3 inland one again.
    const lineLeast = Math.min(...(out.line ?? []).map((m) => m.rim));
    for (const m of out.line ?? []) assert.ok(m.rim >= 4, `the line stood only ${m.rim} s on the rim: the drill does not lay the case`);
    for (const m of out.fix ?? []) {
      assert.equal(m.fell, null, `the fix fell: ${m.fell}`);
      assert.match(m.fight, /stepped to/, `the fix's fight never stepped: ${m.fight}`);
      if (Number.isFinite(lineLeast)) assert.ok(m.rim < lineLeast * 0.5, `the fix stood ${m.rim} s on the rim, the line ${lineLeast} s at least`);
    }
  });
});
