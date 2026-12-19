"""What the planner answers with, as types.

The wire format is camelCase and the dataclasses in `models.py` are snake_case,
so the fields here are snake_case with `to_camel` aliases and FastAPI renders
them by alias. That keeps one spelling in Python and one on the wire without a
translation table.

These are declared, not constructed: the routes still return the dicts that
`serializers.py` builds, and FastAPI validates them against the model on the
way out. Two things follow from that. The planner's OpenAPI document finally
describes its responses, which is what makes `ui/` typable from the schema
rather than by hand. And a field that is added to a serializer but not to a
model is *dropped silently* -- FastAPI filters to the declared shape -- so the
two move together or the UI loses a field without anything failing.
"""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


PlotStatusOut = Literal[
    "planned", "queued", "generating", "preview", "building", "applied", "undone", "failed"
]
PlotKindOut = Literal["building", "road", "bridge", "wall"]
PlanStatusOut = Literal["draft", "released", "superseded"]
DensityOut = Literal["dense", "normal", "loose"]
SideOut = Literal["auto", "north", "east", "south", "west"]
AlignmentOut = Literal["left", "center", "right"]
BuildStageOut = Literal[
    "capturing", "submitted", "generating", "ready",
    "applying", "applied", "undone", "failed", "cancelled",
]


class Wire(BaseModel):
    """camelCase out, snake_case in Python, and populate either way."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


# ------------------------------------------------------------------- pieces


class TokensOut(Wire):
    input: int
    output: int
    total: int
    cache_read: int
    cache_write: int
    prompt_tokens: int


class PlanTokensOut(TokensOut):
    """A plan's totals carry the hit rate; a single build's do not."""

    cache_hit_rate: float


class EntranceOut(Wire):
    side: SideOut
    alignment: AlignmentOut
    resolved_side: str | None
    resolved_offset: int | None
    world: list[int] | None


class RoadPointOut(Wire):
    x: int
    y: int
    z: int
    shape: str
    facing: str
    width: int


class FitOut(Wire):
    ground: int
    lowest: int
    relief: int
    water_fraction: float
    cut_volume: int
    fill_volume: int
    earthwork_per_block: float
    max_cut_depth: int
    max_fill_depth: int
    deep_cut_fraction: float
    deep_fill_fraction: float
    descriptor: str


class RoadStyleOut(Wire):
    surface: str
    edge: str
    width: int
    lamp: str
    lamp_spacing: int
    slope_mode: str
    slab: str
    stairs: str


# ------------------------------------------------------------------ entities


class PlotOut(Wire):
    id: str
    key: str
    prompt: str
    size: list[int]
    grade_y: int
    entrance: EntranceOut
    labels: list[str]
    anchor: list[int] | None
    kind: PlotKindOut
    zone: str
    road_cells: list[list[int]]
    road_profile: list[RoadPointOut]
    connect: bool
    clearance: int
    priority: int
    flatness_pull: float
    water_pull: float
    max_relief: int | None
    pinned: bool
    origin: list[int] | None
    centre: list[int] | None
    ground: int | None
    fit: FitOut | None
    status: PlotStatusOut
    status_detail: str
    rejection: str
    placed: bool
    movable: bool
    draggable: bool
    source_plot_id: str | None
    updated_at: str | None
    #: Only present when the plan carried a blend-margin cap.
    effective_blend_margin: int | None = None


class PlanStubOut(Wire):
    """A revision as it appears in a settlement's list -- no plots."""

    id: str
    revision: int
    status: PlanStatusOut
    note: str
    created_at: str | None


class PlanOut(Wire):
    id: str
    settlement_id: str
    revision: int
    status: PlanStatusOut
    parent_id: str | None
    note: str
    editable: bool
    reopenable: bool
    deletable: bool
    blend_margin: int
    road_style: RoadStyleOut | None
    token_budget: int | None
    #: "any" or "survival": which blocks this plan's buildings may be made of.
    materials: Literal["any", "survival"]
    #: How close its buildings stand: the clearance of a plot that names none (3, 5, 8).
    density: DensityOut = "normal"
    tokens_used: PlanTokensOut
    created_at: str | None
    released_at: str | None
    plots: list[PlotOut]
    status_counts: dict[str, int]
    #: The keys the solver could not fit, not a count.
    unplaced: list[str]
    zones: list[str]
    #: The intended network, as pairs of plot keys.
    roads: list[list[str]]


