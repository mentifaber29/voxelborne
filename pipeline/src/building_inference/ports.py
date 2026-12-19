from __future__ import annotations

import inspect
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, Protocol

from building_inference.domain import GenerationManifest, JobEvent, JobRecord


ProgressCallback = Callable[[str, float | None], Awaitable[None]]

#: Reports what a paid stage consumed, at the moment it is consumed.
#:
#: Separate from :class:`GenerationArtifacts` because a return value only
#: exists when the generation succeeds, and money is spent before that is
#: known. A job that pays for a draft and then dies in the model would report
#: nothing at all through the return path, which lets a client with a token
#: budget spend without limit as long as it keeps failing.
UsageCallback = Callable[["GenerationUsage"], Awaitable[None]]


def accepts_keyword(function, name: str) -> bool:
    """Whether a callable takes this keyword, directly or through ``**kwargs``.

    Additive port fields are only additive if a caller can tell. Without this
    check, adding an optional callback to a Protocol method breaks every
    implementation written before it -- which is exactly what "additive" is
    supposed to rule out.
    """
    try:
        parameters = inspect.signature(function).parameters
    except (TypeError, ValueError):  # builtins and other unintrospectables
        return False
    if name in parameters:
        return True
    return any(p.kind is inspect.Parameter.VAR_KEYWORD for p in parameters.values())


@dataclass(frozen=True, slots=True)
class GenerationUsage:
    """What one generation cost, in provider tokens.

    Deliberately model-agnostic: counts and a model name, nothing that names a
    provider endpoint or could carry a credential. A backend with no paid stage
    reports nothing, and a cache hit reports nothing either, because it spent
    nothing.

    This exists so a client can *enforce* a budget rather than discover the
    bill afterwards. A settlement planner submitting a hundred buildings is the
    case that makes it necessary: without a per-job number it can only count
    requests, and requests are not what costs money.
    """

    model: str = ""
    #: Prompt tokens billed at the UNCACHED rate -- not the whole prompt. The
    #: two below are the rest of it, split by what the provider's prompt cache
    #: did with them, and they are what makes a bill that suddenly doubles
    #: diagnosable: the same build re-read instead of re-processed costs about
    #: a tenth as much, and only this split shows which happened.
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0

    @property
    def total_tokens(self) -> int:
        return int(self.input_tokens) + int(self.output_tokens)

    @property
    def prompt_tokens(self) -> int:
        """Every prompt token the call processed, cached or not."""
        return (
            int(self.input_tokens) + int(self.cache_read_tokens) + int(self.cache_write_tokens)
        )

    @property
    def cache_hit_rate(self) -> float:
        """Share of prompt tokens served from the provider's cache."""
        total = self.prompt_tokens
        return int(self.cache_read_tokens) / total if total else 0.0


@dataclass(frozen=True)
class GenerationArtifacts:
    """What one generation produced: the target schematic plus optional extras.

    `draft` is the raw rasterized LLM draft in exactly the target dimensions --
    the massing the local model was handed before it repainted it. It is a
    developer aid (the mod can switch between draft and result to see what the
    model made of the sketch), so it is optional in every sense: backends
    without a draft stage never set it, backends with one only set it when they
    were configured to expose it, and a broken draft is dropped rather than
    allowed to fail the generation.

    `usage` is what the paid stage consumed, when there was one.
    """

    schematic: bytes
    draft: bytes | None = None
    usage: GenerationUsage | None = None

    @staticmethod
    def of(value: "GenerationArtifacts | bytes") -> "GenerationArtifacts":
        """Normalize a backend return value; returning plain bytes stays valid."""
        if isinstance(value, GenerationArtifacts):
            return value
        return GenerationArtifacts(schematic=value)


class ModelBackend(Protocol):
    @property
    def name(self) -> str: ...

    @property
    def fine_active(self) -> bool: ...

    async def generate(
        self,
        *,
        job_id: str,
        manifest: GenerationManifest,
        context_schematic: bytes,
        progress: ProgressCallback,
        on_usage: UsageCallback | None = None,
    ) -> GenerationArtifacts | bytes: ...


class BlobStorage(Protocol):
    async def put(self, key: str, value: bytes) -> None: ...

    async def get(self, key: str) -> bytes: ...

    async def delete(self, key: str) -> None: ...

class JobRepository(Protocol):
    async def initialize(self) -> None: ...

    async def close(self) -> None: ...

    async def create(self, job: JobRecord) -> None: ...

    async def get(self, job_id: str) -> JobRecord | None: ...

    async def get_by_idempotency(self, owner_key: str, key: str) -> JobRecord | None: ...

    async def count_active(self, owner_key: str) -> int: ...

    async def update(self, job_id: str, **changes: Any) -> JobRecord: ...

    async def append_event(self, job_id: str, event_type: str, data: dict[str, Any]) -> JobEvent: ...

    async def list_events(self, job_id: str, after_id: int) -> list[JobEvent]: ...

    async def recoverable(self) -> list[JobRecord]: ...

    async def expired_results(self) -> list[JobRecord]: ...
