"""The planner's own LLM client.

Deliberately not the inference service's ``draft.provider``. That one is shaped
around one building -- it takes a target size, builds a draft user prompt and
speaks the draft DSL's repair protocol. This one asks a different question of a
different model at a different point in the pipeline, and the planner is meant
to be liftable into its own repository by moving a directory. A hundred lines
of httpx is a cheaper price than a dependency in the wrong direction.

API keys are server-to-server secrets: kept private, out of ``repr``, and never
placed into a log line or an exception message.
"""
from __future__ import annotations

import json
import logging
import time
from dataclasses import dataclass
from typing import Protocol, Sequence, runtime_checkable

LOGGER = logging.getLogger("pipeline.planner.llm")

#: How much of a reply or an error body ever reaches a log line. Enough to
#: recognise what came back, far short of pasting a settlement program into the
#: journal -- and the cap is what makes logging a reply safe at all.
LOG_EXCERPT = 400


def brief(text: object, limit: int = LOG_EXCERPT) -> str:
    """One line, bounded, for a log message.

    Never called on headers: those carry the API key, which must not appear in
    a log, a repr or an exception.
    """
    single = " ".join(str(text).split())
    return single if len(single) <= limit else single[: limit - 1] + "…"


ANTHROPIC_MESSAGES_URL = "https://api.anthropic.com/v1/messages"
ANTHROPIC_VERSION = "2023-06-01"
OPENAI_DEFAULT_BASE_URL = "https://api.openai.com/v1"

REPAIR_INSTRUCTION = (
    "Your previous reply was rejected:\n"
    "{error}\n"
    "Reply again with EXACTLY one corrected JSON object and nothing else."
)


class LlmError(RuntimeError):
    """Transport- or API-level failure. Never repaired -- there is no reply."""


class LlmParseError(LlmError):
    """The reply was not a single JSON object. Repairable."""

    def __init__(self, message: str, *, raw_text: str) -> None:
        super().__init__(message)
        self.raw_text = raw_text


@dataclass(frozen=True, slots=True)
class LlmReply:
    """One completion plus what it cost.

    The token counts are the whole reason this carries anything besides the
    text: the planner enforces a budget, and a call it cannot price is a call
    it cannot bound.
    """

    text: str
    model: str = ""
    input_tokens: int = 0
    output_tokens: int = 0

    @property
    def total_tokens(self) -> int:
        return int(self.input_tokens) + int(self.output_tokens)


@runtime_checkable
class PlannerLlm(Protocol):
    """One blocking completion. Called from ``asyncio.to_thread``.

    ``previous_response``/``previous_error`` carry the rejected attempt for the
    single repair retry, as a continued conversation rather than a fresh call:
    a model that can see what it wrote and why it was refused fixes the one
    field, where a model asked again from scratch tends to rewrite the town.
    """

    def complete(
        self,
        *,
        system: str,
        user: str,
        previous_response: str | None = None,
        previous_error: str | None = None,
    ) -> LlmReply: ...


def extract_json_object(text: str) -> dict:
    """Parse exactly one JSON object out of a reply, tolerating code fences."""
    stripped = text.strip()
    if stripped.startswith("```"):
        stripped = stripped.strip("`")
        if stripped.startswith("json"):
            stripped = stripped[len("json"):]
        stripped = stripped.strip()
    candidates = [stripped]
    start, end = stripped.find("{"), stripped.rfind("}")
    if 0 <= start < end:
        candidates.append(stripped[start:end + 1])
    for candidate in candidates:
        try:
            parsed = json.loads(candidate)
        except json.JSONDecodeError:
            continue
        if isinstance(parsed, dict):
            return parsed
        raise LlmParseError(
            f"expected a single JSON object, got {type(parsed).__name__}", raw_text=text
        )
    raise LlmParseError("reply is not parseable as a JSON object", raw_text=text)


