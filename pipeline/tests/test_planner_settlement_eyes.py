"""eyes1: a settlement an agent asked for is read through that agent's own bots.

Before, only a town's district had a channel (ct1). Every other settlement was
read through the one world API at one address: one bot's loaded chunks, served
by the first agent that held the port. A second agent that builds, in the same
world or in another, had its settlement surveyed from the first one's bot.
"""
from __future__ import annotations

import asyncio

import pytest
from httpx import ASGITransport, AsyncClient

from settlement_planner.llm import StaticLlm
from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings
from settlement_planner.service.terrain_io import decode_terrain
from settlement_planner.site import Terrain

CHANNEL = "agent:leo@00000000deadbeef"


@pytest.fixture
def settings(tmp_path) -> PlannerSettings:
    return PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents", world_relay_timeout_seconds=0.3)


class OneWorld:
    """The one world API of the process: it says when it was asked."""

    def __init__(self) -> None:
        self.asked: list[tuple] = []

    def terrain(self, origin, size, *, dimension="minecraft:overworld"):
        self.asked.append((tuple(origin), tuple(size), dimension))
        return Terrain.flat(tuple(size), height=64, origin=tuple(origin))


def planner(settings, world=None):
    return create_app(settings, llm=StaticLlm([{}], repeat_last=False), run_orchestrator=False, world_client=world)


def eyes_of(http, channel: str, height: int, asked: list[dict]):
    """An agent's side of the relay: fetches this channel's questions and answers with flat ground."""

    async def loop() -> None:
        while True:
            question = (await http.get(f"/api/world-relay/{channel}/next", params={"agent": "Leo", "wait": 5})).json()["question"]
            if question is None:
                continue
            asked.append(question)
            p = question["payload"]
            sx, sz = int(p["sizeX"]), int(p["sizeZ"])
            body = {
                "origin": [int(p["x"]), int(p["z"])],
                "size": [sx, sz],
                "surface": [[height] * sz for _ in range(sx)],
                "water": [[False] * sz for _ in range(sx)],
                "editable": [[True] * sz for _ in range(sx)],
            }
            await http.post(f"/api/world-relay/answers/{question['id']}", json={"status": 200, "body": body})

    return asyncio.create_task(loop())


BODY = {"name": "Leo's settlement", "origin": [400, -200], "size": [48, 40], "source": "world"}


async def test_a_settlement_that_names_a_channel_is_surveyed_by_its_agent_and_keeps_the_channel(settings):
    world = OneWorld()
    app = planner(settings, world)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            asked: list[dict] = []
            task = eyes_of(http, CHANNEL, 71, asked)
            try:
                made = await http.post("/api/settlements", json=BODY | {"world_channel": CHANNEL})
            finally:
                task.cancel()
            assert made.status_code == 201, made.text
            # The question is the world API's own request, left under the agent's channel.
            assert [q["path"] for q in asked] == ["/world/terrain"] and asked[0]["method"] == "GET"
            assert [asked[0]["payload"][k] for k in ("x", "z", "sizeX", "sizeZ")] == [400, -200, 48, 40]
            # The one world API was not asked: it is another agent's bot, perhaps in another world.
            assert world.asked == []
            settlement = await app.state.store.settlement(made.json()["settlement"]["id"])
            assert settlement.world_channel == CHANNEL
            # An agent reads it there: whose world a settlement is, and where to answer for one it goes on with.
            assert made.json()["settlement"]["worldChannel"] == CHANNEL
            listed = (await http.get("/api/settlements")).json()["settlements"]
            assert [s["worldChannel"] for s in listed] == [CHANNEL]
            terrain = decode_terrain(app.state.store.blobs.get(settlement.terrain_key))
            assert terrain.shape == (48, 40) and int(terrain.surface[5, 5]) == 71
            # And it is kept: a planner started again reads it from its store.
            again = await app.state.store.settlement(settlement.id)
            assert again.world_channel == CHANNEL


async def test_a_settlement_with_no_channel_is_read_through_the_one_world_api_as_before(settings):
    world = OneWorld()
    app = planner(settings, world)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            made = await http.post("/api/settlements", json=BODY)
            assert made.status_code == 201, made.text
            assert world.asked == [((400, -200), (48, 40), "minecraft:overworld")]
            settlement = await app.state.store.settlement(made.json()["settlement"]["id"])
            assert settlement.world_channel is None
            assert made.json()["settlement"]["worldChannel"] is None


