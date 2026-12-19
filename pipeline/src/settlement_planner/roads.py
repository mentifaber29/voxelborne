"""Paths between buildings: where they run, and what they are made of.

A road is geometry. Where it goes follows from where the buildings ended up and
what the ground does in between, and none of that is something to invent -- so
this module routes and paves it deterministically, with no model anywhere in
the loop. The one thing a model *does* decide is the
:class:`~settlement_planner.program.RoadStyle`: surface material, kerb, width,
lamps and their spacing. Taste is a decision; a contour is not.

Three stages, all here:

1. **Route.** A* over the heightmap between two plots, around every footprint,
   paying for climb rather than distance -- which is what makes a path follow a
   contour instead of going straight over a hill. Cells another route already
   claimed are nearly free, so a network merges into shared streets rather than
   laying parallel tracks side by side.
2. **Spans.** Where the route dips under its own banks -- a river, a ravine --
   it cannot be paved on the ground. Those runs come out as :class:`Span`
   objects with a deck height, which is exactly the geometry a bridge needs.
   This module never paves them.
3. **Pave.** Onto a *decoded capture of the real world*, not onto the survey.
   The survey is hours old by the time a settlement is built and the town has
   changed the ground since; routing can afford to be approximate, but the
   block a road surface replaces cannot be.
"""
from __future__ import annotations

import heapq
import math
from dataclasses import dataclass, field, replace

import numpy as np

from settlement_planner.program import AUTO, RoadStyle
from settlement_planner.site import Terrain

#: Cost of one block of climb, in units of one block walked. Four means a path
#: will happily walk four blocks further to avoid rising by one, which is what
#: makes it hug a contour. Roads in hilly country are long for this reason.
SLOPE_COST = 4.0

#: Roads may bend, but a mountain staircase must not change facing on every
#: riser merely because several equal-cost A* states exist. The small base
#: cost smooths ordinary paths; the extra cost on a vertical transition makes
#: the search form straight flights and put direction changes on landings.
TURN_COST = 1.0
SLOPE_TURN_COST = 3.0

#: Crossing water is expensive but not forbidden: sometimes the far bank is the
#: only way, and then the crossing becomes a bridge rather than a refusal.
WATER_COST = 40.0

#: How much of the *terrain* cost an already-claimed cell still charges. It
#: discounts climb and water, never the walking itself -- which is both the
#: honest reading (an existing road has levelled the ground, not shortened it)
#: and what keeps the A* heuristic admissible. Discounting the step too would
#: put a per-block cost below straight-line distance, and then the first time a
#: target is popped its path is no longer guaranteed to be the cheapest one.
REUSE_FACTOR = 0.3

#: What it costs to stand in a column of a road laid before at another height
#: than that road holds there, and to step up or down onto such a road from
#: ground beside it. Three blocks of climb: a road goes a good way round before
#: it meets another one a block above it.
#:
#: The town run of 2026-12-01 (the agent repository's round ct7): a district's
#: main street shared five cells of a lane, each at its own height -- the main
#: street on stairs from 68 down to 64, the lane level at 67 and 66 -- because a
#: claimed cell was cheap ground and nothing more. The lane's own slab then
#: stood in the main street's headroom, the paver refused it as somebody's
#: block, and two districts were left without the street between them. It is a
#: cost and not a rule, so a road that can only arrive at another height is
#: still found; the paver then leaves those columns to the road laid first.
LEVEL_CLASH_COST = 12.0

#: A road may locally shave or raise natural ground, but it is not a quarry or
#: an embankment generator. These are hard routing constraints, not costs.
MAX_CUT = 2
MAX_FILL = 2

#: A dip deeper than this under its own banks is a ravine rather than a slope.
GORGE_DEPTH = 5

#: States one route search may expand before it gives the edge up, per cell of
#: the region, and the floor under that for a small one.
#:
#: A* terminates on its own, but "on its own" is not a schedule. An edge with
#: no legal road between its ends has to exhaust the reachable state space
#: before it can say so, and that space is not one state per cell: a wet column
#: or a gorge may be crossed at the incoming grade plus or minus one, so a deck
#: drifts, and every height it drifts through is another layer. On a real
#: 128x128 fishing village -- sixty per cent water -- one unreachable cottage
#: had not finished after three hundred thousand states while the four routable
#: edges beside it needed under a thousand each. The whole network is one
#: request, so the settlement got no roads at all, and because the search is
#: pure Python holding the GIL the planner stopped answering anything else
#: either.
#:
#: The budget is deterministic rather than a wall-clock deadline: the same plan
#: on the same terrain must give the same roads on a slow machine and a fast
#: one. Fifty per cell is a little over the worst legitimate route measured
#: here -- a dry ravine crossing on 64x64 expands about thirty-six states per
#: cell before it succeeds -- so a road that can be built still is, and only an
#: edge that cannot be routed spends the whole allowance. Running out is
#: reported as an unroutable edge, which is what it is.
EXPANSIONS_PER_CELL = 50
MIN_ROUTE_EXPANSIONS = 200_000

#: The shortest crossing worth a generated structure.
#:
#: Below it a crossing is a plank over a ditch, and asking a model to design
#: one buys nothing: it costs tokens, it takes a whole apply box next to
#: whatever stands at the bank, and what comes back is a deck. Short spans are
#: therefore carried by the road itself -- :func:`segment_route` keeps their
#: cells in the paved profile with ``shape="deck"`` and the paver lays the
#: boards. Only a real crossing becomes a plot.
MIN_BRIDGE_SPAN = 6

#: Air kept clear above the road surface. Three is head height plus one, which
#: is what stops a road from being a tunnel under overhanging leaves.
HEADROOM = 3

#: Blocks cut below the surface when levelling. One is enough to seat the
#: surface course; more would dig a trench across a hillside.
_BED_DEPTH = 1

#: Ground the box needs beyond the paved band, in cells.
#:
#: The band is only the part a road is *made* of. Its kerb sits one cell
#: outside it and a lamp stands up to two, so a box sized to the band alone
#: puts both outside itself -- ``Canvas.ground_at`` then reports them as not
#: there and the paving skips them, silently dropping the one part of a road
#: the model was allowed to choose. Measured on a real run before this existed:
#: three roads, 70 skipped columns between them, not one block of the
#: cobblestone kerb or a single lantern in the ground.
#:
#: Two is exact rather than generous. With ``half = width // 2`` the band spans
#: ``[-half, width-half-1]`` around the path and a lamp sits at ``half + 1``:
#: one cell past the band on the near side, two on the far side of an even
#: width. The kerb needs one. Two covers both for every width.
_BOX_MARGIN = 2

#: Extra height at both ends of a road plot's box. The box is sized from the
#: *survey*, and by the time the road is paved the settlement has been built:
#: ground the survey saw at 66 may be a terrace at 68. The paving clamps
#: everything it writes to the box, so slack is the difference between a road
#: that follows the new ground and one that stops at the old ground's ceiling.
_Y_SLACK = 3

#: Largest footprint one road apply box may span. A road plot is a normal plot
#: with a normal rectangular apply box, so the physical box is the actual
#: limit. An older, independent 24-centreline-cell cap split even compact roads
#: whose complete box fitted comfortably; the resulting overlapping boxes
#: could then restore each other's captured grass. Route cells are unique, so
#: the bounded footprint already bounds their number without a second limit.
MAX_SEGMENT_SPAN = 40


@dataclass(frozen=True)
class Span:
    """A stretch of route that cannot be paved on the ground.

    Water or a ravine. ``decks`` is the walking height of every cell of it and
    ``deck`` the lowest of those, which is where the box starts.

    The deck is a *profile* rather than one level because the router already
    produced one. ``_candidate_grades`` lets a wet or gorge cell take the
    incoming grade plus or minus one, so the grades across a crossing are
    already a legal walking ramp between the two banks -- and flattening them
    to a single minimum, which is what this used to do, threw that away and
    left a step at whichever bank was higher. A jetty climbing to a doorstep
    and a bridge between banks at different heights are the same thing seen
    twice, and both come out of the grades the search already committed to.
    """

    kind: str
    cells: tuple[tuple[int, int], ...]
    #: The last paveable cell before and the first after, in route order.
    abutments: tuple[tuple[int, int], tuple[int, int]]
    deck: int
    depth: int
    #: One walking height per cell of ``cells``, in route order. Empty only for
    #: spans built by older callers that had no profile to give.
    decks: tuple[int, ...] = ()
    #: False once :func:`plan_crossings` has failed to cut this crossing an
    #: apply box clear of every building. Nothing else may set it: whether a
    #: crossing *deserves* a structure is its length, and this is the separate
    #: question of whether one can be put there at all.
    bridgeable: bool = True

    @property
    def length(self) -> int:
        return len(self.cells)

    @property
    def rise(self) -> int:
        """How much the deck climbs from its low end to its high end."""
        return (max(self.decks) - min(self.decks)) if self.decks else 0

    @property
    def drafted(self) -> bool:
        """Whether this crossing gets its own generated structure.

        The other half of the answer is in :func:`segment_route`: what is not
        drafted here stays in the paved profile, so the two must agree or a
        crossing is either built twice or not at all.

        Two ways to be false. Short enough that a designed bridge buys nothing
        over a plank -- and long enough to deserve one but with nowhere to put
        its box, which :func:`plan_crossings` decides and records in
        ``bridgeable``. Both end the same way: the road decks the crossing
        itself, for no tokens, rather than stopping at the water.
        """
        return self.bridgeable and self.length >= MIN_BRIDGE_SPAN


@dataclass(frozen=True)
class Route:
    """One spanning-tree edge, resolved to ground."""

    a: str
    b: str
    cells: tuple[tuple[int, int], ...]
    #: Constructed surface-block Y for every centreline cell.
    grades: tuple[int, ...] = ()
    spans: tuple[Span, ...] = ()

    @property
    def paveable(self) -> tuple[tuple[int, int], ...]:
        """Route cells the paver lays, which now includes short crossings.

        A span under :data:`MIN_BRIDGE_SPAN` is decked by the paver rather
        than drafted, so it is no longer a hole in the road: only the cells a
        bridge plot will occupy are taken out here.
        """
        crossing = {
            cell for span in self.spans if span.drafted for cell in span.cells
        }
        return tuple(cell for cell in self.cells if cell not in crossing)


