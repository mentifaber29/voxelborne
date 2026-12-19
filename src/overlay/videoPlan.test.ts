// ov2: the video renderer's pure half: where a video sits in a trace (ReplayMod's time keyframes,
// the recording's date, the trace's clock) and at which frames the overlay is drawn anew.
import assert from "node:assert/strict";
import test from "node:test";
import { chatShown, OverlayTimeline, sinceText, type OverlayRecord } from "./state";
import {
  changeTimes,
  clockOf,
  concatList,
  framesToRender,
  mapProblem,
  parseClock,
  parseRate,
  pathFitsVideo,
  pausedMs,
  readReplayMeta,
  readTimeKeys,
  replayAt,
  sinceChanges,
  straightMap,
  syncFromClocks,
  traceAt
} from "./videoPlan";

// The files of the round's test video (clara1, run 23, the recording's first piece), as ReplayMod and
// ServerReplay wrote them.
const TIMELINES =
  '{"":[{"keyframes":[{"time":0,"properties":{"timestamp":7500}},{"time":59413,"properties":{"timestamp":66913}}],"segments":[0],"interpolators":[{"type":"linear","properties":["timestamp"]}]},{"keyframes":[{"time":0,"properties":{"spectate":16,"camera:position":[-1.5,63.0,105.5],"camera:rotation":[0.0,0.0,0.0]}},{"time":59413,"properties":{"spectate":16,"camera:position":[8.5,64.0,106.9],"camera:rotation":[123.75,-22.5,0.0]}}],"segments":[0],"interpolators":[{"type":"linear","properties":["spectate"]}]}]}';
const META =
  '{"singleplayer":false,"serverName":"World","customServerName":"Server","duration":1799972,"date":1796704066776,"mcversion":"1.21.11","fileFormat":"MCPR","fileFormatVersion":14,"protocol":774,"generator":"ArcadeReplay v0.8.1-beta.37","selfId":-1,"players":["e0b99ce2-f7ba-3079-8d0b-030fdb922ae8"]}';

test("a video given by its start and speed runs straight through the recording", () => {
  const map = straightMap(7500, 1);
  assert.equal(replayAt(map, 0), 7500);
  assert.equal(replayAt(map, 1000), 8500);
  assert.equal(replayAt(straightMap(0, 4), 2500), 10_000);
  assert.equal(mapProblem(map), null);
  assert.match(mapProblem(straightMap(0, -1)) ?? "", /speed/);
});

test("ReplayMod's time keyframes: straight between them, standing still past the path's ends", () => {
  const keys = readTimeKeys(TIMELINES);
  assert.deepEqual(keys, [
    { video: 0, replay: 7500 },
    { video: 59413, replay: 66913 }
  ]);
  const map = { keys: keys!, outside: 0 };
  assert.equal(mapProblem(map), null);
  assert.equal(replayAt(map, 0), 7500);
  assert.equal(replayAt(map, 30_000), 37_500);
  assert.equal(replayAt(map, 59_413), 66_913);
  assert.equal(replayAt(map, 70_000), 66_913);
  assert.equal(replayAt(map, -5), 7500);
});

test("a path with a fast stretch in the middle, and one that runs backwards refused", () => {
  const map = { keys: [{ video: 0, replay: 0 }, { video: 10_000, replay: 10_000 }, { video: 20_000, replay: 90_000 }, { video: 30_000, replay: 100_000 }], outside: 0 };
  assert.equal(mapProblem(map), null);
  assert.equal(replayAt(map, 5000), 5000);
  assert.equal(replayAt(map, 15_000), 50_000);
  assert.equal(replayAt(map, 25_000), 95_000);
  assert.match(mapProblem({ keys: [{ video: 0, replay: 5000 }, { video: 1000, replay: 4000 }], outside: 0 }) ?? "", /backwards/);
  assert.match(mapProblem({ keys: [], outside: 1 }) ?? "", /no time keyframe/);
});

test("what the files say: the recording's date, its pause, a path of another name, none", () => {
  assert.deepEqual(readReplayMeta(META), { date: 1796704066776, duration: 1799972 });
  assert.equal(readReplayMeta("{}"), null);
  assert.equal(readReplayMeta("not json"), null);
  assert.equal(pausedMs('{"accumulated_paused_time":"00:00:00"}'), 0);
  assert.equal(pausedMs('{"accumulated_paused_time":"00:01:02.5"}'), 62_500);
  assert.equal(pausedMs("{}"), 0);
  assert.equal(readTimeKeys(TIMELINES, "intro"), null);
  assert.equal(readTimeKeys('{"":[{"keyframes":[{"time":0,"properties":{"spectate":16}}]}]}'), null);
  assert.equal(readTimeKeys("{"), null);
});

