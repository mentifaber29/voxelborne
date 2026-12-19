"""ct18: a staircase one can walk: room over the treads, a free foot and a free top.

The owner, 2026-12-01: "they often end right at the bottom end of the stairs in
a wall ... often there is only a 1 block high gap there to go up". In the
castle town's building packages 6 of 20 interior flights could be walked.
"""
from __future__ import annotations

import pytest

from building_inference.draft.dsl import DraftValidationError, validate_draft
from building_inference.draft.interpreter import rasterize, staircase_faults
from building_inference.draft.provider import StaticDraftProvider
from building_inference.draft.service import generate_draft

SIZE = (11, 10, 7)
ROLES = {"wall": "minecraft:stone_bricks", "floor": "minecraft:oak_planks", "stair": "minecraft:oak_stairs"}
AIR = "minecraft:air"


def _house(*more: dict, flight: dict | None = None) -> dict:
    """A shell eleven by ten by seven with a floor at y 0 and an upper floor at y 4."""
    flight = flight or {"type": "staircase", "min": [3, 0, 2], "max": [6, 4, 3], "block": "stair", "direction": "+x", "headroom": 3}
    return {
        "name": "house",
        "size": list(SIZE),
        "palette_roles": ROLES,
        "ops": [
            {"type": "hollow_box", "min": [0, 0, 0], "max": [10, 9, 6], "block": "wall"},
            {"type": "fill_box", "min": [1, 0, 1], "max": [9, 0, 5], "block": "floor"},
            {"type": "fill_box", "min": [1, 4, 1], "max": [9, 4, 5], "block": "floor"},
            flight,
            *more,
        ],
    }


def _blocks(draft: dict):
    return rasterize(validate_draft(draft, SIZE, mend_states=True), seed=1)


def test_a_flight_in_the_open_keeps_three_free_cells_over_every_tread_it_goes_on_from() -> None:
    drawn = _blocks(_house())
    assert drawn.stair_faults == ()
    # Treads at x 3..6, y 1..4, across z 2..3; the last one is flush with the upper floor.
    for step, x in enumerate(range(3, 7)):
        y = 1 + step
        assert drawn.blocks[x, y, 2].endswith("_stairs") or step == 3
        for above in (1, 2, 3) if step < 3 else (1, 2):
            assert drawn.blocks[x, y + above, 2] == AIR and drawn.blocks[x, y + above, 3] == AIR


def test_a_floor_laid_after_the_flight_does_not_close_it_again() -> None:
    """The run's commonest fault: the op after the staircase fills its headroom."""
    later_floor = {"type": "fill_box", "min": [1, 4, 1], "max": [9, 4, 5], "block": "floor"}
    low_beam = {"type": "fill_box", "min": [4, 3, 1], "max": [4, 3, 5], "block": "wall"}
    drawn = _blocks(_house(later_floor, low_beam))
    assert drawn.stair_faults == ()
    # Tread at (3, 1): cells y 2..4 over it are free although the floor at y 4 and the beam came after it.
    for x, y in ((3, 1), (4, 2), (5, 3)):
        for above in (1, 2, 3):
            assert drawn.blocks[x, y + above, 2] == AIR, (x, y + above)
    # The flight itself stands: the beam went through a tread's cell at (4, 3)? No: the tread at x 5 is y 3.
    assert drawn.blocks[4, 2, 2].endswith("_stairs") and drawn.blocks[5, 3, 2].endswith("_stairs")


def test_a_partition_at_the_foot_and_a_lintel_at_the_top_are_opened() -> None:
    partition = {"type": "fill_box", "min": [2, 1, 1], "max": [2, 3, 5], "block": "wall"}
    lintel = {"type": "fill_box", "min": [7, 6, 1], "max": [7, 6, 5], "block": "wall"}
    drawn = _blocks(_house(partition, lintel))
    assert drawn.stair_faults == ()
    # In front of the first tread (x 2), over the floor at y 0: three cells free, across the flight's width.
    for y in (1, 2, 3):
        assert drawn.blocks[2, y, 2] == AIR and drawn.blocks[2, y, 3] == AIR
    # Beside the flight the partition stands.
    assert drawn.blocks[2, 1, 4] == "minecraft:stone_bricks"
    # Beyond the top tread (x 7), over the upper floor at y 4: two cells free.
    assert drawn.blocks[7, 5, 2] == AIR and drawn.blocks[7, 6, 2] == AIR


