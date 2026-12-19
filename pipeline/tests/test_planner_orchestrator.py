"""Orchestration: released plan -> capture -> generate -> place -> snapshot.

Both neighbours are faked. The mod and the generator each have their own live
contract tests; what is worth pinning here is the loop between them -- what it
records, what it refuses to spend, and what it does when the world says no.
"""
from __future__ import annotations

import asyncio
import threading
import time
from dataclasses import replace

import numpy as np
import pytest
from httpx import ASGITransport, AsyncClient

from settlement_planner.inference_client import GenerationOutcome, InferenceError
from building_inference.schematic import read_sponge_schematic, write_sponge_schematic
from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings
from settlement_planner.service.models import Build, BuildStage, PlotStatus
from settlement_planner.service.orchestrator import (
    _merge_history_transition,
    _rebase_generated_schematic,
)
from settlement_planner.site import Terrain
from settlement_planner.world_client import (
    ArmingState,
    Capture,
    Placed,
    WorldNotArmed,
    WorldPlacementDisabled,
    WorldUnreachable,
)


class FakeWorld:
    """Stands in for the mod's world API."""

    def __init__(self) -> None:
        self.captures: list[tuple] = []
        self.applies: list[tuple] = []
        self.undos: list[tuple] = []
        self.fail_apply_with: Exception | None = None
        self.armed = True

    def arming(self) -> ArmingState:
        return ArmingState(
            placement_enabled=True, armed=self.armed, seconds_remaining=60, max_arm_seconds=3600
        )

    def capture(
        self, apply_box, *, draft_box=None, capture_mode="model", dimension=None
    ) -> Capture:
        self.captures.append((apply_box, draft_box, dimension))
        size = tuple(apply_box[1][axis] - apply_box[0][axis] + 1 for axis in range(3))
        exact = capture_mode == "exact"
        capture_box = apply_box if exact else (
            tuple(apply_box[0][axis] - 8 for axis in range(3)),
            tuple(apply_box[1][axis] + 8 for axis in range(3)),
        )
        context_size = size if exact else tuple(value + 16 for value in size)
        blocks = np.full(context_size, "minecraft:air", dtype=object)
        ground = 64
        for ix in range(context_size[0]):
            for iz in range(context_size[2]):
                for world_y in range(capture_box[0][1], min(ground, capture_box[1][1]) + 1):
                    blocks[ix, world_y - capture_box[0][1], iz] = (
                        "minecraft:grass_block[snowy=false]"
                        if world_y == ground
                        else "minecraft:dirt"
                    )
        schematic = _schematic_from_blocks(blocks)
        return Capture(
            schematic=schematic,
            schematic_sha256="deadbeef",
            apply_box=apply_box,
            capture_box=capture_box,
            target_offset=(0, 0, 0) if exact else (8, 8, 8),
            target_size=size,
            context_size=context_size,
            context_margins=(
                {"west": 0, "east": 0, "down": 0, "up": 0, "north": 0, "south": 0}
                if exact
                else {"west": 8, "east": 8, "down": 8, "up": 8, "north": 8, "south": 8}
            ),
            draft_offset=(
                None
                if draft_box is None
                else tuple(draft_box[0][axis] - capture_box[0][axis] for axis in range(3))
            ),
            draft_size=None
            if draft_box is None
            else tuple(draft_box[1][axis] - draft_box[0][axis] + 1 for axis in range(3)),
            capture_mode=capture_mode,
        )

    def apply(self, apply_box, schematic, *, keeps=None, placement_id=None, dimension=None):
        if self.fail_apply_with is not None:
            raise self.fail_apply_with
        self.applies.append((apply_box, schematic, placement_id, dimension))
        size = tuple(apply_box[1][axis] - apply_box[0][axis] + 1 for axis in range(3))
        return Placed(
            placement_id=placement_id or "placement-1",
            box=apply_box,
            changed_blocks=512,
            snapshot=_schematic_from_blocks(
                np.full(size, "minecraft:air", dtype=object)
            ),
            snapshot_sha256="cafebabe",
        )

    def undo(self, box, snapshot, *, dimension=None) -> int:
        self.undos.append((box, snapshot, dimension))
        return 512


class FakeInference:
    """Stands in for the generation service."""

    def __init__(
        self,
        *,
        input_tokens: int = 1000,
        output_tokens: int = 500,
        cache_read_tokens: int = 0,
        cache_write_tokens: int = 0,
    ) -> None:
        self.calls: list[dict] = []
        self.input_tokens = input_tokens
        self.output_tokens = output_tokens
        self.cache_read_tokens = cache_read_tokens
        self.cache_write_tokens = cache_write_tokens
        self.fail_with: Exception | None = None

    def generate(self, **kwargs) -> GenerationOutcome:
        self.calls.append(kwargs)
        if self.fail_with is not None:
            raise self.fail_with
        size = tuple(kwargs["target"].size)
        return GenerationOutcome(
            job_id=f"job-{len(self.calls)}",
            schematic=_schematic_from_blocks(
                np.full(size, "minecraft:stone", dtype=object)
            ),
            draft=None,
            model="test-model",
            input_tokens=self.input_tokens,
            output_tokens=self.output_tokens,
            cache_read_tokens=self.cache_read_tokens,
            cache_write_tokens=self.cache_write_tokens,
        )

    def cancel(self, job_id: str) -> None:
        pass


@pytest.fixture
def world() -> FakeWorld:
    return FakeWorld()


@pytest.fixture
def inference() -> FakeInference:
    return FakeInference()


@pytest.fixture
def app(tmp_path, world, inference):
    # Driven by hand via run_once, so each build is one visible step. One try a plot: a
    # failure is final here, which is what these tests look at (ct37 tries a plot again by
    # itself; its own tests are below).
    return create_app(
        PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", plot_tries=1),
        world_client=world,
        inference_client=inference,
        run_orchestrator=False,
    )


@pytest.fixture
async def client(app):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            yield http


async def released_plan(client, *, keys=("hall",), budget=None) -> str:
    created = (
        await client.post(
            "/api/settlements",
            json={"name": "Riverbend", "origin": [0, 0], "size": [96, 96], "source": "flat"},
        )
    ).json()
    plan_id = created["plan"]["id"]
    for key in keys:
        response = await client.post(
            f"/api/plans/{plan_id}/plots",
            json={"key": key, "prompt": f"a {key}", "size": [12, 8, 12]},
        )
        assert response.status_code == 201, response.text
    if budget is not None:
        await client.patch(f"/api/plans/{plan_id}", json={"token_budget": budget})
    released = await client.post(f"/api/plans/{plan_id}/release")
    assert released.status_code == 200, released.text
    return plan_id


async def plan_of(client, plan_id) -> dict:
    return (await client.get(f"/api/plans/{plan_id}")).json()["plan"]


# ------------------------------------------------------------- the happy run


async def test_one_build_goes_capture_generate_place(client, app, world, inference):
    plan_id = await released_plan(client)

    assert await app.state.orchestrator.run_once() is True

    plan = await plan_of(client, plan_id)
    plot = plan["plots"][0]
    assert plot["status"] == "applied"
    assert "512" in plot["statusDetail"]
    # The capture, the fresh one the result is merged onto, and the box read
    # back after placing it, which the history keeps as the build's after (w8).
    assert len(world.captures) == 3
    assert len(inference.calls) == 1
    assert inference.calls[0]["seam_mode"] == "none"
    assert len(world.applies) == 1


