"""The owner's one budget over the agents and the pipeline (round w9).

The agent's control service (``src/control/`` in the parent repository) keeps
the owner's budget: a hard limit in tokens and dollars, counted in one ledger
since the owner last reset it. With ``PIPELINE_PLANNER_OWNER_BUDGET_URL`` set
to that service (``http://127.0.0.1:8770``), the planner

* asks it before every model call it starts (a composition, a building's
  draft): a spent budget keeps the plot queued, as a plan's own token budget
  does, and refuses a composition with 402;
* tells it after every call what it used, by model and by building, so the
  dashboard shows the pipeline's tokens beside the agents' and one limit stops
  both.

Without the URL nothing changes. When the service does not answer, the planner
goes on (the budget is the owner's choice, not a dependency): it says so in its
log once, and asks again after a while.
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass

import httpx

LOGGER = logging.getLogger("pipeline.planner.owner_budget")

#: How long an answer of the service holds: several builds starting together
#: ask once.
ANSWER_SECONDS = 2.0


@dataclass(frozen=True)
class Spend:
    """One model call as the owner's ledger counts it."""

    kind: str
    """``composer`` or ``drafter``."""
    who: str
    """The settlement or the plot the call was for, as the dashboard shows it."""
    model: str
    input_tokens: int
    """Every input token, cached ones too (the agent's way of counting)."""
    cached_input_tokens: int
    output_tokens: int
    building: str | None = None
    """``<plan id>/<plot key>`` for a building's draft."""
    label: str | None = None


class OwnerBudget:
    """The control service's budget, asked and told over HTTP."""

    def __init__(self, url: str | None, *, timeout: float = 3.0, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self.url = (url or "").rstrip("/") or None
        self.timeout = timeout
        self._transport = transport
        self._answer: tuple[float, str | None] | None = None
        self._unreachable_said = False

    @property
    def on(self) -> bool:
        return self.url is not None

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(timeout=self.timeout, transport=self._transport)

    async def spent(self) -> str | None:
        """Why no model call may start now, or None (no URL, a budget left, or no answer)."""
        if not self.url:
            return None
        now = time.monotonic()
        if self._answer and now - self._answer[0] < ANSWER_SECONDS:
            return self._answer[1]
        reason: str | None = None
        try:
            async with self._client() as client:
                response = await client.get(f"{self.url}/control/budget/allow")
            response.raise_for_status()
            body = response.json()
            reason = None if body.get("allowed", True) else str(body.get("reason") or "the owner's budget is spent")
            self._unreachable_said = False
        except Exception as error:  # noqa: BLE001 - the budget must not stop the planner by being away
            if not self._unreachable_said:
                LOGGER.warning("the owner's budget at %s does not answer (%s); building goes on", self.url, error)
                self._unreachable_said = True
            reason = None
        self._answer = (now, reason)
        return reason

    async def tell(self, spend: Spend) -> None:
        """Adds one call to the owner's ledger; a failure is logged, never raised."""
        if not self.url:
            return
        body = {
            "model": spend.model,
            "inputTokens": max(0, int(spend.input_tokens)),
            "cachedInputTokens": max(0, int(spend.cached_input_tokens)),
            "outputTokens": max(0, int(spend.output_tokens)),
            "source": {"kind": spend.kind, "who": spend.who, **({"building": spend.building, "label": spend.label or spend.who} if spend.building else {})},
        }
        try:
            async with self._client() as client:
                response = await client.post(f"{self.url}/control/usage", json=body)
            response.raise_for_status()
        except Exception as error:  # noqa: BLE001
            LOGGER.warning("the owner's budget at %s was not told of a %s call (%s)", self.url, spend.kind, error)
        # A call just counted may have spent the budget: ask again next time.
        self._answer = None
