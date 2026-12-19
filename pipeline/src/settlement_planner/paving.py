"""Writing a road into a captured piece of the world.

:mod:`settlement_planner.roads` decides where a path runs, using the heightmap.
This module turns that decision into blocks, using the *world* -- and the
difference matters. A survey is taken once and a settlement takes hours to
build; by the time a road is paved, twenty buildings have changed the ground it
was routed over. Routing can afford a stale heightmap because it only has to
pick a line. Deciding which block a road surface replaces cannot.

So the road is painted onto a decoded ``POST /world/capture``, and the result
goes back through ``POST /world/apply``. That is not a detour around the mod's
API: an apply replaces its whole box, and air in a schematic *deletes*, so a
road box that was mostly air would erase the ground around the road. Painting
onto what is already there is the only shape of this that does not.

Nothing here is a choice. The style says gravel and lanterns every eleven
blocks; this module says which column, which height, which side.
"""
from __future__ import annotations

import math
from collections import Counter
from dataclasses import dataclass, replace

import numpy as np

from building_inference.schematic import read_sponge_schematic, write_sponge_schematic
from settlement_planner.program import AUTO, RoadStyle
from settlement_planner.roads import (
    HEADROOM,
    MAX_CUT,
    MAX_FILL,
    road_column_grade,
    road_tread_offsets,
)
from settlement_planner.terraform import HELPER_BLOCKS, is_natural_terrain, left_behind

AIR = "minecraft:air"

#: Profile shape for a column of boardwalk. A crossing too short to be worth a
#: generated bridge stays in the road profile carrying this, and the paver lays
#: the deck instead of looking for ground that is not there.
DECK = "deck"

#: Decompression bound for a capture, matching the planner's own setting so a
#: caller that does not care gets the same ceiling everything else uses.
DEFAULT_MAX_SCHEMATIC_BYTES = 64 * 1_024 * 1_024

#: Ground no matter what any other rule says. The ``_block`` suffix is the
#: load-bearing half: ``grass_block`` is the ground itself while ``short_grass``
#: grows on it, and a rule that matched the word "grass" would send every road
#: one layer *into* the field it crosses. The same one sentence keeps
#: ``coral_block``, ``mushroom_block``, ``snow_block`` and ``bone_block`` solid.
_ALWAYS_GROUND = frozenset(
    {
        "minecraft:dirt_path",
        "minecraft:grass_path",
        "minecraft:mushroom_stem",
        "minecraft:podzol",
        "minecraft:mycelium",
        "minecraft:rooted_dirt",
        "minecraft:moss_block",
        "minecraft:farmland",
    }
)

#: Blocks a road scans through on its way down to the ground, and clears out of
#: its headroom. Ground is simply the first thing that is not one of these.
_CLEARABLE_EXACT = frozenset(
    {
        "minecraft:air",
        "minecraft:cave_air",
        "minecraft:void_air",
        "minecraft:water",
        "minecraft:lava",
        "minecraft:snow",
        "minecraft:powder_snow",
        "minecraft:vine",
        "minecraft:sugar_cane",
        "minecraft:bamboo",
        "minecraft:bamboo_sapling",
        "minecraft:cactus",
        "minecraft:dead_bush",
        "minecraft:lily_pad",
        "minecraft:cobweb",
        "minecraft:nether_wart",
        "minecraft:sea_pickle",
        "minecraft:flower_pot",
        "minecraft:torch",
        # Plants with no word below in their name, and those 1.21 added
        # (terraform.py has had them since the agent repository's w5b). The
        # town's run of 2026-12-01: "road column (398, -1010) would replace
        # protected block minecraft:bush", and a district's lane failed.
        "minecraft:bush",
        "minecraft:firefly_bush",
        "minecraft:leaf_litter",
        "minecraft:wildflowers",
        "minecraft:torchflower",
        "minecraft:sunflower",
        "minecraft:wither_rose",
        "minecraft:open_eyeblossom",
        "minecraft:closed_eyeblossom",
        "minecraft:pale_moss_carpet",
        "minecraft:pale_hanging_moss",
    }
)

#: Trees are in here on purpose: a road through a forest goes to the forest
#: floor, which is what a road does to a tree.
_CLEARABLE_SUFFIXES = ("_log", "_wood", "_stem", "_leaves", "_sapling", "_tulip")

_CLEARABLE_WORDS = (
    "grass",
    "fern",
    "flower",
    "orchid",
    "poppy",
    "dandelion",
    "allium",
    "bluet",
    "daisy",
    "cornflower",
    "lilac",
    "peony",
    "rose_bush",
    "lily_of_the_valley",
    "mushroom",
    "kelp",
    "coral",
    "sprouts",
    "roots",
    "dripleaf",
    "lichen",
    "petals",
    "azalea",
    "moss_carpet",
    "berry_bush",
    "wheat",
    "carrots",
    "potatoes",
    "beetroots",
    "pitcher",
    "spore_blossom",
)

_FLUIDS = frozenset({"minecraft:water", "minecraft:lava"})

#: Blocks that fall when the block under them goes away. A road may rest on
#: these all it likes -- they are sitting on ground -- but it may not build a
#: bed out of them over a hollow, which is the one place a road ever stands on
#: nothing.
_GRAVITY_EXACT = frozenset(
    {
        "minecraft:sand",
        "minecraft:red_sand",
        "minecraft:suspicious_sand",
        "minecraft:gravel",
        "minecraft:suspicious_gravel",
        "minecraft:anvil",
        "minecraft:dragon_egg",
    }
)
_GRAVITY_SUFFIXES = ("_concrete_powder",)

@dataclass(frozen=True)
class _Family:
    """One coherent set of road materials: what it is paved, edged and stepped in."""

    surface: str
    slab: str
    stairs: str
    edge: str


#: A boardwalk. Sand will not hold a path and neither will mud, and planks
#: over both is what a person builds there.
_WOOD = _Family(
    "minecraft:oak_planks",
    "minecraft:oak_slab",
    "minecraft:oak_stairs",
    "minecraft:stripped_oak_log",
)
#: The stock road, and the fallback for ground nothing else claims.
_GRAVEL = _Family(
    "minecraft:gravel",
    "minecraft:cobblestone_slab",
    "minecraft:cobblestone_stairs",
    "minecraft:cobblestone",
)
#: Cut into rock, so it is made of the rock.
_STONE = _Family(
    "minecraft:stone_bricks",
    "minecraft:stone_brick_slab",
    "minecraft:stone_brick_stairs",
    "minecraft:cobblestone",
)

