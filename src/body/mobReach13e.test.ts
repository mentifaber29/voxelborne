// Round 13e (docs/phases/13e.md): a hostile in the sword's reach is known to the reflexes, in view or not, in either profile
// (the owner, 2026-11-28: "Should mobs within sword reach count as known even without sight?" "Yes, within
// reach"). z11q-s6: a wither skeleton 1.4 off behind a wall's corner, its open part above the view, unknown to 12m's rule
// for its first second; its blow came first and pushed the bot off a fortress bridge's tip into the lava sea.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { lookToward } from "./aim";
import { Mutex, type ActionContext } from "./context";
import { listenForSounds } from "./hearing";
import { KEPT_MS, forgetMobs, howKnown, knownHostiles } from "./mobKnown";
import { OPEN, VANILLA, setPerception, type Perception } from "./perception";
import { Reflexes, type ReflexHost } from "./reflexes";
import { entityInSight, entityInView } from "./sight";
import { readSite } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { trackAttackers } from "./threats";
import { entityInReach } from "./vanilla";

const EAST = -Math.PI / 2;

/** A bot for the reflexes' tick on a world in memory, standing at `at` looking along `yaw`, `pitch`. */
function botOn(world: ReturnType<typeof siteWorld>, at: Vec3, yaw: number, pitch: number, dimension = "minecraft:overworld"): { bot: Bot; add: (id: number, name: string, p: Vec3, height?: number) => Entity } {
  const { on: _on, ...base } = siteBot(world, at) as unknown as Record<string, unknown>;
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "Test13e", position: at.clone(), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw, pitch, metadata: [], effects: {} };
  const bot = Object.assign(emitter, base, {
    entity: self,
    entities,
    username: "Test13e",
    game: { dimension, serverViewDistance: 10, minY: -64, height: 384 },
    health: 20,
    food: 20,
    foodSaturation: 5,
    oxygenLevel: 20,
    heldItem: null,
    usingHeldItem: false,
    targetDigBlock: null,
    currentWindow: null,
    isSleeping: false,
    time: { timeOfDay: 6000, day: 1, age: 6000 },
    inventory: { items: () => [], slots: [] },
    pathfinder: { setGoal: () => undefined, stop: () => undefined, isMoving: () => false, isMining: () => false, isBuilding: () => false, goal: null, movements: {} },
    controlState: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false },
    getControlState: () => false,
    setControlState: () => undefined,
    clearControlStates: () => undefined,
    look: async () => undefined,
    lookAt: async () => undefined,
    findBlock: () => null,
    _client: new EventEmitter()
  }) as unknown as Bot;
  listenForSounds(bot);
  trackAttackers(bot);
  forgetMobs(bot);
  const add = (id: number, name: string, p: Vec3, height = 1.95): Entity => {
    const e = { id, name, type: "hostile", position: p.clone(), velocity: new Vec3(0, 0, 0), height, width: 0.6, metadata: [], isValid: true } as unknown as Entity;
    entities[id] = e;
    return e;
  };
  return { bot, add };
}

/** 12m's scene: a stone floor at y 63 (x -12 to 20, z -8 to 8), a wall one thick at x 6 (y 64 to 67, z -2 to 2); the bot at (3.5, 64, 0.5) facing east. */
function wallScene(perception: Perception): ReturnType<typeof botOn> {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = -8; z <= 8; z++) rows.push([63, z, [[0, 33, 1]]]);
  for (let y = 64; y <= 67; y++) for (let z = -2; z <= 2; z++) rows.push([y, z, [[0, 18, 0], [18, 1, 1], [19, 14, 0]]]);
  const fixture = { name: "wall13e", dim: "overworld", kept: { x0: -12, x1: 20, y0: 63, y1: 67, z0: -8, z1: 8 }, from: "test", palette: ["minecraft:air", "minecraft:stone"], rows };
  const world = siteWorld(fixture as never, (_x, y) => (y < 63 ? "minecraft:stone" : "minecraft:air"), 1);
  const scene = botOn(world, new Vec3(3.5, 64, 0.5), EAST, 0);
  setPerception(scene.bot, perception);
  return scene;
}

function host(bot: Bot): ReflexHost {
  const activity = { fighting: false };
  return {
    bot,
    context: (signal: AbortSignal): ActionContext => ({ bot, signal, hand: new Mutex(), activity }) as ActionContext,
    interrupt: () => false,
    busy: false,
    activity,
    addEvent: () => undefined,
    msSinceDamage: () => 60000
  };
}

/** The tick's decision (12m's harness): the reaction it starts, its takeOver and preempt caught, the reaction not run. */
async function tickOnce(bot: Bot): Promise<{ reaction: string | null; why: string }> {
  const reflexes = new Reflexes(host(bot));
  const r = reflexes as unknown as { tick: () => Promise<void>; timer: unknown; takeOver: unknown; preempt: unknown };
  let started: { name: string; why: string } | null = null;
  const caught = (name: string, why: string): Promise<void> => {
    started ??= { name, why };
    return Promise.resolve();
  };
  r.takeOver = caught;
  r.preempt = caught;
  r.timer = 1;
  await r.tick();
  r.timer = null;
  reflexes.stop();
  const s = started as { name: string; why: string } | null;
  return { reaction: s?.name ?? null, why: s?.why ?? "" };
}