@dataclass
class RoadPlan:
    """Every route of a settlement, plus what could not be reached."""

    routes: list[Route] = field(default_factory=list)
    unroutable: list[tuple[str, str, str]] = field(default_factory=list)

    @property
    def spans(self) -> list[Span]:
        return [span for route in self.routes for span in route.spans]

    def wet_gaps(self, terrain: Terrain) -> list[tuple[int, int]]:
        """Route cells that are water but did not form a span.

        A dip only counts as a crossing when there is a bank on both sides of
        it -- a building's doorstep included, which is what carries the jetty
        out to a house in the water. What is left is water with a bank on one
        side only: nothing could hold up a deck there, so the paving still
        skips it. A road with an unexplained gap in it is worse than one with
        an explained gap, so these are counted rather than quietly dropped.
        """
        spanned = {cell for route in self.routes for span in route.spans for cell in span.cells}
        return [
            terrain.to_world(cell)
            for route in self.routes
            for cell in route.cells
            if cell not in spanned and bool(terrain.water[cell])
        ]


# --------------------------------------------------------------------- routing


def plan_roads(
    terrain: Terrain,
    centres: dict[str, tuple[int, int]],
    footprints: dict[str, tuple[tuple[int, int], tuple[int, int]]],
    edges: list[tuple[str, str]],
    *,
    portals: dict[str, tuple[int, int, int]] | None = None,
    width: int = 1,
    levels: dict[tuple[int, int], int] | None = None,
) -> RoadPlan:
    """Route every edge of the road graph, sharing ground where it can.

    ``footprints`` maps a plot key to its world minimum corner and its ``(x, z)``
    size. Every footprint is impassable -- a road goes *around* a building --
    but the clearance around one is not, because free ground beside a building
    is exactly where a road is supposed to run.

    Routes are laid in the given order and each one sees the cells the previous
    ones claimed as nearly free, so the network grows a spine instead of a
    bundle of parallel tracks. That makes the result depend on edge order, and
    the order is the spanning tree's own, which is derived from the placements
    -- so it is still reproducible from the plan alone.

    ``levels`` are the heights of roads that already lie (grid column -> the
    surface's Y, :func:`road_levels`). Every route laid here adds its own, the
    first to hold a column keeps it, and a later route that comes through one
    comes at that height (:data:`LEVEL_CLASH_COST`).
    """
    levels = dict(levels or {})
    blocked = _blocked_mask(terrain, footprints, width=max(1, int(width)))
    _open_portal_tapers(
        terrain,
        blocked,
        footprints,
        portals or {},
        width=max(1, int(width)),
    )
    claimed: set[tuple[int, int]] = set()
    plan = RoadPlan()

    for first, second in edges:
        if first not in footprints or second not in footprints:
            plan.unroutable.append((first, second, "one end has no position"))
            continue
        sources = _portal_or_apron(terrain, first, footprints[first], blocked, portals)
        targets = _portal_or_apron(terrain, second, footprints[second], blocked, portals)
        if not sources or not targets:
            plan.unroutable.append((first, second, "no free ground beside the building"))
            continue
        try:
            found = _search(
                terrain, blocked, sources, targets, claimed,
                width=max(1, int(width)), levels=levels,
            )
        except RouteBudgetExceeded:
            # The rest of the network is still worth laying. One edge nobody
            # can route is a gap somebody has to decide about; it is not a
            # reason to leave the other four roads unbuilt.
            plan.unroutable.append(
                (first, second, "no road found within the search budget")
            )
            continue
        if found is None:
            plan.unroutable.append((first, second, "no way through the surveyed ground"))
            continue
        cells, grades = found
        issue = _route_walkability_issue(cells, grades)
        if issue is not None:
            # Search constraints are supposed to make this unreachable. Keep
            # the check at the boundary anyway: an absent road is recoverable;
            # persisting a profile that contains a two-block jump is not.
            plan.unroutable.append((first, second, issue))
            continue
        route = Route(
            a=first,
            b=second,
            cells=tuple(cells),
            grades=tuple(grades),
            # Both ends of a route are a building's doorstep, so a
            # crossing may abut them.
            spans=detect_spans(terrain, cells, grades, ends_on_buildings=True),
        )
        plan.routes.append(route)
        claimed.update(cells)
        widths = [_taper_width(width, index, len(cells)) for index in range(len(cells))]
        for column, level in road_levels(cells, grades, widths).items():
            levels.setdefault(column, level)
    return plan


def _cost_to_goal(
    terrain: Terrain,
    blocked: np.ndarray,
    goal_cells: set[tuple[int, int]],
    claimed: set[tuple[int, int]],
) -> np.ndarray:
    """Cheapest cost from every cell to the goal, with the road relaxed away.

    One backward Dijkstra over the cells alone: it keeps the step length and
    the water toll and drops grade, heading, turn cost and earthwork. Dropping
    only non-negative costs is what makes it a lower bound on the real search
    and therefore an admissible heuristic; keeping the water toll is what makes
    it worth computing, because that toll is the whole reason the plain
    distance heuristic falls apart.

    Unreachable cells come back as infinity, which prunes them outright -- the
    relaxation has strictly fewer constraints than the search, so anything it
    cannot reach the search cannot reach either.

    Costs one pass over the region (a few thousand cells), against the hundreds
    of thousands of full states it saves.
    """
    shape = terrain.shape
    water = terrain.water
    cost = np.full(shape, math.inf, dtype=np.float64)
    queue: list[tuple[float, tuple[int, int]]] = []
    for cell in goal_cells:
        if 0 <= cell[0] < shape[0] and 0 <= cell[1] < shape[1]:
            cost[cell] = 0.0
            heapq.heappush(queue, (0.0, cell))

    while queue:
        spent, cell = heapq.heappop(queue)
        if spent > cost[cell] + 1e-9:
            continue
        # Read backwards: stepping forward from the neighbour into this cell is
        # what pays this cell's toll, so the toll belongs to `cell`.
        toll = WATER_COST if bool(water[cell]) else 0.0
        if toll and cell in claimed:
            # Sharing an existing road discounts its terrain cost, and a
            # heuristic that ignored the discount could overestimate.
            toll *= REUSE_FACTOR
        for dx, dz, step in _NEIGHBOURS:
            neighbour = (cell[0] + dx, cell[1] + dz)
            if not (0 <= neighbour[0] < shape[0] and 0 <= neighbour[1] < shape[1]):
                continue
            # A blocked cell is impassable unless it is a goal, exactly as in
            # the search itself.
            if blocked[neighbour] and neighbour not in goal_cells:
                continue
            total = spent + step + toll
            if total < cost[neighbour] - 1e-9:
                cost[neighbour] = total
                heapq.heappush(queue, (total, neighbour))
    return cost


def _blocked_mask(
    terrain: Terrain,
    footprints: dict[str, tuple[tuple[int, int], tuple[int, int]]],
    *,
    width: int = 1,
) -> np.ndarray:
    """Where a road centre may not go, including its full paved width."""
    blocked = ~terrain.road_editable
    stamp = _stamp(width)
    min_dx = min(dx for dx, _ in stamp)
    max_dx = max(dx for dx, _ in stamp)
    min_dz = min(dz for _, dz in stamp)
    max_dz = max(dz for _, dz in stamp)
    for (world_x, world_z), (size_x, size_z) in footprints.values():
        low_x, low_z = terrain.to_grid((world_x, world_z))
        blocked[
            max(0, low_x - max_dx): min(terrain.shape[0], low_x + int(size_x) - min_dx),
            max(0, low_z - max_dz): min(terrain.shape[1], low_z + int(size_z) - min_dz),
        ] = True
    return blocked


def _open_portal_tapers(
    terrain: Terrain,
    blocked: np.ndarray,
    footprints: dict[str, tuple[tuple[int, int], tuple[int, int]]],
    portals: dict[str, tuple[int, int, int]],
    *,
    width: int,
) -> None:
    """Admit the short, narrow throat between a door and a wide road.

    ``_blocked_mask`` reserves enough room for the road's *full* width around
    every building.  An exact entrance is necessarily inside that reservation:
    it starts one block outside the wall and only reaches full width a few
    blocks later.  Open just that outward centre line.  Segmenting applies the
    same 1, 3, ... taper to the actual paved band, so no part of the road is
    allowed back into a footprint.
    """
    reach = max(max(abs(dx), abs(dz)) for dx, dz in _stamp(width))
    for key, (world_x, _grade, world_z) in portals.items():
        footprint = footprints.get(key)
        if footprint is None:
            continue
        low_world, size = footprint
        low = terrain.to_grid(low_world)
        portal = terrain.to_grid((world_x, world_z))
        direction = _portal_direction(portal, low, size)
        if direction is None:
            continue
        for distance in range(reach + 1):
            cell = (
                portal[0] + direction[0] * distance,
                portal[1] + direction[1] * distance,
            )
            if not (0 <= cell[0] < terrain.shape[0] and 0 <= cell[1] < terrain.shape[1]):
                break
            if not bool(terrain.road_editable[cell]) or _inside_any_footprint(
                cell, terrain, footprints
            ):
                break
            blocked[cell] = False


def _portal_direction(
    portal: tuple[int, int],
    low: tuple[int, int],
    size: tuple[int, int],
) -> tuple[int, int] | None:
    if portal[1] == low[1] - 1 and low[0] <= portal[0] < low[0] + int(size[0]):
        return (0, -1)
    if portal[0] == low[0] + int(size[0]) and low[1] <= portal[1] < low[1] + int(size[1]):
        return (1, 0)
    if portal[1] == low[1] + int(size[1]) and low[0] <= portal[0] < low[0] + int(size[0]):
        return (0, 1)
    if portal[0] == low[0] - 1 and low[1] <= portal[1] < low[1] + int(size[1]):
        return (-1, 0)
    return None


def _inside_any_footprint(
    cell: tuple[int, int],
    terrain: Terrain,
    footprints: dict[str, tuple[tuple[int, int], tuple[int, int]]],
) -> bool:
    for low_world, size in footprints.values():
        low = terrain.to_grid(low_world)
        if (
            low[0] <= cell[0] < low[0] + int(size[0])
            and low[1] <= cell[1] < low[1] + int(size[1])
        ):
            return True
    return False


def _portal_or_apron(
    terrain: Terrain,
    key: str,
    footprint: tuple[tuple[int, int], tuple[int, int]],
    blocked: np.ndarray,
    portals: dict[str, tuple[int, int, int]] | None,
) -> list[tuple[int, int, int]]:
    if portals and key in portals:
        world_x, grade, world_z = portals[key]
        cell = terrain.to_grid((world_x, world_z))
        if 0 <= cell[0] < terrain.shape[0] and 0 <= cell[1] < terrain.shape[1]:
            return [(cell[0], cell[1], int(grade))]
        return []
    return [(x, z, int(terrain.surface[x, z])) for x, z in _apron(terrain, footprint, blocked)]


