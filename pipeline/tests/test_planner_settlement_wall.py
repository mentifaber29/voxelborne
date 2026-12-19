"""A settlement's own wall (swall1): chosen for any settlement, not only for a town in districts.

A fishing village of ten buildings was asked for with "a wall round the whole
village" on 2026-12-15. A wall was a town's alone then: the village's plan had
ten buildings and eleven roads, no wall, and nothing said so. The geometry is
the town wall's (test_planner_town_wall.py holds it); here is what a settlement
does with it: keep the ring and the border, lead a street to each gate, and
hand its pieces out as packages of its own plan.
"""
from __future__ import annotations

import asyncio

import numpy as np
import pytest
from httpx import ASGITransport, AsyncClient

from settlement_planner.llm import StaticLlm
from settlement_planner.service import settlement_wall
from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings
from settlement_planner.service.settlement_wall import MIN_SIDE, WallRefused
from settlement_planner.service.terrain_io import decode_terrain
from settlement_planner.site import Occupancy, Terrain
from settlement_planner.town_wall import BORDER, GATE_HALF, MAX_HEIGHT, MIN_HEIGHT, RING, WallStyle

STONE = WallStyle(material="minecraft:stone_bricks", height=5)
WALL = {"material": "stone_bricks", "height": 5}
SIZE = 80


def village(count: int = 5) -> dict:
    """A composition's answer: a hall and huts, spread by the solver."""
    plots = [{"key": "hall", "prompt": "The village hall: spruce walls on a cobblestone footing, a steep roof.", "size": [11, 8, 9], "priority": 10}]
    for index in range(1, count):
        plots.append({"key": f"hut-{index}", "prompt": "A hut: spruce walls on a cobblestone footing, a steep roof.", "size": [7, 6, 7]})
    return {"style": "Weathered spruce and cobblestone.", "plots": plots, "roads": {"surface": "minecraft:gravel", "width": 3}}


@pytest.fixture
def settings(tmp_path) -> PlannerSettings:
    return PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents")


async def serving(app):
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://planner")


async def settle(http, *, wall=None, size=SIZE, name="Hamlet") -> dict:
    body = {"name": name, "origin": [0, 0], "size": [size, size], "source": "flat"}
    if wall is not None:
        body["wall"] = wall
    created = await http.post("/api/settlements", json=body)
    assert created.status_code == 201, created.text
    return created.json()


def kinds(plan: dict) -> dict[str, list[dict]]:
    found: dict[str, list[dict]] = {}
    for plot in plan["plots"]:
        found.setdefault(plot["kind"], []).append(plot)
    return found


# ------------------------------------------------------------------ the choice


def test_the_walls_numbers_are_the_ones_the_agents_side_reckons_with():
    # The agent's side holds the same four (WALL in src/build/packageTools.ts): it sets a walled
    # settlement's area wider by the border on every side and refuses a named area under the least.
    assert (BORDER, MIN_SIDE, MIN_HEIGHT, MAX_HEIGHT) == (6, 34, 4, 12)


def test_a_wall_is_a_block_a_height_and_the_sides_with_a_gate():
    assert settlement_wall.chosen(None) is None
    assert settlement_wall.chosen({"material": "stone_bricks", "height": 5}) == {"material": "minecraft:stone_bricks", "height": 5}
    # The sides in the order the planner walks them, whatever order they were named in.
    assert settlement_wall.chosen({"material": "cobblestone", "height": 4, "gates": ["south", "north"]}) == {
        "material": "minecraft:cobblestone", "height": 4, "gates": ["north", "south"],
    }
    assert settlement_wall.chosen({"material": "cobblestone", "height": 4, "gates": []}) == {"material": "minecraft:cobblestone", "height": 4}


@pytest.mark.parametrize(
    ("raw", "says"),
    [
        ({"material": "cobblestone_wall", "height": 5}, "no full block"),
        ({"material": "stone_bricks", "height": 2}, "wall.height"),
        ({"material": "stone_bricks", "height": 40}, "wall.height"),
        ({"material": "stone_bricks", "height": 5, "gates": ["up"]}, "no side"),
    ],
)
def test_a_wall_that_is_wrong_is_refused_with_the_reason(raw, says):
    with pytest.raises(WallRefused) as refused:
        settlement_wall.chosen(raw)
    assert refused.value.status == 400 and says in str(refused.value.detail)


