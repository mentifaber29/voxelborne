// Server test of round 15d (cosmetics.ts followEntity, asked for by use.ts's throw, its knob eyeLookKnobs.follow): eyes
// of ender thrown in the arena (testing/arena.ts) with the knob off and on, the arms in turn, from two spots 16 apart across
// the line to the nearest stronghold (locate's point: the truth), the bot facing across that line, so its eye flies off to
// the side. What went to the server (every packet at the client's serializer, below the presenter and the gaze guard),
// the server's own rotation of the bot (data get entity) in mid-flight, and what the search reads:
//   looks:    the sent look against the eye as the client has it, from 1.5 s after it was first seen to its end: off, the
//             throw's look (across the line); on, after the eye; the fastest turn between two sent looks against the
//             ticks between them (a packet carries a tick's turn, two when mineflayer's timer runs two ticks at once).
//   readings: each traced throw's reading as the search's throwEye reads it (useItemTraced's onFlight, readEye): its
//             line against locate's point, its travel, near or not; the throw's time and the flight's; and the model's
//             mc.useItem (useItemChecked): its eye's heading and outcome.
//   corner:   each arm's four lines fitted (fitLines, snapCorner, as locate does): the crossing and its error.
//   stops:    the eye lock (14x): the point held by the lines, the model's mc.useItem refused, its words.
// Printed as `15D ...` lines. Asserted: the readings, the crossing and the lock's words the same off and on (within the
// eye's own precision); the sent look after the eye on and not off; no turn faster than the follow's cap a tick.
// Run with: npx tsx tools/coordinator/lockrun.ts 3 "15d itest" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/eyeFollow15d.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { parseLocate } from "../eval/setup";
import { FOLLOW_YAW_MAX, cosmeticsOn, cosmeticsReport, cosmeticsRotations, rotationGap, rotationToward, type Rotation } from "./cosmetics";
import { holdIdle } from "./holds";
import { inventoryCount } from "./items";
import { fitLines, readEye, snapCorner, type EyeLine, type XZ } from "./strongholdPlan";
import { forgetStronghold, presetStrongholdPoint } from "./strongholdSearch";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { eyeLookKnobs, useItemTraced } from "./use";

// Read when the arena's Body is made (in before()): the presenter on, whatever MC_COSMETICS says elsewhere.
process.env.MC_COSMETICS = "on";

type Arm = "off" | "on";
const ARMS: Arm[] = ["off", "on"];
const r1 = (n: number): number => Math.round(n * 10) / 10;
const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length === 0 ? NaN : s[Math.floor(s.length / 2)];
};
const quantile = (xs: number[], q: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length === 0 ? NaN : s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

let arena: Arena;
/** locate's point of the nearest stronghold, and the unit way to it from the arena's centre. */
let point: XZ;
let u: XZ;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Eye15dBot");
  assert.ok(cosmeticsOn(arena.bot), "the presenter is on in this file");
  const out = await arena.cmd(`execute in minecraft:overworld positioned ${arena.origin.x} ${arena.origin.y} ${arena.origin.z} run locate structure minecraft:stronghold`);
  const located = parseLocate(out);
  assert.ok(located, `located a stronghold: ${out}`);
  point = located;
  const cx = arena.origin.x + 0.5;
  const cz = arena.origin.z + 0.5;
  const d = Math.hypot(point.x - cx, point.z - cz);
  u = { x: (point.x - cx) / d, z: (point.z - cz) / d };
  console.log(`15D the nearest stronghold's point (${point.x}, ${point.z}), ${Math.round(d)} from the arena's centre`);
}, { timeout: 180000 });

after(async () => {
  eyeLookKnobs.follow = true;
  if (arena) {
    holdIdle(arena.bot, "15d", false);
    forgetStronghold(arena.bot);
    await Promise.race([arena.close(), sleep(10000)]);
    (arena.bot._client as unknown as { socket?: { destroy(): void } }).socket?.destroy();
  }
  setTimeout(() => {
    console.error("eyeFollow15d.itest: something still held the event loop 15 s after the bot was closed; ending the file");
    process.exit(process.exitCode ?? 0);
  }, 15000).unref();
}, { timeout: 60000 });

