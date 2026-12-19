// Round 19f2 on the server (docs/phases/19f2.md): how the bot walks through vines. z19d-s5 (the line e8efd24d, server 5) stood in
// a jungle on its way to its smoker: at 366.06 min (-6029.5, 73, 10192.5) the goTo to (-6122, 10004) "no progress for 12 s" with
// a vine column beside it, and at 366.69 min (-6041.5, 73, 10173.5) on a bush, the feet and the head in vines' cells, the goTo to
// (-6050, 10170) "no progress for 12 s" after 3 wedged replans; the model then cut 18 vines in 3 programs (19f's open point 2).
// The arms (VINES19F2_ARM "line" or "fix", default fix): vines.ts vineKnobs all off (the line) or on; or a comma list of the
// knobs on ("jumps", "corners": the knobs one by one).
// The cases (VINES19F2 names them, a comma list; VINES19F2_REPS the reps of each, default 4):
//   bush   the real place (fixtures/sites/19f2-z19d-s5-vines, read offline from server-data-5/world.z19d-s5-cut, laid in place
//          in server 5's world) with the vines the model cut put back (testing/vinePlace19f2 CUT_VINES), the wool of 367.4 out: the bot where it
//          stood at 366.69 (-6041.5, 73, 10173.5), the model's goTo({ x: -6050, z: 10170 }, { range: 3, timeoutMs: 45000 }).
//   edge   the same place: the bot where the first goTo stood at 366.06 (-6029.5, 73, 10192.5), the model's goTo to its smoker
//          ({ x: -6122, z: 10004 }, { range: 4, timeoutMs: 30000 }; the run's 90 s, cut: the way leaves the box): "stuck" or on.
//   walkin the same goTo from where the run's walk passed at 365.95 (-6021.5, 73, 10212.5), inside the box, 21 blocks before the
//          edge's stand: the walk into the jungle as the run made it, from rest there.
//   grove, passage, canopy, overhang, corner  generic, in the sky arena (testing/vinePlace19f2 GENERIC_PLACES, its words there): a
//          jungle floor of trunks in vines with a trench, a leaf wall's opening hung with vines (both walked on the line), a ditch 3
//          wide under a tree's leaves with vines hanging into the jump over it (the bush's jump), a low canopy's tunnel with vines at
//          its mouth walked into (the edge's step) and the same from rest on the step's first cell (the edge's stand); the walk
//          across, range 1, 90 s. vines19f2.test.ts walks the same plans in memory.
// The kit: z19d-s5's at 366.2 min, vanilla perception, no reflexes (the place's mobs killed, mob spawning off).
// Measured (one MEASURE line a rep): how the program ended, reached (within the range and 1) or how far it got, the seconds, the
// vines broken (the world's updates of a vine cell to another block while the bot walks), the bot's digs by block, the server's
// corrections, the plugin's path resets by reason, the walk's wedged replans. VINES19F2_TRACE=1: the plans, the ticks in vines.
// Needs a running server (MC_SERVER, under lockrun):
//   VINES19F2=bush,edge VINES19F2_ARM=line npx tsx tools/coordinator/lockrun.ts 5 "19f2 line" --limit 60 --
//     npx tsx --test --test-concurrency=1 --test-force-exit src/body/vines19f2.itest.ts
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { stopNavigation } from "./nav";
import { vineKnobs } from "./vines";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, siteCells, unloadSite } from "./testing/siteFixture";
import { GENERIC_PLACES, vinePlace, type GenericName } from "./testing/vinePlace19f2";

const ONLY = (process.env.VINES19F2 ?? "bush,edge,walkin,grove,passage,canopy,overhang,corner").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.VINES19F2_REPS ?? 4);
const ARM = (process.env.VINES19F2_ARM ?? "fix").trim().toLowerCase();
const TRACE = process.env.VINES19F2_TRACE === "1";
const TAG = "vines19f2";

let arena: Arena;
const r2 = (n: number): number => Math.round(n * 100) / 100;

