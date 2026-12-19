/**
 * The pure half of the video renderer (ov2, src/overlay/video.ts): which moment of the trace each
 * frame of an exported video shows, and at which frames the overlay has to be drawn anew.
 *
 * Why it exists: the runs are recorded on the server (ServerReplay, in ReplayMod's format) from the
 * bot's view, with no HUD. The owner exports a video of a recording in ReplayMod and the overlay
 * (the hotbar, health and food, the card with what the agent does) is laid over it afterwards from
 * the run's trace. Two questions decide whether that works, and both are answered here without a
 * browser, a video or a clock, so that a unit test reaches them:
 *
 * 1. **Where the video sits in the trace.** Three clocks meet (docs/phases/ov1.md, section 3):
 *    - the video's own time `v`, from its first frame;
 *    - the recording's time `r`, from the recording's start. ReplayMod's camera path says which `r`
 *      a video shows at which `v`: its time keyframes (`timelines.json`: `time` is `v`, `timestamp`
 *      is `r`, straight lines between them). An export without that file is taken to start at the
 *      recording's start at speed 1, or where `--start` and `--speed` say;
 *    - the trace's time `t`, from the trace's start. The recording's `metaData.json` has `date`, the
 *      wall clock at `r = 0`; the trace's `run_start.clock` has `t0EpochMs`, the wall clock at
 *      `t = 0`. So `t = date + r - t0EpochMs`. A run is recorded in pieces of 30 minutes, each a file
 *      with a `date` of its own, so the same sum holds for every piece.
 *
 * 2. **When the overlay's picture changes.** A video has 60 frames a second and the overlay changes
 *    a few times a second at most: when a record changes its state, and when one of the card's
 *    "since" texts ("12 s", "3 min") counts on. A picture per frame would be a screenshot 216,000
 *    times an hour; a picture per change is a few thousand, and ffmpeg holds each until the next.
 *    `changeTimes` names every moment the picture can change (a few too many do no harm: the
 *    renderer drops a picture that came out the same), `framesToRender` the frames they fall on.
 */
import { CHAT_VISIBLE_MS, chatChanges, skillLine, type OverlayState, type OverlayTimeline } from "./state";

// ---- Where the video sits in the recording -------------------------------------------------------

/** A point of the camera path's time line: at `video` ms of the video the recording stands at `replay` ms. */
export interface TimeKey {
  video: number;
  replay: number;
}

/**
 * The recording's time for every time of the video: straight lines between the keys. Before the
 * first key and after the last the recording runs on at `outside` ms a ms: 0 for ReplayMod's own
 * path (the replay stands still past the path's ends), the speed for a video given by its start
 * and speed alone.
 */
export interface VideoMap {
  keys: TimeKey[];
  outside: number;
}

/** A video that begins `startMs` into the recording and plays it at `speed` (replay seconds a video second). */
export function straightMap(startMs: number, speed: number): VideoMap {
  return { keys: [{ video: 0, replay: startMs }], outside: speed };
}

/** Why this map cannot be used, or null: a recording does not run backwards in a video the overlay can follow. */
export function mapProblem(map: VideoMap): string | null {
  if (map.keys.length === 0) return "the path has no time keyframe";
  if (!(map.outside >= 0) || !Number.isFinite(map.outside)) return "the speed must be 0 or more";
  for (const k of map.keys) if (!Number.isFinite(k.video) || !Number.isFinite(k.replay)) return "a time keyframe has no number";
  for (let i = 1; i < map.keys.length; i++) {
    if (map.keys[i].video <= map.keys[i - 1].video) return "the time keyframes are not in the video's order";
    if (map.keys[i].replay < map.keys[i - 1].replay) return `the path runs backwards in the recording between ${map.keys[i - 1].video} and ${map.keys[i].video} ms of the video`;
  }
  return null;
}

