# Round ov2: the overlay laid over a video, with one command

2026-12-08, on `main` after hold1 (`f13585ae`). ov1's open point 1: "a video renderer itself (a
headless-browser script and ffmpeg) and the check of the alignment against a real ServerReplay
recording".

What the owner wants (translated): the runs are recorded on the server from the bot's view (rec1),
and he exports videos of the recordings in ReplayMod on his Mac. Such a video has no HUD. In a second
pass one command is to lay the project's overlay over it (the hotbar with health and food, and the
card with what the agent does), not inside ReplayMod and with no mod: the video, the run's trace and
where the video sits in the recording go in, a new video comes out. In the end all runs are to be
made into videos this way, about a hundred hours, so it has to run by itself and its speed matters.

## 1. The command

```bash
npm run overlay -- <video> --trace <run-NN.jsonl> --replay <piece.mcpr>
```

writes `runs/overlay/<the video's name>.mp4`. The source video is only read. For the round's test
video:

```bash
npm run overlay -- "$HOME/Library/Application Support/minecraft/replay_videos/<the video>.mp4" \
  --trace runs/cloud/clara1/vb-clara1-23-clara/run-01.jsonl \
  --replay "$HOME/Library/Application Support/minecraft/replay_recordings/clara1-23.mcpr"
```