async def test_every_building_is_drafted_under_its_plans_materials_level(client, app, inference):
    """The plan's level, read when the building is drafted: no restart, no setting.

    Admin mode starts a plan at every block; switched to survival on the page,
    the next draft is asked for without coral, ice and the like -- and a plan
    that agents build starts there by itself.
    """
    plan_id = await released_plan(client)
    assert await app.state.orchestrator.run_once() is True
    assert inference.calls[-1]["materials"] == "any"

    await client.post(f"/api/plans/{plan_id}/plots/hall/undo")
    switched = await client.patch(f"/api/plans/{plan_id}", json={"materials": "survival"})
    assert switched.status_code == 200, switched.text
    assert (await client.post(f"/api/plans/{plan_id}/plots/hall/retry")).status_code == 200
    assert await app.state.orchestrator.run_once() is True
    assert inference.calls[-1]["materials"] == "survival"


async def test_a_plan_that_agents_build_starts_at_survival(tmp_path, world, inference):
    agents = create_app(
        PlannerSettings(_env_file=None, data_dir=tmp_path / "agents", placement="agents"),
        world_client=world,
        inference_client=inference,
        run_orchestrator=False,
    )
    async with AsyncClient(transport=ASGITransport(app=agents), base_url="http://planner") as http:
        async with agents.router.lifespan_context(agents):
            created = (
                await http.post(
                    "/api/settlements",
                    json={"name": "Camp", "origin": [0, 0], "size": [64, 64], "source": "flat"},
                )
            ).json()
            assert created["plan"]["materials"] == "survival"
            assert (await http.get("/api/health")).json()["defaultMaterials"] == "survival"


async def test_the_apply_box_contains_the_dynamic_blend_margin(client, app, world):
    plan_id = await released_plan(client)
    plan = await plan_of(client, plan_id)
    origin = plan["plots"][0]["origin"]
    margin = plan["plots"][0]["effectiveBlendMargin"]

    assert margin == 1
    assert margin < plan["blendMargin"]

    await app.state.orchestrator.run_once()

    apply_box, draft_box, _ = world.captures[0]
    # The draft box is the building; the ring around it is what the voxel model
    # regenerates to join it to the ground it stands on.
    # X/Z still follow the placement origin. Vertically, local ``grade_y`` is
    # aligned to the selected terrain plane, leaving y=0 as a real foundation
    # layer instead of stacking it above the entrance.
    assert draft_box[0] == (
        origin[0],
        plan["plots"][0]["ground"] - plan["plots"][0]["gradeY"],
        origin[2],
    )
    # Deterministic terrain cleanup may need a wider/deeper envelope than the
    # visual seam, but it must contain at least that requested margin.
    assert all(apply_box[0][axis] <= draft_box[0][axis] - margin for axis in range(3))
    assert all(apply_box[1][axis] >= draft_box[1][axis] + margin for axis in range(3))


async def test_capture_geometry_is_forwarded_to_the_generator_untouched(client, app, inference):
    await released_plan(client)

    await app.state.orchestrator.run_once()

    target = inference.calls[0]["target"]
    # Deterministic preparation owns its complete edit envelope and therefore
    # requests an exact capture. The planner still forwards the geometry the
    # mod confirmed instead of deriving a second version of it.
    assert target.offset == (0, 0, 0)
    assert target.margins["west"] == 0
    assert target.context_size == target.size
    assert target.grade_y == 1
    assert inference.calls[0]["draft"] is True


async def test_foundation_fit_is_added_to_the_generation_prompt(client, app, inference):
    await released_plan(client)

    await app.state.orchestrator.run_once()

    prompt = inference.calls[0]["prompt"]
    assert prompt.startswith("a hall\n\nFoundation context:")
    assert "0 blocks above and 0 blocks below" in prompt
    assert "keep its main structure level" in prompt
    assert "solid main-floor/entrance layer is local y=1" in prompt


async def test_a_brief_at_the_planner_ceiling_still_fits_the_manifest(client, app, inference):
    """The regression: `/v1` accepted 1024 characters of `generation.prompt`.

    The planner appends ~750 characters of measured foundation context to a
    brief that its own API already allows to be 1024 long, so a settlement
    composed by the model had nearly every building refused with
    `invalid_manifest`. The two limits live in different repositories; this
    pins that the composed prompt fits the one the server actually enforces.
    """
    from building_inference.domain import GenerationSpec

    brief = "a hall " + "with a long and detailed brief " * 32
    assert len(brief) > 900
    created = (
        await client.post(
            "/api/settlements",
            json={"name": "Riverbend", "origin": [0, 0], "size": [96, 96], "source": "flat"},
        )
    ).json()
    plan_id = created["plan"]["id"]
    await client.post(
        f"/api/plans/{plan_id}/plots",
        json={"key": "hall", "prompt": brief, "size": [12, 8, 12]},
    )
    await client.post(f"/api/plans/{plan_id}/release")

    await app.state.orchestrator.run_once()

    prompt = inference.calls[0]["prompt"]
    assert prompt.startswith(brief)
    assert "Foundation context:" in prompt
    # Validated against the manifest model itself rather than a copied number,
    # so the two cannot drift apart without this failing.
    GenerationSpec(prompt=prompt)


def test_a_wet_site_tells_the_draft_stage_so_in_words():
    """The measurement was already there and the draft stage read past it.

    "the site is over water" sat inside a sentence about cut and fill, so the
    model designed a stone plinth and a cellar and put them in a lake. The fix
    is an instruction rather than another number, and it comes first.
    """
    from settlement_planner.placement import TerrainFit
    from settlement_planner.service.models import Plot
    from settlement_planner.service.orchestrator import _generation_prompt

    def brief_for(water: float) -> str:
        fit = TerrainFit(
            ground=62, lowest=62, relief=0, water_fraction=water, cut_volume=0,
            fill_volume=0, earthwork_per_block=0.0, max_cut_depth=0,
            max_fill_depth=0, deep_cut_fraction=0.0, deep_fill_fraction=0.0,
        )
        plot = Plot(
            id="p", plan_id="pl", key="hut", prompt="a fisherman's hut",
            size=(10, 8, 10), fit=fit,
        )
        return _generation_prompt(plot, deterministic=True)

    dry, shore, lake = brief_for(0.0), brief_for(0.3), brief_for(0.9)

    assert "OVER WATER" in lake
    assert "piles, stilts or a piered deck" in lake
    assert "jetty" in lake
    assert "waterline site" in shore and "OVER WATER" not in shore
    assert "water" not in dry.replace("waterlogged", "")
    # In front of the geometry, not buried in it: the brief comes first, the
    # instruction second, the cut/fill numbers after that.
    assert lake.index("OVER WATER") < lake.index("Foundation context")


def test_an_oversized_brief_is_trimmed_rather_than_losing_the_building():
    """Nothing can produce this today; it is the guard for when something does.

    The measured context is what the draft stage cannot work without, so the
    prose is what gets cut -- an `invalid_manifest` refusal would cost the
    whole building instead of its tail.
    """
    from settlement_planner.placement import TerrainFit
    from settlement_planner.service.models import Plot
    from settlement_planner.service.orchestrator import MAX_GENERATION_PROMPT, _generation_prompt

    fit = TerrainFit(
        ground=64, lowest=60, relief=6, water_fraction=0.0, cut_volume=421,
        fill_volume=1380, earthwork_per_block=12.34, max_cut_depth=5,
        max_fill_depth=7, deep_cut_fraction=0.1, deep_fill_fraction=0.2,
    )
    plot = Plot(
        id="p", plan_id="pl", key="hall", prompt="y" * 9000, size=(16, 12, 16), fit=fit
    )

    prompt = _generation_prompt(plot, deterministic=True)

    assert len(prompt) == MAX_GENERATION_PROMPT
    assert "..." in prompt
    assert prompt.endswith("model-generated seam structures.")


