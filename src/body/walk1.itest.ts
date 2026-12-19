// Round walk1 on the server (docs/phases/walk1.md): the bot's ordinary walk, the line (walkKnobs off) against the fix (on).
// The owner's word (2026-12-08): the bot sometimes walks over gaps one wide with no jump; and it sprints a moment, lets go of
// the sprint, and sprints again, nearly all the time.
//
// Tests (WALK1, a comma list; all by default):
//  - ways:    mc.goTo along ordinary ways laid in the sky, 70 across (a staged walk): flat, turns (a slalom of walls), forest
//             (trunks, low leaves, bumps), hill (a heightmap, steps of one), steps (stairs up and down), cave (a winding tunnel
//             with a bumpy floor). Per walk: the physics' sprint stops before the end (each with what let go of it: the caller
//             of the key), the sprint's stops told to the server, the time, the metres, the food used (the server's
//             exhaustion), the plans (path_update), the resets by reason, the stages, holds and incidents, falls, corrections.
//  - gaps:    mc.goTo over a trench one wide (g1d1: one deep; g1d3: three deep; g1up: the far side one up; g1down: one down;
//             g1food: three deep at food 6), the start moved by 0.047 a rep (the run's phase at the rim): per crossing jumped
//             or ran over, fell in or not, the lowest feet, the ticks the box stood wholly over the gap, the tick before the
//             step on the ground or not (the game's step needs it), the server's positions (RCON, every 50 ms) and corrections.
//             And trenches 9 long with a way round them: g2food and g3food (2 and 3 wide, three deep, food 6: the body walks)
//             and g3 (3 wide at food 20): a jump planned or not, jumped, fell in, the way round, down through.
//  - vanilla: the game's own collision on the server: a villager that cannot walk, set at the rim with a speed across a gap
//             of one (data merge Pos and Motion), against vanillaStep.ts's model of the game's collision: stepped over or fell in.
// Env: WALK1_ARMS ("line,fix"), WALK1_REPS (6), WALK1_WAYS, WALK1_GAPS (the lists above), WALK1_TRACE=1 (the stops' frames).
// Run: WALK1=ways npm run test:file -- --keep src/body/walk1.itest.ts
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { sprintOn } from "./sprintPacket";
import { walkKnobs, walkStage } from "./walkFlow";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { vanillaDrift, type Solid, type VanillaState } from "./testing/vanillaStep";

let arena: Arena;
const ONLY = (process.env.WALK1 ?? "ways,gaps,vanilla").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
type Arm = "line" | "fix";
const ARMS = (process.env.WALK1_ARMS ?? "line,fix").split(",").map((s) => s.trim()) as Arm[];
const REPS = Number(process.env.WALK1_REPS ?? 6);
const WAYS = (process.env.WALK1_WAYS ?? "flat,turns,forest,hill,steps,cave").split(",").map((s) => s.trim()).filter(Boolean);
const GAPS = (process.env.WALK1_GAPS ?? "g1d1,g1d3,g1up,g1down,g1food,g2food,g3food,g3").split(",").map((s) => s.trim()).filter(Boolean);
const TRACE = process.env.WALK1_TRACE === "1";
const r1 = (v: number): number => Math.round(v * 10) / 10;
const r2 = (v: number): number => Math.round(v * 100) / 100;
const r3 = (v: number): number => Math.round(v * 1000) / 1000;

function setArm(arm: Arm): void {
  for (const k of Object.keys(walkKnobs) as Array<keyof typeof walkKnobs>) walkKnobs[k] = arm === "fix";
}

// ---- the trace: every tick the physics' sprint, the keys let go and by whom ------------------------------------------------

interface Call {
  c: string;
  by: string;
}
interface TickRec {
  i: number;
  x: number;
  y: number;
  z: number;
  g: boolean;
  /** The sprint the physics ran this tick with (sprintPacket.ts sprintOn, read before any listener of the tick). */
  s: boolean;
  /** Keys let go (forward, sprint) and clears since the last tick began: their callers. */
  calls: Call[];
}
interface Rec {
  ticks: TickRec[];
  events: string[];
  counts: Record<string, number>;
  sprintPackets: { start: number; stop: number };
  moves: Array<{ y: number; g: string }>;
  hurt: number;
}
let rec: Rec | null = null;
let buffer: Call[] = [];
let clearing: string | null = null;

/** The callers below the trace's own wrapper, short: "pf:331<pf:489" (the pathfinder's index.js), "nav:1127", "mf:..." (mineflayer). */
function frames(skip: number): string {
  const lines = (new Error().stack ?? "").split("\n").slice(skip, skip + 5);
  return lines
    .map((l) => {
      const m = /[\\/]([\w.-]+)\.(?:js|ts|cjs|mjs):(\d+):\d+\)?$/.exec(l.trim());
      if (!m) return "?";
      const file = m[1];
      const short = /mineflayer-pathfinder/.test(l) ? (file === "index" ? "pf" : `pf/${file}`) : /node_modules[\\/]mineflayer[\\/]/.test(l) ? `mf/${file}` : file;
      return `${short}:${m[2]}`;
    })
    .join("<");
}

/**
 * Until nav.ts has its hook (stagedGoto's stage goto through walkStage, made after mon1's merge): the same seam from here, a
 * stage's goto (the one right after its "stage to" event, emitted just before it) through walkStage. Not with the hook in.
 */
const HOOKED = readFileSync(join(__dirname, "nav.ts"), "utf8").includes("walkStage(");
function shimStages(): void {
  if (HOOKED) return;
  const bot = arena.bot;
  let pending = false;
  bot.on("staged_walk" as never, ((what: string) => {
    if (String(what).startsWith("stage to ")) pending = true;
  }) as never);
  const goto = bot.pathfinder.goto.bind(bot.pathfinder);
  bot.pathfinder.goto = (goal) => {
    const stage = pending;
    pending = false;
    return stage ? walkStage(bot, goal) : goto(goal);
  };
}

