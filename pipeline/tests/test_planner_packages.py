"""Agents as the world: the last step of every build is a work package.

The world here is a small fake that remembers what the "agents" built, so a
capture after a package reads the ground they left -- which is the property
the waiting in `_world_clear` exists for. No test calls the world's apply:
in agents mode nothing is placed by command.
"""
from __future__ import annotations

import asyncio

import numpy as np
import pytest
from httpx import ASGITransport, AsyncClient

from building_inference.schematic import read_sponge_schematic, write_sponge_schematic
from settlement_planner.inference_client import GenerationOutcome
from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings
from settlement_planner.world_client import ArmingState, Capture

GROUND = 64
LEAVE = "mcagent:unseen"


class AgentsWorld:
    """Grass on dirt at ``ground(x, z)``, and whatever agents built."""

    def __init__(self, ground=lambda x, z: GROUND) -> None:
        self.ground = ground
        self.blocks: dict[tuple[int, int, int], str] = {}
        self.captures: list[tuple] = []

    def survey(self, origin, size) -> dict:
        surface = [[self.ground(origin[0] + ix, origin[1] + iz) for iz in range(size[1])] for ix in range(size[0])]
        return {
            "origin": list(origin),
            "size": list(size),
            "surface": surface,
            "water": [[False] * size[1] for _ in range(size[0])],
            "editable": [[True] * size[1] for _ in range(size[0])],
        }

    def arming(self) -> ArmingState:
        return ArmingState(placement_enabled=False, armed=False, seconds_remaining=0, max_arm_seconds=0)

    def at(self, x: int, y: int, z: int) -> str:
        if (x, y, z) in self.blocks:
            return self.blocks[(x, y, z)]
        ground = self.ground(x, z)
        if y == ground:
            return "minecraft:grass_block[snowy=false]"
        return "minecraft:dirt" if y < ground else "minecraft:air"

    def capture(self, apply_box, *, draft_box=None, capture_mode="model", dimension=None) -> Capture:
        self.captures.append((apply_box, capture_mode))
        exact = capture_mode == "exact"
        halo = 0 if exact else 8
        low = tuple(apply_box[0][axis] - halo for axis in range(3))
        high = tuple(apply_box[1][axis] + halo for axis in range(3))
        size = tuple(high[axis] - low[axis] + 1 for axis in range(3))
        blocks = np.empty(size, dtype=object)
        for ix in range(size[0]):
            for iy in range(size[1]):
                for iz in range(size[2]):
                    blocks[ix, iy, iz] = self.at(low[0] + ix, low[1] + iy, low[2] + iz)
        target_size = tuple(apply_box[1][axis] - apply_box[0][axis] + 1 for axis in range(3))
        return Capture(
            schematic=_encode(blocks),
            schematic_sha256="",
            apply_box=apply_box,
            capture_box=(low, high),
            target_offset=(halo, halo, halo),
            target_size=target_size,
            context_size=size,
            context_margins={side: halo for side in ("west", "east", "down", "up", "north", "south")},
            draft_offset=None
            if draft_box is None
            else tuple(draft_box[0][axis] - apply_box[0][axis] for axis in range(3)),
            draft_size=None
            if draft_box is None
            else tuple(draft_box[1][axis] - draft_box[0][axis] + 1 for axis in range(3)),
            capture_mode=capture_mode,
        )

    def apply(self, *args, **kwargs):
        raise AssertionError("agents mode never places by command")

    def undo(self, *args, **kwargs):
        raise AssertionError("agents mode never places by command")

    def build(self, box, schematic: bytes) -> int:
        """What an agent does with a package: the box shows its target afterwards."""
        blocks = _decode(schematic)
        changed = 0
        for ix in range(blocks.shape[0]):
            for iy in range(blocks.shape[1]):
                for iz in range(blocks.shape[2]):
                    cell = (box[0][0] + ix, box[0][1] + iy, box[0][2] + iz)
                    want = str(blocks[ix, iy, iz])
                    # "Leave as is": the agent's diff neither places nor digs there.
                    if want != LEAVE and self.at(*cell) != want:
                        self.blocks[cell] = want
                        changed += 1
        return changed


class HouseInference:
    """A stone box in the draft region, the rest as the context had it."""

    def __init__(self) -> None:
        self.calls: list[dict] = []

    def generate(self, **kwargs) -> GenerationOutcome:
        self.calls.append(kwargs)
        target = kwargs["target"]
        blocks = _decode(kwargs["context_schematic"])
        offset = target.draft_offset or (0, 0, 0)
        size = target.draft_size or target.size
        grade = target.grade_y or 0
        for ix in range(size[0]):
            for iy in range(grade, size[1]):
                for iz in range(size[2]):
                    wall = ix in (0, size[0] - 1) or iz in (0, size[2] - 1) or iy in (grade, size[1] - 1)
                    blocks[offset[0] + ix, offset[1] + iy, offset[2] + iz] = (
                        "minecraft:stone_bricks" if wall else "minecraft:air"
                    )
        return GenerationOutcome(
            job_id=f"job-{len(self.calls)}",
            schematic=_encode(blocks),
            draft=None,
            model="test-model",
            input_tokens=10,
            output_tokens=5,
        )

    def cancel(self, job_id: str) -> None:
        pass


def _encode(blocks: np.ndarray) -> bytes:
    names = sorted({str(value) for value in np.unique(blocks)})
    ids = {name: index for index, name in enumerate(names)}
    flat = blocks.transpose(1, 2, 0).reshape(-1)
    return write_sponge_schematic(
        blocks.shape[0], blocks.shape[1], blocks.shape[2], 4671,
        names, [ids[str(value)] for value in flat],
    )


def _decode(payload: bytes) -> np.ndarray:
    schematic = read_sponge_schematic(payload, 64 * 1_024 * 1_024)
    palette = np.asarray(schematic.palette, dtype=object)
    flat = palette[np.asarray(schematic.block_data, dtype=np.int64)]
    return np.ascontiguousarray(
        flat.reshape(schematic.height, schematic.length, schematic.width).transpose(2, 0, 1)
    )


@pytest.fixture
def world() -> AgentsWorld:
    return AgentsWorld()


@pytest.fixture
def inference() -> HouseInference:
    return HouseInference()


@pytest.fixture
def app(tmp_path, world, inference):
    return create_app(
        PlannerSettings(
            _env_file=None,
            data_dir=tmp_path / "planner",
            placement="agents",
            package_poll_seconds=0.05,
            # Small boxes keep the fake world quick.
            terraform_cleanup_halo=2,
            terraform_tree_capture_halo=2,
            terraform_canopy_clearance=8,
            # One try a plot: a failure is final in these tests (ct37's own are below).
            plot_tries=1,
        ),
        world_client=world,
        inference_client=inference,
        run_orchestrator=False,
    )


@pytest.fixture
async def client(app):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            yield http


async def released(client, plots, *, roads=False, world=None) -> tuple[str, dict]:
    body = {"name": "Hamlet", "origin": [0, 0], "size": [64, 64], "source": "flat"}
    if world is not None:
        body.update(source="survey", survey=world.survey((0, 0), (64, 64)))
    created = (await client.post("/api/settlements", json=body)).json()
    plan_id = created["plan"]["id"]
    for body in plots:
        response = await client.post(f"/api/plans/{plan_id}/plots", json=body)
        assert response.status_code == 201, response.text
    if roads:
        response = await client.post(f"/api/plans/{plan_id}/roads")
        assert response.status_code == 200, response.text
    response = await client.post(f"/api/plans/{plan_id}/release")
    assert response.status_code == 200, response.text
    return plan_id, response.json()["plan"]


