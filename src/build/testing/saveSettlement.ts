// Keeps a settlement a real run planned and drew as a test fixture (src/build/testing/settlementFixture.ts):
//   npx tsx src/build/testing/saveSettlement.ts <runs/<run>-folder> <name>
// The run is a settlementRun.ts folder (it has planner/). The fixture goes to
// src/build/fixtures/settlements/<name>/, and src/build/settlement.itest.ts builds every saved one.
import { saveSettlement } from "./settlementFixture";

const [runDir, name] = process.argv.slice(2);
if (!runDir || !name || !/^[a-z0-9-]+$/.test(name)) {
  console.error("usage: npx tsx src/build/testing/saveSettlement.ts <run folder with planner/> <name: a-z, 0-9, ->");
  process.exit(2);
}
const plan = saveSettlement(runDir, name);
console.log(`saved ${plan.name}: ${plan.packages.length} packages (${plan.packages.map((p) => `${p.kind} of ${p.plot}`).join(", ")}), from ${plan.source.run}`);
