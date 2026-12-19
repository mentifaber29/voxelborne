import assert from "node:assert/strict";
import path from "node:path";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../../core/worldState";
import { buildHands, worldOf, type BodyBuildHands } from "../../body/buildHands";
import { holdIdle } from "../../body/holds";
import { TraceWriter, timestampForPath } from "../../eval/trace";
import { blockDataFor } from "../blockData";
import { blockState, exactState, formatBlockState, parseBlockState, sameGround } from "../blockState";
import { diffStructure } from "../diff";
import { describeBuild, executeBuild, type BuildOptions, type BuildReport } from "../execute";
import { commandStateSetter } from "../stateSetter";
import { materialBill } from "../materials";
import { cellIndex, eachCell, structureFrom, type Structure } from "../schematic";
import type { Site } from "./site";

/**
 * What the build's server tests share (round w2): a structure from a few cells, the materials of
 * its bill, a build with the hands' trace, and the checks every test makes afterwards. The checks
 * are the owner's rules: clicked as a player (looking at the point, within reach), no helper block
 * left anywhere, the bot back down on the ground, and the structure there cell for cell.
 */

export const data = blockDataFor();

export function cells(size: Vec3Like, map: Record<string, string>): Structure {
  return structureFrom(size, data.dataVersion, (x, y, z) => (map[`${x},${y},${z}`] ? parseBlockState(map[`${x},${y},${z}`]) : blockState("air")));
}

/**
 * What a builder always carries (the owner: standard kit): the water bucket that breaks a fall and
 * lets it drop off a high wall, and a pickaxe and a shovel, which the body's dig picks from by the
 * block (helpers of dirt come down faster, a wrong block of stone at all).
 *
 * old1 (docs/phases/old1.md): the kit was older than two of the owner's rules for what the bot always carries, and with the
 * reflexes on the body made up for it out of the bill:
 * - the crafting table of the base kit (19g, the owner's word of 2026-12-03: "He should always have a crafting table with him
 *   in his base kit"; src/body/tableKit.ts). Without it 19g4's `spend` keeps the last 4 planks' worth of wood from the hands
 *   (buildHands.ts place: "no oak_planks ... beyond the wood kept"), and a test that gives the bill and one spare ends three
 *   planks short;
 * - the spare pickaxe (7p, the owner's word of 2026-11-22: a spare pickaxe always carried; earlyGear.ts PICKAXES_KEPT 2).
 *   With one, the quiet moment makes a stone one of 3 of the bill's cobblestone (packages.itest: "you lack cobblestone 1"
 *   at a house's start, the bill and two given).
 */
export const KIT: Record<string, number> = { water_bucket: 1, diamond_pickaxe: 2, diamond_shovel: 1, crafting_table: 1 };

/** The bill of what is still to place, a spare of each, the kit, and whatever else the test wants carried. */
export async function giveFor(site: Site, structure: Structure, origin: Vec3Like, extra: Record<string, number> = {}): Promise<void> {
  const diff = diffStructure(structure, origin, worldOf(site.bot), data);
  const bill = materialBill(diff.cells.filter((c) => c.action === "place" || c.action === "replace").map((c) => c.target), data);
  const items: Record<string, number> = { ...KIT, ...extra };
  for (const [item, n] of Object.entries(bill.items)) items[item] = (items[item] ?? 0) + n + 1;
  await site.give(items);
}

export interface RunOptions {
  timeoutMs?: number;
  /**
   * The body's reflexes on, as in the agent (they fight, eat, flee, and catch a fall with the
   * water bucket, which a planned drop needs); the hands wait for them. Default on.
   */
  reflexes?: boolean;
  /** Day kept and mobs cleared every 20 s. Default on. */
  quiet?: boolean;
  /** Stops the build when this says so, with that reason (night falls, the owner). */
  stopWhen?: (events: Array<Record<string, unknown>>) => string | null;
  /** Called with the trace's events as they come (a test that summons a zombie at some point). */
  onEvent?: (event: Record<string, unknown>, events: Array<Record<string, unknown>>) => void;
  /** The build's progress, step by step (a long run prints a line a minute). */
  onProgress?: BuildOptions["onProgress"];
  hands?: BodyBuildHands;
  /** Placing by look and click alone, without setting states by command (the way without RCON). Default off. */
  directional?: boolean;
  /** What the build does not need put away mid-build (BuildHandsOptions.stash, w2d). */
  stash?: () => Promise<void>;
}

export interface Run {
  report: BuildReport;
  events: Array<Record<string, unknown>>;
  trace: string;
  /** The bot's lowest health during the build, and whether it died. */
  lowestHealth: number;
  died: boolean;
}

