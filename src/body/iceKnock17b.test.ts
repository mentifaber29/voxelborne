// Round 17b (docs/phases/17b.md, iceKnock.ts): a flight's leg planned again from where a knockback on ice put the bot. The pure
// parts: what counts as ice under the bot (on it, or in the hop a blow threw it into), and when the replan is due (on the ground
// again after the hop, or after KNOCK_SETTLE_TICKS with none), on z17e-s6's frozen sea (the fixture read from the death world).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { KNOCK_SETTLE_TICKS, SLIPPERY, overIce, replanDue } from "./iceKnock";
import { readSite, siteLookup } from "./testing/siteFixture";

const ICE = siteLookup(readSite("17b-z17e-s6-ice"));
const lookupIce = (x: number, y: number, z: number): string | null => ICE(new Vec3(x, y, z))?.name ?? null;

test("17b: on z17e-s6's frozen sea the bot is over ice where the flight began, where the blows threw it (in the hop), and where go_below ran", () => {
  assert.equal(overIce(lookupIce, { x: -20248.6, y: 63, z: -11938.5 }), true, "the digDown's start, standing");
  assert.equal(overIce(lookupIce, { x: -20248.3, y: 63.6, z: -11940.0 }), true, "in a blow's hop over the ice");
  assert.equal(overIce(lookupIce, { x: -20248.5, y: 63, z: -11978.5 }), true, "go_below's place");
  assert.equal(overIce(lookupIce, { x: -20248.5, y: 64.9, z: -11978.5 }), true, "1.9 over it");
});

test("17b: not over ice on the shore's grass and snow nor over the open water (the replan only where the slide is)", () => {
  // The shore west of the sea (fixture's x -20276.., grass and snow at y 63 to 64).
  const shore = { x: -20273.5, y: 65, z: -11975.5 };
  assert.equal(lookupIce(-20274, 64, -11976) !== "ice", true);
  assert.equal(overIce(lookupIce, shore), false);
  const plain = (name: string) => (_x: number, y: number) => (y === 62 ? name : "air");
  for (const name of ["stone", "grass_block", "snow_block", "sand", "water", "slime_block"]) assert.equal(overIce(plain(name), { x: 0.5, y: 63, z: 0.5 }), false, name);
  for (const name of ["ice", "packed_ice", "blue_ice", "frosted_ice"]) assert.equal(overIce(plain(name), { x: 0.5, y: 63, z: 0.5 }), true, name);
  assert.deepEqual([...SLIPPERY].sort(), ["blue_ice", "frosted_ice", "ice", "packed_ice"]);
  // A snow layer on the ice (the game's snowy frozen sea) is still ice under the feet.
  const snowOnIce = (_x: number, y: number) => (y === 63 ? "snow" : y === 62 ? "ice" : "air");
  assert.equal(overIce(snowOnIce, { x: 0.5, y: 63.1, z: 0.5 }), true);
  assert.equal(overIce(() => null, { x: 0.5, y: 63, z: 0.5 }), false, "not loaded");
});

test("17b: the replan waits for the ground after the blow's hop, or KNOCK_SETTLE_TICKS when the blow threw no hop", () => {
  assert.equal(replanDue(null, true), false, "no knock");
  assert.equal(replanDue({ ticks: 1, leftGround: false }, true), false, "the blow's tick, still on the ground before the hop");
  assert.equal(replanDue({ ticks: 4, leftGround: true }, false), false, "in the hop");
  assert.equal(replanDue({ ticks: 8, leftGround: true }, true), true, "landed");
  assert.equal(replanDue({ ticks: KNOCK_SETTLE_TICKS - 1, leftGround: false }, true), false);
  assert.equal(replanDue({ ticks: KNOCK_SETTLE_TICKS, leftGround: false }, true), true, "no hop: after the settle");
});
