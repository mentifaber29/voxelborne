"""ct27: a room nobody can enter is given a doorway, or named to the model.

The owner, 2026-12-01: "also, with rooms full of corners the building generation has
trouble leaving a side open too, so that you can get into the room; often the walls for an
extra room are simply bricked up". 14 of the castle town's 53 buildings have
such a room, 6 of them a whole wing of an L or a U.
"""
from __future__ import annotations

import hashlib
import logging
from uuid import uuid4

import numpy as np
import pytest

from building_inference.domain import GenerationManifest
from building_inference.draft.backend import DraftBackend
from building_inference.draft.dsl import DraftValidationError, validate_draft
from building_inference.draft.interpreter import enforce_entrance, rasterize
from building_inference.draft.provider import StaticDraftProvider
from building_inference.draft.service import generate_draft
from building_inference.draft.settings import DraftBackendSettings
from building_inference.draft.walkability import (
    classify,
    draft_cells,
    flood,
    open_rooms,
    reach,
    unreached_spaces,
    walk_class,
)
from building_inference.schematic import read_sponge_schematic, write_sponge_schematic

SIZE = (13, 10, 9)
GRADE = 0
ENTRANCE = ("south", 3)
ROLES = {
    "wall": "minecraft:stone_bricks",
    "floor": "minecraft:oak_planks",
    "glass": "minecraft:glass",
    "stair": "minecraft:oak_stairs",
    "torch": "minecraft:wall_torch",
    "ladder": "minecraft:ladder",
    "bed": "minecraft:red_bed",
}
AIR = "minecraft:air"
WALL = "minecraft:stone_bricks"


def _hall(*more: dict, top: int = 5) -> dict:
    """One storey thirteen by nine, entered from the south at x 3: inside x 1..11, y 1..4, z 1..7."""
    return {
        "name": "hall",
        "size": list(SIZE),
        "grade_y": GRADE,
        "palette_roles": ROLES,
        "ops": [
            {"type": "hollow_box", "min": [0, 0, 0], "max": [12, top, 8], "block": "wall"},
            {"type": "fill_box", "min": [1, 0, 1], "max": [11, 0, 7], "block": "floor"},
            *more,
        ],
    }


def _partition(x: int, thick: int = 1) -> dict:
    return {"type": "fill_box", "min": [x, 1, 1], "max": [x + thick - 1, 4, 7], "block": "wall"}


def _built(draft: dict):
    """The draft as the backend composes it: rasterized, its entrance cut, its rooms opened."""
    drawn = rasterize(validate_draft(draft, SIZE, GRADE, mend_states=True), seed=1)
    enforce_entrance(drawn, grade_y=GRADE, side=ENTRANCE[0], offset=ENTRANCE[1])
    report = open_rooms(drawn.blocks, drawn.states, drawn.written, grade_y=GRADE, entrance=ENTRANCE)
    return drawn, report


def _reached(drawn, cell: tuple[int, int, int]) -> bool:
    cells = draft_cells(drawn.blocks, drawn.states, drawn.written, GRADE)
    return bool(reach(cells, GRADE, ENTRANCE)[1][cell])


# -- the walk model ---------------------------------------------------------


def test_what_a_player_walks_through_stands_on_and_climbs() -> None:
    assert walk_class("minecraft:air") == (True, False, False)
    assert walk_class("minecraft:oak_door") == (True, False, False), "a door opens"
    assert walk_class("minecraft:wall_torch")[0] and walk_class("minecraft:red_carpet")[0]
    assert walk_class("minecraft:stone_bricks") == (False, True, False)
    assert walk_class("minecraft:oak_stairs") == (False, True, False), "stood on, not walked through"
    assert walk_class("minecraft:oak_fence") == (False, False, False), "in the way, and too high to stand on"
    assert walk_class("minecraft:glass_pane")[0] is False
    assert walk_class("minecraft:ladder") == (True, False, True)
    assert walk_class("somemod:anything") == (False, True, False), "a block nobody knows is a solid block"


