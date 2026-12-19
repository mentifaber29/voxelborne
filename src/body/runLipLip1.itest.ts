// Server tests of round lip1 (docs/phases/lip1.md): Toby's death of 2026-12-11 in the owner's own world. The water of its
// portal's cast lay over the obsidian of a lava lake in a cave, its thin end at the lake's lip; the run carried the body to the
// lip and held it there for two and a half minutes (every walk refused), afloat 0.2 over the floor under the cave's roof, its
// middle out over the lake, until a dig's look turned the keys and it went in. The owner's word: in running water it walks, no
// jumping; at the lava's edge it holds shift; and it gets out of such a place by itself, against the run as a rule, else by a
// block set into the lava at the edge. Rebuilt by command at a place of its own.
//
// The open site: a floor of obsidian (its top at y 1) from x 0 east, the lake's lava west of it level with the floor, a roof of
// stone two over the floor (LIP1_ROOF=off: none), a water source on the floor at (7, 1, 0): the server runs its sheet to the
// lip, level 7 at (0, 1, 0). The lane site: the same with walls two high along both sides of the run and behind its source (no
// way against the run), the lake two wide, a shore of stone west of it, and the roof three over the floor.
// Cases (LIP1, a comma list; LIP1_REPS the reps of each, default 1):
//   carried  set into the run two cells up from the lip, no program. Arms line (lavaGuard.ts lipKnobs and runLip.ts
//            runLipKnobs.leave off: measured), guard (lipKnobs on: on the floor at the lip, held by a sneak, never in the lava)
//            and fix (all on: leave_run walks it out to dry floor).
//   walk     carried to the lip first (6 s), then the model's walk, mc.goTo to dry floor beside the sheet. Arms line and guard
//            (measured: never in the lava; with the guard's rules alone the walk got there under the roof, 4 of 4, and not under
//            the open sky, 0 of 3, where its plan from the run's cell sets a block beside the run and jumps onto it) and first
//            (lipKnobs and runLipKnobs.first: out of the run on foot before the plan; it gets there, no block set).
//   dig      Toby's last programs: carried to the lip (6 s), then the roof's column over the lip's cell mined from below, block by
//            block (its second dig was the one in which he went in). Arms line (measured), guard and fix (never in the lava).
//   bank     the lane site with a bank one high in the run's north wall, three cells up it: leave_run walks up the run and steps
//            up onto the bank (out of water one deep a step up is the swim up against the bank and the hop out).
//   build    the lane site with 16 cobblestone: leave_run sets two blocks into the lake at the lip and walks over them to the shore.
//   nobuild  the lane site with no block carried: no way out; held at the lip on the floor, the model told once, the body not
//            taken (a dig or a build of the model's own there is not cut).
// The fix is asserted, the line measured (one MEASURE line a rep). LIP1_TRACE=on prints the body every 4 ticks (its place, the
// intended and the real keys), the walk's plans with what they set and dig, its replans, and the blocks that change at the lip.
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { forgetLavaEscapes, inLavaNow, lavaBeside } from "./lavaEscape";
import { waterPullsIntoLava, type Lookup } from "./lavaFlow";
import { lavaGuardOf, lipKnobs } from "./lavaGuard";
import { runLipKnobs } from "./runLip";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ONLY = (process.env.LIP1 ?? "carried,walk,dig,bank,build,nobuild").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.LIP1_REPS ?? 1);
const ROOF = (process.env.LIP1_ROOF ?? "on").trim().toLowerCase() !== "off";
/** LIP1_TRACE=on: the body every 4 ticks of a watch (place, the intended and the real keys), printed with its measure. */
const TRACE = (process.env.LIP1_TRACE ?? "off").trim().toLowerCase() === "on";
/** The lip's cell is S + (0, 1, 0): the run's last. */
const S = { x: 9120, y: 150, z: 8840 };
let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const W = (dx: number, dy: number, dz: number): Vec3 => new Vec3(S.x + dx, S.y + dy, S.z + dz);
const r2 = (n: number): number => Math.round(n * 100) / 100;

