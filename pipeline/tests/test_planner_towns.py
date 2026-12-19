"""A town planned in districts (ct1), end to end against flat ground and canned models."""
from __future__ import annotations

import asyncio

import pytest
from httpx import ASGITransport, AsyncClient

from settlement_planner.llm import StaticLlm
from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings
from settlement_planner.town_layout import Rect, shared_edge

SIZES = [(8, 7, 9), (9, 7, 8), (11, 8, 11), (7, 6, 7), (10, 8, 12), (8, 7, 8), (12, 9, 10), (9, 8, 9)]


def district_program(prefix: str, buildings: int) -> dict:
    """A settlement program of that many buildings, the first one the focal one."""
    plots = [
        {
            "key": f"{prefix}-square",
            "prompt": f"The {prefix} quarter's open square: a cobblestone plaza with a well and four market stalls of spruce.",
            "size": [16, 6, 16],
            "priority": 10,
            "clearance": 6,
        }
    ]
    for index in range(1, buildings):
        size = SIZES[index % len(SIZES)]
        plots.append(
            {
                "key": f"{prefix}-house-{index}",
                "prompt": f"House {index} of the {prefix} quarter: spruce walls on a cobblestone footing, a steep roof of dark planks.",
                "size": list(size),
                "near": [f"{prefix}-square"] if index % 5 == 0 else [],
            }
        )
    return {
        "style": "Weathered spruce and cobblestone.",
        "plots": plots,
        "roads": {"surface": "minecraft:gravel", "width": 3},
    }


def town_reply(counts: dict[str, int]) -> dict:
    """A town of those districts: the first the heart, the others round it, the last against the second."""
    keys = list(counts)
    sides = ["south", "east", "north", "west"]
    districts = []
    for index, key in enumerate(keys):
        entry = {
            "key": key,
            "title": f"{key.title()} quarter",
            "buildings": counts[key],
            "character": f"The {key} quarter: what a {key} needs, with houses of its workers between.",
        }
        if index:
            if index <= 4:
                entry |= {"near": keys[0], "side": sides[index - 1]}
            else:
                entry |= {"near": keys[1], "side": "east"}
        districts.append(entry)
    return {
        "style": "Weathered spruce and cobblestone, steep roofs of dark planks.",
        "main_road": {"surface": "minecraft:cobblestone", "edge": "minecraft:stone_bricks", "width": 5},
        "districts": districts,
    }


@pytest.fixture
def settings(tmp_path) -> PlannerSettings:
    return PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents")


def planner(settings, replies):
    return create_app(settings, llm=StaticLlm(replies, repeat_last=False), run_orchestrator=False)


async def opened(app):
    http = AsyncClient(transport=ASGITransport(app=app), base_url="http://planner")
    return http


