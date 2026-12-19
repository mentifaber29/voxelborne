"""Neighbours never make each other fail, and no plot holds a town (rounds ct36 and ct37).

The owner, 2026-12-01: buildings or structures that lie beside each other must
not influence each other so that an error is thrown, and in the end everything
has to be possible without any manual intervention. Through the orchestrator
with agents as the world, as the wall's tests are.
"""
from __future__ import annotations

import asyncio

import numpy as np
import pytest
from httpx import ASGITransport, AsyncClient

from settlement_planner.paving import Canvas, PavingError, StandsInTheWay, pave, standing_allowed
from settlement_planner.program import RoadStyle
from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings
from settlement_planner.service.models import BuildStage
from settlement_planner.site import Terrain
from settlement_planner.terraform import (
    TerraformError,
    TerraformPolicy,
    plan_terraform,
    prepare_terraform_capture,
)
from test_planner_packages import GROUND, AgentsWorld, HouseInference, agent_builds, packages, plot_of, released
from test_planner_roads import AIR, _flat_road, meadow
from test_planner_terraform import _encode, _get, _set, _world_for


def _slope(x: int, z: int) -> int:
    """A hillside: one block up every two blocks east, from x 8 on."""
    return GROUND + max(0, x - 8) // 2


#: A dense quarter: four houses in two rows, three blocks between neighbours, on the slope.
HOUSES = [
    {"key": f"house-{row}{col}", "prompt": f"house {row}{col}", "size": [7, 6, 7], "anchor": [15 + 10 * col, 15 + 10 * row], "clearance": 3, "flatness_pull": 0}
    for row in (0, 1)
    for col in (0, 1)
]


def _app(tmp_path, world, inference, **settings):
    return create_app(
        PlannerSettings(
            _env_file=None,
            data_dir=tmp_path / "planner",
            placement="agents",
            package_poll_seconds=0.05,
            terraform_cleanup_halo=2,
            terraform_tree_capture_halo=2,
            terraform_canopy_clearance=8,
            plot_retry_seconds=0,
            **settings,
        ),
        world_client=world,
        inference_client=inference,
        run_orchestrator=False,
    )


async def _build_all(http, app, world, plan_id: str, *, workers: int = 3, seconds: float = 30) -> dict:
    """Workers and one agent until every plot has ended and no package is open; the plan at its end."""
    done = asyncio.Event()

    async def agent() -> None:
        while not done.is_set():
            for package in await packages(http, "open"):
                await agent_builds(http, world, package)
            await asyncio.sleep(0.02)

    async def worker() -> None:
        while not done.is_set():
            if not await app.state.orchestrator.run_once():
                await asyncio.sleep(0.02)

    tasks = [asyncio.create_task(agent()), *(asyncio.create_task(worker()) for _ in range(workers))]
    try:
        deadline = asyncio.get_running_loop().time() + seconds
        while True:
            plan = (await http.get(f"/api/plans/{plan_id}")).json()["plan"]
            ended = all(p["status"] in {"applied", "failed"} for p in plan["plots"])
            # ct44: and its last round is through. A plot's last status is written before the plan's
            # acceptance packages are handed out; a look between the two saw "ended, no package open"
            # and the give-up test then found no acceptance (red once on 2026-12-02, else green).
            accepted = all(p["statusDetail"].startswith("accepted") for p in plan["plots"] if p["status"] == "applied" and p.get("kind", "building") == "building")
            if ended and accepted and not await packages(http):
                return plan
            assert not any(task.done() for task in tasks), [task.exception() for task in tasks if task.done()]
            assert asyncio.get_running_loop().time() < deadline, [(p["key"], p["status"], p["statusDetail"][:160]) for p in plan["plots"]]
            await asyncio.sleep(0.05)
    finally:
        done.set()
        # Cancelled, not waited for: a worker that waits for a package nobody builds any more would wait for ever.
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


