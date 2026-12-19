from __future__ import annotations

import hashlib
from pathlib import Path
from uuid import uuid4

import pytest

np = pytest.importorskip("numpy")

from building_inference.domain import GenerationManifest
from building_inference.draft.backend import DraftBackend
from building_inference.draft.provider import StaticDraftProvider
from building_inference.draft.settings import DraftBackendSettings
from building_inference.schematic import read_sponge_schematic, write_sponge_schematic


@pytest.mark.asyncio
async def test_backend_places_beds_and_doors_as_complete_raw_blockstates(tmp_path: Path) -> None:
    width = height = length = 6
    palette = ["minecraft:air", "minecraft:stone"]
    data = [
        1 if y == 0 else 0
        for y in range(height)
        for z in range(length)
        for x in range(width)
    ]
    context = write_sponge_schematic(width, height, length, 3465, palette, data)
    request = {
        "protocol_version": "1.0",
        "request_id": str(uuid4()),
        "client": {"mod_version": "test", "minecraft_version": "1.20.1"},
        "minecraft_data_version": 3465,
        "generation": {
            "prompt": "small furnished room",
            "labels": [],
            "palette": [],
            "seed": 9,
            "temperature": None,
            "draft": True,
            "seam_mode": "none",
        },
        "palette": {"id": "vanilla-300", "version": "1"},
        "target": {
            "offset": [1, 1, 1],
            "size": [4, 4, 4],
            "keep_regions": [],
            "draft_region": {"offset": [0, 0, 0], "size": [4, 4, 4]},
        },
        "context": {
            "size": [6, 6, 6],
            "margins": {"west": 1, "east": 1, "down": 1, "up": 1, "north": 1, "south": 1},
            "sha256": hashlib.sha256(context).hexdigest(),
            "include_entities": False,
            "include_block_entities": False,
        },
    }
    dsl = {
        "name": "room",
        "size": [4, 4, 4],
        "palette_roles": {
            "bed": "minecraft:white_bed",
            "door": "minecraft:oak_door",
            "wall": "minecraft:stone_bricks",
        },
        "ops": [
            {
                "type": "place",
                "cells": [
                    {"pos": [0, 0, 0], "block": "bed", "states": {"part": "foot", "facing": "east"}},
                    {"pos": [1, 0, 0], "block": "bed", "states": {"part": "head", "facing": "east"}},
                    {"pos": [3, 0, 2], "block": "door", "states": {"half": "lower", "facing": "south"}},
                    {"pos": [3, 1, 2], "block": "door", "states": {"half": "upper", "facing": "south"}},
                ],
            }
        ],
    }
    backend = DraftBackend(
        DraftBackendSettings(_env_file=None),
        StaticDraftProvider([dsl]),
        max_uncompressed_schematic_bytes=1_000_000,
    )
    progress = []

    async def record(phase, value):
        progress.append((phase, value))

    result = await backend.generate(
        job_id="job",
        manifest=GenerationManifest.model_validate(request),
        context_schematic=context,
        progress=record,
    )
    schematic = read_sponge_schematic(result.schematic, 1_000_000)
    entries = [schematic.block_at(x, y, z) for y in range(4) for z in range(4) for x in range(4)]

    beds = [entry for entry in entries if entry.startswith("minecraft:white_bed[")]
    doors = [entry for entry in entries if entry.startswith("minecraft:oak_door[")]
    assert len(beds) == 2
    assert any("part=foot" in entry for entry in beds)
    assert any("part=head" in entry for entry in beds)
    assert len(doors) == 2
    assert any("half=lower" in entry for entry in doors)
    assert any("half=upper" in entry for entry in doors)
    assert progress[-1] == ("complete", 1.0)
