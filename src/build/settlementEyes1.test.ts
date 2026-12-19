// Round eyes1 (docs/phases/eyes1.md): a settlement an agent asks for is read through that agent's own bots.
//
// Before, the planner read every settlement that is no town's district through its one world API at one address,
// which the first agent with AGENT_WORLD_API_PORT served from its bot. A second agent that built (a second launch of
// the Control page, an agent beside) had its ground read from the first one's bot, wherever that stood and in whatever
// world; a second agent of the same PC with the port failed its plan_settlement at the port that was taken; and an
// agent that asked for its packages first went on with any unfinished settlement of the planner, another world's too.
// Here without a server and without a model: the package tools against a planner double whose relay is the pipeline's
// (service/world_relay.py: a question left under a channel, fetched by a long poll, answered by a post).
import assert from "node:assert/strict";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { BuildBody } from "./agentTools";
import { blockDataFor } from "./blockData";
import { blockState, parseBlockState, type BlockState } from "./blockState";
import { StructureLibrary } from "./library";
import { PackageTools } from "./packageTools";
import { PlannerClient, type WorkPackage } from "./planner";
import type { WorldReader } from "./worldApi";
import { AGENT_CHANNEL, agentChannel, worldOfChannel } from "./worldEyes";
import { keepClear } from "../body/keepClear";
import { processWorldKey, tellProcessWorld } from "../core/worldSeen";

const data = blockDataFor();
const library = (): StructureLibrary => StructureLibrary.standard(data, path.join(os.tmpdir(), "no-structures-here"));

const HERE = "00000000deadbeef";
const ELSEWHERE = "1111111122222222";

/** Ground of grass at `top` within `reach` columns of (cx, cz): what one bot has loaded. */
function ground(cx: number, cz: number, top: number, reach = 60): WorldReader {
  const inside = (x: number, z: number): boolean => Math.abs(x - cx) <= reach && Math.abs(z - cz) <= reach;
  return {
    dataVersion: data.dataVersion,
    minY: -64,
    maxY: 319,
    dimension: "minecraft:overworld",
    loaded: inside,
    blockAt: (x, y, z): BlockState | null => (inside(x, z) ? blockState(y === top ? "grass_block" : y < top ? "dirt" : "air", y === top ? { snowy: "false" } : {}) : null)
  };
}

