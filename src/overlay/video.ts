/**
 * The overlay laid over a video (ov2): `npm run overlay -- <video> --trace <run-NN.jsonl> --replay <piece.mcpr>`.
 *
 * Why it exists: the runs are recorded on the server from the bot's view (rec1: ServerReplay, files in
 * ReplayMod's format), and such a recording has no HUD. The owner exports a video of a recording in
 * ReplayMod, and this command lays the project's overlay over it afterwards: the hotbar with health
 * and food where the game's HUD would be, and the card with the goal, the plan's step and what the
 * agent's hands do. One command, no mod and nothing inside ReplayMod: the video, the run's trace and
 * the recording's piece go in, a new video comes out. The source video is only read.
 *
 * How (the pure half is src/overlay/videoPlan.ts, the browser and the programs src/overlay/headless.ts):
 *
 * 1. Where the video sits in the trace is worked out from the files: the recording's start from the
 *    piece's metaData.json, the stretch of the recording the video shows from ReplayMod's camera
 *    path (timelines.json in the piece or in the folder ReplayMod keeps beside it), the trace's clock
 *    from the trace. `--start`, `--speed`, `--shift`, `--trace-start` say it by hand.
 * 2. The overlay page (`/overlay?trace=...`, ov1, unchanged) is loaded in a browser without a window
 *    at the video's size, from a control service of this command's own that serves the page, the
 *    trace and the item icons (the owner's client jar), as src/overlay/replayLive.ts does.
 * 3. The page is not photographed for every frame of the video but looked at for every frame at
 *    which its picture can change (and once a second at least): `window.overlay.seek(t)`, and a
 *    screenshot with a transparent background when what the page shows is not what the last
 *    picture showed. A minute of video is 3,600 frames and some dozens of pictures.
 * 4. ffmpeg lays the pictures over the video, each held from its frame to the next one's, and
 *    encodes the result. The sound, when the video has any, is copied.
 * The boss bar (ov6) is the one thing drawn that the trace does not have: its packets are read from
 * the recording (src/overlay/bossBars.ts) and laid into a copy of the trace that the page is served.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import dotenv from "dotenv";
import { Budget } from "../control/budget";
import { ControlHub } from "../control/hub";
import { startControlServer } from "../control/server";
import { AGENT_BOUNDS } from "../control/settings";
import { UI_BUILD_DIR } from "../control/staticPage";
import { findBrowser, findFfmpeg, HeadlessPage, pngSize, runProgram } from "./headless";
import { readBossBars } from "./bossBars";
import { defaultJarPath, ZipReader } from "./icons";
import { CHAT_VISIBLE_MS, OverlayTimeline } from "./state";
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
  straightMap,
  syncFromClocks,
  traceAt,
  type HeldPicture,
  type VideoMap,
  type VideoSync
} from "./videoPlan";

const REPO_ROOT = path.resolve(__dirname, "..", "..");

const USAGE = `Usage: npm run overlay -- <video> --trace <run-NN.jsonl> --replay <piece.mcpr> [options]

Lays the overlay (hotbar, health and food, the card with what the agent does) over a video exported
from ReplayMod and writes a new video; the source is only read. The overlay is drawn from the run's
trace, so the command has to know which moment of the trace each frame shows.

Where the video sits in the run:
  --trace <file>          the run's trace (run-NN.jsonl)
  --replay <file.mcpr>    the piece of the recording the video was exported from: its start is read
                          from it, and ReplayMod's camera path when it is there (timelines.json in
                          the file or in <file>.tmp/changed/): which stretch the video shows, how fast
  --date <epoch ms>       the recording's start, instead of --replay
  --timeline <file>       a timelines.json from elsewhere; --timeline-name <name> for a saved path
  --start <time>          where in the recording the video begins, instead of the camera path
                          (default 0: at the recording's start); seconds, m:ss or h:mm:ss
  --speed <x>             recording seconds a video second (default 1)
  --shift <seconds>       a correction by eye, added to the trace's time of every frame: positive
                          when the overlay is late against the picture, negative when it is early
                          (written --shift=-0.1)
  --trace-start <time>    the trace's time at the video's first frame, with no recording at all

What is drawn:
  --scale <x>             how large (default: the video's height / 720, so 1.5 on 1080p)
  --no-gear               leave out the armour beside the hotbar (drawn by default, ov5; --gear is still taken)
  --ui-dir <dir>          the overlay page's build to draw with (default pipeline/ui's; ov6: a build of
                          its own lets a long drawing go on while the dashboard is built again)
  --no-boss               leave out the boss bar (the dragon's health, read from the recording; ov6)
  --no-hud, --no-card     leave out the hotbar or the card
  --no-chat               leave out the chat's lines (the game's chat as the trace has it, at the bottom left,
                          in the game's font when the client jar is there)
  --chat-font system      the chat in the system's font even with a client jar
  --chat-seconds <n>      how long a chat line is shown (default 10, as in the game)
  --rate <n>              at most this many pictures of the overlay a second of video (default 30, so a
                          change is a frame late at most; 0: every change; less for a video played fast)
  --first <time>          only the video's beginning up to here (a short try, to check the fit)

The result:
  --out <file>            default runs/overlay/<the video's name>.mp4; an existing file is kept unless --overwrite
  --crf <n>, --preset <p> x264's quality (default 18) and speed (default medium)
  --encode "<args>"       ffmpeg's own arguments for the video stream, instead of x264 with the two above
  --keep <dir>            keep the overlay's pictures and ffmpeg's list there
  --pictures <dir>        only draw: the overlay's pictures and ffmpeg's list (pictures.ffconcat) into that
                          directory and no video, for a pipeline of one's own that encodes once

Programs: --browser <file> (else OVERLAY_BROWSER, else an installed Chrome, Chromium or Edge),
          --ffmpeg <file> (else OVERLAY_FFMPEG, else the PATH's). Item icons come from the client
          jar (MC_CLIENT_JAR, else the launcher's); without it an item is a tile with its name.`;

class Refusal extends Error {}

const red = (text: string): string => (process.stderr.isTTY ? `\x1b[31m${text}\x1b[0m` : text);

interface VideoInfo {
  width: number;
  height: number;
  rate: { num: number; den: number };
  frames: number;
  durationMs: number;
  steady: boolean;
}

async function probe(ffprobe: string, file: string): Promise<VideoInfo> {
  const text = await runProgram(ffprobe, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate,avg_frame_rate,nb_frames,duration:format=duration", "-of", "json", file]);
  const o = JSON.parse(text) as { streams?: Array<Record<string, unknown>>; format?: Record<string, unknown> };
  const s = o.streams?.[0];
  if (!s) throw new Refusal(`${file} has no video stream`);
  const rate = parseRate(String(s.r_frame_rate ?? ""));
  const width = Number(s.width);
  const height = Number(s.height);
  if (!rate || !(width > 0) || !(height > 0)) throw new Refusal(`${file}: ffprobe tells no size or frame rate`);
  const seconds = Number(s.duration ?? o.format?.duration);
  const counted = Number(s.nb_frames);
  const frames = counted > 0 ? counted : Math.round((seconds * rate.num) / rate.den);
  if (!(frames > 0)) throw new Refusal(`${file}: ffprobe tells no length`);
  return { width, height, rate, frames, durationMs: (frames * 1000 * rate.den) / rate.num, steady: String(s.avg_frame_rate ?? "") === String(s.r_frame_rate ?? "") };
}

interface Options {
  trace: string;
  replay: string | null;
  date: number | null;
  timeline: string | null;
  timelineName: string;
  startMs: number | null;
  speed: number | null;
  shiftMs: number;
  traceStartMs: number | null;
}

/** Where the video sits in the trace, from the files and the command line; `said` tells in words what was used. */
function resolveSync(o: Options, video: VideoInfo, timeline: OverlayTimeline, said: (line: string) => void): VideoSync {
  const frameMs = (1000 * video.rate.den) / video.rate.num;
  if (o.traceStartMs !== null) {
    const map = straightMap(0, o.speed ?? 1);
    said(`sync       by hand: the video's first frame is ${clockOf(o.traceStartMs)} of the trace, speed ${o.speed ?? 1}`);
    return { map, replayStartsAt: o.traceStartMs + o.shiftMs };
  }
  let date = o.date;
  let keys = null as ReturnType<typeof readTimeKeys>;
  let keysFrom = "";
  if (o.replay) {
    let zip: ZipReader;
    try {
      zip = new ZipReader(o.replay);
    } catch (error) {
      throw new Refusal(`${o.replay} cannot be read as a recording (${error instanceof Error ? error.message : String(error)}); give the recording's start with --date <epoch ms>`);
    }
    const meta = readReplayMeta(zip.read("metaData.json")?.toString("utf8") ?? "");
    if (!meta) throw new Refusal(`${o.replay} has no metaData.json with a date: not a recording in ReplayMod's format`);
    date ??= meta.date;
    const paused = pausedMs(zip.read("arcade_replay_meta.json")?.toString("utf8") ?? "");
    if (paused > 0) console.warn(red(`The recording stood paused for ${clockOf(paused)} in all: after a pause the overlay is that much early. Check the fit there and correct it with --shift.`));
    // The path as ReplayMod last had it: its changes wait in a folder beside the file until it packs them in.
    const beside = path.join(`${o.replay}.tmp`, "changed", "timelines.json");
    const packed = zip.read("timelines.json");
    const text = fs.existsSync(beside) ? fs.readFileSync(beside, "utf8") : (packed?.toString("utf8") ?? null);
    if (text !== null && !o.timeline) {
      keys = readTimeKeys(text, o.timelineName);
      keysFrom = fs.existsSync(beside) ? beside : `${path.basename(o.replay)}'s timelines.json`;
    }
  }
  if (o.timeline) {
    keys = readTimeKeys(fs.readFileSync(o.timeline, "utf8"), o.timelineName);
    keysFrom = o.timeline;
    if (!keys) throw new Refusal(`${o.timeline} has no camera path${o.timelineName ? ` named "${o.timelineName}"` : ""} with time keyframes`);
  }
  const clock = timeline.clock;
  if (date === null) throw new Refusal("Where does the video sit in the run? Give the recording's piece with --replay <file.mcpr> (or its start with --date, or the trace's time at the first frame with --trace-start).");
  if (!clock) throw new Refusal(`${o.trace} has no clock (run_start.clock, overlay_start.clock: a trace from before ov1); say the trace's time at the video's first frame with --trace-start`);

  let map: VideoMap;
  if (o.startMs !== null || o.speed !== null) {
    map = straightMap(o.startMs ?? 0, o.speed ?? 1);
    said(`path       by hand: the video begins ${clockOf(o.startMs ?? 0)} into the recording, speed ${o.speed ?? 1}`);
  } else if (keys) {
    if (!pathFitsVideo(keys, video.durationMs, frameMs)) {
      throw new Refusal(
        `The camera path in ${keysFrom} is ${clockOf(Math.max(...keys.map((k) => k.video)))} long and the video ${clockOf(video.durationMs)}: it is not the path this video was exported from (changed since?). ` +
          "Say where the video begins in the recording with --start <time> (and --speed), or name the right file with --timeline."
      );
    }
    map = { keys, outside: 0 };
    const a = keys[0];
    const b = keys[keys.length - 1];
    said(`path       ReplayMod's (${keysFrom}): the video begins ${clockOf(a.replay)} into the recording${keys.length === 2 ? `, speed ${Number(((b.replay - a.replay) / (b.video - a.video)).toFixed(3))}` : `, ${keys.length} time keyframes`}`);
  } else {
    map = straightMap(0, 1);
    said("path       none found: the video is taken to begin at the recording's start, speed 1 (--start, --speed say otherwise)");
  }
  const problem = mapProblem(map);
  if (problem) throw new Refusal(`The video's place in the recording cannot be used: ${problem}.`);
  const sync = syncFromClocks(map, date, clock.t0EpochMs, o.shiftMs);
  said(`recording  began ${new Date(date).toISOString()}, ${((date - clock.t0EpochMs) / 1000).toFixed(3)} s after the trace${o.shiftMs ? `; shifted by ${o.shiftMs / 1000} s by hand` : ""}`);
  return sync;
}

