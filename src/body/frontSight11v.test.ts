// Round 11v (docs/phases/11v.md): endermen seen in front only (the view's frustum), the stare's eyes in sight, the turn
// at a hand's speed (no snap), the look round, and the face point of an enderman out of sight (heard, not tracked).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { aim, installLookFirst, lookAngle, turnSteps, wrapRad, type Look } from "./aim";
import { FACE_AT_HAND, facePoint } from "./endermanFight";
import { endermenInSight, lookOffEyes, ENDERMAN_RANGE } from "./endermen";
import { CALM_TURN_DEG_PER_TICK, SWEEP_DEG, SWEEP_DEG_PER_TICK, seenInFront, sweepHorizon, turnToward } from "./frontSight";
import { listenForSounds } from "./hearing";
import { loneFarEnderman, type SeenEnderman } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { VIEW_HALF_H_DEG, VIEW_HALF_V_DEG, entityInSight, entityInView, inFrustum } from "./sight";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { provoke } from "./threats";
import type { ActionContext } from "./context";

const DEG = Math.PI / 180;
/** mineflayer's yaw for a look east (+x): forward (-sin yaw, 0, -cos yaw). */
const EAST = -Math.PI / 2;

/** A point at `yawOff` degrees to the right of the look and `up` degrees up, `d` blocks from the eye (camera frame). */
function pointOff(eye: Vec3, look: Look, yawOff: number, up: number, d = 10): Vec3 {
  const yaw = look.yaw - yawOff * DEG;
  const pitch = look.pitch + up * DEG;
  return eye.offset(-Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, -Math.cos(yaw) * Math.cos(pitch) * d);
}

test("the frustum of a player's default view: FOV 70 at 16:9, 35 up and down, 51.2 to either side", () => {
  assert.equal(VIEW_HALF_V_DEG, 35);
  assert.ok(Math.abs(VIEW_HALF_H_DEG - 51.22) < 0.01, `${VIEW_HALF_H_DEG}`);
  const eye = new Vec3(0.5, 65.62, 0.5);
  const look: Look = { yaw: EAST, pitch: 0 };
  assert.equal(inFrustum(eye, look, pointOff(eye, look, 0, 0)), true, "straight ahead");
  assert.equal(inFrustum(eye, look, pointOff(eye, look, 50, 0)), true, "50 to the right");
  assert.equal(inFrustum(eye, look, pointOff(eye, look, -50, 0)), true, "50 to the left");
  assert.equal(inFrustum(eye, look, pointOff(eye, look, 53, 0)), false, "53 to the right: beside, out of view");
  assert.equal(inFrustum(eye, look, pointOff(eye, look, 90, 0)), false, "beside");
  assert.equal(inFrustum(eye, look, pointOff(eye, look, 180, 0)), false, "behind");
  assert.equal(inFrustum(eye, look, pointOff(eye, look, 0, 33)), true, "33 up");
  assert.equal(inFrustum(eye, look, pointOff(eye, look, 0, 37)), false, "37 up: above the screen");
  assert.equal(inFrustum(eye, look, pointOff(eye, look, 0, -37)), false, "37 down");
  // The screen's corner is cut: 45 to the right and 30 up is outside (the projection: 0.82 of 0.70 up).
  assert.equal(inFrustum(eye, look, pointOff(eye, look, 45, 30)), false, "the corner");
  assert.equal(inFrustum(eye, look, pointOff(eye, look, 45, 20)), true, "45 right, 20 up");
  // A look pitched up 30: a point 60 up straight ahead is in view, one level is 30 under the look's middle.
  const up: Look = { yaw: EAST, pitch: 30 * DEG };
  assert.equal(inFrustum(eye, up, pointOff(eye, { yaw: EAST, pitch: 0 }, 0, 60)), true, "60 up with the look 30 up");
  assert.equal(inFrustum(eye, up, pointOff(eye, { yaw: EAST, pitch: 0 }, 0, -10)), false, "10 down with the look 30 up");
  assert.equal(inFrustum(eye, look, eye.offset(0.01, 0, 0)), false, "inside the near plane");
});

// ---- a floor, a wall, endermen round the bot ---------------------------------------------------------------------