@pytest.mark.parametrize("order", ["as planned", "the other way round"])
async def test_a_dense_quarter_on_a_slope_is_built_whole_in_either_order_with_helper_blocks_left_on_it(tmp_path, order):
    """ct36: every plot applied, no try failed, nobody's hand."""
    world = AgentsWorld(_slope)
    app = _app(tmp_path, world, HouseInference())
    houses = HOUSES if order == "as planned" else list(reversed(HOUSES))
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            plan_id, plan = await released(http, houses, roads=True, world=world)
            placed = {p["key"]: p for p in plan["plots"] if p["kind"] == "building"}
            assert len(placed) == 4 and all(p["placed"] for p in placed.values()), [(p["key"], p["rejection"]) for p in placed.values()]
            # Neighbours stand three or four blocks apart, on ground that differs between them.
            first, second = placed["house-00"], placed["house-01"]
            gap = second["origin"][0] - (first["origin"][0] + first["size"][0])
            assert 3 <= gap <= 4, gap
            assert second["ground"] > first["ground"]
            roads = [p for p in plan["plots"] if p["kind"] == "road"]
            assert roads, "lanes between them"

            # What builders left behind: a tower of cobblestone on a house's site, a column of dirt on
            # another's, and one block of dirt in the air over a lane's line.
            x, _, z = placed["house-11"]["origin"]
            for y in range(_slope(x + 2, z + 2) + 1, _slope(x + 2, z + 2) + 5):
                world.blocks[(x + 2, y, z + 2)] = "minecraft:cobblestone"
            x, _, z = placed["house-10"]["origin"]
            for y in range(_slope(x + 4, z + 3) + 1, _slope(x + 4, z + 3) + 7):
                world.blocks[(x + 4, y, z + 3)] = "minecraft:dirt"
            lane = roads[0]["roadCells"][len(roads[0]["roadCells"]) // 2]
            hanging = (lane[0], _slope(lane[0], lane[1]) + 3, lane[1])
            world.blocks[hanging] = "minecraft:dirt"

            plan = await _build_all(http, app, world, plan_id)
            assert {p["key"]: p["status"] for p in plan["plots"]} == {p["key"]: "applied" for p in plan["plots"]}, [
                (p["key"], p["statusDetail"]) for p in plan["plots"] if p["status"] != "applied"
            ]
            # No try of any plot failed on the way: nothing was mended by trying again.
            builds = await app.state.store.builds_for_plan(plan_id)
            assert [b.detail for b in builds if b.stage is BuildStage.FAILED] == []
            # And every building and road was accepted.
            accepted = [p for p in await packages(http, "built") if p["kind"] == "acceptance"]
            assert len(accepted) >= 4
            # The left-over blocks are gone: the sites', with the earthwork; the lane's, with its headroom.
            assert world.at(*hanging) == "minecraft:air"
            x, _, z = placed["house-11"]["origin"]
            assert "cobblestone" not in {world.at(x + 2, y, z + 2) for y in range(GROUND, GROUND + 30)}


# ---- ct36: the pieces


def _site(height: int = 64):
    surface = np.full((20, 20), height, dtype=np.int64)
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool))
    plan = plan_terraform(
        terrain,
        ((7, 65, 7), (12, 72, 12)),
        plane_y=64,
        policy=TerraformPolicy(transition=3, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=8),
    )
    return plan, _world_for(plan)


