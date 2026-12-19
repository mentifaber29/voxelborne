// Round rcl2 on the server (docs/phases/rcl2.md): mc.gatherFood's walk back to a furnace load left behind brings its food.
// rcl1's open point 1 (docs/phases/rcl1.md, its drill reclaimRcl1.itest.ts): with the reflexes on, as in every run, a load
// taken up again from beyond LEFT_AT (48) was set aside by the cook watcher within 0.2 s of the call's start (cookWanted: "no
// longer under way"), backToLoad walked the whole way on its own copy and cookAll at the furnace found no load under way: 0 meals
// from the furnace in 16 of 16 reps at 100 blocks, its 6 beef left in it. The owner's 7x (a cook cut short by a flight is not
// left behind unless going back is critical for the bot's life) and 10g ("Cooking waits until it is done and takes everything,
// the furnace included") want the walk to bring it. Line (walkBackKnobs.atStation off) against the fix (on: the load taken up
// again once its station is at hand), in turn rep by rep. The other way measured for the choice, the watcher keeping off the load
// while the walk goes (the arm "hold"), is in commit b8d8b6f6 (walkBackKnobs.way "hold"), with this drill's arm for it.
//
// The site and the rep are rcl1's drill's (a pasture in the sky, grass, barriers round it, light blocks over the floor: no
// monster spawns; x X0-9..X0+141, z Z0-13..Z0+13; by day, the reflexes on, the vanilla profile, the book of chunks cleared):
//  1. the kit: a stone sword and pickaxe, 2 furnaces, 4 coal, 6 beef; saturation (no eating);
//  2. mc.gatherFood({ meals: 6 }) cut at 12 s: the carried furnace set down near X0, the 6 beef in it, the load under way;
//  3. the case (RCL2_CASES, a comma list; all by default):
//     - cut: a load not let go, the bot set at X0+100 (tp: a plain walk would take the load first, packFirst);
//     - cut60: the same at X0+60 (beyond LEFT_AT still);
//     - leave: the program's walk mc.goTo(X0+100, { leaveLoad: true }) (api.ts packFirst: letLoadsGo): never walked back to;
//     - death: the load marked as cook.ts's death listener marks it (l.death = true), the bot set at X0+100: never walked back to;
//  4. three cows 18 to 24 beyond the bot; mc.gatherFood({ meals: 6, maxSeconds: 90 }).
// One RCL2 line a rep: backs (backToLoad notes), toward (blocks walked toward the furnace: its distance at the call's start less
// the least before the first kill, or in the call when none), reachS (the backToLoad note to the bot within 5 of the furnace),
// backS (the backToLoad note to the batch's cooked note after it), fromFurnace (cooked food taken out of that furnace), kill (s
// to the first cow's drop), meals and cooked at the end, stop, s, standing (the furnace still where it was), dug (gone from its
// place and both furnaces carried at the batch's cooked note after the walk). The sums by case and arm at the end (RCL2SUM).
// Run with: RCL2_REPS=4 npm run test:file -- --keep src/body/reclaimRcl2.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import { countInventory, type Vec3Like } from "../core/worldState";
import { cookLoad, forgetCooking, walkBackKnobs } from "./cook";
import { lookedOver, type GatherFoodResult } from "./gatherFood";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);

const X0 = 17400;
const Y = 200;
const Z0 = 17400;
const FIELD = { lo: { x: X0 - 9, y: Y - 2, z: Z0 - 13 }, hi: { x: X0 + 141, y: Y + 14, z: Z0 + 13 } };
const inField = `x=${FIELD.lo.x},y=${FIELD.lo.y},z=${FIELD.lo.z},dx=${FIELD.hi.x - FIELD.lo.x},dy=30,dz=${FIELD.hi.z - FIELD.lo.z}`;

