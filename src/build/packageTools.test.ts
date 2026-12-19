// Round w5: the planner's work packages from the agent's side, without a server: the client against
// a fake planner (the target's hash checked, a conflict said), and the package tools' listing, a
// claim refused, and the report a build that ends unfinished sends back. Building itself:
// src/build/packages.itest.ts.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { BuildTools, type BuildBody, type BuildToolsOptions } from "./agentTools";
import { blockDataFor } from "./blockData";
import { describeBuild, type BuildReport } from "./execute";
import { blockState, parseBlockState } from "./blockState";
import { StructureLibrary } from "./library";
import { evaluate } from "../core/conditions";
import { guardedSite, keepClear, keptClearAt } from "../body/keepClear";
import { builtButFor, DENSITIES, fromTeam, nextSide, PackageTools, PLAN_ALONE, plannerTaskTools, settlementBuiltKey, settlementPlots, shareWithTeam, sideFor, sitesOf, squareFor, teamNewsNow, type TeamNews, endedWithout } from "./packageTools";
import { PlannerClient, PlannerError, type WorkPackage } from "./planner";
import { structureFrom, writeSchematic } from "./schematic";

const data = blockDataFor();
const library = (): StructureLibrary => StructureLibrary.standard(data, path.join(os.tmpdir(), "no-structures-here"));

/** A wall 3 long of stone bricks at (100, 64, 100), on a world of air with stone below y 64. */
const wall = structureFrom({ x: 3, y: 1, z: 1 }, data.dataVersion, () => blockState("stone_bricks"));
const wallBytes = writeSchematic(wall);

function pkg(id: string, extra: Partial<WorkPackage> = {}): WorkPackage {
  return {
    id,
    planId: "plan_1",
    plotId: "plot_1",
    buildId: "bld_1",
    plotKey: "hall",
    kind: "building",
    status: "open",
    box: [[100, 64, 100], [102, 64, 100]],
    size: [3, 1, 1],
    schematicSha256: createHash("sha256").update(wallBytes).digest("hex"),
    toDo: 3,
    agent: "",
    placed: 0,
    left: 3,
    missing: {},
    problems: [],
    detail: "",
    summary: "",
    createdAt: null,
    updatedAt: null,
    claimedAt: null,
    finishedAt: null,
    ...extra
  };
}

/** The planner's package routes over a list, with the requests recorded. */
function fakePlanner(packages: WorkPackage[], schematic: Uint8Array = wallBytes) {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ method, path: url.pathname + url.search, body });
    const m = /^\/api\/packages\/([^/]+)(?:\/(schematic|claim|report))?$/.exec(url.pathname);
    if (url.pathname === "/api/packages") {
      const wanted = (url.searchParams.get("status") ?? "").split(",");
      return json(200, { packages: packages.filter((p) => wanted.includes(p.status)) });
    }
    const p = m ? packages.find((x) => x.id === m[1]) : undefined;
    if (!m || !p) return json(404, { detail: "no such package" });
    if (m[2] === "schematic") return new Response(Buffer.from(schematic), { status: 200 });
    if (m[2] === "claim") {
      if (p.status !== "open" && p.agent !== body.agent) return json(409, { detail: `package ${p.id} is ${p.status} by ${p.agent}` });
      Object.assign(p, { status: "claimed", agent: body.agent });
      return json(200, { package: p });
    }
    if (m[2] === "report") {
      if (p.status !== "claimed" || p.agent !== body.agent) return json(409, { detail: `package ${p.id} is ${p.status}` });
      const status = body.state === "built" ? "built" : body.state === "failed" ? "failed" : body.state === "stopped" ? "open" : "claimed";
      Object.assign(p, { status, placed: body.placed, left: body.left, missing: body.missing, agent: status === "open" ? "" : p.agent });
      return json(200, { package: p });
    }
    return json(200, { package: p });
  }) as typeof fetch;
  return { client: new PlannerClient({ baseUrl: "http://planner.test", fetch: fetchFn }), calls };
}

/** A bot over a map of blocks, with items in its inventory; it has no body to build with. */
function body(items: Record<string, number> = {}, rules?: Array<(b: { position?: { x: number; y: number; z: number } }) => number>): BuildBody {
  const slots = Object.entries(items).map(([name, count]) => ({ name, count, type: 1 }));
  const bot = {
    ...(rules ? { pathfinder: { movements: { exclusionAreasBreak: rules } } } : {}),
    username: "Builder",
    entity: { position: { x: 99.5, y: 65, z: 99.5 }, yaw: 0 },
    blockAt: (p: { y: number }) => {
      const s = p.y < 64 ? parseBlockState("stone") : parseBlockState("air");
      return { name: s.name, getProperties: () => ({}) };
    },
    inventory: { items: () => slots, slots: [...new Array(9).fill(null), ...slots] }
  } as unknown as Bot;
  return { bot, context: () => { throw new Error("no body in a unit test"); }, settled: async () => undefined, busy: false };
}

test("the client: packages listed, the target downloaded with its hash checked, a conflict said as one", async () => {
  const { client, calls } = fakePlanner([pkg("pkg_a"), pkg("pkg_b", { status: "claimed", agent: "Other" })]);
  assert.deepEqual((await client.packages()).map((p) => p.id), ["pkg_a", "pkg_b"]);
  assert.equal(calls[0].path, "/api/packages?status=open%2Cclaimed");
  const target = await client.target(pkg("pkg_a"));
  assert.deepEqual(target.size, { x: 3, y: 1, z: 1 });
  await assert.rejects(client.target(pkg("pkg_a", { schematicSha256: "0".repeat(64) })), /came damaged/);
  await assert.rejects(client.target(pkg("pkg_a", { size: [4, 1, 1] })), /is 3x1x1, its box 4x1x1/);
  const conflict = await client.claim("pkg_b", "Builder").catch((e: unknown) => e);
  assert.ok(conflict instanceof PlannerError && conflict.conflict, "409 is a conflict");
  assert.match((conflict as Error).message, /claiming pkg_b failed with HTTP 409: package pkg_b is claimed by Other/);
  assert.equal(PlannerClient.fromEnv({}), null);
  assert.ok(PlannerClient.fromEnv({ PIPELINE_PLANNER_URL: "http://127.0.0.1:8768" }));
});

