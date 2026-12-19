import http from "node:http";

/**
 * What a proxied answer may put under the dashboard's own address (ctl1b, after the second review).
 *
 * The control service passes requests on to other processes (`/control/peers/<id>/...`, any process
 * in the registry, which every container of the box can write) and to the planner (`/api`). Their
 * answers come back under the dashboard's address, where a paired browser keeps the supervisor's key.
 * So no upstream decides what that address serves: only a fixed set of types, each with a fixed set
 * of headers, and always `nosniff` and a sandbox policy, under which nothing an answer holds runs as
 * the dashboard's page. Anything else is answered 502.
 */

/** The kinds an answer may be, by its media type. */
const KINDS: Record<string, "json" | "event-stream" | "ndjson" | "png" | "octet"> = {
  "application/json": "json",
  "text/event-stream": "event-stream",
  "application/x-ndjson": "ndjson",
  "image/png": "png",
  "application/octet-stream": "octet"
};

export type AnswerKind = (typeof KINDS)[string];

/** The peers' answers: their state (JSON), the event stream, a trace, the navigator's images and the icons. */
export const PEER_KINDS: readonly AnswerKind[] = ["json", "event-stream", "ndjson", "png"];
/** The planner's routes (pipeline/src/settlement_planner/service/routers): JSON, its event stream, a package's schematic. */
export const PLANNER_KINDS: readonly AnswerKind[] = ["json", "event-stream", "octet"];

/** Always on a proxied answer: the type is the one named, and nothing in it runs as the dashboard's page. */
export const PROXIED_HEADERS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "sandbox"
};

/** A request's headers that never go on to a peer or the planner: the browser's secrets and where it came from. */
const NOT_PASSED_ON = ["origin", "referer", "cookie", "authorization", "x-supervisor-key", "proxy-authorization"];

export function requestHeaders(req: http.IncomingMessage, host: string): http.OutgoingHttpHeaders {
  const headers: http.OutgoingHttpHeaders = { ...req.headers, host };
  for (const name of NOT_PASSED_ON) delete headers[name];
  return headers;
}

const SAFE_FILENAME = /^[A-Za-z0-9._-]{1,120}$/;

/** What a download's name must end in, by its kind: the upstream never picks the extension (third review). */
const EXTENSIONS: Partial<Record<AnswerKind, { endings: readonly string[]; fallback: string }>> = {
  // A trace is JSON lines: the agent names its files run-01.jsonl.
  ndjson: { endings: [".ndjson", ".jsonl"], fallback: "trace.ndjson" },
  octet: { endings: [".schem"], fallback: "download.bin" }
};

/** A download's name: the upstream's plain one if it ends as its kind's do, else the kind's own. */
export function downloadName(disposition: string | string[] | undefined, kind: AnswerKind): string {
  const rule = EXTENSIONS[kind] ?? { endings: [".bin"], fallback: "download.bin" };
  const text = Array.isArray(disposition) ? disposition[0] : disposition;
  const match = /(?:^|;)\s*filename="?([^";]+)"?/i.exec(text ?? "");
  const name = match?.[1] ?? "";
  const ending = rule.endings.find((e) => name.toLowerCase().endsWith(e));
  return SAFE_FILENAME.test(name) && ending !== undefined && name.length > ending.length ? name : rule.fallback;
}

/** The routes of images that never change under their address: the icons, the textures, a decision's images. */
const IMAGE_ROUTE = /^\/control\/(?:peers\/[^/?]+\/)?(?:icons\/[^?]+|textures\/[^?]+|agents\/[^/?]+\/decisions\/\d+\/images\/\d+)(?:\?|$)/;
/** The longest a passed image is kept by the browser: a day. */
const MAX_IMAGE_AGE = 86400;

/** A PNG's caching: the upstream's lifetime only on an image route, at most a day; anything else is not kept. */
export function imageCache(path: string | undefined, upstream: string | string[] | undefined): string {
  const match = typeof upstream === "string" ? /^(public|private), max-age=(\d{1,10})(, immutable)?$/.exec(upstream) : null;
  if (!match || !path || !IMAGE_ROUTE.test(path)) return "no-store";
  return `${match[1]}, max-age=${Math.min(Number(match[2]), MAX_IMAGE_AGE)}`;
}

/**
 * The status and headers that go back for an upstream's answer, or null when it may not (a type not
 * allowed here, a redirect, or no type on an answer with a body).
 */
