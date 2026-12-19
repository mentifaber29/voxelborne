// Round ct2: a town in districts from the agent's side, without a server and without a model: the
// town tools against a planner double (the town's routes as the pipeline's service/routers/towns.py
// answers them), the eyes that fetch the planner's questions about the ground, a district's packages
// kept apart from another's, and which tasks get the tools at all.
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { BuildBody } from "./agentTools";
import { blockDataFor } from "./blockData";
import { blockState, parseBlockState, type BlockState } from "./blockState";
import { isSettlementGoal, isTownGoal } from "./goals";
import { StructureLibrary } from "./library";
import { PackageTools, plannerTaskTools } from "./packageTools";
import { PlannerClient, type DistrictView, type PlanView, type TownMessage, type TownView, type WorkPackage } from "./planner";
import { TOWN_TOOLS, TownTools, groundSaid, managerGoal, ownersWordsFor } from "./townTools";
import { teamWorldReader, worldApiAnswerer, UNKNOWN_SURFACE, type WorldReader } from "./worldApi";
import { startWorldEyes } from "./worldEyes";
import { keptClearAt } from "../body/keepClear";
import { routeByRules } from "../brain/router";

const data = blockDataFor();
const library = (): StructureLibrary => StructureLibrary.standard(data, path.join(os.tmpdir(), "no-structures-here"));

function district(key: string, extra: Partial<DistrictView> = {}): DistrictView {
  const title = `${key[0]!.toUpperCase()}${key.slice(1)} quarter`;
  return {
    key,
    title,
    character: `What a ${key} needs.`,
    buildings: 6,
    near: null,
    side: null,
    state: "sketched",
    rect: [-25, -25, 50, 50],
    middle: [0, 0],
    gates: [],
    manager: "",
    held: false,
    settlementId: null,
    planId: null,
    planning: "",
    detail: "",
    notes: [],
    progress: { plots: 0, applied: 0, failed: 0, built: false, ended: false },
    eyes: false,
    ...extra
  };
}

/** The planner's town routes over one town in memory, with the requests recorded. */
function fakeTownPlanner(options: { planFails?: string; packages?: WorkPackage[] } = {}) {
  const calls: Array<{ method: string; path: string; body: Record<string, unknown> | null }> = [];
  const towns: TownView[] = [];
  const messages: TownMessage[] = [];
  const read = new Map<string, number>();
  const plans = new Map<string, PlanView>();
  const questions: Array<{ id: string; method: string; path: string; payload: Record<string, unknown> }> = [];
  const answers: Array<{ id: string; status: number; body: Record<string, unknown> }> = [];
  const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const built = (t: TownView): TownView => ({ ...t, built: t.districts.length > 0 && t.districts.every((d) => d.progress.built) });
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push({ method, path: url.pathname + url.search, body });
    const route = url.pathname.replace(/^\/api/, "");
    if (route === "/towns" && method === "GET") return json(200, { towns: towns.map(built) });
    if (route === "/towns" && method === "POST") {
      const town: TownView = {
        id: "town_abc123",
        name: String(body!.name),
        status: "planned",
        detail: "",
        prompt: String(body!.prompt),
        style: "Weathered spruce and cobblestone.",
        origin: body!.origin as number[],
        buildings: body!.buildings as number,
        planned: 12,
        owner: String(body!.manager),
        builders: typeof body!.builders === "number" ? body!.builders : null,
        bounds: [-25, -25, 100, 50],
        notes: [],
        districts: [district("market", { manager: String(body!.manager), held: true }), district("harbour", { near: "market", side: "east", rect: [25, -25, 50, 50], middle: [50, 0] })],
        built: false
      };
      towns.push(town);
      return json(201, { town });
    }
    const m = /^\/towns\/([^/]+)(?:\/(districts\/claim|districts\/([^/]+)\/plan|messages))?$/.exec(route);
    if (m) {
      const town = towns.find((t) => t.id === m[1]);
      if (!town) return json(404, { detail: `no town ${m[1]}` });
      if (!m[2]) return json(200, { town: built(town) });
      if (m[2] === "districts/claim") {
        const who = String(body!.manager);
        const mine = town.districts.find((d) => d.manager === who && !d.progress.built) ?? town.districts.find((d) => !d.progress.built && !d.held);
        if (mine) Object.assign(mine, { manager: who, held: true });
        return json(200, { town: built(town), district: mine ?? null });
      }
      if (m[2] === "messages" && method === "POST") {
        const to = String(body!.to ?? "");
        if (to && !town.districts.some((d) => d.manager === to)) return json(404, { detail: `${to} is no site manager of this town` });
        messages.push({ seq: messages.length + 1, from: String(body!.from), to, text: String(body!.text), at: "2026-11-30T12:00:00+00:00" });
        return json(201, { seq: messages.length });
      }
      if (m[2] === "messages") {
        const to = url.searchParams.get("to") ?? "";
        // No number: what this manager has not said it read (the planner keeps that); a number says how far it has.
        const said = url.searchParams.get("after");
        const after = said === null ? (read.get(to) ?? 0) : Number(said);
        if (said !== null) read.set(to, Math.max(read.get(to) ?? 0, after));
        const rows = messages.filter((x) => x.seq > after && x.from !== to && (x.to === "" || x.to === to));
        return json(200, { messages: rows, last: Math.max(after, ...messages.map((x) => x.seq)) });
      }
      const d = town.districts.find((x) => x.key === m[3]);
      if (!d) return json(404, { detail: "no such district" });
      if (options.planFails) Object.assign(d, { state: "claimed", planning: "failed", detail: options.planFails });
      else {
        const planId = `plan_${d.key}`;
        plans.set(planId, {
          id: planId,
          status: "released",
          plots: [
            { key: `${d.key}-square`, kind: "building", status: "queued", statusDetail: "", size: [16, 6, 16], origin: [d.rect![0]! + 8, 64, d.rect![1]! + 8], prompt: "a square", placed: true },
            { key: `${d.key}-house-1`, kind: "building", status: "queued", statusDetail: "", size: [8, 7, 9], origin: [d.rect![0]! + 30, 64, d.rect![1]! + 10], prompt: "a house", placed: true },
            { key: "main-street-harbour", kind: "road", status: "queued", statusDetail: "", size: [20, 8, 5], origin: [d.rect![0]! + 30, 60, d.rect![1]! + 25], prompt: "path", placed: true, roadCells: [[d.rect![0]! + 49, 0]] }
          ]
        });
        Object.assign(d, { state: "fixed", planning: "", planId, settlementId: `stl_${d.key}`, gates: d.key === "market" ? [{ to: "harbour", side: "east", cell: [24, 0] }] : [{ to: "market", side: "west", cell: [25, 0] }], progress: { plots: 3, applied: 0, failed: 0, built: false, ended: false } });
      }
      return json(200, { town: built(town) });
    }
    const plan = /^\/plans\/([^/]+)$/.exec(route);
    if (plan) return plans.has(plan[1]!) ? json(200, { plan: plans.get(plan[1]!) }) : json(404, { detail: "no such plan" });
    if (route === "/packages") {
      const wanted = (url.searchParams.get("status") ?? "").split(",");
      return json(200, { packages: (options.packages ?? []).filter((p) => wanted.includes(p.status)) });
    }
    if (route === "/settlements") return json(200, { settlements: [] });
    const next = /^\/world-relay\/([^/]+)\/next$/.exec(route);
    if (next) {
      const q = questions.shift();
      if (!q) await new Promise((r) => setTimeout(r, 15));
      return json(200, { question: q ?? null });
    }
    const answer = /^\/world-relay\/answers\/([^/]+)$/.exec(route);
    if (answer) {
      answers.push({ id: answer[1]!, status: body!.status as number, body: body!.body as Record<string, unknown> });
      return json(200, { taken: true });
    }
    return json(404, { detail: `no ${method} ${route}` });
  }) as typeof fetch;
  return { client: new PlannerClient({ baseUrl: "http://planner.test", fetch: fetchFn }), calls, towns, messages, plans, questions, answers };
}

