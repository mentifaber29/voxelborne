"""Live updates for the planner UI.

A deliberately small SSE layer. The sibling inference service keeps its events
in SQLite because a lost event there can strand a job; here every event
describes state that is already a row, so the durable thing is the row and this
is only a nudge to come and look at it. A client that misses events reconnects
and refetches; the REST endpoints stay the source of truth.

The bounded replay buffer exists for the ordinary case -- a browser tab that
reconnects a second later should not have to refetch the world -- not as a
guarantee. ``Last-Event-ID`` older than the buffer gets a ``resync`` event,
which tells the UI to reload rather than letting it believe it is up to date.
"""
from __future__ import annotations

import asyncio
import json
from collections import deque
from dataclasses import dataclass
from typing import Any, AsyncIterator


@dataclass(frozen=True)
class Event:
    id: int
    type: str
    data: dict[str, Any]

    def encode(self) -> str:
        """One SSE frame."""
        payload = json.dumps(self.data, separators=(",", ":"))
        return f"id: {self.id}\nevent: {self.type}\ndata: {payload}\n\n"


class EventBus:
    """Fan-out to every connected UI, with a short replay window."""

    def __init__(self, *, history: int = 512, queue_size: int = 256) -> None:
        self._history: deque[Event] = deque(maxlen=history)
        self._subscribers: set[asyncio.Queue[Event]] = set()
        self._next_id = 1
        self._queue_size = queue_size

    @property
    def last_event_id(self) -> int:
        return self._next_id - 1

    def publish(self, event_type: str, data: dict[str, Any] | None = None) -> Event:
        event = Event(id=self._next_id, type=event_type, data=dict(data or {}))
        self._next_id += 1
        self._history.append(event)
        for queue in list(self._subscribers):
            try:
                queue.put_nowait(event)
            except asyncio.QueueFull:
                # A subscriber too slow to keep up is dropped from this event
                # rather than allowed to stall the publisher. It will notice the
                # id gap and resync -- back pressure from one stuck browser tab
                # must not block a settlement run.
                pass
        return event

    def replay(self, after_id: int | None) -> tuple[list[Event], bool]:
        """Buffered events after ``after_id``, and whether the gap was too big."""
        if after_id is None:
            return ([], False)
        if not self._history:
            return ([], after_id < self.last_event_id)
        oldest = self._history[0].id
        if after_id + 1 < oldest:
            return ([], True)
        return ([event for event in self._history if event.id > after_id], False)

    async def stream(
        self, *, last_event_id: int | None = None, heartbeat: float = 15.0
    ) -> AsyncIterator[str]:
        """SSE frames for one client, until it disconnects."""
        queue: asyncio.Queue[Event] = asyncio.Queue(maxsize=self._queue_size)
        self._subscribers.add(queue)
        try:
            # Tells the browser how long to wait before reconnecting, and gives
            # a proxy something to flush immediately.
            yield "retry: 1000\n\n"
            buffered, gap = self.replay(last_event_id)
            if gap:
                yield Event(
                    id=self.last_event_id,
                    type="resync",
                    data={"reason": "event history no longer covers this cursor"},
                ).encode()
            for event in buffered:
                yield event.encode()
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=heartbeat)
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
                    continue
                yield event.encode()
        finally:
            self._subscribers.discard(queue)

    @property
    def subscriber_count(self) -> int:
        return len(self._subscribers)


__all__ = ["Event", "EventBus"]