/** A stone floor at y 63 (x -10 to 30, z -6 to 6), a wall one thick at x 10 (y 64 to 68, z -4 to 4); the bot at (3.5, 64, 0.5) facing east. */
function scene(): { bot: Bot; client: EventEmitter; add: (id: number, x: number, z: number, y?: number) => Entity } {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = -6; z <= 6; z++) rows.push([63, z, [[0, 41, 1]]]);
  for (let y = 64; y <= 68; y++) for (let z = -4; z <= 4; z++) rows.push([y, z, [[0, 20, 0], [20, 1, 1], [21, 20, 0]]]);
  const fixture = { name: "wall", dim: "overworld", kept: { x0: -10, x1: 30, y0: 63, y1: 68, z0: -6, z1: 6 }, from: "test", palette: ["minecraft:air", "minecraft:stone"], rows };
  const world = siteWorld(fixture as never, (_x, y) => (y < 63 ? "minecraft:stone" : "minecraft:air"), 1);
  const bot = siteBot(world, new Vec3(3.5, 64, 0.5));
  (bot.entity as unknown as { yaw: number }).yaw = EAST;
  const client = new EventEmitter();
  (bot as unknown as { _client: unknown })._client = client;
  const entities: Record<number, Entity> = {};
  (bot as unknown as { entities: Record<number, Entity> }).entities = entities;
  const add = (id: number, x: number, z: number, y = 64): Entity => {
    const e = { id, name: "enderman", type: "hostile", position: new Vec3(x, y, z), height: 2.9, width: 0.6, metadata: [] } as unknown as Entity;
    entities[id] = e;
    return e;
  };
  return { bot, client, add };
}

test("an enderman counts as seen in front only, in the vanilla profile: not behind the bot, nor beside it, nor behind the wall; an angry one and the open profile as before", () => {
  const { bot, add } = scene();
  const front = add(1, 8.5, 0.5);
  const behindWall = add(2, 16.5, 0.5);
  const behind = add(3, -5.5, 0.5);
  const beside = add(4, 3.5, 9.5);
  setPerception(bot, VANILLA);
  assert.equal(entityInView(bot, front), true, "in front in the open");
  assert.equal(entityInView(bot, behindWall), false, "behind the wall in front");
  assert.equal(entityInSight(bot, behind), true, "behind the bot: the eyes' all-round sight has it");
  assert.equal(entityInView(bot, behind), false, "behind the bot: not on the screen");
  assert.equal(entityInView(bot, beside), false, "beside");
  assert.equal(seenInFront(bot, behind), false, "a calm one behind: not seen");
  const ids = (): number[] => endermenInSight(bot, ENDERMAN_RANGE).map((e) => e.id);
  assert.deepEqual(ids(), [1], "the watcher's and the hunt's list: only the one in front");
  // Turned round (west): the one behind is in front now.
  (bot.entity as unknown as { yaw: number }).yaw = EAST + Math.PI;
  assert.deepEqual(ids(), [3], "looking west");
  (bot.entity as unknown as { yaw: number }).yaw = EAST;
  // An angry one (provoked) behind the bot is known as before (it comes either way).
  provoke(bot, behind);
  assert.equal(seenInFront(bot, behind), true, "an angry one: as before");
  assert.deepEqual(ids().sort(), [1, 3]);
  setPerception(bot, OPEN);
  assert.equal(seenInFront(bot, beside), true, "the open profile: as before");
});

test("the walk toward a lone enderman: not toward one marked out of view", () => {
  const e = (id: number, distance: number, inView?: boolean): SeenEnderman => ({ id, position: { x: distance, y: 64, z: 0 }, distance, calm: true, crowd: 0, ...(inView === undefined ? {} : { inView }) });
  assert.equal(loneFarEnderman([e(1, 40, false)], []), null, "behind the bot");
  assert.equal(loneFarEnderman([e(1, 40, false), e(2, 60)], [])?.id, 2, "the one in front");
  assert.equal(loneFarEnderman([e(1, 40, true)], [])?.id, 1);
});