/** The recording's time (ms) shown at `videoMs` of the video. */
export function replayAt(map: VideoMap, videoMs: number): number {
  const keys = map.keys;
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (videoMs <= first.video) return first.replay + (videoMs - first.video) * map.outside;
  if (videoMs >= last.video) return last.replay + (videoMs - last.video) * map.outside;
  let lo = 0;
  let hi = keys.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid].video <= videoMs) lo = mid;
    else hi = mid;
  }
  const a = keys[lo];
  const b = keys[hi];
  return a.replay + ((videoMs - a.video) / (b.video - a.video)) * (b.replay - a.replay);
}

/** Where a video sits in a trace: its place in the recording, and the recording's place in the trace. */
export interface VideoSync {
  map: VideoMap;
  /** The trace's time at the recording's start: `date - t0EpochMs`, plus the correction by hand. */
  replayStartsAt: number;
}

/** `t = date + r - t0EpochMs` (ov1.md, section 3), with `shiftMs` added: a correction found by eye. */
export function syncFromClocks(map: VideoMap, dateMs: number, t0EpochMs: number, shiftMs = 0): VideoSync {
  return { map, replayStartsAt: dateMs - t0EpochMs + shiftMs };
}

/** The trace's time (ms since the trace began) that the video shows at `videoMs`. */
export function traceAt(sync: VideoSync, videoMs: number): number {
  return sync.replayStartsAt + replayAt(sync.map, videoMs);
}

// ---- What ReplayMod's files say ------------------------------------------------------------------

/** A recording's `metaData.json`: when it began (epoch ms) and how long it is (ms). */
export interface ReplayMeta {
  date: number;
  duration: number | null;
}

export function readReplayMeta(json: string): ReplayMeta | null {
  try {
    const o = JSON.parse(json) as Record<string, unknown>;
    if (typeof o.date !== "number" || !Number.isFinite(o.date) || o.date <= 0) return null;
    return { date: o.date, duration: typeof o.duration === "number" && Number.isFinite(o.duration) ? o.duration : null };
  } catch {
    return null;
  }
}

/**
 * The time ServerReplay's own file (`arcade_replay_meta.json`) says the recording stood paused, in
 * ms; 0 without the file or the field. A paused stretch is not in the recording's time, so after
 * it `date + r` is that much before the wall clock: the renderer says so.
 */
export function pausedMs(json: string): number {
  try {
    const text = (JSON.parse(json) as Record<string, unknown>).accumulated_paused_time;
    if (typeof text !== "string") return 0;
    const parts = text.split(":").map(Number);
    if (parts.length === 0 || parts.some((p) => !Number.isFinite(p))) return 0;
    return Math.round(parts.reduce((sum, p) => sum * 60 + p, 0) * 1000);
  } catch {
    return 0;
  }
}

/**
 * The time keyframes of a camera path in ReplayMod's `timelines.json`: `{"<name>": [path, path]}`,
 * each path `{keyframes: [{time, properties}]}`; the path whose keyframes carry `timestamp` is the
 * time's. `name` "" is the path on the screen when the file was written (the one a video is
 * exported from); another is one saved under that name. Null when the file has no such path.
 */
export function readTimeKeys(json: string, name = ""): TimeKey[] | null {
  let paths: unknown;
  try {
    paths = (JSON.parse(json) as Record<string, unknown>)[name];
  } catch {
    return null;
  }
  if (!Array.isArray(paths)) return null;
  const keys: TimeKey[] = [];
  for (const p of paths) {
    const frames = typeof p === "object" && p !== null ? (p as { keyframes?: unknown }).keyframes : null;
    if (!Array.isArray(frames)) continue;
    for (const f of frames) {
      if (typeof f !== "object" || f === null) continue;
      const time = (f as { time?: unknown }).time;
      const props = (f as { properties?: unknown }).properties;
      const stamp = typeof props === "object" && props !== null ? (props as { timestamp?: unknown }).timestamp : undefined;
      if (typeof time === "number" && typeof stamp === "number" && Number.isFinite(time) && Number.isFinite(stamp)) keys.push({ video: time, replay: stamp });
    }
  }
  keys.sort((a, b) => a.video - b.video);
  return keys.length >= 2 ? keys : null;
}

