"""The planner's domain: settlements, plans, plots and builds.

Pure data and the rules about how it may change. No SQL, no HTTP, no numpy --
which is what lets the interesting question (is this state transition legal?)
be tested without standing anything up.

The shape is a chain::

    Settlement -> Plan (revisable) -> Plot -> Build

A :class:`Settlement` is a surveyed region of a world. A :class:`Plan` is one
revision of what should be built there. A :class:`Plot` is one building in that
plan, and a :class:`Build` is one attempt at actually generating and placing it.

**A plan is a draft until it is released.** That is the load-bearing idea in
this module, not a workflow nicety: moving a building, rewriting its prompt and
inserting one by hand are all edits to a draft, and they are only safe because
nothing has been generated yet. Once a plan is released the plots start moving
through their own status machine and the geometry stops being editable.

Releasing is not one-way, though. What makes a released plan frozen is the
*world*, not the release: a result is generated for one apply box and has to be
placed into that same box. While nothing has been generated and nothing stands,
there is no such commitment to protect, so :meth:`Plan.reopen` puts the plan
back to draft and everything becomes editable again -- see
:func:`plan_reopen_blockers` for what stops it. Once a building does stand, the
way forward is the old one: revise by creating the next plan, which carries the
built plots along as immovable, rather than mutating a running one.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field, replace
from datetime import datetime, timezone
from enum import StrEnum
from typing import Any, Iterable

from settlement_planner.placement import DEFAULT_CLEARANCE, Placement, PlotRequest, TerrainFit
from settlement_planner.program import EntranceIntent, RoadStyle


def utcnow() -> datetime:
    """Timezone-aware UTC. Naive local time never enters persistence."""
    return datetime.now(timezone.utc)


class PlanStatus(StrEnum):
    DRAFT = "draft"
    RELEASED = "released"
    SUPERSEDED = "superseded"


class PlotKind(StrEnum):
    """What a plot is, which decides how it becomes blocks.

    A building goes through the draft LLM and the voxel model. A road is
    geometry -- its route follows from where the buildings ended up and what
    the ground does between them -- so it is rasterized deterministically and
    only its *style* was ever a decision. A bridge is a building again: where
    it goes is computed from the crossing, but what it looks like is designed
    like a house.

    They are all plots because rule four says roads and bridges must be
    undoable, and undo hangs off a build row, an apply box and an ordering over
    overlapping boxes. Sharing the plot means sharing all three rather than
    writing a second, subtly different copy of each.
    """

    BUILDING = "building"
    ROAD = "road"
    BRIDGE = "bridge"
    #: ct19: a piece of a town's wall (a tower, a stretch). Geometry like a
    #: road: its columns and how high each reaches are the plan's
    #: (``road_cells``, ``road_profile``: one point a column, ``y`` its top),
    #: worked out for the whole town by :mod:`settlement_planner.town_wall`, and
    #: it is raised onto the ground as it stands (:mod:`settlement_planner.walling`).
    #: Its block is the last of its labels.
    WALL = "wall"


#: Plots that are geometry laid onto the ground as the buildings left it: they wait for the
#: buildings of their plan, and are accepted by their own package handed out once more.
LAID_KINDS: frozenset[PlotKind] = frozenset({PlotKind.ROAD, PlotKind.WALL})


class PlotStatus(StrEnum):
    PLANNED = "planned"
    QUEUED = "queued"
    GENERATING = "generating"
    PREVIEW = "preview"
    #: Built by agents (``placement="agents"``): its work packages are out
    #: with them -- the building or road, or its undo. Ends applied (or
    #: undone, for an undo) when the last is built, failed when one fails,
    #: planned when they are called back. A package an agent hands back
    #: unfinished keeps the plot here; so does a restart of the planner, since
    #: the packages are rows and need no worker.
    BUILDING = "building"
    APPLIED = "applied"
    UNDONE = "undone"
    FAILED = "failed"


#: Legal plot transitions. Written out rather than inferred so that adding a
#: state forces a decision about every edge into and out of it.
PLOT_TRANSITIONS: dict[PlotStatus, frozenset[PlotStatus]] = {
    PlotStatus.PLANNED: frozenset({PlotStatus.QUEUED, PlotStatus.FAILED}),
    # Dequeuing back to planned is what "cancel before it started" means.
    PlotStatus.QUEUED: frozenset({PlotStatus.GENERATING, PlotStatus.PLANNED, PlotStatus.FAILED}),
    PlotStatus.GENERATING: frozenset({PlotStatus.PREVIEW, PlotStatus.PLANNED, PlotStatus.FAILED}),
    # A preview can be applied, thrown away, or fail while being placed; built
    # by agents, it goes to them.
    PlotStatus.PREVIEW: frozenset(
        {PlotStatus.APPLIED, PlotStatus.PLANNED, PlotStatus.FAILED, PlotStatus.BUILDING}
    ),
    # With the agents: built (applied), taken down by an undo (undone), a
    # package failed (failed, or applied again when it was an undo that
    # failed), called back (planned, or applied for an undo called back).
    PlotStatus.BUILDING: frozenset(
        {PlotStatus.APPLIED, PlotStatus.UNDONE, PlotStatus.FAILED, PlotStatus.PLANNED}
    ),
    # Undone at once, or its undo handed to the agents.
    PlotStatus.APPLIED: frozenset({PlotStatus.UNDONE, PlotStatus.BUILDING}),
    # After an undo the plot can be rebuilt from scratch or put back.
    PlotStatus.UNDONE: frozenset({PlotStatus.QUEUED, PlotStatus.APPLIED, PlotStatus.PLANNED}),
    # A failure is never terminal: the point of the planner is to retry.
    PlotStatus.FAILED: frozenset({PlotStatus.PLANNED, PlotStatus.QUEUED}),
}

#: Plots that have touched the world. Their geometry is history, not a proposal.
PLACED_STATUSES: frozenset[PlotStatus] = frozenset({PlotStatus.APPLIED, PlotStatus.UNDONE})

#: Plots with work in flight. A plan with any of these cannot be superseded
#: quietly, and the budget counts them as already spent.
ACTIVE_STATUSES: frozenset[PlotStatus] = frozenset(
    {PlotStatus.QUEUED, PlotStatus.GENERATING, PlotStatus.PREVIEW, PlotStatus.BUILDING}
)


class TransitionError(ValueError):
    """An illegal status change, refused before it reaches the database."""


def check_plot_transition(current: PlotStatus, target: PlotStatus) -> None:
    if target not in PLOT_TRANSITIONS.get(current, frozenset()):
        raise TransitionError(f"plot cannot go from {current} to {target}")


class BuildStage(StrEnum):
    """Where one build attempt got to. Finer than the plot status on purpose.

    The plot says what the user sees; this says what the orchestrator did, so a
    failure can name the stage it happened in rather than reporting "failed".
    """

    CAPTURING = "capturing"
    SUBMITTED = "submitted"
    GENERATING = "generating"
    READY = "ready"
    APPLYING = "applying"
    APPLIED = "applied"
    UNDONE = "undone"
    FAILED = "failed"
    CANCELLED = "cancelled"


@dataclass(frozen=True)
class Region:
    """The surveyed rectangle a settlement lives in, in world coordinates."""

    origin: tuple[int, int]
    size: tuple[int, int]

    @property
    def centre(self) -> tuple[int, int]:
        return (
            self.origin[0] + self.size[0] // 2,
            self.origin[1] + self.size[1] // 2,
        )

    def contains(self, world: tuple[int, int]) -> bool:
        return (
            self.origin[0] <= world[0] < self.origin[0] + self.size[0]
            and self.origin[1] <= world[1] < self.origin[1] + self.size[1]
        )


#: ct1: how the note of a plan that is a town's district begins ("district harbour of town
#: town_..."). The orchestrator drafts such plans in turn, not one after the other.
DISTRICT_NOTE = "district "


@dataclass
class Settlement:
    id: str
    name: str
    dimension: str
    region: Region
    created_at: datetime = field(default_factory=utcnow)
    #: Key of the stored terrain survey blob; the heightmap itself is too big
    #: for a row and is never needed by a listing.
    terrain_key: str | None = None
    #: ct1: where this settlement's ground is read. None: the one world API of
    #: the process. A name: the questions are left under it for agents that
    #: stand there to fetch (service/world_relay.py); a town's district has one,
    #: and since eyes1 a settlement whose agent named one when it asked for it.
    world_channel: str | None = None
    #: swall1: the wall round this settlement, when whoever asked for it chose
    #: one: ``{"material": block, "height": blocks from the ground to the wall
    #: walk}`` (:mod:`settlement_planner.service.settlement_wall`). None: it has
    #: none. A town's wall is the town's (``towns.doc``), not its districts'.
    wall: dict[str, Any] | None = None


@dataclass
class Plan:
    """One revision of what to build. Editable only while it is a draft."""

    id: str
    settlement_id: str
    revision: int
    status: PlanStatus = PlanStatus.DRAFT
    parent_id: str | None = None
    note: str = ""
    created_at: datetime = field(default_factory=utcnow)
    released_at: datetime | None = None
    #: Upper bound for the per-plot blend margin. Part of the plan because
    #: changing it changes every request the plan will produce.
    blend_margin: int = 8
    #: Ceiling on what this plan may spend, enforced by the orchestrator.
    token_budget: int | None = None
    #: What paths are made of. Geometry as much as the blend margin is -- the
    #: width decides the box every road plot is generated for -- so it freezes
    #: on release for the same reason, and changing it on a draft means the
    #: roads have to be laid out again.
    road_style: RoadStyle = field(default_factory=RoadStyle)
    #: Which blocks this plan's buildings may be made of: ``any`` or
    #: ``survival`` (no block that takes silk touch, cannot be had, or costs a
    #: boss or a monument). Told to the composer and to every draft, where it
    #: is also enforced. Not geometry: it may change on a released plan, and
    #: then holds for the next composition and every building drafted after.
    materials: str = "any"
    #: ct21: how close this plan's buildings stand (``dense``, ``normal``,
    #: ``loose``; :mod:`settlement_planner.density`): its composition's choice, or
    #: its town's. It decided the clearance of every plot that named none, and
    #: it is what a caller that sets the area for the buildings reckons with.
    density: str = "normal"

    @property
    def editable(self) -> bool:
        return self.status is PlanStatus.DRAFT

    def require_editable(self) -> None:
        if not self.editable:
            raise TransitionError(
                f"plan {self.id} is {self.status}; reopen it or create a new revision to change it"
            )

    def reopen(self) -> None:
        """Put a released plan back to being an editable draft.

        Only from ``released``: a superseded plan already has a successor, and
        reopening it would leave two editable plans over the same ground. The
        caller owns the other half of the question -- whether the *plots* allow
        it -- because that needs the plot rows; :func:`plan_reopen_blockers`
        answers it.
        """
        if self.status is not PlanStatus.RELEASED:
            raise TransitionError(
                f"plan {self.id} is {self.status}; only a released plan can be reopened"
            )
        self.status = PlanStatus.DRAFT
        # Not a historical fact any more: the next release is what froze it.
        self.released_at = None


@dataclass
class ResolvedEntrance:
    """The exact main opening, local to a building footprint.

    ``offset`` runs west-to-east on north/south facades and north-to-south on
    east/west facades. The opening starts one block above ``grade_y``.
    """

    side: str
    offset: int


@dataclass(frozen=True)
class RoadPoint:
    """One persisted centreline point and its constructed walking surface."""

    x: int
    y: int
    z: int
    shape: str = "surface"
    facing: str = ""
    width: int = 1


@dataclass
class Plot:
    """One building: what was asked for, and where it ended up.

    The request half (``prompt``, ``size``, ``anchor``, the solver weights) is
    what the planner or a human wrote. The resolved half (``origin``, ``ground``,
    ``fit``) is what the solver made of it against real terrain, and is absent
    until the plot has been solved.
    """

    id: str
    plan_id: str
    key: str
    prompt: str
    size: tuple[int, int, int]
    #: Local Y of the solid main-floor/entrance layer. The deterministic
    #: foundation plane is aligned to this layer, so lower local Y values are
    #: available for footings or a cellar instead of lifting them above grade.
    grade_y: int = 1
    entrance: EntranceIntent = field(default_factory=EntranceIntent)
    resolved_entrance: ResolvedEntrance | None = None
    #: Whether a road has to reach this building. False takes it out of the
    #: road graph and drops the reachability half of the entrance contract --
    #: the facade is still frozen, because the draft stage keeps an opening
    #: there either way, but nothing has to be able to walk up to it.
    connect: bool = True
    labels: tuple[str, ...] = ()
    anchor: tuple[int, int] | None = None
    clearance: int = DEFAULT_CLEARANCE
    priority: int = 0
    flatness_pull: float = 2.0
    water_pull: float = 24.0
    max_relief: int | None = None
    kind: PlotKind = PlotKind.BUILDING
    #: The district the abstract stage put it in, kept for the map and for the
    #: next revision. Purely descriptive: the anchor already carries the
    #: position, and re-resolving a zone against a re-survey would move a
    #: building for a reason nobody asked for.
    zone: str = ""
    #: World ``(x, z)`` points this plot should stay away from, carried so a
    #: later Solve still honours "downwind of the tannery". Without it the
    #: first press of the Solve button would silently drop the relation, which
    #: is exactly the kind of quiet lie the anchor was designed to avoid.
    avoid: tuple[tuple[int, int], ...] = ()
    #: Set when a human placed this by hand. A later automatic re-solve
    #: reserves pinned plots first and never moves them -- undoing someone's
    #: deliberate drag because the solver preferred a spot two blocks over is
    #: the fastest way to make a planning tool untrustworthy.
    pinned: bool = False

    origin: tuple[int, int, int] | None = None
    ground: int | None = None
    fit: TerrainFit | None = None

    status: PlotStatus = PlotStatus.PLANNED
    status_detail: str = ""
    #: Why the solver could not place it, when it could not.
    rejection: str = ""
    #: For a road: the world ``(x, z)`` path cells it paves, in order.
    #: Stored rather than re-derived, because re-deriving them at build time
    #: would be a second implementation of the router -- one that runs against
    #: a settlement the first one has not seen, and is free to disagree.
    road_cells: tuple[tuple[int, int], ...] = ()
    #: Exact target grades and slope blocks. Kept beside ``road_cells`` so old
    #: plans remain readable while new paving never re-guesses the route.
    road_profile: tuple[RoadPoint, ...] = ()
    #: World ``(origin, size)`` boxes inside this plot that the generation may
    #: not change, handed to `/v1` as keep regions. A bridge uses them for the
    #: ground its deck lands on: the road surface it meets, the doorstep it may
    #: end at, and the head height over both. A brief can ask a model to leave
    #: a walking line open; a keep region is the version of that promise the
    #: pipeline can actually hold to.
    keeps: tuple[tuple[tuple[int, int, int], tuple[int, int, int]], ...] = ()
    #: The plot this one was copied from when a new plan revision was cut.
    #: A plot carried forward as ``applied`` has its builds -- and therefore its
    #: undo snapshot -- filed under the id it was built as, so the lineage has
    #: to be walkable or the undo becomes unreachable one revision later.
    source_plot_id: str | None = None
    updated_at: datetime = field(default_factory=utcnow)

    @property
    def placed(self) -> bool:
        return self.origin is not None

    @property
    def footprint(self) -> tuple[int, int]:
        return (int(self.size[0]), int(self.size[2]))

    @property
    def centre(self) -> tuple[int, int] | None:
        if self.origin is None:
            return None
        return (
            self.origin[0] + int(self.size[0]) // 2,
            self.origin[2] + int(self.size[2]) // 2,
        )

    @property
    def entrance_world(self) -> tuple[int, int, int] | None:
        """Exterior road cell and floor grade for the resolved main entrance."""
        if self.origin is None or self.ground is None or self.resolved_entrance is None:
            return None
        side = self.resolved_entrance.side
        offset = int(self.resolved_entrance.offset)
        if side == "north":
            return (self.origin[0] + offset, int(self.ground), self.origin[2] - 1)
        if side == "east":
            return (
                self.origin[0] + int(self.size[0]),
                int(self.ground),
                self.origin[2] + offset,
            )
        if side == "south":
            return (
                self.origin[0] + offset,
                int(self.ground),
                self.origin[2] + int(self.size[2]),
            )
        if side == "west":
            return (self.origin[0] - 1, int(self.ground), self.origin[2] + offset)
        return None

    def to_request(self) -> PlotRequest:
        """The solver's view of this plot."""
        return PlotRequest(
            key=self.key,
            size=self.size,
            grade_y=self.grade_y,
            anchor=self.anchor,
            clearance=self.clearance,
            flatness_pull=self.flatness_pull,
            water_pull=self.water_pull,
            max_relief=self.max_relief,
            priority=self.priority,
            labels=self.labels,
            avoid=self.avoid,
        )

    def with_placement(self, placement: Placement) -> "Plot":
        return replace(
            self,
            origin=tuple(int(value) for value in placement.origin),
            ground=int(placement.ground),
            fit=placement.fit,
            rejection="",
            updated_at=utcnow(),
        )

    def unplaced(self, reason: str) -> "Plot":
        return replace(
            self,
            origin=None,
            ground=None,
            fit=None,
            rejection=reason,
            updated_at=utcnow(),
        )

    def with_status(self, target: PlotStatus, detail: str = "") -> "Plot":
        check_plot_transition(self.status, target)
        return replace(self, status=target, status_detail=detail, updated_at=utcnow())


