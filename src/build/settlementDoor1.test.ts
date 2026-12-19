// Round door1 (docs/phases/door1.md): a building the planner placed with no main entrance no longer costs the plan.
//
// 2026-12-15, a fishing village of ten buildings: three plans in a row were refused at their release with
// `entrance_unreachable`, each for a large building whose composition had fixed its main entrance to the south side.
// The town hall stood at the surveyed area's south edge (the step before its door lay outside), the market hall and
// the church lay on a bank that rises four blocks before that side. The tool dropped the whole plan each time and the
// model planned anew a few blocks on: eight compositions, 112,000 tokens of the planning model and eight minutes.
// Here without a server and without a model: the package tools against a planner double that answers as the planner's
// plot routes do (a PATCH of the entrance resolves it again; a plan with an unresolved entrance is not released).
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { BuildBody } from "./agentTools";
import { blockDataFor } from "./blockData";
import { parseBlockState } from "./blockState";
import { StructureLibrary } from "./library";
import { PackageTools } from "./packageTools";
import { PlannerClient } from "./planner";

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

interface Door {
  side: string;
  alignment: string;
  resolvedSide: string | null;
}
interface FakePlot {
  key: string;
  kind: string;
  status: string;
  statusDetail: string;
  size: number[];
  origin: number[] | null;
  prompt: string;
  placed: boolean;
  entrance?: Door;
}

/**
 * A planner with one plan. `reach` says, for a building, the side its entrance resolves to once the choice is the
 * planner's ("auto"); a building not in it has no side a road reaches.
 */
function fakePlanner(name: string, plots: FakePlot[], reach: Record<string, string>) {
  const calls: string[] = [];
  const plan = { id: "plan_d", status: "draft", plots, roadStyle: { surface: "minecraft:gravel" } };
  const json = (status: number, answer: unknown): Response => new Response(JSON.stringify(answer), { status, headers: { "Content-Type": "application/json" } });
  const shut = (): string[] => plan.plots.filter((p) => p.kind === "building" && p.placed && p.entrance && !p.entrance.resolvedSide).map((p) => p.key);
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const sent = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push(`${method} ${url.pathname}${sent && method === "PATCH" ? ` ${JSON.stringify(sent)}` : ""}`);
    if (method === "GET" && url.pathname === "/api/settlements") return json(200, { settlements: [] });
    if (method === "POST" && url.pathname === "/api/settlements") return json(201, { settlement: { id: "stl_d" }, plan: { id: plan.id } });
    if (method === "POST" && url.pathname === "/api/plans/plan_d/compose") return json(200, { plan, notes: [], unplaced: [] });
    const one = /^\/api\/plans\/plan_d\/plots\/([^/]+)$/.exec(url.pathname);
    if (one && method === "PATCH") {
      const p = plan.plots.find((x) => x.key === decodeURIComponent(one[1]));
      if (!p) return json(404, { detail: "no such plot" });
      const asked = sent?.entrance as { side: string; alignment: string } | undefined;
      // As the planner's route: a changed entrance is resolved again, on the ground as surveyed.
      if (asked) p.entrance = { side: asked.side, alignment: asked.alignment, resolvedSide: asked.side === "auto" ? (reach[p.key] ?? null) : null };
      return json(200, { plot: p, resolved: false });
    }
    if (one && method === "DELETE") {
      plan.plots = plan.plots.filter((x) => x.key !== decodeURIComponent(one[1]));
      return new Response(null, { status: 204 });
    }
    if (method === "POST" && url.pathname === "/api/plans/plan_d/roads") {
      if (shut().length > 0) return json(409, { detail: { error: "entrance_unreachable", message: "resolve the main entrances before laying roads", keys: shut() } });
      return json(200, { plan });
    }
    if (method === "POST" && url.pathname === "/api/plans/plan_d/release") {
      if (shut().length > 0) return json(409, { detail: { error: "entrance_unreachable", message: "every building needs a reachable main entrance before release", keys: shut() } });
      return json(200, { plan: { ...plan, status: "released" } });
    }
    if (method === "DELETE" && url.pathname === "/api/settlements/stl_d") return new Response(null, { status: 204 });
    if (method === "GET" && url.pathname === "/api/plans/plan_d") return json(200, { plan });
    if (url.pathname === "/api/packages") return json(200, { packages: [] });
    return json(404, { detail: `no ${method} ${url.pathname}` });
  }) as typeof fetch;
  return { client: new PlannerClient({ baseUrl: `http://planner-door1-${name}.test`, fetch: fetchFn }), calls, plan };
}