async function fill(lo: [number, number, number], hi: [number, number, number], block: string): Promise<void> {
  const a = W(...lo);
  const b = W(...hi);
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await ow(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

type Site = "open" | "lane" | "bank";
type Arm = "line" | "guard" | "first" | "fix";

/** The box, x -9..16, y -5..6, z -10..10 round S, barriers round it; the floors set in place, the room over them emptied. */
async function buildSite(site: Site): Promise<void> {
  await ow(`forceload add ${S.x - 10} ${S.z - 11} ${S.x + 17} ${S.z + 11}`);
  await fill([-9, -5, -10], [16, 6, 10], "minecraft:barrier outline");
  await fill([-8, 1, -9], [15, 5, 9], "minecraft:air");
  await fill([-8, -4, -9], [15, -1, 9], "minecraft:deepslate");
  await fill([0, 0, -9], [15, 0, 9], "minecraft:obsidian");
  if (site === "open") await fill([-8, 0, -9], [-1, 0, 9], "minecraft:lava");
  else {
    await fill([-8, 0, -9], [-3, 0, 9], "minecraft:stone");
    await fill([-2, 0, -9], [-1, 0, 9], "minecraft:lava");
    await fill([0, 1, -1], [8, 2, -1], "minecraft:stone");
    await fill([0, 1, 1], [8, 2, 1], "minecraft:stone");
    await fill([8, 1, 0], [8, 2, 0], "minecraft:stone");
    // The bank: the north wall one high at (3, 1, -1), its top dry and clear of the lake.
    if (site === "bank") await fill([3, 2, -1], [3, 2, -1], "minecraft:air");
  }
  // The roof, rock up to the box's lid (a cave's: Toby mined up into it).
  if (ROOF) await fill([-8, site === "open" ? 3 : 4, -9], [15, 5, 9], "minecraft:stone");
}

/** The source, set with the bot parked; the run waited for at the lip in the bot's own view of the world. */
async function pour(): Promise<void> {
  const source = W(7, 1, 0);
  await ow(`setblock ${source.x} ${source.y} ${source.z} minecraft:water`);
  try {
    await eventually(() => arena.bot.blockAt(W(0, 1, 0))?.name === "water", "the run at the lip", 15000);
  } catch {
    assert.fail(`the run at the lip: the bot reads ${arena.bot.blockAt(W(0, 1, 0))?.name} there, ${arena.bot.blockAt(W(1, 1, 0))?.name} a cell up, ${arena.bot.blockAt(W(-1, 0, 0))?.name} in the lake beside it`);
  }
  await sleep(1000);
  assert.equal(arena.bot.blockAt(W(-1, 0, 0))?.name, "lava", "the lake at the lip");
}

async function clearSite(): Promise<void> {
  await fill([-9, -5, -10], [16, 6, 10], "minecraft:air").catch(() => undefined);
  await ow(`forceload remove ${S.x - 10} ${S.z - 11} ${S.x + 17} ${S.z + 11}`).catch(() => undefined);
}

const knobsBefore = { lip: { ...lipKnobs }, run: { ...runLipKnobs } };

function setArm(arm: Arm): void {
  const on = arm !== "line";
  lipKnobs.wade = on;
  lipKnobs.sneak = on;
  lipKnobs.held = on;
  runLipKnobs.leave = arm === "fix";
  runLipKnobs.first = arm === "first" || arm === "fix";
  runLipKnobs.build = true;
}

before(async () => {
  arena = await openArena("Lip1TestBot");
});

after(async () => {
  Object.assign(lipKnobs, knobsBefore.lip);
  Object.assign(runLipKnobs, knobsBefore.run);
  arena?.body.reflexes.stop();
  await clearSite().catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Iron and the shield, a pickaxe, a sword, food; `blocks` cobblestone; no bucket (its water lies in the world). */
async function kit(blocks: number): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  for (const [slot, item] of [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) {
    await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [["iron_pickaxe", 1], ["iron_sword", 1], ["cooked_porkchop", 12]];
  if (blocks > 0) items.push(["cobblestone", blocks]);
  for (const [item, count] of items) await cmd(`give {bot} minecraft:${item} ${count}`);
  await eventually(() => items.every(([item, count]) => inventoryCount(arena.bot, item) >= count), "the kit", 8000);
}

/** The bot parked on the dry floor east of the run, the reflexes off, full health and food, no fire. */
async function park(): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  forgetLavaEscapes(arena.bot);
  const p = W(13, 1, 6);
  await ow(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - p.x - 0.5, arena.bot.entity.position.z - p.z - 0.5) < 0.6 && !!arena.bot.blockAt(W(-6, 0, 0)), "the bot at the site", 30000);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => arena.bot.health >= 20 && arena.bot.food >= 20, "full health and food", 8000);
  await eventually(() => !((((arena.bot.entity.metadata as unknown[])?.[0] as number) ?? 0) & 1), "no fire", 16000).catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,x=${S.x - 9},y=${S.y - 5},z=${S.z - 10},dx=26,dy=12,dz=21]`);
}

interface Outcome {
  arm: Arm;
  alive: boolean;
  /** Physics ticks with the box in lava, and the second of the first. */
  lavaTicks: number;
  firstLava: number | null;
  /** Of the watch's last 5 s: the share of ticks off the ground, and with the body's middle out over the lake (west of the lip's edge). */
  offGround: number;
  overLake: number;
  lowest: number;
  reactions: string[];
  lines: string[];
  guard: string[];
  /** A walk's first step out of the run (nav.ts "run_left"). */
  left: string[];
  /** The place at the end, from S. */
  at: { x: number; y: number; z: number };
  program: string | null;
  trace: string[];
}

/**
 * The bot set at `from` with the reflexes on, watched `ms` (or until a death, or `until` says so); `program`: the model's code,
 * begun `programAfter` ms in, the watch then ends 1 s after its end at the latest.
 */
async function watch(arm: Arm, from: Vec3, ms: number, options: { until?: (lines: string[]) => boolean; program?: string; programAfter?: number } = {}): Promise<Outcome> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  let lavaTicks = 0;
  let firstLava: number | null = null;
  const tail: Array<{ t: number; off: boolean; over: boolean }> = [];
  const reactions: string[] = [];
  const guard: string[] = [];
  const left: string[] = [];
  const onLeft = (what: string): void => void left.push(`${sec()} s ${what}`);
  const t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const onHealth = (): void => void (lowest = Math.min(lowest, bot.health));
  const onDeath = (): void => void (died = true);
  const onReaction = (r: { name: string; why?: string }): void => void reactions.push(`${sec()} s ${r.name}`);
  const onGuard = (what: string): void => void (guard.length < 12 && guard.push(`${sec()} s ${what}`));
  const trace: string[] = [];
  let ticks = 0;
  const held = (keys: Record<string, boolean> | undefined): string => (keys ? Object.keys(keys).filter((c) => keys[c]).join("+") || "-" : "?");
  const onTick = (): void => {
    if (inLavaNow(bot)) {
      lavaTicks++;
      firstLava ??= Number(sec());
    }
    if (TRACE && ticks++ % 4 === 0) {
      const e = bot.entity as unknown as { position: Vec3; onGround: boolean; isInWater?: boolean; isCollidedHorizontally?: boolean; yaw: number };
      const g = lavaGuardOf(bot);
      trace.push(`${sec()} (${r2(e.position.x - S.x)}, ${r2(e.position.y - S.y)}, ${r2(e.position.z - S.z)}) ${e.onGround ? "ground" : "air"}${e.isInWater ? " wet" : ""}${e.isCollidedHorizontally ? " coll" : ""} yaw ${Math.round((e.yaw * 180) / Math.PI)} ${held(g?.intended() as never)} -> ${held(g?.real() as never)}${g?.except() ? ` except ${g.except()}` : ""}`);
    }
    tail.push({ t: Date.now(), off: !bot.entity.onGround, over: bot.entity.position.x < S.x });
  };
  bot.on("health", onHealth);
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onReaction as never);
  bot.on("lava_guard" as never, onGuard as never);
  bot.on("run_left" as never, onLeft as never);
  bot.on("physicsTick", onTick);
  // LIP1_TRACE: what the walk planned and did (the plugin's plans with what they place and dig, the walk's own replans, a
  // block that changed at the lip).
  const note = (name: string) => (detail: unknown) => trace.push(`${sec()} ${name}${typeof detail === "string" ? ` ${detail}` : ""}`);
  const notes = ["wedged_replan", "wedge1", "lava_replan", "tower_replan"].map((name) => ({ name, fn: note(name) }));
  type Node = { x: number; y: number; z: number; toPlace?: Array<{ x: number; y: number; z: number; dx: number; dy: number; dz: number; jump?: boolean }>; toBreak?: unknown[] };
  const onPlan = (r: { status?: string; path?: Node[] } | undefined): void => {
    const cell = (n: Node): string => `(${n.x - S.x},${n.y - S.y},${n.z - S.z})${(n.toPlace ?? []).map((b) => ` place(${b.x + b.dx - S.x},${b.y + b.dy - S.y},${b.z + b.dz - S.z}${b.jump ? " jump" : ""})`).join("")}${n.toBreak?.length ? ` dig ${n.toBreak.length}` : ""}`;
    trace.push(`${sec()} plan ${r?.status}: ${(r?.path ?? []).slice(0, 8).map(cell).join(" ")}`);
  };
  const onBlock = (was: { name?: string; position?: Vec3 } | null, now: { name?: string; position: Vec3 } | null): void => {
    const q = now?.position;
    if (q && Math.abs(q.x - S.x) <= 2 && Math.abs(q.z - S.z) <= 2 && q.y - S.y >= 0 && q.y - S.y <= 2 && was?.name !== now?.name) trace.push(`${sec()} block (${q.x - S.x},${q.y - S.y},${q.z - S.z}) ${was?.name} -> ${now?.name}`);
  };
  if (TRACE) {
    for (const n of notes) bot.on(n.name as never, n.fn as never);
    bot.on("path_update" as never, onPlan as never);
    bot.on("blockUpdate", onBlock as never);
  }
  const cursor = arena.body.events.cursor();
  const reflexLines = (): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  let program: string | null = null;
  let programDone: number | null = null;
  try {
    await ow(`tp {bot} ${from.x} ${from.y} ${from.z}`);
    await eventually(() => Math.hypot(bot.entity.position.x - from.x, bot.entity.position.z - from.z) < 1.5, "the bot in the run", 8000);
    arena.body.reflexes.start();
    let started = false;
    while (Date.now() - t0 < ms && !died) {
      if (options.program && !started && Date.now() - t0 >= (options.programAfter ?? 0)) {
        started = true;
        void arena.body
          .runProgram(options.program, { timeoutMs: 60000 })
          .then((r) => (program = `${r.status}${r.error ? ` ${r.error.code}: ${r.error.message}` : ""}`))
          .catch((e: unknown) => (program = `threw ${String(e)}`))
          .finally(() => (programDone = Date.now()));
      }
      if (programDone !== null && Date.now() - programDone > 1000) break;
      if (options.until?.(reflexLines())) break;
      await sleep(100);
    }
  } finally {
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onReaction as never);
    bot.removeListener("lava_guard" as never, onGuard as never);
    bot.removeListener("run_left" as never, onLeft as never);
    bot.removeListener("physicsTick", onTick);
    for (const n of notes) bot.removeListener(n.name as never, n.fn as never);
    bot.removeListener("path_update" as never, onPlan as never);
    bot.removeListener("blockUpdate", onBlock as never);
    arena.body.interrupt("the test's end");
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const end = Date.now();
  const last = tail.filter((s) => end - s.t <= 5000);
  const share = (f: (s: { off: boolean; over: boolean }) => boolean): number => (last.length ? r2(last.filter(f).length / last.length) : 0);
  const p = bot.entity.position;
  return {
    arm,
    alive: !died && bot.health > 0,
    lavaTicks,
    firstLava,
    offGround: share((s) => s.off),
    overLake: share((s) => s.over),
    lowest: died ? 0 : Math.round(lowest * 10) / 10,
    reactions,
    lines: reflexLines(),
    guard,
    left,
    at: { x: r2(p.x - S.x), y: r2(p.y - S.y), z: r2(p.z - S.z) },
    program,
    trace
  };
}

function report(t: TestContext, which: string, r: Outcome, rep: number): void {
  const line = `MEASURE lip1 ${which} ${r.arm} #${rep}: ${r.alive ? "alive" : "DEAD"}, ${r.lavaTicks} ticks in lava${r.firstLava === null ? "" : ` (first at ${r.firstLava} s)`}, lowest health ${r.lowest}; the last 5 s: off the ground ${r.offGround}, over the lake ${r.overLake}; at (${r.at.x}, ${r.at.y}, ${r.at.z})${r.program === null ? "" : `; the program: ${r.program}`}; reactions: ${r.reactions.join(", ") || "none"}`;
  t.diagnostic(line);
  console.log(line);
  t.diagnostic(`  reflexes: ${r.lines.join(" | ") || "none"}`);
  t.diagnostic(`  guard: ${r.guard.join(" / ") || "none"}`);
  if (r.left.length > 0) t.diagnostic(`  the walk's first step: ${r.left.join(" / ")}`);
  for (const line of r.trace) console.log(`  TRACE ${which} ${r.arm} #${rep} ${line}`);
  if (TRACE) {
    // The cells round the lip as the bot reads them now, and the blocks it has left.
    const names: string[] = [];
    for (let y = 2; y >= 0; y--) for (let z = -1; z <= 2; z++) names.push(`y${y} z${z}: ${[-2, -1, 0, 1, 2].map((x) => (arena.bot.blockAt(W(x, y, z))?.name ?? "?").replace("cave_air", "air").slice(0, 5)).join(" ")}`);
    console.log(`  TRACE ${which} ${r.arm} #${rep} cells (x -2..2): ${names.join(" | ")}; cobblestone ${inventoryCount(arena.bot, "cobblestone")}`);
  }
}

async function ready(site: Site, arm: Arm, blocks: number): Promise<void> {
  setArm(arm);
  await buildSite(site);
  await park();
  await kit(blocks);
  await pour();
}

const lookup: Lookup = (p) => arena.bot.blockAt(p);
/** In the run, two cells up from the lip. */
const IN_RUN = (): Vec3 => new Vec3(S.x + 2.5, S.y + 1, S.z + 0.5);
const leaveLine = (r: Outcome): string => r.lines.filter((l) => l.startsWith("leave_run")).join(" | ");

describe("a run of water at a lava lake's lip (lip1)", () => {
  test("carried: the run carries a body nobody steers to the lip: held on the floor by a sneak (guard), and out of the run by itself (fix)", { skip: !ONLY.includes("carried"), timeout: 900_000 }, async (t) => {
    for (const arm of ["line", "guard", "fix"] as const) {
      for (let rep = 1; rep <= REPS; rep++) {
        await ready("open", arm, 16);
        const r = await watch(arm, IN_RUN(), arm === "fix" ? 45000 : 14000, { until: (lines) => arm === "fix" && lines.some((l) => l.startsWith("leave_run")) });
        report(t, "carried", r, rep);
        if (arm === "line") continue;
        assert.ok(r.alive, JSON.stringify(r));
        assert.equal(r.lavaTicks, 0, JSON.stringify(r));
        if (arm === "guard") {
          // At the lip, on the floor (the line: afloat, its middle out over the lake).
          assert.ok(r.offGround <= 0.05, `off the ground ${r.offGround}: ${JSON.stringify(r)}`);
          assert.ok(r.at.x > -0.35 && r.at.x < 1 && Math.abs(r.at.y - 1) < 0.01, JSON.stringify(r.at));
          assert.ok(r.guard.some((g) => /sneak held/.test(g)), JSON.stringify(r.guard));
          assert.ok(!r.reactions.some((x) => x.endsWith("leave_run")), JSON.stringify(r.reactions));
        } else {
          assert.match(leaveLine(r), /^leave_run: standing in water that runs into the lava at \(9119, 150, 8840\), [\d.]+ blocks on: out of the run; out of the water's run to the lava at \(9119, 150, 8840\): on foot against the run to dry ground at /, JSON.stringify(r.lines));
          const p = arena.bot.entity.position;
          const cell = new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
          assert.notEqual(arena.bot.blockAt(cell)?.name, "water", JSON.stringify(r.at));
          assert.equal(waterPullsIntoLava(lookup, p), null);
          assert.equal(lavaBeside(lookup, cell), false, JSON.stringify(r.at));
          assert.ok(arena.bot.entity.onGround && r.at.x >= 0, JSON.stringify(r.at));
        }
      }
    }
  });

  test("walk: from the lip the model's walk to dry floor beside the sheet gets there, out of the run on foot first (first)", { skip: !ONLY.includes("walk"), timeout: 900_000 }, async (t) => {
    const goal = W(4, 1, 6);
    for (const arm of ["line", "guard", "first"] as const) {
      for (let rep = 1; rep <= REPS; rep++) {
        await ready("open", arm, 16);
        assert.notEqual(arena.bot.blockAt(goal)?.name, "water", "the goal is dry");
        const r = await watch(arm, IN_RUN(), 70000, { program: `await mc.goTo({ x: ${goal.x}, y: ${goal.y}, z: ${goal.z} }, { range: 0 });`, programAfter: 6000 });
        report(t, "walk", r, rep);
        // The guard's rules alone: never in the lava; whether the walk gets there is measured (under the open sky its plan from
        // the run's cell sets a block and jumps onto it, which a wading body does not: "the way runs into lava").
        if (arm !== "line") {
          assert.ok(r.alive, JSON.stringify(r));
          assert.equal(r.lavaTicks, 0, JSON.stringify(r));
        }
        if (arm !== "first") continue;
        assert.equal(r.program, "ok", JSON.stringify(r));
        assert.ok(Math.hypot(r.at.x - 4.5, r.at.z - 6.5) <= 0.8, JSON.stringify(r.at));
        assert.equal(r.left.length, 1, JSON.stringify(r.left));
        assert.match(r.left[0], /out of the water's run to the lava at \(\d+, \d+, \d+\): on foot against the run to dry ground at /, r.left[0]);
        assert.equal(inventoryCount(arena.bot, "cobblestone"), 16, "no block set on the way");
      }
    }
  });

  test("dig: at the lip the roof's column over it mined from below, as Toby's last programs did: never in the lava (guard, fix)", { skip: !ONLY.includes("dig"), timeout: 900_000 }, async (t) => {
    const lip = W(0, 1, 0);
    const program = `for (const y of [${S.y + 3}, ${S.y + 4}, ${S.y + 5}]) { const b = mc.blockAt({ x: ${lip.x}, y, z: ${lip.z} }); if (!b || !b.solid) break; const r = await mc.mine({ x: ${lip.x}, y, z: ${lip.z} }); log(y, r.mined.name); } return mc.observe().position;`;
    for (const arm of ["line", "guard", "fix"] as const) {
      for (let rep = 1; rep <= REPS; rep++) {
        await ready("open", arm, 16);
        const r = await watch(arm, IN_RUN(), 70000, { program, programAfter: 6000 });
        report(t, "dig", r, rep);
        if (arm === "line") continue;
        assert.ok(r.alive, JSON.stringify(r));
        assert.equal(r.lavaTicks, 0, JSON.stringify(r));
      }
    }
  });

  test("bank: the only way out a bank one high beside the run: up the run and a step up out of the water", { skip: !ONLY.includes("bank"), timeout: 900_000 }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      await ready("bank", "fix", 16);
      const r = await watch("fix", IN_RUN(), 45000, { until: (lines) => lines.some((l) => l.startsWith("leave_run")) });
      report(t, "bank", r, rep);
      assert.ok(r.alive, JSON.stringify(r));
      assert.equal(r.lavaTicks, 0, JSON.stringify(r));
      assert.match(leaveLine(r), /out of the water's run to the lava at \(9119, 150, 8840\): on foot against the run to dry ground at \(9123, 152, 8839\)/, JSON.stringify(r.lines));
      assert.ok(Math.abs(r.at.x - 3.5) <= 0.4 && Math.abs(r.at.z + 0.5) <= 0.4 && Math.abs(r.at.y - 2) < 0.01, JSON.stringify(r.at));
      assert.equal(inventoryCount(arena.bot, "cobblestone"), 16);
    }
  });

  test("build: no way against the run (walls), blocks carried: two set into the lake at the lip, and over them to the shore", { skip: !ONLY.includes("build"), timeout: 900_000 }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      await ready("lane", "fix", 16);
      const r = await watch("fix", IN_RUN(), 45000, { until: (lines) => lines.some((l) => l.startsWith("leave_run")) });
      report(t, "build", r, rep);
      assert.ok(r.alive, JSON.stringify(r));
      assert.equal(r.lavaTicks, 0, JSON.stringify(r));
      assert.match(leaveLine(r), /out of the water's run to the lava at \(9119, 150, 8840\): 2 cobblestone set into the lava at \(9119, 150, 8840\), \(9118, 150, 8840\) and over them to dry ground at \(9116, 151, 8840\)/, JSON.stringify(r.lines));
      assert.equal(arena.bot.blockAt(W(-1, 0, 0))?.name, "cobblestone");
      assert.equal(arena.bot.blockAt(W(-2, 0, 0))?.name, "cobblestone");
      assert.ok(r.at.x <= -3 && r.at.x >= -4 && Math.abs(r.at.z - 0.5) <= 0.4, JSON.stringify(r.at));
      assert.equal(inventoryCount(arena.bot, "cobblestone"), 14);
    }
  });

  test("nobuild: no way against the run and no block carried: said once, the body not taken, held at the lip on the floor", { skip: !ONLY.includes("nobuild"), timeout: 900_000 }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      await ready("lane", "fix", 0);
      const r = await watch("fix", IN_RUN(), 22000);
      report(t, "nobuild", r, rep);
      assert.ok(r.alive, JSON.stringify(r));
      assert.equal(r.lavaTicks, 0, JSON.stringify(r));
      // Told once in the 22 s (looked for again every few seconds), and no reaction: nothing of the model's would be cut.
      const said = r.lines.filter((l) => l.startsWith("leave_run"));
      assert.equal(said.length, 1, JSON.stringify(r.lines));
      assert.match(said[0], /^leave_run: standing in water that runs into the lava at \(9119, 150, 8840\), [\d.]+ blocks on; no way out of it found within 12 blocks \(on foot through water one deep; no blocks carried to cover the lava with\): held at the edge by a sneak meanwhile\. Dig or build a way out from here \(mc\.mine, mc\.place\), or take the water's source up with a bucket$/);
      assert.deepEqual(r.reactions.filter((x) => x.endsWith("leave_run")), [], JSON.stringify(r.reactions));
      assert.ok(r.offGround <= 0.05 && r.at.x > -0.35 && r.at.x < 1, JSON.stringify(r));
    }
  });
});
