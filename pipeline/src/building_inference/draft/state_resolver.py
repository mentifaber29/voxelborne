"""Resolve the block states a rasterized draft cannot know on its own.

The rasterizer writes states only where an op's own geometry determines them:
a gable slope and a stair tread know which way they climb. Everything else --
which way a wall torch hangs, whether a stair sits on an inside or an outside
corner, whether a log runs east or up -- is a property of the *neighbourhood*,
and is therefore resolved here, once, on the finished volume.

Why this has to exist at all: vanilla defaults include `facing=north` for many
wall-mounted blocks. A draft
that decorates a corridor with torches would emit them all facing north, three
out of four would have no wall behind them, and the legality pass would delete
them again. Resolving beats defaulting.

Where the neighbourhood genuinely has no answer, the draft is made to give
one instead. A single decorative stair is the case that matters: the DSL
rejects a `place`d stair with no `facing`, because a chair standing free in a
room does not touch anything that says which way it was meant to look.
`_resolve_stair_facing` is the safety net under that rule, not a replacement
for it -- it turns the stairs whose back is unambiguous and leaves the rest.

Design notes:

* **Hints pass through.** The draft may name arbitrary real Minecraft states.
  Only properties inferred from geometry are corrected here.
* **Resolve, then drop.** A wall-mounted block with no wall is turned to air
  here rather than left for the legality pass, so the draft that leaves this
  module is already the build that gets pasted.
* **Names, not ids.** The module works on block-name/state-string arrays, needs
  no vocabulary and stays testable on its own.

Uses numpy only, like the rasterization side of ``draft/``.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

import numpy as np

from building_inference.draft.dsl import AIR_BLOCK_NAME
from building_inference.draft.interpreter import RasterizedDraft
from building_inference.draft.block_rules import (
    DIRECTION_OFFSETS,
    HORIZONTAL_DIRECTIONS,
    RULE_WALL_FACING,
    neighbour,
    is_full_block,
    support_rule_for_block,
    supports_block_above,
)
from building_inference.draft.block_states import (
    canonicalize_state_keys_by_priority,
    get_block_rule_key,
)
from building_inference.draft.block_policy import (
    LIGHT_FALLBACK_BLOCK,
    LIGHT_FALLBACK_LANTERN,
    light_fallback,
)
from building_inference.draft.block_table import settle_states

# Rotating clockwise seen from above is north -> east -> south -> west, so
# counter-clockwise is the way back. Vanilla's stair-corner rule is written in
# terms of `getCounterClockWise`, and the two have to agree exactly or every
# inner corner comes out as an outer one.
COUNTER_CLOCKWISE = {"north": "west", "west": "south", "south": "east", "east": "north"}
CLOCKWISE = {"north": "east", "east": "south", "south": "west", "west": "north"}
OPPOSITE = {"north": "south", "south": "north", "east": "west", "west": "east"}

# Blocks that want to face into the room rather than into a wall. They stand on
# the floor and need no wall, so an unresolvable one keeps its default instead
# of being dropped.
_ROOM_FACING_RULES = ("__chest__", "__lit_block__")


@dataclass
class ResolveReport:
    """What the resolver decided, for logging and tests."""

    resolved: Counter[str] = field(default_factory=Counter)
    dropped: Counter[str] = field(default_factory=Counter)
    #: States a block cannot hold, taken off or rewritten (:mod:`block_table`),
    #: by cell count: "half=lower taken off minecraft:oak_planks, which ...".
    settled: Counter[str] = field(default_factory=Counter)

    @property
    def total_resolved(self) -> int:
        return int(sum(self.resolved.values()))

    @property
    def total_dropped(self) -> int:
        return int(sum(self.dropped.values()))

    @property
    def changed(self) -> bool:
        return bool(self.total_resolved or self.total_dropped or self.settled)

    def summary(self) -> str:
        parts = [f"{count}x {what}" for what, count in self.resolved.most_common()]
        parts += [f"{count}x dropped {what}" for what, count in self.dropped.most_common()]
        parts += [f"{count}x {what}" for what, count in self.settled.most_common()]
        return ", ".join(parts) if parts else "nothing to resolve"


def resolve_states(
    draft: RasterizedDraft,
    *,
    outside_solid: np.ndarray | None = None,
    survival_lights: bool = False,
    context_solid: np.ndarray | None = None,
) -> tuple[RasterizedDraft, ResolveReport]:
    """Return the draft with its neighbourhood-dependent states filled in.

    ``outside_solid`` describes the world immediately around the draft box: a
    boolean array of the draft shape grown by one voxel on every side, where
    ``[x + 1, y + 1, z + 1]`` is the draft voxel ``(x, y, z)``. Only the outer
    shell is read -- it is what lets a torch on the inside face of an existing
    world wall keep its wall. Omitting it treats everything outside the box as
    solid, which is the same conservative assumption the legality pass makes
    for voxels the request never described.

    ``context_solid`` is draft-shaped: whether the world's block in each voxel
    of the box is a full block. It answers for the voxels the draft did not
    write (the ground under a building that starts at grade), which are air in
    the draft's own volume and are what a torch in the yard stands on.
    """
    cells = _Cells(draft.blocks, draft.states)
    report = ResolveReport()
    unwritten = None if draft.written is None or context_solid is None else ~np.asarray(draft.written, dtype=bool)

    _drop_impossible_states(cells, report)
    if survival_lights:
        _fall_back_lights(cells, _expanded_full(cells, outside_solid, unwritten, context_solid), report)
    solid = _expanded_solid(cells, outside_solid)
    # ct17: what a fitting leans on, stands on or hangs under is a full block, which the wider
    # test of the passes below (a door's jamb, a stair's wall) never asked for.
    full = _expanded_full(cells, outside_solid, unwritten, context_solid)
    _resolve_axis(cells, report)
    _resolve_wall_facing(cells, full, report)
    _resolve_room_facing(cells, solid, report)
    _resolve_door_facing(cells, solid, report)
    _resolve_door_hinge(cells, solid, report)
    _resolve_stair_facing(cells, solid, report)
    _resolve_stair_shape(cells, report)
    _hold_lights(cells, full, report)

    blocks, states = cells.materialize()
    return RasterizedDraft(blocks=blocks, states=states, written=draft.written), report


# ---------------------------------------------------------------------------
# Pass 0 (survival drafts): a lamp a survival build cannot have, as a lantern
# ---------------------------------------------------------------------------
def _fall_back_lights(cells: "_Cells", expanded: np.ndarray, report: ResolveReport) -> None:
    """Set every sea lantern (and the like) as a lamp a survival builder has (ct14).

    Cell by cell, because a sea lantern is a full block and a lantern is not:
    with something solid under it the lantern stands, with something solid
    over it and nothing under it hangs, and where it has neither -- a lamp set
    into a ceiling one block thick -- a lantern would be deleted by the
    legality pass and leave a hole in the roof, so the cell becomes a full
    block that lights. The lamps themselves hold nothing up: a lantern does
    not stand on a lantern.
    """
    lamp = np.asarray([light_fallback(block) for block, _ in cells.entries], dtype=bool)[cells.codes]
    if not lamp.any():
        return
    named = cells.count_blocks(lamp)
    expanded[1:-1, 1:-1, 1:-1] &= ~lamp
    below = _neighbour_solid(expanded, "down")
    above = _neighbour_solid(expanded, "up")
    standing = lamp & below
    hanging = lamp & ~below & above
    full = lamp & ~below & ~above
    cells.set_block(standing, LIGHT_FALLBACK_LANTERN, ("hanging=false",))
    cells.set_block(hanging, LIGHT_FALLBACK_LANTERN, ("hanging=true",))
    cells.set_block(full, LIGHT_FALLBACK_BLOCK, ())
    what = ", ".join(sorted(named))
    for mask, how in (
        (standing, "a standing lantern"),
        (hanging, "a hanging lantern"),
        (full, LIGHT_FALLBACK_BLOCK),
    ):
        if mask.any():
            report.settled[f"{what} set as {how} (a lamp a survival build has)"] += int(mask.sum())


# ---------------------------------------------------------------------------
# Last pass: a torch stands on something, a lantern stands or hangs
# ---------------------------------------------------------------------------
def _light_kind(block: str, states: tuple[str, ...]) -> str:
    name = block.split("[", 1)[0]
    if name.endswith("wall_torch"):
        return ""
    if name.endswith(("_torch", ":torch")) or name == "torch":
        return "torch"
    if name.endswith("lantern") and not name.endswith("sea_lantern"):
        return "hanging" if "hanging=true" in states else "standing"
    return ""


def _hold_lights(cells: "_Cells", full: np.ndarray, report: ResolveReport) -> None:
    """A torch with nothing under it, a lantern in the air (ct17).

    The owner, 2026-12-01, in the castle town: "lanterns also just hang in
    mid-air". Nothing on this side took such a block away; the
    comments here speak of a legality pass that deletes it, which was the
    game's own when a result was placed with block updates. Placed strict,
    block by block, it stays where the draft put it.

    A standing torch needs a full block under it. A lantern stands on one or
    hangs under one: where it was drawn the other way round (the lantern "over
    a doorway", standing on the door) it is turned, and where it has neither it
    goes. Wall torches are the wall pass's.
    """
    kinds = np.asarray([_light_kind(block, states) for block, states in cells.entries], dtype=object)[cells.codes]
    if not (kinds != "").any():
        return
    below = _neighbour_solid(full, "down")
    above = _neighbour_solid(full, "up")

    turn_to_hang = (kinds == "standing") & ~below & above
    turn_to_stand = (kinds == "hanging") & ~above & below
    gone = ((kinds == "torch") & ~below) | ((kinds == "standing") & ~below & ~above) | ((kinds == "hanging") & ~above & ~below)
    if turn_to_hang.any():
        cells.set_state(turn_to_hang, "hanging", "true")
        report.resolved["a lantern with nothing under it hung from the block over it"] += int(turn_to_hang.sum())
    if turn_to_stand.any():
        cells.set_state(turn_to_stand, "hanging", "false")
        report.resolved["a lantern with nothing over it stood on the block under it"] += int(turn_to_stand.sum())
    if gone.any():
        for block, count in cells.count_blocks(gone).items():
            report.dropped[f"{block} with nothing to stand on or hang from"] += count
        cells.set_air(gone)


# ---------------------------------------------------------------------------
# Pass 1: states the block cannot carry at all
# ---------------------------------------------------------------------------
def _drop_impossible_states(cells: "_Cells", report: ResolveReport) -> None:
    """Canonicalize the hints, and take off what the block cannot hold.

    The validator has already held every ``place`` cell to the table, so this
    finds something only where a state came from elsewhere: an op that wrote
    its own, a draft validated by an older build. It runs first so that no
    neighbourhood rule below reads a state the block does not have. A block
    the table does not know keeps all of its states.
    """
    for code, (block, states) in enumerate(list(cells.entries)):
        if not states:
            continue
        settled = settle_states(block, canonicalize_state_keys_by_priority(states, len(states)))
        if settled.changed:
            count = int((cells.codes == code).sum())
            for line in settled.notes(block):
                report.settled[line] += count
        if settled.states != states:
            cells.replace_entry(code, block, settled.states)


# ---------------------------------------------------------------------------
# Pass 2: axis of logs, woods and pillars
# ---------------------------------------------------------------------------
def _resolve_axis(cells: "_Cells", report: ResolveReport) -> None:
    """Point a pillar block along the run it is part of.

    A single log is upright (vanilla's own default); a row of three along X is
    a beam. Ties go to ``y``, so a lone block in a wall of logs stays a post.
    """
    selected = cells.rule_is("__axis_block__") & (cells.state_column("axis") == "")
    if not selected.any():
        return
    # Runs are measured over block names, not cells: a neighbour that already
    # carries a hinted axis is still part of the same beam.
    _, names = np.unique(cells.block_names(), return_inverse=True)
    names = names.reshape(cells.shape)
    # argmax breaks ties toward the first entry, so the candidates are ordered
    # y, x, z and the winner is read back out of that order.
    runs = np.stack([_run_lengths(names, axis) for axis in (1, 0, 2)])
    winner = np.asarray(["y", "x", "z"], dtype=object)[runs.argmax(axis=0)]
    cells.set_state(selected, "axis", winner)
    report.resolved["axis on a pillar block"] += int(selected.sum())


def _run_lengths(values: np.ndarray, axis: int) -> np.ndarray:
    """For every voxel, the length of the run of identical values through it."""
    values = np.swapaxes(values, 0, axis)
    before = np.zeros(values.shape, dtype=np.int32)
    after = np.zeros(values.shape, dtype=np.int32)
    for index in range(1, values.shape[0]):
        same = values[index] == values[index - 1]
        before[index] = np.where(same, before[index - 1] + 1, 0)
    for index in range(values.shape[0] - 2, -1, -1):
        same = values[index] == values[index + 1]
        after[index] = np.where(same, after[index + 1] + 1, 0)
    return np.swapaxes(before + after + 1, 0, axis)


# ---------------------------------------------------------------------------
# Pass 3: wall-mounted blocks
# ---------------------------------------------------------------------------
def _resolve_wall_facing(cells: "_Cells", solid: np.ndarray, report: ResolveReport) -> None:
    """Hang torches, ladders, levers, buttons and signs on an actual wall.

    ``facing`` points away from the wall, so the support sits one step in the
    opposite direction -- the same relation
    :meth:`BlockLegalityRules._unattached_wall_blocks` checks. A hinted facing
    is kept when it is already attached; anything else is re-resolved, and a
    block with no wall at all becomes air here rather than surviving into the
    schematic to be deleted later.
    """
    selected = cells.support_rule_is(RULE_WALL_FACING)
    if not selected.any():
        return

    facing = cells.state_column("facing")
    attached = np.zeros(cells.shape, dtype=bool)
    for direction in HORIZONTAL_DIRECTIONS:
        attached |= (facing == direction) & _neighbour_solid(solid, OPPOSITE[direction])

    # Two rounds: first only walls whose opposite side is open, so a torch in a
    # corner points into the room instead of into the next wall; then any wall.
    choice = np.full(cells.shape, "", dtype=object)
    for open_front in (True, False):
        for direction in HORIZONTAL_DIRECTIONS:
            usable = _neighbour_solid(solid, OPPOSITE[direction]) & (choice == "")
            if open_front:
                usable &= ~_neighbour_solid(solid, direction)
            choice[usable] = direction

    resolve = selected & ~attached & (choice != "")
    if resolve.any():
        cells.set_state(resolve, "facing", choice)
        report.resolved["facing on a wall-mounted block"] += int(resolve.sum())

    orphaned = selected & ~attached & (choice == "")
    if orphaned.any():
        for block, count in cells.count_blocks(orphaned).items():
            report.dropped[f"{block} without a wall"] += count
        cells.set_air(orphaned)


def _shift(values: np.ndarray, direction: str, fill) -> np.ndarray:
    """Value of the neighbour one step toward ``direction``, draft-shaped in and out."""
    axis, delta = DIRECTION_OFFSETS[direction]
    return neighbour(values, axis, delta, fill)


# ---------------------------------------------------------------------------
# Pass 4: blocks that should face into the room
# ---------------------------------------------------------------------------
def _resolve_room_facing(cells: "_Cells", solid: np.ndarray, report: ResolveReport) -> None:
    """Turn chests and furnaces toward open space instead of into a wall.

    These stand on the floor and are legal in any orientation, so an
    unresolvable one simply keeps the vanilla default rather than being
    dropped.
    """
    selected = np.zeros(cells.shape, dtype=bool)
    for rule in _ROOM_FACING_RULES:
        selected |= cells.rule_is(rule)
    selected &= cells.state_column("facing") == ""
    if not selected.any():
        return

    choice = np.full(cells.shape, "", dtype=object)
    for direction in HORIZONTAL_DIRECTIONS:
        open_side = ~_neighbour_solid(solid, direction) & (choice == "")
        choice[open_side] = direction

    resolve = selected & (choice != "")
    if resolve.any():
        cells.set_state(resolve, "facing", choice)
        report.resolved["facing on a room-facing block"] += int(resolve.sum())


# ---------------------------------------------------------------------------
# Pass 5: doors
# ---------------------------------------------------------------------------
def _resolve_door_facing(cells: "_Cells", solid: np.ndarray, report: ResolveReport) -> None:
    """Turn a door so it opens through its doorway, not into the wall.

    The wall runs along whichever horizontal axis has a jamb on both sides; the
    door then faces one of the two perpendicular directions, and of those the
    open one wins. A jamb is a solid block *or the other leaf of a double
    door*: a two-block-wide opening has no wall between its leaves, so counting
    only solids left exactly the doorway a hinge has to reason about with no
    ``facing`` at all. ``half`` is not set here -- the legality pass pairs the
    halves and forces lower/upper itself, and it needs to run anyway for
    unpaired halves.
    """
    is_door = cells.rule_is("__door__")
    selected = is_door & (cells.state_column("facing") == "")
    if not selected.any():
        return

    def jamb(direction: str) -> np.ndarray:
        return _neighbour_solid(solid, direction) | _shift(is_door, direction, False)

    choice = np.full(cells.shape, "", dtype=object)
    for wall_axis in (("north", "south"), ("east", "west")):
        walled = jamb(wall_axis[0]) & jamb(wall_axis[1])
        crossing = ("east", "west") if wall_axis[0] == "north" else ("north", "south")
        for direction in crossing:
            open_side = walled & ~_neighbour_solid(solid, direction) & (choice == "")
            choice[open_side] = direction

    resolve = selected & (choice != "")
    if resolve.any():
        cells.set_state(resolve, "facing", choice)
        report.resolved["facing on a door"] += int(resolve.sum())


# ---------------------------------------------------------------------------
# Pass 6: door hinges
# ---------------------------------------------------------------------------
def _resolve_door_hinge(cells: "_Cells", solid: np.ndarray, report: ResolveReport) -> None:
    """Hang each leaf of a double door on its own outer edge, as vanilla does.

    This is the game's hinge rule, applied to the finished volume. Seen from outside --
    standing behind the door and looking the way its ``facing`` points -- the
    leaf with a partner on its right is the left one (``hinge=left``) and the
    leaf with a partner on its left is the right one (``hinge=right``), so the
    two swing apart from the middle instead of both hanging on the same jamb.
    That is what placing the pair by hand in the game gives you; without it
    every double door in a build came out as two identical leaves.

    With no partner beside it the flanking full blocks decide, one vote per
    side and per level, and the door pulls its hinge toward the wall next to
    it. Vanilla settles a perfect tie by where the player clicked; there is no
    click here, so a tie writes nothing at all and a single door in an ordinary
    doorway -- walls on both sides, by far the common case -- keeps the
    ``hinge=left`` the write path defaults to, exactly as before.

    Only the lower half decides and the upper half copies its answer: the two
    halves look at different levels of the wall, and a door whose halves
    disagree about the hinge renders as two mismatched panels.
    """
    is_door = cells.rule_is("__door__")
    if not is_door.any():
        return

    facing = cells.state_column("facing")
    blocks = cells.block_names()

    def partner(direction: str) -> np.ndarray:
        """A second door of the same block one step toward ``direction``.

        Vanilla pairs on ``blockstate.is(this)``, so an oak leaf beside an iron
        one is two single doors rather than one double door.
        """
        return _shift(is_door, direction, False) & (_shift(blocks, direction, "") == blocks)

    lower = is_door & ~partner("down")
    # A door whose facing the pass above could not place has no left and no
    # right; the write path defaults it to north, and deriving a hinge from
    # that default would be a coin flip written into the world.
    decides = lower & (facing != "")
    if not decides.any():
        return

    choice = np.full(cells.shape, "", dtype=object)
    for direction in HORIZONTAL_DIRECTIONS:
        here = decides & (facing == direction)
        if not here.any():
            continue
        # Looking along `facing`, counter-clockwise is the viewer's left.
        left_side, right_side = COUNTER_CLOCKWISE[direction], CLOCKWISE[direction]
        beside_left = partner(left_side) & _shift(lower, left_side, False)
        beside_right = partner(right_side) & _shift(lower, right_side, False)

        # One vote per flanking full block, negative on the left. The upper
        # level is read draft-shaped, so above the top of the box it counts as
        # solid -- the same "unknown is support" assumption as everywhere else
        # here, and a door up there has no upper half to keep anyway.
        balance = np.zeros(cells.shape, dtype=np.int8)
        for side, weight in ((left_side, -1), (right_side, 1)):
            flank = _neighbour_solid(solid, side)
            votes = flank.astype(np.int8) + _shift(flank, "up", True).astype(np.int8)
            balance += np.int8(weight) * votes

        hinge_right = ~((~beside_left | beside_right) & (balance <= 0))
        hinge_left = ~hinge_right & ~((~beside_right | beside_left) & (balance >= 0))
        choice[here & hinge_right] = "right"
        choice[here & hinge_left] = "left"

    # `half` belongs to the legality pass, so "the upper half" is simply "a
    # door with the same door directly below it". It inherits even when its own
    # facing stayed unresolved -- the wall it looks at is a course higher than
    # the wall the lower half looks at, and halves that disagree about the
    # hinge are the one outcome worse than a hinge on the wrong side.
    upper = is_door & ~lower
    choice[upper] = _shift(choice, "down", "")[upper]

    current = cells.state_column("hinge")
    resolve = is_door & (choice != "") & (current != choice)
    if resolve.any():
        cells.set_state(resolve, "hinge", choice)
        report.resolved["hinge on a door"] += int(resolve.sum())


# ---------------------------------------------------------------------------
# Pass 7: which way a free-standing stair looks
# ---------------------------------------------------------------------------
def _resolve_stair_facing(cells: "_Cells", solid: np.ndarray, report: ResolveReport) -> None:
    """Turn a stair the draft left unturned toward the thing it backs onto.

    The DSL requires a placed stair to state its ``facing``, because the
    intent behind a single decorative one is not in the volume: a chair, a
    counter and a step under a window stand free and touch nothing that says
    which way they look. This pass is for the stairs that arrive without one
    anyway -- a bulk op that writes a stairs role, a cell salvaged after a
    failed repair retry, a draft cached before the rule. Vanilla's answer for
    all of those is ``facing=north``, every single time, which is how a room
    ends up with its whole furniture pointing one way.

    Only the unambiguous case is taken. ``facing`` names the side the stair's
    full-height part sits on, so a stair with exactly one solid horizontal
    neighbour has its back to that neighbour -- a seat against a wall, a step
    under a sill, one half of a two-block table. With none, or with two, there
    is no single back to find, and guessing would point furniture into the
    middle of a room; those keep the default.
    """
    is_stair = cells.rule_is("__stairs__")
    unturned = is_stair & (cells.state_column("facing") == "")
    if not unturned.any():
        return

    behind = {
        direction: _neighbour_solid(solid, direction) for direction in HORIZONTAL_DIRECTIONS
    }
    supports = sum(mask.astype(np.int8) for mask in behind.values())
    facing = np.full(cells.shape, "", dtype=object)
    for direction, mask in behind.items():
        facing[unturned & mask & (supports == 1)] = direction

    resolve = facing != ""
    if resolve.any():
        cells.set_state(resolve, "facing", facing)
        report.resolved["facing on a free-standing stair"] += int(resolve.sum())


# ---------------------------------------------------------------------------
# Pass 8: stair corners
# ---------------------------------------------------------------------------
def _resolve_stair_shape(cells: "_Cells", report: ResolveReport) -> None:
    """Give every stair the corner shape vanilla would compute for it.

    A straight-shaped stair where the build wants a corner is the single most
    visible draft artefact: hip roofs and L-shaped flights come out notched.
    This is the game's rule for a stair's shape, applied to the finished volume -- the
    stair in front decides an outer corner, the one behind an inner one, and
    both only when the corner is not already filled by a stair of the same
    facing and half.
    """
    is_stair = cells.rule_is("__stairs__")
    if not is_stair.any():
        return

    facing = cells.state_column("facing")
    half = cells.state_column("half")
    # A stair that says which way it points but not which half it sits in is
    # a `half=bottom` stair in the world already -- that is what an unwritten
    # property decodes to. Writing it down changes no block and is what lets
    # the corner rule below see the stair at all: it compares halves, and an
    # unwritten one matches nothing, so a placed flight would keep its notched
    # corners for want of a property nobody disagreed about.
    implied = is_stair & (facing != "") & (half == "")
    if implied.any():
        cells.set_state(implied, "half", "bottom")
        report.resolved["implied half on a stair"] += int(implied.sum())
        half = cells.state_column("half")
    # Stairs whose facing the draft never set would be resolved against a
    # property the write path is about to invent; leave those alone.
    known = is_stair & (facing != "") & (half != "")
    if not known.any():
        return

    shape = np.full(cells.shape, "", dtype=object)
    for direction in HORIZONTAL_DIRECTIONS:
        here = known & (facing == direction)
        if not here.any():
            continue
        left = COUNTER_CLOCKWISE[direction]

        for neighbour_direction, kinds in (
            (direction, ("outer_left", "outer_right")),
            (OPPOSITE[direction], ("inner_left", "inner_right")),
        ):
            other_facing = _shift(facing, neighbour_direction, "")
            other_half = _shift(half, neighbour_direction, "")
            other_stair = _shift(known, neighbour_direction, False)
            # Perpendicular, same half: this neighbour turns the corner.
            turning = (
                other_stair
                & (other_half == half)
                & (other_facing != direction)
                & (other_facing != OPPOSITE[direction])
                & (other_facing != "")
            )
            # ...unless a matching stair already fills the corner, in which
            # case vanilla keeps the run straight.
            for side, kind in zip((left, OPPOSITE[left]), kinds):
                # The game looks opposite the front neighbour's facing
                # for an outer corner, and along the back neighbour's facing
                # for an inner one.
                blocker = OPPOSITE[side] if neighbour_direction == direction else side
                filled = (
                    _shift(known, blocker, False)
                    & (_shift(facing, blocker, "") == direction)
                    & (_shift(half, blocker, "") == half)
                )
                chosen = here & turning & (other_facing == side) & ~filled & (shape == "")
                shape[chosen] = kind

    # Only where the shape actually differs, so re-resolving a settled draft
    # reports no change.
    current = cells.state_column("shape")
    resolve = known & (shape != "") & (current != shape)
    straight = known & (shape == "") & (current != "straight")
    if resolve.any():
        cells.set_state(resolve, "shape", shape)
        report.resolved["corner shape on a stair"] += int(resolve.sum())
    if straight.any():
        cells.set_state(straight, "shape", "straight")


# ---------------------------------------------------------------------------
# Interned cells
# ---------------------------------------------------------------------------
class _Cells:
    """Interned ``(block, states)`` pairs of a rasterized draft.

    Every pass reads a per-voxel column (the block's rule, one state value)
    and writes a property back on a mask. A draft holds a handful of distinct
    cells, so interning turns all of that into table lookups instead of
    per-voxel Python.
    """

    def __init__(self, blocks: np.ndarray, states: np.ndarray) -> None:
        self.shape = blocks.shape
        self.entries: list[tuple[str, tuple[str, ...]]] = []
        self._index: dict[tuple[str, tuple[str, ...]], int] = {}
        codes = np.empty(blocks.size, dtype=np.int32)
        for position, (block, state) in enumerate(zip(blocks.ravel(), states.ravel())):
            codes[position] = self._intern(str(block), tuple(state))
        self.codes = codes.reshape(self.shape)

    # -------------------------------------------------------------- reading

    def block_names(self) -> np.ndarray:
        return self._column([block for block, _ in self.entries])

    def rule_is(self, rule_key: str) -> np.ndarray:
        table = np.asarray(
            [get_block_rule_key(block) == rule_key for block, _ in self.entries], dtype=bool
        )
        return table[self.codes]

    def support_rule_is(self, rule: str) -> np.ndarray:
        table = np.asarray(
            [support_rule_for_block(block) == rule for block, _ in self.entries], dtype=bool
        )
        return table[self.codes]

    def supports_above(self) -> np.ndarray:
        table = np.asarray([supports_block_above(block) for block, _ in self.entries], dtype=bool)
        return table[self.codes]

    def full_blocks(self) -> np.ndarray:
        """Per voxel: a block that fills its cell (ct17, `block_rules.is_full_block`)."""
        table = np.asarray([is_full_block(block, states) for block, states in self.entries], dtype=bool)
        return table[self.codes]

    def state_column(self, key: str) -> np.ndarray:
        """Per-voxel value of property ``key``; empty string where absent."""
        prefix = f"{key}="
        return self._column(
            [
                next((state[len(prefix):] for state in states if state.startswith(prefix)), "")
                for _, states in self.entries
            ]
        )

    def count_blocks(self, mask: np.ndarray) -> dict[str, int]:
        names, counts = np.unique(self.block_names()[mask], return_counts=True)
        return {str(name): int(count) for name, count in zip(names, counts)}

    # -------------------------------------------------------------- writing

    def set_state(self, mask: np.ndarray, key: str, values) -> None:
        """Set property ``key`` on the masked voxels from a per-voxel or scalar value."""
        if not mask.any():
            return
        values = np.broadcast_to(np.asarray(values, dtype=object), self.shape)
        # Distinct (cell, value) combinations under a mask are few, so one
        # remap per combination beats touching voxels individually.
        for code, value in {(int(c), str(v)) for c, v in zip(self.codes[mask], values[mask])}:
            block, states = self.entries[code]
            replacement = self._intern(block, _with_state(states, key, value))
            if replacement != code:
                self.codes[mask & (self.codes == code) & (values == value)] = replacement

    def set_air(self, mask: np.ndarray) -> None:
        if mask.any():
            self.codes[mask] = self._intern(AIR_BLOCK_NAME, ())

    def set_block(self, mask: np.ndarray, block: str, states: tuple[str, ...]) -> None:
        """Make the masked voxels this block in this state, whatever they were."""
        if mask.any():
            self.codes[mask] = self._intern(block, states)

    def replace_entry(self, code: int, block: str, states: tuple[str, ...]) -> None:
        """Rewrite one interned cell in place (used before any remapping runs)."""
        self._index.pop(self.entries[code], None)
        self.entries[code] = (block, states)
        self._index.setdefault((block, states), code)

    def materialize(self) -> tuple[np.ndarray, np.ndarray]:
        blocks = np.empty(len(self.entries), dtype=object)
        states = np.empty(len(self.entries), dtype=object)
        for index, (block, entry_states) in enumerate(self.entries):
            blocks[index] = block
            states[index] = entry_states
        return blocks[self.codes], states[self.codes]

    # -------------------------------------------------------------- internal

    def _intern(self, block: str, states: tuple[str, ...]) -> int:
        key = (block, states)
        found = self._index.get(key)
        if found is not None:
            return found
        code = len(self.entries)
        self.entries.append(key)
        self._index[key] = code
        return code

    def _column(self, values: list[str]) -> np.ndarray:
        return np.asarray(values, dtype=object)[self.codes]


def _with_state(states: tuple[str, ...], key: str, value: str) -> tuple[str, ...]:
    """Replace property ``key`` in a state tuple, keeping the canonical order."""
    prefix = f"{key}="
    kept = [state for state in states if not state.startswith(prefix)]
    if value:
        kept.append(f"{key}={value}")
    # Ordering by the training priority keeps interning stable and matches the
    # stable palette-entry order.
    return tuple(canonicalize_state_keys_by_priority(kept, len(kept)))


def _expanded_solid(cells: "_Cells", outside_solid: np.ndarray | None) -> np.ndarray:
    """Support map of the draft box plus a one-voxel shell of the real world.

    Kept one voxel larger than the draft on every side so a block on the very
    edge can attach to a wall that exists only outside the box. Without the
    world, the shell is all-solid: the same "unknown counts as support"
    assumption the legality pass makes, so a boundary block is never dropped
    on a guess.
    """
    shape = tuple(size + 2 for size in cells.shape)
    if outside_solid is None:
        expanded = np.ones(shape, dtype=bool)
    else:
        if tuple(outside_solid.shape) != shape:
            raise ValueError(f"outside_solid must have shape {shape}, got {tuple(outside_solid.shape)}")
        expanded = np.asarray(outside_solid, dtype=bool).copy()
    expanded[1:-1, 1:-1, 1:-1] = cells.supports_above()
    return expanded


def _expanded_full(
    cells: "_Cells",
    outside_solid: np.ndarray | None,
    unwritten: np.ndarray | None,
    context_solid: np.ndarray | None,
) -> np.ndarray:
    """As :func:`_expanded_solid`, of full blocks only, and with the world in the voxels the draft left."""
    expanded = _expanded_solid(cells, outside_solid)
    inner = cells.full_blocks()
    if unwritten is not None and context_solid is not None:
        if tuple(context_solid.shape) != tuple(cells.shape):
            raise ValueError(f"context_solid must have shape {tuple(cells.shape)}, got {tuple(context_solid.shape)}")
        inner = np.where(unwritten, np.asarray(context_solid, dtype=bool), inner)
    expanded[1:-1, 1:-1, 1:-1] = inner
    return expanded


def _neighbour_solid(expanded: np.ndarray, direction: str) -> np.ndarray:
    """Draft-shaped: is the neighbour one step toward ``direction`` solid?

    Slices the expanded map instead of shifting a draft-shaped one, so the
    world shell answers for voxels on the boundary.
    """
    axis, delta = DIRECTION_OFFSETS[direction]
    selection = [slice(1, -1)] * 3
    selection[axis] = slice(1 + delta, expanded.shape[axis] - 1 + delta)
    return expanded[tuple(selection)]


__all__ = ["ResolveReport", "resolve_states"]
