// Round rcl1 on the server (docs/phases/rcl1.md): mc.gatherFood and a furnace load it must not walk back to. 24d2's drill (its
// open point 13): the model's leaveLoad (7x, letLoadsGo) had marked the rep before's load let go, and each desert rep after the
// first still walked 74 to 231 blocks back to it at its start (reclaimLoad, backToLoad), the whole 150 s of a rep. The owner's
// order of 2026-12-08: "Yes, then fix it". Line (reclaimKnobs.fetchableOnly off) against fix (on), taken in turn rep by rep.
//
// The site: a pasture in the sky as gatherFood.itest's (grass, barriers round it, light blocks over the floor: no monster
// spawns), x X0-9..X0+141, z Z0-13..Z0+13, a place of its own. Each rep, by day, the reflexes on (as in a run), the vanilla
// profile, the book of chunks looked over cleared:
//  1. the kit: a stone sword and pickaxe, 2 furnaces, 4 coal, 6 beef; saturation (no eating);
//  2. mc.gatherFood({ meals: 6 }) cut at 12 s (gatherFood.itest's batch left in its station): the carried furnace set down near
//     X0, the 6 beef in it, the load under way;
//  3. the case (RCL1_CASES, a comma list; all by default):
//     - leave: the program's walk mc.goTo(X0+100, { leaveLoad: true }) (api.ts packFirst: letLoadsGo, as in a run);
//     - near: the same walk to X0+36 (within LEFT_AT, 48: the load is the one under way still when the call begins);
//     - cut: the control, a load not let go: the bot set at X0+100 (tp: a plain walk would take the load first, packFirst);
//     - death: the load marked as cook.ts's death listener marks it (l.death = true), the bot set at X0+100;
//  4. three cows 18 to 24 beyond the bot; mc.gatherFood({ meals: 6, maxSeconds: 90 }).
// One RCL1 line a rep: back (a backToLoad note came), toward (the blocks walked toward the furnace: its distance at the call's
// start less the least before the first kill, or in the call when none), backS (from the backToLoad note to the batch's cooked note after it), kill (s to the
// first cow killed), meals and cooked at the end, stop, s, standing (the furnace still where it was after the call). The sums
// by case and arm at the end (RCL1SUM).
// Run with: RCL1_REPS=4 npm run test:file -- --keep src/body/reclaimRcl1.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import { countInventory, type Vec3Like } from "../core/worldState";
import { cookLoad, forgetCooking, reclaimKnobs } from "./cook";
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

const CASES = ["leave", "near", "cut", "death"] as const;
type Case = (typeof CASES)[number];
const ONLY = (process.env.RCL1_CASES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const TAKEN: Case[] = CASES.filter((c) => ONLY.length === 0 || ONLY.includes(c));
const REPS = Math.max(1, Number(process.env.RCL1_REPS ?? 4));
const ARMS = (process.env.RCL1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s): s is "line" | "fix" => s === "line" || s === "fix");
/** How far the bot goes from the furnace's place (X0) before the call. */
const AWAY: Record<Case, number> = { leave: 100, near: 36, cut: 100, death: 100 };
const SECONDS = Math.max(30, Number(process.env.RCL1_SECONDS ?? 90));
/** RCL1_NOTES=on: the call's trace notes printed as they come (NOTERCL1). */
const NOTES = (process.env.RCL1_NOTES ?? "").trim() === "on";

const r1 = (v: number): number => Math.round(v * 10) / 10;
const say = (data: Record<string, unknown>): void => console.log(`RCL1 ${JSON.stringify(data)}`);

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
  arm: "line" | "fix";
  rep: number;
  back: boolean;
  backAt: number | null;
  toward: number;
  backS: number | null;
  kill: number | null;
  meals: number;
  cooked: number;
  stop: string;
  s: number;
  standing: boolean;
  walk?: string;
  setAside?: boolean;
  error?: string;
}