def _apron(
    terrain: Terrain,
    footprint: tuple[tuple[int, int], tuple[int, int]],
    blocked: np.ndarray,
) -> list[tuple[int, int]]:
    """The ring of free cells touching a building: where a road may meet it.

    A road ends at the wall, not at the middle of the building, so both the
    start and the finish of a search are sets rather than points.
    """
    (world_x, world_z), (size_x, size_z) = footprint
    low_x, low_z = terrain.to_grid((world_x, world_z))
    ring: list[tuple[int, int]] = []
    for x in range(low_x - 1, low_x + int(size_x) + 1):
        for z in range(low_z - 1, low_z + int(size_z) + 1):
            inside = low_x <= x < low_x + int(size_x) and low_z <= z < low_z + int(size_z)
            if inside or not (0 <= x < terrain.shape[0] and 0 <= z < terrain.shape[1]):
                continue
            if not blocked[x, z]:
                ring.append((x, z))
    return ring


_NEIGHBOURS = tuple(
    (dx, dz, math.hypot(dx, dz))
    for dx in (-1, 0, 1)
    for dz in (-1, 0, 1)
    if (dx, dz) != (0, 0)
)


class RouteBudgetExceeded(Exception):
    """The search spent its whole expansion budget without reaching a goal."""


def _search(
    terrain: Terrain,
    blocked: np.ndarray,
    sources: list[tuple[int, int, int]],
    targets: list[tuple[int, int, int]],
    claimed: set[tuple[int, int]],
    *,
    width: int = 1,
    levels: dict[tuple[int, int], int] | None = None,
) -> tuple[list[tuple[int, int]], list[int]] | None:
    """A* from any source cell to any target cell.

    The heuristic is the larger of two lower bounds, so it never overestimates
    and the first time a target is popped, its path is optimal: straight-line
    distance to the nearest target plus its grade change, and the cost of the
    same problem with everything but the ground relaxed away
    (:func:`_cost_to_goal`).

    The second one exists because the first is blind to water, and water is the
    one thing on the map that costs forty times a step. With a lake between the
    two buildings, every dry state anywhere on the map looks cheaper than
    getting wet, so the search popped essentially the entire state space before
    it would consider the crossing -- measured at 414k expansions and 86
    seconds for one road over a thirty-block channel. The relaxed cost knows
    the toll is unavoidable and the search goes more or less straight at it.

    ``levels`` are the columns of roads laid before and the height each holds
    there. Such a column may be taken at that height whatever the survey says
    of its ground -- the road is the ground there -- and any other height in
    it, or a step between it and ground beside the road, pays
    :data:`LEVEL_CLASH_COST`. Costs are only added, so both lower bounds hold.
    """
    levels = levels or {}
    goals = set(targets)
    source_cells = {(x, z) for x, z, _ in sources}
    goal_cells = {(x, z) for x, z, _ in targets}
    # An endpoint's grade is a fact, not a proposal. A doorstep sits on the
    # foundation its building laid, and the survey -- taken before the building
    # went up -- still reports the ground that used to be there.
    # `_candidate_grades` and `_grade_fits` both derive what a road may stand on
    # from that survey, so a door three blocks above it is a state neither of
    # them will ever produce.
    #
    # Sources never noticed, because they are seeded into the queue directly.
    # Goals did: the search was handed a goal it could not construct, and spent
    # its entire budget proving so. Which end of an edge that is depends only on
    # the order the spanning tree happens to name the two buildings in, so the
    # same pair of houses was routable one way and impossible the other.
    endpoints = set(sources) | set(targets)
    declared: dict[tuple[int, int], set[int]] = {}
    for end_x, end_z, end_grade in endpoints:
        declared.setdefault((end_x, end_z), set()).add(int(end_grade))
    height = terrain.surface.astype(np.int64)
    water = terrain.water
    shape = terrain.shape
    target_array = np.asarray(targets, dtype=np.float64)
    floor = _cost_to_goal(terrain, blocked, goal_cells, claimed)

    def heuristic(state: tuple[int, ...]) -> float:
        straight = float(
            np.min(
                np.hypot(target_array[:, 0] - state[0], target_array[:, 1] - state[1])
                + SLOPE_COST * np.abs(target_array[:, 2] - state[2])
            )
        )
        # Both are lower bounds, so the larger of them is one too -- and the
        # larger one is the one that prunes.
        return max(straight, float(floor[state[0], state[1]]))

    # Heading is part of the state because the cost of the next turn depends
    # on it. Without it A* is free to alternate east/west while descending in
    # place: short in 3D state space, but a pile of crossed stairs in Minecraft.
    best: dict[tuple[int, int, int, int, int, int], float] = {}
    came: dict[
        tuple[int, int, int, int, int, int], tuple[int, int, int, int, int, int]
    ] = {}
    queue: list[tuple[float, float, tuple[int, int, int, int, int, int]]] = []
    for x, z, grade in sources:
        state = (x, z, grade, 0, 0, 0)
        best[state] = 0.0
        # Ties broken on the cost so far, then on the cell itself further down,
        # so an equal-length alternative never depends on heap insertion order.
        heapq.heappush(queue, (heuristic(state), 0.0, state))

    budget = max(MIN_ROUTE_EXPANSIONS, EXPANSIONS_PER_CELL * shape[0] * shape[1])
    expansions = 0
    while queue:
        _, spent, state = heapq.heappop(queue)
        if spent > best.get(state, math.inf):
            continue
        expansions += 1
        if expansions > budget:
            raise RouteBudgetExceeded(f"gave up after {budget} states")
        if (state[0], state[1], state[2]) in goals:
            states = _unwind(came, state)
            cells = [(item[0], item[1]) for item in states]
            grades = [item[2] for item in states]
            if _route_walkability_issue(cells, grades) is None:
                return cells, grades
            # This goal state was reached through a projected loop. Other
            # headings/grades at the goal may still carry a clean path, so do
            # not turn one invalid cheapest candidate into a false rejection.
            continue
        cell = (state[0], state[1])
        grade = state[2]
        previous_direction = (state[3], state[4])
        previous_climb = bool(state[5])
        for dx, dz, step in _NEIGHBOURS:
            if previous_direction != (0, 0) and (dx, dz) == (
                -previous_direction[0],
                -previous_direction[1],
            ):
                # Returning immediately to the same horizontal column at a
                # different grade creates two mutually exclusive road blocks
                # at one X/Z position. Apart from looking like crossed stairs,
                # such a route cannot be paved unambiguously. Real mountain
                # switchbacks turn across a landing; they never reverse in a
                # single block.
                continue
            nx, nz = cell[0] + dx, cell[1] + dz
            if not (0 <= nx < shape[0] and 0 <= nz < shape[1]):
                continue
            if blocked[nx, nz] and (nx, nz) not in goal_cells:
                continue
            if dx and dz:
                # No cutting a diagonal between two blocked cells: a road that
                # squeezes through a corner is not one you can walk.
                if blocked[cell[0] + dx, cell[1]] and blocked[cell[0], cell[1] + dz]:
                    continue
            natural = _candidate_grades(terrain, (nx, nz), grade)
            given = declared.get((nx, nz))
            held = levels.get((nx, nz))
            options = set(natural) if given is None else set(natural) | given
            if held is not None:
                options.add(held)
            for next_grade in sorted(options):
                climb = abs(next_grade - grade)
                if climb > 1 or (dx and dz and climb):
                    continue
                if (
                    previous_direction != (0, 0)
                    and (dx, dz) != previous_direction
                    and (climb or previous_climb)
                ):
                    # A stair needs a straight approach and a straight exit.
                    # Curves remain legal after one level landing block, but a
                    # turn on the riser itself produces sideways/crossed stairs
                    # whose collision shape cannot be walked continuously.
                    continue
                cell_width = min(
                    _portal_taper_width((nx, nz), source_cells, width),
                    _portal_taper_width((nx, nz), goal_cells, width),
                )
                # A declared endpoint is exempt from the fit for the same
                # reason it is exempt from the grade table: the doorstep is
                # already there, built on ground the road did not lay and does
                # not get a veto over.
                # So is a column of a road laid before, at that road's height:
                # what the survey holds there is the ground the road replaced.
                laid = held is not None and next_grade == held
                if (
                    (nx, nz, next_grade) not in endpoints
                    and not laid
                    and not _grade_fits(terrain, (nx, nz), next_grade, cell_width)
                ):
                    continue
                terrain_gap = next_grade - int(height[nx, nz])
                bridged = bool(water[nx, nz]) or terrain_gap >= GORGE_DEPTH
                earthwork = 0 if bridged else abs(terrain_gap)
                terrain_cost = (
                    SLOPE_COST * climb
                    + 3.0 * earthwork
                    + (WATER_COST if bridged else 0.0)
                )
                if (nx, nz) in claimed:
                    terrain_cost *= REUSE_FACTOR
                if (
                    held is not None
                    and not laid
                    and (nx, nz, next_grade) not in endpoints
                ):
                    # Another height in a column a road already holds: two
                    # surfaces for one column, of which only one is built.
                    terrain_cost += LEVEL_CLASH_COST
                elif climb and (held is None) != (cell not in levels):
                    # A step between a laid road and the ground beside it. Its
                    # slab would belong in the higher of the two columns, and
                    # where that one is the other road's there is none: the
                    # road does its climbing on its own ground and comes in
                    # level.
                    terrain_cost += LEVEL_CLASH_COST
                # Sharing an already-built road discounts its earthwork, not
                # the geometry of entering it. Otherwise a network junction
                # makes jagged turns cheap again precisely where routes merge.
                terrain_cost += _turn_cost(
                    previous_direction,
                    (dx, dz),
                    climbing=bool(climb),
                )
                total = spent + step + terrain_cost
                next_state = (nx, nz, next_grade, dx, dz, int(bool(climb)))
                if total < best.get(next_state, math.inf) - 1e-9:
                    best[next_state] = total
                    came[next_state] = state
                    heapq.heappush(
                        queue,
                        (total + heuristic(next_state), total, next_state),
                    )
    return None


_DIRECTION_ORDER = (
    (-1, 0),
    (-1, 1),
    (0, 1),
    (1, 1),
    (1, 0),
    (1, -1),
    (0, -1),
    (-1, -1),
)
_DIRECTION_INDEX = {direction: index for index, direction in enumerate(_DIRECTION_ORDER)}


def _turn_cost(
    previous: tuple[int, int], current: tuple[int, int], *, climbing: bool
) -> float:
    if previous == (0, 0) or previous == current:
        return 0.0
    difference = abs(_DIRECTION_INDEX[previous] - _DIRECTION_INDEX[current])
    eighth_turns = min(difference, len(_DIRECTION_ORDER) - difference)
    cost = TURN_COST * float(eighth_turns)
    if climbing:
        cost += SLOPE_TURN_COST * float(eighth_turns)
    return cost