/** The script that sets the page to a trace time and tells what it shows then, once its icons are there. */
function seekScript(t: number): string {
  return `(async () => {
    await window.overlay.seek(${JSON.stringify(t)});
    for (let round = 0; round < 50; round++) {
      const waiting = [...document.images].filter((image) => !image.complete);
      if (waiting.length === 0) break;
      await Promise.all(waiting.map((image) => new Promise((done) => { image.addEventListener("load", done, { once: true }); image.addEventListener("error", done, { once: true }); })));
      await new Promise((done) => requestAnimationFrame(() => done(null)));
    }
    return document.body.innerHTML;
  })()`;
}

/** The script that loads every icon the video's stretch shows before the first picture, so that none arrives late. */
function preloadScript(urls: string[]): string {
  return `(async () => {
    window.__overlayIcons = await Promise.all(${JSON.stringify(urls)}.map((url) => new Promise((done) => {
      const image = new Image();
      image.onload = image.onerror = () => done(image);
      image.src = url;
    })));
    return window.__overlayIcons.length;
  })()`;
}

function itemNames(timeline: OverlayTimeline, from: number, to: number): string[] {
  const names = new Set<string>();
  const states = [timeline.at(from), ...timeline.states.filter((_, i) => timeline.times[i] > from && timeline.times[i] <= to)];
  for (const s of states) for (const item of [...(s.hotbar ?? []), s.offhand, s.armor?.head, s.armor?.chest, s.armor?.legs, s.armor?.feet]) if (item) names.add(item.name);
  return [...names];
}

