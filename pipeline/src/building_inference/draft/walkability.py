"""Where a player can walk in a drafted building (ct25), and the rooms nobody can enter (ct27).

Nothing on this side knew what walking is: the staircase finisher of ct18 asked
whether a block "supports a block above", and a flight with the upper floor
over its foot passed for one against a wall. This module reads a finished
volume the way a survival player meets it:

* a *standing cell* is two free cells over something to stand on (a floor, a
  stair, a slab; a ladder holds one too);
* from a standing cell one walks to the next one on the same level, one block
  up or one down (a stair, a slab, a block to jump on: three free cells on the
  lower side, because the head is still over the lower cell while the feet
  come up), and up and down a ladder;
* a door, a fence gate and a trapdoor open, so they are free; a carpet, a bed,
  a lantern on the floor are walked over.

Flooded from where the building is entered (the entrance the planner fixed,
and every standing cell on the edge of the box at ground level: outside the
box is the street), what is left is what nobody reaches. Not all of it is a
room (:func:`unreached_spaces`); a room gets a doorway where a wall is plain
enough for one, and is a fault where none is (:func:`open_rooms`).

It names no block a draft may use. The one table is the game's: which blocks
have no collision box at all (``block_state_table.NO_COLLISION``, generated).
Everything else is by the name's ending, as in :mod:`block_rules`, and a block
nobody knows is a solid block.
"""
from __future__ import annotations

from collections import deque
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from functools import lru_cache

import numpy as np

from building_inference.draft.block_state_table import NO_COLLISION

Cell = tuple[int, int, int]

#: What opens for a player: free to walk through, nothing to stand on.
_OPENS = ("_door", "_fence_gate")
#: Low things with a collision box one steps over or onto without noticing.
_WALKED_OVER = ("_carpet", "_bed", "_candle", "_head", "_skull")
_WALKED_OVER_EXACT = frozenset(
    {"lantern", "soul_lantern", "candle", "flower_pot", "lily_pad", "repeater", "comparator", "sea_pickle", "turtle_egg"}
)
#: In the way, and nothing to stand on: one and a half blocks high, or a thin post.
_BARRIERS = ("_fence", "_wall", "_pane", "_bars", "_chain", "_rod")
_BARRIERS_EXACT = frozenset({"iron_bars", "chain", "lava"})
_LADDERS = frozenset({"ladder", "vine", "scaffolding"})

_HORIZONTAL: tuple[tuple[int, int], ...] = ((1, 0), (-1, 0), (0, 1), (0, -1))


@lru_cache(maxsize=4096)
def walk_class(name: str) -> tuple[bool, bool, bool]:
    """``(free, floor, ladder)`` of a block: a body can be in its cell, one stands on it, one climbs it."""
    block = name.split("[", 1)[0].strip()
    namespace, separator, path = block.partition(":")
    if separator and namespace != "minecraft":
        return (False, True, False)
    path = path if separator else block
    if path in _LADDERS or path.endswith(("_vines", "_vines_plant")):
        return (True, path == "scaffolding", True)
    if path in _BARRIERS_EXACT:
        return (False, False, False)
    if path in NO_COLLISION or path.endswith(_OPENS):
        return (True, False, False)
    if path.endswith("_trapdoor"):
        # Opens like a door; shut, it is a floor (the hatch over a ladder). `classify` reads `open`.
        return (True, True, False)
    if path in _WALKED_OVER_EXACT or path.endswith(_WALKED_OVER) or path.startswith("potted_"):
        return (True, False, False)
    if path.endswith(_BARRIERS):
        return (False, False, False)
    return (False, True, False)


