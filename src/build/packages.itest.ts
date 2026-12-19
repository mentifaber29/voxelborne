// Round w5: the planner with agents as its world, on the server. The pipeline's settlement planner runs
// as its own process with PIPELINE_PLANNER_PLACEMENT=agents and a hut drafter in place of /v1
// (pipeline/tools/agents_planner.py: no model, no key). It surveys and captures the test site
// through this side's world API, read by an observer bot; it plans two small houses and the road
// between them, and hands every last step to agents as a work package: the houses' prepared
// ground, the houses, the road. A bot takes the packages with the tools as the loop calls them
// (work_packages, take_package, wait_build), builds them in survival with the materials the harness
// gives, and its progress goes back into the planner, until the planner has every plot applied.
//
// Needs a running server (MC_SERVER, npm run servers:up) and the pipeline's Python: PIPELINE_PYTHON,
// or pipeline/.venv. Skipped without the Python.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import mineflayer, { type Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { worldOf } from "../body/buildHands";
import { inventoryCount } from "../body/items";
import type { Vec3Like } from "../core/worldState";
import { loadEvalConfig } from "../eval/config";
import { TraceWriter, timestampForPath } from "../eval/trace";
import { compareForBuild, formatBlockState, isUnseen, type BlockState } from "./blockState";
import { diffStructure } from "./diff";
import { StructureLibrary } from "./library";
import { materialBill } from "./materials";
import { PackageTools } from "./packageTools";
import { PlannerClient, originOf, type WorkPackage } from "./planner";
import { eachCell, type Structure } from "./schematic";
import { KIT, data } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";
import { botWorldReader, startWorldApi, type WorldApiServer } from "./worldApi";
import { pipelinePython } from "./pipelinePaths";

const ROOT = path.resolve(__dirname, "..", "..");
const PYTHON = pipelinePython();
const skip = fs.existsSync(PYTHON) ? false : `no Python for the planner at ${PYTHON} (set PIPELINE_PYTHON)`;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

let site: Site;
let eye: Bot | null = null;
let worldApi: WorldApiServer | null = null;
let planner: ChildProcess | null = null;
let plannerUrl = "";

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(port));
    });
  });
}

/** The planner's eyes: a bot in spectator mode above the site, whose loaded chunks the world API reads. */
async function openEye(): Promise<Bot> {
  const config = loadEvalConfig();
  const bot = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username: "PlannerEye", auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
  bot.on("error", () => undefined);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the observer bot did not spawn within 30 s")), 30_000);
    bot.once("spawn", () => (clearTimeout(timer), resolve()));
    bot.once("kicked", (reason) => (clearTimeout(timer), reject(new Error(`the observer bot was kicked: ${JSON.stringify(reason)}`))));
  });
  await site.cmd("gamemode spectator PlannerEye");
  await site.cmd(`execute in minecraft:overworld run tp PlannerEye ${site.origin.x} ${site.origin.y + 30} ${site.origin.z}`);
  return bot;
}

async function startPlanner(world: string, trace: string): Promise<string> {
  const port = await freePort();
  const env: NodeJS.ProcessEnv = {};
  // Only what the planner needs: no provider key of this process reaches it.
  for (const [k, v] of Object.entries(process.env)) if (!/KEY|TOKEN|SECRET/i.test(k)) env[k] = v;
  Object.assign(env, {
    PYTHONPATH: path.join(ROOT, "pipeline", "src"),
    PYTHONUNBUFFERED: "1",
    // Small boxes round each house: the site in the sky is 49 across.
    PIPELINE_PLANNER_TERRAFORM_CLEANUP_HALO: "2",
    PIPELINE_PLANNER_TERRAFORM_TREE_CAPTURE_HALO: "2",
    PIPELINE_PLANNER_TERRAFORM_CANOPY_CLEARANCE: "12",
    PIPELINE_PLANNER_PACKAGE_POLL_SECONDS: "1",
    PIPELINE_PLANNER_MAX_PARALLEL_BUILDS: "3"
  });
  const log = fs.createWriteStream(trace.replace(/\.jsonl$/, "-planner.log"));
  planner = spawn(PYTHON, [path.join(ROOT, "pipeline", "tools", "agents_planner.py"), "--port", String(port), "--world", world], { env, cwd: path.join(ROOT, "pipeline") });
  planner.stdout?.pipe(log);
  planner.stderr?.pipe(log);
  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      if ((await fetch(`${url}/api/health`)).ok) return url;
    } catch {
      // not up yet
    }
    if (planner.exitCode !== null) throw new Error(`the planner exited with ${planner.exitCode}; see ${trace.replace(/\.jsonl$/, "-planner.log")}`);
    if (Date.now() > deadline) throw new Error("the planner did not answer within 60 s");
    await sleep(300);
  }
}