def test_a_step_up_needs_three_free_cells_where_one_comes_from() -> None:
    def walks(ceiling_y: int) -> bool:
        blocks = np.full((4, 6, 1), AIR, dtype=object)
        blocks[:, 0, :] = WALL  # the floor
        blocks[2:, 1, :] = WALL  # a step one block up, at x 2 and 3
        blocks[:2, ceiling_y, :] = WALL  # a ceiling over the lower part only
        cells = classify(blocks)
        standing = cells.standing()
        return bool(flood(cells, standing, [(0, 1, 0)])[2, 2, 0])

    assert walks(4), "y 1..3 free over the lower floor: up it goes"
    assert not walks(3), "two cells of headroom: the head is in the ceiling while the feet come up"


# -- a doorway --------------------------------------------------------------


def test_a_room_walled_off_on_the_ground_floor_gets_a_doorway_in_the_middle_of_its_wall() -> None:
    draft = _hall(_partition(6))
    validate_draft(draft, SIZE, GRADE, entrance=ENTRANCE)  # nothing for the model to repair
    drawn, report = _built(draft)
    assert report.faults == ()
    assert report.notes == ("a doorway is opened at [6, 1, 4] into the room in box min [7, 1, 1] max [11, 2, 7], it had none",)
    assert drawn.blocks[6, 1, 4] == AIR and drawn.blocks[6, 2, 4] == AIR
    assert drawn.blocks[6, 3, 4] == WALL, "the lintel stays"
    assert drawn.blocks[6, 1, 3] == WALL and drawn.blocks[6, 1, 5] == WALL, "one cell wide"
    assert drawn.written[6, 1, 4], "explicit air: the world's block there is taken out too"
    assert _reached(drawn, (9, 1, 4))


def test_the_doorway_keeps_away_from_a_window_and_from_what_hangs_on_the_wall() -> None:
    window = {"type": "fill_box", "min": [6, 2, 4], "max": [6, 2, 4], "block": "glass"}
    drawn, report = _built(_hall(_partition(6), window))
    # z 4 is the window, z 3 and 5 have it for a jamb; of the rest (1, 2, 6, 7) the one nearest the middle.
    assert report.notes[0].startswith("a doorway is opened at [6, 1, 2]")
    assert drawn.blocks[6, 2, 4] == "minecraft:glass"
    torch = {"type": "place", "cells": [{"pos": [5, 2, 2], "block": "torch", "states": {"facing": "west"}}]}
    _, report = _built(_hall(_partition(6), window, torch))
    assert report.notes[0].startswith("a doorway is opened at [6, 1, 6]"), "not behind the torch"


def test_a_row_of_rooms_opens_one_into_the_next() -> None:
    drawn, report = _built(_hall(_partition(4), _partition(8)))
    assert report.faults == () and len(report.notes) == 2
    assert _reached(drawn, (6, 1, 4)) and _reached(drawn, (10, 1, 4))


def test_a_pen_fenced_off_from_wall_to_wall_gets_a_gap_and_a_counter_does_not() -> None:
    roles = {**ROLES, "fence": "minecraft:oak_fence", "slab": "minecraft:smooth_stone_slab"}
    fence = {"type": "fill_box", "min": [1, 1, 4], "max": [11, 1, 4], "block": "fence"}
    draft = {**_hall(fence), "palette_roles": roles}
    drawn, report = _built(draft)
    assert report.faults == () and report.notes[0].startswith("a doorway is opened at [6, 1, 4]")
    assert drawn.blocks[6, 1, 4] == AIR and drawn.blocks[5, 1, 4] == "minecraft:oak_fence"
    assert _reached(drawn, (6, 1, 2))
    # A counter across the room, slabs in the upper half of the cell: what was meant there is not plain.
    counter = {"type": "place", "cells": [{"pos": [x, 1, 4], "block": "slab", "states": {"type": "top"}} for x in range(1, 12)]}
    low = {"type": "fill_box", "min": [1, 3, 1], "max": [11, 4, 7], "block": "wall"}  # a room two cells high
    drawn, report = _built({**_hall(counter, low), "palette_roles": roles})
    assert report.notes == () and len(report.faults) == 1
    assert drawn.blocks[6, 1, 4] == "minecraft:smooth_stone_slab"


# -- what has no doorway ----------------------------------------------------


