"""A town's wall: one closed line round the ground its districts cover (ct19).

Pure geometry, no model and no world, as :mod:`settlement_planner.town_layout`
is. The town call says *whether* the town has a wall, of what and how high
(:class:`WallStyle`); everything else is worked out here from the districts'
rectangles once they stand:

**The line** is the outermost cells of the town's ground: every cell of a
district that touches ground no district has, across an edge or a corner. That
set is closed by construction, whatever shape the districts make together, and
it turns an inner corner without a gap. The wall is :data:`THICKNESS` cells
deep from there inwards: the outer row carries the parapet, the rows behind it
the wall walk.

**Whose cell.** Districts never overlap, so every cell of the wall lies on
exactly one district's ground, and that district builds it: the stretch along
its edge, the corner its rectangle makes, the cell that closes an inner corner.
No cell is two districts'. Inside a district the wall is cut into pieces (a
tower, a stretch of at most :data:`PIECE` cells), each a plot of the district's
plan, and a cell two pieces could claim is the earlier one's: towers first,
then the stretches side by side, north, east, south, west.

**Its height** follows the ground. The wall walk lies ``height`` blocks above
the ground under it, and never more than one block above or below the walk of
the cell beside it: where the ground jumps, the walk comes down a block a cell
(the lowest profile that is both; :func:`_walks`). So a person walks the whole
wall, across every district's edge, without a jump.

**Towers** stand at every corner the line turns outward at, and at each bank
where water cuts the line. **Water**: no cell of the wall stands in water. The
line stops at the bank, with a tower, and goes on at the other bank; the town
is open to the water there, which is what a water gate is.

**Gates.** One on each side of the town that has a dry stretch long enough,
on the stretch furthest out, nearest the town's middle: a cell of the line a
main street of that district is led to. The wall leaves the way under it open
(:mod:`settlement_planner.walling`).

North is -z and east is +x, as everywhere in the planner.
"""
from __future__ import annotations

import heapq
import math
from collections import deque
from dataclasses import dataclass, field, replace
from typing import Callable, Iterable, Mapping

import numpy as np

from settlement_planner.program import ProgramError
from settlement_planner.site import Terrain
from settlement_planner.town_layout import SIDES, Rect

#: How many cells deep the wall is: the parapet's row and the walk behind it.
THICKNESS = 2
#: A tower's side. It stands in the corner of its district's rectangle.
TOWER = 5
#: A tower's platform lies this far above the highest wall walk that meets it.
TOWER_RISE = 2
#: The longest stretch that is one plot, and so one work package.
PIECE = 24
#: The ground along a district's edge that roads leave alone in a walled town:
#: the wall and one cell behind it, so that a road's kerb and lamps stand off it.
RING = THICKNESS + 1
#: A walled district's buildings keep this far from its edge: the ring and a lane's width behind
#: it. With two cells there (ct19) a street could not run along the inside of the wall at all:
#: the castle town's south gate of the castle precinct lay five cells in front of a building, and
#: no way three wide led to it (ct30, docs/phases/ct30.md).
BORDER = RING + 3
#: A gate's way is this many cells to each side of its middle.
GATE_HALF = 1
#: Line cells between a gate's way and the end of its stretch (a tower, a corner, a bank).
GATE_KEEP = 3

MIN_HEIGHT = 4
MAX_HEIGHT = 12

#: What a wall cannot be made of: a block that is a post, a plate or a step is no wall's mass.
_NOT_FULL = ("_wall", "_slab", "_stairs", "_fence", "_fence_gate", "_pane", "_bars", "_door", "_trapdoor")

_INWARD = {"north": (0, 1), "east": (-1, 0), "south": (0, -1), "west": (1, 0)}
_CORNERS = (
    ("north-west", "north", "west"),
    ("north-east", "north", "east"),
    ("south-east", "south", "east"),
    ("south-west", "south", "west"),
)


@dataclass(frozen=True)
class WallStyle:
    """What the town call decides of the wall: its block, and how high the wall walk lies."""

    material: str
    height: int