@dataclass(frozen=True)
class WalkCells:
    """A volume as a player meets it; all arrays ``(X, Y, Z)`` of bool."""

    free: np.ndarray
    floor: np.ndarray
    ladder: np.ndarray

    @property
    def shape(self) -> Cell:
        return tuple(int(v) for v in self.free.shape)  # type: ignore[return-value]

    def is_free(self, x: int, y: int, z: int) -> bool:
        """Free for a body. Above the box is the sky; beside and below it nothing is known: not free."""
        size_x, size_y, size_z = self.free.shape
        if not (0 <= x < size_x and 0 <= z < size_z) or y < 0:
            return False
        return y >= size_y or bool(self.free[x, y, z])

    def standing(self) -> np.ndarray:
        """The cells a player's feet can be in: free, free above, and held from below or by a ladder."""
        head = np.ones_like(self.free)
        head[:, :-1, :] = self.free[:, 1:, :]
        # Under the box is the ground the building stands on.
        held = np.ones_like(self.free)
        held[:, 1:, :] = self.floor[:, :-1, :] | self.ladder[:, :-1, :]
        return self.free & head & (held | self.ladder)


def classify(blocks: np.ndarray, states: np.ndarray | None = None) -> WalkCells:
    """Block names (and their states, for a trapdoor's ``open``) as :class:`WalkCells`."""
    names, inverse = np.unique(np.asarray(blocks, dtype=object).astype(str), return_inverse=True)
    inverse = inverse.reshape(blocks.shape)
    table = np.asarray([walk_class(str(name)) for name in names], dtype=bool).reshape(len(names), 3)
    free, floor, ladder = (table[:, column][inverse] for column in range(3))
    if states is not None:
        hatches = np.asarray([str(name).split("[", 1)[0].endswith("_trapdoor") for name in names], dtype=bool)[inverse]
        for position in zip(*np.nonzero(hatches), strict=True):
            if "open=true" in tuple(states[position] or ()):
                floor[position] = False
    return WalkCells(free=free, floor=floor, ladder=ladder)


def steps(cells: WalkCells, standing: np.ndarray, cell: Cell) -> Iterator[Cell]:
    """The standing cells one move away from ``cell``."""
    x, y, z = cell
    size_x, size_y, size_z = standing.shape
    for dx, dz in _HORIZONTAL:
        nx, nz = x + dx, z + dz
        if not (0 <= nx < size_x and 0 <= nz < size_z):
            continue
        if standing[nx, y, nz]:
            yield (nx, y, nz)
        # One up: the head is over this cell still while the feet come up. One down: the same, seen from below.
        if y + 1 < size_y and standing[nx, y + 1, nz] and cells.is_free(x, y + 2, z):
            yield (nx, y + 1, nz)
        if y >= 1 and standing[nx, y - 1, nz] and cells.is_free(nx, y + 1, nz):
            yield (nx, y - 1, nz)
    if y + 1 < size_y and cells.ladder[x, y, z] and standing[x, y + 1, z]:
        yield (x, y + 1, z)
    if y >= 1 and cells.ladder[x, y - 1, z] and standing[x, y - 1, z]:
        yield (x, y - 1, z)


def flood(cells: WalkCells, standing: np.ndarray, starts: Iterable[Cell], within: np.ndarray | None = None) -> np.ndarray:
    """Every standing cell one can walk to from ``starts`` (through ``within`` only, when given)."""
    reached = np.zeros(standing.shape, dtype=bool)
    queue: deque[Cell] = deque()
    for start in starts:
        if standing[start] and not reached[start] and (within is None or within[start]):
            reached[start] = True
            queue.append(start)
    while queue:
        cell = queue.popleft()
        for other in steps(cells, standing, cell):
            if not reached[other] and (within is None or within[other]):
                reached[other] = True
                queue.append(other)
    return reached


