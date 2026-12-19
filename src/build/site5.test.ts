// site5 (docs/phases/site5.md), the owner's word of 2026-12-10: an agent's own building, begun or finished, can be taken down
// (build_take_down): by the plan its build kept (ownPlans.ts, on disk beside the world's sites.json), as a build of air where
// it set blocks; its ground and box freed once nothing of it stands. A building of before its plan was kept is freed at once.
// A planner's work package is no building of the agent's own (site3 had given every package a box of its own too).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { guardedAt, keepClearFrom, keptBy, keptSites, restoreKeepClear } from "../body/keepClear";
import { BuildTools, takeDownStructure, type BuildBody } from "./agentTools";
import { blockDataFor } from "./blockData";
import { blockState, isUnseen } from "./blockState";
import { StructureLibrary } from "./library";
import { dropPlan, keepPlansIn, plansOf, savePlan } from "./ownPlans";
import { stateAt, structureFrom } from "./schematic";

const data = blockDataFor();

/** Tools of a bot "Dieter" whose world is `world` (null: not held), and the library they build from. */
function tools(world: (p: { x: number; y: number; z: number }) => string | null = () => null): { t: BuildTools; library: StructureLibrary } {
  const library = StructureLibrary.standard(data, path.join(os.tmpdir(), "no-structures-here"));
  const at = { x: 10.5, y: 64, z: -3.5 };
  const blockAt = (p: { x: number; y: number; z: number }): unknown => {
    const name = world(p);
    return name === null ? null : { name, getProperties: () => ({}) };
  };
  const bot = { username: "Dieter", entity: { position: { ...at, floored: () => ({ x: 10, y: 64, z: -4 }) }, yaw: 0 }, blockAt, inventory: { items: () => [], slots: [] } } as unknown as Bot;
  const body: BuildBody = { bot, context: () => { throw new Error("no body in a unit test"); }, settled: async () => undefined, busy: false };
  return { t: new BuildTools({ body, data, library, supply: false }), library };
}

afterEach(() => {
  for (const { owner } of keptSites()) keepClearFrom(owner, []);
  keepPlansIn(null);
});

test("site5: a take-down is air where the build set a block, its ground and water and air left as they are", () => {
  const built = structureFrom({ x: 3, y: 2, z: 1 }, data.dataVersion, (x, y) => (y === 0 ? [blockState("dirt"), blockState("oak_planks"), blockState("water")][x]! : [blockState("air"), blockState("glass"), blockState("oak_stairs", { facing: "north" })][x]!));
  const down = takeDownStructure(built);
  assert.ok(isUnseen(stateAt(down, 0, 0, 0)), "the dirt stays");
  assert.equal(stateAt(down, 1, 0, 0).name.replace(/^minecraft:/, ""), "air", "the planks go");
  assert.ok(isUnseen(stateAt(down, 2, 0, 0)), "the water stays");
  assert.ok(isUnseen(stateAt(down, 0, 1, 0)), "air is left as it is");
  assert.equal(stateAt(down, 1, 1, 0).name.replace(/^minecraft:/, ""), "air");
  assert.equal(stateAt(down, 2, 1, 0).name.replace(/^minecraft:/, ""), "air");
});

