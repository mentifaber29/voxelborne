// Round w1: the boxes of a request, the /v1 manifest, and the client against a fake service.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { inspect } from "node:util";
import { test } from "node:test";
import { blockState } from "./blockState";
import { GeometryError, captureRegion, requestGeometry } from "./geometry";
import { InferenceClient, InferenceError, buildManifest, checkLimits, type Capabilities, type JobDocument } from "./inference";
import { readSchematic, stateAt, writeSchematic } from "./schematic";

const draft = { origin: { x: 100, y: 64, z: -20 }, size: { x: 10, y: 8, z: 12 } };
const CAPS: Capabilities = {
  protocol_version: "1.0",
  palette: { id: "vanilla-300", version: "1" },
  limits: { max_context_bytes: 67_108_864, max_target_volume: 4_000_000, max_context_volume: 4_000_000, max_context_margin: 32, max_keep_regions: 16, max_concurrent_jobs_per_key: 6 },
  features: { request_draft: true }
};

test("the boxes: a blend ring around the draft region, the world's margin around that, cut at the world's floor", () => {
  const g = requestGeometry(draft, { blend: 2, halo: 8 });
  assert.deepEqual(g.target, { origin: { x: 98, y: 64, z: -22 }, size: { x: 14, y: 8, z: 16 } });
  assert.deepEqual(g.margins, { west: 8, east: 8, down: 8, up: 8, north: 8, south: 8 });
  assert.deepEqual(g.context, { origin: { x: 90, y: 56, z: -30 }, size: { x: 30, y: 24, z: 32 } });
  const low = requestGeometry({ origin: { x: 0, y: -62, z: 0 }, size: { x: 4, y: 4, z: 4 } }, { halo: 8 });
  assert.equal(low.margins.down, 2, "no context below the world");
  assert.equal(low.context.origin.y, -64);
  assert.throws(() => requestGeometry({ origin: { x: 0, y: 318, z: 0 }, size: { x: 4, y: 4, z: 4 } }), GeometryError);
  assert.throws(() => requestGeometry({ origin: { x: 0, y: 0, z: 0 }, size: { x: 0, y: 4, z: 4 } }), GeometryError);
});

test("the manifest: the target at the context's margins, the draft region inside it, keeps in the target's frame", () => {
  const g = requestGeometry(draft, { blend: 2, halo: 8 });
  const context = writeSchematic(captureRegion(g.context, () => blockState("stone"), 4671));
  const m = buildManifest({
    requestId: "11111111-2222-3333-4444-555555555555",
    prompt: "a small oak cabin",
    labels: ["cabin"],
    geometry: g,
    gradeY: 1,
    entrance: { side: "south", offset: 4 },
    keep: [{ origin: { x: 98, y: 64, z: -22 }, size: { x: 2, y: 3, z: 2 } }],
    context,
    paletteSpec: CAPS.palette,
    minecraft: { version: "1.21.11", dataVersion: 4671 }
  });
  assert.deepEqual(m.target, {
    offset: [8, 8, 8],
    size: [14, 8, 16],
    replacement_mode: "replace_all_in_target",
    include_air: true,
    draft_region: { offset: [2, 0, 2], size: [10, 8, 12], grade_y: 1, entrance: { side: "south", offset: 4 } },
    keep_regions: [{ offset: [0, 0, 0], size: [2, 3, 2] }]
  });
  assert.deepEqual(m.context, { size: [30, 24, 32], margins: g.margins, sha256: createHash("sha256").update(context).digest("hex"), include_entities: false, include_block_entities: false });
  assert.deepEqual(m.generation, { prompt: "a small oak cabin", labels: ["cabin"], palette: [], draft: true, seam_mode: "none" });
  assert.deepEqual([m.protocol_version, m.minecraft_data_version, m.palette], ["1.0", 4671, CAPS.palette]);
  assert.equal("keep_regions" in (buildManifest({ requestId: "x", prompt: "p", geometry: g, context, paletteSpec: CAPS.palette, minecraft: { version: "1.21.11", dataVersion: 4671 } }).target as object), false, "left out when there are none");
  assert.throws(() => buildManifest({ requestId: "x", prompt: "p", geometry: g, entrance: { side: "north", offset: 2 }, context, paletteSpec: CAPS.palette, minecraft: { version: "1.21.11", dataVersion: 4671 } }), /needs gradeY/);
});

test("a capture sends what was not seen as unseen, and reads back as it was", () => {
  const region = { origin: { x: 0, y: 60, z: 0 }, size: { x: 3, y: 2, z: 1 } };
  const s = captureRegion(region, (p) => (p.x === 1 ? null : p.y === 60 ? blockState("dirt") : blockState("air")), 4671);
  const back = readSchematic(writeSchematic(s));
  assert.deepEqual([stateAt(back, 0, 0, 0).name, stateAt(back, 1, 0, 0).name, stateAt(back, 2, 1, 0).name], ["dirt", "mcagent:unseen", "air"]);
});

test("a request larger than the service takes is refused before it is captured", () => {
  const g = requestGeometry({ origin: { x: 0, y: 0, z: 0 }, size: { x: 200, y: 100, z: 250 } });
  assert.throws(() => checkLimits(g, CAPS), (e: unknown) => e instanceof InferenceError && e.code === "target_too_large");
  assert.throws(() => checkLimits(requestGeometry(draft, { halo: 40 }), CAPS), (e: unknown) => e instanceof InferenceError && e.code === "context_margin_too_large");
  checkLimits(requestGeometry(draft), CAPS);
});