#: Ground block -> the family a road over it is made of.
#:
#: Deliberately short and by name. The survey has no biomes and no block ids,
#: so this is read off the ground the capture actually holds, which is the
#: same thing a person does when they decide a desert wants a boardwalk and a
#: forest wants gravel. Anything not listed falls back to gravel: a road that
#: looks ordinary is a much smaller mistake than one made of a guess.
_GROUND_FAMILY: dict[str, _Family] = {
    **{
        name: _WOOD
        for name in (
            "minecraft:sand",
            "minecraft:red_sand",
            "minecraft:suspicious_sand",
            "minecraft:sandstone",
            "minecraft:red_sandstone",
            "minecraft:smooth_sandstone",
            "minecraft:mud",
            "minecraft:packed_mud",
            "minecraft:clay",
            "minecraft:muddy_mangrove_roots",
        )
    },
    **{
        name: _STONE
        for name in (
            "minecraft:stone",
            "minecraft:cobblestone",
            "minecraft:mossy_cobblestone",
            "minecraft:andesite",
            "minecraft:granite",
            "minecraft:diorite",
            "minecraft:deepslate",
            "minecraft:tuff",
            "minecraft:calcite",
            "minecraft:basalt",
            "minecraft:blackstone",
            "minecraft:dripstone_block",
            "minecraft:snow_block",
            "minecraft:ice",
            "minecraft:packed_ice",
            "minecraft:blue_ice",
        )
    },
}

#: Last resort for a carried bed when the style names nothing that stays put.
#: In the same spirit as the stock ``RoadStyle`` materials: the planner already
#: picks cobblestone for slabs and stairs when nobody says otherwise.
_CARRY_FALLBACK = "minecraft:cobblestone"


def is_gravity_block(block: str) -> bool:
    name = block.split("[", 1)[0]
    return name in _GRAVITY_EXACT or name.endswith(_GRAVITY_SUFFIXES)


def is_clearable(block: str) -> bool:
    """Whether a road may scan past this block or remove it.

    Name-based, because this side of the system has block names and not a
    registry. Conservative in the direction that matters: anything unrecognised
    counts as ground, so a road levels *onto* an unknown block rather than
    digging through it -- the failure mode of guessing wrong is then a road one
    block high, not a trench through somebody's wall.
    """
    name = block.split("[", 1)[0]
    if name in _ALWAYS_GROUND or name.endswith("_block"):
        return False
    if name in _CLEARABLE_EXACT:
        return True
    if any(name.endswith(suffix) for suffix in _CLEARABLE_SUFFIXES):
        return True
    return any(word in name for word in _CLEARABLE_WORDS)


@dataclass
class Canvas:
    """A decoded box of world, editable by world coordinate.

    Sponge order is x fastest, then z, then y; this holds it as ``(x, y, z)``
    so an index reads the way a coordinate does and the conversion happens once
    at each end.
    """

    origin: tuple[int, int, int]
    blocks: np.ndarray
    data_version: int

    @property
    def size(self) -> tuple[int, int, int]:
        return (int(self.blocks.shape[0]), int(self.blocks.shape[1]), int(self.blocks.shape[2]))

    @classmethod
    def decode(
        cls,
        payload: bytes,
        origin: tuple[int, int, int],
        *,
        max_bytes: int = DEFAULT_MAX_SCHEMATIC_BYTES,
    ) -> "Canvas":
        """Decode a capture. The bound is on the *decompressed* size.

        A capture arrives over HTTP and gzip is a fine way to hand somebody a
        very large array, so the limit belongs here rather than on the wire.
        """
        schematic = read_sponge_schematic(payload, max_bytes)
        flat = np.asarray(schematic.block_data, dtype=np.int64)
        palette = np.asarray(schematic.palette, dtype=object)
        # (y, z, x) is the order the flat data is written in; transpose once.
        volume = palette[flat.reshape(schematic.height, schematic.length, schematic.width)]
        return cls(
            origin=origin,
            blocks=np.ascontiguousarray(volume.transpose(2, 0, 1)),
            data_version=schematic.data_version,
        )

    def crop(self, origin: tuple[int, int, int], size: tuple[int, int, int]) -> "Canvas":
        low = tuple(origin[axis] - self.origin[axis] for axis in range(3))
        if any(value < 0 for value in low) or any(
            low[axis] + size[axis] > self.size[axis] for axis in range(3)
        ):
            raise ValueError(
                f"box at {origin} size {size} does not fit in a capture at"
                f" {self.origin} size {self.size}"
            )
        window = self.blocks[
            low[0]: low[0] + size[0],
            low[1]: low[1] + size[1],
            low[2]: low[2] + size[2],
        ]
        return Canvas(origin=origin, blocks=np.ascontiguousarray(window), data_version=self.data_version)

    def encode(self) -> bytes:
        width, height, length = self.size
        names = sorted({str(value) for value in np.unique(self.blocks)})
        index = {name: position for position, name in enumerate(names)}
        flat = self.blocks.transpose(1, 2, 0).reshape(-1)
        return write_sponge_schematic(
            width,
            height,
            length,
            self.data_version,
            names,
            [index[str(value)] for value in flat],
        )

    # ------------------------------------------------------------ accessors

    def contains(self, x: int, y: int, z: int) -> bool:
        return all(
            0 <= value - self.origin[axis] < self.size[axis]
            for axis, value in enumerate((x, y, z))
        )

    def get(self, x: int, y: int, z: int) -> str:
        return str(
            self.blocks[x - self.origin[0], y - self.origin[1], z - self.origin[2]]
        )

    def set(self, x: int, y: int, z: int, block: str) -> bool:
        """Write one block. Returns whether it changed anything."""
        cell = (x - self.origin[0], y - self.origin[1], z - self.origin[2])
        if str(self.blocks[cell]) == block:
            return False
        self.blocks[cell] = block
        return True

    def ground_at(self, x: int, z: int) -> tuple[int | None, bool]:
        """Top non-clearable block in a column, and whether it is under fluid.

        Scanned from the top of the box down, so an overhanging branch or a
        snow layer does not become the road surface. A column with fluid above
        its ground is reported as such rather than paved: a road that levelled
        the bed of a lake would be a road at the bottom of a lake.
        """
        if not self.contains(x, self.origin[1], z):
            return (None, False)
        column = self.blocks[x - self.origin[0], :, z - self.origin[2]]
        submerged = False
        for offset in range(len(column) - 1, -1, -1):
            block = str(column[offset])
            if block.split("[", 1)[0] in _FLUIDS:
                submerged = True
            if not is_clearable(block) and not self._left_behind(x, self.origin[1] + offset, z, block):
                return (self.origin[1] + offset, submerged)
        return (None, submerged)

    def _left_behind(self, x: int, y: int, z: int, block: str) -> bool:
        """Whether a block is a helper block somebody left: not ground, and a road's to clear (ct35).

        A block of what a body stands on and walks over (:data:`HELPER_BLOCKS`)
        with nothing solid beside it on any of its four sides: the lone block
        left hanging when a tower was dug from under it, and every level of a
        one-wide tower still standing on the ground. The castle town of
        2026-12-01 refused a road for "needs cut 3; limit is 2" under one
        block of dirt in the air over its line. Nature makes no dirt one wide
        and free on all sides, so the ground under it is the ground, and the
        block itself is terrain the road's headroom clears as it does a bump.
        A block at the box's edge is not judged: what is beside it is not known.
        """
        if block.split("[", 1)[0] not in HELPER_BLOCKS:
            return False
        sides = [(x + dx, z + dz) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))]
        if not all(self.contains(sx, y, sz) for sx, sz in sides):
            return False
        # One rule for a road's line and a building's site (terraform.left_behind).
        return left_behind(block, [self.get(sx, y, sz) for sx, sz in sides])


