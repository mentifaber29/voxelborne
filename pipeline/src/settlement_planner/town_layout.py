"""Where a town's districts lie: rectangles side by side, and the gates between them.

Pure geometry, no model and no world. :mod:`settlement_planner.town` says which
district lies against which and on which side; this module turns that into one
rectangle of ground per district, none overlapping, and into one **gate** per
edge two districts share: a pair of cells facing each other across the edge,
one in each district, that both districts' main streets end at. The streets
meet because the cells touch, not because two plans know of each other.

**The area follows the districts** (the owner, 2026-11-30; w14's rule for a
settlement, one level up). A district's first size is a guess from its number
of buildings; its true size is what its composed buildings need. So a district
has one of three states:

``sketched``
    Placed from its number. It may still move: every call of :func:`lay_out`
    places all sketched districts anew, round what is claimed or fixed.
``claimed``
    Being planned now. It keeps its place and may be resized (:func:`resize`),
    growing only into ground no claimed or fixed district has.
``fixed``
    Its plan is released. Nothing moves it again.

North is -z and east is +x, as everywhere in the planner.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Callable, Iterable

SKETCHED = "sketched"
CLAIMED = "claimed"
FIXED = "fixed"

SIDES: tuple[str, ...] = ("north", "east", "south", "west")
OPPOSITE = {"north": "south", "south": "north", "east": "west", "west": "east"}

#: A district is never under this many blocks a side (the agent's settlement minimum).
SIDE_MIN = 16
#: The first guess of the ground a building takes, its ways and gaps included
#: (the agent's `GROUND_PER_BUILDING`, src/build/packageTools.ts).
GROUND_PER_BUILDING = 21 * 21
#: What a planned building takes besides its footprint, on each ground axis.
PLOT_GAP = 6
#: The share of an area that is ways, shore and ground nobody builds on.
AREA_SLACK = 1.3
#: The least stretch of shared edge a gate is put on: a main street and room beside it.
MIN_GATE = 9
#: A gate keeps this far from the ends of the stretch where the stretch allows it.
GATE_MARGIN = 3
#: How far a rectangle is slid along an edge between two tries.
SLIDE = 4
#: ct22: the most one side of a district may be to the other: what the town call may ask for.
MAX_PROPORTION = 4
#: ct22: a district's long side is never over this. Not taste: its ground is read through the
#: eyes of a site manager who stands in its middle, and a bot's loaded chunks end about 130
#: blocks from it. A longer strip would be planned on ground nobody has read.
LONG_SIDE_MAX = 256


@dataclass(frozen=True)
class Rect:
    """Ground from (x, z) inclusive to (x + w, z + d) exclusive."""

    x: int
    z: int
    w: int
    d: int

    @property
    def x1(self) -> int:
        return self.x + self.w

    @property
    def z1(self) -> int:
        return self.z + self.d

    @property
    def centre(self) -> tuple[int, int]:
        return (self.x + self.w // 2, self.z + self.d // 2)

    def overlaps(self, other: "Rect") -> bool:
        return self.x < other.x1 and other.x < self.x1 and self.z < other.z1 and other.z < self.z1

    def contains(self, cell: tuple[int, int]) -> bool:
        return self.x <= cell[0] < self.x1 and self.z <= cell[1] < self.z1

    def as_list(self) -> list[int]:
        return [self.x, self.z, self.w, self.d]


@dataclass(frozen=True)
class Gate:
    """One end of a joint between two districts: this district's own cell on its edge."""

    to: str
    side: str
    cell: tuple[int, int]

    def mirror(self, owner: str) -> "Gate":
        """The other district's end: the cell across the edge, on its facing side."""
        x, z = self.cell
        across = {"north": (x, z - 1), "south": (x, z + 1), "east": (x + 1, z), "west": (x - 1, z)}[self.side]
        return Gate(to=owner, side=OPPOSITE[self.side], cell=across)


