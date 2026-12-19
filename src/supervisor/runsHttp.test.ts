// The run routes over HTTP (stage 4), with the real runs (runs.ts) on a recorded Docker (fakeBox.ts):
// every route under a paired browser's key, reads too; the Host first; a foreign Origin refused; a
// write is JSON of bounded size with only its own keys; no route takes a container's name, a command,
// a path or a variable; and nothing that is no run of the box is ever stopped or removed through them.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { newToken, secretValues } from "./config";
import { FakeBox, boxContainer, composeCommand, dashboardContainer, fakeId, othersRun, poolContainer } from "./fakeBox";
import { startSupervisorServer, type RunningSupervisorServer, type SupervisorApi } from "./http";
import { Pairing } from "./pairing";
import { knownProviders } from "./runDescription";
import { Runs } from "./runs";

const TOKEN = newToken();
const KEY_VALUE = "sk-openai-0123456789";
const PASSWORD = "rcon-secret-4711";
const SECRETS = secretValues({ OPENAI_API_KEY: KEY_VALUE, RCON_PASSWORD: PASSWORD }, TOKEN);

const unused = (): never => {
  throw new Error("the pool is not asked here");
};
const pool: SupervisorApi = { state: unused, saveSettings: unused, start: unused, stop: unused, apply: unused, logs: unused };

const box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(1), poolContainer(3), othersRun({ server: 3 }), othersRun({ seed: "ended", running: false })]);
let ids = 0;
const runs = new Runs({
  docker: box.run,
  checkout: "C:/checkout",
  composeFile: "C:/checkout/compose.agent.yaml",
  supervisorId: "5e0000000001",
  image: "voxelborne-box:0123456789",
  composeEnv: () => ({}),
  context: () => ({ providers: knownProviders({ OPENAI_API_KEY: KEY_VALUE }, null), maxPlayers: 8, baseUrlSet: false, providersFile: null }),
  secrets: SECRETS,
  lock: () => ({ state: "free" }),
  server: async () => ({ up: true }),
  envFileExists: () => true,
  newId: () => (++ids).toString(16).padStart(12, "e")
});
const lines: string[] = [];
let server: RunningSupervisorServer;
const pairing = new Pairing({ dir: fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-runs-http-")) });
let KEY = "";
let LABEL = "";

before(async () => {
  server = await startSupervisorServer({ supervisor: pool, runs, pairing, token: TOKEN, port: 0, secrets: SECRETS, log: (line) => lines.push(line) });
  const outcome = pairing.pair(pairing.newCode().code);
  assert.ok(outcome.ok);
  KEY = outcome.key;
  LABEL = outcome.label;
});
after(() => server.close());

function call(method: string, pathname: string, o: { body?: string; headers?: Record<string, string>; key?: string | null; token?: string } = {}): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const key = o.key === undefined ? KEY : o.key;
    const headers: Record<string, string> = { ...(key === null ? {} : { "x-supervisor-key": key }), ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...(o.body !== undefined ? { "content-type": "application/json" } : {}), ...o.headers };
    const req = http.request({ host: "127.0.0.1", port: server.port, method, path: `/control/supervisor${pathname}`, headers }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
    });
    req.on("error", reject);
    if (o.body !== undefined) req.write(o.body);
    req.end();
  });
}

const OTHER = `c-${fakeId("coordinator").slice(0, 12)}`;
const ENDED = `c-${fakeId("ended").slice(0, 12)}`;

test("every run route needs a paired browser's key, reads too; the admin token is not one", async () => {
  const routes: Array<[string, string, string?]> = [
    ["GET", "/runs"],
    ["GET", "/runs/options"],
    ["POST", "/runs/preview", JSON.stringify({ server: 1, bots: ["A"] })],
    ["POST", "/runs", JSON.stringify({ server: 1, bots: ["A"] })],
    ["GET", `/runs/${OTHER}/logs`],
    ["POST", `/runs/${OTHER}/stop`, JSON.stringify({ force: true })],
    ["POST", `/runs/${ENDED}/remove`, JSON.stringify({ force: true })],
    ["POST", "/runs/eeeeeeeeeee9/cancel", "{}"],
    ["POST", "/runs/locks/1/clear", "{}"]
  ];
  const before = box.calls.length;
  for (const [method, route, body] of routes) {
    for (const key of [null, "", "x", "d".repeat(64), TOKEN]) {
      const r = await call(method, route, { key, body });
      assert.equal(r.status, 401, `${method} ${route} ${String(key).slice(0, 8)}`);
      assert.equal(JSON.parse(r.text).pair, true);
    }
    assert.equal((await call(method, route, { key: null, token: TOKEN, body })).status, 401);
  }
  assert.equal(box.calls.length, before, "Docker was not asked");
});