class OpenAiLlm:
    """Chat Completions over httpx, also against OpenAI-compatible servers.

    ``max_completion_tokens`` rather than the legacy ``max_tokens``, and no
    sampling overrides, so the same client works for GPT and reasoning models.
    """

    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        timeout_seconds: float = 300.0,
        max_tokens: int = 16_000,
        base_url: str = OPENAI_DEFAULT_BASE_URL,
    ) -> None:
        self._api_key = api_key
        self.model = model
        self.timeout_seconds = float(timeout_seconds)
        self.max_tokens = int(max_tokens)
        self.base_url = base_url.rstrip("/") or OPENAI_DEFAULT_BASE_URL

    def __repr__(self) -> str:  # never expose the key
        return f"OpenAiLlm(model={self.model!r}, base_url={self.base_url!r})"

    def complete(
        self,
        *,
        system: str,
        user: str,
        previous_response: str | None = None,
        previous_error: str | None = None,
    ) -> LlmReply:
        import httpx  # lazy: the planner runs without it unless a call happens

        messages: list[dict] = [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ]
        messages.extend(_repair_turns(previous_response, previous_error))
        started = time.monotonic()
        LOGGER.info(
            "compose call: openai model=%s max_tokens=%s %s",
            self.model,
            self.max_tokens,
            "repair" if previous_response is not None else "first attempt",
        )
        try:
            response = httpx.post(
                f"{self.base_url}/chat/completions",
                json={
                    "model": self.model,
                    "messages": messages,
                    "max_completion_tokens": self.max_tokens,
                },
                headers={
                    "authorization": f"Bearer {self._api_key}",
                    "content-type": "application/json",
                },
                timeout=self.timeout_seconds,
            )
        except httpx.HTTPError as error:  # URL and reason only, never headers
            LOGGER.warning(
                "compose call failed after %.1fs: %s: %s",
                time.monotonic() - started,
                type(error).__name__,
                brief(error),
            )
            raise LlmError(f"planner LLM request failed: {type(error).__name__}: {error}") from error
        if response.status_code != 200:
            detail = _error_detail(response)
            # Status and body together: 429 against 400 is "wait" against "the
            # request was wrong", and only the body says which.
            LOGGER.warning(
                "compose call rejected after %.1fs: HTTP %s %s",
                time.monotonic() - started,
                response.status_code,
                brief(detail),
            )
            raise LlmError(
                f"planner LLM request failed with HTTP {response.status_code}: {detail}"
            )
        data = response.json()
        choices = data.get("choices") or []
        if not choices:
            LOGGER.warning("compose reply contained no choices: %s", brief(data))
            raise LlmError("planner LLM reply contained no choices")
        choice = choices[0]
        finish = choice.get("finish_reason")
        if finish == "content_filter":
            LOGGER.warning("compose call declined by the model (finish_reason=content_filter)")
            raise LlmError("planner LLM declined the request (finish_reason=content_filter)")
        text = (choice.get("message") or {}).get("content") or ""
        if finish == "length":
            usage = data.get("usage") or {}
            LOGGER.error(
                "compose reply truncated at max_completion_tokens=%s after %.1fs "
                "(%s completion tokens, %s of them reasoning, %s visible characters)",
                self.max_tokens,
                time.monotonic() - started,
                usage.get("completion_tokens") or 0,
                (usage.get("completion_tokens_details") or {}).get("reasoning_tokens") or 0,
                len(text),
            )
            raise LlmError(
                "planner LLM reply was truncated (finish_reason=length);"
                " raise PIPELINE_PLANNER_LLM_MAX_TOKENS or ask for fewer buildings"
            )
        if not text.strip():
            LOGGER.warning("compose reply had no text content (finish_reason=%s)", finish)
            raise LlmParseError("planner LLM returned no text content", raw_text=text)
        usage = data.get("usage") or {}
        LOGGER.info(
            "compose reply: %s in + %s out tokens (%s reasoning) in %.1fs, %s characters",
            usage.get("prompt_tokens") or 0,
            usage.get("completion_tokens") or 0,
            (usage.get("completion_tokens_details") or {}).get("reasoning_tokens") or 0,
            time.monotonic() - started,
            len(text),
        )
        return LlmReply(
            text=text,
            model=str(data.get("model") or self.model),
            input_tokens=int(usage.get("prompt_tokens") or 0),
            output_tokens=int(usage.get("completion_tokens") or 0),
        )