@dataclass(frozen=True)
class Paved:
    """What a paving pass did, for the build row's detail line."""

    changed: int
    columns: int
    lamps: int
    skipped: int
    #: ct36: columns of the road's own line left exactly as they stand, because something
    #: that is somebody's stands there (a chest, a post): the road is laid up to it on both sides.
    blocked: int = 0
    #: Columns whose bed the road had to build for itself, because the ground
    #: the route was planned over is no longer under them. Reported rather
    #: than hidden: it is the visible sign of a hollow, and a settlement that
    #: keeps producing them has a hillside coming down somewhere.
    carried: int = 0
    #: Columns of boardwalk over a short crossing. Kept apart from ``carried``
    #: because the two mean opposite things: this one was planned.
    decked: int = 0
    #: Columns of this road's band that a road laid before it holds, and that
    #: were therefore left exactly as they stood (``pave(yield_to=...)``).
    shared: int = 0

    def describe(self) -> str:
        text = f"{self.changed} blocks over {self.columns} columns"
        if self.lamps:
            text += f", {self.lamps} lamps"
        if self.decked:
            text += f", {self.decked} columns decked over a crossing"
        if self.carried:
            text += f", {self.carried} columns carried over hollow ground"
        if self.shared:
            text += f", {self.shared} columns left to a road laid before"
        if self.skipped:
            text += f", {self.skipped} columns skipped"
        if self.blocked:
            text += f", {self.blocked} of its line left as they stand (something stands on it)"
        return text


class PavingError(ValueError):
    """The fresh world no longer satisfies the persisted road profile."""


class StandsInTheWay(PavingError):
    """A column of the road holds a block that is somebody's: not the road's to replace, cut, bury or clear (ct36)."""


@dataclass(frozen=True)
class _PavePoint:
    x: int
    y: int
    z: int
    shape: str
    facing: str
    width: int


@dataclass(frozen=True)
class _ColumnPlan:
    """One column's decided edit, made before any block is written.

    ``base`` is the last Y the road leaves alone; the bed is written from
    ``base + 1`` up to the surface. For an ordinary column that is the ground
    itself. For a carried one it is the voxel below the box floor, so the bed
    fills everything the box actually owns.
    """

    point: _PavePoint
    base: int
    foundation: str
    carried: bool
    #: A deck writes its surface and nothing under it. A boardwalk over a
    #: stream is a bridge, and a bridge that fills in what it crosses is a dam.
    decked: bool = False


