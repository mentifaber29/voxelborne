// Round w3: the agent's build tools without a server: their schemas, what they refuse, and where
// "right in front of you" is. The builds themselves: src/build/agentTools.itest.ts.
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { BuildTools, buildTaskTools, buildToolsSetting, designerFromEnv, inFront, type BuildBody } from "./agentTools";
import { Designer } from "./design";
import { InferenceClient } from "./inference";
import { blockDataFor } from "./blockData";
import { StructureLibrary } from "./library";

const data = blockDataFor();
const library = StructureLibrary.standard(data, path.join(os.tmpdir(), "no-structures-here"));

function fakeBot(yaw: number, at = { x: 10.5, y: 64, z: -3.5 }): Bot {
  return { entity: { position: { ...at, floored: () => ({ x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) }) }, yaw }, blockAt: () => null, inventory: { items: () => [] } } as unknown as Bot;
}

function tools(yaw = 0): BuildTools {
  const body: BuildBody = { bot: fakeBot(yaw), context: () => { throw new Error("no body in a unit test"); }, settled: async () => undefined, busy: false };
  return new BuildTools({ body, data, library });
}

test("the tools' schemas are strict (every property required, null for none) and the library is in the description", () => {
  for (const tool of tools().tools) {
    const p = tool.parameters as { properties: Record<string, unknown>; required: string[]; additionalProperties: boolean };
    assert.deepEqual([...p.required].sort(), Object.keys(p.properties).sort(), tool.name);
    assert.equal(p.additionalProperties, false, tool.name);
  }
  const build = tools().tools.find((t) => t.name === "build_structure")!;
  assert.match(build.description, /hut: 5 east by 5 south, 4 high/);
  assert.match(build.description, /tower: /);
});

test("refused: a structure not in the library, half a position, a position that is no block", async () => {
  const t = tools();
  assert.match(await t.execute("build_structure", { structure: "castle", x: null, y: null, z: null }), /^Error: no structure "castle".*\nhut: /s);
  assert.match(await t.execute("build_structure", { structure: "hut", x: 1, y: null, z: 3 }), /^Error: give x, y and z/);
  assert.match(await t.execute("build_structure", { structure: "hut", x: 1.5, y: 64, z: 3 }), /^Error: x, y and z are whole numbers/);
  assert.equal(await t.execute("build_status", {}), "No build was started.");
  assert.equal(await t.execute("build_stop", { reason: null }), "No build was started.");
  assert.equal(t.pending(), null);
  assert.equal(t.context(), "");
  assert.equal(t.holdFinish(), null);
});

test("right in front of you: the near edge two ahead, centred on the bot, whichever way it looks", () => {
  const size = { x: 5, y: 4, z: 3 };
  const at = { x: 10.5, y: 64, z: -3.5 };
  // mineflayer's yaw: 0 looks north (-z), pi/2 west (-x), pi south, 3pi/2 east.
  // The feet are at z -4: north, the box ends at z -6 (two ahead) and starts at -8.
  assert.deepEqual(inFront(fakeBot(0, at), size), { x: 8, y: 64, z: -8 });
  assert.deepEqual(inFront(fakeBot(Math.PI, at), size), { x: 8, y: 64, z: -4 + 2 });
  assert.deepEqual(inFront(fakeBot(Math.PI / 2, at), size), { x: 10 - 2 - 4, y: 64, z: -5 });
  assert.deepEqual(inFront(fakeBot((3 * Math.PI) / 2, at), size), { x: 12, y: 64, z: -5 });
});

test("the loop's task tools: offered for a task about a building, one set for all tasks, BRAIN_BUILD on and off", () => {
  const body: BuildBody = { bot: fakeBot(0), context: () => { throw new Error("no body in a unit test"); }, settled: async () => undefined, busy: false };
  const auto = buildTaskTools(body, { data, library, setting: "auto" });
  const first = auto({ goal: "Build the structure \"hut\" from the build library at x=1, y=64, z=2." });
  assert.ok(first, "a building task gets them");
  assert.equal(auto({ goal: "Build a hut by the river." }), first, "the same set for another building task");
  assert.equal(auto({ goal: "Mine 10 iron ore." }), null, "a mining task does not");
  // The merge of the Windows rounds: a building or a settlement, not the small things a survival run builds.
  const fresh = buildTaskTools(body, { data, library, setting: "auto" });
  for (const goal of ["Build and light a Nether portal", "Build a protected blaze cage at the spawner", "Build a low shelter and kill endermen one at a time", "Build a beacon.", "Prepare enough building blocks for a safe blaze cage"]) assert.equal(fresh({ goal }), null, goal);
  assert.ok(fresh({ goal: "Build a small oak house by the lake." }), "a house gets them");
  assert.equal(buildTaskTools(body, { data, library, setting: "on" })({ goal: "Mine 10 iron ore." })?.tools.length, 6, "the five build tools (site5: build_take_down) and use_chests_at");
  assert.equal(buildTaskTools(body, { data, library, setting: "off" })({ goal: "Build a hut." }), null);
  assert.equal(buildToolsSetting({ BRAIN_BUILD: "" }), "auto");
  assert.throws(() => buildToolsSetting({ BRAIN_BUILD: "sometimes" }), /BRAIN_BUILD must be on, off or auto/);
});