class AnthropicLlm:
    """Messages API over httpx."""

    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        timeout_seconds: float = 300.0,
        max_tokens: int = 16_000,
    ) -> None:
        self._api_key = api_key
        self.model = model
        self.timeout_seconds = float(timeout_seconds)
        self.max_tokens = int(max_tokens)

    def __repr__(self) -> str:  # never expose the key
        return f"AnthropicLlm(model={self.model!r})"

    def complete(
        self,
        *,
        system: str,
        user: str,
        previous_response: str | None = None,
        previous_error: str | None = None,
    ) -> LlmReply:
        import httpx

        messages: list[dict] = [{"role": "user", "content": user}]
        messages.extend(_repair_turns(previous_response, previous_error))
        started = time.monotonic()
        LOGGER.info(
            "compose call: anthropic model=%s max_tokens=%s %s",
            self.model,
            self.max_tokens,
            "repair" if previous_response is not None else "first attempt",
        )
        try:
            response = httpx.post(
                ANTHROPIC_MESSAGES_URL,
                json={
                    "model": self.model,
                    "max_tokens": self.max_tokens,
                    "system": system,
                    "messages": messages,
                },
                headers={
                    "x-api-key": self._api_key,
                    "anthropic-version": ANTHROPIC_VERSION,
                    "content-type": "application/json",
                },
                timeout=self.timeout_seconds,
            )
        except httpx.HTTPError as error:
            LOGGER.warning(
                "compose call failed after %.1fs: %s: %s",
                time.monotonic() - started,
                type(error).__name__,
                brief(error),
            )
            raise LlmError(f"planner LLM request failed: {type(error).__name__}: {error}") from error
        if response.status_code != 200:
            detail = _error_detail(response)
            LOGGER.warning(
                "compose call rejected after %.1fs: HTTP %s %s",
                time.monotonic() - started,
                response.status_code,
                brief(detail),
            )
            raise LlmError(
                f"planner LLM request failed with HTTP {response.status_code}: {detail}"
            )
        data = response.json()
        stop = data.get("stop_reason")
        if stop == "refusal":
            LOGGER.warning("compose call declined by the model (stop_reason=refusal)")
            raise LlmError("planner LLM declined the request (stop_reason=refusal)")
        text = "".join(
            block.get("text", "")
            for block in data.get("content", [])
            if isinstance(block, dict) and block.get("type") == "text"
        )
        if stop == "max_tokens":
            LOGGER.error(
                "compose reply truncated at max_tokens=%s after %.1fs; raise "
                "PIPELINE_PLANNER_LLM_MAX_TOKENS or ask for fewer buildings",
                self.max_tokens,
                time.monotonic() - started,
            )
            raise LlmError(
                "planner LLM reply was truncated (stop_reason=max_tokens);"
                " raise PIPELINE_PLANNER_LLM_MAX_TOKENS or ask for fewer buildings"
            )
        if not text.strip():
            LOGGER.warning("compose reply had no text content (stop_reason=%s)", stop)
            raise LlmParseError("planner LLM returned no text content", raw_text=text)
        usage = data.get("usage") or {}
        LOGGER.info(
            "compose reply: %s in + %s out tokens in %.1fs, %s characters",
            usage.get("input_tokens") or 0,
            usage.get("output_tokens") or 0,
            time.monotonic() - started,
            len(text),
        )
        return LlmReply(
            text=text,
            model=str(data.get("model") or self.model),
            input_tokens=int(usage.get("input_tokens") or 0),
            output_tokens=int(usage.get("output_tokens") or 0),
        )


class StaticLlm:
    """Canned replies, for tests and for driving the UI with no key and no network.

    Reports zero tokens, which is the truth and which keeps the budget path
    exercised by the ordinary test run: absence of spend has to be
    distinguishable from an unreported spend.
    """

    def __init__(self, replies: Sequence[str | dict], *, repeat_last: bool = True) -> None:
        if not replies:
            raise ValueError("StaticLlm needs at least one canned reply")
        self._replies = list(replies)
        self._repeat_last = repeat_last
        self.calls = 0
        self.prompts: list[tuple[str, str]] = []

    def complete(
        self,
        *,
        system: str,
        user: str,
        previous_response: str | None = None,
        previous_error: str | None = None,
    ) -> LlmReply:
        index = self.calls
        if index >= len(self._replies):
            if not self._repeat_last:
                raise LlmError("StaticLlm ran out of canned replies")
            index = len(self._replies) - 1
        self.calls += 1
        self.prompts.append((system, user))
        reply = self._replies[index]
        text = reply if isinstance(reply, str) else json.dumps(reply)
        return LlmReply(text=text, model="static")


def _repair_turns(previous_response: str | None, previous_error: str | None) -> list[dict]:
    if previous_response is None:
        return []
    return [
        {"role": "assistant", "content": previous_response},
        {
            "role": "user",
            "content": REPAIR_INSTRUCTION.format(error=(previous_error or "invalid program")[:2000]),
        },
    ]


def _error_detail(response) -> str:
    try:
        body = response.json()
        message = body.get("error", {}).get("message")
        if isinstance(message, str):
            return message[:300]
    except ValueError:
        pass
    return response.text[:300]


__all__ = [
    "AnthropicLlm",
    "brief",
    "LlmError",
    "LlmParseError",
    "LlmReply",
    "OpenAiLlm",
    "PlannerLlm",
    "StaticLlm",
    "extract_json_object",
]
