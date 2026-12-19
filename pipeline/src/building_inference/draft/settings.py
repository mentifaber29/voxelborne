"""Configuration for the LLM draft backend."""
from __future__ import annotations

from pydantic import AliasChoices, Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class DraftBackendSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_prefix="PIPELINE_DRAFT_",
        extra="ignore",
        populate_by_name=True,
    )

    provider: str = "anthropic"
    api_key: SecretStr | None = None
    anthropic_api_key: SecretStr | None = Field(
        default=None, validation_alias=AliasChoices("ANTHROPIC_API_KEY")
    )
    openai_api_key: SecretStr | None = Field(
        default=None, validation_alias=AliasChoices("OPENAI_API_KEY")
    )
    model: str = "claude-sonnet-5"
    openai_base_url: str = "https://api.openai.com/v1"
    timeout_seconds: float = 300.0
    max_tokens: int = 48_000
    min_tokens: int = 12_000
    tokens_base: int = 4_000
    tokens_per_edge: int = 700
    # Provider-side PROMPT caching: it makes the calls cheaper (there is no
    # cache of finished drafts; every draft is a call). Every draft request
    # shares a large system prefix, so both providers put an explicit cache
    # breakpoint at its end (draft/provider.py).
    # false restores the uncached request shape byte for byte.
    prompt_cache: bool = True
    # Anthropic cache lifetime: "5m" (default, cheapest write) or "1h" (double
    # write premium; only pays off when calls sharing the prefix are more than
    # five minutes apart).
    cache_ttl: str = "5m"
    # OpenAI breakpoint placement: "explicit" (we mark the prefix end),
    # "implicit" (server picks -- it lands after the varying user message) or
    # "off" for a compatible server that rejects the fields.
    openai_cache_mode: str = "explicit"
    # Namespace of OpenAI's prompt_cache_key; the prefix digest is appended.
    cache_key_namespace: str = "building-draft"
    # Split the routing key over N shards when one prefix takes more than ~15
    # requests/minute (OpenAI's documented cache-overflow threshold).
    cache_key_shards: int = 1
    # Write the shared prefix with a max_tokens=0 prefill before the first
    # draft of a batch, so the parallel calls read it instead of racing to
    # write it. Anthropic only; other providers ignore it.
    prewarm_cache: bool = True

    @field_validator("provider")
    @classmethod
    def known_provider(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in {"anthropic", "openai"}:
            raise ValueError("provider must be 'anthropic' or 'openai'")
        return normalized

    @field_validator("timeout_seconds")
    @classmethod
    def positive_timeout(cls, value: float) -> float:
        if value <= 0:
            raise ValueError("timeout_seconds must be positive")
        return value

    @field_validator("max_tokens", "min_tokens", "tokens_base", "tokens_per_edge")
    @classmethod
    def positive_budget(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("token budget values must be positive")
        return value

    @field_validator("cache_ttl")
    @classmethod
    def known_cache_ttl(cls, value: str) -> str:
        from building_inference.draft.provider import ANTHROPIC_CACHE_TTLS

        normalized = value.strip().lower()
        if normalized not in ANTHROPIC_CACHE_TTLS:
            raise ValueError(f"cache_ttl must be one of {ANTHROPIC_CACHE_TTLS}")
        return normalized

    @field_validator("openai_cache_mode")
    @classmethod
    def known_cache_mode(cls, value: str) -> str:
        from building_inference.draft.provider import OPENAI_CACHE_MODES

        normalized = value.strip().lower()
        if normalized not in OPENAI_CACHE_MODES:
            raise ValueError(f"openai_cache_mode must be one of {OPENAI_CACHE_MODES}")
        return normalized

    @field_validator("cache_key_shards")
    @classmethod
    def positive_shards(cls, value: int) -> int:
        if value < 1:
            raise ValueError("cache_key_shards must be at least 1")
        return value

    def resolved_api_key(self) -> SecretStr | None:
        fallback = self.anthropic_api_key if self.provider == "anthropic" else self.openai_api_key
        for candidate in (self.api_key, fallback):
            if candidate is not None and candidate.get_secret_value().strip():
                return candidate
        return None

    def token_budget(self, target_size: tuple[int, int, int]) -> int:
        volume = max(1, target_size[0] * target_size[1] * target_size[2])
        budget = self.tokens_base + self.tokens_per_edge * volume ** (1.0 / 3.0)
        return int(min(self.max_tokens, max(self.min_tokens, budget)))


__all__ = ["DraftBackendSettings"]
