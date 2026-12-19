// The dashboard's addresses (ui1): what a hash names, the addresses of before ui1, and a route back as a hash.
import assert from "node:assert/strict";
import { test } from "node:test";
import { agentsPath, agentsRoute, formatRoute, parseRoute, sameRoute, PAGES, type Route } from "./route";

test("a page's address names the page", () => {
  for (const page of PAGES) assert.deepEqual(parseRoute(`#/${page}`), { page, path: [], query: {} });
  assert.deepEqual(parseRoute("/usage"), { page: "usage", path: [], query: {} }, "the hash without its #");
  assert.deepEqual(parseRoute("#/runs/"), { page: "runs", path: [], query: {} }, "a slash at the end names no part");
});

test("no hash and a hash that names no page are no route", () => {
  for (const hash of ["", "#", "#/", "#/nowhere", "#/Agents", "#nowhere", "#x=1"]) assert.equal(parseRoute(hash), null, JSON.stringify(hash));
});

test("the parts after the page and the query are read decoded", () => {
  assert.deepEqual(parseRoute("#/agents/p4821-1a2b3c4d/Alex/messages"), { page: "agents", path: ["p4821-1a2b3c4d", "Alex", "messages"], query: {} });
  assert.deepEqual(parseRoute("#/build?settlement=s%201&plan=p2"), { page: "build", path: [], query: { settlement: "s 1", plan: "p2" } });
  assert.deepEqual(parseRoute("#/agents/a%2Fb/c%20d"), { page: "agents", path: ["a/b", "c d"], query: {} });
  assert.deepEqual(parseRoute("#/agents/100%/x"), { page: "agents", path: ["100%", "x"], query: {} }, "a lone % stays as it is written");
});

test("the addresses of before ui1 open the same views", () => {
  assert.deepEqual(parseRoute("#agents"), { page: "agents", path: [], query: {} });
  assert.deepEqual(parseRoute("#usage"), { page: "usage", path: [], query: {} });
  assert.deepEqual(parseRoute("#runs"), { page: "runs", path: [], query: {} });
  assert.deepEqual(parseRoute("#planner"), { page: "build", path: [], query: {} });
});

test("the planner's own hash of before ui1 is the build page with its selection", () => {
  assert.deepEqual(parseRoute("#settlement=abc&plan=def"), { page: "build", path: [], query: { settlement: "abc", plan: "def" } });
  assert.deepEqual(parseRoute("#settlement=abc"), { page: "build", path: [], query: { settlement: "abc" } });
});

test("a route is written as a hash that reads back as the same route", () => {
  assert.equal(formatRoute({ page: "agents" }), "#/agents");
  assert.equal(formatRoute({ page: "build", query: { settlement: "s1", plan: "p2" } }), "#/build?settlement=s1&plan=p2");
  assert.equal(formatRoute({ page: "agents", path: ["p1-ab", "Alex", "calls"] }), "#/agents/p1-ab/Alex/calls");
  const routes: Route[] = [
    { page: "agents", path: ["a/b", "c d", "100%"], query: {} },
    { page: "build", path: [], query: { settlement: "s 1&x", plan: "p=2" } },
    { page: "kit", path: [], query: {} }
  ];
  for (const route of routes) assert.deepEqual(parseRoute(formatRoute(route)), route);
});

test("two routes are the same when their address is", () => {
  assert.ok(sameRoute({ page: "agents" }, { page: "agents", path: [], query: {} }));
  assert.ok(!sameRoute({ page: "agents", path: ["p1"] }, { page: "agents" }));
  assert.ok(!sameRoute({ page: "build", query: { plan: "a" } }, { page: "build", query: { plan: "b" } }));
});

test("the agents' address names a process, an agent and a tab, each only with the one before it", () => {
  assert.deepEqual(agentsRoute([]), { process: null, agent: null, tab: null });
  assert.deepEqual(agentsRoute(["p1-ab"]), { process: "p1-ab", agent: null, tab: null });
  assert.deepEqual(agentsRoute(["p1-ab", "Alex", "messages"]), { process: "p1-ab", agent: "Alex", tab: "messages" });
  assert.deepEqual(agentsPath(null, "Alex", "calls"), [], "the overview has no agent of its own");
  assert.deepEqual(agentsPath("p1-ab", null, "calls"), ["p1-ab"]);
  assert.deepEqual(agentsPath("p1-ab", "Alex", "messages"), ["p1-ab", "Alex", "messages"]);
  assert.deepEqual(agentsRoute(agentsPath("p1-ab", "Alex", "replay")), { process: "p1-ab", agent: "Alex", tab: "replay" });
});