let runs = 0;

/** The idle routines' hold while a test's build runs, as BuildTools holds them. */
const BUILD_TEST_HOLD = "a build runs";

export async function runBuild(site: Site, structure: Structure, origin: Vec3Like, options: RunOptions = {}): Promise<Run> {
  // The server and the process in the name: runs on several servers start in the same second.
  const trace = new TraceWriter(path.resolve(__dirname, "..", "..", "..", "runs", `${timestampForPath()}_build-itest_s${process.env.MC_SERVER ?? "1"}-${process.pid}-${++runs}.jsonl`));
  const events: Array<Record<string, unknown>> = [];
  const stop = new AbortController();
  const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(options.timeoutMs ?? 15 * 60_000)]);
  const region = { min: origin, max: { x: origin.x + structure.size.x - 1, y: origin.y + structure.size.y - 1, z: origin.z + structure.size.z - 1 } };
  const hands =
    options.hands ??
    buildHands(site.body.context(signal), {
      data,
      region,
      settled: () => site.body.settled(),
      cleanup: () => site.body.context(AbortSignal.timeout(5 * 60_000)),
      // The owner's rule (2026-11-18 evening): a plain click, then the state by command, here the site's RCON.
      ...(options.directional ? {} : { setState: commandStateSetter((command) => site.cmd(command)) }),
      ...(options.stash ? { stash: options.stash } : {}),
      log: (event) => {
        events.push(event);
        trace.write(String(event.type), event);
        options.onEvent?.(event, events);
        const why = options.stopWhen?.(events);
        if (why && !stop.signal.aborted) stop.abort(why);
      }
    });
  console.log(`hands' trace: ${trace.filePath}`);
  let lowestHealth = site.bot.health;
  let died = false;
  const onHealth = (): void => {
    lowestHealth = Math.min(lowestHealth, site.bot.health);
  };
  const onDeath = (): void => {
    died = true;
  };
  site.bot.on("health", onHealth);
  site.bot.on("death", onDeath);
  const quiet = options.quiet === false ? () => undefined : site.keepQuiet();
  const reflexes = options.reflexes ?? true;
  // The hold BuildTools sets while a build runs (src/build/agentTools.ts, src/body/holds.ts): the line's
  // chores between programs (5s's junk, 5l's cleanup and gathering, 6f, 6j, 6k) wait for the build's
  // end, as in the agent. Without it, the coordinator's review of the merge: in undo.itest's full
  // inventory, 5s's junk threw the gravel (spoil) off the platform while the hands put it into the chests.
  holdIdle(site.bot, BUILD_TEST_HOLD, true);
  if (reflexes) site.body.reflexes.start();
  try {
    const report = await executeBuild(structure, origin, hands, data, { signal, onProgress: options.onProgress });
    console.log(describeBuild(report));
    return { report, events, trace: trace.filePath, lowestHealth, died };
  } finally {
    if (reflexes) site.body.reflexes.stop();
    holdIdle(site.bot, BUILD_TEST_HOLD, false);
    quiet();
    site.bot.off("health", onHealth);
    site.bot.off("death", onDeath);
    if (!options.hands) hands.release();
  }
}

/** Every cell of the box against the structure: what differs, as text. */
export function differences(site: Site, structure: Structure, origin: Vec3Like): string[] {
  const diff = diffStructure(structure, origin, worldOf(site.bot), data);
  return diff.cells.map((c) => `${c.action} (${c.pos.x - origin.x},${c.pos.y - origin.y},${c.pos.z - origin.z}): want ${formatBlockState(c.target, { namespaced: false })}, have ${formatBlockState(c.world, { namespaced: false })}`);
}

export function assertBuilt(site: Site, structure: Structure, origin: Vec3Like, run: Run): void {
  const wrong = differences(site, structure, origin);
  assert.deepEqual(wrong, [], `left to do:\n${wrong.join("\n")}\n${describeBuild(run.report)}\ntrace: ${run.trace}`);
}

/** As a player: every click looking at its point (within 2 degrees) and within the 4.5 a player reaches. */
export function assertClickedAsAPlayer(run: Run): void {
  const clicks = run.events.filter((e) => e.type === "click");
  assert.ok(clicks.length > 0, "the hands clicked");
  const off = clicks.filter((c) => Number(c.lookAngle) > 2 || Number(c.distance) > 4.5);
  assert.deepEqual(off, [], "a click not looked at, or out of reach");
}

