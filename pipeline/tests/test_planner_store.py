"""Persistence: the layer undo depends on surviving a restart."""
from __future__ import annotations

import pytest

from settlement_planner.placement import TerrainFit
from settlement_planner.program import AUTO, EntranceIntent
from settlement_planner.service.models import (
    Build,
    BuildStage,
    Plan,
    PlanStatus,
    Plot,
    PlotStatus,
    ResolvedEntrance,
    RoadPoint,
    Region,
    Settlement,
)
from settlement_planner.service.store import BlobStore, PlannerStore, new_id
from settlement_planner.service.terrain_io import decode_terrain, encode_terrain
from settlement_planner.site import Terrain


@pytest.fixture
async def store(tmp_path):
    opened = await PlannerStore(tmp_path / "planner.sqlite3", BlobStore(tmp_path / "blobs")).open()
    try:
        yield opened
    finally:
        await opened.close()


async def seeded(store) -> tuple[Settlement, Plan]:
    settlement = await store.create_settlement(
        Settlement(
            id=new_id("stl"),
            name="Riverbend",
            dimension="minecraft:overworld",
            region=Region(origin=(0, 0), size=(64, 64)),
        )
    )
    plan = await store.create_plan(
        Plan(id=new_id("plan"), settlement_id=settlement.id, revision=1)
    )
    return settlement, plan


async def test_a_plot_survives_the_round_trip_with_every_field(store):
    _, plan = await seeded(store)
    plot = Plot(
        id=new_id("plot"),
        plan_id=plan.id,
        key="market",
        prompt="a cobbled market square",
        size=(14, 6, 14),
        labels=("market", "civic"),
        anchor=(30, 40),
        clearance=4,
        priority=10,
        flatness_pull=1.5,
        water_pull=30.0,
        max_relief=6,
        pinned=True,
        origin=(23, 65, 33),
        ground=64,
        fit=TerrainFit(
            ground=64,
            lowest=61,
            relief=5,
            water_fraction=0.125,
            cut_volume=28,
            fill_volume=12,
            earthwork_per_block=0.5,
            max_cut_depth=2,
            max_fill_depth=3,
            deep_cut_fraction=0.01,
            deep_fill_fraction=0.02,
        ),
        status=PlotStatus.PLANNED,
        rejection="",
        source_plot_id="plot_earlier",
    )

    await store.replace_plots(plan.id, [plot])
    (loaded,) = await store.plots(plan.id)

    assert loaded == plot


async def test_plot_order_is_the_plans_order_not_the_solvers(store):
    _, plan = await seeded(store)
    keys = ["shed", "market", "hall", "inn"]
    await store.replace_plots(
        plan.id,
        [
            Plot(id=new_id("plot"), plan_id=plan.id, key=key, prompt=key, size=(8, 6, 8))
            for key in keys
        ],
    )

    assert [plot.key for plot in await store.plots(plan.id)] == keys


async def test_replacing_the_plot_list_is_all_or_nothing(store):
    _, plan = await seeded(store)
    await store.replace_plots(
        plan.id,
        [Plot(id=new_id("plot"), plan_id=plan.id, key="a", prompt="a", size=(4, 4, 4))],
    )

    await store.replace_plots(
        plan.id,
        [Plot(id=new_id("plot"), plan_id=plan.id, key="b", prompt="b", size=(4, 4, 4))],
    )

    # A solve rewrites many plots at once, and a half-written solve is a layout
    # with overlaps in it.
    assert [plot.key for plot in await store.plots(plan.id)] == ["b"]


async def test_revisions_are_numbered_per_settlement(store):
    settlement, _ = await seeded(store)

    assert await store.next_revision(settlement.id) == 2
    await store.create_plan(
        Plan(id=new_id("plan"), settlement_id=settlement.id, revision=2)
    )
    assert await store.next_revision(settlement.id) == 3
    assert (await store.latest_plan(settlement.id)).revision == 2


async def test_deleting_a_settlement_takes_its_plans_and_plots_with_it(store):
    settlement, plan = await seeded(store)
    await store.replace_plots(
        plan.id,
        [Plot(id=new_id("plot"), plan_id=plan.id, key="a", prompt="a", size=(4, 4, 4))],
    )

    await store.delete_settlement(settlement.id)

    assert await store.plans(settlement.id) == []
    assert await store.plots(plan.id) == []