test("13e z11q-s6 on the bridge's tip: the wither skeleton 1.4 off behind the wall's corner, in the sword's reach and its open part out of the view, is known by its reach", () => {
  const world = siteWorld(readSite("12t-z11q-s6-bridge"), () => "minecraft:air");
  const at = new Vec3(742.5, 73, 1237.5);
  const skeletonAt = new Vec3(743.3, 74, 1238.6);
  // The look level, as the model's goTo walked it (the run): toward the skeleton, and toward the goal back along the bridge
  // (755, 75, 1301). 12t: its body hidden by the corner up to 1.5 over its feet, the part above above the view's 35 up.
  const eyes = at.offset(0, 1.62, 0);
  for (const [what, look] of [
    ["level toward it", { yaw: lookToward(eyes, skeletonAt.offset(0, 1.5, 0)).yaw, pitch: 0 }],
    ["level toward the goal", { yaw: lookToward(eyes, new Vec3(755, 76.6, 1301)).yaw, pitch: 0 }]
  ] as const) {
    for (const profile of [VANILLA, OPEN]) {
      const { bot, add } = botOn(world, at, look.yaw, look.pitch, "minecraft:the_nether");
      setPerception(bot, profile);
      const skeleton = add(34016, "wither_skeleton", skeletonAt, 2.4);
      assert.equal(entityInView(bot, skeleton), false, `${what}: 12m's view does not have it (the corner, the frustum)`);
      assert.equal(entityInSight(bot, skeleton), true, `${what}: the eyes' line all round does`);
      assert.equal(entityInReach(bot, skeleton).ok, true, `${what}: in the sword's reach`);
      assert.equal(howKnown(bot, skeleton), "reach", `${what} (${profile.mode}): known by its reach`);
      assert.deepEqual(knownHostiles(bot, 16).map((e) => e.id), [34016]);
    }
  }
});

for (const [label, profile] of [["open", OPEN], ["vanilla", VANILLA]] as const) {
  test(`13e the reach (${label}): a zombie 1.5 behind the bot in the open, silent, is known; one 3.6 behind is not; one 1.7 off behind a full wall is not; one that steps out of reach is kept 3 s`, () => {
    {
      const { bot, add } = wallScene(profile);
      const near = add(71, "zombie", new Vec3(2.0, 64, 0.5));
      const far = add(72, "zombie", new Vec3(-0.1, 64, 0.5));
      assert.equal(entityInView(bot, near), false, "behind the bot: out of the view");
      assert.equal(howKnown(bot, near), "reach", "1.5 behind, in the sword's reach");
      assert.equal(entityInReach(bot, far).ok, false, "3.6 behind: beyond the reach");
      assert.equal(howKnown(bot, far), null, "beyond the reach, silent: unknown as in 12m");
      // Out of reach behind the bot (it stepped back): kept as a sight is.
      const t0 = Date.now() + 100;
      howKnown(bot, near, t0);
      near.position = new Vec3(-0.5, 64, 0.5);
      assert.equal(howKnown(bot, near, t0 + 1000), "kept", "a second after: kept");
      assert.equal(howKnown(bot, near, t0 + KEPT_MS + 200), null, "after KEPT_MS: unknown");
    }
    {
      const { bot, add } = wallScene(profile);
      // The bot right at the wall (x 6, y 64 to 67), the zombie just beyond it: its box 1.7 from the eyes.
      bot.entity.position = new Vec3(5.5, 64, 0.5);
      const walled = add(73, "zombie", new Vec3(7.5, 64, 0.5));
      assert.ok(Math.abs(7.2 - 5.5) < 3, "its box within the reach's 3 of the eyes");
      assert.equal(entityInReach(bot, walled).ok, false, "behind a full wall: no line, not in reach");
      assert.equal(howKnown(bot, walled), null, "unknown: 12m's wall rule stands");
    }
  });

  test(`13e the tick (${label}): the unarmed flight from a zombie 1.5 behind the bot at once, before any blow; none from one 1.7 off behind the wall`, async () => {
    {
      const { bot, add } = wallScene(profile);
      add(81, "zombie", new Vec3(2.0, 64, 0.5));
      const r = await tickOnce(bot);
      assert.ok(r.reaction !== null && /zombie/.test(r.why), `in reach behind the bot: ${r.reaction} ${r.why}`);
    }
    {
      const { bot, add } = wallScene(profile);
      bot.entity.position = new Vec3(5.5, 64, 0.5);
      add(82, "zombie", new Vec3(7.5, 64, 0.5));
      const r = await tickOnce(bot);
      assert.equal(r.reaction, null, `behind the wall: ${r.reaction} ${r.why}`);
    }
  });
}