def pave(
    canvas: Canvas,
    cells: list[tuple[int, int]],
    style: RoadStyle,
    *,
    headroom: int = HEADROOM,
    profile=None,
    keep_clear: set[tuple[int, int]] | None = None,
    yield_to: set[tuple[int, int]] | None = None,
    leave_standing: int = 0,
) -> Paved:
    """Apply a persisted, walkable profile after an all-column preflight.

    New road plots provide the exact Y, width and slope block for every path
    point. Legacy plots without one are still readable and derive their grades
    from the capture, but every edit is decided before the first block is
    changed, so a road either goes in whole or does not go in at all.

    Two kinds of column, and they get different treatment. The **centreline**
    is what makes the road a road: a protected wall in the way of one fails
    the segment rather than leaving a hole in the middle of a path. The
    **band and kerb** around it are optional -- they narrow where the ground
    will not carry them, which is the rule the kerb already followed at a
    shoreline, applied to the whole shoulder.

    A hollow is neither. A desert column whose sand has fallen into a cave has
    no ground left to pave onto, but a road is exactly the thing that fills a
    hole in the way -- so the road brings its own bed down as far as the box
    goes and carries on. See :func:`_plan_column`.

    ``keep_clear`` is ground the road has no business on though nothing stands
    there yet: the footprints of the plan's buildings. A building that is
    built takes its columns back by being in the way; one that failed, was
    undone or is still to come does not, and a shoulder or a kerb laid on its
    footprint is then the block its own terraform refuses on the retry (the
    town hall of the settlement run of 2026-11-29: one cobblestone kerb on its
    north edge). So the optional columns are dropped there either way.

    ``yield_to`` are the columns of the plan's roads laid before this one
    (:func:`road_claim`). Where two roads share ground, each column has one
    road and it is the earlier: this one writes nothing there, clears no
    headroom there and asks nothing of what stands there -- its centreline
    too, since the other road is the surface it walks on. Without it the two
    targets disagree wherever the roads meet at different heights, and each
    road's work package undoes a cell of the other's (the agent repository's
    rounds w23 and ct7: gravel in one target and air in the other at
    (361, 66, -1048); a lane's slab in a main street's headroom, refused as a
    protected block, at (404, 67, -1021)).
    """
    style = resolve_road_style(canvas, cells, style)
    points = _normalise_profile(canvas, cells, style, profile)
    if profile:
        _validate_walkable_profile(points, style)
    keep_clear = keep_clear or set()
    yield_to = yield_to or set()
    mandatory = {(point.x, point.z) for point in points} - yield_to
    whole_band = _band_profile(canvas, points)
    full_band = {
        column: point for column, point in whole_band.items() if column not in yield_to
    }
    shared = len(whole_band) - len(full_band)
    band_profile = {
        column: point
        for column, point in full_band.items()
        if column in mandatory or column not in keep_clear
    }
    reserved_skips = len(full_band) - len(band_profile)
    band = set(band_profile)
    # The centreline router turns every wet cell into a separate bridge span.
    # A broad dry landing can still touch that water with one shoulder or its
    # decorative kerb. Those optional edge columns narrow at the shoreline;
    # they are not grounds for rejecting the whole road segment.
    kerb = set()
    if style.edge:
        for column in _kerb(band):
            if column in keep_clear or column in yield_to:
                continue
            ground, submerged = canvas.ground_at(*column)
            if ground is not None and not submerged:
                kerb.add(column)
    column_profile = dict(band_profile)
    for column in sorted(kerb):
        neighbours = [
            band_profile[(column[0] + dx, column[1] + dz)]
            for dx in (-1, 0, 1)
            for dz in (-1, 0, 1)
            if (column[0] + dx, column[1] + dz) in band_profile
        ]
        if neighbours:
            point = min(
                neighbours,
                key=lambda item: (
                    abs(item.x - column[0]) + abs(item.z - column[1]),
                    item.x,
                    item.z,
                ),
            )
            ground, submerged = canvas.ground_at(*column)
            grade = (
                road_column_grade(ground, point.y)
                if ground is not None and not submerged
                else None
            )
            column_profile[column] = _PavePoint(
                column[0],
                point.y if grade is None else grade,
                column[1],
                "surface",
                "",
                1,
            )

    plans, skipped, blocked = _preflight(canvas, column_profile, mandatory, style, headroom, leave_standing)
    skipped += reserved_skips
    changed = 0
    columns = 0
    carried = 0
    decked = 0

    for column, plan in sorted(plans.items()):
        point = plan.point
        wanted = style.edge if column in kerb else None
        if plan.decked:
            # Nothing is written under a board, so the board may not be a block
            # that falls. Gravel is the stock road and a perfectly good path
            # over dry ground; over water it is a deck that pours itself into
            # the river the moment anything updates beside it -- the same
            # collapse `_carry_block` already exists to avoid one column down.
            surface = _stays_put(wanted or style.surface, style)
        else:
            surface = wanted if wanted is not None else _surface_block(style, point)
        for height in range(plan.base + 1, point.y):
            if canvas.set(column[0], height, column[1], plan.foundation):
                changed += 1
        if canvas.set(column[0], point.y, column[1], surface):
            changed += 1
        below = point.y - 1
        if (
            not plan.decked
            and canvas.contains(column[0], below, column[1])
            and is_clearable(canvas.get(column[0], below, column[1]))
        ):
            if canvas.set(column[0], below, column[1], plan.foundation):
                changed += 1
        for height in range(point.y + 1, point.y + 1 + headroom):
            if canvas.set(column[0], height, column[1], AIR):
                changed += 1
        columns += 1
        carried += int(plan.carried)
        decked += int(plan.decked)

    lamps, lamp_blocks = (
        _place_lamps(canvas, cells, style, band | keep_clear | yield_to)
        if style.lamp and style.lamp_spacing
        else (0, 0)
    )
    return Paved(
        changed=changed + lamp_blocks,
        columns=columns,
        lamps=lamps,
        skipped=skipped,
        blocked=blocked,
        carried=carried,
        decked=decked,
        shared=shared,
    )


def road_claim(cells, style: RoadStyle, profile=None) -> set[tuple[int, int]]:
    """Every column a road's paving may write, from the plan alone.

    Its band, the kerb round it and its lamp posts: what :func:`pave` can
    touch for this road whatever the ground turns out to be, so that a road
    laid later can leave exactly these columns alone (``yield_to``). It reads
    no world, on purpose. Which road holds a column must not depend on which
    of the two happened to be built first, or on what the other left there:
    the plan's order decides, and both packages can be worked out apart.

    A little more than the paving writes in two places, and never less: a
    shoulder the world will not carry is still claimed, and so are both cells
    that could join a one-wide diagonal (the paver takes the one with the
    better ground). The later road is narrower by a column there.
    """
    if profile:
        points = _normalise_profile(None, cells, style, profile)
    else:
        points = [
            _PavePoint(int(x), 0, int(z), "surface", "", max(1, int(style.width)))
            for x, z in cells
        ]
    band: set[tuple[int, int]] = set()
    for index, point in enumerate(points):
        for dx, dz in _point_offsets(points, index):
            band.add((point.x + dx, point.z + dz))
    for first, second in zip(points, points[1:]):
        if abs(second.x - first.x) == 1 and abs(second.z - first.z) == 1:
            bridges = ((first.x, second.z), (second.x, first.z))
            if not any(column in band for column in bridges):
                band.update(bridges)
    claim = set(band)
    if style.edge:
        claim |= _kerb(band)
    if style.lamp and style.lamp_spacing:
        claim |= set(_lamp_spots([(int(x), int(z)) for x, z in cells], style))
    return claim


def resolve_road_style(canvas: Canvas, cells, style: RoadStyle) -> RoadStyle:
    """Turn every :data:`~settlement_planner.program.AUTO` material into a block.

    One family per segment rather than per column, because a road whose
    surface changes block by block reads as damage rather than as a material.
    The family comes from the commonest ground under the centreline, so a road
    that runs out of the dunes and into the trees changes where the segments
    do -- which is roughly where a person would change it too.

    Resolved first thing in :func:`pave`, so nothing downstream has to know
    that ``auto`` was ever a possible value -- including the protected-block
    check, which asks whether a block belongs to *this* road. Widening that to
    every material the table can produce was the obvious shortcut and the
    wrong one: it would have made stone bricks and oak planks unprotected
    everywhere, and a road is then free to pave straight through a wall.

    A style with no automatic material is returned unchanged.
    """
    wanted = {style.surface, style.edge, style.slab, style.stairs}
    if AUTO not in wanted:
        return style
    family = _ground_family(canvas, cells)
    return replace(
        style,
        surface=family.surface if style.surface == AUTO else style.surface,
        edge=family.edge if style.edge == AUTO else style.edge,
        slab=family.slab if style.slab == AUTO else style.slab,
        stairs=family.stairs if style.stairs == AUTO else style.stairs,
    )


