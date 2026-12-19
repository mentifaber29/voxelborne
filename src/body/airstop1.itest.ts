// Round airstop1 on the server (docs/phases/airstop1.md): the plugin's stop in the air over a deadly drop, measured with the
// knob off (the line, as tobycm12 ran) and on. The run's shaft from the fixture airstop1-01 (01's recording at 4109.0 s) laid
// under the sky arena's floor at the hole (sx, sz) = (origin.x, origin.z - 2): the take-off block one south of it, the shaft
// one wide down to its lava 7 under the floor's top, the landing one up beyond it, the trench west; the bot has fire
// resistance. Each rep the plugin's own walk from the run's place on the ground (0.168 west of the hole's cell, 2.418 south)
// to the block beyond the hole, nav's movements: its parkour jump over the hole from the take-off block, sprinting, as in the
// run. The lava guard's anchor (the last cell's middle the body stood within 0.2 of: its retreat in the air goes there, within
// 2 only) as the run's diagonal sprint left it, more than 2 from the stop (a cell's middle 4 south of the hole first): with an
// anchor nearer the guard's retreat to it carries the line back onto the block (its first push the hundredth the run lacked).
// Then, at the case's tick in the air (`<kind>@<tick>`):
//   stops01  the run's two stops, done in the plugin's place among the tick's listeners (as edgeStop.itest.ts does): the walk
//            ended and its fullStop (at the 4th tick, the arc's top over the hole's middle: the speed taken, nothing to
//            recentre), the next tick a fullStop again and from then the placement's edge walk (moveToEdge: the look away
//            from its target, sneak and back while further than 0.4 from it; the target the run's, (sx + 0.5, y + 1, sz + 1.5)).
//   stops49  the same with a first stop that recentres the body over the hole (5q sets it back over the block) and the
//            second a tick later (run 49's pair).
//   plugin   the real plugin: the goal set before its listener to stand on the take-off block (GoalBlock(sx, y + 1, sz + 1));
//            it plans from the cell its position floors to in the air, and what it does there is its own.
// Measured from the take-off until first down: where, the lowest y, lava, 5q's and the fix's words (and with
// AIRSTOP1_TRACE=1 every tick and the guards' words). Arms (AIRSTOP1_ARMS, "line,fix"), cases (AIRSTOP1_CASES), reps
// (AIRSTOP1_REPS, 2); one ROWAS1 line a rep. Asserted (AIRSTOP1_ASSERT, on): never kicked; the fix never in the lava and never
// under the take-off block's top; the line in the lava where it was in every measured rep (LINE_FALLS).
// Run: npm run test:file -- src/body/airstop1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { airStopKnobs } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { readSite, siteCells } from "./testing/siteFixture";

/** The cases, each with the tick in the air of its (first) stop: `<kind>@<tick>`. */
const CASES = (process.env.AIRSTOP1_CASES ?? "stops01@4,stops01@5,stops49@3,stops49@5,plugin@4,plugin@5").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.AIRSTOP1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((a) => a === "line" || a === "fix");
const REPS = Number(process.env.AIRSTOP1_REPS ?? 2);
const ASSERT = process.env.AIRSTOP1_ASSERT !== "0";

/** The cases whose line came down in the lava in every rep measured (docs/phases/airstop1.md, section 5). */
const LINE_FALLS = new Set(["stops01@4", "stops01@5", "stops49@3", "stops49@5", "plugin@4"]);

let arena: Arena;

before(async () => {
  arena = await openArena("AirStopBot");
});

after(async () => {
  if (arena) {
    const { sx, sz, y } = holeOf(arena);
    // The shaft's box under the arena taken away (below its shell: no reset of the arena reaches it).
    await arena.cmd(`fill ${sx - LAID.across - 1} ${y - LAID.under - 1} ${sz - LAID.north - 1} ${sx + LAID.across + 1} ${y - 3} ${sz + LAID.south + 1} minecraft:air`).catch(() => undefined);
  }
  await arena?.close();
});

/** The hole's cell (north of the arena's middle) and the floor's top (the origin's y: the feet on the floor). */
function holeOf(a: Arena): { sx: number; sz: number; y: number } {
  return { sx: a.origin.x, sz: a.origin.z - 2, y: a.origin.y };
}

/** The run's shaft in the fixture airstop1-01 (its cell and the take-off block's top: the arena's floor top). */
const SHAFT = { x: -30, z: -150, top: 80 };
/** The fixture's cells laid round the hole: within 3 across, the rows 3 north to 2 south, from 8 under the floor's top to 1 over it. */
const LAID = { across: 3, north: 3, south: 2, under: 8, over: 1 };