test("a path is this video's when it is as long as the video", () => {
  const keys = readTimeKeys(TIMELINES)!;
  const frame = 1000 / 60;
  assert.equal(pathFitsVideo(keys, 59_400, frame), true);
  assert.equal(pathFitsVideo(keys, 45_000, frame), false);
});

test("the trace's time of a frame: t = date + r - t0EpochMs, with the correction by hand", () => {
  // The trace of that run began at 1796704066182; the video begins 7.5 s into the recording.
  const sync = syncFromClocks({ keys: readTimeKeys(TIMELINES)!, outside: 0 }, readReplayMeta(META)!.date, 1796704066182);
  assert.equal(sync.replayStartsAt, 594);
  assert.equal(traceAt(sync, 0), 8094);
  assert.equal(traceAt(sync, 7050), 15_144);
  assert.equal(traceAt(syncFromClocks(straightMap(0, 1), 2000, 500, -250), 1000), 2250);
});

test("sinceChanges names every moment sinceText reads otherwise, and no other", () => {
  for (const since of [0, 137, 10_250]) {
    const to = since + 4 * 3600_000;
    const told = new Set(sinceChanges(since, since, to));
    const seen: number[] = [];
    // Every half millisecond grid point the text can change at: whole and half seconds from `since`.
    let before = sinceText(since, since);
    for (let now = since + 500; now <= to; now += 500) {
      const text = sinceText(since, now);
      if (text !== before) seen.push(now);
      before = text;
    }
    assert.deepEqual([...told].sort((a, b) => a - b), seen);
    // And at each of them the text is the new one, one ms before it the old one.
    for (const t of seen.slice(0, 80)) assert.notEqual(sinceText(since, t), sinceText(since, t - 1));
  }
  assert.deepEqual(sinceChanges(0, 0, 2600), [500, 1500, 2500]);
  assert.deepEqual(sinceChanges(0, 58_400, 185_000), [58_500, 59_500, 119_500, 179_500]);
  assert.deepEqual(sinceChanges(0, 61_000, 119_499), []);
  assert.deepEqual(sinceChanges(5000, 0, 5400), []);
});

function timelineOf(records: OverlayRecord[]): OverlayTimeline {
  return new OverlayTimeline(records);
}

test("changeTimes: the records that change the state and the card's texts counting on", () => {
  const tl = timelineOf([
    { t: 1000, type: "overlay_start", hotbar: [], held: 0, health: 20, food: 20 },
    { t: 2000, type: "program_start", label: "wood", calls: ["collect"] },
    { t: 2100, type: "mc_call", name: "collect", phase: "start" },
    { t: 4200, type: "hotbar", slots: [{ name: "oak_log", count: 1 }] },
    { t: 4300, type: "note", text: "not the overlay's" },
    { t: 6000, type: "program_end", status: "ok", ms: 4000 }
  ]);
  // From 1.5 s to 7 s: the program, its call, then the call's text every second from 2.6 s
  // (2100 + 500), the hotbar, and the end; nothing counts after the program.
  assert.deepEqual(changeTimes(tl, 1500, 7000), [2000, 2100, 2600, 3600, 4200, 4600, 5600, 6000]);
  // A window inside one state: only the text.
  assert.deepEqual(changeTimes(tl, 2700, 4000), [3600]);
  assert.deepEqual(changeTimes(tl, 6000, 60_000), []);
});

test("changeTimes: an old trace's reflex runs out just after its limit", () => {
  const tl = timelineOf([{ t: 1000, type: "reaction_start", name: "flee", why: "zombie", limitMs: 2000 }]);
  const times = changeTimes(tl, 0, 6000);
  // 1000 the start, 1500.. the text, and the reflex gone just after 1000 + 2000 + 1500 (its grace).
  assert.ok(times.includes(1000));
  assert.ok(times.some((t) => t > 4500 && t < 4500.01));
});

test("ov3: changeTimes has a chat line's fade and its end, in whichever state they fall", () => {
  const tl = timelineOf([
    { t: 1000, type: "chat", position: "chat", message: "<Toby> one" },
    { t: 10_500, type: "held", slot: 3 },
    { t: 30_000, type: "chat", position: "system", message: "two" }
  ]);
  // The line comes at 1 s, fades from 10 s in steps of 200 ms (the held slot changes in between) and is gone at 11 s.
  assert.deepEqual(changeTimes(tl, 0, 20_000), [1000, 10_000, 10_200, 10_400, 10_500, 10_600, 10_800, 11_000]);
  // Shown for 4 s instead; and a page without the chat has only the records.
  assert.deepEqual(changeTimes(tl, 0, 20_000, 4000), [1000, 4000, 4200, 4400, 4600, 4800, 5000, 10_500]);
  assert.deepEqual(changeTimes(tl, 0, 20_000, null), [1000, 10_500]);
  // Every moment the lines look otherwise is a change time, over the whole trace.
  const times = new Set(changeTimes(tl, 0, 45_000));
  let last = JSON.stringify(chatShown(tl.at(0), 0));
  for (let t = 1; t <= 45_000; t++) {
    const now = JSON.stringify(chatShown(tl.at(t), t));
    if (now !== last) assert.ok(times.has(t), `the chat changes at ${t}, which changeTimes does not name`);
    last = now;
  }
});

