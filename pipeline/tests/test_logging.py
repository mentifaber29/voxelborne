"""What the LLM paths say when they work, and when they do not.

Two questions, and the second is the one that matters more. A failed model call
has to leave behind *why* -- a status code, a validator path, a truncation --
because the alternative is a "draft_invalid" in a job row and an afternoon.
And no log line may ever carry an API key: keys are server-to-server secrets
and a log is the easiest place to leak one from.
"""
from __future__ import annotations

import logging

import pytest

from building_inference.draft.provider import (
    AnthropicDraftProvider,
    DraftProviderError,
    OpenAIDraftProvider,
)
from settlement_planner.llm import AnthropicLlm, LlmError, OpenAiLlm

SECRET = "sk-do-not-log-me-3f9a1c"


class FakeResponse:
    def __init__(self, status_code: int, payload: dict, text: str = "") -> None:
        self.status_code = status_code
        self._payload = payload
        self.text = text or str(payload)

    def json(self) -> dict:
        return self._payload


def draft_providers():
    return (
        OpenAIDraftProvider(
            api_key=SECRET, model="gpt-5.6-sol", timeout_seconds=5, max_tokens=1234
        ),
        AnthropicDraftProvider(
            api_key=SECRET, model="claude-sonnet-5", timeout_seconds=5, max_tokens=1234
        ),
    )


def planner_clients():
    return (
        OpenAiLlm(api_key=SECRET, model="gpt-5.6-sol", max_tokens=1234),
        AnthropicLlm(api_key=SECRET, model="claude-sonnet-5", max_tokens=1234),
    )


# ------------------------------------------------------------------- secrets


@pytest.mark.parametrize("client", [*draft_providers(), *planner_clients()])
def test_no_client_ever_puts_its_key_in_a_repr(client):
    assert SECRET not in repr(client)


@pytest.mark.parametrize("provider", draft_providers())
def test_a_rejected_draft_call_logs_the_status_without_the_key(provider, monkeypatch, caplog):
    """A 429 and a 400 need different reactions, and only the body says which."""
    monkeypatch.setattr(
        "httpx.post",
        lambda *args, **kwargs: FakeResponse(429, {"error": {"message": "rate limit reached"}}),
    )

    with caplog.at_level(logging.DEBUG):
        with pytest.raises(DraftProviderError):
            provider.draft("a hall", (), (16, 12, 16), None, system_prompt="s")

    logged = caplog.text
    assert "429" in logged
    assert "rate limit reached" in logged
    assert SECRET not in logged


@pytest.mark.parametrize("client", planner_clients())
def test_a_rejected_compose_call_logs_the_status_without_the_key(client, monkeypatch, caplog):
    monkeypatch.setattr(
        "httpx.post",
        lambda *args, **kwargs: FakeResponse(500, {"error": {"message": "upstream exploded"}}),
    )

    with caplog.at_level(logging.DEBUG):
        with pytest.raises(LlmError):
            client.complete(system="s", user="u")

    logged = caplog.text
    assert "500" in logged
    assert "upstream exploded" in logged
    assert SECRET not in logged


# --------------------------------------------------------------- truncation


def test_a_truncated_draft_names_the_setting_to_raise(monkeypatch, caplog):
    """Truncation is a hard failure the repair retry cannot mend.

    The reply was cut off rather than wrong, so the log has to say so and name
    the knob -- otherwise it surfaces as an unexplained `draft_invalid`.
    """
    provider = OpenAIDraftProvider(
        api_key=SECRET, model="gpt-5.6-sol", timeout_seconds=5, max_tokens=1234
    )
    monkeypatch.setattr(
        "httpx.post",
        lambda *args, **kwargs: FakeResponse(
            200,
            {
                "choices": [{"finish_reason": "length", "message": {"content": "{"}}],
                "usage": {
                    "completion_tokens": 1234,
                    "completion_tokens_details": {"reasoning_tokens": 1200},
                },
            },
        ),
    )

    with caplog.at_level(logging.DEBUG):
        with pytest.raises(DraftProviderError):
            provider.draft("a hall", (), (16, 12, 16), None, system_prompt="s")

    logged = caplog.text
    assert "truncated" in logged
    assert "1234" in logged
    # On a reasoning model the reasoning eats the same ceiling, so a reply can
    # be cut off with almost no visible text. The counts say which happened.
    assert "1200" in logged
    assert "MAX_TOKENS" in logged


# ------------------------------------------------------------------ success


def test_a_successful_draft_call_logs_what_it_cost(monkeypatch, caplog):
    provider = OpenAIDraftProvider(
        api_key=SECRET, model="gpt-5.6-sol", timeout_seconds=5, max_tokens=4321
    )
    monkeypatch.setattr(
        "httpx.post",
        lambda *args, **kwargs: FakeResponse(
            200,
            {
                "model": "gpt-5.6-sol",
                "choices": [
                    {"finish_reason": "stop", "message": {"content": '{"size":[1,1,1]}'}}
                ],
                "usage": {
                    "prompt_tokens": 1111,
                    "completion_tokens": 222,
                    "prompt_tokens_details": {"cached_tokens": 1000},
                },
            },
        ),
    )

    with caplog.at_level(logging.INFO):
        provider.draft("a hall", (), (16, 12, 16), None, system_prompt="s")

    logged = caplog.text
    # The size and the cap, so a truncation later can be read against them.
    assert "16x12x16" in logged
    assert "4321" in logged
    # Uncached, cached and written are separate numbers: a bill that suddenly
    # doubles is a cache that stopped hitting, and only the split shows it.
    assert "111 uncached + 1000 cached (0 written) in + 222 out" in logged
    assert "cache hit rate 90.0%" in logged
    assert SECRET not in logged


# ------------------------------------------------------- the composer stage


def test_a_failed_composition_logs_the_reason_and_the_wasted_tokens(caplog):
    """The tokens are gone whether or not the answer was usable."""
    from settlement_planner.composer import ComposeFailed, compose_settlement
    from settlement_planner.llm import StaticLlm
    from settlement_planner.site import Terrain

    broken = {"plots": [{"key": "a", "prompt": "p", "size": [1, 1, 1]}]}

    with caplog.at_level(logging.DEBUG):
        with pytest.raises(ComposeFailed):
            compose_settlement(StaticLlm([broken]), Terrain.flat((64, 64)), "a village")

    logged = caplog.text
    assert "repairing once" in logged
    assert "still invalid after one repair" in logged
    # The validator's path, which is the actionable half of the message.
    assert "size" in logged


def test_a_composition_logs_what_it_produced(caplog):
    from settlement_planner.composer import EXAMPLE_PROGRAM, compose_settlement
    from settlement_planner.llm import StaticLlm
    from settlement_planner.site import Terrain

    with caplog.at_level(logging.INFO):
        compose_settlement(StaticLlm([EXAMPLE_PROGRAM]), Terrain.flat((64, 64)), "a village")

    logged = caplog.text
    assert "composing a settlement" in logged
    assert "composed 5 buildings in 3 zones" in logged


# ------------------------------------------------------------- configuration


def test_configuring_logging_is_the_entry_point_s_job_not_an_import_s():
    """A library that configured logging on import would hijack this test run.

    Both entry points expose it as a function they call themselves, which is
    also what keeps ``create_app`` free of it.
    """
    from building_inference.main import configure_logging as inference_setup
    from settlement_planner.service.app import configure_logging as planner_setup

    assert callable(inference_setup) and callable(planner_setup)
