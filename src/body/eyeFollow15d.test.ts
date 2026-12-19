// Round 15d: the look after a thrown eye of ender (cosmetics.ts followEntity, asked for by use.ts's throw, its knob
// eyeLookKnobs). The pure parts on an eye's flight as the game flies it (12 blocks toward the stronghold and 8 up,
// its position sent every 4 ticks), and the presenter on mineflayer's own physics (the rig of
// cosmetics.test.ts): the sent look follows the eye from where it leaves the body, at a player's turn, back to the
// asked look once it is gone; cut for good by an action, a reflex, a danger, keys held; nothing of the bot changed.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Vec3 } from "vec3";
import {
  FOLLOW_NEAR,
  FOLLOW_PITCH_MAX,
  FOLLOW_YAW_MAX,
  HOLD_MS,
  cosmeticsReport,
  cosmeticsRotations,
  followEntity,
  followStep,
  followTarget,
  rotationGap,
  rotationToward,
  setCosmetics,
  stopFollowing,
  wrapDeg,
  type Rotation
} from "./cosmetics";
import { eyeLookKnobs } from "./use";
import { physicsRig as rig, type Rig } from "./testing/physicsRig";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const LOOKS = new Set(["look", "position_look"]);

/**
 * An eye of ender's flight, tick by tick, as the game flies it: thrown at `from` (the
 * thrower's middle), toward a stronghold point `to` (more than 12 off: 12 blocks that way and 8 up; nearer: the point at
 * y 0), from standing still, for 80 ticks.
 */
function eyeFlight(from: Vec3, to: { x: number; z: number }, ticks = 80): Vec3[] {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  const tx = d > 12 ? from.x + (dx / d) * 12 : to.x;
  const tz = d > 12 ? from.z + (dz / d) * 12 : to.z;
  const ty = d > 12 ? from.y + 8 : 0;
  let p = from.clone();
  let v = new Vec3(0, 0, 0);
  const out = [p.clone()];
  for (let i = 0; i < ticks; i++) {
    const n = p.plus(v);
    const h = Math.hypot(v.x, v.z);
    const f = Math.hypot(tx - n.x, tz - n.z);
    const a = Math.atan2(tz - n.z, tx - n.x);
    let s = h + 0.0025 * (f - h);
    let vy = v.y;
    if (f < 1) {
      s *= 0.8;
      vy *= 0.8;
    }
    const j = p.y < ty ? 1 : -1;
    v = new Vec3(Math.cos(a) * s, vy + (j - vy) * 0.015, Math.sin(a) * s);
    p = n;
    out.push(p.clone());
  }
  return out;
}

/** The angle (the larger of yaw and pitch) between a look and the look from `eyes` at `point`. */
function offBy(look: Rotation, eyes: Vec3, point: Vec3): number {
  return rotationGap(look, rotationToward(eyes, point, look.yaw));
}