class SettlementOut(Wire):
    id: str
    name: str
    dimension: str
    origin: list[int]
    size: list[int]
    centre: list[int]
    has_terrain: bool
    created_at: str | None
    #: eyes1: the channel this settlement's ground is read under (a district's,
    #: or the agent's that asked for it); null: the one world API of the process.
    #: An agent tells by it whose world a settlement is and where to answer.
    world_channel: str | None = None
    #: swall1: the settlement's own wall as it was chosen (material, height, and
    #: the sides with a gate when they were named); null: it has none.
    wall: dict[str, Any] | None = None
    plans: list[PlanStubOut]


class BuildOut(Wire):
    id: str
    plot_key: str
    plot_id: str
    plan_id: str
    stage: BuildStageOut
    detail: str
    job_id: str | None
    request_id: str | None
    apply_box: list[list[int]] | None
    has_snapshot: bool
    has_result: bool
    placement_id: str | None
    model: str
    tokens: TokensOut
    applied_at: str | None
    created_at: str | None
    updated_at: str | None
    #: Added by the routes that know which build is the one in the ground.
    standing: bool | None = None


# ----------------------------------------------------------------- envelopes


class PlotResponse(Wire):
    plot: PlotOut


class PlotSavedResponse(Wire):
    plot: PlotOut
    #: Whether the edit moved the geometry, which a prompt change must not.
    resolved: bool


class PlanResponse(Wire):
    plan: PlanOut


class PlansResponse(Wire):
    plans: list[PlanOut]


class SettlementResponse(Wire):
    settlement: SettlementOut


class SettlementsResponse(Wire):
    settlements: list[SettlementOut]


class SettlementCreatedResponse(Wire):
    settlement: SettlementOut
    plan: PlanOut


class BuildsResponse(Wire):
    builds: list[BuildOut]


class HistoryBuildOut(BuildOut):
    """A build in the settlement-wide history, which spans revisions.

    The plan-scoped lists do not need to say which revision a row belongs to;
    this one does, because that is the whole difference between the two.
    """

    revision: int


class HistoryResponse(Wire):
    builds: list[HistoryBuildOut]
    standing: int


# ------------------------------------------------------------------- actions


class MoveCheckResponse(Wire):
    """Both halves of the answer: the placement, or what it hit.

    `plot` is present when it is buildable and `keys` when it is not, which is
    why neither is required. A drag reads whichever it got.
    """

    valid: bool
    message: str
    plot: PlotOut | None = None
    keys: list[str] | None = None


class DrawCheckResponse(Wire):
    valid: bool
    message: str
    #: The route the server found -- not a straight line between the clicks.
    cells: list[list[int]] | None = None


class DrawRoadResponse(Wire):
    plan: PlanOut
    added: list[str]


class SpanOut(Wire):
    model_config = ConfigDict(extra="allow")

    drafted: bool


class UnroutableOut(Wire):
    model_config = ConfigDict(extra="allow")

    from_: str
    to: str


class LayRoadsResponse(Wire):
    plan: PlanOut
    roads: int
    bridges: int
    kept: int
    spans: list[dict[str, Any]]
    unpaved_water: int
    blocked_bridges: list[str]
    unroutable: list[dict[str, Any]]


class WallFactsOut(Wire):
    """What a settlement's wall came to when it was laid (swall1)."""

    material: str
    height: int
    #: Cells of the line that carry wall, and the plots it was cut into.
    cells: int
    pieces: int
    #: The gates a street was led to: ``{"side", "cell": [x, z]}``.
    gates: list[dict[str, Any]]
    notes: list[str]


class LayWallResponse(Wire):
    plan: PlanOut
    wall: WallFactsOut


class ReopenResponse(Wire):
    plan: PlanOut
    #: Plots taken back out of the queue by reopening.
    dequeued: list[str]


class UndoPlanResponse(Wire):
    undone: list[str]
    #: Both null when everything came back out cleanly; set together when the
    #: undo stopped partway and has to say where and why.
    stopped_at: str | None
    reason: str | None


class ResurveyResponse(Wire):
    settlement: SettlementOut
    #: How much of the region the survey could actually see.
    known_fraction: float


