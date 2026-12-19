"""A draft's states held to the states its blocks have (the agent repository's round ct9).

The town run of 2026-12-01: a draft placed ``oak_planks`` with ``half=lower``,
the schematic said ``minecraft:oak_planks[half=lower]``, and the server refused
that cell every time a builder tried it.
"""
from __future__ import annotations

import hashlib
import json
import logging
from uuid import uuid4

import pytest

np = pytest.importorskip("numpy")

from building_inference.domain import GenerationManifest
from building_inference.draft.backend import DraftBackend
from building_inference.draft.block_table import (
    DATA_VERSION,
    VERSION,
    known_properties,
    settle_states,
)
from building_inference.draft.dsl import MAX_ROLES, MAX_ROLES_TAKEN, DraftValidationError, validate_draft
from building_inference.draft.interpreter import RasterizedDraft, rasterize
from building_inference.draft.provider import StaticDraftProvider
from building_inference.draft.service import generate_draft
from building_inference.draft.settings import DraftBackendSettings
from building_inference.draft.state_resolver import resolve_states
from building_inference.schematic import read_sponge_schematic, write_sponge_schematic

ROLES = {
    "wall": "minecraft:oak_planks",
    "step": "minecraft:oak_stairs",
    "ledge": "minecraft:oak_slab",
    "door": "minecraft:oak_door",
    "rung": "minecraft:ladder",
    "odd": "othermod:carved_plank",
}


def _draft(cells, size=(4, 4, 4), roles=ROLES):
    return {
        "name": "test",
        "size": list(size),
        "palette_roles": roles,
        "ops": [
            {"type": "fill_box", "min": [0, 0, 0], "max": [size[0] - 1, 0, size[2] - 1], "block": "wall"},
            {"type": "place", "cells": cells},
        ],
    }


def _cells(parsed):
    return parsed.ops[1]["cells"]


# ------------------------------------------------------------------ the table


def test_the_table_is_of_the_version_the_servers_run() -> None:
    assert (VERSION, DATA_VERSION) == ("1.21.11", 4671)
    assert known_properties("minecraft:oak_planks") == {}
    assert known_properties("minecraft:oak_stairs")["half"] == ("top", "bottom")
    assert known_properties("minecraft:oak_door[half=lower]")["half"] == ("upper", "lower")
    assert known_properties("oak_slab")["type"] == ("top", "bottom", "double")
    # Not a list of blocks anybody may use: what it does not know, it does not judge.
    assert known_properties("othermod:carved_plank") is None
    assert known_properties("minecraft:a_block_of_a_later_version") is None


def test_the_runs_case_planks_have_no_half() -> None:
    settled = settle_states("minecraft:oak_planks", ("half=lower",))

    assert settled.states == ()
    assert settled.dropped == ("half=lower",)
    assert settled.notes("minecraft:oak_planks") == [
        "half=lower taken off minecraft:oak_planks, which has no such property"
    ]


def test_a_stairs_half_lower_is_its_bottom_and_its_facing_stays() -> None:
    settled = settle_states("minecraft:oak_stairs", ("facing=east", "half=lower"))

    assert settled.states == ("facing=east", "half=bottom")
    assert settled.renamed == (("half=lower", "half=bottom"),)
    assert not settled.dropped and not settled.invalid
    # And the other way round: a door's bottom is its lower half.
    assert settle_states("minecraft:oak_door", ("half=top", "facing=south")).states == (
        "facing=south",
        "half=upper",
    )


def test_a_valid_state_is_left_exactly_as_it_is() -> None:
    states = ("facing=east", "half=top", "shape=straight", "waterlogged=false")
    settled = settle_states("minecraft:spruce_stairs", states)

    assert settled.states == states and not settled.changed
    bed = ("facing=south", "part=head", "occupied=false")
    assert settle_states("minecraft:white_bed", bed).states == bed
    assert settle_states("minecraft:wheat", ("age=7",)).states == ("age=7",)


def test_a_value_the_property_does_not_take_is_named_with_those_it_does() -> None:
    settled = settle_states("minecraft:ladder", ("facing=up", "waterlogged=false"))

    assert settled.states == ("waterlogged=false",)
    assert settled.invalid == (("facing=up", ("north", "south", "west", "east")),)
    assert settle_states("minecraft:wheat", ("age=9",)).invalid[0][0] == "age=9"


def test_half_on_a_slab_is_its_type_unless_the_draft_gave_one() -> None:
    assert settle_states("minecraft:oak_slab", ("half=top",)).states == ("type=top",)
    assert settle_states("minecraft:oak_slab", ("half=upper",)).states == ("type=top",)
    both = settle_states("minecraft:oak_slab", ("half=top", "type=bottom"))
    assert both.states == ("type=bottom",) and both.dropped == ("half=top",)


