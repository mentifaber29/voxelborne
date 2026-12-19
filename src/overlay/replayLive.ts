// A recorded trace played into a control service of its own, as if its agent ran now (ov1):
//
//   npx tsx src/overlay/replayLive.ts <trace.jsonl> [--speed 4] [--from 120] [--port 8790] [--loop]
//
// Every record goes through the hub's tap at its time (scaled by --speed), the way an agent's
// TraceWriter feeds it: the dashboard's "Now" card and /overlay?agent=<name> follow it over the
// live stream. For trying the overlay without a Minecraft server; no bot, no RCON, no registry
// entry (the other processes' pages do not list it), and a budget ledger of its own in a temp dir.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Budget } from "../control/budget";
import { ControlHub } from "../control/hub";
import { startControlServer } from "../control/server";
import { AGENT_BOUNDS } from "../control/settings";
import { UI_BUILD_DIR } from "../control/wire";
import { parseTrace } from "./state";

function arg(name: string): string | null {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? (process.argv[i + 1] ?? null) : null;
}

async function main(): Promise<number> {
  const file = process.argv[2];
  if (!file || file.startsWith("--") || !fs.existsSync(file)) {
    console.error("usage: npx tsx src/overlay/replayLive.ts <trace.jsonl> [--speed 4] [--from <seconds>] [--port 8790] [--loop]");
    return 2;
  }
  const records = parseTrace(fs.readFileSync(file, "utf8")).sort((a, b) => a.t - b.t);
  const speed = Number(arg("speed") ?? 1) || 1;
  const from = (Number(arg("from") ?? 0) || 0) * 1000;
  const loop = process.argv.includes("--loop");
  const start = records.find((r) => r.type === "run_start");
  const name = (arg("agent") ?? (typeof start?.agent === "string" && start.agent !== "brain" ? start.agent : null)) ?? "replay";

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-overlay-replay-"));
  const budget = new Budget({ root });
  const hub = new ControlHub({ budget, settings: () => ({ file: path.join(root, "settings.json"), exists: false, saved: budget.settings(), effective: null, bounds: { ...AGENT_BOUNDS }, readOnly: true }) });
  hub.setProcess({ kind: "agent", label: `replay of ${path.basename(file)}`, readOnly: true });
  hub.expectRoot(name);
  hub.subTrace(name, path.resolve(file));
  hub.start();
  const server = await startControlServer({ hub, budget, root, port: Number(arg("port") ?? 8790), readOnly: true, uiDir: UI_BUILD_DIR, plannerUrl: "http://127.0.0.1:9" });
  console.log(`Replaying ${records.length} records of ${file} as "${name}" at ${speed}x: ${server.url}#agents  ·  overlay: ${server.url}overlay?agent=${encodeURIComponent(name)}`);

  let stopped = false;
  process.once("SIGINT", () => (stopped = true));
  do {
    // The records before --from at once (the state they build), then the rest at their pace.
    const t0 = (records[0]?.t ?? 0) + from;
    const began = Date.now();
    for (const r of records) {
      if (stopped) break;
      if (r.t > t0) {
        const due = began + (r.t - t0) / speed;
        while (!stopped && Date.now() < due) await new Promise((resolve) => setTimeout(resolve, Math.min(250, due - Date.now())));
      }
      const { t: _t, type, ...data } = r;
      const who = typeof data.bot === "string" && data.bot.trim() ? data.bot : name;
      hub.tap(who, type, data);
    }
  } while (loop && !stopped);
  if (!stopped) {
    console.log("The trace is played; the service stays up. Ctrl-C ends it.");
    await new Promise<void>((resolve) => process.once("SIGINT", () => resolve()));
  }
  hub.stop();
  await server.close();
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
);