function installTrace(): void {
  const bot = arena.bot;
  shimStages();
  const set = bot.setControlState.bind(bot);
  bot.setControlState = ((c: string, s: boolean) => {
    if (rec && !s && (c === "sprint" || c === "forward")) buffer.push({ c, by: clearing ?? frames(3) });
    set(c as never, s);
  }) as typeof bot.setControlState;
  const clear = bot.clearControlStates.bind(bot);
  bot.clearControlStates = () => {
    if (rec) {
      const by = frames(3);
      buffer.push({ c: "clear", by });
      clearing = `clear<${by}`;
    }
    try {
      clear();
    } finally {
      clearing = null;
    }
  };
  bot.prependListener("physicsTick", () => {
    if (!rec) return;
    const e = bot.entity;
    rec.ticks.push({ i: rec.ticks.length, x: e.position.x, y: e.position.y, z: e.position.z, g: e.onGround, s: sprintOn(bot), calls: buffer });
    buffer = [];
  });
  const client = bot._client as unknown as { write: (name: string, params: Record<string, unknown>) => void };
  const write = client.write.bind(client);
  client.write = (name, params) => {
    if (rec) {
      if (name === "entity_action") {
        const a = String(params.actionId);
        if (a === "start_sprinting") rec.sprintPackets.start++;
        if (a === "stop_sprinting") rec.sprintPackets.stop++;
      }
      if (/^position/.test(name) && typeof params.y === "number") rec.moves.push({ y: params.y as number, g: JSON.stringify(params.flags ?? params.onGround ?? "") });
    }
    write(name, params);
  };
  const note = (kind: string) => (what?: unknown): void => {
    if (!rec) return;
    rec.counts[kind] = (rec.counts[kind] ?? 0) + 1;
    if (rec.events.length < 400) rec.events.push(`${rec.ticks.length} ${kind}${what !== undefined ? ` ${typeof what === "string" ? what : JSON.stringify(what)}`.slice(0, 160) : ""}`);
  };
  bot.on("goal_reached" as never, (() => note("goal_reached")()) as never);
  bot.on("path_reset" as never, ((reason: string) => note(`reset:${reason}`)()) as never);
  bot.on("path_update" as never, ((r: { status: string; path: Array<{ x: number; y: number; z: number; parkour?: boolean }> }) => {
    // Each parkour move from the node before it (the bot's cell for the first) to its landing: "x,y,z>x,y,z".
    const p = bot.entity.position;
    const jumps = r.path.flatMap((n, i) => {
      if (n.parkour !== true) return [];
      const a = i > 0 ? r.path[i - 1] : { x: Math.floor(p.x), y: Math.floor(p.y + 0.01), z: Math.floor(p.z) };
      return [`${a.x},${a.y},${a.z}>${n.x},${n.y},${n.z}`];
    });
    note("plan")(`${r.status} ${r.path.length}${jumps.length > 0 ? `, parkour ${jumps.join(" ")}` : ""}`);
  }) as never);
  // Every search of the plugin (its getPathFromTo, walkFlow's wrap under this one): the movements' sprint and the food then.
  const pf = bot.pathfinder as unknown as { getPathFromTo: (m: { allowSprinting?: boolean }, s: unknown, g: unknown, o: unknown) => unknown };
  const search = pf.getPathFromTo;
  pf.getPathFromTo = (m, st, g, o) => {
    note("search")(`sprint ${m?.allowSprinting} food ${bot.food}`);
    return search.call(pf, m, st, g, o);
  };
  for (const kind of ["staged_walk", "stage_handed_on", "step_held", "recentre_kept", "lava_guard", "jump_held", "rim_hold", "mode_replan", "partial_walked"]) bot.on(kind as never, note(kind) as never);
  bot.on("forcedMove", () => note("forcedMove")());
  let health = bot.health;
  bot.on("health", () => {
    if (rec && bot.health < health - 0.01) rec.hurt += health - bot.health;
    health = bot.health;
  });
}

function startRec(): void {
  buffer = [];
  rec = { ticks: [], events: [], counts: {}, sprintPackets: { start: 0, stop: 0 }, moves: [], hurt: 0 };
}

function endRec(): Rec {
  const r = rec!;
  rec = null;
  return r;
}

/** What let go of the sprint (the first key let go since the last tick), in words. */
export function causeOf(calls: Call[]): string {
  const first = calls.find((c) => c.c === "clear" || c.c === "sprint") ?? calls[0];
  if (!first) return "none seen (the food rule, a guard's own write)";
  const by = first.by;
  if (/pf:331<pf:(489|594)/.test(by)) return "the plugin's stop at its goal (fullStop)";
  if (/pf:331<pf:463/.test(by)) return "the plugin's stop for a dig";
  if (/pf:331<pf:518/.test(by)) return "the plugin's stop for a placement";
  if (/pf:331<pf:600/.test(by)) return "the plugin's stop before a node with work";
  if (/pf:331<pf:395/.test(by)) return "the plugin's stop()";
  if (/pf:138<pf:146/.test(by)) return /pf\/goto/.test(by) ? "a new goal (goto)" : `a new goal (${by.split("<").slice(3, 5).join("<")})`;
  if (/pf:138<pf:151/.test(by)) return "new movements (setMovements)";
  if (/pf:138/.test(by)) return `a path reset (${by.split("<").slice(1, 3).join("<")})`;
  if (/pf:613/.test(by)) return "the plugin: in water";
  if (/pf:622/.test(by)) return "the plugin: walk (a sprint would miss)";
  if (/pf:625/.test(by)) return "the plugin: walk-jump";
  if (/pf:628/.test(by)) return "the plugin: no key";
  return `${first.c} by ${by}`;
}

interface Walked {
  ticks: number;
  metres: number;
  /** Ticks the bot stood (moved under 0.01 across) between its first move and its last. */
  standing: number;
  stops: Array<{ at: number; off: number; cause: string; by: string }>;
  endStop: string;
}