| Option | Meaning |
|---|---|
| `--trace <file>` | the run's trace |
| `--replay <file.mcpr>` | the piece of the recording the video was exported from: its start (`metaData.json`'s `date`), and ReplayMod's camera path when it is there (`timelines.json` in the file, or in `<file>.tmp/changed/` where ReplayMod keeps its changes until it packs them in) |
| `--date <epoch ms>` | the recording's start, instead of `--replay` |
| `--timeline <file>`, `--timeline-name <name>` | a `timelines.json` from elsewhere; a path saved under a name instead of the one on the screen |
| `--start <time>`, `--speed <x>` | where in the recording the video begins and how fast it plays it, instead of the camera path (default 0 and 1); a time is seconds, `m:ss` or `h:mm:ss` |
| `--shift <seconds>` | a correction by eye, added to the trace's time of every frame: positive when the overlay is late against the picture |
| `--trace-start <time>` | the trace's time at the video's first frame, with no recording at all |
| `--scale <x>` | how large the overlay is drawn (default: the video's height / 720, so 1.5 on 1080p) |
| `--gear`, `--no-hud`, `--no-card` | the armour beside the hotbar; without the hotbar; without the card |
| `--rate <n>` | at most this many pictures of the overlay a second of video (default 30; 0: every change; less for a video played fast) |
| `--first <time>` | only the video's beginning up to here: a short try, to check the fit |
| `--out <file>`, `--overwrite` | another place for the result; an existing file is kept unless told |
| `--crf <n>`, `--preset <p>` | x264's quality (default 18) and speed (default `medium`) |
| `--encode "<args>"` | ffmpeg's own arguments for the video stream, e.g. `"-c:v h264_videotoolbox -b:v 25M"` |
| `--keep <dir>` | keep the overlay's pictures and ffmpeg's list there |
| `--browser <file>`, `--ffmpeg <file>` | the programs, else `OVERLAY_BROWSER`, `OVERLAY_FFMPEG`, else an installed Chrome, Chromium or Edge and the PATH's ffmpeg (with ffprobe beside it) |

Every refusal is in words and in red, with nothing written: no recording named, a camera path that
is not this video's, a video that lies outside the trace, an output that exists, no browser, no
ffmpeg, the overlay page not built.

## 2. The design, and why

Files: `src/overlay/video.ts` (the command), `src/overlay/videoPlan.ts` (the pure half: the time
mapping, the plan of frames, ffmpeg's list; `videoPlan.test.ts`), `src/overlay/headless.ts` (the
browser over its DevTools pipe, finding the programs, running one; `headless.test.ts`).

### Where the video sits in the trace

ov1 planned `t = (date + v) - t0EpochMs` with `v` the video's time. That holds only for a video
that begins at the recording's start and plays it at speed 1, and a ReplayMod export does neither
by itself: the camera path decides which stretch of the recording lands in the video and how fast.
The test video begins 7.5 s into the recording. So there are three clocks, not two:

- `v`, the video's time from its first frame (frame `n` of a video of steady rate is `n / fps`);
- `r`, the recording's time from its start. ReplayMod's camera path has time keyframes
  (`timelines.json`: `{"": [{keyframes: [{time, properties: {timestamp}}]}, ...]}`): at `time` ms of
  the video the recording stands at `timestamp` ms, with straight lines between keyframes
  (ReplayMod's time path is always linear) and standing still past the path's ends. For the test
  video: `0 -> 7500`, `59413 -> 66913`. A path with several keyframes (a fast stretch, a pause) is a
  line in pieces; one that runs backwards is refused;
- `t`, the trace's time: `t = date + r - t0EpochMs`, `date` from the piece's `metaData.json`,
  `t0EpochMs` from the trace's `run_start.clock` (else `overlay_start.clock`).

The command reads all three from the files, so the owner types no number: `--replay` names the
piece in ReplayMod's own folder, where the path's file lies beside it. A path is taken as this
video's only when it is as long as the video (ReplayMod renders from the path's start to its last
keyframe; the test video is 59.400 s, its path 59.413 s); one of another length (changed after the
export) is refused with what to say instead, not used and not silently dropped. With no path file at
all (a piece straight from the bucket) the video is taken to begin at the recording's start at
speed 1, and the command says so.

What else an export can differ in, and what the command does with it:

- **The piece.** A run is recorded in pieces of 30 minutes, each a `.mcpr` with a `date` of its own:
  the sum above holds for every piece, the command only has to be given the piece the video was
  exported from. A wrong piece or another run's trace puts the video outside the trace: refused.
- **Frame rate and size.** Read from the video (ffprobe). The overlay's pictures get the video's
  frame rate in ffmpeg's list, so each sits on a whole frame also at 59.94 a second; the page is
  drawn at the video's size. A frame rate that is not steady is warned about.
- **A recording that stood paused** (ServerReplay's `arcade_replay_meta.json`,
  `accumulated_paused_time`): the paused time is not in `r`, so after a pause `date + r` is early.
  The command warns; the test piece has none.
- **A video cut or joined after the export**: `--start`, `--speed`, `--shift` or `--trace-start`.

### A picture per change, not per frame

A video has 60 frames a second; the overlay changes when a record changes its state and when one
of the card's "since" texts counts on ("12 s" every second, "3 min" every minute). A screenshot per
frame would be 216,000 an hour. Instead:

1. `changeTimes` (pure) lists every trace time at which the picture can change: the times of the
   records that change the state (the same `OverlayTimeline` the page folds), the moments each
   "since" text reads otherwise (`sinceChanges`, held against `sinceText` itself by a test), and an
   old trace's reflex running out. A superset on purpose.
2. `framesToRender` (pure) gives the first frame at or after each change, at most `--rate` a second
   (a video played fast has a text counting in every frame; a change inside the gap is drawn at the
   gap's end as that frame's state), and a look once a second at least as the net under the list:
   should a view one day show a time `videoPlan.ts` does not know of, it is a second late, not lost.
3. For each such frame the page is set to the frame's trace time (`window.overlay.seek(t)`, then
   every `<img>` waited for) and asked what it shows (`document.body.innerHTML`). Only when that
   differs from the last picture is a screenshot taken. So a look that finds nothing new costs a
   seek and no picture.
4. ffmpeg reads the pictures through its concat reader with each one's duration and holds every
   picture until the next (`overlay=eof_action=repeat`). `concatList` writes `option framerate
   <the video's>` for every picture, so the picture's time is a whole frame of the video (without it
   ffmpeg reads pictures at 25 a second and their times snap to 40 ms), and writes each duration as
   the difference of two times rounded to microseconds, so the sum never drifts.

The page and its components were not changed. The item icons the video's stretch shows are loaded
into the page before the first picture, so none arrives late.

### The browser: its DevTools pipe, no package

The renderer needs six commands of the DevTools protocol (the page's size, a transparent
background, an address, a script, a screenshot, the end). Every browser built on Chromium speaks
them over two pipes when started with `--remote-debugging-pipe` (JSON, each message ended by a zero
byte): 150 lines in `headless.ts`, no dependency, no port. `playwright-core` (Apache-2.0) would have
been allowed and would have needed an installed browser all the same; without it the command runs
with what is there, which on the owner's Windows PC is Edge even with no Chrome. The page comes
from a control service of the command's own on a free port, as `replayLive.ts` starts one: it serves
the built page, the trace (`/control/agents/run/trace`) and the icons from the client jar.

