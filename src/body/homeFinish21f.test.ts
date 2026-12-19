// Round 21f (docs/phases/21f.md), the owner's word after z21a: after the dragon's death the bot always steps into the exit
// portal and waits there, also when the model calls finish (endExit.ts homeKnobs). The pure halves: the fountain's basin read
// lit or not (z21a's own basin, two of its cells holding end stone), the death known, the dragon harmless, the finish's want,
// the reflexes' judge asked by a finish; and homeAtFinish's wait on a bot without a server.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { setEndRun } from "./bowLock";
import { chargeKnobs, chargeThreat, noteCharge, resetChargeBook } from "./dragonCharge";
import { noteDragonSight, resetDragonSight } from "./dragonSight";
import { basinOf, deathKnownOf, finishHomeWanted, harmlessOf, homeAtFinish, homeKnobs, judgeEndExit, setEndStay, type EndExitWatch } from "./endExit";

/**
 * The fountain as the game lays it at level `y0` (lit or not), the island's end stone round it, with z21a's own
 * extra blocks (run-01.world, DIM1, read offline): end stone in the basin at (-2, 62, 0) and (2, 62, 0), a tower of four on
 * the rim at (2, 63..66, 2).
 */
function fountain(y0: number, lit: boolean, extra: Array<[number, number, number]> = []): (x: number, y: number, z: number) => string | null {
  return (x, y, z) => {
    if (extra.some(([ex, ey, ez]) => ex === x && ey === y && ez === z)) return "end_stone";
    if (Math.abs(x) > 12 || Math.abs(z) > 12) return null;
    const d2 = x * x + z * z;
    if (x === 0 && z === 0) return y >= y0 - 1 && y <= y0 + 3 ? "bedrock" : y < y0 - 1 ? "end_stone" : "air";
    if (y === y0 + 2 && d2 === 1) return "wall_torch";
    if (d2 < 6.25) return y === y0 - 1 ? "bedrock" : y === y0 ? (lit ? "end_portal" : "air") : y < y0 ? "end_stone" : "air";
    if (d2 < 12.25) return y === y0 ? "bedrock" : y < y0 ? "end_stone" : "air";
    return y < y0 + 1 ? "end_stone" : "air";
  };
}
const Z21A_EXTRA: Array<[number, number, number]> = [
  [-2, 62, 0],
  [2, 62, 0],
  [2, 63, 2],
  [2, 64, 2],
  [2, 65, 2],
  [2, 66, 2]
];

test("21f the basin read unlit and lit: its level, the free cells on bedrock (z21a's two end stone cells not), not the torches' level", () => {
  const z21a = basinOf(fountain(62, false, Z21A_EXTRA));
  assert.equal(z21a?.y, 62, "z21a's basin at 62, the floor's bedrock at 61");
  assert.equal(z21a?.cells.length, 18, "20 cells less the two holding end stone");
  assert.ok(!z21a?.cells.some((c) => (c.x === -2 || c.x === 2) && c.z === 0));
  assert.ok(z21a?.cells.every((c) => c.y === 62 && c.x * c.x + c.z * c.z < 6.25));
  const lit = basinOf(fountain(65, true));
  assert.equal(lit?.y, 65, "lit: the portal's cells are open to stand in");
  assert.equal(lit?.cells.length, 20);
  assert.equal(basinOf(fountain(65, false), 65)?.y, 65, "the hint's level");
  assert.equal(basinOf(fountain(65, false), 66)?.y, 65, "a wrong hint (the level over the basin) looked for again");
  assert.equal(basinOf(() => null), null, "not loaded");
  // A block over a cell's head (a pillar the fight built over the basin) leaves the cell out.
  assert.equal(basinOf(fountain(62, false, [[1, 63, 1]]))?.cells.length, 19);
});

test("21f the death known: seen dying, the bot's kill, or gone with the portal lit after it was seen; a dragon alive or never seen, no", () => {
  const base = { deathSeen: false, seen: true, dragon: "alive" as const, portalLit: false };
  assert.equal(deathKnownOf(base), false);
  assert.equal(deathKnownOf({ ...base, dragon: "dying" }), true, "dying now (its flight, or its health gone)");
  assert.equal(deathKnownOf({ ...base, deathSeen: true, dragon: "none" }), true, "seen dying or killed in this visit, gone now");
  assert.equal(deathKnownOf({ ...base, dragon: "none", portalLit: true }), true, "gone, the portal lit");
  assert.equal(deathKnownOf({ ...base, dragon: "none" }), false, "gone from view, the portal dark: out of tracking range");
  assert.equal(deathKnownOf({ ...base, seen: false, dragon: "none", portalLit: true }), false, "an End whose dragon died before the bot came");
});

