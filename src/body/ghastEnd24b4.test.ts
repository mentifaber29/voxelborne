// Round 24b4 (docs/phases/24b4.md; z24c, snap-0fa94fb2, 107.8 min, the Nether; 24b3's open point 1). lavaBridge.ts ghastEndKnobs:
// the walk that went back along its trail under a ghast's fire (24b3's backUnderFire) ends at the stand it went back to when the
// bridge's verdict refuses there and the fire is on, with walkWithBridges' refusal ("the way on goes over a lava bridge of N from
// (x, y, z), not now: <why>", an `unreachable`), and the walks of the model's next programs from that stand, the fire on, end so
// too (`kept`). In 24b3's drill the walk went on by its own plan from the stand gone back to, out along the bridge it had built to
// its end over the lava sea, and stood there 8 s.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { ActionError } from "./errors";
import { KEPT_MS, KEPT_NEAR, SEARCH_FIRING_MS, endUnderFire, endsWalkUnderFire, ghastEndKnobs, ghastShotWhy, keptBack, runGoalOrBridge, walkEndedUnderFire, type LavaGap } from "./lavaBridge";

test("24b4: the verdict's refusals for a ghast's shot (its fireball coming, its shot heard), and no other", () => {
  assert.equal(ghastShotWhy("a ghast's shot heard, 44 off"), true);
  assert.equal(ghastShotWhy("a fireball coming, 45 off"), true);
  assert.equal(ghastShotWhy("a small_fireball coming, 12 off"), false, "a blaze's");
  assert.equal(ghastShotWhy("a blaze's shot heard, 20 off"), false);
  assert.equal(ghastShotWhy("a skeleton's shot heard, 18 off"), false);
  assert.equal(ghastShotWhy("an arrow coming, 9 off"), false);
  assert.equal(ghastShotWhy("a ghast 12 off"), false, "a ghast near is no shot");
  assert.equal(ghastShotWhy("health 12/20, 16 wanted"), false);
});

test("24b4: the walk gone back under the fire ends at its stand with the refusal: the fire on, the stand clear", () => {
  const base = { backed: true, why: "a ghast's shot heard, 44 off", firingAgoMs: null, standWhy: null };
  assert.equal(endsWalkUnderFire(base, true), true, "the run's case (24b3's drill: no bridge: a ghast's shot heard, 44 off)");
  assert.equal(endsWalkUnderFire({ ...base, why: "a fireball coming, 45 off" }, true), true);
  assert.equal(endsWalkUnderFire({ ...base, why: "health 13/20, 16 wanted", firingAgoMs: 2000 }, true), true, "another refusal, a ghast's shot at the bot 2 s ago");
  assert.equal(endsWalkUnderFire({ ...base, why: "a bridge was given up 3 s ago (none for a minute after)", firingAgoMs: SEARCH_FIRING_MS }, true), true);
  assert.equal(endsWalkUnderFire({ ...base, why: "health 13/20, 16 wanted", firingAgoMs: SEARCH_FIRING_MS + 1 }, true), false, "the fire over");
  assert.equal(endsWalkUnderFire({ ...base, why: "12 blocks to bridge with, 26 wanted (the bridge of 18 and 8 in reserve)", firingAgoMs: null }, true), false, "no fire");
  assert.equal(endsWalkUnderFire({ ...base, backed: false }, true), false, "a walk not gone back: on as before");
  assert.equal(endsWalkUnderFire({ ...base, standWhy: "a ghast's shot at the bot 0.4 s ago (from -34, 53, 226), its burst's push carrying the bot over a deadly edge here" }, true), false, "never held at a deadly stand");
  assert.equal(endsWalkUnderFire(base, false), false, "the knob off: the line");
  assert.equal(ghastEndKnobs.end, true, "on by default");
  assert.equal(ghastEndKnobs.kept, true, "on by default");
});