const CASES = ["cut", "cut60", "leave", "death"] as const;
type Case = (typeof CASES)[number];
type Arm = "line" | "fix";
/** The knob as the process set it (WALK_BACK_RCL2), put back after each case. */
const AT_STATION = walkBackKnobs.atStation;
const ONLY = (process.env.RCL2_CASES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const TAKEN: Case[] = CASES.filter((c) => ONLY.length === 0 || ONLY.includes(c));
const REPS = Math.max(1, Number(process.env.RCL2_REPS ?? 4));
const ARMS = (process.env.RCL2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s): s is Arm => s === "line" || s === "fix");
/** How far the bot goes from the furnace's place (X0) before the call. */
const AWAY: Record<Case, number> = { cut: 100, cut60: 60, leave: 100, death: 100 };
const SECONDS = Math.max(30, Number(process.env.RCL2_SECONDS ?? 90));
/** RCL2_NOTES=on: the call's trace notes printed as they come (NOTERCL2, COOKRCL2). */
const NOTES = (process.env.RCL2_NOTES ?? "").trim() === "on";

const r1 = (v: number): number => Math.round(v * 10) / 10;
const say = (data: Record<string, unknown>): void => console.log(`RCL2 ${JSON.stringify(data)}`);

/** Each fill tried again while the forceloaded chunks are still on their way ("not loaded"). */
async function fill(a: Vec3Like, b: Vec3Like, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 50; attempt++) {
    reply = await h.run(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(200);
  }
  throw new Error(`the field: fill of ${block} answered "${reply}"`);
}

