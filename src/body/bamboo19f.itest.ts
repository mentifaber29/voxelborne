// Round 19f on the server (docs/phases/19f.md): how the bot walks through bamboo. The owner's word (2026-12-03, translated): "Look
// in a fix round how the bot navigates through bamboo ... also scenarios where he has to go up a slope of bamboo." z19d-s5 (the line
// e8efd24d, server 5) stood from 359 to 367 min in a bamboo thicket on a jungle hillside: gatherFood's leg to (-5964, 10392) "no
// progress for 12 s at (-5971, 66, 10385)", then the model's goTo the same, the feet and the head in bamboo's cells.
// The arms (BAMBOO19F_ARM "line" or "fix", default fix): bamboo.ts bambooKnobs all off (the line) or on; or a comma list of the
// knobs on ("shape", "shape,sight": the knobs one by one). BAMBOO19F_CUT=n: a price of n on each bamboo cell a plan cuts, over the
// plugin's own (about 1.75 with a sword): how far the way between the stalks is.
// The cases (BAMBOO19F names them, a comma list; BAMBOO19F_REPS the reps of each, default 4):
//   probe  12 single stalks on a grass floor in the sky arena, the bot walked into each with the forward key alone (1.5 s, no
//          sprint), from the west along x and from the north along z, its box across the post where the column has it: where it
//          stopped against the post the game has (bamboo.ts stalkBox), and how often the server put it back (a position packet).
//   field  a flat field of bamboo 4 high across the arena wall to wall (17 by 25 cells, BAMBOO19F_DENSITY of them, default half;
//          the same each rep and arm), the bot from its west edge to its east edge: mc.goTo({ x, y, z }, { range: 1, timeoutMs:
//          90000 }), the program's 110 s and the standstill watch.
//   slope  the same on a hillside: the ground up one block every 3 cells (6 up over 21), bamboo 3 high on the steps; the walk from
//          the foot to the top.
//   site   the real place, z19d-s5's thicket (fixtures/sites/19f-z19d-s5-thicket, read offline from server-data-5/world.z19d-s5-cut;
//          its own coordinates, so every stalk's offset is the run's), patched in server 5's own world (the run's world: the same
//          seed) before each rep: the bot where gatherFood's leg stood (-5971, 66, 10384.9), the leg's own walk to (-5964, 10392),
//          range 1.
//   north  the same place, the model's way out north (its smoker 380 north-west): goTo({ x: -5976, z: 10365 }, { range: 3 }).
//   bush   the second place the model stood (fixtures/sites/19f-z19d-s5-bush: a jungle bush, leaves and vines, 3 stalks in 31 by 41):
//          the bot at (-6041.5, 73, 10173.5) on the bush, the model's goTo({ x: -6050, z: 10170 }, { range: 3 }) (the bot's wool
//          block of 367.4 min taken out).
// The kit: z19d-s5's at 361.7 min (full iron, a shield in the off hand, a diamond and an iron sword, an iron pickaxe, 21 dark oak
// logs, 2 free slots), vanilla perception, no reflexes (the sky arena has no mob; the site's are killed, mob spawning off).
// Measured (one MEASURE line a rep): how the program ended, reached (within the range and 1), the seconds, the bamboo's cells
// broken (the world's updates of a bamboo cell to another block while the bot walks: a stalk cut takes its cells over the cut too),
// the bot's digs by block, the server's corrections of the bot's place (position
// packets), the plugin's path resets by reason, the walk's wedged replans. BAMBOO19F_TRACE=1: the plans and the walk's events too.
// Needs a running server (MC_SERVER, under lockrun):
//   BAMBOO19F=probe,field,slope BAMBOO19F_ARM=line npx tsx tools/coordinator/lockrun.ts 5 "19f line" --limit 60 --
//     npx tsx --test --test-concurrency=1 --test-force-exit src/body/bamboo19f.itest.ts
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { bambooKnobs, stalkBox } from "./bamboo";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.BAMBOO19F ?? "probe,field,slope").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.BAMBOO19F_REPS ?? 4);
const ARM = (process.env.BAMBOO19F_ARM ?? "fix").trim().toLowerCase();
const TRACE = process.env.BAMBOO19F_TRACE === "1";
/** The share of the field's cells with a stalk (BAMBOO19F_DENSITY). */
const DENSITY = Number(process.env.BAMBOO19F_DENSITY ?? 0.5);
/** BAMBOO19F_CUT: a price on each bamboo cell a plan cuts, on top of the plugin's (a measure of the way between: 0, none). */
const CUT = Number(process.env.BAMBOO19F_CUT ?? 0);
const TAG = "bamboo19f";

