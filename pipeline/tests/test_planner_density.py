"""Density (ct21): three levels, chosen when a town or a settlement is planned."""
from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from settlement_planner.composer import EXAMPLE_PROGRAM, build_system_prompt
from settlement_planner.density import DEFAULT_DENSITY, DENSITIES, density_of
from settlement_planner.llm import StaticLlm
from settlement_planner.placement import DEFAULT_CLEARANCE
from settlement_planner.program import ProgramError, validate_program
from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings
from settlement_planner.site import Terrain
from settlement_planner.site_summary import SiteSummary
from settlement_planner.town import EXAMPLE_TOWN, build_town_system_prompt, validate_town
from settlement_planner.town_layout import GROUND_PER_BUILDING, PLOT_GAP, side_for_count, side_for_sizes
from test_planner_towns import district_program, make_town, plan_district, town_reply


def test_the_three_levels_and_normal_is_what_every_settlement_was_planned_with():
    # The agent's side holds the same table (DENSITIES in src/build/packageTools.ts).
    assert {name: (d.ground, d.clearance, d.gap) for name, d in DENSITIES.items()} == {
        "dense": (16, 3, 4),
        "normal": (21, 5, 6),
        "loose": (27, 8, 9),
    }
    normal = DENSITIES[DEFAULT_DENSITY]
    assert normal.ground**2 == GROUND_PER_BUILDING and normal.gap == PLOT_GAP and normal.clearance == DEFAULT_CLEARANCE
    assert density_of(None) is normal and density_of("from an older planner") is normal


def test_the_ground_a_district_is_first_given_follows_the_density():
    assert [side_for_count(25, DENSITIES[name].ground) for name in ("dense", "normal", "loose")] == [80, 105, 135]
    assert side_for_count(25) == 105
    houses = [[9, 7, 9]] * 25
    assert [side_for_sizes(houses, DENSITIES[name].gap) for name in ("dense", "normal", "loose")] == [75, 86, 103]
    assert side_for_sizes(houses) == 86


def test_a_plot_that_names_no_clearance_keeps_its_densitys_and_its_own_wins():
    raw = {
        "plots": [
            {"key": "a", "prompt": "a house", "size": [8, 7, 9]},
            {"key": "square", "prompt": "a square", "size": [16, 6, 16], "clearance": 7},
            {"key": "row", "prompt": "a row house", "size": [6, 8, 9], "clearance": 0},
        ]
    }
    assert [p.clearance for p in validate_program(raw).plots] == [5, 7, 0]
    dense = validate_program(raw | {"density": "dense"})
    assert dense.density == "dense" and [p.clearance for p in dense.plots] == [3, 7, 0]
    assert [p.clearance for p in validate_program(raw | {"density": "loose"}).plots] == [8, 7, 0]
    # What the caller decided stands, whatever the reply says: its ground was sized for it.
    given = validate_program(raw | {"density": "loose"}, density="dense")
    assert given.density == "dense" and given.plots[0].clearance == 3
    with pytest.raises(ProgramError, match="density: one of dense, normal, loose"):
        validate_program(raw | {"density": "crowded"})


def test_the_composer_is_offered_the_choice_or_told_what_was_chosen():
    summary = SiteSummary.of(Terrain.flat((96, 96)))
    free = build_system_prompt(summary)
    assert "density (one of: dense, normal, loose; optional, default normal)" in free
    assert "default by the density (dense 3, normal 5, loose 8)" in free
    told = build_system_prompt(summary, density="dense")
    assert "This settlement is planned dense, and that is decided" in told
    assert "density (one of" not in told and "0..64; default 3." in told
    # The example the model is shown is valid either way.
    assert validate_program(EXAMPLE_PROGRAM, density="dense").density == "dense"


def test_the_town_call_names_the_towns_density_and_a_districts_own():
    plain = validate_town(EXAMPLE_TOWN)
    assert plain.density == "normal" and all(d.density is None for d in plain.districts)
    raw = EXAMPLE_TOWN | {"density": "dense"}
    raw["districts"] = [dict(d) for d in raw["districts"]]
    raw["districts"][2]["density"] = "loose"
    town = validate_town(raw)
    assert town.density == "dense" and [d.density for d in town.districts] == [None, None, "loose"]
    with pytest.raises(ProgramError, match=r"districts\[1\].density"):
        validate_town(raw | {"districts": [raw["districts"][0], raw["districts"][1] | {"density": "tight"}]})
    prompt = build_town_system_prompt(buildings=48)
    assert "density    (one of: dense, normal, loose; optional, default normal)" in prompt