async function oneRep(c: Case, arm: "line" | "fix", rep: number): Promise<Rep> {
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
  if (c === "leave" || c === "near") {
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
  const notes: Array<{ t: number; data: Record<string, unknown> }> = [];
  const onNote = (data: Record<string, unknown>): void => void notes.push({ t: Date.now(), data });
  const cookNotes: Array<{ t: number; data: Record<string, unknown> }> = [];
  const onCook = (data: Record<string, unknown>): void => void cookNotes.push({ t: Date.now(), data });
  bot.on("gather_food" as never, onNote as never);
  bot.on("cook_watch" as never, onCook as never);
  const startDistance = bot.entity.position.distanceTo(centre);
  let least = startDistance;
  let kill: number | null = null;
  // A kill: the first beef or leather picked up (the 6 beef are all in the furnace; a cow drops 1 to 3 beef). The cows out of
  // the client's tracking range (the line's walk back) are no kill.
  const drops = (): number => {
    const inv = countInventory(bot.inventory.slots);
    return (inv.beef ?? 0) + (inv.leather ?? 0);
  };
  const dropsAtStart = drops();
  const t0 = Date.now();
  const sampler = setInterval(() => {
    if (!bot.entity || kill !== null) return;
    // The blocks walked toward the furnace before the first kill (after it, a leg may pass the furnace looking for more).
    least = Math.min(least, bot.entity.position.distanceTo(centre));
    if (drops() > dropsAtStart) kill = (Date.now() - t0) / 1000;
  }, 200);
  const onNoteSay = (data: Record<string, unknown>): void => {
    if (NOTES) console.log(`NOTERCL1 ${r1((Date.now() - t0) / 1000)} @${bot.entity.position.floored().toArray().join(",")} ${JSON.stringify(data).slice(0, 300)}`);
  };
  const onCookSay = (data: Record<string, unknown>): void => {
    if (NOTES) console.log(`COOKRCL1 ${r1((Date.now() - t0) / 1000)} @${bot.entity.position.floored().toArray().join(",")} ${JSON.stringify(data).slice(0, 300)}`);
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
  const backNote = notes.find((n) => typeof n.data.backToLoad === "object" && n.data.backToLoad !== null);
  const cookedAfter = backNote ? notes.find((n) => n.t >= backNote.t && "cooked" in n.data) : undefined;
  const standing = bot.blockAt(furnace)?.name === "furnace";
  return {
    case: c,
    arm,
    rep,
    back: !!backNote,
    backAt: backNote ? r1((backNote.data.backToLoad as { distance?: number }).distance ?? NaN) : null,
    toward: r1(startDistance - least),
    backS: backNote && cookedAfter ? r1((cookedAfter.t - backNote.t) / 1000) : null,
    kill: kill === null ? null : r1(kill),
    meals: v?.meals ?? countMeals(countInventory(bot.inventory.slots)),
    cooked: v?.cooked ?? 0,
    stop: v?.stoppedBecause ?? `${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 120)}` : ""}`,
    s: r1(seconds),
    standing,
    ...out,
    setAside: cookNotes.some((n) => "setAside" in n.data)
  };
}

before(async () => {
  arena = await openArena("ReclaimRcl1Bot");
  await buildField();
});

after(async () => {
  await stopAll().catch(() => undefined);
  reclaimKnobs.fetchableOnly = true;
  setPerception(arena.bot, OPEN);
  await clearField().catch(() => undefined);
  await h.run(`forceload remove ${FIELD.lo.x} ${FIELD.lo.z} ${FIELD.hi.x} ${FIELD.hi.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

describe("rcl1: mc.gatherFood walks back only to a load the body fetches back", () => {
  const all: Rep[] = [];
  for (const c of TAKEN) {
    test(`${c}: ${REPS} rep(s) an arm, ${ARMS.join(" and ")} in turn`, { timeout: REPS * ARMS.length * (SECONDS + 200) * 1000 }, async () => {
      const reps: Rep[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        for (const arm of ARMS) {
          reclaimKnobs.fetchableOnly = arm === "fix";
          let row: Rep;
          try {
            row = await oneRep(c, arm, rep);
          } catch (error) {
            row = { case: c, arm, rep, back: false, backAt: null, toward: NaN, backS: null, kill: null, meals: NaN, cooked: 0, stop: "", s: 0, standing: false, error: error instanceof Error ? error.message : String(error) };
            await stopAll().catch(() => undefined);
          }
          say(row as unknown as Record<string, unknown>);
          reps.push(row);
          all.push(row);
        }
      }
      reclaimKnobs.fetchableOnly = true;
      for (const arm of ARMS) {
        const rows = reps.filter((r) => r.arm === arm && !r.error);
        const mean = (xs: number[]): number | null => (xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
        say({ sum: c, arm, reps: rows.length, errors: reps.filter((r) => r.arm === arm && r.error).length, back: rows.filter((r) => r.back).length, toward: mean(rows.map((r) => r.toward)), backS: mean(rows.flatMap((r) => (r.backS === null ? [] : [r.backS]))), kill: mean(rows.flatMap((r) => (r.kill === null ? [] : [r.kill]))), meals: mean(rows.map((r) => r.meals)), s: mean(rows.map((r) => r.s)), standing: rows.filter((r) => r.standing).length });
      }
      const fix = reps.filter((r) => r.arm === "fix" && !r.error);
      const line = reps.filter((r) => r.arm === "line" && !r.error);
      if (c === "cut") {
        for (const r of [...fix, ...line]) assert.ok(r.back, `the control: walked back to in both arms (${r.arm} rep ${r.rep})`);
      } else {
        for (const r of fix) assert.ok(!r.back, `the fix: not walked back to (rep ${r.rep}: toward ${r.toward})`);
      }
    });
  }
});
