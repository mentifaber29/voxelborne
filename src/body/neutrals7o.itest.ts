// Server tests of round 7o (docs/phases/7o.md): z1v-s6b's death on the line d6432ed (29.5 min, "slain by Polar Bear"),
// built on a snowy field in the sky (x X0-8..X0+100, z Z0-12..Z0+12, a snow_block floor, barriers round it, natural
// spawning off and set back after). The death's kit each time: iron boots worn, a shield in the off hand, a stone sword,
// an iron pickaxe, 64 cobblestone and 29 cobbled deepslate, 2 cooked porkchops; health 20, food 16. A family is an adult
// polar bear and its cub (Age -24000) 2 to 3 blocks from it: in vanilla such an adult takes a player within 10 as its
// target (the cub within its box grown 8 across), hits 4 a blow on easy, has 30 health.
//  1. "leg" (the death): mc.gatherFood({meals: 24}) from the field's west end, two families 36 to 42 blocks east, where
//     the call's first leg ends (on the line its last leg ended 6 to 8 blocks from the bears, 7 of them on the ice).
//  2. "walkby": the bot's own mc.goTo to the field's east end, past two families 4 to 6 blocks off its line.
//  3. "attacked" (the death's last 5 s): two families summoned 3 and 5 off the bot standing in the middle, no program.
//  4. "golem" (the other neutral mobs, checked the same way): an iron golem 4 off made angry at the bot (a hit of the
//     bot's by command), no program. On the line no reflex answered it until three blows (4.75 to 12.25 each on easy)
//     and then the answer_hit reflex fought it.
// The file imports nothing of round 7o, so the same file runs on the line (a frozen copy with this file copied in).
// NEUTRALS7O (a comma list of leg, walkby, attacked, golem; default all four), NEUTRALS7O_REPS the reps (default 3),
// NEUTRALS7O_EXPECT=after adds the round's assertions, NEUTRALS7O_FLOOR the floor block (default snow_block; ice too).
// Run with: npx tsx tools/coordinator/lockrun.ts <n> 7o -- npx tsx --test --test-concurrency=1 src/body/neutrals7o.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { lookedOver } from "./gatherFood";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ONLY = (process.env.NEUTRALS7O ?? "leg,walkby,attacked,golem").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.NEUTRALS7O_REPS ?? 3);
const expectAfter = (process.env.NEUTRALS7O_EXPECT ?? "").trim() === "after";
const FLOOR = (process.env.NEUTRALS7O_FLOOR ?? "snow_block").trim();

const X0 = 13800;
const Y = 200;
const Z0 = 13800;
const FIELD = { lo: { x: X0 - 9, y: Y - 2, z: Z0 - 13 }, hi: { x: X0 + 101, y: Y + 14, z: Z0 + 13 } };
const inField = `x=${FIELD.lo.x},y=${FIELD.lo.y},z=${FIELD.lo.z},dx=${FIELD.hi.x - FIELD.lo.x},dy=30,dz=${FIELD.hi.z - FIELD.lo.z}`;

/** Each fill tried again while the forceloaded chunks are still on their way ("not loaded"). */
async function fill(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, block: string): Promise<void> {
  let r = "";
  for (let attempt = 0; attempt < 50; attempt++) {
    r = await h.run(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(r)) return;
    await sleep(200);
  }
  throw new Error(`the field: fill of ${block} answered "${r}"`);
}

/** The field: barriers face by face (a fill takes at most 32,768 cells), air inside, the floor, light blocks over it. */
async function buildField(): Promise<void> {
  await h.run(`forceload add ${FIELD.lo.x} ${FIELD.lo.z} ${FIELD.hi.x} ${FIELD.hi.z}`);
  const { lo, hi } = FIELD;
  const faces: Array<[{ x: number; y: number; z: number }, { x: number; y: number; z: number }]> = [
    [lo, { x: hi.x, y: lo.y, z: hi.z }],
    [{ x: lo.x, y: hi.y, z: lo.z }, hi],
    [lo, { x: lo.x, y: hi.y, z: hi.z }],
    [{ x: hi.x, y: lo.y, z: lo.z }, hi],
    [lo, { x: hi.x, y: hi.y, z: lo.z }],
    [{ x: lo.x, y: lo.y, z: hi.z }, hi]
  ];
  for (const [a, b] of faces) await fill(a, b, "barrier");
  for (let x = lo.x + 1; x < hi.x; x += 40) {
    const x2 = Math.min(hi.x - 1, x + 39);
    await fill({ x, y: Y, z: lo.z + 1 }, { x: x2, y: hi.y - 1, z: hi.z - 1 }, "air");
    await fill({ x, y: Y - 1, z: lo.z + 1 }, { x: x2, y: Y - 1, z: hi.z - 1 }, FLOOR);
  }
  for (let x = lo.x + 4; x < hi.x; x += 10) for (const z of [Z0 - 7, Z0, Z0 + 7]) await h.run(`setblock ${x} ${Y + 6} ${z} minecraft:light[level=15]`);
}

