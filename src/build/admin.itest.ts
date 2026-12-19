// Round w8: the planner's admin mode on a vanilla server, without the Fabric mod. The admin backend
// (src/build/adminBackend.ts) serves the planner's world API: an observer bot in spectator mode
// captures, server commands place (setblock/fill ... strict, execute in the dimension), and the
// planner's undo goes through the same apply. The pipeline's planner runs as its own process with
// PIPELINE_PLANNER_PLACEMENT=world and a hut drafter in place of /v1
// (pipeline/tools/agents_planner.py --placement world: no model, no key). The tests check the world
// cell for cell, through a second bot's eyes, against every write the backend let in.
//
// Needs a running server (MC_SERVER, npm run servers:up) and the pipeline's Python: PIPELINE_PYTHON,
// or the main checkout's pipeline/.venv. Skipped without the Python.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { loadEvalConfig } from "../eval/config";
import { TraceWriter, timestampForPath } from "../eval/trace";
import { WriteRecord, compareWorld, describeComparison } from "./adminCheck";
import { startAdminBackend, type AdminBackend } from "./adminBackend";
import { fullState } from "./adminWorld";
import { blockState, formatBlockState } from "./blockState";
import { readSchematic, stateAt, structureFrom, writeSchematic } from "./schematic";
import { data } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";
import { botWorldReader, type WorldReader } from "./worldApi";
import { pipelinePython } from "./pipelinePaths";

const ROOT = path.resolve(__dirname, "..", "..");
const PYTHON = pipelinePython();
const skip = fs.existsSync(PYTHON) ? false : `no Python for the planner at ${PYTHON} (set PIPELINE_PYTHON)`;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

let site: Site;
let backend: AdminBackend | null = null;
let planner: ChildProcess | null = null;
let plannerUrl = "";
let trace: TraceWriter;
/** The site bot's view: a second client's, not the observer's. */
let checker: WorldReader;
const record = new WriteRecord();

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