/** A fixture state as the client names its block. */
const blockName = (state: string): string => state.replace(/^minecraft:/, "").replace(/\[.*$/, "");

/**
 * The fixture's cells round the shaft, moved onto the hole (dy from the floor's top): under the floor's top every cell as the
 * run had it (the shaft one wide down to its lava, the trench west of it, the lava at its foot; the mushrooms as air), over it
 * the solid ones (the landing beyond the shaft). By rows, as runs of one state.
 */
function runRows(): Array<{ dx0: number; dx1: number; dy: number; dz: number; state: string }> {
  const at = new Map<string, string>();
  for (const { p, state } of siteCells(readSite("airstop1-01"))) at.set(`${p.x - SHAFT.x},${p.y - SHAFT.top},${p.z - SHAFT.z}`, state);
  const out: Array<{ dx0: number; dx1: number; dy: number; dz: number; state: string }> = [];
  for (let dy = -LAID.under; dy <= LAID.over; dy++) {
    for (let dz = -LAID.north; dz <= LAID.south; dz++) {
      for (let dx = -LAID.across; dx <= LAID.across; dx++) {
        let state = at.get(`${dx},${dy},${dz}`) ?? "minecraft:air";
        if (blockName(state) === "red_mushroom") state = "minecraft:air";
        if (dy >= 0 && blockName(state) === "air") continue;
        const last = out[out.length - 1];
        if (last && last.dy === dy && last.dz === dz && last.dx1 === dx - 1 && last.state === state) last.dx1 = dx;
        else out.push({ dx0: dx, dx1: dx, dy, dz, state });
      }
    }
  }
  return out;
}

/** The run's shaft and its ground round the hole (after the arena's reset, which rebuilds the floor and the shell). */
async function layHole(a: Arena): Promise<void> {
  const { sx, sz, y } = holeOf(a);
  // A stone box round the laid cells (its lava held in), then the cells: lava last, so that it runs nowhere while laid.
  await a.cmd(`fill ${sx - LAID.across - 1} ${y - LAID.under - 1} ${sz - LAID.north - 1} ${sx + LAID.across + 1} ${y - 2} ${sz + LAID.south + 1} minecraft:stone`);
  const rows = runRows();
  const lava = (r: (typeof rows)[number]): boolean => blockName(r.state) === "lava";
  for (const r of [...rows.filter((r) => !lava(r)), ...rows.filter(lava)]) {
    await a.cmd(`fill ${sx + r.dx0} ${y + r.dy} ${sz + r.dz} ${sx + r.dx1} ${y + r.dy} ${sz + r.dz} ${r.state}`);
  }
  await eventually(
    () =>
      rows.every((r) => {
        for (let dx = r.dx0; dx <= r.dx1; dx++) if (a.bot.blockAt(new Vec3(sx + dx, y + r.dy, sz + r.dz))?.name !== blockName(r.state)) return false;
        return true;
      }),
    "the run's shaft as laid",
    8000
  );
}

type Listener = (...a: unknown[]) => void;

/** The plugin's tick listener with `then` run right after it, in its place among the tick's listeners (edgeStop.itest.ts). */
function afterThePlugin(bot: Arena["bot"], then: () => void): () => void {
  const all = bot.listeners("physicsTick") as Listener[];
  const plugin = all.find((f) => f.name === "monitorMovement");
  assert.ok(plugin, "the pathfinder's physicsTick listener (monitorMovement)");
  const wrapped: Listener = (...a) => {
    plugin!(...a);
    then();
  };
  const swap = (from: Listener, to: Listener): void => {
    const list = bot.listeners("physicsTick") as Listener[];
    bot.removeAllListeners("physicsTick");
    for (const f of list) bot.on("physicsTick", f === from ? to : f);
  };
  swap(plugin!, wrapped);
  return () => swap(wrapped, plugin!);
}

/** mineflayer-pathfinder's fullStop (its index.js). */
function fullStop(bot: Arena["bot"]): void {
  bot.clearControlStates();
  bot.entity.velocity.x = 0;
  bot.entity.velocity.z = 0;
  const cx = Math.floor(bot.entity.position.x) + 0.5;
  const cz = Math.floor(bot.entity.position.z) + 0.5;
  if (Math.abs(bot.entity.position.x - cx) > 0.2) bot.entity.position.x = cx;
  if (Math.abs(bot.entity.position.z - cz) > 0.2) bot.entity.position.z = cz;
}

/** mineflayer-pathfinder's moveToEdge toward `target` (its look's pitch left out: the walk goes by the yaw). */
function edgeWalk(bot: Arena["bot"], target: Vec3): void {
  const d = bot.entity.position.minus(target);
  if (bot.entity.position.distanceTo(target) > 0.4) {
    bot.entity.yaw = Math.atan2(-d.x, -d.z);
    bot.setControlState("sneak", true);
    bot.setControlState("back", true);
  } else bot.setControlState("back", false);
}

type Row = { stopAt: Vec3 | null; down: Vec3 | null; lowest: number; lava: boolean; kept: string[]; kicked: string; ticks: string[] };

async function drill(name: string, on: boolean): Promise<Row> {
  const [kind, at] = name.split("@");
  const first = Number(at ?? 4);
  await arena.reset();
  await layHole(arena);
  const bot = arena.bot;
  const { sx, sz, y } = holeOf(arena);
  await arena.cmd("effect give {bot} minecraft:fire_resistance 120 0 true");
  await arena.cmd("give {bot} minecraft:cobblestone 64");
  await eventually(() => bot.inventory.items().some((i) => i.name === "cobblestone"), "cobblestone carried", 5000);
  // The lava guard's anchor (the last cell's middle the body stood within 0.2 of: its retreat's goal, within 2 only) as the
  // run's diagonal sprint left it, more than 2 from the stop: first at a cell's middle 4 south of the hole, then the start.
  const back = new Vec3(sx + 0.5, y, sz + 4.5);
  await arena.cmd(`tp {bot} ${back.x} ${back.y} ${back.z} 180 0`);
  await eventually(() => bot.entity.position.distanceTo(back) < 0.01 && bot.entity.onGround, "4 south of the hole", 5000);
  await sleep(300);
  // The run-up's start: the run's (its last ticks on the ground before the jump; 0.168 west of the hole's cell, 2.418 south).
  const start = new Vec3(sx - 0.168, y, sz + 2.418);
  await arena.cmd(`tp {bot} ${start.x} ${start.y} ${start.z} 180 0`);
  await eventually(() => bot.entity.position.distanceTo(start) < 0.01 && bot.entity.onGround, "at the run-up's start", 5000);
  // nav's own movements (its rules for the plugin's parkour among them), no dig in the arena.
  const movements = bot.pathfinder.movements;
  const dig = movements.canDig;
  movements.canDig = false;
  bot.pathfinder.setGoal(null);
  await sleep(300);
  airStopKnobs.on = on;
  const target = new Vec3(sx + 0.5, y + 1, sz + 1.5);
  const kept: string[] = [];
  const onKept = (what: unknown): void => {
    kept.push(String(what));
  };
  bot.on("recentre_kept" as never, onKept as never);
  let kicked = "";
  const onKick = (why: unknown): void => {
    kicked = String(why);
  };
  bot.on("kicked", onKick);
  let k = -1;
  // The body's other words while the drill runs (a guard that held a key), for the trace.
  const said: string[] = [];
  const emit = bot.emit;
  bot.emit = function (this: typeof bot, ev: string | symbol, ...args: unknown[]): boolean {
    if (typeof ev === "string" && /_held|lava_guard|edge_|step_|jump_/.test(ev)) said.push(`${k} ${ev}: ${String(args[0])}`);
    return (emit as unknown as (ev: string | symbol, ...a: unknown[]) => boolean).call(this, ev, ...args);
  } as typeof bot.emit;
  // The count of the ticks: a listener before every other (prependListener), so that the plugin's place reads this tick's.
  let inAir = 0;
  let stopAt: Vec3 | null = null;
  let stops = 0;
  let edge = false;
  let down: Vec3 | null = null;
  let lowest = Infinity;
  let lava = false;
  let air = false;
  const ticks: string[] = [];
  const lead = (): void => {
    k++;
    const e = bot.entity;
    if (ticks.length < 60 && !down) ticks.push(`${k} ${f3(e.position.x - sx)},${f3(e.position.y - y)},${f3(e.position.z - sz)} ${e.onGround ? "g" : "a"} v ${f3(e.velocity.x)},${f3(e.velocity.y)},${f3(e.velocity.z)} ${(["forward", "back", "jump", "sprint", "sneak"] as const).filter((c) => bot.controlState[c]).map((c) => KEY[c]).join("") || "-"} yaw ${e.yaw.toFixed(2)}`);
    if (!e.onGround) air = true;
    // Measured from the take-off until the body is first down (what the plugin does after that is not this drill's).
    if (!air || down) return;
    lowest = Math.min(lowest, e.position.y);
    // The physics' flag is a tick late (reckoned before the move): the block at the feet too.
    lava ||= (e as typeof e & { isInLava?: boolean }).isInLava === true || bot.blockAt(e.position.floored())?.name === "lava";
    if (e.onGround) {
      down = e.position.clone();
      edge = false;
      return;
    }
    inAir++;
    // plugin: the goal set at the case's tick in the air, before the plugin's listener (it plans from the cell in the air).
    if (kind === "plugin" && inAir === first && !stopAt) {
      stopAt = e.position.clone();
      bot.pathfinder.setGoal(new goals.GoalBlock(sx, y + 1, sz + 1));
    }
  };
  bot.prependListener("physicsTick", lead);
  const restore = afterThePlugin(bot, () => {
    if (kind === "plugin" || down) return;
    if (stops === 0 && inAir === first) {
      // The plugin's stop: its walk ends here (the run's next was a placement's), its fullStop in the air.
      stopAt = bot.entity.position.clone();
      bot.pathfinder.setGoal(null);
      fullStop(bot);
      stops = 1;
      return;
    }
    if (stops === 1) {
      fullStop(bot);
      stops = 2;
      edge = true;
    }
    if (edge) edgeWalk(bot, target);
  });
  try {
    // The plugin's own walk to the block beyond the hole: its parkour jump over the hole from the take-off block, the run's.
    bot.pathfinder.setGoal(new goals.GoalBlock(sx, y + 1, sz - 1));
    await eventually(() => down !== null || lava || k > 200, "down", 15000);
    await sleep(500);
  } finally {
    restore();
    bot.removeListener("physicsTick", lead);
    bot.pathfinder.setGoal(null);
    bot.clearControlStates();
    bot.removeListener("recentre_kept" as never, onKept as never);
    bot.removeListener("kicked", onKick);
    bot.emit = emit;
    movements.canDig = dig;
    airStopKnobs.on = true;
  }
  return { stopAt, down, lowest, lava, kept, kicked, ticks: [...ticks, ...said] };
}

const f3 = (n: number): string => n.toFixed(3);
/** The keys' letters in the trace (the fall record's: c for sneak). */
const KEY = { forward: "f", back: "b", jump: "j", sprint: "s", sneak: "c" } as const;
const f2 = (n: number | undefined): string => (n === undefined || !Number.isFinite(n) ? "-" : n.toFixed(2));
const at = (p: Vec3 | null): string => (p ? `${f2(p.x)},${f2(p.y)},${f2(p.z)}` : "none");

for (const kind of CASES) {
  for (const arm of ARMS) {
    test(`airstop1 ${kind} (${arm}): the plugin's jump over the run's shaft, its stop in the air`, async () => {
      const { sx, sz, y } = holeOf(arena);
      for (let rep = 1; rep <= REPS; rep++) {
        const r = await drill(kind, arm === "fix");
        const rel = (p: Vec3 | null): string => (p ? `${f2(p.x - sx)},${f2(p.y - y)},${f2(p.z - sz)}` : "none");
        console.log(`ROWAS1 ${kind} ${arm} rep ${rep}: stop at ${rel(r.stopAt)} (hole-relative), down at ${rel(r.down)}, lowest y ${f2(r.lowest - y)}, lava ${r.lava}, kicked ${r.kicked || "no"}; kept ${r.kept.join(" | ") || "none"}`);
        if (process.env.AIRSTOP1_TRACE === "1" || !r.stopAt) console.log(`TICKS ${kind} ${arm} rep ${rep}:\n  ${r.ticks.join("\n  ")}`);
        if (!ASSERT) continue;
        assert.equal(r.kicked, "", `not kicked: ${r.kicked}`);
        assert.ok(r.stopAt, "the stop came");
        if (arm === "fix") {
          assert.ok(!r.lava, `${kind} fix: not in the lava (down at ${at(r.down)}, lowest ${f2(r.lowest)})`);
          // On a block's top: the take-off block's (its box 0.05 over the edge), or the landing beyond (a stop that came late).
          assert.ok(r.down && r.lowest >= y - 0.01, `${kind} fix: down on a block, never under the take-off block's top: ${at(r.down)}, lowest ${f2(r.lowest)}`);
        } else if (LINE_FALLS.has(kind)) {
          assert.ok(r.lava, `${kind} line: into the lava as the run (down at ${at(r.down)}, lowest ${f2(r.lowest)})`);
        }
      }
    });
  }
}