/** The arena fresh, its roof open (the eye rises 8, its drop falls back in), eyes carried. */
async function fresh(eyes = 16): Promise<void> {
  await arena.reset();
  await ow(`fill ${arena.origin.x - 12} ${arena.origin.y + 9} ${arena.origin.z - 12} ${arena.origin.x + 12} ${arena.origin.y + 9} ${arena.origin.z + 12} minecraft:air`);
  await arena.cmd(`give {bot} minecraft:ender_eye ${eyes}`);
  await eventually(() => inventoryCount(arena.bot, "ender_eye") === eyes, "the eyes", 10000);
}

/**
 * The bot 8 behind the centre on the line to the stronghold and `side` across it (a block's middle), facing across the
 * line: its eye flies off 90 degrees to its left, 12 on and 8 up, and drops into the arena.
 */
async function toSpot(side: number): Promise<Vec3> {
  const n = { x: -u.z, z: u.x };
  const x = Math.floor(arena.origin.x + 0.5 - u.x * 8 + n.x * side) + 0.5;
  const z = Math.floor(arena.origin.z + 0.5 - u.z * 8 + n.z * side) + 0.5;
  const yaw = rotationToward(new Vec3(0, 0, 0), new Vec3(n.x, 0, n.z), 0).yaw;
  await ow(`tp {bot} ${x} ${arena.origin.y} ${z} ${yaw.toFixed(2)} 0`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - x, arena.bot.entity.position.z - z) < 0.05 && arena.bot.entity.onGround, `at (${x}, ${z})`, 15000);
  if (inventoryCount(arena.bot, "ender_eye") < 4) {
    const had = inventoryCount(arena.bot, "ender_eye");
    await arena.cmd("give {bot} minecraft:ender_eye 8");
    await eventually(() => inventoryCount(arena.bot, "ender_eye") === had + 8, "more eyes", 10000);
  }
  await sleep(800);
  return new Vec3(x, arena.origin.y, z);
}

interface Capture {
  /** The looks that went to the server, from the serializer; the first the server had when the capture began. */
  looks: Array<{ t: number; r: Rotation }>;
  /** The eye as the client has it each tick (the middle of its box), and the bot's eyes then. */
  eyes: Array<{ t: number; at: Vec3; from: Vec3 }>;
  stop(): void;
}

function capture(): Capture {
  const bot = arena.bot;
  const ser = (bot._client as unknown as { serializer: { write: (packet: { name: string; params: Record<string, unknown> }, ...rest: unknown[]) => boolean } }).serializer;
  const write = ser.write;
  const had = cosmeticsRotations(bot)?.server;
  const looks: Capture["looks"] = had ? [{ t: Date.now(), r: { ...had } }] : [];
  const eyes: Capture["eyes"] = [];
  ser.write = function (packet, ...rest) {
    if (packet && (packet.name === "look" || packet.name === "position_look") && typeof packet.params.yaw === "number") looks.push({ t: Date.now(), r: { yaw: packet.params.yaw as number, pitch: packet.params.pitch as number } });
    return write.call(ser, packet, ...rest);
  };
  const onTick = (): void => {
    const e = Object.values(bot.entities).find((x) => x.name === "eye_of_ender" && x.position.distanceTo(bot.entity.position) < 40);
    if (e) eyes.push({ t: Date.now(), at: e.position.offset(0, 0.125, 0), from: bot.entity.position.offset(0, 1.62, 0) });
  };
  bot.on("physicsTick", onTick);
  return {
    looks,
    eyes,
    stop: () => {
      ser.write = write;
      bot.removeListener("physicsTick", onTick);
    }
  };
}

/** The bot's rotation as the server has it. */
async function serverRotation(): Promise<Rotation | null> {
  const out = await arena.cmd("data get entity {bot} Rotation");
  const m = /\[(-?[\d.E-]+)f, (-?[\d.E-]+)f\]/.exec(out);
  return m ? { yaw: Number(m[1]), pitch: Number(m[2]) } : null;
}

interface Looks {
  /** The look the server had (the last sent) against the eye, each tick from 1.5 s after it was first seen to its end (degrees): median, 90th percentile, ticks. */
  med: number;
  p90: number;
  n: number;
  /** The fastest turn between two sent looks in flight, a tick (the ticks between them counted, one more for the timer's catch-up). */
  perTick: number;
  /** The same in the 1.5 s after the eye was gone (the presenter's way back, or a walk's). */
  backPerTick: number;
  /** The flight as the client saw it (ms), and the server's rotation in mid-flight against the eye then. */
  flightMs: number;
  serverOff: number | null;
}

