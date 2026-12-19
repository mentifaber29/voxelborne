// Round swall1 (docs/phases/swall1.md): a wall is a choice of any settlement, not only of a town in districts.
//
// 2026-12-15: an owner asked for a fishing village of ten buildings "with a wall round the whole village". A wall was
// a town's alone (ct19: more than forty buildings, in districts, the town call decides it), so the village's plan came
// back with ten buildings and eleven roads, no wall, and nothing in the answer said so. The owner's word: the wall is
// to be chosen freely, bound to nothing like a town. plan_settlement takes it as an argument, the planner lays it
// (the pipeline's service/settlement_wall.py; its tests build one through), and the answer says what it came to.
// Here without a server and without a model: the package tools against a planner double.
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { BuildBody } from "./agentTools";
import { blockDataFor } from "./blockData";
import { parseBlockState } from "./blockState";
import { StructureLibrary } from "./library";
import { PackageTools, squareFor, WALL, wallAsked, wallSaid } from "./packageTools";
import { PlannerClient } from "./planner";
import { strictSchemaProblems } from "../brain/llm/anthropicClient";

const data = blockDataFor();
const library = (): StructureLibrary => StructureLibrary.standard(data, path.join(os.tmpdir(), "no-structures-here"));

function body(name: string): BuildBody {
  const bot = {
    username: name,
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    registry: require("prismarine-registry")(data.version),
    world: { getColumn: () => null },
    game: { minY: -64, height: 384, dimension: "overworld" },
    entity: { position: { x: 0.5, y: 65, z: 0.5 }, yaw: 0 },
    blockAt: (p: { y: number }) => {
      const s = p.y < 64 ? parseBlockState("stone") : parseBlockState("air");
      return { name: s.name, getProperties: () => ({}) };
    },
    inventory: { items: () => [], slots: new Array(9).fill(null) }
  } as unknown as Bot;
  return { bot, context: () => { throw new Error("no body in a unit test"); }, settled: async () => undefined, busy: false };
}

interface Plot {
  key: string;
  kind: string;
  status: string;
  statusDetail: string;
  size: number[];
  origin: number[] | null;
  prompt: string;
  placed: boolean;
}
const hut = (key: string, x: number): Plot => ({ key, kind: "building", status: "planned", statusDetail: "", size: [9, 7, 9], origin: [x, 64, 20], prompt: `a hut, ${key}`, placed: true });
const piece = (key: string): Plot => ({ key, kind: "wall", status: "planned", statusDetail: "", size: [24, 9, 2], origin: [0, 62, 0], prompt: "A stretch of the settlement's wall", placed: true });

/** A planner with one plan. `lays`: whether it knows a settlement's wall (false: a planner of before the round). */
function fakePlanner(name: string, lays = true) {
  const calls: Array<{ line: string; sent: Record<string, unknown> | null }> = [];
  let plots: Plot[] = [hut("hut-1", 10), hut("hut-2", 30), hut("hut-3", 50)];
  let walled: Record<string, unknown> | null = null;
  const json = (status: number, answer: unknown): Response => new Response(JSON.stringify(answer), { status, headers: { "Content-Type": "application/json" } });
  const plan = (status = "draft") => ({ id: "plan_w", status, plots, roadStyle: { surface: "minecraft:gravel" } });
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const sent = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push({ line: `${method} ${url.pathname}`, sent });
    if (method === "GET" && url.pathname === "/api/settlements") return json(200, { settlements: [] });
    if (method === "POST" && url.pathname === "/api/settlements") {
      walled = lays ? ((sent?.wall as Record<string, unknown> | undefined) ?? null) : null;
      return json(201, { settlement: { id: "stl_w" }, plan: { id: "plan_w" } });
    }
    if (method === "POST" && url.pathname === "/api/plans/plan_w/compose") return json(200, { plan: plan(), notes: [], unplaced: [] });
    if (method === "POST" && url.pathname === "/api/plans/plan_w/roads") {
      plots = [...plots.filter((p) => p.kind === "building"), { ...hut("road-1", 0), kind: "road", size: [20, 5, 3] }];
      return json(200, { plan: plan() });
    }
    if (method === "POST" && url.pathname === "/api/plans/plan_w/wall") {
      if (!lays) return json(404, { detail: "Not Found" });
      if (!walled) return json(409, { detail: "this settlement has no wall: name its material and its height to give it one" });
      plots = [...plots, { ...hut("gate-street-south", 0), kind: "road", size: [3, 5, 14] }, piece("tower-north-west"), piece("tower-north-east"), piece("wall-north-1"), piece("wall-south-1")];
      return json(200, {
        plan: plan(),
        wall: { material: `minecraft:${String(walled.material)}`, height: walled.height, cells: 236, pieces: 4, gates: [{ side: "south", cell: [30, 59] }], notes: ["12 cells of the wall's line are water: the wall stops at the bank there, with a tower, and the settlement is open to the water"] }
      });
    }
    if (method === "POST" && url.pathname === "/api/plans/plan_w/release") return json(200, { plan: plan("released") });
    if (method === "DELETE" && url.pathname === "/api/settlements/stl_w") return new Response(null, { status: 204 });
    if (method === "GET" && url.pathname === "/api/plans/plan_w") return json(200, { plan: plan("released") });
    if (url.pathname === "/api/packages") return json(200, { packages: [] });
    return json(404, { detail: `no ${method} ${url.pathname}` });
  }) as typeof fetch;
  return { client: new PlannerClient({ baseUrl: `http://planner-swall1-${name}.test`, fetch: fetchFn }), calls };
}

