from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from enum import StrEnum
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


Vector3 = tuple[int, int, int]
MIN_SAMPLING_TEMPERATURE = 0.0
MAX_SAMPLING_TEMPERATURE = 2.0


class ClientInfo(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mod_version: str = Field(min_length=1, max_length=64)
    minecraft_version: str = Field(min_length=1, max_length=32)


class GenerationSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Sized for a *composed* brief, not a typed one. The mod sends what a
    # person wrote; the planner appends the foundation decision behind the
    # box it asks for (site descriptor, cut/fill volumes, grade layer), which
    # is another ~750 characters on top of a prompt that may already be at
    # its own 1024 ceiling. At 1024 here, every composed settlement building
    # was rejected with `invalid_manifest`. Raising an acceptance bound
    # cannot break a client that was already inside it.
    prompt: str = Field(min_length=1, max_length=4_096)
    labels: list[str] = Field(default_factory=list, max_length=32)
    # Optional design hint for the drafter. It never constrains or substitutes
    # the Minecraft block ids written by the returned DSL.
    palette: list[str] = Field(default_factory=list, max_length=64)
    # Which blocks the draft may be made of (draft/block_policy.py). "any" is
    # what v1 did before the field; "survival" leaves out what a survival
    # player cannot come by in the ordinary course of building, and a draft
    # that names such a block is rejected and repaired, never substituted.
    materials: Literal["any", "survival"] = "any"
    seed: int | None = None
    # Kept in v1 for wire compatibility; deterministic draft placement does
    # not sample a local voxel model and therefore ignores this value.
    temperature: float | None = Field(
        default=None,
        ge=MIN_SAMPLING_TEMPERATURE,
        le=MAX_SAMPLING_TEMPERATURE,
        allow_inf_nan=False,
    )
    # The production service requires this mode. The LLM writes a finished DSL
    # build in ``target.draft_region`` and deterministic code composes it with
    # the captured world.
    draft: bool = False
    # Both v1 values now select the same deterministic composition. ``model``
    # remains accepted so older clients do not break after model removal.
    seam_mode: Literal["model", "none"] = "model"


class PaletteSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=128)
    version: str = Field(min_length=1, max_length=64)


class KeepRegion(BaseModel):
    """Axis-aligned box inside the target that stays read-only context.

    Coordinates are relative to the target box minimum corner. The backend
    must leave these voxels bit-identical to the uploaded context and may only
    use them as conditioning context.
    """

    model_config = ConfigDict(extra="forbid")

    offset: Vector3
    size: Vector3


class EntranceSpec(BaseModel):
    """One exact main opening on the boundary of a draft region."""

    model_config = ConfigDict(extra="forbid")

    side: Literal["north", "east", "south", "west"]
    offset: int = Field(ge=1)


class DraftRegion(KeepRegion):
    """The LLM build box plus its optional vertical grade contract.

    ``grade_y`` is local to this box and names the solid main-floor/entrance
    layer. It is optional so existing Fabric clients keep their historical
    y=0 convention until they opt into deterministic graded placement.
    """

    grade_y: int | None = Field(default=None, ge=0)
    entrance: EntranceSpec | None = None


class TargetSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    offset: Vector3
    size: Vector3
    replacement_mode: Literal["replace_all_in_target"] = "replace_all_in_target"
    include_air: bool = True
    keep_regions: list[KeepRegion] = Field(default_factory=list, max_length=64)
    # Relative to the target/apply box. Present exactly for draft requests;
    # this is the blue draft box while ``target`` is the orange blend box.
    draft_region: DraftRegion | None = None


class ContextMargins(BaseModel):
    model_config = ConfigDict(extra="forbid")

    west: int = Field(ge=0)
    east: int = Field(ge=0)
    down: int = Field(ge=0)
    up: int = Field(ge=0)
    north: int = Field(ge=0)
    south: int = Field(ge=0)


class ContextSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    size: Vector3
    margins: ContextMargins
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    include_entities: Literal[False] = False
    include_block_entities: Literal[False] = False