/** A bot named `name` standing at (x, 65, z) on stone below y 64. */
function body(name: string, x = 0, z = 0): BuildBody {
  const bot = {
    username: name,
    entity: { position: { x: x + 0.5, y: 65, z: z + 0.5 }, yaw: 0 },
    registry: {},
    game: { minY: -64, height: 384, dimension: "overworld" },
    world: { getColumn: () => null },
    blockAt: (p: { y: number }) => {
      const s = p.y < 64 ? parseBlockState("stone") : parseBlockState("air");
      return { name: s.name, getProperties: () => ({}) };
    },
    inventory: { items: () => [], slots: new Array(9).fill(null) }
  } as unknown as Bot;
  return { bot, context: () => { throw new Error("no body in a unit test"); }, settled: async () => undefined, busy: false };
}

/** Grass at y 64 where x and z are within `reach` of (cx, cz); nothing loaded beyond. */
function ground(cx: number, cz: number, reach = 40): WorldReader {
  const inside = (x: number, z: number): boolean => Math.abs(x - cx) <= reach && Math.abs(z - cz) <= reach;
  return {
    dataVersion: data.dataVersion,
    minY: -64,
    maxY: 319,
    dimension: "minecraft:overworld",
    loaded: inside,
    blockAt: (x, y, z): BlockState | null => (inside(x, z) ? blockState(y === 64 ? "grass_block" : y < 64 ? "dirt" : "air", y === 64 ? { snowy: "false" } : {}) : null)
  };
}

function tools(planner: PlannerClient, who: BuildBody, extra: Partial<ConstructorParameters<typeof TownTools>[0]> = {}): { town: TownTools; packages: PackageTools } {
  const packages = new PackageTools({ body: who, data, library: library(), planner, agent: who.bot.username });
  const town = new TownTools({ planner, body: who, data, agent: who.bot.username, packages, readers: () => [ground(0, 0)], planPollMs: 5, pollMs: 3_600_000, ...extra });
  return { town, packages };
}

const ASK = { description: "A harbour town: a market, a harbour. Weathered spruce and cobblestone.", buildings: 12, x: 0, z: 0, managers: null, builders: null, blocks: null };