test("framesToRender: the first frame at or after each change, frame 0 always", () => {
  const timeOf = (n: number): number => 8094 + (n * 1000) / 60;
  // 15144 falls exactly on frame 423 (7050 ms); 15150 between frames 423 and 424.
  assert.deepEqual(framesToRender(600, timeOf, [15_144]), [0, 423]);
  assert.deepEqual(framesToRender(600, timeOf, [15_150]), [0, 424]);
  // Changes before the first frame are in it already; two within one frame are one picture.
  assert.deepEqual(framesToRender(600, timeOf, [100, 8094, 9000, 9001]), [0, 55]);
  assert.deepEqual(framesToRender(0, timeOf, [1]), []);
  // A video past the trace's end shows the same time in every frame: nothing more to draw.
  assert.deepEqual(framesToRender(100, (n) => Math.min(8094 + n * 16, 8200), [8150, 8300]), [0, 4]);
});

test("framesToRender: pictures held apart, a change inside the gap drawn at the gap's end", () => {
  const timeOf = (n: number): number => n * 100;
  // Changes at frames 3, 4, 5 and 20 with six frames between pictures at least.
  assert.deepEqual(framesToRender(40, timeOf, [300, 400, 500, 2000], 6), [0, 6, 20]);
  assert.deepEqual(framesToRender(40, timeOf, [300, 400, 500, 2000], 1), [0, 3, 4, 5, 20]);
  // A change every frame: one picture every gap.
  assert.deepEqual(framesToRender(13, timeOf, Array.from({ length: 13 }, (_, i) => i * 100), 4), [0, 4, 8, 12]);
});

test("framesToRender: a look at the latest every so many frames, change or none", () => {
  const timeOf = (n: number): number => n * 100;
  assert.deepEqual(framesToRender(25, timeOf, [], 1, 10), [0, 10, 20]);
  // A change starts the count anew: after the one at frame 13 the next look is at 23.
  assert.deepEqual(framesToRender(25, timeOf, [1300], 1, 10), [0, 10, 13, 23]);
  // Never closer than the looks are held apart.
  assert.deepEqual(framesToRender(25, timeOf, [], 12, 5), [0, 12, 24]);
});

test("concatList: each picture at its frame, the durations never drifting", () => {
  const list = concatList([{ frame: 0, file: "p0.png" }, { frame: 423, file: "p1.png" }, { frame: 424, file: "p2.png" }], 600, { num: 60, den: 1 });
  assert.equal(
    list,
    "ffconcat version 1.0\nfile 'p0.png'\noption framerate 60/1\nduration 7.050000\nfile 'p1.png'\noption framerate 60/1\nduration 0.016667\nfile 'p2.png'\noption framerate 60/1\nduration 2.933333\n"
  );
  // A picture every frame for ten hours at 59.94 a second: the sum of the durations up to any picture is its own time, to the microsecond.
  const rate = { num: 60_000, den: 1001 };
  const pictures = Array.from({ length: 5000 }, (_, i) => ({ frame: i * 431, file: `p${i}.png` }));
  const durations = [...concatList(pictures, 5000 * 431, rate).matchAll(/duration (\S+)/g)].map((m) => Math.round(Number(m[1]) * 1e6));
  let sum = 0;
  for (let i = 0; i < pictures.length; i++) {
    assert.equal(sum, Math.round((pictures[i].frame * 1e6 * rate.den) / rate.num));
    sum += durations[i];
  }
});

test("the command line's small readers", () => {
  assert.equal(parseClock("75.5"), 75_500);
  assert.equal(parseClock("1:15.5"), 75_500);
  assert.equal(parseClock("1:02:03"), 3_723_000);
  assert.equal(parseClock("-0.25"), -250);
  assert.equal(parseClock("soon"), null);
  assert.deepEqual(parseRate("60/1"), { num: 60, den: 1 });
  assert.deepEqual(parseRate("60000/1001"), { num: 60_000, den: 1001 });
  assert.equal(parseRate("0/0"), null);
  assert.equal(clockOf(8094), "0:08.1");
  assert.equal(clockOf(3_723_400), "1:02:03.4");
  assert.equal(clockOf(59_980), "1:00.0");
  assert.equal(clockOf(-250), "-0:00.3");
});