async def test_the_snapshot_is_stored_against_the_build(client, app, world):
    plan_id = await released_plan(client)

    await app.state.orchestrator.run_once()

    builds = (await client.get(f"/api/plans/{plan_id}/builds")).json()["builds"]
    assert len(builds) == 1
    assert builds[0]["stage"] == "applied"
    assert builds[0]["hasSnapshot"] is True
    # The mod hands the snapshot over and forgets it; this side keeping it is
    # the whole reason undo survives both processes restarting.
    store = app.state.store
    build = await store.build(builds[0]["id"])
    assert read_sponge_schematic(
        store.blobs.get(build.snapshot_key), 64 * 1_024 * 1_024
    ).palette == ("minecraft:air",)


class TerraformWorld(FakeWorld):
    """Exact flat-world captures for the deterministic integration path."""

    def __init__(self) -> None:
        super().__init__()
        self.capture_modes: list[str] = []
        self.terrain_calls: list[tuple] = []

    def terrain(self, origin, size, *, dimension=None) -> Terrain:
        self.terrain_calls.append((origin, size, dimension))
        return Terrain.flat(size, height=64, origin=origin)

    def capture(self, apply_box, *, draft_box=None, capture_mode="model", dimension=None):
        assert capture_mode == "exact"
        self.capture_modes.append(capture_mode)
        size = tuple(apply_box[1][axis] - apply_box[0][axis] + 1 for axis in range(3))
        blocks = np.full(size, "minecraft:air", dtype=object)
        ground = 64
        for ix in range(size[0]):
            for iz in range(size[2]):
                for world_y in range(apply_box[0][1], ground):
                    blocks[ix, world_y - apply_box[0][1], iz] = "minecraft:dirt"
                blocks[ix, ground - apply_box[0][1], iz] = "minecraft:grass_block[snowy=false]"
        payload = _schematic_from_blocks(blocks)
        self.captures.append((apply_box, draft_box, dimension))
        return Capture(
            schematic=payload,
            schematic_sha256="exact",
            apply_box=apply_box,
            capture_box=apply_box,
            target_offset=(0, 0, 0),
            target_size=size,
            context_size=size,
            context_margins={
                "west": 0, "east": 0, "down": 0, "up": 0, "north": 0, "south": 0
            },
            draft_offset=(
                None
                if draft_box is None
                else tuple(draft_box[0][axis] - apply_box[0][axis] for axis in range(3))
            ),
            draft_size=(
                None
                if draft_box is None
                else tuple(draft_box[1][axis] - draft_box[0][axis] + 1 for axis in range(3))
            ),
            capture_mode="exact",
        )


class DraftInference(FakeInference):
    def generate(self, **kwargs) -> GenerationOutcome:
        self.calls.append(kwargs)
        schematic = read_sponge_schematic(kwargs["context_schematic"], 64 * 1_024 * 1_024)
        palette = np.asarray(schematic.palette, dtype=object)
        flat = palette[np.asarray(schematic.block_data, dtype=np.int64)]
        blocks = np.ascontiguousarray(
            flat.reshape(schematic.height, schematic.length, schematic.width).transpose(2, 0, 1)
        )
        offset = kwargs["target"].draft_offset
        assert offset is not None
        blocks[offset[0], offset[1], offset[2]] = "minecraft:stone_bricks"
        draft = _schematic_from_blocks(blocks)
        return GenerationOutcome(
            job_id="draft-job",
            schematic=b"model-result-must-not-be-applied",
            draft=draft,
            model="draft-test",
            input_tokens=10,
            output_tokens=5,
        )


class BoundaryTreeWorld(TerraformWorld):
    """A complete-looking tree whose trunk exits an intentionally tiny capture.

    ``reach_into_box`` decides whether it is merely nearby or actually in the
    way: at 0 the trunk stops one block short of the building box, which is
    the halo case the terraformer now leaves standing rather than failing
    over; at 1 it runs on into the box, where it really does block the build.
    """

    reach_into_box = 0

    def __init__(self) -> None:
        super().__init__()
        self._draft_box = None

    def capture(self, apply_box, *, draft_box=None, capture_mode="model", dimension=None):
        captured = super().capture(
            apply_box,
            draft_box=draft_box,
            capture_mode=capture_mode,
            dimension=dimension,
        )
        # The pre-placement refresh asks for the same box without naming the
        # draft region. The tree is of course still standing in it.
        self._draft_box = draft_box or self._draft_box
        if self._draft_box is None:
            return captured
        draft_box = self._draft_box
        schematic = read_sponge_schematic(captured.schematic, 64 * 1_024 * 1_024)
        palette = np.asarray(schematic.palette, dtype=object)
        flat = palette[np.asarray(schematic.block_data, dtype=np.int64)]
        blocks = np.ascontiguousarray(
            flat.reshape(schematic.height, schematic.length, schematic.width).transpose(2, 0, 1)
        )
        z = draft_box[0][2]
        for x in range(apply_box[0][0], draft_box[0][0] + self.reach_into_box):
            blocks[
                x - apply_box[0][0],
                65 - apply_box[0][1],
                z - apply_box[0][2],
            ] = "minecraft:oak_log[axis=x]"
        blocks[
            draft_box[0][0] - 1 - apply_box[0][0],
            66 - apply_box[0][1],
            z - apply_box[0][2],
        ] = "minecraft:oak_leaves[persistent=false]"
        return replace(captured, schematic=_schematic_from_blocks(blocks))


async def test_deterministic_mode_uses_exact_capture_and_applies_one_composed_schematic(tmp_path):
    world = TerraformWorld()
    inference = DraftInference()
    terraform_app = create_app(
        PlannerSettings(
            _env_file=None,
            data_dir=tmp_path / "terraform-planner",
            terraform_canopy_clearance=8,
        ),
        world_client=world,
        inference_client=inference,
        run_orchestrator=False,
    )
    async with AsyncClient(
        transport=ASGITransport(app=terraform_app), base_url="http://planner"
    ) as http:
        async with terraform_app.router.lifespan_context(terraform_app):
            plan_id = await released_plan(http)
            assert await terraform_app.state.orchestrator.run_once() is True

            assert world.capture_modes == ["exact", "exact", "exact"]
            assert inference.calls[0]["seam_mode"] == "none"
            assert len(world.applies) == 1
            applied = world.applies[0][1]
            assert applied != b"model-result-must-not-be-applied"
            decoded = read_sponge_schematic(applied, 64 * 1_024 * 1_024)
            assert "minecraft:stone_bricks" in decoded.palette
            builds = (await http.get(f"/api/plans/{plan_id}/builds")).json()["builds"]
            assert builds[0]["stage"] == "applied"
            assert "terraform:" in builds[0]["detail"]


async def test_deterministic_mode_places_a_manual_basement_below_the_grade_plane(tmp_path):
    world = TerraformWorld()
    inference = DraftInference()
    terraform_app = create_app(
        PlannerSettings(
            _env_file=None,
            data_dir=tmp_path / "basement-planner",
            terraform_canopy_clearance=8,
        ),
        world_client=world,
        inference_client=inference,
        run_orchestrator=False,
    )
    async with AsyncClient(
        transport=ASGITransport(app=terraform_app), base_url="http://planner"
    ) as http:
        async with terraform_app.router.lifespan_context(terraform_app):
            created = (
                await http.post(
                    "/api/settlements",
                    json={
                        "name": "Cellar test",
                        "origin": [0, 0],
                        "size": [96, 96],
                        "source": "flat",
                    },
                )
            ).json()
            plan_id = created["plan"]["id"]
            added = await http.post(
                f"/api/plans/{plan_id}/plots",
                json={
                    "key": "cellar-house",
                    "prompt": "a house with a stone cellar",
                    "size": [12, 14, 12],
                    "grade_y": 5,
                },
            )
            assert added.status_code == 201, added.text
            assert (await http.post(f"/api/plans/{plan_id}/release")).status_code == 200

            assert await terraform_app.state.orchestrator.run_once() is True

            _, draft_box, _ = world.captures[0]
            assert draft_box[0][1] == 64 - 5
            assert inference.calls[0]["target"].grade_y == 5
            assert world.applies[0][0][0][1] <= draft_box[0][1]


