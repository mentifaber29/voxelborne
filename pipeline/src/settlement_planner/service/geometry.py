"""Turning a stored build schematic into something the 3D viewer can draw.

The viewer takes a payload of instanced cube *groups* and draws them. This
module produces that payload.

**Colours, not textures.** Each group ships `textures: ["", ...]` plus a
`color_int`, and the viewer draws a group whose texture names are empty in
that flat colour. So the planner needs no Minecraft asset extraction, no
texture server and no block-model boxes.
A settlement overview wants to know that the smithy has a roof and a chimney,
not what its planks are grained like.

Only *visible* voxels are emitted. A building is mostly interior, and sending
the inside of a solid wall to a browser is a large amount of work for something
no camera can ever see.
"""
from __future__ import annotations

import numpy as np

from building_inference.schematic import read_sponge_schematic

#: Cap on emitted cubes. Above it the volume is strided rather than truncated,
#: so a huge build degrades into a coarser version of itself instead of a
#: half-drawn one with a hard edge down the middle.
MAX_RENDER_BLOCKS = 120_000

_COLOUR_WORDS = {
    "white": "#e9ecef",
    "orange": "#f28c28",
    "magenta": "#c45ac9",
    "light_blue": "#74a9e8",
    "yellow": "#f6d84a",
    "lime": "#8bd448",
    "pink": "#ec8fb6",
    "light_gray": "#a8adb3",
    "gray": "#595f66",
    "cyan": "#28a7b8",
    "purple": "#7b4fc3",
    "blue": "#3266c9",
    "brown": "#7a4b2a",
    "green": "#3d8b3d",
    "red": "#b93a36",
    "black": "#222222",
}

# Order matters: the first match wins, so the specific names come before the
# generic ones ("deepslate" before "slate"-ish "stone", "netherrack" before
# "nether").
_COLOUR_RULES = (
    ("water", "#2d77c8"),
    ("lava", "#e07020"),
    ("ice", "#9bd7ff"),
    ("snow", "#f0f4f8"),
    ("glass", "#8fd7e8"),
    ("leaves", "#2f8f3a"),
    ("grass", "#4f9a38"),
    ("moss", "#5f8f3a"),
    ("vine", "#2f7d32"),
    ("planks", "#b9844c"),
    ("log", "#80552d"),
    ("wood", "#80552d"),
    ("spruce", "#7b5734"),
    ("birch", "#d8c48f"),
    ("oak", "#a7743e"),
    ("dirt", "#7b5637"),
    ("mud", "#5e463a"),
    ("sand", "#d8c27a"),
    ("gravel", "#8e8e8e"),
    ("gold", "#f2c84b"),
    ("diamond", "#5fd5de"),
    ("emerald", "#37b56a"),
    ("copper", "#b66d4f"),
    ("iron", "#c9c9c9"),
    ("coal", "#202020"),
    ("redstone", "#b02020"),
    ("quartz", "#ddd6c8"),
    ("netherrack", "#7b282c"),
    ("nether", "#6b2024"),
    ("blackstone", "#2c2b30"),
    ("deepslate", "#4a4a52"),
    ("cobble", "#777c80"),
    ("stone", "#8a8f94"),
    ("brick", "#9a5146"),
    ("terracotta", "#a66d4d"),
    ("wool", "#c8c8c8"),
    ("concrete", "#9a9a9a"),
    ("torch", "#f4b647"),
    ("lantern", "#e2b45a"),
    ("glowstone", "#f3d98b"),
    ("hay", "#c9a227"),
    ("wheat", "#c9b458"),
)

_TRANSPARENT = ("glass", "water", "ice", "leaves", "vine")


def colour_for_block(name: str) -> str:
    """A recognisable colour for a block id, without any asset lookup."""
    lower = name.split("[")[0].lower()
    for word, colour in _COLOUR_WORDS.items():
        if f"{word}_" in lower:
            return colour
    for needle, colour in _COLOUR_RULES:
        if needle in lower:
            return colour
    return "#9aa1a8"