`--scale`: the page's layout is fixed (a hotbar slot 40 px, the card 420 px), made for the
dashboard. The browser draws it `scale` times as large (a layout of `width / scale`, each of its
pixels `scale` of the picture's), so everything grows together; 1.5 on 1080p gives a slot of 60 px,
the size of the game's own HUD at GUI scale 3.

## 3. Measurements

All on the owner's Mac (Apple M4, 10 cores, macOS 26.5; Chrome 158, ffmpeg 9.1 from brew). **The
machine was not idle**: the owner's game stood open beside it (50 to 100 % of a core), another
session's work ran, and the load average without this round's own jobs was 3 at the first runs and
9 to 14 at the later ones. The same encode took 33 s at the first and 50 to 70 s at the later ones,
so the figures are a range, and a quiet machine is at its lower end.

**The test video** (59.4 s, 1920x1080, 60 frames a second, 3,564 frames, 190.1 MB at 25.6 Mbit/s):

| | Result |
|---|---|
| The plan | 162 looks at the page for 3,564 frames |
| Drawing | 148 pictures in 9.4 s under load; at the first run (the plan then held the pictures 100 ms apart) 128 in 7.5 s: about 50 ms a look, and a second for the browser's start |
| A picture | a PNG of 1920x1080, 64 to 103 KB |
| Encoding, x264 `medium` crf 18 | 32.7 s at the first run (109 frames a second); 50 to 70 s under load |
| In all | 40.4 s at the first run, **40.8 s a minute of video**; 70 to 80 s under load |
| The result | 44.6 MB (6.0 Mbit/s), 3,564 frames |

**What the time goes into** (the same video, ffmpeg alone, one run each at a load of 3 to 6, then
two each at 12 and more):

| | Seconds | Result |
|---|---|---|
| Decoding the source only | 3.3 | |
| Decoding and the overlay filter, no encoding | 6.3 | |
| x264 `medium` crf 18, no overlay | 28.7 | 45 MB |
| x264 `medium` crf 18, with the overlay | 32.7; under load 50.7, 52.2 | 44.6 MB |
| x264 `fast` crf 18 | under load 41.3, 44.9 | 44.8 MB |
| x264 `veryfast` crf 18 | 20.0; under load 28.7, 31.2 | 43.0 MB |
| `h264_videotoolbox` at 25 Mbit/s (the Mac's hardware) | 18.0 | 171 MB |
| `h264_videotoolbox` at 12 Mbit/s | 17.7 | 87 MB |

So the overlay itself is cheap (3 s a minute of video in ffmpeg, 5 to 9 s of drawing): **the
encoder is the cost**, and it would be the same for any way of burning an overlay into a video.

**Half an hour** (a piece's length): a plain 1080p60 video of 30 minutes, made for the test, with
the trace's second half hour (`--trace-start 30:00`, `--preset veryfast`, under load; the plan as
it was then, pictures 100 ms apart and no look a second): 2,712 looks, 2,364 pictures in 145 s
(4.8 s a minute of video), 108,000 frames
encoded in 643 s (168 frames a second), 789 s in all: **26.3 s a minute of video**. At its end
the pictures still sit on their frames: at three of the last changes (frames 107,901, 107,937 and
107,997) the frame before shows the old picture and the frame itself the new one (PSNR in the
changed region 26 to 33 dB against the right picture, 9 to 11 dB against the other). As the
command plans now (at most 30 pictures a second, a look a second), each of the run's six half
hours is 2,780 to 3,450 looks for 1,800 to 2,830 changes (computed, not drawn): 5 to 6 s of
drawing a minute of video.

**An hour of video** therefore takes, on this Mac as busy as it was: 5 to 6 minutes of drawing
and 20 to 35 minutes of encoding with `veryfast`, 35 to 70 with `medium`: **25 to 40 minutes with
`--preset veryfast`, 40 to 75 with the default**. A hundred hours of video are 40 to 125 hours of
computing, by itself, one video after another (x264 uses every core, so two at once gain nothing).

**Encoding twice.** The source is ReplayMod's own x264 at 25.6 Mbit/s; the result is encoded again.
Measured against the source on a quarter of the picture the overlay does not touch (the top right
960x540):

| | PSNR | SSIM |
|---|---|---|
| x264 `medium` crf 18 | 48.1 dB | 0.9936 (the round's result itself: 0.9928) |
| x264 `fast` crf 18 | 46.8 dB | 0.9923 |
| x264 `veryfast` crf 18 | 44.9 dB | 0.9885 |
| `h264_videotoolbox` 25 Mbit/s | 47.0 dB | 0.9940 |
| `h264_videotoolbox` 12 Mbit/s | 42.1 dB | 0.9841 |

In the result's frames looked at (the default's) no difference from the source is to be seen. The
default stays `medium` at crf 18 (a quarter of the source's size at 48 dB); `--preset veryfast`
saves a third of the encoding time for 3 dB. The loss is avoided at its source, not here: a higher bitrate or a lossless
preset in ReplayMod's export costs only disk, and this command reads whatever ffmpeg reads.

## 4. The check on the test video

The video: the owner's export (2026-12-08) of the first minute of clara1's run 23
(the recording's first piece, `2026-12-08--<time>.mcpr`; the copy in ReplayMod's folder is byte
for byte the bucket's). The result: `runs/overlay/<the video's name>.mp4`.

**What the files said.** The piece's `date` is 1796704066776, the trace's `t0EpochMs`
1796704066182: the recording began 0.594 s after the trace. ReplayMod's path
(`clara1-23.mcpr.tmp/changed/timelines.json`) has `0 -> 7500` and `59413 -> 66913`: the video begins
7.5 s into the recording at speed 1. So frame `n` shows `t = 8094 ms + n / 60 s`: the video is the
trace from 0:08.1 to 1:07.5. With ov1's formula alone (the video taken to begin at the recording's
start) the overlay would have been 7.5 s early.

**What the picture shows against the overlay**, frame by frame (PNG sheets made with ffmpeg from
the result and looked at; the video has no HUD of its own, so the marks are the dropped logs the
bot picks up, each of which the trace has as a `hotbar` record):

| Event | The picture | The overlay | Apart |
|---|---|---|---|
| The first log | the item lies before the bot up to frame 417, is gone in 418 and 419 (the game takes the item away and plays its flight to the player), flies in 420 to 426 | the log appears in slot 1 at frame 423 (trace 15,144 ms, video 7.050 s) | the overlay 5 frames late (83 ms) |
| The second log | the item lies there up to frame 1105, is gone in 1106, flies in 1107 to 1114 | the count becomes 2 at frame 1107 (trace 26,535 ms, video 18.441 s) | 1 frame (17 ms) |
| The ninth log | the bot looks up into the leaves; no item is seen leaving | the count becomes 9 at frame 2805 (video 46.734 s) | not measurable |

So the overlay follows the picture by 1 to 5 frames and is never ahead of it, at 7 s as at 18 s:
no drift within the minute. The lag is the trace's own: its `hotbar` record is written when the
bot's process has read the packet, the recording when the server sent it. Nothing was shifted by
hand, and nothing needs to be for a HUD.

The rest of the overlay against the trace and the picture, at eight moments: "no task" before
`run_start` (video 2.0 s), then the goal and "thinking"; the reflex "Leg logs" from 2.5 s with its
seconds counting, up to 26.4 s when the fourth log is in the hotbar; the plan's step 1/6 from 5.6 s;
`mc.collect` from 26.4 s while the bot stands under the trunk and takes the logs above it; health and
food full throughout (the trace has no `vitals` record in that minute); at 59.0 s nine logs, the
step 53 s old, `mc.collect` 33 s. Every "since" text read was the trace's difference rounded.

One thing the card shows that the picture does not: from 8.5 s to 26.4 s it says "a program" (the
model called `run_program`; the body held the program back until the reflex was over). That is
ov1's reading of a trace without a `program_start` so far (`state.ts`, `brain_llm`), not this
round's.

**How a user finds the fit when the files do not give it** (a piece from the bucket with no path
beside it, a video cut afterwards):

1. Best: name the piece in ReplayMod's own folder with `--replay`; the path is read from there.
2. Else `--start`: the time of the path's first time keyframe in ReplayMod (the keyframe's
   "timestamp"), and `--speed` when the path does not play at 1.
3. Else by eye: `--first 30 --out try.mp4`, find an item the bot picks up, step through the frames
   (a player's frame step, or `ffmpeg -ss <t> -frames:v 1`), read how far the hotbar's count is from
   the frame the item vanishes in, and give it as `--shift` (positive when the overlay is late).

The PNGs looked at are in the session's scratch directory
(`<scratchpad>/overlay-render/`, gone after a restart):
`final/frames_416-427_bottom.png`, `final/frames_2798-2809_bottom.png`, `final/frame_59.0.png`,
`sync/out_frames_1104-1119.png`, `sync/out_slot_frames_1104-1109.png`, `cards/cards_sheet.png`, and
the source's own frames `sync/src_frames_416-431_bottom.png`, `sync/src_frames_1056-1116_step3.png`,
`sync/src_overview_every2s.png`.

## 5. Checks

- `src/overlay/videoPlan.test.ts` (14 tests): the map from a start and a speed and from ReplayMod's
  keyframes (the test video's own file), a path in pieces, one that runs backwards; the files'
  readers; the trace time of a frame with the test video's numbers; `sinceChanges` against
  `sinceText` over four hours; `changeTimes`; `framesToRender` (the first frame at or after a
  change, the gap, the look a second); `concatList` (no drift over 5,000 pictures at 59.94 a
  second); the command line's readers.
- `src/overlay/headless.test.ts` (3 tests): where a browser is looked for on macOS and Windows, a
  program on the PATH and by its file, ffmpeg without ffprobe refused, a PNG's size. The browser
  and ffmpeg themselves are not started by a unit test.
- By hand: the command on the test video (section 4), on its first seconds with each way of saying
  where it sits (`--replay` with the path, the bucket's copy with `--start 7.5`, `--date` with
  `--speed 2`, `--trace-start`), and each refusal (an output that is there, no recording named, a
  video outside the trace, a path of another length, a browser that is not there).
- `npm run typecheck` clean. `npm test`, run once: 5,048 tests, 5,035 passed, 9 failed, 4 skipped
  (308 s, with the machine's load near 19 and another session's unfinished changes of `src/body`
  and `src/brain` in the working tree). Four are the known ones of this machine at HEAD
  (`supervisor` "stop and remake", `programs` "the guard and taskkill", `boxControl` "the state",
  `lavaHandover` 10z). The other five are path plans and walks of `src/body`
  (`jumps10c.test.ts` "10c follow-up, z10a-s5's place", `veinFloor13b.test.ts:132`,
  `vines19f5.test.ts:418`, `waterBridge13f.test.ts:272` and `:304`). Their four files run alone
  right after passed 51 of 51 (48 s, load 8), which points at the full run's load; why a plan
  differs under load was not looked into. None is in `src/overlay`, and this round touched
  nothing they import.

## 6. Open

- **Windows is untried.** Nothing in the code is the Mac's (the browser and ffmpeg are looked for
  per system, Edge among them), and the pipe to the browser is the one other drivers use on
  Windows, but no run was made there.
- **The fonts are the system's** ("Segoe UI" on Windows, Arial on the Mac; the page's own choice):
  the same video rendered on two systems differs in its letters.
- **Speed.** The encoder is nearly all of it (section 3). Not tried: a batch command over a folder
  of videos (today one call a video; a shell loop does it), encoding on a second machine, and
  whether ReplayMod can export faster or smaller.
- **A team's trace.** The page shows the root bot's overlay; a sub-agent's recording has no overlay
  of its own (the page's `trace=` reads the records without `bot`).
- **Only the recording's first piece was checked**, and only its first minute. The sum is the same
  for a later piece (its own `date`), but none was exported yet; whether `date + r` holds after
  hours inside one piece (the server's clock against the recording's time) shows there.
- **A recording that stood paused** is only warned about, not corrected.
- **`gameAge`** (ov1's fallback across machines) is not used: in the cloud the server and the agent
  share a VM and its clock.
- ReplayMod's time path was read as straight lines between keyframes, as its file says
  (`"type": "linear"`); a path whose video is not as long as the path (a render cut short) is
  refused and needs `--start`.
- An hour of video leaves 4,000 to 6,000 PNGs (0.5 GB) in the temp directory while it runs.
- The card's "a program" before a program has begun (section 4) is ov1's.