def _ground_family(canvas: Canvas, cells) -> _Family:
    """The family the commonest ground under these cells belongs to.

    Ties go to the first name alphabetically so two runs of the same road
    resolve the same way; a settlement that changed its paving on a re-pave
    would be worse than one paved in the wrong material.
    """
    counts: Counter[str] = Counter()
    for cell in cells:
        x, z = int(cell[0]), int(cell[1])
        ground, submerged = canvas.ground_at(x, z)
        if ground is None or submerged:
            continue
        counts[canvas.get(x, ground, z).split("[", 1)[0]] += 1
    if not counts:
        return _GRAVEL
    best = min(counts.items(), key=lambda item: (-item[1], item[0]))[0]
    return _GROUND_FAMILY.get(best, _GRAVEL)


def _normalise_profile(canvas: Canvas, cells, style: RoadStyle, profile) -> list[_PavePoint]:
    if profile:
        result: list[_PavePoint] = []
        for raw in profile:
            if hasattr(raw, "x"):
                result.append(
                    _PavePoint(
                        int(raw.x), int(raw.y), int(raw.z), str(raw.shape),
                        str(raw.facing), max(1, int(raw.width)),
                    )
                )
            else:
                x, y, z, shape, facing, width = raw
                result.append(
                    _PavePoint(int(x), int(y), int(z), str(shape), str(facing), max(1, int(width)))
                )
        return result
    grounds: dict[tuple[int, int], int | None] = {}
    for x, z in cells:
        ground, submerged = canvas.ground_at(int(x), int(z))
        if submerged:
            raise PavingError(_wet_column_message((int(x), int(z))))
        grounds[(int(x), int(z))] = ground
    result = []
    for column in ((int(x), int(z)) for x, z in cells):
        ground = grounds[column]
        if ground is None:
            # A legacy plot stores no grade, so a column whose ground has gone
            # has nothing of its own to stand at. Borrowing the nearest column
            # that still has one keeps the road at the height it arrived at
            # and lets `_plan_column` carry the bed up to it.
            ground = _nearest_ground(grounds, column)
        if ground is None:
            raise PavingError(
                f"road column {column} has no ground, and neither has any other "
                "column of this road"
            )
        result.append(
            _PavePoint(column[0], int(ground), column[1], "surface", "", int(style.width))
        )
    return result


def _nearest_ground(
    grounds: dict[tuple[int, int], int | None], column: tuple[int, int]
) -> int | None:
    """The ground of the closest column of this road that still has one."""
    known = [(key, value) for key, value in grounds.items() if value is not None]
    if not known:
        return None
    key, value = min(
        known,
        key=lambda item: (
            abs(item[0][0] - column[0]) + abs(item[0][1] - column[1]),
            item[0],
        ),
    )
    return value


def _band_profile(
    canvas: Canvas, points: list[_PavePoint]
) -> dict[tuple[int, int], _PavePoint]:
    """Expand the centreline while allowing one block of terrain crossfall.

    The centreline remains exact, including its stairs/slabs. Shoulder columns
    prefer that same Y but may follow fresh ground by one block when flattening
    the whole band would exceed the two-block earthwork limit. Selection is by
    distance to the owning centre point rather than insertion order, so a
    centreline cell can never inherit a neighbouring point's shoulder grade.
    """
    candidates: dict[
        tuple[int, int], tuple[tuple[int, int, int, int], _PavePoint]
    ] = {}
    for index, point in enumerate(points):
        offsets = _point_offsets(points, index)
        for dx, dz in offsets:
            column = (point.x + dx, point.z + dz)
            # Euclidean distance distinguishes the current row's shoulder
            # (distance 1) from the previous row's diagonal stamp
            # (distance sqrt(2)). Chebyshev distance treated both as 1 and
            # made a staircase row inherit its predecessor's height/facing.
            distance = dx * dx + dz * dz
            ground, submerged = canvas.ground_at(*column)
            # A boardwalk is flat across its width and stands over water on
            # purpose, so neither the crossfall rule nor the shoreline rule
            # below has anything to say about it.
            deck = point.shape == DECK
            if distance and submerged and not deck:
                # The dry centreline remains mandatory. Its styled shoulder is
                # allowed to narrow where it meets a bridge or shoreline.
                continue
            shoulder = (
                road_column_grade(ground, point.y)
                if distance
                and not deck
                and point.shape not in {"slab", "stairs"}
                and ground is not None
                and not submerged
                else point.y
            )
            grade = point.y if shoulder is None else shoulder
            shape = point.shape if grade == point.y else "surface"
            candidate = _PavePoint(
                column[0], grade, column[1], shape, point.facing, 1
            )
            priority = (
                distance,
                abs(grade - point.y),
                abs(grade - ground) if ground is not None else 0,
                index,
            )
            previous = candidates.get(column)
            if previous is None or priority < previous[0]:
                candidates[column] = (priority, candidate)

    # A deliberately one-wide diagonal has no room for a 2x2 digital square.
    # Its centre blocks would otherwise touch only at a corner, which is still
    # a visible grass gap and unreliable footing. Insert one deterministic
    # orthogonal elbow; wider diagonal squares already contain both options.
    for first, second in zip(points, points[1:]):
        dx, dz = second.x - first.x, second.z - first.z
        if not (abs(dx) == 1 and abs(dz) == 1):
            continue
        bridges = ((first.x, second.z), (second.x, first.z))
        if any(column in candidates for column in bridges):
            continue
        if DECK in {first.shape, second.shape}:
            # Over a crossing there is no ground to rank the two elbows by, and
            # leaving the gap would put a diagonal hole in a boardwalk that is
            # already only a few blocks long.
            column = min(bridges)
            candidates[column] = (
                (0, 0, 0, len(points)),
                _PavePoint(column[0], first.y, column[1], DECK, "", 1),
            )
            continue
        ranked = []
        for column in bridges:
            ground, submerged = canvas.ground_at(*column)
            ranked.append(
                (
                    ground is None or submerged,
                    abs(first.y - ground) if ground is not None else math.inf,
                    column,
                )
            )
        unavailable, _, column = min(ranked)
        if unavailable:
            # Both possible elbow cells are wet/missing. The neighbouring
            # centre points remain dry and a bridge span owns the water.
            continue
        candidates[column] = (
            (0, 0, 0, len(points)),
            _PavePoint(column[0], first.y, column[1], "surface", "", 1),
        )
    return {column: item[1] for column, item in candidates.items()}