class BriefTokensOut(Wire):
    """What one composition call cost. Narrower than `TokensOut` on purpose:
    the composer reports the three counts it has and no cache split."""

    input: int
    output: int
    total: int


class ComposeCompositionOut(Wire):
    """The receipt for a compose call -- not the same shape as the stored
    composition the Program tab reads back, which carries the prompts and the
    program itself."""

    id: str
    model: str
    tokens: BriefTokensOut
    attempts: int
    repaired: bool
    repair_reason: str | None


class ComposeResponse(Wire):
    plan: PlanOut
    composition: ComposeCompositionOut
    #: The model's answer as stored, in the composer's own shape.
    program: dict[str, Any] | None
    #: Not failures: a harbour in a dry region, a relation that could not be
    #: applied. The difference between a surprising map and an explained one.
    notes: list[str]
    unplaced: list[str]


class CancelPlotResponse(Wire):
    plot: PlotOut
    #: Prose, not a flag: "immediately" or "at the next checkpoint". A queued
    #: plot stops now; one already generating stops when it next looks.
    stopped: str


class RetryPlotResponse(Wire):
    plot: PlotOut


class UndoPlotResponse(Wire):
    plot: PlotOut
    restored_blocks: int


class RedoPlotResponse(Wire):
    plot: PlotOut
    build: BuildOut


# ---------------------------------------------------------------------- misc


class HealthResponse(Wire):
    status: str
    service: str
    version: str
    world_api: str
    inference_api: str
    subscribers: int
    #: Who places the blocks ("world" or "agents"), and the materials level a
    #: new plan starts with because of it ("any" or "survival").
    placement: str | None = None
    default_materials: str | None = None


class ArmingResponse(Wire):
    """`blocked_reason` is null exactly when placement would go through."""

    placement_enabled: bool
    armed: bool
    seconds_remaining: int
    max_arm_seconds: int
    blocked_reason: str | None


class TerrainResponse(Wire):
    origin: list[int]
    size: list[int]
    step: int
    height_range: list[int]
    shade: list[list[int]]
    water: list[list[int]]
    known: list[list[int]]
    known_fraction: float


class CompositionOut(Wire):
    """A stored composition, as the Program tab reads it back.

    `attempts`, `repaired` and everything below `program` come out of the
    stored blob, so they are all absent when that blob is gone. The row is the
    ledger and outlives it: what the call cost stays on record even when what
    it said does not.
    """

    id: str
    prompt: str
    model: str
    tokens: BriefTokensOut
    plots: int
    zones: int
    created_at: str | None
    detail: str
    attempts: int | None
    repaired: bool | None
    repair_reason: str | None
    #: The model's own answer, replayed as stored. Its shape is the composer's
    #: contract, not this module's.
    program: dict[str, Any] | None
    system_prompt: str | None
    user_prompt: str | None


class CompositionsResponse(Wire):
    compositions: list[CompositionOut]
    zone_counts: dict[str, int]


PackageKindOut = Literal["foundation", "building", "road", "bridge", "wall", "undo", "acceptance"]
PackageStatusOut = Literal["open", "claimed", "built", "failed", "cancelled"]


class PackageOut(Wire):
    """A work package for agents: a target box and how far its building is.

    `box` is world `[min, max]`, inclusive; the target state of every cell of
    it is the schematic at `/api/packages/{id}/schematic`. `toDo` is how many
    cells differ from the world the planner captured; `placed`, `left`,
    `missing` and `problems` are the agent's last report.
    """

    id: str
    plan_id: str
    plot_id: str
    build_id: str
    plot_key: str
    kind: PackageKindOut
    status: PackageStatusOut
    box: list[list[int]]
    size: list[int]
    schematic_sha256: str
    to_do: int
    agent: str
    placed: int
    left: int
    missing: dict[str, int]
    problems: list[str]
    detail: str
    summary: str
    created_at: str | None
    updated_at: str | None
    claimed_at: str | None
    finished_at: str | None


class PackagesResponse(Wire):
    packages: list[PackageOut]


class PackageResponse(Wire):
    package: PackageOut


class GeometryGroupOut(BaseModel):
    """Snake_case on purpose: this payload is the 3D viewer's own format,
    and its spelling is the viewer's, not the planner's."""

    color_int: int
    transparent: bool
    count: int
    positions: list[int]


