// Round w4: a design from the build pipeline, built by the body, on the server. The pipeline is
// the pipeline's real /v1 service with its placeholder backend (no model, no key): it returns a closed
// shell of stone bricks over the target. The tools ask for it with the world as the bot sees it,
// put it into the library with its place, and build it there. Skipped unless PIPELINE_V1_URL names
// the placeholder service, started by
//   cd pipeline; .venv/bin/python tools/placeholder_server.py --port 8796     (macOS, Linux)
//   cd pipeline; .\.venv\Scripts\python.exe tools\placeholder_server.py --port 8796   (Windows)
// and a running Minecraft server (npm run servers:up -- 1).
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { worldOf } from "../body/buildHands";
import { TraceWriter, timestampForPath } from "../eval/trace";
import { BuildTools } from "./agentTools";
import { Designer } from "./design";
import { InferenceClient } from "./inference";
import { StructureLibrary } from "./library";
import { materialBill } from "./materials";
import { eachCell } from "./schematic";
import { KIT, assertDown, data, differences, helpersLeft } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";

const url = process.env.PIPELINE_V1_URL ?? "";
const skip = url ? false : "PIPELINE_V1_URL is not set (start pipeline/tools/placeholder_server.py)";
let site: Site;

before(async () => {
  if (!skip) site = await openSite("DesignBot");
});

after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});

beforeEach(async () => {
  await site?.reset();
});

describe("a design from the build pipeline, built (w4)", { skip }, () => {
  test("asked for with the world the bot sees, into the library with its place, and built there", async () => {
    const client = new InferenceClient({ baseUrl: url, pollMs: 200, maxWaitMs: 120_000 });
    assert.equal((await client.health()).backend, "local-placeholder", "this test is for the placeholder service, not the paid one");
    const trace = new TraceWriter(path.resolve(__dirname, "..", "..", "runs", `${timestampForPath()}_design-itest_s${process.env.MC_SERVER ?? "1"}-${process.pid}.jsonl`));
    const library = StructureLibrary.standard(data, path.join(os.tmpdir(), "no-structures-here"));
    const designer = new Designer({ client, data, world: worldOf(site.bot), blend: 1, halo: 2 });
    const tools = new BuildTools({ body: site.body, data, library, designer, log: (e) => trace.write(String(e.type), e) });
    assert.ok(tools.tools.some((t) => t.name === "design_structure"));
    const draft = site.at(3, 0, -1);
    const asked = await tools.execute("design_structure", { description: "a small stone hut", x: draft.x, y: draft.y, z: draft.z, width: 3, depth: 3, height: 3 });
    console.log(asked);
    assert.match(asked, /^Asked the build pipeline for "a small stone hut"/);
    let status = "";
    for (let i = 0; i < 12 && tools.designing; i++) status = await tools.execute("wait_build", { seconds: 10 });
    console.log(status);
    // The target is the draft and a ring of 1 round it: 5 by 5, 3 high (the placeholder fills it with a closed shell).
    assert.match(status, /is ready after \d+ s: design-1, 5 east by 5 south, 3 high, \d+ blocks, at \(/);
    const entry = library.get("design-1")!;
    assert.deepEqual(entry.origin, { x: draft.x - 1, y: draft.y, z: draft.z - 1 });

    // Its bill carried, and built where it was designed for.
    const bill = materialBill([...eachCell(entry.structure)].map((c) => c.state), data);
    await site.give({ ...KIT, ...Object.fromEntries(Object.entries(bill.items).map(([k, n]) => [k, n + 2])), dirt: 32 });
    const quiet = site.keepQuiet();
    site.body.reflexes.start();
    try {
      const started = await tools.execute("build_structure", { structure: "design-1", x: null, y: null, z: null });
      console.log(started);
      assert.match(started, new RegExp(`north-west bottom corner at \\(${draft.x - 1}, ${draft.y}, ${draft.z - 1}\\)`));
      for (let i = 0; i < 20 && tools.running; i++) status = await tools.execute("wait_build", { seconds: 60 });
      console.log(status);
      assert.match(status, /design-1 at .*: built, every block as wanted/);
      assert.deepEqual(differences(site, entry.structure, entry.origin!), []);
      assert.deepEqual(helpersLeft(site, entry.structure, entry.origin!), []);
      assertDown(site, entry.structure, entry.origin!);
    } finally {
      site.body.reflexes.stop();
      quiet();
    }
  });
});