before(async () => {
  arena = await openArena("Neutrals7oBot");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await buildField();
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await h.run(`kill @e[type=!minecraft:player,${inField}]`).catch(() => undefined);
  await h.run(`forceload remove ${FIELD.lo.x} ${FIELD.lo.z} ${FIELD.hi.x} ${FIELD.hi.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  setPerception(arena.bot, VANILLA);
});

const rel = (p: { x: number; y: number; z: number }): string => `(${(p.x - X0).toFixed(1)},${(p.y - Y).toFixed(1)},${(p.z - Z0).toFixed(1)})`;
const bears = (): Entity[] => Object.values(arena.bot.entities).filter((e) => e.name === "polar_bear" && e.position && e.isValid !== false && (e as { health?: number }).health !== 0);
const isCub = (e: Entity): boolean => (e.metadata as unknown[] | undefined)?.[16] === true;

/** The hunger bar down to `food` or a little less (as 7l's vitals). */
async function food(to: number): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => arena.bot.food <= to, `food ${to}`, 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

/** The bot on the field at (dx, dz) facing east, the field empty of mobs and items, then the death's kit. */
async function toField(dx: number, dz: number): Promise<void> {
  await h.run(`kill @e[type=!minecraft:player,${inField}]`);
  await h.run(`tp ${arena.bot.username} ${X0 + dx + 0.5} ${Y} ${Z0 + dz + 0.5} -90 0`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(X0 + dx + 0.5, Y, Z0 + dz + 0.5)) < 0.5 && arena.bot.entity.onGround, "the bot on the field", 10000);
  await eventually(() => arena.bot.blockAt(new Vec3(X0 + 95, Y - 1, Z0))?.name === FLOOR, "the field at the client", 15000);
  await arena.cmd("time set 1000");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of [["stone_sword", 1], ["iron_pickaxe", 1], ["wooden_axe", 1], ["cobblestone", 64], ["cobbled_deepslate", 29], ["cooked_porkchop", 2], ["spruce_log", 7], ["crafting_table", 1], ["furnace", 1], ["coal", 2]] as Array<[string, number]>) await h.give(item, n);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[8]?.name === "iron_boots", "the shield and the boots", 5000);
  await food(16);
  await h.run(`kill @e[type=!minecraft:player,${inField}]`);
  await sleep(300);
  lookedOver(arena.bot, true);
}

/** An adult and its cub: the adult at (dx, dz), the cub at (dx + cx, dz + cz). */
async function family(dx: number, dz: number, cx: number, cz: number): Promise<void> {
  await h.run(`summon minecraft:polar_bear ${X0 + dx + 0.5} ${Y} ${Z0 + dz + 0.5} {PersistenceRequired:1b}`);
  await h.run(`summon minecraft:polar_bear ${X0 + dx + cx + 0.5} ${Y} ${Z0 + dz + cz + 0.5} {PersistenceRequired:1b,Age:-24000}`);
}

interface Rep {
  rep: number;
  died: boolean;
  by: string;
  lowest: number;
  end: number;
  /** The bears' blows on the bot. */
  bearHits: number;
  program: string;
  started: string[];
  lines: string[];
  hurts: string[];
  track: string[];
  /** The nearest the bot came to a cub, and to an adult. */
  nearestCub: number;
  nearestAdult: number;
  left: string;
}

/**
 * The reflexes on, `code` run as the bot's program (none when null), watched for `ms` (and at least `afterMs` past
 * the program's end) or until the bot dies: the reactions started, every hurt (the bears' counted), the health's
 * lowest, the track, the nearest the bot came to a cub and to an adult.
 */
async function watch(rep: number, ms: number, code: string | null, afterMs: number): Promise<Rep> {
  const bot = arena.bot;
  const started: string[] = [];
  const hurts: string[] = [];
  const track: string[] = [];
  const t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${sec()} ${data.name}: ${data.why}`);
  };
  let died = false;
  let by = "";
  const onDeath = (): void => {
    died = true;
  };
  const onChat = (msg: { toString(): string }): void => {
    const s = msg.toString();
    if (s.includes(bot.username) && /slain|blown|died|killed|fell/.test(s)) by = s;
  };
  let bearHits = 0;
  const onHurt = (entity: Entity, source?: Entity): void => {
    if (entity !== bot.entity) return;
    if (source?.name === "polar_bear" || source?.name === "iron_golem") bearHits += 1;
  };
  let lowest = bot.health;
  let last = bot.health;
  const onHealth = (): void => {
    if (bot.health < last - 0.01) hurts.push(`${sec()} ${last.toFixed(1)}->${bot.health.toFixed(1)} ${arena.body.reflexes.reacting ?? "-"}`);
    last = bot.health;
    if (bot.health < lowest) lowest = bot.health;
  };
  let nearestCub = Infinity;
  let nearestAdult = Infinity;
  bot.on("reaction_start" as never, onStart as never);
  bot.on("death", onDeath);
  bot.on("message", onChat as never);
  bot.on("entityHurt" as never, onHurt as never);
  bot.on("health", onHealth);
  const cursor = arena.body.events.cursor();
  let program = "none";
  let programDone = code === null;
  let programEnd = Date.now();
  try {
    arena.body.reflexes.start();
    if (code !== null) {
      void arena.body.runProgram(code, { timeoutMs: ms }).then(
        (r) => {
          program = `${r.status}${r.value !== undefined ? ` ${JSON.stringify(r.value).slice(0, 600)}` : ""}${r.error ? ` ${JSON.stringify(r.error).slice(0, 300)}` : ""} after ${(r.durationMs / 1000).toFixed(1)} s`;
          programDone = true;
          programEnd = Date.now();
        },
        (error: unknown) => {
          program = `threw ${String(error)}`;
          programDone = true;
          programEnd = Date.now();
        }
      );
    }
    let lastTrack = 0;
    // Until the bot dies; with a program, `afterMs` past its end; without one, `ms`.
    for (;;) {
      if (died || Date.now() - t0 > ms + 30000) break;
      if (code === null ? Date.now() - t0 >= ms : programDone && Date.now() - programEnd >= afterMs) break;
      const me = bot.entity.position;
      for (const b of bears()) {
        const d = Math.hypot(b.position.x - me.x, b.position.z - me.z);
        if (isCub(b)) nearestCub = Math.min(nearestCub, d);
        else nearestAdult = Math.min(nearestAdult, d);
      }
      if (Date.now() - lastTrack >= 500 && track.length < 160) {
        lastTrack = Date.now();
        const near = bears()
          .map((e) => `${isCub(e) ? "c" : "B"}${e.id % 1000}@${e.position.distanceTo(me).toFixed(1)}`)
          .join(" ");
        track.push(`${sec()} ${rel(me)} h${bot.health.toFixed(1)} f${bot.food} ${arena.body.reflexes.reacting ?? "-"} [${near}]`);
      }
      await sleep(50);
    }
    if (!programDone) arena.body.interrupt("the watch is over");
    await eventually(() => programDone || died, "the program over", 20000).catch(() => undefined);
    await eventually(() => arena.body.reflexes.reacting === null || died, "the reaction over", 30000).catch(() => undefined);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("message", onChat as never);
    bot.removeListener("entityHurt" as never, onHurt as never);
    bot.removeListener("health", onHealth);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 500)] : []));
  const end = died ? 0 : bot.health;
  const all = bears();
  const left = `${all.filter((e) => !isCub(e)).length} adults, ${all.filter(isCub).length} cubs`;
  if (died) await eventually(() => bot.health > 0, "the respawn", 15000).catch(() => undefined);
  return { rep, died, by, lowest: died ? 0 : lowest, end, bearHits, program, started, lines, hurts, track, nearestCub: Math.round(nearestCub * 10) / 10, nearestAdult: Math.round(nearestAdult * 10) / 10, left };
}