def test_ground_too_small_for_a_wall_and_anything_inside_it_is_refused():
    settlement_wall.require_room((MIN_SIDE, MIN_SIDE + 20))
    with pytest.raises(WallRefused) as refused:
        settlement_wall.require_room((MIN_SIDE - 1, 90))
    assert refused.value.status == 400 and f"at least {MIN_SIDE} blocks a side" in str(refused.value.detail)


def test_before_a_building_is_placed_the_border_and_a_way_in_from_each_gate_are_kept():
    terrain = settlement_wall.reserved(Terrain.flat((SIZE, SIZE)))
    # The ring is nobody's to reshape: no lane, no earthwork.
    assert not terrain.road_editable[:RING, :].any() and not terrain.road_editable[:, -RING:].any()
    assert terrain.road_editable[RING:-RING, RING:-RING].all()

    taken = Occupancy.empty(terrain.shape)
    settlement_wall.keep_room(taken, terrain, STONE, way=3)
    for edge in (taken.taken[:BORDER, :], taken.taken[-BORDER:, :], taken.taken[:, :BORDER], taken.taken[:, -BORDER:]):
        assert edge.all()
    # A gate in the middle of every side, and from each a way three wide to the middle.
    middle = SIZE // 2
    assert taken.taken[middle - 1 : middle + 2, :].all() and taken.taken[:, middle - 1 : middle + 2].all()
    # And nothing else: a quarter's inside is free for buildings.
    assert not taken.taken[BORDER : middle - 2, BORDER : middle - 2].any()

    # One gate chosen: one way, from that side to the middle.
    only = Occupancy.empty(terrain.shape)
    settlement_wall.keep_room(only, terrain, STONE, way=3, sides=("south",))
    assert only.taken[middle, middle:].all() and not only.taken[middle, BORDER : middle - 2].any()
    assert not only.taken[BORDER : middle - 2, middle].any()


def test_the_composition_is_told_that_the_wall_is_codes():
    said = settlement_wall.said(STONE)
    assert "stone bricks, 5 blocks high" in said
    assert "plan no wall, wall tower, gatehouse" in said and "Every building stands inside it." in said


# ---------------------------------------------------------------- the service


async def test_a_settlement_asked_for_with_a_wall_gets_it_as_plots_of_its_plan(settings):
    llm = StaticLlm([village()], repeat_last=True)
    app = create_app(settings, llm=llm, run_orchestrator=False)
    async with await serving(app) as http:
        async with app.router.lifespan_context(app):
            created = await settle(http, wall=WALL)
            assert created["settlement"]["wall"] == {"material": "minecraft:stone_bricks", "height": 5}
            plan_id = created["plan"]["id"]
            settlement = await app.state.store.settlement(created["settlement"]["id"])
            survey = decode_terrain(app.state.store.blobs.get(settlement.terrain_key))
            assert not survey.road_editable[:RING, :].any() and survey.road_editable[RING:-RING, RING:-RING].all()

            composed = await http.post(f"/api/plans/{plan_id}/compose", json={"prompt": "A hamlet round its hall."})
            assert composed.status_code == 200, composed.text
            # The composition is told, in its request and not in the cached instructions.
            system, user = llm.prompts[-1]
            assert "The settlement's wall (stone bricks, 5 blocks high" in user and "settlement's wall" not in system
            assert not composed.json()["unplaced"]
            for plot in composed.json()["plan"]["plots"]:
                x, _, z = plot["origin"]
                assert BORDER <= x and x + plot["size"][0] <= SIZE - BORDER, plot["key"]
                assert BORDER <= z and z + plot["size"][2] <= SIZE - BORDER, plot["key"]
                # And off the ways from the gates to the middle.
                middle = SIZE // 2
                assert not (x <= middle <= x + plot["size"][0] - 1) and not (z <= middle <= z + plot["size"][2] - 1), plot["key"]

            assert (await http.post(f"/api/plans/{plan_id}/roads")).status_code == 200
            laid = await http.post(f"/api/plans/{plan_id}/wall")
            assert laid.status_code == 200, laid.text
            wall = laid.json()["wall"]
            assert wall["material"] == "minecraft:stone_bricks" and wall["height"] == 5
            assert wall["cells"] == 4 * (SIZE - 1) and wall["notes"] == []
            assert sorted(gate["side"] for gate in wall["gates"]) == ["east", "north", "south", "west"]
            found = kinds(laid.json()["plan"])
            assert len(found["wall"]) == wall["pieces"] >= 8
            assert sorted(p["key"] for p in found["wall"] if p["key"].startswith("tower-")) == [
                "tower-north-east", "tower-north-west", "tower-south-east", "tower-south-west",
            ]
            streets = [p for p in found["road"] if p["key"].startswith("gate-street-")]
            assert len(streets) >= 4
            # Each gate's street begins on the wall's line and is the plan's road.
            for gate in wall["gates"]:
                assert any(gate["cell"] in street["roadCells"] for street in streets), gate
            # The pieces come last: a wall is raised after what it stands round.
            order = [p["kind"] for p in laid.json()["plan"]["plots"]]
            assert order.index("wall") > max(i for i, kind in enumerate(order) if kind != "wall")

            # Laid again, the same wall and no piece twice.
            again = await http.post(f"/api/plans/{plan_id}/wall")
            assert again.status_code == 200 and again.json()["wall"] == wall
            assert sorted(p["key"] for p in again.json()["plan"]["plots"]) == sorted(p["key"] for p in laid.json()["plan"]["plots"])

            # A road pass afterwards re-derives the network and takes the planned pieces with it;
            # the release lays what is missing, so a walled settlement is never released without.
            rerouted = await http.post(f"/api/plans/{plan_id}/roads")
            assert rerouted.status_code == 200 and "wall" not in kinds(rerouted.json()["plan"])
            released = await http.post(f"/api/plans/{plan_id}/release")
            assert released.status_code == 200, released.text
            after = kinds(released.json()["plan"])
            assert len(after["wall"]) == wall["pieces"] and all(p["status"] == "queued" for p in after["wall"])
            assert len([p for p in after["road"] if p["key"].startswith("gate-street-")]) == len(streets)


