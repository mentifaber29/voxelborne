"""Districts need not be squares (ct22): a proportion from the town call, rectangles in the layout."""
from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from settlement_planner.llm import StaticLlm
from settlement_planner.program import ProgramError
from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings
from settlement_planner.town import EXAMPLE_TOWN, build_town_system_prompt, validate_town
from settlement_planner.town_layout import (
    CLAIMED,
    FIXED,
    LONG_SIDE_MAX,
    MIN_GATE,
    Rect,
    Slot,
    holds,
    lay_out,
    make_gates,
    resize,
    shared_edge,
    size_for,
)
from settlement_planner.town_wall import WallStyle, lay_wall
from test_planner_town_wall import closed, outline
from test_planner_towns import district_program, make_town, plan_district, town_reply


def test_a_proportion_gives_a_rectangle_of_the_same_area():
    assert size_for(100) == (100, 100) and size_for(100, (3, 3)) == (100, 100)
    wide = size_for(100, (2, 1))
    assert wide == (141, 71) and abs(wide[0] * wide[1] - 100 * 100) < 150
    assert size_for(100, (1, 2)) == (71, 141)
    assert size_for(100, (4, 1)) == (200, 50)
    # Never under sixteen a side, and never longer than a site manager's eyes read: deeper instead.
    assert size_for(20, (4, 1)) == (40, 16)
    long = size_for(200, (4, 1))
    assert long == (LONG_SIDE_MAX, 157) and long[0] * long[1] >= 200 * 200


def test_the_town_call_may_give_a_district_a_proportion():
    raw = dict(EXAMPLE_TOWN)
    raw["districts"] = [dict(d) for d in raw["districts"]]
    raw["districts"][1]["proportion"] = [3, 1]
    town = validate_town(raw)
    assert [d.proportion for d in town.districts] == [(1, 1), (3, 1), (1, 1)]
    for wrong in ([5, 1], [2], "wide", [2, 0], [1.5, 1]):
        raw["districts"][1]["proportion"] = wrong
        with pytest.raises(ProgramError, match=r"districts\[1\].proportion: two whole numbers 1..4"):
            validate_town(raw)
    assert "proportion [east-west, north-south]" in build_town_system_prompt(buildings=48)


def strips() -> list[Slot]:
    """A square heart, a quay three times as wide as deep south of it, a strip running north-south east of it."""
    return [
        Slot(key="market", side_length=80),
        Slot(key="quay", side_length=90, near="market", side="south", proportion=(3, 1)),
        Slot(key="ropewalk", side_length=70, near="market", side="east", proportion=(1, 3)),
        Slot(key="hill", side_length=60, near="market", side="north"),
    ]


def test_rectangles_lie_side_by_side_share_edges_and_get_their_gates():
    slots = strips()
    assert lay_out(slots, (0, 0)) == []
    rects = {s.key: s.rect for s in slots}
    assert (rects["quay"].w, rects["quay"].d) == (156, 52)
    assert (rects["ropewalk"].w, rects["ropewalk"].d) == (40, 123)
    assert rects["market"] == Rect(-40, -40, 80, 80)
    keys = list(rects)
    for i, first in enumerate(keys):
        for second in keys[i + 1 :]:
            assert not rects[first].overlaps(rects[second]), (first, second)
    # Each lies against the heart on its side, with room for a gate on the edge they share.
    for key, side in (("quay", "south"), ("ropewalk", "east"), ("hill", "north")):
        edge = shared_edge(rects["market"], rects[key])
        assert edge is not None and edge[0] == side and edge[2] - edge[1] + 1 >= MIN_GATE, key

    for slot in slots:
        slot.state = FIXED if slot.key == "market" else slot.state
    make_gates(slots, "market")
    market = slots[0]
    assert {g.to for g in market.gates} == {"quay", "ropewalk", "hill"}
    for gate in market.gates:
        other = next(s for s in slots if s.key == gate.to)
        back = other.gate_to("market")
        assert back is not None and holds(other.rect, back) and holds(market.rect, gate)
        assert abs(back.cell[0] - gate.cell[0]) + abs(back.cell[1] - gate.cell[1]) == 1


