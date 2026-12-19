// Round 6g, the presenter (cosmetics.ts) on a bot made up in memory that runs mineflayer's own physics
// plugin (its look stepping, its packets, its lookAt waits) under the gaze guard, on a stone floor:
// the sent look on a diagonal grid walk, the exact look before every action, lookAt's timing, the
// look round, and what turns it off.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import {
  HOLD_MS,
  STILL_MS,
  cosmeticsReport,
  cosmeticsRotations,
  cosmeticsSetting,
  easeToward,
  glanceAt,
  glanceTurnMs,
  installCosmetics,
  lookAheadPoint,
  nextGlance,
  rotationGap,
  rotationToward,
  setCosmetics,
  waiting,
  wrapDeg,
  type Rotation
} from "./cosmetics";
import { physicsRig as rig, type Packet, type Rig } from "./testing/physicsRig";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

let seed = 1;
/** A seeded random for the pure tests. */
const rng = (): number => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

const LOOKS = new Set(["look", "position_look"]);
const rot = (p: Packet): Rotation => ({ yaw: p.params.yaw as number, pitch: p.params.pitch as number });
const lastLook = (packets: Packet[], before = packets.length): Rotation | null => {
  for (let i = before - 1; i >= 0; i--) if (LOOKS.has(packets[i].name)) return rot(packets[i]);
  return null;
};

/** An 8-connected grid way from (0,0) to (dx,dz), as the pathfinder's nodes (block centres). */
function gridWay(dx: number, dz: number): Vec3[] {
  const nodes: Vec3[] = [];
  let x = 0;
  let z = 0;
  // The pathfinder's moves: diagonal while both are left, then straight; mixed along the way.
  const steps = Math.max(dx, dz);
  for (let i = 1; i <= steps; i++) {
    const tx = Math.round((dx * i) / steps);
    const tz = Math.round((dz * i) / steps);
    x = tx;
    z = tz;
    nodes.push(new Vec3(x + 0.5, 64, z + 0.5));
  }
  return nodes;
}

/** Sum of the yaw's turns over the packets, degrees. */
function yawTravel(looks: Rotation[]): number {
  let sum = 0;
  for (let i = 1; i < looks.length; i++) sum += Math.abs(wrapDeg(looks[i].yaw - looks[i - 1].yaw));
  return sum;
}

/** How often the yaw's turn changes direction by a swing of more than `deg`. */
function swings(looks: Rotation[], deg = 2): number {
  let count = 0;
  let dir = 0;
  let run = 0;
  for (let i = 1; i < looks.length; i++) {
    const d = wrapDeg(looks[i].yaw - looks[i - 1].yaw);
    if (Math.abs(d) < 1e-6) continue;
    const s = Math.sign(d);
    if (s === dir) run += Math.abs(d);
    else {
      if (dir !== 0 && run > deg) count++;
      dir = s;
      run = Math.abs(d);
    }
  }
  return count;
}

async function untilStill(r: Rig, ms = 8000): Promise<void> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline && (r.bot.pathfinder.isMoving() || Math.hypot(r.bot.entity.velocity.x, r.bot.entity.velocity.z) > 0.001)) await sleep(50);
}

