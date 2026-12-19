"""Production backend: LLM draft plus deterministic world composition."""
from __future__ import annotations

import asyncio
import hashlib
import logging
from collections import Counter
from collections.abc import Sequence

import numpy as np

from building_inference.domain import GenerationManifest
from building_inference.draft.block_policy import MATERIALS_SURVIVAL, normalize_materials
from building_inference.draft.block_rules import is_full_block, supports_block_above
from building_inference.draft.block_states import format_block_state, parse_block_state
from building_inference.draft.block_table import settle_states
from building_inference.draft.context_summary import summarize_block_names
from building_inference.draft.interpreter import LOW_STOREY, enforce_entrance, rasterize
from building_inference.draft.placement_rules import (
    protect_partial_multiblocks,
    repair_multiblocks,
)
from building_inference.draft.prompt_builder import (
    SystemPrompt,
    build_split_system_prompt,
    build_static_system_prompt,
)
from building_inference.draft.provider import (
    AnthropicDraftProvider,
    DraftProvider,
    OpenAIDraftProvider,
)
from building_inference.draft.service import DraftGenerationResult, generate_draft
from building_inference.draft.settings import DraftBackendSettings
from building_inference.draft.state_resolver import resolve_states
from building_inference.draft.walkability import open_rooms
from building_inference.ports import GenerationArtifacts, GenerationUsage, ProgressCallback
from building_inference.schematic import read_sponge_schematic, write_sponge_schematic


LOGGER = logging.getLogger("pipeline.draft.backend")
_AIR_NAMES = {"minecraft:air", "minecraft:cave_air", "minecraft:void_air"}