def test_a_strip_grows_for_its_buildings_in_its_proportion_and_keeps_its_gate():
    slots = strips()
    lay_out(slots, (0, 0))
    slots[0].state = FIXED
    make_gates(slots, "market")
    quay = slots[1]
    quay.state = CLAIMED
    before = quay.rect
    grown = resize(slots, "quay", 120)
    assert grown is not None and (grown.w, grown.d) == size_for(120, (3, 1)) == (208, 70)
    assert all(holds(grown, gate) for gate in quay.gates), "the gate the market set is still on its edge"
    assert grown.z == before.z, "it grows away from the heart it lies against"
    assert not grown.overlaps(slots[0].rect)
    # The sketched ones are laid out again round it, none overlapping.
    quay.rect, quay.side_length = grown, 120
    lay_out(slots, (0, 0))
    rects = [s.rect for s in slots]
    assert all(not a.overlaps(b) for i, a in enumerate(rects) for b in rects[i + 1 :])


def test_the_wall_runs_round_rectangles_as_round_squares():
    slots = strips()
    lay_out(slots, (0, 0))
    rects = {s.key: s.rect for s in slots}
    line = lay_wall(rects, lambda x, z: (64, False), WallStyle("minecraft:stone_bricks", 5))
    edge = outline(rects)
    assert closed(edge) and edge <= set(line.cells())
    assert sum(len(piece.columns) for piece in line.pieces) == len(line.cells()), "no cell in two pieces"
    assert {gate.side for gate in line.gates} == {"north", "east", "south", "west"}


async def test_a_town_with_a_long_district_is_planned_on_its_rectangle_end_to_end(tmp_path):
    counts = {"market": 8, "quay": 8}
    reply = town_reply(counts)
    reply["districts"][1]["proportion"] = [3, 1]
    settings = PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents")
    app = create_app(settings, llm=StaticLlm([reply, district_program("market", 8), district_program("quay", 8)], repeat_last=False), run_orchestrator=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts)
            quay = next(d for d in town["districts"] if d["key"] == "quay")
            assert quay["rect"][2:] == list(size_for(60, (3, 1))) == [104, 35]
            assert quay["middle"] == [quay["rect"][0] + 52, quay["rect"][1] + 17]
            for key in counts:
                town = await plan_district(http, town["id"], key)
            districts = {d["key"]: d for d in town["districts"]}
            rects = {key: Rect(*d["rect"]) for key, d in districts.items()}
            assert not rects["market"].overlaps(rects["quay"])
            quay = rects["quay"]
            # Still a strip after its area was fitted to its buildings: three to one, within rounding.
            assert 2.5 < quay.w / quay.d < 3.5, (quay.w, quay.d)
            plan = (await http.get(f"/api/plans/{districts['quay']['planId']}")).json()["plan"]
            assert plan["status"] == "released"
            buildings = [p for p in plan["plots"] if p["kind"] == "building"]
            assert len(buildings) == 8
            for plot in buildings:
                x, _, z = plot["origin"]
                assert quay.contains((x, z)) and quay.contains((x + plot["size"][0] - 1, z + plot["size"][2] - 1)), plot["key"]
            # The two districts' main streets meet at the gate on the edge they share.
            here = next(g for g in districts["market"]["gates"] if g["to"] == "quay")
            there = next(g for g in districts["quay"]["gates"] if g["to"] == "market")
            assert abs(here["cell"][0] - there["cell"][0]) + abs(here["cell"][1] - there["cell"][1]) == 1
            roads = {tuple(c) for p in plan["plots"] if p["kind"] == "road" for c in p["roadCells"]}
            assert tuple(there["cell"]) in roads
