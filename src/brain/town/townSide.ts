// ct5: what stands beside a town's run with the build aids (MC_VANILLA=build-assist): the one
// command line to the server, and the stores.
//
// The owner, 2026-12-01, for a run that tests the town's mechanics and not the gathering: four site
// managers with three builders each, blocks placed from afar, "all materials should stand ready in
// chests". Two things such a run needs that no agent process is:
//
// - The relay (src/server/rconRelay.ts): every manager is a process and sends commands; the server
//   takes them over one connection or mixes the replies. This process holds that connection, and
//   the agents are started with BUILD_RCON_PORT=<its port>.
// - The stores. A district's buildings come from the drafter one by one, so their materials are
//   not known before: once a work package is handed out, its schematic's bill is put into chests
//   beside its site (a building's, a road's; within the supply's reach, src/build/supply.ts SUPPLY_RADIUS), and once a
//   district is planned, tools, food and plain blocks into chests near its middle. The chests are
//   set and filled by command over the same connection. Where a chest came late or holds too
//   little, BUILD_SUPPLY=given gives the rest; the chests are used first.
//
// Run it before the agents and leave it running; Ctrl-C ends it (the chests stay).
//   npx tsx src/brain/town/townSide.ts --server 7 --port 25981 --planner http://127.0.0.1:8768 --day
// --day holds the day and the weather (a test aid, as ct4's run had it). --no-stores: the relay alone.
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import dotenv from "dotenv";
import { blockDataFor } from "../../build/blockData";
import { materialBill } from "../../build/materials";
import type { PlanView, TownView, WorkPackage } from "../../build/planner";
import { eachCell, readSchematic } from "../../build/schematic";
import { poolServer } from "../../server/pool";
import { startRconRelay } from "../../server/rconRelay";

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const stamp = (): string => new Date().toTimeString().slice(0, 8);

/**
 * Free ground round a building's plot that no chest goes on. A foundation's box is the plot and one
 * block round it; further out the planner takes a block that is not terrain as it stands
 * (the pipeline's terraform.py: "foreign"). A district is planned dense (21 by 21 blocks of ground a
 * building, its ways included), so a wider margin leaves no ground for a chest at all: with 7 the
 * first building of the run of 2026-12-01 found none within reach.
 */
const PLOT_MARGIN = 2;
/** A road is three wide round its cells: one free column beside it. */
const ROAD_MARGIN = 2;
/** How far from a package's box its chests may stand: the supply looks 24 blocks round the build. */
const NEAR_BOX = 12;
const SLOTS = 27;
/**
 * The most chests one package gets. ct24: six, and the whole bill of every item (before: three, and
 * twelve stacks an item, which left a church of 817 stone bricks 49 short at its site).
 */
const MAX_CHESTS = 6;

const stacks = (item: string, n: number): Array<[string, number]> => Array.from({ length: n }, () => [item, 64] as [string, number]);
/** A district's own store: tools and food, and plain blocks for the ground and for helper columns. */
const BASE: Array<Array<[string, number]>> = [
  [
    ...Array.from({ length: 4 }, () => ["diamond_pickaxe", 1] as [string, number]),
    ...Array.from({ length: 4 }, () => ["diamond_shovel", 1] as [string, number]),
    ...Array.from({ length: 4 }, () => ["diamond_axe", 1] as [string, number]),
    ...stacks("cooked_beef", 6),
    ...stacks("torch", 2),
    ["water_bucket", 1],
    ["water_bucket", 1],
    ...stacks("ladder", 1),
    ...stacks("oak_log", 2)
  ],
  [...stacks("dirt", 12), ...stacks("cobblestone", 8), ...stacks("sand", 2), ...stacks("gravel", 3), ...stacks("stone", 2)]
];

const cellKey = (x: number, z: number): string => `${x},${z}`;

