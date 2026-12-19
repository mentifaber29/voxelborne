"""What one draft call consumed, including what its prompt cache did.

:class:`DraftUsage` is the single usage record in the draft path: the providers
build one per HTTP call, :mod:`service` sums them over the repair retry, and
the backend hands the total to the job as ``GenerationUsage``. Only counts and
a model name -- nothing here can carry a credential or prompt text, which is
why it is safe to persist and to serve over ``/v1``.

Two consumers read the individual calls. A per-request collector
(:func:`collect_usages`) is what the draft service uses to sum one request, and
an optional long-lived :class:`CacheMetrics` sink on the provider aggregates a
whole process for a log line. The collector is a
:class:`~contextvars.ContextVar` rather than an attribute on the provider,
because one provider instance serves several concurrent drafts and an
attribute would race between them.

Token counts are provider-specific in name only:

``input_tokens``        prompt tokens billed at the uncached rate
``cache_read_tokens``   Anthropic ``cache_read_input_tokens`` / OpenAI
                        ``prompt_tokens_details.cached_tokens``
``cache_write_tokens``  Anthropic ``cache_creation_input_tokens`` / OpenAI
                        ``prompt_tokens_details.cache_write_tokens``
"""
from __future__ import annotations

import threading
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Any, Iterator, Sequence


@dataclass(frozen=True, slots=True)
class DraftUsage:
    """What one provider call consumed, for cost accounting.

    ``input_tokens`` is the UNCACHED remainder of the prompt, not the whole
    prompt: it is what Anthropic reports natively, and the OpenAI provider
    subtracts the cached and written parts so the two mean the same thing.
    :attr:`prompt_tokens` is the whole prompt again when that is what you want.
    """

    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0
    #: False when caching was switched off, or when the provider fell back
    #: because the server rejected the cache fields. Keeps a zero hit rate
    #: explainable after the fact instead of looking like a broken prompt.
    cache_enabled: bool = True
    #: A pre-warm call: it wrote the cache and generated nothing.
    warmup: bool = False

    @property
    def total_tokens(self) -> int:
        return self.input_tokens + self.output_tokens

    @property
    def prompt_tokens(self) -> int:
        """Every prompt token of the call, cached or not."""
        return self.input_tokens + self.cache_read_tokens + self.cache_write_tokens

    @property
    def cache_hit_rate(self) -> float:
        """Share of prompt tokens served from the cache (0.0 when empty)."""
        total = self.prompt_tokens
        return self.cache_read_tokens / total if total else 0.0

    def __add__(self, other: "DraftUsage | None") -> "DraftUsage":
        if other is None:
            return self
        return DraftUsage(
            model=self.model or other.model,
            input_tokens=self.input_tokens + other.input_tokens,
            output_tokens=self.output_tokens + other.output_tokens,
            cache_read_tokens=self.cache_read_tokens + other.cache_read_tokens,
            cache_write_tokens=self.cache_write_tokens + other.cache_write_tokens,
            # A sum is only "cached" if every call in it was.
            cache_enabled=self.cache_enabled and other.cache_enabled,
            warmup=self.warmup and other.warmup,
        )

    def as_dict(self) -> dict[str, Any]:
        return {
            "model": self.model,
            "input_tokens": self.input_tokens,
            "output_tokens": self.output_tokens,
            "cache_read_tokens": self.cache_read_tokens,
            "cache_write_tokens": self.cache_write_tokens,
            "prompt_tokens": self.prompt_tokens,
            "total_tokens": self.total_tokens,
            "cache_hit_rate": round(self.cache_hit_rate, 6),
            "cache_enabled": self.cache_enabled,
            "warmup": self.warmup,
        }


def summarize_usages(usages: Sequence[DraftUsage]) -> dict[str, Any]:
    """Totals over a group of calls, in the same shape as one call."""
    input_tokens = sum(usage.input_tokens for usage in usages)
    cache_read = sum(usage.cache_read_tokens for usage in usages)
    cache_write = sum(usage.cache_write_tokens for usage in usages)
    output_tokens = sum(usage.output_tokens for usage in usages)
    prompt_tokens = input_tokens + cache_read + cache_write
    return {
        "calls": len(usages),
        "warmup_calls": sum(1 for usage in usages if usage.warmup),
        "input_tokens": input_tokens,
        "cache_read_tokens": cache_read,
        "cache_write_tokens": cache_write,
        "output_tokens": output_tokens,
        "prompt_tokens": prompt_tokens,
        "cache_hit_rate": round(cache_read / prompt_tokens, 6) if prompt_tokens else 0.0,
    }


class CacheMetrics:
    """Thread-safe totals over every call made through one provider."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._usages: list[DraftUsage] = []

    def record(self, usage: DraftUsage) -> None:
        with self._lock:
            self._usages.append(usage)

    def usages(self) -> tuple[DraftUsage, ...]:
        with self._lock:
            return tuple(self._usages)

    def snapshot(self) -> dict[str, Any]:
        return summarize_usages(self.usages())

    def format_line(self) -> str:
        """One-line summary for a log message."""
        snapshot = self.snapshot()
        return (
            f"calls={snapshot['calls']} (warmup={snapshot['warmup_calls']}) "
            f"prompt_tokens={snapshot['prompt_tokens']} "
            f"cache_read={snapshot['cache_read_tokens']} "
            f"cache_write={snapshot['cache_write_tokens']} "
            f"uncached={snapshot['input_tokens']} "
            f"output={snapshot['output_tokens']} "
            f"hit_rate={snapshot['cache_hit_rate']:.1%}"
        )


_current_usages: ContextVar[list[DraftUsage] | None] = ContextVar(
    "draft_usages", default=None
)


@contextmanager
def collect_usages() -> Iterator[list[DraftUsage]]:
    """Collect the usages reported inside the block (per thread/task)."""
    collected: list[DraftUsage] = []
    token = _current_usages.set(collected)
    try:
        yield collected
    finally:
        _current_usages.reset(token)


def record_usage(usage: DraftUsage, *, metrics: CacheMetrics | None = None) -> None:
    """Report one call to the active collector and to the process-wide sink."""
    collected = _current_usages.get()
    if collected is not None:
        collected.append(usage)
    if metrics is not None:
        metrics.record(usage)


__all__ = [
    "CacheMetrics",
    "DraftUsage",
    "collect_usages",
    "record_usage",
    "summarize_usages",
]