const ASK = { description: "a fishing village of three huts", buildings: 3, x: 0, z: 0, width: null, depth: null, blocks: null };
const tools = (planner: PlannerClient): PackageTools => new PackageTools({ body: body("Toby"), data, library: library(), planner, agent: "Toby", planPollMs: 60_000, eyes: false });

test("swall1: the wall's numbers are the planner's", () => {
  // The pipeline's settlement_planner/town_wall.py (BORDER, MIN_HEIGHT, MAX_HEIGHT) and service/settlement_wall.py
  // (MIN_SIDE); tests/test_planner_settlement_wall.py holds the same four.
  assert.deepEqual(WALL, { border: 6, sideMin: 34, heightMin: 4, heightMax: 12 });
});

test("swall1: a wall is its block, the height of its wall walk and the sides with a gate; a wrong one is said", () => {
  assert.equal(wallAsked(null), null);
  assert.equal(wallAsked(undefined), null);
  assert.deepEqual(wallAsked({ material: "minecraft:stone_bricks", height: 5, gates: [] }), { material: "stone_bricks", height: 5 });
  assert.deepEqual(wallAsked({ material: " cobblestone ", height: 4, gates: ["south", "north", "south"] }), { material: "cobblestone", height: 4, gates: ["north", "south"] });
  assert.match(String(wallAsked({ material: "", height: 5, gates: [] })), /^Error: wall\.material is the block/);
  assert.match(String(wallAsked({ material: "stone", height: 3, gates: [] })), /^Error: wall\.height .* from 4 to 12/);
  assert.match(String(wallAsked({ material: "stone", height: 5.5, gates: [] })), /^Error: wall\.height/);
  assert.match(String(wallAsked({ material: "stone", height: 5, gates: ["up"] })), /^Error: wall\.gates names sides \(north, east, south, west\), not "up"/);
  assert.match(String(wallAsked("stone")), /^Error: wall is null, or/);
});

test("swall1: plan_settlement offers the wall as a strict, required argument that may be null", () => {
  const { client } = fakePlanner("schema");
  const t = tools(client);
  const tool = t.tools.find((x) => x.name === "plan_settlement");
  assert.ok(tool);
  const parameters = tool.parameters as { properties: Record<string, { type: unknown; required?: string[] }>; required: string[] };
  assert.ok(parameters.required.includes("wall"));
  assert.deepEqual(parameters.properties.wall.type, ["object", "null"]);
  assert.deepEqual(parameters.properties.wall.required, ["material", "height", "gates"]);
  assert.deepEqual(strictSchemaProblems(tool.parameters), []);
  assert.match(tool.description, /A wall round the settlement is the planner's too, and not the architect's: when the task asks for one, give `wall` and leave the wall, its towers and its gates out of the description\.$/);
});