/** The arm's knobs: "line" all off, "fix" all on, else the knobs it names on (a comma list: "jumps", "corners"). */
function applyArm(): void {
  const named = ARM.split(",").map((k) => k.trim());
  for (const k of Object.keys(vineKnobs) as Array<keyof typeof vineKnobs>) vineKnobs[k] = ARM === "fix" || named.includes(k);
}

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${rep} ${JSON.stringify(data)}`);
}

/** The place as the run had it at 366 min: the cut world's box, the vines the model cut back, the wool out (testing/vinePlace19f2). */
const PLACE: SiteFixture = vinePlace();

/** z19d-s5's inventory at 366.2 min (0 free slots in the run; here as given), worn: iron armour, a shield in the off hand. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "iron_helmet[damage=125]"], ["chest", "iron_chestplate[damage=26]"], ["legs", "iron_leggings[damage=36]"], ["feet", "iron_boots[damage=54]"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["diamond_sword[damage=6]", 1], ["iron_sword[damage=4]", 1], ["iron_pickaxe[damage=6]", 1], ["bamboo", 64], ["bamboo", 3], ["arrow", 23], ["leaf_litter", 22], ["dark_oak_log", 21],
    ["glowstone_dust", 16], ["blaze_rod", 7], ["feather", 7], ["cooked_mutton", 5], ["ender_pearl", 4], ["bow", 1], ["bow", 1], ["bow", 1], ["cooked_chicken", 3], ["cooked_porkchop", 3],
    ["gravel", 3], ["iron_ingot", 3], ["string", 3], ["brown_wool", 2], ["dark_oak_door", 2], ["mutton", 2], ["shield", 1], ["stick", 2], ["chicken", 1], ["coal", 1], ["dark_oak_boat", 1],
    ["dark_oak_button", 1], ["egg", 1], ["golden_helmet", 1], ["magma_cream", 1], ["rotten_flesh", 1], ["water_bucket", 1], ["white_wool", 1]
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "white_wool"), "the kit on", 10000);
}

type Walk = { status: string; reached: boolean; moved: number; seconds: number; broken: number; digs: Record<string, number>; corrections: number; resets: Record<string, number>; wedged: number; end: Vec3Like; lines: string[] };

/** The model's kind of program: one goTo, the standstill watch on. The measures round it. */
async function walk(goal: { x: number; y?: number; z: number }, range: number, timeoutMs: number, box: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }): Promise<Walk> {
  const bot = arena.bot;
  const digs: Record<string, number> = {};
  const resets: Record<string, number> = {};
  const lines: string[] = [];
  let corrections = 0;
  let wedged = 0;
  const t0 = Date.now();
  const start = bot.entity.position.clone();
  const ms = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const at = (): string => {
    const p = bot.entity?.position;
    return p ? `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}` : "?";
  };
  const onDig = (b: { name: string; position: Vec3 }): void => {
    digs[b.name] = (digs[b.name] ?? 0) + 1;
    if (TRACE) lines.push(`${ms()} ${at()} [dug] ${b.name} ${b.position}`);
  };
  let cut = 0;
  const onUpdate = (old: { name: string; position: Vec3 } | null, now: { name: string } | null): void => {
    if (old?.name !== "vine" || now?.name === "vine") return;
    const K = box;
    const q = old.position;
    if (q.x < K.x0 || q.x > K.x1 || q.y < K.y0 || q.y > K.y1 || q.z < K.z0 || q.z > K.z1) return;
    cut++;
    if (TRACE) lines.push(`${ms()} ${at()} [vine out] ${old.position}`);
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
  const onPlan = (r: { status?: string; path?: Array<{ x: number; y: number; z: number; toBreak?: Vec3Like[]; toPlace?: Vec3Like[]; parkour?: boolean }> }): void => {
    const path = r?.path ?? [];
    const text = `[plan] ${r?.status} ${path.length} moves: ${path.slice(0, 6).map((m) => `${m.x},${m.y},${m.z}${m.parkour ? " parkour" : ""}${m.toBreak?.length ? ` dig ${m.toBreak.map((b) => `${b.x},${b.y},${b.z}`).join(" ")}` : ""}${m.toPlace?.length ? ` place ${m.toPlace.map((b) => `${b.x},${b.y},${b.z}`).join(" ")}` : ""}`).join(" | ")}`;
    if (text !== lastPlan) lines.push(`${ms()} ${at()} ${text}`);
    lastPlan = text;
  };
  // The ticks: the keys, the place, the speed, what the feet are in, a wall met (every change of the keys or of the feet's block, and
  // every 10th tick).
  let tick = 0;
  let lastKeys = "";
  const onTick = (): void => {
    tick++;
    const c = bot.controlState;
    const keys = `${c.forward ? "F" : ""}${c.back ? "B" : ""}${c.jump ? "J" : ""}${c.sprint ? "S" : ""}${c.sneak ? "N" : ""}${c.left ? "L" : ""}${c.right ? "R" : ""}`;
    const feet = bot.blockAt(bot.entity.position.floored())?.name ?? "?";
    const head = bot.blockAt(bot.entity.position.offset(0, 1.6, 0).floored())?.name ?? "?";
    const e = bot.entity as unknown as { isCollidedHorizontally?: boolean; velocity: Vec3 };
    const now = `${keys}|${feet}|${head}`;
    if (now !== lastKeys || tick % 10 === 0) {
      const next = (bot.pathfinder as unknown as { path?: Array<{ x: number; y: number; z: number }> }).path?.[0];
      lines.push(`${ms()} t${tick} ${at()} v ${e.velocity.x.toFixed(3)},${e.velocity.y.toFixed(3)},${e.velocity.z.toFixed(3)} keys ${keys || "-"} feet ${feet} head ${head} ground ${bot.entity.onGround} wall ${e.isCollidedHorizontally === true} yaw ${bot.entity.yaw.toFixed(2)}${next ? ` next ${next.x},${next.y},${next.z}` : ""}`);
    }
    lastKeys = now;
  };
  bot.on("diggingCompleted" as never, onDig as never);
  bot.on("blockUpdate" as never, onUpdate as never);
  bot.on("path_reset" as never, onReset as never);
  bot.on("wedged_replan" as never, onWedged as never);
  client.on("position", onPosition);
  if (TRACE) {
    bot.on("path_update" as never, onPlan as never);
    bot.on("physicsTick", onTick);
  }
  let status = "";
  try {
    const target = `{ x: ${goal.x}${goal.y !== undefined ? `, y: ${goal.y}` : ""}, z: ${goal.z} }`;
    const r = await arena.body.runProgram(`const r = await mc.goTo(${target}, { range: ${range}, timeoutMs: ${timeoutMs} });\nreturn { position: r.position, distance: r.distance };`, {
      timeoutMs: timeoutMs + 15000,
      standstill: true
    });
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
    bot.removeListener("physicsTick", onTick);
    stopNavigation(bot);
    bot.clearControlStates();
  }
  const seconds = (Date.now() - t0) / 1000;
  await sleep(600);
  const p = bot.entity.position;
  const reached = Math.hypot(p.x - (goal.x + 0.5), p.z - (goal.z + 0.5)) <= range + 1 && (goal.y === undefined || Math.abs(p.y - goal.y) <= range + 1);
  return { status, reached, moved: r2(Math.hypot(p.x - start.x, p.z - start.z)), seconds: Math.round(seconds * 10) / 10, broken: cut, digs, corrections, resets, wedged, end: { x: r2(p.x), y: r2(p.y), z: r2(p.z) }, lines };
}

before(async () => {
  arena = await openArena("VinesBot19f2");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite((c) => arena.cmd(c), PLACE).catch(() => undefined);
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

let laid = false;
const PLACE_CELLS = siteCells(PLACE);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const BlockOf = require("prismarine-block")("1.21.11") as { fromString(s: string, biome: number): { stateId: number } };
const stateIds = new Map<string, number>();
const stateIdOf = (state: string): number => {
  let id = stateIds.get(state);
  if (id === undefined) {
    id = BlockOf.fromString(state, 0).stateId;
    stateIds.set(state, id);
  }
  return id;
};
const PARK = { x: -6040.5, y: 92, z: 10185.5 };

/** The place as the run had it: laid whole once a process (every state), then the cells the walks changed put back; mobs killed. */
async function layPlace(check: Vec3Like): Promise<void> {
  const bot = arena.bot;
  const K = PLACE.kept;
  if (!laid) {
    const n = await laySite((c) => arena.cmd(c), PLACE);
    console.log(`${TAG}: ${PLACE.name} laid with ${n} commands`);
    laid = true;
  }
  await arena.cmd(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await arena.cmd(`setblock ${Math.floor(PARK.x)} ${PARK.y - 1} ${Math.floor(PARK.z)} minecraft:barrier`);
  await arena.cmd(`tp {bot} ${PARK.x} ${PARK.y} ${PARK.z}`);
  await eventually(() => Math.abs(bot.entity.position.x - PARK.x) < 0.2 && Math.abs(bot.entity.position.z - PARK.z) < 0.2, "at the park", 30000);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite((c) => arena.cmd(c), PLACE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: ${PLACE.name} patched ${set.join("+")} cells`);
  // A vine hangs from the one over it: set top down, by its state (patchSite compares names and lays bottom up, so a hanging vine
  // set before the one over it lost its face at the next update of a neighbour, and a vine's faces were never compared).
  const vines = PLACE_CELLS.filter((c) => c.state.startsWith("minecraft:vine")).sort((a, b) => b.p.y - a.p.y);
  for (let round = 0; round < 3; round++) {
    let n = 0;
    for (const { p, state } of vines) {
      if (bot.blockAt(p)?.stateId === stateIdOf(state)) continue;
      await arena.cmd(`setblock ${p.x} ${p.y} ${p.z} ${state}`);
      n++;
    }
    if (n === 0) break;
    console.log(`${TAG}: vines set again ${n}`);
    await sleep(1500);
  }
  const off = PLACE_CELLS.filter(({ p, state }) => {
    const b = bot.blockAt(p);
    return !b || (state.startsWith("minecraft:vine") ? b.stateId !== stateIdOf(state) : b.name !== state.replace(/^minecraft:/, "").replace(/\[.*$/, ""));
  });
  if (off.length > 0) console.log(`${TAG}: ${off.length} cells unlike the place: ${off.slice(0, 12).map(({ p, state }) => `${p} ${bot.blockAt(p)?.name}~${state.replace("minecraft:", "")}`).join("; ")}`);
  await arena.cmd(`kill @e[type=!minecraft:player,x=${K.x0 - 8},y=${K.y0 - 8},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 16}]`);
  await eventually(() => bot.blockAt(new Vec3(check.x, check.y, check.z)) !== null, "the place laid", 8000);
}

