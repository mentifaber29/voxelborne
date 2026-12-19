// Round w5: the planner's world API over a reader, without a server: the survey by the mod's rules,
// the capture's geometry and bytes, and what is refused. The bot's reader runs in packages.itest.ts.
import assert from "node:assert/strict";
import http from "node:http";
import { test } from "node:test";
import { blockDataFor } from "./blockData";
import { blockState, formatBlockState, type BlockState } from "./blockState";
import { readSchematic, stateAt } from "./schematic";
import { MODEL_HALO, UNKNOWN_SURFACE, captureBox, planCapture, startWorldApi, survey, surveySliced, worldApiNames, worldApiRefusal, type WorldApiCaller, type WorldReader } from "./worldApi";

const data = blockDataFor();

/** Grass on dirt at y 64, chunks loaded for x and z from 0 to 47, and the cells a test sets. */
function reader(cells: Record<string, string> = {}, ground = (_x: number, _z: number): number => 64): WorldReader {
  return {
    dataVersion: data.dataVersion,
    minY: -64,
    maxY: 319,
    dimension: "minecraft:overworld",
    loaded: (x, z) => x >= 0 && x < 48 && z >= 0 && z < 48,
    blockAt: (x, y, z): BlockState | null => {
      if (!(x >= 0 && x < 48 && z >= 0 && z < 48)) return null;
      const set = cells[`${x},${y},${z}`];
      if (set) {
        const [name, props] = set.split("[");
        return blockState(name, props ? Object.fromEntries(props.slice(0, -1).split(",").map((p) => p.split("=") as [string, string])) : {});
      }
      const g = ground(x, z);
      if (g === -999) return blockState("air");
      return blockState(y === g ? "grass_block" : y < g ? "dirt" : "air", y === g ? { snowy: "false" } : {});
    }
  };
}

test("the survey: the ground under plants and trees, water over its bed, natural ground editable, the rest unknown", () => {
  const cells: Record<string, string> = {
    // A flower and short grass on the ground.
    "1,65,1": "poppy",
    "2,65,1": "short_grass",
    // A tree: logs up to 69, leaves round the top.
    "3,65,3": "oak_log[axis=y]",
    "3,66,3": "oak_log[axis=y]",
    "3,67,3": "oak_log[axis=y]",
    "3,68,3": "oak_leaves[distance=1,persistent=false,waterlogged=false]",
    // A leaf hanging over bare ground beside it.
    "4,68,3": "oak_leaves[distance=1,persistent=false,waterlogged=false]",
    // Water two deep over sand.
    "6,64,6": "water[level=0]",
    "6,63,6": "water[level=0]",
    "6,62,6": "sand",
    // A house's roof of planks: the descent stops there.
    "8,67,8": "oak_planks",
    // Cobblestone a player laid: ground, but not natural.
    "9,64,9": "cobblestone"
  };
  const s = survey(reader(cells, (x, z) => (x === 10 && z === 10 ? -999 : 64)), data, [0, 0], [50, 12]);
  assert.equal(s.surface[1][1], 64, "under the flower");
  assert.equal(s.surface[2][1], 64, "under the short grass");
  assert.equal(s.surface[3][3], 64, "under the tree, not its top");
  assert.equal(s.surface[4][3], 64, "under the hanging leaf");
  assert.equal(s.water[6][6], true);
  assert.equal(s.surface[6][6], 62, "the bed under the water");
  assert.equal(s.waterSurface[6][6], 64, "the water's top for a building");
  assert.equal(s.waterSurface[1][1], 64);
  assert.equal(s.surface[8][8], 67, "a roof stops the descent");
  assert.equal(s.editable[8][8], false, "planks are no natural ground");
  assert.equal(s.editable[9][9], false, "nor is cobblestone");
  assert.equal(s.editable[0][0], true, "grass is");
  assert.equal(s.surface[10][10], UNKNOWN_SURFACE, "a column with nothing in it");
  assert.equal(s.surface[48][0], UNKNOWN_SURFACE, "an unloaded chunk");
  assert.equal(s.unknownColumns, 1 + 2 * 12);
});

