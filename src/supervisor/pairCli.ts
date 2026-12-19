// npm run supervisor:pair (round ctl1b), on the PC:
//
//   npm run supervisor:pair                         a new pairing code and its link (the running supervisor's)
//   npm run supervisor:pair -- --list               the paired browsers: label, when
//   npm run supervisor:pair -- --forget <label|all> forget one (or all): its key is refused at once
//
// It proves itself to the supervisor with the admin token from SUPERVISOR_DIR/token, which only the
// PC's own user reads. Only when nothing listens on the supervisor's port do --list and --forget work
// on the file of the paired browsers itself (a forget then holds from the supervisor's next start). A
// supervisor that answers otherwise than as expected (another one, another token, no answer in time)
// is said so, and nothing is changed: it keeps the keys it knows.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import dotenv from "dotenv";
import { mainCheckout } from "../server/dockerPool";
import { pairLink, readToken, supervisorDir, supervisorPort, tokenFile } from "./config";
import { Pairing, PairedFileError } from "./pairing";

const REPO_ROOT = path.resolve(__dirname, "..", "..");

/** The supervisor's answer; refused: nothing listens on the port; failed: anything else that is not an answer. */
export type AskResult = { kind: "answer"; status: number; body: Record<string, unknown> } | { kind: "refused" } | { kind: "failed"; reason: string };

export function ask(port: number, token: string | null, method: string, route: string, body?: unknown, timeoutMs = 10_000): Promise<AskResult> {
  return new Promise((resolve) => {
    const text = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: route,
        method,
        timeout: timeoutMs,
        agent: false,
        headers: { host: `127.0.0.1:${port}`, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(text !== undefined ? { "content-type": "application/json", "content-length": Buffer.byteLength(text) } : {}) }
      },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (c: string) => (data += c));
        res.on("end", () => {
          let parsed: Record<string, unknown> = {};
          try {
            parsed = JSON.parse(data) as Record<string, unknown>;
          } catch {
            // not JSON: the status says enough
          }
          resolve({ kind: "answer", status: res.statusCode ?? 0, body: parsed });
        });
      }
    );
    req.on("timeout", () => req.destroy(Object.assign(new Error(`no answer within ${timeoutMs / 1000} s`), { code: "ETIMEDOUT" })));
    req.on("error", (error: NodeJS.ErrnoException) => resolve(error.code === "ECONNREFUSED" ? { kind: "refused" } : { kind: "failed", reason: error.message }));
    req.end(text);
  });
}

const USAGE = `npm run supervisor:pair                          a new pairing code for the Control page
npm run supervisor:pair -- --list                the paired browsers
npm run supervisor:pair -- --forget <label|all>  forget a paired browser (or all)`;

export interface PairCommandOptions {
  env: Record<string, string | undefined>;
  port: number;
  dir: string;
  token: string | null;
  out: (line: string) => void;
  err: (line: string) => void;
  timeoutMs?: number;
}

/** What went wrong with an answer that was not the expected one, and what to do. */
function trouble(result: AskResult, port: number, dir: string): string {
  if (result.kind === "failed") return `The supervisor at 127.0.0.1:${port} did not answer properly (${result.reason}). Nothing was changed; try again, or end it and start it again.`;
  if (result.kind === "answer" && result.status === 401) {
    return `A supervisor answers at 127.0.0.1:${port} but does not take the admin token of ${dir}: it was started with another SUPERVISOR_DIR (or this shell names another SUPERVISOR_PORT). Nothing was changed; run this with the supervisor's own SUPERVISOR_DIR and SUPERVISOR_PORT.`;
  }
  const detail = result.kind === "answer" ? String(result.body.detail ?? `HTTP ${result.status}`) : "";
  return `The supervisor at 127.0.0.1:${port} refused: ${detail}. Nothing was changed.`;
}