function readArgs() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        trace: { type: "string" },
        replay: { type: "string" },
        date: { type: "string" },
        timeline: { type: "string" },
        "timeline-name": { type: "string" },
        start: { type: "string" },
        speed: { type: "string" },
        shift: { type: "string" },
        "trace-start": { type: "string" },
        scale: { type: "string" },
        gear: { type: "boolean" },
        "no-gear": { type: "boolean" },
        "no-boss": { type: "boolean" },
        "ui-dir": { type: "string" },
        "no-hud": { type: "boolean" },
        "no-card": { type: "boolean" },
        "no-chat": { type: "boolean" },
        "chat-seconds": { type: "string" },
        "chat-font": { type: "string" },
        rate: { type: "string" },
        first: { type: "string" },
        out: { type: "string" },
        overwrite: { type: "boolean" },
        crf: { type: "string" },
        preset: { type: "string" },
        encode: { type: "string" },
        keep: { type: "string" },
        pictures: { type: "string" },
        browser: { type: "string" },
        ffmpeg: { type: "string" },
        help: { type: "boolean", short: "h" }
      }
    });
  } catch (error) {
    // A value that begins with a dash is written with "=": --shift=-0.1
    throw new Refusal(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE}`);
  }
}

async function main(): Promise<number> {
  const { values, positionals } = readArgs();
  if (values.help || positionals.length !== 1 || !values.trace) {
    console.log(USAGE);
    return values.help ? 0 : 2;
  }
  dotenv.config({ path: path.join(REPO_ROOT, ".env") });

  const number = (name: string, text: string | undefined, min: number): number | null => {
    if (text === undefined) return null;
    const n = Number(text);
    if (!Number.isFinite(n) || n < min) throw new Refusal(`--${name} must be a number of ${min} or more, not "${text}"`);
    return n;
  };
  const clock = (name: string, text: string | undefined): number | null => {
    if (text === undefined) return null;
    const ms = parseClock(text);
    if (ms === null) throw new Refusal(`--${name} must be a time (seconds, m:ss or h:mm:ss), not "${text}"`);
    return ms;
  };

  const shift = Number(values.shift ?? 0);
  if (!Number.isFinite(shift)) throw new Refusal(`--shift must be a number of seconds, not "${values.shift}"`);

  const source = path.resolve(positionals[0]);
  const trace = path.resolve(values.trace);
  for (const file of [source, trace, values.replay, values.timeline]) if (file && !fs.existsSync(file)) throw new Refusal(`${file} is not there`);
  const out = path.resolve(values.out ?? path.join(REPO_ROOT, "runs", "overlay", `${path.basename(source, path.extname(source))}.mp4`));
  if (out === source) throw new Refusal("The result would be written over the source video: name another file with --out.");
  if (!values.pictures && fs.existsSync(out) && !values.overwrite) throw new Refusal(`${out} is there already; --overwrite writes it anew, --out names another file`);

  const programs = findFfmpeg(values.ffmpeg ?? null);
  if (!programs) throw new Refusal("ffmpeg and ffprobe were not found: install ffmpeg, or name it with --ffmpeg <file> or OVERLAY_FFMPEG.");
  const browser = findBrowser(values.browser ?? null);
  const namedBrowser = values.browser ?? process.env.OVERLAY_BROWSER;
  if (!browser) throw new Refusal(namedBrowser ? `The browser ${namedBrowser} is not there (--browser, OVERLAY_BROWSER).` : "No browser to draw the overlay with: install Chrome, Chromium or Edge, or name one with --browser <file> or OVERLAY_BROWSER.");
  const uiDir = values["ui-dir"] ? path.resolve(values["ui-dir"]) : UI_BUILD_DIR;
  if (!fs.existsSync(path.join(uiDir, "overlay.html"))) throw new Refusal(values["ui-dir"] ? `${uiDir} holds no overlay page (overlay.html): name a build of pipeline/ui.` : "The overlay page is not built. Build it once: cd pipeline/ui && npm ci && npm run build");

  const began = Date.now();
  const video = await probe(programs.ffprobe, source);
  const frameMs = (1000 * video.rate.den) / video.rate.num;
  const firstMs = clock("first", values.first);
  const frames = firstMs === null ? video.frames : Math.max(1, Math.min(video.frames, Math.ceil(firstMs / frameMs)));
  console.log(`video      ${path.basename(source)}: ${video.width}x${video.height}, ${Number((video.rate.num / video.rate.den).toFixed(3))} frames a second, ${video.frames} frames (${clockOf(video.durationMs)})${frames < video.frames ? `; only the first ${frames}` : ""}`);
  if (!video.steady) console.warn(red("The video's frame rate is not steady: its frames are taken to be evenly apart, so the overlay may be a few frames off in places."));

  const timeline = OverlayTimeline.fromText(fs.readFileSync(trace, "utf8"));
  if (timeline.times.length === 0) throw new Refusal(`${trace} has no record the overlay reads`);
  const sync = resolveSync(
    {
      trace,
      replay: values.replay ? path.resolve(values.replay) : null,
      date: number("date", values.date, 1),
      timeline: values.timeline ? path.resolve(values.timeline) : null,
      timelineName: values["timeline-name"] ?? "",
      startMs: clock("start", values.start),
      speed: number("speed", values.speed, 0),
      shiftMs: Math.round(shift * 1000),
      traceStartMs: clock("trace-start", values["trace-start"])
    },
    video,
    timeline,
    (line) => console.log(line)
  );
  // ov6: the boss bars of the recording, each at the trace's time of its packet, laid into a copy of the trace.
  let served = trace;
  let timelineOf = timeline;
  const bossFrom = values.replay && !values["no-boss"] && values["trace-start"] === undefined ? path.resolve(values.replay) : null;
  if (bossFrom) {
    let version = "";
    let zip: ZipReader | null = null;
    try {
      zip = new ZipReader(bossFrom);
      version = String((JSON.parse(zip.read("metaData.json")?.toString("utf8") ?? "{}") as { mcversion?: unknown }).mcversion ?? "");
    } catch {
      zip = null;
    }
    const changes = zip && version ? readBossBars(zip, version) : [];
    const records = changes
      .map((c) => ({ t: Math.round(sync.replayStartsAt + c.at), type: "boss_bar", id: c.id, action: c.action, ...(c.title !== undefined ? { title: c.title } : {}), ...(c.health !== undefined ? { health: c.health } : {}), ...(c.color !== undefined ? { color: c.color } : {}) }))
      .filter((r) => r.t >= timeline.start && r.t <= timeline.end);
    if (records.length > 0) {
      const titles = [...new Set(changes.filter((c) => c.action === "add").map((c) => c.title))].join(", ");
      console.log(`boss bar   ${titles || "untitled"}: ${records.length} changes from the recording, ${clockOf(records[0].t)} to ${clockOf(records[records.length - 1].t)} of the trace`);
      const lines = fs.readFileSync(trace, "utf8").split(/\r?\n/).filter((line) => line.trim());
      served = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "voxelborne-overlay-trace-")), path.basename(trace));
      fs.writeFileSync(served, [...lines, ...records.map((r) => JSON.stringify(r))].join("\n") + "\n");
      timelineOf = OverlayTimeline.fromText(fs.readFileSync(served, "utf8"));
    }
  }
  const shown = (frame: number): number => traceAt(sync, frame * frameMs);
  const from = shown(0);
  const to = shown(frames - 1);
  console.log(`trace      ${path.basename(trace)}: the video shows ${clockOf(from)} to ${clockOf(to)} of ${clockOf(timeline.start)} to ${clockOf(timeline.end)}`);
  if (to < timeline.start || from > timeline.end) throw new Refusal("The video lies outside the trace (before its first record or after its last): another run's trace, another piece of the recording, or a wrong --start.");
  if (from < timeline.start - 1000 || to > timeline.end + 1000) console.warn(red("A part of the video lies outside the trace: there the overlay stands at the trace's first or last state."));

  // The page holds a time outside the trace at the trace's ends, so the plan does too.
  const held = (frame: number): number => Math.max(timeline.start, Math.min(timeline.end, shown(frame)));
  const rate = number("rate", values.rate, 0) ?? 30;
  const gap = rate > 0 ? Math.max(1, Math.round(video.rate.num / video.rate.den / rate)) : 1;
  // A look a second at least, as the net under the plan (videoPlan.ts says why).
  if (values["chat-font"] !== undefined && values["chat-font"] !== "system" && values["chat-font"] !== "game") throw new Refusal(`--chat-font is "game" or "system", not "${values["chat-font"]}"`);
  const systemFont = values["chat-font"] === "system";
  const chatMs = values["no-chat"] ? null : Math.round((number("chat-seconds", values["chat-seconds"], 0.5) ?? CHAT_VISIBLE_MS / 1000) * 1000);
  const plan = framesToRender(frames, held, changeTimes(timelineOf, held(0), held(frames - 1), chatMs), gap, Math.round(video.rate.num / video.rate.den));
  console.log(`plan       ${plan.length} looks at the overlay page, of ${frames} frames`);

  const scale = number("scale", values.scale, 0.1) ?? video.height / 720;
  const kept = values.pictures ?? values.keep;
  const work = kept ? path.resolve(kept) : fs.mkdtempSync(path.join(os.tmpdir(), "voxelborne-overlay-"));
  fs.mkdirSync(work, { recursive: true });
  const ledger = fs.mkdtempSync(path.join(os.tmpdir(), "voxelborne-overlay-service-"));
  const budget = new Budget({ root: ledger });
  const hub = new ControlHub({ budget, settings: () => ({ file: path.join(ledger, "settings.json"), exists: false, saved: budget.settings(), effective: null, bounds: { ...AGENT_BOUNDS }, readOnly: true }) });
  hub.setProcess({ kind: "agent", label: `overlay of ${path.basename(trace)}`, readOnly: true });
  hub.subTrace("run", served);
  const server = await startControlServer({ hub, budget, root: ledger, port: 0, readOnly: true, uiDir, plannerUrl: "http://127.0.0.1:9" });
  if (!defaultJarPath()) console.warn(red("No client jar for the item icons (MC_CLIENT_JAR): the items are tiles with their names."));

  let page: HeadlessPage | null = null;
  const pictures: HeldPicture[] = [];
  let drawMs = 0;
  let scaled = false;
  try {
    const drawBegan = Date.now();
    page = await HeadlessPage.open({ browser, width: video.width, height: video.height, scale });
    const query = new URLSearchParams({ trace: "/control/agents/run/trace", hud: values["no-hud"] ? "0" : "1", card: values["no-card"] ? "0" : "1", gear: values["no-gear"] ? "0" : "1", boss: values["no-boss"] ? "0" : "1", chat: chatMs === null ? "0" : "1", chatSeconds: String((chatMs ?? CHAT_VISIBLE_MS) / 1000), chatFont: systemFont ? "0" : "1" });
    await page.goto(`${server.url}overlay?${query.toString()}`);
    const info = await page.evaluate<{ start: number; end: number; chat?: boolean; font?: boolean } | null>("(async () => { for (let i = 0; i < 200 && !window.overlay; i++) await new Promise((r) => setTimeout(r, 50)); if (!window.overlay) return null; await window.overlay.ready; return window.overlay.info(); })()");
    if (!info) {
      const problem = await page.evaluate<string | null>("document.querySelector('.ov-problem')?.textContent ?? null");
      throw new Refusal(`The overlay page did not load the trace${problem ? `: ${problem}` : ""}.`);
    }
    if (info.start !== timeline.start || info.end !== timeline.end) throw new Refusal("The built overlay page reads the trace otherwise than this code: build it again (cd pipeline/ui && npm run build).");
    if (chatMs !== null && !info.chat) throw new Refusal("The built overlay page is older than this code and draws no chat lines: build it again (cd pipeline/ui && npm run build), or leave them out with --no-chat.");
    if (chatMs !== null) console.log(`chat       ${info.font ? "in the game's font (the client jar's)" : systemFont ? "in the system's font (--chat-font system)" : "in the system's font: no client jar with the game's font (MC_CLIENT_JAR), or an overlay page built before ov3b"}`);
    await page.evaluate(preloadScript([...itemNames(timeline, held(0), held(frames - 1)).map((name) => `/control/icons/${name}`), "/control/textures/entity/shield_base_nopattern"]));

    let last: string | null = null;
    let told = Date.now();
    for (let i = 0; i < plan.length; i++) {
      const frame = plan[i];
      const html = await page.evaluate<string>(seekScript(shown(frame)));
      if (html !== last) {
        last = html;
        const png = await page.screenshot();
        const size = pngSize(png);
        if (!size) throw new Error("the browser's screenshot is no PNG");
        if (size.width !== video.width || size.height !== video.height) scaled = true;
        const file = `p${String(pictures.length).padStart(6, "0")}.png`;
        fs.writeFileSync(path.join(work, file), png);
        pictures.push({ frame, file });
      }
      if (Date.now() - told > 5000) {
        told = Date.now();
        console.log(`overlay    ${i + 1} of ${plan.length} looks, ${pictures.length} pictures`);
      }
    }
    drawMs = Date.now() - drawBegan;
  } catch (error) {
    if (!kept) fs.rmSync(work, { recursive: true, force: true });
    throw error;
  } finally {
    await page?.close();
    hub.stop();
    await server.close();
    fs.rmSync(ledger, { recursive: true, force: true });
  }
  console.log(`overlay    ${pictures.length} pictures in ${(drawMs / 1000).toFixed(1)} s (${browser})`);

  const list = path.join(work, "pictures.ffconcat");
  fs.writeFileSync(list, concatList(pictures, frames, video.rate));
  if (values.pictures) {
    console.log(`done       ${pictures.length} pictures and pictures.ffconcat for ${frames} frames in ${work}; no video (--pictures)`);
    return 0;
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const encode = values.encode ? values.encode.split(/\s+/).filter(Boolean) : ["-c:v", "libx264", "-preset", values.preset ?? "medium", "-crf", String(number("crf", values.crf, 0) ?? 18), "-pix_fmt", "yuv420p"];
  // A picture a pixel off the video's size (a scale that does not divide it) is brought to it.
  const filter = `${scaled ? `[1:v]scale=${video.width}:${video.height}[o];[0:v][o]` : "[0:v][1:v]"}overlay=0:0:format=auto:eof_action=repeat[v]`;
  const encodeBegan = Date.now();
  try {
    await runProgram(
      programs.ffmpeg,
      [
        "-hide_banner", "-loglevel", "error", "-stats", "-y",
        "-i", source,
        "-f", "concat", "-safe", "0", "-i", list,
        "-filter_complex", filter,
        "-map", "[v]", "-map", "0:a?", "-c:a", "copy",
        ...encode,
        ...(frames < video.frames ? ["-frames:v", String(frames)] : []),
        ...(/\.(mp4|mov|m4v)$/i.test(out) ? ["-movflags", "+faststart"] : []),
        out
      ],
      { onStderr: (text) => process.stderr.write(text) }
    );
  } finally {
    process.stderr.write("\n");
    if (!kept) fs.rmSync(work, { recursive: true, force: true });
  }
  const encodeMs = Date.now() - encodeBegan;

  const result = await probe(programs.ffprobe, out);
  const minutes = (frames * frameMs) / 60_000;
  const total = (Date.now() - began) / 1000;
  console.log(`encoded    ${result.frames} frames in ${(encodeMs / 1000).toFixed(1)} s (${encode.join(" ")})`);
  console.log(`done       ${out}: ${(fs.statSync(out).size / 1e6).toFixed(1)} MB (the source: ${(fs.statSync(source).size / 1e6).toFixed(1)} MB); ${total.toFixed(1)} s in all, ${(total / minutes).toFixed(1)} s a minute of video`);
  if (result.frames !== frames) console.warn(red(`The result has ${result.frames} frames, the plan had ${frames}: look at it before using it.`));
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(red(error instanceof Refusal ? error.message : `The overlay could not be rendered: ${error instanceof Error ? error.message : String(error)}`));
    process.exit(1);
  }
);