async def test_a_channel_nobody_reads_fails_with_whose_bots_read_it_and_leaves_nothing(settings):
    world = OneWorld()
    app = planner(settings, world)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            made = await http.post("/api/settlements", json=BODY | {"world_channel": CHANNEL})
            assert made.status_code == 502, made.text
            detail = made.json()["detail"]
            assert "could not survey the world" in detail and "no agent fetched it" in detail
            assert "the bots of the agent that asked for this settlement" in detail
            assert "site manager" not in detail
            # It did not fall back to another agent's world, and nothing is left behind.
            assert world.asked == []
            assert (await http.get("/api/settlements")).json()["settlements"] == []


async def test_only_the_live_world_has_a_reader_to_choose(settings):
    app = planner(settings, OneWorld())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            made = await http.post("/api/settlements", json=BODY | {"source": "flat", "world_channel": CHANNEL})
            assert made.status_code == 201, made.text
            settlement = await app.state.store.settlement(made.json()["settlement"]["id"])
            assert settlement.world_channel is None
            # A name that is no channel's is refused, not stored.
            for bad in ["agent:leo/../x", "agent leo", "a" * 161]:
                refused = await http.post("/api/settlements", json=BODY | {"world_channel": bad})
                assert refused.status_code == 422, bad


async def test_such_a_settlement_is_read_again_through_its_agent_and_says_so_when_it_is_gone(settings):
    app = planner(settings, OneWorld())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            asked: list[dict] = []
            task = eyes_of(http, CHANNEL, 71, asked)
            try:
                made = await http.post("/api/settlements", json=BODY | {"world_channel": CHANNEL})
                sid = made.json()["settlement"]["id"]
            finally:
                task.cancel()
            await asyncio.sleep(0)
            lower = eyes_of(http, CHANNEL, 66, asked)
            try:
                again = await http.post(f"/api/settlements/{sid}/resurvey")
            finally:
                lower.cancel()
            assert again.status_code == 200, again.text
            settlement = await app.state.store.settlement(sid)
            assert int(decode_terrain(app.state.store.blobs.get(settlement.terrain_key)).surface[5, 5]) == 66
            assert len(asked) == 2

            # Nobody listens any more: said at once, in a settlement's words.
            app.state.world_relay._seen.clear()
            gone = await http.post(f"/api/settlements/{sid}/resurvey")
            assert gone.status_code == 409, gone.text
            assert gone.json()["detail"] == "no agent reads this settlement's ground now: the agent that asked for it has to be in the game"


def test_a_districts_words_are_as_before():
    from settlement_planner.service.world_relay import WorldRelay, readers_of
    from settlement_planner.world_client import WorldUnreachable

    assert readers_of("twn_1:market") == "the bots of the site manager that holds this district"
    assert readers_of("ground:MrBob") == "the bots of the site manager that holds this district"
    relay = WorldRelay(timeout_seconds=0.05)
    with pytest.raises(WorldUnreachable) as error:
        relay.ask("twn_1:market", "GET", "/world/terrain", {})
    assert str(error.value) == (
        "the ground of twn_1:market could not be read (/world/terrain): no agent fetched it; it is read through the bots of the"
        " site manager that holds this district"
    )


# ---------------------------------------------------------------- eyes2: the build slots among agents

ANNA = "agent:Anna@world-00000000deadbeef"
LEO = "agent:Leo@world-00000000deadbeef"


async def own_settlement(http, channel: str, origin: tuple[int, int], plots: int) -> str:
    """A settlement an agent asked for, surveyed through its channel, its plan released with this many plots."""
    task = eyes_of(http, channel, 64, [])
    try:
        made = await http.post("/api/settlements", json={"name": channel, "origin": list(origin), "size": [96, 96], "source": "world", "world_channel": channel})
    finally:
        task.cancel()
    assert made.status_code == 201, made.text
    plan_id = made.json()["plan"]["id"]
    for index in range(plots):
        added = await http.post(f"/api/plans/{plan_id}/plots", json={"key": f"hut-{index}", "prompt": "a hut", "size": [8, 6, 8]})
        assert added.status_code == 201, added.text
    released = await http.post(f"/api/plans/{plan_id}/release")
    assert released.status_code == 200, released.text
    return plan_id