def test_a_room_behind_a_wall_two_thick_is_named_to_the_model_with_its_box() -> None:
    draft = _hall(_partition(6, thick=2))
    with pytest.raises(DraftValidationError) as rejected:
        validate_draft(draft, SIZE, GRADE, entrance=ENTRANCE)
    message = str(rejected.value)
    assert message.startswith("interior: nobody can get into the room in box min [8, 1, 1] max [11, 2, 7] (28 cells of floor)")
    assert "Open a doorway two cells high in one of its walls" in message
    drawn, report = _built(draft)
    assert report.notes == () and len(report.faults) == 1
    assert drawn.blocks[6, 1, 4] == WALL and drawn.blocks[7, 1, 4] == WALL, "nothing is cut"
    # One repair; a reply that still has the room is built, and the room is in the log.
    provider = StaticDraftProvider([draft, _hall(_partition(6))])
    result = generate_draft(
        provider, prompt="a hall", labels=[], target_size=SIZE, grade_y=GRADE, seed=1, system_prompt="system", entrance=ENTRANCE
    )
    assert provider.calls == 2 and result.trace.repair_used
    stubborn = StaticDraftProvider([draft, draft])
    generate_draft(
        stubborn, prompt="a hall", labels=[], target_size=SIZE, grade_y=GRADE, seed=1, system_prompt="system", entrance=ENTRANCE
    )
    assert stubborn.calls == 2


def test_an_upper_floor_no_stair_reaches_is_the_same_fault_and_a_stair_or_a_ladder_ends_it() -> None:
    upper = {"type": "fill_box", "min": [1, 4, 1], "max": [11, 4, 7], "block": "floor"}
    with pytest.raises(DraftValidationError, match=r"room in box min \[1, 5, 1\] max \[11, 6, 7\] \(77 cells of floor\)"):
        validate_draft(_hall(upper, top=8), SIZE, GRADE, entrance=ENTRANCE)
    flight = {"type": "staircase", "min": [6, 0, 2], "max": [9, 4, 3], "block": "stair", "direction": "+x"}
    drawn, report = _built(_hall(upper, flight, top=8))
    assert report.faults == () and _reached(drawn, (2, 5, 6))
    ladder = {
        "type": "place",
        "cells": [{"pos": [1, y, 1], "block": "ladder", "states": {"facing": "east"}} for y in (1, 2, 3, 4)],
    }
    drawn, report = _built(_hall(upper, ladder, top=8))
    assert report.faults == () and _reached(drawn, (2, 5, 6))


def test_several_rooms_are_said_in_one_message() -> None:
    draft = _hall(_partition(4, thick=2), _partition(8, thick=2))
    with pytest.raises(DraftValidationError) as rejected:
        validate_draft(draft, SIZE, GRADE, entrance=ENTRANCE)
    assert "(and 1 more room(s) like it: min [10, 1, 1] max [11, 2, 7])" in str(rejected.value)


# -- what is no room --------------------------------------------------------


def _kinds(draft: dict) -> list[str]:
    drawn = rasterize(validate_draft(draft, SIZE, GRADE, mend_states=True), seed=1)
    enforce_entrance(drawn, grade_y=GRADE, side=ENTRANCE[0], offset=ENTRANCE[1])
    cells = draft_cells(drawn.blocks, drawn.states, drawn.written, GRADE)
    standing, reached = reach(cells, GRADE, ENTRANCE)
    return sorted(space.kind for space in unreached_spaces(cells, standing, reached, drawn.blocks))


def test_a_roof_void_a_chimney_a_dais_and_a_flat_roof_are_no_rooms() -> None:
    roof = {"type": "roof_gable", "min": [0, 6, 0], "max": [12, 9, 8], "block": "stair", "axis": "x", "gable_block": "wall"}
    chimney = [
        {"type": "fill_box", "min": [9, 1, 5], "max": [11, 4, 7], "block": "wall"},
        {"type": "fill_box", "min": [10, 1, 6], "max": [10, 4, 6], "block": "air"},
    ]
    dais = {"type": "fill_box", "min": [9, 1, 1], "max": [11, 2, 3], "block": "floor"}
    draft = _hall(roof, *chimney, dais)
    validate_draft(draft, SIZE, GRADE, entrance=ENTRANCE)  # no fault
    _, report = _built(draft)
    assert report.notes == () and report.faults == ()
    kinds = _kinds(draft)
    assert "roof void" in kinds and "cavity" in kinds and "ledge" in kinds and "room" not in kinds
    # The flat roof of the plain hall is walked on by nobody, and is no room either.
    assert _kinds(_hall()) == ["outdoors"]