const SITES = {
  bush: { start: { x: -6041.5, y: 73, z: 10173.5 }, goal: { x: -6050, z: 10170 }, range: 3, timeoutMs: 45000, yaw: 90 },
  edge: { start: { x: -6029.5, y: 73, z: 10192.5 }, goal: { x: -6122, z: 10004 }, range: 4, timeoutMs: 30000, yaw: 90 },
  walkin: { start: { x: -6021.5, y: 73, z: 10212.5 }, goal: { x: -6122, z: 10004 }, range: 4, timeoutMs: 30000, yaw: 135 }
} as const;

for (const name of Object.keys(SITES) as Array<keyof typeof SITES>) {
  test(`${name}: z19d-s5's jungle, the model's goTo from where the run stood`, { timeout: 3_600_000 }, async (t) => {
    if (!ONLY.includes(name)) return t.skip(`VINES19F2 does not name ${name}`);
    const bot = arena.bot;
    const s = SITES[name];
    for (let rep = 1; rep <= REPS; rep++) {
      await arena.reset();
      await kit();
      await layPlace(s.start);
      // With decimals: a whole number in a command is the cell's middle.
      await arena.cmd(`tp {bot} ${s.start.x.toFixed(3)} ${s.start.y.toFixed(3)} ${s.start.z.toFixed(3)} ${s.yaw} 0`);
      await eventually(() => Math.abs(bot.entity.position.x - s.start.x) < 0.1 && Math.abs(bot.entity.position.z - s.start.z) < 0.1, "at the start", 10000).catch((e: unknown) => {
        throw new Error(`${String(e)}: the bot at ${bot.entity.position} (${bot.blockAt(bot.entity.position)?.name ?? "unloaded"})`);
      });
      await sleep(1500);
      const feet = bot.blockAt(bot.entity.position.floored())?.name;
      const head = bot.blockAt(bot.entity.position.offset(0, 1.6, 0).floored())?.name;
      const w = await walk(s.goal, s.range, s.timeoutMs, PLACE.kept);
      result(name, rep, { status: w.status, reached: w.reached, moved: w.moved, seconds: w.seconds, broken: w.broken, digs: w.digs, corrections: w.corrections, resets: w.resets, wedged: w.wedged, end: w.end, feet, head });
      if (TRACE) console.log(w.lines.join("\n"));
      await arena.cmd(`tp {bot} ${PARK.x} ${PARK.y} ${PARK.z}`);
      await sleep(500);
    }
  });
}

