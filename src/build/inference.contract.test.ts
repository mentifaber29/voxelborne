// Round w1: the client against the real /v1 service (building-inference), with its placeholder
// backend instead of the LLM: what Python reads of our .schem and what we read of its. Skipped
// unless PIPELINE_V1_URL names a running service, started by
//   cd pipeline; .venv/bin/python tools/placeholder_server.py --port 8796     (Windows: .\.venv\Scripts\python.exe)
//   PIPELINE_V1_URL=http://127.0.0.1:8796 npx tsx --test src/build/inference.contract.test.ts
//   (PowerShell: $env:PIPELINE_V1_URL = "http://127.0.0.1:8796"; npx tsx --test ...)
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { blockDataFor } from "./blockData";
import { UNSEEN, blockState, formatBlockState, parseBlockState } from "./blockState";
import { diffStructure } from "./diff";
import { captureRegion, requestGeometry } from "./geometry";
import { InferenceClient, InferenceError, buildManifest, checkLimits, newRequestId } from "./inference";
import { buildOrder } from "./order";
import { readSchematic, stateAt, writeSchematic } from "./schematic";

const url = process.env.PIPELINE_V1_URL ?? "";
const skip = url ? false : "PIPELINE_V1_URL is not set (start pipeline/tools/placeholder_server.py)";
const data = blockDataFor();

/** Dirt below y 64, a log lying east-west at the keep's corner, a cell not seen beside it, air above. */
const world = (p: Vec3Like) => {
  if (p.x === 0 && p.y === 64 && p.z === 0) return parseBlockState("minecraft:oak_log[axis=x]");
  if (p.x === 1 && p.y === 64 && p.z === 0) return null;
  return p.y < 64 ? blockState("dirt") : blockState("air");
};

test("a request goes through the real service: the context it reads, the keep it copies, the result we read", { skip }, async () => {
  const client = new InferenceClient({ baseUrl: url, pollMs: 50, maxWaitMs: 60_000 });
  const health = await client.health();
  assert.equal(health.backend, "local-placeholder", "this test is for the placeholder service, not the paid one");
  const caps = await client.capabilities();
  const geometry = requestGeometry({ origin: { x: 1, y: 63, z: 1 }, size: { x: 6, y: 5, z: 6 } }, { blend: 1, halo: 2 });
  const keep = { origin: { x: 0, y: 63, z: 0 }, size: { x: 2, y: 2, z: 1 } };
  checkLimits(geometry, caps, 1);
  const context = writeSchematic(captureRegion(geometry.context, world, data.dataVersion));
  const manifest = buildManifest({ requestId: newRequestId(), prompt: "a small hut", geometry, gradeY: 1, keep: [keep], context, paletteSpec: caps.palette, minecraft: { version: data.version, dataVersion: data.dataVersion } });

  const out = await client.generate(manifest, context);
  assert.equal(out.job.status, "succeeded");
  const result = readSchematic(out.schematic);
  assert.deepEqual(result.size, geometry.target.size);
  assert.equal(result.dataVersion, data.dataVersion);
  // The keep comes back bit-exact from our context: the log's state and our own namespaced marker.
  const local = (p: Vec3Like) => stateAt(result, p.x - geometry.target.origin.x, p.y - geometry.target.origin.y, p.z - geometry.target.origin.z);
  assert.equal(formatBlockState(local({ x: 0, y: 64, z: 0 })), "minecraft:oak_log[axis=x]");
  assert.deepEqual(local({ x: 1, y: 64, z: 0 }), UNSEEN);
  assert.equal(local({ x: 0, y: 63, z: 0 }).name, "dirt");
  // Outside it, the placeholder's shell of stone bricks.
  assert.ok(result.palette.some((s) => s.name === "stone_bricks"));

  // The result over the world it came from: the unseen cell is left alone, the rest can be built.
  const diff = diffStructure(result, geometry.target.origin, world, data);
  assert.equal(diff.unknown.length, 0, "the one cell the world does not know is unseen in the result too");
  const order = buildOrder(diff, world, data);
  assert.deepEqual(order.skipped, []);
  assert.ok(order.steps.some((s) => s.kind === "place" && s.state?.name === "stone_bricks"));
});

test("the same request sent twice is one job; another palette is refused with the service's reason", { skip }, async () => {
  const client = new InferenceClient({ baseUrl: url, pollMs: 50 });
  const caps = await client.capabilities();
  const geometry = requestGeometry({ origin: { x: 0, y: 64, z: 0 }, size: { x: 4, y: 4, z: 4 } }, { blend: 0, halo: 1 });
  const context = writeSchematic(captureRegion(geometry.context, world, data.dataVersion));
  const manifest = buildManifest({ requestId: newRequestId(), prompt: "a post", geometry, context, paletteSpec: caps.palette, minecraft: { version: data.version, dataVersion: data.dataVersion } });
  const first = await client.submit(manifest, context);
  const again = await client.submit(manifest, context);
  assert.equal(again.job_id, first.job_id);
  await client.wait(first.job_id);

  const wrong = buildManifest({ requestId: newRequestId(), prompt: "a post", geometry, context, paletteSpec: { id: "another", version: "9" }, minecraft: { version: data.version, dataVersion: data.dataVersion } });
  await assert.rejects(client.submit(wrong, context), (e: unknown) => e instanceof InferenceError && e.status === 422 && e.code === "palette_mismatch");
});