def _is_air(name: str) -> bool:
    base = name.split("[")[0]
    return base in {"minecraft:air", "air", "minecraft:cave_air", "minecraft:void_air"}


def _is_transparent(name: str) -> bool:
    lower = name.lower()
    return any(needle in lower for needle in _TRANSPARENT)


def build_geometry(
    schematic: bytes,
    *,
    geometry_id: str,
    max_bytes: int,
    window: tuple[tuple[int, int, int], tuple[int, int, int]] | None = None,
) -> dict:
    """The viewer payload for one stored build.

    Shape is the viewer's: ``dimensions`` plus ``groups``, each group one
    instanced draw with a flat position list. Grouping by block name is what
    keeps a thousand-block wall to one draw call.

    ``window`` cuts the drawing down to a box of the schematic's own cells
    (both corners inclusive, see :func:`building_window`): positions and
    ``dimensions`` are then the window's. The faces the cut opens are drawn,
    so the ground under a building shows as a section rather than a hole.
    """
    parsed = read_sponge_schematic(schematic, max_bytes)
    width, height, length = parsed.width, parsed.height, parsed.length
    palette = list(parsed.palette)

    # Sponge order is x fastest, then z, then y.
    indices = np.asarray(parsed.block_data, dtype=np.int32).reshape((height, length, width))
    volume = np.transpose(indices, (2, 0, 1))  # -> [x, y, z]
    if window is not None:
        low, high = window
        volume = volume[
            low[0] : high[0] + 1,
            low[1] : high[1] + 1,
            low[2] : high[2] + 1,
        ]
        width, height, length = (int(value) for value in volume.shape)

    air = np.array([_is_air(name) for name in palette], dtype=bool)
    opaque = np.array(
        [not (_is_air(name) or _is_transparent(name)) for name in palette], dtype=bool
    )
    solid = ~air[volume]
    total_solid = int(solid.sum())
    if total_solid == 0:
        return _empty(geometry_id, (width, height, length), len(palette))

    # A voxel hidden behind six opaque neighbours can never be seen, and a
    # building is mostly interior -- this is the difference between sending a
    # surface and sending a volume.
    occluding = opaque[volume]
    padded = np.pad(occluding, 1, mode="constant", constant_values=False)
    enclosed = (
        padded[:-2, 1:-1, 1:-1]
        & padded[2:, 1:-1, 1:-1]
        & padded[1:-1, :-2, 1:-1]
        & padded[1:-1, 2:, 1:-1]
        & padded[1:-1, 1:-1, :-2]
        & padded[1:-1, 1:-1, 2:]
    )
    visible = solid & ~enclosed

    coords = np.argwhere(visible)
    truncated = False
    if coords.shape[0] > MAX_RENDER_BLOCKS:
        stride = int(np.ceil(coords.shape[0] / float(MAX_RENDER_BLOCKS)))
        coords = coords[::stride]
        truncated = True

    groups: dict[int, dict] = {}
    for x, y, z in coords:
        palette_index = int(volume[int(x), int(y), int(z)])
        group = groups.get(palette_index)
        if group is None:
            name = palette[palette_index]
            colour = colour_for_block(name)
            group = {
                "name": name,
                "color": colour,
                "color_int": int(colour[1:], 16),
                # Empty texture names put the viewer on its flat-colour path,
                # which is the one that needs no assets.
                "textures": ["", "", "", "", "", ""],
                "transparent": _is_transparent(name),
                "scale": [1.0, 1.0, 1.0],
                "offset": [0.5, 0.5, 0.5],
                "quaternion": [0.0, 0.0, 0.0, 1.0],
                "rotation_y": 0.0,
                "positions": [],
                "info_palette": [{"name": name, "states": {}}],
                "info_indices": [],
            }
            groups[palette_index] = group
        group["positions"].extend([int(x), int(y), int(z)])
        group["info_indices"].append(0)

    rows = sorted(groups.values(), key=lambda item: len(item["positions"]), reverse=True)
    for row in rows:
        row["count"] = len(row["positions"]) // 3

    return {
        "build_id": geometry_id,
        "dimensions": [width, height, length],
        "total_solid_blocks": total_solid,
        "rendered_blocks": int(coords.shape[0]),
        "rendered_parts": int(sum(row["count"] for row in rows)),
        "palette_entries": len(palette),
        "viewer_loader": "planner_colour_palette",
        "truncated": truncated,
        "groups": rows,
    }


