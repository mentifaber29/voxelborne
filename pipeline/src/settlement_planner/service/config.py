"""Planner settings, from ``PIPELINE_PLANNER_*`` and ``.env``.

Separate prefix from the inference service on purpose: the two run as separate
processes with separate lifetimes, and sharing an environment namespace would
make "which service did I just reconfigure" a question.
"""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

from building_inference.api.browser_guard import allowed_host_names
from settlement_planner.program import MAX_PLOTS


class PlannerSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="PIPELINE_PLANNER_", env_file=".env", extra="ignore"
    )

    host: str = "127.0.0.1"
    port: int = 8768
    #: sec2: names besides 127.0.0.1, localhost and the address a connection came in on that the
    #: planner answers to (a LAN name of the machine; ``*`` turns the check off). Comma separated.
    allowed_hosts: Annotated[tuple[str, ...], NoDecode] = ()

    data_dir: Path = Path("data/planner")
    database_path: Path | None = None

    #: The world API: terrain, block registry, capture, apply, undo.
    world_api_url: str = "http://127.0.0.1:8767"
    world_api_token: str = ""
    #: The inference service. The planner drives `/v1` itself rather than
    #: letting the mod do it, so it sees every prompt, job and token.
    inference_url: str = "http://127.0.0.1:8766"
    inference_token: str = ""

    #: Maximum seam margin a plan starts with. The actual ring around each
    #: draft box is selected from footprint and foundation fit.
    # Per-plot seams grow from 1 up to this cap according to footprint and
    # accepted cut/fill. Eight keeps large/sloped buildings out of the fixed
    # four-block transition that was designed around cottages.
    default_blend_margin: int = 8

    #: Building foundations are always prepared by the deterministic
    #: heightfield planner and 3D compositor.
    terraform_cleanup_halo: int = Field(default=6, ge=0, le=16)
    terraform_tree_capture_halo: int = Field(default=8, ge=0, le=32)
    terraform_subsurface_depth: int = Field(default=4, ge=1, le=16)
    terraform_canopy_clearance: int = Field(default=48, ge=0, le=96)
    terraform_survey_tolerance: int = Field(default=1, ge=0, le=8)

    #: Who writes the blocks. ``world``: the world API places each result
    #: (admin mode: the mod, or a vanilla backend). ``agents``: nothing is
    #: placed by command; each result becomes a work package (a foundation,
    #: a building, a road) that agents build block by block in survival, and
    #: report back on (`/api/packages`). The world API is still read for the
    #: survey and the captures.
    placement: Literal["world", "agents"] = "world"
    #: In ``agents`` mode, how often a capture that waits for an open package
    #: over its box looks again, besides being woken when one is reported.
    package_poll_seconds: float = Field(default=5.0, gt=0)
    #: ct37: how often a plot is tried in all before it is given up (1: a failure is final, as
    #: before the round), and how long it waits before its next try (times the tries behind it).
    plot_tries: int = Field(default=3, ge=1, le=10)
    plot_retry_seconds: float = Field(default=20.0, ge=0)

    #: How many buildings may be generated at once.
    #:
    #: What overlaps is the draft stage: a rate-limited call to the LLM
    #: provider, and where a settlement spends nearly all of its wall clock.
    #: Capture and apply stay serial (one world, one logical server thread).
    #: Raising this setting buys provider-call concurrency.
    #:
    #: Pick it from your provider tier: tokens per minute divided by roughly
    #: prompt plus the per-building completion ceiling. At 500k TPM that is
    #: about 30 for cottage-sized buildings and about 10 for arena-sized ones.
    #: The planner reads the inference service's
    #: ``max_concurrent_jobs_per_key`` capability and locally queues any excess
    #: workers. Raise ``PIPELINE_MAX_CONCURRENT_JOBS_PER_KEY`` on the inference
    #: service as well when this setting should produce more actual overlap.
    #:
    #: Six keeps the default useful on the 500k TPM tier without making one
    #: release burst needlessly aggressive. A token budget can overshoot by
    #: this many buildings because usage is known only after a call completes.
    max_parallel_builds: int = Field(default=6, ge=1, le=64)

    #: Level for the planner's own ``pipeline.*`` loggers, applied by the CLI
    #: entry point. DEBUG adds the prompts and replies themselves, which are
    #: large -- INFO already carries every model call, its cost and every
    #: failure with the reason attached.
    log_level: str = "INFO"
    #: Plans start with no budget. A ceiling is a deliberate act, because the
    #: number that matters depends on the settlement.
    default_token_budget: int | None = None
    #: The owner's one budget over the agents and the pipeline (round w9): the
    #: agent's control service, asked before every model call and told after
    #: it (``service/owner_budget.py``). Blank: no such budget.
    owner_budget_url: str | None = None

    # --------------------------------------------------- the abstract stage
    #: Which API the settlement composer calls. Blank means the stage is off
    #: and `POST /plans/{id}/compose` says so instead of failing obscurely --
    #: the planner is fully usable by hand, so an unconfigured model is a
    #: missing feature and not a broken service.
    llm_provider: str = ""
    llm_model: str = "gpt-5.6-sol"
    #: Server-to-server secret. Falls back to the provider's conventional
    #: variable (read from the process's environment, not from ``.env``) so a
    #: machine that already runs the draft stage needs no second copy of the
    #: same key.
    llm_api_key: SecretStr | None = None
    #: For OpenAI-compatible servers. Blank uses api.openai.com.
    llm_base_url: str = ""
    llm_timeout_seconds: float = Field(default=300.0, gt=0)
    #: A twenty-building program with a full prompt each runs a few thousand
    #: tokens; the headroom is for a settlement at the ceiling.
    llm_max_tokens: int = Field(default=16_000, gt=0)
    #: A ceiling on one composition for an operator who wants one: a
    #: settlement is real money. None unless set (w14; it was 48): how much is
    #: built is the owner's to say.
    max_composed_plots: int = Field(default=MAX_PLOTS, ge=1)

    #: ct1: the most buildings one district of a town holds: what one answer of
    #: the composer carries with room to spare, on ground one bot has loaded.
    district_plots: int = Field(default=40, ge=2, le=400)
    #: ct1: how long a district stays its site manager's without a sign of it.
    district_hold_seconds: float = Field(default=300.0, gt=0)
    #: ct1: how long a question about a district's ground waits for an agent's answer.
    world_relay_timeout_seconds: float = Field(default=60.0, gt=0)

    #: Refuses a survey whose answer would not fit a response: 2048 by 2048
    #: columns (w14; it was 512 by 512, "bigger than the mod would answer").
    max_survey_columns: int = 4_194_304
    #: Decompression bound when reading a stored schematic back for the viewer.
    max_schematic_bytes: int = 64 * 1_024 * 1_024

    request_timeout_seconds: float = Field(default=60.0, gt=0)
    #: How long one building may take end to end. A provider call can take
    #: minutes, and giving up early would abandon work that was already paid for.
    generation_timeout_seconds: float = Field(default=1_800.0, gt=0)

    @field_validator("allowed_hosts", mode="before")
    @classmethod
    def _split_allowed_hosts(cls, value: object) -> object:
        return allowed_host_names(value)

    @field_validator("llm_provider")
    @classmethod
    def _known_provider(cls, value: str) -> str:
        allowed = {"", "openai", "anthropic"}
        text = str(value).strip().lower()
        if text not in allowed:
            raise ValueError("llm_provider must be blank, 'openai' or 'anthropic'")
        return text

    @field_validator("database_path", "default_token_budget", mode="before")
    @classmethod
    def _blank_means_unset(cls, value):
        """An empty value in a ``.env`` means "not configured", not "empty".

        ``PIPELINE_PLANNER_DEFAULT_TOKEN_BUDGET=`` is how a person writes "no
        budget" in a dotenv file -- there is no way to write None. Without this
        the service refuses to start on its own documented example file, which
        is the worst possible first impression.
        """
        if isinstance(value, str) and not value.strip():
            return None
        return value

    def default_materials(self) -> str:
        """The materials level a new plan starts with: ``any`` or ``survival``.

        Which blocks a building may be made of (the inference service's
        draft/block_policy.py) is the plan's own setting, changed on the page
        and not here: a setting of the process would mean a restart for every
        settlement that wants the other level. What the process knows is who
        places the blocks, and that decides where a plan starts: ``survival``
        when agents build them by hand, ``any`` when the world API places them
        by command.
        """
        return "survival" if self.placement == "agents" else "any"

    def resolved_database_path(self) -> Path:
        return self.database_path or (self.data_dir / "planner.sqlite3")

    def blob_dir(self) -> Path:
        return self.data_dir / "blobs"

    def resolved_llm_api_key(self) -> str:
        """The key for the configured provider, or empty if there is none.

        Read straight from the environment as a fallback rather than declared
        as a field, because ``OPENAI_API_KEY`` is not a planner setting -- it
        is the variable the machine already has, and claiming the name under
        the planner's prefix would make it look like one.
        """
        if self.llm_api_key is not None and self.llm_api_key.get_secret_value().strip():
            return self.llm_api_key.get_secret_value().strip()
        variable = "ANTHROPIC_API_KEY" if self.llm_provider == "anthropic" else "OPENAI_API_KEY"
        return os.environ.get(variable, "").strip()

    def composer_enabled(self) -> bool:
        return bool(self.llm_provider) and bool(self.resolved_llm_api_key())


@lru_cache
def get_settings() -> PlannerSettings:
    return PlannerSettings()


__all__ = ["PlannerSettings", "get_settings"]