test("a capture: exact is the box, model has the halo cut at the world's height, the draft inside; bytes the planner reads", () => {
  const r = reader({ "5,65,5": "oak_stairs[waterlogged=false,shape=straight,half=bottom,facing=east]" });
  const apply = { min: { x: 2, y: 63, z: 2 }, max: { x: 9, y: 70, z: 9 } };
  const exact = planCapture(r, apply, null, "exact");
  assert.deepEqual(exact.capture, apply);
  const model = planCapture(r, apply, { min: { x: 4, y: 64, z: 4 }, max: { x: 7, y: 68, z: 7 } }, "model");
  assert.deepEqual(model.capture.min, { x: 2 - MODEL_HALO, y: 63 - MODEL_HALO, z: 2 - MODEL_HALO });
  const top = planCapture(r, { min: { x: 2, y: 315, z: 2 }, max: { x: 3, y: 319, z: 3 } }, null, "model");
  assert.equal(top.capture.max.y, 319, "not above the world");
  assert.throws(() => planCapture(r, { min: { x: 0, y: 300, z: 0 }, max: { x: 1, y: 330, z: 1 } }, null, "exact"), /outside the dimension build height/);
  assert.throws(() => planCapture(r, apply, { min: { x: 0, y: 64, z: 4 }, max: { x: 7, y: 68, z: 7 } }, "model"), /draftBox must lie inside applyBox/);

  const s = captureBox(r, apply);
  assert.deepEqual(s.size, { x: 8, y: 8, z: 8 });
  assert.equal(formatBlockState(stateAt(s, 3, 2, 3)), "minecraft:oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]", "properties sorted as the game prints them");
  assert.equal(stateAt(s, 0, 1, 0).name, "grass_block");
  assert.throws(() => captureBox(r, { min: { x: 40, y: 64, z: 40 }, max: { x: 50, y: 64, z: 41 } }), /not loaded/);
});