class DraftBackend:
    """Builds exactly what the LLM DSL describes, without a voxel model.

    The captured world is the base layer. Only explicitly written draft cells
    are overlaid, keep regions are restored, and the placement repair may add
    only the missing half of a generated bed or door into empty draft space.
    """

    def __init__(
        self,
        settings: DraftBackendSettings | None = None,
        provider: DraftProvider | None = None,
        *,
        max_uncompressed_schematic_bytes: int = 268_435_456,
    ) -> None:
        self.settings = settings or DraftBackendSettings()
        self._provider = provider
        self._max_uncompressed = int(max_uncompressed_schematic_bytes)
        #: One prompt-cache prewarm per process, however many jobs arrive at
        #: once. The lock exists because several jobs can reach the drafting
        #: phase before the first warmup has returned.
        self._prewarmed = False
        self._prewarm_lock = asyncio.Lock()

    @property
    def name(self) -> str:
        return "llm-draft-deterministic"

    @property
    def request_draft_active(self) -> bool:
        return True

    @property
    def requires_draft(self) -> bool:
        return True

    @property
    def llm_draft_active(self) -> bool:
        return self._provider is not None or self.settings.resolved_api_key() is not None

    @property
    def draft_only_active(self) -> bool:
        return True

    @property
    def usage_reporting_active(self) -> bool:
        return self.llm_draft_active

    @property
    def draft_artifact_active(self) -> bool:
        return False

    @property
    def fine_active(self) -> bool:
        return False

    async def generate(
        self,
        *,
        job_id: str,
        manifest: GenerationManifest,
        context_schematic: bytes,
        progress: ProgressCallback,
        on_usage=None,
    ) -> GenerationArtifacts:
        if not manifest.generation.draft or manifest.target.draft_region is None:
            raise ValueError("the deterministic backend requires generation.draft=true")
        if not self.llm_draft_active:
            raise RuntimeError("no API key is configured for the selected draft provider")

        await progress("decoding_context", 0.02)
        decoded = await asyncio.to_thread(
            _decode_context,
            context_schematic,
            self._max_uncompressed,
            tuple(manifest.context.size),
        )
        raw_entries, original_blocks, original_states, data_version = decoded

        draft_region = manifest.target.draft_region
        draft_size = tuple(draft_region.size)
        absolute_draft = tuple(
            manifest.target.offset[axis] + draft_region.offset[axis] for axis in range(3)
        )
        world_context = summarize_block_names(
            original_blocks,
            target_offset=absolute_draft,
            target_size=draft_size,
        ).describe()
        keep_context = _describe_keep_regions(manifest, original_blocks)
        prompt_context = world_context + ("\n\n" + keep_context if keep_context else "")
        entrance = (
            (draft_region.entrance.side, draft_region.entrance.offset)
            if draft_region.entrance is not None
            else None
        )
        # Split prompt: the request-independent prefix is what the provider
        # caches; box, grade, site and entrance follow after its breakpoint.
        system_prompt = build_split_system_prompt(
            target_size=draft_size,
            world_context=prompt_context,
            grade_y=draft_region.grade_y,
            entrance=entrance,
            materials=manifest.generation.materials,
        )

        await progress("drafting", 0.05)
        provider = self._provider or self._configured_provider(draft_size)
        await self._prewarm_prompt_cache(provider)
        generated = await self._generate_with_cancel_accounting(
            provider,
            manifest,
            draft_size,
            draft_region.grade_y,
            system_prompt,
            prompt_context,
            on_usage,
            entrance,
        )

        await progress("placing_blocks", 0.72)
        result = await asyncio.to_thread(
            self._compose,
            manifest,
            generated,
            raw_entries,
            original_blocks,
            original_states,
            data_version,
            absolute_draft,
            entrance,
        )
        await progress("encoding_schematic", 0.96)
        await progress("complete", 1.0)
        usage = generated.trace.usage
        return GenerationArtifacts(
            schematic=result,
            usage=None
            if usage is None
            else GenerationUsage(
                model=usage.model,
                input_tokens=usage.input_tokens,
                output_tokens=usage.output_tokens,
                cache_read_tokens=usage.cache_read_tokens,
                cache_write_tokens=usage.cache_write_tokens,
            ),
        )

    async def _generate_with_cancel_accounting(
        self,
        provider,
        manifest,
        draft_size,
        grade_y,
        system_prompt,
        prompt_context,
        on_usage,
        entrance=None,
    ) -> DraftGenerationResult:
        variation = str(_derive_seed(manifest.generation.seed, str(manifest.request_id)))
        work = asyncio.create_task(
            asyncio.to_thread(
                generate_draft,
                provider,
                prompt=manifest.generation.prompt,
                labels=manifest.generation.labels,
                target_size=draft_size,
                grade_y=grade_y,
                seed=manifest.generation.seed,
                system_prompt=system_prompt,
                candidate_variant=variation,
                materials=manifest.generation.materials,
                entrance=entrance,
            )
        )
        cancelled = False
        try:
            generated = await asyncio.shield(work)
        except asyncio.CancelledError:
            cancelled = True
            generated = await work
        usage = generated.trace.usage
        if usage is not None and on_usage is not None:
            await asyncio.shield(
                on_usage(
                    GenerationUsage(
                        model=usage.model,
                        input_tokens=usage.input_tokens,
                        output_tokens=usage.output_tokens,
                        cache_read_tokens=usage.cache_read_tokens,
                        cache_write_tokens=usage.cache_write_tokens,
                    )
                )
            )
        if cancelled:
            raise asyncio.CancelledError
        return generated

    async def _prewarm_prompt_cache(self, provider) -> None:
        """Write the shared prompt prefix into the provider cache, once.

        Anthropic can prefill without generating (``max_tokens=0``), so the
        first real draft reads the prefix instead of writing it. It is a
        latency trade rather than a saving -- the write is paid either way, and
        this pays it a moment earlier -- so it is worth it exactly when the
        first building of a settlement should not be the slow one.

        Marked done before the call: one attempt per process, warm or not. A
        cold cache is not a failure, so a warmup that cannot run must never
        stop the build that follows it.
        """
        if self._prewarmed or not (self.settings.prompt_cache and self.settings.prewarm_cache):
            return
        warm = getattr(provider, "warm_cache", None)
        if warm is None:  # OpenAI has no zero-output prefill
            return
        async with self._prewarm_lock:
            if self._prewarmed:
                return
            self._prewarmed = True
            prefix = SystemPrompt(static=build_static_system_prompt(), dynamic="")
            try:
                await asyncio.to_thread(warm, prefix)
            except Exception:  # noqa: BLE001 - a cold cache is not a failure
                LOGGER.warning("draft prompt-cache prewarm failed; starting cold", exc_info=True)

    def _configured_provider(self, target_size):
        secret = self.settings.resolved_api_key()
        if secret is None:  # guarded by llm_draft_active; useful for type narrowing
            raise RuntimeError("no API key is configured for the selected draft provider")
        arguments = {
            "api_key": secret.get_secret_value(),
            "model": self.settings.model,
            "timeout_seconds": self.settings.timeout_seconds,
            "max_tokens": self.settings.token_budget(target_size),
        }
        if self.settings.provider == "openai":
            return OpenAIDraftProvider(
                **arguments,
                base_url=self.settings.openai_base_url,
                cache_mode=(
                    self.settings.openai_cache_mode if self.settings.prompt_cache else "off"
                ),
                cache_key_namespace=self.settings.cache_key_namespace,
                cache_key_shards=self.settings.cache_key_shards,
            )
        return AnthropicDraftProvider(
            **arguments,
            cache_prompt=self.settings.prompt_cache,
            cache_ttl=self.settings.cache_ttl,
        )

    def _compose(
        self,
        manifest,
        generated,
        raw_entries,
        original_blocks,
        original_states,
        data_version,
        absolute_draft,
        entrance,
    ) -> bytes:
        draft = rasterize(
            generated.dsl,
            seed=_derive_seed(manifest.generation.seed, str(manifest.request_id)),
        )
        if draft.stair_notes:
            # ct25: what code did to a flight so that it can be walked.
            LOGGER.info("draft staircases, mended: %s", "; ".join(draft.stair_notes))
        stair_faults = draft.stair_faults
        region = manifest.target.draft_region
        if entrance is not None and region.grade_y is not None:
            enforce_entrance(
                draft,
                grade_y=region.grade_y,
                side=entrance[0],
                offset=entrance[1],
            )
            # ct27: walked from that entrance. A room behind a wall one cell thick gets a doorway
            # (before the states are resolved, so a torch on the cut wall goes with it).
            rooms = open_rooms(
                draft.blocks, draft.states, draft.written, grade_y=region.grade_y, entrance=entrance
            )
            if rooms.notes:
                LOGGER.info("draft rooms, opened: %s", "; ".join(rooms.notes))
            if rooms.faults:
                LOGGER.warning("draft rooms nobody can enter: %s", "; ".join(rooms.faults))
            # ct29: a flight into a storey one cell high is that storey's fault, raised or said above.
            stair_faults = tuple(fault for fault in stair_faults if LOW_STOREY not in fault)
        if stair_faults:
            # ct18: after the repair, or from a cached draft; built as it is, and said.
            LOGGER.warning("draft staircases one cannot walk: %s", "; ".join(stair_faults))
        resolved, state_report = resolve_states(
            draft,
            outside_solid=_outside_solid(original_blocks, absolute_draft, tuple(region.size)),
            # ct14: a survival draft's sea lanterns are set as lanterns, not sent to the repair.
            survival_lights=normalize_materials(manifest.generation.materials) == MATERIALS_SURVIVAL,
            # ct17: the world's full blocks in the box, for the voxels the draft leaves as they are.
            context_solid=_full_blocks(
                original_blocks[_slices(absolute_draft, tuple(region.size))],
                original_states[_slices(absolute_draft, tuple(region.size))],
            ),
        )
        if state_report.changed:
            LOGGER.info("draft states: %s", state_report.summary())

        written = np.asarray(
            resolved.written
            if resolved.written is not None
            else np.ones(resolved.blocks.shape, dtype=bool),
            dtype=bool,
        )
        # A resolver-rejected decoration falls back to the captured world;
        # explicit air from an op remains an intentional excavation.
        written &= (draft.blocks == "minecraft:air") | (resolved.blocks != "minecraft:air")

        blocks = original_blocks.copy()
        states = original_states.copy()
        writable = np.zeros(blocks.shape, dtype=bool)
        draft_slice = _slices(absolute_draft, tuple(region.size))
        writable[draft_slice] = written
        keep = _keep_mask(manifest, blocks.shape)
        writable &= ~keep
        writable, protection = protect_partial_multiblocks(blocks, states, writable)
        if protection.changed:
            LOGGER.info("draft protection: %s", protection.summary())

        local_write = writable[draft_slice]
        block_region = blocks[draft_slice]
        state_region = states[draft_slice]
        block_region[local_write] = resolved.blocks[local_write]
        state_region[local_write] = resolved.states[local_write]
        requested_solid = np.zeros(blocks.shape, dtype=bool)
        requested_solid[draft_slice] = written & (draft.blocks != "minecraft:air")

        creation_allowed = np.zeros(blocks.shape, dtype=bool)
        creation_allowed[draft_slice] = True
        creation_allowed &= ~keep
        placement = repair_multiblocks(
            blocks,
            states,
            writable=writable,
            creation_allowed=creation_allowed,
        )
        if placement.changed:
            LOGGER.info("draft placements: %s", placement.summary())

        # Failed generated fittings must not punch holes into existing walls or
        # floors. Restore what was captured at those exact cells.
        rejected = writable & requested_solid & np.isin(blocks, tuple(_AIR_NAMES))
        blocks[rejected] = original_blocks[rejected]
        states[rejected] = original_states[rejected]
        writable[rejected] = False

        entries = raw_entries.copy()
        # The last check before the file (ct9): every cell the draft writes is
        # held to the states its block has, whatever pass gave it its states.
        # The validator and the resolver have done this already, so a line
        # here names a pass that wrote a state its block cannot hold.
        unheld: Counter[str] = Counter()
        for position in zip(*np.nonzero(writable), strict=True):
            block = str(blocks[position])
            settled = settle_states(block, states[position])
            for line in settled.notes(block):
                unheld[line] += 1
            entries[position] = format_block_state(block, settled.states)
        if unheld:
            LOGGER.warning(
                "draft states, at the last check: %s",
                ", ".join(f"{count}x {what}" for what, count in unheld.most_common()),
            )
        entries[keep] = raw_entries[keep]
        return _encode_target(entries, manifest, data_version)