// ---- generic places in the sky arena (testing/vinePlace19f2 GENERIC_PLACES) -------------------------------------------------------

/** A generic place laid in the arena after its reset: its boxes in order, each a fill. */
async function layGeneric(name: GenericName): Promise<void> {
  const o = arena.origin;
  for (const [x0, y0, z0, x1, y1, z1, state] of GENERIC_PLACES[name].boxes) {
    const reply = await arena.cmd(`fill ${o.x + x0} ${o.y + y0} ${o.z + z0} ${o.x + x1} ${o.y + y1} ${o.z + z1} ${state}`);
    if (!/^Successfully filled|^No blocks were filled/.test(reply)) throw new Error(`the ${name}: fill answered "${reply}"`);
  }
}

for (const name of Object.keys(GENERIC_PLACES) as GenericName[]) {
  test(`${name}: generic, in the sky arena (GENERIC_PLACES), the walk across`, { timeout: 3_600_000 }, async (t) => {
    if (!ONLY.includes(name)) return t.skip(`VINES19F2 does not name ${name}`);
    const bot = arena.bot;
    const g = GENERIC_PLACES[name];
    const o = arena.origin;
    const box = { x0: o.x - 12, x1: o.x + 12, y0: o.y - 3, y1: o.y + 8, z0: o.z - 12, z1: o.z + 12 };
    try {
      for (let rep = 1; rep <= REPS; rep++) {
        await arena.reset();
        await layGeneric(name);
        await kit();
        const [sx, sy, sz] = g.start;
        await arena.cmd(`tp {bot} ${o.x + sx + 0.5} ${o.y + sy} ${o.z + sz + 0.5} -90 0`);
        await eventually(() => Math.abs(bot.entity.position.x - (o.x + sx + 0.5)) < 0.1 && Math.abs(bot.entity.position.z - (o.z + sz + 0.5)) < 0.1 && bot.entity.onGround, "at the start", 8000);
        const [lx, ly, lz, , , , lastState] = g.boxes[g.boxes.length - 1];
        const lastName = lastState.replace("minecraft:", "").replace(/\[.*$/, "");
        await eventually(() => bot.blockAt(new Vec3(o.x + lx, o.y + ly, o.z + lz))?.name === lastName, "the place at the client", 8000);
        await sleep(500);
        const w = await walk({ x: o.x + g.goal[0], y: o.y + g.goal[1], z: o.z + g.goal[2] }, g.range, 90000, box);
        result(name, rep, { status: w.status, reached: w.reached, seconds: w.seconds, broken: w.broken, digs: w.digs, corrections: w.corrections, resets: w.resets, wedged: w.wedged, end: w.end });
        if (TRACE) console.log(w.lines.join("\n"));
      }
    } finally {
      // The canopy's ditch reaches under the arena's floor: its floor there taken away again (the reset puts the shell back).
      for (const [x0, y0, z0, x1, y1, z1] of g.boxes) {
        if (y0 < -2) await arena.cmd(`fill ${o.x + x0} ${o.y + y0} ${o.z + z0} ${o.x + x1} ${o.y + Math.min(y1, -3)} ${o.z + z1} minecraft:air`).catch(() => undefined);
      }
    }
  });
}
