"""Draft providers: who turns a build prompt into raw draft-DSL JSON.

``AnthropicDraftProvider`` talks to the Anthropic Messages API and
``OpenAIDraftProvider`` to the OpenAI Chat Completions API, both directly over
httpx (imported lazily so this module loads without it). API keys are
server-side secrets: they are stored privately, kept out of ``repr`` and never
placed into log or exception messages. ``StaticDraftProvider`` returns canned
responses for tests and for the bake-off tool when no key is configured.

**Prompt caching.** Draft requests share a large prefix (DSL spec, block
contract, build directives -- see ``prompt_builder.SystemPrompt``), so both
HTTP providers place an explicit cache breakpoint at the end of that prefix and
a second one after the per-request tail, which a repair retry of the same
request reads back. The two APIs express it differently:

- Anthropic: ``cache_control`` markers on the ``system`` content blocks, plus
  an optional zero-output pre-warm call (:meth:`AnthropicDraftProvider.warm_cache`).
- OpenAI: ``prompt_cache_options.mode="explicit"`` with
  ``prompt_cache_breakpoint`` markers on the system message's content parts,
  plus a stable ``prompt_cache_key`` so requests sharing the prefix are routed
  to the same cache.

What the cache actually did comes back on every :class:`DraftUsage`.
"""
from __future__ import annotations

import copy
import hashlib
import json
import logging
import threading
import time
from dataclasses import dataclass
from typing import Any, Protocol, Sequence, runtime_checkable

from building_inference.draft.metrics import (
    CacheMetrics,
    DraftUsage,
    record_usage,
)
from building_inference.draft.prompt_builder import SystemPrompt, build_user_prompt

LOGGER = logging.getLogger("pipeline.draft.provider")

#: How much of a model reply or an error body ever reaches a log line. Enough
#: to recognise what came back, far short of pasting a whole draft into the
#: journal -- and the cap is what makes it safe to log a reply at all.
LOG_EXCERPT = 400


def brief(text: object, limit: int = LOG_EXCERPT) -> str:
    """One line, bounded, for a log message.

    Provider replies are kilobytes of JSON and error bodies are arbitrary, so
    everything that reaches a log goes through here. Never called on headers:
    those carry the API key, which must not appear in a log, a repr or an
    exception (rule 9).
    """
    single = " ".join(str(text).split())
    return single if len(single) <= limit else single[: limit - 1] + "…"

ANTHROPIC_MESSAGES_URL = "https://api.anthropic.com/v1/messages"
ANTHROPIC_VERSION = "2023-06-01"
OPENAI_DEFAULT_BASE_URL = "https://api.openai.com/v1"

#: Anthropic cache lifetimes. "5m" is the API default and is sent as an absent
#: ``ttl``; "1h" doubles the write premium and only pays off when requests
#: sharing the prefix start more than five minutes apart.
ANTHROPIC_CACHE_TTLS = ("5m", "1h")
#: OpenAI cache modes. "explicit" places our own breakpoints (the only useful
#: setting for a shared prefix followed by a varying question), "implicit"
#: leaves placement to the server, "off" sends no caching fields at all.
OPENAI_CACHE_MODES = ("explicit", "implicit", "off")
DEFAULT_CACHE_KEY_NAMESPACE = "building-draft"

_REPAIR_INSTRUCTION = (
    "Your previous reply was rejected by the draft validator:\n"
    "{error}\n"
    "Reply again with EXACTLY one corrected JSON object and nothing else."
)


class DraftProviderError(RuntimeError):
    """Transport-/API-level draft failure (no repair retry; fails the job)."""


class DraftParseError(DraftProviderError):
    """The provider response was not a single JSON object (repairable)."""

    def __init__(self, message: str, *, raw_text: str) -> None:
        super().__init__(message)
        self.raw_text = raw_text


@dataclass(frozen=True, slots=True)
class DraftResponse:
    """A parsed draft object plus what the call cost."""

    data: dict
    usage: DraftUsage | None = None


