import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { createHash } from "node:crypto";
import type { Vec3Like } from "../core/worldState";
import { readSchematic, type Structure } from "./schematic";

/**
 * The build planner's work packages, from the agent's side (round w5): the pipeline's settlement
 * planner (`pipeline/src/settlement_planner/service/routers/packages.py`), run with
 * PIPELINE_PLANNER_PLACEMENT=agents, hands the last step of every build to agents instead of
 * placing it: a foundation, a building, a road, each a box with the target state of every cell.
 * This client lists them, claims one, downloads its target (its SHA-256 checked) and reports how
 * far the building is; the report is the planner's progress. As w1's InferenceClient is for /v1.
 */

/**
 * "acceptance" (w17): a finished building's whole box as planned, checked and set right once at the settlement's end.
 * "wall" (ct19): a piece of a town's wall, a tower or a stretch, of the district whose ground it stands on.
 */
export type PackageKind = "foundation" | "building" | "road" | "bridge" | "wall" | "undo" | "acceptance";

/**
 * swall1: a settlement's own wall as its agent chooses it (`POST /settlements`): the full block it is built
 * of, the blocks from the ground to its wall walk, and the sides with a gate (none named: every side).
 */
export interface WallChoice {
  material: string;
  height: number;
  gates?: string[];
}

/** swall1: what a settlement's wall came to when the planner laid it (`POST /plans/{id}/wall`). */
export interface WallFacts {
  material: string;
  height: number;
  /** Cells of the line that carry wall, and the plots (towers and stretches) it was cut into. */
  cells: number;
  pieces: number;
  /** The gates a street was led to. */
  gates: Array<{ side: string; cell: number[] }>;
  notes: string[];
}

/**
 * door1: a building's main entrance as the planner has it: the side the plan asks for ("auto": the
 * planner's choice) and the side it stands on, null while no side of the building has ground a road
 * reaches (such a plan is not released).
 */
export interface PlotEntrance {
  side: string;
  alignment: string;
  resolvedSide: string | null;
}

/** A plan as the planner's `/api/plans/{id}` gives it, as far as an agent reads it. */
export interface PlanView {
  id: string;
  status: string;
  /** ct21: how close its buildings stand: "dense", "normal" or "loose" (none: a planner before the round, normal). */
  density?: string;
  plots: Array<{ key: string; kind: string; status: string; statusDetail: string; size: number[]; origin: number[] | null; prompt: string; placed: boolean; entrance?: PlotEntrance | null; roadCells?: number[][]; roadProfile?: Array<{ x: number; y: number; z: number; width?: number; shape?: string }> }>;
}
/** ct2: a town's district as the planner tells it (the pipeline's service/towns.py). */
export interface DistrictView {
  key: string;
  title: string;
  character: string;
  buildings: number;
  near: string | null;
  side: string | null;
  /** ct21: how close its buildings stand: the town's, or its own. */
  density?: string;
  /** sketched: placed from its number; claimed: being planned; fixed: its plan is released. */
  state: "sketched" | "claimed" | "fixed";
  /** x, z, blocks east, blocks south. */
  rect: number[] | null;
  middle: number[] | null;
  gates: Array<{ to: string; side: string; cell: number[] }>;
  manager: string;
  /** Whether its manager gave the planner a sign within the hold time. */
  held: boolean;
  settlementId: string | null;
  planId: string | null;
  planning: "" | "running" | "failed";
  detail: string;
  notes: string[];
  /** `built` (ct37): every plot applied or given up by the planner after its tries, and at least one applied; `givenUp`: those plots' keys. */
  progress: { plots: number; applied: number; failed: number; built: boolean; ended: boolean; givenUp?: string[] };
  /** Whether an agent fetches the questions about its ground now. */
  eyes: boolean;
  /** ct32: its store, where one was set up for it: the chests' places (x, y, z). Tools and food for its team. */
  store?: number[][];
}

/** ct2: a town as the planner tells it. */
export interface TownView {
  id: string;
  name: string;
  status: "planning" | "planned" | "failed";
  detail: string;
  prompt: string;
  style: string;
  /** ct21: how close the town's buildings stand, as the planner's town call chose it. */
  density?: string;
  origin: number[];
  buildings: number | null;
  planned: number;
  owner: string;
  /** ct32: how many builders each site manager is to have beside itself, where the owner named a number. */
  builders?: number | null;
  bounds: number[] | null;
  notes: string[];
  /**
   * ct19: the wall round the town, or null. The planner lays it when the last district is planned (`laid`); each
   * district's towers and stretches are then plots of that district's plan, and their packages its team's.
   */
  wall?: { material: string; height: number; laid: boolean; cells: number; gates: Array<{ district: string; side: string; cell: number[] }>; waitsFor: string[]; notes: string[] } | null;
  districts: DistrictView[];
  built: boolean;
}