def _route_walkability_issue(
    cells: list[tuple[int, int]] | tuple[tuple[int, int], ...],
    grades: list[int] | tuple[int, ...],
) -> str | None:
    """Return why a centreline cannot be walked as stairs without jumping."""
    if len(cells) != len(grades) or not cells:
        return "road has no complete walking profile"
    if len(set(cells)) != len(cells):
        return "road would occupy the same column at multiple heights"

    directions: list[tuple[int, int]] = []
    vertical: list[bool] = []
    for first, second, low, high in zip(
        cells,
        cells[1:],
        grades,
        grades[1:],
    ):
        dx, dz = second[0] - first[0], second[1] - first[1]
        if (dx, dz) == (0, 0) or max(abs(dx), abs(dz)) != 1:
            return "road contains non-adjacent walking cells"
        difference = abs(int(high) - int(low))
        if difference > 1:
            return "road contains a vertical jump higher than one block"
        if difference and dx and dz:
            return "road contains a diagonal vertical transition"
        directions.append((dx, dz))
        vertical.append(bool(difference))

    for index, is_vertical in enumerate(vertical):
        if not is_vertical:
            continue
        direction = directions[index]
        if index and directions[index - 1] != direction:
            return "road turns immediately before a vertical transition"
        if index + 1 < len(directions) and directions[index + 1] != direction:
            return "road turns immediately after a vertical transition"
    return None


def _candidate_grades(
    terrain: Terrain, cell: tuple[int, int], previous: int
) -> tuple[int, ...]:
    surface = int(terrain.surface[cell])
    candidates = set(range(surface - MAX_CUT, surface + MAX_FILL + 1))
    # A wet column or a genuine deep dry gap may be bridged at the incoming
    # grade. It is detected as a Span later and never sent to the paver.
    if bool(terrain.water[cell]) or previous - surface >= GORGE_DEPTH:
        candidates.update((previous - 1, previous, previous + 1))
    return tuple(sorted(candidates))


def _grade_fits(
    terrain: Terrain, cell: tuple[int, int], grade: int, width: int
) -> bool:
    stamp = _stamp(width)
    covered_cells = _covered(cell, stamp, terrain.shape)
    if len(covered_cells) != len(stamp):
        return False
    for covered in covered_cells:
        if not bool(terrain.known[covered]) or not bool(terrain.road_editable[covered]):
            return False
        gap = int(grade) - int(terrain.surface[covered])
        if bool(terrain.water[covered]) or gap >= GORGE_DEPTH:
            continue
        if covered == cell:
            if gap < -MAX_CUT or gap > MAX_FILL:
                return False
            continue
        # Width is a paved band, not a demand for a perfectly horizontal
        # platform. A shoulder may follow a cross-slope by one block while the
        # centreline remains the authoritative walkable profile. Requiring all
        # 3x3 cells at exactly ``grade`` rejects a hillside that a three-wide
        # Minecraft path can cover without any step or earthwork violation.
        if road_column_grade(int(terrain.surface[covered]), int(grade)) is None:
            return False
    return True


def road_column_grade(surface: int, centre_grade: int) -> int | None:
    """Closest legal shoulder grade around an authoritative centreline.

    Every paved column keeps the ordinary cut/fill envelope and may differ by
    at most one block from the centreline point that owns it. Prefer a level
    road where that already fits; only introduce crossfall when the terrain
    would otherwise require excessive earthwork.
    """
    candidates = [
        grade
        for grade in range(int(surface) - MAX_CUT, int(surface) + MAX_FILL + 1)
        if abs(grade - int(centre_grade)) <= 1
    ]
    if not candidates:
        return None
    return min(
        candidates,
        key=lambda grade: (
            abs(grade - int(centre_grade)),
            abs(grade - int(surface)),
            grade,
        ),
    )


def _portal_taper_width(
    cell: tuple[int, int], endpoints: set[tuple[int, int]], maximum: int
) -> int:
    """Width built at ``cell`` while fanning out from an exact endpoint."""
    maximum = max(1, int(maximum))
    if maximum == 1:
        return 1
    if len(endpoints) == 1:
        endpoint = next(iter(endpoints))
        distance = max(abs(cell[0] - endpoint[0]), abs(cell[1] - endpoint[1]))
    else:
        distance = min(
            max(abs(cell[0] - endpoint[0]), abs(cell[1] - endpoint[1]))
            for endpoint in endpoints
        )
    return min(maximum, 2 * distance + 1)


def _unwind(came: dict, cell):
    path = [cell]
    while cell in came:
        cell = came[cell]
        path.append(cell)
    path.reverse()
    return path


# --------------------------------------------------------- hand-drawn routes


def fit_grades(terrain: Terrain, cells: list[tuple[int, int]]) -> list[int] | None:
    """A walkable height for every cell of a path somebody else chose.

    :func:`_search` picks cells and grades together, so a route it produced is
    walkable by construction. A path that came from a hand -- dragged across
    the map, or drawn between two points -- fixes the cells and leaves the
    grades open, and finding them is a shortest path over a very small graph:
    each cell has at most ``MAX_CUT + MAX_FILL + 1`` candidate heights, each
    has to sit within one block of its neighbour, and a diagonal step has to
    be level.

    The rule about turning is encoded rather than checked afterwards. A road
    may not change direction immediately before or after a step
    (:func:`_route_walkability_issue` refuses one that does, because the
    resulting stairs cannot be laid unambiguously), so at those indices the
    two heights are simply forced equal. Rejecting after the fact would throw
    away a path that had a legal profile one block over.

    Returns ``None`` when no assignment satisfies all of it: the ground is too
    steep for a road along that line, and saying so is the answer.
    """
    if not cells:
        return None
    steps = [
        (second[0] - first[0], second[1] - first[1])
        for first, second in zip(cells, cells[1:])
    ]
    if any(max(abs(dx), abs(dz)) != 1 for dx, dz in steps):
        return None
    # A step may only be vertical where the road runs straight through it: no
    # diagonal climb, and no turn on either side of one.
    level = []
    for index, step in enumerate(steps):
        straight = not (step[0] and step[1])
        before = index == 0 or steps[index - 1] == step
        after = index + 1 >= len(steps) or steps[index + 1] == step
        level.append(not (straight and before and after))

    # best[grade] = least earthwork to reach this cell at that grade.
    best: dict[int, int] = {}
    came: list[dict[int, int]] = []
    for index, cell in enumerate(cells):
        if not (0 <= cell[0] < terrain.shape[0] and 0 <= cell[1] < terrain.shape[1]):
            return None
        if not bool(terrain.known[cell]) or not bool(terrain.road_editable[cell]):
            return None
        surface = int(terrain.surface[cell])
        candidates = set(range(surface - MAX_CUT, surface + MAX_FILL + 1))
        # The same exception the search makes: a wet column or a real gap may
        # be carried across at the height the road arrived at, and the span
        # detector turns that into a deck or a bridge afterwards.
        if index and (
            bool(terrain.water[cell])
            or any(grade - surface >= GORGE_DEPTH for grade in best)
        ):
            candidates.update(grade + step for grade in best for step in (-1, 0, 1))
        if index == 0:
            best = {grade: abs(grade - surface) for grade in candidates}
            came.append({})
            continue
        forced = level[index - 1]
        reached: dict[int, int] = {}
        origin: dict[int, int] = {}
        for grade in candidates:
            for previous, spent in best.items():
                if forced and grade != previous:
                    continue
                if abs(grade - previous) > 1:
                    continue
                cost = spent + abs(grade - surface)
                if grade not in reached or cost < reached[grade]:
                    reached[grade] = cost
                    origin[grade] = previous
        if not reached:
            return None
        best = reached
        came.append(origin)

    grade = min(best.items(), key=lambda item: (item[1], item[0]))[0]
    grades = [grade]
    for step in range(len(cells) - 1, 0, -1):
        grade = came[step][grade]
        grades.append(grade)
    grades.reverse()
    return grades


def route_from_cells(
    terrain: Terrain,
    cells: list[tuple[int, int]],
    *,
    a: str = "",
    b: str = "",
    ends_on_buildings: bool = True,
) -> Route | None:
    """One :class:`Route` over a path that was chosen rather than searched."""
    grades = fit_grades(terrain, cells)
    if grades is None:
        return None
    if _route_walkability_issue(cells, grades) is not None:
        return None
    return Route(
        a=a,
        b=b,
        cells=tuple(cells),
        grades=tuple(grades),
        spans=detect_spans(terrain, cells, grades, ends_on_buildings=ends_on_buildings),
    )


def route_between(
    terrain: Terrain,
    footprints: dict[str, tuple[tuple[int, int], tuple[int, int]]],
    start: tuple[int, int, int],
    goal: tuple[int, int, int],
    *,
    portals: dict[str, tuple[int, int, int]] | None = None,
    width: int = 1,
    claimed: set[tuple[int, int]] | None = None,
    levels: dict[tuple[int, int], int] | None = None,
    a: str = "",
    b: str = "",
) -> Route | None:
    """Route one road between two chosen ends, exactly as `plan_roads` would."""
    return route_via(
        terrain,
        footprints,
        [start, goal],
        portals=portals,
        width=width,
        claimed=claimed,
        levels=levels,
        a=a,
        b=b,
    )