def entries(standing: np.ndarray, grade_y: int | None, entrance: tuple[str, int] | None) -> list[Cell]:
    """Where a building is entered: the planner's entrance, and the edge of the box at ground level.

    Outside the box is the town: a path, a yard, the street. A standing cell on the box's edge
    with its feet on the ground (a block up or down: the ground is graded, not flat) is a way in
    whoever drew it, a back door as much as the front one. With no grade the build stands on y 0.
    """
    size_x, size_y, size_z = standing.shape
    feet = (0 if grade_y is None else int(grade_y)) + 1
    found: list[Cell] = []
    if entrance is not None:
        side, offset = entrance[0], int(entrance[1])
        column = {
            "north": (offset, 0),
            "south": (offset, size_z - 1),
            "west": (0, offset),
            "east": (size_x - 1, offset),
        }.get(str(side))
        if column is not None and 0 <= column[0] < size_x and 0 <= column[1] < size_z and 0 <= feet < size_y:
            found.append((column[0], feet, column[1]))
    for y in range(max(feet - 1, 0), min(feet + 1, size_y - 1) + 1):
        level = standing[:, y, :]
        for x, z in zip(*np.nonzero(level), strict=True):
            if x in (0, size_x - 1) or z in (0, size_z - 1):
                found.append((int(x), y, int(z)))
    return found


def reach(cells: WalkCells, grade_y: int | None, entrance: tuple[str, int] | None) -> tuple[np.ndarray, np.ndarray]:
    """``(standing, reached)`` of a building entered from its entrance and from the street."""
    standing = cells.standing()
    return standing, flood(cells, standing, entries(standing, grade_y, entrance))


# ---------------------------------------------------------------------------
# ct27: the spaces the flood does not reach, and which of them are rooms


#: A room has floor for more than a cupboard: six standing cells with a two-by-two among them, a
#: 2 x 3. Smaller, or one cell wide all along, it is a cavity: the slot behind a chimney, the gap
#: between two walls, a strip under the eaves (167 such in the 230 stored buildings, the largest
#: with a two-by-two 5 cells; the smallest spaces that are rooms by this rule are closets of 6).
MIN_ROOM_CELLS = 6
#: A roof void: this share of its edge is where the roof comes down to less than standing height
#: (low overhead with the sky over what is in the way). A room under a roof has walls first and
#: the slope above them. Of the castle town's unreached spaces no room that nobody furnished has
#: an eave at all, and its 32 voids have 0.26 of their edge or more as eaves; the 53 voids of the
#: 177 buildings before have 0.33 or more.
ROOF_VOID_EAVES = 0.25
#: A ledge: this share of its edge is open to a drop, onto a floor one can reach, of two cells
#: or less: a dais, a table, a counter one would need a step up to. Higher than that over the
#: floor it is a gallery, an upper floor no stair reaches.
LEDGE_OPEN = 0.3
LEDGE_DROP = 2


@dataclass(frozen=True)
class Space:
    """A connected set of standing cells nobody reaches, and what kind of place it is."""

    cells: tuple[Cell, ...]
    #: Its box, the head's cells included: what a message names.
    low: Cell
    high: Cell
    #: "room", or why it is none: "outdoors", "cavity", "roof void", "ledge".
    kind: str

    @property
    def is_room(self) -> bool:
        return self.kind == "room"

    def box(self) -> str:
        return f"min {list(self.low)} max {list(self.high)}"