#: Ground kept under a building in its own view: enough to see what it stands on and how the
#: seam meets it, not the twenty layers of stone a stored apply box goes down.
BUILDING_VIEW_DEPTH = 3


def building_window(
    apply_box, draft_box, dimensions, *, margin: int
) -> tuple[tuple[int, int, int], tuple[int, int, int]] | None:
    """The part of a stored apply box that is the building: its box and the seam round it.

    A stored result is everything the placement touched: the building, the
    ring its ground was graded in, the halo trees were cleared from, and the
    height kept free for a canopy. Drawn whole it is a piece of the settlement
    with the building somewhere in it. The window is the draft box grown by
    ``margin`` to each side (the plot's seam), a few layers of ground under it,
    and nothing above its top. ``None`` when there is nothing narrower: a build
    without both boxes, or one whose draft box is its apply box (a road).
    """
    if apply_box is None or draft_box is None:
        return None
    if all(tuple(draft_box[end]) == tuple(apply_box[end]) for end in (0, 1)):
        return None
    grow = (int(margin), BUILDING_VIEW_DEPTH, int(margin))
    low = [int(draft_box[0][axis]) - int(apply_box[0][axis]) - grow[axis] for axis in range(3)]
    high = [int(draft_box[1][axis]) - int(apply_box[0][axis]) + grow[axis] for axis in range(3)]
    high[1] -= BUILDING_VIEW_DEPTH  # nothing is added above the building
    low = [max(0, min(low[axis], int(dimensions[axis]) - 1)) for axis in range(3)]
    high = [max(low[axis], min(high[axis], int(dimensions[axis]) - 1)) for axis in range(3)]
    return (tuple(low), tuple(high))


def geometry_focus(apply_box, draft_box, dimensions) -> list[list[int]] | None:
    """The building's box inside a drawn apply box, in the drawing's own cells.

    ``None`` when there is nothing narrower to look at: a build without both
    boxes, or one whose draft box is its whole apply box (a road, a bridge).
    """
    if apply_box is None or draft_box is None:
        return None
    low = [int(draft_box[0][axis]) - int(apply_box[0][axis]) for axis in range(3)]
    high = [int(draft_box[1][axis]) - int(apply_box[0][axis]) for axis in range(3)]
    low = [max(0, min(low[axis], int(dimensions[axis]) - 1)) for axis in range(3)]
    high = [max(low[axis], min(high[axis], int(dimensions[axis]) - 1)) for axis in range(3)]
    if low == [0, 0, 0] and high == [int(value) - 1 for value in dimensions]:
        return None
    return [low, high]


def _empty(geometry_id: str, dimensions, palette_entries: int) -> dict:
    return {
        "build_id": geometry_id,
        "dimensions": [int(value) for value in dimensions],
        "total_solid_blocks": 0,
        "rendered_blocks": 0,
        "rendered_parts": 0,
        "palette_entries": palette_entries,
        "viewer_loader": "planner_colour_palette",
        "truncated": False,
        "groups": [],
    }


__all__ = [
    "BUILDING_VIEW_DEPTH",
    "MAX_RENDER_BLOCKS",
    "build_geometry",
    "building_window",
    "colour_for_block",
    "geometry_focus",
]
