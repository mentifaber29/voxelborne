// Real settlements, kept (src/build/testing/settlementFixture.ts; the owner, 2026-11-19): every
// settlement saved under src/build/fixtures/settlements/, its ground laid on the test site as it
// was, and its work packages built one after another in the planner's order, from afar and as a
// player. No model, no planner: the drafts as a real run drew them, built the same way every time.
// Needs a running server.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { cellKey } from "./faces";
import { isUnseen } from "./blockState";
import { remoteHands } from "./remoteHands";
import { eachCell } from "./schematic";
import { data, differences, giveFor, notExact, runBuild } from "./testing/buildTest";
import { layGround, loadSettlement, savedSettlements } from "./testing/settlementFixture";
import { openSite, type Site } from "./testing/site";

let site: Site;

before(async () => {
  site = await openSite("SettlementBot");
});

after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});

beforeEach(async () => {
  await site.reset();
});

const plus = (a: Vec3Like, b: Vec3Like): Vec3Like => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const minus = (a: Vec3Like, b: Vec3Like): Vec3Like => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

describe("real settlements, kept and built again", () => {
  const names = savedSettlements();
  test("there is at least one saved settlement", () => assert.ok(names.length > 0, "src/build/fixtures/settlements/ is empty"));

  for (const name of names) {
    for (const mode of ["remote", "vanilla"] as const) {
      // As a player, run 7's cottage-two hangs a lantern in a niche one high, which no spot sees once
      // its ceiling stands (w2d): the order now puts it on its floor before the ceiling.
      test(`${name}, ${mode === "remote" ? "from afar" : "as a player"}: every package in the planner's order, each as wanted, none undone by a later one`, async () => {
        const s = loadSettlement(name);
        // The ground centred on the site, its lowest layer on the site's floor.
        const at = site.at(-Math.floor(s.ground.size.x / 2), 0, -Math.floor(s.ground.size.z / 2));
        const toSite = (p: Vec3Like): Vec3Like => plus(at, minus(p, s.plan.groundOrigin));
        const laid = await layGround((c) => site.cmd(c), s.ground, at);
        // The bot on the ground beside the settlement: the highest block of the site's centre column, and one up.
        let top = s.ground.size.y;
        while (top > 0 && site.bot.blockAt(new Vec3(site.origin.x, at.y + top - 1, site.origin.z))?.boundingBox !== "block") top--;
        await site.cmd(`execute in minecraft:overworld run tp {bot} ${site.origin.x + 0.5} ${at.y + top} ${site.origin.z + 0.5}`);
        await new Promise((resolve) => setTimeout(resolve, 1500));
        console.log(`${name}: ground laid, ${laid} blocks; ${s.packages.length} packages (${s.plan.source.description.slice(0, 80)}...)`);

        const lines: string[] = [];
        for (const [i, p] of s.packages.entries()) {
          const origin = toSite(p.origin);
          // What each package needs, and no more: the digs of the packages before it filled the
          // inventory (as a player, two foundations and a house: no room left for the doors).
          // An agent puts them in a chest; the test empties it.
          await site.cmd("clear {bot}");
          await giveFor(site, p.structure, origin, { dirt: 64 });
          await new Promise((resolve) => setTimeout(resolve, 500));
          const events: Array<Record<string, unknown>> = [];
          const hands = mode === "remote" ? remoteHands(site.body.context(AbortSignal.timeout(20 * 60_000)), { data, send: (c) => site.cmd(c), radius: 40, log: (e) => events.push(e), settled: () => site.body.settled() }) : undefined;
          const r = await runBuild(site, p.structure, origin, { timeoutMs: 25 * 60_000, ...(hands ? { hands, reflexes: false } : {}) });
          lines.push(`${i + 1}. ${p.kind} of ${p.plot}: ${r.report.placed} placed, ${r.report.dug} dug, ${r.report.helpers.placed} helpers, ${Math.round(r.report.seconds)} s`);
          assert.deepEqual(differences(site, p.structure, origin), [], `${p.kind} of ${p.plot} as wanted`);
        }
        console.log(`${name} (${mode}):\n  ${lines.join("\n  ")}`);

        // At the end every package's cells as wanted, but those a later package names again (its own to say).
        for (const [i, p] of s.packages.entries()) {
          const origin = toSite(p.origin);
          const later = new Set<string>();
          for (const q of s.packages.slice(i + 1)) {
            const qo = toSite(q.origin);
            for (const c of eachCell(q.structure)) if (!isUnseen(c.state)) later.add(cellKey(plus(qo, c)));
          }
          const wrong = differences(site, p.structure, origin).filter((d) => {
            const m = /\((-?\d+),(-?\d+),(-?\d+)\)/.exec(d);
            return !m || !later.has(cellKey(plus(origin, { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) })));
          });
          assert.deepEqual(wrong, [], `${p.kind} of ${p.plot} still as wanted at the end`);
          if (p.kind === "building") assert.deepEqual(notExact(site, p.structure, origin), [], `${p.kind} of ${p.plot}: every block exactly as drawn`);
        }
      });
    }
  }
});
