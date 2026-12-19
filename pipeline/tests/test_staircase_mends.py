"""ct25: a staircase the model's repair left unwalkable is mended in code where a mend exists.

Of the castle town's 49 buildings (2026-12-01) 12 were built with a flight nobody
can walk after the one repair. The stored buildings say why (docs/phases/ct25.md):
the upper floor lies over the cell in front of the first tread, or the floor the
flight reaches is thicker than it was told and the flight ends a tread short.
"""
from __future__ import annotations

import pytest

from building_inference.draft.dsl import DraftValidationError, validate_draft
from building_inference.draft.interpreter import rasterize
from building_inference.draft.provider import StaticDraftProvider
from building_inference.draft.service import generate_draft
from building_inference.draft.walkability import classify, flood

SIZE = (11, 10, 7)
ROLES = {"wall": "minecraft:stone_bricks", "floor": "minecraft:oak_planks", "stair": "minecraft:oak_stairs"}
AIR = "minecraft:air"
WALL = "minecraft:stone_bricks"
FLOOR = "minecraft:oak_planks"


def _house(*more: dict, flight: dict | None = None, upper: int = 4, top: int = 9, size=SIZE) -> dict:
    """A shell eleven by seven with a floor at y 0, an upper floor at ``upper`` and its roof at ``top``."""
    flight = flight or {"type": "staircase", "min": [3, 0, 2], "max": [6, upper, 3], "block": "stair", "direction": "+x"}
    return {
        "name": "house",
        "size": list(size),
        "palette_roles": ROLES,
        "ops": [
            {"type": "hollow_box", "min": [0, 0, 0], "max": [10, top, 6], "block": "wall"},
            {"type": "fill_box", "min": [1, 0, 1], "max": [9, 0, 5], "block": "floor"},
            {"type": "fill_box", "min": [1, upper, 1], "max": [9, upper, 5], "block": "floor"},
            flight,
            *more,
        ],
    }


def _drawn(draft: dict, size=SIZE):
    return rasterize(validate_draft(draft, size), seed=1)


def _walks(drawn, start: tuple[int, int, int], goal: tuple[int, int, int]) -> bool:
    """Whether a player gets from one standing cell to the other (the walk model of ct27)."""
    cells = classify(drawn.blocks, drawn.states)
    standing = cells.standing()
    return bool(standing[start]) and bool(flood(cells, standing, [start])[goal])


def test_the_upper_floor_over_the_foot_of_a_flight_is_opened() -> None:
    """A storey two cells high: stepping onto the first tread, the head is in the upper floor."""
    low = {"type": "staircase", "min": [4, 0, 2], "max": [6, 3, 3], "block": "stair", "direction": "+x"}
    drawn = _drawn(_house(flight=low, upper=3))
    assert drawn.stair_faults == ()
    assert any("floor over the staircase's foot is opened at [3, 3, 2]" in note for note in drawn.stair_notes)
    # In front of the first tread (x 3): y 1, 2 and the floor's own cell at y 3 are free, across the flight.
    for z in (2, 3):
        assert [drawn.blocks[3, y, z] for y in (1, 2, 3)] == [AIR, AIR, AIR]
    assert drawn.blocks[3, 3, 4] == FLOOR and drawn.blocks[2, 3, 2] == FLOOR, "the floor beside and before it stays"
    # From the ground floor to the upper one.
    assert _walks(drawn, (2, 1, 2), (8, 4, 2))


def test_a_flight_a_tread_short_of_a_floor_two_layers_thick_is_carried_on() -> None:
    second_layer = {"type": "fill_box", "min": [1, 5, 1], "max": [9, 5, 5], "block": "wall"}
    drawn = _drawn(_house(second_layer))
    assert drawn.stair_faults == ()
    assert any("carried on by 1 tread(s) from [7, 5, 2]" in note for note in drawn.stair_notes)
    for z in (2, 3):
        assert drawn.blocks[7, 5, z] == "minecraft:oak_stairs" and "facing=east" in drawn.states[7, 5, z]
        assert drawn.blocks[6, 5, z] == AIR, "the second layer over the old top tread is the stairwell now"
    assert drawn.blocks[8, 5, 2] == WALL, "the floor it reaches"
    assert _walks(drawn, (2, 1, 2), (8, 6, 2))