class BlockingBoundaryTreeWorld(BoundaryTreeWorld):
    """The same unprovable tree, standing in the building box itself."""

    reach_into_box = 1


async def test_a_boundary_tree_beside_the_building_no_longer_fails_the_build(tmp_path):
    """An unprovable tree in the halo is scenery, not a lost build.

    A whole tree is selected for removal as soon as its canopy overhangs the
    cleanup area, so its trunk can stand far enough out that its far side
    leaves the exact capture -- and then it could not be proven complete and
    the entire build was refused. It is left standing instead; the rest of the
    site is still cleared, and only a tree inside the building box still
    stops the placement.
    """
    world = BoundaryTreeWorld()
    inference = DraftInference()
    tolerant_app = create_app(
        PlannerSettings(
            _env_file=None,
            data_dir=tmp_path / "tolerant-terraform-planner",
            terraform_canopy_clearance=8,
            terraform_tree_capture_halo=0,
        ),
        world_client=world,
        inference_client=inference,
        run_orchestrator=False,
    )
    async with AsyncClient(
        transport=ASGITransport(app=tolerant_app), base_url="http://planner"
    ) as http:
        async with tolerant_app.router.lifespan_context(tolerant_app):
            plan_id = await released_plan(http)
            assert await tolerant_app.state.orchestrator.run_once() is True

            assert len(inference.calls) == 1
            assert len(world.applies) == 1
            builds = (await http.get(f"/api/plans/{plan_id}/builds")).json()["builds"]
            assert builds[0]["stage"] == "applied"


async def test_deterministic_preflight_fails_before_inference_for_an_incomplete_tree(tmp_path):
    world = BlockingBoundaryTreeWorld()
    inference = DraftInference()
    terraform_app = create_app(
        PlannerSettings(
            _env_file=None,
            data_dir=tmp_path / "preflight-terraform-planner",
            terraform_canopy_clearance=8,
            # Deliberately reproduce the old undersized exact capture.
            terraform_tree_capture_halo=0,
        ),
        world_client=world,
        inference_client=inference,
        run_orchestrator=False,
    )
    async with AsyncClient(
        transport=ASGITransport(app=terraform_app), base_url="http://planner"
    ) as http:
        async with terraform_app.router.lifespan_context(terraform_app):
            plan_id = await released_plan(http)
            assert await terraform_app.state.orchestrator.run_once() is True

            assert inference.calls == []
            assert world.applies == []
            builds = (await http.get(f"/api/plans/{plan_id}/builds")).json()["builds"]
            assert builds[0]["stage"] == "failed"
            assert "tree capture halo" in builds[0]["detail"]


async def test_deterministic_build_extends_the_survey_at_a_settlement_edge(tmp_path):
    world = TerraformWorld()
    inference = DraftInference()
    terraform_app = create_app(
        PlannerSettings(
            _env_file=None,
            data_dir=tmp_path / "edge-terraform-planner",
            terraform_canopy_clearance=8,
        ),
        world_client=world,
        inference_client=inference,
        run_orchestrator=False,
    )
    async with AsyncClient(
        transport=ASGITransport(app=terraform_app), base_url="http://planner"
    ) as http:
        async with terraform_app.router.lifespan_context(terraform_app):
            created = (
                await http.post(
                    "/api/settlements",
                    json={
                        "name": "Edge town",
                        "origin": [0, 0],
                        "size": [96, 96],
                        "source": "flat",
                    },
                )
            ).json()
            plan_id = created["plan"]["id"]
            added = await http.post(
                f"/api/plans/{plan_id}/plots",
                json={"key": "edge-house", "prompt": "an edge house", "size": [12, 8, 12]},
            )
            assert added.status_code == 201, added.text
            moved = await http.post(
                f"/api/plans/{plan_id}/plots/edge-house/move", json={"centre": [6, 6]}
            )
            assert moved.status_code == 200, moved.text
            released = await http.post(f"/api/plans/{plan_id}/release")
            assert released.status_code == 200, released.text

            assert await terraform_app.state.orchestrator.run_once() is True

            plan = await plan_of(http, plan_id)
            assert plan["plots"][0]["status"] == "applied"
            assert len(world.terrain_calls) == 1
            origin, size, _dimension = world.terrain_calls[0]
            assert origin[0] < 0 and origin[1] < 0
            assert size == (42, 42)
            assert world.capture_modes == ["exact", "exact", "exact"]


async def test_a_wet_footprint_is_terraformed_and_never_seamed_by_the_model(tmp_path):
    """Water is not a reason to leave the deterministic placement path."""
    world = TerraformWorld()
    inference = DraftInference()
    wet_app = create_app(
        PlannerSettings(
            _env_file=None,
            data_dir=tmp_path / "wet-planner",
            terraform_canopy_clearance=8,
        ),
        world_client=world,
        inference_client=inference,
        run_orchestrator=False,
    )
    async with AsyncClient(
        transport=ASGITransport(app=wet_app), base_url="http://planner"
    ) as http:
        async with wet_app.router.lifespan_context(wet_app):
            plan_id = await released_plan(http)
            store = wet_app.state.orchestrator.store
            (plot,) = await store.plots(plan_id)
            assert plot.fit is not None
            await store.update_plot(replace(plot, fit=replace(plot.fit, water_fraction=0.9)))

            assert await wet_app.state.orchestrator.run_once() is True

            # TerraformWorld only answers exact captures, so reaching the
            # deterministic path at all is the routing assertion.
            assert world.capture_modes == ["exact", "exact", "exact"]
            assert inference.calls[0]["seam_mode"] == "none"
            builds = (await http.get(f"/api/plans/{plan_id}/builds")).json()["builds"]
            assert builds[0]["stage"] == "applied"
            assert "terraform:" in builds[0]["detail"]


def _schematic_from_blocks(blocks: np.ndarray) -> bytes:
    names = sorted({str(value) for value in np.unique(blocks)})
    ids = {name: index for index, name in enumerate(names)}
    flat = blocks.transpose(1, 2, 0).reshape(-1)
    return write_sponge_schematic(
        blocks.shape[0], blocks.shape[1], blocks.shape[2], 3465,
        names, [ids[str(value)] for value in flat],
    )


def _blocks_from_schematic(payload: bytes) -> np.ndarray:
    schematic = read_sponge_schematic(payload, 64 * 1_024 * 1_024)
    palette = np.asarray(schematic.palette, dtype=object)
    flat = palette[np.asarray(schematic.block_data, dtype=np.int64)]
    return np.ascontiguousarray(
        flat.reshape(schematic.height, schematic.length, schematic.width).transpose(2, 0, 1)
    )


def test_generated_rebase_preserves_newer_neighbours_outside_the_building_box():
    apply_box = ((10, 20, 30), (13, 22, 33))
    draft_box = ((11, 20, 31), (12, 22, 32))
    base = np.full((8, 7, 8), "minecraft:air", dtype=object)
    desired = np.full((4, 3, 4), "minecraft:air", dtype=object)
    current = np.full((4, 3, 4), "minecraft:air", dtype=object)
    desired[1:3, :, 1:3] = "minecraft:stone_bricks"
    desired[0, 0, 0] = "minecraft:dirt"  # generated seam/terraform change
    current[0, 0, 0] = "minecraft:gold_block"  # a newer neighbouring build
    current[3, 0, 0] = "minecraft:oak_planks"  # untouched generation context

    merged, preserved, overwritten = _rebase_generated_schematic(
        _schematic_from_blocks(base),
        (8, 18, 28),
        _schematic_from_blocks(desired),
        _schematic_from_blocks(current),
        apply_box,
        draft_box,
    )

    blocks = _blocks_from_schematic(merged)
    assert preserved == 1
    assert overwritten == 0
    assert np.all(blocks[1:3, :, 1:3] == "minecraft:stone_bricks")
    assert blocks[0, 0, 0] == "minecraft:gold_block"
    assert blocks[3, 0, 0] == "minecraft:oak_planks"


