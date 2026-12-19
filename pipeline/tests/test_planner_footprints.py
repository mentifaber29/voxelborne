"""Buildings of the shape they are (ct23): long plots asked for, placed, and given a district long enough."""
from __future__ import annotations

from httpx import ASGITransport, AsyncClient

from settlement_planner.composer import EXAMPLE_PROGRAM, build_system_prompt
from settlement_planner.llm import StaticLlm
from settlement_planner.program import MAX_AXIS, MIN_AXIS, validate_program
from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings
from settlement_planner.site import Terrain
from settlement_planner.site_summary import SiteSummary
from settlement_planner.town_layout import Rect, side_for_plots, side_for_sizes, size_for
from test_planner_towns import make_town, plan_district, town_reply


def test_a_plots_axes_are_free_of_each_other():
    """What a program may ask for: any x and z from 4 to 64, a strip, a slab, a tower."""
    for size in ([MIN_AXIS, 6, MAX_AXIS], [MAX_AXIS, 6, MIN_AXIS], [7, 30, 7], [30, 8, 9]):
        plot = validate_program({"plots": [{"key": "a", "prompt": "a building", "size": size}]}).plots[0]
        assert list(plot.size) == size


def test_the_composer_is_asked_for_footprints_that_fit_the_building():
    prompt = build_system_prompt(SiteSummary.of(Terrain.flat((96, 96))))
    assert "x runs east-west, z\n                      north-south" in prompt
    assert "Give every building the footprint of what it is, not a square of one\n    size." in prompt
    assert "SAYS its shape in\n    its prompt" in prompt
    # The example it is shown has a long building and one whose prompt says its shape.
    plots = {plot.key: plot for plot in validate_program(EXAMPLE_PROGRAM).plots}
    assert plots["net-loft"].size == (11, 10, 26)
    assert "L-shaped" in plots["tannery"].prompt and plots["tannery"].size == (16, 7, 13)


def test_a_district_is_sized_for_its_longest_building_not_only_for_its_ground():
    houses = [[9, 7, 9]] * 3
    assert side_for_plots(houses) == side_for_sizes(houses) == 30
    # A warehouse 34 long with two huts: its ground is little, its length is not.
    yard = [[10, 8, 34], [7, 6, 7], [7, 6, 7]]
    assert side_for_sizes(yard) == 36
    assert side_for_plots(yard, margin=0) == 36
    # ct31: nothing stands in the border, so its ground is the ground inside it: 36 and 3 each side.
    assert side_for_plots(yard, margin=3) == 42
    # In a strip three times as wide as deep, the depth is what has to hold it.
    side = side_for_plots(yard, proportion=(3, 1), margin=3)
    assert size_for(side, (3, 1))[1] >= 40 and size_for(side - 4, (3, 1))[1] < 40
    # Lying along the strip it needs no more than its ground, inside the border (ct31).
    along = side_for_plots([[34, 8, 10], [7, 6, 7], [7, 6, 7]], proportion=(3, 1), margin=3)
    assert along == 42 < side


def long_district(prefix: str) -> dict:
    return {
        "style": "Weathered spruce and cobblestone.",
        "plots": [
            {
                "key": f"{prefix}-warehouse",
                "prompt": "A long harbour warehouse, one room from end to end: spruce walls on a cobble footing, wide doors in the long side.",
                "size": [10, 8, 36],
                "priority": 10,
            },
            {"key": f"{prefix}-office", "prompt": "The harbour master's office: spruce walls on a cobble footing, a steep roof.", "size": [7, 6, 7]},
            {"key": f"{prefix}-shed", "prompt": "A net shed of spruce planks on a cobble footing, a low roof.", "size": [7, 5, 6]},
        ],
        "roads": {"surface": "minecraft:gravel", "width": 3},
    }


async def test_a_warehouse_longer_than_the_first_guess_gets_a_district_that_holds_it_with_one_composition(tmp_path):
    counts = {"harbour": 3}
    settings = PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents")
    app = create_app(settings, llm=StaticLlm([town_reply(counts), long_district("harbour")], repeat_last=False), run_orchestrator=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts)
            # Three buildings: 37 a side at first, and the warehouse is 36 with a border of 3 each end.
            assert town["districts"][0]["rect"][2:] == [37, 37]
            town = await plan_district(http, town["id"], "harbour")
            district = town["districts"][0]
            rect = Rect(*district["rect"])
            assert rect.d >= 36 + 2 * 3
            assert any("set anew to fit its buildings" in note for note in district["notes"])
            plan = (await http.get(f"/api/plans/{district['planId']}")).json()["plan"]
            warehouse = next(p for p in plan["plots"] if p["key"] == "harbour-warehouse")
            assert warehouse["placed"] and warehouse["size"] == [10, 8, 36], "as long as it was asked for"
            x, _, z = warehouse["origin"]
            assert rect.contains((x, z)) and rect.contains((x + 9, z + 35))
            assert len([p for p in plan["plots"] if p["kind"] == "building"]) == 3
            # The same program placed again on the larger ground: the town and one composition.
            assert app.state.llm.calls == 2
