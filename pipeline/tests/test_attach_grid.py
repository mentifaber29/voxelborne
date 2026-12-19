"""ct38: lanterns under a ceiling hang on an even grid, not in diagonal lines.

The owner, 2026-12-01: "also, lanterns on ceilings often hang in diagonal lines, which
looks strange; they should rather be spread evenly over the area". `attach`
filled every `spacing`-th candidate by the sum of its coordinates, which under a
ceiling is the lines x + z = c: 170 of the castle town's 325 hanging lanterns hang
lantern beside lantern diagonally across their room.
"""
from __future__ import annotations

import numpy as np
import pytest

from building_inference.draft.dsl import DraftValidationError, validate_draft
from building_inference.draft.interpreter import rasterize, spread_on_grid
from building_inference.draft.prompt_builder import build_static_system_prompt

SIZE = (14, 8, 18)
ROLES = {"wall": "minecraft:stone_bricks", "light": "minecraft:lantern", "torch": "minecraft:wall_torch", "rug": "minecraft:red_carpet"}
LANTERN = "minecraft:lantern"


def _hall(*more: dict, **attach) -> dict:
    """A hall inside x 1..12, z 1..16, y 1..5 under a ceiling at y 6, and one `attach` of lanterns under it."""
    op = {"type": "attach", "min": [1, 5, 1], "max": [12, 5, 16], "block": "light", "surface": "ceiling", "spacing": 6, **attach}
    return {
        "name": "hall",
        "size": list(SIZE),
        "palette_roles": ROLES,
        "ops": [{"type": "hollow_box", "min": [0, 0, 0], "max": [13, 6, 17], "block": "wall"}, *more, op],
    }


def _lanterns(draft: dict) -> list[tuple[int, int, int]]:
    drawn = rasterize(validate_draft(draft, SIZE), seed=1)
    cells = [tuple(int(v) for v in cell) for cell in np.argwhere(drawn.blocks == LANTERN)]
    assert all("hanging=true" in drawn.states[cell] for cell in cells)
    return sorted(cells)


def _diagonal_neighbours(cells) -> int:
    there = set(cells)
    return sum(1 for x, y, z in cells for dz in (1, -1) if (x + 1, y, z + dz) in there)


def test_lanterns_under_a_ceiling_hang_on_a_grid_centred_under_it() -> None:
    cells = _lanterns(_hall())
    # Twelve by sixteen, six apart: two rows of three, the same margin to the walls on both sides.
    assert cells == [(x, 5, z) for x in (3, 9) for z in (2, 8, 14)]
    assert _diagonal_neighbours(cells) == 0


def test_the_op_may_still_ask_for_the_diagonal_rows() -> None:
    cells = _lanterns(_hall(pattern="diagonal"))
    # The op's first rule: every cell whose coordinates' sum is a multiple of the spacing, a line of them.
    assert cells == sorted((x, 5, z) for x in range(1, 13) for z in range(1, 17) if (x - 1 + z - 1) % 6 == 0)
    assert _diagonal_neighbours(cells) > 20


def test_each_room_under_one_attach_gets_its_own_grid_and_none_stays_dark() -> None:
    # A partition at x 5 from floor to ceiling: a room four wide (x 1..4) and one seven wide (x 6..12).
    partition = {"type": "fill_box", "min": [5, 1, 1], "max": [5, 5, 16], "block": "wall"}
    cells = _lanterns(_hall(partition))
    narrow = [cell for cell in cells if cell[0] < 5]
    wide = [cell for cell in cells if cell[0] > 5]
    assert narrow == [(2, 5, z) for z in (2, 8, 14)], "centred in its own four cells of width"
    assert wide == [(x, 5, z) for x in (6, 12) for z in (2, 8, 14)], "its own grid, from its own wall"
    # A room the grid's point misses (a beam where it falls) gets the cell nearest its middle.
    beam = {"type": "fill_box", "min": [2, 5, 1], "max": [2, 5, 16], "block": "wall"}
    cells = _lanterns(_hall(partition, beam, min=[1, 5, 1], max=[4, 5, 16], spacing=20))
    assert len(cells) == 2 and {cell[0] for cell in cells} == {1, 3}, "one each side of the beam"


def test_a_nook_between_beams_gets_no_lantern_of_its_own() -> None:
    # Beams cut a strip of three cells off the ceiling's corner.
    beams = [
        {"type": "fill_box", "min": [1, 5, 2], "max": [3, 5, 2], "block": "wall"},
        {"type": "fill_box", "min": [4, 5, 1], "max": [4, 5, 2], "block": "wall"},
    ]
    cells = _lanterns(_hall(*beams, spacing=1))
    assert not any(cell in cells for cell in ((1, 5, 1), (2, 5, 1), (3, 5, 1)))
    assert (5, 5, 1) in cells, "with a spacing of one every cell of a real ceiling is filled"


def test_walls_and_floors_keep_the_rule_they_had_unless_asked() -> None:
    torches = {"type": "attach", "min": [1, 3, 1], "max": [12, 3, 16], "block": "torch", "surface": "wall", "spacing": 5}
    rugs = {"type": "attach", "min": [1, 1, 1], "max": [12, 1, 16], "block": "rug", "surface": "floor", "spacing": 2}
    plain = rasterize(validate_draft(_hall(torches, rugs), SIZE), seed=1)
    asked = rasterize(validate_draft(_hall({**torches, "pattern": "diagonal"}, {**rugs, "pattern": "diagonal"}), SIZE), seed=1)
    assert (plain.blocks == asked.blocks).all()
    assert (plain.blocks == "minecraft:red_carpet").sum() == 12 * 16 // 2, "a chequer of carpets, as before"
    # A floor asked for a grid has it; a wall's grid is spacing apart along the wall and in height.
    grid = rasterize(validate_draft(_hall({**rugs, "pattern": "grid", "spacing": 4}), SIZE), seed=1)
    carpets = sorted(tuple(int(v) for v in cell) for cell in np.argwhere(grid.blocks == "minecraft:red_carpet"))
    assert carpets == [(x, 1, z) for x in (2, 6, 10) for z in (2, 6, 10, 14)]


def test_the_pattern_is_validated_and_has_its_default_by_surface() -> None:
    ops = validate_draft(_hall(), SIZE).ops
    assert ops[-1]["pattern"] == "grid"
    wall = {"type": "attach", "min": [1, 3, 1], "max": [12, 3, 16], "block": "torch", "surface": "wall", "spacing": 5}
    assert validate_draft(_hall(wall), SIZE).ops[1]["pattern"] == "diagonal"
    with pytest.raises(DraftValidationError, match=r"ops\[1\]\.pattern: must be one of \('grid', 'diagonal'\)"):
        validate_draft(_hall(pattern="rows"), SIZE)


def test_the_grid_of_one_ceiling() -> None:
    ceiling = np.zeros((9, 7), dtype=bool)
    ceiling[1:8, 1:6] = True  # seven by five
    chosen = spread_on_grid(ceiling, 3)
    assert sorted((int(x), int(z)) for x, z in zip(*np.nonzero(chosen))) == [(x, z) for x in (1, 4, 7) for z in (1, 4)]
    assert spread_on_grid(ceiling, 1).sum() == 35
    assert spread_on_grid(ceiling, 50).sum() == 1 and spread_on_grid(ceiling, 50)[4, 3], "one, in the middle"


def test_the_prompt_says_how_a_ceilings_lights_are_spread() -> None:
    prompt = build_static_system_prompt()
    assert "Under a ceiling the filled ones form an even grid, `spacing` apart both ways" in prompt
    assert '"pattern": "diagonal"' in prompt