export function answerHeaders(answer: http.IncomingMessage, allowed: readonly AnswerKind[], path?: string): { status: number; headers: http.OutgoingHttpHeaders; kind: AnswerKind | null } | null {
  const status = answer.statusCode ?? 502;
  // No informational answer and no redirect (its Location would send the page elsewhere); errors pass.
  if (status < 200 || (status >= 300 && status < 400 && status !== 304) || status > 599) return null;
  const type = String(answer.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  const length = answer.headers["content-length"];
  const empty = status === 204 || status === 304 || length === "0";
  const kind = KINDS[type] ?? null;
  if (kind === null && !empty) return null;
  if (kind !== null && !allowed.includes(kind)) return null;
  const headers: http.OutgoingHttpHeaders = { ...PROXIED_HEADERS };
  if (kind !== null) headers["Content-Type"] = kind === "json" || kind === "event-stream" || kind === "ndjson" ? `${type}; charset=utf-8` : type;
  if (typeof length === "string" && /^\d{1,12}$/.test(length) && kind !== "event-stream") headers["Content-Length"] = length;
  if (kind === "event-stream") {
    headers["Cache-Control"] = "no-store, no-transform";
    headers["X-Accel-Buffering"] = "no";
  } else if (kind === "png") {
    // A navigator's image or an icon never changes under its address; on any other path a PNG is not kept.
    headers["Cache-Control"] = imageCache(path, answer.headers["cache-control"]);
  } else {
    headers["Cache-Control"] = "no-store";
  }
  if (kind === "ndjson" || kind === "octet") {
    headers["Content-Disposition"] = `attachment; filename="${downloadName(answer.headers["content-disposition"], kind)}"`;
  }
  return { status, headers, kind };
}

export interface PassOn {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  /** Where it goes: a loopback address and a path (with its query). */
  hostname: string;
  port: number;
  path: string;
  allowed: readonly AnswerKind[];
  /** Who answers, for the refusals' words ("the dashboard at 127.0.0.1:8770"). */
  who: string;
  /** A JSON refusal as the server writes it: 502 for an answer that may not come back or none at all. */
  fail: (status: number, detail: string) => void;
  /** What to say when nothing answers (the reason is the connection's error); default "<who> does not answer (<reason>)". */
  down?: (reason: string) => string;
  /** How long the upstream may take until its headers (default HEADERS_MS), and to send a body that is no event stream (BODY_MS). */
  headersMs?: number;
  bodyMs?: number;
}

/** An upstream that has not begun its answer by then is a 502: a dashboard that accepts and never answers holds up nothing. */
export const HEADERS_MS = 5_000;
/** A body that is no event stream and has not ended by then is cut off: a download (a trace, a schematic) gets BODY_MS, an answer of data BODY_DATA_MS (a stream has no limit). */
export const BODY_MS = 60_000;
export const BODY_DATA_MS = 15_000;

/**
 * Passes one request on and its answer back, through the rules above: the browser's secrets and its
 * Origin stay here, the answer comes back only as one of `allowed`, with fixed headers, `nosniff` and
 * a sandbox policy, an event stream chunk by chunk. The control service (peers, the planner) and the
 * supervisor (its dashboard, the planner) use this one function (ctl1c).
 */
export function passOn(o: PassOn): void {
  const headers = requestHeaders(o.req, `${o.hostname}:${o.port}`);
  // Until the upstream's headers: a limit, then a 502 (third review: one that stays silent held up the page).
  const waiting = setTimeout(() => upstream.destroy(Object.assign(new Error(`no answer within ${(o.headersMs ?? HEADERS_MS) / 1000} s`), { code: "ETIMEDOUT" })), o.headersMs ?? HEADERS_MS);
  const upstream = http.request({ hostname: o.hostname, port: o.port, path: o.path, method: o.req.method, headers }, (answer) => {
    clearTimeout(waiting);
    const passed = answerHeaders(answer, o.allowed, o.path);
    if (!passed) {
      answer.resume();
      o.fail(502, `${o.who} answered with something this address does not pass on (${String(answer.headers["content-type"] ?? "no type").slice(0, 60)}, ${answer.statusCode})`);
      return;
    }
    o.res.writeHead(passed.status, passed.headers);
    // An event stream: every chunk at once, and no limit. Any other body ends in time or is cut off.
    if (passed.kind === "event-stream") o.res.flushHeaders();
    else {
      const slow = setTimeout(() => o.res.destroy(), o.bodyMs ?? (passed.kind === "ndjson" || passed.kind === "octet" ? BODY_MS : BODY_DATA_MS));
      o.res.on("close", () => clearTimeout(slow));
    }
    // An upstream that breaks off its body: the answer is ended as broken, never left open.
    answer.on("aborted", () => o.res.destroy());
    answer.on("error", () => o.res.destroy());
    answer.on("close", () => {
      if (!answer.complete) o.res.destroy();
    });
    answer.pipe(o.res);
  });
  upstream.on("close", () => clearTimeout(waiting));
  upstream.on("error", (error) => {
    const reason = error.message || ((error as NodeJS.ErrnoException).code ?? "no answer");
    if (!o.res.headersSent) o.fail(502, o.down ? o.down(reason) : `${o.who} does not answer (${reason})`);
    else o.res.destroy();
  });
  o.res.on("close", () => upstream.destroy());
  o.req.pipe(upstream);
}
