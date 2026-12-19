/**
 * A browser without a window, and the programs the video renderer starts (ov2, src/overlay/video.ts):
 * the overlay page is drawn in a browser installed on this machine and photographed with a
 * transparent background, and ffmpeg lays the pictures over the video.
 *
 * Why no package for the browser: the renderer needs six commands of the DevTools protocol (a
 * page's size, its background, an address, a script, a screenshot, the end), and every browser built
 * on Chromium speaks them over two pipes when it is started with `--remote-debugging-pipe`: JSON
 * messages, each ended by a zero byte. That is this file. A driver package would be a dependency
 * of megabytes for the same six commands and would still need a browser installed; so the renderer
 * runs with what is there: Chrome or Chromium, or Edge, which every Windows PC has.
 *
 * Nothing here is one machine's: the browser and ffmpeg are looked for where each system installs
 * them and on the PATH, and `OVERLAY_BROWSER`, `OVERLAY_FFMPEG` (or the command's `--browser`,
 * `--ffmpeg`) name them otherwise.
 */
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Readable, Writable } from "node:stream";

// ---- Finding the programs ------------------------------------------------------------------------

/** A program of that name on the PATH (with the system's endings on Windows), or null. */
export function onPath(name: string, env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string | null {
  const endings = platform === "win32" ? (env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";").filter(Boolean) : [""];
  const sep = platform === "win32" ? ";" : ":";
  for (const dir of (env.PATH ?? env.Path ?? "").split(sep).filter(Boolean)) {
    for (const ending of endings) {
      const file = path.join(dir, name + ending.toLowerCase());
      if (isFile(file)) return file;
    }
  }
  return null;
}

function isFile(file: string): boolean {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Where a browser built on Chromium is installed on each system, the most usual first. */
export function browserPlaces(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): string[] {
  if (platform === "darwin") {
    const apps = ["Google Chrome.app/Contents/MacOS/Google Chrome", "Chromium.app/Contents/MacOS/Chromium", "Microsoft Edge.app/Contents/MacOS/Microsoft Edge"];
    // A Mac's places, with its own separator on any host (the tests run on Windows too).
    return ["/Applications", path.posix.join(home, "Applications")].flatMap((root) => apps.map((app) => path.posix.join(root, app)));
  }
  if (platform === "win32") {
    const roots = [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter((r): r is string => !!r);
    const apps = [["Google", "Chrome", "Application", "chrome.exe"], ["Microsoft", "Edge", "Application", "msedge.exe"], ["Chromium", "Application", "chrome.exe"]];
    return apps.flatMap((app) => roots.map((root) => path.win32.join(root, ...app)));
  }
  return [];
}

/** The browser to draw with: the one named, else an installed one, else one on the PATH; null when there is none. */
export function findBrowser(named: string | null = null, env: NodeJS.ProcessEnv = process.env): string | null {
  const wanted = named ?? env.OVERLAY_BROWSER ?? null;
  if (wanted) return isFile(wanted) ? wanted : onPath(wanted, env);
  for (const place of browserPlaces(process.platform, env)) if (isFile(place)) return place;
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "chrome", "msedge"]) {
    const found = onPath(name, env);
    if (found) return found;
  }
  return null;
}

/** ffmpeg (the one named, on the PATH, or where a package manager puts it) and the ffprobe beside it. */
export function findFfmpeg(named: string | null = null, env: NodeJS.ProcessEnv = process.env): { ffmpeg: string; ffprobe: string } | null {
  const wanted = named ?? env.OVERLAY_FFMPEG ?? null;
  const ffmpeg = wanted ? (isFile(wanted) ? wanted : onPath(wanted, env)) : (onPath("ffmpeg", env) ?? ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg"].find(isFile) ?? null);
  if (!ffmpeg) return null;
  const beside = path.join(path.dirname(ffmpeg), path.basename(ffmpeg).replace(/ffmpeg/i, "ffprobe"));
  const ffprobe = isFile(beside) ? beside : onPath("ffprobe", env);
  return ffprobe ? { ffmpeg, ffprobe } : null;
}

// ---- The browser ---------------------------------------------------------------------------------

interface Waiting {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

export interface HeadlessOptions {
  browser: string;
  /** The picture's size in pixels: the video's. */
  width: number;
  height: number;
  /** How large the page is drawn: its layout is `width / scale` wide, each of its pixels `scale` of the picture's. */
  scale: number;
  /** How long one command may take, ms (a page that never loads is told, not waited for). */
  timeoutMs?: number;
}

/** One page of a browser without a window, over the DevTools pipe. */
export class HeadlessPage {
  private nextId = 1;
  private readonly waiting = new Map<number, Waiting>();
  private readonly events = new Map<string, Array<(params: Record<string, unknown>) => void>>();
  private pieces: Buffer[] = [];
  private session: string | null = null;
  private gone: Error | null = null;
  private readonly errors: string[] = [];

  private constructor(private readonly child: ChildProcess, private readonly profile: string, private readonly timeoutMs: number) {
    const out = child.stdio[4] as Readable;
    out.on("data", (chunk: Buffer) => this.read(chunk));
    child.stderr?.on("data", (chunk: Buffer) => {
      this.errors.push(chunk.toString("utf8"));
      if (this.errors.length > 40) this.errors.shift();
    });
    const end = (why: string): void => {
      if (this.gone) return;
      this.gone = new Error(`the browser ended (${why})${this.errors.length > 0 ? `: ${this.errors.join("").trim().split("\n").slice(-3).join(" | ")}` : ""}`);
      for (const w of this.waiting.values()) {
        clearTimeout(w.timer);
        w.reject(this.gone);
      }
      this.waiting.clear();
    };
    child.once("exit", (code, signal) => end(signal ? `signal ${signal}` : `code ${code}`));
    child.once("error", (error) => end(error.message));
  }

  static async open(o: HeadlessOptions): Promise<HeadlessPage> {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "voxelborne-overlay-browser-"));
    const args = [
      "--headless=new",
      "--remote-debugging-pipe",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-background-networking",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "--hide-scrollbars",
      "--mute-audio",
      "--force-color-profile=srgb",
      `--window-size=${Math.ceil(o.width / o.scale)},${Math.ceil(o.height / o.scale)}`,
      "about:blank"
    ];
    // fd 3 is the browser's way in, fd 4 its way out.
    const child = spawn(o.browser, args, { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"], windowsHide: true });
    const page = new HeadlessPage(child, profile, o.timeoutMs ?? 60_000);
    try {
      const { targetId } = (await page.send("Target.createTarget", { url: "about:blank" }, null)) as { targetId: string };
      const { sessionId } = (await page.send("Target.attachToTarget", { targetId, flatten: true }, null)) as { sessionId: string };
      page.session = sessionId;
      await page.send("Page.enable");
      await page.send("Emulation.setDeviceMetricsOverride", { width: Math.round(o.width / o.scale), height: Math.round(o.height / o.scale), deviceScaleFactor: o.scale, mobile: false });
      // No background at all: what the page does not paint stays transparent in the screenshot.
      await page.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
      return page;
    } catch (error) {
      await page.close();
      throw error;
    }
  }

  private read(chunk: Buffer): void {
    let from = 0;
    for (let zero = chunk.indexOf(0, from); zero !== -1; zero = chunk.indexOf(0, from)) {
      this.pieces.push(chunk.subarray(from, zero));
      const text = (this.pieces.length === 1 ? this.pieces[0] : Buffer.concat(this.pieces)).toString("utf8");
      this.pieces = [];
      from = zero + 1;
      this.take(text);
    }
    if (from < chunk.length) this.pieces.push(chunk.subarray(from));
  }

  private take(text: string): void {
    let message: { id?: number; method?: string; params?: Record<string, unknown>; result?: unknown; error?: { message?: string } };
    try {
      message = JSON.parse(text) as typeof message;
    } catch {
      return;
    }
    if (typeof message.id === "number") {
      const w = this.waiting.get(message.id);
      if (!w) return;
      this.waiting.delete(message.id);
      clearTimeout(w.timer);
      if (message.error) w.reject(new Error(message.error.message ?? "the browser refused a command"));
      else w.resolve(message.result);
      return;
    }
    if (message.method) for (const listener of this.events.get(message.method) ?? []) listener(message.params ?? {});
  }

  /** One command of the DevTools protocol; `session` null speaks to the browser itself. */
  private send(method: string, params: Record<string, unknown> = {}, session: string | null = this.session): Promise<unknown> {
    if (this.gone) return Promise.reject(this.gone);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new Error(`the browser did not answer ${method} within ${Math.round(this.timeoutMs / 1000)} s`));
      }, this.timeoutMs);
      this.waiting.set(id, { resolve, reject, timer });
      (this.child.stdio[3] as Writable).write(`${JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) })}\0`);
    });
  }

  private once(event: string): Promise<void> {
    return new Promise((resolve) => {
      const listener = (): void => {
        this.events.set(event, (this.events.get(event) ?? []).filter((l) => l !== listener));
        resolve();
      };
      this.events.set(event, [...(this.events.get(event) ?? []), listener]);
    });
  }

  /** Loads an address and waits until the page and what it loads at once are there. */
  async goto(url: string): Promise<void> {
    const loaded = this.once("Page.loadEventFired");
    const answer = (await this.send("Page.navigate", { url })) as { errorText?: string };
    if (answer.errorText) throw new Error(`the browser could not load ${url}: ${answer.errorText}`);
    await loaded;
  }

  /** Runs a script in the page and gives what it returns (a promise is waited for), as JSON gives it. */
  async evaluate<T>(expression: string): Promise<T> {
    const answer = (await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as {
      result?: { value?: unknown };
      exceptionDetails?: { text?: string; exception?: { description?: string } };
    };
    if (answer.exceptionDetails) throw new Error(`the page's script failed: ${answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text ?? "unknown"}`);
    return answer.result?.value as T;
  }

  /** The page as it is drawn now, a PNG of the picture's size with what is not painted left transparent. */
  async screenshot(): Promise<Buffer> {
    const answer = (await this.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true })) as { data: string };
    return Buffer.from(answer.data, "base64");
  }

  async close(): Promise<void> {
    if (!this.gone) {
      const exited = new Promise<void>((resolve) => this.child.once("exit", () => resolve()));
      this.send("Browser.close", {}, null).catch(() => undefined);
      const timer = setTimeout(() => this.child.kill(), 5000);
      await exited;
      clearTimeout(timer);
    }
    // The browser's own files of this one run; on Windows a file may be held a moment longer.
    try {
      fs.rmSync(this.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // left in the temp directory
    }
  }
}

/** A PNG's width and height from its header; null when the bytes are no PNG. */
export function pngSize(png: Buffer): { width: number; height: number } | null {
  if (png.length < 24 || png.readUInt32BE(0) !== 0x89504e47 || png.toString("latin1", 12, 16) !== "IHDR") return null;
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

// ---- Running a program ---------------------------------------------------------------------------

/** Runs a program to its end and gives what it wrote; rejects with its last lines when it failed. */
export function runProgram(file: string, args: readonly string[], o: { onStderr?: (text: string) => void } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const out: Buffer[] = [];
    let tail = "";
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      tail = (tail + text).slice(-4000);
      o.onStderr?.(text);
    });
    child.once("error", (error) => reject(new Error(`${file} could not be started: ${error.message}`)));
    child.once("exit", (code, signal) => {
      if (code === 0) resolve(Buffer.concat(out).toString("utf8"));
      else reject(new Error(`${path.basename(file)} ended with ${signal ?? `code ${code}`}: ${tail.trim().split(/[\r\n]+/).slice(-6).join(" | ")}`));
    });
  });
}