async def test_a_settlement_without_a_wall_is_asked_and_planned_exactly_as_before(settings):
    llm = StaticLlm([village()], repeat_last=True)
    app = create_app(settings, llm=llm, run_orchestrator=False)
    async with await serving(app) as http:
        async with app.router.lifespan_context(app):
            created = await settle(http)
            assert created["settlement"]["wall"] is None
            plan_id = created["plan"]["id"]
            settlement = await app.state.store.settlement(created["settlement"]["id"])
            assert decode_terrain(app.state.store.blobs.get(settlement.terrain_key)).road_editable.all()
            composed = await http.post(f"/api/plans/{plan_id}/compose", json={"prompt": "A hamlet round its hall."})
            assert composed.status_code == 200, composed.text
            assert "wall" not in llm.prompts[-1][1]
            refused = await http.post(f"/api/plans/{plan_id}/wall")
            assert refused.status_code == 409 and "has no wall" in refused.text
            assert (await http.post(f"/api/plans/{plan_id}/roads")).status_code == 200
            released = await http.post(f"/api/plans/{plan_id}/release")
            assert released.status_code == 200 and "wall" not in kinds(released.json()["plan"])


async def test_a_settlement_planned_without_a_wall_can_be_given_one_where_no_building_stands_in_its_line(settings):
    app = create_app(settings, llm=StaticLlm([village()], repeat_last=True), run_orchestrator=False)
    async with await serving(app) as http:
        async with app.router.lifespan_context(app):
            created = await settle(http)
            plan_id = created["plan"]["id"]
            for body in (
                {"key": "hall", "prompt": "a hall", "size": [9, 6, 9], "anchor": [40, 40]},
                {"key": "hut", "prompt": "a hut", "size": [5, 5, 5], "anchor": [24, 40]},
                {"key": "gatehouse", "prompt": "a hut by the edge", "size": [5, 5, 5], "anchor": [3, 40]},
            ):
                assert (await http.post(f"/api/plans/{plan_id}/plots", json=body)).status_code == 201
            assert (await http.post(f"/api/plans/{plan_id}/wall", json={"material": "cobblestone_stairs", "height": 5})).status_code == 400
            assert (await http.post(f"/api/plans/{plan_id}/wall", json={"material": "cobblestone"})).status_code == 400

            # Planned before the settlement had a wall: the building in its line is named.
            taken = await http.post(f"/api/plans/{plan_id}/wall", json={"material": "cobblestone", "height": 4, "gates": ["south"]})
            assert taken.status_code == 409, taken.text
            assert taken.json()["detail"]["error"] == "wall_line_taken" and taken.json()["detail"]["keys"] == ["gatehouse"]
            # The wall is the settlement's all the same, and its ring is kept from now on.
            settlement = (await http.get(f"/api/settlements/{created['settlement']['id']}")).json()["settlement"]
            assert settlement["wall"] == {"material": "minecraft:cobblestone", "height": 4, "gates": ["south"]}
            stored = await app.state.store.settlement(created["settlement"]["id"])
            assert not decode_terrain(app.state.store.blobs.get(stored.terrain_key)).road_editable[:RING, :].any()

            assert (await http.delete(f"/api/plans/{plan_id}/plots/gatehouse")).status_code in (200, 204)
            assert (await http.post(f"/api/plans/{plan_id}/roads")).status_code == 200
            laid = await http.post(f"/api/plans/{plan_id}/wall")
            assert laid.status_code == 200, laid.text
            wall = laid.json()["wall"]
            assert wall["material"] == "minecraft:cobblestone" and [gate["side"] for gate in wall["gates"]] == ["south"]
            assert len(kinds(laid.json()["plan"])["wall"]) == wall["pieces"] > 0
            # The same wall named again changes nothing; another one is the settlement's new wall.
            other = await http.post(f"/api/plans/{plan_id}/wall", json={"material": "stone_bricks", "height": 6, "gates": None})
            assert other.status_code == 200 and other.json()["wall"]["height"] == 6
            assert sorted(gate["side"] for gate in other.json()["wall"]["gates"]) == ["east", "north", "south", "west"]