describe("15d: the follow's pure parts", () => {
  test("followTarget: nothing while the point is in the body; the yaw near the one given, the pitch within 80", () => {
    const eyes = new Vec3(0.5, 65.62, 0.5);
    // Thrown, the eye starts at the thrower's middle: not looked at.
    assert.equal(followTarget(eyes, new Vec3(0.5, 64.9, 0.5), 0), null);
    assert.equal(followTarget(eyes, eyes.offset(FOLLOW_NEAR - 0.01, 0, 0), 0), null);
    // East is the game's yaw -90; given near 300, its equivalent 270.
    const east = followTarget(eyes, eyes.offset(5, 0, 0), 300);
    assert.ok(east && Math.abs(east.yaw - 270) < 1e-9 && Math.abs(east.pitch) < 1e-9, JSON.stringify(east));
    // Straight up: within 80.
    const up = followTarget(eyes, eyes.offset(0.01, 9, 0), 0);
    assert.ok(up && up.pitch === -80, JSON.stringify(up));
  });

  test("followStep: held without a target; a run-up, then at most 12° and 8° a tick; the short way round", () => {
    const from = { yaw: 0, pitch: 0 };
    assert.deepEqual(followStep(from, null, 500), from);
    const first = followStep(from, { yaw: -120, pitch: -40 }, 0);
    assert.ok(Math.abs(first.yaw + FOLLOW_YAW_MAX * 0.3) < 1e-9 && Math.abs(first.pitch + FOLLOW_PITCH_MAX * 0.3) < 1e-9, JSON.stringify(first));
    const later = followStep(from, { yaw: -120, pitch: -40 }, 400);
    assert.ok(Math.abs(later.yaw + FOLLOW_YAW_MAX) < 1e-9 && Math.abs(later.pitch + FOLLOW_PITCH_MAX) < 1e-9, JSON.stringify(later));
    // Near the target: a share of what is left, never past it.
    const near = followStep({ yaw: 10, pitch: 5 }, { yaw: 12, pitch: 4 }, 400);
    assert.ok(near.yaw > 10 && near.yaw < 12 && near.pitch < 5 && near.pitch > 4, JSON.stringify(near));
    assert.ok(followStep({ yaw: 170, pitch: 0 }, { yaw: -170, pitch: 0 }, 400).yaw > 170, "over 180, not back round");
  });

  test("along an eye's flight (sent every 4 ticks): no turn while it is in the body, then after it within a few degrees, never faster than the caps", () => {
    const eyes = new Vec3(0.5, 65.62, 0.5);
    // Looking south (yaw 0), a little up as the throw looks; the stronghold east-north-east, 900 off.
    let look: Rotation = { yaw: 0, pitch: -11.5 };
    const flight = eyeFlight(new Vec3(0.5, 64.9, 0.5), { x: 850, z: -300 });
    let seen = flight[0];
    let firstTurn: number | null = null;
    let fastest = 0;
    const late: number[] = [];
    for (let tick = 1; tick < flight.length; tick++) {
      // The client gets the eye's position every 4 ticks (its tracker's interval).
      if (tick % 4 === 0) seen = flight[tick];
      const next = followStep(look, followTarget(eyes, seen.offset(0, 0.125, 0), look.yaw), tick * 50);
      fastest = Math.max(fastest, Math.abs(wrapDeg(next.yaw - look.yaw)), Math.abs(next.pitch - look.pitch));
      if (firstTurn === null && rotationGap(next, look) > 1e-9) firstTurn = tick;
      look = next;
      if (tick >= 30) late.push(offBy(look, eyes, flight[tick].offset(0, 0.125, 0)));
    }
    assert.ok(firstTurn !== null && firstTurn >= 4, `the first turn at tick ${firstTurn}`);
    assert.ok(eyes.distanceTo(flight[firstTurn! - (firstTurn! % 4)].offset(0, 0.125, 0)) >= FOLLOW_NEAR, "turned only once the eye was out of the body");
    assert.ok(fastest <= FOLLOW_YAW_MAX + 1e-9, `the fastest turn a tick ${fastest.toFixed(2)}°`);
    // From tick 30 (1.5 s) to its end: on the eye within the tracker's lag.
    const worst = Math.max(...late);
    const mean = late.reduce((s, x) => s + x, 0) / late.length;
    assert.ok(worst < 6 && mean < 2, `off the eye from tick 30: worst ${worst.toFixed(2)}°, mean ${mean.toFixed(2)}°`);
    // It ended turned toward the stronghold's side (east, the game's yaw about -90) and up.
    const end = flight[flight.length - 1];
    assert.ok(Math.abs(wrapDeg(look.yaw - rotationToward(eyes, end, 0).yaw)) < 3 && look.pitch < -20, JSON.stringify(look));
  });
});