function looksOf(cap: Capture, server: { t: number; r: Rotation } | null): Looks | null {
  if (cap.eyes.length < 10 || cap.looks.length === 0) return null;
  const first = cap.eyes[0].t;
  const last = cap.eyes[cap.eyes.length - 1].t;
  const eyeAt = (t: number): Capture["eyes"][number] => {
    let s = cap.eyes[0];
    for (const e of cap.eyes) if (e.t <= t) s = e;
    return s;
  };
  // The look the server has at a time: the last one sent by then (none sent: the one it had).
  const sentAt = (t: number): Rotation => {
    let r = cap.looks[0].r;
    for (const l of cap.looks) if (l.t <= t) r = l.r;
    return r;
  };
  const offs: number[] = [];
  for (const e of cap.eyes) {
    if (e.t < first + 1500) continue;
    const r = sentAt(e.t);
    offs.push(rotationGap(r, rotationToward(e.from, e.at, r.yaw)));
  }
  const rate = (from: number, to: number): number => {
    const ls = cap.looks.filter((l) => l.t >= from && l.t <= to);
    let most = 0;
    for (let i = 1; i < ls.length; i++) most = Math.max(most, rotationGap(ls[i].r, ls[i - 1].r) / (Math.floor((ls[i].t - ls[i - 1].t) / 50) + 1));
    return most;
  };
  let serverOff: number | null = null;
  if (server) {
    const s = eyeAt(server.t);
    serverOff = rotationGap(server.r, rotationToward(s.from, s.at, server.r.yaw));
  }
  return { med: median(offs), p90: quantile(offs, 0.9), n: offs.length, perTick: rate(first, last), backPerTick: rate(last, last + 1500), flightMs: last - first, serverOff };
}

interface Thrown {
  arm: Arm;
  side: number;
  how: "traced" | "model";
  ms: number;
  looks: Looks | null;
  line?: EyeLine | null;
  /** The line's direction against locate's point (radians), its travel, near or not. */
  err?: number;
  travel?: number;
  near?: XZ | null;
  heading?: number;
  outcome?: string;
  follows: string;
}