def test_generated_rebase_warnably_overwrites_a_change_inside_the_building_box():
    apply_box = ((0, 0, 0), (2, 2, 2))
    draft_box = ((1, 0, 1), (1, 2, 1))
    base = np.full((3, 3, 3), "minecraft:air", dtype=object)
    desired = base.copy()
    current = base.copy()
    desired[1, 1, 1] = "minecraft:stone_bricks"
    current[1, 1, 1] = "minecraft:gold_block"

    merged, preserved, overwritten = _rebase_generated_schematic(
        _schematic_from_blocks(base),
        (0, 0, 0),
        _schematic_from_blocks(desired),
        _schematic_from_blocks(current),
        apply_box,
        draft_box,
    )

    assert preserved == 0
    assert overwritten == 1
    assert _blocks_from_schematic(merged)[1, 1, 1] == "minecraft:stone_bricks"


def test_selective_undo_restores_its_own_cells_and_preserves_newer_ones():
    box = ((0, 0, 0), (2, 0, 0))
    before = np.array([[['minecraft:grass_block']], [['minecraft:air']], [['minecraft:dirt']]], dtype=object)
    after = np.array([[['minecraft:stone']], [['minecraft:oak_planks']], [['minecraft:dirt']]], dtype=object)
    current = after.copy()
    current[1, 0, 0] = "minecraft:gold_block"

    build = Build(
        id="build", plot_id="plot", plan_id="plan",
        stage=BuildStage.APPLIED, apply_box=box,
    )
    merged, preserved = _merge_history_transition(
        [(build, _schematic_from_blocks(before), _schematic_from_blocks(after))],
        _schematic_from_blocks(current),
        box,
        target_id=build.id,
        reverse=True,
    )

    blocks = _blocks_from_schematic(merged)
    assert blocks[0, 0, 0] == "minecraft:grass_block"
    assert blocks[1, 0, 0] == "minecraft:gold_block"
    assert blocks[2, 0, 0] == "minecraft:dirt"
    assert preserved == 1


def test_selective_redo_does_not_overwrite_a_newer_structure():
    box = ((0, 0, 0), (1, 0, 0))
    before = np.array([[['minecraft:air']], [['minecraft:air']]], dtype=object)
    after = np.array([[['minecraft:stone']], [['minecraft:oak_planks']]], dtype=object)
    current = before.copy()
    current[1, 0, 0] = "minecraft:gold_block"

    build = Build(
        id="build", plot_id="plot", plan_id="plan",
        stage=BuildStage.UNDONE, apply_box=box,
    )
    merged, preserved = _merge_history_transition(
        [(build, _schematic_from_blocks(before), _schematic_from_blocks(after))],
        _schematic_from_blocks(current),
        box,
        target_id=build.id,
        reverse=False,
    )

    blocks = _blocks_from_schematic(merged)
    assert blocks[0, 0, 0] == "minecraft:stone"
    assert blocks[1, 0, 0] == "minecraft:gold_block"
    assert preserved == 1


def test_history_undo_does_not_resurrect_an_older_undone_build():
    """Undo A, then undo overlapping B: the cell returns to ground, not A."""
    box = ((0, 0, 0), (0, 0, 0))
    air = _schematic_from_blocks(np.array([[['minecraft:air']]], dtype=object))
    stone = _schematic_from_blocks(np.array([[['minecraft:stone']]], dtype=object))
    gold = _schematic_from_blocks(np.array([[['minecraft:gold_block']]], dtype=object))
    older = Build(
        id="older", plot_id="plot-a", plan_id="plan",
        stage=BuildStage.UNDONE, apply_box=box,
    )
    newer = Build(
        id="newer", plot_id="plot-b", plan_id="plan",
        stage=BuildStage.APPLIED, apply_box=box,
    )

    merged, preserved = _merge_history_transition(
        [(older, air, stone), (newer, stone, gold)],
        gold,
        box,
        target_id=newer.id,
        reverse=True,
    )

    assert _blocks_from_schematic(merged)[0, 0, 0] == "minecraft:air"
    assert preserved == 0


def test_history_redo_stays_below_a_newer_active_build():
    """Redo A under overlapping B now; removing B later reveals A again."""
    box = ((0, 0, 0), (0, 0, 0))
    air = _schematic_from_blocks(np.array([[['minecraft:air']]], dtype=object))
    stone = _schematic_from_blocks(np.array([[['minecraft:stone']]], dtype=object))
    gold = _schematic_from_blocks(np.array([[['minecraft:gold_block']]], dtype=object))
    older = Build(
        id="older", plot_id="plot-a", plan_id="plan",
        stage=BuildStage.UNDONE, apply_box=box,
    )
    newer = Build(
        id="newer", plot_id="plot-b", plan_id="plan",
        stage=BuildStage.APPLIED, apply_box=box,
    )
    history = [(older, air, stone), (newer, stone, gold)]

    redone, preserved = _merge_history_transition(
        history,
        gold,
        box,
        target_id=older.id,
        reverse=False,
    )
    assert _blocks_from_schematic(redone)[0, 0, 0] == "minecraft:gold_block"
    assert preserved == 0

    older.stage = BuildStage.APPLIED
    revealed, preserved = _merge_history_transition(
        history,
        redone,
        box,
        target_id=newer.id,
        reverse=True,
    )
    assert _blocks_from_schematic(revealed)[0, 0, 0] == "minecraft:stone"
    assert preserved == 0


async def test_tokens_are_recorded_per_build_and_summed_per_plan(client, app, inference):
    plan_id = await released_plan(client, keys=("hall", "inn"))

    await app.state.orchestrator.run_once()
    await app.state.orchestrator.run_once()

    plan = await plan_of(client, plan_id)
    assert plan["tokensUsed"] == {
        "input": 2000,
        "output": 1000,
        "total": 3000,
        "cacheRead": 0,
        "cacheWrite": 0,
        "promptTokens": 2000,
        "cacheHitRate": 0.0,
    }
    builds = (await client.get(f"/api/plans/{plan_id}/builds")).json()["builds"]
    assert all(build["tokens"]["total"] == 1500 for build in builds)
    assert all(build["model"] == "test-model" for build in builds)


async def test_the_worker_reports_nothing_to_do_on_an_empty_queue(client, app):
    await released_plan(client)
    await app.state.orchestrator.run_once()

    assert await app.state.orchestrator.run_once() is False


# ------------------------------------------------------------------- budget


async def test_a_plan_stops_once_its_recorded_spend_reaches_the_budget(client, app, inference):
    # Buildings cost 1500 each; the budget is 1000, so exactly one runs.
    plan_id = await released_plan(client, keys=("hall", "inn"), budget=1000)

    assert await app.state.orchestrator.run_once() is True
    assert await app.state.orchestrator.run_once() is False

    plan = await plan_of(client, plan_id)
    assert sorted(plot["status"] for plot in plan["plots"]) == ["applied", "queued"]
    assert len(inference.calls) == 1
    # It overshot the ceiling by one building, and that is inherent: a
    # generation's cost is only known once it has been paid for. What the
    # budget guarantees is that the overshoot is bounded and visible.
    assert plan["tokensUsed"]["total"] == 1500
    assert app.state.orchestrator.block_reason.startswith("token budget reached")


