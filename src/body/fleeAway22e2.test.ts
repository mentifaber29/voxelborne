// Round 22e2 (docs/phases/22e2.md; fleeAway.ts, the owner's word of 2026-12-07: a flight never toward the mobs): the plain flight's
// pure pieces under 22e's away rule (a leg by direction, the way back along the trail), and spiderPair's difficulty as the server
// tells it (22e's open question 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { AWAY_LEG_STEP, fleeAwayKnobs, legToward, trailTowardFrom } from "./fleeAway";
import { wayBack } from "./reflexes";
import { caveSpiderPoison, pairDifficulty, pairFightNeed, spiderPairKnobs } from "./spiderPair";

const BOT = { x: 0.5, y: 64, z: 0.5 };
/** A zombie 5 north of the bot. */
const NORTH = { name: "zombie", x: 0.5, y: 64, z: -4.5 };

test("22e2: the plain flight's rule and the server's difficulty are on unless switched off", () => {
  const plain = (process.env.FLEEAWAY22E2 ?? "").trim().toLowerCase();
  assert.equal(fleeAwayKnobs.plain, plain !== "off", `FLEEAWAY22E2=${plain || "(unset)"}`);
  const pair = (process.env.SPIDERPAIR22E2 ?? "").trim().toLowerCase();
  assert.equal(spiderPairKnobs.difficulty, pair !== "off", `SPIDERPAIR22E2=${pair || "(unset)"}`);
  assert.equal(AWAY_LEG_STEP, 2);
});

test("22e2: legToward: a leg by direction at the zombie or past it is toward it; away and aside are not", () => {
  // Straight at it, 12 north: toward it at the leg's first cells already.
  assert.equal(legToward(BOT, { x: 0, z: -12 }, [NORTH])?.name, "zombie");
  // Past it on the far side, aslant: toward it.
  assert.equal(legToward(BOT, { x: 4, z: -11 }, [NORTH])?.name, "zombie");
  // South, away: free. East and west, aside along the line it stands off: free.
  assert.equal(legToward(BOT, { x: 0, z: 12 }, [NORTH]), null);
  assert.equal(legToward(BOT, { x: 12, z: 0 }, [NORTH]), null);
  assert.equal(legToward(BOT, { x: -12, z: 0 }, [NORTH]), null);
  // None to weigh: free.
  assert.equal(legToward(BOT, { x: 0, z: -12 }, []), null);
});

test("22e2: legToward reads the cells on the way, not only the leg's end", () => {
  // The end 12 east and 1 north is 13 from the zombie (no nearer than its 5 now less the slack is none of it); the zombie
  // stands 3 east on the way there: its cells pass it at 1 off.
  const onTheWay = { name: "zombie", x: 3.5, y: 64, z: 0.5 };
  assert.equal(legToward(BOT, { x: 12, z: -1 }, [onTheWay])?.name, "zombie");
  // Another floor (more than AWAY_HEIGHT down): no bar.
  assert.equal(legToward(BOT, { x: 12, z: -1 }, [{ ...onTheWay, y: 58 }]), null);
  // One far ahead (20 off): the leg comes to 8 of it, no nearer than AWAY_KEEP less the slack, so free.
  const far = { name: "zombie", x: 20.5, y: 64, z: 0.5 };
  assert.equal(legToward(BOT, { x: 12, z: 0 }, [far]), null);
  assert.equal(legToward(BOT, { x: 14, z: 0 }, [far])?.name, "zombie");
});

/** A trail along x from -20 to the bot at 0 (the way the bot came, the oldest point first). */
const TRAIL = Array.from({ length: 21 }, (_, i) => ({ x: i - 20 + 0.5, y: 64, z: 0.5 }));

test("22e2: trailTowardFrom cuts the way back at its first point toward one that followed the bot", () => {
  // A zombie 6 behind on the trail: the way back is toward it from its first point on.
  const behind = { name: "zombie", x: -5.5, y: 64, z: 0.5 };
  assert.equal(trailTowardFrom(BOT, TRAIL, [behind]), 19);
  // wayBack with that cut: no point of the trail is left (the bot's own is no way back).
  const at = (m: { x: number; y: number; z: number }) => ({ position: m });
  assert.equal(wayBack(TRAIL, BOT, [at(behind)], Infinity, Infinity, undefined, trailTowardFrom(BOT, TRAIL, [behind])), null);
  // One ahead of the bot (the way it ran into it): the way back is free, wayBack as before.
  const ahead = { name: "zombie", x: 5.5, y: 64, z: 0.5 };
  assert.equal(trailTowardFrom(BOT, TRAIL, [ahead]), -1);
  assert.equal(wayBack(TRAIL, BOT, [at(ahead)], Infinity, Infinity, undefined, -1)?.i, 0);
  // None: -1.
  assert.equal(trailTowardFrom(BOT, TRAIL, []), -1);
});

test("22e2: trailTowardFrom: a mob far beside the trail cuts it where the trail comes to AWAY_KEEP of it", () => {
  // A skeleton 10 north of the trail's x -12: the trail's points come to 10 of it (no nearer than 7.5): free.
  assert.equal(trailTowardFrom(BOT, TRAIL, [{ name: "skeleton", x: -11.5, y: 64, z: -9.5 }]), -1);
  // 6 north of it: the points from x -8 to -16 are within 7.5 of it, the first of them from the bot back cut.
  const cut = trailTowardFrom(BOT, TRAIL, [{ name: "skeleton", x: -11.5, y: 64, z: -5.5 }]);
  assert.ok(cut > 0 && TRAIL[cut].x <= -6 && TRAIL[cut].x >= -9, String(cut));
});

test("22e2: wayBack's cut leaves the points after it only", () => {
  const far = { position: { x: 0.5, y: 64, z: 40 } };
  const best = wayBack(TRAIL, BOT, [far], Infinity, Infinity, undefined, 10);
  assert.ok(best && best.i >= 11, String(best?.i));
  // Without a cut the trail's far end (farthest from the mob), as before 22e2.
  assert.equal(wayBack(TRAIL, BOT, [far], Infinity, Infinity, undefined, -1)?.i, 0);
});

test("22e2: spiderPair reads the server's difficulty with the knob on, mineflayer's (undefined on 1.21.11) without", () => {
  assert.equal(pairDifficulty("easy", undefined, true), "easy");
  assert.equal(pairDifficulty(null, undefined, true), "normal");
  assert.equal(pairDifficulty("easy", undefined, false), "normal");
  assert.equal(pairDifficulty("easy", "peaceful", false), "peaceful");
  // The drill's cases (answers7r.itest.ts): two spiders and a zombie in iron with an iron sword, 11.8 on easy where the line
  // read 12.8 (a zombie's 3 a blow, not easy's 2.5); two cave spiders 5.5 on easy (no poison) where the line read 10.5.
  const pairZombie = [{ name: "spider" }, { name: "spider" }, { name: "zombie" }];
  assert.equal(pairFightNeed(pairZombie, "iron_sword", 15, pairDifficulty("easy", undefined, true)), 11.8);
  assert.equal(pairFightNeed(pairZombie, "iron_sword", 15, pairDifficulty("easy", undefined, false)), 12.8);
  const cavePair = [{ name: "cave_spider" }, { name: "cave_spider" }];
  assert.equal(caveSpiderPoison("easy"), 0);
  assert.equal(pairFightNeed(cavePair, "iron_sword", 15, pairDifficulty("easy", undefined, true)), 5.5);
  assert.equal(pairFightNeed(cavePair, "iron_sword", 15, pairDifficulty("easy", undefined, false)), 10.5);
});