def test_a_helper_tower_left_on_a_site_goes_before_its_ground_is_read_and_what_is_built_there_stays_refused():
    plan, world = _site()
    # A tower of cobblestone four high on the footprint, and a lone block of netherrack in the air over it.
    for y in (65, 66, 67, 68):
        _set(world, plan, 8, y, 8, "minecraft:cobblestone")
    _set(world, plan, 10, 69, 10, "minecraft:netherrack")
    prepared = prepare_terraform_capture(_encode(world), plan)
    from settlement_planner.terraform import _Volume

    after = _Volume.decode(prepared.schematic, plan.apply_box[0], 1 << 26)
    assert {after.get(8, y, 8) for y in (65, 66, 67, 68)} == {"minecraft:air"}
    assert after.get(10, 69, 10) == "minecraft:air"
    assert after.ground_at(8, 8) == 64

    # A wall of cobblestone is somebody's (each block has one of its own beside it): refused as before.
    plan, world = _site()
    for x in (8, 9, 10):
        _set(world, plan, x, 65, 8, "minecraft:cobblestone")
    with pytest.raises(TerraformError, match="non-terrain block minecraft:cobblestone occupies the ground"):
        prepare_terraform_capture(_encode(world), plan)
    # So is a post of anything that is no helper's material.
    plan, world = _site()
    _set(world, plan, 8, 65, 8, "minecraft:oak_fence")
    with pytest.raises(TerraformError):
        prepare_terraform_capture(_encode(world), plan)


def test_a_sites_grade_ends_at_what_is_another_plots_of_its_plan():
    """ct36: whose a shared column is, is read from the plan: a neighbour's footprint, a lane's band."""
    from settlement_planner.service.models import Plot, PlotKind, RoadPoint
    from settlement_planner.service.orchestrator import _others_ground, _with_ground

    surface = np.fromfunction(lambda x, z: 64 + x // 2, (40, 40), dtype=np.int64)
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool))
    mine = Plot(id="a", plan_id="p", key="a", prompt="a", size=(7, 6, 7), kind=PlotKind.BUILDING, origin=(10, 70, 16), ground=70)
    neighbour = Plot(id="b", plan_id="p", key="b", prompt="b", size=(7, 6, 7), kind=PlotKind.BUILDING, origin=(20, 75, 16), ground=75)
    lane = Plot(
        id="r", plan_id="p", key="r", prompt="lane", size=(3, 4, 12), kind=PlotKind.ROAD,
        road_cells=tuple((18, z) for z in range(14, 26)),
        road_profile=tuple(RoadPoint(18, 73, z, "surface", "", 1) for z in range(14, 26)),
    )
    style = RoadStyle(surface="minecraft:gravel", edge="", width=1, lamp="", lamp_spacing=0)
    claimed = _others_ground([mine, neighbour, lane], mine, style)
    assert (20, 16) in claimed and (26, 22) in claimed and (18, 20) in claimed
    assert (10, 16) not in claimed, "its own footprint is its own"
    policy = TerraformPolicy(transition=6, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=8)
    box = ((10, 71, 16), (16, 76, 22))
    free = plan_terraform(terrain, box, plane_y=70, policy=policy)
    kept = plan_terraform(_with_ground(terrain, (0, 0), None, claimed=claimed), box, plane_y=70, policy=policy)

    def changed(plan, x: int, z: int) -> bool:
        return bool(plan.target[x - plan.origin[0], z - plan.origin[1]] != plan.original[x - plan.origin[0], z - plan.origin[1]])

    # Left to itself the grade reshapes the lane's line and the neighbour's site; told the plan, neither.
    assert changed(free, 18, 19) and changed(free, 20, 19)
    assert not changed(kept, 18, 19) and not changed(kept, 20, 19) and not changed(kept, 21, 20)
    assert changed(kept, 17, 19), "its own ring between them is still graded"


# ---- ct50: the strip between two sites is a slope, no step at the neighbour's edge


