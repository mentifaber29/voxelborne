// ov2: where the video renderer looks for a browser and ffmpeg on each system, and a PNG's size.
// The browser itself and ffmpeg are not started here: the round's record has the run on a real video.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { browserPlaces, findBrowser, findFfmpeg, onPath, pngSize } from "./headless";

test("browserPlaces: where each system installs a browser built on Chromium", () => {
  const mac = browserPlaces("darwin", {}, "/Users/ada");
  assert.equal(mac[0], "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
  assert.ok(mac.includes("/Users/ada/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"));
  const win = browserPlaces("win32", { PROGRAMFILES: "C:\\Program Files", "PROGRAMFILES(X86)": "C:\\Program Files (x86)", LOCALAPPDATA: "C:\\Users\\ada\\AppData\\Local" }, "C:\\Users\\ada");
  assert.equal(win[0], "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe");
  // Edge is on every Windows PC, under the 32-bit programs.
  assert.ok(win.includes("C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"));
  assert.deepEqual(browserPlaces("linux", {}, "/home/ada"), []);
});

test("a program is found by its name on the PATH, by its file when named, and not when it is not there", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "overlay-headless-test-"));
  try {
    // The host's own PATH rules: on Windows a program has its ending and the PATH is split at ";".
    const platform = process.platform === "win32" ? "win32" : "linux";
    const exe = platform === "win32" ? ".exe" : "";
    const ffmpeg = path.join(dir, `ffmpeg${exe}`);
    const ffprobe = path.join(dir, `ffprobe${exe}`);
    const browser = path.join(dir, "chromium");
    for (const file of [ffmpeg, ffprobe, browser]) fs.writeFileSync(file, "");
    const env = { PATH: `${path.join(dir, "nothing")}${path.delimiter}${dir}` };
    assert.equal(onPath("ffmpeg", env, platform), ffmpeg);
    assert.equal(onPath("ffplay", env, platform), null);
    assert.deepEqual(findFfmpeg(null, env), { ffmpeg, ffprobe });
    assert.deepEqual(findFfmpeg(ffmpeg, {}), { ffmpeg, ffprobe });
    assert.deepEqual(findFfmpeg(null, { ...env, OVERLAY_FFMPEG: ffmpeg }), { ffmpeg, ffprobe });
    assert.equal(findFfmpeg(path.join(dir, "missing"), env), null);
    assert.equal(findBrowser(browser, {}), browser);
    assert.equal(findBrowser(null, { OVERLAY_BROWSER: browser }), browser);
    assert.equal(findBrowser(path.join(dir, "missing"), env), null);
    // ffmpeg without the ffprobe beside it or on the PATH is no use: the video's size comes from ffprobe.
    fs.rmSync(ffprobe);
    assert.equal(findFfmpeg(ffmpeg, {}), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("pngSize reads a PNG's header and nothing else", () => {
  const png = Buffer.alloc(33);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(0x0d0a1a0a, 4);
  png.writeUInt32BE(13, 8);
  png.write("IHDR", 12, "latin1");
  png.writeUInt32BE(1920, 16);
  png.writeUInt32BE(1080, 20);
  assert.deepEqual(pngSize(png), { width: 1920, height: 1080 });
  assert.equal(pngSize(Buffer.from("not a picture at all, only text")), null);
  assert.equal(pngSize(Buffer.alloc(4)), null);
});