@runtime_checkable
class DraftProvider(Protocol):
    """Produces one parsed (not yet validated) draft-DSL JSON object.

    Returns a :class:`DraftResponse`. A provider that predates usage reporting
    may still return a bare ``dict``; the draft service accepts both and simply
    reports no usage for the latter.

    ``previous_response``/``previous_error`` carry the failed attempt for the
    single repair retry; providers that cannot use them may ignore them.
    ``candidate_variant`` is a diversity nonce -- offline candidate generation
    passes a candidate id, the HTTP path passes the request's resolved seed so
    two builds of the same prompt and size do not come out identical.
    ``revision_feedback`` is optional trusted correction guidance and stays
    offline-only. Both are embedded in the effective user prompt.
    """

    def draft(
        self,
        prompt: str,
        labels: Sequence[str],
        target_size: tuple[int, int, int],
        seed: int | None,
        *,
        system_prompt: str | SystemPrompt,
        candidate_variant: str | None = None,
        revision_feedback: str | None = None,
        previous_response: str | None = None,
        previous_error: str | None = None,
    ) -> dict: ...


def split_system_prompt(system_prompt: str | SystemPrompt) -> tuple[str, str]:
    """(cacheable prefix, per-request tail) of either prompt representation."""
    if isinstance(system_prompt, SystemPrompt):
        return system_prompt.static, system_prompt.dynamic
    return str(system_prompt), ""


def prompt_cache_key(
    system_prompt: str | SystemPrompt,
    *,
    model: str,
    namespace: str = DEFAULT_CACHE_KEY_NAMESPACE,
    shards: int = 1,
) -> str:
    """Stable routing key for every request that shares the cached prefix.

    Editing the prompt rotates the key instead of colliding with entries
    written for the old text. ``shards`` spreads a very hot prefix over several
    routing keys (OpenAI documents cache overflow above ~15 requests/minute per
    key); the shard is chosen from the per-request tail, so the repair retry of
    one request stays on the shard its first attempt warmed.
    """
    static, dynamic = split_system_prompt(system_prompt)
    digest = hashlib.sha256(static.encode("utf-8")).hexdigest()[:16]
    key = f"{namespace}:{model}:{digest}"
    if shards > 1:
        bucket = int(hashlib.sha256(dynamic.encode("utf-8")).hexdigest()[:8], 16) % shards
        key = f"{key}:s{bucket}"
    return key