def _point_offsets(
    points: list[_PavePoint], index: int
) -> tuple[tuple[int, int], ...]:
    """A single cross-section, never a square extending along the route.

    Longitudinal 3x3 stamps overlap neighbouring grades. That is harmless on a
    flat lane but lets the first point of a separately applied segment replace
    the last stair of the previous one. Cross-sections meet without claiming
    each other's rows and therefore preserve every persisted walking step.
    """
    point = points[index]
    if point.shape in {"slab", "stairs"}:
        return road_tread_offsets(point.width, point.facing)
    if len(points) == 1:
        half = point.width // 2
        values = range(-half, point.width - half)
        return tuple((dx, dz) for dx in values for dz in values)

    behind = points[max(0, index - 1)]
    ahead = points[min(len(points) - 1, index + 1)]
    tangent_x = _sign(ahead.x - behind.x)
    tangent_z = _sign(ahead.z - behind.z)
    if tangent_x and tangent_z:
        # A row of three blocks on the perpendicular diagonal is 3*sqrt(2)
        # blocks wide and occupies only one parity of the voxel grid. A small
        # solid square is the digital equivalent: width 3 becomes 2x2, about
        # 2.8 blocks across, and consecutive squares share a corner plus both
        # orthogonal bridge cells instead of leaving grass in a checkerboard.
        diagonal_width = max(1, round(point.width / math.sqrt(2.0)))
        half = diagonal_width // 2
        x_values = tuple(range(-half, diagonal_width - half))
        # Even-sized squares have a half-block bias. Mirror one axis for the
        # other diagonal slope, otherwise NW-SE is solid on both sides while
        # NE-SW keeps a grass notch on one side of every centreline edge.
        z_values = (
            tuple(-value for value in x_values)
            if tangent_x * tangent_z < 0
            else x_values
        )
        return tuple((dx, dz) for dx in x_values for dz in z_values)
    normal = (-tangent_z, tangent_x)
    half = point.width // 2
    values = range(-half, point.width - half)
    return tuple((normal[0] * value, normal[1] * value) for value in values)


def _validate_walkable_profile(points: list[_PavePoint], style: RoadStyle) -> None:
    """Reject persisted geometry that cannot be traversed continuously."""
    columns = [(point.x, point.z) for point in points]
    if len(columns) != len(set(columns)):
        raise PavingError("road profile occupies one column at multiple heights")

    directions: list[tuple[int, int]] = []
    vertical: list[bool] = []
    for first, second in zip(points, points[1:]):
        dx, dz = second.x - first.x, second.z - first.z
        if (dx, dz) == (0, 0) or max(abs(dx), abs(dz)) != 1:
            raise PavingError("road profile contains non-adjacent walking cells")
        difference = abs(second.y - first.y)
        if difference > 1:
            raise PavingError(
                f"road profile jumps {difference} blocks between "
                f"{(first.x, first.z)} and {(second.x, second.z)}"
            )
        if difference and dx and dz:
            raise PavingError("road profile climbs diagonally without a legal stair")
        directions.append((dx, dz))
        vertical.append(bool(difference))

        if difference and style.slope_mode == "auto":
            low, high = (first, second) if first.y < second.y else (second, first)
            expected = _facing_between(low, high)
            if high.shape not in {"slab", "stairs", DECK}:
                raise PavingError(
                    f"vertical transition at {(high.x, high.z)} has no slab or stair"
                )
            if high.shape == "stairs" and high.facing != expected:
                raise PavingError(
                    f"stair at {(high.x, high.z)} faces {high.facing or 'nowhere'}, "
                    f"expected {expected}"
                )

    for index, is_vertical in enumerate(vertical):
        if not is_vertical:
            continue
        direction = directions[index]
        if index and directions[index - 1] != direction:
            raise PavingError("road turns immediately before a vertical transition")
        if index + 1 < len(directions) and directions[index + 1] != direction:
            raise PavingError("road turns immediately after a vertical transition")


def _facing_between(low: _PavePoint, high: _PavePoint) -> str:
    dx, dz = high.x - low.x, high.z - low.z
    if dx:
        return "east" if dx > 0 else "west"
    return "south" if dz > 0 else "north"


def _preflight(
    canvas: Canvas,
    columns: dict[tuple[int, int], _PavePoint],
    mandatory: set[tuple[int, int]],
    style: RoadStyle,
    headroom: int,
    leave_standing: int = 0,
) -> tuple[dict[tuple[int, int], _ColumnPlan], int, int]:
    """Decide every column before the first block is written.

    Returns the columns to write, how many were dropped, and how many of the
    centreline were left as they stand. A column the world will not have is
    fatal only when it is on the centreline: the shoulders and the kerb are
    what a road can afford to lose, and taking a whole segment down over one
    of them is how a settlement ends up with a red plot and a road that is
    visibly already there.

    ``leave_standing`` (ct36): up to that many centreline columns that hold
    somebody's block (:class:`StandsInTheWay`: a chest set down on the line, a
    post) are left exactly as they are instead of failing the road, which is
    then laid up to them on both sides. More than that is a wall across the
    road, and fails it as before. Ground that will not carry the road (water,
    a cut too deep) is never left out this way.
    """
    planned: dict[tuple[int, int], _ColumnPlan] = {}
    skipped = 0
    standing: list[StandsInTheWay] = []
    for column, point in sorted(columns.items()):
        try:
            planned[column] = _plan_column(canvas, point, style, headroom)
        except StandsInTheWay as blocked:
            if column in mandatory:
                standing.append(blocked)
            else:
                skipped += 1
        except PavingError:
            if column in mandatory:
                raise
            skipped += 1
    if len(standing) > max(0, int(leave_standing)):
        raise standing[0]
    return planned, skipped, len(standing)


