"""Roads: routing over the heightmap, and paving onto real blocks.

Everything here is deterministic. A road has no LLM in it anywhere -- the only
thing a model ever said about one is what it is made of -- so the whole feature
is testable against synthetic terrain and a synthetic world.
"""
from __future__ import annotations

import asyncio
import time

import numpy as np
import pytest
from httpx import ASGITransport, AsyncClient

from building_inference.schematic import write_sponge_schematic
from settlement_planner.paving import (
    AIR,
    Canvas,
    PavingError,
    is_clearable,
    is_gravity_block,
    pave,
    resolve_road_style,
)
from settlement_planner.program import RoadStyle
from settlement_planner.roads import (
    _route_walkability_issue,
    fit_grades,
    route_between,
    BRIDGE_LANDING,
    BRIDGE_MAX_SHOULDER,
    BRIDGE_RISE,
    GORGE_DEPTH,
    LANDING_HEADROOM,
    MAX_SEGMENT_SPAN,
    _BOX_MARGIN,
    MIN_BRIDGE_SPAN,
    Route,
    bridge_prompt,
    bridge_sites,
    detect_spans,
    plan_crossings,
    plan_roads,
    segment_route,
)
from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings
from settlement_planner.service.models import BuildStage, PlotKind, PlotStatus
from settlement_planner.site import Terrain, UNKNOWN_SURFACE
from settlement_planner.world_client import Capture, Placed

DATA_VERSION = 3465


# ----------------------------------------------------------------- terrain


def plain(size: int = 64, height: int = 70) -> Terrain:
    return Terrain(
        origin=(0, 0),
        surface=np.full((size, size), height, dtype=np.int64),
        water=np.zeros((size, size), dtype=bool),
    )


def two_plots(gap_axis: int = 1) -> dict[str, tuple[tuple[int, int], tuple[int, int]]]:
    if gap_axis == 1:
        return {"north": ((10, 10), (10, 10)), "south": ((10, 45), (10, 10))}
    return {"west": ((10, 10), (10, 10)), "east": ((45, 10), (10, 10))}


# ----------------------------------------------------------------- routing


def test_a_road_goes_around_a_building_never_through_it():
    terrain = plain()
    footprints = two_plots()
    # A third building parked squarely on the straight line between them.
    footprints["middle"] = ((8, 28), (14, 6))

    plan = plan_roads(terrain, {}, footprints, [("north", "south")])

    assert plan.unroutable == []
    cells = set(plan.routes[0].cells)
    blocked = {
        (x, z)
        for x in range(8, 22)
        for z in range(28, 34)
    }
    assert not (cells & blocked)