def _int(value: object) -> int:
    try:
        return int(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return 0


def extract_json_object(text: str) -> dict:
    """Parse exactly one JSON object out of an LLM reply, tolerating fences."""
    stripped = text.strip()
    if stripped.startswith("```"):
        stripped = stripped.strip("`")
        if stripped.startswith("json"):
            stripped = stripped[len("json") :]
        stripped = stripped.strip()
    candidates = [stripped]
    start, end = stripped.find("{"), stripped.rfind("}")
    if 0 <= start < end:
        candidates.append(stripped[start : end + 1])
    for candidate in candidates:
        try:
            parsed = json.loads(candidate)
        except json.JSONDecodeError:
            continue
        if isinstance(parsed, dict):
            return parsed
        raise DraftParseError(
            f"expected a single JSON object, got {type(parsed).__name__}", raw_text=text
        )
    raise DraftParseError("reply is not parseable as a JSON object", raw_text=text)


class AnthropicDraftProvider:
    """Direct Messages-API client (httpx); one blocking call per draft."""

    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        timeout_seconds: float,
        max_tokens: int,
        cache_prompt: bool = True,
        cache_ttl: str = "5m",
        metrics: CacheMetrics | None = None,
    ) -> None:
        if cache_ttl not in ANTHROPIC_CACHE_TTLS:
            raise ValueError(f"cache_ttl must be one of {ANTHROPIC_CACHE_TTLS}")
        self._api_key = api_key
        self.model = model
        self.timeout_seconds = float(timeout_seconds)
        self.max_tokens = int(max_tokens)
        self.cache_prompt = bool(cache_prompt)
        self.cache_ttl = cache_ttl
        self.metrics = metrics if metrics is not None else CacheMetrics()

    def __repr__(self) -> str:  # never expose the key
        return f"AnthropicDraftProvider(model={self.model!r}, cache_prompt={self.cache_prompt!r})"

    def _cache_control(self) -> dict[str, str]:
        control = {"type": "ephemeral"}
        if self.cache_ttl != "5m":  # 5m is the API default and stays implicit
            control["ttl"] = self.cache_ttl
        return control

    def _system_field(self, system_prompt: str | SystemPrompt) -> Any:
        """`system` as blocks with breakpoints, or the legacy plain string.

        Two breakpoints: one after the request-independent prefix, read by
        every draft request, and one after the per-request tail, read by the
        repair retry of this same request. Both use the same TTL -- the API
        requires longer-lived entries to come first.
        """
        static, dynamic = split_system_prompt(system_prompt)
        if not self.cache_prompt:
            return static + dynamic
        blocks: list[dict[str, Any]] = [{"type": "text", "text": static}]
        if dynamic:
            blocks.append({"type": "text", "text": dynamic})
        control = self._cache_control()
        blocks[0]["cache_control"] = dict(control)
        if len(blocks) > 1:
            blocks[-1]["cache_control"] = dict(control)
        return blocks

    def _headers(self) -> dict[str, str]:
        return {
            "x-api-key": self._api_key,
            "anthropic-version": ANTHROPIC_VERSION,
            "content-type": "application/json",
        }

    def _usage(self, data: Any, *, warmup: bool = False) -> DraftUsage:
        raw = data.get("usage") if isinstance(data, dict) else None
        raw = raw if isinstance(raw, dict) else {}
        usage = DraftUsage(
            model=str(data.get("model") or self.model),
            # Anthropic already reports input_tokens as the uncached remainder.
            input_tokens=_int(raw.get("input_tokens")),
            output_tokens=_int(raw.get("output_tokens")),
            cache_read_tokens=_int(raw.get("cache_read_input_tokens")),
            cache_write_tokens=_int(raw.get("cache_creation_input_tokens")),
            cache_enabled=self.cache_prompt,
            warmup=warmup,
        )
        record_usage(usage, metrics=self.metrics)
        return usage

    def warm_cache(self, system_prompt: str | SystemPrompt) -> DraftUsage:
        """Write the cache entry without generating anything.

        ``max_tokens: 0`` runs prefill only: the API fills the cache at our
        breakpoints, bills no output tokens and returns empty content. Run it
        once before fanning out, so parallel calls read a warm entry instead of
        all paying the write premium at the same time.
        """
        import httpx  # lazy: the API server never needs httpx unless drafting runs

        if not self.cache_prompt:
            raise DraftProviderError("cache warmup requested while prompt caching is disabled")
        payload = {
            "model": self.model,
            "max_tokens": 0,
            "system": self._system_field(system_prompt),
            # Prefill needs a user turn; it is read but never answered.
            "messages": [{"role": "user", "content": "warmup"}],
        }
        started = time.monotonic()
        try:
            response = httpx.post(
                ANTHROPIC_MESSAGES_URL,
                json=payload,
                headers=self._headers(),
                timeout=self.timeout_seconds,
            )
        except httpx.HTTPError as exception:  # never headers: they carry the key
            raise DraftProviderError(
                f"draft cache warmup failed: {type(exception).__name__}: {exception}"
            ) from exception
        if response.status_code != 200:
            raise DraftProviderError(
                f"draft cache warmup failed with HTTP {response.status_code}: "
                f"{brief(_error_detail(response))}"
            )
        usage = self._usage(response.json(), warmup=True)
        LOGGER.info(
            "draft cache prewarmed: %s tokens written, %s read, in %.1fs",
            usage.cache_write_tokens,
            usage.cache_read_tokens,
            time.monotonic() - started,
        )
        return usage

    def draft(
        self,
        prompt: str,
        labels: Sequence[str],
        target_size: tuple[int, int, int],
        seed: int | None,
        *,
        system_prompt: str | SystemPrompt,
        candidate_variant: str | None = None,
        revision_feedback: str | None = None,
        previous_response: str | None = None,
        previous_error: str | None = None,
    ) -> dict:
        import httpx  # lazy: the API server never needs httpx unless drafting runs

        messages: list[dict] = [
            {
                "role": "user",
                "content": build_user_prompt(
                    prompt,
                    labels,
                    candidate_variant=candidate_variant,
                    revision_feedback=revision_feedback,
                ),
            }
        ]
        if previous_response is not None:
            messages.append({"role": "assistant", "content": previous_response})
            messages.append(
                {
                    "role": "user",
                    "content": _REPAIR_INSTRUCTION.format(
                        error=(previous_error or "invalid draft")[:2000]
                    ),
                }
            )
        payload = {
            "model": self.model,
            "max_tokens": self.max_tokens,
            "system": self._system_field(system_prompt),
            "messages": messages,
        }
        headers = self._headers()
        started = time.monotonic()
        LOGGER.info(
            "draft call: anthropic model=%s max_tokens=%s target=%sx%sx%s %s",
            self.model,
            self.max_tokens,
            *target_size,
            "repair" if previous_response is not None else "first attempt",
        )
        try:
            response = httpx.post(
                ANTHROPIC_MESSAGES_URL, json=payload, headers=headers, timeout=self.timeout_seconds
            )
        except httpx.HTTPError as exception:  # message contains URL/reason, never headers
            LOGGER.warning(
                "draft call failed after %.1fs: %s: %s",
                time.monotonic() - started,
                type(exception).__name__,
                brief(exception),
            )
            raise DraftProviderError(
                f"draft LLM request failed: {type(exception).__name__}: {exception}"
            ) from exception
        if response.status_code != 200:
            detail = _error_detail(response)
            # Status and body, because the two answer different questions: 429
            # against 400 is "wait" against "the request was wrong", and only
            # the body says which. Headers are never logged -- they carry the key.
            LOGGER.warning(
                "draft call rejected after %.1fs: HTTP %s %s",
                time.monotonic() - started,
                response.status_code,
                brief(detail),
            )
            raise DraftProviderError(
                f"draft LLM request failed with HTTP {response.status_code}: {detail}"
            )
        data = response.json()
        stop_reason = data.get("stop_reason")
        if stop_reason == "refusal":
            LOGGER.warning("draft call declined by the model (stop_reason=refusal)")
            raise DraftProviderError("draft LLM declined the request (stop_reason=refusal)")
        text = "".join(
            block.get("text", "")
            for block in data.get("content", [])
            if isinstance(block, dict) and block.get("type") == "text"
        )
        if stop_reason == "max_tokens":
            # A truncated reply is unusable and the repair retry cannot mend it
            # -- it was cut off, not wrong -- so this names the setting to
            # raise rather than leaving a "draft_invalid" to be puzzled over.
            LOGGER.error(
                "draft reply truncated at max_tokens=%s after %.1fs; raise "
                "PIPELINE_DRAFT_MIN_TOKENS / _MAX_TOKENS for this size",
                self.max_tokens,
                time.monotonic() - started,
            )
            raise DraftProviderError(
                "draft LLM reply was truncated (stop_reason=max_tokens); "
                "raise PIPELINE_DRAFT_MAX_TOKENS"
            )
        if not text.strip():
            LOGGER.warning("draft reply had no text content (stop_reason=%s)", stop_reason)
            raise DraftParseError("draft LLM returned no text content", raw_text=text)
        usage = self._usage(data)
        LOGGER.info(
            "draft reply: %s uncached + %s cached (%s written) in + %s out tokens "
            "in %.1fs, %s characters, cache hit rate %.1f%%",
            usage.input_tokens,
            usage.cache_read_tokens,
            usage.cache_write_tokens,
            usage.output_tokens,
            time.monotonic() - started,
            len(text),
            usage.cache_hit_rate * 100.0,
        )
        return DraftResponse(data=extract_json_object(text), usage=usage)


