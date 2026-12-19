import crypto from "node:crypto";
import fs from "node:fs";
import type http from "node:http";
import path from "node:path";

/**
 * The dashboard's page as one place serves it: `/` and `/index.html`, `/static/...` and `/overlay`
 * from pipeline/ui's build, or a page that says how to build it. The control service serves it
 * (src/control/server.ts) and, since ctl1c, the supervisor on the PC (src/supervisor/http.ts), each
 * with a content policy of its own. Nothing outside the build is served.
 */

/** src/control -> the repository root, the same from tsx and from dist/. */
const REPO_ROOT = path.resolve(__dirname, "..", "..");

/** pipeline/ui builds into the planner's static directory; the control service and the supervisor serve the same build. */
export const UI_BUILD_DIR = path.join(REPO_ROOT, "pipeline", "src", "settlement_planner", "service", "static");

export const DEFAULT_PLANNER_URL = "http://127.0.0.1:8768";

export const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8"
};

export const FALLBACK_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Agent control</title>
<style>body{font-family:"Segoe UI",Arial,sans-serif;background:#111418;color:#e8edf2;margin:40px;max-width:720px}code{background:#1e242c;padding:2px 6px;border-radius:4px}a{color:#64b58a}</style></head>
<body><h1>The dashboard is not built</h1><p>The service runs, but pipeline/ui has no build yet. Build it once:</p>
<p><code>cd pipeline/ui; npm ci; npm run build</code></p><p>Then reload this page.</p></body></html>`;

export interface PageOptions {
  /** pipeline/ui's build output; null: the page that says how to build it. */
  uiDir: string | null | undefined;
  /**
   * The page's and its files' headers: X-Content-Type-Options and a Content-Security-Policy. A function
   * gets an HTML page's text (null for a file), so that a policy can name its inline styles' hashes.
   */
  headers: Readonly<Record<string, string>> | ((html: string | null) => Readonly<Record<string, string>>);
  /** A JSON refusal (404, 400) as the server writes it. */
  fail: (res: http.ServerResponse, status: number, detail: string) => void;
}

/** Serves the page or one of its files for a GET or HEAD; answers 404 for anything else under these paths. */
/** A file there now (one removed between the look and the read is handled where it is read). */
function isFile(file: string): boolean {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** An HTML page of the build, or null when it is not there (also when it went away while it was read). */
function readPage(file: string): string | null {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

/** The SHA-256 of each inline <style> block of a page, as a content policy names them ('sha256-...'). */
export function inlineStyleHashes(html: string): string[] {
  return [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => `'sha256-${crypto.createHash("sha256").update(m[1], "utf8").digest("base64")}'`);
}

export function servePage(req: http.IncomingMessage, res: http.ServerResponse, url: URL, o: PageOptions): void {
  const dir = o.uiDir ? path.resolve(o.uiDir) : null;
  const index = dir ? path.join(dir, "index.html") : null;
  const headersFor = (html: string | null): Readonly<Record<string, string>> => (typeof o.headers === "function" ? o.headers(html) : o.headers);
  const body = (file: string): void => {
    if (req.method === "HEAD") return void res.end();
    // A file removed between the look and the read (a build running): the answer breaks off, the service goes on.
    const stream = fs.createReadStream(file);
    stream.on("error", () => res.destroy());
    stream.pipe(res);
  };
  /** An HTML page: read whole (a few hundred bytes), so its headers can name what it holds. */
  const page = (html: string): void => {
    res.writeHead(200, { "Content-Type": TYPES[".html"], "Cache-Control": "no-store", ...headersFor(html) });
    res.end(req.method === "HEAD" ? undefined : html);
  };
  // ov1: the overlay page alone (pipeline/ui's overlay.html), for a recorder or a headless browser.
  if (dir && (url.pathname === "/overlay" || url.pathname === "/overlay.html")) {
    const overlay = path.join(dir, "overlay.html");
    const html = readPage(overlay);
    if (html !== null) return page(html);
  }
  if (url.pathname === "/" || url.pathname === "/index.html") {
    return page((index ? readPage(index) : null) ?? FALLBACK_PAGE);
  }
  if (dir && url.pathname.startsWith("/static/")) {
    let wanted: string;
    try {
      wanted = decodeURIComponent(url.pathname.slice("/static".length));
    } catch {
      return o.fail(res, 400, "not a path this service reads");
    }
    // A name the build never has: an NTFS stream ("index.html::$DATA") or a short name ("INDEX~1.HTM").
    if (/[:~]/.test(wanted)) return o.fail(res, 404, `nothing at ${url.pathname}`);
    const file = path.resolve(dir, `.${wanted}`);
    // Nothing outside the build: "/static/../../.env" resolves out of it and is refused.
    if (file.startsWith(dir + path.sep) && isFile(file)) {
      const immutable = file.includes(`${path.sep}assets${path.sep}`);
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache", ...headersFor(null) });
      body(file);
      return;
    }
  }
  o.fail(res, 404, `nothing at ${url.pathname}`);
}