#: Plots whose build is past the point of being called off cheaply. A queued
#: plot has not started and can simply be taken out of the queue again; these
#: two have a result being generated for the coordinates the release froze, and
#: moving those coordinates now would place it into a box it was not generated
#: for.
IN_FLIGHT_STATUSES: frozenset[PlotStatus] = frozenset(
    {PlotStatus.GENERATING, PlotStatus.PREVIEW, PlotStatus.BUILDING}
)


def plan_reopen_blockers(plots: Iterable[Plot]) -> dict[str, list[str]]:
    """Plot keys that stop a released plan from going back to draft.

    ``placed`` have touched the world. Their geometry is history rather than a
    proposal, and the build row that holds their undo snapshot was written
    against it -- an undone plot included, because redo puts back the box it
    was applied to and not wherever the plot has since been dragged. A plan
    with any of these is revised, not reopened.

    ``running`` are the builds in flight. Nothing is wrong with them; they just
    have to finish or be cancelled first.

    Queued plots block nothing: reopening dequeues them, which is exactly what
    cancelling one does today.
    """
    plots = list(plots)
    return {
        "placed": [plot.key for plot in plots if plot.status in PLACED_STATUSES],
        "running": [plot.key for plot in plots if plot.status in IN_FLIGHT_STATUSES],
    }