def route_via(
    terrain: Terrain,
    footprints: dict[str, tuple[tuple[int, int], tuple[int, int]]],
    waypoints: list[tuple[int, int, int]],
    *,
    portals: dict[str, tuple[int, int, int]] | None = None,
    width: int = 1,
    claimed: set[tuple[int, int]] | None = None,
    levels: dict[tuple[int, int], int] | None = None,
    a: str = "",
    b: str = "",
) -> Route | None:
    """Route one road through chosen waypoints, exactly as `plan_roads` would.

    The same blocked mask, the same portal tapers, the same search. A road
    drawn by hand is still a road: it goes around buildings, it pays for climb
    and it shares ground the network already claimed, because a second
    implementation of any of that is one that can disagree with the first.

    What the waypoints add is *shape*. Two of them are the old behaviour and
    the router picks the whole line; more, and each leg is searched separately
    so the road goes where somebody drew it and still goes around what it has
    to. The legs are joined into one route, which is then held to the same
    walkability rule as a searched one -- a shape that crosses itself or turns
    on a riser is refused here rather than persisted and discovered later.

    Each waypoint is ``(x, z, grade)`` in grid coordinates -- the shape
    :func:`_search` takes, and the shape a portal already has.
    """
    if len(waypoints) < 2:
        return None
    blocked = _blocked_mask(terrain, footprints, width=max(1, int(width)))
    _open_portal_tapers(
        terrain, blocked, footprints, portals or {}, width=max(1, int(width))
    )
    for end in waypoints:
        cell = (end[0], end[1])
        if not terrain.contains(cell):
            return None
        # An end inside a building is refused rather than unblocked. `_search`
        # already finishes on a blocked *goal* cell, which is what makes a
        # doorstep reachable; carving a hole in the mask instead would let a
        # road end in somebody's front room.
        if _inside_any_footprint(cell, terrain, footprints):
            return None

    cells: list[tuple[int, int]] = []
    grades: list[int] = []
    for start, goal in zip(waypoints, waypoints[1:]):
        if (start[0], start[1]) == (goal[0], goal[1]):
            # A repeated click is not a leg. Dropping it keeps a double-click
            # that ends the drawing from also refusing the road.
            continue
        try:
            found = _search(
                terrain, blocked, [start], [goal], claimed or set(),
                width=max(1, int(width)), levels=levels,
            )
        except RouteBudgetExceeded:
            return None
        if found is None:
            return None
        leg_cells, leg_grades = found
        # The joint is one cell, not two: every leg starts where the last one
        # ended, at the same grade, because that triple was both the goal of
        # one search and the start of the next.
        cells.extend(leg_cells[1:] if cells else leg_cells)
        grades.extend(leg_grades[1:] if grades else leg_grades)
    if not cells:
        return None
    if _route_walkability_issue(cells, grades) is not None:
        return None
    return Route(
        a=a,
        b=b,
        cells=tuple(cells),
        grades=tuple(grades),
        spans=detect_spans(terrain, cells, grades, ends_on_buildings=True),
    )


# ----------------------------------------------------------------------- spans


def detect_spans(
    terrain: Terrain,
    cells: list[tuple[int, int]],
    grades: list[int] | tuple[int, ...] | None = None,
    *,
    ends_on_buildings: bool = False,
) -> tuple[Span, ...]:
    """Runs of the route that sit below their own banks.

    The height profile along the route is read exactly the way rainfall is
    trapped in a valley: a cell is under water or under a bridge if the highest
    ground *before* it and the highest ground *after* it are both above it. The
    lower of those two maxima is the deck a crossing would run at, which is the
    height at which a bridge meets the road on both sides without a step.

    That one measurement covers both cases the brief names. A river shows up
    because the surveyed surface of a water column is the bed, well below its
    banks; a ravine shows up because it is a hole. They differ only in how deep
    the dip has to be before it counts, and in what the crossing is called.

    ``ends_on_buildings`` says the two ends of ``cells`` are a building's
    doorstep rather than open ground, which is what every route from
    :func:`plan_roads` is. Then a dip running off the end of the route still
    has a bank on that side -- the building's own threshold -- and becomes a
    crossing. That is the jetty out to a house standing in the water: without
    it the wet cells were dropped as an unexplained gap in the road, which is
    what a building over water used to get instead of a walkway.

    A route too short for banks of its own -- one or two cells between two
    doorsteps facing each other across water -- is still a crossing for the
    same reason: the doorsteps are its banks. Skipping every route under
    three cells before reading ``ends_on_buildings`` sent such a route to the
    paver as dry land, which refused it ("a wet crossing is a bridge rather
    than paving"; settlement run 8, w5d).
    """
    if not cells or (len(cells) < 3 and not ends_on_buildings):
        return ()
    profile = np.array([int(terrain.surface[cell]) for cell in cells], dtype=np.int64)
    road_grade = (
        np.array(grades, dtype=np.int64) if grades is not None else profile.copy()
    )
    wet = np.array([bool(terrain.water[cell]) for cell in cells], dtype=bool)
    before = np.maximum.accumulate(profile)
    after = np.maximum.accumulate(profile[::-1])[::-1]
    lid = np.minimum(before, after)
    depth = np.maximum(lid - profile, road_grade - profile)

    spans: list[Span] = []
    index = 0
    while index < len(cells):
        if not _is_crossing(depth[index], wet[index]):
            index += 1
            continue
        start = index
        while index < len(cells) and _is_crossing(depth[index], wet[index]):
            index += 1
        run = cells[start:index]
        # A dip at the very start or end of a route has a bank on one side only
        # -- unless that side is a building, which holds its own end of the
        # deck up. Without a bank there, nothing could stand on it, so it is
        # left alone rather than half-bridged.
        if (start == 0 or index >= len(cells)) and not ends_on_buildings:
            continue
        # The route's own end cell is the doorstep; using it as the abutment
        # only means the crossing reaches that far and no further, which is
        # exactly right when the far side is a wall.
        near = cells[start - 1] if start > 0 else cells[0]
        far = cells[index] if index < len(cells) else cells[-1]
        decks = _deck_profile(road_grade, start, index)
        spans.append(
            Span(
                kind="water" if wet[start:index].any() else "gorge",
                cells=tuple(run),
                abutments=(near, far),
                deck=int(min(decks)),
                depth=int(depth[start:index].max()),
                decks=decks,
            )
        )
    return tuple(spans)


def _deck_profile(road_grade: np.ndarray, start: int, stop: int) -> tuple[int, ...]:
    """The walking height of every cell of one crossing.

    Straight off the route, because the route already answered this. The
    search may only step a grade by one per cell and lets a wet or deep cell
    take the incoming grade, so what it committed to across the gap is a legal
    ramp from one bank to the other. The two ends are pinned to the abutments
    for the same reason a road meets a doorstep without a step: whatever the
    dip does underneath, the deck has to arrive level with the ground it lands
    on.
    """
    decks = [int(value) for value in road_grade[start:stop]]
    if start > 0:
        decks[0] = _within_one(decks[0], int(road_grade[start - 1]))
    if stop < len(road_grade):
        decks[-1] = _within_one(decks[-1], int(road_grade[stop]))
    for index in range(1, len(decks)):
        decks[index] = _within_one(decks[index], decks[index - 1])
    return tuple(decks)


def _within_one(value: int, anchor: int) -> int:
    """``value`` pulled to within one block of ``anchor``."""
    return max(anchor - 1, min(anchor + 1, value))


def _is_crossing(depth: int, wet: bool) -> bool:
    """Water needs only to be water; dry ground has to be a real ravine."""
    return bool(wet) or bool(depth >= GORGE_DEPTH)


# ----------------------------------------------------------------- segmenting


@dataclass(frozen=True)
class RoadSegment:
    """One road plot's worth of route: its cells and the box they need."""

    key: str
    a: str
    b: str
    #: Path cells in **world** coordinates. Converted once here because
    #: everything downstream -- storage, paving, the map -- speaks world, and a
    #: value that is sometimes grid and sometimes world is a bug waiting for a
    #: settlement whose origin is not (0, 0).
    cells: tuple[tuple[int, int], ...]
    #: ``(world_x, y, world_z, shape, facing, width)`` for deterministic paving.
    profile: tuple[tuple[int, int, int, str, str, int], ...]
    #: World minimum corner and ``(x, z)`` size of the ground it covers.
    footprint: tuple[tuple[int, int], tuple[int, int]]
    ground_low: int
    ground_high: int

    @property
    def size(self) -> tuple[int, int, int]:
        """The plot box: the paved band, its bed, its headroom and slack."""
        low = self.ground_low - _BED_DEPTH - _Y_SLACK
        high = self.ground_high + HEADROOM + _Y_SLACK
        return (self.footprint[1][0], high - low + 1, self.footprint[1][1])

    @property
    def origin(self) -> tuple[int, int, int]:
        return (
            self.footprint[0][0],
            self.ground_low - _BED_DEPTH - _Y_SLACK,
            self.footprint[0][1],
        )



def segment_route(
    terrain: Terrain,
    route: Route,
    style: RoadStyle,
    *,
    claimed: set[tuple[int, int]] | None = None,
) -> list[RoadSegment]:
    """Cut a route into plot-sized pieces, skipping cells already covered.

    Cut by *bounding box* rather than by length. A road is thin but a diagonal
    run of it is not: forty cells along a diagonal span forty blocks in both
    axes, and the apply box is the box, not the road inside it. Cutting on the
    box is what keeps a road plot the same size of thing as a building.

    ``claimed`` are cells an earlier route already paved. They are skipped
    rather than paved twice: writing the same blocks again would be harmless,
    but it would give two road plots overlapping apply boxes and make undoing
    the older one refuse for no reason a person could see.
    """
    already = claimed if claimed is not None else set()
    grades = (
        list(route.grades)
        if route.grades
        else [int(terrain.surface[c]) for c in route.cells]
    )
    # A short crossing is paved rather than drafted, and it is paved at deck
    # height. Substituting before anything else reads the profile matters for
    # water: the surveyed surface of a wet column is the river *bed*, so a
    # walkability check, a slope shape or a width taken from it would all be
    # measured six blocks under the road.
    decked = _decked_grades(route)
    if decked:
        grades = [
            decked.get(cell, grade)
            for cell, grade in zip(route.cells, grades, strict=True)
        ]
    issue = _route_walkability_issue(route.cells, grades)
    if issue is not None:
        raise ValueError(f"unwalkable road {route.a}~{route.b}: {issue}")
    shapes = _slope_shapes(route.cells, grades, style.slope_mode)
    if decked:
        # A deck steps in whole blocks. A slab or a stair on a boardwalk needs
        # something under it to read as a step, and over open water there is
        # nothing there to read it against.
        shapes = [
            ("deck", "") if cell in decked else shape
            for cell, shape in zip(route.cells, shapes, strict=True)
        ]
    point_widths = _profile_widths(
        terrain, route.cells, grades, shapes, style.width, decked=set(decked)
    )
    crossing = {cell for span in route.spans if span.drafted for cell in span.cells}
    pieces: list[list[tuple[tuple[int, int], int, str, str, int]]] = []
    current: list[tuple[tuple[int, int], int, str, str, int]] = []
    bounds: list[int] | None = None

    for route_index, (cell, grade) in enumerate(zip(route.cells, grades, strict=True)):
        if cell in crossing:
            if current:
                pieces.append(current)
                current, bounds = [], None
            continue
        if cell in already:
            if current:
                pieces.append(current)
                current, bounds = [], None
            continue
        shape, facing = shapes[route_index]
        point_width = point_widths[route_index]
        covered = _covered(cell, _stamp(point_width), terrain.shape)
        if not covered:
            continue
        grown = _grow(bounds, covered)
        # Measured on the box that will actually be applied, margin included.
        # Checking the bare band let a piece fill the limit exactly and then
        # grow past it by the kerb margin added below -- invisible until a
        # crossing the road decks itself made pieces long enough to reach it.
        span = 2 * _BOX_MARGIN
        too_wide = grown[2] - grown[0] + 1 + span > MAX_SEGMENT_SPAN
        too_deep = grown[3] - grown[1] + 1 + span > MAX_SEGMENT_SPAN
        if current and (too_wide or too_deep):
            pieces.append(current)
            current, bounds = [], None
            grown = _grow(None, covered)
        current.append((cell, int(grade), shape, facing, point_width))
        bounds = grown
    if current:
        pieces.append(current)

    segments: list[RoadSegment] = []
    for index, piece in enumerate(pieces, start=1):
        covered = sorted(
            {
                c
                for cell, _, _, _, point_width in piece
                for c in _covered(cell, _stamp(point_width), terrain.shape)
            }
        )
        if not covered:
            continue
        # Heights come from the band, not from the margin. A kerb column whose
        # ground is far outside the road's own range is a bank, not an edge,
        # and skipping it is right -- growing the box to reach it would make a
        # road along the foot of a cliff span the cliff.
        heights = [grade for _, grade, _, _, _ in piece]
        # Clamped to the region: a box may not describe ground nobody surveyed,
        # and the paving skips whatever falls outside it anyway.
        low_x = max(0, min(c[0] for c in covered) - _BOX_MARGIN)
        low_z = max(0, min(c[1] for c in covered) - _BOX_MARGIN)
        high_x = min(terrain.shape[0] - 1, max(c[0] for c in covered) + _BOX_MARGIN)
        high_z = min(terrain.shape[1] - 1, max(c[1] for c in covered) + _BOX_MARGIN)
        world = terrain.to_world((low_x, low_z))
        segments.append(
            RoadSegment(
                key=f"road-{route.a}-{route.b}" + (f"-{index}" if len(pieces) > 1 else ""),
                a=route.a,
                b=route.b,
                cells=tuple(terrain.to_world(cell) for cell, _, _, _, _ in piece),
                profile=tuple(
                    (
                        terrain.to_world(cell)[0],
                        grade,
                        terrain.to_world(cell)[1],
                        shape,
                        facing,
                        point_width,
                    )
                    for cell, grade, shape, facing, point_width in piece
                ),
                footprint=(world, (high_x - low_x + 1, high_z - low_z + 1)),
                ground_low=min(heights),
                ground_high=max(heights),
            )
        )
        already.update(cell for cell, _, _, _, _ in piece)
    return segments


