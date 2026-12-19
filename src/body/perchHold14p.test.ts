// Round 14p (docs/phases/14p.md): z14f-s6 (the line d64ef2a1, server 6, "tried to swim in lava to escape Hoglin"). The group's
// flight began on the top of the bot's pillar of 2 at the east end of its one-wide bridge over the lava sea (y 40, the lava's
// top at 31), three hoglins on the bridge west of it; its leg dropped the bot into them and the third blow threw it into the
// lava. Offline on the fixture 14p-z14f-s6-bridge (server 6's world after the death): the pillar's read there and on the
// bridge beside it (pillarUp.ts planPillar), and the switch's decision (perchHold.ts holdOnPerch).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { PERCH_STRUCK_MS, holdOnPerch, perchHoldKnobs } from "./perchHold";
import { planPillar } from "./pillarUp";
import { readSite, siteLookup } from "./testing/siteFixture";

const SITE = siteLookup(readSite("14p-z14f-s6-bridge"));
const cells = (x: number, y: number, z: number) => SITE(new Vec3(x, y, z));
const HOGLIN = [{ name: "hoglin", height: 1.4 }];
const plan = (feet: { x: number; y: number; z: number }) => planPillar(cells, feet, HOGLIN, { carried: 22, digMs: () => 0 });

test("14p z14f-s6: the place as the run left it: the bridge one wide at y 40 from x 990 to 1036 (z -140), the pillar of 2 at x 1032, the lava under it", () => {
  for (const x of [1000, 1018, 1024, 1031, 1033]) {
    assert.equal(cells(x, 40, -140)?.name, "netherrack", `the bridge at ${x}`);
    assert.equal(cells(x, 40, -139)?.boundingBox, "empty", `open north of it at ${x}`);
    assert.equal(cells(x, 40, -141)?.boundingBox, "empty", `open south of it at ${x}`);
  }
  assert.equal(cells(1032, 41, -140)?.name, "netherrack");
  assert.equal(cells(1032, 42, -140)?.name, "netherrack");
  assert.equal(cells(1032, 43, -140)?.boundingBox, "empty");
  assert.equal(cells(1024, 30, -142)?.name, "lava", "where the bot fell in");
});

test("14p z14f-s6: on the pillar's top (the feet at 43) out of a hoglin's reach already; on the bridge beside it not (the pillar's top in its ring: 4 up wanted)", () => {
  const top = plan({ x: 1032, y: 43, z: -140 });
  assert.equal(top.ok, true, top.why);
  assert.equal(top.blocks, 0, top.why);
  assert.match(top.why, /out of their reach already/);
  const deck = plan({ x: 1031, y: 41, z: -140 });
  assert.equal(deck.ok, true, deck.why);
  assert.equal(deck.blocks, 4, deck.why);
  // The pillar's own column read from the cell east of it (the run's feet at x 1033.2, its box on the pillar by 0.1): no floor
  // under that cell, no read there (reflexes.ts fleeGroup puts the bot onto its block's middle first).
  assert.equal(plan({ x: 1033, y: 43, z: -140 }).ok, false);
});

test("14p: holdOnPerch: on a pillar out of their reach, every one of the group of the kinds a pillar keeps off; else the flight", () => {
  const was = perchHoldKnobs.group;
  try {
    perchHoldKnobs.group = true;
    const up = { ok: true, blocks: 0 };
    const hoglins = [{ name: "hoglin" }, { name: "hoglin" }, { name: "hoglin" }];
    assert.equal(holdOnPerch(up, hoglins), true);
    assert.equal(holdOnPerch(up, [{ name: "zombie" }, { name: "wither_skeleton" }, { name: "piglin_brute" }]), true);
    // Not out of their reach yet (2 up wanted), no read, or a pillar no proof against one of them.
    assert.equal(holdOnPerch({ ok: true, blocks: 2 }, hoglins), false);
    assert.equal(holdOnPerch({ ok: false, blocks: 0 }, hoglins), false);
    assert.equal(holdOnPerch(up, [...hoglins, { name: "blaze" }]), false);
    assert.equal(holdOnPerch(up, [{ name: "hoglin" }, { name: "spider" }]), false);
    assert.equal(holdOnPerch(up, [{ name: "hoglin" }, { name: "piglin" }]), false);
    // None in the group, a wave's flight (10m's own way back first), a mob's blow on the bot within PERCH_STRUCK_MS.
    assert.equal(holdOnPerch(up, []), false);
    assert.equal(holdOnPerch(up, hoglins, { wave: true }), false);
    assert.equal(holdOnPerch(up, hoglins, { struck: true }), false);
    assert.equal(PERCH_STRUCK_MS, 3000);
    // Off: the line.
    perchHoldKnobs.group = false;
    assert.equal(holdOnPerch(up, hoglins), false);
  } finally {
    perchHoldKnobs.group = was;
  }
});
