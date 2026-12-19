"""ct49: a storey one cell high is raised by a cell in the draft, or the building is drafted again.

The owner, 2026-12-03: "sometimes storeys in buildings [were] only 1 block high ... that must not
happen; if something like that is generated, there should either be a new generation, or really the
storey height there can just be raised by 1 right away without making another llm call, as long as
the building's dimensions are not exceeded somehow."

The tailor's house of town3-s7: a ground floor one cell high (55 cells) under an upper storey, 91
of its 96 floor cells reached by nobody. ct29 takes a low storey's ceiling out where the roof
space is over it; with a room on the ceiling it had no mend.
"""
from __future__ import annotations

import pytest

from building_inference.draft.dsl import DraftValidationError, validate_draft
from building_inference.draft.interpreter import enforce_entrance, rasterize
from building_inference.draft.provider import StaticDraftProvider
from building_inference.draft.raise_storey import raise_low_storeys, stretched
from building_inference.draft.service import generate_draft
from building_inference.draft.walkability import draft_cells, open_rooms, reach

SIZE = (13, 10, 9)
GRADE = 0
ENTRANCE = ("south", 3)
ROLES = {
    "wall": "minecraft:stone_bricks",
    "floor": "minecraft:oak_planks",
    "glass": "minecraft:glass",
    "stair": "minecraft:oak_stairs",
    "door": "minecraft:oak_door",
}
AIR = "minecraft:air"
WALL = "minecraft:stone_bricks"
PLANKS = "minecraft:oak_planks"

#: The upper storey's floor two over the ground floor's: one free cell between them.
UPPER = {"type": "fill_box", "min": [1, 2, 1], "max": [11, 2, 7], "block": "floor"}
#: Up from the ground floor (y 0) to the upper one (y 2), along the north wall.
FLIGHT = {"type": "staircase", "min": [6, 0, 1], "max": [9, 2, 2], "block": "stair", "direction": "+x"}
WINDOW = {"type": "fill_box", "min": [0, 1, 4], "max": [0, 1, 4], "block": "glass"}
HIGH_WINDOW = {"type": "fill_box", "min": [12, 4, 4], "max": [12, 4, 4], "block": "glass"}


def _house(*more: dict, top: int = 6) -> dict:
    """A house thirteen by nine: the ground floor at y 0, the walls and the flat roof a hollow box up to ``top``."""
    return {
        "name": "tailors-house",
        "size": list(SIZE),
        "grade_y": GRADE,
        "palette_roles": ROLES,
        "ops": [
            {"type": "hollow_box", "min": [0, 0, 0], "max": [12, top, 8], "block": "wall"},
            {"type": "fill_box", "min": [1, 0, 1], "max": [11, 0, 7], "block": "floor"},
            *more,
        ],
    }


def _built(dsl):
    drawn = rasterize(dsl, seed=1)
    enforce_entrance(drawn, grade_y=GRADE, side=ENTRANCE[0], offset=ENTRANCE[1])
    report = open_rooms(drawn.blocks, drawn.states, drawn.written, grade_y=GRADE, entrance=ENTRANCE)
    return drawn, report


def _reached(drawn, cell: tuple[int, int, int]) -> bool:
    cells = draft_cells(drawn.blocks, drawn.states, drawn.written, GRADE)
    return bool(reach(cells, GRADE, ENTRANCE)[1][cell])


def test_a_ground_floor_one_cell_high_under_an_upper_storey_is_raised_without_a_call() -> None:
    draft = _house(UPPER, FLIGHT, WINDOW, HIGH_WINDOW)
    # As drafted: the rooms' pass has no mend for it (a room stands on its ceiling).
    before, report = _built(validate_draft(draft, SIZE, GRADE, mend_states=True))
    assert report.faults and "is one cell high" in report.faults[0]
    assert before.blocks[5, 2, 4] == PLANKS

    # The first reply is taken, raised: no error, so no repair call.
    dsl = validate_draft(draft, SIZE, GRADE, entrance=ENTRANCE)
    assert dsl.size == SIZE, "the box is the box"
    drawn, report = _built(dsl)
    assert report.faults == ()
    assert drawn.blocks[5, 1, 4] == AIR and drawn.blocks[5, 2, 4] == AIR, "two free cells over the ground floor"
    assert drawn.blocks[5, 3, 4] == PLANKS, "the upper floor, a cell higher"
    assert drawn.blocks[5, 7, 4] == WALL and drawn.blocks[5, 6, 4] == AIR, "the roof a cell higher, the upper storey as high as drafted"
    assert drawn.blocks[0, 1, 4] == "minecraft:glass" and drawn.blocks[0, 2, 4] == WALL, "the low window stays, wall over it"
    assert drawn.blocks[12, 5, 4] == "minecraft:glass" and drawn.blocks[12, 4, 4] == WALL, "the upper window went up with its storey"
    assert _reached(drawn, (5, 1, 4)), "the ground floor is walked"
    assert _reached(drawn, (5, 4, 4)), "and the upper storey, up the flight that grew with it"

    provider = StaticDraftProvider([draft])
    result = generate_draft(
        provider, prompt="a house", labels=[], target_size=SIZE, grade_y=GRADE, seed=1, system_prompt="system", entrance=ENTRANCE
    )
    assert provider.calls == 1 and not result.trace.repair_used
    assert result.dsl.ops[0]["max"][1] == 7