async function buildField(): Promise<void> {
  const { lo, hi } = FIELD;
  await h.run(`forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
  const faces: Array<[Vec3Like, Vec3Like]> = [
    [lo, { x: hi.x, y: lo.y, z: hi.z }],
    [{ x: lo.x, y: hi.y, z: lo.z }, hi],
    [lo, { x: lo.x, y: hi.y, z: hi.z }],
    [{ x: hi.x, y: lo.y, z: lo.z }, hi],
    [lo, { x: hi.x, y: hi.y, z: lo.z }],
    [{ x: lo.x, y: lo.y, z: hi.z }, hi]
  ];
  for (const [a, b] of faces) await fill(a, b, "barrier");
  await clearField();
  for (let x = lo.x + 4; x < hi.x; x += 10) for (const z of [Z0 - 7, Z0, Z0 + 7]) await h.run(`setblock ${x} ${Y + 5} ${z} minecraft:light[level=15]`);
}

/** The floor grass again and the air over it cleared (a rep's furnaces, tables, steps gone), up to the light blocks. */
async function clearField(): Promise<void> {
  const { lo, hi } = FIELD;
  for (let x = lo.x + 1; x < hi.x; x += 40) {
    const x2 = Math.min(hi.x - 1, x + 39);
    await fill({ x, y: Y, z: lo.z + 1 }, { x: x2, y: Y + 4, z: hi.z - 1 }, "air");
    await fill({ x, y: Y - 1, z: lo.z + 1 }, { x: x2, y: Y - 1, z: hi.z - 1 }, "grass_block");
  }
}

const HOSTILES = ["skeleton", "stray", "bogged", "zombie", "husk", "zombie_villager", "drowned", "creeper", "spider", "cave_spider", "witch", "enderman", "slime", "phantom"];

async function killAbout(): Promise<void> {
  for (const kind of HOSTILES) await h.run(`execute positioned ${X0 + 66} ${Y} ${Z0} run kill @e[type=minecraft:${kind},distance=..180]`);
  await h.run(`kill @e[type=!minecraft:player,${inField}]`);
  await h.run(`kill @e[type=!minecraft:player,${inField}]`);
}

/** What a rep leaves running: its program stopped, the reflexes off. */
async function stopAll(): Promise<void> {
  arena.body.reflexes.stop();
  if (arena.body.busy) arena.body.interrupt("the rep ended");
  await eventually(() => !arena.body.busy, "the program stopped", 20000).catch(() => undefined);
  await arena.body.reflexes.settled();
  await sleep(300);
}

async function setBot(x: number): Promise<void> {
  await h.run(`tp ${arena.bot.username} ${x + 0.5} ${Y} ${Z0 + 0.5} -90 0`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(x + 0.5, Y, Z0 + 0.5)) < 0.6 && arena.bot.entity.onGround, `the bot at x ${x}`, 10000);
}

/** The rep's start: the field as built, the book forgotten, the kit, the bot at X0 facing east, by day. */
async function repStart(): Promise<void> {
  await stopAll();
  await arena.reset();
  forgetCooking(arena.bot);
  lookedOver(arena.bot, true);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("time set 1000");
  await killAbout();
  await clearField();
  await setBot(X0);
  await eventually(() => arena.bot.blockAt(new Vec3(X0 + 130, Y - 1, Z0))?.name === "grass_block", "the field at the client", 15000);
  for (const [item, n] of [["stone_sword", 1], ["stone_pickaxe", 1], ["furnace", 2], ["coal", 4], ["beef", 6]] as Array<[string, number]>) await h.give(item, n);
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => arena.bot.food >= 20 && arena.bot.health >= 20, "health and food full", 8000).catch(() => undefined);
  await killAbout();
}

interface Rep {
  case: Case;
  arm: Arm;
  rep: number;
  backs: number;
  backAt: number | null;
  toward: number;
  reachS: number | null;
  backS: number | null;
  fromFurnace: number;
  kill: number | null;
  meals: number;
  cooked: number;
  stop: string;
  s: number;
  standing: boolean;
  furnaces: number;
  /** The rep's furnace gone from its place and carried again by the batch's cooked note after the walk back (2 furnaces). */
  dug: boolean;
  walk?: string;
  setAside?: boolean;
  takenUp?: boolean;
  error?: string;
}

async function oneRep(c: Case, arm: Arm, rep: number): Promise<Rep> {
  const bot = arena.bot;
  await repStart();
  arena.body.reflexes.start();
  // 2. the batch left in its station: the first call cut at 12 s.
  const first = await arena.body.runProgram(`return await mc.gatherFood({ meals: 6 });`, { timeoutMs: 12_000 });
  const load = cookLoad(bot);
  assert.ok(load, `a load under way after the cut call (${first.status})`);
  const furnace = new Vec3(load.at.x, load.at.y, load.at.z);
  const centre = furnace.offset(0.5, 0.5, 0.5);
  await eventually(() => !arena.body.busy, "the cut call ended", 20000);
  await arena.body.reflexes.settled();
  // 3. the case.
  const out: Partial<Rep> = {};
  const to = X0 + AWAY[c];
  if (c === "leave") {
    const cursor = arena.body.events.cursor();
    const walk = await arena.body.runProgram(`await mc.goTo({ x: ${to + 0.5}, y: ${Y}, z: ${Z0 + 0.5} }, { leaveLoad: true, range: 1 }); return 1;`, { timeoutMs: 90_000 });
    const said = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name === "cook" ? [e.detail] : []));
    out.walk = `${walk.status}${said.some((d) => /leaveLoad/.test(d)) ? ", let go" : ", NOT let go"}`;
    assert.equal(load.letGo, true, "the walk with leaveLoad let the load go");
  } else {
    if (c === "death") load.death = true;
    await setBot(to);
  }
  await arena.body.reflexes.settled();
  // 4. the cows beyond the bot; the call.
  await h.run(`kill @e[type=minecraft:cow,${inField}]`);
  for (const [dx, dz] of [[18, -3], [21, 0], [24, 3]]) await h.run(`summon minecraft:cow ${to + dx + 0.5} ${Y} ${Z0 + dz + 0.5} {PersistenceRequired:1b}`);
  await eventually(() => Object.values(bot.entities).filter((e) => e.name === "cow").length >= 3, "the cows at the client", 8000);
  // Each note with the furnaces carried then (the batch's cooked note after the walk back: the rep's furnace dug back or not).
  const notes: Array<{ t: number; data: Record<string, unknown>; furnaces: number }> = [];
  const onNote = (data: Record<string, unknown>): void => void notes.push({ t: Date.now(), data, furnaces: countInventory(bot.inventory.slots).furnace ?? 0 });
  const cookNotes: Array<{ t: number; data: Record<string, unknown> }> = [];
  const onCook = (data: Record<string, unknown>): void => void cookNotes.push({ t: Date.now(), data });
  bot.on("gather_food" as never, onNote as never);
  bot.on("cook_watch" as never, onCook as never);
  const startDistance = bot.entity.position.distanceTo(centre);
  let least = startDistance;
  let kill: number | null = null;
  let reachedAt: number | null = null;
  // A kill: the first beef or leather picked up (the 6 beef are all in the furnace and come out cooked; a cow drops 1 to 3 beef).
  const drops = (): number => {
    const inv = countInventory(bot.inventory.slots);
    return (inv.beef ?? 0) + (inv.leather ?? 0);
  };
  const dropsAtStart = drops();
  const t0 = Date.now();
  const sampler = setInterval(() => {
    if (!bot.entity) return;
    const d = bot.entity.position.distanceTo(centre);
    if (reachedAt === null && d <= 5) reachedAt = Date.now();
    if (kill !== null) return;
    // The blocks walked toward the furnace before the first kill (after it, a leg may pass the furnace looking for more).
    least = Math.min(least, d);
    if (drops() > dropsAtStart) kill = (Date.now() - t0) / 1000;
  }, 200);
  const onNoteSay = (data: Record<string, unknown>): void => {
    if (NOTES) console.log(`NOTERCL2 ${r1((Date.now() - t0) / 1000)} @${bot.entity.position.floored().toArray().join(",")} ${JSON.stringify(data).slice(0, 300)}`);
  };
  const onCookSay = (data: Record<string, unknown>): void => {
    if (NOTES) console.log(`COOKRCL2 ${r1((Date.now() - t0) / 1000)} @${bot.entity.position.floored().toArray().join(",")} ${JSON.stringify(data).slice(0, 300)}`);
  };
  bot.on("gather_food" as never, onNoteSay as never);
  bot.on("cook_watch" as never, onCookSay as never);
  let r: Awaited<ReturnType<Arena["body"]["runProgram"]>>;
  try {
    r = await arena.body.runProgram(`return await mc.gatherFood({ meals: 6, maxSeconds: ${SECONDS} });`, { timeoutMs: (SECONDS + 40) * 1000 });
  } finally {
    clearInterval(sampler);
    bot.removeListener("gather_food" as never, onNote as never);
    bot.removeListener("cook_watch" as never, onCook as never);
    bot.removeListener("gather_food" as never, onNoteSay as never);
    bot.removeListener("cook_watch" as never, onCookSay as never);
  }
  const seconds = (Date.now() - t0) / 1000;
  await stopAll();
  const v = r.value as GatherFoodResult | undefined;
  const backNotes = notes.filter((n) => typeof n.data.backToLoad === "object" && n.data.backToLoad !== null);
  const backNote = backNotes[0];
  const cookedAfter = backNote ? notes.find((n) => n.t >= backNote.t && "cooked" in n.data) : undefined;
  // The cooked food taken out of the rep's furnace (cook.ts fetchLoad's note: what came out, where).
  const sameAt = (a: unknown): boolean => {
    const p = a as Vec3Like | undefined;
    return !!p && p.x === furnace.x && p.y === furnace.y && p.z === furnace.z;
  };
  const fromFurnace = cookNotes
    .filter((n) => "fetched" in n.data && sameAt(n.data.at))
    .reduce((sum, n) => sum + Object.entries(n.data.fetched as Record<string, number>).filter(([name]) => name.startsWith("cooked_")).reduce((a, [, k]) => a + k, 0), 0);
  const standing = bot.blockAt(furnace)?.name === "furnace";
  return {
    case: c,
    arm,
    rep,
    backs: backNotes.length,
    backAt: backNote ? r1((backNote.data.backToLoad as { distance?: number }).distance ?? NaN) : null,
    toward: r1(startDistance - least),
    reachS: backNote && reachedAt !== null && reachedAt >= backNote.t ? r1((reachedAt - backNote.t) / 1000) : null,
    backS: backNote && cookedAfter ? r1((cookedAfter.t - backNote.t) / 1000) : null,
    fromFurnace,
    kill: kill === null ? null : r1(kill),
    meals: v?.meals ?? countMeals(countInventory(bot.inventory.slots)),
    cooked: v?.cooked ?? 0,
    stop: v?.stoppedBecause ?? `${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 120)}` : ""}`,
    s: r1(seconds),
    standing,
    furnaces: countInventory(bot.inventory.slots).furnace ?? 0,
    dug: !standing && (cookedAfter?.furnaces ?? 0) >= 2,
    ...out,
    setAside: cookNotes.some((n) => "left" in n.data || "setAside" in n.data),
    takenUp: cookNotes.some((n) => n.data.atStation === true)
  };
}

