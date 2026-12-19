"""Deterministic rasterizer: validated draft DSL -> block/state voxel volumes.

The output is a :class:`RasterizedDraft` of two target-sized ``(X, Y, Z)``
object arrays: block names, and the block states that go with them (a tuple of
``"key=value"`` strings per voxel, empty for the vast majority). ``dtype=object``
lets large volumes share the interned entries instead of paying for
fixed-width unicode storage. These names and states are written directly to
the Sponge palette; there is no intermediate model vocabulary.

States exist here only where one op's own geometry already determines them --
the slope of a gable roof, when that role resolves to a ``*_stairs`` block,
and the ascent of a staircase, whose treads are the stairs of its role's
material (round ct26) -- plus whatever a ``place`` cell hinted.
Everything the neighbourhood decides is left open for
:mod:`building_inference.draft.state_resolver`, which sees the finished volume
and can look at it.

All semantics (inclusive bounds, clipping, op order, RNG seeding) are
documented in :mod:`building_inference.draft.dsl`.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Mapping, Sequence

import numpy as np

from building_inference.draft.dsl import AIR_BLOCK_NAME, AIR_ROLE, DraftDsl
from building_inference.draft.block_state_table import BLOCKS
from building_inference.draft.walkability import walk_class
from building_inference.draft.block_rules import (
    RULE_CEILING,
    RULE_GROUND_SOLID,
    RULE_WALL_FACING,
    STATE_DEPENDENT_SUPPORT,
    DIRECTION_OFFSETS,
    HORIZONTAL_DIRECTIONS,
    neighbour,
    is_full_block,
)

# Draft coordinates follow the repo convention: west=-X east=+X north=-Z south=+Z.
# A stair's `facing` points the way the ascent goes, so it maps straight from
# the op's run direction.
_ASCENT_FACING = {"+x": "east", "-x": "west", "+z": "south", "-z": "north"}

#: The woods whose stairs are cut from planks; every other vanilla stairs block is named after
#: the block it is cut from, give or take a plural.
_PLANK_WOODS = frozenset(
    {
        "oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry",
        "pale_oak", "bamboo", "crimson", "warped",
    }
)


def full_block_of_stairs(block: str) -> str | None:
    """The full block a vanilla stairs block is cut from, by the game's own naming.

    The one place the rasterizer names a block the draft did not: the ridge between two stair
    slopes is a full block of the roof's material (the owner's rule, 2026-11-29), and a draft
    that declares none must not end in upside-down stairs for it. Vanilla names its stairs
    regularly enough to read the block back: a wood's stairs come from its planks, ``*_brick``
    and ``*_tile`` take their plural, quartz and purpur their ``_block``, and everything else
    is the name without ``_stairs`` (cobblestone, sandstone, polished_andesite, cut_copper).

    Only for ``minecraft:`` ids. Another namespace keeps its own rules, a wrong guess there is
    an id that does not exist, and one such cell fails the whole placement: ``None``.
    """
    name = block.split("[", 1)[0]
    if not name.startswith("minecraft:") or not name.endswith("_stairs"):
        return None
    stem = name[len("minecraft:") : -len("_stairs")]
    if stem in _PLANK_WOODS:
        return f"minecraft:{stem}_planks"
    if stem == "brick" or stem.endswith(("_brick", "_tile")):
        return f"minecraft:{stem}s"
    if stem in {"quartz", "purpur"}:
        return f"minecraft:{stem}_block"
    return f"minecraft:{stem}"

#: What a log or a stem is called beyond its wood: the wood's stairs are its stairs.
_WOOD_SUFFIXES = ("_log", "_wood", "_stem", "_hyphae")


def stairs_of_block(block: str) -> str | None:
    """The stairs block of a vanilla material, where the game has one; a stairs block is its own.

    ct26. The `staircase` op's text has told the drafter since w10 to "name the plain material
    as block: the treads become that material's stairs", and the rasterizer drew the plain
    material: flights of planks one has to jump up, in 4 of the castle town's 53 buildings and 7
    of the 177 before it. So the op's treads are the one place a stairs id is read from a plain
    one, by the game's own naming the other way round from :func:`full_block_of_stairs`: the
    name with ``_stairs``, a wood's planks, logs and stems as the wood, a plural (``bricks``,
    ``tiles``) as its singular, ``_block`` taken off. Only a name the version has
    (:mod:`block_state_table`) is returned: ``smooth_stone`` and ``white_wool`` have no stairs,
    and no other material is put in their place.

    Only for ``minecraft:`` ids: another namespace names its stairs as it likes.
    """
    name = block.split("[", 1)[0]
    if not name.startswith("minecraft:"):
        return None
    stem = name[len("minecraft:") :]
    if stem.endswith("_stairs"):
        return name
    candidates = [f"{stem}_stairs"]
    if stem.endswith("_planks"):
        candidates.append(f"{stem[: -len('_planks')]}_stairs")
    if stem.endswith("s"):
        candidates.append(f"{stem[:-1]}_stairs")
    if stem.endswith("_block"):
        candidates.append(f"{stem[: -len('_block')]}_stairs")
    wood = stem.removeprefix("stripped_")
    for suffix in _WOOD_SUFFIXES:
        if wood.endswith(suffix):
            candidates.append(f"{wood[: -len(suffix)]}_stairs")
    for candidate in candidates:
        if candidate in BLOCKS:
            return f"minecraft:{candidate}"
    return None


# Mirroring the geometry has to mirror the directional states with it, or the
# copied half of a symmetric build points the way the original climbed.
# `axis=` is undirected (a beam along X stays along X), and `half`/`type` are
# vertical, so only the horizontal facings move.
_MIRROR_FACING: dict[str, dict[str, str]] = {
    "x": {"facing=east": "facing=west", "facing=west": "facing=east"},
    "z": {"facing=north": "facing=south", "facing=south": "facing=north"},
}
# A mirror flips handedness, so a stair's corner shape and a door's hinge swap
# left for right on either axis.
_MIRROR_HANDEDNESS: dict[str, str] = {
    "shape=inner_left": "shape=inner_right",
    "shape=inner_right": "shape=inner_left",
    "shape=outer_left": "shape=outer_right",
    "shape=outer_right": "shape=outer_left",
    "hinge=left": "hinge=right",
    "hinge=right": "hinge=left",
}


@dataclass(frozen=True)
class RasterizedDraft:
    """Block/state volumes and the voxels explicitly touched by DSL ops.

    ``written`` distinguishes empty space an op deliberately carved from the
    zero-initialized air that merely means "the draft said nothing here". It
    is optional for compatibility with callers constructing synthetic drafts.
    """

    blocks: np.ndarray
    states: np.ndarray
    written: np.ndarray | None = None
    #: ct18: staircases whose foot or top is against a wall that could not be
    #: opened, one line each ("ops[7]: ..."). Empty for a draft one can walk.
    stair_faults: tuple[str, ...] = ()
    #: ct25: what was done to a staircase so that it can be walked, one line each.
    stair_notes: tuple[str, ...] = ()


def enforce_entrance(
    draft: RasterizedDraft,
    *,
    grade_y: int,
    side: str,
    offset: int,
) -> None:
    """Carve the planner-owned main opening after the free-form DSL rasterizes.

    The LLM is told about the opening so it can design around it; this pass is
    the guarantee. It clears the boundary and one interior column at player
    height and supplies a solid threshold only when the draft left a hole.

    A door the draft set in the boundary voxel stays (w13): a door is the
    opening, closed. Before, this pass cleared it with everything else and the
    prompt asked for both voxels "open", so every draft with a door put it
    where it would survive: two blocks inside, framed, free-standing in the
    room. The village of 2026-11-30 had a town hall whose door stood behind an
    empty hole in its wall and a hut whose door cut its two-block interior in
    half; a third hut moved its door to the far wall. Only a door stays; its
    upper half is made whole. The voxel behind it is cleared as before.
    """
    size_x, size_y, size_z = draft.blocks.shape
    grade = int(grade_y)
    offset = int(offset)
    if not 0 <= grade < size_y - 2:
        raise ValueError("entrance grade must leave two blocks of opening height")
    if side in {"north", "south"}:
        if not 1 <= offset < size_x - 1:
            raise ValueError("entrance offset must stay clear of facade corners")
        z = 0 if side == "north" else size_z - 1
        inside_z = min(size_z - 1, 1) if side == "north" else max(0, size_z - 2)
        columns = ((offset, z), (offset, inside_z))
    elif side in {"east", "west"}:
        if not 1 <= offset < size_z - 1:
            raise ValueError("entrance offset must stay clear of facade corners")
        x = size_x - 1 if side == "east" else 0
        inside_x = max(0, size_x - 2) if side == "east" else min(size_x - 1, 1)
        columns = ((x, offset), (inside_x, offset))
    else:
        raise ValueError(f"unknown entrance side {side!r}")

    for index, (x, z) in enumerate(columns):
        if str(draft.blocks[x, grade, z]) == AIR_BLOCK_NAME:
            draft.blocks[x, grade, z] = "minecraft:cobblestone"
            draft.states[x, grade, z] = ()
        door = str(draft.blocks[x, grade + 1, z]) if index == 0 else ""
        keeps_door = door.endswith("_door")
        for y in (grade + 1, grade + 2):
            if keeps_door:
                if str(draft.blocks[x, y, z]) != door:
                    draft.blocks[x, y, z] = door
                    draft.states[x, y, z] = ()
            else:
                draft.blocks[x, y, z] = AIR_BLOCK_NAME
                draft.states[x, y, z] = ()
            if draft.written is not None:
                draft.written[x, y, z] = True
        if draft.written is not None:
            draft.written[x, grade, z] = True


class _WriteTrackedVolume(np.ndarray):
    """Small ndarray subclass that records every assignment, including air.

    The rasterizer helpers intentionally keep using normal NumPy slicing. A
    sliced view receives the matching view of ``written``, so assignments via
    ``region[mask]`` are tracked without duplicating nineteen op geometries.
    """

    _written: np.ndarray | None

    @classmethod
    def empty(cls, shape: tuple[int, int, int]) -> "_WriteTrackedVolume":
        result = np.zeros(shape, dtype=np.int16).view(cls)
        result._written = np.zeros(shape, dtype=np.bool_)
        return result

    def __array_finalize__(self, source) -> None:
        self._written = None

    def __getitem__(self, key):
        result = super().__getitem__(key)
        if isinstance(result, _WriteTrackedVolume) and self._written is not None:
            result._written = self._written[key]
        return result

    def __setitem__(self, key, value) -> None:
        super().__setitem__(key, value)
        if self._written is not None:
            self._written[key] = True


def rasterize(
    dsl: DraftDsl,
    *,
    seed: int,
) -> RasterizedDraft:
    """Apply all ops in order and return the block/state volumes.

    ``seed`` feeds only the ``scatter`` ops (stream ``(seed, op_index)``), so
    the same draft with the same seed always rasterizes bit-identically.

    A roof's slope states are added only when the selected role already names an
    actual ``*_stairs`` block. The ids the rasterizer names that the draft did not
    are a stairs roof's ridge and a staircase's treads and landing, each the same
    material's other block (:func:`full_block_of_stairs`, :func:`stairs_of_block`).
    After the last op every staircase is finished (:func:`_finish_staircases`).
    """
    palette = _CellPalette(dsl)
    volume = _WriteTrackedVolume.empty(dsl.size)
    for op_index, op in enumerate(dsl.ops):
        _apply_op(volume, op, palette, seed=seed, op_index=op_index)
    stair_faults, stair_notes = _finish_staircases(volume, dsl.ops, palette, dsl.grade_y)

    block_table, state_table = palette.tables()
    return RasterizedDraft(
        blocks=block_table[np.asarray(volume)],
        states=state_table[np.asarray(volume)],
        written=volume._written.copy(),
        stair_faults=stair_faults,
        stair_notes=stair_notes,
    )


def staircase_faults(dsl: DraftDsl) -> tuple[str, ...]:
    """The staircases of a draft that one cannot walk, for the validator (ct18)."""
    if not any(op["type"] == "staircase" for op in dsl.ops):
        return ()
    return rasterize(dsl, seed=0).stair_faults


class _CellPalette:
    """Interns ``(block, states)`` pairs as the small ints the volume stores.

    Splitting a role into several cells (the plain material, its stairs
    variant with a facing) keeps every rasterizer helper unchanged -- they
    still just write an int. Only ``scatter``, which matches on a role, has to
    look at all cells of that role.
    """

    def __init__(self, dsl: DraftDsl) -> None:
        self._block_by_role: dict[str, str] = {AIR_ROLE: AIR_BLOCK_NAME, **dsl.palette_roles}
        self._entries: list[tuple[str, tuple[str, ...]]] = []
        # Parallel to `_entries`: which role produced a cell. `mirror_table`
        # needs it to keep a mirrored cell inside its own role, so `scatter`
        # still matches it.
        self._role_by_entry: list[str] = []
        self._by_key: dict[tuple[str, str, tuple[str, ...]], int] = {}
        self._cells_by_role: dict[str, list[int]] = {}
        # Air is cell 0 so a zeroed volume starts empty.
        for role in self._block_by_role:
            self.cell(role)

    def block(self, role: str) -> str:
        return self._block_by_role[role]

    def cell(self, role: str, block: str | None = None, states: tuple[str, ...] = ()) -> int:
        resolved = self._block_by_role[role] if block is None else block
        key = (role, resolved, states)
        found = self._by_key.get(key)
        if found is not None:
            return found
        index = len(self._entries)
        self._entries.append((resolved, states))
        self._role_by_entry.append(role)
        self._by_key[key] = index
        self._cells_by_role.setdefault(role, []).append(index)
        return index

    def mirror_table(self, axis: str) -> np.ndarray:
        """Permutation over cell ids: every cell mapped to its mirror on ``axis``.

        Built over a snapshot of the current entries, because resolving a
        mirrored state tuple can append new cells -- those are only ever
        targets, never sources, and a volume can hold no id newer than the
        snapshot.
        """
        facing = _MIRROR_FACING[axis]
        table = np.arange(len(self._entries), dtype=np.int16)
        for index in range(len(self._entries)):
            block, states = self._entries[index]
            if not states:
                continue
            mirrored = tuple(
                _MIRROR_HANDEDNESS.get(state, facing.get(state, state)) for state in states
            )
            if mirrored != states:
                table[index] = self.cell(self._role_by_entry[index], block, mirrored)
        return table

    def slope_cell(self, role: str, facing: str) -> int:
        """A tread/roof cell, with states only for an explicit stairs role."""
        block = self._block_by_role[role]
        if not block.endswith("_stairs"):
            return self.cell(role)
        return self.cell(
            role, block, (f"facing={facing}", "half=bottom", "shape=straight")
        )

    def tread_cell(self, role: str, facing: str) -> int:
        """A staircase's tread: the role's stairs, or the stairs of the plain material it names (ct26).

        Kept in the role, like a roof's ridge, so a later `scatter` on the role still finds it. A
        material the game gives no stairs stays the full block it is; :meth:`treads_are_full` says so.
        """
        stairs = stairs_of_block(self._block_by_role[role])
        if stairs is None:
            return self.cell(role)
        return self.cell(role, stairs, (f"facing={facing}", "half=bottom", "shape=straight"))

    def treads_are_full(self, role: str) -> str | None:
        """The block of a role whose treads cannot be stairs although the game is known to have none for it."""
        block = self._block_by_role[role].split("[", 1)[0]
        if role == AIR_ROLE or not block.startswith("minecraft:") or block[len("minecraft:") :] not in BLOCKS:
            return None
        return block if stairs_of_block(block) is None else None

    def landing_cell(self, role: str, facing: str) -> int:
        """A staircase's landing row: flat floor, so the full block of the role's material.

        A stairs role written here without states decoded as vanilla's default, a stair facing
        north in the middle of a floor (the castle town's flights have one at their top). It is
        the declared role holding the stairs' full block, else that block read from the stairs'
        name; a stairs id of another namespace lies upside down, flat on top.
        """
        if not self.is_stairs(role):
            return self.cell(role)
        declared = self.full_block_role(role)
        if declared is not None:
            return self.cell(declared)
        full = full_block_of_stairs(self._block_by_role[role])
        if full is not None:
            return self.cell(role, full)
        return self.flat_cell(role, facing)

    def solid_cell(self, role: str) -> int:
        """A flat cell of this role without changing its block id."""
        return self.cell(role)

    def is_stairs(self, role: str) -> bool:
        return self._block_by_role[role].endswith("_stairs")

    def flat_cell(self, role: str, facing: str) -> int:
        """A flat surface of this role: its block as it is, or a stairs role turned upside down.

        A ``half=top`` stair has a full top face, so a ridge or a cap of it reads flat; a stairs id
        written without states decodes as vanilla's default instead, every one a bottom stair
        facing north, and a roof cap of them reads as rows of steps (seen in w2b's settlement run,
        a cottage's whole cap). The block id stays the role's.
        """
        if not self.is_stairs(role):
            return self.cell(role)
        block = self._block_by_role[role]
        return self.cell(role, block, (f"facing={facing}", "half=top", "shape=straight"))

    def full_block_role(self, role: str) -> str | None:
        """The declared role holding the full block of a stairs role's material, if there is one.

        A ridge between two stair slopes wants the full block of the same material, and the
        rasterizer never makes up a block id. So it looks among the roles the draft itself
        declared: for ``minecraft:dark_oak_stairs`` that is a role naming ``dark_oak_planks``,
        for ``stone_brick_stairs`` one naming ``stone_bricks``, for ``quartz_stairs``
        ``quartz_block``, for ``cobblestone_stairs`` ``cobblestone``. A block the draft named
        comes before one read from the stairs' name (:func:`full_block_of_stairs`), and is all
        there is for a namespace whose names this module does not know.
        """
        block = self._block_by_role[role].split("[", 1)[0]
        if not block.endswith("_stairs"):
            return None
        stem = block[: -len("_stairs")]
        wanted = (stem, f"{stem}_planks", f"{stem}s", f"{stem}_block")
        for candidate in wanted:
            for other, other_block in self._block_by_role.items():
                if other != AIR_ROLE and other_block.split("[", 1)[0] == candidate:
                    return other
        return None

    def entry(self, index: int) -> tuple[str, tuple[str, ...]]:
        """``(block, states)`` of a cell id."""
        return self._entries[index]

    def cells_of(self, role: str) -> list[int]:
        return self._cells_by_role.get(role, [])

    def solid_table(self) -> np.ndarray:
        """Per-cell "can something attach to this", for ``attach``.

        Deliberately the same predicate the state resolver uses to find a
        wall: if the two disagreed, ``attach`` would place torches the
        resolver then drops for want of support.
        """
        # ct17: a full block, as the resolver's wall pass asks: no torch on a stair's side.
        return np.asarray([is_full_block(block, states) for block, states in self._entries], dtype=bool)

    def tables(self) -> tuple[np.ndarray, np.ndarray]:
        blocks = np.empty(len(self._entries), dtype=object)
        states = np.empty(len(self._entries), dtype=object)
        for index, (block, entry_states) in enumerate(self._entries):
            blocks[index] = block
            states[index] = entry_states
        return blocks, states


def _apply_op(
    volume: np.ndarray,
    op: Mapping[str, Any],
    palette: _CellPalette,
    *,
    seed: int,
    op_index: int,
) -> None:
    kind = op["type"]
    if kind == "fill_box":
        _fill_box(volume, op["min"], op["max"], palette.cell(op["block"]))
    elif kind == "hollow_box":
        thickness = op["wall_thickness"]
        minimum, maximum = op["min"], op["max"]
        _fill_box(volume, minimum, maximum, palette.cell(op["block"]))
        inner_min = tuple(minimum[axis] + thickness for axis in range(3))
        inner_max = tuple(maximum[axis] - thickness for axis in range(3))
        _fill_box(volume, inner_min, inner_max, palette.cell(AIR_ROLE))
    elif kind == "frame_box":
        _frame_box(volume, op["min"], op["max"], palette.cell(op["block"]))
    elif kind == "cylinder":
        if op["hollow"]:
            # A hollow volume means explicit interior air, which matters when
            # this shape is a cellar inside real soil rather than a shape
            # rasterized into an already-empty array.
            _cylinder(volume, {**op, "hollow": False}, palette.cell(AIR_ROLE))
        _cylinder(volume, op, palette.cell(op["block"]))
    elif kind == "line":
        _line(volume, op["from"], op["to"], palette.cell(op["block"]))
    elif kind == "roof_gable":
        _roof_gable(volume, op, palette)
    elif kind == "crenellation":
        _crenellation(volume, op["min"], op["max"], op["spacing"], palette.cell(op["block"]))
    elif kind == "scatter":
        rng = np.random.default_rng((abs(int(seed)), op_index))
        _scatter(volume, op, palette, rng)
    elif kind == "mirror":
        _mirror(volume, op["axis"], palette)
    elif kind == "dome":
        if op["hollow"]:
            _dome(volume, {**op, "hollow": False}, palette.cell(AIR_ROLE))
        _dome(volume, op, palette.cell(op["block"]))
    elif kind == "pyramid":
        if op["hollow"]:
            _pyramid(volume, op["min"], op["max"], False, palette.cell(AIR_ROLE))
        _pyramid(volume, op["min"], op["max"], op["hollow"], palette.cell(op["block"]))
    elif kind == "arch":
        _arch(volume, op, palette.cell(op["block"]))
    elif kind == "terrace":
        _terrace(volume, op["min"], op["max"], op["direction"], palette.cell(op["block"]))
    elif kind == "staircase":
        _staircase(volume, op, palette)
    elif kind == "mound":
        _mound(volume, op, palette.cell(op["block"]))
    elif kind == "path":
        _path(volume, op, palette.cell(op["block"]))
    elif kind == "tree":
        _tree(volume, op, palette.cell(op["trunk"]), palette.cell(op["leaves"]))
    elif kind == "place":
        _place(volume, op, palette)
    elif kind == "attach":
        _attach(volume, op, palette)
    else:  # pragma: no cover - validate_draft only emits known types
        raise ValueError(f"unknown op type {kind!r}")


def _clip_box(minimum, maximum, shape) -> tuple[tuple[int, int, int], tuple[int, int, int]] | None:
    """Clip an inclusive box to the volume; None when nothing remains."""
    low = tuple(max(int(minimum[axis]), 0) for axis in range(3))
    high = tuple(min(int(maximum[axis]), shape[axis] - 1) for axis in range(3))
    if any(low[axis] > high[axis] for axis in range(3)):
        return None
    return low, high


def _fill_box(volume, minimum, maximum, value: int) -> None:
    clipped = _clip_box(minimum, maximum, volume.shape)
    if clipped is None:
        return
    low, high = clipped
    volume[low[0] : high[0] + 1, low[1] : high[1] + 1, low[2] : high[2] + 1] = value


def _frame_box(volume, minimum, maximum, value: int) -> None:
    clipped = _clip_box(minimum, maximum, volume.shape)
    if clipped is None:
        return
    low, high = clipped
    xs = np.arange(low[0], high[0] + 1)
    ys = np.arange(low[1], high[1] + 1)
    zs = np.arange(low[2], high[2] + 1)
    # Edge membership is decided against the ORIGINAL box faces, so a clipped
    # slice only keeps the parts of the true edges that lie inside the volume.
    on_x = np.isin(xs, (minimum[0], maximum[0]))[:, None, None]
    on_y = np.isin(ys, (minimum[1], maximum[1]))[None, :, None]
    on_z = np.isin(zs, (minimum[2], maximum[2]))[None, None, :]
    edge = (on_x.astype(np.int8) + on_y.astype(np.int8) + on_z.astype(np.int8)) >= 2
    region = volume[low[0] : high[0] + 1, low[1] : high[1] + 1, low[2] : high[2] + 1]
    region[edge] = value


def _cylinder(volume, op: Mapping[str, Any], value: int) -> None:
    center_x, center_z = op["center"]
    radius = op["radius"]
    clipped = _clip_box(
        (center_x - radius, op["y_min"], center_z - radius),
        (center_x + radius, op["y_max"], center_z + radius),
        volume.shape,
    )
    if clipped is None:
        return
    low, high = clipped
    xs = np.arange(low[0], high[0] + 1)
    zs = np.arange(low[2], high[2] + 1)
    distance_sq = (xs[:, None] - center_x) ** 2 + (zs[None, :] - center_z) ** 2
    disc = distance_sq <= radius * radius
    if op["hollow"]:
        inner = max(radius - 1, 0)
        disc &= distance_sq > inner * inner
    region = volume[low[0] : high[0] + 1, low[1] : high[1] + 1, low[2] : high[2] + 1]
    region[np.broadcast_to(disc[:, None, :], region.shape)] = value


def _line(volume, start, end, value: int) -> None:
    """3D Bresenham walk from start to end, endpoints inclusive."""
    x, y, z = (int(v) for v in start)
    x1, y1, z1 = (int(v) for v in end)
    dx, dy, dz = abs(x1 - x), abs(y1 - y), abs(z1 - z)
    sx = 1 if x1 >= x else -1
    sy = 1 if y1 >= y else -1
    sz = 1 if z1 >= z else -1
    shape = volume.shape

    def put(px: int, py: int, pz: int) -> None:
        if 0 <= px < shape[0] and 0 <= py < shape[1] and 0 <= pz < shape[2]:
            volume[px, py, pz] = value

    put(x, y, z)
    if dx >= dy and dx >= dz:
        err_y, err_z = 2 * dy - dx, 2 * dz - dx
        while x != x1:
            x += sx
            if err_y >= 0:
                y += sy
                err_y -= 2 * dx
            if err_z >= 0:
                z += sz
                err_z -= 2 * dx
            err_y += 2 * dy
            err_z += 2 * dz
            put(x, y, z)
    elif dy >= dx and dy >= dz:
        err_x, err_z = 2 * dx - dy, 2 * dz - dy
        while y != y1:
            y += sy
            if err_x >= 0:
                x += sx
                err_x -= 2 * dy
            if err_z >= 0:
                z += sz
                err_z -= 2 * dy
            err_x += 2 * dx
            err_z += 2 * dz
            put(x, y, z)
    else:
        err_x, err_y = 2 * dx - dz, 2 * dy - dz
        while z != z1:
            z += sz
            if err_x >= 0:
                x += sx
                err_x -= 2 * dz
            if err_y >= 0:
                y += sy
                err_y -= 2 * dz
            err_x += 2 * dx
            err_y += 2 * dy
            put(x, y, z)


def _roof_gable(volume, op: Mapping[str, Any], palette: _CellPalette) -> None:
    """Stepped gable shell, stair-stated slopes, a full-block ridge and closed gable ends."""
    minimum, maximum = op["min"], op["max"]
    slope_axis = 2 if op["axis"] == "x" else 0  # ridge along `axis`, slope on the other
    ridge_axis = 2 - slope_axis
    ceiling = min(maximum[1], volume.shape[1] - 1)
    stairs = palette.is_stairs(op["block"])

    # The near row climbs toward +slope_axis, the far row toward -slope_axis,
    # so each one points its stairs up its own slope.
    near_direction = "+x" if slope_axis == 0 else "+z"
    far_direction = "-x" if slope_axis == 0 else "-z"
    near_cell = palette.slope_cell(op["block"], _ASCENT_FACING[near_direction])
    far_cell = palette.slope_cell(op["block"], _ASCENT_FACING[far_direction])

    # What lies between the two slopes of the last layer is flat, and under a stairs roof it is
    # a full block of the roof's own material: the role the draft names as `ridge_block`, else
    # the role it declared for that material's full block, else that block read from the
    # stairs' own name. A stairs id of another namespace cannot be read that way: it takes the
    # gable's full block, and failing that the roof's stairs upside down (flat on top); never a
    # stairs id without states, which decodes as rows of north-facing steps.
    ridge_role = op.get("ridge_block")
    ridge_block = None
    if ridge_role is None and stairs:
        ridge_role = palette.full_block_role(op["block"])
        if ridge_role is None:
            ridge_block = full_block_of_stairs(palette.block(op["block"]))
        if ridge_role is None and ridge_block is None and not palette.is_stairs(op["gable_block"]):
            ridge_role = op["gable_block"]
    if ridge_role is None:
        ridge_role = op["block"]

    def ridge_cell(row: int) -> int:
        if ridge_block is not None:
            # Kept in the roof's role, so a later `scatter` on the roof still finds its ridge.
            return palette.cell(op["block"], ridge_block)
        if not palette.is_stairs(ridge_role):
            return palette.solid_cell(ridge_role)
        middle = (minimum[slope_axis] + maximum[slope_axis]) / 2
        direction = near_direction if row <= middle else far_direction
        return palette.flat_cell(ridge_role, _ASCENT_FACING[direction])

    # A gable end of a stairs role: upside-down stairs whose full side faces out of the building.
    outward = {
        minimum[ridge_axis]: _ASCENT_FACING[("-x" if ridge_axis == 0 else "-z")],
        maximum[ridge_axis]: _ASCENT_FACING[("+x" if ridge_axis == 0 else "+z")],
    }
    gable_cells = {plane: palette.flat_cell(op["gable_block"], facing) for plane, facing in outward.items()}

    def fill_row(y: int, row: int, cell: int) -> None:
        row_min = list(minimum)
        row_max = list(maximum)
        row_min[1] = row_max[1] = y
        row_min[slope_axis] = row_max[slope_axis] = row
        _fill_box(volume, tuple(row_min), tuple(row_max), cell)

    step = 0
    while True:
        y = minimum[1] + step
        near = minimum[slope_axis] + step
        far = maximum[slope_axis] - step
        if near > far or y > ceiling:
            return
        if op["close_gables"]:
            # Before the roof rows, so a slope block always wins over the wall.
            _gable_wall(volume, minimum, maximum, slope_axis, ridge_axis, y, near, far, gable_cells)
        if near == far:
            # One row left. Under full blocks it is the peak of the stepped roof; under stairs
            # it only exists where the box is a single row wide to begin with, because a stairs
            # roof closes one layer lower (below).
            fill_row(y, near, ridge_cell(near))
            return
        # A stairs roof ends on the layer whose slopes stand at most one row apart, or on the
        # last layer its box has: the two outer rows are still the slopes' stairs, and only the
        # rows between them are the ridge. A layer of full blocks from eave to eave reads as a
        # lid laid on the roof, and a single row of them on top of the last stairs as a beam
        # standing a block proud of the slope, so the lone top row of an odd span is left out
        # and its place taken by the ridge block between the stairs below it.
        last = y == ceiling or (stairs and far - near <= 2)
        if last and not stairs:
            # Full blocks have no slope to keep: the cap is the whole remaining span, as before.
            for row in range(near, far + 1):
                fill_row(y, row, ridge_cell(row))
            return
        fill_row(y, near, near_cell)
        fill_row(y, far, far_cell)
        if last:
            for row in range(near + 1, far):
                fill_row(y, row, ridge_cell(row))
            return
        step += 1


def _gable_wall(
    volume,
    minimum,
    maximum,
    slope_axis: int,
    ridge_axis: int,
    y: int,
    near: int,
    far: int,
    cells: Mapping[int, int],
) -> None:
    """Fill the two triangular gable ends at one roof level.

    At level ``y`` the roof occupies the slope positions ``near`` and ``far``,
    so the span between them is what an open gable would leave gaping. Filling
    it on the two outer planes of the ridge axis, level by level down to
    ``min_y``, closes the roof into a solid volume.
    """
    if far - near < 2:
        return
    for plane in {minimum[ridge_axis], maximum[ridge_axis]}:
        wall_min = [0, y, 0]
        wall_max = [0, y, 0]
        wall_min[slope_axis] = near + 1
        wall_max[slope_axis] = far - 1
        wall_min[ridge_axis] = wall_max[ridge_axis] = plane
        _fill_box(volume, tuple(wall_min), tuple(wall_max), cells[plane])


def _crenellation(volume, minimum, maximum, spacing: int, value: int) -> None:
    y = maximum[1]
    if not (0 <= y < volume.shape[1]):
        return
    for x in range(max(minimum[0], 0), min(maximum[0], volume.shape[0] - 1) + 1):
        for z in range(max(minimum[2], 0), min(maximum[2], volume.shape[2] - 1) + 1):
            on_outline = x in (minimum[0], maximum[0]) or z in (minimum[2], maximum[2])
            if on_outline and ((x - minimum[0]) + (z - minimum[2])) % spacing == 0:
                volume[x, y, z] = value


def _scatter(volume, op: Mapping[str, Any], palette: _CellPalette, rng: np.random.Generator) -> None:
    clipped = _clip_box(op["min"], op["max"], volume.shape)
    if clipped is None:
        return
    low, high = clipped
    region = volume[low[0] : high[0] + 1, low[1] : high[1] + 1, low[2] : high[2] + 1]
    # Matching on the role, not one cell: a role can hold several cells once an
    # op gave some of its voxels block states.
    on_cells: Sequence[int] = palette.cells_of(op["on"])
    matches = np.isin(region, on_cells) if len(on_cells) > 1 else region == on_cells[0]
    region[matches & (rng.random(region.shape) < op["density"])] = palette.cell(op["block"])


def _mirror(volume, axis: str, palette: _CellPalette) -> None:
    axis_index = 0 if axis == "x" else 2
    size = volume.shape[axis_index]
    half = size // 2
    if half == 0:
        return
    lower = [slice(None)] * 3
    upper = [slice(None)] * 3
    lower[axis_index] = slice(0, half)
    upper[axis_index] = slice(size - half, size)
    tracked = getattr(volume, "_written", None)
    previous_upper = None if tracked is None else tracked[tuple(upper)].copy()
    mirrored_writes = (
        None
        if tracked is None
        else np.flip(tracked[tuple(lower)], axis=axis_index).copy()
    )
    flipped = np.flip(volume[tuple(lower)], axis=axis_index)
    # Flipping the geometry alone would leave the copied half's stairs facing
    # the way the original climbed, so every cell also swaps its directional
    # states.
    volume[tuple(upper)] = palette.mirror_table(axis)[flipped]
    if tracked is not None:
        # "No op described this cell" is not the same as an air voxel. Mirror
        # only propagates explicit intent from the source half; an earlier
        # explicit target-half write remains intentional even if mirror clears
        # it back to air.
        tracked[tuple(upper)] = previous_upper | mirrored_writes


def _dome(volume, op: Mapping[str, Any], value: int) -> None:
    center_x, center_z = op["center"]
    y_base = op["y_base"]
    radius = op["radius"]
    clipped = _clip_box(
        (center_x - radius, y_base, center_z - radius),
        (center_x + radius, y_base + radius, center_z + radius),
        volume.shape,
    )
    if clipped is None:
        return
    low, high = clipped
    xs = np.arange(low[0], high[0] + 1)
    ys = np.arange(low[1], high[1] + 1)
    zs = np.arange(low[2], high[2] + 1)
    distance_sq = (
        (xs[:, None, None] - center_x) ** 2
        + (ys[None, :, None] - y_base) ** 2
        + (zs[None, None, :] - center_z) ** 2
    )
    shell = distance_sq <= radius * radius
    if op["hollow"]:
        inner = max(radius - 1, 0)
        shell &= distance_sq > inner * inner
    region = volume[low[0] : high[0] + 1, low[1] : high[1] + 1, low[2] : high[2] + 1]
    region[shell] = value


def _pyramid(volume, minimum, maximum, hollow: bool, value: int) -> None:
    level = 0
    while True:
        y = minimum[1] + level
        low_x, high_x = minimum[0] + level, maximum[0] - level
        low_z, high_z = minimum[2] + level, maximum[2] - level
        # y only grows, so leaving the volume at the top ends the op for good.
        if y > maximum[1] or low_x > high_x or low_z > high_z or y >= volume.shape[1]:
            return
        if hollow:
            _fill_box(volume, (low_x, y, low_z), (high_x, y, low_z), value)
            _fill_box(volume, (low_x, y, high_z), (high_x, y, high_z), value)
            _fill_box(volume, (low_x, y, low_z), (low_x, y, high_z), value)
            _fill_box(volume, (high_x, y, low_z), (high_x, y, high_z), value)
        else:
            _fill_box(volume, (low_x, y, low_z), (high_x, y, high_z), value)
        level += 1


def _arch(volume, op: Mapping[str, Any], value: int) -> None:
    minimum, maximum = op["min"], op["max"]
    width_axis = 2 if op["axis"] == "x" else 0  # extruded along `axis`
    clipped = _clip_box(minimum, maximum, volume.shape)
    if clipped is None:
        return
    low, high = clipped
    half_width = (maximum[width_axis] - minimum[width_axis]) / 2.0
    center = (minimum[width_axis] + maximum[width_axis]) / 2.0
    spring = max(minimum[1], maximum[1] - int(half_width))

    xs = np.arange(low[0], high[0] + 1)
    ys = np.arange(low[1], high[1] + 1)
    zs = np.arange(low[2], high[2] + 1)
    u_grid = xs[:, None, None] if width_axis == 0 else zs[None, None, :]
    y_grid = ys[None, :, None]
    mask = (y_grid <= spring) | (
        (u_grid - center) ** 2 + (y_grid - spring) ** 2 <= half_width * half_width + 1e-9
    )
    region = volume[low[0] : high[0] + 1, low[1] : high[1] + 1, low[2] : high[2] + 1]
    region[np.broadcast_to(mask, region.shape)] = value


def _terrace(volume, minimum, maximum, direction: str, value: int) -> None:
    run_axis = 0 if direction in ("+x", "-x") else 2
    other_axis = 2 - run_axis
    ascending = direction.startswith("+")
    run_low = max(minimum[run_axis], 0)
    run_high = min(maximum[run_axis], volume.shape[run_axis] - 1)
    for position in range(run_low, run_high + 1):
        step = (position - minimum[run_axis]) if ascending else (maximum[run_axis] - position)
        top = min(minimum[1] + step, maximum[1])
        slab_min = [0, minimum[1], 0]
        slab_max = [0, top, 0]
        slab_min[run_axis] = slab_max[run_axis] = position
        slab_min[other_axis] = minimum[other_axis]
        slab_max[other_axis] = maximum[other_axis]
        _fill_box(volume, tuple(slab_min), tuple(slab_max), value)


def _staircase(volume, op: Mapping[str, Any], palette: _CellPalette, *, carve: bool = True) -> None:
    """Draw the treads of a staircase and carve walkable air above them.

    ``carve=False`` draws the treads alone: the finishing pass clears over them by its own rule.

    Treads only -- one row per run coordinate, nothing underneath. A solid
    substructure would bury the stairs' own shape in a block of material; a
    draft that wants a solid flight puts a `terrace` or a `fill_box` under it.

    `min_y` and `max_y` are the two floor levels the flight connects, so its
    two ends are asymmetric on purpose: the first tread sits one block ABOVE
    `min_y`, standing on the lower floor, while the last one is drawn at
    `max_y` itself and is therefore flush with the upper floor. Starting the
    flight at `min_y` sank the bottom step into the floor slab it leaves --
    a draft names the floor it starts from far more reliably than the level
    of the first tread, and the two floor levels are what it actually knows.
    """
    minimum, maximum = op["min"], op["max"]
    direction = op["direction"]
    headroom = op["headroom"]
    run_axis = 0 if direction in ("+x", "-x") else 2
    other_axis = 2 - run_axis
    ascending = direction.startswith("+")

    air_cell = palette.cell(AIR_ROLE)
    # ct26: the stairs of the role's material, also where the role names the plain block.
    tread_cell = palette.tread_cell(op["block"], _ASCENT_FACING[direction])
    # Where the run outlasts the rise the remaining rows are a landing: flat
    # floor, so a full block rather than a stair.
    landing_cell = palette.landing_cell(op["block"], _ASCENT_FACING[direction])

    run_low = max(minimum[run_axis], 0)
    run_high = min(maximum[run_axis], volume.shape[run_axis] - 1)
    # The flight stands on the floor at `min_y`, so the first tread is the
    # block above it. Only the top stays clamped to `max_y`, where flush with
    # the upper floor is exactly right.
    first_tread_y = minimum[1] + 1
    for position in range(run_low, run_high + 1):
        step = (position - minimum[run_axis]) if ascending else (maximum[run_axis] - position)
        rising = first_tread_y + step <= maximum[1]
        y = min(first_tread_y + step, maximum[1])

        row_min = [0, y, 0]
        row_max = [0, y, 0]
        row_min[run_axis] = row_max[run_axis] = position
        row_min[other_axis] = minimum[other_axis]
        row_max[other_axis] = maximum[other_axis]
        _fill_box(volume, tuple(row_min), tuple(row_max), tread_cell if rising else landing_cell)

        if not carve:
            continue
        # Carve after placing the tread so this op can cut through a floor or
        # ceiling created by an earlier hollow/fill op. The top tread gets the
        # same clearance, even though it reaches `maximum[1]`.
        clear_min = list(row_min)
        clear_max = list(row_max)
        clear_min[1] = y + 1
        clear_max[1] = y + headroom
        _fill_box(volume, tuple(clear_min), tuple(clear_max), air_cell)


#: Free cells over a tread from which the flight goes on up: a player's head is 1.8 over its feet,
#: and stepping onto the next tread it is still over this one.
WALK_HEADROOM = 3
#: Free cells over the floor at a flight's foot and over its last row: room to stand.
STAND_HEADROOM = 2


def _staircase_rows(op: Mapping[str, Any], shape) -> tuple[int, int, list[tuple[int, int]]]:
    """A flight as its rows in walking order from the foot: ``(run axis, +1 or -1, [(position, y)])``."""
    minimum, maximum = op["min"], op["max"]
    direction = op["direction"]
    run_axis = 0 if direction in ("+x", "-x") else 2
    sign = 1 if direction.startswith("+") else -1
    run_low = max(minimum[run_axis], 0)
    run_high = min(maximum[run_axis], shape[run_axis] - 1)
    rows = []
    for position in range(run_low, run_high + 1):
        step = (position - minimum[run_axis]) if sign > 0 else (maximum[run_axis] - position)
        rows.append((step, position, min(minimum[1] + 1 + step, maximum[1])))
    rows.sort()
    return run_axis, sign, [(position, y) for _, position, y in rows]


def _finish_staircases(
    volume, ops, palette: "_CellPalette", ground_y: int | None = None
) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """Every staircase once more after the last op, with room to walk it: ``(faults, notes)``.

    ct18. The owner, 2026-12-01, of the buildings of three towns: flights that end
    "right at the bottom end of the stairs in a wall", and "often there is only a
    1 block high gap there to go up". A `staircase` op clears its headroom
    when it runs, and an op after it (a floor, a wall, a beam) fills it again;
    and nothing looked at its two ends. So when all ops are done each flight is
    drawn again: its treads, three free cells over every tread the flight goes
    on from, two over its last row, and its foot and its top opened where what
    stands in the way is one cell thick with free space behind it.

    ct25. That left the faults to the model's one repair, and of the castle
    town's 49 buildings 12 were built with a flight nobody can walk after it.
    What the stored buildings show (`docs/phases/ct25.md`): the storey is two
    cells high and the upper floor lies over the cell in front of the first
    tread (a player stepping up needs three there); the floor the flight
    reaches is two layers thick and the flight ends a tread short of its top.
    So :class:`_StairFinisher` mends what has a mend, in this order: the floor
    over the foot is opened; a flight a tread short is carried on; a top with
    no way on is opened to the side; a gap of one cell beyond the top is given
    a landing; a flight whose foot is against the wall begins a row later where
    it has a landing to spare, or is moved a cell where its top has the room.
    Only what none of these reaches is a fault, and the building's outer wall
    is never cut.
    """
    finisher = _StairFinisher(volume, palette, ground_y)
    faults: list[str] = []
    notes: list[str] = []
    for index, op in enumerate(ops):
        if op["type"] != "staircase":
            continue
        flight_faults, flight_notes = finisher.finish(index, op)
        faults += flight_faults
        notes += flight_notes
    return tuple(faults), tuple(notes)


#: How many treads a flight is carried on where the floor it reaches lies higher than it was told.
MAX_TREADS_ADDED = 2
#: The words of a staircase's fault that is the storey's, not the flight's (ct29): where the
#: draft is walked, `walkability.open_rooms` raises such a storey or names it with its box.
LOW_STOREY = "the storey the staircase reaches is one cell high"


class _StairFinisher:
    """One draft's flights, drawn again after the last op (see :func:`_finish_staircases`)."""

    def __init__(self, volume, palette: "_CellPalette", ground_y: int | None) -> None:
        self.volume = volume
        self.palette = palette
        self.ground_y = ground_y
        self.air = palette.cell(AIR_ROLE)
        self._class: dict[int, tuple[bool, bool, bool]] = {}

    # -- what a cell is ---------------------------------------------------

    def _walk(self, cell_id: int) -> tuple[bool, bool, bool]:
        found = self._class.get(cell_id)
        if found is None:
            found = self._class[cell_id] = walk_class(self.palette.entry(cell_id)[0])
        return found

    def inside(self, cell) -> bool:
        return all(0 <= value < self.volume.shape[axis] for axis, value in enumerate(cell))

    def blocked(self, cell) -> bool:
        """Something a body cannot be in. Outside the box nothing is known: not blocked, see `inside`."""
        return self.inside(cell) and not self._walk(int(self.volume[cell]))[0]

    def free(self, cell) -> bool:
        """Free for a body: above the box is the sky, beside and under it nothing is known."""
        if cell[1] >= self.volume.shape[1] and all(
            0 <= cell[axis] < self.volume.shape[axis] for axis in (0, 2)
        ):
            return True
        return self.inside(cell) and self._walk(int(self.volume[cell]))[0]

    def holds(self, cell) -> bool:
        """One can stand on this cell: a floor of the draft, or the ground the draft leaves as it is."""
        if not self.inside(cell):
            return cell[1] < 0
        if self._walk(int(self.volume[cell]))[1]:
            return True
        written = getattr(self.volume, "_written", None)
        return self.ground_y is not None and cell[1] <= self.ground_y and written is not None and not written[cell]

    def roofed(self, cell) -> bool:
        """Something stands over this cell: cutting it does not open the building to the sky."""
        x, y, z = cell
        return any(self.blocked((x, above, z)) for above in range(y + 1, self.volume.shape[1]))

    def cut(self, cell) -> None:
        self.volume[cell] = self.air

    def _snapshot(self):
        return np.array(np.asarray(self.volume), copy=True), self.volume._written.copy()

    def _restore(self, snapshot) -> None:
        np.asarray(self.volume)[...] = snapshot[0]
        self.volume._written[...] = snapshot[1]

    # -- one flight -------------------------------------------------------

    def finish(self, index: int, op: Mapping[str, Any]) -> tuple[list[str], list[str]]:
        faults, notes = self._finish(index, op)
        # ct26: what the treads are made of.
        role = op["block"]
        block = self.palette.block(role)
        full = self.palette.treads_are_full(role)
        if full is not None:
            faults.append(
                f"ops[{index}].block: {full} has no stairs, so this staircase's treads are full blocks one has to "
                "jump up: give the staircase a role whose block has stairs (the material itself where the game "
                "has its stairs, or a `*_stairs` id)"
            )
        elif role != AIR_ROLE and not block.endswith("_stairs") and stairs_of_block(block) is not None:
            notes.append(f"ops[{index}]: the treads of {block} are set as {stairs_of_block(block)}")
        return faults, notes

    def _finish(self, index: int, op: Mapping[str, Any]) -> tuple[list[str], list[str]]:
        before = self._snapshot()
        faults, notes = self._draw(index, op)
        if not any(kind == "foot" for kind, _ in faults):
            return [text for _, text in faults], notes
        # The foot is against a wall no partition explains. The flight begun a row later, or moved
        # a cell up its run, is tried on the draft as it was, and kept only when it then has no
        # fault at all.
        for variant, said in self._moved(index, op):
            self._restore(before)
            self._clear_first_row(op)
            moved_faults, moved_notes = self._draw(index, variant)
            if not moved_faults:
                return [], [said, *moved_notes]
        self._restore(before)
        faults, notes = self._draw(index, op)
        return [text for _, text in faults], notes

    def _moved(self, index: int, op: Mapping[str, Any]):
        run_axis, sign, rows = _staircase_rows(op, self.volume.shape)
        if not rows:
            return
        other_axis = 2 - run_axis
        first_position, first_y = rows[0]
        width = self._width(op, other_axis)
        # The row the flight would leave becomes the floor in front of it: there has to be one.
        if not all(self.holds(self._at(run_axis, first_position, first_y - 1, across)) for across in width):
            return
        low, high = list(op["min"]), list(op["max"])
        rise = op["max"][1] - op["min"][1]
        if len(rows) > rise:
            later_low, later_high = list(low), list(high)
            if sign > 0:
                later_low[run_axis] += 1
            else:
                later_high[run_axis] -= 1
            yield (
                {**op, "min": tuple(later_low), "max": tuple(later_high)},
                f"ops[{index}]: the staircase begins a row later, its foot was against a wall",
            )
        low[run_axis] += sign
        high[run_axis] += sign
        if 0 <= low[run_axis] and high[run_axis] < self.volume.shape[run_axis]:
            yield (
                {**op, "min": tuple(low), "max": tuple(high)},
                f"ops[{index}]: the staircase is moved a cell up its run, its foot was against a wall",
            )

    def _clear_first_row(self, op: Mapping[str, Any]) -> None:
        run_axis, _, rows = _staircase_rows(op, self.volume.shape)
        position, y = rows[0]
        for across in self._width(op, 2 - run_axis):
            self.cut(self._at(run_axis, position, y, across))

    def _width(self, op: Mapping[str, Any], other_axis: int) -> range:
        return range(max(op["min"][other_axis], 0), min(op["max"][other_axis], self.volume.shape[other_axis] - 1) + 1)

    @staticmethod
    def _at(run_axis: int, position: int, y: int, across: int):
        cell = [0, y, 0]
        cell[run_axis], cell[2 - run_axis] = position, across
        return tuple(cell)

    def _floor_the_landing(self, index, op, rows, width, run_axis, sign) -> str | None:
        """The rows beyond a flight's top tread are the floor it arrives at (ct28); the note, if any changed.

        The owner, 2026-12-01: "also with stairs, at the top, sometimes the next block behind the
        last stair, which is of course just the normal floor of the next storey, is 2 more stair
        steps instead of solid floor". Where the run is longer than the rise the op's last
        rows are a landing in the upper floor's plane, and ct18's second drawing laid them again
        over the floor an op after the staircase had put there: stairs without a facing (8 of the
        castle town's 14 flights), since ct26 the full block of the stairs' own wood. They are the
        storey's floor: the block most of the floor's cells round the landing have, beside it and
        beyond it at its level. With no floor round it the landing keeps the material's block.
        """
        top_y = rows[-1][1]
        landing = [position for row, (position, y) in enumerate(rows) if row > 0 and y == top_y and rows[row - 1][1] == top_y]
        if not landing:
            return None
        around = [self._at(run_axis, position, top_y, across) for position in landing for across in (width[0] - 1, width[-1] + 1)]
        around += [self._at(run_axis, landing[-1] + sign, top_y, across) for across in width]
        floors: dict[int, int] = {}
        for cell in around:
            if not self.inside(cell):
                continue
            cell_id = int(self.volume[cell])
            block, states = self.palette.entry(cell_id)
            # A floor is walked on: a full block with a free cell over it. A wall's foot is none.
            if is_full_block(block, states) and self.free((cell[0], cell[1] + 1, cell[2])):
                floors[cell_id] = floors.get(cell_id, 0) + 1
        if not floors:
            return None
        floor = max(sorted(floors), key=lambda cell_id: floors[cell_id])
        cells = [self._at(run_axis, position, top_y, across) for position in landing for across in width]
        if all(int(self.volume[cell]) == floor for cell in cells):
            return None
        for cell in cells:
            self.volume[cell] = floor
        return (
            f"ops[{index}]: the staircase's landing at {list(cells[0])} is laid in the floor's block, "
            f"{self.palette.entry(floor)[0]}"
        )

    def _carry_on(self, index, op, rows, width, run_axis, sign, clear_over, open_end) -> str | None:
        """Up to :data:`MAX_TREADS_ADDED` treads more on the flight's line; the note, or ``None`` and nothing changed.

        What a new tread and its headroom take away has the building over it (never the roof's
        skin), and beyond the last one there are two free cells over something to stand on.
        Anything less and the draft is put back as it was: a flight against the outer wall ends in
        the open air with nothing under it, and stays the fault it is.
        """
        snapshot = self._snapshot()
        kept = len(rows)
        tread = self.palette.tread_cell(op["block"], _ASCENT_FACING[op["direction"]])

        def at(position: int, y: int, across: int):
            return self._at(run_axis, position, y, across)

        for _ in range(MAX_TREADS_ADDED):
            last_position, last_y = rows[-1]
            position, y = last_position + sign, last_y + 1
            cells = [at(position, y, across) for across in width]
            if not all(self.inside(cell) for cell in cells) or any(
                self.blocked(cell) and not self.roofed(cell) for cell in cells
            ):
                break
            for cell in cells:
                self.volume[cell] = tread
            rows.append((position, y))
            if clear_over(rows[-2:]):
                break
            beyond = position + sign
            if open_end(beyond, y, beyond + sign) and any(self.holds(at(beyond, y, across)) for across in width):
                first = at(rows[kept][0], rows[kept][1], width[0])
                return (
                    f"ops[{index}]: the staircase is carried on by {len(rows) - kept} tread(s) from {list(first)}, "
                    "the floor to stand on lies higher than its top"
                )
        del rows[kept:]
        self._restore(snapshot)
        return None

    def _draw(self, index: int, op: Mapping[str, Any]) -> tuple[list[tuple[str, str]], list[str]]:
        """The flight drawn and opened as far as it can be: ``([(which end, fault)], notes)``."""
        volume = self.volume
        # The treads alone. The op cleared its own `headroom` when it ran; cleared again now it
        # would go through whatever was built over the flight since, the roof with it.
        _staircase(volume, op, self.palette, carve=False)
        run_axis, sign, rows = _staircase_rows(op, volume.shape)
        if not rows:
            return [], []
        width = self._width(op, 2 - run_axis)
        reached_y = op["max"][1]
        faults: list[tuple[str, str]] = []
        notes: list[str] = []
        floored = self._floor_the_landing(index, op, rows, width, run_axis, sign)
        if floored is not None:
            notes.append(floored)

        def at(position: int, y: int, across: int):
            return self._at(run_axis, position, y, across)

        def may_cut(cell) -> bool:
            """Up to the floor the flight reaches it is the stairwell; above, only under a roof."""
            return cell[1] <= reached_y or self.roofed(cell)

        def clear_over(rows: list[tuple[int, int]]) -> list[tuple[int, int, int]]:
            """Room over the treads: three where the flight goes on up, two over its last row.
            Returns the cells that stay in the way: the roof's skin, which is not cut."""
            kept: list[tuple[int, int, int]] = []
            for row, (position, y) in enumerate(rows):
                goes_on = row + 1 < len(rows) and rows[row + 1][1] > y
                for above in range(1, (WALK_HEADROOM if goes_on else STAND_HEADROOM) + 1):
                    for across in width:
                        cell = at(position, y + above, across)
                        if not self.blocked(cell):
                            continue
                        if may_cut(cell):
                            self.cut(cell)
                        else:
                            kept.append(cell)
            return kept

        low = clear_over(rows)
        if low:
            faults.append(
                (
                    "headroom",
                    f"ops[{index}]: the roof is too low over the staircase at {list(low[0])}: "
                    "three free cells are needed over every tread; run the flight under the roof's high side or end it lower",
                )
            )

        def open_end(position: int, floor_y: int, back: int, indoors: bool = False) -> bool:
            """Two free cells over ``floor_y`` at ``position``; what is in the way is cut where it is a
            partition: one cell thick, with free space at ``back`` behind it and a floor there to
            stand on (``indoors``: and the building over it). False: against a wall, or outside the box.

            The floor behind is what tells a partition from the building's own wall when the
            building does not fill its box: behind the outer wall of an upper storey there is air
            and nothing under it. At the foot the ground outside is a floor too, so there the
            space behind must also have the building over it.
            """
            cells = [(y, across) for y in (floor_y + 1, floor_y + 2) for across in width]
            if not all(self.inside(at(position, y, across)) for y, across in cells):
                return False
            in_the_way = [(y, across) for y, across in cells if self.blocked(at(position, y, across))]
            if not in_the_way:
                return True
            if any(not self.inside(at(back, y, across)) or self.blocked(at(back, y, across)) for y, across in in_the_way):
                return False
            if not any(self.holds(at(back, floor_y, across)) for across in width):
                return False
            if indoors and not all(self.roofed(at(back, floor_y + 2, across)) for across in width):
                return False
            for y, across in in_the_way:
                self.cut(at(position, y, across))
            return True

        # The foot: two free cells to stand in, and a third, because the head is still over this
        # cell while the feet come up onto the first tread.
        first_position, first_y = rows[0]
        foot = first_position - sign
        if not open_end(foot, first_y - 1, foot - sign, indoors=True):
            faults.append(
                (
                    "foot",
                    f"ops[{index}]: the staircase's foot is against a wall or the edge of the box at "
                    f"{list(at(foot, first_y, width[0]))}: leave a free cell of floor in front of its first tread "
                    "(move the flight a cell, shorten it, or turn it)",
                )
            )
        else:
            in_the_way = [cell for cell in (at(foot, first_y + 2, across) for across in width) if self.blocked(cell)]
            if all(may_cut(cell) for cell in in_the_way):
                for cell in in_the_way:
                    self.cut(cell)
                if in_the_way:
                    notes.append(
                        f"ops[{index}]: the floor over the staircase's foot is opened at {list(in_the_way[0])}, "
                        "three free cells to step up from"
                    )
            else:
                faults.append(
                    (
                        "headroom",
                        f"ops[{index}]: the roof is too low over the staircase's foot at {list(in_the_way[0])}: "
                        "begin the flight where the room is three cells high",
                    )
                )

        fault, note = self._open_top(index, op, rows, width, run_axis, sign, clear_over, open_end)
        if fault is not None:
            faults.append(("top", fault))
        if note is not None:
            notes.append(note)
        return faults, notes

    def _open_top(self, index, op, rows, width, run_axis, sign, clear_over, open_end) -> tuple[str | None, str | None]:
        """The top: two free cells beyond the last row and something to stand on there. ``(fault, note)``."""

        def at(position: int, y: int, across: int):
            return self._at(run_axis, position, y, across)

        last_position, last_y = rows[-1]
        beyond = last_position + sign

        def stands_beside(position: int, across: int) -> bool:
            return (
                self.inside(at(position, last_y + 1, across))
                and self.free(at(position, last_y + 1, across))
                and self.free(at(position, last_y + 2, across))
                and self.holds(at(position, last_y, across))
            )

        # Off to the side from any row at the top's level: the top tread, and a landing's rows.
        beside = any(
            stands_beside(position, across)
            for position, y in rows
            if y == last_y
            for across in (width[0] - 1, width[-1] + 1)
        )
        if open_end(beyond, last_y, beyond + sign):
            if beside or any(self.holds(at(beyond, last_y, across)) for across in width):
                return None, None
            # Free ahead and nothing under it. A gap of one cell to the floor is given a landing.
            if all(self.inside(at(beyond + sign, last_y, across)) for across in width) and any(
                self.holds(at(beyond + sign, last_y, across)) for across in width
            ):
                landing = self.palette.landing_cell(op["block"], _ASCENT_FACING[op["direction"]])
                for across in width:
                    self.volume[at(beyond, last_y, across)] = landing
                return None, (
                    f"ops[{index}]: a landing is laid beyond the staircase's top at {list(at(beyond, last_y, width[0]))}, "
                    "it ended a cell short of the floor"
                )
            return (
                f"ops[{index}]: the staircase's top ends over a hole at {list(at(beyond, last_y, width[0]))}: "
                "end the flight at the edge of the floor it reaches",
                None,
            )
        if beside:
            return None, None
        # Blocked ahead, and no way off to the side. The floor to stand on lies higher than the
        # flight was told (a floor two layers thick, a low space under the real one): it is
        # carried on, tread by tread, and kept only when it then ends where one can stand.
        carried = self._carry_on(index, op, rows, width, run_axis, sign, clear_over, open_end)
        if carried is not None:
            return None, carried
        # A partition beside the last row, with a floor to stand on behind it: opened.
        for side, further in ((width[0] - 1, width[0] - 2), (width[-1] + 1, width[-1] + 2)):
            wall = [at(last_position, last_y + up, side) for up in (1, 2)]
            behind = [at(last_position, last_y + up, further) for up in (1, 2)]
            if (
                all(self.inside(cell) for cell in wall + behind)
                and all(self.free(cell) for cell in behind)
                and self.holds(at(last_position, last_y, further))
                and self.blocked(at(last_position, last_y, side))
            ):
                for cell in wall:
                    if self.blocked(cell):
                        self.cut(cell)
                return None, (
                    f"ops[{index}]: the wall beside the staircase's top is opened at {list(wall[0])}, it had no way on"
                )
        if all(
            self.free(at(beyond, last_y + 1, across)) and self.blocked(at(beyond, last_y + 2, across)) for across in width
        ) and any(self.holds(at(beyond, last_y, across)) for across in width):
            # ct29: not a wall. A floor and one free cell over it: the storey itself is too low.
            return (
                f"ops[{index}]: {LOW_STOREY} at {list(at(beyond, last_y + 2, width[0]))}: "
                "a room needs two free cells over its floor; raise its ceiling by a cell",
                None,
            )
        return (
            f"ops[{index}]: the staircase's top is against a wall or the edge of the box at "
            f"{list(at(beyond, last_y + 1, width[0]))}: leave a free cell beyond its last tread or beside its landing",
            None,
        )


def _mound(volume, op: Mapping[str, Any], value: int) -> None:
    center_x, center_z = op["center"]
    y_base = op["y_base"]
    radius = op["radius"]
    height = op["height"]
    clipped = _clip_box(
        (center_x - radius, y_base, center_z - radius),
        (center_x + radius, y_base + height - 1, center_z + radius),
        volume.shape,
    )
    if clipped is None:
        return
    low, high = clipped
    xs = np.arange(low[0], high[0] + 1)
    ys = np.arange(low[1], high[1] + 1)
    zs = np.arange(low[2], high[2] + 1)
    distance_sq = (xs[:, None] - center_x) ** 2 + (zs[None, :] - center_z) ** 2
    radius_sq = max(radius * radius, 1)
    column_height = np.floor(height * (1.0 - distance_sq / radius_sq) + 0.5).astype(np.int64)
    column_height[distance_sq > radius * radius] = 0
    mask = ys[None, :, None] < y_base + column_height[:, None, :]
    region = volume[low[0] : high[0] + 1, low[1] : high[1] + 1, low[2] : high[2] + 1]
    region[mask] = value


def _disc(volume, center_x: int, center_z: int, y: int, radius: int, value: int) -> None:
    """Filled horizontal disc on a single y layer."""
    if radius < 0 or not (0 <= y < volume.shape[1]):
        return
    clipped = _clip_box(
        (center_x - radius, y, center_z - radius),
        (center_x + radius, y, center_z + radius),
        volume.shape,
    )
    if clipped is None:
        return
    low, high = clipped
    xs = np.arange(low[0], high[0] + 1)
    zs = np.arange(low[2], high[2] + 1)
    mask = (xs[:, None] - center_x) ** 2 + (zs[None, :] - center_z) ** 2 <= radius * radius
    region = volume[low[0] : high[0] + 1, y, low[2] : high[2] + 1]
    region[mask] = value


def _sphere(volume, center, radius: int, value: int, y_floor: int) -> None:
    """Solid sphere, never reaching below ``y_floor`` (keeps crowns above ground)."""
    center_x, center_y, center_z = center
    clipped = _clip_box(
        (center_x - radius, max(center_y - radius, y_floor), center_z - radius),
        (center_x + radius, center_y + radius, center_z + radius),
        volume.shape,
    )
    if clipped is None:
        return
    low, high = clipped
    xs = np.arange(low[0], high[0] + 1)
    ys = np.arange(low[1], high[1] + 1)
    zs = np.arange(low[2], high[2] + 1)
    distance_sq = (
        (xs[:, None, None] - center_x) ** 2
        + (ys[None, :, None] - center_y) ** 2
        + (zs[None, None, :] - center_z) ** 2
    )
    region = volume[low[0] : high[0] + 1, low[1] : high[1] + 1, low[2] : high[2] + 1]
    region[distance_sq <= radius * radius] = value


def _tree(volume, op: Mapping[str, Any], trunk_value: int, leaves_value: int) -> None:
    x, z = op["position"]
    y_base = op["y_base"]
    y_top = y_base + op["height"] - 1
    radius = op["crown_radius"]
    shape = op["shape"]

    if shape == "round":
        crown_center = y_top - radius
        _sphere(volume, (x, crown_center, z), radius, leaves_value, y_floor=y_base)
        trunk_top = crown_center
    elif shape == "conical":
        crown_bottom = y_base + max(1, op["height"] // 4)
        span = max(1, y_top - crown_bottom)
        for y in range(crown_bottom, y_top + 1):
            _disc(volume, x, z, y, int(radius * (y_top - y) / span + 0.5), leaves_value)
        trunk_top = y_top - 1
    else:  # canopy
        crown_bottom = y_top - max(1, op["height"] // 5) + 1
        for y in range(crown_bottom, y_top + 1):
            _disc(volume, x, z, y, radius, leaves_value)
        trunk_top = crown_bottom

    # Trunk last: the spine stays visible where it runs through the crown.
    _fill_box(volume, (x, y_base, z), (x, min(trunk_top, y_top), z), trunk_value)


def _place(volume, op: Mapping[str, Any], palette: _CellPalette) -> None:
    """Write the listed voxels, in order, with whatever states they name.

    No stairs substitution: ``place`` is the explicit op, so a draft that
    wants a stair names a stairs role. Positions outside the box are skipped
    like any other clipped coordinate.
    """
    shape = volume.shape
    for cell in op["cells"]:
        x, y, z = cell["pos"]
        if 0 <= x < shape[0] and 0 <= y < shape[1] and 0 <= z < shape[2]:
            volume[x, y, z] = palette.cell(cell["block"], states=cell["states"])


def _attach(volume, op: Mapping[str, Any], palette: _CellPalette) -> None:
    """Fill empty voxels that touch the named surface, ``spacing`` apart.

    Which of them: ``pattern`` "diagonal", every ``spacing``-th by the sum of its coordinates
    (the default on a wall and a floor), or "grid", evenly both ways (the default under a
    ceiling, :func:`spread_on_grid`).

    Reads the volume as the previous ops left it, so it decorates whatever has
    been built -- which is also why it belongs after the shells and floors.

    States stay open here even though the surface direction is known: the
    resolver derives ``facing`` from the neighbourhood for every wall-mounted
    block anyway, and a second implementation of that rule is one that can
    disagree with the first.

    The one exception is a block whose support *direction* is a state rather
    than its identity. A lantern on a ceiling is ``hanging=true``; without
    writing it, the block is a standing lantern with nothing under it and the
    legality pass deletes every one of them. The neighbourhood cannot recover
    this the way it recovers ``facing``, because both variants sit in exactly
    the same place -- only the op knows which surface was asked for.
    """
    clipped = _clip_box(op["min"], op["max"], volume.shape)
    if clipped is None:
        return
    low, high = clipped
    solid = palette.solid_table()[volume]

    if op["surface"] == "floor":
        touching = neighbour(solid, 1, -1, False)  # something solid below
    elif op["surface"] == "ceiling":
        touching = neighbour(solid, 1, 1, False)  # something solid above
    else:
        touching = np.zeros(volume.shape, dtype=bool)
        for direction in HORIZONTAL_DIRECTIONS:
            axis, delta = DIRECTION_OFFSETS[direction]
            touching |= neighbour(solid, axis, delta, False)

    minimum = op["min"]
    spacing = op["spacing"]
    # The pattern is anchored on the ORIGINAL box corner, so clipping shifts
    # nothing -- the same rule `_frame_box` follows for edge membership.
    offsets = (
        (np.arange(volume.shape[0]) - minimum[0])[:, None, None]
        + (np.arange(volume.shape[1]) - minimum[1])[None, :, None]
        + (np.arange(volume.shape[2]) - minimum[2])[None, None, :]
    )

    selected = np.zeros(volume.shape, dtype=bool)
    selected[low[0] : high[0] + 1, low[1] : high[1] + 1, low[2] : high[2] + 1] = True
    selected &= (volume == palette.cell(AIR_ROLE)) & touching
    if op["pattern"] == PATTERN_GRID and op["surface"] != "wall":
        # ct38: under each ceiling (over each floor) of its own, layer by layer.
        for y in range(low[1], high[1] + 1):
            selected[:, y, :] = spread_on_grid(selected[:, y, :], spacing)
    elif op["pattern"] == PATTERN_GRID:
        along = (np.arange(volume.shape[0]) - minimum[0])[:, None, None] + (np.arange(volume.shape[2]) - minimum[2])[None, None, :]
        up = (np.arange(volume.shape[1]) - minimum[1])[None, :, None]
        selected &= (along % spacing == 0) & (up % spacing == 0)
    else:
        selected &= offsets % spacing == 0
    volume[selected] = palette.cell(
        op["block"], states=_surface_states(palette.block(op["block"]), op["surface"])
    )


#: `attach` patterns. "diagonal" is the op's first rule: every `spacing`-th candidate by the sum of
#: its coordinates, which on a wall at one height is a row along the wall and on a ceiling is
#: lines across the room. "grid" is the ceiling's default since ct38.
PATTERN_GRID = "grid"
PATTERN_DIAGONAL = "diagonal"
#: A ceiling smaller than this is a nook between beams and gets no lamp of its own.
MIN_CEILING_CELLS = 4


def spread_on_grid(candidates: np.ndarray, spacing: int) -> np.ndarray:
    """Of one layer's candidate cells (``(X, Z)`` of bool), an even grid under each ceiling.

    ct38. The owner, 2026-12-01: "also, lanterns on ceilings often hang in diagonal lines, which
    looks strange; they should rather be spread evenly over the area". `attach` filled
    every `spacing`-th candidate by ``(x + y + z) % spacing``: under a ceiling, where y is one
    value, that is every cell of the lines ``x + z = c``, lantern beside lantern diagonally
    across the room (23 of the castle town's 53 buildings, 170 of its 325 hanging lanterns).

    So each connected piece of candidates, which is one room's ceiling, gets its own grid:
    ``spacing`` apart both ways and centred in the piece's own box, so the margin to the walls is
    the same on both sides. A piece the grid misses altogether (a room narrower than the spacing
    with a beam where the point falls) gets the one cell nearest its middle, so that no room
    stays dark; a piece under :data:`MIN_CEILING_CELLS` gets none.
    """
    chosen = np.zeros_like(candidates)
    seen = np.zeros_like(candidates)
    size_x, size_z = candidates.shape
    for start in zip(*np.nonzero(candidates), strict=True):
        if seen[start]:
            continue
        seen[start] = True
        piece, queue = [start], [start]
        while queue:
            x, z = queue.pop()
            for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                other = (x + dx, z + dz)
                if 0 <= other[0] < size_x and 0 <= other[1] < size_z and candidates[other] and not seen[other]:
                    seen[other] = True
                    piece.append(other)
                    queue.append(other)
        if len(piece) < MIN_CEILING_CELLS:
            continue
        x0, x1 = min(x for x, _ in piece), max(x for x, _ in piece)
        z0, z1 = min(z for _, z in piece), max(z for _, z in piece)
        off_x, off_z = ((x1 - x0) % spacing) // 2, ((z1 - z0) % spacing) // 2
        on_grid = [(x, z) for x, z in piece if (x - x0) % spacing == off_x and (z - z0) % spacing == off_z]
        if not on_grid:
            middle = ((x0 + x1) / 2, (z0 + z1) / 2)
            on_grid = [min(piece, key=lambda cell: ((cell[0] - middle[0]) ** 2 + (cell[1] - middle[1]) ** 2, cell))]
        for cell in on_grid:
            chosen[cell] = True
    return chosen


#: The support rule an `attach` surface implies, so the op and the rules speak
#: the same language in both directions.
_RULE_FOR_SURFACE = {
    "floor": RULE_GROUND_SOLID,
    "wall": RULE_WALL_FACING,
    "ceiling": RULE_CEILING,
}


def _surface_states(block: str, surface: str) -> tuple[str, ...]:
    """The state that makes ``block`` legal on ``surface``, if it needs one."""
    dependent = STATE_DEPENDENT_SUPPORT.get(block)
    if dependent is None:
        return ()
    key, mapping = dependent
    wanted = _RULE_FOR_SURFACE.get(surface)
    for value, rule in mapping.items():
        if rule == wanted:
            return (f"{key}={value}",)
    return ()


def _path(volume, op: Mapping[str, Any], value: int) -> None:
    y = op["y"]
    if not (0 <= y < volume.shape[1]):
        return
    width = op["width"]
    low_offset = -((width - 1) // 2)
    high_offset = width // 2
    shape = volume.shape

    def stamp(px: int, pz: int) -> None:
        for offset_x in range(low_offset, high_offset + 1):
            for offset_z in range(low_offset, high_offset + 1):
                x, z = px + offset_x, pz + offset_z
                if 0 <= x < shape[0] and 0 <= z < shape[2]:
                    volume[x, y, z] = value

    x, z = op["from"]
    x1, z1 = op["to"]
    dx, dz = abs(x1 - x), abs(z1 - z)
    sx = 1 if x1 >= x else -1
    sz = 1 if z1 >= z else -1
    error = dx - dz
    stamp(x, z)
    while x != x1 or z != z1:
        doubled = 2 * error
        if doubled > -dz:
            error -= dz
            x += sx
        if doubled < dx:
            error += dx
            z += sz
        stamp(x, z)