def _decked_grades(route: Route) -> dict[tuple[int, int], int]:
    """Deck height per cell for the crossings the paver takes on itself.

    The counterpart of :attr:`Span.drafted`: what a bridge plot does not
    claim, the road profile carries.
    """
    decked: dict[tuple[int, int], int] = {}
    for span in route.spans:
        if span.drafted:
            continue
        levels = span.decks or (span.deck,) * span.length
        for cell, level in zip(span.cells, levels, strict=True):
            decked[cell] = int(level)
    return decked


def _taper_width(maximum: int, index: int, length: int) -> int:
    """Narrow a road to one block exactly where it meets a doorway."""
    maximum = max(1, int(maximum))
    distance = min(index, length - index - 1)
    if distance <= 0:
        return 1
    odd = 2 * distance + 1
    return maximum if odd >= maximum else odd


def _uniform_slope_width(
    terrain: Terrain,
    cell: tuple[int, int],
    grade: int,
    maximum: int,
    facing: str,
) -> int:
    """Widest stair row that can be paved as one level tread.

    Ordinary road shoulders may follow a hillside by one block. A staircase
    may not: differently high blocks in one tread are the crossed, jagged
    result this representation is meant to prevent. Prefer the full styled
    width, but narrow only the affected row when its cross-slope would exceed
    the normal cut/fill envelope. The centreline itself has already passed A*
    validation, so one block is always the safe geometric fallback; live-world
    paving still performs the authoritative preflight later.
    """
    for width in range(max(1, int(maximum)), 0, -1):
        stamp = road_tread_offsets(width, facing)
        covered = _covered(cell, stamp, terrain.shape)
        if len(covered) != len(stamp):
            continue
        if all(
            bool(terrain.known[column])
            and bool(terrain.road_editable[column])
            and not bool(terrain.water[column])
            and -MAX_CUT <= int(grade) - int(terrain.surface[column]) <= MAX_FILL
            for column in covered
        ):
            return width
    return 1


def _profile_widths(
    terrain: Terrain,
    cells: tuple[tuple[int, int], ...],
    grades: list[int],
    shapes: list[tuple[str, str]],
    styled_width: int,
    *,
    decked: set[tuple[int, int]] | None = None,
) -> list[int]:
    """Resolve portal taper and one common width per staircase flight."""
    maximum = max(1, int(styled_width))
    decked = decked or set()
    tapers = [_taper_width(maximum, index, len(cells)) for index in range(len(cells))]
    capacities = list(tapers)
    for index, ((shape, facing), cell, grade) in enumerate(
        zip(shapes, cells, grades, strict=True)
    ):
        if cell in decked:
            # A deck brings its own ground, so the dry-surface rule below has
            # nothing to say about it -- it would narrow every boardwalk to
            # one plank for want of a bank under the middle of the water. Only
            # the doorway taper still applies.
            capacities[index] = tapers[index]
        elif shape in {"slab", "stairs"}:
            capacities[index] = _uniform_slope_width(
                terrain,
                cell,
                int(grade),
                maximum,
                facing,
            )
        else:
            capacities[index] = _dry_surface_width(
                terrain,
                cells,
                index,
                int(grade),
                maximum,
            )

    widths = [min(taper, capacity) for taper, capacity in zip(tapers, capacities)]
    stair_indices = [index for index, (shape, _) in enumerate(shapes) if shape == "stairs"]
    cursor = 0
    while cursor < len(stair_indices):
        group = [stair_indices[cursor]]
        cursor += 1
        while cursor < len(stair_indices):
            previous = group[-1]
            candidate = stair_indices[cursor]
            if candidate - previous > 3 or shapes[candidate][1] != shapes[previous][1]:
                break
            group.append(candidate)
            cursor += 1
        # The exact doorway row starts with a one-block taper and its old
        # survey height may predate the building seam. Do not let that special
        # endpoint collapse an otherwise broad mountain flight; the minimum
        # slope-width rule below expands the final tread to two where possible.
        ordinary = [index for index in group if tapers[index] == maximum]
        common = min(capacities[index] for index in (ordinary or group))
        for index in group:
            widths[index] = min(widths[index], common)

    # A one-block stair at a doorway is technically reachable but does not
    # form a road tread: beside an otherwise broad flight it looks like a hole
    # patched with one stair. The fresh-world preflight remains authoritative
    # about whether both columns can actually be edited, but the persisted
    # geometry never asks it to build fewer than two slope blocks when the
    # selected road style itself is at least two blocks wide.
    minimum_slope_width = min(2, maximum)
    for index, (shape, _) in enumerate(shapes):
        if shape in {"slab", "stairs"} and capacities[index] >= minimum_slope_width:
            widths[index] = max(minimum_slope_width, widths[index])
    return widths


def _dry_surface_width(
    terrain: Terrain,
    cells: tuple[tuple[int, int], ...],
    index: int,
    grade: int,
    maximum: int,
) -> int:
    """Widest actual cross-section that remains dry at a bridge landing."""
    cell = cells[index]
    for width in range(max(1, int(maximum)), 0, -1):
        offsets = road_surface_offsets(cells, index, width)
        covered = _covered(cell, offsets, terrain.shape)
        if len(covered) != len(offsets):
            continue
        if all(
            bool(terrain.known[column])
            and bool(terrain.road_editable[column])
            and not bool(terrain.water[column])
            and road_column_grade(int(terrain.surface[column]), int(grade)) is not None
            for column in covered
        ):
            return width
    return 1


def _slope_shapes(
    cells: tuple[tuple[int, int], ...], grades: list[int], mode: str
) -> list[tuple[str, str]]:
    result = [("surface", "") for _ in cells]
    if mode != "auto" or len(cells) < 2:
        return result
    rises: list[tuple[int, int, int, str]] = []
    for edge, (first, second) in enumerate(zip(grades, grades[1:])):
        delta = int(second) - int(first)
        if not delta:
            continue
        low = edge if first < second else edge + 1
        high = edge + 1 if low == edge else edge
        rises.append(
            (
                edge,
                high,
                1 if delta > 0 else -1,
                _direction(cells[low], cells[high]),
            )
        )

    # Two flat blocks are a landing inside one flight, not a reason to scatter
    # isolated slabs through it. A flight also has one facing: if the route
    # genuinely changes direction, that starts a new flight at the landing.
    maximum_landing = 2
    cursor = 0
    while cursor < len(rises):
        group = [rises[cursor]]
        cursor += 1
        while cursor < len(rises):
            previous = group[-1]
            candidate = rises[cursor]
            flat_edges = candidate[0] - previous[0] - 1
            if (
                candidate[2] != previous[2]
                or candidate[3] != previous[3]
                or flat_edges > maximum_landing
            ):
                break
            group.append(candidate)
            cursor += 1
        shape = "stairs" if len(group) > 1 else "slab"
        facing = group[0][3]
        for _, high, _, _ in group:
            result[high] = (shape, facing)
    return result


def _direction(low: tuple[int, int], high: tuple[int, int]) -> str:
    dx, dz = high[0] - low[0], high[1] - low[1]
    if abs(dx) >= abs(dz):
        return "east" if dx > 0 else "west"
    return "south" if dz > 0 else "north"


def _stamp(width: int) -> tuple[tuple[int, int], ...]:
    """Offsets making a band of exactly ``width`` cells across.

    Even widths are genuinely asymmetric rather than quietly rounded to the
    odd one below: a style that asked for four gets four.
    """
    half = int(width) // 2
    offsets = range(-half, int(width) - half)
    return tuple((dx, dz) for dx in offsets for dz in offsets)


def road_tread_offsets(width: int, facing: str) -> tuple[tuple[int, int], ...]:
    """One level row across a slab/stair, perpendicular to its ascent."""
    width = max(1, int(width))
    half = width // 2
    offsets = range(-half, width - half)
    if facing in {"north", "south"}:
        return tuple((offset, 0) for offset in offsets)
    return tuple((0, offset) for offset in offsets)