test("the HTTP API: blocks, terrain, capture as the mod answers them; placement refused; a token when set", async () => {
  const server = await startWorldApi({ reader: reader(), data, token: "secret-for-test" });
  try {
    const get = (path: string, token = "secret-for-test"): Promise<Response> => fetch(`${server.url}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    const post = (path: string, body: unknown): Promise<Response> => fetch(`${server.url}${path}`, { method: "POST", headers: { Authorization: "Bearer secret-for-test", "Content-Type": "application/json" }, body: JSON.stringify(body) });
    assert.equal((await get("/world/blocks", "wrong")).status, 401);

    const blocks = (await (await get("/world/blocks")).json()) as { authoritative: boolean; blocks: string[] };
    assert.equal(blocks.authoritative, true);
    assert.ok(blocks.blocks.includes("minecraft:short_grass") && !blocks.blocks.includes("minecraft:grass"), "1.21.11's registry");

    const terrain = (await (await get("/world/terrain?x=0&z=0&sizeX=4&sizeZ=3&dimension=minecraft:overworld")).json()) as { origin: number[]; size: number[]; surface: number[][]; unknownSurface: number };
    assert.deepEqual(terrain.origin, [0, 0]);
    assert.deepEqual(terrain.size, [4, 3]);
    assert.deepEqual(terrain.surface, [[64, 64, 64], [64, 64, 64], [64, 64, 64], [64, 64, 64]]);
    assert.equal(terrain.unknownSurface, UNKNOWN_SURFACE);
    assert.equal((await get("/world/terrain?x=0&z=0&sizeX=4&sizeZ=3&dimension=minecraft:the_nether")).status, 400);

    const captured = (await (await post("/world/capture", { applyBox: { min: [12, 63, 12], max: [16, 66, 17] }, draftBox: { min: [13, 64, 13], max: [15, 66, 16] }, captureMode: "model" })).json()) as Record<string, unknown>;
    assert.deepEqual(captured.captureBox, { min: [4, 55, 4], max: [24, 74, 25] });
    assert.deepEqual(captured.targetOffset, [8, 8, 8]);
    assert.deepEqual(captured.targetSize, [5, 4, 6]);
    assert.deepEqual(captured.contextSize, [21, 20, 22]);
    assert.deepEqual(captured.contextMargins, { west: 8, east: 8, down: 8, up: 8, north: 8, south: 8 });
    assert.deepEqual(captured.draftRegion, { offset: [1, 1, 1], size: [3, 3, 4] }, "the draft relative to the apply box, as the mod has it");
    assert.equal(readSchematic(Buffer.from(String(captured.schematic), "base64")).size.x, 21);
    // Near the edge the halo reaches chunks nobody loaded: refused, not guessed.
    const edge = await post("/world/capture", { applyBox: { min: [2, 63, 2], max: [6, 66, 7] }, captureMode: "model" });
    assert.equal(edge.status, 409);
    assert.equal(((await edge.json()) as { error: string }).error, "not_loaded");

    const exact = (await (await post("/world/capture", { applyBox: { min: [2, 63, 2], max: [6, 66, 7] }, captureMode: "exact" })).json()) as { captureMode: string; schematic: string; contextSize: number[] };
    assert.equal(exact.captureMode, "exact");
    assert.deepEqual(exact.contextSize, [5, 4, 6]);
    const s = readSchematic(Buffer.from(exact.schematic, "base64"));
    assert.equal(s.dataVersion, data.dataVersion);
    assert.equal(stateAt(s, 0, 1, 0).name, "grass_block");
    assert.equal(stateAt(s, 0, 0, 0).name, "dirt");

    const apply = await post("/world/apply", { applyBox: { min: [0, 0, 0], max: [1, 1, 1] }, schematic: "" });
    assert.equal(apply.status, 403);
    assert.equal(((await apply.json()) as { error: string }).error, "placement_disabled", "the planner's WorldPlacementDisabled");
    const arm = (await (await get("/world/arm")).json()) as { placementEnabled: boolean };
    assert.equal(arm.placementEnabled, false);
  } finally {
    await server.close();
  }
});

test("sec1: a request is answered under the API's own names only, and none that a browser marks as a page's", () => {
  const refusal = (caller: WorldApiCaller, names?: string[]): ReturnType<typeof worldApiRefusal> => worldApiRefusal(caller, 8767, names);
  // The planner's client and Node's fetch: the Host of the address they were given, no mark of a browser.
  for (const host of ["127.0.0.1:8767", "localhost:8767", "LocalHost:8767", "[::1]:8767"]) assert.equal(refusal({ host }), null, host);
  // A name pointed at 127.0.0.1 (DNS rebinding), this machine under another port, no port, no Host at all.
  for (const host of ["evil.example:8767", "127.0.0.1:8770", "127.0.0.1", undefined]) {
    const refused = refusal({ host });
    assert.equal(refused?.status, 421, String(host));
    assert.equal(refused?.error, "wrong_host");
  }
  const host = "127.0.0.1:8767";
  // A page of another site, of a sandboxed frame ("null"), the dashboard's own page and a dev server's: none is this API's.
  for (const origin of ["https://example.com", "null", "http://127.0.0.1:8770", "http://localhost:5173"]) {
    const refused = refusal({ host, origin });
    assert.equal(refused?.status, 403, origin);
    assert.equal(refused?.error, "from_a_web_page");
  }
  assert.equal(refusal({ host, origin: "http://127.0.0.1:8767" }), null, "the API's own origin");
  // What a browser says of a request without an Origin (an image, a no-cors fetch, a link): a page's, unless the address was typed.
  for (const site of ["cross-site", "same-site", "Cross-Site"]) assert.equal(refusal({ host, site })?.status, 403, site);
  for (const site of ["same-origin", "none"]) assert.equal(refusal({ host, site }), null, site);
  // The Host comes first, and a header's text is cut in what is answered and logged.
  assert.equal(refusal({ host: "evil.example:8767", origin: "https://example.com" })?.status, 421);
  assert.ok((refusal({ host, origin: `https://${"a".repeat(5000)}.example` })?.detail.length ?? 0) < 300);
  assert.ok((refusal({ host: `${"a".repeat(5000)}.example:8767` })?.detail.length ?? 0) < 300);

  // Bound to an address of its own the API answers under that too; bound to all of them, under each of the machine's.
  assert.deepEqual(worldApiNames(), ["127.0.0.1", "localhost", "[::1]"]);
  assert.deepEqual(worldApiNames("192.168.1.5"), ["127.0.0.1", "localhost", "[::1]", "192.168.1.5"]);
  const all = worldApiNames("0.0.0.0", () => ["127.0.0.1", "192.168.1.5", "FE80::1"]);
  assert.deepEqual(all, ["127.0.0.1", "localhost", "[::1]", "192.168.1.5", "[fe80::1]"]);
  assert.equal(refusal({ host: "192.168.1.5:8767" }, all), null);
  assert.equal(refusal({ host: "[fe80::1]:8767" }, all), null);
  assert.equal(refusal({ host: "192.168.1.5:8767" })?.status, 421, "not under an address it was not bound to");
  // HTTP's own port is left out of a Host and an Origin.
  assert.equal(worldApiRefusal({ host: "localhost" }, 80), null);
  assert.equal(worldApiRefusal({ host: "localhost", origin: "http://localhost" }, 80), null);
});

/** A request with the headers a browser sends for a page (fetch sets no Host of its own choosing). */
function request(port: number, method: string, pathname: string, options: { body?: string; headers?: Record<string, string> } = {}): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: pathname, headers: options.headers ?? {} }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (text += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(text) as Record<string, unknown> }));
    });
    req.on("error", reject);
    if (options.body !== undefined) req.write(options.body);
    req.end();
  });
}