test("the face point of an enderman: where it is while seen or at hand; out of sight where it was heard, not where it walked behind the rock; the open profile where it is", () => {
  const { bot, client, add } = scene();
  setPerception(bot, VANILLA);
  listenForSounds(bot);
  const hidden = add(5, 16.5, 0.5);
  const last = new Vec3(9, 64, 3);
  assert.deepEqual(facePoint(bot, hidden, last), last, "behind the wall, not heard: the place seen last");
  // Heard at its place (the client plays its sound there), then it walks on behind the rock.
  client.emit("entity_sound_effect", { entityId: 5, sound: { data: { soundName: "minecraft:entity.enderman.ambient" } } });
  hidden.position = new Vec3(17.5, 64, 2.5);
  const heard = facePoint(bot, hidden, last);
  assert.ok(heard && heard.distanceTo(new Vec3(16.5, 64, 0.5)) < 1e-9, `the sound's place: ${heard}`);
  const seen = add(6, 8.5, 2.5);
  assert.ok(facePoint(bot, seen, last)?.equals(seen.position), "in sight: where it is");
  // At hand behind a block (a pillar at x 5): where it is (its blow and the shield's side).
  const stone = (bot.registry.blocksByName as Record<string, { defaultState: number }>).stone.defaultState;
  for (let y = 64; y <= 67; y++) (bot.world as unknown as { setBlockStateId: (p: Vec3, s: number) => void }).setBlockStateId(new Vec3(5, y, 0), stone);
  const atHand = add(7, 6.5, 0.5);
  assert.equal(entityInSight(bot, atHand), false, "behind the pillar");
  assert.ok(atHand.position.distanceTo(bot.entity.position) <= FACE_AT_HAND);
  assert.ok(facePoint(bot, atHand, last)?.equals(atHand.position), "at hand: where it is");
  setPerception(bot, OPEN);
  assert.ok(facePoint(bot, hidden, last)?.equals(hidden.position), "the open profile");
});

test("the eased turn: no tick over its speed, slow at its ends; a calm enderman's turn of 180 takes about a second, a forced look's one tick", () => {
  const from: Look = { yaw: 0, pitch: 0 };
  const to: Look = { yaw: Math.PI - 0.001, pitch: -0.2 };
  const steps = turnSteps(from, to, CALM_TURN_DEG_PER_TICK, true);
  let prev = from;
  const sizes = steps.map((s) => {
    const a = lookAngle(prev, s);
    prev = s;
    return a;
  });
  assert.ok(sizes.every((a) => a <= CALM_TURN_DEG_PER_TICK + 1e-6), `steps ${sizes.map((a) => a.toFixed(1)).join(" ")}`);
  assert.ok(steps.length >= 15 && steps.length <= 30, `${steps.length} ticks`);
  assert.ok(sizes[0] < sizes[Math.floor(sizes.length / 2)] / 2 && sizes[sizes.length - 1] < sizes[Math.floor(sizes.length / 2)] / 2, "eased in and out");
  assert.ok(lookAngle(steps[steps.length - 1], to) < 1e-6, "ends on the look asked");
  assert.equal(turnSteps(from, to, 180).length, 1, "a forced look's snap");
  // Linear (the default) as before.
  assert.equal(turnSteps({ yaw: 0.4, pitch: 0 }, { yaw: 0.4, pitch: -Math.PI / 2 }, 30).length, 3);
});

/** A bot whose ticks the test drives: its looks recorded (forced, one a tick), the look-first net on it. */
function tickBot(look: Look): { bot: Bot; looks: Look[]; tick: () => Promise<void> } {
  const looks: Look[] = [];
  const bot = Object.assign(new EventEmitter(), {
    _client: { write: () => undefined },
    entity: { position: new Vec3(0.5, 64, 0.5), yaw: look.yaw, pitch: look.pitch, onGround: true, eyeHeight: 1.62 },
    entities: {},
    getControlState: () => false,
    world: { raycast: () => null }
  }) as unknown as Bot;
  installLookFirst(bot);
  const write = (bot._client as unknown as { write: (n: string, p: Record<string, unknown>) => void }).write;
  const sendLook = (l: Look): void => write("look", { yaw: (Math.PI - l.yaw) / DEG, pitch: -l.pitch / DEG, onGround: true });
  sendLook(look);
  (bot as unknown as { look: (y: number, p: number, f?: boolean) => Promise<void> }).look = async (yaw, pitch) => {
    bot.entity.yaw = yaw;
    bot.entity.pitch = pitch;
    looks.push({ yaw, pitch });
    sendLook({ yaw, pitch });
  };
  const tick = async (): Promise<void> => {
    bot.emit("physicsTick");
    await new Promise((r) => setTimeout(r, 1));
  };
  return { bot, looks, tick };
}