def test_with_the_boxs_top_layer_in_use_nothing_is_raised_and_the_building_is_drafted_again() -> None:
    # The roof is at the top of the box (y 9): no cell to give.
    draft = _house(UPPER, FLIGHT, top=9)
    dsl, notes, left = raise_low_storeys(validate_draft(draft, SIZE, GRADE, mend_states=True), ENTRANCE)
    assert notes == () and left == 1
    with pytest.raises(DraftValidationError, match="is one cell high"):
        validate_draft(draft, SIZE, GRADE, entrance=ENTRANCE)
    # The repair's reply puts it right: taken.
    good = _house({**UPPER, "min": [1, 3, 1], "max": [11, 3, 7]}, {**FLIGHT, "max": [9, 3, 2]}, top=9)
    provider = StaticDraftProvider([draft, good])
    result = generate_draft(
        provider, prompt="a house", labels=[], target_size=SIZE, grade_y=GRADE, seed=1, system_prompt="system", entrance=ENTRANCE
    )
    assert provider.calls == 2 and result.trace.repair_used
    # The repair's reply has it still: not built. The job fails, and the planner's next try drafts the building anew.
    stubborn = StaticDraftProvider([draft, draft])
    with pytest.raises(ValueError, match="draft_invalid: 1 storey\\(s\\) one cell high after the repair"):
        generate_draft(
            stubborn, prompt="a house", labels=[], target_size=SIZE, grade_y=GRADE, seed=1, system_prompt="system", entrance=ENTRANCE
        )
    assert stubborn.calls == 2


def test_a_repairs_reply_with_a_low_storey_is_raised_where_the_box_has_the_room() -> None:
    # The first reply is no draft at all; the repair's has the low ground floor. Not asked a third time: raised.
    low = _house(UPPER, FLIGHT)
    provider = StaticDraftProvider([{"name": "nothing"}, low])
    result = generate_draft(
        provider, prompt="a house", labels=[], target_size=SIZE, grade_y=GRADE, seed=1, system_prompt="system", entrance=ENTRANCE
    )
    assert provider.calls == 2 and result.trace.repair_used
    drawn, report = _built(result.dsl)
    assert report.faults == ()
    assert drawn.blocks[5, 2, 4] == AIR and drawn.blocks[5, 3, 4] == PLANKS


def test_a_door_set_as_two_halves_stays_one_door_and_what_is_above_moves() -> None:
    # An inner wall with a door in it: its lower half on the low storey's level, its upper half at the ceiling's.
    wall = {"type": "fill_box", "min": [5, 1, 1], "max": [5, 1, 7], "block": "wall"}
    door = {
        "type": "place",
        "cells": [
            {"pos": [5, 1, 4], "block": "door", "states": {"half": "lower", "facing": "east"}},
            {"pos": [5, 2, 4], "block": "door", "states": {"half": "upper", "facing": "east"}},
            {"pos": [8, 3, 4], "block": "glass"},
        ],
    }
    dsl = validate_draft(_house(UPPER, wall, door), SIZE, GRADE, mend_states=True)
    raised = stretched(dsl, 2)
    assert raised is not None
    cells = raised.ops[-1]["cells"]
    assert [cell["pos"] for cell in cells] == [[5, 1, 4], [5, 2, 4], [8, 4, 4]]
    # A flight whose run cannot take one more step of rise is not stretched: the draft stays as it is.
    steep = {"type": "staircase", "min": [6, 0, 1], "max": [7, 2, 2], "block": "stair", "direction": "+x"}
    assert stretched(validate_draft(_house(UPPER, steep), SIZE, GRADE, mend_states=True), 2) is None


def test_a_draft_that_is_not_walked_is_left_alone() -> None:
    dsl = validate_draft(_house(UPPER, FLIGHT), SIZE, GRADE, mend_states=True)
    assert raise_low_storeys(dsl, None) == (dsl, (), 0)