test("the town tools are strict, and their words name what a manager does", () => {
  assert.deepEqual(TOWN_TOOLS.map((t) => t.name), ["plan_town", "plan_district", "message_manager"]);
  for (const tool of TOWN_TOOLS) {
    const p = tool.parameters as { properties: Record<string, unknown>; required: string[]; additionalProperties: boolean };
    assert.deepEqual(Object.keys(p.properties).sort(), [...p.required].sort(), `${tool.name}: every property required`);
    assert.equal(p.additionalProperties, false);
  }
  // ct20: a wall is asked for in the town's description, and is the planner's.
  assert.match(TOWN_TOOLS[0]!.description, /When the town is to have a wall round it, say so in the description with the wall's block and height/);
  assert.match(managerGoal({ id: "town_abc123", name: "MrBob's town" }), /^Work as a site manager of the town MrBob's town \(town_abc123 at the build planner\)/);
});

test("plan_town: the districts named and laid out, the asker the first one's site manager, the others started", async () => {
  const planner = fakeTownPlanner();
  const started: Array<[string, number | null]> = [];
  const { town } = tools(planner.client, body("MrBob"), { onTown: async (t, managers) => (started.push([t.id, managers]), "A site manager was started for the other district: Emma.") });
  const answer = await town.execute("plan_town", { ...ASK, managers: 2, blocks: ["minecraft:spruce_planks", "cobblestone", "cobblestone"] });
  assert.match(answer, /^The planner planned the town \(town_abc123\): 12 buildings in 2 districts on ground of 100 by 50 blocks from \(-25, -25\)\. Its style: Weathered spruce/);
  assert.match(answer, /- Market quarter \(market\): 6 buildings, the town's heart, middle at \(0, 0\), 50 by 50 blocks; site manager MrBob, not planned yet/);
  assert.match(answer, /- Harbour quarter \(harbour\): 6 buildings, east of market, middle at \(50, 0\), 50 by 50 blocks; no site manager yet/);
  assert.match(answer, /You are the site manager of Market quarter\. A site manager was started for the other district: Emma\./);
  assert.match(answer, /Go to the middle of Market quarter at \(0, 0\) and call plan_district/);
  const asked = planner.calls.find((c) => c.method === "POST" && c.path === "/api/towns")!.body!;
  assert.deepEqual([asked.source, asked.manager, asked.origin, asked.buildings, asked.blocks], ["agents", "MrBob", [0, 0], 12, ["spruce_planks", "cobblestone"]]);
  // The ground round the town's place is asked through this agent's eyes, which fetch on that channel already.
  assert.equal(asked.ground_channel, "ground:MrBob");
  assert.ok(planner.calls.some((c) => c.path.startsWith("/api/world-relay/ground%3AMrBob/next")), "the eyes fetch before the town is asked for");
  assert.deepEqual(started, [["town_abc123", 2]]);
  assert.match(town.context(), /You are a site manager of the town MrBob's town \(town_abc123\): 12 buildings in 2 districts\./);
  await town.close();
});

test("plan_town again does not plan a second town over one that is not built", async () => {
  const planner = fakeTownPlanner();
  const first = tools(planner.client, body("MrBob"));
  await first.town.execute("plan_town", ASK);
  await first.town.close();
  // The process was started again: a fresh context asks for its town a second time.
  const again = tools(planner.client, body("MrBob"));
  const answer = await again.town.execute("plan_town", ASK);
  assert.match(answer, /^The planner already holds a town you asked for that is not built \(town_abc123\)\. It goes on with that one/);
  assert.equal(planner.calls.filter((c) => c.method === "POST" && c.path === "/api/towns").length, 1);
  await again.town.close();
});

test("plan_district: refused away from the district's middle, planned where the manager stands, built as a settlement", async () => {
  const planner = fakeTownPlanner();
  const away = tools(planner.client, body("MrBob", 300, 0));
  await away.town.execute("plan_town", ASK);
  const refused = await away.town.execute("plan_district", { town: null, wait_seconds: null });
  assert.match(refused, /^Error: you are the site manager of Market quarter now, and 300 blocks from its middle at \(0, 0\): go there first/);
  assert.ok(!planner.calls.some((c) => c.path.endsWith("/plan")), "nothing was planned from afar");
  await away.town.close();

  const { town, packages } = tools(planner.client, body("MrBob", 4, -3));
  const planned = await town.execute("plan_district", { town: "town_abc123", wait_seconds: null });
  assert.match(planned, /^Market quarter is planned \(plan plan_market\) on the ground from \(-25, -25\), 50 blocks east and 50 south: 2 buildings and 1 roads\. You are its site manager\./);
  assert.match(planned, /- market-square: 16x6x16 at \(-17, -17\)/);
  assert.match(planned, /Its main streets meet the neighbouring districts' at the gates to Harbour quarter \(east, at \(24, 0\)\)\./);
  assert.match(planned, /split the building among your sub-agents \(plan_split\)/);
  // The district's plan is this agent's settlement now: a finish is held while it is not built.
  assert.match(packages.holdFinish(true) ?? "", /The settlement is not built yet: market-square queued/);
  // Asked again (a context after a restart): as it stands, no second plan.
  const again = await town.execute("plan_district", { town: null, wait_seconds: null });
  assert.match(again, /^Market quarter is planned \(plan plan_market\)/);
  assert.equal(planner.calls.filter((c) => c.method === "POST" && c.path.endsWith("/districts/market/plan")).length, 1);
  await town.close();
  await packages.close();
});

test("a district that cannot be planned says why, and its manager keeps it", async () => {
  const planner = fakeTownPlanner({ planFails: "only 31% of its ground could be read from where the agents stand: its manager has to stand in its middle, at (0, 0)" });
  const { town } = tools(planner.client, body("MrBob"));
  await town.execute("plan_town", ASK);
  const answer = await town.execute("plan_district", { town: null, wait_seconds: null });
  assert.match(answer, /^Error: Market quarter could not be planned: only 31% of its ground could be read.*You are still its site manager/);
  await town.close();
});

test("a second site manager gets the next district, and none when every district has one", async () => {
  const planner = fakeTownPlanner();
  const bob = tools(planner.client, body("MrBob"));
  await bob.town.execute("plan_town", ASK);
  const emma = tools(planner.client, body("Emma", 50, 0));
  const hers = await emma.town.execute("plan_district", { town: "town_abc123", wait_seconds: null });
  assert.match(hers, /^Harbour quarter is planned \(plan plan_harbour\)/);
  const leo = tools(planner.client, body("Leo"));
  const none = await leo.town.execute("plan_district", { town: "town_abc123", wait_seconds: null });
  assert.match(none, /^Every district of the town has its site manager: Market quarter \(MrBob, not planned yet\); Harbour quarter \(Emma, planned, 0 of 3 plots built\)\./);
  // The town built: said, and nothing is left to plan.
  for (const d of planner.towns[0]!.districts) d.progress = { plots: 3, applied: 3, failed: 0, built: true, ended: true };
  assert.match(await leo.town.execute("plan_district", { town: "town_abc123", wait_seconds: null }), /^The town MrBob's town is built: every district is finished\./);
  for (const t of [bob, emma, leo]) await t.town.close();
  await emma.packages.close();
});

test("site managers write to each other through the planner, and the town's news comes without asking", async () => {
  const planner = fakeTownPlanner();
  const bob = tools(planner.client, body("MrBob"));
  await bob.town.execute("plan_town", ASK);
  const emma = tools(planner.client, body("Emma", 50, 0));
  await emma.town.execute("plan_district", { town: "town_abc123", wait_seconds: null });
  emma.town.pending();

  const sent = await bob.town.execute("message_manager", { to: "Emma", text: "Three stacks of cobblestone to spare in the chest at (4, 64, 9)." });
  assert.equal(sent, "Sent to Emma (site manager of Harbour quarter): it reads it at its next turn.");
  assert.match(await bob.town.execute("message_manager", { to: "Nora", text: "hello" }), /^Error: sending the message failed with HTTP 404: Nora is no site manager of this town/);
  assert.equal(await bob.town.execute("message_manager", { to: "MrBob", text: "hello" }), "Error: that is you.");
  assert.match(await bob.town.execute("message_manager", { to: null, text: "The market's well is the town's water." }), /^Sent to the town's other site managers \(Emma\)\./);

  // Each manager's process looks at the town and its mailbox by itself (the timer; called by hand here).
  const refresh = (t: TownTools): Promise<void> => (t as unknown as { refresh(): Promise<void> }).refresh();
  await refresh(emma.town);
  assert.equal(emma.town.pending(), "MrBob (site manager of Market quarter) writes: Three stacks of cobblestone to spare in the chest at (4, 64, 9).\nMrBob (site manager of Market quarter) writes to all site managers: The market's well is the town's water.");
  assert.equal(emma.town.pending(), null, "read once");
  await refresh(bob.town);
  assert.equal(bob.town.pending(), "Emma is the site manager of Harbour quarter now.\nHarbour quarter is planned by Emma (6 buildings, middle at (50, 0)).");
  // The neighbour's planned ground is kept clear in this process too: no chest of MrBob's team lands on Emma's plot.
  assert.equal(keptClearAt(40, -12), "harbour-square", "the harbour's square, read from the planner");
  planner.towns[0]!.districts[1]!.progress = { plots: 3, applied: 3, failed: 0, built: true, ended: true };
  await refresh(bob.town);
  assert.equal(bob.town.pending(), "Harbour quarter is built (Emma).");
  // The asker's task is the town: its finish is held while a district is not built.
  assert.match(bob.town.holdFinish(true) ?? "", /^The town is not built yet: Market quarter \(MrBob, not planned yet\)\. plan_district with wait_seconds waits for the town; call finish again to end anyway\.$/);
  for (const t of [bob, emma]) await t.town.close();
  await emma.packages.close();
});

test("ct19: a town with a wall: the site managers are told it is the planner's, and when it is laid", async () => {
  const planner = fakeTownPlanner();
  const bob = tools(planner.client, body("MrBob"));
  await bob.town.execute("plan_town", ASK);
  const wall = { material: "minecraft:stone_bricks", height: 5, laid: false, cells: 0, gates: [], waitsFor: ["market", "harbour"], notes: [] };
  planner.towns[0]!.wall = wall;
  // Its district's answer says so while the wall has no line yet: no wall of a manager's own.
  const planned = await bob.town.execute("plan_district", { town: null, wait_seconds: null });
  assert.match(planned, /The town gets a wall round it \(stone bricks, the wall walk 5 blocks above the ground\), and the planner plans it, not you: plan and build no wall, tower or gatehouse of your own\./);
  const refresh = (t: TownTools): Promise<void> => (t as unknown as { refresh(): Promise<void> }).refresh();
  await refresh(bob.town);
  bob.town.pending();
  // The last district is planned: the planner lays the wall, and every manager hears it once.
  planner.towns[0]!.wall = { ...wall, laid: true, cells: 296, waitsFor: [], gates: [{ district: "market", side: "west", cell: [-25, 0] }] };
  await refresh(bob.town);
  const news = bob.town.pending() ?? "";
  assert.match(news, /^The town wall is laid by the planner \(stone bricks, the wall walk 5 blocks above the ground\): one closed line of 296 blocks round all districts\./);
  assert.match(news, /work packages of that district now \("wall of \.\.\."\)/);
  assert.match(news, /Its gates: west \(Market quarter, at \(-25, 0\)\)\. Nobody digs a way through the wall; walk through a gate\./);
  await refresh(bob.town);
  assert.equal(bob.town.pending(), null, "said once");
  await bob.town.close();
  await bob.packages.close();
});

test("a task taken up again goes on with its district at the first work_packages", async () => {
  const planner = fakeTownPlanner();
  const first = tools(planner.client, body("MrBob"));
  await first.town.execute("plan_town", ASK);
  await first.town.execute("plan_district", { town: null, wait_seconds: null });
  await first.town.close();
  await first.packages.close();
  // A new process: its package tools ask the town tools before they look for a settlement lying about.
  const who = body("MrBob");
  const handler = plannerTaskTools(who, { env: { PIPELINE_PLANNER_URL: "http://planner.test", BRAIN_BUILD: "on" }, readers: () => [ground(0, 0)] });
  assert.ok(handler, "a planner is named");
  const again = tools(planner.client, who);
  again.packages.onFirstList = () => again.town.resume();
  const listed = await again.packages.execute("work_packages", { wait_seconds: null });
  assert.match(listed, /^No open work package/);
  assert.match(again.packages.pending() ?? "", /You are the site manager of Market quarter of the town MrBob's town \(asked for before this task was taken up again\)\. It goes on/);
  assert.match(again.packages.holdFinish(true) ?? "", /The settlement is not built yet/);
  await again.town.close();
  await again.packages.close();
});

const OWNERS_TASK = "Build a town in four districts here, its heart at x 400, z -1050. Use 4 site managers; each site manager builds its district with 3 builders. No material has to be gathered: all of it stands ready in chests beside each site.";

test("ct12: the agent that asked for the town tells every site manager its owner's task, once", async () => {
  const planner = fakeTownPlanner();
  const bob = tools(planner.client, body("MrBob"));
  bob.town.setTask(OWNERS_TASK);
  await bob.town.execute("plan_town", ASK);
  assert.equal(planner.messages.length, 1);
  assert.deepEqual([planner.messages[0]!.from, planner.messages[0]!.to], ["MrBob", ""]);
  assert.equal(planner.messages[0]!.text, `The owner's task for this town, word for word as I got it: "${OWNERS_TASK}" What it says of how the town is built (builders for each site manager, materials, style) holds for every site manager. The town itself is planned (town_abc123): ask for no other.`);
  // Sent before the others are started, so the order of the calls is: the town, the message.
  const posts = planner.calls.filter((c) => c.method === "POST").map((c) => c.path);
  assert.deepEqual(posts.slice(0, 2), ["/api/towns", "/api/towns/town_abc123/messages"]);

  // A manager that joins later reads it with its first look at the town's messages.
  const emma = tools(planner.client, body("Emma", 50, 0));
  emma.town.setTask(managerGoal({ id: "town_abc123", name: "MrBob's town" }));
  await emma.town.execute("plan_district", { town: "town_abc123", wait_seconds: null });
  emma.town.pending();
  await (emma.town as unknown as { refresh(): Promise<void> }).refresh();
  assert.match(emma.town.pending() ?? "", /^MrBob \(site manager of Market quarter\) writes to all site managers: The owner's task for this town, word for word as I got it: "Build a town in four districts here.*each site manager builds its district with 3 builders/);

  // The task taken up again, plan_town asked once more: the town is found, and nothing is said twice.
  const again = tools(planner.client, body("MrBob"));
  again.town.setTask(OWNERS_TASK);
  assert.match(await again.town.execute("plan_town", ASK), /^The planner already holds a town you asked for/);
  assert.equal(planner.messages.length, 1);
  for (const t of [bob, emma, again]) await t.town.close();
  await emma.packages.close();
});

test("ct12: what is passed on: the owner's words cut to what a message holds, and nothing for a manager's own sentence", () => {
  assert.equal(ownersWordsFor("", { id: "town_x" }), null);
  assert.equal(ownersWordsFor(managerGoal({ id: "town_x", name: "A town" }), { id: "town_x" }), null);
  const long = ownersWordsFor(`Build a town. ${"Stone and spruce. ".repeat(200)}`, { id: "town_x" })!;
  assert.ok(long.length < 2000, `${long.length} characters`);
  assert.match(long, /Stone and spruce\. Stone and {1,2}\.\.\." What it says of how the town is built/);
});

test("ct12: a task taken up again starts the town's other site managers, as plan_town did", async () => {
  const planner = fakeTownPlanner();
  const first = tools(planner.client, body("MrBob"));
  await first.town.execute("plan_town", ASK);
  await first.town.execute("plan_district", { town: null, wait_seconds: null });
  await first.town.close();
  await first.packages.close();
  // The process is started again: the task goes on, and plan_town is not called.
  const started: Array<[string, number | null]> = [];
  const again = tools(planner.client, body("MrBob"), { onTown: async (t, managers) => (started.push([t.id, managers]), "A site manager of its own is started for the other district: Emma.") });
  again.packages.onFirstList = () => again.town.resume();
  await again.packages.execute("work_packages", { wait_seconds: null });
  assert.deepEqual(started, [["town_abc123", null]]);
  assert.match(again.packages.pending() ?? "", /You are the site manager of Market quarter of the town MrBob's town \(asked for before this task was taken up again\)\. It goes on: its work packages are yours and your builders'\. A site manager of its own is started for the other district: Emma\.$/);
  await again.town.close();
  await again.packages.close();

  // Another manager's task taken up again starts nobody: the town is not its own.
  const emma = tools(planner.client, body("Emma", 50, 0), { onTown: async () => (started.push(["emma", null]), "no") });
  await emma.town.execute("plan_district", { town: "town_abc123", wait_seconds: null });
  await emma.town.close();
  await emma.packages.close();
  const emmaAgain = tools(planner.client, body("Emma", 50, 0), { onTown: async () => (started.push(["emma", null]), "no") });
  await emmaAgain.town.resume();
  assert.equal(started.length, 1);
  await emmaAgain.town.close();
  await emmaAgain.packages.close();
});

test("a district's packages are its own team's: another district's are not listed", async () => {
  const mine: WorkPackage = { id: "pkg_m", planId: "plan_market", plotId: "p1", buildId: "b1", plotKey: "market-square", kind: "building", status: "open", box: [[0, 64, 0], [2, 64, 0]], size: [3, 1, 1], schematicSha256: "", toDo: 3, agent: "", placed: 0, left: 3, missing: {}, problems: [], detail: "", summary: "", createdAt: null, updatedAt: null, claimedAt: null, finishedAt: null };
  const theirs: WorkPackage = { ...mine, id: "pkg_h", planId: "plan_harbour", plotKey: "harbour-square" };
  const planner = fakeTownPlanner({ packages: [mine, theirs] });
  const { town, packages } = tools(planner.client, body("MrBob"));
  await town.execute("plan_town", ASK);
  await town.execute("plan_district", { town: null, wait_seconds: null });
  const listed = await packages.execute("work_packages", { wait_seconds: null });
  assert.match(listed, /pkg_m: building of market-square/);
  assert.doesNotMatch(listed, /pkg_h/);
  // A builder of the same process (its site manager's): the same packages, its manager's district's.
  const builder = new PackageTools({ body: body("MrBob_s1"), data, library: library(), planner: planner.client, agent: "MrBob_s1", followsOthers: true });
  const theirsToo = await builder.execute("work_packages", { wait_seconds: null });
  assert.doesNotMatch(theirsToo, /pkg_h/);
  await town.close();
  await packages.close();
  await builder.close();
  // Where no district is followed (a settlement of its own), every package is listed, as before.
  const plain = new PackageTools({ body: body("Other"), data, library: library(), planner: planner.client, agent: "Other" });
  const all = await plain.execute("work_packages", { wait_seconds: null });
  assert.match(all, /pkg_m/);
  assert.match(all, /pkg_h/);
  await plain.close();
});

test("the eyes: the planner's questions fetched and answered from loaded ground, a refusal for ground that is not", async () => {
  const planner = fakeTownPlanner();
  planner.questions.push({ id: "q1", method: "GET", path: "/world/terrain", payload: { x: -2, z: -2, sizeX: 4, sizeZ: 3, dimension: "minecraft:overworld" } });
  planner.questions.push({ id: "q2", method: "POST", path: "/world/capture", payload: { applyBox: { min: [500, 60, 500], max: [503, 66, 503] }, captureMode: "exact" } });
  // Two readers as one: the manager's bot at the district, a builder's 200 blocks east.
  const reader = teamWorldReader(() => [ground(0, 0), ground(200, 0)]);
  assert.equal(reader.loaded(0, 0) && reader.loaded(210, 5), true);
  assert.equal(reader.loaded(100, 0), false);
  assert.equal(reader.blockAt(205, 64, 3)?.name, "grass_block");
  const eyes = startWorldEyes({ planner: planner.client, channel: "town_abc123:market", agent: "MrBob", answerer: worldApiAnswerer({ reader, data }), waitSeconds: 0, retryMs: 5 });
  for (let i = 0; i < 200 && planner.answers.length < 2; i++) await new Promise((r) => setTimeout(r, 5));
  eyes.stop();
  const [survey, capture] = planner.answers;
  assert.equal(survey!.status, 200);
  assert.deepEqual([survey!.body.origin, survey!.body.size, survey!.body.unknownColumns], [[-2, -2], [4, 3], 0]);
  assert.equal((survey!.body.surface as number[][])[0]![0], 64);
  assert.notEqual((survey!.body.surface as number[][])[0]![0], UNKNOWN_SURFACE);
  // Ground no bot of the process has loaded: the world API's own refusal, which the planner waits on (ct1).
  assert.deepEqual([capture!.status, capture!.body.error], [409, "not_loaded"]);
  assert.ok(planner.calls.some((c) => c.path === "/api/world-relay/town_abc123%3Amarket/next?agent=MrBob&wait=0"));
  assert.deepEqual(eyes.answered, { "/world/terrain": 1, "/world/capture": 1 });
});

test("ct4: an answer that did not arrive is sent once more, and a loss is said", async () => {
  const planner = fakeTownPlanner();
  planner.questions.push({ id: "q1", method: "GET", path: "/world/terrain", payload: { x: 0, z: 0, sizeX: 2, sizeZ: 2, dimension: "minecraft:overworld" } });
  // The planner closed the connection the first answer went out on (run ct4-1: "fetch failed").
  let failed = 0;
  const flaky = new PlannerClient({
    baseUrl: "http://planner.test",
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("/world-relay/answers/") && failed++ === 0) throw new TypeError("fetch failed");
      return (planner.client as unknown as { options: { fetch: typeof fetch } }).options.fetch(input, init);
    }) as typeof fetch
  });
  const logged: Array<Record<string, unknown>> = [];
  const eyes = startWorldEyes({ planner: flaky, channel: "ground:MrBob", agent: "MrBob", answerer: worldApiAnswerer({ reader: ground(0, 0), data }), waitSeconds: 0, retryMs: 5, log: (e) => logged.push(e) });
  for (let i = 0; i < 200 && planner.answers.length < 1; i++) await new Promise((r) => setTimeout(r, 5));
  eyes.stop();
  assert.equal(planner.answers.length, 1, "the second try arrived");
  assert.equal(planner.answers[0]!.status, 200);
  const lost = logged.filter((e) => e.type === "world_eyes_lost");
  assert.deepEqual(lost.map((e) => [e.attempt, /fetch failed/.test(String(e.why))]), [[1, true]]);
});

test("ct4: what a town means for a split: no sub-agent is a site manager, and nothing is split before the district is planned", async () => {
  const planner = fakeTownPlanner();
  const { town, packages } = tools(planner.client, body("MrBob", 4, -3));
  const before = town.splitHint()!;
  assert.match(before, /site managers are never sub-agents: plan_town starts the other site managers itself/);
  assert.match(before, /has not asked for the town yet, so there is nothing to hand out: decide against a split now/);
  await town.execute("plan_town", ASK);
  assert.match(town.splitHint()!, /^The parent is a site manager of the town MrBob's town\./);
  assert.match(town.splitHint()!, /district is not planned yet \(plan_district\): until then there are no packages to hand out, so decide against a split now/);
  await town.execute("plan_district", { town: null, wait_seconds: null });
  const planned = town.splitHint()!;
  assert.match(planned, /^The parent is a site manager of the town MrBob's town, of its district Market quarter\./);
  assert.match(planned, /Sub-agents here are builders of Market quarter only/);
  assert.match(planned, /No sub-agent plans or manages a district, and none works in a district of another site manager/);
  await town.close();
  await packages.close();
});

test("ct32: the owner's builders for every site manager are the town's: asked for with plan_town, and each manager's hive is told them once its district is planned", async () => {
  const planner = fakeTownPlanner();
  const { town, packages } = tools(planner.client, body("MrBob", 4, -3));
  assert.match(JSON.stringify(TOWN_TOOLS[0]!.parameters), /How many builders each site manager is to have beside itself, when the owner named a number/);
  assert.equal(town.askedAgents(), null, "no town yet");
  await town.execute("plan_town", { ...ASK, managers: 4, builders: 3 });
  const asked = planner.calls.find((c) => c.method === "POST" && c.path === "/api/towns")!.body!;
  assert.equal(asked.builders, 3);
  // Before its district is planned there is nothing to split: no number for the planning step.
  assert.equal(town.askedAgents(), null);
  assert.doesNotMatch(town.splitHint()!, /The owner asked for/);
  await town.execute("plan_district", { town: null, wait_seconds: null });
  assert.equal(town.askedAgents(), 4, "three builders and the manager");
  assert.match(town.splitHint()!, /The owner asked for 3 builders for every site manager of this town: the district's packages are work for all of them at once\./);
  await town.close();
  await packages.close();
  // Another manager's process never called plan_town: it reads the number in the town.
  const other = tools(planner.client, body("Emma", 50, 0));
  await other.town.execute("plan_district", { town: "town_abc123", wait_seconds: null });
  assert.equal(other.town.askedAgents(), 4);
  await other.town.close();
  await other.packages.close();
  // A town whose owner named none: the planning step decides, as before.
  const quiet = fakeTownPlanner();
  const none = tools(quiet.client, body("MrBob", 4, -3));
  await none.town.execute("plan_town", ASK);
  await none.town.execute("plan_district", { town: null, wait_seconds: null });
  assert.equal("builders" in quiet.calls.find((c) => c.method === "POST" && c.path === "/api/towns")!.body!, false);
  assert.equal(none.town.askedAgents(), null);
  await none.town.close();
  await none.packages.close();
});

test("ct32: a district's manager, and the planning step that writes its builders' tasks, are told its own ground and its own store", async () => {
  const market = district("market", { rect: [432, -1101, 87, 87], store: [[496, 66, -1052], [496, 66, -1050]] });
  assert.equal(
    groundSaid(market),
    "Market quarter's ground is x 432 to 518, z -1101 to -1015; its own store (tools and food for its team) is the chests at (496, 66, -1052) (496, 66, -1050). A chest outside that ground is another district's: name none as this district's in a builder's task."
  );
  assert.match(groundSaid(district("homes", { rect: [281, -1106, 81, 81] })), /^Homes quarter's ground is x 281 to 361, z -1106 to -1026; it has no store of its own that the planner knows of\. A chest outside that ground is another district's/);
  assert.equal(groundSaid(district("later", { rect: null })), "");
  // In the three places a manager and its planning step read: the district's answer, the context, the split's hint.
  const planner = fakeTownPlanner();
  const { town, packages } = tools(planner.client, body("MrBob", 4, -3));
  await town.execute("plan_town", ASK);
  planner.towns[0]!.districts[0]!.store = [[3, 64, 5]];
  const answer = await town.execute("plan_district", { town: null, wait_seconds: null });
  const said = /Market quarter's ground is x -25 to 24, z -25 to 24; its own store \(tools and food for its team\) is the chest at \(3, 64, 5\)\./;
  assert.match(answer, said);
  assert.match(town.context(), said);
  assert.match(town.splitHint()!, said);
  await town.close();
  await packages.close();
});

test("ct37: a district whose plots the planner gave up is built all the same, and its manager is told which were left out", async () => {
  const planner = fakeTownPlanner();
  const { town, packages } = tools(planner.client, body("MrBob", 4, -3), { pollMs: 5 });
  await town.execute("plan_town", ASK);
  await town.execute("plan_district", { town: null, wait_seconds: null });
  town.pending();
  // Every plot of the market ended: five applied, one given up after its tries.
  const market = planner.towns[0]!.districts[0]!;
  market.progress = { plots: 6, applied: 5, failed: 1, built: true, ended: true, givenUp: ["market-smithy"] };
  let news = "";
  for (let i = 0; i < 100 && !/is built/.test(news); i++) {
    await new Promise((r) => setTimeout(r, 10));
    news += town.pending() ?? "";
  }
  assert.match(news, /Your district Market quarter is built \(the planner gave up 1 of its 6 plots after trying each again: market-smithy; they are left out\)\./);
  assert.match(town.context(), /Market quarter built \(the planner gave up 1 of its 6 plots/);
  await town.close();
  await packages.close();
});

test("which tasks get the town tools: a town or its site manager, never a village or a builder", () => {
  for (const goal of [
    "Build a harbour town of 160 buildings with a market, a harbour and a craft quarter.",
    "Plan and build a city with four districts.",
    "Build a town of 200 houses in several districts.",
    managerGoal({ id: "town_abc123", name: "MrBob's town" }),
    "Build the town in districts, each with its own site manager."
  ]) {
    assert.ok(isTownGoal(goal), goal);
    assert.deepEqual(routeByRules(goal).groups, ["building", "settlement", "town"], goal);
  }
  for (const goal of [
    "Build a fishing village with 5 buildings, a town hall, a market and three fishing huts, connected by paths.",
    "Build a small settlement of 12 houses with a road.",
    "Build the work packages of the settlement until the planner has none left.",
    "Bring a quarter of the logs to the chest at (4, 64, 9).",
    "Find a village and trade with a fletcher for arrows",
    "Obtain a diamond."
  ]) {
    assert.ok(!isTownGoal(goal), goal);
  }
  assert.ok(isSettlementGoal("Build a city by the river."), "a city is a settlement to the rules");

  const env = { PIPELINE_PLANNER_URL: "http://planner.test" };
  const names = (h: { tools: readonly { name: string }[] } | null): string[] => (h?.tools ?? []).map((t) => t.name);
  const town = plannerTaskTools(body("MrBob"), { env })({ goal: "Build a harbour town of 160 buildings in districts." });
  assert.deepEqual(names(town).slice(0, 3), ["plan_settlement", "work_packages", "take_package"], "the settlement's tools first, as they were");
  assert.deepEqual(names(town).slice(-3), ["plan_town", "plan_district", "message_manager"]);
  const village = plannerTaskTools(body("MrBob"), { env })({ goal: "Build a fishing village with 5 buildings connected by paths." });
  assert.ok(names(village).includes("plan_settlement") && !names(village).includes("plan_town"), "a village: the settlement's tools alone");
  const builder = plannerTaskTools(body("Emma_s1"), { env, followsOthers: true })({ goal: "Build the work packages of the settlement of the town town_abc123 until the planner has none left." });
  assert.ok(names(builder).includes("work_packages") && !names(builder).includes("plan_district"), "a builder holds no district");
  // The router's word goes before the rules: a village the model routed to the settlement alone gets no town tools.
  const routed = plannerTaskTools(body("MrBob"), { env })({ goal: "Build a harbour town of 160 buildings in districts." }, { groups: ["building", "settlement"], agents: null, by: "model", why: "" });
  assert.ok(!names(routed).includes("plan_town"));
});
