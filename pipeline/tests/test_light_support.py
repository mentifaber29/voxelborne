"""ct17: a torch leans on a wall or stands on a block, a lantern stands or hangs.

The owner, 2026-12-01, in the castle town built by command: "torches ...
sometimes just float in the air with wall torches, or lanterns also just
hang in mid-air, or torches are placed on the side of stairs". In that
run's building packages 146 of 233 wall torches had no
block behind them, 11 lanterns stood on a door, 7 hung from a stair.
"""
from __future__ import annotations

import numpy as np

from building_inference.draft.block_rules import (
    RULE_GROUND_SOLID,
    RULE_WALL_FACING,
    is_full_block,
    support_rule_for_block,
)
from building_inference.draft.interpreter import RasterizedDraft
from building_inference.draft.state_resolver import resolve_states

NOTHING = np.zeros((7, 8, 7), dtype=bool)


def _room(cells: dict[tuple[int, int, int], tuple[str, tuple[str, ...]]], written=None) -> RasterizedDraft:
    """Five by six by five of air with the cells given."""
    blocks = np.full((5, 6, 5), "minecraft:air", dtype=object)
    states = np.empty(blocks.shape, dtype=object)
    for index in np.ndindex(blocks.shape):
        states[index] = ()
    for position, (block, state) in cells.items():
        blocks[position] = block
        states[position] = state
    return RasterizedDraft(blocks=blocks, states=states, written=np.ones(blocks.shape, dtype=bool) if written is None else written)


def test_the_plain_wall_torch_has_the_walls_rule_as_its_coloured_kin_have() -> None:
    for block in ("minecraft:wall_torch", "minecraft:soul_wall_torch", "minecraft:redstone_wall_torch", "wall_torch"):
        assert support_rule_for_block(block) == RULE_WALL_FACING, block
    for block in ("minecraft:torch", "minecraft:soul_torch", "minecraft:redstone_torch"):
        assert support_rule_for_block(block) == RULE_GROUND_SOLID, block


def test_what_fills_its_cell_and_what_does_not() -> None:
    for block in ("minecraft:stone_bricks", "minecraft:oak_planks", "minecraft:glass", "somemod:strange_block"):
        assert is_full_block(block), block
    for block in (
        "minecraft:air", "minecraft:oak_stairs", "minecraft:glass_pane", "minecraft:iron_bars", "minecraft:oak_door",
        "minecraft:spruce_trapdoor", "minecraft:oak_fence", "minecraft:cobblestone_wall", "minecraft:lantern",
        "minecraft:wall_torch", "minecraft:oak_leaves", "minecraft:chest", "minecraft:ladder", "minecraft:oak_slab",
    ):
        assert not is_full_block(block), block
    assert is_full_block("minecraft:oak_slab", ("type=double",))
    assert not is_full_block("minecraft:oak_slab", ("type=top",))


def test_a_wall_torch_gets_the_facing_of_its_wall_and_goes_where_it_has_none() -> None:
    wall = {(0, y, z): ("minecraft:stone_bricks", ()) for y in range(6) for z in range(5)}
    on_the_wall, in_the_air, on_a_stair, on_a_pane = (1, 2, 2), (3, 3, 1), (3, 1, 3), (3, 4, 3)
    draft = _room({
        **wall,
        on_the_wall: ("minecraft:wall_torch", ()),
        in_the_air: ("minecraft:wall_torch", ()),
        (4, 1, 3): ("minecraft:oak_stairs", ("facing=east", "half=bottom")),
        on_a_stair: ("minecraft:wall_torch", ("facing=west",)),
        (4, 4, 3): ("minecraft:glass_pane", ()),
        on_a_pane: ("minecraft:wall_torch", ("facing=west",)),
    })
    resolved, report = resolve_states(draft, outside_solid=NOTHING)
    # The wall is to the west: the torch points east, away from it.
    assert resolved.blocks[on_the_wall] == "minecraft:wall_torch" and "facing=east" in resolved.states[on_the_wall]
    for gone in (in_the_air, on_a_stair, on_a_pane):
        assert resolved.blocks[gone] == "minecraft:air", gone
    assert report.dropped["minecraft:wall_torch without a wall"] == 3


def test_a_lantern_over_a_doorway_hangs_from_the_lintel_and_one_in_the_air_goes() -> None:
    over_the_door, wrong_way_up, in_the_air, on_the_floor = (1, 3, 1), (3, 1, 3), (2, 3, 3), (3, 1, 1)
    floor = {(x, 0, z): ("minecraft:stone_bricks", ()) for x in range(5) for z in range(5)}
    draft = _room({
        **floor,
        (1, 1, 1): ("minecraft:oak_door", ("half=lower",)),
        (1, 2, 1): ("minecraft:oak_door", ("half=upper",)),
        over_the_door: ("minecraft:lantern", ()),
        (1, 4, 1): ("minecraft:stone_bricks", ()),
        wrong_way_up: ("minecraft:lantern", ("hanging=true",)),
        in_the_air: ("minecraft:lantern", ("hanging=true",)),
        on_the_floor: ("minecraft:soul_lantern", ()),
    })
    resolved, report = resolve_states(draft, outside_solid=NOTHING)
    assert resolved.blocks[over_the_door] == "minecraft:lantern" and "hanging=true" in resolved.states[over_the_door]
    assert resolved.blocks[wrong_way_up] == "minecraft:lantern" and "hanging=false" in resolved.states[wrong_way_up]
    assert resolved.blocks[in_the_air] == "minecraft:air"
    assert resolved.blocks[on_the_floor] == "minecraft:soul_lantern"
    assert report.dropped["minecraft:lantern with nothing to stand on or hang from"] == 1


def test_a_torch_stands_on_a_block_not_on_a_stair_and_on_the_ground_the_draft_did_not_write() -> None:
    on_stone, on_a_stair, on_the_ground = (1, 1, 1), (3, 1, 1), (2, 1, 3)
    cells = {
        (1, 0, 1): ("minecraft:stone", ()),
        on_stone: ("minecraft:torch", ()),
        (3, 0, 1): ("minecraft:oak_stairs", ("facing=north", "half=bottom")),
        on_a_stair: ("minecraft:torch", ()),
        on_the_ground: ("minecraft:torch", ()),
    }
    # The cell under the third torch is the world's: the draft did not write it.
    written = np.ones((5, 6, 5), dtype=bool)
    written[2, 0, 3] = False
    ground = np.zeros((5, 6, 5), dtype=bool)
    ground[:, 0, :] = True
    resolved, _ = resolve_states(_room(cells, written), outside_solid=NOTHING, context_solid=ground)
    assert resolved.blocks[on_stone] == "minecraft:torch"
    assert resolved.blocks[on_a_stair] == "minecraft:air"
    assert resolved.blocks[on_the_ground] == "minecraft:torch"
    # Without the world it has nothing under it.
    resolved, _ = resolve_states(_room(cells, written), outside_solid=NOTHING)
    assert resolved.blocks[on_the_ground] == "minecraft:air"