test("24b4: a walk that begins where one ended under the fire, the fire on, counts as gone back (kept)", () => {
  const ended = { cell: { x: -63, y: 33, z: 195 }, t: 1000 };
  const feet = { x: -62.5, y: 33, z: 195.7 };
  assert.equal(keptBack(ended, feet, true, 4000, true), true);
  assert.equal(keptBack(ended, { x: -62.5 + KEPT_NEAR + 0.1, y: 33, z: 195.5 }, true, 4000, true), false, "stepped off it");
  assert.equal(keptBack(ended, { x: -62.5, y: 34, z: 195.5 }, true, 4000, true), false, "a level up");
  assert.equal(keptBack(ended, feet, false, 4000, true), false, "the fire over");
  assert.equal(keptBack(ended, feet, true, 1000 + KEPT_MS + 1, true), false, "an end too old");
  assert.equal(keptBack(null, feet, true, 4000, true), false, "no end");
  assert.equal(keptBack(ended, feet, true, 4000, false), false, "the knob off");
});

/** A bot on a stand of cobblestone at (-63, 32, 195) (feet 33), all else air, no ghast's shot seen (lastGhastShot none). */
function standing(at = new Vec3(-62.5, 33, 195.5), said: string[] = []): Bot {
  return {
    entity: { position: at },
    health: 20,
    entities: {},
    blockAt: (p: Vec3) => (p.x === -63 && p.y === 32 && p.z === 195 ? { name: "cobblestone", boundingBox: "block" } : { name: "air", boundingBox: "empty" }),
    emit: (event: string, what: string) => void (event === "lava_bridge" && said.push(what))
  } as unknown as Bot;
}
const GAP: LavaGap = { shore: new Vec3(-63, 33, 195), dir: new Vec3(-1, 0, 0), length: 18, span: 18, far: new Vec3(-82, 33, 195) };