def test_a_block_the_table_does_not_know_keeps_every_state() -> None:
    states = ("half=lower", "glow=7")
    for block in ("othermod:carved_plank", "minecraft:a_block_of_a_later_version"):
        settled = settle_states(block, states)
        assert settled.states == states and not settled.changed


# -------------------------------------------------------------- the validator


def test_the_validator_takes_a_property_off_that_the_block_does_not_have() -> None:
    parsed = validate_draft(
        _draft(
            [
                {"pos": [1, 1, 1], "block": "wall", "states": {"half": "lower"}},
                {"pos": [2, 1, 1], "block": "step", "states": {"facing": "north", "half": "lower"}},
                {"pos": [1, 1, 2], "block": "ledge", "states": {"half": "top"}},
                {"pos": [2, 1, 2], "block": "odd", "states": {"half": "lower"}},
                {"pos": [3, 1, 2], "block": "step", "states": {"facing": "west", "half": "top"}},
            ]
        ),
        (4, 4, 4),
    )

    planks, stair, slab, unknown, valid = _cells(parsed)
    assert planks["states"] == ()
    assert stair["states"] == ("facing=north", "half=bottom")
    assert slab["states"] == ("type=top",)
    assert unknown["states"] == ("half=lower",)
    assert valid["states"] == ("facing=west", "half=top")
    assert parsed.state_notes == (
        "ops[1].cells[0]: half=lower taken off minecraft:oak_planks, which has no such property",
        "ops[1].cells[1]: half=lower read as half=bottom on minecraft:oak_stairs",
        "ops[1].cells[2]: half=top read as type=top on minecraft:oak_slab",
    )
    # What is rasterized is what the game holds.
    result = rasterize(parsed, seed=1)
    assert result.blocks[1, 1, 1] == "minecraft:oak_planks" and tuple(result.states[1, 1, 1]) == ()
    # Validating the normalized draft again changes nothing more.
    stored = json.loads(
        json.dumps(
            {
                "name": parsed.name,
                "size": list(parsed.size),
                "palette_roles": parsed.palette_roles,
                "ops": [dict(op) for op in parsed.ops],
            }
        )
    )
    again = validate_draft(stored, (4, 4, 4))
    assert _cells(again) == _cells(parsed) and again.state_notes == ()


def test_a_value_the_block_does_not_take_goes_to_the_repair_with_the_values_it_takes() -> None:
    bad = _draft([{"pos": [1, 1, 1], "block": "rung", "states": {"facing": "up"}}])
    with pytest.raises(DraftValidationError) as failure:
        validate_draft(bad, (4, 4, 4))
    message = str(failure.value)
    assert message.startswith("ops[1].cells[0].states.facing: 'minecraft:ladder' has no facing 'up'")
    assert "['north', 'south', 'west', 'east']" in message

    good = _draft([{"pos": [1, 1, 1], "block": "rung", "states": {"facing": "east"}}])
    provider = StaticDraftProvider([bad, good])
    result = generate_draft(
        provider, prompt="a ladder", labels=[], target_size=(4, 4, 4), seed=1, system_prompt="system"
    )
    assert result.trace.repair_used and provider.calls == 2
    assert _cells(result.dsl)[0]["states"] == ("facing=east",)

    # A repair that says the same again: the value goes, the cell and its op stay.
    stubborn = generate_draft(
        StaticDraftProvider([bad, bad]),
        prompt="a ladder", labels=[], target_size=(4, 4, 4), seed=1, system_prompt="system",
    )
    assert stubborn.trace.dropped_ops == ()
    assert _cells(stubborn.dsl)[0]["states"] == ()
    assert stubborn.dsl.state_notes == (
        "ops[1].cells[0]: facing=up taken off minecraft:ladder, whose facing is one of north, south, west, east",
    )


def test_a_mended_draft_needs_no_repair_and_says_what_was_mended(caplog) -> None:
    draft = _draft([{"pos": [1, 1, 1], "block": "wall", "states": {"half": "lower"}}])
    provider = StaticDraftProvider([draft])
    with caplog.at_level(logging.INFO, logger="pipeline.draft"):
        result = generate_draft(
            provider, prompt="a hall", labels=[], target_size=(4, 4, 4), seed=1, system_prompt="system"
        )

    assert provider.calls == 1 and not result.trace.repair_used
    assert "half=lower taken off minecraft:oak_planks" in caplog.text