def unreached_spaces(
    cells: WalkCells, standing: np.ndarray, reached: np.ndarray, blocks: np.ndarray
) -> list[Space]:
    """What the flood left, piece by piece, largest first.

    Not every such piece is a room somebody was shut out of, and a fault for each would send
    every gabled house to the repair. A room is **indoors** (most of it has the building over
    it: a flat roof and a tower's top are walked on and are none); has a **floor two by two**
    somewhere and :data:`MIN_ROOM_CELLS` cells of it (a chimney, the slot behind a stair, the
    cavity between two walls are narrower); is **no roof void**: the space between a ceiling and
    the roof has the roof's slope for much of its edge, and counts only when the draft put
    something in it or a window in its wall; and is **no ledge**: the top of a dais or a table
    is open to the room it stands in.
    """
    size_x, size_y, size_z = standing.shape
    left = standing & ~reached
    # Per cell: something not free over it, anywhere up to the top of the box.
    roofed = np.zeros(standing.shape, dtype=bool)
    over = np.zeros((size_x, size_z), dtype=bool)
    for y in range(size_y - 1, -1, -1):
        roofed[:, y, :] = over
        over = over | ~cells.free[:, y, :]

    spaces: list[Space] = []
    seen = np.zeros(standing.shape, dtype=bool)
    for position in zip(*np.nonzero(left), strict=True):
        start = (int(position[0]), int(position[1]), int(position[2]))
        if seen[start]:
            continue
        piece = flood(cells, standing, [start], within=left)
        seen |= piece
        members = [(int(x), int(y), int(z)) for x, y, z in np.argwhere(piece)]
        low = (min(c[0] for c in members), min(c[1] for c in members), min(c[2] for c in members))
        high = (max(c[0] for c in members), min(max(c[1] for c in members) + 1, size_y - 1), max(c[2] for c in members))
        spaces.append(Space(tuple(members), low, high, _kind(cells, standing, reached, blocks, piece, members, roofed)))
    spaces.sort(key=lambda space: (-len(space.cells), space.low))
    return spaces


def _kind(cells, standing, reached, blocks, piece, members, roofed) -> str:
    size_x, size_y, size_z = standing.shape
    if sum(1 for cell in members if roofed[cell]) * 2 < len(members):
        return "outdoors"
    square = any(
        x + 1 < size_x and z + 1 < size_z and piece[x + 1, y, z] and piece[x, y, z + 1] and piece[x + 1, y, z + 1]
        for x, y, z in members
    )
    if len(members) < MIN_ROOM_CELLS or not square:
        return "cavity"
    walls = eaves = opens = 0
    low_drops = 0
    furnished = False
    for x, y, z in members:
        for up in (0, 1):
            if y + up < size_y and str(blocks[x, y + up, z]) != "minecraft:air":
                furnished = True  # a torch, a carpet, a bed: somebody meant this for a room
        for dx, dz in _HORIZONTAL:
            nx, nz = x + dx, z + dz
            if not (0 <= nx < size_x and 0 <= nz < size_z):
                walls += 1
                continue
            if any(0 <= level < size_y and piece[nx, level, nz] for level in (y - 1, y, y + 1)):
                continue
            feet, head = cells.is_free(nx, y, nz), cells.is_free(nx, y + 1, nz)
            if feet and head:
                opens += 1
                for below in range(y - 1, max(y - 1 - LEDGE_DROP, -1), -1):
                    if reached[nx, below, nz]:
                        low_drops += 1
                        break
                    if not cells.free[nx, below, nz]:
                        break
            elif feet:
                # Low overhead. The roof's slope when the sky is over what is in the way; under a
                # ceiling it is a shelf, a cupboard on the wall, the underside of a stair: wall.
                if roofed[nx, y + 1, nz]:
                    walls += 1
                else:
                    eaves += 1
            elif head:
                # One cell high and free over it: a tie beam across a roof void, a counter, a
                # railing. Neither wall nor slope, and counted as neither (the carpenter's shop
                # of 2026-12-01: a void cut into strips by its beams, each strip "walled").
                continue
            else:
                walls += 1
                if any(0 <= level < size_y and "glass" in str(blocks[nx, level, nz]) for level in (y, y + 1)):
                    furnished = True  # a window in its wall
    edge = max(walls + eaves + opens, 1)
    if eaves / edge >= ROOF_VOID_EAVES and not furnished:
        return "roof void"
    if opens / edge > LEDGE_OPEN and low_drops:
        return "ledge"
    return "room"


# ---------------------------------------------------------------------------
# ct29: a storey one cell high


@dataclass(frozen=True)
class LowRoom:
    """Floor of a room's size with one free cell over it: nobody can stand in it."""

    cells: tuple[Cell, ...]
    low: Cell
    high: Cell
    #: The cells of ceiling over it that may be taken out: each has the building over it (it is
    #: not the roof's skin). Empty when nothing may: no such cell, or a room stands on the ceiling.
    ceiling: tuple[Cell, ...] = ()

    @property
    def can_be_raised(self) -> bool:
        return bool(self.ceiling)

    def box(self) -> str:
        return f"min {list(self.low)} max {list(self.high)}"


