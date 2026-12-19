// The dashboard without agents: npm run control
// The settings (multi-agent mode, its limits, the perception profile, the budget, prices, build
// presets) for the next `npm run agent`, the budget's ledger, and the planner's view through /api.
// Every agent process and eval run serves the same dashboard on a port of its own, and each page
// lists all of them (the registry, src/control/registry.ts): open this one, choose a server there.
import { loadSpawnSettings } from "../brain/spawn/settings";
import { Control } from "./wire";

async function main(): Promise<number> {
  // A copy: what the file puts into it is what the next `npm run agent` with this environment gets.
  const env = { ...process.env };
  const control = Control.prepare(env, {}, "control");
  await control.start({ server: null, world: null, spawn: loadSpawnSettings(env), models: [], say: (line) => console.log(line) });
  if (!control.url) return 1;
  console.log("No agent runs in this process; the settings saved here are read by the next npm run agent. Ctrl-C ends it.");
  await new Promise<void>((resolve) => process.once("SIGINT", () => resolve()));
  await control.stop();
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
);
