"""A town's wall (ct19): the line round the districts, whose cell is whose, its heights, towers and gates."""
from __future__ import annotations

import numpy as np
import pytest

from settlement_planner.paving import Canvas
from settlement_planner.program import ProgramError
from settlement_planner.site import Terrain
from settlement_planner.town import EXAMPLE_TOWN, build_town_system_prompt, district_prompt, validate_town
from settlement_planner.town_layout import Rect
from settlement_planner.town_wall import (
    GATE_HALF,
    PIECE,
    RING,
    THICKNESS,
    TOWER,
    TOWER_RISE,
    WallStyle,
    lay_wall,
    open_ground,
    outer_sides,
    reserve_ground,
    validate_wall,
)
from settlement_planner.walling import raise_wall

STONE = WallStyle(material="minecraft:stone_bricks", height=5)

#: The castle town of 2026-12-01 (pool server 7): the heart, a district on three sides of it.
RUN = {
    "castle": Rect(348, -1115, 105, 105),
    "market": Rect(453, -1115, 105, 105),
    "craft": Rect(348, -1220, 105, 105),
    "homes": Rect(243, -1115, 105, 105),
}


def flat(height: int = 64):
    return lambda x, z: (height, False)


def inside(rects, cell) -> bool:
    return any(rect.contains(cell) for rect in rects.values())


def outline(rects) -> set[tuple[int, int]]:
    """Every cell of the town that touches ground outside it, across an edge or a corner."""
    found = set()
    for rect in rects.values():
        for x in range(rect.x, rect.x1):
            for z in range(rect.z, rect.z1):
                if (x in (rect.x, rect.x1 - 1) or z in (rect.z, rect.z1 - 1)) and any(
                    not inside(rects, (x + dx, z + dz)) for dx in (-1, 0, 1) for dz in (-1, 0, 1)
                ):
                    found.add((x, z))
    return found


def closed(cells: set[tuple[int, int]]) -> bool:
    """One loop: every cell has exactly two neighbours across an edge, and all hang together."""
    def near(cell):
        x, z = cell
        return [n for n in ((x + 1, z), (x - 1, z), (x, z + 1), (x, z - 1)) if n in cells]

    if any(len(near(cell)) != 2 for cell in cells):
        return False
    start = next(iter(cells))
    seen, todo = {start}, [start]
    while todo:
        for n in near(todo.pop()):
            if n not in seen:
                seen.add(n)
                todo.append(n)
    return len(seen) == len(cells)


def walk_of(column, edge) -> int:
    """The wall walk's height under a column of a stretch: the parapet stands one above it, a merlon two."""
    if (column.x, column.z) not in edge:
        return column.top
    return column.top - 1 - int((column.x + column.z) % 2 == 0)


# ------------------------------------------------------------------ the line


def test_the_runs_four_districts_get_one_closed_wall_and_every_cell_is_one_districts():
    line = lay_wall(RUN, flat(), STONE)
    edge = outline(RUN)
    assert closed(edge), "the outermost cells of the town are one loop"

    # Every cell of that loop carries wall, and nothing outside the town does.
    cells = line.cells()
    assert edge <= set(cells)
    assert all(inside(RUN, cell) for cell in cells)
    assert line.length == len(edge) and line.wet == 0

    # No cell is in two pieces, and each piece lies on its own district's ground.
    count = sum(len(piece.columns) for piece in line.pieces)
    assert count == len(cells), "no cell is in two pieces"
    for piece in line.pieces:
        assert all(RUN[piece.district].contains((c.x, c.z)) for c in piece.columns), piece.key
    assert {piece.district for piece in line.pieces} == set(RUN)
    # The castle is walled in on three sides: its only edge on the town's outside is the south
    # one, and its two northern corners each close an inner corner of the line.
    assert {piece.key.split("-")[1] for piece in line.of("castle") if piece.part == "stretch"} == {"south", "inner"}

    # A stretch is a package an agent builds: none longer than PIECE cells of line.
    for piece in line.pieces:
        if piece.part == "stretch":
            assert sum(1 for c in piece.columns if (c.x, c.z) in edge) <= PIECE, piece.key


