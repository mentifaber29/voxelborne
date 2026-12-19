// site3 (docs/phases/site3.md), the owner's word of 2026-12-10: "yes, lock own builds too". An agent's own build
// (build_structure) closes its box from the build's start, as a settlement's building does from its package's (w17): the
// registry (src/body/keepClear.ts) holds its ground and its box, marked as the agent's own; a design that is not built closes
// nothing; a build of before restored from the world's file keeps its box beside its ground.
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { guardedAt, guardedSite, keepClearFrom, keptBy, keptSites, restoreKeepClear, type KeptSite } from "../body/keepClear";
import { BuildTools, type BuildBody } from "./agentTools";
import { blockDataFor } from "./blockData";
import type { Designer } from "./design";
import { StructureLibrary } from "./library";

const data = blockDataFor();
const library = StructureLibrary.standard(data, path.join(os.tmpdir(), "no-structures-here"));

function tools(designer?: Designer): BuildTools {
  const at = { x: 10.5, y: 64, z: -3.5 };
  const bot = { username: "Dieter", entity: { position: { ...at, floored: () => ({ x: 10, y: 64, z: -4 }) }, yaw: 0 }, blockAt: () => null, inventory: { items: () => [] } } as unknown as Bot;
  const body: BuildBody = { bot, context: () => { throw new Error("no body in a unit test"); }, settled: async () => undefined, busy: false };
  return new BuildTools({ body, data, library, ...(designer ? { designer } : {}) });
}

afterEach(() => {
  for (const { owner } of keptSites()) keepClearFrom(owner, []);
});

test("site3: build_structure closes the build's box from its start, marked as an agent's own; its ground is kept as before", async () => {
  const t = tools();
  assert.match(await t.execute("build_structure", { structure: "hut", x: 100, y: 64, z: 100 }), /^Started building hut/);
  const sites = keptBy("build:Dieter");
  const box = sites.find((s) => s.guard);
  const ground = sites.find((s) => !s.guard);
  assert.ok(box && ground);
  assert.equal(box.own, true);
  assert.deepEqual(box.min, { x: 100, z: 100 });
  assert.equal(box.guard!.minY, 64);
  assert.deepEqual([ground.min, ground.max], [box.min, box.max]);
  // Inside the box: closed; beside it and above its roof: not.
  assert.equal(guardedAt({ x: box.min.x, y: 64, z: box.min.z }), "hut");
  assert.equal(guardedSite({ x: box.max.x, y: box.guard!.maxY, z: box.max.z })?.own, true);
  assert.equal(guardedAt({ x: box.max.x + 1, y: 64, z: box.min.z }), null);
  assert.equal(guardedAt({ x: box.min.x, y: box.guard!.maxY + 1, z: box.min.z }), null);
  await t.execute("wait_build", { seconds: 10 });
});

test("site3: a design that is not built closes nothing (only its ground is kept)", async () => {
  const designer = { design: () => new Promise<never>(() => undefined) } as unknown as Designer;
  const t = tools(designer);
  assert.match(await t.execute("design_structure", { description: "a hut", x: 200, y: 64, z: 200, width: 5, depth: 5, height: 4 }), /^Asked the build pipeline/);
  assert.deepEqual(keptBy("build:Dieter").map((s) => [s.guard ?? null, s.own ?? null]), [[null, null]]);
  assert.equal(guardedAt({ x: 201, y: 65, z: 201 }), null);
});

test("site3: a build of before, restored with its ground and its box, keeps both beside a new build", async () => {
  const ground: KeptSite = { name: "design-2", min: { x: 122, z: 20 }, max: { x: 136, z: 34 }, stands: true };
  const box: KeptSite = { name: "design-2", min: { x: 122, z: 20 }, max: { x: 136, z: 34 }, guard: { minY: 64, maxY: 73 }, own: true };
  restoreKeepClear([{ owner: "build:Dieter", sites: [ground, box] }]);
  const t = tools();
  await t.execute("build_structure", { structure: "hut", x: 300, y: 64, z: 300 });
  const sites = keptBy("build:Dieter");
  assert.equal(sites.filter((s) => s.name === "design-2").length, 2);
  assert.equal(sites.filter((s) => s.name === "hut").length, 2);
  assert.equal(guardedAt({ x: 130, y: 66, z: 25 }), "design-2");
  await t.execute("wait_build", { seconds: 10 });
});