test("site5: a build's plan is kept on disk by owner and place, read back by a process started anew, dropped when it is down", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "site5-plans-"));
  const structure = structureFrom({ x: 2, y: 2, z: 2 }, data.dataVersion, () => blockState("oak_planks"));
  keepPlansIn(dir);
  savePlan("build:Dieter", { name: "design-3", origin: { x: 5, y: 64, z: -7 }, structure });
  assert.deepEqual(fs.readdirSync(path.join(dir, "build_Dieter")), ["design-3@5_64_-7.schem"]);
  keepPlansIn(dir);
  const [plan] = plansOf("build:Dieter");
  assert.equal(plan?.name, "design-3");
  assert.deepEqual(plan?.origin, { x: 5, y: 64, z: -7 });
  assert.equal(stateAt(plan!.structure, 1, 1, 1).name.replace(/^minecraft:/, ""), "oak_planks");
  dropPlan("build:Dieter", { x: 5, y: 64, z: -7 });
  assert.deepEqual(fs.readdirSync(path.join(dir, "build_Dieter")), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("site5: build_structure keeps the plan; build_take_down starts on it, and until it is down the box stays closed", async () => {
  const { t } = tools();
  await t.execute("build_structure", { structure: "hut", x: 100, y: 64, z: 100 });
  await t.execute("wait_build", { seconds: 10 });
  assert.deepEqual(plansOf("build:Dieter").map((p) => [p.name, p.origin]), [["hut", { x: 100, y: 64, z: 100 }]]);
  const out = await t.execute("build_take_down", { structure: "hut", x: null, y: null, z: null });
  assert.match(out, /^Started taking down hut .* at \(100, 64, 100\)/);
  assert.match(await t.execute("build_status", {}), /Taking down hut/);
  await t.execute("wait_build", { seconds: 10 });
  // No body here: the take-down fails at once, and the building stays closed.
  assert.equal(guardedAt({ x: 101, y: 65, z: 101 }), "hut");
  assert.equal(plansOf("build:Dieter").length, 1);
});

test("site5: a building of which nothing stands is freed at once: its sites and plan gone", async () => {
  const { t } = tools(() => "air");
  await t.execute("build_structure", { structure: "hut", x: 100, y: 64, z: 100 });
  await t.execute("wait_build", { seconds: 10 });
  assert.equal(keptBy("build:Dieter").length, 2);
  assert.match(await t.execute("build_take_down", { structure: "hut", x: 100, y: 64, z: 100 }), /^Nothing of hut .* stands any more/);
  assert.deepEqual(keptBy("build:Dieter"), []);
  assert.deepEqual(plansOf("build:Dieter"), []);
  assert.equal(guardedAt({ x: 101, y: 65, z: 101 }), null);
});

test("site5: a building of before its plan was kept is freed at once; a name that is none is answered with the agent's buildings", async () => {
  restoreKeepClear([{ owner: "build:Dieter", sites: [
    { name: "design-2", min: { x: 122, z: 20 }, max: { x: 136, z: 34 }, stands: true },
    { name: "design-2", min: { x: 122, z: 20 }, max: { x: 136, z: 34 }, guard: { minY: 64, maxY: 73 }, own: true }
  ] }]);
  const { t } = tools();
  assert.match(await t.execute("build_take_down", { structure: "barn", x: null, y: null, z: null }), /^Error: no building of yours named "barn"\. Yours: design-2 at \(122, 64, 20\)\./);
  assert.equal(guardedAt({ x: 130, y: 66, z: 25 }), "design-2");
  assert.match(await t.execute("build_take_down", { structure: "design-2", x: null, y: null, z: null }), /built before its plan was kept.*open again.*mc\.mine/);
  assert.equal(guardedAt({ x: 130, y: 66, z: 25 }), null);
  assert.deepEqual(keptBy("build:Dieter"), []);
});

test("site5: a planner's work package keeps no site and no plan of the agent's own (site3 gave it a box of its own)", async () => {
  const { t, library } = tools();
  const hut = library.get("hut")!;
  library.add({ name: "pkg-7", description: "the planner's work package: building of house-1", structure: hut.structure, origin: { x: 300, y: 64, z: 300 }, planned: true });
  await t.execute("build_structure", { structure: "pkg-7", x: null, y: null, z: null });
  await t.execute("wait_build", { seconds: 10 });
  assert.deepEqual(keptBy("build:Dieter"), []);
  assert.deepEqual(plansOf("build:Dieter"), []);
  assert.match(await t.execute("build_take_down", { structure: "pkg-7", x: null, y: null, z: null }), /^Error: no building of yours named "pkg-7"/);
});