class OpenAIDraftProvider:
    """Direct Chat-Completions client (httpx); one blocking call per draft.

    Works against api.openai.com and OpenAI-compatible servers via
    ``base_url``. Uses ``max_completion_tokens`` (the current parameter; the
    legacy ``max_tokens`` is rejected by reasoning models) and no sampling
    overrides, so it stays compatible across GPT and o-series models.
    """

    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        timeout_seconds: float,
        max_tokens: int,
        base_url: str = OPENAI_DEFAULT_BASE_URL,
        cache_mode: str = "explicit",
        cache_key_namespace: str = DEFAULT_CACHE_KEY_NAMESPACE,
        cache_key_shards: int = 1,
        cache_ttl: str | None = None,
        metrics: CacheMetrics | None = None,
    ) -> None:
        if cache_mode not in OPENAI_CACHE_MODES:
            raise ValueError(f"cache_mode must be one of {OPENAI_CACHE_MODES}")
        if cache_key_shards < 1:
            raise ValueError("cache_key_shards must be at least 1")
        self._api_key = api_key
        self.model = model
        self.timeout_seconds = float(timeout_seconds)
        self.max_tokens = int(max_tokens)
        self.base_url = base_url.rstrip("/")
        self.cache_key_namespace = cache_key_namespace
        self.cache_key_shards = int(cache_key_shards)
        self.cache_ttl = cache_ttl
        self.metrics = metrics if metrics is not None else CacheMetrics()
        # Guarded because one provider instance serves concurrent drafts.
        self._mode_lock = threading.Lock()
        self._cache_mode = cache_mode

    def __repr__(self) -> str:  # never expose the key
        return (
            f"OpenAIDraftProvider(model={self.model!r}, base_url={self.base_url!r}, "
            f"cache_mode={self.cache_mode!r})"
        )

    @property
    def cache_mode(self) -> str:
        with self._mode_lock:
            return self._cache_mode

    def _downgrade_cache_mode(self, detail: str) -> bool:
        """Fall back once to the next weaker caching mode.

        A server that only rejects the breakpoints can still be routed by
        ``prompt_cache_key``; one that rejects the key itself gets no caching
        fields at all. Returns True when retrying the request makes sense --
        an OpenAI-compatible server that does not know these fields must not
        take a whole settlement down with it.
        """
        # Some servers name the key inside a rejection of the options object,
        # so only a message naming ONLY the key drops routing as well.
        rejects_key = "prompt_cache_key" in detail and "prompt_cache_options" not in detail
        with self._mode_lock:
            if self._cache_mode == "off":
                return False
            self._cache_mode = "off" if rejects_key else "implicit"
            new_mode = self._cache_mode
        LOGGER.warning(
            "draft cache: server rejected prompt-cache fields (%s); continuing with cache_mode=%s",
            brief(detail),
            new_mode,
        )
        return True

    def _system_message(self, system_prompt: str | SystemPrompt, *, mode: str) -> dict:
        static, dynamic = split_system_prompt(system_prompt)
        if mode != "explicit":
            return {"role": "system", "content": static + dynamic}
        marker = {"prompt_cache_breakpoint": {"mode": "explicit"}}
        parts: list[dict[str, Any]] = [{"type": "text", "text": static, **marker}]
        if dynamic:
            parts.append({"type": "text", "text": dynamic, **marker})
        return {"role": "system", "content": parts}

    def _cache_fields(self, system_prompt: str | SystemPrompt, *, mode: str) -> dict[str, Any]:
        if mode == "off":
            return {}
        fields: dict[str, Any] = {
            "prompt_cache_key": prompt_cache_key(
                system_prompt,
                model=self.model,
                namespace=self.cache_key_namespace,
                shards=self.cache_key_shards,
            )
        }
        options: dict[str, Any] = {}
        if mode == "explicit":
            options["mode"] = "explicit"
        if self.cache_ttl:
            options["ttl"] = self.cache_ttl
        if options:
            fields["prompt_cache_options"] = options
        return fields

    def _usage(self, data: Any, *, mode: str) -> DraftUsage:
        raw = data.get("usage") if isinstance(data, dict) else None
        raw = raw if isinstance(raw, dict) else {}
        details = raw.get("prompt_tokens_details")
        details = details if isinstance(details, dict) else {}
        cache_read = _int(details.get("cached_tokens"))
        cache_write = _int(details.get("cache_write_tokens"))
        # OpenAI reports prompt_tokens as the FULL prompt including the cached
        # part; DraftUsage.input_tokens is the uncached remainder, like
        # Anthropic's, so the two providers can be summed and compared.
        prompt_tokens = _int(raw.get("prompt_tokens"))
        usage = DraftUsage(
            model=str(data.get("model") or self.model),
            input_tokens=max(prompt_tokens - cache_read - cache_write, 0),
            output_tokens=_int(raw.get("completion_tokens")),
            cache_read_tokens=cache_read,
            cache_write_tokens=cache_write,
            cache_enabled=mode != "off",
        )
        record_usage(usage, metrics=self.metrics)
        return usage

    def _payload(
        self, system_prompt: str | SystemPrompt, tail: Sequence[dict], *, mode: str
    ) -> dict:
        return {
            "model": self.model,
            "messages": [self._system_message(system_prompt, mode=mode), *tail],
            "max_completion_tokens": self.max_tokens,
            **self._cache_fields(system_prompt, mode=mode),
        }

    def draft(
        self,
        prompt: str,
        labels: Sequence[str],
        target_size: tuple[int, int, int],
        seed: int | None,
        *,
        system_prompt: str | SystemPrompt,
        candidate_variant: str | None = None,
        revision_feedback: str | None = None,
        previous_response: str | None = None,
        previous_error: str | None = None,
    ) -> dict:
        import httpx  # lazy: the API server never needs httpx unless drafting runs

        tail: list[dict] = [
            {
                "role": "user",
                "content": build_user_prompt(
                    prompt,
                    labels,
                    candidate_variant=candidate_variant,
                    revision_feedback=revision_feedback,
                ),
            },
        ]
        if previous_response is not None:
            tail.append({"role": "assistant", "content": previous_response})
            tail.append(
                {
                    "role": "user",
                    "content": _REPAIR_INSTRUCTION.format(
                        error=(previous_error or "invalid draft")[:2000]
                    ),
                }
            )
        mode = self.cache_mode
        payload = self._payload(system_prompt, tail, mode=mode)
        headers = {
            "authorization": f"Bearer {self._api_key}",
            "content-type": "application/json",
        }
        started = time.monotonic()
        LOGGER.info(
            "draft call: openai model=%s max_tokens=%s target=%sx%sx%s %s",
            self.model,
            self.max_tokens,
            *target_size,
            "repair" if previous_response is not None else "first attempt",
        )
        try:
            response = httpx.post(
                f"{self.base_url}/chat/completions",
                json=payload,
                headers=headers,
                timeout=self.timeout_seconds,
            )
        except httpx.HTTPError as exception:  # message contains URL/reason, never headers
            LOGGER.warning(
                "draft call failed after %.1fs: %s: %s",
                time.monotonic() - started,
                type(exception).__name__,
                brief(exception),
            )
            raise DraftProviderError(
                f"draft LLM request failed: {type(exception).__name__}: {exception}"
            ) from exception
        if response.status_code == 400 and mode != "off":
            detail = _error_detail(response)
            if "prompt_cache" in detail and self._downgrade_cache_mode(detail):
                mode = self.cache_mode
                response = httpx.post(
                    f"{self.base_url}/chat/completions",
                    json=self._payload(system_prompt, tail, mode=mode),
                    headers=headers,
                    timeout=self.timeout_seconds,
                )
        if response.status_code != 200:
            detail = _error_detail(response)
            # Status and body, because the two answer different questions: 429
            # against 400 is "wait" against "the request was wrong", and only
            # the body says which. Headers are never logged -- they carry the key.
            LOGGER.warning(
                "draft call rejected after %.1fs: HTTP %s %s",
                time.monotonic() - started,
                response.status_code,
                brief(detail),
            )
            raise DraftProviderError(
                f"draft LLM request failed with HTTP {response.status_code}: {detail}"
            )
        data = response.json()
        choices = data.get("choices") or []
        if not choices:
            LOGGER.warning("draft reply contained no choices: %s", brief(data))
            raise DraftProviderError("draft LLM reply contained no choices")
        choice = choices[0]
        finish_reason = choice.get("finish_reason")
        if finish_reason == "content_filter":
            LOGGER.warning("draft call declined by the model (finish_reason=content_filter)")
            raise DraftProviderError("draft LLM declined the request (finish_reason=content_filter)")
        text = (choice.get("message") or {}).get("content") or ""
        if finish_reason == "length":
            # A truncated reply is unusable and the repair retry cannot mend it
            # -- it was cut off, not wrong. On a reasoning model the reasoning
            # counts against the same ceiling, so a reply can be truncated with
            # very little visible text; the counts below say which happened.
            usage = data.get("usage") or {}
            LOGGER.error(
                "draft reply truncated at max_completion_tokens=%s after %.1fs "
                "(%s completion tokens, %s of them reasoning, %s visible characters); "
                "raise PIPELINE_DRAFT_MIN_TOKENS / _MAX_TOKENS for this size",
                self.max_tokens,
                time.monotonic() - started,
                usage.get("completion_tokens") or 0,
                (usage.get("completion_tokens_details") or {}).get("reasoning_tokens") or 0,
                len(text),
            )
            raise DraftProviderError(
                "draft LLM reply was truncated (finish_reason=length); "
                "raise PIPELINE_DRAFT_MAX_TOKENS"
            )
        if not text.strip():
            LOGGER.warning("draft reply had no text content (finish_reason=%s)", finish_reason)
            raise DraftParseError("draft LLM returned no text content", raw_text=text)
        reasoning = ((data.get("usage") or {}).get("completion_tokens_details") or {}).get(
            "reasoning_tokens"
        ) or 0
        usage = self._usage(data, mode=mode)
        LOGGER.info(
            "draft reply: %s uncached + %s cached (%s written) in + %s out tokens "
            "(%s reasoning) in %.1fs, %s characters, cache hit rate %.1f%%",
            usage.input_tokens,
            usage.cache_read_tokens,
            usage.cache_write_tokens,
            usage.output_tokens,
            reasoning,
            time.monotonic() - started,
            len(text),
            usage.cache_hit_rate * 100.0,
        )
        return DraftResponse(data=extract_json_object(text), usage=usage)


