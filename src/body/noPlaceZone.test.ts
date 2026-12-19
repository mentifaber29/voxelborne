// The no-place zone (5m): no block placed inside it during the build but the scheme's own cells.
import assert from "node:assert/strict";
import { test } from "node:test";
import { inZone, noPlaceZone, placeRefusal, placingOwn, setNoPlaceZone, zoneAround, zonePlaceCost } from "./noPlaceZone";

test("inside the zone (the construct's box and 2 round it) a placement is refused, outside it is not; the scheme's own cells are allowed while it places them", async () => {
  const bot = {};
  const zone = zoneAround([{ x: 0, y: 64, z: 0 }, { x: 3, y: 69, z: 4 }], 2, "the bucket-cast portal's build");
  assert.deepEqual([zone.min, zone.max], [{ x: -2, y: 62, z: -2 }, { x: 5, y: 71, z: 6 }]);
  assert.equal(inZone(zone, { x: -2.5, y: 64, z: 0 }), false, "a hair beyond the margin");
  assert.equal(placeRefusal(bot, { x: 1, y: 65, z: 1 }), null, "no zone set: anything goes");
  setNoPlaceZone(bot, zone);
  assert.match(placeRefusal(bot, { x: -1, y: 65, z: 1 }) ?? "", /no block is placed at \(-1, 65, 1\) during the bucket-cast portal's build/, "within the margin");
  assert.equal(placeRefusal(bot, { x: 9, y: 65, z: 1 }), null, "outside it");
  assert.equal(zonePlaceCost(bot)({ position: { x: 1, y: 65, z: 1 } }), 1000, "the pathfinder plans no block there");
  // The scheme's own block, only while it places it.
  await placingOwn(bot, [{ x: 1, y: 65, z: 2 }], async () => {
    assert.equal(placeRefusal(bot, { x: 1, y: 65, z: 2 }), null);
    assert.ok(placeRefusal(bot, { x: 1, y: 65, z: 3 }), "the cell beside it stays refused");
  });
  assert.ok(placeRefusal(bot, { x: 1, y: 65, z: 2 }), "allowed no longer once placed");
  setNoPlaceZone(bot, null);
  assert.equal(noPlaceZone(bot), null);
  assert.equal(placeRefusal(bot, { x: 1, y: 65, z: 2 }), null);
});