def _is_light(name: str) -> bool:
    path = name.split("[", 1)[0].split(":", 1)[-1]
    return path.endswith(("torch", "lantern", "candle", "_rod")) or path in {"glowstone", "shroomlight"}


def low_rooms(
    cells: WalkCells,
    standing: np.ndarray,
    reached: np.ndarray,
    blocks: np.ndarray,
    grade_y: int | None,
    rooms_above: frozenset[Cell] = frozenset(),
) -> list[LowRoom]:
    """The storeys one cell high that somebody meant to be entered, largest first.

    The owner, 2026-12-01: "also there are sometimes problems with the room height, that it is
    only 1 block; it should always be at least 2". A floor, one free cell, the next slab: 7 of the
    castle town's 53 buildings have a storey like that, most of them an upper floor with beds in
    it and a staircase leading up to it.

    A low cell has a floor under it, is free, and has something over it. Connected on one level,
    of a room's size (:data:`MIN_ROOM_CELLS`, with a two-by-two), such cells are a low room when

    * they are **not the space under a ledge**: a table, a gallery, a jetty, open to the room it
      stands in for more than :data:`LEDGE_OPEN` of its edge; and
    * somebody **meant them to be entered**. Low space is what the top of every building is made
      of: the void under a flat ridge, between a ceiling and the roof's first layer (31 of the
      53 buildings have such a piece, of a room's size, 49 pieces in all). What tells a low room
      from it is not its shape but a sign of use: **a way to it** (a standing cell beside it on
      its level: the stairwell a flight comes up in, a doorway), **something in it that is no
      lamp** (a bed, a chest, a carpet), or its being **the level of the entrance**; and every
      other low piece on the level of such a room is the same storey behind a partition. A
      window in its wall and a lantern under its ceiling are no such sign: a gable has windows
      up to its top, and an `attach` over the whole height hangs a lantern in every void. The
      low edge of an attic is none either way: under a slope it is one cell wide and has no
      two-by-two, and where the middle of the attic has two cells it is that middle one stands in.

    ``ceiling``: the cells over it that may be taken out, see :class:`LowRoom`.
    """
    size_x, size_y, size_z = standing.shape
    entrance_level = (0 if grade_y is None else int(grade_y)) + 1
    held = np.ones_like(cells.free)
    held[:, 1:, :] = cells.floor[:, :-1, :]
    covered = np.zeros_like(cells.free)
    covered[:, :-1, :] = ~cells.free[:, 1:, :]
    low = cells.free & held & covered
    roofed = np.zeros(standing.shape, dtype=bool)
    over = np.zeros((size_x, size_z), dtype=bool)
    for y in range(size_y - 1, -1, -1):
        roofed[:, y, :] = over
        over = over | ~cells.free[:, y, :]

    pieces: list[tuple[list[Cell], bool]] = []
    seen = np.zeros(standing.shape, dtype=bool)
    for position in zip(*np.nonzero(low), strict=True):
        start = (int(position[0]), int(position[1]), int(position[2]))
        if seen[start]:
            continue
        seen[start] = True
        members, queue = [start], deque([start])
        while queue:
            x, y, z = queue.popleft()
            for dx, dz in _HORIZONTAL:
                other = (x + dx, y, z + dz)
                if 0 <= other[0] < size_x and 0 <= other[2] < size_z and low[other] and not seen[other]:
                    seen[other] = True
                    members.append(other)
                    queue.append(other)
        inside = set(members)
        if len(members) < MIN_ROOM_CELLS or not any(
            (x + 1, y, z) in inside and (x, y, z + 1) in inside and (x + 1, y, z + 1) in inside for x, y, z in members
        ):
            continue
        opens = walls = 0
        meant = members[0][1] == entrance_level
        for x, y, z in members:
            name = str(blocks[x, y, z])
            meant = meant or (name != "minecraft:air" and not _is_light(name))
            for dx, dz in _HORIZONTAL:
                other = (x + dx, y, z + dz)
                if other in inside:
                    continue
                if 0 <= other[0] < size_x and 0 <= other[2] < size_z and standing[other]:
                    opens += 1
                else:
                    walls += 1
        if opens / max(opens + walls, 1) > LEDGE_OPEN:
            continue
        pieces.append((members, meant or opens > 0))

    levels = {members[0][1] for members, meant in pieces if meant}
    found: list[LowRoom] = []
    for members, _ in pieces:
        if members[0][1] not in levels:
            continue
        on_a_room = any(
            y + 2 < size_y and standing[x, y + 2, z] and (reached[x, y + 2, z] or (x, y + 2, z) in rooms_above)
            for x, y, z in members
        )
        ceiling: tuple[Cell, ...] = ()
        if not on_a_room:
            over_it = {(x, y + 1, z) for x, y, z in members if roofed[x, y + 1, z]}
            # The rest of the slab goes with it: over what stands in the room (a chest, a low
            # partition) and over the stairwell, or pieces of it would hang in the air. A slab's
            # cell has free space on top of it; where a wall goes on up the slab ends.
            queue = deque(over_it)
            while queue:
                x, y, z = queue.popleft()
                for dx, dz in _HORIZONTAL:
                    cell = (x + dx, y, z + dz)
                    if cell in over_it or not (0 <= cell[0] < size_x and 0 <= cell[2] < size_z):
                        continue
                    if cells.free[cell] or not roofed[cell] or not cells.is_free(cell[0], y + 1, cell[2]):
                        continue
                    over_it.add(cell)
                    queue.append(cell)
            ceiling = tuple(sorted(over_it))
        low_corner = (min(c[0] for c in members), members[0][1], min(c[2] for c in members))
        high_corner = (max(c[0] for c in members), members[0][1], max(c[2] for c in members))
        found.append(LowRoom(tuple(members), low_corner, high_corner, ceiling))
    found.sort(key=lambda room: (-len(room.cells), room.low))
    return found


