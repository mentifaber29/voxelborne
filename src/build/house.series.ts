// Round w2: the pipeline's small house (src/build/fixtures/house-draft.schem, an LLM draft of
// 32x32x32 on a hill, 869 blocks of house) built by the body in survival, measured. The hill is the
// ground the house stands on: the harness sets it by command, as the world would have it; the bot
// builds the house with the materials of its bill, the standard kit, helper blocks and an axe to put
// a wrong block right, with its reflexes on and the hands' trace in runs/. Not a server test (it
// takes long): run it on one server of the pool with
//   npx tsx --test src/build/house.series.ts
// It prints one line "HOUSESERIES {...}" with the numbers.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { worldOf } from "../body/buildHands";
import { diffStructure } from "./diff";
import { describeBuild } from "./execute";
import { materialBill } from "./materials";
import { readSchematic } from "./schematic";
import { KIT, assertDown, data, helpersLeft, runBuild } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

const GROUND = new Set(["dirt", "grass_block"]);
let site: Site;

before(async () => {
  site = await openSite("HouseTestBot");
});

after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});

test("the pipeline's small house, built by the body", { timeout: 3 * 60 * 60_000 }, async () => {
  const house = readSchematic(fs.readFileSync(path.join(__dirname, "fixtures", "house-draft.schem")));
  const origin = site.at(-16, 0, -16);
  // Off the box before the ground comes, so the bot is not set into the hill.
  await site.cmd(`execute in minecraft:overworld run tp {bot} ${site.at(20, 0, 20).x + 0.5} ${site.origin.y} ${site.at(20, 0, 20).z + 0.5}`);
  const pasted = await site.paste(house, origin, (s) => GROUND.has(s.name));
  await new Promise((r) => setTimeout(r, 2000));

  const before = diffStructure(house, origin, worldOf(site.bot), data);
  console.log(`to do at the start: ${JSON.stringify(before.counts)}, ${before.matching} cells as wanted`);
  const wanted = before.cells.filter((c) => c.action === "place" || c.action === "replace");
  const bill = materialBill(wanted.map((c) => c.target), data);
  // Dirt for the columns, and a helper under each stair of its roof of stairs, which all stand
  // until the pass is done (w2: 64, then 128 ran out).
  const items: Record<string, number> = { ...KIT, dirt: 256, diamond_axe: 1 };
  for (const [item, n] of Object.entries(bill.items)) items[item] = (items[item] ?? 0) + n + 8;
  await site.give(items);

  const started = Date.now();
  let last = 0;
  let lastPass = 0;
  const run = await runBuild(site, house, origin, {
    timeoutMs: 170 * 60_000,
    onProgress: (p) => {
      if (p.pass === lastPass && Date.now() - last < 60_000) return;
      if (p.pass !== lastPass) console.log(`pass ${p.pass}: ${p.steps} steps; to do now ${JSON.stringify(diffStructure(house, origin, worldOf(site.bot), data).counts)}`);
      lastPass = p.pass;
      last = Date.now();
      console.log(`[${Math.round((Date.now() - started) / 1000)} s] pass ${p.pass}, step ${p.step} of ${p.steps}: ${p.kind} at (${p.pos.x - origin.x}, ${p.pos.y - origin.y}, ${p.pos.z - origin.z})`);
    }
  });
  const report = run.report;
  // Helpers left: dirt where the house wants none, or water.
  const left = helpersLeft(site, house, origin);
  const after = diffStructure(house, origin, worldOf(site.bot), data);
  const clicks = run.events.filter((e) => e.type === "click");
  const line = {
    seconds: Math.round(report.seconds),
    wanted: wanted.length,
    groundPasted: pasted,
    placed: report.placed,
    retried: report.retried,
    passes: report.passes,
    helpers: report.helpers.placed,
    helpersLeft: left.length,
    climbs: run.events.filter((e) => e.type === "climb").length,
    mounts: run.events.filter((e) => e.type === "mount").length,
    clicksOff: clicks.filter((c) => Number(c.lookAngle) > 2 || Number(c.distance) > 4.5).length,
    lowestHealth: run.lowestHealth,
    died: run.died,
    remaining: after.counts,
    matching: after.matching,
    failures: report.failures.length,
    firstFailures: report.failures.slice(0, 5).map((f) => `${f.kind} (${f.pos.x - origin.x},${f.pos.y - origin.y},${f.pos.z - origin.z}): ${f.why}`),
    trace: run.trace
  };
  console.log(describeBuild(report));
  console.log(`HOUSESERIES ${JSON.stringify(line)}`);
  assert.deepEqual(left, [], "no helper left");
  assert.deepEqual(after.counts, { place: 0, replace: 0, dig: 0, drain: 0, adjust: 0 }, describeBuild(report));
  assertDown(site, house, origin);
});
