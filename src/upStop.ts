// ct44: how `npm run up` ends what it started.
//
// Before, a Ctrl-C sent SIGTERM to every child at once and `up` left. The agent had just begun its
// own stop on the terminal's SIGINT (end the session, tell the site managers, give the server's
// lock back) and was cut in the middle of it: the lock stayed behind and held the server for the
// next start (town3-s7, 2026-12-02), and the planner was gone before the agent had told it anything.
//
// Now the children end in the reverse order of their start, each one waited for: one that stops in
// order on an interrupt (the agent, the admin run) is told so and given time; the services get
// SIGTERM. What does not end in its time is told harder, and at the last killed. A second Ctrl-C
// (`hurry`) skips the waiting.
import { spawnSync, type ChildProcess } from "node:child_process";

export interface Started {
  name: string;
  child: ChildProcess;
  /** Whether it stops in order on SIGINT (it has the terminal: the agent, the admin run). */
  interrupts: boolean;
}

export interface StopTimes {
  /** How long a child that stops in order has for it. */
  orderlyMs: number;
  /** How long any child has after SIGTERM before it is killed. */
  termMs: number;
}

/** The agent's own stop took 39 s in ct4's run, and a site manager is ended by force after 25 s. */
export const STOP_TIMES: StopTimes = { orderlyMs: 90_000, termMs: 8_000 };

const running = (child: ChildProcess): boolean => child.exitCode === null && child.signalCode === null && child.pid !== undefined;

function ended(child: ChildProcess, withinMs: number, hurry: Promise<void>): Promise<boolean> {
  if (!running(child)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), withinMs);
    const done = (value: boolean): void => {
      clearTimeout(timer);
      resolve(value);
    };
    child.once("exit", () => done(true));
    void hurry.then(() => done(!running(child)));
  });
}

/** Ends every child, last started first. `hurry` resolved: no more waiting, what still runs is killed. */
export async function stopInOrder(children: readonly Started[], options: { times?: StopTimes; hurry?: Promise<void>; say?: (line: string) => void; platform?: NodeJS.Platform } = {}): Promise<void> {
  const times = options.times ?? STOP_TIMES;
  const hurry = options.hurry ?? new Promise<void>(() => undefined);
  const say = options.say ?? (() => undefined);
  const platform = options.platform ?? process.platform;
  for (const { name, child, interrupts } of [...children].reverse()) {
    if (!running(child)) continue;
    if (platform === "win32") {
      // No signals there: the whole tree at once, as before.
      spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      continue;
    }
    if (interrupts) {
      // A Ctrl-C in the terminal reached it already; a second SIGINT this soon counts as the same one (onInterrupt).
      child.kill("SIGINT");
      if (await ended(child, times.orderlyMs, hurry)) continue;
      say(`${name} did not end within ${Math.round(times.orderlyMs / 1000)} s of its stop: ending it`);
    }
    child.kill("SIGTERM");
    if (await ended(child, times.termMs, hurry)) continue;
    say(`${name} did not end: killed`);
    child.kill("SIGKILL");
  }
}

/** The last resort, when the process leaves with no time to wait: every child told to end. */
export function stopAtOnce(children: readonly Started[], platform: NodeJS.Platform = process.platform): void {
  for (const { child } of [...children].reverse()) {
    if (!running(child)) continue;
    if (platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    else child.kill("SIGTERM");
  }
}
