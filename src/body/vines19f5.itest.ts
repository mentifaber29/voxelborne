// Round 19f5 on the server (docs/phases/19f5.md): the way down a ladder. The owner's word (2026-12-05) on 19f4's question
// 126: yes, climb down ladders too, a small round with a ladder shaft as its drill.
// The arms (VINES19F5_ARM "line" or "fix", default fix): vines.ts vineKnobs 19f2's to 19f4's on, this round's (LADDER_KNOBS:
// ladderDown, ladderStep, holdClutch) off (the line: 19f4 as merged) or on; or a comma list of this round's knobs on.
// The cases (VINES19F5 names them, a comma list; VINES19F5_REPS the reps of each, default 4), each in a tall box in the sky
// beside the arena, built anew each rep, the walk the model's kind of program (one goTo, the standstill watch on):
//   shaft12, shaft24  a ladder shaft: a stone mass D deep, a shaft one wide down through it (0, 0..D-1, 0) with a ladder on its
//                     east wall (facing west) from the floor to the surface, a tunnel two high west from its foot (x -8..-1);
//                     the walk from the surface (4.5, D, 0.5) to the tunnel's end (-7, 0, 0), range 1.
//   wall12, wall24    a ladder on a wall in the open (19f4's cliffdown with a ladder for the vines): stone D high east of x 2, the
//                     ladder on its west face (1, 0..D-1, 0) from the floor; the walk from its top (6.5, D, 0.5) to (-8, 0, 0),
//                     range 1.
//   mine              a mine's shaft of stone: an upper tunnel two high (0..8, 16..17, 0) under a ceiling, the shaft one wide at
//                     its west end down 16 (0, 0..15, 0), the ladder on the shaft's west wall (facing east) from the floor up to
//                     the upper tunnel's head (0, 0..17, 0), a lower tunnel south from the shaft's foot (0, 0..1, 1..8); the walk
//                     from the upper tunnel (6.5, 16, 0.5) to the lower one's end (0, 0, 7), range 1.
// The kit: z19d-s5's at 366.2 min (19f4's, vines19f4.itest.ts) with 32 cobblestone, vanilla perception, no reflexes, mob spawning
// off.
// Measured (one MEASURE line a rep): how the program ended, reached, the seconds, the highest and the lowest feet, the ticks
// climbed in a climb cell (a walk down that climbs: the box against a wall in the ladder's cell), the ticks in the ladder, the
// blocks gone down in it with the way under way, the deepest fall out of the climb cells, the lowest health and the hurts, the
// cells the walk changed (placed, dug), the server's corrections, the plugin's path resets, the plans, the plans that went down
// the ladder's column, the holds' words (climb_hold, step_held, edge_hold, lava_guard, and the clutch drop's report clutch_drop).
// VINES19F5_TRACE=1: the plans and ticks.
// Needs a running server (MC_SERVER, under lockrun):
//   VINES19F5_ARM=line npx tsx tools/coordinator/lockrun.ts 11 "19f5 line" --limit 60 --
//     npx tsx --test --test-concurrency=1 --test-force-exit src/body/vines19f5.itest.ts
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { CLIMB_PLANTS, vineKnobs } from "./vines";

const CASES = ["shaft12", "shaft24", "wall12", "wall24", "mine"] as const;
type Case = (typeof CASES)[number];
const ONLY = (process.env.VINES19F5 ?? CASES.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.VINES19F5_REPS ?? 4);
const ARM = (process.env.VINES19F5_ARM ?? "fix").trim().toLowerCase();
const TRACE = process.env.VINES19F5_TRACE === "1";
const TAG = "vines19f5";
/** This round's knobs (vines.ts vineKnobs): off in the line, on in the fix. */
const LADDER_KNOBS: readonly string[] = ["ladderDown", "ladderStep", "holdClutch"];

let arena: Arena;

const r2 = (n: number): number => Math.round(n * 100) / 100;
const CLIMBS: ReadonlySet<string> = new Set([...CLIMB_PLANTS, "ladder"]);
const isClimb = (name: string | undefined): boolean => name !== undefined && CLIMBS.has(name);