test("24b4: the end throws walkWithBridges' refusal, marked for the callers; the next walk from that stand under the same fire too", () => {
  const said: string[] = [];
  const bot = standing(undefined, said);
  let thrown: unknown = null;
  try {
    endUnderFire(bot, GAP, "a ghast's shot heard, 44 off", "goTo (-75, 34, 200)", true);
  } catch (error) {
    thrown = error;
  }
  assert.ok(thrown instanceof ActionError, "thrown");
  assert.equal(thrown.code, "unreachable");
  assert.equal(thrown.message, "goTo (-75, 34, 200): the way on goes over a lava bridge of 18 from (-63, 33, 195), not now: a ghast's shot heard, 44 off");
  assert.deepEqual(thrown.data, { position: { x: -62.5, y: 33, z: 195.5 }, bridgeFrom: { x: -63, y: 33, z: 195 }, why: "a ghast's shot heard, 44 off" });
  assert.equal(walkEndedUnderFire(thrown), true);
  assert.equal(walkEndedUnderFire(new ActionError("unreachable", "goTo (-75, 34, 200): no path")), false, "any other refusal: as before");
  assert.match(said.join(" | "), /the walk ends at \(-63, 33, 195\), gone back there under a ghast's fire: not on by its own plan out over the lava/);
  // The model's next walk from the same stand, the same fire on (kept).
  assert.throws(() => endUnderFire(bot, GAP, "a fireball coming, 45 off", "goTo (-75, 34, 200)", false), (e: unknown) => walkEndedUnderFire(e));
  assert.match(said[said.length - 1], /where a walk ended under a ghast's fire \d+\.\d s ago, the fire on/);
  // Not where the fire is over, nor from another stand.
  assert.doesNotThrow(() => endUnderFire(bot, GAP, "health 13/20, 16 wanted", "goTo (-75, 34, 200)", false));
  const off = standing(new Vec3(-60.5, 33, 195.5));
  assert.doesNotThrow(() => endUnderFire(off, GAP, "a ghast's shot heard, 44 off", "goTo (-75, 34, 200)", false), "a walk gone back by none");
});

test("24b4: with the knobs off, no end (the line); `kept` off, only the walk that went back ends", () => {
  try {
    ghastEndKnobs.end = false;
    assert.doesNotThrow(() => endUnderFire(standing(), GAP, "a ghast's shot heard, 44 off", "goTo (-75, 34, 200)", true));
    ghastEndKnobs.end = true;
    ghastEndKnobs.kept = false;
    const bot = standing();
    assert.throws(() => endUnderFire(bot, GAP, "a ghast's shot heard, 44 off", "goTo (-75, 34, 200)", true), (e: unknown) => walkEndedUnderFire(e));
    assert.doesNotThrow(() => endUnderFire(bot, GAP, "a ghast's shot heard, 44 off", "goTo (-75, 34, 200)", false), "the next walk: on as before");
  } finally {
    ghastEndKnobs.end = true;
    ghastEndKnobs.kept = true;
  }
});

/**
 * goTo's walk (runGoalOrBridge) from a stand where a walk ended under the fire, west over a gap of 12 (stone floor at y 4, lava at
 * y 3 under x 3..14), a ghast's fireball coming at the bot (the verdict's "a fireball coming"): the walk ends there with the
 * refusal and no step (kept); with `kept` off it goes on by its own way (`run`, then the plan with bridges) as before.
 */
function channelBot(said: string[]): Bot {
  const blocks: Record<string, string> = {};
  for (let x = -5; x <= 20; x++) for (let z = -3; z <= 3; z++) blocks[`${x},4,${z}`] = x >= 3 && x <= 14 ? "air" : "stone";
  for (let x = 3; x <= 14; x++) for (let z = -3; z <= 3; z++) blocks[`${x},3,${z}`] = "lava";
  const blockAt = (p: Vec3): { name: string; boundingBox: string } => {
    const name = blocks[`${p.x},${p.y},${p.z}`] ?? (p.y <= 0 ? "stone" : "air");
    return { name, boundingBox: ["air", "lava", "water"].includes(name) ? "empty" : "block" };
  };
  function* noPath(): Generator<{ result: { status: string; path: never[] } }> {
    yield { result: { status: "noPath", path: [] } };
  }
  return {
    entity: { position: new Vec3(0.5, 5, 0.5) },
    health: 20,
    entities: { 7: { id: 7, name: "fireball", position: new Vec3(20.5, 9, 0.5), velocity: new Vec3(-1, -0.2, 0) } },
    inventory: { items: () => [{ name: "netherrack", count: 64 }] },
    blockAt,
    pathfinder: { movements: {}, getPathFromTo: () => noPath() },
    emit: (event: string, what: string) => void (event === "lava_bridge" && said.push(what))
  } as unknown as Bot;
}
const goal = { heuristic: () => 0, isEnd: () => false } as unknown as Parameters<typeof runGoalOrBridge>[1];

test("24b4: goTo's next walk from that stand under the same fire ends there with no step; with `kept` off, on by its own way", async () => {
  try {
    for (const kept of [true, false]) {
      ghastEndKnobs.kept = kept;
      const said: string[] = [];
      const bot = channelBot(said);
      const gap: LavaGap = { shore: new Vec3(2, 5, 0), dir: new Vec3(1, 0, 0), length: 12, span: 12, far: new Vec3(15, 5, 0) };
      // The walk that went back ended here (its stand marked).
      assert.throws(() => endUnderFire(bot, gap, "a fireball coming, 20 off", "goTo (18.5, 0.5)", true), (e: unknown) => walkEndedUnderFire(e));
      const runs: string[] = [];
      const run = async (_c: unknown, _g: unknown, _ms: number, what: string): Promise<number> => {
        runs.push(what);
        throw new ActionError("unreachable", "goTo (18.5, 0.5): no path");
      };
      const ctx = { bot, signal: new AbortController().signal } as unknown as Parameters<typeof runGoalOrBridge>[0];
      let thrown: unknown = null;
      await runGoalOrBridge(ctx, goal, 30000, "goTo (18.5, 0.5)", { x: 18.5, z: 0.5 }, run as never).catch((e: unknown) => {
        thrown = e;
      });
      assert.ok(thrown instanceof ActionError && thrown.code === "unreachable");
      assert.match(said.join(" | "), /a lava gap of 12 on the way, no bridge: a fireball coming, \d+ off/);
      if (kept) {
        assert.equal(walkEndedUnderFire(thrown), true);
        assert.match((thrown as ActionError).message, /^goTo \(18\.5, 0\.5\): the way on goes over a lava bridge of 12 from \(2, 5, 0\), not now: a fireball coming, \d+ off$/);
        assert.deepEqual(runs, [], "no step of its own plan");
      } else {
        assert.equal(walkEndedUnderFire(thrown), false);
        assert.deepEqual(runs, ["goTo (18.5, 0.5)"], "on by its own plan (the line)");
      }
    }
  } finally {
    ghastEndKnobs.kept = true;
  }
});