test("the Host is checked first, and an Origin other than the supervisor's own is refused", async () => {
  for (const host of ["evil.example", `evil.example:${server.port}`, `127.0.0.1:${server.port + 1}`]) {
    assert.equal((await call("GET", "/runs", { headers: { host } })).status, 421, host);
    assert.equal((await call("POST", "/runs", { headers: { host }, body: JSON.stringify({ server: 1, bots: ["A"] }) })).status, 421, host);
  }
  for (const origin of ["http://evil.example", "null", `http://127.0.0.1:${server.port + 1}`, "http://127.0.0.1:5173"]) {
    assert.equal((await call("GET", "/runs", { headers: { origin } })).status, 403, origin);
    assert.equal((await call("POST", `/runs/${OTHER}/stop`, { headers: { origin }, body: JSON.stringify({ force: true }) })).status, 403, origin);
  }
  assert.equal((await call("GET", "/runs", { headers: { origin: `http://127.0.0.1:${server.port}` } })).status, 200);
  assert.ok(box.byId(fakeId("coordinator"))?.Running, "nothing was stopped");
});

test("a write is JSON of at most 16 KiB with only the description's keys; a refusal does not repeat a key it does not know", async () => {
  const before = box.changes().length;
  assert.equal((await call("POST", "/runs", { body: JSON.stringify({ server: 1, bots: ["A"] }), headers: { "content-type": "text/plain" } })).status, 415);
  assert.equal((await call("POST", "/runs", { body: "{" })).status, 400);
  assert.equal((await call("POST", "/runs?server=1", { body: JSON.stringify({ server: 1, bots: ["A"] }) })).status, 400);
  assert.equal((await call("POST", "/runs", { body: JSON.stringify({ server: 1, bots: ["A"], goal: "x".repeat(17 * 1024) }) })).status, 413);
  for (const extra of [{ command: "rm -rf /" }, { image: "evil:latest" }, { composeFile: "C:/x.yaml" }, { mounts: ["/:/host"] }, { env: { OPENAI_API_KEY: "sk-guess-4242" } }, { OPENAI_API_KEY: "sk-guess-4242" }, { name: "voxelborne-box" }]) {
    const r = await call("POST", "/runs", { body: JSON.stringify({ server: 1, bots: ["A"], ...extra }) });
    assert.equal(r.status, 422, JSON.stringify(extra));
    const detail = JSON.parse(r.text).detail as string;
    assert.match(detail, /1 key of the request is no option of a run/);
    for (const word of Object.keys(extra)) assert.ok(!detail.includes(word), detail);
    assert.ok(!detail.includes("sk-guess-4242"));
  }
  for (const body of [{ server: "1", bots: ["A"] }, { server: 1, bots: ["a b"] }, { server: 1, bots: ["A"], out: "../../etc" }, { server: 1, bots: ["A"], provider: "openai", model: "$(id)" }, { server: 17, bots: ["A"] }, []]) {
    assert.equal((await call("POST", "/runs", { body: JSON.stringify(body) })).status, 422, JSON.stringify(body));
  }
  assert.equal((await call("POST", `/runs/${OTHER}/stop`, { body: JSON.stringify({ force: "yes" }) })).status, 422);
  assert.equal((await call("POST", `/runs/${OTHER}/stop`, { body: JSON.stringify({ force: true, signal: "SIGKILL" }) })).status, 422);
  assert.equal((await call("POST", `/runs/${OTHER}/stop`, { body: "{}", headers: { "content-type": "text/plain" } })).status, 415);
  assert.equal(box.changes().length, before, "nothing was started, stopped or removed");
});

test("options and preview: the form's description and what a run makes, nothing of .env and no Docker change", async () => {
  const before = box.changes().length;
  const options = await call("GET", "/runs/options");
  assert.equal(options.status, 200);
  const view = JSON.parse(options.text);
  assert.deepEqual(view.providers.map((p: { name: string; keySet: boolean }) => `${p.name}:${p.keySet}`), ["openai:true", "anthropic:false", "gemini:false", "openrouter:false", "compatible:false"]);
  assert.ok(!options.text.includes(KEY_VALUE) && !options.text.includes(PASSWORD));
  assert.equal((await call("GET", "/runs/options?x=1")).status, 400);
  const preview = await call("POST", "/runs/preview", { body: JSON.stringify({ server: 2, bots: ["Alex", "Sam"], goal: "it's $(here)" }) });
  assert.equal(preview.status, 200);
  assert.deepEqual(JSON.parse(preview.text).args, ["--bot=Alex", "--bot=Sam", "--goal=it's $(here)", "--out=runs"]);
  assert.equal(JSON.parse(preview.text).command, null, "a quote and $ get no command line");
  assert.match(JSON.parse(preview.text).noCommand, /the variables and the arguments above are exact/);
  assert.equal(box.changes().length, before);
});