def _boxed_in() -> dict:
    """A shell whose inside is exactly as long as the flight: the outer wall at its foot and at its top."""
    return {
        "name": "shaft",
        "size": list(SIZE),
        "palette_roles": ROLES,
        "ops": [
            {"type": "hollow_box", "min": [0, 0, 0], "max": [5, 9, 6], "block": "wall"},
            {"type": "fill_box", "min": [1, 0, 1], "max": [4, 0, 5], "block": "floor"},
            {"type": "fill_box", "min": [1, 4, 1], "max": [4, 4, 5], "block": "floor"},
            {"type": "staircase", "min": [1, 0, 2], "max": [4, 4, 3], "block": "stair", "direction": "+x", "headroom": 3},
        ],
    }


def test_a_flight_between_two_outer_walls_is_not_cut_through_them_but_sent_back() -> None:
    draft = _boxed_in()
    # The first tread is at x 1; the cell in front of it is the west wall, with the box's edge behind.
    # ct25: nowhere to move it either, the east wall is at its top.
    with pytest.raises(DraftValidationError) as rejected:
        validate_draft(draft, SIZE)
    message = str(rejected.value)
    assert message.startswith("ops[3]:") and "foot is against a wall" in message and "free cell of floor in front" in message
    drawn = _blocks(draft)
    assert len(drawn.stair_faults) == 1
    for x in (0, 5):
        for y in (1, 2, 3, 5, 6):
            assert drawn.blocks[x, y, 2] == "minecraft:stone_bricks", "the outer walls stand"
    assert staircase_faults(validate_draft(_house(), SIZE)) == ()


def test_a_flight_that_ends_at_the_far_wall_with_a_landing_is_left_sideways() -> None:
    # Treads at x 5..8 (y 1..4), a landing at x 9; beyond it the east wall. Beside the landing (z 4) it is free.
    with_landing = {"type": "staircase", "min": [5, 0, 2], "max": [9, 4, 3], "block": "stair", "direction": "+x", "headroom": 3}
    drawn = _blocks(_house(flight=with_landing))
    assert drawn.stair_faults == ()
    assert drawn.blocks[10, 5, 2] == "minecraft:stone_bricks", "the east wall stands"
    # Shut in on both sides as well, by the outer wall on one and a wall two thick on the other, it has no way off.
    # ct28: beside the top tread (x 8) too, since a flight is left from any row at its top's level.
    walls = [
        {"type": "fill_box", "min": [8, 5, 1], "max": [9, 6, 1], "block": "wall"},
        {"type": "fill_box", "min": [8, 5, 4], "max": [9, 6, 5], "block": "wall"},
    ]
    shut = _blocks(_house(*walls, flight=with_landing))
    assert len(shut.stair_faults) == 1 and "top is against a wall" in shut.stair_faults[0]
    assert shut.blocks[10, 5, 2] == "minecraft:stone_bricks" and shut.blocks[9, 5, 4] == "minecraft:stone_bricks"


def test_the_first_reply_with_a_flight_nothing_mends_is_repaired_and_the_repair_is_taken_as_it_comes() -> None:
    bad = _boxed_in()
    provider = StaticDraftProvider([bad, _house()])
    result = generate_draft(provider, prompt="a house", labels=[], target_size=SIZE, seed=1, system_prompt="system")
    assert provider.calls == 2 and result.trace.repair_used
    # A repair that still has it is built: the flight stays, the wall is not cut.
    stubborn = StaticDraftProvider([bad, bad])
    kept = generate_draft(stubborn, prompt="a house", labels=[], target_size=SIZE, seed=1, system_prompt="system")
    assert stubborn.calls == 2 and any(op["type"] == "staircase" for op in kept.dsl.ops)