async def make_town(http, counts: dict[str, int], **body) -> dict:
    response = await http.post(
        "/api/towns",
        json={
            "name": "Saltmere",
            "prompt": "A harbour town.",
            "origin": [0, 0],
            "buildings": sum(counts.values()),
            "source": "flat",
            "manager": "MrBob",
            "wait": True,
            **body,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()["town"]


async def plan_district(http, town_id: str, key: str, manager: str = "MrBob") -> dict:
    response = await http.post(f"/api/towns/{town_id}/districts/{key}/plan", json={"manager": manager, "wait": True})
    assert response.status_code == 200, response.text
    town = response.json()["town"]
    district = next(d for d in town["districts"] if d["key"] == key)
    assert district["planning"] == "", district["detail"]
    return town


COUNTS = {"market": 24, "harbour": 34, "craft": 36, "hill": 32, "fields": 30}


async def test_a_town_of_more_than_150_buildings_is_planned_in_districts_end_to_end(settings):
    """The round's case: five districts, each one composition, the main streets met at every gate."""
    replies = [town_reply(COUNTS), *(district_program(key, count) for key, count in COUNTS.items())]
    app = planner(settings, replies)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            llm = app.state.llm
            town = await make_town(http, COUNTS)
            assert town["status"] == "planned"
            assert town["planned"] == 156
            assert [d["key"] for d in town["districts"]] == list(COUNTS)
            assert town["districts"][0]["manager"] == "MrBob"
            assert llm.calls == 1

            for key in COUNTS:
                town = await plan_district(http, town["id"], key)
            # One model call for the town and one for each district, and no more.
            assert llm.calls == 1 + len(COUNTS)

            districts = {d["key"]: d for d in town["districts"]}
            rects = {key: Rect(*d["rect"]) for key, d in districts.items()}
            assert all(d["state"] == "fixed" for d in districts.values())
            # No two districts share ground.
            keys = list(rects)
            for i, first in enumerate(keys):
                for second in keys[i + 1 :]:
                    assert not rects[first].overlaps(rects[second]), (first, second)

            buildings = 0
            road_cells: dict[str, set[tuple[int, int]]] = {}
            for key, district in districts.items():
                plan = (await http.get(f"/api/plans/{district['planId']}")).json()["plan"]
                assert plan["status"] == "released"
                mine = [p for p in plan["plots"] if p["kind"] == "building"]
                buildings += len(mine)
                # Every building stands inside its own district.
                for plot in mine:
                    x, _, z = plot["origin"]
                    assert rects[key].contains((x, z)) and rects[key].contains((x + plot["size"][0] - 1, z + plot["size"][2] - 1)), plot["key"]
                road_cells[key] = {tuple(cell) for p in plan["plots"] if p["kind"] == "road" for cell in p["roadCells"]}
                assert all(rects[key].contains(cell) for cell in road_cells[key]), key
            assert buildings > 150

            # Every gate has two ends that touch, and each end is a cell of its own district's road.
            joints = 0
            for key, district in districts.items():
                for gate in district["gates"]:
                    other = districts[gate["to"]]
                    back = next(g for g in other["gates"] if g["to"] == key)
                    here, there = tuple(gate["cell"]), tuple(back["cell"])
                    assert abs(here[0] - there[0]) + abs(here[1] - there[1]) == 1, (key, gate["to"])
                    assert shared_edge(rects[key], rects[gate["to"]]) is not None
                    assert here in road_cells[key], f"{key}'s main street does not reach its gate to {gate['to']}"
                    assert there in road_cells[gate["to"]]
                    joints += 1
            # The heart has four neighbours: at least those four joints, counted from both sides.
            assert joints >= 8
            assert len(districts["market"]["gates"]) == 4


async def test_the_town_call_is_repaired_once_and_its_numbers_have_to_add_up(settings):
    wrong = town_reply({"market": 10, "harbour": 12})
    right = town_reply({"market": 20, "harbour": 20})
    app = planner(settings, [wrong, right])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, {"market": 20, "harbour": 20})
            assert town["status"] == "planned" and town["planned"] == 40
            # The first answer came to 22 of 40: one repair, and the second answer stands.
            assert app.state.llm.calls == 2


async def test_a_town_whose_answer_stays_wrong_fails_and_says_why(settings):
    wrong = town_reply({"market": 10, "harbour": 12})
    app = planner(settings, [wrong, wrong])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, {"market": 30, "harbour": 30})
            assert town["status"] == "failed"
            assert "asked for 60" in town["detail"]
            response = await http.post(f"/api/towns/{town['id']}/districts/claim", json={"manager": "MrBob"})
            assert response.status_code == 409


async def test_districts_are_given_out_in_town_order_and_held_by_their_manager(settings):
    counts = {"market": 6, "harbour": 6, "craft": 6}
    app = planner(settings, [town_reply(counts), district_program("market", 6)])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts)
            tid = town["id"]

            async def claim(manager: str) -> dict | None:
                response = await http.post(f"/api/towns/{tid}/districts/claim", json={"manager": manager})
                assert response.status_code == 200, response.text
                return response.json()["district"]

            # The agent that asked holds the heart; the others get the next ones, each its own.
            assert (await claim("MrBob"))["key"] == "market"
            assert (await claim("Emma"))["key"] == "harbour"
            assert (await claim("Leo"))["key"] == "craft"
            assert (await claim("Emma"))["key"] == "harbour"
            assert await claim("Nora") is None
            # Another manager's district is not planned by a third.
            refused = await http.post(f"/api/towns/{tid}/districts/harbour/plan", json={"manager": "Leo", "wait": True})
            assert refused.status_code == 409 and "Emma" in refused.text

            # A manager that gives no sign for the hold time loses its district to one without.
            towns = app.state.towns
            async with towns.lock:
                doc = await towns.load(tid)
                doc.district("harbour").seen = "2020-01-01T00:00:00+00:00"
                await towns.save(doc)
            taken = await claim("Nora")
            assert taken["key"] == "harbour" and taken["manager"] == "Nora"
            assert any("took it over from Emma" in note for note in taken["notes"])