/** The columns no chest goes on: every building's plot with the ground worked round it, every road, every package's box. */
export function takenCells(plans: readonly PlanView[], boxes: ReadonlyArray<WorkPackage["box"]>, chests: Iterable<string>): Set<string> {
  const taken = new Set<string>(chests);
  for (const plan of plans) {
    for (const p of plan.plots) {
      for (const c of p.roadCells ?? []) for (let dx = -ROAD_MARGIN; dx <= ROAD_MARGIN; dx++) for (let dz = -ROAD_MARGIN; dz <= ROAD_MARGIN; dz++) taken.add(cellKey(c[0]! + dx, c[c.length - 1]! + dz));
      if (p.kind !== "building" || !p.origin || p.size.length !== 3) continue;
      for (let x = p.origin[0]! - PLOT_MARGIN; x < p.origin[0]! + p.size[0]! + PLOT_MARGIN; x++) for (let z = p.origin[2]! - PLOT_MARGIN; z < p.origin[2]! + p.size[2]! + PLOT_MARGIN; z++) taken.add(cellKey(x, z));
    }
  }
  for (const [lo, hi] of boxes) for (let x = lo[0] - 1; x <= hi[0] + 1; x++) for (let z = lo[2] - 1; z <= hi[2] + 1; z++) taken.add(cellKey(x, z));
  return taken;
}

/**
 * Columns for chests: inside the district (`rect`: x, z, blocks east, blocks south), free, every
 * second one so that no two chests join, nearest to the rectangle `near` (x0, z0, x1, z1) first and
 * no further from it than `reach`.
 */
export function chestCells(rect: readonly number[], taken: ReadonlySet<string>, near: readonly [number, number, number, number], reach: number, want: number): Array<[number, number]> {
  const out: Array<[number, number, number]> = [];
  const [x0, z0, x1, z1] = near;
  for (let x = Math.max(rect[0]! + 2, x0 - reach); x <= Math.min(rect[0]! + rect[2]! - 3, x1 + reach); x++) {
    if (x % 2 !== 0) continue;
    for (let z = Math.max(rect[1]! + 2, z0 - reach); z <= Math.min(rect[1]! + rect[3]! - 3, z1 + reach); z++) {
      if (z % 2 !== 0 || taken.has(cellKey(x, z))) continue;
      const d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
      if (d <= reach) out.push([x, z, d]);
    }
  }
  return out.sort((a, b) => a[2] - b[2]).slice(0, want).map(([x, z]) => [x, z]);
}

/** A bill as chest slots: stack by stack, the most used first, as many as `MAX_CHESTS` hold. */
export function slotsOf(items: Record<string, number>, stackSize: (item: string) => number): Array<[string, number]> {
  const out: Array<[string, number]> = [];
  for (const [item, n] of Object.entries(items).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    const stack = Math.max(1, stackSize(item));
    let left = n;
    while (left > 0) {
      out.push([item, Math.min(stack, left)]);
      left -= stack;
    }
  }
  return out.slice(0, SLOTS * MAX_CHESTS);
}

interface State {
  /** District key (with its town) to its store's chests. */
  bases: Record<string, string[]>;
  /** Package id to its chests; an empty list: tried and no cell found. */
  packages: Record<string, string[]>;
}

