"""Editing a draft plan: solve, move, insert, remove.

The deterministic solver in :mod:`settlement_planner.placement` answers one
question -- given terrain and a list of requests, where does everything go. This
module answers the question a person editing a plan actually asks: *given that
everything else stays where it is, where does this one go?*

That difference is the whole point. ``place_plots`` is greedy and global; run it
again after a small edit and every building can shift. So an edit never re-runs
the global solve. It rebuilds the occupancy from the other plots and re-solves
the single affected one against it, which is the same code path the solver
already takes for an incremental extension.

Three kinds of plot never move, and the distinction matters:

* **pinned** -- a human dragged it there. The solver preferring a spot two
  blocks over is not a reason to undo someone's deliberate decision.
* **placed** (applied or undone) -- it exists in the world. Its geometry is
  history, not a proposal.
* **active** (queued, generating, preview) -- work is in flight against those
  exact coordinates. Moving it would generate for one box and place in another.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import replace

from settlement_planner.placement import (
    Placement,
    TerrainFit,
    foundation_candidates,
    foundation_profile,
    place_plots,
)
from settlement_planner.program import RoadStyle
from settlement_planner.roads import (
    RoadSegment,
    route_from_cells,
    road_levels,
    route_via,
    segment_route,
)
from settlement_planner.service.models import (
    ACTIVE_STATUSES,
    PLACED_STATUSES,
    Plot,
    PlotKind,
    ResolvedEntrance,
    RoadPoint,
)
from settlement_planner.site import Occupancy, Terrain

#: How close a dragged road end has to come to a doorway before it is taken
#: to mean that doorway. Two cells: near enough that nothing else is being
#: pointed at, far enough that a person does not have to hit one block.
ROAD_SNAP = 2


class PlanningError(ValueError):
    """An edit that cannot be satisfied, with a reason a user can act on."""


class Collision(PlanningError):
    """The requested position overlaps other plots, named so the UI can show them."""

    def __init__(self, keys: list[str]) -> None:
        self.keys = list(keys)
        joined = ", ".join(self.keys)
        super().__init__(f"position overlaps {joined}")


def immovable(plot: Plot) -> bool:
    """Whether an automatic re-solve must leave this plot exactly where it is."""
    return (
        plot.pinned
        or plot.status in PLACED_STATUSES
        or plot.status in ACTIVE_STATUSES
    )


def solve_plan(terrain: Terrain, plots: list[Plot]) -> list[Plot]:
    """Place every movable plot, keeping the immovable ones exactly as they are.

    Immovable plots reserve their ground *first*, so the greedy pass sees them
    as existing structure rather than competing with them. The result is
    reproducible from the plot list alone, which is what makes a plan something
    you can re-derive rather than something you have to store the history of.
    """
    reserved = Occupancy.empty(terrain.shape)
    result: dict[str, Plot] = {}

    frozen = [plot for plot in plots if immovable(plot) and plot.placed]
    for plot in sorted(frozen, key=lambda item: item.key):
        _reserve(reserved, terrain, plot)
        result[plot.key] = plot

    movable = [plot for plot in plots if plot.key not in result]
    if movable:
        # A plot that is immovable but was never placed (a pinned insert that
        # failed to solve) still goes through the solver -- it has nothing to
        # protect yet.
        outcome = place_plots(
            terrain, [plot.to_request() for plot in movable], occupancy=reserved
        )
        placements = {placement.key: placement for placement in outcome.placements}
        rejections = {rejection.key: rejection.reason for rejection in outcome.rejected}
        for plot in movable:
            if plot.key in placements:
                result[plot.key] = plot.with_placement(placements[plot.key])
            else:
                result[plot.key] = plot.unplaced(
                    rejections.get(plot.key, "no position found")
                )

    # Input order is the plan's order and the UI's order; the solver's
    # priority sort must not leak out of it.
    return resolve_entrances(terrain, [result[plot.key] for plot in plots])


def solve_one(terrain: Terrain, plots: list[Plot], key: str) -> list[Plot]:
    """Re-solve exactly one plot against everything else, leaving the rest alone.

    This is what every draft edit ends with. Changing a prompt cannot move a
    building; changing its size can, but only that one.
    """
    target = _require(plots, key)
    reserved = _occupancy_excluding(terrain, plots, key)
    outcome = place_plots(terrain, [target.to_request()], occupancy=reserved)
    if outcome.placements:
        updated = target.with_placement(outcome.placements[0])
    else:
        reason = outcome.rejected[0].reason if outcome.rejected else "no position found"
        updated = target.unplaced(reason)
    # A re-solve is the solver's decision, so it drops the pin: the plot is no
    # longer where a human put it.
    updated = replace(updated, pinned=False)
    return resolve_entrances(
        terrain, [updated if plot.key == key else plot for plot in plots]
    )


def move_plot(
    terrain: Terrain, plots: list[Plot], key: str, centre: tuple[int, int]
) -> list[Plot]:
    """Put a plot at an exact world position, or refuse and say why.

    ``centre`` is the middle of the footprint, matching what an anchor means
    everywhere else and what dragging a rectangle on a map means to the person
    doing it.

    Deliberately exact rather than "near here": a drag is a decision, and a
    solver that quietly slid the building somewhere nearby would make the map
    lie about where the building is. If it does not fit, the caller gets the
    names of what it hit and can decide.
    """
    target = _require(plots, key)
    if immovable(target) and target.status in PLACED_STATUSES:
        raise PlanningError(f"plot {key} is {target.status} and exists in the world")
    if target.status in ACTIVE_STATUSES:
        raise PlanningError(f"plot {key} is {target.status}; cancel it before moving it")

    footprint = target.footprint
    origin_world = (centre[0] - footprint[0] // 2, centre[1] - footprint[1] // 2)
    cell = terrain.to_grid(origin_world)
    if not (
        0 <= cell[0] <= terrain.shape[0] - footprint[0]
        and 0 <= cell[1] <= terrain.shape[1] - footprint[1]
    ):
        raise PlanningError(
            f"a {footprint[0]}x{footprint[1]} plot at {origin_world} leaves the surveyed region"
        )

    surveyed = terrain.surveyed(footprint)
    if not bool(surveyed[cell[0], cell[1]]):
        raise PlanningError(
            "that ground is not surveyed; fly through it once so the plot can be designed for it"
        )

    hits = collisions(plots, key, origin_world, footprint)
    if hits:
        raise Collision(hits)

    if not bool(terrain.natural_ground(footprint)[cell[0], cell[1]]):
        raise PlanningError(
            "something is already built on that ground; the plot would be refused when it is placed"
        )

    foundation = foundation_profile(terrain, footprint)
    safe = foundation_candidates(
        foundation, footprint=footprint, building_height=int(target.size[1])
    )
    if not bool(safe[cell[0], cell[1]]):
        raise PlanningError(
            "that location needs more cut/fill than the current foundation seaming can handle"
        )
    water = float(terrain.water_fraction(footprint)[cell[0], cell[1]])
    fit = TerrainFit.from_foundation(
        foundation,
        cell,
        area=footprint[0] * footprint[1],
        water_fraction=water,
    )
    ground = fit.ground

    placement = Placement(
        key=key,
        origin=(origin_world[0], ground + 1, origin_world[1]),
        size=target.size,
        ground=ground,
        labels=target.labels,
        fit=fit,
    )
    moved = replace(
        target.with_placement(placement),
        # The anchor follows the drag, so a later automatic solve starts from
        # where the human wanted it rather than from the original wish.
        anchor=centre,
        pinned=True,
    )
    return resolve_entrances(
        terrain, [moved if plot.key == key else plot for plot in plots]
    )


def resolve_entrances(terrain: Terrain, plots: list[Plot]) -> list[Plot]:
    """Freeze one exact main entrance per placed building.

    Explicit facades are promises: if their selected opening cannot meet a road
    within the two-block earthwork envelope, the plot is reported unplaceable
    instead of silently moving the door. The raw portal column belongs to the
    building's terrain seam; reachability starts with the first road-owned step
    beyond it, where the ordinary one-block transition and two-block cut/fill
    limits apply. ``auto`` compares all facades and prefers the one nearest the
    rest of the settlement after terrain cost.

    Two kinds of building are not held to reachability:

    * one that stands over **water**, where the first step out of the door is a
      wet column. That is not a failed road, it is a jetty -- the router
      already spans a wet column at the incoming grade and the span becomes a
      bridge plot the draft stage designs. Dry facades still win outright, so a
      building at the waterline keeps its landward door;
    * one whose plot says ``connect=False`` -- a moored boat, an airship. It
      still gets a facade frozen, because the draft stage keeps an opening
      there either way, but nothing has to be able to walk up to it.

    Before this, both cases resolved to nothing and the plan could not be
    released at all.
    """
    buildings = [
        plot
        for plot in plots
        if plot.kind is PlotKind.BUILDING and plot.placed and plot.ground is not None
    ]
    updated: dict[str, Plot] = {}
    for plot in buildings:
        resolved = _resolve_entrance(terrain, plot, buildings)
        if resolved is None:
            side = plot.entrance.side
            updated[plot.key] = replace(
                plot,
                resolved_entrance=None,
                rejection=(
                    f"main entrance on {side} facade has no editable, reachable ground"
                    if side != "auto"
                    else "no facade has editable, reachable ground for a main entrance"
                ),
            )
        else:
            updated[plot.key] = replace(plot, resolved_entrance=resolved, rejection="")
    return [updated.get(plot.key, plot) for plot in plots]


def _resolve_entrance(
    terrain: Terrain, plot: Plot, buildings: list[Plot]
) -> ResolvedEntrance | None:
    sides = (
        (plot.entrance.side,)
        if plot.entrance.side != "auto"
        else ("north", "east", "south", "west")
    )
    peers = [other.centre for other in buildings if other.key != plot.key and other.centre]
    # Two tiers, not one score. A jetty is a whole extra build and a wet
    # approach costs no earthwork, so scoring them together would make the
    # water door look *cheaper* than the landward one and a lakeside cottage
    # would turn its back on the road.
    dry: list[tuple[float, str, int]] = []
    wet: list[tuple[float, str, int]] = []
    for side in sides:
        axis = int(plot.size[0] if side in {"north", "south"} else plot.size[2])
        offset = _aligned_offset(axis, plot.entrance.alignment)
        portal = _portal(plot, side, offset)
        cell = terrain.to_grid((portal[0], portal[2]))
        if not (0 <= cell[0] < terrain.shape[0] and 0 <= cell[1] < terrain.shape[1]):
            continue
        if plot.connect and not bool(terrain.road_editable[cell]):
            continue
        if not bool(terrain.known[cell]):
            continue
        nearest = (
            min(
                ((portal[0] - peer[0]) ** 2 + (portal[2] - peer[1]) ** 2) ** 0.5
                for peer in peers
            )
            if peers
            else 0.0
        )
        if not plot.connect:
            # Nothing has to reach it, so the ground beyond the door is not a
            # question. The facade still has to exist, and the nearest one to
            # the rest of the settlement is the one a person would use.
            dry.append((nearest, side, offset))
            continue
        approach = _entrance_approach(terrain, plot, side, cell)
        if approach is None:
            continue
        earthwork, climb, approach_cell = approach
        slope = int(terrain.slope()[approach_cell])
        score = nearest + 12.0 * earthwork + 4.0 * climb + 2.0 * slope
        over_water = bool(terrain.water[cell]) or bool(terrain.water[approach_cell])
        (wet if over_water else dry).append((score, side, offset))
    scored = dry or wet
    if not scored:
        return None
    _, side, offset = min(scored)
    return ResolvedEntrance(side=side, offset=offset)


def _entrance_approach(
    terrain: Terrain,
    plot: Plot,
    side: str,
    portal_cell: tuple[int, int],
) -> tuple[int, int, tuple[int, int]] | None:
    """Find the first legal road step out of a building's terrain seam.

    The raw survey height at the portal is not the finished threshold height:
    it lies inside the building's deterministic transition and is changed when
    the building is applied. Comparing that old column directly with the door
    plane falsely rejects a three-block hillside even though the road can leave
    it as door Y, Y-1, Y-2 over successive cells. The router uses the portal as
    an authoritative source grade and constrains the *next* cell, so entrance
    resolution mirrors that exact first transition here.
    """
    direction = {
        "north": (0, -1),
        "east": (1, 0),
        "south": (0, 1),
        "west": (-1, 0),
    }[side]
    cell = (portal_cell[0] + direction[0], portal_cell[1] + direction[1])
    if not (0 <= cell[0] < terrain.shape[0] and 0 <= cell[1] < terrain.shape[1]):
        return None
    if not bool(terrain.known[cell]) or not bool(terrain.road_editable[cell]):
        return None
    if bool(terrain.water[cell]):
        # A wet column is spanned at the incoming grade rather than filled --
        # exactly what `roads._candidate_grades` does with one -- so the deck
        # leaves the door level and the span becomes a bridge plot. No cut, no
        # climb, and the surveyed "surface" here is the bed, which is why it
        # must not be compared with the door plane at all.
        return (0, 0, cell)

    surface = int(terrain.surface[cell])
    door_grade = int(plot.ground)
    candidates = [
        grade
        for grade in range(surface - 2, surface + 3)
        if abs(grade - door_grade) <= 1
    ]
    if not candidates:
        return None
    grade = min(
        candidates,
        key=lambda candidate: (
            4 * abs(candidate - door_grade) + 3 * abs(candidate - surface),
            abs(candidate - door_grade),
            abs(candidate - surface),
            candidate,
        ),
    )
    return (abs(grade - surface), abs(grade - door_grade), cell)


def _aligned_offset(axis: int, alignment: str) -> int:
    if alignment == "left":
        return 1
    if alignment == "right":
        return max(1, axis - 2)
    return max(1, min(axis - 2, axis // 2))


def _portal(plot: Plot, side: str, offset: int) -> tuple[int, int, int]:
    assert plot.origin is not None and plot.ground is not None
    if side == "north":
        return (plot.origin[0] + offset, plot.ground, plot.origin[2] - 1)
    if side == "east":
        return (plot.origin[0] + plot.size[0], plot.ground, plot.origin[2] + offset)
    if side == "south":
        return (plot.origin[0] + offset, plot.ground, plot.origin[2] + plot.size[2])
    return (plot.origin[0] - 1, plot.ground, plot.origin[2] + offset)


def collisions(
    plots: list[Plot],
    key: str,
    origin_world: tuple[int, int],
    footprint: tuple[int, int],
) -> list[str]:
    """Which other plots a footprint at ``origin_world`` would overlap.

    The rule matches the solver's: a candidate's raw footprint must not touch
    another plot's footprint *plus that plot's own clearance*. Using each plot's
    own margin -- rather than a symmetric gap -- is what keeps a hand-placed
    building and a solved one obeying the same spacing.
    """
    low_x, low_z = origin_world
    high_x, high_z = low_x + footprint[0], low_z + footprint[1]
    hits: list[str] = []
    for other in plots:
        if other.key == key or not other.placed:
            continue
        margin = int(other.clearance)
        other_low_x = other.origin[0] - margin
        other_low_z = other.origin[2] - margin
        other_high_x = other.origin[0] + int(other.size[0]) + margin
        other_high_z = other.origin[2] + int(other.size[2]) + margin
        if (
            low_x < other_high_x
            and high_x > other_low_x
            and low_z < other_high_z
            and high_z > other_low_z
        ):
            hits.append(other.key)
    return hits


def _occupancy_excluding(terrain: Terrain, plots: list[Plot], key: str) -> Occupancy:
    reserved = Occupancy.empty(terrain.shape)
    for plot in sorted(plots, key=lambda item: item.key):
        if plot.key == key or not plot.placed:
            continue
        _reserve(reserved, terrain, plot)
    return reserved


def _reserve(reserved: Occupancy, terrain: Terrain, plot: Plot) -> None:
    reserved.reserve(
        plot.key,
        terrain.to_grid((plot.origin[0], plot.origin[2])),
        plot.footprint,
        margin=int(plot.clearance),
    )


def _require(plots: list[Plot], key: str) -> Plot:
    for plot in plots:
        if plot.key == key:
            return plot
    raise PlanningError(f"no plot named {key!r} in this plan")


__all__ = [
    "Collision",
    "PlanningError",
    "collisions",
    "immovable",
    "move_plot",
    "resolve_entrances",
    "solve_one",
    "solve_plan",
]


# ----------------------------------------------------------------- roads


def move_road(
    terrain: Terrain,
    plots: list[Plot],
    key: str,
    delta: tuple[int, int],
    style: RoadStyle,
) -> list[Plot]:
    """Slide one road plot, re-derived against the ground it lands on.

    A road is not a rectangle that can be translated. Its heights came from
    the terrain under its old line, and two blocks over the ground is a
    different shape: a path that stepped once now steps twice, a stair lands
    where a landing was, a shoulder runs off a bank. So the cells move and
    *everything else is worked out again* -- grades, slope blocks, widths, the
    box -- by the same code that derived them the first time.

    It stays one plot. A translation that would need the route cut into two
    boxes is refused rather than silently turned into two roads, because the
    plot being dragged has a build row, an undo record and a key that a person
    is looking at.

    The end nearest a doorway snaps onto it, which is what makes attaching and
    detaching a connection a drag rather than a form: pull the road away and
    the door is simply no longer on it, push it back and it lands exactly on
    the threshold instead of one block beside it.
    """
    target = _require(plots, key)
    if target.kind is not PlotKind.ROAD:
        raise PlanningError(f"plot {key} is a {target.kind}, not a road")
    _require_editable(target, "moved")
    if not target.road_cells:
        raise PlanningError(f"road {key} has no path; lay the roads again")

    delta = _snapped_delta(terrain, plots, target, delta)
    cells = [
        terrain.to_grid((cell[0] + delta[0], cell[1] + delta[1]))
        for cell in target.road_cells
    ]
    blocked = _road_obstacles(terrain, plots, key)
    for cell in cells:
        if not terrain.contains(cell):
            raise PlanningError("that path leaves the surveyed region")
        if cell in blocked:
            raise PlanningError("that path runs through a building")

    route = route_from_cells(terrain, cells, a=target.key, b=target.key)
    if route is None:
        raise PlanningError("the ground along that path is too steep for a road")
    segments = segment_route(terrain, route, style)
    if len(segments) != 1:
        raise PlanningError("that path is too long or too bent to stay one road plot")
    return [
        _with_segment(plot, segments[0]) if plot.key == key else plot for plot in plots
    ]


def add_road(
    terrain: Terrain,
    plots: list[Plot],
    points: list[tuple[int, int]],
    style: RoadStyle,
    *,
    key: str,
    plan_id: str,
    identify: Callable[[], str],
) -> list[Plot]:
    """Route one new road through the world points somebody drew.

    Chosen, not searched for: the points are where a person pointed, and each
    leg between two of them is the ordinary router. Two points leave the whole
    line to the router, which is what drawing a road used to mean; more of them
    are the shape of the road itself, and the router only has to get from one
    to the next -- around a building, up a hillside in legal steps, over ground
    that is actually there.

    Only the two ends attach to anything. A first or last point on or beside a
    placed building means that building's doorway, so drawing a road from a
    house to a well is the same gesture as drawing one between two spots of
    ground and gets its entrance connection for free. The points in between are
    left exactly where they were put: they are the drawing, and a waypoint that
    jumped to a door somebody was merely routing past would take the shape with
    it.

    Returned as however many plots the route needs, because a hand-drawn road
    across a valley is no more entitled to one apply box than a routed one is.
    """
    if len(points) < 2:
        raise PlanningError("a road needs at least two points")
    placed = [plot for plot in plots if plot.kind is PlotKind.BUILDING and plot.placed]
    footprints = {
        plot.key: ((plot.origin[0], plot.origin[2]), plot.footprint) for plot in placed
    }
    portals = {plot.key: plot.entrance_world for plot in placed if plot.entrance_world}
    first, first_key = _road_end(terrain, placed, portals, points[0])
    second, second_key = _road_end(terrain, placed, portals, points[-1])
    waypoints = [
        first,
        *(_ground_point(terrain, point) for point in points[1:-1]),
        second,
    ]
    if len({(x, z) for x, z, _ in waypoints}) < 2:
        raise PlanningError("a road needs two different ends")

    claimed = {
        terrain.to_grid(cell)
        for plot in plots
        if plot.kind is PlotKind.ROAD
        for cell in plot.road_cells
    }
    route = route_via(
        terrain,
        footprints,
        waypoints,
        portals=portals,
        width=int(style.width),
        claimed=claimed,
        # And at the height the roads that lie there hold (ct7): a main street
        # that shares a lane's cells shares its steps too.
        levels=laid_levels(terrain, plots),
        a=first_key or "here",
        b=second_key or "there",
    )
    if route is None:
        raise PlanningError(
            "no road can be built along those points"
            if len(waypoints) > 2
            else "no way through the surveyed ground between those points"
        )
    # A hand-drawn road never plans a bridge plot -- it is one road somebody
    # asked for, not a network being re-derived -- so every crossing on it is
    # the paver's. Without this the drawn line stops dead at the first water it
    # meets and nothing says why.
    route = replace(
        route,
        spans=tuple(replace(span, bridgeable=False) for span in route.spans),
    )
    segments = segment_route(terrain, route, style)
    if not segments:
        raise PlanningError("that route is entirely water or ravine; it needs a bridge")

    taken = {plot.key for plot in plots}
    added: list[Plot] = []
    for index, segment in enumerate(segments, start=1):
        name = key if len(segments) == 1 else f"{key}-{index}"
        while name in taken:
            name = f"{name}x"
        taken.add(name)
        added.append(
            _with_segment(
                Plot(
                    id=identify(),
                    plan_id=plan_id,
                    key=name,
                    prompt=f"path from {route.a} to {route.b}",
                    size=segment.size,
                    labels=("road",),
                    kind=PlotKind.ROAD,
                    pinned=True,
                    clearance=0,
                ),
                segment,
            )
        )
    return list(plots) + added


def laid_levels(terrain: Terrain, plots: list[Plot]) -> dict[tuple[int, int], int]:
    """Grid column -> the height the plan's road plots hold there, the first one's where two do."""
    levels: dict[tuple[int, int], int] = {}
    for plot in plots:
        if plot.kind is not PlotKind.ROAD or not plot.road_profile:
            continue
        points = plot.road_profile
        held = road_levels(
            [terrain.to_grid((point.x, point.z)) for point in points],
            [point.y for point in points],
            [max(1, int(point.width)) for point in points],
            [(str(point.shape), str(point.facing)) for point in points],
        )
        for column, level in held.items():
            levels.setdefault(column, level)
    return levels


def _with_segment(plot: Plot, segment: RoadSegment) -> Plot:
    """One plot carrying everything a freshly derived segment decided."""
    return replace(
        plot,
        size=segment.size,
        origin=segment.origin,
        ground=segment.ground_low,
        road_cells=segment.cells,
        road_profile=tuple(RoadPoint(*point) for point in segment.profile),
        status_detail="",
        rejection="",
    )


def _require_editable(plot: Plot, action: str) -> None:
    if plot.status in PLACED_STATUSES:
        raise PlanningError(f"plot {plot.key} is {plot.status} and exists in the world")
    if plot.status in ACTIVE_STATUSES:
        raise PlanningError(f"plot {plot.key} is {plot.status}; cancel it before it is {action}")


def _road_obstacles(terrain: Terrain, plots: list[Plot], key: str) -> set[tuple[int, int]]:
    """Every cell a road may not run through: the footprints that stand."""
    blocked: set[tuple[int, int]] = set()
    for plot in plots:
        if plot.key == key or plot.kind is not PlotKind.BUILDING or not plot.placed:
            continue
        low = terrain.to_grid((plot.origin[0], plot.origin[2]))
        for x in range(low[0], low[0] + int(plot.size[0])):
            for z in range(low[1], low[1] + int(plot.size[2])):
                blocked.add((x, z))
    return blocked


def _snapped_delta(
    terrain: Terrain, plots: list[Plot], target: Plot, delta: tuple[int, int]
) -> tuple[int, int]:
    """The drag, adjusted so a road end that came near a doorway lands on it."""
    doors = [
        plot.entrance_world
        for plot in plots
        if plot.kind is PlotKind.BUILDING and plot.placed and plot.entrance_world
    ]
    if not doors:
        return delta
    ends = (target.road_cells[0], target.road_cells[-1])
    best: tuple[int, tuple[int, int]] | None = None
    for end in ends:
        moved = (end[0] + delta[0], end[1] + delta[1])
        for door in doors:
            reach = max(abs(moved[0] - door[0]), abs(moved[1] - door[2]))
            if reach > ROAD_SNAP:
                continue
            candidate = (door[0] - end[0], door[2] - end[1])
            if best is None or reach < best[0]:
                best = (reach, candidate)
    return best[1] if best else delta


def _ground_point(
    terrain: Terrain, point: tuple[int, int]
) -> tuple[int, int, int]:
    """A point of a drawn road that is ground and nothing else."""
    cell = terrain.to_grid(point)
    if not terrain.contains(cell):
        raise PlanningError("that point is outside the surveyed region")
    if not bool(terrain.known[cell]):
        raise PlanningError("that ground has not been surveyed yet")
    return (cell[0], cell[1], int(terrain.surface[cell]))


def _road_end(
    terrain: Terrain,
    placed: list[Plot],
    portals: dict[str, tuple[int, int, int]],
    point: tuple[int, int],
) -> tuple[tuple[int, int, int], str]:
    """One end of a hand-drawn road: a doorway if it is near one, else ground."""
    for plot in placed:
        low = (plot.origin[0], plot.origin[2])
        high = (low[0] + int(plot.size[0]) - 1, low[1] + int(plot.size[2]) - 1)
        near = (
            low[0] - ROAD_SNAP <= point[0] <= high[0] + ROAD_SNAP
            and low[1] - ROAD_SNAP <= point[1] <= high[1] + ROAD_SNAP
        )
        if near and plot.key in portals:
            world_x, grade, world_z = portals[plot.key]
            cell = terrain.to_grid((world_x, world_z))
            if terrain.contains(cell):
                return ((cell[0], cell[1], int(grade)), plot.key)
    return (_ground_point(terrain, point), "")
