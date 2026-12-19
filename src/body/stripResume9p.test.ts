// Round 9p: the strip mine's tunnel of before after a flight (stripPlan.ts resumeHeld, awayWays), in memory. The death
// of z9l-s6: the group flight sealed the passage at the tunnel's end, 25 s later the call again went on there, into the
// same group. A call goes on in its tunnel only while nothing is known at its end; else a new tunnel from where the bot
// stands, away from them, into rock.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { COMPASS, RESUME_SEAL_MS, awayWays, compassOf, keyOf, resumeHeld, type Dir, type ResumeFacts } from "./stripPlan";

/** A tunnel east along z from x0 to x1 at y 16 (its feet cells). */
const tunnel = (x0: number, x1: number, z: number): Vec3Like[] => Array.from({ length: x1 - x0 + 1 }, (_, i) => ({ x: x0 + i, y: 16, z }));
const facts = (f: Partial<ResumeFacts> & Pick<ResumeFacts, "trail" | "bot">): ResumeFacts => ({ end: f.trail[f.trail.length - 1], seals: [], seen: [], heard: [], ...f });

test("z9l-s6: the flight's seal 28 s old beside the tunnel's last cell, the bot 18 back along it: not on in it, away from the seal", () => {
  const trail = tunnel(7078, 7102, -2581);
  const held = resumeHeld(facts({ trail, bot: { x: 7084, y: 16, z: -2581 }, seals: [{ cells: [{ x: 7102, y: 17, z: -2580 }], agoMs: 28_000, shut: 3 }] }));
  assert.ok(held);
  assert.equal(held.why, "a flight sealed it off 28 s ago at (7102, 17, -2580) against 3 of the mobs it ran from");
  assert.deepEqual(held.from, [{ x: 7102, y: 17, z: -2580 }]);
});

test("the seal on the way back (in the tunnel, short of its end), the bot beyond it: held; a seal behind the bot or an old one: not", () => {
  const trail = tunnel(0, 20, 8);
  // The server test's: the seal in the tunnel's head cell one short of its end.
  assert.ok(resumeHeld(facts({ trail, bot: { x: 6, y: 16, z: 8 }, seals: [{ cells: [{ x: 19, y: 17, z: 8 }], agoMs: 20_000, shut: 3 }] })));
  // 8 short of the end: on the way back.
  assert.ok(resumeHeld(facts({ trail, bot: { x: 2, y: 16, z: 8 }, seals: [{ cells: [{ x: 12, y: 16, z: 8 }, { x: 12, y: 17, z: 8 }], agoMs: 5_000, shut: 2 }] })));
  // Behind the bot (between it and the tunnel's start): the way to the end is clear of it.
  assert.equal(resumeHeld(facts({ trail, bot: { x: 10, y: 16, z: 8 }, seals: [{ cells: [{ x: 4, y: 17, z: 8 }], agoMs: 5_000, shut: 2 }] })), null);
  // Older than a minute, nothing seen or heard there: on in it (no lock).
  assert.equal(resumeHeld(facts({ trail, bot: { x: 6, y: 16, z: 8 }, seals: [{ cells: [{ x: 19, y: 17, z: 8 }], agoMs: RESUME_SEAL_MS + 1000, shut: 3 }] })), null);
  // Nothing at all: on in it.
  assert.equal(resumeHeld(facts({ trail, bot: { x: 6, y: 16, z: 8 } })), null);
});

test("hostiles known at the tunnel's end: in sight within 10 of it; heard within 8 of it in the last 20 s while the bot is away from it (not its own fight's place)", () => {
  const trail = tunnel(0, 20, 8);
  const seen = resumeHeld(facts({ trail, bot: { x: 6, y: 16, z: 8 }, seen: [{ name: "zombie", at: { x: 21.5, y: 16, z: 10.5 } }, { name: "skeleton", at: { x: 24, y: 16, z: 11 } }] }));
  assert.equal(seen?.why, "zombie, skeleton in sight there");
  assert.equal(resumeHeld(facts({ trail, bot: { x: 6, y: 16, z: 8 }, seen: [{ name: "zombie", at: { x: 20, y: 16, z: 24 } }] })), null, "16 from the end");
  const heard = resumeHeld(facts({ trail, bot: { x: 3, y: 16, z: 8 }, heard: [{ what: "skeleton", at: { x: 23, y: 16, z: 12 }, agoMs: 10_000 }] }));
  assert.equal(heard?.why, "skeleton heard there in the last 20 s");
  assert.equal(resumeHeld(facts({ trail, bot: { x: 18, y: 16, z: 8 }, heard: [{ what: "zombie", at: { x: 21, y: 16, z: 8 }, agoMs: 3_000 }] })), null, "the bot at the tunnel's end: its own fight");
  assert.equal(resumeHeld(facts({ trail, bot: { x: 3, y: 16, z: 8 }, heard: [{ what: "skeleton", at: { x: 23, y: 16, z: 12 }, agoMs: 25_000 }] })), null, "heard 25 s ago");
  assert.equal(resumeHeld(facts({ trail, bot: { x: 3, y: 16, z: 8 }, heard: [{ what: "skeleton", at: { x: 3, y: 16, z: 20 }, agoMs: 2_000 }] })), null, "heard elsewhere");
});

test("the new tunnel's way: away from them, into rock (its own tunnel ahead costs), never toward them, never by lava seen", () => {
  const ways = (bot: Vec3Like, from: Vec3Like[], open: Partial<Record<string, number>>, lava: Vec3Like[] = []): string[] => {
    const lavaKeys = new Set(lava.map(keyOf));
    return awayWays(bot, from, (w: Dir) => open[compassOf(w)] ?? 0, (p) => lavaKeys.has(keyOf(p))).map(compassOf);
  };
  // z9l-s6: the bot 18 west of the seal in its own tunnel (west open 8): north, the tunnel's side; never east.
  assert.deepEqual(ways({ x: 7084, y: 16, z: -2581 }, [{ x: 7102, y: 17, z: -2580 }], { west: 8 }), ["north", "south", "west"]);
  // The same in rock all round: straight away first.
  assert.deepEqual(ways({ x: 7084, y: 16, z: -2581 }, [{ x: 7102, y: 17, z: -2580 }], {}), ["west", "north", "south"]);
  // The server test's: the corridor west open, the seal 15 east on the line: north, then south (in that order on a tie).
  assert.deepEqual(ways({ x: 6, y: 16, z: 8 }, [{ x: 21, y: 17, z: 8 }], { west: 8 }), ["north", "south", "west"]);
  // Lava seen beside the north way's first cells: not that way.
  assert.deepEqual(ways({ x: 6, y: 16, z: 8 }, [{ x: 21, y: 17, z: 8 }], { west: 8 }, [{ x: 5, y: 16, z: 6 }]), ["south", "west"]);
  // Them north-east of the bot: south and west, not north or east.
  assert.deepEqual(ways({ x: 0, y: 16, z: 0 }, [{ x: 10, y: 16, z: -10 }], {}).slice(0, 2).sort(), ["south", "west"]);
  assert.ok(!ways({ x: 0, y: 16, z: 0 }, [{ x: 10, y: 16, z: -10 }], {}).includes("north"));
  assert.equal(COMPASS.north.z, -1);
});