async def test_managers_leave_each_other_messages_at_the_planner(settings):
    counts = {"market": 6, "harbour": 6}
    app = planner(settings, [town_reply(counts)])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts)
            tid = town["id"]
            await http.post(f"/api/towns/{tid}/districts/claim", json={"manager": "Emma"})

            sent = await http.post(f"/api/towns/{tid}/messages", json={"from": "MrBob", "to": "Emma", "text": "Three stacks of cobblestone to spare in the chest at (4, 64, 9)."})
            assert sent.status_code == 201 and sent.json()["seq"] == 1
            await http.post(f"/api/towns/{tid}/messages", json={"from": "Emma", "to": "", "text": "The south gate is paved on my side."})
            stranger = await http.post(f"/api/towns/{tid}/messages", json={"from": "MrBob", "to": "Nobody", "text": "hello"})
            assert stranger.status_code == 404 and "Emma" in stranger.text

            for_emma = (await http.get(f"/api/towns/{tid}/messages", params={"to": "Emma"})).json()
            assert [m["text"][:12] for m in for_emma["messages"]] == ["Three stacks"]
            assert for_emma["messages"][0]["from"] == "MrBob" and for_emma["last"] == 2
            # A message to all reaches the others, not its sender; and "after" leaves the read ones out.
            for_bob = (await http.get(f"/api/towns/{tid}/messages", params={"to": "MrBob"})).json()
            assert [m["from"] for m in for_bob["messages"]] == ["Emma"]
            again = (await http.get(f"/api/towns/{tid}/messages", params={"to": "MrBob", "after": for_bob["last"]})).json()
            assert again["messages"] == []


async def test_a_district_grows_for_its_buildings_and_the_sketched_ones_make_room(settings):
    """w14's rule one level up: the area follows the district's buildings."""
    counts = {"market": 4, "harbour": 6}
    # Four buildings were asked for; the composer plans them large: the first guess is too small.
    large = {
        "style": "Stone halls.",
        "plots": [
            {"key": f"hall-{i}", "prompt": f"Great hall {i}: stone brick walls, a slate roof, tall windows.", "size": [30, 12, 30], "priority": 5 - i}
            for i in range(4)
        ],
    }
    app = planner(settings, [town_reply(counts), large])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts)
            before = {d["key"]: Rect(*d["rect"]) for d in town["districts"]}
            town = await plan_district(http, town["id"], "market")
            after = {d["key"]: Rect(*d["rect"]) for d in town["districts"]}
            market = next(d for d in town["districts"] if d["key"] == "market")
            assert after["market"].w > before["market"].w
            assert any("set anew" in note for note in market["notes"])
            assert market["progress"]["plots"] >= 4
            # The harbour was only sketched: it moved out of the way and still lies against the market.
            assert not after["market"].overlaps(after["harbour"])
            assert shared_edge(after["market"], after["harbour"]) is not None
            # One composition, however often the area was set.
            assert app.state.llm.calls == 2


async def test_the_ground_of_a_district_is_read_by_an_agent_that_fetches_the_question(settings):
    """source "agents": the planner calls nobody; the district's manager fetches and answers."""
    counts = {"market": 4, "harbour": 4}
    app = planner(settings, [town_reply(counts), district_program("market", 4)])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts, source="agents")
            tid = town["id"]
            channel = f"{tid}:market"
            asked: list[dict] = []

            async def eyes() -> None:
                """A manager's process: fetch a question, answer it as its world API would."""
                while True:
                    reply = await http.get(f"/api/world-relay/{channel}/next", params={"agent": "MrBob", "wait": 5})
                    question = reply.json()["question"]
                    if question is None:
                        continue
                    asked.append(question)
                    p = question["payload"]
                    sx, sz = int(p["sizeX"]), int(p["sizeZ"])
                    body = {
                        "origin": [int(p["x"]), int(p["z"])],
                        "size": [sx, sz],
                        "surface": [[70] * sz for _ in range(sx)],
                        "water": [[False] * sz for _ in range(sx)],
                        "editable": [[True] * sz for _ in range(sx)],
                    }
                    taken = await http.post(f"/api/world-relay/answers/{question['id']}", json={"status": 200, "body": body})
                    assert taken.json()["taken"] is True

            task = asyncio.create_task(eyes())
            try:
                town = await plan_district(http, tid, "market")
            finally:
                task.cancel()
            market = next(d for d in town["districts"] if d["key"] == "market")
            assert market["state"] == "fixed" and market["eyes"] is True
            assert asked and asked[0]["method"] == "GET" and asked[0]["path"] == "/world/terrain"
            plan = (await http.get(f"/api/plans/{market['planId']}")).json()["plan"]
            assert all(p["origin"][1] >= 60 for p in plan["plots"] if p["kind"] == "building")
            # Its settlement reads the world through its channel from now on.
            settlement = await app.state.store.settlement(market["settlementId"])
            assert settlement.world_channel == channel