def test_the_wall_has_a_tower_at_every_corner_that_turns_outward_and_none_at_the_two_that_turn_in():
    line = lay_wall(RUN, flat(), STONE)
    towers = {(piece.district, piece.key) for piece in line.pieces if piece.part == "tower"}
    assert towers == {
        ("craft", "tower-north-west"),
        ("craft", "tower-north-east"),
        ("market", "tower-north-east"),
        ("market", "tower-south-east"),
        ("homes", "tower-south-west"),
        ("homes", "tower-north-west"),
    }
    tower = next(piece for piece in line.pieces if piece.district == "craft" and piece.key == "tower-north-west")
    assert len(tower.columns) == TOWER * TOWER
    assert {(c.x, c.z) for c in tower.columns} == {(348 + dx, -1220 + dz) for dx in range(TOWER) for dz in range(TOWER)}
    # Its platform stands above the wall walk; its rim is a parapet with a merlon at each corner.
    platform = 64 + STONE.height + TOWER_RISE
    tops = {(c.x - 348, c.z + 1220): c.top for c in tower.columns}
    assert tops[(2, 2)] == platform and tops[(0, 1)] == platform + 1 and tops[(0, 0)] == platform + 2

    # Where the craft quarter's edge meets the homes' the line turns inward. Three districts
    # meet in that corner and each builds its own cell of it: the craft quarter the end of its
    # west side, the homes the end of their north side, the castle the cell between the two.
    cells = line.cells()
    whose = {(c.x, c.z): piece for piece in line.pieces for c in piece.columns}
    assert whose[(348, -1116)].district == "craft" and whose[(348, -1116)].key.startswith("wall-west-")
    assert whose[(347, -1115)].district == "homes" and whose[(347, -1115)].key.startswith("wall-north-")
    assert whose[(348, -1115)].district == "castle" and whose[(348, -1115)].key == "wall-inner-1"
    assert all(cells[cell].part == "parapet" for cell in ((348, -1116), (347, -1115), (348, -1115)))


def test_the_wall_is_two_deep_a_parapet_with_merlons_outside_and_the_walk_behind_it():
    line = lay_wall(RUN, flat(), STONE)
    cells = line.cells()
    edge = outline(RUN)
    # In the middle of the craft quarter's north edge, away from towers and gates.
    for x in (380, 381):
        outer, inner = cells[(x, -1220)], cells[(x, -1219)]
        assert outer.part == "parapet" and inner.part == "walk"
        assert inner.top == 64 + STONE.height
        assert outer.top == inner.top + 1 + int((x - 1220) % 2 == 0)
    assert (380, -1218) not in cells, f"the wall is {THICKNESS} cells deep"
    assert all(cells[cell].part in {"parapet", "tower", "gate"} for cell in edge)