def plan_delete_blockers(plots: Iterable[Plot]) -> dict[str, list[str]]:
    """Plot keys that stop a plan from being deleted outright.

    Deleting a plan takes its plots and their build rows with it, and a build
    row is what points at the snapshot the world is restored from. So a plan
    that put anything in the world cannot be dropped while it is still standing
    -- that would make the building unbuildable-back forever, which is the one
    thing the planner promises never to do.

    This also covers the revisions downstream of it: a plot carried into a new
    revision finds its snapshot through the ancestor row, and the ancestor row
    keeps the ``applied``/``undone`` status that lands it in ``placed`` here.

    ``active`` is the queue and the builds in flight -- cancel first, so nothing
    is writing to rows that are about to disappear.
    """
    plots = list(plots)
    return {
        "placed": [plot.key for plot in plots if plot.status in PLACED_STATUSES],
        "active": [plot.key for plot in plots if plot.status in ACTIVE_STATUSES],
    }


@dataclass
class Build:
    """One attempt at generating and placing a plot.

    Separate from the plot because a plot can be built more than once -- a
    failed generation, an undo followed by a retry with a different prompt --
    and each attempt has its own job, its own cost and its own undo record.
    """

    id: str
    plot_id: str
    plan_id: str
    stage: BuildStage = BuildStage.CAPTURING
    detail: str = ""
    #: The inference service's job id, once submitted.
    job_id: str | None = None
    #: The id the planner sends as both request id and idempotency key.
    request_id: str | None = None
    apply_box: tuple[tuple[int, int, int], tuple[int, int, int]] | None = None
    draft_box: tuple[tuple[int, int, int], tuple[int, int, int]] | None = None
    #: Key of the stored pre-placement snapshot from ``POST /world/apply``.
    #: This is what makes undo survive a restart of both processes.
    snapshot_key: str | None = None
    #: Key of the generated schematic. Kept because the inference service drops
    #: its copy on a TTL and the planner's own 3D preview would go blank a few
    #: minutes after a settlement finished -- exactly when someone starts
    #: looking through it.
    result_key: str | None = None
    placement_id: str | None = None
    model: str = ""
    #: Uncached prompt tokens; the two cache counters below are the rest of the
    #: prompt. Split so a settlement can tell a cheap run from an expensive one
    #: -- the same buildings with a cold cache cost several times as much.
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0
    #: Stable layer order. ``created_at`` is submission order and can no longer
    #: stand in for placement once several drafts finish out of order. A redo
    #: keeps its source layer's value so it remains below later structures.
    applied_at: datetime | None = None
    created_at: datetime = field(default_factory=utcnow)
    updated_at: datetime = field(default_factory=utcnow)

    @property
    def total_tokens(self) -> int:
        return int(self.input_tokens) + int(self.output_tokens)

    @property
    def prompt_tokens(self) -> int:
        return (
            int(self.input_tokens) + int(self.cache_read_tokens) + int(self.cache_write_tokens)
        )