async def test_raising_the_budget_resumes_the_same_plan(client, app, inference):
    plan_id = await released_plan(client, keys=("hall", "inn"), budget=1000)
    await app.state.orchestrator.run_once()
    await app.state.orchestrator.run_once()

    await client.patch(f"/api/plans/{plan_id}", json={"token_budget": 99_000})
    assert await app.state.orchestrator.run_once() is True

    plan = await plan_of(client, plan_id)
    assert {plot["status"] for plot in plan["plots"]} == {"applied"}
    assert len(inference.calls) == 2


async def test_a_budget_exhausted_event_names_what_is_waiting(client, app):
    await released_plan(client, keys=("hall", "inn"), budget=1000)
    await app.state.orchestrator.run_once()
    await app.state.orchestrator.run_once()

    events = {event.type: event.data for event in app.state.bus._history}
    assert "plan.budget_exhausted" in events
    assert events["plan.budget_exhausted"]["budget"] == 1000
    assert events["plan.budget_exhausted"]["spent"] == 1500
    assert events["plan.budget_exhausted"]["waiting"]


async def test_a_plan_without_a_budget_is_never_blocked_by_one(client, app, inference):
    plan_id = await released_plan(client, keys=("hall", "inn"))

    assert await app.state.orchestrator.run_once() is True
    assert await app.state.orchestrator.run_once() is True

    assert app.state.orchestrator.block_reason is None
    assert (await plan_of(client, plan_id))["tokensUsed"]["total"] == 3000


async def test_the_owners_budget_is_asked_before_a_build_and_told_after_its_draft(client, app, inference):
    # Round w9: one budget over the agents and the pipeline, kept by the agent's
    # control service. Told every draft by building; spent, it keeps plots queued.
    import json

    import httpx

    from settlement_planner.service.owner_budget import OwnerBudget

    seen: list[tuple[str, dict | None]] = []
    state = {"allowed": True}

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content) if request.content else None
        seen.append((request.url.path, body))
        if request.url.path == "/control/budget/allow":
            return httpx.Response(200, json={"allowed": state["allowed"], "reason": None if state["allowed"] else "the owner's budget is spent: 1,500 of 1,000 tokens"})
        return httpx.Response(200, json={"recorded": True})

    app.state.orchestrator.owner_budget = OwnerBudget("http://control.test", transport=httpx.MockTransport(handler))
    plan_id = await released_plan(client, keys=("hall", "inn"))

    assert await app.state.orchestrator.run_once() is True
    told = [body for path, body in seen if path == "/control/usage"]
    assert len(told) == 1
    assert told[0]["model"] == "test-model"
    assert told[0]["inputTokens"] == 1000 and told[0]["outputTokens"] == 500
    assert told[0]["source"]["kind"] == "drafter"
    assert told[0]["source"]["building"].startswith(f"{plan_id}/")

    state["allowed"] = False
    app.state.orchestrator.owner_budget._answer = None
    assert await app.state.orchestrator.run_once() is False
    assert app.state.orchestrator.block_reason.startswith("the owner's budget is spent")
    assert len(inference.calls) == 1
    plan = await plan_of(client, plan_id)
    assert sorted(plot["status"] for plot in plan["plots"]) == ["applied", "queued"]
    events = {event.type: event.data for event in app.state.bus._history}
    assert events["plan.budget_exhausted"]["owner"].startswith("the owner's budget is spent")

    # Reset in the dashboard: the next look builds the rest.
    state["allowed"] = True
    app.state.orchestrator.owner_budget._answer = None
    assert await app.state.orchestrator.run_once() is True
    assert {plot["status"] for plot in (await plan_of(client, plan_id))["plots"]} == {"applied"}


async def test_an_owners_budget_that_does_not_answer_lets_the_planner_build(client, app, inference):
    import httpx

    from settlement_planner.service.owner_budget import OwnerBudget

    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    app.state.orchestrator.owner_budget = OwnerBudget("http://control.test", transport=httpx.MockTransport(handler))
    await released_plan(client, keys=("hall",))
    assert await app.state.orchestrator.run_once() is True
    assert len(inference.calls) == 1


# ---------------------------------------------------------------- the world


async def test_a_disarmed_world_leaves_the_plot_queued_rather_than_failed(client, app, world):
    world.fail_apply_with = WorldNotArmed("placement is disarmed")
    plan_id = await released_plan(client)

    assert await app.state.orchestrator.run_once() is False

    plan = await plan_of(client, plan_id)
    # Nothing is wrong with this plot; someone has to run a command in game.
    # Failing it would make a person retry a hundred buildings by hand.
    assert plan["plots"][0]["status"] == "queued"
    builds = (await client.get(f"/api/plans/{plan_id}/builds")).json()["builds"]
    assert builds[0]["stage"] == "failed"
    assert "disarmed" in builds[0]["detail"]


async def test_a_read_only_server_also_leaves_the_plot_queued(client, app, world):
    world.fail_apply_with = WorldPlacementDisabled("placement is disabled")
    plan_id = await released_plan(client)

    assert await app.state.orchestrator.run_once() is False

    assert (await plan_of(client, plan_id))["plots"][0]["status"] == "queued"


async def test_a_mod_that_is_not_running_pauses_instead_of_failing_the_town(client, app, world):
    world.fail_apply_with = WorldUnreachable("world API /world/apply is not answering")
    plan_id = await released_plan(client, keys=("hall", "inn"))

    assert await app.state.orchestrator.run_once() is False
    assert await app.state.orchestrator.run_once() is False

    plan = await plan_of(client, plan_id)
    # Minecraft restarting must not march through a hundred buildings marking
    # every one broken and leave a queue to sort out by hand.
    assert {plot["status"] for plot in plan["plots"]} == {"queued"}
    assert "not answering" in app.state.orchestrator.block_reason


async def test_the_arming_endpoint_explains_a_stalled_plan(client, world):
    world.armed = False

    payload = (await client.get("/api/world/arming")).json()

    assert payload["armed"] is False
    assert "arm command" in payload["blockedReason"]

    # Nothing is blocking a ready world, and "no reason" is a null rather than
    # a response the model refuses to serialize.
    world.armed = True

    ready = await client.get("/api/world/arming")

    assert ready.status_code == 200
    assert ready.json()["blockedReason"] is None


# ------------------------------------------------------------ failure paths


async def test_a_failed_generation_fails_only_its_own_plot(client, app, inference):
    plan_id = await released_plan(client, keys=("hall", "inn"))
    inference.fail_with = RuntimeError("model exploded")

    await app.state.orchestrator.run_once()
    inference.fail_with = None
    await app.state.orchestrator.run_once()

    plan = await plan_of(client, plan_id)
    statuses = sorted(plot["status"] for plot in plan["plots"])
    # One bad building must not stop the town.
    assert statuses == ["applied", "failed"]


async def test_a_failed_plot_can_be_retried(client, app, inference):
    plan_id = await released_plan(client)
    inference.fail_with = RuntimeError("model exploded")
    await app.state.orchestrator.run_once()
    assert (await plan_of(client, plan_id))["plots"][0]["status"] == "failed"

    inference.fail_with = None
    retry = await client.post(f"/api/plans/{plan_id}/plots/hall/retry")
    assert retry.status_code == 200, retry.text
    await app.state.orchestrator.run_once()

    assert (await plan_of(client, plan_id))["plots"][0]["status"] == "applied"
    # Both attempts are on the record, so the failure is not erased by the fix.
    builds = (await client.get(f"/api/plans/{plan_id}/builds")).json()["builds"]
    assert sorted(build["stage"] for build in builds) == ["applied", "failed"]


async def test_a_queued_plot_can_be_cancelled_immediately(client, app, inference):
    plan_id = await released_plan(client)

    response = await client.post(f"/api/plans/{plan_id}/plots/hall/cancel")

    assert response.status_code == 200, response.text
    assert response.json()["stopped"] == "immediately"
    assert (await plan_of(client, plan_id))["plots"][0]["status"] == "planned"
    # And the worker no longer has anything to do.
    assert await app.state.orchestrator.run_once() is False
    assert inference.calls == []