/** The sprint's stops in a walk's trace (the physics' sprint on, then off, then on again later), with their causes. */
function sprintStops(r: Rec): Walked {
  const t = r.ticks;
  let metres = 0;
  for (let i = 1; i < t.length; i++) metres += Math.hypot(t[i].x - t[i - 1].x, t[i].z - t[i - 1].z);
  const stops: Walked["stops"] = [];
  let endStop = "";
  const step = (i: number): number => Math.hypot(t[i].x - t[i - 1].x, t[i].z - t[i - 1].z);
  let first = 1;
  while (first < t.length && step(first) < 0.01) first++;
  let last = t.length - 1;
  while (last > first && step(last) < 0.01) last--;
  let standing = 0;
  for (let i = first; i <= last; i++) if (step(i) < 0.01) standing++;
  for (let i = 1; i < t.length; i++) {
    if (!(t[i - 1].s && !t[i].s)) continue;
    let j = i;
    while (j < t.length && !t[j].s) j++;
    const calls = [...t[i].calls, ...(t[i - 1]?.calls ?? [])];
    const cause = causeOf(t[i].calls.length ? t[i].calls : calls);
    const by = (t[i].calls.find((c) => c.c === "clear" || c.c === "sprint") ?? t[i].calls[0])?.by ?? "";
    if (j >= t.length) endStop = cause;
    else stops.push({ at: i, off: j - i, cause, by });
  }
  return { ticks: t.length, metres, standing, stops, endStop };
}

// ---- the place -----------------------------------------------------------------------------------------------------------