/** Cells of the site holding a helper block (dirt), or water a drop left, where the structure wants none. */
export function helpersLeft(site: Site, structure: Structure, origin: Vec3Like, helper = "dirt"): Vec3Like[] {
  return [...leftOf(site, structure, origin, helper), ...leftOf(site, structure, origin, "water")];
}

function leftOf(site: Site, structure: Structure, origin: Vec3Like, helper: string): Vec3Like[] {
  const out: Vec3Like[] = [];
  const lo = site.at(-24, -1, -24);
  const hi = site.at(24, 40, 24);
  for (let x = lo.x; x <= hi.x; x++) {
    for (let y = lo.y; y <= hi.y; y++) {
      for (let z = lo.z; z <= hi.z; z++) {
        const b = site.bot.blockAt(new Vec3(x, y, z));
        if (b?.name !== helper) continue;
        // Water that flows from no source drains by itself (a planned drop's, the bucket taken up
        // again): only a source is water left behind.
        if (helper === "water" && Number(b.getProperties().level ?? 0) !== 0) continue;
        const l = { x: x - origin.x, y: y - origin.y, z: z - origin.z };
        const inBox = l.x >= 0 && l.y >= 0 && l.z >= 0 && l.x < structure.size.x && l.y < structure.size.y && l.z < structure.size.z;
        // Dirt where the structure wants grass is the grass to come (sameGround), no helper.
        if (inBox && sameGround(structure.palette[structure.cells[cellIndex(structure.size, l.x, l.y, l.z)]].name, helper)) continue;
        out.push({ x, y, z });
      }
    }
  }
  return out;
}

/**
 * Down again: on the ground, not on the structure above its first layer, and not on a helper. The
 * structure's own ground (dirt and grass, a hill the house stands on) is ground.
 */
export function assertDown(site: Site, structure: Structure, origin: Vec3Like, ground: (p: Vec3Like) => boolean = () => true): void {
  const p = site.bot.entity.position;
  const feet = { x: Math.floor(p.x), y: Math.floor(p.y + 0.2), z: Math.floor(p.z) };
  const under = site.bot.blockAt(new Vec3(feet.x, feet.y - 1, feet.z));
  assert.ok(site.bot.entity.onGround, `the bot stands (at ${feet.x}, ${feet.y}, ${feet.z})`);
  const l = { x: feet.x - origin.x, y: feet.y - 1 - origin.y, z: feet.z - origin.z };
  const inBox = l.x >= 0 && l.y >= 0 && l.z >= 0 && l.x < structure.size.x && l.y < structure.size.y && l.z < structure.size.z;
  const wanted = inBox ? structure.palette[structure.cells[cellIndex(structure.size, l.x, l.y, l.z)]].name : "air";
  assert.ok(under?.name !== "dirt" || sameGround(wanted, "dirt"), "not on a helper block");
  const onTheBuild = inBox && l.y >= 1 && wanted !== "air" && !sameGround(wanted, "dirt");
  assert.ok(!onTheBuild, `not up on the structure: on ${under?.name} at (${feet.x}, ${feet.y - 1}, ${feet.z})`);
  assert.ok(ground(feet), `on the ground the test expects, at (${feet.x}, ${feet.y}, ${feet.z})`);
}

export function assertTidy(site: Site, structure: Structure, origin: Vec3Like, run: Run): void {
  assertBuilt(site, structure, origin, run);
  assertClickedAsAPlayer(run);
  assert.deepEqual(helpersLeft(site, structure, origin), [], "no helper block left, nor water");
  assert.equal(run.died, false, "the bot did not die");
  assert.ok(site.bot.inventory.items().some((i) => i.name === "water_bucket"), "the water bucket full again");
}


/**
 * Cells whose block stands but not in exactly the structure's state (w2b): every written property,
 * a stair's shape too, and a bare name as its default. Empty after a build with a state setter.
 */
export function notExact(site: Site, structure: Structure, origin: Vec3Like): string[] {
  const out: string[] = [];
  const defaults = (name: string) => data.defaults?.(name) ?? null;
  for (const c of eachCell(structure)) {
    const b = site.bot.blockAt(new Vec3(origin.x + c.x, origin.y + c.y, origin.z + c.z));
    if (!b || b.name !== c.state.name) continue;
    const have = { name: b.name, properties: Object.fromEntries(Object.entries(b.getProperties()).map(([k, v]) => [k, String(v)])) };
    const want = exactState(c.state, have, defaults);
    if (want) out.push(`(${c.x},${c.y},${c.z}) ${formatBlockState(have, { namespaced: false })} for ${formatBlockState(c.state, { namespaced: false })}`);
  }
  return out;
}
