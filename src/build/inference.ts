import { createHash, randomUUID } from "node:crypto";
import type { Vec3Like } from "../core/worldState";
import { offsetIn, type Region, type RequestGeometry } from "./geometry";

/**
 * A client of the build pipeline's public `/v1` API (building-inference, pipeline/README.md):
 * the same contract the Fabric mod and the planner speak (pipeline/src/settlement_planner/
 * inference_client.py is its model). A request is a manifest (JSON) and the context around the
 * build (.schem), sent as multipart with an Idempotency-Key; the job's status is the source of
 * truth and is polled; the result is a .schem of the target box, downloaded on its own and checked
 * against its SHA-256. The token, when there is one, is sent and never printed.
 */

export const PROTOCOL_VERSION = "1.0";

export interface Capabilities {
  protocol_version: string;
  palette: { id: string; version: string };
  limits: {
    max_context_bytes: number;
    max_target_volume: number;
    max_context_volume: number;
    max_context_margin: number;
    max_keep_regions: number;
    max_concurrent_jobs_per_key: number;
  };
  features: Record<string, boolean>;
}

export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled" | "expired";

export interface JobUsage {
  model: string;
  /** The uncached part of the prompt, billed at the full rate. */
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
}

export interface JobDocument {
  job_id: string;
  request_id: string;
  status: JobStatus;
  phase: string | null;
  progress: number | null;
  result?: { href: string; bytes: number; sha256: string };
  usage?: JobUsage;
  error?: { code?: string; detail?: string; retryable?: boolean };
}

export class InferenceError extends Error {
  constructor(
    message: string,
    readonly code = "",
    readonly retryable = false,
    readonly status = 0
  ) {
    super(message);
  }
}

export interface ManifestInput {
  /** A UUID; also the Idempotency-Key, so a submit sent again returns the same job instead of paying twice. */
  requestId: string;
  prompt: string;
  labels?: string[];
  /** Block ids the design should use (a hint to the drafter, never a substitution). */
  palette?: string[];
  /** Which blocks the design may be made of; left out, the service's "any". */
  materials?: "any" | "survival";
  seed?: number;
  geometry: RequestGeometry;
  /** The main floor's height inside the draft region, from its bottom (the pipeline's grade_y). */
  gradeY?: number;
  /** The main entrance: the side of the draft region and the offset along it; needs gradeY. */
  entrance?: { side: "north" | "east" | "south" | "west"; offset: number };
  /** World boxes inside the target whose blocks come back exactly as captured (a road's landing). */
  keep?: Region[];
  /** The context .schem, as it will be uploaded: its hash goes into the manifest. */
  context: Uint8Array;
  /** From /v1/capabilities: the service refuses another. */
  paletteSpec: { id: string; version: string };
  minecraft: { version: string; dataVersion: number };
}

const list = (v: Vec3Like): number[] => [v.x, v.y, v.z];

/** The manifest, as the mod sends it; pure, so the geometry is checked in a test, not found in a world. */
export function buildManifest(input: ManifestInput): Record<string, unknown> {
  const { geometry: g } = input;
  const targetOffset = offsetIn(g.context, g.target);
  if (targetOffset.x !== g.margins.west || targetOffset.y !== g.margins.down || targetOffset.z !== g.margins.north) throw new InferenceError("the target must sit at the context's west, down and north margins");
  const draftRegion: Record<string, unknown> = { offset: list(offsetIn(g.target, g.draft)), size: list(g.draft.size) };
  if (input.gradeY !== undefined) draftRegion.grade_y = input.gradeY;
  if (input.entrance) {
    if (input.gradeY === undefined) throw new InferenceError("an entrance needs gradeY");
    draftRegion.entrance = { side: input.entrance.side, offset: input.entrance.offset };
  }
  const target: Record<string, unknown> = { offset: list(targetOffset), size: list(g.target.size), replacement_mode: "replace_all_in_target", include_air: true, draft_region: draftRegion };
  // Left out when there are none, as the mod does, so a service without them still takes the request.
  if (input.keep && input.keep.length > 0) target.keep_regions = input.keep.map((r) => ({ offset: list(offsetIn(g.target, r)), size: list(r.size) }));
  const generation: Record<string, unknown> = { prompt: input.prompt, labels: input.labels ?? [], palette: input.palette ?? [], draft: true, seam_mode: "none" };
  if (input.seed !== undefined) generation.seed = input.seed;
  // Only when it restricts something: "any" is what a service does without the field, and one
  // that predates the field refuses a manifest that carries it.
  if (input.materials && input.materials !== "any") generation.materials = input.materials;
  return {
    protocol_version: PROTOCOL_VERSION,
    request_id: input.requestId,
    client: { mod_version: "agent", minecraft_version: input.minecraft.version },
    minecraft_data_version: input.minecraft.dataVersion,
    generation,
    palette: input.paletteSpec,
    target,
    context: { size: list(g.context.size), margins: { ...g.margins }, sha256: createHash("sha256").update(input.context).digest("hex"), include_entities: false, include_block_entities: false }
  };
}