async def packages(client, status="open,claimed") -> list[dict]:
    response = await client.get("/api/packages", params={"status": status})
    assert response.status_code == 200, response.text
    return response.json()["packages"]


async def wait_for(predicate, timeout=10.0):
    deadline = asyncio.get_running_loop().time() + timeout
    while True:
        value = await predicate()
        if value:
            return value
        assert asyncio.get_running_loop().time() < deadline, "timed out"
        await asyncio.sleep(0.02)


async def plot_of(client, plan_id, key) -> dict:
    plan = (await client.get(f"/api/plans/{plan_id}")).json()["plan"]
    return next(plot for plot in plan["plots"] if plot["key"] == key)


async def agent_builds(client, world, package, agent="Builder") -> dict:
    claimed = await client.post(f"/api/packages/{package['id']}/claim", json={"agent": agent})
    assert claimed.status_code == 200, claimed.text
    schematic = await client.get(f"/api/packages/{package['id']}/schematic")
    assert schematic.status_code == 200
    assert schematic.headers["x-content-sha256"] == package["schematicSha256"]
    box = tuple(tuple(corner) for corner in package["box"])
    placed = world.build(box, schematic.content)
    report = await client.post(
        f"/api/packages/{package['id']}/report",
        json={"agent": agent, "state": "built", "placed": placed, "left": 0},
    )
    assert report.status_code == 200, report.text
    return report.json()["package"]


HALL = {"key": "hall", "prompt": "a hall", "size": [7, 6, 7], "anchor": [24, 24]}


async def test_a_package_built_but_for_single_cells_ends_and_its_building_is_accepted(client, app, world):
    """ct48 (the owner, 2026-12-03). town4-s7: a smithy came back one cell short five times (a water
    cauldron no builder could set), its package stayed open, and the district's streets waited for it
    for good. Short of single cells the builder reports it built, the cells said; the plot is applied,
    its acceptance handed out, and the acceptance ends the same way."""
    world.ground = lambda x, z: GROUND + 1 if x >= 26 else GROUND
    plan_id, _ = await released(client, [HALL], world=world)
    run = asyncio.create_task(app.state.orchestrator.run_once())
    try:
        foundation = (await wait_for(lambda: packages(client)))[0]
        await agent_builds(client, world, foundation)
        assert await asyncio.wait_for(run, timeout=10) is True
    finally:
        run.cancel()
    building = (await packages(client))[0]
    assert building["kind"] == "building"
    await client.post(f"/api/packages/{building['id']}/claim", json={"agent": "Jack"})
    why = "but for 1 cell that could not be set: (26, 65, 26): no way to place water_cauldron is known"
    done = await client.post(
        f"/api/packages/{building['id']}/report",
        json={"agent": "Jack", "state": "built", "placed": 596, "left": 1, "problems": ["place at (26, 65, 26)"], "detail": why},
    )
    assert done.status_code == 200, done.text
    assert done.json()["package"]["status"] == "built"
    assert done.json()["package"]["left"] == 1, "what was left out stays on the package"
    hall = await plot_of(client, plan_id, "hall")
    assert hall["status"] == "applied"
    assert hall["statusDetail"] == f"built by Jack: 596 placed, 1 cell left as found ({why})"
    assert not await packages(client, "open") or [p["kind"] for p in await packages(client)] == ["acceptance"]

    acceptance = (await wait_for(lambda: packages(client)))[0]
    assert acceptance["kind"] == "acceptance"
    await client.post(f"/api/packages/{acceptance['id']}/claim", json={"agent": "Simon"})
    accepted = await client.post(
        f"/api/packages/{acceptance['id']}/report",
        json={"agent": "Simon", "state": "built", "placed": 0, "left": 1, "detail": why},
    )
    assert accepted.status_code == 200, accepted.text
    hall = await plot_of(client, plan_id, "hall")
    assert hall["status"] == "applied"
    assert hall["statusDetail"].startswith("accepted by Simon: 0 set right, 1 cell left as found")
    assert await packages(client) == [], "nothing of the building is open any more"


async def test_a_building_comes_as_its_foundation_and_then_itself(client, app, world, inference):
    # A step in the ground across the footprint: the plot's plane cuts or fills part of it.
    world.ground = lambda x, z: GROUND + 1 if x >= 26 else GROUND
    plan_id, plan = await released(client, [HALL], world=world)

    run = asyncio.create_task(app.state.orchestrator.run_once())
    try:
        found = await wait_for(lambda: packages(client))
        assert [p["kind"] for p in found] == ["foundation"]
        foundation = found[0]
        assert foundation["toDo"] >= 1
        assert foundation["status"] == "open"
        assert (await plot_of(client, plan_id, "hall"))["status"] in {"generating", "preview"}, "only its ground is with the agents yet"

        # The building waits for its ground: the worker's merge needs the world as built.
        await asyncio.sleep(0.2)
        assert not run.done()
        built = await agent_builds(client, world, foundation)
        assert built["status"] == "built"
        assert await asyncio.wait_for(run, timeout=10) is True
    finally:
        run.cancel()

    building = (await packages(client))[0]
    assert building["kind"] == "building"
    assert building["plotKey"] == "hall"
    hall = await plot_of(client, plan_id, "hall")
    assert hall["status"] == "building"
    assert "with agents" in hall["statusDetail"]
    # Merged onto the ground the agents left: their foundation is not built a second time.
    schematic = (await client.get(f"/api/packages/{building['id']}/schematic")).content
    blocks = _decode(schematic)
    low = building["box"][0]
    changed_again = 0
    for cell, block in world.blocks.items():
        local = tuple(cell[axis] - low[axis] for axis in range(3))
        if all(0 <= local[axis] < blocks.shape[axis] for axis in range(3)):
            draft = all(
                hall["origin"][axis] <= cell[axis] < hall["origin"][axis] + HALL["size"][axis]
                for axis in (0, 2)
            )
            if not draft and blocks[local] not in (block, LEAVE):
                changed_again += 1
    assert changed_again == 0

    # Progress goes back into the planner, on the plot as well.
    claimed = await client.post(f"/api/packages/{building['id']}/claim", json={"agent": "Ann"})
    assert claimed.json()["package"]["status"] == "claimed"
    again = await client.post(f"/api/packages/{building['id']}/claim", json={"agent": "Ann"})
    assert again.status_code == 200, "one's own claim again is no conflict"
    other = await client.post(f"/api/packages/{building['id']}/claim", json={"agent": "Bob"})
    assert other.status_code == 409
    progress = await client.post(
        f"/api/packages/{building['id']}/report",
        json={"agent": "Ann", "state": "building", "placed": 12, "left": 40, "missing": {"stone_bricks": 8}},
    )
    assert progress.status_code == 200, progress.text
    hall = await plot_of(client, plan_id, "hall")
    assert "being built by Ann: 12 placed, 40 left, missing stone_bricks 8" in hall["statusDetail"]
    wrong = await client.post(
        f"/api/packages/{building['id']}/report",
        json={"agent": "Bob", "state": "built"},
    )
    assert wrong.status_code == 409

    world.build(tuple(tuple(c) for c in building["box"]), schematic)
    done = await client.post(
        f"/api/packages/{building['id']}/report",
        json={"agent": "Ann", "state": "built", "placed": 52, "left": 0},
    )
    assert done.json()["package"]["status"] == "built"
    hall = await plot_of(client, plan_id, "hall")
    assert hall["status"] == "applied"
    assert hall["statusDetail"] == "built by Ann: 52 placed"
    builds = (await client.get(f"/api/plans/{plan_id}/builds")).json()["builds"]
    assert builds[0]["stage"] == "applied"
    assert builds[0]["hasSnapshot"] and builds[0]["hasResult"]
    assert builds[0]["placementId"] == building["id"]
    assert len(inference.calls) == 1
    # w17: nothing is left to build; the building's acceptance is what is open now.
    assert [p["kind"] for p in await packages(client)] == ["acceptance"]