async def test_a_wall_is_refused_before_anything_is_surveyed_for_it(settings):
    app = create_app(settings, llm=StaticLlm([village()], repeat_last=True), run_orchestrator=False)
    async with await serving(app) as http:
        async with app.router.lifespan_context(app):
            small = await http.post("/api/settlements", json={"name": "Yard", "origin": [0, 0], "size": [24, 60], "source": "flat", "wall": WALL})
            assert small.status_code == 400 and "at least" in small.text
            wrong = await http.post("/api/settlements", json={"name": "Yard", "origin": [0, 0], "size": [80, 80], "source": "flat", "wall": {"material": "oak_fence", "height": 5}})
            assert wrong.status_code == 400 and "no full block" in wrong.text
            assert (await http.get("/api/settlements")).json()["settlements"] == []


async def test_a_walled_settlements_ring_is_kept_when_its_ground_is_read_again(tmp_path):
    from test_planner_packages import AgentsWorld

    world = AgentsWorld()

    class Read:
        def terrain(self, origin, size, *, dimension="minecraft:overworld"):
            return Terrain.flat(tuple(size), height=70, origin=tuple(origin))

    app = create_app(PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents"),
                     world_client=Read(), llm=StaticLlm([village()]), run_orchestrator=False)
    async with await serving(app) as http:
        async with app.router.lifespan_context(app):
            created = await http.post("/api/settlements", json={
                "name": "Hamlet", "origin": [0, 0], "size": [SIZE, SIZE], "source": "survey",
                "survey": world.survey((0, 0), (SIZE, SIZE)), "wall": WALL,
            })
            assert created.status_code == 201, created.text
            again = await http.post(f"/api/settlements/{created.json()['settlement']['id']}/resurvey")
            assert again.status_code == 200, again.text
            stored = await app.state.store.settlement(created.json()["settlement"]["id"])
            survey = decode_terrain(app.state.store.blobs.get(stored.terrain_key))
            assert int(survey.surface[40, 40]) == 70, "read anew"
            assert not survey.road_editable[:RING, :].any() and survey.road_editable[RING:-RING, RING:-RING].all()


# ------------------------------------------------------------------- the build