@dataclass
class Slot:
    """A district as the layout sees it."""

    key: str
    #: The side of the square of this district's area; its rectangle is that area in its proportion.
    side_length: int
    near: str | None = None
    side: str | None = None
    state: str = SKETCHED
    rect: Rect | None = None
    gates: list[Gate] = field(default_factory=list)
    #: ct22: east-west to north-south, in small whole numbers: (1, 1) a square, (2, 1) twice as wide as deep.
    proportion: tuple[int, int] = (1, 1)

    @property
    def size(self) -> tuple[int, int]:
        return size_for(self.side_length, self.proportion)

    def gate_to(self, key: str) -> Gate | None:
        return next((g for g in self.gates if g.to == key), None)


# ------------------------------------------------------------------------ sizes


def side_for_count(buildings: int, ground: int | None = None) -> int:
    """The first guess of a square for that many buildings: 47 for five, 133 for forty.

    ``ground`` is the side of the ground one building is given: the density's
    (ct21, :mod:`settlement_planner.density`); None is the normal 21.
    """
    each = GROUND_PER_BUILDING if ground is None else int(ground) * int(ground)
    return max(SIDE_MIN, math.ceil(math.sqrt(max(1, int(buildings)) * each)))


def side_for_sizes(sizes: Iterable[Iterable[int]], gap: int | None = None) -> int:
    """The square the planned buildings need: their footprints with their gaps, and the slack.

    ``gap`` is the density's; None is the normal 6.
    """
    gap = PLOT_GAP if gap is None else int(gap)
    ground = 0
    for size in sizes:
        dims = list(size)
        ground += (int(dims[0]) + gap) * (int(dims[2]) + gap)
    return max(SIDE_MIN, math.ceil(math.sqrt(ground * AREA_SLACK)))


def size_for(side: int, proportion: tuple[int, int] = (1, 1)) -> tuple[int, int]:
    """The rectangle (blocks east-west, north-south) of a square ``side``'s area in a proportion.

    No side under :data:`SIDE_MIN` and none over :data:`LONG_SIDE_MAX`: a strip
    that would be longer is made as long as that and deeper instead, its area kept.
    """
    side = max(SIDE_MIN, int(side))
    east, south = max(1, int(proportion[0])), max(1, int(proportion[1]))
    if east == south:
        return (side, side)
    area = side * side
    width = max(SIDE_MIN, round(side * math.sqrt(east / south)))
    depth = max(SIDE_MIN, math.ceil(area / width))
    if width > LONG_SIDE_MAX:
        width, depth = LONG_SIDE_MAX, math.ceil(area / LONG_SIDE_MAX)
    elif depth > LONG_SIDE_MAX:
        depth = LONG_SIDE_MAX
        width = math.ceil(area / LONG_SIDE_MAX)
    return (width, depth)