/**
 * Whether a path is the one this video was exported from, as far as its length tells: ReplayMod
 * renders from the path's start to its last keyframe, so the video is as long as the path (cut to
 * whole frames). A path changed after the export has another length, most of the time.
 */
export function pathFitsVideo(keys: readonly TimeKey[], videoMs: number, frameMs: number): boolean {
  const end = Math.max(...keys.map((k) => k.video));
  return Math.abs(end - videoMs) <= Math.max(2 * frameMs, 50);
}

// ---- When the picture changes --------------------------------------------------------------------

/**
 * The times in (`from`, `to`] at which `sinceText(since, now)` reads otherwise (src/overlay/state.ts):
 * it rounds to seconds, so "0 s" becomes "1 s" half a second after `since` and counts on every
 * second up to "59 s"; from "1 min" on it changes once a minute (also with hours before it). The
 * unit test holds this against `sinceText` itself.
 */
export function sinceChanges(since: number, from: number, to: number): number[] {
  const out: number[] = [];
  // The text changes at since + 1000 k - 500 for k = 1..60 and for every k that is a whole minute.
  const at = (k: number): number => since + 1000 * k - 500;
  let k = Math.max(1, Math.floor((from - since + 500) / 1000) + 1);
  if (k > 60 && k % 60 !== 0) k += 60 - (k % 60);
  while (at(k) <= to) {
    if (at(k) > from) out.push(at(k));
    k = k < 60 ? k + 1 : k + 60 - (k % 60);
  }
  return out;
}

/** What the card counts from in this state: the step, the wait, what the hands do, each reflex. */
function sinceAnchors(s: OverlayState): number[] {
  const out: number[] = [];
  if (s.plan) out.push(s.plan.since);
  if (s.idle) out.push(s.idle.since);
  const skill = skillLine(s);
  if (skill) out.push(skill.since);
  for (const r of s.reflexes) out.push(r.since);
  return out;
}

/** A reflex of a trace without reaction_end is shown up to and at its `until`: the picture changes just after. */
const JUST_AFTER = 0.001;

/**
 * Every trace time in (`from`, `to`] at which the overlay's picture can change, oldest first: a
 * record that changed the state, a "since" text that counts on, an old trace's reflex that runs
 * out, a chat line that fades and goes (ov3; `chatMs` is how long the page shows one, null for a
 * page without the chat). A superset on purpose (a text the card does not show at the moment
 * counts here too).
 */
export function changeTimes(timeline: Pick<OverlayTimeline, "times" | "states">, from: number, to: number, chatMs: number | null = CHAT_VISIBLE_MS): number[] {
  const out: number[] = [];
  const { times, states } = timeline;
  for (let i = 0; i < times.length; i++) {
    const begin = times[i];
    const end = i + 1 < times.length ? times[i + 1] : Infinity;
    if (end <= from) continue;
    if (begin > to) break;
    if (begin > from) out.push(begin);
    // Within this state's stretch (it ends when the next record changes it), only texts move.
    const lo = Math.max(from, begin);
    const hi = Math.min(to, end);
    for (const since of sinceAnchors(states[i])) for (const t of sinceChanges(since, lo, hi)) if (t < end) out.push(t);
    for (const r of states[i].reflexes) if (r.until !== null && r.until + JUST_AFTER > lo && r.until + JUST_AFTER <= hi) out.push(r.until + JUST_AFTER);
    if (chatMs !== null) for (const line of states[i].chat ?? []) if (line.at + chatMs > lo) for (const t of chatChanges(line.at, chatMs)) if (t > lo && t <= hi && t < end) out.push(t);
  }
  out.sort((a, b) => a - b);
  return out.filter((t, i) => i === 0 || t !== out[i - 1]);
}