test("a run is named by the id the list gives it: names of the box, its dashboard and a server, paths and ids that try are no run", async () => {
  const before = box.changes().length;
  const tries = ["voxelborne-box", "voxelborne-box-dashboard-1", "voxelborne-server-mc-1", `c-${fakeId("box").slice(0, 12)}`, `c-${fakeId("dashboard").slice(0, 12)}`, `c-${fakeId("pool-1").slice(0, 12)}`, fakeId("box"), "..%2Fvoxelborne-box", "%2e%2e", "eeeeeeeeeeee", "C-" + fakeId("coordinator").slice(0, 12), "constructor", "__proto__"];
  for (const id of tries) {
    for (const action of ["stop", "remove"]) assert.equal((await call("POST", `/runs/${id}/${action}`, { body: JSON.stringify({ force: true }) })).status, 404, `${id} ${action}`);
    assert.equal((await call("GET", `/runs/${id}/logs`)).status, 404, `${id} logs`);
  }
  for (const p of [`/runs/${OTHER}/kill`, `/runs/${OTHER}/exec`, `/runs/${OTHER}`, `/runs/${OTHER}/stop/x`, "/runs/options/x"]) assert.equal((await call("POST", p, { body: "{}" })).status, 404, p);
  assert.equal((await call("GET", `/runs/${OTHER}/stop`)).status, 405);
  assert.equal(box.changes().length, before, "nothing was stopped or removed");
  for (const c of [boxContainer(), dashboardContainer(), poolContainer(1)]) assert.ok(box.byId(c.Id)?.Running, c.Name);
});

test("start, list, log, stop and remove through the routes; another's run needs force; the log says what was done, never a value", async () => {
  const started = await call("POST", "/runs", { body: JSON.stringify({ server: 1, bots: ["Alex"], goal: "get wood" }) });
  assert.equal(started.status, 202, started.text);
  const { id } = JSON.parse(started.text) as { id: string };
  await runs.idle();
  const compose = box.changes().find((a) => a[0] === "compose" && composeCommand(a) === "run");
  assert.ok(compose?.includes(`voxelborne.run.by=${LABEL}`), "who asked is the paired browser's label");
  const list = JSON.parse((await call("GET", "/runs")).text);
  assert.deepEqual(list.runs.map((r: { id: string; ours: boolean }) => `${r.id} ${r.ours}`), [`${id} true`, `${OTHER} false`, `${ENDED} false`]);
  assert.ok(!JSON.stringify(list).includes("sk-should-never-show"));
  const refused = await call("POST", `/runs/${OTHER}/stop`, { body: "{}" });
  assert.equal(refused.status, 409);
  assert.match(JSON.parse(refused.text).detail, /not started by this supervisor .*force stops it anyway/);
  assert.equal((await call("GET", `/runs/${id}/logs?lines=50`)).status, 200);
  assert.equal((await call("GET", `/runs/${id}/logs?lines=5000`)).status, 422);
  assert.equal((await call("POST", `/runs/${id}/stop`, { body: "{}" })).status, 202);
  await runs.idle();
  assert.equal((await call("POST", `/runs/${id}/remove`, { body: "{}" })).status, 200);
  assert.equal((await call("POST", `/runs/${ENDED}/remove`, { body: "{}" })).status, 409);
  assert.equal((await call("POST", `/runs/${ENDED}/remove`, { body: JSON.stringify({ force: true }) })).status, 200);
  assert.deepEqual(lines.filter((l) => l.startsWith("run ")), [`run ${id}: start taken (${LABEL})`, `run ${id}: stop taken`, `run ${id}: removed`, `run ${ENDED}: removed (forced)`]);
  assert.ok(box.byId(fakeId("coordinator"))?.Running, "another's run was never stopped without force");
});

test("review 7: cancel and a lock's clearing through the routes: the key, {} alone, a server's number written plainly", async () => {
  for (const p of ["/runs/locks/0/clear", "/runs/locks/17/clear", "/runs/locks/09/clear", "/runs/locks/1", "/runs/locks/1/clear/x", "/runs/locks/x/clear"]) assert.equal((await call("POST", p, { body: "{}" })).status, 404, p);
  assert.equal((await call("GET", "/runs/locks/1/clear")).status, 405);
  assert.equal((await call("POST", "/runs/locks/1/clear", { body: JSON.stringify({ force: true }) })).status, 422);
  assert.equal((await call("POST", "/runs/locks/1/clear", { body: "{}" })).status, 409, "server 1's lock is free: nothing is cleared");
  assert.equal((await call("POST", "/runs/eeeeeeeeeee9/cancel", { body: JSON.stringify({ force: true }) })).status, 422);
  assert.equal((await call("POST", "/runs/eeeeeeeeeee9/cancel", { body: "{}" })).status, 409, "no start under way");
  assert.equal((await call("POST", "/runs/voxelborne-box/cancel", { body: "{}" })).status, 404);
  // The body of a preview is the description itself.
  assert.equal((await call("POST", "/runs/preview", { body: JSON.stringify({ description: { server: 1, bots: ["A"] } }) })).status, 422);
  assert.equal((await call("POST", "/runs/preview", { body: JSON.stringify({ server: 1, bots: ["A"] }) })).status, 200);
});