@pytest.fixture
def wide_app(tmp_path, world, inference):
    """The halos a real planner has (6 for cleanup, 8 for trees): apply boxes reach 15 past a building."""
    return create_app(
        PlannerSettings(
            _env_file=None,
            data_dir=tmp_path / "planner-wide",
            placement="agents",
            package_poll_seconds=0.05,
            terraform_canopy_clearance=8,
        ),
        world_client=world,
        inference_client=inference,
        run_orchestrator=False,
    )


@pytest.fixture
async def wide_client(wide_app):
    async with AsyncClient(transport=ASGITransport(app=wide_app), base_url="http://planner") as http:
        async with wide_app.router.lifespan_context(wide_app):
            yield http


async def test_neighbours_are_drafted_and_handed_out_together_and_only_meeting_seams_wait(wide_client, wide_app, world):
    client, app = wide_client, wide_app
    """A village asked of ten agents had one package out at a time (the run of 2026-11-29).

    A capture waited for every open package over its *apply box*, which reaches
    past the building for trees and context: in a village 32 blocks across every
    plot waited for every other, and four builders watched one dig a foundation.
    A plot now waits only for a package on the ground it writes itself: its
    draft box and its seam. Two houses five blocks apart are captured, drafted
    and handed out side by side.
    """
    # A bump inside each footprint, so each has ground to prepare (a foundation package).
    world.ground = lambda x, z: GROUND + 1 if x in (22, 37) and 22 <= z <= 26 else GROUND
    plan_id, plan = await released(
        client,
        [
            {"key": "west", "prompt": "a hut", "size": [7, 6, 7], "anchor": [24, 24]},
            {"key": "east", "prompt": "a hut", "size": [7, 6, 7], "anchor": [36, 24]},
        ],
        world=world,
    )
    west, east = (next(p for p in plan["plots"] if p["key"] == key) for key in ("west", "east"))
    gap = east["origin"][0] - (west["origin"][0] + 7)
    assert 0 < gap <= 8, f"the two stand {gap} apart: neighbours, and their apply boxes overlap"

    orchestrator = app.state.orchestrator
    runs = [asyncio.create_task(orchestrator.run_once()) for _ in range(2)]
    try:
        # Both foundations are out before either is built.
        found = await wait_for(lambda: _two(client))
        assert sorted(p["plotKey"] for p in found) == ["east", "west"]
        assert {p["kind"] for p in found} == {"foundation"}
        # And neither holds a cell of the other's building.
        for package in found:
            other = east if package["plotKey"] == "west" else west
            low, high = package["box"]
            o_low_x, o_high_x = other["origin"][0], other["origin"][0] + 6
            assert high[0] < o_low_x or low[0] > o_high_x, (package["plotKey"], package["box"], other["origin"])
        for package in found:
            await agent_builds(client, world, package, agent=f"Builder-{package['plotKey']}")
        assert all(await asyncio.wait_for(asyncio.gather(*runs), timeout=15))
    finally:
        for run in runs:
            run.cancel()

    # Then both buildings, again side by side.
    buildings = await packages(client)
    assert sorted((p["plotKey"], p["kind"]) for p in buildings) == [("east", "building"), ("west", "building")]


async def _two(client):
    found = await packages(client)
    return found if len(found) >= 2 else None


def test_a_package_keeps_out_of_another_buildings_box():
    """What the merge made of a neighbour's plot is the neighbour's packages' to build."""
    from settlement_planner.service.orchestrator import _changed_only, _site_box

    before = np.full((6, 3, 3), "minecraft:air", dtype=object)
    target = before.copy()
    target[:, 0, :] = "minecraft:stone"
    box = ((10, 60, 20), (15, 62, 22))
    _, whole, count = _changed_only(_encode(before), _encode(target), box)
    assert (whole, count) == (box[:1] + ((15, 60, 22),), 18)
    # The neighbour's box covers x 13 to 15: only x 10 to 12 is this package's.
    _, part, left = _changed_only(_encode(before), _encode(target), box, None, [((13, 55, 0), (20, 70, 40))])
    assert (part, left) == (((10, 60, 20), (12, 60, 22)), 9)

    # The ground a plot writes: its draft box and its seam, at the apply box's height, never wider than it.
    draft, applied = ((20, 62, 20), (26, 67, 26)), ((0, 40, 0), (48, 110, 48))
    assert _site_box(draft, applied, 2) == ((18, 40, 18), (28, 110, 28))
    assert _site_box(draft, ((19, 40, 19), (27, 110, 27)), 5) == ((19, 40, 19), (27, 110, 27))
    assert _site_box(draft, applied, 0) == ((20, 40, 20), (26, 110, 26))


async def test_a_package_handed_back_keeps_its_progress_and_a_failed_one_fails_its_plot(client, app, world):
    plan_id, _ = await released(client, [HALL])
    # Flat ground: nothing to prepare, so no foundation package.
    assert await app.state.orchestrator.run_once() is True
    [building] = await packages(client)
    assert building["kind"] == "building"

    await client.post(f"/api/packages/{building['id']}/claim", json={"agent": "Ann"})
    stopped = await client.post(
        f"/api/packages/{building['id']}/report",
        json={"agent": "Ann", "state": "stopped", "placed": 20, "left": 30, "missing": {"stone_bricks": 30}},
    )
    package = stopped.json()["package"]
    assert package["status"] == "open"
    assert package["agent"] == ""
    assert package["missing"] == {"stone_bricks": 30}
    hall = await plot_of(client, plan_id, "hall")
    assert hall["status"] == "building", "handed back, still with the agents"
    assert "waiting for an agent: 30 of" in hall["statusDetail"]
    assert "missing stone_bricks 30" in hall["statusDetail"]

    # Anyone may take it on from there.
    taken = await client.post(f"/api/packages/{building['id']}/claim", json={"agent": "Bob"})
    assert taken.json()["package"]["placed"] == 20
    failed = await client.post(
        f"/api/packages/{building['id']}/report",
        json={"agent": "Bob", "state": "failed", "detail": "bedrock cannot be had"},
    )
    assert failed.json()["package"]["status"] == "failed"
    hall = await plot_of(client, plan_id, "hall")
    assert hall["status"] == "failed"
    assert "bedrock cannot be had" in hall["statusDetail"]

    # A retry plans it again, with a package of its own.
    retried = await client.post(f"/api/plans/{plan_id}/plots/hall/retry")
    assert retried.status_code == 200, retried.text
    assert await app.state.orchestrator.run_once() is True
    [fresh] = await packages(client)
    assert fresh["id"] != building["id"]

    # Cancelled: called back from the agents, and the plot planned again.
    cancelled = await client.post(f"/api/plans/{plan_id}/plots/hall/cancel")
    assert cancelled.status_code == 200, cancelled.text
    assert cancelled.json()["plot"]["status"] == "planned"
    assert (await client.get(f"/api/packages/{fresh['id']}")).json()["package"]["status"] == "cancelled"
    late = await client.post(
        f"/api/packages/{fresh['id']}/report", json={"agent": "Bob", "state": "building"}
    )
    assert late.status_code == 409, "an agent learns that it was called back"