/** A service that answers from a script of responses and records what it was sent. */
function fakeService(answers: Array<(req: Request) => Response>) {
  const seen: Request[] = [];
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init);
    seen.push(req);
    const answer = answers.shift();
    if (!answer) throw new Error(`no answer for ${req.method} ${req.url}`);
    return answer(req);
  }) as typeof fetch;
  return { fetchFn, seen };
}

const doc = (status: JobDocument["status"], extra: Partial<JobDocument> = {}): Response =>
  Response.json({ job_id: "job-1", request_id: "r", status, phase: status === "running" ? "generating" : null, progress: status === "running" ? 0.35 : null, ...extra }, { status: 200 });

test("generate: submit with the idempotency key and the token, poll until done, the result checked against its hash", async () => {
  const bytes = writeSchematic(captureRegion({ origin: { x: 0, y: 0, z: 0 }, size: { x: 2, y: 2, z: 2 } }, () => blockState("stone_bricks"), 4671));
  const sha = createHash("sha256").update(bytes).digest("hex");
  const service = fakeService([
    () => Response.json({ job_id: "job-1", request_id: "r", status: "queued", phase: null, progress: null }, { status: 202 }),
    () => doc("running"),
    () => doc("succeeded", { usage: { model: "m", input_tokens: 900, output_tokens: 3000, total_tokens: 3900, cache_read_tokens: 12000, cache_write_tokens: 0 } }),
    () => new Response(new Uint8Array(bytes), { status: 200, headers: { "X-Content-SHA256": sha } })
  ]);
  const client = new InferenceClient({ baseUrl: "http://127.0.0.1:8766/", token: "secret-token", fetch: service.fetchFn, sleep: async () => undefined });
  const progress: string[] = [];
  const out = await client.generate({ request_id: "r-123" }, Uint8Array.from([1, 2, 3]), { onProgress: (phase) => progress.push(phase) });
  assert.deepEqual(out.schematic, new Uint8Array(bytes));
  assert.equal(out.usage?.output_tokens, 3000);
  assert.deepEqual(progress, ["generating", ""]);
  const [submit, ...rest] = service.seen;
  assert.equal(submit.method, "POST");
  assert.equal(submit.url, "http://127.0.0.1:8766/v1/generations");
  assert.equal(submit.headers.get("Idempotency-Key"), "r-123");
  assert.equal(submit.headers.get("Authorization"), "Bearer secret-token");
  const form = await submit.formData();
  assert.deepEqual(JSON.parse(await (form.get("request") as Blob).text()), { request_id: "r-123" });
  assert.deepEqual(new Uint8Array(await (form.get("context") as Blob).arrayBuffer()), Uint8Array.from([1, 2, 3]));
  assert.deepEqual(rest.map((r) => new URL(r.url).pathname), ["/v1/generations/job-1", "/v1/generations/job-1", "/v1/generations/job-1/result"]);
  assert.equal(String(client), "InferenceClient(http://127.0.0.1:8766)");
  assert.ok(!inspect(client).includes("secret-token"), "the token is never printed");
});

test("a refused request, a failed job and a damaged result throw with the service's reason", async () => {
  const refused = fakeService([() => Response.json({ code: "palette_mismatch", detail: "Expected palette vanilla-300:1.", retryable: false }, { status: 422 })]);
  await assert.rejects(new InferenceClient({ baseUrl: "http://s", fetch: refused.fetchFn }).submit({ request_id: "r" }, Uint8Array.from([1])), (e: unknown) => e instanceof InferenceError && e.code === "palette_mismatch" && e.status === 422 && /HTTP 422 \(palette_mismatch\): Expected palette/.test(e.message));

  const failed = fakeService([() => doc("failed", { error: { code: "draft_invalid", detail: "the draft did not validate twice", retryable: true } })]);
  await assert.rejects(new InferenceClient({ baseUrl: "http://s", fetch: failed.fetchFn }).wait("job-1"), (e: unknown) => e instanceof InferenceError && e.code === "draft_invalid" && e.retryable);

  const damaged = fakeService([() => new Response(Uint8Array.from([9, 9]), { status: 200, headers: { "X-Content-SHA256": "0".repeat(64) } })]);
  await assert.rejects(new InferenceClient({ baseUrl: "http://s", fetch: damaged.fetchFn }).result("job-1"), (e: unknown) => e instanceof InferenceError && e.code === "damaged_result");

  const down = new InferenceClient({ baseUrl: "http://s", fetch: (async () => { throw new TypeError("fetch failed"); }) as typeof fetch });
  await assert.rejects(down.health(), (e: unknown) => e instanceof InferenceError && e.code === "unreachable" && e.retryable);
});

test("a wait that is stopped cancels the job on the service", async () => {
  const stop = new AbortController();
  const service = fakeService([() => doc("running"), () => new Response(null, { status: 200 })]);
  const client = new InferenceClient({ baseUrl: "http://s", fetch: service.fetchFn, sleep: async () => { stop.abort(new Error("stopped by the agent")); throw new Error("stopped by the agent"); } });
  await assert.rejects(client.wait("job-1", { signal: stop.signal }), /stopped by the agent/);
  assert.deepEqual(service.seen.map((r) => `${r.method} ${new URL(r.url).pathname}`), ["GET /v1/generations/job-1", "DELETE /v1/generations/job-1"]);
});