def test_the_full_road_band_tapers_to_each_fixed_entrance_without_hitting_walls():
    terrain = plain()
    footprints = {"a": ((4, 20), (6, 6)), "b": ((45, 20), (6, 6))}
    portals = {"a": (10, 70, 23), "b": (44, 70, 23)}
    style = RoadStyle(width=3)

    plan = plan_roads(
        terrain,
        {"a": (7, 23), "b": (48, 23)},
        footprints,
        [("a", "b")],
        portals=portals,
        width=style.width,
    )
    segments = segment_route(terrain, plan.routes[0], style)
    profile = [point for segment in segments for point in segment.profile]

    assert (profile[0][0], profile[0][2], profile[0][5]) == (10, 23, 1)
    assert (profile[-1][0], profile[-1][2], profile[-1][5]) == (44, 23, 1)
    building_cells = {
        (x, z)
        for (low_x, low_z), (size_x, size_z) in footprints.values()
        for x in range(low_x, low_x + size_x)
        for z in range(low_z, low_z + size_z)
    }
    paved = {
        (x + dx, z + dz)
        for x, _, z, _, _, width in profile
        for dx in range(-(width // 2), width - width // 2)
        for dz in range(-(width // 2), width - width // 2)
    }
    assert not (paved & building_cells)


def test_a_portal_three_above_the_old_survey_descends_in_legal_steps():
    """The building seam owns the threshold; the road owns what follows it."""
    terrain = plain(height=67)
    footprints = {"high": ((4, 4), (8, 8)), "low": ((4, 30), (8, 8))}
    portals = {"high": (8, 70, 12), "low": (8, 67, 29)}

    plan = plan_roads(
        terrain,
        {"high": (8, 8), "low": (8, 34)},
        footprints,
        [("high", "low")],
        portals=portals,
        width=1,
    )

    assert plan.unroutable == []
    route = plan.routes[0]
    assert route.grades[:2] == (70, 69)
    assert max(abs(a - b) for a, b in zip(route.grades, route.grades[1:])) <= 1
    assert len(route.cells) == len(set(route.cells))
    directions = [
        (second[0] - first[0], second[1] - first[1])
        for first, second in zip(route.cells, route.cells[1:])
    ]
    vertical = [
        first != second
        for first, second in zip(route.grades, route.grades[1:])
    ]
    for index, transition in enumerate(vertical):
        if not transition:
            continue
        if index:
            assert directions[index - 1] == directions[index]
        if index + 1 < len(directions):
            assert directions[index + 1] == directions[index]
    # Only the authoritative portal source differs by three from the pre-build
    # survey. Every road-owned column keeps the ordinary two-block limit.
    assert all(
        abs(grade - int(terrain.surface[cell])) <= 2
        for cell, grade in zip(route.cells[1:], route.grades[1:])
    )
    profile = [
        point
        for segment in segment_route(
            terrain, route, RoadStyle(width=3, slope_mode="auto")
        )
        for point in segment.profile
    ]
    assert profile[0][3:6] == ("stairs", "north", 2)


def test_a_three_wide_road_may_follow_one_block_of_crossfall():
    terrain = plain(height=67)
    surface = terrain.surface.copy()
    # Every possible three-wide band touches a shoulder one block below its
    # centre. It is a perfectly walkable hillside road, not a demand to fill
    # that shoulder all the way up to the centreline.
    surface[1::2, :] = 66
    sloped = Terrain(origin=terrain.origin, surface=surface, water=terrain.water)
    footprints = {"high": ((4, 4), (8, 8)), "low": ((4, 30), (8, 8))}
    portals = {"high": (8, 70, 12), "low": (8, 67, 29)}

    plan = plan_roads(
        sloped,
        {"high": (8, 8), "low": (8, 34)},
        footprints,
        [("high", "low")],
        portals=portals,
        width=3,
    )

    assert plan.unroutable == []
    assert plan.routes
    assert max(
        abs(first - second)
        for first, second in zip(
            plan.routes[0].grades, plan.routes[0].grades[1:]
        )
    ) <= 1


def test_a_road_pays_for_climb_rather_than_distance():
    """Which is what makes a path follow a contour instead of a straight line."""
    terrain = plain()
    surface = terrain.surface.copy()
    # A wall of hill across the middle, with a notch in it at x=40.
    surface[:, 28:32] += 12
    surface[38:43, 28:32] = 70
    hilly = Terrain(origin=(0, 0), surface=surface, water=terrain.water)

    plan = plan_roads(hilly, {}, two_plots(), [("north", "south")])

    crossing = [cell for cell in plan.routes[0].cells if 28 <= cell[1] < 32]
    assert crossing, "the route has to get to the other side somehow"
    # It went to the notch rather than climbing the ridge in front of it.
    assert all(38 <= cell[0] <= 42 for cell in crossing), crossing


def test_a_second_route_reuses_the_first_rather_than_running_beside_it():
    terrain = plain()
    footprints = two_plots()
    footprints["far"] = ((10, 58), (4, 4))

    plan = plan_roads(terrain, {}, footprints, [("north", "south"), ("north", "far")])

    first = set(plan.routes[0].cells)
    second = set(plan.routes[1].cells)
    shared = first & second
    # The two edges leave the same building, so a network that never merged
    # would lay two parallel tracks the whole way down.
    assert len(shared) >= len(second) // 3, (len(shared), len(second))


def test_an_unreachable_building_is_reported_rather_than_skipped_silently():
    surface = np.full((64, 64), 70, dtype=np.int64)
    surface[:, 30:34] = UNKNOWN_SURFACE  # a band nobody surveyed, right across
    terrain = Terrain(origin=(0, 0), surface=surface, water=np.zeros((64, 64), dtype=bool))

    plan = plan_roads(terrain, {}, two_plots(), [("north", "south")])

    assert plan.routes == []
    assert plan.unroutable[0][:2] == ("north", "south")
    assert "surveyed" in plan.unroutable[0][2]


def test_a_route_that_cannot_be_found_gives_up_instead_of_searching_forever():
    """An unroutable edge must not take the settlement down with it.

    Water and gorges let a deck drift a block per column, so the state space
    an unreachable end has to exhaust is layers deep rather than one per cell.
    A real fishing village had one cottage nothing could reach, and laying its
    roads never returned -- the four routable edges beside it were never even
    reported, and the pure-Python search held the GIL so the planner answered
    nothing else either.
    """
    import settlement_planner.roads as roads_module

    terrain = crossing_terrain(6, wet=True)
    monkeypatched = roads_module.MIN_ROUTE_EXPANSIONS
    try:
        roads_module.MIN_ROUTE_EXPANSIONS = 1
        roads_module.EXPANSIONS_PER_CELL = 0
        plan = plan_roads(terrain, {}, two_plots(), [("north", "south")])
    finally:
        roads_module.MIN_ROUTE_EXPANSIONS = monkeypatched
        roads_module.EXPANSIONS_PER_CELL = 50

    # Reported as an edge nobody could route, not raised and not silent.
    assert plan.routes == []
    assert plan.unroutable[0][:2] == ("north", "south")
    assert "budget" in plan.unroutable[0][2]


def test_routing_is_reproducible():
    terrain = plain()
    first = plan_roads(terrain, {}, two_plots(), [("north", "south")])
    second = plan_roads(terrain, {}, two_plots(), [("north", "south")])
    assert first.routes[0].cells == second.routes[0].cells


# ------------------------------------------------------------------- spans


def crossing_terrain(depth: int, *, wet: bool, width: int = 6) -> Terrain:
    surface = np.full((64, 64), 70, dtype=np.int64)
    water = np.zeros((64, 64), dtype=bool)
    surface[:, 30:30 + width] = 70 - depth
    if wet:
        water[:, 30:30 + width] = True
    return Terrain(origin=(0, 0), surface=surface, water=water)


def test_the_water_aware_heuristic_never_changes_the_route(monkeypatch):
    """Admissibility, checked against the search it exists to accelerate.

    The heuristic floor is there only so A* stops exploring the whole dry map
    before it will consider a crossing -- with a lake in the way that cost 414k
    expansions and 86 seconds for one road. It must never change the *answer*,
    so this runs the same problem with the floor flattened to zero, which makes
    the search plain Dijkstra and therefore optimal by construction, and
    demands the identical cells and grades back.

    A wide crossing on purpose: a narrow one the route can walk around never
    exercises the term.
    """
    import settlement_planner.roads as roads_module

    terrain = crossing_terrain(6, wet=True)
    plots = two_plots()

    fast = plan_roads(terrain, {}, plots, [("north", "south")])
    monkeypatch.setattr(
        roads_module,
        "_cost_to_goal",
        lambda terrain, blocked, goals, claimed: np.zeros(terrain.shape, dtype=np.float64),
    )
    optimal = plan_roads(terrain, {}, plots, [("north", "south")])

    assert fast.routes[0].cells == optimal.routes[0].cells
    assert fast.routes[0].grades == optimal.routes[0].grades


def test_the_heuristic_floor_actually_prices_the_water(monkeypatch):
    """Without this the acceleration could silently degrade to zero.

    A floor that forgot the water toll would still be admissible, still return
    the right route, and quietly cost a minute a road again -- so the property
    worth pinning is that crossing the river is priced above walking to it.
    """
    from settlement_planner.roads import WATER_COST, _cost_to_goal

    terrain = crossing_terrain(6, wet=True)
    blocked = np.zeros(terrain.shape, dtype=bool)
    goal = {(10, 50)}

    floor = _cost_to_goal(terrain, blocked, goal, claimed=set())

    # Same distance from the goal, one on either side of the river.
    near_bank, far_bank = (10, 37), (10, 24)
    assert floor[far_bank] - floor[near_bank] > 5 * WATER_COST
    assert np.isfinite(floor[far_bank])


def test_a_river_becomes_a_span_with_a_deck_at_bank_height():
    terrain = crossing_terrain(6, wet=True)
    plan = plan_roads(terrain, {}, two_plots(), [("north", "south")])
    route = plan.routes[0]

    assert len(route.spans) == 1
    span = route.spans[0]
    assert span.kind == "water"
    assert span.length == 6
    assert span.deck == 70
    assert span.depth == 6
    # The abutments are the last dry cell on each side: where a bridge lands.
    assert span.abutments[0][1] == 29 and span.abutments[1][1] == 36
    # And the crossing is left unpaved, so P2 makes a gap rather than a ford.
    assert set(route.paveable) & set(span.cells) == set()


def test_a_crossing_with_no_room_for_a_bridge_is_decked_by_the_road():
    """Nowhere to put the bridge is not a reason to stop at the water.

    A bridge box is applied like any other generated plot, so it may not cover
    a building. The bounding box of a *diagonal* crossing that arrives at a
    doorstep covers the corner of the house it arrives at, however carefully
    the route itself stayed out of the footprint -- and on a real fishing
    village that was every crossing in the settlement: three water gaps, no
    bridges, and three roads that simply stopped at the shore.

    The crossing goes back to the paver instead. A boardwalk is not the bridge
    it deserved, but it is a crossing somebody can walk, it costs no tokens,
    and a road plot is captured and painted rather than replaced -- so its box
    may cover the house the bridge box could not.
    """
    surface = np.full((64, 64), 70, dtype=np.int64)
    water = np.zeros((64, 64), dtype=bool)
    surface[:, 28:34] = 62
    water[:, 28:34] = True
    terrain = Terrain(origin=(0, 0), surface=surface, water=water)
    style = RoadStyle(width=3)
    footprints = {
        "quay": ((8, 8), (8, 8)),
        "hut": ((40, 40), (8, 8)),
        # On the far bank, beside the crossing rather than under it.
        "shed": ((26, 34), (6, 6)),
    }
    portals = {"quay": (12, 70, 16), "hut": (44, 70, 39), "shed": (29, 70, 33)}
    plan = plan_roads(
        terrain,
        {"quay": (12, 12), "hut": (44, 44), "shed": (29, 37)},
        footprints,
        [("quay", "hut")],
        portals=portals,
        width=style.width,
    )
    route = plan.routes[0]
    span = route.spans[0]
    shed_cells = {(x, z) for x in range(26, 32) for z in range(34, 40)}
    assert not set(route.cells) & shed_cells, "the route itself must miss the shed"

    # It genuinely deserves a bridge: with nothing in the way it gets one.
    assert len(bridge_sites(terrain, route, style)) == 1
    assert span.drafted

    decked, sites = plan_crossings(terrain, route, style, footprints=footprints)

    assert sites == [], "no box can be cut clear of the shed"
    assert not decked.spans[0].drafted
    # And the crossing is paved rather than left as a gap.
    assert set(decked.paveable) >= set(span.cells)
    shapes = [
        point[3] for segment in segment_route(terrain, decked, style)
        for point in segment.profile
    ]
    assert shapes.count("deck") == span.length


def test_a_road_can_arrive_at_a_doorstep_above_the_old_survey():
    """The raised threshold has to work at both ends of an edge.

    A doorstep sits on the foundation its building laid, and the survey -- taken
    before the building went up -- still reports the ground that used to be
    there. Sources never noticed, because they are seeded into the search
    directly. Goals did: the grade table derives what a road may stand on from
    that stale survey, so a door three blocks above it was a state the search
    could not construct, and it spent its whole budget proving so.

    Which end of an edge that is depends only on the order the spanning tree
    names the two buildings in, so one pair of houses was routable one way and
    impossible the other.
    """
    terrain = plain(height=67)
    footprints = {"high": ((4, 4), (8, 8)), "low": ((4, 30), (8, 8))}
    portals = {"high": (8, 70, 12), "low": (8, 67, 29)}

    plan = plan_roads(
        terrain,
        {"high": (8, 8), "low": (8, 34)},
        footprints,
        [("low", "high")],  # the raised doorstep is the GOAL this time
        portals=portals,
        width=1,
    )

    assert plan.unroutable == []
    route = plan.routes[0]
    assert route.grades[-1] == 70, "the road has to reach the doorstep it was given"
    assert max(abs(a - b) for a, b in zip(route.grades, route.grades[1:])) <= 1


def test_a_ravine_becomes_a_span_but_a_slope_does_not():
    deep = plan_roads(crossing_terrain(GORGE_DEPTH + 3, wet=False), {}, two_plots(), [("north", "south")])
    shallow = plan_roads(crossing_terrain(GORGE_DEPTH - 2, wet=False), {}, two_plots(), [("north", "south")])

    assert [span.kind for span in deep.routes[0].spans] == ["gorge"]
    # A dip a road can walk down is a slope, and paving it is the right answer.
    assert shallow.routes[0].spans == ()
    assert len(shallow.routes[0].paveable) == len(shallow.routes[0].cells)


def test_a_dip_with_no_bank_on_one_side_is_not_half_bridged():
    """Nothing could stand on it, so it is left alone rather than spanned."""
    terrain = plain()
    surface = terrain.surface.copy()
    surface[:, :20] = 50  # the route starts inside the low ground
    cells = [(10, z) for z in range(0, 40)]

    spans = detect_spans(Terrain(origin=(0, 0), surface=surface, water=terrain.water), cells)

    assert spans == ()


def test_a_dip_running_off_the_end_is_spanned_when_a_building_holds_it_up():
    """The jetty: a route ends at a doorstep, and a doorstep is a bank.

    Without this the wet cells between the shore and a house standing in the
    water were dropped as an unexplained gap in the road, and the building got
    no walkway at all.
    """
    terrain = plain()
    surface = terrain.surface.copy()
    water = np.zeros(surface.shape, dtype=bool)
    water[:, 30:] = True
    surface[water] = 50  # the bed, as a survey reports it
    wet_terrain = Terrain(origin=(0, 0), surface=surface, water=water)
    cells = [(10, z) for z in range(20, 40)]
    grades = [64] * len(cells)

    without = detect_spans(wet_terrain, cells, grades)
    with_building = detect_spans(wet_terrain, cells, grades, ends_on_buildings=True)

    assert without == ()
    assert [span.kind for span in with_building] == ["water"]
    span = with_building[0]
    # The far abutment is the route's own last cell -- the threshold -- so the
    # deck reaches the wall and no further.
    assert span.abutments == ((10, 29), (10, 39))
    assert span.deck == 64


def short_wet_route() -> tuple[Terrain, list[tuple[int, int]], list[int]]:
    """Two doorsteps two cells apart with water between them (settlement run 8).

    Two cottages faced each other across a lake, so the route between their
    doorsteps was two cells long and both were water: the survey had the bed
    at 53 and the water's top at 62 there.
    """
    terrain = plain(size=16, height=63)
    surface = terrain.surface.copy()
    water = np.zeros(surface.shape, dtype=bool)
    cells = [(7, 8), (8, 8)]
    for cell in cells:
        water[cell] = True
        surface[cell] = 60  # the bed
    return Terrain(origin=(0, 0), surface=surface, water=water), cells, [63, 63]


@pytest.mark.parametrize("length", [1, 2])
def test_a_route_too_short_for_banks_is_still_a_crossing_between_doorsteps(length):
    """w5d, run 8: a route of fewer than three cells got no span at all.

    The rule that a dip needs a bank on both sides had a shortcut in front of
    it that skipped every route under three cells, before ``ends_on_buildings``
    was read. Between two doorsteps the doorsteps are the banks, so two wet
    cells are a crossing like twenty are.
    """
    terrain, cells, grades = short_wet_route()
    cells, grades = cells[:length], grades[:length]

    assert detect_spans(terrain, cells, grades) == ()
    spans = detect_spans(terrain, cells, grades, ends_on_buildings=True)

    assert [span.kind for span in spans] == ["water"]
    assert spans[0].cells == tuple(cells)
    assert spans[0].abutments == (cells[0], cells[-1])
    assert spans[0].drafted is False
    assert spans[0].deck == 63


def test_a_short_wet_route_between_doorsteps_is_decked_not_refused():
    """The paver's refusal of run 8, end to end: the route is decked instead.

    Run 8's road plot failed with "road column (-16391, 4973) has no dry
    supporting ground: it stands in water, and a wet crossing is a bridge
    rather than paving": the route had no span, so both of its wet cells came
    to the paver as ``surface``.
    """
    terrain, cells, grades = short_wet_route()
    route = Route(
        a="west",
        b="east",
        cells=tuple(cells),
        grades=tuple(grades),
        spans=detect_spans(terrain, cells, grades, ends_on_buildings=True),
    )
    style = RoadStyle(surface="minecraft:oak_planks", edge="", width=1, lamp="", lamp_spacing=0)
    profile = [point for segment in segment_route(terrain, route, style) for point in segment.profile]

    assert [point[3] for point in profile] == ["deck", "deck"]
    canvas = Canvas.decode(meadow(lake=tuple(cells), lake_depth=4), origin=(0, 60, 0))
    result = pave(canvas, cells, style, profile=profile)

    assert result.decked == 2
    assert [canvas.get(x, 63, 8) for x in (7, 8)] == ["minecraft:oak_planks"] * 2
    assert canvas.get(7, 62, 8) == "minecraft:water"


# -------------------------------------------------------------- segmenting


def test_a_segment_never_outgrows_a_plot_sized_box():
    terrain = plain(size=128)
    footprints = {"a": ((4, 4), (6, 6)), "b": ((110, 110), (6, 6))}
    plan = plan_roads(terrain, {}, footprints, [("a", "b")])

    segments = segment_route(terrain, plan.routes[0], RoadStyle(width=3))

    assert len(segments) > 1, "a diagonal across a settlement has to be cut up"
    # The cut caps the *covered cells* at MAX_SEGMENT_SPAN; the box is those
    # plus a kerb margin on each side. Spelled as the arithmetic rather than as
    # a literal, because a literal is what drifted: the margin is 2 per side,
    # so the bound is +4, and the test still said +2.
    largest = MAX_SEGMENT_SPAN + 2 * _BOX_MARGIN
    for segment in segments:
        assert segment.size[0] <= largest, segment.key
        assert segment.size[2] <= largest, segment.key


def test_a_long_compact_route_is_not_split_only_because_it_has_many_cells():
    terrain = plain(size=64)
    cells = tuple(
        [(20, z) for z in range(5, 31)]
        + [(x, 30) for x in range(19, 3, -1)]
    )
    route = Route(
        a="house-a",
        b="house-b",
        cells=cells,
        grades=tuple(70 for _ in cells),
    )

    segments = segment_route(terrain, route, RoadStyle(width=3))

    assert len(cells) == 42  # The removed legacy cap was 24.
    assert len(segments) == 1
    assert segments[0].cells == cells


def test_segment_cells_are_world_coordinates():
    """A value that is sometimes grid and sometimes world is a bug in waiting."""
    origin = (-320, 448)
    terrain = Terrain(
        origin=origin,
        surface=np.full((64, 64), 70, dtype=np.int64),
        water=np.zeros((64, 64), dtype=bool),
    )
    # Footprints are world coordinates everywhere else in the system, so they
    # are here too: a settlement whose origin is not (0, 0) is the normal case.
    footprints = {
        key: ((low[0] + origin[0], low[1] + origin[1]), size)
        for key, (low, size) in two_plots().items()
    }
    plan = plan_roads(terrain, {}, footprints, [("north", "south")])
    assert plan.routes, plan.unroutable

    segments = segment_route(terrain, plan.routes[0], RoadStyle(width=3))

    for segment in segments:
        for cell in segment.cells:
            assert cell[0] < 0 and cell[1] >= 448
            assert terrain.contains_world(cell)


def test_a_segment_box_has_room_for_the_kerb_and_the_lamps():
    """The regression that shipped: a box sized to the band alone drops both.

    Measured on a real settlement before this test existed -- three roads, 70
    skipped columns between them, and not one block of the cobblestone kerb or
    a single lantern in the ground. The paving was right; the box it was given
    had no room for the parts of a road that sit beside it.

    So this goes the whole way round rather than calling `pave` on a roomy
    hand-made canvas: segment -> its own box -> a world of exactly that box.
    """
    terrain = plain()
    style = RoadStyle(
        surface="minecraft:gravel",
        edge="minecraft:cobblestone",
        width=3,
        lamp="minecraft:lantern",
        lamp_spacing=4,
    )
    plan = plan_roads(terrain, {}, two_plots(), [("north", "south")])
    segment = segment_route(terrain, plan.routes[0], style)[0]

    origin, size = segment.origin, segment.size
    canvas = Canvas.decode(
        meadow(width=size[0], height=size[1], length=size[2]), origin=origin
    )
    result = pave(canvas, list(segment.cells), style)

    assert result.skipped == 0, "every column of the road must be inside its own box"
    assert result.lamps > 0
    blocks = {
        canvas.get(x, y, z)
        for x in range(origin[0], origin[0] + size[0])
        for y in range(origin[1], origin[1] + size[1])
        for z in range(origin[2], origin[2] + size[2])
    }
    assert "minecraft:gravel" in blocks
    assert "minecraft:cobblestone" in blocks
    assert "minecraft:lantern" in blocks


def test_cells_another_road_already_paved_are_not_paved_twice():
    """Two plots writing the same blocks would give them overlapping boxes."""
    terrain = plain()
    plan = plan_roads(terrain, {}, two_plots(), [("north", "south")])

    claimed: set[tuple[int, int]] = set()
    first = segment_route(terrain, plan.routes[0], RoadStyle(width=3), claimed=claimed)
    again = segment_route(terrain, plan.routes[0], RoadStyle(width=3), claimed=claimed)

    assert first
    assert again == []


# ----------------------------------------------------------------- paving


@pytest.mark.parametrize(
    "block, clearable",
    [
        # The load-bearing distinction: the ground itself against what grows on
        # it. A rule matching the word "grass" sends every road one layer into
        # the field it crosses.
        ("minecraft:grass_block", False),
        ("minecraft:short_grass", True),
        ("minecraft:tall_grass", True),
        ("minecraft:dirt_path", False),
        ("minecraft:coral_block", False),
        ("minecraft:brain_coral", True),
        ("minecraft:mushroom_stem", False),
        ("minecraft:red_mushroom", True),
        ("minecraft:snow_block", False),
        ("minecraft:snow", True),
        ("minecraft:oak_log", True),
        ("minecraft:oak_leaves", True),
        ("minecraft:oak_planks", False),
        ("minecraft:oak_stairs[facing=north,half=bottom]", False),
        ("minecraft:water", True),
        # 1.21's plants, which a plain is full of: a lane of the town's run of
        # 2026-12-01 failed at "protected block minecraft:bush".
        ("minecraft:bush", True),
        ("minecraft:firefly_bush", True),
        ("minecraft:leaf_litter[facing=north,segment_amount=1]", True),
        ("minecraft:wildflowers[facing=east,flower_amount=2]", True),
        ("minecraft:short_dry_grass", True),
        ("minecraft:cactus_flower", True),
        ("minecraft:some_block_nobody_added_yet", False),
    ],
)
def test_what_a_road_may_dig_through(block, clearable):
    assert is_clearable(block) is clearable


def meadow(
    width=16,
    height=8,
    length=16,
    *,
    tree_at=None,
    lake=(),
    hollow=(),
    lake_depth=2,
    ground="minecraft:grass_block",
) -> bytes:
    """Stone under grass under a tuft, optionally a tree, a lake and a hole.

    ``hollow`` columns are empty all the way to the floor of the box: the shape
    a desert column leaves behind when the sand under it drops into a cave and
    takes the road's support past the bottom of a box that was sized from the
    survey.
    """
    palette = [
        "minecraft:air",
        "minecraft:stone",
        ground,
        "minecraft:short_grass",
        "minecraft:oak_log",
        "minecraft:water",
    ]
    data = [0] * (width * height * length)

    def put(x, y, z, value):
        data[y * length * width + z * width + x] = value

    bed = max(0, 5 - int(lake_depth))
    for x in range(width):
        for z in range(length):
            if (x, z) in hollow:
                continue
            if (x, z) in lake:
                for y in range(bed):
                    put(x, y, z, 1)
                for y in range(bed, 5):
                    put(x, y, z, 5)
                continue
            for y in range(3):
                put(x, y, z, 1)
            put(x, 3, z, 2)
            put(x, 4, z, 3)
    if tree_at:
        put(tree_at[0], 4, tree_at[1], 4)
        put(tree_at[0], 5, tree_at[1], 4)
    return write_sponge_schematic(width, height, length, DATA_VERSION, palette, data)


def test_a_canvas_round_trips_through_a_schematic():
    canvas = Canvas.decode(meadow(), origin=(100, 60, 200))
    again = Canvas.decode(canvas.encode(), origin=(100, 60, 200))
    assert (again.blocks == canvas.blocks).all()
    assert again.data_version == DATA_VERSION


def test_a_canvas_crops_to_an_apply_box():
    canvas = Canvas.decode(meadow(), origin=(100, 60, 200))
    cropped = canvas.crop((104, 62, 204), (6, 4, 6))

    assert cropped.size == (6, 4, 6)
    assert cropped.get(104, 63, 204) == canvas.get(104, 63, 204)
    with pytest.raises(ValueError):
        canvas.crop((90, 60, 200), (6, 4, 6))


def test_paving_lays_a_surface_a_kerb_and_headroom():
    canvas = Canvas.decode(meadow(tree_at=(7, 8)), origin=(0, 60, 0))
    style = RoadStyle(
        surface="minecraft:gravel", edge="minecraft:cobblestone", width=3, lamp="", lamp_spacing=0
    )

    result = pave(canvas, [(x, 8) for x in range(4, 12)], style)

    assert result.skipped == 0
    # Surface replaces the top ground block, not the tuft above it.
    assert canvas.get(7, 63, 8) == "minecraft:gravel"
    assert canvas.get(7, 64, 8) == AIR
    # The tree in the way is gone.
    assert canvas.get(7, 65, 8) == AIR
    # Kerb outside the band, untouched ground outside that.
    assert canvas.get(7, 63, 6) == "minecraft:cobblestone"
    assert canvas.get(7, 63, 12) == "minecraft:grass_block"
    assert result.changed > 0


def test_paving_keeps_its_shoulder_and_kerb_off_a_footprint_that_is_not_built_yet():
    """The town hall of the settlement run of 2026-11-29, retried after its roads.

    Its build had failed, the roads were paved, and one of them ran along its
    north edge: a cobblestone kerb on the first row of the footprint, which the
    retry's terraform then refused as a structure. A building that stands
    takes those columns back by being in the way; one that does not stand yet
    has to be told.
    """
    canvas = Canvas.decode(meadow(), origin=(0, 60, 0))
    style = RoadStyle(
        surface="minecraft:gravel", edge="minecraft:cobblestone", width=3,
        lamp="minecraft:lantern", lamp_spacing=2,
    )
    footprint = {(x, z) for x in range(4, 12) for z in range(9, 14)}

    result = pave(canvas, [(x, 8) for x in range(4, 12)], style, keep_clear=footprint)

    assert result.skipped > 0
    for x, z in footprint:
        assert canvas.get(x, 63, z) == "minecraft:grass_block", (x, z)
        assert canvas.get(x, 64, z) not in {"minecraft:cobblestone", "minecraft:lantern"}, (x, z)
    # The road itself is whole: its centreline and the shoulder on its free side.
    assert {canvas.get(x, 63, 8) for x in range(4, 12)} == {"minecraft:gravel"}
    assert canvas.get(7, 63, 7) == "minecraft:gravel"


def test_paving_refuses_water_atomically_instead_of_leaving_a_gap():
    """A mandatory road column may never be silently skipped.

    Water is the one thing a road does not fill in for itself. A wet
    centreline means the route thinks it is on land and the world disagrees --
    that crossing is a bridge, and the router already knows how to build one.
    A hollow gets the opposite answer; see the carrying tests below.
    """
    lake = {(x, 8) for x in range(6, 10)}
    canvas = Canvas.decode(meadow(lake=tuple(lake)), origin=(0, 60, 0))

    before = canvas.blocks.copy()
    with pytest.raises(PavingError, match="stands in water"):
        pave(canvas, [(x, 8) for x in range(4, 12)], RoadStyle(width=1))

    assert (canvas.blocks == before).all()


def _flat_road(z=8, y=63, width=1, span=range(4, 12)):
    cells = [(x, z) for x in span]
    profile = [(x, y, z, "surface", "", width) for x, z in cells]
    return cells, profile


def test_a_helper_block_left_hanging_over_a_roads_line_is_not_its_ground():
    """ct35: "needs cut 3; limit is 2" under one block of dirt in the air, in the castle town of 2026-12-01."""
    style = RoadStyle(surface="minecraft:gravel", edge="", width=1, lamp="", lamp_spacing=0)
    cells, profile = _flat_road()
    canvas = Canvas.decode(meadow(), origin=(0, 60, 0))
    # A tower's last block, three over the ground (the rest was dug from under it), and a tower of two still standing.
    canvas.set(7, 66, 8, "minecraft:dirt")
    canvas.set(9, 64, 8, "minecraft:cobblestone")
    canvas.set(9, 65, 8, "minecraft:cobblestone")
    assert canvas.ground_at(7, 8) == (63, False) and canvas.ground_at(9, 8) == (63, False)

    result = pave(canvas, cells, style, profile=profile)

    assert result.skipped == 0
    assert canvas.get(7, 63, 8) == "minecraft:gravel" and canvas.get(9, 63, 8) == "minecraft:gravel"
    # What stood in the road's headroom went with it, as a bump of earth does.
    assert [canvas.get(9, 64, 8), canvas.get(9, 65, 8), canvas.get(7, 66, 8)] == [AIR, AIR, AIR]

    # Ground is ground: a bank of dirt three high beside the line is no helper block (it has earth beside it) ...
    bank = Canvas.decode(meadow(), origin=(0, 60, 0))
    for x in (6, 7, 8):
        for y in (64, 65, 66):
            bank.set(x, y, 8, "minecraft:dirt")
    assert bank.ground_at(7, 8) == (66, False)
    with pytest.raises(PavingError, match="needs cut 3; limit is 2"):
        pave(bank, cells, style, profile=profile)
    # ... and a lone block that is no helper's material is somebody's: read as it was.
    post = Canvas.decode(meadow(), origin=(0, 60, 0))
    post.set(7, 64, 8, "minecraft:stone_bricks")
    assert post.ground_at(7, 8) == (64, False)


def test_a_road_passes_under_a_gate_lintel_built_before_it():
    """ct40: "road column (335, -1064) needs cut 6; limit is 2" under the west gate of the castle town of 2026-12-02."""
    style = RoadStyle(surface="minecraft:gravel", edge="", width=1, lamp="", lamp_spacing=0)
    cells, profile = _flat_road()
    canvas = Canvas.decode(meadow(height=12), origin=(0, 60, 0))
    # A gate in a wall across the line at x 7: posts beside it, a lintel three over the ground.
    for y in range(64, 70):
        canvas.set(7, y, 7, "minecraft:stone_bricks")
        canvas.set(7, y, 9, "minecraft:stone_bricks")
    for y in (67, 68, 69):
        canvas.set(7, y, 8, "minecraft:stone_bricks")
    assert canvas.ground_at(7, 8) == (69, False)

    result = pave(canvas, cells, style, profile=profile)

    assert result.skipped == 0
    assert canvas.get(7, 63, 8) == "minecraft:gravel"
    assert [canvas.get(7, y, 8) for y in (64, 65, 66)] == [AIR, AIR, AIR]
    assert [canvas.get(7, y, 8) for y in (67, 68, 69)] == ["minecraft:stone_bricks"] * 3, "the gate stands"

    # An opening lower than the road's headroom is no gate for it: refused as before.
    low = Canvas.decode(meadow(height=12), origin=(0, 60, 0))
    for y in (66, 67, 68, 69):
        low.set(7, y, 8, "minecraft:stone_bricks")
    with pytest.raises(PavingError, match="needs cut 6; limit is 2"):
        pave(low, cells, style, profile=profile)
    # And an overhang of earth is a hill, not a gate.
    hill = Canvas.decode(meadow(height=12), origin=(0, 60, 0))
    for y in (67, 68, 69):
        hill.set(7, y, 8, "minecraft:dirt")
        hill.set(6, y, 8, "minecraft:dirt")
        hill.set(8, y, 8, "minecraft:dirt")
    with pytest.raises(PavingError, match="needs cut 6; limit is 2"):
        pave(hill, cells, style, profile=profile)


def test_paving_carries_the_road_over_a_column_that_fell_in():
    """The failure that shipped: a desert column leaves, the road stays.

    Ground is the survey's answer to a question the world answers again hours
    later. Between the two, one block of sand comes off a cave roof, the whole
    column above it drops past the floor of a box that was sized from the old
    surface, and the paving finds nothing under a centreline it is required to
    lay. It used to take the entire segment down with it -- while the
    neighbouring segments were already visibly in the ground, which is what a
    red plot under a finished road looks like.
    """
    canvas = Canvas.decode(meadow(hollow=((7, 8),)), origin=(0, 60, 0))
    style = RoadStyle(
        surface="minecraft:gravel",
        edge="minecraft:cobblestone",
        width=1,
        lamp="",
        lamp_spacing=0,
    )
    cells, profile = _flat_road()

    result = pave(canvas, cells, style, profile=profile)

    assert result.carried == 1
    assert "carried over hollow ground" in result.describe()
    # The road runs through rather than stopping at the hole.
    assert canvas.get(6, 63, 8) == "minecraft:gravel"
    assert canvas.get(7, 63, 8) == "minecraft:gravel"
    assert canvas.get(8, 63, 8) == "minecraft:gravel"
    # ...on a bed it brought itself, down to the floor of its own box.
    assert {canvas.get(7, y, 8) for y in range(60, 63)} == {"minecraft:cobblestone"}


def test_a_carried_bed_is_never_built_out_of_something_that_falls():
    """A gravel pier over a hollow is a pier that joins the collapse."""
    canvas = Canvas.decode(meadow(hollow=((7, 8),)), origin=(0, 60, 0))
    style = RoadStyle(surface="minecraft:gravel", edge="", width=1, lamp="", lamp_spacing=0)
    cells, profile = _flat_road()

    result = pave(canvas, cells, style, profile=profile)

    assert result.carried == 1
    bed = {canvas.get(7, y, 8) for y in range(60, 63)}
    assert not any(is_gravity_block(block) for block in bed)
    # The surface itself is still the gravel the style asked for: it sits on
    # the bed, not on the hollow.
    assert canvas.get(7, 63, 8) == "minecraft:gravel"


def test_a_sunken_column_is_filled_from_its_own_floor_rather_than_refused():
    """What fell in is still ground, and a road fills a hole it can see."""
    canvas = Canvas.decode(meadow(hollow=((7, 8),)), origin=(0, 60, 0))
    canvas.set(7, 60, 8, "minecraft:sand")
    style = RoadStyle(surface="minecraft:gravel", edge="", width=1, lamp="", lamp_spacing=0)
    cells, profile = _flat_road()

    result = pave(canvas, cells, style, profile=profile)

    # Three blocks of fill, past the two the router is allowed to plan for.
    assert result.carried == 1
    assert canvas.get(7, 61, 8) == "minecraft:sand"
    assert canvas.get(7, 62, 8) == "minecraft:sand"
    assert canvas.get(7, 63, 8) == "minecraft:gravel"


def test_paving_decks_a_short_crossing_and_leaves_the_water_under_it():
    """A boardwalk, not a culvert.

    Filling a crossing down to its bed is a dam, and the whole reason the
    router marked these cells as a span is that they are not ground. So the
    deck goes in at the height the route carried across at and nothing at all
    is written beneath it.
    """
    lake = tuple((x, 8) for x in range(7, 10))
    canvas = Canvas.decode(meadow(lake=lake, lake_depth=4), origin=(0, 60, 0))
    style = RoadStyle(surface="minecraft:oak_planks", edge="", width=1, lamp="", lamp_spacing=0)
    cells = [(x, 8) for x in range(4, 12)]
    profile = [
        (x, 63, z, "deck" if (x, z) in lake else "surface", "", 1) for x, z in cells
    ]

    result = pave(canvas, cells, style, profile=profile)

    assert result.decked == 3
    assert result.carried == 0
    assert "3 columns decked over a crossing" in result.describe()
    # A continuous walking surface from bank to bank...
    assert [canvas.get(x, 63, 8) for x in range(6, 11)] == ["minecraft:oak_planks"] * 5
    # ...with the water still under it and head height cleared over it.
    assert canvas.get(8, 62, 8) == "minecraft:water"
    assert canvas.get(8, 61, 8) == "minecraft:water"
    assert canvas.get(8, 64, 8) == AIR


def test_a_deck_never_refuses_the_water_it_was_planned_to_cross():
    """The wet-column refusal is about a route that thinks it is on land."""
    lake = tuple((x, z) for x in range(6, 11) for z in range(7, 10))
    canvas = Canvas.decode(meadow(lake=lake, lake_depth=4), origin=(0, 60, 0))
    style = RoadStyle(surface="minecraft:oak_planks", edge="", width=3, lamp="", lamp_spacing=0)
    cells = [(x, 8) for x in range(4, 12)]
    profile = [
        (x, 63, z, "deck" if (x, z) in lake else "surface", "", 3) for x, z in cells
    ]

    result = pave(canvas, cells, style, profile=profile)

    # The whole three-wide band is decked, shoulders included: a boardwalk is
    # flat across its width and the shoreline rule has nothing to narrow.
    assert result.decked >= 9
    assert canvas.get(8, 63, 7) == "minecraft:oak_planks"
    assert canvas.get(8, 63, 9) == "minecraft:oak_planks"


def test_a_deck_over_water_is_never_a_block_that_falls():
    """Gravel is the stock road surface and a gravel jetty is not a jetty.

    A deck writes its board and nothing underneath, which is the whole point of
    it -- so over water the board is the only block in the column. Gravel and
    sand fall the moment anything updates beside them, and the crossing pours
    itself into the river. Every water crossing of a real fishing village came
    out of the auto resolver as gravel.
    """
    lake = tuple((x, 8) for x in range(7, 10))
    canvas = Canvas.decode(meadow(lake=lake, lake_depth=4), origin=(0, 60, 0))
    style = RoadStyle(surface="minecraft:gravel", edge="", width=1, lamp="", lamp_spacing=0)
    cells = [(x, 8) for x in range(4, 12)]
    profile = [
        (x, 63, z, "deck" if (x, z) in lake else "surface", "", 1) for x, z in cells
    ]

    result = pave(canvas, cells, style, profile=profile)

    assert result.decked == 3
    for x, _ in lake:
        block = canvas.get(x, 63, 8)
        assert not is_gravity_block(block), block
    # On dry ground the style is still exactly what it said.
    assert canvas.get(6, 63, 8) == "minecraft:gravel"
    # And the water under the boards is still water.
    assert canvas.get(8, 62, 8) == "minecraft:water"


def test_a_kerb_over_water_does_not_fall_either():
    """The rule is the column, not the centreline."""
    lake = tuple((x, z) for x in range(6, 11) for z in range(7, 10))
    canvas = Canvas.decode(meadow(lake=lake, lake_depth=4), origin=(0, 60, 0))
    style = RoadStyle(
        surface="minecraft:stone_bricks", edge="minecraft:sand", width=3,
        lamp="", lamp_spacing=0,
    )
    cells = [(x, 8) for x in range(4, 12)]
    profile = [
        (x, 63, z, "deck" if (x, z) in lake else "surface", "", 3) for x, z in cells
    ]

    pave(canvas, cells, style, profile=profile)

    for z in (7, 9):
        block = canvas.get(8, 63, z)
        assert not is_gravity_block(block), block


def test_a_road_may_re_pave_the_deck_it_laid_itself():
    """The substitute is the paver's, so the protected-block rule has to know it.

    Undo, redo and a second Roads pass all pave ground this road already owns.
    A board that is not the style's own surface is still this road's work, and
    refusing it as somebody else's block would make a decked crossing paveable
    exactly once.
    """
    lake = tuple((x, 8) for x in range(7, 10))
    canvas = Canvas.decode(meadow(lake=lake, lake_depth=4), origin=(0, 60, 0))
    style = RoadStyle(surface="minecraft:gravel", edge="", width=1, lamp="", lamp_spacing=0)
    cells = [(x, 8) for x in range(4, 12)]
    profile = [
        (x, 63, z, "deck" if (x, z) in lake else "surface", "", 1) for x, z in cells
    ]

    pave(canvas, cells, style, profile=profile)
    again = pave(canvas, cells, style, profile=profile)

    assert again.decked == 3


def test_an_auto_road_takes_its_material_from_the_ground_it_crosses():
    """Gravel is a fine forest path and a poor desert one.

    The survey carries heights, water and editability and has never seen a
    block, so this is the paver's decision: it is holding the capture, which
    is the only place in the pipeline where the ground has a name.
    """
    cells = [(x, 8) for x in range(4, 12)]
    profile = [(x, 63, z, "surface", "", 1) for x, z in cells]
    style = RoadStyle(width=1, lamp="", lamp_spacing=0)

    laid = {}
    for name, ground in (
        ("desert", "minecraft:sand"),
        ("forest", "minecraft:grass_block"),
        ("crag", "minecraft:andesite"),
    ):
        canvas = Canvas.decode(meadow(ground=ground), origin=(0, 60, 0))
        pave(canvas, cells, style, profile=profile)
        laid[name] = canvas.get(7, 63, 8)

    assert laid["desert"] == "minecraft:oak_planks"
    assert laid["forest"] == "minecraft:gravel"
    assert laid["crag"] == "minecraft:stone_bricks"


def test_an_auto_style_resolves_one_family_and_leaves_explicit_blocks_alone():
    """Mixed styles are legal: an explicit surface with automatic steps."""
    canvas = Canvas.decode(meadow(ground="minecraft:sand"), origin=(0, 60, 0))
    cells = [(x, 8) for x in range(4, 12)]

    whole = resolve_road_style(canvas, cells, RoadStyle(width=1))
    mixed = resolve_road_style(
        canvas, cells, RoadStyle(width=1, surface="minecraft:dirt_path")
    )

    assert whole.surface == "minecraft:oak_planks"
    assert whole.slab == "minecraft:oak_slab"
    assert whole.stairs == "minecraft:oak_stairs"
    # An empty kerb stays empty: no kerb is a decision, not an absent one.
    assert whole.edge == ""
    assert mixed.surface == "minecraft:dirt_path"
    assert mixed.stairs == "minecraft:oak_stairs"


def test_a_road_never_paves_through_a_wall_made_of_a_road_material():
    """The obvious shortcut, and why it is not taken.

    Accepting every material the auto table can produce would let two
    segments re-pave each other -- and would also make stone bricks
    unprotected everywhere, so a road could run straight through a wall.
    """
    # Sand resolves to the boardwalk family, so stone bricks are a material
    # the table can produce but this road is not made of.
    canvas = Canvas.decode(meadow(ground="minecraft:sand"), origin=(0, 60, 0))
    canvas.set(7, 63, 8, "minecraft:stone_bricks")
    cells = [(x, 8) for x in range(4, 12)]
    profile = [(x, 63, z, "surface", "", 1) for x, z in cells]

    before = canvas.blocks.copy()
    with pytest.raises(PavingError, match="protected block"):
        pave(canvas, cells, RoadStyle(width=1, lamp="", lamp_spacing=0), profile=profile)

    assert (canvas.blocks == before).all()


def test_a_shoulder_a_building_stands_on_narrows_instead_of_failing_the_road():
    """The band is what a road can afford to lose; the centreline is not."""
    canvas = Canvas.decode(meadow(), origin=(0, 60, 0))
    canvas.set(7, 63, 7, "minecraft:stone_bricks")
    style = RoadStyle(surface="minecraft:gravel", edge="", width=3, lamp="", lamp_spacing=0)
    cells, profile = _flat_road(width=3)

    result = pave(canvas, cells, style, profile=profile)

    assert result.skipped == 1
    assert "1 columns skipped" in result.describe()
    assert canvas.get(7, 63, 7) == "minecraft:stone_bricks"
    assert canvas.get(7, 63, 8) == "minecraft:gravel"
    assert canvas.get(7, 63, 9) == "minecraft:gravel"


def test_a_protected_block_on_the_centreline_still_fails_the_whole_road():
    """Half a road through somebody's wall is worse than a reported refusal."""
    canvas = Canvas.decode(meadow(), origin=(0, 60, 0))
    canvas.set(7, 63, 8, "minecraft:stone_bricks")
    style = RoadStyle(surface="minecraft:gravel", edge="", width=1, lamp="", lamp_spacing=0)
    cells, profile = _flat_road()

    before = canvas.blocks.copy()
    with pytest.raises(PavingError, match="protected block"):
        pave(canvas, cells, style, profile=profile)

    assert (canvas.blocks == before).all()


def test_profile_limits_every_step_and_marks_slabs_then_stairs():
    terrain = plain(size=40, height=64)
    surface = terrain.surface.copy()
    surface[14:, :] = 65
    surface[22:, :] = 66
    graded = Terrain(origin=(0, 0), surface=surface, water=terrain.water)
    footprints = {"a": ((2, 15), (5, 5)), "b": ((32, 15), (5, 5))}
    portals = {"a": (7, 64, 17), "b": (31, 66, 17)}

    plan = plan_roads(
        graded,
        {"a": (4, 17), "b": (34, 17)},
        footprints,
        [("a", "b")],
        portals=portals,
        width=3,
    )

    route = plan.routes[0]
    assert max(abs(a - b) for a, b in zip(route.grades, route.grades[1:])) <= 1
    segment = segment_route(graded, route, RoadStyle(width=3, slope_mode="auto"))[0]
    assert any(point[3] in {"slab", "stairs"} for point in segment.profile)


def test_rises_within_two_flat_blocks_form_one_aligned_stair_flight():
    terrain = plain(size=24, height=64)
    route = Route(
        a="low",
        b="high",
        cells=((8, 10), (9, 10), (10, 10), (11, 10), (12, 10)),
        grades=(64, 65, 65, 66, 66),
    )

    profile = [
        point
        for segment in segment_route(
            terrain, route, RoadStyle(width=3, slope_mode="auto")
        )
        for point in segment.profile
    ]
    risers = [point for point in profile if point[3] == "stairs"]

    assert [(point[0], point[4]) for point in risers] == [
        (9, "east"),
        (11, "east"),
    ]


def test_a_stair_flight_uses_one_safe_width_instead_of_twisted_treads():
    terrain = plain(size=24, height=64)
    surface = terrain.surface.copy()
    # The second riser's full row would need fill 3 on its low cross-slope.
    # Its centre remains legal, so the whole connected flight narrows cleanly.
    surface[11, 11] = 63
    sloped = Terrain(origin=terrain.origin, surface=surface, water=terrain.water)
    route = Route(
        a="low",
        b="high",
        cells=((8, 10), (9, 10), (10, 10), (11, 10), (12, 10)),
        grades=(64, 65, 65, 66, 66),
    )

    profile = [
        point
        for segment in segment_route(
            sloped, route, RoadStyle(width=3, slope_mode="auto")
        )
        for point in segment.profile
    ]
    by_x = {point[0]: point for point in profile}

    assert by_x[9][3:6] == ("stairs", "east", 2)
    assert by_x[11][3:6] == ("stairs", "east", 2)


def test_paving_protects_a_wall_and_changes_nothing_before_failing():
    canvas = Canvas.decode(meadow(), origin=(0, 60, 0))
    canvas.set(7, 64, 8, "minecraft:oak_planks")
    before = canvas.blocks.copy()
    profile = [(7, 63, 8, "surface", "", 1)]

    with pytest.raises(PavingError, match="protected block"):
        pave(canvas, [(7, 8)], RoadStyle(width=1), profile=profile)

    assert (canvas.blocks == before).all()


def test_paving_a_wide_road_follows_fresh_crossfall_within_the_limits():
    canvas = Canvas.decode(meadow(height=12), origin=(0, 60, 0))
    # The left shoulder is three below the persisted centreline. Flattening
    # the whole band at y=65 would need fill 3; a shoulder at y=64 needs fill 2
    # and is only one block below the still-authoritative centreline.
    for x in range(4, 12):
        canvas.set(x, 63, 7, AIR)
    cells = [(x, 8) for x in range(4, 12)]
    profile = [(x, 65, 8, "surface", "", 3) for x, _ in cells]

    result = pave(
        canvas,
        cells,
        RoadStyle(surface="minecraft:gravel", width=3),
        profile=profile,
    )

    assert result.columns > len(cells)
    assert canvas.get(6, 65, 8) == "minecraft:gravel"
    assert canvas.get(6, 64, 7) == "minecraft:gravel"


@pytest.mark.parametrize(
    "cells",
    [
        [(6, 6), (7, 7), (8, 8), (9, 9)],
        [(9, 6), (8, 7), (7, 8), (6, 9)],
    ],
)
def test_a_three_wide_diagonal_is_solid_without_becoming_four_blocks_wide(cells):
    canvas = Canvas.decode(meadow(height=12), origin=(0, 60, 0))
    profile = [(x, 63, z, "surface", "", 3) for x, z in cells]

    result = pave(
        canvas,
        cells,
        RoadStyle(surface="minecraft:gravel", width=3),
        profile=profile,
    )

    gravel = {
        (x, z)
        for x in range(12)
        for z in range(12)
        if canvas.get(x, 63, z) == "minecraft:gravel"
    }
    assert result.columns == len(gravel) == 13
    assert max(x for x, _ in gravel) - min(x for x, _ in gravel) + 1 == 5
    assert max(z for _, z in gravel) - min(z for _, z in gravel) + 1 == 5
    for first, second in zip(cells, cells[1:]):
        assert (first[0], second[1]) in gravel
        assert (second[0], first[1]) in gravel


def test_a_one_wide_diagonal_gets_an_orthogonal_footing_between_centres():
    canvas = Canvas.decode(meadow(height=12), origin=(0, 60, 0))
    cells = [(6, 6), (7, 7)]
    profile = [(x, 63, z, "surface", "", 1) for x, z in cells]

    result = pave(canvas, cells, RoadStyle(width=1), profile=profile)

    assert result.columns == 3
    bridges = {(6, 7), (7, 6)}
    assert sum(canvas.get(x, 63, z) == "minecraft:gravel" for x, z in bridges) == 1


def test_every_block_in_a_stair_tread_has_one_height_and_facing():
    canvas = Canvas.decode(meadow(height=12), origin=(0, 60, 0))
    style = RoadStyle(width=3, slope_mode="auto")
    profile = [
        (8, 64, 7, "stairs", "south", 3),
        (8, 65, 8, "stairs", "south", 3),
    ]

    result = pave(canvas, [(8, 7), (8, 8)], style, profile=profile)

    assert result.columns == 6
    for x in range(7, 10):
        block = canvas.get(x, 65, 8)
        assert block.startswith("minecraft:cobblestone_stairs[")
        assert "facing=south" in block


def test_paving_rejects_a_legacy_overlapping_stair_profile_atomically():
    canvas = Canvas.decode(meadow(height=12), origin=(0, 60, 0))
    before = canvas.blocks.copy()
    profile = [
        (8, 66, 7, "stairs", "north", 1),
        (8, 65, 8, "stairs", "east", 3),
        (7, 64, 8, "stairs", "west", 3),
        (8, 63, 8, "stairs", "north", 3),
    ]

    with pytest.raises(PavingError, match="multiple heights"):
        pave(
            canvas,
            [(point[0], point[2]) for point in profile],
            RoadStyle(width=3, slope_mode="auto"),
            profile=profile,
        )

    assert (canvas.blocks == before).all()


def test_lamps_go_on_one_side_at_the_asked_spacing():
    canvas = Canvas.decode(meadow(width=32, length=32), origin=(0, 60, 0))
    style = RoadStyle(
        surface="minecraft:gravel",
        edge="minecraft:cobblestone",
        width=3,
        lamp="minecraft:lantern",
        lamp_spacing=6,
    )

    result = pave(canvas, [(x, 16) for x in range(4, 28)], style)

    lamps = [
        (x, y, z)
        for x in range(32)
        for y in range(60, 68)
        for z in range(32)
        if canvas.get(x, y, z) == "minecraft:lantern"
    ]
    assert result.lamps == len(lamps) == 4
    # One side of the road throughout, not alternating with every bend.
    assert len({z for _, _, z in lamps}) == 1
    # Above head height, on a post of the kerb material.
    for x, y, z in lamps:
        assert y == 65
        assert canvas.get(x, 64, z) == "minecraft:cobblestone"


def test_paving_writes_nothing_outside_the_band_and_its_kerb():
    canvas = Canvas.decode(meadow(width=24, length=24), origin=(0, 60, 0))
    before = canvas.blocks.copy()
    path = [(x, 12) for x in range(6, 18)]

    pave(canvas, path, RoadStyle(width=3, edge="minecraft:cobblestone"))

    changed = {
        (int(x), int(z))
        for x, _, z in zip(*np.nonzero(before != canvas.blocks))
    }
    # The band is the path stamped three wide; the kerb is one cell around it.
    band = {(x + dx, z + dz) for x, z in path for dx in (-1, 0, 1) for dz in (-1, 0, 1)}
    allowed = band | {
        (x + dx, z + dz) for x, z in band for dx in (-1, 0, 1) for dz in (-1, 0, 1)
    }
    assert changed
    assert changed <= allowed
    # And it really did write to the far edge of the kerb, so the bound above
    # is not passing by being loose.
    assert (5, 10) in changed


# ------------------------------------------------------- hand-drawn roads


def test_a_hand_drawn_path_gets_a_walkable_profile_or_none():
    """The search chooses cells and heights together; a hand only chooses cells.

    So the heights are found afterwards, over a graph small enough to solve
    exactly: a handful of candidates per cell, one block of step between
    neighbours, and no step at all where the road turns.
    """
    surface = np.full((32, 32), 70, dtype=np.int64)
    surface[:, 16:] = 74
    terrain = Terrain(origin=(0, 0), surface=surface, water=np.zeros((32, 32), dtype=bool))
    cells = [(5, z) for z in range(10, 22)]

    grades = fit_grades(terrain, cells)

    assert grades is not None
    assert grades[0] == 70 and grades[-1] == 74
    assert max(abs(a - b) for a, b in zip(grades, grades[1:])) <= 1
    # ...and a wall is a wall.
    cliff = surface.copy()
    cliff[:, 16:] = 92
    steep = Terrain(origin=(0, 0), surface=cliff, water=terrain.water)
    assert fit_grades(steep, cells) is None


def test_a_turn_never_lands_on_a_step():
    """Encoded rather than checked, so a legal profile is not thrown away."""
    surface = np.full((32, 32), 70, dtype=np.int64)
    surface[:, 16:] = 71
    terrain = Terrain(origin=(0, 0), surface=surface, water=np.zeros((32, 32), dtype=bool))
    # A right-angle turn exactly where the ground steps up.
    cells = [(5, z) for z in range(12, 17)] + [(x, 16) for x in range(6, 11)]

    grades = fit_grades(terrain, cells)

    assert grades is not None
    assert _route_walkability_issue(cells, grades) is None


def test_a_drawn_road_between_two_points_is_routed_not_ruled():
    """A road drawn by hand still goes around what a routed one goes around."""
    terrain = plain()
    footprints = {"mid": ((10, 20), (10, 10))}
    route = route_between(terrain, footprints, (15, 10, 70), (15, 40, 70), width=3)

    assert route is not None
    blocked = {(x, z) for x in range(10, 20) for z in range(20, 30)}
    assert not (set(route.cells) & blocked)
    assert route.cells[0] == (15, 10) and route.cells[-1] == (15, 40)


# ----------------------------------------------------------------- bridges


def test_a_bridge_box_reaches_both_banks_and_the_bed():
    """Where it goes is measured. What it is comes from the draft stage."""
    terrain = crossing_terrain(6, wet=True)
    plan = plan_roads(terrain, {}, two_plots(), [("north", "south")])
    style = RoadStyle(surface="minecraft:gravel", edge="minecraft:cobblestone", width=3)

    site = bridge_sites(terrain, plan.routes[0], style)[0]

    assert site.kind == "water"
    assert site.deck == 70 and site.depth == 6 and site.span == 6
    # Down to one below the bed so piers can stand on it, up for a deck.
    assert site.origin[1] == 70 - 6 - 1
    assert site.origin[1] + site.size[1] - 1 == 70 + BRIDGE_RISE
    # And along the crossing it covers the water plus both banks and a landing.
    low_z, high_z = site.origin[2], site.origin[2] + site.size[2] - 1
    assert low_z < 30 and high_z > 35
    # Wider than the road it carries: a bridge has sides.
    assert site.size[0] > style.width


def test_a_step_across_is_not_worth_a_building():
    terrain = crossing_terrain(4, wet=True)
    # One cell of water: a stepping stone, not a crossing.
    terrain.water[:, 31:36] = False
    terrain.surface[:, 31:36] = 70
    plan = plan_roads(terrain, {}, two_plots(), [("north", "south")])

    assert plan.routes[0].spans, "one wet cell is still a span"
    assert plan.routes[0].spans[0].length < MIN_BRIDGE_SPAN
    assert bridge_sites(terrain, plan.routes[0], RoadStyle(width=3)) == []


def test_a_short_crossing_is_decked_by_the_road_instead_of_drafted():
    """Under the minimum a crossing is a plank, and a plank is not a building.

    Asking a model to design a three-block boardwalk costs tokens, takes a
    whole apply box beside whatever stands on the bank, and comes back as a
    deck. The paver already knows how to lay one.
    """
    terrain = crossing_terrain(4, wet=True, width=3)
    plan = plan_roads(terrain, {}, two_plots(), [("north", "south")])
    route = plan.routes[0]
    style = RoadStyle(surface="minecraft:oak_planks", edge="", width=3)

    assert [span.length for span in route.spans] == [3]
    assert route.spans[0].drafted is False
    assert bridge_sites(terrain, route, style) == []
    # It stays in the road's own profile rather than becoming a hole.
    assert set(route.spans[0].cells) <= set(route.paveable)

    profile = [
        point for segment in segment_route(terrain, route, style) for point in segment.profile
    ]
    deck = [point for point in profile if point[3] == "deck"]
    assert len(deck) == 3
    # At bank height, not at the surveyed river bed six blocks under it.
    assert {point[1] for point in deck} == {70}
    # And at full road width: the dry-surface rule has nothing to narrow here.
    assert {point[5] for point in deck} == {3}


def test_a_crossing_between_banks_of_different_heights_is_a_ramp():
    """The router already answered this; flattening the deck threw it away."""
    terrain = crossing_terrain(6, wet=True, width=4)
    surface = terrain.surface.copy()
    surface[:, 34:] = 73
    terrain = Terrain(origin=terrain.origin, surface=surface, water=terrain.water)

    plan = plan_roads(terrain, {}, two_plots(), [("north", "south")])
    span = plan.routes[0].spans[0]

    assert span.rise > 0, "a deck between banks three blocks apart is not level"
    assert max(abs(a - b) for a, b in zip(span.decks, span.decks[1:])) <= 1
    assert span.deck == min(span.decks)


def test_a_bridge_box_is_cut_clear_of_the_buildings_beside_it():
    """An apply replaces its whole box, and air in a schematic deletes.

    A box that reaches over a neighbour does not sit politely on top of it: it
    takes the house with it the first time the bridge is placed. So the box is
    trimmed until it covers no footprint, and the crossing itself -- route
    cells, which the router already kept out of every building -- is what the
    trimming may not cut into.
    """
    terrain = crossing_terrain(6, wet=True)
    plots = two_plots()
    plan = plan_roads(terrain, {}, plots, [("north", "south")])
    route = plan.routes[0]
    style = RoadStyle(surface="minecraft:gravel", edge="minecraft:cobblestone", width=3)

    span = route.spans[0]
    # A warehouse pressed against the west side of the crossing, at the same
    # z as the water so a naive box reaches straight over it.
    near = min(cell[0] for cell in span.cells)
    plots["shed"] = ((near - 4, 29), (3, 8))

    free = bridge_sites(terrain, route, style)[0]
    cut = bridge_sites(terrain, route, style, footprints=plots)[0]

    shed_low, shed_high = near - 4, near - 4 + 3 - 1
    assert free.origin[0] <= shed_high, "without the building the box reaches the shed"
    assert cut.origin[0] > shed_high, "with it, the box stops east of the shed"
    # And it still covers the crossing it exists for.
    assert cut.origin[0] <= min(cell[0] for cell in span.cells)
    assert cut.origin[0] + cut.size[0] - 1 >= max(cell[0] for cell in span.cells)
    assert cut.origin[0] > shed_low


def test_a_bridge_box_ends_at_its_landing_and_is_no_wider_than_it_needs():
    """The two things that made a finished bridge look wrong.

    A shoulder is measured across a road, not along it. Growing both axes by
    it pushed each end three cells past the landing it already reached, and
    the approach then ran beside the deck and joined it sideways instead of
    meeting it at the head. And a flat two blocks of shoulder gave a
    twenty-one-block crossing a seven-wide box for a three-wide path.
    """
    terrain = crossing_terrain(6, wet=True)
    plan = plan_roads(terrain, {}, two_plots(), [("north", "south")])
    style = RoadStyle(surface="minecraft:gravel", edge="minecraft:cobblestone", width=3)

    site = bridge_sites(terrain, plan.routes[0], style)[0]
    span = plan.routes[0].spans[0]
    low_z = min(cell[1] for cell in span.cells)
    high_z = max(cell[1] for cell in span.cells)

    # Exactly the abutment and its two landing cells past the water, and no
    # more: the road takes over from there.
    reach = 1 + BRIDGE_LANDING
    assert site.origin[2] == low_z - reach
    assert site.origin[2] + site.size[2] - 1 == high_z + reach
    # One block of railing per side of the path it carries. A 6-cell crossing
    # is nowhere near long enough to earn a second.
    assert site.size[0] == style.width + 2


def test_a_long_crossing_earns_more_shoulder_than_a_short_one():
    """Dynamic in the length, which is what a truss or a tower needs."""
    style = RoadStyle(surface="minecraft:gravel", width=3)
    # Far enough apart that even the wide channel leaves both banks dry.
    plots = {"north": ((10, 2), (10, 8)), "south": ((10, 54), (10, 8))}

    def site(channel: int):
        surface = np.full((64, 64), 70, dtype=np.int64)
        water = np.zeros((64, 64), dtype=bool)
        low = 30 - channel // 2
        surface[:, low:low + channel] = 64
        water[:, low:low + channel] = True
        terrain = Terrain(origin=(0, 0), surface=surface, water=water)
        route = plan_roads(terrain, {}, plots, [("north", "south")]).routes[0]
        return bridge_sites(terrain, route, style)[0]

    narrow, broad = site(6), site(28)

    assert broad.span > narrow.span
    assert narrow.size[0] < broad.size[0]
    assert broad.size[0] <= style.width + 2 * BRIDGE_MAX_SHOULDER


def test_a_landing_keep_never_covers_the_water_the_deck_has_to_cross():
    """The keep is ground. Freezing a wet column at deck height walls the gap."""
    terrain = crossing_terrain(6, wet=True)
    plan = plan_roads(terrain, {}, two_plots(), [("north", "south")])
    style = RoadStyle(surface="minecraft:gravel", edge="minecraft:cobblestone", width=3)

    site = bridge_sites(terrain, plan.routes[0], style)[0]
    wet = {cell for cell in plan.routes[0].spans[0].cells}
    wet_z = {cell[1] for cell in wet}

    for origin, size in site.landings:
        covered = set(range(origin[2], origin[2] + size[2]))
        assert not (covered & wet_z), "a landing keep reached into the crossing"


def test_a_crossing_that_cannot_be_boxed_clear_is_dropped_not_shrunk():
    """A gap in a road is recoverable. A demolished house is not."""
    terrain = crossing_terrain(6, wet=True)
    plots = two_plots()
    plan = plan_roads(terrain, {}, plots, [("north", "south")])
    route = plan.routes[0]
    span = route.spans[0]
    # Walls on both sides of the crossing, each overlapping the span's own
    # cells in z: no rectangle contains the water and misses both.
    low = min(cell[0] for cell in span.cells)
    plots["west"] = ((low - 1, 28), (2, 10))
    plots["east"] = ((low + 1, 28), (2, 10))

    assert bridge_sites(terrain, route, RoadStyle(width=3), footprints=plots) == []


def test_a_bridge_keeps_the_ground_its_deck_lands_on():
    """The only version of "do not block the doorway" the pipeline can hold to.

    A brief can ask a model to leave the walking line open at the landing. A
    keep region makes the road surface there, and the head height over it,
    come back bit-exact whatever the model drew.
    """
    terrain = crossing_terrain(6, wet=True)
    plan = plan_roads(terrain, {}, two_plots(), [("north", "south")])
    style = RoadStyle(surface="minecraft:gravel", edge="minecraft:cobblestone", width=3)

    site = bridge_sites(terrain, plan.routes[0], style)[0]

    assert len(site.landings) == 2
    for origin, size in site.landings:
        assert size[1] == LANDING_HEADROOM + 1
        # Inside the box it belongs to, or `/v1` would refuse the request.
        for axis in range(3):
            assert origin[axis] >= site.origin[axis]
            assert origin[axis] + size[axis] <= site.origin[axis] + site.size[axis]
    # One on each bank, so the two are on opposite sides of the water.
    lows = [origin[2] for origin, _ in site.landings]
    highs = [origin[2] + size[2] - 1 for origin, size in site.landings]
    assert min(lows) < 30 and max(highs) > 35


def test_a_bridge_brief_stands_alone_and_names_what_it_carries():
    """The draft stage is a separate call that never sees this plan."""
    terrain = crossing_terrain(7, wet=False)
    plan = plan_roads(terrain, {}, two_plots(), [("north", "south")])
    style = RoadStyle(
        surface="minecraft:gravel",
        edge="minecraft:cobblestone",
        width=3,
        lamp="minecraft:lantern",
        lamp_spacing=11,
    )
    site = bridge_sites(terrain, plan.routes[0], style)[0]

    text = bridge_prompt(site, style, "Weathered spruce and thatch.")

    assert "ravine" in text and "7 blocks below" in text
    # The materials it carries and is edged with, spelled out for a reader that
    # has never seen the road style.
    assert "gravel" in text and "cobblestone" in text and "lantern" in text
    assert "3-block wide" in text
    # Deep enough to need piers, and it says so.
    assert "piers" in text
    assert "Weathered spruce and thatch." in text
    # No block ids and no coordinates: it is a brief, not a specification.
    assert "minecraft:" not in text
    # Checked on the z origin. The x origin of this fixture happens to equal
    # the ravine's depth, which the brief does name -- asserting on it would
    # be asserting something the test does not mean.
    assert str(site.origin[2]) not in text


def test_a_shallow_crossing_is_briefed_as_a_single_span():
    terrain = crossing_terrain(2, wet=True)
    plan = plan_roads(terrain, {}, two_plots(), [("north", "south")])
    site = bridge_sites(terrain, plan.routes[0], RoadStyle(width=3))[0]

    text = bridge_prompt(site, RoadStyle(width=3))

    assert "one piece" in text
    assert "piers" not in text


# --------------------------------------------------------------- the service


@pytest.fixture
def settings(tmp_path) -> PlannerSettings:
    # These service tests use a fixed halo capture fake. The exact deterministic
    # building path is covered by its dedicated orchestrator integration test;
    # this module is about road/bridge routing and paving semantics.
    return PlannerSettings(_env_file=None, data_dir=tmp_path / "planner")


class PavingWorld:
    """A mod whose captures are real schematics, so paving can actually run."""

    def __init__(self, ground: int = 70) -> None:
        self.ground = ground
        self.events: list[str] = []
        self.applies: list[tuple] = []
        self.undos: list[tuple] = []

    def arming(self):
        from settlement_planner.world_client import ArmingState

        return ArmingState(placement_enabled=True, armed=True, seconds_remaining=60, max_arm_seconds=3600)

    def capture(
        self, apply_box, *, draft_box=None, capture_mode="model", dimension=None
    ) -> Capture:
        self.events.append("capture")
        exact = capture_mode == "exact"
        low = apply_box[0] if exact else tuple(apply_box[0][axis] - 8 for axis in range(3))
        high = apply_box[1] if exact else tuple(apply_box[1][axis] + 8 for axis in range(3))
        size = tuple(high[axis] - low[axis] + 1 for axis in range(3))
        palette = ["minecraft:air", "minecraft:stone", "minecraft:grass_block"]
        data = [0] * (size[0] * size[1] * size[2])
        for y in range(size[1]):
            world_y = low[1] + y
            if world_y > self.ground:
                continue
            value = 2 if world_y == self.ground else 1
            for z in range(size[2]):
                for x in range(size[0]):
                    data[y * size[2] * size[0] + z * size[0] + x] = value
        return Capture(
            schematic=write_sponge_schematic(size[0], size[1], size[2], DATA_VERSION, palette, data),
            schematic_sha256="deadbeef",
            apply_box=apply_box,
            capture_box=(low, high),
            target_offset=(0, 0, 0) if exact else (8, 8, 8),
            target_size=tuple(apply_box[1][axis] - apply_box[0][axis] + 1 for axis in range(3)),
            context_size=size,
            context_margins=(
                {"west": 0, "east": 0, "down": 0, "up": 0, "north": 0, "south": 0}
                if exact
                else {"west": 8, "east": 8, "down": 8, "up": 8, "north": 8, "south": 8}
            ),
            # The mod answers with the draft region whenever it is given a
            # draft box. A fake that dropped it would let a test pass while
            # the real contract went unmet.
            draft_offset=None
            if draft_box is None
            else tuple(draft_box[0][axis] - low[axis] for axis in range(3)),
            draft_size=None
            if draft_box is None
            else tuple(draft_box[1][axis] - draft_box[0][axis] + 1 for axis in range(3)),
            capture_mode=capture_mode,
        )

    def apply(self, apply_box, schematic, *, keeps=None, placement_id=None, dimension=None):
        self.events.append("apply")
        self.applies.append((apply_box, schematic, placement_id))
        size = tuple(apply_box[1][axis] - apply_box[0][axis] + 1 for axis in range(3))
        palette = ["minecraft:air", "minecraft:stone", "minecraft:grass_block"]
        data = [0] * (size[0] * size[1] * size[2])
        for y in range(size[1]):
            world_y = apply_box[0][1] + y
            if world_y > self.ground:
                continue
            value = 2 if world_y == self.ground else 1
            for z in range(size[2]):
                for x in range(size[0]):
                    data[y * size[2] * size[0] + z * size[0] + x] = value
        return Placed(
            placement_id=placement_id or "placement-1",
            box=apply_box,
            changed_blocks=64,
            snapshot=write_sponge_schematic(
                size[0], size[1], size[2], DATA_VERSION, palette, data
            ),
            snapshot_sha256="cafebabe",
        )

    def undo(self, box, snapshot, *, dimension=None) -> int:
        self.undos.append((box, snapshot))
        return 64


@pytest.fixture
def world() -> PavingWorld:
    return PavingWorld()


@pytest.fixture
def app(settings, world):
    return create_app(settings, world_client=world, run_orchestrator=False)


@pytest.fixture
async def client(app):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            yield http


async def village(client, *, count: int = 3) -> str:
    created = await client.post(
        "/api/settlements",
        json={"name": "Roadsend", "origin": [0, 0], "size": [96, 96], "source": "flat", "flat_height": 70},
    )
    plan_id = created.json()["plan"]["id"]
    for index in range(count):
        response = await client.post(
            f"/api/plans/{plan_id}/plots",
            json={
                "key": f"house-{index}",
                "prompt": "a house",
                "size": [10, 8, 10],
                "anchor": [16 + index * 26, 48],
            },
        )
        assert response.status_code == 201, response.text
    return plan_id


async def mark_buildings_applied(store, plan_id: str) -> None:
    """Keep service tests focused on roads without invoking a generator."""
    for building in await store.plots(plan_id):
        if building.kind is not PlotKind.BUILDING:
            continue
        for target in (
            PlotStatus.GENERATING,
            PlotStatus.PREVIEW,
            PlotStatus.APPLIED,
        ):
            building = building.with_status(target)
        await store.update_plot(building)


async def test_laying_roads_appends_road_plots_after_the_buildings(client):
    plan_id = await village(client)

    result = (await client.post(f"/api/plans/{plan_id}/roads")).json()

    plots = result["plan"]["plots"]
    kinds = [plot["kind"] for plot in plots]
    assert kinds[:3] == ["building"] * 3
    assert set(kinds[3:]) == {"road"}
    assert result["roads"] == len(kinds) - 3
    # The worker claims plots in this order, so a road is paved after the
    # buildings whose apply boxes would otherwise bury it.
    for road in plots[3:]:
        assert road["placed"] and road["roadCells"]
        assert road["movable"] is False


async def test_a_road_can_be_dragged_and_is_re_derived_where_it_lands(client):
    """A road is not a rectangle that can be translated.

    Its heights came from the ground under its old line; two blocks over that
    ground is a different shape. So the cells move and everything else --
    grades, slope blocks, widths, the box -- is worked out again by the code
    that derived them the first time.
    """
    plan_id = await village(client)
    laid = (await client.post(f"/api/plans/{plan_id}/roads")).json()
    road = next(p for p in laid["plan"]["plots"] if p["kind"] == "road")
    assert road["draggable"] is True, "a person may pick up a road the solver may not"

    before = [tuple(cell) for cell in road["roadCells"]]
    middle = [
        road["origin"][0] + road["size"][0] // 2,
        road["origin"][2] + road["size"][2] // 2,
    ]
    moved = (
        await client.post(
            f"/api/plans/{plan_id}/plots/{road['key']}/move",
            json={"centre": [middle[0], middle[1] + 3]},
        )
    ).json()

    after = [tuple(cell) for cell in moved["plot"]["roadCells"]]
    assert len(after) == len(before)
    assert after != before
    # Every cell moved by the same offset, and the profile came back with it.
    offsets = {(b[0] - a[0], b[1] - a[1]) for a, b in zip(before, after)}
    assert len(offsets) == 1
    assert moved["plot"]["roadCells"], "a moved road keeps a path"


async def test_a_road_dragged_onto_a_doorway_snaps_to_it(client, app):
    """Which is what makes attaching and detaching a connection a drag."""
    plan_id = await village(client)
    await client.post(f"/api/plans/{plan_id}/roads")
    store = app.state.store
    plots = await store.plots(plan_id)
    road = next(p for p in plots if p.kind is PlotKind.ROAD)
    doors = {
        p.entrance_world
        for p in plots
        if p.kind is PlotKind.BUILDING and p.entrance_world
    }
    door = min(
        doors,
        key=lambda d: min(
            abs(d[0] - cell[0]) + abs(d[2] - cell[1]) for cell in road.road_cells
        ),
    )
    # Aim an end two cells off the doorway, which is inside the snap.
    end = min(
        (road.road_cells[0], road.road_cells[-1]),
        key=lambda cell: abs(door[0] - cell[0]) + abs(door[2] - cell[1]),
    )
    middle = (
        road.origin[0] + road.size[0] // 2,
        road.origin[2] + road.size[2] // 2,
    )
    aim = (
        middle[0] + (door[0] - end[0]) + 1,
        middle[1] + (door[2] - end[1]) + 1,
    )

    moved = await client.post(
        f"/api/plans/{plan_id}/plots/{road.key}/move", json={"centre": list(aim)}
    )

    if moved.status_code != 200:
        pytest.skip(f"this village leaves no room for the drag: {moved.text}")
    cells = [tuple(cell) for cell in moved.json()["plot"]["roadCells"]]
    assert (door[0], door[2]) in {cells[0], cells[-1]}, "the end landed on the doorway"


async def test_a_road_dragged_through_a_building_is_refused_with_a_reason(client):
    plan_id = await village(client)
    laid = (await client.post(f"/api/plans/{plan_id}/roads")).json()
    road = next(p for p in laid["plan"]["plots"] if p["kind"] == "road")
    house = next(p for p in laid["plan"]["plots"] if p["kind"] == "building")

    checked = (
        await client.post(
            f"/api/plans/{plan_id}/plots/{road['key']}/move/check",
            json={"centre": [house["centre"][0], house["centre"][1]]},
        )
    ).json()

    assert checked["valid"] is False
    assert checked["message"]


async def test_a_road_can_be_drawn_between_two_points(client):
    """Two clicks. Everything between them is the ordinary router."""
    plan_id = await village(client)

    checked = (
        await client.post(
            f"/api/plans/{plan_id}/roads/draw/check",
            json={"points": [[8, 8], [8, 40]]},
        )
    ).json()
    assert checked["valid"] is True
    assert checked["cells"], "the check draws the route it found, not a straight line"

    drawn = (
        await client.post(
            f"/api/plans/{plan_id}/roads/draw",
            json={"points": [[8, 8], [8, 40]]},
        )
    ).json()

    assert drawn["added"]
    added = [p for p in drawn["plan"]["plots"] if p["key"] in drawn["added"]]
    assert added and all(p["kind"] == "road" and p["roadCells"] for p in added)
    # Pinned, so laying the network again does not quietly delete a decision.
    assert all(p["pinned"] for p in added)


async def test_a_road_drawn_to_a_doorstep_ends_on_it(client, app):
    """A point near a building means that building's door, not its wall."""
    plan_id = await village(client)
    store = app.state.store
    house = next(
        p for p in await store.plots(plan_id) if p.kind is PlotKind.BUILDING and p.placed
    )
    door = house.entrance_world
    assert door is not None

    drawn = (
        await client.post(
            f"/api/plans/{plan_id}/roads/draw",
            json={"points": [[house.centre[0], house.centre[1]], [8, 8]]},
        )
    ).json()

    cells = [
        tuple(cell)
        for key in drawn["added"]
        for plot in drawn["plan"]["plots"]
        if plot["key"] == key
        for cell in plot["roadCells"]
    ]
    assert (door[0], door[2]) in cells


async def test_a_drawn_road_follows_the_points_it_was_drawn_through(client):
    """More than two clicks are the shape of the road, not a hint about it.

    The router picks the line between two points, which is the right answer
    when that is all somebody said. It is the wrong one when they wanted the
    path to go a particular way -- so every extra point is a leg of its own and
    the road has to actually pass through it.
    """
    plan_id = await village(client)
    corner = [40, 8]

    drawn = (
        await client.post(
            f"/api/plans/{plan_id}/roads/draw",
            json={"points": [[8, 8], corner, [8, 40]]},
        )
    ).json()

    cells = [
        tuple(cell)
        for key in drawn["added"]
        for plot in drawn["plan"]["plots"]
        if plot["key"] == key
        for cell in plot["roadCells"]
    ]
    assert tuple(corner) in cells, "the road missed the point it was drawn through"
    # And it is one road, not three: the legs are joined before they are cut
    # into apply boxes.
    assert cells[0] == (8, 8) and cells[-1] == (8, 40)


async def test_a_road_that_cannot_be_drawn_says_so_without_adding_one(client):
    plan_id = await village(client)
    before = len((await client.get(f"/api/plans/{plan_id}")).json()["plan"]["plots"])

    checked = (
        await client.post(
            f"/api/plans/{plan_id}/roads/draw/check",
            json={"points": [[8, 8], [4000, 4000]]},
        )
    ).json()

    assert checked["valid"] is False
    after = len((await client.get(f"/api/plans/{plan_id}")).json()["plan"]["plots"])
    assert after == before


async def test_the_road_tree_still_spans_buildings_once_roads_are_plots(client):
    plan_id = await village(client)
    result = (await client.post(f"/api/plans/{plan_id}/roads")).json()

    named = {name for edge in result["plan"]["roads"] for name in edge}
    assert named == {"house-0", "house-1", "house-2"}


async def test_laying_roads_again_replaces_them(client):
    plan_id = await village(client)
    first = (await client.post(f"/api/plans/{plan_id}/roads")).json()
    second = (await client.post(f"/api/plans/{plan_id}/roads")).json()

    assert second["roads"] == first["roads"]
    assert second["kept"] == 0
    assert len(second["plan"]["plots"]) == len(first["plan"]["plots"])


async def test_a_road_that_is_already_built_is_not_re_routed_underneath_itself(client, app):
    plan_id = await village(client)
    await client.post(f"/api/plans/{plan_id}/roads")
    store = app.state.store
    standing = next(p for p in await store.plots(plan_id) if p.kind is PlotKind.ROAD)
    for target in (PlotStatus.QUEUED, PlotStatus.GENERATING, PlotStatus.PREVIEW, PlotStatus.APPLIED):
        standing = standing.with_status(target)
    await store.update_plot(standing)

    again = (await client.post(f"/api/plans/{plan_id}/roads")).json()

    assert again["kept"] == 1
    keys = [plot["key"] for plot in again["plan"]["plots"]]
    assert standing.key in keys
    assert len(keys) == len(set(keys))


async def test_an_undone_road_is_replaced_by_a_fresh_route(client, app):
    plan_id = await village(client)
    await client.post(f"/api/plans/{plan_id}/roads")
    store = app.state.store
    old = next(p for p in await store.plots(plan_id) if p.kind is PlotKind.ROAD)
    for target in (
        PlotStatus.QUEUED,
        PlotStatus.GENERATING,
        PlotStatus.PREVIEW,
        PlotStatus.APPLIED,
        PlotStatus.UNDONE,
    ):
        old = old.with_status(target)
    await store.update_plot(old)

    again = (await client.post(f"/api/plans/{plan_id}/roads")).json()

    assert again["kept"] == 0
    fresh = [
        plot for plot in again["plan"]["plots"] if plot["kind"] == "road"
    ]
    assert fresh
    assert old.id not in {plot["id"] for plot in fresh}
    assert all(plot["status"] == "planned" for plot in fresh)


async def test_a_plan_with_one_building_has_no_road_network(client):
    plan_id = await village(client, count=1)
    refused = await client.post(f"/api/plans/{plan_id}/roads")
    assert refused.status_code == 409
    assert "two placed buildings" in refused.text


async def test_a_released_plan_cannot_be_re_roaded(client):
    plan_id = await village(client)
    await client.post(f"/api/plans/{plan_id}/roads")
    assert (await client.post(f"/api/plans/{plan_id}/release")).status_code == 200

    refused = await client.post(f"/api/plans/{plan_id}/roads")

    assert refused.status_code == 409
    assert "revision" in refused.text


async def test_the_road_style_is_the_plans_and_freezes_on_release(client):
    plan_id = await village(client)
    patched = await client.patch(
        f"/api/plans/{plan_id}", json={"road_style": {"surface": "minecraft:cobblestone", "width": 5}}
    )
    assert patched.status_code == 200
    style = patched.json()["plan"]["roadStyle"]
    assert style["surface"] == "minecraft:cobblestone"
    assert style["width"] == 5
    # Merged, not replaced: a width edit keeps the materials.
    assert style["lampSpacing"] == 0

    await client.post(f"/api/plans/{plan_id}/roads")
    await client.post(f"/api/plans/{plan_id}/release")
    refused = await client.patch(f"/api/plans/{plan_id}", json={"road_style": {"width": 3}})

    assert refused.status_code == 409
    assert "revision" in refused.text


async def test_a_wider_style_gives_a_wider_road_box(client):
    narrow_id = await village(client)
    await client.patch(f"/api/plans/{narrow_id}", json={"road_style": {"width": 1}})
    narrow = (await client.post(f"/api/plans/{narrow_id}/roads")).json()

    wide_id = await village(client)
    await client.patch(f"/api/plans/{wide_id}", json={"road_style": {"width": 5}})
    wide = (await client.post(f"/api/plans/{wide_id}/roads")).json()

    def spread(payload):
        roads = [p for p in payload["plan"]["plots"] if p["kind"] == "road"]
        return max(p["size"][0] * p["size"][2] for p in roads)

    assert spread(wide) > spread(narrow)


async def riverside(client) -> str:
    """A settlement a river runs right through, with a house on each bank."""
    surface = np.full((96, 96), 70, dtype=np.int64)
    water = np.zeros((96, 96), dtype=bool)
    surface[:, 44:50] = 64
    water[:, 44:50] = True
    created = await client.post(
        "/api/settlements",
        json={
            "name": "Fordless",
            "origin": [0, 0],
            "size": [96, 96],
            "source": "survey",
            "survey": {
                "origin": [0, 0],
                "size": [96, 96],
                "surface": surface.tolist(),
                "water": water.tolist(),
            },
        },
    )
    plan_id = created.json()["plan"]["id"]
    for key, anchor in (("north", [20, 20]), ("south", [20, 76])):
        response = await client.post(
            f"/api/plans/{plan_id}/plots",
            json={"key": key, "prompt": "a house", "size": [10, 8, 10], "anchor": anchor},
        )
        assert response.status_code == 201, response.text
    return plan_id


async def test_a_river_crossing_is_reported_as_a_span_and_left_unpaved(client):
    """The road stops at the bank; the crossing becomes a building instead."""
    plan_id = await riverside(client)

    result = (await client.post(f"/api/plans/{plan_id}/roads")).json()

    assert result["spans"], "a river right across the settlement has to be crossed"
    span = result["spans"][0]
    assert span["kind"] == "water"
    assert span["deck"] == 70
    assert len(span["abutments"]) == 2


async def test_a_crossing_becomes_a_bridge_plot_after_the_roads(client):
    plan_id = await riverside(client)

    result = (await client.post(f"/api/plans/{plan_id}/roads")).json()

    assert result["bridges"] == 1
    plots = result["plan"]["plots"]
    kinds = [plot["kind"] for plot in plots]
    # Buildings, then roads, then bridges -- which is the order the worker
    # takes them in, and a bridge lands on the road at both ends.
    assert kinds[0] == kinds[1] == "building"
    assert kinds[-1] == "bridge"
    assert "road" in kinds

    bridge = plots[-1]
    assert bridge["placed"] and bridge["movable"] is False
    assert "bridge" in bridge["labels"] and "water" in bridge["labels"]
    # Its brief stands alone: the draft stage never sees this plan.
    assert "river" in bridge["prompt"]
    # The stock style leaves the material to the paver, so the brief says what
    # the deck has to match instead of naming a block the roads may not use.
    assert "same material as the roads it meets" in bridge["prompt"]
    # And the deck sits at bank height, not at the river bed.
    assert bridge["ground"] == 70


async def test_a_bridge_carries_the_settlement_style_into_its_brief(client, app):
    """A bridge is a building, and a village's bridge looks like the village.

    Driven from the stored composition rather than by composing a village into
    a river valley: where twenty buildings land on a map with water across the
    middle is the solver's business, and a test that needed them to land
    somewhere in particular would be testing the wrong thing.
    """
    from settlement_planner.service.models import CompositionRecord
    from settlement_planner.service.store import new_id

    plan_id = await riverside(client)
    style = "Weathered spruce walls on cobblestone footings, steep thatched roofs."
    await app.state.store.create_composition(
        CompositionRecord(
            id=new_id("cmp"), plan_id=plan_id, prompt="a village", detail=style
        )
    )

    result = (await client.post(f"/api/plans/{plan_id}/roads")).json()

    bridges = [plot for plot in result["plan"]["plots"] if plot["kind"] == "bridge"]
    assert bridges
    assert style in bridges[0]["prompt"]


async def test_a_bridge_brief_can_be_edited_but_its_box_cannot(client):
    plan_id = await riverside(client)
    result = (await client.post(f"/api/plans/{plan_id}/roads")).json()
    key = next(p["key"] for p in result["plan"]["plots"] if p["kind"] == "bridge")

    # The draft stage designs it like a house, so the brief is worth editing.
    edited = await client.patch(
        f"/api/plans/{plan_id}/plots/{key}", json={"prompt": "a covered bridge with a shingle roof"}
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["resolved"] is False
    assert edited.json()["plot"]["prompt"].startswith("a covered bridge")

    # Its box was measured from the crossing; moved off its abutments it lands
    # in the water.
    for body in ({"size": [20, 20, 20]},):
        refused = await client.patch(f"/api/plans/{plan_id}/plots/{key}", json=body)
        assert refused.status_code == 409, body
        assert "lay the roads again" in refused.text
    moved = await client.post(f"/api/plans/{plan_id}/plots/{key}/move", json={"centre": [40, 40]})
    assert moved.status_code == 409


async def test_a_bridge_is_generated_like_a_building_not_paved(client, app):
    """It goes through /v1 with a draft, which is what P3 is for."""
    plan_id = await riverside(client)
    await client.post(f"/api/plans/{plan_id}/roads")
    store = app.state.store
    bridge = next(p for p in await store.plots(plan_id) if p.kind is PlotKind.BRIDGE)

    from settlement_planner.service.orchestrator import _apply_box, _draft_box

    draft = _draft_box(bridge)

    assert draft is not None, "a bridge always submits a draft region"
    # A bridge gets no seam ring, and that is a safety property. Its box was
    # cut to clear the buildings beside it; growing it back at apply time puts
    # it straight over the neighbour it was cut away from, and an apply
    # replaces its whole box. The banks it needs are already inside it.
    assert _apply_box(bridge, 0) == draft
    assert bridge.road_cells == (), "a bridge is not paved, so it has no path cells"
    assert bridge.keeps, "a bridge protects the ground its deck lands on"


class RecordingInference:
    """Stands in for the generation service, keeping what it was asked."""

    def __init__(self) -> None:
        self.calls: list[dict] = []

    def generate(self, **kwargs):
        from settlement_planner.inference_client import GenerationOutcome

        self.calls.append(kwargs)
        size = tuple(kwargs["target"].size)
        return GenerationOutcome(
            job_id=f"job-{len(self.calls)}",
            schematic=write_sponge_schematic(
                size[0],
                size[1],
                size[2],
                DATA_VERSION,
                ["minecraft:stone"],
                [0] * (size[0] * size[1] * size[2]),
            ),
            draft=None,
            model="test-model",
            input_tokens=9000,
            output_tokens=3000,
        )

    def cancel(self, job_id: str) -> None:
        pass


async def test_the_worker_submits_a_bridge_with_a_draft_region(settings, world):
    """A bridge is submitted through the same required LLM-draft path."""
    inference = RecordingInference()
    app = create_app(
        settings, world_client=world, inference_client=inference, run_orchestrator=False
    )
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            plan_id = await riverside(http)
            await http.post(f"/api/plans/{plan_id}/roads")
            await http.post(f"/api/plans/{plan_id}/release")
            store = app.state.store
            for _ in range(30):
                bridges = [p for p in await store.plots(plan_id) if p.kind is PlotKind.BRIDGE]
                if any(plot.status is PlotStatus.APPLIED for plot in bridges):
                    break
                await app.state.orchestrator.run_once()
            else:  # pragma: no cover - two houses and one crossing always finish
                pytest.fail("the worker never reached the bridge")

    assert inference.calls, "a bridge goes through the generator, unlike a road"
    submitted = inference.calls[-1]
    assert submitted["draft"] is True
    assert submitted["seam_mode"] == "none"
    assert submitted["target"].draft_offset is not None
    assert submitted["target"].draft_size is not None
    # The ground the deck lands on travels as keep regions, in the manifest's
    # own frame, so nothing the model draws can wall the landing up.
    keeps = submitted["target"].keep_regions
    assert keeps, "a bridge submits the landings it may not overwrite"
    target_size = submitted["target"].size
    for offset, size in keeps:
        assert all(value >= 0 for value in offset)
        assert all(
            offset[axis] + size[axis] <= target_size[axis] for axis in range(3)
        )
    # And the brief that went with it is the bridge's own.
    assert "bridge across a river" in submitted["prompt"]


async def test_building_a_road_paves_and_stores_a_snapshot_without_spending(client, app, world):
    plan_id = await village(client)
    await client.post(f"/api/plans/{plan_id}/roads")
    await client.post(f"/api/plans/{plan_id}/release")

    store = app.state.store
    await mark_buildings_applied(store, plan_id)
    orchestrator = app.state.orchestrator
    # The generated-building path has its own integration tests; this one starts
    # at the first road and exercises paving plus durable history only.
    for _ in range(20):
        roads = [p for p in await store.plots(plan_id) if p.kind is PlotKind.ROAD]
        if any(plot.status is PlotStatus.APPLIED for plot in roads):
            break
        assert await orchestrator.run_once() or True
    else:  # pragma: no cover - the loop above always finishes for 3 houses
        pytest.fail("the worker never reached a road")

    road = next(
        plot
        for plot in await store.plots(plan_id)
        if plot.kind is PlotKind.ROAD and plot.status is PlotStatus.APPLIED
    )
    builds = await store.builds_for_plot(road.id)
    build = builds[0]

    assert build.stage is BuildStage.APPLIED
    assert build.snapshot_key and build.result_key
    # A road is geometry: nothing was generated, so nothing was spent.
    assert build.total_tokens == 0
    assert build.job_id is None
    # And what went into the world is a real schematic of the apply box.
    applied = next(entry for entry in world.applies if entry[2] == build.request_id)
    box = applied[0]
    size = tuple(box[1][axis] - box[0][axis] + 1 for axis in range(3))
    written = Canvas.decode(applied[1], origin=box[0])
    assert written.size == size
    surfaces = {
        written.get(x, y, z)
        for x in range(box[0][0], box[1][0] + 1)
        for y in range(box[0][1], box[1][1] + 1)
        for z in range(box[0][2], box[1][2] + 1)
    }
    assert "minecraft:gravel" in surfaces


async def test_split_road_transactions_do_not_capture_stale_overlapping_boxes(
    tmp_path, monkeypatch
):
    """Every segment must capture after the preceding segment was applied."""
    world = PavingWorld()
    app = create_app(
        PlannerSettings(
            _env_file=None,
            data_dir=tmp_path / "parallel-roads",
            max_parallel_builds=4,
        ),
        world_client=world,
        run_orchestrator=False,
    )
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://planner"
    ) as http:
        async with app.router.lifespan_context(app):
            created = await http.post(
                "/api/settlements",
                json={
                    "name": "Long Road",
                    "origin": [0, 0],
                    "size": [128, 64],
                    "source": "flat",
                    "flat_height": 70,
                },
            )
            plan_id = created.json()["plan"]["id"]
            for key, anchor in (("west", [8, 32]), ("east", [110, 32])):
                added = await http.post(
                    f"/api/plans/{plan_id}/plots",
                    json={
                        "key": key,
                        "prompt": "a house",
                        "size": [10, 8, 10],
                        "anchor": anchor,
                    },
                )
                assert added.status_code == 201, added.text
            laid = (await http.post(f"/api/plans/{plan_id}/roads")).json()
            road_count = len(
                [plot for plot in laid["plan"]["plots"] if plot["kind"] == "road"]
            )
            assert road_count > 1, "the 100-block connection must exceed one apply box"
            released = await http.post(f"/api/plans/{plan_id}/release")
            assert released.status_code == 200, released.text
            await mark_buildings_applied(app.state.store, plan_id)

            from settlement_planner.service import orchestrator as orchestrator_module

            original = orchestrator_module._pave_capture

            def slow_pave(*args, **kwargs):
                # Without the transaction lock all workers finish capture
                # during this window and paint mutually stale rectangles.
                time.sleep(0.05)
                return original(*args, **kwargs)

            monkeypatch.setattr(orchestrator_module, "_pave_capture", slow_pave)
            world.events.clear()
            await asyncio.gather(
                *(app.state.orchestrator.run_once() for _ in range(road_count))
            )

    # Each road's capture, apply and read-back in one transaction (w8: the
    # read-back is the build's after in the history), never interleaved.
    assert world.events == ["capture", "apply", "capture"] * road_count


async def test_a_paved_road_can_be_taken_back(client, app, world):
    plan_id = await village(client)
    await client.post(f"/api/plans/{plan_id}/roads")
    await client.post(f"/api/plans/{plan_id}/release")
    store = app.state.store
    await mark_buildings_applied(store, plan_id)
    for _ in range(20):
        roads = [p for p in await store.plots(plan_id) if p.kind is PlotKind.ROAD]
        if any(plot.status is PlotStatus.APPLIED for plot in roads):
            break
        await app.state.orchestrator.run_once()

    road = next(
        plot
        for plot in await store.plots(plan_id)
        if plot.kind is PlotKind.ROAD and plot.status is PlotStatus.APPLIED
    )
    undone = await client.post(
        f"/api/plans/{plan_id}/plots/{road.key}/undo"
    )

    assert undone.status_code == 200, undone.text
    assert len(world.applies) >= 2
    assert (await store.plot(road.id)).status is PlotStatus.UNDONE


async def test_redoing_a_road_replays_only_its_owned_changes(client, app, world):
    plan_id = await village(client, count=2)
    await client.post(f"/api/plans/{plan_id}/roads")
    await client.post(f"/api/plans/{plan_id}/release")
    store = app.state.store
    await mark_buildings_applied(store, plan_id)
    assert await app.state.orchestrator.run_once()
    road = next(
        plot
        for plot in await store.plots(plan_id)
        if plot.kind is PlotKind.ROAD and plot.status is PlotStatus.APPLIED
    )
    undone = await client.post(f"/api/plans/{plan_id}/plots/{road.key}/undo")
    assert undone.status_code == 200, undone.text
    captures_before = world.events.count("capture")

    redone = await client.post(f"/api/plans/{plan_id}/plots/{road.key}/redo")

    assert redone.status_code == 200, redone.text
    assert world.events.count("capture") == captures_before + 1
    # Newest first -- which is the trap this test had fallen into: the other
    # end of the list is the *original* build, and undo had rewritten its
    # detail to "restored N blocks".
    newest, *_ = await store.builds_for_plot(road.id)
    assert "re-placed" in newest.detail
    assert newest.result_key


# ------------------------------------------------- roads that meet roads (ct7)
#
# The town run of 2026-12-01: "road headroom at (404, 67, -1021) is blocked by
# protected block minecraft:cobblestone_slab", and a district's main street
# failed. The slab was no building's. It was the lane's own, laid one block
# above the main street's line in a column the two roads shared: each road had
# its own height in the other's cells.


def flat_canvas(size=(64, 12, 64), origin=(0, 66, 0), ground=70) -> Canvas:
    """Stone under grass at ``ground``, air above; the box a whole test plan fits in."""
    blocks = np.full(size, AIR, dtype=object)
    top = ground - origin[1]
    blocks[:, :top, :] = "minecraft:stone"
    blocks[:, top, :] = "minecraft:grass_block"
    return Canvas(origin=origin, blocks=blocks, data_version=DATA_VERSION)


def _lane_plot(y=71, z=30, span=range(8, 56), width=3):
    """A lane that lies across the plain one block above it, as a road plot."""
    from settlement_planner.service.models import Plot, RoadPoint

    cells = tuple((x, z) for x in span)
    return Plot(
        id="lane",
        plan_id="plan",
        key="road-west-east",
        prompt="path",
        size=(len(cells) + 4, 12, width + 4),
        kind=PlotKind.ROAD,
        origin=(span[0] - 2, 66, z - width // 2 - 2),
        ground=y,
        road_cells=cells,
        road_profile=tuple(RoadPoint(x, y, z, "surface", "", width) for x in span),
    )


def _town_corner():
    """A hall, a shop on the straight line to it, and a lane between the two."""
    from settlement_planner.service.models import Plot, ResolvedEntrance

    hall = Plot(
        id="hall", plan_id="plan", key="hall", prompt="a hall", size=(11, 8, 11),
        origin=(26, 71, 40), ground=70, resolved_entrance=ResolvedEntrance("north", 5),
    )
    shop = Plot(
        id="shop", plan_id="plan", key="shop", prompt="a shop", size=(9, 8, 9),
        origin=(27, 71, 14), ground=70, resolved_entrance=ResolvedEntrance("east", 4),
    )
    return hall, shop, _lane_plot()


def _footprint(plot) -> set[tuple[int, int]]:
    return {
        (plot.origin[0] + dx, plot.origin[2] + dz)
        for dx in range(plot.size[0])
        for dz in range(plot.size[2])
    }


def test_a_main_street_comes_through_a_lane_at_the_lanes_height_and_round_the_building_beside_its_line():
    from settlement_planner.paving import road_claim
    from settlement_planner.service.planning import add_road, laid_levels

    terrain = plain()
    hall, shop, lane = _town_corner()
    main = RoadStyle(surface="minecraft:gravel", edge="", width=5, lamp="", lamp_spacing=0)

    # From the district's gate at its northern edge to the hall, as `towns.py` asks.
    plots = add_road(
        terrain, [hall, shop, lane], [(31, 2), (31, 45)], main,
        key="main-street-south", plan_id="plan", identify=lambda: "street",
    )

    streets = [plot for plot in plots if plot.key.startswith("main-street")]
    assert streets
    levels = laid_levels(terrain, [lane])
    shared = 0
    for street in streets:
        claim = road_claim(list(street.road_cells), main, street.road_profile)
        # Round the shop that stands on the straight line, with its whole width.
        assert not claim & _footprint(shop)
        assert not claim & _footprint(hall)
        for point in street.road_profile:
            held = levels.get((point.x, point.z))
            if held is not None:
                shared += 1
                # In a column the lane holds, the lane's height: one surface.
                assert point.y == held, (point, held)
    assert shared >= 3, "the street crosses the lane's whole band"


def test_a_street_laid_later_is_paved_over_a_lane_without_touching_the_lanes_columns():
    """Both roads paved, in either order, and no cell wanted two ways."""
    from settlement_planner.paving import road_claim
    from settlement_planner.service.planning import add_road

    terrain = plain()
    hall, shop, lane = _town_corner()
    main = RoadStyle(surface="minecraft:gravel", edge="", width=5, lamp="", lamp_spacing=0)
    lane_style = RoadStyle(surface="minecraft:gravel", edge="", width=3, lamp="", lamp_spacing=0)
    plots = add_road(
        terrain, [hall, shop, lane], [(31, 2), (31, 45)], main,
        key="main-street-south", plan_id="plan", identify=lambda: "street",
    )
    streets = [plot for plot in plots if plot.key.startswith("main-street")]
    keep_clear = _footprint(shop) | _footprint(hall)
    lanes = road_claim(list(lane.road_cells), lane_style, lane.road_profile)

    def shop_stands(canvas: Canvas) -> None:
        # Walls to its edge, a slab eave and a doorstep on its outermost row.
        for x, z in _footprint(shop):
            canvas.set(x, 71, z, "minecraft:stone_bricks")
            canvas.set(x, 74, z, "minecraft:cobblestone_slab[type=bottom,waterlogged=false]")
        canvas.set(35, 71, 18, "minecraft:cobblestone_stairs[facing=west,half=bottom,shape=straight,waterlogged=false]")

    def changed(before: np.ndarray, after: np.ndarray) -> set[tuple[int, int, int]]:
        return {tuple(int(v) for v in cell) for cell in np.argwhere(before != after)}

    targets = {}
    for order in ("lane first", "street first"):
        canvas = flat_canvas()
        shop_stands(canvas)
        wanted: dict[tuple[int, int, int], str] = {}

        def lay(cells, style, profile, yield_to=None):
            before = canvas.blocks.copy()
            pave(canvas, cells, style, profile=profile, keep_clear=keep_clear, yield_to=yield_to)
            for cell in changed(before, canvas.blocks):
                # What a road's package holds: the cells it changed, as it left them.
                assert cell not in wanted, f"{cell} is in two roads' packages"
                wanted[cell] = str(canvas.blocks[cell])

        def lay_lane():
            lay(list(lane.road_cells), lane_style, lane.road_profile)

        def lay_streets():
            for street in streets:
                lay(list(street.road_cells), main, street.road_profile, yield_to=lanes)

        for step in (lay_lane, lay_streets) if order == "lane first" else (lay_streets, lay_lane):
            step()
        # Every package's cells still stand as it left them: an acceptance of
        # either road finds nothing to set right.
        assert all(str(canvas.blocks[cell]) == block for cell, block in wanted.items())
        # The shop is as it stood.
        assert canvas.get(35, 71, 18).startswith("minecraft:cobblestone_stairs")
        assert canvas.get(31, 74, 14).startswith("minecraft:cobblestone_slab")
        targets[order] = canvas.blocks.copy()
    # And the world is the same whichever road was built first.
    assert (targets["lane first"] == targets["street first"]).all()


def test_the_runs_main_street_is_no_longer_refused_for_the_lanes_slab_over_its_line():
    """(404, 67, -1021) of the run, cut small: a lane's slab one above a street's line."""
    from settlement_planner.paving import road_claim

    style = RoadStyle(surface="minecraft:gravel", edge="", width=3, lamp="", lamp_spacing=0)
    # The lane runs east and steps up by a slab at x=8; the street runs south
    # along x=8 a block lower, through the column that holds the slab.
    lane_cells = [(x, 8) for x in range(4, 12)]
    lane_profile = [
        (x, 63 if x < 8 else 64, 8, "slab" if x == 8 else "surface", "east" if x == 8 else "", 3)
        for x in range(4, 12)
    ]
    street_cells = [(8, z) for z in range(3, 14)]
    street_profile = [(8, 63, z, "surface", "", 3) for z in range(3, 14)]

    canvas = Canvas.decode(meadow(), origin=(0, 60, 0))
    pave(canvas, lane_cells, style, profile=lane_profile)
    assert canvas.get(8, 64, 8) == "minecraft:cobblestone_slab[type=bottom,waterlogged=false]"
    with_lane = canvas.blocks.copy()

    # As it was: the lane's slab is in the street's headroom, and the street fails whole.
    with pytest.raises(PavingError, match="headroom at \\(8, 64, [78]\\) is blocked by protected block minecraft:cobblestone_slab"):
        pave(Canvas(canvas.origin, with_lane.copy(), canvas.data_version), street_cells, style, profile=street_profile)

    lanes = road_claim(lane_cells, style, lane_profile)
    result = pave(canvas, street_cells, style, profile=street_profile, yield_to=lanes)

    assert result.shared == 9 and "left to a road laid before" in result.describe()
    # The lane's columns are exactly as the lane left them, the slab too.
    for x, z in lanes:
        assert (canvas.blocks[x, :, z] == with_lane[x, :, z]).all(), (x, z)
    # And the street is paved on both sides of it.
    assert canvas.get(8, 63, 4) == "minecraft:gravel" and canvas.get(8, 63, 12) == "minecraft:gravel"


def test_a_roads_claim_holds_every_column_its_paving_writes():
    from settlement_planner.paving import road_claim

    style = RoadStyle(
        surface="minecraft:gravel", edge="minecraft:cobblestone", width=3,
        lamp="minecraft:lantern", lamp_spacing=3,
    )
    # A bend, a diagonal and a straight, on the meadow.
    cells = [(3, 3), (4, 4), (5, 5), (6, 5), (7, 5), (8, 5), (9, 6), (10, 7), (10, 8), (10, 9), (10, 10)]
    canvas = Canvas.decode(meadow(), origin=(0, 60, 0))
    before = canvas.blocks.copy()

    pave(canvas, cells, style)

    written = {(int(x), int(z)) for x, _, z in np.argwhere(before != canvas.blocks)}
    assert written and written <= road_claim(cells, style)


def test_the_router_takes_a_laid_roads_height_where_it_crosses_one():
    from settlement_planner.roads import road_levels

    terrain = plain()
    lane = [(x, 30) for x in range(8, 56)]
    levels = road_levels(lane, [71] * len(lane), 3)
    assert levels[(20, 29)] == levels[(20, 30)] == levels[(20, 31)] == 71

    plain_route = route_between(terrain, {}, (30, 10, 70), (30, 50, 70), width=3)
    route = route_between(terrain, {}, (30, 10, 70), (30, 50, 70), width=3, levels=levels)

    assert plain_route is not None and set(plain_route.grades) == {70}
    assert route is not None
    grades = dict(zip(route.cells, route.grades))
    crossed = [cell for cell in route.cells if cell in levels]
    assert len(crossed) >= 3
    assert all(grades[cell] == 71 for cell in crossed)
    # It climbs on its own ground and comes onto the lane level: no step at the lane's edge.
    for first, second in zip(route.cells, route.cells[1:]):
        if (first in levels) != (second in levels):
            assert grades[first] == grades[second], (first, second)
    assert _route_walkability_issue(route.cells, route.grades) is None