async function api<T>(method: string, route: string, body?: unknown): Promise<T> {
  const response = await fetch(`${plannerUrl}/api${route}`, { method, ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const text = await response.text();
  assert.ok(response.ok, `${method} ${route}: HTTP ${response.status} ${text}`);
  return JSON.parse(text) as T;
}

interface PlanView {
  id: string;
  status: string;
  plots: Array<{ key: string; kind: string; status: string; statusDetail: string; origin: number[] | null }>;
}

/** The items the cells of a package still to place need, beyond what the bot carries. */
function lacking(bot: Bot, structure: Structure, origin: Vec3Like): Record<string, number> {
  const diff = diffStructure(structure, origin, worldOf(bot), data);
  const bill = materialBill(diff.cells.filter((c) => c.action === "place" || c.action === "replace").map((c) => c.target), data);
  const out: Record<string, number> = {};
  for (const [item, n] of Object.entries(bill.items)) if (n > inventoryCount(bot, item)) out[item] = n - inventoryCount(bot, item);
  return out;
}

let trace: TraceWriter;
const events: Array<Record<string, unknown>> = [];

before(async () => {
  if (skip) return;
  site = await openSite("PackageBot");
  trace = new TraceWriter(path.resolve(ROOT, "runs", `${timestampForPath()}_packages-itest_s${process.env.MC_SERVER ?? "1"}-${process.pid}.jsonl`));
  console.log(`trace: ${trace.filePath}`);
  const o = site.origin;
  eye = await openEye();
  const reader = botWorldReader(eye, data);
  for (let i = 0; i < 100 && !(reader.loaded(o.x - 40, o.z - 40) && reader.loaded(o.x + 40, o.z + 40)); i++) await sleep(200);
  worldApi = await startWorldApi({ reader, data, log: (e) => trace.write(String(e.type), e) });
  plannerUrl = await startPlanner(worldApi.url, trace.filePath);
  console.log(`world API ${worldApi.url}, planner ${plannerUrl}`);
});

after(async () => {
  planner?.kill();
  await worldApi?.close();
  eye?.quit();
  // The stone that held a test's water in, outside the site's own reset (w5d).
  for (const [a, b] of waterEnds) await site?.cmd(`execute in minecraft:overworld run fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} minecraft:air`).catch(() => undefined);
  await site?.reset().catch(() => undefined);
  await site?.close();
});

beforeEach(async () => {
  await site.reset();
  events.length = 0;
});

/** Natural ground on the site: grass on dirt, and a mound of grass 3 by 3 where the west house goes. */
async function layGround(): Promise<void> {
  const fill = (a: Vec3Like, b: Vec3Like, block: string): Promise<string> => site.cmd(`execute in minecraft:overworld run fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${block}`);
  await fill(site.at(-24, -4, -24), site.at(24, -2, 24), "minecraft:dirt");
  await fill(site.at(-24, -1, -24), site.at(24, -1, 24), "minecraft:grass_block");
  await fill(site.at(-11, 0, -5), site.at(-9, 0, -3), "minecraft:grass_block");
}

/**
 * w5d: water across the whole site from north to south at `x0`..`x1` east of the origin, three
 * deep. Its ends are held by stone one cell beyond the settlement's ground (z ±25), so no road can
 * go round it; `after` takes that stone away again.
 */
interface Water {
  x0: number;
  x1: number;
}
const WATER_REACH = 24;
const waterEnds: Array<[Vec3Like, Vec3Like]> = [];
async function layWater(water: Water): Promise<void> {
  const fill = (a: Vec3Like, b: Vec3Like, block: string): Promise<string> => site.cmd(`execute in minecraft:overworld run fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${block}`);
  for (const z of [-WATER_REACH - 1, WATER_REACH + 1]) {
    const end: [Vec3Like, Vec3Like] = [site.at(water.x0 - 1, -4, z), site.at(water.x1 + 1, -1, z)];
    waterEnds.push(end);
    await fill(end[0], end[1], "minecraft:stone");
  }
  await fill(site.at(water.x0, -3, -WATER_REACH), site.at(water.x1, -1, WATER_REACH), "minecraft:water");
}
function inWater(water: Water): (x: number, y: number, z: number) => boolean {
  const o = site.origin;
  return (x, y, z) => x >= o.x + water.x0 && x <= o.x + water.x1 && z >= o.z - WATER_REACH && z <= o.z + WATER_REACH && y >= o.y - 3 && y <= o.y - 1;
}

/** The columns of `water` whose top cell (y -1) is now built over, with what is under it. */
function decked(water: Water): Array<{ x: number; z: number; top: string; under: string }> {
  const o = site.origin;
  const out: Array<{ x: number; z: number; top: string; under: string }> = [];
  for (let x = o.x + water.x0; x <= o.x + water.x1; x++) {
    for (let z = o.z - WATER_REACH; z <= o.z + WATER_REACH; z++) {
      const top = site.bot.blockAt(new Vec3(x, o.y - 1, z))?.name ?? "unknown";
      if (top !== "water" && top !== "air") out.push({ x, z, top, under: site.bot.blockAt(new Vec3(x, o.y - 2, z))?.name ?? "unknown" });
    }
  }
  return out;
}

/** A settlement over the whole site, its plots, released. */
async function plan(plots: Array<[string, number]>, roads: boolean): Promise<PlanView> {
  const o = site.origin;
  const created = await api<{ settlement: { id: string }; plan: { id: string } }>("POST", "/settlements", { name: "w5 hamlet", origin: [o.x - 24, o.z - 24], size: [49, 49], source: "world" });
  const planId = created.plan.id;
  for (const [key, x] of plots) {
    await api("POST", `/plans/${planId}/plots`, { key, prompt: "a small stone house", size: [5, 5, 5], grade_y: 1, anchor: [o.x + x, o.z - 4], clearance: 2 });
  }
  if (roads) {
    await api("PATCH", `/plans/${planId}`, { road_style: { surface: "minecraft:cobblestone", width: 2, slab: "minecraft:cobblestone_slab", stairs: "minecraft:cobblestone_stairs", slope_mode: "blocks", edge: "", lamp: "" } });
    await api("POST", `/plans/${planId}/roads`);
  }
  const released = await api<{ plan: PlanView }>("POST", `/plans/${planId}/release`);
  console.log(released.plan.plots.map((p) => `${p.key} (${p.kind}) at ${JSON.stringify(p.origin)}`).join("; "));
  return released.plan;
}

function packageTools(client: PlannerClient): PackageTools {
  return new PackageTools({
    body: site.body,
    data,
    library: new StructureLibrary(),
    planner: client,
    agent: site.bot.username,
    reportEveryMs: 5_000,
    log: (e) => {
      events.push(e);
      trace.write(String(e.type), e);
    }
  });
}

interface Built {
  pkg: WorkPackage;
  structure: Structure;
  seconds: number;
}

/**
 * The agent's side, as the loop calls the tools: the open packages one after the other, the
 * harness giving what each lacks, until `done` says the planner has what the test waits for.
 */
async function buildPackages(tools: PackageTools, client: PlannerClient, done: () => Promise<boolean>, minutes: number, afterTake?: (pkg: WorkPackage) => Promise<void>): Promise<{ built: Built[]; lowestHealth: number }> {
  const built: Built[] = [];
  const quiet = site.keepQuiet();
  site.body.reflexes.start();
  let lowestHealth = site.bot.health;
  const onHealth = (): void => void (lowestHealth = Math.min(lowestHealth, site.bot.health));
  site.bot.on("health", onHealth);
  try {
    const deadline = Date.now() + minutes * 60_000;
    for (;;) {
      assert.ok(Date.now() < deadline, `the packages were built within ${minutes} minutes`);
      if (await done()) break;
      const open = await client.packages({ status: ["open"] });
      if (open.length === 0) {
        await sleep(1_000);
        continue;
      }
      console.log(await tools.execute("work_packages", {}));
      const next = open[0];
      const structure = await client.target(next);
      // The harness gives what the package needs and the bot lacks (gathering is another task).
      const give = Object.fromEntries(Object.entries(lacking(site.bot, structure, originOf(next))).map(([k, n]) => [k, n + 2]));
      if (Object.keys(give).length > 0) await site.give(give);
      const taken = Date.now();
      const answer = await tools.execute("take_package", { id: next.id });
      console.log(answer);
      assert.doesNotMatch(answer, /^Error/);
      await afterTake?.(next);
      let status = "";
      for (let i = 0; i < 40 && tools.build.running; i++) status = await tools.execute("wait_build", { seconds: 60 });
      console.log(status);
      assert.match(status, new RegExp(`Package ${next.id} \\(${next.kind} of ${next.plotKey}\\) is built, and the planner has it`));
      built.push({ pkg: next, structure, seconds: Math.round((Date.now() - taken) / 1000) });
    }
  } finally {
    site.bot.off("health", onHealth);
    site.body.reflexes.stop();
    quiet();
  }
  return { built, lowestHealth };
}

/** Every package's target, the later over the earlier where their boxes overlap. */
function wanted(built: Built[]): Map<string, BlockState> {
  const want = new Map<string, BlockState>();
  for (const b of built) {
    const origin = originOf(b.pkg);
    // A cell the package leaves as is (w5c) is not its to want.
    for (const c of eachCell(b.structure)) if (!isUnseen(c.state)) want.set(`${origin.x + c.x},${origin.y + c.y},${origin.z + c.z}`, c.state);
  }
  return want;
}

/** The cells of `want` the world does not show (grass and dirt the same, as the build counts them). */
function differing(want: Map<string, BlockState>): string[] {
  const look = worldOf(site.bot);
  const wrong: string[] = [];
  for (const [key, state] of want) {
    const [x, y, z] = key.split(",").map(Number);
    const have = look({ x, y, z });
    if (!have || compareForBuild(state, have) === "different") wrong.push(`(${key}): want ${formatBlockState(state)}, have ${have ? formatBlockState(have) : "unknown"}`);
  }
  return wrong;
}

/**
 * As a player: every click looked at and in reach; no helper (dirt) or water a package did not
 * want (`natural`: water the test laid, w5d); alive and standing.
 */
function assertAsAPlayer(want: Map<string, BlockState>, natural: (x: number, y: number, z: number) => boolean = () => false): void {
  const o = site.origin;
  const clicks = events.filter((e) => e.type === "click");
  assert.ok(clicks.length > 0);
  assert.deepEqual(clicks.filter((c) => Number(c.lookAngle) > 2 || Number(c.distance) > 4.5), [], "a click not looked at, or out of reach");
  const helpers: string[] = [];
  for (let x = o.x - 24; x <= o.x + 24; x++) {
    for (let y = o.y; y <= o.y + 20; y++) {
      for (let z = o.z - 24; z <= o.z + 24; z++) {
        const name = site.bot.blockAt(new Vec3(x, y, z))?.name;
        if (name === "water" && natural(x, y, z)) continue;
        if ((name === "dirt" || name === "water") && !(want.get(`${x},${y},${z}`) && compareForBuild(want.get(`${x},${y},${z}`)!, { name, properties: {} }) !== "different")) helpers.push(`${name} at (${x}, ${y}, ${z})`);
      }
    }
  }
  assert.deepEqual(helpers, [], "no helper block left, nor water");
  assert.ok(site.bot.health > 0, "alive");
  assert.ok(site.bot.entity.onGround, "standing");
}

/**
 * Every plot ended, and the settlement's last round done. old1 (docs/phases/old1.md): since w17 (the owner after the village run
 * of 2026-11-30; the planner's orchestrator.py `_hand_out_acceptance`) a plan whose plots have all ended hands out an acceptance
 * package for each building and road it applied, and the settlement is finished only with them (PackageTools holds the agent's
 * finish till then). Before, this stopped at the plots and left those packages open: "no package left over" failed, and the
 * next test's loop took them. A plan with a plot applied waits until its acceptance packages are there, then until none is open.
 */
const allApplied = (planId: string) => async (): Promise<boolean> => {
  const plots = (await api<{ plan: PlanView }>("GET", `/plans/${planId}`)).plan.plots;
  if (!plots.every((p) => p.status === "applied" || p.status === "failed")) return false;
  const all = await new PlannerClient({ baseUrl: plannerUrl }).packages({ status: ["open", "claimed", "built", "failed", "cancelled"], planId });
  const handedOut = all.some((p) => p.kind === "acceptance") || !plots.some((p) => p.status === "applied");
  return handedOut && !all.some((p) => p.status === "open" || p.status === "claimed");
};

describe("the planner with agents as its world (w5)", { skip }, () => {
  test("two small houses and the road between them, planned by the planner and built from its packages", { timeout: 40 * 60_000 }, async () => {
    const started = Date.now();
    await layGround();
    const released = await plan([["west", -10], ["east", 10]], true);
    const planId = released.id;
    assert.deepEqual(released.plots.filter((p) => p.kind === "building").map((p) => p.key), ["west", "east"]);
    assert.ok(released.plots.some((p) => p.kind === "road"), "a road between them");

    const client = new PlannerClient({ baseUrl: plannerUrl });
    await site.give({ ...KIT, dirt: 64 });
    const { built, lowestHealth } = await buildPackages(packageTools(client), client, allApplied(planId), 35);

    // The planner has it all: every plot applied by the bot, every package built. old1: since w17 a plot built and then
    // accepted says the acceptance's words (orchestrator.py _package_built: "accepted by <agent>: <n> set right").
    const after = (await api<{ plan: PlanView }>("GET", `/plans/${planId}`)).plan;
    for (const p of after.plots) assert.equal(p.status, "applied", `${p.key}: ${p.statusDetail}`);
    for (const p of after.plots) assert.match(p.statusDetail, new RegExp(`^(built by ${site.bot.username}: \\d+ placed|accepted by ${site.bot.username}: \\d+ set right|nothing to build, the world shows it)$`), p.key);
    assert.deepEqual(await client.packages({ status: ["open", "claimed", "failed", "cancelled"] }), [], "no package left over");
    console.log(`built in ${Math.round((Date.now() - started) / 1000)} s: ${built.map((b) => `${b.pkg.kind} of ${b.pkg.plotKey} (${b.seconds} s)`).join(", ")}`);
    assert.ok(built.some((b) => b.pkg.kind === "foundation" && b.pkg.plotKey === "west"), "the west house's mound was a foundation package");
    assert.equal(built.filter((b) => b.pkg.kind === "building").length, 2, "two houses");
    assert.ok(built.some((b) => b.pkg.kind === "road"), "the road");
    const reports = events.filter((e) => e.type === "package_report");
    assert.ok(reports.some((e) => e.state === "building"), "progress went back while building");

    const want = wanted(built);
    const wrong = differing(want);
    assert.deepEqual(wrong.slice(0, 20), [], `${wrong.length} cells differ`);
    assertAsAPlayer(want);
    console.log(`lowest health ${lowestHealth}; ${events.filter((e) => e.type === "click").length} clicks; ${reports.length} reports to the planner`);
  });

  // w5d, settlement run 8: a road over water two wide came to the paver as land and failed its plot.
  test("a road across a stream two wide: decked by the road itself, the water under it", { timeout: 30 * 60_000 }, async () => {
    const started = Date.now();
    await layGround();
    const stream: Water = { x0: -1, x1: 0 };
    await layWater(stream);
    const released = await plan([["west", -10], ["east", 10]], true);
    const planId = released.id;
    assert.ok(released.plots.some((p) => p.kind === "road"), "a road between them");
    assert.deepEqual(released.plots.filter((p) => p.kind === "bridge").map((p) => p.key), [], "no bridge for two cells");

    const client = new PlannerClient({ baseUrl: plannerUrl });
    await site.give({ ...KIT, dirt: 64 });
    const { built } = await buildPackages(packageTools(client), client, allApplied(planId), 25);

    const after = (await api<{ plan: PlanView }>("GET", `/plans/${planId}`)).plan;
    for (const p of after.plots) assert.equal(p.status, "applied", `${p.key}: ${p.statusDetail}`);
    assert.ok(built.some((b) => b.pkg.kind === "road"), "the road was a package");
    const deck = decked(stream);
    console.log(`built in ${Math.round((Date.now() - started) / 1000)} s: ${built.map((b) => `${b.pkg.kind} of ${b.pkg.plotKey} (${b.seconds} s)`).join(", ")}; the deck ${JSON.stringify(deck)}`);
    assert.ok(deck.length >= 2, "the road crosses the stream on a deck");
    assert.deepEqual(deck.filter((d) => d.under !== "water"), [], "the water still under the deck");
    const want = wanted(built);
    const wrong = differing(want);
    assert.deepEqual(wrong.slice(0, 20), [], `${wrong.length} cells differ`);
    assertAsAPlayer(want, inWater(stream));
  });

  test("a road across a pond eight wide: a bridge package, the road on both banks", { timeout: 30 * 60_000 }, async () => {
    const started = Date.now();
    await layGround();
    const pond: Water = { x0: -4, x1: 3 };
    await layWater(pond);
    const released = await plan([["west", -14], ["east", 14]], true);
    const planId = released.id;
    const bridges = released.plots.filter((p) => p.kind === "bridge");
    assert.equal(bridges.length, 1, `one bridge plot: ${released.plots.map((p) => `${p.key} (${p.kind})`).join(", ")}`);

    const client = new PlannerClient({ baseUrl: plannerUrl });
    await site.give({ ...KIT, dirt: 64 });
    const { built } = await buildPackages(packageTools(client), client, allApplied(planId), 25);

    const after = (await api<{ plan: PlanView }>("GET", `/plans/${planId}`)).plan;
    for (const p of after.plots) assert.equal(p.status, "applied", `${p.key}: ${p.statusDetail}`);
    assert.ok(built.some((b) => b.pkg.kind === "bridge"), "the bridge was a package");
    assert.ok(built.some((b) => b.pkg.kind === "road"), "and the road on the banks");
    const deck = decked(pond);
    console.log(`built in ${Math.round((Date.now() - started) / 1000)} s: ${built.map((b) => `${b.pkg.kind} of ${b.pkg.plotKey} (${b.seconds} s)`).join(", ")}; ${deck.length} columns of the pond decked`);
    // The whole width of the pond under the deck, with the water still under it.
    for (let dx = pond.x0; dx <= pond.x1; dx++) assert.ok(deck.some((d) => d.x === site.origin.x + dx), `the deck crosses x ${site.origin.x + dx}`);
    assert.deepEqual(deck.filter((d) => d.under !== "water"), [], "the water still under the deck");
    const want = wanted(built);
    const wrong = differing(want);
    assert.deepEqual(wrong.slice(0, 20), [], `${wrong.length} cells differ`);
    assertAsAPlayer(want, inWater(pond));
  });

  test("a house built from its packages, then undone by a package: the ground as before, the mound back", { timeout: 30 * 60_000 }, async () => {
    const started = Date.now();
    await layGround();
    const released = await plan([["lone", -10]], false);
    const planId = released.id;
    const client = new PlannerClient({ baseUrl: plannerUrl });
    const tools = packageTools(client);
    await site.give({ ...KIT, dirt: 64 });
    // w5c: right after the house is taken, a hole under it, inside the build's box (its ground
    // is four deep at y 146 to 149): not the planner's change, so not the package's work.
    const builds = (await api<{ builds: Array<{ applyBox: number[][] }> }>("GET", `/plans/${planId}/builds`)).builds;
    const hole: Vec3Like[] = [];
    const first = await buildPackages(tools, client, allApplied(planId), 20, async (pkg) => {
      if (pkg.kind !== "building") return;
      const c = { x: Math.floor((pkg.box[0][0] + pkg.box[1][0]) / 2), z: Math.floor((pkg.box[0][2] + pkg.box[1][2]) / 2) };
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const y of [146, 147]) hole.push({ x: c.x + dx, y, z: c.z + dz });
      await site.cmd(`execute in minecraft:overworld run fill ${c.x - 1} 146 ${c.z - 1} ${c.x + 1} 147 ${c.z + 1} minecraft:air`);
    });
    // old1: and the house's acceptance, the settlement's last round (w17).
    assert.deepEqual(first.built.map((b) => b.pkg.kind), ["foundation", "building", "acceptance"]);
    const house = first.built[1];
    const apply = builds[0]?.applyBox ?? (await api<{ builds: Array<{ applyBox: number[][] }> }>("GET", `/plans/${planId}/builds`)).builds[0].applyBox;
    assert.ok(hole.length === 18 && hole.every((p) => p.y >= apply[0][1] && p.y <= apply[1][1]), "the hole is inside the build's box");
    assert.ok(hole.every((p) => site.bot.blockAt(new Vec3(p.x, p.y, p.z))?.name === "air"), "the hole is not filled");
    // The package is the house and what its foundation changed, not the whole box.
    const vol = (b: number[][]): number => (b[1][0] - b[0][0] + 1) * (b[1][1] - b[0][1] + 1) * (b[1][2] - b[0][2] + 1);
    console.log(`the house's package: ${house.pkg.size.join("x")} (${house.pkg.toDo} cells), the build's box ${vol(apply)} cells`);
    assert.ok(vol(house.pkg.box) < vol(apply));
    const mound = [-11, -10, -9].flatMap((dx) => [-5, -4, -3].map((dz) => site.at(dx, 0, dz)));
    assert.ok(mound.some((p) => site.bot.blockAt(new Vec3(p.x, p.y, p.z))?.name !== "grass_block"), "the mound was cut for the house");

    // The planner's undo: a package whose target is the world before the build.
    const undone = await api<{ plot: { status: string } }>("POST", `/plans/${planId}/plots/lone/undo`);
    assert.equal(undone.plot.status, "building");
    const [undo] = await client.packages({ status: ["open"] });
    assert.equal(undo.kind, "undo");
    assert.deepEqual(undo.box, house.pkg.box, "the house's box");
    const second = await buildPackages(tools, client, async () => (await api<{ plan: PlanView }>("GET", `/plans/${planId}`)).plan.plots[0].status === "undone", 20);
    assert.deepEqual(second.built.map((b) => b.pkg.kind), ["undo"]);

    const after = (await api<{ plan: PlanView }>("GET", `/plans/${planId}`)).plan.plots[0];
    assert.equal(after.status, "undone");
    assert.match(after.statusDetail, new RegExp(`^taken down by ${site.bot.username}: \\d+ changed$`));
    // The ground as before: the undo's target (the snapshot) cell for cell, grass and dirt the same.
    const want = wanted(second.built);
    const wrong = differing(want);
    assert.deepEqual(wrong.slice(0, 20), [], `${wrong.length} cells differ from the ground before the house`);
    for (const p of mound) assert.ok(["grass_block", "dirt"].includes(site.bot.blockAt(new Vec3(p.x, p.y, p.z))?.name ?? ""), `the mound back at (${p.x}, ${p.y}, ${p.z})`);
    const o = house.pkg.box;
    const left: string[] = [];
    for (let x = o[0][0]; x <= o[1][0]; x++) for (let y = o[0][1]; y <= o[1][1]; y++) for (let z = o[0][2]; z <= o[1][2]; z++) {
      const name = site.bot.blockAt(new Vec3(x, y, z))?.name ?? "";
      if (["stone_bricks", "cobblestone", "oak_planks"].includes(name)) left.push(`${name} at (${x}, ${y}, ${z})`);
    }
    assert.deepEqual(left, [], "nothing of the house left");
    assertAsAPlayer(want);
    console.log(`built and undone in ${Math.round((Date.now() - started) / 1000)} s: ${[...first.built, ...second.built].map((b) => `${b.pkg.kind} (${b.seconds} s)`).join(", ")}; lowest health ${Math.min(first.lowestHealth, second.lowestHealth)}`);
  });
});