def _decode_context(value, maximum, expected_size):
    schematic = read_sponge_schematic(value, maximum)
    actual = (schematic.width, schematic.height, schematic.length)
    if actual != expected_size:
        raise ValueError(f"context schematic is {actual} voxels but the manifest declares {expected_size}")
    ids = np.asarray(schematic.block_data, dtype=np.int32).reshape(
        schematic.height, schematic.length, schematic.width
    ).transpose(2, 0, 1)
    table = np.asarray(schematic.palette, dtype=object)
    entries = table[ids]
    parsed = [parse_block_state(str(entry)) for entry in schematic.palette]
    block_table = np.asarray([item[0] for item in parsed], dtype=object)
    state_table = np.empty(len(parsed), dtype=object)
    state_table[:] = [item[1] for item in parsed]
    return entries, block_table[ids], state_table[ids], schematic.data_version


def _encode_target(entries, manifest, data_version):
    target = entries[_slices(tuple(manifest.target.offset), tuple(manifest.target.size))]
    palette: list[str] = []
    by_entry: dict[str, int] = {}
    data: list[int] = []
    for entry in target.transpose(1, 2, 0).ravel():
        text = str(entry)
        index = by_entry.get(text)
        if index is None:
            index = len(palette)
            palette.append(text)
            by_entry[text] = index
        data.append(index)
    return write_sponge_schematic(*manifest.target.size, data_version, palette, data)