async def test_a_district_nobody_reads_the_ground_of_fails_with_what_to_do(tmp_path):
    settings = PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents", world_relay_timeout_seconds=0.2)
    counts = {"market": 4, "harbour": 4}
    app = planner(settings, [town_reply(counts)])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts, source="agents")
            response = await http.post(f"/api/towns/{town['id']}/districts/market/plan", json={"manager": "MrBob", "wait": True})
            market = next(d for d in response.json()["town"]["districts"] if d["key"] == "market")
            assert market["planning"] == "failed"
            assert "no agent fetched it" in market["detail"]
            # Nothing is left behind, and no model was paid for a district without ground.
            assert market["settlementId"] is None and app.state.llm.calls == 1
            assert (await http.get("/api/settlements")).json()["settlements"] == []


# ------------------------------------------------- the orchestrator and districts


async def test_districts_are_drafted_in_turn_not_one_after_the_other(settings):
    """Two teams build two districts at once: neither waits for the other's last house."""
    counts = {"market": 5, "harbour": 5}
    app = planner(settings, [town_reply(counts), district_program("market", 5), district_program("harbour", 5)])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts)
            await plan_district(http, town["id"], "market")
            town = await plan_district(http, town["id"], "harbour", manager="Emma")
            plans = {d["planId"]: d["key"] for d in town["districts"]}
            orchestrator = app.state.orchestrator
            taken = []
            for _ in range(6):
                _, plan, plot = await orchestrator._claim()
                taken.append(plans[plan.id])
            # Oldest plan first would be the market's five, then one of the harbour's.
            assert taken == ["market", "harbour", "market", "harbour", "market", "harbour"]


async def test_a_settlement_that_is_no_district_is_drafted_as_before(settings):
    app = planner(settings, [town_reply({"market": 4, "harbour": 4})])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            plans = []
            for name in ("First", "Second"):
                created = (await http.post("/api/settlements", json={"name": name, "origin": [0, 0], "size": [64, 64], "source": "flat"})).json()
                plan_id = created["plan"]["id"]
                for index in range(3):
                    body = {"key": f"hut-{index}", "prompt": "a hut", "size": [7, 6, 7], "anchor": [12 + 16 * index, 24]}
                    assert (await http.post(f"/api/plans/{plan_id}/plots", json=body)).status_code == 201
                assert (await http.post(f"/api/plans/{plan_id}/release")).status_code == 200
                plans.append(plan_id)
            taken = [(await app.state.orchestrator._claim())[1].id for _ in range(4)]
            assert taken == [plans[0], plans[0], plans[0], plans[1]]


def test_ground_no_bot_has_loaded_is_a_world_to_wait_for():
    from settlement_planner.world_client import WorldApiError, WorldNotLoaded, WorldUnreachable, world_error

    error = world_error("/world/capture", 409, {"error": "not_loaded", "detail": "the chunk at (160, 32) is not loaded"})
    assert isinstance(error, WorldNotLoaded) and isinstance(error, WorldUnreachable)
    assert "(160, 32)" in str(error)
    # Any other refusal is about the request and still fails it.
    other = world_error("/world/capture", 400, {"error": "too_large", "detail": "too many cells"})
    assert type(other) is WorldApiError


async def test_a_plot_whose_ground_is_not_loaded_waits_and_does_not_fail(tmp_path):
    from test_planner_packages import HALL, AgentsWorld, HouseInference, plot_of, released
    from settlement_planner.world_client import WorldNotLoaded

    world = AgentsWorld()
    app = create_app(
        PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents", package_poll_seconds=0.05,
                        terraform_cleanup_halo=2, terraform_tree_capture_halo=2, terraform_canopy_clearance=8),
        world_client=world,
        inference_client=HouseInference(),
        run_orchestrator=False,
    )
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            plan_id, _ = await released(http, [HALL], world=world)

            def away(*args, **kwargs):
                raise WorldNotLoaded("world API /world/capture failed with HTTP 409 (not_loaded): the chunk at (16, 16) is not loaded")

            world.capture = away
            await app.state.orchestrator.run_once()
            plot = await plot_of(http, plan_id, "hall")
            assert plot["status"] == "queued"
            assert "not loaded" in plot["statusDetail"]