def test_a_roof_void_somebody_furnished_is_a_room() -> None:
    roof = {"type": "roof_gable", "min": [0, 6, 0], "max": [12, 9, 8], "block": "stair", "axis": "x", "gable_block": "wall"}
    window = {"type": "fill_box", "min": [0, 6, 4], "max": [0, 7, 4], "block": "glass"}
    assert "room" in _kinds(_hall(roof, window))
    bed = {
        "type": "place",
        "cells": [
            {"pos": [3, 6, 4], "block": "bed", "states": {"part": "foot", "facing": "east"}},
            {"pos": [4, 6, 4], "block": "bed", "states": {"part": "head", "facing": "east"}},
        ],
    }
    assert "room" in _kinds(_hall(roof, bed))


def test_without_the_planners_entrance_nothing_is_asked() -> None:
    """Nothing says where such a building is entered; the drafter's own tests are full of shells with no door."""
    validate_draft(_hall(_partition(6, thick=2)), SIZE, GRADE)


# -- a storey one cell high (ct29) -------------------------------------------

UPPER = {"type": "fill_box", "min": [1, 4, 1], "max": [11, 4, 7], "block": "floor"}
SLAB = {"type": "fill_box", "min": [1, 6, 1], "max": [11, 6, 7], "block": "wall"}
BED = {
    "type": "place",
    "cells": [
        {"pos": [3, 5, 5], "block": "bed", "states": {"part": "foot", "facing": "east"}},
        {"pos": [4, 5, 5], "block": "bed", "states": {"part": "head", "facing": "east"}},
    ],
}
FLIGHT = {"type": "staircase", "min": [6, 0, 2], "max": [9, 4, 3], "block": "stair", "direction": "+x"}


def test_a_storey_one_cell_high_under_a_roof_space_loses_its_ceiling() -> None:
    """The castle town's inns: a floor, one free cell with the beds in it, a slab, and the roof space over that."""
    chest = {"type": "fill_box", "min": [2, 5, 2], "max": [2, 5, 2], "block": "wall"}
    draft = _hall(UPPER, SLAB, FLIGHT, BED, chest, top=8)
    # Walked, it is nothing for the model: the flight's "storey is one cell high" is the storey's, and that is raised.
    validate_draft(draft, SIZE, GRADE, entrance=ENTRANCE)
    drawn, report = _built(draft)
    assert report.faults == ()
    assert len(report.notes) == 1 and report.notes[0].startswith(
        "the ceiling over the storey in box min [1, 5, 1] max [11, 5, 7] is taken out (73 cells)"
    )
    assert not (drawn.blocks[1:12, 6, 1:8] != AIR).any(), "the whole slab, over the chest and the stairwell too"
    assert drawn.blocks[0, 6, 4] == WALL and drawn.blocks[6, 8, 4] == WALL, "the walls and the roof stand"
    assert _reached(drawn, (5, 5, 5)), "up the staircase and into the storey"
    # Not walked (no entrance), the flight says what is wrong where it ends.
    with pytest.raises(DraftValidationError, match="the storey the staircase reaches is one cell high at"):
        validate_draft(draft, SIZE, GRADE)


def test_a_low_storey_under_the_roofs_own_skin_or_under_a_room_is_named_with_its_box() -> None:
    # The slab is the roof: nothing over it. Taking it out would open the building to the sky.
    # ct49: with a free cell at the top of the box the storey is raised instead (tests/test_raise_storey.py), and
    # what is said of it is that nobody gets up to it. A chimney to the box's top takes that cell here.
    with pytest.raises(DraftValidationError, match=r"nobody can get into the room in box min \[1, 5, 1\] max \[11, 6, 7\]"):
        validate_draft(_hall(UPPER, BED, top=6), SIZE, GRADE, entrance=ENTRANCE)
    chimney = {"type": "fill_box", "min": [0, 7, 0], "max": [0, 9, 0], "block": "wall"}
    draft = _hall(UPPER, BED, chimney, top=6)
    with pytest.raises(DraftValidationError) as rejected:
        validate_draft(draft, SIZE, GRADE, entrance=ENTRANCE)
    message = str(rejected.value)
    assert message.startswith("interior: the storey in box min [1, 5, 1] max [11, 5, 7] is one cell high (77 cells of floor)")
    assert "a room needs two free cells over its floor" in message
    drawn, report = _built(draft)
    assert report.notes == () and len(report.faults) == 1
    assert (drawn.blocks[1:12, 6, 1:8] == WALL).all()
    # A storey somebody walks on stands on the slab: a ladder goes up through both floors to it.
    ladder = {
        "type": "place",
        "cells": [{"pos": [1, y, 1], "block": "ladder", "states": {"facing": "east"}} for y in range(1, 7)],
    }
    drawn, report = _built(_hall(UPPER, SLAB, BED, ladder, top=9))
    assert _reached(drawn, (5, 7, 4)), "the top storey, by the ladder"
    assert report.notes == () and len(report.faults) == 1 and "is one cell high" in report.faults[0]
    assert drawn.blocks[5, 6, 4] == WALL, "its floor is not taken out from under it"