test("swall1: a settlement asked for with a wall is surveyed wider, planned with it, and the answer says what the wall came to", async () => {
  const { client, calls } = fakePlanner("walled");
  const t = tools(client);
  try {
    const answer = await t.execute("plan_settlement", { ...ASK, wall: { material: "stone_bricks", height: 5, gates: ["south"] } });
    assert.match(answer, /^The planner planned the settlement/);
    const created = calls.find((c) => c.line === "POST /api/settlements");
    assert.deepEqual(created?.sent?.wall, { material: "stone_bricks", height: 5, gates: ["south"] });
    // The buildings' ground, and the wall's ring on every side on top of it.
    const side = squareFor(3) + 2 * WALL.border;
    assert.deepEqual(created?.sent?.size, [side, side]);
    assert.deepEqual(created?.sent?.origin, [-Math.floor(side / 2), -Math.floor(side / 2)]);
    const lines = calls.map((c) => c.line);
    assert.ok(lines.indexOf("POST /api/plans/plan_w/roads") < lines.indexOf("POST /api/plans/plan_w/wall"), "the gates' streets join the roads");
    assert.ok(lines.indexOf("POST /api/plans/plan_w/wall") < lines.indexOf("POST /api/plans/plan_w/release"));
    assert.match(answer, /The wall round it is the planner's \(stone bricks, 5 blocks to its wall walk, 236 blocks long, a tower at each corner, a gate with a street through it on the south side\): its 4 pieces come as work packages after the buildings\. Build no wall, tower or gate of your own\./);
    assert.match(answer, /Notes: .*12 cells of the wall's line are water/);
    // The pieces are not listed one by one; the gate's street is a road of the plan and is.
    assert.doesNotMatch(answer, /^- tower-|^- wall-/m);
    assert.match(answer, /^- gate-street-south: road/m);
    assert.match(answer, /^- hut-1: building 9x7x9/m);
  } finally {
    await t.close();
  }
});

test("swall1: with no wall asked for the planner is asked exactly as before", async () => {
  const { client, calls } = fakePlanner("plain");
  const t = tools(client);
  try {
    const answer = await t.execute("plan_settlement", { ...ASK, wall: null });
    assert.match(answer, /^The planner planned the settlement/);
    const created = calls.find((c) => c.line === "POST /api/settlements");
    assert.ok(created?.sent && !("wall" in created.sent));
    assert.deepEqual(created.sent.size, [squareFor(3), squareFor(3)]);
    assert.ok(!calls.some((c) => c.line === "POST /api/plans/plan_w/wall"));
    assert.doesNotMatch(answer, /wall/i);
    // And a call of before the round, which names no wall at all.
    const { client: older, calls: olderCalls } = fakePlanner("plain-older");
    const t2 = tools(older);
    try {
      assert.match(await t2.execute("plan_settlement", ASK), /^The planner planned the settlement/);
      assert.ok(!olderCalls.some((c) => c.line === "POST /api/plans/plan_w/wall"));
    } finally {
      await t2.close();
    }
  } finally {
    await t.close();
  }
});

test("swall1: a planner that lays no wall is said in the answer, and the settlement is planned without", async () => {
  const { client, calls } = fakePlanner("older", false);
  const t = tools(client);
  try {
    const answer = await t.execute("plan_settlement", { ...ASK, wall: { material: "cobblestone", height: 4, gates: [] } });
    assert.match(answer, /^The planner planned the settlement/);
    assert.match(answer, /Notes: .*no wall: laying the wall failed with HTTP 404/);
    assert.doesNotMatch(answer, /The wall round it is the planner's/);
    assert.ok(calls.some((c) => c.line === "POST /api/plans/plan_w/release"));
  } finally {
    await t.close();
  }
});

test("swall1: a wrong wall, or a named area too small to hold one, is refused before the planner is asked", async () => {
  const { client, calls } = fakePlanner("refused");
  const t = tools(client);
  try {
    assert.match(await t.execute("plan_settlement", { ...ASK, wall: { material: "stone", height: 2, gates: [] } }), /^Error: wall\.height/);
    assert.match(await t.execute("plan_settlement", { ...ASK, width: 30, depth: 60, wall: { material: "stone", height: 5, gates: [] } }), /^Error: an area with a wall round it is 34 blocks a side or more/);
    assert.deepEqual(calls.filter((c) => c.line.startsWith("POST")), []);
    // An area its owner named that holds the wall is theirs as named.
    assert.match(await t.execute("plan_settlement", { ...ASK, x: -40, z: -40, width: 80, depth: 60, wall: { material: "stone", height: 5, gates: [] } }), /^The planner planned the settlement/);
    assert.deepEqual(calls.find((c) => c.line === "POST /api/settlements")?.sent?.size, [80, 60]);
  } finally {
    await t.close();
  }
});

test("swall1: what the answer says of a wall with gates on several sides, with none, and of one that could not be laid", () => {
  const facts = { material: "minecraft:spruce_planks", height: 4, cells: 300, pieces: 16, notes: [] };
  assert.match(wallSaid({ ...facts, gates: [{ side: "north", cell: [0, 0] }, { side: "east", cell: [0, 0] }, { side: "south", cell: [0, 0] }] }), /spruce planks, 4 blocks to its wall walk, 300 blocks long, a tower at each corner, a gate with a street through it on the north, east and south sides\): its 16 pieces/);
  assert.match(wallSaid({ ...facts, gates: [] }), /a tower at each corner, no gate with a street through it\)/);
  assert.equal(wallSaid({ ...facts, pieces: 0, cells: 0, gates: [] }), "No wall was laid (spruce planks, 4 blocks to its wall walk, was asked for).");
});