async def test_a_districts_buildings_are_drafted_from_ground_its_agents_answer_for(tmp_path):
    """source "agents", through to a work package: every world call of the build goes through the channel."""
    import base64

    from test_planner_packages import AgentsWorld, HouseInference

    world = AgentsWorld()
    counts = {"market": 3, "harbour": 3}
    app = create_app(
        PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents", package_poll_seconds=0.05,
                        terraform_cleanup_halo=2, terraform_tree_capture_halo=2, terraform_canopy_clearance=8),
        # The one world API answers nothing here: whatever reaches it fails the test.
        world_client=object(),
        inference_client=HouseInference(),
        llm=StaticLlm([town_reply(counts), district_program("market", 3)], repeat_last=False),
        run_orchestrator=False,
    )
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts, source="agents")
            channel = f"{town['id']}:market"
            paths: list[str] = []

            def answer(question: dict) -> dict:
                p = question["payload"]
                if question["path"] == "/world/terrain":
                    return world.survey((int(p["x"]), int(p["z"])), (int(p["sizeX"]), int(p["sizeZ"])))
                if question["path"] == "/world/arm":
                    return {"placementEnabled": False, "armed": False, "secondsRemaining": 0, "maxArmSeconds": 0}
                assert question["path"] == "/world/capture", question["path"]
                box = (tuple(p["applyBox"]["min"]), tuple(p["applyBox"]["max"]))
                draft = (tuple(p["draftBox"]["min"]), tuple(p["draftBox"]["max"])) if p.get("draftBox") else None
                got = world.capture(box, draft_box=draft, capture_mode=p["captureMode"])
                body = {
                    "captureMode": got.capture_mode,
                    "applyBox": {"min": list(got.apply_box[0]), "max": list(got.apply_box[1])},
                    "captureBox": {"min": list(got.capture_box[0]), "max": list(got.capture_box[1])},
                    "targetOffset": list(got.target_offset),
                    "targetSize": list(got.target_size),
                    "contextSize": list(got.context_size),
                    "contextMargins": got.context_margins,
                    "schematic": base64.b64encode(got.schematic).decode("ascii"),
                }
                if got.draft_offset is not None:
                    body["draftRegion"] = {"offset": list(got.draft_offset), "size": list(got.draft_size)}
                return body

            async def eyes() -> None:
                while True:
                    question = (await http.get(f"/api/world-relay/{channel}/next", params={"agent": "MrBob", "wait": 5})).json()["question"]
                    if question is None:
                        continue
                    paths.append(question["path"])
                    await http.post(f"/api/world-relay/answers/{question['id']}", json={"status": 200, "body": answer(question)})

            task = asyncio.create_task(eyes())
            try:
                town = await plan_district(http, town["id"], "market")
                market = next(d for d in town["districts"] if d["key"] == "market")
                await app.state.orchestrator.run_once()
                listed = (await http.get("/api/packages", params={"status": "open", "planId": market["planId"]})).json()["packages"]
            finally:
                task.cancel()
            # The first building's ground was captured through the channel, and its first package is out.
            assert "/world/capture" in paths
            assert listed and listed[0]["planId"] == market["planId"]


