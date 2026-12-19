// sw2 (the owner's word of 2026-12-08): the agent's place is the box. AGENT_RUNTIME is docker unless it was set to
// node by hand; `npm run agent` on the PC is refused with docker, with the way into the box named; inside a
// container the setting is not asked. `npm run up` says in red when Docker does not answer and starts nothing.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { COMPOSE_FILE, DEFAULT_OUT_PORTS, DEFAULT_WORLD_API_PORT, REPO_ROOT, portsOfReadyFile } from "../container/box";
import { boxRules } from "../container/portForward";
import { IN_BOX_ENV, RUNTIME_ENV, agentRuntime, dockerMissing, inContainer, nodeRefusal } from "./runtime";

const noFile = (): boolean => false;

test("the switch: docker unless node is set by hand; anything else stops the start", () => {
  assert.equal(agentRuntime({}), "docker");
  assert.equal(agentRuntime({ [RUNTIME_ENV]: "  " }), "docker");
  assert.equal(agentRuntime({ [RUNTIME_ENV]: "docker" }), "docker");
  assert.equal(agentRuntime({ [RUNTIME_ENV]: " Node " }), "node");
  assert.throws(() => agentRuntime({ [RUNTIME_ENV]: "host" }), /AGENT_RUNTIME must be docker or node, got "host"/);
});

test("npm run agent on the PC: refused with docker, with both ways named; allowed with node; in a container never asked", () => {
  const refusal = nodeRefusal({}, noFile);
  assert.ok(refusal);
  assert.match(refusal, /not started on this PC/);
  assert.match(refusal, /npm run up/);
  assert.match(refusal, /npm run box -- npm run agent/);
  assert.match(refusal, /set AGENT_RUNTIME=node in \.env/);
  assert.equal(nodeRefusal({ [RUNTIME_ENV]: "node" }, noFile), null);
  // The box (compose.agent.yaml sets the mark), and any other container (Docker's own file).
  assert.equal(nodeRefusal({ [IN_BOX_ENV]: "1" }, noFile), null);
  assert.equal(nodeRefusal({}, (file) => file === "/.dockerenv"), null);
  assert.equal(inContainer({ [IN_BOX_ENV]: "0" }, noFile), false);
  // A wrong value is said, not taken for docker.
  assert.throws(() => nodeRefusal({ [RUNTIME_ENV]: "yes" }, noFile), /must be docker or node/);
});

test("Docker missing: the red text says nothing was started on the PC instead, and how node is set", () => {
  const text = dockerMissing("Cannot connect to the Docker daemon");
  assert.match(text, /Docker does not answer \(Cannot connect to the Docker daemon\)/);
  assert.match(text, /Nothing was started on this PC instead/);
  assert.match(text, /set AGENT_RUNTIME=node in \.env/);
});

test("the box's files: every container has the box's mark; the planner's and the design service's ports go out, the world API's comes in and is published on the PC's own address", () => {
  const compose = fs.readFileSync(path.join(REPO_ROOT, COMPOSE_FILE), "utf8");
  assert.match(compose, /^  AGENT_IN_BOX: "1"$/m);
  assert.ok(compose.includes(`BOX_OUT_PORTS: \${BOX_OUT_PORTS:-${DEFAULT_OUT_PORTS}}`));
  assert.ok(compose.includes(`BOX_IN_PORTS: \${BOX_CONTROL_PORT:-8770} \${BOX_WORLD_API_PORT:-${DEFAULT_WORLD_API_PORT}}`));
  assert.ok(compose.includes(`- 127.0.0.1:\${BOX_WORLD_API_PORT:-${DEFAULT_WORLD_API_PORT}}:\${BOX_WORLD_API_PORT:-${DEFAULT_WORLD_API_PORT}}`));
  // The forwarder with compose's defaults: 8766 and 8768 to the PC, 8770 and 18770 into the box.
  const rules = boxRules({ BOX_OUT_PORTS: DEFAULT_OUT_PORTS, BOX_IN_PORTS: `8770 ${DEFAULT_WORLD_API_PORT}` }, ["172.20.0.2"]);
  const out = rules.filter((r) => r.listenHost === "127.0.0.1").map((r) => r.listenPort);
  assert.ok(out.includes(8766) && out.includes(8768));
  assert.deepEqual(rules.filter((r) => r.listenHost === "172.20.0.2").map((r) => [r.listenPort, r.targetHost, r.targetPort]), [[8770, "127.0.0.1", 8770], [18770, "127.0.0.1", 18770]]);
});

test("a running box's ports are read from what its forwarder wrote down; a box of before names none that come in", () => {
  assert.deepEqual(portsOfReadyFile("2026-12-08T10:00:00.000Z\nout 25565 25575 8768 8766\nin 8770 18770\n"), { out: [25565, 25575, 8768, 8766], in: [8770, 18770] });
  assert.deepEqual(portsOfReadyFile("2026-12-04T15:00:00.000Z\nout 25565 8768\n"), { out: [25565, 8768], in: [] });
  assert.deepEqual(portsOfReadyFile(null), { out: [], in: [] });
});