function body(name: string): BuildBody {
  const bot = {
    username: name,
    // What a bot's own reader is made from (botWorldReader: the world API's port serves it).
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

interface Row {
  id: string;
  origin: number[];
  size: number[];
  createdAt: string;
  worldChannel: string | null;
  plans: Array<{ id: string; status: string; note?: string }>;
}

interface Asked {
  channel: string;
  status: number;
  body: Record<string, unknown>;
}

/**
 * The planner as the agent meets it: settlements with their channel, and the relay. A settlement asked for with a
 * channel is surveyed by a question under that channel, which waits for the agent that fetches it (0.5 s here, then
 * the planner's own refusal); one asked for with none is surveyed "through the one world API" (counted).
 */
function fakePlanner(rows: Row[] = [], packages: WorkPackage[] = []) {
  const calls: Array<{ method: string; path: string; query: string; body: Record<string, unknown> | null }> = [];
  const questions = new Map<string, Array<{ id: string; method: string; path: string; payload: Record<string, unknown> }>>();
  const fetching = new Map<string, Array<(question: unknown) => void>>();
  const answering = new Map<string, (answer: { status: number; body: Record<string, unknown> }) => void>();
  const surveys: Asked[] = [];
  const state = { oneWorldApi: 0, made: 0, polls: 0 };
  const json = (status: number, payload: unknown): Response => new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json" } });
  const plot = (key: string, status: string) => ({ key, kind: "building", status, statusDetail: "", size: [7, 6, 7], origin: [4, 64, 4], prompt: `a hut, ${key}`, placed: true });
  const plans = new Map<string, { id: string; status: string; plots: Array<ReturnType<typeof plot>> }>();
  for (const row of rows) for (const p of row.plans) plans.set(p.id, { id: p.id, status: p.status, plots: [plot("hut", "queued")] });

  const ask = (channel: string, payload: Record<string, unknown>): Promise<{ status: number; body: Record<string, unknown> } | null> => {
    const question = { id: `q${answering.size + surveys.length + 1}_${channel}`, method: "GET", path: "/world/terrain", payload };
    const waiter = fetching.get(channel)?.shift();
    if (waiter) waiter(question);
    else questions.set(channel, [...(questions.get(channel) ?? []), question]);
    return new Promise((resolve) => {
      // The real relay waits a minute. Long enough here that a machine busy with the whole suite still answers in time:
      // a survey of 40 by 40 columns read down from the build limit took more than the half second this was at first.
      const timer = setTimeout(() => resolve(null), 20_000);
      answering.set(question.id, (answer) => {
        clearTimeout(timer);
        resolve(answer);
      });
    });
  };

  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const sent = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push({ method, path: decodeURIComponent(url.pathname), query: url.search, body: sent });
    const next = /^\/api\/world-relay\/([^/]+)\/next$/.exec(url.pathname);
    if (next) {
      const channel = decodeURIComponent(next[1]!);
      const ready = questions.get(channel)?.shift();
      if (ready) return json(200, { question: ready });
      // The long poll: held until a question comes or the agent's eyes stop.
      state.polls += 1;
      return await new Promise<Response>((resolve, reject) => {
        let over = false;
        const give = (question: unknown): void => {
          if (over) return;
          over = true;
          state.polls -= 1;
          resolve(json(200, { question }));
        };
        fetching.set(channel, [...(fetching.get(channel) ?? []), give]);
        init?.signal?.addEventListener("abort", () => {
          if (over) return;
          over = true;
          fetching.set(channel, (fetching.get(channel) ?? []).filter((g) => g !== give));
          state.polls -= 1;
          reject(new DOMException("This operation was aborted", "AbortError"));
        }, { once: true });
      });
    }
    const answer = /^\/api\/world-relay\/answers\/([^/]+)$/.exec(url.pathname);
    if (answer && method === "POST") {
      const taken = answering.get(decodeURIComponent(answer[1]!));
      taken?.({ status: Number(sent?.status), body: (sent?.body ?? {}) as Record<string, unknown> });
      return json(200, { taken: Boolean(taken) });
    }
    if (url.pathname === "/api/settlements" && method === "GET") return json(200, { settlements: rows });
    if (url.pathname === "/api/settlements" && method === "POST") {
      const channel = typeof sent?.world_channel === "string" ? sent.world_channel : null;
      const [origin, size] = [sent?.origin as number[], sent?.size as number[]];
      if (channel) {
        const got = await ask(channel, { x: origin[0], z: origin[1], sizeX: size[0], sizeZ: size[1], dimension: "minecraft:overworld" });
        if (!got) return json(502, { detail: `could not survey the world: the ground of ${channel} could not be read (/world/terrain): no agent fetched it` });
        surveys.push({ channel, ...got });
        if (got.status !== 200) return json(502, { detail: `could not survey the world: ${JSON.stringify(got.body)}` });
      } else state.oneWorldApi += 1;
      state.made += 1;
      const planId = `plan_new${state.made}`;
      plans.set(planId, { id: planId, status: "draft", plots: [plot("hut", "queued")] });
      rows.push({ id: `stl_new${state.made}`, origin, size, createdAt: `2026-12-15T10:0${state.made}:00Z`, worldChannel: channel, plans: [{ id: planId, status: "draft" }] });
      return json(201, { settlement: { id: `stl_new${state.made}`, worldChannel: channel }, plan: { id: planId } });
    }
    const planned = /^\/api\/plans\/([^/]+)(\/compose|\/release)?$/.exec(url.pathname);
    const plan = planned ? plans.get(decodeURIComponent(planned[1]!)) : undefined;
    if (plan && planned![2] === "/compose") return json(200, { plan, notes: [], unplaced: [] });
    if (plan && planned![2] === "/release") {
      plan.status = "released";
      return json(200, { plan });
    }
    if (plan && method === "GET") return json(200, { plan });
    if (url.pathname === "/api/packages") {
      const wanted = (url.searchParams.get("status") ?? "").split(",");
      const of = url.searchParams.get("planId");
      return json(200, { packages: packages.filter((p) => wanted.includes(p.status) && (!of || p.planId === of)) });
    }
    return json(404, { detail: `no ${method} ${url.pathname}` });
  }) as typeof fetch;
  return { client: new PlannerClient({ baseUrl: "http://planner-eyes.test", fetch: fetchFn }), calls, surveys, state, rows };
}