test("work_packages: what is open, what is to do, and what the agent lacks for it", async () => {
  const { client } = fakePlanner([pkg("pkg_a"), pkg("pkg_b", { kind: "road", plotKey: "road-1", status: "open", placed: 1, missing: { cobblestone: 2 } })]);
  const tools = new PackageTools({ body: body({ stone_bricks: 1 }), data, library: library(), planner: client, agent: "Builder" });
  assert.deepEqual(tools.tools.slice(0, 3).map((t) => t.name), ["plan_settlement", "work_packages", "take_package"]);
  for (const name of ["build_structure", "build_status", "wait_build", "build_stop"]) assert.ok(tools.tools.some((t) => t.name === name), name);
  const listed = await tools.execute("work_packages", {});
  assert.match(listed, /^Open work packages, in the planner's order:/);
  assert.match(listed, /pkg_a: building of hall, 3 east by 1 south, 1 high from \(100, 64, 100\); to do: place 3; you lack stone_bricks 2 \(the build takes it from the chests near\)( \(held for you for 30 s: take it\))?\./);
  assert.match(listed, /pkg_b: road of road-1, .*\(handed back: 1 placed, it lacked cobblestone 2\)\./);
  assert.match(tools.holdFinish(true) ?? "", /The planner still has 2 open work packages/, "a finish is held once while packages are open");
  assert.equal(tools.holdFinish(true), null);
});

test("a package with cells to leave as is (w5c): they are no work, nothing lacks for them, and the settlement does not wait for them", async () => {
  // The wall's row at y 64, and under it a row the planner does not change: stone in the world,
  // marked "leave as is" in the package (it would be dug if it were air wanted).
  const masked = structureFrom({ x: 3, y: 2, z: 1 }, data.dataVersion, (_x, y) => (y === 0 ? blockState("mcagent:unseen") : blockState("stone_bricks")));
  const bytes = writeSchematic(masked);
  const sha = createHash("sha256").update(bytes).digest("hex");
  const p = pkg("pkg_m", { box: [[100, 63, 100], [102, 64, 100]], size: [3, 2, 1], schematicSha256: sha, toDo: 3 });
  const { client } = fakePlanner([p], bytes);
  const tools = new PackageTools({ body: body({ stone_bricks: 1 }), data, library: library(), planner: client, agent: "Builder" });
  assert.match(await tools.execute("work_packages", { wait_seconds: null }), /pkg_m: building of hall, 3 east by 1 south, 2 high from \(100, 63, 100\); to do: place 3; you lack stone_bricks 2 \(the build takes it from the chests near\)( \(held for you for 30 s: take it\))?\./, "no dig of the stone under it");
});

/**
 * w3's build tools with the build itself faked: a unit test has no body to build with. A build
 * started runs until `end` is called, then logs its end as BuildTools does.
 */
class FakeBuild extends BuildTools {
  private live: string | null = null;
  private resolveDone: (() => void) | null = null;
  private done: Promise<void> = Promise.resolve();
  constructor(private readonly opts: BuildToolsOptions) {
    super(opts);
  }
  override get running(): boolean {
    return this.live !== null;
  }
  override async execute(name: string, args: unknown): Promise<string> {
    const a = args as Record<string, unknown>;
    if (name === "build_structure") {
      const entry = this.opts.library.get(String(a.structure))!;
      this.live = entry.name;
      this.done = new Promise((r) => (this.resolveDone = r));
      return `Started building ${entry.name} with its north-west bottom corner at (${entry.origin!.x}, ${entry.origin!.y}, ${entry.origin!.z}).`;
    }
    if (name === "wait_build") {
      await this.done;
      return "ended";
    }
    return `(${name})`;
  }
  end(report: BuildReport): void {
    const entry = this.opts.library.get(this.live!)!;
    this.opts.onEnded?.({ name: entry.name, origin: entry.origin!, report, error: null });
    this.live = null;
    this.resolveDone?.();
  }
}

test("take_package: a claim refused is said; a build that ends unfinished goes back to the planner as stopped", async () => {
  // A house built before, west of the wall: its box is closed to the pathfinder's digging meanwhile.
  const house = pkg("pkg_house", { status: "built", box: [[90, 63, 95], [96, 70, 101]], size: [7, 8, 7] });
  const packages = [pkg("pkg_a"), pkg("pkg_b", { status: "claimed", agent: "Other" }), house];
  const { client, calls } = fakePlanner(packages);
  const rules: Array<(b: { position?: { x: number; y: number; z: number } }) => number> = [];
  let build: FakeBuild | null = null;
  const tools = new PackageTools({
    body: body({ stone_bricks: 1 }, rules),
    data,
    library: library(),
    planner: client,
    agent: "Builder",
    reportEveryMs: 50,
    makeBuildTools: (o) => (build = new FakeBuild(o))
  });
  assert.match(await tools.execute("take_package", { id: "pkg_b" }), /^Error: claiming pkg_b failed with HTTP 409[^\n]*\. (Open work packages, in the planner's order:\npkg_a: |No open work package)/, "what is open comes with it (w6)");
  const started = await tools.execute("take_package", { id: "pkg_a" });
  assert.match(started, /^Started building pkg_a with its north-west bottom corner at \(100, 64, 100\)/);
  assert.match(started, /This is the planner's package pkg_a \(building of hall\)/);
  assert.equal(tools.building?.id, "pkg_a");
  assert.equal(rules.length, 1, "the built house is guarded while the package is built");
  assert.equal(rules[0]({ position: { x: 93, y: 65, z: 98 } }), 100, "no digging through the house");
  assert.equal(rules[0]({ position: { x: 100, y: 64, z: 100 } }), 0, "the package's own box is the hands' to keep");
  assert.match(tools.context(), /It is the planner's package pkg_a \(building of hall\)/);
  assert.match(await tools.execute("take_package", { id: "pkg_a" }), /^Error: a build is running already/);
  // Progress goes to the planner while it runs.
  const deadline = Date.now() + 5000;
  while (!calls.some((c) => c.path === "/api/packages/pkg_a/report") && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(calls.find((c) => c.path === "/api/packages/pkg_a/report")!.body, { agent: "Builder", state: "building", placed: 0, left: 3, missing: { stone_bricks: 2 }, problems: [], detail: "" });
  // It ends with the wall not built (the bot had one brick of three): handed back.
  const ended: BuildReport = { passes: 1, placed: 0, dug: 0, poured: 0, adjusted: 0, retried: 0, failures: [{ pos: { x: 101, y: 64, z: 100 }, kind: "place", why: "no spot within reach" }, { pos: { x: 102, y: 64, z: 100 }, kind: "place", why: "none carried" }], helpers: { placed: 0, left: [] }, remaining: { place: 3, replace: 0, dig: 0, drain: 0, adjust: 0 }, matching: 0, unknown: 0, seconds: 3 };
  setTimeout(() => build!.end(ended), 50);
  const status = await tools.execute("wait_build", { seconds: 10 });
  const report = calls.filter((c) => c.path === "/api/packages/pkg_a/report").at(-1)!;
  assert.deepEqual(report.body, {
    agent: "Builder",
    state: "stopped",
    placed: 0,
    left: 3,
    missing: { stone_bricks: 2 },
    problems: ["place at (101, 64, 100): no spot within reach"],
    detail: describeBuild(ended)
  });
  assert.equal(packages[0].status, "open", "open again at the planner");
  assert.equal(rules.length, 0, "the guard is gone with the build");
  assert.match(status, /Package pkg_a \(building of hall\) is handed back to the planner unfinished: 3 cells left, you lack stone_bricks 2\. It is open again/);
  assert.equal(tools.pending(), null, "the news was given with the wait");
});

test("the loop's task tools: the packages when a planner is set, w3's build tools when not", () => {
  const b = body();
  const without = plannerTaskTools(b, { data, library: library(), setting: "auto", env: {} });
  assert.ok(without({ goal: "Build the hut at x=1, y=64, z=2." }) instanceof BuildTools);
  const withPlanner = plannerTaskTools(b, { data, library: library(), setting: "auto", env: { PIPELINE_PLANNER_URL: "http://127.0.0.1:8768" } });
  const first = withPlanner({ goal: "Build the planner's work packages." });
  assert.ok(first instanceof PackageTools);
  assert.equal(withPlanner({ goal: "Build the planner's settlement." }), first, "one set for all tasks");
  assert.equal(withPlanner({ goal: "Mine 10 iron ore." }), null);
  const freshPlanner = plannerTaskTools(b, { data, library: library(), setting: "auto", env: { PIPELINE_PLANNER_URL: "http://127.0.0.1:8768" } });
  assert.equal(freshPlanner({ goal: "Build and light a Nether portal using the lava-cast method" }), null, "a portal is no settlement");
  assert.equal(freshPlanner({ goal: "Find a village and trade with a fletcher" }), null, "a village to trade at is none to build");
  assert.equal(plannerTaskTools(b, { data, library: library(), setting: "off", env: { PIPELINE_PLANNER_URL: "http://x" } })({ goal: "Build the packages." }), null);
});

/** The planner's settlement routes over one plan whose plots the test moves on. */
function fakeSettlementPlanner() {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  const plot = (key: string, kind: string, status = "queued", placed = true) => ({ key, kind, status, statusDetail: "", size: [7, 6, 7], origin: placed ? [10, 64, 20] : null, prompt: `a cottage, ${key}`, placed });
  const plan = { id: "plan_s", status: "draft", plots: [plot("cottage-1", "building"), plot("cottage-2", "building"), plot("well", "building", "planned", false)], roadStyle: { surface: "minecraft:dirt_path" } };
  const packages: WorkPackage[] = [];
  const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ method, path: url.pathname, body });
    if (method === "POST" && url.pathname === "/api/settlements") return json(201, { settlement: { id: "stl_s" }, plan: { id: plan.id } });
    if (method === "POST" && url.pathname === "/api/plans/plan_s/compose") return json(200, { plan, notes: ["a relation could not be applied"], unplaced: ["well"] });
    if (method === "DELETE" && url.pathname === "/api/plans/plan_s/plots/well") {
      plan.plots = plan.plots.filter((p) => p.key !== "well");
      return new Response(null, { status: 204 });
    }
    if (method === "PATCH" && url.pathname === "/api/plans/plan_s") return json(200, { plan });
    const patched = /^\/api\/plans\/plan_s\/plots\/([^/]+)$/.exec(url.pathname);
    if (method === "PATCH" && patched) {
      const p = plan.plots.find((x) => x.key === decodeURIComponent(patched[1]));
      if (p) p.prompt = body.prompt;
      return json(200, { plot: p });
    }
    if (method === "POST" && url.pathname === "/api/plans/plan_s/roads") {
      plan.plots.push(plot("road-1", "road"));
      return json(200, { plan });
    }
    if (method === "POST" && url.pathname === "/api/plans/plan_s/release") return json(200, { plan: { ...plan, status: "released" } });
    if (method === "GET" && url.pathname === "/api/plans/plan_s") return json(200, { plan });
    if (url.pathname === "/api/packages") {
      const wanted = (url.searchParams.get("status") ?? "").split(",");
      return json(200, { packages: packages.filter((p) => wanted.includes(p.status)) });
    }
    if (/^\/api\/packages\/[^/]+\/schematic$/.test(url.pathname)) return new Response(Buffer.from(wallBytes), { status: 200 });
    return json(404, { detail: `no ${method} ${url.pathname}` });
  }) as typeof fetch;
  return { client: new PlannerClient({ baseUrl: "http://planner.test", fetch: fetchFn }), calls, plan, packages };
}

test("plan_settlement: the area surveyed, the description planned, what found no place left out, a road the hands can build, released; finished when every plot is built", async () => {
  const { client, calls, plan, packages } = fakeSettlementPlanner();
  const tools = new PackageTools({ body: body(), data, library: library(), planner: client, agent: "Builder", planPollMs: 60_000 });
  assert.equal(tools.tools[0].name, "plan_settlement");
  assert.match(await tools.execute("plan_settlement", { description: " ", buildings: 2, x: 0, z: 0, width: 32, depth: 32, blocks: null }), /^Error: describe the settlement/);
  assert.match(await tools.execute("plan_settlement", { description: "a hamlet", buildings: 2, x: 0, z: 0, width: 8, depth: 32, blocks: null }), /^Error: an area is 16 blocks a side or more/);
  assert.equal(calls.length, 0, "refused before anything is sent");

  const answer = await tools.execute("plan_settlement", { description: "two small cottages of oak and cobblestone with a road", buildings: 2, x: 0, z: 8, width: 48, depth: 40, blocks: ["minecraft:oak_planks", "cobblestone", "glass_pane", "oak_planks"] });
  assert.match(answer, /^The planner planned the settlement \(plan plan_s\)/);
  assert.match(answer, /- cottage-1: building 7x6x7 at \(10, 20\) \("a cottage, cottage-1 Use only these blocks: oak_planks, cobblestone, glass_pane\."\)/);
  assert.match(answer, /- road-1: road/);
  assert.match(answer, /well found no place and was left out/);
  assert.match(answer, /the road is gravel rather than a dirt path/);
  // eyes1: this agent's eyes fetch the planner's questions before the settlement is asked for, and the settlement names their channel.
  assert.deepEqual(calls.slice(0, 3).map((c) => `${c.method} ${c.path}`), ["GET /api/settlements", "GET /api/world-relay/agent%3ABuilder/next", "POST /api/settlements"]);
  const asked = calls.filter((c) => !c.path.startsWith("/api/world-relay/"));
  assert.deepEqual(asked.map((c) => `${c.method} ${c.path}`), [
    "GET /api/settlements",
    "POST /api/settlements",
    "POST /api/plans/plan_s/compose",
    "PATCH /api/plans/plan_s/plots/cottage-1",
    "PATCH /api/plans/plan_s/plots/cottage-2",
    "DELETE /api/plans/plan_s/plots/well",
    "PATCH /api/plans/plan_s",
    "POST /api/plans/plan_s/roads",
    "POST /api/plans/plan_s/release",
    // w21: its buildings' closed boxes are their packages' boxes.
    "GET /api/packages"
  ]);
  assert.deepEqual(asked[1].body, { name: "Builder's settlement", origin: [0, 8], size: [48, 40], source: "world", world_channel: "agent:Builder" });
  assert.deepEqual(asked[2].body, { prompt: "two small cottages of oak and cobblestone with a road Use only these blocks: oak_planks, cobblestone, glass_pane.", replace: true, max_plots: 2 }, "the blocks at hand, once each, without the namespace");
  assert.deepEqual(asked[3].body, { prompt: "a cottage, cottage-1 Use only these blocks: oak_planks, cobblestone, glass_pane." }, "and in every building's own prompt");
  assert.deepEqual(asked[6].body, { road_style: { surface: "minecraft:gravel" } });
  assert.match(await tools.execute("plan_settlement", { description: "another", buildings: 2, x: 0, z: 0, width: 32, depth: 32, blocks: null }), /^Error: the planner is still at work on the settlement you asked for/);

  // Not built yet: the success condition is not met, and a finish is held.
  const state = { blockAt: () => "stone_bricks" } as unknown as Parameters<typeof evaluate>[1];
  const dynamic = { type: "dynamic" as const, key: settlementBuiltKey("Builder"), description: "the settlement built" };
  assert.equal(evaluate(dynamic, state).ok, false);
  assert.match(await tools.execute("work_packages", { wait_seconds: null }), /No open work package\. The settlement: cottage-1 queued, cottage-2 queued, road-1 queued\./);
  const held = tools.holdFinish(true) ?? "";
  assert.match(held, /^The settlement is not built yet: cottage-1 queued/);
  // fin1: the hold names the way out for a task that asked for the plan alone, and a finish called again at once is let through.
  assert.ok(held.endsWith(`build them until none is left. ${PLAN_ALONE}`), held);
  assert.equal(tools.holdFinish(true), null, "called again with none of these tools between: the model's word");
  // A finish after that (the task did not end: another tool held it) is held anew; so is one after work on the settlement: three times in all, as before.
  assert.match(tools.holdFinish(true) ?? "", /^The settlement is not built yet/);
  await tools.execute("work_packages", { wait_seconds: null });
  assert.match(tools.holdFinish(true) ?? "", /^The settlement is not built yet/, "after a look at the packages a finish is held again");
  await tools.execute("work_packages", { wait_seconds: null });
  assert.equal(tools.holdFinish(true), null, "held three times, then no more");
  assert.equal(tools.holdFinish(false), null, "a give-up is never held here");

  // Every plot applied, the cottage's wall built: the settlement is finished, its cells the condition.
  for (const p of plan.plots) p.status = "applied";
  packages.push(pkg("pkg_w", { status: "built", finishedAt: "2026-11-18T13:00:00Z" }));
  assert.match(await tools.execute("work_packages", { wait_seconds: 30 }), /^No open work package: the settlement is built\..*The planner has the settlement finished: every plot is built \(3\)\./);
  assert.equal(evaluate(dynamic, state).ok, true, "every cell of what was built");
  assert.equal(evaluate(dynamic, { blockAt: () => "air" } as unknown as Parameters<typeof evaluate>[1]).ok, false);
  assert.equal(tools.holdFinish(true), null, "nothing held any more");
  await tools.close();
});

test("w6: a sub-agent builds its parent's packages: its work_packages waits while the parent's settlement is at work, and says when it is built", async () => {
  const { client, plan, packages } = fakeSettlementPlanner();
  const parent = new PackageTools({ body: body(), data, library: library(), planner: client, agent: "Builder", planPollMs: 60_000 });
  await parent.execute("plan_settlement", { description: "two small cottages with a road", buildings: 2, x: 0, z: 8, width: 48, depth: 40, blocks: null });
  // The sub-agent's own tools on the same planner, without a settlement of its own.
  const helper = new PackageTools({ body: body(), data, library: library(), planner: client, agent: "Builder_s1", planPollMs: 60_000 });
  setTimeout(() => packages.push(pkg("pkg_a", { status: "open" })), 300);
  const started = Date.now();
  const listed = await helper.execute("work_packages", { wait_seconds: 20 });
  assert.match(listed, /^Open work packages, in the planner's order:\npkg_a: /, listed);
  assert.ok(Date.now() - started < 15_000, "it waited for the package, not to the end");
  packages.length = 0;
  for (const p of plan.plots) p.status = "applied";
  // The parent's settlement ends (its poll); the helper's wait ends with it.
  assert.match(await parent.execute("work_packages", { wait_seconds: null }), /the settlement is built/);
  assert.match(await helper.execute("work_packages", { wait_seconds: 30 }), /^No open work package: the settlement is built\./);
  await parent.close();
  await helper.close();
});

test("w6: an open package is held a while for the agent that listed it first; another agent of the process waits for the next", async () => {
  const { client, packages } = fakeSettlementPlanner();
  packages.push(pkg("pkg_a", { status: "open" }));
  const one = new PackageTools({ body: body(), data, library: library(), planner: client, agent: "Builder", planPollMs: 60_000 });
  const two = new PackageTools({ body: body(), data, library: library(), planner: client, agent: "Builder_s1", planPollMs: 60_000, followsOthers: true });
  assert.match(await one.execute("work_packages", { wait_seconds: null }), /pkg_a: [^\n]*\(held for you for 30 s: take it\)\./);
  setTimeout(() => packages.push(pkg("pkg_b", { status: "open" })), 300);
  const second = await two.execute("work_packages", { wait_seconds: 20 });
  assert.doesNotMatch(second, /pkg_a/, "held for the other");
  assert.match(second, /pkg_b: [^\n]*\(held for you/);
  packages.length = 0;
  packages.push(pkg("pkg_a", { status: "open" }));
  assert.match(await two.execute("work_packages", { wait_seconds: null }), /^No open work package\. Others are building: pkg_a \([^)]*Builder takes it now\)/);
  await one.close();
  await two.close();
});

test("w6: a sub-agent's tools (followsOthers) wait for a settlement its parent has not asked for yet; the planning step's hint says how packages split", async () => {
  const { client, packages } = fakeSettlementPlanner();
  const helper = new PackageTools({ body: body(), data, library: library(), planner: client, agent: "Builder_s1", planPollMs: 60_000, followsOthers: true });
  assert.match(helper.splitHint() ?? "", /several agents build different packages at the same time.*No settlement is planned yet/);
  setTimeout(() => packages.push(pkg("pkg_a", { status: "open" })), 300);
  assert.match(await helper.execute("work_packages", { wait_seconds: 20 }), /^Open work packages, in the planner's order:\npkg_a: /);
  // Without followsOthers (a root that has asked for nothing), no wait.
  packages.length = 0;
  const lone = new PackageTools({ body: body(), data, library: library(), planner: client, agent: "Lone", planPollMs: 60_000 });
  const started = Date.now();
  assert.match(await lone.execute("work_packages", { wait_seconds: 20 }), /^No open work package\./);
  assert.ok(Date.now() - started < 2000, "it did not wait");
  await helper.close();
  await lone.close();
});


test("BUILD_SETTLEMENT_PLOTS: an owner's ceiling on a settlement's buildings, none unless set", () => {
  assert.equal(settlementPlots({}), null);
  assert.equal(settlementPlots({ BUILD_SETTLEMENT_PLOTS: " 5 " }), 5);
  assert.equal(settlementPlots({ BUILD_SETTLEMENT_PLOTS: "1000" }), 1000, "a town of a thousand buildings is its owner's to ask for");
  assert.throws(() => settlementPlots({ BUILD_SETTLEMENT_PLOTS: "0" }), /whole number from 1,/);
  assert.throws(() => settlementPlots({ BUILD_SETTLEMENT_PLOTS: "many" }), /whole number from 1,/);
});

test("w11: plan_settlement on ground an unfinished plan holds goes on with that plan (a task taken up again planned a second village across the first), its failed plots tried again, its ground kept clear", async () => {
  const calls: string[] = [];
  const plot = (key: string, kind: string, status: string, origin: number[], extra: Record<string, unknown> = {}) => ({ key, kind, status, statusDetail: status === "failed" ? "non-terrain block minecraft:chest occupies the ground at (171, 62, 79)" : "", size: [10, 8, 9], origin, prompt: "", placed: true, ...extra });
  const old = { id: "plan_old", status: "released", plots: [plot("townhall", "building", "failed", [169, 63, 71]), plot("catch-hut", "building", "generating", [171, 64, 85]), plot("road-1", "road", "queued", [172, 58, 78], { size: [7, 12, 12], roadCells: [[174, 80], [175, 81]] })] };
  const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url.pathname}`);
    if (method === "GET" && url.pathname === "/api/settlements") {
      return json(200, { settlements: [{ id: "stl_old", origin: [168, 60], size: [32, 32], createdAt: "2026-11-29T22:44:00Z", plans: [{ id: "plan_old", revision: 1, status: "released" }] }, { id: "stl_built", origin: [400, 400], size: [32, 32], createdAt: "2026-11-28T10:00:00Z", plans: [{ id: "plan_built", revision: 1, status: "released" }] }] });
    }
    if (method === "GET" && url.pathname === "/api/plans/plan_old") return json(200, { plan: old });
    if (method === "GET" && url.pathname === "/api/plans/plan_built") return json(200, { plan: { id: "plan_built", status: "released", plots: [plot("hut", "building", "applied", [401, 64, 401])] } });
    if (method === "POST" && url.pathname === "/api/plans/plan_old/plots/townhall/retry") {
      old.plots[0] = plot("townhall", "building", "queued", [169, 63, 71]);
      return json(200, { plot: old.plots[0] });
    }
    if (url.pathname === "/api/packages") return json(200, { packages: [] });
    return json(404, { detail: `no ${method} ${url.pathname}` });
  }) as typeof fetch;
  const tools = new PackageTools({ body: body(), data, library: library(), planner: new PlannerClient({ baseUrl: "http://planner.test", fetch: fetchFn }), agent: "MrBob", planPollMs: 60_000 });
  // The second asking: another rectangle, across a corner of the first.
  const answer = await tools.execute("plan_settlement", { description: "a fishing village", buildings: 2, x: 144, z: 76, width: 32, depth: 32, blocks: null });
  assert.match(answer, /^The planner already holds a settlement on this ground that is not finished \(plan plan_old, asked for before this task was taken up again\)\. It goes on with that one, and no second one is planned over it:/);
  assert.match(answer, /- townhall: building 10x8x9 at \(169, 71\), queued/);
  assert.match(answer, /- catch-hut: building 10x8x9 at \(171, 85\), generating/);
  assert.match(answer, /Tried again now: townhall \(it had failed: non-terrain block minecraft:chest occupies the ground at \(171, 62, 79\)\)\./);
  assert.deepEqual(calls, ["GET /api/settlements", "GET /api/plans/plan_old", "POST /api/plans/plan_old/plots/townhall/retry", "GET /api/plans/plan_old", "GET /api/packages"], "nothing surveyed, composed or released");
  assert.match(await tools.execute("plan_settlement", { description: "another", buildings: 2, x: 144, z: 76, width: 32, depth: 32, blocks: null }), /^Error: the planner is still at work on the settlement you asked for/);
  // Its ground is kept clear of a leaving agent's chest: the buildings with their seam, the road's cells.
  assert.equal(keptClearAt(171, 79), "townhall");
  assert.equal(keptClearAt(167, 80), "townhall", "the seam");
  assert.equal(keptClearAt(166, 80), null, "beside it");
  assert.equal(keptClearAt(175, 81), "townhall", "under the seam the road's cell is the building's too");
  assert.deepEqual(sitesOf(old as never).filter((x) => x.name === "road-1").map((x) => x.min), [{ x: 174, z: 80 }, { x: 175, z: 81 }]);
  // w21: a building's closed box is the box its package builds. The village's town hall: its plot at y 64, its
  // foundation at 62 and its floor at 63, where a walk dug in under the floor.
  const hall = { id: "p", plots: [{ key: "town-hall", kind: "building", origin: [150, 64, 73], size: [16, 12, 14], status: "building" }] };
  const box = [{ kind: "building", plotKey: "town-hall", status: "claimed", box: [[151, 62, 73], [165, 73, 86]] }];
  assert.deepEqual(sitesOf(hall as never, box as never).filter((x) => x.guard), [{ name: "town-hall", min: { x: 151, z: 73 }, max: { x: 165, z: 86 }, guard: { minY: 62, maxY: 73 } }]);
  assert.deepEqual(sitesOf(hall as never, [{ ...box[0], status: "cancelled" }] as never).filter((x) => x.guard), [], "no package out, nothing built to close");
  // w23: a road's cells are closed too, each cell of its line with its width round it, from its bed to its lamps.
  const road = { id: "p", plots: [{ key: "road-1", kind: "road", origin: [156, 59, 60], size: [8, 11, 15], status: "applied", roadCells: [[159, 71]], roadProfile: [{ x: 158, y: 63, z: 72, width: 1 }, { x: 159, y: 63, z: 71, width: 3 }] }] };
  assert.deepEqual(sitesOf(road as never, []).filter((x) => x.guard), [
    { name: "road-1", min: { x: 158, z: 72 }, max: { x: 158, z: 72 }, guard: { minY: 62, maxY: 66 }, road: true },
    { name: "road-1", min: { x: 158, z: 70 }, max: { x: 160, z: 72 }, guard: { minY: 62, maxY: 66 }, road: true }
  ]);
  // ct19: a piece of a town's wall is kept clear and closed as rows of its columns, from its foot to the row's
  // highest column: here two rows of four (the parapet with a merlon on every other cell, the walk behind it).
  const stretch = {
    id: "p",
    plots: [
      {
        key: "wall-north-1",
        kind: "wall",
        origin: [200, 62, 300],
        size: [4, 10, 2],
        status: "queued",
        roadCells: [[200, 300], [201, 300], [202, 300], [203, 300], [200, 301], [201, 301], [202, 301], [203, 301]],
        roadProfile: [
          ...[200, 201, 202, 203].map((x) => ({ x, y: x % 2 === 0 ? 71 : 70, z: 300, shape: "parapet", width: 1 })),
          ...[200, 201, 202, 203].map((x) => ({ x, y: 69, z: 301, shape: "walk", width: 1 }))
        ]
      }
    ]
  };
  assert.deepEqual(sitesOf(stretch as never, []), [
    { name: "wall-north-1", min: { x: 200, z: 300 }, max: { x: 203, z: 300 } },
    { name: "wall-north-1", min: { x: 200, z: 300 }, max: { x: 203, z: 300 }, guard: { minY: 62, maxY: 71 }, wall: true },
    { name: "wall-north-1", min: { x: 200, z: 301 }, max: { x: 203, z: 301 } },
    { name: "wall-north-1", min: { x: 200, z: 301 }, max: { x: 203, z: 301 }, guard: { minY: 62, maxY: 69 }, wall: true }
  ]);
  keepClear("plan_wall", sitesOf(stretch as never, []));
  assert.equal(keptClearAt(202, 301), "wall-north-1", "no chest in the wall's line");
  assert.equal(guardedSite({ x: 202, y: 66, z: 300 })?.wall, true, "the wall's own cell");
  assert.equal(guardedSite({ x: 202, y: 72, z: 300 }), null, "above its merlons");
  assert.equal(guardedSite({ x: 202, y: 66, z: 302 }), null, "behind the wall walk");
  keepClear("plan_wall", []);
  // Told no packages at all (the planner did not answer): the plot's rectangle, from two below its height.
  assert.deepEqual(sitesOf(hall as never).filter((x) => x.guard).map((x) => x.guard), [{ minY: 62, maxY: 75 }]);
  await tools.close();
  keepClear("plan_old", []);

  // Ground nobody holds, or only a built village: planned as ever.
  calls.length = 0;
  const fresh = new PackageTools({ body: body(), data, library: library(), planner: new PlannerClient({ baseUrl: "http://planner.test", fetch: fetchFn }), agent: "MrBob", planPollMs: 60_000 });
  await fresh.execute("plan_settlement", { description: "a hamlet", buildings: 2, x: 390, z: 390, width: 32, depth: 32, blocks: null });
  // (w21: the built village's packages are read for its buildings' closed boxes.)
  assert.deepEqual(calls.filter((c) => c !== "GET /api/packages" && !c.includes("/world-relay/")), ["GET /api/settlements", "GET /api/plans/plan_built", "POST /api/settlements"], "a built village there is no plan to go on with");
  await fresh.close();
});

test("w11: a task taken up again that asks for its packages first: work_packages goes on with the planner's unfinished plan once (and starts nothing for a sub-agent)", async () => {
  const calls: string[] = [];
  const plan = { id: "plan_old", status: "released", plots: [{ key: "catch-hut", kind: "building", status: "queued", statusDetail: "world API /world/terrain is not answering", size: [4, 6, 5], origin: [171, 64, 85], prompt: "", placed: true }] };
  const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(`${init?.method ?? "GET"} ${url.pathname}`);
    if (url.pathname === "/api/settlements") return json(200, { settlements: [{ id: "stl_old", origin: [168, 60], size: [32, 32], createdAt: "2026-11-29T22:44:00Z", plans: [{ id: "plan_old", status: "released" }] }] });
    if (url.pathname === "/api/plans/plan_old") return json(200, { plan });
    if (url.pathname === "/api/packages") return json(200, { packages: [] });
    return json(404, { detail: "none" });
  }) as typeof fetch;
  const planner = new PlannerClient({ baseUrl: "http://planner-again.test", fetch: fetchFn });
  // A sub-agent building its parent's packages looks for nothing: the settlement is its parent's.
  const child = new PackageTools({ body: body(), data, library: library(), planner, agent: "Sara", planPollMs: 60_000, followsOthers: true });
  await child.execute("work_packages", { wait_seconds: null });
  assert.ok(!calls.includes("GET /api/settlements"));
  const root = new PackageTools({ body: body(), data, library: library(), planner, agent: "MrBob", planPollMs: 60_000 });
  const first = await root.execute("work_packages", { wait_seconds: null });
  assert.match(first, /No open work package\..*The settlement: catch-hut queued\./s);
  assert.match(`${first}\n${root.pending() ?? ""}`, /The planner already holds a settlement on this ground that is not finished \(plan plan_old/);
  assert.equal(keptClearAt(172, 86), "catch-hut");
  assert.equal(calls.filter((c) => c === "GET /api/settlements").length, 1);
  await root.execute("work_packages", { wait_seconds: null });
  assert.equal(calls.filter((c) => c === "GET /api/settlements").length, 1, "looked for once");
  await root.close();
  await child.close();
  keepClear("plan_old", []);
});

test("w14: the area follows the buildings: its side from what was planned, larger while something finds no place, narrower once for many small huts", () => {
  assert.deepEqual([1, 3, 5, 10, 100, 1000].map((n) => squareFor(n)), [21, 37, 47, 67, 210, 665], "the first guess: 21 by 21 a building, however many");
  // The village of 2026-11-30 as the planner planned it then: 16x12x14, 14x8x12, 8x7x9, 9x7x8, 9x7x9.
  const village = [[16, 12, 14], [14, 8, 12], [8, 7, 9], [9, 7, 8], [9, 7, 9]];
  assert.equal(sideFor(village), 44);
  assert.equal(nextSide(47, 44, 0, 0), null, "five ordinary buildings on the first guess: the plan stands");
  assert.equal(nextSide(47, 44, 2, 0), 64, "two found no place (water, a slope): a third wider");
  assert.equal(nextSide(47, 80, 1, 0), 80, "larger buildings than the guess reckoned: what they need");
  // A hundred huts of 5 by 5: far less than a hundred ordinary buildings.
  const huts = Array.from({ length: 100 }, () => [5, 5, 5]);
  assert.equal(sideFor(huts), 126);
  assert.equal(nextSide(210, 126, 0, 0), 139, "narrower, once");
  assert.equal(nextSide(139, 126, 0, 1), null);
  assert.equal(nextSide(139, 126, 3, 1), 188, "and wider again where the narrower one did not hold them");
});

test("ct21: three densities, the planner's own table: the ground a building is first given, and what the planned ones need", () => {
  // the pipeline's settlement_planner/density.py, which says why these numbers; its test holds the same three sets.
  assert.deepEqual(DENSITIES, { dense: { ground: 16, clearance: 3, gap: 4 }, normal: { ground: 21, clearance: 5, gap: 6 }, loose: { ground: 27, clearance: 8, gap: 9 } });
  assert.deepEqual(["dense", "normal", "loose"].map((d) => squareFor(25, d)), [80, 105, 135]);
  assert.equal(squareFor(25, undefined), 105, "none said (an older planner): normal");
  const houses = Array.from({ length: 25 }, () => [9, 7, 9]);
  assert.deepEqual(["dense", "normal", "loose"].map((d) => sideFor(houses, d)), [75, 86, 103]);
});

test("ct23: the area is as long as its longest building, not only as large as the buildings' ground", () => {
  // A warehouse 34 long with two huts: 36 a side by its ground, 46 to hold it with a gap at each end.
  assert.equal(sideFor([[10, 8, 34], [7, 6, 7], [7, 6, 7]]), 46);
  assert.equal(sideFor([[34, 8, 10], [7, 6, 7], [7, 6, 7]], "dense"), 42, "whichever way it lies; a dense one's gap is 4");
  assert.equal(nextSide(37, 46, 1, 0), 50, "it found no place on the first guess: at least what it needs");
});

/** A planner whose ground holds a building for every `ground` blocks of area: what is over stays unplaced. */
function fakeFittingPlanner(sizes: number[][], ground = 400, density?: string) {
  const calls: Array<{ method: string; path: string; body: Record<string, unknown> | null }> = [];
  let area = 0;
  let n = 0;
  const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const plots = () => sizes.map((size, i) => ({ key: `house-${i + 1}`, kind: "building", status: "planned", statusDetail: "", size, origin: i < Math.floor(area / ground) ? [10 + 20 * i, 64, 20] : null, prompt: "a house", placed: i < Math.floor(area / ground) }));
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ method, path: url.pathname, body });
    const plan = { id: `plan_${n}`, status: "draft", plots: plots(), roadStyle: { surface: "minecraft:gravel" }, ...(density ? { density } : {}) };
    if (method === "GET" && url.pathname === "/api/settlements") return json(200, { settlements: [] });
    if (method === "POST" && url.pathname === "/api/settlements") {
      n += 1;
      area = body.size[0] * body.size[1];
      return json(201, { settlement: { id: `stl_${n}` }, plan: { id: `plan_${n}` } });
    }
    if (method === "POST" && /\/compose$/.test(url.pathname)) return json(200, { plan, notes: [], unplaced: plan.plots.filter((p) => !p.placed).map((p) => p.key) });
    if (method === "DELETE") return new Response(null, { status: 204 });
    if (method === "POST" && /\/roads$/.test(url.pathname)) return json(200, { plan });
    if (method === "POST" && /\/release$/.test(url.pathname)) return json(200, { plan: { ...plan, status: "released", plots: plan.plots.filter((p) => p.placed) } });
    if (method === "GET" && /^\/api\/plans\//.test(url.pathname)) return json(200, { plan });
    if (url.pathname === "/api/packages") return json(200, { packages: [] });
    return json(404, { detail: `no ${method} ${url.pathname}` });
  }) as typeof fetch;
  return { client: new PlannerClient({ baseUrl: `http://planner-fit-${sizes.length}.test`, fetch: fetchFn }), calls };
}

test("w14: plan_settlement with no area named sets it round the place and makes it larger until every building has its place; no size and no number is too large", async () => {
  // Five buildings of 12 by 12: the first guess (47 by 47 round the place) holds five here, so the plan stands at once.
  const five = fakeFittingPlanner(Array.from({ length: 5 }, () => [12, 8, 12]));
  const tools = new PackageTools({ body: body(), data, library: library(), planner: five.client, agent: "Builder", planPollMs: 60_000 });
  assert.doesNotMatch(tools.tools[0].description, /At most/, "no ceiling on the buildings unless the owner set one");
  const answer = await tools.execute("plan_settlement", { description: "a fishing village", buildings: 5, x: 100, z: 200, width: null, depth: null, blocks: null });
  assert.match(answer, /^The planner planned the settlement \(plan plan_1\) on the area from \(77, 177\), 47 blocks east and 47 south/);
  const surveyed = five.calls.filter((c) => c.method === "POST" && c.path === "/api/settlements");
  assert.deepEqual(surveyed.map((c) => c.body?.size), [[47, 47]]);
  assert.deepEqual(surveyed[0].body?.origin, [77, 177], "a square round the place");
  assert.equal(five.calls.find((c) => /compose$/.test(c.path))?.body?.area_follows, true, "the composer is told that the ground follows");
  await tools.close();

  // Forty halls of 30 by 30: the planner gave every one its place on the first guess, so the plan stands.
  const town = fakeFittingPlanner(Array.from({ length: 40 }, () => [30, 12, 30]));
  const big = new PackageTools({ body: body(), data, library: library(), planner: town.client, agent: "Builder", planPollMs: 60_000 });
  const second = await big.execute("plan_settlement", { description: "a town of forty halls", buildings: 40, x: 0, z: 0, width: null, depth: null, blocks: null });
  const sides = town.calls.filter((c) => c.method === "POST" && c.path === "/api/settlements").map((c) => (c.body?.size as number[])[0]);
  assert.deepEqual(sides, [133], "nothing unplaced: not set anew");
  assert.match(second, /133 blocks east and 133 south/);
  await big.close();

  // The ground holds fewer than asked on the first guess: wider, and the first draft is dropped.
  const tight = fakeFittingPlanner(Array.from({ length: 12 }, () => [12, 8, 12]), 600);
  const third = new PackageTools({ body: body(), data, library: library(), planner: tight.client, agent: "Builder", planPollMs: 60_000 });
  const fitted = await third.execute("plan_settlement", { description: "twelve houses", buildings: 12, x: 0, z: 0, width: null, depth: null, blocks: null });
  const tried = tight.calls.filter((c) => c.method === "POST" && c.path === "/api/settlements").map((c) => (c.body?.size as number[])[0]);
  assert.deepEqual(tried, [73, 99], "73 by 73 held eight of the twelve: a third wider, which holds them all");
  assert.equal(tight.calls.filter((c) => c.method === "DELETE" && c.path === "/api/settlements/stl_1").length, 1, "the first draft is gone");
  assert.match(fitted, /Notes: the area was set anew to fit the buildings \(before: 73 by 73 \(/);
  await third.close();
});

test("ct21: a settlement the planner planned dense is planned once more on a dense settlement's ground, and told its level", async () => {
  // Nine houses of 9 by 9. The first guess is the normal one (63 by 63); the composition chose "dense".
  const close = fakeFittingPlanner(Array.from({ length: 9 }, () => [9, 7, 9]), 200, "dense");
  const tools = new PackageTools({ body: body(), data, library: library(), planner: close.client, agent: "Builder", planPollMs: 60_000 });
  const answer = await tools.execute("plan_settlement", { description: "nine houses close together round a well", buildings: 9, x: 0, z: 0, width: null, depth: null, blocks: null });
  const tried = close.calls.filter((c) => c.method === "POST" && c.path === "/api/settlements").map((c) => (c.body?.size as number[])[0]);
  assert.deepEqual(tried, [63, 48], "16 by 16 a building instead of 21 by 21");
  const asked = close.calls.filter((c) => /compose$/.test(c.path)).map((c) => c.body?.density);
  assert.deepEqual(asked, [undefined, "dense"], "the first composition chooses; the second is told what was chosen");
  assert.match(answer, /48 blocks east and 48 south, dense \(3 blocks kept free round a building\), and is designing its buildings now/);
  assert.match(answer, /before: 63 by 63 \(the first guess, for buildings at the normal distance; it is planned dense\)/);
  await tools.close();
});

test("w14: an area its owner named is taken as it is, however large, and a ceiling only where the owner set one", async () => {
  const wide = fakeFittingPlanner(Array.from({ length: 3 }, () => [12, 8, 12]));
  const tools = new PackageTools({ body: body(), data, library: library(), planner: wide.client, agent: "Builder", planPollMs: 60_000, maxPlots: 5 });
  assert.match(tools.tools[0].description, /At most 5 buildings in one settlement here\.$/);
  const ask = (args: Record<string, unknown>): Promise<string> => tools.execute("plan_settlement", { description: "a town", buildings: 3, x: 0, z: 0, width: 400, depth: 400, blocks: null, ...args });
  assert.match(await ask({ buildings: 6 }), /^Error: at most 5 buildings in one settlement here \(BUILD_SETTLEMENT_PLOTS\)/);
  assert.match(await ask({ depth: null }), /^Error: width and depth come together/);
  assert.match(await ask({ width: 8, depth: 8 }), /^Error: an area is 16 blocks a side or more/);
  assert.equal(wide.calls.length, 0, "refused before anything is sent");
  assert.match(await ask({}), /on the area from \(0, 0\), 400 blocks east and 400 south/);
  assert.deepEqual(wide.calls.find((c) => c.method === "POST" && c.path === "/api/settlements")?.body?.size, [400, 400]);
  assert.equal(wide.calls.find((c) => /compose$/.test(c.path))?.body?.area_follows, undefined, "a named area is fixed ground");
  await tools.close();
});

test("mp1: holds and settlements across a team's processes: a package an agent elsewhere holds is not offered here, this process's hold is told on, and a settlement asked for elsewhere is a helper's to wait for and to see end", async () => {
  const { client, packages } = fakeSettlementPlanner();
  const url = (client as unknown as { url: string }).url;
  const told: TeamNews[] = [];
  shareWithTeam((news) => void told.push(news));
  const here = new PackageTools({ body: body(), data, library: library(), planner: client, agent: "Builder_s2", planPollMs: 60_000, followsOthers: true });
  try {
    packages.push(pkg("pkg_a", { status: "open" }));
    // An agent in another process listed pkg_a first.
    fromTeam({ kind: "hold", id: "pkg_a", agent: "Builder_s1", until: Date.now() + 30_000 });
    assert.equal(told.length, 0, "what another process told is not passed on again");
    assert.match(await here.execute("work_packages", { wait_seconds: null }), /^No open work package\. Others are building: pkg_a \([^)]*Builder_s1 takes it now\)/);
    // It let go (it took another): offered here now, and this agent's hold is told to the others.
    fromTeam({ kind: "release", agent: "Builder_s1" });
    assert.match(await here.execute("work_packages", { wait_seconds: null }), /pkg_a: [^\n]*\(held for you for 30 s: take it\)\./);
    assert.deepEqual(told.map((n) => (n.kind === "hold" ? [n.kind, n.id, n.agent] : [n.kind])), [["hold", "pkg_a", "Builder_s2"]]);
    assert.ok(teamNewsNow().some((n) => n.kind === "hold" && n.id === "pkg_a" && n.agent === "Builder_s2"), "a process that joins the team is told it too");
    // The settlement its parent, in another process, asked this planner for: at work, then built.
    packages.length = 0;
    const plot = (status: string) => ({ key: "hall", kind: "building", status, statusDetail: "", size: [7, 6, 7], origin: [10, 64, 20], prompt: "a hall", placed: true });
    const settlement = (status: string, over: boolean): TeamNews => ({ kind: "settlement", url, planId: "plan_x", description: "a village", started: Date.now(), view: { id: "plan_x", status: "released", plots: [plot(status)] } as never, done: over, ended: over });
    fromTeam(settlement("designing", false));
    assert.match(await here.execute("work_packages", { wait_seconds: null }), /^No open work package\. The settlement: hall designing\./);
    const started = Date.now();
    setTimeout(() => fromTeam(settlement("applied", true)), 300);
    assert.match(await here.execute("work_packages", { wait_seconds: 30 }), /^No open work package: the settlement is built\./);
    assert.ok(Date.now() - started < 15_000, "its wait ended with the settlement, not at its own end");
    fromTeam({ kind: "settlement_gone", url, planId: "plan_x" });
    assert.ok(!teamNewsNow().some((n) => n.kind === "settlement"), "gone with the process that held it");
  } finally {
    shareWithTeam(null);
    await here.close();
  }
});

test("w17, ct33: the settlement's last round: an acceptance package for each building, for the settlement's agent and its builders, and finished only with it", async () => {
  const { client, plan, packages } = fakeSettlementPlanner();
  const root = new PackageTools({ body: body(), data, library: library(), planner: client, agent: "MrBob", planPollMs: 60_000 });
  const child = new PackageTools({ body: body(), data, library: library(), planner: client, agent: "Sara", planPollMs: 60_000, followsOthers: true });
  await root.execute("plan_settlement", { description: "two cottages with a road", buildings: 2, x: 0, z: 8, width: 48, depth: 40, blocks: null });
  // Every plot built; the planner hands out the acceptance of the first cottage.
  for (const p of plan.plots) p.status = "applied";
  packages.push(pkg("pkg_built", { status: "built", finishedAt: "2026-11-30T05:00:00Z" }));
  packages.push(pkg("pkg_acc", { kind: "acceptance", plotKey: "cottage-1", status: "open" }));
  const seen = await root.execute("work_packages", { wait_seconds: null });
  assert.match(seen, /^Open work packages, in the planner's order:\npkg_acc: acceptance of cottage-1/);
  assert.match(`${seen}\n${root.pending() ?? ""}`, /Every plot of the settlement is built\. Its last round, for you and your builders: 1 acceptance package, one for each building and each road/);
  assert.match(root.holdFinish(true) ?? "", /^The settlement is built but not accepted yet: 1 acceptance package waits for the last round: work_packages lists them; build them, you and your builders, until none is left\./);
  // ct33: a builder is offered it too (the castle town's builders read "No open work package"
  // while their manager took fifty one by one), and is told once what it is.
  packages.push(pkg("pkg_acc2", { kind: "acceptance", plotKey: "cottage-2", status: "open" }));
  const offered = await child.execute("work_packages", { wait_seconds: null });
  assert.match(offered, /^Open work packages, in the planner's order:\n/);
  assert.match(offered, /pkg_acc2: acceptance of cottage-2/);
  assert.match(offered, /\nAn acceptance is the settlement's last round: it checks a finished building or road against its plan\. Take it as any other package/);
  assert.doesNotMatch(await child.execute("work_packages", { wait_seconds: null }), /An acceptance is the settlement's last round/, "said once");
  assert.doesNotMatch(seen, /An acceptance is the settlement's last round/, "the settlement's own agent hears it as news");
  packages.find((p) => p.id === "pkg_acc2")!.status = "built";
  // Accepted: finished.
  packages.find((p) => p.id === "pkg_acc")!.status = "built";
  const after = await root.execute("work_packages", { wait_seconds: null });
  assert.match(`${after}\n${root.pending() ?? ""}`, /The planner has the settlement finished: every plot is built \(3\) and every building and road accepted\./);
  assert.equal(root.holdFinish(true), null);
  await root.close();
  await child.close();
});

test("ct42: an ended settlement with a plot given up tells the builders nothing is left to wait for", () => {
  const plot = (key: string, status: string, statusDetail = "") => ({ key, kind: "road", status, statusDetail, size: [1, 1, 1], origin: null, prompt: "", placed: true });
  const view = { plots: [plot("inn", "applied"), plot("main-street-west-gate", "failed", "given up after 3 tries: road column (334, -1064) needs cut 6; limit is 2")] } as never;
  const said = endedWithout(view);
  assert.match(said, /main-street-west-gate \(given up after 3 tries: road column/);
  assert.match(said, /nothing left to wait for/);
  assert.doesNotMatch(said, /look again later/);
  assert.equal(endedWithout({ plots: [plot("inn", "applied")] } as never), "Every plot is built.");
});

// ct48 (the owner, 2026-12-03, after town4-s7): a smithy of 611 cells came back one cell short five times, and its
// district's streets waited for the package for good. Short of single blocks that failed with an error: built.
test("ct48: a package short of single cells that failed with an error of their own counts as built; one that waits for something does not", () => {
  const cell = (x: number) => ({ pos: { x, y: 66, z: -1054 }, action: "place" as const, target: blockState("water_cauldron"), world: blockState("air") });
  const report = (failures: BuildReport["failures"], extra: Partial<BuildReport> = {}): BuildReport => ({ passes: 6, placed: 0, dug: 0, poured: 0, adjusted: 0, retried: 0, failures, helpers: { placed: 0, left: [] }, remaining: { place: 1, replace: 0, dig: 0, drain: 0, adjust: 0 }, matching: 610, unknown: 0, seconds: 30, ...extra });
  const noWay = { pos: { x: 426, y: 66, z: -1054 }, kind: "place", why: "no way to place water_cauldron with these properties is known" };
  // The smithy: one cell of 611, the same error in every pass.
  assert.deepEqual(builtButFor([cell(426)], report([noWay, noWay]), 611, {}), [noWay]);
  // Seven of 611 are single blocks still; eight are not.
  const many = (n: number) => Array.from({ length: n }, (_, i) => cell(400 + i));
  const failures = (n: number) => many(n).map((c) => ({ pos: c.pos, kind: "place", why: "did not come out right" }));
  assert.equal(builtButFor(many(7), report(failures(7)), 611, {})?.length, 7);
  assert.equal(builtButFor(many(8), report(failures(8)), 611, {}), null);
  // A small package: one cell at most, and never all of it.
  assert.equal(builtButFor(many(1), report(failures(1)), 60, {})?.length, 1);
  assert.equal(builtButFor(many(2), report(failures(2)), 60, {}), null);
  assert.equal(builtButFor(many(1), report(failures(1)), 1, {}), null, "a package of one cell that failed is not built");
  // Waiting, not failed: the builder lacks the block, the build was stopped, somebody stands in the cell, the cell is kept open for another.
  assert.equal(builtButFor([cell(426)], report([noWay]), 611, { cauldron: 1 }), null);
  assert.equal(builtButFor([cell(426)], report([noWay], { stopped: "night falls" }), 611, {}), null);
  assert.equal(builtButFor([cell(426)], null, 611, {}), null);
  assert.equal(builtButFor([cell(426)], report([{ ...noWay, why: "MrBob stands in (426, 66, -1054)" }]), 611, {}), null);
  assert.equal(builtButFor([cell(426)], report([{ ...noWay, why: "none carried" }]), 611, {}), null);
  assert.equal(builtButFor([cell(426)], report([{ ...noWay, why: "kept open as the way in to (427, 66, -1054), which waits for cauldron" }]), 611, {}), null);
  // A cell left with no failure said (never tried): handed back.
  assert.equal(builtButFor([cell(426), cell(427)], report([noWay]), 611, {}), null);
});