test("turnToward: the look to an enderman behind the bot in steps of at most 12 degrees a tick, not in one", async () => {
  const { bot, looks, tick } = tickBot({ yaw: EAST, pitch: 0 });
  let done = false;
  const turn = turnToward(bot, new Vec3(-20, 66.2, 0.5)).then((n) => {
    done = true;
    return n;
  });
  for (let i = 0; i < 60 && !done; i++) await tick();
  const ticks = await turn;
  assert.ok(ticks >= 15, `${ticks} ticks`);
  let prev: Look = { yaw: EAST, pitch: 0 };
  for (const l of looks) {
    assert.ok(lookAngle(prev, l) <= CALM_TURN_DEG_PER_TICK + 1e-6, `a step of ${lookAngle(prev, l).toFixed(1)}`);
    prev = l;
  }
  const west = Math.PI / 2;
  assert.ok(Math.abs(((looks[looks.length - 1].yaw - west + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) < 0.01, "facing west at the end");
});

test("sweepHorizon: 270 degrees round at 4.5 a tick, level a little down, the other way the next time; stopped by the caller's rule", async () => {
  const { bot, looks, tick } = tickBot({ yaw: 0, pitch: -0.8 });
  const ctx = { bot, signal: new AbortController().signal } as unknown as ActionContext;
  const ticker = setInterval(() => void tick(), 2);
  try {
    const r = await sweepHorizon(ctx, () => null);
    assert.equal(r.turned, SWEEP_DEG);
    assert.equal(r.stoppedFor, null);
    let prev: Look = { yaw: 0, pitch: -0.8 };
    let yawTurned = 0;
    for (const l of looks) {
      assert.ok(lookAngle(prev, l) <= SWEEP_DEG_PER_TICK + 1e-6, `a step of ${lookAngle(prev, l).toFixed(2)}`);
      yawTurned += wrapRad(l.yaw - prev.yaw);
      prev = l;
    }
    assert.ok(Math.abs(yawTurned - SWEEP_DEG * DEG) < 0.01, `turned ${(yawTurned / DEG).toFixed(1)} one way`);
    assert.ok(Math.abs(prev.pitch + 5 * DEG) < 1e-6, "level, a little down");
    // The next one turns the other way; a rule that names something stops it at the next step.
    looks.length = 0;
    let asked = 0;
    const r2 = await sweepHorizon(ctx, () => (++asked >= 3 ? "an enderman to look at 30 blocks away" : null));
    assert.equal(r2.stoppedFor, "an enderman to look at 30 blocks away");
    assert.equal(r2.turned, 90, "two steps of 45");
    let back = 0;
    for (const l of looks) {
      back += wrapRad(l.yaw - prev.yaw);
      prev = l;
    }
    assert.ok(Math.abs(back + 90 * DEG) < 0.01, `the other way round: ${(back / DEG).toFixed(1)}`);
  } finally {
    clearInterval(ticker);
  }
});

test("lookOffEyes in the vanilla profile: its eyes behind a block: no look turned to it; in sight: down to its feet", async () => {
  const { bot, add } = scene();
  setPerception(bot, VANILLA);
  const looked: Vec3[] = [];
  (bot as unknown as { lookAt: (p: Vec3, f?: boolean) => Promise<void> }).lookAt = async (p) => void looked.push(p);
  (bot as unknown as { look: (y: number, p: number, f?: boolean) => Promise<void> }).look = async () => undefined;
  const hidden = add(8, 16.5, 0.5);
  await lookOffEyes(bot, hidden);
  assert.equal(looked.length, 0, "not through the wall");
  const open = add(9, 8.5, 0.5);
  await lookOffEyes(bot, open);
  assert.equal(looked.length, 1);
  assert.ok(Math.abs(looked[0].y - 64.1) < 1e-9, "at its feet");
});

test("aim with ease resolves as before when the look is there", async () => {
  const { bot } = tickBot({ yaw: 0, pitch: 0 });
  assert.equal(await aim(bot, 0, 0, { ease: true, settle: 0 }), 0);
});