def validate_wall(raw: object) -> WallStyle | None:
    """The town call's ``wall``: None for a town without one, else its block and height."""
    from settlement_planner.program import _block  # the one rule for a block id

    if raw is None or raw is False:
        return None
    if not isinstance(raw, dict):
        raise ProgramError(f"wall must be an object or null, got {type(raw).__name__}")
    unknown = sorted(set(raw) - {"material", "height"})
    if unknown:
        raise ProgramError(f"wall has unknown field(s): {', '.join(unknown)}; allowed are material, height")
    material = _block(raw.get("material", ""), "wall.material")
    if any(material.endswith(suffix) for suffix in _NOT_FULL):
        raise ProgramError(
            f"wall.material: {material!r} is no full block; name the block the wall is built of"
            ' (e.g. "minecraft:stone_bricks"), not a wall post, a slab or stairs'
        )
    height = raw.get("height")
    if isinstance(height, bool) or not isinstance(height, int) or not MIN_HEIGHT <= height <= MAX_HEIGHT:
        raise ProgramError(f"wall.height: a whole number {MIN_HEIGHT}..{MAX_HEIGHT} is required, got {height!r}")
    return WallStyle(material=material, height=int(height))


@dataclass(frozen=True)
class WallColumn:
    """One column of the wall: everything from the ground up to ``top`` is the wall's.

    ``part`` says what it is: ``parapet`` (the outer row, with its merlon where
    it has one), ``walk`` (the wall walk), ``tower``, or ``gate`` (a column of a
    gate's way: the wall stands only above the way there).
    """

    x: int
    z: int
    top: int
    part: str


@dataclass(frozen=True)
class WallPiece:
    """A tower or a stretch: one plot of its district's plan."""

    district: str
    key: str
    #: ``tower`` or ``stretch``.
    part: str
    columns: tuple[WallColumn, ...]
    #: The lowest ground known under it.
    ground: int

    @property
    def box(self) -> tuple[tuple[int, int, int], tuple[int, int, int]]:
        xs = [c.x for c in self.columns]
        zs = [c.z for c in self.columns]
        return ((min(xs), self.ground - FOOT, min(zs)), (max(xs), max(c.top for c in self.columns), max(zs)))


#: How far below the lowest ground known under it a piece's box reaches: a hollow the survey did not see.
FOOT = 2


@dataclass(frozen=True)
class TownGate:
    """A way through the wall: a cell of the line, on ``side`` of ``district``."""

    district: str
    side: str
    cell: tuple[int, int]


@dataclass
class WallLine:
    """The town's wall, as its districts build it."""

    pieces: list[WallPiece] = field(default_factory=list)
    gates: list[TownGate] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    #: How many cells of the line carry wall, and how many are water.
    length: int = 0
    wet: int = 0

    def of(self, district: str) -> list[WallPiece]:
        return [piece for piece in self.pieces if piece.district == district]

    def cells(self) -> dict[tuple[int, int], WallColumn]:
        return {(c.x, c.z): c for piece in self.pieces for c in piece.columns}


Ground = Callable[[int, int], tuple[int | None, bool]]


# ------------------------------------------------------------------- the line


def outer_sides(rects: Mapping[str, Rect], key: str) -> list[str]:
    """The sides of a district that are the town's edge, wholly or in part, as the districts lie."""
    rect = rects[key]
    found: list[str] = []
    for side in SIDES:
        length = rect.w if side in ("north", "south") else rect.d
        covered = [False] * length
        for other_key, other in rects.items():
            if other_key == key:
                continue
            if side in ("north", "south"):
                touches = other.z1 == rect.z if side == "north" else other.z == rect.z1
                low, high = max(rect.x, other.x) - rect.x, min(rect.x1, other.x1) - rect.x
            else:
                touches = other.x == rect.x1 if side == "east" else other.x1 == rect.x
                low, high = max(rect.z, other.z) - rect.z, min(rect.z1, other.z1) - rect.z
            if touches:
                for index in range(max(0, low), min(length, high)):
                    covered[index] = True
        if not all(covered):
            found.append(side)
    return found