def _outside_solid(blocks, offset, size):
    shape = tuple(size[axis] + 2 for axis in range(3))
    solid = np.ones(shape, dtype=bool)
    source: list[slice] = []
    destination: list[slice] = []
    for axis in range(3):
        start = offset[axis] - 1
        low = max(0, start)
        high = min(blocks.shape[axis], start + shape[axis])
        source.append(slice(low, high))
        destination.append(slice(low - start, high - start))
    source_blocks = blocks[tuple(source)]
    solid[tuple(destination)] = np.vectorize(supports_block_above, otypes=[bool])(source_blocks)
    return solid


def _full_blocks(blocks, states):
    """Per voxel of a piece of the world: a block that fills its cell."""
    full = np.zeros(blocks.shape, dtype=bool)
    for position in np.ndindex(blocks.shape):
        full[position] = is_full_block(str(blocks[position]), tuple(states[position] or ()))
    return full


def _keep_mask(manifest, shape):
    mask = np.zeros(shape, dtype=bool)
    for keep in manifest.target.keep_regions:
        absolute = tuple(manifest.target.offset[axis] + keep.offset[axis] for axis in range(3))
        mask[_slices(absolute, tuple(keep.size))] = True
    return mask


def _describe_keep_regions(manifest, blocks) -> str:
    if not manifest.target.keep_regions:
        return ""
    draft_offset = manifest.target.draft_region.offset
    lines = [
        "## Protected world regions (semantic and immutable)",
        "Design around and connect to these real world boxes; never cover or replace them.",
    ]
    for index, keep in enumerate(manifest.target.keep_regions, start=1):
        absolute = tuple(manifest.target.offset[axis] + keep.offset[axis] for axis in range(3))
        values = blocks[_slices(absolute, tuple(keep.size))]
        names, counts = np.unique(values[~np.isin(values, tuple(_AIR_NAMES))], return_counts=True)
        order = np.argsort(counts)[::-1][:5]
        contents = ", ".join(f"{names[i]}×{int(counts[i])}" for i in order) or "air only"
        relative = tuple(keep.offset[axis] - draft_offset[axis] for axis in range(3))
        lines.append(
            f"- keep_{index}: min={list(relative)}, size={list(keep.size)}, contents: {contents}"
        )
    return "\n".join(lines)


def _derive_seed(seed: int | None, request_id: str) -> int:
    if seed is not None:
        return abs(int(seed))
    digest = hashlib.sha256(request_id.encode("utf-8")).digest()
    return int.from_bytes(digest[:8], "big")


def _slices(offset: Sequence[int], size: Sequence[int]):
    return tuple(slice(offset[axis], offset[axis] + size[axis]) for axis in range(3))


__all__ = ["DraftBackend"]