async function startPlanner(world: string): Promise<string> {
  const port = await freePort();
  const env: NodeJS.ProcessEnv = {};
  // Only what the planner needs: no provider key of this process reaches it.
  for (const [k, v] of Object.entries(process.env)) if (!/KEY|TOKEN|SECRET|PASSWORD/i.test(k)) env[k] = v;
  Object.assign(env, {
    PYTHONPATH: path.join(ROOT, "pipeline", "src"),
    PYTHONUNBUFFERED: "1",
    // Small boxes round each house: the site in the sky is 49 across.
    PIPELINE_PLANNER_TERRAFORM_CLEANUP_HALO: "2",
    PIPELINE_PLANNER_TERRAFORM_TREE_CAPTURE_HALO: "2",
    PIPELINE_PLANNER_TERRAFORM_CANOPY_CLEARANCE: "12",
    PIPELINE_PLANNER_MAX_PARALLEL_BUILDS: "3"
  });
  const log = fs.createWriteStream(trace.filePath.replace(/\.jsonl$/, "-planner.log"));
  const dataDir = trace.filePath.replace(/\.jsonl$/, "-planner");
  planner = spawn(PYTHON, [path.join(ROOT, "pipeline", "tools", "agents_planner.py"), "--port", String(port), "--world", world, "--placement", "world", "--data", dataDir], { env, cwd: path.join(ROOT, "pipeline") });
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
    if (planner.exitCode !== null) throw new Error(`the planner exited with ${planner.exitCode}; see its log beside ${trace.filePath}`);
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

async function world<T = Record<string, unknown>>(route: string, body: unknown): Promise<{ status: number; json: T }> {
  const r = await fetch(`${backend!.url}${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, json: (await r.json()) as T };
}

interface PlanView {
  id: string;
  status: string;
  plots: Array<{ key: string; kind: string; status: string; statusDetail: string; origin: number[] | null }>;
}

before(async () => {
  if (skip) return;
  // The admin mode is an aid of MC_VANILLA=build-assist (src/core/vanilla.ts): its own test runs with it.
  process.env.MC_VANILLA = "build-assist";
  site = await openSite("AdminCheckBot");
  checker = botWorldReader(site.bot, data);
  trace = new TraceWriter(path.resolve(ROOT, "runs", `${timestampForPath()}_admin-itest_s${process.env.MC_SERVER ?? "1"}-${process.pid}.jsonl`));
  console.log(`trace: ${trace.filePath}`);
  const o = site.origin;
  backend = await startAdminBackend({
    config: loadEvalConfig(),
    eye: "PlannerEye",
    armSeconds: 3600,
    lookAt: { x: o.x, y: o.y + 30, z: o.z },
    journalDir: trace.filePath.replace(/\.jsonl$/, "-journal"),
    log: (e) => trace.write(String(e.type), e),
    onWrite: (w) => record.add(w)
  });
  plannerUrl = await startPlanner(backend.url);
  console.log(`admin backend ${backend.url}, planner ${plannerUrl}`);
});

after(async () => {
  planner?.kill();
  await backend?.close();
  await site?.reset().catch(() => undefined);
  await site?.close();
});

beforeEach(async () => {
  await site.reset();
  record.writes.length = 0;
});

/** Natural ground on the site: grass on dirt, and a mound of grass 3 by 3 where the west house goes. */
async function layGround(): Promise<void> {
  const fill = (a: Vec3Like, b: Vec3Like, block: string): Promise<string> => site.cmd(`execute in minecraft:overworld run fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${block}`);
  await fill(site.at(-24, -4, -24), site.at(24, -2, 24), "minecraft:dirt");
  await fill(site.at(-24, -1, -24), site.at(24, -1, 24), "minecraft:grass_block");
  await fill(site.at(-11, 0, -5), site.at(-9, 0, -3), "minecraft:grass_block");
}

const allApplied = async (planId: string): Promise<PlanView> => {
  const deadline = Date.now() + 10 * 60_000;
  for (;;) {
    const plan = (await api<{ plan: PlanView }>("GET", `/plans/${planId}`)).plan;
    if (plan.plots.every((p) => p.status === "applied" || p.status === "failed")) return plan;
    assert.ok(Date.now() < deadline, `every plot placed within 10 minutes: ${plan.plots.map((p) => `${p.key} ${p.status} (${p.statusDetail})`).join(", ")}`);
    await sleep(1_000);
  }
};

/** Both views of the world against what it is to show: the observer's and the site bot's. */
function assertWorld(want: ReturnType<WriteRecord["now"]>, what: string): void {
  for (const [who, reader] of [["the observer", backend!.reader], ["a second bot", checker]] as const) {
    const c = compareWorld(reader, want);
    console.log(`${what}, as ${who} sees it: ${describeComparison(c)}`);
    assert.deepEqual(c.wrong.slice(0, 20), [], `${what}: ${c.wrong.length} cells wrong as ${who} sees them`);
    assert.equal(c.unknown, 0, `${what}: every cell loaded for ${who}`);
    // Grass and dirt the game may turn in the seconds after; never more than a few.
    assert.ok(c.ground.length <= 5, `${what}: ${c.ground.length} grass/dirt cells turned`);
  }
}

describe("the planner's admin mode on the vanilla server (w8)", { skip }, () => {
  test("two small houses and the road between them, placed by the planner by command, cell for cell; then undone, every changed cell back", { timeout: 20 * 60_000 }, async () => {
    const started = Date.now();
    await layGround();
    const o = site.origin;
    const created = await api<{ settlement: { id: string }; plan: { id: string } }>("POST", "/settlements", { name: "w8 hamlet", origin: [o.x - 24, o.z - 24], size: [49, 49], source: "world" });
    const planId = created.plan.id;
    for (const [key, x] of [["west", -10], ["east", 10]] as const) {
      await api("POST", `/plans/${planId}/plots`, { key, prompt: "a small stone house", size: [5, 5, 5], grade_y: 1, anchor: [o.x + x, o.z - 4], clearance: 2 });
    }
    // Lamps named bare (minecraft:lantern), as the paver writes them: the world holds them whole
    // (w8's first model run left two standing after the undo, until the planner kept the box as
    // read back after placing it).
    await api("PATCH", `/plans/${planId}`, { road_style: { surface: "minecraft:cobblestone", width: 2, slab: "minecraft:cobblestone_slab", stairs: "minecraft:cobblestone_stairs", slope_mode: "blocks", edge: "", lamp: "minecraft:lantern", lamp_spacing: 4 } });
    await api("POST", `/plans/${planId}/roads`);
    const released = await api<{ plan: PlanView }>("POST", `/plans/${planId}/release`);
    assert.deepEqual(released.plan.plots.filter((p) => p.kind === "building").map((p) => p.key), ["west", "east"]);
    assert.ok(released.plan.plots.some((p) => p.kind === "road"), "a road between them");

    const plan = await allApplied(planId);
    const seconds = Math.round((Date.now() - started) / 1000);
    for (const p of plan.plots) assert.equal(p.status, "applied", `${p.key}: ${p.statusDetail}`);
    console.log(`placed in ${seconds} s: ${plan.plots.map((p) => `${p.key} (${p.statusDetail})`).join(", ")}`);
    const applies = record.writes.filter((w) => w.kind === "apply");
    assert.equal(applies.length, plan.plots.length, "one apply a plot: a house's foundation and the house in one");
    assert.ok(applies.every((w) => w.mismatched === 0), "the observer showed every written cell");
    const changed = record.changed();
    console.log(`${applies.length} applies, ${applies.reduce((n, w) => n + w.changed, 0)} cells written, ${changed.length} changed against the ground before`);
    assert.ok(changed.length > 100, "two houses and a road changed the ground");
    assertWorld(record.now(), "placed");
    // The houses as the drafter drew them: a cobblestone floor, stone brick walls, an oak plank roof.
    const names = new Set(changed.map((k) => checker.blockAt(...(k.split(",").map(Number) as [number, number, number]))?.name));
    for (const n of ["cobblestone", "stone_bricks", "oak_planks", "lantern"]) assert.ok(names.has(n), `${n} placed`);
    // The mound cut for the west house.
    const mound = [-11, -10, -9].flatMap((dx) => [-5, -4, -3].map((dz) => site.at(dx, 0, dz)));
    assert.ok(mound.some((p) => checker.blockAt(p.x, p.y, p.z)?.name !== "grass_block"), "the mound was cut for the house");

    // Redo is a file copy: undo one house, redo it, the same cells again.
    const placedNow = record.now();
    const undoWest = await api<{ plot: { status: string }; restoredBlocks: number }>("POST", `/plans/${planId}/plots/west/undo`);
    assert.ok(undoWest.restoredBlocks > 0, "the west house undone");
    const redoWest = await api<{ plot: { status: string } }>("POST", `/plans/${planId}/plots/west/redo`);
    assert.equal(redoWest.plot.status, "applied");
    assertWorld(placedNow, "the west house undone and redone");

    // The planner's undo of the whole plan, newest first, through the same apply.
    const writesBefore = record.writes.length;
    const undone = await api<{ undone: string[]; stoppedAt: string | null; reason: string | null }>("POST", `/plans/${planId}/undo`);
    assert.equal(undone.stoppedAt, null, String(undone.reason));
    assert.deepEqual([...undone.undone].sort(), plan.plots.map((p) => p.key).sort());
    assert.ok(record.writes.length > writesBefore);
    const after = (await api<{ plan: PlanView }>("GET", `/plans/${planId}`)).plan;
    for (const p of after.plots) assert.equal(p.status, "undone", `${p.key}: ${p.statusDetail}`);
    // Every cell the settlement changed back as it was, and every other cell of the boxes too.
    const original = record.original();
    assertWorld(original, "undone");
    const back = changed.filter((k) => {
      const [x, y, z] = k.split(",").map(Number) as [number, number, number];
      const have = checker.blockAt(x, y, z);
      return have && formatBlockState(have) === formatBlockState(original.get(k)!);
    }).length;
    console.log(`undone: ${back} of ${changed.length} changed cells exactly as before; ${Math.round((Date.now() - started) / 1000)} s in all`);
    assert.equal(back, changed.length);
  });

  test("a real draft through the backend: w5b's stone cottage and run 6's oak cottage in exactly their states (stairs, doors, lanterns, panes), a keep kept, undone cell for cell", { timeout: 10 * 60_000 }, async () => {
    for (const [i, file] of ["stone-cottage.schem", "oak-cottage.schem"].entries()) {
      const target = readSchematic(new Uint8Array(fs.readFileSync(path.join(__dirname, "fixtures", file))));
      const at = site.at(-20 + i * 2, 0, -20);
      const box = { min: at, max: { x: at.x + target.size.x - 1, y: at.y + target.size.y - 1, z: at.z + target.size.z - 1 } };
      // Something in the box beforehand, and a keep over one corner of it.
      await site.cmd(`execute in minecraft:overworld run setblock ${at.x} ${at.y} ${at.z} minecraft:oak_log[axis=x]`);
      await site.cmd(`execute in minecraft:overworld run fill ${at.x + 2} ${at.y} ${at.z + 2} ${at.x + 3} ${at.y + 2} ${at.z + 3} minecraft:glass`);
      await sleep(500);
      const keep = { min: [at.x, at.y, at.z], max: [at.x, at.y + 1, at.z] };
      const before = structureFrom(target.size, data.dataVersion, (x, y, z) => checker.blockAt(at.x + x, at.y + y, at.z + z)!);
      const started = Date.now();
      const placed = await world<{ changedBlocks: number; snapshot: string; mismatchedBlocks: number; commands: number }>("/world/apply", { applyBox: { min: [box.min.x, box.min.y, box.min.z], max: [box.max.x, box.max.y, box.max.z] }, schematic: writeSchematic(target).toString("base64"), keeps: [keep], placementId: `00000000-0000-4000-8000-00000000000${i}` });
      assert.equal(placed.status, 200, JSON.stringify(placed.json));
      const ms = Date.now() - started;
      assert.equal(placed.json.mismatchedBlocks, 0);
      let exact = 0;
      let states = 0;
      const wrong: string[] = [];
      for (let y = 0; y < target.size.y; y++) {
        for (let z = 0; z < target.size.z; z++) {
          for (let x = 0; x < target.size.x; x++) {
            const have = checker.blockAt(at.x + x, at.y + y, at.z + z)!;
            const kept = x === 0 && z === 0 && y <= 1;
            const want = kept ? stateAt(before, x, y, z) : fullState(stateAt(target, x, y, z), data);
            if (formatBlockState(have) === formatBlockState(want)) exact++;
            else wrong.push(`(${x}, ${y}, ${z}) want ${formatBlockState(want)}, have ${formatBlockState(have)}`);
            if (Object.keys(stateAt(target, x, y, z).properties).length > 0) states++;
          }
        }
      }
      assert.deepEqual(wrong.slice(0, 20), [], `${file}: ${wrong.length} cells not as the schematic says`);
      assert.equal(checker.blockAt(at.x, at.y, at.z)?.name, "oak_log", "the keep kept");
      console.log(`${file}: ${placed.json.changedBlocks} cells in ${placed.json.commands} commands, ${ms} ms; ${exact} of ${target.size.x * target.size.y * target.size.z} exact, ${states} with states`);
      // The mod's undo: the snapshot back, cell for cell.
      const undone = await world<{ restoredBlocks: number; mismatchedBlocks: number }>("/world/undo", { box: { min: [box.min.x, box.min.y, box.min.z], max: [box.max.x, box.max.y, box.max.z] }, snapshot: placed.json.snapshot });
      assert.equal(undone.status, 200, JSON.stringify(undone.json));
      assert.equal(undone.json.restoredBlocks, placed.json.changedBlocks);
      const off: string[] = [];
      for (let y = 0; y < target.size.y; y++) for (let z = 0; z < target.size.z; z++) for (let x = 0; x < target.size.x; x++) {
        const have = checker.blockAt(at.x + x, at.y + y, at.z + z)!;
        if (formatBlockState(have) !== formatBlockState(stateAt(before, x, y, z))) off.push(`(${x}, ${y}, ${z}) want ${formatBlockState(stateAt(before, x, y, z))}, have ${formatBlockState(have)}`);
      }
      assert.deepEqual(off.slice(0, 20), [], `${file}: ${off.length} cells not back`);
      await site.reset();
    }
  });

  test("the observer goes where it is asked: a capture 300 blocks off and a box in the Nether, placed there by execute in, undone", { timeout: 5 * 60_000 }, async () => {
    const o = site.origin;
    // 300 blocks east, far out of what the observer had loaded.
    const far = { min: [o.x + 300, 100, o.z], max: [o.x + 303, 103, o.z + 3] };
    const capture = await world<{ captureBox: { min: number[] } }>("/world/capture", { applyBox: far, captureMode: "exact" });
    assert.equal(capture.status, 200, JSON.stringify(capture.json));
    assert.deepEqual(capture.json.captureBox.min, far.min);
    const terrain = await fetch(`${backend!.url}/world/terrain?x=${o.x + 200}&z=${o.z - 100}&sizeX=200&sizeZ=200`);
    const survey = (await terrain.json()) as { unknownColumns: number };
    assert.equal(survey.unknownColumns, 0, "a survey of 200 by 200 in tiles, every column known");
    // The Nether: a box of glass at an eighth of the site's place, back as it was after the undo.
    const n = { x: Math.floor(o.x / 8), z: Math.floor(o.z / 8) };
    const box = { min: [n.x, 70, n.z], max: [n.x + 2, 72, n.z + 2] };
    const glass = writeSchematic(structureFrom({ x: 3, y: 3, z: 3 }, data.dataVersion, () => blockState("glass")));
    const placed = await world<{ dimension: string; changedBlocks: number; snapshot: string; mismatchedBlocks: number }>("/world/apply", { applyBox: box, schematic: glass.toString("base64"), dimension: "minecraft:the_nether" });
    assert.equal(placed.status, 200, JSON.stringify(placed.json));
    assert.equal(placed.json.dimension, "minecraft:the_nether");
    assert.equal(backend!.reader.dimension, "minecraft:the_nether", "the observer went there");
    assert.equal(placed.json.mismatchedBlocks, 0);
    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (let z = 0; z < 3; z++) assert.equal(backend!.reader.blockAt(n.x + x, 70 + y, n.z + z)?.name, "glass");
    const before = readSchematic(new Uint8Array(Buffer.from(placed.json.snapshot, "base64")));
    const undone = await world<{ restoredBlocks: number }>("/world/undo", { box, snapshot: placed.json.snapshot, dimension: "minecraft:the_nether" });
    assert.equal(undone.status, 200, JSON.stringify(undone.json));
    assert.equal(undone.json.restoredBlocks, placed.json.changedBlocks);
    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (let z = 0; z < 3; z++) assert.equal(formatBlockState(backend!.reader.blockAt(n.x + x, 70 + y, n.z + z)!), formatBlockState(stateAt(before, x, y, z)));
    console.log(`Nether: ${placed.json.changedBlocks} cells placed and restored at (${n.x}, 70, ${n.z})`);
    // Back over the site for whatever comes next.
    const home = await world("/world/capture", { applyBox: { min: [o.x, o.y, o.z], max: [o.x, o.y, o.z] }, captureMode: "exact", dimension: "minecraft:overworld" });
    assert.equal(home.status, 200);
    assert.equal(backend!.reader.dimension, "minecraft:overworld");
  });
});