async def test_deleting_a_plan_takes_its_plots_and_their_builds_with_it(store):
    """One revision, not the settlement: the neighbouring plan has to survive."""
    settlement, plan = await seeded(store)
    other = await store.create_plan(
        Plan(id=new_id("plan"), settlement_id=settlement.id, revision=2)
    )
    plot = Plot(id=new_id("plot"), plan_id=plan.id, key="a", prompt="a", size=(4, 4, 4))
    await store.replace_plots(plan.id, [plot])
    await store.replace_plots(
        other.id,
        [Plot(id=new_id("plot"), plan_id=other.id, key="b", prompt="b", size=(4, 4, 4))],
    )
    build = await store.create_build(
        Build(id=new_id("bld"), plot_id=plot.id, plan_id=plan.id, stage=BuildStage.FAILED)
    )

    await store.delete_plan(plan.id)

    assert await store.plan(plan.id) is None
    assert await store.plots(plan.id) == []
    # Two cascades deep: plans -> plots -> builds.
    assert await store.build(build.id) is None
    assert [p.id for p in await store.plans(settlement.id)] == [other.id]
    assert [p.key for p in await store.plots(other.id)] == ["b"]
    # r1 is gone but r2 remains, so the next one is r3: no surviving plan's
    # number is ever handed out a second time.
    assert await store.next_revision(settlement.id) == 3

    # Emptying the settlement is the one case that starts over, because there
    # is no longer anything for r1 to be confused with.
    await store.delete_plan(other.id)
    assert await store.next_revision(settlement.id) == 1


async def test_token_usage_is_summed_from_the_builds(store):
    _, plan = await seeded(store)
    plot = Plot(id=new_id("plot"), plan_id=plan.id, key="hall", prompt="hall", size=(8, 6, 8))
    await store.replace_plots(plan.id, [plot])
    for tokens in ((1200, 800), (400, 150)):
        await store.create_build(
            Build(
                id=new_id("bld"),
                plot_id=plot.id,
                plan_id=plan.id,
                stage=BuildStage.APPLIED,
                input_tokens=tokens[0],
                output_tokens=tokens[1],
            )
        )

    # Summed rather than kept as a counter on the plan: a counter can drift,
    # and the one thing a budget must never do is under-report.
    assert await store.plan_token_usage(plan.id) == (1600, 950)


async def test_a_build_keeps_its_snapshot_pointer_and_boxes(store):
    _, plan = await seeded(store)
    plot = Plot(id=new_id("plot"), plan_id=plan.id, key="hall", prompt="hall", size=(8, 6, 8))
    await store.replace_plots(plan.id, [plot])
    build = await store.create_build(
        Build(
            id=new_id("bld"),
            plot_id=plot.id,
            plan_id=plan.id,
            apply_box=((10, 64, 10), (25, 79, 25)),
            draft_box=((14, 68, 14), (21, 75, 21)),
            snapshot_key="abc123.schem",
            placement_id="11111111-2222-3333-4444-555555555555",
            job_id="job_9",
            model="claude-x",
        )
    )

    loaded = await store.build(build.id)

    assert loaded.apply_box == ((10, 64, 10), (25, 79, 25))
    assert loaded.draft_box == ((14, 68, 14), (21, 75, 21))
    assert loaded.snapshot_key == "abc123.schem"
    assert loaded.placement_id == build.placement_id
    assert (await store.latest_build(plot.id)).id == build.id


def test_blobs_are_content_addressed_and_reject_traversal(tmp_path):
    blobs = BlobStore(tmp_path / "blobs")

    first = blobs.put(b"hello", suffix="bin")
    again = blobs.put(b"hello", suffix="bin")

    assert first == again, "storing the same survey twice costs nothing"
    assert blobs.get(first) == b"hello"
    assert blobs.exists(first)

    # Keys are ours, but they come back through HTTP round trips.
    with pytest.raises(ValueError):
        blobs.get("../../etc/passwd")
    assert blobs.exists("../nope") is False

    blobs.delete(first)
    assert not blobs.exists(first)
    with pytest.raises(KeyError):
        blobs.get(first)