/** ct2: a site manager's message, as the planner keeps it. */
export interface TownMessage {
  seq: number;
  from: string;
  to: string;
  text: string;
  at: string;
}

export type PackageStatus = "open" | "claimed" | "built" | "failed" | "cancelled";

export interface WorkPackage {
  id: string;
  planId: string;
  plotId: string;
  buildId: string;
  plotKey: string;
  kind: PackageKind;
  status: PackageStatus;
  /** World [min, max], inclusive. */
  box: [[number, number, number], [number, number, number]];
  size: [number, number, number];
  schematicSha256: string;
  /** Cells the target changes against the world the planner captured. */
  toDo: number;
  agent: string;
  placed: number;
  left: number;
  missing: Record<string, number>;
  problems: string[];
  detail: string;
  /** The planner's one line on it. */
  summary: string;
  createdAt: string | null;
  updatedAt: string | null;
  claimedAt: string | null;
  finishedAt: string | null;
}

/** How a package's building stands, for the planner. */
export interface PackageReport {
  /** building: progress; built: done; stopped: handed back unfinished (open again); failed: cannot be built as it is. */
  state: "building" | "built" | "stopped" | "failed";
  placed: number;
  left: number;
  missing: Record<string, number>;
  problems: string[];
  detail: string;
}

export class PlannerError extends Error {
  constructor(
    message: string,
    /** The HTTP status, 0 when the planner did not answer. */
    readonly status: number
  ) {
    super(message);
  }

  /** The package is not (or no longer) this agent's: claimed by another, cancelled, ended. */
  get conflict(): boolean {
    return this.status === 409;
  }
}

export interface PlannerOptions {
  baseUrl: string;
  /** Per request. Default 30 s. */
  timeoutMs?: number;
  /** For tests. */
  fetch?: typeof fetch;
}

/**
 * own3: one request with no time limit at all. Node's fetch gives up after five minutes without an answer's headers
 * whatever signal it is given, so a long call goes through node:http, which waits.
 */
function unhurried(url: string, init: RequestInit): Promise<Response> {
  return new Promise<Response>((resolve, reject) => {
    const target = new URL(url);
    const body = typeof init.body === "string" ? init.body : "";
    const request = (target.protocol === "https:" ? httpsRequest : httpRequest)(target, { method: init.method ?? "GET", headers: { ...(init.headers as Record<string, string> | undefined), "Content-Length": Buffer.byteLength(body) } }, (answer) => {
      const parts: Buffer[] = [];
      answer.on("data", (part: Buffer) => parts.push(part));
      answer.on("error", reject);
      answer.on("end", () => {
        const status = answer.statusCode ?? 500;
        resolve(new Response([204, 205, 304].includes(status) ? null : Buffer.concat(parts), { status }));
      });
    });
    request.on("error", reject);
    request.end(body);
  });
}

export class PlannerClient {
  private readonly baseUrl: string;
  private readonly http: typeof fetch;

  constructor(private readonly options: PlannerOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.http = options.fetch ?? fetch;
  }

  /** Where the planner answers (its base URL): the agents of one process that share it share its settlements (w6). */
  get url(): string {
    return this.baseUrl;
  }

  /** The planner of PIPELINE_PLANNER_URL (w7's control service proxies the same one), or null. */
  static fromEnv(env: NodeJS.ProcessEnv = process.env): PlannerClient | null {
    const url = (env.PIPELINE_PLANNER_URL ?? "").trim();
    return url ? new PlannerClient({ baseUrl: url }) : null;
  }

  toString(): string {
    return `PlannerClient(${this.baseUrl})`;
  }

  private async request(path: string, init: RequestInit = {}, long = false): Promise<Response> {
    try {
      // own3: an answer that is a model's work is waited for as long as the planner takes (callLong).
      if (long) return await (this.options.fetch ? this.http(`${this.baseUrl}${path}`, init) : unhurried(`${this.baseUrl}${path}`, init));
      const timeout = AbortSignal.timeout(this.options.timeoutMs ?? 30_000);
      // ct2: a caller's own signal ends the request too (the eyes' wait for a question, when they are stopped).
      const signal = init.signal ? AbortSignal.any([timeout, init.signal]) : timeout;
      return await this.http(`${this.baseUrl}${path}`, { ...init, signal });
    } catch (error) {
      throw new PlannerError(`${path}: the planner at ${this.baseUrl} did not answer (${error instanceof Error ? error.message : String(error)})`, 0);
    }
  }

