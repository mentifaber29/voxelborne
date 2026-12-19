"""The ground of a district, read by the agents that stand in it (ct1).

The planner reads the world through one world API at one address. That is one
bot's loaded chunks, about 160 blocks round it, and it means the planner has to
reach the agent: a port on the agent's side, an address the planner knows.
Neither holds for a town. Its districts lie hundreds of blocks apart, each with
a site manager's process of its own, and those processes may run in a container,
on a second PC or on a VM (the owner, 2026-11-30: later a manager's process per
machine, all on one server).

So for a district the direction turns round. The planner leaves its question
under the district's **channel** and waits; the manager's process, which talks
to the planner anyway, fetches it, answers it from its bots' chunks with the
same code that serves the world API, and posts the answer back. The questions
and answers are the world API's own (`GET /world/terrain`, `POST
/world/capture`), so nothing about them is new; only who calls whom is.

A question nobody fetches in time is an unreachable world, which the
orchestrator already knows how to wait for: the plot stays queued.

Blocking on purpose: the world client is called from worker threads
(`asyncio.to_thread`), and the fetching side is the event loop's. The two meet
in this object under one lock.
"""
from __future__ import annotations

import asyncio
import secrets
import threading
import time
from collections import deque
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable

from settlement_planner.world_client import WorldClient, WorldUnreachable, world_error

#: The channel of the settlement the running task works on; None: the one world
#: API. Set by the orchestrator round a build, read by :class:`RoutedWorld` and
#: the relay's transport. A context variable, because a build's world calls are
#: a dozen call sites deep and threads started with ``asyncio.to_thread`` carry
#: it along; passing a client down each of them would be the same decision
#: written twelve times.
WORLD_CHANNEL: ContextVar[str | None] = ContextVar("pipeline_world_channel", default=None)

#: eyes1: the channel of a settlement an agent asked for by itself begins so
#: (the agent's side names it: ``agent:<name>@<its world>``). A district's is
#: ``<town id>:<district key>``, the ground round a town's place ``ground:<name>``.
AGENT_CHANNEL = "agent:"


def readers_of(channel: str) -> str:
    """Whose bots read a channel's ground, in the words an agent and the page are told."""
    if channel.startswith(AGENT_CHANNEL):
        return "the bots of the agent that asked for this settlement, which has to be in the game near it"
    return "the bots of the site manager that holds this district"


@dataclass
class Question:
    id: str
    channel: str
    method: str
    path: str
    payload: dict[str, Any]
    asked: float = field(default_factory=time.monotonic)
    done: threading.Event = field(default_factory=threading.Event)
    status: int = 0
    body: dict[str, Any] = field(default_factory=dict)
    fetched_by: str = ""

    def as_json(self) -> dict[str, Any]:
        return {"id": self.id, "method": self.method, "path": self.path, "payload": self.payload}


