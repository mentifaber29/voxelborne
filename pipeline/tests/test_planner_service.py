"""The planner service end to end, against synthetic terrain and no Minecraft."""
from __future__ import annotations

from dataclasses import replace

import pytest
from httpx import ASGITransport, AsyncClient

from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings
from settlement_planner.service.models import Build, BuildStage, PlotStatus
from settlement_planner.service.store import new_id
from settlement_planner.service.terrain_io import decode_terrain, encode_terrain


@pytest.fixture
def settings(tmp_path) -> PlannerSettings:
    return PlannerSettings(_env_file=None, data_dir=tmp_path / "planner")


@pytest.fixture
def app(settings):
    # No worker: these tests are about the control plane, and a background loop
    # picking plots up mid-assertion would make them race their own setup.
    # Orchestration has its own file.
    return create_app(settings, run_orchestrator=False)


@pytest.fixture
async def client(app):
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://planner"
    ) as http:
        async with app.router.lifespan_context(app):
            yield http


async def make_settlement(client, *, size=(96, 96), name="Riverbend") -> dict:
    response = await client.post(
        "/api/settlements",
        json={
            "name": name,
            "origin": [0, 0],
            "size": list(size),
            "source": "flat",
            "flat_height": 64,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


async def add_plot(client, plan_id, key, **overrides) -> dict:
    body = {"key": key, "prompt": f"a {key}", "size": [8, 6, 8], **overrides}
    response = await client.post(f"/api/plans/{plan_id}/plots", json=body)
    assert response.status_code == 201, response.text
    return response.json()["plot"]


async def read_plan(client, plan_id) -> dict:
    response = await client.get(f"/api/plans/{plan_id}")
    assert response.status_code == 200, response.text
    return response.json()["plan"]


async def drive_to(app, plan_id, key, status: PlotStatus):
    """Walk one plot along the status machine, as the orchestrator would."""
    store = app.state.store
    plot = next(plot for plot in await store.plots(plan_id) if plot.key == key)
    for step in (PlotStatus.GENERATING, PlotStatus.PREVIEW, PlotStatus.APPLIED):
        plot = plot.with_status(step)
        if step is status:
            break
    await store.update_plot(plot)
    return plot


async def stand_a_building(app, plan_id, key):
    """An applied plot plus the build row that holds its undo snapshot."""
    plot = await drive_to(app, plan_id, key, PlotStatus.APPLIED)
    await app.state.store.create_build(
        Build(
            id=new_id("bld"),
            plot_id=plot.id,
            plan_id=plan_id,
            stage=BuildStage.APPLIED,
            snapshot_key="snapshot.schem",
        )
    )
    return plot


# ------------------------------------------------------------------- basics


async def test_health_reports_the_configured_neighbours(client):
    payload = (await client.get("/api/health")).json()
    assert payload["status"] == "ok"
    assert payload["worldApi"]
    assert payload["inferenceApi"]


async def test_creating_a_settlement_also_creates_an_empty_draft(client):
    created = await make_settlement(client)

    assert created["settlement"]["hasTerrain"]
    assert created["plan"]["revision"] == 1
    assert created["plan"]["status"] == "draft"
    # There is always somewhere to put a plot without a second setup step.
    assert created["plan"]["plots"] == []


async def test_a_survey_can_be_replayed_instead_of_queried(client):
    response = await client.post(
        "/api/settlements",
        json={
            "name": "Replayed",
            "origin": [10, 20],
            "size": [4, 4],
            "source": "survey",
            "survey": {
                "origin": [10, 20],
                "size": [4, 4],
                "surface": [[64] * 4 for _ in range(4)],
                "water": [[False] * 4 for _ in range(4)],
                "unknownSurface": -2147483648,
            },
        },
    )

    assert response.status_code == 201, response.text
    assert response.json()["settlement"]["origin"] == [10, 20]


async def test_terrain_is_served_normalised_and_downsampleable(client):
    created = await make_settlement(client, size=(64, 64))
    settlement_id = created["settlement"]["id"]

    full = (await client.get(f"/api/settlements/{settlement_id}/terrain")).json()
    coarse = (
        await client.get(f"/api/settlements/{settlement_id}/terrain?step=4")
    ).json()

    assert full["size"] == [64, 64]
    assert coarse["size"] == [16, 16]
    assert coarse["knownFraction"] == 1.0
    # Flat ground has no relief, so every column shades the same.
    assert {value for row in coarse["shade"] for value in row} == {0}


async def test_a_survey_bigger_than_the_limit_is_refused(client):
    response = await client.post(
        "/api/settlements",
        json={
            "name": "Continent",
            "origin": [0, 0],
            "size": [4000, 4000],
            "source": "flat",
        },
    )

    assert response.status_code == 400
    assert "max_survey_columns" in response.text


# -------------------------------------------------------------- draft edits


async def test_adding_a_plot_places_it_without_moving_the_others(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    for index in range(4):
        await add_plot(client, plan_id, f"house-{index}")
    before = {plot["key"]: plot["origin"] for plot in (await read_plan(client, plan_id))["plots"]}

    await add_plot(client, plan_id, "smithy", size=[10, 8, 10])

    after = {plot["key"]: plot["origin"] for plot in (await read_plan(client, plan_id))["plots"]}
    for key, origin in before.items():
        assert after[key] == origin, f"adding a plot must not move {key}"
    assert after["smithy"] is not None


async def test_duplicate_plot_keys_are_refused(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")

    response = await client.post(
        f"/api/plans/{plan_id}/plots",
        json={"key": "hall", "prompt": "another hall", "size": [8, 6, 8]},
    )

    assert response.status_code == 409


async def test_changing_a_prompt_moves_nothing(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "inn")
    before = (await read_plan(client, plan_id))["plots"][0]["origin"]

    response = await client.patch(
        f"/api/plans/{plan_id}/plots/inn",
        json={"prompt": "a tall timber inn with a slate roof"},
    )

    assert response.status_code == 200, response.text
    # The commonest edit there is; if it re-placed the building the map would
    # jump under the user's cursor every time they typed.
    assert response.json()["resolved"] is False
    assert response.json()["plot"]["origin"] == before
    assert response.json()["plot"]["prompt"].startswith("a tall timber")


async def test_manual_plot_grade_is_persisted_and_editable(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    cellar = await add_plot(
        client,
        plan_id,
        "cellar-house",
        size=[10, 14, 10],
        grade_y=5,
    )
    assert cellar["gradeY"] == 5

    response = await client.patch(
        f"/api/plans/{plan_id}/plots/cellar-house",
        json={"grade_y": 7},
    )
    assert response.status_code == 200, response.text
    assert response.json()["resolved"] is False
    assert response.json()["plot"]["gradeY"] == 7

    invalid = await client.patch(
        f"/api/plans/{plan_id}/plots/cellar-house",
        json={"grade_y": 12},
    )
    assert invalid.status_code == 422


async def test_the_ui_payload_persists_an_entrance_without_replacing_the_building(
    client, app
):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    original = await add_plot(client, plan_id, "old-house")

    # Match a carried-over building that already exists in the world. Its
    # entrance is still editable for roads, but its box must not be solved at a
    # new position merely because the UI echoed unchanged geometry fields.
    stored = (await app.state.store.plots(plan_id))[0]
    for status in (
        PlotStatus.QUEUED,
        PlotStatus.GENERATING,
        PlotStatus.PREVIEW,
        PlotStatus.APPLIED,
    ):
        stored = stored.with_status(status)
    await app.state.store.update_plot(stored)

    response = await client.patch(
        f"/api/plans/{plan_id}/plots/old-house",
        json={
            "prompt": original["prompt"],
            "labels": original["labels"],
            "size": original["size"],
            "grade_y": original["gradeY"],
            "clearance": original["clearance"],
            "priority": original["priority"],
            "entrance": {"side": "west", "alignment": "right"},
        },
    )

    assert response.status_code == 200, response.text
    assert response.json()["resolved"] is False
    assert response.json()["plot"]["origin"] == original["origin"]
    reloaded = (await read_plan(client, plan_id))["plots"][0]
    assert reloaded["entrance"]["side"] == "west"
    assert reloaded["entrance"]["alignment"] == "right"
    assert reloaded["entrance"]["resolvedSide"] == "west"


async def test_a_manual_entrance_releases_an_applied_building_against_a_stale_survey(
    client, app
):
    created = await make_settlement(client)
    settlement_id = created["settlement"]["id"]
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "cliff-house")

    store = app.state.store
    plot = (await store.plots(plan_id))[0]
    for status in (
        PlotStatus.QUEUED,
        PlotStatus.GENERATING,
        PlotStatus.PREVIEW,
        PlotStatus.APPLIED,
    ):
        plot = plot.with_status(status)
    await store.update_plot(replace(plot, resolved_entrance=None))

    # Simulate the legacy-plan case: the settlement survey still sees the
    # pre-build cliff three blocks under the selected south threshold.
    settlement = await store.settlement(settlement_id)
    terrain = decode_terrain(store.blobs.get(settlement.terrain_key))
    surface = terrain.surface.copy()
    portal = (
        plot.origin[0] + plot.size[0] // 2,
        plot.origin[2] + plot.size[2],
    )
    portal_cell = terrain.to_grid(portal)
    surface[portal_cell] = int(plot.ground) - 3
    surface[portal_cell[0], portal_cell[1] + 1] = int(plot.ground) - 3
    stale = type(terrain)(
        origin=terrain.origin,
        surface=surface,
        water=terrain.water,
        editable=terrain.editable,
    )
    settlement.terrain_key = store.blobs.put(encode_terrain(stale), suffix="npz")
    await store.update_settlement(settlement)

    saved = await client.patch(
        f"/api/plans/{plan_id}/plots/cliff-house",
        json={"entrance": {"side": "south", "alignment": "center"}},
    )
    released = await client.post(f"/api/plans/{plan_id}/release")

    assert saved.status_code == 200, saved.text
    assert saved.json()["plot"]["entrance"]["resolvedSide"] == "south"
    assert released.status_code == 200, released.text


async def test_release_backfills_auto_entrances_on_a_legacy_plan(client, app):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await add_plot(client, plan_id, "inn")

    old_plots = [
        replace(plot, resolved_entrance=None)
        for plot in await app.state.store.plots(plan_id)
    ]
    await app.state.store.replace_plots(plan_id, old_plots)

    released = await client.post(f"/api/plans/{plan_id}/release")

    assert released.status_code == 200, released.text
    assert all(
        plot["entrance"]["resolvedSide"]
        for plot in released.json()["plan"]["plots"]
    )


async def test_changing_the_size_re_places_only_that_plot(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    for index in range(3):
        await add_plot(client, plan_id, f"house-{index}")
    before = {plot["key"]: plot["origin"] for plot in (await read_plan(client, plan_id))["plots"]}

    response = await client.patch(
        f"/api/plans/{plan_id}/plots/house-1", json={"size": [20, 12, 20]}
    )

    assert response.status_code == 200
    assert response.json()["resolved"] is True
    after = {plot["key"]: plot["origin"] for plot in (await read_plan(client, plan_id))["plots"]}
    assert after["house-0"] == before["house-0"]
    assert after["house-2"] == before["house-2"]


async def test_moving_a_plot_puts_it_exactly_where_it_was_dropped(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "market", size=[14, 6, 14])

    response = await client.post(
        f"/api/plans/{plan_id}/plots/market/move", json={"centre": [40, 50]}
    )

    assert response.status_code == 200, response.text
    plot = response.json()["plot"]
    assert plot["centre"] == [40, 50]
    assert plot["pinned"] is True


async def test_move_check_reports_live_feasibility_without_mutating_the_plan(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "market", size=[14, 6, 14])
    before = (await read_plan(client, plan_id))["plots"][0]

    checked = await client.post(
        f"/api/plans/{plan_id}/plots/market/move/check", json={"centre": [40, 50]}
    )

    assert checked.status_code == 200, checked.text
    assert checked.json()["valid"] is True
    assert checked.json()["plot"]["centre"] == [40, 50]
    assert checked.json()["plot"]["effectiveBlendMargin"] >= 1
    after = (await read_plan(client, plan_id))["plots"][0]
    assert after["origin"] == before["origin"]
    assert after["pinned"] == before["pinned"]


async def test_move_check_names_a_collision_without_mutating_either_plot(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await add_plot(client, plan_id, "shed")
    before = {plot["key"]: plot for plot in (await read_plan(client, plan_id))["plots"]}

    checked = await client.post(
        f"/api/plans/{plan_id}/plots/shed/move/check",
        json={"centre": before["hall"]["centre"]},
    )

    assert checked.status_code == 200
    assert checked.json()["valid"] is False
    assert checked.json()["keys"] == ["hall"]
    after = {plot["key"]: plot for plot in (await read_plan(client, plan_id))["plots"]}
    assert after["shed"]["origin"] == before["shed"]["origin"]


async def test_a_collision_names_what_it_hit(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await add_plot(client, plan_id, "shed")
    hall = next(p for p in (await read_plan(client, plan_id))["plots"] if p["key"] == "hall")

    response = await client.post(
        f"/api/plans/{plan_id}/plots/shed/move", json={"centre": hall["centre"]}
    )

    assert response.status_code == 409
    detail = response.json()["detail"]
    # The UI needs the names to highlight them, not just a sentence.
    assert detail["error"] == "collision"
    assert detail["keys"] == ["hall"]


async def test_a_full_solve_keeps_pinned_plots_and_moves_the_rest(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    for index in range(4):
        await add_plot(client, plan_id, f"house-{index}")
    await client.post(f"/api/plans/{plan_id}/plots/house-0/move", json={"centre": [70, 70]})

    response = await client.post(f"/api/plans/{plan_id}/solve")

    assert response.status_code == 200, response.text
    plots = {plot["key"]: plot for plot in response.json()["plan"]["plots"]}
    assert plots["house-0"]["centre"] == [70, 70], "a deliberate drag survives a re-solve"
    assert plots["house-0"]["pinned"] is True


async def test_a_plot_can_be_taken_out_of_the_road_network(client):
    """For a moored boat or an airship: no path, and no reason to refuse one."""
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    for key in ("hall", "inn", "moored-barge"):
        await add_plot(client, plan_id, key)

    # Default is a road; it can be turned off afterwards without moving it.
    plan = await read_plan(client, plan_id)
    assert all(plot["connect"] is True for plot in plan["plots"])
    before = {plot["key"]: plot["origin"] for plot in plan["plots"]}

    patched = await client.patch(
        f"/api/plans/{plan_id}/plots/moored-barge", json={"connect": False}
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["plot"]["connect"] is False

    plan = await read_plan(client, plan_id)
    assert {plot["key"]: plot["origin"] for plot in plan["plots"]} == before
    # The road tree spans the buildings a road serves, and no longer that one.
    named = {key for edge in plan["roads"] for key in edge}
    assert "moored-barge" not in named
    assert named == {"hall", "inn"}


async def test_a_plot_created_with_connect_false_keeps_it_across_a_restart(client, settings):
    from settlement_planner.service.app import create_app

    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    response = await client.post(
        f"/api/plans/{plan_id}/plots",
        json={"key": "airship", "prompt": "an anchored airship", "size": [8, 8, 20],
              "connect": False},
    )
    assert response.status_code == 201, response.text

    # A new column has to survive the additive migration, like every other one.
    restarted = create_app(settings, run_orchestrator=False)
    async with AsyncClient(
        transport=ASGITransport(app=restarted), base_url="http://planner"
    ) as http:
        async with restarted.router.lifespan_context(restarted):
            plan = (await http.get(f"/api/plans/{plan_id}")).json()["plan"]

    assert [plot["connect"] for plot in plan["plots"]] == [False]


async def test_a_building_in_the_water_is_reached_by_a_bridge(client):
    """The jetty the user asked for, made of the mechanism that already exists.

    A wet span on a route is already detected and sited as a bridge plot, which
    the draft stage designs like a house -- so the settlement's own style
    decides what the walkway looks like. All that was missing was letting the
    door resolve onto the water in the first place.
    """
    import numpy as np

    # A pond rather than a coastline: the router pays 40 per wet cell, so a
    # wide crossing makes it search the whole dry half of the region first and
    # the test costs minutes instead of a second. The crossing is what is
    # under test, not how far the A* will go to avoid one.
    surface = np.full((48, 48), 64, dtype=np.int32)
    water = np.zeros((48, 48), dtype=bool)
    water[14:34, 20:40] = True
    # A survey reports the *bed* of a water column, which is what makes the
    # dip visible to the span detector at all.
    surface[water] = 60
    created = (
        await client.post(
            "/api/settlements",
            json={
                "name": "Harbour", "origin": [0, 0], "size": [48, 48], "source": "survey",
                "survey": {
                    "origin": [0, 0], "size": [48, 48],
                    "surface": surface.tolist(), "water": water.tolist(),
                },
            },
        )
    ).json()
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "quay-house")
    await add_plot(client, plan_id, "net-loft")
    await client.post(f"/api/plans/{plan_id}/plots/quay-house/move", json={"centre": [24, 12]})
    # Out in the pond: every facade of this one opens onto water.
    await client.post(f"/api/plans/{plan_id}/plots/net-loft/move", json={"centre": [24, 30]})

    response = await client.post(f"/api/plans/{plan_id}/roads")

    assert response.status_code == 200, response.text
    plots = (await read_plan(client, plan_id))["plots"]
    kinds = {plot["kind"] for plot in plots}
    assert "bridge" in kinds, [plot["key"] for plot in plots]


async def test_a_settlement_on_water_can_be_released(client, app):
    """The regression: two buildings landed in a lake and the plan was stuck.

    Every facade of a building out in the water opened onto water, water was
    refused outright as a doorstep, and release reported `entrance_unreachable`
    with no way forward but deleting the building.
    """
    import numpy as np

    surface = np.full((96, 96), 64, dtype=np.int32)
    water = np.zeros((96, 96), dtype=bool)
    water[:, 40:] = True  # everything south of z=40 is open water
    surface[water] = 60   # a survey reports the bed, not the waterline
    created = (
        await client.post(
            "/api/settlements",
            json={
                "name": "Harbour",
                "origin": [0, 0],
                "size": [96, 96],
                "source": "survey",
                "survey": {
                    "origin": [0, 0],
                    "size": [96, 96],
                    "surface": surface.tolist(),
                    "water": water.tolist(),
                },
            },
        )
    ).json()
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "warehouse")
    # Dragged out into the lake by hand, which is the case the composer's
    # water_pull produces on its own when the dry ground runs out.
    moved = await client.post(
        f"/api/plans/{plan_id}/plots/warehouse/move", json={"centre": [48, 70]}
    )
    assert moved.status_code == 200, moved.text

    plot = (await read_plan(client, plan_id))["plots"][0]
    assert plot["entrance"]["resolvedSide"] is not None, plot["rejection"]

    released = await client.post(f"/api/plans/{plan_id}/release")
    assert released.status_code == 200, released.text


async def test_deleting_a_plot_frees_its_ground(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    hall = (await read_plan(client, plan_id))["plots"][0]
    await add_plot(client, plan_id, "shed")

    assert (await client.delete(f"/api/plans/{plan_id}/plots/hall")).status_code == 204
    response = await client.post(
        f"/api/plans/{plan_id}/plots/shed/move", json={"centre": hall["centre"]}
    )

    assert response.status_code == 200, response.text


async def test_the_plan_carries_a_road_tree_derived_from_the_placements(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    for index in range(4):
        await add_plot(client, plan_id, f"house-{index}")

    plan = await read_plan(client, plan_id)

    # A spanning tree over n plots has n-1 edges; storing it would let it
    # disagree with where the plots actually are.
    assert len(plan["roads"]) == 3


# ----------------------------------------------------------------- releasing


async def test_releasing_freezes_the_plan_and_queues_its_plots(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await add_plot(client, plan_id, "inn")

    response = await client.post(f"/api/plans/{plan_id}/release")

    assert response.status_code == 200, response.text
    plan = response.json()["plan"]
    assert plan["status"] == "released"
    assert plan["editable"] is False
    assert plan["statusCounts"] == {"queued": 2}


async def test_a_released_plan_refuses_every_edit(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await client.post(f"/api/plans/{plan_id}/release")

    # The geometry a build was generated for has to be the geometry it is
    # placed into, so a released plan is frozen rather than merely discouraged.
    assert (await client.post(f"/api/plans/{plan_id}/solve")).status_code == 409
    assert (
        await client.post(
            f"/api/plans/{plan_id}/plots", json={"key": "x", "prompt": "x", "size": [4, 4, 4]}
        )
    ).status_code == 409
    assert (
        await client.patch(f"/api/plans/{plan_id}/plots/hall", json={"prompt": "changed"})
    ).status_code == 409
    assert (
        await client.post(f"/api/plans/{plan_id}/plots/hall/move", json={"centre": [10, 10]})
    ).status_code == 409
    assert (await client.delete(f"/api/plans/{plan_id}/plots/hall")).status_code == 409
    # blendMargin decides the box every build is generated for, so it is
    # geometry and frozen with the rest.
    assert (
        await client.patch(f"/api/plans/{plan_id}", json={"blend_margin": 8})
    ).status_code == 409


async def test_a_budget_can_still_be_changed_while_a_plan_runs(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await client.post(f"/api/plans/{plan_id}/release")

    # The draft rule protects geometry. A budget is not geometry, and running
    # is exactly when someone finds out what a plan costs -- freezing it would
    # make the only way to raise a ceiling be cutting a revision, which
    # abandons the queue it was blocking.
    response = await client.patch(f"/api/plans/{plan_id}", json={"token_budget": 50_000})

    assert response.status_code == 200, response.text
    assert response.json()["plan"]["tokenBudget"] == 50_000


# ---------------------------------------------------------- reopening a plan


async def test_a_reopened_plan_is_editable_again_and_its_queue_is_empty(client):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await client.post(f"/api/plans/{plan_id}/release")

    response = await client.post(f"/api/plans/{plan_id}/reopen")

    assert response.status_code == 200, response.text
    assert response.json()["dequeued"] == ["hall"]
    plan = response.json()["plan"]
    assert plan["status"] == "draft"
    assert plan["editable"] is True
    # Not history any more: the next release is what freezes the geometry.
    assert plan["releasedAt"] is None
    assert plan["statusCounts"] == {"planned": 1}

    # Every edit the release refused is open again, geometry included.
    assert (
        await client.patch(f"/api/plans/{plan_id}/plots/hall", json={"prompt": "bigger"})
    ).status_code == 200
    assert (
        await client.post(f"/api/plans/{plan_id}/plots/hall/move", json={"centre": [20, 20]})
    ).status_code == 200
    assert (
        await client.patch(f"/api/plans/{plan_id}", json={"blend_margin": 4})
    ).status_code == 200
    assert (await client.post(f"/api/plans/{plan_id}/release")).status_code == 200


async def test_reopening_is_refused_once_a_building_stands(client, app):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await add_plot(client, plan_id, "inn")
    await client.post(f"/api/plans/{plan_id}/release")
    await drive_to(app, plan_id, "hall", PlotStatus.APPLIED)

    response = await client.post(f"/api/plans/{plan_id}/reopen")

    # Its apply box is history, and the snapshot that undoes it was written
    # against that box -- so this plan is revised, not reopened.
    assert response.status_code == 409
    assert response.json()["detail"]["error"] == "already_built"
    assert response.json()["detail"]["keys"] == ["hall"]


async def test_reopening_is_refused_while_a_build_is_in_flight(client, app):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await client.post(f"/api/plans/{plan_id}/release")
    await drive_to(app, plan_id, "hall", PlotStatus.GENERATING)

    response = await client.post(f"/api/plans/{plan_id}/reopen")

    assert response.status_code == 409
    assert response.json()["detail"]["error"] == "work_in_flight"
    assert response.json()["detail"]["keys"] == ["hall"]


async def test_only_a_released_plan_can_be_reopened(client):
    created = await make_settlement(client)
    settlement_id = created["settlement"]["id"]
    first = created["plan"]["id"]
    await add_plot(client, first, "hall")

    # A draft is already editable; there is nothing to reopen.
    assert (await client.post(f"/api/plans/{first}/reopen")).status_code == 409

    await client.post(f"/api/plans/{first}/release")
    await client.post(f"/api/settlements/{settlement_id}/plans", json={"from_plan_id": first})

    # And a superseded plan has a successor: reopening it would leave two
    # editable plans over the same ground.
    assert (await client.post(f"/api/plans/{first}/reopen")).status_code == 409


async def test_the_plan_says_whether_it_can_be_reopened(client, app):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")

    assert (await read_plan(client, plan_id))["reopenable"] is False
    await client.post(f"/api/plans/{plan_id}/release")
    assert (await read_plan(client, plan_id))["reopenable"] is True
    await drive_to(app, plan_id, "hall", PlotStatus.APPLIED)
    assert (await read_plan(client, plan_id))["reopenable"] is False


# ----------------------------------------------------------- deleting a plan


async def test_a_plan_can_be_deleted_with_everything_under_it(client, app):
    created = await make_settlement(client)
    settlement_id = created["settlement"]["id"]
    first = created["plan"]["id"]
    await add_plot(client, first, "hall")
    second = (
        await client.post(f"/api/settlements/{settlement_id}/plans", json={})
    ).json()["plan"]["id"]

    assert (await client.delete(f"/api/plans/{first}")).status_code == 204

    assert (await client.get(f"/api/plans/{first}")).status_code == 404
    assert await app.state.store.plots(first) == []
    remaining = (await client.get(f"/api/settlements/{settlement_id}/plans")).json()["plans"]
    assert [plan["id"] for plan in remaining] == [second]
    # r1 is gone but r2 remains, so the next one is r3 rather than a second r1.
    third = (
        await client.post(f"/api/settlements/{settlement_id}/plans", json={})
    ).json()["plan"]
    assert third["revision"] == 3


async def test_deleting_a_plan_is_refused_while_its_buildings_stand(client, app):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await client.post(f"/api/plans/{plan_id}/release")
    await stand_a_building(app, plan_id, "hall")

    response = await client.delete(f"/api/plans/{plan_id}")

    # The build row is what points at the snapshot the world is restored from;
    # dropping it would leave the hall standing with no way back.
    assert response.status_code == 409
    assert response.json()["detail"]["error"] == "already_built"
    assert response.json()["detail"]["keys"] == ["hall"]
    assert (await read_plan(client, plan_id))["deletable"] is False


async def test_deleting_a_plan_is_refused_while_work_is_in_flight(client, app):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await client.post(f"/api/plans/{plan_id}/release")

    # Queued is enough: a worker may already have claimed the row.
    response = await client.delete(f"/api/plans/{plan_id}")

    assert response.status_code == 409
    assert response.json()["detail"]["error"] == "work_in_flight"
    assert response.json()["detail"]["keys"] == ["hall"]

    # Reopening dequeues it, and then it can go.
    await client.post(f"/api/plans/{plan_id}/reopen")
    assert (await client.delete(f"/api/plans/{plan_id}")).status_code == 204


async def test_a_later_revision_keeps_its_undo_when_the_parent_plan_is_deleted(client, app):
    """Deleting an old revision must not cut a standing building loose."""
    created = await make_settlement(client)
    settlement_id = created["settlement"]["id"]
    first = created["plan"]["id"]
    await add_plot(client, first, "hall")
    await client.post(f"/api/plans/{first}/release")
    await stand_a_building(app, first, "hall")
    second = (
        await client.post(
            f"/api/settlements/{settlement_id}/plans", json={"from_plan_id": first}
        )
    ).json()["plan"]["id"]

    # The carried plot finds its snapshot through the ancestor row, so the
    # ancestor plan is refused for exactly the reason that keeps undo working.
    assert (await client.delete(f"/api/plans/{first}")).status_code == 409
    carried = next(
        plot for plot in (await read_plan(client, second))["plots"] if plot["key"] == "hall"
    )
    assert carried["status"] == "applied"


# ----------------------------------------------------- deleting a settlement


async def test_a_settlement_can_be_deleted_once_nothing_stands(client, app):
    created = await make_settlement(client)
    settlement_id = created["settlement"]["id"]
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")

    assert (await client.delete(f"/api/settlements/{settlement_id}")).status_code == 204

    assert (await client.get(f"/api/settlements/{settlement_id}")).status_code == 404
    assert await app.state.store.plans(settlement_id) == []


async def test_deleting_a_settlement_is_refused_while_its_buildings_stand(client, app):
    created = await make_settlement(client)
    settlement_id = created["settlement"]["id"]
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await client.post(f"/api/plans/{plan_id}/release")
    await stand_a_building(app, plan_id, "hall")

    response = await client.delete(f"/api/settlements/{settlement_id}")

    assert response.status_code == 409
    assert response.json()["detail"]["error"] == "still_standing"
    assert response.json()["detail"]["keys"] == ["hall"]
    assert (await client.get(f"/api/settlements/{settlement_id}")).status_code == 200

    # The escape hatch is for a world that is gone, where undoing is not on
    # offer any more and the row would otherwise be undeletable forever.
    forced = await client.delete(f"/api/settlements/{settlement_id}?force=true")
    assert forced.status_code == 204
    assert (await client.get(f"/api/settlements/{settlement_id}")).status_code == 404


async def test_a_plan_with_an_unplaceable_plot_cannot_be_released(client):
    created = await make_settlement(client, size=(32, 32))
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await client.post(
        f"/api/plans/{plan_id}/plots",
        json={"key": "cathedral", "prompt": "huge", "size": [200, 40, 200]},
    )

    response = await client.post(f"/api/plans/{plan_id}/release")

    assert response.status_code == 409
    detail = response.json()["detail"]
    assert detail["error"] == "unplaced_plots"
    assert detail["keys"] == ["cathedral"]


async def test_an_empty_plan_cannot_be_released(client):
    created = await make_settlement(client)
    response = await client.post(f"/api/plans/{created['plan']['id']}/release")
    assert response.status_code == 409


# ---------------------------------------------------------------- revisions


async def test_a_new_revision_copies_the_plots_and_supersedes_its_parent(client):
    created = await make_settlement(client)
    settlement_id = created["settlement"]["id"]
    first = created["plan"]["id"]
    await add_plot(client, first, "hall")
    await add_plot(client, first, "inn")
    await client.post(f"/api/plans/{first}/release")

    response = await client.post(
        f"/api/settlements/{settlement_id}/plans",
        json={"from_plan_id": first, "note": "wider market"},
    )

    assert response.status_code == 201, response.text
    revision = response.json()["plan"]
    assert revision["revision"] == 2
    assert revision["status"] == "draft"
    assert revision["parentId"] == first
    assert {plot["key"] for plot in revision["plots"]} == {"hall", "inn"}
    # Lineage, so a carried-over build's undo snapshot stays reachable.
    assert all(plot["sourcePlotId"] for plot in revision["plots"])
    assert (await read_plan(client, first))["status"] == "superseded"


async def test_a_revision_can_be_edited_again(client):
    created = await make_settlement(client)
    settlement_id = created["settlement"]["id"]
    first = created["plan"]["id"]
    await add_plot(client, first, "hall")
    await client.post(f"/api/plans/{first}/release")

    second = (
        await client.post(
            f"/api/settlements/{settlement_id}/plans", json={"from_plan_id": first}
        )
    ).json()

    # Releasing queued the plot. A revision inherits what was *built*, not what
    # was merely scheduled -- a draft you cannot edit is not a draft.
    assert second["plan"]["statusCounts"] == {"planned": 1}
    response = await client.patch(
        f"/api/plans/{second['plan']['id']}/plots/hall", json={"prompt": "a bigger hall"}
    )
    assert response.status_code == 200, response.text


async def test_a_revision_keeps_what_already_exists_in_the_world(client, app):
    created = await make_settlement(client)
    settlement_id = created["settlement"]["id"]
    first = created["plan"]["id"]
    await add_plot(client, first, "hall")
    await add_plot(client, first, "inn")
    await client.post(f"/api/plans/{first}/release")

    # Drive one plot all the way to applied, as the orchestrator will.
    store = app.state.store
    plots = await store.plots(first)
    applied = next(plot for plot in plots if plot.key == "hall")
    applied = applied.with_status(PlotStatus.GENERATING).with_status(
        PlotStatus.PREVIEW
    ).with_status(PlotStatus.APPLIED)
    await store.update_plot(applied)

    second = (
        await client.post(
            f"/api/settlements/{settlement_id}/plans", json={"from_plan_id": first}
        )
    ).json()["plan"]
    carried = {plot["key"]: plot for plot in second["plots"]}

    assert carried["hall"]["status"] == "applied"
    assert carried["hall"]["movable"] is False
    assert carried["hall"]["origin"] == list(applied.origin)
    assert carried["inn"]["status"] == "planned"
    # Its undo snapshot is filed under the id it was built as.
    assert carried["hall"]["sourcePlotId"] == applied.id


async def test_a_revision_is_refused_while_a_build_is_in_flight(client, app):
    created = await make_settlement(client)
    settlement_id = created["settlement"]["id"]
    first = created["plan"]["id"]
    await add_plot(client, first, "hall")
    await client.post(f"/api/plans/{first}/release")

    store = app.state.store
    plot = (await store.plots(first))[0]
    await store.update_plot(plot.with_status(PlotStatus.GENERATING))

    response = await client.post(
        f"/api/settlements/{settlement_id}/plans", json={"from_plan_id": first}
    )

    # The result is being generated for the coordinates in the parent plan;
    # revising now could place it into a box it was not generated for.
    assert response.status_code == 409
    assert response.json()["detail"]["error"] == "work_in_flight"
    assert response.json()["detail"]["keys"] == ["hall"]


async def test_a_plan_can_be_created_with_its_plots_in_one_call(client):
    created = await make_settlement(client)
    settlement_id = created["settlement"]["id"]

    response = await client.post(
        f"/api/settlements/{settlement_id}/plans",
        json={
            "note": "village",
            "plots": [
                {"key": "market", "prompt": "a market square", "size": [14, 6, 14], "priority": 10},
                {"key": "hall", "prompt": "a moot hall", "size": [12, 10, 10], "priority": 8},
            ],
        },
    )

    assert response.status_code == 201, response.text
    plan = response.json()["plan"]
    assert [plot["key"] for plot in plan["plots"]] == ["market", "hall"]
    # Created but not yet solved: nothing claimed a position on its own.
    assert plan["unplaced"] == ["market", "hall"]

    solved = (await client.post(f"/api/plans/{plan['id']}/solve")).json()["plan"]
    assert solved["unplaced"] == []


# --------------------------------------------------------------------- sse


async def test_every_mutating_endpoint_publishes_something_for_the_ui(client, app):
    """The stream itself is exercised in ``test_planner_events``.

    It cannot be driven through httpx's ASGI transport, which buffers the whole
    body and would therefore wait forever on a stream that stays open by
    design. So the bus is checked here for *what* gets published and there for
    *how* it is delivered.
    """
    bus = app.state.bus
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await client.post(f"/api/plans/{plan_id}/plots/hall/move", json={"centre": [40, 40]})
    await client.post(f"/api/plans/{plan_id}/solve")
    await client.post(f"/api/plans/{plan_id}/release")

    published = [event.type for event in bus._history]
    assert published[0] == "settlement.created"
    assert "plan.updated" in published
    assert published[-1] == "plan.released"
    assert bus.last_event_id == len(published)


async def test_reopening_and_deleting_are_announced_on_the_bus(client, app):
    """The UI listens for these to drop what another tab has just removed."""
    bus = app.state.bus
    created = await make_settlement(client)
    settlement_id = created["settlement"]["id"]
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    await client.post(f"/api/plans/{plan_id}/release")
    await client.post(f"/api/plans/{plan_id}/reopen")
    await client.delete(f"/api/plans/{plan_id}")
    await client.delete(f"/api/settlements/{settlement_id}")

    published = [event.type for event in bus._history]
    assert "plan.reopened" in published
    assert published[-2:] == ["plan.deleted", "settlement.deleted"]


async def test_the_event_stream_is_exposed(app):
    # Through the schema rather than through `app.routes`: the routes live in
    # `service/routers/` and arrive via include_router, so the app's own list
    # holds router objects rather than one entry per path.
    assert "/api/events" in app.openapi()["paths"]


async def test_persistence_survives_a_restart(client, settings):
    created = await make_settlement(client)
    plan_id = created["plan"]["id"]
    await add_plot(client, plan_id, "hall")
    origin = (await read_plan(client, plan_id))["plots"][0]["origin"]

    # A second app over the same data directory: undo depends on this holding,
    # because the snapshot pointer lives in a row and nothing else has it.
    restarted = create_app(settings, run_orchestrator=False)
    async with AsyncClient(
        transport=ASGITransport(app=restarted), base_url="http://planner"
    ) as http:
        async with restarted.router.lifespan_context(restarted):
            plan = (await http.get(f"/api/plans/{plan_id}")).json()["plan"]

    assert plan["plots"][0]["key"] == "hall"
    assert plan["plots"][0]["origin"] == origin


async def test_a_blank_env_value_means_unset_not_broken(tmp_path, monkeypatch):
    """`PIPELINE_PLANNER_DEFAULT_TOKEN_BUDGET=` must not refuse to start.

    That is how a person writes "no budget" in a dotenv file -- there is no way
    to spell None there. The service shipped its own `.env.example` with
    exactly that line and then crashed on it, which is the worst possible first
    impression.
    """
    from settlement_planner.service.config import PlannerSettings

    monkeypatch.setenv("PIPELINE_PLANNER_DEFAULT_TOKEN_BUDGET", "")
    monkeypatch.setenv("PIPELINE_PLANNER_DATABASE_PATH", "")

    resolved = PlannerSettings(_env_file=None, data_dir=tmp_path)

    assert resolved.default_token_budget is None
    assert resolved.database_path is None
    assert resolved.resolved_database_path() == tmp_path / "planner.sqlite3"


async def test_a_real_budget_still_parses(tmp_path, monkeypatch):
    from settlement_planner.service.config import PlannerSettings

    monkeypatch.setenv("PIPELINE_PLANNER_DEFAULT_TOKEN_BUDGET", "50000")
    assert PlannerSettings(_env_file=None, data_dir=tmp_path).default_token_budget == 50_000


# ---------------------------------------------------------- abstract planning


@pytest.fixture
def composing_app(settings):
    """An app whose planning model is canned. No key, no network, no spend."""
    from settlement_planner.composer import EXAMPLE_PROGRAM
    from settlement_planner.llm import StaticLlm

    return create_app(settings, llm=StaticLlm([EXAMPLE_PROGRAM]), run_orchestrator=False)


@pytest.fixture
async def composing_client(composing_app):
    async with AsyncClient(
        transport=ASGITransport(app=composing_app), base_url="http://planner"
    ) as http:
        async with composing_app.router.lifespan_context(composing_app):
            yield http


async def compose(client, plan_id, prompt="a fishing village", **body) -> dict:
    response = await client.post(
        f"/api/plans/{plan_id}/compose", json={"prompt": prompt, **body}
    )
    assert response.status_code == 200, response.text
    return response.json()


async def test_composing_fills_an_empty_plan_and_places_everything(composing_client):
    plan_id = (await make_settlement(composing_client))["plan"]["id"]

    result = await compose(composing_client, plan_id)

    assert len(result["plan"]["plots"]) == 5
    assert result["unplaced"] == []
    assert all(plot["placed"] for plot in result["plan"]["plots"])
    # The districts the model declared survive onto the plots, which is what
    # lets the map and the next revision say why a building is where it is.
    assert set(result["plan"]["zones"]) == {"harbour", "market", "outskirts"}
    assert result["program"]["roads"]["surface"] == "minecraft:gravel"


async def test_a_composed_plot_keeps_the_anchor_its_relations_resolved_to(composing_client):
    plan_id = (await make_settlement(composing_client))["plan"]["id"]
    await compose(composing_client, plan_id)

    plots = {p["key"]: p for p in (await read_plan(composing_client, plan_id))["plots"]}

    # "near the market square" became a coordinate here and nowhere else.
    assert plots["smithy"]["anchor"] == list(plots["market-square"]["centre"])
    assert plots["smithy"]["zone"] == "market"
    assert plots["smithy"]["kind"] == "building"


async def test_composing_charges_the_plan_and_the_budget_sees_it(composing_client, composing_app):
    """A composition is an LLM call charged to the plan it planned."""
    plan_id = (await make_settlement(composing_client))["plan"]["id"]
    store = composing_app.state.store

    await compose(composing_client, plan_id)
    records = await store.compositions(plan_id)

    assert len(records) == 1
    assert records[0].plots == 5
    assert records[0].zones == 3
    assert records[0].program_key
    # StaticLlm spends nothing and says so; the sum stays zero but arrives
    # through the same path a paid call takes.
    assert await store.plan_token_usage(plan_id) == (0, 0)


async def test_the_whole_program_is_kept_for_reading_afterwards(composing_client, composing_app):
    import json

    plan_id = (await make_settlement(composing_client))["plan"]["id"]
    await compose(composing_client, plan_id)
    store = composing_app.state.store

    record = (await store.compositions(plan_id))[0]
    stored = json.loads(store.blobs.get(record.program_key))

    assert stored["program"]["plots"]
    assert stored["systemPrompt"] and stored["userPrompt"]
    assert stored["programVersion"] >= 1


async def test_the_program_panel_can_read_back_the_reasoning(composing_client):
    """The plots carry the outcome; only the program carries the why."""
    plan_id = (await make_settlement(composing_client))["plan"]["id"]
    await compose(composing_client, plan_id)

    payload = (await composing_client.get(f"/api/plans/{plan_id}/compositions")).json()

    assert len(payload["compositions"]) == 1
    entry = payload["compositions"][0]
    assert entry["prompt"] == "a fishing village"
    assert entry["model"] == "static"
    assert entry["tokens"]["total"] == 0
    assert entry["repaired"] is False

    program = entry["program"]
    assert program["style"]
    # The zone declarations, which is the thing a plot row cannot show: not
    # where the harbour is, but that it was asked for at the water's edge.
    harbour = next(zone for zone in program["zones"] if zone["id"] == "harbour")
    assert harbour["feature"] == "water_edge"
    outskirts = next(zone for zone in program["zones"] if zone["id"] == "outskirts")
    assert (outskirts["near"], outskirts["distance"]) == ("market", "far")
    # And the relations each building was placed by.
    cottage = next(wish for wish in program["plots"] if wish["key"] == "cottage-1")
    assert cottage["between"] == ["market-square", "net-loft"]

    # Both prompts, because a composition that came out strange is read later.
    assert "SITE" in entry["systemPrompt"]
    assert "fishing village" in entry["userPrompt"]
    # Declarations are read against their outcome, derived from the plots so a
    # count can never disagree with the rows it describes.
    assert payload["zoneCounts"]["harbour"] == 1
    assert payload["zoneCounts"]["market"] == 2


async def test_a_hand_made_plan_has_no_program_rather_than_an_error(client):
    plan_id = (await make_settlement(client))["plan"]["id"]
    await add_plot(client, plan_id, "hall")

    payload = (await client.get(f"/api/plans/{plan_id}/compositions")).json()

    assert payload == {"compositions": [], "zoneCounts": {}}


async def test_a_composition_whose_program_blob_is_gone_still_reports_its_cost(
    composing_client, composing_app
):
    """The row is the ledger and outlives the blob."""
    plan_id = (await make_settlement(composing_client))["plan"]["id"]
    await compose(composing_client, plan_id)
    store = composing_app.state.store
    record = (await store.compositions(plan_id))[0]
    store.blobs.delete(record.program_key)

    entry = (await composing_client.get(f"/api/plans/{plan_id}/compositions")).json()[
        "compositions"
    ][0]

    assert entry["program"] is None
    assert entry["plots"] == 5
    assert entry["tokens"]["total"] == 0


async def test_composing_again_replaces_proposals_but_keeps_what_was_built(
    composing_client, composing_app
):
    plan_id = (await make_settlement(composing_client))["plan"]["id"]
    await compose(composing_client, plan_id)
    store = composing_app.state.store

    # Take one plot all the way to applied: that is the state meaning "it
    # exists in the world", and therefore "its geometry is history".
    standing = next(p for p in await store.plots(plan_id) if p.key == "market-square")
    for target in (
        PlotStatus.QUEUED,
        PlotStatus.GENERATING,
        PlotStatus.PREVIEW,
        PlotStatus.APPLIED,
    ):
        standing = standing.with_status(target)
    await store.update_plot(standing)

    again = await compose(composing_client, plan_id, prompt="a bigger village")

    keys = [plot["key"] for plot in again["plan"]["plots"]]
    assert keys[0] == "market-square"
    assert keys.count("market-square") == 1
    # The composed copy of the same key was suffixed rather than refused.
    assert "market-square-2" in keys
    assert again["plan"]["plots"][0]["status"] == "applied"


async def test_a_composed_building_can_be_placed_against_one_that_stands(settings):
    """The prompt offers standing buildings as things to point at."""
    from settlement_planner.llm import StaticLlm

    extension = {
        "plots": [
            {"key": "granary", "prompt": "a granary", "size": [10, 8, 10], "near": ["chapel"]}
        ]
    }
    app = create_app(settings, llm=StaticLlm([extension]), run_orchestrator=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            plan_id = (await make_settlement(http))["plan"]["id"]
            chapel = await add_plot(http, plan_id, "chapel", size=[12, 10, 12])

            result = await compose(http, plan_id, replace=False)

    plots = {plot["key"]: plot for plot in result["plan"]["plots"]}
    assert plots["granary"]["anchor"] == chapel["centre"]
    assert plots["granary"]["placed"]


async def test_extending_keeps_the_proposals_that_are_already_there(composing_client):
    plan_id = (await make_settlement(composing_client))["plan"]["id"]
    await add_plot(composing_client, plan_id, "chapel")

    result = await compose(composing_client, plan_id, replace=False)

    keys = [plot["key"] for plot in result["plan"]["plots"]]
    assert keys[0] == "chapel"
    assert len(keys) == 6


async def test_a_released_plan_cannot_be_composed_into(composing_client):
    plan_id = (await make_settlement(composing_client))["plan"]["id"]
    await compose(composing_client, plan_id)
    assert (await composing_client.post(f"/api/plans/{plan_id}/release")).status_code == 200

    refused = await composing_client.post(
        f"/api/plans/{plan_id}/compose", json={"prompt": "more houses"}
    )

    assert refused.status_code == 409
    assert "revision" in refused.text


async def test_without_a_survey_composing_says_so_rather_than_guessing(
    composing_client, composing_app
):
    created = await make_settlement(composing_client)
    store = composing_app.state.store
    settlement = await store.settlement(created["settlement"]["id"])
    settlement.terrain_key = None
    await store.update_settlement(settlement)

    refused = await composing_client.post(
        f"/api/plans/{created['plan']['id']}/compose", json={"prompt": "a village"}
    )

    assert refused.status_code == 409
    assert "survey" in refused.text


async def test_an_unusable_reply_still_records_what_it_cost(settings):
    """The tokens are spent before anyone knows the answer is unusable."""
    from settlement_planner.llm import StaticLlm

    broken = {"plots": [{"key": "a", "prompt": "p", "size": [1, 1, 1]}]}
    app = create_app(settings, llm=StaticLlm([broken]), run_orchestrator=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            plan_id = (await make_settlement(http))["plan"]["id"]

            failed = await http.post(
                f"/api/plans/{plan_id}/compose", json={"prompt": "a village"}
            )

            assert failed.status_code == 502
            assert failed.json()["detail"]["error"] == "program_invalid"
            # Recorded even though nothing was planned.
            assert len(await app.state.store.compositions(plan_id)) == 1
            # And the plan is untouched rather than half-composed.
            assert (await read_plan(http, plan_id))["plots"] == []


async def test_an_unreachable_model_is_a_bad_gateway_not_a_crash(settings):
    from settlement_planner.llm import LlmError

    class Dead:
        def complete(self, **kwargs):
            raise LlmError("planner LLM request failed: ConnectError: refused")

    app = create_app(settings, llm=Dead(), run_orchestrator=False)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            plan_id = (await make_settlement(http))["plan"]["id"]
            failed = await http.post(
                f"/api/plans/{plan_id}/compose", json={"prompt": "a village"}
            )
    assert failed.status_code == 502
    assert "could not be reached" in failed.text


async def test_with_no_model_configured_the_planner_still_works_by_hand(client):
    """An unconfigured composer is a missing feature, not a broken service."""
    plan_id = (await make_settlement(client))["plan"]["id"]

    refused = await client.post(f"/api/plans/{plan_id}/compose", json={"prompt": "a village"})

    assert refused.status_code == 503
    assert refused.json()["detail"]["error"] == "composer_not_configured"
    assert "OPENAI_API_KEY" in refused.json()["detail"]["message"]
    # And the ordinary path is unaffected.
    assert (await add_plot(client, plan_id, "hall"))["placed"]


async def test_a_composed_plan_releases_like_a_hand_made_one(composing_client):
    plan_id = (await make_settlement(composing_client))["plan"]["id"]
    await compose(composing_client, plan_id)

    released = await composing_client.post(f"/api/plans/{plan_id}/release")

    assert released.status_code == 200
    assert released.json()["plan"]["statusCounts"]["queued"] == 5


def test_a_new_plans_materials_level_follows_who_places_the_blocks(tmp_path):
    """Agents gather every block by hand; a placement by command costs nothing.

    There is no setting for the level: it is the plan's, switched on the page.
    A setting of the process meant a restart for every settlement that wanted
    the other one (the owner, 2026-11-29).
    """
    from settlement_planner.service.config import PlannerSettings

    def level(**values) -> str:
        return PlannerSettings(_env_file=None, data_dir=tmp_path, **values).default_materials()

    assert level() == "any"
    assert level(placement="world") == "any"
    assert level(placement="agents") == "survival"
    assert "materials" not in PlannerSettings.model_fields


async def test_the_materials_level_is_the_plans_and_is_switched_without_a_restart(client):
    created = (
        await client.post(
            "/api/settlements",
            json={"name": "Shore", "origin": [0, 0], "size": [64, 64], "source": "flat"},
        )
    ).json()
    plan = created["plan"]
    # Admin mode, the default of the tests: every block.
    assert plan["materials"] == "any"

    switched = await client.patch(f"/api/plans/{plan['id']}", json={"materials": "survival"})
    assert switched.status_code == 200, switched.text
    assert switched.json()["plan"]["materials"] == "survival"
    assert (await client.get(f"/api/plans/{plan['id']}")).json()["plan"]["materials"] == "survival"

    # Not geometry, so a released plan may still be switched: it holds for the next draft.
    await client.post(
        f"/api/plans/{plan['id']}/plots", json={"key": "hut", "prompt": "a hut", "size": [8, 6, 8]}
    )
    assert (await client.post(f"/api/plans/{plan['id']}/release")).status_code == 200
    back = await client.patch(f"/api/plans/{plan['id']}", json={"materials": "any"})
    assert back.status_code == 200 and back.json()["plan"]["materials"] == "any"
    await client.patch(f"/api/plans/{plan['id']}", json={"materials": "survival"})

    # A revision is the same settlement and keeps the level its parent was switched to.
    revision = await client.post(
        f"/api/settlements/{created['settlement']['id']}/plans", json={"from_plan_id": plan["id"]}
    )
    assert revision.status_code == 201, revision.text
    assert revision.json()["plan"]["materials"] == "survival"

    refused = await client.patch(f"/api/plans/{plan['id']}", json={"materials": "rare"})
    assert refused.status_code == 422
    health = (await client.get("/api/health")).json()
    assert health["placement"] == "world" and health["defaultMaterials"] == "any"


async def test_the_composer_is_told_the_level_of_the_plan_it_composes(composing_app, composing_client):
    """Switched on the page, the level reaches the model that writes the buildings' prompts."""
    plan_id = (await make_settlement(composing_client))["plan"]["id"]
    llm = composing_app.state.llm

    await compose(composing_client, plan_id)
    assert "MATERIALS" not in llm.prompts[-1][0]

    await composing_client.patch(f"/api/plans/{plan_id}", json={"materials": "survival"})
    await compose(composing_client, plan_id)
    assert "11. MATERIALS" in llm.prompts[-1][0]