async def test_a_dense_town_gives_its_districts_less_ground_and_plans_their_buildings_closer(tmp_path):
    counts = {"market": 6, "fields": 6}
    reply = town_reply(counts) | {"density": "dense"}
    reply["districts"][1]["density"] = "loose"
    settings = PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents")
    app = create_app(settings, llm=StaticLlm([reply, district_program("market", 6), district_program("fields", 6)], repeat_last=False), run_orchestrator=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts)
            assert town["density"] == "dense"
            districts = {d["key"]: d for d in town["districts"]}
            assert districts["market"]["density"] == "dense" and districts["fields"]["density"] == "loose"
            # Six buildings: 40 a side dense, 67 loose (52 is the normal one).
            assert districts["market"]["rect"][2] == side_for_count(6, 16) == 40
            assert districts["fields"]["rect"][2] == side_for_count(6, 27) == 67

            town = await plan_district(http, town["id"], "market")
            market = next(d for d in town["districts"] if d["key"] == "market")
            plan = (await http.get(f"/api/plans/{market['planId']}")).json()["plan"]
            assert plan["density"] == "dense"
            by_key = {p["key"]: p for p in plan["plots"]}
            assert by_key["market-house-1"]["clearance"] == 3
            assert by_key["market-square"]["clearance"] == 6, "a plot's own clearance wins"
            # The composition was told the level, not asked for it.
            asked = app.state.llm.prompts[-1][0]
            assert "This settlement is planned dense" in asked

            town = await plan_district(http, town["id"], "fields")
            fields = next(d for d in town["districts"] if d["key"] == "fields")
            plan = (await http.get(f"/api/plans/{fields['planId']}")).json()["plan"]
            assert plan["density"] == "loose"
            assert next(p for p in plan["plots"] if p["key"] == "fields-house-1")["clearance"] == 8


async def test_a_settlements_composition_chooses_its_density_and_the_plan_says_it(tmp_path):
    program = district_program("hamlet", 4) | {"density": "dense"}
    settings = PlannerSettings(_env_file=None, data_dir=tmp_path / "planner")
    app = create_app(settings, llm=StaticLlm([program, program], repeat_last=True), run_orchestrator=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            created = (await http.post("/api/settlements", json={"name": "Hamlet", "origin": [0, 0], "size": [96, 96], "source": "flat"})).json()
            plan_id = created["plan"]["id"]
            assert created["plan"]["density"] == "normal"
            composed = await http.post(f"/api/plans/{plan_id}/compose", json={"prompt": "a close-built hamlet"})
            assert composed.status_code == 200, composed.text
            plan = composed.json()["plan"]
            assert plan["density"] == "dense"
            assert next(p for p in plan["plots"] if p["key"] == "hamlet-house-1")["clearance"] == 3
            # A plot added by hand afterwards keeps the plan's level, unless it names its own.
            added = await http.post(f"/api/plans/{plan_id}/plots", json={"key": "shed", "prompt": "a shed", "size": [5, 5, 5]})
            assert added.status_code == 201 and added.json()["plot"]["clearance"] == 3
            own = await http.post(f"/api/plans/{plan_id}/plots", json={"key": "well", "prompt": "a well", "size": [5, 5, 5], "clearance": 1})
            assert own.json()["plot"]["clearance"] == 1
            # A caller that sized its area for a level says so, and the composition keeps to it.
            again = await http.post(f"/api/plans/{plan_id}/compose", json={"prompt": "a close-built hamlet", "density": "loose"})
            assert again.json()["plan"]["density"] == "loose"
            assert "This settlement is planned loose" in app.state.llm.prompts[-1][0]
            # A revision is the same settlement and keeps its level.
            revision = await http.post(f"/api/settlements/{created['settlement']['id']}/plans", json={"from_plan_id": plan_id})
            assert revision.json()["plan"]["density"] == "loose"
