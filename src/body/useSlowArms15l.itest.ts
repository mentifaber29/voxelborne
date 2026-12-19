// Round 15l (docs/phases/15l.md): any server test file run as it is with the slowdown's arm set first (useSlow.ts useSlowKnobs):
//   USE15L=line USE15L_FILE=witherRail14q.itest npx tsx tools/coordinator/lockrun.ts 6 "15l rail" -- npx tsx --test
//   --test-concurrency=1 --test-force-exit src/body/useSlowArms15l.itest.ts
// USE15L "line": the slowdown off (full pace with an item in use); "slow": on (the round's); "slowraw": on without its
// adjustments (the positioning steps' time, the jumps' wait, 16h's step back into the cell). USE15L_FILE: the file in src/body, its own env as it reads it.
import { test } from "node:test";
import { useSlowKnobs } from "./useSlow";

const arm = (process.env.USE15L ?? "slow").trim();
if (arm !== "line" && arm !== "slow" && arm !== "slowraw") throw new Error(`USE15L=${arm}: line, slow or slowraw`);
Object.assign(useSlowKnobs, { on: arm !== "line", steps: arm !== "slowraw", jumps: arm !== "slowraw", centre: arm !== "slowraw" });
console.log(`USE15L ${arm}: ${JSON.stringify(useSlowKnobs)}`);
const file = (process.env.USE15L_FILE ?? "").trim().replace(/\.ts$/, "");
// old1 (docs/phases/old1.md): with no file named (a whole pass of the server tests, npm run test:shards or test:body) there is
// nothing to measure: a skipped test says so. The drills it wraps run as their own files in that pass, and its default arm is
// the knobs' own. A name that is no file of src/body is still an error.
if (file === "") test("15l's arms wrapper", { skip: "no USE15L_FILE named: an A/B wrapper, e.g. USE15L=line USE15L_FILE=witherRail14q.itest npm run test:file -- src/body/useSlowArms15l.itest.ts" }, () => undefined);
else {
  if (!/^[A-Za-z0-9]+\.itest$/.test(file)) throw new Error(`USE15L_FILE=${file}: a server test file of src/body (name.itest)`);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require(`./${file}`);
}
