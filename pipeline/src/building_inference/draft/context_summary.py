"""Compact description of the world around the target box, for the drafter.

Without this the LLM designs in a vacuum: it never learns that the box sits in
a hillside, hangs in the air, or is carved into rock, so its draft cannot meet
the existing world. This module condenses the context volume into a handful of
numbers a language model can act on -- ground level, which box faces touch
solid material, the surrounding palette, and how full the box already is.

Everything is expressed in **box-relative** coordinates (the same frame the DSL
uses), and everything here is numpy-only. Raw block names are interned locally
for counting; there is no persistent block vocabulary.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Mapping, Sequence

import numpy as np

FACE_LABELS = (
    ("down", 1, False),
    ("up", 1, True),
    ("west", 0, False),
    ("east", 0, True),
    ("north", 2, False),
    ("south", 2, True),
)
TOP_MATERIALS = 5
# How far out from each face the neighbourhood samples reach.
FACE_PROBE_DEPTH = 2


@dataclass(frozen=True)
class WorldContext:
    """Numbers describing how the target box sits in the uploaded context."""

    target_size: tuple[int, int, int]
    # Fraction of footprint columns that have solid ground somewhere below.
    grounded_fraction: float
    # Median gap in blocks between the box floor and the ground below it
    # (0 = the ground touches the floor, None = nothing below at all).
    ground_gap: int | None
    # Per face: fraction of the probed outside neighbourhood that is solid;
    # None when the box is flush with the context boundary on that face.
    face_solidity: Mapping[str, float | None]
    # Fraction of the target box that is already solid.
    interior_solid_fraction: float
    # (block name, fraction of surrounding solid voxels), most common first.
    surrounding_materials: tuple[tuple[str, float], ...]

    def describe(self) -> str:
        """Render as prompt text; stable output so it can key the draft cache."""
        lines = ["## World context (the box is placed into an existing world)"]

        if self.ground_gap is None:
            lines.append(
                "- Ground: nothing solid below the box -- it is floating in open space."
            )
        else:
            where = (
                "the ground touches the box floor"
                if self.ground_gap == 0
                else f"the ground sits {self.ground_gap} blocks below the box floor"
            )
            lines.append(
                f"- Ground: {where}; {self.grounded_fraction:.0%} of the footprint has ground below it."
            )

        described = []
        for name, _, _ in FACE_LABELS:
            value = self.face_solidity.get(name)
            if value is None:
                described.append(f"{name}: flush with the captured area (unknown)")
            elif value >= 0.6:
                described.append(f"{name}: {value:.0%} solid (built against / buried in terrain)")
            elif value >= 0.15:
                described.append(f"{name}: {value:.0%} solid (partly against terrain)")
            else:
                described.append(f"{name}: {value:.0%} solid (open)")
        lines.append("- Box faces, measured just outside the box:")
        lines.extend(f"  - {entry}" for entry in described)

        if self.interior_solid_fraction >= 0.6:
            lines.append(
                f"- Inside the box: {self.interior_solid_fraction:.0%} solid -- you are carving "
                "into existing material, so plan interior space."
            )
        else:
            lines.append(
                f"- Inside the box: {self.interior_solid_fraction:.0%} solid -- mostly free space."
            )

        if self.surrounding_materials:
            palette = ", ".join(
                f"{name} ({share:.0%})" for name, share in self.surrounding_materials
            )
            lines.append(f"- Existing blocks around the box: {palette}")

        lines.append(self._directive())
        return "\n".join(lines)

    def _directive(self) -> str:
        """Closing instruction, adapted so it never contradicts the numbers."""
        # "down" is omitted: the ground sentence above already covers it, and a
        # solid floor is standing on the ground, not being buried.
        buried = [
            name
            for name, value in self.face_solidity.items()
            if name != "down" and value is not None and value >= 0.6
        ]
        parts = ["Design so the build actually meets this world:"]
        if self.ground_gap == 0:
            parts.append("start it on the box floor, where the existing ground is.")
        elif self.ground_gap is None:
            parts.append(
                "the box hangs in open space with no ground below, so build something "
                "self-supporting and do not leave a dangling underside."
            )
        else:
            parts.append(
                f"the ground is {self.ground_gap} blocks below the box floor, so either "
                "bridge down to it or design the build as elevated on purpose."
            )
        if buried:
            parts.append(
                f"The {', '.join(sorted(buried))} side(s) are buried in terrain -- treat them "
                "as solid backing rather than open facades."
            )
        if self.interior_solid_fraction >= 0.6:
            parts.append("Carve rooms out of the existing material instead of stacking new walls.")
        if self.surrounding_materials:
            parts.append("Reuse some surrounding blocks so the build does not look dropped in.")
        return " ".join(parts)


def _slice_for_face(
    axis: int,
    positive: bool,
    minimum: tuple[int, int, int],
    maximum: tuple[int, int, int],
    context_shape: tuple[int, int, int],
    depth: int,
) -> tuple[slice, slice, slice] | None:
    """Voxel slab of thickness `depth` immediately outside one target face."""
    bounds = [slice(minimum[index], maximum[index]) for index in range(3)]
    if positive:
        start, stop = maximum[axis], min(maximum[axis] + depth, context_shape[axis])
    else:
        start, stop = max(minimum[axis] - depth, 0), minimum[axis]
    if start >= stop:
        return None
    bounds[axis] = slice(start, stop)
    return tuple(bounds)  # type: ignore[return-value]


def summarize(
    blocks: np.ndarray,
    *,
    air_id: int,
    id_to_block: Mapping[int, str],
    target_offset: Sequence[int],
    target_size: Sequence[int],
) -> WorldContext:
    """Condense the raw (unpadded) context volume around the target box."""
    minimum = tuple(int(v) for v in target_offset)
    size = tuple(int(v) for v in target_size)
    maximum = tuple(minimum[index] + size[index] for index in range(3))
    solid = blocks != air_id

    interior = solid[minimum[0] : maximum[0], minimum[1] : maximum[1], minimum[2] : maximum[2]]
    interior_fraction = float(interior.mean()) if interior.size else 0.0

    # Ground: per footprint column, the highest solid voxel strictly below the box.
    below = solid[minimum[0] : maximum[0], : minimum[1], minimum[2] : maximum[2]]
    if below.size and below.any():
        has_ground = below.any(axis=1)
        # argmax on the reversed axis finds the topmost solid voxel per column.
        top_from_end = np.argmax(below[:, ::-1, :], axis=1)
        gaps = top_from_end[has_ground]
        ground_gap = int(np.median(gaps)) if gaps.size else None
        grounded_fraction = float(has_ground.mean())
    else:
        ground_gap = None
        grounded_fraction = 0.0

    face_solidity: dict[str, float | None] = {}
    neighbourhood_counts = np.zeros(0, dtype=np.int64)
    for name, axis, positive in FACE_LABELS:
        bounds = _slice_for_face(axis, positive, minimum, maximum, blocks.shape, FACE_PROBE_DEPTH)
        if bounds is None:
            face_solidity[name] = None
            continue
        face_solidity[name] = float(solid[bounds].mean())
        face_blocks = blocks[bounds][solid[bounds]]
        if face_blocks.size:
            counts = np.bincount(face_blocks.astype(np.int64).ravel())
            if counts.size > neighbourhood_counts.size:
                counts[: neighbourhood_counts.size] += neighbourhood_counts
                neighbourhood_counts = counts
            else:
                neighbourhood_counts[: counts.size] += counts

    materials: list[tuple[str, float]] = []
    total = int(neighbourhood_counts.sum())
    if total:
        order = np.argsort(-neighbourhood_counts, kind="stable")
        for block_id in order[: TOP_MATERIALS + 1]:
            count = int(neighbourhood_counts[block_id])
            if count == 0 or int(block_id) == air_id:
                continue
            name = id_to_block.get(int(block_id))
            if name:
                materials.append((name, count / total))
            if len(materials) == TOP_MATERIALS:
                break

    return WorldContext(
        target_size=size,
        grounded_fraction=grounded_fraction,
        ground_gap=ground_gap,
        face_solidity=face_solidity,
        interior_solid_fraction=interior_fraction,
        surrounding_materials=tuple(materials),
    )


def summarize_block_names(
    blocks: np.ndarray,
    *,
    target_offset: Sequence[int],
    target_size: Sequence[int],
) -> WorldContext:
    """Condense an array of raw Minecraft block names.

    The integer ids exist for this one calculation only and carry no validity
    or substitution semantics.
    """
    names, encoded = np.unique(np.asarray(blocks, dtype=object), return_inverse=True)
    encoded = encoded.reshape(blocks.shape)
    name_to_id = {str(name): index for index, name in enumerate(names)}
    air_id = name_to_id.get("minecraft:air")
    if air_id is None:
        # No air in a fully solid capture. An unused sentinel keeps all cells
        # solid without extending the local name table.
        air_id = -1
    return summarize(
        encoded,
        air_id=air_id,
        id_to_block={index: str(name) for index, name in enumerate(names)},
        target_offset=target_offset,
        target_size=target_size,
    )


__all__ = ["WorldContext", "summarize", "summarize_block_names"]