class GenerationManifest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    protocol_version: Literal["1.0"]
    request_id: UUID
    client: ClientInfo
    minecraft_data_version: int = Field(gt=0)
    generation: GenerationSpec
    palette: PaletteSpec
    target: TargetSpec
    context: ContextSpec

    @model_validator(mode="after")
    def validate_geometry(self) -> "GenerationManifest":
        if any(value <= 0 for value in self.target.size):
            raise ValueError("target size values must be positive")
        if any(value <= 0 for value in self.context.size):
            raise ValueError("context size values must be positive")
        if any(value < 0 for value in self.target.offset):
            raise ValueError("target offset values must not be negative")
        for offset, size, context_size in zip(
            self.target.offset,
            self.target.size,
            self.context.size,
            strict=True,
        ):
            if offset + size > context_size:
                raise ValueError("target box must be fully contained in context")

        expected = (
            self.context.margins.west,
            self.context.margins.down,
            self.context.margins.north,
        )
        if self.target.offset != expected:
            raise ValueError("target offset must match west/down/north context margins")
        trailing = (
            self.context.size[0] - self.target.offset[0] - self.target.size[0],
            self.context.size[1] - self.target.offset[1] - self.target.size[1],
            self.context.size[2] - self.target.offset[2] - self.target.size[2],
        )
        if trailing != (
            self.context.margins.east,
            self.context.margins.up,
            self.context.margins.south,
        ):
            raise ValueError("target geometry must match east/up/south context margins")

        for region in self.target.keep_regions:
            if any(value <= 0 for value in region.size):
                raise ValueError("keep region size values must be positive")
            if any(value < 0 for value in region.offset):
                raise ValueError("keep region offset values must not be negative")
            for offset, size, target_size in zip(
                region.offset,
                region.size,
                self.target.size,
                strict=True,
            ):
                if offset + size > target_size:
                    raise ValueError("keep region must be fully contained in the target box")
        draft_region = self.target.draft_region
        if self.generation.draft != (draft_region is not None):
            raise ValueError(
                "target.draft_region must be present exactly when generation.draft is true"
            )
        if self.generation.seam_mode == "none" and not self.generation.draft:
            raise ValueError("generation.seam_mode='none' requires generation.draft=true")
        if draft_region is not None:
            if any(value <= 0 for value in draft_region.size):
                raise ValueError("draft region size values must be positive")
            if any(value < 0 for value in draft_region.offset):
                raise ValueError("draft region offset values must not be negative")
            for offset, size, target_size in zip(
                draft_region.offset,
                draft_region.size,
                self.target.size,
                strict=True,
            ):
                if offset + size > target_size:
                    raise ValueError("draft region must be fully contained in the target box")
            if draft_region.grade_y is not None and draft_region.grade_y >= draft_region.size[1]:
                raise ValueError("draft region grade_y must be inside its local Y range")
            if draft_region.entrance is not None:
                if draft_region.grade_y is None:
                    raise ValueError("draft region entrance requires grade_y")
                if draft_region.grade_y + 2 >= draft_region.size[1]:
                    raise ValueError("draft region entrance needs two air blocks above grade_y")
                side = draft_region.entrance.side
                axis = draft_region.size[0] if side in {"north", "south"} else draft_region.size[2]
                if draft_region.entrance.offset >= axis - 1:
                    raise ValueError("draft region entrance offset must stay clear of facade corners")
        return self

    @property
    def target_volume(self) -> int:
        x, y, z = self.target.size
        return x * y * z


class JobStatus(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    SUCCEEDED = "succeeded"
    FAILED = "failed"
    CANCELLED = "cancelled"
    EXPIRED = "expired"


TERMINAL_STATUSES = {
    JobStatus.SUCCEEDED,
    JobStatus.FAILED,
    JobStatus.CANCELLED,
    JobStatus.EXPIRED,
}


@dataclass(slots=True)
class JobRecord:
    id: str
    request_id: str
    owner_key: str
    idempotency_key: str
    request_hash: str
    manifest_json: str
    context_key: str
    status: JobStatus
    phase: str | None
    progress: float | None
    result_key: str | None
    result_sha256: str | None
    result_bytes: int | None
    # Optional compatibility artifact from an injected backend. Shares the
    # result lifetime and expiry.
    draft_key: str | None
    draft_sha256: str | None
    draft_bytes: int | None
    error_code: str | None
    error_detail: str | None
    error_retryable: bool
    cancellation_requested: bool
    created_at: datetime
    updated_at: datetime
    expires_at: datetime | None
    # What the paid draft stage consumed, when one ran. Appended with defaults
    # so every existing construction site keeps working unchanged -- this is an
    # additive field, and the code that never sets it should not have to know
    # it exists. Absent means no paid stage ran at all: a cache hit, or a
    # direct request with no LLM. A zero would be indistinguishable from those,
    # so the absence is what carries the meaning.
    usage_model: str | None = None
    usage_input_tokens: int | None = None
    usage_output_tokens: int | None = None
    # What the provider's prompt cache did with the rest of the prompt.
    # `usage_input_tokens` is the uncached remainder, so these three are the
    # whole prompt and each is billed at a different rate.
    usage_cache_read_tokens: int | None = None
    usage_cache_write_tokens: int | None = None

    @property
    def terminal(self) -> bool:
        return self.status in TERMINAL_STATUSES


@dataclass(frozen=True, slots=True)
class JobEvent:
    id: int
    job_id: str
    type: str
    data: dict[str, Any]
    created_at: datetime


def utc_now() -> datetime:
    return datetime.now(UTC)

