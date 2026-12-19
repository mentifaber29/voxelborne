import type { Vec3Like } from "../core/worldState";
import type { BlockData } from "./blockData";
import type { BlockState } from "./blockState";
import { captureRegion, requestGeometry, type Region } from "./geometry";
import { InferenceClient, buildManifest, checkLimits, newRequestId, type JobUsage } from "./inference";
import { readSchematic, writeSchematic, type Structure } from "./schematic";

/**
 * Round w4: a structure designed by the build pipeline (building-inference, `/v1`) for a place the
 * agent picked, from the world as the bot sees it. The context is the bot's own view of the box and
 * a halo round it (cells it has not seen go as unseen, the owner's rule on perception); the result
 * is the target box, the draft with its blend ring, to be built where it was designed for.
 */

export interface DesignRequest {
  description: string;
  /** The draft region: where the building goes. The target adds a ring of `blend` round it. */
  draft: Region;
}

export interface Design {
  structure: Structure;
  /** Where the structure goes: the target box's lowest north-west corner. */
  origin: Vec3Like;
  jobId: string;
  usage: JobUsage | null;
  seconds: number;
}

export interface DesignerOptions {
  client: InferenceClient;
  data: BlockData;
  /** The bot's view of a cell; null where it has not seen it. */
  world: (pos: Vec3Like) => BlockState | null;
  /** The ring round the draft that the pipeline blends into the ground. Default 2. */
  blend?: number;
  /** The world sent round the target. Default 6. */
  halo?: number;
  /**
   * Which blocks the design may be made of (src/build/materials.ts's materialsLevel). Default
   * "survival": what the agent then has to gather by hand. A coral or a block of ice in a design
   * takes a silk touch pickaxe, hours of an agent's run for one decoration.
   */
  materials?: "any" | "survival";
}

/** The largest draft region an agent asks for: a house, not a town (w4; the planner is w5's). */
export const MAX_DRAFT = { x: 24, y: 24, z: 24 };

export class Designer {
  constructor(private readonly options: DesignerOptions) {}

  /** Checks a request before anything is captured or sent: a reason it is refused, or null. */
  static refuse(draft: Region): string | null {
    for (const axis of ["x", "y", "z"] as const) {
      if (!Number.isInteger(draft.size[axis]) || draft.size[axis] < 3) return `the ${axis === "y" ? "height" : axis === "x" ? "width" : "depth"} is ${draft.size[axis]}: 3 at least`;
      if (draft.size[axis] > MAX_DRAFT[axis]) return `the ${axis === "y" ? "height" : axis === "x" ? "width" : "depth"} is ${draft.size[axis]}: ${MAX_DRAFT[axis]} at most`;
    }
    return null;
  }

  async design(request: DesignRequest, signal?: AbortSignal, onPhase?: (phase: string, progress: number | null) => void): Promise<Design> {
    const { client, data, world } = this.options;
    const started = Date.now();
    const why = Designer.refuse(request.draft);
    if (why) throw new Error(why);
    const caps = await client.capabilities();
    const geometry = requestGeometry(request.draft, { blend: this.options.blend ?? 2, halo: this.options.halo ?? 6 });
    checkLimits(geometry, caps);
    const context = writeSchematic(captureRegion(geometry.context, world, data.dataVersion));
    const materials = this.options.materials ?? "survival";
    // A service that does not know the level would refuse the field; it then designs as before.
    const manifest = buildManifest({
      requestId: newRequestId(),
      prompt: request.description,
      ...(materials !== "any" && caps.features?.draft_materials ? { materials } : {}),
      geometry,
      context,
      paletteSpec: caps.palette,
      minecraft: { version: data.version, dataVersion: data.dataVersion }
    });
    const out = await client.generate(manifest, context, { ...(signal ? { signal } : {}), ...(onPhase ? { onProgress: onPhase } : {}) });
    const structure = readSchematic(out.schematic);
    const want = geometry.target.size;
    if (structure.size.x !== want.x || structure.size.y !== want.y || structure.size.z !== want.z) {
      throw new Error(`the result is ${structure.size.x}x${structure.size.y}x${structure.size.z}, the target ${want.x}x${want.y}x${want.z}`);
    }
    return { structure, origin: geometry.target.origin, jobId: out.job.job_id, usage: out.usage, seconds: (Date.now() - started) / 1000 };
  }
}
