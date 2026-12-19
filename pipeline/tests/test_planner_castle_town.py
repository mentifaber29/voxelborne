"""The castle town of 2026-12-01 planned again on its own ground (rounds ct30 and following).

No model and no world: the planning model's answers and the ground are the
run's (``castle_town.py``). The run itself ended with eight notes of "no main
street to the gate towards ..." and two of the wall's four gates closed
(docs/phases/ct24.md, section 4).
"""
from __future__ import annotations

import asyncio

import numpy as np
import pytest

from castle_town import Planned, plan_castle_town, run_record
from settlement_planner.program import validate_road_style
from settlement_planner.service.models import Plot, PlotKind
from settlement_planner.service.planning import PlanningError
from settlement_planner.service.towns import LANE_WIDTH, _crossing, _street, keep_ways
from settlement_planner.site import Occupancy, Terrain
from settlement_planner.town_layout import FIT_CLOSE, Fit, Rect, Slot, resize, side_for_plots
from settlement_planner.town_wall import BORDER, RING


@pytest.fixture(scope="module")
def planned(tmp_path_factory) -> Planned:
    # Planned once for the module: a minute of routing. No test's loop is running here.
    return asyncio.run(plan_castle_town(tmp_path_factory.mktemp("castle-town") / "planner"))


def _streets(planned: Planned, key: str, name: str) -> list[dict]:
    return [p for p in planned.plots(key, "road") if p["key"] == name or p["key"].startswith(f"{name}-")]


def _width(plots: list[dict]) -> int:
    return max(point["width"] for plot in plots for point in plot["roadProfile"])


def test_the_run_is_the_one_of_the_record():
    record = run_record()
    assert [d["key"] for d in record["town"]["districts"]] == ["castle", "market", "crafts", "homes"]
    assert sum(d["buildings"] for d in record["town"]["districts"]) == 50
    assert sum("no main street" in note for ran in record["ran"].values() for note in ran["notes"]) == 5
    assert sum("the wall is closed there" in note for note in record["wall_notes"]) == 2


def test_every_district_is_planned_with_one_composition_and_all_its_buildings(planned):
    assert planned.model_calls == 5
    for district in planned.town["districts"]:
        assert district["state"] == "fixed"
        assert len(planned.plots(district["key"], "building")) == district["buildings"], district["notes"]


def test_a_main_street_at_the_towns_width_leads_from_every_gate_between_two_districts(planned):
    """ct30: the run had none between the castle and the market, the castle and the crafts, the homes and anything."""
    assert not [note for note in planned.notes() if "no main street" in note]
    width = planned.town["mainRoad"]["width"]
    assert width == 5
    joints = 0
    for district in planned.town["districts"]:
        for gate in district["gates"]:
            streets = _streets(planned, district["key"], f"main-street-{gate['to']}")
            assert streets, (district["key"], gate["to"])
            cells = {tuple(cell) for plot in streets for cell in plot["roadCells"]}
            assert tuple(gate["cell"]) in cells, f"{district['key']}'s street does not reach its gate to {gate['to']}"
            assert _width(streets) == width, (district["key"], gate["to"])
            # The neighbour's street ends on the cell across the edge: the two meet.
            other = planned.district(gate["to"])
            back = next(g for g in other["gates"] if g["to"] == district["key"])
            assert abs(back["cell"][0] - gate["cell"][0]) + abs(back["cell"][1] - gate["cell"][1]) == 1
            joints += 1
    assert joints >= 6, "the castle is joined to each of its three neighbours, from both sides"


def test_the_streets_of_a_districts_gates_meet_and_reach_its_focal_building(planned):
    for district in planned.town["districts"]:
        roads = planned.plots(district["key"], "road")
        streets = [p for p in roads if p["key"].startswith("main-street-") and "-gate" not in p["key"] and "heart" not in p["key"]]
        if not streets:
            continue
        ends: dict[str, set[tuple[int, int]]] = {}
        for plot in streets:
            name = plot["key"].rstrip("0123456789").rstrip("-") if plot["key"][-1].isdigit() else plot["key"]
            ends.setdefault(name, set()).update(tuple(cell) for cell in plot["roadCells"])
        shared = set.intersection(*ends.values())
        assert shared, f"the main streets of {district['key']} do not meet"
        # The focal building's doorway is on a road: the crossing's own link, or a street that ends there.
        focal = max(planned.plots(district["key"], "building"), key=lambda p: (p["priority"], p["size"][0] * p["size"][2]))
        door = planned.plans[district["key"]]["plots"]
        door = next(p for p in door if p["key"] == focal["key"])
        every = {tuple(cell) for plot in roads for cell in plot["roadCells"]}
        entrance = focal.get("entranceWorld")
        if entrance is not None:
            assert (entrance[0], entrance[2]) in every, district["key"]