def road_surface_offsets(
    cells: tuple[tuple[int, int], ...] | list[tuple[int, int]],
    index: int,
    width: int,
) -> tuple[tuple[int, int], ...]:
    """Digital cross-section for a flat road point, matching the paver."""
    width = max(1, int(width))
    if len(cells) == 1:
        return _stamp(width)
    behind = cells[max(0, int(index) - 1)]
    ahead = cells[min(len(cells) - 1, int(index) + 1)]
    tangent_x = (ahead[0] > behind[0]) - (ahead[0] < behind[0])
    tangent_z = (ahead[1] > behind[1]) - (ahead[1] < behind[1])
    if tangent_x and tangent_z:
        diagonal_width = max(1, round(width / math.sqrt(2.0)))
        half = diagonal_width // 2
        x_values = tuple(range(-half, diagonal_width - half))
        z_values = (
            tuple(-value for value in x_values)
            if tangent_x * tangent_z < 0
            else x_values
        )
        return tuple((dx, dz) for dx in x_values for dz in z_values)
    half = width // 2
    values = range(-half, width - half)
    if tangent_x:
        return tuple((0, offset) for offset in values)
    return tuple((offset, 0) for offset in values)


def road_levels(
    cells,
    grades,
    widths,
    shapes=None,
) -> dict[tuple[int, int], int]:
    """The height a road holds in every column of its paved band.

    What a later route has to know of a road laid before: not only where its
    centreline runs (``claimed``) but how high, across its whole width. A
    shoulder may sit one block off its centre where the ground falls away
    (:func:`road_column_grade`); the centre's height is what the paver tries
    first and what a road joining it should arrive at.

    ``cells`` and the result are in one frame, grid or world, whichever the
    caller has. ``widths`` is one number or one per cell; ``shapes`` are the
    profile's ``(shape, facing)`` pairs where it has them (a slab or a stair is
    one row across its ascent). A column two points reach belongs to the nearer.
    """
    cells = [(int(cell[0]), int(cell[1])) for cell in cells]
    levels: dict[tuple[int, int], int] = {}
    reach: dict[tuple[int, int], int] = {}
    for index, (cell, grade) in enumerate(zip(cells, grades, strict=True)):
        width = int(widths) if isinstance(widths, int) else int(widths[index])
        shape, facing = shapes[index] if shapes else ("surface", "")
        offsets = (
            road_tread_offsets(width, facing)
            if shape in {"slab", "stairs"}
            else road_surface_offsets(cells, index, width)
        )
        for dx, dz in offsets:
            column = (cell[0] + dx, cell[1] + dz)
            distance = dx * dx + dz * dz
            if column not in reach or distance < reach[column]:
                reach[column] = distance
                levels[column] = int(grade)
    return levels


def _covered(
    cell: tuple[int, int], stamp: tuple[tuple[int, int], ...], shape: tuple[int, int]
) -> list[tuple[int, int]]:
    return [
        (cell[0] + dx, cell[1] + dz)
        for dx, dz in stamp
        if 0 <= cell[0] + dx < shape[0] and 0 <= cell[1] + dz < shape[1]
    ]


def _grow(bounds: list[int] | None, cells: list[tuple[int, int]]) -> list[int]:
    low_x = min(c[0] for c in cells)
    low_z = min(c[1] for c in cells)
    high_x = max(c[0] for c in cells)
    high_z = max(c[1] for c in cells)
    if bounds is None:
        return [low_x, low_z, high_x, high_z]
    return [
        min(bounds[0], low_x),
        min(bounds[1], low_z),
        max(bounds[2], high_x),
        max(bounds[3], high_z),
    ]


# --------------------------------------------------------------------- bridges


#: Room above the deck for railings, arches, a gatehouse -- whatever the draft
#: stage decides a bridge is. It designs the thing; this only says how much sky
#: it may use.
BRIDGE_RISE = 7

#: How far past each abutment the box reaches, so the deck has ground to land
#: on rather than ending in mid-air at the bank.
BRIDGE_LANDING = 2

#: Blocks of head height kept clear over a landing, on top of its surface.
#: Two is a player, and a walkway a person cannot walk through is not a
#: connection however good the bridge over it looks.
LANDING_HEADROOM = 2

#: Span length at which a bridge earns one more block of shoulder per side.
#: Measured against what looks right: a 21-block crossing two blocks proud on
#: each side is seven wide for a three-wide path, and that reads as a platform
#: with a road painted on it rather than as a bridge.
BRIDGE_SHOULDER_SPAN = 24

#: Ceiling on that growth. Past three the box stops being a bridge box and
#: starts being a reason for the clearance check to drop the site.
BRIDGE_MAX_SHOULDER = 3


@dataclass(frozen=True)
class BridgeSite:
    """Where a bridge goes. What it *is* comes from the draft stage.

    That split is the whole point of P3 and the reason a bridge is a building
    rather than more paving: a span, two abutments and a deck profile are
    things the pathing already knows and a model would only get wrong, while
    what a bridge looks like is exactly the question the draft stage exists to
    answer.

    ``landings`` are the two patches of real ground the deck arrives on, as
    world ``(origin, size)`` boxes. They are inside the box and handed on as
    keep regions, so the generated structure is composed *around* them: the
    road surface it meets, the doorstep it may end at and the two blocks of
    head height over both come back bit-exact whatever the model drew there.
    A bridge that lands on a threshold and walls it up is the failure this
    prevents, and a brief cannot promise it.
    """

    key: str
    a: str
    b: str
    kind: str
    origin: tuple[int, int, int]
    size: tuple[int, int, int]
    deck: int
    depth: int
    span: int
    #: Walking height per span cell, in route order: a crossing between banks
    #: at different heights is a ramp, not a step at one end.
    decks: tuple[int, ...] = ()
    landings: tuple[tuple[tuple[int, int, int], tuple[int, int, int]], ...] = ()

    @property
    def axis(self) -> str:
        """The longer horizontal side: which way the bridge runs."""
        return "x" if self.size[0] >= self.size[2] else "z"

    @property
    def rise(self) -> int:
        """How much the deck climbs from one bank to the other."""
        return (max(self.decks) - min(self.decks)) if self.decks else 0


def plan_crossings(
    terrain: Terrain,
    route: Route,
    style: RoadStyle,
    *,
    footprints: dict[str, tuple[tuple[int, int], tuple[int, int]]] | None = None,
    start: int = 1,
) -> tuple[Route, list[BridgeSite]]:
    """Decide every crossing of one route: bridge plot, or decked by the road.

    Returns the route to build from and the bridges to plan, because the two
    answers are one decision. ``Route.paveable`` keeps exactly the cells a
    bridge is going to cover, so asking for the sites and then paving the
    original route is how a crossing ends up built twice or not at all.

    ``footprints`` are the buildings that already stand. A bridge is applied
    like any other generated plot -- its whole box is replaced and air in a
    schematic deletes -- so a box that reaches over a neighbouring house takes
    the house with it, and a site whose box cannot be cut free of them is
    refused rather than shrunk into something that overlaps anyway.

    That refusal used to end the crossing. It should not: a crossing arrives at
    a doorstep, and the bounding box of a *diagonal* one arriving at a doorstep
    covers the corner of the house it is arriving at, however carefully the
    route itself stayed out of the footprint. On a real fishing village that
    was every crossing in the settlement -- three water gaps, no bridges, and
    three roads that simply stopped at the shore with nothing said about why.

    So a crossing with nowhere to put a bridge is handed back to the paver
    instead. A boardwalk at the height the router carried the road across at is
    not the designed bridge it deserved, but it is a crossing somebody can
    walk, it costs no tokens, and a road plot is captured and painted rather
    than replaced -- so its box may cover the house the bridge box could not.
    """
    spans: list[Span] = []
    sites: list[BridgeSite] = []
    index = start
    for span in route.spans:
        site = _bridge_site(terrain, route, span, style, index, footprints or {})
        if site is not None:
            sites.append(site)
            spans.append(span)
            index += 1
            continue
        spans.append(replace(span, bridgeable=False) if span.drafted else span)
    return replace(route, spans=tuple(spans)), sites


def bridge_sites(
    terrain: Terrain,
    route: Route,
    style: RoadStyle,
    *,
    footprints: dict[str, tuple[tuple[int, int], tuple[int, int]]] | None = None,
    start: int = 1,
) -> list[BridgeSite]:
    """The bridges of one route. See :func:`plan_crossings` for the other half."""
    return plan_crossings(
        terrain, route, style, footprints=footprints, start=start
    )[1]


def _bridge_site(
    terrain: Terrain,
    route: Route,
    span: Span,
    style: RoadStyle,
    index: int,
    footprints: dict[str, tuple[tuple[int, int], tuple[int, int]]],
) -> BridgeSite | None:
    # A plank over a ditch is not a building. Below the minimum the paver
    # decks the crossing itself, which is also why nothing is left behind
    # here: `Route.paveable` keeps exactly the cells this refuses.
    if not span.drafted:
        return None

    order = list(route.cells)
    landings: list[list[tuple[int, int]]] = [[], []]
    for side, end in enumerate(span.abutments):
        if end not in order:
            continue
        at = order.index(end)
        step = 1 if side else -1
        landings[side].append(end)
        # Reach past each abutment so the deck lands on ground rather than
        # stopping in mid-air at the bank.
        for further in range(1, BRIDGE_LANDING + 1):
            neighbour = at + step * further
            if 0 <= neighbour < len(order):
                landings[side].append(order[neighbour])

    cells = list(span.cells) + list(span.abutments)
    cells += [cell for side in landings for cell in side]
    required = (
        min(cell[0] for cell in cells),
        min(cell[1] for cell in cells),
        max(cell[0] for cell in cells),
        max(cell[1] for cell in cells),
    )
    # A shoulder is measured ACROSS a road, never along it. Growing both axes
    # by it -- which is what this used to do -- pushed each end three cells
    # past the landing it already reached, and the road then met the finished
    # bridge along its flank instead of at its head: the approach ran beside
    # the deck for three blocks and joined it sideways. The along-axis reach a
    # bridge needs is the landing, and the landing is already in ``cells``.
    reach = int(style.width) // 2 + _bridge_shoulder(span.length)
    run_x = required[2] - required[0]
    run_z = required[3] - required[1]
    grow_x = reach if run_x <= run_z else 0
    grow_z = reach if run_z <= run_x else 0
    desired = (
        max(0, required[0] - grow_x),
        max(0, required[1] - grow_z),
        min(terrain.shape[0] - 1, required[2] + grow_x),
        min(terrain.shape[1] - 1, required[3] + grow_z),
    )
    box = _clear_of_footprints(desired, required, _footprint_rects(terrain, footprints))
    if box is None:
        return None
    low_x, low_z, high_x, high_z = box

    # Down to one below the deepest point so piers can stand on the bed, up to
    # the deck plus room for whatever is built on it.
    low_y = span.deck - span.depth - 1
    high_y = max(span.decks or (span.deck,)) + BRIDGE_RISE
    world = terrain.to_world((low_x, low_z))
    grades = dict(zip(route.cells, route.grades)) if route.grades else {}
    return BridgeSite(
        key=f"bridge-{route.a}-{route.b}" + (f"-{index}" if index > 1 else ""),
        a=route.a,
        b=route.b,
        kind=span.kind,
        origin=(world[0], low_y, world[1]),
        size=(high_x - low_x + 1, high_y - low_y + 1, high_z - low_z + 1),
        deck=span.deck,
        depth=span.depth,
        span=span.length,
        decks=span.decks,
        landings=tuple(
            keep
            for side in landings
            for keep in (
                _landing_keep(terrain, side, grades, box, style, set(span.cells)),
            )
            if keep is not None
        ),
    )


