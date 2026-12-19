// npm run test:servers [-- clear]: the test servers (testServers.ts) as they are, and what killed jobs
// left behind. `clear` stops and deletes every test server whose lock is free; one a job holds is never
// touched.
import { inspectLock, describeHolder } from "./lock";
import { mainCheckout, systemDocker } from "./dockerPool";
import { leftovers, runsOn, stopTestServer, testContainer, testServer, testSlots, tidyTestServer } from "./testServers";
import "../eval/config";

async function main(): Promise<number> {
  const action = process.argv[2] ?? "status";
  if (action !== "status" && action !== "clear") {
    console.error("Usage: npm run test:servers [-- clear]");
    return 2;
  }
  const root = await mainCheckout();
  if (action === "clear") {
    const left = await leftovers(systemDocker, root);
    if (left.length === 0) console.log("Nothing to clear: no test server without a job.");
    for (const { server, container, data } of left) {
      if (container) await stopTestServer(systemDocker, server, root, process.env);
      // fw3: a whole run's world that its job asked to be kept goes beside its trace, not away.
      const { world, problem } = tidyTestServer(root, server, "as-left");
      console.log(`test server ${server.t}: ${[container ? "container removed" : null, data ? "data deleted" : null, world ? `its world kept in ${world}` : null, problem].filter(Boolean).join(", ")}`);
    }
    return 0;
  }
  let any = false;
  for (const t of testSlots()) {
    const server = testServer(t);
    const lock = inspectLock({ host: "127.0.0.1", port: server.gamePort, server: null });
    const container = await testContainer(systemDocker, server);
    if (lock.state !== "held" && !container) continue;
    any = true;
    const state = container ? (container.running ? `up${container.healthy ? " (healthy)" : ""}, seed ${container.seed || "random"}` : "stopped") : "no container";
    // fw3: a run started from the dashboard plays on without its supervisor; its server is nobody's to clear.
    const playing = lock.state === "held" ? 0 : (await runsOn(systemDocker, t)).length;
    const whose =
      lock.state === "held"
        ? `in use by ${describeHolder(lock.holder)}`
        : playing > 0
          ? `a run still plays on it (${playing} container${playing === 1 ? "" : "s"} labelled for it) though the job that made it is gone: left alone until the run has ended`
          : "no job: left up with --keep, or left behind (npm run test:servers -- clear)";
    console.log(`test server ${t} | ${state} | ports ${server.gamePort}/${server.rconPort} | ${whose}`);
  }
  if (!any) console.log("No test server is up.");
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
);