export async function pairCommand(argv: readonly string[], o: PairCommandOptions): Promise<number> {
  const list = argv.includes("--list");
  const forgetAt = argv.indexOf("--forget");
  const which = forgetAt >= 0 ? argv[forgetAt + 1] : undefined;
  if (argv.some((a) => a.startsWith("--") && a !== "--list" && a !== "--forget") || (forgetAt >= 0 && !which)) {
    o.err(USAGE);
    return 2;
  }
  if (which !== undefined && !/^(all|browser-\d{1,6})$/.test(which)) {
    o.err('Name a paired browser as --list shows it ("browser-3"), or "all".');
    return 2;
  }
  // Without a token the supervisor would refuse; asking still tells whether one listens at all.
  const probe = await ask(o.port, o.token, "GET", "/admin/paired", undefined, o.timeoutMs);
  const running = probe.kind !== "refused";
  if (running && !(probe.kind === "answer" && probe.status === 200)) {
    o.err(o.token ? trouble(probe, o.port, o.dir) : `A supervisor answers at 127.0.0.1:${o.port}, but ${o.dir} holds no admin token: it was started with another SUPERVISOR_DIR. Nothing was changed.`);
    return 1;
  }

  if (list) {
    const paired = running && probe.kind === "answer" ? ((probe.body.paired as Array<{ label: string; at: string }>) ?? []) : new Pairing({ dir: o.dir }).list();
    if (paired.length === 0) o.out("No browser is paired.");
    for (const p of paired) o.out(`${p.label}  paired ${new Date(p.at).toLocaleString("en-GB")}`);
    if (!running) o.out(`(read from ${o.dir}: no supervisor listens at 127.0.0.1:${o.port})`);
    return 0;
  }
  if (which !== undefined) {
    let forgotten: number;
    if (running) {
      const answer = await ask(o.port, o.token, "POST", "/admin/forget", { which }, o.timeoutMs);
      if (!(answer.kind === "answer" && answer.status === 200)) {
        o.err(trouble(answer, o.port, o.dir));
        return 1;
      }
      forgotten = Number(answer.body.forgotten ?? 0);
    } else {
      try {
        forgotten = new Pairing({ dir: o.dir }).forget(which);
      } catch (error) {
        if (error instanceof PairedFileError) {
          o.err(error.message);
          return 1;
        }
        throw error;
      }
    }
    if (forgotten === 0) o.out(which === "all" ? "No browser is paired." : `No paired browser ${which}.`);
    else {
      const what = `Forgot ${forgotten} paired browser${forgotten === 1 ? "" : "s"}`;
      o.out(running ? `${what}; ${forgotten === 1 ? "its key is" : "their keys are"} refused from now on.` : `${what} in ${o.dir}: no supervisor runs now, so this applies at the supervisor's next start.`);
    }
    return 0;
  }
  if (!running) {
    o.err(`No supervisor listens at 127.0.0.1:${o.port}: start it with npm run supervisor (with no browser paired it prints a code itself).`);
    return 1;
  }
  const answer = await ask(o.port, o.token, "POST", "/admin/code", {}, o.timeoutMs);
  if (!(answer.kind === "answer" && answer.status === 200 && typeof answer.body.code === "string")) {
    o.err(trouble(answer, o.port, o.dir));
    return 1;
  }
  const code = answer.body.code;
  o.out(`Pair a browser (the code works once, for 10 minutes): ${pairLink(o.env, code)}`);
  o.out(`or type the code ${code} on the Control page of ${pairLink(o.env, code).replace(/#.*$/, "")} - only there, the supervisor's own address, never on another dashboard's`);
  return 0;
}

async function main(argv: string[]): Promise<number> {
  const root = await mainCheckout();
  const envFile = [path.join(REPO_ROOT, ".env"), path.join(root, ".env")].find((file) => fs.existsSync(file));
  if (envFile) dotenv.config({ path: envFile });
  const env = process.env;
  return pairCommand(argv, {
    env,
    port: supervisorPort(env),
    dir: supervisorDir(env),
    token: readToken(tokenFile(env)),
    out: (line) => console.log(line),
    err: (line) => console.error(line)
  });
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    }
  );
}