@dataclass
class CompositionRecord:
    """One run of the abstract planning stage, and what it cost.

    A row rather than a counter on the plan, for exactly the reason build
    tokens are rows: :meth:`PlannerStore.plan_token_usage` sums over them, and
    a sum cannot drift the way an incremented number can. The one thing a
    budget must never do is report low.

    The program itself goes to the blob store rather than into this row. It is
    a few kilobytes of JSON that nothing on a listing page needs, and having it
    keeps a strange settlement explainable a week later.
    """

    id: str
    plan_id: str
    prompt: str
    model: str = ""
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0
    plots: int = 0
    zones: int = 0
    #: Blob key of the validated program JSON.
    program_key: str | None = None
    detail: str = ""
    created_at: datetime = field(default_factory=utcnow)

    @property
    def total_tokens(self) -> int:
        return int(self.input_tokens) + int(self.output_tokens)

    @property
    def prompt_tokens(self) -> int:
        return (
            int(self.input_tokens) + int(self.cache_read_tokens) + int(self.cache_write_tokens)
        )


class PackageKind(StrEnum):
    """What a work package builds. Each is a target state for one box.

    A building's apply box is one atomic record in admin mode: the prepared
    ground, the building and its blend. Built by agents it comes as two
    packages, because the ground is known before the draft is: the
    ``foundation`` (the deterministic cleanup and earthwork, the context the
    draft is made for) can be built while the model drafts, and the
    ``building`` is the rest once the draft is merged onto the world as the
    agents left it.
    """

    FOUNDATION = "foundation"
    BUILDING = "building"
    ROAD = "road"
    BRIDGE = "bridge"
    #: ct19: a piece of a town's wall.
    WALL = "wall"
    #: A build taken down again: its target is the world before it, merged
    #: with what was built over it since (the planner's undo, by agents).
    UNDO = "undo"
    #: w17: a finished building checked once more at the settlement's end: the
    #: whole of its box as it was planned, every cell given, so that what was
    #: dug out of it since is set again and what was left standing in it
    #: (a helper block, a stray chest) is taken away. Built, the building is
    #: accepted and nobody changes it any more.
    ACCEPTANCE = "acceptance"