def _two_on_a_hillside():
    """Two houses three columns apart on a slope, their floors five apart, and a lane beyond the first."""
    from settlement_planner.service.models import Plot, PlotKind, RoadPoint

    surface = np.fromfunction(lambda x, z: 64 + x // 2, (48, 40), dtype=np.int64)
    terrain = Terrain((0, 0), surface, np.zeros_like(surface, dtype=bool))
    low = Plot(id="a", plan_id="p", key="a", prompt="a", size=(7, 6, 7), kind=PlotKind.BUILDING, origin=(14, 72, 16), ground=71)
    high = Plot(id="b", plan_id="p", key="b", prompt="b", size=(7, 6, 7), kind=PlotKind.BUILDING, origin=(24, 77, 16), ground=76)
    lane = Plot(
        id="r", plan_id="p", key="r", prompt="lane", size=(3, 4, 12), kind=PlotKind.ROAD,
        road_cells=tuple((11, z) for z in range(12, 28)),
        road_profile=tuple(RoadPoint(11, 69, z, "surface", "", 1) for z in range(12, 28)),
    )
    return terrain, low, high, lane


def _box(plot):
    x, y, z = plot.origin
    return ((x, y, z), (x + plot.size[0] - 1, y + plot.size[1] - 1, z + plot.size[2] - 1))


def _solved(terrain, plot, plots, *, levelled: bool, transition: int = 6):
    from settlement_planner.service.orchestrator import _others_ground, _others_levels, _with_ground

    style = RoadStyle(surface="minecraft:gravel", edge="", width=1, lamp="", lamp_spacing=0)
    return plan_terraform(
        _with_ground(terrain, (0, 0), None, claimed=_others_ground(plots, plot, style)),
        _box(plot),
        plane_y=int(plot.ground),
        policy=TerraformPolicy(transition=transition, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=8),
        levels=_others_levels(plots, plot, style) if levelled else None,
    )


def _row(plan, xs, z: int) -> list[int]:
    return [int(plan.target[x - plan.origin[0], z - plan.origin[1]]) for x in xs]


def _after(terrain, plan):
    """The survey once the site's earthwork is done (what `_survey_follows` writes)."""
    from settlement_planner.service.orchestrator import _with_ground

    return _with_ground(terrain, plan.origin, plan.target, plan.footprint_mask)


def test_the_strip_between_two_floors_is_a_slope_from_one_to_the_other_whichever_is_graded_first():
    terrain, low, high, lane = _two_on_a_hillside()
    plots = [low, high, lane]
    # The low floor's last column (x 20), the three between, the high floor's first (x 24).
    # As it was (ct36): the low house's grade ends at the neighbour's footprint, three blocks under its floor.
    cut = _solved(terrain, low, plots, levelled=False)
    assert _row(cut, range(20, 24), 19) == [71, 71, 72, 73] and high.ground == 76, "a step of three at the neighbour's edge"

    def steps(heights: list[int]) -> list[int]:
        return [b - a for a, b in zip(heights, heights[1:])]

    # Told the neighbour's floor, it heads for it: up all the way, no step over two.
    first = _solved(terrain, low, plots, levelled=True)
    between = [*_row(first, range(20, 24), 19), 76]
    assert between[0] == 71 and all(0 <= step <= 2 for step in steps(between)), between
    # The neighbour's footprint and the lane are theirs as before: not a column changed.
    assert not (first.target != first.original)[24 - first.origin[0] :, 16 - first.origin[1] : 23 - first.origin[1]].any()
    assert _row(first, [11], 19) == [int(terrain.surface[11, 19])]

    # The high house after it, on the ground the low one left: the strip stays a slope.
    second = _solved(_after(terrain, first), high, plots, levelled=True)
    both = [71, *_row(second, range(21, 25), 19)]
    assert both[-1] == 76 and all(0 <= step <= 2 for step in steps(both)), both
    # And the other way round (the high one first, then the low one): the same strip, a block at most apart.
    first_high = _solved(terrain, high, plots, levelled=True)
    then_low = _solved(_after(terrain, first_high), low, plots, levelled=True)
    other = [*_row(then_low, range(20, 24), 19), 76]
    assert all(0 <= step <= 2 for step in steps(other)), other
    assert max(abs(a - b) for a, b in zip(both, other)) <= 1, (both, other)


def test_a_grade_meets_a_lane_at_the_lanes_height():
    terrain, low, high, lane = _two_on_a_hillside()
    plots = [low, high, lane]
    # The lane lies two columns west of the low house and two under its floor (y 69; the house's floor 71).
    cut = _solved(terrain, low, plots, levelled=False)
    met = _solved(terrain, low, plots, levelled=True)
    assert _row(cut, [11, 12, 13, 14], 19) == [69, 71, 71, 71], "as it was: the floor's height up to the kerb, two over the lane"
    row = _row(met, [11, 12, 13, 14], 19)
    assert row[0] == 69 and row[-1] == 71 and all(0 <= b - a <= 1 for a, b in zip(row, row[1:])), row


def test_what_the_plan_gives_no_height_keeps_the_grade_as_it_ended():
    """A wall's columns, a road with no profile yet, and ground the survey calls built on: no anchor."""
    from settlement_planner.service.models import Plot, PlotKind
    from settlement_planner.service.orchestrator import _others_levels

    terrain, low, high, lane = _two_on_a_hillside()
    wall = Plot(id="w", plan_id="p", key="w", prompt="wall", size=(1, 6, 12), kind=PlotKind.WALL, road_cells=tuple((22, z) for z in range(12, 28)))
    unsolved = Plot(id="u", plan_id="p", key="u", prompt="lane", size=(3, 4, 12), kind=PlotKind.ROAD, road_cells=tuple((22, z) for z in range(12, 28)))
    style = RoadStyle(surface="minecraft:gravel", edge="", width=1, lamp="", lamp_spacing=0)
    assert _others_levels([low, wall, unsolved], low, style) == {}
    for other in (wall, unsolved):
        assert np.array_equal(
            _solved(terrain, low, [low, other], levelled=True).target, _solved(terrain, low, [low, other], levelled=False).target
        )
    # A level named for a column this site may reshape is not taken: only what is kept is leant on.
    plain = plan_terraform(terrain, _box(low), plane_y=71, policy=TerraformPolicy(transition=6, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=8))
    named = plan_terraform(
        terrain, _box(low), plane_y=71, policy=TerraformPolicy(transition=6, cleanup_halo=1, tree_capture_halo=0, canopy_clearance=8), levels={(22, 19): 90}
    )
    assert np.array_equal(plain.target, named.target)


def _top(world, x: int, z: int) -> int:
    return next(y for y in range(GROUND + 60, GROUND - 20, -1) if world.at(x, y, z) != "minecraft:air")


def _hill(x: int, z: int) -> int:
    """A steep hillside: a block up every block east, from x 8 on."""
    return GROUND + max(0, x - 8)


@pytest.mark.parametrize("order", ["as planned", "the other way round"])
async def test_built_by_agents_the_ground_between_two_neighbours_on_a_hill_runs_from_floor_to_floor(tmp_path, order):
    """ct50, through the orchestrator: two houses three apart on a steep hill, their floors ten apart, in either order.

    Each cuts into the hill at its upper wall and fills at its lower one, with a ring two wide. Left to
    themselves the two rings met in the strip with a step of five in its middle (67 | 68 73 76 | 77).
    """
    world = AgentsWorld(_hill)
    app = _app(tmp_path, world, HouseInference())
    houses = HOUSES[:2] if order == "as planned" else list(reversed(HOUSES[:2]))
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            plan_id, plan = await released(http, houses, world=world)
            placed = {p["key"]: p for p in plan["plots"]}
            west, east = placed["house-00"], placed["house-01"]
            assert west["placed"] and east["placed"], [(p["key"], p["rejection"]) for p in placed.values()]
            edge = west["origin"][0] + west["size"][0] - 1
            assert east["origin"][0] - edge == 4 and east["ground"] - west["ground"] == 10, (west, east)
            plan = await _build_all(http, app, world, plan_id)
            assert {p["status"] for p in plan["plots"]} == {"applied"}, [(p["key"], p["statusDetail"]) for p in plan["plots"]]
            builds = await app.state.store.builds_for_plan(plan_id)
            assert [b.detail for b in builds if b.stage is BuildStage.FAILED] == []
            # From the west house's floor to the east one's, along every row both have: up all the way,
            # ten blocks over four steps and none of them over three.
            for z in range(west["origin"][2], west["origin"][2] + west["size"][2]):
                between = [west["ground"], *(_top(world, x, z) for x in range(edge + 1, east["origin"][0])), east["ground"]]
                assert all(0 <= b - a <= 3 for a, b in zip(between, between[1:])), (z, between)


async def test_a_towns_other_districts_plots_are_neighbours_too(tmp_path):
    """ct50: a district is a plan of its own; its town's other districts' ground is as much another's as its own plan's."""
    from datetime import datetime, timezone

    world = AgentsWorld(_slope)
    app = _app(tmp_path, world, HouseInference())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            here_id, here = await released(http, HOUSES[:1], world=world)
            there_id, there = await released(http, HOUSES[1:2], world=world)
            store, orchestrator = app.state.store, app.state.orchestrator
            plan = await store.plan(here_id)
            mine = (await store.plots(here_id))[0]
            other = there["plots"][0]
            column = (other["origin"][0] + 2, other["origin"][2] + 2)
            # Two plans that know nothing of each other: the other's house is nobody's.
            claimed, levels = await orchestrator._neighbours_ground(plan, mine)
            assert column not in claimed and levels == {}
            # Districts of one town: the other district's house is a neighbour, at its floor's height.
            await store.save_town(
                "town-1", "Town", {"id": "town-1", "districts": [{"key": "a", "plan_id": here_id}, {"key": "b", "plan_id": there_id}, {"key": "c", "plan_id": None}]},
                datetime.now(timezone.utc),
            )
            claimed, levels = await orchestrator._neighbours_ground(plan, mine)
            assert column in claimed and levels[column] == other["ground"]
            assert (mine.origin[0], mine.origin[2]) not in claimed


def test_a_road_is_laid_up_to_what_somebody_set_down_on_its_line():
    style = RoadStyle(surface="minecraft:gravel", edge="", width=1, lamp="", lamp_spacing=0)
    cells, profile = _flat_road()
    canvas = Canvas.decode(meadow(), origin=(0, 60, 0))
    canvas.set(7, 64, 8, "minecraft:chest[facing=north]")
    # As strict as ever when not told otherwise ...
    with pytest.raises(StandsInTheWay, match="road column \\(7, 8\\) would replace protected block minecraft:chest"):
        pave(canvas, cells, style, profile=profile)
    # ... and with one column to spare the road goes on: the chest and the ground under it as they were.
    result = pave(canvas, cells, style, profile=profile, leave_standing=1)
    assert result.blocked == 1 and "1 of its line left as they stand" in result.describe()
    assert canvas.get(7, 64, 8) == "minecraft:chest[facing=north]" and canvas.get(7, 63, 8) == "minecraft:grass_block"
    assert canvas.get(6, 63, 8) == "minecraft:gravel" and canvas.get(8, 63, 8) == "minecraft:gravel"
    # More than that is a wall across it, and ground that will not carry a road is never left out.
    wall = Canvas.decode(meadow(), origin=(0, 60, 0))
    for x in (6, 7):
        wall.set(x, 64, 8, "minecraft:stone_bricks")
    with pytest.raises(PavingError, match="protected block"):
        pave(wall, cells, style, profile=profile, leave_standing=1)
    assert [standing_allowed(n) for n in (4, 12, 30, 36, 400)] == [1, 1, 2, 3, 3]


# ---- ct37: a plot is tried again, then given up, and its plan ends


class FlakyInference(HouseInference):
    """Fails the drafts of one plot a number of times, as a model that names a block the game does not have."""

    def __init__(self, plot: str, times: int) -> None:
        super().__init__()
        self.plot, self.left = plot, times

    def generate(self, **kwargs):
        if self.plot in kwargs["prompt"] and self.left > 0:
            self.left -= 1
            raise RuntimeError("the draft names minecraft:oak_bed, which the game does not have")
        return super().generate(**kwargs)


FLAT_HOUSES = [
    {"key": "house-a", "prompt": "house a", "size": [7, 6, 7], "anchor": [15, 15], "clearance": 3},
    {"key": "house-b", "prompt": "house b", "size": [7, 6, 7], "anchor": [35, 15], "clearance": 3},
]


async def test_a_plot_that_fails_is_tried_again_by_the_planner_and_built(tmp_path):
    world, inference = AgentsWorld(), FlakyInference("house b", 2)
    app = _app(tmp_path, world, inference)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            plan_id, _ = await released(http, FLAT_HOUSES, world=world)
            plan = await _build_all(http, app, world, plan_id)
            assert {p["key"]: p["status"] for p in plan["plots"]} == {"house-a": "applied", "house-b": "applied"}
            builds = [b for b in await app.state.store.builds_for_plan(plan_id) if b.plot_id == next(p["id"] for p in plan["plots"] if p["key"] == "house-b")]
            assert sorted(b.stage.value for b in builds) == ["applied", "failed", "failed"], "both failures stay on the record"
            assert inference.left == 0


async def test_a_plot_that_cannot_be_built_is_given_up_and_its_plan_ends_accepted_without_it(tmp_path):
    world, inference = AgentsWorld(), FlakyInference("house b", 99)
    app = _app(tmp_path, world, inference)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            plan_id, _ = await released(http, FLAT_HOUSES, world=world)
            plan = await _build_all(http, app, world, plan_id)
            status = {p["key"]: (p["status"], p["statusDetail"]) for p in plan["plots"]}
            assert status["house-a"][0] == "applied"
            assert status["house-b"][0] == "failed"
            assert status["house-b"][1].startswith("given up after 3 tries: the draft names minecraft:oak_bed")
            assert inference.left == 96, "three drafts and no more"
            # The plan ended all the same: the house that stands was accepted.
            accepted = [p for p in await packages(http, "built") if p["kind"] == "acceptance"]
            assert [p["plotKey"] for p in accepted] == ["house-a"]
            assert (await plot_of(http, plan_id, "house-a"))["statusDetail"].startswith("accepted")
            # A person may still queue it again; it gets one more try.
            assert (await http.post(f"/api/plans/{plan_id}/plots/house-b/retry")).status_code == 200
            inference.left = 0
            plan = await _build_all(http, app, world, plan_id)
            assert {p["key"]: p["status"] for p in plan["plots"]} == {"house-a": "applied", "house-b": "applied"}


async def test_a_plot_waits_before_its_next_try_and_a_package_an_agent_fails_is_a_failure_like_any(tmp_path):
    world, inference = AgentsWorld(), HouseInference()
    app = _app(tmp_path, world, inference)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            orchestrator = app.state.orchestrator
            orchestrator.plot_retry_seconds = 30.0
            plan_id, _ = await released(http, FLAT_HOUSES[:1], world=world)
            assert await orchestrator.run_once() is True
            [building] = [p for p in await packages(http, "open") if p["kind"] == "building"]
            await http.post(f"/api/packages/{building['id']}/claim", json={"agent": "Sara"})
            failed = await http.post(f"/api/packages/{building['id']}/report", json={"agent": "Sara", "state": "failed", "detail": "it holds blocks no survival player can have: bedrock"})
            assert failed.status_code == 200, failed.text
            plot = await plot_of(http, plan_id, "house-a")
            assert plot["status"] == "queued", plot
            assert plot["statusDetail"].startswith("try 2 of 3 to come (before: building failed with Sara: it holds blocks no survival player can have")
            # Not at once: the next try waits its time.
            assert await orchestrator.run_once() is False
            orchestrator._retry_after.clear()
            plan = await _build_all(http, app, world, plan_id)
            assert plan["plots"][0]["status"] == "applied"
