"""LLM draft stage: a frontier LLM designs the finished build.

The draft is a tiny JSON box-DSL (see `dsl`), rasterized deterministically to a
target-sized voxel volume (`interpreter`), given its neighbourhood-dependent
block states (`state_resolver`) and composed with the captured world
(`backend`). The result uses the exact Minecraft ids written by the draft;
there is no model vocabulary or later repaint stage.

The system prompt is ordered so its request-independent part comes first; both
HTTP providers put an explicit prompt-cache breakpoint there and report what
the cache did through `metrics`.

The package has no ML runtime; its third-party imports are
numpy (rasterization) and, lazily, httpx (the Anthropic provider).
"""

from building_inference.draft.dsl import DSL_VERSION, DraftDsl, DraftValidationError, validate_draft
from building_inference.draft.metrics import CacheMetrics, DraftUsage, summarize_usages
from building_inference.draft.prompt_builder import (
    SystemPrompt,
    build_split_system_prompt,
    build_static_system_prompt,
    build_system_prompt,
)
from building_inference.draft.provider import (
    AnthropicDraftProvider,
    DraftParseError,
    DraftProvider,
    DraftProviderError,
    OpenAIDraftProvider,
    StaticDraftProvider,
    prompt_cache_key,
)
from building_inference.draft.service import (
    DraftGenerationResult,
    DraftGenerationTrace,
    generate_draft,
    generate_draft_dsl,
)

__all__ = [
    "DSL_VERSION",
    "CacheMetrics",
    "DraftUsage",
    "SystemPrompt",
    "build_split_system_prompt",
    "build_static_system_prompt",
    "build_system_prompt",
    "prompt_cache_key",
    "summarize_usages",
    "DraftDsl",
    "DraftValidationError",
    "validate_draft",
    "DraftProvider",
    "DraftProviderError",
    "DraftParseError",
    "AnthropicDraftProvider",
    "OpenAIDraftProvider",
    "StaticDraftProvider",
    "DraftGenerationResult",
    "DraftGenerationTrace",
    "generate_draft",
    "generate_draft_dsl",
]