class GeometryResponse(BaseModel):
    dimensions: list[int]
    groups: list[GeometryGroupOut]
    rendered_blocks: int
    total_solid_blocks: int
    truncated: bool
    #: The building inside the drawn box, as its two corners in the box's own
    #: cells: what the camera opens on. A stored result is the whole apply box
    #: -- the ground round the plot, and the height cleared for a canopy --
    #: and framing all of that leaves the building a speck near its floor.
    focus: list[list[int]] | None = None


# ------------------------------------------------------------------- towns (ct1)

DistrictStateOut = Literal["sketched", "claimed", "fixed"]


class GateOut(Wire):
    to: str
    side: Literal["north", "east", "south", "west"]
    cell: list[int]


class DistrictProgressOut(Wire):
    plots: int
    applied: int
    failed: int
    #: Every plot applied or given up (ct37), and at least one applied.
    built: bool
    ended: bool
    #: ct37: the plots the planner gave up after their tries, by key.
    given_up: list[str] = []


class DistrictOut(Wire):
    key: str
    title: str
    character: str
    buildings: int
    near: str | None
    side: str | None
    #: How close its buildings stand: the town's, or its own.
    density: DensityOut = "normal"
    state: DistrictStateOut
    #: x, z, width (east), depth (south); None before the layout.
    rect: list[int] | None
    middle: list[int] | None
    gates: list[GateOut]
    manager: str
    manager_seen: str | None
    #: Whether its manager gave a sign within the hold time.
    held: bool
    settlement_id: str | None
    plan_id: str | None
    planning: Literal["", "running", "failed"]
    detail: str
    notes: list[str]
    progress: DistrictProgressOut
    #: Whether an agent fetches the questions about its ground now.
    eyes: bool
    #: ct32: its store's chests (x, y, z), where one was set up for it.
    store: list[list[int]] = []


class TownTokensOut(Wire):
    input: int
    output: int


class WallGateOut(Wire):
    district: str
    side: Literal["north", "east", "south", "west"]
    #: The cell of the wall's line the gate's street ends at: x, z.
    cell: list[int]


class WallOut(Wire):
    """A town's wall (ct19): what the town call decided, and what code made of it."""

    material: str
    #: Blocks from the ground to the wall walk.
    height: int
    #: Whether its line is worked out and its pieces are plots of the districts' plans.
    laid: bool
    #: Cells of line that carry wall.
    cells: int
    gates: list[WallGateOut]
    #: The districts that are not planned yet: the wall is laid when the last of them is.
    waits_for: list[str]
    notes: list[str]


class TownOut(Wire):
    id: str
    name: str
    status: Literal["planning", "planned", "failed"]
    detail: str
    prompt: str
    style: str
    density: DensityOut = "normal"
    main_road: dict[str, Any]
    origin: list[int]
    dimension: str
    source: Literal["agents", "world", "flat"]
    buildings: int | None
    planned: int
    district_plots: int
    blocks: list[str]
    owner: str
    #: ct32: how many builders each site manager is to have beside itself, where the owner named a number.
    builders: int | None = None
    bounds: list[int] | None
    notes: list[str]
    #: None: the town has no wall.
    wall: WallOut | None = None
    model: str
    tokens: TownTokensOut
    created_at: str
    districts: list[DistrictOut]
    built: bool


class TownResponse(Wire):
    town: TownOut


class TownsResponse(Wire):
    towns: list[TownOut]


class DistrictClaimResponse(Wire):
    town: TownOut
    #: None: the town has no district left to build.
    district: DistrictOut | None


class TownMessageOut(Wire):
    seq: int
    from_: str
    to: str
    text: str
    at: str

    model_config = ConfigDict(alias_generator=lambda name: "from" if name == "from_" else to_camel(name), populate_by_name=True)


class TownMessagesResponse(Wire):
    messages: list[TownMessageOut]
    #: The highest number seen: pass it as ``after`` next time.
    last: int


class TownMessageSentResponse(Wire):
    seq: int


class RelayQuestionOut(Wire):
    id: str
    method: Literal["GET", "POST"]
    path: str
    payload: dict[str, Any]


class RelayNextResponse(Wire):
    question: RelayQuestionOut | None


class RelayAnswerResponse(Wire):
    #: False: nobody waits for this answer any more (it came too late).
    taken: bool