async def test_a_database_from_before_the_new_columns_still_opens(tmp_path):
    """`CREATE TABLE IF NOT EXISTS` leaves an old database on its old schema.

    So a planner that has already planned something would stop opening the
    moment a column was added -- taking every undo snapshot it points at with
    it. The additive migration is the only thing standing between those two
    facts, which makes it worth a test that builds the old schema for real.
    """
    import aiosqlite

    from settlement_planner.service.store import SCHEMA, _ADDED_COLUMNS

    database = tmp_path / "planner.sqlite3"
    old_schema = SCHEMA
    for _, column, definition in _ADDED_COLUMNS:
        old_schema = "\n".join(
            line
            for line in old_schema.splitlines()
            if not line.lstrip().startswith(f"{column} ")
        )
    for table, columns in (
        (
            "plots",
            (
                "kind", "zone", "road_cells", "entrance",
                "resolved_entrance", "road_profile",
            ),
        ),
        ("plans", ("road_style",)),
        ("builds", ("applied_at",)),
    ):
        ddl = old_schema.split(f"CREATE TABLE IF NOT EXISTS {table}")[1].split(");")[0]
        assert not any(column in ddl for column in columns), table

    async with aiosqlite.connect(database) as connection:
        await connection.executescript(old_schema)
        await connection.commit()

    store = await PlannerStore(database, BlobStore(tmp_path / "blobs")).open()
    try:
        _, plan = await seeded(store)
        await store.replace_plots(
            plan.id,
            [
                Plot(
                    id=new_id("plot"),
                    plan_id=plan.id,
                    key="hall",
                    prompt="a hall",
                    size=(12, 8, 12),
                    zone="market",
                    avoid=((10, 20),),
                    road_cells=((1, 2), (1, 3)),
                    entrance=EntranceIntent(side="north", alignment="left"),
                    resolved_entrance=ResolvedEntrance(side="north", offset=1),
                    road_profile=(RoadPoint(1, 64, 2, "stairs", "south", 1),),
                    keeps=(((1, 64, 2), (3, 3, 3)),),
                )
            ],
        )
        restored = (await store.plots(plan.id))[0]
        reread = await store.plan(plan.id)
    finally:
        await store.close()

    assert restored.zone == "market"
    assert restored.avoid == ((10, 20),)
    assert restored.road_cells == ((1, 2), (1, 3))
    assert restored.entrance == EntranceIntent(side="north", alignment="left")
    assert restored.resolved_entrance == ResolvedEntrance(side="north", offset=1)
    assert restored.road_profile == (RoadPoint(1, 64, 2, "stairs", "south", 1),)
    # The ground a bridge deck lands on, which the generation may not touch.
    assert restored.keeps == (((1, 64, 2), (3, 3, 3)),)
    assert str(restored.kind) == "building"
    # A plan written before road styles existed simply gets the default, which
    # is now "match the ground" rather than a block chosen without seeing it.
    assert reread.road_style.surface == AUTO


async def test_a_composition_counts_toward_the_plans_budget(store):
    """The abstract stage is an LLM call, charged to the plan it planned."""
    from settlement_planner.service.models import CompositionRecord

    _, plan = await seeded(store)
    plot = Plot(id=new_id("plot"), plan_id=plan.id, key="hall", prompt="p", size=(8, 6, 8))
    await store.replace_plots(plan.id, [plot])
    await store.create_build(
        Build(
            id=new_id("bld"),
            plot_id=plot.id,
            plan_id=plan.id,
            input_tokens=9_000,
            output_tokens=3_000,
        )
    )
    await store.create_composition(
        CompositionRecord(
            id=new_id("cmp"),
            plan_id=plan.id,
            prompt="a fishing village",
            model="gpt-5.6-sol",
            input_tokens=2_400,
            output_tokens=3_100,
            plots=20,
            zones=3,
        )
    )

    # A budget that only saw the buildings would report the settlement as
    # cheaper than it was.
    assert await store.plan_token_usage(plan.id) == (11_400, 6_100)
    assert (await store.compositions(plan.id))[0].total_tokens == 5_500


def test_a_terrain_survey_round_trips_through_its_blob():
    import numpy as np

    surface = np.arange(32 * 16, dtype=np.int64).reshape(32, 16)
    water = (surface % 7 == 0)
    water_surface = np.where(water, surface + 5, surface)
    terrain = Terrain(
        origin=(-120, 480),
        surface=surface,
        water=water,
        water_surface=water_surface,
    )

    restored = decode_terrain(encode_terrain(terrain))

    assert restored.origin == (-120, 480)
    assert np.array_equal(restored.surface, surface)
    assert np.array_equal(restored.water, water)
    assert np.array_equal(restored.water_surface, water_surface)


def test_a_terrain_blob_from_before_water_surface_remains_readable():
    import io

    import numpy as np

    buffer = io.BytesIO()
    np.savez_compressed(
        buffer,
        surface=np.full((2, 2), 48, dtype=np.int32),
        water=np.ones((2, 2), dtype=bool),
        origin=np.asarray((10, 20), dtype=np.int64),
    )

    restored = decode_terrain(buffer.getvalue())

    assert restored.water_surface is None
    assert np.array_equal(restored.building_surface, restored.surface)