const settle = async (until: () => boolean): Promise<void> => {
  for (let i = 0; i < 2000 && !until(); i++) await new Promise((r) => setTimeout(r, 5));
};

const AREA = { description: "a hamlet of one hut", buildings: 1, x: -16, z: -16, width: 32, depth: 32, blocks: null };
const fetched = (planner: ReturnType<typeof fakePlanner>): string[] => planner.calls.filter((c) => c.path.startsWith("/api/world-relay/") && c.path.endsWith("/next")).map((c) => `${c.path}${c.query}`);

test("eyes1: an agent's channel names the agent and its world, in what the planner takes as a name", () => {
  assert.equal(agentChannel("Leo", HERE), `agent:Leo@${HERE}`);
  assert.equal(agentChannel("Leo", null), "agent:Leo", "a bot whose world its client was not told yet");
  assert.equal(agentChannel("Mr Bob@home/../x", "se ed"), "agent:Mr_Bob_home_.._x@se_ed");
  assert.match(agentChannel("x".repeat(400), "y".repeat(400)), /^[A-Za-z0-9_.:@-]{1,160}$/);
  assert.equal(agentChannel("", null), "agent:agent");
  assert.equal(worldOfChannel(`agent:Leo@${HERE}`), HERE);
  assert.equal(worldOfChannel("agent:Leo"), null);
  assert.equal(worldOfChannel("agent:Leo@"), null);
  // A district's channel and the ground round a town's place are no agent's own: they name no world.
  assert.equal(worldOfChannel("twn_ab12:market@x"), null);
  assert.equal(worldOfChannel("ground:MrBob"), null);
  assert.equal(AGENT_CHANNEL, "agent:", "the planner's AGENT_CHANNEL (service/world_relay.py)");
});

test("eyes1: plan_settlement names this agent's channel and its ground is surveyed from its own bots, with no port", async () => {
  const planner = fakePlanner();
  const logged: Array<Record<string, unknown>> = [];
  const tools = new PackageTools({ body: body("Leo"), data, library: library(), planner: planner.client, agent: "Leo", planPollMs: 60_000, readers: () => [ground(0, 0, 71)], world: () => HERE, log: (e) => logged.push(e) });
  const answer = await tools.execute("plan_settlement", AREA);
  assert.match(answer, /^The planner planned the settlement \(plan plan_new1\)/);
  const made = planner.calls.find((c) => c.method === "POST" && c.path === "/api/settlements")!;
  assert.deepEqual(made.body, { name: "Leo's settlement", origin: [-16, -16], size: [32, 32], source: "world", world_channel: `agent:Leo@${HERE}` });
  // The eyes fetched before the settlement was asked for: the planner's survey waits for nobody.
  const order = planner.calls.map((c) => `${c.method} ${c.path}`);
  assert.ok(order.indexOf(`GET /api/world-relay/agent:Leo@${HERE}/next`) < order.indexOf("POST /api/settlements"));
  assert.match(fetched(planner)[0]!, /\?agent=Leo&wait=20$/);
  // What the planner got: the world API's own answer, from the reader this agent has.
  assert.equal(planner.surveys.length, 1);
  const survey = planner.surveys[0]!;
  assert.deepEqual([survey.channel, survey.status, survey.body.origin, survey.body.size, survey.body.unknownColumns], [`agent:Leo@${HERE}`, 200, [-16, -16], [32, 32], 0]);
  assert.equal((survey.body.surface as number[][])[3]![5], 71);
  assert.equal(planner.state.oneWorldApi, 0, "the planner's one world API is not asked");
  assert.ok(logged.some((e) => e.type === "world_eyes_answer" && e.path === "/world/terrain" && e.status === 200));
  // They go on fetching for the planner's later looks (a plot's draft), until the tools close.
  await settle(() => planner.state.polls === 1);
  assert.equal(planner.state.polls, 1);
  await tools.close();
  await settle(() => planner.state.polls === 0);
  assert.equal(planner.state.polls, 0, "closed: nothing fetches any more");
  keepClear("plan_new1", []);
});

