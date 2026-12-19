// w22 (the village's town hall, 2026-11-30): a door is a way to the hands, on a server. The hall's door stood and its
// last blocks were inside: for a bot outside every spot in the hall was "no spot to stand on" (a closed door was a
// wall to the hands' reckoning, buildHands.ts wayBlock), and a bot inside counted as walled in. Measured with the rule
// off and on; and the hole in a floor MrBob stood in, which the hands get out of and close.
//   npx tsx tools/coordinator/lockrun.ts <server> doorpit -- npx tsx --test --test-concurrency=1 --test-force-exit src/build/doorAndPit.itest.ts
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { buildHandsKnobs } from "../body/buildHands";
import { assertBuilt, cells, giveFor, runBuild } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

let site: Site;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

before(async () => {
  site = await openSite("DoorPitBot");
});
after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});
beforeEach(async () => {
  await site.reset();
});
afterEach(() => {
  buildHandsKnobs.doorsAreWays = true;
});

for (const rule of [false, true]) {
  test(`a block to set in a closed room with a door, the bot outside: doors ${rule ? "are ways, it goes in by the door and no wall is dug" : "are walls (the line before), measured"}`, async (t) => {
    buildHandsKnobs.doorsAreWays = rule;
    const map: Record<string, string> = {};
    // A room five by five, walls three high and a roof, its door in the north wall; one block on its floor.
    for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) {
      map[`${x},3,${z}`] = "birch_planks";
      if (x === 0 || x === 4 || z === 0 || z === 4) for (let y = 0; y < 3; y++) map[`${x},${y},${z}`] = "birch_planks";
    }
    map["2,0,0"] = "birch_door[facing=south,half=lower,hinge=left,open=false,powered=false]";
    map["2,1,0"] = "birch_door[facing=south,half=upper,hinge=left,open=false,powered=false]";
    map["2,0,3"] = "cobblestone";
    const structure = cells({ x: 5, y: 4, z: 5 }, map);
    const origin = site.at(-2, 0, 4);
    await site.paste(structure, origin, (state) => state.name !== "cobblestone");
    await sleep(1000);
    await giveFor(site, structure, origin, { dirt: 8 });
    const walls = (): number => {
      let n = 0;
      for (let x = 0; x < 5; x++) for (let y = 0; y < 4; y++) for (let z = 0; z < 5; z++) if (site.bot.blockAt(new Vec3(origin.x + x, origin.y + y, origin.z + z))?.name === "birch_planks") n += 1;
      return n;
    };
    const before = walls();
    const run = await runBuild(site, structure, origin, { directional: true, reflexes: false, timeoutMs: 3 * 60_000 });
    const dug = run.events.filter((e) => e.type === "dug_own" || e.type === "dug_on_the_way" || e.type === "escape").length;
    const block = site.bot.blockAt(new Vec3(origin.x + 2, origin.y, origin.z + 3))?.name;
    t.diagnostic(`doors ${rule ? "ways" : "walls"}: ${Math.round(run.report.seconds)} s, the block ${block}, planks ${before} -> ${walls()}, digs ${dug}; ${run.report.failures.map((f) => f.why).join("; ").slice(0, 260)}`);
    if (!rule) return;
    assertBuilt(site, structure, origin, run);
    assert.equal(walls(), before, "no plank of the room dug");
    assert.equal(dug, 0, "nothing dug at all");
  });
}

test("a hole two deep in a floor, the bot in it: it gets out and the floor is closed with its own blocks", async (t) => {
  const map: Record<string, string> = {};
  // A floor of planks on a foundation of cobblestone, seven by seven (MrBob in the hall's floor, where a plank and the stone under it were missing).
  for (let x = 0; x < 7; x++) for (let z = 0; z < 7; z++) {
    map[`${x},0,${z}`] = "cobblestone";
    map[`${x},1,${z}`] = "birch_planks";
  }
  const full = cells({ x: 7, y: 3, z: 7 }, map);
  const { "3,0,3": _stone, "3,1,3": _plank, ...holed } = map;
  const origin = site.at(4, 0, -3);
  await site.paste(cells({ x: 7, y: 3, z: 7 }, holed), origin, () => true);
  await sleep(1000);
  await giveFor(site, full, origin, { dirt: 8 });
  await site.cmd(`tp {bot} ${origin.x + 3.5} ${origin.y} ${origin.z + 3.5} 0 0`);
  await sleep(1500);
  assert.ok(Math.abs(site.bot.entity.position.y - origin.y) < 0.1, "the bot stands in the hole");
  const run = await runBuild(site, full, origin, { directional: true, reflexes: false, timeoutMs: 3 * 60_000 });
  t.diagnostic(`${Math.round(run.report.seconds)} s over ${run.report.passes} passes, the build's own blocks dug to get out ${run.events.filter((e) => e.type === "dug_own").length}`);
  assertBuilt(site, full, origin, run);
});