# ---------------------------------------------------------------------------
# ct27: a doorway where a room has none


#: Doorways one building is given at most; a draft that needs more is not mended into shape.
MAX_DOORWAYS = 12
#: Full blocks that are furniture, not wall: a doorway is not cut through a row of them.
_FURNITURE = frozenset(
    {
        "bookshelf", "chiseled_bookshelf", "barrel", "crafting_table", "furnace", "blast_furnace", "smoker",
        "loom", "cartography_table", "fletching_table", "smithing_table", "jukebox", "note_block", "composter",
        "dispenser", "dropper", "observer", "piston", "sticky_piston", "beehive", "bee_nest", "target",
        "lodestone", "spawner", "tnt",
    }
)


@dataclass(frozen=True)
class RoomReport:
    """What :func:`open_rooms` did and what it could not do, one line each."""

    notes: tuple[str, ...] = ()
    faults: tuple[str, ...] = ()
    #: The rooms the faults are of, in their order: the storeys too low to stand in, then the
    #: rooms nobody reaches.
    rooms: tuple[Space | LowRoom, ...] = ()


def draft_cells(blocks: np.ndarray, states: np.ndarray | None, written: np.ndarray | None, grade_y: int | None) -> WalkCells:
    """A rasterized draft as a player will meet it once it stands in the world.

    What the draft did not write is the world's: air above the grade, since the site is cleared
    and levelled to it, and ground at the grade and below it.
    """
    cells = classify(blocks, states)
    if written is None:
        return cells
    ground = ~np.asarray(written, dtype=bool)
    ground[:, (0 if grade_y is None else int(grade_y)) + 1 :, :] = False
    return WalkCells(free=cells.free & ~ground, floor=cells.floor | ground, ladder=cells.ladder & ~ground)


