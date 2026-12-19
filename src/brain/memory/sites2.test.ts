// site2 (docs/phases/site2.md), the owner's word of 2026-12-10: buildings are closed to the agents' programs, and a process
// started anew has to know them too. The ground kept clear (src/body/keepClear.ts) is written into the world's sites.json and put
// back when a process enters the world (sitesFile.ts): a building's box closed again after a restart, the file's owners written
// one by one (two processes of one world, a list that only came again, an empty list), a relayed change stored, the put-back not
// stored again, a held lock tried again, a damaged file and damaged entries, and an agent's builds of before kept beside a new one.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { guardedAt, keepClear, keepClearFrom, keptBy, keptSites, restoreKeepClear, storeKeepClear, type KeptSite } from "../../body/keepClear";
import { BuildTools, type BuildBody } from "../../build/agentTools";
import { blockDataFor } from "../../build/blockData";
import type { Designer } from "../../build/design";
import { StructureLibrary } from "../../build/library";
import { setLockWaitMs } from "./files";
import { SITES_FILE, SitesKeeper, describeKeptWorld, keepSitesOfWorld, readSitesFile, sitesFileOf } from "./sitesFile";

const WORLD = "world-b5b04c3088a82c4b";
// The beach village's two houses as their packages built them (plan_4b076b7da2090028, 2026-12-08).
const GABLE: KeptSite = { name: "gable-house", min: { x: 145, z: 42 }, max: { x: 152, z: 48 }, guard: { minY: 62, maxY: 68 } };
const HIP: KeptSite = { name: "hip-roof-house", min: { x: 137, z: 53 }, max: { x: 147, z: 61 }, guard: { minY: 62, maxY: 69 } };
const PLAN = "plan_4b076b7da2090028";

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "sites2-"));
}

function ticking(): () => Date {
  let t = Date.parse("2026-12-10T20:00:00Z");
  return () => new Date((t += 1000));
}

afterEach(() => {
  storeKeepClear(null);
  for (const { owner } of keptSites()) keepClearFrom(owner, []);
  setLockWaitMs(5000);
});