test("eyes1: two agents of one planner each have their own ground read, wherever the other stands", async () => {
  const planner = fakePlanner();
  // Leo at (0, 0) in one world, Emma 3,000 blocks off in another: before, both were read through Leo's bot.
  const leo = new PackageTools({ body: body("Leo"), data, library: library(), planner: planner.client, agent: "Leo", planPollMs: 60_000, readers: () => [ground(0, 0, 64)], world: () => HERE });
  const emma = new PackageTools({ body: body("Emma"), data, library: library(), planner: planner.client, agent: "Emma", planPollMs: 60_000, readers: () => [ground(3000, 0, 90)], world: () => ELSEWHERE });
  assert.match(await leo.execute("plan_settlement", AREA), /^The planner planned the settlement/);
  assert.match(await emma.execute("plan_settlement", { ...AREA, x: 2984 }), /^The planner planned the settlement/);
  const read = planner.surveys.map((s) => [s.channel, s.status, (s.body.surface as number[][])[0]![0], s.body.unknownColumns]);
  assert.deepEqual(read, [[`agent:Leo@${HERE}`, 200, 64, 0], [`agent:Emma@${ELSEWHERE}`, 200, 90, 0]]);
  // Neither fetched the other's questions.
  assert.deepEqual([...new Set(fetched(planner).map((f) => f.split("?")[0]))], [`/api/world-relay/agent:Leo@${HERE}/next`, `/api/world-relay/agent:Emma@${ELSEWHERE}/next`]);
  await leo.close();
  await emma.close();
  keepClear("plan_new1", []);
  keepClear("plan_new2", []);
});

test("eyes1: ground this agent's bots have not loaded is said so by the survey, not read from another agent", async () => {
  const planner = fakePlanner();
  const tools = new PackageTools({ body: body("Leo"), data, library: library(), planner: planner.client, agent: "Leo", planPollMs: 60_000, readers: () => [ground(0, 0, 64, 10)], world: () => HERE });
  await tools.execute("plan_settlement", { ...AREA, x: 5000, z: 5000 });
  const survey = planner.surveys[0]!;
  // The world API's own answer for ground out of sight: every column unknown (the planner then places nothing there).
  assert.equal(survey.status, 200);
  assert.equal(survey.body.unknownColumns, 32 * 32);
  await tools.close();
  keepClear("plan_new1", []);
});