def _bridge_shoulder(span_length: int) -> int:
    """Room beside the carried path, per side, from how long the crossing is.

    One block is the railing every bridge has. A second is structure -- a
    truss, a tower head, a thickened pier -- and only a long crossing has the
    length to carry one without looking bloated. This used to be a flat two,
    which gave a twenty-one-block span a seven-wide box for a three-wide path.
    """
    return max(
        1,
        min(BRIDGE_MAX_SHOULDER, 1 + int(span_length) // BRIDGE_SHOULDER_SPAN),
    )


def _footprint_rects(
    terrain: Terrain,
    footprints: dict[str, tuple[tuple[int, int], tuple[int, int]]],
) -> list[tuple[int, int, int, int]]:
    """Every building as an inclusive ``(low_x, low_z, high_x, high_z)`` cell rect."""
    rects = []
    for (world_x, world_z), (size_x, size_z) in footprints.values():
        low = terrain.to_grid((world_x, world_z))
        rects.append(
            (low[0], low[1], low[0] + int(size_x) - 1, low[1] + int(size_z) - 1)
        )
    return sorted(rects)


def _landing_normal(cells: list[tuple[int, int]]) -> tuple[int, int]:
    """Perpendicular to the way a landing runs, so its width stamps across it.

    ``cells`` are consecutive route cells starting at the abutment and walking
    away from the crossing, so their own step is the run. A single cell has no
    run to read; a road is more often north-south than not, and either guess
    is corrected by the crossing subtraction and the box clip around it.
    """
    if len(cells) < 2:
        return (1, 0)
    step = (cells[1][0] - cells[0][0], cells[1][1] - cells[0][1])
    run = ((step[0] > 0) - (step[0] < 0), (step[1] > 0) - (step[1] < 0))
    if run == (0, 0):
        return (1, 0)
    return (-run[1], run[0])


def _clear_of_footprints(
    box: tuple[int, int, int, int],
    required: tuple[int, int, int, int],
    rects: list[tuple[int, int, int, int]],
) -> tuple[int, int, int, int] | None:
    """Shrink ``box`` until it covers no building, or give up.

    ``required`` is the crossing itself and its landings -- route cells, which
    the router already kept out of every footprint, so a solution exists
    whenever one of the four sides can be pulled back past the building
    without cutting into it. Each step takes the cheapest such side, so the
    box loses its widest free flank last.

    Giving up is a real answer. A crossing wedged between two houses has no
    rectangle that contains it and misses both, and returning nothing there
    leaves an explained gap; returning a box that overlaps would delete a
    building the first time it is applied.
    """
    low_x, low_z, high_x, high_z = box
    for _ in range(4 * len(rects) + 4):
        overlap = next(
            (
                rect
                for rect in rects
                if rect[0] <= high_x
                and rect[2] >= low_x
                and rect[1] <= high_z
                and rect[3] >= low_z
            ),
            None,
        )
        if overlap is None:
            return (low_x, low_z, high_x, high_z)
        options = []
        if overlap[2] + 1 <= required[0]:
            options.append((overlap[2] + 1 - low_x, 0, overlap[2] + 1))
        if overlap[0] - 1 >= required[2]:
            options.append((high_x - (overlap[0] - 1), 1, overlap[0] - 1))
        if overlap[3] + 1 <= required[1]:
            options.append((overlap[3] + 1 - low_z, 2, overlap[3] + 1))
        if overlap[1] - 1 >= required[3]:
            options.append((high_z - (overlap[1] - 1), 3, overlap[1] - 1))
        if not options:
            return None
        _, side, value = min(options)
        low_x, low_z, high_x, high_z = (
            value if side == 0 else low_x,
            value if side == 2 else low_z,
            value if side == 1 else high_x,
            value if side == 3 else high_z,
        )
    return None


def _landing_keep(
    terrain: Terrain,
    cells: list[tuple[int, int]],
    grades: dict[tuple[int, int], int],
    box: tuple[int, int, int, int],
    style: RoadStyle,
    crossing: set[tuple[int, int]],
) -> tuple[tuple[int, int, int], tuple[int, int, int]] | None:
    """The patch of standing ground one end of the deck arrives on.

    Three blocks tall: the walking surface plus the head height above it. Not
    the whole column, because a bridge is allowed to build over its own
    landing -- a gatehouse, an arch, a lamp on a post. It is not allowed to
    build *into* the place a person walks through.

    The width is stamped ACROSS the landing rather than as a square, and
    ``crossing`` is subtracted on top of that. Both guard the same mistake: a
    square stamp at the abutment reaches a block into the gap, and a keep over
    open water at deck height freezes the one place the bridge has to build.
    """
    if not cells:
        return None
    width = max(1, int(style.width))
    half = width // 2
    normal = _landing_normal(cells)
    covered = [
        column
        for cell in cells
        for offset in range(-half, width - half)
        for column in ((cell[0] + normal[0] * offset, cell[1] + normal[1] * offset),)
        if column not in crossing
        and box[0] <= column[0] <= box[2]
        and box[1] <= column[1] <= box[3]
    ]
    if not covered:
        return None
    levels = [grades[cell] for cell in cells if cell in grades]
    if not levels:
        levels = [int(terrain.surface[cell]) for cell in cells]
    low_y = min(levels)
    low_x, low_z = min(c[0] for c in covered), min(c[1] for c in covered)
    high_x, high_z = max(c[0] for c in covered), max(c[1] for c in covered)
    world = terrain.to_world((low_x, low_z))
    return (
        (world[0], low_y, world[1]),
        (high_x - low_x + 1, LANDING_HEADROOM + 1, high_z - low_z + 1),
    )


def bridge_prompt(site: BridgeSite, style: RoadStyle, settlement_style: str = "") -> str:
    """What the draft stage is asked to design, in one self-contained brief.

    Self-contained because it has to be: the draft stage is a separate service
    and a separate model call that never sees this plan, its road style or the
    settlement it belongs to. A prompt saying "matching the other buildings"
    describes something the reader cannot see, which is the same rule every
    composed building follows.

    Deterministic, because a bridge's *brief* is geometry -- how long, how deep,
    what it carries -- and only its design is a decision.
    """
    crossing = "a river" if site.kind == "water" else "a ravine"
    surface = _material(style.surface)
    length = site.span + 2
    parts = [
        f"{_article(length).capitalize()} {length}-block bridge across {crossing}"
        f" {site.depth} blocks below it, carrying a {int(style.width)}-block wide"
        f" {surface + ' ' if surface else ''}path from one bank to the other."
    ]
    if not surface:
        # The paver picks the material from the ground each road segment is
        # laid on, and that ground has not been captured yet. Naming a block
        # here would be inventing one the roads may not be made of.
        parts.append(
            "Its deck is paved in the same material as the roads it meets at both ends."
        )
    if site.rise:
        parts.append(
            f"The two banks are {site.rise} blocks apart in height, so the deck is a"
            f" ramp: it climbs steadily across the gap and arrives level with the"
            f" ground at each end. It runs along the {site.axis} axis."
        )
    else:
        parts.append(
            "The deck is level with the ground at both ends and meets it without a step;"
            f" it runs along the {site.axis} axis."
        )
    parts.append(
        "The ground at both ends is already finished and is protected: the road"
        " surface there and the head height above it come back exactly as they"
        " are. Land the deck against that ground and leave the walking line"
        " through it open -- no railing, wall, step or post across it. One end"
        " may be a building's doorway."
    )
    if site.depth >= 4:
        parts.append(
            "It stands on piers reaching the bottom of the crossing, with arches between them."
        )
    else:
        parts.append("It spans the gap in one piece, seated on abutments at both banks.")
    railing = _material(style.edge) or "stone"
    parts.append(f"Railings of {railing} run the full length on both sides.")
    if style.lamp and style.lamp_spacing:
        parts.append(f"Lit along its length with {_plain(style.lamp)}.")
    if settlement_style:
        parts.append(f"It belongs to a settlement built like this: {settlement_style}")
    return " ".join(parts)


def _material(block: str) -> str:
    """A block as a person would say it, or nothing when it is not decided yet.

    An `AUTO` material is resolved in the paver against ground this stage has
    never seen. A brief is read by a model with no way to look it up, so the
    honest answer is to say what the deck has to match rather than to name a
    block.
    """
    return "" if not block or block == AUTO else _plain(block)


def _plain(block: str) -> str:
    """A block id as a person would say it: `minecraft:oak_planks` -> `oak planks`."""
    return block.split(":", 1)[-1].replace("_", " ") if block else ""


def _article(number: int) -> str:
    """`an 8-block bridge`, `a 6-block bridge`. Read by a model, so it reads."""
    return "an" if str(number)[0] in "8" or str(number) in {"11", "18"} else "a"


__all__ = [
    "fit_grades",
    "plan_crossings",
    "route_between",
    "route_from_cells",
    "route_via",
    "BRIDGE_LANDING",
    "BRIDGE_MAX_SHOULDER",
    "BRIDGE_RISE",
    "BRIDGE_SHOULDER_SPAN",
    "LANDING_HEADROOM",
    "GORGE_DEPTH",
    "HEADROOM",
    "LEVEL_CLASH_COST",
    "MAX_SEGMENT_SPAN",
    "MIN_BRIDGE_SPAN",
    "BridgeSite",
    "RoadPlan",
    "RoadSegment",
    "Route",
    "Span",
    "bridge_prompt",
    "bridge_sites",
    "detect_spans",
    "plan_roads",
    "road_column_grade",
    "road_levels",
    "road_surface_offsets",
    "road_tread_offsets",
    "segment_route",
]