def open_rooms(
    blocks: np.ndarray,
    states: np.ndarray,
    written: np.ndarray | None,
    *,
    grade_y: int | None,
    entrance: tuple[str, int] | None,
) -> RoomReport:
    """A doorway for every room nobody can enter that has a plain place for one; the rest are faults.

    The castle town of 2026-12-01: 14 of 53 buildings have a room behind walls without an
    opening, 6 of them a whole wing of an L or a U. Asked of the finished
    draft, after its entrance is cut: flooded from the entrance and the street, every room
    (:func:`unreached_spaces`) left over is given a doorway, one wide and two high, where a wall
    one cell thick stands between it and a place one reaches on the same level
    (:func:`_doorway` says which wall cells qualify). After each doorway the building is flooded
    again, so a row of rooms opens one into the next. A room with no such wall (an upper floor
    no stair reaches, a wall two thick) is a fault with its box: the first reply goes to the
    repair with it, and the repair's reply is built and the fault logged.

    Changes ``blocks``, ``states`` and ``written`` in place.
    """
    notes: list[str] = []
    rooms: list[Space] = []
    # ct29, first: a storey one cell high is given the roof space over it where that is nobody's
    # room, by taking its ceiling out; then it is a room like any other and is walked to below.
    too_low: list[LowRoom] = []
    for _ in range(MAX_DOORWAYS):
        cells = draft_cells(blocks, states, written, grade_y)
        standing, reached = reach(cells, grade_y, entrance)
        if not reached.any():
            return RoomReport()
        above = frozenset(
            cell for space in unreached_spaces(cells, standing, reached, blocks) if space.is_room for cell in space.cells
        )
        too_low = low_rooms(cells, standing, reached, blocks, grade_y, above)
        room = next((room for room in too_low if room.can_be_raised), None)
        if room is None:
            break
        for cell in room.ceiling:
            blocks[cell] = "minecraft:air"
            states[cell] = ()
            if written is not None:
                written[cell] = True
        notes.append(
            f"the ceiling over the storey in box {room.box()} is taken out ({len(room.ceiling)} cells): "
            "it was one cell high, and has the roof space over it now"
        )
    for _ in range(MAX_DOORWAYS + 1):
        cells = draft_cells(blocks, states, written, grade_y)
        standing, reached = reach(cells, grade_y, entrance)
        if not reached.any():
            # Nowhere to begin: no opening in the box's edge and no entrance there. Nothing to say.
            return RoomReport(tuple(notes))
        rooms = [space for space in unreached_spaces(cells, standing, reached, blocks) if space.is_room]
        opened = False
        if len(notes) < MAX_DOORWAYS:
            for room in rooms:
                door = _doorway(room, cells, reached, blocks, states)
                if door is None:
                    continue
                for cell in door:
                    blocks[cell] = "minecraft:air"
                    states[cell] = ()
                    if written is not None:
                        written[cell] = True
                notes.append(f"a doorway is opened at {list(door[0])} into the room in box {room.box()}, it had none")
                opened = True
                break
        if not opened:
            break
    faults = tuple(
        f"interior: the storey in box {room.box()} is one cell high ({len(room.cells)} cells of floor): a room needs "
        "two free cells over its floor. Raise its ceiling or the roof over it by a cell, or lower its floor"
        for room in too_low
    ) + tuple(
        f"interior: nobody can get into the room in box {room.box()} ({len(room.cells)} cells of floor): no doorway, "
        "stair or ladder leads to it. Open a doorway two cells high in one of its walls to a room one reaches, "
        'or lead a "staircase" or a ladder to its floor'
        for room in rooms
    )
    return RoomReport(tuple(notes), faults, (*too_low, *rooms))


def _plain_wall(blocks: np.ndarray, states: np.ndarray, cell: Cell) -> bool:
    """A full block of wall: no window, no stair or slab, no piece of furniture."""
    from building_inference.draft.block_rules import is_full_block

    name = str(blocks[cell]).split("[", 1)[0]
    path = name.split(":", 1)[-1]
    return is_full_block(name, tuple(states[cell] or ())) and "glass" not in path and path not in _FURNITURE