def side_for_plots(
    sizes: Iterable[Iterable[int]],
    gap: int | None = None,
    proportion: tuple[int, int] = (1, 1),
    margin: int = 0,
    slack: float = AREA_SLACK,
    ways: int = 0,
    way_width: int = 0,
) -> int:
    """The side (of the square of its area) a district needs for these buildings, the longest of them too.

    :func:`side_for_sizes` reckons with ground: the footprints with their
    gaps. A long building needs more than its share of ground, it needs a
    rectangle that long: a warehouse of 34 fits no district 37 across that
    keeps a border of 3 (ct23). And nothing stands in the border: the ground
    the footprints need is the ground *inside* ``margin`` (ct30: the castle
    town's districts, five blocks of border at a town wall, were each reckoned
    a tenth too small a side and then set anew). So the district is the
    smallest whose rectangle, in its proportion, has that ground left once
    ``margin`` is taken off every edge, and holds the longest footprint each
    way between the margins.

    ``slack`` is the share of ground that is ways and shore; 1 gives the side
    below which the footprints with their gaps cannot stand at all. ``ways``
    main streets ``way_width`` wide are kept free from an edge to the middle
    each (ct30), and that ground is not the buildings' either.
    """
    plots = [list(size) for size in sizes]
    gap = PLOT_GAP if gap is None else int(gap)
    margin = max(0, int(margin))
    ground = sum((int(dims[0]) + gap) * (int(dims[2]) + gap) for dims in plots) * float(slack)
    side = max(SIDE_MIN, math.ceil(math.sqrt(ground)))
    if not plots:
        return side
    east = max(int(dims[0]) for dims in plots) + 2 * margin
    south = max(int(dims[2]) for dims in plots) + 2 * margin
    for _ in range(400):
        width, depth = size_for(side, proportion)
        inside = max(0, width - 2 * margin) * max(0, depth - 2 * margin)
        inside -= int(ways) * int(way_width) * (width + depth) // 4
        if width >= east and depth >= south and inside >= ground:
            break
        side += 1 if inside >= ground * 0.9 and width >= east and depth >= south else max(1, side // 20)
    return side


def next_side(side: int, needed: int, unplaced: int, attempt: int) -> int | None:
    """After a plan on ``side``: the side to plan on next, or None when the plan stands.

    Something unplaced: larger, at least what the buildings need. The first
    guess far too wide for what was planned: once, down to what they need.
    The agent's ``nextSide`` (w14), kept in step with it: the rule of a
    settlement an agent plans, where every try is a composition. A district
    is fitted by :class:`Fit` (ct30), whose tries cost no model call.
    """
    if unplaced > 0:
        return max(int(needed), math.ceil(side * 1.35))
    if attempt == 0 and side > needed * 1.5:
        return max(SIDE_MIN, math.ceil(needed * 1.1))
    return None


#: ct30: a ground that left buildings out is tried this much larger a side next (a sixth more ground).
FIT_STEP = 0.08
#: ct30: two sides this close, as a share of the larger, are one ground: the search ends there.
FIT_CLOSE = 0.04


@dataclass
class Fit:
    """The search for the smallest ground that holds a district's buildings (ct30).

    The castle town of 2026-12-01 (docs/phases/ct24.md, section 4.1) sized a
    district from its number of buildings and, when some found no place, set
    it a third larger a side, up to twice: the market ended at 110 by 110 for
    buildings that stand on 76 by 76 of the same ground. Placing a district's
    program costs a tenth of a second and no model call, so the size is
    searched for instead: begin at what the footprints need
    (:func:`side_for_plots`), go up in small steps while buildings are left
    out, and then close in between the largest ground that left one out and
    the smallest that held them all.

    ``floor`` is the side below which the footprints cannot stand (their
    ground with no slack): nothing under it is tried. Feed every try to
    :meth:`next`; it answers the side to try next, or None when the search
    is over and :attr:`held` is the ground to take (None: none held them all).

    The solver is greedy, so a larger ground now and then leaves out what a
    smaller one placed. The search does not look for such islands: it ends on
    the smallest ground it has seen hold every building.
    """

    floor: int
    #: The largest side tried (or known) to leave a building out, under :attr:`held`.
    failed: int = 0
    #: The smallest side tried that placed every building.
    held: int | None = None

    def __post_init__(self) -> None:
        self.failed = max(self.failed, int(self.floor) - 1)

    def next(self, side: int, unplaced: int, of: int = 0) -> int | None:
        """What a try on ``side`` came to (``unplaced`` of ``of`` buildings left out): the side to try next, or None."""
        side = int(side)
        if unplaced > 0:
            if self.held is None or side < self.held:
                self.failed = max(self.failed, side)
        elif self.held is None or side < self.held:
            self.held = side
            self.failed = min(self.failed, side - 1)
        if self.held is None:
            # Far off (half the buildings left out) the step is large, close by it is small:
            # the ground missing is about the ground of what found no place.
            step = max(FIT_STEP, min(0.35, 0.5 * unplaced / of)) if of > 0 else FIT_STEP
            return max(side + 2, math.ceil(side * (1 + step)))
        if self.held - self.failed <= max(2, math.ceil(self.held * FIT_CLOSE)):
            return None
        return (self.failed + self.held + 1) // 2


# ----------------------------------------------------------------------- layout


def lay_out(slots: list[Slot], origin: tuple[int, int]) -> list[str]:
    """Place every sketched district anew, in order, round what is claimed or fixed.

    Changes the slots in place and returns notes on what could not be kept
    (a gate a neighbour had set that this district no longer reaches).
    """
    notes: list[str] = []
    placed: list[Slot] = [s for s in slots if s.state != SKETCHED and s.rect is not None]
    by_key = {s.key: s for s in slots}
    for slot in slots:
        if slot.state != SKETCHED:
            continue
        slot.rect = None
        side = slot.size
        taken = [p.rect for p in placed if p.rect is not None]
        anchor = by_key.get(slot.near or "")
        against = anchor.rect if anchor and anchor.rect else None
        rect = None
        if slot.gates:
            # Where it would lie anyway, if that keeps its gates: a gate is set on the stretch
            # two districts share as they lie, so this is the usual case, and it keeps the
            # pinwheel. Only then is it moved to its gates.
            rect = _against(against, slot.side, side, taken, gates=slot.gates)
            if rect is None:
                rect = _by_gates(slot, side, taken, notes)
        if rect is None:
            rect = _against(against, slot.side, side, taken)
        if rect is None:
            # No room against its own neighbour on any side: against any district, the earliest first.
            for other in placed:
                rect = _against(other.rect, slot.side, side, taken)
                if rect is not None:
                    notes.append(f"{slot.key} found no room against {slot.near}; it lies against {other.key}")
                    break
        if rect is None:
            rect = _first(origin, side, taken)
        slot.rect = rect
        placed.append(slot)
    return notes


def _first(origin: tuple[int, int], size: tuple[int, int], taken: list[Rect]) -> Rect:
    """The heart: centred on the town's place; or, for a district with nowhere else to go, east of everything."""
    width, depth = size
    centred = Rect(origin[0] - width // 2, origin[1] - depth // 2, width, depth)
    if not any(centred.overlaps(t) for t in taken):
        return centred
    east = max(t.x1 for t in taken)
    north = min(t.z for t in taken)
    return Rect(east, north, width, depth)


def _against(
    anchor: Rect | None,
    wish: str | None,
    side: tuple[int, int],
    taken: list[Rect],
    gates: list[Gate] | None = None,
) -> Rect | None:
    """A free rectangle of that size touching ``anchor``: on the wished side first, then clockwise.

    With ``gates``: only one that has every one of them on its edge.
    """
    if anchor is None:
        return None
    start = SIDES.index(wish) if wish in SIDES else 1
    for turn in range(4):
        where = SIDES[(start + turn) % 4]
        for rect in _along(anchor, where, side):
            if any(rect.overlaps(t) for t in taken):
                continue
            if gates and not all(holds(rect, gate) for gate in gates):
                continue
            return rect
    return None


def _along(anchor: Rect, where: str, size: tuple[int, int]) -> Iterable[Rect]:
    """Rectangles of ``size`` touching one side of ``anchor``, centred first, then slid either way.

    Every one shares at least :data:`MIN_GATE` of that edge (or the whole of the
    shorter of the two), so a gate fits between them.
    """
    width, depth = size
    horizontal = where in ("north", "south")  # the shared edge runs along x
    length = anchor.w if horizontal else anchor.d
    side = width if horizontal else depth  # its extent along that edge
    share = min(MIN_GATE, length, side)
    low = -(side - share)
    high = length - share
    centred = (length - side) // 2
    offsets = [centred]
    if side > length:
        # Wider than the edge it lies against: flush with one corner and past the other,
        # each side past the next one round (a pinwheel). Centred, it would hang over both
        # corners and leave the districts of the two sides beside it no room.
        offsets = [0 if where in ("north", "east") else length - side, centred]
    step = SLIDE
    while centred - step >= low or centred + step <= high:
        if centred + step <= high:
            offsets.append(centred + step)
        if centred - step >= low:
            offsets.append(centred - step)
        step += SLIDE
    for offset in offsets:
        if where == "north":
            yield Rect(anchor.x + offset, anchor.z - depth, width, depth)
        elif where == "south":
            yield Rect(anchor.x + offset, anchor.z1, width, depth)
        elif where == "east":
            yield Rect(anchor.x1, anchor.z + offset, width, depth)
        else:
            yield Rect(anchor.x - width, anchor.z + offset, width, depth)


def _by_gates(slot: Slot, side: tuple[int, int], taken: list[Rect], notes: list[str]) -> Rect | None:
    """A sketched district whose neighbours set gates lies where those gates are on its edge.

    The first gate pins it; the others are kept where a place keeps them all,
    and given up (with a note) where none does: the neighbour's street then
    ends at its own edge.
    """
    while slot.gates:
        pin = slot.gates[0]
        fits = [r for r in _pinned(pin, side) if not any(r.overlaps(t) for t in taken)]
        every = next((r for r in fits if all(holds(r, g) for g in slot.gates)), None)
        if every is not None:
            return every
        if fits:
            lost = [g for g in slot.gates[1:] if not holds(fits[0], g)]
            for gate in lost:
                notes.append(f"{slot.key} no longer reaches its gate to {gate.to}")
            slot.gates = [g for g in slot.gates if g not in lost]
            return fits[0]
        notes.append(f"{slot.key} found no room at its gate to {pin.to}")
        slot.gates = slot.gates[1:]
    return None


def _pinned(gate: Gate, size: tuple[int, int]) -> Iterable[Rect]:
    """Rectangles of ``size`` that have ``gate.cell`` on their ``gate.side`` edge, the gate in the middle first."""
    x, z = gate.cell
    width, depth = size
    side = depth if gate.side in ("west", "east") else width  # its extent along the gate's edge
    margin = min(GATE_MARGIN, (side - 1) // 2)
    centred = side // 2
    offsets = [centred]
    step = SLIDE
    while centred - step >= margin or centred + step <= side - 1 - margin:
        if centred + step <= side - 1 - margin:
            offsets.append(centred + step)
        if centred - step >= margin:
            offsets.append(centred - step)
        step += SLIDE
    for offset in offsets:  # the gate's place along the edge, from the rectangle's low corner
        if gate.side == "west":
            yield Rect(x, z - offset, width, depth)
        elif gate.side == "east":
            yield Rect(x - width + 1, z - offset, width, depth)
        elif gate.side == "north":
            yield Rect(x - offset, z, width, depth)
        else:
            yield Rect(x - offset, z - depth + 1, width, depth)


def holds(rect: Rect, gate: Gate) -> bool:
    """Whether ``gate.cell`` is a cell of ``rect`` on its ``gate.side`` edge."""
    x, z = gate.cell
    if not rect.contains((x, z)):
        return False
    return {
        "west": x == rect.x,
        "east": x == rect.x1 - 1,
        "north": z == rect.z,
        "south": z == rect.z1 - 1,
    }[gate.side]


def resize(slots: list[Slot], key: str, side: int) -> Rect | None:
    """A claimed district on the area of a square of ``side``, in its proportion: its new rectangle, or None when none fits.

    It grows (or shrinks) away from what holds it: the heart about its middle;
    every other district about the middle of the edge it shares with its
    neighbour, then about each corner, the one nearest the heart first. A
    candidate may cover sketched districts (they are laid out again) and never
    a claimed or fixed one, and it keeps every gate a neighbour has set.
    The slot is not changed: the caller takes the rectangle and lays out anew.
    """
    slot = next(s for s in slots if s.key == key)
    old = slot.rect
    if old is None:
        return None
    others = [s.rect for s in slots if s.key != key and s.state != SKETCHED and s.rect is not None]
    heart = next((s for s in slots if s.rect is not None), slot)
    middle = heart.rect.centre if heart.rect else old.centre
    # ct51: the claimed and fixed districts that lie against it now, with room for a gate between.
    # They were laid against this rectangle and do not move any more: what it becomes has to lie
    # against them still, or the two end as towns of their own, each inside its own wall.
    joined = [o for o in others if _joins(old, o)]

    width, depth = size_for(side, slot.proportion)
    candidates: list[Rect] = []
    if slot is heart or slot.near is None:
        for other in joined:
            where, low, high = shared_edge(old, other)  # type: ignore[misc]
            candidates.append(_about_edge(old, where, (low + high) // 2, width, depth))
        cx, cz = old.centre
        candidates.append(Rect(cx - width // 2, cz - depth // 2, width, depth))
    near = next((s for s in slots if s.key == slot.near), None)
    if near is not None and near.rect is not None:
        edge = shared_edge(old, near.rect)
        if edge is not None:
            where, low, high = edge
            # ct31: wider than the edge it lies against, it lies as a district of that size is
            # first laid (`_along`): flush with one corner and past the other, each side past the
            # next one round. Centred on the edge it hangs over both corners, and the districts
            # of the two sides beside it, laid out anew, find no room that keeps their gates.
            lies = OPPOSITE[where]
            if lies in ("north", "south") and width > near.rect.w:
                x = near.rect.x if lies == "north" else near.rect.x1 - width
                candidates.append(Rect(x, old.z if where == "north" else old.z1 - depth, width, depth))
            elif lies in ("east", "west") and depth > near.rect.d:
                z = near.rect.z if lies == "east" else near.rect.z1 - depth
                candidates.append(Rect(old.x if where == "west" else old.x1 - width, z, width, depth))
            candidates.append(_about_edge(old, where, (low + high) // 2, width, depth))
    corners = [
        Rect(old.x, old.z, width, depth),
        Rect(old.x1 - width, old.z, width, depth),
        Rect(old.x, old.z1 - depth, width, depth),
        Rect(old.x1 - width, old.z1 - depth, width, depth),
    ]
    fixed_corner = [(old.x, old.z), (old.x1, old.z), (old.x, old.z1), (old.x1, old.z1)]
    order = sorted(range(4), key=lambda i: (fixed_corner[i][0] - middle[0]) ** 2 + (fixed_corner[i][1] - middle[1]) ** 2)
    candidates.extend(corners[i] for i in order)

    # First a rectangle that still lies against every district that lies against it now; only
    # when there is none, one that does not (as before ct51: better a ground than none).
    for keep in (True, False) if joined else (False,):
        for rect in candidates:
            if any(rect.overlaps(o) for o in others):
                continue
            if keep and not all(_joins(rect, o) for o in joined):
                continue
            if all(holds(rect, gate) for gate in slot.gates):
                return rect
    return None


def keeps_neighbours(slots: list[Slot], key: str, rect: Rect) -> bool:
    """Whether ``rect`` still lies against every claimed or fixed district that lies against ``key``'s rectangle now (ct51)."""
    slot = next(s for s in slots if s.key == key)
    if slot.rect is None:
        return True
    others = [s.rect for s in slots if s.key != key and s.state != SKETCHED and s.rect is not None]
    return all(_joins(rect, other) for other in others if _joins(slot.rect, other))


def _joins(a: Rect, b: Rect) -> bool:
    """Whether two rectangles share an edge long enough for a gate."""
    edge = shared_edge(a, b)
    return edge is not None and edge[2] - edge[1] + 1 >= MIN_GATE


def _about_edge(old: Rect, where: str, mid: int, width: int, depth: int) -> Rect:
    """A rectangle of ``width`` by ``depth`` that keeps ``old``'s edge on the side ``where``, about ``mid`` along it."""
    if where == "west":
        return Rect(old.x, mid - depth // 2, width, depth)
    if where == "east":
        return Rect(old.x1 - width, mid - depth // 2, width, depth)
    if where == "north":
        return Rect(mid - width // 2, old.z, width, depth)
    return Rect(mid - width // 2, old.z1 - depth, width, depth)


# ------------------------------------------------------------------------ gates


def shared_edge(a: Rect, b: Rect) -> tuple[str, int, int] | None:
    """The edge of ``a`` that ``b`` lies against: (a's side, low, high) along the edge, inclusive; or None."""
    if a.x1 == b.x or b.x1 == a.x:
        low, high = max(a.z, b.z), min(a.z1, b.z1) - 1
        if low <= high:
            return ("east" if a.x1 == b.x else "west", low, high)
    if a.z1 == b.z or b.z1 == a.z:
        low, high = max(a.x, b.x), min(a.x1, b.x1) - 1
        if low <= high:
            return ("south" if a.z1 == b.z else "north", low, high)
    return None


def make_gates(
    slots: list[Slot],
    key: str,
    usable: Callable[[tuple[int, int]], bool] | None = None,
) -> list[str]:
    """Set the gates of a district whose rectangle now stands, towards every district it lies against.

    A neighbour that set a gate towards it already (it was fixed first): this
    district's end is the cell across. Otherwise a new gate in the middle of
    the stretch they share, moved along it to the nearest cell ``usable`` says
    yes to (known, dry ground), and its other end is given to the neighbour to
    keep. A fixed neighbour without a gate towards it gets none: its plan is
    released and no street of it leads there; the note says so.

    Changes the slots in place and returns the notes.
    """
    slot = next(s for s in slots if s.key == key)
    notes: list[str] = []
    if slot.rect is None:
        return notes
    kept: list[Gate] = []
    for other in slots:
        if other.key == key or other.rect is None:
            continue
        edge = shared_edge(slot.rect, other.rect)
        if edge is None:
            continue
        where, low, high = edge
        theirs = other.gate_to(key)
        if theirs is not None:
            mine = theirs.mirror(other.key)
            if holds(slot.rect, mine):
                kept.append(mine)
            else:
                notes.append(f"the gate {other.key} set towards {key} is not on {key}'s edge any more")
            continue
        if high - low + 1 < MIN_GATE:
            continue
        if other.state == FIXED:
            notes.append(f"{other.key} is planned already and has no street towards {key}: no gate between them")
            continue
        cell = _gate_cell(slot.rect, where, low, high, usable)
        if cell is None:
            notes.append(f"no dry, known ground on the edge towards {other.key}: no gate between them")
            continue
        gate = Gate(to=other.key, side=where, cell=cell)
        kept.append(gate)
        other.gates = [g for g in other.gates if g.to != key] + [gate.mirror(key)]
    slot.gates = kept
    return notes


def _gate_cell(
    rect: Rect,
    where: str,
    low: int,
    high: int,
    usable: Callable[[tuple[int, int]], bool] | None,
) -> tuple[int, int] | None:
    """A cell of ``rect`` on its ``where`` edge within the shared stretch: the middle, or the nearest usable to it."""
    if high - low + 1 > 2 * GATE_MARGIN + 1:
        low, high = low + GATE_MARGIN, high - GATE_MARGIN
    mid = (low + high) // 2

    def cell(along: int) -> tuple[int, int]:
        if where == "west":
            return (rect.x, along)
        if where == "east":
            return (rect.x1 - 1, along)
        if where == "north":
            return (along, rect.z)
        return (along, rect.z1 - 1)

    for reach in range(0, high - low + 1):
        for along in (mid + reach, mid - reach):
            if low <= along <= high and (usable is None or usable(cell(along))):
                return cell(along)
    return None


def bounds(slots: Iterable[Slot]) -> Rect | None:
    """The town's ground: what its districts cover together."""
    rects = [s.rect for s in slots if s.rect is not None]
    if not rects:
        return None
    x, z = min(r.x for r in rects), min(r.z for r in rects)
    return Rect(x, z, max(r.x1 for r in rects) - x, max(r.z1 for r in rects) - z)


__all__ = [
    "CLAIMED",
    "FIXED",
    "FIT_CLOSE",
    "FIT_STEP",
    "Fit",
    "LONG_SIDE_MAX",
    "MAX_PROPORTION",
    "MIN_GATE",
    "SKETCHED",
    "Gate",
    "Rect",
    "Slot",
    "bounds",
    "holds",
    "lay_out",
    "make_gates",
    "next_side",
    "resize",
    "shared_edge",
    "side_for_count",
    "side_for_plots",
    "side_for_sizes",
    "size_for",
]