function report(t: { diagnostic(s: string): void }, label: string, r: Rep): void {
  t.diagnostic(`${label} rep ${r.rep}: ${r.died ? `DIED (${r.by})` : `alive at ${r.end.toFixed(1)}`}, lowest ${r.lowest.toFixed(1)}, ${r.bearHits} bear blows, nearest cub ${r.nearestCub}, nearest adult ${r.nearestAdult}, left ${r.left}`);
  t.diagnostic(`${label} rep ${r.rep} program: ${r.program}`);
  t.diagnostic(`${label} rep ${r.rep} started: ${r.started.join(" | ")}`);
  t.diagnostic(`${label} rep ${r.rep} hurts: ${r.hurts.join(" | ")}`);
  t.diagnostic(`${label} rep ${r.rep} lines: ${r.lines.join(" | ")}`);
  t.diagnostic(`${label} rep ${r.rep} track: ${r.track.join("; ")}`);
}

function verdict(t: { diagnostic(s: string): void }, label: string, reps: Rep[], lowestAtLeast: number): void {
  const deaths = reps.filter((r) => r.died).length;
  t.diagnostic(`${label}: deaths ${deaths} of ${reps.length}; lowest ${reps.map((r) => r.lowest.toFixed(1)).join(", ")}; bear blows ${reps.map((r) => r.bearHits).join(", ")}; nearest cub ${reps.map((r) => r.nearestCub).join(", ")}`);
  if (expectAfter) {
    assert.equal(deaths, 0, `no death: ${reps.map((r) => (r.died ? r.by : "alive")).join("; ")}`);
    for (const r of reps) assert.ok(r.lowest >= lowestAtLeast, `rep ${r.rep}: the health stayed at ${lowestAtLeast} or more, lowest ${r.lowest.toFixed(1)} (${r.hurts.join(" | ")})`);
  }
}