# --------------------------------------------------------------------- undo


async def test_undo_applies_the_stored_transition_in_the_original_box(client, app, world):
    plan_id = await released_plan(client)
    await app.state.orchestrator.run_once()

    response = await client.post(f"/api/plans/{plan_id}/plots/hall/undo")

    assert response.status_code == 200, response.text
    assert response.json()["restoredBlocks"] == 512
    assert (await plan_of(client, plan_id))["plots"][0]["status"] == "undone"
    assert world.undos == [], "selective undo uses a fresh capture plus atomic apply"
    box, _, _, _ = world.applies[1]
    assert box == world.applies[0][0], "undo writes back into the box it was applied to"


async def test_undo_works_after_both_processes_restarted(client, app, world, tmp_path, inference):
    settings = app.state.settings
    plan_id = await released_plan(client)
    await app.state.orchestrator.run_once()

    # A second service over the same data directory, as if the machine had
    # rebooted. Nothing is held in memory that undo needs.
    restarted = create_app(
        settings, world_client=world, inference_client=inference, run_orchestrator=False
    )
    async with AsyncClient(
        transport=ASGITransport(app=restarted), base_url="http://planner"
    ) as http:
        async with restarted.router.lifespan_context(restarted):
            response = await http.post(f"/api/plans/{plan_id}/plots/hall/undo")

    assert response.status_code == 200, response.text
    assert response.json()["restoredBlocks"] == 512


async def test_an_undone_plot_can_be_built_again(client, app):
    plan_id = await released_plan(client)
    await app.state.orchestrator.run_once()
    await client.post(f"/api/plans/{plan_id}/plots/hall/undo")

    await client.post(f"/api/plans/{plan_id}/plots/hall/retry")
    assert await app.state.orchestrator.run_once() is True

    assert (await plan_of(client, plan_id))["plots"][0]["status"] == "applied"


async def test_undoing_something_that_was_never_built_is_refused(client):
    plan_id = await released_plan(client)

    response = await client.post(f"/api/plans/{plan_id}/plots/hall/undo")

    assert response.status_code == 409
    assert "not applied" in response.text


# ------------------------------------------------------------ parallel builds


async def test_a_road_is_not_claimed_while_a_building_of_its_plan_is_still_drafted_in_admin_mode(
    client, app, world
):
    """Roads after the buildings in admin mode too (w8).

    A free worker paved both roads of a three-building plan in seconds while
    the buildings were still drafted, and every terraform then refused the
    road's cobblestone in its site: the plan's order (roads last) only holds
    if a road waits for the buildings, not merely comes later in the list.
    """
    created = (
        await client.post(
            "/api/settlements",
            json={"name": "Roadsend", "origin": [0, 0], "size": [96, 96], "source": "flat"},
        )
    ).json()
    plan_id = created["plan"]["id"]
    for key, x in (("west", 24), ("east", 64)):
        response = await client.post(
            f"/api/plans/{plan_id}/plots",
            json={"key": key, "prompt": "a hut", "size": [8, 6, 8], "anchor": [x, 48]},
        )
        assert response.status_code == 201, response.text
    laid = await client.post(f"/api/plans/{plan_id}/roads")
    assert laid.status_code == 200, laid.text
    assert any(plot["kind"] == "road" for plot in laid.json()["plan"]["plots"])
    released = await client.post(f"/api/plans/{plan_id}/release")
    assert released.status_code == 200, released.text

    orchestrator = app.state.orchestrator
    assert not orchestrator.agents
    first = await orchestrator._claim()
    second = await orchestrator._claim()
    assert [first[2].key, second[2].key] == ["west", "east"]
    assert await orchestrator._claim() is None, "the road waits, holding no worker"
    orchestrator._release(first[2])
    orchestrator._release(second[2])
    # Both placed: the road is claimed and paved onto the ground they left.
    assert await orchestrator.run_once() is True
    assert await orchestrator.run_once() is True
    road = await orchestrator._claim()
    assert road is not None and road[2].kind == "road"
    orchestrator._release(road[2])
    while await orchestrator.run_once():
        pass
    plan = await plan_of(client, plan_id)
    assert {plot["status"] for plot in plan["plots"]} == {"applied"}, [
        (plot["key"], plot["status"], plot["statusDetail"]) for plot in plan["plots"]
    ]


class SlowWorld(TerraformWorld):
    """Records how many world calls are inside the mod at the same moment.

    The mod is one world on one logical server thread. If two builds were ever
    inside it together the peak here would be two, which is the entire claim
    the world lock makes.
    """

    def __init__(self) -> None:
        super().__init__()
        self.inside = 0
        self.peak_inside = 0

    def _enter(self) -> None:
        self.inside += 1
        self.peak_inside = max(self.peak_inside, self.inside)
        time.sleep(0.02)
        self.inside -= 1

    def capture(self, apply_box, *, draft_box=None, capture_mode="model", dimension=None):
        self._enter()
        return super().capture(
            apply_box,
            draft_box=draft_box,
            capture_mode=capture_mode,
            dimension=dimension,
        )

    def apply(self, apply_box, schematic, *, keeps=None, placement_id=None, dimension=None):
        self._enter()
        return super().apply(
            apply_box, schematic, keeps=keeps, placement_id=placement_id, dimension=dimension
        )


class SlowInference(FakeInference):
    """The part that is meant to overlap, counting whether it actually does."""

    def __init__(self) -> None:
        super().__init__()
        self.inside = 0
        self.peak_inside = 0

    def generate(self, **kwargs):
        self.inside += 1
        self.peak_inside = max(self.peak_inside, self.inside)
        # Long enough that serialized world capture plus terrain preparation
        # cannot hide the intended provider overlap on a slower CI host.
        time.sleep(0.4)
        self.inside -= 1
        return super().generate(**kwargs)


class CapacityInference(SlowInference):
    """Advertises the same hard active-job limit as the real service."""

    def __init__(self, limit: int) -> None:
        super().__init__()
        self.limit = limit
        self._inside_lock = threading.Lock()

    def capabilities(self):
        return {"limits": {"max_concurrent_jobs_per_key": self.limit}}

    def generate(self, **kwargs):
        # If the planner's gate is missing, this fake fails exactly as `/v1`
        # does instead of merely recording an excessive peak.
        with self._inside_lock:
            self.inside += 1
            self.peak_inside = max(self.peak_inside, self.inside)
            over_limit = self.inside > self.limit
        if over_limit:
            with self._inside_lock:
                self.inside -= 1
            raise InferenceError(
                f"At most {self.limit} generation jobs may run concurrently.",
                code="quota_exceeded",
                retryable=True,
            )
        time.sleep(0.4)
        with self._inside_lock:
            self.inside -= 1
        return FakeInference.generate(self, **kwargs)


class BusyOnceInference(FakeInference):
    """Another API-key user occupies the service for one submission."""

    def __init__(self) -> None:
        super().__init__()
        self.busy = True

    def capabilities(self):
        return {"limits": {"max_concurrent_jobs_per_key": 2}}

    def generate(self, **kwargs):
        if self.busy:
            self.busy = False
            raise InferenceError(
                "At most 2 generation jobs may run concurrently.",
                code="quota_exceeded",
                retryable=True,
            )
        return super().generate(**kwargs)


@pytest.fixture
def parallel_app(tmp_path):
    app = create_app(
        PlannerSettings(
            _env_file=None,
            data_dir=tmp_path / "planner",
        ),
        world_client=SlowWorld(),
        inference_client=SlowInference(),
        run_orchestrator=False,
    )
    return app