before(async () => {
  arena = await openArena("ReclaimRcl2Bot");
  await buildField();
});

after(async () => {
  await stopAll().catch(() => undefined);
  walkBackKnobs.atStation = AT_STATION;
  setPerception(arena.bot, OPEN);
  await clearField().catch(() => undefined);
  await h.run(`forceload remove ${FIELD.lo.x} ${FIELD.lo.z} ${FIELD.hi.x} ${FIELD.hi.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

describe("rcl2: mc.gatherFood's walk back to a load left behind brings its food", () => {
  for (const c of TAKEN) {
    test(`${c}: ${REPS} rep(s) an arm, ${ARMS.join(", ")} in turn`, { timeout: REPS * ARMS.length * (SECONDS + 200) * 1000 }, async () => {
      const reps: Rep[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        for (const arm of ARMS) {
          walkBackKnobs.atStation = arm === "fix";
          let row: Rep;
          try {
            row = await oneRep(c, arm, rep);
          } catch (error) {
            row = { case: c, arm, rep, backs: 0, backAt: null, toward: NaN, reachS: null, backS: null, fromFurnace: 0, kill: null, meals: NaN, cooked: 0, stop: "", s: 0, standing: false, furnaces: 0, dug: false, error: error instanceof Error ? error.message : String(error) };
            await stopAll().catch(() => undefined);
          }
          say(row as unknown as Record<string, unknown>);
          reps.push(row);
        }
      }
      walkBackKnobs.atStation = AT_STATION;
      for (const arm of ARMS) {
        const rows = reps.filter((r) => r.arm === arm && !r.error);
        const mean = (xs: number[]): number | null => (xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
        const some = (f: (r: Rep) => number | null): number | null => mean(rows.flatMap((r) => (f(r) === null ? [] : [f(r) as number])));
        console.log(
          `RCL2SUM ${JSON.stringify({ case: c, arm, reps: rows.length, errors: reps.filter((r) => r.arm === arm && r.error).length, back: rows.filter((r) => r.backs > 0).length, backs: rows.reduce((a, r) => a + r.backs, 0), toward: mean(rows.map((r) => r.toward)), reachS: some((r) => r.reachS), backS: some((r) => r.backS), fromFurnace: mean(rows.map((r) => r.fromFurnace)), kill: some((r) => r.kill), meals: mean(rows.map((r) => r.meals)), s: mean(rows.map((r) => r.s)), standing: rows.filter((r) => r.standing).length, dug: rows.filter((r) => r.dug).length })}`
        );
      }
      for (const r of reps) assert.ok(!r.error, `rep ${r.rep} (${r.arm}): ${r.error}`);
      if (c === "cut" || c === "cut60") {
        for (const r of reps) assert.ok(r.backs > 0, `walked back to in every arm (${r.arm} rep ${r.rep})`);
        for (const r of reps.filter((x) => x.arm === "fix")) {
          assert.ok(r.fromFurnace >= 6, `the ${r.arm} arm: the furnace's 6 beef brought back cooked (rep ${r.rep}: ${r.fromFurnace})`);
          assert.ok(r.dug, `the ${r.arm} arm: the furnace dug back (rep ${r.rep}: standing ${r.standing}, ${r.furnaces} carried at the end)`);
        }
      } else {
        for (const r of reps) assert.equal(r.backs, 0, `not walked back to (${r.arm} rep ${r.rep}: toward ${r.toward})`);
      }
    });
  }
});