/** The arm's knobs: every knob of 19f2 to 19f4 on; this round's off for "line", on for "fix", else the ones it names on. */
function applyArm(): void {
  const named = ARM.split(",").map((k) => k.trim());
  for (const k of Object.keys(vineKnobs) as Array<keyof typeof vineKnobs>) vineKnobs[k] = !LADDER_KNOBS.includes(k) || ARM === "fix" || named.includes(k);
}

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${rep} ${JSON.stringify(data)}`);
}

/** z19d-s5's inventory at 366.2 min (vines19f4.itest.ts kit), worn: iron armour, a shield in the off hand; 32 cobblestone in the leaf litter's slot. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "iron_helmet[damage=125]"], ["chest", "iron_chestplate[damage=26]"], ["legs", "iron_leggings[damage=36]"], ["feet", "iron_boots[damage=54]"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["diamond_sword[damage=6]", 1], ["iron_sword[damage=4]", 1], ["iron_pickaxe[damage=6]", 1], ["bamboo", 64], ["bamboo", 3], ["arrow", 23], ["dark_oak_log", 21],
    ["glowstone_dust", 16], ["blaze_rod", 7], ["feather", 7], ["cooked_mutton", 5], ["ender_pearl", 4], ["bow", 1], ["bow", 1], ["bow", 1], ["cooked_chicken", 3], ["cooked_porkchop", 3],
    ["gravel", 3], ["iron_ingot", 3], ["string", 3], ["brown_wool", 2], ["dark_oak_door", 2], ["mutton", 2], ["shield", 1], ["stick", 2], ["chicken", 1], ["coal", 1], ["dark_oak_boat", 1],
    ["dark_oak_button", 1], ["egg", 1], ["golden_helmet", 1], ["magma_cream", 1], ["rotten_flesh", 1], ["water_bucket", 1], ["white_wool", 1], ["cobblestone", 32]
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "cobblestone"), "the kit on", 10000);
}

type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
type Walk = {
  status: string;
  reached: boolean;
  seconds: number;
  top: number;
  bottom: number;
  climbTicks: number;
  ladderTicks: number;
  descended: number;
  fall: number;
  lowest: number;
  hurts: number;
  placed: Record<string, number>;
  dug: Record<string, number>;
  corrections: number;
  resets: Record<string, number>;
  plans: number;
  plansDown: number;
  holds: Record<string, number>;
  end: Vec3Like;
  lines: string[];
};

/** The model's kind of program: one goTo, the standstill watch on. The measures round it. `column` the ladder's column (x, z). */
async function walk(goal: { x: number; y?: number; z: number }, range: number, box: Box, column: { x: number; z: number }, timeoutMs: number): Promise<Walk> {
  const bot = arena.bot;
  const resets: Record<string, number> = {};
  const placed: Record<string, number> = {};
  const dug: Record<string, number> = {};
  const holds: Record<string, number> = {};
  const lines: string[] = [];
  let corrections = 0;
  const t0 = Date.now();
  const ms = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const at = (): string => {
    const p = bot.entity?.position;
    return p ? `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}` : "?";
  };
  const inBox = (q: Vec3): boolean => q.x >= box.x0 && q.x <= box.x1 && q.y >= box.y0 && q.y <= box.y1 && q.z >= box.z0 && q.z <= box.z1;
  const open = (name: string): boolean => name === "air" || name === "cave_air" || isClimb(name);
  const onUpdate = (old: { name: string; position: Vec3 } | null, now: { name: string } | null): void => {
    if (!old || !now || old.name === now.name || !inBox(old.position)) return;
    if (open(old.name) && !open(now.name)) placed[now.name] = (placed[now.name] ?? 0) + 1;
    else if (!open(old.name) && open(now.name)) dug[old.name] = (dug[old.name] ?? 0) + 1;
    else if (isClimb(old.name) && !isClimb(now.name)) dug[old.name] = (dug[old.name] ?? 0) + 1;
    else return;
    if (TRACE) lines.push(`${ms()} ${at()} [cell] ${old.position} ${old.name} -> ${now.name}`);
  };
  const onReset = (reason: string): void => {
    resets[reason] = (resets[reason] ?? 0) + 1;
    if (TRACE) lines.push(`${ms()} ${at()} [path_reset] ${reason}`);
  };
  const holdWords = ["climb_hold", "step_held", "edge_hold", "lava_guard", "clutch_drop"] as const;
  const onHold = Object.fromEntries(
    holdWords.map((event) => [
      event,
      (what: string): void => {
        holds[event] = (holds[event] ?? 0) + 1;
        if (TRACE) lines.push(`${ms()} ${at()} [${event}] ${what}`);
      }
    ])
  ) as Record<(typeof holdWords)[number], (what: string) => void>;
  const client = (bot as unknown as { _client: { on(e: string, f: (p: { x: number; y: number; z: number }) => void): void; removeListener(e: string, f: (p: { x: number; y: number; z: number }) => void): void } })._client;
  const onPosition = (p: { x: number; y: number; z: number }): void => {
    corrections++;
    if (TRACE) lines.push(`${ms()} ${at()} [server position] ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`);
  };
  let lowest = bot.health;
  let hurts = 0;
  let lastHealth = bot.health;
  const onHealth = (): void => {
    if (bot.health < lastHealth) {
      hurts++;
      if (TRACE) lines.push(`${ms()} ${at()} [hurt] ${lastHealth} -> ${bot.health}`);
    }
    lastHealth = bot.health;
    lowest = Math.min(lowest, bot.health);
  };
  let plans = 0;
  let plansDown = 0;
  let lastPlan = "";
  const onPlan = (r: { status?: string; path?: Array<{ x: number; y: number; z: number; toBreak?: Vec3Like[]; toPlace?: Vec3Like[]; parkour?: boolean }> }): void => {
    const path = r?.path ?? [];
    const text = `[plan] ${r?.status} ${path.length} moves: ${path.slice(0, 40).map((m) => `${Math.round(m.x * 10) / 10},${Math.round(m.y * 10) / 10},${Math.round(m.z * 10) / 10}${m.parkour ? " parkour" : ""}${(m as { clutch?: unknown }).clutch ? " clutch" : ""}${m.toBreak?.length ? ` dig ${m.toBreak.map((b) => `${b.x},${b.y},${b.z}`).join(" ")}` : ""}${m.toPlace?.length ? ` place ${m.toPlace.map((b) => `${b.x},${b.y},${b.z}`).join(" ")}` : ""}`).join(" | ")}`;
    if (text === lastPlan) return;
    lastPlan = text;
    plans++;
    if (path.filter((m) => Math.floor(m.x) === column.x && Math.floor(m.z) === column.z && !m.toBreak?.length && !m.toPlace?.length).length >= 3) plansDown++;
    if (TRACE) lines.push(`${ms()} ${at()} ${text}`);
  };
  let top = bot.entity.position.y;
  let bottom = bot.entity.position.y;
  let climbTicks = 0;
  let ladderTicks = 0;
  let descended = 0;
  let fall = 0;
  let fallFrom: number | null = null;
  let lastY = bot.entity.position.y;
  let tick = 0;
  let lastKeys = "";
  const onTick = (): void => {
    tick++;
    const p = bot.entity.position;
    const c = bot.controlState;
    const feet = bot.blockAt(p.floored())?.name;
    const inClimb = isClimb(feet);
    const steering = (bot.pathfinder as { isMoving?: () => boolean } | undefined)?.isMoving?.() === true;
    if (feet === "ladder") ladderTicks++;
    if (inClimb && !bot.entity.onGround && p.y > lastY + 0.01) climbTicks++;
    if (inClimb && !bot.entity.onGround && p.y < lastY - 0.01 && steering) descended += lastY - p.y;
    if (bot.entity.onGround || inClimb) {
      if (fallFrom !== null) fall = Math.max(fall, fallFrom - p.y);
      fallFrom = null;
    } else if (fallFrom === null) fallFrom = lastY;
    top = Math.max(top, p.y);
    bottom = Math.min(bottom, p.y);
    lastY = p.y;
    if (!TRACE) return;
    const keys = `${c.forward ? "F" : ""}${c.back ? "B" : ""}${c.jump ? "J" : ""}${c.sprint ? "S" : ""}${c.sneak ? "N" : ""}${c.left ? "L" : ""}${c.right ? "R" : ""}`;
    const now = `${keys}|${feet}|${bot.entity.onGround}`;
    if (now !== lastKeys || tick % 10 === 0) {
      const next = (bot.pathfinder as unknown as { path?: Array<{ x: number; y: number; z: number }> }).path?.[0];
      const e = bot.entity as unknown as { velocity: Vec3 };
      lines.push(`${ms()} t${tick} ${at()} v ${e.velocity.x.toFixed(3)},${e.velocity.y.toFixed(3)},${e.velocity.z.toFixed(3)} keys ${keys || "-"} feet ${feet} ground ${bot.entity.onGround} steering ${steering}${next ? ` next ${next.x.toFixed(2)},${next.y.toFixed(2)},${next.z.toFixed(2)}` : ""}`);
    }
    lastKeys = now;
  };
  bot.on("blockUpdate" as never, onUpdate as never);
  bot.on("path_reset" as never, onReset as never);
  for (const event of holdWords) bot.on(event as never, onHold[event] as never);
  bot.on("health", onHealth);
  bot.on("physicsTick", onTick);
  client.on("position", onPosition);
  bot.on("path_update" as never, onPlan as never);
  let status = "";
  try {
    const target = `{ x: ${goal.x}${goal.y !== undefined ? `, y: ${goal.y}` : ""}, z: ${goal.z} }`;
    const r = await arena.body.runProgram(`const r = await mc.goTo(${target}, { range: ${range}, timeoutMs: ${timeoutMs} });\nreturn { position: r.position, distance: r.distance };`, {
      timeoutMs: timeoutMs + 15000,
      standstill: true
    });
    status = r.status === "ok" ? "ok" : `${r.status}: ${(r.error?.message ?? "").slice(0, 200)}`;
  } catch (error) {
    status = `threw ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    stopNavigation(bot);
    bot.clearControlStates();
  }
  const seconds = (Date.now() - t0) / 1000;
  await sleep(1500);
  bot.removeListener("blockUpdate" as never, onUpdate as never);
  bot.removeListener("path_reset" as never, onReset as never);
  for (const event of holdWords) bot.removeListener(event as never, onHold[event] as never);
  bot.removeListener("health", onHealth);
  bot.removeListener("physicsTick", onTick);
  client.removeListener("position", onPosition);
  bot.removeListener("path_update" as never, onPlan as never);
  const p = bot.entity.position;
  const reached = Math.hypot(p.x - (goal.x + 0.5), p.z - (goal.z + 0.5)) <= range + 1 && (goal.y === undefined || Math.abs(p.y - goal.y) <= range + 0.5);
  return {
    status,
    reached,
    seconds: Math.round(seconds * 10) / 10,
    top: r2(top),
    bottom: r2(bottom),
    climbTicks,
    ladderTicks,
    descended: r2(descended),
    fall: r2(fall),
    lowest,
    hurts,
    placed,
    dug,
    corrections,
    resets,
    plans,
    plansDown,
    holds,
    end: { x: r2(p.x), y: r2(p.y), z: r2(p.z) },
    lines
  };
}