async function fill(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await arena.cmd(`execute in minecraft:overworld run fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    if (/too many blocks/i.test(reply)) throw new Error(`fill: ${reply}`);
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}
const P = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x, y, z });

/** A seeded random (mulberry32): the same layout every rep and arm. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A way: its field from x0 .. x0 + LEN, z0 - HALF .. z0 + HALF, the floor's top at y0 (feet), built by `lay`. */
interface Way {
  name: string;
  x0: number;
  y0: number;
  z0: number;
  /** The feet's height at (dx, dz) relative to the field (for the start and the goal). */
  feet: (dx: number, dz: number) => number;
  lay: () => Promise<void>;
  goal: { dx: number; dz: number };
}
const LEN = 76;
const HALF = 7;
const WAY_Y = 180;

async function clearField(x0: number, y0: number, z0: number, floor: string, below = 3, above = 10): Promise<void> {
  const lo = P(x0 - 1, y0 - below - 1, z0 - HALF - 1);
  const hi = P(x0 + LEN + 1, y0 + above, z0 + HALF + 1);
  await arena.cmd(`execute in minecraft:overworld run forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
  await arena.cmd(`kill @e[type=!minecraft:player,x=${lo.x},y=${lo.y},z=${lo.z},dx=${hi.x - lo.x},dy=${hi.y - lo.y},dz=${hi.z - lo.z}]`).catch(() => undefined);
  for (let y = lo.y; y <= hi.y; y += 4) await fill(P(lo.x, y, lo.z), P(hi.x, Math.min(hi.y, y + 3), hi.z), "minecraft:air");
  await fill(P(x0, y0 - below, z0 - HALF), P(x0 + LEN, y0 - 1, z0 + HALF), floor);
  await fill(P(lo.x, lo.y, lo.z), P(hi.x, hi.y, lo.z), "minecraft:barrier");
  await fill(P(lo.x, lo.y, hi.z), P(hi.x, hi.y, hi.z), "minecraft:barrier");
  await fill(P(lo.x, lo.y, lo.z), P(lo.x, hi.y, hi.z), "minecraft:barrier");
  await fill(P(hi.x, lo.y, lo.z), P(hi.x, hi.y, hi.z), "minecraft:barrier");
}

function ways(): Way[] {
  const base = { x: 9600, z: 9600 };
  const out: Way[] = [];
  const at = (k: number): { x0: number; y0: number; z0: number } => ({ x0: base.x, y0: WAY_Y, z0: base.z + k * 24 });
  // flat
  {
    const { x0, y0, z0 } = at(0);
    out.push({ name: "flat", x0, y0, z0, feet: () => y0, goal: { dx: 70, dz: 0 }, lay: () => clearField(x0, y0, z0, "minecraft:stone") });
  }
  // turns: walls across, three high, every 10 along, an opening of 3 at alternate sides
  {
    const { x0, y0, z0 } = at(1);
    out.push({
      name: "turns",
      x0,
      y0,
      z0,
      feet: () => y0,
      goal: { dx: 70, dz: 0 },
      lay: async () => {
        await clearField(x0, y0, z0, "minecraft:stone");
        for (let k = 1; k <= 6; k++) {
          const x = x0 + k * 10;
          if (k % 2 === 1) await fill(P(x, y0, z0 - HALF), P(x, y0 + 2, z0 + HALF - 3), "minecraft:stone");
          else await fill(P(x, y0, z0 - HALF + 3), P(x, y0 + 2, z0 + HALF), "minecraft:stone");
        }
      }
    });
  }
  // forest: trunks 4 to 6 high, leaves from 2 over the floor, a few bumps of one
  {
    const { x0, y0, z0 } = at(2);
    const r = rng(11);
    const trees: Array<{ x: number; z: number; h: number }> = [];
    for (let i = 0; i < 46; i++) {
      const x = 4 + Math.floor(r() * (LEN - 8));
      const z = -HALF + 1 + Math.floor(r() * (2 * HALF - 1));
      if (Math.abs(z) <= 0 && (x < 3 || x > 68)) continue;
      if (trees.some((t) => Math.abs(t.x - x) < 3 && Math.abs(t.z - z) < 3)) continue;
      trees.push({ x, z, h: 4 + Math.floor(r() * 3) });
    }
    const bumps: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < 30; i++) bumps.push({ x: 3 + Math.floor(r() * (LEN - 8)), z: -HALF + Math.floor(r() * (2 * HALF + 1)) });
    out.push({
      name: "forest",
      x0,
      y0,
      z0,
      feet: () => y0,
      goal: { dx: 70, dz: 0 },
      lay: async () => {
        await clearField(x0, y0, z0, "minecraft:grass_block");
        for (const b of bumps) await fill(P(x0 + b.x, y0, z0 + b.z), P(x0 + b.x, y0, z0 + b.z), "minecraft:dirt");
        for (const t of trees) {
          await fill(P(x0 + t.x - 2, y0 + 2, z0 + t.z - 2), P(x0 + t.x + 2, y0 + 3, z0 + t.z + 2), "minecraft:oak_leaves[persistent=true]");
          await fill(P(x0 + t.x - 1, y0 + 4, z0 + t.z - 1), P(x0 + t.x + 1, y0 + t.h, z0 + t.z + 1), "minecraft:oak_leaves[persistent=true]");
          await fill(P(x0 + t.x, y0, z0 + t.z), P(x0 + t.x, y0 + t.h - 1, z0 + t.z), "minecraft:oak_log");
        }
        // The start and the goal kept free.
        await fill(P(x0, y0, z0 - 1), P(x0 + 1, y0 + 3, z0 + 1), "minecraft:air");
        await fill(P(x0 + 69, y0, z0 - 1), P(x0 + 71, y0 + 3, z0 + 1), "minecraft:air");
      }
    });
  }
  // hill: heights 0 to 6 over the floor, neighbours at most one apart
  {
    const { x0, y0, z0 } = at(3);
    const H: number[][] = [];
    for (let x = 0; x <= LEN; x++) {
      H.push([]);
      for (let z = -HALF; z <= HALF; z++) H[x].push(Math.max(0, Math.min(6, Math.round(3 + 2.6 * Math.sin(x / 7) + 1.6 * Math.cos(z / 4 + x / 11)))));
    }
    for (let pass = 0; pass < 8; pass++) {
      for (let x = 0; x <= LEN; x++) {
        for (let k = 0; k < H[x].length; k++) {
          const n = [x > 0 ? H[x - 1][k] : null, x < LEN ? H[x + 1][k] : null, k > 0 ? H[x][k - 1] : null, k < H[x].length - 1 ? H[x][k + 1] : null].filter((v): v is number => v !== null);
          const low = Math.min(...n);
          if (H[x][k] > low + 1) H[x][k] = low + 1;
        }
      }
    }
    const h = (dx: number, dz: number): number => H[Math.max(0, Math.min(LEN, dx))][Math.max(0, Math.min(2 * HALF, dz + HALF))];
    out.push({
      name: "hill",
      x0,
      y0,
      z0,
      feet: (dx, dz) => y0 + h(dx, dz),
      goal: { dx: 70, dz: 0 },
      lay: async () => {
        await clearField(x0, y0, z0, "minecraft:grass_block", 3, 14);
        for (let x = 0; x <= LEN; x++) {
          let k = 0;
          while (k < 2 * HALF + 1) {
            const v = H[x][k];
            let e = k;
            while (e + 1 < 2 * HALF + 1 && H[x][e + 1] === v) e++;
            if (v > 0) await fill(P(x0 + x, y0, z0 - HALF + k), P(x0 + x, y0 + v - 1, z0 - HALF + e), "minecraft:grass_block");
            k = e + 1;
          }
        }
      }
    });
  }
  // steps: up one every two along for 8 steps, then down the same, twice
  {
    const { x0, y0, z0 } = at(4);
    const hAt = (dx: number): number => {
      const p = ((dx - 4) % 34 + 34) % 34;
      if (dx < 4) return 0;
      return p < 16 ? Math.floor(p / 2) + 1 : p < 18 ? 8 : Math.max(0, 8 - Math.floor((p - 18) / 2) - 1);
    };
    out.push({
      name: "steps",
      x0,
      y0,
      z0,
      feet: (dx) => y0 + hAt(dx),
      goal: { dx: 70, dz: 0 },
      lay: async () => {
        await clearField(x0, y0, z0, "minecraft:stone", 3, 14);
        for (let x = 0; x <= LEN; x++) {
          const v = hAt(x);
          if (v > 0) await fill(P(x0 + x, y0, z0 - HALF), P(x0 + x, y0 + v - 1, z0 + HALF), "minecraft:stone");
        }
      }
    });
  }
  // cave: a winding tunnel 3 wide and 3 high in stone, its floor with bumps of one, lit
  {
    const { x0, y0, z0 } = at(5);
    const r = rng(23);
    const mid = (dx: number): number => Math.round(3.5 * Math.sin(dx / 9));
    const bumps: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < 26; i++) {
      const x = 4 + Math.floor(r() * (LEN - 10));
      bumps.push({ x, z: mid(x) - 1 + Math.floor(r() * 3) });
    }
    out.push({
      name: "cave",
      x0,
      y0,
      z0,
      feet: (dx, dz) => y0 + (bumps.some((b) => b.x === dx && b.z === dz) ? 1 : 0),
      goal: { dx: 70, dz: mid(70) },
      lay: async () => {
        await clearField(x0, y0, z0, "minecraft:stone", 3, 6);
        await fill(P(x0, y0, z0 - HALF), P(x0 + LEN, y0 + 4, z0 + HALF), "minecraft:stone");
        for (let x = 0; x <= LEN; x++) await fill(P(x0 + x, y0, z0 + mid(x) - 1), P(x0 + x, y0 + 2, z0 + mid(x) + 1), "minecraft:air");
        for (const b of bumps) await fill(P(x0 + b.x, y0, z0 + b.z), P(x0 + b.x, y0, z0 + b.z), "minecraft:stone");
        for (let x = 2; x <= LEN; x += 5) await fill(P(x0 + x, y0 + 2, z0 + mid(x)), P(x0 + x, y0 + 2, z0 + mid(x)), "minecraft:light[level=15]");
      }
    });
  }
  return out;
}

// ---- the bot -------------------------------------------------------------------------------------------------------------