let arena: Arena;
const r2 = (n: number): number => Math.round(n * 100) / 100;

/** The arm's knobs: "line" all off, "fix" all on, else the knobs it names on (a comma list: "shape", "shape,sight"). */
function applyArm(): void {
  const named = ARM.split(",").map((k) => k.trim());
  for (const k of Object.keys(bambooKnobs) as Array<keyof typeof bambooKnobs>) bambooKnobs[k] = ARM === "fix" || named.includes(k);
}

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM}${CUT > 0 ? `-cut${CUT}` : ""}${name === "field" || name === "slope" ? `-d${DENSITY}` : ""} ${name} ${rep} ${JSON.stringify(data)}`);
}

/** A fixed pseudo-random sequence (the same field every rep and arm). */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const STALK = (leaves: "none" | "small" | "large"): string => `minecraft:bamboo[age=0,leaves=${leaves},stage=0]`;

/** A stalk `height` high on the ground whose top is at y `ground` (its first cell over it). */
async function stalk(x: number, ground: number, z: number, height: number): Promise<void> {
  if (height > 2) await arena.cmd(`fill ${x} ${ground + 1} ${z} ${x} ${ground + height - 2} ${z} ${STALK("none")}`);
  if (height > 1) await arena.cmd(`setblock ${x} ${ground + height - 1} ${z} ${STALK("small")}`);
  await arena.cmd(`setblock ${x} ${ground + height} ${z} ${STALK("large")}`);
}

/** z19d-s5's inventory at 361.7 min (2 free slots), worn: iron armour, a shield in the off hand. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "iron_helmet[damage=125]"], ["chest", "iron_chestplate[damage=26]"], ["legs", "iron_leggings[damage=36]"], ["feet", "iron_boots[damage=54]"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["diamond_sword[damage=6]", 1], ["iron_sword[damage=4]", 1], ["iron_pickaxe[damage=6]", 1], ["arrow", 23], ["leaf_litter", 22], ["dark_oak_log", 21], ["glowstone_dust", 16], ["blaze_rod", 7],
    ["feather", 7], ["cooked_mutton", 5], ["cooked_chicken", 4], ["ender_pearl", 4], ["bow", 1], ["bow", 1], ["bow", 1], ["cooked_porkchop", 3], ["gravel", 3], ["iron_ingot", 3], ["string", 3],
    ["brown_wool", 2], ["dark_oak_door", 2], ["mutton", 2], ["shield", 1], ["stick", 2], ["chicken", 1], ["coal", 1], ["dark_oak_boat", 1], ["dark_oak_button", 1], ["egg", 1],
    ["golden_helmet", 1], ["magma_cream", 1], ["rotten_flesh", 1], ["water_bucket", 1], ["white_wool", 1]
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "white_wool"), "the kit on", 10000);
}

/** The bamboo cells in a box as the client has them. */
function stalksIn(lo: Vec3Like, hi: Vec3Like): number {
  let n = 0;
  for (let x = lo.x; x <= hi.x; x++) for (let y = lo.y; y <= hi.y; y++) for (let z = lo.z; z <= hi.z; z++) if (arena.bot.blockAt(new Vec3(x, y, z))?.name === "bamboo") n++;
  return n;
}

type Walk = { status: string; reached: boolean; seconds: number; broken: number; digs: Record<string, number>; corrections: number; resets: Record<string, number>; wedged: number; end: Vec3Like; lines: string[] };

/** The model's kind of program: one goTo, the standstill watch on. The measures round it. */
async function walk(goal: { x: number; y?: number; z: number }, range: number, box: { lo: Vec3Like; hi: Vec3Like }): Promise<Walk> {
  const bot = arena.bot;
  const before = stalksIn(box.lo, box.hi);
  const digs: Record<string, number> = {};
  const resets: Record<string, number> = {};
  const lines: string[] = [];
  let corrections = 0;
  let wedged = 0;
  const t0 = Date.now();
  const ms = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const at = (): string => {
    const p = bot.entity?.position;
    return p ? `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}` : "?";
  };
  const onDig = (b: { name: string; position: Vec3 }): void => {
    digs[b.name] = (digs[b.name] ?? 0) + 1;
    if (TRACE) lines.push(`${ms()} ${at()} [dug] ${b.name} ${b.position}`);
  };
  // The stalks' cells the server took out (a stalk cut takes every cell over it): the world's own updates, not the bot's guess.
  let cut = 0;
  const onUpdate = (old: { name: string; position: Vec3 } | null, now: { name: string } | null): void => {
    if (old?.name !== "bamboo" || now?.name === "bamboo") return;
    cut++;
    if (TRACE) lines.push(`${ms()} ${at()} [bamboo out] ${old.position}`);
  };
  const onReset = (reason: string): void => {
    resets[reason] = (resets[reason] ?? 0) + 1;
    if (TRACE) lines.push(`${ms()} ${at()} [path_reset] ${reason}`);
  };
  const onWedged = (what: string): void => {
    wedged++;
    if (TRACE) lines.push(`${ms()} ${at()} [wedged_replan] ${what}`);
  };
  const client = (bot as unknown as { _client: { on(e: string, f: (p: { x: number; y: number; z: number }) => void): void; removeListener(e: string, f: (p: { x: number; y: number; z: number }) => void): void } })._client;
  const onPosition = (p: { x: number; y: number; z: number }): void => {
    corrections++;
    if (TRACE) lines.push(`${ms()} ${at()} [server position] ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`);
  };
  let lastPlan = "";
  const onPlan = (r: { status?: string; path?: Array<{ x: number; y: number; z: number; toBreak?: Vec3Like[]; toPlace?: Vec3Like[] }> }): void => {
    const path = r?.path ?? [];
    const text = `[plan] ${r?.status} ${path.length} moves, ${path.reduce((n, m) => n + (m.toBreak?.length ?? 0), 0)} to break: ${path.slice(0, 5).map((m) => `${m.x},${m.y},${m.z}${m.toBreak?.length ? ` dig ${m.toBreak.map((b) => `${b.x},${b.y},${b.z}`).join(" ")}` : ""}`).join(" | ")}`;
    if (text !== lastPlan) lines.push(`${ms()} ${at()} ${text}`);
    lastPlan = text;
  };
  bot.on("diggingCompleted" as never, onDig as never);
  bot.on("blockUpdate" as never, onUpdate as never);
  bot.on("path_reset" as never, onReset as never);
  bot.on("wedged_replan" as never, onWedged as never);
  client.on("position", onPosition);
  if (TRACE) bot.on("path_update" as never, onPlan as never);
  let status = "";
  try {
    const target = `{ x: ${goal.x}${goal.y !== undefined ? `, y: ${goal.y}` : ""}, z: ${goal.z} }`;
    const r = await arena.body.runProgram(`const r = await mc.goTo(${target}, { range: ${range}, timeoutMs: 90000 });\nreturn { position: r.position, distance: r.distance };`, { timeoutMs: 110000, standstill: true });
    status = r.status === "ok" ? "ok" : `${r.status}: ${(r.error?.message ?? "").slice(0, 160)}`;
  } catch (error) {
    status = `threw ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    bot.removeListener("diggingCompleted" as never, onDig as never);
    bot.removeListener("blockUpdate" as never, onUpdate as never);
    bot.removeListener("path_reset" as never, onReset as never);
    bot.removeListener("wedged_replan" as never, onWedged as never);
    client.removeListener("position", onPosition);
    bot.removeListener("path_update" as never, onPlan as never);
    stopNavigation(bot);
    bot.clearControlStates();
  }
  const seconds = (Date.now() - t0) / 1000;
  await sleep(600);
  const p = bot.entity.position;
  const reached = Math.hypot(p.x - (goal.x + 0.5), p.z - (goal.z + 0.5)) <= range + 1 && (goal.y === undefined || Math.abs(p.y - goal.y) <= range + 1);
  void before;
  return { status, reached, seconds: Math.round(seconds * 10) / 10, broken: cut, digs, corrections, resets, wedged, end: { x: r2(p.x), y: r2(p.y), z: r2(p.z) }, lines };
}