async def test_a_planner_started_again_says_what_was_cut_off_and_keeps_what_was_released(settings):
    counts = {"market": 4, "harbour": 4}
    app = planner(settings, [town_reply(counts), district_program("market", 4)])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await plan_district(http, (await make_town(http, counts))["id"], "market")
            tid = town["id"]
            market = next(d for d in town["districts"] if d["key"] == "market")
            # The harbour was being planned when the process ended: a draft settlement, nothing released.
            created = (await http.post("/api/settlements", json={"name": "Saltmere: Harbour quarter", "origin": [0, 200], "size": [64, 64], "source": "flat"})).json()
            towns = app.state.towns
            async with towns.lock:
                doc = await towns.load(tid)
                harbour = doc.district("harbour")
                harbour.state, harbour.planning, harbour.manager = "claimed", "running", "Emma"
                harbour.settlement_id, harbour.plan_id = created["settlement"]["id"], created["plan"]["id"]
                await towns.save(doc)

    again = planner(settings, [district_program("harbour", 4)])
    async with AsyncClient(transport=ASGITransport(app=again), base_url="http://planner") as http:
        async with again.router.lifespan_context(again):
            town = (await http.get(f"/api/towns/{tid}")).json()["town"]
            districts = {d["key"]: d for d in town["districts"]}
            # The released district is as it was: its plan, its gates, its manager.
            assert districts["market"]["state"] == "fixed" and districts["market"]["planId"] == market["planId"]
            assert districts["market"]["gates"] == market["gates"]
            # The other says what happened, its draft is gone, and it is still Emma's to ask for again.
            assert districts["harbour"]["planning"] == "failed" and "started again" in districts["harbour"]["detail"]
            assert districts["harbour"]["settlementId"] is None and districts["harbour"]["manager"] == "Emma"
            names = [s["name"] for s in (await http.get("/api/settlements")).json()["settlements"]]
            assert names == ["Saltmere: Market quarter"]
            town = await plan_district(http, tid, "harbour", manager="Emma")
            assert next(d for d in town["districts"] if d["key"] == "harbour")["state"] == "fixed"
            # A manager that asks for a district that is planned gets it as it stands: no second plan.
            calls = again.state.llm.calls
            town = await plan_district(http, tid, "market")
            assert again.state.llm.calls == calls
            assert next(d for d in town["districts"] if d["key"] == "market")["planId"] == market["planId"]


async def test_a_manager_started_again_reads_on_where_it_left_off(settings):
    counts = {"market": 6, "harbour": 6}
    app = planner(settings, [town_reply(counts)])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            tid = (await make_town(http, counts))["id"]
            await http.post(f"/api/towns/{tid}/districts/claim", json={"manager": "Emma"})
            for text in ("one", "two"):
                await http.post(f"/api/towns/{tid}/messages", json={"from": "MrBob", "to": "Emma", "text": text})
            # Emma's process: its first fetch names no number, its next says how far it has read.
            first = (await http.get(f"/api/towns/{tid}/messages", params={"to": "Emma"})).json()
            assert [m["text"] for m in first["messages"]] == ["one", "two"]
            await http.get(f"/api/towns/{tid}/messages", params={"to": "Emma", "after": first["last"]})
            await http.post(f"/api/towns/{tid}/messages", json={"from": "MrBob", "to": "Emma", "text": "three"})
            # The process is started again and knows no number: the town does.
            again = (await http.get(f"/api/towns/{tid}/messages", params={"to": "Emma"})).json()
            assert [m["text"] for m in again["messages"]] == ["three"]


async def test_the_town_call_is_told_the_ground_round_its_place_through_the_askers_eyes(settings):
    """The series of 2026-11-30 planned a quarter into the sea: the town call knew nothing of the ground."""
    counts = {"market": 6, "harbour": 6}
    app = planner(settings, [town_reply(counts)])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            asked: list[dict] = []

            async def eyes() -> None:
                while True:
                    question = (await http.get("/api/world-relay/ground:MrBob/next", params={"agent": "MrBob", "wait": 5})).json()["question"]
                    if question is None:
                        continue
                    asked.append(question["payload"])
                    p = question["payload"]
                    sx, sz, x0 = int(p["sizeX"]), int(p["sizeZ"]), int(p["x"])
                    # Land in the west, the sea from x = 40 east.
                    body = {
                        "origin": [x0, int(p["z"])],
                        "size": [sx, sz],
                        "surface": [[64 if x0 + ix < 40 else 50] * sz for ix in range(sx)],
                        "water": [[x0 + ix >= 40] * sz for ix in range(sx)],
                        "editable": [[True] * sz for _ in range(sx)],
                    }
                    await http.post(f"/api/world-relay/answers/{question['id']}", json={"status": 200, "body": body})

            task = asyncio.create_task(eyes())
            try:
                town = await make_town(http, counts, source="agents", ground_channel="ground:MrBob")
            finally:
                task.cancel()
            assert town["status"] == "planned"
            # One square round the town's place, the heart in its middle third.
            assert [(a["x"], a["z"], a["sizeX"], a["sizeZ"]) for a in asked] == [(-144, -144, 288, 288)]
            system = app.state.llm.prompts[0][0]
            assert "GROUND -- what is known of the ground round the town's place" in system
            lines = {line.split()[0]: line for line in system.splitlines() if line.startswith("  ") and "surveyed 100%" in line}
            assert "open water" in lines["e"] and "water 100%" in lines["e"]
            assert "flat" in lines["w"] and "water 0%" in lines["w"]
            assert "never into a third that is open water" in system