test("designs: the tool only with a pipeline; sizes and places refused before anything is sent", async () => {
  const body: BuildBody = { bot: fakeBot(Math.PI), context: () => { throw new Error("no body in a unit test"); }, settled: async () => undefined, busy: false };
  assert.equal(new BuildTools({ body, data, library }).tools.some((t) => t.name === "design_structure"), false);
  assert.match(await new BuildTools({ body, data, library }).execute("design_structure", { description: "a hut", x: null, y: null, z: null, width: 5, depth: 5, height: 4 }), /^Error: no build pipeline is set up/);
  const designer = new Designer({ client: new InferenceClient({ baseUrl: "http://127.0.0.1:9" }), data, world: () => null });
  const t = new BuildTools({ body, data, library, designer });
  assert.equal(t.tools[0].name, "design_structure");
  assert.match(await t.execute("design_structure", { description: "a hut", x: null, y: null, z: null, width: 30, depth: 5, height: 4 }), /^Error: the width is 30: 24 at most/);
  assert.match(await t.execute("design_structure", { description: "a hut", x: null, y: null, z: null, width: 5, depth: 2, height: 4 }), /^Error: the depth is 2: 3 at least/);
  assert.match(await t.execute("design_structure", { description: "  ", x: null, y: null, z: null, width: 5, depth: 5, height: 4 }), /^Error: say what to build/);
  assert.match(await t.execute("design_structure", { description: "a hut", x: 1, y: null, z: 2, width: 5, depth: 5, height: 4 }), /^Error: give x, y and z/);
  assert.equal(designerFromEnv(fakeBot(0), data, {}), null, "no PIPELINE_V1_URL, no designer");
  assert.ok(designerFromEnv(fakeBot(0), data, { PIPELINE_V1_URL: "http://127.0.0.1:8796" }));
});

test("a build whose body gives no context ends as failed, not running for ever, and onEnded hears of it (w5)", async () => {
  const body: BuildBody = { bot: fakeBot(0), context: () => { throw new Error("no body in a unit test"); }, settled: async () => undefined, busy: false };
  const ended: Array<[string, string | null]> = [];
  const t = new BuildTools({ body, data, library, onEnded: (e) => ended.push([e.name, e.error]) });
  await t.execute("build_structure", { structure: "hut", x: 0, y: 64, z: 0 });
  const status = await t.execute("wait_build", { seconds: 10 });
  assert.equal(t.running, false);
  assert.match(status, /hut at \(0, 64, 0\): it failed after \d+ s: no body in a unit test/);
  assert.deepEqual(ended, [["hut", "no body in a unit test"]]);
});

test("chat5: wait_build can be woken: it returns at once with the reason and the status, and what it waited for goes on", async () => {
  const body: BuildBody = { bot: fakeBot(Math.PI), context: () => { throw new Error("no body in a unit test"); }, settled: async () => undefined, busy: false };
  // A design that never comes: what wait_build waits for.
  const designer = { design: () => new Promise<never>(() => undefined) } as unknown as Designer;
  const t = new BuildTools({ body, data, library, designer });
  assert.equal(t.wake("nobody waits"), false);
  assert.match(await t.execute("design_structure", { description: "a hut", x: 0, y: 64, z: 0, width: 5, depth: 5, height: 4 }), /^Asked the build pipeline/);
  const startedAt = Date.now();
  const waiting = t.execute("wait_build", { seconds: 600 });
  setTimeout(() => assert.equal(t.wake('Ada spoke: "come here"'), true), 30);
  const status = await waiting;
  assert.ok(Date.now() - startedAt < 5000);
  assert.match(status, /^The wait ended early: Ada spoke: "come here"\. What you waited for goes on by itself\.\n/);
  assert.match(status, /a hut/);
  assert.equal(t.wake("the wait is over"), false);
});