  private async json<T>(path: string, what: string, init?: RequestInit, long = false): Promise<T> {
    const response = await this.request(path, init, long);
    if (!response.ok) {
      let detail = "";
      try {
        const body = (await response.json()) as { detail?: unknown };
        detail = typeof body.detail === "string" ? body.detail : body.detail ? JSON.stringify(body.detail) : "";
      } catch {
        // no JSON body
      }
      throw new PlannerError(`${what} failed with HTTP ${response.status}${detail ? `: ${detail}` : ""}`, response.status);
    }
    return (await response.json()) as T;
  }

  private post<T>(path: string, what: string, body: unknown): Promise<T> {
    return this.json<T>(path, what, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }

  /** Packages oldest first (the order the planner made them in); by default the open and claimed ones. */
  async packages(options: { status?: PackageStatus[]; planId?: string } = {}): Promise<WorkPackage[]> {
    const query = new URLSearchParams({ status: (options.status ?? ["open", "claimed"]).join(",") });
    if (options.planId) query.set("planId", options.planId);
    return (await this.json<{ packages: WorkPackage[] }>(`/api/packages?${query}`, "listing the work packages")).packages;
  }

  async package(id: string): Promise<WorkPackage> {
    return (await this.json<{ package: WorkPackage }>(`/api/packages/${encodeURIComponent(id)}`, `package ${id}`)).package;
  }

  /** The target of every cell of the package's box, its SHA-256 checked against the planner's. */
  async target(pkg: WorkPackage): Promise<Structure> {
    const response = await this.request(`/api/packages/${encodeURIComponent(pkg.id)}/schematic`);
    if (!response.ok) throw new PlannerError(`the schematic of ${pkg.id} failed with HTTP ${response.status}`, response.status);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const sha = createHash("sha256").update(bytes).digest("hex");
    if (sha !== pkg.schematicSha256) throw new PlannerError(`the schematic of ${pkg.id} came damaged (SHA-256 ${sha.slice(0, 12)}..., the planner says ${pkg.schematicSha256.slice(0, 12)}...)`, response.status);
    const structure = readSchematic(bytes);
    const [x, y, z] = pkg.size;
    if (structure.size.x !== x || structure.size.y !== y || structure.size.z !== z) {
      throw new PlannerError(`the schematic of ${pkg.id} is ${structure.size.x}x${structure.size.y}x${structure.size.z}, its box ${x}x${y}x${z}`, response.status);
    }
    return structure;
  }

  /** The planner's other routes, as its UI calls them (a settlement planned by an agent). */
  async call<T>(method: "GET" | "POST" | "PATCH" | "DELETE", route: string, what: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const more = signal ? { signal } : {};
    if (method === "GET") return this.json<T>(`/api${route}`, what, more);
    if (method === "DELETE") {
      const response = await this.request(`/api${route}`, { method, ...more });
      if (!response.ok) throw new PlannerError(`${what} failed with HTTP ${response.status}`, response.status);
      return undefined as T;
    }
    return this.json<T>(`/api${route}`, what, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}), ...more });
  }

  /**
   * own3 (the owner's fishing village of 2026-12-15): a POST whose answer is a model's work, waited for with no limit of
   * this side's. The planner composed that village in 39, 34 and 30.5 s; each time this client had given up at its 30 s,
   * the agent had dropped the settlement it asked for, and the planner's finished plan had nothing left to be stored in.
   * The owner's word: there is to be no such limit. What ends the wait is the planner's answer, its own limit for its
   * model (PIPELINE_PLANNER_LLM_TIMEOUT_SECONDS) or its connection.
   */
  async callLong<T>(route: string, what: string, body?: unknown): Promise<T> {
    return this.json<T>(`/api${route}`, what, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }, true);
  }

  async claim(id: string, agent: string): Promise<WorkPackage> {
    return (await this.post<{ package: WorkPackage }>(`/api/packages/${encodeURIComponent(id)}/claim`, `claiming ${id}`, { agent })).package;
  }

  async report(id: string, agent: string, report: PackageReport): Promise<WorkPackage> {
    return (await this.post<{ package: WorkPackage }>(`/api/packages/${encodeURIComponent(id)}/report`, `reporting on ${id}`, { agent, ...report })).package;
  }
}

/** The package's north-west bottom corner: where its structure goes. */
export const originOf = (pkg: WorkPackage): Vec3Like => ({ x: pkg.box[0][0], y: pkg.box[0][1], z: pkg.box[0][2] });