def test_a_flight_that_ends_in_a_space_one_cell_high_is_carried_on_to_the_floor_above_it() -> None:
    """The barracks of 2026-12-01: a floor, one free cell, the next slab. Two treads more reach its top."""
    slab = {"type": "fill_box", "min": [1, 6, 1], "max": [9, 6, 5], "block": "wall"}
    drawn = _drawn(_house(slab))
    assert drawn.stair_faults == ()
    assert any("carried on by 2 tread(s) from [7, 5, 2]" in note for note in drawn.stair_notes)
    assert drawn.blocks[7, 5, 2] == "minecraft:oak_stairs" and drawn.blocks[8, 6, 2] == "minecraft:oak_stairs"
    assert _walks(drawn, (2, 1, 2), (9, 7, 2))


def test_a_flight_against_the_outer_wall_is_moved_a_cell_and_the_wall_stands() -> None:
    against_the_wall = {"type": "staircase", "min": [1, 0, 2], "max": [4, 4, 3], "block": "stair", "direction": "+x"}
    draft = _house(flight=against_the_wall)
    drawn = _drawn(draft)  # no validation error: nothing is left for the model to repair
    assert drawn.stair_faults == ()
    assert drawn.stair_notes == ("ops[3]: the staircase is moved a cell up its run, its foot was against a wall",)
    for y in (1, 2, 3):
        assert drawn.blocks[0, y, 2] == WALL, "the outer wall stands"
    # The treads are at x 2..5 now, and x 1 is the floor in front of them.
    assert [drawn.blocks[x, y, 2] for x, y in ((2, 1), (3, 2), (4, 3), (5, 4))] == ["minecraft:oak_stairs"] * 4
    assert [drawn.blocks[1, y, 2] for y in (0, 1, 2, 3)] == [FLOOR, AIR, AIR, AIR]
    assert _walks(drawn, (1, 1, 2), (7, 5, 2))


def test_a_flight_with_a_landing_to_spare_begins_a_row_later_instead() -> None:
    long = {"type": "staircase", "min": [1, 0, 2], "max": [5, 4, 3], "block": "stair", "direction": "+x"}
    drawn = _drawn(_house(flight=long))
    assert drawn.stair_notes == ("ops[3]: the staircase begins a row later, its foot was against a wall",)
    assert [drawn.blocks[x, y, 2] for x, y in ((2, 1), (3, 2), (4, 3), (5, 4))] == ["minecraft:oak_stairs"] * 4
    assert drawn.blocks[1, 1, 2] == AIR and _walks(drawn, (1, 1, 2), (7, 5, 2))


def test_a_flight_that_ends_a_cell_short_of_the_floor_gets_a_landing() -> None:
    # The upper floor begins at x 8 only: beyond the top tread (x 6) there is a hole at x 7.
    hole = {"type": "fill_box", "min": [1, 4, 1], "max": [7, 4, 5], "block": "air"}
    drawn = _drawn(_house(hole))
    assert drawn.stair_faults == ()
    assert any("a landing is laid beyond the staircase's top at [7, 4, 2]" in note for note in drawn.stair_notes)
    assert drawn.blocks[7, 4, 2] != AIR and drawn.blocks[7, 4, 3] != AIR
    # Two cells short, and nothing beside it: that is a fault, and the model's to mend.
    wider = {"type": "fill_box", "min": [1, 4, 1], "max": [8, 4, 5], "block": "air"}
    with pytest.raises(DraftValidationError, match="top ends over a hole"):
        validate_draft(_house(wider), SIZE)