async def test_a_town_is_planned_without_the_ground_when_nobody_answers_for_it(tmp_path):
    settings = PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents", world_relay_timeout_seconds=0.2)
    counts = {"market": 6, "harbour": 6}
    app = planner(settings, [town_reply(counts)])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts, source="agents", ground_channel="ground:MrBob")
            assert town["status"] == "planned"
            assert "GROUND" not in app.state.llm.prompts[0][0]
            # ct4: and it says so, to the agent that asked (the run of 2026-11-30 said nothing, and a quarter stood in the sea).
            assert any("ground round the town's place could not be read" in note and "no agent fetched it" in note for note in town["notes"])


async def test_a_fetch_whose_agent_is_gone_takes_no_question():
    """ct4: a manager's process that ended left its fetch waiting; the next question went to nobody."""
    from settlement_planner.service.world_relay import WorldRelay

    relay = WorldRelay(timeout_seconds=5)
    there = {"gone": True, "here": True}

    async def alive_of(name: str) -> bool:
        return there[name]

    gone = asyncio.create_task(relay.next("ground:MrBob", agent="gone", wait_seconds=5, alive=lambda: alive_of("gone")))
    await asyncio.sleep(0.05)
    there["gone"] = False
    asking = asyncio.create_task(asyncio.to_thread(relay.ask, "ground:MrBob", "GET", "/world/terrain", {"x": 0}, timeout=3))
    assert await asyncio.wait_for(gone, 2) is None
    question = await relay.next("ground:MrBob", agent="here", wait_seconds=2, alive=lambda: alive_of("here"))
    assert question is not None and question.fetched_by == "here"
    assert relay.answer(question.id, 200, {"ok": True})
    assert await asyncio.wait_for(asking, 2) == {"ok": True}


async def test_the_build_slots_are_shared_among_the_managers_at_work(tmp_path):
    """A plot holds its slot while agents build its foundation: the first district must not hold them all."""
    settings = PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents", max_parallel_builds=4)
    counts = {"market": 5, "harbour": 5}
    app = planner(settings, [town_reply(counts), district_program("market", 5), district_program("harbour", 5)])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            # Two managers are said to come. The second has not joined when the first district is planned.
            town = await make_town(http, counts, managers=2)
            town = await plan_district(http, town["id"], "market")
            plans = {d["planId"]: d["key"] for d in town["districts"]}
            orchestrator = app.state.orchestrator
            # Four slots among two managers: the district planned first takes two and leaves two.
            first = [plans[(await orchestrator._claim())[1].id] for _ in range(2)]
            assert first == ["market", "market"]
            assert await orchestrator._claim() is None
            town = await plan_district(http, town["id"], "harbour", manager="Emma")
            plans = {d["planId"]: d["key"] for d in town["districts"]}
            second = [plans[(await orchestrator._claim())[1].id] for _ in range(2)]
            assert second == ["harbour", "harbour"]
            assert await orchestrator._claim() is None


async def test_a_town_keeps_the_owners_builders_and_each_districts_own_store(settings):
    """ct32: what every site manager's process reads in the town, since managers share nothing else."""
    counts = {"market": 3, "harbour": 3}
    app = planner(settings, [town_reply(counts)])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts, builders=3, managers=2)
            assert town["builders"] == 3
            assert all(d["store"] == [] for d in town["districts"])

            said = await http.post(f"/api/towns/{town['id']}/districts/harbour/store", json={"chests": [[60, 64, 3], [60, 64, 5]]})
            assert said.status_code == 200, said.text
            town = (await http.get(f"/api/towns/{town['id']}")).json()["town"]
            stores = {d["key"]: d["store"] for d in town["districts"]}
            assert stores == {"market": [], "harbour": [[60, 64, 3], [60, 64, 5]]}
            assert town["builders"] == 3

            assert (await http.post(f"/api/towns/{town['id']}/districts/nowhere/store", json={"chests": [[1, 2, 3]]})).status_code == 404
            assert (await http.post(f"/api/towns/{town['id']}/districts/harbour/store", json={"chests": [[1, 2]]})).status_code == 400
            # A town whose owner named no number says none.
            other = await make_town(http, counts)
            assert other["builders"] is None