test("sec1 over HTTP: a page's request is refused before the reader is asked, the planner's is answered", async () => {
  let reads = 0;
  const ground = reader();
  const counted: WorldReader = {
    ...ground,
    blockAt: (x, y, z) => {
      reads++;
      return ground.blockAt(x, y, z);
    }
  };
  const logged: Array<Record<string, unknown>> = [];
  // As an agent's bot serves it (packageTools.ts): no token, no placement.
  const server = await startWorldApi({ reader: counted, data, log: (event) => logged.push(event) });
  const port = Number(new URL(server.url).port);
  try {
    const terrain = "/world/terrain?x=0&z=0&sizeX=4&sizeZ=3";
    const capture = JSON.stringify({ applyBox: { min: [2, 63, 2], max: [6, 66, 7] }, captureMode: "exact" });
    // DNS rebinding: the page's own name, pointed at 127.0.0.1.
    const rebound = await request(port, "GET", terrain, { headers: { Host: `evil.example:${port}` } });
    assert.equal(rebound.status, 421);
    assert.equal(rebound.json.error, "wrong_host");
    // An image or a no-cors fetch of another site's page: no Origin, but the browser's mark.
    const blind = await request(port, "GET", terrain, { headers: { "Sec-Fetch-Site": "cross-site" } });
    assert.equal(blind.status, 403);
    // A form, or a fetch whose body no preflight asks about.
    const posted = await request(port, "POST", "/world/capture", { body: capture, headers: { Origin: "https://example.com", "Content-Type": "text/plain" } });
    assert.equal(posted.status, 403);
    assert.equal(posted.json.error, "from_a_web_page");
    assert.equal(reads, 0, "nothing of the world was read for a page");
    // Written to the log once a minute; the refusals between are counted.
    const refusals = logged.filter((event) => event.type === "world_api_refused");
    assert.equal(refusals.length, 1);
    assert.equal(refusals[0]!.reason, "wrong_host");

    // The planner's client: the Host of its address and no mark of a browser.
    const asked = await request(port, "GET", terrain);
    assert.equal(asked.status, 200);
    assert.deepEqual(asked.json.size, [4, 3]);
    const captured = await request(port, "POST", "/world/capture", { body: capture, headers: { "Content-Type": "application/json" } });
    assert.equal(captured.status, 200);
    assert.ok(reads > 0, "the planner's request read the world");
  } finally {
    await server.close();
  }
});

test("ct4: the survey in slices is the same survey, and lets the thread go meanwhile", async () => {
  const cells = { "3,65,3": "oak_log[axis=y]", "6,64,6": "water[level=0]", "6,63,6": "water[level=0]", "6,62,6": "sand" };
  const world = reader(cells, (x, z) => 60 + ((x * 7 + z * 3) % 9));
  const whole = survey(world, data, [-4, -4], [48, 48]);
  // A slice of no time at all: after every column the thread is free for one turn.
  let turns = 0;
  const ticking = setInterval(() => turns++, 0);
  const sliced = await surveySliced(world, data, [-4, -4], [48, 48], 0);
  clearInterval(ticking);
  assert.deepEqual(sliced, whole);
  assert.ok(turns > 10, `other work ran while it surveyed (${turns} turns)`);
});