def test_a_void_under_a_flat_roof_and_the_space_under_a_table_are_no_low_rooms() -> None:
    # Between the hall's ceiling (y 5) and a flat roof (y 7): one cell high, with a gable window and a lantern
    # an `attach` hung there. Nobody meant to enter it: no way to it, nothing in it but the lamp.
    roof = [
        {"type": "hollow_box", "min": [0, 5, 0], "max": [12, 7, 8], "block": "wall"},
        {"type": "fill_box", "min": [0, 6, 3], "max": [0, 6, 5], "block": "glass"},
        {"type": "place", "cells": [{"pos": [4, 6, 4], "block": "lantern", "states": {"hanging": "true"}}]},
    ]
    table = {"type": "fill_box", "min": [5, 2, 3], "max": [8, 2, 5], "block": "floor"}
    draft = {**_hall(*roof, table), "palette_roles": {**ROLES, "lantern": "minecraft:lantern"}}
    validate_draft(draft, SIZE, GRADE, entrance=ENTRANCE)
    drawn, report = _built(draft)
    assert report.notes == () and report.faults == ()
    assert drawn.blocks[6, 7, 4] == WALL and drawn.blocks[6, 2, 4] == "minecraft:oak_planks"


# -- through the backend ----------------------------------------------------


@pytest.mark.asyncio
async def test_the_backend_opens_the_room_before_it_writes_the_schematic(caplog) -> None:
    width, height, length = SIZE
    context = write_sponge_schematic(width, height, length, 3465, ["minecraft:air"], [0] * (width * height * length))
    request = {
        "protocol_version": "1.0",
        "request_id": str(uuid4()),
        "client": {"mod_version": "test", "minecraft_version": "1.20.1"},
        "minecraft_data_version": 3465,
        "generation": {"prompt": "a hall", "labels": [], "palette": [], "seed": 9, "temperature": None, "draft": True, "seam_mode": "none"},
        "palette": {"id": "vanilla-300", "version": "1"},
        "target": {
            "offset": [0, 0, 0],
            "size": list(SIZE),
            "keep_regions": [],
            "draft_region": {
                "offset": [0, 0, 0],
                "size": list(SIZE),
                "grade_y": GRADE,
                "entrance": {"side": ENTRANCE[0], "offset": ENTRANCE[1]},
            },
        },
        "context": {
            "size": list(SIZE),
            "margins": {"west": 0, "east": 0, "down": 0, "up": 0, "north": 0, "south": 0},
            "sha256": hashlib.sha256(context).hexdigest(),
            "include_entities": False,
            "include_block_entities": False,
        },
    }
    provider = StaticDraftProvider([_hall(_partition(6))])
    backend = DraftBackend(DraftBackendSettings(_env_file=None), provider, max_uncompressed_schematic_bytes=10_000_000)

    async def progress(phase, value):
        return None

    with caplog.at_level(logging.INFO, logger="pipeline.draft.backend"):
        result = await backend.generate(
            job_id="job", manifest=GenerationManifest.model_validate(request), context_schematic=context, progress=progress
        )
    assert provider.calls == 1, "a room code can open costs no repair call"
    schematic = read_sponge_schematic(result.schematic, 10_000_000)
    assert schematic.block_at(6, 1, 4) == AIR and schematic.block_at(6, 2, 4) == AIR
    assert schematic.block_at(6, 3, 4) == WALL
    assert "draft rooms, opened: a doorway is opened at [6, 1, 4]" in caplog.text