const building = (key: string, entrance?: Door): FakePlot => ({ key, kind: "building", status: "planned", statusDetail: "", size: [9, 7, 9], origin: [10, 64, 20], prompt: `a house, ${key}`, placed: true, ...(entrance ? { entrance } : {}) });
const ASK = { description: "a fishing village", buildings: 3, x: 0, z: 0, width: 64, depth: 64, blocks: null };

test("door1: a building whose fixed entrance side no road reaches is given the planner's choice of side, and the plan is released", async () => {
  const { client, calls } = fakePlanner("moved", [
    building("town-hall", { side: "south", alignment: "center", resolvedSide: null }),
    building("church", { side: "south", alignment: "left", resolvedSide: "south" }),
    building("cottage", { side: "auto", alignment: "center", resolvedSide: "west" })
  ], { "town-hall": "north" });
  const tools = new PackageTools({ body: body("Toby"), data, library: library(), planner: client, agent: "Toby", planPollMs: 60_000, eyes: false });
  try {
    const answer = await tools.execute("plan_settlement", ASK);
    assert.match(answer, /^The planner planned the settlement/);
    assert.match(answer, /town-hall has its main entrance on its north side, not on the south side it was planned with: no road reaches that side on this ground/);
    assert.doesNotMatch(answer, /church has its main entrance|cottage has its main entrance|left out|no road:/, "a building with an entrance is not touched, and the road is laid");
    const patches = calls.filter((c) => c.startsWith("PATCH"));
    assert.deepEqual(patches, ['PATCH /api/plans/plan_d/plots/town-hall {"entrance":{"side":"auto","alignment":"center"}}'], "one building, its alignment kept");
    assert.ok(calls.indexOf(patches[0]) < calls.indexOf("POST /api/plans/plan_d/roads"), "before the roads, which need every entrance");
    assert.ok(calls.includes("POST /api/plans/plan_d/release"));
    assert.ok(!calls.includes("DELETE /api/settlements/stl_d"), "the plan stays");
  } finally {
    await tools.close();
  }
});

test("door1: a building no side of which a road reaches is left out and said, the rest of the plan is released", async () => {
  const { client, calls, plan } = fakePlanner("out", [
    building("market-hall", { side: "south", alignment: "center", resolvedSide: null }),
    building("boathouse", { side: "auto", alignment: "center", resolvedSide: null }),
    building("cottage-1", { side: "auto", alignment: "center", resolvedSide: "east" }),
    building("cottage-2", { side: "auto", alignment: "center", resolvedSide: "north" })
  ], {});
  const tools = new PackageTools({ body: body("Toby"), data, library: library(), planner: client, agent: "Toby", planPollMs: 60_000, eyes: false });
  try {
    const answer = await tools.execute("plan_settlement", { ...ASK, buildings: 4 });
    assert.match(answer, /^The planner planned the settlement/);
    assert.match(answer, /market-hall was left out: where the planner placed it, no side of it has ground a road reaches/);
    assert.match(answer, /boathouse was left out/);
    assert.deepEqual(calls.filter((c) => /^(PATCH|DELETE)/.test(c)), [
      'PATCH /api/plans/plan_d/plots/market-hall {"entrance":{"side":"auto","alignment":"center"}}',
      "DELETE /api/plans/plan_d/plots/market-hall",
      // Its side was the planner's choice already: nothing to give back.
      "DELETE /api/plans/plan_d/plots/boathouse"
    ]);
    assert.deepEqual(plan.plots.map((p) => p.key), ["cottage-1", "cottage-2"]);
    assert.ok(calls.includes("POST /api/plans/plan_d/roads") && calls.includes("POST /api/plans/plan_d/release"));
    assert.doesNotMatch(answer, /^- market-hall|^- boathouse/m, "the list is of what is planned");
  } finally {
    await tools.close();
  }
});

test("door1: a planner that says nothing of entrances is asked nothing more (a planner of before, the tests' doubles)", async () => {
  const { client, calls } = fakePlanner("silent", [building("hut-1"), building("hut-2")], {});
  const tools = new PackageTools({ body: body("Toby"), data, library: library(), planner: client, agent: "Toby", planPollMs: 60_000, eyes: false });
  try {
    assert.match(await tools.execute("plan_settlement", { ...ASK, buildings: 2 }), /^The planner planned the settlement/);
    assert.deepEqual(calls.filter((c) => /^(PATCH|DELETE)/.test(c)), []);
  } finally {
    await tools.close();
  }
});