def shared(tmp_path, slots: int):
    settings = PlannerSettings(_env_file=None, data_dir=tmp_path / "planner", placement="agents", max_parallel_builds=slots, world_relay_timeout_seconds=0.3)
    return planner(settings)


async def claims(orchestrator, plans: dict[str, str], count: int) -> list[str]:
    return [plans[(await orchestrator._claim())[1].id] for _ in range(count)]


async def test_the_build_slots_are_shared_among_the_agents_whose_settlements_are_built(tmp_path):
    """The trial of 2026-12-15: the first agent's buildings held every slot while their packages waited for a builder."""
    app = shared(tmp_path, 4)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            orchestrator = app.state.orchestrator
            orchestrator.channel_listening = lambda channel: True
            plans = {await own_settlement(http, ANNA, (0, 0), 5): "Anna"}
            # Alone, an agent has every slot, as before.
            assert await claims(orchestrator, plans, 2) == ["Anna", "Anna"]
            plans[await own_settlement(http, LEO, (1000, 0), 5)] = "Leo"
            # Four slots among two agents: the second one's buildings are begun while the first one's wait.
            assert await claims(orchestrator, plans, 2) == ["Leo", "Leo"]
            assert await orchestrator._claim() is None


async def test_agents_take_turns_at_the_slots_from_the_start(tmp_path):
    app = shared(tmp_path, 6)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            orchestrator = app.state.orchestrator
            orchestrator.channel_listening = lambda channel: True
            plans = {await own_settlement(http, ANNA, (0, 0), 5): "Anna", await own_settlement(http, LEO, (1000, 0), 5): "Leo"}
            # The one with the fewest at work is next, the older settlement where they are even; three each of six.
            assert await claims(orchestrator, plans, 6) == ["Anna", "Leo", "Anna", "Leo", "Anna", "Leo"]
            assert await orchestrator._claim() is None


async def test_a_settlement_whose_agent_is_away_holds_no_slot_and_is_not_tried(tmp_path):
    """Before, the oldest plan's plot was claimed first whoever read its ground: each try a worker waiting for nobody."""
    app = shared(tmp_path, 4)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            orchestrator = app.state.orchestrator
            there = {ANNA: False, LEO: True}
            orchestrator.channel_listening = lambda channel: there[channel]
            plans = {await own_settlement(http, ANNA, (0, 0), 3): "Anna", await own_settlement(http, LEO, (1000, 0), 5): "Leo"}
            # Anna's settlement is the older one and she is not in the game: Leo has every slot.
            assert await claims(orchestrator, plans, 4) == ["Leo", "Leo", "Leo", "Leo"]
            assert await orchestrator._claim() is None
            # She is back: her share is two of four, and none of it is taken yet.
            there[ANNA] = True
            assert await claims(orchestrator, plans, 2) == ["Anna", "Anna"]
            assert await orchestrator._claim() is None


async def test_one_agents_settlements_are_built_the_older_first(tmp_path):
    app = shared(tmp_path, 4)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            orchestrator = app.state.orchestrator
            orchestrator.channel_listening = lambda channel: True
            plans = {await own_settlement(http, ANNA, (0, 0), 3): "first", await own_settlement(http, ANNA, (1000, 0), 3): "second"}
            # One agent, two settlements: not in turns, and the agent's slots are the planner's.
            assert await claims(orchestrator, plans, 4) == ["first", "first", "first", "second"]
            assert await orchestrator._claim() is None


async def test_the_relay_says_who_reads_a_channel_to_the_orchestrator(tmp_path):
    app = shared(tmp_path, 4)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            orchestrator = app.state.orchestrator
            assert orchestrator.channel_listening(ANNA) is False
            plans = {await own_settlement(http, ANNA, (0, 0), 2): "Anna"}
            # The survey's fetch was a moment ago: the agent is there.
            assert orchestrator.channel_listening(ANNA) is True
            assert await claims(orchestrator, plans, 1) == ["Anna"]
            assert orchestrator.channel_listening(LEO) is False
