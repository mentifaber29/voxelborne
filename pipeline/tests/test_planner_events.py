"""The SSE bus: fan-out, replay and the honesty of the resync signal."""
from __future__ import annotations

import asyncio
import json

import pytest

from settlement_planner.service.events import Event, EventBus


def test_an_event_encodes_as_one_sse_frame():
    frame = Event(id=7, type="plan.updated", data={"planId": "plan_1"}).encode()

    assert frame == 'id: 7\nevent: plan.updated\ndata: {"planId":"plan_1"}\n\n'


def test_ids_are_monotonic_from_one():
    bus = EventBus()

    first = bus.publish("a")
    second = bus.publish("b")

    assert (first.id, second.id) == (1, 2)
    assert bus.last_event_id == 2


def test_replay_returns_only_what_the_client_has_not_seen():
    bus = EventBus()
    for index in range(5):
        bus.publish("tick", {"index": index})

    events, gap = bus.replay(3)

    assert [event.id for event in events] == [4, 5]
    assert gap is False


def test_a_cursor_older_than_the_buffer_asks_for_a_resync():
    bus = EventBus(history=4)
    for index in range(10):
        bus.publish("tick", {"index": index})

    events, gap = bus.replay(2)

    # Silently sending the four events it still has would leave the client
    # believing it is up to date when it has missed four others. Saying so is
    # the only safe answer.
    assert events == []
    assert gap is True


def test_a_fresh_client_gets_no_replay():
    bus = EventBus()
    bus.publish("tick")

    assert bus.replay(None) == ([], False)


async def test_a_subscriber_receives_events_published_after_it_connected():
    bus = EventBus()
    frames: list[str] = []

    async def consume():
        async for frame in bus.stream(heartbeat=5.0):
            frames.append(frame)

    task = asyncio.create_task(consume())
    await asyncio.sleep(0)
    while bus.subscriber_count == 0:
        await asyncio.sleep(0)

    bus.publish("plan.updated", {"planId": "plan_1"})
    await asyncio.sleep(0.05)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert frames[0] == "retry: 1000\n\n"
    body = "".join(frames)
    assert "event: plan.updated" in body
    assert json.loads(body.split("data: ")[1].split("\n")[0]) == {"planId": "plan_1"}


async def test_a_disconnected_subscriber_is_forgotten():
    bus = EventBus()

    async def consume():
        async for _ in bus.stream(heartbeat=5.0):
            pass

    task = asyncio.create_task(consume())
    while bus.subscriber_count == 0:
        await asyncio.sleep(0)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert bus.subscriber_count == 0


async def test_a_stalled_subscriber_never_blocks_the_publisher():
    bus = EventBus(queue_size=2)

    async def consume():
        async for _ in bus.stream(heartbeat=5.0):
            # Connect and then never drain: a browser tab that stopped reading.
            await asyncio.sleep(3600)

    task = asyncio.create_task(consume())
    while bus.subscriber_count == 0:
        await asyncio.sleep(0)

    # A settlement run must not stall because one UI stopped listening; the
    # dropped events show up as an id gap and the client resyncs.
    for index in range(50):
        bus.publish("tick", {"index": index})

    assert bus.last_event_id == 50
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task


async def test_the_stream_emits_a_heartbeat_when_nothing_happens():
    bus = EventBus()
    frames: list[str] = []

    async def consume():
        async for frame in bus.stream(heartbeat=0.01):
            frames.append(frame)

    task = asyncio.create_task(consume())
    await asyncio.sleep(0.08)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    # Comments keep an idle connection alive through anything that times out
    # silent sockets, without looking like an event to the client.
    assert any(frame == ": ping\n\n" for frame in frames)
