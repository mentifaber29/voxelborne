// The box's first process (compose.agent.yaml, service "box"): the port forwarder and nothing else.
// The agent's containers join this one's network and process namespaces, so it must stay up as
// long as any of them runs; it reads no file of the agent and holds no key.
import fs from "node:fs";
import os from "node:os";
import { boxRules, describeRule, startForward, type RunningForward } from "./portForward";

/** The container's own IPv4 addresses (not 127.0.0.1): where Docker's published ports arrive. */
function ownAddresses(): string[] {
  return Object.values(os.networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((a) => a.family === "IPv4" && !a.internal)
    .map((a) => a.address);
}

async function main(): Promise<number> {
  const say = (line: string): void => console.log(`[box] ${line}`);
  const rules = boxRules(process.env, ownAddresses());
  const running: RunningForward[] = [];
  for (const rule of rules) {
    try {
      running.push(await startForward(rule, (text) => say(`no connection: ${text}`)));
    } catch (error) {
      console.error(`[box] cannot listen for ${describeRule(rule)}: ${error instanceof Error ? error.message : String(error)}`);
      return 1;
    }
  }
  const out = rules.filter((r) => r.listenHost === "127.0.0.1");
  const into = rules.filter((r) => r.listenHost !== "127.0.0.1");
  say(`out: 127.0.0.1 -> ${out[0]?.targetHost ?? "-"}, ports ${out.map((r) => r.listenPort).join(", ")}`);
  say(`in: ${into.length > 0 ? into.map(describeRule).join("; ") : "none"}`);
  // The health check's sign that every port listens (it must never connect to a forwarded port:
  // that would open a connection to a Minecraft server).
  // fw2: with the ports that go out, so that the PC's side can tell a box of before the test servers
  // (docker exec ... cat; src/eval/boxRuns.ts forwardsTestServers) without a connection to one.
  const ready = (process.env.BOX_READY_FILE ?? "").trim() || "/tmp/box.ready";
  // sw2: and the ports that come in, so that `npm run up` can tell a box that has no way in for the agent's world API.
  fs.writeFileSync(ready, `${new Date().toISOString()}\nout ${out.map((r) => r.listenPort).join(" ")}\nin ${[...new Set(into.map((r) => r.listenPort))].join(" ")}\n`);
  const why = await new Promise<string>((resolve) => {
    process.once("SIGINT", () => resolve("SIGINT"));
    process.once("SIGTERM", () => resolve("SIGTERM"));
  });
  say(`stopping (${why}); ${running.reduce((n, r) => n + r.open(), 0)} connections are cut`);
  fs.rmSync(ready, { force: true });
  await Promise.all(running.map((r) => r.close()));
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(`[box] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
);