def test_the_wall_follows_the_ground_in_steps_of_one_across_every_districts_edge():
    """A hill under the north-west of the town and a cliff on the castle's south edge."""
    def ground(x, z):
        hill = max(0, 12 - (abs(x - 348) + abs(z + 1168)) // 3)
        cliff = 9 if (x >= 400 and z > -1030) else 0
        return (64 + hill + cliff, False)

    line = lay_wall(RUN, ground, STONE)
    cells = line.cells()
    assert closed(outline(RUN) & set(cells))
    edge = outline(RUN)
    walks = {cell: walk_of(c, edge) for cell, c in cells.items() if not _in_tower(line, cell)}
    for (x, z), level in walks.items():
        # Never lower than its own ground asks for.
        assert level >= ground(x, z)[0] + STONE.height
        for near in ((x + 1, z), (x, z + 1)):
            if near in walks:
                assert abs(walks[near] - level) <= 1, f"a jump in the wall walk between {(x, z)} and {near}"
    # At the cliff's foot the wall is as high as the cliff asks, and comes down a block a cell.
    assert walks[(399, -1011)] == 64 + 9 + STONE.height - 1
    assert walks[(395, -1011)] == 64 + 9 + STONE.height - 5
    # Far from both it is the plain wall.
    assert walks[(500, -1011)] == 64 + 9 + STONE.height and walks[(300, -1011)] == 64 + STONE.height
    # The step between two districts' stretches is legal too: homes and craft meet at (348, -1116).
    assert abs(walks[(348, -1116)] - walks[(347, -1115)]) <= 2  # diagonal neighbours, one cell between them


def _in_tower(line, cell) -> bool:
    return any(piece.part == "tower" and any((c.x, c.z) == cell for c in piece.columns) for piece in line.pieces)


def test_the_wall_has_a_gate_on_each_side_of_the_town_on_the_stretch_furthest_out():
    line = lay_wall(RUN, flat(), STONE)
    gates = {gate.side: gate for gate in line.gates}
    assert set(gates) == {"north", "east", "south", "west"}
    assert gates["north"].district == "craft" and gates["north"].cell[1] == -1220
    assert gates["east"].district == "market" and gates["east"].cell[0] == 557
    assert gates["west"].district == "homes" and gates["west"].cell[0] == 243
    # Three districts end on the town's south side: the gate is the one in the town's middle.
    assert gates["south"].district == "castle" and gates["south"].cell[1] == -1011
    assert abs(gates["south"].cell[0] - 400) <= 2

    cells = line.cells()
    for gate in line.gates:
        assert cells[gate.cell].part == "gate"
        way = [cell for cell, c in cells.items() if c.part == "gate" and abs(cell[0] - gate.cell[0]) + abs(cell[1] - gate.cell[1]) <= GATE_HALF + THICKNESS]
        assert len(way) == (2 * GATE_HALF + 1) * THICKNESS
    assert sum(1 for c in cells.values() if c.part == "gate") == 4 * (2 * GATE_HALF + 1) * THICKNESS
    # A town may be asked for fewer; at least one stays.
    assert [g.side for g in lay_wall(RUN, flat(), STONE, gate_sides=["south"]).gates] == ["south"]


def test_water_in_the_line_the_wall_stops_at_each_bank_with_a_tower():
    """A river twelve cells wide runs north to south through the craft quarter and the castle."""
    def ground(x, z):
        return (60, True) if 420 <= x < 432 else (64, False)

    line = lay_wall(RUN, ground, STONE)
    cells = line.cells()
    assert not any(420 <= x < 432 for x, _ in cells), "no cell of the wall stands in the water"
    assert line.wet == 2 * 12
    assert any("water" in note for note in line.notes)
    banks = {(piece.district, piece.key) for piece in line.pieces if "bank" in piece.key}
    assert banks == {
        ("craft", "tower-north-bank-1"),
        ("craft", "tower-north-bank-2"),
        ("castle", "tower-south-bank-1"),
        ("castle", "tower-south-bank-2"),
    }
    west_bank = next(p for p in line.pieces if p.district == "craft" and p.key == "tower-north-bank-1")
    assert {(c.x, c.z) for c in west_bank.columns} == {(419 - dx, -1220 + dz) for dx in range(TOWER) for dz in range(TOWER)}
    # The castle's south gate found dry ground beside the river.
    south = next(gate for gate in line.gates if gate.side == "south")
    assert south.district == "castle" and not 420 <= south.cell[0] < 432


def test_ground_nobody_has_read_takes_its_neighbours_height_and_a_town_without_any_has_no_wall():
    def ground(x, z):
        return (None, False) if 380 <= x < 390 else (64, False)

    line = lay_wall(RUN, ground, STONE)
    cells = line.cells()
    assert cells[(385, -1219)].top == 64 + STONE.height, "the ground of the nearest cell that is read"
    assert lay_wall(RUN, lambda x, z: (None, False), STONE).pieces == []


def test_a_single_district_is_walled_all_round_and_a_ring_of_districts_only_on_its_outside():
    alone = lay_wall({"keep": Rect(0, 0, 40, 40)}, flat(), STONE)
    assert closed(outline({"keep": Rect(0, 0, 40, 40)}))
    assert sum(1 for piece in alone.pieces if piece.part == "tower") == 4
    assert {gate.side for gate in alone.gates} == {"north", "east", "south", "west"}

    # Four districts round a field nobody builds on: the wall runs round the town, not round the field.
    ring = {
        "n": Rect(0, 0, 90, 30),
        "e": Rect(60, 30, 30, 60),
        "s": Rect(0, 60, 60, 30),
        "w": Rect(0, 30, 30, 30),
    }
    cells = lay_wall(ring, flat(), STONE).cells()
    assert not any(30 <= x < 60 and 30 <= z < 60 for x, z in cells)
    assert (29, 45) not in cells and (0, 45) in cells


def test_which_sides_of_a_district_are_the_towns_edge():
    assert outer_sides(RUN, "castle") == ["south"]
    assert outer_sides(RUN, "craft") == ["north", "east", "west"]
    assert outer_sides(RUN, "homes") == ["north", "south", "west"]
    # A neighbour that covers only part of an edge leaves the rest of it outside.
    assert "east" in outer_sides({"a": Rect(0, 0, 50, 50), "b": Rect(50, 10, 20, 20)}, "a")


# ------------------------------------------------------------- the town call


def test_the_town_call_says_whether_the_town_has_a_wall_of_what_and_how_high():
    walled = validate_town(EXAMPLE_TOWN | {"wall": {"material": "stone_bricks", "height": 6}})
    assert walled.wall == WallStyle(material="minecraft:stone_bricks", height=6)
    assert validate_town(EXAMPLE_TOWN).wall is None
    assert validate_town(EXAMPLE_TOWN | {"wall": None}).wall is None
    prompt = build_town_system_prompt(buildings=48)
    assert "wall" in prompt and "material" in prompt


@pytest.mark.parametrize(
    ("raw", "says"),
    [
        ({"material": "minecraft:cobblestone_wall", "height": 5}, "no full block"),
        ({"material": "minecraft:stone_bricks", "height": 2}, "wall.height"),
        ({"material": "minecraft:stone_bricks", "height": 5, "towers": 4}, "unknown field"),
        ("stone", "must be an object"),
    ],
)
def test_a_wall_that_is_wrong_is_refused_with_the_reason(raw, says):
    with pytest.raises(ProgramError, match=says):
        validate_wall(raw)


def test_a_districts_composition_is_told_which_of_its_edges_carry_the_towns_wall():
    town = validate_town(EXAMPLE_TOWN | {"wall": {"material": "minecraft:stone_bricks", "height": 5}})
    text = district_prompt(town, "harbour", town_name="Saltmere", wall_sides=["south", "west"])
    assert "town wall" in text and "south and west" in text
    assert "no wall" in text.lower() or "plan no" in text.lower()
    # A town without a wall says nothing of one.
    plain = district_prompt(validate_town(EXAMPLE_TOWN), "harbour", town_name="Saltmere")
    assert "town wall" not in plain.lower()


# -------------------------------------------------- the ground the wall is given


def test_a_walled_districts_roads_keep_off_the_ring_along_its_edge_but_for_its_gates():
    terrain = Terrain.flat((60, 60), height=64, origin=(100, 200))
    kept = reserve_ground(terrain)
    assert not kept.road_editable[:RING, :].any() and not kept.road_editable[:, -RING:].any()
    assert kept.road_editable[RING:-RING, RING:-RING].all()
    # A gate in the middle of the west edge: a street's width, straight in.
    opened = open_ground(kept, [((100, 230), "west")], half=2)
    assert opened.road_editable[:RING, 28:33].all()
    assert not opened.road_editable[:RING, 27].any() and not opened.road_editable[:RING, 33].any()


# --------------------------------------------------------- raising a piece


def canvas_of(ground, low=(0, 60, 0), size=(12, 16, 3)) -> Canvas:
    blocks = np.empty(size, dtype=object)
    for ix in range(size[0]):
        for iz in range(size[2]):
            top = ground(low[0] + ix, low[2] + iz)
            for iy in range(size[1]):
                y = low[1] + iy
                blocks[ix, iy, iz] = "minecraft:grass_block" if y == top else "minecraft:dirt" if y < top else "minecraft:air"
    return Canvas(origin=low, blocks=blocks, data_version=4189)


def test_a_piece_is_raised_from_the_ground_as_it_stands_up_to_its_planned_top():
    canvas = canvas_of(lambda x, z: 64 if x < 6 else 62)
    columns = [(x, 1, 70, "parapet") for x in range(12)]
    walled = raise_wall(canvas, columns, "minecraft:stone_bricks")
    assert canvas.get(2, 64, 1) == "minecraft:grass_block" and canvas.get(2, 65, 1) == "minecraft:stone_bricks"
    assert canvas.get(8, 63, 1) == "minecraft:stone_bricks" and canvas.get(8, 62, 1) == "minecraft:grass_block"
    assert canvas.get(8, 70, 1) == "minecraft:stone_bricks" and canvas.get(8, 71, 1) == "minecraft:air"
    assert walled.changed == 6 * 6 + 6 * 8 and walled.columns == 12
    # Raised once more over what stands, nothing is left to do.
    assert raise_wall(canvas, columns, "minecraft:stone_bricks").changed == 0


def test_a_tree_in_the_line_is_built_through_and_water_is_left_alone():
    canvas = canvas_of(lambda x, z: 64)
    for y in range(65, 70):
        canvas.set(3, y, 1, "minecraft:oak_log[axis=y]")
    canvas.set(9, 64, 1, "minecraft:water[level=0]")
    canvas.set(9, 63, 1, "minecraft:sand")
    walled = raise_wall(canvas, [(x, 1, 69, "walk") for x in range(12)], "minecraft:stone_bricks")
    assert canvas.get(3, 65, 1) == "minecraft:stone_bricks" and canvas.get(3, 69, 1) == "minecraft:stone_bricks"
    assert canvas.get(9, 64, 1) == "minecraft:water[level=0]" and canvas.get(9, 66, 1) == "minecraft:air"
    assert walled.wet == 1 and "over water" in walled.describe()


def test_the_wall_arches_over_a_road_and_keeps_a_gates_way_clear_on_a_sill():
    canvas = canvas_of(lambda x, z: 64)
    columns = [(x, 1, 70, "gate" if 4 <= x <= 6 else "parapet") for x in range(12)]
    # The street's own column, and the two beside it that are the gate's way.
    walled = raise_wall(canvas, columns, "minecraft:stone_bricks", roads={(5, 1): 64}, ways={(4, 1): 64, (6, 1): 64})
    for x in (4, 5, 6):
        assert [canvas.get(x, y, 1) for y in (65, 66, 67)] == ["minecraft:air"] * 3, "three blocks of headroom"
        assert canvas.get(x, 68, 1) == "minecraft:stone_bricks" and canvas.get(x, 70, 1) == "minecraft:stone_bricks"
    # The road's surface is the road's; beside it the wall lays its own sill.
    assert canvas.get(5, 64, 1) == "minecraft:grass_block"
    assert canvas.get(4, 64, 1) == "minecraft:stone_bricks" and canvas.get(6, 64, 1) == "minecraft:stone_bricks"
    assert canvas.get(3, 65, 1) == "minecraft:stone_bricks"
    assert walled.arched == 3


# ------------------------------------------------------- a town with a wall


import asyncio  # noqa: E402

from httpx import ASGITransport, AsyncClient  # noqa: E402

from settlement_planner.llm import StaticLlm  # noqa: E402
from settlement_planner.service.app import create_app  # noqa: E402
from settlement_planner.service.config import PlannerSettings  # noqa: E402
from settlement_planner.town_wall import BORDER  # noqa: E402
from test_planner_towns import district_program, make_town, plan_district, town_reply  # noqa: E402

WALL = {"material": "minecraft:stone_bricks", "height": 5}
QUARTERS = {"castle": 6, "market": 6, "craft": 6, "homes": 6}


def walled_reply(counts: dict[str, int]) -> dict:
    return town_reply(counts) | {"wall": WALL}


async def plan_of(http, district: dict) -> dict:
    return (await http.get(f"/api/plans/{district['planId']}")).json()["plan"]


async def test_a_towns_wall_is_laid_when_its_last_district_is_planned_and_every_district_gets_its_stretches(tmp_path):
    """Four districts round a heart, planned one after another: the three planned first get their wall with the fourth."""
    settings = PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents")
    replies = [walled_reply(QUARTERS), *(district_program(key, count) for key, count in QUARTERS.items())]
    app = create_app(settings, llm=StaticLlm(replies, repeat_last=False), run_orchestrator=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, QUARTERS, prompt="A castle town with a wall round it.")
            assert town["wall"] == {
                "material": "minecraft:stone_bricks", "height": 5, "laid": False, "cells": 0, "gates": [],
                "waitsFor": list(QUARTERS), "notes": [],
            }

            before: dict[str, list[str]] = {}
            for key in list(QUARTERS)[:3]:
                town = await plan_district(http, town["id"], key)
                district = next(d for d in town["districts"] if d["key"] == key)
                plan = await plan_of(http, district)
                # Planned and released, and no wall yet: the districts still to come may move.
                assert plan["status"] == "released" and not [p for p in plan["plots"] if p["kind"] == "wall"]
                before[key] = [p["id"] for p in plan["plots"]]
            assert town["wall"]["laid"] is False and town["wall"]["waitsFor"] == ["homes"]

            # The composition was told of the wall, and on which of its edges it runs as the districts lie.
            castle = next(d for d in town["districts"] if d["key"] == "castle")
            asked = (await app.state.store.compositions(castle["planId"]))[0].prompt
            assert "town wall" in asked and "plan no wall" in asked

            town = await plan_district(http, town["id"], "homes")
            wall = town["wall"]
            assert wall["laid"] is True and wall["waitsFor"] == [] and wall["cells"] > 0
            districts = {d["key"]: d for d in town["districts"]}
            rects = {key: Rect(*d["rect"]) for key, d in districts.items()}
            edge = outline(rects)
            assert closed(edge)

            plans = {key: await plan_of(http, d) for key, d in districts.items()}
            columns: dict[tuple[int, int], str] = {}
            for key, plan in plans.items():
                pieces = [p for p in plan["plots"] if p["kind"] == "wall"]
                assert pieces, f"{key} has its stretches"
                # Added to the plan as it stood: every plot that was there is there, in its place.
                if key in before:
                    assert [p["id"] for p in plan["plots"]][: len(before[key])] == before[key]
                for piece in pieces:
                    assert piece["status"] == "queued" and piece["placed"]
                    for x, z in piece["roadCells"]:
                        assert (x, z) not in columns, f"({x}, {z}) is in {columns.get((x, z))} and {key}/{piece['key']}"
                        assert rects[key].contains((x, z))
                        columns[(x, z)] = f"{key}/{piece['key']}"
            assert edge <= set(columns), "the wall is closed round the whole town"
            assert wall["cells"] == len(edge)

            # Buildings keep off the wall and the walk behind it; so does every road but at a gate.
            gate_cells = {tuple(gate["cell"]) for gate in wall["gates"]}
            assert len(gate_cells) >= 1
            for key, plan in plans.items():
                rect = rects[key]
                for plot in plan["plots"]:
                    if plot["kind"] == "building":
                        x, _, z = plot["origin"]
                        assert rect.x + BORDER <= x and x + plot["size"][0] <= rect.x1 - BORDER, plot["key"]
                        assert rect.z + BORDER <= z and z + plot["size"][2] <= rect.z1 - BORDER, plot["key"]
                    if plot["kind"] == "road":
                        on_wall = {tuple(cell) for cell in plot["roadCells"]} & set(columns)
                        if "-gate" in plot["key"]:
                            # A gate's street (one plot or several) crosses the line in its gate only.
                            assert all(
                                any(abs(c[0] - g[0]) + abs(c[1] - g[1]) <= 1 for g in gate_cells) for c in on_wall
                            ), plot["key"]
                        else:
                            assert not on_wall, f"{key}/{plot['key']} runs in the wall's line"

            # Every gate has a main street of its own district that ends on it.
            for gate in wall["gates"]:
                roads = [p for p in plans[gate["district"]]["plots"] if p["kind"] == "road" and "-gate" in p["key"]]
                assert any(tuple(gate["cell"]) in {tuple(c) for c in road["roadCells"]} for road in roads), gate
                assert tuple(gate["cell"]) in edge

            # Asked for again, the wall stays as it is laid.
            again = await http.post(f"/api/towns/{town['id']}/wall", json={})
            assert again.status_code == 200 and again.json()["town"]["wall"] == wall
            assert len((await plan_of(http, districts["castle"]))["plots"]) == len(plans["castle"]["plots"])


async def test_a_town_planned_without_a_wall_has_none_and_can_be_given_one(tmp_path):
    counts = {"market": 4, "harbour": 4}
    settings = PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents")
    replies = [town_reply(counts), *(district_program(key, count) for key, count in counts.items())]
    app = create_app(settings, llm=StaticLlm(replies, repeat_last=False), run_orchestrator=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts)
            assert town["wall"] is None
            refused = await http.post(f"/api/towns/{town['id']}/wall", json={})
            assert refused.status_code == 409 and "no wall" in refused.text
            for key in counts:
                town = await plan_district(http, town["id"], key)
            assert town["wall"] is None
            assert (await http.post(f"/api/towns/{town['id']}/wall", json={"material": "cobblestone_wall", "height": 5})).status_code == 400

            given = await http.post(f"/api/towns/{town['id']}/wall", json={"material": "cobblestone", "height": 4})
            assert given.status_code == 200, given.text
            wall = given.json()["town"]["wall"]
            assert wall["material"] == "minecraft:cobblestone" and wall["laid"] is True and wall["cells"] > 0
            for district in given.json()["town"]["districts"]:
                assert [p for p in (await plan_of(http, district))["plots"] if p["kind"] == "wall"]
            assert (await http.post(f"/api/towns/{town['id']}/wall", json={"material": "stone", "height": 6})).status_code == 409


def small_district(prefix: str) -> dict:
    return {
        "style": "Weathered spruce and cobblestone.",
        "plots": [
            {"key": f"{prefix}-hall", "prompt": f"The {prefix} quarter's hall: spruce walls on a cobblestone footing, a steep roof.", "size": [7, 6, 7], "priority": 10},
            {"key": f"{prefix}-hut", "prompt": f"A hut of the {prefix} quarter: spruce walls on a cobblestone footing, a steep roof.", "size": [5, 5, 5]},
        ],
        "roads": {"surface": "minecraft:gravel", "width": 3},
    }


async def test_the_wall_is_built_and_accepted_by_the_districts_agents_as_work_packages(tmp_path):
    """Through the orchestrator with agents as the world: two districts, each builds its own stretches."""
    from test_planner_packages import LEAVE, AgentsWorld, HouseInference, _decode, agent_builds, packages

    world = AgentsWorld()
    counts = {"keep": 2, "town": 2}
    app = create_app(
        PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents", package_poll_seconds=0.05,
                        terraform_cleanup_halo=2, terraform_tree_capture_halo=2, terraform_canopy_clearance=8),
        world_client=world,
        inference_client=HouseInference(),
        llm=StaticLlm([walled_reply(counts), small_district("keep"), small_district("town")], repeat_last=False),
        run_orchestrator=False,
    )
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts, prompt="A keep and its town inside one wall.")
            for key in counts:
                town = await plan_district(http, town["id"], key)
            assert town["wall"]["laid"] is True
            districts = {d["key"]: d for d in town["districts"]}
            rects = {key: Rect(*d["rect"]) for key, d in districts.items()}
            plan_ids = {d["planId"]: key for key, d in districts.items()}

            cells_of: dict[str, set[tuple[int, int, int]]] = {}
            kinds: dict[str, str] = {}
            owner: dict[str, str] = {}
            built_by: dict[str, str] = {}
            done = asyncio.Event()

            async def agents() -> None:
                # Each district's team takes the packages of its own plan only, as its site manager does.
                while not done.is_set():
                    for package in await packages(http, "open"):
                        name = f"{plan_ids[package['planId']]}/{package['plotKey']}/{package['kind']}"
                        if package["kind"] in {"wall", "road"}:
                            blocks = _decode((await http.get(f"/api/packages/{package['id']}/schematic")).content)
                            low = package["box"][0]
                            cells_of[name] = {(low[0] + ix, low[1] + iy, low[2] + iz) for ix, iy, iz in np.argwhere(blocks != LEAVE)}
                            kinds[name] = package["kind"]
                            owner[name] = plan_ids[package["planId"]]
                        ended = await agent_builds(http, world, package, agent=f"{plan_ids[package['planId']]}-builder")
                        built_by[name] = ended["agent"]
                    await asyncio.sleep(0.02)

            async def worker() -> None:
                while not done.is_set():
                    if not await app.state.orchestrator.run_once():
                        await asyncio.sleep(0.02)

            tasks = [asyncio.create_task(agents()), *(asyncio.create_task(worker()) for _ in range(4))]
            try:
                async def all_accepted() -> bool:
                    view = (await http.get(f"/api/towns/{town['id']}")).json()["town"]
                    if not view["built"] or await packages(http):
                        return False
                    accepted = [p for p in await packages(http, "built") if p["kind"] == "acceptance"]
                    plots = 0
                    for district in districts.values():
                        # ct30: a road the world already shows (the short street from the crossing
                        # to the focal building, on ground a lane paved) had no package, so it has
                        # none to accept.
                        plots += sum(
                            1
                            for plot in (await plan_of(http, district))["plots"]
                            if not plot["statusDetail"].startswith("nothing to build")
                        )
                    return len(accepted) == plots

                deadline = asyncio.get_running_loop().time() + 120
                while not await all_accepted():
                    assert asyncio.get_running_loop().time() < deadline, "the town was not built and accepted in time"
                    assert not any(task.done() for task in tasks), [task.exception() for task in tasks if task.done()]
                    await asyncio.sleep(0.05)
            finally:
                done.set()
                await asyncio.gather(*tasks, return_exceptions=True)

            # Each district's stretches went out as packages of its own plan and were built by its own team.
            walls = [name for name, kind in kinds.items() if kind == "wall"]
            assert {owner[name] for name in walls} == set(counts)
            assert all(built_by[name] == f"{owner[name]}-builder" for name in walls)
            for name in walls:
                assert all(rects[owner[name]].contains((x, z)) for x, _, z in cells_of[name]), name
            # No cell is in two packages: not in two stretches, not in a stretch and a road.
            names = sorted(cells_of)
            for index, first in enumerate(names):
                for second in names[index + 1 :]:
                    assert not cells_of[first] & cells_of[second], f"{first} and {second} name a cell twice"

            # In the world the wall stands closed round both districts, five high with its parapet.
            gates = [tuple(g["cell"]) for g in town["wall"]["gates"]]
            assert gates
            edge = outline(rects)
            in_gate = {
                cell for cell in edge
                if any(abs(cell[0] - g[0]) + abs(cell[1] - g[1]) <= GATE_HALF for g in gates)
            }
            for x, z in edge - in_gate:
                assert world.at(x, 65, z) == "minecraft:stone_bricks", (x, z)
                assert world.at(x, 69, z) == "minecraft:stone_bricks", (x, z)
            # A gate: the street on the ground, three blocks clear above it, the wall over it.
            for x, z in gates:
                assert world.at(x, 64, z) != "minecraft:grass_block[snowy=false]", "the gate's street is paved"
                assert [world.at(x, y, z) for y in (65, 66, 67)] == ["minecraft:air"] * 3
                assert world.at(x, 68, z) == "minecraft:stone_bricks" and world.at(x, 70, z) == "minecraft:stone_bricks"

            # And each piece was accepted with nothing to set right.
            for district in districts.values():
                for plot in (await plan_of(http, district))["plots"]:
                    assert plot["status"] == "applied", plot["key"]
                    if plot["kind"] == "wall":
                        assert plot["statusDetail"].startswith("accepted by"), plot["statusDetail"]
                        assert plot["statusDetail"].endswith(": 0 set right"), plot["statusDetail"]


async def test_a_wall_cut_off_while_it_was_laid_is_laid_again_without_a_piece_twice(tmp_path):
    """The planner ended after the plans had their pieces and before the town said so."""
    counts = {"keep": 2, "town": 2}
    settings = PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents")
    app = create_app(settings, llm=StaticLlm([walled_reply(counts), small_district("keep"), small_district("town")], repeat_last=False), run_orchestrator=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts)
            for key in counts:
                town = await plan_district(http, town["id"], key)
            assert town["wall"]["laid"] is True
            towns = app.state.towns
            async with towns.lock:
                doc = await towns.load(town["id"])
                doc.wall_laid, doc.wall_gates, doc.wall_cells = False, [], 0
                await towns.save(doc)
            counted = {d["key"]: len((await plan_of(http, d))["plots"]) for d in town["districts"]}

            again = (await http.post(f"/api/towns/{town['id']}/wall", json={})).json()["town"]
            assert again["wall"]["laid"] is True and again["wall"]["gates"] == town["wall"]["gates"]
            assert {d["key"]: len((await plan_of(http, d))["plots"]) for d in again["districts"]} == counted