/** A made-up eye entity in the rig's world that flies `flight` from the next physics tick, sent every 4 ticks; gone after the flight. */
function flyEye(r: Rig, id: number, flight: Vec3[]): { tick: () => number; truth: () => Vec3; gone: Promise<void> } {
  const entities = r.bot.entities as unknown as Record<number, { id: number; name: string; type: string; position: Vec3; height: number }>;
  entities[id] = { id, name: "eye_of_ender", type: "other", position: flight[0].clone(), height: 0.25 };
  let i = 0;
  let resolveGone!: () => void;
  const gone = new Promise<void>((resolve) => (resolveGone = resolve));
  const onTick = (): void => {
    i++;
    if (i >= flight.length) {
      delete entities[id];
      r.bot.removeListener("physicsTick", onTick);
      resolveGone();
      return;
    }
    if (i % 4 === 0 && entities[id]) entities[id].position = flight[i].clone();
  };
  r.bot.on("physicsTick", onTick);
  return { tick: () => i, truth: () => flight[Math.min(i, flight.length - 1)], gone };
}

/** The throw's own packets as useItemTraced writes them: the use, then 150 ms later the release. */
async function throwPackets(r: Rig): Promise<void> {
  r.bot._client.write("use_item", { hand: 0, sequence: 1, rotation: { x: 0, y: -11.5 } });
  await sleep(150);
  r.bot._client.write("block_dig", { status: 5, location: new Vec3(0, 0, 0), face: 0, sequence: 0 });
}

const EYES = new Vec3(0.5, 65.62, 0.5);
/** East-north-east, 900 off: from the rig's look south, a turn of about 110°. */
const STRONGHOLD = { x: 850, z: -300 };