async def test_a_road_is_not_claimed_while_a_building_of_its_plan_is_still_drafted(client, app, world):
    """Roads after the buildings: a road built first left a lamp in a cottage's site (w5b)."""
    plan_id, plan = await released(
        client,
        [
            {"key": "west", "prompt": "a hut", "size": [5, 5, 5], "anchor": [20, 30]},
            {"key": "east", "prompt": "a hut", "size": [5, 5, 5], "anchor": [40, 30]},
        ],
        roads=True,
    )
    orchestrator = app.state.orchestrator
    # Both buildings taken by workers that are still drafting: no road for the next one.
    first = await orchestrator._claim()
    second = await orchestrator._claim()
    assert [first[2].key, second[2].key] == ["west", "east"]
    assert await orchestrator._claim() is None, "the road waits, holding no worker"
    orchestrator._release(first[2])
    orchestrator._release(second[2])
    # Their packages out: the roads are claimed.
    assert await orchestrator.run_once() is True
    assert await orchestrator.run_once() is True
    road = await orchestrator._claim()
    assert road is not None and road[2].kind == "road"


async def test_a_road_waits_for_the_buildings_its_box_overlaps(client, app, world):
    plan_id, plan = await released(
        client,
        [
            {"key": "west", "prompt": "a hut", "size": [5, 5, 5], "anchor": [20, 30]},
            {"key": "east", "prompt": "a hut", "size": [5, 5, 5], "anchor": [40, 30]},
        ],
        roads=True,
    )
    kinds = [plot["kind"] for plot in plan["plots"]]
    assert kinds[:2] == ["building", "building"] and "road" in kinds
    orchestrator = app.state.orchestrator
    assert await orchestrator.run_once() is True
    assert await orchestrator.run_once() is True
    houses = await packages(client)
    assert [p["kind"] for p in houses] == ["building", "building"]

    roads = [asyncio.create_task(orchestrator.run_once()) for _ in kinds[2:]]
    await asyncio.sleep(0.3)
    assert not all(road.done() for road in roads), "a road over an unbuilt house box waits"
    for house in houses:
        await agent_builds(client, world, house)
    assert all(await asyncio.wait_for(asyncio.gather(*roads), timeout=10))

    for road in await packages(client):
        assert road["kind"] == "road"
        await agent_builds(client, world, road)
    plan = (await client.get(f"/api/plans/{plan_id}")).json()["plan"]
    assert {plot["status"] for plot in plan["plots"]} == {"applied"}
    # Paved onto the ground as the agents left it: the houses still stand.
    for house in houses:
        box = house["box"]
        stones = [
            cell
            for cell, block in world.blocks.items()
            if block == "minecraft:stone_bricks"
            and all(box[0][axis] <= cell[axis] <= box[1][axis] for axis in range(3))
        ]
        assert stones, f"{house['plotKey']} stands"


async def test_at_the_settlements_end_every_road_gets_its_package_once_more_as_an_acceptance(client, app, world):
    """w23: the agents paved the next road with the gravel of the last; the last round sets it again."""
    plan_id, plan = await released(
        client,
        [
            {"key": "west", "prompt": "a hut", "size": [5, 5, 5], "anchor": [20, 30]},
            {"key": "east", "prompt": "a hut", "size": [5, 5, 5], "anchor": [40, 30]},
        ],
        roads=True,
    )
    kinds = [plot["kind"] for plot in plan["plots"]]
    orchestrator = app.state.orchestrator
    assert await orchestrator.run_once() is True
    assert await orchestrator.run_once() is True
    roads = [asyncio.create_task(orchestrator.run_once()) for _ in kinds[2:]]
    for house in await packages(client):
        await agent_builds(client, world, house)
    assert all(await asyncio.wait_for(asyncio.gather(*roads), timeout=10))
    built = {}
    for road in await packages(client):
        assert road["kind"] == "road"
        built[road["plotKey"]] = road
        await agent_builds(client, world, road)

    # Every plot applied: an acceptance for each house and for each road.
    accept = await wait_for(lambda: _all_accepting(client, len(kinds)))
    of_roads = [p for p in accept if p["plotKey"] in built]
    assert len(of_roads) == len(built) >= 1
    for package in of_roads:
        road = built[package["plotKey"]]
        # The road's own cells and no others: the same target, the same box.
        assert package["schematicSha256"] == road["schematicSha256"]
        assert package["box"] == road["box"]
        assert package["toDo"] == road["toDo"] > 0
    # Made once.
    await orchestrator._finish_plan_if_done(await orchestrator.store.plan(plan_id))
    assert len([p for p in await packages(client, status="open,claimed,built") if p["kind"] == "acceptance"]) == len(kinds)

    # Built once more (what was taken since is set again), the road says who looked it over.
    package = of_roads[0]
    await agent_builds(client, world, package, agent="MrBob")
    road_plot = await plot_of(client, plan_id, package["plotKey"])
    assert road_plot["status"] == "applied"
    assert road_plot["statusDetail"].startswith("accepted by MrBob")