def test_a_few_roles_more_than_the_prompt_asks_for_are_a_building_all_the_same() -> None:
    """ "palette_roles: expected 3-12 roles, got 13", twice: one building of the run failed for good."""
    def with_roles(count: int):
        roles = {f"role{index}": "minecraft:stone" for index in range(count)}
        return {
            "name": "test",
            "size": [2, 2, 2],
            "palette_roles": roles,
            "ops": [{"type": "fill_box", "min": [0, 0, 0], "max": [1, 1, 1], "block": "role0"}],
        }

    assert MAX_ROLES == 12 < MAX_ROLES_TAKEN
    for count in (13, 15, MAX_ROLES_TAKEN):
        assert len(validate_draft(with_roles(count), (2, 2, 2)).palette_roles) == count
    with pytest.raises(DraftValidationError, match=f"expected 3-12 roles, got {MAX_ROLES_TAKEN + 1}"):
        validate_draft(with_roles(MAX_ROLES_TAKEN + 1), (2, 2, 2))


# ------------------------------------------------- the resolver and the file


def test_the_resolver_takes_off_what_a_rasterized_draft_still_carries() -> None:
    blocks = np.full((2, 1, 1), "minecraft:oak_planks", dtype=object)
    states = np.empty((2, 1, 1), dtype=object)
    states[0, 0, 0] = ("half=lower",)
    states[1, 0, 0] = ("half=lower",)

    resolved, report = resolve_states(RasterizedDraft(blocks=blocks, states=states, written=None))

    assert tuple(resolved.states[0, 0, 0]) == () and tuple(resolved.states[1, 0, 0]) == ()
    assert report.changed
    assert report.summary() == "2x half=lower taken off minecraft:oak_planks, which has no such property"


@pytest.mark.asyncio
async def test_no_state_a_block_cannot_hold_reaches_the_schematic(caplog) -> None:
    """The run's draft, through the whole backend: the file says plain planks."""
    width = height = length = 6
    data = [1 if y == 0 else 0 for y in range(height) for z in range(length) for x in range(width)]
    context = write_sponge_schematic(width, height, length, 4671, ["minecraft:air", "minecraft:stone"], data)
    request = {
        "protocol_version": "1.0",
        "request_id": str(uuid4()),
        "client": {"mod_version": "test", "minecraft_version": "1.21.11"},
        "minecraft_data_version": 4671,
        "generation": {
            "prompt": "a harvest hall", "labels": [], "palette": [], "seed": 9,
            "temperature": None, "draft": True, "seam_mode": "none",
        },
        "palette": {"id": "vanilla-300", "version": "1"},
        "target": {
            "offset": [1, 1, 1], "size": [4, 4, 4], "keep_regions": [],
            "draft_region": {"offset": [0, 0, 0], "size": [4, 4, 4]},
        },
        "context": {
            "size": [6, 6, 6],
            "margins": {"west": 1, "east": 1, "down": 1, "up": 1, "north": 1, "south": 1},
            "sha256": hashlib.sha256(context).hexdigest(),
            "include_entities": False, "include_block_entities": False,
        },
    }
    draft = _draft(
        [
            {"pos": [1, 1, 1], "block": "wall", "states": {"half": "lower"}},
            {"pos": [2, 1, 1], "block": "step", "states": {"facing": "north", "half": "lower"}},
            {"pos": [1, 1, 2], "block": "ledge", "states": {"half": "top"}},
        ]
    )
    backend = DraftBackend(
        DraftBackendSettings(_env_file=None),
        StaticDraftProvider([draft]),
        max_uncompressed_schematic_bytes=1_000_000,
    )

    async def progress(phase, value):
        pass

    with caplog.at_level(logging.INFO, logger="pipeline.draft"):
        result = await backend.generate(
            job_id="job",
            manifest=GenerationManifest.model_validate(request),
            context_schematic=context,
            progress=progress,
        )

    schematic = read_sponge_schematic(result.schematic, 1_000_000)
    assert schematic.block_at(1, 1, 1) == "minecraft:oak_planks"
    assert schematic.block_at(1, 1, 2).startswith("minecraft:oak_slab[type=top")
    stair = schematic.block_at(2, 1, 1)
    assert stair.startswith("minecraft:oak_stairs[facing=north,half=bottom")
    # Every entry of the file is one its block can hold.
    for entry in schematic.palette:
        block, _, tail = entry.partition("[")
        settled = settle_states(block, tuple(tail.rstrip("]").split(",")) if tail else ())
        assert not settled.changed, entry
    assert "mended by the validator" in caplog.text
    assert "at the last check" not in caplog.text