/** Throws with the limit when the request is larger than the service takes (before anything is captured or sent). */
export function checkLimits(geometry: RequestGeometry, caps: Capabilities, keepRegions = 0): void {
  const volume = (r: Region): number => r.size.x * r.size.y * r.size.z;
  const l = caps.limits;
  if (volume(geometry.target) > l.max_target_volume) throw new InferenceError(`the target has ${volume(geometry.target)} blocks, the service takes ${l.max_target_volume}`, "target_too_large");
  if (volume(geometry.context) > l.max_context_volume) throw new InferenceError(`the context has ${volume(geometry.context)} blocks, the service takes ${l.max_context_volume}`, "context_too_large");
  const widest = Math.max(...Object.values(geometry.margins));
  if (widest > l.max_context_margin) throw new InferenceError(`a context margin of ${widest}, the service takes ${l.max_context_margin}`, "context_margin_too_large");
  if (keepRegions > l.max_keep_regions) throw new InferenceError(`${keepRegions} keep regions, the service takes ${l.max_keep_regions}`, "too_many_keep_regions");
}

export interface InferenceOptions {
  baseUrl: string;
  /** Bearer token, when the service has PIPELINE_API_KEYS. */
  token?: string;
  /** Per request (not per job). Default 60 s. */
  timeoutMs?: number;
  /** How often a running job is looked at. Default 1 s. */
  pollMs?: number;
  /** How long a job may take in all. Default 30 min (the planner's generation timeout). */
  maxWaitMs?: number;
  /** For tests. */
  fetch?: typeof fetch;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export interface GenerationOutcome {
  job: JobDocument;
  /** The result .schem: the target box, composed with the context. */
  schematic: Uint8Array;
  usage: JobUsage | null;
}

const wait = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason)), { once: true });
  });

export class InferenceClient {
  private readonly baseUrl: string;
  private readonly token: string | undefined;
  private readonly http: typeof fetch;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;

  constructor(private readonly options: InferenceOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.token = options.token || undefined;
    this.http = options.fetch ?? fetch;
    this.sleep = options.sleep ?? wait;
  }

