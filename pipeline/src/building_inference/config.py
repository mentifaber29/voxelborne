from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

from building_inference.api.browser_guard import allowed_host_names



class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_prefix="PIPELINE_",
        extra="ignore",
    )

    host: str = "127.0.0.1"
    port: int = 8766
    data_dir: Path = Path("data")
    database_path: Path = Path("data/inference.sqlite3")
    api_keys: Annotated[tuple[str, ...], NoDecode] = ()
    # sec2: names besides 127.0.0.1, localhost and the address a connection came in on that this
    # service answers to (a LAN name of the machine; "*" turns the check off). Comma separated.
    allowed_hosts: Annotated[tuple[str, ...], NoDecode] = ()
    local_backend_delay_seconds: float = 0.35
    max_context_bytes: int = 67_108_864
    max_result_bytes: int = 67_108_864
    max_uncompressed_schematic_bytes: int = 268_435_456
    max_target_volume: int = 4_000_000
    max_context_volume: int = 4_000_000
    max_context_margin: int = 32
    max_keep_regions: int = 16
    # The deterministic rasterizer works at individual voxel granularity.
    generation_alignment: int = 1
    #: Level for the service's own ``pipeline.*`` loggers, applied by the CLI
    #: entry point. DEBUG adds the prompts and replies themselves, which are
    #: large -- INFO already carries every call, its cost and every failure.
    log_level: str = "INFO"
    max_concurrent_jobs_per_key: int = 6
    result_ttl_seconds: int = 86_400
    sse_heartbeat_seconds: float = 15.0
    cleanup_interval_seconds: float = 60.0

    protocol_version: str = "1.0"
    palette_id: str = "vanilla-300"
    palette_version: str = "1"

    @field_validator("api_keys", mode="before")
    @classmethod
    def split_api_keys(cls, value: object) -> object:
        if isinstance(value, str):
            return tuple(part.strip() for part in value.split(",") if part.strip())
        return value

    @field_validator("allowed_hosts", mode="before")
    @classmethod
    def split_allowed_hosts(cls, value: object) -> object:
        return allowed_host_names(value)

    @field_validator(
        "max_context_bytes",
        "max_result_bytes",
        "max_uncompressed_schematic_bytes",
        "max_target_volume",
        "max_context_volume",
        "max_context_margin",
        "max_keep_regions",
        "generation_alignment",
        "max_concurrent_jobs_per_key",
        "result_ttl_seconds",
    )
    @classmethod
    def positive_integer(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("must be positive")
        return value

    @field_validator("local_backend_delay_seconds", "sse_heartbeat_seconds", "cleanup_interval_seconds")
    @classmethod
    def positive_number(cls, value: float) -> float:
        if value <= 0:
            raise ValueError("must be positive")
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()
