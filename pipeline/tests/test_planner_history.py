"""Undo ordering and the build history.

The mod's world API has no memory: it writes whatever snapshot it is handed
into whatever box it is handed. Keeping the order straight is this side's job,
and these are the rules that do it.
"""
from __future__ import annotations

from datetime import timedelta

import pytest
from httpx import ASGITransport, AsyncClient

from settlement_planner.service.history import boxes_overlap, undo_order
from settlement_planner.service.models import Build, BuildStage, utcnow

from test_planner_orchestrator import FakeInference, TerraformWorld  # noqa: F401
from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings


# ------------------------------------------------------------- the pure rule


def build_at(box, *, minutes: int, build_id: str) -> Build:
    return Build(
        id=build_id,
        plot_id=f"plot_{build_id}",
        plan_id="plan_1",
        stage=BuildStage.APPLIED,
        apply_box=box,
        snapshot_key="snap",
        created_at=utcnow() + timedelta(minutes=minutes),
    )


def test_boxes_that_touch_on_a_face_overlap():
    assert boxes_overlap(((0, 0, 0), (4, 4, 4)), ((4, 4, 4), (8, 8, 8)))
    assert not boxes_overlap(((0, 0, 0), (4, 4, 4)), ((5, 0, 0), (8, 4, 4)))
    # Separate on one axis is enough to be separate.
    assert not boxes_overlap(((0, 0, 0), (9, 9, 9)), ((0, 40, 0), (9, 49, 9)))


def test_a_box_nobody_recorded_counts_as_in_the_way():
    # An old build with no geometry could be anywhere, and "probably not in the
    # way" is the guess that silently eats a building.
    assert boxes_overlap(None, ((0, 0, 0), (4, 4, 4)))
    assert boxes_overlap(((0, 0, 0), (4, 4, 4)), None)


def test_the_whole_stack_unwinds_newest_first():
    builds = [
        build_at(((0, 64, 0), (9, 73, 9)), minutes=index, build_id=f"b{index}")
        for index in range(4)
    ]

    assert [b.id for b in undo_order(builds)] == ["b3", "b2", "b1", "b0"]


def test_undo_order_is_stable_for_builds_written_in_the_same_instant():
    stamp = utcnow()
    builds = [
        Build(id=f"b{index}", plot_id="p", plan_id="plan_1", created_at=stamp)
        for index in range(3)
    ]

    assert [b.id for b in undo_order(builds)] == ["b2", "b1", "b0"]


# ------------------------------------------------------------ through the api


@pytest.fixture
def world() -> TerraformWorld:
    return TerraformWorld()


@pytest.fixture
def inference() -> FakeInference:
    return FakeInference()


@pytest.fixture
def app(tmp_path, world, inference):
    return create_app(
        # Individual undo now refreshes exact world state, so the history fake
        # supplies the same valid flat-ground capture as the deterministic
        # orchestrator tests.
        PlannerSettings(_env_file=None, data_dir=tmp_path / "planner"),
        world_client=world,
        inference_client=inference,
        run_orchestrator=False,
    )


@pytest.fixture
async def client(app):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            yield http


async def settlement_with(client, plots, *, size=(10, 8, 10), clearance=None) -> tuple[str, str]:
    created = (
        await client.post(
            "/api/settlements",
            json={"name": "Riverbend", "origin": [0, 0], "size": [96, 96], "source": "flat"},
        )
    ).json()
    plan_id = created["plan"]["id"]
    for key, centre in plots:
        response = await client.post(
            f"/api/plans/{plan_id}/plots",
            json={
                "key": key, "prompt": f"a {key}", "size": list(size),
                **({} if clearance is None else {"clearance": clearance}),
            },
        )
        assert response.status_code == 201, response.text
        if centre:
            moved = await client.post(
                f"/api/plans/{plan_id}/plots/{key}/move", json={"centre": list(centre)}
            )
            assert moved.status_code == 200, moved.text
    await client.post(f"/api/plans/{plan_id}/release")
    return created["settlement"]["id"], plan_id


async def plan_of(client, plan_id) -> dict:
    return (await client.get(f"/api/plans/{plan_id}")).json()["plan"]


async def test_undoing_the_newest_build_works(client, app, world):
    _, plan_id = await settlement_with(client, [("hall", (20, 20))])
    await app.state.orchestrator.run_once()

    response = await client.post(f"/api/plans/{plan_id}/plots/hall/undo")

    assert response.status_code == 200, response.text
    assert (await plan_of(client, plan_id))["plots"][0]["status"] == "undone"
    assert len(world.applies) == 2


async def test_an_older_build_under_a_newer_one_can_be_undone_individually(client, app):
    # Adjacent 20-wide plots get a two-block dynamic seam. Clearance 3 keeps
    # their footprints apart, but their apply boxes still touch and overlap.
    # Three is asked for by name: the default is five since 2026-11-29, and
    # these are the neighbours that stand as close as a plan may put them.
    _, plan_id = await settlement_with(
        client,
        [("hall", (20, 20)), ("shed", (43, 20))],
        size=(20, 8, 20),
        clearance=3,
    )
    await app.state.orchestrator.run_once()
    await app.state.orchestrator.run_once()

    response = await client.post(f"/api/plans/{plan_id}/plots/hall/undo")

    assert response.status_code == 200, response.text
    statuses = {p["key"]: p["status"] for p in (await plan_of(client, plan_id))["plots"]}
    assert statuses == {"hall": "undone", "shed": "applied"}