describe("15d: the follow on mineflayer's physics", { concurrency: true }, () => {
  test("the sent look follows the thrown eye at a player's turn, the bot's own look untouched, and back once it is gone", async () => {
    const r = rig();
    try {
      r.host.program = true;
      await r.bot.look(r.bot.entity.yaw, 0.2, true);
      await sleep(300);
      const asked = cosmeticsRotations(r.bot)?.intended as Rotation;
      const own = { yaw: r.bot.entity.yaw, pitch: r.bot.entity.pitch };
      await throwPackets(r);
      const flight = eyeFlight(new Vec3(0.5, 64.9, 0.5), STRONGHOLD);
      const eye = flyEye(r, 77, flight);
      assert.equal(followEntity(r.bot, 77, "a thrown eye"), true);
      const from = r.sent.length;
      // Each tick's look after the presenter's step (its own physicsTick listener runs first): what goes out with that
      // tick's packet. (mineflayer's timer runs two ticks at once now and then, so a packet can carry two ticks' turn.)
      const samples: Array<{ tick: number; look: Rotation; truth: Vec3 }> = [];
      const onTick = (): void => {
        const now = cosmeticsRotations(r.bot);
        const look = now?.presented ?? now?.server;
        if (look) samples.push({ tick: eye.tick(), look: { ...look }, truth: eye.truth().offset(0, 0.125, 0) });
      };
      r.bot.on("physicsTick", onTick);
      await eye.gone;
      const goneAt = r.sent.length;
      await sleep(1500);
      r.bot.removeListener("physicsTick", onTick);
      const looks = r.sent.slice(from).filter((p) => LOOKS.has(p.name)).map((p) => ({ yaw: p.params.yaw as number, pitch: p.params.pitch as number }));
      // The turn a tick: at most the follow's 12° (and 18° on the way back, the presenter's own); every look sent is one of them.
      let fastestFollow = 0;
      let fastestBack = 0;
      for (let i = 1; i < samples.length; i++) {
        const d = rotationGap(samples[i].look, samples[i - 1].look);
        if (samples[i].tick < flight.length - 1) fastestFollow = Math.max(fastestFollow, d);
        else fastestBack = Math.max(fastestBack, d);
      }
      const strays = looks.filter((l) => !samples.some((s) => rotationGap(s.look, l) < 1e-3) && rotationGap(l, asked) > 1e-3);
      // The flight's later half on the eye; the turn never a snap (back at most 18° a tick, the presenter's own).
      const late = samples.filter((s) => s.tick >= 30 && s.tick < flight.length - 1).map((s) => offBy(s.look, EYES, s.truth));
      const worst = Math.max(...late);
      const turned = Math.max(...samples.map((s) => rotationGap(s.look, asked)));
      assert.ok(late.length > 30, `${late.length} samples`);
      assert.ok(worst < 8, `off the eye from tick 30: worst ${worst.toFixed(1)}°`);
      assert.ok(turned > 60, `turned ${turned.toFixed(0)}° from the asked look`);
      assert.ok(fastestFollow <= FOLLOW_YAW_MAX + 1e-6 && fastestBack <= 18 + 1e-6, `the fastest turn a tick ${fastestFollow.toFixed(1)}° following, ${fastestBack.toFixed(1)}° back`);
      assert.deepEqual(strays, [], "every look sent is a tick's look");
      // The run-up: the first turn's tick is a third of the most.
      const firstTurn = samples.findIndex((s, i) => i > 0 && rotationGap(s.look, samples[i - 1].look) > 1e-6);
      assert.ok(firstTurn > 0 && rotationGap(samples[firstTurn].look, samples[firstTurn - 1].look) <= FOLLOW_YAW_MAX * 0.3 + 1e-6, `the first turn ${firstTurn > 0 ? rotationGap(samples[firstTurn].look, samples[firstTurn - 1].look).toFixed(1) : "none"}°`);
      // Before the eye left the body nothing turned: the first looks are the asked one.
      const early = samples.filter((s) => s.tick <= 3);
      assert.ok(early.length > 0 && early.every((s) => rotationGap(s.look, asked) < 1e-3), JSON.stringify(early.slice(0, 3)));
      // Gone: the follow ended so, and the look is back on the asked one, eased (no change of over 18° a tick).
      const back = r.sent.slice(goneAt).filter((p) => LOOKS.has(p.name));
      const end = cosmeticsRotations(r.bot);
      assert.ok(end?.server && rotationGap(end.server, asked) < 1e-3, `back on the asked look: ${JSON.stringify(end)}`);
      assert.ok(back.length > 0);
      assert.match(cosmeticsReport(r.bot)?.follows.at(-1) ?? "", /^a thrown eye: gone, presented \d+ ms$/);
      assert.ok((cosmeticsReport(r.bot)?.ticks.follow ?? 0) > 50);
      // Nothing of the bot itself: its position and its own look as before.
      assert.ok(r.bot.entity.position.distanceTo(new Vec3(0.5, 64, 0.5)) < 1e-6);
      assert.deepEqual({ yaw: r.bot.entity.yaw, pitch: r.bot.entity.pitch }, own);
    } finally {
      r.end();
    }
  });

  const CUTS: Array<[string, (r: Rig) => void, RegExp]> = [
    ["an action (a place)", (r) => r.bot._client.write("block_place", { location: new Vec3(1, 63, 1), direction: 1, hand: 0, cursorX: 0.5, cursorY: 1, cursorZ: 0.5, insideBlock: false, sequence: 2 }), /cut: an action \(block_place\)/],
    ["a reflex", (r) => (r.host.reflex = true), /cut: a reflex/],
    ["a fight", (r) => (r.host.fight = true), /cut: fighting/],
    ["a danger at hand", (r) => (r.host.hazard = "a zombie 9 off"), /cut: a zombie 9 off/],
    ["keys held", (r) => r.bot.setControlState("sneak", true), /cut: keys held/]
  ];
  for (const [what, cut, words] of CUTS) {
    test(`cut by ${what}: at once and for good, while the eye still flies`, async () => {
      const r = rig();
      try {
        r.host.program = true;
        await sleep(300);
        await throwPackets(r);
        const eye = flyEye(r, 78, eyeFlight(new Vec3(0.5, 64.9, 0.5), STRONGHOLD));
        followEntity(r.bot, 78, "a thrown eye");
        while (eye.tick() < 30) await sleep(50);
        assert.equal(cosmeticsRotations(r.bot)?.mode, "follow");
        cut(r);
        // The host's danger is asked at most every 250 ms.
        await sleep(400);
        assert.match(cosmeticsReport(r.bot)?.follows.at(-1) ?? "", words);
        // Whatever cut it lets go again: the follow does not come back while the eye flies on.
        r.host.reflex = false;
        r.host.fight = false;
        r.host.hazard = null;
        r.bot.setControlState("sneak", false);
        const from = r.sent.length;
        await eye.gone;
        assert.notEqual(cosmeticsRotations(r.bot)?.mode, "follow");
        const after = r.sent.slice(from).filter((p) => LOOKS.has(p.name));
        const asked = cosmeticsRotations(r.bot)?.intended as Rotation;
        // An action, a reflex, a fight: the exact look at once and held; a danger or keys: eased back to it.
        if (/action|reflex|fight/.test(what)) assert.ok(after.every((p) => rotationGap({ yaw: p.params.yaw as number, pitch: p.params.pitch as number }, asked) < 1e-3), `${what}: exact after the cut`);
        else assert.ok(rotationGap(cosmeticsRotations(r.bot)?.server as Rotation, asked) < 1e-3, `${what}: back on the asked look`);
        assert.equal(cosmeticsReport(r.bot)?.follows.length, 1);
      } finally {
        r.end();
      }
    });
  }

  test("the hand the server still shows in use from the throw (vanilla's eye starts a use) holds nothing back; a use after it cuts", async () => {
    const r = rig();
    try {
      r.host.program = true;
      await sleep(300);
      await throwPackets(r);
      // The server's echo of the throw's use: the hand active in the bot's metadata (living_entity_flags, bit 1).
      const at = (r.bot.registry.entitiesByName.player as unknown as { metadataKeys: string[] }).metadataKeys.indexOf("living_entity_flags");
      const meta: unknown[] = [];
      meta[at] = 1;
      (r.bot.entity as unknown as { metadata: unknown[] }).metadata = meta;
      const eye = flyEye(r, 80, eyeFlight(new Vec3(0.5, 64.9, 0.5), STRONGHOLD));
      followEntity(r.bot, 80, "a thrown eye");
      while (eye.tick() < 30) await sleep(50);
      assert.equal(cosmeticsRotations(r.bot)?.mode, "follow", "followed with the echo shown");
      meta[at] = 0;
      await sleep(200);
      assert.equal(cosmeticsRotations(r.bot)?.mode, "follow");
      // A use of its own: its packet cuts the follow, and the hand shown in use then keeps the look exact.
      r.bot._client.write("use_item", { hand: 0, sequence: 2, rotation: { x: 0, y: 0 } });
      meta[at] = 1;
      await sleep(200);
      assert.match(cosmeticsReport(r.bot)?.follows.at(-1) ?? "", /cut: an action \(use_item\)/);
      await sleep(HOLD_MS + 300);
      assert.equal(cosmeticsRotations(r.bot)?.mode, "exact");
      await eye.gone;
    } finally {
      r.end();
    }
  });

  test("without a follow the throw's hold stands (the look exact for HOLD_MS); the presenter off: no follow asked", async () => {
    const r = rig();
    try {
      r.host.program = true;
      await sleep(300);
      setCosmetics(r.bot, false);
      assert.equal(followEntity(r.bot, 79, "a thrown eye"), false);
      setCosmetics(r.bot, true);
      await throwPackets(r);
      flyEye(r, 79, eyeFlight(new Vec3(0.5, 64.9, 0.5), STRONGHOLD));
      await sleep(HOLD_MS - 300);
      assert.equal(cosmeticsRotations(r.bot)?.mode, "exact");
      assert.equal(cosmeticsReport(r.bot)?.ticks.follow, 0);
      // The asker's end: a follow asked late, stopped by its asker.
      followEntity(r.bot, 79, "a thrown eye");
      await sleep(600);
      stopFollowing(r.bot, 79, "the flight's watch over");
      assert.match(cosmeticsReport(r.bot)?.follows.at(-1) ?? "", /the flight's watch over/);
    } finally {
      r.end();
    }
  });

  test("the knob: on by default", () => {
    assert.equal(eyeLookKnobs.follow, true);
  });
});