@pytest.fixture
async def parallel_client(parallel_app):
    async with AsyncClient(
        transport=ASGITransport(app=parallel_app), base_url="http://planner"
    ) as http:
        async with parallel_app.router.lifespan_context(parallel_app):
            yield http


async def test_builds_overlap_at_the_generator_and_nowhere_else(parallel_client, parallel_app):
    """The whole bargain of parallel building, in one measurement."""
    await released_plan(parallel_client, keys=tuple(f"house-{index}" for index in range(6)))
    orchestrator = parallel_app.state.orchestrator

    await asyncio.gather(*(orchestrator.run_once() for _ in range(6)))

    # The generator is where a settlement spends its wall clock, so that is
    # what runs wide.
    assert orchestrator.inference.peak_inside > 1, "builds did not overlap at the generator"
    assert orchestrator.inference.peak_inside <= 6
    # The mod is one world on one server thread, and stays that way.
    assert orchestrator.world.peak_inside == 1, "two builds were inside the mod at once"


async def test_generator_parallelism_is_capped_to_its_advertised_quota(tmp_path):
    inference = CapacityInference(limit=2)
    app = create_app(
        PlannerSettings(
            _env_file=None,
            data_dir=tmp_path / "planner",
            max_parallel_builds=4,
        ),
        world_client=SlowWorld(),
        inference_client=inference,
        run_orchestrator=False,
    )
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            plan_id = await released_plan(http, keys=tuple(f"house-{i}" for i in range(4)))
            await asyncio.gather(*(app.state.orchestrator.run_once() for _ in range(4)))
            plots = await app.state.store.plots(plan_id)

    assert inference.peak_inside == 2
    assert app.state.orchestrator.inference_parallelism == 2
    assert {plot.status for plot in plots} == {PlotStatus.APPLIED}


async def test_external_quota_pressure_requeues_instead_of_failing(tmp_path):
    inference = BusyOnceInference()
    app = create_app(
        PlannerSettings(_env_file=None, data_dir=tmp_path / "planner"),
        world_client=FakeWorld(),
        inference_client=inference,
        run_orchestrator=False,
    )
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            plan_id = await released_plan(http)
            assert await app.state.orchestrator.run_once() is False
            waiting = (await app.state.store.plots(plan_id))[0]
            assert waiting.status is PlotStatus.QUEUED
            assert "At most 2" in waiting.status_detail

            assert await app.state.orchestrator.run_once() is True
            applied = (await app.state.store.plots(plan_id))[0]

    assert applied.status is PlotStatus.APPLIED


async def test_no_plot_is_claimed_by_two_workers(parallel_client, parallel_app):
    plan_id = await released_plan(
        parallel_client, keys=tuple(f"house-{index}" for index in range(4))
    )
    orchestrator = parallel_app.state.orchestrator

    # More workers than plots, so a missing claim lock shows up as a building
    # built twice rather than as a rare race.
    await asyncio.gather(*(orchestrator.run_once() for _ in range(8)))

    store = parallel_app.state.store
    plots = await store.plots(plan_id)
    assert {plot.status for plot in plots} == {PlotStatus.APPLIED}
    for plot in plots:
        builds = await store.builds_for_plot(plot.id)
        assert len(builds) == 1, f"{plot.key} was built {len(builds)} times"
    assert orchestrator.running_plot_ids == set()


async def test_a_budget_bounds_the_overshoot_by_the_worker_count(parallel_client, parallel_app):
    """N at once multiplies the inherent one-building overshoot by N.

    A generation's cost is only known once it has been paid for, so the ceiling
    can never be exact. What it can be is bounded, and stated.
    """
    plan_id = await released_plan(
        parallel_client, keys=tuple(f"house-{index}" for index in range(6)), budget=1
    )
    orchestrator = parallel_app.state.orchestrator

    await asyncio.gather(*(orchestrator.run_once() for _ in range(6)))

    store = parallel_app.state.store
    plots = await store.plots(plan_id)
    built = [plot for plot in plots if plot.status is PlotStatus.APPLIED]
    assert 1 <= len(built) <= orchestrator.max_parallel_builds
    # The rest stayed queued rather than failing: a budget is a decision about
    # money, not a defect in a plot.
    assert all(
        plot.status is PlotStatus.QUEUED for plot in plots if plot.status is not PlotStatus.APPLIED
    )


async def test_the_default_runs_six_drafts_at_a_time(tmp_path):
    assert PlannerSettings(_env_file=None, data_dir=tmp_path).max_parallel_builds == 6


class WarmupWitnessInference(SlowInference):
    """Records how many generations overlapped, in submission order."""

    def __init__(self) -> None:
        super().__init__()
        self._lock = threading.Lock()
        self.overlap_per_call: list[int] = []

    def generate(self, **kwargs):
        with self._lock:
            self.inside += 1
            self.overlap_per_call.append(self.inside)
            self.peak_inside = max(self.peak_inside, self.inside)
        time.sleep(0.3)
        with self._lock:
            self.inside -= 1
        return FakeInference.generate(self, **kwargs)


async def test_the_first_generation_runs_alone_and_the_rest_fan_out(tmp_path):
    """A cold prompt cache must be written once, not by every parallel call.

    A cache entry only becomes readable once the request writing it starts
    responding, so N cold calls all pay the write premium and read nothing --
    the most expensive way to start a settlement.
    """
    inference = WarmupWitnessInference()
    app = create_app(
        PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", max_parallel_builds=4),
        world_client=SlowWorld(),
        inference_client=inference,
        run_orchestrator=False,
    )
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://planner"
    ) as client:
        async with app.router.lifespan_context(app):
            await released_plan(client, keys=tuple(f"house-{index}" for index in range(4)))
            orchestrator = app.state.orchestrator

            await asyncio.gather(*(orchestrator.run_once() for _ in range(4)))

    assert inference.overlap_per_call, "no generation ran"
    assert inference.overlap_per_call[0] == 1, "the warmup generation did not run alone"
    # And the point of the warmup is that everything after it still overlaps.
    assert max(inference.overlap_per_call) > 1, "the pool never fanned out"
    assert orchestrator._cache_warm.is_set()


async def test_the_warmup_gate_opens_even_when_the_first_generation_fails(tmp_path):
    """Otherwise one bad plot serialises the whole settlement behind it."""
    inference = FakeInference()
    inference.fail_with = InferenceError("the model fell over", code="backend_error")
    app = create_app(
        PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", max_parallel_builds=2),
        world_client=SlowWorld(),
        inference_client=inference,
        run_orchestrator=False,
    )
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://planner"
    ) as client:
        async with app.router.lifespan_context(app):
            await released_plan(client, keys=("hall",))
            orchestrator = app.state.orchestrator
            await orchestrator.run_once()

    assert orchestrator._cache_warm.is_set()


async def test_a_warm_cache_reaches_the_plan_and_its_builds(client, app, inference):
    """The hit rate is the only signal that the shared prefix is still shared."""
    inference.cache_read_tokens = 9_000
    inference.cache_write_tokens = 500
    plan_id = await released_plan(client, keys=("hall",))

    await app.state.orchestrator.run_once()

    plan = await plan_of(client, plan_id)
    tokens = plan["tokensUsed"]
    assert tokens["cacheRead"] == 9_000 and tokens["cacheWrite"] == 500
    # input_tokens is the uncached remainder, so the prompt was 10,500 tokens
    # of which 9,000 came back from the cache.
    assert tokens["promptTokens"] == 10_500
    assert tokens["cacheHitRate"] == pytest.approx(9_000 / 10_500)
    # The budget still counts only what was billed at the full rate.
    assert tokens["total"] == 1500

    builds = (await client.get(f"/api/plans/{plan_id}/builds")).json()["builds"]
    assert builds[0]["tokens"]["cacheRead"] == 9_000
    assert builds[0]["tokens"]["promptTokens"] == 10_500
