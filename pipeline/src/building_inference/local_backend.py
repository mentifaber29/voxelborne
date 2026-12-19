from __future__ import annotations

import asyncio

from building_inference.domain import GenerationManifest
from building_inference.ports import ProgressCallback
from building_inference.schematic import (
    make_placeholder_schematic,
    make_placeholder_with_keep_regions,
)


class LocalPlaceholderBackend:
    """Async local adapter with the same boundary the future LLM backend will implement."""

    def __init__(self, delay_seconds: float, max_uncompressed_schematic_bytes: int = 268_435_456) -> None:
        self.delay_seconds = delay_seconds
        self.max_uncompressed_schematic_bytes = max_uncompressed_schematic_bytes

    @property
    def name(self) -> str:
        return "local-placeholder"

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
    ) -> bytes:
        if not context_schematic:
            raise ValueError(f"context schematic for {job_id} is empty")
        await progress("queued_for_model", 0.05)
        await asyncio.sleep(self.delay_seconds / 2)
        await progress("generating", 0.35)
        await asyncio.sleep(self.delay_seconds / 2)
        await progress("encoding_schematic", 0.9)
        width, height, length = manifest.target.size
        if manifest.target.keep_regions:
            # Keep regions honour the same contract as the real backend: those
            # voxels are copied bit-exactly from the uploaded context.
            return await asyncio.to_thread(
                make_placeholder_with_keep_regions,
                tuple(manifest.target.size),
                tuple(manifest.target.offset),
                [(tuple(region.offset), tuple(region.size)) for region in manifest.target.keep_regions],
                context_schematic,
                manifest.minecraft_data_version,
                self.max_uncompressed_schematic_bytes,
            )
        return await asyncio.to_thread(
            make_placeholder_schematic,
            width,
            height,
            length,
            manifest.minecraft_data_version,
        )
