// Round 28c2 (docs/phases/28c2.md): the child process of agentTrace28c2.test.ts. It writes `npm run agent`'s three traces
// (an agent's, a sub-agent's, the processes record: agentTrace, as cli.ts and spawn/cliHive.ts make them) through a share
// that stalls, and ends in one of the agent's ways while records are still queued:
//   end                      the agent's own end: runAgents' finally awaits flushTraces(), then main's process.exit(0)
//   SIGINT, SIGTERM, SIGHUP  the signal reaches cli.ts's handler (onInterrupt, on the three as runAgents has it): the agents
//                            stop, the same end, process.exit(1) (main returns 1 when interrupted)
//   twice                    a second Ctrl-C later than onInterrupt's 1.5 s: its quit, process.exit(130), at once
//   throw                    an uncaught error in a timer
//   reject                   an unhandled rejection, with program.ts's guard (no other listener: it throws the reason)
// Usage: node --import tsx agentEnd28c2.ts <how> <dir> <records per trace>. The stall lasts until 500 ms after the end began.
import fs from "node:fs";
import path from "node:path";
import { agentTrace, flushTraces, type TraceSink } from "../../eval/trace";

const [how = "end", dir = ".", recordsArg = "40"] = process.argv.slice(2);
const records = Number(recordsArg);
const sleepSync = (ms: number): void => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const t0 = Date.now();
const stallFrom = t0 + 30;
/** The stall's end: open until the end begins, then 500 ms more (a share that lets go while the agent ends). */
let stallUntil = Number.POSITIVE_INFINITY;
const stalled = (): boolean => Date.now() >= stallFrom && Date.now() < stallUntil;

/** The share: an append begun in the stall lands at its end (the queued one in a timer, the line's in the thread). */
const share: TraceSink = {
  appendSync(file, data) {
    while (stalled()) sleepSync(5);
    fs.appendFileSync(file, data);
  },
  append(file, data, done) {
    const land = (): void => {
      if (stalled()) setTimeout(land, 10);
      else fs.appendFile(file, data, (error) => done(error ?? null));
    };
    land();
  }
};

async function main(): Promise<number> {
  const traces = ["agent_Toby", "agent_Toby_s1", "processes"].map((name) => agentTrace(path.join(dir, `${name}.jsonl`), share));
  for (let n = 0; n < records; n++) {
    for (const trace of traces) trace.write("rec", { n, pad: "x".repeat(100) });
    await sleep(5);
  }
  const ending = (): void => {
    // What is still queued as the end begins (not yet in the files), for the test to see that the end had something to do.
    const inFiles = traces.reduce((sum, trace) => sum + fs.readFileSync(trace.filePath, "utf8").split("\n").filter(Boolean).length, 0);
    console.log(`QUEUED ${records * traces.length - inFiles}`);
    stallUntil = Date.now() + 500;
  };
  if (how === "end") {
    ending();
    await flushTraces();
    return 0;
  }
  if (how === "throw") {
    ending();
    setTimeout(() => {
      throw new Error("28c2: an uncaught error while the trace is queued");
    }, 0);
    await new Promise(() => undefined);
  }
  if (how === "reject") {
    ending();
    process.on("unhandledRejection", (reason) => {
      if (process.listenerCount("unhandledRejection") === 1) throw reason;
    });
    void Promise.reject(new Error("28c2: an unhandled rejection while the trace is queued"));
    await new Promise(() => undefined);
  }
  // The signals: cli.ts's handler, as runAgents installs it on SIGINT, SIGTERM and SIGHUP.
  const { onInterrupt } = await import("../cli");
  let stopAgents: () => void = () => undefined;
  const stopped = new Promise<void>((resolve) => (stopAgents = resolve));
  const interrupt = onInterrupt(() => {
    ending();
    stopAgents();
  }, Date.now, undefined, how === "twice" ? 20 : 1500);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, interrupt);
  if (how === "twice") {
    process.emit("SIGINT");
    await sleep(60);
    process.emit("SIGINT");
    await new Promise(() => undefined);
  }
  process.emit(how as NodeJS.Signals);
  await stopped;
  await flushTraces();
  return 1;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
);