def test_every_gate_of_the_wall_is_open_with_a_street_to_it(planned):
    """ct30: the run's south and west gates stayed wall."""
    wall = planned.town["wall"]
    assert wall["laid"] is True
    assert sorted(gate["side"] for gate in wall["gates"]) == ["east", "north", "south", "west"]
    assert not [note for note in wall["notes"] if "closed" in note]
    for gate in wall["gates"]:
        streets = _streets(planned, gate["district"], f"main-street-{gate['side']}-gate")
        assert streets, gate
        assert tuple(gate["cell"]) in {tuple(cell) for plot in streets for cell in plot["roadCells"]}


def test_buildings_keep_a_lanes_width_behind_the_walls_ring(planned):
    assert BORDER == RING + LANE_WIDTH
    for district in planned.town["districts"]:
        x0, z0, width, depth = district["rect"]
        for plot in planned.plots(district["key"], "building"):
            x, _, z = plot["origin"]
            assert x0 + BORDER <= x and x + plot["size"][0] <= x0 + width - BORDER, plot["key"]
            assert z0 + BORDER <= z and z + plot["size"][2] <= z0 + depth - BORDER, plot["key"]


# ---- the pieces, on flat ground


def _flat(width: int = 48, depth: int = 48) -> Terrain:
    return Terrain.flat((width, depth), height=64, origin=(100, 200))


def _house(key: str, x: int, z: int, width: int, depth: int) -> Plot:
    return Plot(
        id=f"plot_{key}", plan_id="plan", key=key, prompt="A house.", size=(width, 6, depth), kind=PlotKind.BUILDING,
        origin=(x, 64, z), ground=64, clearance=3,
    )


def test_a_way_is_kept_from_each_gate_to_the_middle():
    terrain = _flat()
    reserved = Occupancy.empty(terrain.shape)
    keep_ways(reserved, terrain, [((100, 210), "west"), ((130, 247), "south")], width=7)
    taken = reserved.taken
    # From the west gate straight in along its row, seven wide, to the middle column ...
    assert taken[0:25, 7:14].all() and not taken[0:20, 14].any() and not taken[0:20, 6].any()
    # ... along the middle column to the middle; and from the south gate up its column, then along the middle row.
    assert taken[21:28, 10:25].all()
    assert taken[27:34, 24:48].all() and taken[24:31, 21:28].all()
    # Nothing else: the quarter no gate leads through is free.
    assert not taken[34:, :20].any()
    # A gate that is not on this ground is no way.
    untouched = Occupancy.empty(terrain.shape)
    keep_ways(untouched, terrain, [((0, 0), "north")], width=7)
    assert not untouched.taken.any()


def test_a_street_is_as_wide_as_the_ground_between_the_buildings_lets_it_be():
    terrain = _flat()
    main = validate_road_style({"surface": "minecraft:cobblestone", "edge": "minecraft:stone_bricks", "width": 5})
    # Two rows of houses across the whole ground, three apart: a way three wide between them and no more.
    wall_of_houses = [_house("north", 100, 200, 48, 22), _house("south", 100, 225, 48, 23)]
    laid, width = _street(terrain, wall_of_houses, [(100, 223), (147, 223)], main, "main-street-east", "plan")
    assert width == 3
    street = laid[len(wall_of_houses) :]
    assert street and all(p.kind is PlotKind.ROAD for p in street)
    assert max(point.width for p in street for point in p.road_profile) == 3
    # With five between them the street has the town's width.
    apart = [_house("north", 100, 200, 48, 21), _house("south", 100, 226, 48, 22)]
    _, width = _street(terrain, apart, [(100, 223), (147, 223)], main, "main-street-east", "plan")
    assert width == 5
    # One block of way: a path one wide. None at all: refused, as before.
    _, width = _street(terrain, [_house("north", 100, 200, 48, 23), _house("south", 100, 224, 48, 24)], [(100, 223), (147, 223)], main, "s", "plan")
    assert width == 1
    with pytest.raises(PlanningError):
        _street(terrain, [_house("north", 100, 200, 48, 23), _house("south", 100, 223, 20, 25), _house("more", 121, 224, 27, 24)], [(100, 223), (147, 223)], main, "s", "plan")


def test_the_crossing_is_the_middle_or_the_nearest_ground_a_road_can_end_on():
    terrain = _flat()
    assert _crossing(terrain, []) == (124, 224)
    # A building over the middle: the nearest cell that is not beside it (a road's end that near is its doorway).
    house = _house("hall", 120, 220, 8, 8)
    crossing = _crossing(terrain, [house])
    assert crossing is not None
    assert not (118 <= crossing[0] <= 129 and 218 <= crossing[1] <= 229)
    # Water over the whole middle: no crossing.
    water = np.zeros(terrain.shape, dtype=bool)
    water[10:40, 10:40] = True
    wet = Terrain(origin=terrain.origin, surface=terrain.surface, water=water)
    assert _crossing(wet, []) is None


# ---- ct31: a district's ground from its footprints


