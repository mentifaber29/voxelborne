// Round 12t (docs/phases/12t.md section 10), the second death: z11q-s6 (the line fb9651a, 195.9 min, "tried to swim in lava to
// escape Wither Skeleton"). flee_group ended on the broken tip of a fortress bridge 45 over the lava sea with a wither skeleton 2
// behind; its blow (the shield down, the model's goTo under way) pushed the bot onto the tip's last brick; fight_close's
// stepBackFromEdge found no stand within 2 there and fought where it stood; the next blow, 0.35 s in, pushed it off. Offline on
// the place (the fixture 12t-z11q-s6-bridge, read from a copy of server 6's region files at the death).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { blowCarriesOver, pushClearStand } from "./fightEdge";
import { readSite, siteLookup } from "./testing/siteFixture";

const BRIDGE = readSite("12t-z11q-s6-bridge");
const look = siteLookup(BRIDGE) as unknown as (p: Vec3) => { name: string; boundingBox: string } | null;
const name = (x: number, y: number, z: number): string => look(new Vec3(x, y, z))?.name ?? "?";

test("12t z11q-s6: the bridge's broken north end: the deck at 73 walled at x 742 and 746 to z 1243, then a column one wide under the west wall's line to z 1236, the drop west and north", () => {
  for (const x of [743, 744, 745]) assert.equal(name(x, 73, 1246), "nether_bricks", "the deck");
  assert.equal(name(742, 74, 1246), "nether_bricks", "its west wall");
  assert.equal(name(746, 74, 1246), "nether_bricks", "its east wall");
  for (const z of [1236, 1237]) {
    assert.equal(name(742, 72, z), "nether_bricks", "the tip's column");
    assert.match(name(742, 73, z), /air$/, "the feet at 73");
    assert.match(name(741, 72, z), /air$/, "west of it: open");
  }
  assert.match(name(742, 72, 1235), /air$/, "north of it: open");
  let open = 0;
  for (let y = 71; y >= 31; y--) if (/air$/.test(name(741, y, 1236))) open += 1;
  assert.ok(open >= 38, `the drop west of the tip: ${open} open cells down to the lava sea`);
});

test("12t z11q-s6: at the flight's end a stand within 2 clear of the skeleton's push (the deck beside it); after its first blow none within 2 (fight_close's), the deck three off", () => {
  const skeletonThen = { x: 743.3, y: 74.4, z: 1238.6, name: "wither_skeleton" };
  const flightEnd = { x: 742.5, y: 73, z: 1237.5 };
  assert.ok(blowCarriesOver(look as never, flightEnd, skeletonThen, 12), "its blow over the tip's edge");
  const then = pushClearStand(look as never, flightEnd, [skeletonThen], 12, 2, true);
  assert.ok(then, "a stand within 2");
  assert.equal(then.y, 74, `up on the deck: ${then}`);
  const skeletonAtTheFight = { x: 743.1, y: 74, z: 1237.7, name: "wither_skeleton" };
  const pushedTo = { x: 741.9, y: 73, z: 1236.7 };
  assert.ok(blowCarriesOver(look as never, pushedTo, skeletonAtTheFight, 11), "its blow over the edge");
  assert.equal(pushClearStand(look as never, pushedTo, [skeletonAtTheFight], 11, 2, true), null, "none within 2: stepBackFromEdge's 'no stand within 2'");
  const three = pushClearStand(look as never, pushedTo, [skeletonAtTheFight], 11, 3, true);
  assert.ok(three && three.y === 74, `one three off on the deck: ${three}`);
});