def standing_allowed(cells: int) -> int:
    """How many columns of a road's line may be left to what stands on them (ct36): one in twelve, one at least, three at most."""
    return min(3, max(1, int(cells) // 12))


def _plan_column(
    canvas: Canvas, point: _PavePoint, style: RoadStyle, headroom: int
) -> _ColumnPlan:
    """What this one column needs, or why it cannot be paved.

    Two kinds of column and one rule they share. A deck is a board of a short
    crossing the profile already decided to carry (:func:`_deck_plan`);
    everything else is laid on the ground (:func:`_ground_plan`). Both then
    have to keep their head height, which is the one thing a road owes a
    person walking along it either way.
    """
    column = (point.x, point.z)
    x, z = column
    if not canvas.contains(x, point.y, z):
        raise PavingError(f"road grade y={point.y} at {column} leaves its apply box")
    if point.shape == DECK:
        plan = _deck_plan(canvas, point, style)
    else:
        plan = _ground_plan(canvas, point, style)
    for height in range(point.y + 1, point.y + 1 + int(headroom)):
        if not canvas.contains(x, height, z):
            raise PavingError(f"road at {column} cannot keep {headroom} blocks of headroom")
        block = canvas.get(x, height, z)
        # ct35: a helper block left standing free in the way is cleared as terrain is.
        if not (is_clearable(block) or is_natural_terrain(block) or canvas._left_behind(x, height, z, block)):
            raise StandsInTheWay(
                f"road headroom at {(x, height, z)} is blocked by protected block {block}"
            )
    return plan


def _deck_plan(canvas: Canvas, point: _PavePoint, style: RoadStyle) -> _ColumnPlan:
    """One board of a crossing the road carries itself.

    A span under :data:`~settlement_planner.roads.MIN_BRIDGE_SPAN` is not worth a
    generated building, so the paver lays it: the deck goes in at the height
    the router already carried the road across at, and nothing at all is
    written underneath. Filling down to the bed would turn a stream into a
    culvert and a ravine into an embankment, which is not what either the
    route or the person looking at it asked for.
    """
    x, z = point.x, point.z
    block = canvas.get(x, point.y, z)
    if not (is_clearable(block) or _editable_or_road(block, style)):
        raise StandsInTheWay(f"road deck at {(x, point.y, z)} would replace protected block {block}")
    return _ColumnPlan(point, point.y - 1, style.surface, carried=False, decked=True)


def _ground_plan(canvas: Canvas, point: _PavePoint, style: RoadStyle) -> _ColumnPlan:
    """An ordinary column: cut into the ground, or filled up from it.

    The hollow case is the interesting one. Ground is the *survey's* answer to
    a question the world answers again hours later, and between the two a
    desert column can simply leave: dig one block of sand off a cave roof and
    the whole column above it falls in, taking the road's support down past
    the floor of a box that was sized from the old surface. There is then no
    ground to cut into, no ground to fill from and nothing to protect --
    ``ground_at`` finding nothing means every block in the column is one a
    road may remove. So the road builds its own bed instead of refusing, which
    is what a road does to a hole in the first place.

    Water is not a hollow and is still refused *here*. A wet column that the
    router meant to cross arrives as a deck and never reaches this function;
    one that arrives as ordinary ground means the route thinks it is on land
    and the world disagrees, and quietly filling that in would turn a lake
    into a causeway nobody asked for.
    """
    column = (point.x, point.z)
    x, z = column
    ground, submerged = canvas.ground_at(x, z)
    if submerged:
        raise PavingError(_wet_column_message(column))
    if ground is not None and ground - point.y > MAX_CUT:
        ground = _ground_under_a_lintel(canvas, x, z, ground, point.y) or ground
    if ground is None:
        plan = _ColumnPlan(point, canvas.origin[1] - 1, _carry_block(style), carried=True)
    else:
        if point.y - ground < -MAX_CUT:
            raise PavingError(
                f"road column {column} needs cut {ground - point.y}; limit is {MAX_CUT}"
            )
        ground_block = canvas.get(x, ground, z)
        if not _editable_or_road(ground_block, style):
            raise StandsInTheWay(f"road column {column} would replace protected block {ground_block}")
        for height in range(min(point.y, ground), ground + 1):
            block = canvas.get(x, height, z)
            if not _editable_or_road(block, style) and not is_clearable(block):
                raise StandsInTheWay(
                    f"road cut at {(x, height, z)} would remove protected block {block}"
                )
        for height in range(ground + 1, point.y + 1):
            block = canvas.get(x, height, z)
            if not is_clearable(block):
                raise StandsInTheWay(
                    f"road fill at {(x, height, z)} would overwrite protected block {block}"
                )
        # A fill deeper than routing allows is the same sunken column seen from
        # its floor rather than from nothing at all, so it gets the same answer.
        # There is no second depth limit because the plot box already is one:
        # it reaches `_BED_DEPTH + _Y_SLACK` below the lowest planned grade and
        # the bed cannot be written outside it.
        plan = _ColumnPlan(
            point,
            ground,
            _foundation_block(ground_block, style),
            carried=point.y - ground > MAX_FILL,
        )
    return plan


def _ground_under_a_lintel(canvas: Canvas, x: int, z: int, top: int, grade: int) -> int | None:
    """The ground under a built overhang a road passes beneath, or None (ct40).

    The castle town of 2026-12-02 gave up the main street to its west gate
    after three tries, each "road column (335, -1064) needs cut 6; limit is 2":
    the wall piece that holds the gate was built while the street waited, and
    the gate's lintel of stone bricks, three over the ground, was read as the
    column's ground (:meth:`Canvas.ground_at` takes the top solid block). The
    ground was level; the street was refused for the arch it was meant to pass.

    So, and only where a column would otherwise be refused for its cut: blocks
    somebody built (no terrain: a hill with a cave is still a hill), over an
    opening with room for the road's :data:`~settlement_planner.roads.HEADROOM`
    and no water, are passed, and the ground under the opening is the ground.
    The headroom check of :func:`_plan_column` still has the last word.
    """
    y = top
    while canvas.contains(x, y, z) and not is_clearable(block := canvas.get(x, y, z)):
        if is_natural_terrain(block):
            return None
        y -= 1
    underside = y + 1
    while canvas.contains(x, y, z) and is_clearable(block := canvas.get(x, y, z)):
        if block.split("[", 1)[0] in _FLUIDS:
            return None
        y -= 1
    if not canvas.contains(x, y, z) or underside - (grade + 1) < HEADROOM:
        return None
    return y


def _wet_column_message(column: tuple[int, int]) -> str:
    return (
        f"road column {column} has no dry supporting ground: it stands in water, "
        "and a wet crossing is a bridge rather than paving"
    )


def _carry_block(style: RoadStyle) -> str:
    """What a road stands on where the ground it was routed over has gone.

    Deliberately not the surface material by default. The stock road is
    gravel, and a gravel pier over a hollow is a pier that falls into the
    hollow the moment something updates next to it -- the same collapse that
    opened the hole. The kerb is the better guess when a style has one,
    because a kerb is already the part of a road chosen to be a hard edge.
    """
    for candidate in (style.edge, style.surface):
        plain = candidate.split("[", 1)[0] if candidate else ""
        if plain and not is_gravity_block(plain):
            return plain
    return _CARRY_FALLBACK


def _stays_put(preferred: str, style: RoadStyle) -> str:
    """``preferred``, unless it falls -- then the road's own hard material.

    The order is the other way round from :func:`_carry_block` and for the
    opposite reason. A carried bed is structure, so the kerb is the better
    guess: it is already the part of a road chosen to be a hard edge. A board
    is the thing being walked on, so it should look like the road it continues
    and only stops being that material when the material cannot stay up.
    """
    for candidate in (preferred, style.surface, style.edge):
        plain = candidate.split("[", 1)[0] if candidate else ""
        if plain and not is_gravity_block(plain):
            return plain
    return _CARRY_FALLBACK


def _editable_or_road(block: str, style: RoadStyle) -> bool:
    base = block.split("[", 1)[0]
    road = {
        value.split("[", 1)[0]
        for value in (style.surface, style.edge, style.slab, style.stairs)
        if value
    }
    # A road may replace what a road laid. Both of these are the paver's own
    # substitutes rather than the style's -- the bed under a column whose
    # ground has gone, and the board of a crossing whose surface would have
    # fallen -- so without them a second pave over the same ground refuses its
    # own work as somebody else's protected block.
    road.add(_carry_block(style))
    road.add(_CARRY_FALLBACK)
    return is_natural_terrain(block) or base in road


def _foundation_block(ground: str, style: RoadStyle) -> str:
    return ground.split("[", 1)[0] if is_natural_terrain(ground) else style.surface


def _surface_block(style: RoadStyle, point: _PavePoint) -> str:
    if point.shape == "slab":
        return _with_state(style.slab, "type=bottom", "waterlogged=false")
    if point.shape == "stairs":
        facing = point.facing or "north"
        return _with_state(
            style.stairs,
            f"facing={facing}",
            "half=bottom",
            "shape=straight",
            "waterlogged=false",
        )
    return style.surface


def _with_state(block: str, *states: str) -> str:
    return block if "[" in block else f"{block}[{','.join(states)}]"


def _band(cells: list[tuple[int, int]], width: int) -> set[tuple[int, int]]:
    half = int(width) // 2
    offsets = range(-half, int(width) - half)
    return {
        (cell[0] + dx, cell[1] + dz)
        for cell in cells
        for dx in offsets
        for dz in offsets
    }


def _kerb(band: set[tuple[int, int]]) -> set[tuple[int, int]]:
    """Cells touching the band from outside: the road's own edge."""
    return {
        (x + dx, z + dz)
        for x, z in band
        for dx in (-1, 0, 1)
        for dz in (-1, 0, 1)
        if (x + dx, z + dz) not in band
    }


def _place_lamps(
    canvas: Canvas,
    cells: list[tuple[int, int]],
    style: RoadStyle,
    band: set[tuple[int, int]],
) -> tuple[int, int]:
    """A lamp every ``lamp_spacing`` steps, on one side, clear of the band.

    Returns the number of lamps and the number of blocks written, which are not
    the same thing: a lamp on a post is two.

    The side is the left of travel throughout, which is a decision the code
    makes rather than the style: a lamp alternating sides at every bend reads
    as scattered rather than as a lit street. The post is one block of the kerb
    material so the light sits above head height instead of at ankle level; a
    style with no kerb puts the lamp straight on the ground.
    """
    placed = 0
    written = 0
    for spot in _lamp_spots(cells, style):
        if spot in band:
            continue
        ground, submerged = canvas.ground_at(*spot)
        if ground is None or submerged:
            continue
        post = ground + 1
        lamp = post
        if style.edge and canvas.contains(spot[0], post, spot[1]):
            written += int(canvas.set(spot[0], post, spot[1], style.edge))
            lamp = post + 1
        if not canvas.contains(spot[0], lamp, spot[1]):
            continue
        if not is_clearable(canvas.get(spot[0], lamp, spot[1])):
            continue
        written += int(canvas.set(spot[0], lamp, spot[1], style.lamp))
        placed += 1
    return placed, written


def _lamp_spots(cells: list[tuple[int, int]], style: RoadStyle) -> list[tuple[int, int]]:
    """Where this road's lamps would stand: left of travel, just past its width."""
    spacing = max(1, int(style.lamp_spacing))
    spots: list[tuple[int, int]] = []
    for index in range(0, len(cells), spacing):
        ahead = cells[min(index + 1, len(cells) - 1)]
        behind = cells[max(index - 1, 0)]
        step_x, step_z = ahead[0] - behind[0], ahead[1] - behind[1]
        if step_x == 0 and step_z == 0:
            continue
        # Left of travel, pushed just past the paved band.
        side = (-_sign(step_z), _sign(step_x))
        offset = int(style.width) // 2 + 1
        spots.append(
            (cells[index][0] + side[0] * offset, cells[index][1] + side[1] * offset)
        )
    return spots


def _sign(value: int) -> int:
    return (value > 0) - (value < 0)


__all__ = [
    "AIR",
    "DECK",
    "Canvas",
    "resolve_road_style",
    "Paved",
    "PavingError",
    "is_clearable",
    "is_gravity_block",
    "pave",
    "road_claim",
]
