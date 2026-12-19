"""Conservative, registry-independent placement predicates for drafts.

These are not a whitelist of Minecraft blocks. Unknown blocks are preserved
and treated as solid support; only well-known geometric families receive a
deterministic attachment rule.
"""
from __future__ import annotations

from collections.abc import Iterable

import numpy as np


AXIS_X, AXIS_Y, AXIS_Z = 0, 1, 2
DIRECTION_OFFSETS: dict[str, tuple[int, int]] = {
    "west": (AXIS_X, -1),
    "east": (AXIS_X, 1),
    "down": (AXIS_Y, -1),
    "up": (AXIS_Y, 1),
    "north": (AXIS_Z, -1),
    "south": (AXIS_Z, 1),
}
HORIZONTAL_DIRECTIONS = ("north", "south", "east", "west")

RULE_GROUND_SOLID = "__ground_solid__"
RULE_GROUND_SOIL = "__ground_soil__"
RULE_FARMLAND = "__farmland__"
RULE_SUGAR_CANE = "__sugar_cane__"
RULE_CACTUS = "__cactus__"
RULE_WALL_FACING = "__wall_facing__"
RULE_DOOR = "__door__"
RULE_TALL_PLANT = "__tall_plant__"
RULE_CEILING = "__ceiling__"

STATE_DEPENDENT_SUPPORT: dict[str, tuple[str, dict[str, str]]] = {
    "minecraft:lantern": ("hanging", {"true": RULE_CEILING, "false": RULE_GROUND_SOLID}),
    "minecraft:soul_lantern": ("hanging", {"true": RULE_CEILING, "false": RULE_GROUND_SOLID}),
    "minecraft:lever": (
        "face",
        {"floor": RULE_GROUND_SOLID, "wall": RULE_WALL_FACING, "ceiling": RULE_CEILING},
    ),
    "minecraft:grindstone": (
        "face",
        {"floor": RULE_GROUND_SOLID, "wall": RULE_WALL_FACING, "ceiling": RULE_CEILING},
    ),
}

_AIR = {"minecraft:air", "minecraft:cave_air", "minecraft:void_air"}
_FLUIDS = {"minecraft:water", "minecraft:lava"}
_WALL_EXACT = {
    "minecraft:ladder",
    "minecraft:lever",
    "minecraft:tripwire_hook",
}
_GROUND_EXACT = {
    "minecraft:torch",
    "minecraft:soul_torch",
    "minecraft:lantern",
    "minecraft:soul_lantern",
    "minecraft:rail",
    "minecraft:redstone_wire",
    "minecraft:repeater",
    "minecraft:comparator",
    "minecraft:flower_pot",
    "minecraft:snow",
}


def support_rule_for_block(name: str, states: Iterable[str] = ()) -> str | None:
    """Return a rule only when the block family is unambiguous."""
    block = name.split("[", 1)[0]
    values = dict(
        raw.split("=", 1) for raw in states if isinstance(raw, str) and "=" in raw
    )
    dependent = STATE_DEPENDENT_SUPPORT.get(block)
    if dependent is not None:
        key, mapping = dependent
        if values.get(key) in mapping:
            return mapping[values[key]]
    if block.endswith("_door"):
        return RULE_DOOR
    # ct17: "wall_torch" itself, not only "soul_wall_torch" and "redstone_wall_torch". The plain
    # wall torch had no rule at all: it was given no facing (so it pointed north, wherever its
    # wall was) and was not taken away where it had no wall (146 of the 233 wall torches of the
    # castle town of 2026-12-01).
    if block.endswith(("wall_torch", "_wall_sign")) or block in _WALL_EXACT:
        return RULE_WALL_FACING
    if block in _GROUND_EXACT or block.endswith(
        ("_bed", "_carpet", "_pressure_plate", "_button", "_torch")
    ):
        return RULE_GROUND_SOLID
    return None