before(async () => {
  arena = await openArena("VinesBot19f5");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (towerLaid) await clearTower().catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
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

// ---- a tall box in the sky beside the arena ---------------------------------------------------------------------------------

/** The tall box's origin (the floor's top at y - 1), east of the arena's shell (x 8187..8213) and of 19f4's box (x 8240..8264). */
const TOWER = { x: 8290, y: 160, z: 8200 } as const;
const TOWER_HALF = 12;
const TOWER_HEIGHT = 30;
let towerLaid = false;

async function towerFill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, state: string): Promise<void> {
  const T = TOWER;
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await arena.cmd(`execute in minecraft:overworld run fill ${T.x + x0} ${T.y + y0} ${T.z + z0} ${T.x + x1} ${T.y + y1} ${T.z + z1} ${state}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`the tall box: fill answered "${reply}"`);
}

async function clearTower(): Promise<void> {
  const H = TOWER_HALF;
  const T = TOWER;
  await towerFill(-H - 1, -2, -H - 1, H + 1, TOWER_HEIGHT + 1, H + 1, "minecraft:air");
  await arena.cmd(`execute in minecraft:overworld run forceload remove ${T.x - H - 1} ${T.z - H - 1} ${T.x + H + 1} ${T.z + H + 1}`);
}

const LADDER_W = "minecraft:ladder[facing=west,waterlogged=false]";
const LADDER_E = "minecraft:ladder[facing=east,waterlogged=false]";
type Cells = ReadonlyArray<readonly [number, number, number, number, number, number, string]>;
type Place = { boxes: Cells; start: Vec3Like; yaw: number; goal: Vec3Like; range: number; column: { x: number; z: number }; ladder: readonly [number, number] };

/** The cases' places (relative to the tall box's origin, its floor's top at y -1). */
function placeOf(name: Case): Place {
  const H = TOWER_HALF;
  if (name === "shaft12" || name === "shaft24") {
    const D = name === "shaft12" ? 12 : 24;
    return {
      boxes: [
        [-H, -1, -H, H, D - 1, H, "minecraft:stone"],
        [0, 0, 0, 0, D - 1, 0, LADDER_W],
        [-8, 0, 0, -1, 1, 0, "minecraft:air"]
      ],
      start: { x: 4.5, y: D, z: 0.5 },
      yaw: 90,
      goal: { x: -7, y: 0, z: 0 },
      range: 1,
      column: { x: 0, z: 0 },
      ladder: [0, D - 1]
    };
  }
  if (name === "wall12" || name === "wall24") {
    const D = name === "wall12" ? 12 : 24;
    return {
      boxes: [
        [-H, -1, -H, H, -1, H, "minecraft:stone"],
        [2, 0, -H, H, D - 1, H, "minecraft:stone"],
        [1, 0, 0, 1, D - 1, 0, LADDER_W]
      ],
      start: { x: 6.5, y: D, z: 0.5 },
      yaw: 90,
      goal: { x: -8, y: 0, z: 0 },
      range: 1,
      column: { x: 1, z: 0 },
      ladder: [0, D - 1]
    };
  }
  // mine
  return {
    boxes: [
      [-H, -1, -H, H, 20, H, "minecraft:stone"],
      [0, 16, 0, 8, 17, 0, "minecraft:air"],
      [0, 0, 0, 0, 17, 0, LADDER_E],
      [0, 0, 1, 0, 1, 8, "minecraft:air"]
    ],
    start: { x: 6.5, y: 16, z: 0.5 },
    yaw: 90,
    goal: { x: 0, y: 0, z: 7 },
    range: 1,
    column: { x: 0, z: 0 },
    ladder: [0, 17]
  };
}

/** The tall box built anew: a barrier shell, air in it, then the case's boxes. */
async function layTower(place: Place): Promise<void> {
  const H = TOWER_HALF;
  const T = TOWER;
  if (!towerLaid) await arena.cmd(`execute in minecraft:overworld run forceload add ${T.x - H - 1} ${T.z - H - 1} ${T.x + H + 1} ${T.z + H + 1}`);
  towerLaid = true;
  await towerFill(-H - 1, -2, -H - 1, H + 1, TOWER_HEIGHT + 1, H + 1, "minecraft:barrier outline");
  await towerFill(-H, -1, -H, H, TOWER_HEIGHT, H, "minecraft:air");
  for (const [x0, y0, z0, x1, y1, z1, state] of place.boxes) await towerFill(x0, y0, z0, x1, y1, z1, state);
}

for (const name of CASES) {
  test(`${name}: the way down a ladder (19f5, the owner's 126)`, { timeout: 3_600_000 }, async (t) => {
    if (!ONLY.includes(name)) return t.skip(`VINES19F5 does not name ${name}`);
    const bot = arena.bot;
    const T = TOWER;
    const place = placeOf(name);
    const box = { x0: T.x - TOWER_HALF, x1: T.x + TOWER_HALF, y0: T.y - 1, y1: T.y + TOWER_HEIGHT, z0: T.z - TOWER_HALF, z1: T.z + TOWER_HALF };
    for (let rep = 1; rep <= REPS; rep++) {
      await arena.reset();
      await layTower(place);
      await kit();
      const s = { x: T.x + place.start.x, y: T.y + place.start.y, z: T.z + place.start.z };
      await arena.cmd(`execute in minecraft:overworld run tp {bot} ${s.x} ${s.y} ${s.z} ${place.yaw} 0`);
      await eventually(() => Math.abs(bot.entity.position.x - s.x) < 0.1 && Math.abs(bot.entity.position.z - s.z) < 0.1 && bot.entity.onGround, "at the start", 10000);
      const [l0, l1] = place.ladder;
      const cx = T.x + place.column.x;
      const cz = T.z + place.column.z;
      await eventually(() => bot.blockAt(new Vec3(cx, T.y + l0, cz))?.name === "ladder" && bot.blockAt(new Vec3(cx, T.y + l1, cz))?.name === "ladder", "the ladder at the client", 10000);
      await sleep(500);
      const w = await walk({ x: T.x + place.goal.x, y: T.y + place.goal.y, z: T.z + place.goal.z }, place.range, box, { x: cx, z: cz }, 90000);
      const { lines, ...data } = w;
      result(name, rep, data);
      if (TRACE) console.log(lines.join("\n"));
    }
  });
}