test("21f the dragon harmless only once dead: the dying flight's dragon at 1 health still hurts", () => {
  assert.equal(harmlessOf([]), true);
  assert.equal(harmlessOf([{ dead: true }]), true);
  assert.equal(harmlessOf([{ dead: false }]), false);
  assert.equal(harmlessOf([{ dead: true }, { dead: false }]), false);
});

test("21f the finish's want: the knob, the way home due, the death known, no dragon alive", () => {
  const want = { on: true, due: true, deathKnown: true, dragon: "dying" as const };
  assert.equal(finishHomeWanted(want), true);
  assert.equal(finishHomeWanted({ ...want, dragon: "none" }), true);
  assert.equal(finishHomeWanted({ ...want, on: false }), false, "the line");
  assert.equal(finishHomeWanted({ ...want, due: false }), false, "out of the End, an End city named, not the End run");
  assert.equal(finishHomeWanted({ ...want, deathKnown: false }), false, "every other finish");
  assert.equal(finishHomeWanted({ ...want, dragon: "alive" }), false, "a second dragon alive");
  assert.deepEqual(homeKnobs, { atFinish: true, plainKill: true, inPortal: true }, "the fix by default");
});

const calm = (over: Partial<EndExitWatch> = {}): EndExitWatch => ({
  stay: null,
  busy: false,
  calls: [],
  fighting: false,
  free: true,
  underWay: false,
  now: 100_000,
  quietUntil: 0,
  cutQuietUntil: 0,
  unsafe: () => null,
  portal: () => null,
  dragon: () => "dying",
  asked: true,
  ...over
});

test("21f the reflexes' judge asked by a finish: home with the portal dark and the dragon dying; the line's rules otherwise", () => {
  const asked = judgeEndExit(calm());
  assert.ok(asked, "asked: the portal not lit yet, the dragon dying");
  assert.match(asked.why, /the dragon dead and the task finished: home through the exit portal in the middle, into its basin to wait there until it lights/);
  assert.equal(judgeEndExit(calm({ dragon: () => "none" }))?.cut, false);
  assert.match(judgeEndExit(calm({ portal: () => ({ y: 62, cells: 20 }), dragon: () => "none" }))?.why ?? "", /the exit portal in the middle lit \(20 blocks at y 62\)/, "lit: the line's words");
  assert.equal(judgeEndExit(calm({ dragon: () => "alive" })), null, "a dragon alive");
  assert.equal(judgeEndExit(calm({ stay: "end_city" })), null);
  assert.equal(judgeEndExit(calm({ quietUntil: 200_000 })), null, "after a failed one, its quiet time");
  assert.equal(judgeEndExit(calm({ fighting: true })), null);
  assert.equal(judgeEndExit(calm({ free: false })), null);
  assert.equal(judgeEndExit(calm({ unsafe: () => "enderman 3 blocks away" })), null);
  // Not asked: the line (14m) as it was.
  assert.equal(judgeEndExit(calm({ asked: false })), null, "not asked: the portal dark");
  assert.equal(judgeEndExit(calm({ asked: false, portal: () => ({ y: 62, cells: 20 }) })), null, "not asked: the dying dragon in view");
  assert.ok(judgeEndExit(calm({ asked: false, portal: () => ({ y: 62, cells: 20 }), dragon: () => "none" })));
});

/** A bot without a server for homeAtFinish: in the End, a dragon in view (dead or alive), the End run. */
function endBot(dragon: { health: number } | null): Bot & { game: { dimension: string } } {
  const bot = new EventEmitter() as unknown as Bot & { game: { dimension: string } };
  Object.assign(bot, {
    entity: { position: new Vec3(-5, 62, -8.1), onGround: true },
    health: 20,
    game: { dimension: "the_end" },
    entities: dragon ? { 7: { id: 7, name: "ender_dragon", position: new Vec3(0, 70, 0), metadata: [], health: dragon.health } } : {},
    registry: { entitiesByName: { ender_dragon: { metadataKeys: [] } } },
    blockAt: () => null
  });
  setEndRun(bot, true);
  setEndStay(bot, null);
  return bot;
}

