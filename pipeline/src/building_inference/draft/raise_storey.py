"""ct49: a storey one cell high is raised by a cell, in the draft itself.

The owner, 2026-12-03: "sometimes a storey of a building was one block high. That must not
happen. If one is drafted, either the building is drafted again, or the storey's height is simply
raised by one there, without another call of the model, as long as the building's size is kept."

ct29 gives such a storey the roof space over it by taking its ceiling out, where that space is
nobody's room. With a room standing on the ceiling, or the roof's own skin over it, nothing was
mended: the fault went to the one repair and was built as the repair left it (the tailor's house
of town3-s7: a ground floor of 55 cells one cell high, 91 of its 96 floor cells reached by nobody).

Here the draft is stretched at the storey's ceiling: every ``y`` at the ceiling's level or above
it moves up one. A box that ends below the ceiling stays, one that begins at it or above it moves,
and one that spans it grows by a cell: the walls and the windows beside the storey, the hollow box
it stands in, the flight of stairs that climbs through it. So the storey has two free cells over
its floor and everything above it stands as it was drafted, a cell higher. That takes a cell at
the top of the box: with the box's top layer in use the draft is not stretched, and the storey is a
fault as before (:func:`building_inference.draft.service.generate_draft` then has it drafted
again).
"""

from __future__ import annotations

import logging
from dataclasses import replace
from typing import Any, Mapping

from building_inference.draft.dsl import DraftDsl

#: Under "pipeline.draft", as the drafter's other loggers are: the service shows that tree at INFO.
LOGGER = logging.getLogger("pipeline.draft.storeys")

#: Storeys raised in one draft at most: each one costs a layer at the top of the box.
MAX_RAISED = 4

#: Ops whose ``min``/``max`` are boxes.
_BOXES = frozenset(
    {
        "fill_box",
        "hollow_box",
        "frame_box",
        "roof_gable",
        "crenellation",
        "scatter",
        "pyramid",
        "arch",
        "terrace",
        "staircase",
        "attach",
    }
)


def _is_door(dsl: DraftDsl, role: Any) -> bool:
    try:
        name = dsl.role_block_name(str(role))
    except KeyError:
        name = str(role)
    return name.split("[", 1)[0].endswith("_door")


def stretched(dsl: DraftDsl, plane: int) -> DraftDsl | None:
    """The draft with every ``y`` at ``plane`` or above moved up one; None when a flight no longer fits its run."""

    def up(y: int) -> int:
        return int(y) + 1 if int(y) >= plane else int(y)

    def point(p: Any) -> list[int]:
        return [int(p[0]), up(p[1]), int(p[2])]

    # A door set as its two halves keeps them together: the upper half of one whose lower half
    # stands on the storey's floor stays where it is, and the wall over it grows instead.
    lower_doors = {
        (int(cell["pos"][0]), int(cell["pos"][2]))
        for op in dsl.ops
        if op["type"] == "place"
        for cell in op["cells"]
        if int(cell["pos"][1]) == plane - 1 and _is_door(dsl, cell["block"])
    }
    ops: list[Mapping[str, Any]] = []
    for op in dsl.ops:
        kind = op["type"]
        new = dict(op)
        if kind in _BOXES:
            new["min"], new["max"] = point(op["min"]), point(op["max"])
            if kind == "staircase":
                axis = 0 if op["direction"] in {"+x", "-x"} else 2
                run = int(new["max"][axis]) - int(new["min"][axis])
                if run + 1 < int(new["max"][1]) - int(new["min"][1]):
                    return None
        elif kind == "cylinder":
            new["y_min"], new["y_max"] = up(op["y_min"]), up(op["y_max"])
        elif kind in {"dome", "mound", "tree"}:
            new["y_base"] = up(op["y_base"])
        elif kind == "line":
            new["from"], new["to"] = point(op["from"]), point(op["to"])
        elif kind == "path":
            new["y"] = up(op["y"])
        elif kind == "place":
            cells = []
            for cell in op["cells"]:
                pos = cell["pos"]
                stays = int(pos[1]) == plane and (int(pos[0]), int(pos[2])) in lower_doors and _is_door(dsl, cell["block"])
                cells.append({**cell, "pos": [int(pos[0]), int(pos[1]), int(pos[2])] if stays else point(pos)})
            new["cells"] = cells
        ops.append(new)
    return replace(dsl, ops=tuple(ops))


def _walked(dsl: DraftDsl, entrance: tuple[str, int]):
    """The draft drawn and walked as the validator walks it: its low storeys, and how many faults of each kind."""
    from building_inference.draft.interpreter import LOW_STOREY, enforce_entrance, rasterize
    from building_inference.draft.walkability import LowRoom, open_rooms

    drawn = rasterize(dsl, seed=0)
    enforce_entrance(drawn, grade_y=dsl.grade_y, side=entrance[0], offset=entrance[1])
    top_free = True
    if drawn.written is not None:
        top = drawn.blocks[:, -1, :]
        used = drawn.written[:, -1, :] & (top != "minecraft:air")
        top_free = not bool(used.any())
    report = open_rooms(drawn.blocks, drawn.states, drawn.written, grade_y=dsl.grade_y, entrance=entrance)
    low = [room for room in report.rooms if isinstance(room, LowRoom)]
    stairs = sum(1 for fault in drawn.stair_faults if LOW_STOREY not in fault)
    return low, len(report.rooms) - len(low), stairs, top_free


def raise_low_storeys(dsl: DraftDsl, entrance: tuple[str, int] | None) -> tuple[DraftDsl, tuple[str, ...], int]:
    """The draft with its storeys one cell high raised where the box has the room.

    Returns the draft (the same one when nothing was raised), a line for each storey raised, and
    how many storeys one cell high are left. A draft that is not walked (no entrance, no grade) is
    returned as it is with nothing left: nothing is known of its storeys.
    """
    if entrance is None or dsl.grade_y is None:
        return dsl, (), 0
    try:
        low, rooms, stairs, top_free = _walked(dsl, entrance)
    except ValueError:
        return dsl, (), 0  # an entrance the box cannot hold: the backend says so when it composes
    notes: list[str] = []
    while low and top_free and len(notes) < MAX_RAISED:
        room = min(low, key=lambda r: r.low[1])
        candidate = stretched(dsl, int(room.low[1]) + 1)
        if candidate is None:
            break
        try:
            after = _walked(candidate, entrance)
        except Exception:  # noqa: BLE001 - a draft the stretch broke is not taken
            LOGGER.exception("ct49: the stretched draft could not be drawn; the storey stays as drafted")
            break
        # Taken when it mends: fewer low storeys, and no flight lost for it. A storey raised is a room
        # now, and one that nobody reaches is said as that (it was reached by nobody before either).
        mended = len(low) - len(after[0])
        if mended <= 0 or after[1] > rooms + mended or after[2] > stairs:
            break
        notes.append(
            f"the storey in box {room.box()} was one cell high ({len(room.cells)} cells of floor): everything "
            f"from y={int(room.low[1]) + 1} up is moved up a cell, and it is two high now"
        )
        LOGGER.info("draft storeys, raised: %s", notes[-1])
        dsl = candidate
        low, rooms, stairs, top_free = after
    return dsl, tuple(notes), len(low)