async def test_the_wall_of_a_village_is_built_and_accepted_by_its_agents_as_work_packages(tmp_path):
    """Through the orchestrator with agents as the world: two huts, their lane, a gate to the south, the wall."""
    from test_planner_packages import LEAVE, AgentsWorld, HouseInference, _decode, agent_builds, packages

    world = AgentsWorld()
    size = 48
    app = create_app(
        PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents", package_poll_seconds=0.05,
                        terraform_cleanup_halo=2, terraform_tree_capture_halo=2, terraform_canopy_clearance=8),
        world_client=world,
        inference_client=HouseInference(),
        run_orchestrator=False,
    )
    async with await serving(app) as http:
        async with app.router.lifespan_context(app):
            created = await http.post("/api/settlements", json={
                "name": "Hamlet", "origin": [0, 0], "size": [size, size], "source": "survey",
                "survey": world.survey((0, 0), (size, size)), "wall": {**WALL, "gates": ["south"]},
            })
            assert created.status_code == 201, created.text
            plan_id = created.json()["plan"]["id"]
            for body in (
                {"key": "west", "prompt": "a hut", "size": [5, 5, 5], "anchor": [14, 20]},
                {"key": "east", "prompt": "a hut", "size": [5, 5, 5], "anchor": [30, 20]},
            ):
                assert (await http.post(f"/api/plans/{plan_id}/plots", json=body)).status_code == 201
            assert (await http.post(f"/api/plans/{plan_id}/roads")).status_code == 200
            laid = await http.post(f"/api/plans/{plan_id}/wall")
            assert laid.status_code == 200, laid.text
            gates = [tuple(gate["cell"]) for gate in laid.json()["wall"]["gates"]]
            assert len(gates) == 1 and gates[0][1] == size - 1
            released = await http.post(f"/api/plans/{plan_id}/release")
            assert released.status_code == 200, released.text
            plots = released.json()["plan"]["plots"]

            cells_of: dict[str, set[tuple[int, int, int]]] = {}
            done = asyncio.Event()

            async def agents() -> None:
                while not done.is_set():
                    for package in await packages(http, "open"):
                        if package["kind"] in {"wall", "road"}:
                            blocks = _decode((await http.get(f"/api/packages/{package['id']}/schematic")).content)
                            low = package["box"][0]
                            cells_of[f"{package['plotKey']}/{package['kind']}"] = {
                                (low[0] + ix, low[1] + iy, low[2] + iz) for ix, iy, iz in np.argwhere(blocks != LEAVE)
                            }
                        await agent_builds(http, world, package, agent="Toby")
                    await asyncio.sleep(0.02)

            async def worker() -> None:
                while not done.is_set():
                    if not await app.state.orchestrator.run_once():
                        await asyncio.sleep(0.02)

            async def all_accepted() -> bool:
                plan = (await http.get(f"/api/plans/{plan_id}")).json()["plan"]
                if plan["status"] != "completed" and any(p["status"] != "applied" for p in plan["plots"]):
                    return False
                if await packages(http):
                    return False
                accepted = [p for p in await packages(http, "built") if p["kind"] == "acceptance"]
                return len(accepted) == sum(1 for p in plan["plots"] if not p["statusDetail"].startswith("nothing to build"))

            tasks = [asyncio.create_task(agents()), *(asyncio.create_task(worker()) for _ in range(4))]
            try:
                deadline = asyncio.get_running_loop().time() + 120
                while not await all_accepted():
                    assert asyncio.get_running_loop().time() < deadline, "the village was not built and accepted in time"
                    assert not any(task.done() for task in tasks), [task.exception() for task in tasks if task.done()]
                    await asyncio.sleep(0.05)
            finally:
                done.set()
                await asyncio.gather(*tasks, return_exceptions=True)

            walls = [name for name in cells_of if name.endswith("/wall")]
            assert len(walls) == len([p for p in plots if p["kind"] == "wall"]) > 0
            # No cell is in two packages: not in two pieces, not in a piece and a road.
            names = sorted(cells_of)
            for index, first in enumerate(names):
                for second in names[index + 1 :]:
                    assert not cells_of[first] & cells_of[second], f"{first} and {second} name a cell twice"

            # In the world the wall stands closed round the village, five high with its parapet.
            edge = {(x, z) for x in range(size) for z in range(size) if x in (0, size - 1) or z in (0, size - 1)}
            in_gate = {cell for cell in edge if abs(cell[0] - gates[0][0]) + abs(cell[1] - gates[0][1]) <= GATE_HALF}
            for x, z in edge - in_gate:
                assert world.at(x, 65, z) == "minecraft:stone_bricks", (x, z)
                assert world.at(x, 69, z) == "minecraft:stone_bricks", (x, z)
            # The gate: the street on the ground, three blocks clear above it, the wall over it.
            x, z = gates[0]
            assert world.at(x, 64, z) != "minecraft:grass_block[snowy=false]", "the gate's street is paved"
            assert [world.at(x, y, z) for y in (65, 66, 67)] == ["minecraft:air"] * 3
            assert world.at(x, 68, z) == "minecraft:stone_bricks"
            # And every piece was accepted with nothing to set right.
            for plot in (await http.get(f"/api/plans/{plan_id}")).json()["plan"]["plots"]:
                assert plot["status"] == "applied", plot["key"]
                if plot["kind"] == "wall":
                    assert plot["statusDetail"].startswith("accepted by"), plot["statusDetail"]