describe("6g presenter: pure parts", () => {
  test("wrapDeg, rotationToward and easeToward", () => {
    assert.equal(wrapDeg(190), -170);
    assert.equal(wrapDeg(-190), 170);
    assert.equal(wrapDeg(540), 180);
    // South (+z) is yaw 0, west (-x) 90, north 180 (the game's yaw).
    assert.ok(Math.abs(rotationToward(new Vec3(0, 0, 0), new Vec3(0, 0, 5), 0).yaw) < 1e-9);
    assert.ok(Math.abs(rotationToward(new Vec3(0, 0, 0), new Vec3(-5, 0, 0), 0).yaw - 90) < 1e-9);
    // Unwrapped near the yaw given.
    assert.ok(Math.abs(rotationToward(new Vec3(0, 0, 0), new Vec3(0, 0, 5), 720).yaw - 720) < 1e-9);
    // Up is a negative pitch.
    assert.ok(rotationToward(new Vec3(0, 0, 0), new Vec3(0, 3, 3), 0).pitch < -40);
    const e = easeToward({ yaw: 0, pitch: 0 }, { yaw: 100, pitch: 10 }, 0.2, 7, 0.1, 2);
    assert.equal(e.yaw, 7);
    assert.equal(e.pitch, 1);
    // The short way round.
    assert.ok(easeToward({ yaw: 170, pitch: 0 }, { yaw: -170, pitch: 0 }, 0.5, 30, 0.1, 2).yaw > 170);
  });

  test("lookAheadPoint: along the way, the last node when it is shorter", () => {
    const path = [new Vec3(1.5, 64, 1.5), new Vec3(2.5, 64, 2.5), new Vec3(3.5, 64, 2.5), new Vec3(4.5, 64, 3.5)];
    const a = lookAheadPoint(new Vec3(0.5, 64, 0.5), path, 3);
    assert.ok(a);
    assert.equal(a.along, 3);
    const end = lookAheadPoint(new Vec3(0.5, 64, 0.5), path, 30);
    assert.ok(end && end.point.equals(path[3]));
    assert.equal(lookAheadPoint(new Vec3(0, 64, 0), []), null);
  });

  test("a glance: an eased turn within its time, then held; slow turns", () => {
    seed = 7;
    const eyes = new Vec3(0.5, 65.62, 0.5);
    const g = nextGlance({ yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }, 1000, rng, { sound: null, mob: null }, eyes);
    assert.ok(g.turnMs >= 350 && g.turnMs <= 1600);
    assert.ok(g.until - g.startAt >= g.turnMs + 1500);
    assert.deepEqual(glanceAt(g, g.startAt), g.from);
    const done = glanceAt(g, g.startAt + g.turnMs);
    assert.ok(rotationGap(done, g.to) < 1e-9);
    // Within the look round's bounds.
    for (let i = 0; i < 200; i++) {
      const n = nextGlance({ yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }, 0, rng, { sound: null, mob: null }, eyes);
      assert.ok(Math.abs(wrapDeg(n.to.yaw)) <= 80.001, `yaw ${n.to.yaw}`);
      assert.ok(n.to.pitch >= -8 && n.to.pitch <= 24, `pitch ${n.to.pitch}`);
    }
    assert.equal(glanceTurnMs(90), 1200);
    // A sound gets a look, most of the time.
    let toSound = 0;
    for (let i = 0; i < 100; i++) if (nextGlance({ yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }, 0, rng, { sound: { what: "sound x", point: new Vec3(10, 65.6, 0.5) }, mob: null }, eyes).what === "sound x") toSound++;
    assert.ok(toSound > 40 && toSound < 80, `${toSound}`);
  });

  test("MC_COSMETICS: on by default, off under the test runner unless set, looks without the wander", () => {
    assert.deepEqual(cosmeticsSetting({}), { looks: true, wander: true });
    assert.deepEqual(cosmeticsSetting({ NODE_TEST_CONTEXT: "child-v8" }), { looks: false, wander: false });
    assert.deepEqual(cosmeticsSetting({ NODE_TEST_CONTEXT: "child-v8", MC_COSMETICS: "on" }), { looks: true, wander: true });
    assert.deepEqual(cosmeticsSetting({ MC_COSMETICS: "looks" }), { looks: true, wander: false });
    assert.deepEqual(cosmeticsSetting({ MC_COSMETICS: "off" }), { looks: false, wander: false });
    assert.throws(() => cosmeticsSetting({ MC_COSMETICS: "maybe" }), /MC_COSMETICS/);
  });

  test("off: nothing is installed, the client's write is mineflayer's own", () => {
    const bot = Object.assign(new EventEmitter(), { _client: { write: () => undefined } }) as unknown as Bot;
    const write = bot._client.write;
    const prev = process.env.MC_COSMETICS;
    process.env.MC_COSMETICS = "off";
    try {
      assert.equal(installCosmetics(bot, { programRunning: () => false, reflexActive: () => false, fighting: () => false }), false);
    } finally {
      if (prev === undefined) delete process.env.MC_COSMETICS;
      else process.env.MC_COSMETICS = prev;
    }
    assert.equal(bot._client.write, write);
  });
});