const KIT: Array<[string, number]> = [["iron_pickaxe", 1], ["iron_axe", 1], ["iron_shovel", 1], ["cobblestone", 32], ["cooked_beef", 8]];

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => KIT.every(([item, n]) => inventoryCount(bot, item) >= n), "the kit", 10000);
}

async function dataNumber(path: string): Promise<number> {
  const out = await arena.cmd(`data get entity {bot} ${path}`);
  const m = /data: (-?[\d.E-]+)[a-z]?$/.exec(out.trim());
  if (!m) throw new Error(`no ${path} in "${out}"`);
  return Number(m[1]);
}
type Food = { food: number; sat: number; exh: number };
async function foodState(): Promise<Food> {
  return { food: await dataNumber("foodLevel"), sat: await dataNumber("foodSaturationLevel"), exh: await dataNumber("foodExhaustionLevel") };
}
const exhaustion = (a: Food, b: Food): number => 4 * (a.food + a.sat - b.food - b.sat) + (b.exh - a.exh);

/** Full health, food 20 and saturation full (the exhaustion read from both), or food down to `food`. */
async function fed(food = 20): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  if (food >= 20) {
    await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
    await eventually(() => bot.food >= 20, "fed", 8000);
    return;
  }
  if (bot.food > food) {
    await arena.cmd("effect give {bot} minecraft:hunger 60 255 true");
    await eventually(() => bot.food <= food + 3, `food ${food + 3}`, 30000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
    await arena.cmd("effect give {bot} minecraft:hunger 60 40 true");
    await eventually(() => bot.food <= food, `food ${food}`, 30000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
  await sleep(300);
}

async function toStart(p: { x: number; y: number; z: number }, yaw: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 0.3 && bot.entity.onGround, "the bot at the start", 30000);
  await sleep(500);
}

/** mc.goTo to `goal` (range 1), traced; the program's outcome and the time. */
async function walkTo(goal: { x: number; y: number; z: number }, timeoutMs: number): Promise<{ outcome: string; ms: number; r: Rec }> {
  startRec();
  const t0 = Date.now();
  let outcome = "";
  try {
    const program = `const r = await mc.goTo({x: ${goal.x}, y: ${goal.y}, z: ${goal.z}}, {range: 1, timeoutMs: ${timeoutMs}}); return r;`;
    const res = await arena.body.runProgram(program, { timeoutMs: timeoutMs + 15000 });
    outcome = res.status === "ok" ? "ok" : `${res.status}: ${(res.error?.message ?? "").replace(/\s+/g, " ").slice(0, 160)}`;
  } finally {
    await sleep(300);
  }
  const ms = Date.now() - t0;
  return { outcome, ms, r: endRec() };
}

before(async () => {
  arena = await openArena("Walk1");
  installTrace();
  await arena.cmd("time set 6000");
  setPerception(arena.bot, OPEN);
});

after(async () => {
  setArm("fix");
  await quiet().catch(() => undefined);
  await arena?.close();
});

// ---- ways ----------------------------------------------------------------------------------------------------------------

type WayRow = { arm: Arm; way: string; rep: number; arrived: boolean; s: number; metres: number; standing: number; handed: number; stops: number; per100: number; stopPackets: number; exh: number; plans: number; resets: string; stages: number; incidents: string; hurt: number; forced: number; causes: Record<string, number> };
const wayRows: WayRow[] = [];

function summarize(rows: WayRow[]): string {
  const lines: string[] = [];
  const keys = [...new Set(rows.map((r) => `${r.way}|${r.arm}`))];
  for (const k of keys) {
    const rs = rows.filter((r) => `${r.way}|${r.arm}` === k);
    const avg = (f: (r: WayRow) => number): number => rs.reduce((a, r) => a + f(r), 0) / rs.length;
    const causes: Record<string, number> = {};
    for (const r of rs) for (const [c, n] of Object.entries(r.causes)) causes[c] = (causes[c] ?? 0) + n;
    lines.push(
      `SUMMARY ${k.replace("|", " ")}: n=${rs.length} arrived=${rs.filter((r) => r.arrived).length} time=${r1(avg((r) => r.s))}s metres=${r1(avg((r) => r.metres))} stops/100=${r1(avg((r) => r.per100))} standing=${r1(avg((r) => r.standing))} handed=${r1(avg((r) => r.handed))} stopPackets/100=${r1(avg((r) => (100 * r.stopPackets) / Math.max(1, r.metres)))} exh/100=${r2(avg((r) => (100 * r.exh) / Math.max(1, r.metres)))} plans=${r1(avg((r) => r.plans))} stages=${r1(avg((r) => r.stages))} hurt=${r1(avg((r) => r.hurt))} forced=${rs.reduce((a, r) => a + r.forced, 0)} causes=${JSON.stringify(causes)}`
    );
  }
  return lines.join("\n");
}

for (const way of ways()) {
  test(`walk1 ways: ${way.name}`, { skip: !want("ways") || !WAYS.includes(way.name), timeout: 3_600_000 }, async (t: TestContext) => {
    const bot = arena.bot;
    await quiet();
    await kit();
    for (let rep = 0; rep < REPS; rep++) {
      for (const arm of ARMS) {
        await quiet();
        setArm(arm);
        await way.lay();
        await fed();
        const start = { x: way.x0 + 0.5, y: way.feet(0, 0), z: way.z0 + 0.5 };
        const goal = { x: way.x0 + way.goal.dx + 0.5, y: way.feet(way.goal.dx, way.goal.dz), z: way.z0 + way.goal.dz + 0.5 };
        await toStart(start, -90);
        const f0 = await foodState();
        const { outcome, ms, r } = await walkTo(goal, 90000);
        const f1 = await foodState();
        const w = sprintStops(r);
        const p = bot.entity.position;
        const arrived = Math.hypot(p.x - goal.x, p.z - goal.z) <= 2.2 && Math.abs(p.y - goal.y) < 1.5;
        const causes: Record<string, number> = {};
        for (const s of w.stops) causes[s.cause] = (causes[s.cause] ?? 0) + 1;
        const resets = Object.entries(r.counts).filter(([k]) => k.startsWith("reset:")).map(([k, n]) => `${k.slice(6)} ${n}`).join(", ");
        const incidents = ["step_held", "recentre_kept", "lava_guard", "jump_held", "rim_hold", "mode_replan"].filter((k) => r.counts[k]).map((k) => `${k} ${r.counts[k]}`).join(", ");
        const stages = r.events.filter((e) => / staged_walk stage to /.test(e)).length;
        const row: WayRow = {
          arm,
          way: way.name,
          rep,
          arrived,
          s: ms / 1000,
          metres: w.metres,
          standing: w.standing,
          handed: r.counts.stage_handed_on ?? 0,
          stops: w.stops.length,
          per100: (100 * w.stops.length) / Math.max(1, w.metres),
          stopPackets: Math.max(0, r.sprintPackets.stop - 1),
          exh: exhaustion(f0, f1),
          plans: r.counts.plan ?? 0,
          resets,
          stages,
          incidents,
          hurt: r.hurt,
          forced: r.counts.forcedMove ?? 0,
          causes
        };
        wayRows.push(row);
        const line = `WAY ${way.name} ${arm} rep ${rep}: ${arrived ? "arrived" : "NOT THERE"} (${outcome}), ${r1(row.s)} s, ${r1(w.metres)} m, sprint stops ${w.stops.length} (${r1(row.per100)}/100 m), standing ${w.standing} ticks, handed on ${row.handed}, stop packets ${r.sprintPackets.stop} (starts ${r.sprintPackets.start}), exhaustion ${r2(row.exh)}, plans ${row.plans}, stages ${stages}, resets [${resets}], incidents [${incidents}], hurt ${r1(r.hurt)}, forced ${row.forced}, end stop: ${w.endStop}; causes ${JSON.stringify(causes)}`;
        console.log(line);
        t.diagnostic(line);
        if (TRACE) {
          for (const s of w.stops) console.log(`  stop at tick ${s.at} for ${s.off}: ${s.cause} [${s.by}]`);
          console.log(`  events: ${r.events.filter((e) => !/ plan /.test(e)).slice(0, 60).join(" | ")}`);
        }
      }
    }
    console.log(summarize(wayRows.filter((r) => r.way === way.name)));
  });
}

// ---- gaps ----------------------------------------------------------------------------------------------------------------

interface GapCase {
  name: string;
  depth: number;
  far: number;
  food?: number;
  /** Across the way (1 by default). */
  width?: number;
  /** The trench's half length along x (GF by default: the field's whole width, no way round). */
  span?: number;
}
const GAP_CASES: GapCase[] = [
  { name: "g1d1", depth: 1, far: 0 },
  { name: "g1d3", depth: 3, far: 0 },
  { name: "g1up", depth: 3, far: 1 },
  { name: "g1down", depth: 3, far: -1 },
  { name: "g1food", depth: 3, far: 0, food: 6 },
  { name: "g2food", depth: 3, far: 0, food: 6, width: 2, span: 4 },
  { name: "g3food", depth: 3, far: 0, food: 6, width: 3, span: 4 },
  { name: "g3", depth: 3, far: 0, width: 3, span: 4 }
];
const GAP_O = { x: 9400, y: 180, z: 9400 };
const GF = 12;

async function gapField(c: GapCase): Promise<void> {
  const o = GAP_O;
  const lo = P(o.x - GF - 1, o.y - c.depth - 3, o.z - GF - 1);
  const hi = P(o.x + GF + 1, o.y + 6, o.z + GF + 1);
  await arena.cmd(`execute in minecraft:overworld run forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
  for (let y = lo.y; y <= hi.y; y += 4) await fill(P(lo.x, y, lo.z), P(hi.x, Math.min(hi.y, y + 3), hi.z), "minecraft:air");
  await fill(P(o.x - GF, o.y - c.depth - 2, o.z - GF), P(o.x + GF, o.y - 1, o.z + GF), "minecraft:stone");
  const w = c.width ?? 1;
  const span = c.span ?? GF;
  await fill(P(o.x - span, o.y - c.depth, o.z), P(o.x + span, o.y - 1, o.z + w - 1), "minecraft:air");
  if (c.far > 0) await fill(P(o.x - GF, o.y, o.z + w), P(o.x + GF, o.y + c.far - 1, o.z + GF), "minecraft:stone");
  if (c.far < 0) await fill(P(o.x - GF, o.y + c.far, o.z + w), P(o.x + GF, o.y - 1, o.z + GF), "minecraft:air");
  for (const [a, b] of [
    [P(lo.x, lo.y, lo.z), P(hi.x, hi.y, lo.z)],
    [P(lo.x, lo.y, hi.z), P(hi.x, hi.y, hi.z)],
    [P(lo.x, lo.y, lo.z), P(lo.x, hi.y, hi.z)],
    [P(hi.x, lo.y, lo.z), P(hi.x, hi.y, hi.z)]
  ]) await fill(a, b, "minecraft:barrier");
}

type GapRow = { arm: Arm; gap: string; rep: number; crossed: string; lowest: number; overTicks: number; groundBefore: boolean | null; serverLowest: number; forced: number; s: number; arrived: boolean; jumpPlanned: boolean; hurt: number };
const gapRows: GapRow[] = [];

for (const c of GAP_CASES) {
  test(`walk1 gaps: ${c.name}`, { skip: !want("gaps") || !GAPS.includes(c.name), timeout: 1_800_000 }, async (t: TestContext) => {
    const bot = arena.bot;
    const o = GAP_O;
    await quiet();
    for (let rep = 0; rep < REPS; rep++) {
      for (const arm of ARMS) {
        await quiet();
        setArm(arm);
        // The field and the kit as new for every walk: a walk that went down into the trench digs and places on its way out.
        await kit();
        await gapField(c);
        await fed(c.food ?? 20);
        const start = { x: o.x + 0.5, y: o.y, z: o.z - 9.5 + 0.047 * rep };
        await toStart(start, 0);
        // The server's view of the bot across the rim: its position every 50 ms (RCON, this job's own server).
        const server: Array<{ t: number; y: number; z: number }> = [];
        let polling = true;
        const poll = (async () => {
          while (polling) {
            const out = await arena.cmd("data get entity {bot} Pos").catch(() => "");
            const m = /\[(-?[\d.E-]+)d, (-?[\d.E-]+)d, (-?[\d.E-]+)d\]/.exec(out);
            if (m && Math.abs(Number(m[3]) - o.z) < 3) server.push({ t: Date.now(), y: Number(m[2]), z: Number(m[3]) });
            await sleep(40);
          }
        })();
        const goal = { x: o.x + 0.5, y: o.y + c.far, z: o.z + 9.5 };
        const blocksBefore = inventoryCount(bot, "cobblestone");
        const { outcome, ms, r } = await walkTo(goal, 30000);
        polling = false;
        await poll;
        // The crossing: the ticks near the gap (z o.z - 1 .. o.z + width + 1).
        const g = o.z;
        const w = c.width ?? 1;
        const span = c.span ?? GF;
        const near = r.ticks.filter((k) => k.z > g - 1.2 && k.z < g + w + 1.2);
        const lowest = Math.min(...near.map((k) => k.y), o.y);
        let jumped = false;
        for (let i = 1; i < r.ticks.length; i++) {
          const a = r.ticks[i - 1];
          const b = r.ticks[i];
          if (a.g && !b.g && b.y > a.y + 0.1 && b.z > g - 2 && b.z < g + 1) jumped = true;
        }
        // Ticks that ended with the box wholly over the gap (its z from g to g + width) and at or over the take-off's level.
        const over = r.ticks.filter((k) => k.z - 0.3 > g && k.z + 0.3 < g + w && k.y > o.y - 0.5);
        const stepTick = r.ticks.findIndex((k, i) => i > 0 && r.ticks[i - 1].z + 0.3 < g + w && k.z + 0.3 >= g + w);
        const groundBefore = stepTick > 0 ? r.ticks[stepTick - 1].g : null;
        const fell = lowest < o.y + Math.min(0, c.far) - 0.5;
        // Over the trench's length at all (else the way round it), and a jump in a plan before the feet were first low.
        const overTrench = r.ticks.some((k) => k.x + 0.3 > o.x - span && k.x - 0.3 < o.x + span + 1 && k.z + 0.3 > g && k.z - 0.3 < g + w);
        const firstLow = r.ticks.findIndex((k) => k.z > g - 1.2 && k.z < g + w + 1.2 && k.y < o.y + Math.min(0, c.far) - 0.5);
        // A long jump over the trench in a plan before then: a parkour move from before it to past it at the far side's level, over
        // a gap of two or more (not a simple jump over what is left of it once blocks are placed, nor the plugin's parkour down).
        const jumpPlanned = r.events.some((e) => {
          if (firstLow >= 0 && Number(e.split(" ")[0]) > firstLow) return false;
          const m = / plan .*parkour (.*)$/.exec(e);
          return !!m && m[1].split(" ").some((q) => {
            const [from, to] = q.split(">").map((v) => v.split(",").map(Number));
            return !!from && !!to && from[2] < g && to[2] >= g + w && to[1] >= o.y + c.far - 1 && to[2] - from[2] >= 3;
          });
        });
        const placed = blocksBefore - inventoryCount(bot, "cobblestone");
        const crossed = fell ? (jumpPlanned ? "fell in" : "went down") : !overTrench ? "around" : placed > 0 ? "bridged" : jumped ? "jumped" : "ran over";
        const serverLowest = server.length ? Math.min(...server.map((s) => s.y)) : NaN;
        const p = bot.entity.position;
        const arrived = Math.hypot(p.x - goal.x, p.z - goal.z) <= 2 && Math.abs(p.y - goal.y) < 1.2;
        const row: GapRow = { arm, gap: c.name, rep, crossed, lowest: r3(lowest - o.y), overTicks: over.length, groundBefore, serverLowest: r3(serverLowest - o.y), forced: r.counts.forcedMove ?? 0, s: ms / 1000, arrived, jumpPlanned, hurt: r.hurt };
        gapRows.push(row);
        const keysAt = near.map((k) => `${r2(k.z - g)}/${r2(k.y - o.y)}${k.g ? "g" : "a"}${k.s ? "s" : ""}`).join(" ");
        const line = `GAP ${c.name} ${arm} rep ${rep} (start +${r3(0.047 * rep)}): ${crossed}${jumpPlanned ? " (a long jump over it planned)" : ""}${placed > 0 ? `, ${placed} placed` : ""}, hurt ${r1(r.hurt)}, lowest ${row.lowest}, ticks wholly over the gap ${over.length}, the tick before the step ${groundBefore === null ? "-" : groundBefore ? "on the ground" : "in the air"}, server lowest ${row.serverLowest} (${server.length} reads), forced ${row.forced}, ${r1(row.s)} s, ${arrived ? "arrived" : "NOT THERE"} (${outcome}), food ${bot.food}, holds ${JSON.stringify(Object.fromEntries(Object.entries(r.counts).filter(([k]) => /held|hold|guard|recentre/.test(k))))}`;
        console.log(line);
        console.log(`  ticks z/y: ${keysAt}`);
        console.log(`  searches and plans: ${r.events.filter((e) => / (search|plan) /.test(e)).slice(0, 12).join(" | ")}`);
        t.diagnostic(line);
      }
    }
    for (const arm of ARMS) {
      const rs = gapRows.filter((x) => x.gap === c.name && x.arm === arm);
      const n = (k: string): number => rs.filter((x) => x.crossed === k).length;
      console.log(`SUMMARY GAP ${c.name} ${arm}: n=${rs.length} ran over ${n("ran over")}, jumped ${n("jumped")}, fell in ${n("fell in")}, round ${n("around")}, down through ${n("went down")}, bridged ${n("bridged")}, a long jump over it planned ${rs.filter((x) => x.jumpPlanned).length}, time ${r1(rs.reduce((a, x) => a + x.s, 0) / Math.max(1, rs.length))} s, hurt ${r1(rs.reduce((a, x) => a + x.hurt, 0))}, arrived ${rs.filter((x) => x.arrived).length}, ran over with more than one tick wholly over the gap ${rs.filter((x) => x.crossed === "ran over" && x.overTicks > 1).length}, ran over with the tick before the step in the air ${rs.filter((x) => x.crossed === "ran over" && x.groundBefore === false).length}, forced ${rs.reduce((a, x) => a + x.forced, 0)}`);
    }
  });
}

// ---- the game's own collision: a villager pushed over a gap of one -----------------------------------------------------

test("walk1 vanilla: the game's step over a gap of one against vanillaStep.ts", { skip: !want("vanilla"), timeout: 900_000 }, async (t: TestContext) => {
  await quiet();
  const o = { x: 9300, y: 180, z: 9300 };
  const c: GapCase = { name: "v", depth: 3, far: 0 };
  // The field as gapField lays it, here.
  const lo = P(o.x - 6, o.y - 6, o.z - 8);
  const hi = P(o.x + 6, o.y + 5, o.z + 8);
  await arena.cmd(`execute in minecraft:overworld run forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
  for (let y = lo.y; y <= hi.y; y += 4) await fill(P(lo.x, y, lo.z), P(hi.x, Math.min(hi.y, y + 3), hi.z), "minecraft:air");
  await fill(P(o.x - 5, o.y - c.depth - 2, o.z - 7), P(o.x + 5, o.y - 1, o.z + 7), "minecraft:stone");
  await fill(P(o.x - 5, o.y - c.depth, o.z), P(o.x + 5, o.y - 1, o.z), "minecraft:air");
  // The bot away from it (it must not push the villager).
  await toStart({ x: o.x + 4.5, y: o.y, z: o.z - 6.5 }, 0);
  const solid: Solid = (x, y, z) => y <= o.y - 1 && y >= o.y - c.depth - 2 && x >= o.x - 5 && x <= o.x + 5 && z >= o.z - 7 && z <= o.z + 7 && !(z === o.z && y >= o.y - c.depth);
  // Configurations near the edge of the step's rule, the replica's verdict for each.
  const configs: Array<{ z: number; v: number; predicted: "over" | "in"; steppedAt: number }> = [];
  for (const v of [0.45, 0.55, 0.65]) {
    for (let k = 0; k < 24; k++) {
      const z = o.z - 0.31 - k * 0.05;
      let s: VanillaState = { pos: { x: o.x + 0.5, y: o.y, z }, vel: { x: 0, y: -0.0784000015258789, z: v }, onGround: true };
      let steppedAt = -1;
      for (let i = 0; i < 40; i++) {
        const n = vanillaDrift(solid, s);
        if (n.stepped && steppedAt < 0 && n.state.pos.z > o.z) steppedAt = i;
        s = n.state;
      }
      const predicted = s.pos.y > o.y - 0.5 && s.pos.z > o.z + 0.7 ? "over" : s.pos.y < o.y - 0.5 ? "in" : null;
      if (predicted) configs.push({ z, v, predicted, steppedAt });
    }
  }
  // Up to 6 of each verdict, spread over the speeds.
  const pick = (want: "over" | "in"): typeof configs => {
    const all = configs.filter((x) => x.predicted === want);
    const out: typeof configs = [];
    for (let i = 0; i < all.length && out.length < 6; i += Math.max(1, Math.floor(all.length / 6))) out.push(all[i]);
    return out;
  };
  const chosen = [...pick("over"), ...pick("in")];
  let agree = 0;
  for (const cfg of chosen) {
    await arena.cmd("kill @e[tag=walk1v]").catch(() => undefined);
    const out = await arena.cmd(`execute in minecraft:overworld run summon minecraft:villager ${o.x + 0.5} ${o.y} ${o.z - 4.5} {Invulnerable:1b,Silent:1b,PersistenceRequired:1b,Tags:["walk1v"],VillagerData:{profession:"minecraft:none",level:1,type:"minecraft:plains"}}`);
    assert.match(out, /Summoned/, out);
    await arena.cmd("attribute @e[tag=walk1v,limit=1] minecraft:movement_speed base set 0");
    await sleep(1500);
    await arena.cmd(`data merge entity @e[tag=walk1v,limit=1] {Pos:[${o.x + 0.5}d,${o.y}d,${cfg.z}d],Motion:[0d,-0.0784000015258789d,${cfg.v}d]}`);
    await sleep(2000);
    const pos = await arena.cmd("data get entity @e[tag=walk1v,limit=1] Pos");
    const m = /\[(-?[\d.E-]+)d, (-?[\d.E-]+)d, (-?[\d.E-]+)d\]/.exec(pos);
    const y = m ? Number(m[2]) : NaN;
    const z = m ? Number(m[3]) : NaN;
    const seen = y > o.y - 0.5 && z > o.z + 0.7 ? "over" : y < o.y - 0.5 ? "in" : `? (${r3(z - o.z)}, ${r3(y - o.y)})`;
    if (seen === cfg.predicted) agree++;
    const line = `VANILLA start z ${r3(cfg.z - o.z)} (box's front ${r3(cfg.z + 0.3 - o.z)} from the gap), speed ${cfg.v}: the replica ${cfg.predicted}${cfg.steppedAt >= 0 ? ` (stepped at tick ${cfg.steppedAt})` : ""}, the server ${seen} (feet ${r3(y - o.y)}, z ${r3(z - o.z)})`;
    console.log(line);
    t.diagnostic(line);
  }
  await arena.cmd("kill @e[tag=walk1v]").catch(() => undefined);
  console.log(`SUMMARY VANILLA: ${agree} of ${chosen.length} as the replica said`);
  assert.equal(agree, chosen.length, "the game's own step as vanillaStep.ts has it");
});