class PackageStatus(StrEnum):
    """Where a work package stands with the agents.

    ``open`` waits for an agent; ``claimed`` is being built by one. An agent
    that stops (night, materials it does not carry) hands the package back:
    it is ``open`` again with its progress kept, and the next agent's diff
    builds only what is left. ``built``, ``failed`` and ``cancelled`` are
    final; a failed package fails its plot, and a retry of the plot makes new
    packages.
    """

    OPEN = "open"
    CLAIMED = "claimed"
    BUILT = "built"
    FAILED = "failed"
    CANCELLED = "cancelled"


#: Packages whose box the world is not yet in its target state for. A capture
#: that overlaps one waits: it would read the world before the agents built it.
OPEN_PACKAGE_STATUSES: frozenset[PackageStatus] = frozenset(
    {PackageStatus.OPEN, PackageStatus.CLAIMED}
)


@dataclass
class WorkPackage:
    """One box of target state for agents to build in survival.

    The planner decided every cell (``schematic_key``, a Sponge schematic of
    exactly ``box``); the agent only replaces the last step of admin mode,
    writing the blocks, by building them. ``to_do`` is how many cells of the
    target differ from the world the planner captured, which is what an agent
    has to place or dig. Progress is the agent's report: what it placed, what
    is left, what it lacks, and what went wrong.
    """

    id: str
    plan_id: str
    plot_id: str
    build_id: str
    plot_key: str
    kind: PackageKind
    box: tuple[tuple[int, int, int], tuple[int, int, int]]
    schematic_key: str
    schematic_sha256: str
    to_do: int = 0
    status: PackageStatus = PackageStatus.OPEN
    agent: str = ""
    placed: int = 0
    left: int = 0
    missing: dict[str, int] = field(default_factory=dict)
    problems: tuple[str, ...] = ()
    detail: str = ""
    created_at: datetime = field(default_factory=utcnow)
    updated_at: datetime = field(default_factory=utcnow)
    claimed_at: datetime | None = None
    finished_at: datetime | None = None

    @property
    def size(self) -> tuple[int, int, int]:
        low, high = self.box
        return tuple(high[axis] - low[axis] + 1 for axis in range(3))  # type: ignore[return-value]

    def describe(self) -> str:
        """One line for a plot's status detail."""
        who = f" by {self.agent}" if self.agent else ""
        if self.status is PackageStatus.BUILT:
            return f"{self.kind} built{who}"
        if self.status is PackageStatus.CLAIMED:
            missing = (
                ", missing " + ", ".join(f"{item} {n}" for item, n in sorted(self.missing.items()))
                if self.missing
                else ""
            )
            return f"{self.kind} being built{who}: {self.placed} placed, {self.left} left{missing}"
        if self.status is PackageStatus.OPEN and (self.placed or self.missing):
            missing = (
                ", missing " + ", ".join(f"{item} {n}" for item, n in sorted(self.missing.items()))
                if self.missing
                else ""
            )
            return f"{self.kind} waiting for an agent: {self.left} of {self.to_do} left{missing}"
        if self.status is PackageStatus.OPEN:
            return f"{self.kind} waiting for an agent ({self.to_do} cells to do)"
        return f"{self.kind} {self.status}{who}" + (f": {self.detail}" if self.detail else "")


def encode_json(value) -> str:
    return json.dumps(value, separators=(",", ":"), sort_keys=True)


def decode_json(raw: str | None, default):
    if raw is None or raw == "":
        return default
    return json.loads(raw)


__all__ = [
    "ACTIVE_STATUSES",
    "IN_FLIGHT_STATUSES",
    "LAID_KINDS",
    "OPEN_PACKAGE_STATUSES",
    "PLACED_STATUSES",
    "PLOT_TRANSITIONS",
    "Build",
    "BuildStage",
    "CompositionRecord",
    "PackageKind",
    "PackageStatus",
    "Plan",
    "PlanStatus",
    "Plot",
    "PlotKind",
    "PlotStatus",
    "ResolvedEntrance",
    "RoadPoint",
    "Region",
    "Settlement",
    "TransitionError",
    "WorkPackage",
    "check_plot_transition",
    "decode_json",
    "encode_json",
    "plan_delete_blockers",
    "plan_reopen_blockers",
    "utcnow",
]