async def test_two_roads_that_cross_at_different_heights_name_no_cell_twice_and_both_stay_accepted(client, app, world):
    """ct7/ct8, the town run of 2026-12-01: gravel in one road's target and air in the other's.

    A main street's package dug (361, 66, -1048), a cell the lane beside it had
    paved; the lane's acceptance set it again, the main street's dug it again.
    Where two roads share ground each column is the earlier road's alone, so
    both packages are built, and an acceptance of either finds nothing to do.
    """
    from settlement_planner.service.models import Plot, PlotKind, RoadPoint

    created = (
        await client.post("/api/settlements", json={"name": "Hamlet", "origin": [0, 0], "size": [64, 64], "source": "flat"})
    ).json()
    plan_id = created["plan"]["id"]
    for body in (
        {"key": "west", "prompt": "a hut", "size": [5, 5, 5], "anchor": [20, 30]},
        {"key": "east", "prompt": "a hut", "size": [5, 5, 5], "anchor": [40, 30]},
    ):
        assert (await client.post(f"/api/plans/{plan_id}/plots", json=body)).status_code == 201
    assert (await client.post(f"/api/plans/{plan_id}/roads")).status_code == 200
    store = app.state.store
    plots = await store.plots(plan_id)
    lane = next(plot for plot in plots if plot.kind is PlotKind.ROAD)
    # A second road across the lane's middle, one block above it: a raised
    # street, as a main street that came down a slope met the run's lane.
    x = lane.road_cells[len(lane.road_cells) // 2][0]
    z = lane.road_cells[len(lane.road_cells) // 2][1]
    level = lane.road_profile[0].y + 1
    cells = tuple((x, zz) for zz in range(z - 6, z + 7))
    street = Plot(
        id="plot_street",
        plan_id=plan_id,
        key="main-street",
        prompt="a street across the lane",
        size=(7, 12, len(cells) + 4),
        labels=("road",),
        kind=PlotKind.ROAD,
        pinned=True,
        clearance=0,
        origin=(x - 3, level - 4, cells[0][1] - 2),
        ground=level,
        road_cells=cells,
        road_profile=tuple(RoadPoint(x, level, zz, "surface", "", 3) for _, zz in cells),
    )
    await store.replace_plots(plan_id, [*plots, street])
    assert (await client.post(f"/api/plans/{plan_id}/release")).status_code == 200
    plots = await store.plots(plan_id)
    assert [plot.key for plot in plots][-1] == "main-street", "the street comes after the lane"

    orchestrator = app.state.orchestrator
    assert await orchestrator.run_once() is True
    assert await orchestrator.run_once() is True
    roads = [asyncio.create_task(orchestrator.run_once()) for plot in plots if plot.kind is PlotKind.ROAD]
    for house in await packages(client):
        await agent_builds(client, world, house)

    built: dict[str, dict] = {}
    cells_of: dict[str, set] = {}

    async def build_roads_out():
        for package in await packages(client):
            if package["kind"] != "road" or package["plotKey"] in built:
                continue
            schematic = (await client.get(f"/api/packages/{package['id']}/schematic")).content
            blocks = _decode(schematic)
            low = package["box"][0]
            cells_of[package["plotKey"]] = {
                (low[0] + ix, low[1] + iy, low[2] + iz)
                for ix, iy, iz in np.argwhere(blocks != LEAVE)
            }
            built[package["plotKey"]] = await agent_builds(client, world, package)
        return len(built) == 2

    # The second road's capture waits for the first one's package over the same box.
    await wait_for(build_roads_out)
    assert all(await asyncio.wait_for(asyncio.gather(*roads), timeout=10))
    assert {package["status"] for package in built.values()} == {"built"}
    assert not cells_of[lane.key] & cells_of["main-street"], "no cell is in both roads' packages"
    # The street is there on both sides of the lane, and the lane runs through it.
    assert world.at(x, level, z - 5) == "minecraft:gravel" and world.at(x, level, z + 5) == "minecraft:gravel"
    assert world.at(x, level - 1, z) == "minecraft:gravel" and world.at(x, level, z) == "minecraft:air"

    # The last round: an acceptance for each. Whichever is taken first, and
    # taken again, none sets or digs a cell: the roads stay as they are built.
    count = len(plots)
    accept = await wait_for(lambda: _all_accepting(client, count))
    of_roads = [package for package in accept if package["plotKey"] in built]
    assert len(of_roads) == 2
    for package in of_roads + of_roads[::-1]:
        schematic = (await client.get(f"/api/packages/{package['id']}/schematic")).content
        box = tuple(tuple(corner) for corner in package["box"])
        assert world.build(box, schematic) == 0, f"{package['plotKey']} is as its package wants it"
    for package in of_roads:
        done = await agent_builds(client, world, package, agent="MrBob")
        assert done["status"] == "built" and done["placed"] == 0
    for key in built:
        plot = await plot_of(client, plan_id, key)
        assert plot["status"] == "applied" and plot["statusDetail"].startswith("accepted by MrBob: 0 set right")


async def _all_accepting(client, count):
    found = [p for p in await packages(client) if p["kind"] == "acceptance"]
    return found if len(found) == count else None


def test_the_building_status_has_its_own_edges():
    from settlement_planner.service.models import (
        ACTIVE_STATUSES,
        IN_FLIGHT_STATUSES,
        PlotStatus,
        TransitionError,
        check_plot_transition,
    )

    building = PlotStatus.BUILDING
    # Into it: a preview handed to the agents, an applied plot whose undo is handed out.
    check_plot_transition(PlotStatus.PREVIEW, building)
    check_plot_transition(PlotStatus.APPLIED, building)
    # Out of it: built, taken down, failed, called back.
    for target in (PlotStatus.APPLIED, PlotStatus.UNDONE, PlotStatus.FAILED, PlotStatus.PLANNED):
        check_plot_transition(building, target)
    # Not from a queue or a draft still being made: those have no package to build.
    for source in (PlotStatus.QUEUED, PlotStatus.GENERATING, PlotStatus.PLANNED):
        with pytest.raises(TransitionError):
            check_plot_transition(source, building)
    assert building in ACTIVE_STATUSES and building in IN_FLIGHT_STATUSES


async def built_hall(client, app, world) -> tuple[str, dict]:
    """A hall on flat ground, its building package built by an agent."""
    plan_id, _ = await released(client, [HALL])
    assert await app.state.orchestrator.run_once() is True
    [building] = await packages(client)
    await agent_builds(client, world, building)
    assert (await plot_of(client, plan_id, "hall"))["status"] == "applied"
    return plan_id, building


async def test_an_undo_is_a_package_that_takes_the_building_down_to_the_ground_before_it(client, app, world):
    before = AgentsWorld()
    plan_id, building = await built_hall(client, app, world)
    box = building["box"]
    assert any(world.at(*cell) == "minecraft:stone_bricks" for cell in world.blocks)

    undone = await client.post(f"/api/plans/{plan_id}/plots/hall/undo")
    assert undone.status_code == 200, undone.text
    assert undone.json()["plot"]["status"] == "building"
    assert undone.json()["restoredBlocks"] == 0, "nothing is restored until the agents build it"
    [undo] = await packages(client)
    assert undo["kind"] == "undo"
    assert undo["buildId"] == building["buildId"]
    assert undo["box"] == box, "the cells the building changed, so the same box"
    assert undo["toDo"] == building["toDo"]
    hall = await plot_of(client, plan_id, "hall")
    assert hall["status"] == "building"
    assert "undo waiting for an agent" in hall["statusDetail"]
    # Its target is the world before the build.
    target = _decode((await client.get(f"/api/packages/{undo['id']}/schematic")).content)
    for ix in range(target.shape[0]):
        for iy in range(target.shape[1]):
            for iz in range(target.shape[2]):
                cell = (box[0][0] + ix, box[0][1] + iy, box[0][2] + iz)
                assert target[ix, iy, iz] in (LEAVE, before.at(*cell)), cell
    assert int(np.count_nonzero(target != LEAVE)) == undo["toDo"], "only the cells to put back"

    done = await agent_builds(client, world, undo)
    assert done["status"] == "built"
    hall = await plot_of(client, plan_id, "hall")
    assert hall["status"] == "undone"
    assert hall["statusDetail"].startswith("taken down by Builder")
    builds = (await client.get(f"/api/plans/{plan_id}/builds")).json()["builds"]
    assert builds[0]["stage"] == "undone"
    for cell in world.blocks:
        assert world.at(*cell) == before.at(*cell), cell

    # Built by agents a redo is a retry; the retry plans it and hands it out again.
    assert (await client.post(f"/api/plans/{plan_id}/plots/hall/redo")).status_code == 409
    assert (await client.post(f"/api/plans/{plan_id}/plots/hall/retry")).status_code == 200


async def test_an_undo_called_back_or_failed_leaves_the_building_applied(client, app, world):
    plan_id, _ = await released(client, [HALL])
    # A package over the box still out: the undo has to wait.
    assert await app.state.orchestrator.run_once() is True
    [building] = await packages(client)
    await agent_builds(client, world, building)
    await client.post(f"/api/plans/{plan_id}/plots/hall/undo")
    [undo] = await packages(client)
    assert (await client.post(f"/api/plans/{plan_id}/plots/hall/undo")).status_code == 409, "building, not applied"

    # Called back: the building stands, the plot is applied again.
    cancelled = await client.post(f"/api/plans/{plan_id}/plots/hall/cancel")
    assert cancelled.status_code == 200, cancelled.text
    assert cancelled.json()["plot"]["status"] == "applied"
    assert (await client.get(f"/api/packages/{undo['id']}")).json()["package"]["status"] == "cancelled"

    # Failed: applied again, with the reason.
    await client.post(f"/api/plans/{plan_id}/plots/hall/undo")
    [again] = await packages(client)
    await client.post(f"/api/packages/{again['id']}/claim", json={"agent": "Ann"})
    failed = await client.post(
        f"/api/packages/{again['id']}/report",
        json={"agent": "Ann", "state": "failed", "detail": "the ground below is bedrock"},
    )
    assert failed.status_code == 200
    hall = await plot_of(client, plan_id, "hall")
    assert hall["status"] == "applied"
    assert "the ground below is bedrock" in hall["statusDetail"]


async def test_an_undo_waits_for_another_package_over_its_box(client, app, world):
    plan_id, building = await built_hall(client, app, world)
    # Someone else's package out over the hall's box (a road, say): no undo until it is built.
    orchestrator = app.state.orchestrator
    from settlement_planner.service.models import PackageKind, WorkPackage
    from settlement_planner.service.store import new_id

    hall = await plot_of(client, plan_id, "hall")
    box = tuple(tuple(corner) for corner in building["box"])
    blocking = WorkPackage(
        id=new_id("pkg"), plan_id=plan_id, plot_id=hall["id"], build_id="bld_other",
        plot_key="road-1", kind=PackageKind.ROAD, box=box,
        schematic_key="none.schem", schematic_sha256="", to_do=1, left=1,
    )
    await orchestrator.store.create_package(blocking)
    refused = await client.post(f"/api/plans/{plan_id}/plots/hall/undo")
    assert refused.status_code == 409
    assert "still building road of road-1" in refused.text


async def test_a_restart_queues_a_lost_draft_again_and_keeps_a_plot_with_the_agents(tmp_path, client, app, world, inference):
    # Two halls; the east one on a step, so its draft waits for its foundation.
    world.ground = lambda x, z: GROUND + 1 if 40 <= x <= 42 else GROUND
    plan_id, _ = await released(
        client,
        [HALL, {"key": "east", "prompt": "a hall", "size": [7, 6, 7], "anchor": [42, 24]}],
        world=world,
    )
    orchestrator = app.state.orchestrator
    assert await orchestrator.run_once() is True
    [hall_package] = await packages(client)
    assert (await plot_of(client, plan_id, "hall"))["status"] == "building"

    # The east hall's worker is lost while its foundation is out (the process ends).
    lost = asyncio.create_task(orchestrator.run_once())
    found = await wait_for(lambda: _kind(client, "foundation"))
    lost.cancel()
    with pytest.raises(asyncio.CancelledError):
        await lost
    assert (await plot_of(client, plan_id, "east"))["status"] in {"generating", "preview"}, "lost before its hand-out"
    # The process ends: whatever its connection was in the middle of is gone with it.
    await app.state.store.connection.rollback()

    # A new planner on the same data: the lost draft queued again, its foundation called
    # back; the hall with the agents left as it is.
    restarted = create_app(
        PlannerSettings(
            _env_file=None,
            data_dir=tmp_path / "planner",
            placement="agents",
            package_poll_seconds=0.05,
            terraform_cleanup_halo=2,
            terraform_tree_capture_halo=2,
            terraform_canopy_clearance=8,
        ),
        world_client=world,
        inference_client=inference,
        run_orchestrator=False,
    )
    async with AsyncClient(transport=ASGITransport(app=restarted), base_url="http://planner") as second:
        async with restarted.router.lifespan_context(restarted):
            assert await restarted.state.orchestrator.recover() == 1
            assert (await plot_of(second, plan_id, "east"))["status"] == "queued"
            assert (await plot_of(second, plan_id, "hall"))["status"] == "building"
            gone = (await second.get(f"/api/packages/{found['id']}")).json()["package"]
            assert gone["status"] == "cancelled"
            # The hall's package is finished by its agent's report, with no worker.
            await agent_builds(second, world, hall_package)
            assert (await plot_of(second, plan_id, "hall"))["status"] == "applied"


async def _kind(client, kind):
    for package in await packages(client):
        if package["kind"] == kind:
            return package
    return None


async def test_a_package_holds_only_the_cells_the_planner_changes(client, app, world):
    """The box cut to them, the rest "leave as is": a cave under a house is no work (w5c)."""
    plan_id, _ = await released(client, [HALL])
    assert await app.state.orchestrator.run_once() is True
    [building] = await packages(client)
    builds = (await client.get(f"/api/plans/{plan_id}/builds")).json()["builds"]
    apply_box = builds[0]["applyBox"]
    box = building["box"]
    # Inside the build's whole box, and much smaller than it.
    assert all(apply_box[0][axis] <= box[0][axis] and box[1][axis] <= apply_box[1][axis] for axis in range(3))
    volume = lambda b: (b[1][0] - b[0][0] + 1) * (b[1][1] - b[0][1] + 1) * (b[1][2] - b[0][2] + 1)
    assert volume(box) * 4 < volume(apply_box)
    assert building["size"] == [box[1][axis] - box[0][axis] + 1 for axis in range(3)]
    # Every cell it names differs from the world it was made from; their count is what to do.
    blocks = _decode((await client.get(f"/api/packages/{building['id']}/schematic")).content)
    named = 0
    for ix in range(blocks.shape[0]):
        for iy in range(blocks.shape[1]):
            for iz in range(blocks.shape[2]):
                if blocks[ix, iy, iz] == LEAVE:
                    continue
                named += 1
                cell = (box[0][0] + ix, box[0][1] + iy, box[0][2] + iz)
                assert blocks[ix, iy, iz] != world.at(*cell), cell
    assert named == building["toDo"] > 0
    hall = await plot_of(client, plan_id, "hall")
    assert f"({building['toDo']} cells to do)" in hall["statusDetail"]

    # A cave dug under the house meanwhile, inside the build's box: the package leaves it.
    cave = [(x, GROUND - 3, z) for x in range(22, 25) for z in range(22, 25)]
    assert all(apply_box[0][axis] <= cell[axis] <= apply_box[1][axis] for cell in cave for axis in range(3))
    for cell in cave:
        world.blocks[cell] = "minecraft:air"
    await agent_builds(client, world, building)
    assert all(world.at(*cell) == "minecraft:air" for cell in cave), "not filled"
    assert (await plot_of(client, plan_id, "hall"))["status"] == "applied"
    # The build's own record still holds the whole box, for the history an undo merges.
    full = (await client.get(f"/api/plans/{plan_id}/builds")).json()["builds"][0]
    assert full["applyBox"] == apply_box and full["hasResult"] and full["hasSnapshot"]


async def test_plants_round_the_plot_stay_and_those_on_it_go(client, app, world):
    """The terraform's cleanup ring is cosmetics agents need not dive for (w5c run 5: seagrass)."""
    plan_id, plan = await released(client, [HALL])
    plot = plan["plots"][0]
    x0, z0 = plot["origin"][0], plot["origin"][2]
    beside = (x0 - 2, GROUND + 1, z0 + 3)  # in the cleanup ring, off the plot
    on_plot = (x0 + 3, GROUND + 1, z0 + 3)
    world.blocks[beside] = "minecraft:poppy"
    world.blocks[on_plot] = "minecraft:poppy"
    # The cleanup makes a foundation package of the flower on the plot; then the building.
    run = asyncio.create_task(app.state.orchestrator.run_once())
    kinds = []
    try:
        while len(kinds) < 2:
            [package] = await wait_for(lambda: packages(client))
            blocks = _decode((await client.get(f"/api/packages/{package['id']}/schematic")).content)
            low = package["box"][0]

            def wanted(cell):
                local = tuple(cell[axis] - low[axis] for axis in range(3))
                if not all(0 <= local[axis] < blocks.shape[axis] for axis in range(3)):
                    return LEAVE
                return blocks[local]

            assert wanted(beside) == LEAVE, f"the flower beside the house is no work of the {package['kind']}"
            if package["kind"] == "foundation":
                assert wanted(on_plot) == "minecraft:air", "the one where the house goes is cleared"
            kinds.append(package["kind"])
            await agent_builds(client, world, package)
        assert await asyncio.wait_for(run, timeout=10) is True
    finally:
        run.cancel()
    assert kinds == ["foundation", "building"]
    assert world.at(*beside) == "minecraft:poppy"
    assert world.at(*on_plot) != "minecraft:poppy"
    assert (await plot_of(client, plan_id, "hall"))["status"] == "applied"


def test_a_plant_off_the_plot_stays_only_on_ground_that_stays():
    """A tree on ground the earthwork cuts away goes with it; one beside it is no work."""
    from settlement_planner.paving import Canvas
    from settlement_planner.service.orchestrator import _changed_only

    size = (8, 6, 8)
    world = np.full(size, "minecraft:air", dtype=object)
    world[:, 0, :] = "minecraft:dirt"
    for x, z in [(0, 0), (5, 5), (6, 2)]:  # a trunk of two logs and a leaf on each
        world[x, 1, z] = world[x, 2, z] = "minecraft:oak_log[axis=y]"
        world[x, 3, z] = "minecraft:oak_leaves[distance=1,persistent=false,waterlogged=false]"
    world[3, 1, 6] = "minecraft:poppy"
    target = np.array(world, copy=True)
    for x, z in [(0, 0), (5, 5), (6, 2)]:
        target[x, 1:4, z] = "minecraft:air"  # the terraform clears every tree in its ring
    target[3, 1, 6] = "minecraft:air"
    target[6, 0, 2] = "minecraft:air"  # and cuts the ground under one of them
    low, high = (100, 60, 200), (107, 65, 207)
    encode = lambda blocks: Canvas(origin=low, blocks=blocks, data_version=3953).encode()  # noqa: E731
    plot = ((100, 60, 200), (101, 65, 201))  # the plot's columns: x 0..1, z 0..1 of the box

    masked, box, to_do = _changed_only(encode(world), encode(target), (low, high), plot)

    wanted = Canvas.decode(masked, origin=box[0]).blocks
    def at(x, y, z):
        local = (100 + x - box[0][0], 60 + y - box[0][1], 200 + z - box[0][2])
        if not all(0 <= local[axis] < wanted.shape[axis] for axis in range(3)):
            return LEAVE
        return str(wanted[local])

    assert to_do == 3 + 4, "the tree on the plot, and the cut with the tree on it"
    assert [at(0, y, 0) for y in (1, 2, 3)] == ["minecraft:air"] * 3, "the tree on the plot goes"
    assert [at(6, y, 2) for y in (0, 1, 2, 3)] == ["minecraft:air"] * 4, "and the one on the cut"
    assert [at(5, y, 5) for y in (1, 2, 3)] == [LEAVE] * 3, "the tree beside the plot stays"
    assert at(3, 1, 6) == LEAVE, "and so does the poppy"
    # Without a plot (a road, an undo) every change is work, as before.
    assert _changed_only(encode(world), encode(target), (low, high))[2] == 3 * 3 + 1 + 1


async def test_a_claim_whose_agent_went_silent_is_open_again(client, app, world):
    """w11: four packages stayed claimed by agents of a stopped process, for good."""
    world.ground = lambda x, z: GROUND + 1 if x >= 26 else GROUND
    await released(client, [HALL], world=world)
    orchestrator = app.state.orchestrator
    run = asyncio.create_task(orchestrator.run_once())
    package = await wait_for(lambda: _kind(client, "foundation"))
    claimed = await client.post(f"/api/packages/{package['id']}/claim", json={"agent": "Emma"})
    assert claimed.status_code == 200, claimed.text
    # Just claimed: asking for the packages leaves it with its agent.
    assert [(p["status"], p["agent"]) for p in await packages(client)] == [("claimed", "Emma")]
    # The agent is gone and three minutes pass (here: none are needed).
    orchestrator.claim_silence_seconds = 0.0
    listed = await packages(client)
    orchestrator.claim_silence_seconds = 180.0
    assert [(p["status"], p["agent"]) for p in listed] == [("open", "")]
    assert "no word from Emma" in listed[0]["detail"]
    # Its report now is refused; another agent takes the package and builds it.
    late = await client.post(
        f"/api/packages/{package['id']}/report",
        json={"agent": "Emma", "state": "building", "placed": 1, "left": 2},
    )
    assert late.status_code == 409, late.text
    built = await agent_builds(client, world, listed[0], agent="Kate")
    assert (built["status"], built["agent"]) == ("built", "Kate")
    run.cancel()


async def test_where_agents_build_the_ground_may_be_off_the_survey_by_a_pit(client, app):
    """w13: a hut failed with "terrain changed" over two blocks an agent had dug."""
    from settlement_planner.service.orchestrator import AGENTS_SURVEY_TOLERANCE

    assert app.state.orchestrator.agents is True
    assert app.state.orchestrator.terraform_survey_tolerance == AGENTS_SURVEY_TOLERANCE == 4


async def test_at_the_settlements_end_every_building_gets_an_acceptance_package_of_its_whole_box(client, app, world, inference):
    """w17: blocks were missing in finished houses, and nothing looked at a building again."""
    world.ground = lambda x, z: GROUND + 1 if x >= 26 else GROUND
    plan_id, _ = await released(client, [HALL], world=world)
    run = asyncio.create_task(app.state.orchestrator.run_once())
    foundation = await wait_for(lambda: _kind(client, "foundation"))
    await agent_builds(client, world, foundation)
    building = await wait_for(lambda: _kind(client, "building"))
    await agent_builds(client, world, building)
    await run

    # Its plot applied, the plan at its end: one acceptance package, the building's whole box.
    acceptance = await wait_for(lambda: _kind(client, "acceptance"))
    hall = await plot_of(client, plan_id, "hall")
    assert hall["status"] == "applied"
    origin, size = hall["origin"], hall["size"]
    low, high = acceptance["box"]
    assert [low[0], low[2], high[0], high[2]] == [origin[0], origin[2], origin[0] + size[0] - 1, origin[2] + size[2] - 1]
    assert high[1] - low[1] + 1 == size[1], "the building's own box, floor to roof"
    schematic = (await client.get(f"/api/packages/{acceptance['id']}/schematic")).content
    blocks = _decode(schematic)
    assert "mcagent:unseen" not in {str(b) for b in blocks.flatten()}, "every cell is given: what does not belong can be told"
    assert acceptance["toDo"] > 0

    # Made once: a second look at the finished plan makes no second one.
    await app.state.orchestrator._finish_plan_if_done(await app.state.orchestrator.store.plan(plan_id))
    assert len([p for p in await packages(client, status="open,claimed,built") if p["kind"] == "acceptance"]) == 1

    # Accepted: the plot stays applied and says so.
    await agent_builds(client, world, acceptance, agent="MrBob")
    hall = await plot_of(client, plan_id, "hall")
    assert hall["status"] == "applied"
    assert hall["statusDetail"].startswith("accepted by MrBob")


# ---- ct34: the survey follows the planner's own earthwork


def _hillside(x: int, z: int) -> int:
    """Two steps up a hill, twelve each: one right beside the lower house, one below the upper house."""
    return GROUND + (24 if x >= 29 else 12 if x >= 26 else 0)


LOW_HOUSE = {"key": "low-house", "prompt": "the low house", "size": [7, 6, 7], "anchor": [23, 24], "clearance": 3, "flatness_pull": 0}
HIGH_HOUSE = {"key": "high-house", "prompt": "the high house", "size": [7, 6, 7], "anchor": [33, 24], "clearance": 3, "flatness_pull": 0}


async def _build_one(client, app, world, plan_id: str, key: str) -> dict:
    """The next plot through the orchestrator, an agent building its packages as they come; the plot at its end."""
    run = asyncio.create_task(app.state.orchestrator.run_once())
    deadline = asyncio.get_running_loop().time() + 30
    while True:
        for package in await packages(client, "open"):
            if package["kind"] in {"foundation", "building"}:
                await agent_builds(client, world, package)
        plot = await plot_of(client, plan_id, key)
        if run.done() and plot["status"] in {"applied", "failed"}:
            await run
            return plot
        assert asyncio.get_running_loop().time() < deadline, f"{key} is still {plot['status']}"
        await asyncio.sleep(0.02)


async def _survey_of(app, plan_id: str):
    from settlement_planner.service.terrain_io import decode_terrain

    store = app.state.orchestrator.store
    plan = await store.plan(plan_id)
    settlement = await store.settlement(plan.settlement_id)
    return decode_terrain(store.blobs.get(settlement.terrain_key))


async def test_a_neighbours_foundation_does_not_fail_the_building_beside_it(client, app, world, inference):
    """ct34: "terrain changed at (527, -1059): survey y=75, capture y=70; resurvey and solve", four times, in the castle town."""
    import threading

    world.ground = _hillside
    plan_id, plan = await released(client, [LOW_HOUSE, HIGH_HOUSE], world=world)
    low, high = (next(p for p in plan["plots"] if p["key"] == key) for key in ("low-house", "high-house"))
    assert low["placed"] and high["placed"], (low["rejection"], high["rejection"])
    assert low["origin"][0] + low["size"][0] == 26 and high["origin"][0] == 29, "the lower one against the first step, the upper one on the second"
    z = low["origin"][2] + 3
    uphill = 26
    before = await _survey_of(app, plan_id)
    assert int(before.surface[uphill, z]) == GROUND + 12 and bool(before.road_editable[uphill - 1, z])

    # The lower house's draft takes its time, as a model's does: its foundation is built, its building not handed out.
    drafted = threading.Event()
    generate = inference.generate

    def slow(**kwargs):
        if "the low house" in kwargs["prompt"]:
            drafted.wait(20)
        return generate(**kwargs)

    inference.generate = slow
    first = asyncio.create_task(app.state.orchestrator.run_once())
    try:
        foundation = await wait_for(lambda: _kind(client, "foundation"))
        assert foundation["plotKey"] == "low-house"
        await agent_builds(client, world, foundation)
        # Its grade cut the step beside it, by more than the survey may be off where agents build: bare earth.
        cut = next(y for y in range(GROUND + 13, GROUND - 2, -1) if world.at(uphill, y, z) != "minecraft:air")
        assert GROUND + 12 - cut > 4, cut
        assert world.at(uphill, cut, z) in {"minecraft:dirt", "minecraft:grass_block[snowy=false]"}
        # The stored survey has followed: the height there, and the footprint as a neighbour's floor.
        after = await _survey_of(app, plan_id)
        assert int(after.surface[uphill, z]) == cut
        assert bool(after.road_editable[uphill, z]) and not bool(after.road_editable[uphill - 1, z])

        # The house above it: its grade ring reaches down over that ground. It is planned and its foundation handed out.
        second = asyncio.create_task(app.state.orchestrator.run_once())
        try:
            above = await wait_for(lambda: _open_of(client, "high-house", "foundation"))
            failed = await plot_of(client, plan_id, "high-house")
            assert failed["status"] != "failed", failed["statusDetail"]
            await agent_builds(client, world, above)
            # It left the lower house's own ground as it was.
            assert next(y for y in range(GROUND + 30, GROUND - 2, -1) if world.at(uphill - 1, y, z) != "minecraft:air") == low["ground"]
        finally:
            drafted.set()
            deadline = asyncio.get_running_loop().time() + 30
            while not (first.done() and second.done()) or await packages(client, "open"):
                for package in await packages(client, "open"):
                    await agent_builds(client, world, package)
                assert asyncio.get_running_loop().time() < deadline
                await asyncio.sleep(0.02)
            await asyncio.gather(first, second)
    finally:
        drafted.set()
    assert [(await plot_of(client, plan_id, key))["status"] for key in ("low-house", "high-house")] == ["applied", "applied"]


async def _open_of(client, plot_key: str, kind: str):
    return next((p for p in await packages(client, "open") if p["plotKey"] == plot_key and p["kind"] == kind), None)


async def test_ground_changed_behind_the_planners_back_is_solved_on_as_captured(client, app, world):
    """ct34: no world API to resurvey with where agents build; the capture just read is the ground."""
    world.ground = lambda x, z: GROUND + 1 if x >= 26 else GROUND
    plan_id, plan = await released(client, [HALL], world=world)
    hall = next(p for p in plan["plots"] if p["key"] == "hall")
    x, z = hall["origin"][0], hall["origin"][2]
    # A column of dirt six high stands on a corner of its site (the castle town: a builder's helper
    # column, left when its build was cut by a restart): six over the survey, and terrain by its block.
    for y in range(GROUND + 1, GROUND + 7):
        world.blocks[(x, y, z)] = "minecraft:dirt"
    captures = len(world.captures)
    built = await _build_one(client, app, world, plan_id, "hall")
    assert built["status"] == "applied", built["statusDetail"]
    assert all(world.at(x, y, z) != "minecraft:dirt" for y in range(hall["ground"] + 1, GROUND + 7)), "the column went with the earthwork"
    assert int((await _survey_of(app, plan_id)).surface[x, z]) == hall["ground"]
    assert len(world.captures) > captures

    # What stands on the ground is not terrain to solve on: refused as before.
    world2_plan, plan2 = await released(client, [{**HALL, "key": "hall-2", "anchor": [44, 44]}], world=world)
    second = next(p for p in plan2["plots"] if p["key"] == "hall-2")
    sx, sz = second["origin"][0], second["origin"][2]
    for y in range(GROUND, GROUND + 8):
        world.blocks[(sx, y, sz)] = "minecraft:stone_bricks"
    failed = await _build_one(client, app, world, world2_plan, "hall-2")
    assert failed["status"] == "failed" and "terrain changed" in failed["statusDetail"], failed["statusDetail"]
