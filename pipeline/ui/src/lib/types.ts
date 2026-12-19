/* The planner API, generated.
 *
 * `api-schema.d.ts` next to this file is produced from the service's own
 * OpenAPI document -- `python tools/export_openapi.py` then `npm run types` --
 * so these names are the response models in `service/responses.py`, not a
 * second description of them that has to be kept in step by hand.
 *
 * This module only renames: the generated names carry an `Out` suffix that is
 * meaningful on the Python side (a response model, as opposed to the request
 * body of the same shape) and noise here. The components import from this
 * file, so regenerating the schema surfaces a rename as a type error at every
 * use rather than as an undefined at runtime.
 */
import type { components } from "./api-schema";

type S = components["schemas"];

/* --------------------------------------------------------------- entities */

export type Plot = S["PlotOut"];
export type Plan = S["PlanOut"];
export type PlanStub = S["PlanStubOut"];
export type Settlement = S["SettlementOut"];
export type Build = S["BuildOut"];
export type HistoryBuild = S["HistoryBuildOut"];
export type Terrain = S["TerrainResponse"];
export type Arming = S["ArmingResponse"];

/* ------------------------------------------------------------------ pieces */

export type Entrance = S["EntranceOut"];
export type RoadPoint = S["RoadPointOut"];
export type PlotFit = S["FitOut"];
export type RoadStyle = S["RoadStyleOut"];
export type Tokens = S["TokensOut"];
export type PlanTokens = S["PlanTokensOut"];

/* The unions the schema carries, named so components can hold one. */
export type PlotStatus = Plot["status"];
export type PlotKind = Plot["kind"];
export type PlanStatus = Plan["status"];
export type BuildStage = Build["stage"];
export type Side = Entrance["side"];
export type Alignment = Entrance["alignment"];

/* --------------------------------------------------------------- envelopes */

export type SettlementsResponse = S["SettlementsResponse"];
export type SettlementResponse = S["SettlementResponse"];
export type SettlementCreatedResponse = S["SettlementCreatedResponse"];
export type PlansResponse = S["PlansResponse"];
export type PlanResponse = S["PlanResponse"];
export type PlotResponse = S["PlotResponse"];
export type PlotSavedResponse = S["PlotSavedResponse"];
export type LayWallResponse = S["LayWallResponse"];
export type BuildsResponse = S["BuildsResponse"];
export type HistoryResponse = S["HistoryResponse"];

/* ----------------------------------------------------------------- actions */

export type MoveCheckResponse = S["MoveCheckResponse"];
export type DrawCheckResponse = S["DrawCheckResponse"];
export type DrawRoadResponse = S["DrawRoadResponse"];
export type LayRoadsResponse = S["LayRoadsResponse"];
export type ReopenResponse = S["ReopenResponse"];
export type UndoPlanResponse = S["UndoPlanResponse"];
export type ComposeResponse = S["ComposeResponse"];
export type UndoPlotResponse = S["UndoPlotResponse"];

/* ----------------------------------------------------------------- program */

/* The generated shape, with `program` narrowed to what the Program tab reads.
   The schema can only say "an object" there -- the planner stores whatever the
   composer returned and replays it -- so the narrowing lives here, next to the
   interfaces that describe it. */
export type Composition = Omit<S["CompositionOut"], "program"> & {
  program: Program | null;
};
export type CompositionsResponse = S["CompositionsResponse"];
export type Geometry = S["GeometryResponse"];
export type GeometryGroup = S["GeometryGroupOut"];

/* `program` is the composer's own contract and travels as an opaque object --
   the planner stores what the model said and replays it. These describe the
   parts the Program tab reads out of it, and are the one thing here that is
   still written by hand rather than generated. */
export interface ProgramZone {
  id: string;
  feature: string;
  sector?: string;
  near?: string;
  distance?: string;
}

export interface ProgramPlot {
  key: string;
  prompt: string;
  size?: number[];
  zone?: string;
  priority?: number;
  between?: string[];
  near?: string[];
  away_from?: string[];
}

export interface ProgramRoads {
  surface: string;
  edge: string;
  width: number;
  lamp: string;
  lamp_spacing: number;
}

export interface Program {
  style?: string;
  zones?: ProgramZone[];
  roads?: ProgramRoads;
  plots?: ProgramPlot[];
}

/* ------------------------------------------------------------------ events */

/** `plot.updated` carries the change, not the plot. */
export interface PlotUpdatedEvent {
  planId: string;
  plotId: string;
  status: PlotStatus;
  detail?: string;
}

export interface BuildUpdatedEvent {
  planId: string;
  buildId: string;
  stage: BuildStage;
  detail?: string;
}