def test_no_district_of_the_run_is_larger_than_the_run_made_it_but_the_castle_with_its_three_streets(planned):
    """ct31: the run set the market to 110 by 110 for 14 buildings, a third larger a side at each try."""
    record = run_record()
    area = {d["key"]: d["rect"][2] * d["rect"][3] for d in planned.town["districts"]}
    ran = {key: value["rect"][2] * value["rect"][3] for key, value in record["ran"].items()}
    assert area["market"] <= 0.7 * ran["market"], "110 by 110 in the run"
    assert area["crafts"] < ran["crafts"] and area["homes"] < ran["homes"]
    # The castle holds three ways to its gates now and a border of six: more than the run's 63 by 63.
    assert area["castle"] <= 80 * 80
    assert sum(area.values()) <= 0.9 * sum(ran.values())
    for district in planned.town["districts"]:
        footprints = sum(p["size"][0] * p["size"][2] for p in planned.plots(district["key"], "building"))
        assert footprints / area[district["key"]] >= 0.22, district["key"]
        note = next(note for note in district["notes"] if "set anew to fit its buildings" in note)
        assert "grounds tried that holds them" in note and "first sketched" in note


def test_the_ground_is_read_once_for_the_sketch_and_again_only_where_a_try_reaches_past_it(planned):
    # The town's ground, then for each district its sketch and what it grew to: no survey a try on smaller ground.
    assert len(planned.ground.asked) <= 1 + 3 * 4


def test_the_first_ground_is_what_the_footprints_need_inside_the_border_and_beside_the_ways():
    record = run_record()
    sizes = [plot["size"] for plot in record["districts"]["market"]["plots"]]
    assert len(sizes) == 14
    # The run's first ground: 60 by 60, from the number. What its footprints need, with gaps of 4:
    assert side_for_plots(sizes, 4) == 73
    # ... inside a border of 6, and beside two ways 7 wide from an edge to the middle each.
    assert side_for_plots(sizes, 4, (1, 1), 6) == 85
    assert 88 <= side_for_plots(sizes, 4, (1, 1), 6, ways=2, way_width=7) <= 92
    # Below this the footprints with their gaps do not fit at all: nothing under it is tried.
    assert side_for_plots(sizes, 4, (1, 1), 6, slack=1.0) == 76


def _walk(start: int, floor: int, holds, of: int = 10) -> tuple[list[int], int | None]:
    fit, side, tried = Fit(floor=floor), start, []
    while side is not None:
        tried.append(side)
        assert len(tried) <= 12
        side = fit.next(side, 0 if holds(side) else max(1, of // 5), of)
    return tried, fit.held


def test_the_search_closes_in_on_the_smallest_ground_that_holds_the_buildings():
    # The estimate holds: down between it and the floor until two sides are one ground.
    tried, held = _walk(65, 58, lambda side: side >= 63)
    assert held == 63 and tried == [65, 61, 63]
    # It does not: up in small steps, then in between. Never a third more a side.
    tried, held = _walk(83, 74, lambda side: side >= 88)
    assert held is not None and 88 <= held <= 88 + max(2, round(88 * FIT_CLOSE)) + 1
    assert all(later <= earlier * 1.2 for earlier, later in zip(tried, tried[1:]))
    # Far off (most buildings left out) the steps are large at first.
    fit = Fit(floor=30)
    assert fit.next(40, 9, 10) == 54 and fit.next(54, 1, 10) == 59
    # A ground that holds them all at the first try, at the floor: taken.
    tried, held = _walk(40, 40, lambda side: True)
    assert tried == [40] and held == 40
    # No ground ever holds them: the search goes on growing; its caller ends it.
    fit, side = Fit(floor=30), 40
    for _ in range(8):
        side = fit.next(side, 1, 10)
    assert fit.held is None and side > 60


def test_a_district_wider_than_the_heart_grows_as_the_pinwheel_lies_not_centred():
    """ct31: centred on the heart's edge it hangs over both corners, and its neighbours lose the room that keeps their gates."""
    heart = Slot("market", 85, state="fixed", rect=Rect(-42, -42, 85, 85))
    south = Slot("harbour", 123, near="market", side="south", state="claimed", rect=Rect(-80, 43, 123, 123))
    grown = resize([heart, south], "harbour", 103)
    # Flush with the heart's east corner and past its west one, as a district of that size is first laid.
    assert grown == Rect(43 - 103, 43, 103, 103)
    east = Slot("craft", 126, near="market", side="east", state="claimed", rect=Rect(43, -42, 126, 126))
    assert resize([heart, east], "craft", 103) == Rect(43, -42, 103, 103)
    # Narrower than the edge it lies against: about the middle of the stretch they share, as before.
    small = Slot("yard", 40, near="market", side="south", state="claimed", rect=Rect(-20, 43, 40, 40))
    assert resize([heart, small], "yard", 60) == Rect(-31, 43, 60, 60)