#: Blocks that fill no whole cell: nothing hangs on their side, stands on them or hangs under
#: them. By the name's ending, as everything here; a slab is the exception its state decides.
_NOT_A_FULL_BLOCK = (
    "_stairs", "_fence", "_fence_gate", "_wall", "_pane", "_bars", "_door", "_trapdoor", "_leaves",
    "_sign", "_banner", "_chain", "_lantern", "_candle", "_head", "_skull", "_pot", "_chest",
    "_anvil", "_cake", "_ladder", "_vine", "_bell", "_rod", "_campfire", "_egg",
)
_NOT_A_FULL_BLOCK_EXACT = {
    "minecraft:ladder", "minecraft:lantern", "minecraft:chain", "minecraft:iron_chain", "minecraft:iron_bars",
    "minecraft:chest", "minecraft:cobweb", "minecraft:scaffolding", "minecraft:vine", "minecraft:bell",
    "minecraft:campfire", "minecraft:lectern", "minecraft:cauldron", "minecraft:hopper", "minecraft:brewing_stand",
    "minecraft:enchanting_table", "minecraft:grindstone", "minecraft:stonecutter", "minecraft:anvil",
    "minecraft:end_rod", "minecraft:lightning_rod", "minecraft:candle", "minecraft:flower_pot", "minecraft:cake",
    "minecraft:farmland", "minecraft:dirt_path", "minecraft:snow", "minecraft:lever", "minecraft:tripwire_hook",
    "minecraft:bamboo", "minecraft:sugar_cane", "minecraft:cactus", "minecraft:lily_pad",
}


def is_full_block(name: str, states: Iterable[str] = ()) -> bool:
    """Whether the block fills its cell, so that a torch can lean on it, stand on it or a lantern hang under it.

    ct17 (the owner, 2026-12-01: torches on the side of stairs, lanterns in the air). The
    support test took every block that is not air, a fluid or a fitting for a wall: a stair, a
    pane, a trapdoor, a door, a fence, another lantern. A block nobody knows still counts as
    full, as it always did; a slab does when it is a double one.
    """
    block = name.split("[", 1)[0]
    if not supports_block_above(block):
        return False
    if block in _NOT_A_FULL_BLOCK_EXACT or block.endswith(_NOT_A_FULL_BLOCK):
        return False
    if block.endswith("_slab"):
        return any(str(state) == "type=double" for state in states) or "type=double" in name
    return True


def supports_block_above(name: str) -> bool:
    """Conservative support test: unknown blocks count as solid."""
    block = name.split("[", 1)[0]
    if block in _AIR or block in _FLUIDS:
        return False
    if support_rule_for_block(block) is not None:
        return False
    return not block.endswith(
        ("_carpet", "_wall_torch", "_torch", "_flower", "_sapling", "_rail")
    )


def neighbour(volume: np.ndarray, axis: int, delta: int, fill):
    """Return the adjacent value at ``delta`` with a caller-selected boundary."""
    result = np.full(volume.shape, fill, dtype=volume.dtype)
    source = [slice(None)] * volume.ndim
    target = [slice(None)] * volume.ndim
    if delta > 0:
        source[axis] = slice(delta, None)
        target[axis] = slice(None, -delta)
    else:
        source[axis] = slice(None, delta)
        target[axis] = slice(-delta, None)
    result[tuple(target)] = volume[tuple(source)]
    return result


__all__ = [
    "DIRECTION_OFFSETS",
    "HORIZONTAL_DIRECTIONS",
    "RULE_CACTUS",
    "RULE_CEILING",
    "RULE_DOOR",
    "RULE_FARMLAND",
    "RULE_GROUND_SOIL",
    "RULE_GROUND_SOLID",
    "RULE_SUGAR_CANE",
    "RULE_TALL_PLANT",
    "RULE_WALL_FACING",
    "STATE_DEPENDENT_SUPPORT",
    "neighbour",
    "support_rule_for_block",
    "supports_block_above",
]