async def test_a_districts_ground_is_read_again_through_its_site_managers_eyes(settings):
    """ct34: `resurvey` asked the one world API, which a town built by agents does not have."""
    from settlement_planner.service.terrain_io import decode_terrain

    counts = {"market": 4, "harbour": 4}
    reply = town_reply(counts) | {"wall": {"material": "minecraft:stone_bricks", "height": 5}}
    app = planner(settings, [reply, district_program("market", 4)])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts, source="agents")
            tid = town["id"]
            channel = f"{tid}:market"
            height = {"y": 70}
            asked: list[dict] = []

            async def eyes() -> None:
                while True:
                    question = (await http.get(f"/api/world-relay/{channel}/next", params={"agent": "MrBob", "wait": 5})).json()["question"]
                    if question is None:
                        continue
                    asked.append(question)
                    p = question["payload"]
                    sx, sz = int(p["sizeX"]), int(p["sizeZ"])
                    body = {
                        "origin": [int(p["x"]), int(p["z"])],
                        "size": [sx, sz],
                        "surface": [[height["y"]] * sz for _ in range(sx)],
                        "water": [[False] * sz for _ in range(sx)],
                        "editable": [[True] * sz for _ in range(sx)],
                    }
                    await http.post(f"/api/world-relay/answers/{question['id']}", json={"status": 200, "body": body})

            task = asyncio.create_task(eyes())
            try:
                town = await plan_district(http, tid, "market")
                market = next(d for d in town["districts"] if d["key"] == "market")
                before = len(asked)
                # The ground is three lower now (somebody dug the district out); read again.
                height["y"] = 67
                again = await http.post(f"/api/settlements/{market['settlementId']}/resurvey")
                assert again.status_code == 200, again.text
                assert again.json()["knownFraction"] == 1.0
            finally:
                task.cancel()
            assert len(asked) == before + 1 and asked[-1]["path"] == "/world/terrain"
            assert [asked[-1]["payload"][k] for k in ("x", "z", "sizeX", "sizeZ")] == market["rect"]
            settlement = await app.state.store.settlement(market["settlementId"])
            terrain = decode_terrain(app.state.store.blobs.get(settlement.terrain_key))
            assert int(terrain.surface[10, 10]) == 67
            # The wall's ring along its edges is still nobody's to reshape (ct19).
            assert not bool(terrain.road_editable[0, 10]) and not bool(terrain.road_editable[2, 10]) and bool(terrain.road_editable[3, 10])

            # With nobody reading its ground, it says so at once.
            refused = await http.post(f"/api/settlements/{market['settlementId']}/resurvey")
            assert refused.status_code in {409, 502}, refused.text


async def test_a_district_with_a_plot_given_up_is_built_and_no_longer_holds_its_manager_or_the_town(settings):
    """ct37: until now one failed plot kept a district "not built" for ever, and its manager with it."""
    from settlement_planner.service.models import PlotStatus

    counts = {"market": 3}
    app = planner(settings, [town_reply(counts), district_program("market", 3)])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            town = await make_town(http, counts)
            town = await plan_district(http, town["id"], "market")
            store = app.state.store
            plots = await store.plots(town["districts"][0]["planId"])
            assert len(plots) >= 3

            async def progress() -> dict:
                view = (await http.get(f"/api/towns/{town['id']}")).json()["town"]
                return view["districts"][0]["progress"] | {"town": view["built"]}

            # One plot still to build: not built.
            for plot in plots[1:]:
                await store.update_plot(plot.with_status(PlotStatus.GENERATING, "").with_status(PlotStatus.PREVIEW, "").with_status(PlotStatus.APPLIED, "built"))
            assert (await progress())["built"] is False
            # Given up by the planner after its tries: the district is built without it, and so is the town.
            lost = plots[0].with_status(PlotStatus.GENERATING, "").with_status(PlotStatus.FAILED, "given up after 3 tries: it names a block the game does not have")
            await store.update_plot(lost)
            now = await progress()
            assert (now["built"], now["ended"], now["failed"], now["givenUp"], now["town"]) == (True, True, 1, [plots[0].key], True)
            # Its manager gets no district back: the town has none left to build.
            claimed = await http.post(f"/api/towns/{town['id']}/districts/claim", json={"manager": "MrBob"})
            assert claimed.status_code == 200 and claimed.json()["district"] is None