def _rail(blocks: np.ndarray, cell: Cell) -> bool:
    """A fence or a wall block (`cobblestone_wall`): a pen's or a stall's side, with no gate in it."""
    path = str(blocks[cell]).split("[", 1)[0].split(":", 1)[-1]
    return path.endswith(("_fence", "_wall"))


def _doorway(room: Space, cells: WalkCells, reached: np.ndarray, blocks: np.ndarray, states: np.ndarray) -> tuple[Cell, Cell] | None:
    """The two wall cells to take out for a doorway into ``room``, or ``None`` when no wall is plain enough.

    A wall cell qualifies when the room is on one side of it and a reached standing cell on the
    other, on the same level; it and the cell over it are plain wall; there is a lintel over the
    two (a wall three high, not a cupboard) and a floor under them; and wall stands beside it on
    both sides, both cells high: an opening one wide between two jambs, away from a corner and
    from the next opening. Among those: a doorway to indoors before one to a yard, one with
    nothing hanging or standing in the two cells on either side of it (a torch, a bed, a stair)
    before one with, plain jambs before a window's edge, and then the middle of the wall.

    A fence qualifies as well (the farmhouse of 2026-11-30, a row of fence from wall to wall
    with no gate): the fence's cell, with nothing or more fence over it and fence or wall beside
    it. A counter, a row of slabs, a pane or bars do not: what the draft meant there is not
    plain, and the room goes to the model.
    """
    size_x, size_y, size_z = reached.shape

    def inside(cell: Cell) -> bool:
        return 0 <= cell[0] < size_x and 0 <= cell[1] < size_y and 0 <= cell[2] < size_z

    def roofed(cell: Cell) -> bool:
        return any(not cells.free[cell[0], y, cell[2]] for y in range(cell[1] + 2, size_y))

    def empty(cell: Cell) -> bool:
        return all(not inside(c) or str(blocks[c]) == "minecraft:air" for c in (cell, (cell[0], cell[1] + 1, cell[2])))

    candidates: list[tuple[tuple[int, int, int], Cell]] = []
    for x, y, z in room.cells:
        for dx, dz in _HORIZONTAL:
            wall, other = (x + dx, y, z + dz), (x + 2 * dx, y, z + 2 * dz)
            over, lintel = (wall[0], y + 1, wall[2]), (wall[0], y + 2, wall[2])
            if not inside(other) or not reached[other] or not inside(over):
                continue
            if y >= 1 and not cells.floor[wall[0], y - 1, wall[2]]:
                continue
            jambs = [(wall[0] + side * dz, level, wall[2] + side * dx) for side in (-1, 1) for level in (y, y + 1)]
            if _rail(blocks, wall):
                if not (cells.free[over] or _rail(blocks, over)):
                    continue
                jambs = jambs[0::2]  # a fence is one cell high: what stands beside it at its own level
            elif not (
                _plain_wall(blocks, states, wall)
                and _plain_wall(blocks, states, over)
                and inside(lintel)
                and not cells.free[lintel]
            ):
                continue
            if not all(inside(jamb) and not cells.free[jamb] for jamb in jambs):
                continue
            score = (
                0 if roofed(other) else 1,
                0 if empty((x, y, z)) and empty(other) else 1,
                0 if all(_plain_wall(blocks, states, jamb) for jamb in jambs) else 1,
            )
            candidates.append((score, wall))
    if not candidates:
        return None
    best = min(score for score, _ in candidates)
    walls = sorted({wall for score, wall in candidates if score == best})
    middle = tuple(sum(wall[axis] for wall in walls) / len(walls) for axis in range(3))
    wall = min(walls, key=lambda cell: (sum((cell[axis] - middle[axis]) ** 2 for axis in range(3)), cell))
    return wall, (wall[0], wall[1] + 1, wall[2])
