"""Test-wide safety rails.

**No test may reach the network.** That is not a purity preference, it is a
money rule, and it was written after a test run spent real tokens: the planner
reads a dotenv, a developer's dotenv holds a real API key, and
``test_with_no_model_configured...`` therefore stopped testing "no model" and
started testing OpenAI on the one machine most likely to run the suite -- the
one where the composer is set up.

Two things had to be true and only one of them was. The fixtures now build
settings with ``_env_file=None`` so ambient configuration cannot leak in, and
this fixture makes the leak structurally impossible regardless: whatever any
future fixture forgets, an outbound call fails loudly instead of quietly
costing something.

``monkeypatch`` is applied per test and undone after it, and a test that needs
a fake transport simply sets its own afterwards -- the last write wins, so
``test_draft``'s provider tests keep patching ``httpx.post`` exactly as before.
"""
from __future__ import annotations

import pytest


@pytest.fixture(autouse=True)
def no_outbound_http(monkeypatch):
    """Refuse real HTTP from a test, loudly and by name.

    ASGI transports are untouched: the service tests drive the app in-process
    through ``AsyncClient(transport=ASGITransport(...))``, which never goes
    through these module-level helpers.
    """
    httpx = pytest.importorskip("httpx")

    def refuse(name):
        def call(*args, **kwargs):
            target = args[0] if args else kwargs.get("url", "?")
            raise AssertionError(
                f"a test called httpx.{name}({target!r}). Tests must not reach the "
                f"network -- inject a fake transport, a StaticLlm or a "
                f"StaticDraftProvider instead."
            )

        return call

    for name in ("get", "post", "put", "patch", "delete", "request", "stream"):
        if hasattr(httpx, name):
            monkeypatch.setattr(httpx, name, refuse(name), raising=False)