describe("6g presenter on mineflayer's physics", { concurrency: true }, () => {
  test("a diagonal grid walk: the asked look zigzags, the sent one follows the way's heading", async () => {
    const off = rig({ cosmetics: false });
    const on = rig();
    try {
      await sleep(300);
      const way = gridWay(12, 5);
      const heading = rotationToward(new Vec3(0.5, 64, 0.5), new Vec3(12.5, 64, 5.5), 0).yaw;
      const fromOn = on.sent.length;
      const fromOff = off.sent.length;
      off.walk(way.map((v) => v.clone()));
      on.walk(way.map((v) => v.clone()));
      await Promise.all([untilStill(off), untilStill(on)]);
      const sentOn = on.sent.slice(fromOn).filter((p) => LOOKS.has(p.name)).map(rot);
      const sentOff = off.sent.slice(fromOff).filter((p) => LOOKS.has(p.name)).map(rot);
      // The middle of the walk (after the first turn, before the end).
      const mid = (looks: Rotation[]): Rotation[] => looks.slice(Math.floor(looks.length * 0.3), Math.floor(looks.length * 0.8));
      // A swing: the turn going one way by more than 8°, then the other (the zigzag's are some 40°;
      // what is left with the presenter is a drift of a few degrees over seconds).
      const zigOff = swings(mid(sentOff), 8);
      const zigOn = swings(mid(sentOn), 8);
      const rate = (looks: Rotation[]): number => Math.max(...looks.slice(1).map((r, i) => Math.abs(wrapDeg(r.yaw - looks[i].yaw))));
      const devOn = Math.max(...mid(sentOn).map((r) => Math.abs(wrapDeg(r.yaw - heading))));
      const travelOn = yawTravel(mid(sentOn));
      const travelOff = yawTravel(mid(sentOff));
      assert.ok(zigOff >= 3, `without the presenter the look swings (${zigOff} swings, ${travelOff.toFixed(0)}° of turning)`);
      assert.equal(zigOn, 0, `with it no zigzag: ${zigOn} swings`);
      assert.ok(rate(mid(sentOn)) < 2.5 && rate(mid(sentOff)) > 6, `the fastest turn a packet: ${rate(mid(sentOn)).toFixed(1)}° with, ${rate(mid(sentOff)).toFixed(1)}° without`);
      assert.ok(devOn <= 6, `within 6° of the way's heading: ${devOn.toFixed(1)}°`);
      assert.ok(travelOn < travelOff / 3, `turning ${travelOn.toFixed(0)}° against ${travelOff.toFixed(0)}°`);
      // The same walk: the body moved alike (the presenter changes no position).
      assert.ok(on.bot.entity.position.distanceTo(off.bot.entity.position) < 0.05, `${on.bot.entity.position} vs ${off.bot.entity.position}`);
      assert.ok((cosmeticsReport(on.bot)?.ticks.walk ?? 0) > 20);
      // And it eases back to the asked look once it stands.
      await sleep(600);
      const r = cosmeticsRotations(on.bot);
      assert.ok(r && r.server && r.intended && rotationGap(r.server, r.intended) < 1e-3, JSON.stringify(r));
    } finally {
      off.end();
      on.end();
    }
  });

  /** Waits until the sent look is well away from the asked one (the look round turned it). */
  async function away(r: Rig, ms = 8000): Promise<void> {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      const now = cosmeticsRotations(r.bot);
      if (now?.server && now.intended && rotationGap(now.server, now.intended) > 3) return;
      await sleep(50);
    }
    assert.fail(`never looked away: ${JSON.stringify(cosmeticsRotations(r.bot))}`);
  }

  const ACTIONS: Array<[string, Record<string, unknown>]> = [
    ["block_dig", { status: 0, location: new Vec3(1, 63, 1), face: 1, sequence: 1 }],
    ["block_place", { location: new Vec3(1, 63, 1), direction: 1, hand: 0, cursorX: 0.5, cursorY: 1, cursorZ: 0.5, insideBlock: false, sequence: 2 }],
    ["use_item", { hand: 0, sequence: 3, rotation: { x: 10, y: 20 } }],
    ["use_entity", { target: 5, mouse: 1, sneaking: false }],
    ["arm_animation", { hand: 0 }],
    ["window_click", { windowId: 0, slot: 36, mouseButton: 1, mode: 4, changedSlots: [], cursorItem: null }]
  ];
  for (const [name, params] of ACTIONS) {
    test(`${name}: the server gets the look it would have had without the presenter first, and keeps it`, async () => {
      const r = rig();
      try {
        await away(r);
        const askedAt = r.asked.length;
        const sentAt = r.sent.length;
        r.bot._client.write(name, params);
        const at = r.sent.findIndex((p, i) => i >= sentAt && p.name === name);
        assert.ok(at > 0, name);
        const server = lastLook(r.sent, at);
        const without = lastLook(r.asked, askedAt);
        assert.ok(server && without, name);
        assert.ok(rotationGap(server, without) < 1e-3, `the server's look ${JSON.stringify(server)}, asked ${JSON.stringify(without)}`);
        assert.equal(cosmeticsReport(r.bot)?.restores[name], 1);
        // The action's own packet as it was given (a use's rotation is the caller's).
        assert.deepEqual(r.sent[at].params, { ...params });
        // Kept through the hold: every look sent is the asked one.
        await sleep(HOLD_MS - 150);
        const asked = lastLook(r.asked);
        const held = r.sent.slice(at).filter((p) => LOOKS.has(p.name)).map(rot);
        assert.ok(held.every((h) => asked && rotationGap(h, asked) < 1e-3), `held ${JSON.stringify(held)} against ${JSON.stringify(asked)}`);
        assert.equal(cosmeticsRotations(r.bot)?.mode, "exact");
      } finally {
        r.end();
      }
    });
  }

  test("a use over time (a shield up) keeps the exact look until its release", async () => {
    const r = rig();
    try {
      (r.bot.inventory.slots as Array<{ name: string } | undefined>)[45] = { name: "shield" };
      await sleep(STILL_MS + 400);
      r.bot._client.write("use_item", { hand: 1, sequence: 1, rotation: { x: 0, y: 0 } });
      await sleep(HOLD_MS + STILL_MS + 1500);
      assert.equal(cosmeticsRotations(r.bot)?.mode, "exact", "still exact with the shield up");
      assert.equal(cosmeticsRotations(r.bot)?.presented, null);
      r.bot._client.write("block_dig", { status: 5, location: new Vec3(0, 0, 0), face: 0, sequence: 0 });
      await sleep(HOLD_MS + STILL_MS + 2500);
      assert.equal(cosmeticsRotations(r.bot)?.mode, "round", "looking round again after the release");
    } finally {
      r.end();
    }
  });

  test("lookAt resolves on the same tick with the presenter looking round as without it", async () => {
    const off = rig({ cosmetics: false });
    const on = rig();
    try {
      await sleep(STILL_MS + 2000);
      assert.equal(cosmeticsRotations(on.bot)?.mode, "round");
      const ticksFor = async (r: Rig, target: Vec3, force = false): Promise<number> => {
        const t0 = r.ticks();
        await r.bot.lookAt(target, force);
        return r.ticks() - t0;
      };
      const point = new Vec3(-8, 66, -3);
      const [a, b] = await Promise.all([ticksFor(off, point), ticksFor(on, point)]);
      assert.ok(a >= 10, `a long turn (${a} ticks)`);
      // 192 (the owner's word of 2026-12-05): the two rigs tick on their own timers, so under load one may count a tick
      // more or less across the same turn; the presenter must not lengthen the turn beyond that tick.
      assert.ok(Math.abs(b - a) <= 1, `${b} ticks with the presenter, ${a} without`);
      const [c, d] = await Promise.all([ticksFor(off, new Vec3(5, 64, 9), true), ticksFor(on, new Vec3(5, 64, 9), true)]);
      assert.equal(c, 0);
      assert.equal(d, 0);
    } finally {
      off.end();
      on.end();
    }
  });

  test("the look round: slow turns, and none while a program runs, one in its mc.wait", async () => {
    let n = 11;
    const r = rig({
      rng: () => {
        n = (n * 16807) % 2147483647;
        return (n - 1) / 2147483646;
      }
    });
    try {
      r.host.program = true;
      await sleep(STILL_MS + 1500);
      assert.notEqual(cosmeticsRotations(r.bot)?.mode, "round", "a program runs: no look round");
      let resolveWait!: () => void;
      const wait = waiting(r.bot, () => new Promise<void>((resolve) => (resolveWait = resolve)));
      const from = r.sent.length;
      await sleep(STILL_MS + 4500);
      assert.equal(cosmeticsRotations(r.bot)?.mode, "round", "in mc.wait it looks round");
      const looks = r.sent.slice(from).filter((p) => LOOKS.has(p.name)).map(rot);
      assert.ok(looks.length > 5, `${looks.length} looks sent`);
      let fastest = 0;
      for (let i = 1; i < looks.length; i++) fastest = Math.max(fastest, rotationGap(looks[i], looks[i - 1]));
      assert.ok(fastest <= 9, `no turn faster than 9° a tick: ${fastest.toFixed(1)}`);
      // The bot did not move, nor did its own look (the server's start: yaw 0 is mineflayer's π).
      assert.ok(r.bot.entity.position.distanceTo(new Vec3(0.5, 64, 0.5)) < 1e-6);
      assert.equal(r.bot.entity.yaw, Math.PI);
      assert.equal(r.bot.entity.pitch, 0);
      resolveWait();
      await wait;
      await sleep(400);
      assert.notEqual(cosmeticsRotations(r.bot)?.mode, "round", "the wait over: back");
    } finally {
      r.end();
    }
  });

  test("exact at once: an enderman in range", async () => {
    const r = rig();
    try {
      await away(r);
      (r.bot.entities as Record<number, unknown>)[9] = { id: 9, name: "enderman", position: new Vec3(40, 64, 0), type: "hostile" };
      await sleep(150);
      const e = cosmeticsRotations(r.bot);
      assert.equal(e?.presented, null);
      assert.ok(e?.server && e.intended && rotationGap(e.server, e.intended) < 1e-3, "the asked look at once");
      await sleep(STILL_MS + 2500);
      assert.equal(cosmeticsRotations(r.bot)?.presented, null, "and nothing while it is near");
      delete r.bot.entities[9];
      await away(r);
    } finally {
      r.end();
    }
  });

  for (const flag of ["reflex", "fight"] as const) {
    test(`exact at once: a ${flag}`, async () => {
      const r = rig();
      try {
        await away(r);
        r.host[flag] = true;
        await sleep(150);
        const e = cosmeticsRotations(r.bot);
        assert.equal(e?.presented, null);
        assert.ok(e?.server && e.intended && rotationGap(e.server, e.intended) < 1e-3);
      } finally {
        r.end();
      }
    });
  }

  test("a teleport's rotation goes back as the server gave it", async () => {
    const r = rig();
    try {
      await away(r);
      const at = r.sent.length;
      (r.bot._client as unknown as EventEmitter).emit("position", { x: 3.5, y: 64, z: 3.5, yaw: 33, pitch: 12, flags: { x: false, y: false, z: false, yaw: false, pitch: false }, teleportId: 2 });
      const answer = r.sent.slice(at).find((p) => p.name === "position_look");
      assert.ok(answer, "answered");
      assert.equal(answer.params.yaw, 33);
      assert.equal(answer.params.pitch, 12);
      assert.equal(cosmeticsRotations(r.bot)?.presented, null);
    } finally {
      r.end();
    }
  });

  test("switched off: the asked look at once, nothing presented after", async () => {
    const r = rig();
    try {
      await away(r);
      setCosmetics(r.bot, false);
      const s = cosmeticsRotations(r.bot);
      assert.ok(s?.server && s.intended && rotationGap(s.server, s.intended) < 1e-3);
      const from = r.sent.length;
      await sleep(STILL_MS + 2500);
      assert.equal(cosmeticsRotations(r.bot)?.presented, null);
      assert.equal(r.sent.slice(from).filter((p) => LOOKS.has(p.name)).length, 0, "no look sent while it stands");
    } finally {
      r.end();
    }
  });
});