def test_a_roof_laid_after_the_flight_is_not_cut_by_drawing_the_flight_again() -> None:
    """The wayside inn of 2026-11-30: the flight's own headroom, cleared again after the last op, went
    through the ridge. Two free cells over the top tread are there; the roof over them stays."""
    roof = {"type": "fill_box", "min": [0, 7, 0], "max": [10, 7, 6], "block": "wall"}
    drawn = _drawn(_house(roof, top=7), size=SIZE)
    assert drawn.stair_faults == ()
    assert all(drawn.blocks[x, 7, z] == WALL for x in range(11) for z in range(7)), "the roof is whole"
    assert drawn.blocks[6, 5, 2] == AIR and drawn.blocks[6, 6, 2] == AIR


def test_a_roof_too_low_over_a_tread_is_a_fault_and_is_not_cut() -> None:
    # The west half of the house is cut down to a low roof at y 5, with the sky over it.
    lower = [
        {"type": "fill_box", "min": [0, 6, 0], "max": [5, 9, 6], "block": "air"},
        {"type": "fill_box", "min": [0, 5, 0], "max": [5, 5, 6], "block": "wall"},
    ]
    draft = _house(*lower)
    # The tread at x 4 (y 2) goes on up: it wants y 3..5 free, and y 5 is the roof's skin.
    with pytest.raises(DraftValidationError, match=r"ops\[3\]: the roof is too low over the staircase at \[4, 5, 2\]"):
        validate_draft(draft, SIZE)
    drawn = rasterize(validate_draft(draft, SIZE, mend_states=True), seed=1)
    assert drawn.blocks[4, 5, 2] == WALL and drawn.blocks[5, 5, 2] == WALL and len(drawn.stair_faults) == 1
    # Under the upper floor it is the stairwell: that is cut as before.
    assert drawn.blocks[3, 4, 2] == AIR


def test_the_wall_of_a_building_that_does_not_fill_its_box_is_no_partition() -> None:
    """ct18 cut what was one cell thick with free space behind it; behind this wall the free space is the yard."""
    yard = {
        "name": "house in a yard",
        "size": list(SIZE),
        "palette_roles": ROLES,
        "ops": [
            {"type": "hollow_box", "min": [0, 0, 0], "max": [7, 9, 6], "block": "wall"},
            {"type": "fill_box", "min": [1, 0, 1], "max": [6, 0, 5], "block": "floor"},
            {"type": "fill_box", "min": [1, 4, 1], "max": [6, 4, 5], "block": "floor"},
            # Treads at x 3..6: the top one is the last cell before the east wall at x 7; x 8..10 is the yard.
            {"type": "staircase", "min": [3, 0, 1], "max": [6, 4, 5], "block": "stair", "direction": "+x"},
        ],
    }
    drawn = rasterize(validate_draft(yard, SIZE, mend_states=True), seed=1)
    assert [drawn.blocks[7, y, z] for y in (5, 6) for z in (1, 2, 3, 4, 5)] == [WALL] * 10, "the east wall stands"
    assert len(drawn.stair_faults) == 1 and "top is against a wall" in drawn.stair_faults[0]


def test_a_flight_up_to_a_flat_roof_opens_the_roof_it_reaches() -> None:
    """The floor a flight reaches is its stairwell, with or without anything over it."""
    drawn = _drawn(_house(top=4))
    assert drawn.stair_faults == ()
    # Over the treads at x 3..5 the roof slab (y 4) is open; the top tread at x 6 is flush with it.
    assert [drawn.blocks[x, 4, 2] for x in (3, 4, 5)] == [AIR, AIR, AIR]
    assert drawn.blocks[6, 4, 2] == "minecraft:oak_stairs" and drawn.blocks[7, 4, 2] == FLOOR
    assert _walks(drawn, (2, 1, 2), (8, 5, 2))


def test_a_first_reply_whose_flights_code_can_mend_costs_no_repair_call() -> None:
    low = {"type": "staircase", "min": [4, 0, 2], "max": [6, 3, 3], "block": "stair", "direction": "+x"}
    provider = StaticDraftProvider([_house(flight=low, upper=3)])
    result = generate_draft(provider, prompt="a house", labels=[], target_size=SIZE, seed=1, system_prompt="system")
    assert provider.calls == 1 and not result.trace.repair_used