async function main(): Promise<number> {
  dotenv.config({ quiet: true } as dotenv.DotenvConfigOptions);
  const { values } = parseArgs({
    options: {
      server: { type: "string", default: process.env.MC_SERVER ?? "1" },
      port: { type: "string", default: "25981" },
      planner: { type: "string", default: "http://127.0.0.1:8768" },
      out: { type: "string" },
      day: { type: "boolean", default: false },
      "no-stores": { type: "boolean", default: false }
    }
  });
  const password = (process.env.RCON_PASSWORD ?? "").trim();
  if (!password) throw new Error("no RCON_PASSWORD (.env)");
  const target = poolServer(Number(values.server));
  const dir = values.out ?? path.join(process.cwd(), "runs", `${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}_town_side_s${values.server}`);
  fs.mkdirSync(dir, { recursive: true });
  const logFile = fs.createWriteStream(path.join(dir, "side.log"), { flags: "a" });
  const say = (line: string): void => {
    const text = `${stamp()} ${line}`;
    console.log(text);
    logFile.write(`${text}\n`);
  };
  const relay = await startRconRelay({ listenPort: Number(values.port), host: (process.env.MC_HOST ?? "").trim() || "127.0.0.1", port: target.rconPort, password, log: say });
  say(`relay 127.0.0.1:${relay.port} for server ${values.server} (RCON ${target.rconPort}); agents: BUILD_RCON_PORT=${relay.port}; files in ${dir}`);
  if (values.day) {
    for (const command of ["time set 1000", "gamerule advance_time false", "weather clear 999999", "gamerule advance_weather false"]) say(`server: ${command}: ${(await relay.send(command).catch((e: Error) => e.message)).slice(0, 80)}`);
  }
  let stopping = false;
  const stop = (): void => {
    stopping = true;
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  const stateFile = path.join(dir, "stores.json");
  const state: State = fs.existsSync(stateFile) ? (JSON.parse(fs.readFileSync(stateFile, "utf8")) as State) : { bases: {}, packages: {} };
  const save = (): void => fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
  const data = blockDataFor();
  const mc = (require("minecraft-data") as (v: string) => { itemsByName: Record<string, { stackSize?: number } | undefined> })(data.version);
  const stackSize = (item: string): number => mc.itemsByName[item]?.stackSize ?? 64;
  const api = async <T>(route: string): Promise<T> => {
    const response = await fetch(`${values.planner}/api${route}`, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`${route}: ${response.status}`);
    return (await response.json()) as T;
  };
  const tries = new Map<string, number>();
  const chestsSet = new Set<string>();
  for (const list of [...Object.values(state.bases), ...Object.values(state.packages)]) for (const c of list) chestsSet.add(c.split(",").filter((_, i) => i !== 1).join(","));

  /** A chest on the ground of the column, filled; null where the ground is none to stand a chest on (water, a tree, not loaded). */
  const chestAt = async (x: number, z: number, slots: ReadonlyArray<[string, number]>): Promise<string | null> => {
    const over = `execute in minecraft:overworld positioned ${x} 0 ${z} positioned over motion_blocking_no_leaves`;
    let at: RegExpExecArray | null = null;
    for (const ground of ["#minecraft:dirt", "#minecraft:sand", "#minecraft:base_stone_overworld", "minecraft:gravel", "minecraft:sandstone", "minecraft:snow_block", "#minecraft:terracotta"]) {
      at = /at (-?\d+), (-?\d+), (-?\d+)/.exec(await relay.send(`${over} if block ~ ~-1 ~ ${ground} if block ~ ~ ~ #minecraft:replaceable unless block ~ ~ ~ #minecraft:fire run setblock ~ ~ ~ minecraft:chest`));
      if (at) break;
    }
    if (!at) return null;
    for (let slot = 0; slot < slots.length && slot < SLOTS; slot++) await relay.send(`execute in minecraft:overworld run item replace block ${at[1]} ${at[2]} ${at[3]} container.${slot} with minecraft:${slots[slot]![0]} ${slots[slot]![1]}`);
    chestsSet.add(cellKey(Number(at[1]), Number(at[3])));
    return `${at[1]},${at[2]},${at[3]}`;
  };

  /** Chests for these slots at the first cells that take one. */
  const store = async (cells: Array<[number, number]>, slots: ReadonlyArray<[string, number]>): Promise<string[]> => {
    const placed: string[] = [];
    let from = 0;
    for (const [x, z] of cells) {
      if (from >= slots.length) break;
      const at = await chestAt(x, z, slots.slice(from, from + SLOTS));
      if (!at) continue;
      placed.push(at);
      from += SLOTS;
    }
    return placed;
  };

  let lastWord = 0;
  while (!stopping) {
    await sleep(2000);
    if (values["no-stores"]) continue;
    try {
      const towns = (await api<{ towns: TownView[] }>("/towns").catch(() => ({ towns: [] as TownView[] }))).towns;
      const districts = towns.flatMap((t) => t.districts.filter((d) => d.planId && d.rect && d.middle).map((d) => ({ town: t, d })));
      if (districts.length === 0) continue;
      const plans = new Map<string, PlanView>();
      const packages = new Map<string, WorkPackage[]>();
      for (const { d } of districts) {
        plans.set(d.planId!, (await api<{ plan: PlanView }>(`/plans/${d.planId}`)).plan);
        packages.set(d.planId!, (await api<{ packages: WorkPackage[] }>(`/packages?planId=${d.planId}`)).packages);
      }
      const boxes = [...packages.values()].flat().map((p) => p.box);
      for (const { town, d } of districts) {
        if (stopping) break;
        const plan = plans.get(d.planId!)!;
        // A plan whose plots have no place yet has no free ground to name.
        if (!plan.plots.some((p) => p.kind === "building" && p.origin)) continue;
        const baseKey = `${town.id}:${d.key}`;
        if (!state.bases[baseKey] && d.state === "fixed") {
          const [mx, mz] = [Math.round(d.middle![0]!), Math.round(d.middle![1]!)];
          const cells = chestCells(d.rect!, takenCells([...plans.values()], boxes, chestsSet), [mx, mz, mx, mz], 40, 24);
          const placed: string[] = [];
          for (const chest of BASE) {
            const got = await store(cells.filter(([x, z]) => !chestsSet.has(cellKey(x, z))), chest);
            placed.push(...got);
          }
          if (placed.length > 0 || (tries.get(baseKey) ?? 0) >= 10) {
            state.bases[baseKey] = placed;
            save();
            // ct32: the district is told its own store, through the planner: its manager and the
            // planning step that writes its builders' goals read it there, not in the world's places.
            if (placed.length > 0) {
              await fetch(`${values.planner}/api/towns/${town.id}/districts/${d.key}/store`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ chests: placed.map((c) => c.split(",").map(Number)) }),
                signal: AbortSignal.timeout(20_000)
              }).then((r) => (r.ok ? null : say(`store of ${d.title}: the planner did not take it (${r.status})`)), (e: Error) => say(`store of ${d.title}: the planner did not take it (${e.message})`));
            }
            say(`store of ${d.title} (${d.manager || "no manager"}): ${placed.length} chests at ${placed.map((c) => `(${c})`).join(" ") || "no free ground found"}`);
          } else tries.set(baseKey, (tries.get(baseKey) ?? 0) + 1);
        }
        for (const p of packages.get(d.planId!) ?? []) {
          if (stopping) break;
          // A foundation's fill is the dirt of the district's store (and what its digs give); the ground beside a site is for its building's chests.
          if (state.packages[p.id] || p.kind === "acceptance" || p.kind === "undo" || p.kind === "foundation" || (p.status !== "open" && p.status !== "claimed")) continue;
          const response = await fetch(`${values.planner}/api/packages/${p.id}/schematic`, { signal: AbortSignal.timeout(30_000) });
          if (!response.ok) continue;
          const structure = readSchematic(new Uint8Array(await response.arrayBuffer()));
          const bill = materialBill((function* () { for (const c of eachCell(structure)) yield c.state; })(), data);
          const slots = slotsOf(bill.items, stackSize);
          if (slots.length === 0) {
            state.packages[p.id] = [];
            save();
            continue;
          }
          const near: [number, number, number, number] = [p.box[0][0], p.box[0][2], p.box[1][0], p.box[1][2]];
          const cells = chestCells(d.rect!, takenCells([...plans.values()], boxes, chestsSet), near, NEAR_BOX, 16);
          const placed = await store(cells, slots);
          const n = (tries.get(p.id) ?? 0) + 1;
          tries.set(p.id, n);
          if (placed.length === 0 && n < 5) continue;
          state.packages[p.id] = placed;
          save();
          say(`${d.key}: ${p.kind} of ${p.plotKey}: ${slots.length} stacks of ${Object.keys(bill.items).length} items in ${placed.length} chests ${placed.map((c) => `(${c})`).join(" ") || "- no free ground within reach, given by command instead"}`);
        }
      }
      if (Date.now() - lastWord > 60_000) {
        lastWord = Date.now();
        const parts = districts.map(({ d }) => `${d.key} ${d.manager || "-"} ${d.progress.applied}/${d.progress.plots}${d.progress.failed ? ` (${d.progress.failed} failed)` : ""}`);
        say(`town ${towns[0]?.status ?? "?"}: ${parts.join("; ")}; ${relay.sent()} commands so far`);
      }
    } catch (error) {
      say(`stores: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  say(`ending: ${relay.sent()} commands sent`);
  await relay.close();
  logFile.end();
  return 0;
}

if (require.main === module) {
  main().then(
    (code) => process.exit(code),
    (error: unknown) => {
      console.error(error instanceof Error ? (error.stack ?? error.message) : error);
      process.exit(1);
    }
  );
}