async def test_undoing_the_newer_one_first_then_the_older_one_works(client, app, world):
    _, plan_id = await settlement_with(
        client,
        [("hall", (20, 20)), ("shed", (43, 20))],
        size=(20, 8, 20),
        clearance=3,
    )
    await app.state.orchestrator.run_once()
    await app.state.orchestrator.run_once()

    assert (await client.post(f"/api/plans/{plan_id}/plots/shed/undo")).status_code == 200
    assert (await client.post(f"/api/plans/{plan_id}/plots/hall/undo")).status_code == 200

    statuses = {p["key"]: p["status"] for p in (await plan_of(client, plan_id))["plots"]}
    assert statuses == {"hall": "undone", "shed": "undone"}
    assert len(world.applies) == 4


async def test_a_distant_neighbour_never_blocks_an_undo(client, app):
    _, plan_id = await settlement_with(client, [("hall", (20, 20)), ("far", (80, 80))])
    await app.state.orchestrator.run_once()
    await app.state.orchestrator.run_once()

    response = await client.post(f"/api/plans/{plan_id}/plots/hall/undo")

    assert response.status_code == 200, response.text


async def test_undoing_a_whole_plan_unwinds_it_newest_first(client, app, world):
    _, plan_id = await settlement_with(
        client, [("hall", (20, 20)), ("shed", (33, 20)), ("barn", (46, 20))], clearance=3
    )
    for _ in range(3):
        await app.state.orchestrator.run_once()

    response = await client.post(f"/api/plans/{plan_id}/undo")

    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["stoppedAt"] is None
    # Reverse chronological order is safe without any overlap analysis.
    assert payload["undone"] == ["barn", "shed", "hall"]
    assert {p["status"] for p in (await plan_of(client, plan_id))["plots"]} == {"undone"}


async def test_undoing_a_plan_with_nothing_built_is_a_no_op(client):
    _, plan_id = await settlement_with(client, [("hall", (20, 20))])

    response = await client.post(f"/api/plans/{plan_id}/undo")

    assert response.status_code == 200
    assert response.json()["undone"] == []


# --------------------------------------------------------------------- redo


async def test_redo_puts_the_stored_result_back_for_free(client, app, world, inference):
    _, plan_id = await settlement_with(client, [("hall", (20, 20))])
    await app.state.orchestrator.run_once()
    await client.post(f"/api/plans/{plan_id}/plots/hall/undo")
    spent_before = (await plan_of(client, plan_id))["tokensUsed"]["total"]

    response = await client.post(f"/api/plans/{plan_id}/plots/hall/redo")

    assert response.status_code == 200, response.text
    assert (await plan_of(client, plan_id))["plots"][0]["status"] == "applied"
    # Nothing was generated, so nothing was spent. Charging again for a file
    # copy would make the budget lie about what the settlement cost.
    assert len(inference.calls) == 1
    assert (await plan_of(client, plan_id))["tokensUsed"]["total"] == spent_before
    assert response.json()["build"]["tokens"]["total"] == 0
    # And it went back into the same box, with its own fresh snapshot.
    assert world.applies[2][0] == world.applies[0][0]


async def test_redo_is_recorded_as_a_second_placement_not_a_rewrite(client, app):
    _, plan_id = await settlement_with(client, [("hall", (20, 20))])
    await app.state.orchestrator.run_once()
    await client.post(f"/api/plans/{plan_id}/plots/hall/undo")
    await client.post(f"/api/plans/{plan_id}/plots/hall/redo")

    builds = (await client.get(f"/api/plans/{plan_id}/builds")).json()["builds"]

    # The world it went into was not the same world the second time, so the
    # history says the building was placed twice.
    assert len(builds) == 2
    assert sorted(build["stage"] for build in builds) == ["applied", "undone"]
    assert sum(build["tokens"]["total"] for build in builds) == 1500


async def test_redoing_something_that_was_never_undone_is_refused(client, app):
    _, plan_id = await settlement_with(client, [("hall", (20, 20))])
    await app.state.orchestrator.run_once()

    response = await client.post(f"/api/plans/{plan_id}/plots/hall/redo")

    assert response.status_code == 409
    assert "not undone" in response.text


# ------------------------------------------------------------------ history


async def test_the_settlement_history_spans_every_revision(client, app):
    settlement_id, plan_id = await settlement_with(client, [("hall", (20, 20))])
    await app.state.orchestrator.run_once()
    second = (
        await client.post(
            f"/api/settlements/{settlement_id}/plans", json={"from_plan_id": plan_id}
        )
    ).json()["plan"]

    history = (await client.get(f"/api/settlements/{settlement_id}/history")).json()

    assert history["standing"] == 1
    assert len(history["builds"]) == 1
    entry = history["builds"][0]
    # A plan-scoped list answers "what is this revision doing"; this answers
    # "what is in the ground", which is what an undo is asked from.
    assert entry["plotKey"] == "hall"
    assert entry["revision"] == 1
    assert entry["hasSnapshot"] is True
    assert second["revision"] == 2


async def test_the_plan_build_list_says_which_build_is_the_one_standing(client, app):
    _, plan_id = await settlement_with(client, [("hall", (20, 20))])
    await app.state.orchestrator.run_once()
    await client.post(f"/api/plans/{plan_id}/plots/hall/undo")
    await client.post(f"/api/plans/{plan_id}/plots/hall/redo")

    builds = (await client.get(f"/api/plans/{plan_id}/builds")).json()["builds"]

    standing = [build for build in builds if build["standing"]]
    assert len(standing) == 1
    assert "(re-placed" in standing[0]["detail"]