async function nextRep(rep: number): Promise<void> {
  if (rep === 1) return;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  setPerception(arena.bot, VANILLA);
}

describe("7o: z1v-s6b, polar bears on a snowy field", () => {
  test(`"leg": mc.gatherFood from the west end, two families 36 to 42 east where its first leg ends (${REPS} reps)`, { skip: !want("leg"), timeout: REPS * 200000 + 60000 }, async (t) => {
    const reps: Rep[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      await nextRep(rep);
      await toField(0, 0);
      // Both adults within 10 of where the leg ends (about 40 east), as the death's two came within 2.4 s of each other.
      await family(38, -3, 2, -2);
      await family(42, 4, -2, 2);
      await eventually(() => bears().length === 4, "the four bears at the client", 8000);
      const r = await watch(rep, 100000, "return await mc.gatherFood({ meals: 24, maxSeconds: 90 });", 20000);
      reps.push(r);
      report(t, "LEG", r);
    }
    verdict(t, "LEG", reps, 14);
  });

  test(`"walkby": the bot's own mc.goTo to the east end, past two families 4 to 6 off its line (${REPS} reps)`, { skip: !want("walkby"), timeout: REPS * 160000 + 60000 }, async (t) => {
    const reps: Rep[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      await nextRep(rep);
      await toField(0, 0);
      await family(30, 4, 2, 2);
      await family(56, -5, 2, -2);
      await eventually(() => bears().length === 4, "the four bears at the client", 8000);
      const r = await watch(rep, 60000, `return await mc.goTo({ x: ${X0 + 92}, y: ${Y}, z: ${Z0} }, { timeoutMs: 55000 });`, 20000);
      reps.push(r);
      report(t, "WALKBY", r);
    }
    verdict(t, "WALKBY", reps, 14);
  });

  test(`"attacked": two families summoned 3 and 5 off the bot standing in the middle, no program (${REPS} reps)`, { skip: !want("attacked"), timeout: REPS * 160000 + 60000 }, async (t) => {
    const reps: Rep[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      await nextRep(rep);
      await toField(50, 0);
      await family(53, 0, 2, 1);
      await family(47, 4, -2, 2);
      await eventually(() => bears().length === 4, "the four bears at the client", 8000);
      const r = await watch(rep, 60000, null, 0);
      reps.push(r);
      report(t, "ATTACKED", r);
    }
    verdict(t, "ATTACKED", reps, 4);
  });

  test(`"golem": an iron golem 4 off made angry at the bot, no program (${REPS} reps)`, { skip: !want("golem"), timeout: REPS * 120000 + 60000 }, async (t) => {
    const reps: Rep[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      await nextRep(rep);
      await toField(50, 0);
      await h.run(`summon minecraft:iron_golem ${X0 + 54.5} ${Y} ${Z0 + 0.5} {PersistenceRequired:1b}`);
      await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "iron_golem"), "the golem at the client", 8000);
      await sleep(500);
      const watching = watch(rep, 40000, null, 0);
      await sleep(300);
      await h.run(`damage @e[type=minecraft:iron_golem,limit=1,sort=nearest,x=${X0 + 54},y=${Y},z=${Z0}] 1 minecraft:player_attack by ${arena.bot.username}`);
      const r = await watching;
      reps.push(r);
      report(t, "GOLEM", r);
      await h.run(`kill @e[type=minecraft:iron_golem,${inField}]`);
    }
    verdict(t, "GOLEM", reps, 8);
  });
});