before(async () => {
  arena = await openArena("BambooBot19f");
  setPerception(arena.bot, VANILLA);
  if (CUT > 0) arena.bot.pathfinder.movements.exclusionAreasStep.push((b: { name?: string }) => (b?.name === "bamboo" ? CUT : 0));
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  for (const s of [THICKET, BUSH]) await unloadSite((c) => arena.cmd(c), s).catch(() => undefined);
  await arena?.cmd("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  setReacting(arena.bot, null);
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  await arena.reset();
  applyArm();
});

/** The arena's floor (its whole 25 by 25) grass: bamboo stands on it. */
async function grassFloor(): Promise<void> {
  const o = arena.origin;
  await arena.cmd(`fill ${o.x - 12} ${o.y - 1} ${o.z - 12} ${o.x + 12} ${o.y - 1} ${o.z + 12} minecraft:grass_block`);
}

test("probe: the bot walked into single stalks, where it stops and whether the server puts it back", { timeout: 1_800_000 }, async (t) => {
  if (!ONLY.includes("probe")) return t.skip("BAMBOO19F does not name probe");
  const bot = arena.bot;
  const o = arena.origin;
  const cells: Vec3Like[] = [];
  for (const dx of [-9, -5, -1, 3, 7, 10]) for (const dz of [-8, 6]) cells.push({ x: o.x + dx, y: o.y, z: o.z + dz });
  for (let rep = 1; rep <= REPS; rep++) {
    await arena.reset();
    await grassFloor();
    for (const c of cells) await stalk(c.x, o.y - 1, c.z, 3);
    await eventually(() => cells.every((c) => bot.blockAt(new Vec3(c.x, c.y, c.z))?.name === "bamboo"), "the stalks at the client", 8000);
    let met = 0;
    let pushedBack = 0;
    let corrections = 0;
    const misses: number[] = [];
    for (const c of cells) {
      const box = stalkBox(c.x, c.z);
      for (const along of ["x", "z"] as const) {
        // From the west along x (facing +x: yaw -90 degrees in the game's command) or from the north along z (facing +z: yaw 0),
        // the box across the post's middle.
        const mid = along === "x" ? c.z + (box[2] + box[5]) / 2 : c.x + (box[0] + box[3]) / 2;
        const start = along === "x" ? { x: c.x - 1.3, z: mid } : { x: mid, z: c.z - 1.3 };
        await arena.cmd(`tp {bot} ${start.x} ${o.y} ${start.z} ${along === "x" ? -90 : 0} 0`);
        await eventually(() => Math.abs(bot.entity.position.x - start.x) < 0.01 && Math.abs(bot.entity.position.z - start.z) < 0.01 && bot.entity.onGround, "at the start", 5000);
        await sleep(300);
        await bot.look(along === "x" ? -Math.PI / 2 : Math.PI, 0, true);
        let n = 0;
        const client = (bot as unknown as { _client: { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void } })._client;
        const count = (): void => {
          n++;
        };
        client.on("position", count);
        bot.setControlState("forward", true);
        await sleep(1500);
        bot.setControlState("forward", false);
        await sleep(700);
        client.removeListener("position", count);
        const face = along === "x" ? c.x + box[0] - 0.3 : c.z + box[2] - 0.3;
        const stop = along === "x" ? bot.entity.position.x : bot.entity.position.z;
        misses.push(r2(stop - face));
        if (Math.abs(stop - face) < 0.02) met++;
        if (n > 0) pushedBack++;
        corrections += n;
      }
    }
    result("probe", rep, { approaches: cells.length * 2, metThePost: met, pushedBack, corrections, stopMinusFace: misses });
  }
});

/** A field (`slope`: on a hillside) of bamboo in the arena; its box for the count; the start and the goal. */
async function field(kind: "field" | "slope"): Promise<{ lo: Vec3Like; hi: Vec3Like; start: Vec3Like; goal: Vec3Like; map: string[] }> {
  const o = arena.origin;
  const ground = (x: number): number => (kind === "slope" ? Math.max(0, Math.min(6, Math.floor((x + 10) / 3))) : 0);
  await grassFloor();
  if (kind === "slope") {
    for (let x = -12; x <= 12; x++) {
      const h = ground(x);
      if (h > 0) {
        await arena.cmd(`fill ${o.x + x} ${o.y} ${o.z - 12} ${o.x + x} ${o.y + h - 1} ${o.z + 12} minecraft:dirt`);
        await arena.cmd(`fill ${o.x + x} ${o.y + h - 1} ${o.z - 12} ${o.x + x} ${o.y + h - 1} ${o.z + 12} minecraft:grass_block`);
      }
    }
  }
  const random = rng(kind === "slope" ? 1919 : 1906);
  const height = kind === "slope" ? 3 : 4;
  const map: string[] = [];
  // Wall to wall (the arena's floor is 25 wide): no way round the field.
  for (let dz = -12; dz <= 12; dz++) {
    let row = "";
    for (let dx = -8; dx <= 8; dx++) {
      const on = random() < DENSITY;
      row += on ? "B" : ".";
      if (on) await stalk(o.x + dx, o.y - 1 + ground(dx), o.z + dz, height);
    }
    map.push(row);
  }
  return {
    lo: { x: o.x - 8, y: o.y, z: o.z - 12 },
    hi: { x: o.x + 8, y: o.y + 6 + height, z: o.z + 12 },
    start: { x: o.x - 10, y: o.y + ground(-10), z: o.z },
    goal: { x: o.x + 10, y: o.y + ground(10), z: o.z },
    map
  };
}

for (const kind of ["field", "slope"] as const) {
  test(`${kind}: across a ${kind === "slope" ? "hillside" : "flat field"} of bamboo, the walk from one edge to the other`, { timeout: 3_600_000 }, async (t) => {
    if (!ONLY.includes(kind)) return t.skip(`BAMBOO19F does not name ${kind}`);
    const bot = arena.bot;
    for (let rep = 1; rep <= REPS; rep++) {
      await arena.reset();
      const f = await field(kind);
      if (rep === 1) console.log(`${TAG} ${kind} (x ${f.lo.x}..${f.hi.x} across, z ${f.lo.z}..${f.hi.z} down):\n${f.map.join("\n")}`);
      await kit();
      await arena.cmd(`tp {bot} ${f.start.x + 0.5} ${f.start.y} ${f.start.z + 0.5} -90 0`);
      await eventually(() => Math.abs(bot.entity.position.x - (f.start.x + 0.5)) < 0.1 && bot.entity.onGround, "at the start", 8000);
      await eventually(() => stalksIn(f.lo, f.hi) > 0, "the field at the client", 8000);
      await sleep(500);
      const w = await walk({ x: f.goal.x, y: f.goal.y, z: f.goal.z }, 1, { lo: f.lo, hi: f.hi });
      result(kind, rep, { status: w.status, reached: w.reached, seconds: w.seconds, broken: w.broken, digs: w.digs, corrections: w.corrections, resets: w.resets, wedged: w.wedged, end: w.end });
      if (TRACE) console.log(w.lines.join("\n"));
    }
  });
}

// ---- the real places ----------------------------------------------------------------------------------------------------------------

/**
 * The thicket as gatherFood's leg met it (361.5 min): the cut world's, with the stalks the trace shows the bot cut afterwards put
 * back. The model's mc.mine at 362.35 took (-5971, 66, 10384) (the stalk at the bot's east side), and its findBlocks at 363.49
 * saw stalks at (-5965, 65, 10387), (-5964, 65 to 68, 10386) and (-5964, 65, 10389) that the cut world has no more (its
 * collect(20) at 364.3 took them). Each from its ground up through the air over it, at most 8 cells, as bamboo grows (its
 * top two with leaves). The other 25 or so cells its three collects took are not known (the trace counts them, it does not
 * name them): the place is thinner than the run's.
 */
const CUT_LATER: Array<[number, number, number]> = [[-5971, 66, 10384], [-5965, 65, 10387], [-5964, 65, 10386], [-5964, 65, 10389]];
const THICKET: SiteFixture = (() => {
  const f = readSite("19f-z19d-s5-thicket");
  const palette = [...f.palette];
  const index = (state: string): number => {
    let i = palette.indexOf(state);
    if (i < 0) {
      i = palette.length;
      palette.push(state);
    }
    return i;
  };
  const K = f.kept;
  const W = K.x1 - K.x0 + 1;
  const cells = new Map<string, number[]>();
  for (const [y, z, runs] of f.rows) {
    const row: number[] = new Array(W);
    for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) row[dx + k] = i;
    cells.set(`${y},${z}`, row);
  }
  const air = index("minecraft:air");
  for (const [x, y0, z] of CUT_LATER) {
    let top = y0;
    while (top < y0 + 7 && cells.get(`${top + 1},${z}`)?.[x - K.x0] === air) top++;
    for (let y = y0; y <= top; y++) cells.get(`${y},${z}`)![x - K.x0] = index(STALK(y === top ? "large" : y === top - 1 ? "small" : "none"));
  }
  const rows: SiteFixture["rows"] = f.rows.map(([y, z]) => {
    const row = cells.get(`${y},${z}`)!;
    const runs: Array<[number, number, number]> = [];
    for (let dx = 0; dx < W; dx++) {
      const last = runs[runs.length - 1];
      if (last && last[2] === row[dx] && last[0] + last[1] === dx) last[1]++;
      else runs.push([dx, 1, row[dx]]);
    }
    return [y, z, runs];
  });
  return { ...f, palette, rows };
})();
/** The bush as the model met it at 366.9 min: the white wool it placed at 367.4 (-6043, 72, 10173) taken out. */
const BUSH: SiteFixture = (() => {
  const f = readSite("19f-z19d-s5-bush");
  const palette = [...f.palette];
  let air = palette.indexOf("minecraft:air");
  if (air < 0) {
    air = palette.length;
    palette.push("minecraft:air");
  }
  const wool = palette.indexOf("minecraft:white_wool");
  const rows: SiteFixture["rows"] = f.rows.map(([y, z, runs]) => [y, z, runs.map(([dx, length, i]) => [dx, length, i === wool ? air : i] as [number, number, number])]);
  return { ...f, palette, rows };
})();