  /** Never the token. */
  toString(): string {
    return `InferenceClient(${this.baseUrl})`;
  }

  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return this.toString();
  }

  private async request(path: string, init: RequestInit & { signal?: AbortSignal } = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.token) headers.set("Authorization", `Bearer ${this.token}`);
    const timeout = AbortSignal.timeout(this.options.timeoutMs ?? 60_000);
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    try {
      return await this.http(`${this.baseUrl}${path}`, { ...init, headers, signal });
    } catch (error) {
      if (init.signal?.aborted) throw init.signal.reason;
      throw new InferenceError(`${path}: the build service at ${this.baseUrl} did not answer (${error instanceof Error ? error.message : String(error)})`, "unreachable", true);
    }
  }

  private static async problem(response: Response, what: string): Promise<InferenceError> {
    let code = "";
    let detail = "";
    let retryable = false;
    try {
      const body = (await response.json()) as { code?: string; detail?: string; retryable?: boolean };
      code = String(body.code ?? "");
      detail = String(body.detail ?? "");
      retryable = Boolean(body.retryable);
    } catch {
      // no problem document
    }
    return new InferenceError(`${what} failed with HTTP ${response.status}${code ? ` (${code})` : ""}${detail ? `: ${detail}` : ""}`, code, retryable, response.status);
  }

  private async json<T>(path: string, what: string, init?: RequestInit & { signal?: AbortSignal }): Promise<T> {
    const response = await this.request(path, init);
    if (!response.ok) throw await InferenceClient.problem(response, what);
    return (await response.json()) as T;
  }

  health(signal?: AbortSignal): Promise<{ status: string; backend: string; service_version: string }> {
    return this.json("/v1/health", "health", { signal });
  }

  capabilities(signal?: AbortSignal): Promise<Capabilities> {
    return this.json("/v1/capabilities", "capabilities", { signal });
  }

  async submit(manifest: Record<string, unknown>, context: Uint8Array, signal?: AbortSignal): Promise<JobDocument> {
    const form = new FormData();
    form.append("request", new Blob([JSON.stringify(manifest)], { type: "application/json" }), "request.json");
    // A copy on a plain ArrayBuffer: a Blob takes no view of a shared one.
    form.append("context", new Blob([new Uint8Array(context)], { type: "application/x-sponge-schematic" }), "context.schem");
    const requestId = String(manifest.request_id ?? "");
    const response = await this.request("/v1/generations", { method: "POST", body: form, headers: { "Idempotency-Key": requestId }, signal });
    if (response.status !== 202) throw await InferenceClient.problem(response, "submit");
    return (await response.json()) as JobDocument;
  }

  status(jobId: string, signal?: AbortSignal): Promise<JobDocument> {
    return this.json(`/v1/generations/${encodeURIComponent(jobId)}`, "status", { signal });
  }

  /** Asks the service to stop the job; a failed cancel is not an error of its own. */
  async cancel(jobId: string): Promise<void> {
    try {
      await this.request(`/v1/generations/${encodeURIComponent(jobId)}`, { method: "DELETE" });
    } catch {
      // the reason for cancelling matters more
    }
  }

  /** Polls until the job ends; a failed, cancelled or expired job throws with the service's reason. */
  async wait(jobId: string, options: { signal?: AbortSignal; onProgress?: (phase: string, progress: number | null) => void } = {}): Promise<JobDocument> {
    const deadline = Date.now() + (this.options.maxWaitMs ?? 30 * 60_000);
    for (;;) {
      if (options.signal?.aborted) {
        await this.cancel(jobId);
        throw options.signal.reason;
      }
      const doc = await this.status(jobId, options.signal);
      options.onProgress?.(doc.phase ?? "", doc.progress);
      if (doc.status === "succeeded") return doc;
      if (doc.status === "failed" || doc.status === "cancelled" || doc.status === "expired") {
        throw new InferenceError(doc.error?.detail || `job ${doc.status}`, doc.error?.code || doc.status, Boolean(doc.error?.retryable));
      }
      if (Date.now() > deadline) throw new InferenceError(`job ${jobId} did not finish within ${Math.round((this.options.maxWaitMs ?? 1_800_000) / 1000)} s`, "timeout", true);
      try {
        await this.sleep(this.options.pollMs ?? 1000, options.signal);
      } catch (error) {
        await this.cancel(jobId);
        throw error;
      }
    }
  }

  /** The result .schem, checked against the hash the service sent with it. */
  async result(jobId: string, signal?: AbortSignal): Promise<Uint8Array> {
    const response = await this.request(`/v1/generations/${encodeURIComponent(jobId)}/result`, { signal });
    if (!response.ok) throw await InferenceClient.problem(response, "result");
    const bytes = new Uint8Array(await response.arrayBuffer());
    const expected = response.headers.get("X-Content-SHA256");
    const actual = createHash("sha256").update(bytes).digest("hex");
    if (expected && expected !== actual) throw new InferenceError(`the result of ${jobId} arrived damaged (SHA-256 ${actual}, expected ${expected})`, "damaged_result", true);
    return bytes;
  }

  /** Submit, wait, download. */
  async generate(manifest: Record<string, unknown>, context: Uint8Array, options: { signal?: AbortSignal; onProgress?: (phase: string, progress: number | null) => void } = {}): Promise<GenerationOutcome> {
    const submitted = await this.submit(manifest, context, options.signal);
    const job = await this.wait(submitted.job_id, options);
    return { job, schematic: await this.result(job.job_id, options.signal), usage: job.usage ?? null };
  }
}

export const newRequestId = (): string => randomUUID();