/** One throw, as the search throws (useItemTraced with its onFlight) or as the model does (mc.useItem in a program). */
async function throwOne(arm: Arm, side: number, how: "traced" | "model"): Promise<Thrown> {
  eyeLookKnobs.follow = arm === "on";
  await toSpot(side);
  const bot = arena.bot;
  const followsBefore = cosmeticsReport(bot)?.follows.length ?? 0;
  const cap = capture();
  const t0 = Date.now();
  // The server's rotation 2.6 s on, the eye's hover (it is 12 out and 8 up by then).
  let server: { t: number; r: Rotation } | null = null;
  const reading = sleep(2600).then(async () => {
    const r = await serverRotation();
    if (r) server = { t: Date.now(), r };
  });
  const out: Thrown = { arm, side, how, ms: 0, looks: null, follows: "" };
  try {
    if (how === "traced") {
      // As in a program (the search runs in one): no look round while it waits for the drop.
      holdIdle(bot, "15d", true);
      let read: ReturnType<typeof readEye> | null = null;
      try {
        const { result, flight } = await useItemTraced(arena.body.context(), "ender_eye", { onFlight: (f) => (read = readEye(f)) });
        assert.ok(flight && read, `a flight: ${JSON.stringify(result)}`);
        const reading2 = read as ReturnType<typeof readEye>;
        out.line = reading2.line;
        out.travel = reading2.travel;
        out.near = reading2.near;
        out.outcome = result.eye?.outcome;
        out.heading = result.eye?.heading;
        if (reading2.line) {
          const truth = Math.atan2(point.z - reading2.line.from.z, point.x - reading2.line.from.x);
          const got = Math.atan2(reading2.line.dir.z, reading2.line.dir.x);
          out.err = Math.abs(((got - truth + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
        }
      } finally {
        holdIdle(bot, "15d", false);
      }
    } else {
      const r = await arena.body.runProgram(`const r = await mc.useItem("ender_eye"); return r.eye;`, { timeoutMs: 60_000 });
      assert.equal(r.status, "ok", JSON.stringify(r.error ?? r.value));
      const eye = r.value as { heading: number; outcome: string };
      out.heading = eye.heading;
      out.outcome = eye.outcome;
    }
    out.ms = Date.now() - t0;
    await reading;
    // The way back after the eye: watched a moment more.
    await sleep(1500);
  } finally {
    cap.stop();
  }
  out.looks = looksOf(cap, server);
  out.follows = (cosmeticsReport(bot)?.follows ?? []).slice(followsBefore).join("; ");
  const l = out.looks;
  console.log(
    `15D ${arm} ${how} side ${side}: ${r1(out.ms / 1000)} s, ${out.outcome}, heading ${out.heading}` +
      (out.err !== undefined ? `, line off locate's point ${out.err.toExponential(2)} rad, travel ${r1(out.travel ?? 0)}, near ${JSON.stringify(out.near)}` : "") +
      (l ? `; looks vs the eye: median ${r1(l.med)}°, p90 ${r1(l.p90)}° (${l.n}), the server's mid-flight ${l.serverOff === null ? "?" : r1(l.serverOff)}°, fastest ${r1(l.perTick)}°/tick in flight, ${r1(l.backPerTick)}°/tick after, flight ${l.flightMs} ms` : "; no flight seen") +
      `; follows: ${out.follows || "none"}`
  );
  return out;
}

test("15d: eyes thrown with the follow off and on: the sent look after the eye, the search's readings, corner and stops the same", { timeout: 40 * 60 * 1000 }, async () => {
  await fresh();
  const thrown: Thrown[] = [];
  // Each slot thrown in both arms, which first in turn: two traced at each spot, one by the model.
  const slots: Array<{ side: number; how: "traced" | "model" }> = [
    { side: -8, how: "traced" },
    { side: 8, how: "traced" },
    { side: -8, how: "traced" },
    { side: 8, how: "traced" },
    { side: -8, how: "model" },
    { side: 8, how: "model" }
  ];
  for (let i = 0; i < slots.length; i++) {
    for (const arm of i % 2 === 0 ? ARMS : [...ARMS].reverse()) thrown.push(await throwOne(arm, slots[i].side, slots[i].how));
  }

  // The stops: the point held by the lines, the model's eye refused, the same words in both arms.
  const refusals: Record<Arm, string> = { off: "", on: "" };
  for (const arm of ARMS) {
    eyeLookKnobs.follow = arm === "on";
    await toSpot(-8);
    const eyes = inventoryCount(arena.bot, "ender_eye");
    presetStrongholdPoint(arena.bot, point, "the lines");
    try {
      const r = await arena.body.runProgram(`return await mc.useItem("ender_eye");`, { timeoutMs: 60_000 });
      refusals[arm] = `${r.status} ${r.error?.code ?? ""}: ${r.error?.message ?? JSON.stringify(r.value)}`;
    } finally {
      forgetStronghold(arena.bot);
    }
    assert.equal(inventoryCount(arena.bot, "ender_eye"), eyes, `${arm}: no eye thrown`);
    console.log(`15D ${arm} lock: ${refusals[arm].slice(0, 220)}`);
  }
  eyeLookKnobs.follow = true;

  // The corner: each arm's traced lines fitted as locate fits them.
  const fits: Record<Arm, { x: number; z: number; sd: number; snap: XZ | null; off: number } | null> = { off: null, on: null };
  for (const arm of ARMS) {
    const lines = thrown.filter((t) => t.arm === arm && t.line).map((t) => t.line as EyeLine);
    const fit = fitLines(lines);
    fits[arm] = fit ? { x: r1(fit.x), z: r1(fit.z), sd: r1(fit.sdMajor), snap: snapCorner(fit), off: r1(Math.hypot(fit.x - point.x, fit.z - point.z)) } : null;
    console.log(`15D ${arm} crossing of ${lines.length} lines: ${JSON.stringify(fits[arm])} (locate's point (${point.x}, ${point.z}))`);
  }

  // The numbers by arm.
  for (const arm of ARMS) {
    const mine = thrown.filter((t) => t.arm === arm);
    const ls = mine.flatMap((t) => (t.looks ? [t.looks] : []));
    const traced = mine.filter((t) => t.how === "traced");
    console.log(
      `15D ${arm} summary: ${mine.length} throws, ${mine.filter((t) => t.outcome === "broke").length} broke; time a traced throw ${r1(traced.reduce((s, t) => s + t.ms, 0) / traced.length / 1000)} s; ` +
        `flight ${Math.round(ls.reduce((s, l) => s + l.flightMs, 0) / ls.length)} ms; looks vs the eye: median of medians ${r1(median(ls.map((l) => l.med)))}°, worst p90 ${r1(Math.max(...ls.map((l) => l.p90)))}°, ` +
        `server mid-flight ${ls.map((l) => (l.serverOff === null ? "?" : r1(l.serverOff))).join("/")}°; fastest ${r1(Math.max(...ls.map((l) => l.perTick)))}°/tick in flight, ${r1(Math.max(...ls.map((l) => l.backPerTick)))}°/tick after; ` +
        `line errors ${traced.map((t) => (t.err ?? NaN).toExponential(1)).join(", ")} rad`
    );
  }

  // The readings the same: slot by slot, the same spot's lines off and on agree within the eye's precision (its positions
  // to 1/4096 of a block), none near, the same travel within a tick's flight; the model's headings the same.
  for (let i = 0; i < slots.length; i++) {
    const off = thrown.find((t, k) => t.arm === "off" && Math.floor(k / 2) === i) as Thrown;
    const on = thrown.find((t, k) => t.arm === "on" && Math.floor(k / 2) === i) as Thrown;
    assert.equal(on.heading, off.heading, `slot ${i}: the heading`);
    if (slots[i].how === "traced") {
      assert.ok(off.line && on.line, `slot ${i}: lines`);
      const a = Math.atan2(off.line.dir.z, off.line.dir.x);
      const b = Math.atan2(on.line.dir.z, on.line.dir.x);
      assert.ok(Math.abs(a - b) < 2e-4, `slot ${i}: the lines' directions ${a} and ${b}`);
      assert.ok(Math.hypot(off.line.from.x - on.line.from.x, off.line.from.z - on.line.from.z) < 0.05, `slot ${i}: from the same spot`);
      assert.deepEqual(on.near, off.near);
      assert.equal(on.near, null);
      assert.ok((off.err ?? 1) < 2e-4 && (on.err ?? 1) < 2e-4, `slot ${i}: both lines on locate's point (${off.err}, ${on.err})`);
    }
  }
  // The corner: the same crossing within its own error.
  assert.ok(fits.off && fits.on, "both arms fitted");
  assert.ok(Math.hypot(fits.off.x - fits.on.x, fits.off.z - fits.on.z) <= 2.5 * Math.max(fits.off.sd, fits.on.sd, 1), `crossings ${JSON.stringify(fits)}`);
  assert.deepEqual(fits.on.snap, fits.off.snap, "the same corner (or none) from the lines");
  // The stops: the same refusal.
  assert.match(refusals.off, /^error cannot_use: the eyes are locked/);
  assert.equal(refusals.on, refusals.off);

  // The looks: on, after the eye; off, the throw's look across the line, far off it. No turn faster than the cap a tick.
  const on = thrown.filter((t) => t.arm === "on").map((t) => t.looks as Looks);
  const off = thrown.filter((t) => t.arm === "off").map((t) => t.looks as Looks);
  assert.ok(on.every((l) => l && l.n >= 20) && off.every((l) => l && l.n >= 20), "every flight's looks seen");
  assert.ok(on.every((l) => l.med < 4 && l.p90 < 8), `on: the sent look after the eye: ${on.map((l) => `${r1(l.med)}/${r1(l.p90)}`).join(", ")}`);
  assert.ok(off.every((l) => l.med > 30), `off: the throw's look: ${off.map((l) => r1(l.med)).join(", ")}`);
  assert.ok(on.every((l) => l.serverOff !== null && l.serverOff < 10), `on: the server's rotation mid-flight after the eye: ${on.map((l) => l.serverOff).join(", ")}`);
  assert.ok(on.every((l) => l.perTick <= FOLLOW_YAW_MAX + 0.5), `on: no turn faster than ${FOLLOW_YAW_MAX}° a tick: ${on.map((l) => r1(l.perTick)).join(", ")}`);
  assert.ok(thrown.filter((t) => t.arm === "on").every((t) => /^a thrown eye: (gone|the flight's watch over), presented \d+ ms$/.test(t.follows)), "on: one follow a throw, to the eye's end");
  assert.ok(thrown.filter((t) => t.arm === "off").every((t) => t.follows === ""), "off: none");
});