class WorldRelay:
    """Questions about the ground, kept until an agent fetches and answers them."""

    def __init__(self, *, timeout_seconds: float = 60.0) -> None:
        self.timeout_seconds = float(timeout_seconds)
        self._lock = threading.Lock()
        self._waiting: dict[str, deque[Question]] = {}
        self._out: dict[str, Question] = {}
        self._listeners: dict[str, list[tuple[asyncio.AbstractEventLoop, asyncio.Event]]] = {}
        #: Channel -> when an agent last asked for its questions (monotonic).
        self._seen: dict[str, float] = {}

    # ------------------------------------------------------- the planner's side

    def ask(self, channel: str, method: str, path: str, payload: dict[str, Any], *, timeout: float | None = None) -> dict:
        """Leave a question and wait for its answer. Blocks; call it from a worker thread."""
        question = Question(id=secrets.token_hex(8), channel=channel, method=method, path=path, payload=payload)
        with self._lock:
            self._waiting.setdefault(channel, deque()).append(question)
            listeners = self._listeners.pop(channel, [])
        for loop, event in listeners:
            loop.call_soon_threadsafe(event.set)
        answered = question.done.wait(self.timeout_seconds if timeout is None else timeout)
        with self._lock:
            self._out.pop(question.id, None)
            queue = self._waiting.get(channel)
            if queue and question in queue:
                queue.remove(question)
        if not answered:
            who = f"{question.fetched_by} fetched it and did not answer" if question.fetched_by else "no agent fetched it"
            raise WorldUnreachable(
                f"the ground of {channel} could not be read ({path}): {who}; it is read through {readers_of(channel)}"
            )
        if question.status != 200:
            raise world_error(path, question.status, question.body)
        return question.body

    # --------------------------------------------------------- the agents' side

    async def next(
        self,
        channel: str,
        *,
        agent: str = "",
        wait_seconds: float = 20.0,
        alive: Callable[[], Awaitable[bool]] | None = None,
    ) -> Question | None:
        """The oldest question of a channel, waiting up to ``wait_seconds`` for one.

        ``alive`` says whether the agent that asked still listens. A manager's
        process that ended leaves its fetch waiting here for up to its wait
        time; the question that came then went to nobody, and the planner
        waited its whole timeout for an answer (ct4). Such a fetch takes none.
        """
        deadline = time.monotonic() + max(0.0, wait_seconds)
        while True:
            if alive is not None and not await alive():
                return None
            event = asyncio.Event()
            with self._lock:
                self._seen[channel] = time.monotonic()
                queue = self._waiting.get(channel)
                if queue:
                    question = queue.popleft()
                    question.fetched_by = agent or "an agent"
                    self._out[question.id] = question
                    return question
                self._listeners.setdefault(channel, []).append((asyncio.get_running_loop(), event))
            left = deadline - time.monotonic()
            if left <= 0:
                self._forget(channel, event)
                return None
            try:
                await asyncio.wait_for(event.wait(), timeout=left)
            except asyncio.TimeoutError:
                self._forget(channel, event)
                return None

    def _forget(self, channel: str, event: asyncio.Event) -> None:
        with self._lock:
            kept = [pair for pair in self._listeners.get(channel, []) if pair[1] is not event]
            if kept:
                self._listeners[channel] = kept
            else:
                self._listeners.pop(channel, None)

    def answer(self, question_id: str, status: int, body: dict[str, Any]) -> bool:
        """An agent's answer. False when nobody waits for it any more (it came too late)."""
        with self._lock:
            question = self._out.pop(question_id, None)
        if question is None:
            return False
        question.status = int(status)
        question.body = body if isinstance(body, dict) else {}
        question.done.set()
        return True

    def listening(self, channel: str, *, within_seconds: float = 45.0) -> bool:
        """Whether an agent asked for this channel's questions lately."""
        with self._lock:
            seen = self._seen.get(channel)
        return seen is not None and time.monotonic() - seen <= within_seconds


class RelayTransport:
    """The world client's transport over the relay: the same paths, the other way round."""

    def __init__(self, relay: WorldRelay, channel: str | None = None) -> None:
        self._relay = relay
        self._channel = channel

    def _where(self) -> str:
        channel = self._channel or WORLD_CHANNEL.get()
        if not channel:
            raise WorldUnreachable("no channel is set for this world call")
        return channel

    def get(self, path: str, params: dict[str, Any]) -> dict:
        return self._relay.ask(self._where(), "GET", path, dict(params))

    def post(self, path: str, body: dict[str, Any]) -> dict:
        return self._relay.ask(self._where(), "POST", path, dict(body))


class RoutedWorld:
    """The orchestrator's world: the one world API, or the relay for a settlement that has a channel.

    Chosen per call by :data:`WORLD_CHANNEL`. Every other attribute is the
    default client's, so a test's fake world is used as it is.
    """

    def __init__(self, default: Any, relay: WorldRelay) -> None:
        self._default = default
        self._relayed = WorldClient(RelayTransport(relay))

    def __getattr__(self, name: str) -> Any:
        target = self._relayed if WORLD_CHANNEL.get() else self._default
        return getattr(target, name)


def relayed_world(relay: WorldRelay, channel: str) -> WorldClient:
    """A world client for one channel, for callers outside a build (a district's survey)."""
    return WorldClient(RelayTransport(relay, channel))


__all__ = ["AGENT_CHANNEL", "WORLD_CHANNEL", "Question", "RelayTransport", "RoutedWorld", "WorldRelay", "readers_of", "relayed_world"]