def lay_wall(
    rects: Mapping[str, Rect],
    ground: Ground,
    style: WallStyle,
    *,
    gate_sides: Iterable[str] = SIDES,
) -> WallLine:
    """The wall round the ground ``rects`` cover, cut into each district's pieces.

    ``rects`` are the districts in town order. ``ground(x, z)`` is what is known
    of a cell: its height (None: nobody has read it) and whether it is water.
    """
    line = WallLine()
    keys = list(rects)
    if not keys:
        return line
    pad = THICKNESS + 1
    x0 = min(r.x for r in rects.values()) - pad
    z0 = min(r.z for r in rects.values()) - pad
    width = max(r.x1 for r in rects.values()) + pad - x0
    depth = max(r.z1 for r in rects.values()) + pad - z0
    owner = np.full((width, depth), -1, dtype=np.int32)
    for index, rect in enumerate(rects.values()):
        owner[rect.x - x0 : rect.x1 - x0, rect.z - z0 : rect.z1 - z0] = index
    inside = owner >= 0
    outside = _open_ground(~inside)
    reach = _grown(outside)
    edge = inside & reach
    for _ in range(THICKNESS - 1):
        reach = _grown(reach)
    band = inside & reach

    known: dict[tuple[int, int], int | None] = {}
    wet: set[tuple[int, int]] = set()

    def read(cell: tuple[int, int]) -> None:
        if cell in known or cell in wet:
            return
        height, water = ground(cell[0], cell[1])
        if water:
            wet.add(cell)
        else:
            known[cell] = None if height is None else int(height)

    def is_edge(cell: tuple[int, int]) -> bool:
        return bool(edge[cell[0] - x0, cell[1] - z0])

    def owned(cell: tuple[int, int], index: int) -> bool:
        gx, gz = cell[0] - x0, cell[1] - z0
        return 0 <= gx < width and 0 <= gz < depth and int(owner[gx, gz]) == index

    def is_outside(cell: tuple[int, int]) -> bool:
        return bool(outside[cell[0] - x0, cell[1] - z0])

    for gx, gz in np.argwhere(band):
        read((int(gx) + x0, int(gz) + z0))
    line.wet = sum(1 for cell in wet if is_edge(cell))

    # ---- each district's runs: the dry cells of the line along each of its sides, where
    # that side faces the ground outside. (A cell that only touches the outside across a
    # corner closes an inner corner of the line; it is no side's, see below.)
    runs: dict[tuple[int, str], list[list[tuple[int, int]]]] = {}
    for index, rect in enumerate(rects.values()):
        for side in SIDES:
            outward = (-_INWARD[side][0], -_INWARD[side][1])
            cells = [
                cell
                for cell in _side_cells(rect, side)
                if is_edge(cell) and is_outside((cell[0] + outward[0], cell[1] + outward[1]))
            ]
            found: list[list[tuple[int, int]]] = []
            for cell in cells:
                if cell in wet:
                    continue
                if found and _along(found[-1][-1], side) + 1 == _along(cell, side):
                    found[-1].append(cell)
                else:
                    found.append([cell])
            runs[(index, side)] = found

    # ---- towers: at the corners the line turns outward at, then at the banks.
    taken: dict[tuple[int, int], int] = {}
    towers: list[tuple[int, str, list[tuple[int, int]]]] = []

    def tower(index: int, name: str, square: list[tuple[int, int]]) -> None:
        cells = [c for c in square if owned(c, index) and c not in taken]
        for cell in cells:
            read(cell)
        cells = [c for c in cells if c not in wet]
        if not cells:
            return
        for cell in cells:
            taken[cell] = len(towers)
        towers.append((index, name, cells))

    for index, rect in enumerate(rects.values()):
        side_length = min(TOWER, rect.w, rect.d)
        for name, first, second in _CORNERS:
            corner = (rect.x if second == "west" else rect.x1 - 1, rect.z if first == "north" else rect.z1 - 1)
            out_x = -1 if second == "west" else 1
            out_z = -1 if first == "north" else 1
            turns_out = (
                is_outside((corner[0] + out_x, corner[1]))
                and is_outside((corner[0], corner[1] + out_z))
                and is_outside((corner[0] + out_x, corner[1] + out_z))
            )
            if not turns_out or corner in wet:
                continue
            square = [
                (corner[0] - out_x * dx, corner[1] - out_z * dz)
                for dx in range(side_length)
                for dz in range(side_length)
            ]
            tower(index, f"tower-{name}", square)
    for index, rect in enumerate(rects.values()):
        side_length = min(TOWER, rect.w, rect.d)
        for side in SIDES:
            banks = 0
            inward = _INWARD[side]
            for run in runs[(index, side)]:
                for end, step in ((run[0], -1), (run[-1], 1)):
                    beyond = _moved(end, side, step)
                    if beyond not in wet or not owned(beyond, index) or not is_edge(beyond):
                        continue
                    if end in taken:
                        continue
                    banks += 1
                    square = [
                        (cell[0] + inward[0] * deep, cell[1] + inward[1] * deep)
                        for cell in (_moved(end, side, -step * along) for along in range(side_length))
                        for deep in range(side_length)
                    ]
                    tower(index, f"tower-{side}-bank-{banks}", square)

    # ---- stretches: what the towers leave of each run, in pieces of at most PIECE cells.
    seeds: list[tuple[int, str, str, list[tuple[int, int]]]] = []
    seed_of: dict[tuple[int, int], int] = {}
    free_runs: dict[tuple[int, str], list[list[tuple[int, int]]]] = {}
    for index in range(len(keys)):
        for side in SIDES:
            count = 0
            free_runs[(index, side)] = []
            for run in runs[(index, side)]:
                free: list[list[tuple[int, int]]] = []
                for cell in run:
                    if cell in taken or cell in seed_of:
                        free.append([])
                        continue
                    if not free:
                        free.append([])
                    free[-1].append(cell)
                    seed_of[cell] = -1
                for stretch in [part for part in free if part]:
                    free_runs[(index, side)].append(stretch)
                    pieces = math.ceil(len(stretch) / PIECE)
                    for number in range(pieces):
                        low = number * len(stretch) // pieces
                        high = (number + 1) * len(stretch) // pieces
                        count += 1
                        for cell in stretch[low:high]:
                            seed_of[cell] = len(seeds)
                        seeds.append((index, side, f"wall-{side}-{count}", stretch[low:high]))

    # ---- the cells that close an inner corner: with the stretch of their own district they
    # touch, else a piece of their own (the district has no other wall there).
    for index in range(len(keys)):
        inner = 0
        for gx, gz in np.argwhere(edge & (owner == index)):
            cell = (int(gx) + x0, int(gz) + z0)
            if cell in seed_of or cell in taken or cell in wet:
                continue
            beside = [
                seed_of[near]
                for near in ((cell[0] + 1, cell[1]), (cell[0] - 1, cell[1]), (cell[0], cell[1] + 1), (cell[0], cell[1] - 1))
                if near in seed_of and seeds[seed_of[near]][0] == index
            ]
            if beside:
                seed_of[cell] = min(beside)
                continue
            inner += 1
            seed_of[cell] = len(seeds)
            seeds.append((index, "inner", f"wall-inner-{inner}", [cell]))

    # ---- the rows behind the line go to the piece of the nearest line cell.
    member: dict[tuple[int, int], int] = dict(seed_of)
    frontier = deque((cell, 0) for cell in seed_of)
    while frontier:
        cell, steps = frontier.popleft()
        if steps >= THICKNESS - 1:
            continue
        index = seeds[member[cell]][0]
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                near = (cell[0] + dx, cell[1] + dz)
                if near in member or near in taken or near in wet:
                    continue
                gx, gz = near[0] - x0, near[1] - z0
                if not (0 <= gx < width and 0 <= gz < depth) or not band[gx, gz] or int(owner[gx, gz]) != index:
                    continue
                member[near] = member[cell]
                frontier.append((near, steps + 1))

    # ---- heights, over every cell of the wall at once.
    cells = set(member) | set(taken)
    walk = _walks(_read_through({cell: known.get(cell) for cell in cells}), style.height)
    unread = sorted(cell for cell in cells if cell not in walk)
    if unread:
        line.notes.append(
            f"{len(unread)} cells of the wall's line lie on ground nobody has read and have no wall"
            f" (the first at {unread[0][0]}, {unread[0][1]})"
        )

    # ---- gates: one for each side of the town with a stretch to carry it.
    gate_cells: set[tuple[int, int]] = set()
    middle = ((x0 + pad) + (x0 + width - pad)) // 2, ((z0 + pad) + (z0 + depth - pad)) // 2
    for side in [s for s in SIDES if s in set(gate_sides)]:
        candidates = []
        for index, rect in enumerate(rects.values()):
            out = {"north": rect.z, "east": -rect.x1, "south": -rect.z1, "west": rect.x}[side]
            centre = middle[0] if side in ("north", "south") else middle[1]
            for stretch in free_runs[(index, side)]:
                usable = [
                    cell
                    for cell in stretch[GATE_KEEP + GATE_HALF : len(stretch) - GATE_KEEP - GATE_HALF]
                    if cell in walk and known.get(cell) is not None
                ]
                if not usable:
                    continue
                target = _along(stretch[len(stretch) // 2], side)
                cell = min(usable, key=lambda c: (abs(_along(c, side) - target), _along(c, side)))
                candidates.append((out, abs(_along(cell, side) - centre), -len(stretch), index, cell))
        if not candidates:
            continue
        _, _, _, index, cell = min(candidates)
        line.gates.append(TownGate(district=keys[index], side=side, cell=cell))
        inward = _INWARD[side]
        for along in range(-GATE_HALF, GATE_HALF + 1):
            for deep in range(THICKNESS):
                at = _moved(cell, side, along)
                gate_cells.add((at[0] + inward[0] * deep, at[1] + inward[1] * deep))
    if not line.gates:
        line.notes.append("the wall has no gate: no side of the town has a dry stretch of wall long enough for one")

    # ---- the pieces, each district's in its plan's order: towers, then stretches.
    def column(cell: tuple[int, int], top: int, part: str) -> WallColumn:
        return WallColumn(cell[0], cell[1], top, "gate" if cell in gate_cells else part)

    def piece(index: int, key: str, part: str, columns: list[WallColumn], under: list[tuple[int, int]]) -> None:
        if not columns:
            return
        grounds = [known[cell] for cell in under if known.get(cell) is not None]
        lowest = min(grounds) if grounds else min(c.top for c in columns) - style.height
        line.pieces.append(WallPiece(district=keys[index], key=key, part=part, columns=tuple(columns), ground=int(lowest)))

    for index in range(len(keys)):
        for number, (owner_index, name, square) in enumerate(towers):
            if owner_index != index:
                continue
            standing = [cell for cell in square if cell in walk]
            if not standing:
                continue
            platform = max(walk[cell] for cell in standing) + TOWER_RISE
            lows = (min(c[0] for c in square), min(c[1] for c in square))
            highs = (max(c[0] for c in square), max(c[1] for c in square))
            columns = []
            for cell in sorted(standing):
                rim = cell[0] in (lows[0], highs[0]) or cell[1] in (lows[1], highs[1])
                merlon = rim and (cell[0] - lows[0] + cell[1] - lows[1]) % 2 == 0
                columns.append(column(cell, platform + int(rim) + int(merlon), "tower"))
            piece(index, name, "tower", columns, standing)
        for number, (owner_index, _side, name, _stretch) in enumerate(seeds):
            if owner_index != index:
                continue
            mine = sorted(cell for cell, at in member.items() if at == number and cell in walk)
            columns = []
            for cell in mine:
                if is_edge(cell):
                    columns.append(column(cell, walk[cell] + 1 + int((cell[0] + cell[1]) % 2 == 0), "parapet"))
                else:
                    columns.append(column(cell, walk[cell], "walk"))
            piece(index, name, "stretch", columns, mine)

    line.length = sum(1 for cell in member if is_edge(cell) and cell in walk) + sum(
        1 for cell in taken if is_edge(cell) and cell in walk
    )
    if line.wet:
        line.notes.append(
            f"{line.wet} cells of the wall's line are water: the wall stops at the bank there, with a tower, and the"
            " town is open to the water"
        )
    return line


def _side_cells(rect: Rect, side: str) -> list[tuple[int, int]]:
    """A district's outermost row on one side, in the order of its coordinate along the edge."""
    if side == "north":
        return [(x, rect.z) for x in range(rect.x, rect.x1)]
    if side == "south":
        return [(x, rect.z1 - 1) for x in range(rect.x, rect.x1)]
    if side == "west":
        return [(rect.x, z) for z in range(rect.z, rect.z1)]
    return [(rect.x1 - 1, z) for z in range(rect.z, rect.z1)]


def _along(cell: tuple[int, int], side: str) -> int:
    return cell[0] if side in ("north", "south") else cell[1]


def _moved(cell: tuple[int, int], side: str, steps: int) -> tuple[int, int]:
    return (cell[0] + steps, cell[1]) if side in ("north", "south") else (cell[0], cell[1] + steps)


def _open_ground(free: np.ndarray) -> np.ndarray:
    """The cells of ``free`` reached from the grid's corner by steps across an edge: the ground outside the town.

    Ground the districts enclose (a ring of districts round a field) is not
    reached, so the wall runs round the town and not round its courtyard.
    """
    reached = np.zeros(free.shape, dtype=bool)
    reached[0, 0] = True
    queue = deque([(0, 0)])
    width, depth = free.shape
    while queue:
        x, z = queue.popleft()
        for nx, nz in ((x + 1, z), (x - 1, z), (x, z + 1), (x, z - 1)):
            if 0 <= nx < width and 0 <= nz < depth and free[nx, nz] and not reached[nx, nz]:
                reached[nx, nz] = True
                queue.append((nx, nz))
    return reached


def _grown(mask: np.ndarray) -> np.ndarray:
    """``mask`` and every cell that touches it, across an edge or a corner."""
    padded = np.pad(mask, 1)
    grown = np.zeros(mask.shape, dtype=bool)
    for dx in (0, 1, 2):
        for dz in (0, 1, 2):
            grown |= padded[dx : dx + mask.shape[0], dz : dz + mask.shape[1]]
    return grown


def _read_through(grounds: Mapping[tuple[int, int], int | None]) -> dict[tuple[int, int], int | None]:
    """``grounds`` with every cell nobody has read given the ground of the nearest cell that is read.

    Along the wall, cell to cell across an edge. The piece is raised from the
    ground as it stands when it is built, so this height only places the wall
    walk; a stretch none of whose cells is read stays unknown.
    """
    filled = dict(grounds)
    queue = deque(cell for cell, ground in grounds.items() if ground is not None)
    while queue:
        x, z = queue.popleft()
        for near in ((x + 1, z), (x - 1, z), (x, z + 1), (x, z - 1)):
            if near in filled and filled[near] is None:
                filled[near] = filled[(x, z)]
                queue.append(near)
    return filled


def _walks(grounds: Mapping[tuple[int, int], int | None], height: int) -> dict[tuple[int, int], int]:
    """The wall walk's height in every cell: ``height`` above its ground, in steps of one.

    The lowest heights for which both hold: no cell's walk is under its own
    ground plus ``height``, and no two cells that share an edge differ by more
    than one. Where the ground jumps, the higher cell sets its neighbours', one
    block less a cell. A cell whose ground is not known gets none.
    """
    walk: dict[tuple[int, int], int] = {}
    queue: list[tuple[int, int, int]] = []
    for cell, ground in grounds.items():
        if ground is not None:
            heapq.heappush(queue, (-(int(ground) + height), cell[0], cell[1]))
    while queue:
        negative, x, z = heapq.heappop(queue)
        level = -negative
        if (x, z) in walk:
            continue
        walk[(x, z)] = level
        for near in ((x + 1, z), (x - 1, z), (x, z + 1), (x, z - 1)):
            if near in grounds and near not in walk:
                heapq.heappush(queue, (-(level - 1), near[0], near[1]))
    return walk


# ------------------------------------------------- the ground the wall is given


def reserve_ground(terrain: Terrain, *, ring: int = RING) -> Terrain:
    """A district's survey with the ground along its edge marked as nobody's to reshape.

    The wall's line is known only when every district stands, so a district of
    a walled town leaves the whole ring free: its roads keep off it (a road
    runs only over ground the survey calls editable, across its whole width)
    and a building's earthwork ends at it. :func:`open_ground` lets a main
    street through to a gate.
    """
    editable = np.array(terrain.road_editable, dtype=bool, copy=True)
    if min(editable.shape) > 2 * ring:
        editable[:ring, :] = False
        editable[-ring:, :] = False
        editable[:, :ring] = False
        editable[:, -ring:] = False
    return replace(terrain, editable=editable)


def open_ground(
    terrain: Terrain,
    gates: Iterable[tuple[tuple[int, int], str]],
    *,
    half: int,
    ring: int = RING,
) -> Terrain:
    """``terrain`` with the ring opened at each gate ``(cell, side)``: a street's width, straight in from the edge."""
    editable = np.array(terrain.road_editable, dtype=bool, copy=True)
    for cell, side in gates:
        inward = _INWARD[side]
        for along in range(-half, half + 1):
            at = _moved(cell, side, along)
            for deep in range(ring):
                grid = terrain.to_grid((at[0] + inward[0] * deep, at[1] + inward[1] * deep))
                if terrain.contains(grid):
                    editable[grid] = bool(terrain.known[grid])
    return replace(terrain, editable=editable)


__all__ = [
    "BORDER",
    "GATE_HALF",
    "MAX_HEIGHT",
    "MIN_HEIGHT",
    "PIECE",
    "RING",
    "THICKNESS",
    "TOWER",
    "TOWER_RISE",
    "TownGate",
    "WallColumn",
    "WallLine",
    "WallPiece",
    "WallStyle",
    "lay_wall",
    "open_ground",
    "outer_sides",
    "reserve_ground",
    "validate_wall",
]