test("site2: a building's box named in one process is closed again in the next one, from the world's sites.json", () => {
  const root = tempRoot();
  const first = keepSitesOfWorld(root, WORLD);
  assert.match(describeKeptWorld(first), /none stored for this world yet/);
  keepClear(PLAN, [GABLE, HIP]);
  first.close();
  assert.deepEqual(Object.keys(readSitesFile(sitesFileOf(root, WORLD)).owners), [PLAN]);
  assert.equal(path.basename(sitesFileOf(root, WORLD)), SITES_FILE);

  // The process ends: its registry is gone with it.
  keepClearFrom(PLAN, []);
  assert.equal(guardedAt({ x: 146, y: 64, z: 44 }), null);

  const second = keepSitesOfWorld(root, WORLD);
  assert.equal(second.owners, 1);
  assert.equal(second.sites, 2);
  assert.match(describeKeptWorld(second), /2 sites \(1 settlement or agents' builds\) back from /);
  // The gable house's oak logs (146, 64, 44) and the hip-roof house's: closed to mc.collect and mc.mine again.
  assert.equal(guardedAt({ x: 146, y: 64, z: 44 }), "gable-house");
  assert.equal(guardedAt({ x: 140, y: 66, z: 55 }), "hip-roof-house");
  assert.equal(guardedAt({ x: 160, y: 64, z: 70 }), null);
  second.close();
});

test("site2: each owner is written alone; a list named again as it was is not written; an empty list takes the owner out", () => {
  const root = tempRoot();
  const file = sitesFileOf(root, WORLD);
  const now = ticking();
  const a = new SitesKeeper(file, now);
  const b = new SitesKeeper(file, now);
  a.note(PLAN, [GABLE]);
  // A town's other site manager, a process of its own in the same world.
  b.note("plan_other", [HIP]);
  let doc = readSitesFile(file);
  assert.deepEqual(Object.keys(doc.owners).sort(), [PLAN, "plan_other"]);
  const at = doc.owners[PLAN].at;
  // The settlement's poll names its sites again every ten seconds: the file stays as it is.
  a.note(PLAN, [GABLE]);
  assert.equal(readSitesFile(file).owners[PLAN].at, at);
  a.note(PLAN, [GABLE, HIP]);
  doc = readSitesFile(file);
  assert.equal(doc.owners[PLAN].sites.length, 2);
  assert.notEqual(doc.owners[PLAN].at, at);
  a.note(PLAN, []);
  assert.deepEqual(Object.keys(readSitesFile(file).owners), ["plan_other"]);
});

test("site2: a change a worker relays is stored by the process that entered the world; what it puts back is not stored again", () => {
  const root = tempRoot();
  const file = sitesFileOf(root, WORLD);
  const told: string[] = [];
  const kept = keepSitesOfWorld(root, WORLD);
  storeKeepClear((owner, list) => {
    told.push(`${owner}:${list.length}`);
    kept.keeper.note(owner, list);
  });
  keepClearFrom("build:Sara", [{ name: "hut", min: { x: 0, z: 0 }, max: { x: 4, z: 4 }, stands: true }]);
  restoreKeepClear([{ owner: "build:Leo", sites: [{ name: "tower", min: { x: 9, z: 9 }, max: { x: 11, z: 11 } }] }]);
  assert.deepEqual(told, ["build:Sara:1"]);
  assert.deepEqual(Object.keys(readSitesFile(file).owners), ["build:Sara"]);
  assert.equal(keptBy("build:Leo").length, 1);
  kept.close();
});

test("site2: a write that finds the file's lock held is tried again, and the registry holds the change meanwhile", async () => {
  const root = tempRoot();
  const file = sitesFileOf(root, WORLD);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Held by a live process of this machine (this one): not taken for a dead one's.
  fs.writeFileSync(`${file}.lock`, `${process.pid} ${os.hostname()}`);
  setLockWaitMs(0);
  const keeper = new SitesKeeper(file, ticking(), 20);
  keeper.note(PLAN, [GABLE]);
  assert.equal(fs.existsSync(file), false);
  fs.rmSync(`${file}.lock`);
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.deepEqual(readSitesFile(file).owners[PLAN]?.sites, [GABLE]);
  assert.equal(keeper.flush(), true);
  keeper.stop();
});

test("site2: damaged entries are left out, unknown fields dropped, and a damaged file is kept aside", () => {
  const root = tempRoot();
  const file = sitesFileOf(root, WORLD);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    JSON.stringify({
      owners: {
        [PLAN]: { at: "x", sites: [GABLE, { name: "half", min: { x: 1 } }, { name: "box", min: { x: 0, z: 0 }, max: { x: 1, z: 1 }, guard: { minY: "low" } }, { ...HIP, colour: "red" }] },
        empty: { sites: [] },
        none: 7
      }
    })
  );
  const doc = readSitesFile(file);
  assert.deepEqual(Object.keys(doc.owners), [PLAN]);
  assert.deepEqual(doc.owners[PLAN].sites, [GABLE, HIP]);
  fs.writeFileSync(file, "{ not json");
  assert.deepEqual(readSitesFile(file).owners, {});
  assert.equal(fs.existsSync(file), false);
  assert.equal(fs.readdirSync(path.dirname(file)).filter((n) => n.startsWith(`${SITES_FILE}.damaged-`)).length, 1);
});

test("site2: an agent's own builds of before stay beside its new design (the owner's list is named whole)", async () => {
  const root = tempRoot();
  fs.mkdirSync(path.dirname(sitesFileOf(root, WORLD)), { recursive: true });
  // The beach house of 2026-12-08 (design-2 at (122, 64, 20), 15 by 15), built in a process of before.
  const beachHouse: KeptSite = { name: "design-2", min: { x: 122, z: 20 }, max: { x: 136, z: 34 }, stands: true };
  fs.writeFileSync(sitesFileOf(root, WORLD), JSON.stringify({ owners: { "build:Dieter": { at: "2026-12-08T04:00:00Z", sites: [beachHouse] } } }));
  const kept = keepSitesOfWorld(root, WORLD);
  const at = { x: 10.5, y: 64, z: -3.5 };
  const bot = { username: "Dieter", entity: { position: { ...at, floored: () => ({ x: 10, y: 64, z: -4 }) }, yaw: 0 }, blockAt: () => null, inventory: { items: () => [] } } as unknown as Bot;
  const body: BuildBody = { bot, context: () => { throw new Error("no body in a unit test"); }, settled: async () => undefined, busy: false };
  const data = blockDataFor();
  const designer = { design: () => new Promise<never>(() => undefined) } as unknown as Designer;
  const tools = new BuildTools({ body, data, library: StructureLibrary.standard(data, path.join(os.tmpdir(), "no-structures-here")), designer });
  assert.match(await tools.execute("design_structure", { description: "a hut", x: 200, y: 64, z: 200, width: 5, depth: 5, height: 4 }), /^Asked the build pipeline/);
  const names = keptBy("build:Dieter").map((s) => s.name);
  assert.equal(names.length, 2);
  assert.equal(names[0], "design-2");
  assert.match(names[1], /the design for "a hut"/);
  assert.deepEqual(readSitesFile(kept.file).owners["build:Dieter"].sites.map((s) => s.name), names);
  kept.close();
});