test("21f homeAtFinish: after the death it waits until the bot is out of the End; none due: null at once; a death: null", async () => {
  const dead = endBot({ health: 0 });
  const t0 = Date.now();
  setTimeout(() => (dead.game.dimension = "overworld"), 300);
  const home = await homeAtFinish(dead, 5000);
  assert.ok(home?.home, "home once out of the End");
  assert.ok(Date.now() - t0 >= 250, "waited for it");
  assert.match(home?.text ?? "", /went home through the exit portal from \(-5, 62, -8\.1\) in the End/);
  // Nothing took it home within the ask: said so, not home.
  const stuck = await homeAtFinish(endBot({ health: 0 }), 300);
  assert.equal(stuck?.home, false);
  assert.match(stuck?.text ?? "", /no way home began within 0.3 s/);
  // A death on the way is the brain's, as on the line.
  const dies = endBot({ health: 0 });
  setTimeout(() => dies.emit("death"), 100);
  assert.equal(await homeAtFinish(dies, 5000), null);
  // Not due: a dragon alive, no dragon ever seen, an End city named, out of the End, the knob off.
  const t1 = Date.now();
  assert.equal(await homeAtFinish(endBot({ health: 20 }), 5000), null, "the dragon alive");
  assert.equal(await homeAtFinish(endBot(null), 5000), null, "no dragon seen in this visit");
  const city = endBot({ health: 0 });
  setEndStay(city, "end_city");
  assert.equal(await homeAtFinish(city, 5000), null, "an End city named");
  const out = endBot({ health: 0 });
  out.game.dimension = "overworld";
  assert.equal(await homeAtFinish(out, 5000), null, "out of the End");
  homeKnobs.atFinish = false;
  try {
    assert.equal(await homeAtFinish(endBot({ health: 0 }), 5000), null, "the line");
  } finally {
    homeKnobs.atFinish = true;
  }
  assert.ok(Date.now() - t1 < 1000, "none of them waited");
});

/** dragonCharge.test.ts's bot over the island's west half (the feet at 66): a dragon (id 77) at the portal in `phase`. */
function chargeBot(feet: Vec3): Bot & { dragon: Entity & { health?: number }; setPhase(p: number): void } {
  const PHASE_AT = 16;
  const metadata: unknown[] = [];
  const dragon = { id: 77, name: "ender_dragon", position: new Vec3(0.5, 69.4, 0.5), metadata } as unknown as Entity;
  const blockAt = (p: Vec3): Block =>
    (p.y < 66 && p.y >= 40 ? { name: "end_stone", boundingBox: "block" } : { name: "air", boundingBox: "empty" }) as unknown as Block;
  const raycast = (from: Vec3, dir: Vec3, range: number): Block | null => {
    for (let t = 0; t <= range; t += 0.05) {
      const b = blockAt(from.plus(dir.scaled(t)));
      if (b.boundingBox === "block") return b;
    }
    return null;
  };
  const bot = Object.assign(new EventEmitter(), {
    game: { dimension: "minecraft:the_end" },
    entity: { position: feet, onGround: true, velocity: new Vec3(0, 0, 0) },
    health: 20,
    food: 17,
    inventory: { slots: [], items: () => [] },
    entities: { 77: dragon },
    registry: { entitiesByName: { ender_dragon: { metadataKeys: [...Array.from({ length: PHASE_AT }, (_, i) => `k${i}`), "phase"] } } },
    blockAt,
    world: { raycast },
    getControlState: () => false,
    dragon,
    setPhase(p: number) {
      metadata[PHASE_AT] = p;
    }
  });
  return bot as unknown as Bot & { dragon: Entity & { health?: number }; setPhase(p: number): void };
}

test("21f a dead dragon charges no one: killed in its scan (phase 6 kept through its death), no hole (homeKnobs.inPortal); the line's hole", () => {
  const was = { ...chargeKnobs };
  const inPortal = homeKnobs.inPortal;
  try {
    chargeKnobs.on = true;
    chargeKnobs.leadMs = 3000;
    // dragonCharge.test.ts's case: the dragon has seen the bot 39 out in the open; a new sitting, its scan begins.
    const bot = chargeBot(new Vec3(-38.6, 66, -5.6));
    resetDragonSight(bot);
    resetChargeBook(bot);
    let now = 1000;
    for (const p of [0, 2, 3, 6, 8, 0, 0, 2, 3]) {
      bot.setPhase(p);
      for (let i = 0; i < 4; i++, now += 250) {
        noteDragonSight(bot, now);
        noteCharge(bot, now);
      }
    }
    bot.setPhase(6);
    noteDragonSight(bot, now);
    noteCharge(bot, now);
    assert.equal(chargeThreat(bot, now + 2500)?.kind, "scan_end", "alive: the hole ahead of the scan's end");
    bot.dragon.health = 0;
    assert.equal(chargeThreat(bot, now + 2500), null, "dead (its health gone): none");
    homeKnobs.inPortal = false;
    assert.equal(chargeThreat(bot, now + 2500)?.kind, "scan_end", "the line: the hole for the dead dragon too");
  } finally {
    Object.assign(chargeKnobs, was);
    homeKnobs.inPortal = inPortal;
  }
});