test("eyes1: a settlement of another world is not gone on with; one of this world is, read under the channel it was asked for with", async () => {
  const row = (id: string, channel: string | null): Row => ({ id: `stl_${id}`, origin: [-20, -20], size: [40, 40], createdAt: "2026-12-14T09:00:00Z", worldChannel: channel, plans: [{ id: `plan_${id}`, status: "released" }] });
  // Leo's unfinished settlement of the other world lies on the same numbers: Emma plans her own here.
  const other = fakePlanner([row("far", `agent:Leo@${ELSEWHERE}`)]);
  const emma = new PackageTools({ body: body("Emma"), data, library: library(), planner: other.client, agent: "Emma", planPollMs: 60_000, readers: () => [ground(0, 0, 64)], world: () => HERE });
  assert.match(await emma.execute("plan_settlement", AREA), /^The planner planned the settlement \(plan plan_new1\)/);
  assert.equal(other.calls.some((c) => c.path === "/api/plans/plan_far"), false, "the other world's plan is not even looked at");
  assert.deepEqual([...new Set(fetched(other).map((f) => f.split("?")[0]))], [`/api/world-relay/agent:Emma@${HERE}/next`]);
  await emma.close();
  keepClear("plan_new1", []);

  // The same settlement in her own world: she goes on with it, and answers under its channel (Leo may be gone).
  const same = fakePlanner([row("near", `agent:Leo@${HERE}`)]);
  const again = new PackageTools({ body: body("Emma"), data, library: library(), planner: same.client, agent: "Emma", planPollMs: 60_000, readers: () => [ground(0, 0, 64)], world: () => HERE });
  assert.match(await again.execute("plan_settlement", AREA), /^The planner already holds a settlement on this ground that is not finished \(plan plan_near/);
  assert.equal(same.calls.some((c) => c.method === "POST" && c.path === "/api/settlements"), false, "no second settlement over it");
  assert.deepEqual(fetched(same), [`/api/world-relay/agent:Leo@${HERE}/next?agent=Emma&wait=20`]);
  await again.close();
  keepClear("plan_near", []);

  // A task taken up again that asks for its packages first (w11): the same rule, and the agent's own channel again.
  const mine = fakePlanner([row("far", `agent:Leo@${ELSEWHERE}`), { ...row("mine", `agent:Leo@${HERE}`), createdAt: "2026-12-13T09:00:00Z" }]);
  const leo = new PackageTools({ body: body("Leo"), data, library: library(), planner: mine.client, agent: "Leo", planPollMs: 60_000, readers: () => [ground(0, 0, 64)], world: () => HERE });
  await leo.execute("work_packages", { wait_seconds: null });
  assert.match(leo.pending() ?? "", /plan plan_mine/);
  assert.equal(mine.calls.some((c) => c.path === "/api/plans/plan_far"), false);
  assert.deepEqual(fetched(mine), [`/api/world-relay/agent:Leo@${HERE}/next?agent=Leo&wait=20`]);
  await leo.close();
  keepClear("plan_mine", []);
});

test("own3: a settlement that names no world is not gone on with: it may be any world's", async () => {
  // The owner's fishing village of 2026-12-15: the planner still held the beach village of a world of a week before.
  const planner = fakePlanner([{ id: "stl_old", origin: [-20, -20], size: [40, 40], createdAt: "2026-11-29T22:44:00Z", worldChannel: null, plans: [{ id: "plan_old", status: "released" }] }]);
  const tools = new PackageTools({ body: body("Leo"), data, library: library(), planner: planner.client, agent: "Leo", planPollMs: 60_000, readers: () => [ground(0, 0, 64)], world: () => HERE });
  assert.match(await tools.execute("plan_settlement", AREA), /^The planner planned the settlement \(plan plan_new1\)/);
  assert.equal(planner.calls.some((c) => c.path === "/api/plans/plan_old"), false, "the old plan is not even looked at");
  await tools.close();
  keepClear("plan_new1", []);

  // Asked for its packages with no settlement of its own: nothing of it is taken up or listed.
  const idle = fakePlanner([{ id: "stl_old", origin: [-20, -20], size: [40, 40], createdAt: "2026-11-29T22:44:00Z", worldChannel: null, plans: [{ id: "plan_old", status: "released" }] }], [pkg("r", "plan_old")]);
  const toby = new PackageTools({ body: body("Toby"), data, library: library(), planner: idle.client, agent: "Toby", planPollMs: 60_000, readers: () => [ground(0, 0, 64)], world: () => HERE });
  const listed = await toby.execute("work_packages", { wait_seconds: null });
  assert.doesNotMatch(listed, /hut-r/);
  assert.equal(toby.pending(), null, "and no settlement is this agent's");
  assert.equal(idle.calls.some((c) => c.path === "/api/plans/plan_old"), false);
  await toby.close();

  // With the eyes off (as before eyes1) it is gone on with as ever.
  const before = fakePlanner([{ id: "stl_old", origin: [-20, -20], size: [40, 40], createdAt: "2026-11-29T22:44:00Z", worldChannel: null, plans: [{ id: "plan_old", status: "released" }] }]);
  const off = new PackageTools({ body: body("Leo"), data, library: library(), planner: before.client, agent: "Leo", planPollMs: 60_000, eyes: false, world: () => HERE });
  assert.match(await off.execute("plan_settlement", AREA), /^The planner already holds a settlement on this ground that is not finished \(plan plan_old/);
  await off.close();
  keepClear("plan_old", []);
});

test("own3: asked for its packages with no settlement, an agent goes on only with what it asked for itself", async () => {
  const rows: Row[] = [{ id: "stl_leo", origin: [-20, -20], size: [40, 40], createdAt: "2026-12-14T09:00:00Z", worldChannel: `agent:Leo@${HERE}`, plans: [{ id: "plan_leo", status: "released" }] }];
  const planner = fakePlanner(rows, [pkg("l", "plan_leo")]);
  const emma = new PackageTools({ body: body("Emma"), data, library: library(), planner: planner.client, agent: "Emma", planPollMs: 60_000, readers: () => [ground(0, 0, 64)], world: () => HERE });
  const listed = await emma.execute("work_packages", { wait_seconds: null });
  assert.equal(emma.pending(), null, "Leo's settlement is not Emma's to go on with");
  assert.match(listed, /hut-l/, "its packages are this world's, and listed");
  assert.deepEqual(fetched(planner), [], "and she does not answer for its ground");
  await emma.close();
});

function pkg(id: string, planId: string, extra: Partial<WorkPackage> = {}): WorkPackage {
  return { id, planId, plotId: `plot_${id}`, buildId: `bld_${id}`, plotKey: `hut-${id}`, kind: "building", status: "open", box: [[4, 64, 4], [6, 64, 4]], size: [3, 1, 1], schematicSha256: "", toDo: 3, agent: "", placed: 0, left: 3, missing: {}, problems: [], detail: "", summary: "", createdAt: null, updatedAt: null, claimedAt: null, finishedAt: null, ...extra };
}

test("eyes1: the work packages of a settlement in another world are not listed: their boxes are another world's numbers", async () => {
  const rows = (): Row[] => [
    { id: "stl_here", origin: [0, 0], size: [40, 40], createdAt: "2026-12-15T09:00:00Z", worldChannel: `agent:Leo@${HERE}`, plans: [{ id: "plan_here", status: "released" }] },
    { id: "stl_far", origin: [0, 0], size: [40, 40], createdAt: "2026-12-15T09:05:00Z", worldChannel: `agent:Toby@${ELSEWHERE}`, plans: [{ id: "plan_far", status: "released" }] },
    { id: "stl_page", origin: [900, 900], size: [40, 40], createdAt: "2026-12-01T09:00:00Z", worldChannel: null, plans: [{ id: "plan_page", status: "released" }] }
  ];
  // One of them claimed by an agent of this agent's own name, on the other server (two launches with the default name).
  const packages = (): WorkPackage[] => [pkg("a", "plan_here"), pkg("b", "plan_far"), pkg("c", "plan_far", { status: "claimed", agent: "Emma" }), pkg("d", "plan_page")];
  // A helper that follows others (a sub-agent): it lists what the planner has, and adopts nothing.
  const planner = fakePlanner(rows(), packages());
  const emma = new PackageTools({ body: body("Emma"), data, library: library(), planner: planner.client, agent: "Emma", planPollMs: 60_000, followsOthers: true, readers: () => [ground(0, 0, 64)], world: () => HERE });
  const listed = await emma.execute("work_packages", { wait_seconds: null });
  assert.match(listed, /\ba\b[^\n]*hut-a/);
  // own3: a settlement with no channel names no world, so it is not this one's either.
  assert.doesNotMatch(listed, /hut-b|hut-c|hut-d/);
  assert.equal(emma.holdFinish(true)?.match(/still has (\d+) open/)?.[1], "1", "and they do not hold a finish");
  // Asked once for the list and the count: the other worlds' plans are kept for a while.
  assert.equal(planner.calls.filter((c) => c.method === "GET" && c.path === "/api/settlements").length, 1);
  await emma.close();

  // An agent whose world is not known (its client was not told yet) lists what the planner has, as before the round.
  const unknown = fakePlanner(rows(), packages());
  const blind = new PackageTools({ body: body("Emma"), data, library: library(), planner: unknown.client, agent: "Emma", planPollMs: 60_000, followsOthers: true, world: () => null });
  const all = await blind.execute("work_packages", { wait_seconds: null });
  assert.match(all, /hut-a[\s\S]*hut-b/);
  assert.equal(unknown.calls.some((c) => c.path === "/api/settlements"), false);
  await blind.close();
});

test("eyes1: a bot that leaves the game takes its eyes with it", async () => {
  const planner = fakePlanner();
  const who = body("Leo");
  const onEnd: Array<() => void> = [];
  (who.bot as unknown as { once: (event: string, listener: () => void) => void }).once = (event, listener) => {
    if (event === "end") onEnd.push(listener);
  };
  const tools = new PackageTools({ body: who, data, library: library(), planner: planner.client, agent: "Leo", planPollMs: 60_000, readers: () => [ground(0, 0, 64)], world: () => HERE });
  assert.match(await tools.execute("plan_settlement", AREA), /^The planner planned the settlement/);
  await settle(() => planner.state.polls === 1);
  assert.deepEqual([planner.state.polls, onEnd.length], [1, 1]);
  // The sub-agent was closed: its bot is gone, and nothing answers for it with ground it no longer sees.
  onEnd[0]!();
  await settle(() => planner.state.polls === 0);
  assert.equal(planner.state.polls, 0);
  await tools.close();
  keepClear("plan_new1", []);
});

test("eyes1b: the world is named by the process's memory, which tells two worlds of one seed apart", async () => {
  // The owner's pool servers are made from one seed (MC_SEED): every one of them sends the same hashed seed at the join.
  // The memory names the second world of a seed `world-<seed>-2` (src/brain/memory/worlds.ts), and the channel says that.
  assert.equal(processWorldKey(), null, "a process that entered no world (a test, an eval run)");
  const first = { id: "stl_one", origin: [-20, -20], size: [40, 40], createdAt: "2026-12-14T09:00:00Z", worldChannel: "agent:Toby@world-2bb5aae8f8b1986d", plans: [{ id: "plan_one", status: "released" }] };
  const planner = fakePlanner([first], [pkg("a", "plan_one")]);
  tellProcessWorld("world-2bb5aae8f8b1986d-2");
  try {
    const tools = new PackageTools({ body: body("Toby"), data, library: library(), planner: planner.client, agent: "Toby", planPollMs: 60_000, readers: () => [ground(0, 0, 64)] });
    // Pool server 1's settlement lies on the same numbers and was asked for by an agent of the same name: not this world's.
    assert.match(await tools.execute("plan_settlement", AREA), /^The planner planned the settlement \(plan plan_new1\)/);
    assert.equal(planner.calls.find((c) => c.method === "POST" && c.path === "/api/settlements")!.body!.world_channel, "agent:Toby@world-2bb5aae8f8b1986d-2");
    assert.deepEqual([...new Set(fetched(planner).map((f) => f.split("?")[0]))], ["/api/world-relay/agent:Toby@world-2bb5aae8f8b1986d-2/next"]);
    assert.doesNotMatch(await tools.execute("work_packages", { wait_seconds: null }), /hut-a/);
    await tools.close();
    keepClear("plan_new1", []);
  } finally {
    tellProcessWorld(null);
  }
  tellProcessWorld("  ");
  assert.equal(processWorldKey(), null);
});