/**
 * The frames at which the page is looked at anew, frame 0 first: every frame that is the first at
 * or after a change. `timeOf(frame)` is the trace time the frame shows and must not go back.
 *
 * `minGap` holds the looks apart (a video played fast has a text counting on in every frame): with
 * it a change within `minGap` frames of the last look is drawn `minGap` frames after that one, as
 * the state of that later frame, so nothing is lost and a lone change is still on its frame.
 *
 * `maxGap` is the net under `changeTimes`: a look at the latest that many frames after the last
 * one, change or none. The renderer photographs the page only when it shows something else than
 * before, so a look that finds nothing new costs a seek and no picture; and should a view one day
 * show a time this file does not know of, it is `maxGap` frames late at most, not missing.
 */
export function framesToRender(frames: number, timeOf: (frame: number) => number, changes: readonly number[], minGap = 1, maxGap = Infinity): number[] {
  if (frames <= 0) return [];
  const out = [0];
  const gap = Math.max(1, Math.floor(minGap));
  const most = Math.max(gap, maxGap);
  let j = 0;
  const start = timeOf(0);
  while (j < changes.length && changes[j] <= start) j++;
  let owed = false;
  for (let n = 1; n < frames; n++) {
    const t = timeOf(n);
    if (j < changes.length && changes[j] <= t) {
      owed = true;
      while (j < changes.length && changes[j] <= t) j++;
    }
    const since = n - out[out.length - 1];
    if ((owed && since >= gap) || since >= most) {
      out.push(n);
      owed = false;
    }
  }
  return out;
}

/** One picture of the overlay and the frames it is shown for: from `frame` up to the next picture's. */
export interface HeldPicture {
  frame: number;
  file: string;
}

/**
 * ffmpeg's list of the pictures with how long each is held (its concat reader's format). Each
 * picture is read at the video's frame rate, so its time is a whole frame of the video, and the
 * durations are the differences of the pictures' times rounded to microseconds one by one: their
 * sum never drifts, however many pictures there are. `rate` is the video's, as ffmpeg writes it
 * ("60", "60000/1001"). File names are the list's own directory's, plain.
 */
export function concatList(pictures: readonly HeldPicture[], frames: number, rate: { num: number; den: number }): string {
  const micros = (frame: number): number => Math.round((frame * 1e6 * rate.den) / rate.num);
  const lines = ["ffconcat version 1.0"];
  pictures.forEach((p, i) => {
    const until = i + 1 < pictures.length ? pictures[i + 1].frame : Math.max(frames, p.frame + 1);
    lines.push(`file '${p.file}'`, `option framerate ${rate.num}/${rate.den}`, `duration ${((micros(until) - micros(p.frame)) / 1e6).toFixed(6)}`);
  });
  return `${lines.join("\n")}\n`;
}

// ---- Small readers for the command line ----------------------------------------------------------

/** "75.5", "1:15.5" or "1:02:03" as milliseconds; null for anything else. A leading "-" is taken. */
export function parseClock(text: string): number | null {
  const m = /^(-)?(?:(?:(\d+):)?(\d+):)?(\d+(?:\.\d+)?)$/.exec(text.trim());
  if (!m) return null;
  const ms = ((Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) * 60 + Number(m[4])) * 1000;
  return m[1] ? -ms : ms;
}

/** ffmpeg's frame rate ("60/1", "60000/1001") as a fraction; null when it is none. */
export function parseRate(text: string): { num: number; den: number } | null {
  const m = /^(\d+)(?:\/(\d+))?$/.exec(text.trim());
  if (!m) return null;
  const num = Number(m[1]);
  const den = Number(m[2] ?? 1);
  return num > 0 && den > 0 ? { num, den } : null;
}

/** "1:02:03.4": a time for the console. */
export function clockOf(ms: number): string {
  const sign = ms < 0 ? "-" : "";
  // Rounded to tenths first, so that 59.98 s reads "1:00.0" and not "0:60.0".
  const tenths = Math.round(Math.abs(ms) / 100);
  const h = Math.floor(tenths / 36_000);
  const m = Math.floor((tenths % 36_000) / 600);
  const sec = ((tenths % 600) / 10).toFixed(1).padStart(4, "0");
  return `${sign}${h > 0 ? `${h}:${String(m).padStart(2, "0")}` : m}:${sec}`;
}