/** The place put back as the fixture has it, the bot parked on a barrier over it meanwhile; mobs in the box killed. */
async function layPlace(site: SiteFixture, park: Vec3Like, check: Vec3Like): Promise<void> {
  const bot = arena.bot;
  const K = site.kept;
  await arena.cmd(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await arena.cmd(`setblock ${Math.floor(park.x)} ${park.y - 1} ${Math.floor(park.z)} minecraft:barrier`);
  await arena.cmd(`tp {bot} ${park.x} ${park.y} ${park.z}`);
  await eventually(() => Math.abs(bot.entity.position.x - park.x) < 0.2 && Math.abs(bot.entity.position.z - park.z) < 0.2, "at the park", 30000);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite((c) => arena.cmd(c), site, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: ${site.name} patched ${set.join("+")} cells`);
  await arena.cmd(`kill @e[type=!minecraft:player,x=${K.x0 - 8},y=${K.y0 - 8},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 16}]`);
  await eventually(() => bot.blockAt(new Vec3(check.x, check.y, check.z)) !== null, "the place laid", 8000);
}

const SITES = {
  site: { fixture: THICKET, start: { x: -5971.02, y: 66, z: 10384.9 }, goal: { x: -5964, z: 10392 }, range: 1, park: { x: -5969.5, y: 92, z: 10380.5 } },
  north: { fixture: THICKET, start: { x: -5971.02, y: 66, z: 10384.9 }, goal: { x: -5976, z: 10365 }, range: 3, park: { x: -5969.5, y: 92, z: 10380.5 } },
  bush: { fixture: BUSH, start: { x: -6041.5, y: 73, z: 10173.5 }, goal: { x: -6050, z: 10170 }, range: 3, park: { x: -6040.5, y: 90, z: 10178.5 } }
} as const;

for (const name of Object.keys(SITES) as Array<keyof typeof SITES>) {
  test(`${name}: z19d-s5's place, the walk the run ${name === "site" ? "had in gatherFood" : "'s model asked"}`, { timeout: 3_600_000 }, async (t) => {
    if (!ONLY.includes(name)) return t.skip(`BAMBOO19F does not name ${name}`);
    const bot = arena.bot;
    const s = SITES[name];
    const K = s.fixture.kept;
    for (let rep = 1; rep <= REPS; rep++) {
      await arena.reset();
      await kit();
      await layPlace(s.fixture, s.park, s.start);
      // With decimals: a whole number in a command is the cell's middle.
      await arena.cmd(`tp {bot} ${s.start.x.toFixed(3)} ${s.start.y.toFixed(3)} ${s.start.z.toFixed(3)} 180 0`);
      await eventually(() => Math.abs(bot.entity.position.x - s.start.x) < 0.1 && Math.abs(bot.entity.position.z - s.start.z) < 0.1, "at the start", 10000).catch((e: unknown) => {
        throw new Error(`${String(e)}: the bot at ${bot.entity.position} (${bot.blockAt(bot.entity.position)?.name ?? "unloaded"})`);
      });
      await sleep(1500);
      const w = await walk(s.goal, s.range, { lo: { x: K.x0, y: K.y0, z: K.z0 }, hi: { x: K.x1, y: K.y1, z: K.z1 } });
      result(name, rep, { status: w.status, reached: w.reached, seconds: w.seconds, broken: w.broken, digs: w.digs, corrections: w.corrections, resets: w.resets, wedged: w.wedged, end: w.end });
      if (TRACE) console.log(w.lines.join("\n"));
      await arena.cmd(`tp {bot} ${s.park.x} ${s.park.y} ${s.park.z}`);
      await sleep(500);
    }
  });
}
