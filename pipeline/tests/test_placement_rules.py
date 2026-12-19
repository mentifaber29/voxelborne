"""Robust bed/door pairing without model vocabularies."""
from __future__ import annotations

import pytest

np = pytest.importorskip("numpy")

from building_inference.draft.block_states import state_dict
from building_inference.draft.placement_rules import (
    protect_partial_multiblocks,
    repair_multiblocks,
)


def _world(shape=(6, 4, 6)):
    blocks = np.full(shape, "minecraft:air", dtype=object)
    states = np.empty(shape, dtype=object)
    for position in np.ndindex(shape):
        states[position] = ()
    blocks[:, 0, :] = "minecraft:stone"
    return blocks, states


def test_four_white_bed_voxels_become_two_complete_beds() -> None:
    blocks, states = _world()
    writable = np.zeros(blocks.shape, dtype=bool)
    for position in ((1, 1, 1), (1, 1, 2), (3, 1, 1), (3, 1, 2)):
        blocks[position] = "minecraft:white_bed"
        writable[position] = True

    report = repair_multiblocks(blocks, states, writable=writable)

    assert report.repaired["synchronized bed pair"] == 2
    parts = [state_dict(states[position])["part"] for position in zip(*np.nonzero(blocks == "minecraft:white_bed"))]
    assert parts.count("foot") == 2
    assert parts.count("head") == 2
    assert all(state_dict(states[position])["facing"] in {"north", "south", "east", "west"} for position in zip(*np.nonzero(blocks == "minecraft:white_bed")))


def test_lone_bed_is_completed_into_empty_allowed_space() -> None:
    blocks, states = _world()
    source = (2, 1, 2)
    blocks[source] = "minecraft:blue_bed"
    states[source] = ("facing=east", "part=foot")
    writable = np.zeros(blocks.shape, dtype=bool)
    writable[source] = True
    allowed = np.zeros(blocks.shape, dtype=bool)
    allowed[1:5, 1:3, 1:5] = True

    report = repair_multiblocks(
        blocks,
        states,
        writable=writable,
        creation_allowed=allowed,
    )

    head = (3, 1, 2)
    assert report.repaired["completed bed half"] == 1
    assert blocks[head] == "minecraft:blue_bed"
    assert state_dict(states[source])["part"] == "foot"
    assert state_dict(states[head])["part"] == "head"
    assert writable[head]


def test_door_halves_are_synchronized_without_dropping_the_pair() -> None:
    blocks, states = _world()
    lower, upper = (2, 1, 2), (2, 2, 2)
    blocks[lower] = blocks[upper] = "minecraft:oak_door"
    states[lower] = ("facing=east", "hinge=right", "open=true")
    states[upper] = ("half=upper",)
    writable = np.zeros(blocks.shape, dtype=bool)
    writable[lower] = writable[upper] = True

    repair_multiblocks(blocks, states, writable=writable)

    lower_states, upper_states = state_dict(states[lower]), state_dict(states[upper])
    assert lower_states["half"] == "lower"
    assert upper_states["half"] == "upper"
    assert lower_states["facing"] == upper_states["facing"] == "east"
    assert lower_states["hinge"] == upper_states["hinge"] == "right"
    assert lower_states["open"] == upper_states["open"] == "true"


def test_partial_overwrite_of_existing_door_is_suppressed_atomically() -> None:
    blocks, states = _world()
    lower, upper = (2, 1, 2), (2, 2, 2)
    blocks[lower] = blocks[upper] = "minecraft:spruce_door"
    states[lower] = ("half=lower", "facing=south")
    states[upper] = ("half=upper", "facing=south")
    proposed = np.zeros(blocks.shape, dtype=bool)
    proposed[lower] = True

    writable, report = protect_partial_multiblocks(blocks, states, proposed)

    assert not writable[lower]
    assert not writable[upper]
    assert report.protected["door pair"] == 1


def test_unknown_blocks_and_states_are_never_cleaned_up() -> None:
    blocks, states = _world()
    position = (1, 1, 1)
    blocks[position] = "example:new_block"
    states[position] = ("future_property=enabled",)
    writable = np.zeros(blocks.shape, dtype=bool)
    writable[position] = True

    repair_multiblocks(blocks, states, writable=writable)

    assert blocks[position] == "example:new_block"
    assert states[position] == ("future_property=enabled",)
