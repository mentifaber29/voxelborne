"""Deterministic repair for multi-block placements in the final world view.

The rules operate on raw Minecraft block names and arbitrary state tuples.
They never consult a block registry snapshot, never substitute a block id, and
never touch a voxel outside ``writable``. This last property is what protects
captured doors, beds, keep regions and unrelated world blocks from cleanup.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

import numpy as np

from building_inference.draft.block_rules import supports_block_above
from building_inference.draft.block_states import state_dict


AIR = "minecraft:air"
HORIZONTAL = (
    ("north", (0, 0, -1)),
    ("south", (0, 0, 1)),
    ("east", (1, 0, 0)),
    ("west", (-1, 0, 0)),
)
OFFSET = {name: delta for name, delta in HORIZONTAL}
OPPOSITE = {"north": "south", "south": "north", "east": "west", "west": "east"}


@dataclass(slots=True)
class PlacementReport:
    repaired: Counter[str] = field(default_factory=Counter)
    dropped: Counter[str] = field(default_factory=Counter)
    protected: Counter[str] = field(default_factory=Counter)

    @property
    def changed(self) -> bool:
        return bool(self.repaired or self.dropped or self.protected)

    def summary(self) -> str:
        entries = [f"{count}x {name}" for name, count in self.repaired.most_common()]
        entries += [f"{count}x dropped {name}" for name, count in self.dropped.most_common()]
        entries += [f"{count}x protected {name}" for name, count in self.protected.most_common()]
        return ", ".join(entries) if entries else "nothing to repair"


def protect_partial_multiblocks(
    blocks: np.ndarray,
    states: np.ndarray,
    writable: np.ndarray,
) -> tuple[np.ndarray, PlacementReport]:
    """Make an existing bed/door atomic when a draft hits only one half.

    A complete overwrite of both halves remains allowed. A partial overwrite
    is suppressed for the whole structure, including when its partner lies
    outside the target or inside a keep region.
    """
    allowed = np.asarray(writable, dtype=bool).copy()
    report = PlacementReport()
    seen: set[tuple[int, int, int]] = set()
    for position in np.ndindex(blocks.shape):
        if position in seen:
            continue
        block = str(blocks[position])
        pair = _existing_pair(blocks, states, position, block)
        if pair is None:
            continue
        seen.update((position, pair))
        flags = (bool(allowed[position]), bool(allowed[pair]))
        if flags[0] == flags[1]:
            continue
        allowed[position] = False
        allowed[pair] = False
        family = "door pair" if block.endswith("_door") else "bed pair"
        report.protected[family] += 1
    return allowed, report


def repair_multiblocks(
    blocks: np.ndarray,
    states: np.ndarray,
    *,
    writable: np.ndarray,
    creation_allowed: np.ndarray | None = None,
) -> PlacementReport:
    """Complete and synchronize generated doors and beds in place."""
    if blocks.shape != states.shape or blocks.shape != writable.shape:
        raise ValueError("blocks, states and writable must have identical shapes")
    report = PlacementReport()
    writable = np.asarray(writable, dtype=bool)
    creation_allowed = (
        writable if creation_allowed is None else np.asarray(creation_allowed, dtype=bool)
    )
    if creation_allowed.shape != blocks.shape:
        raise ValueError("creation_allowed must have the same shape as blocks")
    _repair_doors(blocks, states, writable, creation_allowed, report)
    _repair_beds(blocks, states, writable, creation_allowed, report)
    return report


def _repair_doors(blocks, states, writable, creation_allowed, report: PlacementReport) -> None:
    processed: set[tuple[int, int, int]] = set()
    for position in np.ndindex(blocks.shape):
        if position in processed:
            continue
        block = str(blocks[position])
        if not block.endswith("_door"):
            continue
        x, y, z = position
        above = (x, y + 1, z)
        below = (x, y - 1, z)
        pair: tuple[int, int, int] | None = None
        lower, upper = position, above
        if _same(blocks, above, block) and above not in processed:
            pair = above
        elif _same(blocks, below, block) and below not in processed:
            pair, lower, upper = below, below, position
        else:
            hint = state_dict(states[position]).get("half")
            if hint == "upper":
                lower, upper = below, position
            if writable[position] and _can_create(blocks, creation_allowed, pair_position := (upper if position == lower else lower)):
                if _supported(blocks, lower):
                    blocks[pair_position] = block
                    states[pair_position] = tuple(states[position])
                    writable[pair_position] = True
                    pair = pair_position
                    report.repaired["completed door half"] += 1
            if pair is None:
                if writable[position]:
                    _set_air(blocks, states, position)
                    report.dropped[f"{block} without room for its second half"] += 1
                processed.add(position)
                continue

        processed.update((position, pair))
        lower, upper = sorted((position, pair), key=lambda item: item[1])
        common = _merged_states(states[lower], states[upper])
        common["facing"] = _first_valid(common.get("facing"), {"north", "south", "east", "west"}, "north")
        common["hinge"] = _first_valid(common.get("hinge"), {"left", "right"}, "left")
        common["open"] = _first_valid(common.get("open"), {"true", "false"}, "false")
        common["powered"] = _first_valid(common.get("powered"), {"true", "false"}, "false")
        _write_states(states, lower, {**common, "half": "lower"}, writable)
        _write_states(states, upper, {**common, "half": "upper"}, writable)
        report.repaired["synchronized door pair"] += 1


def _repair_beds(blocks, states, writable, creation_allowed, report: PlacementReport) -> None:
    processed: set[tuple[int, int, int]] = set()
    for position in np.ndindex(blocks.shape):
        if position in processed:
            continue
        block = str(blocks[position])
        if not block.endswith("_bed"):
            continue
        hints = state_dict(states[position])
        part = hints.get("part")
        facing = hints.get("facing") if hints.get("facing") in OFFSET else None
        candidates: list[tuple[int, int, int]] = []
        if facing is not None:
            direction = facing if part != "head" else OPPOSITE[facing]
            candidates.append(_move(position, OFFSET[direction]))
        candidates.extend(_move(position, delta) for _, delta in HORIZONTAL)
        pair = next(
            (candidate for candidate in candidates if candidate not in processed and _same(blocks, candidate, block)),
            None,
        )

        if pair is None and writable[position]:
            create_candidates = candidates if facing is not None else [
                _move(position, delta) for _, delta in HORIZONTAL
            ]
            pair = next(
                (
                    candidate
                    for candidate in create_candidates
                    if _can_create(blocks, creation_allowed, candidate)
                    and _supported(blocks, position)
                    and _supported(blocks, candidate)
                ),
                None,
            )
            if pair is not None:
                blocks[pair] = block
                states[pair] = tuple(states[position])
                writable[pair] = True
                report.repaired["completed bed half"] += 1

        if pair is None:
            if writable[position]:
                _set_air(blocks, states, position)
                report.dropped[f"{block} without room for its second half"] += 1
            processed.add(position)
            continue

        processed.update((position, pair))
        if part == "head":
            head, foot = position, pair
        elif part == "foot":
            foot, head = position, pair
        else:
            foot, head = position, pair
        direction = _direction(foot, head)
        if direction is None:
            if writable[position]:
                _set_air(blocks, states, position)
            if writable[pair]:
                _set_air(blocks, states, pair)
            report.dropped[f"invalid {block} pair"] += 1
            continue
        common = _merged_states(states[foot], states[head])
        common["facing"] = direction
        common["occupied"] = "false"
        _write_states(states, foot, {**common, "part": "foot"}, writable)
        _write_states(states, head, {**common, "part": "head"}, writable)
        report.repaired["synchronized bed pair"] += 1


def _existing_pair(blocks, states, position, block):
    if block.endswith("_door"):
        for delta in ((0, 1, 0), (0, -1, 0)):
            candidate = _move(position, delta)
            if _same(blocks, candidate, block):
                return candidate
    elif block.endswith("_bed"):
        values = state_dict(states[position])
        facing = values.get("facing")
        part = values.get("part")
        if facing in OFFSET:
            direction = facing if part != "head" else OPPOSITE[facing]
            candidate = _move(position, OFFSET[direction])
            if _same(blocks, candidate, block):
                return candidate
        for _, delta in HORIZONTAL:
            candidate = _move(position, delta)
            if _same(blocks, candidate, block):
                return candidate
    return None


def _merged_states(first, second) -> dict[str, str]:
    merged = state_dict(second)
    merged.update(state_dict(first))
    return merged


def _write_states(states, position, values: dict[str, str], writable) -> None:
    if writable[position]:
        states[position] = tuple(f"{key}={value}" for key, value in sorted(values.items()))


def _first_valid(value: str | None, allowed: set[str], fallback: str) -> str:
    return value if value in allowed else fallback


def _supported(blocks, position) -> bool:
    x, y, z = position
    if not _inside(blocks.shape, position):
        return False
    if y == 0:
        return True
    return supports_block_above(str(blocks[x, y - 1, z]))


def _can_create(blocks, writable, position) -> bool:
    return (
        _inside(blocks.shape, position)
        and writable[position]
        and str(blocks[position]) in {"minecraft:air", "minecraft:cave_air", "minecraft:void_air"}
    )


def _same(blocks, position, block) -> bool:
    return _inside(blocks.shape, position) and str(blocks[position]) == block


def _inside(shape, position) -> bool:
    return all(0 <= position[axis] < shape[axis] for axis in range(3))


def _move(position, delta):
    return tuple(position[axis] + delta[axis] for axis in range(3))


def _direction(foot, head) -> str | None:
    delta = tuple(head[axis] - foot[axis] for axis in range(3))
    return next((name for name, candidate in HORIZONTAL if candidate == delta), None)


def _set_air(blocks, states, position) -> None:
    blocks[position] = AIR
    states[position] = ()


__all__ = ["PlacementReport", "protect_partial_multiblocks", "repair_multiblocks"]