def _error_detail(response) -> str:
    try:
        body = response.json()
        message = body.get("error", {}).get("message")
        if isinstance(message, str):
            return message[:300]
    except ValueError:
        pass
    return response.text[:300]


class StaticDraftProvider:
    """Canned drafts for tests and the offline bake-off path (no network).

    Returns a bare ``dict`` rather than a :class:`DraftResponse` on purpose:
    it spends no tokens, so it has no usage to report, and it keeps the draft
    service's compatibility path for providers that predate usage reporting
    exercised by the normal test run.

    ``responses`` entries are either parsed dicts or raw strings; strings run
    through the same JSON extraction as real replies, so a broken string
    simulates a parse failure. When the list is exhausted the last entry
    repeats (or a ``DraftProviderError`` is raised with ``repeat_last=False``).
    """

    def __init__(self, responses: Sequence[dict | str], *, repeat_last: bool = True) -> None:
        if not responses:
            raise ValueError("StaticDraftProvider needs at least one canned response")
        self._responses = list(responses)
        self._repeat_last = repeat_last
        self.calls = 0

    def draft(
        self,
        prompt: str,
        labels: Sequence[str],
        target_size: tuple[int, int, int],
        seed: int | None,
        *,
        system_prompt: str | SystemPrompt,
        candidate_variant: str | None = None,
        revision_feedback: str | None = None,
        previous_response: str | None = None,
        previous_error: str | None = None,
    ) -> dict:
        index = self.calls
        if index >= len(self._responses):
            if not self._repeat_last:
                raise DraftProviderError("StaticDraftProvider ran out of canned responses")
            index = len(self._responses) - 1
        self.calls += 1
        response = self._responses[index]
        if isinstance(response, str):
            return extract_json_object(response)
        return copy.deepcopy(response)
